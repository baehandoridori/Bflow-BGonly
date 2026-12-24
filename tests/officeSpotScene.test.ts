// 사무실 v1.162.0 조각 ②: 책상에 걸린 것이 장면에 서는 자리(render/officeSpotMesh.ts)와, 무대의 '책상 하나의 창' 묶음 — 누르기 · F · 앉기 · 비켜 주기.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, DataTexture, Vector3 } from 'three';
import type { Mesh, MeshBasicMaterial } from 'three';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp } from '../src/shared/officeLayout.ts';
import type { OfficeLiveMove } from '../src/shared/officeLive.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { OfficeDeskStore } from '../src/features/office/domain/officeDeskStore.ts';
import { OFFICE_DOODLE_DARK, OFFICE_DOODLE_PAPER, officeDoodleBlank } from '../src/features/office/domain/officeDoodle.ts';
import { OFFICE_SCREEN_FACE_Z, officeDoodleScreen, officeScreenSpots } from '../src/features/office/domain/officeFurniture.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { fillOfficeRect } from '../src/features/office/domain/officePixels.ts';
import { OFFICE_SCREEN_DARK, OFFICE_STICKY_SIDE } from '../src/features/office/domain/officeSpot.ts';
import type { OfficeDeskSpot } from '../src/features/office/domain/officeSpot.ts';
import { officeColor } from '../src/features/office/render/officeColor.ts';
import { OFFICE_FINE_LAYER, officeInkTexture } from '../src/features/office/render/officeDeskFine.ts';
import { OfficeScene } from '../src/features/office/render/OfficeScene.ts';
import type { OfficeDeskTop } from '../src/features/office/render/OfficeScene.ts';
import { officeNextPaper } from '../src/features/office/render/officeSpotMesh.ts';

const drawing = (hex = '#ff0000') => { const px = officeDoodleBlank(); fillOfficeRect(px, hex, 0, 0, 10, 10); return px; };
const PAPERS = ['yellow', 'pink', 'green', 'blue', 'purple', 'yellow'].map((color) => ({ color }));

// ─── 장면 ───

const DESK: OfficeProp = { id: 'a', kind: 'desk', x: 4, z: 4, rot: 0 };   // 책상의 가운데는 (5, 4.5)
function desk(prop: OfficeProp = DESK) {
  const scene = new OfficeScene(() => new DataTexture(new Uint8Array(4), 1, 1));
  scene.setRoom(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT);
  scene.setProps([prop]);
  const all = () => { const found: Mesh[] = []; scene.world.traverse((object) => { if ((object as Mesh).isMesh) found.push(object as Mesh); }); return found; };
  const bare = new Set(all());
  const lay = (top: Partial<OfficeDeskTop>) => scene.setDeskTops([{ id: 'a', y: 0.77, items: [], ...top }]);
  /** 그 책상에 걸린 것들: 또렷한 그림인지 · 책상의 템플릿 좌표(가운데가 원점)의 네모. */
  const hung = () => {
    scene.world.updateMatrixWorld(true);
    return all().filter((mesh) => !bare.has(mesh)).map((mesh) => {
      const box = new Box3().setFromObject(mesh), at = box.getCenter(new Vector3()), size = box.getSize(new Vector3());
      const r = (value: number) => Math.round(value * 1000) / 1000 + 0;
      return { mesh, fine: mesh.layers.isEnabled(OFFICE_FINE_LAYER), x: r(at.x - 5), y: r(at.y), z: r(at.z - 4.5), w: r(size.x), h: r(size.y), d: r(size.z), front: r(box.max.z - 4.5) };
    });
  };
  return { scene, lay, hung };
}

