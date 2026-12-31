import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {subjectIcon} from '../study.js';

const base='https://tronghieu.pages.dev';
const brand='Góc ôn tập Cao đẳng Y tế Hà Tĩnh';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const slug=s=>String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'mon';
const files=JSON.parse(await readFile('mon-hoc/danh-sach.json','utf8'));
const courses=await Promise.all(files.map(async file=>{
 const {subject,title,chapters}=JSON.parse(await readFile('mon-hoc/'+file,'utf8'));
 const id=slug(subject||title),total=chapters.reduce((n,c)=>n+c.questions.length,0);
 return {title:esc(title),chapters,id,total,path:'/on-tap/'+id+'/'};
}));
const index=await readFile('index.html','utf8');
const links=courses.map(c=>`<li>${subjectIcon(c.id)}<b><a href="${c.path}">${c.title}</a></b><span>${c.total} câu luyện tập</span></li>`).join('');
await writeFile('dist/index.html',index.replace('<li>Đang tải danh sách môn…</li>',()=>links));
for(const c of courses){
 const title=`Trắc nghiệm ${c.title} – ${brand}`;
 const intro=`Ôn ${c.title} với ${c.total} câu trắc nghiệm dành cho sinh viên Cao đẳng Y tế Hà Tĩnh. Chọn bài để luyện tập hoặc thi thử có hẹn giờ. Xem đáp án sau khi nộp bài.`;
 const url=base+c.path;
 const html=`<!doctype html>
<html lang="vi"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><meta name="description" content="${intro}">
<link rel="canonical" href="${url}"><link rel="icon" href="/icon.svg">
<meta property="og:title" content="${title}"><meta property="og:description" content="${intro}">
<meta property="og:url" content="${url}"><meta property="og:site_name" content="${brand}">
<meta property="og:type" content="website"><meta property="og:locale" content="vi_VN">
<link rel="stylesheet" href="/fonts/type.css">
<style>
*{box-sizing:border-box}body{font:16px/1.65 "Be Vietnam Pro",sans-serif;color:#173630;background:#f2f7f5;margin:0}
main{max-width:800px;margin:auto;padding:32px 18px 70px}a{color:#096c5b;text-underline-offset:4px}
section{background:white;border-radius:22px;border:1px solid #dce6e1;padding:clamp(18px,4vw,36px);margin:20px 0}
h1,h2{line-height:1.3;margin-top:0}h1{font-size:clamp(26px,5vw,38px)}h2{font-size:21px}
ul{list-style:none;margin:0;padding:0}li{padding:12px 0;border-top:1px solid #dce6e1;display:flex;gap:12px;justify-content:space-between}
span{white-space:nowrap}small,span{color:#506762}nav{display:flex;gap:10px 20px;flex-wrap:wrap;margin:18px 0}
.start{background:#096c5b;border-radius:14px;display:inline-block;padding:12px 20px;color:white;font-weight:600;text-decoration:none}
.need-login{display:inline-block;margin:14px 0 24px;padding:10px 14px;border:1px solid #e3a93a;border-radius:12px;background:#fff3d9}
</style></head><body><main>
<a href="/">← ${brand}</a>
<section><h1>Trắc nghiệm ${c.title}</h1><p>${intro}</p>
<a class="start" href="/?mon=${c.id}">Vào ôn ${c.title} →</a>
<p class="need-login"><b>Bắt buộc đăng nhập để làm bài.</b> Dùng tài khoản Google, miễn phí.</p>
<h2>Nội dung ôn tập</h2><ul>${c.chapters.map(ch=>`<li>${esc(ch.name)}<span>${ch.questions.length} câu</span></li>`).join('')}</ul></section>
<h2>Các môn khác</h2><nav>${courses.filter(x=>x!==c).map(x=>`<a href="${x.path}">${x.title}</a>`).join('')}</nav>
<small>Trang ôn tập độc lập. Hãy đối chiếu đáp án với giáo trình của bạn. <a href="/privacy.html">Quyền riêng tư</a></small>
</main></body></html>`;
 await mkdir('dist'+c.path,{recursive:true});
 await writeFile('dist'+c.path+'index.html',html);
}
await writeFile('dist/robots.txt',`User-agent: *
Allow: /
Disallow: /api/
Sitemap: ${base}/sitemap.xml
`);
await writeFile('dist/sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['/',...courses.map(c=>c.path)].map(path=>`<url><loc>${base}${path}</loc></url>`).join('\n')}
</urlset>`);
