import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {api} from '../backend/worker.mjs';
function setup(){
 const sql=new DatabaseSync(':memory:');const dir=new URL('../backend/migrations/',import.meta.url);for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(f,dir),'utf8'));
 const DB={prepare(q){return {bind(...args){return {first:async()=>sql.prepare(q).get(...args)||null,all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:sql.prepare(q).run(...args)})}}}},batch(s){return Promise.all(s.map(x=>x.run()))}};
 const call=(path,method='GET',cookie='',data,origin='https://quiz.test')=>api(new Request('https://quiz.test/api/'+path,{method,headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie,...(path==='session'&&method==='POST'?{Authorization:'Bearer '+data}:{})},body:['GET','DELETE'].includes(method)||path==='session'?undefined:JSON.stringify(data||{})}),{DB,GOOGLE_CLIENT_ID:'test'},async token=>({sub:token,email:token+'@gmail.com',email_verified:true}));
 const login=async id=>(await call('session','POST','',id)).headers.get('set-cookie').split(';')[0];
 const profile=(c,name)=>call('profile','PUT',c,{displayName:'Bạn '+name,username:name});
 const action=(c,username,action)=>call('friends/action','POST',c,{username,action});
 return {sql,call,login,profile,action};
}
test('unique usernames, friend consent, privacy, removal and blocked users',async()=>{
 const t=setup();try{
 const a=await t.login('a'),b=await t.login('b'),c=await t.login('c');
 assert.equal((await t.call('friends')).status,401);assert.equal((await t.profile(a,' Hà ')).status,400);
 assert.equal((await t.profile(a,'Alice')).status,200);assert.equal((await t.profile(b,'ALICE')).status,409);
 await t.profile(b,'bob_1');await t.profile(c,'bobby');
 assert.equal((await (await t.call('session','GET',a)).json()).username,'alice');
 const found=await (await t.call('friends/search?q=bob_','GET',a)).json();assert.equal(found.rows.length,1);assert.equal(found.rows[0].username,'bob_1');assert(!JSON.stringify(found).includes('@gmail.com'));assert(!('user_id' in found.rows[0]));
 assert.equal((await t.action(a,'alice','request')).status,400);assert.equal((await t.action(a,'bob_1','request')).status,200);
 assert.equal((await t.action(a,'bob_1','request')).status,409);assert.equal((await t.action(b,'alice','request')).status,409);
 assert.equal((await t.action(a,'bob_1','accept')).status,409);assert.equal((await t.action(c,'bob_1','accept')).status,409);
 const incoming=await (await t.call('friends?kind=incoming','GET',b)).json();assert.equal(incoming.rows[0].username,'alice');
 assert.equal((await t.action(b,'alice','accept')).status,200);assert.equal((await t.action(c,'alice','remove')).status,409);
 assert.equal((await (await t.call('friends','GET',a)).json()).rows[0].username,'bob_1');
 await t.profile(b,'new_bob');assert.equal((await (await t.call('friends','GET',a)).json()).rows[0].username,'new_bob');
 t.sql.prepare('UPDATE profiles SET blocked=1 WHERE user_id=?').run('b');assert.equal((await (await t.call('friends','GET',a)).json()).rows.length,0);assert.equal((await t.call('friends','GET',b)).status,403);assert.equal((await (await t.call('friends/search?q=new','GET',a)).json()).rows.length,0);
 t.sql.prepare('UPDATE profiles SET blocked=0 WHERE user_id=?').run('b');assert.equal((await t.action(a,'new_bob','remove')).status,200);
 assert.equal((await t.action(a,'new_bob','request')).status,200);assert.equal((await t.action(a,'new_bob','decline')).status,409);assert.equal((await t.action(b,'alice','decline')).status,200);
 await t.action(a,'new_bob','request');assert.equal((await t.action(b,'alice','cancel')).status,409);assert.equal((await t.action(a,'new_bob','cancel')).status,200);
 }finally{t.sql.close()}
});
test('online presence is session-scoped, friend-only, expires and respects logout and CSRF',async()=>{
 const t=setup();try{
 const a=await t.login('a'),b=await t.login('b'),b2=await t.login('b');await t.profile(a,'alice');await t.profile(b,'bobby');
 assert.equal((await t.call('friends/presence','POST',b,{},'https://evil.test')).status,403);
 await t.call('friends/presence','POST',b,{lastSeen:9999999999999});
 assert.equal((await (await t.call('friends/search?q=bob','GET',a)).json()).rows[0].online,0);
 await t.action(a,'bobby','request');await t.action(b,'alice','accept');
 const online=async()=> (await (await t.call('friends','GET',a)).json()).rows[0].online;
 assert.equal(await online(),1);t.sql.prepare('UPDATE sessions SET last_seen=? WHERE user_id=?').run(Date.now()-181000,'b');assert.equal(await online(),0);
 await t.call('friends/presence','POST',b2,{});assert.equal(await online(),1);await t.call('session','DELETE',b);assert.equal(await online(),1);await t.call('session','DELETE',b2);assert.equal(await online(),0);
 }finally{t.sql.close()}
});
test('friend invitation daily quota survives cancellation and duplicate requests remain unique',async()=>{
 const t=setup();try{
 const a=await t.login('a'),b=await t.login('b');await t.profile(a,'alice');await t.profile(b,'bobby');
 const rs=await Promise.all([t.action(a,'bobby','request'),t.action(a,'bobby','request')]);assert.equal(rs.filter(r=>r.status===200).length,1);assert.equal(t.sql.prepare('SELECT COUNT(*) AS n FROM friendships').get().n,1);
 await t.action(a,'bobby','cancel');t.sql.prepare('UPDATE friend_request_limits SET attempts=30 WHERE user_id=?').run('a');assert.equal((await t.action(a,'bobby','request')).status,429);
 }finally{t.sql.close()}
});
