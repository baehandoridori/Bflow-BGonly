import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp } from '../src/shared/officeLayout.ts';
import { officeCameraFocus, officeFocusShowing, officeScreenPoint } from '../src/features/office/domain/officeCamera.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import {
  OFFICE_DECO_DRAW_PANEL, OFFICE_DECO_PANEL, OFFICE_PANEL_BOARD, OFFICE_PANEL_CAP, OFFICE_PANEL_FOUR_MIN, OFFICE_PANEL_GRIP_SLOP, OFFICE_PANEL_SIZE_DEFAULT,
  officePanelBoardUnder, officePanelCanWiden, officePanelDragWidth, officePanelFit, officePanelGripMoved, officePanelMaxWidth, officePanelSizeDragged, officePanelSizeToggled, officePanelThumbScale,
  officePanelWidth, parseOfficePanelSize,
} from '../src/features/office/domain/officePanelSize.ts';
import { officeTurnBounds, officeTurnPoint } from '../src/features/office/domain/officeTurn.ts';
import type { OfficeTurn } from '../src/features/office/domain/officeTurn.ts';
import { officePanelSizeFromPrefs, saveOfficePanelSize } from '../src/features/office/officePanelPrefs.ts';

// Round 4, piece 4-3: the decorating panel on the right can be seen bigger — one button in its head ('normal ↔ big') and a grip on
// its left edge to drag the width. Big is not just wider: cells, sample pictures and text grow with it.
// The width rules are pure functions (domain/officePanelSize.ts); the size is remembered in this PC's settings (officePanelPrefs.ts).

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = () => read('../src/features/office/office.css');
/** The new block in office.css: from its heading to the next section heading. */
const sizeBlock = () => {
  const text = css();
  const from = text.indexOf('── 패널 크게 보기');
  assert.ok(from > 0, 'the block is there');
  const to = text.indexOf('── 보드와 내 자리', from);
  assert.ok(to > from, 'it ends where the next section begins');
  return text.slice(from, to);
};

// ── the width rules ──

test('a saved panel size that is missing or odd reads as the normal size, and a width out of range is read as the nearest end', () => {
  const normal = { wide: false, width: 480 };
  assert.deepEqual(OFFICE_PANEL_SIZE_DEFAULT, normal);
  for (const odd of [undefined, null, 'wide', 3, true, [], [true, 500]]) assert.deepEqual(parseOfficePanelSize(odd), normal, JSON.stringify(odd) ?? 'undefined');
  assert.deepEqual(parseOfficePanelSize({}), normal);
  // big only when it was saved as exactly true
  assert.deepEqual(parseOfficePanelSize({ wide: 'yes', width: 500 }), { wide: false, width: 500 });
  assert.deepEqual(parseOfficePanelSize({ wide: 1, width: 500 }), { wide: false, width: 500 });
  assert.deepEqual(parseOfficePanelSize({ wide: true, width: 500 }), { wide: true, width: 500 });
  // a width that is not a number: the first width
  for (const width of [NaN, Infinity, -Infinity, '500', null, undefined, {}]) assert.deepEqual(parseOfficePanelSize({ wide: true, width }), { wide: true, width: 480 });
  // out of range: the nearest end. Never narrower than the narrowest 'big', never wider than the cap
  assert.deepEqual(parseOfficePanelSize({ wide: true, width: 120 }), { wide: true, width: 400 });
  assert.deepEqual(parseOfficePanelSize({ wide: true, width: -40 }), { wide: true, width: 400 });
  assert.deepEqual(parseOfficePanelSize({ wide: true, width: 9000 }), { wide: true, width: OFFICE_PANEL_CAP });
  assert.deepEqual(parseOfficePanelSize({ wide: true, width: 512.6 }), { wide: true, width: 513 });
  assert.equal(OFFICE_PANEL_CAP, 720);
});

test('the widest the panel may be is half the office screen, and never more than the cap', () => {
  assert.equal(officePanelMaxWidth(1216), 608, 'a 1280 window (the sidebar takes 64)');
  assert.equal(officePanelMaxWidth(1036), 518, 'a 1100 window');
  assert.equal(officePanelMaxWidth(801), 400);
  assert.equal(officePanelMaxWidth(1856), 720, 'a 1920 window: half is 928, the cap holds');
  assert.equal(officePanelMaxWidth(1440), 720);
  assert.equal(officePanelMaxWidth(1439), 719);
  // not measured yet (0) or a broken number: only the cap
  for (const unknown of [0, -5, NaN, Infinity]) assert.equal(officePanelMaxWidth(unknown), 720);
  // the stage keeps at least half at every width
  for (let view = 600; view <= 2600; view += 37) assert.ok(view - officePanelMaxWidth(view) >= view / 2, `view ${view}`);
});

test('a window too narrow for the narrowest big width cannot widen the panel: it shows at the normal width and the remembered size is left alone', () => {
  assert.equal(officePanelCanWiden(800), true);
  assert.equal(officePanelCanWiden(799), false);
  assert.equal(officePanelCanWiden(0), true, 'not measured yet');
  const big = { wide: true, width: 560 };
  assert.equal(officePanelWidth(big, 790), 300);
  assert.equal(officePanelWidth(big, 600), 300);
  assert.deepEqual(big, { wide: true, width: 560 }, 'nothing was written back');
  // the window grows again: big comes back, as far as the window lets it
  assert.equal(officePanelWidth(big, 900), 450);
  assert.equal(officePanelWidth(big, 1216), 560);
});

