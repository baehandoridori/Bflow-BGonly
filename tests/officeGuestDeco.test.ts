/**
 * 손님 그림 놓기(v1.164.0) — 무대의 열쇠 · 꾸미는 상자의 배치(domain/officeGuestDeco.ts)와, 맞추는 줄(OfficeSceneSync)의 손님 묶음:
 * 묻고 받기 · 고치면 바로 보이기 · 안 되면 되돌리기 · 그사이 바뀌었으면(PT409) 다시 읽고 한 번 더. 가짜 서버(officeTogetherPreview.ts) 위에서 앱의 다리 그대로 돌린다.
 * 권한 · 한도 · 모양의 규칙은 tests/officeGuestArtDatabase.test.ts(진짜 Postgres)와 officeTogetherPreview.test.ts 가 같은 표(guestArtCases)로 본다.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { officeArtOfKey, officeFurniture } from '../src/features/office/domain/officeFurniture.ts';
import {
  officeGuestArtKey, officeGuestDecoOf, officeGuestEditDeco, officeGuestFixed, officeGuestItemsOf, officeGuestProps, readOfficeGuestDecoFull,
} from '../src/features/office/domain/officeGuestDeco.ts';
import type { OfficeGuestDecoRead } from '../src/features/office/domain/officeGuestDeco.ts';
import { OFFICE_SYNC_NOTES, OfficeSceneSync } from '../src/features/office/domain/officeSceneSync.ts';
import type { OfficeSceneBridge } from '../src/features/office/domain/officeSceneSync.ts';
import { createOfficeTogetherBridge, createOfficeTogetherPreview } from '../src/mocks/officeTogetherPreview.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeAnswer, OfficeSyncHave } from '../src/shared/officeTogether.ts';
import { togetherArt } from './fixtures/office/together-cases.ts';
import { WorldClock } from './helpers/officeTogetherWorld.ts';

const OWNER = '1', ME = '2', MATE = '3';
const value = <T>(answer: OfficeAnswer<T>): T => { assert.equal(answer.ok, true, JSON.stringify(answer)); return (answer as { value: T }).value; };
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((done) => setImmediate(done)); };
// 1×1 칸만 쓴다: 표의 그림(togetherArt)은 글의 길이만 맞추어, 두 칸짜리는 바이트 수까지 보는 앱의 읽기를 지나지 못한다.
const stand = togetherArt('art-s11-1', 'A'), flat = togetherArt('art-f11-2', 'B');
const item = (id: string, art: string, x: number, z: number, rot: 0 | 1 | 2 | 3 = 0) => ({ id, art, x, z, rot });

test('열쇠: 손님 그림은 <계정>/<그림 id> 라 두 사람의 같은 이름이 겹치지 않고, 모양은 그림 id 에서 읽는다 · 사무실의 그림 id 는 그대로다', () => {
  assert.equal(officeGuestArtKey(ME, 'art-s21-3'), `${ME}/art-s21-3`);
  assert.equal(officeArtOfKey(`${ME}/art-s21-3`), 'art-s21-3');
  assert.equal(officeArtOfKey('art-s21-3'), 'art-s21-3');
  assert.equal(officeArtOfKey('desk'), 'desk');
  assert.equal(officeArtOfKey(`${ME}/desk`), `${ME}/desk`, '그림이 아닌 것은 손님의 열쇠가 아니다');
  assert.deepEqual([officeFurniture(`${ME}/art-s21-3`)?.w, officeFurniture(`${ME}/art-f12-1`)?.d], [officeFurniture('art-s21-3')?.w, officeFurniture('art-f12-1')?.d]);
});

test('묶음 읽기: 그림 파일의 읽기를 그대로 쓰고, 하나라도 어긋나면 통째로 읽지 않는다 · null 은 다 치운 것', () => {
  const deco = { arts: [stand, flat], items: [item('g-1', 'art-s11-1', 1.5, 2)] };
  assert.deepEqual(readOfficeGuestDecoFull(deco), deco);
  assert.equal(readOfficeGuestDecoFull(null), null);
  // 세운 그림의 옆면 · 뒷면(v1.164.0)은 버리지 않는다(무대가 보는 방향에 따라 그 면을 그린다). null 은 없는 면이다.
  const faced = { ...stand, side: togetherArt('art-s11-1', 'C').data, back: null };
  assert.deepEqual(readOfficeGuestDecoFull({ ...deco, arts: [faced, flat] })?.arts, [{ id: stand.id, data: stand.data, side: faced.side }, flat]);
  for (const bad of [{ ...deco, items: [item('g-1', 'art-s11-9', 0, 0)] }, { ...deco, items: [item('g-1', 'art-s11-1', 0, 0), item('g-1', 'art-f11-2', 1, 1)] },
    { ...deco, arts: [{ ...stand, data: stand.data.slice(4) }] }, { arts: [stand] }, []]) assert.equal(readOfficeGuestDecoFull(bad), undefined, JSON.stringify(bad).slice(0, 80));
});

test('꾸미는 상자의 배치: 사무실의 것 + 손님들의 것(사람 차례), 방 · 벽은 같은 객체 · 내 것만 고르고 내 것만 뽑으며 방금 놓은 것의 이름이 겹치면 번호를 붙인다', () => {
  const decos = new Map<string, OfficeGuestDecoRead>([
    [MATE, { arts: [stand], items: [item('g-1', 'art-s11-1', 3.5, 3.5)] }],
    [ME, { arts: [stand, flat], items: [item('p-1', 'art-s11-1', 1.5, 1.5, 1), item('g-2', 'art-f11-2', 2.5, 2.5)] }],
  ]);
  const props = officeGuestProps(decos);
  assert.deepEqual(props.map((prop) => [prop.id, prop.kind]), [[`g:${ME}:p-1`, `${ME}/art-s11-1`], [`g:${ME}:g-2`, `${ME}/art-f11-2`], [`g:${MATE}:g-1`, `${MATE}/art-s11-1`]]);
  const office = { layout: { ...DEFAULT_OFFICE_LAYOUT, props: [{ id: 'p-1', kind: 'desk', x: 5, z: 5, rot: 0 as const }] }, mySeat: null };
  const edit = officeGuestEditDeco(office, decos);
  assert.equal(edit.layout.rooms, office.layout.rooms);
  assert.equal(edit.layout.wallItems, office.layout.wallItems);
  assert.equal(edit.layout.props.length, 4);
  const fixed = officeGuestFixed(ME, new Set(office.layout.props.map((prop) => prop.id)));
  assert.deepEqual(edit.layout.props.map((prop) => fixed(prop.id)), [true, false, false, true], '사무실의 가구와 남의 것은 고를 수 없다');
  // 내가 하나 더 놓았다(상자가 준 새 이름이 내 것과 겹친다).
  const placed = { ...edit.layout, props: [...edit.layout.props, { id: 'p-1', kind: `${ME}/art-s11-1`, x: 4.5, z: 4.5, rot: 0 as const }] };
  assert.equal(fixed('p-1'), true, '사무실의 가구와 같은 이름이면 고를 수 없다 — 상자는 사무실의 것과 겹치지 않는 새 이름을 준다');
  const mine = officeGuestItemsOf({ ...placed, props: placed.props.map((prop, at) => (at === 4 ? { ...prop, id: 'p-2' } : prop)) }, ME, fixed);
  assert.deepEqual(mine, [item('p-1', 'art-s11-1', 1.5, 1.5, 1), item('g-2', 'art-f11-2', 2.5, 2.5), item('p-2', 'art-s11-1', 4.5, 4.5)]);
  const twice = officeGuestItemsOf({ ...edit.layout, props: [...edit.layout.props, { id: `g:${ME}:p-1`, kind: `${ME}/art-s11-1`, x: 0.5, z: 0.5, rot: 0 }] }, ME, fixed);
  assert.deepEqual(twice.map((one) => one.id), ['p-1', 'g-2', 'p-1-2']);
  assert.equal(officeGuestDecoOf([], []), null, '아무것도 없으면 다 치운 것');
  assert.deepEqual(officeGuestDecoOf([stand], [item('g-1', 'art-s11-1', 0, 0), item('g-2', 'art-f11-2', 0, 0)])?.items.map((one) => one.id), ['g-1'], '없는 그림을 가리키는 것은 뺀다');
});

/** 가짜 서버 하나와, 그것을 쓰는 손님(ME)의 맞추는 줄. */
async function world(saveDeco?: (api: ReturnType<typeof createOfficeTogetherBridge>['api']) => OfficeSceneBridge['saveDeco']) {
  const values = new Map<string, string>(), clock = new WorldClock();
  clock.time = Date.UTC(2026, 11, 18, 3);
  let tail: Promise<unknown> = Promise.resolve();
  const storage = { get length() { return values.size; }, key: (n: number) => [...values.keys()][n] ?? null, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, text: string) => { values.set(key, text); }, removeItem: (key: string) => { values.delete(key); }, clear: () => values.clear() };
  const server = () => createOfficeTogetherPreview({
    users: () => [{ id: OWNER, name: '배한솔' }, { id: ME, name: '장삐쭈' }, { id: MATE, name: '허혜원' }], storage: () => storage, now: () => clock.time,
    locks: { request<T>(_name: string, run: () => Promise<T>): Promise<T> { const turn = tail.then(run); tail = turn.catch(() => undefined); return turn; } },
    openChannel: () => ({ postMessage: () => undefined, addEventListener: () => undefined }),
  });
  const person = (id: string) => createOfficeTogetherBridge({
    server: server(), storage: () => storage, now: () => clock.time, openLive: () => ({ postMessage: () => undefined, addEventListener: () => undefined, close: () => undefined }), online: () => [],
    session: () => ({ actor: { id }, assertCurrent: () => undefined }),
  });
  const owner = person(OWNER), mate = person(MATE), { api } = person(ME), wire: OfficeSyncHave[] = [];
  value(await owner.api.officeSceneSave!({ expected: 0, requestId: '00000000-0000-4000-8000-000000000001', unanswered: [], format: 1, layout: DEFAULT_OFFICE_LAYOUT, arts: [], drop: [] }, OWNER));
  for (const id of [ME, MATE]) value(await owner.api.officeAccessSetViewer!(id, true));
  let serial = 0;
  const bridge: OfficeSceneBridge = {
    sync: (have) => { wire.push(structuredClone(have)); return api.officeSceneSync!(structuredClone(have), ME); },
    saveScene: async () => { throw new Error('손님은 배치를 보내지 않는다'); }, saveMe: async () => ({ ok: true, value: { version: 1 } }),
    readFile: async () => null, writeFile: async () => true,
    ...(saveDeco ? { saveDeco: saveDeco(api) } : { saveDeco: (who, expected, deco) => api.officeDecoSave!(who, expected, deco, ME) }),
  };
  const sync = new OfficeSceneSync({
    bridge, clock, me: ME, owner: false, canSave: true, opened: { stored: false, writable: true, known: true }, lines: new Map(), newId: () => `00000000-0000-4000-9000-${String(++serial).padStart(12, '0')}`,
    host: { scene: () => ({ layout: DEFAULT_OFFICE_LAYOUT, arts: [] }), me: () => ({ desk: { items: [] }, avatar: null }), applyScene: async () => undefined, applyMe: async () => undefined, editing: () => false },
  });
  const heard = async () => { sync.signal(); for (const until = clock.time + 6_000; ;) { const next = clock.take(until); if (!next) { clock.time = until; break; } clock.time = Math.max(clock.time, next.at); next.run(); await settle(); } await settle(); };
  return { sync, owner, mate, api, wire, heard, state: () => sync.getState() };
}

