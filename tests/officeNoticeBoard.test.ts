/**
 * 사무실 공지 게시판(PR 1-6): 화면 쪽에서 메모지를 쥔 자리(domain/officeNoticeBoard.ts).
 * 바로 보이고 실패하면 되돌리는지, 신호를 0.3초 모아 한 번만 다시 읽는지, 서버 적용 전에는 조용히 넘어가는지 본다.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { OFFICE_NOTES_NOT_SENT, OFFICE_NOTES_SIGNAL_MS, OfficeNoticeBoard, officeNoteSpot } from '../src/features/office/domain/officeNoticeBoard.ts';
import type { OfficeNotesBridge } from '../src/features/office/domain/officeNoticeBoard.ts';
import { OFFICE_NOTES_NOT_READY, OFFICE_NOTES_REFUSAL, OFFICE_NOTES_RESPONSE_DISCARDED } from '../src/shared/officeNotes.ts';
import type { OfficeNoteRow } from '../src/shared/officeNotes.ts';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const note = (n: number, over: Partial<OfficeNoteRow> = {}): OfficeNoteRow => ({
  id: uuid(n), title: `메모 ${n}`, body: '', color: 'yellow', pos_x: 0.5, pos_y: 0.5, pinned: false,
  created_by: 'bob', created_by_name: '밥', created_at: `2026-12-11T01:00:0${n}.000Z`, updated_at: `2026-12-11T01:00:0${n}.000Z`, version: 1, ...over,
});
/** 밖에서 끝내는 약속. */
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
const settle = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };

function fixture(options: { rows?: OfficeNoteRow[]; listError?: () => Error | null } = {}) {
  let server = [...(options.rows ?? [])];
  const calls: string[] = [];
  const timers: { run: () => void; ms: number; live: boolean }[] = [];
  let signal: (() => void) | null = null, serial = 50;
  let session: ((userId: string | null) => void) | null = null;
  /** 다음 한 번의 답을 붙잡아 두는 자리(이름 → 약속). fail 이 있으면 서버는 아무것도 하지 않고 그 오류로 답한다. */
  const held = new Map<string, { gate: ReturnType<typeof deferred<unknown>>; fail?: Error }>();
  const gate = async <T,>(name: string, value: () => T): Promise<T> => {
    calls.push(name);
    const hold = held.get(name);
    held.delete(name);
    // 서버는 받은 순서대로 처리한다. 붙잡는 것은 답뿐이다.
    let result: { ok: true; value: T } | { ok: false; error: unknown };
    if (hold?.fail) result = { ok: false, error: hold.fail };
    else { try { result = { ok: true, value: value() }; } catch (error) { result = { ok: false, error }; } }
    if (hold) await hold.gate.promise;
    if (!result.ok) throw result.error;
    return result.value;
  };
  const bridge: OfficeNotesBridge = {
    list: () => gate('list', () => { const error = options.listError?.(); if (error) throw error; return server.map((row) => ({ ...row })); }),
    add: (id, draft, x, y) => gate('add', () => {
      const made = note(0, { id, ...draft, pos_x: x, pos_y: y, created_by: 'alice', created_by_name: '앨리스', created_at: '2026-12-11T02:00:00.000Z', updated_at: '2026-12-11T02:00:00.000Z' });
      server.push(made); return { ...made };
    }),
    update: (id, version, draft) => gate('update', () => {
      const at = server.find((row) => row.id === id);
      if (!at) throw new Error(OFFICE_NOTES_REFUSAL.gone);
      if (at.version !== version) throw new Error(`Error invoking remote method 'office-notes:update': Error: ${OFFICE_NOTES_REFUSAL.conflict}`);
      Object.assign(at, draft, { version: at.version + 1 }); return { ...at };
    }),
    move: (id, x, y) => gate('move', () => { const at = server.find((row) => row.id === id); if (!at) throw new Error(OFFICE_NOTES_REFUSAL.gone); at.pos_x = x; at.pos_y = y; return { ...at }; }),
    resize: (id, size) => gate('resize', () => {
      const at = server.find((row) => row.id === id);
      if (!at) throw new Error(OFFICE_NOTES_REFUSAL.gone);
      if (at.created_by !== 'alice') throw new Error(OFFICE_NOTES_REFUSAL.resizeOthers);
      at.size = size; return { ...at };
    }),
    setPinned: (id, pinned) => gate('pin', () => { throw new Error(pinned ? OFFICE_NOTES_REFUSAL.pinAdmin : OFFICE_NOTES_REFUSAL.pinAdmin); }),
    remove: (id) => gate('remove', () => { const before = server.length; server = server.filter((row) => row.id !== id); return { ok: true, deleted: server.length < before }; }),
    onChanged: (callback) => { signal = callback; return () => { signal = null; }; },
    onSessionChanged: (callback) => { session = callback; return () => { session = null; }; },
  };
  const board = new OfficeNoticeBoard({
    bridge, user: { id: 'alice', name: '앨리스' }, newId: () => uuid(serial++), now: () => '2026-12-11T02:00:00.000Z',
    setTimer: (run, ms) => { const timer = { run, ms, live: true }; timers.push(timer); return timer; },
    clearTimer: (timer) => { (timer as { live: boolean }).live = false; },
  });
  let renders = 0;
  board.subscribe(() => { renders += 1; });
  return {
    board, calls, held,
    /** 다음 한 번의 답을 붙잡는다. resolve 하면 답이 가고, reject 하면 서버는 처리했는데 답만 그 오류로 온다. */
    hold: (name: string) => { const d = deferred<unknown>(); held.set(name, { gate: d }); return d; },
    /** 다음 한 번을 서버가 거절한다(아무것도 바꾸지 않고). 돌려준 약속을 resolve 하면 그 거절이 도착한다. */
    failNext: (name: string, error: Error) => { const d = deferred<unknown>(); held.set(name, { gate: d, fail: error }); return d; },
    signal: () => signal?.(),
    hasSignal: () => signal !== null,
    /** 메인의 로그인 세션이 바뀌었다(바뀐 뒤의 사용자 id). */
    sessionChanged: (userId: string | null) => session?.(userId),
    hasSession: () => session !== null,
    /** 기다리던 타이머를 모두 돌린다(돌린 수). */
    runTimers: () => { const due = timers.filter((timer) => timer.live); for (const timer of due) { timer.live = false; timer.run(); } return due.length; },
    liveTimers: () => timers.filter((timer) => timer.live),
    server: () => server, setServer: (rows: OfficeNoteRow[]) => { server = rows; },
    renders: () => renders,
    titles: () => board.getState().notes.map((row) => row.title),
  };
}
const count = (calls: string[], name: string) => calls.filter((call) => call === name).length;