test('the width shown: normal is the panel\'s own width, big is the remembered width between the narrowest big and what the window gives', () => {
  for (const view of [0, 700, 1216, 1856]) assert.equal(officePanelWidth({ wide: false, width: 640 }, view), 300, `normal at ${view}`);
  assert.equal(officePanelWidth({ wide: true, width: 480 }, 1216), 480);
  assert.equal(officePanelWidth({ wide: true, width: 700 }, 1216), 608, 'held at half the screen');
  assert.equal(officePanelWidth({ wide: true, width: 700 }, 1036), 518, 'the window got narrower: the most it may be shrinks with it');
  assert.equal(officePanelWidth({ wide: true, width: 700 }, 1856), 700);
  assert.equal(officePanelWidth({ wide: true, width: 5000 }, 1856), 720);
  // a remembered width below the narrowest big (an odd value that slipped in) still shows as big, at the narrowest
  assert.equal(officePanelWidth({ wide: true, width: 320 }, 1216), 400);
  assert.equal(officePanelWidth({ wide: true, width: NaN }, 1216), 480);
  // while drawing the panel's normal width is the pixel editor's (380); big is the same remembered width
  assert.equal(officePanelWidth({ wide: false, width: 480 }, 1216, OFFICE_DECO_DRAW_PANEL), 380);
  assert.equal(officePanelWidth({ wide: true, width: 480 }, 1216, OFFICE_DECO_DRAW_PANEL), 480);
  assert.equal(officePanelWidth({ wide: true, width: 480 }, 790, OFFICE_DECO_DRAW_PANEL), 380);
  assert.deepEqual([OFFICE_DECO_PANEL.base, OFFICE_DECO_PANEL.wideMin, OFFICE_DECO_PANEL.wideDefault], [300, 400, 480]);
});

test('dragging the grip: below halfway to the narrowest big it snaps to normal, from there it is big — never a width in between', () => {
  for (const reached of [-200, 0, 180, 300, 320, 349, 349.9]) assert.equal(officePanelDragWidth(reached, 1216), 300, `reached ${reached}`);
  for (const reached of [350, 360, 399, 400]) assert.equal(officePanelDragWidth(reached, 1216), 400, `reached ${reached}`);
  assert.equal(officePanelDragWidth(401.4, 1216), 401);
  assert.equal(officePanelDragWidth(533, 1216), 533);
  assert.equal(officePanelDragWidth(608, 1216), 608);
  assert.equal(officePanelDragWidth(5000, 1216), 608, 'held at half the screen');
  assert.equal(officePanelDragWidth(5000, 1856), 720, 'held at the cap');
  assert.equal(officePanelDragWidth(NaN, 1216), 300);
  // every width a drag can leave is the normal width or a big one
  for (let reached = 0; reached <= 900; reached += 1) {
    const width = officePanelDragWidth(reached, 1216);
    assert.ok(width === 300 || (width >= 400 && width <= 608), `reached ${reached} → ${width}`);
  }
  // a window that cannot widen: the grip does nothing
  for (const reached of [300, 420, 900]) assert.equal(officePanelDragWidth(reached, 790), 300);
  // the pixel editor's panel: normal 380, big from 400
  assert.equal(officePanelDragWidth(389, 1216, OFFICE_DECO_DRAW_PANEL), 380);
  assert.equal(officePanelDragWidth(390, 1216, OFFICE_DECO_DRAW_PANEL), 400);
  assert.equal(officePanelDragWidth(200, 1216, OFFICE_DECO_DRAW_PANEL), 380);
});

test('a press on the grip that shakes by a pixel or two is not a drag: the remembered width stays what it was', () => {
  assert.equal(OFFICE_PANEL_GRIP_SLOP, 3);
  for (const dx of [0, 1, -1, 2, -2, 3, -3]) assert.equal(officePanelGripMoved(dx), false, `${dx}`);
  for (const dx of [4, -4, 60, -300]) assert.equal(officePanelGripMoved(dx), true, `${dx}`);
  // once it is a drag, coming back to where it was pressed is still a drag (the width follows the hand back, exactly)
  for (const dx of [0, 1, -2]) assert.equal(officePanelGripMoved(dx, true), true);
  // the grip asks before it moves anything, and remembers the answer for the rest of that press
  const part = read('../src/features/office/ui/OfficePanelSize.tsx');
  const move = /onPointerMove: \(event\) => \{([\s\S]*?)\n    \},/.exec(part)?.[1] ?? '';
  assert.match(move, /if \(!officePanelGripMoved\(event\.clientX - held\.x, held\.moved\)\) return;\n\s*held\.moved = true;\n[\s\S]*held\.to = officePanelDragWidth\(held\.from \+ \(held\.x - event\.clientX\), viewWidth, spec\);/);
  assert.match(part, /drag\.current = \{ x: event\.clientX, from: shown, to: shown, moved: false \};/);
});

test('letting go of the grip and pressing the button: a drag to normal keeps the remembered big width, the button only flips big on and off', () => {
  assert.deepEqual(officePanelSizeDragged({ wide: false, width: 480 }, 540), { wide: true, width: 540 });
  assert.deepEqual(officePanelSizeDragged({ wide: true, width: 540 }, 300), { wide: false, width: 540 });
  assert.deepEqual(officePanelSizeDragged({ wide: true, width: 540 }, 400), { wide: true, width: 400 });
  // while drawing, letting go at the editor's own width is normal too
  assert.deepEqual(officePanelSizeDragged({ wide: true, width: 540 }, 380, OFFICE_DECO_DRAW_PANEL), { wide: false, width: 540 });
  assert.deepEqual(officePanelSizeDragged({ wide: false, width: 540 }, 400, OFFICE_DECO_DRAW_PANEL), { wide: true, width: 400 });
  const size = { wide: false, width: 540 };
  assert.deepEqual(officePanelSizeToggled(size), { wide: true, width: 540 });
  assert.deepEqual(officePanelSizeToggled(officePanelSizeToggled(size)), size);
  assert.deepEqual(size, { wide: false, width: 540 }, 'the size passed in is not changed');
});

test('big is not just wider: wider than normal always means the roomy layout, with four-across choices and a bigger drawing board as the width allows', () => {
  assert.deepEqual(officePanelFit(300), { roomy: false, four: false, board: { w: 256, h: 384 } });
  assert.deepEqual(officePanelFit(NaN), { roomy: false, four: false, board: { w: 256, h: 384 } });
  assert.deepEqual(OFFICE_PANEL_BOARD, { w: 256, h: 384 });
  assert.deepEqual(officePanelFit(400), { roomy: true, four: false, board: { w: 264, h: 396 } });
  assert.equal(officePanelFit(OFFICE_PANEL_FOUR_MIN - 1).four, false);
  assert.equal(officePanelFit(OFFICE_PANEL_FOUR_MIN).four, true);
  assert.deepEqual(officePanelFit(480), { roomy: true, four: true, board: { w: 344, h: 516 } });
  assert.deepEqual(officePanelFit(720), { roomy: true, four: true, board: { w: 560, h: 528 } });
  // every width the panel can have: normal ⇔ not roomy, and the board never smaller than it was
  for (let width = 300; width <= 720; width += 1) {
    const fit = officePanelFit(width);
    assert.equal(fit.roomy, width > 300, `width ${width}`);
    assert.ok(fit.board.w >= 256 && fit.board.h >= 384 && fit.board.w + 136 <= Math.max(width, 392), `width ${width}`);
  }
  // while drawing, the editor's own width (380) is still the normal layout
  assert.equal(officePanelFit(380, OFFICE_DECO_DRAW_PANEL).roomy, false);
  assert.deepEqual(officePanelFit(380, OFFICE_DECO_DRAW_PANEL).board, { w: 256, h: 384 });
  assert.equal(officePanelFit(400, OFFICE_DECO_DRAW_PANEL).roomy, true);
});

