import { mkdir, cp, copyFile, readFile, writeFile, readdir } from 'node:fs/promises';
import {createHash} from 'node:crypto';
// Explicit allowlist: never publish backend source, credentials, or dependencies.
await mkdir('dist', { recursive: true });
const files=['index.html', 'interface.css', 'study.css', 'study.js', 'lookup.js', 'flashcards.js', 'flashcard-decks.js', 'flashcard-images.js', 'attempt.js', 'book.svg', 'cloud.js', 'offline.js', 'progress.js', 'sync-progress.js', 'retention.js', 'sm2.js', 'answers.js', 'question-map.js', 'devices.js', 'community.js', 'chat.js', 'chat.css', 'theme.css', 'icon.svg', 'friends.js', 'game.js', 'avatars.js', 'privacy.html', '_headers'];
for (const file of files) {
  await copyFile(file, `dist/${file}`);
}
// Flashcard pictures are not part of the offline copy below: cards work without them.
for (const dir of ['mon-hoc', 'am-thanh', 'avatars', 'anh-the']) await cp(dir, `dist/${dir}`, { recursive: true });

// Serve only the fonts and icons used by this UI, without remote requests.
const fonts = 'node_modules/@fontsource/be-vietnam-pro';
await mkdir('dist/fonts/files',{recursive:true});
await copyFile(fonts+'/LICENSE','dist/fonts/LICENSE.txt');
let css='';
for(const weight of [400,500,600,700]){
  css+=await readFile(fonts+'/'+weight+'.css','utf8');
  for(const subset of ['vietnamese','latin','latin-ext']){
    const name='be-vietnam-pro-'+subset+'-'+weight+'-normal.woff2';
    await copyFile(fonts+'/files/'+name,'dist/fonts/files/'+name);
  }
}
await writeFile('dist/fonts/type.css',css.replace(/, url\([^)]*\.woff\) format\('woff'\)/g,''));
const lucide='node_modules/lucide-static';
await copyFile(lucide+'/LICENSE','dist/lucide-license.txt');
const names='book-open search chart-no-axes-column users user-round flame settings-2 chevrons-up-down arrow-right shuffle list-ordered rotate-ccw circle-dashed star timer calendar-check pencil-line atom flask-conical dna languages landmark microscope sigma activity chevron-left chevron-right x trophy message-circle swords coins shield-check clock check history grid-2x2 list layers send-horizontal messages-square user-plus user-check lock'.split(' ');
let symbols='';
for(const name of names){
  const file=await readFile(lucide+'/icons/'+name+'.svg','utf8');
  symbols+='<symbol id="'+name+'" viewBox="0 0 24 24">'+file.match(/<svg[^>]*>([\s\S]*?)<\/svg>/)[1]+'</symbol>';
}
await writeFile('dist/icons.svg','<svg xmlns="http://www.w3.org/2000/svg">'+symbols+'</svg>');
await import('./subject-pages.mjs');

// Build a version for the exact public files, including question-only updates.
const template=await readFile('scripts/offline-worker.js','utf8');
const hash=createHash('sha256').update(template);
const assets=files.filter(file=>file!=='_headers').concat('icons.svg','fonts/type.css','mon-hoc/danh-sach.json');
for(const name of JSON.parse(await readFile('dist/mon-hoc/danh-sach.json','utf8')))assets.push('mon-hoc/'+name);
for(const dir of ['avatars','am-thanh','fonts/files']){
  for(const name of await readdir(dir==='fonts/files'?'dist/'+dir:dir)){
    if(/\.(svg|wav|woff2)$/.test(name))assets.push(dir+'/'+name);
  }
}
for(const [,path] of (await readFile('dist/sitemap.xml','utf8')).matchAll(/<loc>https:\/\/[^/]+\/(on-tap\/[^/]+\/)<\/loc>/g)){
  assets.push(path+'index.html');
}
const manifest={};
for(const file of assets.sort()){
  const data=await readFile('dist/'+file);
  const url=('/'+file).replace(/\/index\.html$/,'/').replace(/^\/privacy\.html$/,'/privacy');
  hash.update(url).update(data);
  // Cloudflare may insert analytics in HTML. Verify the other assets byte for byte.
  manifest[encodeURI(url)]=file.endsWith('.html')?null:createHash('sha256').update(data).digest('hex');
}
await writeFile('dist/sw.js',`const version=${JSON.stringify(hash.digest('hex').slice(0,20))};
const manifest=${JSON.stringify(manifest)};
${template}`);
