// 치장: 목록과 번호 · 도전과제를 세는 법 · 방에 실리는 것. 그림은 앱 엔진에서 눈으로 본다.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CrazyCloset } from '../src/features/office/crazy/crazyCloset.ts';
import { CrazyFeats } from '../src/features/office/crazy/crazyFeats.ts';
import { MIRROR, MirrorWalker, mirrorMatch } from '../src/features/office/crazy/crazyMirror.ts';
import { CRAZY_PREFS, crazyPrefsText, readCrazyPrefs } from '../src/features/office/crazy/crazyPrefs.ts';
import { changeCrazyRoom, crazyRoom } from '../src/features/office/crazy/crazyRoom.ts';
import { dressed, readCrazyStyles, sameCrazyStyle } from '../src/features/office/crazy/crazyStyles.ts';
import { AURA, BALLOON, CRAZY_BARE, CRAZY_PARTS, CRAZY_SETS, JET, TRAIL, crazyFeatOf, crazyNewPieces, crazyOpenPieces, crazyOpened, crazyPieceId, crazyPieceName, crazySetOf, crazySetWear, crazyUnseen, openedWear, readCrazyWear, sameWear, wearPiece } from '../src/features/office/crazy/crazyWear.ts';
import type { CrazyPart, CrazyWear } from '../src/features/office/crazy/crazyWear.ts';
import { isCrazyStyle } from '../src/features/office/crazy/online/crazyWire.ts';
import { JETS } from '../src/features/office/crazy/render/wear/jets.ts';
import { WearShow } from '../src/features/office/crazy/render/wear/wearShow.ts';
import type { WearPlace } from '../src/features/office/crazy/render/wear/wearShow.ts';
import { startClosing } from '../src/features/office/crazy/rules/gas.ts';
import { GAS, ITEM } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyEvent, CrazyMatch } from '../src/features/office/crazy/rules/types.ts';
import { arena, put, run } from './helpers/crazyMatch.ts';

const PARTS = CRAZY_PARTS.map((_, part) => part as CrazyPart);

// ── 목록 ──────────────────────────────────────────────────────────────────────

test('일곱 벌이고 한 벌에 네 조각이다. 이름은 모두 다르고, 차례가 곧 번호라 바뀌면 안 된다', () => {
  assert.deepEqual(CRAZY_SETS.map(({ id }) => id), ['shalala', 'rough', 'papers', 'ink', 'holy', 'stink', 'error']);
  assert.deepEqual(CRAZY_PARTS.map(({ name }) => name), ['샤샤샥', '풍선', '방귀 줄기', '몸']);
  assert.deepEqual([TRAIL, BALLOON, JET, AURA], [0, 1, 2, 3]);
  const names = CRAZY_SETS.flatMap(({ pieces }) => pieces.map(({ name }) => name));
  assert.equal(names.length, 28); assert.equal(new Set(names).size, 28);
});

test('조각마다 여는 일이 하나 있다: 사무실 기록에 적을 수 있는 이름의 셈과, 한 번보다 많으면 세는 말', () => {
  const seen = new Set<string>();
  for (const [i] of CRAZY_SETS.entries()) for (const part of PARTS) {
    const { key, need, goal, unit } = crazyFeatOf(i + 1, part);
    assert.match(key, /^crazy[A-Z][a-zA-Z]{2,30}$/); assert.ok(Number.isInteger(need) && need >= 1);
    assert.equal(unit !== undefined, need > 1, `${key} ${need}`); assert.match(goal, /요$/);
    assert.ok(!seen.has(`${key}${need}`), `${key} ${need} 이 두 번`); seen.add(`${key}${need}`);
  }
});

test('입은 것은 번호 넷이다. 모르는 번호나 깨진 것은 그 조각만 기본으로 읽는다', () => {
  assert.deepEqual(readCrazyWear([1, 7, 3, 0]), [1, 7, 3, 0]);
  assert.deepEqual(readCrazyWear([1, 8, -1, 2.5]), [1, 0, 0, 0]); // 더 새 버전의 벌은 여기서 기본이다
  for (const bad of [undefined, null, 'x', 3, {}, []]) assert.deepEqual(readCrazyWear(bad), CRAZY_BARE);
  assert.equal(crazySetOf([0, 0, 2, 0], JET)?.id, 'rough'); assert.equal(crazySetOf([0, 0, 2, 0], AURA), null); assert.equal(crazySetOf(undefined, TRAIL), null);
  assert.ok(sameWear(undefined, CRAZY_BARE) && !sameWear([1, 0, 0, 0], CRAZY_BARE));
  assert.deepEqual(wearPiece([1, 2, 3, 4], { set: 7, part: BALLOON }), [1, 7, 3, 4]);
});