test('처음: 한 번 읽어 그리는 순서로 쥔다(고정이 맨 위). 틀린 모양의 줄은 버린다', async () => {
  const f = fixture({ rows: [note(3), note(1, { pinned: true }), note(2), { id: 'broken' } as unknown as OfficeNoteRow] });
  assert.equal(f.board.getState().status, 'loading');
  f.board.start();
  f.board.start(); // 두 번 불러도 한 번만 읽는다
  await settle();
  assert.equal(f.board.getState().status, 'ready');
  assert.deepEqual(f.titles(), ['메모 2', '메모 3', '메모 1']);
  assert.equal(count(f.calls, 'list'), 1);
  assert.equal(f.liveTimers().length, 0, '일정 간격으로 읽는 타이머는 없다');
});

test('신호는 0.3초 모아서 한 번만 다시 읽는다', async () => {
  const f = fixture({ rows: [note(1)] });
  f.board.start(); await settle();
  f.setServer([note(1), note(2)]);
  f.signal(); f.signal(); f.signal();
  assert.equal(f.liveTimers().length, 1);
  assert.equal(f.liveTimers()[0].ms, OFFICE_NOTES_SIGNAL_MS);
  assert.equal(count(f.calls, 'list'), 1, '기다리는 동안에는 읽지 않는다');
  f.runTimers(); await settle();
  assert.equal(count(f.calls, 'list'), 2);
  assert.deepEqual(f.titles(), ['메모 1', '메모 2']);
});

test('붙이기: 바로 보이고, 서버의 답으로 바뀐 뒤, 한 번 다시 읽어 맞춘다', async () => {
  const f = fixture({ rows: [note(1)] });
  f.board.start(); await settle();
  const hold = f.hold('add');
  const sent = f.board.add({ title: '  금요일   회식 ', body: ' 7시 \n', color: 'pink' }, 0.3, 1.7);
  const mine = f.board.getState().notes.find((row) => row.created_by === 'alice');
  assert.deepEqual([mine?.title, mine?.body, mine?.color, mine?.pos_x, mine?.pos_y, mine?.created_by_name], ['금요일 회식', '7시', 'pink', 0.3, 1, '앨리스']);
  // 보내는 중에 온 신호로는 읽지 않는다(먼저 보인 것을 덮지 않게).
  f.signal(); f.runTimers(); await settle();
  assert.equal(count(f.calls, 'list'), 1);
  hold.resolve(null);
  assert.deepEqual(await sent, { ok: true });
  assert.equal(f.board.getState().notes.length, 2);
  assert.equal(f.runTimers(), 1); await settle();
  assert.equal(count(f.calls, 'list'), 2);
  assert.equal(f.board.getState().message, '');
});

