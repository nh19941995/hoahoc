import {decks} from './flashcard-decks.js';
import {images} from './flashcard-images.js';
import {icon} from './study.js';

// Separate from question progress, scores and cloud backup. 1 = remembered, 0 = not yet.
export const CARDS_KEY='goc-on-tap-the-ghi-nho-v1';

export const deckIdFor=subject=>Object.hasOwn(decks,subject)?subject:null;
export const cardsIn=(deck,group='')=>deck.groups.filter(g=>!group||g.id===group)
  .flatMap(g=>g.cards.map(card=>({...card,group:g.name})));

export function tally(cards,marks){
  const known=cards.filter(c=>marks[c.id]===1).length;
  const again=cards.filter(c=>marks[c.id]===0).length;
  return {known,again,unseen:cards.length-known-again,total:cards.length};
}
export function shuffleFrom(ids,start,random=Math.random){
  const rest=ids.slice(start);
  for(let i=rest.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [rest[i],rest[j]]=[rest[j],rest[i]];
  }
  return [...ids.slice(0,start),...rest];
}
// Start a round. A full round resumes at the first card without a mark.
export function newRound(cards,marks,onlyAgain=false){
  const ids=(onlyAgain?cards.filter(c=>marks[c.id]===0):cards).map(c=>c.id);
  const pos=onlyAgain?0:Math.max(0,ids.findIndex(id=>marks[id]===undefined));
  return {ids,pos,flipped:false};
}

// Reading localStorage itself can throw when a browser blocks it.
export function createStore(storage=()=>localStorage){
  const memory={};
  let failed=false;
  function readAll(){
    try{
      const data=JSON.parse(storage().getItem(CARDS_KEY));
      return data&&typeof data==='object'&&!Array.isArray(data)?data:{};
    }catch{return {};}
  }
  function write(deckId){
    try{
      storage().setItem(CARDS_KEY,JSON.stringify({...readAll(),[deckId]:memory[deckId]}));
      failed=false;
    }catch{failed=true;}
  }
  function marks(deckId){
    if(!memory[deckId]){
      memory[deckId]={};
      const saved=readAll()[deckId];
      if(saved&&typeof saved==='object')for(const card of cardsIn(decks[deckId])){
        if(Object.hasOwn(saved,card.id)&&(saved[card.id]===0||saved[card.id]===1))memory[deckId][card.id]=saved[card.id];
      }
    }
    return memory[deckId];
  }
  return {
    marks,
    get failed(){return failed;},
    mark(deckId,id,known){marks(deckId)[id]=known?1:0;write(deckId);},
    reset(deckId,ids){for(const id of ids)delete marks(deckId)[id];write(deckId);}
  };
}

const store=createStore();
// Keep the current round while cloud sync or navigation redraws the page.
const rounds={};
let controller;

export function flashcardEntry(subject){
  const id=deckIdFor(subject);
  if(!id)return '';
  const {known,total}=tally(cardsIn(decks[id]),store.marks(id));
  return `<button id="open-cards" class="card cards-entry">${icon('layers')}<span><b>Thẻ ghi nhớ</b><span>${total} từ khó · Đã nhớ ${known}</span></span>${icon('arrow-right')}</button>`;
}

