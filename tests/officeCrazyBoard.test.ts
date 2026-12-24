// 판 그리기의 순수한 셈: 그림판의 크기, 비쳐 보일 자리, 바닥의 예고. 그림 자체는 앱 엔진에서 눈으로 본다.
import assert from 'node:assert/strict';
import test from 'node:test';

import { balloonShape, boardFit, boardLayout, boardSheet, floorMarks, hiddenBehind, raiseLift, tagFont, tagLeft, tagTop, windowSeats } from '../src/features/office/crazy/render/CrazyBoard.ts';
import { BALL_TALL } from '../src/features/office/crazy/render/wear/balls.ts';
import { CrazyFx, WORD_LIFE } from '../src/features/office/crazy/render/crazyFx.ts';
import { BalloonPath, rustling, watching } from '../src/features/office/crazy/render/crazySpots.ts';
import { GHOST_STEPS, SandeTrail, SpeedTrail, Thrust, ghostKeeps, ghostStep, sandeGlow } from '../src/features/office/crazy/render/crazyTrails.ts';
import { groundOf } from '../src/features/office/crazy/rules/floor.ts';
import { startClosing } from '../src/features/office/crazy/rules/gas.ts';
import { CRAZY_MAPS } from '../src/features/office/crazy/rules/maps.ts';
import { BLOCK, CRAZY_W, cellOf } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyDir, CrazyMatch } from '../src/features/office/crazy/rules/types.ts';
import { arena, block, put, run, tap } from './helpers/crazyMatch.ts';

const RIGHT = 4;

test('두 각도의 그림판은 시안의 크기이고, 큰 맵이면 그만큼 크다', () => {
  assert.deepEqual(boardLayout('a', { w: 15, h: 13 }), { w: 496, h: 474, left: 8, top: 50, cellH: 32 });
  assert.deepEqual(boardLayout('b', { w: 15, h: 13 }), { w: 496, h: 383, left: 8, top: 50, cellH: 25 });
  assert.deepEqual(boardLayout('a', { w: 23, h: 17 }), { w: 752, h: 602, left: 8, top: 50, cellH: 32 });
});

test('앞 칸에 블록이 서 있는 자리만 비쳐 보인다', () => {
  const match = arena(2);
  block(match, 4, 6, BLOCK.box);
  assert.equal(hiddenBehind(match, 4, 5), true);
  assert.equal(hiddenBehind(match, 3.6, 5.4), true); // 걷는 중이면 가까운 칸으로 본다
  assert.equal(hiddenBehind(match, 3.4, 5), false);
  assert.equal(hiddenBehind(match, 4, 6), false);
  assert.equal(hiddenBehind(match, 4, match.h - 1), false); // 맨 아랫줄 앞에는 아무것도 없다(판 밖은 막힌 칸이지만 서 있는 것이 아니다)
  block(match, 4, 6, BLOCK.fence);
  assert.equal(hiddenBehind(match, 4, 5), false); // 철조망은 뒤가 그대로 보인다
});

test('바닥의 예고: 날아오는 응가의 5×5, 조여 올 겹, 창문 방구의 줄 — 블록이 있는 칸은 빼고', () => {
  const match = arena(3);
  put(match, 0, 7, 11); put(match, 1, 7, 10); put(match, 2, 8, 11);
  assert.equal(floorMarks(match).size, 0);
  block(match, 5, 5, BLOCK.wall);
  match.tosses.push({ id: 90, owner: 0, fromX: 7, fromZ: 11, x: 4, z: 5, from: 0, at: 40 });
  const poop = floorMarks(match);
  assert.equal(poop.size, 24);
  assert.deepEqual([poop.get(cellOf(2, 3)), poop.get(cellOf(6, 7)), poop.get(cellOf(5, 5)), poop.get(cellOf(7, 5))], ['poop', 'poop', undefined, undefined]);
  block(match, 5, 5, BLOCK.fence);
  assert.equal(floorMarks(match).get(cellOf(5, 5)), 'poop'); // 방귀는 철조망을 지나간다
  block(match, 5, 5, BLOCK.wall);
  match.tosses = [];
  startClosing(match);
  run(match, 1);
  const ring = floorMarks(match);
  assert.equal(ring.size, 2 * (match.w + match.h) - 4);
  assert.equal(ring.get(cellOf(0, 7)), 'close');
  run(match, 125);
  assert.equal(floorMarks(match).size, 0); // 찬 뒤에는 예고가 아니라 방귀다
});

