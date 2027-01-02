const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status=400)=>json({error},status);
export const normalizeUsername=v=>typeof v==='string'?v.trim().toLowerCase():'';
export const validUsername=v=>/^[a-z0-9][a-z0-9_]{2,23}$/.test(v);
const results=async stmt=>(await stmt.all()).results;
export async function friends(request,env,profile,readBody,tokenHash){
 const db=env.DB,id=profile.user_id,now=Date.now(),url=new URL(request.url),path=url.pathname,method=request.method;
 if(path==='/api/friends/presence'&&method==='POST'){
  await db.prepare('UPDATE sessions SET last_seen=? WHERE token_hash=? AND last_seen<?').bind(now,tokenHash,now-100000).run();
  return json({ok:true});
 }
 const presence=`EXISTS(SELECT 1 FROM sessions s WHERE s.user_id=p.user_id AND s.expires_at>? AND s.last_seen>?)`;
 const relationJoin='LEFT JOIN friendships f ON (f.user_low=? AND f.user_high=p.user_id) OR (f.user_high=? AND f.user_low=p.user_id)';
 const fields=`(SELECT code FROM chat_contacts WHERE identity='u:'||p.user_id) contact,p.username,p.display_name AS name,p.avatar_id AS avatar,p.avatar_frame AS frame,CASE WHEN f.status='accepted' THEN 'accepted' WHEN f.requested_by=? THEN 'outgoing' WHEN f.status='pending' THEN 'incoming' ELSE 'none' END AS relation,CASE WHEN f.status='accepted' THEN ${presence} ELSE 0 END AS online`;
 if(path==='/api/friends/search'&&method==='GET'){
  const q=normalizeUsername(url.searchParams.get('q'));
  if(!validUsername(q))return fail('Nhập ít nhất 3 ký tự: chữ không dấu, số hoặc dấu gạch dưới.');
  const rows=await results(db.prepare(`SELECT ${fields} FROM profiles p ${relationJoin} WHERE p.blocked=0 AND p.user_id<>? AND p.username>=? AND p.username<? ORDER BY p.username LIMIT 20`).bind(id,now,now-180000,id,id,id,q,q+'\uffff'));
  return json({rows});
 }
 if(path==='/api/friends'&&method==='GET'){
  const kind=url.searchParams.get('kind')||'accepted';if(!['accepted','incoming','outgoing'].includes(kind))return fail('Danh sách không hợp lệ.');
  const offset=Math.max(0,Math.min(500,parseInt(url.searchParams.get('offset'),10)||0));
  const condition=kind==='accepted'?"f.status='accepted'":kind==='incoming'?"f.status='pending' AND f.requested_by<>?":"f.status='pending' AND f.requested_by=?";
  const args=[id,now,now-180000,id,id,id];if(kind!=='accepted')args.push(id);args.push(offset);
  const rows=await results(db.prepare(`SELECT ${fields} FROM profiles p ${relationJoin} WHERE p.blocked=0 AND p.user_id<>? AND ${condition} ORDER BY online DESC,p.username LIMIT 30 OFFSET ?`).bind(...args));
  return json({rows,offset,next:rows.length===30?offset+30:null});
 }
 if(path!=='/api/friends/action'||method!=='POST')return fail('Không tìm thấy chức năng.',404);
 let input;try{input=await readBody(request)}catch{return fail('Dữ liệu không hợp lệ.')}
 if(!['request','accept','decline','cancel','remove'].includes(input?.action))return fail('Thao tác không hợp lệ.');
 let target;
 if(input.contact!==undefined){
  if(typeof input.contact!=='string'||!/^[a-f0-9]{32}$/.test(input.contact))return fail('Mã liên hệ không hợp lệ.');
  target=await db.prepare(`SELECT p.user_id FROM chat_contacts c JOIN profiles p ON p.user_id=substr(c.identity,3)
    WHERE c.code=? AND c.identity LIKE 'u:%' AND p.blocked=0`).bind(input.contact).first();
 }else{
  const username=normalizeUsername(input.username);if(!validUsername(username))return fail('Username không hợp lệ.');
  target=await db.prepare('SELECT user_id FROM profiles WHERE username=? AND blocked=0').bind(username).first();
 }
 if(!target)return fail('Không tìm thấy tài khoản.',404);if(target.user_id===id)return fail('Không thể kết bạn với chính mình.');
 const [low,high]=[id,target.user_id].sort();
 if(input.action==='request'){
  const existing=await db.prepare('SELECT status FROM friendships WHERE user_low=? AND user_high=?').bind(low,high).first();
  if(existing)return fail('Đã có kết bạn hoặc lời mời. Hãy kiểm tra danh sách.',409);
  const day=new Date(now+7*3600000).toISOString().slice(0,10);
  const quota=await db.prepare('INSERT INTO friend_request_limits(user_id,day,attempts) VALUES (?,?,1) ON CONFLICT(user_id,day) DO UPDATE SET attempts=attempts+1 WHERE attempts<30 RETURNING attempts').bind(id,day).first();
  if(!quota)return fail('Bạn đã gửi tối đa 30 lời mời hôm nay.',429);
  await db.prepare('DELETE FROM friend_request_limits WHERE user_id=? AND day<?').bind(id,new Date(now-2*86400000).toISOString().slice(0,10)).run();
  const result=await db.prepare("INSERT OR IGNORE INTO friendships(user_low,user_high,requested_by,status,created_at) SELECT ?,?,?,'pending',? WHERE (SELECT COUNT(*) FROM friendships WHERE user_low=? OR user_high=?)<500 AND (SELECT COUNT(*) FROM friendships WHERE user_low=? OR user_high=?)<500").bind(low,high,id,now,id,id,target.user_id,target.user_id).run();
  return result.meta.changes?json({ok:true}):fail('Đã có lời mời hoặc danh sách đã đủ 500 kết nối.',409);
 }
 const action=input.action;
 const stmt=action==='accept'
  ?db.prepare("UPDATE friendships SET status='accepted' WHERE user_low=? AND user_high=? AND status='pending' AND requested_by<>?")
  :db.prepare(`DELETE FROM friendships WHERE user_low=? AND user_high=? AND ${action==='remove'?"status='accepted'":action==='cancel'?"status='pending' AND requested_by=?":"status='pending' AND requested_by<>?"}`);
 const result=await stmt.bind(...(action==='remove'?[low,high]:[low,high,id])).run();
 return result.meta.changes?json({ok:true}):fail('Lời mời hoặc kết bạn đã thay đổi. Hãy làm mới danh sách.',409);
}
