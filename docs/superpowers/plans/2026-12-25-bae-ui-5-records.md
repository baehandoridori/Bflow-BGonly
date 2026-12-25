# BAE경 화면 손보기 5: 기록 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 지난 그림이 무엇을 기준으로 나왔고 무엇을 참고했는지 액자에서 선으로 보이고, 모으고 · 포개고 · 정렬하고 · 크기를 바꾸고, 거기서 다음 일을 바로 시작한다.

**Architecture:** 화면 없이 도는 셋이 뼈대다: 기록에서 이어짐을 읽어 표로 만드는 `model.ts`, 카드와 묶음이 놓일 자리를 정하는 `layout.ts`, 선이 지나갈 길을 정하는 `lines.ts`. 화면(`RecordBoard`)은 카드를 한 벌만 두고 자리만 바꾼다(transform). 작업대 아래와 기록 탭, 팀 기록이 같은 부품과 같은 설정을 쓴다.

**Tech Stack:** 묶음 1과 같다. 선은 SVG.

**Spec:** `docs/superpowers/specs/2026-12-25-bae-gyeong-ui-design.md` (5.7 · 6장)

## Global Constraints

묶음 1의 것 그대로. 이 묶음에 더하는 것:

- 선은 그림과 이름을 가리지 않는다. 세로는 칸 사이로만, 가로는 줄 사이로만 간다. 시험이 0 을 지킨다.
- 300장에서 이어짐 읽기 · 묶기 · 자리 · 선을 모두 더해 0.1초 안이다.
- 장소 이름과 시간대는 그림마다 복사해 두지 않고 줄을 따라 올라가 읽는다.
- 새 조회를 되풀이하지 않는다. '더 불러오기'와 목록 밖의 기준 한 건은 사람이 눌렀을 때만 받는다.
- 기준 정하기 · 장소 이름 · 이름은 만든 사람만. 돌고 도는 잇기는 만들지 못한다.
- 지금 되는 것(찾기 · 이름 붙이기 · 도장과 새 도장 · 사람 · 기간 · 종류 · 여러 건 확인함 · 더 보기 · 피드백 내보내기 · 전체 기록)은 그대로 된다.

## Review Focus

1. **기준이 받은 목록 밖에 있는 그림**: 외톨이처럼 보이지 않고 '기준이 목록 밖에 있어요'라고 적히며, 누르면 그 한 건을 받아 보여 준다 (Task 1 · 5).
2. **숨긴 기록이나 지워진 기록이 기준**: 선 없이 이름만 남고 화면이 멈추지 않는다 (Task 1).
3. **돌고 도는 잇기가 이미 적힌 기록**: 한 번 지난 그림에서 멈춘다 (Task 1).
4. **기록이 한 장도 없거나 한 장뿐**: 빈 안내가 지금처럼 나오고, 한 장이면 모으기 줄이 화면을 채우지 않는다 (Task 1 · 3).
5. **이름을 안 붙인 그림이 많음**: 지금 규칙(설명이나 요약의 앞부분)으로 보이고 이름순 정렬이 흔들리지 않는다 (Task 1).

---

## 파일 지도

| 파일 | 맡는 일 |
|---|---|
| `records/model.ts` (새로) | 이어짐 표 · 가족 · 묶기 · 정렬 · 한 문장 |
| `records/layout.ts` · `records/lines.ts` (새로) | 액자 · 이어진 그림 · 목록의 자리, 선의 길 |
| `records/RecordBoard.tsx` · `RecordCard.tsx` · `RecordTools.tsx` · `records.css` (새로) | 세 보기의 화면, 보기 · 모으기 · 정렬 · 크기 줄 |
| `records/RecordSide.tsx` (새로) · `state/useBaeLine.ts` (새로) | 고른 그림의 오른쪽 칸, 기준 정하기와 장소 이름 |
| `records/RecordList.tsx` · `TeamRecords.tsx` · `state/useBaeJobs.ts` · `BaeGyeongView.tsx` | 머리와 거르기 줄은 남기고 몸통을 `RecordBoard` 로 |