test('the bigger drawing board stays within the window: it grows as far as the screen height leaves room, and is never smaller than the normal board', () => {
  // a 720 window: the office screen is 664 high, so a 560 panel does not push the board below the fold
  assert.deepEqual(officePanelFit(560, OFFICE_DECO_DRAW_PANEL, 664).board, { w: 424, h: 494 });
  // a tall window: the cap again
  assert.deepEqual(officePanelFit(560, OFFICE_DECO_DRAW_PANEL, 1024).board, { w: 424, h: 528 });
  // a low window, and a height that is not known yet or broken
  assert.deepEqual(officePanelFit(560, OFFICE_DECO_DRAW_PANEL, 480).board, { w: 424, h: 384 });
  for (const unknown of [0, -10, NaN, Infinity]) assert.deepEqual(officePanelFit(560, OFFICE_DECO_DRAW_PANEL, unknown).board, { w: 424, h: 528 }, String(unknown));
  // while a floor tile is drawn, its laid-out preview stands above the board: the board gives way by that much, never below the normal height
  const board = officePanelFit(600, OFFICE_DECO_DRAW_PANEL, 664).board;
  assert.deepEqual(board, { w: 464, h: 494 });
  assert.deepEqual(officePanelBoardUnder(board, 104), { w: 464, h: 390 });
  assert.deepEqual(officePanelBoardUnder(board, 400), { w: 464, h: 384 });
  assert.equal(officePanelBoardUnder(board, 0), board);
  assert.deepEqual(officePanelBoardUnder(OFFICE_PANEL_BOARD, 104), { w: 256, h: 384 }, 'the normal size is as it was');
  // the normal size does not look at the height
  assert.deepEqual(officePanelFit(300, OFFICE_DECO_PANEL, 400).board, { w: 256, h: 384 });
  assert.match(read('../src/features/office/ui/OfficePanelSize.tsx'), /officePanelFit\(width, spec, viewHeight\), \[width, spec, viewHeight\]/);
});

test('sample pictures grow by whole steps so the dots stay even: 2x → 3x, 1x → 2x, a picture shown at half size → 1x', () => {
  assert.equal(officePanelThumbScale(2, false), 2);
  assert.equal(officePanelThumbScale(1, false), 1);
  assert.equal(officePanelThumbScale(0.5, false), 0.5, 'normal: as it was');
  assert.equal(officePanelThumbScale(2, true), 3);
  assert.equal(officePanelThumbScale(1, true), 2);
  assert.equal(officePanelThumbScale(0.5, true), 1);
  for (const normal of [0.5, 1, 2, 3]) {
    const big = officePanelThumbScale(normal, true);
    assert.ok(Number.isInteger(big) && big > normal, `${normal} → ${big}`);
  }
});

// ── remembered on this PC ──

test('the panel size is read from this PC\'s settings as normal unless one was saved, and saving it keeps every other setting', async () => {
  const normal = { wide: false, width: 480 };
  assert.deepEqual(officePanelSizeFromPrefs(null), normal);
  assert.deepEqual(officePanelSizeFromPrefs(undefined), normal);
  assert.deepEqual(officePanelSizeFromPrefs({}), normal);
  for (const odd of ['big', 3, true, [], { deco: 'big' }, { deco: [] }, { other: { wide: true, width: 600 } }]) assert.deepEqual(officePanelSizeFromPrefs({ officePanelSize: odd }), normal, JSON.stringify(odd));
  assert.deepEqual(officePanelSizeFromPrefs({ officePanelSize: { deco: { wide: true, width: 560 } } }), { wide: true, width: 560 });
  assert.deepEqual(officePanelSizeFromPrefs({ officePanelSize: { deco: { wide: true, width: 90000 } } }), { wide: true, width: 720 });
  assert.deepEqual(officePanelSizeFromPrefs({ officePanelSize: { deco: { wide: false, width: 'x' } } }), normal);

  const before = { theme: 'dark', motionLevel: 'lite', officeView: { tilt: 50, fov: 0 }, officeSeatNames: true };
  let file: Record<string, unknown> | null = { ...before };
  let saves = 0;
  const save = async (prefs: Record<string, unknown>) => { file = prefs; saves += 1; return true; };
  const bridge = { load: async () => file, save };
  assert.equal(await saveOfficePanelSize(bridge, 'deco', { wide: true, width: 540 }, true), true);
  assert.deepEqual(file, { ...before, officePanelSize: { deco: { wide: true, width: 540 } } });
  // back to normal with a width that was dragged: the width is still remembered
  assert.equal(await saveOfficePanelSize(bridge, 'deco', { wide: false, width: 540 }, true), true);
  assert.deepEqual(file, { ...before, officePanelSize: { deco: { wide: false, width: 540 } } });
  // what is written went through the same reading rules (a width out of range is the nearest end)
  assert.equal(await saveOfficePanelSize(bridge, 'deco', { wide: true, width: 5000 }, true), true);
  assert.deepEqual(file!.officePanelSize, { deco: { wide: true, width: 720 } });
  // exactly the first size again: the entry goes away, and the file is letter for letter what it was before the panel was ever resized
  assert.equal(await saveOfficePanelSize(bridge, 'deco', { wide: false, width: 480 }, true), true);
  assert.deepEqual(file, before);
  assert.equal(JSON.stringify(file), JSON.stringify(before));
  assert.equal(saves, 4);
  // the first size when nothing was saved: nothing to write, so the file is not written at all
  assert.equal(await saveOfficePanelSize(bridge, 'deco', { wide: false, width: 480 }, true), true);
  assert.equal(saves, 4);
  assert.equal(await saveOfficePanelSize({ load: async () => null, save }, 'deco', { wide: false, width: 480 }, false), true);
  assert.equal(saves, 4, 'a PC with no settings file does not get an empty one');
});

