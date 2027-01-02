import {checkRetention} from './retention.js';
import {icon} from './study.js';
import { progress } from './progress.js';
import {mergeProgress} from './sync-progress.js';
import {apiFetch,isOffline,setOffline,offlineMessage,enterEmergency,emergencyUntil} from './offline.js';
const META='quiz-cloud-modified-v1', UNDO='quiz-cloud-before-restore-v1', MEMBER='quiz-signed-in-v1';
let app, host, config, user, busy=false, generation=0, timer, status='Đang kiểm tra đăng nhập…', lastAt=null;
let offset=0, modified=0;
let lastSnapshot='',inFlight,queued=false;
try {const m=JSON.parse(localStorage.getItem(META)); modified=m?.modified || 0; offset=m?.offset || 0;} catch {}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function stamp(value) {
  modified=value;
  try {localStorage.setItem(META,JSON.stringify({modified,offset}));} catch {}
}
export function studyTime(){return Math.max(Date.now()+offset,modified+1);}
function changed(event) {
  if(event?.detail==='course'){if(user)void sync();return;}
  const current=JSON.stringify(app.snapshot());if(current===lastSnapshot)return;
  lastSnapshot=current;stamp(studyTime());
  if(['submit','reset','recover'].includes(event?.detail)){
    clearTimeout(timer);
    if(busy)queued=true;else void sync();
  }else schedule();
}
function schedule(delay=15000) {clearTimeout(timer); if(user) timer=setTimeout(sync,delay);}
async function request(path, options={},probe=false) {
  const r=await apiFetch('/api/'+path,{...options,credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json',...options.headers}},probe);
  const data=await r.json();
  if(!r.ok) {const e=new Error(data.error || 'Không kết nối được cloud.');e.status=r.status;e.code=data.code;throw e;}
  return data;
}
// Learning needs an account. This mark only keeps someone who signed in on this browser
// from being locked out by a network failure or an exhausted quota. The server never trusts it.
let member='';
function remember(id){
  member=id;
  try{localStorage.setItem(MEMBER,id);}catch{}
}
// The session ended without the learner signing out.
let ended=false;
function signedOut(message,expired=false){user=null;ended=expired;remember('');status=message;}
function gateNotice(){
  if(ended)return ['Phiên đăng nhập đã hết','Đăng nhập lại bằng tài khoản Google để học tiếp. Tiến độ vẫn lưu trên máy.'];
  const page=app?.destination?.();
  // While the server is unreachable, the status line below explains why signing in fails.
  return ['Bắt buộc đăng nhập để sử dụng',isOffline()?'':
    'Vui lòng đăng nhập bằng tài khoản Google để vào học.'+(page?` Đăng nhập xong, web mở ngay ${page}.`:'')];
}
const lockedMessage='Chưa kết nối được máy chủ để đăng nhập. Hãy kiểm tra mạng rồi thử lại.';
function render() {
  window.dispatchEvent(new CustomEvent('quiz-account-changed',{detail:user||null}));
  const gate=document.getElementById('login-gate'), main=document.getElementById('app');
  if(gate && main) {
    const allowed=!!user || !!member&&isOffline();
    const switched=gate.hidden!==allowed;
    gate.hidden=allowed; main.hidden=!allowed; main.inert=!allowed;
    document.documentElement.toggleAttribute('data-locked',!allowed);
    if(switched){scrollTo(0,0);window.dispatchEvent(new Event('quiz-access'));}
    if(!allowed&&isOffline())status=emergencyUntil()?'Web tạm hết hạn mức trong ngày. Hãy quay lại sau.':lockedMessage;
    if(allowed)document.getElementById('login-content').replaceChildren();
    if(!allowed)host=document.getElementById('login-content');
    else if(host?.id==='login-content')host=document.getElementById('cloud-settings');
  }
  const badge=document.getElementById('cloud-status');
  if(badge) badge.textContent=status;
  if(!host?.isConnected) return;
  const locked=!!gate&&!gate.hidden,notice=gateNotice();
  host.innerHTML=`<h2>Đăng nhập và sao lưu tự động</h2><div class="card cloud-card">
  <p>Kết quả được gộp theo từng câu giữa các thiết bị. Lần trả lời gần nhất quyết định trạng thái đúng, sai.</p>
  ${!user?'<details class="login-benefits"><summary>Quyền lợi khi đăng nhập</summary><ul><li><b>Đồng bộ mọi thiết bị:</b> tự lưu kết quả đã nộp và lịch ôn SM-2.</li><li><b>Bảng xếp hạng:</b> đặt tên riêng và chọn người học để xem tiến độ từng môn.</li><li><b>Kết bạn:</b> gửi lời mời ngay trên bảng xếp hạng hoặc tìm bạn theo username.</li><li><b>Nhắn tin:</b> gửi tin cho tài khoản khác kể cả khi họ ngoại tuyến.</li><li><b>PvP 1v1:</b> tạo phòng có mật khẩu, vào sảnh chờ và đấu cùng bạn bè bằng coin.</li><li><b>Streak và avatar:</b> hoàn thành bài mỗi ngày để nhận coin, dùng coin mua avatar. Tài khoản mới nhận 10 coin.</li><li><b>Góp ý và hỗ trợ:</b> báo cáo đáp án sai, nhắn tin cho admin và xem phản hồi.</li></ul><p class="mut">Tiến độ đã lưu trên trình duyệt này được gộp vào tài khoản khi bạn đăng nhập.</p></details>':''}
  ${locked?`<div id="login-notice" class="login-notice" role="${ended?'alert':'note'}">${icon('lock')}<div><b>${notice[0]}</b><p>${esc(notice[1])}</p></div></div>`:''}
  <p role="status" aria-live="polite">${esc(status)}</p>
  ${user?`<p><b>${esc(user.email || 'Tài khoản Google')}</b></p><div class="row"><button id="cloud-sync" ${busy?'disabled':''}>Đồng bộ ngay</button><button id="cloud-logout" ${busy?'disabled':''}>Đăng xuất</button><button id="cloud-delete" ${busy?'disabled':''}>Xóa bản cloud và đăng xuất</button></div>`:
  `<div id="google-signin"></div><button id="cloud-login" ${locked?'aria-describedby="login-notice"':''} ${!config?.enabled?'disabled':''}>Đăng nhập bằng Google</button>`}
  ${user?'<div class="row" style="margin-top:12px"><button id="cloud-undo">Gộp tiến độ từ bản dự phòng trên máy</button><button hidden id="cloud-legacy">Gộp bản dự phòng từ phiên bản cũ</button></div>':''}
  ${!user && (!config?.enabled || isOffline())?'<button id="cloud-retry">Thử lại kết nối</button>':''}
  <p class="mut">Tự đồng bộ ngay khi nộp bài. Các thay đổi khác được lưu sau khoảng 15 giây. Khi mất mạng, bạn vẫn học và lưu trên máy; web sẽ thử lại khi có mạng. Sau 3 tháng không nộp bài, tiến độ của môn đó sẽ bị xóa. Môn tự nhập chỉ có trên thiết bị đã nhập. <a href="privacy.html" target="_blank" rel="noopener">Quyền riêng tư</a></p></div>`;
  host.querySelector('#cloud-sync')?.addEventListener('click',()=>resume());
  host.querySelector('#cloud-logout')?.addEventListener('click',()=>logout());
  host.querySelector('#cloud-delete')?.addEventListener('click',async()=>{
    if(!confirm('Xóa bản tiến độ trên cloud và đăng xuất? Tiến độ trên máy vẫn được giữ.')) return;
    busy=true;clearTimeout(timer);render();
    try {const remote=await request('backup');if(remote.revision)await request('backup',{method:'DELETE',body:JSON.stringify({revision:remote.revision,userId:user.userId})});await logout();}
    catch(e){status=e.message;}finally{busy=false;render();}
  });
  host.querySelector('#cloud-login')?.addEventListener('click',login);
  host.querySelector('#cloud-retry')?.addEventListener('click',()=>connect());
  const legacy=host.querySelector('#cloud-legacy');
  try{if(legacy)legacy.hidden=!localStorage.getItem(UNDO);}catch{}
  legacy?.addEventListener('click',()=>recover(true));
  host.querySelector('#cloud-undo')?.addEventListener('click',()=>recover(false));
}
function recover(legacy){
    try {
      const old=JSON.parse(localStorage.getItem(legacy?UNDO:UNDO+':'+user.userId));
      if(!old)throw new Error('Chưa có bản dự phòng trên máy.');
      const local=progress(app.snapshot()),previous=progress(old);
      if(legacy&&!confirm('Bản cũ chưa ghi tên tài khoản. Chỉ tiếp tục nếu đây là tiến độ của bạn trên trình duyệt này.'))return;
      const data=mergeProgress({...previous,resetAt:local.resetAt},local,{importStars:true});
      if(same(data,local))throw new Error('Bản dự phòng không có thêm tiến độ.');
      const edits=app.edits();
      app.restore(data,user.userId,{...edits,stars:{...previous.star,...edits.stars}});changed({detail:'recover'});
    }catch(e){status=e.message;render();}
}
async function logout() {
  try {await request('session',{method:'DELETE'});generation++;clearTimeout(timer);window.google?.accounts.id.disableAutoSelect();signedOut('Đã đăng xuất. Tiến độ vẫn lưu trên máy.');}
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
      try {
        // An admin or exempt account can sign in while this tab is offline.
        const recovering=isOffline();
        user=await request('session',{method:'POST',headers:{Authorization:'Bearer '+result.credential}},true);
        remember(user.userId);ended=false;
        generation++;setOffline(false);delay=60000;retryAt=0;
        await sync();
        if(recovering&&!isOffline())window.dispatchEvent(new Event('quiz-reconnected'));
      }
      catch(e){user=null;status=e.message;render();}
    }});
    host.querySelector('#cloud-login').hidden=true;
    google.accounts.id.renderButton(host.querySelector('#google-signin'),{type:'standard',theme:'outline',size:'large',text:'signin_with',locale:'vi',width:280});
    status='Bấm Đăng nhập bằng Google để tiếp tục.';
    host.querySelector('[role="status"]').textContent=status;
  }catch(e){status=e.message;render();}
}
const same=(a,b)=>JSON.stringify({...a,cur:null})===JSON.stringify({...b,cur:null});

