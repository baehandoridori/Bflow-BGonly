import test from 'node:test';
import assert from 'node:assert/strict';
import { OfficeSmokeFlow, type SmokeMark, type SmokeSource } from '../src/features/office/domain/officeSmokeFlow.ts';
import type { OfficeLiveDeed } from '../src/shared/officeDeed.ts';
import { runOfficeStage } from './helpers/officeStageHarness.ts';

const face: SmokeSource = { x: 7, y: 0, z: 9, dir: 'R', turn: 0, roll: 0, mouth: [23, 21] };
function visible(flow: OfficeSmokeFlow, now: number, show = true) {
  const marks: SmokeMark[] = [];
  flow.draw(now, () => show, mark => marks.push(mark));
  return marks;
}

test('입에서 먼저 앞으로 뻗고 위로 풀린다. 시점과 앉은 높이, 불씨 위치를 맞춘다', () => {
  for (const [turn, dx, dz] of [[0, 1, 0], [1, 0, -1], [2, -1, 0], [3, 0, 1]] as const) {
    const flow = new OfficeSmokeFlow(), owner = {};
    flow.begin(owner, 0);
    flow.sample(owner, { ...face, turn, y: -.18 }, 0, false);
    const [origin, tip] = visible(flow, 0);
    assert.equal(tip.tip, true);
    assert.equal(origin.y, -.18);
    assert.equal(origin.up, .75 + 1.1 / 32);
    assert.ok((tip.x - origin.x) * dx + (tip.z - origin.z) * dz > .1);
    const [jet] = visible(flow, .33);
    assert.ok((jet.x - origin.x) * dx + (jet.z - origin.z) * dz > .5);
    assert.ok(jet.up - origin.up < .2);
    const [lifted, split] = visible(flow, 1.45);
    assert.ok(lifted.radius > jet.radius && lifted.up - jet.up > .3 && lifted.alpha < jet.alpha);
    assert.ok(split && split.radius < lifted.radius);
    assert.deepEqual(visible(flow, 1.45, false), []);
    flow.advance(3.4, false);
    assert.equal(flow.active, false);
  }
});

test('저프레임에서도 이동한 경로 중간에 입김이 남고, 돌아보면 새로 나온 연기만 방향을 바꾼다', () => {
  const flow = new OfficeSmokeFlow(), owner = {};
  flow.begin(owner, 0);
  flow.sample(owner, face, 0, false);
  flow.sample(owner, { ...face, z: face.z + 1 }, .2, false);
  const cloud = visible(flow, .2).filter(p => !p.tip);
  assert.ok(cloud.length >= 5);
  assert.ok(cloud.some(p => p.z > face.z + .2 && p.z < face.z + .8));
  const previous = visible(flow, .4)[0];
  flow.sample(owner, { ...face, x: face.x - 1, dir: 'L', mouth: [8, 21] }, .4, false);
  assert.deepEqual(visible(flow, .4)[0], previous);
  const after = visible(flow, .7);
  assert.ok(after.some(p => !p.tip && p.x < face.x - 1.5) && after.some(p => !p.tip && p.x > face.x + 1));
  flow.advance(200, false);
  flow.sample(owner, face, 200, false);
  assert.deepEqual(visible(flow, 200).map(p => p.tip), [true]);
});

test('움직임 최소는 박자마다 제자리에서 한 번만 옅어지고, 껐을 때 밀린 불씨를 만들지 않는다', () => {
  const flow = new OfficeSmokeFlow(), owner = {};
  flow.begin(owner, 0);
  flow.sample(owner, face, 0, true);
  flow.sample(owner, face, .5, true);
  const [first] = visible(flow, 0), later = visible(flow, .5);
  assert.equal(later.length, 1);
  assert.equal(first.x, later[0].x);
  assert.ok(first.alpha > later[0].alpha);
  flow.advance(2, true);
  assert.equal(flow.active, false);
  flow.advance(2.1, false);
  flow.sample(owner, face, 2.1, false);
  assert.ok(visible(flow, 2.1).length <= 2);
});

test('실제 사무실의 내 담배와 동료 담배에 같은 그리기를 쓰며 연기를 위한 추가 신호는 없다', async () => {
  const sent: OfficeLiveDeed[] = [];
  const { stage, frames, dev } = await runOfficeStage({
    myId: 'me', terracePreview: true, onDeed: d => sent.push(d),
    members: ['me', 'peer'].map(id => ({ id, name: id, avatar: null, desk: null })),
  });
  try {
    const lab = (stage as unknown as { lab: { smokeFlow: OfficeSmokeFlow; now: number } }).lab;
    stage.applyLive({ t: 'here', people: [{ s: 'session1', u: 'peer', at: { v: 1, x: 4, z: 8.5, k: 's', d: 'L' } }] });
    dev.place(8, 8.5, 'R');
    stage.applyLive({ t: 'deed', u: 'peer', deed: { v: 1, k: 'k', t: 40 } });
    dev.smoke();
    frames(105);
    const cloud = visible(lab.smokeFlow, lab.now).filter(p => !p.tip);
    assert.ok(cloud.some(p => p.x > 8.75) && cloud.some(p => p.x < 3.25));
    assert.deepEqual(sent, [{ v: 1, k: 'k', t: 40 }]);
    dev.smoke();
    stage.applyLive({ t: 'deed', u: 'peer', deed: { v: 1, k: 'k', t: 0 } });
    frames(200);
    assert.equal(lab.smokeFlow.active, false);
  } finally { stage.dispose(); }
});
