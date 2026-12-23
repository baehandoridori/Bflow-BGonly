// 치장 시안의 화면: 입혀 보기 판 · 세트 여덟 · 고르기 · 보내기.
import { sheet } from './kit.ts';
import type { Pen } from './kit.ts';
import { FLOORS, Stage, preview } from './scenes.ts';
import type { FloorId, Scene, Worn } from './scenes.ts';

type Kind = keyof Worn;
type Pick = 'first' | 'later' | 'cut';
const KINDS: readonly (readonly [Kind, string])[] = [['trail', '샤샤샥'], ['ball', '풍선'], ['jet', '방귀 줄기'], ['aura', '몸']];
interface SetInfo { id: string; name: string; line: string; items: Record<Kind, string>; pick: Pick; floor: FloorId; hex: string }
const SETS: readonly SetInfo[] = [
  { id: 'shalala', name: '샤랄라', line: '소리는 뿡인데 눈에는 샤랄라예요.', items: { trail: '별가루 꼬리', ball: '리본 하트', jet: '샤랄라 줄기', aura: '요술 원' }, pick: 'first', floor: 'grass', hex: '#ffc9e8' },
  { id: 'rough', name: '작화 러프', line: '아직 선 정리를 안 한 방귀예요. 두 콤마로 끊겨 움직여요.', items: { trail: '어니언 스킨', ball: '러프 풍선', jet: '이펙트 작화', aura: '뼈대 선' }, pick: 'first', floor: 'road', hex: '#c3d4f7' },
  { id: 'papers', name: '마감 전날', line: '책상 위의 것이 통째로 딸려 와요.', items: { trail: '날리는 서류', ball: '마감 시계', jet: '서류 폭탄', aura: '카페인 수혈' }, pick: 'first', floor: 'wood', hex: '#f1ead8' },
  { id: 'ink', name: '먹물', line: '붓 한 번에 그은 방귀예요. 가운데에 낙관이 찍혀요.', items: { trail: '붓질', ball: '낙관 먹방울', jet: '먹 번짐', aura: '먹 기운' }, pick: 'first', floor: 'sand', hex: '#37343f' },
  { id: 'fire', name: '매운 속', line: '어젯밤 먹은 것이 아직 타고 있어요.', items: { trail: '불 발자국', ball: '용암 풍선', jet: '불기둥', aura: '화끈한 기운' }, pick: 'later', floor: 'road', hex: '#ff7a24' },
  { id: 'holy', name: '거룩한 방귀', line: '깃털이 내리고 빛이 서요. 냄새는 그대로예요.', items: { trail: '깃털', ball: '천사 풍선', jet: '빛기둥', aura: '후광' }, pick: 'later', floor: 'grass', hex: '#ffe08a' },
  { id: 'stink', name: '악취 경보', line: '사흘째 퇴근을 못 했어요. 파리가 먼저 알아요.', items: { trail: '따라오는 파리', ball: '쓰레기봉투', jet: '해골 가스', aura: '구린내' }, pick: 'later', floor: 'wood', hex: '#b9e02e' },
  { id: 'error', name: '파란 화면', line: '응답 없음. 저장 안 한 것은 잊어 주세요.', items: { trail: '렉', ball: '오류 창', jet: '깨진 화면', aura: '응답 없음' }, pick: 'later', floor: 'sand', hex: '#1f6fe0' },
];
const PICKS: readonly (readonly [Pick, string])[] = [['first', '먼저'], ['later', '나중'], ['cut', '빼기']];
const GETS = [
  ['all', '처음부터 모두 열기', '누구나 바로 골라 입어요. 몇 벌만 도전과제에 숨겨 둬요. 저는 이쪽이 좋아 보여요.'],
  ['play', '판을 할수록 하나씩', '한 판 끝날 때마다 조금씩 쌓여서 열려요.'],
  ['feat', '도전과제로', '‘한 번에 셋 가두기’ 같은 일을 해내면 열려요.'],
] as const;
const KEEP = [
  '방귀가 찬 칸은 어떤 줄기를 골라도 똑같이 꽉 차 보여요. 피할 자리를 헷갈리지 않아요.',
  '풍선의 크기와 터지는 때는 모두 같고, 샤샤샥이 풍선이나 이름표를 가리지 않아요.',
  '팀전에서는 풍선의 띠와 방귀 색이 팀 색이에요.',
  '고른 번호 네 개만 방에 들어갈 때 한 번 보내요. 통신량은 거의 그대로예요.',
];
const PLAIN: Record<Kind, string> = { trail: '지금 것', ball: '지금 것', jet: '지금 것', aura: '없음' };
const IDS = ['plain', ...SETS.map((s) => s.id)], BY = Object.fromEntries(SETS.map((s) => [s.id, s]));
const KEYS = SETS.flatMap((s) => KINDS.map(([k]) => `${s.id}-${k}`));
const nameOf = (kind: Kind, id: string): string => (id === 'plain' ? PLAIN[kind] : BY[id].items[kind]);