test('떨어진 응가의 5×5 는 냄새가 닿을 때까지 물들어 있고, 닿은 칸부터 예고가 걷힌다', () => {
  const match = arena(3);
  put(match, 0, 0, 12); put(match, 1, 14, 12); put(match, 2, 14, 0);
  match.tosses.push({ id: match.nextId++, owner: 0, fromX: 0, fromZ: 12, x: 7, z: 6, from: 0, at: 1 });
  run(match, 1);
  assert.equal(match.tosses.length, 0);
  assert.equal(floorMarks(match).size, 24); // 응가가 앉은 칸은 블록이다
  run(match, 120);
  assert.equal(floorMarks(match).size, 24);
  run(match, 40);
  assert.equal(floorMarks(match).size, 16); // 둘레 여덟 칸에는 이미 냄새가 닿았다
  run(match, 32);
  assert.equal(floorMarks(match).size, 0);
});

test('풍선은 천천히 숨 쉬듯 부풀다가 터지기 직전에만 빨라진다 — 판이 얼마나 지났는지와는 상관없다', () => {
  const early = { from: 0, at: 180 }, late = { from: 9000, at: 9180 };
  for (let age = 0; age < 180; age += 7) assert.deepEqual(balloonShape(late, 9000 + age), balloonShape(early, age));
  /** 그 사이에 부풀고 가라앉은 횟수. */
  const breaths = (from: number, to: number) => {
    let turns = 0, way = 0;
    for (let age = from; age < to; age++) {
      const step = Math.sign(balloonShape(early, age + 1).w - balloonShape(early, age).w);
      if (step !== 0 && way !== 0 && step !== way) turns++;
      if (step !== 0) way = step;
    }
    return turns / 2;
  };
  assert.ok(breaths(20, 120) <= 1.5, `앞의 1.7초에 ${breaths(20, 120)}번`);
  assert.ok(breaths(130, 180) >= 1.5, `끝의 0.8초에 ${breaths(130, 180)}번`);
  // 한 장 사이에 툭 튀지 않는다.
  for (let age = 20; age < 179; age++) assert.ok(Math.abs(balloonShape(early, age + 1).w - balloonShape(early, age).w) < 0.05, String(age));
});

test('진 사람은 자기 창문에 서고, 방구를 뀌려 하면 그 줄이 물든다', () => {
  const match = arena(3);
  put(match, 0, 3, 11); put(match, 1, 9, 11); put(match, 2, 3, 2);
  Object.assign(match.players[2], { state: 'out', window: 1, puffAt: 0 });
  assert.deepEqual(windowSeats(match), [[], [2], [], [], []]);
  Object.assign(match.players[1], { state: 'away', window: 3 }); // 다시 나올 사람도 그동안은 창문에 있다
  assert.deepEqual(windowSeats(match), [[], [2], [], [1], []]);
  match.players[1].state = 'on';
  block(match, 4, 3, BLOCK.wall);
  tap(match, 2, 'drop');
  const marks = floorMarks(match);
  assert.deepEqual([...marks].sort((a, b) => a[0] - b[0]), [[cellOf(4, 0), 'puff'], [cellOf(4, 1), 'puff'], [cellOf(4, 2), 'puff']]);
});

test('이름표는 맨 윗줄에서 탈것을 타고 있어도 판 위로 잘리지 않는다', () => {
  assert.equal(tagTop(200, 47, 19), 134);
  assert.equal(tagTop(73, 62, 19), 0);
});

