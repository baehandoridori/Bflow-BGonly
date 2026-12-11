import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeMyDesk, OfficeProp } from '../src/shared/officeLayout.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { OfficeDeskStore } from '../src/features/office/domain/officeDeskStore.ts';
import {
  officeMyDeskFromSame, officeMyDeskLook, officeMyDeskOf, officeMyDeskScreens, officeMyDeskView, officeMyDeskWithScreens, officeMyDeskWithoutLook,
} from '../src/features/office/domain/officeDeskTop.ts';
import type { OfficeMyDeskFrom } from '../src/features/office/domain/officeDeskTop.ts';
import { officePropOption } from '../src/features/office/domain/officeFurniture.ts';
import { officeDecoToSaved } from '../src/features/office/officeDecoFile.ts';

// Round 3, piece 3-5, the independent check — three things that broke when tried, each kept here as it was found:
//   1. two rooms joined (no furniture touched): the panel took the desk across the old wall as mine, the stage did not;
//   2. the panel lost the keyboard's place when the thing in focus went away (back from drawing, a drawing deleted, lost things cleared);
//   3. with monitors of my own choice, choosing the monitors of my desk while decorating showed nothing on the desk.

const text = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const desk = (id: string, x: number, z: number, more: Partial<OfficeProp> = {}): OfficeProp => ({ id, kind: 'desk', x, z, rot: 0, ...more });
const chair = (id: string, x: number, z: number): OfficeProp => ({ id, kind: 'chair', x, z, rot: 0 });

/** Two rooms, one above the other; the desk stands in the upper one against the wall between them, my chair right behind it in the lower one. */
const twoRooms = (): OfficeLayout => ({
  ...DEFAULT_OFFICE_LAYOUT, wallItems: [],
  rooms: [
    { id: 'room-1', name: 'A', rects: [{ x: 0, z: 0, w: 6, d: 5 }], floor: '#b08b63', wall: '#ece7dc' },
    { id: 'room-2', name: 'B', rects: [{ x: 0, z: 5, w: 6, d: 5 }], floor: '#b08b63', wall: '#ece7dc' },
  ],
  props: [desk('d', 2, 4), chair('c', 2, 5)],
});

test('rooms joined or parted with no furniture touched: whose desk it is changes, and what the stage built is no longer right', () => {
  const store = new OfficeDecoStore({ initial: { layout: twoRooms(), mySeat: 'c' }, canEdit: true });
  const mine: OfficeMyDesk = { items: [{ kind: 'mug', x: 0, z: 4 }] };
  const from = (): OfficeMyDeskFrom => ({ props: store.getState().deco.layout.props, seat: store.getState().deco.mySeat, mine, grid: store.getGrid() });
  const view = (now: OfficeMyDeskFrom) => officeMyDeskView(now.props, now.seat, now.mine, now.grid);
  const parted = from();
  assert.equal(view(parted), null, 'a wall between my chair and the desk');
  // decorating: the lower room takes the upper one in — the wall between them is gone
  store.setOn(true);
  store.setTool('floor');
  store.pickRoom(1);
  store.mergeRoom(0);
  const joined = from();
  assert.equal(store.getState().deco.layout.rooms.length, 1, store.getState().edit.message);
  assert.equal(joined.props, parted.props, 'the furniture is the very same list — nothing in it says that anything changed');
  assert.notEqual(joined.grid, parted.grid);
  assert.equal(view(joined)?.desk.id, 'd', 'and yet the desk is mine now');
  assert.equal(view(joined)?.items.length, 1);
  // what the stage asks before it leaves its desk alone: the map of the rooms counts
  assert.equal(officeMyDeskFromSame(parted, joined), false, 'the stage must look again');
  assert.equal(officeMyDeskFromSame(joined, from()), true, 'and not again when nothing changed since');
  // taken back: parted again, the same list of furniture still
  store.undo();
  const back = from();
  assert.equal(back.props, parted.props);
  assert.equal(view(back), null);
  assert.equal(officeMyDeskFromSame(joined, back), false);
  // each of the four alone makes it another question; nothing before means nothing was built
  const base: OfficeMyDeskFrom = { props: parted.props, seat: 'c', mine, grid: parted.grid };
  assert.equal(officeMyDeskFromSame(base, { ...base }), true);
  assert.equal(officeMyDeskFromSame(base, { ...base, props: [...base.props] }), false);
  assert.equal(officeMyDeskFromSame(base, { ...base, seat: null }), false);
  assert.equal(officeMyDeskFromSame(base, { ...base, mine: { items: mine.items } }), false);
  assert.equal(officeMyDeskFromSame(base, { ...base, mine: null }), false);
  assert.equal(officeMyDeskFromSame(base, { ...base, grid: joined.grid }), false);
  assert.equal(officeMyDeskFromSame(base, { ...base, grid: null }), false);
  assert.equal(officeMyDeskFromSame(null, base), false);
  assert.equal(officeMyDeskFromSame(undefined, base), false);
});

