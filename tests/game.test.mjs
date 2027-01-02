import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {api} from '../backend/worker.mjs';
import {vietnamDay} from '../backend/game.mjs';
import {createPassword,checkPassword} from '../backend/room-password.mjs';
function setup(){
 const sql=new DatabaseSync(':memory:');
 for(const f of ['0001_progress.sql','0002_community.sql','0003_question_catalog.sql','0004_pvp_coins.sql','0005_duel_lobby.sql','0008_friends.sql','0021_avatar_frames.sql'])sql.exec(readFileSync(new URL('../backend/migrations/'+f,import.meta.url),'utf8'));
 const DB={prepare(q){return {bind(...args){return {first:async()=>sql.prepare(q).get(...args)||null,all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:sql.prepare(q).run(...args)})}}}},batch(s){return Promise.all(s.map(x=>x.run()))}};
 const call=(p,method='GET',cookie='',data)=>api(new Request('https://quiz.test/api/'+p,{method,headers:{Origin:'https://quiz.test','Content-Type':'application/json',Cookie:cookie,...(p==='session'&&method==='POST'?{Authorization:'Bearer '+data}: {})},body:method==='GET'||p==='session'?undefined:JSON.stringify(data)}),{DB,GOOGLE_CLIENT_ID:'test'},async token=>({sub:token,email:token+'@gmail.com',email_verified:true}));
 const login=async id=>{const r=await call('session','POST','',id),cookie=r.headers.get('set-cookie').split(';')[0];await call('profile','PUT',cookie,{displayName:'Người '+id});return cookie;};
 const get=async(p,c)=>(await call('game/'+p,'GET',c)).json();
 const post=(p,c,d)=>call('game/'+p,'POST',c,p==='create'?{password:'TestPass123',stake:5,...d}:p==='join'?{password:'TestPass123',...d}:d);
 const balance=id=>sql.prepare('SELECT coins FROM wallets WHERE user_id=?').get(id)?.coins;
 const subject=sql.prepare('SELECT subject FROM question_catalog LIMIT 1').get().subject;
 return {sql,call,login,get,post,balance,subject};
}
test('wallet initial grant, atomic PvP fees, server grading, one-time prize and privacy',async()=>{
 const t=setup(),a=await t.login('a'),b=await t.login('b'),c=await t.login('c');
 assert.equal((await t.call('game/wallet')).status,401);
 await Promise.all([t.get('wallet',a),t.get('wallet',a)]);assert.equal(t.balance('a'),10);
 const made=await (await t.post('create',a,{subject:t.subject,coins:9999})).json();assert.equal(t.balance('a'),5);assert.deepEqual(made.questions,[]);
 assert.equal((await t.post('create',a,{subject:t.subject})).status,409);
 await t.post('join',a,{code:made.code});assert.equal(t.balance('a'),5);
 const joined=await (await t.post('join',b,{code:made.code})).json();assert.equal(joined.questions.length,10);assert.equal(t.balance('b'),5);assert(joined.questions.every(q=>!('answer'in q)));
 assert.equal((await t.call('game/room?code='+made.code,'GET',c)).status,404);
 assert.equal((await t.post('join',c,{code:made.code})).status,409);assert.equal(t.balance('c'),10);
 const answers=JSON.parse(t.sql.prepare('SELECT questions FROM duels WHERE code=?').get(made.code).questions).map(q=>q.answer);
 assert.equal((await t.post('submit',c,{code:made.code,answers})).status,403);
 await t.post('submit',a,{code:made.code,answers,score:100});await t.post('submit',a,{code:made.code,answers:Array(10).fill(-1)});
 const ended=await (await t.post('submit',b,{code:made.code,answers:Array(10).fill(-1)})).json();assert.equal(ended.status,'finished');assert(ended.deadline>Date.now(),'both submissions settle before the deadline');assert.equal(ended.outcome,'loss');assert.equal(ended.hostScore,10);assert.equal(ended.guestScore,0);
 assert.equal(t.balance('a'),11);assert.equal(t.balance('b'),5);
 await Promise.all([t.get('room?code='+made.code,a),t.get('room?code='+made.code,b)]);assert.equal(t.balance('a'),11);
 assert.equal(t.sql.prepare("SELECT COUNT(*) n FROM coin_ledger WHERE reason='win'").get().n,1);
 assert.equal(t.sql.prepare('SELECT COUNT(*) n FROM duel_seats').get().n,0);
});
test('join races, cancellation/expiry refunds, draw and no-submission settlement',async()=>{
 const t=setup(),a=await t.login('a'),b=await t.login('b'),c=await t.login('c');
 const r=await(await t.post('create',a,{subject:t.subject})).json();
 const race=await Promise.all([t.post('join',b,{code:r.code}),t.post('join',c,{code:r.code})]);assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);
 const guest=t.sql.prepare('SELECT guest_id FROM duels WHERE code=?').get(r.code).guest_id;
 const gc=guest==='b'?b:c;
 await t.post('submit',a,{code:r.code,answers:Array(10).fill(-1)});const draw=await(await t.post('submit',gc,{code:r.code,answers:Array(10).fill(-1)})).json();assert.equal(draw.result,'draw');assert.equal(t.balance('a'),10);assert.equal(t.balance(guest),10);
 const wait=await(await t.post('create',a,{subject:t.subject})).json();await t.post('cancel',a,{code:wait.code});await t.post('cancel',a,{code:wait.code});assert.equal(t.balance('a'),10);
 const expired=await(await t.post('create',a,{subject:t.subject})).json();t.sql.prepare('UPDATE duels SET expires_at=0 WHERE code=?').run(expired.code);await t.get('wallet',a);assert.equal(t.balance('a'),10);
 const both=await(await t.post('create',a,{subject:t.subject})).json();await t.post('join',gc,{code:both.code});t.sql.prepare('UPDATE duels SET deadline=0 WHERE code=?').run(both.code);const voided=await t.get('room?code='+both.code,a);assert.equal(voided.result,'void');assert.equal(t.balance('a'),10);assert.equal(t.balance(guest),10);
});
test('insufficient coins roll back room and purchase; owning/equipping avatars is server checked',async()=>{
 const t=setup(),a=await t.login('a');await t.get('wallet',a);
 assert.equal((await t.post('avatar/buy',a,{avatar:'sprout',price:0})).status,409);assert.equal(t.balance('a'),10);
 assert.equal((await t.post('avatar/equip',a,{avatar:'dragon'})).status,403);
 t.sql.prepare("INSERT INTO coin_ledger VALUES ('test-credit','a',45,'test',?)").run(Date.now());
 await Promise.all([t.post('avatar/buy',a,{avatar:'sprout'}),t.post('avatar/buy',a,{avatar:'sprout'})]);assert.equal(t.balance('a'),5);
 assert.equal((await t.post('avatar/equip',a,{avatar:'sprout'})).status,200);
 assert.equal((await t.get('wallet',a)).avatar,'sprout');
 t.sql.prepare("INSERT INTO coin_ledger VALUES ('test-spend','a',-5,'test',?)").run(Date.now());
 assert.equal((await t.post('create',a,{subject:t.subject})).status,409);
 assert.equal(t.sql.prepare('SELECT COUNT(*) n FROM duels').get().n,0);assert.equal(t.sql.prepare('SELECT COUNT(*) n FROM duel_seats').get().n,0);
});
test('no-funds join rolls back; one submitted player wins after deadline; active rooms cannot be cancelled',async()=>{
 const t=setup(),a=await t.login('a'),b=await t.login('b');await t.get('wallet',b);
 t.sql.prepare("INSERT INTO coin_ledger VALUES ('test-empty','b',-10,'test',?)").run(Date.now());
 const made=await(await t.post('create',a,{subject:t.subject})).json();
 assert.equal((await t.post('join',b,{code:made.code})).status,409);
 assert.equal(t.sql.prepare('SELECT status FROM duels WHERE code=?').get(made.code).status,'waiting');
 assert.equal(t.sql.prepare("SELECT COUNT(*) n FROM duel_seats WHERE user_id='b'").get().n,0);
 t.sql.prepare("INSERT INTO coin_ledger VALUES ('test-refill','b',5,'test',?)").run(Date.now());
 await t.post('join',b,{code:made.code});await t.post('cancel',a,{code:made.code});assert.equal(t.balance('a'),5);
 await t.post('submit',a,{code:made.code,answers:Array(10).fill(0)});
 t.sql.prepare('UPDATE duels SET deadline=0 WHERE code=?').run(made.code);
 const result=await t.get('room?code='+made.code,a);assert.equal(result.outcome,'win');assert.equal(t.balance('a'),11);assert.equal(t.balance('b'),0);
 await t.post('submit',b,{code:made.code,answers:Array(10).fill(0)});assert.equal(t.balance('a'),11);
});
test('daily streak uses Vietnam date, grants once, bonus at seven days, resets after a gap',async()=>{
 const t=setup(),a=await t.login('a'),qid=t.sql.prepare('SELECT id FROM question_catalog LIMIT 1').get().id;
 const realNow=Date.now,base=Date.UTC(2026,11,5,1);let now=base;Date.now=()=>now;
 try{
  for(let day=0;day<7;day++){
   now=base+day*86400000;const input={day:vietnamDay(now),answers:[{id:qid,answer:0}],coins:999};
   const first=await(await t.post('study',a,input)).json();assert.equal(first.added,day===6?7:2);
   assert.equal((await(await t.post('study',a,input)).json()).added,0);
  }
  assert.equal(t.balance('a'),29);assert.equal((await t.get('wallet',a)).streak,7);
  now=base+9*86400000;assert.equal((await t.get('wallet',a)).streak,0);
  assert.equal((await t.post('study',a,{day:'2000-01-01',answers:[{id:qid,answer:0}]})).status,400);
  const reset=await(await t.post('study',a,{day:vietnamDay(now),answers:[{id:qid,answer:0}]})).json();assert.equal(reset.streak,1);assert.equal(reset.added,2);
  assert.equal(vietnamDay(Date.UTC(2026,11,5,16,59)),'2026-12-05');assert.equal(vietnamDay(Date.UTC(2026,11,5,17)),'2026-12-06');
 }finally{Date.now=realNow;}
});
test('password lobby exposes no secrets, rejects wrong passwords without charges and limits attempts',async()=>{
 const t=setup(),a=await t.login('a'),b=await t.login('b');
 const password='Test phòng 123',secret=await createPassword(password),other=await createPassword(password);
 assert.notEqual(secret.salt,other.salt);assert.notEqual(secret.hash,other.hash);
 assert(await checkPassword(password,secret.salt,secret.hash));assert.equal(await checkPassword('wrong',secret.salt,secret.hash),false);
 const made=await(await t.post('create',a,{subject:t.subject})).json();
 t.sql.prepare('UPDATE duels SET rules_version=2,password_salt=?,password_hash=? WHERE code=?').run(secret.salt,secret.hash,made.code);
 assert.equal((await t.call('game/lobby')).status,401);
 const lobby=await t.get('lobby',b);assert.equal(lobby.rooms.length,1);assert.equal(lobby.rooms[0].code,made.code);
 for(const hidden of ['password','password_salt','password_hash','email','host_id','questions'])assert.equal(hidden in lobby.rooms[0],false);
 assert.equal((await t.post('join',b,{code:made.code,password:'wrong'})).status,403);assert.equal(t.balance('b'),10);
 assert.equal((await t.post('join',b,{code:made.code,password})).status,200);assert.equal(t.balance('b'),5);
 assert.equal((await t.get('lobby',b)).rooms.length,0);
 const c=await t.login('c'),d=await t.login('d');const next=await(await t.post('create',c,{subject:t.subject})).json();
 t.sql.prepare('UPDATE duels SET rules_version=2,password_salt=?,password_hash=? WHERE code=?').run(secret.salt,secret.hash,next.code);
 for(let i=0;i<10;i++)assert.equal((await t.post('join',d,{code:next.code,password:'wrong'})).status,403);
 assert.equal((await t.post('join',d,{code:next.code,password})).status,429);assert.equal(t.balance('d'),10);
});
test('new wagers validate stakes, charge the selected amount and pay stake plus exactly 20 percent',async()=>{
 const t=setup(),a=await t.login('a'),b=await t.login('b');await t.get('wallet',a);await t.get('wallet',b);
 for(const stake of [0,1,6,5.5,100005,'10'])assert.equal((await t.post('create',a,{subject:t.subject,stake})).status,400);
 assert.equal((await t.post('create',a,{subject:t.subject,password:123})).status,400);
 for(const password of ['', '1', ' 🔑 mật khẩu ', 'x'.repeat(100)]){const created=await t.post('create',a,{subject:t.subject,password});assert.equal(created.status,200);const r=await created.json();const raw=t.sql.prepare('SELECT password_salt,password_hash FROM duels WHERE code=?').get(r.code);assert(await checkPassword(password,raw.password_salt,raw.password_hash));await t.post('cancel',a,{code:r.code});}
 t.sql.prepare("INSERT INTO coin_ledger VALUES ('stake-credit-a','a',10,'test',?)").run(Date.now());
 t.sql.prepare("INSERT INTO coin_ledger VALUES ('stake-credit-b','b',10,'test',?)").run(Date.now());
 const r=await(await t.post('create',a,{subject:t.subject,stake:20,winPayout:9999})).json();assert.equal(r.stake,20);assert.equal(r.entryCost,20);assert.equal(r.winPayout,24);assert.equal(t.balance('a'),0);
 const raw=t.sql.prepare('SELECT password_hash,password_salt FROM duels WHERE code=?').get(r.code);assert(raw.password_hash);assert.notEqual(raw.password_hash,'TestPass123');assert(!JSON.stringify(r).includes(raw.password_hash));
 await t.post('join',b,{code:r.code});assert.equal(t.balance('b'),0);
 const answers=JSON.parse(t.sql.prepare('SELECT questions FROM duels WHERE code=?').get(r.code).questions).map(q=>q.answer);
 await t.post('submit',a,{code:r.code,answers});await t.post('submit',b,{code:r.code,answers:Array(10).fill(-1)});
 assert.equal(t.balance('a'),24);assert.equal(t.balance('b'),0);await t.get('room?code='+r.code,a);assert.equal(t.balance('a'),24);
});
test('pre-existing room rules still charge five and award seven after migration',async()=>{
 const t=setup(),a=await t.login('a'),b=await t.login('b');await t.get('wallet',a);await t.get('wallet',b);
 const q=JSON.stringify(Array.from({length:10},(_,i)=>({id:'legacy'+i,question:'Câu cũ',options:['A','B'],answer:0})));
 t.sql.prepare('INSERT INTO duels(code,host_id,subject,questions,created_at,expires_at) VALUES (?,?,?,?,?,?)').run('LEGACY01','a',t.subject,q,Date.now(),Date.now()+600000);
 assert.equal((await t.get('lobby',b)).rooms.length,0);
 await t.post('join',b,{code:'LEGACY01'});await t.post('submit',a,{code:'LEGACY01',answers:Array(10).fill(0)});await t.post('submit',b,{code:'LEGACY01',answers:Array(10).fill(1)});
 assert.equal(t.balance('a'),12);assert.equal(t.balance('b'),5);
});


