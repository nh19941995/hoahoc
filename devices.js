import {activity,courseOf,checkRetention} from './retention.js';
import {apiFetch,isOffline} from './offline.js';
// The server sets a random first-party HttpOnly cookie; never fingerprint the device.
let pending,last=0,loggedIn=null,scorePending,lastScores='',timer;
export async function registerVisit(force=false){
 if(pending)return pending;
 if(isOffline()||document.hidden||(!force&&Date.now()-last<60000))return;
 last=Date.now();
 pending=apiFetch('/api/visit',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(10000)}).catch(()=>null).finally(()=>{pending=null;});
 return pending;
}
// The local study history can contain signed-in study too. Track only the
// outcomes of submissions made in guest mode for devices already linked.
const queuedKey='quiz-guest-submissions-v1';
let submitted=new Map();
try{submitted=new Map(JSON.parse(localStorage.getItem(queuedKey)||'[]'));}catch{}
function persistQueue(){
 try{
   if(submitted.size)localStorage.setItem(queuedKey,JSON.stringify([...submitted]));
   else localStorage.removeItem(queuedKey);
 }catch{/* Full study results are also kept locally by the quiz. */}
}
export function guestSubmitted(outcomes){
 if(loggedIn)return;
 for(const [id,correct] of outcomes)submitted.set(id,{correct:!!(correct||submitted.get(id)?.correct)});
 if(submitted.size){persistQueue();void syncGuestRanking();}
}
export async function syncGuestRanking(){
 if(loggedIn||isOffline())return;
 if(scorePending)return scorePending;
 scorePending=(async()=>{
  try{
   await registerVisit();
   if(loggedIn||isOffline())return;
   const saved=JSON.parse(localStorage.getItem('hoa-dai-cuong-quiz-v1')||'{}');
   const local=checkRetention({stats:saved.stats||{},hist:saved.hist||[]}).data.stats;
   const last=activity({stats:local,hist:saved.hist||[]});
   const stats=Object.fromEntries(Object.entries(local).filter(([,s])=>s?.n>0)
     .map(([id,s])=>[id,{n:1,ok:s.ok>0?1:0,last:0,at:s.at||last[courseOf(id)]||undefined}]));
   const encoded=JSON.stringify(stats);if(encoded===lastScores&&!submitted.size)return;
   const batch=new Map(submitted);
   const recent=batch.size?Object.fromEntries([...batch].filter(([id])=>local[id]?.n>0)
     .map(([id,v])=>[id,{n:1,ok:Number(v.correct),last:0,at:local[id].at}])):undefined;
   const response=await apiFetch('/api/visitor-progress',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({stats,submitted:recent,modifiedAt:Date.now()}),signal:AbortSignal.timeout(10000)});
   if(response.ok&&!loggedIn){
     lastScores=encoded;
     // Preserve answers submitted while this request was in flight.
     for(const [id,value] of batch)if(submitted.get(id)===value)submitted.delete(id);
     if(batch.size)persistQueue();
   }
   else if(response.status===429){clearTimeout(timer);timer=setTimeout(()=>void syncGuestRanking(),16000);}
  }catch{}finally{scorePending=null;}
 })();return scorePending;
}
window.addEventListener('quiz-reconnected',()=>{last=Date.now();void syncGuestRanking();});
setInterval(()=>{if(!document.hidden){void registerVisit();void syncGuestRanking();}},120000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){void registerVisit();void syncGuestRanking();}});
window.addEventListener('quiz-account-changed',e=>{
 const next=!!e.detail;if(next===loggedIn)return;
 loggedIn=next;
 if(next){submitted.clear();persistQueue();}
 lastScores='';void registerVisit(true).then(()=>syncGuestRanking());
});
window.addEventListener('quiz-progress-changed',e=>{
 if(e.detail==='reset'){submitted.clear();persistQueue();}
 clearTimeout(timer);timer=setTimeout(()=>void syncGuestRanking(),16000);
});
