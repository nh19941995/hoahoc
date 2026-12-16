import {isAdmin} from './community.mjs';
const cookieName='__Host-quiz-device';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const cookie=(request,name)=>(request.headers.get('cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1);
export function deviceInfo(ua=''){
 ua=ua.slice(0,1024);
 const os=/Android/i.test(ua)?'Android':/iPhone|iPad|iPod/i.test(ua)?'iOS / iPadOS':/Windows/i.test(ua)?'Windows':/Macintosh|Mac OS/i.test(ua)?'macOS':/CrOS/i.test(ua)?'ChromeOS':/Linux/i.test(ua)?'Linux':'Không rõ';
 const browser=/coc_coc_browser/i.test(ua)?'Cốc Cốc':/Edg(?:e|A|iOS)?\//.test(ua)?'Edge':/OPR\/|Opera/.test(ua)?'Opera':/Firefox\/|FxiOS\//.test(ua)?'Firefox':/Chrome\/|CriOS\//.test(ua)?'Chrome':/Safari\//.test(ua)?'Safari':'Khác';
 const kind=/iPad|Tablet/i.test(ua)||(/Android/i.test(ua)&&!/Mobile/i.test(ua))?'Máy tính bảng':/Mobile|iPhone|iPod/i.test(ua)?'Điện thoại':/Windows|Macintosh|Linux|CrOS/i.test(ua)?'Máy tính':'Không rõ';
 return {kind,browser,os};
}
async function currentAccount(request,db,now){
 const token=cookie(request,'__Host-quiz-session');if(!/^[a-f0-9]{64}$/.test(token||''))return null;
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');
 const row=await db.prepare('SELECT s.user_id FROM sessions s JOIN profiles p ON p.user_id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND p.blocked=0').bind(digest,now).first();
 return row?.user_id||null;
}
export async function recordVisit(request,env){
 if(request.method!=='POST')return json({error:'Không hỗ trợ thao tác.'},405);
 const db=env.DB,now=Date.now(),hostname=new URL(request.url).hostname;
 let id=cookie(request,cookieName),existing=null;
 if(/^[a-f0-9-]{36}$/.test(id||''))existing=await db.prepare('SELECT id,last_seen,user_id,rank_user_id FROM visitor_devices WHERE id=? AND hostname=?').bind(id,hostname).first();
 const userId=await currentAccount(request,db,now);
 if(!existing){
  id=crypto.randomUUID();const d=deviceInfo(request.headers.get('user-agent')||'');
  // Bound anonymous growth within the free database allowance. Never merge by IP or browser model.
  const result=await db.prepare('INSERT INTO visitor_devices(id,hostname,kind,browser,os,first_seen,last_seen,visits,user_id,rank_user_id) SELECT ?,?,?,?,?,?,?,1,?,? WHERE (SELECT COUNT(*) FROM visitor_devices WHERE first_seen>=?)<5000').bind(id,hostname,d.kind,d.browser,d.os,now,now,userId,userId,Math.floor(now/86400000)*86400000).run();
  if(!result.meta.changes)return json({error:'Thống kê tạm thời đạt giới hạn trong ngày.'},429);
 }else if(existing.last_seen<=now-60000||existing.user_id!==userId||(userId&&!existing.rank_user_id)){
  const d=deviceInfo(request.headers.get('user-agent')||'');
  await db.prepare('UPDATE visitor_devices SET visits=visits+CASE WHEN last_seen<=? THEN 1 ELSE 0 END,last_seen=?,rank_user_id=COALESCE(rank_user_id,?),user_id=?,kind=?,browser=?,os=? WHERE id=? AND (last_seen<=? OR user_id IS NOT ? OR (rank_user_id IS NULL AND ? IS NOT NULL))').bind(now-1800000,now,userId,userId,d.kind,d.browser,d.os,id,now-60000,userId,userId).run();
 }
 const response=json({ok:true});
 response.headers.set('Set-Cookie',`${cookieName}=${id}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`);
 return response;
}
export const rankingAlias=async(identity)=>{
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity));
 return 'Người học #'+Array.from(new Uint8Array(digest).slice(0,5),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
};
export async function listDevices(request,env,profile){
 if(!isAdmin(profile,env))return json({error:'Chỉ quản trị viên được truy cập.'},403);
 if(request.method!=='GET')return json({error:'Không hỗ trợ thao tác.'},405);
 const url=new URL(request.url),offset=Math.max(0,Math.min(100000,parseInt(url.searchParams.get('offset')||'0',10)||0));
 const query=(url.searchParams.get('q')||'').trim().slice(0,36);
 if(query&&!/^[a-f0-9-]+$/i.test(query))return json({error:'ID thiết bị không hợp lệ.'},400);
 const filter=query.toLowerCase()+'%',now=Date.now();
 const guestsOnly=url.searchParams.get('guests')==='1';
 const totals=await env.DB.prepare('SELECT COUNT(*) total,COALESCE(SUM(visits),0) visits,COALESCE(SUM(last_seen>=?),0) online,COALESCE(SUM(user_id IS NULL),0) guests FROM visitor_devices WHERE id LIKE ?').bind(now-180000,filter).first();
 const rows=(await env.DB.prepare('SELECT d.*,p.display_name,p.email FROM visitor_devices d LEFT JOIN profiles p ON p.user_id=d.user_id WHERE d.id LIKE ? AND (?=0 OR d.user_id IS NULL) ORDER BY d.last_seen DESC,d.id LIMIT 30 OFFSET ?').bind(filter,Number(guestsOnly),offset).all()).results;
 await Promise.all(rows.map(async row=>{
   const user=row.user_id||row.rank_user_id;
   row.rankingName=await rankingAlias(user?'u:'+user:'d:'+row.id);
 }));
 return json({rows,totals,offset,serverTime:now});
}

export async function visitorIdentity(request,db){
 const id=cookie(request,cookieName);if(!/^[a-f0-9-]{36}$/.test(id||''))return null;
 return db.prepare('SELECT id,user_id,rank_user_id FROM visitor_devices WHERE id=? AND hostname=?').bind(id,new URL(request.url).hostname).first();
}
export async function visitorProfile(request,db){
 const id=await currentAccount(request,db,Date.now());return id?db.prepare('SELECT * FROM profiles WHERE user_id=?').bind(id).first():null;
}
