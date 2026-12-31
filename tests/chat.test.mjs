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

const board=async(t,c)=> (await t.call('leaderboard','GET',c)).json();
async function rankGuest(t){
 const cookie=await t.visit();
 await t.call('visitor-progress','POST',cookie,{modifiedAt:Date.now(),stats:{}});
 return {cookie,contact:(await board(t,cookie)).mine.contact};
}
test('online guests can message one another and accounts, without credentials, names or offline sends',async ctx=>{
 const t=setup({guests:true});ctx.after(()=>t.sql.close());
 const a=await rankGuest(t),b=await rankGuest(t);
 const member=await t.login('private-id'),admin=await t.login('admin');
 await t.call('profile','PUT',member,{displayName:'Tên cá nhân'});
 const c=(await board(t,member)).mine.contact;
 const guest=chat(t,a.cookie,'guest','c:'+b.contact),reply=chat(t,b.cookie,'guest','c:'+a.contact);
 const memberChat=chat(t,member,'u:private-id','c:'+a.contact),fromGuest=chat(t,a.cookie,'guest','c:'+c);
 assert.equal((await guest.post({body:'Từ khách A'})).status,200);
 assert.equal((await reply.data('?summary')).unread,1);
 assert.equal((await reply.data('?inbox')).rows[0].thread,'c:'+a.contact);
 const first=(await reply.data()).messages[0];
 assert.equal(first.body,'Từ khách A');assert.equal(first.mine,0);
 await reply.post({readThrough:first.id});
 assert.ok((await guest.data()).messages[0].read_at);
 assert.equal((await reply.post({body:'Từ khách B'})).status,200);
 assert.equal((await memberChat.post({body:'Học chung nhé'})).status,200);
 assert.equal((await fromGuest.post({body:'Đồng ý'})).status,200);
 const inbox=await guest.data('?inbox');
 assert.equal(inbox.rows.length,2);
 const raw=JSON.stringify([inbox,await board(t,a.cookie),await fromGuest.data()]);
 for(const secret of ['private-id','Tên cá nhân',a.cookie.split('=')[1],b.cookie.split('=')[1],'gmail.com'])assert(!raw.includes(secret));
 assert.deepEqual((await chat(t,admin,'u:admin').data()).rows,[]);
 assert.equal((await chat(t,a.cookie,'guest','c:'+a.contact).get()).status,403);
 t.sql.prepare('UPDATE visitor_devices SET last_seen=? WHERE id=?').run(Date.now()-181000,a.cookie.split('=')[1]);
 assert.equal((await reply.data()).person.canMessage,false);
 assert.equal((await guest.post({body:'Chặn gửi'})).status,403);
 assert.equal((await reply.post({body:'Chặn trả lời'})).status,403);
 assert.equal((await memberChat.post({body:'Chặn tài khoản gửi cho khách offline'})).status,403);
 const status=await(await t.call('leaderboard?presence='+a.contact,'GET',b.cookie)).json();
 assert.deepEqual(status.rows,[{contact:a.contact,online:false,canMessage:false}]);
 await t.visit(a.cookie);
 assert.equal((await reply.post({body:'Online lại'})).status,200);
 await t.visit(a.cookie+'; '+member);
 assert.equal((await guest.get()).status,409);
 assert.equal((await reply.post({body:'Không gửi cho thiết bị đã đăng nhập'})).status,403);
});

test('account chat works offline, scopes histories to two peers and uses the original support inbox for admin',async ctx=>{
 const t=setup({guests:true});ctx.after(()=>t.sql.close());
 const a=await t.login('alice'),b=await t.login('bob'),third=await t.login('third'),admin=await t.login('admin');
 for(const [cookie,displayName] of [[a,'An'],[b,'Bình'],[admin,'Hỗ trợ']])await t.call('profile','PUT',cookie,{displayName});
 const code=async cookie=>(await board(t,cookie)).mine.contact;
 const ca=await code(a),cb=await code(b),support=await code(admin);
 await t.call('session','DELETE',b);
 const target=(await board(t,a)).rows.find(r=>r.contact===cb);
 assert.equal(target.online,false);assert.equal(target.canMessage,true);
 const sender=chat(t,a,'u:alice','c:'+cb);
 assert.equal((await sender.post({body:'Hẹn gặp lại'})).status,200);
 assert.deepEqual((await chat(t,third,'u:third','c:'+cb).data()).messages,[]);
 const receiver=chat(t,await t.login('bob'),'u:bob','c:'+ca);
 assert.equal((await receiver.data('?summary')).unread,1);
 assert.equal((await receiver.data()).messages[0].body,'Hẹn gặp lại');
 const supportChat=chat(t,a,'u:alice','c:'+support);
 assert.equal((await supportChat.post({body:'Hỗ trợ nhé'})).status,200);
 assert.deepEqual((await chat(t,admin,'u:admin').data()).rows.map(x=>x.body),['Hỗ trợ nhé']);
 assert.equal((await chat(t,admin,'u:admin','c:'+ca).post({body:'Chào bạn'})).status,200);
 assert.equal((await sender.data('?inbox')).supportUnread,1);
 t.sql.exec("UPDATE profiles SET blocked=1 WHERE user_id='bob'");
 assert.equal((await sender.get()).status,403);
 assert.equal((await sender.post({body:'Đã chặn'})).status,403);
 assert.deepEqual((await sender.data('?inbox')).rows,[]);
});