test('붙이기 실패: 그 한 장만 되돌리고 한 줄로 알린다. 규칙에 어긋난 글은 서버에 보내지 않는다', async () => {
  const f = fixture({ rows: [note(1)] });
  f.board.start(); await settle();
  const hold = f.failNext('add', new Error(`Error invoking remote method 'office-notes:add': Error: ${OFFICE_NOTES_REFUSAL.full}`));
  const sent = f.board.add({ title: '메모', body: '', color: 'yellow' }, 0.5, 0.5);
  assert.equal(f.board.getState().notes.length, 2);
  hold.resolve(null);
  assert.deepEqual(await sent, { ok: false, message: OFFICE_NOTES_REFUSAL.full });
  assert.deepEqual(f.titles(), ['메모 1']);
  assert.equal(f.board.getState().message, OFFICE_NOTES_REFUSAL.full);
  const before = count(f.calls, 'add');
  assert.deepEqual(await f.board.add({ title: ' ', body: '\n', color: 'yellow' }, 0.5, 0.5), { ok: false, message: OFFICE_NOTES_REFUSAL.text });
  assert.deepEqual(await f.board.add({ title: '메모', body: '', color: 'black' }, 0.5, 0.5), { ok: false, message: OFFICE_NOTES_REFUSAL.request });
  assert.equal(count(f.calls, 'add'), before);
  f.board.clearMessage();
  assert.equal(f.board.getState().message, '');
});

test('고치기: 바로 보이고, 다른 곳에서 먼저 바뀌었으면 되돌린 뒤 다시 읽어 새 내용을 보여 준다', async () => {
  const f = fixture({ rows: [note(1, { created_by: 'alice', title: '처음' })] });
  f.board.start(); await settle();
  assert.deepEqual(await f.board.edit(uuid(1), { title: '고침', body: '글', color: 'blue' }), { ok: true });
  assert.deepEqual([f.board.getState().notes[0].title, f.board.getState().notes[0].version], ['고침', 2]);
  // 다른 PC 에서 먼저 고쳤다: 서버의 버전이 앞서 있다.
  f.server()[0].version = 5; f.server()[0].title = '다른 PC 에서 고침';
  const hold = f.hold('update');
  const sent = f.board.edit(uuid(1), { title: '내가 또 고침', body: '', color: 'blue' });
  assert.equal(f.board.getState().notes[0].title, '내가 또 고침');
  hold.resolve(null);
  const lists = count(f.calls, 'list');
  assert.deepEqual(await sent, { ok: false, message: OFFICE_NOTES_REFUSAL.conflict });
  // 거절됐다는 답을 돌려줄 때에는 이미 새 내용을 읽어 두었다(신호를 놓쳤어도 알림 옆에 서버의 지금 내용이 보인다).
  assert.equal(count(f.calls, 'list'), lists + 1);
  assert.deepEqual([f.board.getState().notes[0].title, f.board.getState().notes[0].version], ['다른 PC 에서 고침', 5]);
  assert.equal(f.board.getState().message, OFFICE_NOTES_REFUSAL.conflict);
  assert.equal(f.liveTimers().length, 0, '기다리던 다시 읽기는 거둔다(두 번 읽지 않는다)');
});

test('옮기기: 잇달아 두 번 옮기면 앞의 것이 끝난 뒤에 다음 것을 보내고, 화면은 나중 자리에 머문다. 같은 자리면 보내지 않는다', async () => {
  const f = fixture({ rows: [note(1)] });
  f.board.start(); await settle();
  assert.deepEqual(await f.board.move(uuid(1), 0.5, 0.5), { ok: true });
  assert.equal(count(f.calls, 'move'), 0);
  const first = f.hold('move');
  const one = f.board.move(uuid(1), 0.2, 0.2);
  const two = f.board.move(uuid(1), 0.8, 0.8);
  await settle();
  assert.equal(count(f.calls, 'move'), 1, '앞의 답이 오기 전에는 다음 것을 보내지 않는다(서버에 닿는 순서가 뒤바뀌지 않게)');
  assert.deepEqual([f.board.getState().notes[0].pos_x, f.server()[0].pos_x], [0.8, 0.2]);
  first.resolve(null);
  await one;
  assert.equal(f.board.getState().notes[0].pos_x, 0.8, '먼저 보낸 답이 나중 자리를 덮지 않는다');
  await two;
  assert.deepEqual([f.board.getState().notes[0].pos_x, f.board.getState().notes[0].pos_y, f.server()[0].pos_x], [0.8, 0.8, 0.8]);
  assert.equal(count(f.calls, 'move'), 2);
  assert.equal(f.liveTimers().length, 1, '둘이 다 끝난 뒤 한 번만 다시 읽는다');
  // 다른 메모지의 일은 기다리지 않는다.
  f.setServer([note(1), note(2)]); f.runTimers(); await settle();
  const held = f.hold('move');
  const slow = f.board.move(uuid(1), 0.1, 0.1), quick = f.board.move(uuid(2), 0.9, 0.9);
  await settle();
  assert.equal(count(f.calls, 'move'), 4);
  held.resolve(null);
  await slow; await quick;
});

