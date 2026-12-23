/** 어항에 비친 시선과 동작(설계 docs/superpowers/specs/2026-12-23-office-acting-design.md 6-2). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import { decodeOfficeEyes, eyesPixels } from '../src/features/office/domain/eyeStore.ts';
import type { OfficeEyes } from '../src/features/office/domain/eyeStore.ts';
import { OfficeAnimationStore, OFFICE_ANIMATION_STORAGE } from '../src/features/office/domain/officeAnimation.ts';
import { officeGlassGaze } from '../src/features/office/domain/officeAquarium.ts';
import { packOfficeMotion } from '../src/features/office/domain/officeMotion.ts';
import { officeDefaultArt } from '../src/features/office/domain/officeSprite.ts';
import { BaePeerMotion } from '../src/features/office/render/BaeMotion.ts';
import type { OfficePerson } from '../src/features/office/render/OfficeScene.ts';
import { passingVisitors, visitorFace } from '../src/features/habitat/aquarium/visitors.ts';
import type { Visitor } from '../src/features/habitat/aquarium/visitors.ts';
import type { OfficeFacing, OfficeLayout } from '../src/shared/officeLayout.ts';
import type { OfficeTurn } from '../src/features/office/domain/officeTurn.ts';

const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
/** 기본 배치의 수납장(p-2) 자리에 수조를 놓는다. 그 앞(15, 1.9)에 서서 위를 보면 어항에서는 앞모습이다. */
const TANK = 'p-2';
const furnished = { ...DEFAULT_OFFICE_LAYOUT, props: DEFAULT_OFFICE_LAYOUT.props.map((prop) => (prop.id === TANK ? { ...prop, kind: 'aquarium' } : prop)) } as OfficeLayout;
const stamp = (dir: OfficeFacing, mark: number) => {
  const pixels = officeDefaultArt()[dir];
  pixels.data.set([mark, 40, 7, 255], 0);
  return pixels;
};
/** 앞모습의 두 눈: 왼쪽 눈 하나만 좌우로 한 점씩 움직인다. */
const eyes = (): OfficeEyes => {
  const made = decodeOfficeEyes(null);
  made.enabled = true;
  made.poses.D[0] = { x: 12, y: 17, w: 3, h: 1, pupil: { 1: '#00ffee' }, fill: '#123456', rangeX: 1, rangeY: 0 };
  return made;
};
const pupilAt = (pixels: { w: number; data: Uint8ClampedArray }) => [12, 13, 14].find((x) => pixels.data[(17 * pixels.w + x) * 4 + 1] === 255);

/** 내 동작과 시선을 무대에 입힌다(무대는 따로 묶인 한 벌이라 다른 창이 바꾼 것처럼 알린다). */
function wear({ glass }: OfficeStageRun, { motion, gaze }: { motion?: (store: OfficeAnimationStore) => void; gaze?: OfficeEyes }) {
  if (motion) {
    let raw = '';
    const store = new OfficeAnimationStore({ getItem: () => null, setItem: (key, value) => { if (key === OFFICE_ANIMATION_STORAGE) raw = value; } });
    motion(store);
    store.flush();
    store.dispose();
    glass.fire('storage', { key: OFFICE_ANIMATION_STORAGE, newValue: raw });
  }
  if (gaze) glass.fire('storage', { key: 'bflow:office-eyes:1', newValue: JSON.stringify(gaze) });
}
/** 동작 1: 앞 · 뒤에 서로 다른 표시를 한 그림, 24칸 길이. */
const wave = (store: OfficeAnimationStore) => {
  store.setPixels(1, 'D', 0, stamp('D', 91));
  store.setPixels(1, 'U', 0, stamp('U', 93));
  store.setLength(1, 24);
  store.setEnabled(1, true);
};

