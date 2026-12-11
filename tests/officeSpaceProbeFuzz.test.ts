/**
 * 독립 검증(2차 2-1): 무작위 편집으로 '붙여 깐 바닥 · 합친 방 · 걷어 낸 바닥'을 흔들어 본다.
 *
 * 만든 쪽의 무작위 테스트(tests/officeFloorFuzz.test.ts)와 일부러 다르게 했다.
 *  - 난수(xorshift32)와 씨앗이 다르고, 연산의 비중이 다르다: 큰 네모 · 방 안에서 시작해 옆방을 가로지르는 끌기 · 걷어 내기 · 합치기가 많다.
 *  - 재는 자가 다르다(tests/helpers/officeSpaceProbe.ts): 벽 평면도가 아니라 장면에 실제로 선 상자를 읽고, 칸 지도도 따로 셈한다.
 *  - 편집 사이사이에 캐릭터를 실제 걷기 함수로 걷게 한다(키로 밀기 · 눌러서 가기). 한 걸음마다 몸이 벽·빈 땅에 걸치지 않아야 한다.
 *  - 3차 3-1: 사이사이에 벽의 재질(유리 · 젖빛 유리 · 난간)을 칠하고 고친다. 유리도 난간도 '서 있는 벽'이라 아래의 검사는 그대로다 —
 *    막힌 변마다 상자가 서 있고, 상자끼리 겹치지 않고, 몸과 가스가 넘어가지 않는다.
 *
 * 실패하면 씨앗과 그때까지의 순서를 찍는다. 다시 돌리기:
 *   OFFICE_PROBE_SEED=<씨앗> OFFICE_PROBE_STEPS=<걸음> node --test ./tests/officeSpaceProbeFuzz.test.ts
 *   OFFICE_PROBE_RUNS=<개수> 로 씨앗을 더 많이 돌린다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { DEFAULT_OFFICE_LAYOUT, officeSavedLayoutProblem, parseOfficeSavedLayout } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeWallItemKind } from '../src/shared/officeLayout.ts';
import { sanitizeOfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { OFFICE_BODY_RADIUS, officeHits, officeNearestFree } from '../src/features/office/domain/officeGrid.ts';
import type { OfficeWallRun } from '../src/features/office/domain/officeGrid.ts';
import { createOfficeWalker, sendOfficeWalker, stepOfficeWalker } from '../src/features/office/domain/officeMove.ts';
import { officeRoomNeighbors } from '../src/features/office/domain/officeRooms.ts';
import { bodyClear, createProbeScene, edgeSides, edgeState, ownerAt, probeOffice, spaceModel } from './helpers/officeSpaceProbe.ts';
import type { SpaceModel } from './helpers/officeSpaceProbe.ts';

function randomOf(seed: number): () => number {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 0x100000000; };
}

const scene = createProbeScene();
const hansol = parseOfficeSavedLayout(JSON.parse(readFileSync(new URL('./fixtures/office/layout-split-rooms-2026-12.json', import.meta.url), 'utf8')));
assert.ok(hansol);

/** 시작 배치 셋: 처음 방, 한솔의 나뉜 배치, 작은 방 넷이 한 점에서 만나는 배치. */
const STARTS: ReadonlyArray<() => OfficeDeco> = [
  () => ({ layout: DEFAULT_OFFICE_LAYOUT, mySeat: 'p-17' }),
  () => ({ layout: hansol.layout, mySeat: hansol.mySeat }),
  () => ({
    mySeat: null,
    layout: {
      version: 1, wallItems: [], props: [], spawn: { x: 0.5, z: 0.5, dir: 'D' },
      rooms: [[0, 0], [3, 0], [0, 3], [3, 3]].map(([x, z], i) => ({ id: `room-${i + 1}`, name: `방 ${i + 1}`, rects: [{ x, z, w: 3, d: 3 }], floor: '#8a6f5a', wall: '#cfc8ba' })),
    },
  }),
];