test('잇달아 고치기: 앞선 고치기의 답에서 새 버전을 받아 다음 것을 보낸다(내가 고친 것끼리 충돌하지 않는다). 붙이자마자 고쳐도 순서대로 간다', async () => {
  const f = fixture({ rows: [note(1, { created_by: 'alice', title: '처음' })] });
  f.board.start(); await settle();
  const first = f.hold('update');
  const one = f.board.edit(uuid(1), { title: '한 번', body: '', color: 'yellow' });
  const two = f.board.edit(uuid(1), { title: '두 번', body: '', color: 'green' });
  await settle();
  assert.equal(count(f.calls, 'update'), 1);
  first.resolve(null);
  assert.deepEqual([await one, await two], [{ ok: true }, { ok: true }]);
  assert.deepEqual([f.server()[0].title, f.server()[0].color, f.server()[0].version], ['두 번', 'green', 3]);
  assert.deepEqual([f.board.getState().notes[0].title, f.board.getState().notes[0].version, f.board.getState().message], ['두 번', 3, '']);
  // 앞선 고치기가 실패하면 다음 것은 화면이 알던 버전으로 간다.
  const refused = f.failNext('update', new Error('잠깐 끊겼어요.'));
  const three = f.board.edit(uuid(1), { title: '세 번', body: '', color: 'green' });
  const four = f.board.edit(uuid(1), { title: '네 번', body: '', color: 'green' });
  refused.resolve(null);
  assert.deepEqual([await three, await four], [{ ok: false, message: '잠깐 끊겼어요.' }, { ok: true }]);
  assert.deepEqual([f.server()[0].title, f.server()[0].version, f.board.getState().notes[0].title], ['네 번', 4, '네 번']);
  // 붙이기의 답이 오기 전에 그 메모지를 고친다.
  const adding = f.hold('add');
  const added = f.board.add({ title: '새 메모', body: '', color: 'pink' }, 0.3, 0.3);
  const mine = f.board.getState().notes.find((row) => row.title === '새 메모')!;
  const edited = f.board.edit(mine.id, { title: '새 메모(고침)', body: '', color: 'pink' });
  await settle();
  assert.equal(count(f.calls, 'update'), 4, '붙이기가 끝나기 전에는 고치기를 보내지 않는다');
  adding.resolve(null);
  assert.deepEqual([await added, await edited], [{ ok: true }, { ok: true }]);
  assert.equal(f.server().find((row) => row.id === mine.id)?.title, '새 메모(고침)');
});

