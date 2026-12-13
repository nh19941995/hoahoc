import {syncGuestRanking,registerVisit} from './devices.js';
import {initFriends,openFriends} from './friends.js';
import {initGame,openGame,coinLabel} from './game.js';
import {avatarMarkup} from './avatars.js';
import {currentUser,apiRequest,updateProfile} from './cloud.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=t=>t?new Date(t).toLocaleString('vi-VN'):'Chưa có';
let loginAction,dialog,content,questionLookup,view=0,prompted='';
const post=(path,data,method='POST')=>apiRequest(path,{method,body:JSON.stringify(data)});
function show(title){
 if(!dialog){
   dialog=document.createElement('dialog');dialog.className='community-dialog';
   dialog.innerHTML='<header><h2 id="community-title"></h2><button type="button" aria-label="Đóng">✕</button></header><div id="community-content"></div>';
   dialog.setAttribute('aria-labelledby','community-title');document.body.append(dialog);
   dialog.querySelector('header button').onclick=()=>dialog.close();
   content=dialog.querySelector('#community-content');
 }
 view++;dialog.querySelector('h2').textContent=title;content.innerHTML='<p role="status">Đang tải…</p>';
 if(!dialog.open)dialog.showModal();return view;
}
function error(e){content.innerHTML=`<p role="alert">${esc(e.message)}</p>`;}
function requireLogin(){
 if(currentUser())return true;
 content.innerHTML='<div class="locked-ranking"><h3>Đăng nhập để xem bảng xếp hạng</h3><p>Đặt tên của bạn, xem thành tích của mọi người và đồng bộ tiến độ trên mọi thiết bị.</p><button class="p" id="community-login">Đăng nhập bằng Google</button><p class="mut">Bạn vẫn có thể làm bài và lưu tiến độ trên máy khi chưa đăng nhập.</p></div>';
 content.querySelector('button').onclick=()=>{dialog.close();loginAction();};return false;
}
function pager(offset,count,limit,load){
 const row=document.createElement('div');row.className='row';
 for(const [label,next,disabled] of [['Trang trước',Math.max(0,offset-limit),offset===0],['Trang sau',offset+limit,count<limit]]){
   const b=document.createElement('button');b.textContent=label;b.disabled=disabled;b.onclick=()=>load(next);row.append(b);
 }content.append(row);
}
export function mountCommunity(){
 document.querySelectorAll('[data-community-menu]').forEach(el=>{
   const u=currentUser();el.innerHTML=`<button data-panel="ranking">🏆 Bảng xếp hạng${u?'':' · Xem thứ hạng'}</button><button data-panel="messages">Nhắn tin cho admin</button>${u?`<button data-panel="pvp">⚔ PvP 1v1</button><button data-panel="wallet">${coinLabel()}</button><button data-panel="friends">👥 Bạn bè</button><button data-panel="profile">Hồ sơ</button>`:''}${u?.isAdmin?'<button data-panel="admin">Quản trị</button>':''}`;
   el.querySelectorAll('button').forEach(b=>b.onclick=()=>({friends:openFriends,ranking:ranking,messages:messages,profile:profile,admin:adminUsers,pvp:()=>openGame('pvp'),wallet:()=>openGame('wallet')})[b.dataset.panel]());
 });
}
export function initCommunity({login,lookup}){
 loginAction=login;questionLookup=lookup;initGame({login});initFriends({profile,login});
 window.addEventListener('quiz-account-changed',()=>{
   mountCommunity();const u=currentUser();
   if(u&&!u.displayName&&prompted!==u.userId){prompted=u.userId;queueMicrotask(profile);}
   if(!u){prompted='';if(dialog?.open){show('Đăng nhập');requireLogin();}}
 });
 mountCommunity();
}
async function profile(){
 show('Hồ sơ của bạn');if(!requireLogin())return;
 content.innerHTML=`${avatarMarkup(currentUser().avatar,80)}<p>Tên này xuất hiện trên bảng xếp hạng. Email không hiển thị cho người học khác.</p><form><label>Tên hiển thị<input name="displayName" required minlength="2" maxlength="40" autocomplete="nickname" value="${esc(currentUser().displayName)}"></label><label>Username để bạn bè tìm<input name="username" minlength="3" maxlength="24" pattern="[A-Za-z0-9][A-Za-z0-9_]{2,23}" autocomplete="username" placeholder="Ví dụ: trong_hieu" value="${esc(currentUser().username||'')}"></label><p class="mut">Username là duy nhất, gồm 3–24 chữ không dấu, số hoặc dấu gạch dưới. Không phân biệt chữ hoa/thường.</p><p class="mut">Đăng nhập giúp xem xếp hạng của mọi người và đồng bộ tiến độ trên mọi thiết bị.</p><button class="p">Lưu tên</button><p role="status"></p></form>`;
 const form=content.querySelector('form');form.onsubmit=async e=>{
   e.preventDefault();const b=form.querySelector('button');b.disabled=true;
   try{const u=await post('profile',{displayName:form.elements.displayName.value,...(form.elements.username.value.trim()?{username:form.elements.username.value}:{})},'PUT');updateProfile(u);dialog.close();}
   catch(err){form.querySelector('[role=status]').textContent=err.message;}finally{b.disabled=false;}
 };
}
async function ranking(offset=0,subject=''){
 const run=show('Bảng xếp hạng');
 try{
   await registerVisit(true);await syncGuestRanking();
   const d=await apiRequest('leaderboard?offset='+offset+'&subject='+encodeURIComponent(subject));if(run!==view)return;
   content.innerHTML=`<div class="ranking-tabs" role="tablist" aria-label="Môn xếp hạng">${['',...d.subjects].map(s=>`<button role="tab" aria-selected="${s===subject}" class="${s===subject?'p':''}" data-rank-subject="${esc(s)}">${esc(s||'Tổng hợp')}</button>`).join('')}</div><p>${subject?'Xếp theo số câu khác nhau trả lời đúng trong môn. Nếu bằng điểm, xét tổng câu đúng của các môn khác.':'Xếp theo tổng số câu khác nhau trả lời đúng ở tất cả các môn.'} Nếu các tiêu chí đều bằng nhau thì đồng hạng.</p><p class="mut">Điểm từ tiến độ học, mỗi câu chỉ cộng một lần; đây không phải bảng điểm thi được giám sát.</p>${!d.namesVisible?'<section class="ranking-invite"><h3>Muốn biết ai đang đứng trên bạn?</h3><p>Đăng nhập miễn phí để xem tên mọi người, đặt tên riêng cho bạn và đồng bộ tiến độ trên mọi thiết bị.</p><button class="p" id="ranking-login">Đăng nhập để xem tên và đặt tên của bạn</button><p class="mut">Bạn vẫn được xếp hạng khi học không đăng nhập.</p></section>':''}${d.mine?`<p class="rank-mine"><b>${esc(d.mine.name)} · Hạng ${d.mine.rank} · ${d.mine.correct} câu đúng${subject?' · '+d.mine.otherCorrect+' câu đúng môn khác':''}</b></p>`:'<p>Hoàn thành bài học để cập nhật điểm. Đăng nhập để đặt tên của bạn.</p>'}<div class="tw"><table><thead><tr><th>Hạng</th><th>${d.namesVisible?'Tên':'Tên tạm'}</th><th>Câu đúng</th>${subject?'<th>Môn khác</th>':''}<th>Đã làm</th></tr></thead><tbody>${d.rows.map(r=>`<tr class="${r.me?'rank-mine':''}"><td>${r.rank}</td><td>${avatarMarkup(r.avatar,36)} ${esc(r.name)}${r.me?' (bạn)':''}</td><td>${r.correct}</td>${subject?`<td>${r.otherCorrect}</td>`:''}<td>${r.answered}</td></tr>`).join('')}</tbody></table></div>${d.rows.length?'':'<p>Chưa có người học trong bảng xếp hạng.</p>'}`;
   content.querySelectorAll('[data-rank-subject]').forEach(b=>b.onclick=()=>ranking(0,b.dataset.rankSubject));
   content.querySelector('#ranking-login')?.addEventListener('click',()=>{dialog.close();loginAction();});
   pager(offset,d.rows.length,30,n=>ranking(n,subject));
 }catch(e){if(run===view)error(e);}
}
function feedbackForm(kind,questionId){
 const form=document.createElement('form');form.innerHTML=`<label>${kind==='report'?'Nội dung sai và đáp án bạn đề xuất':'Tin nhắn gửi admin'}<textarea name="body" required minlength="3" maxlength="2000" rows="4" placeholder="Nhập nội dung…"></textarea></label><button class="p">${kind==='report'?'Gửi báo cáo':'Gửi tin nhắn'}</button><p role="status"></p>`;
 form.onsubmit=async e=>{e.preventDefault();const b=form.querySelector('button');b.disabled=true;
   try{await post(kind==='report'?'reports':'messages',{body:form.elements.body.value,questionId});form.reset();form.querySelector('[role=status]').textContent='Đã gửi. Bạn có thể xem phản hồi trong Nhắn tin cho admin.';}
   catch(err){form.querySelector('[role=status]').textContent=err.message;}finally{b.disabled=false;}
 };return form;
}
export function reportQuestion(q){
 show('Báo cáo đáp án sai');if(!requireLogin())return;
 content.innerHTML=`<p><b>${esc(q.sub.title)} · Câu ${q.no}</b></p><p>${esc(q.t)}</p><p class="mut">Báo cáo sẽ được admin xem xét; đáp án chưa tự thay đổi.</p>`;content.append(feedbackForm('report',q.id));
}
async function messages(offset=0){
 const run=show('Nhắn tin cho admin');if(!requireLogin())return;
 try{
   const d=await apiRequest('messages?offset='+offset);if(run!==view)return;
   content.innerHTML='<p>Tin nhắn và báo cáo chỉ bạn và admin xem được. Bạn có thể quay lại đây để xem phản hồi.</p>';
   content.append(feedbackForm('message'));
   const list=document.createElement('section');list.innerHTML='<h3>Lịch sử trao đổi</h3>'+d.rows.map(r=>`<article class="card"><b>${r.kind==='reply'?'Admin phản hồi #'+r.parent_id:r.kind==='report'?'Báo cáo #'+r.id:'Bạn · Tin nhắn #'+r.id}</b><small>${date(r.created_at)}${r.kind==='reply'?'':r.status==='resolved'?' · Đã xử lý':' · Đang mở'}</small>${r.question_id?`<p class="mut">${esc(r.question_id)}</p>`:''}<p class="message-body">${esc(r.body)}</p></article>`).join('')+(d.rows.length?'':'<p>Chưa có tin nhắn.</p>');content.append(list);pager(offset,d.rows.length,50,messages);
 }catch(e){if(run===view)error(e);}
}
function adminNav(){
 const nav=document.createElement('nav');nav.className='row';nav.innerHTML='<button>Tài khoản và tiến độ</button><button>Hộp thư / Báo cáo</button><button>Thiết bị truy cập</button>';
 nav.children[0].onclick=()=>adminUsers();nav.children[1].onclick=()=>adminInbox();nav.children[2].onclick=()=>adminDevices();content.prepend(nav);
}
function requireAdmin(){if(!requireLogin())return false;if(!currentUser().isAdmin){content.textContent='Chỉ admin được truy cập.';return false;}return true;}
async function adminUsers(offset=0){
 const run=show('Quản trị · Tài khoản');if(!requireAdmin())return;
 try{
   const d=await apiRequest('admin/users?offset='+offset);if(run!==view)return;
   content.innerHTML='<p>Chặn sẽ thu hồi phiên đăng nhập, ẩn khỏi xếp hạng và ngừng quyền đồng bộ/gửi tin nhắn. Chế độ học không đăng nhập vẫn dùng được.</p>';
   d.rows.forEach(r=>{
     const card=document.createElement('article');card.className='card';card.innerHTML=`<b>${esc(r.display_name||'Chưa đặt tên')}</b><p>${esc(r.email)}</p><p>${r.correct} câu đúng / ${r.answered} câu đã làm · ${r.blocked?'Đã chặn':'Hoạt động'}</p><div class="row"><button>Xem tiến độ</button><button ${r.user_id===currentUser().userId?'disabled':''}>${r.blocked?'Bỏ chặn':'Chặn tài khoản'}</button></div><p role="status"></p>`;
     const buttons=card.querySelectorAll('button');buttons[0].onclick=()=>adminProgress(r.user_id);
     buttons[1].onclick=async()=>{
       if(!confirm(`${r.blocked?'Bỏ chặn':'Chặn'} tài khoản ${r.display_name||r.email}?`))return;
       buttons[1].disabled=true;try{await post('admin/block',{userId:r.user_id,blocked:!r.blocked});await adminUsers(offset);}catch(e){card.querySelector('[role=status]').textContent=e.message;buttons[1].disabled=false;}
     };content.append(card);
   });pager(offset,d.rows.length,30,adminUsers);adminNav();
 }catch(e){if(run===view)error(e);}
}
async function adminProgress(id){
 const run=show('Quản trị · Tiến độ học');if(!requireAdmin())return;
 try{
   const d=await apiRequest('admin/progress?userId='+encodeURIComponent(id));if(run!==view)return;
   const stats=Object.entries(d.data?.stats||{}),groups={};
   for(const [qid,s] of stats){const subject=questionLookup(qid)?.sub.title||qid.split('|')[0];const g=groups[subject]??={done:0,correct:0,due:0};if(s.n>0)g.done++;if(s.ok>0)g.correct++;if(s.sm2?.dueAt<=Date.now())g.due++;}
   content.innerHTML=`<h3>${esc(d.person.display_name||d.person.email)}</h3><p>${esc(d.person.email)} · Cập nhật: ${date(d.updatedAt)}</p>${!d.data?'<p>Chưa có bản tiến độ trên cloud.</p>':`<div class="tw"><table><tr><th>Môn</th><th>Đã làm</th><th>Từng đúng</th><th>Đến hạn ôn</th></tr>${Object.entries(groups).map(([name,g])=>`<tr><td>${esc(name)}</td><td>${g.done}</td><td>${g.correct}</td><td>${g.due}</td></tr>`).join('')}</table></div><details><summary>Chi tiết ${stats.length} câu</summary><div class="tw"><table><tr><th>Câu</th><th>Lượt làm</th><th>Lượt đúng</th><th>Ôn tiếp</th></tr>${stats.map(([qid,s])=>`<tr><td>${esc(qid)}</td><td>${s.n}</td><td>${s.ok}</td><td>${s.sm2?date(s.sm2.dueAt):'Chưa đánh giá'}</td></tr>`).join('')}</table></div></details><h3>Lịch sử gần đây</h3>${(d.data.hist||[]).slice(-20).reverse().map(h=>`<p>${date(h.t)} · ${esc(h.sub)} · ${esc(h.mode)} · ${h.ok}/${h.tot}</p>`).join('')}`}`;adminNav();
 }catch(e){if(run===view)error(e);}
}
async function adminInbox(offset=0){
 const run=show('Quản trị · Hộp thư và báo cáo');if(!requireAdmin())return;
 try{
   const d=await apiRequest('admin/inbox?offset='+offset);if(run!==view)return;content.innerHTML='';
   d.rows.forEach(r=>{
     const card=document.createElement('article');card.className='card';
     card.innerHTML=`<b>#${r.id} · ${r.kind==='report'?'Báo cáo đáp án':'Tin nhắn'} · ${r.status==='resolved'?'Đã xử lý':'Đang mở'}</b><p>${esc(r.display_name||r.email)} · ${esc(r.email)} · ${date(r.created_at)}</p>${r.question?`<details><summary>${esc(r.subject)} · ${esc(r.question_id)}</summary><p>${esc(r.question)}</p><p>${esc(JSON.parse(r.options).map((o,i)=>'ABCDEF'[i]+'. '+o).join('\n'))}</p><p>Đáp án đang có: ${esc(r.answer)}</p></details>`:''}<p class="message-body">${esc(r.body)}</p><div class="thread"></div><form><label>Phản hồi<textarea name="body" required maxlength="2000" rows="3"></textarea></label><button>Gửi phản hồi</button><p role="status"></p></form><button class="resolve">${r.status==='open'?'Đánh dấu đã xử lý':'Mở lại'}</button><button class="history">Xem phản hồi đã gửi</button>`;
     const form=card.querySelector('form');form.onsubmit=async e=>{e.preventDefault();const b=form.querySelector('button');b.disabled=true;try{await post('admin/reply',{id:r.id,body:form.elements.body.value});form.reset();form.querySelector('[role=status]').textContent='Đã gửi phản hồi.';}catch(e){form.querySelector('[role=status]').textContent=e.message;}finally{b.disabled=false;}};
     card.querySelector('.resolve').onclick=async()=>{try{await post('admin/resolve',{id:r.id,status:r.status==='open'?'resolved':'open'});await adminInbox(offset);}catch(e){form.querySelector('[role=status]').textContent=e.message;}};
     card.querySelector('.history').onclick=async()=>{try{const t=await apiRequest('admin/thread?id='+r.id);card.querySelector('.thread').innerHTML=t.rows.filter(x=>x.kind==='reply').map(x=>`<p>Admin · ${date(x.created_at)}: ${esc(x.body)}</p>`).join('')||'<p>Chưa có phản hồi.</p>';}catch(e){form.querySelector('[role=status]').textContent=e.message;}};
     content.append(card);
   });if(!d.rows.length)content.innerHTML='<p>Chưa có tin nhắn hoặc báo cáo.</p>';pager(offset,d.rows.length,30,adminInbox);adminNav();
 }catch(e){if(run===view)error(e);}
}