test('saving the panel size does not overwrite a settings file that was there and cannot be read this once', async () => {
  const before = { theme: 'dark', officeView: { tilt: 50, fov: 0 }, officePanelSize: { deco: { wide: true, width: 500 } } };
  let file: Record<string, unknown> | null = { ...before };
  let saves = 0;
  const save = async (prefs: Record<string, unknown>) => { file = prefs; saves += 1; return true; };
  // the file was read when the office opened, and this once it is not: nothing is written, and the caller is told
  const kept = file;
  assert.equal(await saveOfficePanelSize({ load: async () => null, save }, 'deco', { wide: true, width: 600 }, true), false);
  assert.deepEqual([file, saves], [kept, 0], 'the other settings are still there');
  assert.equal(await saveOfficePanelSize({ load: async () => { throw new Error('no'); }, save }, 'deco', { wide: true, width: 600 }, true), false);
  assert.equal(saves, 0);
  // a write that fails says so
  assert.equal(await saveOfficePanelSize({ load: async () => file, save: async () => false }, 'deco', { wide: true, width: 600 }, true), false);
  assert.equal(await saveOfficePanelSize({ load: async () => file, save: async () => { throw new Error('no'); } }, 'deco', { wide: true, width: 600 }, true), false);
  // a PC that never had the file gets one with just this
  file = null;
  assert.equal(await saveOfficePanelSize({ load: async () => null, save }, 'deco', { wide: true, width: 600 }, false), true);
  assert.deepEqual(file, { officePanelSize: { deco: { wide: true, width: 600 } } });
  // another panel's entry (one a later version may add) is kept, also when this panel goes back to its first size
  file = { theme: 'dark', officePanelSize: { char: { wide: true, width: 520 }, deco: { wide: true, width: 600 } } };
  assert.equal(await saveOfficePanelSize({ load: async () => file, save }, 'deco', { wide: false, width: 480 }, true), true);
  assert.deepEqual(file, { theme: 'dark', officePanelSize: { char: { wide: true, width: 520 } } });
  // an entry of an odd shape is replaced, not spread into
  file = { theme: 'dark', officePanelSize: 'big' };
  assert.equal(await saveOfficePanelSize({ load: async () => file, save }, 'deco', { wide: true, width: 444 }, true), true);
  assert.deepEqual(file, { theme: 'dark', officePanelSize: { deco: { wide: true, width: 444 } } });
});

test('the character panel remembers its own size beside 꾸미기 (char, from v1.169.0), with its own first size', async () => {
  // its first size is its own (560 when widened), not 꾸미기's 480
  assert.deepEqual(officePanelSizeFromPrefs(null, 'char'), { wide: false, width: 560 });
  assert.deepEqual(officePanelSizeFromPrefs({ officePanelSize: { deco: { wide: true, width: 600 } } }, 'char'), { wide: false, width: 560 }, 'the other panel is not read for it');
  assert.deepEqual(officePanelSizeFromPrefs({ officePanelSize: { char: { wide: true, width: 600 } } }, 'char'), { wide: true, width: 600 });
  // below its own wide start a width is the nearest end (520), not 꾸미기's 400
  assert.deepEqual(officePanelSizeFromPrefs({ officePanelSize: { char: { wide: true, width: 410 } } }, 'char'), { wide: true, width: 520 });
  // saving it keeps every other setting and 꾸미기's size, and going back to its first size takes only its entry away
  const before = { theme: 'dark', officeView: { tilt: 50, fov: 0 }, officePanelSize: { deco: { wide: true, width: 600 } } };
  let file: Record<string, unknown> | null = { ...before };
  const bridge = { load: async () => file, save: async (prefs: Record<string, unknown>) => { file = prefs; return true; } };
  assert.equal(await saveOfficePanelSize(bridge, 'char', { wide: true, width: 640 }, true), true);
  assert.deepEqual(file, { ...before, officePanelSize: { deco: { wide: true, width: 600 }, char: { wide: true, width: 640 } } });
  assert.equal(await saveOfficePanelSize(bridge, 'char', { wide: false, width: 560 }, true), true);
  assert.deepEqual(file, before);
  // the panel takes its spec from the same place the settings read it, and has the same widen button as 꾸미기
  const panel = read('../src/features/office/ui/OfficeCharPanel.tsx');
  assert.match(panel, /import \{ OFFICE_CHAR_PANEL \} from '\.\.\/domain\/officePanelSize';/);
  assert.match(panel, /<DecoHead id="office-char-title" title="내 캐릭터" onClose=\{onClose\}><OfficePanelSizeButton sizing=\{sizing\} \/><\/DecoHead>/);
});

test('two quick changes are written one after the other: the last one is what stays, even when the first write is slow', async () => {
  const before = { theme: 'dark', officeSeatNames: true };
  let file: Record<string, unknown> = { ...before };
  const order: string[] = [];
  const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  let slow = 30;
  const bridge = {
    load: async () => { order.push('load'); return file; },
    // the first write takes longer than the second
    save: async (prefs: Record<string, unknown>) => { const wait = slow; slow = 0; await later(wait); file = prefs; order.push('save'); return true; },
  };
  // the button pressed twice: big, and back to normal before the first write is done
  const answers = await Promise.all([
    saveOfficePanelSize(bridge, 'deco', { wide: true, width: 480 }, true),
    saveOfficePanelSize(bridge, 'deco', { wide: false, width: 480 }, true),
  ]);
  assert.deepEqual(answers, [true, true]);
  assert.deepEqual(file, before, 'the panel was left at normal, so nothing says big');
  assert.deepEqual(order, ['load', 'save', 'load', 'save']);
  // a write that fails does not hold up the next one
  slow = 0;
  const broken = { load: async () => { throw new Error('no'); }, save: bridge.save };
  const [bad, good] = await Promise.all([saveOfficePanelSize(broken, 'deco', { wide: true, width: 500 }, true), saveOfficePanelSize(bridge, 'deco', { wide: true, width: 520 }, true)]);
  assert.deepEqual([bad, good], [false, true]);
  assert.deepEqual(file, { ...before, officePanelSize: { deco: { wide: true, width: 520 } } });
});

