import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout } from '../src/shared/officeLayout.ts';
import { OFFICE_CAT_TUNE } from '../src/shared/officeCat.ts';
import { catPlayOf } from '../src/features/office/cat/catAnchor.ts';
import type { CatAnchor } from '../src/features/office/cat/catAnchor.ts';
import type { CatWorld } from '../src/features/office/cat/catDay.ts';
import { catDice } from '../src/features/office/cat/catDice.ts';
import { buildCatLand } from '../src/features/office/cat/catLand.ts';
import type { CatPoint } from '../src/features/office/cat/catLand.ts';
import { catSeenAt } from '../src/features/office/cat/catPlan.ts';
import { kittenAlong } from '../src/features/office/cat/kittenDay.ts';
import { kittenSeenAt } from '../src/features/office/cat/kittenPlay.ts';
import { officeSameRoom } from '../src/features/office/domain/officeGrid.ts';
import { CatNet, catOffice, checkCatPlan, randomCatOffice } from './helpers/officeCatWorld.ts';

const worldOf = (layout: OfficeLayout): CatWorld => ({ land: buildCatLand(layout), tune: OFFICE_CAT_TUNE, sky: () => 'sun' });
const START = Date.UTC(2026, 11, 24, 3);

/** A swing: the cat resting somewhere (or on the floor), the end of the line landing on the floor of the same room, the kitten near him. */
function swing(world: CatWorld, seed: number, more: Partial<CatAnchor> = {}): { anchor: CatAnchor; kid: CatPoint } | null {
  const dice = catDice(seed), { land } = world, all = [...land.by.floor, ...land.spots], from = all[Math.floor(dice() * all.length)];
  if (!from) return null;
  for (let tries = 0; tries < 40; tries++) {
    const a = dice() * 6.283, far = 0.4 + dice() * 5, to = { x: from.stand.x + Math.cos(a) * far, z: from.stand.z + Math.sin(a) * far };
    if (!land.clear(to.x, to.z) || !land.path(from.stand, to)) continue;
    const kid = land.near(from.stand.x + dice() * 3 - 1.5, from.stand.z + dice() * 3 - 1.5, 3) ?? from.stand;
    return { kid, anchor: { k: 'd', c: 0, a: 'swing', n: START, t: START, r: Math.floor(dice() * 0x7fffffff), u: 'user-a', x: from.x, z: from.z, y: from.y, to: [to.x, to.z], g: Math.floor(dice() * 3), i: 0, l: 3, ...more } as CatAnchor };
  }
  return null;
}

test('낚싯대: 까만 고양이도 아기 고양이도 벽과 가구를 뚫지 않고, 줄 끝은 바닥에 떨어진다', () => {
  const offices: Array<[string, OfficeLayout, number]> = [['처음 배치', DEFAULT_OFFICE_LAYOUT, 200], ['고양이 사무실', catOffice(), 500], ...Array.from({ length: 10 }, (_, i): [string, OfficeLayout, number] => [`무작위 ${i}`, randomCatOffice(i + 1), 60])];
  let made = 0, fell = 0, hugged = 0;
  for (const [name, layout, count] of offices) {
    const world = worldOf(layout);
    for (let seed = 1; seed <= count; seed++) {
      const one = swing(world, seed, { i: seed % 5 === 0 ? 9 : seed % 3 }); if (!one) continue;
      const play = catPlayOf(world, one.anchor), { bait } = play, who = `${name} ${seed}`;
      made++;
      assert.ok(bait, who);
      checkCatPlan(world.land, play.plan, who);
      const kid = kittenAlong(world, play.plan, { t: START, ...one.kid }, one.anchor.r, false, bait);
      checkCatPlan(world.land, kid, `${who} 아기`);
      // The end of the line: one movement after another, and what is on the floor is on ground nobody has put anything on.
      let was = -Infinity;
      for (const { at, ms, to } of bait.moves) { assert.ok(at >= was - 200, `${who}: 줄 끝이 겹친다 ${at} < ${was}`); was = at + ms; if (to.y === 0) assert.ok(world.land.clear(to.x, to.z), `${who}: 줄 끝이 가구 속에 ${to.x}, ${to.z}`); }
      assert.ok(bait.free > START && bait.free <= bait.end + 1 && bait.end <= play.busy + 1, `${who}: 때가 어긋난다`);
      assert.ok(bait.end - START < 15_000, `${who}: 끝날 줄을 모른다`);
      const { held } = bait;
      if (held) {
        assert.ok(held.until > held.from && held.until <= bait.end + 1, who);
        const mid = (held.from + held.until) / 2;
        if (held.who === 0) assert.equal(catSeenAt(play.plan, mid).move, 'belly', who);
        else { fell++; assert.notEqual(catSeenAt(play.plan, mid).move, 'belly', who); if (kittenSeenAt(kid, mid).step.way === 'rub') hugged++; }
      }
    }
  }
  // Now and then the runaway end lands in the kitten's arms, and he is nearly always there to hold it.
  assert.ok(made > 700 && fell > 20 && hugged / fell > 0.8, `${made} · ${fell} · ${hugged}`);
});

