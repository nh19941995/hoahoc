import {isAdmin} from './community.mjs';
import {AUTO,usageShares} from './quota.mjs';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
// Cloudflare resets the free daily allowances at 00:00 UTC, 07:00 in Vietnam.
// Use 17 here to end the mode at midnight in Vietnam instead.
const RESET_HOUR_UTC=0;
export function nextReset(now=Date.now()){
 const at=new Date(now).setUTCHours(RESET_HOUR_UTC,0,0,0);
 return at>now?at:at+86400000;
}

// Each server instance reads the switch at most twice a minute, so checking it
// on every request costs next to nothing. The end time is stored: no timer needed.
const CACHE_MS=30000;
let state={until:0,exempt:new Set()},readAt=-Infinity,loading=null;
export function forgetEmergency(){state={until:0,exempt:new Set()};readAt=-Infinity;loading=null;}
async function load(db){
 const row=await db.prepare('SELECT active_until,(SELECT json_group_array(user_id) FROM emergency_exempt) exempt FROM emergency_mode WHERE id=1').bind().first();
 return {until:row?.active_until||0,exempt:new Set(JSON.parse(row?.exempt||'[]'))};
}
export async function emergencyState(db,now=Date.now()){
 if(db&&now-readAt>=CACHE_MS){
   const run=loading??=load(db);
   try{const next=await run;if(loading===run)state=next;}
   catch{/* Keep the last known state. Never lock everyone out because of a failed read. */}
   finally{if(loading===run){loading=null;readAt=now;}}
 }
 return {...state,active:state.until>now};
}

// Called by the usage meter at the automatic threshold. The mark is set even when
// the mode is already on, so once the admin turns it off it stays off that day.
const dayStart=now=>new Date(now).setUTCHours(0,0,0,0);
export async function tripEmergency(db,now=Date.now()){
 await db.prepare('UPDATE emergency_mode SET active_until=MAX(active_until,?),auto_at=? WHERE id=1 AND auto_at<?').bind(nextReset(now),now,dayStart(now)).run();
}

export function emergencyDetails({until},now=Date.now()){return {until,retryAfter:Math.max(0,until-now)};}
// 503 also makes tabs opened before this release stop sending regular requests.
export function emergencyResponse(emergency){
 return json({error:'Web đang ở chế độ offline vì hết hạn mức. Tiến độ trên máy vẫn được giữ.',code:'EMERGENCY',...emergencyDetails(emergency)},503);
}
export async function emergencyAccess(env,emergency,tokenHash){
 if(!tokenHash)return false;
 const profile=await env.DB.prepare('SELECT p.* FROM sessions s JOIN profiles p ON p.user_id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND p.blocked=0').bind(tokenHash,Date.now()).first();
 return !!profile&&(isAdmin(profile,env)||emergency.exempt.has(profile.user_id));
}

export async function adminEmergency(request,env,profile,readBody){
 if(!isAdmin(profile,env))return json({error:'Chỉ quản trị viên được truy cập.'},403);
 const db=env.DB,now=Date.now();
 if(request.method==='POST'){
   let input;
   try{input=await readBody(request);}catch{return json({error:'Dữ liệu gửi không hợp lệ.'},400);}
   if(typeof input?.active==='boolean'){
     await db.prepare('INSERT INTO emergency_mode(id,active_until) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET active_until=excluded.active_until').bind(input.active?nextReset(now):0).run();
   }else if(typeof input?.exempt==='boolean'&&typeof input.userId==='string'&&input.userId.length<=255){
     if(input.exempt){
       const person=await db.prepare('SELECT blocked FROM profiles WHERE user_id=?').bind(input.userId).first();
       if(!person)return json({error:'Không tìm thấy tài khoản.'},404);
       if(person.blocked)return json({error:'Tài khoản đang bị chặn. Hãy bỏ chặn trước.'},400);
       await db.prepare('INSERT OR IGNORE INTO emergency_exempt(user_id,created_at) VALUES (?,?)').bind(input.userId,now).run();
     }else await db.prepare('DELETE FROM emergency_exempt WHERE user_id=?').bind(input.userId).run();
   }else return json({error:'Yêu cầu không hợp lệ.'},400);
   loading=null;readAt=-Infinity;
 }else if(request.method!=='GET')return json({error:'Không hỗ trợ thao tác.'},405);
 const query=(new URL(request.url).searchParams.get('q')||'').trim().slice(0,100);
 const mode=await db.prepare('SELECT active_until,auto_at FROM emergency_mode WHERE id=1').bind().first();
 const exempt=(await db.prepare('SELECT p.user_id,p.display_name,p.email,p.avatar_id,p.avatar_frame FROM emergency_exempt e JOIN profiles p ON p.user_id=e.user_id ORDER BY e.created_at,p.user_id').bind().all()).results;
 const matches=query?(await db.prepare(`SELECT user_id,display_name,email,avatar_id,avatar_frame FROM profiles
   WHERE blocked=0 AND instr(lower(display_name||' '||email||' '||COALESCE(username,'')),lower(?))>0
     AND lower(email)<>lower(?) AND user_id NOT IN (SELECT user_id FROM emergency_exempt)
   ORDER BY created_at DESC LIMIT 10`).bind(query,env.ADMIN_EMAIL||'').all()).results:[];
 const until=mode?.active_until||0;
 return json({active:until>now,until:until>now?until:nextReset(now),exempt,matches,
   autoShare:AUTO,autoAt:mode?.auto_at>=dayStart(now)?mode.auto_at:0,usage:await usageShares(env)});
}