// ── wired into the screen ──

test('the decorating panel has a head with the "see it bigger" button and a grip on its left edge, in both of its faces', () => {
  const panel = read('../src/features/office/ui/OfficeDecoPanel.tsx');
  // the head: the name and the button. No close button here — 'done decorating' at the top right closes the panel.
  assert.match(panel, /<DecoHead id="office-deco-title" title="꾸미기"><OfficePanelSizeButton sizing=\{sizing\} \/><\/DecoHead>\n\s*<DecoGroup id="office-deco-tool" title="도구">/);
  // the grip stands right before the panel, in the list face and in the drawing face
  assert.equal(panel.match(/<OfficePanelGrip sizing=\{sizing\} \/>\n\s*<aside className=\{sizing\.className\('office-deco(?: office-deco--wide)?'\)\} style=\{sizing\.style\} aria-label="꾸미기">/g)?.length, 2);
  assert.equal(panel.match(/<aside /g)?.length, 2, 'no panel face without the grip');
  // while drawing, the button sits in the editor's head and the panel's normal width is the editor's
  assert.match(panel, /tools=\{<OfficePanelSizeButton sizing=\{sizing\} \/>\}/);
  assert.match(panel, /useOfficePanelSizing\(\{ size, onSize, spec: drawing \? OFFICE_DECO_DRAW_PANEL : OFFICE_DECO_PANEL \}\)/);
  const artSection = read('../src/features/office/ui/OfficeArtSection.tsx');
  assert.match(artSection, /<\/h2>\n\s*\{tools\}\n\s*<button type="button" className="office-deco-btn" onClick=\{\(\) => finish\(false\)\}>/);
  assert.match(artSection, /<OfficePixelPane editor=\{editor\} art=\{art\} boardMax=\{officePanelBoardUnder\(board, tileFor \? officeTilePreviewHeight\(piece\.pixels\) : 0\)\} /);
  // the keys list says how
  assert.match(panel, /<dt>패널 크기<\/dt><dd>&lsquo;크게 보기&rsquo; · 왼쪽 가장자리 끌기<\/dd>/);
  // the screen hands the remembered size in, and hears a change once
  const view = read('../src/features/office/OfficeView.tsx');
  assert.match(view, /<OfficeDecoPanel store=\{store\}[^\n]* size=\{decoSize\} onSize=\{changeDecoSize\} \/>\}/);
  assert.match(view, /if \(!decoSizeTouched\.current\) setDecoSize\(officePanelSizeFromPrefs\(prefs\)\);/);
  assert.match(view, /void saveOfficePanelSize\(\{ load: loadPreferences, save: savePreferences \}, 'deco', next, prefsExisted\.current\)\.then\(\(ok\) => \{\n\s*if \(ok\) prefsExisted\.current = true;\n\s*else say\('패널 크기를 저장하지 못했어요\. 다음에 열면 예전 크기로 보여요\.'\);/);
  // a size that could not be written is said where the eye is while decorating: the notice goes before the line about the last thing done
  assert.match(view, /\(editing\n\s*\? <p className="office-hint" role="status">\{notice \|\| edit\?\.message \|\| OFFICE_TOOL_HINTS\[/);
  // the settings file knows the entry
  assert.match(read('../src/services/settingsService.ts'), /officePanelSize\?: \{ deco\?: \{ wide: boolean; width: number \}; char\?: \{ wide: boolean; width: number \} \};/);
});

test('the grip takes the left mouse button only, tells the screen once on release, and neither it nor the button uses a timer or takes the focus', () => {
  const part = read('../src/features/office/ui/OfficePanelSize.tsx');
  // right and middle buttons and the wheel belong to the stage's view controls: the grip does not start on them
  assert.match(part, /onPointerDown: \(event\) => \{\n[^\n]*\n\s*if \(event\.button !== 0 \|\| !canWiden\) return;/);
  assert.doesNotMatch(part, /onWheel|onContextMenu|onAuxClick/);
  // the press itself is not swallowed (the app's tooltip closes on mousedown — it would hang over the panel for the whole drag); the focus is held on mousedown
  const down = /onPointerDown: \(event\) => \{([\s\S]*?)\n    \},/.exec(part)?.[1] ?? '';
  assert.match(down, /setPointerCapture\(event\.pointerId\)/);
  assert.doesNotMatch(down, /preventDefault/);
  assert.match(part, /onMouseDown: \(event\) => event\.preventDefault\(\),/);
  // the left button is already up (the release was missed): the drag ends instead of following the mouse
  assert.match(part, /if \(\(event\.buttons & 1\) === 0\) \{ finish\(true\); return; \}\n[\s\S]*?held\.to = officePanelDragWidth\(/);
  // while dragging only the width on screen changes; the one call out is on release, and only when the width really changed
  const move = /onPointerMove: \(event\) => \{([\s\S]*?)\n    \},/.exec(part)?.[1] ?? '';
  assert.match(move, /setDragWidth\(held\.to\);/);
  assert.doesNotMatch(move, /onSize\(/);
  assert.match(part, /if \(commit && held\.to !== held\.from\) onSize\(officePanelSizeDragged\(size, held\.to, spec\)\);/);
  assert.match(part, /onPointerUp: \(\) => finish\(true\),/);
  assert.match(part, /onPointerCancel: \(\) => finish\(false\),/);
  assert.match(part, /onDoubleClick: \(\) => \{ if \(shown > spec\.base\) \{ holdView\(\); onSize\(\{ wide: false, width: size\.width \}\); \} \},/);
  // what was at the top of a scrolled panel stays at the same height while the lists above it re-flow (grip, double click and button alike)
  assert.equal(part.match(/holdView\(\);/g)?.length, 3);
  assert.match(part, /panel\.scrollTop \+= held\.el\.getBoundingClientRect\(\)\.top - held\.top;\n[^\n]*\n\s*\}, \[width\]\);/);
  // no timers, no frame loop: the width is measured again only when the office screen is resized
  assert.doesNotMatch(part, /setTimeout|setInterval|requestAnimationFrame/);
  assert.equal(part.match(/new ResizeObserver\(/g)?.length, 1);
  // the button: pressed = big, dimmed (not disabled) when the window is too narrow, and a mouse press does not move the focus off the stage
  const button = /export function OfficePanelSizeButton[\s\S]*$/.exec(part)?.[0] ?? '';
  assert.match(button, /aria-pressed=\{sizing\.wide\} aria-disabled=\{!sizing\.canWiden\}/);
  assert.doesNotMatch(button, /\sdisabled[=\s>]/);
  assert.match(button, /onMouseDown=\{\(event\) => event\.preventDefault\(\)\}\n\s*onClick=\{sizing\.toggle\}/);
  assert.match(button, />\n\s*크게 보기\n\s*<\/button>/);
  // the grip is for the mouse; the button does the same for the keyboard and screen readers
  assert.match(part, /className="office-panel-grip" [^\n]*aria-hidden="true">/);
});

test('the stage is drawn again right where its size changed: dragging the panel does not blink an empty stage', () => {
  // resizing the canvas wipes it; waiting for the next turn of the loop would put one empty picture on the screen for every step of the drag
  const stage = read('../src/features/office/render/OfficeStage.ts');
  const resize = /private resize\(entry\?: ResizeObserverEntry\): void \{([\s\S]*?)\n  \}\n/.exec(stage)?.[1] ?? '';
  assert.match(resize, /if \(deviceW === this\.deviceW && deviceH === this\.deviceH\) return;[\s\S]*this\.applyView\(\);[\s\S]*if \(this\.loop\) this\.onFrame\(performance\.now\(\), \{ dtMs: 0, realDtMs: 0, time: 0, scale: 0 \}\);\s*$/);
});

// ── the picked piece stays on the stage while the panel grows ──

const ROOM = { x0: 0, z0: 0, x1: 16, z1: 11 };
/** Half the height of the stage in cells, and its shape, for a stage of this size (screen dots) drawn at 2x. */
const stageOf = (w: number, h = 664) => ({ half: h / 2 / 64, aspect: w / h });
type Box = { x0: number; z0: number; x1: number; z1: number };
/** The four corners of a box on the floor as the screen shows them (-1..1 is on the screen), looking at `focus` with the view turned. */
function corners(focus: { x: number; z: number }, box: Box, half: number, aspect: number, tilt = 50, fov = 26, turn: OfficeTurn = 0) {
  const seen = officeTurnBounds(turn, box), at = officeTurnPoint(turn, focus.x, focus.z);
  return [[seen.x0, seen.z0], [seen.x1, seen.z0], [seen.x0, seen.z1], [seen.x1, seen.z1]]
    .map(([x, z]) => officeScreenPoint({ dx: x - at.x, y: 0, dz: z - at.z }, half, aspect, tilt, fov) ?? { u: 9, v: 9 });
}
const onStage = (points: Array<{ u: number; v: number }>) => points.every((point) => Math.abs(point.u) <= 1 + 1e-9 && Math.abs(point.v) <= 1 + 1e-9);

test('a picked chair at the right edge of the stage: when the panel takes part of the stage, the view moves over just enough to keep it', () => {
  // what was found: a 1280 window, the character in the middle of the room, a chair near the right end — with the panel at 608 the chair was gone
  const me = { x: 7.5, z: 8.5 }, chair: Box = { x0: 13.5, z0: 5.5, x1: 14.5, z1: 6.5 };
  const look = (panel: number) => { const { half, aspect } = stageOf(1216 - panel); return { half, aspect, base: officeCameraFocus(ROOM, me, half, aspect) }; };
  const normal = look(300), big = look(480), most = look(608);
  assert.ok(onStage(corners(normal.base, chair, normal.half, normal.aspect)), 'it was on the stage at the normal width');
  for (const view of [big, most]) {
    assert.equal(onStage(corners(view.base, chair, view.half, view.aspect)), false, 'following only the character loses it');
    const at = officeFocusShowing(view.base, chair, view.half, view.aspect);
    assert.ok(onStage(corners(at, chair, view.half, view.aspect)));
    assert.equal(at.z, view.base.z, 'only sideways');
    // no further than needed: its far edge ends up 0.6 of a cell inside the stage, and the character is still there
    const right = Math.max(...corners(at, chair, view.half, view.aspect).map((point) => point.u)), cell = corners(at, { ...chair, x1: chair.x1 + 0.6 }, view.half, view.aspect)[3].u;
    assert.ok(right < 1 && Math.abs(cell - 1) < 1e-9, `${right} ${cell}`);
    assert.ok(onStage(corners(at, { x0: me.x - 0.3, z0: me.z - 0.3, x1: me.x + 0.3, z1: me.z + 0.3 }, view.half, view.aspect)));
  }
  // it is on the stage already: nothing moves (so going back to the normal width goes back to the very same view)
  assert.deepEqual(officeFocusShowing(normal.base, chair, normal.half, normal.aspect), normal.base);
  // dragging the width: the view never jumps — a dot of panel moves it by a dot at the most
  let last = officeFocusShowing(normal.base, chair, normal.half, normal.aspect);
  for (let panel = 301; panel <= 720; panel += 1) {
    const view = look(panel), at = officeFocusShowing(view.base, chair, view.half, view.aspect);
    assert.ok(at.x >= last.x - 1e-9 && at.x - last.x <= 1.1 / 64, `panel ${panel}: ${last.x} → ${at.x}`);
    assert.ok(onStage(corners(at, chair, view.half, view.aspect)), `panel ${panel}`);
    last = at;
  }
});

test('the picked piece is kept from whichever way the office is looked at, at any tilt; a pick bigger than the stage does not drag the view past itself', () => {
  for (const turn of [0, 1, 2, 3] as OfficeTurn[]) {
    for (const [tilt, fov] of [[50, 26], [62, 0], [40, 46], [30, 60], [80, 20]]) {
      for (const panel of [300, 480, 608, 720]) {
        const { half, aspect } = stageOf(1216 - panel);
        for (const me of [{ x: 1, z: 1 }, { x: 8, z: 5 }, { x: 15, z: 10 }]) {
          const base = officeCameraFocus(ROOM, me, half, aspect, tilt, fov, turn);
          for (const box of [{ x0: 15, z0: 0, x1: 16, z1: 1 }, { x0: 0, z0: 10, x1: 2, z1: 11 }, { x0: 7, z0: 4, x1: 9, z1: 5 }, { x0: 16, z0: 3, x1: 16, z1: 5 }]) {
            const at = officeFocusShowing(base, box, half, aspect, tilt, fov, turn), label = JSON.stringify({ turn, tilt, fov, panel, me, box });
            assert.ok(onStage(corners(at, box, half, aspect, tilt, fov, turn)), label);
            if (onStage(corners(base, box, half, aspect, tilt, fov, turn))) assert.ok(Math.hypot(at.x - base.x, at.z - base.z) < 1e-9, `${label} moved for nothing`);
          }
        }
      }
    }
  }
  // everything in the room picked (Ctrl+A) on a stage that shows only part of it: any view inside the pick is fine, so nothing moves
  const { half, aspect } = stageOf(608), base = officeCameraFocus(ROOM, { x: 8, z: 6 }, half, aspect);
  assert.deepEqual(officeFocusShowing(base, ROOM, half, aspect), base);
});

test('what counts as picked: one piece, the box around several, a wall piece, a painted stretch of wall — not the thing being placed, and nothing when decorating is off', () => {
  const P = (id: string, kind: string, x: number, z: number): OfficeProp => ({ id, kind, x, z, rot: 0 });
  const layout: OfficeLayout = { ...DEFAULT_OFFICE_LAYOUT, props: [P('a', 'desk', 2, 2), P('b', 'chair', 2.5, 3), P('c', 'chair', 12, 8)] };
  const store = new OfficeDecoStore({ initial: { layout, mySeat: null }, canEdit: true });
  assert.equal(store.getPickedBox(), null);
  store.setOn(true);
  assert.equal(store.getPickedBox(), null, 'nothing picked yet');
  const press = (x: number, z: number, add = false) => { store.pointerDown({ x, z }, { add }); store.pointerUp(); };
  press(12.5, 8.5);
  assert.deepEqual(store.getPickedBox(), { x0: 12, z0: 8, x1: 13, z1: 9 });
  press(3, 2.5, true);
  assert.equal(store.getState().picked.length, 2);
  assert.deepEqual(store.getPickedBox(), { x0: 2, z0: 2, x1: 13, z1: 9 });
  // about to put a chair down: what follows the mouse is not picked
  store.choose('chair');
  store.pointerMove({ x: 6, z: 6 });
  assert.equal(store.getPickedBox(), null);
  // the wall tool: the wall piece that is picked (a line on the floor), not the wall under the mouse
  store.setTool('wall');
  store.pointerMove({ x: 1.5, z: 0.1 });
  assert.equal(store.getPickedBox(), null);
  const item = layout.wallItems.find((found) => found.side === 'N')!, middle = (item.from + item.to) / 2;
  press(middle, item.line + 0.1);
  assert.equal(store.getState().edit.wallId, item.id);
  assert.deepEqual(store.getPickedBox(), { x0: item.from, z0: item.line, x1: item.to, z1: item.line });
  // a stretch of wall that was just painted (the west wall: a line the other way)
  store.setWallMode('skin');
  assert.equal(store.getPickedBox(), null);
  store.chooseSkin('glass');
  store.pointerDown({ x: 0.3, z: 3.5 }); store.pointerMove({ x: 0.3, z: 6.5 });
  store.pointerUp();
  const span = store.getState().edit.skinSpan!;
  assert.deepEqual([span.dir, span.line, span.from, span.to], ['v', 0, 3, 7]);
  assert.deepEqual(store.getPickedBox(), { x0: 0, z0: 3, x1: 0, z1: 7 });
  store.setOn(false);
  assert.equal(store.getPickedBox(), null);
});

test('the stage keeps the picked piece in view when its own size changes, and goes back to following the character on the first step', () => {
  const stage = read('../src/features/office/render/OfficeStage.ts');
  // judged from the last picture drawn, before the new size is taken over — and drawn in the new place in the same turn (no slide)
  assert.match(stage, /if \(deviceW === this\.deviceW && deviceH === this\.deviceH\) return;\n\s*this\.keepPicked\(\);\n\s*this\.deviceW = deviceW; this\.deviceH = deviceH;\n\s*this\.applyView\(\);/);
  const keep = /private keepPicked\(\): void \{([\s\S]*?)\n  \}\n/.exec(stage)?.[1] ?? '';
  assert.match(keep, /const box = this\.view \? this\.deco\.getPickedBox\(\) : null;/);
  assert.match(keep, /project\(this\.camera\); return Math\.abs\(at\.x\) <= 1 && Math\.abs\(at\.y\) <= 1; \}\)\) this\.kept = box;/, 'only a piece that is seen now');
  assert.match(keep, /if \(this\.kept\) this\.snapCamera = true;\s*$/);
  // both ways a view is worked out (settled, and half way through a turn) keep it, and only while there is something to keep
  assert.match(stage, /const kept = this\.kept, showing = \([^)]*\) => \(kept \? officeFocusShowing\(at, kept, halfHeight, aspect, turned\.tilt, turned\.fov, officeTurn\(way\)\) : at\);/);
  assert.match(stage, /const settledAt = showing\(officeCameraFocus\([^\n]*officeTurn\(quarter\)\), quarter\);/);
  assert.match(stage, /const ahead = part === 0 \? settledAt : showing\(officeCameraFocus\([^\n]*officeTurn\(quarter \+ 1\)\), quarter \+ 1\);/);
  // let go: walking, or done decorating
  assert.match(stage, /if \(input\.x !== 0 \|\| input\.z !== 0\) this\.kept = null;/);
  assert.match(stage, /if \(!state\.edit\.on\) this\.kept = null;/);
  assert.equal(stage.match(/this\.kept = /g)?.length, 3, 'nothing else sets it or drops it: picking something else does not move the view');
});

test('the styles: the width changes without any motion, the grip shows the resize cursor, and the big layout re-flows cells instead of leaving empty space', () => {
  const block = sizeBlock();
  // width is a layout property — it is never animated, whatever the motion setting
  assert.doesNotMatch(block.replace(/\/\*[\s\S]*?\*\//g, ''), /transition|animation|@keyframes/);
  assert.match(block, /\.office-panel-grip \{ position:relative; z-index:2; flex:none; width:0; \}/);
  assert.match(block, /\.office-panel-grip\[data-off\] \{ display:none; \}/);
  assert.match(block, /\.office-panel-grip-bar \{[^}]*cursor:col-resize;[^}]*\}/);
  // cells: as many as fit, never narrower than the bigger sample picture needs
  assert.match(block, /\.office-deco--roomy \.office-deco-grid \{ grid-template-columns:repeat\(auto-fill, minmax\(112px, 1fr\)\);/);
  assert.match(block, /\.office-deco--roomy \.office-deco-tools \{ grid-template-columns:repeat\(2, minmax\(0, 1fr\)\); \}\n\.office-deco--roomy \.office-deco-tools--four \{ grid-template-columns:repeat\(4, minmax\(0, 1fr\)\); \}/);
  assert.match(block, /\.office-deco--roomy \.office-art-list \{ grid-template-columns:repeat\(auto-fill, minmax\(150px, 1fr\)\);/);
  assert.match(block, /\.office-deco--roomy \.office-floor-grid \{ grid-template-columns:repeat\(auto-fill, minmax\(132px, 1fr\)\);/);
  // text one step up, colour swatches bigger
  assert.match(block, /\.office-deco--roomy \{[^}]*font-size:13px; \}/);
  assert.match(block, /\.office-deco--roomy \.office-deco-sw \{ width:26px; height:26px;/);
  // every rule of the big layout is under the one class, so the normal size is untouched
  const rules = block.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((line) => line.trim()).filter((line) => line.includes('{'));
  for (const rule of rules) assert.match(rule, /^(\.office-panel-grip|\.office-px-head > \.office-panel-size|\.office-deco--roomy|\.office-deco\.office-deco--roomy)/, rule);
  // colours are tokens only
  assert.doesNotMatch(block, /#[0-9a-fA-F]{3,8}\b|rgba?\((?!var\()/);
  // the numbers the rules are written from are the ones the styles use
  const all = css();
  assert.match(all, new RegExp(`\\.office-deco \\{ flex:0 0 ${OFFICE_DECO_PANEL.base}px; width:${OFFICE_DECO_PANEL.base}px;`));
  assert.match(all, new RegExp(`\\.office-deco--wide \\{ flex-basis:${OFFICE_DECO_DRAW_PANEL.base}px; width:${OFFICE_DECO_DRAW_PANEL.base}px; \\}`));
  assert.match(read('../src/features/office/ui/OfficePixelPane.tsx'), new RegExp(`const BOARD_MAX_W = ${OFFICE_PANEL_BOARD.w}, BOARD_MAX_H = ${OFFICE_PANEL_BOARD.h};`));
});

test('the drawing board really is drawn at the size it is handed: the size goes all the way down to the dot', () => {
  const pane = read('../src/features/office/ui/OfficePixelPane.tsx');
  // handed in (the old size when nothing is; the 64 by 64 board of a desk thing has its own) → passed to the board → the size of one dot
  // the smallest dot is 2 unless asked (the 256-wide monitor doodle asks for 1 in a small window — ui/OfficeSpotPanel.tsx)
  // (props without a default may follow — the 동작 탭's history, v1.169.0 점검 — but these two keep their defaults)
  assert.match(pane, /export function OfficePixelPane\(\{[^}]*\bboardMax = fine \? FINE_MAX : BOARD_MAX, minCell = 2(?:, \w+)* \}: OfficePixelPaneProps\)/);
  assert.match(pane, /<Board editor=\{editor\}[^\n]* max=\{boardMax\} least=\{minCell\} guide=\{guide\} cover=\{cover\} \/>/);
  assert.equal(pane.match(/<Board /g)?.length, 1);
  // (v1.187.0) the part of the picture the board shows — the whole picture unless the 동작 탭 asks for the body only
  assert.match(pane, /const view = guide\?\.view \?\? \{ x: 0, y: 0, w, h \};\n\s*const cell = Math\.max\(least, Math\.floor\(Math\.min\(max\.w \/ Math\.max\(1, view\.w\), max\.h \/ Math\.max\(1, view\.h\)\)\)\);/);
});

test('sample pictures and arrow keys follow the big layout: whole-step scales, and up · down move by the columns really laid out', () => {
  const panel = read('../src/features/office/ui/OfficeDecoPanel.tsx');
  assert.match(panel, /<OfficePixelThumb pixels=\{pixels\} rev=\{0\} scale=\{officePanelThumbScale\(2, roomy\)\} className="office-pick-thumb" \/>/);
  const floor = read('../src/features/office/ui/OfficeFloorSection.tsx');
  assert.match(floor, /<FloorSwatch room=\{sample\(kind\)\} lookup=\{lookup\} rev=\{rev\} scale=\{officePanelThumbScale\(1, roomy\)\} \/>/);
  assert.match(floor, /scale=\{officePanelThumbScale\(Math\.max\(piece\.pixels\.w, piece\.pixels\.h\) > 32 \? 0\.5 : 1, roomy\)\}/);
  assert.match(read('../src/features/office/ui/OfficeArtSection.tsx'), /scale=\{officePanelThumbScale\(Math\.max\(piece\.pixels\.w, piece\.pixels\.h\) > 32 \? 1 : 2, roomy\)\}/);
  // the number of columns is read from what is laid out, with the normal count as the fallback
  assert.match(floor, /onKeyDown=\{\(event\) => officeRoveKeys\(event, officeGridCols\(event\.currentTarget, COLS\)\)\}/);
  const kit = read('../src/features/office/ui/OfficeDecoKit.tsx');
  assert.match(kit, /onKeyDown=\{\(event\) => officeRoveKeys\(event, officeGridCols\(event\.currentTarget, cols\)\)\}/);
  assert.match(kit, /const four = cols === 2 && items\.length === 4 && fit\.four;/);
  assert.match(read('../src/features/office/ui/OfficeDecoBits.tsx'), /export function officeGridCols\(grid: Element, fallback: number\): number \{\n\s*const tracks = getComputedStyle\(grid\)\.gridTemplateColumns\.split\(' '\)\.filter\(\(track\) => track\.endsWith\('px'\)\)\.length;\n\s*return tracks > 0 \? tracks : fallback;/);
});
