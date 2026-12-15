import {selected} from './answers.js';

// Navigation uses the order in this attempt, including shuffled exams and duels.
export function questionMap(host, cards, answerAt, multipleAt, options={}) {
  const root=document.createElement('section');
  root.className='question-map';
  root.setAttribute('aria-label','Kiểm tra câu trả lời');
  root.innerHTML='<div class="map-controls"><button type="button" data-filter="todo"></button><button type="button" data-filter="all"></button></div><div class="map-panel" hidden><div class="map-key"><span>Chưa làm</span><span>Đã chọn</span><span hidden>Chỉ chọn 1 ở câu nhiều đáp án</span></div><div class="map-grid"></div></div>';
  host.append(root);
  const panel=root.querySelector('.map-panel'),grid=root.querySelector('.map-grid');
  const [todo,all]=root.querySelectorAll('[data-filter]');
  const keys=root.querySelectorAll('.map-key span');
  let filter=options.expanded?.()?'all':'',states=[];
  function render(){
    panel.hidden=!filter;
    for(const b of [todo,all])b.setAttribute('aria-expanded',String(b.dataset.filter===filter));
    if(!filter)return;
    grid.replaceChildren();
    states.forEach((state,i)=>{
      if(filter==='todo'&&state===1)return;
      const button=document.createElement('button');
      button.type='button';button.className='map-cell state-'+state;
      button.textContent=i+1;
      if(options.starred?.(i)){button.classList.add('flagged');button.title='Đã đánh dấu';}
      if(options.active?.()===i)button.setAttribute('aria-current','step');
      button.setAttribute('aria-label','Câu '+(i+1)+' · '+keys[state].textContent+(options.starred?.(i)?' · Đã đánh dấu':''));
      button.onclick=()=>{
        if(!options.expanded?.())filter='';
        render();
        if(options.jump){options.jump(i);return}
        const card=cards[i];card.tabIndex=-1;
        card.focus({preventScroll:true});card.scrollIntoView({block:'start'});
      };
      grid.append(button);
    });
    if(!grid.childElementCount)grid.textContent='Bạn đã chọn đáp án cho tất cả các câu.';
  }
  function update(){
    let blank=0,partial=0;
    states=Array.from(cards,(_,i)=>{
      const n=selected(answerAt(i)).length;
      if(!n){blank++;return 0;}
      if(multipleAt(i)&&n===1){partial++;return 2;}
      return 1;
    });
    keys[2].hidden=!partial;
    todo.textContent='Chưa làm · '+blank+(partial?' | Xem lại · '+partial:'');
    all.textContent='Tất cả · '+cards.length;
    todo.classList.toggle('complete',!blank&&!partial);
    render();
  }
  for(const button of [todo,all])button.onclick=()=>{
    filter=filter===button.dataset.filter?'':button.dataset.filter;
    render();grid.scrollTop=0;
  };
  root.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&filter){e.preventDefault();e.stopPropagation();const b=filter==='all'?all:todo;filter='';render();b.focus();}
  });
  update.layout=()=>{filter=options.expanded?.()?'all':'';render()};
  update();
  return update;
}
