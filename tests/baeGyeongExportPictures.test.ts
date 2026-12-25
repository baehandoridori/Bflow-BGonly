import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { saveItems } from '../src/features/bae-gyeong/home/menuItems.ts';
import { exportName, fhdSize, hasPng, recordSaves, sideBySide } from '../src/features/bae-gyeong/make/exportPictures.ts';
import { shapeOf } from '../src/features/bae-gyeong/make/saveShape.ts';
import { startApp } from './helpers/baeMakeRig.ts';

// 다른 모양으로 저장하기 (설계 5.8): 1920×1080 과 러프와 나란히. 화면이 그림을 만들고, 메인은 저장 창과 쓰기만 한다.
let nonce = 0;
async function load(entry: string) {
  const r = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false, external: ['electron'], alias: { '@': './src' } });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}#${nonce++}`);
}
const rec = (id: string, o: Record<string, unknown> = {}) => ({ id, kind: 'new', status: 'done', parentJobId: null, summary: {}, images: {}, ...o }) as never;

test('자르지 않고 줄일 수 있는 비율에서만', () => {
  assert.deepEqual(fhdSize(2048, 1152), [1920, 1080]); assert.deepEqual(fhdSize(1152, 2048), [1080, 1920]); assert.deepEqual(fhdSize(3840, 2160), [1920, 1080]);
  assert.equal(fhdSize(1536, 1024), null); assert.equal(fhdSize(1600, 900), null, '커지게 하지는 않는다'); assert.equal(fhdSize(1920, 1080), null, '이미 그 크기다'); assert.equal(fhdSize(2560, 1280), null);
});
test('나란히: 높이를 그림에 맞추고 사이 24', () => {
  const r = sideBySide({ w: 1024, h: 576 }, { w: 2048, h: 1152 }); assert.deepEqual([r.w, r.h, r.rough, r.pic], [2048 * 2 + 24, 1152, { x: 0, y: 0, w: 2048, h: 1152 }, { x: 2072, y: 0, w: 2048, h: 1152 }]);
});
test('파일 이름', () => {
  assert.equal(exportName('편의점 앞 저녁', [1920, 1080]), 'BAE경_편의점 앞 저녁_1920x1080.png'); assert.equal(exportName('골목', [1080, 1920]), 'BAE경_골목_1080x1920.png'); assert.equal(exportName('골목', 'side'), 'BAE경_골목_러프와 나란히.png');
  assert.equal(exportName('a/b:c*?', 'side'), 'BAE경_abc_러프와 나란히.png'); assert.equal(exportName('///', [1920, 1080]), 'BAE경_1920x1080.png'); assert.equal(exportName('가'.repeat(200), 'side'), `BAE경_${'가'.repeat(40)}_러프와 나란히.png`);
  assert.equal(exportName(' 골목 '), 'BAE경_골목.png'); assert.equal(exportName('두 줄\n제목'), 'BAE경_두 줄 제목.png');
  assert.deepEqual(['노이즈 제거: 거실 정면.png', '학교 복도.JPG', '점.이 든 제목', '.png'].map((t) => exportName(t)), ['BAE경_노이즈 제거 거실 정면.png', 'BAE경_학교 복도.png', 'BAE경_점.이 든 제목.png', 'BAE경.png'], '불러온 파일의 이름이 제목이면 확장자가 두 번 붙지 않는다');
});
test('러프가 없으면 까닭을 말하고, 고친 그림은 처음 그린 그림의 러프를 쓴다', () => {
  const size = { result: { w: 2048, h: 1152 } }; const n = rec('n', { images: { rough: 'x' }, ...size }); const e = rec('e', { kind: 'edit', parentJobId: 'n', summary: { edit: { by: 'picture' } }, images: { rough: 'before' }, ...size });
  const a = rec('a', { kind: 'angle', parentJobId: 'n', images: { rough: 'under' }, ...size }); const u = rec('u', { kind: 'upscale', result: { w: 3840, h: 2160 } }); const i = rec('i', { kind: 'import', result: { w: 900, h: 700 } }); const rows = [n, e, a, u, i];
  const side = (j: never) => recordSaves(j, rows).side; assert.deepEqual([side(n), side(e), side(a), side(u), side(i)], [{ jobId: 'n', src: 'x' }, { jobId: 'n', src: 'x' }, null, null, null]);
  assert.deepEqual(recordSaves(n, []).side, { jobId: 'n', src: 'x' }, '목록 밖에서 받아 온 한 건도'); assert.deepEqual([recordSaves(n, rows).fhd, recordSaves(u, rows).fhd, recordSaves(i, rows).fhd], [[1920, 1080], [1920, 1080], null]);
  const went: string[] = []; const items = (j: never) => saveItems(recordSaves(j, rows), (k) => went.push(k)); const say = (j: never) => items(j).map((x) => [x.name, x.off, x.text]);
  assert.deepEqual(say(n), [['1920×1080으로', false, '자르지 않고 크기만 줄여요'], ['러프와 나란히', false, '러프와 그림을 한 장에 담아요']]); assert.deepEqual(say(u), [['1920×1080으로', false, '자르지 않고 크기만 줄여요'], ['러프와 나란히', true, '러프가 없는 그림이에요']]);
  assert.deepEqual(say(i), [], '할 수 있는 것이 하나도 없으면 단추도 없다'); assert.equal(saveItems({ fhd: [1080, 1920], side: null }, () => undefined)[0].name, '1080×1920으로'); items(n).forEach((x) => x.go()); assert.deepEqual(went, ['fhd', 'side']);
});
test('러프를 들고 있는 처음 그림이 목록 밖이면 러프가 없다고 하지 않고 목록 밖이라고 말한다', () => {
  const far = (o: object = {}) => rec('u', { kind: 'upscale', parentJobId: 'gone', result: { w: 3840, h: 2160 }, ...o }); const say = (j: never) => saveItems(recordSaves(j, [j]), () => undefined).map((x) => [x.name, x.off, x.text]);
  assert.deepEqual(say(far())[1], ['러프와 나란히', true, '러프가 있는 처음 그림이 목록 밖에 있어요']);
  assert.deepEqual(say(far({ kind: 'edit', summary: { edit: { by: 'picture' } }, result: { w: 1536, h: 1024 } })), [['러프와 나란히', true, '러프가 있는 처음 그림이 목록 밖에 있어요']], '줄일 수 없는 비율이어도 까닭은 보인다');
});
test('기울인 컷의 러프는 수평으로 돌려 보낸 것이다: 그린 자리로 되돌려 놓고, 막 그린 그림은 그린 그대로의 것을 쓴다', async () => {
  const size = { result: { w: 1152, h: 2048 } }; const turn = { ratio: '9:16', tier: 'l', tilt: -8 }; const n = rec('n', { summary: turn, images: { rough: 'x' }, ...size }); const e = rec('e', { kind: 'edit', parentJobId: 'n', summary: { edit: { by: 'picture' } }, ...size });
  assert.deepEqual([recordSaves(n, [n]).side, recordSaves(e, [n, e]).side], [{ jobId: 'n', src: 'x', turn }, { jobId: 'n', src: 'x', turn }]);
  assert.deepEqual(recordSaves(rec('o', { summary: { tilt: 5 }, images: { rough: 'x' }, ...size }), []).side?.turn, { ratio: '16:9', tier: 'm', tilt: 5 }, '비율과 크기를 안 적은 예전 기록');
  const w = shaping({ rough: true }); await shapeOf(w.d, 'side', { ...T, saves: { ...T.saves, side: { ...T.saves.side, turn } } }); assert.deepEqual(w.log, ['BAE경_골목_러프와 나란히.png: 되돌린(-8) 러프 r + 원본 n']);
  const { activeSaves } = await load('src/features/bae-gyeong/state/lookViews.ts'); const now = (tilt: number) => activeSaves({ id: 'j', result: { w: 2048, h: 1152 }, edit: null, inputs: { rough: { small: 'data:보낸 것', orig: tilt ? 'data:그린 것' : null, annotated: null, tilt } } }, []);
  assert.deepEqual([now(0).side, now(8).side], [{ jobId: 'j', src: 'data:보낸 것' }, { jobId: null, src: 'data:그린 것' }]);
  const just = shaping({ rough: true }); await shapeOf(just.d, 'side', { ...T, saves: now(8) }); assert.deepEqual(just.log, ['BAE경_골목_러프와 나란히.png: 받은 data:그린 것 + 원본 n'], '이 PC 의 파일은 돌려진 것이라 읽지 않는다');
});
test('기록에서 저장하는 파일의 이름은 화면의 제목이다: 이름을 안 붙인 그림들이 한 이름으로 겹치지 않는다', async () => {
  const { saveOfRecord } = await startApp(); const j = (id: string, o: object) => rec(id, { name: null, images: { result: `/${id}.jpg` }, result: { w: 2048, h: 1152 }, ...o }); const a = j('a', { summary: { request: '편의점 앞, 비 그친 저녁' } });
  assert.deepEqual([a, j('b', { summary: { request: '옥상' } }), j('c', { name: '골목' })].map((x) => saveOfRecord(x, []).title), ['편의점 앞, 비 그친 저녁', '옥상', '골목']); assert.deepEqual(saveOfRecord(a, []), { id: 'a', title: '편의점 앞, 비 그친 저녁', src: '/a.jpg', saves: { fhd: [1920, 1080], side: null } });
});
test('레이어 기록에는 그림 원본이 따로 없다: PSD 폴더만 열고, 눌러도 안 되는 저장 단추는 두지 않는다', () => {
  const n = rec('n', { images: { rough: 'x' }, result: { w: 2048, h: 1152 } }); const l = rec('l', { kind: 'layers', parentJobId: 'n', result: { w: 2048, h: 1152 } });
  assert.deepEqual(recordSaves(l, [n, l]), { fhd: null, side: null }); assert.deepEqual([hasPng(l), hasPng(n), hasPng(rec('u', { kind: 'upscale' }))], [false, true, true]);
});
function shaping(o: { own?: boolean; rough?: boolean; cancel?: boolean } = {}) {
  const log: string[] = []; const text = async (b: Blob) => b.text();
  const d = {
    file: async (id: string, name: string) => (name === 'result.png' ? (o.own === false ? null : new TextEncoder().encode(`원본 ${id}`)) : o.rough ? new TextEncoder().encode(`러프 ${id}`) : null),
    back: async (r: Blob, t: { tilt: number }) => new Blob([`되돌린(${t.tilt}) ${await text(r)}`]), get: async (url: string) => new Blob([`받은 ${url}`]), fhd: async (p: Blob) => new Blob([`줄인 ${await text(p)}`]), side: async (r: Blob, p: Blob) => new Blob([`${await text(r)} + ${await text(p)}`]),
    save: async (name: string, png: Uint8Array) => { log.push(`${name}: ${new TextDecoder().decode(png)}`); return o.cancel ? null : 'C:/그림.png'; },
  };
  return { d, log };
}
const T = { id: 'n', title: '골목', src: '/n.jpg', saves: { fhd: [1920, 1080] as [number, number], side: { jobId: 'r', src: '/r.jpg' } } };
test('원본을 읽어 만들고 저장 창으로 넘긴다. 러프는 이 PC 의 것부터', async () => {
  const w = shaping({ rough: true }); assert.deepEqual(await shapeOf(w.d, 'fhd', T), { where: 'C:/그림.png', preview: false }); await shapeOf(w.d, 'side', T);
  assert.deepEqual(w.log, ['BAE경_골목_1920x1080.png: 줄인 원본 n', 'BAE경_골목_러프와 나란히.png: 러프 r + 원본 n']);
  const far = shaping({ cancel: true }); assert.deepEqual(await shapeOf(far.d, 'side', T), { where: null, preview: false }); assert.deepEqual(far.log, ['BAE경_골목_러프와 나란히.png: 받은 /r.jpg + 원본 n']);
});
test('이 PC 에 원본이 없으면: 줄인 그림은 만들지 않고, 나란히는 미리보기로 만들었다고 알린다', async () => {
  const w = shaping({ own: false }); await assert.rejects(shapeOf(w.d, 'fhd', T), /원본이 없어요/); assert.deepEqual(await shapeOf(w.d, 'side', T), { where: 'C:/그림.png', preview: true });
  assert.deepEqual(w.log, ['BAE경_골목_러프와 나란히.png: 받은 /r.jpg + 받은 /n.jpg']); await assert.rejects(shapeOf(w.d, 'side', { ...T, src: null }), /원본이 없어요/);
});
test('저장 단추: PNG 저장은 한 번에, 다른 모양은 할 수 있을 때만', async () => {
  const out = await build({ entryPoints: ['src/features/bae-gyeong/home/SaveButtons.tsx'], bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error', jsx: 'automatic', loader: { '.css': 'empty' }, external: ['react', 'react/jsx-runtime', 'react-dom'], alias: { '@': './src' } });
  const mod: any = { exports: {} }; new Function('module', 'exports', 'require', out.outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url)); const no = () => undefined;
  const names = (p: object) => [...renderToStaticMarkup(createElement(mod.exports.SaveButtons, p as never)).matchAll(/<button[^>]*>(?:<svg.*?<\/svg>)?([^<]*)/g)].map((m) => m[1]);
  assert.deepEqual(names({ saves: T.saves, onSave: no, onSaveAs: no }), ['PNG 저장', '다른 모양']); assert.deepEqual(names({ saves: { fhd: null, side: null }, onSave: no, onSaveAs: no }), ['PNG 저장']); assert.deepEqual(names({ saves: null, onSave: no }), ['PNG 저장']); assert.deepEqual(names({ saves: T.saves, onSaveAs: no }), []);
});
test('저장 창은 메인이 띄운다: 그만두면 null, 이름이 이상하면 BAE경.png, PNG 가 아니면 거절', async () => {
  const { registerBaeJobsIpc } = await load('electron/bae/baeJobsIpc.ts'); const handlers = new Map<string, (...a: unknown[]) => Promise<unknown>>(); const asked: string[] = []; let where: string | null = null;
  registerBaeJobsIpc({ ipc: { handle: (c: string, h: never) => handlers.set(c, h) }, getSessionOriginOrThrow: () => ({ userId: 'u1', epoch: 1 }), canUse: async () => true, jobs: {}, local: {}, folders: {}, flushOutbox: () => undefined, saveAs: async (n: string) => { asked.push(n); return where; } });
  const save = (name: unknown, png: unknown, epoch = 1) => handlers.get('bae:save-picture')!(null, name, png, epoch); const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
  assert.equal(await save('BAE경_a.png', PNG), null); where = 'C:/그림/a.png'; assert.equal(await save('C:/x/y.png', PNG), 'C:/그림/a.png'); assert.deepEqual(asked, ['BAE경_a.png', 'BAE경.png']);
  await assert.rejects(save('BAE경_a.png', new Uint8Array([1, 2, 3])), /PNG/); await assert.rejects(save('BAE경_a.png', null), /PNG/); await assert.rejects(save('BAE경_a.png', PNG, 2)); assert.equal(asked.length, 2);
});