for (const screens of [1, 2, 3]) {
  test(`모니터 ${screens}대: 낙서는 그 화면 안쪽에 16:9 로, 쪽지는 그 화면의 위 테두리에, 팻말은 화면을 모두 끄고 선다`, () => {
    const { lay, hung, scene } = desk(), face = officeScreenSpots(screens)[officeDoodleScreen(screens)!];
    lay({ screens, doodle: { key: 'u2:1', pixels: drawing() }, papers: PAPERS });
    const [white, picture, ...papers] = hung();
    // 낙서가 걸린 화면은 테두리 안쪽이 모두 흰 화면이다(v1.163.0 — 낙서의 빈 점과 같은 색). 낙서는 그 안에 16:9 로 가득 선다
    assert.ok(!white.fine && white.x === face.x && white.front > OFFICE_SCREEN_FACE_Z && white.front < picture.front);
    assert.deepEqual([white.w, white.h], [face.w - 0.04, face.h - 0.04].map((one) => Math.round(one * 1000) / 1000));
    assert.equal(((white.mesh.material as unknown as MeshBasicMaterial[])[4]).color.getHexString(), OFFICE_DOODLE_PAPER.slice(1));
    assert.deepEqual([picture.fine, picture.x, picture.y, picture.z], [true, face.x, face.y + face.h / 2, -0.271]);
    assert.deepEqual([picture.w, picture.h], screens === 3 ? [0.56, 0.315] : [0.82, 0.461]);
    assert.ok(picture.w <= white.w && picture.h <= white.h, '화면의 테두리가 남는다');
    assert.equal(scene.fineShown(), true);
    assert.equal(papers.length, 6);
    for (const [n, paper] of papers.entries()) {
      assert.deepEqual([paper.w, paper.h, paper.d], [0.13, 0.13, 0.012]);
      assert.ok(Math.abs(paper.x - (face.x + (n - 2.5) * 0.14)) < 1e-6, `${n}번째의 자리`);
      assert.ok(paper.y - paper.h / 2 < face.y + face.h && paper.y + paper.h / 2 > face.y + face.h, '위 테두리에 걸쳐 있다');
      assert.ok(paper.front > picture.front && paper.z - paper.d / 2 >= OFFICE_SCREEN_FACE_Z, '화면 앞에 붙어 있다');
    }
    // 자리가 있는 쪽지(v1.163.0): 낙서 자리(16:9) 안의 그 비율 자리에, 낙서 폭 × OFFICE_STICKY_SIDE × 크기로. 자리가 없는 것은 위 테두리에 그대로 차례대로
    const board = { w: picture.w, h: picture.h, left: face.x - picture.w / 2, top: picture.y + picture.h / 2 };
    lay({ screens, doodle: { key: 'u2:1', pixels: drawing() }, papers: [{ color: 'pink', x: 0.25, y: 0.5 }, { color: 'blue' }, { color: 'green', x: 0.75, y: 0.35, size: 2 }, { color: 'yellow', x: 0, y: 1, size: 0.6 }] });
    const [, , ...stuck] = hung(), [one, lined, big, corner] = stuck;
    const side = (size: number) => picture.w * OFFICE_STICKY_SIDE * size, near = (a: number, b: number) => Math.abs(a - b) < 0.002;
    assert.ok(near(one.w, side(1)) && near(big.w, side(2)) && near(corner.w, side(0.6)) && lined.w === 0.13, `${one.w} ${big.w} ${corner.w}`);
    assert.ok(near(one.x, board.left + 0.25 * board.w) && near(one.y, board.top - 0.5 * board.h), `${one.x}, ${one.y}`);
    assert.ok(near(big.x, board.left + 0.75 * board.w) && near(big.y, board.top - 0.35 * board.h), `${big.x}, ${big.y}`);
    assert.ok(near(lined.x, face.x) && lined.y - lined.h / 2 < face.y + face.h, '자리가 없는 한 장은 가운데 위 테두리에');
    // 그림(낙서 자리) 밖으로는 나가지 않는다 — 책상 창 · 내 자리 화면과 같은 규칙이라 왼쪽 아래 끝에 닿는다 · 뒤에 붙인 것이 앞이다
    assert.ok(near(corner.x - corner.w / 2, board.left) && near(corner.y - corner.h / 2, board.top - board.h), `${corner.x}, ${corner.y}`);
    assert.ok(corner.x - corner.w / 2 >= face.x - face.w / 2 && corner.y - corner.h / 2 >= face.y, '화면 밖으로도 나가지 않는다');
    assert.ok(one.front > picture.front && big.front > one.front && corner.front > big.front && corner.front < OFFICE_SCREEN_FACE_Z + 0.013, '휴가 팻말(작은 것)보다는 뒤');
    // 낙서 위에 겹치는 것이라 낙서와 같은 또렷한 층이다(도트 세계의 상자면 낙서가 그 위로 비친다). 자리가 없는 것은 예전 그대로 상자
    assert.deepEqual([one.fine, big.fine, corner.fine, lined.fine, lined.d], [true, true, true, false, 0.012]);
    // 휴가: 화면마다 판 하나 + 팻말 하나. 낙서가 있으면 낙서는 그대로이고 팻말이 그 앞에 작게 선다
    lay({ screens, sign: '휴가' });
    const off = hung(), plates = off.filter((one) => !one.fine), [card] = off.filter((one) => one.fine);
    assert.deepEqual(plates.map(({ x }) => x), officeScreenSpots(screens).map(({ x }) => x));
    assert.deepEqual([card.x, card.y, card.w], [face.x, face.y + face.h / 2, screens === 3 ? 0.44 : 0.5]);
    for (const plate of plates) assert.ok(plate.front > OFFICE_SCREEN_FACE_Z && plate.front < card.front);
    lay({ screens, sign: '휴가', doodle: { key: 'u2:1', pixels: drawing() } });
    const [shown, small] = hung().filter((one) => one.fine);
    assert.deepEqual([shown.w, small.w, small.front > shown.front, small.x < shown.x && small.y < shown.y], [picture.w, 0.34, true, true]);
  });
}

