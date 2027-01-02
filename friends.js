import {currentUser,apiRequest} from './cloud.js';
import {avatarMarkup} from './avatars.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const post=(path,data)=>apiRequest(path,{method:'POST',body:JSON.stringify(data||{})});
let dialog,content,editProfile,loginAction,version=0,pollTimer,lastBeat=0,beatUser='';
async function heartbeat(){
 const uid=currentUser()?.userId;if(!uid||document.hidden)return;
 if(beatUser===uid&&Date.now()-lastBeat<110000)return;
 beatUser=uid;lastBeat=Date.now();try{await post('friends/presence')}catch{lastBeat=0}
}
export function initFriends({profile,login}){
 editProfile=profile;loginAction=login;
 window.addEventListener('quiz-account-changed',()=>{const uid=currentUser()?.userId||'';if(uid!==beatUser){lastBeat=0;beatUser=uid;dialog?.close()}void heartbeat()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void heartbeat()});
 window.addEventListener('quiz-reconnected',()=>void heartbeat());setInterval(heartbeat,120000);void heartbeat();
}
export async function openFriends(){
 if(!dialog){dialog=document.createElement('dialog');dialog.className='community-dialog friends-dialog';dialog.setAttribute('aria-labelledby','friends-title');dialog.innerHTML='<header><h2 id="friends-title">Bạn bè</h2><button aria-label="Đóng bạn bè">✕</button></header><div id="friends-content"></div>';document.body.append(dialog);content=dialog.querySelector('#friends-content');dialog.querySelector('header button').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{version++;clearTimeout(pollTimer)})}
 const run=++version;clearTimeout(pollTimer);if(!dialog.open)dialog.showModal();
 const user=currentUser();if(!user){content.innerHTML='<p>Đăng nhập để tìm bạn bè và xem ai đang online.</p><button class="p">Đăng nhập bằng Google</button>';content.querySelector('button').onclick=()=>{dialog.close();loginAction()};return}
 content.innerHTML=`<div class="friend-self">${avatarMarkup(user.avatar,52,user.frame)}<div><p>${user.username?`Username của bạn: <b>@${esc(user.username)}</b>`:'Đặt username để bạn bè tìm thấy bạn.'}</p><button id="friends-profile">${user.username?'Sửa hồ sơ':'Đặt username'}</button></div></div><p class="mut">Bạn bè và người xem bảng xếp hạng thấy bạn online nếu bạn hoạt động trong 3 phút gần đây.</p><form id="friend-search"><label>Tìm theo username<input name="username" minlength="3" maxlength="24" pattern="[A-Za-z0-9][A-Za-z0-9_]{2,23}" required placeholder="Ví dụ: trong_hieu" autocomplete="off"></label><button class="p">Tìm bạn</button><p role="status"></p></form><div id="friend-results"></div><div class="level-line"><p id="friends-status" role="status"></p><button id="friends-refresh">Làm mới</button></div><section><h3>Bạn bè</h3><div id="friends-accepted"></div></section><section><h3>Lời mời nhận được</h3><div id="friends-incoming"></div></section><section><h3>Lời mời đã gửi</h3><div id="friends-outgoing"></div></section>`;
 content.querySelector('#friends-profile').onclick=()=>{dialog.close();editProfile()};
 const offsets={accepted:0,incoming:0,outgoing:0};let query='',loading=false;
 const active=()=>run===version&&dialog.open&&currentUser()?.userId===user.userId;
 function cards(rows,host){
  host.innerHTML=rows.length?rows.map(r=>`<article class="friend-card">${avatarMarkup(r.avatar,44,r.frame)}<div><b>${esc(r.name||r.username||'Người học')}</b><p>${r.username?'@'+esc(r.username):'Chưa đặt username'}</p>${r.relation==='accepted'?`<span class="friend-presence ${r.online?'is-online':''}">${r.online?'● Đang online':'○ Offline'}</span>`:''}<div class="row">${(r.relation==='accepted'?[['remove','Hủy kết bạn']]:r.relation==='incoming'?[['accept','Chấp nhận'],['decline','Từ chối']]:r.relation==='outgoing'?[['cancel','Thu hồi lời mời']]:[['request','Kết bạn']]).map(([action,label])=>`<button data-friend-action="${action}" data-contact="${esc(r.contact)}">${label}</button>`).join('')}</div><p role="status"></p></div></article>`).join(''):'<p class="mut">Chưa có tài khoản trong danh sách này.</p>';
  host.querySelectorAll('[data-friend-action]').forEach(b=>b.onclick=async()=>{
   b.disabled=true;try{await post('friends/action',{contact:b.dataset.contact,action:b.dataset.friendAction});if(active())await refresh(true)}catch(e){if(active()){b.closest('.friend-card').querySelector('[role=status]').textContent=e.message;b.disabled=false}}
  });
 }
 async function loadList(kind){const data=await apiRequest('friends?kind='+kind+'&offset='+offsets[kind]);if(!active())return;const host=content.querySelector('#friends-'+kind);cards(data.rows,host);const nav=document.createElement('div');nav.className='row';for(const [label,offset,disabled]of [['Trang trước',Math.max(0,data.offset-30),!data.offset],['Trang sau',data.next,data.next===null]]){const b=document.createElement('button');b.textContent=label;b.disabled=disabled;b.onclick=()=>{offsets[kind]=offset;loadList(kind).catch(e=>{if(active())content.querySelector('#friends-status').textContent=e.message})};nav.append(b)}host.append(nav)}
 async function search(){const data=await apiRequest('friends/search?q='+encodeURIComponent(query));if(active()){cards(data.rows,content.querySelector('#friend-results'));content.querySelector('#friend-search [role=status]').textContent=data.rows.length?`Tìm thấy ${data.rows.length} tài khoản${data.rows.length===20?' (tối đa 20; nhập cụ thể hơn để lọc)':''}.`:'Không tìm thấy username phù hợp.'}}
 async function refresh(withSearch=false){if(!active()||loading)return;clearTimeout(pollTimer);if(document.hidden){pollTimer=setTimeout(()=>refresh(),30000);return}loading=true;try{await Promise.all(['accepted','incoming','outgoing'].map(loadList));if(withSearch&&query)await search();if(active())content.querySelector('#friends-status').textContent='Danh sách tự cập nhật mỗi 30 giây.'}catch(e){if(active())content.querySelector('#friends-status').textContent=e.message}finally{loading=false;if(active())pollTimer=setTimeout(()=>refresh(),30000)}}
 const form=content.querySelector('#friend-search');let searching=false;form.onsubmit=async e=>{e.preventDefault();if(searching)return;searching=true;const b=form.querySelector('button');b.disabled=true;query=form.elements.username.value.trim().toLowerCase();try{await search()}catch(err){if(active())form.querySelector('[role=status]').textContent=err.message}finally{searching=false;b.disabled=false}};
 content.querySelector('#friends-refresh').onclick=()=>refresh(true);await heartbeat();await refresh();
}
