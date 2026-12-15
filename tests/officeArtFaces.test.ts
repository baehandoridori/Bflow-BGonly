/**
 * 사무실 v1.164.0: 세운 그림의 옆면 · 뒷면.
 *  - 그림 한 장의 저장 모양(`{ id, data, side?, back? }` — 세워 두기만, data 와 같은 길이): 이 PC 의 그림 파일 · 서버로 보내는 저장 · 서버의 답.
 *  - 그리는 화면: 앞 · 옆 · 뒤 단추, 빈 면의 표시와 안내, 앞면 가져오기, 되돌리기.
 *  - 무대: 보는 방향과 놓인 방향으로 보일 면을 고르기(옆을 왼쪽에서 보면 뒤집는다 · 없는 면은 앞면).
 *  - 같이 보기: 주인이 그린 옆면이 다른 PC · 손님에게 가고, 그 칸을 모르는 서버(지금의 서버)와도 아무것도 되풀이하지 않는다.
 * 옛 버전이 이 파일을 읽는지는 tests/officeReleasedRead.test.ts 가 본다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import * as React from 'react';
import * as three from 'three';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  OFFICE_AVATAR_H, OFFICE_AVATAR_W, OFFICE_SAVED_ART, officeArtFaces, officeBase64ToBytes, officeBytesToBase64, officeSavedArtProblem, parseOfficeSavedArt,
} from '../src/shared/officeArt.ts';
import type { OfficeSavedArtPiece } from '../src/shared/officeArt.ts';
import { officeMark, readOfficeSync } from '../src/shared/officeTogether.ts';
import type { OfficeSceneSave } from '../src/shared/officeTogether.ts';
import { officeArtFaceFor } from '../src/features/office/domain/officeArtFace.ts';
import {
  OFFICE_ART_FACE_LAYERS, OfficeArtStore, emptyOfficeArtLibrary, officeArtFacesShown, officeArtLibraryFromSaved, officeArtLibraryToSaved, officeArtPieceBlank,
} from '../src/features/office/domain/officeArtStore.ts';
import type { OfficeArtChange, OfficeArtLibrary } from '../src/features/office/domain/officeArtStore.ts';
import { OfficePixelEditor } from '../src/features/office/domain/officePixelEditor.ts';
import { officeArtMark } from '../src/features/office/domain/officeSceneSync.ts';
import { OFFICE_ART_MESH, OfficeFurnitureKit } from '../src/features/office/render/officeFurnitureMesh.ts';
import { togetherLayout } from './fixtures/office/together-cases.ts';
import { FakeOfficeServer, Pc, World, decoratedOffice } from './helpers/officeTogetherWorld.ts';
import type { ServerCall } from './helpers/officeTogetherWorld.ts';

const STAND = 32 * 32 * 4, WIDE = 64 * 64 * 4;
const dots = (bytes: number, value: number) => Buffer.alloc(bytes, value).toString('base64');
const file = (arts: unknown[]) => ({ version: 1, avatar: null, arts, colors: [] });

// ─── 저장 모양 ───

test('a standing drawing keeps its side and back in the file — written id · data · side · back, and written again the same', () => {
  const piece = { id: 'art-s11-1', data: dots(STAND, 1), side: dots(STAND, 2), back: dots(STAND, 3) };
  const read = parseOfficeSavedArt(file([piece]));
  assert.ok(read);
  assert.deepEqual(read.arts, [piece]);
  assert.deepEqual(Object.keys(read.arts[0]), ['id', 'data', 'side', 'back']);
  // the file is written, read and written again byte for byte (the rule of the layout store)
  const once = JSON.stringify(read), twice = JSON.stringify(parseOfficeSavedArt(JSON.parse(once)));
  assert.equal(twice, once);
  // only one of them, or none: the field that is not there is not written at all
  const sideOnly = parseOfficeSavedArt(file([{ id: 'art-s11-1', data: dots(STAND, 1), side: dots(STAND, 2) }]))!;
  assert.deepEqual(Object.keys(sideOnly.arts[0]), ['id', 'data', 'side']);
  const none = parseOfficeSavedArt(file([{ id: 'art-s11-1', data: dots(STAND, 1) }]))!;
  assert.deepEqual(Object.keys(none.arts[0]), ['id', 'data']);
  // a wide one (2×2 cells, 64×64 dots)
  const wide = { id: 'art-s22-4', data: dots(WIDE, 1), back: dots(WIDE, 9) };
  assert.deepEqual(parseOfficeSavedArt(file([wide]))!.arts, [wide]);
});

test('a wrong side or back is dropped alone: the drawing, its other face and the file stay', () => {
  const front = dots(STAND, 1), good = dots(STAND, 3);
  const cases: [string, unknown][] = [
    ['a side of another size', dots(STAND - 4, 2)], ['a side of the wide size', dots(WIDE, 2)], ['not base64', '!'.repeat(front.length)],
    ['a number', 7], ['null', null], ['an empty text', ''],
  ];
  for (const [what, side] of cases) {
    const read = parseOfficeSavedArt(file([{ id: 'art-s11-1', data: front, side, back: good }]));
    assert.ok(read, what);
    assert.deepEqual(read.arts, [{ id: 'art-s11-1', data: front, back: good }], what);
  }
  // a floor drawing has no side or back: both are dropped, the drawing stays
  const floor = parseOfficeSavedArt(file([{ id: 'art-f11-2', data: front, side: good, back: good }]));
  assert.deepEqual(floor?.arts, [{ id: 'art-f11-2', data: front }]);
  assert.deepEqual(officeArtFaces({ id: 'art-f11-2', data: front, side: good }), {});
  assert.deepEqual(officeArtFaces(null), {});
  assert.deepEqual(officeArtFaces({ id: 'mug', side: good }), {});
  // the front itself is still checked whole, as before
  assert.equal(parseOfficeSavedArt(file([{ id: 'art-s11-1', data: dots(STAND - 4, 1), side: good }])), null);
});

test('the file with every standing drawing faced on all sides still fits what this version saves', () => {
  const arts = Array.from({ length: 60 }, (_, n) => ({ id: `art-s22-${n + 1}`, data: dots(WIDE, n), side: dots(WIDE, n + 1), back: dots(WIDE, n + 2) }));
  const pose = dots(OFFICE_AVATAR_W * OFFICE_AVATAR_H * 4, 1);
  const full = parseOfficeSavedArt({ ...file(arts), avatar: { D: pose, U: pose, L: pose, R: pose }, deskArts: Array.from({ length: 12 }, (_, n) => ({ id: `drawn-${n + 1}`, data: dots(16 * 16 * 4, n) })) });
  assert.ok(full);
  assert.ok(JSON.stringify(full).length <= OFFICE_SAVED_ART.maxChars, `${JSON.stringify(full).length}`);
  assert.equal(officeSavedArtProblem(full), null);
});

test('the server\'s answer carries side and back when they are there, and nothing else is added', () => {
  const answer = {
    access: { allowed: true, owner: false, live: true, version: 3, savedAt: null, people: ['a'], room: 'f00df00df00df00df00df00df00df00d' },
    scene: { version: 3, format: 1, savedAt: '2026-12-14T02:00:00+00:00', mine: false, layout: togetherLayout(1) },
    arts: { now: { 'art-s11-1': 3, 'art-s11-2': 2 }, changed: [
      { id: 'art-s11-1', data: 'AAAA', side: 'BBBB', back: 'CCCC', extra: 1 },
      { id: 'art-s11-2', data: 'AAAA', side: 7 },
    ] },
    people: { now: {}, desks: {}, avatars: {} }, chat: null,
  };
  const read = readOfficeSync(answer);
  assert.ok(read);
  assert.deepEqual(read.arts.changed, [{ id: 'art-s11-1', data: 'AAAA', side: 'BBBB', back: 'CCCC' }, { id: 'art-s11-2', data: 'AAAA' }]);
});

test('the mark of a drawing with no side or back is the mark it always had — the PCs that synced before send nothing again', () => {
  const data = dots(STAND, 1), side = dots(STAND, 2);
  assert.equal(officeArtMark({ id: 'art-s11-1', data }), officeMark(data));
  assert.notEqual(officeArtMark({ id: 'art-s11-1', data, side }), officeMark(data));
  assert.notEqual(officeArtMark({ id: 'art-s11-1', data, side }), officeArtMark({ id: 'art-s11-1', data, back: side }));
  assert.equal(officeArtMark({ id: 'art-f11-1', data, side }), officeMark(data), 'a floor drawing has no faces');
  assert.equal(officeArtMark({ id: 'art-s11-1', data, side: 'x' }), officeMark(data), 'a wrong face counts as none');
});

// ─── 그림 한 장(이 PC) ───

const painted = (bytes: Uint8ClampedArray) => bytes.some((byte) => byte !== 0);

test('the library: a standing drawing always has a side and a back board — a blank one is not written, a floor drawing has none', () => {
  const saved = file([
    { id: 'art-s11-1', data: dots(STAND, 1), side: dots(STAND, 2) },
    { id: 'art-f11-2', data: dots(STAND, 3), side: dots(STAND, 4) },
  ]);
  const library = officeArtLibraryFromSaved(parseOfficeSavedArt(saved)!);
  const [stand, floor] = library.arts;
  assert.ok(stand.side && stand.back);
  assert.deepEqual([stand.side.w, stand.side.h, painted(stand.side.data), painted(stand.back.data)], [32, 32, true, false]);
  assert.equal(stand.side.data[0], 2);
  assert.deepEqual(['side' in floor, 'back' in floor], [false, false]);
  assert.deepEqual(officeArtFacesShown(stand).back, null);
  const written = officeArtLibraryToSaved(library);
  assert.deepEqual(written.arts, [{ id: 'art-s11-1', data: dots(STAND, 1), side: dots(STAND, 2) }, { id: 'art-f11-2', data: dots(STAND, 3) }]);
  // a face drawn and then fully erased is no face
  stand.side.data.fill(0);
  assert.deepEqual(officeArtLibraryToSaved(library).arts[0], { id: 'art-s11-1', data: dots(STAND, 1) });
  // a drawing with only its back drawn is not blank (it is kept when the editor closes)
  stand.pixels.data.fill(0); stand.back.data[3] = 255;
  assert.equal(officeArtPieceBlank(stand), false);
  stand.back.data[3] = 0;
  assert.equal(officeArtPieceBlank(stand), true);
});

function openStore() {
  const saved: OfficeArtLibrary[] = [], changes: OfficeArtChange[] = [];
  const store = new OfficeArtStore({ initial: emptyOfficeArtLibrary(), onCommit: (library) => { saved.push(library); } });
  store.watch((change) => changes.push(change));
  return { store, saved, changes };
}

test('drawing a standing picture: three faces in the editor, each drawn on its own board, saved with the drawing; a floor picture has one', () => {
  const { store, saved } = openStore();
  const made = store.createArt('stand', 1, 1)!;
  const doc = store.artDoc(made.id)!;
  const { front, side, back } = OFFICE_ART_FACE_LAYERS;
  assert.deepEqual([doc.kind, doc.cur, Object.keys(doc.layers)], ['art', front, [front, side, back]]);
  assert.deepEqual([doc.layers[front], doc.layers[side], doc.layers[back]], [made.pixels, made.side, made.back]);
  const editor = new OfficePixelEditor({ onChange: (_doc, save) => store.touchArt(made.id, save) });
  editor.open(doc);
  editor.setColor('#ff0000');
  editor.pointerDown(1, 1); editor.pointerUp();
  editor.setPose(side);
  editor.setColor('#00ff00');
  editor.pointerDown(2, 2); editor.pointerUp();
  assert.equal(painted(made.back!.data), false);
  const written = officeArtLibraryToSaved(saved.at(-1)!).arts[0];
  assert.deepEqual(Object.keys(written), ['id', 'data', 'side']);
  const side64 = officeBase64ToBytes(written.side, STAND)!;
  assert.deepEqual(Array.from(side64.slice((2 * 32 + 2) * 4, (2 * 32 + 2) * 4 + 4)), [0, 255, 0, 255]);
  // erasing the whole face takes the field away again
  editor.clear();
  assert.deepEqual(Object.keys(officeArtLibraryToSaved(saved.at(-1)!).arts[0]), ['id', 'data']);
  // a floor picture opens as one board, as before
  const floor = store.createArt('floor', 1, 1)!;
  assert.deepEqual(Object.keys(store.artDoc(floor.id)!.layers), [front]);
});

test('undo goes back across faces and shows the face it changed — the avatar editor stays where it is', () => {
  const { store } = openStore();
  const made = store.createArt('stand', 1, 1)!, { front, side, back } = OFFICE_ART_FACE_LAYERS;
  const editor = new OfficePixelEditor({ onChange: (_doc, save) => store.touchArt(made.id, save) });
  editor.open(store.artDoc(made.id)!);
  editor.pointerDown(0, 0); editor.pointerUp();          // on the front
  editor.setPose(back);
  editor.pointerDown(1, 1); editor.pointerUp();          // on the back
  editor.setPose(side);
  editor.undo();
  assert.equal(editor.getState().cur, back, 'the stroke undone was on the back: the back is shown');
  assert.equal(painted(made.back!.data), false);
  editor.undo();
  assert.equal(editor.getState().cur, front);
  assert.equal(painted(made.pixels.data), false);
  editor.redo();
  assert.equal(editor.getState().cur, front);
  assert.equal(painted(made.pixels.data), true);
  // the character: undo restores every pose and stays on the pose being drawn (as before)
  const poses = { D: { w: 4, h: 4, data: new Uint8ClampedArray(64) }, L: { w: 4, h: 4, data: new Uint8ClampedArray(64) } };
  const char = new OfficePixelEditor();
  char.open({ kind: 'char', layers: poses, cur: 'D' });
  char.toggleLink();
  char.pointerDown(0, 0); char.pointerUp();
  char.setPose('L');
  char.undo();
  assert.equal(char.getState().cur, 'L');
});

test('received drawings bring their faces: a face that came, changed or went is a change; the same again is not', () => {
  const { store, changes } = openStore();
  const id = 'art-s11-1', data = dots(STAND, 1);
  store.receive({ arts: [{ id, data, side: dots(STAND, 2) }] });
  assert.equal(store.piece(id)!.side!.data[0], 2);
  assert.deepEqual(changes, [{ type: 'art', id }]);
  const board = store.piece(id)!.side;
  store.receive({ arts: [{ id, data, side: dots(STAND, 2) }] });
  assert.equal(changes.length, 1, 'nothing changed');
  store.receive({ arts: [{ id, data, side: dots(STAND, 5) }] });
  assert.deepEqual([changes.length, store.piece(id)!.side, store.piece(id)!.side!.data[0]], [2, board, 5], 'the same board is repainted');
  store.receive({ arts: [{ id, data }] });
  assert.deepEqual([changes.length, painted(store.piece(id)!.side!.data)], [3, false], 'a face the server no longer has is blank here too');
});

// ─── 무대: 보일 면 ───

test('the face shown: the camera turned from where the drawing faces — right is the side, left is the side flipped, behind is the back', () => {
  const all = { side: true, back: true };
  const expected = ['front', 'side', 'back', 'sideFlip'] as const;
  for (let rot = 0; rot < 4; rot++) {
    for (let turn = 0; turn < 4; turn++) {
      assert.equal(officeArtFaceFor(turn, rot, all), expected[(turn - rot + 4) % 4], `turn ${turn}, rot ${rot}`);
      // a face not drawn is the front
      assert.equal(officeArtFaceFor(turn, rot, { side: false, back: false }), 'front', `none: turn ${turn}, rot ${rot}`);
      const sideOnly = officeArtFaceFor(turn, rot, { side: true, back: false });
      assert.equal(sideOnly, expected[(turn - rot + 4) % 4] === 'back' ? 'front' : expected[(turn - rot + 4) % 4]);
      const backOnly = officeArtFaceFor(turn, rot, { side: false, back: true });
      assert.equal(backOnly, expected[(turn - rot + 4) % 4] === 'back' ? 'back' : 'front');
    }
  }
  assert.equal(officeArtFaceFor(0.5, 0, all), 'front');
});

test('the stage: setArt takes the faces as a last, optional argument; the view turn swaps materials, never makes them', async () => {
  const owned: unknown[] = [], released: unknown[] = [];
  const kit = new OfficeFurnitureKit({
    own: (thing: unknown) => { owned.push(thing); return thing; }, release: (thing: unknown) => { released.push(thing); },
    spriteGeometry: new three.PlaneGeometry(1, 1), shadowGeometry: new three.CircleGeometry(1, 8), shadowMaterial: new three.MeshBasicMaterial(), fine: {},
  });
  const board = (value: number) => ({ w: 32, h: 32, data: new Uint8ClampedArray(STAND).fill(value) });
  // an old caller: only the front — one texture and one material, as before
  assert.equal(kit.setArt('art-s11-1', board(1)), true);
  assert.equal(owned.length, 2);
  const group = new three.Group();
  kit.art(group, 'art-s11-1', 0);
  const mesh = group.children[1] as InstanceType<typeof three.Mesh>, front = mesh.material;
  assert.deepEqual(mesh.userData[OFFICE_ART_MESH], { id: 'art-s11-1', rot: 0 });
  for (const turn of [1, 2, 3, 0]) { kit.setTurn(turn); kit.relayArt(group); assert.equal(mesh.material, front, `no faces, turn ${turn}`); }
  // the faces come: a side (and its flipped copy) and a back
  assert.equal(kit.setArt('art-s11-1', board(1), { side: board(2), back: board(3) }), true);
  assert.equal(kit.artFaceSet('art-s11-1'), 'sb');
  assert.equal(owned.length, 8);
  const seen = [0, 1, 2, 3].map((turn) => { kit.setTurn(turn); kit.relayArt(group); return mesh.material; });
  assert.equal(seen[0], front);
  assert.equal(new Set(seen).size, 4, 'front, side, back and the flipped side are four materials');
  const mapOf = (material: unknown) => ((material as { uniforms: { map: { value: { image: { data: Uint8ClampedArray } } } } }).uniforms.map.value.image.data);
  assert.equal(mapOf(seen[1])[0], 2);
  assert.equal(mapOf(seen[2])[0], 3);
  // redrawing a face rewrites its texture: nothing new is made
  kit.setArt('art-s11-1', board(1), { side: board(7), back: board(3) });
  assert.equal(owned.length, 8);
  assert.equal(mapOf(seen[1])[0], 7);
  kit.setTurn(0); kit.relayArt(group);
  // the side is erased: it and its flipped copy go; the face to the right is the front again
  kit.setArt('art-s11-1', board(1), { back: board(3) });
  assert.equal(kit.artFaceSet('art-s11-1'), 'b');
  assert.equal(released.length, 4);
  kit.setTurn(1); kit.relayArt(group, 'art-s11-1');
  assert.equal(mesh.material, front);
  // a face of another size is no face; a floor drawing ignores faces
  kit.setArt('art-s11-1', board(1), { side: { w: 16, h: 16, data: new Uint8ClampedArray(16 * 16 * 4) } });
  assert.equal(kit.artFaceSet('art-s11-1'), '');
  assert.equal(kit.setArt('art-f11-2', board(1), { side: board(2) }), true);
  assert.equal(kit.artFaceSet('art-f11-2'), '');
  kit.dropArt('art-s11-1');
  assert.equal(kit.hasArt('art-s11-1'), false);
});

test('the stage: a guest\'s drawing (key <account>/<drawing id>) takes its faces the same way, and two people\'s art-s11-1 stay apart', () => {
  const kit = new OfficeFurnitureKit({
    own: (thing: unknown) => thing, release: () => {},
    spriteGeometry: new three.PlaneGeometry(1, 1), shadowGeometry: new three.CircleGeometry(1, 8), shadowMaterial: new three.MeshBasicMaterial(), fine: {},
  });
  const board = (value: number) => ({ w: 32, h: 32, data: new Uint8ClampedArray(STAND).fill(value) });
  assert.equal(kit.setArt('alice/art-s11-1', board(1), { side: board(2), back: board(3) }), true);
  assert.equal(kit.setArt('bob/art-s11-1', board(4)), true);
  assert.deepEqual([kit.artFaceSet('alice/art-s11-1'), kit.artFaceSet('bob/art-s11-1'), kit.hasArt('art-s11-1')], ['sb', '', false]);
  const group = new three.Group();
  kit.art(group, 'alice/art-s11-1', 0, 0);
  const mesh = group.children[1] as InstanceType<typeof three.Mesh>;
  const mapOf = (material: unknown) => ((material as { uniforms: { map: { value: { image: { data: Uint8ClampedArray } } } } }).uniforms.map.value.image.data);
  const seen = [0, 1, 2].map((turn) => { kit.setTurn(turn); kit.relayArt(group); return mapOf(mesh.material)[0]; });
  assert.deepEqual(seen, [1, 2, 3], 'front, side, back as the view turns');
  kit.setTurn(0);
});

// ─── 그리는 화면 ───

const require = createRequire(import.meta.url);
async function loadUi(): Promise<Record<string, any>> {
  const result = await build({
    entryPoints: ['src/features/office/ui/OfficeArtSection.tsx'], bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    external: ['react', 'react/jsx-runtime', 'react-dom'], loader: { '.css': 'empty' }, logLevel: 'silent', alias: { '@': './src' },
  });
  // 서버에서 그리는 React 는 store 를 읽을 때 서버용 값을 달라고 한다 — 여기서는 지금 값을 그대로 준다.
  const react = { ...React, useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get() };
  const module = { exports: {} as Record<string, any> };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)((id: string) => (id === 'react' ? react : require(id)), module, module.exports);
  return module.exports;
}

test('the drawing screen: 앞 · 옆 · 뒤 like the pose buttons, an empty face is marked and says the front shows, 앞면 가져오기 on the side and back', async () => {
  const { OfficeArtFaces, officeArtCopyFront, officeArtFaceHint } = await loadUi();
  const { store } = openStore();
  const made = store.createArt('stand', 1, 1)!, { front, side, back } = OFFICE_ART_FACE_LAYERS;
  made.pixels.data.fill(9); made.back!.data.fill(200);
  const editor = new OfficePixelEditor({ onChange: (_doc, save) => store.touchArt(made.id, save) });
  editor.open(store.artDoc(made.id)!);
  const html = () => renderToStaticMarkup(React.createElement(OfficeArtFaces, { editor, piece: made, rev: store.getState().rev }));
  let shown = html();
  assert.match(shown, /<div class="office-px-poses office-px-poses--faces" role="group" aria-label="그리는 면">/);
  assert.deepEqual([...shown.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, '')), ['앞', '옆', '뒤']);
  assert.match(shown, /aria-pressed="true"[^>]*>앞</);
  assert.match(shown, /aria-label="옆, 빈 그림" title="빈 그림"[^>]*>옆<i class="office-px-empty"/);
  assert.doesNotMatch(shown, /뒤, 빈 그림/);
  assert.doesNotMatch(shown, /앞면 가져오기/, 'not on the front');
  assert.equal(officeArtFaceHint(front, made), '');
  assert.equal(officeArtFaceHint(side, made), '비워 두면 옆에서도 앞면이 보여요.');
  assert.equal(officeArtFaceHint(back, made), '뒤에서 본 모습이에요.');
  editor.setPose(side);
  shown = html();
  assert.match(shown, /aria-pressed="true"[^>]*>옆/);
  assert.match(shown, />앞면 가져오기<\/button>/);
  officeArtCopyFront(editor);
  assert.equal(made.side!.data[0], 9);
  assert.notEqual(made.side, made.pixels, 'a copy, not the same board');
  assert.doesNotMatch(html(), /옆, 빈 그림/);
  assert.equal(officeArtFaceHint(side, made), '오른쪽에서 본 모습이에요. 왼쪽에서는 좌우가 뒤집혀 보여요.');
  editor.undo();
  assert.equal(painted(made.side!.data), false, 'one undo takes it back');
});

// ─── 같이 보기 ───

const SECOND = 1_000, OWNER = 'owner-1', GUEST = 'guest-1';

/**
 * 옆면 · 뒷면을 모르는 서버(2026-12-18-office-guest-art.sql 앞 — 이 버전을 배포하기 전 운영의 것): 그림 원소의 id · data 만 읽는다.
 * 시험의 가짜 서버(FakeOfficeServer)는 이제 진짜 서버 글과 같은 규칙으로 면을 다루므로, 면을 떼고 넘긴다(칸이 없고 쥔 면도 없으니 면이 없다).
 */