---

### Task 1: 이어짐 표와 묶기

**Files:** Create `records/model.ts` · Modify `src/shared/bae/lineage.ts` · Test `tests/baeGyeongRecordModel.test.ts`

**Interfaces — Consumes:** `baeBaseIdOf` · `baeRefIdsOf` · `baeAncestors` · `baePlaceNameOf` · `baeTimeOf`. **Produces:**

```ts
export type RecBy = 'kin' | 'place' | 'sky' | 'when' | 'none';
export type RecSort = 'new' | 'old' | 'name' | 'kin';
export type RecSky = 'day' | 'sunset' | 'night' | null;              // 그림자 없는 낮은 낮, 그림자 없는 밤은 밤
export interface RecNode { id: string; name: string; at: number; base: string | null; far: string | null; refs: string[]; place: string | null; sky: RecSky; kind: BaeJobKind; by: string; rough: string | null; aspect: number }   // far = 목록 밖에 있는 기준의 id
export interface RecGraph { nodes: RecNode[]; byId: ReadonlyMap<string, RecNode>; kids: ReadonlyMap<string, readonly string[]>; users: ReadonlyMap<string, readonly string[]>; family: ReadonlyMap<string, string>; ties: ReadonlyMap<string, number>; depth: ReadonlyMap<string, number> }
export function recGraph(jobs: readonly BaeJob[], nameOf: (j: BaeJob) => string): RecGraph;
export interface RecGroup { id: string; title: string; kin: boolean; lone: boolean; units: string[][]; count: number; span: string; rough: string | null }   // unit = 갈라지지 않게 함께 놓을 그림들
export function recGroups(g: RecGraph, o: { by: RecBy; sort: RecSort; hit: (id: string) => boolean }): RecGroup[];
export function slotText(at: number): string;                        // '11월 5일 저녁' (0~6 새벽, 6~12 오전, 12~18 오후, 18~24 저녁)
export function recSentence(j: BaeJob, nameOf: (id: string) => string | null): string;
// lineage.ts
export function baeCanSetBase(id: string, base: string, byId: ReadonlyMap<string, BaeLineJob>): boolean;   // 돌고 도는 잇기를 막는다
```

- [ ] **Step 1: 실패하는 시험**

