import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TerraceGpuTimer, TerraceLoad, TerracePacer } from '../src/features/office/render/terracePerformance.ts';
import type { TerraceLevel } from '../src/features/office/render/terraceQualitySetting.ts';

test('terrace draw budgets do not depend on display refresh or penalize the first input', () => {
  for (const hz of [60, 120, 144]) {
    for (const [mode, sky, action, blurred] of [['high', 20, hz, 10], ['balanced', 12, 30, 6], ['eco', 8, 20, 4]] as const) {
      const p = new TerracePacer();
      function count(moving: boolean, blur: boolean) {
        p.reset();
        let n = 0;
        for (let i = 0; i < hz * 10; i++) if (p.due(i * 1000 / hz, mode, true, moving, false, blur)) n++;
        return n;
      }
      assert.equal(count(false, false), sky * 10);
      assert.equal(count(true, false), action * 10);
      assert.equal(count(false, true), blurred * 10);
      p.reset();
      assert.ok(p.due(0, mode, true, false, false, false));
      assert.ok(p.due(1, mode, true, true, false, false));
    }
  }
});

test('a background loop capped at 15 fps retains its lower draw budgets', () => {
  for (const [level, expected] of [['high', 10], ['balanced', 6], ['eco', 4]] as const) {
    const p = new TerracePacer();
    let total = 0;
    for (let i = 0; i < 150; i++) if (p.due(i * 1000 / 15, level, true, false, false, true)) total++;
    assert.equal(total, expected * 10);
  }
});

test('no catch-up burst, no motion on static shots, and an owed action frame is released', () => {
  const p = new TerracePacer();
  const due = (t: number, action = false) => p.due(t, 'eco', false, action, false, false);
  assert.ok(due(0, true));
  assert.ok(!due(17, true));
  assert.ok(due(50, true));
  assert.ok(!due(500));
  assert.ok(due(2500, true));
  assert.ok(!due(2517, true));
  p.reset();
  assert.ok(p.due(2500, 'high', true, false, true, false));
  assert.ok(!p.due(2600, 'high', true, false, true, false));
  assert.ok(p.due(2620, 'high', true, false, true, false));
});

test('automatic quality measures rendering, not requested fps, and changes one step after sustained load', () => {
  const load = new TerraceLoad();
  let level: TerraceLevel = 'high', time = 0;
  load.tick(0, 16, level);
  function windowOf(cpu: number, gpu?: number, interval = 16) {
    for (let i = 0; i < 120; ++i) {
      if (i % 8 === 0) load.draw(cpu, gpu);
      level = load.tick(++time * 1000 / 60, interval, level);
    }
    return level;
  }
  load.draw(900, 300);
  assert.equal(windowOf(2, 6), 'high');
  assert.equal(windowOf(16), 'high');
  assert.equal(windowOf(2, 6), 'high');
  assert.equal(windowOf(2, 20), 'high');
  assert.equal(windowOf(2, 20), 'balanced');
  assert.equal(windowOf(24), 'balanced');
  assert.equal(windowOf(24), 'eco');
  for (let i = 0; i < 3; i++) assert.equal(windowOf(2, 6), 'eco');
  assert.equal(windowOf(2, 6), 'balanced');
  for (let i = 0; i < 5; i++) assert.equal(windowOf(2, 9), 'balanced');
  for (let i = 0; i < 4; i++) windowOf(2, 6);
  assert.equal(level, 'high');
  assert.equal(windowOf(1, undefined, 35), 'high');
  assert.equal(windowOf(1, undefined, 35), 'balanced');
  load.reset();
  assert.equal(windowOf(30), 'balanced');
  time += 300;
  assert.equal(windowOf(30), 'balanced');
});

test('GPU samples are asynchronous, optional and released even on disjoint events and setting changes', () => {
  let available = false, disjoint = false, nested = false, reads = 0, deletes = 0, starts = 0, ends = 0;
  const gl = {
    QUERY_RESULT_AVAILABLE: 3, QUERY_RESULT: 4,
    getExtension: () => ({ TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2 }),
    getParameter: () => disjoint, getQuery: () => nested,
    createQuery: () => ({}), deleteQuery: () => deletes++,
    beginQuery: () => starts++, endQuery: () => ends++,
    getQueryParameter: (_: unknown, key: number) => key === 3 ? available : (++reads, 5e6),
  };
  const timer = new TerraceGpuTimer(gl as unknown as WebGL2RenderingContext);
  timer.begin(0); timer.end();
  timer.begin(50); timer.end();
  assert.equal(reads, 0);
  available = true;
  assert.equal(timer.begin(100), 5);
  timer.begin(401); timer.end();
  disjoint = true;
  assert.equal(timer.begin(501), undefined);
  disjoint = false;
  nested = true;
  timer.begin(900);
  nested = false;
  timer.begin(1300);
  timer.reset();
  assert.deepEqual([reads, deletes, starts, ends], [1, 3, 3, 3]);
  const unsupported = new TerraceGpuTimer({ getExtension: () => null } as unknown as WebGL2RenderingContext);
  assert.equal(unsupported.begin(0), undefined);
  unsupported.end(); unsupported.reset();
});
