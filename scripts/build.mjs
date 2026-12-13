import { mkdir, cp, copyFile } from 'node:fs/promises';
// Explicit allowlist: never publish backend source, credentials, or dependencies.
await mkdir('dist', { recursive: true });
for (const file of ['index.html', 'interface.css', 'cloud.js', 'progress.js', 'sm2.js', 'answers.js', 'question-map.js', 'devices.js', 'community.js', 'friends.js', 'game.js', 'avatars.js', 'privacy.html', '_headers']) {
  await copyFile(file, `dist/${file}`);
}
for (const dir of ['mon-hoc', 'am-thanh', 'avatars']) await cp(dir, `dist/${dir}`, { recursive: true });
