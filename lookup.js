import {answerIndices,answerLabel} from './answers.js';
import {icon,subjectIcon} from './study.js';

// Keep the original text for display. Compatibility decomposition also maps H₂O to H2O.
const normalize=value=>String(value).normalize('NFKD').toLowerCase()
  .replace(/\p{M}/gu,'').replace(/đ/g,'d').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const indexes=new WeakMap();

export function buildIndex(subjects){
  const rows=[];
  for(const {id,title,d} of subjects){
    const groups=new Map();
    function add(q,chapter,no,ungraded){
      const row={
        subject:id,title,chapter:q.lesson||chapter,no:q.sourceNo??no,
        question:q, text:normalize(q.q),
        answers:ungraded?[]:answerIndices(q.answer,q.options.length)
      };
      rows.push(row);
      const stem=String(q.q).trim();
      if(!groups.has(stem))groups.set(stem,[]);
      groups.get(stem).push(row);
    }
    for(const chapter of d.chapters){
      chapter.questions.forEach((q,i)=>add(q,chapter.name,i+1,false));
    }
    if(Array.isArray(d.reviewQuestions)){
      for(const q of d.reviewQuestions)if(q?.q&&Array.isArray(q.options))add(q,'',null,true);
    }
    // Equal stems in one subject can have different choices and different answer keys.
    for(const group of groups.values()){
      if(group.length<2)continue;
      const keys=group.map(row=>JSON.stringify(row.question.options));
      const options=[...new Set(keys)];
      if(options.length>1)group.forEach((row,i)=>{
        row.variant=`${options.indexOf(keys[i])+1}/${options.length}`;
      });
    }
  }
  return rows;
}

export function findQuestions(index,query,subject=''){
  const phrase=normalize(query);
  if(!phrase)return [];
  const terms=[...new Set(phrase.split(' '))];
  const groups=[[],[],[],[],[]];
  for(const row of index){
    if(subject&&row.subject!==subject)continue;
    const text=row.text;
    if(text===phrase)groups[0].push(row);
    else if((' '+text+' ').includes(' '+phrase+' '))groups[1].push(row);
    else if(terms.every(term=>text.includes(term))){
      const words=new Set(text.split(' '));
      const whole=terms.every(term=>words.has(term));
      groups[whole?2:text.includes(phrase)?3:4].push(row);
    }
  }
  return groups.flat();
}

// Mark only text nodes, preserving superscripts and escaped content from imported files.
function highlight(el,terms){
  const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
  const nodes=[];
  while(walker.nextNode())nodes.push(walker.currentNode);
  for(const node of nodes){
    const parts=node.data.split(/([\p{L}\p{M}\p{N}]+)/u);
    node.replaceWith(...parts.map((part,i)=>{
      if(i%2===0)return part;
      const word=normalize(part);
      if(!terms.some(t=>word===t||(t.length>=3&&word.includes(t))))return part;
      const mark=document.createElement('mark');
      mark.textContent=part;
      return mark;
    }));
  }
}

