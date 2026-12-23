// 설계 확인 — 고양이의 하루 · 친해지는 다섯 사이 · 수첩. 고르는 화면의 장면과 같은 그리개로 그린다.
import { BITS, clamp, lerp, look, mark, pose } from './stage.js';
import { AQUA, TERRACE } from './out.js';

const { sin, cos, abs, PI, floor, min, round } = Math;
const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1), on = (t, a, b) => t >= a && t < b, soft = (k) => k * k * (3 - 2 * k), hop = (k) => 4 * k * (1 - k);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

Object.assign(BITS, {
  mug: { c: { o: '#23324a', a: '#e9eef5', b: '#c2ccd9', c: '#6f4a33' }, d: ['.ooooooo..', 'occccccco.', 'oaaaaaabooo', 'oaaaaaabo.o', 'oaaaaaabo.o', 'oaaaaaabooo', 'oaaaaaabo.', '.ooooooo..'] },
  receipt: { c: { o: '#7c7f92', a: '#f6f6f2', k: '#a9abb8', s: '#d9d9d2' }, d: ['.ooooooo.', 'oaaaaaaao', 'oakkkkaao', 'oaaaaaaao', 'oakkakkao', 'oaaaaaaao', 'oakkkakao', 'oaaaaaaao', 'oasasasao', '.o.o.o.o.'] },
  eraser: { c: { o: '#3b3f57', a: '#f2f2f6', b: '#cfd0dc', p: '#6f8fe0', q: '#5570bd' }, d: ['...oooooo..', '..oaaappppo', '.oaaapppppo', 'oaaapppppqo', 'obbbqqqqqo.', '.ooooooooo.'] },
  clip: { c: { o: '#5b6078', a: '#c9ced9' }, d: ['..ooooo..', '.oaaaaao.', 'oao...oao', 'oa.ooo.ao', 'oaoaaaoao', 'oaoaoaoao', 'oaoaoaoao', 'oao.oaoao', '.o..oaoao', '....oaaao', '.....ooo.'] },
});
export const GIFTS = [['cap', '병뚜껑'], ['feather', '깃털'], ['button', '단추'], ['ball', '털실'], ['receipt', '영수증'], ['leaf', '나뭇잎'], ['eraser', '지우개 조각'], ['clip', '클립']];

const zzz = (s, x, y, z, t, from = 0) => { for (let i = 0; i < 2; i++) { const u = t - from - i * 0.9; if (u > 0) s.emote('z', x, y, z, (u % 1.8) / 1.8, 0.2); } };
const hearts = (s, x, y, z, t, from, n = 3) => { for (let i = 0; i < n; i++) s.emote('heart', x, y, z, (t - from - i * 0.42) / 1.3, [0, 0.5, -0.45][i % 3]); };
const seated = (s, x, z, o = {}) => s.person({ x, z, d: 'D', shadow: false, dy: 8, cut: 41, ...o });
const dim = (s, color) => s.over(() => { s.g.save(); s.g.globalCompositeOperation = 'multiply'; s.g.fillStyle = color; s.g.fillRect(0, 0, s.W, s.H); s.g.restore(); });
/** 두 점 사이를 걷거나 뛴다. */
const go = (s, t, a, b, from, to, z, run = false) => { const k = seg(t, a, b), x = lerp(from, to, k), d = abs(x - from); s.cat({ x, z, d: to > from ? 2 : 6, ...(run ? { m: 'run', t: d * 0.6 } : { m: 'walk', t: d * 2.7 }) }); };