test('준비한 사람이 든 풍선은 머리 바로 위에 있고, 맨 윗줄에서는 그림판 위로 잘리지 않게 내려온다', () => {
  for (const angle of ['a', 'b'] as const) for (const map of Object.keys(CRAZY_MAPS) as (keyof typeof CRAZY_MAPS)[]) {
    const { top, cellH } = boardLayout(angle, CRAZY_MAPS[map]);
    for (const [, z] of CRAZY_MAPS[map].spawns) for (const tall of [34, ...Object.values(BALL_TALL)]) for (const crown of [0, 6, 13]) {
      const foot = top + (z + 1) * cellH - 4, up = raiseLift(foot, tall, crown), where = `${angle} ${map} ${z} ${tall} ${crown}`;
      assert.ok(foot - up - tall >= 1, `${where}: 위로 잘린다`);
      assert.ok(up <= 44 + crown, `${where}: 머리에서 떨어져 떠 있다`);
      assert.ok(up >= 25, `${where}: ${up} — 얼굴을 덮는다`);
      if (z > 0) assert.equal(up, 44 + crown, where);
    }
  }
});

test('놀이판은 어느 배율 · 어느 창에서도 칸에 꽉 차고, 그림판의 점과 화면의 점이 하나씩 맞는다', () => {
  for (const ratio of [1, 1.25, 1.5, 1.75, 2, 2.25]) for (const [w, h] of [[1402, 914], [811, 698.4], [642, 554], [377, 301], [2560, 2064]]) for (const map of ['office', 'roof'] as const) for (const angle of ['a', 'b'] as const) {
    const layout = boardLayout(angle, CRAZY_MAPS[map]), { width, height } = boardFit(w, h, layout, ratio), { scale, up } = boardSheet(width, layout, ratio), where = `${ratio * 100}% ${w}x${h} ${map} ${angle}`;
    assert.ok(width <= w && height <= h + 1, `${where}: 칸을 넘는다`);
    assert.ok(w - width < 1.01 || h - height < 2, `${where}: 칸이 남는다`);
    assert.ok(Math.abs(width * ratio - Math.round(width * ratio)) < 1e-6 && Math.abs(height * ratio - Math.round(height * ratio)) < 1e-6, `${where}: 화면의 점에 걸친다`);
    assert.equal(Math.round(layout.w * scale), Math.round(width * ratio), where);
    assert.ok(Number.isInteger(up) && up >= Math.min(5, scale - 1e-6), `${where}: ${scale}배로 보일 도트를 ${up}배로 키워 둔다`);
  }
});

test('판의 왼쪽 · 오른쪽 끝에 선 사람의 이름표도 판 안에 다 들어온다', () => {
  assert.equal(tagLeft(300, 60, 624), 270);
  assert.equal(tagLeft(24, 60, 624), 1);
  assert.equal(tagLeft(610, 60, 624), 563);
});

test('이름표의 글자: 창이 작거나 맵이 커서 판이 작게 보여도 화면에서 읽을 만한 크기를 지킨다', () => {
  assert.equal(tagFont(true, 2), 7.4); assert.equal(tagFont(false, 2), 6.5);
  for (const mine of [true, false]) for (const k of [0.9, 1.03, 1.3, 1.5]) assert.ok(tagFont(mine, k) * k >= 10, `도트 하나가 ${k}점인 판에서 ${(tagFont(mine, k) * k).toFixed(1)}점`);
  assert.ok(tagFont(true, 1) > tagFont(false, 1), '내 이름이 더 크다');
  assert.ok(tagFont(true, 0.3) <= 14, '아주 작은 판에서도 이름표가 판을 덮지 않는다');
});

test('맨 윗줄에서는 떠오르는 말이 이름을 가리므로, 말이 떠 있는 동안 그 사람의 이름을 뺀다', () => {
  const fx = new CrazyFx();
  fx.say(10, 2, 100, 13, '켁!');
  fx.say(10, 4, 200, 60, '켁!');
  assert.deepEqual(fx.hushed(12), [2]);
  assert.deepEqual(fx.hushed(10 + WORD_LIFE), []);
});

