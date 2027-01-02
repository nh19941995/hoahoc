import {isAdmin} from './community.mjs';
import {visitorIdentity} from './devices.mjs';
import {guestAlias,rankingAlias} from './identity.mjs';
import {contacts,chatPerson,availability} from './contacts.mjs';

const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(error,status=400)=>json({error},status);
const rows=async stmt=>(await stmt.all()).results;

// Read-only moderation. No updates to either participant's unread indicators.
export async function adminChats(request,env,profile){
 if(!isAdmin(profile,env))return fail('Chỉ quản trị viên được truy cập.',403);
 if(request.method!=='GET')return fail('Không hỗ trợ thao tác.',405);
 const params=new URL(request.url).searchParams,db=env.DB;
 const message=Number(params.get('message'));
 const pair=async r=>{
   const label=async(id,name,username)=>({
     name:name||await rankingAlias(id),detail:id.startsWith('d:')?'Khách':username?'@'+username:'Tài khoản'
   });
   return [await label(r.sender,r.a,r.ua),await label(r.recipient,r.b,r.ub)];
 };
 const select=(extra='')=>`SELECT ${extra}m.id,m.sender,m.recipient,m.body,m.created_at,a.display_name a,b.display_name b,
   a.username ua,b.username ub FROM direct_messages m
   LEFT JOIN profiles a ON m.sender LIKE 'u:%' AND a.user_id=substr(m.sender,3)
   LEFT JOIN profiles b ON m.recipient LIKE 'u:%' AND b.user_id=substr(m.recipient,3)`;
 if(params.has('message')){
   if(!Number.isSafeInteger(message)||message<1)return fail('Mã tin nhắn không hợp lệ.');
   const anchor=await db.prepare(select()+' WHERE m.id=?').bind(message).first();
   if(!anchor)return fail('Không tìm thấy cuộc trò chuyện.',404);
   const {sender,recipient}=anchor,before=Number(params.get('before'));
   const list=await rows(db.prepare(`SELECT id,body,created_at,read_at,sender=? firstSender FROM direct_messages
     WHERE ((sender=? AND recipient=?) OR (sender=? AND recipient=?)) AND id<? ORDER BY id DESC LIMIT 51`)
     .bind(sender,sender,recipient,recipient,sender,Number.isSafeInteger(before)&&before>0?before:Number.MAX_SAFE_INTEGER));
   return json({people:await pair(anchor),messages:list.slice(0,50).reverse(),more:list.length>50});
 }
 const offset=Math.max(0,parseInt(params.get('offset'),10)||0);
 const list=await rows(db.prepare(`WITH pairs AS (
   SELECT MAX(id) last,COUNT(*) total FROM direct_messages
   GROUP BY min(sender,recipient),max(sender,recipient) ORDER BY last DESC LIMIT 31 OFFSET ?
 ) ${select('pairs.total,')} JOIN pairs ON m.id=pairs.last ORDER BY m.id DESC`).bind(offset));
 const result=await Promise.all(list.slice(0,30).map(async r=>({
   message:r.id,people:await pair(r),last:r.body.slice(0,180),time:r.created_at,total:r.total
 })));
 return json({rows:result,more:list.length>30});
}

// Only the admin support inbox uses raw account or device identifiers.
async function recipient(db,thread){
 const id=thread.slice(2);
 if(thread.startsWith('d:')){
   const d=await db.prepare('SELECT id,rank_user_id,user_id FROM visitor_devices WHERE id=?').bind(id).first();
   if(d)return {name:await guestAlias(id,d.rank_user_id),detail:'Khách · ID '+id.slice(0,8),guest:true,away:!!d.user_id};
 }else if(thread.startsWith('u:')){
   const p=await db.prepare('SELECT display_name,email,avatar_id,avatar_frame,blocked FROM profiles WHERE user_id=?').bind(id).first();
   if(p)return {name:p.display_name||'Chưa đặt tên',detail:p.email,avatar:p.avatar_id,frame:p.avatar_frame,blocked:!!p.blocked};
 }
 return null;
}

