import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './api-fixture.mjs';
import {rankingSQL} from '../backend/rankings.mjs';
import {withScores,subjectTotals} from '../backend/scores.mjs';

// The query used before totals were saved. It expands every answer on each call.
const reference=`WITH scope AS (SELECT ? subject,? slug), attempts AS (
 SELECT 'u:'||p.user_id identity,j.key qid,c.subject,CASE WHEN json_extract(j.value,'$.ok')>0 THEN 1 ELSE 0 END correct
 FROM profiles p JOIN backups b ON b.user_id=p.user_id JOIN json_each(COALESCE(b.payload,'{}'),'$.stats') j
 JOIN question_catalog c ON c.id=j.key WHERE p.blocked=0 AND json_extract(j.value,'$.n')>0
 UNION ALL
 SELECT 'd:'||d.id,j.key,c.subject,j.value FROM visitor_devices d JOIN visitor_scores s ON s.device_id=d.id JOIN json_each(s.answers) j
 JOIN question_catalog c ON c.id=j.key WHERE d.rank_user_id IS NULL
), per_subject AS (
 SELECT identity,subject,COUNT(*) answered,SUM(correct) correct
 FROM attempts GROUP BY identity,subject
), identities AS (
 SELECT 'u:'||p.user_id identity,display_name name,avatar_id avatar,json_extract(b.payload,'$.expired') expired
 FROM profiles p LEFT JOIN backups b ON b.user_id=p.user_id
 WHERE blocked=0 AND (display_name<>'' OR EXISTS(SELECT 1 FROM per_subject s WHERE s.identity='u:'||p.user_id))
 UNION ALL SELECT 'd:'||d.id,'','default',json_extract(s.retention,'$.expired') FROM visitor_devices d JOIN visitor_scores s ON s.device_id=d.id WHERE d.rank_user_id IS NULL
), scores AS (
 SELECT i.identity,i.name,i.avatar,
 COALESCE(SUM(CASE WHEN scope.subject='' OR a.subject=scope.subject THEN a.answered ELSE 0 END),0) answered,
 COALESCE(SUM(CASE WHEN scope.subject='' OR a.subject=scope.subject THEN a.correct ELSE 0 END),0) correct,
 COALESCE(SUM(a.correct),0) overallCorrect,
 json_group_object(a.subject,json_array(a.answered,a.correct)) FILTER (WHERE a.subject IS NOT NULL) counts
 FROM identities i CROSS JOIN scope LEFT JOIN per_subject a ON a.identity=i.identity GROUP BY i.identity
 HAVING COUNT(CASE WHEN scope.subject='' OR a.subject=scope.subject THEN a.subject END)>0
   OR (COUNT(a.subject)>0 AND NOT EXISTS(SELECT 1 FROM json_each(i.expired) WHERE key=scope.slug))
   OR NOT EXISTS(SELECT 1 FROM json_each(i.expired))
), ranked AS (
 SELECT *,COUNT(*) OVER() total,DENSE_RANK() OVER(ORDER BY correct DESC,overallCorrect DESC) rank,
 ROW_NUMBER() OVER(ORDER BY correct DESC,overallCorrect DESC,identity) position FROM scores
)
SELECT * FROM ranked WHERE (position>? AND position<=?) OR (total<=? AND position<=?) OR identity=? ORDER BY position`;

const row=r=>({...r,counts:Object.fromEntries(Object.entries(JSON.parse(r.counts)).sort())});
function harness(){
 const t=setup({guests:true});
 const subjects=t.sql.prepare("SELECT subject,COUNT(*) total,MIN(substr(id,1,instr(id,'|')-1)) slug FROM question_catalog GROUP BY subject ORDER BY subject");
 const same=async label=>{
   const catalog=subjects.all();
   assert.deepEqual(await subjectTotals(t.DB),catalog,label);
   for(const {subject,slug} of [{subject:'',slug:''},...catalog])for(const [start,limit,mine] of [[0,1000,''],[3,5,'u:u1'],[900,4,'d:g1']]){
     const args=[subject,slug,start,start+limit,start,limit,mine];
     const actual=await withScores(t.DB,t.DB.prepare(rankingSQL).bind(...args));
     assert.deepEqual(actual.map(row),t.sql.prepare(reference).all(...args).map(row),label+' '+subject);
   }
 };
 return {...t,same};
}

