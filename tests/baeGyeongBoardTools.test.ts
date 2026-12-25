/** BAE경 그림판 도구 줄 (설계 5.4): 누가 보는지로 나눈 다섯 묶음과, 고른 도구의 옵션만. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACT_TEXT, TOOL_GROUPS, TOOL_TEXT, toolOptions } from '../src/features/bae-gyeong/make/board/boardText.ts';

test('다섯 묶음', () => {
  assert.deepEqual(TOOL_GROUPS.map((g) => g.title), ['그림에 들어가요', 'PD만 읽어요', '옮기기', '되돌리기', '지우기']);
  assert.deepEqual(TOOL_GROUPS.map((g) => [...g.tools, ...g.acts]), [['pen', 'line', 'rect', 'ellipse', 'fill', 'eraser', 'picker'], ['arrow', 'text', 'mark'], ['select', 'guide'], ['undo', 'redo'], ['clearPaint', 'clearNotes', 'clearAll']]);
  assert.deepEqual((['clearPaint', 'clearNotes', 'clearAll'] as const).map((a) => ACT_TEXT[a].name), ['그림만', '메모만', '전부']);
  assert.deepEqual(TOOL_GROUPS.flatMap((g) => g.tools).sort(), Object.keys(TOOL_TEXT).sort(), '빠진 도구가 없다');
});
test('고른 도구의 옵션만', () => { assert.deepEqual([toolOptions('pen'), toolOptions('rect'), toolOptions('fill'), toolOptions('picker'), toolOptions('text')], [['width'], ['width', 'fillMode'], ['gap'], [], ['width']]); });
