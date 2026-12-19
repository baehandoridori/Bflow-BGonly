/**
 * 게임은 실제로 할 때만 앉는다 + '파티 구함'(v1.170.0 — 한솔 결정 13). 진짜 무대(OfficeStage)를 가짜 그림판으로 세워 본다.
 *  - 게임방을 열기만 하면(F · '게임' 단추 · 참가) 캐릭터는 그 자리에 그대로다. 앉아 있던 의자에서도 일어나지 않는다.
 *  - 대기실을 접으면(파티 구함) 무대가 다시 키를 받아 돌아다닌다. 게임방이 화면을 덮는 동안에는 받지 않는다.
 *  - 판이 시작되면 탁자에 앉고, 판이 끝나거나 방을 나가면 일어나 앉기 전 자리(의자면 그 의자)로 돌아간다.
 *  - F 로 연 방은 그 탁자, 위쪽 메뉴로 연 방은 판을 시작할 때 내게서 가까운 빈 탁자를 쓴다.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeProp } from '../src/shared/officeLayout.ts';
import { nearestFreeClubTable, officeClubTableKey, officeClubTables } from '../src/features/office/domain/officeClubSeats.ts';
import { officeFPrompt } from '../src/features/office/domain/officeInteract.ts';
import { runOfficeStage } from './helpers/officeStageHarness.ts';

type Inside = { seatId: string | null; sit(seat: unknown): void; seatOf(id: string): unknown; walker: { x: number; z: number } };
const inside = (stage: unknown) => stage as Inside;
const roster = [{ id: 'u1', bot: false }, { id: 'bot-1', bot: true, name: '연습 상대 1' }];
const where = (run: Awaited<ReturnType<typeof runOfficeStage>>) => { const { x, z } = run.dev.stats().me; return { x: +x.toFixed(3), z: +z.toFixed(3) }; };

test('결정 13: 게임방을 열기만 하면 그 자리에 있고, 판이 시작되면 탁자에 앉고, 끝나면 앉기 전 자리로 돌아간다', async (t) => {
  const run = await runOfficeStage({ myId: 'u1', terracePreview: true });
  t.after(() => run.stage.dispose());
  run.frames(2);
  const before = where(run);
  assert.equal(run.stage.clubSit(), true);
  run.frames(2);
  assert.equal(run.dev.stats().seated, false, '로비 · 대기실만 열면 앉지 않는다');
  assert.deepEqual(where(run), before, '그 자리 그대로');
  assert.equal(run.stage.clubTable(), 0, "위쪽 메뉴로 연 방은 방을 만들 때 탁자를 싣지 않는다");
  assert.notEqual(run.stage.clubNearTable(), 0, '판을 시작할 때 쓸 가까운 탁자(배치에 탁자가 없으면 임시 탁자)');
  // 판이 시작됐다 — 참가자는 탁자에 앉는다.
  run.stage.clubHold(run.stage.clubNearTable(), roster, 0);
  run.stage.clubGuests(1);
  run.frames(2);
  assert.equal(run.dev.stats().seated, true, '판이 시작되면 앉는다');
  assert.notDeepEqual(where(run), before);
  // 판이 끝났다(결과) — 일어나 앉기 전 자리로.
  run.stage.clubHold(0, []);
  run.stage.clubGuests(0);
  run.frames(2);
  assert.equal(run.dev.stats().seated, false);
  assert.deepEqual(where(run), before, '앉기 전 자리로 돌아간다');
  // 다시 판을 시작했다가 방을 나간다 — 역시 돌아간다.
  run.stage.clubHold(run.stage.clubNearTable(), roster, 0);
  run.frames(1);
  assert.equal(run.dev.stats().seated, true);
  run.stage.clubExit();
  run.frames(2);
  assert.equal(run.dev.stats().seated, false);
  assert.deepEqual(where(run), before);
});

test('결정 13: 의자에 앉아 있다 게임방을 열면 그대로 앉아 있고, 판이 끝나면 그 의자로 돌아간다', async (t) => {
  const run = await runOfficeStage({ myId: 'u1', terracePreview: true });
  t.after(() => run.stage.dispose());
  run.frames(2);
  const me = inside(run.stage);
  me.sit(me.seatOf('p-14'));
  assert.equal(me.seatId, 'p-14');
  assert.equal(run.stage.clubSit(), true);
  assert.equal(me.seatId, 'p-14', '열기만 해서는 일어나지 않는다');
  run.stage.clubHold(run.stage.clubNearTable(), roster, 0);
  assert.notEqual(me.seatId, 'p-14');
  assert.ok(me.seatId, '판이 시작되면 탁자로');
  run.stage.clubHold(0, []);
  assert.equal(me.seatId, 'p-14', '끝나면 앉아 있던 의자로');
  run.stage.clubExit();
  assert.equal(me.seatId, 'p-14', '게임방을 닫아도 원래 앉아 있던 의자에서는 일어나지 않는다');
});

test('결정 13: 대기실을 접으면(파티 구함) 무대가 키를 받아 돌아다니고, 다시 펴면 받지 않는다', async (t) => {
  const run = await runOfficeStage({ myId: 'u1', terracePreview: true });
  t.after(() => run.stage.dispose());
  run.frames(2);
  assert.equal(run.stage.clubSit(), true);
  const walk = () => {
    const from = where(run);
    run.key('keydown', { code: 'ArrowDown', key: 'ArrowDown' }); run.frames(20); run.key('keyup', { code: 'ArrowDown', key: 'ArrowDown' });
    run.key('keydown', { code: 'ArrowRight', key: 'ArrowRight' }); run.frames(20); run.key('keyup', { code: 'ArrowRight', key: 'ArrowRight' });
    run.frames(2);
    const to = where(run);
    return Math.hypot(to.x - from.x, to.z - from.z);
  };
  assert.equal(walk(), 0, '게임방이 화면을 덮는 동안은 걷지 않는다');
  run.stage.clubCover(false);
  assert.ok(walk() > 0.3, '접어 두면 돌아다닌다');
  run.stage.clubCover(true);
  assert.equal(walk(), 0);
  // 접어 둔 채 판이 시작되면 게임방이 펴지고(OfficeView) 그 자리에서 탁자로 간다 — 판이 끝나면 걸어간 그 자리로 돌아온다.
  run.stage.clubCover(false);
  walk();
  const wandered = where(run);
  run.stage.clubCover(true);
  run.stage.clubHold(run.stage.clubNearTable(), roster, 0);
  assert.equal(run.dev.stats().seated, true);
  run.stage.clubHold(0, []);
  assert.deepEqual(where(run), wandered);
});

test('결정 13: 판을 시작할 때의 탁자 — 아무도 앉지 않은 탁자 가운데 가장 가까운 것, 모두 차 있으면 가장 가까운 것', () => {
  const board = (id: string, x: number): OfficeProp => ({ id, kind: 'gameboard', x, z: 1, rot: 0 });
  const tables = officeClubTables([board('near', 2), board('far', 12)]);
  const near = officeClubTableKey('near'), far = officeClubTableKey('far');
  assert.equal(nearestFreeClubTable(tables, { x: 3, z: 3 }, new Set()), near);
  const busy = new Set([tables.find((t) => t.key === near)!.seats[0].id]);
  assert.equal(nearestFreeClubTable(tables, { x: 3, z: 3 }, busy), far, '누가 앉은 탁자는 건너뛴다');
  const all = new Set(tables.flatMap((t) => t.seats.map((s) => s.id).slice(0, 1)));
  assert.equal(nearestFreeClubTable(tables, { x: 3, z: 3 }, all), near, '모두 차 있으면 가까운 것');
  assert.equal(nearestFreeClubTable([], { x: 0, z: 0 }, new Set()), 0);
  void DEFAULT_OFFICE_LAYOUT;
});

test('결정 13: 머리 위 표시와 F 안내 — 방장은 "○○ 파티 구함 (n/정원)", 탁자 곁 F 는 게임을 연다', () => {
  assert.equal(officeFPrompt({ type: 'club', id: 't-1' }), 'F 보드게임 열기');
  const people = readFileSync(new URL('../src/features/office/render/officePeople.ts', import.meta.url), 'utf8');
  assert.match(people, /meta\.textContent=invite\.game\+' 파티 구함 \('\+invite\.count\+'\/'\+invite\.max\+'\)';/);
  // 게임방: 앉히는 것은 보드 · 카드게임이 실제로 시작된 참가자뿐 — 대기 · 구경 · 결과에서는 빈 명단(앉기 전 자리로).
  const host = readFileSync(new URL('../src/features/office/club/ClubHost.tsx', import.meta.url), 'utf8');
  assert.match(host, /const seated=!!room&&phase==='play'&&room\.game!=='freeze';\s*const sitting=seated&&!!roster\?\.some\(p=>p\.id===clientId\);/);
  assert.match(host, /stage\.clubHold\(seated\?tableKey:0,seated\?roster:\[\],sitting\?roster\?\.findIndex\(p=>p\.id===clientId\):-1\);/);
  // 방을 만들거나 참가하면 대기실을 접는다(연습 상대와 바로 시작하는 판은 접지 않는다). 판이 시작되면 편다.
  assert.match(host, /if\(\(cmd\.type==='create'&&!cmd\.quick\)\|\|cmd\.type==='join'\)foldRef\.current\?\.\(true\);/);
  assert.match(host, /useEffect\(\(\)=>\{if\(folded&&room&&phase!=='waiting'\)foldRef\.current\?\.\(false\)\},\[folded,room,phase\]\);/);
  // 접어 둔 동안은 사무실의 단추 · 채팅 · 옆 패널이 다시 보인다(게임방이 화면을 덮을 때만 감춘다).
  const css = readFileSync(new URL('../src/features/office/club/club.css', import.meta.url), 'utf8');
  assert.match(css, /\.office-view:has\(>\.club-host:not\(\.club-folded\)\)>\.bae-strip/);
  assert.doesNotMatch(css, /\.office-view:has\(>\.club-host\)/);
  const view = readFileSync(new URL('../src/features/office/OfficeView.tsx', import.meta.url), 'utf8');
  assert.match(view, /\{\(!club \|\| clubFolded\) && live\.button\}/);
  assert.match(view, /\{\(!club \|\| clubFolded\) && live\.panel\}/);
});
