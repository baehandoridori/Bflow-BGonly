import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CustomBlending, DataTexture, GreaterDepth, LessEqualDepth, PerspectiveCamera } from 'three';
import type { Material, Mesh, ShaderMaterial } from 'three';
import { DEFAULT_OFFICE_LAYOUT, OFFICE_WALL_HEIGHT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeRoom, OfficeWallSkin } from '../src/shared/officeLayout.ts';
import { OfficeArtStore } from '../src/features/office/domain/officeArtStore.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { OfficePixelEditor } from '../src/features/office/domain/officePixelEditor.ts';
import { OFFICE_SEE_THROUGH_ALPHA } from '../src/features/office/domain/officeSeeThrough.ts';
import { OFFICE_DEFAULT_PALETTE, officeArtFromPalette, officeDefaultArt, officeEmptyPoses } from '../src/features/office/domain/officeSprite.ts';
import { cloneOfficePixels } from '../src/features/office/domain/officePixelEdit.ts';
import { OfficeScene } from '../src/features/office/render/OfficeScene.ts';

// Round 3, piece 3-8b, checked by a second pair of eyes — what broke under a real mouse in the app's own engine.
//
// The note about an empty direction ('빈 방향(앞)은 사무실에서 기본 캐릭터로 보입니다.') sat between the pose buttons and the
// drawing board, and was there only while a direction was empty. The first dot drawn on the empty direction made it not empty:
// the line vanished under the pen and the board moved up by its height (25px) — the rest of that stroke landed three dots lower
// (a line dragged along row 20 bent down to row 23). The owner's own character has an empty front, and drawing on it is the very
// next thing he will do. The note now shows in the status line below the board, whose room is always kept.

const require = createRequire(import.meta.url);
const read = (file: string) => readFileSync(new URL(`../src/features/office/${file}`, import.meta.url), 'utf8');

type PaneProps = { editor: OfficePixelEditor; art: OfficeArtStore; above?: React.ReactNode; hint?: string };
async function loadPane(): Promise<(props: PaneProps) => React.ReactNode> {
  const result = await build({
    entryPoints: ['src/features/office/ui/OfficePixelPane.tsx'], bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    external: ['react', 'react/jsx-runtime'], logLevel: 'silent',
  });
  const module = { exports: {} as Record<string, (props: PaneProps) => React.ReactNode> };
  // a page with no browser behind it: the stores are read as they are now (no server snapshot is given in the app)
  const react = { ...React, useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get() };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)((id: string) => (id === 'react' ? react : require(id)), module, module.exports);
  return module.exports.OfficePixelPane;
}

function openCharacter(emptyFront: boolean) {
  const base = officeDefaultArt();
  const avatar = { D: cloneOfficePixels(base.D), U: cloneOfficePixels(base.U), L: cloneOfficePixels(base.L), R: cloneOfficePixels(base.R) };
  if (emptyFront) avatar.D.data.fill(0);
  const art = new OfficeArtStore({ initial: { avatar, arts: [], colors: [] } });
  const editor = new OfficePixelEditor({ onChange: (_doc, save) => art.touchAvatar(save) });
  editor.open(art.avatarDoc('D'));
  return { art, editor };
}

test('the note about an empty direction never moves the drawing board: it shows below the board, in the line whose room is always kept', async () => {
  const Pane = await loadPane();
  const note = '빈 방향(앞)은 사무실에서 기본 캐릭터로 보입니다.';
  const poses = React.createElement('div', { className: 'office-px-poses' }, 'poses');
  const render = (editor: OfficePixelEditor, art: OfficeArtStore, hint: string) => renderToStaticMarkup(React.createElement(Pane, { editor, art, above: poses, hint }));
  const { art, editor } = openCharacter(true);
  const withNote = render(editor, art, note), without = render(editor, art, '');
  const board = (html: string) => html.indexOf('office-px-stage');
  assert.ok(board(withNote) > 0, 'the board is on the page');
  // everything above the board is the same with and without the note: nothing there comes and goes with what is drawn
  assert.equal(withNote.slice(0, board(withNote)), without.slice(0, board(without)));
  // the note is in the status line, after the board
  assert.match(withNote, new RegExp(`<p class="office-px-say" role="status">${note.replace(/[()]/g, '\\$&')}</p>`));
  assert.ok(withNote.indexOf(note) > board(withNote), 'below the board');
  assert.equal(without.includes(note), false);
  assert.match(without, /<p class="office-px-say" role="status"><\/p>/, 'the line keeps its place when there is nothing to say');
  // the first dot on the empty direction: the front is no longer empty, the note goes — and the page above the board is the same still
  assert.deepEqual(officeEmptyPoses(art.getState().avatar), ['D']);
  editor.pointerDown(10, 20);
  assert.deepEqual(officeEmptyPoses(art.getState().avatar), [], 'one dot and the direction is no longer empty (mid-stroke)');
  const midStroke = render(editor, art, '');
  assert.equal(midStroke.slice(0, board(midStroke)), withNote.slice(0, board(withNote)), 'the board has not moved under the pen');
  editor.pointerUp();
  // what the editor has to say comes first; the note waits until it has nothing to say
  editor.clear();
  const cleared = render(editor, art, note);
  assert.match(cleared, /<p class="office-px-say" role="status">비웠어요\. 되돌리기로 취소할 수 있어요\.<\/p>/);
  assert.equal(cleared.includes(note), false);
});

