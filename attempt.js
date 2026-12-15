import {questionMap} from './question-map.js';
import {icon} from './study.js';
import {selected} from './answers.js';

export function closePrompt(){
  const dialog=document.querySelector('#attempt-prompt');
  if(dialog){dialog.close();dialog.remove()}
}
function promptAction(title,text,actions){
  closePrompt();
  const dialog=document.createElement('dialog');
  dialog.id='attempt-prompt';dialog.className='community-dialog';
  dialog.setAttribute('aria-labelledby','prompt-title');
  dialog.innerHTML=`<h2 id="prompt-title">${title}</h2><p>${text}</p><div class="row"></div>`;
  for(const [label,handler,style=''] of actions){
    const b=document.createElement('button');
    b.textContent=label;b.className=style;
    b.onclick=()=>{closePrompt();handler?.()};
    dialog.querySelector('.row').append(b);
  }
  document.body.append(dialog);
  dialog.onclose=()=>dialog.remove();
  dialog.showModal();
}
export function mountAttempt(root,ss,options){
  const cards=[...root.querySelectorAll('.quiz-item')],total=cards.length;
  const wide=matchMedia('(min-width: 940px)');
  const title=root.querySelector('.attempt-title');
  root.classList.add('in-progress');
  title.insertAdjacentHTML('afterbegin',`<button id="back" aria-label="Thoát bài" title="Thoát bài">${icon('x')}</button>`);
  title.insertAdjacentHTML('beforeend',`<div class="attempt-actions">
    <button id="layout"></button>
    ${ss.deadline?'<b id="exam-clock" role="timer" aria-label="Thời gian còn lại"></b>':''}
    <button class="p" id="sub">Nộp bài</button></div>
    <div class="prog"><i id="pg"></i></div>`);
  root.insertAdjacentHTML('beforeend',`<aside class="navigator">
    <div class="nav-caption"><b>Bảng câu hỏi</b><span id="cnt" aria-live="polite"></span></div>
    <div class="map-host"></div>
    <div class="turn-page">
      <button id="prev" aria-label="Câu trước">${icon('chevron-left')}</button>
      <button id="jump-blank">Đến câu trống</button>
      <button id="next" aria-label="Câu sau">${icon('chevron-right')}</button>
    </div>
  </aside>`);
  const get=id=>root.querySelector('#'+id);
  const answer=i=>ss.ans[ss.ids[i]];
  const empty=i=>!selected(answer(i)).length;
  const partial=i=>options.multiple(i)&&selected(answer(i)).length===1;
  const current=()=>ss.index||0;
  const single=()=>root.classList.contains('paged');
  function setPage(index){
    ss.index=index;
    cards.forEach((c,i)=>{c.hidden=single()&&index!==i});
    get('prev').disabled=index===0;
    get('next').disabled=index===total-1;
  }
  function jump(i){
    setPage(i);
    updateMap();
    const target=cards[i];
    target.tabIndex=-1;
    target.focus({preventScroll:true});
    if(single())scrollTo(0,0);
    else target.scrollIntoView({block:'start'});
    const active=root.querySelector('.map-cell[aria-current]');
    if(active&&wide.matches){
      const grid=active.parentElement;
      grid.scrollTop=active.offsetTop-grid.clientHeight/2+active.offsetHeight/2;
    }
  }
  const updateMap=questionMap(root.querySelector('.map-host'),cards,answer,options.multiple,{
    jump,starred:options.starred,active:()=>single()?current():-1,expanded:()=>wide.matches
  });
  function setLayout(value){
    root.classList.toggle('paged',value);
    setPage(current());
    get('layout').innerHTML=icon(value?'list':'layers')+'<span>'+(value?'Cuộn':'Từng câu')+'</span>';
    get('layout').title=value?'Chuyển sang cuộn liên tục':'Xem từng câu';
    get('layout').setAttribute('aria-label',get('layout').title);
  }
  function visibleIndex(){
    const y=title.getBoundingClientRect().bottom+50;
    const i=cards.findIndex(c=>c.getBoundingClientRect().bottom>y);
    return i<0?total-1:i;
  }
  get('layout').onclick=()=>{
    if(!single())ss.index=visibleIndex();
    setLayout(!single());
    options.chooseLayout(single()?'single':'scroll');
    jump(current());
  };
  get('prev').onclick=()=>jump(current()-1);
  get('next').onclick=()=>jump(current()+1);
  function nextBlank(){
    const start=single()?current():visibleIndex();
    for(let step=1;step<=total;step++){
      const i=(start+step)%total;
      if(empty(i)){jump(i);return}
    }
  }
  get('jump-blank').onclick=nextBlank;
  get('back').onclick=()=>promptAction('Thoát bài?', 'Các câu trả lời chưa nộp sẽ mất.',[
    ['Quay lại làm bài',null,'p'],['Thoát bài',options.exit,'danger']
  ]);
  get('sub').onclick=()=>{
    const left=cards.filter((_,i)=>empty(i)).length;
    const check=cards.filter((_,i)=>partial(i)).length;
    if(!left&&!check)return options.submit();
    const text=(left?`Còn ${left} câu trống. Câu bỏ trống được tính là sai. `:'')+
      (check?`Có ${check} câu nhiều đáp án mới chọn một phương án.`:'');
    promptAction('Kiểm tra trước khi nộp',text,[
      [left?'Đến câu trống':'Kiểm tra lại',left?nextBlank:()=>jump(cards.findIndex((_,i)=>partial(i))),'p'],
      ['Vẫn nộp bài',options.submit],['Quay lại']
    ]);
  };
  const count=document.createElement('span');
  count.className='mobile-count';
  title.querySelector('h1').append(count);
  function update(){
    const n=Object.keys(ss.ans).length;
    count.textContent=n+'/'+total+' đã chọn';
    get('pg').style.width=(100*n/total)+'%';
    get('cnt').textContent=`Đã chọn ${n}/${total}`;
    get('jump-blank').disabled=n===total;
    updateMap();
  }
  setLayout(options.single);
  update();
  // Reflow the map when moving between a phone and a wide layout.
  const resize=new ResizeObserver(()=>{
    if(!title.isConnected){resize.disconnect();return}
    root.style.setProperty('--head',title.offsetHeight+'px');
    if(wide.matches!==wasWide){wasWide=wide.matches;updateMap.layout()}
  });
  let wasWide=wide.matches;
  resize.observe(title);
  return update;
}

