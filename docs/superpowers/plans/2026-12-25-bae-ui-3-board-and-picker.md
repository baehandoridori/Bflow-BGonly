# BAE경 화면 손보기 3: 그림판과 고르는 창 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 그림판의 도구가 이름과 쓰임새로 읽히고 말이 한 가지로 맞고, 만든 그림을 어디서나 같은 창에서 골라 넣는다.

**Architecture:** 그림판 엔진(`Board.ts`)은 그대로 두고 화면(`BoardView`)의 도구 줄만 부품 하나로 새로 짓는다. 엔진에 더하는 것은 보내지 않는 밑그림 층 하나다. 고르는 창은 어디서든 `openPick(...)` 을 부르면 고른 그림들이 돌아오는 창 하나이고, 묶기와 찾기는 순수 계산이다.

**Tech Stack:** 묶음 1과 같다. 말 시험은 `typescript` 의 구문 읽기를 쓴다.

**Spec:** `docs/superpowers/specs/2026-12-25-bae-gyeong-ui-design.md` (5.4 · 5.5)

## Global Constraints

묶음 1의 것 그대로. 이 묶음에 더하는 것:

- 말 바꾸기는 화면 글에만 한다. PD 에게 가는 글, 영어 주문서, 그림판 도구의 값 이름(`mark` · `select` · `guide` …), 저장되는 칸 이름은 그대로다.
- 굵기 4 · 10 · 24, 틈 0 · 4 · 10, 색 14칸은 지금 값 그대로다.
- 깔아 둔 밑그림과 표시 층은 그림 모델에도 PD 에도 가지 않는다.
- 팀 그림 탭은 검수자와 관리자에게만 보인다.
- 고른 그림이 어느 기록인지 늘 함께 넘긴다. 파일이면 `null`.

## Review Focus

1. **한글을 조합하는 중에 찾기**: '편의ㅈ', '편읮'까지 쳤을 때도 '편의점 앞'이 남아 있다 (Task 5).
2. **앞 버전의 초안**: 어느 기록인지 적힌 것이 없는 초안도 그대로 열린다 (Task 7).
3. **원본이 없는 그림을 고름**: 미리보기로 들어가고 그렇다고 적힌다 (Task 6).
4. **고르는 창을 닫는 사이에 그림이 읽힘**: 닫은 뒤에는 아무것도 들어가지 않는다 (Task 6).
5. **그려서 알려 주기에서 아무것도 안 그리고 '됐어요'**: 고칠 곳이 늘지 않는다. 초안의 그림판은 그대로다 (Task 4).

---

## 파일 지도

| 파일 | 맡는 일 |
|---|---|
| `make/board/boardText.ts` | 도구의 이름 · 예전 이름 · 설명 한 줄 · 다섯 묶음 |
| `make/board/BoardTools.tsx` · `BoardWindow.tsx` · `BoardPreviews.tsx` (새로), `BoardView.tsx` · `Board.ts` | 도구 줄 · 그림판 창 · 작은 그림 둘 · 밑그림 층 |
| `src/shared/bae/edit/ink.ts` (새로), `home/InkBoard.tsx` (새로) | 그려서 알려 주기 |
| `pick/pickModel.ts` · `usePick.ts` · `PickWindow.tsx` · `PickButtons.tsx` · `pick.css` (새로) | 고르는 창 |
| `src/shared/bae/hangulKeys.ts` (새로) · `lineage.ts` | 조합 중에도 찾기와 조사 고르기 · 장소 이름과 시간대를 줄을 따라 올라가 읽기 (묶음 5도 쓴다) |
| `state/screenWords.ts` (새로) | PD 에게 가는 글을 고치지 않고 화면에서만 새 말로 보여 주기 |

자리는 모두 `src/features/bae-gyeong/` 아래다(`src/shared/…` 만 예외).

---

### Task 1: 한 가지 말로

**Files:** Create `state/screenWords.ts`(순수) · Modify `make/board/boardText.ts`, `make/board/BoardView.tsx`, `make/waitWords.ts`, `make/inputs.ts`, `windows/*.tsx`, `state/baeViewModel.ts`, `state/useBaeMake.ts`, `state/BaeMakeLayer.tsx`, `home/*.tsx`, `records/*.tsx`, `src/shared/bae/feedbackExport.ts`(이름표 두 줄) · Test Create `tests/baeGyeongWords.test.ts`, Modify `tests/baeGyeongFeedbackExport.test.ts:177` 과 옛말을 적어 둔 시험

