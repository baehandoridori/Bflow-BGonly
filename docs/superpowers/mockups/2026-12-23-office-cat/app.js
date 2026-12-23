// 사무실 고양이 — 설계를 보여 주고, 보이는 장면만 움직이고, 답을 보낸다. 아래에는 앞서 고른 것을 그대로 둔다.
import { render, ready, three3d, look, pose, mark, baby, clamp, sheet } from './stage.js';
import { SCENES } from './scenes.js';
import { makeYard } from './yard.js';
import { buildPlan, paintPlan, bookCat } from './plan.js';
import { buildOut } from './out.js';
import { buildCrash, LEVEL } from './crash.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const still = matchMedia('(prefers-reduced-motion: reduce)');

// ─── 고를 것 ──────────────────────────────────────────────────────────────────────────────────────
/** [열쇠, 제목, 설명, 추천인가, 덧말]. */
const GROUPS = [
  { title: '기억하는 고양이', lead: '같이 놀아 준 만큼 사람마다 따로 친해집니다. 친해질수록 아래 일이 자주 일어납니다.', rows: [
    ['greet', '마중', '친한 사람이 들어오면 문 앞까지 달려 나옵니다. 꼬리를 세우고 자리까지 따라갑니다.', 1],
    ['gift', '선물', '병뚜껑이나 깃털을 물어다 좋아하는 사람 발치에 놓습니다. 받을 때까지 빤히 봅니다.', 1],
    ['wait', '빈자리 지키기', '친한 사람이 안 오는 날에는 그 의자에서 기다립니다. 돌아오면 안 기다린 척 세수합니다.', 1],
    ['call', '이름 부르기', '채팅에 이름을 쓰면 귀만 까딱합니다. 친한 사람이 부르면 걸어옵니다.', 1],
    ['book', '고양이 수첩', '지금 기분, 요즘 제일 좋아하는 사람, 나와 얼마나 친한지 적혀 있습니다.', 1],
    ['night', '야근 동무', '밤늦게 남아 있으면 모니터 옆에 와서 앉습니다. 불을 끄면 눈만 보입니다.', 1],
    ['lap', '무릎에서 자기', '소파에 앉아 있으면 올라와서 잡니다. 일어나기 미안해집니다.', 0],
  ] },
  { title: '엉뚱한 버릇', lead: '아무도 시키지 않은 일입니다. 방구, 수족관, 러닝머신처럼 사무실에 이미 있는 것에 고양이가 끼어듭니다.', rows: [
    ['typing', '키보드에 눕기', '모니터 앞에 드러누워 제 이름으로 말풍선을 칩니다.', 1],
    ['box', '상자', '상자가 있으면 들어갑니다. 가끔 상자가 스스로 걸어갑니다.', 1],
    ['dig', '방구 묻기', '방구 냄새를 맡고 표정이 굳습니다. 그러고는 바닥을 긁어 묻습니다.', 1],
    ['stare', '허공 보기', '아무것도 없는 곳을 오래 봅니다. 옆에서 같이 보면 그때부터 나를 봅니다.', 1],
    ['mill', '러닝머신', '신나게 뛰다가 뒤로 실려 나갑니다. 그러고는 처음부터 내릴 생각이었던 얼굴을 합니다.', 1],
    ['seat', '자리 뺏기', '잠깐 일어난 사이에 의자를 차지합니다. 들어서 옮기면 비켜 줍니다.', 0],
    ['aqua', '수족관 앞자리', '우리가 그린 물고기를 따라 고개를 돌립니다. 참다가 유리를 한 번 칩니다.', 0],
    ['sun', '햇볕 따라가기', '창으로 든 볕이 옮겨 가면 자다 말고 따라 옮깁니다.', 0],
    ['puff', '털 세우기', '사이렌이 울리면 꼬리가 병솔처럼 부풀고 옆걸음을 칩니다.', 0],
  ] },
  { title: '아기 고양이', lead: '로우폴리 아기 고양이는 도트 고양이를 따라다니며 엉뚱하게 흉내 냅니다.', rows: [
    ['meet', '첫 만남', '어느 날 문 앞에 상자가 놓입니다. 사무실에 처음 들어온 순간 누구나 한 번씩 열어 봅니다.', 1],
    ['line', '한 줄로 따라가기', '사람 뒤를 도트 고양이가, 그 뒤를 아기가 따라갑니다. 멈추면 엉덩이에 부딪힙니다.', 1],
    ['heli', '헬리콥터', '여럿이 함께 누르면 빙글빙글 돌다가 떠오릅니다. 내려오면 픽 쓰러집니다.', 1],
    ['ride', '머리 위에 타기', '머리 위에 태우고 사무실을 돌아다닙니다.', 0],
  ] },
  { title: '같이 놀기', lead: '사람이 먼저 거는 놀이입니다. 놀아 준 만큼 친해집니다.', rows: [
    ['mail', '고양이 우편', '쪽지를 맡기면 고양이가 물고 배달합니다. 가다가 세수하고 자느라 한참 늦습니다.', 1, '가장 넣고 싶은 것'],
    ['cling', '안 던져지는 고양이', '사람처럼 들어서 던지려고 하면, 그 순간 얼굴에 달라붙습니다.', 1],
    ['photo', '단체 사진', '사진을 찍으면 한 마리는 꼭 렌즈 앞으로 옵니다.', 1],
    ['toy', '낚싯대', '깃털을 흔들면 엉덩이를 씰룩이다 뛰어오릅니다. 아기는 엉뚱한 곳에서 돕니다.', 0],
    ['snack', '간식 캔', '캔 따는 소리에 어디에 있든 달려옵니다. 하루 세 캔까지만 먹습니다.', 0],
    ['tower', '캣타워와 방석', '꾸미기에서 놓는 고양이 가구입니다. 제일 높은 칸은 늘 도트 고양이 차지입니다.', 0],
  ] },
];
const ROWS = GROUPS.flatMap((g) => g.rows), WORD = { add: '넣기', hold: '나중에', cut: '빼기' };
/** 움직임을 줄인 화면에서 보여 줄 한 장의 때. */
const STILL = { greet: 4.4, gift: 4.2, wait: 8, call: 6, book: 2, night: 4, lap: 6, typing: 4.4, box: 3, dig: 5, stare: 6.6, mill: 5.2, seat: 6.4, aqua: 1.8, sun: 7, puff: 2.4, meet: 7, line: 1.6, heli: 5.4, ride: 3.4, mail: 2.6, cling: 3.8, photo: 5, toy: 1.5, snack: 4, tower: 4 };
const COATS = [['cheese', '치즈'], ['mackerel', '고등어'], ['black', '까망'], ['tuxedo', '턱시도'], ['calico', '삼색']], KITS = [['tux', '턱시도'], ['tabby', '고등어'], ['cheese', '치즈']];
const SOUNDS = [['none', '소리 없이', '추천합니다. 일하는 곳이라 조용한 편이 낫습니다.'], ['purr', '골골 소리만', '쓰다듬는 사람에게만 아주 작게 들립니다.'], ['all', '야옹까지', '부르거나 배고플 때 웁니다. 끄는 단추를 둡니다.']];

