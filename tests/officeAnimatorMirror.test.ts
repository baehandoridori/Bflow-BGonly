/**
 * 한솔 결정 11(v1.170.0): '동작 애니메이션' 탭도 '그림 · 옷장' 탭처럼 좌우 대칭 · 반대쪽에도 같이가 켜진 채로 열린다.
 * - 그림판(domain/officePixelEditor.ts): 한 장짜리 그림도 mirror 로 켠 채 시작하고, 옆모습 표시(side)면 대칭 대신 '반대쪽에도 같이'를 보인다.
 * - 동작(domain/officeAnimation.ts 의 setSides): 왼쪽 칸에 그리면 오른쪽 같은 칸에 뒤집은 그림이 함께 놓이고, 되돌리기는 한 번이다.
 * - 동작 탭(ui/OfficeAnimator.tsx)이 그 둘을 쓴다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createOfficePixels, mirrorOfficePixels } from '../src/features/office/domain/officePixels.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import { officeGetPixel } from '../src/features/office/domain/officePixelEdit.ts';
import { OfficePixelEditor } from '../src/features/office/domain/officePixelEditor.ts';
import { OfficeAnimationStore } from '../src/features/office/domain/officeAnimation.ts';
import { officeDefaultArt } from '../src/features/office/domain/officeSprite.ts';

const lit = (px: OfficePixels, x: number, y: number) => (officeGetPixel(px, x, y)?.[3] ?? 0) > 0;

test('그림판: mirror 를 주면 한 장짜리 그림도 좌우 대칭을 켠 채 열고, 바꾼 것은 다른 그림을 열어도 그대로다', () => {
  const editor = new OfficePixelEditor({ mirror: true });
  const frame = createOfficePixels(32, 48);
  editor.open({ kind: 'art', cur: 'frame', layers: { frame } });
  assert.deepEqual([editor.getState().mirror, editor.getState().side], [true, false]);
  editor.pointerDown(3, 10); editor.pointerUp();
  assert.deepEqual([lit(frame, 3, 10), lit(frame, 28, 10)], [true, true], '앞모습은 양쪽에 그린다');
  editor.toggleMirror();
  editor.open({ kind: 'art', cur: 'frame', layers: { frame: createOfficePixels(32, 48) } });
  assert.equal(editor.getState().mirror, false, '이 탭에서 끈 것은 칸을 옮겨도 꺼진 채');
  // 주지 않으면 예전 그대로(직접 그린 그림은 꺼진 채로 연다)
  const plain = new OfficePixelEditor();
  plain.open({ kind: 'art', cur: 'A', layers: { A: createOfficePixels(8, 8) } });
  assert.equal(plain.getState().mirror, false);
});

test('그림판: 옆모습 표시(side)면 대칭으로 그리지 않고 반대쪽에도 같이(link)를 보인다 — 켠 채로', () => {
  const editor = new OfficePixelEditor({ mirror: true });
  const frame = createOfficePixels(32, 48);
  editor.open({ kind: 'art', cur: 'frame', layers: { frame }, side: true });
  assert.deepEqual([editor.getState().mirror, editor.getState().side, editor.getState().link], [true, true, true]);
  editor.pointerDown(3, 10); editor.pointerUp();
  assert.deepEqual([lit(frame, 3, 10), lit(frame, 28, 10)], [true, false], '옆모습은 한쪽만 그린다(반대쪽 그림은 부른 쪽이 둔다)');
});

test('동작: setSides 는 왼쪽 칸에 그림을, 오른쪽 같은 칸에 뒤집은 그림을 두고 되돌리기 한 번에 둘 다 돌아간다', () => {
  const saved = new Map<string, string>();
  const anim = new OfficeAnimationStore({ getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) });
  const base = officeDefaultArt();
  anim.selectAccount('me');
  anim.setEnabled(1, true);
  const pixels = createOfficePixels(32, 48);
  pixels.data.set([255, 0, 0, 255], (10 * 32 + 3) * 4);
  anim.setSides(1, 'L', 2, pixels);
  assert.deepEqual([anim.kind(1, 'L', 2), anim.kind(1, 'R', 2)], ['key', 'key']);
  assert.deepEqual(Array.from(anim.pixels(1, 'R', 2, base).data), Array.from(mirrorOfficePixels(pixels).data));
  anim.setSides(1, 'R', 3, null);
  assert.deepEqual([anim.kind(1, 'R', 3), anim.kind(1, 'L', 3)], ['blank', 'blank'], '지운 것(빈 키)도 함께');
  anim.undo(1);
  assert.notEqual(anim.kind(1, 'L', 3), 'blank');
  anim.undo(1);
  assert.notEqual(anim.kind(1, 'R', 2), 'key', '한 번에 둘 다 돌아간다');
  assert.notEqual(anim.kind(1, 'L', 2), 'key');
  // 앞 · 뒤는 그 칸만
  anim.setSides(1, 'D', 4, pixels);
  assert.deepEqual([anim.kind(1, 'D', 4), anim.kind(1, 'U', 4)], ['key', 'hold']);
  anim.dispose();
});

test('동작 탭: 그림판을 mirror 로 만들고, 왼쪽 · 오른쪽 칸은 옆모습으로 열어 반대쪽에도 같이가 켜져 있으면 setSides 로 둔다', () => {
  const animator = readFileSync(new URL('../src/features/office/ui/OfficeAnimator.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(animator, /new OfficePixelEditor\(\{\n\s*mirror: true,\n\s*onChange:/);
  assert.match(animator, /editor\.open\(\{ kind: 'art', cur: 'frame', layers: \{ frame: pixels \}, side: dir === 'L' \|\| dir === 'R' \}\);/);
  assert.match(animator, /if \(\(at\.dir === 'L' \|\| at\.dir === 'R'\) && editor\.getState\(\)\.link\) anim\.setSides\(at\.slot, at\.dir, at\.frame, empty \? null : pixels\);/);
});
