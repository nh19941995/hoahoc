import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setup} from './api-fixture.mjs';
import {avatarMarkup,avatarFrames} from '../avatars.js';

test('frame names are allowlisted and the four preview assets are available',()=>{
 assert.deepEqual(avatarFrames.map(f=>f.id),['none','lua','huong-duong','mat-troi','lua-den']);
 for(const {id} of avatarFrames.slice(1)){
   const src='avatars/frame-'+id+'.svg';
   assert(readFileSync(new URL('../'+src,import.meta.url),'utf8').startsWith('<svg'));
   const markup=avatarMarkup('nebula',48,id);
   assert(markup.includes(src));
   assert.match(markup,/src="avatars\/nebula\.svg"/);
   assert.match(markup,/width="48" height="48"/);
   assert.match(markup,/--avatar-base:48px/);
 }
 assert.equal(avatarMarkup('default',36,'../lua.svg'),avatarMarkup('default',36));
 assert.doesNotMatch(avatarMarkup('default',36,'none'),/data-frame/);
});

test('ranked faces supply the same base size with or without a decorative frame',()=>{
 for(const {id} of avatarFrames){
   const markup=avatarMarkup('phoenix',34,id);
   assert.match(markup,/--avatar-base:34px/);
   assert.match(markup,/width="34" height="34"/);
   assert.equal(markup.includes('--avatar-frame:'),id!=='none');
 }
});

test('only verified admins can add, replace or clear a frame independently of avatar ownership',async t=>{
 const {sql,call,login}=setup();t.after(()=>sql.close());
 const admin=await login('admin'),student=await login('student');
 const change=(cookie,values)=>call('admin/avatar','POST',cookie,{userId:'student',...values});
 const get=async path=>(await call(path,'GET',student)).json();
 assert.equal((await get('session')).frame,'none');
 assert.equal((await change('',{frame:'lua'})).status,401);
 assert.equal((await change(student,{frame:'lua'})).status,403);
 sql.exec("UPDATE profiles SET email_verified=0 WHERE user_id='admin'");
 assert.equal((await change(admin,{frame:'lua'})).status,403);
 sql.exec("UPDATE profiles SET email_verified=1 WHERE user_id='admin'");
 for(const frame of [null,'',false,['lua'],'invalid','../lua.svg']){
   assert.equal((await change(admin,{frame,avatar:'dragon'})).status,400);
 }
 assert.equal((await get('session')).avatar,'default');
 assert.equal((await change(admin,{userId:'missing',frame:'lua'})).status,404);
 const before=await get('game/wallet');
 assert.deepEqual(await (await change(admin,{avatar:'nebula',frame:'lua'})).json(),{ok:true,avatar:'nebula',frame:'lua'});
 assert.equal((await change(admin,{avatar:'phoenix'})).status,200);
 assert.equal((await get('session')).frame,'lua');
 for(const frame of ['huong-duong','mat-troi','lua-den']){
   assert.deepEqual(await (await change(admin,{frame})).json(),{ok:true,frame,avatar:'phoenix'});
   assert.equal((await get('backup')).frame,frame);
 }
 await call('profile','PUT',student,{displayName:'Học viên',frame:'lua'});
 await call('game/avatar/equip','POST',student,{avatar:'default',frame:'none'});
 const after=await get('game/wallet');
 assert.equal(after.avatar,'default');
 assert.equal(after.frame,'lua-den');
 assert.equal(after.coins,before.coins);
 assert.deepEqual(after.owned,before.owned);
 assert.equal((await change(student,{frame:'none'})).status,403);
 assert.equal((await change(admin,{frame:'none'})).status,200);
 assert.equal((await get('session')).frame,'none');
});

test('the same frame is visible in admin, rankings, friends, chat and PvP',async t=>{
 const {sql,call,login}=setup();t.after(()=>sql.close());
 const admin=await login('admin'),student=await login('student'),peer=await login('peer');
 await call('profile','PUT',student,{displayName:'Học viên',username:'student'});
 await call('admin/avatar','POST',admin,{userId:'student',frame:'huong-duong'});
 const get=async(path,cookie=peer,headers={})=>{
   const response=await call(path,'GET',cookie,undefined,headers);
   assert.equal(response.status,200,path);return response.json();
 };
 const account=(await get('admin/users',admin)).rows.find(r=>r.user_id==='student');
 assert.equal(account.avatar_frame,'huong-duong');
 const ranked=(await get('leaderboard')).rows.find(r=>r.name==='Học viên');
 assert.equal(ranked.frame,'huong-duong');
 assert.equal((await get('friends/search?q=student')).rows[0].frame,ranked.frame);
 const chat=await get('chat',peer,{'X-Chat-Viewer':'u:peer','X-Chat-Thread':'c:'+ranked.contact});
 assert.equal(chat.person.frame,ranked.frame);
 const subject=(await get('game/subjects')).subjects[0].subject;
 const room=await call('game/create','POST',student,{subject,password:'',stake:5});
 assert.equal((await room.json()).host.frame,ranked.frame);
 assert.equal((await get('game/lobby')).rooms[0].frame,ranked.frame);
});