// ─── 고른 것 ──────────────────────────────────────────────────────────────────────────────────────
const KEY = 'bflow-cat-pick-1';
/** 1차에서 고른 답. 여기서 달라진 것만 다시 보낸다. */
const LATER = ['wait', 'night', 'stare', 'snack'], CHOSEN = { ...Object.fromEntries(ROWS.map(([id]) => [id, LATER.includes(id) ? 'hold' : 'add'])) }, LOOKS = { coat: 'black', kit: 'tux', sound: 'all' };
const fresh = () => ({ v: 1, picks: { ...CHOSEN }, notes: {}, ...LOOKS, name4: '정대준', baby4: '정대준주니어', fix4: '', sentAt4: '', tune4: { tap: 2, big: 2, tank: 2, deck: 2 } });
let state = null;
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
function adopt(raw) {
  const s = fresh(); if (!raw || typeof raw !== 'object' || raw.v !== 1) return s;
  for (const [id] of ROWS) { if (Object.hasOwn(WORD, raw.picks?.[id])) s.picks[id] = raw.picks[id]; const n = text(raw.notes?.[id], 300); if (n) s.notes[id] = n; }
  if (COATS.some((c) => c[0] === raw.coat)) s.coat = raw.coat; if (KITS.some((c) => c[0] === raw.kit)) s.kit = raw.kit; if (SOUNDS.some((c) => c[0] === raw.sound)) s.sound = raw.sound;
  for (const [k, max] of [['name4', 8], ['baby4', 8], ['fix4', 1500], ['sentAt4', 40]]) if (typeof raw[k] === 'string') s[k] = text(raw[k], max);
  for (const k of Object.keys(s.tune4)) if (Number.isInteger(raw.tune4?.[k]) && raw.tune4[k] >= 0 && raw.tune4[k] <= 4) s.tune4[k] = raw.tune4[k]; return s;
}
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* 저장을 못 하면 이 화면에만 둔다 */ } };
const kept = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const note = (id) => (state.notes[id] ?? '').trim();

