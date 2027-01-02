import {leaderboard,guestProgress} from './rankings.mjs';
import {recordVisit,listDevices,visitorProfile} from './devices.mjs';
import { friends } from './friends.mjs';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { progress, MAX_BYTES } from '../progress.js';
import { mergeProgress } from '../sync-progress.js';
import { community, publicSession, isAdmin } from './community.mjs';
import { game } from './game.mjs';
import { chat,adminChats } from './chat.mjs';
import {checkRetention} from '../retention.js';
import {sweep} from './retention.mjs';
import {withUsage} from './quota.mjs';
import {emergencyState,emergencyAccess,emergencyDetails,emergencyResponse,adminEmergency} from './emergency.mjs';
export {DailyUsage} from './quota.mjs';
const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const json = (data, status = 200) => Response.json(data, {status, headers:{'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'}});
const hash = async token => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');
const cookieName = '__Host-quiz-session';
const sessionToken = request => (request.headers.get('cookie') || '').split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1);
function sessionCookie(value, age) {return `${cookieName}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${age}`;}
export async function verify(token, clientId, jwks = keys) {
  const {payload} = await jwtVerify(token, jwks, {
    algorithms:['RS256'], audience:clientId,
    issuer:['https://accounts.google.com', 'accounts.google.com'],
    requiredClaims:['sub', 'exp', 'iat'], maxTokenAge:'2h'
  });
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 255) throw new Error('Invalid subject');
  return payload;
}
async function body(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new Error('Invalid content type');
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Empty body');
  let total = 0, chunks = [];
  while (true) {
    const {done,value} = await reader.read(); if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES + 4096) { await reader.cancel(); throw new Error('Too large'); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total); let offset = 0;
  for (const c of chunks) {bytes.set(c,offset); offset += c.length;}
  return JSON.parse(new TextDecoder().decode(bytes));
}
export async function api(request, env, authenticate = verify) {
  return withUsage(env, current => handleApi(request, current, authenticate));
}
async function handleApi(request, env, authenticate) {
  const url = new URL(request.url), path = url.pathname;
  // Same-origin API: strict Origin checks for mutations and no cross-origin CORS grants.
  const origin = request.headers.get('origin');
  if ((origin && origin !== url.origin) || request.headers.get('sec-fetch-site') === 'cross-site') return json({error:'Nguồn yêu cầu không hợp lệ.'},403);
  if (!['GET','HEAD'].includes(request.method) && origin !== url.origin) return json({error:'Nguồn yêu cầu không hợp lệ.'},403);
  const emergency = await emergencyState(env.DB);
  // Guests learn about emergency mode here and need no second request.
  // Accounts continue to /api/session, which knows who is exempt.
  if (path === '/api/config' && request.method === 'GET') return json({clientId:env.GOOGLE_CLIENT_ID || '', enabled:!!(env.GOOGLE_CLIENT_ID && env.DB), serverTime:Date.now(),
    ...(emergency.active && !sessionToken(request) ? {emergency:emergencyDetails(emergency)} : {})});
  if (!env.GOOGLE_CLIENT_ID || !env.DB) return json({error:'Sao lưu cloud chưa được cấu hình.'},503);
  if (emergency.active && !(path === '/api/session' && request.method === 'POST')) {
    const token = sessionToken(request);
    let allowed;
    try { allowed = await emergencyAccess(env, emergency, /^[a-f0-9]{64}$/.test(token || '') ? await hash(token) : null); }
    catch { return json({error:'Cloud tạm thời không khả dụng hoặc đã hết hạn mức miễn phí. Tiến độ trên máy vẫn được giữ.'},503); }
    if (!allowed) return emergencyResponse(emergency);
  }
  // These endpoints also know guests by a device cookie. Learning now needs an account,
  // so they are closed unless ALLOW_GUESTS is set. Every other endpoint checks the session below.
  if (env.ALLOW_GUESTS !== '1' && ['/api/leaderboard','/api/visitor-progress','/api/visit','/api/chat'].includes(path)) {
    try { if (!await visitorProfile(request,env.DB)) return json({error:'Hãy đăng nhập Google để tiếp tục.'},401); }
    catch { return json({error:'Cloud tạm thời không khả dụng hoặc đã hết hạn mức miễn phí. Tiến độ trên máy vẫn được giữ.'},503); }
  }
  if(path==='/api/leaderboard'||path==='/api/visitor-progress'){try{return path==='/api/leaderboard'?await leaderboard(request,env):await guestProgress(request,env,body)}catch{return json({error:'Bảng xếp hạng tạm thời không khả dụng.'},503)}}
  if(path==='/api/visit'){try{return await recordVisit(request,env)}catch{return json({error:'Thống kê tạm thời không khả dụng.'},503)}}
  if (path === '/api/session' && request.method === 'POST') {
  const bearer = request.headers.get('authorization') || '';
  if (!bearer.startsWith('Bearer ') || bearer.length > 8192) return json({error:'Hãy đăng nhập Google để sao lưu.'},401);
  let user;
  try { user = await authenticate(bearer.slice(7),env.GOOGLE_CLIENT_ID); }
  catch {return json({error:'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Hãy đăng nhập lại.'},401);}
  // The admin can always sign in, including on a new browser, to turn this off.
  const admin = isAdmin({email:String(user.email || ''),email_verified:user.email_verified === true ? 1 : 0},env);
  if (emergency.active && !admin && !emergency.exempt.has(user.sub)) return emergencyResponse(emergency);
    try {
      await env.DB.prepare('INSERT INTO profiles(user_id,email,email_verified,created_at) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,email_verified=excluded.email_verified').bind(user.sub,String(user.email||'').slice(0,320),user.email_verified===true?1:0,Date.now()).run();
      const profile=await env.DB.prepare('SELECT * FROM profiles WHERE user_id=?').bind(user.sub).first();
      if(profile.blocked)return json({error:'Tài khoản đã bị admin chặn.',code:'BLOCKED'},403);
      const token = Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
      const expires = Date.now() + 30 * 86400000;
      await env.DB.batch([
        env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at < ?').bind(user.sub,Date.now()),
        env.DB.prepare('INSERT INTO sessions (token_hash,user_id,email,expires_at,last_seen) VALUES (?,?,?,?,?)').bind(await hash(token),user.sub,String(user.email || '').slice(0,320),expires,Date.now())
      ]);
      const response = json(publicSession(profile,env));
      response.headers.set('Set-Cookie',sessionCookie(token,30*86400)); return response;
    } catch {return json({error:'Chưa thể đăng nhập. Hãy thử lại sau.'},503);}
  }
  try {
    const token = sessionToken(request);
    if (path==='/api/chat'&&!token)return await chat(request,env,null,body);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return json({error:'Hãy đăng nhập Google để sao lưu.'},401);
    const tokenHash = await hash(token);
    const session = await env.DB.prepare('SELECT user_id, email FROM sessions WHERE token_hash = ? AND expires_at > ?').bind(tokenHash,Date.now()).first();
    if (!session && path==='/api/chat' && request.headers.get('X-Chat-Viewer')==='guest')return await chat(request,env,null,body);
    if (!session) return json({error:'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.'},401);
    const user = {sub:session.user_id,email:session.email};
    const profile=await env.DB.prepare('SELECT * FROM profiles WHERE user_id=?').bind(user.sub).first();
    if(!profile)return json({error:'Vui lòng đăng nhập lại để cập nhật hồ sơ.'},401);
    if(profile.blocked)return json({error:'Tài khoản đã bị admin chặn.',code:'BLOCKED'},403);
    if (path === '/api/session') {
      if (request.method === 'GET') return json(publicSession(profile,env));
      if (request.method === 'DELETE') {
        await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
        const response = json({ok:true}); response.headers.set('Set-Cookie',sessionCookie('',0)); return response;
      }
      return json({error:'Không hỗ trợ thao tác.'},405);
    }
    if(path==='/api/chat')return await chat(request,env,profile,body);
    if(path==='/api/admin/chats')return await adminChats(request,env,profile);
    if(path==='/api/admin/emergency')return await adminEmergency(request,env,profile,body);
    if(path==='/api/admin/devices')return await listDevices(request,env,profile);
    if(path==='/api/friends'||path.startsWith('/api/friends/'))return await friends(request,env,profile,body,tokenHash);
    if(path.startsWith('/api/game/'))return await game(request,env,profile,body);
    if(path!=='/api/backup')return await community(request,env,profile,body);
    if (request.method === 'GET') {
      const row = await env.DB.prepare('SELECT payload, revision, updated_at, modified_at FROM backups WHERE user_id = ?').bind(user.sub).first();
      return json({userId:user.sub,email:typeof user.email === 'string' ? user.email : '', avatar:profile.avatar_id, frame:profile.avatar_frame||'none', revision:row?.revision || 0, updatedAt:row?.updated_at || null, modifiedAt:row?.modified_at || 0, data:row?.payload ? checkRetention(progress(JSON.parse(row.payload))).data : null});
    }
    if (!['PUT','DELETE'].includes(request.method)) return json({error:'Không hỗ trợ thao tác.'},405);
    let input, payload = null, nextExpiry=null;
    try {
      input = await body(request);
      if((input.schema===2||input.userId!==undefined)&&input.userId!==user.sub)return json({error:'Tài khoản đã thay đổi. Hãy tải lại trang.'},403);
      if (!Number.isSafeInteger(input.revision) || input.revision < 0) throw new Error();
      if (request.method === 'PUT') {
        if (![1,2].includes(input.schema)) throw new Error();
        if(input.schema===1&&new TextEncoder().encode(JSON.stringify(input.data)).length>512*1024)
          return json({error:'Bản sao lưu phiên bản cũ vượt 512 KB. Hãy tải lại trang.'},400);
        if (!Number.isSafeInteger(input.modifiedAt) || input.modifiedAt < 1 || input.modifiedAt > Date.now() + 300000) throw new Error();
        let incoming=progress(input.data);
        if((incoming.resetAt||0)>input.modifiedAt)throw new Error();
        // Old tabs still send whole snapshots. Never let those erase answers
        // written by a newer client, or resurrect a deleted backup.
        if(input.schema===1){
          const prior=await env.DB.prepare('SELECT payload,revision FROM backups WHERE user_id=?').bind(user.sub).first();
          if(prior&&!prior.payload)return json({error:'Bản sao lưu đã xóa. Hãy tải lại trang.'},409);
          input.revision=prior?.revision||0;
          if(prior)incoming=mergeProgress(checkRetention(incoming).data,checkRetention(progress(JSON.parse(prior.payload))).data,{preferLocal:true});
        }
        const checked=checkRetention(incoming);
        payload = JSON.stringify(checked.data);
        nextExpiry=checked.next;
        if(new TextEncoder().encode(payload).length>MAX_BYTES)throw new Error();
      }
    } catch {return json({error:'Dữ liệu sao lưu không hợp lệ hoặc lớn hơn 1 MB.'},400);}
    const now = new Date().toISOString();
    // Compare-and-swap. A concurrent writer forces the client to fetch and merge again.
    const statement = request.method === 'PUT'
      ? input.revision===0
        ? env.DB.prepare('INSERT OR IGNORE INTO backups (user_id,payload,revision,updated_at,modified_at,next_expiry) VALUES (?,?,1,?,?,?)').bind(user.sub,payload,now,input.modifiedAt,nextExpiry)
        : env.DB.prepare('UPDATE backups SET payload=?,revision=revision+1,updated_at=?,modified_at=?,next_expiry=? WHERE user_id=? AND revision=? AND modified_at<?').bind(payload,now,input.modifiedAt,nextExpiry,user.sub,input.revision,input.modifiedAt)
      : env.DB.prepare('UPDATE backups SET payload=NULL, revision=revision+1, updated_at=?, modified_at=? WHERE user_id=? AND revision=?').bind(now,Date.now(),user.sub,input.revision);
    const result = await statement.run();
    if (!result.meta.changes) return json({error:'Cloud có bản mới hơn.'},409);
    return json({updatedAt:now});
  } catch { return json({error:'Cloud tạm thời không khả dụng hoặc đã hết hạn mức miễn phí. Tiến độ trên máy vẫn được giữ.'},503); }
}
export default {async scheduled(event,env){await withUsage(env, current => sweep(current.DB));},fetch(request,env) {
  return new URL(request.url).pathname.startsWith('/api/') ? api(request,env) : env.ASSETS.fetch(request);
}};