test('화면의 종이(F1 · F3): 쪽지만 있어도 그 화면은 흰 종이 · 옛 앱이 그린 낙서는 어두운 종이 · 둘 다 없으면 예전 그대로 · 휴가면 꺼진 그대로', () => {
  const color = (mesh: Mesh) => ((mesh.material as unknown as MeshBasicMaterial[])[4]).color.getHexString();
  for (const screens of [1, 2, 3]) {
    const { lay, hung } = desk(), face = officeScreenSpots(screens)[officeDoodleScreen(screens)!], r = (value: number) => Math.round(value * 1000) / 1000;
    lay({ screens, papers: [{ color: 'pink' }, { color: 'blue', x: 0.5, y: 0.5 }] });
    const [paper, ...stuck] = hung();
    assert.deepEqual([paper.fine, paper.x, paper.w, paper.h, color(paper.mesh), stuck.length], [false, face.x, r(face.w - 0.04), r(face.h - 0.04), OFFICE_DOODLE_PAPER.slice(1), 2], `모니터 ${screens}대`);
    // 옛 앱이 그린 것(dark): 화면도 낙서의 빈 점도 그 사람이 본 어두운 화면이다
    lay({ screens, doodle: { key: 'u2:1', pixels: drawing(), dark: true } });
    const [dark, picture] = hung(), data = (picture.mesh.material as unknown as { uniforms: { map: { value: DataTexture } } }).uniforms.map.value.image.data as Uint8Array;
    assert.deepEqual([color(dark.mesh), [...data.slice(0, 4)], [...data.slice(143 * 256 * 4, 143 * 256 * 4 + 4)]], [officeColor(OFFICE_DOODLE_DARK).getHexString(), [0x14, 0x18, 0x24, 255], [255, 0, 0, 255]]);
    assert.equal(OFFICE_DOODLE_DARK, OFFICE_SCREEN_DARK);
    lay({ screens });
    assert.equal(hung().length, 0, '둘 다 없으면 아무것도 짓지 않는다(예전 그대로의 화면)');
    lay({ screens, sign: '휴가', papers: [{ color: 'pink' }] });
    const plates = hung().filter((one) => !one.fine && one.d < 0.005);
    assert.deepEqual(plates.map(({ mesh }) => color(mesh)), plates.map(() => officeColor(OFFICE_SCREEN_DARK).getHexString()), '휴가면 쪽지가 있어도 꺼진 화면');
    assert.equal(plates.length, screens);
  }
});