test('the character panel hands the note to the status line and keeps only the pose buttons above the board', () => {
  const panel = read('ui/OfficeCharPanel.tsx'), pane = read('ui/OfficePixelPane.tsx'), css = read('office.css');
  assert.match(panel, /hint=\{emptyNames \? `빈 방향\(\$\{emptyNames\}\)은 사무실에서 기본 캐릭터로 보입니다\.` : ''\}/);
  // the slot above the board holds one thing — the pose buttons — and nothing that depends on what is drawn
  const above = panel.slice(panel.indexOf('above={('), panel.indexOf('/>', panel.indexOf('above={(')));
  assert.match(above, /^above=\{\(\s*<div className="office-px-poses" role="group" aria-label="포즈">/);
  assert.equal(/emptyNames|&& <p|\? <p/.test(above), false, 'no line that comes and goes above the board');
  assert.equal(panel.includes('office-px-blank'), false);
  assert.equal(css.includes('office-px-blank'), false);
  // the empty direction is still marked on its button, with words for a screen reader
  assert.match(panel, /aria-label=\{blank \? `\$\{item\.name\}, 빈 그림` : undefined\}/);
  assert.match(panel, /\{blank && <i className="office-px-empty" aria-hidden="true" \/>\}/);
  // the status line: the editor's own words first, then the note; its height is kept either way
  assert.match(pane, /<p className="office-px-say" role="status">\{state\.message \|\| hint\}<\/p>/);
  assert.match(css, /\.office-px-say \{ min-height:18px;/);
});

// ─── behind glass ───
// The see-through picture counted plain walls only ('not glass'). But a glass wall's frame and top are solid, frosted glass at its
// deepest lets a tenth through and a lowered blind nothing: in a turned view, with the camera held at the edge of the office, my
// character behind such a wall (one that runs up the screen and never drops) was gone — not a dot of it on screen, no ghost.
// Glass walls are counted now. Their frame is drawn with the walls (the ghost shows on it as on a wall); the panes write no depth,
// so the ghost is drawn once more after the glass, where nothing nearer than my body has written depth.

const painter = () => new DataTexture(new Uint8Array(4), 1, 1);
const room = (id: string, rects: Array<[number, number, number, number]>): OfficeRoom => ({ id, name: id, rects: rects.map(([x, z, w, d]) => ({ x, z, w, d })), floor: '#8a6f5a', wall: '#cfc8ba' });
const layoutOf = (rooms: OfficeRoom[], wallSkins?: OfficeWallSkin[]): OfficeLayout => ({ ...DEFAULT_OFFICE_LAYOUT, rooms, wallItems: [], props: [], ...(wallSkins ? { wallSkins } : {}) });
const boxesOf = (scene: OfficeScene) => { const found: Mesh[] = []; scene.world.traverse((object) => { if ((object as Mesh).isMesh && (object as Mesh).geometry.type === 'BoxGeometry') found.push(object as Mesh); }); return found; };
function cameraAt(eye: [number, number, number], target: [number, number, number]) {
  const camera = new PerspectiveCamera(26, 1.8, 1, 200);
  camera.position.set(...eye);
  camera.lookAt(...target);
  camera.updateMatrixWorld();
  return camera;
}
// two rooms side by side; the wall between them runs up the screen at x = 6 and never drops
const SIDE_BY_SIDE = [room('a', [[0, 0, 6, 6]]), room('b', [[6, 0, 6, 6]])];
const between = (kind: OfficeWallSkin['kind'], more: Partial<OfficeWallSkin> = {}): OfficeWallSkin[] => [{ dir: 'v', line: 6, from: 0, to: 6, kind, ...more }];

test('behind glass that hides what is behind it — frosted, deep-tinted, or with a blind — my character is seen through as behind a wall', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTE);
  // I stand just east of that wall; the camera is held far to the west (the edge of the office), so the wall leans over me
  const walker = { x: 6.45, z: 3, dir: 'D' as const, moving: false, walkT: 0 }, held = cameraAt([-6, 13, 14], [1, 0, 3]);
  const behind = (skins: OfficeWallSkin[], check: (on: boolean, me: ReturnType<OfficeScene['addPerson']>) => void) => {
    const layout = layoutOf(SIDE_BY_SIDE, skins), scene = new OfficeScene(painter);
    scene.setRoom(buildOfficeGrid(layout), layout);
    const me = scene.addPerson(art, true);
    scene.placePerson(me, walker);
    check(scene.stepSeeThrough(me, held), me);
    // out in the open: both put away
    scene.placePerson(me, { ...walker, x: 9.5 });
    assert.equal(scene.stepSeeThrough(me, held), false);
    assert.equal(me.through!.visible || me.throughGlass!.visible, false);
    scene.dispose();
  };
  for (const [name, skins] of [
    ['frosted, lightest', between('frost')], ['frosted, deepest', between('frost', { dim: 4 })], ['tinted deep', between('glass', { dim: 3 })],
    ['blind half down', between('glass', { blind: 1 })], ['blind down', between('glass', { blind: 2 })], ['frosted with a blind', between('frost', { dim: 2, blind: 1 })],
  ] as const) {
    behind(skins, (on, me) => {
      assert.equal(on, true, name);
      assert.equal(me.through!.visible && me.throughGlass!.visible, true, `${name}: on the frame and on the pane`);
    });
  }
  // what is seen through as it is — clear or lightly tinted glass with the blind up, a railing — is not a wall to see through: the
  // same rule as for the walls that drop when they hide me (officeWallLookClear)
  for (const [name, skins] of [['clear glass', between('glass')], ['lightly tinted', between('glass', { dim: 2 })], ['a railing', between('rail')]] as const) {
    behind(skins, (on, me) => {
      assert.equal(on, false, name);
      assert.equal(me.through!.visible || me.throughGlass!.visible, false, name);
    });
  }
});

test('a glass wall is hung twice on one box: the frame in the walls\' turn, the panes in the glass\'s — every face drawn once', () => {
  const layout = layoutOf(SIDE_BY_SIDE, between('frost', { dim: 4 })), scene = new OfficeScene(painter);
  scene.setRoom(buildOfficeGrid(layout), layout);
  const seen = (mesh: Mesh) => (mesh.material as Material[]).map((material) => material.visible);
  const tall = boxesOf(scene).filter((mesh) => Array.isArray(mesh.material) && Math.abs(mesh.position.x - 6) < 0.01 && (mesh.geometry as unknown as { parameters: { height: number } }).parameters.height > OFFICE_WALL_HEIGHT - 0.1);
  const panes = tall.filter((mesh) => (mesh.material as Material[]).some((material) => material.visible && material.transparent));
  assert.ok(panes.length >= 1, 'the glass is there');
  for (const glass of panes) {
    const rim = tall.find((mesh) => mesh !== glass && mesh.geometry === glass.geometry);
    assert.ok(rim, 'its frame: the same box');
    assert.deepEqual(rim.position.toArray(), glass.position.toArray());
    assert.equal(rim.parent, glass.parent, 'in the same group: they drop together');
    // the panes are the two faces across the wall (it runs along z: ±x); the frame is the top, the bottom and the two ends
    assert.deepEqual(seen(glass), [true, true, false, false, false, false]);
    assert.deepEqual(seen(rim), [false, false, true, true, true, true]);
    // what is drawn of the panes writes no depth and is see-through; what is drawn of the frame is solid
    const drawn = (mesh: Mesh) => (mesh.material as Material[]).filter((material) => material.visible);
    assert.equal(drawn(glass).every((material) => material.transparent && !material.depthWrite), true);
    assert.equal(drawn(rim).every((material) => !material.transparent && material.depthWrite), true);
    // the frame goes first, with the walls (the ghost is blended over it next); the panes keep their own turn (after the floor's shadows, before gas)
    assert.equal(rim.renderOrder, -2);
    assert.equal(glass.renderOrder, 2);
  }
  // a plain wall is one box, as it was — and so is glass that is seen through as it is: all six faces on one box, in the glass's turn
  const split = (skins?: OfficeWallSkin[]) => {
    const next = layoutOf(SIDE_BY_SIDE, skins);
    scene.setRoom(buildOfficeGrid(next), next);
    return boxesOf(scene).filter((mesh) => Array.isArray(mesh.material) && (mesh.material as Material[]).some((material) => !material.visible)).length;
  };
  assert.equal(split(), 0);
  assert.equal(split(between('glass')), 0);
  assert.equal(split(between('glass', { dim: 2 })), 0);
  const clear = boxesOf(scene).filter((mesh) => Array.isArray(mesh.material) && (mesh.material as Material[]).some((material) => material.transparent));
  assert.ok(clear.length >= 1 && clear.every((mesh) => mesh.renderOrder === 2 && seen(mesh).every(Boolean)));
  assert.ok(split(between('glass', { dim: 3 })) >= 2);
  scene.dispose();
});

test('the probe that reads the scene\'s wall boxes counts a box hung twice once (its two halves draw different faces)', async () => {
  const { createProbeScene, sceneWalls } = await import('./helpers/officeSpaceProbe.ts');
  const scene = createProbeScene();
  const count = (skins?: OfficeWallSkin[]) => {
    const layout = layoutOf(SIDE_BY_SIDE, skins);
    scene.setRoom(buildOfficeGrid(layout), layout);
    scene.stepWalls({ x: 1e6, z: 1e6 }, 1, true);
    return sceneWalls(scene).boxes.length;
  };
  const plain = count();
  assert.ok(plain > 0);
  assert.equal(count(between('frost', { dim: 4 })), plain, 'frosted: as many boxes as with a plain wall');
  assert.equal(count(between('glass')), plain);
  scene.dispose();
});

test('the second see-through picture: drawn after the glass and before gas, only where nothing nearer than my body has written depth', () => {
  const layout = layoutOf(SIDE_BY_SIDE, between('glass')), scene = new OfficeScene(painter);
  scene.setRoom(buildOfficeGrid(layout), layout);
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTE), me = scene.addPerson(art, true), other = scene.addPerson(art);
  assert.equal(other.throughGlass, null, 'only my character has one');
  const over = me.throughGlass!, wall = me.through!;
  assert.equal(over.visible, false, 'put away until needed: not a draw call more');
  assert.ok(over.renderOrder > 2 && over.renderOrder < 3, 'after the glass (2), before gas (3 and up)');
  const material = over.material as ShaderMaterial, body = me.mesh.material as ShaderMaterial, first = wall.material as ShaderMaterial;
  // in the see-through objects' turn (so the panes are already there), the usual depth test (furniture and walls nearer than me hide
  // it), no depth written, the same faint blend as on a wall
  assert.deepEqual([material.transparent, material.depthFunc, material.depthWrite, material.blending], [true, LessEqualDepth, false, CustomBlending]);
  assert.deepEqual([first.transparent, first.depthFunc], [false, GreaterDepth], 'the one for walls is as it was');
  assert.equal(material.uniforms.fade.value, OFFICE_SEE_THROUGH_ALPHA);
  assert.equal(material.uniforms.map.value, body.uniforms.map.value);
  assert.equal(over.geometry, me.mesh.geometry);
  // it is drawn where my own body wrote its depth: pulled a hair nearer so that it does not fall to a rounding
  assert.match(material.fragmentShader, /gl_FragDepth = max\(vDepth, -1\.0\) \* 0\.5 \+ 0\.5 - 0\.000001;/);
  assert.match(body.fragmentShader, /gl_FragDepth = max\(vDepth, -1\.0\) \* 0\.5 \+ 0\.5;/);
  // it follows my body: the place, and the frame as I walk
  const walker = { x: 6.45, z: 3, dir: 'D' as const, moving: false, walkT: 0 };
  scene.placePerson(me, walker);
  assert.deepEqual(over.position.toArray(), me.mesh.position.toArray());
  scene.placePerson(me, { ...walker, dir: 'L', moving: true, walkT: 0.3 });
  assert.equal(material.uniforms.map.value, body.uniforms.map.value);
  assert.equal(first.uniforms.map.value, body.uniforms.map.value);
  scene.dispose();
});