test('ranking friend actions work before choosing a username, only between authenticated accounts',async ctx=>{
 const t=setup({guests:true});ctx.after(()=>t.sql.close());
 const a=await t.login('alice'),b=await t.login('bob'),guest=await rankGuest(t);
 await t.call('profile','PUT',a,{displayName:'An'});
 await t.call('profile','PUT',b,{displayName:'Bình'});
 const ca=(await board(t,a)).mine.contact,cb=(await board(t,b)).mine.contact;
 const action=async(cookie,contact,action)=> (await t.call('friends/action','POST',cookie,{contact,action})).status;
 assert.equal(await action(a,guest.contact,'request'),404);
 assert.equal(await action(guest.cookie,ca,'request'),401);
 assert.equal(await action(a,ca,'request'),400);
 assert.equal(await action(a,cb,'request'),200);
 assert.equal((await board(t,b)).rows.find(r=>r.contact===ca).relation,'incoming');
 assert.equal((await board(t,a)).rows.find(r=>r.contact===cb).relation,'outgoing');
 assert.equal(await action(b,ca,'accept'),200);
 assert.equal((await board(t,a)).rows.find(r=>r.contact===cb).relation,'accepted');
 assert.equal((await (await t.call('friends','GET',a)).json()).rows[0].contact,cb);
 assert.equal(await action(a,cb,'remove'),200);
});

test('only the verified admin can review complete pairs without sending or marking messages as read',async ctx=>{
 const t=setup({guests:true});ctx.after(()=>t.sql.close());
 const a=await rankGuest(t),b=await rankGuest(t),user=await t.login('member'),admin=await t.login('admin');
 const conversation=chat(t,a.cookie,'guest','c:'+b.contact);
 await conversation.post({body:'Thử A'});
 await chat(t,b.cookie,'guest','c:'+a.contact).post({body:'Thử B'});
 await chat(t,user,'u:member','c:'+a.contact).post({body:'Cuộc khác'});
 const path='admin/chats';
 for(const cookie of [a.cookie,user]){
   for(const url of [path,path+'?message=1'])assert.equal((await t.call(url,'GET',cookie)).status,cookie===user?403:401);
 }
 assert.equal((await t.call(path,'POST',admin,{})).status,405);
 const get=async suffix=>(await t.call(path+suffix,'GET',admin)).json();
 const inbox=await get('');
 assert.deepEqual(inbox.rows.map(x=>x.total),[1,2]);
 const detail=await get('?message='+inbox.rows[1].message);
 assert.deepEqual(detail.messages.map(x=>x.body),['Thử A','Thử B']);
 assert.equal((await get('?message=2&before=2')).messages.length,1);
 assert.equal((await conversation.data('?summary')).unread,2);
 assert(!JSON.stringify(inbox).includes(a.cookie.split('=')[1]));
});

test('admin starts separate guest and account chats, replies and unread receipts are scoped',async ctx=>{
 const t=setup({guests:true});ctx.after(()=>t.sql.close());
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
 const t=setup({guests:true});ctx.after(()=>t.sql.close());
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
 const t=setup({guests:true});ctx.after(()=>t.sql.close());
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
 const t=setup({guests:true});ctx.after(()=>t.sql.close());
 const guest=chat(t,await t.visit(),'guest');
 const seed=t.sql.prepare(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<7999)
   INSERT INTO chat_messages(thread,from_admin,body,created_at) SELECT 'u:seed',1,'test',? FROM n`);
 seed.run(Date.now()-86400000);
 seed.run(Date.now());
 assert.equal((await guest.post({body:'A'})).status,200);
 assert.equal((await guest.post({body:'B'})).status,429);
});