test('모니터가 없는 책상: 낙서는 그리지 않고, 쪽지는 윗면 뒤에 눕고, 팻말은 윗면 뒤에 선다', () => {
  const { lay, hung, scene } = desk();
  lay({ screens: 0, doodle: { key: 'u2:1', pixels: drawing() }, papers: [{ color: 'pink' }, { color: 'blue' }, { color: 'green', x: 0.5, y: 0.5, size: 2 }] });
  assert.deepEqual(hung().map(({ fine, y, z, h, w }) => [fine, y, z, h, w]), [0, 1, 2].map(() => [false, 0.78, -0.36, 0.012, 0.13]), '모니터가 없으면 자리가 있는 쪽지도 눕는다');
  assert.equal(scene.fineShown(), false);
  lay({ screens: 0, sign: '오전 반차' });
  const [board, card] = hung();
  assert.deepEqual([board.fine, card.fine, card.w, card.h, card.front > board.front, card.y - card.h / 2], [false, true, 0.5, 0.28, true, 0.77]);
});

test('고양이가 물어 온 쪽지를 붙이는 자리(officeNextPaper): 그 쪽지가 서버에서 오면 진짜가 서는 바로 그 자리다', () => {
  const had = [[], [{ color: 'pink' }], [{ color: 'pink' }, { color: 'blue', x: 0.5, y: 0.5 }], [{ color: 'pink' }, { color: 'blue', x: 0.5, y: 0.5 }, { color: 'green' }, { color: 'yellow' }]];
  for (const screens of [0, 1, 2, 3]) for (const papers of had) {
    const { lay, hung } = desk(), next = officeNextPaper(screens, papers);
    lay({ screens, papers: [...papers, { color: 'purple' }] });
    const real = hung().filter((one) => !one.fine && one.w === 0.13).at(-1);
    assert.ok(real, `모니터 ${screens}대`);
    const low = real.y - real.h / 2;
    assert.ok(Math.abs(real.x - next.x) < 0.002 && Math.abs(low - next.y) < 0.002 && Math.abs(real.z - next.z) < 0.02, `모니터 ${screens}대 · ${papers.length}장: ${real.x}, ${low}, ${real.z} 인데 ${next.x}, ${next.y}, ${next.z}`);
  }
});

test('책상을 돌리면 걸린 것도 함께 돈다', () => {
  for (const rot of [0, 1, 2, 3] as const) {
    const turned = desk({ ...DESK, rot }), cx = 4 + (rot % 2 ? 0.5 : 1), cz = 4 + (rot % 2 ? 1 : 0.5);
    turned.lay({ screens: 1, doodle: { key: 'u2:1', pixels: drawing() } });
    const [, { mesh }] = turned.hung(), at = mesh.getWorldPosition(new Vector3()), face = new Vector3(0, 0, 1).applyQuaternion(mesh.getWorldQuaternion(mesh.quaternion.clone()));
    const front = [[0, 1], [1, 0], [0, -1], [-1, 0]][rot];
    assert.deepEqual([Math.round(face.x) + 0, Math.round(face.z) + 0], front, `${rot}번 돌린 책상의 앞`);
    assert.ok(Math.abs(at.x - (cx - front[0] * 0.271)) < 1e-6 && Math.abs(at.z - (cz - front[1] * 0.271)) < 1e-6, `${at.x}, ${at.z}`);
  }
});

test('열쇠가 같으면 다시 짓지 않고, 다르면 그 책상만 새로 짓고 앞의 그림은 치운다. 빈 점은 흰 화면의 색이고 받은 그림은 그대로다', () => {
  const { lay, hung, scene } = desk(), pixels = drawing(), before = pixels.data.slice(), bare = scene.furniturePaints();
  lay({ screens: 1, doodle: { key: 'u2:1', pixels }, papers: [{ color: 'pink' }] });
  const [, first] = hung(), texture = (first.mesh.material as unknown as { uniforms: { map: { value: DataTexture } } }).uniforms.map.value;
  let gone = 0;
  texture.addEventListener('dispose', () => { gone += 1; });
  const data = texture.image.data as Uint8Array;
  assert.deepEqual([texture.image.width, texture.image.height, [...data.slice(0, 4)]], [256, 144, [255, 255, 255, 255]]);
  assert.deepEqual([...data.slice(143 * 256 * 4, 143 * 256 * 4 + 4)], [255, 0, 0, 255], '맨 윗줄은 아래에서 백마흔네 번째 줄이다');
  assert.deepEqual(pixels.data, before);
  lay({ screens: 1, doodle: { key: 'u2:1', pixels: drawing() }, papers: [{ color: 'pink' }] });
  assert.equal(hung()[1].mesh, first.mesh);
  lay({ screens: 1, doodle: { key: 'u2:2', pixels: drawing('#00ff00') }, papers: [{ color: 'pink' }] });
  assert.deepEqual([hung()[1].mesh === first.mesh, gone], [false, 1]);
  lay({ screens: 1 });
  assert.deepEqual([hung().length, scene.furniturePaints(), scene.fineShown()], [0, bare, false], '모두 떼면 남는 것이 없다');
});