const KINDS = ['desk', 'chair', 'sofa', 'table', 'shelf', 'cabinet', 'partition', 'plant', 'rug'];

/**
 * 눌러서 가는 동안 재는 몸의 크기. 칸 가운데가 아닌 자리에서 첫 칸으로 곧게 갈 때, 그 길은 0.25칸마다 찍어서만 살피므로(1차부터)
 * 벽 모서리를 몇 cm 스칠 수 있다(가장 깊어도 0.09칸, 화면에서는 보이지 않는다). 그보다 깊이 들어가면 잡는다. 끝자리는 온전한 몸으로 잰다.
 */
const WALK_BODY = OFFICE_BODY_RADIUS - 0.1;

/** 새로 깔린 칸(앞에는 빈 땅, 뒤에는 바닥). */
function freshCells(before: SpaceModel, after: SpaceModel): Array<{ cx: number; cz: number }> {
  const fresh: Array<{ cx: number; cz: number }> = [];
  for (let cz = after.z0; cz < after.z0 + after.d; cz++) for (let cx = after.x0; cx < after.x0 + after.w; cx++) {
    if (ownerAt(after, cx, cz) >= 0 && ownerAt(before, cx, cz) < 0) fresh.push({ cx, cz });
  }
  return fresh;
}

/**
 * '이어 붙이기'의 약속: 새로 깔린 칸은 어느 것도 섬이 아니다 — 자기가 든 방의 '앞서 있던 칸'까지 같은 방의 칸만 밟아 닿는다.
 * (새 방이 생겼다면 그 칸들은 앞서 있던 어느 바닥과도 변을 맞대지 않는다.)
 */
function joinProblems(before: SpaceModel, after: SpaceModel, roomsBefore: number, roomsAfter: number): string[] {
  const fresh = freshCells(before, after);
  if (!fresh.length) return [];
  const key = (cx: number, cz: number) => `${cx}:${cz}`, isFresh = new Set(fresh.map((c) => key(c.cx, c.cz)));
  if (roomsAfter > roomsBefore) {
    for (const { cx, cz } of fresh) for (const [nx, nz] of [[cx - 1, cz], [cx + 1, cz], [cx, cz - 1], [cx, cz + 1]]) {
      if (!isFresh.has(key(nx, nz)) && ownerAt(after, nx, nz) >= 0) return [`깔린 바닥에 닿았는데 새 방이 됐다: 칸 (${cx}, ${cz})`];
    }
    return [];
  }
  // 앞서 있던 칸에서 같은 방의 칸만 밟아 번져 간다.
  const reached = new Set<string>(), stack: Array<{ cx: number; cz: number }> = [];
  for (let cz = after.z0; cz < after.z0 + after.d; cz++) for (let cx = after.x0; cx < after.x0 + after.w; cx++) {
    if (ownerAt(after, cx, cz) >= 0 && !isFresh.has(key(cx, cz))) { reached.add(key(cx, cz)); stack.push({ cx, cz }); }
  }
  while (stack.length) {
    const { cx, cz } = stack.pop() as { cx: number; cz: number }, room = ownerAt(after, cx, cz);
    for (const [nx, nz] of [[cx - 1, cz], [cx + 1, cz], [cx, cz - 1], [cx, cz + 1]]) {
      if (reached.has(key(nx, nz)) || ownerAt(after, nx, nz) !== room) continue;
      reached.add(key(nx, nz)); stack.push({ cx: nx, cz: nz });
    }
  }
  const island = fresh.find((c) => !reached.has(key(c.cx, c.cz)));
  return island ? [`이어 붙인 바닥이 섬이 됐다(닿은 방과 벽으로 갈림): 칸 (${island.cx}, ${island.cz}) — 방 ${ownerAt(after, island.cx, island.cz)}`] : [];
}