**Interfaces — Produces:** `TOOL_TEXT: Record<BoardTool, { name: string; was: string | null; desc: string }>` · `screenWords(text: string): string`(공용 글과 예전 기록의 글을 화면에 낼 때만 새 말로)

- [ ] **Step 1: 실패하는 시험.** 화면 폴더의 `.ts` · `.tsx` 를 `ts.createSourceFile` 로 읽어 글자(문자열 · 템플릿 조각 · JSX 글)만 모은다. 주석, `was:` 칸, `state/screenWords.ts` 는 보지 않는다. 소스를 읽는 시험은 이것 하나만 예외다(설계 5.4 가 시험으로 지키라고 한 것).

```ts
const OLD = ['페인트통', '스포이드', '선 사이 틈', '메모 펜', '레퍼런스', '개발자 지문', 'AI 이미지'];
test('옛말이 화면 글에 남지 않았다', () => {
  const left = texts('src/features/bae-gyeong').filter(({ text }) => OLD.some((w) => text.includes(w)));
  assert.deepEqual(left.map((t) => `${t.file}: ${t.text}`), []);
});
test('도구의 새 이름과 예전 이름', () => {
  const n = (k) => [TOOL_TEXT[k].name, TOOL_TEXT[k].was];
  assert.deepEqual([n('fill'), n('picker'), n('mark'), n('arrow'), n('text'), n('select'), n('guide'), n('pen')],
    [['면 채우기', '페인트통'], ['색 집기', '스포이드'], ['빨간 펜', '메모 펜'], ['빨간 화살표', '화살표'], ['빨간 글씨', '글씨'], ['메모 고르기', '메모'], ['투시선 옮기기', '가이드'], ['펜', null]]);
});
test('공용 글은 그대로 두고 화면에 낼 때만 새 말로', () => {
  assert.equal(screenWords('이 장소의 그림체 기준이라 레퍼런스 이미지 예시는 보내지 않아요.'), '이 장소의 그림체 기준이라 그림체 예시는 보내지 않아요.');
  assert.equal(screenWords('레퍼런스는 두고 레퍼런스를 더해 레퍼런스와 레퍼런스로'), '참고 그림은 두고 참고 그림을 더해 참고 그림과 참고 그림으로'); assert.equal(screenWords('개발자 지문이'), '꼭 지킬 말이');
});
```

- [ ] **Step 2:** `node --test tests/baeGyeongWords.test.ts` → FAIL.
- [ ] **Step 3: 구현.** 바꾸는 말은 설계 5.4 의 표 열 줄 그대로. '예전 이름: 페인트통' 꼴은 단추의 설명(`title` 과 설명 한 줄)에만 붙인다. '메모' 가운데 도장 메모 · PD메모 · 메모 보이기는 그대로 둔다. `AI 이미지 · 사진 (흐리게)` 는 '사진으로 구도만', `{ } 개발자 지문` 은 '꼭 지킬 말'. 표에 없는 '레퍼런스 이미지 예시'(팀 배경에서 고른 그림체 보기)는 참고 그림과 헷갈리지 않게 '그림체 예시'.

  **고치지 않는 공용 글**: `order/finish.ts` 의 `orderPhrases` 와 PD 알림 줄, `place/items.ts` 의 `baeStyleForPlace` 안내. HTML 의 글과 견주는 시험이 지키는 글이다. 이 글과 예전 기록의 PD 알림은 화면에 내는 자리(`baeViewModel.ts` 의 `stylePlaceHint` 와 주문서 칸의 알림)에서 `screenWords` 를 거친다.
- [ ] **Step 4:** `npm run test:bae` → 실패 0. **`baeGyeongOrder` · `baeGyeongPlace` · `baeGyeongAngleRequests` 의 기대 글은 한 글자도 고치지 않는다.** 이 셋이 걸리면 바꾼 자리가 잘못된 것이다. 커밋 `BAE경: 화면의 말을 한 가지로 맞추기`.

### Task 2: 이름이 보이는 도구 줄

**Files:** Create `make/board/BoardTools.tsx` · Modify `make/board/BoardView.tsx`(도구 줄 L94~121, 설명 줄 L132~145), `make/board/board.css`, `state/benchPrefs.ts`(`boardNames: boolean`, 처음 켜짐) · Test `tests/baeGyeongBoardTools.test.ts`