/** [때, 언제부터 언제까지, 하는 일, 장면]. */
export const DAY = [
  ['0시', '0시부터 7시', '소파에서 몸을 말고 잡니다. 가끔 깨서 갑자기 뛰어다닙니다.', {
    T: 6.5, night: 1, cam: { x: 12.5, z: 6.9, y: 0.7, w: 142 },
    play(s, t) { s.cat({ x: 13.3, z: 7.05, y: 0.4, d: 1, m: 'curl', t, shadow: false, dz: 0.4 }); zzz(s, 13.55, 0.85, 7.05, t, 0.4); },
  }],
  ['7시', '7시부터 9시', '기지개를 켜고 방마다 순찰을 돕니다.', {
    T: 7.5, cam: { x: 8.2, z: 8.5, y: 0.6, w: 140 },
    play(s, t) {
      if (t < 2.1) s.cat({ x: 6.4, z: 8.75, d: 2, m: 'stretch', t: 0.2 + t }); else if (t < 5) go(s, t, 2.1, 5, 6.4, 9.6, 8.75);
      else s.cat({ x: 9.6, z: 8.75, d: t < 6.2 ? 1 : 3, m: 'gaze', t, o: { up: 0.24 } });
    },
  }],
  ['9시', '9시부터 10시', '맑은 날에는 테라스에 나가 새를 봅니다.', TERRACE.day],
  ['10시', '10시부터 11시', '책상 사이를 다니며 남의 물건을 건드립니다.', {
    T: 7.6, cam: { x: 8.9, z: 6.1, y: 0.62, w: 116 },
    play(s, t) {
      const BEAT = [[0.8, 0.07], [1.5, 0.07], [3.2, 0.07], [4.4, 0.5]], Y = 0.77, edge = 10.02;
      let x = 9.6, lift = 0, reach = 0; for (const [at, d] of BEAT) { const k = t - at; x += d * soft(seg(k, 0, 0.12)); if (k > -0.32 && k < 0.24) { lift = soft(seg(k, -0.32, -0.12)) * (1 - soft(seg(k, -0.06, 0.14))); reach = soft(seg(k, -0.08, 0)) * (1 - soft(seg(k, 0.08, 0.24))) * (d > 0.1 ? 1.5 : 1); } }
      const f = seg(t, 4.47, 4.86), stare = on(t, 1.85, 2.8) || on(t, 3.5, 4.05) ? 1 : 0;
      if (t < 5) s.cat({ x: 8.98, z: 5.66, y: Y, shadow: false, d: 2, m: 'tap', t, o: { reach, lift, stare }, dz: 0.4 });
      else s.cat({ x: 9.42, z: 5.7, y: Y, shadow: false, d: 2, m: 'peek', t, dz: 0.4 });
      if (f <= 0) s.thing('mug', min(x, edge), Y, 5.74, { dz: 0.5 }); else s.thing('mug', lerp(edge, 10.32, f), Y * (1 - f * f), 5.8, { dz: f < 1 ? 0.5 : 0, shadow: f >= 1 });
      if (on(t, 1.85, 2.8)) s.emote('dots', 8.98, 1.6, 5.66, (t - 1.9) / 0.95);
    },
  }],
  ['11시', '11시부터 12시', '수족관 앞에 앉아 물고기를 봅니다.', AQUA.day],
  ['12시', '12시부터 1시', '먹을 것이 있는 곳에 가서 사람을 올려다봅니다.', {
    T: 6.5, cam: { x: 12.6, z: 1.6, y: 0.95, w: 128 },
    play(s, t) { s.person({ x: 13.7, z: 1.75, d: t < 3.4 ? 'U' : 'L', p: 1 }); s.cat({ x: 12.55, z: 2, d: 2, m: 'gaze', t, o: { up: 0.42 } }); s.emote('dots', 13.7, 1.72, 1.75, (t - 3.7) / 1.8); },
  }],
  ['1시', '1시부터 3시', '낮잠입니다. 제일 높은 곳에 올라가 오래 잡니다.', {
    T: 6.5, cam: { x: 2.6, z: 1.4, y: 1.55, w: 128 },
    play(s, t) { s.cat({ x: 1.42, z: 0.62, y: 2.2, d: 1, m: 'belly', t, shadow: false, dz: 1 }); zzz(s, 1.85, 2.7, 0.62, t, 0.4); },
  }],
  ['3시', '3시부터 5시', '갑자기 뛰어다니고, 제 꼬리를 잡겠다고 돕니다.', {
    T: 7.8, cam: { x: 7.8, z: 8.6, y: 0.55, w: 128 },
    play(s, t) {
      if (t < 1) go(s, t, 0, 1, 4.4, 8, 8.75, true); else if (t < 1.5) s.cat({ x: 8, z: 8.75, d: 1, m: 'wiggle', t });
      else if (t < 4.6) s.cat({ x: 8, z: 8.75, d: 0, m: 'chase', t: t - 1.5, free: true, pitch: 0.7 }); else if (t < 6.4) s.cat({ x: 8, z: 8.75, d: 1, m: 'dizzy', t: t - 4.6 }); else s.cat({ x: 8, z: 8.75, d: 1, m: 'groom', t: t - 6.4 });
    },
  }],
  ['5시', '5시부터 6시', '해가 질 무렵이면 테라스 벤치에 앉아 있습니다.', TERRACE.dusk],
  ['6시', '6시부터 8시', '일하는 사람 옆자리에 앉아 있습니다.', {
    T: 7, cam: { x: 4.2, z: 3.9, y: 0.75, w: 116 },
    play(s, t) {
      s.person({ x: 5, z: 3.5, d: 'D', p: 3, shadow: false, dy: 2 }); s.cat({ x: 3.02, z: 3.55, y: 0.46, shadow: false, d: on(t, 2.4, 5) ? 2 : 0, m: 'gaze', t, o: { up: on(t, 2.4, 5) ? 0.24 : 0.02 } }); s.desk(); hearts(s, 5, 1.72, 3.5, t, 3.4, 2);
    },
  }],
  ['8시', '8시부터 12시', '느려집니다. 식빵을 굽다가 그대로 잠듭니다.', {
    T: 7, cam: { x: 12.4, z: 8.6, y: 0.5, w: 128 },
    play(s, t) { const k = seg(t, 1.2, 3.4); s.cat({ x: 12.3, z: 9, d: 1, m: 'loaf', t: t + 1, o: { awake: 1, eyes: k < 1 ? { open: 1 - k * 0.75, pupil: 0.9 } : { open: 0, style: 'sleep' } } }); if (k >= 1) zzz(s, 12.6, 0.6, 9, t, 3.6); dim(s, '#b7add6'); },
  }],
];

