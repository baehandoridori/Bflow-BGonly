// 담배: 시간과 박자(domain/officeSmoke.ts), 연기와 공기의 이름(domain/officeGas.ts 의 puff), 입의 자리(render/officeCigarette.ts).
// 무대에서 물고 끄고 서로 보는 것은 tests/officeSmokeStage.test.ts 가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_DEED } from '../src/shared/officeDeed.ts';
import type { OfficeLayout } from '../src/shared/officeLayout.ts';
import { OFFICE_SMOKE, OFFICE_SMOKE_ME, OfficeSmokers, officeSmokePuffs } from '../src/features/office/domain/officeSmoke.ts';
import { OFFICE_FART_AMOUNT, OFFICE_GAS_STEP, OFFICE_PUFF_AMOUNT, OFFICE_SMOKE_AIR_NAMES, OfficeGas, officeFart } from '../src/features/office/domain/officeGas.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { officeDefaultArt } from '../src/features/office/domain/officeSprite.ts';
import { officeCigarettePixels, officeCigaretteShift, officeMouths } from '../src/features/office/render/officeCigarette.ts';

const room = (id: string, x: number, z: number, w: number, d: number) => ({ id, name: id, rects: [{ x, z, w, d }], floor: '#8a6f5a', wall: '#cfc8ba' });
const gasOf = (rooms: OfficeLayout['rooms'], before?: OfficeGas) => new OfficeGas(buildOfficeGrid({ rooms, wallItems: [] }), [], before);
const run = (gas: OfficeGas, seconds: number) => { for (let i = 0; i < Math.round(seconds / OFFICE_GAS_STEP); i++) gas.step(); };
const AT = { x: 5, z: 5, dir: 'R' as const };

test('a cigarette is forty seconds and eleven puffs, some three and three quarter seconds apart; what they blow is about four farts', () => {
  assert.equal(officeSmokePuffs(0), 0);
  assert.equal(officeSmokePuffs(OFFICE_DEED.smoke), 11);
  const total = officeSmokePuffs(OFFICE_DEED.smoke) * OFFICE_PUFF_AMOUNT;
  assert.ok(Math.abs(total - 48) < 1, `${total}`);
  assert.ok(Math.abs(total / OFFICE_FART_AMOUNT - 4) < 0.1);
  const smokers = new OfficeSmokers(), at: number[] = [], firsts: boolean[] = [];
  assert.equal(smokers.light(OFFICE_SMOKE_ME, OFFICE_DEED.smoke, 1000), true);
  let now = 1000;
  while (smokers.step(now, (u, first) => { assert.equal(u, OFFICE_SMOKE_ME); at.push((now - 1000) / 1000); firsts.push(first); })) now += 1000 / 60;
  assert.equal(at.length, 11);
  assert.deepEqual([firsts[0], firsts.slice(1).some(Boolean)], [true, false]);
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= 3.5 && at[i] - at[i - 1] <= 4, `${at[i] - at[i - 1]}`);
  assert.ok(now >= 1000 + (40 + OFFICE_SMOKE.ash) * 1000 && now < 1000 + (40 + OFFICE_SMOKE.ash) * 1000 + 40, 'out on its own, the ash a moment longer');
});

test('who is told of it half way smokes in the same beat; told again only the end moves; nothing is made up for a while nobody looked', () => {
  const a = new OfficeSmokers(), b = new OfficeSmokers(), puffs = (one: OfficeSmokers, from: number, to: number) => {
    const at: number[] = [];
    for (let now = from; now < to; now += 10) one.step(now, () => at.push(now));
    return at;
  };
  a.light('u2', 40, 0); puffs(a, 0, 13000);
  assert.equal(a.left('u2', 13000), 27);
  b.light('u2', 27, 13000);
  assert.deepEqual(puffs(b, 13000, 40000), puffs(a, 13000, 40000));
  // the same news again: it goes on burning, only until when is put right
  const c = new OfficeSmokers();
  c.light('u2', 40, 0); puffs(c, 0, 10000);
  assert.equal(c.light('u2', 30, 10500), false);
  assert.deepEqual([c.left('u2', 10500), c.burning('u2', 40400), c.burning('u2', 40500)], [30, true, false]);
  // twenty seconds without a frame: one puff, not five
  let n = 0;
  c.step(30000, () => { n += 1; });
  assert.equal(n, 1);
});

