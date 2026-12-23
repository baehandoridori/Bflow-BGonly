import { preview, Stage } from './scenes.ts';
import { sheet } from './kit.ts';
const IDS = ['shalala', 'rough', 'papers', 'ink', 'fire', 'holy', 'stink', 'error'], KINDS = ['trail', 'ball', 'jet', 'aura'];
const HEX = { shalala: '#ffc9e8', rough: '#c3d4f7', papers: '#f1ead8', ink: '#37343f', fire: '#ff7a24', holy: '#ffe08a', stink: '#b9e02e', error: '#1f6fe0' };
const floors = ['grass', 'road', 'wood', 'sand', 'road', 'grass', 'wood', 'sand'];
let shown = [];
const w = window as any;
/** 여러 그림을 한 장에: ids × kinds. */
w.__sheet = (ids = IDS, kinds = KINDS, scale = 3, floor = '') => {
  document.body.textContent = ''; document.body.style.cssText = 'margin:0;background:#0F1117;display:grid;gap:6px;padding:6px;justify-content:start;grid-template-columns:repeat(' + kinds.length + ',max-content)';
  shown = ids.flatMap((id, i) => kinds.map((k) => { const s = preview(k, id, (floor || floors[i]) as any, HEX[id]); const c = document.createElement('canvas'); const k2 = Math.round((160 * scale) / s.w); c.width = s.w * k2; c.height = s.h * k2; document.body.append(c); return { s, c, k2, low: sheet(s.w, s.h) }; }));
  w.__run(0);
};
w.__stage = (worn, floor = 'wood', scale = 4) => { document.body.textContent = ''; document.body.style.cssText = 'margin:0;background:#0F1117'; const s = new Stage(worn); s.floor = floor; w.stage = s; const c = document.createElement('canvas'); c.width = s.w * scale; c.height = s.h * scale; document.body.append(c); shown = [{ s, c, k2: scale, low: sheet(s.w, s.h) }]; w.__run(0); };
w.__run = (n) => { for (const o of shown) { for (let i = 0; i < n; i++) o.s.step(); o.low.clearRect(0, 0, o.s.w, o.s.h); o.s.draw(o.low); const g = o.c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(o.low.canvas, 0, 0, o.c.width, o.c.height); } return shown.length; };
w.__cost = (n = 240) => shown.map((o) => { const a = performance.now(); for (let i = 0; i < n; i++) o.s.step(); const b = performance.now(); for (let i = 0; i < 60; i++) o.s.draw(o.low); return [((b - a) / n).toFixed(3), ((performance.now() - b) / 60).toFixed(3)]; });
/** 한 가지를 시간차로 늘어놓는다. */
w.__fan = (kind, ids, offs, scale = 3, floor = '') => {
  w.__sheet([], [], scale); document.body.style.gridTemplateColumns = 'repeat(' + offs.length + ',max-content)';
  shown = ids.flatMap((id) => offs.map((n) => { const s = preview(kind, id, (floor || floors[IDS.indexOf(id)]) as any, HEX[id]); for (let i = 0; i < n; i++) s.step(); const c = document.createElement('canvas'), k2 = Math.round((160 * scale) / s.w); c.width = s.w * k2; c.height = s.h * k2; document.body.append(c); return { s, c, k2, low: sheet(s.w, s.h) }; }));
  w.__run(0);
};
/** 판 여덟 개를 세트마다 하나씩. */
w.__stages = (n, scale = 2, order = IDS) => { document.body.textContent = ''; document.body.style.cssText = 'margin:0;background:#0F1117;display:grid;gap:4px;justify-content:start;grid-template-columns:repeat(3,max-content)'; shown = order.map((id, i) => { const s = new Stage({ trail: id, ball: id, jet: id, aura: id }); s.floor = floors[IDS.indexOf(id)] ?? 'wood'; const c = document.createElement('canvas'); c.width = s.w * scale; c.height = s.h * scale; document.body.append(c); for (let k = 0; k < n; k++) s.step(); return { s, c, k2: scale, low: sheet(s.w, s.h) }; }); w.__run(0); };
