/** BAE경 그림판의 바닥 (설계 5.4): 깔아 둔 그림은 따라 그리는 동안에만 있다. 보내지 않는 그림이 진짜 러프를 덮고 있지 않게 엔진이 걷는다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

// 그리는 일은 하지 않는 가짜 화면: 바닥에 무엇이 있는지만 본다
const g = globalThis as any; const nothing = () => undefined;
const pen = () => new Proxy({ measureText: () => ({ width: 10 }), getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) } as Record<string, unknown>, { get: (t, k) => t[k as string] ?? nothing, set: () => true });
const node = (more = {}) => { const on: Record<string, (e: unknown) => void> = {}; return { style: {}, dataset: {}, classList: { add: nothing, remove: nothing, toggle: nothing }, hidden: false, value: '', clientWidth: 800, clientHeight: 450, append: nothing, remove: nothing, focus: nothing, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 }), addEventListener: (k: string, f: (e: unknown) => void) => { on[k] = f; }, removeEventListener: nothing, on, ...more }; };
const canvas = () => node({ width: 1, height: 1, getContext: pen, toBlob: (f: (b: Blob) => void) => f(new Blob(['p'])), toDataURL: () => 'data:image/png;base64,AA==' });
g.window = globalThis; g.document = { createElement: canvas, activeElement: null }; g.requestAnimationFrame = () => 0; g.cancelAnimationFrame = nothing; g.createImageBitmap = async () => ({ width: 16, height: 9, close: nothing });
let slow: Promise<unknown> | null = null;
g.Image = class { naturalWidth = 1600; naturalHeight = 900; onload = nothing; set src(_v: string) { void Promise.resolve(slow).then(() => this.onload()); } };
g.FileReader = class { result = ''; onload = nothing; readAsDataURL() { this.result = 'data:image/png;base64,AA=='; queueMicrotask(() => this.onload()); } };
const out = await build({ entryPoints: ['src/features/bae-gyeong/make/board/Board.ts'], bundle: true, format: 'esm', write: false, alias: { '@': './src' }, logLevel: 'silent' });
const { createBoard } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const FILE = () => new File([new Uint8Array([1])], 'rough.png', { type: 'image/png' }); const els = () => ({ root: node(), stage: node(), frame: node(), guide: canvas(), text: node(), selBar: node() });
const floor = (b: any) => [b.ui().under, b.hasBg()];
/** 만든 그림을 깔아 둔 그림판 */
async function traced(opts = {}) { const b = createBoard({ memory: { get: (_k: string, d: unknown) => d, set: nothing }, ...opts }); const e = els(); b.attach(e); await b.setUnder('blob:made'); assert.deepEqual(floor(b), [true, false]); return { b, e }; }

test('러프를 불러오면 깔아 둔 그림은 걷힌다. 종이에 떨어뜨려도 같다', async () => {
  const { b } = await traced(); await b.loadFile(FILE()); assert.deepEqual(floor(b), [false, true]);
  const two = await traced(); (two.e.stage as any).on.drop({ preventDefault: nothing, dataTransfer: { files: [FILE()] } }); await new Promise((r) => setTimeout(r, 5)); assert.deepEqual(floor(two.b), [false, true]);
});
test('전부 지우면 깔아 둔 그림도 걷힌다', async () => { const { b } = await traced(); b.clearAll(); assert.deepEqual(floor(b), [false, false]); });
test('다른 그림의 재료로 이어서 하면 깔아 둔 그림은 걷힌다', async () => { const { b } = await traced(); await b.restore({ ratio: '16:9', mode: 'rough', bg: null, paint: null, notes: [], tilt: 0 }); assert.deepEqual(floor(b), [false, false]); });
test('되돌려서 러프가 돌아오면 깔아 둔 그림은 걷힌다', async () => {
  const b = createBoard({ memory: { get: (_k: string, d: unknown) => d, set: nothing } }); b.attach(els()); await b.loadFile(FILE()); b.clearBg(); await b.setUnder('blob:made'); assert.deepEqual(floor(b), [true, false]); await b.undo(); assert.deepEqual(floor(b), [false, true]);
});
test('그림판을 닫으면 걷힌다. 닫은 뒤에 늦게 열린 그림도 깔리지 않는다', async () => {
  const { b } = await traced(); b.detach(); assert.equal(b.ui().under, false);
  const late = createBoard({}); late.attach(els()); let open!: () => void; slow = new Promise<void>((r) => { open = r; }); const laying = late.setUnder('blob:late'); late.detach(); open(); slow = null; await laying; assert.equal(late.ui().under, false);
});
test('지금 그림 위에 그려서 알려 줄 때는 바닥이 그 그림이다: 전부 지워도 남고, 다른 그림을 떨어뜨려도 바뀌지 않는다', async () => {
  const said: string[] = []; const { b, e } = await traced({ size: [1536, 864], onToast: (t: string) => said.push(t) }); b.clearAll(); assert.deepEqual(floor(b), [true, false]);
  (e.stage as any).on.drop({ preventDefault: nothing, dataTransfer: { files: [FILE()] } }); await new Promise((r) => setTimeout(r, 5)); assert.deepEqual(floor(b), [true, false]); assert.equal(said.length, 1);
});
