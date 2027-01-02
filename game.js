import {questionMap} from './question-map.js';
import {isOffline} from './offline.js';
import { validSelection, selected, hasChoice, toggleChoice, answerLabel } from './answers.js';
import {currentUser,apiRequest,updateProfile} from './cloud.js';
import {avatars,avatarMarkup} from './avatars.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const post=(path,data)=>apiRequest('game/'+path,{method:'POST',body:JSON.stringify(data)});
const day=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,10);
let dialog,content,loginAction,token=0,pollTimer,clockTimer,accountId='',wallet=null,activeRoom=null,choices=null,signature='',clockOffset=0;
export function coinLabel(){return wallet?`${wallet.coins} coin · Avatar`:'Coin & Avatar';}
function notify(message){const el=document.createElement('div');el.className='toast';el.setAttribute('role','status');el.textContent=message;document.body.append(el);setTimeout(()=>el.remove(),5000);}
function stop(){clearTimeout(pollTimer);clearInterval(clockTimer);token++;activeRoom=null;choices=null;signature='';}
function show(title){
 if(!dialog){dialog=document.createElement('dialog');dialog.className='community-dialog game-dialog';dialog.innerHTML='<header><h2 id="game-title"></h2><button aria-label="Đóng PvP và coin">✕</button></header><div id="game-content"></div>';dialog.setAttribute('aria-labelledby','game-title');document.body.append(dialog);content=dialog.querySelector('#game-content');dialog.querySelector('header button').onclick=()=>dialog.close();dialog.addEventListener('close',stop);}
 stop();dialog.querySelector('h2').textContent=title;content.innerHTML='<p role="status">Đang tải…</p>';if(!dialog.open)dialog.showModal();return token;
}
function signed(){if(currentUser())return true;content.innerHTML='<p>Đăng nhập để chơi PvP, nhận coin mỗi ngày và sưu tập avatar.</p><button class="p">Đăng nhập bằng Google</button>';content.querySelector('button').onclick=()=>{dialog.close();loginAction();};return false;}
const error=e=>{content.innerHTML=`<p role="alert">${esc(e.message)}</p><button id="game-retry">Thử lại</button>`;content.querySelector('button').onclick=()=>openGame('pvp');};
async function refreshWallet(){
 const {userId:uid,avatar,frame}=currentUser()||{};if(!uid)return null;
 const w=await apiRequest('game/wallet');if(currentUser()?.userId!==uid)return null;
 const account=currentUser();
 const nextAvatar=account.avatar===avatar?w.avatar||avatar:account.avatar;
 const nextFrame=account.frame===frame?w.frame||frame:account.frame;
 if(nextAvatar!==account.avatar||nextFrame!==account.frame)updateProfile({...account,avatar:nextAvatar,frame:nextFrame});
 wallet=w;document.querySelectorAll('[data-panel="wallet"] span').forEach(b=>b.textContent=coinLabel());return w;
}
export function initGame({login}){
 loginAction=login;
 window.addEventListener('quiz-account-changed',()=>{
   const uid=currentUser()?.userId||'';if(uid===accountId)return;
   accountId=uid;wallet=null;if(dialog?.open)dialog.close();stop();
   if(uid)refreshWallet().then(()=>retryStudy(false)).catch(()=>{});
 });
 window.addEventListener('quiz-reconnected',()=>retryStudy(false));
}
function pendingKey(){return 'quiz-study-pending:'+currentUser()?.userId;}
export async function recordStudy(session){
 if(!currentUser())return;
 const answers=session.ids.filter(id=>validSelection(session.ans[id])).map(id=>({id,answer:session.ans[id]}));
 if(!answers.length){notify('Chọn đáp án và hoàn thành một bài để nhận coin streak.');return;}
 const input={day:day(),answers};
 try{localStorage.setItem(pendingKey(),JSON.stringify(input));}catch{}
 if(!isOffline())await retryStudy(true);
}
async function retryStudy(showError){
 if(!currentUser())return;
 const key=pendingKey();let input;try{input=JSON.parse(localStorage.getItem(key));}catch{return;}
 if(!input)return;
 if(input.day!==day()){localStorage.removeItem(key);return;}
 try{const r=await post('study',input);localStorage.removeItem(key);await refreshWallet();if(r.added)notify(`🔥 Streak ${r.streak} ngày · +${r.added} coin!`);}
 catch(e){if(showError)notify('Chưa nhận được coin: '+e.message);}
}
export async function openGame(mode='pvp'){
 const run=show(mode==='wallet'?'Coin, streak & avatar':'Đấu trí 1v1');if(!signed())return;
 try{
  const w=await refreshWallet();if(run!==token||!w)return;
  if(mode==='wallet'){renderShop(w);return;}
  const [d,lobby]=await Promise.all([apiRequest('game/subjects'),apiRequest('game/lobby')]);if(run!==token)return;
  content.innerHTML=`<div class="game-banner"><div>${avatarMarkup(currentUser().avatar,64,currentUser().frame)}<b>${esc(currentUser().displayName||'Người học')}</b></div><strong>${w.coins} coin</strong></div><p>10 câu · 5 phút · Thưởng thắng 20% tiền cược</p><p class="mut">Thắng nhận lại tiền cược kèm thưởng, thua mất tiền cược. Hòa hoặc cả hai không nộp được hoàn coin.</p>${w.active?`<div class="card"><p>Bạn đã có phòng. Xóa phòng chờ hoặc hoàn thành trận trước khi tạo phòng mới.</p><button class="p" id="resume-duel">Tiếp tục phòng ${esc(w.active)}</button>${w.recent.some(r=>r.code===w.active&&r.status==='waiting')?'<button id="delete-waiting-room">Xóa phòng chờ · hoàn coin</button>':''}<p id="delete-room-status" role="status"></p></div>`:''}<section class="card"><div class="level-line"><h3>Sảnh chờ PvP</h3><button id="refresh-lobby">Làm mới</button></div><p id="lobby-status" role="status"></p><div id="lobby-rooms"></div><div class="row"><button id="lobby-prev">Trang trước</button><button id="lobby-next">Trang sau</button></div></section><section class="card" id="join-panel" hidden><h3>Vào phòng đã chọn</h3><p id="join-description"></p><form id="join-duel"><input name="code" type="hidden"><label>Mật khẩu phòng<input name="password" type="password" autocomplete="off" placeholder="Nhập mật khẩu chủ phòng cung cấp"></label><button id="join-cost">Vào đấu</button><p role="status"></p></form></section><section class="card"><h3>Tạo phòng mới</h3><form id="create-duel"><label>Môn học<select name="subject" required>${d.subjects.map(s=>`<option value="${esc(s.subject)}">${esc(s.subject)}</option>`).join('')}</select></label><label>Mật khẩu phòng<input name="password" type="password" autocomplete="new-password" placeholder="Tùy ý, có thể để trống"></label><label>Cược mỗi người (coin)<input name="stake" type="number" required min="5" max="100000" step="5" value="5"></label><p class="mut">Chọn bội số của 5 coin để phần thưởng 20% là số nguyên. Tối đa 100.000 coin.</p><p id="wager-preview"></p><button class="p" ${w.coins<5||w.active?'disabled':''}>Tạo phòng và vào chờ</button><p role="status"></p></form><p class="mut">Phòng chờ 10 phút và được hiển thị cho người đã đăng nhập. Hủy hoặc hết thời gian chờ sẽ được hoàn coin.</p></section><h3>Trận gần đây</h3><div id="duel-history">${w.recent.map(r=>`<button data-room="${esc(r.code)}">${esc(r.code)} · ${esc(r.subject)} · ${{waiting:'Chờ bạn',active:'Đang đấu',finished:'Đã kết thúc',cancelled:'Đã hủy'}[r.status]}</button>`).join('')||'<p>Chưa có trận đấu.</p>'}</div>`;
  content.querySelector('#resume-duel')?.addEventListener('click',()=>openRoom(w.active));
  content.querySelector('#delete-waiting-room')?.addEventListener('click',async e=>{e.target.disabled=true;try{await post('cancel',{code:w.active});if(run===token)await openGame();}catch(err){if(run===token){content.querySelector('#delete-room-status').textContent=err.message;e.target.disabled=false;}}});
  content.querySelectorAll('[data-room]').forEach(b=>b.onclick=()=>openRoom(b.dataset.room));
  bindRoomForm('create-duel','create',form=>({subject:form.elements.subject.value,password:form.elements.password.value,stake:Number(form.elements.stake.value)}));
  bindRoomForm('join-duel','join',form=>({code:form.elements.code.value,password:form.elements.password.value}));
  const createForm=content.querySelector('#create-duel');
  const previewWager=()=>{const stake=Number(createForm.elements.stake.value),valid=Number.isSafeInteger(stake)&&stake>=5&&stake<=100000&&stake%5===0;content.querySelector('#wager-preview').textContent=valid?`Giữ ${stake} coin khi tạo phòng. Thắng nhận lại ${stake} + ${stake/5} coin thưởng; thua mất ${stake} coin.`:'Nhập bội số của 5 coin.';createForm.querySelector('button').disabled=createForm.dataset.submitting==='true'||!!w.active||!valid||stake>w.coins;};
  createForm.elements.stake.oninput=previewWager;previewWager();
  let offset=0,next=null;
  function renderLobby(data){
   offset=data.offset;next=data.next;
   const list=content.querySelector('#lobby-rooms');
   list.innerHTML=data.rooms.map(r=>`<article class="lobby-room">${avatarMarkup(r.avatar,48,r.frame)}<div><b>${esc(r.hostName)}</b><p>${esc(r.subject)} · Phòng ${esc(r.code)}</p><p>Cược ${r.stake} coin/người · Giữ ${r.entryCost} coin khi vào</p><p>Thắng nhận ${r.winPayout} coin · 🔒 Có mật khẩu</p></div><button class="p" data-select-room="${esc(r.code)}" ${!r.mine&&(w.active||w.coins<r.entryCost)?'disabled':''}>${r.mine?'Về phòng của bạn':w.coins<r.entryCost?'Chưa đủ coin':'Chọn phòng'}</button></article>`).join('')||'<p>Chưa có phòng đang chờ. Hãy tạo phòng mới để mời bạn bè.</p>';
   list.querySelectorAll('[data-select-room]').forEach(b=>b.onclick=()=>{
    const r=data.rooms.find(x=>x.code===b.dataset.selectRoom);if(r.mine){openRoom(r.code);return;}
    content.querySelector('#join-panel').hidden=false;
    content.querySelector('#join-description').textContent=`${r.hostName} · ${r.subject} · Cược ${r.stake} coin. Vào phòng giữ ${r.entryCost} coin; thắng nhận ${r.winPayout} coin.`;
    const form=content.querySelector('#join-duel');form.reset();form.elements.code.value=r.code;form.querySelector('[role=status]').textContent='';form.querySelector('button').disabled=false;form.querySelector('button').textContent=`Nhập mật khẩu và vào đấu · ${r.entryCost} coin`;form.elements.password.focus();
   });
   content.querySelector('#lobby-prev').disabled=offset===0;content.querySelector('#lobby-next').disabled=next===null;
   content.querySelector('#lobby-status').textContent='Tự cập nhật mỗi 10 giây.';
  }
  let loading=false;
  async function loadLobby(newOffset=offset){
   if(loading||run!==token||!dialog.open)return;loading=true;clearTimeout(pollTimer);
   try{const data=await apiRequest('game/lobby?offset='+newOffset);if(run===token)renderLobby(data);}catch(e){if(run===token)content.querySelector('#lobby-status').textContent=e.message;}
   finally{loading=false;if(run===token&&dialog.open)pollTimer=setTimeout(()=>loadLobby(),document.hidden?30000:10000);}
  }
  content.querySelector('#refresh-lobby').onclick=()=>loadLobby();
  content.querySelector('#lobby-prev').onclick=()=>loadLobby(Math.max(0,offset-30));
  content.querySelector('#lobby-next').onclick=()=>loadLobby(next??offset);
  renderLobby(lobby);pollTimer=setTimeout(()=>loadLobby(),10000);

 }catch(e){if(run===token)error(e);}
}
function bindRoomForm(id,path,data){const form=content.querySelector('#'+id);form.onsubmit=async e=>{e.preventDefault();if(form.dataset.submitting==='true')return;form.dataset.submitting='true';const b=form.querySelector('button'),run=token;b.disabled=true;try{const r=await post(path,data(form));if(run===token)openRoom(r.code,r);}catch(e){form.querySelector('[role=status]').textContent=e.message;form.dataset.submitting='false';b.disabled=false;}};}
function renderShop(w){
 const days=Array.from({length:7},(_,i)=>`<span class="${i<(w.streak%7|| (w.streak?7:0))?'earned':''}">${i+1}</span>`).join('');
 content.innerHTML=`<div class="game-banner"><strong>${w.coins} coin</strong><b>🔥 ${w.streak} ngày liên tiếp</b></div><div class="card"><h3>Học mỗi ngày, nhận coin</h3><div class="streak-days">${days}</div><p>Hoàn thành ít nhất một bài luyện tập có chọn đáp án: +2 coin/ngày. Mỗi 7 ngày liên tiếp thưởng thêm 5 coin. Ngày tính theo giờ Việt Nam.</p><p><b>${w.claimedToday?'Đã nhận thưởng hôm nay ✓':'Hôm nay chưa nhận thưởng'}</b></p><button id="retry-study">Kiểm tra thưởng bài vừa làm</button><p class="mut">Coin chỉ dùng trong web, không mua bằng tiền và không quy đổi thành tiền.</p></div><h3>Bộ sưu tập avatar</h3><p>Mua một lần, sử dụng trên hồ sơ, bảng xếp hạng và phòng PvP.</p><div class="avatar-shop">${avatars.map(a=>{const owned=a.id==='default'||w.owned.includes(a.id),equipped=w.avatar===a.id,price=w.shop.find(x=>x.id===a.id)?.price||a.price;return `<article class="avatar-card tier-${a.id}">${avatarMarkup(a.id,148,equipped?w.frame:'none')}<h3>${a.name}</h3><p>${a.detail}</p><b>${a.price?price.toLocaleString('vi-VN')+' coin':'Miễn phí'}</b><button data-avatar="${a.id}" data-owned="${owned}" ${equipped||(!owned&&w.coins<price)?'disabled':''}>${equipped?'Đang dùng':owned?'Sử dụng':'Mua avatar'}</button><p role="status"></p></article>`;}).join('')}</div><h3>Lịch sử coin</h3><div class="tw"><table><tr><th>Nội dung</th><th>Coin</th><th>Thời gian</th></tr>${w.history.map(r=>`<tr><td>${{welcome:'Quà khởi đầu',study:'Thưởng streak',entry:'Coin vào PvP',win:'Nhận coin thắng PvP',refund:'Hoàn coin PvP',avatar:'Mua avatar'}[r.reason]||'Thay đổi'}</td><td>${r.delta>0?'+':''}${r.delta}</td><td>${new Date(r.created_at).toLocaleString('vi-VN')}</td></tr>`).join('')}</table></div>`;
 if(w.avatar!=='default'&&!w.owned.includes(w.avatar)){
   content.querySelector('.avatar-shop').insertAdjacentHTML('beforebegin','<p class="mut">Avatar hiện tại do quản trị viên đặt. Nếu đổi sang mẫu khác, bạn cần sở hữu mẫu này để tự chọn lại.</p>');
 }
 content.querySelector('#retry-study').onclick=async()=>{await retryStudy(true);openGame('wallet');};
 content.querySelectorAll('[data-avatar]').forEach(b=>b.onclick=async()=>{
  const avatar=b.dataset.avatar,owned=b.dataset.owned==='true',run=token;b.disabled=true;
  try{await post(owned?'avatar/equip':'avatar/buy',{avatar});if(owned)updateProfile({...currentUser(),avatar});if(run===token)await openGame('wallet');}
  catch(e){b.parentElement.querySelector('[role=status]').textContent=e.message;b.disabled=false;}
 });
}
async function openRoom(code,initial){
 const run=show('Phòng '+code);if(!signed())return;activeRoom=code;
 async function poll(){
  if(run!==token||!dialog.open)return;
  try{const r=await apiRequest('game/room?code='+encodeURIComponent(code));if(run!==token)return;paintRoom(r);if(['waiting','active'].includes(r.status))pollTimer=setTimeout(poll,document.hidden?15000:r.submitted?1000:5000);else await refreshWallet();}
  catch(e){if(run!==token)return;const status=content.querySelector('#duel-network');if(status)status.textContent='Mất kết nối, đang thử lại. '+e.message;else error(e);pollTimer=setTimeout(poll,10000);}
 }
 if(initial)paintRoom(initial);await poll();
}
function paintRoom(r){
 clockOffset=r.serverTime-Date.now();
 const sig=JSON.stringify([r.code,r.status,r.submitted,r.opponentSubmitted,r.hostScore,r.guestScore,r.result,r.outcome]);
 if(sig===signature)return;signature=sig;clearInterval(clockTimer);
 const finished=['finished','cancelled'].includes(r.status),answers=r.ownAnswers||(choices?.length===r.questions.length?choices:(choices=r.questions.map(()=>-1)));
 content.innerHTML=`<div class="duel-players"><div>${avatarMarkup(r.host.avatar,70,r.host.frame)}<b>${esc(r.host.name)}${r.isHost?' (bạn)':''}</b></div><strong>VS</strong><div>${r.guest?avatarMarkup(r.guest.avatar,70,r.guest.frame):'<span class="waiting-avatar">?</span>'}<b>${r.guest?esc(r.guest.name)+(!r.isHost?' (bạn)':''):'Chờ bạn bè'}</b></div></div><p><b>${esc(r.subject)}</b> · Mã phòng <strong class="room-code">${esc(r.code)}</strong></p><p id="duel-network" role="status"></p>`;
 if(r.status==='waiting'){
  content.insertAdjacentHTML('beforeend',`<p>${r.rulesVersion===2?'Phòng của bạn đã xuất hiện trong sảnh. Gửi mật khẩu cho người bạn muốn đấu.':'Phòng cũ: gửi mã này cho bạn bè.'}</p><p>Cần ${r.entryCost} coin/người để vào. Thắng nhận ${r.winPayout} coin.</p><p id="duel-clock"></p><button id="copy-room">Sao chép mã</button><button id="cancel-room">Xóa phòng · hoàn ${r.entryCost} coin</button><button id="waiting-lobby">Về sảnh chờ</button>`);
  content.querySelector('#waiting-lobby').onclick=()=>openGame('pvp');
  content.querySelector('#copy-room').onclick=async()=>{try{await navigator.clipboard.writeText(r.code);content.querySelector('#duel-network').textContent='Đã sao chép mã phòng.';}catch{content.querySelector('#duel-network').textContent='Mã phòng: '+r.code;}};
  content.querySelector('#cancel-room').onclick=async e=>{e.target.disabled=true;try{const next=await post('cancel',{code:r.code});paintRoom(next);await refreshWallet();}catch(err){content.querySelector('#duel-network').textContent=err.message;e.target.disabled=false;}};
 }else if(r.status==='cancelled')content.insertAdjacentHTML('beforeend',`<h3>Phòng đã hủy hoặc hết hạn chờ</h3><p>Đã hoàn ${r.entryCost} coin.</p>`);
 else if(finished){
  const title={win:r.rulesVersion===2?`🏆 Bạn thắng! Hoàn ${r.stake} + thưởng ${r.winPayout-r.stake} coin`:`🏆 Bạn thắng! +${r.winPayout} coin`,loss:`Bạn đã thua · mất ${r.entryCost} coin`,draw:`Hòa! Hoàn ${r.entryCost} coin`,void:`Cả hai không nộp · hoàn ${r.entryCost} coin`}[r.outcome]||'Trận đã kết thúc';
  content.insertAdjacentHTML('beforeend',`<div class="duel-result"><h3>${title}</h3><strong>${r.hostScore??'Không nộp'} — ${r.guestScore??'Không nộp'}</strong><p>Thang điểm: số câu đúng trên 10 câu.</p></div>`);
 }else content.insertAdjacentHTML('beforeend',`<p id="duel-clock" class="duel-clock"></p><p>${r.submitted?'Bạn đã nộp bài. Đang chờ kết quả.':r.opponentSubmitted?'Đối thủ đã nộp bài. Bạn vẫn còn thời gian trả lời.':'Cùng đề, cùng thời hạn. Nộp bài khi sẵn sàng.'}</p>`);
 if(r.questions.length){
  content.insertAdjacentHTML('beforeend',`<div class="duel-questions">${r.questions.map((q,i)=>`<section class="card"><h3>Câu ${i+1}/10</h3><p>${esc(q.question)}</p>${q.multiple||selected(q.answer).length>1?'<p class="multi-answer-note">Chọn tất cả đáp án đúng; chọn thiếu hoặc thừa sẽ tính sai.</p>':''}<div>${q.options.map((o,j)=>`<button class="opt ${finished&&hasChoice(q.answer,j)?'ok':hasChoice(answers[i],j)?(finished?'bad':'sel'):''}" data-duel-q="${i}" data-answer="${j}" aria-pressed="${hasChoice(answers[i],j)}" ${r.submitted||finished?'disabled':''}><i>${'ABCDEF'[j]}.</i><span>${esc(o)}</span></button>`).join('')}</div>${finished?`<p>Đáp án: ${answerLabel(q.answer)} · Bạn chọn: ${answerLabel(answers[i])}</p>`:''}</section>`).join('')}</div>${!finished&&!r.submitted?'<button class="p" id="submit-duel">Nộp bài PvP</button>':''}`);
  const mapHost=document.createElement('div');
  mapHost.className='duel-map';
  if(!finished&&!r.submitted)content.querySelector('.duel-questions').after(mapHost);
  const updateMap=mapHost.isConnected?questionMap(mapHost,content.querySelectorAll('.duel-questions>section'),i=>answers[i],i=>r.questions[i].multiple):null;
  content.querySelectorAll('[data-duel-q]').forEach(b=>b.onclick=()=>{const i=+b.dataset.duelQ;answers[i]=toggleChoice(answers[i],+b.dataset.answer,r.questions[i].multiple);updateMap?.();content.querySelectorAll(`[data-duel-q="${i}"]`).forEach(x=>{const on=hasChoice(answers[i],+x.dataset.answer);x.classList.toggle('sel',on);x.setAttribute('aria-pressed',on)});});
  content.querySelector('#submit-duel')?.addEventListener('click',async e=>{e.target.disabled=true;const run=token;try{const next=await post('submit',{code:r.code,answers});if(run===token)await openRoom(r.code,next);}catch(err){if(run===token){content.querySelector('#duel-network').textContent=err.message;e.target.disabled=false;}}});
 }
 if(finished){content.insertAdjacentHTML('beforeend','<button class="p" id="duel-home">Về sảnh PvP</button>');content.querySelector('#duel-home').onclick=()=>openGame('pvp');}
 const tick=()=>{const el=content.querySelector('#duel-clock');if(!el)return;const sec=Math.max(0,Math.ceil(((r.status==='waiting'?r.expiresAt:r.deadline)-(Date.now()+clockOffset))/1000));el.textContent=(r.status==='waiting'?'Thời gian chờ: ':'Còn lại: ')+Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');if(!sec){const b=content.querySelector('#submit-duel');if(b)b.disabled=true;el.textContent+=' · Đang chốt kết quả';}};
 tick();if(!finished)clockTimer=setInterval(tick,1000);
}