```ts
const G = () => recGraph([rec('a', { at: 1 }), rec('b', { parent: 'a', at: 2 }), rec('c', { parent: 'b', at: 3 }), rec('d', { parent: 'a', at: 4, refs: ['r'] }), rec('r', { at: 0 }), rec('z', { at: 9 })], name);
test('가족: 첫 그림에서 나온 것끼리, 참고로만 쓰인 그림은 가장 많이 쓴 가족에', () => {
  const [kin, lone] = recGroups(G(), { by: 'kin', sort: 'new', hit: all }); assert.equal(kin.id, 'a'); assert.deepEqual(kin.units, [['a'], ['d'], ['b', 'c'], ['r']]);
  assert.deepEqual([lone.title, lone.units], ['아직 이어지지 않은 그림', [['z']]]);
});
test('정렬이 바뀌어도 첫 그림은 앞에 있고 갈래는 흩어지지 않는다', () => { for (const s of ['new', 'old', 'name', 'kin']) { const u = recGroups(G(), { by: 'kin', sort: s, hit: all })[0].units; assert.deepEqual(u[0], ['a'], s); assert.ok(u.some((x) => x.join() === 'b,c'), s); } });
test('묶음의 차례도 같이 바뀐다', () => { assert.deepEqual(titles('place', 'new'), ['골목', '거실', '장소를 안 적은 그림']); assert.deepEqual(titles('place', 'old'), ['거실', '골목', '장소를 안 적은 그림']); assert.deepEqual(titles('sky', 'new'), ['낮', '노을', '밤', '적히지 않은 그림']); });
test('만든 때', () => { assert.equal(slotText(+new Date(2026, 10, 5, 19)), '11월 5일 저녁'); assert.equal(slotText(+new Date(2026, 10, 5, 5, 59)), '11월 5일 새벽'); });
test('기준이 목록 밖이거나 돌고 돌아도 멈추지 않는다', () => {
  const g = recGraph([rec('x', { parent: 'gone' }), rec('p', { parent: 'q' }), rec('q', { parent: 'p' })], name); assert.deepEqual([g.byId.get('x').base, g.byId.get('x').far], [null, 'gone']); assert.ok(recGroups(g, { by: 'kin', sort: 'new', hit: all }).length);
});
test('돌고 도는 잇기를 막는다', () => { assert.equal(baeCanSetBase('a', 'c', BY), false); assert.equal(baeCanSetBase('a', 'a', BY), false); assert.equal(baeCanSetBase('z', 'c', BY), true); });
test('한 장도 없거나 한 장뿐이거나, 이름도 때도 같거나', () => {
  const g = (jobs) => recGroups(recGraph(jobs, name), { by: 'kin', sort: 'name', hit: all }); assert.deepEqual(g([]), []); assert.equal(g([rec('a', {})]).length, 1);
  assert.deepEqual(g(['n3', 'n1', 'n2'].map((id) => rec(id, { at: 5, name: '같은 이름' })))[0].units.flat(), ['n1', 'n2', 'n3']);
});
test('한 문장', () => {
  assert.equal(recSentence(rec('b', { kind: 'same', parent: 'a', refs: ['r'] }), nm), '“거실 낮”을 기준으로, “소파”를 참고해서 그렸어요.'); assert.equal(recSentence(rec('e', { kind: 'edit', parent: 'a', marks: 2 }), nm), '“거실 낮”에서 2곳을 고쳤어요.');
  assert.equal(recSentence(rec('u', { kind: 'upscale', parent: 'a' }), nm), '“거실 낮”을 4K로 키웠어요.'); assert.equal(recSentence(rec('n', {}), nm), '새로 그린 배경이에요.');
});
```

- [ ] **Step 2:** `node --test tests/baeGyeongRecordModel.test.ts` → FAIL.
- [ ] **Step 3: 구현.** 한 번 훑어 `kids · users` 표를 만들고, 가족과 깊이는 적어 두며 구한다(그림마다 전체를 다시 훑지 않는다). '최근'은 `createdAt`. 가족의 차례는 그 안에서 가장 최근(또는 가장 오래된) 그림으로 정한다. 정렬이 같으면 만든 때, 그다음 id 로 갈라 흔들리지 않게 한다. 나머지 문장: 다른 각도 '“…”을 다른 각도에서 그렸어요.', 노이즈 제거 '“…”에서 노이즈를 뺐어요.', 레이어 '“…”을 레이어로 나눴어요.', 전체 고치기 '“…”을 전체 다시 그렸어요.', 불러온 그림 '파일에서 불러온 그림이에요.' 조사는 묶음 3의 `eulReul`(`src/shared/bae/hangulKeys.ts`)을 쓴다.
- [ ] **Step 4:** PASS. 커밋 `BAE경: 기록의 이어짐을 읽고 모으고 정렬하는 계산`.

### Task 2: 자리와 선

**Files:** Create `records/layout.ts`, `records/lines.ts` · Test `tests/baeGyeongRecordLines.test.ts`

**Interfaces — Produces:**

```ts
export interface RecBox { id: string; x: number; y: number; w: number; ih: number; h: number; pile?: number }   // ih = 그림 높이, h = 이름까지
export interface RecLayout { boxes: ReadonlyMap<string, RecBox>; heads: { id: string; title: string; note: string; open: boolean; x: number; y: number; w: number }[]; trays: { id: string; x: number; y: number; w: number; h: number; rail: number }[]; roughs: { key: string; x: number; y: number; w: number; h: number }[]; height: number }
export interface RecLayOpts { width: number; size: number; open: (groupId: string) => boolean }
export function layFrames(g: RecGraph, groups: readonly RecGroup[], o: RecLayOpts): RecLayout;
export function layTree(g: RecGraph, o: RecLayOpts & { hit: (id: string) => boolean }): RecLayout;       // 장소별 받침, 갈래는 왼쪽에서 오른쪽
export function layList(g: RecGraph, groups: readonly RecGroup[], o: RecLayOpts): RecLayout;             // 이어진 깊이만큼 들여 쓴다 (24px, 좁으면 12px, 셋까지)
export interface RecLine { kind: 'base' | 'ref'; from: string; to: string; pts: [number, number][] }
export function recLines(g: RecGraph, l: RecLayout, view: 'frames' | 'tree', by: RecBy, picked: string | null): RecLine[];
export function linePath(pts: readonly [number, number][]): string;                                      // 모서리를 6px 둥글린 SVG d
```