test('multi-answer PvP shuffles keys correctly, hides keys, rejects invalid sets and grades exactly',async()=>{
 const t=setup();
 for(let i=0;i<10;i++)t.sql.prepare('INSERT INTO question_catalog VALUES (?,?,?,?,?)').run('multi|'+i,'Multi test','Question '+i,JSON.stringify(['correct A','wrong B','correct C','wrong D']),'AC');
 const a=await t.login('multiA'),b=await t.login('multiB');
 const made=await(await t.post('create',a,{subject:'Multi test'})).json();
 const joined=await(await t.post('join',b,{code:made.code})).json();
 assert(joined.questions.every(q=>q.multiple===true&&!('answer' in q)));
 const stored=JSON.parse(t.sql.prepare('SELECT questions FROM duels WHERE code=?').get(made.code).questions);
 for(const q of stored)assert.deepEqual(q.answer.map(i=>q.options[i]).sort(),['correct A','correct C']);
 const right=stored.map(q=>[...q.answer].reverse());
 const duplicate=right.map(a=>[a[0],a[0]]);assert.equal((await t.post('submit',a,{code:made.code,answers:duplicate})).status,400);
 await t.post('submit',a,{code:made.code,answers:right});
 const wrong=stored.map((q,i)=>i%2?[q.answer[0]]:[...q.answer,q.options.findIndex(o=>o==='wrong B')]);
 const end=await(await t.post('submit',b,{code:made.code,answers:wrong})).json();
 assert.equal(end.hostScore,10);assert.equal(end.guestScore,0);assert.equal(end.status,'finished');
 const reward=await t.post('study',a,{day:vietnamDay(),answers:[{id:'multi|0',answer:[0,2]}]});assert.equal(reward.status,200);
});
