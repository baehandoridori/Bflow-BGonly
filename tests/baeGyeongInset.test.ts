/** 표시한 곳만 끼운 그림을 판으로 (설계 7.1): 끼운 그림 ↔ 새 그림 전체를 오가고, 아직 끼우지 않은 그림을 알아보고, 기록의 요약을 고쳐 적는다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { build } from 'esbuild';
import { baeJobVariant, baeNeedsInset, baeSummaryProblem } from '../src/shared/bae/jobs.ts';
import { baeFeedbackWants } from '../src/shared/bae/feedbackExport.ts';

async function load(entry: string) {
  const r = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false, external: ['electron'] });
  return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
}
function png(w: number, h: number, v: number): Uint8Array {
  const part = (type: string, body: Buffer) => { const b = Buffer.concat([Buffer.from(type), body]); const n = Buffer.alloc(4); n.writeUInt32BE(body.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(b)); return Buffer.concat([n, b, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8;
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(Buffer.alloc((w + 1) * h, v))), part('IEND', Buffer.alloc(0))]));
}
const ID = '0b9d4f6a-1111-4c2d-8e3f-123456789abc', PLAIN = '0b9d4f6a-2222-4c2d-8e3f-123456789abc', AT = '2026-12-25T10:00:00.000Z';
const WHOLE = png(8, 5, 90), MENDED = png(8, 5, 120), CLEAN = png(8, 5, 130);
const SUMMARY = { request: '학교 옥상', time: 'day', size: [8, 5] as [number, number] };
const EDIT = { v: 1, scope: 'marks', by: 'picture', marks: [{ n: 1, kind: 'pin', x: 0.5, y: 0.5, say: '지워 줘' }], whole: '' };

async function rig() {
  const { createBaeJobs } = await load('electron/bae/baeJobs.ts'); const { effectiveBaeSettings } = await load('electron/bae/baeSettingsCache.ts');
  const { createBaeLocalStore } = await load('electron/bae/localStore.ts'); const { registerBaeJobsIpc } = await load('electron/bae/baeJobsIpc.ts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bae-inset-')); const local = createBaeLocalStore({ root }); const rows = new Map<string, any>(); const sent: any[] = [];
  const jobs = createBaeJobs({
    settings: { get: async () => effectiveBaeSettings([]), forget() {} }, keyFor: async () => 'x', local, progress() {}, imagePrefs: { get: () => ({ imageField: 'image[]', stream: true }), set() {} },
    outbox: { enqueue: async (kind: string, payload: any) => { if (kind === 'job') { const w = payload.job ?? payload; sent.push(w); rows.set(w.id, { ...rows.get(w.id), ...w }); } return { id: 'x', status: 'queued' }; } },
    publicUrl: (p: string) => 'https://storage.example/' + p, appVersion: 'test', origin: 'PC',
  });
  for (const [id, kind, edit] of [[ID, 'edit', EDIT], [PLAIN, 'new', null]] as const) {
    const meta = { id, kind, status: 'done', summary: { ...SUMMARY, ...(edit ? { edit } : {}) }, result: { w: 8, h: 5, sec: 26 }, images: { result: 'r', thumb: 't' }, createdAt: AT, ownerId: 'u1' };
    await local.saveJobFile(id, AT, 'gpt.png', WHOLE); await local.saveJobFile(id, AT, 'result.png', WHOLE); await local.writeJobMeta(id, AT, meta); rows.set(id, meta);
  }
  const handlers = new Map<string, (...a: unknown[]) => Promise<any>>();
  registerBaeJobsIpc({ ipc: { handle: (c: string, fn: any) => handlers.set(c, fn) }, getSessionOriginOrThrow: () => ({ userId: 'u1', epoch: 1 }), canUse: async () => true, jobs, local, flushOutbox() {}, saveAs: async () => null, saveFolders: null });
  const file = async (name: string, id = ID) => Buffer.from((await local.readJobFile(id, name)) ?? []);
  return { jobs, local, rows, sent, file, row: (id = ID) => rows.get(id), call: (c: string, ...a: unknown[]) => handlers.get(c)!(null, ...a, 1) };
}

test('끼운 그림이 판이 되고, 새 그림 전체와 오갈 수 있다', async () => {
  const r = await rig(); const o = await r.jobs.setResult('u1', { jobId: ID, variant: { alt: true, noise: false }, png: MENDED, inset: { on: true, inside: 6.234, outside: 0 } });
  assert.equal(o.ok, true, o.message); assert.deepEqual(r.row().result.finish.inset, { on: true, inside: 6.23, outside: 0 }); assert.deepEqual(baeJobVariant(r.row()), { alt: true, noise: false }); assert.equal(baeNeedsInset(r.row()), false);
  assert.ok((await r.file('alt.png')).equals(Buffer.from(MENDED))); assert.ok((await r.file('result.png')).equals(Buffer.from(MENDED))); assert.match(r.row().images.result, /alt_1600\.jpg$/); assert.equal(r.row().result.sec, 26);
  await r.jobs.setResult('u1', { jobId: ID, variant: { alt: false, noise: false }, png: null });
  assert.deepEqual(r.row().result.finish.inset, { on: false, inside: 6.23, outside: 0 }); assert.ok((await r.file('result.png')).equals(Buffer.from(WHOLE))); assert.equal(baeNeedsInset(r.row()), false);
  await r.jobs.setResult('u1', { jobId: ID, variant: { alt: true, noise: false }, png: null }); assert.equal(r.row().result.finish.inset.on, true); assert.ok((await r.file('result.png')).equals(Buffer.from(MENDED)));
});
test('표시와 떨어진 자리에도 붙였다는 것이 기록에 남는다', async () => {
  const r = await rig(); const set = (inset: any) => r.jobs.setResult('u1', { jobId: ID, variant: { alt: true, noise: false }, png: MENDED, inset });
  await set({ on: true, inside: 6, outside: 0, apart: true }); assert.deepEqual(r.row().result.finish.inset, { on: true, inside: 6, outside: 0, apart: true });
  await r.jobs.setResult('u1', { jobId: ID, variant: { alt: false, noise: false }, png: null }); assert.deepEqual(r.row().result.finish.inset, { on: false, inside: 6, outside: 0, apart: true });
  await set({ on: true, inside: 6, outside: 0, apart: 'yes' }); assert.deepEqual(r.row().result.finish.inset, { on: true, inside: 6, outside: 0 });
});
test('끼운 그림의 노이즈를 지워도 끼운 그림이다', async () => {
  const r = await rig(); await r.jobs.setResult('u1', { jobId: ID, variant: { alt: true, noise: false }, png: MENDED, inset: { on: true, inside: 6, outside: 0 } });
  const o = await r.jobs.setResult('u1', { jobId: ID, variant: { alt: true, noise: true }, png: CLEAN, sec: 3 }); assert.equal(o.ok, true, o.message);
  assert.deepEqual([baeJobVariant(r.row()), r.row().result.finish.inset.on, r.row().result.finish.lock], [{ alt: true, noise: true }, true, null]); assert.ok((await r.file('alt_noise.png')).equals(Buffer.from(CLEAN)));
});
test('색 맞춤도 끼우기도 없는 그림에는 다른 판이 없고, 이상한 몫은 받지 않는다', async () => {
  const r = await rig(); assert.equal((await r.jobs.setResult('u1', { jobId: PLAIN, variant: { alt: true, noise: false }, png: MENDED })).ok, false);
  for (const inset of [{ on: true, inside: NaN, outside: 0 }, { on: true, inside: 101, outside: 0 }, { on: true }, 'yes']) assert.equal((await r.jobs.setResult('u1', { jobId: ID, variant: { alt: true, noise: false }, png: MENDED, inset: inset as any })).ok, false, JSON.stringify(inset));
  assert.equal((await r.file('alt.png')).length, 0, '받지 않은 판은 파일도 남기지 않는다'); assert.equal((await r.jobs.setResult('u2', { jobId: ID, variant: { alt: true, noise: false }, png: MENDED, inset: { on: true, inside: 1, outside: 0 } })).ok, false);
});
test('색 맞춤을 한 그림은 전과 같다', () => {
  const v = (on: boolean) => baeJobVariant({ result: { finish: { lock: { moved: 3, on } } } }); assert.deepEqual([v(false), v(true)], [{ alt: true, noise: false }, { alt: false, noise: false }]);
});
test('아직 끼우지 않은 그림', () => {
  const j = (edit: object | null, finish: object | undefined, status = 'done') => ({ status, summary: edit ? { edit } : {}, result: { ...(finish ? { finish } : {}) } }) as any; const marks = { scope: 'marks', by: 'picture' };
  assert.deepEqual([j(marks, undefined), j({ scope: 'all', by: 'picture' }, undefined), j({ scope: 'marks', by: 'order' }, undefined), j(null, undefined), j(marks, { inset: { on: false, inside: 1, outside: 0 } }), j(marks, undefined, 'drawing'), j(marks, { noise: null })].map(baeNeedsInset),
    [true, false, false, false, false, false, true]);
});
test('검수 묶음도 보이는 판을 찾는다', () => {
  const j = { id: ID, images: {}, summary: {}, result: { finish: { inset: { on: true, inside: 6, outside: 0 } } } } as any;
  const local = (x: any) => baeFeedbackWants(x, 'r01').find((w) => w.slot === 'result')!.local; assert.deepEqual(local(j), ['result.png', 'alt.png']);
  assert.deepEqual(local({ ...j, result: { finish: { inset: { on: false, inside: 6, outside: 0 }, noise: { on: true } } } }), ['result.png', 'final_noise.png']);
});
test('기록의 요약은 가진 것 전체에 얹어 보내고, 이상한 모양과 너무 긴 글은 거절한다', async () => {
  assert.equal(baeSummaryProblem({ ...SUMMARY, placeName: '편의점 앞', from: { bases: ['a', null], refs: [], set: 'x', rough: 'y' }, edit: EDIT }), null);
  for (const bad of [[], null, 'x', { placeName: 'ㄱ'.repeat(41) }, { placeName: 3 }, { request: 'x'.repeat(60_001) }, { from: { bases: 'a', refs: [] } }, { from: { bases: [3], refs: [] } }, { from: null }, { edit: 'x' }]) assert.ok(baeSummaryProblem(bad), JSON.stringify(bad)?.slice(0, 60));
  const r = await rig(); const long = 'ㄱ'.repeat(20_000);
  assert.equal(await r.call('bae:job-patch', ID, 'done', { summary: { ...SUMMARY, request: long, placeName: '골목' } }), true); assert.deepEqual([r.row().summary.request.length, r.row().summary.placeName], [20_000, '골목']);
  assert.deepEqual(Object.keys(r.sent.at(-1)).sort(), ['id', 'status', 'summary'], '보낸 칸만 간다');
  await assert.rejects(r.call('bae:job-patch', ID, 'done', { summary: { placeName: 'ㄱ'.repeat(41) } }), /장소/); await assert.rejects(r.call('bae:job-patch', ID, 'done', { selfReview: { memo: 'x'.repeat(21_000) } }), /너무 길어요/);
});
