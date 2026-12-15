/**
 * 사무실 공지 게시판(PR 1-6): 미리보기용 가짜 서버(src/mocks/officePreviewStore.ts 의 createOfficeNotesPreviewStore).
 * 서버 래퍼와 같은 규칙·문구로 답하는지, 새로 고쳐도 남는지, 다른 창에 내용 없는 신호만 가는지 본다.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { OFFICE_NOTES_PREVIEW_KEY, createOfficeNotesPreviewStore } from '../src/mocks/officePreviewStore.ts';
import { OFFICE_NOTES_MAX, OFFICE_NOTES_REFUSAL } from '../src/shared/officeNotes.ts';

const alice = { id: 'alice', name: '앨리스', role: 'user' }, bob = { id: 'bob', name: '밥', role: 'user' }, admin = { id: 'root', name: '관리자', role: 'admin' };
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return { map, getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value); } };
}
/** 창 둘이 같이 쓰는 가짜 BroadcastChannel. */
function channelHub() {
  const open = new Set<{ listener: ((event: { data: unknown }) => void) | null }>();
  const posted: unknown[] = [];
  return {
    posted,
    openChannel: () => {
      const self: { listener: ((event: { data: unknown }) => void) | null } = { listener: null };
      open.add(self);
      return {
        postMessage(message: unknown) { posted.push(message); for (const other of open) if (other !== self) other.listener?.({ data: message }); },
        addEventListener(_type: 'message', listener: (event: { data: unknown }) => void) { self.listener = listener; },
        close() { open.delete(self); },
      };
    },
  };
}
function fixture(storage = memoryStorage(), hub = channelHub(), firstId = 100) {
  let tick = 0, serial = firstId;
  const store = createOfficeNotesPreviewStore({
    storage, locks: null, openChannel: hub.openChannel,
    now: () => new Date(Date.UTC(2026, 11, 11, 1, 0, tick++)).toISOString(), newId: () => uuid(serial++),
  });
  return { store, storage, hub };
}
const draft = (title = '회식', body = '금요일 7시', color = 'yellow') => ({ title, body, color });

test('붙이기: 글을 다듬고 붙인 사람은 계정이 정한다. 새로 고쳐도(새 저장소 객체로 읽어도) 남는다', async () => {
  const { store, storage } = fixture();
  const row = await store.add(alice, uuid(1), draft('  금요일   회식 ', ' 7시\r\n\r\n\r\n강남 '), 0.25, 1.4);
  assert.deepEqual(row, {
    id: uuid(1), title: '금요일 회식', body: '7시\n\n강남', color: 'yellow', pos_x: 0.25, pos_y: 1, pinned: false,
    created_by: 'alice', created_by_name: '앨리스', created_at: '2026-12-11T01:00:00.000Z', updated_at: '2026-12-11T01:00:00.000Z', version: 1,
  });
  const again = fixture(storage);
  assert.deepEqual(await again.store.list(), [row]);
  assert.ok(storage.map.get(OFFICE_NOTES_PREVIEW_KEY));
});

test('붙이기: 같은 번호를 같은 사람이 다시 보내면 한 장 그대로, 다른 사람이면 거절. 틀린 입력과 가득 찬 게시판도 서버와 같은 글', async () => {
  const { store } = fixture();
  const first = await store.add(alice, uuid(1), draft(), 0.5, 0.5);
  assert.deepEqual(await store.add(alice, uuid(1), draft('다른 글'), 0.1, 0.1), first);
  await assert.rejects(store.add(bob, uuid(1), draft(), 0.5, 0.5), { message: OFFICE_NOTES_REFUSAL.taken });
  assert.equal((await store.list()).length, 1);
  await assert.rejects(store.add(alice, uuid(2), draft(' ', '\n'), 0.5, 0.5), { message: OFFICE_NOTES_REFUSAL.text });
  await assert.rejects(store.add(alice, uuid(2), draft('가'.repeat(41)), 0.5, 0.5), { message: OFFICE_NOTES_REFUSAL.text });
  await assert.rejects(store.add(alice, uuid(2), draft('메모', '', 'black'), 0.5, 0.5), { message: OFFICE_NOTES_REFUSAL.request });
  await assert.rejects(store.add(alice, 'note-2', draft(), 0.5, 0.5), { message: OFFICE_NOTES_REFUSAL.request });
  await assert.rejects(store.add(alice, uuid(2), draft(), Number.NaN, 0.5), { message: OFFICE_NOTES_REFUSAL.request });
  for (let n = 2; n <= OFFICE_NOTES_MAX; n += 1) await store.add(alice, uuid(n), draft(`메모 ${n}`), 0.5, 0.5);
  await assert.rejects(store.add(alice, uuid(OFFICE_NOTES_MAX + 1), draft(), 0.5, 0.5), { message: OFFICE_NOTES_REFUSAL.full });
  // 가득 차 있어도 이미 붙은 번호를 다시 보낸 것은 그대로 돌려준다.
  assert.deepEqual(await store.add(alice, uuid(1), draft(), 0.5, 0.5), first);
});