/** 자료가 서로 맞는지: 방마다 칸이 있고, 네모가 겹치지 않고, 벽붙이 밑에 벽이 있고, 내 자리 · 처음 서는 자리가 살아 있다. */
function structureProblems(deco: OfficeDeco, model: SpaceModel): string[] {
  const problems: string[] = [], layout = deco.layout;
  const file = { version: 1, layout, mySeat: deco.mySeat };
  const refusal = officeSavedLayoutProblem(file);
  if (refusal) problems.push(`저장할 수 없는 배치: ${refusal}`);
  else {
    try { assert.deepEqual(parseOfficeSavedLayout(JSON.parse(JSON.stringify(file))), file); } catch { problems.push('저장한 것과 읽은 것이 다르다'); }
  }
  const owned = new Array(layout.rooms.length).fill(0), covered = new Map<string, number>();
  for (const owner of model.owner) if (owner >= 0) owned[owner] += 1;
  layout.rooms.forEach((room, index) => {
    if (!owned[index]) problems.push(`칸이 없는 방: ${room.id}`);
    for (const r of room.rects) for (let cz = r.z; cz < r.z + r.d; cz++) for (let cx = r.x; cx < r.x + r.w; cx++) {
      const k = `${cx}:${cz}`;
      if (covered.has(k)) problems.push(`네모가 겹친다: 칸 (${cx}, ${cz}) — 방 ${covered.get(k)} 와 방 ${index}`);
      covered.set(k, index);
    }
  });
  for (const item of layout.wallItems) {
    const vertical = item.side === 'W' || item.side === 'E';
    for (let at = Math.floor(item.from + 1e-6); at < Math.ceil(item.to - 1e-6); at++) {
      const state = edgeState(model, vertical, item.line, at), [a, b] = edgeSides(model, vertical, item.line, at);
      const ok = item.kind === 'door' ? state === 'door' : state === 'wall' && (item.kind === 'window' || item.kind === 'terrace' ? a < 0 || b < 0 : item.side === 'N' && b >= 0);
      if (!ok) { problems.push(`벽붙이가 설 벽이 없다: ${item.id}(${item.side} ${item.line}, ${item.from}~${item.to}) — 그 변은 ${state}`); break; }
    }
  }
  if (sanitizeOfficeDeco(deco) !== deco) problems.push('바닥 밖의 가구나 없는 내 자리가 남아 있다');
  if (ownerAt(model, Math.floor(layout.spawn.x), Math.floor(layout.spawn.z)) < 0) problems.push('처음 서는 자리에 바닥이 없다');
  return problems.slice(0, 6);
}

/** 주사위가 실제로 한 일(거절만 당한 판은 아무것도 증명하지 못한다). */
const TALLY = { laid: 0, lifted: 0, pressed: 0, merged: 0, hung: 0, placed: 0, undone: 0, walked: 0, split: 0, painted: 0 };

