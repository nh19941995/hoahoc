import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './api-fixture.mjs';
test('device IDs persist for guests, count sessions, link verified accounts and stay admin-only',async()=>{
 const t=setup({guests:true}),d=await t.visit(),id=d.split('=')[1];assert.equal(await t.visit(d),d);
 let row=t.sql.prepare('SELECT * FROM visitor_devices WHERE id=?').get(id);assert.equal(row.visits,1);assert.equal(row.kind,'Điện thoại');assert.equal(row.os,'Android');assert.equal(row.user_id,null);
 t.sql.prepare('UPDATE visitor_devices SET last_seen=? WHERE id=?').run(Date.now()-31*60000,id);await t.visit(d);assert.equal(t.sql.prepare('SELECT visits FROM visitor_devices WHERE id=?').get(id).visits,2);
 assert.notEqual(await t.visit(),d,'same user-agent is not enough to merge people');
 assert.equal((await t.call('visit','POST',d,{}, {Origin:'https://evil.test'})).status,403);
 assert.equal((await t.call('admin/devices','GET',d)).status,401);
 const member=await t.login('member'),admin=await t.login('admin');assert.equal((await t.call('admin/devices','GET',member)).status,403);
 await t.visit(d+'; '+member);row=t.sql.prepare('SELECT * FROM visitor_devices WHERE id=?').get(id);assert.equal(row.user_id,'member');assert.equal(row.rank_user_id,'member');
 const signedIn=(await (await t.call('admin/devices?q='+id,'GET',admin)).json()).rows[0];
 assert.equal(signedIn.user_id,'member');assert.match(signedIn.rankingName,/^Người học #[0-9A-F]{10}$/);
 await t.visit(d);row=t.sql.prepare('SELECT * FROM visitor_devices WHERE id=?').get(id);assert.equal(row.user_id,null);assert.equal(row.rank_user_id,'member');
 const list=await(await t.call('admin/devices?q='+id,'GET',admin)).json();assert.equal(list.rows.length,1);assert.equal(list.totals.total,1);assert.equal(list.rows[0].id,id);
 assert.equal(list.rows[0].user_id,null);assert.equal(list.rows[0].rankingName,signedIn.rankingName);
 assert.equal('user_agent'in row,false);assert.equal('ip'in row,false);
});
test('only signed-in viewers receive per-subject totals for ranked accounts and anonymous learners',async()=>{
 const t=setup({guests:true}),viewer=await t.login('viewer'),learner=await t.login('privateLearner'),guest=await t.visit();
 await t.call('profile','PUT',viewer,{displayName:'Người xem'});
 await t.call('profile','PUT',learner,{displayName:'Người học thử'});
 const [a,b]=t.sql.prepare("SELECT id FROM question_catalog WHERE subject='Chính trị' LIMIT 2").all();
 const c=t.sql.prepare("SELECT id FROM question_catalog WHERE subject='Hóa sinh' LIMIT 1").get();
 const stats={[a.id]:{n:5,ok:2,last:0},[b.id]:{n:1,ok:0,last:0},[c.id]:{n:2,ok:1,last:1},'unofficial|x':{n:1,ok:1,last:1}};
 const modifiedAt=Date.now();
 assert.equal((await t.call('backup','PUT',learner,{schema:1,revision:0,modifiedAt,data:{stats,hist:[]}})).status,200);
 assert.equal((await t.call('visitor-progress','POST',guest,{modifiedAt,stats})).status,200);
 const path='leaderboard?subject='+encodeURIComponent('Chính trị');
 const signed=await(await t.call(path,'GET',viewer)).json();
 const account=signed.rows.find(r=>r.name==='Người học thử'),anonymous=signed.rows.find(r=>r.name.startsWith('Người học #'));
 assert.equal(account.rank,anonymous.rank);
 assert.deepEqual(account.progress,anonymous.progress);
 assert.equal(account.progress.length,signed.subjects.length);
 const course=account.progress.find(c=>c.subject==='Chính trị');
 const {total}=t.sql.prepare("SELECT COUNT(*) total FROM question_catalog WHERE subject='Chính trị'").get();
 assert.deepEqual(course,{subject:'Chính trị',total,answered:2,correct:1});
 assert.equal(account.progress.reduce((n,item)=>n+item.answered,0),3);
 assert.equal(account.progress.reduce((n,item)=>n+item.correct,0),account.overallCorrect);
 assert(signed.mine.progress.every(item=>item.answered===0&&item.correct===0));
 const raw=JSON.stringify(signed);
 for(const secret of [a.id,'privateLearner','@gmail.com',guest.split('=')[1],'unofficial|x','"stats"','"hist"','"identity"'])assert(!raw.includes(secret));
 t.sql.exec('UPDATE sessions SET expires_at=0');
 for(const cookie of [guest,viewer,'']){
   const board=await(await t.call(path+'&progress=1','GET',cookie)).json();
   assert.equal(board.namesVisible,false);
   for(const r of [...board.rows,board.mine].filter(Boolean)){
     assert(!('progress' in r));assert(!('counts' in r));
   }
 }
});

test('off-page personal progress does not change the page size or break ties',async()=>{
 const t=setup({guests:true}),viewer=await t.login('zzz');
 await t.call('profile','PUT',viewer,{displayName:'Người xem'});
 const insert=t.sql.prepare('INSERT INTO profiles(user_id,email,display_name,created_at) VALUES(?,?,?,0)');
 for(let i=0;i<31;i++)insert.run('a'+i,'user'+i+'@example.test','Học viên '+i);
 const first=await(await t.call('leaderboard','GET',viewer)).json();
 const last=await(await t.call('leaderboard?offset=30','GET',viewer)).json();
 assert.equal(first.rows.length,30);
 assert(!first.rows.some(r=>r.me));
 assert.equal(last.rows.length,2);
 assert.deepEqual(last.rows.find(r=>r.me),first.mine);
 assert.equal(first.mine.rank,1);
 assert.equal(first.mine.progress.length,first.subjects.length);
});

test('leaderboard counts tied learners, paginates by position, and recovers if the last page disappears',async ctx=>{
 const t=setup({guests:true});ctx.after(()=>t.sql.close());
 const get=async offset=>(await t.call('leaderboard?limit=10&subject='+encodeURIComponent('Hóa sinh')+'&offset='+offset)).json();
 assert.equal((await get(0)).total,0);
 const insert=t.sql.prepare('INSERT INTO profiles(user_id,email,display_name,created_at) VALUES(?,?,?,0)');
 for(let i=0;i<21;i++)insert.run('id'+i,i+'@example.com','Học viên '+i);
 const pages=await Promise.all([0,10,20].map(get));
 assert.deepEqual(pages.map(p=>[p.offset,p.limit,p.total,p.rows.length]),[[0,10,21,10],[10,10,21,10],[20,10,21,1]]);
 assert.equal(new Set(pages.flatMap(p=>p.rows.map(r=>r.contact))).size,21);
 assert(pages.every(p=>p.rows.every(r=>r.rank===1)));
 t.sql.exec("UPDATE profiles SET blocked=1 WHERE user_id='id9'");
 const last=await get(10),stale=await get(20);
 assert.equal(last.total,20);assert.equal(last.rows.length,10);
 assert.equal(stale.offset,0);assert.deepEqual(stale.rows,(await get(0)).rows);
});

test('guest rankings hide names server-side and use other subjects to break ties',async()=>{
 const t=setup({guests:true}),a=await t.login('a'),b=await t.login('b'),g=await t.visit();
 await t.call('profile','PUT',a,{displayName:'Tên thật A'});await t.call('profile','PUT',b,{displayName:'Tên thật B'});
 const p=t.sql.prepare("SELECT id FROM question_catalog WHERE subject='Chính trị' LIMIT 2").all().map(q=>q.id);
 const other=t.sql.prepare("SELECT id FROM question_catalog WHERE subject<>'Chính trị' LIMIT 3").all().map(q=>q.id);
 const stats=ids=>Object.fromEntries(ids.map(id=>[id,{n:1,ok:1,last:1}]));
 for(const [cookie,ids]of [[a,[p[0],other[0],other[1]]],[b,[p[0],other[0]]]])assert.equal((await t.call('backup','PUT',cookie,{schema:1,revision:0,modifiedAt:Date.now(),data:{stats:stats(ids),hist:[]}})).status,200);
 assert.equal((await t.call('visitor-progress','POST',g,{modifiedAt:Date.now(),stats:stats([p[0],...other,'fake|id'])})).status,200);
 const response=await t.call('leaderboard?subject='+encodeURIComponent('Chính trị'),'GET',g);const raw=await response.text(),board=JSON.parse(raw);
 assert.equal(board.namesVisible,false);assert(!raw.includes('Tên thật'));assert(!raw.includes('@gmail.com'));assert(!raw.includes(g.split('=')[1]));assert.equal(board.rows.length,3);assert(board.subjects.includes('Tiếng Anh 1'));
 const admin=await t.login('admin'),devices=await (await t.call('admin/devices','GET',admin)).json();
 assert.equal(devices.rows.find(row=>row.id===g.split('=')[1]).rankingName,board.mine.name);
 assert.equal(board.mine.correct,1);assert.equal(board.mine.otherCorrect,3);assert.equal(board.mine.rank,1);assert.deepEqual(board.rows.map(r=>r.rank),[1,2,3]);
 const signed=await(await t.call('leaderboard?subject='+encodeURIComponent('Chính trị'),'GET',a)).json();assert.equal(signed.namesVisible,true);assert.equal(signed.mine.rank,2);assert(signed.rows.some(r=>r.name==='Tên thật B'));
 const overall=await(await t.call('leaderboard','GET',g)).json();assert.equal(overall.mine.correct,4);assert.equal(overall.mine.otherCorrect,0);
 assert.equal((await t.call('visitor-progress','POST','',{modifiedAt:Date.now(),stats:{}})).status,400);
 assert.equal((await t.call('profile','PUT',g,{displayName:'Guest name'})).status,401);
 await t.visit(g+'; '+a);const linked=await(await t.call('leaderboard','GET',g)).json();assert.equal(linked.rows.length,2,'claimed guest is not ranked twice');assert.equal(linked.mine.correct,3);assert.equal(linked.namesVisible,false);
});

test('admin learner list includes guests with official progress, filters and no signed-in duplicate',async()=>{
 const t=setup({guests:true}),admin=await t.login('admin'),member=await t.login('member');
 const guest=await t.visit(),empty=await t.visit(),id=guest.split('=')[1];
 const list=async(query='')=>await (await t.call('admin/users?'+query,'GET',admin)).json();
 assert.equal((await t.call('admin/users','GET',guest)).status,401);
 assert.equal((await t.call('admin/users','GET',member)).status,403);
 assert.equal((await t.call('admin/users?scope=bad','GET',admin)).status,400);
 const [a,b]=t.sql.prepare('SELECT id FROM question_catalog LIMIT 2').all();
 const stats={[a.id]:{n:3,ok:2,last:0},[b.id]:{n:1,ok:0,last:0},'custom|x':{n:1,ok:1,last:1}};
 const modifiedAt=Date.now();
 await t.call('visitor-progress','POST',guest,{stats,modifiedAt});
 await t.call('backup','PUT',member,{schema:1,revision:0,modifiedAt,data:{stats,hist:[]}});
 const all=await list();
 assert.deepEqual(all.totals,{total:4,accounts:2,guests:2,blocked:0});
 const row=all.rows.find(r=>r.device_id===id),user=all.rows.find(r=>r.user_id==='member');
 assert.deepEqual([row.correct,row.answered,user.correct,user.answered],[1,2,1,2]);
 assert.equal(all.rows.find(r=>r.device_id===empty.split('=')[1]).answered,0);
 assert.equal(row.user_id,null);
 assert.equal(row.email,null);
 assert(!('rank_user_id' in row||'answers' in row));
 const board=await (await t.call('leaderboard','GET',guest)).json();
 assert.equal(row.display_name,board.mine.name);
 const detail=await (await t.call('admin/guest-progress?deviceId='+id,'GET',admin)).json();
 assert.equal(detail.device.rankingName,row.display_name);
 for(const q of [row.display_name,row.display_name.slice(-10).toLowerCase(),id.slice(0,8),id]){
   assert.deepEqual((await list('q='+encodeURIComponent(q))).rows.map(r=>r.device_id),[id]);
 }
 assert.equal((await list('scope=guests')).rows.length,2);
 assert.equal((await list('scope=accounts')).rows.length,2);
 assert.equal((await list('q=member%40gmail.com')).rows[0].user_id,'member');
 await t.visit(guest+'; '+member);
 assert.equal((await list()).totals.guests,1);
 assert(!(await list()).rows.some(r=>r.device_id===id));
 await t.visit(guest);
 const returned=(await list('scope=guests&q='+id)).rows[0];
 assert.equal(returned.correct,1);
 assert(!JSON.stringify(returned).includes('member'));
 const devices=await (await t.call('admin/devices?q='+id,'GET',admin)).json();
 assert.equal(returned.display_name,devices.rows[0].rankingName);
 await t.call('admin/block','POST',admin,{userId:'member',blocked:true});
 assert.deepEqual((await list('scope=blocked')).rows.map(r=>r.user_id),['member']);
});

test('admin learner pagination uses stable account and device keys even at identical timestamps',async()=>{
 const t=setup({guests:true}),admin=await t.login('admin');
 for(let i=0;i<33;i++)await t.visit();
 t.sql.exec('UPDATE visitor_devices SET first_seen=1');
 const page=async offset=>await (await t.call('admin/users?scope=guests&offset='+offset,'GET',admin)).json();
 const a=await page(0),b=await page(30);
 assert.equal(a.totals.guests,33);
 assert.equal(a.rows.length,30);
 assert.equal(b.rows.length,3);
 assert.equal(new Set([...a.rows,...b.rows].map(r=>r.device_id)).size,33);
});

test('only verified admin sees guest progress per browser and subject, without account or answer data',async()=>{
 const t=setup({guests:true}),admin=await t.login('admin'),member=await t.login('other'),g=await t.visit();
 const id=g.split('=')[1],path='admin/guest-progress?deviceId='+id;
 const view=async()=>await (await t.call(path,'GET',admin)).json();
 assert.equal((await t.call(path,'GET',g)).status,401);
 assert.equal((await t.call(path,'GET',member)).status,403);
 assert.equal((await t.call('admin/guest-progress?deviceId=x','GET',admin)).status,400);
 assert.equal((await t.call(path.replace(id,crypto.randomUUID()),'GET',admin)).status,404);
 assert.equal((await view()).device.updated_at,null);
 const [a,b]=t.sql.prepare("SELECT id FROM question_catalog WHERE subject='Chính trị' ORDER BY id LIMIT 2").all().map(r=>r.id);
 const other=t.sql.prepare("SELECT id FROM question_catalog WHERE subject<>'Chính trị' LIMIT 1").get().id;
 const stat=ok=>({n:2,ok,last:0});
 const now=Date.now();
 const put=(stats,when,submitted)=>t.call('visitor-progress','POST',g,{stats,submitted,modifiedAt:now+when});
 assert.equal((await put({},0)).status,200);
 assert((await view()).device.updated_at);
 assert.equal((await put({[a]:stat(1),[b]:stat(0),unknown:stat(1)},1)).status,200);
 let data=await view();
 assert.equal(data.device.id,id);
 assert.equal(data.subjects.flatMap(s=>s.questions).length,2);
 assert.deepEqual(data.subjects.find(s=>s.subject==='Chính trị').questions,[{id:a,correct:true},{id:b,correct:false}]);
 assert(!('answers' in data.device));assert(!('rank_user_id' in data.device));
 await t.visit(g+'; '+member);
 assert.equal((await t.call(path,'GET',admin)).status,404);
 assert.equal((await (await t.call('admin/devices?guests=1','GET',admin)).json()).rows.length,0);
 await t.visit(g);
 assert.equal((await (await t.call('admin/devices?guests=1','GET',admin)).json()).rows.length,1);
 t.sql.prepare('UPDATE visitor_scores SET updated_at=0').run();
 const snapshot={[other]:stat(1)};
 await put(snapshot,2);
 await put(snapshot,3,{[b]:stat(1),[a]:stat(0)});
 data=await view();
 assert.deepEqual(data.subjects.flatMap(s=>s.questions),[{id:a,correct:true},{id:b,correct:true}]);
 assert(!JSON.stringify(data).includes('other@gmail.com'));
 assert.equal((await (await t.call('leaderboard','GET',g)).json()).rows.length,0);
 t.sql.close();
});