// ─── 화면 짓기 ────────────────────────────────────────────────────────────────────────────────────
const PEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4.2L16.3 4.5a1.8 1.8 0 0 1 2.6 0l.6.6a1.8 1.8 0 0 1 0 2.6L8.2 19z"/><path d="M14.5 6.4l3.1 3.1"/></svg>';
const live = [];
/** 넓게 펼친 카드는 도트를 키우지 않고 옆을 더 보여 준다. */
const widen = (scene, c) => ({ ...scene, cam: (t) => { const k = c.width / c.height * 0.75, cam = typeof scene.cam === 'function' ? scene.cam(t, k) : scene.cam; return k > 1.05 ? { ...cam, w: (cam.w ?? 118) * k * 1.25 } : cam; } });
function build() {
  for (const g of GROUPS) {
    const sec = el('section'), grid = el('div', 'grid'); sec.append(el('h2', '', g.title), el('p', '', g.lead), grid);
    for (const [id, title, words, star, more] of g.rows) {
      const card = el('article'), c = el('canvas'), h = el('h3', '', title), seg = el('div', 'seg'), memo = el('textarea'), pen = el('button', 'pen');
      card.id = `c-${id}`; card.dataset.id = id; c.setAttribute('aria-hidden', 'true'); if (star) h.append(el('span', '', more ?? '추천'));
      seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', title);
      for (const v of ['add', 'hold', 'cut']) { const b = el('button', '', WORD[v]); b.type = 'button'; b.id = `${v}-${id}`; b.dataset.v = v; seg.append(b); }
      pen.type = 'button'; pen.id = `pen-${id}`; pen.innerHTML = PEN; pen.setAttribute('aria-label', `${title}에 적어 두기`); pen.setAttribute('aria-expanded', 'false'); seg.append(pen);
      memo.id = `note-${id}`; memo.rows = 1; memo.maxLength = 300; memo.placeholder = '바꾸고 싶은 점이나 떠오른 생각'; memo.setAttribute('aria-label', `${title}에 적어 둘 말`); memo.hidden = true;
      card.append(c, h, el('p', '', words), seg, memo); grid.append(card); live.push({ id, c, scene: widen(SCENES[id], c), last: -1e9, born: 0, seen: false });
    }
    $('groups').append(sec);
  }
  for (const [box, list, key] of [['coats', COATS, 'coat'], ['kits', KITS, 'kit']]) for (const [id, name] of list) { const b = el('button'), c = el('canvas'); b.type = 'button'; b.id = `${key}-${id}`; b.dataset[key] = id; b.append(c, el('span', '', name)); $(box).append(b); }
  for (const [id, name, words] of SOUNDS) { const b = el('button', '', name); b.type = 'button'; b.id = `sound-${id}`; b.dataset.sound = id; b.append(el('span', '', words)); $('sounds').append(b); }
}
const grow = (t) => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; };
function paint() {
  for (const card of document.querySelectorAll('article')) {
    const id = card.dataset.id, v = state.picks[id] ?? ''; card.dataset.v = v;
    for (const b of card.querySelectorAll('[data-v]')) b.setAttribute('aria-pressed', String(b.dataset.v === v));
    card.querySelector('.pen').classList.toggle('has', !!note(id));
  }
  for (const key of ['coat', 'kit', 'sound']) for (const b of document.querySelectorAll(`[data-${key}]`)) b.setAttribute('aria-pressed', String(b.dataset[key] === state[key]));
  const fix = state.fix4.trim(), diff = changed().length, sent = !!state.sentAt4;
  $('count').textContent = sent ? '보냈습니다' : fix || diff ? '고칠 것이 있어요' : '이제 괜찮으신가요?'; $('count').append(el('span', '', sent ? '고쳐서 다시 보내셔도 됩니다' : fix || diff ? '보내 주시면 고쳐서 다시 보여 드릴게요' : '고칠 것이 없으면 눌러 주세요'));
  $('fillbar').style.transform = `scaleX(${sent ? 1 : 0.62})`; pet.goal = sent ? 1 : 0.62; if (!busy) $('send').textContent = fix || diff ? '고칠 것 보내기' : sent ? '다시 보내기' : '이대로 만들기';
}
function fillFields() {
  $('name').value = state.name4; $('baby').value = state.baby4; $('fix').value = state.fix4;
  for (const [id] of ROWS) { const t = $(`note-${id}`); t.value = state.notes[id] ?? ''; if (t.value) { t.hidden = false; $(`pen-${id}`).setAttribute('aria-expanded', 'true'); grow(t); } }
}
/** 고른 털과 이름을 장면에 입힌다. */
function dress() { look.coat = state.coat; look.kit = state.kit; look.name = state.name4.trim() || '정대준'; look.baby = state.baby4.trim() || '정대준주니어'; $('bookname').textContent = look.name; if (still.matches) for (const v of live) v.last = -1e9; }