class NoFacesServer extends FakeOfficeServer {
  override call(who: string, what: ServerCall | 'access' | 'viewer_set' | 'live_set', ...args: unknown[]) {
    if (what === 'scene_save') {
      const save = args[0] as OfficeSceneSave;
      args = [{ ...save, arts: save.arts.map(({ id, data }) => ({ id, data })) }, ...args.slice(1)];
    }
    return super.call(who, what, ...args);
  }
}

async function drawFaced(world: World): Promise<{ pc: Pc; id: string }> {
  const pc = new Pc(world);
  pc.disk.layout = JSON.stringify(decoratedOffice('one'));
  const app = await pc.open();
  app.sync.upload();
  await world.settle();
  const piece = app.art.createArt('stand', 1, 1)!;
  piece.pixels.data.fill(90); piece.side!.data.fill(120);
  app.art.touchArt(piece.id, true);
  await app.edit('two');
  await world.pass(10 * SECOND);
  return { pc, id: piece.id };
}

test('the owner draws a side: it goes up with the drawing, and the other PC and a guest see it', async () => {
  const world = new World(OWNER);
  const { pc, id } = await drawFaced(world);
  const sent = (pc.sent('scene_save').at(-1)![0] as OfficeSceneSave).arts.find((art) => art.id === id)! as unknown as Record<string, unknown>;
  // what main sends: a standing drawing always carries both keys — no back was drawn, so it is null (no key would mean the old app)
  assert.deepEqual([Object.keys(sent).sort(), typeof sent.side, sent.back], [['back', 'data', 'id', 'side'], 'string', null], 'the save carries the side (and back: null — none was drawn)');
  assert.deepEqual([world.fake.arts.get(id)?.side, world.fake.arts.get(id)?.back], [sent.side, undefined]);
  const other = new Pc(world), seen = (await other.open()).art.piece(id)!;
  assert.deepEqual([seen.side!.data[0], painted(seen.back!.data)], [120, false]);
  world.fake.viewers.add(GUEST);
  const guest = new Pc(world, GUEST), theirs = (await guest.open()).art.piece(id)!;
  assert.deepEqual([theirs.pixels.data[0], theirs.side!.data[0]], [90, 120]);
  // and then it is quiet
  const saves = pc.count('scene_save');
  await world.pass(60 * SECOND);
  assert.equal(pc.count('scene_save'), saves);
});

