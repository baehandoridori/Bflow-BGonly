/**
 * BAE경 다른 각도 창을 화면 없이 돌리는 틀: 진짜 깊이 값으로 지은 장면(거실 · 교실 · 실외 주차장), 손으로 넘기는 그림틀 시계, 창의 부품.
 * 입체 그림판(WebGL)은 처음 그릴 때만 만들어지므로 여기서는 만들어지지 않는다.
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const FIX = 'tests/fixtures/bae/angle', B = './src/features/bae-gyeong';
const probe = await import(pathToFileURL(`${FIX}/engineProbe.mjs`).href) as any;
const meta = JSON.parse(fs.readFileSync(`${FIX}/disp/disp.json`, 'utf8'));
const out = await build({
  stdin: { contents: [`${B}/angle/drag`, `${B}/angle/controller`, ...['AngleStage', 'AngleHands', 'AngleMore', 'AnglePaint', 'AngleRoom'].map((n) => `${B}/windows/angle/${n}`)].filter((f) => ['.ts', '.tsx'].some((x) => fs.existsSync(f + x))).map((f) => `export * from '${f}';`).join('\n') + `export { ANG } from '${B}/angle/engine';`, resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, format: 'cjs', platform: 'node', write: false, outdir: 'x', jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'], alias: { '@': './src' }, loader: { '.css': 'empty' }, logLevel: 'silent',
});
const box = { exports: {} as any }; new Function('require', 'module', 'exports', out.outputFiles[0].text)(createRequire(import.meta.url), box, box.exports);
// 부품을 글로만 그릴 때 React 가 하는 잔소리 (자리를 재는 것은 앱 엔진에서 확인한다)
const { error } = console; console.error = (...a: unknown[]) => { if (!String(a[0]).includes('useLayoutEffect does nothing')) error(...a); };
/** 창의 코드 전부 (drag · controller · 부품 · ANG) */
export const M = box.exports;

export const disp = (id: string) => probe.decodeDisp(fs.readFileSync(`${FIX}/disp/${id}.u16.br`), meta[id], zlib);
export const setOf = (id: string) => { const D = disp(id), p = probe.PLACES[id]; return M.ANG.build(D.disp, D.dw, D.dh, 2048, 1152, { kind: p.kind, hfov: p.hfov, h: p.h }); };

let now = 1000, frames = new Map<number, (t: number) => void>(), seq = 0;
Object.assign(globalThis, {
  requestAnimationFrame: (f: (t: number) => void) => { frames.set(++seq, f); return seq; },
  cancelAnimationFrame: (id: number) => { frames.delete(id); },
});
export const tick = (ms: number) => { for (const end = now + ms; now < end;) { now += 10; const due = [...frames.values()]; frames = new Map(); for (const f of due) f(now); } };

const pic = (id: string) => ({ kind: 'result', id, key: id, name: id, w: 2048, h: 1152, src: '' });
/** 거실(또는 다른 장면)에 같은 방 그림 a · b 두 장을 넣어 둔 창 */
export function openAngle(more: Record<string, unknown> = {}, place = 'living') {
  frames = new Map(); const c = new M.AngleController({ depth: async () => { throw new Error('재지 않는다'); }, ...more }); const S = setOf(place);
  c.t = pic('base'); c.key = 'base'; c.S = S; c.kind = S.kind; c.P = M.ANG.presets(S); c.cam = c.P.orig;
  c.ex = ['a', 'b'].map((id) => ({ uid: 1, t: pic(id), key: id, name: id, img: null, thumb: '', dp: disp(place), ref: null, S, gen: 0, pose: { pos: [0, 0, -2], yaw: 90, s: 1 }, size: 1, eye: null, wall: null, dist: 3, anch: false, status: 'ready', msg: '', off: false }));
  return c;
}