test('열렸는지는 그때그때 셈으로 따진다. 아직 못 연 조각은 벗겨서 쓴다', () => {
  assert.ok(crazyOpened({}, 0, TRAIL)); // 기본은 늘 입는다
  assert.deepEqual(crazyOpenPieces({}), []);
  const counts = { crazyDone: 5, crazyWin: 2, crazyBoom: 100 };
  assert.deepEqual(crazyOpenPieces(counts).map(crazyPieceName), ['별가루 꼬리', '리본 하트', '어니언 스킨']);
  assert.deepEqual(openedWear(counts, [2, 1, 1, 7]), [2, 1, 0, 0]);
  assert.deepEqual(crazySetWear(counts, CRAZY_BARE, 1), [1, 1, 0, 0]); // 한 벌 입기는 열린 것만
  assert.deepEqual(crazySetWear(counts, [2, 7, 0, 3], 1), [1, 1, 0, 3]);
  assert.deepEqual(crazyNewPieces(counts, { ...counts, crazyWin: 3 }).map(crazyPieceName), ['샤랄라 줄기']);
  assert.deepEqual(crazyNewPieces(counts, counts), []);
});

// ── 저장과 방 ─────────────────────────────────────────────────────────────────

test('하나도 입지 않았으면 칸을 두지 않는다. 저장했다 읽어도 그대로다', () => {
  assert.deepEqual(dressed({ hue: 1, toot: 2 }, CRAZY_BARE), { hue: 1, toot: 2 });
  const style = dressed({ hue: 1, toot: 2 }, [1, 0, 4, 0]);
  assert.deepEqual(style, { hue: 1, toot: 2, wear: [1, 0, 4, 0] });
  assert.deepEqual(readCrazyStyles(JSON.parse(JSON.stringify([style, { hue: 0, toot: 0, wear: [9, 9, 9, 9] }]))), [style, { hue: 0, toot: 0 }]);
  const prefs = { ...CRAZY_PREFS, styles: [style, CRAZY_PREFS.styles[1]], closet: [10, 43] };
  assert.deepEqual(readCrazyPrefs(crazyPrefsText(prefs)), prefs);
  assert.deepEqual(readCrazyPrefs('{"closet":[10,"11",null,1.5]}').closet, [10]);
  assert.deepEqual(readCrazyPrefs('{"closet":3}').closet, []);
});

test('방에서 입은 것만 바꿔도 바뀐 것이고, 같은 것이면 방이 그대로다', () => {
  const room = crazyRoom({ title: '방', max: 4, quick: false } as never, '나', undefined, 0), wear: CrazyWear = [0, 3, 0, 0], base = room.seats[0]!.style;
  const next = changeCrazyRoom(room, { type: 'style', at: 0, style: { ...base, wear } });
  assert.notEqual(next, room); assert.deepEqual(next.seats[0]!.style.wear, wear);
  assert.equal(changeCrazyRoom(next, { type: 'style', at: 0, style: { ...base, wear: [0, 3, 0, 0] } }), next);
  assert.ok(sameCrazyStyle(base, { ...base, wear: CRAZY_BARE }));
});

test('인터넷 방의 확인은 입은 것이 있든 없든, 모르는 번호가 있든 통과시킨다 — 그리는 쪽이 성한 것만 쓴다', () => {
  for (const wear of [undefined, [1, 2, 3, 4], [99, 0, 0, 0]]) assert.ok(isCrazyStyle({ hue: 0, toot: 1, wear }));
  assert.ok(!isCrazyStyle({ hue: 99, toot: 1 }));
});

// ── 세는 법 ───────────────────────────────────────────────────────────────────

