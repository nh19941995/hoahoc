import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './api-fixture.mjs';
import {mergeProgress} from '../sync-progress.js';
import {progress} from '../progress.js';
import {review,masteryProgress} from '../sm2.js';

const stat=(ok,at)=>({n:1,ok,last:ok,at});
const state=(stats={},extra={})=>progress({stats,hist:[],...extra});
const quiz=(id,t,ok)=>({id,t,ok,tot:1,sub:'test',mode:'Theo thứ tự',xp:ok*10});

test('an empty device and a subject switch cannot remove progress or a rating',()=>{
 const a=state({a:{...stat(1,100),sm2:review(null,5,110)}},{xp:10,hist:[quiz('a',100,1)],star:{a:1}});
 const b=state({},{cur:'other'});
 assert.deepEqual(mergeProgress(b,a,{preferLocal:true}),a);
 const c=state({b:stat(0,101)},{hist:[quiz('b',101,0)]});
 const merged=mergeProgress(c,a,{stars:{a:false,b:true}});
 assert.equal(merged.hist.length,2);
 assert.deepEqual(merged.stats.a,a.stats.a);
 assert.deepEqual(merged.stats.b,c.stats.b);
 assert.deepEqual({...merged.star},{b:1});
 assert.deepEqual(mergeProgress(c,merged),merged);
});

test('concurrent submissions for the same question count once each, even after retry',()=>{
 const first=quiz('phone',100,1),second=quiz('laptop',200,1);
 const cloud=state({a:stat(1,100)},{hist:[first],xp:10});
 const local=state({a:stat(1,200)},{hist:[second],xp:10});
 const edits={pending:[{id:'laptop',results:[['a',1]]}]};
 const merged=mergeProgress(local,cloud,edits);
 assert.deepEqual(merged.stats.a,{n:2,ok:2,last:1,at:200});
 assert.equal(merged.xp,20);
 assert.deepEqual(merged.hist.map(h=>h.id),['phone','laptop']);
 assert.deepEqual(mergeProgress(local,merged,edits),merged);
 const late=state({a:stat(0,150)},{hist:[quiz('offline',150,0)]});
 const combined=mergeProgress(late,merged,{pending:[{id:'offline',results:[['a',0]]}]});
 assert.deepEqual(combined.stats.a,{n:3,ok:2,last:1,at:200});
 assert.equal(combined.hist.length,3);
});

test('legacy backups, manual grades and automatic mastery respect the latest answer',()=>{
 const a=state({q:{n:3,ok:2,last:1},old:{n:1,ok:1,last:1}});
 const b=state({q:{n:4,ok:2,last:0},rated:{...stat(1,10),sm2:review(null,3,12)}});
 const merged=mergeProgress(a,b);
 assert.deepEqual(merged.stats.q,b.stats.q);
 const questions=['q','old','rated'].map(id=>({id}));
 assert.deepEqual(masteryProgress(questions,merged.stats),{total:3,learned:1,percent:33});
 merged.stats.rated.at=20;
 assert.equal(masteryProgress(questions,merged.stats).learned,2);
 merged.stats.rated.sm2=review(null,5,21);
 assert.equal(masteryProgress(questions,merged.stats).learned,2);
 merged.stats.rated.last=0;
 assert.equal(masteryProgress(questions,merged.stats).learned,1);
 assert.throws(()=>progress({stats:{q:stat(1,-1)},hist:[]}));
});

test('explicit reset is preserved and old snapshots cannot restore deleted questions',()=>{
 const a=state({q:stat(1,10)},{hist:[quiz('old',10,1)]});
 const reset=state({},{resetAt:100});
 assert.deepEqual(mergeProgress(reset,a),reset);
 assert.deepEqual(mergeProgress(a,reset,{preferLocal:true}),reset);
 const offline=state({q:stat(1,10),recent:stat(1,200)},{hist:[...a.hist,quiz('new',200,1)],xp:20});
 const merged=mergeProgress(offline,reset,{pending:[
   {id:'old',results:[['q',1]]},{id:'new',results:[['recent',1]]}
 ]});
 assert.equal(merged.resetAt,100);
 assert.deepEqual(Object.keys(merged.stats),['recent']);
 assert.equal(merged.xp,10);
 assert.equal(merged.hist.length,1);
});

