import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

type Store = typeof import('../src/features/office/render/officeRenderSettings.ts');
const fresh = (id: string): Promise<Store> => import(`../src/features/office/render/officeRenderSettings.ts?${id}`);

function preview(t: TestContext, search: string, initial = '') {
  const props = ['location', 'localStorage'];
  const old = props.map(k => Object.getOwnPropertyDescriptor(globalThis, k));
  const state = { json: initial, writes: 0, fail: false };
  Object.defineProperty(globalThis, 'location', { value: { search }, configurable: true });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: () => state.json,
    setItem: (_: string, value: string) => {
      if (state.fail) throw new Error('full');
      state.json = value;
      state.writes++;
    },
  } });
  t.after(() => props.forEach((k,i) => {
    const desc = old[i];
    if (desc) Object.defineProperty(globalThis, k, desc);
    else Reflect.deleteProperty(globalThis, k);
  }));
  return state;
}

test('새 설치는 서교동으로 시작하고 사용자가 고른 기본 도트를 재시작 후에도 유지한다', async t => {
  preview(t, '');
  const store = await fresh('installed');
  assert.deepEqual(store.readOfficeRenderSettings(), { optimized:true, depth:true, street:true, focus:false });
  store.setOfficeRenderSettings({depth:false});
  const again = await fresh('installed-again');
  assert.deepEqual(again.readOfficeRenderSettings(), { optimized:true, depth:false, street:false, focus:false });
});

test('기본은 렌더링 최적화 켬, 링크의 입체 배경 및 초점은 사용자 선택을 덮지 않는다', async t => {
  const state = preview(t, '?terrace=B&focus=deck', '{');
  const settings = await fresh('shared-link');
  assert.deepEqual(settings.readOfficeRenderSettings(), { optimized:true, depth:true, street:false, focus:true });
  assert.equal(state.writes, 0);
  let updates = 0;
  const off = settings.subscribeOfficeRenderSettings(() => { updates++; });
  const original = settings.readOfficeRenderSettings();
  settings.setOfficeRenderSettings({ optimized:true });
  assert.equal(settings.readOfficeRenderSettings(), original);
  settings.setOfficeRenderSettings({ optimized:false });
  assert.deepEqual(JSON.parse(state.json), { optimized:false, depth:true, street:true, focus:false });
  assert.equal(state.writes, 1);
  assert.equal(updates, 1);
  off();
  state.fail = true;
  settings.setOfficeRenderSettings({ optimized:true });
  assert.equal(settings.readOfficeRenderSettings().optimized, true);
  assert.equal(updates, 1);
});

test('화면 갱신 선택과 무관하게 그래픽과 렌더링 설정을 별도로 보존한다', async t => {
  const state = preview(t, '', '{"optimized":false,"depth":3,"focus":true,"unrelated":1}');
  const store = await fresh('values');
  assert.deepEqual(store.readOfficeRenderSettings(), { optimized:false, depth:true, street:true, focus:true });
  store.setOfficeRenderSettings({ depth:true, street:false, focus:false });
  const again = await fresh('resume');
  assert.deepEqual(again.readOfficeRenderSettings(), { optimized:false, depth:true, street:false, focus:false });
  assert.equal(state.writes, 1);
});

test('서교동은 입체 모드로 저장하고 기본 도트로 돌아가면 지역 배경도 끈다', async t => {
  const state = preview(t, '?street=seogyo');
  const store = await fresh('street');
  assert.equal(store.readOfficeRenderSettings().street, true);
  assert.equal(store.readOfficeRenderSettings().depth, true);
  assert.equal(state.writes, 0);
  store.setOfficeRenderSettings({ depth: false });
  assert.equal(store.readOfficeRenderSettings().street, false);
  store.setOfficeRenderSettings({ street: true });
  assert.equal(JSON.parse(state.json).street, true);
  assert.equal(JSON.parse(state.json).depth, true);
  store.setOfficeRenderSettings({ depth: true, street: false });
  assert.equal(store.readOfficeRenderSettings().street, false);
  assert.equal(store.readOfficeRenderSettings().depth, true);
});

test('사무실 새 창에서 고른 최적화·배경·프레임이 원래 창에 반영되고 되쓰기나 자동 단계 공유는 없다', async t => {
  const state = preview(t, '?terrace=B&focus=deck');
  const before = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const events = new EventTarget();
  Object.defineProperty(globalThis,'window',{value:events,configurable:true});
  t.after(() => {
    if (before) Object.defineProperty(globalThis,'window',before);
    else Reflect.deleteProperty(globalThis,'window');
  });
  const store = await fresh('popup');
  const q = await import('../src/features/office/render/terraceQualitySetting.ts');
  const unsubscribe = [store.subscribeOfficeRenderSettings(() => {}),q.subscribeTerraceQuality(() => {})];
  t.after(()=>unsubscribe.forEach(off=>off()));
  const change = (key:string) => events.dispatchEvent(Object.assign(new Event('storage'),{key}));
  const graphicsKey = 'bflow:office:render-settings:1', frameKey = 'bflow:office:terrace-quality:1';
  state.json = JSON.stringify({optimized:false,depth:true,street:true,focus:false});
  change(graphicsKey);
  assert.deepEqual(store.readOfficeRenderSettings(), { optimized:false,depth:true,street:false,focus:true });
  state.json = JSON.stringify({optimized:false,depth:false,street:false,focus:false});
  change(graphicsKey);
  assert.equal(store.readOfficeRenderSettings().depth,false);
  state.json = 'eco';
  change(frameKey);
  assert.deepEqual(q.readTerraceQuality(), {mode:'eco',level:'eco'});
  state.json = 'auto';
  change(frameKey);
  q.reportTerraceLevel('balanced');
  change(frameKey);
  assert.deepEqual(q.readTerraceQuality(), {mode:'auto',level:'balanced'});
  assert.equal(state.writes,0);
});