test('고치기: 붙인 사람만, 내가 본 버전일 때만. 버전은 고칠 때만 오른다', async () => {
  const { store } = fixture();
  await store.add(alice, uuid(1), draft(), 0.5, 0.5);
  await assert.rejects(store.update(bob, uuid(1), 1, draft('밥이 고침')), { message: OFFICE_NOTES_REFUSAL.editOthers });
  await assert.rejects(store.update(admin, uuid(1), 1, draft('관리자가 고침')), { message: OFFICE_NOTES_REFUSAL.editOthers });
  const edited = await store.update(alice, uuid(1), 1, draft('  고친   제목 ', '새 글', 'green'));
  assert.deepEqual([edited.title, edited.body, edited.color, edited.version], ['고친 제목', '새 글', 'green', 2]);
  assert.notEqual(edited.updated_at, edited.created_at);
  await assert.rejects(store.update(alice, uuid(1), 1, draft('옛 버전으로')), { message: OFFICE_NOTES_REFUSAL.conflict });
  await assert.rejects(store.update(alice, uuid(9), 1, draft()), { message: OFFICE_NOTES_REFUSAL.gone });
  await assert.rejects(store.update(alice, uuid(1), 2, draft('', '')), { message: OFFICE_NOTES_REFUSAL.text });
  const moved = await store.move(bob, uuid(1), 0.9, 0.1);
  assert.deepEqual([moved.pos_x, moved.pos_y, moved.version], [0.9, 0.1, 2]);
});

test('옮기기는 누구나, 고정은 관리자만, 고정된 메모는 관리자만 옮긴다', async () => {
  const { store } = fixture();
  await store.add(alice, uuid(1), draft(), 0.5, 0.5);
  await assert.rejects(store.setPinned(alice, uuid(1), true), { message: OFFICE_NOTES_REFUSAL.pinAdmin });
  const pinned = await store.setPinned(admin, uuid(1), true);
  assert.deepEqual([pinned.pinned, pinned.version], [true, 1]);
  await assert.rejects(store.move(alice, uuid(1), 0.1, 0.1), { message: OFFICE_NOTES_REFUSAL.movePinned });
  assert.equal((await store.move(admin, uuid(1), 0.1, 0.1)).pos_x, 0.1);
  assert.equal((await store.setPinned(admin, uuid(1), false)).pinned, false);
  assert.equal((await store.move(bob, uuid(1), 0.3, 0.3)).pos_x, 0.3);
  await assert.rejects(store.setPinned(admin, uuid(9), true), { message: OFFICE_NOTES_REFUSAL.gone });
  await assert.rejects(store.setPinned(admin, uuid(1), 'yes'), { message: OFFICE_NOTES_REFUSAL.request });
  await assert.rejects(store.move(bob, uuid(9), 0.3, 0.3), { message: OFFICE_NOTES_REFUSAL.gone });
});

test('지우기: 붙인 사람과 관리자. 이미 없는 메모는 deleted:false', async () => {
  const { store } = fixture();
  await store.add(alice, uuid(1), draft(), 0.5, 0.5);
  await store.add(bob, uuid(2), draft('밥의 메모'), 0.5, 0.5);
  await assert.rejects(store.remove(bob, uuid(1)), { message: OFFICE_NOTES_REFUSAL.deleteOthers });
  assert.deepEqual(await store.remove(alice, uuid(1)), { ok: true, deleted: true });
  assert.deepEqual(await store.remove(alice, uuid(1)), { ok: true, deleted: false });
  assert.deepEqual(await store.remove(admin, uuid(2)), { ok: true, deleted: true });
  assert.deepEqual(await store.list(), []);
});