async function inbox(db,params){
 const offset=Math.min(100000,Math.max(0,parseInt(params.get('offset'),10)||0));
 const {latest}=await db.prepare('SELECT MAX(id) latest FROM chat_messages').bind().first();
 if(latest&&Number(params.get('latest'))===latest)return json({unchanged:true});
 const list=await rows(db.prepare(`WITH latest AS (
   SELECT thread,MAX(id) AS last_id FROM chat_messages GROUP BY thread
   ORDER BY last_id DESC LIMIT 21 OFFSET ?
 )
 SELECT m.thread,m.body,m.from_admin,m.created_at,p.display_name,p.email,p.avatar_id,p.avatar_frame,d.id,d.rank_user_id,
   (SELECT COUNT(*) FROM chat_messages WHERE thread=m.thread AND from_admin=0 AND read_at IS NULL) unread
 FROM latest l JOIN chat_messages m ON m.id=l.last_id
 LEFT JOIN profiles p ON m.thread LIKE 'u:%' AND p.user_id=substr(m.thread,3)
 LEFT JOIN visitor_devices d ON m.thread LIKE 'd:%' AND d.id=substr(m.thread,3)
 ORDER BY m.id DESC`).bind(offset));
 const page=await Promise.all(list.slice(0,20).map(async ({display_name,email,avatar_id,avatar_frame,id,rank_user_id,...row})=>{
   const person=id?{name:await guestAlias(id,rank_user_id),detail:'Khách · ID '+id.slice(0,8)}:
     email?{name:display_name||'Chưa đặt tên',detail:email,avatar:avatar_id,frame:avatar_frame}:null;
   return {...row,person};
 }));
 return json({rows:page,more:list.length>20,latest});
}

async function learnerInbox(db,viewer,params){
 const offset=Math.min(100000,Math.max(0,parseInt(params.get('offset'),10)||0));
 const list=await rows(db.prepare(`WITH recent AS (
   SELECT recipient peer,MAX(id) last_id FROM direct_messages WHERE sender=? GROUP BY recipient
   UNION ALL
   SELECT sender,MAX(id) FROM direct_messages WHERE recipient=? GROUP BY sender
 ), latest AS (
   SELECT peer,MAX(last_id) last_id FROM recent
   LEFT JOIN profiles p ON peer LIKE 'u:%' AND p.user_id=substr(peer,3)
   WHERE COALESCE(p.blocked,0)=0 GROUP BY peer ORDER BY last_id DESC LIMIT 21 OFFSET ?
 )
 SELECT l.peer,m.body,m.created_at,m.sender=? mine,
   (SELECT COUNT(*) FROM direct_messages WHERE recipient=? AND sender=l.peer AND read_at IS NULL) unread
 FROM latest l JOIN direct_messages m ON m.id=l.last_id ORDER BY m.id DESC`)
   .bind(viewer,viewer,offset,viewer,viewer));
 const people=await contacts(db,{identities:[viewer,...list.map(r=>r.peer)]});
 const page=await Promise.all(list.slice(0,20).map(async ({peer,...row})=>{
   const person=await chatPerson(people.get(viewer),people.get(peer));
   return {...row,thread:'c:'+person.contact,person};
 }));
 const {unread}=await db.prepare('SELECT COUNT(*) unread FROM chat_messages WHERE from_admin=1 AND read_at IS NULL AND thread=?').bind(viewer).first();
 return json({rows:page,more:list.length>20,supportUnread:unread});
}

const isReceipt=input=>Number.isSafeInteger(input?.readThrough)&&input.readThrough>0;
function messageText(input){
 const body=typeof input?.body==='string'?input.body.trim():'';
 return body&&body.length<=2000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(body)?body:'';
}
const offline='Khi trò chuyện với khách, cả hai cần đang online để gửi tin nhắn.';

