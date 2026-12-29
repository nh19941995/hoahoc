import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {apiFetch,isOffline,setOffline} from '../offline.js';

const source=readFileSync(new URL('../scripts/offline-worker.js',import.meta.url),'utf8');
function worker(broken=false){
 const listeners={},origin='https://quiz.test',old='goc-on-tap-static-old';
 const stores=new Map([[old,new Map()],['unrelated',new Map()]]);
 const caches={
   keys:async()=>[...stores.keys()],
   delete:async key=>stores.delete(key),
   async open(key){
     if(!stores.has(key))stores.set(key,new Map());
     return {match:path=>stores.get(key).get(path),put:(path,response)=>stores.get(key).set(path,response)};
   }
 };
 const self={location:{origin},clients:{claim:async()=>{}},skipWaiting:async()=>{},
   addEventListener:(name,callback)=>listeners[name]=callback};
 const catalog='["test.json"]',path='/mon-hoc/danh-sach.json';
 const manifest={'/':null,[path]:createHash('sha256').update(catalog).digest('hex')};
 const fetch=async (url,init)=>{
   assert.equal(init.credentials,'omit');
   if(url==='/')return new Response('<title>Góc ôn tập</title><form id="exam-form">');
   assert.equal(url,path);
   return new Response(broken?'<html>Quota exceeded</html>':catalog);
 };
 runInNewContext(source,{self,caches,fetch,manifest,version:'new',crypto,URL,AbortSignal});
 const dispatch=type=>{
   let work;
   listeners[type]({waitUntil:p=>work=p});
   return work;
 };
 const get=(url,method='GET')=>{
   let result;
   listeners.fetch({request:{url:new URL(url,origin).href,method},respondWith:p=>result=p});
   return result;
 };
 return {dispatch,get,stores,old,path,catalog};
}

test('offline shell handles course links without intercepting API, third-party or POST requests',async()=>{
 const w=worker();
 await w.dispatch('install');await w.dispatch('activate');
 assert.equal(w.stores.has(w.old),false);
 assert(w.stores.has('unrelated'));
 assert.match(await (await w.get('/?mon=hoa-sinh')).text(),/exam-form/);
 assert.equal(await (await w.get(w.path)).text(),w.catalog);
 for(const url of ['/api/session','/api/backup','/api/chat','/api/admin/users','https://other.test/']){
   assert.equal(w.get(url),undefined);
 }
 assert.equal(w.get('/','POST'),undefined);
});

test('a quota page in place of a question file cannot replace the working release',async()=>{
 const w=worker(true);
 await assert.rejects(w.dispatch('install'),/phiên bản/);
 assert.deepEqual([...w.stores.keys()],[w.old,'unrelated']);
});

test('server outages pause requests, allow a reconnect probe, and leave ordinary rate limits alone',async t=>{
 const bar={hidden:true};
 t.mock.method(globalThis,'fetch',async()=>Response.json({error:'Retry later'},{status:429}));
 globalThis.document={documentElement:{toggleAttribute(){}},getElementById:()=>bar};
 globalThis.window=new EventTarget();
 t.after(()=>{setOffline(false);delete globalThis.window;delete globalThis.document;});
 assert.equal((await apiFetch('/api/visitor-progress')).status,429);
 assert.equal(isOffline(),false);
 for(const response of [new Response('quota',{status:429}),new Response('<html>Error</html>'),Response.json({error:'D1'},{status:503})]){
   fetch.mock.mockImplementationOnce(async()=>response);
   await assert.rejects(apiFetch('/api/config'),/ngoại tuyến/);
   assert.equal(bar.hidden,false);
   const calls=fetch.mock.callCount();
   await assert.rejects(apiFetch('/api/chat'),/ngoại tuyến/);
   assert.equal(fetch.mock.callCount(),calls);
   fetch.mock.mockImplementationOnce(async()=>Response.json({enabled:true}));
   assert.equal((await apiFetch('/api/config',{},true)).ok,true);
   setOffline(false);
   assert.equal(bar.hidden,true);
 }
});