test('신호: 바뀔 때마다 이 창의 구독자와 다른 창에 한 번씩, 내용 없이. 거절된 일과 없는 메모 지우기는 알리지 않는다', async () => {
  const storage = memoryStorage(), hub = channelHub();
  const one = fixture(storage, hub, 100), two = fixture(storage, hub, 200);
  let mine = 0, theirs = 0;
  const offMine = one.store.subscribe(() => { mine += 1; });
  two.store.subscribe(() => { theirs += 1; });
  await one.store.add(alice, uuid(1), draft(), 0.5, 0.5);
  assert.deepEqual([mine, theirs], [1, 1]);
  // 다른 창은 신호를 받고 다시 읽어야 내용을 안다(신호에는 내용이 없다).
  assert.equal(JSON.stringify(hub.posted).includes('회식'), false);
  assert.equal((await two.store.list()).length, 1);
  await one.store.move(bob, uuid(1), 0.2, 0.2);
  await assert.rejects(one.store.remove(bob, uuid(1)));
  await one.store.remove(alice, uuid(9));
  await one.store.add(alice, uuid(1), draft(), 0.5, 0.5); // 같은 번호 다시 — 바뀐 것이 없다
  assert.deepEqual([mine, theirs], [2, 2]);
  offMine();
  await two.store.remove(alice, uuid(1));
  assert.deepEqual([mine, theirs], [2, 3]);
});

test('저장소가 깨졌거나 쓸 수 없어도 멈추지 않는다: 깨진 값은 빈 게시판, 쓸 수 없으면 이 창의 기억으로', async () => {
  const broken = fixture(memoryStorage({ [OFFICE_NOTES_PREVIEW_KEY]: '{not json' }));
  assert.deepEqual(await broken.store.list(), []);
  const mixed = fixture(memoryStorage({ [OFFICE_NOTES_PREVIEW_KEY]: JSON.stringify([{ id: 'x' }, null]) }));
  assert.deepEqual(await mixed.store.list(), []);
  const locked = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
  const store = createOfficeNotesPreviewStore({ storage: locked, locks: null, openChannel: null, newId: () => uuid(500) });
  await store.add(alice, uuid(1), draft(), 0.5, 0.5);
  assert.equal((await store.list()).length, 1);
  const none = createOfficeNotesPreviewStore({ storage: null, locks: null, openChannel: null, newId: () => uuid(501) });
  await none.add(alice, uuid(1), draft(), 0.5, 0.5);
  assert.equal((await none.list())[0].title, '회식');
});

test('크기(v1.163.0): 붙인 사람만 · 0.6~2 · 버전은 그대로 · 같은 크기면 신호가 없다 · 고치기와 옮기기는 크기를 지우지 않는다', async () => {
  const { store, hub } = fixture();
  await store.add(alice, uuid(1), draft(), 0.5, 0.5);
  const sent = hub.posted.length;
  const sized = await store.resize(alice, uuid(1), 1.5);
  assert.deepEqual([sized.size, sized.version], [1.5, 1]);
  assert.equal(hub.posted.length, sent + 1);
  await store.resize(alice, uuid(1), 1.5);
  assert.equal(hub.posted.length, sent + 1, '같은 크기면 신호가 없다');
  for (const [who, size, says] of [[bob, 1.2, OFFICE_NOTES_REFUSAL.resizeOthers], [admin, 1.2, OFFICE_NOTES_REFUSAL.resizeOthers], [alice, 0.59, OFFICE_NOTES_REFUSAL.request], [alice, 2.01, OFFICE_NOTES_REFUSAL.request], [alice, '1', OFFICE_NOTES_REFUSAL.request]] as const) {
    await assert.rejects(store.resize(who, uuid(1), size), { message: says }, `${who.id} ${size}`);
  }
  await assert.rejects(store.resize(alice, uuid(9), 1.2), { message: OFFICE_NOTES_REFUSAL.gone });
  const edited = await store.update(alice, uuid(1), 1, draft('바뀐 글'));
  const moved = await store.move(bob, uuid(1), 0.2, 0.3);
  assert.deepEqual([edited.size, moved.size], [1.5, 1.5]);
});
