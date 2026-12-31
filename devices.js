import {apiFetch,isOffline} from './offline.js';
// The server sets a random first-party HttpOnly cookie; never fingerprint the device.
let pending,last=0,loggedIn=false;
export async function registerVisit(force=false){
 if(pending)return pending;
 if(!loggedIn||isOffline()||document.hidden||(!force&&Date.now()-last<60000))return;
 last=Date.now();
 pending=apiFetch('/api/visit',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(10000)}).catch(()=>null).finally(()=>{pending=null;});
 return pending;
}
window.addEventListener('quiz-reconnected',()=>{last=Date.now();});
setInterval(()=>{if(!document.hidden)void registerVisit();},120000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void registerVisit();});
window.addEventListener('quiz-account-changed',e=>{
 const next=!!e.detail;if(next===loggedIn)return;
 loggedIn=next;void registerVisit(true);
});
