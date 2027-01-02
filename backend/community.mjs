import {normalizeUsername,validUsername} from './friends.mjs';
import {guestAlias} from './identity.mjs';
import {avatarFrames} from '../avatars.js';
export const isAdmin = (profile,env) => !!env.ADMIN_EMAIL && profile.email_verified === 1 && profile.email.toLowerCase() === env.ADMIN_EMAIL.toLowerCase();
export const publicSession = (profile,env) => ({userId:profile.user_id,email:profile.email,displayName:profile.display_name,username:profile.username||null,avatar:profile.avatar_id||'default',frame:profile.avatar_frame||'none',isAdmin:isAdmin(profile,env)});
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(message,status=400)=>json({error:message},status);
const text=(v,min,max)=>typeof v==='string' && v.trim().length>=min && v.trim().length<=max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v);
const rows=async stmt=>(await stmt.all()).results;
// A browser with a signed-in account already appears through its profile.
const learners=`WITH people AS (
 SELECT user_id,NULL device_id,display_name,email,blocked,created_at,avatar_id,avatar_frame,
        NULL browser,NULL os,NULL rank_user_id
 FROM profiles WHERE instr(lower(display_name||' '||email||' '||user_id),lower(?))>0
 UNION ALL
 SELECT NULL,id,NULL,NULL,0,first_seen,'default','none',browser,os,rank_user_id
 FROM visitor_devices WHERE user_id IS NULL AND
   (instr(lower(id),lower(?))>0 OR id IN (SELECT value FROM json_each(?)))
)`;