const NEAR = { x: 7.75, z: 8.6, y: 0.62, w: 78 };
/** 하트 하나에서 다섯까지: [이름, 하는 짓, 장면]. */
export const BONDS = [
  ['눈만 마주치는 사이', '손을 뻗으면 슬쩍 물러납니다.', {
    T: 5.2, cam: NEAR, play(s, t) { const back = soft(seg(t, 2.4, 2.9)) - soft(seg(t, 4.4, 5)); s.person({ x: 8.75 - back * 0.1, z: 8.5, d: 'L', p: 0 }); s.cat({ x: 7.2 - back * 0.42, z: 8.8, d: 1, m: 'loaf', t: t + 1, o: { awake: 1, eyes: { open: 1, pupil: 1.02 } }, mod: { earL: { flat: 0.7, turn: 0.4 }, earR: { flat: 0.7, turn: 0.4 } } }); },
  }],
  ['냄새 맡아 본 사이', '쓰다듬어도 가만히 있습니다.', {
    T: 5, cam: NEAR, play(s, t) { s.person({ x: 8.55, z: 8.5, d: 'L', p: 1 }); s.cat({ x: 7.5, z: 8.8, d: 2, m: 'stand', t, mod: { hp: -0.26 + sin(t * 7) * 0.05 * (t % 2.5 < 1.4 ? 1 : 0) } }); },
  }],
  ['선물 물어 오는 사이', '부르면 걸어오고, 소파에 앉으면 무릎에서 잡니다.', {
    T: 5, cam: NEAR, play(s, t) { s.person({ x: 8.65, z: 8.5, d: 'L', p: 2 }); s.cat({ x: 7.2, z: 8.75, d: 2, m: 'gaze', t, o: { up: 0.32 } }); s.thing('feather', 7.95, 0, 8.86, { shadow: true }); s.emote('ask', 8.65, 1.75, 8.5, (t - 1) / 1.5); hearts(s, 8.65, 1.75, 8.5, t, 3, 2); },
  }],
  ['책상에서 자는 사이', '문 앞까지 마중을 나오고, 내 책상에 올라와 잡니다.', {
    T: 6, cam: { x: 5.35, z: 5.8, y: 0.75, w: 78 }, play(s, t) { seated(s, 4.98, 6.5, { p: 3, d: 'U', dy: 6 }); s.chair(6.9); s.cat({ x: 5.72, z: 5.55, y: 0.77, shadow: false, d: 7, m: 'curl', t, dz: 0.2 }); zzz(s, 5.95, 1.2, 5.55, t, 0.5); },
  }],
  ['배 보여 주는 사이', '언제 만져도 배를 보이고, 내려놓아도 곁에 남습니다.', {
    T: 5.4, cam: NEAR, play(s, t) { s.person({ x: 8.7, z: 8.5, d: 'L', p: 4 }); s.cat({ x: 7.3, z: 8.8, d: 2, m: 'belly', t, o: { awake: 1 } }); hearts(s, 7.4, 0.7, 8.8, t, 1, 4); },
  }],
];

