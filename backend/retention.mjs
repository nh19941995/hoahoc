import {START,expiresAt,courseOf,checkRetention} from '../retention.js';

// Guest scores only contain 0/1 per question. Keep one timestamp per course.
export function guestRetention(answers,meta,stats={},now=Date.now()){
 const last=Object.create(null),expired={...meta.expired};
 for(const key of Object.keys(answers)){
   const course=courseOf(key),at=stats[key]?.at||0;
   if(expired[course]&&at<expired[course]&&(!meta.last?.[course]||stats[key])){
     delete answers[key];continue;
   }
   last[course]=Math.max(last[course]||0,meta.last?.[course]||0,at);
 }
 let next=null;
 for(const [course,t] of Object.entries(last)){
   const end=expiresAt(t||START);
   if(end>now){
     if(!next||end<next)next=end;
     continue;
   }
   for(const key of Object.keys(answers))if(courseOf(key)===course)delete answers[key];
   expired[course]=end;
   delete last[course];
 }
 return {answers:JSON.stringify(answers),retention:JSON.stringify({last,expired}),next};
}

// Bounded batches on the Worker also cover Pages, which uses the same D1.
// Every write is conditional so a concurrent submission always wins.
export async function sweep(db,now=Date.now()){
 const accounts=await db.prepare(`SELECT user_id,payload,revision FROM backups
   WHERE next_expiry<=? ORDER BY next_expiry LIMIT 4`).bind(now).all();
 for(const r of accounts.results){
   const old=JSON.parse(r.payload);
   const {data,next}=old?checkRetention(old,now):{data:old,next:null};
   if(data===old){
     await db.prepare('UPDATE backups SET next_expiry=? WHERE user_id=? AND revision=?').bind(next,r.user_id,r.revision).run();
   }else{
     await db.prepare(`UPDATE backups SET payload=?,next_expiry=?,revision=revision+1,updated_at=?,modified_at=?
       WHERE user_id=? AND revision=?`).bind(JSON.stringify(data),next,new Date(now).toISOString(),now,r.user_id,r.revision).run();
   }
 }
 const visitors=await db.prepare(`SELECT device_id,answers,modified_at,retention FROM visitor_scores
   WHERE next_expiry<=? ORDER BY next_expiry LIMIT 16`).bind(now).all();
 for(const r of visitors.results){
   const result=guestRetention(JSON.parse(r.answers),JSON.parse(r.retention),{},now);
   await db.prepare(`UPDATE visitor_scores SET answers=?,retention=?,next_expiry=?
     WHERE device_id=? AND modified_at=?`).bind(result.answers,result.retention,result.next,r.device_id,r.modified_at).run();
 }
}
