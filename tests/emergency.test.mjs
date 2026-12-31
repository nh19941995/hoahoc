import test,{beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './api-fixture.mjs';
import {emergencyState,forgetEmergency,nextReset} from '../backend/emergency.mjs';
import {apiFetch,isOffline,setOffline,emergencyUntil} from '../offline.js';
beforeEach(forgetEmergency);

test('emergency mode blocks guests and accounts, but never the admin or exempt accounts',async t=>{
 const {call,login,sql}=setup();t.after(()=>sql.close());
 const admin=await login('admin'),friend=await login('friend'),other=await login('other'),guest='__Host-quiz-device='+crypto.randomUUID();
 assert.equal((await call('admin/emergency','GET',other)).status,403);
 assert.equal((await call('admin/emergency','POST',other,{active:true})).status,403);
 assert.equal((await call('admin/emergency','POST',admin,{userId:'missing',exempt:true})).status,404);
 assert.equal((await call('admin/emergency','POST',admin,{})).status,400);
 const found=await (await call('admin/emergency?q=FRIEND@','GET',admin)).json();
 assert.deepEqual(found.matches.map(p=>p.user_id),['friend']);
 assert.equal((await call('admin/emergency','POST',admin,{userId:'friend',exempt:true})).status,200);
 const on=await (await call('admin/emergency','POST',admin,{active:true})).json();
 assert.equal(on.active,true);assert.equal(on.until,nextReset());
 for(const cookie of [admin,friend])for(const path of ['session','backup','leaderboard'])assert.equal((await call(path,'GET',cookie)).status,200);
 for(const cookie of ['',guest,other,'__Host-quiz-session='+'a'.repeat(64)]){
   for(const [path,method,body] of [['session','GET'],['backup','GET'],['leaderboard','GET'],['chat','GET'],['visit','POST',{}],['visitor-progress','POST',{}]]){
     const r=await call(path,method,cookie,body),d=await r.json();
     assert.equal(r.status,503);assert.equal(d.code,'EMERGENCY');assert(d.retryAfter>0&&d.retryAfter<=86400000);
   }
 }
 // One request is enough for guests. Accounts are identified by /session.
 assert.equal((await (await call('config')).json()).emergency.until,on.until);
 assert.equal((await (await call('config','GET',friend)).json()).emergency,undefined);
 const before=sql.prepare('SELECT COUNT(*) n FROM profiles').get().n;
 const signIn=id=>call('session','POST','',undefined,{Authorization:'Bearer '+id});
 assert.equal((await signIn('newcomer')).status,503);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM profiles').get().n,before);
 assert.equal((await signIn('admin')).status,200);
 assert.equal((await signIn('friend')).status,200);
 await call('admin/emergency','POST',admin,{userId:'friend',exempt:false});
 assert.equal((await call('session','GET',friend)).status,503);
 await call('admin/emergency','POST',admin,{active:false});
 assert.equal((await call('session','GET',other)).status,200);
});

test('the mode ends by itself when the daily quota resets at 00:00 UTC',async t=>{
 const {call,login,sql}=setup();t.after(()=>sql.close());
 t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-29T23:59:00Z')});
 const admin=await login('admin'),other=await login('other');
 await call('admin/emergency','POST',admin,{active:true});
 assert.equal((await call('session','GET',other)).status,503);
 t.mock.timers.tick(60000);
 assert.equal((await call('session','GET',other)).status,200);
 assert.equal((await (await call('admin/emergency','GET',admin)).json()).active,false);
 assert.equal(nextReset(),Date.parse('2026-12-31T00:00:00Z'));
});

test('the switch is read once per 30 seconds and a failed read keeps the last state',async()=>{
 let reads=0,broken=false;
 const now=Date.now(),db={prepare:()=>({bind:()=>({first:async()=>{reads++;if(broken)throw Error('quota');return {active_until:now+3600000,exempt:'["a"]'};}})})};
 await Promise.all([emergencyState(db,now),emergencyState(db,now)]);
 await emergencyState(db,now+29000);
 assert.equal(reads,1);
 broken=true;
 assert.equal((await emergencyState(db,now+31000)).active,true);
 assert.equal(reads,2);
 forgetEmergency();
 assert.equal((await emergencyState(db,now)).active,false);
});

test('a blocked tab shows the notice, sends nothing more and clears it on reconnect',async t=>{
 const element=()=>({hidden:true,innerHTML:'',querySelector:()=>({}),querySelectorAll:()=>[]});
 const nodes={'emergency-notice':element(),'offline-bar':element(),'quota-warning':element()},bar=element();
 globalThis.document={documentElement:{toggleAttribute(){}},getElementById:id=>nodes[id],querySelector:()=>bar};
 globalThis.window=new EventTarget();
 t.after(()=>{setOffline(false);delete globalThis.window;delete globalThis.document;});
 t.mock.method(globalThis,'fetch',async()=>Response.json({code:'EMERGENCY',retryAfter:3600000},{status:503}));
 await assert.rejects(apiFetch('/api/visit'),/hết hạn mức/);
 assert(isOffline());assert(emergencyUntil()>Date.now());
 assert.equal(nodes['emergency-notice'].hidden,false);assert.match(bar.innerHTML,/đừng tải lại/);
 await assert.rejects(apiFetch('/api/chat'),/hết hạn mức/);
 assert.equal(fetch.mock.callCount(),1);
 setOffline(false);
 assert.equal(emergencyUntil(),0);assert.equal(nodes['emergency-notice'].hidden,true);
});