test('맞추는 줄: 늘 묻고 바뀐 사람의 것만 받는다 · 고치면 저장 전부터 보이고 · 안 되면 서버의 것으로 돌아가며 · 그사이 바뀌었으면 다시 읽고 한 번 더 보낸다', async () => {
  const at = await world();
  value(await at.mate.api.officeDecoSave!(MATE, 0, { arts: [stand], items: [item('g-1', 'art-s11-1', 3.5, 3.5)] }, MATE));
  await at.sync.start();
  assert.deepEqual(at.wire[0].deco, {}, '가진 것이 없어도 칸은 싣는다');
  const first = at.state().decos!;
  assert.deepEqual([...first.keys()], [MATE]);
  assert.equal(at.sync.canSaveDeco(), true);
  await at.heard();
  assert.deepEqual(at.wire.at(-1)!.deco, { [MATE]: 1 });
  assert.equal(at.state().decos, first, '같은 답이면 같은 객체다');

  // 내 묶음: 저장하기 전부터 보인다.
  const mine = { arts: [stand, flat], items: [item('g-1', 'art-f11-2', 1.5, 1.5)] };
  const saving = at.sync.saveDeco(ME, () => mine);
  assert.deepEqual(at.state().decos!.get(ME), mine, '고친 것은 바로 보인다');
  assert.equal(await saving, '');
  await at.heard();
  assert.deepEqual(at.state().decos!.get(ME), mine);
  assert.equal(at.wire.at(-1)!.deco![ME], 1);

  // 그사이 다른 PC 에서 바꿨다: PT409 → 다시 읽고 고침을 다시 얹어 보낸다.
  value(await at.api.officeDecoSave!(ME, 1, { arts: [stand], items: [] }, ME));
  assert.equal(await at.sync.saveDeco(ME, (cur) => cur && { arts: cur.arts, items: [...cur.items, item('g-9', 'art-s11-1', 6.5, 6.5)] }), '');
  assert.deepEqual(at.state().decos!.get(ME)?.items.map((one) => one.id), ['g-9'], '다시 읽은 것 위에 얹었다');

  // 사무실의 주인이 치웠다: 다시 받으면 사라진다.
  value(await at.owner.api.officeDecoSave!(ME, 3, null, OWNER));
  await at.heard();
  assert.equal(at.state().decos!.has(ME), false);
  at.sync.dispose();
});

