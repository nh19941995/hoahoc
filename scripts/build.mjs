import { mkdir, cp, copyFile, readFile, writeFile } from 'node:fs/promises';
// Explicit allowlist: never publish backend source, credentials, or dependencies.
await mkdir('dist', { recursive: true });
for (const file of ['index.html', 'interface.css', 'study.css', 'study.js', 'lookup.js', 'attempt.js', 'book.svg', 'cloud.js', 'progress.js', 'sync-progress.js', 'retention.js', 'sm2.js', 'answers.js', 'question-map.js', 'devices.js', 'community.js', 'chat.js', 'chat.css', 'theme.css', 'icon.svg', 'friends.js', 'game.js', 'avatars.js', 'privacy.html', '_headers']) {
  await copyFile(file, `dist/${file}`);
}
for (const dir of ['mon-hoc', 'am-thanh', 'avatars']) await cp(dir, `dist/${dir}`, { recursive: true });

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
const names='book-open search chart-no-axes-column users user-round flame settings-2 chevrons-up-down arrow-right shuffle list-ordered rotate-ccw circle-dashed star timer calendar-check pencil-line atom flask-conical dna languages landmark sigma activity chevron-left chevron-right x trophy message-circle swords coins shield-check clock check history grid-2x2 list layers send-horizontal messages-square user-plus user-check'.split(' ');
let symbols='';
for(const name of names){
  const file=await readFile(lucide+'/icons/'+name+'.svg','utf8');
  symbols+='<symbol id="'+name+'" viewBox="0 0 24 24">'+file.match(/<svg[^>]*>([\s\S]*?)<\/svg>/)[1]+'</symbol>';
}
await writeFile('dist/icons.svg','<svg xmlns="http://www.w3.org/2000/svg">'+symbols+'</svg>');
await import('./subject-pages.mjs');
