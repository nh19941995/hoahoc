export function icon(id){
  return `<svg class="ui-icon" aria-hidden="true" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"><use href="icons.svg#${id}"/></svg>`;
}
const courses={'hoa-dai-cuong':'flask-conical','xac-suat-thong-ke':'sigma','hoa-sinh':'activity','ly-sinh':'atom','sinh-hoc-di-truyen':'dna','tieng-anh-1':'languages','chinh-tri':'landmark','vi-sinh-ky-sinh-trung':'microscope'};
export const subjectIcon=id=>icon(courses[id]||'book-open');

export function appearance(options){
  const root=document.documentElement;
  root.dataset.theme=['light','dark'].includes(options.theme)?options.theme:'auto';
  root.style.setProperty('--question-size',(Math.max(16,Math.min(28,Number(options.size)||22)))+'px');
}
export function appearancePanel(options,onChange){
  const section=document.createElement('section');
  section.innerHTML=`<h2>Giao diện</h2><div class="card preferences">
    <label>Chủ đề<select name="theme"><option value="auto">Theo thiết bị</option><option value="light">Sáng</option><option value="dark">Tối</option></select></label>
    <label>Hiển thị câu hỏi<select name="layout"><option value="scroll">Cuộn liên tục</option><option value="single">Từng câu</option></select></label>
    <label>Cỡ chữ câu hỏi <output></output><input type="range" name="size" min="16" max="28"></label>
    <p class="q">Câu hỏi sẽ hiển thị ở cỡ chữ này.</p></div>`;
  const {theme='auto',layout='scroll',size=22}=options;
  const output=section.querySelector('output');
  for(const control of section.querySelectorAll('[name]')){
    control.value={theme,layout,size}[control.name];
    control.oninput=()=>{
      const value=control.type==='range'?+control.value:control.value;
      if(control.name==='size')output.value=value+' px';
      onChange(control.name,value);
    };
  }
  output.value=size+' px';
  return section;
}
export function navigation(current,isAdmin=false){
  // Flashcards belong to a course, so they sit under the home destination.
  if(current==='cards')current='study';
  const items=[['study','book-open','Trang chủ'],['stats','chart-no-axes-column','Tiến độ'],['ranking','trophy','Xếp hạng'],['lookup','search','Tra cứu'],['social','users','Cộng đồng'],['account','user-round','Cá nhân']];
  if(isAdmin)items.push(['admin','shield-check','Quản trị']);
  return `<nav class="site-nav" aria-label="Điều hướng chính">`+
    items.map(([key,symbol,label])=>`<button data-tab="${key}"${key===current?' aria-current="page"':''}${key==="ranking"?' aria-label="Bảng xếp hạng"':''}>${icon(symbol)}${label}</button>`).join('')+'</nav>';
}
export function bindNav(root,open){
  root.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>open(b.dataset.tab));
}
export function activity(history,now=new Date()){
  // Interpret the existing submission timestamps in the learner's local timezone.
  const cursor=new Date(now.getFullYear(),now.getMonth(),now.getDate(),12);
  const start=+cursor;
  cursor.setDate(cursor.getDate()-77-(cursor.getDay()+6)%7);
  const counts=new Map();
  for(const item of history){
    const day=new Date(item.t).toDateString();
    counts.set(day,(counts.get(day)||0)+1);
  }
  let cells='',days=0,attempts=0;
  for(let i=0;i<84;i++){
    const n=counts.get(cursor.toDateString())||0;
    if(+cursor<=start){
      if(n)days++;
      attempts+=n;
      const label=cursor.toLocaleDateString('vi-VN')+' · '+n+' bài';
      cells+=`<button type="button" data-intensity="${Math.min(4,n)}" aria-label="${label}" title="${label}"></button>`;
    }else cells+='<span></span>';
    cursor.setDate(cursor.getDate()+1);
  }
  return `<div class="card activity"><h2>Nhịp học 12 tuần</h2><p>${days} ngày học · ${attempts} bài đã nộp</p>
    <div class="calendar"><div class="week-days" aria-hidden="true"><span>T2</span><span>T4</span><span>T6</span><span>CN</span></div><div class="heatmap">${cells}</div></div>
    <div class="mut" role="status">${history.length>=200?'Tính theo 200 bài gần nhất':'Tất cả môn học'} · Ô đậm hơn khi nộp nhiều bài hơn.</div></div>`;
}