test('a server that does not know side or back (the one running today): the owner keeps the side, nothing is sent again, the others see the front', async () => {
  const world = new World(OWNER, (clock) => new NoFacesServer(OWNER, clock.now));
  const { pc, id } = await drawFaced(world);
  const saves = pc.count('scene_save');
  await world.pass(60 * SECOND);
  pc.app!.sync.signal();
  await world.pass(10 * SECOND);
  assert.equal(pc.count('scene_save'), saves, 'no save over and over');
  assert.deepEqual([pc.app!.state().ask, pc.app!.art.piece(id)!.side!.data[0]], [null, 120]);
  const other = new Pc(world), seen = (await other.open()).art.piece(id)!;
  assert.deepEqual([seen.pixels.data[0], painted(seen.side!.data)], [90, false]);
  assert.equal(officeBytesToBase64(seen.pixels.data), dots(STAND, 90));
});

// ─── 메인의 서버 통로 ───

async function serverStore(): Promise<Record<string, any>> {
  const result = await build({
    stdin: { contents: "export * from './electron/officeServerStore.ts';", resolveDir: process.cwd() },
    bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent',
    plugins: [{ name: 'no-runtime-io', setup(builder) {
      builder.onResolve({ filter: /^\.\/supabase$/ }, () => ({ path: 'db', namespace: 'stub' }));
      builder.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'stub' }));
      builder.onLoad({ filter: /./, namespace: 'stub' }, ({ path }) => ({ contents: path === 'db'
        ? 'export const supabase = {rpc(){throw new Error("unexpected database access")}};'
        : 'export const ipcMain = {handle(){throw new Error("inject ipc in tests")}};' }));
    } }],
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
}