interface State { v: 1; picks: Record<string, Pick>; notes: Record<string, string>; get: string; memo: string; worn: Worn; floor: FloorId }
const KEY = 'crazy-arcade-wear-v1', NOTE_MAX = 400, MEMO_MAX = 1500;
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
const button = (cls: string, text: string, press: () => void): HTMLButtonElement => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', press); return b; };
const clean = (s: unknown): string => String(s ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim();
let state: State | null = null, sending = false, result: { msg: string; why: string; text: string; bad?: boolean } | null = null;

function adopt(d: any): State {
  const s: State = { v: 1, picks: Object.fromEntries(SETS.flatMap((o) => KINDS.map(([k]) => [`${o.id}-${k}`, o.pick]))), notes: {}, get: 'all', memo: '', worn: { trail: 'shalala', ball: 'shalala', jet: 'shalala', aura: 'shalala' }, floor: 'wood' };
  if (!d || typeof d !== 'object' || d.v !== 1) return s;
  for (const key of KEYS) if (PICKS.some(([v]) => v === d.picks?.[key])) s.picks[key] = d.picks[key];
  for (const o of SETS) if (typeof d.notes?.[o.id] === 'string') s.notes[o.id] = d.notes[o.id].slice(0, NOTE_MAX);
  if (GETS.some(([v]) => v === d.get)) s.get = d.get;
  if (typeof d.memo === 'string') s.memo = d.memo.slice(0, MEMO_MAX);
  for (const [k] of KINDS) if (IDS.includes(d.worn?.[k])) s.worn[k] = d.worn[k];
  if (d.floor in FLOORS) s.floor = d.floor;
  return s;
}
const load = (): unknown => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
const save = (): void => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* 저장소가 없어도 그대로 쓴다 */ } };

// ── 움직이는 그림 ──
interface Live { scene: Scene; canvas: HTMLCanvasElement; low: Pen; seen: boolean; every: number }
const lives = new Map<HTMLCanvasElement, Live>();
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches, frame = 0, last = 0, owed = 0;
/** 도트를 정수배로 키워 두고, 화면에 맞추는 것은 브라우저가 한다. */
function fit(o: Live): void { const k = Math.max(1, Math.ceil((o.canvas.clientWidth * devicePixelRatio) / o.scene.w - 0.02)); if (o.canvas.clientWidth && o.canvas.width !== o.scene.w * k) { o.canvas.width = o.scene.w * k; o.canvas.height = o.scene.h * k; } }
function show(o: Live): void { o.low.clearRect(0, 0, o.scene.w, o.scene.h); o.scene.draw(o.low); const g = o.canvas.getContext('2d')!; g.imageSmoothingEnabled = false; g.drawImage(o.low.canvas, 0, 0, o.canvas.width, o.canvas.height); }
const eye = new IntersectionObserver((list) => { for (const e of list) { const o = lives.get(e.target as HTMLCanvasElement); if (o) { o.seen = e.isIntersecting; if (o.seen && paused) show(o); } } }, { rootMargin: '40px' });
const ruler = new ResizeObserver((list) => { for (const e of list) { const o = lives.get(e.target as HTMLCanvasElement); if (o) { fit(o); show(o); } } });
function live(canvas: HTMLCanvasElement, scene: Scene, every: number): void { canvas.width = scene.w; canvas.height = scene.h; lives.set(canvas, { scene, canvas, low: sheet(scene.w, scene.h), seen: false, every }); eye.observe(canvas); ruler.observe(canvas); }
function loop(time: number): void {
  requestAnimationFrame(loop);
  owed = Math.min(5, owed + ((time - last) * 60) / 1000); last = time; const n = Math.floor(owed); owed -= n;
  if (paused || n < 1) return;
  frame++;
  for (const o of lives.values()) if (o.seen) { for (let i = 0; i < n; i++) o.scene.step(); if (frame % o.every === 0) show(o); }
}

