// A working network connection doesn't guarantee that the API has quota.
export const offlineMessage='Đang học ngoại tuyến. Tiến độ được lưu trên máy.';
let paused=false;
export const isOffline=()=>paused;
let warningDay='',warningTimer;
function showQuotaWarning(headers){
  const day=headers.get('X-Quiz-Quota');
  if(!day||day===warningDay||!/^\d{4}-\d{2}-\d{2}$/.test(day))return;
  // Trust the server clock even if the student's device has the wrong time.
  const now=Date.parse(headers.get('Date'))||Date.now();
  const remaining=Date.parse(day+'T00:00:00Z')+86400000-now;
  if(!(remaining>0&&remaining<=86400000))return;
  const notice=document.getElementById('quota-warning');
  if(!notice)return;
  warningDay=day;
  clearTimeout(warningTimer);
  const key='quota-dismissed';
  try{if(sessionStorage.getItem(key)===day)return;}catch{}
  notice.hidden=false;
  notice.querySelector('button').onclick=()=>{
    notice.hidden=true;
    try{sessionStorage.setItem(key,day);}catch{}
  };
  warningTimer=setTimeout(()=>{notice.hidden=true;},remaining);
}
export function setOffline(value){
  if(paused===value)return;
  paused=value;
  document.documentElement.toggleAttribute('data-offline',value);
  document.getElementById('offline-bar').hidden=!value;
  if(value)window.dispatchEvent(new Event('quiz-offline'));
}

export async function apiFetch(path,options,probe=false){
  if(paused&&!probe)throw new Error(offlineMessage);
  try{
    const response=await fetch(path,options);
    showQuotaWarning(response.headers);
    // Cloudflare may serve an HTML quota page, even with a 200 status.
    // Application limits (e.g. a 429 for rapid submissions) are JSON.
    if(response.status>=500||!response.headers.get('content-type')?.includes('application/json')){
      throw new Error(offlineMessage);
    }
    return response;
  }catch{
    setOffline(true);
    throw new Error(offlineMessage);
  }
}

let cacheStatus='Đang chuẩn bị các môn học để dùng ngoại tuyến…';
export function showCacheStatus(text=cacheStatus){
  cacheStatus=text;
  const label=document.getElementById('offline-ready');
  if(label)label.textContent=text;
}
export async function prepareOffline(){
  const ready='Đã tải các môn học. Bạn có thể mở lại trang này khi ngoại tuyến.';
  if(!('serviceWorker' in navigator)){
    showCacheStatus('Trình duyệt này chưa hỗ trợ mở lại trang khi mất mạng.');
    return;
  }
  try{
    if(navigator.serviceWorker.controller)showCacheStatus(ready);
    const registration=await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});
    const worker=registration.installing;
    if(worker&&!registration.active)worker.addEventListener('statechange',()=>{
      if(worker.state==='redundant')showCacheStatus('Chưa tải đủ dữ liệu ngoại tuyến. Hãy mở lại trang khi có mạng.');
    });
    await navigator.serviceWorker.ready;
    showCacheStatus(ready);
  }catch{
    if(!navigator.serviceWorker.controller)showCacheStatus('Chưa lưu được trang ngoại tuyến. Hãy kiểm tra kết nối và dung lượng trình duyệt.');
  }
}