- [ ] **Step 1: 실패하는 시험.** `families(n, seed)` 는 정해진 씨앗으로 가족 · 갈래 · 참고가 섞인 기록 n 장을 만든다.

```ts
const crossing = (l, boxes) => segments(l.pts).filter((s) => [...boxes.values()].some((b) => cuts(s, { x: b.x + 1, y: b.y + 1, w: b.w - 2, h: b.h - 2 }))).length;
for (const width of [390, 760, 1180, 1440]) for (const size of [96, 158, 280]) for (const by of ['kin', 'place', 'sky', 'when', 'none'])
  test(`액자 ${width} · ${size} · ${by}: 선이 그림과 이름을 가리지 않는다`, () => {
    for (const seed of [1, 2, 3]) { const g = recGraph(families(60, seed), name), l = layFrames(g, recGroups(g, { by, sort: 'new', hit: all }), { width, size, open: (id) => id.length % 3 !== 0 });
      for (const p of [null, ...g.nodes.slice(0, 20).map((n) => n.id)]) for (const x of recLines(g, l, 'frames', by, p)) assert.equal(crossing(x, l.boxes), 0, `${x.from}→${x.to}`); } });
test('이어진 그림에서도 가리지 않는다', () => { /* 같은 셈, layTree · 'tree', 너비 넷 · 크기 셋 */ });
test('카드끼리 겹치지 않고 너비를 넘지 않는다', () => { /* 세 보기, 너비 넷 · 크기 셋 */ });
test('점선은 고른 그림의 것만, 굵은 선은 이어진 것끼리 모을 때 늘', () => { assert.equal(kinds(null, 'kin').ref, 0); assert.ok(kinds(null, 'kin').base > 0); assert.equal(kinds(null, 'place').base, 0); assert.ok(kinds('d', 'place').base > 0 && kinds('d', 'place').ref === 1); });
test('포갠 묶음에는 선이 없다', () => { /* open: () => false 이면 recLines 가 [] */ });
test('300장이 0.1초 안에 바뀐다', () => { const jobs = families(300, 7), t = performance.now(); const g = recGraph(jobs, name), l = layFrames(g, recGroups(g, { by: 'kin', sort: 'new', hit: all }), OPT); recLines(g, l, 'frames', 'kin', g.nodes[9].id); assert.ok(performance.now() - t < 100); });
```

- [ ] **Step 2:** FAIL 을 보고 **Step 3: 구현.** 자리는 시안 `s-tree.js` 의 `frames` 와 `lay` 에서 시작한다(칸 사이 18, 줄 사이 26, 묶음 머리 36, 받침 여백 22/12, 폭 520 미만이면 16/8). 모든 묶음이 같은 칸 눈금에 선다.

  선의 길은 하나다. 나가는 쪽 옆 칸 사이로 나와, 그 줄 아래(위로 갈 때는 위) 줄 사이를 따라 받는 쪽 옆 칸 사이까지 가고, 거기서 세로로 받는 줄 위까지 간 뒤, 받는 그림의 위 가운데로 들어간다. 같은 줄의 바로 옆이면 가로로 곧장 간다. 가족 받침 안에서는 받침 왼쪽 레일(`rail`)을 세로 길로 쓴다. 참고 점선은 굵은 선과 겹치지 않게 칸 사이에서 6px, 들어가는 자리에서 16px 비켜 간다. 같은 길에 셋 넘게 겹치면 뒤엣것을 2px 씩 비킨다.