**Interfaces — Produces:**

```ts
// boardText.ts
export type BoardAct = 'undo' | 'redo' | 'clearPaint' | 'clearNotes' | 'clearAll';
export const TOOL_GROUPS: { title: string; tools: BoardTool[]; acts: BoardAct[] }[];
export const ACT_TEXT: Record<BoardAct, { name: string; desc: string }>;
export function toolOptions(t: BoardTool): ('width' | 'fillMode' | 'gap')[];
// BoardTools.tsx
export function BoardTools({ board, u }: { board: Board; u: BoardUi }): JSX.Element;
```

- [ ] **Step 1: 실패하는 시험**

```ts
test('다섯 묶음', () => {
  assert.deepEqual(TOOL_GROUPS.map((g) => g.title), ['그림에 들어가요', 'PD만 읽어요', '옮기기', '되돌리기', '지우기']);
  assert.deepEqual(TOOL_GROUPS.map((g) => [...g.tools, ...g.acts]), [['pen', 'line', 'rect', 'ellipse', 'fill', 'eraser', 'picker'], ['arrow', 'text', 'mark'], ['select', 'guide'], ['undo', 'redo'], ['clearPaint', 'clearNotes', 'clearAll']]);
  assert.deepEqual(['clearPaint', 'clearNotes', 'clearAll'].map((a) => ACT_TEXT[a].name), ['그림만', '메모만', '전부']);
});
test('고른 도구의 옵션만', () => { assert.deepEqual([toolOptions('pen'), toolOptions('rect'), toolOptions('fill'), toolOptions('picker')], [['width'], ['width', 'fillMode'], ['gap'], []]); });
```

- [ ] **Step 2:** FAIL 을 보고 **Step 3: 구현.** 단추 = 아이콘 + 이름, 스위치 '이름 보이기'로 끈다(기억, 끄면 `aria-label` 은 남는다). 설명 한 줄은 도구 줄 바로 아래 **정해진 자리**에 나오고 올리거나 초점이 갈 때 바뀐다(높이는 늘 한 줄이라 아래가 밀리지 않는다). 옵션은 고른 도구 바로 옆: 굵기 '가늘게 · 보통 · 굵게', '테두리만 / 안쪽도 채우기', '선이 끊긴 곳도 채우기: 끔 · 조금 · 많이'. 색 14칸과 직접 고르기, 기준 배경 색은 늘 펼쳐 둔다. 비율 · 전체 보이기/꽉 채우기 · 불러온 이미지 빼기 · 메모 보이기 · 투시 가이드 · 사진 같다는 안내는 지금 자리에 남긴다. 좁은 자리(재료 창 안)에서는 묶음째 줄을 바꾼다.
- [ ] **Step 4:** PASS. 앱 엔진에서: 너비 390 과 재료 창 안에서 도구가 하나도 잘리지 않는다. 획 하나 · 빨간 메모 하나 · 불러온 그림 하나를 둔 채 '그림만' · '메모만' · '전부'를 저마다 누르고 되돌리면 `exportClean()` · `exportAnnotated()` 의 바이트가 누르기 전과 같다. 커밋 `BAE경: 그림판 도구에 이름을 보이고 쓰임새로 묶기`.

### Task 3: 그림판 창과 바닥 셋

**Files:** Create `make/board/BoardWindow.tsx`, `make/board/BoardPreviews.tsx` · Modify `make/board/Board.ts`(밑그림 층), `state/useBaeMake.ts`(`Win` 에 `'board'`), `state/BaeMakeLayer.tsx`, `home/MatPane.tsx` 와 재료 창(러프를 누르면 이 창) · Test 앱 엔진 확인(Step 2)

**Interfaces — Produces:** `Board.setUnder(src: string | null, alpha?: number): Promise<void>`(처음 0.62) · `Board.under(): string | null` · `BoardPreviews({ board })` · `BoardWindow({ board, onClose, foot? })`

