/** BAE경 그림판 도구 줄 (설계 5.4): 누가 보는지로 나눈 다섯 묶음과, 고른 도구의 옵션만. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACT_TEXT, TOOL_GROUPS, TOOL_TEXT, toldOf, toolOptions } from '../src/features/bae-gyeong/make/board/boardText.ts';

test('다섯 묶음', () => {
  assert.deepEqual(TOOL_GROUPS.map((g) => g.title), ['그림에 들어가요', 'PD만 읽어요', '옮기기', '되돌리기', '지우기']);
  assert.deepEqual(TOOL_GROUPS.map((g) => [...g.tools, ...g.acts]), [['pen', 'line', 'rect', 'ellipse', 'fill', 'eraser', 'picker'], ['arrow', 'text', 'mark'], ['select', 'guide'], ['undo', 'redo'], ['clearPaint', 'clearNotes', 'clearAll']]);
  assert.deepEqual((['clearPaint', 'clearNotes', 'clearAll'] as const).map((a) => ACT_TEXT[a].name), ['그림만', '메모만', '전부']);
  assert.deepEqual(TOOL_GROUPS.flatMap((g) => g.tools).sort(), Object.keys(TOOL_TEXT).sort(), '빠진 도구가 없다');
});
test('고른 도구의 옵션만', () => { assert.deepEqual([toolOptions('pen'), toolOptions('rect'), toolOptions('fill'), toolOptions('picker'), toolOptions('text')], [['width'], ['width', 'fillMode'], ['gap'], [], ['width']]); });
test('지금 그림 위에 그려서 알려 줄 때는 러프 이야기를 하지 않는다', () => {
  const all = [...Object.keys(TOOL_TEXT), ...Object.keys(ACT_TEXT)] as (keyof typeof TOOL_TEXT | keyof typeof ACT_TEXT)[];
  for (const k of all) { assert.doesNotMatch(toldOf(k, true), /러프|구도|불러온 그림/, k); assert.ok(toldOf(k, false).length > 5); } assert.equal(toldOf('line', true), TOOL_TEXT.line.desc);
});