- [ ] **Step 4:** PASS. 커밋 `BAE경: 기록의 자리와, 그림을 가리지 않는 선의 길`.

### Task 3: 세 보기

**Files:** Create `records/RecordBoard.tsx`, `records/RecordCard.tsx`, `records/RecordTools.tsx`, `records/records.css` · Modify `records/RecordList.tsx`(머리 · 거르기 줄 · 더 보기만 남김), `home/benchTypes.ts`(`BaeRecordListProps`), `state/benchPrefs.ts`, `BaeGyeongView.tsx` · Test `tests/baeGyeongRecordPrefs.test.ts`

**Interfaces — Produces:** `benchPrefs` 에 `recView: 'frames' | 'tree' | 'list'`(처음 `'frames'`) · `recBy: { frames: RecBy; list: RecBy }`(처음 `{ frames: 'kin', list: 'none' }`) · `recSort: RecSort`(처음 `'new'`) · `recSize: number`(96~280, 처음 158) · `RecordBoard({ graph, view, by, sort, size, query, picked, onPick, onOpen, rowOf, select })` · `pictureSize(px: number, dpr: number): 'thumb' | 'large'`(320 까지는 작은 그림)

- [ ] **Step 1: 실패하는 시험** (node 에는 `localStorage` 가 없으므로 시험 머리에 `Map` 으로 만든 가짜 한 벌을 둔다)

```ts
test('처음 보는 모양과 이상한 값', () => { assert.deepEqual([P.get('recView'), P.get('recBy').frames, P.get('recBy').list, P.get('recSort'), P.get('recSize')], ['frames', 'kin', 'none', 'new', 158]); localStorage.setItem('bae-gyeong.recSize', '"큰"'); assert.equal(P.get('recSize'), 158); });
test('큰 그림이 필요할 때만 큰 그림을 읽는다', () => { assert.equal(pictureSize(158, 2), 'thumb'); assert.equal(pictureSize(280, 1), 'thumb'); assert.equal(pictureSize(280, 2), 'large'); });
```

- [ ] **Step 2:** FAIL 을 보고 **Step 3: 구현.**
  - 카드는 한 벌만 두고 `transform` 과 `width` 의 자리만 바꾼다. 놓일 자리로 움직이는 동안(260ms) 선은 감추고, 다 놓이면 나온다. 움직임 '최소'면 바로 놓는다.
  - 머리 줄: 보기 셋 · 모으기 · 정렬 · 크기 손잡이 · 찾기(묶음 3의 `pickMatch` 와 같은 셈) · 전체 기록 · 피드백 내보내기.
  - 묶음 제목은 단추다. 누르면 한 장으로 포개지고 몇 장인지와 '11월 5일~12월 24일'이 적힌다. '모두 포개기 / 모두 펼치기'. 찾는 동안에는 포갠 것도 펴서 보인다.
  - '이어진 것끼리'가 아닌 모으기에서는 이름 아래에 기준 그림을 18px 로 붙인다.
  - 목록의 한 줄: 그림 · 이름 · 기준 · 참고 · 만든 사람 · 만든 때 · 도장.
  - 같은 러프에서 나온 그림이 둘 이상이면(`from.rough` 가 같다) 묶음 머리에 러프 카드. 누르면 러프를 크게 본다.
  - 한 번 누르면 고르고(오른쪽 칸), 두 번 누르면 한 건 보기. 키보드는 Enter 로 고르고 Shift+Enter 로 연다. Tab 의 차례는 보이는 차례다.
  - 이름 붙이기 · 도장 · 새 도장 · 여러 건 고르기 · 상태 글(그리는 중 · 실패)은 카드와 줄에 지금처럼 있다. 그림이 한 장도 없으면 지금 안내, 한두 장이면 모으기와 정렬을 감춘다.
- [ ] **Step 4:** `npm run test:bae` → PASS. 커밋 `BAE경: 기록을 액자 · 이어진 그림 · 목록으로 보기`.

### Task 4: 고른 그림의 오른쪽 칸

