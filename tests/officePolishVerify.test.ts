import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeMyDesk, OfficeProp } from '../src/shared/officeLayout.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { OfficeDeskStore } from '../src/features/office/domain/officeDeskStore.ts';
import { checkOffice } from './helpers/officeInvariants.ts';

// Round 3, piece 3-8a, checked by someone who did not make it. Two things gave way under a real keyboard and mouse
// (an offscreen window of the app's own engine), and are held here:
//  · a held arrow key on a thing of my desk wrote the layout file at every repeat of the key (ten writes for one hold);
//  · Shift + a drag that starts on a rug did not start a band — it only added the rug — so the pieces standing on a rug
//    could not be added to what is picked with a band (without Shift the same drag is a band since 3-8a).

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('a held arrow key on a thing of my desk: it keeps moving on the screen, and the file is written once the key is let go — not at every repeat', () => {
  const kept: OfficeMyDesk[] = [];
  let told = 0;
  const store = new OfficeDeskStore({ initial: { items: [{ kind: 'mug', x: 0, z: 0 }] }, onCommit: (mine) => kept.push(mine) });
  store.subscribe(() => { told += 1; });
  // the press: one step, saved at once (a tap is as it was)
  store.nudge(0, 1, 0, 0);
  assert.deepEqual([store.getState().items[0], kept.length, told], [{ kind: 'mug', x: 1, z: 0 }, 1, 1]);
  // the key repeats while it is held: the screen follows every step, nothing is written
  for (let step = 0; step < 10; step++) store.nudge(0, 1, 0, 0, false);
  assert.deepEqual([store.getState().items[0], kept.length, told], [{ kind: 'mug', x: 11, z: 0 }, 1, 11]);
  // the key is let go: one write, of where it ended
  store.commit();
  assert.deepEqual([kept.length, kept[1]], [2, { items: [{ kind: 'mug', x: 11, z: 0 }] }]);
  store.commit();
  assert.equal(kept.length, 2, 'nothing new: nothing written');
  // a hold that ends by removing the thing (Delete while the arrow is down) is saved by the removal: nothing is left unwritten
  store.nudge(0, 0, 1, 0, false);
  store.remove(0);
  assert.deepEqual([kept.length, kept[2]], [3, { items: [] }]);
  store.commit();
  assert.equal(kept.length, 3);

  // the panel: a repeat of the key moves without saving, and letting an arrow key go saves — wherever in the panel the focus is by then
  // (the key held, Tab pressed, the key let go: the release still comes to the panel)
  const panel = read('src/features/office/ui/OfficeMyDeskPanel.tsx');
  assert.match(panel, /if \(by\) \{ desk\.nudge\(index, by\[0\], by\[1\], screens, !event\.repeat\); event\.preventDefault\(\); return; \}/);
  assert.match(panel, /const onPanelKeyUp = \(event: ReactKeyboardEvent<HTMLElement>\) => \{\n\s*if \(event\.key\.startsWith\('Arrow'\)\) desk\.commit\(\);\n\s*\};/);
  assert.match(panel, /<aside ref=\{rootRef\} className="office-deco office-deco--wide office-mydesk" data-office-keys="" tabIndex=\{-1\} aria-label="내 책상" onKeyUp=\{onPanelKeyUp\} \{\.\.\.dropZone\}>/);
  // what is not there: a save when the panel goes away by itself or the focus is taken away without a press
  // (AGENTS.md — no code that saves the layout on leaving the screen: at a change of account it would write to the wrong file)
  const bare = panel.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(bare, /onBlur=\{[^\n]*?commit\(/);
  assert.doesNotMatch(bare, /useEffect\(\(\) => \(\) => [^;]*commit/);
});

const P = (id: string, kind: string, x: number, z: number): OfficeProp => ({ id, kind, x, z, rot: 0 });
const empty: OfficeLayout = { ...DEFAULT_OFFICE_LAYOUT, props: [] };

test('Shift on a rug: a drag is a band that adds what stands on the rug, a press alone adds the rug — as without Shift, but added to what is picked', () => {
  // a desk, and a rug (5–9 × 6–10) with a table and a plant standing on it
  const initial: OfficeDeco = { layout: { ...empty, props: [P('a', 'desk', 2, 2), P('e', 'rug', 5, 6), P('t', 'table', 6, 7), P('p', 'plant', 8, 9)] }, mySeat: null };
  const saved: OfficeDeco[] = [];
  const store = new OfficeDecoStore({ initial, canEdit: true, onCommit: (deco) => { saved.push(deco); } });
  store.setOn(true);
  const picked = () => [...store.getState().picked];
  const onRug = { x: 5.8, z: 6.8 };
  // the desk is picked first
  store.pointerDown({ x: 2.5, z: 2.5 }); store.pointerUp();
  assert.deepEqual(picked(), ['a']);
  // Shift + drag from the rug: a band; what is picked stays, and the pieces on the rug are added — not the rug under the press
  assert.equal(store.pointerDown(onRug, { add: true }), true);
  assert.deepEqual(picked(), ['a'], 'pressing adds nothing yet');
  store.pointerMove({ x: 8.8, z: 9.8 });
  assert.deepEqual(store.getBand(), { x0: 5.5, z0: 6.5, x1: 9, z1: 10 });
  assert.deepEqual(store.getGroup()!.items.map((item) => item.id), ['a', 't', 'p'], 'the preview is what will be picked');
  store.pointerUp();
  assert.deepEqual(picked(), ['a', 't', 'p']);
  // Shift + a band from the rug that goes right round it adds the rug as well
  store.pointerDown({ x: 5.4, z: 9.6 }, { add: true }); store.pointerMove({ x: 9.4, z: 5.6 }); store.pointerUp();
  assert.deepEqual(picked(), ['a', 't', 'p', 'e']);
  // Shift + press on the rug that is picked takes it out, at once (as any piece)
  assert.equal(store.pointerDown(onRug, { add: true }), false);
  assert.deepEqual(picked(), ['a', 't', 'p']);
  store.pointerUp();
  // Shift + press (no drag) on the rug that is not picked adds it — when the button is let go
  assert.equal(store.pointerDown(onRug, { add: true }), true);
  assert.deepEqual(picked(), ['a', 't', 'p']);
  store.pointerUp();
  assert.deepEqual(picked(), ['a', 't', 'p', 'e']);
  assert.equal(store.getState().edit.message, '골랐어요: 가구 4개. 끌거나 방향키로 함께 옮깁니다.');
  // with nothing picked, Shift + press on the rug picks it the way one piece is picked
  store.pointerDown({ x: 12.5, z: 1.5 }); store.pointerUp();
  assert.deepEqual(picked(), []);
  store.pointerDown(onRug, { add: true }); store.pointerUp();
  assert.deepEqual([picked(), store.getState().edit.selectedId], [['e'], 'e']);
  // a band that was let go of without the button (the window lost the mouse) adds nothing
  store.pointerDown({ x: 12.5, z: 1.5 }); store.pointerUp();
  store.pointerDown(onRug, { add: true });
  store.pointerCancel();
  assert.deepEqual(picked(), []);
  // none of this is an edit
  assert.deepEqual([saved.length, store.isDragging()], [0, false]);
  checkOffice(store.getState().deco);
});