/* ── 진짜 길(open · attach · 이벤트)로 여는 창: 화면 · 그래픽 · 깊이 재기만 흉내 낸다 ── */
const ctxOf = (cv: any) => new Proxy({}, { set: () => true, get: (_t, k) => k === 'drawImage' ? (s: any) => { cv.from = s?.src ?? s?.from ?? '?'; } : k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' ? () => ({ data: [1, 2, 3, 255] }) : () => undefined });
export function fakeEl(w = 960, h = 540): any {
  const heard: Record<string, Set<(e: any) => void>> = {}; let ctx: unknown = null;
  return {
    width: 0, height: 0, clientWidth: w, clientHeight: h, style: {}, hidden: false, value: '', heard, from: '', classList: { toggle() {}, add() {}, remove() {} },
    getContext() { return (ctx ||= ctxOf(this)); }, toDataURL() { return 'thumb:' + this.from; }, toBlob(done: (b: Blob) => void) { done(new Blob(['x'])); },
    addEventListener(t: string, f: (e: any) => void) { (heard[t] ||= new Set()).add(f); }, removeEventListener(t: string, f: (e: any) => void) { heard[t]?.delete(f); },
    getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight, right: this.clientWidth, bottom: this.clientHeight }; },
    setPointerCapture() {}, focus() {}, setSelectionRange() {}, contains: () => true,
  };
}
/** 칸에 이벤트를 준다. timeStamp 를 주지 않으면 앞 이벤트보다 1초 뒤다 (두 번 누르기가 아니다). */
let stamp = 0;
export const fire = (el: any, type: string, o: object = {}) => { const e: any = { type, button: 0, buttons: 1, pointerId: 1, clientX: 0, clientY: 0, target: el, timeStamp: (stamp += 1000), preventDefault() {}, stopPropagation() {}, ...o }; for (const f of [...(el.heard[type] ?? [])]) f(e); };
/** 누르고 떼기. by = 누르고 있는 동안 흔들린 px */
export const tap = (el: any, x: number, y: number, o: { by?: [number, number]; at?: number } = {}) => {
  const t = o.at === undefined ? {} : { timeStamp: o.at }, [dx, dy] = o.by ?? [0, 0]; fire(el, 'pointerdown', { clientX: x, clientY: y, ...t });
  if (o.by) fire(el, 'pointermove', { clientX: x + dx, clientY: y + dy, ...t }); fire(el, 'pointerup', { clientX: x + dx, clientY: y + dy, ...t });
};
export const nap = (ms = 5) => new Promise((r) => setTimeout(r, ms));
/** 화면이 있는 척한다. 그래픽은 창끼리 하나를 같이 쓴다 (앱의 angleMemory.gl 과 같다): 무엇을 올렸고 무엇을 그렸는지만 안다. */
export function fakeScreen() {
  const g = globalThis as any, doc = fakeEl(); doc.createElement = () => fakeEl(); g.document = doc; g.window = Object.assign(fakeEl(), { devicePixelRatio: 1 });
  g.Image = class { naturalWidth = 2048; naturalHeight = 1152; onload?: () => void; onerror?: (e: Error) => void; at = ''; get src() { return this.at; } set src(v: string) { this.at = v; setTimeout(() => (v.startsWith('dead') ? this.onerror?.(new Error('x')) : this.onload?.()), 0); } };
  const mem = M.angleMemory; mem.depth.clear(); mem.keep.clear(); mem.jobs.clear();
  const gl = {
    key: null as string | null, extras: [] as string[], drew: [] as string[], canMerge: true, dispose() {}, ready: () => true, count: () => (gl.key ? 1 + gl.extras.length : 0),
    setScene(k: string) { if (gl.key !== k) { gl.key = k; gl.extras = []; } }, setExtras(l: { key: string }[]) { if (gl.key) gl.extras = l.map((x) => x.key.split('#')[0]); },
    copy: (_v: unknown, _o: unknown, into?: any) => { gl.drew.push([gl.key!.split('|')[0], ...gl.extras].join('+')); return into ?? fakeEl(); },
    unseen: () => ({ grey: 0.2, smear: 0, under: 0, all: 0.2 }), shares: () => ({ by: [0.2, 0.8, ...gl.extras.map(() => 0.1)] }),
  };
  return (mem.gl = gl);
}
const living = { ...disp('living'), ep: 'fake', ms: 1 };
/** 이 그림들은 벌써 재 두었다 */
export const measured = (...ids: string[]) => { for (const id of ids) M.angleMemory.depth.set(id, living); };
export const target = (id: string, more: object = {}) => ({ ...pic(id), src: 'src:' + id, ...more });
/** 깊이 재기: free(그림) 할 때까지 끝나지 않는다 */
export function depthGate() {
  const wait = new Map<string, () => void>();
  return { depth: (img: any) => new Promise((ok) => { wait.set(img.src.slice(4), () => ok(living)); }), wait, async free(id: string) { for (let i = 0; i < 200 && !wait.has(id); i++) await nap(2); wait.get(id)!(); wait.delete(id); await nap(10); } };
}
/** 창 하나를 연다 (칸은 큰 그림 960×540, 구석 268×151) */
export async function openWindow(id: string, host: object = {}, more: object = {}) {
  const c = new M.AngleController({ still: () => true, depthReady: async () => true, resolveResult: async (x: string) => target(x), ...host }); c.subscribe(() => c.getUi());
  const els: any = Object.fromEntries(['plan', 'planUi', 'view', 'paint', 'note', 'noteText', 'planWrap', 'viewWrap'].map((n) => [n, fakeEl()])); els.vpDot = null; c.attach(els);
  const opening = c.open(target(id, more)); await nap(10); return { c, els, opening };
}
