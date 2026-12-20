import { progress } from './progress.js';
const META='quiz-cloud-modified-v1', UNDO='quiz-cloud-before-restore-v1';
let app, host, config, user, busy=false, generation=0, timer, status='Chưa đăng nhập · tiến độ lưu trên máy', lastAt=null;
let offset=0, modified=0;
let lastSnapshot='';
try {const m=JSON.parse(localStorage.getItem(META)); modified=m?.modified || 0; offset=m?.offset || 0;} catch {}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function stamp(value) {
  modified=value;
  try {localStorage.setItem(META,JSON.stringify({modified,offset}));} catch {}
}
function changed() {
  const current=JSON.stringify(app.snapshot());if(current===lastSnapshot)return;
  lastSnapshot=current;stamp(Math.max(Date.now()+offset,modified+1)); schedule();
}
function schedule(delay=15000) {clearTimeout(timer); if(user) timer=setTimeout(sync,delay);}
async function request(path, options={}) {
  const r=await fetch('/api/'+path,{...options,credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json',...options.headers}});
  const data=await r.json();
  if(!r.ok) {const e=new Error(data.error || 'Không kết nối được cloud.');e.status=r.status;e.code=data.code;throw e;}
  return data;
}
function render() {
  window.dispatchEvent(new CustomEvent('quiz-account-changed',{detail:user||null}));
  const gate=document.getElementById('login-gate'), main=document.getElementById('app');
  if(gate && main) {
    if(user)delete main.dataset.guest;
    const allowed=!!user || main.dataset.guest==='true';
    if(gate.hidden!==allowed)scrollTo(0,0);
    gate.hidden=allowed; main.hidden=!allowed; main.inert=!allowed;
    if(allowed)document.getElementById('login-content').replaceChildren();
    if(!allowed)host=document.getElementById('login-content');
    else if(host?.id==='login-content')host=document.getElementById('cloud-settings');
  }
  const badge=document.getElementById('cloud-status');
  if(badge) badge.textContent=status;
  if(!host?.isConnected) return;
  host.innerHTML=`<h2>Đăng nhập và sao lưu tự động</h2><div class="card cloud-card">
  <p>Đăng nhập Google để tự động sao lưu tiến độ và lịch ôn. Bản thay đổi mới hơn sẽ được dùng trên các thiết bị.</p>
  ${!user?'<details class="login-benefits"><summary>Quyền lợi khi đăng nhập</summary><ul><li><b>Đồng bộ mọi thiết bị:</b> tự lưu kết quả đã nộp và lịch ôn SM-2.</li><li><b>Bảng xếp hạng:</b> đặt tên riêng và chọn người học để xem tiến độ từng môn.</li><li><b>Kết bạn:</b> đặt username, tìm bạn, gửi lời mời và xem bạn bè đang online.</li><li><b>PvP 1v1:</b> tạo phòng có mật khẩu, vào sảnh chờ và đấu cùng bạn bè bằng coin.</li><li><b>Streak và avatar:</b> hoàn thành bài mỗi ngày để nhận coin, dùng coin mua avatar. Tài khoản mới nhận 10 coin.</li><li><b>Góp ý và hỗ trợ:</b> báo cáo đáp án sai, nhắn tin cho admin và xem phản hồi.</li></ul><p class="mut">Không đăng nhập vẫn luyện tập, thi thử và ôn SM-2 được; tiến độ lưu trên trình duyệt đang dùng.</p></details>':''}
  <p role="status" aria-live="polite">${esc(status)}</p>
  ${user?`<p><b>${esc(user.email || 'Tài khoản Google')}</b></p><div class="row"><button id="cloud-sync" ${busy?'disabled':''}>Đồng bộ ngay</button><button id="cloud-logout" ${busy?'disabled':''}>Đăng xuất</button><button id="cloud-delete" ${busy?'disabled':''}>Xóa bản cloud và đăng xuất</button></div>`:
  `<div id="google-signin"></div><button id="cloud-login" ${!config?.enabled?'disabled':''}>Đăng nhập bằng Google</button>`}
  ${user?'<div class="row" style="margin-top:12px"><button id="cloud-undo">Khôi phục bản trước lần tải cloud gần nhất</button></div>':''}
  ${!user && !config?.enabled?'<button id="cloud-retry">Thử lại kết nối</button>':''}
  <p class="mut">Tự lưu sau khoảng 15 giây khi có thay đổi. Khi mất mạng, bạn vẫn học và lưu trên máy; web sẽ thử lại khi có mạng. Môn tự nhập chỉ có trên thiết bị đã nhập. <a href="privacy.html" target="_blank" rel="noopener">Quyền riêng tư</a></p></div>`;
  host.querySelector('#cloud-sync')?.addEventListener('click',()=>sync());
  host.querySelector('#cloud-logout')?.addEventListener('click',()=>logout());
  host.querySelector('#cloud-delete')?.addEventListener('click',async()=>{
    if(!confirm('Xóa bản tiến độ trên cloud và đăng xuất? Tiến độ trên máy vẫn được giữ.')) return;
    busy=true;clearTimeout(timer);render();
    try {const remote=await request('backup');if(remote.revision)await request('backup',{method:'DELETE',body:JSON.stringify({revision:remote.revision})});await logout();}
    catch(e){status=e.message;}finally{busy=false;render();}
  });
  host.querySelector('#cloud-login')?.addEventListener('click',login);
  host.querySelector('#cloud-retry')?.addEventListener('click',()=>location.reload());
  host.querySelector('#cloud-undo')?.addEventListener('click',()=>{
    try {
      const old=JSON.parse(localStorage.getItem(UNDO)); if(!old)throw new Error('Chưa có bản dự phòng trên máy.');
      app.restore(progress(old));changed();status='Đã khôi phục bản dự phòng; sẽ tự lưu lên cloud.';render();
    }catch(e){status=e.message;render();}
  });
}
async function logout() {
  try {await request('session',{method:'DELETE'});generation++;user=null;clearTimeout(timer);window.google?.accounts.id.disableAutoSelect();status='Đã đăng xuất · tiến độ vẫn lưu trên máy';}
  catch(e){status='Chưa đăng xuất được. '+e.message;}
  render();
}
let gis;
async function login() {
  status='Đang tải nút đăng nhập Google…';render();
  try {
    if(!gis)gis=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client?hl=vi';script.async=true;
      script.onload=resolve;script.onerror=()=>{script.remove();gis=null;reject(new Error('Không tải được Google. Hãy kiểm tra kết nối rồi thử lại.'));};document.head.append(script);
    });
    await gis;
    if(!host?.isConnected)return;
    google.accounts.id.initialize({client_id:config.clientId,auto_select:false,callback:async result=>{
      try {user=await request('session',{method:'POST',headers:{Authorization:'Bearer '+result.credential}});generation++;await sync();}
      catch(e){user=null;status=e.message;render();}
    }});
    host.querySelector('#cloud-login').hidden=true;
    google.accounts.id.renderButton(host.querySelector('#google-signin'),{type:'standard',theme:'outline',size:'large',text:'signin_with',locale:'vi',width:280});
    status='Bấm Đăng nhập bằng Google để tiếp tục.';
    host.querySelector('[role="status"]').textContent=status;
  }catch(e){status=e.message;render();}
}
async function sync() {
  if(!user || busy || !navigator.onLine)return;
  busy=true;const run=generation;status='Đang đồng bộ tiến độ…';render();
  try {
    for(let attempt=0;attempt<3;attempt++) {
      const previousAvatar=user.avatar;
      const remote=await request('backup');if(run!==generation)return;
      if(remote.avatar&&user?.avatar===previousAvatar&&remote.avatar!==previousAvatar)user={...user,avatar:remote.avatar};
      const local=progress(app.snapshot());
      if(!remote.data && remote.modifiedAt && modified<=remote.modifiedAt) {
        status='Bản cloud đã được xóa. Tiến độ trên máy vẫn giữ nguyên.';return;
      }
      if(remote.data && (remote.modifiedAt>modified ||
        (remote.modifiedAt===modified && JSON.stringify(progress(remote.data))!==JSON.stringify(local)))) {
        // Retain a local recovery copy before automatic last-write-wins replacement.
        localStorage.setItem(UNDO,JSON.stringify(local));
        app.restore(progress(remote.data));lastSnapshot=JSON.stringify(app.snapshot());stamp(remote.modifiedAt);
      }else if(modified>remote.modifiedAt || !remote.data) {
        const uploading=modified || Math.max(1,Date.now()+offset);
        try {await request('backup',{method:'PUT',body:JSON.stringify({schema:1,revision:remote.revision,modifiedAt:uploading,data:local})});}
        catch(e){if(e.status===409)continue;throw e;}
        if(!modified)stamp(uploading);
        if(modified!==uploading){schedule();}
      }
      lastAt=new Date();status='Đã đồng bộ lúc '+lastAt.toLocaleTimeString('vi-VN');return;
    }
    status='Đang chờ đồng bộ với thiết bị khác…';schedule(30000);
  }catch(e){
    if(e.status===401 || e.code==='BLOCKED'){user=null;status=e.code==='BLOCKED'?e.message:'Phiên đăng nhập hết hạn. Vào Cài đặt để đăng nhập lại; tiến độ vẫn lưu trên máy.';}
    else {status='Chưa đồng bộ · '+e.message;schedule(60000);}
  }finally{busy=false;render();}
}
export function mount(element) {host=element;render();}
export function syncStatus(){return status;}
export function currentUser(){return user||null;}
export async function apiRequest(path,options={}){
  try{return await request(path,options);}catch(e){
    if(e.status===401||e.code==='BLOCKED'){user=null;status=e.message;render();}
    throw e;
  }
}
export function updateProfile(profile){user=profile;render();}
export async function init(adapter) {
  app=adapter;
  window.addEventListener('quiz-progress-changed',changed);
  // Old installations have no edit timestamp. Preserve progress as the initial local version.
  if(!modified && Object.keys(app.snapshot().stats || {}).length)changed();
  lastSnapshot=JSON.stringify(app.snapshot());
  try {
    const started=Date.now();config=await request('config');
    offset=Math.round(config.serverTime-(started+Date.now())/2);if(!Number.isFinite(offset))offset=0;
    if(!config.enabled){status='Sao lưu cloud đang chờ cấu hình. Tiến độ vẫn lưu trên máy.';render();return;}
    try {user=await request('session');await sync();}catch(e){if(e.status!==401)status=e.message;}
  }catch{status='Chưa kết nối cloud · tiến độ vẫn lưu trên máy';}
  render();
  window.addEventListener('online',()=>sync());
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')sync();});
  setInterval(()=>{if(document.visibilityState==='visible')sync();},60000);
}
