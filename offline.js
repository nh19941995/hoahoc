// A working network connection doesn't guarantee that the API has quota.
const defaultMessage='Đang học ngoại tuyến. Tiến độ được lưu trên máy.';
export let offlineMessage=defaultMessage;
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
// The admin can reserve the remaining quota for a few accounts. Everyone else
// keeps studying in the open tab and sends nothing until the quota resets.
let emergencyEnd=0;
export const emergencyUntil=()=>emergencyEnd>Date.now()?emergencyEnd:0;
function showEmergency(on){
  const notice=document.getElementById('emergency-notice'),bar=document.querySelector('#offline-bar [role=status]');
  offlineMessage=on?'Đang ở chế độ offline vì hết hạn mức. Tiến độ được lưu trên máy.':defaultMessage;
  bar.innerHTML=on?'<b>Đang offline vì hết hạn mức</b> Vui lòng đừng tải lại trang':'<b>Đang học ngoại tuyến</b> Lưu tiến độ trên máy';
  notice.hidden=!on;
  window.dispatchEvent(new Event('quiz-emergency'));
  if(!on)return;
  document.getElementById('quota-warning').hidden=true;
  const end=new Date(emergencyEnd);
  notice.querySelector('time').textContent=end.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})+' ngày '+end.getDate()+'/'+(end.getMonth()+1);
  notice.querySelectorAll('button').forEach(b=>b.onclick=()=>{notice.hidden=true;});
}
export function enterEmergency({retryAfter}){
  // Use the remaining time, since the clock on this device may be wrong.
  emergencyEnd=Date.now()+Math.min(86400000,Math.max(0,Number(retryAfter)||0));
  showEmergency(true);
  if(paused)window.dispatchEvent(new Event('quiz-offline'));
  else setOffline(true);
}
export function setOffline(value){
  if(emergencyEnd&&(!value||!emergencyUntil())){emergencyEnd=0;showEmergency(false);}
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
    if(response.status===503&&response.headers.get('content-type')?.includes('application/json')){
      const data=await response.clone().json();
      if(data.code==='EMERGENCY')enterEmergency(data);
    }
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
