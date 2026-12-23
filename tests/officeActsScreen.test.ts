/**
 * 동작 탭의 새 화면(묶음 ②)이 쓰는 규칙: 행동의 이름과 언제 나오는지, 넓은 그림판의 안내선, 보이는 데 밖을 지나는 획,
 * 색 맞춰 본 모습, 벌과 옷장의 옷 잇기. 화면 글은 만드는 자리만 본다(직접 써 보는 것은 앱 엔진에서).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OFFICE_ACTS, OFFICE_ACT_GROUPS, OFFICE_CLIP, OFFICE_CLIPS, officeClipBegins, officeClipName, officeClipsOf, officeMainClip, officePartsOf } from '../src/features/office/domain/officeActs.ts';
import { officeClosetMarks, officeLooseOutfits, officeOtherOutfits, officeOutfitName } from '../src/features/office/domain/officeActsCloset.ts';
import type { OfficeOutfitInfo } from '../src/features/office/domain/officeActsBook.ts';
import { officeColorFit, officeColorPlan, officeColorsOf } from '../src/features/office/domain/officeActsColors.ts';
import { officeArtCopy, officeArtMark } from '../src/features/office/domain/officeActsDoc.ts';
import { OfficePixelEditor } from '../src/features/office/domain/officePixelEditor.ts';
import { createOfficePixels, fillOfficeRect } from '../src/features/office/domain/officePixels.ts';
import { officeGetPixel } from '../src/features/office/domain/officePixelEdit.ts';
import { OFFICE_FACINGS, officeArtFromPalette, officeDefaultArt, officePalette } from '../src/features/office/domain/officeSprite.ts';
import { OFFICE_BODY_Y, OFFICE_SEAT_Y, OFFICE_WIDE } from '../src/features/office/domain/officeWide.ts';
import { OFFICE_AVATAR_POSES, officeBytesToBase64 } from '../src/shared/officeArt.ts';
import type { OfficeSavedAvatar } from '../src/shared/officeArt.ts';

const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const art = (shirt: string) => officeArtFromPalette(officePalette('#2f2a35', shirt, '#3a3d52', '#f1c9a5'));
const red = art('#d63031'), blue = art('#0984e3');
const saved = (from: ReturnType<typeof art>) => Object.fromEntries(OFFICE_AVATAR_POSES.map((dir) => [dir, officeBytesToBase64(from[dir].data)])) as unknown as OfficeSavedAvatar;

test('행동의 목록: 모든 칸 줄이 한 번씩 보이고, 누르는 것에는 키가, 저절로 나오는 것에는 때가 적힌다', () => {
  assert.deepEqual(OFFICE_ACT_GROUPS.map((group) => [group.name, group.acts.length]), [['서 있기', 6], ['앉기', 6], ['이동', 3], ['사람과', 7], ['혼자', 6]]);
  assert.deepEqual(OFFICE_ACTS.flatMap((one) => officeClipsOf(one.act)).sort((a, b) => a - b), OFFICE_CLIPS.map((_, index) => index));
  assert.deepEqual(OFFICE_ACTS.flatMap(({ act, key }) => (key ? [act + ' ' + key] : [])), [
    'act1 Ctrl+1', 'act2 Ctrl+2', 'act3 Ctrl+3', 'act4 Ctrl+4', 'seat1 Ctrl+1', 'seat2 Ctrl+2', 'seat3 Ctrl+3', 'seat4 Ctrl+4', 'jump Space', 'fart G', 'lighter L', 'wear H', 'smoke C',
  ]);
  // 키가 있으면 '사무실에서 Ctrl+1' 처럼 이어 읽히고, 없으면 언제 나오는지를 끝까지 적는다.
  for (const { act, when, key } of OFFICE_ACTS) assert.match(when, key && act !== 'smoke' ? /^사무실에서( 앉은 채)?$/ : /^(?!.*[가-힣]면 [^.]*나와요).*나와요/, act);
  assert.deepEqual(OFFICE_ACTS.filter((one) => one.lying).map((one) => one.act), ['carried', 'flung', 'bench'], '사무실이 몸을 눕혀 보여 주는 것');
  assert.equal(officeClipName(1), '동작 1');
  assert.deepEqual(officeClipsOf('sit').map(officeClipName).sort(), ['앉아 있기 · 앉아 있는 동안', '앉아 있기 · 앉을 때', '앉아 있기 · 일어설 때']);
  assert.deepEqual(OFFICE_ACTS.filter((one) => officePartsOf(one.act).length).map((one) => one.act), ['sit', 'smoke']);
  assert.deepEqual(officePartsOf('sit').map((one) => one.index), [OFFICE_CLIP.SIT_START, OFFICE_CLIP.SIT, OFFICE_CLIP.SIT_END], '일어나는 차례');
  assert.equal(officeMainClip('smoke'), OFFICE_CLIP.SMOKE);
  OFFICE_CLIPS.forEach(({ act, part }, index) => assert.match(officeClipBegins(index), part === 'loop' || /abit$/.test(act) ? /^$/ : /^첫 칸은 .*바로 그 순간이에요\./, act));
});

test('행동 고르는 자리: 묶음 한 줄과 펼친 묶음의 행동만 보이고, 목록은 자료에서 나온다', () => {
  const picker = read('src/features/office/ui/OfficeActPicker.tsx'), animator = read('src/features/office/ui/OfficeAnimator.tsx');
  assert.match(animator, /<OfficeActPicker slot=\{slot\} slots=\{slots\} onOpen=\{open\} \/>/);
  assert.match(animator, /const open = \(index: number\) => \{ seek\(0\); setSlot\(index\); \};/);
  assert.match(picker, /\{group\.acts\.map\(/, '펼친 묶음만');
  assert.match(picker, /onOpen\(officeMainClip\(seen\.get\(name\) \?\? acts\[0\]\.act\)\)/, '묶음을 누르면 거기서 마지막으로 보던 행동');
  for (const { name } of OFFICE_ACTS) assert.ok(!picker.includes(`'${name}'`), '이름을 화면에 다시 적지 않는다: ' + name);
});

test('의자 높이 선: 화면에서 잰 줄이다 — 앉았을 때의 높이나 의자의 높이를 바꾸면 다시 잰다', () => {
  assert.match(read('src/features/office/render/OfficeScene.ts'), /export const SEATED_DROP = -0\.2;/);
  assert.match(read('src/features/office/render/officeFurnitureMesh.ts'), /kit\.box\(g, 0\.5, 0\.08, 0\.5, 0, 0\.4, 0, c, f, s\);/);
  assert.equal(OFFICE_SEAT_Y, 52);
  assert.ok(OFFICE_SEAT_Y > OFFICE_BODY_Y && OFFICE_SEAT_Y < OFFICE_WIDE);
});

test('몸만 크게 보며 그릴 때: 보이는 데 밖을 지나 돌아온 획은 그 사이를 잇지 않는다', () => {
  const pixels = createOfficePixels(64, 64), editor = new OfficePixelEditor();
  editor.open({ kind: 'art', cur: 'frame', layers: { frame: pixels } });
  editor.setColor('#ff0000');
  editor.pointerDown(20, 20);
  editor.pointerMove(24, 20);
  editor.pointerMove(30, 30, true);
  editor.pointerMove(32, 30);
  editor.pointerUp();
  const on = (x: number, y: number) => officeGetPixel(pixels, x, y)![3] > 0;
  assert.ok(on(22, 20) && on(24, 20) && on(30, 30) && on(31, 30));
  assert.ok(!on(27, 25) && !on(26, 23), '건너뛴 사이는 비어 있다');
  editor.undo();
  assert.ok(!on(22, 20) && !on(30, 30), '그래도 되돌리기는 한 번이다');
  const pane = read('src/features/office/ui/OfficePixelPane.tsx');
  assert.match(pane, /if \(!guide\?\.view\) \{ editor\.pointerMove\(x, y\); return; \}/, '전체를 볼 때는 예전 그대로다');
});

test('서 있는 그림에 맞춰 본 모습: 색만 다르면 똑같아지고, 모양이 다른 자리만 칠해진다', () => {
  const plan = (from: typeof red, to: typeof red) => officeColorPlan(officeColorsOf(OFFICE_FACINGS.map((dir) => from[dir])), from, to);
  assert.equal(officeColorFit(red, blue, plan(red, blue)).same, 1);
  assert.ok(officeColorFit(red, blue, new Map()).same < 1, '맞추지 않으면 셔츠가 다르다');
  const scarf = officeArtCopy(blue);
  fillOfficeRect(scarf.D, '#00ff00', 2, 2, 4, 3);
  const fit = officeColorFit(red, scarf, plan(red, scarf));
  assert.ok(fit.same < 1 && fit.same > 0.9);
  assert.equal(officeGetPixel(fit.differs.D, 3, 3)![3], 255);
  let marked = 0;
  for (const dir of OFFICE_FACINGS) for (let i = 3; i < fit.differs[dir].data.length; i += 4) if (fit.differs[dir].data[i]) marked++;
  assert.equal(marked, 12, '목도리의 자리만');
});

test('벌과 옷장: 이름은 내가 붙인 옷 이름 먼저, 옷장에 없는 옷의 벌만 따로 모으고, 옷장을 읽지 못하면 없다고 하지 않는다', () => {
  const info = (id: string, marks: string[], drawn: string[], more: Partial<OfficeOutfitInfo> = {}): OfficeOutfitInfo => ({ id, size: 10, at: '2026-12-20T00:00:00.000Z', name: '', marks, drawn, ...more });
  const closet = officeClosetMarks(JSON.stringify([{ name: '갈아입기 전', avatar: saved(red), auto: true }, { name: '빨강', avatar: saved(red) }]))!;
  assert.deepEqual(closet.map((one) => [one.name, one.auto]), [['기본 캐릭터', false], ['갈아입기 전', true], ['빨강', false]]);
  assert.equal(closet[1].mark, officeArtMark(red));
  const mine = info('o-a', [officeArtMark(red)], ['act1']), gone = info('o-b', [officeArtMark(blue)], ['act1'], { name: '파랑' }), plain = info('o-c', ['x'], []), basic = info('o-d', [officeArtMark(officeDefaultArt())], ['sit'], { at: '2026-12-22T00:00:00.000Z' });
  const all = [mine, gone, plain, basic];
  assert.equal(officeOutfitName(mine, closet), '빨강');
  assert.equal(officeOutfitName(gone, closet), '파랑', '옷은 없어졌어도 적어 둔 이름');
  assert.equal(officeOutfitName(plain, closet), '이름 없는 옷');
  assert.deepEqual(officeLooseOutfits(all, 'o-a', closet).map((one) => one.id), ['o-b'], '그린 것이 없는 벌과 기본 캐릭터는 세지 않는다');
  assert.deepEqual(officeLooseOutfits(all, 'o-b', closet), [], '지금 입은 벌은 지울 것이 아니다');
  assert.equal(officeClosetMarks('{'), null);
  assert.deepEqual(officeLooseOutfits(all, 'o-a', null), []);
  assert.deepEqual(officeOtherOutfits(all, 'o-a').map((one) => one.id), ['o-d', 'o-b'], '나중에 고친 것부터');
});

test('동작 탭: 벌을 여는 동안에는 고칠 수 없고, 가져오기는 한 번에 되돌리며, 색 맞추기는 기준도 함께 돌린다', () => {
  const animator = read('src/features/office/ui/OfficeAnimator.tsx'), bring = read('src/features/office/ui/OfficeActsImport.tsx'), shelf = read('src/features/office/ui/OfficeActsShelf.tsx');
  assert.match(animator, /if \(!save \|\| !officeActs\.getState\(\)\.ready\) return;/);
  assert.match(animator, /if \(!book\.ready \|\| asking\) \{\n\s*return \(/);
  assert.match(animator, /\}, \[editor, slot, dir, frame, revision, base, book\.outfit, book\.ready\]\);/, '벌이 바뀌면 그림판도 다시 연다');
  assert.match(bring, /for \(const index of next\.keys\(\)\) \{ anim\.undo\(index\); anim\.setEnabled\(index, before\[index\]\.enabled\); \}\n\s*if \(match && was\) officeActs\.rebase\(was\);/);
  assert.match(bring, /before\[index\] === made\[i\] \? \[\] :/, '바뀌지 않은 동작의 앞선 고침까지 되돌리지 않는다');
  assert.match(bring, /match \? true : picked \? picked\.has\(act\) : !mine\.has\(act\)/, '이미 그린 행동은 처음에 꺼 둔다');
  assert.match(shelf, /if \(doomed !== id\) \{ setDoomed\(id\); return; \}/);
  // 새로 만든 화면의 색은 토큰만 쓴다
  assert.doesNotMatch(read('src/features/office/ui/office-acts.css').replace(/rgb\(var\(--color-[a-z-]+\)(?: \/ [\d.]+)?\)/g, ''), /#[0-9a-f]{3,6}\b|rgba?\(/i);
});