test('the ember brightens while drawing, holds still when motion is off, leaves a moment of ash; leaving takes it away, but never mine', () => {
  const smokers = new OfficeSmokers();
  smokers.light('u2', 40, 0); smokers.light(OFFICE_SMOKE_ME, 40, 0);
  const seen = (still: boolean) => Array.from({ length: 80 }, (_, i) => smokers.ember('u2', i * 50, still)!);
  assert.ok(Math.max(...seen(false)) === 1 && Math.min(...seen(false)) > 0 && new Set(seen(false)).size <= 8, 'a few steps of light, so a still picture is not drawn again');
  assert.equal(new Set(seen(true)).size, 1);
  assert.equal(smokers.ember('u3', 0, false), null);
  assert.deepEqual([smokers.out('u2', 5000), smokers.out('u2', 5000), smokers.out('u3', 5000)], [true, false, false]);
  assert.ok(smokers.ember('u2', 5100, false)! < 0);
  assert.equal(smokers.ember('u2', 5000 + OFFICE_SMOKE.ash * 1000, false), null);
  smokers.light('u2', 40, 6000);
  assert.deepEqual(smokers.others(6000), ['u2']);
  smokers.keep(() => false);
  assert.deepEqual([smokers.others(6000), smokers.burning(OFFICE_SMOKE_ME, 6000)], [[], true]);
});

test('the smoke comes out ahead of the face and drifts on that way, grey and as much as was blown; a fart is what it was', () => {
  for (const [dir, dx, dz] of [['R', 1, 0], ['L', -1, 0], ['D', 0, 1], ['U', 0, -1]] as const) {
    const gas = gasOf([room('a', 0, 0, 10, 10)]), ahead = (far: number) => gas.densityAt(5 + dx * far, 5 + dz * far);
    assert.equal(gas.puff({ x: 5, z: 5, dir }), true);
    run(gas, 0.3);
    assert.ok(ahead(0.6) > 0.1 && ahead(0.6) > ahead(-0.5) * 5, `${dir}: ${ahead(0.6)} ahead, ${ahead(-0.5)} behind`);
    run(gas, 0.9);
    assert.ok(ahead(1.2) > ahead(-0.8) * 3, `${dir}: it went on that way`);
    const air = gas.airAt(5, 5).air * 100 * 16;
    assert.ok(air > OFFICE_PUFF_AMOUNT * 0.9 && air <= OFFICE_PUFF_AMOUNT + 1e-6, `${air}`);
    for (let k = 0; k < gas.pixels.length; k += 4) if (gas.pixels[k + 3] > 40) assert.ok(Math.max(...gas.pixels.subarray(k, k + 3)) - Math.min(...gas.pixels.subarray(k, k + 3)) < 16, 'grey');
  }
  assert.equal(gasOf([room('a', 0, 0, 10, 10)]).puff({ x: 20, z: 5, dir: 'R' }), false, 'not from outside the floor');
});

