/**
 * 3차 3-8c: 3차의 일곱 조각이 합쳐진 상태를 무작위로 섞어 쓴다.
 *
 * 앞의 두 무작위 시험(officeFloorFuzz · officeSpaceProbeFuzz)은 바닥 · 벽 · 무늬 · 재질을 흔든다. 여기는 그 둘이 돌리지 않는
 * 3차의 조작을 **서로 섞어** 돌린다 — 조각 하나하나는 검증이 끝났고, 한 조각이 다른 조각의 가정을 깨는 자리를 찾으려는 것이다.
 *  - 3-1 창의 모양 · 폭 · 블라인드, 문짝, 벽 재질(유리 · 젖빛 · 난간)과 비침 · 블라인드
 *  - 3-2 방의 종류(실내 ↔ 테라스), 바깥 바닥 무늬
 *  - 3-3 새 가구 놓기, 책상의 모니터 수(놓기 전에 · 놓은 뒤에)
 *  - 3-4 방 이름, 자리 이름표
 *  - 3-5 내 책상 소품(올리기 · 옮기기 · 치우기), 내 모니터 수, 꾸미기에서 내 책상의 옵션을 고르는 길
 *  - 3-7 여럿 고르기(네모 · 방 전부 · Shift) → 옮기기 · 끌기 · 돌리기 · 복제 · 색 · 지우기
 *  - 그 사이사이 바닥 깔기 · 걷어 내기 · 방 합치기 · 내 자리 정하기 · 되돌리기 · 다시 하기
 *
 * 조작 하나마다 보는 것:
 *  (1) 사무실 전체의 불변식(helpers/officeInvariants.ts — 막는 것은 그려지고, 그린 것은 막고, 재질 · 무늬는 그림일 뿐)
 *  (2) 파일에 적을 글(배치 + 내 책상)이 다시 읽히고, 읽은 것이 같고, 한 번 더 적으면 **글자 그대로**다
 *  (3) 배포된 버전(tests/helpers/officeReleased.ts)이 그 파일을 읽는다
 *  (4) 꾸미기의 편집 한 번 = 저장 한 번 = 되돌리기 한 칸: 되돌리면 조작 전의 글자, 다시 하면 조작 뒤의 글자
 *  (5) 아무것도 안 바뀐 조작은 저장하지 않는다. 내 책상에 한 일은 배치를 건드리지 않고, 꾸미기는 내 책상에 해 둔 것을 건드리지 않는다
 *  (6) 편집이 가구끼리의 겹침을 새로 만들지 않는다(옛 버전이 만든 겹침으로 시작한 판에서는 늘지만 않으면 된다)
 *  (7) 고른 것의 목록과 selectedId 가 맞고, 끌던 것이 남지 않는다. 공간(실내 · 테라스)과 내 책상을 셈하는 함수가 던지지 않는다
 * 판이 끝나면 되돌리기를 끝까지, 다시 하기를 끝까지 눌러 가며 칸마다 그때 적어 둔 글자와 견준다(기록 안의 값이 뒤에서 바뀌지 않았는지).
 *
 * 실패하면 씨앗과 그때까지의 순서를 찍는다. 다시 돌리기:
 *   OFFICE_MIXED_SEED=<씨앗> OFFICE_MIXED_STEPS=<걸음> node --test ./tests/officeMixedFuzz.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, OFFICE_MY_DESK_MAX_ITEMS, parseOfficeSavedLayout } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeMyDesk, OfficeProp, OfficeWallItem, OfficeWallItemKind } from '../src/shared/officeLayout.ts';
import { officeDecoToSaved } from '../src/features/office/officeDecoFile.ts';
import { OFFICE_HISTORY_LIMIT, OFFICE_SEAT_SET, officePickProp, sanitizeOfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { OfficeDeskStore } from '../src/features/office/domain/officeDeskStore.ts';
import { OFFICE_DESK_ITEM_KINDS, officeDeskArea, officeDeskItem, officeMyDeskOf, officeMyDeskSaved, officeMyDeskView } from '../src/features/office/domain/officeDeskTop.ts';
import { OFFICE_FLOOR_PATTERN_ORDER } from '../src/features/office/domain/officeFloorArt.ts';
import { OFFICE_FURNITURE_KINDS, officeFurniture, officePropOption, officePropRect, officeSeats } from '../src/features/office/domain/officeFurniture.ts';
import { officeRoomAt } from '../src/features/office/domain/officeGrid.ts';
import type { OfficeGrid, OfficeWallRun } from '../src/features/office/domain/officeGrid.ts';
import { officeRoomNeighbors } from '../src/features/office/domain/officeRooms.ts';
import { officePortals, officeSpaceAt, officeSpaceDoors, officeSpaceOfRoom, officeSpaces } from '../src/features/office/domain/officeSpaces.ts';
import { OFFICE_DOOR_LEAF_ORDER, OFFICE_WINDOW_FORM_ORDER } from '../src/features/office/domain/officeWallSkins.ts';
import { checkOffice } from './helpers/officeInvariants.ts';
import { assertReleasedReadLayout } from './helpers/officeReleased.ts';

const SEEDS = process.env.OFFICE_MIXED_SEED ? [Number(process.env.OFFICE_MIXED_SEED)] : [1, 2, 3, 4, 5, 6, 7, 8];
const STEPS = Number(process.env.OFFICE_MIXED_STEPS) || 110;

/** mulberry32: 같은 씨앗이면 어느 PC 에서나 같은 수. */
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const readLayout = (name: string) => parseOfficeSavedLayout(JSON.parse(readFileSync(new URL(`./fixtures/office/${name}`, import.meta.url), 'utf8')))!;
const HANSOL = readLayout('layout-desks-2026-12-11.json');
const SPLIT = readLayout('layout-split-rooms-2026-12.json');