/** 자리 0 이 나인 판과, 그 판에서 센 것. */
function counting(match: CrazyMatch) {
  const counts: Record<string, number> = {}, feats = new CrazyFeats(0, (key, n) => { counts[key] = (counts[key] ?? 0) + n; });
  return { counts, feats, hear: (...events: CrazyEvent[]) => feats.hear(match, events), later: (ticks: number) => { match.tick += ticks; } };
}
const caught = (seat: number, by: number, gas: number = GAS.jet): CrazyEvent => ({ t: 'caught', seat, by, gas });
const boom = (seat: number): CrazyEvent => ({ t: 'boom', seat, x: 0, z: 0, reach: 1, arms: [1, 1, 1, 1] });
const over = (match: CrazyMatch, winner: number, at = match.tick) => { match.over = { at, winner }; };

test('내가 한 일만 센다: 풍선 · 가두기 · 콜라 · 응가 던지기 · 변기 · 내 방귀에 갇힌 것', () => {
  const match = arena(3), { counts, hear } = counting(match);
  hear(boom(0), boom(1), caught(1, 0), caught(0, 1), caught(0, 0), caught(2, 1),
    { t: 'pick', seat: 0, x: 0, z: 0, item: ITEM.cola, got: true }, { t: 'pick', seat: 1, x: 0, z: 0, item: ITEM.cola, got: true }, { t: 'pick', seat: 0, x: 0, z: 0, item: ITEM.potato, got: true },
    { t: 'toss', seat: 0, fromX: 0, fromZ: 0, x: 1, z: 1 }, { t: 'toss', seat: -1, fromX: 0, fromZ: 0, x: 1, z: 1 }, { t: 'flush', seat: 0, x: 0, z: 0, toX: 1, toZ: 1 });
  assert.deepEqual(counts, { crazyBoom: 1, crazyCatch: 1, crazySelf: 1, crazyCola: 1, crazyThrow: 1, crazyFlush: 1 });
});

test('우리 편을 가둔 것은 가둔 것으로 세지 않고, 구한 것은 센다. 한 판에 세 번 구하면 그것도 한 번', () => {
  const match = arena(4, { mode: 'team', teams: [0, 0, 1, 1] }), { counts, hear } = counting(match);
  hear(caught(1, 0), caught(2, 0));
  assert.deepEqual(counts, { crazyCatch: 1 });
  for (let i = 0; i < 4; i++) hear({ t: 'saved', seat: 1, by: 0 }, { t: 'saved', seat: 0, by: 1 });
  assert.equal(counts.crazySave, 4); assert.equal(counts.crazySaveThree, 1);
});

test('한 번에 둘 · 셋은 거의 같은 때에 가둔 것이다. 한 판에 셋은 나눠서 가둬도 된다', () => {
  const match = arena(8), { counts, hear, later } = counting(match);
  hear(caught(1, 0)); later(200); hear(caught(2, 0)); later(200); hear(caught(3, 0));
  assert.deepEqual([counts.crazyDouble, counts.crazyTriple, counts.crazyThree], [undefined, undefined, 1]);
  later(200); hear(caught(4, 0)); later(12); hear(caught(5, 0));
  assert.deepEqual([counts.crazyDouble, counts.crazyTriple], [1, undefined]);
  later(12); hear(caught(6, 0));
  assert.deepEqual([counts.crazyTriple, counts.crazyThree], [1, 1]);
});

test('무엇으로 가뒀는지: 응가 냄새 · 창문 방구 · 산데비스탄을 켠 동안', () => {
  const match = arena(4), { counts, hear } = counting(match);
  hear(caught(1, 0, GAS.poop)); hear(caught(2, 0, GAS.puff));
  assert.deepEqual([counts.crazyPoop, counts.crazyPuff, counts.crazySande], [1, 1, undefined]);
  match.players[0].sandeUntil = match.tick + 10; hear(caught(3, 0));
  assert.equal(counts.crazySande, 1);
});

test('내 풍선 셋이 한 틱에 터지면 이어 터뜨린 것이다 — 진짜 규칙으로', () => {
  const match = arena(2), { counts, feats } = counting(match);
  put(match, 0, 0, 12); put(match, 1, 14, 0);
  for (const x of [3, 5, 7]) match.balloons.push({ id: match.nextId++, owner: 0, x, z: 6, from: 0, at: x === 3 ? 5 : 900, reach: 2, pass: 0 } as never);
  for (let i = 0; i < 8; i++) { const events = run(match, 1); feats.hear(match, events); }
  assert.deepEqual([counts.crazyBoom, counts.crazyChain], [3, 1]);
});

