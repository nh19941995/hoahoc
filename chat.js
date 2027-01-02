import {icon} from './study.js';
import {avatarMarkup} from './avatars.js';
import {currentUser} from './cloud.js';
import {apiFetch,isOffline,offlineMessage} from './offline.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const time=t=>new Date(t).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
const day=t=>new Date(t).toLocaleDateString('vi-VN');
const stamp=t=>day(t)===day(Date.now())?time(t):day(t);
const badge=n=>n>99?'99+':String(n);
let root,panel,toggle,count,chooseLearner,viewer,admin,state,timer;

async function request(s,query='',data){
 const headers={'Content-Type':'application/json','X-Chat-Viewer':s.viewer};
 if(s.thread&&!s.closed)headers['X-Chat-Thread']=s.thread;
 const r=await apiFetch('/api/chat'+query,{headers,credentials:'same-origin',cache:'no-store',
   method:data?'POST':'GET',body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(15000)});
 const result=await r.json();
 if(!r.ok)throw Object.assign(new Error(result.error),{status:r.status});
 return result;
}

export function initChat(choose){
 chooseLearner=choose;
 root=document.createElement('aside');root.id='support-chat';root.setAttribute('aria-label','Trò chuyện');
 root.innerHTML=`<button class="chat-ball" aria-controls="chat-panel" aria-expanded="false">${icon('message-circle')}<span hidden></span></button>
   <section hidden id="chat-panel" aria-labelledby="chat-title"></section>`;
 document.body.append(root);
 panel=root.querySelector('section');toggle=root.querySelector('button');count=toggle.querySelector('span');
 draggable(toggle);
 toggle.onclick=()=>openChat(count.hidden&&state?.thread?state.thread:'inbox');
 root.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.stopPropagation();minimize();toggle.focus();}});
 window.addEventListener('quiz-account-changed',resetIdentity);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(timer);else refresh(state);});
 window.addEventListener('quiz-offline',()=>{
   clearTimeout(timer);
   if(state?.status&&!state.closed)state.status.textContent='Trò chuyện cần kết nối mạng.';
 });
 window.addEventListener('quiz-reconnected',()=>refresh(state));
 // Shown once the session lookup finds an account.
 root.hidden=true;
}

function draggable(button){
 let start,dragged=false;
 button.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0)return;
   const rect=button.getBoundingClientRect();
   start={x:e.clientX,y:e.clientY,left:rect.left,top:rect.top};dragged=false;
   button.setPointerCapture(e.pointerId);
 };
 button.onpointermove=e=>{
   if(!start||!button.hasPointerCapture(e.pointerId))return;
   const x=e.clientX-start.x,y=e.clientY-start.y;
   if(!dragged&&Math.hypot(x,y)<6)return;
   dragged=true;
   const left=Math.min(innerWidth-button.offsetWidth-10,Math.max(10,start.left+x));
   const top=Math.min(innerHeight-button.offsetHeight-parseFloat(getComputedStyle(root).bottom),Math.max(10,start.top+y));
   Object.assign(button.style,{position:'fixed',left:left+'px',top:top+'px'});
 };
 button.onlostpointercapture=()=>{start=null;};
 button.addEventListener('click',e=>{
   if(dragged&&e.detail){e.stopImmediatePropagation();dragged=false;}
 },true);
 window.addEventListener('resize',()=>button.removeAttribute('style'));
}

function resetIdentity(){
 const user=currentUser();
 if(!user){
   clearTimeout(timer);
   root.hidden=true;panel.hidden=true;panel.replaceChildren();
   viewer=admin=state=undefined;
   return;
 }
 const next='u:'+user.userId;
 if(next===viewer&&admin===!!user.isAdmin)return;
 root.hidden=false;viewer=next;admin=!!user.isAdmin;
 setCount(0);minimize('');
}
function setCount(n){
 count.hidden=!n;count.textContent=badge(n);
 const label='Hộp thư trò chuyện'+(n?' · '+n+' tin chưa đọc':'');
 toggle.setAttribute('aria-label',label);toggle.title=label;
}
function minimize(thread=state?.thread){
 clearTimeout(timer);
 state={viewer,thread,closed:true};
 panel.hidden=true;panel.replaceChildren();toggle.hidden=false;
 toggle.setAttribute('aria-expanded','false');
 void refresh(state);
}
function schedule(s,delay){
 if(s!==state||document.hidden)return;
 clearTimeout(timer);timer=setTimeout(()=>refresh(s),delay);
}
function failure(s,e){
 if(s!==state||s.closed)return;
 if([401,409].includes(e.status)||e.status===403&&!s.sending){
   s.list.replaceChildren();s.form.hidden=true;s.input.value='';
   panel.querySelector('header b').textContent='Trò chuyện';
   panel.querySelector('header small').textContent='';
   s.last=0;s.ready=false;s.html=null;
 }
 s.status.textContent=isOffline()?offlineMessage:e.status?e.message:'Chưa kết nối được. Đang thử lại…';
}