interface Start { name: string; deco: OfficeDeco; mine?: OfficeMyDesk; clashes: boolean }

/** 한솔의 12-11 배치에서: 방 7 을 테라스로, 첫 의자를 내 자리로, 내 책상에 소품 둘 — 3차를 다 쓴 뒤의 파일. */
function hansolRound3(): Start {
  const rooms = HANSOL.layout.rooms.map((room, index) => (index === 5 ? { ...room, pattern: { kind: 'deck' as const }, kind: 'terrace' as const } : room));
  const chair = HANSOL.layout.props.find((prop) => prop.kind === 'chair' && officeMyDeskOf(HANSOL.layout.props, prop.id))!;
  const props = HANSOL.layout.props.map((prop) => (prop.id === chair.id ? { ...prop, seat: { name: '한솔' } } : prop));
  return {
    name: '한솔의 12-11 배치 + 테라스 · 내 자리 · 내 책상 소품', clashes: false,
    deco: { layout: { ...HANSOL.layout, rooms, props }, mySeat: chair.id },
    mine: { items: [{ kind: 'mug', x: -8, z: 4 }, { kind: 'pot', x: 10, z: 3 }], look: { screens: 2 } },
  };
}

/**
 * 옛 버전(v1.155.0)이 만든 겹침: 그 버전은 3차의 새 가구를 모르고(그리지도 막지도 않는다) 그 자리에 제가 아는 가구를 놓게 둔다.
 * 새 버전은 둘을 같은 칸에 겹친 채 읽는다(sanitizeOfficeDeco 는 바닥 위인지만 본다).
 */
function overlapped(): Start {
  const layout: OfficeLayout = {
    version: 1,
    rooms: [
      { id: 'room-1', name: '사무실', rects: [{ x: 0, z: 0, w: 12, d: 8 }], floor: '#8a6f5a', wall: '#cfc8ba' },
      { id: 'room-2', name: '테라스', rects: [{ x: 0, z: 8, w: 12, d: 3 }], floor: '#9a8468', wall: '#cfc8ba', pattern: { kind: 'paver' }, kind: 'terrace' },
    ],
    wallItems: [{ id: 'door-1', kind: 'door', side: 'N', line: 8, from: 5, to: 6, y0: 0, y1: 2.2 }],
    props: [
      { id: 'p-1', kind: 'drawer', x: 2, z: 2, rot: 0 }, { id: 'p-2', kind: 'plant', x: 2, z: 2, rot: 0 },
      { id: 'p-3', kind: 'bench', x: 5, z: 2, rot: 0 }, { id: 'p-4', kind: 'desk', x: 6, z: 2, rot: 0 },
      { id: 'p-5', kind: 'stool', x: 8, z: 5, rot: 0 }, { id: 'p-6', kind: 'table', x: 8, z: 5, rot: 0 },
      { id: 'p-7', kind: 'fridge', x: 3, z: 5, rot: 0 }, { id: 'p-8', kind: 'chair', x: 3, z: 5, rot: 0 },
      { id: 'p-9', kind: 'armchair', x: 2, z: 9, rot: 0 }, { id: 'p-10', kind: 'sofa', x: 1, z: 9, rot: 0 },
      { id: 'p-11', kind: 'desk', x: 9, z: 1, rot: 0 }, { id: 'p-12', kind: 'chair', x: 9.5, z: 2, rot: 0 },
    ],
    spawn: { x: 6.5, z: 6.5, dir: 'U' },
  };
  return { name: '옛 버전이 새 가구 위에 겹쳐 놓은 배치', deco: { layout, mySeat: 'p-5' }, mine: { items: [{ kind: 'books', x: 0, z: 2 }] }, clashes: true };
}

const STARTS: ReadonlyArray<() => Start> = [
  () => ({ name: '처음 방', deco: { layout: DEFAULT_OFFICE_LAYOUT, mySeat: DEFAULT_OFFICE_MY_SEAT }, clashes: false }),
  hansolRound3,
  overlapped,
  () => ({ name: '12월 초의 나뉜 배치', deco: { layout: SPLIT.layout, mySeat: SPLIT.mySeat }, clashes: false }),
];

/** 길을 막는 가구끼리 겹친 쌍의 수(맞닿은 것은 겹친 것이 아니다. 러그 · 모르는 종류는 세지 않는다). */
function clashes(props: readonly OfficeProp[]): number {
  const rects = props.filter((prop) => officeFurniture(prop.kind)?.solid !== null).map((prop) => officePropRect(prop)).filter((rect) => !!rect);
  let count = 0;
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i]!, b = rects[j]!;
    if (a.x0 < b.x1 - 0.01 && a.x1 > b.x0 + 0.01 && a.z0 < b.z1 - 0.01 && a.z1 > b.z0 + 0.01) count += 1;
  }
  return count;
}

/** 마우스가 이 벽을 '가리키는' 바닥의 자리. */
function aimAt(spot: Pick<OfficeWallRun, 'side' | 'line'>, along: number): { x: number; z: number } {
  return spot.side === 'N' ? { x: along, z: spot.line + 0.3 } : spot.side === 'S' ? { x: along, z: spot.line - 0.3 }
    : spot.side === 'W' ? { x: spot.line + 0.3, z: along } : { x: spot.line - 0.3, z: along };
}