test('끝까지 하고 이긴 것은 판이 끝났을 때 한 번만 센다', () => {
  const match = arena(2), { counts, feats, later } = counting(match);
  later(4000); feats.over(match); // 아직 끝나지 않았다
  assert.deepEqual(counts, {});
  over(match, 0); feats.over(match); feats.over(match);
  assert.deepEqual(counts, { crazyDone: 1, crazyWin: 1, crazyClean: 1 });
});

test('진 판은 끝까지 한 것만, 갇혔다 살아난 판은 깨끗한 승리가 아니다', () => {
  const lost = arena(2), a = counting(lost);
  over(lost, 1); a.feats.over(lost);
  assert.deepEqual(a.counts, { crazyDone: 1 });
  const won = arena(2), b = counting(won);
  b.later(4000); b.hear(caught(0, 1)); over(won, 0); b.feats.over(won);
  assert.deepEqual(b.counts, { crazyDone: 1, crazyWin: 1 });
});

test('1분 안에 · 조여 오는 동안 · 거대 명훈카와를 재워 이긴 것', () => {
  const quick = arena(2), a = counting(quick);
  a.later(3000); over(quick, 0); a.feats.over(quick);
  assert.equal(a.counts.crazyQuick, 1); assert.equal(a.counts.crazyRush, undefined);
  const rush = arena(2), b = counting(rush);
  b.later(9000); startClosing(rush); b.later(400); over(rush, 0); b.feats.over(rush);
  assert.equal(b.counts.crazyRush, 1); assert.equal(b.counts.crazyQuick, undefined);
  const nap = arena(2, { mode: 'boss' }), c = counting(nap);
  c.later(9000); over(nap, 0); c.feats.over(nap);
  assert.equal(c.counts.crazyLullaby, 1); assert.equal(c.counts.crazyWin, 1);
  const awake = arena(2, { mode: 'boss' }), d = counting(awake);
  over(awake, 1); d.feats.over(awake);
  assert.deepEqual(d.counts, { crazyDone: 1 });
});

test('조절판의 단추로 아이템을 받은 판은 그때부터 끝까지 세지 않는다', () => {
  const match = arena(2), { counts, hear, feats } = counting(match);
  hear(boom(0)); feats.spoil(); hear(boom(0), caught(1, 0)); over(match, 0); feats.over(match);
  assert.deepEqual(counts, { crazyBoom: 1 }); assert.ok(feats.spoiled);
});

test('판이 끝나는 그 틱에 센다: 끝난 뒤에 조절판의 단추를 눌러도 그 판은 그대로이고, 끝난 뒤에 터지는 풍선은 세지 않는다', () => {
  const match = arena(2), { counts, hear, feats, later } = counting(match), done = { crazyBoom: 1, crazyCatch: 1, crazyDone: 1, crazyWin: 1, crazyClean: 1 };
  later(4000); over(match, 0); hear(boom(0), caught(1, 0), { t: 'over', winner: 0 });
  assert.deepEqual(counts, done);
  hear(boom(0), boom(0), boom(0)); feats.spoil(); feats.over(match); // 결과가 뜨기 전의 짧은 사이
  assert.deepEqual(counts, done);
});

// ── 옷장 ──────────────────────────────────────────────────────────────────────

test('옷장은 새로 열린 것을 그 자리에서 알려 주고, 치장 창에서 볼 때까지 새것으로 남긴다', () => {
  const closet = new CrazyCloset(undefined);
  assert.deepEqual(closet.add('crazyBoom', 99), []);
  assert.deepEqual(closet.add('crazyBoom', 1).map(crazyPieceName), ['어니언 스킨']);
  assert.deepEqual(closet.add('crazyBoom', 1), []);
  closet.add('crazyDone', 1);
  assert.deepEqual(crazyOpenPieces(closet.counts).map(crazyPieceName), ['별가루 꼬리', '어니언 스킨']);
  // 치장 창에서 본 것은 새것이 아니다.
  assert.deepEqual(crazyUnseen(closet.counts, [crazyPieceId({ set: 1, part: TRAIL })]).map(crazyPieceName), ['어니언 스킨']);
});