test('고치기는 시작할 때 본 버전으로 보낸다: 쓰는 동안 다른 곳에서 바뀌어 화면이 새로 읽혔어도 쓰던 글로 조용히 덮지 않는다', async () => {
  const f = fixture({ rows: [note(1, { created_by: 'alice', title: '처음' })] });
  f.board.start(); await settle();
  const base = f.board.getState().notes[0].version; // 고치기를 연 때 본 버전
  // 쓰는 동안 다른 PC 에서 고쳤고, 신호로 화면의 메모가 새로 읽혔다(쓰던 글은 옛 내용에서 나온 그대로다).
  Object.assign(f.server()[0], { title: '다른 PC 에서 고침', version: 2 });
  f.signal(); f.runTimers(); await settle();
  assert.deepEqual([f.board.getState().notes[0].title, f.board.getState().notes[0].version], ['다른 PC 에서 고침', 2]);
  assert.deepEqual(await f.board.edit(uuid(1), { title: '옛 글에서 고침', body: '', color: 'yellow' }, base), { ok: false, message: OFFICE_NOTES_REFUSAL.conflict });
  assert.deepEqual([f.server()[0].title, f.server()[0].version], ['다른 PC 에서 고침', 2], '서버의 새 내용이 그대로다');
  assert.deepEqual([f.board.getState().notes[0].title, f.board.getState().message], ['다른 PC 에서 고침', OFFICE_NOTES_REFUSAL.conflict]);
  // 알림과 함께 새로 읽힌 버전을 보고 다시 저장하면 간다.
  assert.deepEqual(await f.board.edit(uuid(1), { title: '옛 글에서 고침', body: '', color: 'yellow' }, f.board.getState().notes[0].version), { ok: true });
  assert.deepEqual([f.server()[0].title, f.server()[0].version], ['옛 글에서 고침', 3]);
  // 그 알림을 보는 사이에 또 바뀌면 다시 거절된다(신호를 놓쳤어도 거절될 때마다 새로 읽는다).
  Object.assign(f.server()[0], { title: '또 다른 PC 에서 고침', version: 4 });
  assert.deepEqual(await f.board.edit(uuid(1), { title: '내 글', body: '', color: 'yellow' }, 3), { ok: false, message: OFFICE_NOTES_REFUSAL.conflict });
  const shown = f.board.getState().notes[0].version;
  assert.deepEqual([f.board.getState().notes[0].title, shown], ['또 다른 PC 에서 고침', 4]);
  Object.assign(f.server()[0], { title: '세 번째로 바뀜', version: 5 });
  assert.deepEqual(await f.board.edit(uuid(1), { title: '내 글', body: '', color: 'yellow' }, shown), { ok: false, message: OFFICE_NOTES_REFUSAL.conflict });
  assert.deepEqual(await f.board.edit(uuid(1), { title: '내 글', body: '', color: 'yellow' }, f.board.getState().notes[0].version), { ok: true });
  assert.deepEqual([f.server()[0].title, f.server()[0].version], ['내 글', 6]);
});

test('옮기기·고정의 답에 실린 버전은 본 것으로 치지 않는다: 고치기를 연 뒤 다른 곳에서 바뀌었고 이 창에서는 옮기기만 했어도 옛 글로 덮지 않는다', async () => {
  const f = fixture({ rows: [note(1, { created_by: 'alice', title: '처음' })] });
  f.board.start(); await settle();
  const base = f.board.getState().notes[0].version; // 고치기를 연 때 본 버전
  // 다른 PC 에서 고쳤다(신호는 아직 처리되지 않았다). 이 창에서는 메모지를 옮기기만 했다 — 그 답에는 새 버전이 실려 온다.
  Object.assign(f.server()[0], { title: '다른 PC 에서 고침', version: 2 });
  assert.deepEqual(await f.board.move(uuid(1), 0.3, 0.3), { ok: true });
  assert.deepEqual([f.board.getState().notes[0].title, f.board.getState().notes[0].version], ['다른 PC 에서 고침', 2]);
  assert.deepEqual(await f.board.edit(uuid(1), { title: '옛 글에서 고침', body: '', color: 'yellow' }, base), { ok: false, message: OFFICE_NOTES_REFUSAL.conflict });
  assert.deepEqual([f.server()[0].title, f.server()[0].version], ['다른 PC 에서 고침', 2]);
  // 붙이기의 답도 마찬가지다(같은 번호로 다시 온 붙이기는 이미 붙은 줄을 돌려준다 — 그 버전을 본 것으로 치지 않는다).
  const adding = f.hold('add');
  const added = f.board.add({ title: '새 메모', body: '', color: 'pink' }, 0.6, 0.6);
  const mine = f.board.getState().notes.find((row) => row.title === '새 메모')!;
  adding.resolve(null);
  assert.deepEqual(await added, { ok: true });
  Object.assign(f.server().find((row) => row.id === mine.id)!, { title: '다른 PC 에서 고친 새 메모', version: 2 });
  assert.deepEqual(await f.board.move(mine.id, 0.7, 0.7), { ok: true });
  assert.deepEqual(await f.board.edit(mine.id, { title: '옛 글', body: '', color: 'pink' }, 1), { ok: false, message: OFFICE_NOTES_REFUSAL.conflict });
});

