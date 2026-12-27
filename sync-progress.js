import {progress} from './progress.js';
import {removeExpired} from './retention.js';

const historyKey=h=>h.id || JSON.stringify([h.t,h.sub,h.mode,h.tot,h.ok]);
const missed=s=>s.n-s.ok;
const empty={n:0,ok:0,last:0};

// A second device can finish a quiz while unaware that the first device
// reset its data. Replay only work submitted after that reset.
function afterReset(local,remote,pending){
 const resetAt=remote.resetAt;
 const receipts=new Map(local.hist.filter(h=>h.t>resetAt&&h.id).map(h=>[h.id,h]));
 const hist=[],stats=Object.create(null);
 for(const {id,results} of pending){
   const h=receipts.get(id);if(!h)continue;
   hist.push(h);
   for(const [key,right] of results){
     const s=stats[key]??={...empty};
     s.n++;s.ok+=right;s.last=right;s.at=h.t;
     const sm2=local.stats[key]?.sm2;
     if(sm2?.reviewedAt>resetAt)s.sm2=sm2;
   }
 }
 if(!hist.length)return remote;
 const fresh=progress({stats,hist,resetAt,xp:hist.reduce((xp,h)=>xp+h.xp,0)});
 return mergeProgress(fresh,remote,{pending});
}

// Only completed submissions are queued, in browser storage. The short ID in
// history also acts as a receipt when a PUT succeeded but its response was lost.
export function mergeProgress(local,remote,{pending=[],stars={},preferLocal=false,importStars=false}={}){
 if(!remote)return local;
 if((remote.resetAt||0)!==(local.resetAt||0)){
   return (remote.resetAt||0)>(local.resetAt||0)?afterReset(local,remote,pending):local;
 }
 local=removeExpired(local,remote.expired);
 // A stale device cannot expire a course another device kept active.
 const history=new Map(remote.hist.map(h=>[historyKey(h),h]));
 const attempts=new Map(local.hist.filter(h=>h.id).map(h=>[h.id,h]));
 const changes=new Map();
 let newXP=0;
 for(const batch of pending){
   const item=attempts.get(batch.id);
   if(!item||history.has(batch.id))continue;
   newXP+=item.xp;
   for(const [id,ok] of batch.results){
     const delta=changes.get(id)||{right:0,wrong:0};
     if(ok)delta.right++;else delta.wrong++;
     changes.set(id,delta);
   }
   history.set(batch.id,item);
 }
 for(const h of local.hist)history.set(historyKey(h),h);
 const hist=[...history.values()].sort((a,b)=>a.t-b.t||historyKey(a).localeCompare(historyKey(b))).slice(-200);
 const stats=Object.create(null);
 for(const id of new Set([...Object.keys(remote.stats),...Object.keys(local.stats)])){
   const a=local.stats[id]||empty,b=remote.stats[id]||empty;
   const change=changes.get(id);
   // Older snapshots contain cumulative totals only. Keep known successes
   // and misses once, adding distinct new submissions on top of the server.
   const ok=Math.max(a.ok,b.ok+(change?.right||0));
   const n=ok+Math.max(missed(a),missed(b)+(change?.wrong||0));
   const latest=!b.n?a:!a.n?b:(a.at||0)!==(b.at||0)?((a.at||0)>(b.at||0)?a:b):
     (a.n===b.n?(preferLocal?a:b):(a.n>b.n?a:b));
   const sm2=(a.sm2?.reviewedAt??-1)>(b.sm2?.reviewedAt??-1)?a.sm2:b.sm2;
   stats[id]={n,ok,last:latest.last,...(latest.at?{at:latest.at}:{}),...(sm2?{sm2}:{})};
 }
 const star=Object.assign(Object.create(null),remote.star,importStars?local.star:{});
 for(const [id,on] of Object.entries(stars)){
   if(on)star[id]=1;else delete star[id];
 }
 const dy=!local.dy?remote.dy:!remote.dy?local.dy:
   local.dy.last===remote.dy.last?(local.dy.n>remote.dy.n?local.dy:remote.dy):
   (local.hist.at(-1)?.t||0)>(remote.hist.at(-1)?.t||0)?local.dy:remote.dy;
 return progress({stats,hist,star,pf:{...remote.pf,...local.pf},xp:Math.max(local.xp,remote.xp+newXP),
   dy,cur:remote.cur,resetAt:remote.resetAt,expired:remote.expired});
}