// ─── 움직이기 ─────────────────────────────────────────────────────────────────────────────────────
const dpr = () => Math.min(3, window.devicePixelRatio || 1);
const fit = (c) => { const k = dpr(), w = Math.round(c.clientWidth * k), h = Math.round(c.clientHeight * k); if (!w || !h) return false; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return true; };
const yard = makeYard($('yard')), top = { c: $('yard'), scene: yard.scene, last: -1e9, born: 0, seen: true, top: true };
const watch = new IntersectionObserver((list) => { for (const e of list) { const v = e.target === top.c ? top : live.find((x) => x.c === e.target); if (!v) continue; if (e.isIntersecting && !v.seen && !v.top) v.born = 0; v.seen = e.isIntersecting; v.near = e.intersectionRatio >= 0.4; } }, { rootMargin: '40px 0px', threshold: [0, 0.4] });

let bookSeen = false; new IntersectionObserver((l) => { bookSeen = l[l.length - 1].isIntersecting; }).observe($('book'));

/** 막대 위를 걷는 고양이. */
const pet = { goal: 0, x: 0, dist: 0, d: 2, mood: '', at: -9, box: 0, tick: '' };
const DOT = () => Math.max(1, Math.round(dpr() * 1.12));
function drawBox() {
  const D = DOT(), k = dpr(), w = 46, h = 40;
  for (const id of ['boxBack', 'boxFront']) { const c = $(id); c.width = w * D; c.height = h * D; c.style.width = `${w * D / k}px`; c.style.height = `${h * D / k}px`; c.style.left = 'auto'; c.style.right = '10px'; }
  const put = (id, list) => { const g = $(id).getContext('2d'); g.clearRect(0, 0, 999, 999); for (const [x, y, a, b, c] of list) { g.fillStyle = c; g.fillRect(x * D, (y + h) * D, a * D, b * D); } };
  put('boxBack', [[6, -27, 34, 27, '#5f4224'], [3, -32, 40, 6, '#ddb47a'], [3, -33, 40, 1, '#4d331a'], [2, -32, 1, 6, '#4d331a'], [43, -32, 1, 6, '#4d331a']]);
  put('boxFront', [[5, -18, 36, 18, '#c99a5e'], [5, -18, 36, 2, '#ddb47a'], [5, -3, 36, 3, '#a97b45'], [20, -18, 6, 8, '#e9d9b8'], [4, -18, 1, 18, '#4d331a'], [41, -18, 1, 18, '#4d331a'], [5, -19, 36, 1, '#4d331a']]);
}
function walkPet(now, dt) {
  const c = $('pet'), D = DOT(), k = dpr(), w = 92, h = 74, W = $('walk').clientWidth, t = now / 1000;
  if (c.width !== w * D || c.height !== h * D) { c.width = w * D; c.height = h * D; c.style.width = `${w * D / k}px`; c.style.height = `${h * D / k}px`; pet.tick = ''; }
  const half = w * D / k / 2, boxAt = W - 10 - 23 * D / k, full = pet.goal >= 1, end = full ? boxAt : clamp(pet.goal * W, half * 0.62, boxAt - 40 * D / k), gap = end - pet.x, moving = Math.abs(gap) > 1.5;
  if (still.matches) pet.x = end; else if (moving) { const s = Math.min(Math.abs(gap), (Math.abs(gap) > 220 ? 260 : 96) * dt); pet.x += Math.sign(gap) * s; pet.dist += s / (D / k); }
  pet.box = clamp(pet.box + (full && !moving ? dt * 2.4 : -dt * 4), 0, 1);
  const mood = t - pet.at < 1.9 ? pet.mood : '', run = Math.abs(gap) > 220; let o;
  if (moving && !still.matches) o = { m: run ? 'run' : 'walk', t: pet.dist / (run ? 58 : 26), d: gap > 0 ? 2 : 6 };
  else if (mood === 'add') o = { m: 'sit', t, d: 1, o: { eyes: { style: 'happy' } } };
  else if (mood === 'hold') o = { m: 'yawn', t: t - pet.at, d: 1 };
  else if (mood === 'cut') o = { m: 'gaze', t, d: 0, o: { up: -0.02, eyes: { open: 1, pupil: 0.72 } } };
  else o = { m: pet.box > 0 || t - pet.at < 9 || !pet.at ? 'sit' : 'loaf', t, d: pet.box > 0 ? 0 : 1 };
  const jump = pet.box > 0 && pet.box < 1 ? Math.sin(pet.box * Math.PI) * 26 : 0, sink = pet.box * -9;
  const key = `${o.m}${o.d}${Math.floor((o.t ?? 0) * 12)}${mood}${jump.toFixed(1)}${sink.toFixed(1)}${look.coat}`;
  if (key !== pet.tick || mood) {
    pet.tick = key; pose(c, o, D, { dy: Math.round(2 - jump + sink) }); const g = c.getContext('2d'), u = clamp((t - pet.at) / 1.5, 0, 1), y = Math.round((13 - u * 9) * D);
    if (mood && !moving && u < 1) mark(g, { add: 'heart', hold: 'z', cut: 'dots' }[mood], Math.round(w * D * 0.62), y, D * 2, u > 0.7 ? (1 - u) / 0.3 : 1);
  }
  c.style.transform = `translateX(${Math.round((pet.x - half) * k) / k}px)`;
}
let before = 0, bookAt = -1e9;
function frame(now) {
  requestAnimationFrame(frame); if (document.hidden) return;
  const dt = Math.min(0.1, (now - before) / 1000); before = now; walkPet(now, dt);
  const t0 = performance.now(), due = [top, ...live].filter((v) => v.seen && (still.matches ? v.last < 0 : now - v.last >= (v.top ? 60 : 84)) && (state.picks[v.id] !== 'cut' || v.last < 0)).sort((a, b) => a.last - b.last);
  if (now - bookAt > (still.matches ? 1e9 : 100) && bookSeen) { bookAt = now; const c = $('bookcat'); if (fit(c)) { const mood = bookCat(c, still.matches ? 1 : now / 1000, Math.max(1, Math.round(c.width / 74))); if ($('bookmood').textContent !== mood) $('bookmood').textContent = mood; } }
  for (const v of due) {
    if (!fit(v.c)) continue;
    // 이어지는 장면은 반쯤 보일 때부터 시작한다.
    if (v.done && (v.last < 0 || !v.near)) v.born = now; v.born ||= now; const s = (now - v.born) / 1000, T = v.scene.T; if (v.done && !still.matches) { if (s >= T) { v.done(); continue; } v.tick(s / T); }
    const drawn = v.top ? render(v.c, v.scene, s) : still.matches ? render(v.c, v.scene, v.scene.still ?? STILL[v.id] ?? T * 0.55) : render(v.c, v.scene, s % T, Math.floor(s / T));
    // 바탕 그림을 아직 받는 중이면 처음부터 다시 그린다.
    v.last = drawn === false ? -1e9 : now; if (performance.now() - t0 > 9) break;
  }
}
function portraits() {
  paintPlan(dpr(), sheet());
  for (const b of document.querySelectorAll('[data-coat]')) { const c = b.firstChild; if (fit(c)) pose(c, { m: 'sit', d: 1, t: 0.4, coat: b.dataset.coat }, Math.max(1, Math.floor(c.width / 62)), { dy: -4 }); }
  for (const b of document.querySelectorAll('[data-kit]')) { const c = b.firstChild; if (fit(c)) baby(c, b.dataset.kit, c.width / 62); }
}