test('내 고치기가 가는 중에 다시 고치기를 열었다: 그 사이 다시 읽혀도 내가 고친 것과는 충돌하지 않고, 그 뒤 다른 곳에서 바뀌었으면 거절된다', async () => {
  const f = fixture({ rows: [note(1, { created_by: 'alice', title: '처음' })] });
  f.board.start(); await settle();
  const first = f.hold('update');
  const one = f.board.edit(uuid(1), { title: '한 번', body: '', color: 'yellow' }, 1);
  const base = f.board.getState().notes[0].version; // 답이 오기 전에 다시 열었다 — 화면의 버전은 아직 1
  assert.equal(base, 1);
  first.resolve(null);
  assert.deepEqual(await one, { ok: true });
  f.runTimers(); await settle(); // 끝난 뒤의 다시 읽기
  assert.equal(f.board.getState().notes[0].version, 2);
  assert.deepEqual(await f.board.edit(uuid(1), { title: '두 번', body: '', color: 'yellow' }, base), { ok: true });
  assert.deepEqual([f.server()[0].title, f.server()[0].version], ['두 번', 3]);
  // 이제 다른 곳에서 바뀌었다: 같은 옛 버전으로는 거절된다(내가 고쳐서 생긴 버전까지만 본 것으로 친다).
  Object.assign(f.server()[0], { title: '다른 PC 에서 고침', version: 4 });
  f.signal(); f.runTimers(); await settle();
  assert.deepEqual(await f.board.edit(uuid(1), { title: '세 번', body: '', color: 'yellow' }, base), { ok: false, message: OFFICE_NOTES_REFUSAL.conflict });
  assert.equal(f.server()[0].title, '다른 PC 에서 고침');
});

test('같은 사람의 세션 방송(내 정보 새로 고침 등)에는 기다리던 일을 그대로 보낸다', async () => {
  const f = fixture({ rows: [note(1), note(2)] });
  f.board.start(); await settle();
  assert.equal(f.hasSession(), true);
  const first = f.hold('move');
  const one = f.board.move(uuid(1), 0.2, 0.2);
  const two = f.board.move(uuid(1), 0.8, 0.8);
  const gone = f.board.remove(uuid(2));
  f.sessionChanged('alice');
  first.resolve(null);
  assert.deepEqual([await one, await two, await gone], [{ ok: true }, { ok: true }, { ok: true }]);
  assert.deepEqual([count(f.calls, 'move'), count(f.calls, 'remove'), f.server().length, f.server()[0].pos_x], [2, 1, 1, 0.8]);
  assert.equal(f.board.getState().message, '');
});

test('메인의 세션이 다른 사람으로 바뀌면 이 자리는 더 보내지 않는다: 기다리던 일도(다른 사람의 이름으로 나가지 않는다), 새 일도, 다시 읽기도', async () => {
  const f = fixture({ rows: [note(1), note(2)] });
  f.board.start(); await settle();
  const first = f.hold('move');
  const one = f.board.move(uuid(1), 0.2, 0.2);
  const two = f.board.move(uuid(1), 0.8, 0.8);
  const gone = f.board.remove(uuid(1));
  await settle();
  assert.deepEqual([count(f.calls, 'move'), count(f.calls, 'remove')], [1, 0]);
  f.sessionChanged('bob'); // 화면의 로그인 사용자가 바뀌기 전에 메인이 먼저 바뀐다
  first.resolve(null);
  assert.deepEqual([await one, await two, await gone], [{ ok: true }, { ok: false, message: OFFICE_NOTES_NOT_SENT }, { ok: false, message: OFFICE_NOTES_NOT_SENT }]);
  assert.deepEqual([count(f.calls, 'move'), count(f.calls, 'remove')], [1, 0], '기다리던 옮기기와 지우기는 보내지 않았다');
  assert.deepEqual([f.server().length, f.server()[0].pos_x], [2, 0.2], '서버에는 바뀌기 전에 닿은 것까지만 있다');
  assert.deepEqual(await f.board.remove(uuid(2)), { ok: false, message: '' });
  assert.deepEqual(await f.board.move(uuid(2), 0.1, 0.1), { ok: false, message: '' });
  assert.deepEqual(await f.board.edit(uuid(2), { title: '고침', body: '', color: 'yellow' }), { ok: false, message: '' });
  assert.deepEqual(await f.board.add({ title: '메모', body: '', color: 'yellow' }, 0.5, 0.5), { ok: false, message: '' });
  assert.deepEqual([count(f.calls, 'move'), count(f.calls, 'remove'), count(f.calls, 'update'), count(f.calls, 'add')], [1, 0, 0, 0]);
  f.signal(); f.board.retry();
  assert.equal(f.runTimers(), 0); await settle();
  assert.equal(count(f.calls, 'list'), 1);
  // 로그아웃도 같다. 화면이 그 사이를 보지 못한 채 같은 사람으로 돌아오면 다시 보내고, 놓친 것을 한 번 읽는다.
  const g = fixture({ rows: [note(1)] });
  g.board.start(); await settle();
  g.sessionChanged(null);
  assert.deepEqual(await g.board.move(uuid(1), 0.1, 0.1), { ok: false, message: '' });
  assert.equal(count(g.calls, 'move'), 0);
  g.setServer([note(1), note(2)]);
  g.sessionChanged('alice');
  assert.equal(g.runTimers(), 1); await settle();
  assert.deepEqual([count(g.calls, 'list'), g.titles()], [2, ['메모 1', '메모 2']]);
  assert.deepEqual(await g.board.move(uuid(1), 0.1, 0.1), { ok: true });
  assert.equal(count(g.calls, 'move'), 1);
});