test('the stage keeps the map of the rooms with the desk it built, and builds nothing again while the desk stays the same one', () => {
  const stage = text('../src/features/office/render/OfficeStage.ts');
  assert.match(stage, /private deskShown: \(OfficeMyDeskFrom & \{ view: OfficeMyDeskView \| null \}\) \| null = null;/);
  assert.match(stage, /return \{ props: layout\.props, seat: mySeat, mine: this\.desk\?\.getState\(\) \?\? null, grid: this\.grid \};/, 'the four it was built from — the map among them');
  assert.match(stage, /view: this\.desk \? officeMyDeskView\(from\.props, from\.seat, from\.mine, from\.grid\) : null/, 'worked out from those same four');
  assert.match(stage, /if \(officeMyDeskFromSame\(before, this\.myDeskFrom\(\)\)\) return;/, 'the one question asked before leaving the desk alone');
  assert.doesNotMatch(stage, /before\.props === layout\.props && before\.seat === mySeat && before\.mine === mine\) return;/, 'not the three alone, as it was');
  // the map comes anew with every change of the layout (a floor colour being dragged, a wall being drawn): with the same desk
  // from the same furniture, the stage only notes the new map — no rebuilding, no frame asked for
  assert.match(stage, /if \(before && !other && before\.props === next\.props && before\.seat === next\.seat && before\.mine === next\.mine\) \{ this\.deskShown = next; return; \}/);
  // the map is read before the desk is looked at again
  const sync = stage.slice(stage.indexOf('private readonly syncDeco = '));
  assert.ok(sync.indexOf('this.grid = this.deco.getGrid();') > 0 && sync.indexOf('this.grid = this.deco.getGrid();') < sync.indexOf('this.syncMyDesk();'), 'syncDeco: the new map first, then my desk');
});

test('the panel of my desk takes the keyboard back when what held it is gone', () => {
  const panel = text('../src/features/office/ui/OfficeMyDeskPanel.tsx');
  // after every drawing of the panel, not only the first: back from the drawing face, a drawing deleted, lost things cleared
  assert.match(panel, /useEffect\(\(\) => \{\n\s*if \(document\.activeElement === document\.body\) rootRef\.current\?\.focus\(\{ preventScroll: true \}\);\n\s*\}\);/);
  // and each of its three faces can take it: the same root, focusable by script only
  assert.equal((panel.match(/<aside ref=\{rootRef\} className="office-deco office-deco--wide office-mydesk"/g) ?? []).length, 3);
  assert.equal((panel.match(/data-office-keys="" tabIndex=\{-1\}/g) ?? []).length, 3);
  // the board panel does the same — one way for both
  assert.match(text('../src/features/office/ui/OfficeBoardPanel.tsx'), /if \(document\.activeElement === document\.body\) panelRef\.current\?\.focus\(\{ preventScroll: true \}\);/);
});