// ─── 보내기 ───────────────────────────────────────────────────────────────────────────────────────
const nameOf = (list, id) => list.find((x) => x[0] === id)?.[1] ?? '안 고름';
/** 조절판에서 움직인 것. 고칠 것이 아니라 처음 값이므로, 움직여도 '이대로 만들기'다. */
const OFTEN = { tap: '툭툭', big: '우당탕탕', tank: '수족관 앞', deck: '테라스' };
const often = () => Object.keys(OFTEN).filter((k) => state.tune4[k] !== 2).map((k) => `- ${OFTEN[k]}: ${LEVEL[state.tune4[k]]}`);
/** 앞서 고른 것과 달라진 것. */
const changed = () => [...ROWS.filter(([id]) => (state.picks[id] ?? '') !== CHOSEN[id] || note(id)).map(([id, t]) => `- ${t} [${WORD[state.picks[id]] ?? '안 고름'}] ${note(id)}`.trim()),
  ...[['coat', '도트 고양이의 털', COATS], ['kit', '아기 고양이의 털', KITS], ['sound', '소리', SOUNDS]].filter(([k]) => state[k] !== LOOKS[k]).map(([k, t, list]) => `- ${t}: ${nameOf(list, state[k])}`)];
function writeUp() {
  const fix = state.fix4.trim(), diff = changed(), out = ['[사무실 고양이 설계 세 번째 확인]', '', fix || diff.length ? '■ 고칠 것이 있습니다' : '■ 이대로 만들기'];
  if (fix) out.push(fix); if (diff.length) out.push('', '■ 바꾼 것', ...diff); if (often().length) out.push('', '■ 빈도는 이렇게 시작', ...often());
  out.push('', `■ 이름: ${state.name4.trim() || '(비움)'}, ${state.baby4.trim() || '(비움)'}`); return out.join('\n');
}
/** 댓글 한 건은 4KB 까지라 줄 단위로 멈춘다. 전부는 저장된 답에 있다. */
function short(full) { const enc = new TextEncoder(); let out = ''; for (const line of full.split('\n')) { const next = out ? `${out}\n${line}` : line; if (enc.encode(next).length > 3700) return `${out}\n(길어서 여기까지 실었어요. 전부는 저장된 답에 있어요.)`; out = next; } return out; }
const use = async (name) => { try { return (await window.claude?.use?.(name)) ?? null; } catch { return null; } };
const within = (p, ms, fall) => Promise.race([p, new Promise((ok, no) => setTimeout(() => (fall === undefined ? no({ code: 'timeout' }) : ok(fall)), ms))]);
const talk = use('comments'), store = use('db');
async function sendComment(words) {
  const c = await within(talk, 6000, null); if (!c || typeof c.sendToClaude !== 'function') return 'none';
  const can = await within(c.canSendToClaude(), 6000, 'off').catch(() => 'off'); if (can !== 'available') return can;
  await within(c.sendToClaude({ anchor: await c.anchorFor($('s-memo')), text: words }), 120000); return 'sent';
}
async function saveAnswer(data) { const db = await within(store, 6000, null); if (!db) return false; await within(db.doc('answers/round4').set(data), 15000); return true; }
let busy = false;
async function send() {
  if (busy) return; busy = true; $('send').disabled = true; $('send').textContent = '보내는 중'; const box = $('result'), full = writeUp(); box.replaceChildren(el('strong', '', '보내고 있어요')); $('s-memo').scrollIntoView({ block: 'end' });
  const data = { v: 1, round: 4, submittedAt: new Date().toISOString(), ok: !state.fix4.trim() && !changed().length, name: state.name4.trim(), baby: state.baby4.trim(), fix: state.fix4.trim(), often: { ...state.tune4 }, changed: changed(), text: full };
  const [a, b] = await Promise.allSettled([sendComment(short(full)), saveAnswer(data)]), sent = a.status === 'fulfilled' && a.value === 'sent', saved = b.status === 'fulfilled' && b.value === true;
  const say = sent ? ['잘 받았어요', data.ok ? '이대로 만들기 시작하겠습니다. 중간중간 화면을 보여 드릴게요.' : '고쳐서 다시 보여 드릴게요.'] : saved ? ['답을 저장했어요', '채팅에 ‘완료’라고만 적어 주세요. 저장된 답을 읽겠습니다.'] : ['보내지 못했어요', '아래 글을 복사해서 채팅에 붙여 주세요.'];
  box.replaceChildren(el('strong', '', say[0]), el('p', '', say[1]));
  if (!sent && !saved) { const t = el('textarea'), copy = el('button', 'plain', '복사'); t.id = 'sent'; t.readOnly = true; t.value = full; copy.type = 'button'; copy.id = 'copy'; copy.style.marginTop = '0'; copy.addEventListener('click', () => { const bad = () => { t.focus(); t.select(); copy.textContent = '글을 길게 눌러 복사해 주세요'; }; try { navigator.clipboard.writeText(full).then(() => { copy.textContent = '복사했어요'; }, bad); } catch { bad(); } }); box.append(t, copy); }
  if (sent || saved) { state.sentAt4 = data.submittedAt; keep(); pet.mood = 'add'; pet.at = performance.now() / 1000; }
  $('send').disabled = false; busy = false; paint(); $('s-memo').scrollIntoView({ block: 'end' });
}

