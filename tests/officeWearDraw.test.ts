/** 표정과 쓰는 것을 그리는 화면의 계산(domain/officeWearDraw.ts)과, 화면이 지킬 것(ui/OfficeWearTab.tsx · OfficeWearRows.tsx). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { EyePair } from '../src/features/office/domain/eyeStore.ts';
import { officeHeadAnchor, officeHeadGuess } from '../src/features/office/domain/officeHead.ts';
import { officeLayered, officeWearLayers } from '../src/features/office/domain/officeLook.ts';
import { cloneOfficePixels } from '../src/features/office/domain/officePixelEdit.ts';
import { OfficePixelEditor } from '../src/features/office/domain/officePixelEditor.ts';
import { createOfficePixels, fillOfficeRect, mirrorOfficePixels } from '../src/features/office/domain/officePixels.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import { officeDefaultArt } from '../src/features/office/domain/officeSprite.ts';
import type { OfficeArt } from '../src/features/office/domain/officeSprite.ts';
import { OfficeWearStore } from '../src/features/office/domain/officeWear.ts';
import { officeArtCopy, officeArtEqual, officeClosedEyes, officeHasEyes, OfficeHeadPins, officeHeadView, officeTearCount, officeTearMark, officeTorn, officeWearKept, officeWearOpened, officeWearTwin } from '../src/features/office/domain/officeWearDraw.ts';
import { officeWiden } from '../src/features/office/domain/officeWide.ts';

const base = officeDefaultArt(), heads = officeHeadGuess(base), box = heads.D!;
const block = (color: string, x: number, y: number, w: number, h: number) => { const out = createOfficePixels(64, 64); fillOfficeRect(out, color, x + 16, y + 16, w, h); return out; };
const same = (a: OfficePixels, b: OfficePixels) => { assert.equal(a.w, b.w); assert.equal(a.h, b.h); return Buffer.compare(Buffer.from(a.data), Buffer.from(b.data)) === 0; };
const copyArt = (): OfficeArt => ({ D: cloneOfficePixels(base.D), U: cloneOfficePixels(base.U), L: cloneOfficePixels(base.L), R: cloneOfficePixels(base.R) });
const NONE: EyePair = [null, null], eye = (x: number, y: number) => ({ x, y, w: 3, h: 3, rangeX: 1, rangeY: 1, pupil: {}, fill: '#ffffff' });

test('그림판에 여는 그림과 보관하는 그림: 왕복이 같고, 상자를 옮기면 그만큼 옮겨 간다', () => {
  const hat = block('#ff0000', 6, -4, 20, 8), kept = officeWearKept(hat, box)!;
  assert.ok(same(officeWearOpened(kept, box), hat));
  assert.notEqual(kept.pixels.data, hat.data, '그림판의 그림을 나누어 갖지 않는다');
  assert.ok(same(officeWearOpened(kept, { ...box, x: box.x + 2, y: box.y + 3 }), block('#ff0000', 8, -1, 20, 8)));
  assert.equal(officeWearKept(createOfficePixels(64, 64), box), null);
  assert.ok(officeWearOpened(undefined, box).data.every((one) => one === 0));
  // 옆모습을 뒤집은 것은 뒤집은 그림이고 그쪽 머리에 맞춰진다
  const twin = officeWearTwin(hat, heads.R!)!;
  assert.ok(same(twin.pixels, mirrorOfficePixels(hat)));
  assert.deepEqual({ x: twin.x, y: twin.y }, officeHeadAnchor(heads.R!));
});
test('머리 크게: 머리가 다 들어오는 정사각형이고 그림 밖으로 나가지 않는다', () => {
  for (const margin of [2, 4, 10, 40]) for (const one of [box, { x: 0, y: 0, w: 32, h: 48 }, { x: 28, y: 0, w: 4, h: 4 }]) {
    const view = officeHeadView(one, margin);
    assert.equal(view.w, view.h);
    assert.ok(view.x >= 0 && view.y >= 0 && view.x + view.w <= 64 && view.y + view.h <= 64);
    assert.ok(view.x <= one.x + 16 && view.y <= one.y + 16 && view.x + view.w >= one.x + 16 + one.w && view.y + view.h >= one.y + 16 + one.h);
  }
});
test('눈 감은 표정: 눈 자리만 덮고, 눈 자리가 없는 방향과 뒷모습에는 없다', () => {
  const at = { x: box.x + 6, y: box.y + 9 }, poses = { D: [eye(at.x, at.y), null] as EyePair, U: [eye(4, 4), null] as EyePair, L: NONE, R: NONE };
  assert.ok(officeHasEyes(poses));
  assert.ok(!officeHasEyes({ ...poses, D: NONE }), '뒷모습의 눈은 세지 않는다');
  const made = officeClosedEyes(base, poses, heads);
  assert.deepEqual(Object.keys(made), ['D']);
  const shown = officeWearOpened(made.D, box), lines = new Set<number>();
  for (let i = 0; i < 64 * 64; i++) if (shown.data[i * 4 + 3]) {
    const x = i % 64 - 16, y = Math.floor(i / 64) - 16;
    assert.ok(x >= at.x && x < at.x + 3 && y >= at.y && y < at.y + 3, '눈 자리 밖은 건드리지 않는다');
    lines.add(y);
  }
  assert.equal(lines.size, 3);
  assert.equal(shown.data[((at.y + 16) * 64 + at.x + 16) * 4 + 3], 255);
});
test('떼어 오기: 점이 옮겨 갈 뿐이라 다시 얹으면 처음 그림과 점까지 같다', () => {
  const art = copyArt();
  fillOfficeRect(art.D, '#c03030', box.x, box.y, box.w, 5);
  const before = cloneOfficePixels(art.D);
  let marks = officeTearMark(undefined, art.D, { x: box.x - 3, y: box.y - 3, w: box.w + 6, h: 8 }, true);
  assert.ok(officeTearCount(marks) >= box.w * 5);
  assert.equal(officeTearMark(undefined, art.D, { x: 0, y: 0, w: 1, h: 1 }, true).reduce((a, b) => a + b, 0), 0, '빈 점은 고르지 않는다');
  marks = officeTearMark(marks, art.D, { x: box.x, y: box.y, w: 1, h: 1 }, false);
  const torn = officeTorn(art, { D: marks }, {}, heads);
  assert.ok(same(art.D, before), '받은 그림은 고치지 않는다');
  assert.deepEqual(Object.keys(torn.on), ['D']);
  assert.equal(torn.art.U, art.U);
  assert.equal(torn.art.D.data[(box.y * 32 + box.x) * 4 + 3], 255, '뺀 점은 남는다');
  assert.equal(torn.art.D.data[(box.y * 32 + box.x + 1) * 4 + 3], 0);
  const doc = { at: null, faces: [], blink: { face: '', on: false }, rest: {}, gears: [{ id: 'g1', name: '모자', on: torn.on, off: {}, rest: {} }] }, now = { face: '', gear: ['+g1'] };
  assert.ok(same(officeWiden(officeLayered(torn.art.D, officeWearLayers({ doc, now, heads: {} }, now, { dir: 'D', x: 0, y: 0 }, heads))), officeWiden(before)));
  // 이미 그린 것이 있으면 그 위에 얹는다
  const more = officeTorn(art, { D: marks }, { D: officeWearKept(block('#00ff00', box.x, box.y - 6, 4, 2), box)! }, heads);
  assert.equal(officeWearOpened(more.on.D, box).data[((box.y - 6 + 16) * 64 + box.x + 16) * 4 + 1], 255);
  assert.deepEqual(officeTorn(art, {}, {}, heads), { art, on: {} });
  // 되돌리기 · 다시 하기가 떼기 앞 · 뒤의 캐릭터를 함께 돌려준다(화면이 그 뒤에 고쳤는지 보고 돌려놓는다)
  const wear = new OfficeWearStore();
  wear.load({ doc: null });
  const id = wear.addGear('모자')!, tie = { from: officeArtCopy(art), to: officeArtCopy(torn.art) };
  wear.draw('on', id, torn.on, tie);
  assert.equal(wear.undo()?.torn, tie);
  assert.deepEqual(wear.getState().doc.gears[0].on, {});
  assert.equal(wear.redo()?.torn, tie);
  wear.draw('on', id, { U: null });
  assert.equal(wear.undo()?.torn, undefined);
  assert.ok(officeArtEqual(tie.from, art) && !officeArtEqual(tie.to, art));
  art.D.data[3] ^= 255;
  assert.ok(!officeArtEqual(tie.from, art), '사본이라 뒤에 고친 것이 섞이지 않는다');
});
test('머리 상자 지키기: 캐릭터를 고쳐도 만들어 둔 표정과 모자가 그 자리에 있고, 갈아입으면 그 옷에서 새로 시작한다', () => {
  const wear = new OfficeWearStore(), art = copyArt();
  wear.load({ doc: null });
  let outfit = 'a';
  const pins = new OfficeHeadPins(wear, () => outfit, art);
  fillOfficeRect(art.D, '#112233', 14, 0, 2, 2);
  pins.edited(art);
  assert.deepEqual(wear.getState().heads, {}, '만든 것이 없는 사람은 그대로다');
  const id = wear.addGear('모자')!, now = officeHeadGuess(art);
  fillOfficeRect(art.D, '#112233', 10, 0, 12, 4);
  pins.edited(art);
  assert.deepEqual(wear.getState().heads, now, '고치기 앞의 상자를 못 박는다');
  assert.equal(wear.undo()?.id, id, '되돌리기에 따로 남지 않는다');
  assert.deepEqual(wear.getState().heads, now, '되돌려도 못 박은 채다');
  // 손으로 고친 상자는 그대로 둔다
  wear.redo();
  wear.setHead('L', { x: 3, y: 3, w: 9, h: 9 });
  pins.edited(art);
  assert.deepEqual(wear.getState().heads.L, { x: 3, y: 3, w: 9, h: 9 });
  outfit = 'b';
  wear.loadHeads({});
  pins.edited(art);
  assert.deepEqual(wear.getState().heads, {}, '갈아입은 옷에는 앞 옷의 상자를 적지 않는다');
});

test('머리 상자 지키기: 다른 PC 에서 온 그림이면 그 그림의 머리에 못 박고, 여기서 그린 것은 받은 것으로 여기지 않는다', () => {
  const wear = new OfficeWearStore(), art = copyArt();
  wear.load({ doc: null });
  wear.addGear('모자');
  const pins = new OfficeHeadPins(wear, () => 'a', art);
  fillOfficeRect(art.D, '#112233', 10, 0, 12, 4);
  pins.received(art);
  const came = officeHeadGuess(art);
  assert.notDeepEqual(came, heads);
  fillOfficeRect(art.L, '#112233', 10, 0, 12, 4);
  pins.drawing(() => pins.received(art));
  pins.edited(art);
  assert.deepEqual(wear.getState().heads, came);
});
test('색 뽑기: 빈 점에서는 밑에 비치는 몸의 색을 집는다', () => {
  const used: string[] = [], editor = new OfficePixelEditor({ onChange: () => {}, onColorUsed: (hex) => used.push(hex) });
  editor.open({ kind: 'art', cur: 'A', layers: { A: block('#ff0000', 0, 0, 1, 1) } });
  const pick = (x: number, y: number) => { editor.setTool('pick'); editor.pointerDown(x, y); editor.pointerUp(); return editor.getState().color; };
  const plain = pick(20, 20);
  editor.under = block('#0000ff', 4, 4, 1, 1);
  assert.equal(pick(20, 20), '#0000ff');
  assert.notEqual(plain, '#0000ff');
  assert.equal(pick(16, 16), '#ff0000');
});

const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
test('화면: 넷째 탭이 있고, 만든 것이 없는 사람의 동작 탭에는 아무것도 더 보이지 않는다', () => {
  const panel = read('src/features/office/ui/OfficeCharPanel.tsx'), animator = read('src/features/office/ui/OfficeAnimator.tsx'), rows = read('src/features/office/ui/OfficeWearRows.tsx'), tab = read('src/features/office/ui/OfficeWearTab.tsx');
  assert.match(panel, /data-bae-wear="" aria-pressed=\{tab === 'wear'\} onClick=\{\(\) => pick\('wear'\)\}>표정 · 모자<\/button>/);
  assert.match(panel, /\{tab === 'wear' && <OfficeWearTab key=\{userId\} art=\{art\} tear=\{tear\} \/>\}/);
  // 떼어 오기 전에 옷장에 남기고, 남기지 못했으면 까닭을 말하고 멈춘다
  assert.match(panel, /if \(!force && !\(wardrobe\.current\?\.protect\('모자 떼기 전'\) \?\? false\)\) return /);
  assert.match(rows, /const any = ready && \(doc\.faces\.length > 0 \|\| doc\.gears\.length > 0 \|\| officeHasRow\(active\)\);/);
  assert.match(animator, /\{dress && \(\n\s*<OfficeWearRows /);
  assert.match(animator, /playback=\{playing \? dress && dressed \? dress\.over\([^\n]* : anim\.pixels\(slot, dir, current, base\) : null\}/);
  // 편집기의 키가 사무실 무대로 새지 않는다
  assert.equal(tab.split('data-office-keys=""').length - 1, 2);
});