async function adminLearners(db,url,offset){
 const query=(url.searchParams.get('q')||'').trim().slice(0,100);
 const scope=url.searchParams.get('scope')||'all';
 const filters={all:'1',accounts:'user_id IS NOT NULL',guests:'device_id IS NOT NULL',blocked:'blocked=1'};
 if(!Object.hasOwn(filters,scope))return fail('Bộ lọc người học không hợp lệ.');
 const matches=[];
 // Resolve a complete temporary name only on explicit alias searches.
 const alias=/^(?:Người học\s*)?#?([0-9a-f]{10})$/i.exec(query);
 if(alias){
   const devices=await rows(db.prepare('SELECT id,rank_user_id FROM visitor_devices WHERE user_id IS NULL').bind());
   await Promise.all(devices.map(async d=>{
     if(await guestAlias(d.id,d.rank_user_id)==='Người học #'+alias[1].toUpperCase())matches.push(d.id);
   }));
 }
 const args=[query,query,JSON.stringify(matches)];
 const totals=await db.prepare(learners+` SELECT COUNT(*) total,COUNT(user_id) accounts,COUNT(device_id) guests,
   COUNT(CASE WHEN blocked=1 THEN 1 END) blocked FROM people`).bind(...args).first();
 // Page first so only 30 sets of answers are expanded, including empty progress.
 const page=await rows(db.prepare(learners+`, page AS (
   SELECT * FROM people WHERE ${filters[scope]} ORDER BY created_at DESC,user_id,device_id LIMIT 30 OFFSET ?
 )
 SELECT p.*,COUNT(c.id) answered,
   COUNT(CASE WHEN c.id IS NOT NULL AND
     (CASE WHEN p.device_id IS NOT NULL THEN j.value ELSE json_extract(j.value,'$.ok') END)>0 THEN 1 END) correct
 FROM page p LEFT JOIN backups b ON b.user_id=p.user_id
 LEFT JOIN visitor_scores s ON s.device_id=p.device_id
 LEFT JOIN json_each(CASE WHEN p.device_id IS NOT NULL THEN s.answers ELSE json_extract(b.payload,'$.stats') END) j ON 1=1
 LEFT JOIN question_catalog c ON c.id=j.key AND (p.device_id IS NOT NULL OR json_extract(j.value,'$.n')>0)
 GROUP BY p.user_id,p.device_id ORDER BY p.created_at DESC,p.user_id,p.device_id`).bind(...args,offset));
 const result=await Promise.all(page.map(async ({rank_user_id,...row})=>{
   if(row.device_id)row.display_name=await guestAlias(row.device_id,rank_user_id);
   return row;
 }));
 return json({rows:result,offset,totals,scope});
}
export async function community(request,env,profile,readBody) {
 const url=new URL(request.url),path=url.pathname,method=request.method,db=env.DB;
 const admin=isAdmin(profile,env),offset=Math.max(0,Math.min(100000,Number.parseInt(url.searchParams.get('offset')||'0',10)||0));
 if(path.startsWith('/api/admin/')&&!admin)return fail('Chỉ quản trị viên được truy cập.',403);
 let input;
 if(['POST','PUT','PATCH'].includes(method)){try{input=await readBody(request);}catch{return fail('Dữ liệu gửi không hợp lệ.');}}
 if(path==='/api/profile'&&method==='PUT'){
   if(!text(input?.displayName,2,40))return fail('Tên hiển thị cần từ 2 đến 40 ký tự.');
   const name=input.displayName.trim().replace(/\s+/g,' ');
   let username=profile.username||null;
   if(input.username!==undefined){username=normalizeUsername(input.username);if(!validUsername(username))return fail('Username cần 3–24 ký tự: chữ không dấu, số, dấu gạch dưới; bắt đầu bằng chữ hoặc số.');}
   try{if(input.username!==undefined)await db.prepare('UPDATE profiles SET display_name=?,username=? WHERE user_id=?').bind(name,username,profile.user_id).run();else await db.prepare('UPDATE profiles SET display_name=? WHERE user_id=?').bind(name,profile.user_id).run();}
   catch(e){if(String(e.message).includes('UNIQUE'))return fail('Username đã được sử dụng. Hãy chọn tên khác.',409);throw e;}
   return json({...publicSession(profile,env),displayName:name,username});
 }
 if(path==='/api/messages'&&method==='GET'){
   return json({rows:await rows(db.prepare('SELECT id,kind,body,question_id,parent_id,status,created_at FROM feedback WHERE owner_id=? ORDER BY id DESC LIMIT 50 OFFSET ?').bind(profile.user_id,offset)),offset});
 }
 if((path==='/api/messages'||path==='/api/reports')&&method==='POST'){
   if(!text(input?.body,3,2000))return fail('Nội dung cần từ 3 đến 2.000 ký tự.');
   const kind=path.endsWith('reports')?'report':'message';
   if(kind==='report'&&(!text(input.questionId,1,200)||!await db.prepare('SELECT id FROM question_catalog WHERE id=?').bind(input.questionId).first()))return fail('Chỉ báo cáo được câu hỏi trong bộ đề của web.');
   // One atomic insert enforces a per-account daily limit even under concurrent requests.
   const result=await db.prepare("INSERT INTO feedback(owner_id,kind,body,question_id,created_at) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM feedback WHERE owner_id=? AND kind<>'reply' AND created_at>?)<30").bind(profile.user_id,kind,input.body.trim(),kind==='report'?input.questionId:null,Date.now(),profile.user_id,Date.now()-86400000).run();
   if(!result.meta.changes)return fail('Bạn đã gửi đủ 30 nội dung trong 24 giờ. Hãy thử lại sau.',429);
   return json({ok:true});
 }
 if(path==='/api/admin/users'&&method==='GET')return adminLearners(db,url,offset);
 if(path==='/api/admin/guest-progress'&&method==='GET'){
   const id=url.searchParams.get('deviceId')||'';
   if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id))return fail('ID thiết bị không hợp lệ.');
   const device=await db.prepare(`SELECT d.id,d.kind,d.browser,d.os,d.hostname,d.last_seen,d.rank_user_id,s.updated_at,s.answers
     FROM visitor_devices d LEFT JOIN visitor_scores s ON d.id=s.device_id
     WHERE d.id=? AND d.user_id IS NULL`).bind(id).first();
   if(!device)return fail('Không tìm thấy thiết bị khách. Hãy làm mới danh sách.',404);
   const {answers,rank_user_id,...info}=device;
   info.rankingName=await guestAlias(info.id,rank_user_id);
   if(!answers)return json({device:info,subjects:[]});
   // Only official IDs and the ever-correct flag are available for guest progress.
   const counts=await rows(db.prepare('SELECT subject,COUNT(*) total FROM question_catalog GROUP BY subject').bind());
   const subjects=new Map(counts.map(({subject,total})=>[subject,{subject,total,questions:[]}]));
   const attempts=await rows(db.prepare(`SELECT c.subject,c.id,j.value correct FROM json_each(?) j
     JOIN question_catalog c ON c.id=j.key ORDER BY c.subject,c.id`).bind(answers));
   for(const a of attempts)subjects.get(a.subject)?.questions.push({id:a.id,correct:a.correct===1});
   return json({device:info,subjects:[...subjects.values()]});
 }
 if(path==='/api/admin/progress'&&method==='GET'){
   const id=url.searchParams.get('userId')||'';
   const person=await db.prepare('SELECT user_id,email,display_name,blocked FROM profiles WHERE user_id=?').bind(id).first();
   if(!person)return fail('Không tìm thấy tài khoản.',404);
   const backup=await db.prepare('SELECT payload,updated_at FROM backups WHERE user_id=?').bind(id).first();
   return json({person,updatedAt:backup?.updated_at||null,data:backup?.payload?JSON.parse(backup.payload):null});
 }
 if(path==='/api/admin/avatar'&&method==='POST'){
   const {userId,avatar,frame}=input||{};
   if(!text(userId,1,255)||(avatar===undefined&&frame===undefined))return fail('Thiếu tài khoản, avatar hoặc viền.');
   if(frame!==undefined&&!avatarFrames.some(item=>item.id===frame))return fail('Viền avatar không hợp lệ.');
   if(avatar!==undefined&&(!text(avatar,1,64)||(avatar!=='default'&&!await db.prepare('SELECT id FROM avatar_catalog WHERE id=?').bind(avatar).first())))return fail('Avatar không tồn tại.');
   // Leave omitted fields intact, including an avatar equipped while the editor was open.
   const updated=await db.prepare(`UPDATE profiles SET avatar_id=coalesce(?,avatar_id),avatar_frame=coalesce(?,avatar_frame)
     WHERE user_id=? RETURNING avatar_id avatar,avatar_frame frame`).bind(avatar??null,frame??null,userId).first();
   if(!updated)return fail('Không tìm thấy tài khoản.',404);
   return json({ok:true,...updated});
 }
 if(path==='/api/admin/block'&&method==='POST'){
   if(typeof input?.blocked!=='boolean'||!text(input.userId,1,255))return fail('Yêu cầu không hợp lệ.');
   const person=await db.prepare('SELECT * FROM profiles WHERE user_id=?').bind(input.userId).first();
   if(!person)return fail('Không tìm thấy tài khoản.',404);
   if(person.user_id===profile.user_id||isAdmin(person,env))return fail('Không thể chặn tài khoản admin.');
   await db.batch([
     db.prepare('UPDATE profiles SET blocked=? WHERE user_id=?').bind(input.blocked?1:0,input.userId),
     db.prepare('DELETE FROM sessions WHERE user_id=?').bind(input.userId)
   ]);
   return json({ok:true});
 }
 if(path==='/api/admin/inbox'&&method==='GET')return json({totals:await db.prepare("SELECT COUNT(*) total,COUNT(CASE WHEN status='open' THEN 1 END) pending,COUNT(CASE WHEN kind='report' THEN 1 END) reports FROM feedback WHERE parent_id IS NULL").bind().first(),rows:await rows(db.prepare("SELECT f.*,p.display_name,p.email,c.subject,c.question,c.options,c.answer FROM feedback f JOIN profiles p ON p.user_id=f.owner_id LEFT JOIN question_catalog c ON c.id=f.question_id WHERE f.parent_id IS NULL ORDER BY f.id DESC LIMIT 30 OFFSET ?").bind(offset)),offset});
 if(path==='/api/admin/thread'&&method==='GET'){
   const id=Number(url.searchParams.get('id'));
   return json({rows:await rows(db.prepare('SELECT id,kind,body,status,created_at FROM feedback WHERE id=? OR parent_id=? ORDER BY id').bind(id,id))});
 }
 if(path==='/api/admin/reply'&&method==='POST'){
   if(!Number.isSafeInteger(input?.id)||!text(input.body,1,2000))return fail('Phản hồi không hợp lệ.');
   const root=await db.prepare('SELECT owner_id FROM feedback WHERE id=? AND parent_id IS NULL').bind(input.id).first();
   if(!root)return fail('Không tìm thấy nội dung.',404);
   await db.prepare("INSERT INTO feedback(owner_id,kind,body,parent_id,created_at) VALUES (?,'reply',?,?,?)").bind(root.owner_id,input.body.trim(),input.id,Date.now()).run();
   return json({ok:true});
 }
 if(path==='/api/admin/resolve'&&method==='POST'){
   if(!Number.isSafeInteger(input?.id)||!['open','resolved'].includes(input.status))return fail('Trạng thái không hợp lệ.');
   const result=await db.prepare('UPDATE feedback SET status=? WHERE id=? AND parent_id IS NULL').bind(input.status,input.id).run();
   return result.meta.changes?json({ok:true}):fail('Không tìm thấy nội dung.',404);
 }
 return fail('Không tìm thấy chức năng.',404);
}