test('my monitors, chosen again while decorating: my own choice steps aside so that what was just chosen is what shows', () => {
  const plain = desk('d', 4, 4);
  const mine: OfficeMyDesk = { items: [{ kind: 'mug', x: 0, z: 4 }], look: { screens: 3 } };
  // as it was found: the layout's desk set to two while I had chosen three — the desk went on showing three
  const two = desk('d', 4, 4, { look: { screens: 2 } });
  assert.equal(officePropOption(two, 'screens'), 2);
  assert.equal(officeMyDeskScreens(two, mine), 3, 'mine lies over the layout\'s — whatever is chosen there');
  // with mine taken away, the layout's shows
  const freed = officeMyDeskWithoutLook(mine, 'screens');
  assert.deepEqual(freed, { items: mine.items });
  assert.equal(freed.items, mine.items, 'the things are the same things');
  assert.equal(officeMyDeskScreens(two, freed), 2);
  assert.equal(officeMyDeskScreens(plain, freed), 1);
  // nothing of mine to take away: the very same object (nothing told, nothing written)
  assert.equal(officeMyDeskWithoutLook(freed, 'screens'), freed);
  assert.equal(officeMyDeskWithoutLook(mine, 'wheels'), mine);
  assert.equal(officeMyDeskWithoutLook({ items: [], look: {} }, 'screens').look !== undefined, true, 'an empty choice is left as it is');
  // only that one option goes; the rest stay, written in the same order as ever
  assert.deepEqual(officeMyDeskWithoutLook({ items: [], look: { screens: 3, wheels: 1 } }, 'screens'), { items: [], look: { wheels: 1 } });
  // and it is not written to the file afterwards
  assert.equal('look' in (officeDecoToSaved({ layout: DEFAULT_OFFICE_LAYOUT, mySeat: null }, freed).myDesk ?? {}), false);
  // the store: told once, saved once, and silent when there is nothing to take away
  const kept: OfficeMyDesk[] = [];
  let told = 0;
  const store = new OfficeDeskStore({ initial: mine, onCommit: (next) => kept.push(next) });
  store.subscribe(() => { told += 1; });
  store.dropLook('screens');
  assert.deepEqual([store.getState(), kept.length, told], [{ items: mine.items }, 1, 1]);
  store.dropLook('screens');
  assert.deepEqual([kept.length, told], [1, 1]);
  // my own panel still works as before: choosing there lies over the layout again
  store.setScreens(two, 0);
  assert.deepEqual(store.getState().look, { screens: 0 });
  assert.deepEqual(officeMyDeskWithScreens(store.getState(), two, 2), { items: mine.items });
});

test('the decorating panel lets go of my own monitors only for my desk, and only when an option of a standing piece is chosen', () => {
  const panel = text('../src/features/office/ui/OfficeDecoPanel.tsx'), view = text('../src/features/office/OfficeView.tsx');
  assert.match(view, /<OfficeDecoPanel store=\{store\} art=\{art as OfficeArtStore\} desk=\{desk\} note=\{note\}/, 'the screen hands the panel what is on my desk');
  // my desk: a piece that stands (not one being put down), found by my seat with the map of the rooms
  assert.match(panel, /const isMyDesk = !!desk && !!selected && !edit\.place && officeMyDeskOf\(deco\.layout\.props, deco\.mySeat, store\.getGrid\(\)\)\?\.id === selected\.id;/);
  assert.match(panel, /const pickOption = \(key: string, value: number\) => \{\n\s*store\.setOption\(key, value\);\n\s*if \(desk && isMyDesk\) desk\.dropLook\(key\);\n\s*\};/);
  assert.match(panel, /onPick=\{\(value\) => pickOption\(option\.key, value\)\}/);
  // and the row shows what the desk shows: for my desk, my own choice counted in — the row and the desk never say two things
  assert.match(panel, /const myDesk = useSyncExternalStore\(desk \? desk\.subscribe : NO_DESK_WATCH, desk \? desk\.getState : NO_DESK\);/);
  assert.match(panel, /officePropOption\(isMyDesk \? \{ kind: selected\.kind, look: officeMyDeskLook\(selected, myDesk\) \} : selected, key\)/);
  assert.equal(officePropOption({ kind: 'desk', look: officeMyDeskLook(desk('a', 2, 2), { items: [], look: { screens: 3 } }) }, 'screens'), 3);
  assert.equal(officePropOption({ kind: 'desk', look: officeMyDeskLook(desk('a', 2, 2, { look: { screens: 2 } }), { items: [] }) }, 'screens'), 2);
  assert.equal((panel.match(/store\.setOption\(/g) ?? []).length, 1, 'no other way to choose an option from this panel');
  assert.equal((panel.match(/dropLook\(/g) ?? []).length, 1);
  // what that condition says, in the rules: my desk is found by my seat — another desk, or no seat, is not it
  const props = [desk('a', 2, 2), chair('ca', 2, 3), desk('b', 8, 2), chair('cb', 8, 3)];
  assert.equal(officeMyDeskOf(props, 'ca')?.id, 'a');
  assert.notEqual(officeMyDeskOf(props, 'ca')?.id, 'b');
  assert.equal(officeMyDeskOf(props, null), null);
  // the layout's own change still goes through the decorating store (one step of undo); mine is not part of that step
  const store = new OfficeDecoStore({ initial: { layout: { ...DEFAULT_OFFICE_LAYOUT, props }, mySeat: 'ca' }, canEdit: true });
  store.setOn(true);
  store.setTool('prop');
  store.pointerDown({ x: 3, z: 2.5 }); store.pointerUp();
  assert.equal(store.getState().edit.selectedId, 'a');
  store.setOption('screens', 2);
  assert.deepEqual(store.getState().deco.layout.props.find((prop) => prop.id === 'a')?.look, { screens: 2 });
});