test('고정·지우기 실패: 되돌리고 알린다. 지우기는 바로 사라졌다가 실패하면 돌아온다', async () => {
  const f = fixture({ rows: [note(1), note(2)] });
  f.board.start(); await settle();
  assert.deepEqual(await f.board.setPinned(uuid(1), true), { ok: false, message: OFFICE_NOTES_REFUSAL.pinAdmin });
  assert.equal(f.board.getState().notes.find((row) => row.id === uuid(1))?.pinned, false);
  assert.equal(f.board.getState().message, OFFICE_NOTES_REFUSAL.pinAdmin);
  const hold = f.failNext('remove', new Error(OFFICE_NOTES_REFUSAL.deleteOthers));
  const sent = f.board.remove(uuid(2));
  assert.deepEqual(f.titles(), ['메모 1']);
  assert.equal(f.board.getState().message, '', '새 일을 시작하면 앞의 알림은 지운다');
  hold.resolve(null);
  assert.deepEqual(await sent, { ok: false, message: OFFICE_NOTES_REFUSAL.deleteOthers });
  assert.deepEqual(f.titles(), ['메모 1', '메모 2']);
  assert.deepEqual(await f.board.remove(uuid(1)), { ok: true });
  assert.deepEqual(f.titles(), ['메모 2']);
});

test('답만 버려진 경우(세션이 바뀜): 되돌리지도 알리지도 않고 다시 읽기에 맡긴다', async () => {
  const f = fixture({ rows: [note(1)] });
  f.board.start(); await settle();
  const hold = f.hold('move');
  const sent = f.board.move(uuid(1), 0.9, 0.9);
  hold.reject(new Error(`Error invoking remote method 'office-notes:move': Error: ${OFFICE_NOTES_RESPONSE_DISCARDED}`));
  assert.deepEqual(await sent, { ok: true });
  assert.equal(f.board.getState().notes[0].pos_x, 0.9);
  assert.equal(f.board.getState().message, '');
  assert.equal(f.liveTimers().length, 1);
});

test('서버 적용 전: 한 번 읽어 보고 조용히 넘어간다 — 신호가 와도 다시 부르지 않고, 붙이기도 보내지 않으며, 다시 확인을 누를 때만 읽는다', async () => {
  let ready = false;
  const f = fixture({ rows: [note(1)], listError: () => (ready ? null : new Error(`Error invoking remote method 'office-notes:list': Error: ${OFFICE_NOTES_NOT_READY}`)) });
  f.board.start(); await settle();
  assert.equal(f.board.getState().status, 'not-ready');
  assert.deepEqual(f.board.getState().notes, []);
  for (let i = 0; i < 5; i += 1) f.signal();
  assert.equal(f.liveTimers().length, 0);
  assert.equal(f.runTimers(), 0); await settle();
  assert.equal(count(f.calls, 'list'), 1, '다시 부르는 반복이 없다');
  assert.deepEqual(await f.board.add({ title: '메모', body: '', color: 'yellow' }, 0.5, 0.5), { ok: false, message: '' });
  assert.equal(count(f.calls, 'add'), 0);
  // 서버에 적용된 뒤 사람이 '다시 확인'을 누른다.
  ready = true;
  f.board.retry(); await settle();
  assert.equal(count(f.calls, 'list'), 2);
  assert.equal(f.board.getState().status, 'ready');
  assert.deepEqual(f.titles(), ['메모 1']);
  // 그 뒤로는 신호를 듣는다.
  f.signal();
  assert.equal(f.liveTimers().length, 1);
});

test('읽지 못했을 때: 처음이면 까닭을 보여 주고, 이미 읽어 둔 것이 있으면 그대로 두고 한 줄로만 알린다', async () => {
  let fail: Error | null = new Error('인터넷 연결을 확인해 주세요.');
  const f = fixture({ rows: [note(1)], listError: () => fail });
  f.board.start(); await settle();
  assert.deepEqual([f.board.getState().status, f.board.getState().problem], ['error', '인터넷 연결을 확인해 주세요.']);
  assert.equal(f.liveTimers().length, 0, '스스로 다시 부르지 않는다');
  fail = null;
  f.board.retry();
  assert.equal(f.board.getState().status, 'loading');
  await settle();
  assert.equal(f.board.getState().status, 'ready');
  fail = new Error('잠깐 끊겼어요.');
  f.signal(); f.runTimers(); await settle();
  assert.deepEqual([f.board.getState().status, f.titles(), f.board.getState().message], ['ready', ['메모 1'], '잠깐 끊겼어요.']);
});