test('어항에 비친 나: 사무실에서 뒤돌아 인사하면 어항에서는 앞모습의 같은 칸이 보인다', async (t) => {
  const run = await runOfficeStage({ myId: 'self', terracePreview: true, onOpenAquarium() {} }, furnished);
  t.after(() => run.stage.dispose());
  wear(run, { motion: wave });
  run.dev.place(15, 1.9, 'U');
  run.stage.setOpen('habitat');
  run.frames(4);
  const mine = () => run.stage.aquariumVisitors(TANK).find((one) => one.userId === 'self')!;
  assert.equal(mine().frame, 'D0');
  const idle = mine().look!(null)!;
  assert.equal(idle.stir, '', '아무 동작도 시선도 없으면 다시 나타날 까닭이 없다');
  assert.notEqual(idle.pixels.data[0], 91);

  assert.equal(run.stage.playMotion(1), null, '어항을 연 채로도 동작을 시작한다');
  run.frames(2);
  const first = mine().look!(null)!;
  assert.equal(first.pixels.data[0], 91, '사무실 화면(뒤)의 그림이 아니라 어항에서 보이는 앞모습의 첫 칸');
  assert.notEqual(first.stir, '');
  assert.equal(mine().look!(null)!.pixels, first.pixels, '같은 칸은 새로 만들지 않는다');
});