test('a room more than half smoke is named for it — and for farts again once they have the upper hand; the next room is not', () => {
  assert.deepEqual([...OFFICE_SMOKE_AIR_NAMES], ['상쾌함', '매캐함', '자욱함', '숨 못 쉼']);
  const gas = gasOf([room('a', 0, 0, 10, 10), room('b', 10, 0, 4, 4)]), fart = () => { gas.fart(officeFart(AT, '#b5d568')); run(gas, 1); }, puff = (n: number) => { for (let i = 0; i < n; i++) { gas.puff(AT); run(gas, 1); } };
  assert.equal('smoky' in gas.airAt(5, 5), false);
  fart();
  assert.equal(gas.airAt(5, 5).smoky, undefined, 'all of it farts');
  puff(2);
  assert.equal(gas.airAt(5, 5).smoky, undefined, '8.8 of smoke to 12');
  puff(2);
  assert.equal(gas.airAt(5, 5).smoky, true, '17.6 to 12');
  assert.equal(gas.airAt(12, 2).smoky, undefined);
  fart();
  assert.equal(gas.airAt(5, 5).smoky, undefined);
  // two at once count as what they are, whichever is first
  const both = gasOf([room('a', 0, 0, 10, 10)]);
  both.puff(AT, 12); both.fart(officeFart({ ...AT, dir: 'L' }, '#b5d568', 4)); run(both, 1);
  assert.equal(both.airAt(5, 5).smoky, true);
});

test('a room built anew keeps what its air is; joined with a room of farts it is whatever there is more of', () => {
  const old = gasOf([room('a', 0, 0, 5, 10), room('b', 5, 0, 5, 10)]);
  for (let i = 0; i < 4; i++) { old.puff({ x: 2, z: 5, dir: 'U' }); run(old, 1); }
  old.fart(officeFart({ x: 8, z: 5, dir: 'U' }, '#b5d568')); run(old, 1);
  assert.deepEqual([old.airAt(2, 5).smoky, old.airAt(8, 5).smoky], [true, undefined]);
  const again = gasOf([room('a', 0, 0, 5, 12), room('b', 5, 0, 5, 10)], old);
  assert.deepEqual([again.airAt(2, 5).smoky, again.airAt(8, 5).smoky], [true, undefined]);
  // 17.6 of smoke and 12 of farts in one room; then another two farts
  const one = gasOf([{ ...room('a', 0, 0, 5, 10), rects: [{ x: 0, z: 0, w: 5, d: 10 }, { x: 5, z: 0, w: 5, d: 10 }] }], old);
  assert.equal(one.airAt(8, 5).smoky, true);
  for (let i = 0; i < 2; i++) { one.fart(officeFart(AT, '#b5d568')); run(one, 1); }
  assert.equal(one.airAt(8, 5).smoky, undefined);
});

test('the mouth is read from the drawing: the middle of the face from the front, the edge it faces from the side; the cigarette stays within its sheet', () => {
  const mouths = officeMouths(officeDefaultArt());
  assert.deepEqual(mouths, { D: [16, 21], U: [26, 21], L: [5, 21], R: [26, 21] });
  for (const dir of ['D', 'U', 'L', 'R'] as const) {
    const px = officeCigarettePixels(dir), shift = officeCigaretteShift(mouths[dir]), [mx, my] = mouths[dir];
    const xs: number[] = [], ys: number[] = [];
    let embers = 0;
    for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) {
      const a = px.data[(y * px.w + x) * 4 + 3];
      if (a > 0) { xs.push(x + shift.x * px.w - 8); ys.push(y - shift.y * px.h); }
      if (a > 0 && a < 255) embers += 1;
    }
    assert.equal(embers, 4, dir);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // (from the front it lies on the face: a dark line of one dot around it, so that a white face does not swallow it)
    const line = dir === 'D' ? 1 : 0;
    assert.ok(y0 >= my - line && y1 <= my + 2 + line && x0 >= -8 && x1 < 40, `${dir}: ${x0}..${x1}, ${y0}..${y1}`);
    // in the mouth at one end, out of the face at the other (from the front: over the face, to one side)
    if (dir === 'R') assert.ok(x0 === mx - 1 && x1 > mx + 4); else if (dir === 'L') assert.ok(x1 === mx + 1 && x0 < mx - 4);
    else if (dir === 'U') assert.ok(x0 === mx + 1); else assert.ok(x0 === mx - 1 && x1 < 27);
  }
});
