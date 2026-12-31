import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './api-fixture.mjs';
import {START,expiresAt,checkRetention} from '../retention.js';
import {sweep} from '../backend/retention.mjs';
import {mergeProgress} from '../sync-progress.js';
import {progress} from '../progress.js';

const stat=at=>({n:1,ok:1,last:1,at});
test('three calendar months in Vietnam clamp to month end and give undated courses a full grace period',()=>{
 const example=Date.parse('2026-11-30T08:15:00+07:00');
 assert.equal(expiresAt(example),Date.parse('2027-02-28T08:15:00+07:00'));
 const old=progress({stats:{'hoa|1':stat(undefined),'sinh|1':stat(undefined)},hist:[
   {sub:'sinh',mode:'Thi thử',t:example,ok:1,tot:1}
 ],pf:{hoa:1,sinh:1},star:{'sinh|1':1},xp:25});
 const first=checkRetention(old,expiresAt(example)-1);
 assert.equal(first.next,expiresAt(example));assert.equal(first.data,old);
 const {data,next}=checkRetention(old,expiresAt(example));
 assert.deepEqual(Object.keys(data.stats),['hoa|1']);
 assert.deepEqual(Object.keys(data.pf),['hoa']);
 assert.equal(data.xp,25);assert.equal(data.star['sinh|1'],1);assert.equal(data.hist.length,0);
 assert.equal(next,expiresAt(START));
 assert.equal(Object.keys(checkRetention(data,next).data.stats).length,0);
});

test('a stale device cannot restore an expired course or remove work kept active by another device',()=>{
 const t=START,old=progress({stats:{'hoa|1':stat(t),'hoa|2':stat(t)},hist:[]});
 const cleared=checkRetention(old,expiresAt(t)).data;
 const fresh=progress({stats:{...old.stats,'hoa|3':stat(expiresAt(t)+10)},hist:[]});
 assert.deepEqual(Object.keys(mergeProgress(old,cleared).stats),[]);
 assert.deepEqual(Object.keys(mergeProgress(fresh,cleared).stats),['hoa|3']);
 assert.equal(Object.keys(mergeProgress(cleared,fresh).stats).length,3);
});

test('worker removes only due subjects for accounts and guests, reranks everyone and accepts new answers',async ctx=>{
 const t=setup({guests:true});ctx.after(()=>t.sql.close());
 const member=await t.login('student'),visitor=await t.visit();
 await t.call('profile','PUT',member,{displayName:'Học sinh'});
 const id=name=>t.sql.prepare('SELECT id FROM question_catalog WHERE subject=? LIMIT 1').get(name).id;
 const a=id('Hóa sinh'),b=id('Chính trị');
 const now=Date.now(),earlier=now-86400000;
 const stats={[a]:stat(earlier),[b]:stat(now)};
 const write=(revision,stats)=>t.call('backup','PUT',member,{userId:'student',schema:2,revision,modifiedAt:Date.now(),data:{stats,hist:[]}});
 assert.equal((await write(0,stats)).status,200);
 assert.equal((await t.call('visitor-progress','POST',visitor,{stats,modifiedAt:now})).status,200);
 const board=async(subject='')=>(await (await t.call('leaderboard?subject='+encodeURIComponent(subject),'GET',member)).json()).rows;
 assert.equal((await board('Hóa sinh')).length,2);
 await sweep(t.DB,expiresAt(earlier));
 assert.equal((await board('Hóa sinh')).length,0);
 assert.deepEqual((await board('Chính trị')).map(r=>r.correct),[1,1]);
 assert.deepEqual((await board()).map(r=>r.correct),[1,1]);
 const data=()=>JSON.parse(t.sql.prepare('SELECT payload FROM backups').get().payload);
 assert.deepEqual(Object.keys(data().stats),[b]);
 assert.deepEqual(JSON.parse(t.sql.prepare('SELECT answers FROM visitor_scores').get().answers),{[b]:1});
 await sweep(t.DB,expiresAt(now));
 assert.equal((await board()).length,0);
 assert.equal((await board('Chính trị')).length,0);
 assert.equal((await board('Hóa đại cương')).length,0);
 assert.deepEqual(data().stats,{});
 t.sql.exec('UPDATE backups SET modified_at=0');
 assert.equal((await write(3,{[a]:stat(expiresAt(now)+1)})).status,200);
 assert.equal((await board('Hóa sinh')).length,1);
});