export function mountLookup(host,subjects,{esc,formula}){
  // Rebuilding the course list (including manual imports) creates a new array.
  if(!indexes.has(subjects))indexes.set(subjects,buildIndex(subjects));
  const index=indexes.get(subjects);
  const count=n=>n.toLocaleString('vi-VN');
  const batch=10;
  host.innerHTML=`
    <div class="lookup-heading">
      <h1 id="lookup-title">Tra cứu câu hỏi</h1>
      <span>${count(index.length)} câu hỏi · ${subjects.length} môn</span>
    </div>
    <form role="search" class="lookup-form">
      <div class="lookup-field">
        ${icon('search')}
        <input id="lookup-query" type="search" placeholder="Nhập vài từ trong câu hỏi…" aria-label="Tìm trong nội dung câu hỏi" autocomplete="off" spellcheck="false" enterkeyhint="search">
        <button type="button" aria-label="Xóa từ khóa" hidden>${icon('x')}</button>
      </div>
      <select id="lookup-subject" aria-label="Lọc theo môn học">
        <option value="">Tất cả môn học</option>
        ${subjects.map(s=>`<option value="${esc(s.id)}">${esc(s.title)}</option>`).join('')}
      </select>
    </form>
    <p role="status" class="lookup-status"></p>
    <div class="lookup-examples" hidden></div>
    <div class="lookup-results"></div>
    <button class="lookup-more" hidden>Xem thêm</button>`;
  const form=host.querySelector('form'),input=form.querySelector('input'),filter=form.querySelector('select');
  const clear=form.querySelector('button'),status=host.querySelector('[role=status]');
  const examples=host.querySelector('.lookup-examples');
  const results=host.querySelector('.lookup-results'),more=host.querySelector('.lookup-more');
  const saved=history.state?.lookup;
  input.value=saved?.query||'';
  if(subjects.some(s=>s.id===saved?.subject))filter.value=saved.subject;
  let matches=[],terms=[],shown=0,timer;

  for(const text of ['Nguyên tử','Vi khuẩn đường ruột','Tế bào nhân sơ']){
    const phrase=normalize(text);
    if(!index.some(item=>item.text.includes(phrase)))continue;
    const b=document.createElement('button');
    b.type='button';
    b.textContent=text;
    b.onclick=()=>{input.value=text;search();};
    examples.append(b);
  }

  function appendBatch(){
    const items=matches.slice(shown,shown+batch);
    for(const {title,subject,chapter,no,variant,answers,question:q} of items){
      const card=document.createElement('article');
      card.className='lookup-result';
      const source=[chapter,no!=null?`Câu ${no}`:''].filter(Boolean).join(' · ');
      const review=!answers.length||q.needsTextbookReview;
      card.innerHTML=`
        <div class="lookup-source"><b>${subjectIcon(subject)}${esc(title)}</b><span>${esc(source)}</span></div>
        <h2>${formula(q.q)}</h2>
        ${variant?`<p class="lookup-variant">Bộ lựa chọn ${variant} · Đối chiếu với đề của bạn.</p>`:''}
        <ol>${q.options.map((option,i)=>{
          const correct=answers.includes(i);
          return `<li${correct?' class="lookup-correct"':''}><b>${'ABCDEF'[i]}.</b><span>${formula(option)}</span>${correct?icon('check'):''}</li>`;
        }).join('')}</ol>
        ${answers.length?`<p class="lookup-answer">${review?'Đáp án tham khảo':'Đáp án đúng'} <strong>${answerLabel(answers)}</strong></p>`:''}
        ${review?`<p class="lookup-review">${answers.length?'Cần đối chiếu giáo trình.':'Chưa có đáp án xác nhận. Cần đối chiếu giáo trình.'}</p>`:''}
        ${q.explain?`<details><summary>Giải thích</summary><div>${formula(q.explain)}</div></details>`:''}`;
      highlight(card.querySelector('h2'),terms);
      results.append(card);
    }
    shown+=items.length;
    more.hidden=shown>=matches.length;
    more.textContent=`Xem thêm ${Math.min(batch,matches.length-shown)} câu`;
  }

  function search(){
    clearTimeout(timer);
    if(!host.isConnected)return;
    const query=input.value,subject=filter.value;
    history.replaceState({...history.state,lookup:{query,subject}},'');
    results.replaceChildren();
    clear.hidden=!query;
    more.hidden=true;
    examples.hidden=!!(query.trim()||subject||!examples.childElementCount);
    if(!query.trim()){
      status.textContent='Có thể gõ không dấu và nhập các từ theo thứ tự bất kỳ.';
      return;
    }
    matches=findQuestions(index,query,subject);
    terms=normalize(query).split(' ');
    shown=0;
    if(!matches.length){
      status.textContent='Không tìm thấy câu hỏi. Thử bớt từ khóa hoặc đổi môn học.';
      return;
    }
    status.textContent=`Tìm thấy ${count(matches.length)} câu hỏi`;
    appendBatch();
  }
  input.oninput=()=>{clearTimeout(timer);timer=setTimeout(search,100);};
  form.onsubmit=e=>{e.preventDefault();search();input.blur();};
  filter.onchange=search;
  clear.onclick=()=>{input.value='';search();input.focus();};
  more.onclick=appendBatch;
  search();
  input.focus({preventScroll:true});
}
