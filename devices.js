// The server sets a random first-party HttpOnly cookie; never fingerprint the device.
let pending,last=0,loggedIn=false,scorePending,lastScores='',timer;
export async function registerVisit(force=false){
 if(pending)return pending;
 if(document.hidden||(!force&&Date.now()-last<60000))return;
 last=Date.now();
 pending=fetch('/api/visit',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(10000)}).catch(()=>null).finally(()=>{pending=null;});
 return pending;
}
export async function syncGuestRanking(){
 if(loggedIn)return;
 if(scorePending)return scorePending;
 scorePending=(async()=>{
  try{
   await registerVisit();
   const local=JSON.parse(localStorage.getItem('hoa-dai-cuong-quiz-v1')||'{}').stats||{};
   const stats=Object.fromEntries(Object.entries(local).filter(([,s])=>s?.n>0)
     .map(([id,s])=>[id,{n:1,ok:s.ok>0?1:0,last:0}]));
   const encoded=JSON.stringify(stats);if(encoded===lastScores)return;
   const response=await fetch('/api/visitor-progress',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({stats,modifiedAt:Date.now()}),signal:AbortSignal.timeout(10000)});
   if(response.ok)lastScores=encoded;
   else if(response.status===429){clearTimeout(timer);timer=setTimeout(()=>void syncGuestRanking(),16000);}
  }catch{}finally{scorePending=null;}
 })();return scorePending;
}
void syncGuestRanking();
setInterval(()=>{if(!document.hidden){void registerVisit();void syncGuestRanking();}},120000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){void registerVisit();void syncGuestRanking();}});
window.addEventListener('quiz-account-changed',e=>{const next=!!e.detail;if(next!==loggedIn){loggedIn=next;lastScores='';void registerVisit(true).then(()=>syncGuestRanking());}});
window.addEventListener('quiz-progress-changed',()=>{clearTimeout(timer);timer=setTimeout(()=>void syncGuestRanking(),16000);});