test('낙서의 줄여 둔 그림(밉맵): 그린 점이 하나라도 있으면 그 색으로 남는다 — 1점 선이 멀리서도 종이색에 묻히지 않는다', () => {
  const px = officeDoodleBlank();
  for (let x = 0; x < px.w; x++) px.data.set([200, 40, 40, 255], (70 * px.w + x) * 4);   // 가로 1점 선 하나
  const texture = officeInkTexture(px, OFFICE_DOODLE_PAPER), levels = texture.mipmaps as unknown as { data: Uint8Array; width: number; height: number }[];
  assert.deepEqual(levels.map(({ width, height }) => `${width}x${height}`).slice(0, 5), ['256x144', '128x72', '64x36', '32x18', '16x9']);
  assert.deepEqual([texture.generateMipmaps, levels.at(-1)!.width, levels.at(-1)!.height], [false, 1, 1]);
  for (const { data, width, height } of levels.slice(0, 5)) {
    const rows = Array.from({ length: height }, (_, y) => [...data.slice(y * width * 4, y * width * 4 + 4)].join());
    assert.equal(rows.filter((one) => one === '200,40,40,255').length, 1, `${width}: 선은 한 줄로 남는다`);
    assert.equal(rows.filter((one) => one === '255,255,255,255').length, height - 1, `${width}: 나머지는 흰 종이`);
  }
});

// ─── 무대 ───

/** p-14 의자는 p-8 책상(2~4, 5~6), p-15 의자는 p-9 책상(4~6, 5~6)의 자리다. */
const OFFICE: OfficeLayout = { ...DEFAULT_OFFICE_LAYOUT, props: DEFAULT_OFFICE_LAYOUT.props.map((prop) => ({ 'p-14': { ...prop, seat: { owner: 'u1' } }, 'p-15': { ...prop, seat: { owner: 'u2' } } })[prop.id] ?? prop) };
const MEMBERS = [{ id: 'u1', name: '나', desk: null, avatar: null }, { id: 'u2', name: '장삐쭈', desk: null, avatar: null }];
const inside = (run: OfficeStageRun) => run.stage as unknown as {
  spotAimed(point: { x: number; z: number }): string | null; openSpot(person: string): boolean; seatId: string | null; walker: { x: number; z: number };
};
const ON_MINE = { x: 3, z: 5.5 }, ON_THEIRS = { x: 5, z: 5.5 };
const spots = (...given: Array<[string, Partial<OfficeDeskSpot>]>) => new Map(given.map(([who, spot]) => [who, { doodle: null, papers: [], ...spot }]));
async function office(layout = OFFICE, members = MEMBERS) {
  const opened: string[] = [], moves: OfficeLiveMove[] = [];
  const deco = new OfficeDecoStore({ initial: { layout, mySeat: 'p-14' }, canEdit: true }), desk = new OfficeDeskStore({ initial: { items: [] } });
  const run = await runOfficeStage({ deco, desk, myId: 'u1', members, onMove: (move) => { moves.push(move); }, onOpenMyDesk: () => { opened.push('내 책상'); run.stage.setOpen('mydesk'); }, onOpenSpot: (person) => { opened.push(person); run.stage.setOpen('spot'); } }, layout);
  return { run, deco, opened, moves, at: inside(run) };
}
const sit = (p: string, x: number, z: number): OfficeLiveMove => ({ v: 1, x, z, k: 'c', d: 'U', p });

