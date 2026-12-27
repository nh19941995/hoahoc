import {activity,courseOf,checkRetention} from './retention.js';
// The server sets a random first-party HttpOnly cookie; never fingerprint the device.
let pending,last=0,loggedIn=false,scorePending,lastScores='',timer;
export async function registerVisit(force=false){
 if(pending)return pending;
 if(document.hidden||(!force&&Date.now()-last<60000))return;
 last=Date.now();
 pending=fetch('/api/visit',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(10000)}).catch(()=>null).finally(()=>{pending=null;});
 return pending;
}
// The local study history can contain signed-in study too. Track only the
// outcomes of submissions made in guest mode for devices already linked.
let submitted=new Map();
export function guestSubmitted(outcomes){
 if(loggedIn)return;
 for(const [id,correct] of outcomes)submitted.set(id,!!(correct||submitted.get(id)));
 if(submitted.size)void syncGuestRanking();
}
export async function syncGuestRanking(){
 if(loggedIn)return;
 if(scorePending)return scorePending;
 scorePending=(async()=>{
  try{
   await registerVisit();
   const saved=JSON.parse(localStorage.getItem('hoa-dai-cuong-quiz-v1')||'{}');
   const local=checkRetention({stats:saved.stats||{},hist:saved.hist||[]}).data.stats;
   const last=activity({stats:local,hist:saved.hist||[]});
   const stats=Object.fromEntries(Object.entries(local).filter(([,s])=>s?.n>0)
     .map(([id,s])=>[id,{n:1,ok:s.ok>0?1:0,last:0,at:s.at||last[courseOf(id)]||undefined}]));
   const encoded=JSON.stringify(stats);if(encoded===lastScores&&!submitted.size)return;
   const batch=submitted;
   const recent=batch.size?Object.fromEntries([...batch].map(([id,ok])=>[id,{n:1,ok:Number(ok),last:0,at:local[id]?.at}])):undefined;
   submitted=new Map();
   let response;
   try{response=await fetch('/api/visitor-progress',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({stats,submitted:recent,modifiedAt:Date.now()}),signal:AbortSignal.timeout(10000)});
   }finally{
    if(!response?.ok&&!loggedIn)for(const [id,ok] of batch)submitted.set(id,!!(ok||submitted.get(id)));
   }
   if(response.ok)lastScores=encoded;
   else if(response.status===429){clearTimeout(timer);timer=setTimeout(()=>void syncGuestRanking(),16000);}
  }catch{}finally{scorePending=null;}
 })();return scorePending;
}
void syncGuestRanking();
setInterval(()=>{if(!document.hidden){void registerVisit();void syncGuestRanking();}},120000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){void registerVisit();void syncGuestRanking();}});
window.addEventListener('quiz-account-changed',e=>{const next=!!e.detail;if(next!==loggedIn){loggedIn=next;if(next)submitted.clear();lastScores='';void registerVisit(true).then(()=>syncGuestRanking());}});
window.addEventListener('quiz-progress-changed',()=>{clearTimeout(timer);timer=setTimeout(()=>void syncGuestRanking(),16000);});