test('어항에서 시작하는 동작: 앉아 있으면 까닭을 주고, 꺼 둔 동작이면 켜는 곳을 알려 준다', async (t) => {
  const run = await runOfficeStage({ myId: 'self', terracePreview: true, onOpenAquarium() {} }, furnished);
  t.after(() => run.stage.dispose());
  run.frames(2);
  assert.match(run.stage.playMotion(3)!, /동작 3 사용을 켜세요/);
  const view = read('src/features/office/OfficeView.tsx'), stage = read('src/features/office/render/OfficeStage.ts');
  assert.match(stage, /if\(this\.seatId\)return '앉아 있을 때는 동작을 할 수 없어요/);
  assert.match(view, /<Habitat [\s\S]*?onMotion=\{[\s\S]*?playMotion\(/);
});

test('어항에 비친 동료: 받은 동작과 시선을 어항의 방향으로 그린다', async (t) => {
  const store = new OfficeAnimationStore(null);
  t.after(() => store.dispose());
  store.setPixels(1, 'D', 0, stamp('D', 81));
  store.setPixels(1, 'U', 0, stamp('U', 82));
  store.setLength(1, 48);
  store.setEnabled(1, true);
  const p = await packOfficeMotion(eyes(), store.getState().slots);
  const art = officeDefaultArt();
  const run = await runOfficeStage({
    myId: 'self', terracePreview: true, onOpenAquarium() {}, members: [{ id: 'peer', name: '동료', avatar: art, desk: null }],
  }, furnished);
  t.after(() => run.stage.dispose());
  run.stage.setOpen('habitat');
  run.stage.applyLive({ t: 'here', people: [{ s: 'peer0001', u: 'peer', at: { v: 1, x: 15, z: 1.9, k: 's', d: 'U' } }] });
  run.frames(4);
  const peer = () => run.stage.aquariumVisitors(TANK).find((one) => one.userId === 'peer')!;
  assert.equal(peer().look!(null), null, '동작을 보내지 않은 동료(옛 앱)는 지금 그림 그대로');
  // g 14: 가로 끝(오른쪽), 세로 가운데.
  run.stage.applyLive({ t: 'motion', s: 'peer0001', frame: { v: 1, k: 'm', p, a: 0, g: 14 } });
  for (let i = 0; i < 60 && !peer().look!(null); i++) { await new Promise((done) => setTimeout(done, 10)); run.frames(1); }
  assert.equal(pupilAt(peer().look!(null)!.pixels), 12, '사무실에서 오른쪽을 보면 마주 보는 어항에서는 왼쪽');
  run.stage.applyLive({ t: 'motion', s: 'peer0001', frame: { v: 1, k: 'm', a: 1, g: 12 } });
  run.frames(2);
  const seen = peer().look!(null)!;
  assert.equal(seen.pixels.data[0], 81);
  assert.equal(seen.stir, undefined, '동료는 늘 남아 있으므로 다시 나타날 까닭을 묻지 않는다');
});

test('다른 공간에 있어 사무실 화면에 없는 동료도 어항을 보는 동안에는 재생한다', async () => {
  const store = new OfficeAnimationStore(null), art = officeDefaultArt(), frame = 'U0' as const;
  wave(store);
  const texture = { image: { data: new Uint8ClampedArray(art.U.data.length) }, needsUpdate: false };
  const person = { frame, mesh: { visible: false }, textures: new Proxy({}, { get: () => texture }) } as unknown as OfficePerson;
  const peer = new BaePeerMotion(() => {});
  peer.receive({ v: 1, k: 'm', p: await packOfficeMotion(decodeOfficeEyes(null), store.getState().slots), a: 1, g: 12 });
  store.dispose();
  for (let i = 0; i < 60 && !peer.through('D0', -1); i++) { await new Promise((done) => setTimeout(done, 10)); peer.step(person, art, true, true); }
  assert.equal(peer.through('D0', -1)!.pixels.data[0], 91);
  peer.step(person, art, true);
  assert.equal(peer.through('D0', -1), null, '어항을 닫으면 화면에 없는 사람은 예전처럼 쉰다');
  peer.stop();
});

test('시선의 좌우: 마주 보는 어항에서는 뒤집히고, 반대로 돌린 어항에서는 그대로다', () => {
  const at = (rot: OfficeTurn) => ({ id: 'a', rot, x: 0, z: 0 });
  assert.equal(officeGlassGaze(at(0), 0), -1);
  assert.equal(officeGlassGaze(at(2), 0), 1);
  assert.equal(officeGlassGaze(at(2), 2), -1);
  assert.equal(officeGlassGaze(at(1), 3), 1);
});

test('내 눈은 어항에 비친 내 얼굴에서 마우스를 따라간다', async (t) => {
  const run = await runOfficeStage({ myId: 'self', terracePreview: true, onOpenAquarium() {} }, furnished);
  t.after(() => run.stage.dispose());
  wear(run, { gaze: eyes() });
  run.dev.place(15, 1.9, 'U');
  run.stage.setOpen('habitat');
  run.frames(2);
  const mine = () => run.stage.aquariumVisitors(TANK).find((one) => one.userId === 'self')!;
  run.glass.fire('pointermove', { clientX: 500, clientY: 300, pointerType: 'mouse' });
  run.frames(2);
  const right = mine().look!({ x: 200, y: 300 })!, left = mine().look!({ x: 900, y: 300 })!;
  assert.equal(pupilAt(right.pixels), 14, '마우스가 얼굴의 오른쪽이면 화면 오른쪽을 본다');
  assert.equal(pupilAt(left.pixels), 12);
  assert.equal(left.stir, right.stir, '마우스는 가만히 있고 화면만 물고기를 따라가면 다시 나타날 까닭이 아니다');
  const aim = (clientX: number) => {
    run.glass.fire('pointermove', { clientX, clientY: 300, pointerType: 'mouse' });
    return mine().look!({ x: 200, y: 300 })!.stir;
  };
  assert.equal(aim(510), right.stir, '눈이 실제로 옮겨 가지 않으면 그대로다');
  assert.notEqual(aim(0), right.stir);
});

test('같은 그림을 두 시선으로 번갈아 그려도 그때마다 새로 만들지 않는다(사무실과 어항)', () => {
  const config = eyes(), art = officeDefaultArt().D;
  const office = eyesPixels(art, 'D', 1, 0, config), glass = eyesPixels(art, 'D', -1, 0, config);
  assert.notEqual(office, glass);
  for (let i = 0; i < 3; i++) {
    assert.equal(eyesPixels(art, 'D', 1, 0, config), office);
    assert.equal(eyesPixels(art, 'D', -1, 0, config), glass);
  }
  art.data.set([1, 2, 3, 255], 0);
  assert.notEqual(eyesPixels(art, 'D', 1, 0, config), office, '제자리에서 고친 그림은 새로 그린다');
});

test('내 모습: 동작이 도는 동안에는 남고 끝나면 5초 뒤 사라진다. 사라진 뒤 움직이면 스며들듯 다시 나타난다', () => {
  let stir = '';
  const pixels = officeDefaultArt().D;
  const me: Visitor = { userId: 'me', art: officeDefaultArt(), frame: 'D0', u: .5, distance: .6, lift: 0, look: () => ({ pixels, stir }) };
  const sample = passingVisitors(() => [me]);
  assert.equal(sample(0)[0].visibility, 1);
  assert.equal(sample(0)[0].pixels, pixels);
  for (let at = 1; at < 12; at++) { stir = '1:' + at; assert.equal(sample(at)[0].visibility, 1, at + '초'); }
  stir = '';
  assert.equal(sample(12).length, 1);
  assert.equal(sample(17.1).length, 0, '숨쉬기만으로는 남지 않는다');
  stir = '1:0';
  const back = [17.12, 17.22, 17.5].map((at) => sample(at)[0]?.visibility ?? 0);
  assert.ok(back[0] < .2 && back[1] > back[0] && back[1] < .6 && back[2] === 1, back.join());
  me.u = .3; stir = '';
  assert.equal(sample(30)[0].visibility, 1, '걸으면 예전처럼 바로 보인다');
});

test('동료의 옅기는 동작으로 바뀌지 않는다', () => {
  let stir = 0;
  const peer: Visitor = { userId: 'peer', stayVisible: true, art: officeDefaultArt(), frame: 'D0', u: .5, distance: .6, lift: 0,
    look: () => ({ pixels: officeDefaultArt().D, stir: String(stir++) }) };
  const sample = passingVisitors(() => [peer]);
  sample(0);
  assert.ok(sample(9)[0].visibility! < .8);
  assert.ok(sample(10)[0].visibility! < .8);
});

test('얼굴 자리는 그려지는 얼굴의 자리다: 멀수록 작아지며 내려오고, 뛰면 올라간다', () => {
  const at = (distance: number, lift = 0) => visitorFace({ u: .4, distance, lift });
  assert.equal(at(1).u, .4);
  assert.ok(at(.5).v < .41 && at(.5).v > .3);
  assert.ok(at(.5, .5).v < at(.5).v);
  const place = read('src/features/habitat/aquarium/stage.ts');
  assert.match(place, /visibleVisitors\(frame\.now, ?\(u, ?v\) ?=>/);
});

test('어항 화면의 Ctrl+1~4: 도구를 고르는 숫자키보다 먼저 보고, 창이 열려 있거나 꾸미는 중이면 받지 않는다', () => {
  const habitat = read('src/features/habitat/Habitat.tsx');
  const keys = habitat.slice(habitat.indexOf('const key = (ev: KeyboardEvent)'), habitat.indexOf("window.addEventListener('keydown', key, true)"));
  const at = keys.indexOf('(Digit|Numpad)[1-4]');
  assert.ok(at > 0 && at < keys.indexOf("ev.code==='KeyH'"));
  // 누르고 있거나 창이 열려 있어도 앱의 화면 이동 단축키로 새지 않는다: 막는 것이 돌아가는 것보다 먼저다.
  assert.match(keys.slice(at), /^[^\n]*\n\s*ev\.preventDefault\(\);\n\s*ev\.stopPropagation\(\);\n\s*if \(ev\.repeat \|\| panel \|\| !session \|\| isLandscaping\(session\.view\.tool\)\) return;/);
  assert.match(keys, /const why = onMotion\(Number\(ev\.code\.slice\(-1\)\)\);\n\s*if \(why\) session\.tell\(why\);/);
  assert.match(habitat, /<kbd>Ctrl<\/kbd> <kbd>1<\/kbd>~<kbd>4<\/kbd><\/dt><dd>/);
});