test('낚싯대: 깃털이 제일 잘 잡힌다. 자꾸 휘두르면 딴청도 부린다', () => {
  const world = worldOf(catOffice()), caught = [0, 0, 0], all = [0, 0, 0];
  let bored = 0, times = 0;
  for (let seed = 1; seed <= 900; seed++) {
    const tip = seed % 3, one = swing(world, seed, { g: tip }); if (!one) continue;
    all[tip]++; if (catPlayOf(world, one.anchor).bait?.held?.who === 0) caught[tip]++;
    times++; if (catPlayOf(world, { ...one.anchor, i: 8 }).bait?.leaps.length === 0) bored++;
  }
  const [mouse, feather, fish] = caught.map((n, i) => n / all[i]);
  assert.ok(feather > mouse + 0.08 && feather > fish + 0.08, `${mouse} · ${feather} · ${fish}`);
  assert.ok(bored / times > 0.2 && bored / times < 0.5, String(bored / times));
});

/** Everybody but the first two is far away; the cat is awake on the floor and nobody's. */
async function calm(net: CatNet): Promise<CatPoint> {
  for (let i = 0; i < 900; i++) {
    const { brain } = net.pcs[0], seen = brain.seen(net.clock);
    if (seen && seen.y < 0.02 && !brain.asleep(net.clock) && !brain.playing(net.clock)) { for (const pc of net.pcs) Object.assign(pc.self, { x: seen.x + 1, z: seen.z, plays: false }); return seen; }
    await net.run(2_000, () => { for (const pc of net.pcs) pc.self.ready = false; }, 250);
  }
  throw new Error('it never wakes');
}
const near = (net: CatNet, from: CatPoint): CatPoint => { const to = net.land.near(from.x + 1.2, from.z + 0.4, 3); assert.ok(to); return to; };

test('낚싯대: 한 번 휘두르면 모두의 화면에서 같은 때 같은 자리로 뛴다', async () => {
  const net = new CatNet({ exact: true, start: START }), cat = await calm(net), [me] = net.pcs;
  me.self.ready = true;
  const before = net.sent.length, to = near(net, cat);
  assert.ok(me.brain.swing(to, 1, 0));
  assert.equal(net.sent.length, before + 1, '소식은 하나다');
  await net.run(900);
  const plans = net.pcs.map((pc) => pc.brain.playing(net.clock)?.bait);
  assert.ok(plans[0]);
  for (const bait of plans) assert.deepEqual(bait, plans[0]);
  const kids = net.pcs.map((pc) => pc.kid.plan(net.clock)?.steps);
  for (const kid of kids) assert.deepEqual(kid, kids[0]);
  assert.equal(net.sent.length, before + 1, '그 뒤로는 아무것도 보내지 않는다');
});

test('낚싯대: 멀리 있거나 남의 품에 있으면 덤비지 않고, 자고 있으면 어쩌다 깬다', async () => {
  const net = new CatNet({ exact: true, start: START }), cat = await calm(net), [me, other] = net.pcs, to = near(net, cat);
  me.self.ready = other.self.ready = true;
  assert.equal(me.brain.swing({ x: cat.x + 30, z: cat.z }, 0, 0), false, '아홉 칸보다 멀다');
  assert.ok(other.brain.lift());
  await net.run(700);
  assert.equal(me.brain.swing(to, 0, 0), false, '남이 안고 있다');
  other.brain.putDown({ x: cat.x, z: cat.z });
  await net.run(40_000, () => { for (const pc of net.pcs) pc.self.ready = false; });
  // Asleep: about one in three.
  let slept = 0, woke = 0;
  for (let i = 0; i < 4_000 && slept < 60; i++) {
    await net.run(20_000, () => { for (const pc of net.pcs) pc.self.ready = false; }, 1_000);
    const seen = me.brain.seen(net.clock); if (!seen || !me.brain.asleep(net.clock)) continue;
    const spot = net.land.near(seen.x + 1, seen.z + 0.6, 4); if (!spot || !officeSameRoom(net.land.grid, seen, spot)) continue;
    me.self.ready = true; slept++;
    if (me.brain.swing(spot, 0, 0)) woke++;
  }
  assert.ok(slept >= 40, String(slept));
  assert.ok(woke / slept > 0.15 && woke / slept < 0.6, `${woke} / ${slept}`);
});