test('누르기: 남의 책상은 늘, 내 책상은 걸린 것이 있을 때만 창을 연다. 이 서버에 그 기능이 없으면 아무 책상도 아니다', async () => {
  const { run, deco, opened, at } = await office();
  assert.deepEqual([at.spotAimed(ON_THEIRS), at.spotAimed(ON_MINE)], [null, null], '받은 것이 없다');
  run.stage.setSpots(spots());
  assert.deepEqual([at.spotAimed(ON_THEIRS), at.spotAimed(ON_MINE), at.spotAimed({ x: 9, z: 8 })], ['u2', null, null]);
  run.stage.setSpots(spots(['u1', { papers: [{ color: 'pink' }] }]));
  assert.equal(at.spotAimed(ON_MINE), 'u1');
  assert.equal(at.openSpot('u2'), true);
  assert.equal(at.openSpot('u1'), false, '하나가 열려 있으면 더 열지 않는다');
  assert.deepEqual(opened, ['u2']);
  run.stage.setOpen(null);
  deco.setOn(true);
  assert.deepEqual([at.openSpot('u2'), at.spotAimed(ON_THEIRS)], [false, null], '꾸미는 중');
});

test('모니터를 누르면 그 책상이다: 시선이 떨어지는 바닥이 뒤의 남의 책상이든 빈 책상이든, 서서든 자기 자리에 앉아서든', async () => {
  // 내 책상은 p-8(2~4, 5~6), 바로 뒤의 p-6(2~4, 4~5)은 세 번째 사람의 것이거나 주인이 없다. 장삐쭈의 책상은 p-9(4~6, 5~6)
  const third = { ...OFFICE, props: OFFICE.props.map((prop) => (prop.id === 'p-12' ? { ...prop, seat: { owner: 'u3' } } : prop)) };
  for (const [layout, members] of [[third, [...MEMBERS, { id: 'u3', name: '허혜원', desk: null, avatar: null }]], [OFFICE, MEMBERS]] as const) {
    const { run, opened, at } = await office(layout, [...members]), [face] = officeScreenSpots(1), front = 5.5 + OFFICE_SCREEN_FACE_Z;
    run.dev.place(3, 9, 'U'); run.frames(60);
    const press = (x: number, y: number) => {
      const to = run.dev.toClient(x, front, y)!;
      run.move({ ...to }); const hand = run.canvas.style.cursor;
      run.press({ ...to, button: 0, buttons: 1 }); run.release({ ...to, button: 0 }); run.stage.setOpen(null); run.frames(3);
      assert.equal(run.dev.stats().me.moving, false, '걸어가지 않는다');
      return [hand, opened.splice(0)];
    };
    run.stage.setSpots(spots(['u1', { papers: [{ color: 'pink' }] }], ['u2', { papers: [{ color: 'pink' }] }]));
    for (const y of [face.y + 0.08, face.y + face.h / 2, face.y + face.h + 0.05]) assert.deepEqual([press(3, y), press(5, y)], [['pointer', ['u1']], ['pointer', ['u2']]], `높이 ${y}`);
    run.stage.setSpots(spots());
    assert.deepEqual(press(3.2, face.y + face.h / 2), ['pointer', ['내 책상']], '온 것이 없으면 내 책상 패널');
    run.stage.setSpots(spots(['u1', { papers: [{ color: 'pink' }] }]));
    assert.equal(run.stage.sitAt('u1'), true); run.frames(60);
    assert.deepEqual([press(2.65, face.y + face.h / 2), at.seatId], [['pointer', ['u1']], 'p-14'], '앉은 채로');
  }
});

test('F: 남의 책상 곁에 서면 그 사람의 책상을 보고, 아무것도 주지 않은 무대는 예전 그대로다', async () => {
  const { run, opened, at } = await office();
  Object.assign(at.walker, { x: 5.5, z: 4.5 });   // 그 책상의 바로 뒤
  run.frames(2);
  const before = run.dev.stats().prompt;
  run.stage.setSpots(spots());
  run.frames(2);
  assert.deepEqual([before, run.dev.stats().prompt], ['', 'F 장삐쭈 님 책상 보기']);
  run.key('keydown', { code: 'KeyF', key: 'f' });
  assert.deepEqual(opened, ['u2']);
});