- [ ] **Step 1: 구현.** 밑그림은 종이 층과 칠 층 사이에 따로 둔 화면용 층에만 그린다. `exportClean` · `exportAnnotated` · `serialize` · 면 채우기가 읽는 층에는 넣지 않는다. 색 집기만은 칠이 없는 자리에서 밑그림의 본래 색(흐려지기 전)을 읽는다. 창의 머리에 바닥 셋: '빈 종이' / '러프'(불러온 그림 — 러프 스케치 · 사진으로 구도만) / '만든 그림 위에'(고르는 창, Task 7 전까지는 파일). 넓은 자리(너비 1100 이상)에서는 오른쪽에 작은 그림 둘: '그림 모델이 받는 그림'(`exportClean`) · 'PD가 읽는 그림'(`exportAnnotated`). 마지막 획 뒤 0.4초에 한 번만 다시 그린다. 재료 창의 그림판과 같은 엔진 · 같은 초안이다.
- [ ] **Step 2: 앱 엔진에서.** 획 하나와 빨간 메모 하나를 두고 `setUnder(그림)` 의 앞뒤를 견준다: `exportClean()` · `exportAnnotated()` 의 바이트와 `rev` 가 같고, `await serialize()` 에 밑그림이 없다. 깐 채로 면 채우기를 해도 밑그림의 선에서 멈추지 않고, 색 집기는 밑그림의 본래 색을 집는다.
- [ ] **Step 3:** `npm run test:bae` · `npm run typecheck` → PASS. 커밋 `BAE경: 러프를 누르면 바로 열리는 그림판 창, 만든 그림 위에 따라 그리기`.

### Task 4: 그려서 알려 주기

**Files:** Create `src/shared/bae/edit/ink.ts`, `home/InkBoard.tsx` · Modify `home/FixPane.tsx`, `state/useBaeFix.ts` · Test `tests/baeGyeongInk.test.ts`

**Interfaces — Produces:** `inkLoop(painted: Uint8Array, g: MendGrid): [number, number][] | null`(칠한 칸을 감싼 고리, 0~1) · `BaeFixState.ink: { markId: string; paint: Blob | null; notes: Blob | null } | null` · `InkBoard({ target, start, onDone(r: { paint, notes, loop } | null), onClose })`

- [ ] **Step 1: 실패하는 시험**

```ts
test('그린 것을 감싼 고리', () => {
  const g = { w: 40, h: 20 }, p = new Uint8Array(800); for (let y = 5; y < 9; y++) for (let x = 10; x < 20; x++) p[y * 40 + x] = 1;
  const l = inkLoop(p, g), xs = l.map((q) => q[0]), ys = l.map((q) => q[1]); assert.ok(l.length <= 40);
  assert.ok(Math.min(...xs) <= 10 / 40 && Math.max(...xs) >= 20 / 40 && Math.min(...ys) <= 5 / 20 && Math.max(...ys) >= 9 / 20); assert.ok(Math.min(...xs) >= 8 / 40 && Math.max(...xs) <= 22 / 40);
});
test('아무것도 안 그렸으면 고칠 곳이 늘지 않는다', () => { assert.equal(inkLoop(new Uint8Array(800), { w: 40, h: 20 }), null); });
test('그린 것이 있으면 전체여도 지금 그림을 보고 그린다', () => { assert.equal(fixRoute('order', { scope: 'all', ink: true, changed: [] }).by, 'picture'); });
```

- [ ] **Step 2:** FAIL 을 보고 **Step 3: 구현.** `createBoard()` 를 하나 더 만들어 띄운다(`memory` 없이 — 초안과 섞이지 않는다). 바닥은 `setUnder(지금 그림, 1)` 이다. '됐어요'를 누르면 `kind: 'ink'`, `pts = inkLoop(…)`, 말 '그린 대로'인 고칠 곳 하나가 들어가고, 다시 누르면 그 그림을 이어 그린다. `go()` 에서 `images[0]` = 지금 그림 + 칠한 것, `note.marked` = 거기에 빨간 것과 번호까지, `source` = 칠하지 않은 지금 그림, `editPrompt` 의 `ink` 를 켠다. 끼우는 셈은 동그라미와 같다(`markCells` 가 `ink` 를 `loop` 처럼 다룬다).
- [ ] **Step 4:** PASS. 시험용 통로로 칠한 것이 `images[0]` 에는 있고 `source` 에는 없는 것을 본다. 커밋 `BAE경: 고칠 곳을 그려서 알려 주기`.

### Task 5: 고르는 창의 계산

**Files:** Create `pick/pickModel.ts`, `src/shared/bae/hangulKeys.ts` · Modify `src/shared/bae/lineage.ts` · Test `tests/baeGyeongPick.test.ts`

**Interfaces — Produces:**

