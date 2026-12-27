// Fixed rollout date for legacy work with no submission time. Never reset on deploy.
export const START=Date.parse('2026-12-27T22:46:11+07:00');
const zone=7*3600000;
export function expiresAt(time){
 const d=new Date(time+zone),day=d.getUTCDate();
 d.setUTCDate(1);
 d.setUTCMonth(d.getUTCMonth()+4,0);
 d.setUTCDate(Math.min(day,d.getUTCDate()));
 return d.getTime()-zone;
}
export const courseOf=id=>id.includes('|')?id.split('|',1)[0]:'';
export function activity(data){
 const last=Object.create(null);
 for(const [id,v] of Object.entries(data.stats)){
   const course=courseOf(id);
   if(course&&v?.n)last[course]=Math.max(last[course]||0,v.at||0);
 }
 for(const h of data.hist||[]){
   if(h?.sub&&h.t)last[h.sub]=Math.max(last[h.sub]||0,h.t);
 }
 return last;
}

// Subject-level cutoffs prevent stale offline copies from undoing a purge.
export function removeExpired(data,cutoffs){
 const expired={...data.expired};
 const changed=new Set();
 for(const [course,time] of Object.entries(cutoffs||{})){
   if(time>(expired[course]||0)){expired[course]=time;changed.add(course);}
 }
 if(!changed.size)return data;
 const keep=(course,t)=>!changed.has(course)||t>=expired[course];
 const stats=Object.fromEntries(Object.entries(data.stats).filter(([id,v])=>keep(courseOf(id),v.at)));
 const hist=data.hist.filter(h=>keep(h.sub,h.t));
 const pf=Object.fromEntries(Object.entries(data.pf||{}).filter(([key])=>!changed.has(key)));
 return {...data,stats,hist,pf,expired};
}

export function checkRetention(data,now=Date.now()){
 const due=Object.create(null);
 let next=null;
 for(const [course,t] of Object.entries(activity(data))){
   const end=expiresAt(t||START);
   if(end<=now)due[course]=end;
   else if(!next||end<next)next=end;
 }
 return {data:removeExpired(data,due),next};
}