test('남의 자리에 앉아 그린다: 비었으면 앉고, 주인이 와서 앉으면 일어나고, 주인이 앉아 있으면 앉지 않는다', async () => {
  const { run, at, moves } = await office();
  run.stage.setSpots(spots());
  assert.deepEqual([run.stage.sitAt('아무도'), at.seatId], [false, null]);
  run.stage.setOpen('spot');   // 창이 열린 채로 앉는다
  assert.deepEqual([run.stage.sitAt('u2'), at.seatId, run.stage.sitAt('u2')], [true, 'p-15', true]);
  run.stage.setOpen(null);
  // 주인이 들어와 서 있는 동안에는 그대로, 자기 자리에 앉으면 비켜 준다
  run.stage.applyLive({ t: 'here', people: [{ s: 'a0000000', u: 'u2', at: { v: 1, x: 9, z: 8, k: 's', d: 'D' } }] });
  run.frames(5);
  assert.equal(at.seatId, 'p-15');
  moves.length = 0;
  run.stage.applyLive({ t: 'move', s: 'a0000000', move: sit('p-15', 5, 6.5) });
  run.frames(5);
  assert.equal(at.seatId, null);
  assert.deepEqual(moves.map(({ k, p }) => [k, p]), [['s', undefined]], '일어났다고 한 번 알린다: 안 그러면 남들 화면에는 주인과 겹쳐 앉아 있다');
  assert.equal(run.stage.sitAt('u2'), false);
  run.stage.applyLive({ t: 'move', s: 'a0000000', move: sit('p-14', 3, 6.5) });
  run.frames(5);
  assert.equal(run.stage.sitAt('u1'), true, '내 자리에는 남이 앉아 있어도 앉는다');
  run.frames(600);
  assert.equal(at.seatId, 'p-14', '내 자리에서는 남의 일로 일어나지 않는다');
});

test('F(F4): 내 의자에 남이 앉아 있으면 내 자리 곁의 F 는 인사가 아니라 내 자리 화면이다 — 앉지 않고 연다', async () => {
  const { run, at } = await office();
  let desks = 0;
  run.stage.setSpots(spots());
  (run.stage as unknown as { options: { onOpenDesk?: () => void } }).options.onOpenDesk = () => { desks += 1; run.stage.setOpen('desk'); };
  run.stage.applyLive({ t: 'here', people: [{ s: 'a0000000', u: 'u2', at: sit('p-14', 3, 6.5) }] });
  Object.assign(at.walker, { x: 3, z: 7.3 });
  run.frames(5);
  assert.equal(run.dev.stats().prompt, 'F 내 자리 화면 열기 · 책상을 누르면 책상 꾸미기', '인사가 아니고 · 일어날 것도 없다');
  run.key('keydown', { code: 'KeyF', key: 'f' });
  assert.deepEqual([desks, at.seatId], [1, null], '서서 연다');
  run.stage.setOpen(null);
  // 그 사람이 일어나면 예전처럼 앉기다
  run.stage.applyLive({ t: 'move', s: 'a0000000', move: { v: 1, x: 9, z: 8, k: 's', d: 'D' } });
  run.frames(5);
  assert.equal(run.dev.stats().prompt, 'F 내 자리에 앉기');
});

test('남의 의자에 앉아 그리다 창을 닫으면(F4) 일어나 서 있던 곳으로 돌아간다 · 그사이 스스로 일어났으면 그대로 · 내 의자는 그대로', async () => {
  const { run, at, moves } = await office();
  run.stage.setSpots(spots());
  Object.assign(at.walker, { x: 5.5, z: 7.2 });
  run.frames(3);
  run.stage.setOpen('spot');
  assert.deepEqual([run.stage.sitAt('u2'), at.seatId], [true, 'p-15']);
  run.frames(3);
  moves.length = 0;
  run.stage.setOpen(null);
  run.stage.leaveSpot();
  run.frames(3);
  assert.deepEqual([at.seatId, at.walker.x, at.walker.z], [null, 5.5, 7.2], '앉기 전에 서 있던 곳');
  assert.deepEqual(moves.map(({ k, p }) => [k, p]), [['s', undefined]], '일어났다고 알린다');
  run.stage.leaveSpot();
  assert.deepEqual([at.seatId, at.walker.x], [null, 5.5], '두 번 불러도 같다');
  // 내 의자(sitAt 내 것)는 창을 닫아도 앉은 그대로다
  assert.equal(run.stage.sitAt('u1'), true);
  run.stage.leaveSpot();
  assert.equal(at.seatId, 'p-14');
});