/** 하트 다섯 칸. */
function heartRow(c, n, u) { c.width = 5 * 9 * u; c.height = 7 * u; const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); for (let i = 0; i < 5; i++) mark(g, 'heart', i * 9 * u, 0, u, i < n ? 1 : 0.2); }
/** 선물 한 칸. 아직 못 받은 것은 윤곽만. */
function gift(c, name, got, k) {
  const b = BITS[name], w = b.d[0].length, h = b.d.length, u = 3 * k; c.width = c.height = 44 * k; const g = c.getContext('2d'), x0 = round((c.width - w * u) / 2), y0 = round((c.height - h * u) / 2);
  b.d.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '.') return; g.fillStyle = got ? b.c[ch] : '#2b2f40'; g.fillRect(x0 + i * u, y0 + j * u, u, u); }));
}

/** 화면을 짓는다. live 에 보이는 동안 움직일 장면들을 더한다. */
export function buildPlan(live, widen) {
  const $ = (id) => document.getElementById(id);
  const c = $('day'), v = { id: 'day', c, last: -1e9, born: 0, seen: false, now: 0, scene: null };
  const show = (i) => { v.now = i; v.scene = widen(DAY[i][3], c); v.born = 0; v.last = -1e9; for (const b of $('hours').children) { b.setAttribute('aria-pressed', String(+b.dataset.hour === i)); b.firstChild.style.transform = 'scaleX(0)'; } $('dayword').replaceChildren(el('b', '', DAY[i][1]), ' ', DAY[i][2]); };
  DAY.forEach(([at], i) => { const b = el('button'); b.type = 'button'; b.id = `hour-${i}`; b.dataset.hour = i; b.append(el('i'), el('span', '', at)); b.addEventListener('click', () => show(i)); $('hours').append(b); });
  v.done = () => show((v.now + 1) % DAY.length); v.tick = (k) => { $('hours').children[v.now].firstChild.style.transform = `scaleX(${clamp(k, 0, 1)})`; };
  show(0); live.push(v);
  BONDS.forEach(([name, words, scene], i) => {
    const li = el('li'), pic = el('canvas'), box = el('div'), row = el('canvas', 'hearts'); pic.setAttribute('aria-hidden', 'true'); row.setAttribute('role', 'img'); row.setAttribute('aria-label', `하트 다섯 가운데 ${i + 1}`);
    box.append(row, el('h3', '', name), el('p', '', words)); li.append(pic, box); $('five').append(li); live.push({ id: `bond-${i}`, c: pic, scene, last: -1e9, born: 0, seen: false });
  });
  for (const [i, [id, name]] of GIFTS.entries()) { const li = el('li'), pic = el('canvas'); pic.dataset.gift = id; if (i < 3) pic.dataset.got = '1'; li.append(pic, el('span', '', i < 3 ? name : '')); $('gifts').append(li); }
}
/** 그림 조각들: 하트 · 선물 · 얼굴. 화면의 배율이 바뀌면 다시 그린다. */
export function paintPlan(dpr, people) {
  const u = Math.max(1, round(dpr * 2)); document.querySelectorAll('#five .hearts').forEach((c, i) => { heartRow(c, i + 1, u); c.style.width = `${c.width / dpr}px`; });
  const b = document.getElementById('bookhearts'); heartRow(b, 4, u); b.style.width = `${b.width / dpr}px`;
  const k = Math.max(1, round(dpr)); for (const c of document.querySelectorAll('[data-gift]')) gift(c, c.dataset.gift, !!c.dataset.got, k);
  if (people) for (const c of document.querySelectorAll('[data-face]')) { c.width = c.height = 48; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(people, 4, +c.dataset.face * 48 + 1, 24, 24, 0, 0, 48, 48); }
}
/** 수첩의 고양이: 앉았다가 하품하고 다시 앉는다. */
export function bookCat(c, t, D) { const u = t % 9, m = u < 4.6 ? 'sit' : u < 6.4 ? 'yawn' : 'loaf'; pose(c, { m, d: 1, t: m === 'yawn' ? u - 4.6 : t }, D, { dy: -5 }); return m === 'yawn' || m === 'loaf' ? '졸림' : '느긋함'; }
export { look };