function run(seed: number, steps: number): void {
  const random = randomOf(seed), int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
  const initial = STARTS[seed % STARTS.length]();
  let saved: OfficeDeco | null = null;
  const store = new OfficeDecoStore({ initial, canEdit: true, onCommit: (deco) => { saved = deco; } });
  const me = createOfficeWalker(initial.layout.spawn);
  store.setStanders(() => [me]);
  store.setOn(true);
  const log: string[] = [];
  // 되돌리기의 그림자: 배치가 바뀔 때마다 깊은 사본을 쌓아 두고, 되돌리기 · 다시 하기 뒤의 배치와 견준다.
  let timeline: OfficeDeco[] = [structuredClone(initial)], cursor = 0;
  const fail = (step: number, problems: string[]): never => {
    if (process.env.OFFICE_PROBE_DUMP) writeFileSync(process.env.OFFICE_PROBE_DUMP, JSON.stringify({ version: 1, layout: store.getState().deco.layout, mySeat: store.getState().deco.mySeat }));
    throw new Error(`무작위 편집 실패 — 씨앗 ${seed}, ${step}걸음째\n${problems.join('\n')}\n--- 순서 ---\n${log.join('\n')}\n` +
      `다시 돌리기: OFFICE_PROBE_SEED=${seed} OFFICE_PROBE_STEPS=${step + 1} node --test ./tests/officeSpaceProbeFuzz.test.ts`);
  };
  const at = (cx: number, cz: number) => ({ x: cx + 0.5, z: cz + 0.5 });
  const foot = (wall: OfficeWallRun, along: number) => (wall.side === 'N' ? { x: along, z: wall.line + 0.3 } : wall.side === 'S' ? { x: along, z: wall.line - 0.3 }
    : wall.side === 'W' ? { x: wall.line + 0.3, z: along } : { x: wall.line - 0.3, z: along });

  // 재질 칠하기(3차 3-1)의 주사위는 따로 둔다: 아래의 편집은 재질이 없던 때와 같은 수를 굴린다.
  const paint = randomOf(seed * 131 + 977), SKINS = ['glass', 'frost', 'rail', 'glass', 'rail', 'frost', 'plain'] as const;
  /** 벽 하나를 골라 그 벽을 따라 끌어 재질을 칠하거나, 칠해 둔 벽을 눌러 골라 비침 · 블라인드를 바꾸거나 보통 벽으로 돌린다. 한 일을 글로 돌려준다. */
  const repaint = (): string => {
    const grid = store.getGrid(), painted = store.getState().deco.layout.wallSkins ?? [];
    let what: string;
    store.setTool('wall'); store.setWallMode('skin');
    if (paint() < 0.75 || !painted.length) {
      const wall = grid.walls[Math.floor(paint() * grid.walls.length)], kind = SKINS[Math.floor(paint() * SKINS.length)];
      const a = wall.from + paint() * (wall.to - wall.from), b = a + (paint() * 2 - 1) * 8;
      store.chooseSkin(kind);
      store.pointerMove(foot(wall, a)); store.pointerDown(foot(wall, a)); store.pointerMove(foot(wall, b)); store.pointerUp();
      what = `칠하기 ${kind} ${wall.side}${wall.line} ${a.toFixed(1)}→${b.toFixed(1)}`;
    } else {
      const span = painted[Math.floor(paint() * painted.length)], upright = span.dir === 'v';
      const wall = grid.walls.find((run) => (run.side === 'W' || run.side === 'E') === upright && run.line === span.line && run.from <= span.from && run.to > span.from) as OfficeWallRun;
      const aim = foot(wall, span.from + 0.5), roll = paint();
      store.pointerMove(aim); store.pointerDown(aim); store.pointerUp();
      if (roll < 0.4) store.setSkinOption({ dim: (1 + Math.floor(paint() * 4)) as 1 | 2 | 3 | 4 });
      else if (roll < 0.8) store.setSkinOption({ blind: Math.floor(paint() * 3) as 0 | 1 | 2 });
      else store.removeSelected();
      what = `칠한 벽 고치기 ${span.dir}${span.line} ${span.from}~${span.to}`;
    }
    store.setWallMode('item');
    return what;
  };

  for (let step = 0; step < steps; step++) {
    // 재질: 걸음 셋에 하나쯤. 바뀌었으면 저장으로 넘어갔는지 보고, 되돌리기의 그림자에 한 단계로 쌓는다(한 번 칠하기 = 한 단계).
    if (paint() < 0.36) {
      const was = store.getState().deco, modelWas = JSON.stringify(spaceModel(was.layout).doors.size) + JSON.stringify([...spaceModel(was.layout).owner]);
      const what = repaint(), now = store.getState().deco;
      log.push(`${step}: ${what}${now !== was ? '' : ' (그대로)'} — ${store.getState().edit.message}`);
      if (now !== was) {
        TALLY.painted += 1;
        const problems: string[] = [];
        if (saved !== now) problems.push('칠한 재질이 저장으로 넘어가지 않았다');
        if (now.layout.rooms !== was.layout.rooms || now.layout.wallItems !== was.layout.wallItems || now.layout.props !== was.layout.props) problems.push('재질을 칠했는데 방 · 벽붙이 · 가구가 달라졌다');
        const modelNow = spaceModel(now.layout);
        if (JSON.stringify(modelNow.doors.size) + JSON.stringify([...modelNow.owner]) !== modelWas) problems.push('재질을 칠했는데 걷는 지도가 달라졌다');
        if (problems.length) fail(step, problems);
        timeline = [...timeline.slice(0, cursor + 1), structuredClone(now)]; cursor += 1;
      }
    }
    const before = store.getState().deco, modelBefore = spaceModel(before.layout), grid = store.getGrid();
    const roll = random() * 100;
    let kind = '', joined = false;
    const corner = () => ({ cx: int(modelBefore.x0 - 3, modelBefore.x0 + modelBefore.w + 2), cz: int(modelBefore.z0 - 3, modelBefore.z0 + modelBefore.d + 2) });
    const span = () => (random() < 0.2 ? int(4, 14) : int(0, 4));
    if (roll < 34) {
      // 바닥 깔기. 셋에 하나는 일부러 방 안의 칸에서 끌기 시작한다(옆방을 가로질러 나가는 끌기를 만든다).
      const mode = roll < 24 ? 'join' : 'new';
      let a = corner();
      if (random() < 0.34) {
        const floor: Array<{ cx: number; cz: number }> = [];
        for (let cz = modelBefore.z0; cz < modelBefore.z0 + modelBefore.d; cz++) for (let cx = modelBefore.x0; cx < modelBefore.x0 + modelBefore.w; cx++) if (ownerAt(modelBefore, cx, cz) >= 0) floor.push({ cx, cz });
        a = pick(floor);
      }
      const b = { cx: a.cx + (random() < 0.5 ? -1 : 1) * span(), cz: a.cz + (random() < 0.5 ? -1 : 1) * span() };
      store.setTool('floor'); store.setFloorMode(mode);
      store.pointerDown(at(a.cx, a.cz)); store.pointerMove(at(b.cx, b.cz)); store.pointerUp();
      kind = `깔기(${mode}) (${a.cx},${a.cz})→(${b.cx},${b.cz})`; joined = mode === 'join';
    } else if (roll < 52) {
      const a = corner(), b = { cx: a.cx + (random() < 0.5 ? -1 : 1) * span(), cz: a.cz + (random() < 0.5 ? -1 : 1) * span() };
      store.setTool('erase');
      store.pointerDown(at(a.cx, a.cz)); store.pointerMove(at(b.cx, b.cz)); store.pointerUp();
      kind = `걷어 내기 (${a.cx},${a.cz})→(${b.cx},${b.cz})`;
    } else if (roll < 58) {
      // 깔린 바닥 옆의 빈칸 하나를 누른다.
      const spots: Array<{ cx: number; cz: number }> = [];
      for (let cz = modelBefore.z0 - 1; cz <= modelBefore.z0 + modelBefore.d; cz++) for (let cx = modelBefore.x0 - 1; cx <= modelBefore.x0 + modelBefore.w; cx++) {
        if (ownerAt(modelBefore, cx, cz) < 0 && [[cx - 1, cz], [cx + 1, cz], [cx, cz - 1], [cx, cz + 1]].some(([nx, nz]) => ownerAt(modelBefore, nx, nz) >= 0)) spots.push({ cx, cz });
      }
      const spot = pick(spots);
      store.setTool('floor'); store.setFloorMode('join');
      store.pointerDown(at(spot.cx, spot.cz)); store.pointerUp();
      kind = `한 칸 누르기 (${spot.cx},${spot.cz})`; joined = true;
    } else if (roll < 71) {
      const pairs: Array<[number, number]> = [];
      before.layout.rooms.forEach((_, i) => { for (const j of officeRoomNeighbors(before.layout.rooms, i)) pairs.push([i, j]); });
      if (pairs.length) {
        const [keep, absorb] = pick(pairs);
        store.setTool('floor'); store.pickRoom(keep); store.mergeRoom(absorb);
        kind = `합치기 ${keep} ← ${absorb}`;
      } else kind = '합치기(맞닿은 방 없음)';
    } else if (roll < 84) {
      // 벽에 붙이기: 문은 방 사이 벽, 창문·테라스 문은 바깥벽, 보드는 북쪽 벽.
      const what: OfficeWallItemKind = roll < 77 ? 'door' : roll < 80 ? pick(['window', 'terrace'] as const) : pick(['whiteboard', 'notice', 'calendar'] as const);
      const walls = grid.walls.filter((wall) => (what === 'door' ? wall.other >= 0 && (wall.side === 'N' || wall.side === 'W') : what === 'window' || what === 'terrace' ? wall.other < 0 : wall.side === 'N'));
      if (walls.length) {
        const wall = pick(walls), aim = foot(wall, wall.from + random() * (wall.to - wall.from));
        store.setTool('wall');
        if (store.getState().edit.wallKind !== what) store.chooseWall(what);
        if (what === 'whiteboard') store.chooseWallSize(pick(['small', 'normal', 'large'] as const));
        store.pointerMove(aim); store.pointerDown(aim); store.pointerUp();
        kind = `붙이기 ${what} @(${aim.x.toFixed(2)},${aim.z.toFixed(2)})`;
      } else kind = `붙이기 ${what}(벽 없음)`;
    } else if (roll < 89) {
      const place = pick(KINDS), spot = { x: modelBefore.x0 + random() * modelBefore.w, z: modelBefore.z0 + random() * modelBefore.d };
      store.setTool('prop');
      if (store.getState().edit.place !== place) store.choose(place);
      for (let turns = int(0, 3); turns > 0; turns--) store.rotate();
      store.pointerMove(spot); store.pointerDown(spot); store.pointerUp();
      kind = `가구 ${place} @(${spot.x.toFixed(2)},${spot.z.toFixed(2)})`;
    } else if (roll < 96) {
      store.undo(); kind = '되돌리기';
    } else {
      store.redo(); kind = '다시 하기';
    }
    const state = store.getState(), deco = state.deco, changed = deco !== before;
    log.push(`${step}: ${kind}${changed ? '' : ' (그대로)'} — ${state.edit.message}`);
    if (log.length > 14) log.shift();
    if (changed) {
      const what = kind.startsWith('깔기') ? 'laid' : kind.startsWith('걷어') ? 'lifted' : kind.startsWith('한 칸') ? 'pressed' : kind.startsWith('합치기') ? 'merged'
        : kind.startsWith('붙이기') ? 'hung' : kind.startsWith('가구') ? 'placed' : 'undone';
      TALLY[what] += 1;
      // 한 번의 끌기로 두 방이 함께 넓어진 것(옆방을 건너가 깐 덩어리가 있었다).
      if (/^(넓혔어요|이어 붙였어요): [^(]* · /.test(state.edit.message)) TALLY.split += 1;
    }

    const model = spaceModel(deco.layout), problems: string[] = [];
    if (changed && saved !== deco) problems.push('바뀐 배치가 저장으로 넘어가지 않았다');
    // 되돌리기의 그림자.
    if (changed) {
      if (kind === '되돌리기') { cursor -= 1; if (cursor < 0) { timeline = [structuredClone(deco)]; cursor = 0; } }
      else if (kind === '다시 하기') cursor += 1;
      else { timeline = [...timeline.slice(0, cursor + 1), structuredClone(deco)]; cursor += 1; }
      try { assert.deepEqual(deco, timeline[cursor]); } catch { problems.push(`${kind} 뒤의 배치가 그때의 배치와 다르다`); }
    }
    problems.push(...structureProblems(deco, model));
    if (changed && joined) problems.push(...joinProblems(modelBefore, model, before.layout.rooms.length, deco.layout.rooms.length));
    // 재는 쪽의 난수는 따로 둔다: 몇 걸음을 돌리든 같은 씨앗이면 같은 편집 순서가 나온다(다시 돌리기가 그대로 재현된다).
    problems.push(...probeOffice(deco.layout as OfficeLayout, randomOf(seed * 31 + step), { scene, heavy: step % 5 === 4 || step === steps - 1 }));
    if (problems.length) fail(step, problems);

    // 걷기: 무대처럼 찍어 둔 길을 버리고 한 장 진행한 뒤, 키로 밀거나 눌러서 간다. 한 걸음마다 몸이 벽·빈 땅에 걸치지 않는다.
    const now = store.getGrid();
    me.path = []; me.goal = null;
    stepOfficeWalker(me, now, { x: 0, z: 0 }, 1 / 60);
    if (officeNearestFree(now, me.x, me.z) && (officeHits(now, me.x, me.z) || !bodyClear(model, me.x, me.z))) fail(step, [`편집 뒤에 캐릭터가 벽이나 빈 땅에 끼었다: (${me.x}, ${me.z})`]);
    if (!officeHits(now, me.x, me.z)) {
      const input = { x: int(-1, 1), z: int(-1, 1) };
      for (let frame = 0; frame < 40; frame++) {
        stepOfficeWalker(me, now, input, 1 / 60);
        if (!bodyClear(model, me.x, me.z)) fail(step, [`키(${input.x}, ${input.z})로 걷다가 몸이 벽이나 빈 땅에 걸쳤다: (${me.x}, ${me.z})`]);
      }
      const from = { x: me.x, z: me.z };
      if (random() < 0.5 && sendOfficeWalker(me, now, model.x0 + random() * model.w, model.z0 + random() * model.d)) {
        const route = JSON.stringify(me.path.slice(0, 4));
        TALLY.walked += 1;
        for (let frame = 0; frame < 3000 && (me.goal || me.path.length); frame++) {
          stepOfficeWalker(me, now, { x: 0, z: 0 }, 1 / 60);
          if (!bodyClear(model, me.x, me.z, WALK_BODY)) fail(step, [`눌러서 가다가 몸이 벽이나 빈 땅에 걸쳤다: (${me.x}, ${me.z}) — 출발 (${from.x}, ${from.z}), 길 ${route}…`]);
        }
        if (!bodyClear(model, me.x, me.z)) fail(step, [`눌러서 간 끝자리에서 몸이 벽이나 빈 땅에 걸쳤다: (${me.x}, ${me.z})`]);
      }
    }
  }
}

const SEEDS = process.env.OFFICE_PROBE_SEED
  ? [Number(process.env.OFFICE_PROBE_SEED)]
  : Array.from({ length: Number(process.env.OFFICE_PROBE_RUNS) || 9 }, (_, i) => 0x21c0ffee + i * 7919);
const STEPS = Number(process.env.OFFICE_PROBE_STEPS) || 60;
const LEAST: Partial<Record<keyof typeof TALLY, number>> = { laid: 60, lifted: 20, pressed: 15, merged: 20, hung: 20, placed: 5, undone: 15, walked: 60, painted: 80 };

test(`무작위 편집 ${SEEDS.length}씨앗 × ${STEPS}걸음: 걸음마다 따로 셈한 지도 · 장면의 벽 상자 · 걷기 · 가스 · 저장이 서로 맞는다`, () => {
  for (const seed of SEEDS) run(seed, STEPS);
  if (process.env.OFFICE_PROBE_TALLY) console.log(JSON.stringify(TALLY));
  // 기본 판에서는 연산마다 넉넉히 실제로 일어났는지 본다(씨앗 하나만 돌릴 때는 보지 않는다).
  if (!process.env.OFFICE_PROBE_SEED && !process.env.OFFICE_PROBE_RUNS && !process.env.OFFICE_PROBE_STEPS) {
    for (const [what, least] of Object.entries(LEAST)) assert.ok(TALLY[what as keyof typeof TALLY] >= least, `${what}: ${TALLY[what as keyof typeof TALLY]}번(적어도 ${least}번)`);
  }
});