```ts
// hangulKeys.ts
export function hangulKeys(s: string): string;                                       // 두벌식으로 친 낱글자 차례, 빈칸은 뺀다 ('편의점' → 'ㅍㅕㄴㅇㅡㅣㅈㅓㅁ')
export function eulReul(word: string): '을' | '를';                                   // 끝소리로 고른다. 한글이 아니면 '를'
// lineage.ts — 자기 것 → 기준 → 그 기준의 기준 … (묶음 5의 기록 화면도 쓴다)
export function baePlaceNameOf(id: string, byId: ReadonlyMap<string, BaeLineJob>): string | null;
export function baeTimeOf(id: string, byId: ReadonlyMap<string, BaeLineJob>): string | null;     // 시간대 id
// pickModel.ts
export interface PickRow { id: string; name: string; place: string | null; kind: string; by: string; said: string; at: number; thumb: string; aspect: number }
export interface PickGroup { title: string; here: boolean; rows: PickRow[] }
export function pickMatch(r: PickRow, q: string): boolean;
export function pickGroups(rows: readonly PickRow[], o: { q: string; here: string | null; exclude?: readonly string[] }): PickGroup[];
export function pickToggle(sel: readonly string[], id: string, max: number): string[];   // 한 장 자리는 바뀌고, 여러 장 자리는 차면 그대로
```

- [ ] **Step 1: 실패하는 시험**

```ts
test('조합하는 중에도 찾는다', () => {
  const r = row({ name: '저녁', place: '편의점 앞' }); for (const q of ['편', '편의', '편읮', '편의ㅈ', '편의저', '편의점앞', '저녀']) assert.equal(pickMatch(r, q), true, q);
  assert.equal(pickMatch(r, '골목'), false); assert.equal(pickMatch(r, ''), true); assert.equal(pickMatch(row({ said: '간판을 지워 줘' }), '간판'), true);
});
test('낱말을 띄워 치면 모두 있어야 한다', () => { assert.equal(pickMatch(row({ name: '저녁', place: '편의점 앞' }), '편의점 저녁'), true); assert.equal(pickMatch(row({ name: '낮', place: '편의점 앞' }), '편의점 저녁'), false); });
test('을 · 를', () => { assert.deepEqual(['골목', '교실', '거실 낮', '소파', '4K'].map(eulReul), ['을', '을', '을', '를', '를']); });
test('지금 장소가 맨 위, 그다음은 최근에 만든 장소, 안 적은 것은 끝', () => {
  const g = pickGroups([row({ id: 'a', place: '골목', at: 5 }), row({ id: 'b', place: '거실', at: 1 }), row({ id: 'c', place: null, at: 9 }), row({ id: 'd', place: '골목', at: 7 })], { q: '', here: '거실' });
  assert.deepEqual(g.map((x) => [x.title, x.here, x.rows.map((r) => r.id)]), [['지금 장소', true, ['b']], ['골목', false, ['d', 'a']], ['장소를 안 적은 그림', false, ['c']]]);
});
test('고른 차례', () => { assert.deepEqual(pickToggle(['a'], 'b', 3), ['a', 'b']); assert.deepEqual(pickToggle(['a', 'b'], 'a', 3), ['b']); assert.deepEqual(pickToggle(['a'], 'b', 1), ['b']); assert.deepEqual(pickToggle(['a', 'b', 'c'], 'd', 3), ['a', 'b', 'c']); });
test('장소와 시간대는 줄을 따라 올라가 읽는다', () => {
  const by = new Map([rec('a', null, { placeName: '골목', time: 'day' }), rec('b', 'a', {}), rec('c', 'b', { time: 'night' }), rec('d', 'c', { placeName: '거실' }), rec('x', 'y', {}), rec('y', 'x', {})].map((v) => [v.id, v]));
  assert.deepEqual(['b', 'c', 'd', 'x'].map((i) => baePlaceNameOf(i, by)), ['골목', '골목', '거실', null]); assert.deepEqual(['b', 'c', 'd'].map((i) => baeTimeOf(i, by)), ['day', 'night', 'night']);
});
```

- [ ] **Step 2:** FAIL 을 보고 **Step 3: 구현.** 겹모음과 겹받침은 치는 차례대로 푼다(ㅢ → ㅡㅣ, ㄳ → ㄱㅅ). 찾는 칸은 이름 · 장소 · 종류 · 만든 사람 · 적은 말(설명, 고칠 때 적은 말). 띄어 쓴 낱말은 저마다 들어 있어야 한다.
- [ ] **Step 4:** PASS. 커밋 `BAE경: 그림을 장소로 묶고 조합 중에도 찾는 계산`.

