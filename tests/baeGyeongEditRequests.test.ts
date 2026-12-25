/** BAE경 고쳐 그리기 통로 (설계 7.1): 지금 그림을 보내 새 그림을 받는 차례 · 못 부를 때 · 그만두기 · 잘못된 부탁. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { editMemoBody, editPrompt, editRaw, readEditMemo } from '../src/shared/bae/edit/order.ts';
import { baeEditCallProblem, type BaeEditDrawCall } from '../src/shared/bae/edit/calls.ts';

const r0 = await build({ entryPoints: ['electron/bae/baeEditIpc.ts'], bundle: true, format: 'esm', platform: 'node', write: false, alias: { '@': './src' }, external: ['electron'] });
const main = await import(`data:text/javascript;base64,${Buffer.from(r0.outputFiles[0].text).toString('base64')}`);

const png = (tag: string) => new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('....IHDR'), Buffer.from([0, 0, 8, 0, 0, 0, 4, 128]), Buffer.from(tag)]));
const tagOf = (b: Uint8Array) => Buffer.from(b).subarray(24).toString();
const jpeg = (tag: string) => 'data:image/jpeg;base64,' + Buffer.from(tag).toString('base64');
const ID = '11111111-1111-4111-8111-111111111111', PARENT = '22222222-2222-4222-8222-222222222222';
const ORIGIN = { userId: 'u1', epoch: 7 };
const CALL: BaeEditDrawCall = {
  jobId: ID, parentJobId: PARENT, createdAt: '2026-12-25T01:00:00.000Z', label: '편의점 앞',
  images: [png('now'), png('ref')], source: png('now'), size: [2048, 1152],
  note: { clean: jpeg('clean'), marked: jpeg('marked'), lines: [{ n: 1, say: '간판을 지워 줘' }, { n: 2, say: '이대로 지켜 줘', keep: true }], whole: '' },
  edit: { v: 1, scope: 'marks', by: 'picture', marks: [{ n: 1, kind: 'pin', x: 0.47, y: 0.31, say: '간판을 지워 줘' }, { n: 2, kind: 'pin', x: 0.8, y: 0.6, say: '', keep: true }], whole: '' },
  summary: { request: '편의점 앞', ratio: '16:9', tier: 'm', size: [2048, 1152], place: 'exterior', placeName: '편의점 앞' },
  previews: { rough: jpeg('before'), roughNotes: jpeg('marked'), refs: [jpeg('ref')] },
};
const MEMO = { lines_en: ['There is a red sign above the shop door. Remove it and show the plain wall.'], keep_en: 'The green car on the right.', heard_ko: '간판을 지우라는 말로 알아들었어요.' };
const SETTINGS = {
  models: { pdModel: 'gpt-6.1-sol', imageModel: 'gpt-image-2.5-sunburst', imageQuality: 'high', imageLabel: '' },
  prices: { pd: { 'gpt-6.1-sol': [2, 10] }, image: { text: 5, image: 8, out: 30 }, krwPerUsd: 1400 }, apiBase: 'http://127.0.0.1:9/v1',
};
const PD_USAGE = { input_tokens: 2000, output_tokens: 300 }, IMG_USAGE = { input_tokens: 2400, output_tokens: 6200, input_tokens_details: { text_tokens: 700, image_tokens: 1700 } };
const PD_USD = (2000 * 2 + 300 * 10) / 1e6, IMG_USD = (700 * 5 + 1700 * 8 + 6200 * 30) / 1e6;

interface RigOpts { failSave?: string; pd?: number | string; image?: number; hang?: 'pd' | 'image'; origin?: () => typeof ORIGIN; canUse?: boolean }
function rig(o: RigOpts = {}) {
  const steps: string[] = [], rows: any[] = [], usage: any[] = [], previews: any[] = [], progress: any[] = [], files = new Map<string, Uint8Array>(), pdBodies: any[] = [], imageCalls: { prompt: string; size: string; quality: string; model: string; images: string[] }[] = [], handlers = new Map<string, (...a: any[]) => Promise<any>>();
  let fetches = 0, meta: any = null;
  const hang = (signal?: AbortSignal | null) => new Promise<never>((_r, j) => signal?.addEventListener('abort', () => j(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  const fetchFn = async (url: string, init: RequestInit) => {
    fetches++; const path = new URL(url).pathname.replace('/v1', ''); steps.push('fetch:' + path);
    if (path === '/responses') {
      pdBodies.push(JSON.parse(String(init.body))); if (o.hang === 'pd') await hang(init.signal);
      if (typeof o.pd === 'number') return new Response(JSON.stringify({ error: { message: 'no' } }), { status: o.pd });
      return Response.json({ output: [{ type: 'message', content: [{ type: 'output_text', text: o.pd ?? JSON.stringify(MEMO) }] }], usage: PD_USAGE });
    }
    const fd = init.body as FormData; const get = (k: string) => String(fd.get(k)); const images: string[] = []; for (const [, v] of fd.entries()) if (typeof v !== 'string') images.push(tagOf(new Uint8Array(await (v as File).arrayBuffer())));
    imageCalls.push({ prompt: get('prompt'), size: get('size'), quality: get('quality'), model: get('model'), images }); if (o.hang === 'image') await hang(init.signal);
    if (o.image) return new Response(JSON.stringify({ error: { message: 'boom' } }), { status: o.image });
    return Response.json({ data: [{ b64_json: Buffer.from(png('new')).toString('base64') }], usage: IMG_USAGE });
  };
  const edit = main.registerBaeEditIpc({
    ipc: { handle: (ch: string, fn: (...a: any[]) => Promise<unknown>) => handlers.set(ch, fn) }, getSessionOriginOrThrow: o.origin ?? (() => ORIGIN), canUse: async () => o.canUse ?? true,
    settings: { get: async () => SETTINGS, forget() {} }, keyFor: async () => 'sk-test-local-only',
    local: {
      saveJobFile: async (_id: string, _c: string, name: string, b: Uint8Array) => { if (name === o.failSave) throw new Error('ENOSPC'); if (/^(source|gpt|result)\.png$/.test(name)) steps.push('save:' + name); files.set(name, b); },
      writeJobMeta: async (_id: string, _c: string, m: unknown) => { meta = m; },
    },
    outbox: { enqueue: async (kind: string, p: any) => { if (kind === 'job') { steps.push('row:' + p.status); rows.push(p); } else if (kind === 'usage') usage.push(p); else previews.push(p); } },
    progress: (p: unknown) => progress.push(p), imagePrefs: { get: () => ({ imageField: 'image[]', stream: false }), set() {} },
    publicUrl: (p: string) => 'https://example.invalid/' + p, appVersion: 'test', origin: 'TEST-PC', now: () => Date.UTC(2026, 11, 25), fetch: fetchFn,
  });
  return { edit, steps, rows, usage, previews, progress, files, pdBodies, imageCalls, handlers, get fetches() { return fetches; }, get meta() { return meta; } };
}
const until = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 2)); assert.ok(ok()); };

test('차례: 줄 → 지금 그림 저장 → PD → 그림 → 완성', async () => {
  const r = rig(), out = await r.edit.draw(ORIGIN, CALL);
  assert.deepEqual(r.steps, ['row:drawing', 'save:source.png', 'fetch:/responses', 'fetch:/images/edits', 'save:gpt.png', 'save:result.png', 'row:done']);
  assert.deepEqual([r.rows[0].kind, r.rows[0].parentJobId, r.rows[0].summary.edit.scope, r.rows[0].summary.placeName], ['edit', PARENT, 'marks', '편의점 앞']);
  assert.deepEqual(r.usage.map((u) => u.kind), ['note', 'image']); assert.deepEqual(r.imageCalls[0].images, ['now', 'ref']); assert.equal(r.imageCalls[0].size, '2048x1152');
  const done = r.rows.at(-1); assert.equal(done.summary.edit.heard, '간판을 지우라는 말로 알아들었어요.'); assert.equal(done.summary.request, '편의점 앞'); assert.equal(done.result.finish, undefined, '끼운 것은 화면이 판을 보낼 때 적는다');
  assert.ok(Math.abs(done.costUsd - PD_USD - IMG_USD) < 1e-12); assert.deepEqual([out.ok, out.raw, out.heard, tagOf(out.png), out.w, out.h], [true, false, MEMO.heard_ko, 'new', 2048, 1152]);
  assert.equal(tagOf(r.files.get('source.png')!), 'now'); assert.equal(r.meta.ownerId, 'u1');
  assert.deepEqual(r.previews.map((p) => p.name), ['result_1600.jpg', 'result_320.jpg', 'rough.jpg', 'rough_notes.jpg', 'ref_1.jpg']); assert.ok(done.images.rough.endsWith('rough.jpg') && done.images.refs.length === 1);
  assert.deepEqual(r.progress.map((p) => p.memo), ['reading', 'done']);
});
test('작업대에서 고른 품질과 모델로, 목록 밖이면 팀 설정으로', async () => {
  const a = rig(); await a.edit.draw(ORIGIN, { ...CALL, quality: 'max', imageModel: 'gpt-image-2.5-flare' }); assert.deepEqual([a.imageCalls[0].quality, a.imageCalls[0].model], ['max', 'gpt-image-2.5-flare']);
  const b = rig(); await b.edit.draw(ORIGIN, { ...CALL, quality: 'ultra', imageModel: 'x' }); assert.deepEqual([b.imageCalls[0].quality, b.imageCalls[0].model], ['high', 'gpt-image-2.5-sunburst']);
});
test('지금 그림을 저장하지 못하면 아무것도 부르지 않는다', async () => {
  const r = rig({ failSave: 'source.png' }), o = await r.edit.draw(ORIGIN, CALL);
  assert.equal(o.ok, false); assert.match(o.message, /저장하지 못해서/); assert.equal(r.fetches, 0); assert.equal(r.rows.at(-1).status, 'failed'); assert.equal(r.rows.at(-1).costUsd, 0);
});
for (const pd of [500, 'not json', '{"lines_en":[],"keep_en":"","heard_ko":""}']) test(`PD 답이 ${pd} 여도 적은 말로 그린다`, async () => {
  const r = rig({ pd }), o = await r.edit.draw(ORIGIN, CALL);
  assert.deepEqual([o.ok, o.raw, o.heard, r.imageCalls.length, r.pdBodies.length], [true, true, '', 1, 1]); assert.match(r.imageCalls[0].prompt, /간판을 지워 줘/); assert.match(r.imageCalls[0].prompt, /x 47%, y 31%/);
  assert.equal(r.usage.filter((u) => u.kind === 'note').length, pd === 500 ? 0 : 1, '돈이 나간 부름은 답이 엉뚱해도 장부에 남는다'); assert.equal(r.rows.at(-1).summary.edit.heard, undefined); assert.equal(r.progress.at(-1).memo, 'raw');
});
test('PD 가 부탁보다 적은 줄로 답하면 적은 말도 자리와 함께 덧붙인다: 빠뜨린 부탁이 조용히 사라지지 않게', async () => {
  const more = { n: 9, say: '의자를 빼 줘' }; const two = { ...CALL, edit: { ...CALL.edit, marks: [...CALL.edit.marks, { ...more, kind: 'pin' as const, x: 0.2, y: 0.8 }] }, note: { ...CALL.note, lines: [...CALL.note.lines, more] } };
  const r = rig(), o = await r.edit.draw(ORIGIN, two); const { prompt } = r.imageCalls[0]; assert.deepEqual([o.ok, o.raw, o.heard], [true, false, MEMO.heard_ko]);
  assert.ok(prompt.includes(MEMO.lines_en[0])); assert.match(prompt, /At \(x 20%, y 80%\)[^\n]*의자를 빼 줘/); assert.match(prompt, /간판을 지워 줘/);
});
test('빨간 것만 그려서 알려 줬으면 그림 모델에게 칠한 것이 있다고 말하지 않는다', async () => {
  const strokes = /rough strokes painted over Image 1/; const drawn = (ink?: true) => ({ ...CALL, edit: { ...CALL.edit, marks: [{ n: 1, kind: 'ink', x: 0.5, y: 0.5, pts: [[0.4, 0.4], [0.6, 0.4], [0.5, 0.6]], say: '그린 대로' }] }, note: { ...CALL.note, lines: [{ n: 1, say: '그린 대로', ...(ink ? { ink } : {}) }] } });
  const red = rig(); await red.edit.draw(ORIGIN, drawn() as never); assert.doesNotMatch(red.imageCalls[0].prompt, strokes); assert.doesNotMatch(red.pdBodies[0].input[0].content[0].text, /PAINTED/);
  const painted = rig(); await painted.edit.draw(ORIGIN, drawn(true) as never); assert.match(painted.imageCalls[0].prompt, strokes); assert.match(painted.pdBodies[0].input[0].content[0].text, /1\. PAINTED: 그린 대로/);
});
test('그림이 실패하면 다시 부르지 않고 줄에 까닭이 남는다', async () => {
  const r = rig({ image: 500 }), o = await r.edit.draw(ORIGIN, CALL);
  assert.equal(o.ok, false); assert.equal(r.imageCalls.length, 1); const last = r.rows.at(-1); assert.equal(last.status, 'failed'); assert.match(last.result.error, /boom/); assert.ok(Math.abs(last.costUsd - PD_USD) < 1e-12, 'PD 를 부른 값은 남는다'); assert.equal(last.summary.edit.scope, 'marks');
});
for (const hang of ['pd', 'image'] as const) test(`그만두기 (${hang === 'pd' ? 'PD 가 읽는 중' : '그리는 중'})`, async () => {
  const r = rig({ hang }), p = r.edit.draw(ORIGIN, CALL); await until(() => (hang === 'pd' ? r.pdBodies : r.imageCalls).length === 1);
  assert.deepEqual(r.edit.active('u1').map((a: any) => a.jobId), [ID]); assert.equal((await r.edit.draw(ORIGIN, CALL)).ok, false, '같은 작업을 두 번 부르지 않는다'); assert.equal(r.edit.abort(ID, 'other'), false); assert.equal(r.edit.abort(ID, 'u1'), true);
  const o = await p; assert.deepEqual([o.ok, o.aborted, r.rows.at(-1).status, r.imageCalls.length], [false, true, 'stopped', hang === 'pd' ? 0 : 1]); assert.deepEqual(r.edit.active('u1'), []);
});
test('통로: 세션 · 권한 · 번호를 먼저 보고, 그리는 사이 세션이 바뀌면 답을 버린다', async () => {
  const r: ReturnType<typeof rig> = rig({ origin: () => ({ userId: 'u1', epoch: r?.fetches ? 8 : 7 }) }), call = (c: unknown, e: number) => r.handlers.get('bae:edit-draw')!(null, c, e);
  assert.deepEqual([...r.handlers.keys()].sort(), [...main.BAE_EDIT_CHANNELS].sort()); await assert.rejects(call(CALL, 6), /세션/); await assert.rejects(call({ ...CALL, jobId: 'nope' }, 7), /작업 번호/);
  await assert.rejects(rig({ canUse: false }).handlers.get('bae:edit-draw')!(null, CALL, 7), /권한/); await assert.rejects(call({ ...CALL, images: [new Uint8Array(97 * 1024 * 1024)] }, 7), /너무 커요/); assert.equal(r.fetches, 0);
  const o = await call(CALL, 7); assert.deepEqual([o.ok, o.code], [false, 'SESSION'], '첫 부름 뒤에 다른 사람이 로그인했다'); assert.equal(r.rows.at(-1).status, 'done', '돈이 나간 그림은 기록에 남는다');
  assert.equal(await r.handlers.get('bae:edit-abort')!(null, ID, 8), false);
});
test('잘못된 부탁은 까닭을 준다', () => {
  assert.equal(baeEditCallProblem(CALL), null); const mark = CALL.edit.marks[0], bad: [string, Partial<BaeEditDrawCall>][] = [
    ['크기', { size: [2049, 1152] }], ['그림 없음', { images: [] }], ['그림이 PNG 가 아님', { images: [new Uint8Array(40)] }], ['지금 그림', { source: new Uint8Array(40) }], ['참고가 너무 많음', { images: Array.from({ length: 6 }, () => png('x')) }],
    ['표시 13곳', { edit: { ...CALL.edit, marks: Array.from({ length: 13 }, (_, i) => ({ ...mark, n: i + 1 })) } }], ['주문서 길', { edit: { ...CALL.edit, by: 'order' } }], ['고칠 말이 없음', { note: { ...CALL.note, lines: [{ n: 2, say: '', keep: true }] } }],
    ['긴 말', { note: { ...CALL.note, whole: 'ㄱ'.repeat(1001) } }], ['표시한 그림', { note: { ...CALL.note, marked: 'http://x' } }], ['미리보기', { previews: { ...CALL.previews, rough: '' } }], ['긴 기록', { summary: { request: 'ㄱ'.repeat(60001) } }]];
  for (const [why, part] of bad) assert.equal(typeof baeEditCallProblem({ ...CALL, ...part }), 'string', why);
  assert.equal(baeEditCallProblem({ ...CALL, note: { ...CALL.note, marked: null, lines: [], whole: '조금 더 밝게' }, edit: { ...CALL.edit, scope: 'all', marks: [], whole: '조금 더 밝게' }, previews: { ...CALL.previews, roughNotes: null } }), null, '전체에 할 말만');
});

const PROMPT_FIXTURE = `Image 1 is a finished background picture. Draw the same picture again with only these changes:
- Remove the red sign above the door.
Everything else stays the same as Image 1: camera, framing, composition, shapes, line work, flat colors, light and shadow, level of detail.
Do not add any words, numbers, arrows or red marks that the changes do not ask for.`;
test('그림 모델에 가는 글', () => {
  assert.equal(editPrompt({ lines: ['Remove the red sign above the door.'], keep: '', heard: '' }, { refs: 0, ink: false }), PROMPT_FIXTURE);
  const all = editPrompt({ lines: ['A.', 'B.'], keep: 'The green car on the right.', heard: '' }, { refs: 2, ink: true }).split('\n');
  assert.deepEqual(all.slice(1, 4), ['- A.', '- B.', 'Keep exactly as it is: The green car on the right.']); assert.ok(all.some((l) => l.startsWith('The other images are references'))); assert.ok(all.some((l) => l.startsWith('The rough strokes painted over Image 1')));
});
test('PD 에 가는 글: 번호마다 한 줄, 지킬 자리와 칠한 자리를 적는다', () => {
  const body = editMemoBody('gpt-6.1-sol', { ...CALL.note, lines: [...CALL.note.lines, { n: 3, say: '나무', ink: true }], whole: '조금 더 밝게' }) as any, parts = body.input[0].content;
  assert.equal(parts[0].text, 'Notes:\n1. 간판을 지워 줘\n2. KEEP\n3. PAINTED: 나무\nWhole picture: 조금 더 밝게'); assert.deepEqual(parts.filter((p: any) => p.type === 'input_image').map((p: any) => p.image_url), [jpeg('clean'), jpeg('marked')]);
  assert.deepEqual([body.model, body.store, body.text.format.strict], ['gpt-6.1-sol', false, true]); assert.equal((editMemoBody('m', { ...CALL.note, marked: null }) as any).input[0].content.filter((p: any) => p.type === 'input_image').length, 1);
});
test('PD 의 답 읽기와, 못 부를 때 적은 말', () => {
  assert.deepEqual(readEditMemo(JSON.stringify(MEMO)), { lines: MEMO.lines_en, keep: MEMO.keep_en, heard: MEMO.heard_ko }); assert.throws(() => readEditMemo('{"lines_en":["  "],"keep_en":"","heard_ko":""}'));
  const raw = editRaw({ ...CALL.note, whole: '조금 더 밝게' }, CALL.edit.marks); assert.deepEqual(raw.lines, ['At (x 47%, y 31%), about 11% wide: 간판을 지워 줘', 'The whole picture: 조금 더 밝게']); assert.equal(raw.keep, 'the area at (x 80%, y 60%), about 11% wide'); assert.equal(raw.heard, '');
});
