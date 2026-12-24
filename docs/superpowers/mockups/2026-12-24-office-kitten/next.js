// 셋째 차례의 시안을 카드로 짓는다: 고른 캣타워 · 방석 · 낚싯대 끝 · 같이 넣는 것. 색을 누르면 장면이 그 자리에서 바뀐다.
import { PLAY, TOWERS, BEDS } from './play3.js';
import { makeRod, TIPS } from './rod.js';
import { FRESH } from './fresh.js';
import { BITS } from './stage.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
/** 묶음: 제목 · 설명 · [열쇠, 이름, 설명, 덧말]들. 한솔이 고른 것만 남긴 목록이다. */
export const NEXT = [
  { title: '말씀하신 대로 고친 것', tall: 1, lead: '승진이나 직급 이야기는 모두 뺐습니다.', rows: [
    ['nPile', '포개져 자기', '정대준이 깊이 잠들면 주니어가 등에 올라가 한 바퀴 돌고 눕습니다. 정대준은 가려지지 않고, 주니어도 눈을 감고 잡니다.'],
    ['nDiary', '주니어 일기', '하루가 끝나면 그날 사무실에서 정말 있었던 일만 골라 일기를 씁니다. 고양이 수첩에서 읽습니다.'],
  ] },
  { title: '캣타워', tall: 1, lead: '꾸미기에서 놓는 가구입니다. 동그라미를 누르면 색이 바뀝니다. 네 가지 색을 모두 넣습니다.', rows: [
    ['tRope', '밧줄 기둥', '정대준이 꼭대기에서 자는 동안 주니어는 매달린 공을 치다가 되맞습니다. 밑동의 구멍은 숨는 자리입니다.'],
  ] },
  { title: '방석', lead: '놓아두면 지나가다 들러 눕습니다.', rows: [
    ['bDonut', '도넛 방석', '정대준이 몸을 말아 구멍을 채웁니다. 주니어는 자리가 없어 머리만 얹고 눕습니다.'],
  ] },
  { title: '낚싯대 끝', lead: '셋 다 넣습니다. 놀 때 골라 답니다. 맨 위에서 바꿔 달아 직접 흔들어 볼 수 있습니다.', rows: [
    ['pMouse', '컴퓨터 마우스', '선이 줄입니다. 무거워서 바닥에 끌리고, 잡으면 딸깍 소리가 납니다.'],
    ['pFeather', '깃털', '가볍게 떠다니다 천천히 내려앉습니다. 셋 중에 제일 잘 잡힙니다.'],
    ['pFish', '물고기 인형', '묵직해서 휘두르는 대로 크게 흔들립니다.'],
  ] },
];
export const NEXT_ROWS = NEXT.flatMap((g) => g.rows);
/** 모두 넣기로 한 것이다. */
export const OPENING = Object.fromEntries(NEXT.flatMap((g) => g.rows).map(([id]) => [id, 'add']));
const PIECE = { tRope: [TOWERS.rope, 'rope'], bDonut: [BEDS.donut, 'donut'] };
/** 색의 이름. */
export const TINTS = { tRope: ['베이지', '회색', '보라', '초록'], bDonut: ['빨강', '크림', '보라'] };
const FOOT = { tRope: 1 }, HANG = { pFeather: 'feather', pFish: 'fish', pMouse: 'mouse' }, IDEA = { nDiary: 'diary', nPile: 'pile' };
/** 움직임을 줄인 화면에서 보여 줄 한 장의 때. */
export const STILL8 = { tRope: 3.4, bDonut: 6.4, nDiary: 13, nPile: 8 };