const ROOM_NAMES = ['회의실', '탕비실', '작업실 A', '  흡연 구역  ', '테라스', '', '​', '아주아주아주 긴 이름의 방입니다'];
const SEAT_NAMES = ['한솔', '민지', '', 'A-12', '  새 자리 ', 'ㅤ', '이름이길어도열자까지만'];
const DESK_THINGS = [...OFFICE_DESK_ITEM_KINDS, 'drawn-1', 'nope'];

type Tally = Record<string, number>;
/** 조작의 갈래: edit = 꾸미기의 편집, desk = 내 책상에 한 일, both = 꾸미기에서 내 책상의 옵션을 고름(둘 다 바뀔 수 있다), undo · redo. */
type Kind = 'edit' | 'desk' | 'both' | 'undo' | 'redo';

function run(seed: number, steps: number, startIndex = seed % STARTS.length): Tally {
  const rnd = dice(seed), int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
  const hex = () => `#${Math.floor(rnd() * 0x1000000).toString(16).padStart(6, '0')}`;
  const start = STARTS[startIndex](), log: string[] = [], writes: string[] = [];
  const tally: Tally = {};
  const did = (what: string) => { tally[what] = (tally[what] ?? 0) + 1; };
  /** 이번 조작이 덩어리째 돌리기 · 복제였는가: 덩어리 안의 사이는 따지지 않으므로, 이미 겹쳐 있던 것들은 겹친 채로 돌고 겹친 채로 복제된다. */
  let carried = false;

  const fileText = (deco: OfficeDeco, mine: OfficeMyDesk) => JSON.stringify(officeDecoToSaved(deco, mine));
  // 화면(OfficeView)이 하는 그대로: 어느 쪽이 바뀌든 배치와 내 책상의 지금 값을 함께 적는다.
  const desk: OfficeDeskStore = new OfficeDeskStore({ initial: start.mine, onCommit: (mine) => { writes.push(fileText(store.getState().deco, mine)); } });
  const store: OfficeDecoStore = new OfficeDecoStore({ initial: start.deco, canEdit: true, onCommit: (deco) => { writes.push(fileText(deco, desk.getState())); } });
  store.setOn(true);

  const layout = () => store.getState().deco.layout;
  const edit = () => store.getState().edit;
  const press = (x: number, z: number, add = false) => { store.pointerMove({ x, z }); store.pointerDown({ x, z }, { add }); store.pointerUp(); };
  const centre = (prop: OfficeProp) => { const rect = officePropRect(prop)!; return { x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2 }; };
  const standing = () => layout().props.filter((prop) => officePropRect(prop));
  /** 바닥 위의 한 자리(가끔은 바닥 밖). */
  const floorPoint = (): { x: number; z: number } => {
    const grid = store.getGrid();
    for (let tries = 0; tries < 30; tries++) {
      const cx = int(grid.x0, grid.x0 + grid.w - 1), cz = int(grid.z0, grid.z0 + grid.d - 1);
      if (officeRoomAt(grid, cx, cz) >= 0 || rnd() < 0.05) return { x: cx + pick([0.25, 0.5, 0.75]), z: cz + pick([0.25, 0.5, 0.75]) };
    }
    return { x: grid.x0 + 0.5, z: grid.z0 + 0.5 };
  };
  const toProps = () => { store.setTool('prop'); if (edit().place) store.cancel(); };
  const myDeskView = () => officeMyDeskView(layout().props, store.getState().deco.mySeat, desk.getState(), store.getGrid());

  // ─── 조작들 ───

  const place = (): Kind => {
    store.setTool('prop');
    const kind = rnd() < 0.3 ? pick([OFFICE_SEAT_SET, 'desk', 'stool']) : pick(OFFICE_FURNITURE_KINDS);
    if (edit().place !== kind) store.choose(kind);
    const screens = (kind === 'desk' || kind === OFFICE_SEAT_SET) && rnd() < 0.8 ? pick([0, 2, 3, 1]) : null;
    if (screens !== null) store.setOption('screens', screens);
    const turns = int(0, 3);
    for (let i = 0; i < turns; i++) store.rotate();
    if (rnd() < 0.3) store.pickTint(hex());
    const at = floorPoint(), count = layout().props.length;
    log.push(`place ${kind}${screens === null ? '' : ` screens ${screens}`} turned ${turns} at ${at.x},${at.z}`);
    store.pointerMove(at); store.pointerDown(at); store.pointerUp();
    if (layout().props.length > count) {
      did('placed');
      if (screens !== null) {
        const made = layout().props.slice(count).find((prop) => prop.kind === 'desk')!;
        assert.equal(officePropOption(made, 'screens'), screens, 'the desk is placed with the screens that were chosen for it');
        if (screens !== 1) did('placedWithScreens');
      }
    }
    store.cancel();
    return 'edit';
  };

  const single = (): Kind => {
    toProps();
    const props = standing();
    if (!props.length) { log.push('single: nothing to pick'); return 'edit'; }
    // 자리와 책상을 더 자주 고른다(이름표 · 내 자리 · 모니터 수가 거기에 달렸다)
    const bias = rnd(), seats = props.filter((prop) => officeFurniture(prop.kind)?.seat), desks = props.filter((prop) => prop.kind === 'desk');
    const own = officeMyDeskOf(props, store.getState().deco.mySeat, store.getGrid());
    const aimed = bias < 0.12 && own ? own : bias < 0.4 && seats.length ? pick(seats) : bias < 0.62 && desks.length ? pick(desks) : pick(props), at = centre(aimed);
    press(at.x, at.z);
    const id = edit().selectedId, prop = layout().props.find((item) => item.id === id);
    if (!prop) { log.push(`single: ${aimed.id} was not picked`); return 'edit'; }
    assert.equal(officePickProp(layout().props, at.x, at.z)?.id, prop.id, 'a press picks the piece on top at that spot');
    const template = officeFurniture(prop.kind)!, roll = rnd();
    if (roll < 0.22) {
      const dx = int(-6, 6) / 2, dz = int(-6, 6) / 2;
      log.push(`drag ${prop.kind} ${prop.id} by ${dx},${dz}`);
      store.pointerDown(at); store.pointerMove({ x: at.x + dx, z: at.z + dz }); store.pointerUp();
      if (/^옮겼어요/.test(edit().message)) did('moved');
    } else if (roll < 0.36) {
      log.push(`turn ${prop.kind} ${prop.id}`);
      store.rotate();
    } else if (roll < 0.44) {
      log.push(`remove ${prop.kind} ${prop.id}`);
      store.removeSelected(); did('removed');
    } else if (roll < 0.66 && prop.kind === 'desk') {
      // 꾸미기 패널의 pickOption 그대로: 배치의 값을 바꾸고, 그것이 내 책상이면 내가 덮어 둔 값을 지운다
      const value = pick([0, 1, 2, 3]), mineDesk = officeMyDeskOf(layout().props, store.getState().deco.mySeat, store.getGrid())?.id === prop.id;
      log.push(`screens ${value} on ${prop.id}${mineDesk ? ' (my desk)' : ''}`);
      store.setOption('screens', value);
      assert.equal(officePropOption(layout().props.find((item) => item.id === prop.id)!, 'screens'), value);
      did('screens');
      if (mineDesk) {
        desk.dropLook('screens');
        assert.equal(myDeskView()?.screens, value, 'whichever place chose last is what my desk shows');
        did('screensOnMyDesk');
        return 'both';
      }
    } else if (roll < 0.74 && template.seat) {
      const name = pick(SEAT_NAMES);
      log.push(`seat name ${JSON.stringify(name)} on ${prop.id}`);
      if (store.setSeatName(prop.id, name)) did('seatNames');
    } else if (roll < 0.84 && template.seat) {
      log.push(`my seat: ${prop.id}`);
      store.makeMine();
      if (store.getState().deco.mySeat === prop.id) did('mySeat');
    } else if (roll < 0.92) {
      const tint = template.colors.length && rnd() < 0.5 ? pick(template.colors) : hex();
      log.push(`colour ${tint} on ${prop.kind} ${prop.id}`);
      store.pickTint(tint);
    } else {
      const to = floorPoint();
      log.push(`one more ${prop.kind} ${prop.id} at ${to.x},${to.z}`);
      store.duplicateSelected();
      store.pointerMove(to); store.pointerDown(to); store.pointerUp();
      store.cancel();
    }
    return 'edit';
  };

  const multi = (): Kind => {
    toProps();
    const props = standing(), how = rnd();
    if (props.length < 2) { log.push('multi: too few pieces'); return 'edit'; }
    if (how < 0.4) {
      // 네모: 빈 바닥에서 시작해야 고르기 네모다(가구 위에서 누르면 그 가구를 끈다)
      const about = centre(pick(props));
      let from: { x: number; z: number } | null = null;
      for (let tries = 0; tries < 12 && !from; tries++) {
        const spot = { x: about.x + int(-5, 5) / 2 + 0.2, z: about.z + int(-5, 5) / 2 + 0.2 };
        if (!officePickProp(layout().props, spot.x, spot.z)) from = spot;
      }
      if (from) {
        const to = { x: about.x + int(-4, 4), z: about.z + int(-3, 3) };
        log.push(`band ${from.x},${from.z} > ${to.x},${to.z}`);
        store.pointerMove(from); store.pointerDown(from, { add: rnd() < 0.2 }); store.pointerMove(to); store.pointerUp();
      } else { log.push('whole room (no bare floor for a band)'); store.pickAll(about); }
    } else if (how < 0.7) {
      const at = rnd() < 0.85 ? floorPoint() : null;
      log.push(`whole room at ${at ? `${at.x},${at.z}` : 'nowhere'}`);
      store.pickAll(at);
    } else {
      const count = int(2, 4);
      log.push(`shift-pick ${count}`);
      store.cancel();
      for (let i = 0; i < count; i++) { const at = centre(pick(props)); press(at.x, at.z, i > 0); }
    }
    const picked = store.getState().picked;
    if (picked.length < 2) { log.push(`  (picked ${picked.length})`); return 'edit'; }
    did('groups');
    const members = layout().props.filter((prop) => picked.includes(prop.id)), roll = rnd();
    const tags = members.filter((prop) => prop.seat).length, mySeat = store.getState().deco.mySeat;
    if (roll < 0.25) {
      const [dx, dz] = pick([[1, 0], [-1, 0], [0, 1], [0, -1]] as const);
      log.push(`  nudge ${picked.length} by ${dx},${dz}`);
      assert.equal(store.nudge(dx, dz), true);
      if (/^옮겼어요/.test(edit().message)) did('groupMoves');
    } else if (roll < 0.45) {
      const grabbed = pick(members), at = centre(grabbed), dx = int(-8, 8) / 2, dz = int(-6, 6) / 2;
      log.push(`  drag ${picked.length} by ${grabbed.id}, ${dx},${dz}`);
      store.pointerMove(at); store.pointerDown(at); store.pointerMove({ x: at.x + dx, z: at.z + dz }); store.pointerUp();
      if (/^옮겼어요/.test(edit().message)) did('groupMoves');
    } else if (roll < 0.65) {
      log.push(`  turn ${picked.length}`);
      carried = true;
      store.rotate();
      if (/^돌렸어요/.test(edit().message)) did('groupTurns');
    } else if (roll < 0.80) {
      log.push(`  copy ${picked.length}`);
      carried = true;
      const count = layout().props.length;
      store.duplicateSelected();
      if (layout().props.length > count) {
        did('groupCopies');
        const made = layout().props.slice(count);
        assert.equal(made.length, members.length);
        assert.equal(made.some((prop) => prop.seat), false, 'a copy starts without a name tag');
        assert.equal(store.getState().deco.mySeat, mySeat, 'my seat stays the chair it was');
        assert.deepEqual(made.map((prop) => [prop.kind, prop.rot, prop.tint, prop.look]), members.map((prop) => [prop.kind, prop.rot, prop.tint, prop.look]), 'a copy keeps kind, turn, colour and options');
      }
    } else if (roll < 0.90) {
      const tint = hex();
      log.push(`  colour ${picked.length}: ${tint}`);
      store.pickTint(tint);
    } else {
      log.push(`  remove ${picked.length}`);
      store.removeSelected(); did('groupRemovals');
    }
    // 옮기고 돌리고 칠해도 이름표는 제 의자에 남는다(지우기 · 복제가 아니면 개수가 그대로다)
    if (roll < 0.65 || (roll >= 0.80 && roll < 0.90)) assert.equal(layout().props.filter((prop) => picked.includes(prop.id) && prop.seat).length, tags, 'a move, a turn or a colour leaves the name tags where they were');
    return 'edit';
  };

  const wall = (): Kind => {
    store.setTool('wall'); store.setWallMode('item');
    const grid = store.getGrid(), roll = rnd(), items = layout().wallItems;
    const hang = (kind: OfficeWallItemKind, walls: readonly OfficeWallRun[]) => {
      if (edit().wallKind !== kind) store.chooseWall(kind);
      const run = walls.length ? pick(walls) : null, aim = run ? aimAt(run, run.from + rnd() * (run.to - run.from)) : { x: 0.5, z: 0.5 };
      const count = layout().wallItems.length;
      store.pointerMove(aim); store.pointerDown(aim); store.pointerUp();
      return layout().wallItems.length > count ? layout().wallItems[layout().wallItems.length - 1] : null;
    };
    if (roll < 0.14 || (roll < 0.5 && !items.some((item) => item.kind === 'window'))) {
      const form = pick(OFFICE_WINDOW_FORM_ORDER);
      log.push(`hang a window, shape ${form}`);
      if (edit().wallKind !== 'window') store.chooseWall('window');
      store.chooseWindowForm(form);
      const made = hang('window', grid.walls.filter((run) => run.other < 0));
      if (made) { did('windows'); assert.equal(made.form ?? 'normal', form, 'a window is hung in the shape that was chosen for it'); }
    } else if (roll < 0.26) {
      const leaf = pick(OFFICE_DOOR_LEAF_ORDER), kind = rnd() < 0.7 ? 'door' as const : 'terrace' as const;
      log.push(`hang a ${kind}, leaf ${leaf}`);
      if (edit().wallKind !== kind) store.chooseWall(kind);
      store.chooseDoorLeaf(leaf);
      const made = hang(kind, grid.walls.filter((run) => (kind === 'door' ? run.other >= 0 && (run.side === 'N' || run.side === 'W') : run.other < 0)));
      if (made) { did('doors'); assert.equal(made.leaf ?? 'none', leaf, 'a door is hung with the leaf that was chosen for it'); }
    } else if (roll < 0.30) {
      const kind = pick(['notice', 'calendar', 'whiteboard'] as const);
      log.push(`hang a ${kind}`);
      hang(kind, grid.walls.filter((run) => run.side === 'N'));
    } else if (items.length) {
      if (edit().wallKind) store.chooseWall('');
      const windows = items.filter((found) => found.kind === 'window');
      const item: OfficeWallItem = windows.length && rnd() < 0.55 ? pick(windows) : pick(items), aim = aimAt(item, (item.from + item.to) / 2);
      store.pointerMove(aim); store.pointerDown(aim); store.pointerUp();
      const id = edit().wallId, picked = layout().wallItems.find((found) => found.id === id);
      if (!picked) { log.push(`wall item ${item.id} was not picked`); return 'edit'; }
      const what = rnd();
      if (what < 0.12) { log.push(`unhang ${picked.id}`); store.removeSelected(); }
      else if (what < 0.24) {
        const run = pick(grid.walls), to = aimAt(run, run.from + rnd() * (run.to - run.from));
        log.push(`drag ${picked.id} to ${run.side} ${run.line}`);
        store.pointerDown(aim); store.pointerMove(to); store.pointerUp();
      } else if (picked.kind === 'window') {
        const sub = rnd();
        if (sub < 0.34) { const form = pick(OFFICE_WINDOW_FORM_ORDER); log.push(`window ${picked.id}: shape ${form}`); store.chooseWindowForm(form); if (/^창의 모양을 바꿨어요/.test(edit().message)) did('windowShapes'); }
        else if (sub < 0.67) { const delta = rnd() < 0.6 ? 1 as const : -1 as const; log.push(`window ${picked.id}: width ${delta}`); store.nudgeWindowWidth(delta); if (/^창의 폭/.test(edit().message)) did('windowWidths'); }
        else { const blind = pick([0, 1, 2] as const); log.push(`window ${picked.id}: blind ${blind}`); store.setWindowBlind(blind); if (/^블라인드/.test(edit().message)) did('windowBlinds'); }
      } else if (picked.kind === 'door' || picked.kind === 'terrace') {
        const leaf = pick(OFFICE_DOOR_LEAF_ORDER);
        log.push(`${picked.kind} ${picked.id}: leaf ${leaf}`);
        store.chooseDoorLeaf(leaf);
        if (/^문짝을 바꿨어요/.test(edit().message)) did('doorLeaves');
      } else if (picked.kind === 'whiteboard') {
        const size = pick(['small', 'normal', 'large'] as const);
        log.push(`whiteboard ${picked.id}: ${size}`);
        store.chooseWallSize(size);
      } else log.push(`picked ${picked.id}`);
    } else log.push('wall: nothing hangs yet');
    if (edit().wallKind) store.chooseWall('');
    return 'edit';
  };

  const skin = (): Kind => {
    store.setTool('wall'); store.setWallMode('skin');
    const grid = store.getGrid(), painted = layout().wallSkins ?? [];
    if (rnd() < 0.65 || painted.length === 0) {
      const kind = pick(['glass', 'frost', 'rail', 'glass', 'plain'] as const), run = pick(grid.walls);
      const a = run.from + rnd() * (run.to - run.from), b = a + (rnd() * 2 - 1) * int(0, 6);
      log.push(`paint ${kind} along ${run.side} ${run.line}, ${a.toFixed(2)} > ${b.toFixed(2)}`);
      store.chooseSkin(kind);
      store.pointerMove(aimAt(run, a)); store.pointerDown(aimAt(run, a)); store.pointerMove(aimAt(run, b)); store.pointerUp();
      if (/^칠했어요/.test(edit().message)) did('skins');
    } else {
      const span = pick(painted), upright = span.dir === 'v';
      const run = grid.walls.find((one) => (one.side === 'W' || one.side === 'E') === upright && one.line === span.line && one.from <= span.from && one.to > span.from)!;
      const aim = aimAt(run, span.from + 0.5);
      store.pointerMove(aim); store.pointerDown(aim); store.pointerUp();
      if (rnd() < 0.5) { const dim = pick([1, 2, 3, 4] as const); log.push(`see-through ${dim}`); store.setSkinOption({ dim }); }
      else { const blind = pick([0, 1, 2] as const); log.push(`wall blind ${blind}`); store.setSkinOption({ blind }); }
    }
    store.setWallMode('item');
    return 'edit';
  };

  const room = (): Kind => {
    const rooms = layout().rooms, index = int(0, rooms.length - 1), roll = rnd(), grid = store.getGrid();
    const near = (): [number, number] => { const at = floorPoint(); return [Math.floor(at.x) + int(-1, 1), Math.floor(at.z) + int(-1, 1)]; };
    const sweep = (ax: number, az: number, bx: number, bz: number) => { store.pointerDown({ x: ax + 0.5, z: az + 0.5 }); store.pointerMove({ x: bx + 0.5, z: bz + 0.5 }); store.pointerUp(); };
    if (roll < 0.20) {
      const name = pick(ROOM_NAMES);
      log.push(`name room ${index}: ${JSON.stringify(name)}`);
      if (store.renameRoom(index, name)) did('roomNames');
    } else if (roll < 0.40) {
      const terrace = rnd() < 0.6;
      log.push(`room ${index}: ${terrace ? 'terrace' : 'indoors'}`);
      if (store.setRoomKind(index, terrace)) did('roomKinds');
    } else if (roll < 0.46) {
      const part = rnd() < 0.5 ? 'floor' as const : 'wall' as const, colour = hex();
      log.push(`room ${index}: ${part} ${colour}`);
      store.setRoomColor(index, part, colour);
    } else if (roll < 0.56) {
      const kind = pick(OFFICE_FLOOR_PATTERN_ORDER);
      log.push(`room ${index}: pattern ${kind}`);
      store.setRoomPattern(index, { kind });
    } else if (roll < 0.72) {
      const beside = officeRoomNeighbors(rooms, index), other = beside.length && rnd() < 0.9 ? pick(beside) : int(0, rooms.length);
      log.push(`merge ${other} into ${index}`);
      store.pickRoom(index); store.mergeRoom(other);
      if (/^합쳤어요/.test(edit().message)) did('merges');
    } else if (roll < 0.90) {
      const [ax, az] = near(), mode = rnd() < 0.4 ? 'join' as const : 'new' as const;
      log.push(`lay ${mode} ${ax},${az}`);
      store.setTool('floor'); store.setFloorMode(mode); sweep(ax, az, ax + int(-3, 3), az + int(-2, 2));
      if (layout().rooms.length > rooms.length) did('newRooms');
    } else {
      const [ax, az] = near();
      log.push(`lift ${ax},${az}`);
      store.setTool('erase'); sweep(ax, az, ax + int(-2, 2), az + int(-1, 1));
      if (/^바닥 \d+칸을 걷어 냈어요/.test(edit().message)) did('lifts');
    }
    void grid;
    return 'edit';
  };

  const myDesk = (): Kind => {
    const view = myDeskView();
    if (!view) {
      // 내 책상이 없으면 패널은 까닭만 알린다(올릴 수 없다). 대신 책상 앞의 의자를 내 자리로 정해 본다.
      toProps();
      const seats = standing().filter((prop) => officeFurniture(prop.kind)?.seat && officeMyDeskOf(layout().props, prop.id, store.getGrid()));
      if (!seats.length) { log.push('my desk: no chair at a desk'); return 'edit'; }
      const seat = pick(seats), at = centre(seat);
      press(at.x, at.z);
      log.push(`my seat (for a desk): ${seat.id}`);
      if (edit().selectedId === seat.id) { store.makeMine(); did('mySeat'); }
      return 'edit';
    }
    const mine = desk.getState(), roll = rnd(), index = mine.items.length ? int(0, mine.items.length - 1) : -1;
    if (roll < 0.35 || index < 0) {
      const kind = pick(DESK_THINGS);
      log.push(`my desk: put ${kind}`);
      const at = desk.add(kind, view.screens);
      if (at >= 0) did('deskItems'); else assert.ok(mine.items.length >= OFFICE_MY_DESK_MAX_ITEMS || !officeDeskItem(kind));
    } else if (roll < 0.55) {
      // 끌기: 끄는 동안에는 저장하지 않고, 놓을 때 한 번
      const saved = writes.length;
      log.push(`my desk: drag item ${index}`);
      for (let i = 0; i < 3; i++) { desk.move(index, int(-40, 40), int(-20, 20), view.screens, false); assert.equal(writes.length, saved, 'not saved while dragging'); }
      desk.commit(); did('deskMoves');
    } else if (roll < 0.64) {
      log.push(`my desk: nudge item ${index}`);
      desk.nudge(index, int(-2, 2), int(-2, 2), view.screens);
    } else if (roll < 0.74) {
      log.push(`my desk: take item ${index} away`);
      desk.remove(index);
    } else {
      const value = pick([0, 1, 2, 3]);
      log.push(`my desk: screens ${value}`);
      desk.setScreens(view.desk, value);
      assert.equal(myDeskView()?.screens, value);
      did('myScreens');
    }
    return 'desk';
  };

  // ─── 되돌리기의 그림자: 편집마다 그때의 글자를 적어 둔다 ───
  const decoText = () => JSON.stringify(store.getState().deco);
  let past: string[] = [], future: string[] = [], undone = false;

  const step = (): void => {
    const before = store.getState().deco, beforeText = decoText(), mineBefore = desk.getState(), saved = writes.length, clashed = clashes(before.layout.props);
    // 방금 되돌렸으면 둘에 한 번은 다시 한다(다시 하기는 되돌린 바로 뒤에만 할 것이 있다)
    const roll = undone && rnd() < 0.5 ? 0.99 : rnd();
    let kind: Kind;
    carried = false; undone = false;
    if (roll < 0.09) kind = place();
    else if (roll < 0.34) kind = single();
    else if (roll < 0.50) kind = multi();
    else if (roll < 0.68) kind = wall();
    else if (roll < 0.72) kind = skin();
    else if (roll < 0.84) kind = room();
    else if (roll < 0.93) kind = myDesk();
    else if (roll < 0.98) {
      undone = true;
      kind = 'undo'; log.push('undo');
      const could = store.getState().canUndo;
      assert.equal(could, past.length > 0, 'the undo button is lit exactly when there is a step to take back');
      store.undo();
      if (could) { future.push(beforeText); assert.equal(decoText(), past.pop(), 'undo gives back the layout from before that edit, to the letter'); did('undos'); }
    } else {
      kind = 'redo'; log.push('redo');
      const could = store.getState().canRedo;
      assert.equal(could, future.length > 0);
      store.redo();
      if (could) { past.push(beforeText); assert.equal(decoText(), future.pop(), 'redo gives back the layout from after that edit, to the letter'); did('redos'); }
    }

    const now = store.getState().deco, nowText = decoText(), mine = desk.getState(), text = fileText(now, mine);
    assert.equal(store.isDragging(), false, 'nothing is left being dragged');

    // (4) (5) 한 번의 편집 = 한 번의 저장 = 되돌리기 한 칸
    if (kind === 'edit' || kind === 'both') {
      if (kind === 'edit') assert.equal(mine, mineBefore, 'decorating does not touch what I did to my desk');
      if (now !== before) {
        assert.notEqual(nowText, beforeText, 'a new layout that reads the same as the old one');
        const most = kind === 'both' ? 2 : 1;
        assert.ok(writes.length > saved && writes.length <= saved + most, `one edit, one save (saved ${writes.length - saved} times)`);
        past.push(beforeText); past = past.slice(-OFFICE_HISTORY_LIMIT); future = [];
        store.undo();
        assert.equal(decoText(), beforeText, 'one edit is one step back: the layout from before, to the letter');
        store.redo();
        assert.equal(decoText(), nowText, 'and one step forward again');
        assert.equal(store.getState().deco, now);
        // (6) 편집은 가구끼리의 겹침을 새로 만들지 않는다
        if (!(start.clashes && carried)) assert.ok(clashes(now.layout.props) <= clashed, `an edit left furniture overlapping: ${clashed} pairs before, ${clashes(now.layout.props)} after`);
      } else if (kind === 'edit') assert.equal(writes.length, saved, 'nothing changed, nothing saved');
    } else if (kind === 'desk') {
      assert.equal(now, before, 'what I do to my desk does not touch the layout');
      if (mine !== mineBefore) assert.equal(writes.length, saved + 1, 'one change to my desk, one save'); else assert.equal(writes.length, saved);
    }
    if (writes.length > saved) assert.equal(writes[writes.length - 1], text, 'what was saved last is what is on screen — the layout and my desk together');
    if (!start.clashes) assert.equal(clashes(now.layout.props), 0, 'no two pieces of furniture stand in each other');

    // 배치도 내 책상도 그대로면(거절된 조작) 아래의 검사는 앞 걸음에서 이미 했다
    if (now === before && mine === mineBefore) return;

    // (1) 사무실 전체의 불변식
    const checked = checkOffice(now);

    // (2) 적은 것이 다시 읽히고, 읽은 것이 같고, 다시 적으면 글자 그대로
    const read = parseOfficeSavedLayout(JSON.parse(text));
    assert.ok(read, 'what is saved is read');
    assert.deepEqual(read.layout, now.layout);
    assert.equal(read.mySeat, now.mySeat);
    assert.deepEqual(read.myDesk, officeMyDeskSaved(mine));
    const reread = { layout: read.layout, mySeat: read.mySeat };
    assert.equal(sanitizeOfficeDeco(reread), reread, 'nothing to repair on reading');
    const again = JSON.stringify(officeDecoToSaved(reread, read.myDesk));
    assert.equal(JSON.stringify(officeDecoToSaved(parseOfficeSavedLayout(JSON.parse(again))!, parseOfficeSavedLayout(JSON.parse(again))!.myDesk)), again, 'read and written again, the file is the same to the letter');
    // (3) 배포된 버전이 읽는다
    if (writes.length > saved) assertReleasedReadLayout(JSON.parse(text), `seed ${seed}`);

    // (7) 고른 것 · 공간 · 내 책상
    const state = store.getState(), ids = new Set(now.layout.props.map((prop) => prop.id));
    assert.equal(ids.size, now.layout.props.length, 'furniture ids are unique');
    assert.ok(state.picked.every((id) => ids.has(id)), 'what is picked is there');
    assert.equal(state.edit.selectedId, state.picked.length === 1 ? state.picked[0] : null);
    assert.ok(state.edit.roomIndex < now.layout.rooms.length);
    const grid: OfficeGrid = checked.grid, spaces = officeSpaces(grid);
    now.layout.rooms.forEach((one, index) => assert.equal(officeSpaceOfRoom(spaces, index) > 0, one.kind === 'terrace', `room ${index} is in the space of its kind`));
    officePortals(grid, now.layout.wallItems, spaces); officeSpaceDoors(grid, now.layout.wallItems, spaces);
    for (const seat of officeSeats(now.layout.props)) assert.ok(officeSpaceAt(grid, spaces, seat.x, seat.z) >= 0, `the seat ${seat.id} is on the floor of some space`);
    assert.ok(mine.items.length <= OFFICE_MY_DESK_MAX_ITEMS);
    const view = myDeskView();
    if (view) {
      assert.equal(view.desk.kind, 'desk');
      const area = officeDeskArea(view.screens);
      for (const item of view.items) {
        const size = officeDeskItem(item.kind)!;
        assert.ok(item.x - size.w / 2 >= area.x0 - 1e-6 && item.x + size.w / 2 <= area.x1 + 1e-6 && item.z - size.d / 2 >= area.z0 - 1e-6 && item.z + size.d / 2 <= area.z1 + 1e-6, `${item.kind} is drawn off my desk`);
      }
    }
  };

  try {
    checkOffice(store.getState().deco);
    const first = decoText();
    for (let n = 0; n < steps; n++) step();
    // 끝까지 되돌리고 끝까지 다시 한다: 칸마다 그때 적어 둔 글자 그대로여야 한다(기록 안의 값이 나중에 바뀌지 않았다)
    const last = decoText(), trail: string[] = [];
    while (store.getState().canUndo) { trail.push(decoText()); store.undo(); assert.equal(decoText(), past.pop(), 'undone all the way, step by step'); checkOffice(store.getState().deco); }
    assert.equal(past.length, 0);
    if (trail.length < OFFICE_HISTORY_LIMIT && !future.length) assert.equal(decoText(), first, 'undone to the layout it started from, to the letter');
    while (trail.length) { store.redo(); assert.equal(decoText(), trail.pop(), 'and redone all the way, step by step'); }
    assert.equal(decoText(), last);
    tally.unwound = (tally.unwound ?? 0) + 1;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`seed ${seed} (${start.name}), after step ${log.length}: ${message}\nsteps:\n  ${log.slice(-40).map((line, index) => `${Math.max(0, log.length - 40) + index + 1}. ${line}`).join('\n  ')}\nagain: OFFICE_MIXED_SEED=${seed} OFFICE_MIXED_STEPS=${steps} node --test ./tests/officeMixedFuzz.test.ts`);
  }
  return tally;
}