**Files:** Create `records/RecordSide.tsx` · Modify `BaeGyeongView.tsx`, `state/useBaeFix.ts`(기록에서 바로 고치기) · Test `tests/baeGyeongRecordModel.test.ts` 에 더함

**Interfaces — Produces:** `recSide(g: RecGraph, id: string): { base: string | null; far: string | null; refs: string[]; kids: string[]; users: string[] }` · `recActions(j: BaeJob, s: { mine: boolean; busy: boolean; local: boolean }): { id: 'fix' | 'angle' | 'same' | 'compare' | 'kin' | 'setBase' | 'open'; label: string; off: string | null }[]`

- [ ] **Step 1: 실패하는 시험**

```ts
test('고른 그림의 둘레', () => { assert.deepEqual(recSide(G(), 'd'), { base: 'a', far: null, refs: ['r'], kids: [], users: [] }); assert.deepEqual(recSide(G(), 'r').users, ['d']); });
test('할 수 있는 일', () => {
  assert.deepEqual(recActions(rec('b', { parent: 'a' }), ME).map((x) => x.label), ['고치기', '다른 각도로', '같은 장소 새 컷', '기준과 견주기', '이어진 것 모아 보기', '기준 정하기', '자세히 보기']);
  assert.deepEqual(recActions(rec('t', {}), { ...ME, mine: false }).map((x) => x.id), ['same', 'kin', 'open']); assert.ok(!recActions(rec('n', {}), ME).some((x) => x.id === 'compare')); assert.ok(!recActions(rec('l', { kind: 'layers', parent: 'a' }), ME).some((x) => x.id === 'fix'));
  assert.match(recActions(rec('n', {}), { ...ME, busy: true }).find((x) => x.id === 'fix').off, /그리는 중/);
});
```

- [ ] **Step 2:** FAIL 을 보고 **Step 3: 구현.** 칸의 차례: 그림(크게) · 이름과 한 문장 · 기준 · 참고 · 여기서 나온 그림 · 이 그림을 참고한 그림(작은 그림, 누르면 그 그림을 고른다) · 단추들. '고치기'는 작업판에 그 그림을 올리고 고치기로 연다. '기준과 견주기'는 묶음 2의 `CompareView`. '이어진 것 모아 보기'는 '이어진 것끼리'로 바꾸고 그 가족으로 간다. 기록 탭에서 작업대로 넘어가는 단추는 지금의 넘어가기를 쓴다. 너비 1020px 이하에서는 아래에서 올라오는 칸이다. 팀 그림에서 다른 각도로는 지금 규칙을 따른다(지금 되면 그대로 둔다).
- [ ] **Step 4:** PASS. 커밋 `BAE경: 고른 그림이 무엇에서 나왔는지 보여 주고 다음 일 시작하기`.

### Task 5: 기준 정하기 · 장소 이름 · 더 불러오기

**Files:** Create `state/useBaeLine.ts` · Modify `state/patchSummary.ts`(`withBase`), `state/useBaeJobs.ts`(`loadMore` · `peek`), `pick/usePick.ts` · `pick/PickWindow.tsx`(`none`), `records/RecordSide.tsx` · Test `tests/baeGyeongSetBase.test.ts`

**Interfaces — Consumes:** `openPick`, `patchSummary` · `withPlace`(묶음 2 Task 9), `baeCanSetBase`. **Produces:**

```ts
export function withBase(s: BaeJobSummary, base: string | null): BaeJobSummary;      // from.set 만 바꾼다. null 은 '잇지 않기'
PickOptions.none?: { label: string; act(): void };                                   // 고르는 창 아래의 단추 하나 더
useBaeJobs.loadMore(): Promise<void>;          // 100 → 300, 한 번에
useBaeJobs.peek(id: string): Promise<BaeJob | null>;   // 목록 밖 한 건, 목록에는 넣지 않는다
```

- [ ] **Step 1: 실패하는 시험**