export function openChat(thread='',offset=0){
 if(!viewer)resetIdentity();
 if(!viewer)return;
 clearTimeout(timer);
 const inbox=thread==='inbox'||(admin&&!thread);
 if(inbox)thread='';
 const contact=admin||thread.startsWith('c:');
 const s=state={viewer,thread,inbox,offset,last:0,first:0,read:0};
 panel.hidden=false;toggle.hidden=true;toggle.setAttribute('aria-expanded','true');
 panel.innerHTML=`<header>
   ${inbox?'':`<button class="chat-back" aria-label="Về hộp thư">${icon('chevron-left')}</button>`}
   <span class="chat-face">${icon(inbox||contact?'messages-square':'shield-check')}</span>
   <div><b id="chat-title">${inbox?'Trò chuyện':contact?'Người học':'Quản trị viên'}</b>
     <small>${inbox?(admin?'Hộp thư quản trị':'Hộp thư của bạn'):contact?'Đang tải…':'Góc ôn tập Cao đẳng Y tế Hà Tĩnh'}</small></div>
   <button class="chat-min" aria-label="Đóng cửa sổ trò chuyện" title="Đóng cửa sổ trò chuyện">${icon('x')}</button></header>
   <div class="chat-stream" tabindex="0" aria-label="${inbox?'Danh sách trò chuyện':'Tin nhắn'}"></div>
   <p class="chat-status" role="status">Đang tải…</p>
   <form hidden><textarea maxlength="2000" rows="1" aria-label="Nội dung tin nhắn" placeholder="Nhập tin nhắn…"></textarea>
     <button aria-label="Gửi tin nhắn" disabled>${icon('send-horizontal')}</button></form>`;
 panel.querySelector('.chat-min').onclick=()=>{minimize();toggle.focus({preventScroll:true});};
 if(!inbox)panel.querySelector('.chat-back').onclick=()=>openChat('inbox',offset);
 s.list=panel.querySelector('.chat-stream');s.status=panel.querySelector('.chat-status');
 s.form=panel.querySelector('form');s.input=s.form.querySelector('textarea');
 if(!inbox){
   s.list.setAttribute('role','log');
   s.list.onscroll=()=>markRead(s);
   s.input.oninput=()=>{
     s.form.querySelector('button').disabled=!s.input.value.trim()||s.sending;
     s.input.style.height='auto';s.input.style.height=s.input.scrollHeight+'px';
   };
   s.input.onkeydown=e=>{
     if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();s.form.requestSubmit();}
   };
   s.form.onsubmit=e=>{e.preventDefault();send(s);};
 }
 panel.querySelector('.chat-min').focus({preventScroll:true});
 void refresh(s);
}

async function refresh(s){
 if(!s||s!==state||document.hidden)return;
 if(isOffline()){if(!s.closed)s.status.textContent='Trò chuyện cần kết nối mạng.';return;}
 if(getComputedStyle(root).display==='none'){schedule(s,5000);return;}
 if(s.loading){s.again=true;return;}
 s.loading=true;
 try{
   const query=s.closed?'?summary':s.inbox?'?inbox=1&offset='+s.offset+'&latest='+(s.latest||0):s.last?'?since='+s.last:'';
   const data=await request(s,query);
   if(s!==state)return;
   if(s.closed)setCount(data.unread);
   else{
     if(!s.sendError)s.status.textContent='';
     if(s.inbox){if(!data.unchanged)showInbox(s,data);}else showThread(s,data);
   }
   s.ready=true;
 }catch(e){failure(s,e);}
 finally{
   s.loading=false;
   schedule(s,s.again?50:s.closed?30000:s.inbox?10000:5000);
   s.again=false;
 }
}

function showInbox(s,{rows,more,latest,supportUnread}){
 s.latest=latest;
 const action=admin?icon('users')+'Chọn người học để nhắn tin':
   icon('shield-check')+'Nhắn tin cho admin'+(supportUnread?' ('+badge(supportUnread)+' chưa đọc)':'');
 const html=`<button class="chat-new">${action}</button>`+rows.map((r,i)=>!r.person?'':`
   <button class="chat-contact" data-index="${i}">
     ${avatarMarkup(r.person.avatar,42,r.person.frame)}
     <span><b>${esc(r.person.name)}</b><small>${esc(r.person.detail)}</small>
     <span>${(admin?r.from_admin:r.mine)?'Bạn: ':''}${esc(r.body)}</span></span>
     <span><small>${stamp(r.created_at)}</small>${r.unread?`<strong>${badge(r.unread)}</strong>`:''}</span>
   </button>`).join('')+(!rows.length?`<p class="chat-empty">Chưa có cuộc trò chuyện nào.${admin?'':'<br>Chọn người học trên bảng xếp hạng để nhắn tin.'}</p>`:'')+
   (s.offset||more?`<footer><button ${s.offset?'':'disabled'}>Trang trước</button><button ${more?'':'disabled'}>Trang sau</button></footer>`:'');
 if(html===s.html)return;
 s.html=html;s.list.innerHTML=html;
 s.list.querySelector('.chat-new').onclick=()=>{if(!admin)return openChat('',s.offset);minimize('');chooseLearner();};
 s.list.querySelectorAll('[data-index]').forEach(b=>b.onclick=()=>openChat(rows[b.dataset.index].thread,s.offset));
 s.list.querySelectorAll('footer button').forEach((b,i)=>b.onclick=()=>openChat('inbox',s.offset+(i?20:-20)));
}

