import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

type Store = typeof import('../src/features/office/render/terraceQualitySetting.ts');
const fresh = (id: string): Promise<Store> =>
  import(`../src/features/office/render/terraceQualitySetting.ts?${id}`);

function useStorage(t: TestContext, value: Pick<Storage, 'getItem' | 'setItem'>) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
}

test('자동 화질은 실제 단계가 달라질 때만 알리고 단계는 저장하지 않는다', async t => {
  let writes = 0;
  useStorage(t, { getItem: () => null, setItem: () => { writes++; } });
  const store = await fresh('auto');
  const read = store.readTerraceQuality;
  const first = read();
  assert.deepEqual(first, { mode: 'auto', level: 'high' });
  let updates = 0;
  const off = store.subscribeTerraceQuality(() => { updates++; });
  store.reportTerraceLevel('high');
  assert.equal(first, read());
  store.reportTerraceLevel('balanced');
  const next = read();
  assert.deepEqual(next, { mode: 'auto', level: 'balanced' });
  store.reportTerraceLevel('balanced');
  store.setTerraceQuality('auto');
  assert.equal(next, read());
  assert.equal(updates, 1);
  off();
  store.reportTerraceLevel('eco');
  assert.equal(read().level, 'eco');
  assert.equal(updates, 1);
  assert.equal(writes, 0);
});

test('수동 선택은 재실행 후에도 유지하고 자동 단계 보고를 무시한다', async t => {
  const data = new Map<string, string>();
  useStorage(t, { getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } });
  let store = await fresh('manual');
  for (const mode of ['balanced', 'eco', 'high'] as const) {
    store.setTerraceQuality(mode);
    store.reportTerraceLevel(mode === 'high' ? 'eco' : 'high');
    assert.deepEqual(store.readTerraceQuality(), { mode, level: mode });
    store = await fresh(mode);
    assert.deepEqual(store.readTerraceQuality(), { mode, level: mode });
  }
  store.setTerraceQuality('auto');
  store.reportTerraceLevel('eco');
  assert.deepEqual((await fresh('restart')).readTerraceQuality(), { mode: 'auto', level: 'high' });
});

test('잘못된 저장값과 입력을 거르고 저장소가 막혀 있어도 화질을 바꾼다', async t => {
  useStorage(t, { getItem: () => 'invalid', setItem() { throw new Error('write blocked'); } });
  const store = await fresh('invalid');
  store.setTerraceQuality('bad' as never);
  store.reportTerraceLevel('auto' as never);
  assert.deepEqual(store.readTerraceQuality(), { mode: 'auto', level: 'high' });
  store.setTerraceQuality('eco');
  assert.deepEqual(store.readTerraceQuality(), { mode: 'eco', level: 'eco' });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
  const blocked = await fresh('blocked');
  assert.deepEqual(blocked.readTerraceQuality(), { mode: 'auto', level: 'high' });
  blocked.setTerraceQuality('balanced');
  assert.equal(blocked.readTerraceQuality().level, 'balanced');
});