test('한 사람의 말은 겹쳐 뜨지 않는다: 새 말이 앞말을 밀어내고, 한꺼번에 뜨는 말은 위로 쌓인다', () => {
  const fx = new CrazyFx(), texts = () => fx.spoken(21).map((word) => word.text);
  fx.say(10, 1, 100, 80, '켁!');
  fx.say(20, 1, 104, 80, '살았다!');
  fx.say(20, 3, 50, 80, '마스크!');
  assert.deepEqual(texts(), ['살았다!', '마스크!']);
  fx.say(20, 1, 104, 80, '길이 +1');
  assert.deepEqual(texts(), ['살았다!', '마스크!', '길이 +1']);
  assert.deepEqual(fx.spoken(21).filter((word) => word.seat === 1).map((word) => word.y), [80, 69]);
});

test('머리 위의 말은 그 사람을 따라다닌다: 주운 자리에 남아 바닥에 놓인 아이템처럼 보이지 않는다', () => {
  const fx = new CrazyFx(), told = () => fx.spoken(12).map(({ seat, x, y }) => [seat, x, y]);
  fx.say(10, 1, 100, 80, '풍선 +1', '#fff', 'potato');
  fx.say(10, 2, 300, 40, '켁!');
  fx.follow(1, 140, 60, 95);
  assert.deepEqual(told(), [[1, 140, 60], [2, 300, 40]]);
  assert.deepEqual(fx.spoken(12).map(({ icon }) => icon), ['potato', undefined]);
  // 그림이 있는 말은 키가 커서 그만큼 더 비켜 쌓이고, 쌓인 채로 따라다닌다.
  fx.say(10, 1, 140, 60, '살았다!');
  assert.deepEqual(told(), [[1, 140, 60], [2, 300, 40], [1, 140, 44]]);
  fx.follow(1, 150, 70, 105);
  assert.deepEqual(told(), [[1, 150, 70], [2, 300, 40], [1, 150, 54]]);
});

const lay = (match: CrazyMatch, x: number, z: number, more: { roll?: CrazyDir; at?: number } = {}) => {
  const b = { id: match.nextId++, owner: 1, x, z, from: match.tick, at: match.tick + (more.at ?? 900), reach: 1, pass: 0, roll: more.roll ?? 0 as CrazyDir, hop: match.tick + (more.roll ? 4 : 20) };
  match.balloons.push(b);
  return b;
};

test('벨트에 실려 가는 풍선은 모퉁이에서도 툭 튀지 않고 이어져 보인다', () => {
  const match = arena(2, { map: 'belt' }), path = new BalloonPath();
  put(match, 0, 0, 0); put(match, 1, 18, 14);
  const b = lay(match, 12, 3);
  let last = path.at(groundOf(match), b, match.tick), far = 0;
  assert.deepEqual([last.x, last.z], [12, 3]);
  for (let i = 0; i < 300; i++) {
    run(match, 1);
    const spot = path.at(groundOf(match), b, match.tick);
    far = Math.max(far, Math.hypot(spot.x - last.x, spot.z - last.z));
    assert.ok(Math.hypot(spot.x - b.x, spot.z - b.z) <= 0.75, `${match.tick}: ${spot.x},${spot.z}`);
    last = spot;
  }
  assert.ok(b.x === 15 && b.z > 5, `${b.x},${b.z}`); // 모퉁이를 돌았다
  assert.ok(far < 0.06, String(far));
});

