// Offline aquarium with an optional simulated visitor. No access to the real office.
// Deliberately excludes vite.config.ts, Electron, the B flow auth store and all app credentials.
import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const target = resolve('.local/habitat');
await mkdir(target, { recursive: true });
const { outputFiles } = await build({
  stdin: {
    contents: `
      import { createRoot } from 'react-dom/client';
      import Habitat from './src/features/habitat/Habitat';
      import AquariumWalk from './src/features/office/ui/AquariumWalk';
      const guest = location.hash.includes('guest');
      const walk = location.hash.includes('walk');
      const nickname = guest ? '나루' : '하루';
      createRoot(document.getElementById('root')).render(
        <Habitat preview userId={guest ? 'demo-guest' : 'demo'} name={nickname}
          WalkPanel={AquariumWalk} startWalking={walk} together={walk || location.hash.includes('team')} />
      );`,
    loader: 'tsx', resolveDir: process.cwd(),
  },
  define: { 'process.env.NODE_ENV': '"production"' },
  jsx: 'automatic', bundle: true, platform: 'browser', format: 'iife',
  write: false, outfile: 'demo.js', target: 'es2020', minify: true, legalComments: 'inline',
});
const js = outputFiles.find(file => file.path.endsWith('.js')).text;
const css = outputFiles.find(file => file.path.endsWith('.css')).text;
const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:">
<title>사무실 수족관 · B flow 체험판</title><style>body{margin:0;background:#111823}${css}</style></head>
<body><div id="root"></div><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
const file = resolve(target, 'Bflow-Habitat.html');
await writeFile(file, html);
console.info(file);