test('안 되면 되돌린다: 저장이 거절되면 서버의 것으로 돌아가고 한 줄을 준다 · 서버에 그 자리가 없으면(옛 서버) decos 는 null 이고 고칠 수 없다', async () => {
  const at = await world(() => async () => ({ ok: false, why: 'refused', message: '저장할 그림의 모양이 올바르지 않아요.' }));
  await at.sync.start();
  const saving = at.sync.saveDeco(ME, () => ({ arts: [stand], items: [] }));
  assert.equal(at.state().decos!.has(ME), true);
  assert.notEqual(await saving, '');
  assert.equal(at.state().decos!.has(ME), false, '되돌렸다');
  at.sync.dispose();

  const old = await world();
  const sync = (old.sync as unknown as { bridge: OfficeSceneBridge }).bridge.sync;
  (old.sync as unknown as { bridge: OfficeSceneBridge }).bridge.sync = async (have) => {
    const answer = await sync(have);
    if (!answer.ok) return answer;
    const { deco: _deco, ...rest } = answer.value;
    return { ok: true, value: rest };
  };
  await old.sync.start();
  assert.equal(old.state().decos, null);
  assert.equal(old.sync.canSaveDeco(), false);
  assert.equal(await old.sync.saveDeco(ME, () => null), OFFICE_SYNC_NOTES.errandFailed);
  old.sync.dispose();
});

