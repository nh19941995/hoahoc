import {progress} from '../progress.js';
import {visitorIdentity,visitorProfile} from './devices.mjs';
import {rankingAlias} from './identity.mjs';
import {contacts,availability} from './contacts.mjs';
import {guestRetention} from './retention.mjs';
import {withScores,subjectTotals} from './scores.mjs';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function guestProgress(request,env,readBody){
 if(request.method!=='POST')return json({error:'Không hỗ trợ thao tác.'},405);
 const device=await visitorIdentity(request,env.DB);
 if(!device)return json({error:'Chưa có ID trình duyệt. Hãy cho phép cookie của trang rồi thử lại.'},400);
 // A linked browser stays excluded from guest rankings. After logout only merge
 // submitted guest questions, never the browser's shared account snapshot.
 const linked=!!device.rank_user_id;
 if(device.user_id||await visitorProfile(request,env.DB))return json({ok:true,linked});
 const now=Date.now();let input,stats;
 try{input=await readBody(request);if(!Number.isSafeInteger(input.modifiedAt)||input.modifiedAt<1||input.modifiedAt>now+300000)throw Error();
   if(linked&&!input.submitted)return json({ok:true,linked});
   stats=progress({stats:linked?input.submitted:input.stats,hist:[]}).stats;}catch{return json({error:'Tiến độ không hợp lệ.'},400);}
 const old=await env.DB.prepare('SELECT modified_at,updated_at,answers,retention FROM visitor_scores WHERE device_id=?').bind(device.id).first();
 if(old&&old.modified_at>=input.modifiedAt)return json({ok:true});
 const limited=old&&old.updated_at>now-15000;
 if(limited&&old.answers!=='{}')return json({error:'Vui lòng chờ một chút để cập nhật điểm.'},429);
 const values=Object.fromEntries(Object.entries(stats).filter(([,s])=>s.n>0).map(([id,s])=>[id,s.ok>0?1:0]));
 if(linked&&old){
   for(const [key,correct] of Object.entries(JSON.parse(old.answers)))values[key]=Math.max(values[key]||0,correct);
 }
 const official=await env.DB.prepare("SELECT json_group_object(j.key,j.value) answers FROM json_each(?) j JOIN question_catalog c ON c.id=j.key").bind(JSON.stringify(values)).first();
 if(limited&&official.answers==='{}')return json({ok:true});
 const checked=guestRetention(JSON.parse(official.answers||'{}'),JSON.parse(old?.retention||'{}'),stats,now);
 await env.DB.prepare(`INSERT INTO visitor_scores(device_id,answers,modified_at,updated_at,retention,next_expiry)
   SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM visitor_devices WHERE id=? AND user_id IS NULL AND rank_user_id IS ?)
   ON CONFLICT(device_id) DO UPDATE SET answers=excluded.answers,modified_at=excluded.modified_at,
   updated_at=excluded.updated_at,retention=excluded.retention,next_expiry=excluded.next_expiry
   WHERE excluded.modified_at>visitor_scores.modified_at`)
   .bind(device.id,checked.answers,input.modifiedAt,now,checked.retention,checked.next,device.id,device.rank_user_id).run();
 return json({ok:true});
}
export const rankingSQL=`WITH scope AS (SELECT ? subject,? slug), identities AS (
 SELECT 'u:'||p.user_id identity,p.display_name name,p.avatar_id avatar,s.counts,s.answered allAnswered,s.correct allCorrect,s.expired
 FROM profiles p LEFT JOIN learner_scores s ON s.identity='u:'||p.user_id
 WHERE p.blocked=0 AND (p.display_name<>'' OR s.answered>0)
 UNION ALL
 SELECT s.identity,'','default',s.counts,s.answered,s.correct,s.expired
 FROM learner_scores s JOIN visitor_devices d ON d.id=substr(s.identity,3)
 WHERE s.identity>='d:' AND s.identity<'d;' AND d.rank_user_id IS NULL
), scores AS (
 SELECT i.identity,i.name,i.avatar,
 COALESCE(CASE WHEN scope.subject='' THEN i.allAnswered ELSE i.counts->scope.subject->>0 END,0) answered,
 COALESCE(CASE WHEN scope.subject='' THEN i.allCorrect ELSE i.counts->scope.subject->>1 END,0) correct,
 COALESCE(i.allCorrect,0) overallCorrect,COALESCE(i.counts,'{}') counts
 FROM identities i CROSS JOIN scope
 WHERE CASE WHEN scope.subject='' THEN i.allAnswered>0 ELSE i.counts->scope.subject IS NOT NULL END
   OR (i.allAnswered>0 AND NOT EXISTS(SELECT 1 FROM json_each(i.expired) WHERE key=scope.slug))
   OR NOT EXISTS(SELECT 1 FROM json_each(i.expired))
), ranked AS (
 SELECT *,COUNT(*) OVER() total,DENSE_RANK() OVER(ORDER BY correct DESC,overallCorrect DESC) rank,
 ROW_NUMBER() OVER(ORDER BY correct DESC,overallCorrect DESC,identity) position FROM scores
)
SELECT * FROM ranked WHERE (position>? AND position<=?) OR (total<=? AND position<=?) OR identity=? ORDER BY position`;
export async function leaderboard(request,env){
 if(request.method!=='GET')return json({error:'Không hỗ trợ thao tác.'},405);
 const profile=await visitorProfile(request,env.DB),device=await visitorIdentity(request,env.DB),url=new URL(request.url);
 const viewer=profile?'u:'+profile.user_id:device&&!device.user_id?'d:'+device.id:'';
 const mineId=profile?'u:'+profile.user_id:device?(device.rank_user_id?'u:'+device.rank_user_id:'d:'+device.id):'';
 function state(people,other){
   const status=availability(people.get(viewer),other);
   if(other.identity===mineId)status.canMessage=false;
   else if(profile&&other.identity.startsWith('u:'))status.relation=other.relation;
   return status;
 }
 if(url.searchParams.has('presence')){
   const codes=url.searchParams.get('presence').split(',');
   if(codes.length>31||codes.some(c=>!/^[0-9a-f]{32}$/.test(c)))return json({error:'Danh sách không hợp lệ.'},400);
   const people=await contacts(env.DB,{codes,identities:[viewer],friendOf:profile?.user_id});
   return json({rows:[...people.values()].filter(p=>codes.includes(p.code)).map(p=>state(people,p))});
 }
 const subject=(url.searchParams.get('subject')||'').slice(0,200);
 const start=Math.max(0,Math.min(100000,parseInt(url.searchParams.get('offset'),10)||0));
 const limit=Math.max(1,Math.min(30,parseInt(url.searchParams.get('limit'),10)||30));
 const catalog=await subjectTotals(env.DB);
 const subjects=catalog.map(r=>r.subject);
 if(subject&&!subjects.includes(subject))return json({error:'Môn học không hợp lệ.'},400);
 // Get the page and the viewer's rank in one pass, including when the viewer is off-page.
 const ranked=await withScores(env.DB,env.DB.prepare(rankingSQL).bind(subject,catalog.find(c=>c.subject===subject)?.slug||'',start,start+limit,start,limit,mineId));
 const total=ranked[0]?.total||0,offset=start<total?start:0;
 const people=await contacts(env.DB,{identities:[viewer,...ranked.map(r=>r.identity)],friendOf:profile?.user_id});
 const entries=await Promise.all(ranked.map(async r=>{
   const row={name:profile&&r.name?r.name:await rankingAlias(r.identity),avatar:profile?r.avatar:'default',correct:r.correct,answered:r.answered,otherCorrect:r.overallCorrect-r.correct,overallCorrect:r.overallCorrect,rank:r.rank,me:r.identity===mineId};
   const person=people.get(r.identity);
   if(person)Object.assign(row,state(people,person));
   if(profile){
     row.frame=person?.avatar_frame||'none';
     const counts=JSON.parse(r.counts);
     row.progress=catalog.map(({subject,total})=>{
       const [answered,correct]=counts[subject]||[0,0];
       return {subject,total,answered,correct};
     });
   }
   return row;
 }));
 const rows=entries.filter((_,i)=>ranked[i].position>offset&&ranked[i].position<=offset+limit);
 return json({rows,mine:entries.find(r=>r.me)||null,offset,limit,total,subjects,subject,namesVisible:!!profile});
}