test('벨트에서 앞이 막힌 풍선은 칸 가운데에 서고, 길이 열리면 거기서 이어 간다', () => {
  const match = arena(2, { map: 'belt' }), path = new BalloonPath();
  put(match, 0, 0, 0); put(match, 1, 18, 14);
  block(match, 9, 3, BLOCK.wall);
  const b = lay(match, 7, 3);
  let last = path.at(groundOf(match), b, match.tick), far = 0;
  const follow = (ticks: number) => { for (let i = 0; i < ticks; i++) { run(match, 1); const spot = path.at(groundOf(match), b, match.tick); far = Math.max(far, Math.hypot(spot.x - last.x, spot.z - last.z)); last = spot; } };
  follow(140);
  assert.deepEqual([b.x, last.x, last.z], [8, 8, 3]);
  block(match, 9, 3, BLOCK.none);
  follow(60);
  assert.ok(last.x > 9.2, String(last.x));
  assert.ok(far < 0.1, String(far));
});

test('차인 풍선은 미끄러지듯 이어 굴러가다 막힌 칸 앞의 가운데에 선다', () => {
  const match = arena(2), path = new BalloonPath();
  put(match, 0, 0, 0); put(match, 1, 14, 12);
  block(match, 9, 5, BLOCK.wall);
  const b = lay(match, 3, 5, { roll: 4 });
  let last = path.at(groundOf(match), b, match.tick), far = 0;
  for (let i = 0; i < 70; i++) { run(match, 1); const spot = path.at(groundOf(match), b, match.tick); far = Math.max(far, spot.x - last.x); assert.ok(spot.x >= last.x - 1e-9); last = spot; }
  assert.deepEqual([b.x, b.roll, last.x], [8, 0, 8]);
  assert.ok(far < 0.3, String(far));
});

test('변기의 풍선은 물에 잠겨 내려가고 다음 변기에서 떠오른다. 다음 변기가 막혔으면 조금만 잠겨 떠 있다', () => {
  const { toilets } = CRAZY_MAPS.toilet, spot = (cell: number) => [cell % CRAZY_W, Math.floor(cell / CRAZY_W)] as const;
  const match = arena(2, { map: 'toilet' }), path = new BalloonPath();
  put(match, 0, 8, 6); put(match, 1, 8, 7);
  const b = lay(match, ...spot(toilets[0]));
  b.hop = match.tick + 24;
  const sinks = [];
  for (let i = 0; i < 23; i++) { run(match, 1); sinks.push(path.at(groundOf(match), b, match.tick).sink); }
  assert.ok(sinks[2] < 0.2 && sinks[22] > 0.9 && sinks.every((v, i) => i === 0 || v >= sinks[i - 1]), sinks.join());
  run(match, 1);
  assert.equal(cellOf(b.x, b.z), toilets[1]);
  const up = path.at(groundOf(match), b, match.tick);
  assert.ok(up.x === b.x && up.sink > 0.7, JSON.stringify(up)); // 멀리 미끄러져 가지 않고 그 자리에서 떠오른다
  run(match, 14);
  assert.equal(path.at(groundOf(match), b, match.tick).sink, 0);
  const stuck = arena(2, { map: 'toilet' }), still = new BalloonPath();
  put(stuck, 0, 8, 6); put(stuck, 1, 8, 7);
  block(stuck, ...spot(toilets[1]), BLOCK.wall);
  const one = lay(stuck, ...spot(toilets[0]));
  one.hop = stuck.tick + 24;
  run(stuck, 60);
  assert.ok(still.at(groundOf(stuck), one, stuck.tick).sink <= 0.35);
});

test('덤불에 숨은 사람은 이 화면에서 안 보인다 — 우리 편이거나 바로 곁이면 보이고, 다 졌거나 판이 끝나면 모두 보인다', () => {
  const match = arena(4, { map: 'camp', mode: 'team', teams: [0, 1, 0, 1] });
  put(match, 0, 9, 7); put(match, 1, 1, 3); put(match, 2, 17, 11); put(match, 3, 18, 0);
  assert.equal(watching(match, [0], { x: 1, z: 3, seat: 1 }), false);
  assert.equal(watching(match, [0], { x: 17, z: 11, seat: 2 }), true); // 우리 편
  assert.equal(watching(match, [0], { x: 18, z: 0, seat: 3 }), true); // 덤불 밖
  put(match, 0, 2, 3);
  assert.equal(watching(match, [0], { x: 1, z: 3, seat: 1 }), true); // 바로 곁
  put(match, 0, 9, 7);
  assert.equal(watching(match, [], { x: 1, z: 3, seat: 1 }), true); // 구경만 하는 화면
  match.players[0].state = 'out';
  assert.equal(watching(match, [0], { x: 1, z: 3, seat: 1 }), true);
  match.players[0].state = 'on'; match.over = { winner: 0, tick: 0 } as CrazyMatch['over'];
  assert.equal(watching(match, [0], { x: 1, z: 3, seat: 1 }), true);
});

