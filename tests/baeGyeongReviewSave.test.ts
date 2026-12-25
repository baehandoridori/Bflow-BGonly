import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BaeMark } from '../src/shared/bae/edit/marks.ts';
import { saveReview } from '../src/features/bae-gyeong/state/saveReview.ts';
import { readReview, useBaeReviews } from '../src/features/bae-gyeong/state/useBaeReviews.ts';

// 검수 남기기 (설계 5.8): 화면부터 바뀌고, 남기지 못하면 되돌아오고 적던 것이 그대로다. 표시한 그림은 만든 사람의 작업 폴더에만.
const R = () => useBaeReviews.getState();
const none = { rate: '' as const, good: '', bad: '', marks: [] as BaeMark[] };
const pin = (id: string, say: string): BaeMark => ({ id, kind: 'pin', x: 0.5, y: 0.5, say });
function world(o: { review?: unknown; fail?: string; noDraw?: boolean } = {}) {
  let row: any = { id: 'a', status: 'done', name: '골목', selfReview: o.review ?? null }; const log: string[] = []; const shown: unknown[] = [];
  const d = {
    row: () => row, put: (j: any) => { row = j; shown.push(j.selfReview); },
    send: async (_j: unknown, r: any) => { log.push(`send ${r ? r.marks?.length ?? 0 : 'null'}`); await 0; if (o.fail) throw new Error(o.fail); },
    draw: async (src: string, marks: readonly unknown[]) => { if (o.noDraw) throw new Error('못 그림'); log.push(`draw ${src} ${marks.length}`); return new Uint8Array([0xff, 0xd8]); },
    keep: async (_id: string, jpeg: Uint8Array | null) => { log.push(`keep ${jpeg?.length ?? 'null'}`); },
  };
  return { d: d as never, log, shown, now: () => row, set: (p: object) => { row = { ...row, ...p }; } };
}
beforeEach(() => useBaeReviews.setState({ drafts: {}, on: {} }));

test('화면부터 바뀌고, 표시를 얹은 그림을 이 PC 에 남기고, 적던 것은 비운다', async () => {
  const w = world(); R().open('a', none); R().put('a', { rate: '다시', bad: '문이 커요', marks: [pin('m', '여기'), pin('n', '')] });
  const p = saveReview(w.d, 'a', 'blob:1'); assert.equal((w.now().selfReview as { rate: string }).rate, '다시', '답을 기다리지 않는다'); assert.deepEqual([R().drafts, R().on], [{}, {}]);
  const r = await p; assert.deepEqual(r, { rate: '다시', good: '', bad: '문이 커요', marks: [{ n: 1, kind: 'pin', x: 0.5, y: 0.5, say: '여기' }] }); assert.deepEqual(w.log, ['send 1', 'draw blob:1 1', 'keep 2']);
});
test('남기지 못하면 앞의 검수로 돌아오고 적던 것이 다시 열린다. 그사이 고친 다른 칸은 그대로다', async () => {
  const was = { rate: '좋음', good: '빛', bad: '' }; const w = world({ review: was, fail: '끊겼어요' }); R().open('a', none); R().put('a', { rate: '다시', marks: [pin('m', '여기')] });
  const p = saveReview(w.d, 'a', null); w.set({ name: '새 이름' }); await assert.rejects(p, /끊겼어요/);
  assert.deepEqual([w.now().selfReview, w.now().name, R().drafts.a.rate, R().drafts.a.marks.length, R().on.a], [was, '새 이름', '다시', 1, true]); assert.deepEqual(w.log, ['send 1'], '남기지 못한 검수의 그림은 적지 않는다');
});
test('남기는 사이에 다시 열어 새로 적었으면 그것을 덮지 않는다', async () => {
  const w = world({ fail: '끊겼어요' }); R().open('a', none); R().put('a', { good: '옛 말' }); const p = saveReview(w.d, 'a', null); R().open('a', none); R().put('a', { good: '새 말' });
  await assert.rejects(p); assert.equal(R().drafts.a.good, '새 말');
});
test('바뀐 것이 없으면 보내지 않고, 모두 비우면 지운다', async () => {
  const was = { rate: '좋음', good: '빛', bad: '' }; const w = world({ review: was }); R().open('a', { ...none, rate: '좋음', good: '빛' }); assert.equal(await saveReview(w.d, 'a', 'x'), undefined); assert.deepEqual([w.log, R().drafts], [[], {}]);
  R().open('a', none); R().put('a', { rate: '', good: ' ' }); assert.equal(await saveReview(w.d, 'a', 'x'), null); assert.deepEqual([w.now().selfReview, w.log], [null, ['send null', 'keep null']]);
  assert.equal(await saveReview(w.d, 'a', 'x'), undefined, '적던 것이 없으면 아무 일도 하지 않는다');
});
test('서버를 다녀와 칸의 차례가 바뀐 검수도, 열어만 보고 저장하면 다시 보내지 않는다', async () => {
  const was = { bad: '', good: '빛', rate: '좋음', marks: [{ n: 1, x: 0.5, y: 0.5, say: '여기', kind: 'pin' }] }; const w = world({ review: was }); R().open('a', readReview(was));
  assert.equal(await saveReview(w.d, 'a', 'x'), undefined); assert.deepEqual([w.log, w.shown, R().drafts], [[], [], {}]);
});
test('표시한 그림을 못 만들면 앞의 그림을 지우고, 검수는 남는다', async () => {
  const w = world({ noDraw: true }); R().open('a', none); R().put('a', { marks: [pin('m', '여기')] }); assert.ok(await saveReview(w.d, 'a', 'x')); assert.deepEqual(w.log, ['send 1', 'keep null']);
});