// Keep a different account's offline work out of this session, including any
// unacknowledged submissions. Never send this local envelope to the server.
function activateAccount(id){
  const edits=app.edits();
  if(!edits.owner||edits.owner===id)return;
  const key=owner=>'quiz-cloud-offline:'+owner;
  localStorage.setItem(key(edits.owner),JSON.stringify({data:app.snapshot(),edits,modified}));
  const cached=JSON.parse(localStorage.getItem(key(id)));
  app.restore(progress(cached?.data||{stats:{},hist:[]}),id,cached?.edits);
  lastSnapshot=JSON.stringify(app.snapshot());
  stamp(cached?.modified||0);
  localStorage.removeItem(key(id));
}

export function waitForSubmission(){
  return inFlight||Promise.resolve();
}
function sync(){
  if(!user||busy)return inFlight;
  if(isOffline()||!navigator.onLine){status=offlineMessage;render();return;}
  busy=true;
  inFlight=runSync(generation,user.userId).finally(()=>{
    busy=false;inFlight=null;render();
    if(queued){queued=false;return sync();}
  });
  return inFlight;
}
async function runSync(run,id){
  const active=()=>run===generation&&user?.userId===id;
  try {
    activateAccount(id);
    status='Đang đồng bộ tiến độ…';render();
    for(let attempt=0;attempt<4;attempt++){
      const {avatar:previousAvatar,frame:previousFrame}=user;
      const remote=await request('backup');if(!active())return;
      if(remote.userId!==id)throw new Error('Tài khoản đã thay đổi. Hãy tải lại trang.');
      if(remote.avatar&&user.avatar===previousAvatar&&remote.avatar!==previousAvatar)user={...user,avatar:remote.avatar};
      if(remote.frame&&user.frame===previousFrame&&remote.frame!==previousFrame)user={...user,frame:remote.frame};
      const local=progress(app.snapshot()),edits=app.edits();
      const before=modified;
      if(!remote.data&&remote.modifiedAt&&before<=remote.modifiedAt){
        status='Bản cloud đã được xóa. Tiến độ trên máy vẫn giữ nguyên.';return;
      }
      const cloud=remote.data?progress(remote.data):remote.modifiedAt?
        progress({stats:{},hist:[],resetAt:remote.modifiedAt}):null;
      const combined=mergeProgress(checkRetention(local,studyTime()).data,cloud,{...edits,preferLocal:before>remote.modifiedAt,importStars:!edits.owner});
      if(!remote.data&&cloud&&same(combined,cloud)){
        status='Bản cloud đã được xóa. Tiến độ trên máy vẫn giữ nguyên.';return;
      }
      let syncedAt=remote.modifiedAt;
      if(!cloud||!same(cloud,combined)){
        syncedAt=Math.max(studyTime(),remote.modifiedAt+1,combined.resetAt||0);
        try {
          await request('backup',{method:'PUT',body:JSON.stringify({
            schema:2,userId:id,revision:remote.revision,modifiedAt:syncedAt,data:combined
          })});
        }catch(e){if(e.status===409)continue;throw e;}
        if(!active())return;
        // A submission during the PUT must survive its acknowledgement.
        if(before!==modified)continue;
      }
      if(!same(combined,local)){
        if(Object.keys(local.stats).length){
          try{localStorage.setItem(UNDO+':'+id,JSON.stringify(local));}catch{}
        }
        app.restore(combined,id);
      }else app.acknowledge(id);
      lastSnapshot=JSON.stringify(app.snapshot());stamp(syncedAt);
      lastAt=new Date();status='Đã đồng bộ lúc '+lastAt.toLocaleTimeString('vi-VN');return;
    }
    status='Đang chờ đồng bộ với thiết bị khác…';schedule(30000);
  }catch(e){
    if(!active())return;
    if(e.status===401||e.code==='BLOCKED')signedOut(e.code==='BLOCKED'?e.message:'',e.code!=='BLOCKED');
    else if(isOffline())status=offlineMessage;
    else {status='Chưa đồng bộ · '+e.message;schedule(60000);}
  }
}
export function mount(element) {host=element;render();}
export function syncStatus(){return status;}
export function currentUser(){return user||null;}
export async function apiRequest(path,options={}){
  try{return await request(path,options);}catch(e){
    if(e.status===401||e.code==='BLOCKED'){signedOut(e.code==='BLOCKED'?e.message:'',e.code!=='BLOCKED');render();}
    throw e;
  }
}
export function updateProfile(profile){user=profile;render();}
let connecting=false,delay=60000,retryAt=0;
function resume(){
  return isOffline()?connect():sync();
}
async function connect(){
  if(connecting||busy)return;
  if(emergencyUntil()&&document.getElementById('offline-retry').disabled)return;
  if(!navigator.onLine){setOffline(true);status=offlineMessage;render();return;}
  connecting=true;
  const retry=document.getElementById('offline-retry');
  retry.disabled=true;retry.textContent='Đang thử…';
  const recovering=isOffline();
  try{
    const started=Date.now();config=await request('config',{},true);
    offset=Math.round(config.serverTime-(started+Date.now())/2);if(!Number.isFinite(offset))offset=0;
    if(config.emergency){enterEmergency(config.emergency);throw new Error(offlineMessage);}
    if(!config.enabled){status='Sao lưu cloud đang chờ cấu hình. Tiến độ vẫn lưu trên máy.';return;}
    // Revalidate the cookie before any work saved offline can be uploaded.
    let verified=null;
    try{verified=await request('session',{},true);}
    catch(e){if(e.status!==401)throw e;}
    if(recovering&&verified){
      // The session can still be read when D1 is out of its write quota.
      await request('visit',{method:'POST',body:'{}'},true);
    }
    if(user?.userId!==verified?.userId)generation++;
    if(verified)ended=false;
    else if(member)ended=true;
    user=verified;setOffline(false);remember(user?.userId||'');
    if(user)await sync();
    else status='';
    if(!isOffline()&&recovering)window.dispatchEvent(new Event('quiz-reconnected'));
  }catch(e){
    if(e.code==='BLOCKED'){signedOut(e.message);setOffline(false);}
    else {setOffline(true);status=offlineMessage;}
  }finally{
    const emergency=emergencyUntil();
    if(emergency){/* The quiz-offline handler has set the next attempt. */}
    else if(isOffline()){
      retryAt=Date.now()+delay;delay=Math.min(delay*2,15*60000);
    }else{delay=60000;retryAt=0;}
    connecting=false;
    // Repeated presses would spend the quota this mode is meant to save.
    retry.disabled=!!emergency;retry.textContent='Thử kết nối';
    if(emergency)setTimeout(()=>{retry.disabled=false;},60000);
    render();
  }
}
export async function init(adapter) {
  app=adapter;
  // Accounts that synced before this mark existed are recognised by the owner of their progress.
  try{member=localStorage.getItem(MEMBER)??(app.edits().owner||'');}catch{}
  window.addEventListener('quiz-progress-changed',changed);
  // Old installations have no edit timestamp. Preserve progress as the initial local version.
  if(!modified && Object.keys(app.snapshot().stats || {}).length)changed();
  lastSnapshot=JSON.stringify(app.snapshot());
  window.addEventListener('quiz-offline',()=>{
    const until=emergencyUntil();
    // Spread the reconnects so every open tab does not return at once.
    if(until){delay=60000;retryAt=until+Math.random()*300000;}
    status=offlineMessage;render();
  });
  // Another address can be opened while the login screen is showing.
  window.addEventListener('hashchange',()=>{
    const text=document.querySelector('#login-notice p');
    if(text)text.textContent=gateNotice()[1];
  });
  window.addEventListener('offline',()=>setOffline(true));
  window.addEventListener('online',()=>{if(!emergencyUntil())void resume();});
  document.getElementById('offline-retry').onclick=connect;
  const whenVisible=()=>{
    if(!document.hidden&&navigator.onLine&&Date.now()>=retryAt)void resume();
  };
  document.addEventListener('visibilitychange',whenVisible);
  setInterval(whenVisible,60000);
  await connect();
}
