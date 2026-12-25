import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import type { BaeEditRecord, BaeMark } from '../src/shared/bae/edit/marks.ts';
import { BOARD, benchStage, boardLayout, firstSentence, materialsOpen, pictureAspect, pictureBox } from '../src/features/bae-gyeong/home/benchStage.ts';
import { roughShown } from '../src/features/bae-gyeong/make/strip.ts';
import { benchPrefs } from '../src/features/bae-gyeong/state/benchPrefs.ts';
import { useBaeMarks } from '../src/features/bae-gyeong/state/useBaeMarks.ts';

// 작업대의 뼈대 (설계 5.1): 상태마다 무엇을 보이고, 재료 칸은 언제 펴고, 그림은 어디에 얼마나 크게 놓나
const kept = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } } });
beforeEach(() => kept.clear());

const edit: BaeEditRecord = { v: 1, scope: 'all', by: 'order', marks: [], whole: '더 밝게' };
const at = (phase: string, o: { edit?: BaeEditRecord; revising?: boolean } = {}) => ({ job: { phase, edit: null, revising: false, ...o }, fixing: false, record: false });

test('상태: 설계 5.1 표의 줄마다', () => {
  const rows: [Parameters<typeof benchStage>[0], ReturnType<typeof benchStage>][] = [
    [{ job: null, fixing: false, record: false }, 'empty'],
    [at('ordering'), 'ordering'],
    [at('ordered'), 'ordered'],
    [at('revising', { revising: true }), 'revising'],
    [at('drawing'), 'drawing'],
    [at('done'), 'done'],
    [{ ...at('done'), fixing: true }, 'fixing'],
    [at('drawing', { edit }), 'mending'],
    [at('revising', { edit }), 'mending'],                      // 단추 한 번으로 고치면 주문서를 고치는 동안도 '고쳐 그리는 중'이다
    [at('revising', { edit, revising: true }), 'revising'],
    [at('failed'), 'failed'], [at('stopped'), 'failed'], [at('order-failed'), 'failed'], [at('failed', { edit }), 'failed'],
    [{ job: null, fixing: false, record: true }, 'record'],
    [{ ...at('drawing'), fixing: true }, 'drawing'],            // 고치기는 다 그린 그림에서만 연다
    [at('done', { edit }), 'done'],
  ];
  for (const [given, want] of rows) assert.equal(benchStage(given), want, JSON.stringify(given));
});

test('재료 칸은 언제 펼쳐지나', () => {
  for (const s of ['empty', 'ordering', 'ordered', 'revising', 'drawing', 'done'] as const) assert.equal(materialsOpen(true, s, 'auto', true), false, s);
  assert.equal(materialsOpen(false, 'fixing', 'button', null), true);
  assert.equal(materialsOpen(false, 'fixing', 'picture', null), false);      // 누르는 사이에 그림이 움직이지 않게
  assert.equal(materialsOpen(false, 'fixing', 'button', false), false);      // 접어 둔 사람
  for (const s of ['mending', 'failed'] as const) { assert.equal(materialsOpen(true, s, 'auto', null), true); assert.equal(materialsOpen(false, s, 'auto', null), false); }
  assert.equal(materialsOpen(false, 'record', 'auto', null), true); assert.equal(materialsOpen(true, 'record', 'auto', false), false);
});

test('그림 상자는 어느 상태에서나 같은 식으로 정한다', () => {
  assert.deepEqual(pictureBox({ w: 900, h: 700 }, 16 / 9), { w: 900, h: 506 }); assert.deepEqual(pictureBox({ w: 1400, h: 500 }, 16 / 9), { w: 889, h: 500 });
});