async function directChat(db,params,viewer,other,input){
 const person=await chatPerson(viewer,other);
 const from=viewer.identity,to=other.identity;
 if(input===undefined){
   const since=Number(params.get('since')),before=Number(params.get('before'));
   const newer=Number.isSafeInteger(since)&&since>0;
   const cursor=newer?since:Number.isSafeInteger(before)&&before>0?before:Number.MAX_SAFE_INTEGER;
   const messages=await rows(db.prepare(`SELECT id,body,created_at,read_at,sender=? mine FROM direct_messages
     WHERE ((sender=? AND recipient=?) OR (sender=? AND recipient=?))
     AND id ${newer?'>=':'<'} ? ORDER BY id ${newer?'ASC':'DESC'} LIMIT 51`)
     .bind(from,from,to,to,from,cursor));
   return json({person,direct:true,messages:newer?messages:messages.slice(0,50).reverse(),more:messages.length>50});
 }
 if(isReceipt(input)){
   await db.prepare('UPDATE direct_messages SET read_at=? WHERE recipient=? AND sender=? AND read_at IS NULL AND id<=?')
     .bind(Date.now(),from,to,input.readThrough).run();
   return json({ok:true});
 }
 if(!person.canMessage)return fail(offline,403);
 const body=messageText(input);
 if(!body)return fail('Nhập tin nhắn từ 1 đến 2.000 ký tự.');
 // Per sender across all recipients, also bound total daily writes.
 const now=Date.now();
 const result=await db.prepare(`INSERT INTO direct_messages(sender,recipient,body,created_at)
   SELECT ?,?,?,? WHERE
   (SELECT COUNT(*) FROM direct_messages WHERE sender=? AND created_at>=?)<20 AND
   (SELECT COUNT(*) FROM direct_messages WHERE sender=? AND created_at>=?)<200 AND
   NOT EXISTS (SELECT 1 FROM (
     SELECT id FROM direct_messages WHERE created_at>=? ORDER BY created_at,id LIMIT 1
   ) WHERE id<=(SELECT MAX(id) FROM direct_messages)-7999)`)
   .bind(from,to,body,now,from,now-60000,from,now-86400000,Math.floor(now/86400000)*86400000).run();
 if(!result.meta.changes)return fail('Đã đạt giới hạn gửi tin. Hãy thử lại sau.',429);
 return json({ok:true});
}