test('saved totals always equal a full recount for every learner state',async ctx=>{
 const t=harness();ctx.after(()=>t.sql.close());
 const ids=t.sql.prepare('SELECT id FROM question_catalog ORDER BY id').all().map(r=>r.id);
 const slugs=[...new Set(ids.map(id=>id.split('|')[0]))];
 let seed=7;const random=n=>(seed=seed*48271%2147483647)%n;
 const pick=()=>random(12)?ids[random(ids.length)]:'custom|'+random(9);
 const answers=()=>Object.fromEntries(Array.from({length:random(30)},()=>[pick(),random(2)]));
 const expired=()=>random(3)?undefined:{[slugs[random(slugs.length)]]:1+random(1e6)};
 const payload=()=>random(8)?JSON.stringify({stats:Object.fromEntries(Object.entries(answers()).map(([id,ok])=>[id,{n:random(5)?2:0,ok}])),expired:expired()}):null;
 const retention=()=>JSON.stringify({last:{},expired:expired()||{}});
 const run=(q,...args)=>t.sql.prepare(q).run(...args);
 for(let i=0;i<14;i++){
   run('INSERT INTO profiles(user_id,email,display_name,blocked,created_at) VALUES(?,?,?,?,0)','u'+i,'x',i%3?'Tên '+i:'',i%5===4?1:0);
   if(i%4)run('INSERT INTO backups(user_id,payload,modified_at,updated_at) VALUES(?,?,0,0)','u'+i,payload());
   run('INSERT INTO visitor_devices(id,hostname,kind,browser,os,first_seen,last_seen,rank_user_id) VALUES(?,?,?,?,?,0,0,?)','g'+i,'h','k','b','o',i%6===5?'u1':null);
   if(i%7)run('INSERT INTO visitor_scores(device_id,answers,modified_at,updated_at,retention) VALUES(?,?,0,0,?)','g'+i,JSON.stringify(answers()),retention());
 }
 run('INSERT INTO backups(user_id,payload,modified_at,updated_at) VALUES(?,?,0,0)','no-profile',payload());
 await t.same('start');
 const changes=[
   n=>run('UPDATE backups SET payload=? WHERE user_id=?',payload(),'u'+n),
   n=>run('UPDATE visitor_scores SET answers=?,retention=? WHERE device_id=?',JSON.stringify(answers()),retention(),'g'+n),
   n=>run('UPDATE visitor_scores SET retention=? WHERE device_id=?',retention(),'g'+n),
   n=>run('UPDATE profiles SET blocked=1-blocked WHERE user_id=?','u'+n),
   n=>run('UPDATE profiles SET display_name=? WHERE user_id=?',random(2)?'Tên mới':'','u'+n),
   n=>run("UPDATE visitor_devices SET rank_user_id='u2' WHERE id=?",'g'+n),
   n=>run('DELETE FROM visitor_scores WHERE device_id=?','g'+n),
   n=>run('DELETE FROM backups WHERE user_id=?','u'+n),
   n=>run('INSERT OR REPLACE INTO backups(user_id,payload,modified_at,updated_at) VALUES(?,?,0,0)','u'+n,payload())
 ];
 for(let i=0;i<60;i++){const c=random(changes.length);changes[c](random(14));await t.same('change '+i+' type '+c);}
 run('UPDATE question_catalog SET subject=? WHERE id IN (SELECT id FROM question_catalog ORDER BY id LIMIT 400)','Môn mới');await t.same('catalog update');
 run('DELETE FROM question_catalog WHERE id IN (SELECT id FROM question_catalog ORDER BY id DESC LIMIT 900)');await t.same('catalog delete');
 run("INSERT INTO question_catalog VALUES('custom|1','Môn thêm','q','[]','A')");await t.same('catalog insert');
});

test('only learners whose answers changed are recalculated',async ctx=>{
 const t=harness();ctx.after(()=>t.sql.close());
 const [a,b]=t.sql.prepare('SELECT id FROM question_catalog LIMIT 2').all().map(r=>r.id);
 const guests=[await t.visit(),await t.visit()],now=Date.now();
 const save=(g,ids,at)=>t.call('visitor-progress','POST',g,{modifiedAt:at,stats:Object.fromEntries(ids.map(id=>[id,{n:1,ok:1,last:1}]))});
 for(const g of guests)assert.equal((await save(g,[a],now)).status,200);
 const saved=()=>t.sql.prepare('SELECT identity FROM learner_scores').all().map(r=>r.identity);
 assert.equal(saved().length,0);
 const board=async()=>(await t.call('leaderboard','GET',guests[0])).json();
 assert.deepEqual((await board()).rows.map(r=>r.correct),[1,1]);
 assert.equal(saved().length,2);
 t.sql.exec('UPDATE visitor_scores SET updated_at=0');
 t.sql.exec('UPDATE question_catalog SET answer=answer');
 assert.equal(saved().length,2);
 assert.equal((await save(guests[0],[a,b],now+1)).status,200);
 assert.deepEqual(saved(),['d:'+guests[1].split('=')[1]]);
 assert.deepEqual((await board()).rows.map(r=>r.correct),[2,1]);
});