test(`3차의 조작을 섞은 무작위 편집 ${SEEDS.length}씨앗 × ${STEPS}걸음: 조작마다 저장 검사 · 다시 읽으면 같음 · 되돌리면 조작 전 글자`, (t) => {
  const total: Tally = {};
  t.after(() => t.diagnostic(`주사위가 한 일: ${JSON.stringify(total)}`));
  for (const seed of SEEDS) for (const [what, count] of Object.entries(run(seed, STEPS))) total[what] = (total[what] ?? 0) + count;
  // 주사위가 정말로 그 조작들을 했는지(거절만 당한 판은 아무것도 보이지 못한다)
  if (!process.env.OFFICE_MIXED_SEED) {
    for (const what of ['placed', 'placedWithScreens', 'moved', 'screens', 'seatNames', 'mySeat', 'groups', 'groupMoves', 'groupTurns', 'groupCopies', 'groupRemovals', 'windows', 'windowShapes', 'windowWidths',
      'windowBlinds', 'doors', 'doorLeaves', 'skins', 'roomNames', 'roomKinds', 'merges', 'deskItems', 'deskMoves', 'myScreens', 'undos', 'redos']) {
      assert.ok((total[what] ?? 0) >= 3, `${what}: ${total[what] ?? 0}번 — 주사위가 이 조작을 거의 하지 못했다`);
    }
    assert.equal(total.unwound, SEEDS.length);
  }
});

test('옛 버전이 겹쳐 놓은 배치에서 시작해도 같은 검사를 버틴다(겹침은 늘지 않는다)', () => {
  for (const seed of [21, 22, 23]) run(seed, 70, 2);
});

test('같은 씨앗은 같은 순서로 돈다', () => {
  assert.deepEqual(run(4, 30), run(4, 30));
});