// ── 빛기둥 ────────────────────────────────────────────────────────────────────

/** 캔버스처럼 0~1 밖의 투명도는 무시하면서, 칠한 네모를 적어 두는 붓. */
function notes() {
  const rects: { a: number; y: number; h: number }[] = [];
  let a = 1;
  const pen = { fillStyle: '', get globalAlpha() { return a; }, set globalAlpha(v: number) { if (v >= 0 && v <= 1) a = v; }, fillRect: (_x: number, y: number, _w: number, h: number) => { rects.push({ a, y, h }); } };
  return { rects, pen: pen as unknown as CanvasRenderingContext2D };
}

test('빛기둥: 위 칸으로 솟는 빛은 바닥에 그려서 그 칸의 풍선과 사람을 가리지 않고, 터지는 순간의 한 장도 번쩍이지 않는다', () => {
  const at = { cx: 100, cy: 100, ch: 32, arms: [0, 0, 0, 0], born: 0 }, cut = at.cy - at.ch / 2;
  const below = notes(); JETS.holy.under!(below.pen, at, 20);
  assert.ok(below.rects.length > 0 && below.rects.every(({ y, h }) => y + h <= cut), JSON.stringify(below.rects.slice(0, 3)));
  const above = notes(); JETS.holy.over!(above.pen, at, 28, 28, false); // 고리가 사라진 뒤라 빛만 남는다
  assert.ok(above.rects.length > 0 && above.rects.every(({ y }) => y >= cut), JSON.stringify(above.rects.slice(0, 3)));
  for (const age of [-1, -0.5, 0]) { const first = notes(); JETS.holy.under!(first.pen, at, age); assert.ok(first.rects.every(({ a }) => a === 0), `${age}`); assert.equal(first.pen.globalAlpha, 1); }
});

// ── 방에서 ──────────────────────────────────────────────────────────────────

const INKED: CrazyWear = [4, 0, 4, 0], ANY = {} as HTMLCanvasElement;
/** 그려진 네모들의 가로 자리. */
const drawn = (show: WearShow, seat: number): number[] => {
  const xs: number[] = [], pen = { fillStyle: '', globalAlpha: 1, fillRect: (x: number) => { xs.push(x); } } as unknown as CanvasRenderingContext2D;
  show.trails(pen, (one) => () => one === seat);
  return xs;
};
/** 한 사람이 from 에서 to 까지 ticks 틱에 건너간다. 나머지는 그 자리에 서 있다. */
function hop(show: WearShow, seat: number, from: number, to: number, ticks: number, many = seat + 1): void {
  for (let tick = 0; tick <= ticks; tick++) for (let one = 0; one < many; one++) show.stroll(one, { x: one === seat ? from + ((to - from) * tick) / ticks : 900, y: 200 - 26 * Math.sin((tick / ticks) * Math.PI), ground: 200, moving: one === seat, tick, pic: ANY });
}

test('방에서 자리를 옮기면 샤샤샥이 끊기지 않고 이어지고, 서 있거나 비쳐 보이기만 하는 사람은 아무것도 남기지 않는다', () => {
  const show = new WearShow();
  show.dress([INKED, INKED, INKED]);
  hop(show, 0, 100, 500, 20, 2); // 한 틱에 20도트: 판에서 가장 빠른 걸음의 다섯 배쯤이다
  show.stroll(2, null);
  const xs = [...new Set(drawn(show, 0))].sort((a, b) => a - b);
  assert.ok(xs[xs.length - 1] >= 495, `${xs[xs.length - 1]}`);
  for (let i = 1; i < xs.length; i++) if (xs[i] > 420) assert.ok(xs[i] - xs[i - 1] <= 4, `${xs[i - 1]} → ${xs[i]}`);
  assert.deepEqual([drawn(show, 1).length, drawn(show, 2).length], [0, 0]);
});

test('블록 위를 날아 넘어도 남은 것은 발밑 바닥의 줄에 있다 — 뜬 높이로 줄을 재면 한 줄 위의 블록에 가려진다', () => {
  const show = new WearShow(), rows = new Set<number>();
  show.dress([INKED]);
  hop(show, 0, 100, 400, 20);
  show.trails({} as CanvasRenderingContext2D, () => (_x, y) => { rows.add(Math.round((y - 200) / 10)); return false; });
  assert.deepEqual([...rows], [0]);
});