/** 소스 글(작업 폴더는 CRLF 일 수 있다). */
const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('화면: 손님의 단추는 쓸 수 있을 때만 · 손님이 놓은 것은 걷기의 칸 지도에 들지 않는다(무대는 그리기만) · 손님의 패널에는 그린 그림 묶음만 있다', () => {
  const hook = source('../src/features/office/useOfficeGuestDeco.tsx');
  assert.match(hook, /const able = !owner && !!me && !!access && !!deco && !!art && ready && decos !== null && !!sync\?\.canSaveDeco\(\);/);
  const stage = source('../src/features/office/render/OfficeStage.ts');
  assert.match(stage, /guests = this\.deco === this\.options\.deco \? this\.guestProps : \[\];\n\s*scene\.setProps\(guests\.length > 0 \? \[\.\.\.props, \.\.\.guests\] : props,/, '손님의 것이 없으면 무대에 넘기는 목록이 그 전과 같다');
  assert.doesNotMatch(stage.slice(stage.indexOf('setGuests('), stage.indexOf('setEditDeco(')), /grid/i, '손님의 것으로 칸 지도를 만들지 않는다');
  const panel = source('../src/features/office/ui/OfficeGuestDecoPanel.tsx');
  assert.deepEqual([...panel.matchAll(/<DecoGroup id="([^"]+)"/g)].map((match) => match[1]), ['office-guest-art-title', 'office-deco-selected']);
  assert.doesNotMatch(panel, /setTool|DecoChoices|OfficeFloorSection|DecoColor/);
});