test('치운 뒤에는 신호를 듣지 않고, 늦게 온 답으로 화면을 바꾸지 않는다', async () => {
  const f = fixture({ rows: [note(1)] });
  const hold = f.hold('list');
  f.board.start();
  assert.equal(f.hasSignal(), true);
  f.board.dispose();
  assert.equal(f.hasSignal(), false);
  const renders = f.renders();
  hold.resolve(null); await settle();
  assert.equal(f.board.getState().status, 'loading');
  assert.equal(f.renders(), renders);
  assert.equal(f.liveTimers().length, 0);
  // 기다리던 일도 치운 뒤에는 보내지 않는다.
  const g = fixture({ rows: [note(1)] });
  g.board.start(); await settle();
  const first = g.hold('move');
  const one = g.board.move(uuid(1), 0.2, 0.2), two = g.board.move(uuid(1), 0.8, 0.8);
  g.board.dispose();
  assert.equal(g.hasSession(), false);
  first.resolve(null);
  assert.deepEqual([await one, await two], [{ ok: true }, { ok: false, message: OFFICE_NOTES_NOT_SENT }]);
  assert.equal(count(g.calls, 'move'), 1);
});

test('새 메모지의 자리: 겹치지 않는 첫 칸부터, 가득 차면 가장 한가한 칸에 조금씩 비켜서', () => {
  assert.deepEqual(officeNoteSpot([]), { x: 0.12, y: 0.2 });
  assert.deepEqual(officeNoteSpot([{ pos_x: 0.12, pos_y: 0.2 }]), { x: 0.31, y: 0.2 });
  // 첫 줄이 다 찼으면 둘째 줄로.
  const firstRow = [0, 1, 2, 3, 4].map((col) => ({ pos_x: 0.12 + col * 0.19, pos_y: 0.2 }));
  assert.deepEqual(officeNoteSpot(firstRow), { x: 0.12, y: 0.5 });
  const all = [0, 1, 2].flatMap((row) => [0, 1, 2, 3, 4].map((col) => ({ pos_x: 0.12 + col * 0.19, pos_y: 0.2 + row * 0.3 })));
  const packed = officeNoteSpot(all);
  assert.ok(packed.x >= 0 && packed.x <= 1 && packed.y >= 0 && packed.y <= 1);
  const next = officeNoteSpot([...all, { pos_x: packed.x, pos_y: packed.y }]);
  assert.notDeepEqual(next, packed, '같은 자리에 쌓이지 않는다');
});

test('크기(v1.163.0): 바로 보이고 · 버전은 그대로 · 거절되면 그 메모의 크기만 되돌린다 · 같은 크기는 보내지 않는다 · 크기를 모르는 실행 파일은 못 바꾼다', async () => {
  const f = fixture({ rows: [note(1, { created_by: 'alice', created_by_name: '앨리스' }), note(2)] });
  f.board.start();
  await settle();
  assert.equal(f.board.canResize, true);
  const sizeOf = (n: number) => f.board.getState().notes.find((row) => row.id === uuid(n))?.size ?? null;
  const gate = f.hold('resize');
  const sent = f.board.resize(uuid(1), 1.456);
  assert.equal(sizeOf(1), 1.46, '바로 보인다(소수 둘째 자리까지)');
  gate.resolve(undefined);
  assert.deepEqual(await sent, { ok: true });
  assert.deepEqual([sizeOf(1), f.server()[0].size, f.server()[0].version], [1.46, 1.46, 1]);
  assert.deepEqual(await f.board.resize(uuid(1), 1.46), { ok: true });
  assert.equal(count(f.calls, 'resize'), 1, '같은 크기면 보내지 않는다');
  assert.deepEqual(await f.board.resize(uuid(1), 9), { ok: true }, '한도 밖은 한도로 당긴다');
  assert.equal(sizeOf(1), 2);
  const refused = await f.board.resize(uuid(2), 1.5);
  assert.equal(refused.ok, false);
  assert.equal(sizeOf(2), null, '남의 메모는 되돌아간다');
  assert.deepEqual(await f.board.resize(uuid(9), 1.5), { ok: false, message: '' }, '없는 메모');
  const bare = new OfficeNoticeBoard({ bridge: { list: async () => [], add: async () => note(1), update: async () => note(1), move: async () => note(1), setPinned: async () => note(1), remove: async () => ({ ok: true, deleted: true }), onChanged: () => () => undefined }, user: { id: 'alice', name: '앨리스' }, newId: () => uuid(1) });
  assert.equal(bare.canResize, false);
});