// ── 입혀 보기 ──
let stage: Stage;
const redraw = (): void => { const o = lives.get($<HTMLCanvasElement>('stage'))!; if (paused) for (let i = 0; i < 40; i++) stage.step(); show(o); };
function dress(change: Partial<Worn>): void { Object.assign(state!.worn, change); stage.wear(state!.worn); redraw(); paintWorn(); save(); }
function paintWorn(): void {
  for (const [k] of KINDS) $(`worn-${k}`).textContent = nameOf(k, state!.worn[k]);
  document.querySelectorAll<HTMLElement>('.item').forEach((item) => { const on = state!.worn[item.dataset.kind as Kind] === item.dataset.set; item.toggleAttribute('data-on', on); item.querySelector('.pic')!.setAttribute('aria-pressed', String(on)); });
  document.querySelectorAll<HTMLElement>('#floors button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === state!.floor)));
}
const ARROW = { back: 'M10 3 5 8l5 5', next: 'm6 3 5 5-5 5' };
function arrow(way: 'back' | 'next', label: string, press: () => void): HTMLButtonElement { const b = button('step', '', press); b.setAttribute('aria-label', label); b.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ARROW[way]}"/></svg>`; return b; }
function controls(): void {
  const wear = $('wear'); wear.textContent = '';
  for (const [k, name] of KINDS) {
    const slot = el('div', 'slot'), turn = (by: number) => dress({ [k]: IDS[(IDS.indexOf(state!.worn[k]) + by + IDS.length) % IDS.length] }), text = el('span', 'worn'), what = el('b'); what.id = `worn-${k}`; what.setAttribute('aria-live', 'polite');
    text.append(el('small', '', name), what); slot.append(arrow('back', `${name} 앞의 것`, () => turn(-1)), text, arrow('next', `${name} 다음 것`, () => turn(1))); wear.append(slot);
  }
  const floors = $('floors'); floors.textContent = '';
  for (const id of Object.keys(FLOORS) as FloorId[]) { const b = button('', FLOORS[id].name, () => { state!.floor = stage.floor = id; redraw(); paintWorn(); save(); }); b.dataset.v = id; floors.append(b); }
  $('mix').onclick = () => { const next = { ...state!.worn }; for (const [k] of KINDS) { const others = IDS.filter((id) => id !== 'plain' && id !== state!.worn[k]); next[k] = others[Math.floor(Math.random() * others.length)]; } dress(next); };
  $('bare').onclick = () => dress({ trail: 'plain', ball: 'plain', jet: 'plain', aura: 'plain' });
  const pause = $('pause'), label = () => { pause.textContent = paused ? '움직이기' : '멈추기'; }; label(); pause.onclick = () => { paused = !paused; label(); };
}
const FACES: Record<string, 'U' | 'D' | 'L' | 'R'> = { ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R' };
function board(): void {
  const c = $<HTMLCanvasElement>('stage'); stage = new Stage(state!.worn); stage.floor = state!.floor; for (let i = 0; i < 214; i++) stage.step(); live(c, stage, 1);
  c.addEventListener('click', (e) => { const r = c.getBoundingClientRect(); stage.send(((e.clientX - r.left) / r.width) * stage.w, ((e.clientY - r.top) / r.height) * stage.h); });
  c.addEventListener('keydown', (e) => { const face = FACES[e.code]; if (face) { if (!e.repeat) stage.hold(face, true); } else if (e.code === 'Space') { if (!e.repeat) stage.drop(); } else return; e.preventDefault(); });
  c.addEventListener('keyup', (e) => { const face = FACES[e.code]; if (face) { stage.hold(face, false); e.preventDefault(); } });
  c.addEventListener('blur', () => { for (const f of Object.values(FACES)) if (stage.keys.includes(f)) stage.hold(f, false); });
}

// ── 고르기 ──
function choices(label: string, press: (v: Pick) => void): HTMLDivElement { const box = el('div', 'pick'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', label); for (const [v, name] of PICKS) { const b = button('', name, () => press(v)); b.dataset.v = v; box.append(b); } return box; }
const mark = (box: Element, v: Pick | null): void => box.querySelectorAll<HTMLElement>('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
function paintPicks(): void {
  const n: Record<Pick, number> = { first: 0, later: 0, cut: 0 }; for (const key of KEYS) n[state!.picks[key]]++;
  document.querySelectorAll<HTMLElement>('.item').forEach((item) => { const v = state!.picks[`${item.dataset.set}-${item.dataset.kind}`]; item.dataset.pick = v; mark(item.querySelector('.pick')!, v); });
  document.querySelectorAll<HTMLElement>('.whole').forEach((box) => { const all = KINDS.map(([k]) => state!.picks[`${box.dataset.set}-${k}`]); mark(box, all.every((v) => v === all[0]) ? all[0] : null); });
  document.querySelectorAll<HTMLElement>('#gets button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === state!.get)));
  $('count').textContent = `먼저 ${n.first}, 나중 ${n.later}, 빼기 ${n.cut}`;
}
const pick = (keys: string[], v: Pick): void => { for (const key of keys) state!.picks[key] = v; paintPicks(); save(); };
function memo(id: string, label: string, hint: string, value: string, max: number, rows: number, write: (v: string) => void): HTMLTextAreaElement { const t = el('textarea'); t.id = id; t.rows = rows; t.maxLength = max; t.placeholder = hint; t.setAttribute('aria-label', label); t.value = value; t.addEventListener('input', () => { write(t.value); save(); }); return t; }
function sets(): void {
  const main = $('sets'); main.textContent = '';
  for (const set of SETS) {
    const box = el('section', 'set'), head = el('div', 'head'), words = el('div'), grid = el('div', 'grid'), foot = el('div', 'foot'), h = el('h2', '', set.name); h.id = `set-${set.id}`; box.setAttribute('aria-labelledby', h.id);
    words.append(h, el('p', '', set.line)); head.append(words, button('soft', '모두 입히기', () => dress({ trail: set.id, ball: set.id, jet: set.id, aura: set.id })));
    for (const [k, kind] of KINDS) {
      const item = el('div', 'item'), pic = button('pic', '', () => dress({ [k]: set.id })), canvas = el('canvas'), name = el('p', 'name', set.items[k]); item.dataset.set = set.id; item.dataset.kind = k; pic.setAttribute('aria-label', `${set.items[k]} 입혀 보기`); pic.append(canvas); name.append(el('small', '', kind));
      item.append(pic, name, choices(`${set.items[k]} 고르기`, (v) => pick([`${set.id}-${k}`], v))); grid.append(item); live(canvas, preview(k, set.id, set.floor, set.hex), 2);
    }
    const whole = choices(`${set.name} 네 가지 모두`, (v) => pick(KINDS.map(([k]) => `${set.id}-${k}`), v)), all = el('div', 'all'); whole.classList.add('whole'); whole.dataset.set = set.id; all.append(el('span', '', '네 가지 모두'), whole);
    foot.append(all, memo(`note-${set.id}`, `${set.name} 한마디`, `${set.name}에 한마디`, state!.notes[set.id] ?? '', NOTE_MAX, 1, (v) => { state!.notes[set.id] = v; })); box.append(head, grid, foot); main.append(box);
  }
  const gets = $('gets'); gets.textContent = ''; for (const [v, name, line] of GETS) { const b = button('', '', () => { state!.get = v; paintPicks(); save(); }); b.dataset.v = v; b.append(el('b', '', name), el('span', '', line)); b.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 10.5 4.2 4.2L16 6"/></svg>'); gets.append(b); }
  const keep = $('keep'); keep.textContent = ''; for (const line of KEEP) keep.append(el('li', '', line));
  $('memobox').replaceChildren(memo('memo', '전체 한마디', '섞고 싶은 것, 새로 넣고 싶은 것을 적어 주세요', state!.memo, MEMO_MAX, 4, (v) => { state!.memo = v; }));
}

// ── 보내기 ──
/** 한마디를 앞에 둔다: 댓글이 잘려도 중요한 것이 남게. */
function answer(): string {
  const s = state!, lines = ['[미친놈들 아케이드 치장 고르기]'], said = SETS.filter((o) => clean(s.notes[o.id]));
  if (said.length > 0) lines.push('', '■ 한마디', ...said.map((o) => `- ${o.name} — ${clean(s.notes[o.id])}`));
  if (clean(s.memo)) lines.push('', '■ 전체 한마디', clean(s.memo));
  lines.push('');
  for (const [v, name] of PICKS) { const list = SETS.flatMap((o) => { const got = KINDS.filter(([k]) => s.picks[`${o.id}-${k}`] === v); return got.length === 4 ? [`${o.name}(네 가지 모두)`] : got.map(([k]) => `${o.items[k]}(${o.name})`); }); if (list.length > 0) lines.push(`■ ${name}: ${list.join(' / ')}`); }
  lines.push(`■ 얻는 방법: ${GETS.find(([v]) => v === s.get)![1]}`, `■ 지금 입혀 둔 차림: ${KINDS.map(([k, name]) => `${name} ${nameOf(k, s.worn[k])}`).join(' / ')}`);
  return lines.join('\n');
}
function short(text: string): string { const enc = new TextEncoder(); if (enc.encode(text).length <= 3700) return text; let out = ''; for (const line of text.split('\n')) { if (enc.encode(out + line).length > 3600) break; out += `${line}\n`; } return `${out}(길어서 여기까지만 실었어요. 전부는 저장된 답에 있어요.)`; }
const host = (window as any).claude;
const use = (name: string): Promise<any> => { try { if (typeof host?.use === 'function') return Promise.resolve(host.use(name)).catch(() => null); } catch { /* 없으면 없는 대로 */ } return Promise.resolve(null); };
const comments = use('comments'), store = use('db');
const within = (p: any, ms: number, late?: any): Promise<any> => new Promise((ok, no) => { const t = setTimeout(() => (late === undefined ? no({ code: 'timeout' }) : ok(late)), ms); Promise.resolve(p).then((v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); no(e); }); });
async function sendComment(text: string): Promise<boolean> {
  const c = await within(comments, 6000, null); if (!c || typeof c.sendToClaude !== 'function') return false;
  const can = await within(c.canSendToClaude(), 6000, 'off').catch(() => 'off'); if (can !== 'available') return false;
  const anchor = await c.anchorFor($('send')); await within(c.sendToClaude({ anchor, text }), 120000); return true;
}
async function saveAnswer(payload: unknown): Promise<boolean> { const db = await within(store, 6000, null); if (!db) return false; await within(db.doc('answers/wear1').set(payload), 15000); return true; }
function showResult(): void {
  const go = $<HTMLButtonElement>('go'), out = $('out'); go.disabled = sending; go.textContent = sending ? '보내는 중' : '완료'; out.hidden = !result; out.textContent = ''; if (!result) return;
  const more = el('details'), text = el('textarea'); more.open = !!result.bad; text.readOnly = true; text.rows = 8; text.value = result.text; text.setAttribute('aria-label', '보낸 내용'); more.append(el('summary', '', result.bad ? '복사할 글' : '보낸 내용 보기'), text); out.append(el('b', '', result.msg), el('p', '', result.why), more);
}
async function send(): Promise<void> {
  if (sending || !state) return;
  sending = true; result = null; showResult(); $('send').scrollIntoView({ block: 'center' });
  const s = state, text = answer(), notes = Object.fromEntries(Object.entries(s.notes).map(([k, v]) => [k, clean(v)]).filter(([, v]) => v));
  const [sent, kept] = await Promise.all([sendComment(short(text)).catch(() => false), saveAnswer({ v: 1, submittedAt: new Date().toISOString(), picks: { ...s.picks }, notes, get: s.get, memo: clean(s.memo), worn: { ...s.worn }, text }).catch(() => false)]);
  result = sent ? { msg: 'Claude에게 보냈어요.', why: '고친 뒤 다시 보내도 돼요. 마지막에 보낸 것을 따라요.', text }
    : kept ? { msg: '답을 저장했어요.', why: '채팅에 ‘완료’라고만 보내 주세요. 제가 저장된 답을 읽을게요.', text }
    : { msg: '보내지 못했어요.', why: '아래 글을 복사해서 채팅에 붙여 주세요.', text, bad: true };
  sending = false; save(); showResult(); $('out').scrollIntoView({ block: 'center' });
}

// ── 시작 ──
let begun = false;
function start(d: any): void {
  const hot = d && d.v === 1; if (begun && !hot) return;
  state = adopt(hot ? d : load());
  if (!begun) { begun = true; board(); $('go').addEventListener('click', () => { void send(); }); requestAnimationFrame((t) => { last = t; loop(t); }); } else { stage.wear(state.worn); stage.floor = state.floor; for (const c of [...lives.keys()]) if (c.id !== 'stage') { eye.unobserve(c); ruler.unobserve(c); lives.delete(c); } }
  controls(); sets(); paintWorn(); paintPicks(); showResult();
}
const hot = host?.hot;
hot?.snapshot?.(() => state);
if (hot?.ready) { hot.ready(start); setTimeout(() => { if (!begun) start(null); }, 1500); } else start(hot?.data ?? null);