test('main: the scene save carries side and back as they are — a standing drawing always has both keys, null when there is none — and refuses a wrong one instead of dropping it quietly', async () => {
  const { createOfficeServerStore } = await serverStore();
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const client = { rpc: (name: string, args: Record<string, unknown>) => ({ abortSignal: async () => { calls.push({ name, args }); return { data: { version: 4, savedAt: '2026-12-15T03:00:00+00:00', arts: {} }, error: null }; } }) };
  const store = createOfficeServerStore(client, { tokenFor: (id: string) => `token-${id}` });
  const save = (arts: unknown[]) => ({ expected: 3, requestId: '11111111-2222-4333-8444-555555555555', unanswered: [], format: 1, layout: togetherLayout(2), arts, drop: [] });
  const faced = { id: 'art-s11-1', data: dots(STAND, 1), side: dots(STAND, 2), back: dots(STAND, 3) };
  assert.equal((await store.sceneSave('alice', save([{ ...faced, extra: 1 }, { id: 'art-s11-2', data: dots(STAND, 4) }]))).ok, true);
  assert.deepEqual(calls[0].args.p_arts, [faced, { id: 'art-s11-2', data: dots(STAND, 4), side: null, back: null }]);
  for (const [what, art] of [
    ['a side of another size', { ...faced, side: dots(STAND - 4, 2) }], ['a back that is not text', { ...faced, back: 3 }],
    ['a floor drawing with a side', { id: 'art-f11-1', data: dots(STAND, 1), side: dots(STAND, 2) }],
  ] as const) {
    const got = await store.sceneSave('alice', save([art]));
    assert.deepEqual([got.ok, got.why], [false, 'refused'], what);
  }
  assert.equal(calls.length, 1, 'nothing wrong went out');
});
