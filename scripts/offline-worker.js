// The build prepends the release version and a list of public asset paths.
const prefix='goc-on-tap-static-';
const cacheName=prefix+version;

async function storeFile(cache,path,expected){
  const response=await fetch(path,{credentials:'omit',cache:'no-cache',signal:AbortSignal.timeout(30000)});
  if(!response.ok||response.redirected)throw new Error('Không tải được '+path);
  if(expected){
    const bytes=await response.clone().arrayBuffer();
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    const actual=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
    if(actual!==expected)throw new Error('Tệp không đúng phiên bản '+path);
  }else{
    const html=await response.clone().text();
    if(!html.includes('Góc ôn tập')||(path==='/'&&!html.includes('id="exam-form"')))throw new Error('Trang không hợp lệ '+path);
  }
  await cache.put(path,response);
}

self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  try{
    const results=await Promise.allSettled(Object.entries(manifest).map(([path,digest])=>storeFile(cache,path,digest)));
    const failure=results.find(r=>r.status==='rejected');
    if(failure)throw failure.reason;
  }catch(error){
    await caches.delete(cacheName);
    throw error;
  }
  await self.skipWaiting();
})()));

self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await self.clients.claim();
  const names=await caches.keys();
  await Promise.all(names.filter(n=>n.startsWith(prefix)&&n!==cacheName).map(n=>caches.delete(n)));
})()));

self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin)return;
  const path=url.pathname.replace(/\/index\.html$/,'/').replace(/^\/privacy\.html$/,'/privacy');
  // Never intercept session, progress, admin or other API traffic.
  if(!Object.hasOwn(manifest,path))return;
  event.respondWith((async()=>{
    const cached=await caches.open(cacheName).then(c=>c.match(path)).catch(()=>null);
    return cached||fetch(request);
  })());
});