test('넓은 창에서는 재료 칸을 펴도 그림이 그대로이고, 좁으면 왼쪽만 줄고, 더 좁으면 쌓는다', () => {
  const wide = { w: 1900, h: 600, aspect: 1.6 };
  assert.deepEqual(boardLayout({ ...wide, open: true }).box, boardLayout({ ...wide, open: false }).box);
  const mid = { w: 1200, h: 600, aspect: 1.6 }; const shut = boardLayout({ ...mid, open: false }); const open = boardLayout({ ...mid, open: true });
  assert.equal(shut.box.w - open.box.w, BOARD.MAT - BOARD.FOLD); assert.ok(!shut.stack);
  assert.equal(shut.box.w, 1200 - BOARD.FOLD - BOARD.TASK - BOARD.PAD * 2);
  const small = boardLayout({ w: 1020, h: 900, aspect: 1.6, open: true }); assert.ok(small.stack); assert.equal(small.box.w, 1020 - BOARD.PAD * 2);
  assert.equal(boardLayout({ w: 1400, h: 60, aspect: 1.6, open: false }).box.h, BOARD.MIN_H, '창이 아주 낮아도 이보다 작아지지 않는다');
  // 쌓으면 아래 줄까지 한 화면에 넣을 수 없으니, 그림만은 다 보이는 높이까지 키운다
  assert.deepEqual(boardLayout({ w: 1018, h: 490, aspect: 1.6, open: false }).box, { w: 986, h: 616 });
  assert.equal(boardLayout({ w: 1018, h: 300, aspect: 1.6, open: false }).box.h, 300 + BOARD.UNDER);
  // 그림이 낮은 창에 맞춰 작아져 옆이 남으면, 그 자리를 지금 할 일 칸이 조금 받는다
  assert.deepEqual([shut.task, boardLayout({ ...wide, open: false }).task], [BOARD.TASK, BOARD.TASK_MAX]);
  const some = boardLayout({ w: 1400, h: 600, aspect: 1.6, open: false }); assert.equal(some.task, BOARD.TASK + (1400 - 44 - 300 - 32 - some.box.w));
});

test('기울인 그림은 완성 크기가 한두 점 달라도 같은 비율로 놓는다', () => {
  assert.equal(pictureAspect(2048, 1152), pictureAspect(1999, 1125)); assert.equal(pictureAspect(864, 1536), 9 / 16);
  assert.equal(pictureAspect(1000, 700), 1000 / 700, '정해 둔 비율이 아니면 그 그림의 비율');
});

test('작화지 맨 아래의 러프: 기울인 컷은 그린 그대로, 아니면 PD 가 읽는 것', () => {
  const r = { small: 's', orig: null, annotated: 'a', tilt: 0 };
  assert.equal(roughShown(r, true), 'a'); assert.equal(roughShown(r, false), 's'); assert.equal(roughShown({ ...r, annotated: null }, true), 's');
  // PD 에게 가는 러프는 수평으로 돌려 흰 여백이 붙어 있어서, 거기 찍은 자리는 완성 그림과 맞지 않는다
  const tilted = { small: 's', orig: 'o', annotated: 'a', tilt: 6 }; assert.equal(roughShown(tilted, true), 'o'); assert.equal(roughShown(tilted, false), 'o');
});

test('PD 요약은 첫 문장과 나머지로', () => {
  assert.deepEqual(firstSentence('주차장을 낮은 눈높이로 봤어요. 차는 세 대예요. 뒤는 나무예요.'), ['주차장을 낮은 눈높이로 봤어요.', '차는 세 대예요. 뒤는 나무예요.']);
  assert.deepEqual(firstSentence('높이 1.5m 에서 본 거실이에요'), ['높이 1.5m 에서 본 거실이에요', '']);
  assert.deepEqual(firstSentence('첫 줄\n둘째 줄'), ['첫 줄', '둘째 줄']); assert.deepEqual(firstSentence(''), ['', '']);
});

test('기억하는 스위치: 처음 값, 바꾼 값, 깨진 값', () => {
  assert.deepEqual([benchPrefs.get('matOpen'), benchPrefs.get('autoDraw'), benchPrefs.get('lifted'), benchPrefs.get('after')], [null, false, false, { noise: true, upscale: false, save: false }]);
  benchPrefs.set('matOpen', false); benchPrefs.set('after', { noise: false, upscale: true, save: true });
  assert.equal(benchPrefs.get('matOpen'), false); assert.deepEqual(benchPrefs.get('after'), { noise: false, upscale: true, save: true });
  assert.deepEqual([...kept.keys()].sort(), ['bae-gyeong.after', 'bae-gyeong.matOpen']);
  kept.set('bae-gyeong.after', '{"noise":1'); kept.set('bae-gyeong.lifted', '"예"');
  assert.deepEqual(benchPrefs.get('after'), { noise: true, upscale: false, save: false }); assert.equal(benchPrefs.get('lifted'), false);
});

test('그림이 나오기 전에 주문서를 다시 만들면 찍어 둔 것이 새 작업으로 따라간다', () => {
  const pin: BaeMark = { id: 'm1', kind: 'pin', x: 0.5, y: 0.5, say: '간판을 지워 줘' }; const S = () => useBaeMarks.getState();
  useBaeMarks.setState({ books: {} }); S().put('old', { marks: [pin] }); S().move('old', 'new');
  assert.deepEqual([S().books.old, S().books.new.marks], [undefined, [pin]]);
  const same = S().books; S().move('none', 'new'); assert.equal(S().books, same, '옮길 것이 없으면 그대로');
});
