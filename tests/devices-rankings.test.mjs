import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {api} from '../backend/worker.mjs';
function setup(){
 const sql=new DatabaseSync(':memory:'),dir=new URL('../backend/migrations/',import.meta.url);
 for(const f of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(f,dir),'utf8'));
 const DB={prepare(q){return{bind(...args){return{first:async()=>sql.prepare(q).get(...args)||null,all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:sql.prepare(q).run(...args)})}}}},batch(s){return Promise.all(s.map(x=>x.run()))}};
 const call=(path,method='GET',cookie='',body,headers={})=>api(new Request('https://quiz.test/api/'+path,{method,headers:{Origin:'https://quiz.test','Content-Type':'application/json',Cookie:cookie,'User-Agent':'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36',...headers},body:body===undefined?undefined:JSON.stringify(body)}),{DB,GOOGLE_CLIENT_ID:'test',ADMIN_EMAIL:'admin@gmail.com'},async token=>({sub:token,email:token+'@gmail.com',email_verified:true}));
 const login=async id=>(await call('session','POST','',undefined,{Authorization:'Bearer '+id})).headers.get('set-cookie').split(';')[0];
 const visit=async(cookie='')=>{const r=await call('visit','POST',cookie,{});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0];};
 return{sql,call,login,visit};
}
test('device IDs persist for guests, count sessions, link verified accounts and stay admin-only',async()=>{
 const t=setup(),d=await t.visit(),id=d.split('=')[1];assert.equal(await t.visit(d),d);
 let row=t.sql.prepare('SELECT * FROM visitor_devices WHERE id=?').get(id);assert.equal(row.visits,1);assert.equal(row.kind,'Điện thoại');assert.equal(row.os,'Android');assert.equal(row.user_id,null);
 t.sql.prepare('UPDATE visitor_devices SET last_seen=? WHERE id=?').run(Date.now()-31*60000,id);await t.visit(d);assert.equal(t.sql.prepare('SELECT visits FROM visitor_devices WHERE id=?').get(id).visits,2);
 assert.notEqual(await t.visit(),d,'same user-agent is not enough to merge people');
 assert.equal((await t.call('visit','POST',d,{}, {Origin:'https://evil.test'})).status,403);
 assert.equal((await t.call('admin/devices','GET',d)).status,401);
 const member=await t.login('member'),admin=await t.login('admin');assert.equal((await t.call('admin/devices','GET',member)).status,403);
 await t.visit(d+'; '+member);row=t.sql.prepare('SELECT * FROM visitor_devices WHERE id=?').get(id);assert.equal(row.user_id,'member');assert.equal(row.rank_user_id,'member');
 await t.visit(d);row=t.sql.prepare('SELECT * FROM visitor_devices WHERE id=?').get(id);assert.equal(row.user_id,null);assert.equal(row.rank_user_id,'member');
 const list=await(await t.call('admin/devices?q='+id,'GET',admin)).json();assert.equal(list.rows.length,1);assert.equal(list.totals.total,1);assert.equal(list.rows[0].id,id);
 assert.equal('user_agent'in row,false);assert.equal('ip'in row,false);
});
test('guest rankings hide names server-side and use other subjects to break ties',async()=>{
 const t=setup(),a=await t.login('a'),b=await t.login('b'),g=await t.visit();
 await t.call('profile','PUT',a,{displayName:'Tên thật A'});await t.call('profile','PUT',b,{displayName:'Tên thật B'});
 const p=t.sql.prepare("SELECT id FROM question_catalog WHERE subject='Chính trị' LIMIT 2").all().map(q=>q.id);
 const other=t.sql.prepare("SELECT id FROM question_catalog WHERE subject<>'Chính trị' LIMIT 3").all().map(q=>q.id);
 const stats=ids=>Object.fromEntries(ids.map(id=>[id,{n:1,ok:1,last:1}]));
 for(const [cookie,ids]of [[a,[p[0],other[0],other[1]]],[b,[p[0],other[0]]]])assert.equal((await t.call('backup','PUT',cookie,{schema:1,revision:0,modifiedAt:Date.now(),data:{stats:stats(ids),hist:[]}})).status,200);
 assert.equal((await t.call('visitor-progress','POST',g,{modifiedAt:Date.now(),stats:stats([p[0],...other,'fake|id'])})).status,200);
 const response=await t.call('leaderboard?subject='+encodeURIComponent('Chính trị'),'GET',g);const raw=await response.text(),board=JSON.parse(raw);
 assert.equal(board.namesVisible,false);assert(!raw.includes('Tên thật'));assert(!raw.includes('@gmail.com'));assert(!raw.includes(g.split('=')[1]));assert.equal(board.rows.length,3);assert(board.subjects.includes('Tiếng Anh 1'));
 assert.equal(board.mine.correct,1);assert.equal(board.mine.otherCorrect,3);assert.equal(board.mine.rank,1);assert.deepEqual(board.rows.map(r=>r.rank),[1,2,3]);
 const signed=await(await t.call('leaderboard?subject='+encodeURIComponent('Chính trị'),'GET',a)).json();assert.equal(signed.namesVisible,true);assert.equal(signed.mine.rank,2);assert(signed.rows.some(r=>r.name==='Tên thật B'));
 const overall=await(await t.call('leaderboard','GET',g)).json();assert.equal(overall.mine.correct,4);assert.equal(overall.mine.otherCorrect,0);
 assert.equal((await t.call('visitor-progress','POST','',{modifiedAt:Date.now(),stats:{}})).status,400);
 assert.equal((await t.call('profile','PUT',g,{displayName:'Guest name'})).status,401);
 await t.visit(g+'; '+a);const linked=await(await t.call('leaderboard','GET',g)).json();assert.equal(linked.rows.length,2,'claimed guest is not ranked twice');assert.equal(linked.mine.correct,3);assert.equal(linked.namesVisible,false);
});