test('소리 없는 방귀는 놓은 편과 바로 곁의 사람에게만 보인다', () => {
  const match = arena(2);
  put(match, 0, 3, 5); put(match, 1, 9, 5);
  const ball = { x: 3, z: 5, seat: 0, hush: true };
  assert.deepEqual([watching(match, [0], ball), watching(match, [1], ball), watching(match, [1], { ...ball, hush: false })], [true, false, true]);
  put(match, 1, 4, 6);
  assert.equal(watching(match, [1], ball), true);
});

test('빠르게 지나온 자리에는 잔상이 남고 빠를수록 길다. 여느 걸음에는 남지 않고, 멈추면 곧 사라진다', () => {
  const trail = (speed: number, rest = 0) => {
    const match = arena(2), out = new SpeedTrail();
    put(match, 0, 1, 5); put(match, 1, 1, 12); match.tune.walk = speed;
    for (let i = 0; i < 50 + rest; i++) {
      const before = match.players.map(({ x, z }) => ({ x, z }));
      run(match, 1, i < 50 ? { 0: { dir: RIGHT } } : {});
      out.note(match, before);
    }
    return out.ghosts(match.tick);
  };
  assert.equal(trail(4.4).length, 0);
  const cola = trail(7), slip = trail(9), long = (ghosts: { x: number }[]) => ghosts[ghosts.length - 1].x - ghosts[0].x;
  assert.ok(cola.length >= 3 && cola.every((ghost, i) => ghost.pose.seat === 0 && (i === 0 || (ghost.x > cola[i - 1].x && ghost.fade > cola[i - 1].fade))));
  assert.ok(long(slip) > long(cola) * 1.3, `${long(slip)} · ${long(cola)}`);
  assert.equal(trail(7, 30).length, 0);
});

test('샤샤샥 잔상은 도트가 성겨지며 사라진다: 네 단이고, 뒤의 단에 남은 점은 앞의 단에도 있다', () => {
  assert.deepEqual([1, 0.8, 0.6, 0.4, 0.2, 0.01].map(ghostStep), [0, 0, 1, 2, 3, 3]);
  const kept = (step: number) => Array.from({ length: 16 }, (_, i) => i).filter((i) => ghostKeeps(step, i % 4, Math.floor(i / 4)));
  const counts = Array.from({ length: GHOST_STEPS }, (_, step) => kept(step).length);
  assert.deepEqual(counts, [12, 8, 5, 2]);
  for (let step = 1; step < GHOST_STEPS; step++) assert.ok(kept(step).every((i) => kept(step - 1).includes(i)));
});

test('산데비스탄: 켠 사람이 지나온 자리에만 갈라진 모습이 띄엄띄엄 남고, 서 있으면 쌓이지 않고, 풀리면 곧 사라진다', () => {
  const match = arena(2), out = new SandeTrail();
  put(match, 0, 1, 5); put(match, 1, 1, 8);
  match.players[0].sandeUntil = match.tick + 60;
  const go = (ticks: number, dir: CrazyDir) => { for (let i = 0; i < ticks; i++) { const before = match.players.map(({ x, z }) => ({ x, z })); run(match, 1, { 0: { dir }, 1: { dir: RIGHT } }); out.note(match, before); } };
  go(40, RIGHT);
  const ghosts = out.ghosts(match.tick), gaps = ghosts.slice(1).map((ghost, i) => ghost.x - ghosts[i].x);
  assert.ok(ghosts.length >= 6 && ghosts.every((ghost) => ghost.pose.seat === 0), String(ghosts.length));
  assert.ok(gaps.every((gap) => gap > 0.2 && gap < 0.5), gaps.join());
  go(20, 0); // 풀릴 때까지 서 있는다
  assert.ok(out.ghosts(match.tick).length < ghosts.length);
  go(40, 0);
  assert.equal(out.ghosts(match.tick).length, 0);
});

