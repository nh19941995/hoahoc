import {isAdmin} from './community.mjs';
import {visitorIdentity} from './devices.mjs';
import {guestAlias} from './identity.mjs';

const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(error,status=400)=>json({error},status);
const rows=async stmt=>(await stmt.all()).results;

// A guest conversation stays with this browser, even after it has been linked
// to an account for ranking. Only an administrator can choose a recipient.
async function recipient(db,thread){
 const id=thread.slice(2);
 if(thread.startsWith('d:')){
   const d=await db.prepare('SELECT id,rank_user_id,user_id FROM visitor_devices WHERE id=?').bind(id).first();
   if(d)return {name:await guestAlias(id,d.rank_user_id),detail:'Khách · ID '+id.slice(0,8),guest:true,away:!!d.user_id};
 }else if(thread.startsWith('u:')){
   const p=await db.prepare('SELECT display_name,email,avatar_id,blocked FROM profiles WHERE user_id=?').bind(id).first();
   if(p)return {name:p.display_name||'Chưa đặt tên',detail:p.email,avatar:p.avatar_id,blocked:!!p.blocked};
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
 SELECT m.thread,m.body,m.from_admin,m.created_at,p.display_name,p.email,p.avatar_id,d.id,d.rank_user_id,
   (SELECT COUNT(*) FROM chat_messages WHERE thread=m.thread AND from_admin=0 AND read_at IS NULL) unread
 FROM latest l JOIN chat_messages m ON m.id=l.last_id
 LEFT JOIN profiles p ON m.thread LIKE 'u:%' AND p.user_id=substr(m.thread,3)
 LEFT JOIN visitor_devices d ON m.thread LIKE 'd:%' AND d.id=substr(m.thread,3)
 ORDER BY m.id DESC`).bind(offset));
 const page=await Promise.all(list.slice(0,20).map(async ({display_name,email,avatar_id,id,rank_user_id,...row})=>{
   const person=id?{name:await guestAlias(id,rank_user_id),detail:'Khách · ID '+id.slice(0,8)}:
     email?{name:display_name||'Chưa đặt tên',detail:email,avatar:avatar_id}:null;
   return {...row,person};
 }));
 return json({rows:page,more:list.length>20,latest});
}

export async function chat(request,env,profile,readBody){
 const {method,headers}=request,db=env.DB,url=new URL(request.url);
 if(!['GET','POST'].includes(method))return fail('Không hỗ trợ thao tác.',405);
 const admin=!!profile&&isAdmin(profile,env);
 const viewer=profile?'u:'+profile.user_id:'guest';
 if(headers.get('X-Chat-Viewer')!==viewer)return fail('Phiên đã thay đổi. Hãy tải lại trang.',409);
 let thread=headers.get('X-Chat-Thread'),person;
 if(!admin){
   if(thread)return fail('Bạn chỉ có thể nhắn với quản trị viên.',403);
   if(profile)thread=viewer;
   else{
     const device=await visitorIdentity(request,db);
     if(!device||device.user_id)return fail('Chưa nhận diện được khách. Hãy cho phép cookie và tải lại trang.',409);
     thread='d:'+device.id;
   }
 }
 if(method==='GET'&&url.searchParams.has('summary')){
   const q=admin?'SELECT COUNT(*) unread FROM chat_messages WHERE from_admin=0 AND read_at IS NULL':
     'SELECT COUNT(*) unread FROM chat_messages WHERE from_admin=1 AND read_at IS NULL AND thread=?';
   return json(await db.prepare(q).bind(...(admin?[]:[thread])).first());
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
 let input;
 try{input=await readBody(request);}catch{return fail('Dữ liệu gửi không hợp lệ.');}
 if(Number.isSafeInteger(input?.readThrough)&&input.readThrough>0){
   await db.prepare(`UPDATE chat_messages SET read_at=? WHERE thread=? AND from_admin=? AND read_at IS NULL AND id<=?`)
     .bind(Date.now(),thread,1-sender,input.readThrough).run();
   return json({ok:true});
 }
 if(person?.blocked)return fail('Tài khoản đã bị chặn.',403);
 const body=typeof input?.body==='string'?input.body.trim():'';
 if(!body||body.length>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(body))return fail('Nhập tin nhắn từ 1 đến 2.000 ký tự.');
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