// ── 메인: 표시한 그림의 통로 ──
let nonce = 0;
async function load(entry: string) {
  const r = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false, external: ['electron'], alias: { '@': './src' } });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}#${nonce++}`);
}
const ID = '0f6f1c2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f'; const OTHERS = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'; const ELSEWHERE = '2b3c4d5e-6f70-4b8c-9d0e-1f2a3b4c5d6e'; const AT = '2026-12-25T05:00:00Z';
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
async function main() {
  const { createBaeLocalStore } = await load('electron/bae/localStore.ts'); const { registerBaeJobsIpc } = await load('electron/bae/baeJobsIpc.ts');
  const local = createBaeLocalStore({ root: join(mkdtempSync(join(tmpdir(), 'bae-review-')), 'bae') }); const handlers = new Map<string, (...a: unknown[]) => Promise<any>>(); const patched: any[] = [];
  registerBaeJobsIpc({ ipc: { handle: (c: string, h: never) => handlers.set(c, h) }, getSessionOriginOrThrow: () => ({ userId: 'u1', epoch: 3 }), canUse: async () => true, jobs: { patch: async (...a: unknown[]) => { patched.push(a); return true; } }, local, folders: {}, saveAs: async () => null, flushOutbox: () => undefined });
  await local.writeJobMeta(ID, AT, { id: ID, createdAt: AT, ownerId: 'u1' }); await local.writeJobMeta(OTHERS, AT, { id: OTHERS, createdAt: AT, ownerId: 'u2' });
  return { local, patched, invoke: (c: string, ...a: unknown[]) => handlers.get(c)!(null, ...a, 3) };
}
test('표시한 그림은 만든 사람의 작업 폴더에만 적힌다', async () => {
  const { local, invoke } = await main(); const kept = async () => { const b = await local.readJobFile(ID, 'review.jpg'); return b && [...b]; };
  assert.equal(await invoke('bae:review-image', ID, JPEG), true); assert.deepEqual(await kept(), [...JPEG]);
  assert.equal(await invoke('bae:review-image', ID, null), true); assert.equal(await kept(), null); assert.equal(await invoke('bae:review-image', ID, null), true, '없는 것을 지워도 괜찮다');
  await assert.rejects(invoke('bae:review-image', OTHERS, JPEG), /내가 만든/); assert.equal(await local.readJobFile(OTHERS, 'review.jpg'), null);
  assert.equal(await invoke('bae:review-image', ELSEWHERE, JPEG), false); assert.equal(await local.jobDir(ELSEWHERE), null, '폴더를 새로 만들지 않는다');
  await assert.rejects(invoke('bae:review-image', ID, new Uint8Array([0x89, 0x50])), /올바르지/); await assert.rejects(invoke('bae:review-image', '../x', JPEG), /작업 번호/);
});
test('동그라미 열두 개에 긴 말까지 적은 검수도 남는다', async () => {
  const { patched, invoke } = await main(); const pts = Array.from({ length: 40 }, (_, i) => [0.123 + i / 100, 0.456]);
  const review = { rate: '다시', good: '가'.repeat(2000), bad: '나'.repeat(2000), marks: Array.from({ length: 12 }, (_, i) => ({ n: i + 1, kind: 'loop', x: 0.123, y: 0.456, pts, say: '다'.repeat(120) })) };
  await invoke('bae:job-patch', ID, 'done', { selfReview: review }); assert.equal(patched.length, 1); await assert.rejects(invoke('bae:job-patch', ID, 'done', { selfReview: { good: '가'.repeat(21_000) } }), /너무 길어요/);
});
