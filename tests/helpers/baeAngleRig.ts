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
