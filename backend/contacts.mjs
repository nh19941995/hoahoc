import {rankingAlias} from './identity.mjs';

// Batch lookups also let an open leaderboard refresh just its visible rows.
export async function contacts(db,{codes=[],identities=[],friendOf=null}){
 const now=Date.now();
 const {results}=await db.prepare(`SELECT c.identity,c.code,p.display_name,p.avatar_id,p.avatar_frame,p.email,p.email_verified,
   CASE WHEN f.status='accepted' THEN 'accepted' WHEN f.requested_by=? THEN 'outgoing'
     WHEN f.status='pending' THEN 'incoming' ELSE 'none' END relation,
   CASE WHEN p.user_id IS NOT NULL THEN EXISTS(
     SELECT 1 FROM sessions s WHERE s.user_id=p.user_id AND s.expires_at>? AND s.last_seen>?
   ) ELSE d.user_id IS NULL AND d.last_seen>? END online
   FROM chat_contacts c
   LEFT JOIN profiles p ON c.identity LIKE 'u:%' AND p.user_id=substr(c.identity,3)
   LEFT JOIN visitor_devices d ON c.identity LIKE 'd:%' AND d.id=substr(c.identity,3)
   LEFT JOIN friendships f ON f.user_low=min(?,p.user_id) AND f.user_high=max(?,p.user_id)
   WHERE (c.code IN (SELECT value FROM json_each(?)) OR c.identity IN (SELECT value FROM json_each(?)))
   AND (p.blocked=0 OR d.id IS NOT NULL)`)
   .bind(friendOf,now,now-180000,now-180000,friendOf,friendOf,JSON.stringify(codes),JSON.stringify(identities)).all();
 return new Map(results.map(row=>[row.identity,row]));
}

export function availability(viewer,other){
 const guest=other.identity.startsWith('d:');
 const accounts=viewer?.identity.startsWith('u:')&&!guest;
 const different=!!viewer&&viewer.identity!==other.identity;
 return {contact:other.code,online:!!other.online,
   canMessage:different&&!!(accounts||viewer.online&&other.online)};
}

export async function chatPerson(viewer,other){
 const visible=viewer.identity.startsWith('u:');
 return {...availability(viewer,other),guest:other.identity.startsWith('d:'),
   name:visible&&other.display_name||await rankingAlias(other.identity),
   avatar:visible&&other.avatar_id||'default',frame:visible&&other.avatar_frame||'none',detail:other.online?'Đang online':'Ngoại tuyến'};
}