test('아무리 빨리 건너가도 튄 조각은 지나온 길 곁에 떨어진다', () => {
  for (const far of [60, 400, 1200]) for (let round = 0; round < 6; round++) {
    const show = new WearShow();
    show.dress([INKED]);
    hop(show, 0, 100, 100 + far, 20);
    for (let tick = 21; tick < 70; tick++) {
      show.stroll(0, { x: 100 + far, y: 200, ground: 200, moving: false, tick, pic: ANY });
      for (const x of drawn(show, 0)) assert.ok(x > 100 - 60 && x < 100 + far + 60, `${far}: ${x}`);
    }
  }
});

test('방에서 앞사람이 나가 차례가 밀려도 샤샤샥은 제 사람을 따라간다', () => {
  const show = new WearShow();
  show.dress([INKED, INKED, INKED]);
  hop(show, 2, 100, 160, 12);
  const before = drawn(show, 2);
  assert.ok(before.length > 50);
  show.dress([INKED, INKED], [1, 2]); // 맨 앞 사람이 나갔다
  assert.deepEqual([drawn(show, 0).length, drawn(show, 1)], [0, before]);
  show.dress([INKED, INKED, INKED], [0, 1, -1]); // 새 사람이 들어왔다
  assert.deepEqual([drawn(show, 1), drawn(show, 2).length], [before, 0]);
  show.dress([INKED, [0, 0, 0, 0]], [0, 1]); // 벗었다
  assert.deepEqual([show.trailing(0), show.trailing(1), drawn(show, 1).length], [true, false, 0]);
});

test('줄기 하나의 무늬는 한 번만 터지고, 임자가 줄기를 입지 않았으면 터지지 않는다', () => {
  const at: WearPlace = { x: (x) => x * 32, foot: (z) => z * 32, cellH: 32, row: () => 0, lift: 5 }, jet = (id: number, owner: number) => ({ id, owner, x: 3, z: 3, arms: [1, 0, 0, 1] as [number, number, number, number], from: 10, until: 40 });
  const bits = (show: WearShow) => { let n = 0; show.bits({ fillStyle: '', globalAlpha: 1, fillRect: () => { n += 1; } } as unknown as CanvasRenderingContext2D, () => true); return n; };
  const show = new WearShow(), once = new WearShow();
  for (const one of [show, once]) one.dress([INKED, CRAZY_BARE]);
  for (let tick = 10; tick < 14; tick++) show.blow([jet(1, 0)], tick, at);
  assert.ok(bits(show) >= 34, `${bits(show)}`);
  assert.ok(bits(show) < 34 * 6, `${bits(show)}`); // 틱마다 새로 터지면 네 배가 된다
  once.blow([jet(1, 1), jet(2, -1)], 10, at);
  assert.equal(bits(once), 0);
  for (let tick = 14; tick < 130; tick++) show.blow([], tick, at);
  assert.equal(bits(show), 0);
});

// ── 치장 창의 거울 ──────────────────────────────────────────────────────────

/** 거울을 n 틱 돌리고, 내가 놓게 한 풍선이 터진 소리가 몇 번 났는지 준다. */
function reflect(match: CrazyMatch, walker: MirrorWalker, n: number, each: (events: readonly CrazyEvent[]) => void = () => undefined): number {
  let toots = 0;
  for (let i = 0; i < n; i++) { const { events, toot } = walker.step(match); if (toot) toots += 1; each(events); }
  return toots;
}
const spot = ({ players: [p] }: CrazyMatch) => [Math.round(p.x), Math.round(p.z)];

test('거울: 저 혼자 쉬지 않고 돌며 풍선을 놓는다. 방귀에 갇히지도, 끝나지도, 어디에 끼지도 않는다', () => {
  const match = mirrorMatch(), walker = new MirrorWalker(), been = new Set<string>();
  let drops = 0, still = 0, longest = 0;
  reflect(match, walker, 60 * 60, (events) => {
    const [p] = match.players;
    drops += events.filter((e) => e.t === 'drop').length; been.add(spot(match).join()); still = p.moving ? 0 : still + 1; longest = Math.max(longest, still);
    assert.equal(p.state, 'on'); assert.ok(p.x >= 0 && p.z >= 0 && p.x <= MIRROR.w - 1 && p.z <= MIRROR.h - 1);
  });
  assert.equal(match.over, null);
  assert.ok(drops > 15, `${drops}`); assert.ok(been.size >= 22, `${been.size}`); assert.ok(longest < 60, `${longest}`);
});