// ─── 누르기 ───────────────────────────────────────────────────────────────────────────────────────
function listen() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('button'); if (!b) return;
    const card = b.closest('article');
    if (card && b.dataset.v) { const id = card.dataset.id, was = state.picks[id]; if (was === b.dataset.v) delete state.picks[id]; else { state.picks[id] = b.dataset.v; pet.mood = b.dataset.v; pet.at = performance.now() / 1000; } const v = live.find((x) => x.id === id); if (state.picks[id] === 'cut') v.last = -1e9; keep(); paint(); return; }
    if (card && b.classList.contains('pen')) { const t = $(`note-${card.dataset.id}`), open = t.hidden; t.hidden = !open; b.setAttribute('aria-expanded', String(open)); if (open) { grow(t); t.focus(); } return; }
    for (const key of ['coat', 'kit', 'sound']) if (b.dataset[key]) { state[key] = b.dataset[key]; dress(); keep(); paint(); return; }
    if (b.id === 'send') send();
  });
  document.addEventListener('input', (e) => {
    const t = e.target; if (t.id.startsWith('note-')) { state.notes[t.id.slice(5)] = t.value; grow(t); $(`pen-${t.id.slice(5)}`).classList.toggle('has', !!t.value.trim()); }
    else if (t.id === 'fix') { state.fix4 = t.value; grow(t); } else if (t.id === 'name' || t.id === 'baby') { state[`${t.id}4`] = t.value; dress(); } keep(); paint();
  });
  $('yard').addEventListener('click', (e) => yard.tap(e)); $('yard').addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') yard.look(e); });
  let wait = 0; addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(() => { drawBox(); portraits(); for (const v of [top, ...live]) if (still.matches || state.picks[v.id] === 'cut') v.last = -1e9; }, 120); });
  still.addEventListener?.('change', () => { for (const v of live) v.last = -1e9; });
}

function start(data) {
  if (state) return; state = adopt(data?.v === 1 ? data : kept()); try { window.claude?.hot?.snapshot?.(() => state); } catch { /* 없으면 없는 대로 */ }
  build(); buildOut(live, widen); buildCrash(live, widen, state.tune4, () => { keep(); paint(); }); buildPlan(live, widen); fillFields(); dress(); listen(); paint(); for (const v of [top, ...live]) watch.observe(v.c);
  ready.then(() => { drawBox(); portraits(); requestAnimationFrame(frame); document.body.dataset.ready = '1'; }); three3d.then(() => { portraits(); if (still.matches) for (const v of live) v.last = -1e9; }); document.fonts?.ready.then(() => { if (still.matches) for (const v of live) v.last = -1e9; });
}
const hot = window.claude?.hot;
if (hot?.ready) { hot.ready(start); setTimeout(() => start(null), 1500); } else start(hot?.data ?? null);