export function mountReview(root,ss,state){
  const cards=[...root.querySelectorAll('.quiz-item')];
  const score=root.querySelector('.score');
  const latest=state.hist.at(-1);
  const previous=latest&&state.hist.slice(0,-1).reverse().find(h=>h.sub===latest.sub&&h.mode===latest.mode&&h.tot===latest.tot);
  if(previous){
    const delta=latest.ok-previous.ok;
    score.insertAdjacentHTML('afterend',`<p class="mut">Lần trước cùng môn, chế độ và số câu: ${previous.ok}/${previous.tot} · ${delta===0?'Bằng điểm':(delta>0?'Tăng ':'Giảm ')+Math.abs(delta)+' câu đúng'}</p>`);
  }
  const filters=document.createElement('nav');
  filters.className='review-tabs';filters.setAttribute('aria-label','Lọc kết quả');
  root.querySelector('.question-list').before(filters);
  const types=[
    ['all','Tất cả',()=>true],['wrong','Sai',c=>c.classList.contains('bd-bad')],
    ['empty','Bỏ trống',c=>c.classList.contains('bd-na')],['right','Đúng',c=>c.classList.contains('bd-ok')],
    ['star','Có sao',(_,i)=>state.star[ss.ids[i]]]
  ];
  function render(){
    const counts=types.map(([, ,test])=>cards.filter(test).length);
    if(!ss.filter)ss.filter=counts[1]?'wrong':counts[2]?'empty':'all';
    let index=types.findIndex(([key])=>key===ss.filter);
    if(!counts[index]){index=0;ss.filter='all'}
    cards.forEach((c,i)=>{c.hidden=!types[index][2](c,i)});
    filters.replaceChildren();
    types.forEach(([key,label],i)=>{
      const b=document.createElement('button');
      b.textContent=label+' '+counts[i];b.disabled=!counts[i];
      b.setAttribute('aria-pressed',String(i===index));
      b.onclick=()=>{ss.filter=key;render();filters.children[i].focus({preventScroll:true});filters.scrollIntoView({block:'start'})};
      filters.append(b);
    });
  }
  render();
  return render;
}
