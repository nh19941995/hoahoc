import { answerIndices, validSelection, selected, isCorrect } from '../answers.js';
import {validPassword,createPassword,checkPassword} from './room-password.mjs';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(error,status=400)=>json({error},status);
const rows=async s=>(await s.all()).results;
export const vietnamDay=(now=Date.now())=>new Date(now+7*3600000).toISOString().slice(0,10);
export async function ensureWallet(db,id,now=Date.now()){
 await db.batch([
   db.prepare('INSERT OR IGNORE INTO wallets(user_id) VALUES (?)').bind(id),
   db.prepare("INSERT OR IGNORE INTO coin_ledger VALUES (?,?,10,'welcome',?)").bind('welcome:'+id,id,now)
 ]);
}
export async function settle(db,code,now=Date.now()){
 await db.batch([
  db.prepare("UPDATE duels SET status='cancelled',result='expired',completed_at=? WHERE code=? AND status='waiting' AND expires_at<=?").bind(now,code,now),
  db.prepare(`UPDATE duels SET status='finished',completed_at=?,
   result=CASE WHEN host_answers IS NULL AND guest_answers IS NULL THEN 'void'
     WHEN host_answers IS NOT NULL AND guest_answers IS NOT NULL AND host_score=guest_score THEN 'draw' ELSE 'win' END,
   winner_id=CASE WHEN host_answers IS NULL AND guest_answers IS NULL THEN NULL
     WHEN host_answers IS NULL THEN guest_id WHEN guest_answers IS NULL THEN host_id
     WHEN host_score>guest_score THEN host_id WHEN guest_score>host_score THEN guest_id ELSE NULL END
   WHERE code=? AND status='active' AND ((host_answers IS NOT NULL AND guest_answers IS NOT NULL) OR deadline<=?)`).bind(now,code,now)
 ]);
}
async function clearExpired(db,id,now){
 const seat=await db.prepare('SELECT code FROM duel_seats WHERE user_id=?').bind(id).first();
 if(seat)await settle(db,seat.code,now);
}
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;}
function roomCode(){return [...crypto.getRandomValues(new Uint8Array(8))].map(b=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b%32]).join('');}
async function room(db,code,id,now){
 let r=await db.prepare('SELECT * FROM duels WHERE code=?').bind(code).first();
 if(!r||![r.host_id,r.guest_id].includes(id))return null;
 await settle(db,code,now);r=await db.prepare('SELECT * FROM duels WHERE code=?').bind(code).first();
 const people=await rows(db.prepare('SELECT user_id,display_name,avatar_id,avatar_frame FROM profiles WHERE user_id IN (?,?)').bind(r.host_id,r.guest_id||''));
 const person=uid=>{const p=people.find(x=>x.user_id===uid);return p?{name:p.display_name||'Người học',avatar:p.avatar_id,frame:p.avatar_frame}:null;};
 const host=r.host_id===id,finished=['finished','cancelled'].includes(r.status);
 const q=JSON.parse(r.questions),ownAnswers=host?r.host_answers:r.guest_answers;
 return {code:r.code,status:r.status,subject:r.subject,host:person(r.host_id),guest:person(r.guest_id),isHost:host,
   stake:r.stake,entryCost:r.entry_cost,winPayout:r.win_payout,rulesVersion:r.rules_version,
   expiresAt:r.expires_at,deadline:r.deadline,serverTime:now,submitted:ownAnswers!==null,opponentSubmitted:(host?r.guest_answers:r.host_answers)!==null,
   questions:r.status==='waiting'||r.status==='cancelled'?[]:q.map(x=>finished?x:({id:x.id,question:x.question,options:x.options,multiple:selected(x.answer).length>1})),
   ownAnswers:ownAnswers?JSON.parse(ownAnswers):null,
   ...(finished?{hostScore:r.host_score,guestScore:r.guest_score,result:r.result,outcome:r.winner_id?(r.winner_id===id?'win':'loss'):r.result}: {})};
}
export async function game(request,env,profile,readBody){
 const db=env.DB,id=profile.user_id,url=new URL(request.url),path=url.pathname,method=request.method,now=Date.now();
 await ensureWallet(db,id,now);
 let input={};if(method==='POST'){try{input=await readBody(request);if(!input||typeof input!=='object')throw Error();}catch{return fail('Yêu cầu không hợp lệ.');}}
 try{
 if(path==='/api/game/wallet'&&method==='GET'){
   await clearExpired(db,id,now);
   const wallet=await db.prepare('SELECT coins,streak,last_day FROM wallets WHERE user_id=?').bind(id).first();
   const today=vietnamDay(now),yesterday=vietnamDay(now-86400000);
   return json({...wallet,streak:[today,yesterday].includes(wallet.last_day)?wallet.streak:0,claimedToday:wallet.last_day===today,today,
     avatar:profile.avatar_id,frame:profile.avatar_frame,owned:(await rows(db.prepare('SELECT avatar_id FROM owned_avatars WHERE user_id=?').bind(id))).map(x=>x.avatar_id),
     shop:await rows(db.prepare('SELECT id,price FROM avatar_catalog ORDER BY price').bind()),
     active:(await db.prepare('SELECT code FROM duel_seats WHERE user_id=?').bind(id).first())?.code||null,
     recent:await rows(db.prepare('SELECT code,subject,status,created_at FROM duels WHERE host_id=? OR guest_id=? ORDER BY created_at DESC LIMIT 10').bind(id,id)),
     history:await rows(db.prepare('SELECT delta,reason,created_at FROM coin_ledger WHERE user_id=? ORDER BY created_at DESC,event_id DESC LIMIT 20').bind(id))});
 }
 if(path==='/api/game/study'&&method==='POST'){
   if(input.day!==vietnamDay(now)||!Array.isArray(input.answers)||!input.answers.length||input.answers.length>2000)return fail('Chỉ nhận thưởng cho bài đã hoàn thành trong hôm nay (giờ Việt Nam).');
   const valid=input.answers.filter(a=>a&&typeof a.id==='string'&&a.id.length<=200&&validSelection(a.answer));
   if(valid.length!==input.answers.length)return fail('Đáp án bài học không hợp lệ.');
   // Validate a completed answer against the official catalogue; never trust client XP, coins or dates.
   const official=await db.prepare('SELECT options FROM question_catalog WHERE id=?').bind(valid[0].id).first();
   if(!official||!validSelection(valid[0].answer,JSON.parse(official.options).length))return fail('Hoàn thành bài trong bộ đề của web để nhận thưởng.');
   const result=await db.prepare('INSERT OR IGNORE INTO study_days VALUES (?,?,?)').bind(id,vietnamDay(now),now).run();
   const w=await db.prepare('SELECT coins,streak FROM wallets WHERE user_id=?').bind(id).first();
   return json({...w,added:result.meta.changes?2+(w.streak%7===0?5:0):0,claimedToday:true});
 }
 if(path==='/api/game/avatar/buy'&&method==='POST'){
   const a=await db.prepare('SELECT id FROM avatar_catalog WHERE id=?').bind(String(input.avatar||'')).first();if(!a)return fail('Avatar không tồn tại.');
   await db.prepare('INSERT OR IGNORE INTO owned_avatars VALUES (?,?,?)').bind(id,a.id,now).run();
   return json({ok:true});
 }
 if(path==='/api/game/avatar/equip'&&method==='POST'){
   const avatar=String(input.avatar||'');
   if(avatar!=='default'&&!await db.prepare('SELECT avatar_id FROM owned_avatars WHERE user_id=? AND avatar_id=?').bind(id,avatar).first())return fail('Bạn chưa sở hữu avatar này.',403);
   await db.prepare('UPDATE profiles SET avatar_id=? WHERE user_id=?').bind(avatar,id).run();return json({ok:true,avatar});
 }
 if(path==='/api/game/subjects'&&method==='GET')return json({subjects:await rows(db.prepare('SELECT subject,COUNT(*) count FROM question_catalog GROUP BY subject HAVING COUNT(*)>=10 ORDER BY subject').bind())});
 if(path==='/api/game/lobby'&&method==='GET'){
   const offset=Math.max(0,Math.min(100000,Number.parseInt(url.searchParams.get('offset')||'0',10)||0));
   const rooms=await rows(db.prepare("SELECT d.code,d.subject,d.stake,d.entry_cost AS entryCost,d.win_payout AS winPayout,d.expires_at AS expiresAt,p.display_name AS hostName,p.avatar_id AS avatar,p.avatar_frame AS frame,d.host_id=? AS mine FROM duels d JOIN profiles p ON p.user_id=d.host_id WHERE d.status='waiting' AND d.rules_version=2 AND d.expires_at>? AND p.blocked=0 ORDER BY d.created_at DESC,d.code LIMIT 30 OFFSET ?").bind(id,now,offset));
   return json({rooms,offset,next:rooms.length===30?offset+30:null,serverTime:now});
 }
 if(path==='/api/game/create'&&method==='POST'){
   if(!profile.display_name)return fail('Hãy đặt tên hiển thị trước khi thách đấu.');
   if(!validPassword(input.password))return fail('Mật khẩu phòng phải là chuỗi ký tự.');
   if(!Number.isSafeInteger(input.stake)||input.stake<5||input.stake>100000||input.stake%5!==0)return fail('Mức cược phải là bội số của 5, từ 5 đến 100.000 coin.');
   await clearExpired(db,id,now);
   if(await db.prepare('SELECT code FROM duel_seats WHERE user_id=?').bind(id).first())return fail('Bạn đang có một phòng. Hãy tiếp tục hoặc hủy phòng chờ.',409);
   const questions=await rows(db.prepare('SELECT id,question,options,answer FROM question_catalog WHERE subject=? ORDER BY RANDOM() LIMIT 10').bind(String(input.subject||'')));
   if(questions.length!==10)return fail('Môn học không hợp lệ.');
   const prepared=questions.map(q=>{const correct=answerIndices(q.answer,JSON.parse(q.options).length),options=shuffle(JSON.parse(q.options).map((text,index)=>({text,index})));return {id:q.id,question:q.question,options:options.map(o=>o.text),answer:correct.length===1?options.findIndex(o=>o.index===correct[0]):options.flatMap((o,i)=>correct.includes(o.index)?[i]:[])};});
   const code=roomCode();
   const secret=await createPassword(input.password);
   await db.prepare('INSERT INTO duels(code,host_id,subject,questions,created_at,expires_at,rules_version,stake,entry_cost,win_payout,password_salt,password_hash) VALUES (?,?,?,?,?,?,2,?,?,?,?,?)').bind(code,id,input.subject,JSON.stringify(prepared),now,now+600000,input.stake,input.stake,input.stake+input.stake/5,secret.salt,secret.hash).run();
   return json(await room(db,code,id,now));
 }
 if(path==='/api/game/join'&&method==='POST'){
   if(!profile.display_name)return fail('Hãy đặt tên hiển thị trước khi thách đấu.');
   const code=String(input.code||'').trim().toUpperCase();await clearExpired(db,id,now);await settle(db,code,now);
   const existing=await db.prepare('SELECT host_id,guest_id,status,expires_at,rules_version,password_salt,password_hash FROM duels WHERE code=?').bind(code).first();
   if(existing?.guest_id===id||existing?.host_id===id)return json(await room(db,code,id,now));
   if(!existing||existing.status!=='waiting'||existing.expires_at<=now)return fail('Phòng không tồn tại, đã hết hạn hoặc đã đủ người.',409);
   if(existing.rules_version===2){
     const bucket=Math.floor(now/60000);
     const attempt=await db.prepare('INSERT INTO duel_join_attempts(user_id,bucket,attempts) VALUES (?,?,1) ON CONFLICT(user_id) DO UPDATE SET bucket=excluded.bucket,attempts=CASE WHEN duel_join_attempts.bucket=excluded.bucket THEN duel_join_attempts.attempts+1 ELSE 1 END WHERE duel_join_attempts.bucket<>excluded.bucket OR duel_join_attempts.attempts<10').bind(id,bucket).run();
     if(!attempt.meta.changes)return fail('Bạn đã thử quá nhiều lần. Vui lòng chờ một phút.',429);
     if(!await checkPassword(input.password,existing.password_salt,existing.password_hash))return fail('Mật khẩu phòng không đúng.',403);
   }
   const changed=await db.prepare("UPDATE duels SET guest_id=?,status='active',started_at=?,deadline=? WHERE code=? AND status='waiting' AND guest_id IS NULL AND host_id<>? AND expires_at>? AND EXISTS(SELECT 1 FROM profiles WHERE user_id=host_id AND blocked=0)").bind(id,now,now+300000,code,id,now).run();
   if(!changed.meta.changes)return fail('Phòng không tồn tại, đã hết hạn hoặc đã đủ người.',409);
   return json(await room(db,code,id,now));
 }
 if(path==='/api/game/room'&&method==='GET'){
   const r=await room(db,String(url.searchParams.get('code')||'').toUpperCase(),id,now);
   return r?json(r):fail('Bạn không ở trong phòng này.',404);
 }
 if(path==='/api/game/cancel'&&method==='POST'){
   const code=String(input.code||'').toUpperCase();
   await db.prepare("UPDATE duels SET status='cancelled',result='cancelled',completed_at=? WHERE code=? AND host_id=? AND status='waiting'").bind(now,code,id).run();
   const r=await room(db,code,id,now);return r?json(r):fail('Không tìm thấy phòng.',404);
 }
 if(path==='/api/game/submit'&&method==='POST'){
   const code=String(input.code||'').toUpperCase();
   const r=await db.prepare('SELECT * FROM duels WHERE code=?').bind(code).first();
   if(!r||![r.host_id,r.guest_id].includes(id))return fail('Bạn không ở trong phòng này.',403);
   if(r.status!=='active'||r.deadline<=now){await settle(db,code,now);return json(await room(db,code,id,now));}
   const q=JSON.parse(r.questions),a=input.answers;
   if(!Array.isArray(a)||a.length!==q.length||a.some((v,i)=>!validSelection(v,q[i].options.length,true)))return fail('Đáp án không hợp lệ.');
   const score=a.reduce((n,v,i)=>n+(isCorrect(v,q[i].answer)?1:0),0),side=id===r.host_id?'host':'guest';
   await db.prepare(`UPDATE duels SET ${side}_answers=?,${side}_score=? WHERE code=? AND status='active' AND deadline>? AND ${side}_answers IS NULL`).bind(JSON.stringify(a),score,code,now).run();
   await settle(db,code,now);return json(await room(db,code,id,now));
 }
 return fail('Không tìm thấy chức năng.',404);
 }catch(e){
   const message=String(e.message||e);
   if(message.includes('INSUFFICIENT_COINS'))return fail('Bạn chưa đủ coin. Hoàn thành bài mỗi ngày để nhận thêm coin.',409);
   if(message.includes('duel_seats'))return fail('Bạn đã có một trận đang chờ hoặc đang diễn ra.',409);
   throw e;
 }
}