async function adminDevices(offset=0,query=''){
 const run=show('Quản trị · Thiết bị truy cập');if(!requireAdmin())return;
 try{
  const d=await apiRequest('admin/devices?offset='+offset+'&q='+encodeURIComponent(query));if(run!==view)return;
  content.innerHTML=`<p>Mỗi ID đại diện cho một trình duyệt trên một địa chỉ web. Truy cập lại dùng cùng ID; đổi trình duyệt, xóa cookie hoặc dùng ẩn danh có thể tạo ID mới. Không nhận diện bằng IP.</p><p><b>${d.totals.total}</b> thiết bị · <b>${d.totals.online}</b> hoạt động trong 3 phút · <b>${d.totals.guests}</b> khách ở lần ghi nhận gần nhất · <b>${d.totals.visits}</b> phiên truy cập</p><form id="device-search"><label>Tìm theo ID thiết bị<input name="query" value="${esc(query)}" maxlength="36" placeholder="Nhập ID hoặc phần đầu ID"></label><div class="row"><button>Tìm kiếm</button><button type="button" id="devices-refresh">Làm mới</button></div></form><p class="mut">Một phiên mới được tính sau ít nhất 30 phút không hoạt động. Chỉ có dữ liệu từ khi bật chức năng này. Loại thiết bị là ước lượng từ trình duyệt.</p>`;
  content.querySelector('#device-search').onsubmit=e=>{e.preventDefault();void adminDevices(0,e.target.elements.query.value.trim())};
  content.querySelector('#devices-refresh').onclick=()=>adminDevices(offset,query);
  for(const r of d.rows){const card=document.createElement('article');card.className='card device-card';card.innerHTML=`<b>${esc(r.kind)} · ${esc(r.browser)} · ${esc(r.os)}</b><p class="device-id">ID: ${esc(r.id)}</p><p>${esc(r.hostname)} · ${r.visits} phiên</p><p>${r.user_id?'Đã đăng nhập: '+esc(r.display_name||r.email||'Tài khoản'):'Khách · Chưa đăng nhập ở lần ghi nhận gần nhất'}</p><p>Đầu tiên: ${date(r.first_seen)}<br>Gần nhất: ${date(r.last_seen)} · ${r.last_seen>=d.serverTime-180000?'Đang hoạt động':'Ngoại tuyến'}</p>`;content.append(card);}
  if(!d.rows.length)content.insertAdjacentHTML('beforeend','<p>Chưa có thiết bị phù hợp.</p>');pager(offset,d.rows.length,30,n=>adminDevices(n,query));adminNav();
 }catch(e){if(run===view)error(e);}
}