test('산데비스탄이 켜지면 판의 색이 금세 가라앉고, 끝날 무렵 천천히 돌아온다. 갇혀서 풀리면 바로 돌아온다', () => {
  const match = arena(3), glow = (now: number) => sandeGlow(match, now);
  match.tick = 200;
  assert.equal(glow(200), 0);
  match.players[1].sandeUntil = 380;
  assert.deepEqual([glow(200), glow(204), glow(208), glow(300), glow(360), glow(370), glow(380)], [0, 0.5, 1, 1, 1, 0.5, 0]);
  match.players[2].sandeUntil = 420; // 뒤에 켠 사람이 있으면 이어진다
  assert.equal(glow(370), 1);
  match.players[1].sandeUntil = match.players[2].sandeUntil = 0;
  assert.equal(glow(300), 0);
});

test('방귀 추진: 걷는 만큼 엉덩이 뒤로 작은 연기가 나오고, 꺾으면 한꺼번에 크게 나온다. 서 있거나 탈것을 타면 나오지 않는다', () => {
  const match = arena(2), out = new Thrust();
  put(match, 0, 1, 5); put(match, 1, 1, 9);
  match.players[1].ride = 1;
  const go = (ticks: number, dir: CrazyDir) => { for (let i = 0; i < ticks; i++) { const before = match.players.map(({ x, z }) => ({ x, z })); run(match, 1, { 0: { dir }, 1: { dir } }); out.note(match, before); } };
  go(12, RIGHT);
  const first = out.wisps(match.tick);
  assert.ok(first.length >= 1 && first.length <= 2 && first.every((one) => one.seat === 0), String(first.length));
  assert.ok(first[0].x < match.players[0].x - 0.2 && Math.abs(first[0].z - 5) < 0.1, JSON.stringify(first[0])); // 오른쪽으로 걸으면 왼쪽(엉덩이)에
  const small = Math.max(...first.map((one) => one.size));
  assert.ok(small <= 4.5);
  go(40, 0);
  assert.equal(out.wisps(match.tick).length, 0);
  // 곧게 걸으면 두 개까지만 떠 있고, 꺾는 순간에는 셋이 한꺼번에 더 크게 나온다.
  put(match, 0, 3, 5);
  let most = 0;
  for (let i = 0; i < 40; i++) { go(1, RIGHT); most = Math.max(most, out.wisps(match.tick).length); }
  assert.equal(most, 2);
  while (match.players[0].face !== 2) go(1, 2);
  go(2, 2);
  const turned = out.wisps(match.tick);
  assert.ok(turned.length >= 3 && Math.max(...out.wisps(match.tick + 8).map((one) => one.size)) > small, JSON.stringify(turned));
  assert.ok(turned.slice(-3).every((one) => one.z < match.players[0].z && !one.front)); // 아래로 걸으면 엉덩이는 몸 뒤에 있다
});

test('덤불은 그 안에서 누가 걷거나 풍선이 숨 쉬면 흔들린다', () => {
  const match = arena(2, { map: 'camp' });
  put(match, 0, 1, 3); put(match, 1, 18, 0);
  assert.equal(rustling(match).size, 0); // 가만히 숨어 있으면 티가 나지 않는다
  match.players[0].moving = true;
  assert.deepEqual([...rustling(match).keys()], [cellOf(1, 3)]);
  match.players[0].moving = false;
  lay(match, 4, 5);
  assert.deepEqual([...rustling(match).keys()], CRAZY_MAPS.camp.floor[cellOf(4, 5)] ? [cellOf(4, 5)] : []);
});