export async function chat(request,env,profile,readBody){
 const {method,headers}=request,db=env.DB,url=new URL(request.url);
 if(!['GET','POST'].includes(method))return fail('Không hỗ trợ thao tác.',405);
 const admin=!!profile&&isAdmin(profile,env);
 const viewer=profile?'u:'+profile.user_id:'guest';
 if(headers.get('X-Chat-Viewer')!==viewer)return fail('Phiên đã thay đổi. Hãy tải lại trang.',409);
 let thread=headers.get('X-Chat-Thread'),person,identity=viewer,input;
 if(!profile){
   const device=await visitorIdentity(request,db);
   if(!device||device.user_id)return fail('Chưa nhận diện được khách. Hãy cho phép cookie và tải lại trang.',409);
   identity='d:'+device.id;
 }
 if(method==='GET'&&url.searchParams.has('summary')){
   const q=admin?'SELECT COUNT(*) unread FROM chat_messages WHERE from_admin=0 AND read_at IS NULL':
     `SELECT (SELECT COUNT(*) FROM chat_messages WHERE from_admin=1 AND read_at IS NULL AND thread=?)
       +(SELECT COUNT(*) FROM direct_messages m LEFT JOIN profiles p ON m.sender LIKE 'u:%' AND p.user_id=substr(m.sender,3)
         WHERE recipient=? AND read_at IS NULL AND COALESCE(p.blocked,0)=0) unread`;
   return json(await db.prepare(q).bind(...(admin?[]:[identity,identity])).first());
 }
 if(method==='POST'){
   try{input=await readBody(request)??{};}catch{return fail('Dữ liệu gửi không hợp lệ.');}
 }
 if(method==='GET'&&!admin&&url.searchParams.has('inbox'))return learnerInbox(db,identity,url.searchParams);
 if(thread?.startsWith('c:')){
   const code=thread.slice(2);
   if(!/^[a-f0-9]{32}$/.test(code))return fail('Mã liên hệ không hợp lệ.');
   const people=await contacts(db,{codes:[code],identities:[identity]});
   const me=people.get(identity),other=[...people.values()].find(r=>r.code===code);
   if(!me||!other||other.identity===identity)return fail('Không thể liên hệ người học này.',403);
   if(!admin&&!isAdmin(other,env))return directChat(db,url.searchParams,me,other,input);
   // A ranking shortcut to or from the administrator uses the existing support conversation.
   if(method==='POST'&&!isReceipt(input)&&!availability(me,other).canMessage)return fail(offline,403);
   thread=admin?other.identity:identity;
 }else if(!admin){
   if(thread)return fail('Mã liên hệ không hợp lệ.',403);
   thread=identity;
 }
 if(admin){
   if(!thread&&method==='GET')return inbox(db,url.searchParams);
   if(!thread||thread===viewer||thread.length>257)return fail('Hãy chọn người học để nhắn tin.');
   person=await recipient(db,thread);
   if(!person)return fail('Không tìm thấy người học.',404);
 }
 const sender=Number(admin);
 if(method==='GET'){
   const since=Number(url.searchParams.get('since'));
   if(Number.isSafeInteger(since)&&since>0){
     // Include the last message to refresh its read receipt.
     const messages=await rows(db.prepare(`SELECT id,body,from_admin,created_at,read_at FROM chat_messages
       WHERE thread=? AND id>=? ORDER BY id LIMIT 51`).bind(thread,since));
     return json({person,messages});
   }
   const before=Number(url.searchParams.get('before'));
   const messages=await rows(db.prepare(`SELECT id,body,from_admin,created_at,read_at FROM chat_messages
     WHERE thread=? AND id<? ORDER BY id DESC LIMIT 51`).bind(thread,Number.isSafeInteger(before)&&before>0?before:Number.MAX_SAFE_INTEGER));
   return json({person,messages:messages.slice(0,50).reverse(),more:messages.length>50});
 }
 if(isReceipt(input)){
   await db.prepare(`UPDATE chat_messages SET read_at=? WHERE thread=? AND from_admin=? AND read_at IS NULL AND id<=?`)
     .bind(Date.now(),thread,1-sender,input.readThrough).run();
   return json({ok:true});
 }
 if(person?.blocked)return fail('Tài khoản đã bị chặn.',403);
 const body=messageText(input);
 if(!body)return fail('Nhập tin nhắn từ 1 đến 2.000 ký tự.');
 // Check limits and insert atomically. Messages are append-only, so the first
 // ID of the UTC day and the last ID bound daily writes without a table scan.
 const now=Date.now();
 const result=await db.prepare(`INSERT INTO chat_messages(thread,from_admin,body,created_at)
   SELECT ?,?,?,? WHERE
   (SELECT COUNT(*) FROM chat_messages WHERE thread=? AND from_admin=? AND created_at>=?)<20 AND
   (SELECT COUNT(*) FROM chat_messages WHERE thread=? AND from_admin=? AND created_at>=?)<200 AND
   NOT EXISTS (SELECT 1 FROM (
     SELECT id FROM chat_messages WHERE created_at>=? ORDER BY created_at,id LIMIT 1
   ) WHERE id<=(SELECT MAX(id) FROM chat_messages)-7999)`)
   .bind(thread,sender,body,now,thread,sender,now-60000,thread,sender,now-86400000,Math.floor(now/86400000)*86400000).run();
 if(!result.meta.changes)return fail('Đã đạt giới hạn gửi tin. Hãy thử lại sau.',429);
 return json({ok:true});
}