### Task 6: 고르는 창

**Files:** Create `pick/usePick.ts`, `pick/PickWindow.tsx`, `pick/PickButtons.tsx`, `pick/pick.css` · Modify `state/BaeMakeLayer.tsx`(창을 한 번만 단다), `state/benchPrefs.ts`(`pickSize`, 처음 158) · Test `tests/baeGyeongPickStore.test.ts`

**Interfaces — Produces:**

```ts
export interface PickOptions { title: string; go: string; max: number; here?: string | null; exclude?: string[]; tab?: 'mine' | 'team' | 'file' }
export interface PickedPicture { jobId: string | null; name: string; blob: Blob; w: number; h: number; preview: boolean }
export interface PickDeps { read(id: string): Promise<{ blob: Blob; preview: boolean }>; measure(b: Blob): Promise<{ w: number; h: number }> }
export function openPick(o: PickOptions, d?: PickDeps): Promise<PickedPicture[]>;    // 그만두면 []. 이미 열려 있으면 앞의 것은 [] 로 끝난다
export function pickTabs(s: { canReview: boolean }): ('mine' | 'team' | 'file')[];   // useBaeStore 의 access.canReview
export function PickButtons(p: { onPick(): void; onFiles(f: File[]): void; label?: string }): JSX.Element;   // '내 그림에서 고르기' · '파일에서 넣기'
```

- [ ] **Step 1: 실패하는 시험.** `usePick.ts` 는 `useBaeJobs` · `useBaeMake` 를 import 하지 않고, 앱이 켜질 때 `BaeMakeLayer` 가 진짜 `PickDeps` 를 건넨다. 그래서 이 파일은 node 에서 돈다.

```ts
const D = { read: async (id) => ({ blob: PNG, preview: id === 'b' }), measure: async () => ({ w: 16, h: 9 }) };
test('닫은 뒤에 읽힌 그림은 들어가지 않는다', async () => { const slow = gate(), p = openPick(OPT, { ...D, read: () => slow.wait }); choose('a'); go(); close(); slow.open({ blob: PNG, preview: false }); assert.deepEqual(await p, []); });
test('고른 차례대로 기록 번호와 함께 돌아온다. 원본이 없으면 미리보기라고 적힌다', async () => {
  const p = openPick({ ...OPT, max: 3 }, D); choose('b'); choose('a'); go();
  assert.deepEqual((await p).map((x) => [x.jobId, x.preview]), [['b', true], ['a', false]]);
});
test('파일에는 기록 번호가 없다', async () => { const p = openPick(OPT, D); addFiles([FILE]); go(); assert.equal((await p)[0].jobId, null); });
test('팀 탭은 볼 수 있는 사람에게만', () => { assert.deepEqual(pickTabs({ canReview: false }), ['mine', 'file']); assert.deepEqual(pickTabs({ canReview: true }), ['mine', 'team', 'file']); });
```

- [ ] **Step 2:** FAIL 을 보고 **Step 3: 구현.** 탭 셋(내 그림 · 팀 그림 · 파일), 찾기, 크기 손잡이 104~300(기억), 장소 묶음, 고른 차례 번호. 한 장 자리는 두 번 누르면 바로 들어간다. 창 위 어디에 놓아도, Ctrl+V 로도 들어간다. 아래에 고른 그림들 · '그만두기' · 하는 일이 적힌 단추(예: '기준으로 넣기'). 원본이 없는 그림을 고르면 '미리보기(긴 변 1600)로 들어가요'. 내 그림은 `useBaeJobs` 의 줄, 팀 그림은 `useBaeTeam` 의 줄을 쓰고 새 조회를 만들지 않는다. 그림이 많아도 보이는 것만 읽게 `loading="lazy"` 와 320 미리보기를 쓴다. 키보드: 화살표로 옮기고 Space 로 고르고 Enter 로 넣는다. 재료 창 위에 겹쳐 뜨므로 Esc 는 이 창만 닫는다.
- [ ] **Step 4:** PASS. 커밋 `BAE경: 어디서나 같은 그림 고르는 창`.

### Task 7: 넣는 자리 잇기

