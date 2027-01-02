import {icon} from './study.js';
import {registerVisit} from './devices.js';
import {initFriends,openFriends} from './friends.js';
import {initGame,openGame,coinLabel} from './game.js';
import {avatars,avatarFrames,avatarMarkup} from './avatars.js';
import {currentUser,apiRequest,updateProfile,waitForSubmission} from './cloud.js';
import {initChat,openChat} from './chat.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=t=>t?new Date(t).toLocaleString('vi-VN'):'Chưa có';
let loginAction,openPage,dialog,content,questionLookup,view=0,prompted='';
const post=(path,data,method='POST')=>apiRequest(path,{method,body:JSON.stringify(data)});
function show(title){
 if(!dialog){
   dialog=document.createElement('dialog');dialog.className='community-dialog';
   dialog.innerHTML='<header><h2 id="community-title"></h2><button type="button" aria-label="Đóng">✕</button></header><div id="community-content"></div>';
   dialog.setAttribute('aria-labelledby','community-title');document.body.append(dialog);
   dialog.querySelector('header button').onclick=()=>dialog.close();
   content=dialog.querySelector('#community-content');
 }
 dialog.scrollTop=0;
 view++;dialog.querySelector('h2').textContent=title;content.innerHTML='<p role="status">Đang tải…</p>';
 if(!dialog.open)dialog.showModal();return view;
}
function error(e){content.innerHTML=`<p role="alert">${esc(e.message)}</p>`;}
function requireLogin(){
 if(currentUser())return true;
 content.innerHTML='<div class="locked-ranking"><h3>Cần kết nối tài khoản</h3><p>Phần này cần mạng và phiên đăng nhập. Hãy thử lại khi web kết nối được máy chủ.</p><button class="p" id="community-login">Đăng nhập bằng Google</button></div>';
 content.querySelector('button').onclick=()=>{dialog.close();loginAction();};return false;
}
function pager(offset,count,limit,load,host=content){
 const row=document.createElement('div');row.className='row';
 for(const [label,next,disabled] of [['Trang trước',Math.max(0,offset-limit),offset===0],['Trang sau',offset+limit,count<limit]]){
   const b=document.createElement('button');b.textContent=label;b.disabled=disabled;b.onclick=()=>load(next);row.append(b);
 }host.append(row);
}
export function mountCommunity(){
 const account=currentUser();
 document.querySelectorAll('[data-account-icon]').forEach(el=>{
   el.innerHTML=account?avatarMarkup(account.avatar,36,account.frame):'';
 });
 document.querySelectorAll('[data-member]').forEach(el=>{
   el.innerHTML=account
     ?'<div class="member-info">'+avatarMarkup(account.avatar,60,account.frame)+'<div><b>'+esc(account.displayName||'Người học')+'</b><div class="mut">'+(account.username?'@'+esc(account.username):'Tài khoản Google')+'</div></div></div>'
     :'<div class="member-info">'+icon('users')+'<div><b>Đang học ngoại tuyến</b><div class="mut">Hồ sơ, bạn bè và PvP hiện lại khi web kết nối được máy chủ.</div></div></div>';
 });
 document.querySelectorAll('[data-community-menu]').forEach(el=>{
   const u=account,scope=el.dataset.communityMenu;
   const items=[['ranking','trophy','Bảng xếp hạng'],['chat','message-circle',u?.isAdmin?'Trò chuyện':'Nhắn tin cho admin']];
   if(!u&&scope==='social')items.push(['signin','user-round','Đăng nhập bằng Google']);
   if(u&&scope!=='gate'){
     items.push(['messages','history','Báo cáo và tin nhắn cũ']);
     if(scope==='personal')items.unshift(['profile','user-round','Hồ sơ'],['wallet','coins',coinLabel()]);
     else items.unshift(['pvp','swords','PvP 1v1'],['friends','users','Bạn bè'],['wallet','coins',coinLabel()]);
     if(u.isAdmin)items.push(['admin','shield-check','Quản trị']);
   }
   el.innerHTML=items.map(([key,image,label])=>'<button data-panel="'+key+'">'+icon(image)+'<span>'+esc(label)+'</span></button>').join('');
   el.querySelectorAll('button').forEach(b=>b.onclick=()=>({signin:loginAction,friends:openFriends,ranking:()=>openPage('ranking'),chat:openChat,messages:messages,profile:profile,admin:()=>openPage('admin'),pvp:()=>openGame('pvp'),wallet:()=>openGame('wallet')})[b.dataset.panel]());
 });
}
export function initCommunity({login,lookup,navigate}){
 openPage=navigate;
 initChat(()=>openPage('admin','#quan-tri'));
 loginAction=login;questionLookup=lookup;initGame({login});initFriends({profile,login});
 window.addEventListener('quiz-account-changed',()=>{
   mountCommunity();const u=currentUser();
   if(u&&!u.displayName&&prompted!==u.userId){prompted=u.userId;queueMicrotask(profile);}
   if(!u){prompted='';if(dialog?.open)dialog.close();}
 });
 mountCommunity();
}
async function profile(){
 show('Hồ sơ của bạn');if(!requireLogin())return;
 content.innerHTML=`<div class="member-info">${avatarMarkup(currentUser().avatar,74,currentUser().frame)}<div><b>${esc(currentUser().displayName||"Người học")}</b><p class="mut">Người đã đăng nhập có thể xem tên và tiến độ từng môn của bạn trên bảng xếp hạng. Email được giữ riêng tư.</p></div></div><form class="profile-form"><label>Tên hiển thị<input name="displayName" required minlength="2" maxlength="40" autocomplete="nickname" value="${esc(currentUser().displayName)}"></label><label>Username để bạn bè tìm<input name="username" minlength="3" maxlength="24" pattern="[A-Za-z0-9][A-Za-z0-9_]{2,23}" autocomplete="username" placeholder="Ví dụ: trong_hieu" value="${esc(currentUser().username||'')}"></label><p class="mut">Username là duy nhất, gồm 3–24 chữ không dấu, số hoặc dấu gạch dưới. Không phân biệt chữ hoa/thường.</p><p class="mut">Đăng nhập giúp xem xếp hạng của mọi người và đồng bộ tiến độ trên mọi thiết bị.</p><button class="p">Lưu tên</button><p role="status"></p></form>`;
 const form=content.querySelector('form');form.onsubmit=async e=>{
   e.preventDefault();const b=form.querySelector('button');b.disabled=true;
   try{const u=await post('profile',{displayName:form.elements.displayName.value,...(form.elements.username.value.trim()?{username:form.elements.username.value}:{})},'PUT');updateProfile(u);dialog.close();}
   catch(err){form.querySelector('[role=status]').textContent=err.message;}finally{b.disabled=false;}
 };
}
function rankAvatar(r,size){
 return avatarMarkup(r.avatar,size,r.frame).replace(/alt="[^"]*"/,'alt=""');
}
function rankName(name){
 const match=/^Người học (#[A-F0-9]{10})$/.exec(name);
 return match?'Người học <bdi class="rank-code">'+match[1]+'</bdi>':esc(name);
}
function learnerProgress(person,subject){
 const courses=[...person.progress].sort((a,b)=>Number(b.subject===subject)-Number(a.subject===subject)||b.answered-a.answered);
 const total=courses.reduce((sum,c)=>sum+c.total,0);
 const done=courses.reduce((sum,c)=>sum+c.answered,0);
 const count=n=>n.toLocaleString('vi-VN');
 const panel=document.createElement('section');
 panel.className='rank-progress';
 panel.id='rank-progress';
 panel.setAttribute('aria-labelledby','rank-progress-title');
 panel.innerHTML=`
   <div class="rank-progress-head">
     ${rankAvatar(person,42)}
     <div><small>Tiến độ học tập</small><h3 id="rank-progress-title">${rankName(person.name)}</h3></div>
     <button type="button" aria-label="Đóng tiến độ">${icon('x')}</button>
   </div>
   <p class="rank-progress-total"><span>Đã làm <b>${count(done)}/${count(total)}</b> câu</span> <span>Từng đúng <b>${count(person.overallCorrect)}</b> câu</span></p>
   <div class="rank-courses">${courses.map(c=>{
     const percent=(c.answered/c.total).toLocaleString('vi-VN',{style:'percent',maximumFractionDigits:1});
     return `<div class="rank-course${c.subject===subject?' current':''}">
       <div><b>${esc(c.subject)}</b><strong>${percent}</strong></div>
       <progress aria-label="Tiến độ ${esc(c.subject)}" value="${c.answered}" max="${c.total}"></progress>
       <small>Đã làm ${count(c.answered)}/${count(c.total)} câu · Từng đúng ${count(c.correct)}&nbsp;câu</small>
     </div>`;
   }).join('')}</div>`;
 return panel;
}

function presence(r){
 return `<small class="rank-presence${r.online?' online':''}" data-presence="${esc(r.contact)}">${r.online?'Đang online':'Ngoại tuyến'}</small>`;
}
const friendLabels={
 none:['user-plus','Kết bạn','request'],incoming:['user-check','Chấp nhận','accept'],
 outgoing:['clock','Đã gửi','cancel'],accepted:['check','Bạn bè']
};
function friendButton(b,r){
 const [symbol,label,action]=friendLabels[r.relation];
 b.innerHTML=icon(symbol)+label;b.disabled=!action;b.dataset.relation=r.relation;
 b.title=(action==='cancel'?'Thu hồi lời mời':label)+' · '+r.name;
 b.setAttribute('aria-label',b.title);
}
function rankActions(r){
 const name=esc(r.name);
 return `<div class="rank-actions">
   ${!r.me?`<button class="rank-chat" ${r.canMessage?'':'hidden'} aria-label="Nhắn tin cho ${name}" title="Nhắn tin">${icon('message-circle')}Nhắn tin</button>`:''}
   ${r.relation?'<button class="rank-friend"></button>':''}
   ${r.progress?`<button class="rank-details" aria-label="Xem tiến độ của ${name}" aria-expanded="false">${icon('chart-no-axes-column')}Xem tiến độ</button>`:''}
 </div>`;
}
function bindActions(content,{rows,mine},current){
 const buttons=new Map();
 content.querySelectorAll('tbody tr').forEach((tr,i)=>{
   const r=rows[i],chat=tr.querySelector('.rank-chat'),friend=tr.querySelector('.rank-friend');
   buttons.set(r.contact,{chat,friend});
   if(chat)chat.onclick=e=>{e.stopPropagation();openChat('c:'+r.contact);};
   if(!friend)return;
   friendButton(friend,r);
   friend.onclick=async e=>{
     e.stopPropagation();
     const action=friendLabels[r.relation][2];
     if(!action||friend.disabled)return;
     friend.disabled=true;
     tr.querySelector('[role=alert]')?.remove();
     try{
       await post('friends/action',{contact:r.contact,action});
       r.relation={request:'outgoing',cancel:'none',accept:'accepted'}[action];
     }catch(err){
       const note=document.createElement('small');note.setAttribute('role','alert');
       note.textContent=err.message;friend.parentElement.after(note);
     }finally{friendButton(friend,r);}
   };
 });
 const codes=[...new Set([...buttons.keys(),mine?.contact].filter(Boolean))];
 async function poll(){
   if(!current())return;
   try{
     if(document.hidden)return;
     const data=await apiRequest('leaderboard?presence='+codes.join(','));
     if(!current())return;
     const states=new Map(data.rows.map(r=>[r.contact,r]));
     for(const el of content.querySelectorAll('[data-presence]')){
       const online=!!states.get(el.dataset.presence)?.online;
       el.classList.toggle('online',online);
       el.textContent=online?'Đang online':'Ngoại tuyến';
     }
     for(const r of rows){
       const {chat,friend}=buttons.get(r.contact),status=states.get(r.contact);
       if(chat)chat.hidden=!status?.canMessage;
       if(friend&&status?.relation&&r.relation!==status.relation&&(!friend.disabled||r.relation==='accepted')){
         r.relation=status.relation;friendButton(friend,r);
       }
     }
   }catch{/* Leave the last known status until the next refresh. */}
   finally{if(current())setTimeout(poll,30000);}
 }
 if(codes.length)setTimeout(poll,30000);
}

function bindLearners(content,{rows,mine,subject}){
 let opened;
 function close(){
   if(!opened)return;
   opened.button.setAttribute('aria-expanded','false');
   opened.button.removeAttribute('aria-controls');
   opened.container.remove();
   opened=null;
 }
 function bind(target,person,name){
   if(!target||!person?.progress)return;
   let button=target.querySelector('.rank-details');
   if(!button){
     button=document.createElement('button');
     button.className='rank-open';
     button.type='button';
     button.setAttribute('aria-label','Xem tiến độ của '+person.name);
     button.setAttribute('aria-expanded','false');
     const label=target.querySelector(name);
     label.replaceWith(button);
     button.append(label);
   }
   target.classList.add('rank-clickable');
   target.onclick=e=>{
     if(e.target.closest('.rank-chat,.rank-friend'))return;
     const same=opened?.button===button;
     close();
     if(same||!currentUser())return;
     const panel=learnerProgress(person,subject);
     let container=panel;
     if(target.matches('tr')){
       container=document.createElement('tr');
       const cell=container.insertCell();
       cell.colSpan=target.cells.length;
       cell.append(panel);
     }
     (target.closest('.rank-podium')||target).after(container);
     button.setAttribute('aria-expanded','true');
     button.setAttribute('aria-controls',panel.id);
     opened={button,container};
     const dismiss=()=>{close();button.focus({preventScroll:true});};
     panel.querySelector('button').onclick=dismiss;
     panel.onkeydown=e=>{if(e.key==='Escape')dismiss();};
     panel.querySelector('button').focus({preventScroll:true});
     if(target.getBoundingClientRect().top<0||panel.getBoundingClientRect().bottom>innerHeight-85){
       target.scrollIntoView({block:'start'});
     }
   };
 }
 content.querySelectorAll('.rank-podium>div').forEach((el,i)=>bind(el,rows[i],'strong'));
 bind(content.querySelector('.rank-summary'),mine,'span');
 content.querySelectorAll('tbody tr').forEach((el,i)=>bind(el,rows[i]));
}

function podium(rows){
 const top=rows.slice(0,3);
 if(top.length<3||top.some((r,i)=>r.rank!==i+1||!r.correct)||rows[3]?.rank===3)return '';
 return `<section class="rank-podium" aria-label="Ba người dẫn đầu">${top.map(r=>`
   <div class="place-${r.rank}">
    <div class="rank-portrait">${r.rank===1?'<svg aria-hidden="true" viewBox="0 0 36 24"><path fill="#edb345" d="M4 19 1 4l10 7 7-10 7 10 10-7-3 15zM4 21h28v3H4z"/></svg>':''}${rankAvatar(r,60)}<b>${r.rank}</b></div>
    <strong title="${esc(r.name)}">${r.me?'Bạn':esc(r.name.replace(/^Người học #([A-F0-9]{10})$/, '#$1'))}</strong>
    ${presence(r)}<span>${r.correct.toLocaleString('vi-VN')} câu đúng</span>
   </div>`).join('')}</section>`;
}
function rankPager({offset,total,limit},go,placement){
 const page=1+Math.floor(offset/limit),pages=Math.ceil(total/limit);
 const nav=document.createElement('nav');
 nav.className='rank-pages';
 nav.setAttribute('aria-label','Phân trang '+placement+' bảng xếp hạng');
 const summary=document.createElement('span');
 summary.textContent=`Trang ${page}/${pages} · ${total.toLocaleString('vi-VN')} người học`;
 const controls=document.createElement('div');
 nav.append(summary,controls);
 function add(n,label,symbol){
   const b=document.createElement('button');
   b.type='button';b.setAttribute('aria-label',label);
   if(symbol)b.innerHTML=icon(symbol);
   else b.textContent=n;
   b.disabled=n<1||n>pages;
   if(n===page)b.setAttribute('aria-current','page');
   else b.onclick=()=>go((n-1)*limit);
   controls.append(b);
 }
 add(page-1,'Trang trước','chevron-left');
 const start=Math.max(1,Math.min(page-2,pages-4));
 for(let n=start;n<=Math.min(pages,start+4);n++)add(n,'Trang '+n);
 add(page+1,'Trang sau','chevron-right');
 return nav;
}
export function mountRanking(host){
 let request=0;
 const refresh=host.querySelector('#rank-refresh'),content=host.querySelector('#ranking-content');
 refresh.onclick=()=>load();
 async function load(start=0,course=history.state?.ranking?.subject||'',turnPage=false){
   const run=++request;
   const current=()=>host.isConnected&&run===request;
   refresh.disabled=true;
   content.setAttribute('aria-busy','true');
   try{
     await registerVisit(true);await waitForSubmission();
     if(!current())return;
     const d=await apiRequest('leaderboard?limit=10&offset='+start+'&subject='+encodeURIComponent(course));
     if(!current())return;
     const {subject,offset,mine}=d;
     history.replaceState({...history.state,ranking:{subject}},'');
     const focusTab=content.contains(document.activeElement)&&document.activeElement.matches('[role=tab]');
     content.innerHTML=`
      <div class="ranking-tabs" role="tablist" aria-label="Môn xếp hạng">${['',...d.subjects].map(s=>`<button role="tab" aria-selected="${s===subject}" data-rank-subject="${esc(s)}">${esc(s||'Tổng hợp')}</button>`).join('')}</div>
      ${offset===0?podium(d.rows):''}
      ${mine?`<p class="rank-mine rank-summary"><strong>#${mine.rank}</strong><span>Hạng của bạn<small>${rankName(mine.name)}</small>${presence(mine)}</span><b>${mine.correct} câu đúng<small>${subject?mine.otherCorrect+' câu đúng môn khác':mine.answered+' câu đã làm'}</small></b></p>`:'<p class="mut">Hoàn thành một bài để cập nhật thứ hạng.</p>'}
      ${!d.namesVisible?'<section class="rank-join"><div><b>Bạn đang dùng tên tạm</b><small>Bạn có thể nhắn cho người đang online. Đăng nhập để kết bạn, xem tên và tiến độ từng môn.</small></div><button class="p" id="ranking-login">Đăng nhập</button></section>':''}
      <div class="rank-caption"><h2>${esc(subject||'Tất cả môn học')}</h2><button aria-expanded="false" aria-controls="rank-rules" id="rank-info">Cách tính hạng</button></div>
      <p class="mut" id="rank-rules" hidden>Mỗi câu trả lời đúng chỉ cộng một lần. ${subject?'Nếu bằng điểm môn này, người có nhiều câu đúng hơn ở các môn khác sẽ xếp trên. ':''}Cùng điểm ở tất cả tiêu chí thì đồng hạng. Điểm dựa trên tiến độ học đã đồng bộ. Trạng thái online tính trong 3 phút gần nhất. Sau 3 tháng không nộp bài một môn, tiến độ môn đó bị xóa và bạn rời bảng xếp hạng môn đó.</p>
      ${d.rows.length?`<div class="rank-table"><table class="${subject?'by-subject':''}"><thead><tr><th>Hạng</th><th>Người học</th><th>Câu đúng</th>${subject?'<th>Môn khác</th>':''}<th>Đã làm</th><th class="rank-tools">Thao tác</th></tr></thead><tbody>${d.rows.map(r=>`<tr class="${r.me?'rank-mine':''}"><td><b class="rank-num ${r.correct&&r.rank<4?'place-'+r.rank:''}">${r.rank}</b></td><td><div>${rankAvatar(r,34)}<div class="rank-identity"><span>${rankName(r.name)}${r.me?' (bạn)':''}</span>${presence(r)}</div></div></td><td>${r.correct}</td>${subject?`<td>${r.otherCorrect}</td>`:''}<td>${r.answered}</td><td class="rank-tools">${rankActions(r)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="mut">Chưa có người học trên trang này.</p>'}`;
     bindActions(content,d,current);
     if(d.namesVisible){
       bindLearners(content,d);
     }
     const tabs=content.querySelector('.ranking-tabs');
     const active=tabs.querySelector('[aria-selected=true]');
     if(focusTab)active.focus({preventScroll:true});
     tabs.scrollLeft=active.offsetLeft-(tabs.clientWidth-active.offsetWidth)/2;
     tabs.querySelectorAll('button').forEach(b=>b.onclick=()=>load(0,b.dataset.rankSubject));
     content.querySelector('#rank-info').onclick=e=>{const p=content.querySelector('#rank-rules');p.hidden=!p.hidden;e.currentTarget.setAttribute('aria-expanded',String(!p.hidden));};
     content.querySelector('#ranking-login')?.addEventListener('click',loginAction);
     if(d.total){
       const table=content.querySelector('.rank-table'),go=n=>load(n,subject,true);
       const top=rankPager(d,go,'trên');
       table.before(top);
       if(d.total>d.limit)table.after(rankPager(d,go,'dưới'));
       if(turnPage){
         top.querySelector('[aria-current]').focus({preventScroll:true});
         content.querySelector('.rank-caption').scrollIntoView({block:'start'});
       }
     }
   }catch(e){
     if(!current())return;
     content.innerHTML=`<p role="alert">Chưa tải được bảng xếp hạng. ${esc(e.message)}</p><button>Thử lại</button>`;
     content.querySelector('button').onclick=()=>load(start,course);
   }finally{
     if(current()){content.removeAttribute('aria-busy');refresh.disabled=false;}
   }
 }
 void load();
}
function feedbackForm(questionId){
 const form=document.createElement('form');form.innerHTML=`<label>Nội dung sai và đáp án bạn đề xuất<textarea name="body" required minlength="3" maxlength="2000" rows="4" placeholder="Nhập nội dung…"></textarea></label><button class="p">Gửi báo cáo</button><p role="status"></p>`;
 form.onsubmit=async e=>{e.preventDefault();const b=form.querySelector('button');b.disabled=true;
   try{await post('reports',{body:form.elements.body.value,questionId});form.reset();form.querySelector('[role=status]').textContent='Đã gửi. Xem phản hồi trong mục Báo cáo và tin nhắn cũ.';}
   catch(err){form.querySelector('[role=status]').textContent=err.message;}finally{b.disabled=false;}
 };return form;
}
export function reportQuestion(q){
 show('Báo cáo đáp án sai');if(!requireLogin())return;
 content.innerHTML=`<p><b>${esc(q.sub.title)} · Câu ${q.no}</b></p><p>${esc(q.t)}</p><p class="mut">Báo cáo sẽ được admin xem xét; đáp án chưa tự thay đổi.</p>`;content.append(feedbackForm(q.id));
}
async function messages(offset=0){
 const run=show('Báo cáo và tin nhắn cũ');if(!requireLogin())return;
 try{
   const d=await apiRequest('messages?offset='+offset);if(run!==view)return;
   content.innerHTML='<p>Tin nhắn và báo cáo chỉ bạn và admin xem được. Bạn có thể quay lại đây để xem phản hồi.</p>';
   const list=document.createElement('section');list.innerHTML='<h3>Lịch sử trao đổi</h3>'+d.rows.map(r=>`<article class="card"><b>${r.kind==='reply'?'Admin phản hồi #'+r.parent_id:r.kind==='report'?'Báo cáo #'+r.id:'Bạn · Tin nhắn #'+r.id}</b><small>${date(r.created_at)}${r.kind==='reply'?'':r.status==='resolved'?' · Đã xử lý':' · Đang mở'}</small>${r.question_id?`<p class="mut">${esc(r.question_id)}</p>`:''}<p class="message-body">${esc(r.body)}</p></article>`).join('')+(d.rows.length?'':'<p>Chưa có tin nhắn.</p>');content.append(list);pager(offset,d.rows.length,50,messages);
 }catch(e){if(run===view)error(e);}
}
const adminIcons=[
 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M17 4a4 4 0 0 1 0 7 M22 21v-2a4 4 0 0 0-3-4',
 'M3 5h18v14H3z M3 6l9 7 9-7',
 'M12 17H2V4h20v5 M5 21h7 M9 17v4 M16 11h6v11h-6z',
 'M3 3h18v14H9l-6 4z M8 8h8 M8 12h5',
 'M12 3 2 20h20z M12 10v4 M12 17h.01'
];

export const adminSections=[
 {hash:'#quan-tri',label:'Tài khoản và tiến độ'},
 {hash:'#quan-tri/hop-thu',label:'Hộp thư / Báo cáo'},
 {hash:'#quan-tri/thiet-bi',label:'Thiết bị truy cập'},
 {hash:'#quan-tri/tin-nhan',label:'Tin nhắn người học'},
 {hash:'#quan-tri/khan-cap',label:'Chế độ khẩn cấp'}
];
export function mountAdmin(host,active){
 const owner=currentUser();
 if(!owner?.isAdmin){
   host.innerHTML='<p class="card" role="status">Chỉ tài khoản quản trị viên mới xem được trang này.</p>';
   return;
 }
 const nav=document.createElement('nav');
 nav.className='admin-nav';
 nav.setAttribute('aria-label','Các mục quản trị');
 adminSections.forEach(({label,hash},i)=>{
   const b=document.createElement('button');
   b.innerHTML=`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${adminIcons[i]}"/></svg>${label}`;
   if(i===active)b.setAttribute('aria-current','page');
   b.onclick=()=>openPage('admin',hash);
   nav.append(b);
 });
 const content=document.createElement('div');
 content.className='admin-content';
 host.replaceChildren(nav,content);

 // A slow request must not replace a newer list or a different account's view.
 let request=0;
 function start(list){
   const run=++request;
   if(list)history.replaceState({...history.state,list,detail:null},'');
   content.innerHTML='<p role="status">Đang tải…</p>';
   scrollTo(0,0);
   return ()=>host.isConnected&&run===request&&currentUser()?.isAdmin&&currentUser().userId===owner.userId;
 }
 function error(e){
   content.innerHTML=`<p role="alert">${esc(e.message)}</p><button>Thử lại</button>`;
   content.querySelector('button').onclick=load;
 }
 function showDetail(id,guest=false){
   history.pushState({...history.state,detail:{id,guest}},'');
   load();
 }
 function load(){
   const {list={},detail}=history.state||{};
   if(active===4)adminEmergency();
   else if(active===3)adminConversations(list.offset,detail?.message);
   else if(detail){
     if(detail.guest)adminGuestProgress(detail.id);
     else adminProgress(detail.id);
   }else if(active===2)adminDevices(list.offset,list.query,list.guestsOnly);
   else if(active===1)adminInbox(list.offset);
   else adminUsers(list.offset,list.query,list.scope);
 }
 load();

 async function adminEmergency(){
   const current=start();
   try{
     let d=await apiRequest('admin/emergency'),query='';
     if(!current())return;
     const row=(p,exempt)=>`<div class="emergency-person"><div class="admin-person">${avatarMarkup(p.avatar_id,42,p.avatar_frame)}<div><b>${esc(p.display_name||'Chưa đặt tên')}</b><small>${esc(p.email)}</small></div></div>
       <button data-user="${esc(p.user_id)}" data-exempt="${exempt}">${exempt?'Thêm':'Bỏ'}</button></div>`;
     const percent=n=>(n*100).toLocaleString('vi-VN',{maximumFractionDigits:1})+'%';
     const usage=()=>d.usage?`<div class="admin-metrics">${[['Lượt gọi máy chủ','requests'],['Lượt đọc dữ liệu','reads'],['Lượt ghi dữ liệu','writes']].map(([label,key])=>
       `<div><span>${label}</span><strong>${d.usage[key]>=.9?'Trên 90%':percent(d.usage[key])}</strong></div>`).join('')}</div>`:'<p class="mut">Chưa đọc được mức sử dụng hôm nay.</p>';
     const automatic=()=>d.autoAt?`Đã chạm ngưỡng tự động ${percent(d.autoShare)} lúc <b>${date(d.autoAt)}</b>. ${d.active?'Nếu bạn tắt, chế độ sẽ không tự bật lại cho đến khi hạn mức được đặt lại.':'Chế độ sẽ không tự bật lại cho đến khi hạn mức được đặt lại. Bạn vẫn bật bằng tay được.'}`:
       `Tự động bật khi một trong ba mức sử dụng chạm <b>${percent(d.autoShare)}</b> hạn mức ngày.`;
     function paint(message=''){
       content.innerHTML=`<section class="admin-detail emergency-switch">
         <span class="admin-state ${d.active?'blocked':'offline'}">${d.active?'Đang bật':'Đang tắt'}</span>
         <p>${d.active?'Chỉ admin và các tài khoản ngoại lệ dùng được máy chủ. Những người khác, kể cả khách, đang ở chế độ offline.':'Bật khi Cloudflare sắp hết hạn mức miễn phí. Mọi người, kể cả khách, sẽ chuyển sang chế độ offline, trừ admin và các tài khoản ngoại lệ.'}</p>
         <p>${d.active?'Tự tắt':'Nếu bật bây giờ, chế độ sẽ tự tắt'} lúc <b>${date(d.until)}</b>, khi hạn mức được đặt lại.</p>
         <p>${automatic()}</p>
         <button id="emergency-toggle" class="${d.active?'p':'block-action'}">${d.active?'Tắt chế độ khẩn cấp':'Bật chế độ khẩn cấp'}</button>
       </section>
       <p role="status">${esc(message)}</p>
       <h3>Đã dùng hôm nay</h3>
       ${usage()}
       <h3>Tài khoản ngoại lệ (${d.exempt.length})</h3>
       <div class="admin-list">${d.exempt.map(p=>row(p,false)).join('')||'<p class="admin-empty">Chưa có tài khoản ngoại lệ. Tài khoản admin luôn dùng được.</p>'}</div>
       <h3>Thêm ngoại lệ</h3>
       <form class="admin-search"><input name="query" type="search" required maxlength="100" aria-label="Tìm tài khoản theo tên hoặc email" placeholder="Tên, username hoặc email" value="${esc(query)}"><button class="p">Tìm kiếm</button></form>
       ${query?`<div class="admin-list">${d.matches.map(p=>row(p,true)).join('')||'<p class="admin-empty">Không tìm thấy tài khoản phù hợp hoặc tài khoản đã có trong danh sách.</p>'}</div>`:''}`;
       content.querySelector('#emergency-toggle').onclick=()=>{
         if(!d.active&&!confirm(`Bật chế độ khẩn cấp? Mọi người sẽ chuyển sang offline, trừ admin và ${d.exempt.length} tài khoản ngoại lệ.`))return;
         void update({active:!d.active},d.active?'Đã tắt chế độ khẩn cấp.':'Đã bật chế độ khẩn cấp.');
       };
       content.querySelectorAll('[data-user]').forEach(b=>b.onclick=()=>{
         query='';void update({userId:b.dataset.user,exempt:b.dataset.exempt==='true'},'Đã cập nhật danh sách ngoại lệ.');
       });
       content.querySelector('form').onsubmit=e=>{e.preventDefault();query=e.target.elements.query.value.trim();void update();};
     }
     async function update(input,message){
       content.querySelectorAll('button').forEach(b=>{b.disabled=true;});
       const path='admin/emergency?q='+encodeURIComponent(query);
       try{const next=await(input?post(path,input):apiRequest(path));if(!current())return;d=next;paint(message&&message+' Các máy chủ áp dụng trong khoảng 30 giây.');}
       catch(e){if(current())paint(e.message);}
     }
     paint();
   }catch(e){if(current())error(e);}
 }

 async function adminConversations(offset=0,message){
   const current=start(message?null:{offset});
   const person=p=>`<strong>${esc(p.name)}</strong> <small>${esc(p.detail)}</small>`;
   try{
     if(!message){
       const data=await apiRequest('admin/chats?offset='+offset);if(!current())return;
       content.innerHTML=`<div class="admin-search">
         <button id="support-inbox">${icon('messages-square')} Tin nhắn với admin</button>
         <button id="refresh-chats">Làm mới</button>
       </div><div class="admin-list admin-conversations">${data.rows.map((r,i)=>`
         <button data-pair="${i}"><span>${person(r.people[0])} ↔ ${person(r.people[1])}</span>
         <small>${date(r.time)} · ${r.total} tin</small><span>${esc(r.last)}</span></button>`).join('')||
         '<p class="admin-empty">Chưa có tin nhắn giữa người học.</p>'}</div>`;
       content.querySelector('#support-inbox').onclick=()=>openChat('inbox');
       content.querySelector('#refresh-chats').onclick=load;
       content.querySelectorAll('[data-pair]').forEach(b=>b.onclick=()=>{
         history.pushState({...history.state,detail:{message:data.rows[b.dataset.pair].message}},'');
         load();
       });
       if(offset||data.more)pager(offset,data.more?30:0,30,n=>adminConversations(n),content);
       return;
     }
     content.innerHTML=`<div class="admin-search"><button id="back-chats">← Danh sách trò chuyện</button>
       <button id="refresh-chats">Làm mới</button></div>
       <section class="admin-detail admin-transcript">
         <h3></h3><button class="older" hidden>Xem tin trước</button>
         <div class="admin-history"></div><p role="status">Đang tải…</p>
       </section>`;
     content.querySelector('#back-chats').onclick=()=>history.back();
     content.querySelector('#refresh-chats').onclick=load;
     const older=content.querySelector('.older'),log=content.querySelector('.admin-history'),status=content.querySelector('[role=status]');
     let before=0;
     async function read(){
       older.disabled=true;
       try{
         const data=await apiRequest('admin/chats?message='+message+'&before='+before);if(!current())return;
         content.querySelector('h3').innerHTML=data.people.map(person).join(' ↔ ');
         const oldHeight=log.scrollHeight;
         log.insertAdjacentHTML('afterbegin',data.messages.map(m=>`
           <article class="chat-line${m.firstSender?'':' mine'}">
             <b>${esc(data.people[m.firstSender?0:1].name)}</b>
             <p dir="auto">${esc(m.body)}</p><small>${date(m.created_at)} · ${m.read_at?'Đã xem':'Chưa xem'}</small>
           </article>`).join(''));
         if(before)log.scrollTop+=log.scrollHeight-oldHeight;
         else log.scrollTop=log.scrollHeight;
         before=data.messages[0]?.id||0;older.hidden=!data.more;status.textContent='';
       }catch(err){if(current())status.textContent=err.message;}
       finally{older.disabled=false;}
     }
     older.onclick=read;await read();
   }catch(err){if(current())error(err);}
 }

 function metrics(items){
  return `<div class="admin-metrics">${items.map(([label,value])=>`<div><span>${label}</span><strong>${Number(value).toLocaleString('vi-VN')}</strong></div>`).join('')}</div>`;
 }
 function adminPager(offset,total,load){
  if(total<=30)return;
  const footer=document.createElement('footer');footer.className='admin-pages';
  footer.innerHTML=`<span>${offset+1}–${Math.min(total,offset+30)} / ${total}</span><button ${!offset?'disabled':''}>← Trang trước</button><button ${offset+30>=total?'disabled':''}>Trang sau →</button>`;
  footer.children[1].onclick=()=>load(offset-30);footer.children[2].onclick=()=>load(offset+30);content.append(footer);
 }
 function bindAvatarPicker(card,person,current){
  const toggle=card.querySelector('.admin-avatar-toggle'),status=card.querySelector('[role=status]');
  let form;
  function close(){
    form.remove();
    form=null;
    toggle.setAttribute('aria-expanded','false');
    toggle.focus({preventScroll:true});
  }
  toggle.onclick=()=>{
    if(form){close();return;}
    status.textContent='';
    form=document.createElement('form');
    form.className='admin-avatar-editor';
    const originalFrame=person.avatar_frame||'none';
    const preview=(id,frame)=>avatarMarkup(id,76,frame).replace(/alt="[^"]*"/,'alt=""');
    function options(name,items,selected){
      return `<div class="admin-avatar-options">${items.map(a=>`
        <label>
          <input type="radio" name="${name}" value="${a.id}" ${a.id===selected?'checked':''}>
          ${name==='frame'?preview(person.avatar_id,a.id):preview(a.id,originalFrame)}
          <span>${esc(a.name)}</span>
        </label>`).join('')}</div>`;
    }
    form.innerHTML=`<fieldset>
      <legend>Avatar của ${esc(person.display_name||person.email)}</legend>
      <small>Thay đổi này giữ nguyên số coin và bộ sưu tập của người học.</small>
      ${options('avatar',avatars,person.avatar_id)}
      <fieldset>
        <legend>Viền avatar</legend>
        <small>Chỉ quản trị viên có thể gán hoặc gỡ viền. Viền vẫn giữ khi người học đổi avatar.</small>
        ${options('frame',avatarFrames,originalFrame)}
      </fieldset>
      <div class="admin-avatar-actions"><button type="button">Hủy</button><button class="p" type="submit" disabled>Lưu thay đổi</button></div>
    </fieldset>`;
    status.before(form);
    toggle.setAttribute('aria-expanded','true');
    const fieldset=form.querySelector('fieldset'),save=form.querySelector('[type=submit]');
    form.querySelector('[type=button]').onclick=close;
    form.onkeydown=e=>{if(e.key==='Escape'&&!fieldset.disabled)close();};
    form.onchange=()=>{
      const avatar=form.elements.avatar.value,frame=form.elements.frame.value;
      save.disabled=avatar===person.avatar_id&&frame===originalFrame;
      for(const input of form.querySelectorAll('input[type=radio]')){
        input.nextElementSibling.outerHTML=input.name==='frame'?preview(avatar,input.value):preview(input.value,frame);
      }
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if(!current()||save.disabled||fieldset.disabled)return;
      const changes={userId:person.user_id};
      if(form.elements.avatar.value!==person.avatar_id)changes.avatar=form.elements.avatar.value;
      if(form.elements.frame.value!==originalFrame)changes.frame=form.elements.frame.value;
      toggle.disabled=fieldset.disabled=true;
      status.textContent='Đang lưu avatar…';
      try{
        const {avatar,frame}=await post('admin/avatar',changes);
        if(currentUser()?.userId===person.user_id)updateProfile({...currentUser(),avatar,frame});
        if(!current())return;
        person.avatar_id=avatar;
        person.avatar_frame=frame;
        card.querySelector('.admin-person .game-avatar').outerHTML=avatarMarkup(avatar,42,frame);
        status.textContent='Đã lưu thay đổi.';
        toggle.disabled=false;
        close();
      }catch(err){
        status.textContent=err.message;
        toggle.disabled=fieldset.disabled=false;
      }
    };
    form.querySelector('input:checked')?.focus({preventScroll:true});
    form.scrollIntoView({block:'nearest'});
  };
 }
 async function adminUsers(offset=0,query='',scope='all'){
  const current=start({offset,query,scope});
  try{
   const params=new URLSearchParams({offset,scope,q:query});
   const d=await apiRequest('admin/users?'+params);if(!current())return;
   const filters=[['all','Tất cả',d.totals.total],['accounts','Tài khoản',d.totals.accounts],['guests','Khách',d.totals.guests],['blocked','Đã chặn',d.totals.blocked]];
   const total=scope==='all'?d.totals.total:d.totals[scope];
   content.innerHTML=`<div class="admin-metrics learner-filters" role="group" aria-label="Lọc người học">
     ${filters.map(([key,label,n])=>`<button data-scope="${key}" aria-pressed="${scope===key}"><span>${label}</span><strong>${n.toLocaleString('vi-VN')}</strong></button>`).join('')}
    </div>
    <form class="admin-search"><input name="query" type="search" aria-label="Tìm theo tên, email, mã khách hoặc ID thiết bị" placeholder="Tên, email, mã khách hoặc ID thiết bị" maxlength="100" value="${esc(query)}"><button class="p">Tìm kiếm</button><button type="button">${query?'Xóa lọc':'Làm mới'}</button></form>
     <div class="admin-list"><div class="admin-user admin-columns"><span>Người học</span><span>Đúng / Đã làm</span><span>Trạng thái</span><span>Thao tác</span></div></div>`;
   const form=content.querySelector('form');
   form.onsubmit=e=>{e.preventDefault();adminUsers(0,form.elements.query.value.trim(),scope)};
   form.lastElementChild.onclick=()=>adminUsers(query?0:offset,'',scope);
   content.querySelectorAll('[data-scope]').forEach(b=>b.onclick=()=>adminUsers(0,form.elements.query.value.trim(),b.dataset.scope));
   const list=content.querySelector('.admin-list');
   for(const r of d.rows){
    const card=document.createElement('article');card.className='admin-user';
    const guest=!!r.device_id;
    const subtitle=guest?`${r.browser} · ${r.os} · ID ${r.device_id.slice(0,8)}`:r.email;
    card.innerHTML=`<div class="admin-person">${avatarMarkup(r.avatar_id,42,r.avatar_frame)}<div><b>${esc(r.display_name||'Chưa đặt tên')}</b><small>${esc(subtitle)}</small></div></div>
     <div class="admin-score"><b>${r.correct}</b> / ${r.answered}<progress value="${r.correct}" max="${r.answered||1}" aria-label="Số câu từng đúng trên số câu đã làm"></progress></div>
     <div><span class="admin-state ${guest?'guest':r.blocked?'blocked':''}">${guest?'Khách':r.blocked?'Đã chặn':'Hoạt động'}</span></div>
     <div class="admin-actions"><button class="admin-progress">Xem tiến độ</button>${guest?'':`<button class="admin-avatar-toggle" aria-expanded="false">Avatar và viền</button><button class="block-action" ${r.user_id===currentUser().userId?'disabled':''}>${r.blocked?'Bỏ chặn':'Chặn'}</button>`}</div><p role="status"></p>`;
    card.querySelector('.admin-progress').onclick=()=>showDetail(guest?r.device_id:r.user_id,guest);
    if(!r.blocked&&r.user_id!==currentUser().userId){
      const button=document.createElement('button');
      button.className='admin-chat';button.innerHTML=icon('message-circle')+'Nhắn tin';
      button.onclick=()=>openChat(guest?'d:'+r.device_id:'u:'+r.user_id);
      card.querySelector('.admin-progress').after(button);
    }
    list.append(card);
    if(guest)continue;
    bindAvatarPicker(card,r,current);
    const block=card.querySelector('.block-action');
    block.onclick=async()=>{
     if(!confirm(`${r.blocked?'Bỏ chặn':'Chặn'} tài khoản ${r.display_name||r.email}?${r.blocked?'':' Người này sẽ bị đăng xuất, ẩn khỏi bảng xếp hạng và mất quyền đồng bộ. Họ vẫn có thể học ở chế độ khách.'}`))return;
     block.disabled=true;try{await post('admin/block',{userId:r.user_id,blocked:!r.blocked});if(current())await adminUsers(offset,query,scope);}catch(e){card.querySelector('[role=status]').textContent=e.message;block.disabled=false;}
    };
   }
   if(!d.rows.length&&offset&&offset>=total)return adminUsers(Math.max(0,Math.floor((total-1)/30)*30),query,scope);
   if(!d.rows.length)list.innerHTML='<p class="admin-empty">Không tìm thấy người học phù hợp.</p>';
   adminPager(offset,total,n=>adminUsers(n,query,scope));
  }catch(e){if(current())error(e);}
 }
 async function adminProgress(id){
  const current=start();
  try{
    const d=await apiRequest('admin/progress?userId='+encodeURIComponent(id));if(!current())return;
    const stats=Object.entries(d.data?.stats||{}),groups=Object.create(null);
    for(const [qid,s] of stats){const subject=questionLookup(qid)?.sub.title||qid.split('|')[0];const g=groups[subject]??={done:0,correct:0,due:0};if(s.n>0)g.done++;if(s.ok>0)g.correct++;if(s.sm2?.dueAt<=Date.now())g.due++;}
    content.innerHTML=`<button id="admin-return">← Danh sách tài khoản</button><section class="admin-detail"><h3>${esc(d.person.display_name||d.person.email)}</h3><p>${esc(d.person.email)} · Cập nhật: ${date(d.updatedAt)}</p>${!d.data?'<p>Chưa có bản tiến độ trên cloud.</p>':`<div class="tw"><table><tr><th>Môn</th><th>Đã làm</th><th>Từng đúng</th><th>Đến hạn ôn</th></tr>${Object.entries(groups).map(([name,g])=>`<tr><td>${esc(name)}</td><td>${g.done}</td><td>${g.correct}</td><td>${g.due}</td></tr>`).join('')}</table></div><details><summary>Chi tiết ${stats.length} câu</summary><div class="tw"><table><tr><th>Câu</th><th>Lượt làm</th><th>Lượt đúng</th><th>Ôn tiếp</th></tr>${stats.map(([qid,s])=>`<tr><td>${esc(qid)}</td><td>${s.n}</td><td>${s.ok}</td><td>${s.sm2?date(s.sm2.dueAt):'Chưa đánh giá'}</td></tr>`).join('')}</table></div></details><h3>Lịch sử gần đây</h3>${(d.data.hist||[]).slice(-20).reverse().map(h=>`<p>${date(h.t)} · ${esc(h.sub)} · ${esc(h.mode)} · ${h.ok}/${h.tot}</p>`).join('')}`}</section>`;const back=content.querySelector('#admin-return');
    if(active===2)back.textContent='← Danh sách thiết bị';
    back.onclick=()=>history.back();
  }catch(e){if(current())error(e);}
 }
 async function adminInbox(offset=0){
  const current=start({offset});
  try{
    const d=await apiRequest('admin/inbox?offset='+offset);if(!current())return;content.innerHTML=metrics([['Tổng yêu cầu',d.totals.total],['Chờ xử lý',d.totals.pending],['Báo cáo đáp án',d.totals.reports]]);
    d.rows.forEach(r=>{
      const card=document.createElement('article');card.className='card admin-ticket';
      card.innerHTML=`<b>#${r.id} · ${r.kind==='report'?'Báo cáo đáp án':'Tin nhắn'}</b> <span class="admin-state ${r.status==='resolved'?'':'pending'}">${r.status==='resolved'?'Đã xử lý':'Đang mở'}</span><p>${esc(r.display_name||r.email)} · ${esc(r.email)} · ${date(r.created_at)}</p>${r.question?`<details><summary>${esc(r.subject)} · ${esc(r.question_id)}</summary><p>${esc(r.question)}</p><p>${esc(JSON.parse(r.options).map((o,i)=>'ABCDEF'[i]+'. '+o).join('\n'))}</p><p>Đáp án đang có: ${esc(r.answer)}</p></details>`:''}<p class="message-body">${esc(r.body)}</p><div class="thread"></div><details><summary>Viết phản hồi</summary><form><label>Phản hồi<textarea name="body" required maxlength="2000" rows="3"></textarea></label><button class="p">Gửi phản hồi</button><p role="status"></p></form></details><button class="resolve">${r.status==='open'?'Đánh dấu đã xử lý':'Mở lại'}</button><button class="history">Xem phản hồi đã gửi</button>`;
      const form=card.querySelector('form');form.onsubmit=async e=>{e.preventDefault();const b=form.querySelector('button');b.disabled=true;try{await post('admin/reply',{id:r.id,body:form.elements.body.value});form.reset();form.querySelector('[role=status]').textContent='Đã gửi phản hồi.';}catch(e){form.closest('details').open=true;form.querySelector('[role=status]').textContent=e.message;}finally{b.disabled=false;}};
      card.querySelector('.resolve').onclick=async()=>{try{await post('admin/resolve',{id:r.id,status:r.status==='open'?'resolved':'open'});if(current())await adminInbox(offset);}catch(e){form.closest('details').open=true;form.querySelector('[role=status]').textContent=e.message;}};
      card.querySelector('.history').onclick=async()=>{try{const t=await apiRequest('admin/thread?id='+r.id);card.querySelector('.thread').innerHTML=t.rows.filter(x=>x.kind==='reply').map(x=>`<p>Admin · ${date(x.created_at)}: ${esc(x.body)}</p>`).join('')||'<p>Chưa có phản hồi.</p>';}catch(e){form.closest('details').open=true;form.querySelector('[role=status]').textContent=e.message;}};
      content.append(card);
    });if(!d.rows.length)content.insertAdjacentHTML('beforeend','<p class="admin-empty">Chưa có tin nhắn hoặc báo cáo.</p>');adminPager(offset,d.totals.total,adminInbox);
  }catch(e){if(current())error(e);}
 }

 async function adminDevices(offset=0,query='',guestsOnly=false){
  const current=start({offset,query,guestsOnly});
  try{
   const d=await apiRequest('admin/devices?guests='+(guestsOnly?'1':'0')+'&offset='+offset+'&q='+encodeURIComponent(query));if(!current())return;
   content.innerHTML=metrics([['Thiết bị',d.totals.total],['Hoạt động gần đây',d.totals.online],['Khách',d.totals.guests],['Phiên truy cập',d.totals.visits]])+`<form class="admin-search" id="device-search"><input type="search" aria-label="Tìm theo ID thiết bị" name="query" value="${esc(query)}" maxlength="36" placeholder="Nhập ID hoặc phần đầu ID"><button class="p">Tìm kiếm</button><button type="button" id="guest-only" aria-pressed="${guestsOnly}">Chỉ xem khách</button><button type="button" id="devices-refresh">Làm mới</button></form><details class="admin-help"><summary>Cách tính thiết bị và phiên truy cập</summary><p>Mỗi ID đại diện cho một trình duyệt trên một địa chỉ web. Đổi trình duyệt, xóa cookie hoặc dùng ẩn danh có thể tạo ID mới. Loại thiết bị được ước lượng. Hoạt động gần đây tính trong 3 phút. Sau 30 phút không hoạt động, lần truy cập tiếp theo được tính là phiên mới.</p></details><div class="device-grid"></div>`;
   content.querySelector('#device-search').onsubmit=e=>{e.preventDefault();void adminDevices(0,e.target.elements.query.value.trim(),guestsOnly)};
   const back=()=>adminDevices(offset,query,guestsOnly);
   content.querySelector('#devices-refresh').onclick=back;
   content.querySelector('#guest-only').onclick=()=>adminDevices(0,content.querySelector('#device-search input').value.trim(),!guestsOnly);
   for(const r of d.rows){
    const card=document.createElement('article');card.className='device-card';
    const online=r.last_seen>=d.serverTime-180000;
    card.innerHTML=`<div class="device-title"><b>${esc(r.kind)}</b><span class="admin-state ${online?'':'offline'}">${online?'Đang hoạt động':'Ngoại tuyến'}</span></div>
     <small>${esc(r.browser)} · ${esc(r.os)} · ${r.visits} phiên</small>
     <p>${r.user_id?esc(r.display_name||r.email||'Tài khoản'):'Khách chưa đăng nhập'}</p>
     <div class="device-id">
       <small>ID người dùng</small><code>${esc(r.user_id||r.rankingName||'Khách')}</code>
       ${r.user_id&&r.rankingName?'<small>Mã xếp hạng</small><code>'+esc(r.rankingName)+'</code>':''}
       <small>ID thiết bị</small><code>${esc(r.id)}</code>
     </div><small>${esc(r.hostname)}</small>
     <dl><dt>Gần nhất</dt><dd>${date(r.last_seen)}</dd><dt>Đầu tiên</dt><dd>${date(r.first_seen)}</dd></dl>`;
    const btn=document.createElement('button');
    btn.className='device-progress';
    btn.textContent=r.user_id?'Xem tiến độ tài khoản':'Xem tiến độ khách';
    btn.onclick=()=>showDetail(r.user_id||r.id,!r.user_id);
    card.append(btn);
    content.querySelector('.device-grid').append(card);
   }
   if(!d.rows.length)content.insertAdjacentHTML('beforeend','<p>Chưa có thiết bị phù hợp.</p>');adminPager(offset,guestsOnly?d.totals.guests:d.totals.total,n=>adminDevices(n,query,guestsOnly));
  }catch(e){if(current())error(e);}
 }

 async function adminGuestProgress(id){
  const current=start();
  content.innerHTML=`<button id="admin-return">← ${active===2?'Danh sách thiết bị':'Danh sách người học'}</button><div id="guest-details" role="status">Đang tải tiến độ…</div>`;
  content.querySelector('#admin-return').onclick=()=>history.back();

  const details=content.querySelector('#guest-details');
  try{
   const {device,subjects}=await apiRequest('admin/guest-progress?deviceId='+encodeURIComponent(id));
   if(!current())return;
   const all=subjects.flatMap(s=>s.questions);
   const correct=all.filter(q=>q.correct).length;
   const studied=subjects.filter(s=>s.questions.length);
   details.innerHTML=`<section class="admin-detail">
    <h3>${esc(device.rankingName)} · Khách</h3>
    <small>${esc(device.kind)} · ${esc(device.browser)} · ${esc(device.os)}</small>
    <p class="device-id">ID thiết bị ${esc(device.id)}</p>
    <small>${esc(device.hostname)} · Truy cập gần nhất ${date(device.last_seen)}</small>
    ${device.updated_at?`<small>Tiến độ cập nhật ${date(device.updated_at)}</small>`:''}
    </section>`;
   if(!all.length){
    details.insertAdjacentHTML('beforeend',`<p class="admin-empty">${device.updated_at?'Chưa ghi nhận câu đã làm trong bộ đề của web.':'Thiết bị này chưa gửi tiến độ khách.'}</p>`);
    return;
   }
   details.insertAdjacentHTML('beforeend',metrics([['Môn đã học',studied.length],['Câu đã làm',all.length],['Từng đúng',correct],['Chưa từng đúng',all.length-correct]])+
    '<p class="mut">Mỗi câu tính một lần trên trình duyệt này. Từng đúng nghĩa là đã trả lời đúng ít nhất một lần. Chọn môn để xem từng câu.</p>');
   subjects.sort((a,b)=>b.questions.length-a.questions.length);
   for(const {subject,total,questions} of subjects){
    const count=questions.length,ok=questions.filter(q=>q.correct).length;
    const group=document.createElement(count?'details':'section');
    group.className='guest-subject';
    const tag=count?'summary':'div';
    group.innerHTML=`<${tag}><b>${esc(subject)}</b>
     <span>Đã làm ${count}/${total} câu · Từng đúng ${ok} · Chưa từng đúng ${count-ok}</span>
     <div class="prog"><i style="width:${100*count/total}%"></i></div></${tag}>`;
    if(count)group.ontoggle=()=>{
     if(!group.open||group.querySelector('.guest-questions'))return;
     const rows=questions.map(item=>({...item,q:questionLookup(item.id)}));
     rows.sort((a,b)=>(a.q?.ch??0)-(b.q?.ch??0)||(a.q?.no??0)-(b.q?.no??0));
     const list=document.createElement('div');list.className='guest-questions';
     for(const {id,correct,q} of rows){
      const row=document.createElement('div');
      const label=q?q.sub.chs[q.ch].n.split(' – ')[0]+' · Câu '+q.no:id;
      row.innerHTML=`<span>${esc(label)}</span><strong class="${correct?'ever':'never'}">${correct?'Từng đúng':'Chưa từng đúng'}</strong>`;
      list.append(row);
     }
     group.append(list);
    };
    details.append(group);
   }
  }catch(e){if(current())details.textContent=e.message;}
 }
}