test('거울의 바닥을 누르면 거기로 가서 풍선을 놓고 다시 돈다. 기둥이나 판 밖은 갈 수 없다', () => {
  const match = mirrorMatch(), walker = new MirrorWalker();
  assert.deepEqual([walker.send(match, 4, 2), walker.send(match, MIRROR.w, 0), walker.send(match, -1, 0)], [false, false, false]);
  for (const to of [[8, 5], [0, 0], [5, 3], [3, 2]]) {
    assert.equal(walker.send(match, to[0], to[1]), true);
    let at: number[] | null = null;
    reflect(match, walker, 260, (events) => { if (!at && events.some((e) => e.t === 'drop')) at = spot(match); });
    assert.deepEqual(at, to);
  }
  const from = spot(match).join();
  reflect(match, walker, 60);
  assert.notEqual(spot(match).join(), from);
});

test('거울: 움직임을 줄였으면 서 있기만 하고, 풍선을 보여 달라면 놓고 옆으로 비켜선다. 줄기를 보여 달라면 금세 터진다', () => {
  const match = mirrorMatch(), walker = new MirrorWalker();
  walker.still = true;
  reflect(match, walker, 200);
  assert.deepEqual([spot(match), match.balloons.length], [[0, 1], 0]);
  walker.show(match, BALLOON); reflect(match, walker, 60);
  assert.deepEqual([spot(match), match.balloons.map(({ x, z }) => [x, z])], [[2, 1], [[0, 1]]]);
  reflect(match, walker, 200);
  walker.show(match, JET);
  let popped = 0;
  reflect(match, walker, 40, (events) => { popped += events.filter((e) => e.t === 'boom').length; });
  assert.equal(popped, 1);
});

test('거울: 방귀가 남은 칸에 놓은 풍선은 그 틱에 터져서 판에 없다. 그래도 멈추지 않고 소리를 내며, 다른 풍선은 건드리지 않는다', () => {
  for (const others of [0, 1]) {
    const match = mirrorMatch(), walker = new MirrorWalker();
    walker.still = true;
    match.jets.push({ id: match.nextId++, owner: 0, x: 0, z: 1, arms: [1, 2, 0, 2], from: 0, until: 30 });
    if (others) match.balloons.push({ id: match.nextId++, owner: 0, x: 8, z: 5, from: 0, at: 500, reach: 2, pass: 0, roll: 0, hop: 500 });
    walker.show(match, BALLOON, true);
    const { events, toot } = walker.step(match);
    assert.deepEqual([events.map(({ t }) => t), toot], [['drop', 'boom'], true]);
    assert.deepEqual(match.balloons.map(({ x, z, at }) => [x, z, at]), others ? [[8, 5, 500]] : []);
    assert.equal(reflect(match, walker, 520), 0); // 다른 풍선이 터지는 소리는 내지 않는다
  }
});

test("거울: '방귀 줄기' 를 어떤 간격으로 잇달아 눌러도 멈추지 않고, 누른 것마다 소리가 난다", () => {
  let atOnce = 0;
  for (let start = 0; start < 600; start += 40) for (let gap = 1; gap <= 70; gap++) {
    const match = mirrorMatch(), walker = new MirrorWalker();
    const count = (events: readonly CrazyEvent[]) => { if (events.some((e) => e.t === 'drop') && !match.balloons.some((b) => b.from === match.tick)) atOnce += 1; };
    reflect(match, walker, start);
    walker.show(match, JET, true); const first = reflect(match, walker, gap, count);
    walker.show(match, JET, true); const toots = first + reflect(match, walker, 200, count);
    // 앞의 풍선이 아직 있을 때 놓은 것은 함께 터질 수 있다.
    assert.ok(toots === 2 || (toots === 1 && first === 0), `${start} 틱에서 ${gap} 틱 뒤: ${toots}`);
  }
  assert.ok(atOnce > 20, `${atOnce}`);
});
