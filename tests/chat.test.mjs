import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './api-fixture.mjs';

function chat(t,cookie,viewer,thread=''){
 const headers={'X-Chat-Viewer':viewer,...(thread?{'X-Chat-Thread':thread}:{})};
 return {
   get:(suffix='')=>t.call('chat'+suffix,'GET',cookie,undefined,headers),
   post:data=>t.call('chat','POST',cookie,data,headers),
   async data(suffix=''){
     const res=await this.get(suffix);
     assert.equal(res.status,200);
     assert.equal(res.headers.get('cache-control'),'no-store');
     return res.json();
   }
 };
}

test('admin starts separate guest and account chats, replies and unread receipts are scoped',async ctx=>{
 const t=setup();ctx.after(()=>t.sql.close());
 const d=await t.visit(),member=await t.login('member'),admin=await t.login('admin');
 const target='d:'+d.split('=')[1];
 const guest=chat(t,d,'guest'),user=chat(t,member,'u:member'),box=chat(t,admin,'u:admin');
 const toGuest=chat(t,admin,'u:admin',target),toUser=chat(t,admin,'u:admin','u:member');
 assert.deepEqual((await box.data()).rows,[]);
 assert.equal((await toGuest.post({body:'Xin chào khách'})).status,200);
 assert.equal((await toUser.post({body:'Chào bạn'})).status,200);
 assert.deepEqual(await guest.data('?summary'),{unread:1});
 const first=await guest.data();
 assert.deepEqual(first.messages.map(m=>m.body),['Xin chào khách']);
 assert(!JSON.stringify(first).includes(target));
 assert(!JSON.stringify(first).includes('gmail.com'));
 assert.equal((await toGuest.post({body:'Cần hỗ trợ gì?'})).status,200);
 await guest.post({readThrough:first.messages[0].id});
 assert.equal((await guest.data('?summary')).unread,1,'later messages remain unread');
 assert.equal((await user.data('?summary')).unread,1);
 assert.equal((await toGuest.data()).messages[0].read_at>0,true);
 assert.equal((await guest.post({body:'Em cần hỗ trợ',from_admin:1,thread:'u:member'})).status,200);
 assert.equal((await user.post({body:'<b>cảm ơn</b>'})).status,200);
 assert.deepEqual((await user.data()).messages.map(m=>m.body),['Chào bạn','<b>cảm ơn</b>']);
 assert.equal((await box.data('?summary')).unread,2);
 const inbox=await box.data();
 assert.deepEqual(inbox.rows.map(r=>r.thread),['u:member',target]);
 assert.match(inbox.rows[1].person.name,/^Người học #/);
 assert.equal(inbox.rows[1].from_admin,0);
 assert.equal((await box.data('?latest='+inbox.latest)).unchanged,true);
 const last=(await toGuest.data()).messages.at(-1);
 await toGuest.post({readThrough:last.id});
 assert.equal((await box.data('?summary')).unread,1);
 assert.equal((await guest.data('?since='+last.id)).messages[0].read_at>0,true);
});

test('chat uses session and device cookies, blocks forged identities and keeps guest history separate at login',async ctx=>{
 const t=setup();ctx.after(()=>t.sql.close());
 const d=await t.visit(),other=await t.visit(),member=await t.login('member'),admin=await t.login('admin');
 const guest=chat(t,d,'guest'),signed=chat(t,d+'; '+member,'u:member');
 const target='d:'+d.split('=')[1];
 await guest.post({body:'Chỉ của khách'});
 assert.equal((await chat(t,'','guest').get()).status,409);
 assert.equal((await chat(t,other,'guest',target).get()).status,403);
 assert.equal((await chat(t,other,'guest').data()).messages.length,0);
 assert.equal((await chat(t,member,'u:admin').get()).status,409);
 assert.equal((await chat(t,member,'u:member',target).post({body:'A'})).status,403);
 assert.equal((await chat(t,admin,'u:admin','u:admin').post({body:'A'})).status,400);
 assert.equal((await chat(t,admin,'u:admin','u:missing').get()).status,404);
 assert.equal((await t.call('chat','POST',d,{body:'A'},{Origin:'https://other.test','X-Chat-Viewer':'guest'})).status,403);
 await t.visit(d+'; '+member);
 assert.equal((await guest.get()).status,409);
 assert.equal((await chat(t,d+'; '+member,'guest').post({body:'Old tab'})).status,409);
 assert.equal((await signed.data()).messages.length,0);
 await signed.post({body:'Chỉ của tài khoản'});
 await t.visit(d);
 assert.deepEqual((await guest.data()).messages.map(m=>m.body),['Chỉ của khách']);
 assert.equal((await chat(t,d,'u:member').get()).status,409);
 t.sql.prepare('UPDATE profiles SET blocked=1 WHERE user_id=?').run('member');
 assert.equal((await signed.get()).status,403);
 assert.equal((await chat(t,admin,'u:admin','u:member').post({body:'B'})).status,403);
});

test('chat validates text, throttles sends and paginates old messages without overlap',async ctx=>{
 const t=setup();ctx.after(()=>t.sql.close());
 const d=await t.visit(),guest=chat(t,d,'guest');
 for(const body of ['  ','x'.repeat(2001),{},'abc\u0000'])assert.equal((await guest.post({body})).status,400);
 for(let i=0;i<20;i++)assert.equal((await guest.post({body:'A'})).status,200);
 assert.equal((await guest.post({body:'B'})).status,429);
 const insert=t.sql.prepare('INSERT INTO chat_messages(thread,from_admin,body,created_at) VALUES(?,1,?,?)');
 for(let i=0;i<35;i++)insert.run('d:'+d.split('=')[1],String(i),Date.now());
 const page=await guest.data(),old=await guest.data('?before='+page.messages[0].id);
 assert.equal(page.messages.length,50);assert.equal(page.more,true);
 assert.equal(old.messages.length,5);assert.equal(old.more,false);
 assert.equal(old.messages.at(-1).id+1,page.messages[0].id);
});

test('the global daily limit starts over on the next UTC day',async ctx=>{
 const t=setup();ctx.after(()=>t.sql.close());
 const guest=chat(t,await t.visit(),'guest');
 const seed=t.sql.prepare(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<7999)
   INSERT INTO chat_messages(thread,from_admin,body,created_at) SELECT 'u:seed',1,'test',? FROM n`);
 seed.run(Date.now()-86400000);
 seed.run(Date.now());
 assert.equal((await guest.post({body:'A'})).status,200);
 assert.equal((await guest.post({body:'B'})).status,429);
});