**Files:** Modify `BaeGyeongView.tsx`(시작 줄 '같은 장소 다른 컷' · '불러온 그림 손보기'), `windows/MaterialWindow.tsx`, `home/MatPane.tsx`, `make/board/BoardWindow.tsx`, `home/ImportPick.tsx`, `pick/pickModel.ts`(`materialSentence`), `state/useBaeMake.ts`(`addRefs` · `addBases` 가 고른 그림도 받고 `jobId` 를 간직한다) · Test Modify `tests/baeGyeongPick.test.ts`, `tests/baeGyeongIpc.test.ts`(시작 줄)

**Interfaces — Produces:** `addRefs(v: readonly (File | PickedPicture)[]): Promise<void>` · `addBases(v: readonly (File | Blob | PickedPicture)[]): Promise<void>`(지금 파일을 넘기는 자리는 그대로 된다) · `materialSentence(bases: string[], refs: string[]): string`

| 자리 | `openPick` 의 값 |
|---|---|
| 같은 장소 다른 컷 · 기준 배경 | `{ title: '어느 배경과 같은 장소인가요', go: '기준으로 넣기', max: 3 }` |
| 참고 그림 | `{ title: '무엇을 참고할까요', go: '참고로 넣기', max: 4 }` |
| 불러온 그림 손보기 | `{ title: '어느 그림을 손볼까요', go: '이 그림 고르기', max: 1 }` |
| 그림판의 '그림 불러오기' · '만든 그림 위에' | `{ title: '어느 그림을 깔까요', go: '그림판에 깔기', max: 1 }` |
| 같은 방의 다른 그림(묶음 4) · 기준 정하기(묶음 5) | `max: 8` · `max: 1` |

`max` 는 이미 넣은 장수를 뺀 값이다. `here` 는 지금 초안의 장소 이름.

- [ ] **Step 1: 실패하는 시험**

```ts
test('재료를 한 문장으로', () => {
  assert.equal(materialSentence(['편의점 앞 저녁'], ['골목']), '“편의점 앞 저녁”을 기준으로, “골목”을 참고해서 그려요'); assert.equal(materialSentence([], ['골목', '거실']), '“골목”, “거실”을 참고해서 그려요');
  assert.equal(materialSentence(['교실'], []), '“교실”을 기준으로 그려요'); assert.equal(materialSentence([], []), '');
});
```

- [ ] **Step 2:** FAIL 을 보고 **Step 3: 구현.** 넣는 자리마다 `PickButtons` 두 개가 늘 보인다. '같은 장소 다른 컷'은 고르는 창부터 열고, 고르면 재료 창이 기준 배경이 든 채로 열린다. 그만두면 아무 일도 없다. '불러온 그림 손보기'에서 내 기록의 그림을 고르면 고치기 · 다른 각도로는 그 기록에서 이어진다(부모가 남는다). 조사는 `eulReul`(Task 5).
- [ ] **Step 4:** `npm run test:bae` → PASS. 앱 엔진에서: 기준 하나(기록 a)와 참고 둘(파일 하나, 기록 r)을 골라 넣고 그리면 시험용 기록의 `summary.from` 이 `{ bases: ['a'], refs: [null, 'r'], rough }` 다. 기록 번호를 뺀 앞 버전 모양의 초안을 넣고 열면 재료가 그대로 나온다. 커밋 `BAE경: 기준 · 참고 · 그림판 · 손보기가 같은 창에서 그림을 고르기`.

### Task 8: 확인과 마무리

**Files:** Modify `DEVLOG/update-notes.json`, `CLAUDE.md`, `package.json` · Create(레포 밖) `C:/BAE_stage0/harness/ui3.mjs`

- [ ] **Step 1: 숨은 창으로 확인.** 도구 이름 켜고 끄기, 바닥 셋, 그려서 알려 주기 → 고쳐 그리기, 네 자리에서 고르는 창(파일 · 끌어다 놓기 · 붙여넣기 포함), 재료 창의 한 문장. 찾는 칸에 조합 중인 글자를 넣어 본다. 한 바퀴 확인 목록.
- [ ] **Step 2:** PD 요청 글이 앞 버전과 글자까지 같은지: `baeGyeongOrder` · `baeGyeongAngleRequests` 의 기대 글 파일에 바뀐 줄이 없다(`git diff --stat tests/fixtures/bae`).
- [ ] **Step 3: 검토 한 번** → 반영.
- [ ] **Step 4:** 업데이트 안내('그림판 도구에 이름이 생기고, 만든 그림을 바로 골라 넣어요'), 버전 1.196.0, `npm run build:vite` 한 번, PR.