/** 놀이판 뒤에 세울 것: 마지막으로 만진 것부터, 넣기로 한 것만. */
const lately = { t: 'tRope', b: 'bDonut' };
export const touched = (id) => { if (PIECE[id]) lately[id[0]] = id; };
export function propsOf(state) {
  const pick = (k) => [lately[k], ...Object.keys(PIECE).filter((id) => id[0] === k)].find((id) => state.picks[id] === 'add'), t = pick('t'), b = pick('b');
  return { tower: t && { def: PIECE[t][0], tint: state.tint8[t] ?? 0, foot: FOOT[t] }, bed: b && { def: PIECE[b][0], tint: state.tint8[b] ?? 0 } };
}
/** 꼭 보여야 하는 넓이와 높이(낮은 점). 화면 배율이 어떻든 이만큼을 담는 가장 큰 배율로 그려 귀나 발이 잘리지 않게 한다. */
const ROOM = { t: [88, 98], b: [88, 62], nPile: [66, 70] };
const snug = (scene, c, [w, h]) => ({ ...scene, cam: () => ({ ...scene.cam, w: c.width / Math.max(2, 2 * Math.floor(Math.min(c.width / w, c.height / h) / 2)) }) });
/** 카드의 장면. 낚싯대 끝은 되풀이하지 않고 그때그때 논다. */
function sceneOf(id, c, get, widen) {
  if (HANG[id]) return { free: true, scene: makeRod(c, {}, { tip: HANG[id], demo: true, wide: 132 }).scene };
  if (IDEA[id]) return { scene: ROOM[id] ? snug(FRESH[IDEA[id]], c, ROOM[id]) : widen(FRESH[IDEA[id]], c) };
  const play = PLAY[PIECE[id][1]]; return { scene: snug({ ...play, play: (s, t, n) => play.play(s, t, n, { tint: get().tint8[id] ?? 0 }) }, c, ROOM[id[0]]) };
}
export function buildNext(box, card, live, get, widen) {
  for (const g of NEXT) {
    const sec = el('section'), grid = el('div', g.tall ? 'grid tall' : 'grid'); sec.append(el('h2', '', g.title), el('p', '', g.lead), grid);
    for (const [id, title, words, more] of g.rows) {
      const one = card(id, title, words, more), c = one.querySelector('canvas');
      if (PIECE[id]) { const row = el('div', 'tints'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', `${title}의 색`); PIECE[id][0].tints.forEach((color, i) => { const b = el('button'), dot = el('i'); b.type = 'button'; b.id = `tint-${id}-${i}`; b.dataset.tint = i; b.setAttribute('aria-label', TINTS[id][i]); dot.style.background = color; b.append(dot); row.append(b); }); one.querySelector('.seg').before(row); }
      grid.append(one); live.push({ id, c, every: 70, last: -1e9, born: 0, seen: false, ...sceneOf(id, c, get, widen) });
    }
    box.append(sec);
  }
}
/** 놀이판에서 바꿔 다는 단추 셋. */
export function buildTips(box) { for (const name of ['feather', 'fish', 'mouse']) { const b = el('button'), c = el('canvas'); b.type = 'button'; b.id = `tip-${name}`; b.dataset.tip = name; c.dataset.hang = TIPS[name].bit; b.append(c, el('span', '', TIPS[name].name)); box.append(b); } }
export function paintNext(state) {
  for (const b of document.querySelectorAll('[data-tint]')) b.setAttribute('aria-pressed', String((state.tint8[b.closest('article').dataset.id] ?? 0) === Number(b.dataset.tint)));
  for (const b of document.querySelectorAll('[data-tip]')) b.setAttribute('aria-pressed', String(b.dataset.tip === state.tip8));
}
/** 단추 안의 작은 그림. */
export function paintTips(dpr) {
  for (const c of document.querySelectorAll('canvas[data-hang]')) { const b = BITS[c.dataset.hang], w = b.d[0].length, h = b.d.length, k = Math.max(1, Math.round(dpr * 2)); c.width = 12 * k; c.height = 16 * k; c.style.width = `${c.width / dpr}px`; c.style.height = `${c.height / dpr}px`; const g = c.getContext('2d'), x0 = Math.floor((12 - w) / 2), y0 = Math.floor((16 - h) / 2); b.d.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '.') return; g.fillStyle = b.c[ch]; g.fillRect((x0 + i) * k, (y0 + j) * k, k, k); })); }
}
/** 고른 것을 글로: 묶음마다 넣기 · 나중에 · 빼기 · 안 고름. */
export function wordsOf8(state, WORD) {
  const out = [], name = (id, title) => (state.tint8[id] ? `${title}(${TINTS[id][state.tint8[id]]})` : title);
  for (const g of NEXT) { out.push('', `■ ${g.title}`); for (const [v, word] of [...Object.entries(WORD), ['', '안 고름']]) { const list = g.rows.filter(([id]) => (state.picks[id] ?? '') === v).map(([id, title]) => name(id, title)); if (list.length) out.push(`- ${word}: ${list.join(', ')}`); } }
  return out;
}