test('backup revisions guard concurrent updates, mismatched sessions, old clients and deletion',async ctx=>{
 const t=setup({guests:true});ctx.after(()=>t.sql.close());
 const a=await t.login('student'),b=await t.login('other'),start=Date.now()-1000;
 const write=(cookie,revision,dt,data,schema=2)=>t.call('backup','PUT',cookie,
   {schema,userId:'student',revision,modifiedAt:start+dt,data});
 const read=async()=>await(await t.call('backup','GET',a)).json();
 const initial=state({q:stat(1,10)});
 assert.equal((await write(a,0,1,initial)).status,200);
 assert.equal((await write(a,0,2,state())).status,409);
 assert.equal((await write(b,0,3,initial)).status,403);
 assert.equal((await write(a,1,4,state(),1)).status,200);
 const stored=await read();
 assert.deepEqual(stored.data.stats.q,initial.stats.q);
 assert.equal(stored.revision,2);
 assert.equal((await write(a,1,5,state({b:stat(1,20)}))).status,409);
 const next=mergeProgress(state({b:stat(1,20)}),progress(stored.data));
 assert.equal((await write(a,2,6,next)).status,200);
 assert.equal(Object.keys((await read()).data.stats).length,2);
 assert.equal((await t.call('backup','DELETE',a,{revision:3,userId:'student'})).status,200);
 assert.equal((await write(a,3,2000,next)).status,409);
 assert.equal((await write(a,3,2000,next,1)).status,409);
 assert.equal((await read()).data,null);
});

test('unnamed learners get a stable alias and their exact progress without exposing account fields',async ctx=>{
 const t=setup({guests:true});ctx.after(()=>t.sql.close());
 const cookie=await t.login('privateStudent'),admin=await t.login('admin');
 const ids=t.sql.prepare("SELECT id FROM question_catalog WHERE subject='Chính trị' LIMIT 120").all();
 const stats=Object.fromEntries(ids.map(({id},i)=>[id,stat(i%2,Date.now())]));
 await t.call('backup','PUT',cookie,{userId:'privateStudent',revision:0,modifiedAt:Date.now(),schema:2,data:state(stats)});
 const view=async c=>(await t.call('leaderboard','GET',c)).json();
 const mine=(await view(cookie)).mine;
 assert.match(mine.name,/^Người học #[A-F0-9]{10}$/);
 assert.deepEqual([mine.answered,mine.correct],[120,60]);
 assert.equal(mine.progress.find(s=>s.subject==='Chính trị').answered,120);
 const guest=await view('');
 assert.equal(guest.rows[0].name,mine.name);
 assert(!('progress' in guest.rows[0]));
 assert(!JSON.stringify(guest).includes('privateStudent'));
 await t.call('profile','PUT',cookie,{displayName:'Học viên'});
 assert.equal((await view(cookie)).mine.name,'Học viên');
 assert.equal((await view('')).rows[0].name,mine.name);
 await t.call('admin/block','POST',admin,{userId:'privateStudent',blocked:true});
 assert.equal((await view('')).rows.length,0);
});

test('every official question can be backed up with an answer timestamp, a review and a star',async ctx=>{
 const t=setup({guests:true});ctx.after(()=>t.sql.close());
 const cookie=await t.login('full');
 const ids=t.sql.prepare('SELECT id FROM question_catalog').all();
 const now=Date.now();
 const stats=Object.fromEntries(ids.map(({id})=>[id,{...stat(1,now),sm2:review(null,5,now)}]));
 const star=Object.fromEntries(ids.map(({id})=>[id,1]));
 const data=state(stats,{star});
 assert.equal((await t.call('backup','PUT',cookie,{schema:2,userId:'full',revision:0,modifiedAt:now,data})).status,200);
 const copy=(await(await t.call('backup','GET',cookie)).json()).data;
 assert.equal(Object.keys(copy.stats).length,ids.length);
 assert.equal(masteryProgress(ids,copy.stats).percent,100);
});