const isMine=m=>m.mine!=null?!!m.mine:!!m.from_admin===admin;
function message(m){
 const mine=isMine(m);
 const el=document.createElement('div');el.className='chat-line'+(mine?' mine':'');
 el.innerHTML=`<p dir="auto">${esc(m.body)}</p><small title="${day(m.created_at)}">${stamp(m.created_at)}${mine&&m.read_at?' · Đã xem':''}</small>`;
 return el;
}
const nearBottom=s=>s.list.scrollHeight-s.list.scrollTop-s.list.clientHeight<45;
function showThread(s,{person,messages,more,direct}){
 if(person){
   panel.querySelector('header b').textContent=person.name;
   panel.querySelector('header small').textContent=person.detail;
   const face=avatarMarkup(person.avatar,38,person.frame);
   if(!s.ready||s.face!==face){
     panel.querySelector('.chat-face').innerHTML=face;
     s.face=face;
   }
 }else if(!s.ready){
   panel.querySelector('header b').textContent='Quản trị viên';
   panel.querySelector('header small').textContent='Góc ôn tập Cao đẳng Y tế Hà Tĩnh';
   panel.querySelector('.chat-face').innerHTML=icon('shield-check');
 }
 s.form.hidden=!!person?.blocked||person?.canMessage===false;
 if(person?.blocked)s.status.textContent='Tài khoản đã bị chặn.';
 else if(person?.canMessage===false){
   s.sendError=false;
   s.status.textContent='Khi trò chuyện với khách, cả hai cần đang online để gửi tin nhắn.';
 }
 else if(person?.away)s.status.textContent='Khách sẽ nhận tin khi dùng lại chế độ khách.';
 const scroll=!s.ready||s.sent||nearBottom(s);
 if(!s.ready){
   const note=viewer==='guest'||person?.guest?'Tin nhắn khách gắn với trình duyệt. Người dùng chung trình duyệt có thể xem lại.':
     direct?'Không gửi mật khẩu hoặc thông tin nhạy cảm.':'Trò chuyện với quản trị viên.';
   s.list.innerHTML=`<p class="chat-note">${note}</p><button hidden class="chat-older">Xem tin trước</button>
     <p class="chat-empty">${icon('messages-square')}${admin||direct?'Gửi lời nhắn đầu tiên':'Bạn cần hỗ trợ gì?'}</p>`;
   s.older=s.list.querySelector('.chat-older');s.older.onclick=()=>older(s);
 }
 if(!s.last)s.older.hidden=!more;
 for(const m of messages){
   if(m.id===s.last){
     if(m.read_at&&!s.receipt)s.list.lastElementChild.replaceWith(message(m));
   }else{
     s.list.querySelector('.chat-empty')?.remove();
     s.list.append(message(m));s.first||=m.id;s.last=m.id;
   }
   s.receipt=m.read_at;
   if(!isMine(m)&&!m.read_at)s.unread=m.id;
 }
 if(scroll)s.list.scrollTop=s.list.scrollHeight;
 s.sent=false;
 if(messages.length>50)s.again=true;
 void markRead(s);
}
async function older(s){
 s.older.disabled=true;
 try{
   const data=await request(s,'?before='+s.first);
   if(s!==state)return;
   const height=s.list.scrollHeight;
   s.older.after(...data.messages.map(message));s.older.hidden=!data.more;
   s.first=data.messages[0]?.id||s.first;
   s.list.scrollTop+=s.list.scrollHeight-height;
 }catch(e){failure(s,e);}
 finally{s.older.disabled=false;}
}
async function markRead(s){
 if(s!==state||s.reading||document.hidden||!panel.offsetHeight||!s.unread||s.read>=s.unread||!nearBottom(s))return;
 const readThrough=s.unread;
 s.reading=true;
 try{await request(s,'',{readThrough});s.read=readThrough;}catch{/* Retry on refresh. */}
 finally{s.reading=false;}
}
async function send(s){
 if(s!==state||s.sending||!s.input.value.trim()||s.form.hidden)return;
 s.sending=true;s.input.readOnly=true;s.input.oninput();
 try{
   await request(s,'',{body:s.input.value});
   if(s!==state)return;
   s.sent=true;s.sendError=false;s.input.value='';s.status.textContent='';
   void refresh(s);
 }catch(e){s.sendError=true;failure(s,e);}
 finally{
   s.sending=false;s.input.readOnly=false;s.input.oninput();
   if(s===state)s.input.focus({preventScroll:true});
 }
}