export function mountFlashcards(host,subject,{esc,back}){
  controller?.abort();
  controller=new AbortController();
  const deckId=deckIdFor(subject)||Object.keys(decks)[0],deck=decks[deckId];
  const marks=store.marks(deckId);
  const round=rounds[deckId]??={group:'',onlyAgain:false,...newRound(cardsIn(deck),marks)};
  const all=new Map(cardsIn(deck).map(c=>[c.id,c])),pictures=images[deckId]||{};
  host.innerHTML=`
    <div class="lookup-heading">
      <h1 id="cards-title">Thẻ ghi nhớ · ${esc(deck.title)}</h1>
      <button type="button" data-act="back" aria-label="Quay lại môn học">Quay lại</button>
    </div>
    <div class="cards-tools">
      <select aria-label="Lọc theo nhóm từ">
        <option value="">Tất cả ${deck.groups.length} nhóm (${all.size} thẻ)</option>
        ${deck.groups.map(g=>`<option value="${esc(g.id)}">${esc(g.name)} (${g.cards.length} thẻ)</option>`).join('')}
      </select>
    </div>
    <div class="cards-progress">
      <div class="prog"><i></i></div>
      <p></p>
    </div>
    <div class="cards-stage"></div>
    <div class="cards-tools cards-more">
      <button type="button" data-act="again"></button>
      <button type="button" data-act="shuffle">${icon('shuffle')}Xáo thẻ</button>
      <button type="button" data-act="reset"></button>
    </div>
    <p class="cards-live" role="status"></p>
    <p class="cards-error" role="alert" hidden>Trình duyệt không lưu được trạng thái thẻ. Bạn vẫn học được, nhưng kết quả sẽ mất khi tải lại trang.</p>
    <p class="cards-keys">Phím tắt: cách để lật · 1 chưa nhớ · 2 đã nhớ · ← → chuyển thẻ</p>
    <p class="mut">${esc(deck.note)}</p>`;
  const $=selector=>host.querySelector(selector);
  const act=name=>$(`[data-act="${name}"]`);
  const filter=$('select'),stage=$('.cards-stage'),live=$('.cards-live');
  const scope=()=>cardsIn(deck,round.group);
  let armed=false;
  filter.value=round.group;

  function restart(){
    Object.assign(round,newRound(scope(),marks,round.onlyAgain));
    draw();
  }
  function drawTools(){
    const {known,again,unseen,total}=tally(scope(),marks);
    $('.prog i').style.width=(total?known/total*100:0)+'%';
    $('.cards-progress p').textContent=`Đã nhớ ${known}/${total} · Chưa nhớ ${again} · Chưa đánh dấu ${unseen}`;
    act('again').textContent=`Chỉ thẻ chưa nhớ (${again})`;
    act('again').setAttribute('aria-pressed',round.onlyAgain);
    act('again').disabled=!again&&!round.onlyAgain;
    act('shuffle').disabled=round.ids.length-round.pos<2;
    act('reset').textContent=armed?'Bấm lần nữa để xóa đánh dấu':round.group?'Làm lại nhóm này':'Làm lại từ đầu';
    act('reset').disabled=known+again===0;
    $('.cards-error').hidden=!store.failed;
  }
  function draw(focus=false){
    drawTools();
    live.textContent='';
    const card=all.get(round.ids[round.pos]);
    if(!card){drawEnd(focus);return;}
    const mark=marks[card.id],picture=pictures[card.id];
    stage.innerHTML=`
      <div class="cards-meta"><span>Thẻ ${round.pos+1}/${round.ids.length}</span>${mark===undefined?'':`<span>${mark?'Đã nhớ':'Chưa nhớ'}</span>`}</div>
      <button type="button" class="flash-card" data-act="flip">
        <span class="flash-inner">
          <span class="flash-face"><small>${esc(card.group)}</small><strong>${esc(card.front)}</strong><small>Bấm để xem nghĩa</small></span>
          <span class="flash-face flash-back"><small>${esc(card.front)}</small>${picture?`<span class="flash-image"><img src="${esc(picture.file)}" alt="${esc(picture.alt)}" width="${picture.width}" height="${picture.height}" loading="lazy" decoding="async"></span>`:''}<span class="flash-meaning">${esc(card.back)}</span><small>Bấm để lật lại</small></span>
        </span>
      </button>
      ${picture?`<p class="cards-credit">Ảnh: <a href="${esc(picture.source)}" target="_blank" rel="noopener noreferrer">${esc(picture.author)}, Wikimedia Commons</a> · ${picture.licenseUrl?`<a href="${esc(picture.licenseUrl)}" target="_blank" rel="noopener noreferrer">${esc(picture.license)}</a>`:esc(picture.license)} · ${esc(picture.note)}</p>`:''}
      <div class="cards-actions">
        <button type="button" data-act="prev" aria-label="Thẻ trước"${round.pos?'':' disabled'}>${icon('chevron-left')}</button>
        <button type="button" data-act="unknown">${icon('x')}Chưa nhớ</button>
        <button type="button" data-act="known">${icon('check')}Đã nhớ</button>
        <button type="button" data-act="next" aria-label="Thẻ sau">${icon('chevron-right')}</button>
      </div>`;
    // The meaning stays readable when a picture cannot be loaded.
    stage.querySelector('img')?.addEventListener('error',event=>{
      event.target.parentElement.remove();
      $('.cards-credit').remove();
    });
    showSide();
    if(focus)act('flip').focus({preventScroll:true});
  }
  function drawEnd(focus){
    const {known,again,total}=tally(scope(),marks);
    stage.innerHTML=`<div class="card cards-end">
      <h2 tabindex="-1">${known===total?`Bạn đã nhớ cả ${total} thẻ`:'Đã hết lượt thẻ này'}</h2>
      <p>Đã nhớ ${known}/${total} thẻ${again?`, còn ${again} thẻ chưa nhớ`:''}.</p>
      <div class="row">
        ${again?`<button type="button" class="p" data-act="review">Ôn lại ${again} thẻ chưa nhớ</button>`:''}
        <button type="button" data-act="all">Xem lại tất cả thẻ</button>
      </div></div>`;
    if(focus)$('.cards-end h2').focus({preventScroll:true});
  }
  function showSide(){
    const button=act('flip'),[front,back]=button.querySelectorAll('.flash-face');
    button.classList.toggle('flipped',round.flipped);
    front.setAttribute('aria-hidden',round.flipped);
    back.setAttribute('aria-hidden',!round.flipped);
    $('.cards-credit')?.classList.toggle('shown',round.flipped);
  }
  function flip(){
    round.flipped=!round.flipped;
    showSide();
    const card=all.get(round.ids[round.pos]);
    live.textContent=round.flipped?card.back:card.front;
  }
  function move(step){
    const pos=round.pos+step;
    if(pos<0||pos>round.ids.length)return;
    round.pos=pos;round.flipped=false;
    draw(true);
  }
  const actions={
    back,flip,
    prev:()=>move(-1),
    next:()=>move(1),
    known(){store.mark(deckId,round.ids[round.pos],true);move(1);},
    unknown(){store.mark(deckId,round.ids[round.pos],false);move(1);},
    again(){round.onlyAgain=!round.onlyAgain;restart();},
    review(){round.onlyAgain=true;restart();act('flip').focus({preventScroll:true});},
    all(){
      round.onlyAgain=false;
      Object.assign(round,newRound(scope(),marks),{pos:0});
      draw(true);
    },
    shuffle(){
      round.ids=shuffleFrom(round.ids,round.pos);round.flipped=false;
      draw();
      live.textContent='Đã xáo các thẻ còn lại.';
    },
    reset(){
      if(!armed){armed=true;drawTools();return;}
      armed=false;
      store.reset(deckId,scope().map(c=>c.id));
      round.onlyAgain=false;
      restart();
      live.textContent='Đã xóa đánh dấu. Bắt đầu lại từ thẻ đầu tiên.';
    }
  };
  function run(name){
    if(armed&&name!=='reset'){armed=false;drawTools();}
    actions[name]();
  }
  host.addEventListener('click',event=>{
    const button=event.target.closest('[data-act]');
    if(button)run(button.dataset.act);
  });
  filter.onchange=()=>{
    round.group=filter.value;armed=false;
    if(round.onlyAgain&&!tally(scope(),marks).again)round.onlyAgain=false;
    restart();
  };
  document.addEventListener('keydown',event=>{
    if(!host.isConnected){controller.abort();return;}
    if(event.defaultPrevented||event.repeat||event.ctrlKey||event.altKey||event.metaKey)return;
    const target=event.target;
    if(target!==document.body&&!host.contains(target)||target===filter||!act('flip'))return;
    const name={' ':'flip','1':'unknown','2':'known',ArrowLeft:'prev',ArrowRight:'next'}[event.key];
    // A focused button already handles the space bar itself.
    if(!name||name==='flip'&&target.closest('button'))return;
    event.preventDefault();
    run(name);
  },{signal:controller.signal});
  draw();
}