```ts
test('정한 기준만 바뀌고 나머지 이어짐은 그대로', () => {
  const s = Object.freeze({ request: '골목', from: Object.freeze({ bases: ['b'], refs: ['r'] }) });
  assert.deepEqual(withBase(s, 'a'), { request: '골목', from: { bases: ['b'], refs: ['r'], set: 'a' } }); assert.deepEqual(withBase(s, null).from, { bases: ['b'], refs: ['r'], set: null }); assert.deepEqual(withBase({}, 'a').from, { set: 'a' });
});
test('정한 기준이 먼저고, 잇지 않기로 하면 부모가 있어도 잇지 않는다', () => {
  assert.equal(baeBaseIdOf(rec('x', { parent: 'p', summary: withBase({}, 'a') })), 'a'); assert.equal(baeBaseIdOf(rec('x', { parent: 'p', summary: withBase({}, null) })), null);
});
test('되돌리면 정하기 전의 값이 다시 간다', async () => { const d = rig({ summary: { from: { refs: ['r'] } } }); const undo = await patchSummary(d, 'x', (s) => withBase(s, 'a')); await undo(); assert.deepEqual(d.sent.at(-1), { from: { refs: ['r'] } }); });
```

- [ ] **Step 2:** FAIL 을 보고 **Step 3: 구현.** '기준 정하기'는 `openPick({ title: '이 그림은 무엇에서 나왔나요', go: '기준으로 정하기', max: 1, exclude, none: { label: '잇지 않기', act } })`. `exclude` 는 자기와 자기에게서 나온 그림이다. 정하면 '“거실 낮”에 이었어요 · 되돌리기'. 장소 이름은 그 가족의 맨 처음 그림에 적으라고 권하고('여기서 나온 그림도 같은 이름이 돼요'), 다른 그림에 적으면 그 그림부터 바뀐다. 100건이 꽉 찼으면 목록 끝에 '더 불러오기'가 나오고 한 번에 300건까지 받는다. 기준이 목록 밖이면 '기준이 목록 밖에 있어요 · 보기'를 눌렀을 때 `peek`.
- [ ] **Step 4:** PASS. 커밋 `BAE경: 예전 그림도 기준을 정해 잇고, 장소 이름을 한 번만 적기`.

### Task 6: 팀 기록과 확인, 마무리

**Files:** Modify `records/TeamRecords.tsx`, `previewSeed.ts`(이어진 기록 열두 건, 새 열쇠 `bflow:preview:bae-seed-lines1`), `DEVLOG/update-notes.json`, `CLAUDE.md`, `package.json` · Create(레포 밖) `C:/BAE_stage0/harness/ui5.mjs`

- [ ] **Step 1: 팀 기록.** 사람 · 기간 · 종류는 지금처럼 서버가 거르고, 모으기와 정렬은 받은 것 안에서 한다. 여러 건 확인함과 더 보기가 세 보기에서 모두 된다.
- [ ] **Step 2: 숨은 창으로 확인.** 시험 자료에 새 배경 · 같은 장소 · 고친 그림 갈래 · 다른 각도(같은 공간 그림 둘) · 4K · 참고로만 쓰인 그림 · 예전 기록(이어짐 없음) · 목록 밖 기준을 넣는다. 세 보기 × 모으기 다섯 × 크기 셋 × 너비 넷에서, 화면의 선(`path`)을 1px 씩 따라가 `elementFromPoint` 로 그림이나 이름 위를 지나는 점의 수를 센다 → 0. 300건으로 늘려 모으기를 바꿀 때 걸린 시간. 기준 정하기 → 되돌리기. 한 바퀴 확인 목록.
- [ ] **Step 3: 예전 기록.** 묶음 1 앞의 기록(이어짐 칸이 없는 줄)만으로 세 보기가 열리고, 다른 각도 · 4K · 노이즈 · 레이어가 바로 이어지는지 본다.
- [ ] **Step 4: 검토 한 번** → 반영.
- [ ] **Step 5:** 업데이트 안내('지난 그림이 무엇에서 나왔는지 선으로 보여요'), 버전 1.198.0, `npm run build:vite` 한 번, PR.
