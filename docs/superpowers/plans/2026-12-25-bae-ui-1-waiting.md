# BAE경 화면 손보기 1: 기다리기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 그림을 만드는 동안 점 물결 대신 러프 위로 실제 그림이 종이처럼 내려와 쌓이고, 기다리면서 고칠 곳을 찍어 두고, 다 되면 그림이 그 자리에 그대로 남는다.

**Architecture:** 지금 갈라져 있는 두 화면(`big ? MakingStage : Workbench`)을 '작업판' 한 부품으로 합친다. 작업판은 재료 · 지금 할 일 · 그림 세 칸이고, 무엇을 보여 줄지는 순수 함수 `benchStage` 하나가 정한다. 그림 칸은 WebGL2 작화지(안 되면 평평한 그림)이고, 뒤 묶음들이 읽을 것(이어짐, 표시, 재료 한 벌)을 이 묶음부터 적는다.

**Tech Stack:** Electron 33(Chromium 130), React 18, TypeScript, Zustand, Tailwind 와 갈래 CSS, WebGL2, `node --test` + esbuild

**Spec:** `docs/superpowers/specs/2026-12-25-bae-gyeong-ui-design.md` (5.1 · 5.2 · 6 · 8장)

## 여섯 묶음

| | 계획 | 버전 | 앞에서 받는 것 |
|---|---|---|---|
| 1 | 이 문서 | v1.194.0 | |
| 2 | `2026-12-25-bae-ui-2-mend.md` 고치기 | v1.195.0 | 작업판, 표시, 재료 한 벌, 이어짐 |
| 3 | `2026-12-25-bae-ui-3-board-and-picker.md` 그림판과 고르기 | v1.196.0 | 고치기 칸, 재료 칸 |
| 4 | `2026-12-25-bae-ui-4-angle.md` 다른 각도로 | v1.197.0 | 고르는 창 |
| 5 | `2026-12-25-bae-ui-5-records.md` 기록 | v1.198.0 | 이어짐, 고르는 창의 묶기 |
| 6 | `2026-12-25-bae-ui-6-finish.md` 되살리기와 마무리 | v1.199.0 | 표시, 저장 메뉴 |

묶음 하나가 브랜치 하나, PR 하나다. 앞 묶음이 아직 안 합쳐졌으면 그 브랜치 위에서 이어 간다. 다른 작업이 버전을 먼저 올리면 하나씩 밀린다. 합치기 · 배포 · 슬랙은 한솔이 말할 때만 한다.

## Global Constraints

여섯 묶음 모두에 든다. 뒤 문서는 '1의 것 그대로'라고만 적는다.

- 돈이 드는 일은 사람이 누를 때만 한다. 실패해도 저절로 다시 부르지 않는다. 누르기 전에 금액이 보인다. '다시 시도'라는 이름으로 돈을 쓰지 않는다('그림 만들기' · '고쳐 그리기'로만).
- 화면은 그림 모델도 서버도 직접 부르지 않는다. 화면 → IPC → 메인. OpenAI 키는 금고에만 있고 화면으로 오지 않는다. 서버는 `bae_gyeong_session_*` 래퍼로만. 서버 글(DB)은 바꾸지 않는다.
- PD 와 그림 모델에 가는 글은 HTML 과 글자까지 같다(`baeGyeongOrder` · `baeGyeongAngleRequests` 시험). 말 바꾸기는 화면 글에만 한다. 새 글은 묶음 2의 '표시한 곳만' 하나다.
- 고치기 · 이름 · 검수 · 기준 정하기는 만든 사람만. 팀 그림은 검수자와 관리자만. 코멘트 경계는 AGENTS.md 'BAE경 코멘트 경계' 그대로.
- 고치면 화면부터 바뀌고 실패하면 되돌린다. 되풀이해서 읽는 조회를 넣지 않는다.
- 원본 그림은 만든 PC 에만 있다. 서버에는 긴 변 1600 과 320 미리보기만 있다.
- 움직임은 transform 과 opacity 만. 설정 '움직임: 최소'와 OS 동작 줄이기(`useMotionPref().reduce`)에서는 움직이지 않고 바뀐다. 되풀이되는 요소에 흐림을 쓰지 않는다. 가만히 있을 때는 프레임을 그리지 않는다.
- 색과 움직임은 `--color-*` · `--motion-*` · `--ease-*` 를 쓴다. 이모지, 빛나는 테두리, 둥근 장식을 넣지 않는다. 메모 글에 기울임꼴을 쓰지 않는다. 화면 글은 비개발자 말로 쓴다.
- 기록에 더하는 칸은 모두 없어도 되는 칸이다. 예전 기록이 그대로 열린다. 저장되는 값 이름은 바꾸지 않는다.
- 확인은 앱과 같은 엔진(Electron 33)에서, 화면에 창을 띄우지 않고 한다(`show:false` + offscreen). 운영 DB 에 쓰지 않는다.
- 묶음마다: `npm run typecheck`, `npm run test:bae`, 어두운 · 밝은 화면, 작업대 너비 390 · 820 · 1180 · 1440, 키보드만으로 한 바퀴, 움직임 '최소'. 진짜 그림은 묶음 1과 2에서 한 장씩(합쳐 약 300원).
- 실패로 치는 것: 그림을 덮는 효과가 다시 생김 · 고칠 때 단추를 두 번 누름 · 표시 밖이 바뀌거나 이음매가 보임 · 선이 그림이나 이름을 가림 · PD 글이 바뀜 · 지금 되는 것이 갈 곳 없이 사라짐 · 귀여워짐.

**재 본 값**: 주문서 12~22초 약 40원 / 그림 29~42초 약 100~135원 / 지금 방식 고치기 약 150원 / 다른 각도 25~31초 약 80~115원(PD 메모를 쓰면 약 20원 더).

**작업의 공통 걸음**

- 묶음의 첫 일은 브랜치다: `claude/bae-ui-1-waiting` · `-2-mend` · `-3-board` · `-4-angle` · `-5-records` · `-6-finish`.
- 시험은 작업마다 새 파일(`tests/baeGyeong….test.ts` — 이름이 이렇게 시작하면 `test:bae` 에 저절로 든다). 순수 모듈은 `../src/….ts` 를 바로 import 하고, `@/` 가 있는 모듈은 `baeGyeongAngleEngine.test.ts` 처럼 esbuild(별칭 `@` → `./src`)로 묶어 읽는다. 소스 글자를 읽는 시험은 새로 만들지 않는다.
- **캔버스 · 그래픽 · 일꾼 · 작업대 상태(`useBaeMake`)가 있어야 도는 것은 `node --test` 로 돌지 않는다.** 셈과 규칙은 순수 파일로 빼서 시험하고, 나머지는 **'앱 엔진에서'**라고 적은 걸음에서 숨은 창으로 본다: `npm run dev:renderer` 를 켜고, 하니스가 페이지 안에서 `import('/src/….ts')` 로 그 파일을 바로 불러 부른다. 확인용 손잡이는 시험용 통로(`previewMake.ts`)에만 둔다(묶음 1 Task 3).
- 기준은 533개 가운데 통과 524 · 건너뜀 9 · 실패 0 (977fff2d). 커밋은 로컬에 한글로, 끝에 `Co-Authored-By: Claude Code <noreply@anthropic.com>`.

## Review Focus

1. **중간 그림이 한 장도 안 오는 날**: 러프 · 띠 · 문구 · 찍기가 그대로 되고, 끝나면 '중간' 칸 둘이 사라진다 (Task 4 · 11).
2. **그리는 중에 다른 메뉴나 기록에 갔다 옴**: 이미 온 장이 다시 내려오지 않고, 그사이 온 장까지 놓여 있다 (Task 5).
3. **그리는 중이나 찍은 뒤에 앱을 껐다 켬**: 찍은 번호는 남고, '끝나면 이어서'는 저절로 시작하지 않는다 (Task 6 · 9).
4. **한글을 조합하는 중의 Enter**: 적는 칸이 닫히지 않고 글자가 두 번 들어가지 않는다 (Task 6).
5. **기울인 그림과 9:16 그림**: 러프나 중간 그림에 찍은 자리가 완성 그림에서도 같은 자리다 (Task 3 · 6 · 11).

---

## 파일 지도

| 파일 | 맡는 일 |
|---|---|
| `src/shared/bae/lineage.ts` · `edit/marks.ts` · `edit/materials.ts` (새로) | 무엇에서 나왔는지 읽기 · 표시의 모양과 글 · 재료를 견주는 모양 |
| `electron/bae/localStore.ts` · `saveFolder.ts`(새로) · `baeJobsIpc.ts` · `baeMain.ts` | 재료 한 벌, PNG 를 저절로 저장할 폴더 |
| `src/features/bae-gyeong/state/` `drawRecord.ts` · `benchPrefs.ts` · `useBaeMarks.ts` · `afterSteps.ts` · `useBaeAfter.ts` (새로), `useBaeMake.ts` | 적을 종류와 부모 · 기억하는 스위치 · 그림마다 찍은 것 · 끝나면 이어서 |
| `…/make/` `usual.ts` · `waitWords.ts` · `strip.ts` · `CutPaper.tsx` · `MarkLayer.tsx` · `markPlace.ts` · `markImage.ts` · `sheet/`(`sheetMath.ts` `sheetGl.ts` `SheetStage.tsx` `sheet.css`) (새로) | 기다리는 화면의 말 · 시계 · 띠 · 번호 · 작화지 |
| `…/home/` `benchStage.ts` · `WorkBoard.tsx` · `TaskPane.tsx` · `PictureCard.tsx` · `NowLine.tsx` · `MarkList.tsx` · `StartRow.tsx` · `ImportPick.tsx` (새로), `Workbench.tsx` · `OrderPane.tsx` | 작업대의 뼈대. `Workbench` 는 시작 줄 + 한 줄 알림 + 작업판 + 기록을 쌓는 껍데기로 줄어든다 |
| 지우는 것 | `make/dotField.ts`, `make/MakingStage.tsx`, `makingStageLogic.ts` 의 점 계산 |

`make/making-stage.css` 의 `.bae-make-steps`(L51 · L71)는 레이어 창이 쓰므로 `windows/bae-layers.css` 로 옮겨 남긴다. 나머지는 지운다.

---

### Task 1: 무엇에서 나왔는지와 표시의 모양

**Files:** Create `src/shared/bae/lineage.ts`, `src/shared/bae/edit/marks.ts`, `src/shared/bae/edit/materials.ts` · Modify `src/shared/bae/jobs.ts`(`BaeJobSummary`, `BaeJobFinish`) · Test `tests/baeGyeongLineage.test.ts`, `tests/baeGyeongMarks.test.ts`

**Interfaces — Produces:**

```ts
// lineage.ts
export interface BaeFrom { bases: (string | null)[]; refs: (string | null)[]; set?: string | null; rough?: string }
export type BaeLineJob = Pick<BaeJob, 'id' | 'parentJobId' | 'summary'>;
export function baeBaseIdOf(j: BaeLineJob): string | null;
export function baeRefIdsOf(j: BaeLineJob): string[];                                     // null · 겹침 · 자기 · 기준은 뺀다
export function baeAncestors(id: string, byId: ReadonlyMap<string, BaeLineJob>): string[]; // 가까운 것부터
// edit/marks.ts — 자리는 0~1(가로 · 세로 각각), r 은 그림 너비의 몫
export const BAE_MARK = { MAX: 12, SAY: 120, WHOLE: 160, R: 0.055, LOOP_MIN: 0.03, PTS: 40 } as const;
export type BaeMarkKind = 'pin' | 'loop' | 'ink';
export interface BaeMark { id: string; kind: BaeMarkKind; x: number; y: number; r?: number; pts?: [number, number][]; say: string; keep?: boolean }
export interface BaeEditMark extends Omit<BaeMark, 'id' | 'keep'> { n: number; keep?: true }
export interface BaeEditRecord { v: 1; scope: 'marks' | 'all'; by: 'picture' | 'order'; clean?: true; marks: BaeEditMark[]; whole: string; changed?: string[]; heard?: string }
export function markFromDrag(id: string, path: readonly [number, number][], aspect: number): BaeMark;  // aspect = 너비/높이
export function thinPoints(pts: readonly [number, number][], max: number): [number, number][];
export function marksForRecord(list: readonly BaeMark[]): BaeEditMark[];
export function readMarks(raw: unknown): BaeEditMark[];             // 모양이 어긋난 것은 버린다
export function marksToBook(list: readonly BaeEditMark[], newId: () => string): BaeMark[];
export function sentMarks(list: readonly BaeMark[]): BaeMark[];     // 말이 있거나 지킬 자리인 것
export function marksText(list: readonly BaeMark[], whole: string, changed?: readonly string[]): string;
export function markPath(m: BaeMark | BaeEditMark, w: number, h: number): string;   // SVG d
// edit/materials.ts
export interface BaeMatSnap { place: 'auto' | 'interior' | 'exterior'; placeName: string; time: string; request: string; refs: string[]; bases: string[] }
```

`jobs.ts`: `BaeJobSummary` 에 `from?: BaeFrom; placeName?: string; orderSec?: number; edit?: BaeEditRecord`, `BaeJobFinish` 에 `inset?: { on: boolean; inside: number; outside: number } | null`.

- [ ] **Step 1: 브랜치.** `git fetch origin && git switch -c claude/bae-ui-1-waiting origin/main` 뒤 설계 · 계획 커밋을 `git cherry-pick` 으로 옮긴다. `npm run test:bae` 가 기준과 같은지 본다.
- [ ] **Step 2: 실패하는 시험**

```ts
const j = (id, parentJobId = null, summary = {}) => ({ id, parentJobId, summary });
test('기준을 읽는 차례: 정한 것, 부모, 다른 각도, 첫 기준 배경', () => {
  const all = { from: { bases: ['b1', 'b2'], refs: [], set: 's' }, angle: { fromId: 'a', sources: [] } };
  assert.equal(baeBaseIdOf(j('x', 'p', all)), 's');
  assert.equal(baeBaseIdOf(j('x', 'p', { ...all, from: { bases: ['b1'], refs: [] } })), 'p');
  assert.equal(baeBaseIdOf(j('x', null, { ...all, from: { bases: ['b1'], refs: [] } })), 'a');
  assert.equal(baeBaseIdOf(j('x', null, { from: { bases: ['b1'], refs: [] } })), 'b1');
  assert.equal(baeBaseIdOf(j('x', null, { from: { bases: [null, 'b2'], refs: [] } })), null);
  assert.equal(baeBaseIdOf(j('x', 'p', { from: { bases: ['b1'], refs: [], set: null } })), null);   // 잇지 않는다고 정한 것
  assert.equal(baeBaseIdOf(j('x', null, {})), null);
});
test('참고: 보낸 참고 그림과 같은 공간 그림, 겹침과 기준은 뺀다', () => {
  assert.deepEqual(baeRefIdsOf(j('x', 'p', { from: { bases: [], refs: ['r', null, 'r', 'x', 'p'] }, angle: { fromId: 'p', sources: [{ id: 'q' }, { id: null }] } })), ['r', 'q']);
});
test('돌고 도는 잇기와 없는 기준에서 멈춘다', () => {
  const m = new Map([j('a', 'b'), j('b', 'a'), j('c', 'gone')].map((v) => [v.id, v]));
  assert.deepEqual(baeAncestors('a', m), ['b']); assert.deepEqual(baeAncestors('c', m), []);
});
```

```ts
const pin = (say, more = {}) => ({ id: 'i', kind: 'pin', x: 0.5, y: 0.5, say, ...more });
test('너비의 3% 보다 짧게 끌면 번호, 길면 동그라미', () => {
  assert.equal(markFromDrag('a', [[0.5, 0.5], [0.52, 0.5]], 16 / 9).kind, 'pin');
  assert.equal(markFromDrag('a', [[0.5, 0.5], [0.54, 0.5], [0.52, 0.53]], 16 / 9).kind, 'loop');
  assert.equal(markFromDrag('a', [[0.5, 0.5], [0.5, 0.55]], 16 / 9).kind, 'pin');    // 세로 0.05 는 너비의 0.028
  assert.equal(markFromDrag('a', [[0.5, 0.5], [0.5, 0.52]], 9 / 16).kind, 'loop');   // 9:16 에서는 0.036
});
test('기록: 번호를 다시 매기고, 점은 마흔 개, 소수 셋째 자리', () => {
  const pts = Array.from({ length: 200 }, (_, i) => [0.5 + 0.1 * Math.cos(i / 31.83), 0.5 + 0.1 * Math.sin(i / 31.83)]);
  const [a, b] = marksForRecord([{ ...pin('지워 줘'), kind: 'loop', pts }, pin('', { keep: true })]);
  assert.deepEqual([a.n, b.n, b.keep, 'keep' in a, 'id' in a, a.pts.length], [1, 2, true, false, false, 40]);
  assert.ok(a.pts.flat().every((v) => v === Math.round(v * 1000) / 1000));
  assert.deepEqual(readMarks(JSON.parse(JSON.stringify([a, b]))), [a, b]);
});
test('어긋난 표시는 버리고, 예전 검수의 숫자는 빈 목록이다', () => {
  assert.deepEqual(readMarks(3), []); assert.deepEqual(readMarks([{ n: 1, kind: 'star', x: 0, y: 0, say: '' }, { n: 2, kind: 'pin', x: 7, y: 0, say: '' }]), []);
});
test('PD 에게 보내는 말', () => {
  const list = [pin('간판을 지워 줘'), pin('', { keep: true }), pin('')];
  assert.equal(sentMarks(list).length, 2);
  assert.equal(marksText(list, '조금 더 밝게', ['시간대: 낮 → 밤']), '1번 자리: 간판을 지워 줘\n2번 자리: 이대로 지켜 줘\n그림 전체: 조금 더 밝게\n시간대: 낮 → 밤');
});
```

- [ ] **Step 3:** `node --test tests/baeGyeongLineage.test.ts tests/baeGyeongMarks.test.ts` → FAIL (모듈이 없다).
- [ ] **Step 4: 구현.** '끈 길이'는 시작점에서 가장 멀리 간 거리(너비 단위). 동그라미의 `x · y` 는 맨 위 점(이름표 자리, y 는 0.03 이상), `markPath` 는 점 가운데를 잇는 Q 곡선이고 번호는 `r` 원이다(시안 `marks.js` 의 `path`). 점은 길이로 고르게 줄인다.
- [ ] **Step 5:** 같은 명령 → PASS. `npm run typecheck` → 오류 0. 커밋 `BAE경: 무엇에서 나왔는지와 그림 위 표시의 모양 더하기`.

### Task 2: 재료 한 벌과 저절로 저장할 폴더

**Files:** Create `electron/bae/saveFolder.ts` · Modify `electron/bae/localStore.ts`, `electron/bae/baeJobsIpc.ts`, `electron/bae/baeMain.ts`, `electron/preload.ts`(`baeGyeongAPI`), `src/features/bae-gyeong/types.ts`(`BaeGateway`), `previewGateway.ts`(`PreviewMakeMethods` · `noMake`), `previewMake.ts` · Test Create `tests/baeGyeongKit.test.ts`, Modify `tests/baeGyeongJobs.test.ts`(통로 이름 목록)

**Interfaces — Produces:**

```ts
// localStore.ts — <작업 폴더>/kit/ 안에 그림을 먼저, draft.json 을 맨 나중에 적는다
saveKit(jobId: string, createdAt: string, kit: { data: unknown; images: Record<string, Uint8Array> }): Promise<void>;
loadKit(jobId: string): Promise<{ data: unknown; images: Record<string, Uint8Array> } | null>;
// saveFolder.ts — 계정마다 하나, <뿌리>/save-folders.json
export function createBaeSaveFolders(d: { file: string; pick: () => Promise<string | null> }): {
  get(owner: string): Promise<string | null>;                                   // 폴더 이름만 (경로는 화면으로 안 간다)
  pick(owner: string): Promise<string | null>;
  save(owner: string, name: string, bytes: Uint8Array): Promise<string>;        // 적은 파일 이름
};
// BaeGateway
kitSave(jobId: string, createdAt: string, kit: BaeDraftData): Promise<boolean>;  // 'bae:kit-save'
kitLoad(jobId: string): Promise<BaeDraftData | null>;                            // 'bae:kit-load', 주인이 다르면 null
saveFolder(action: 'get' | 'pick'): Promise<string | null>;                      // 'bae:save-folder'
saveAuto(jobId: string, defaultName: string): Promise<string>;                   // 'bae:save-auto', 그 작업의 result.png
```

초안의 그림 이름(`base_1.jpg` · `ref_1.jpg`)이 미리보기 이름과 겹치므로 하위 폴더 `kit/` 를 쓴다. 이름 검사는 초안과 같은 `BAE_DRAFT_FILE_NAMES`. `usageBytes` 가 `kit/` 도 센다.

- [ ] **Step 1: 실패하는 시험** (`baeGyeongMainLocalStore.test.ts` 의 임시 폴더 방식, 주인 검사는 `baeGyeongJobs.test.ts` 의 `harness`)

```ts
test('재료 한 벌을 남기고 그대로 읽는다. 미리보기를 덮지 않는다', async () => {
  await store.saveJobFile(ID, AT, 'base_1.jpg', bytes(1));
  await store.saveKit(ID, AT, { data: { v: 1, request: '골목' }, images: { 'board_paint.png': bytes(2), 'base_1.jpg': bytes(3) } });
  assert.deepEqual(await store.loadKit(ID), { data: { v: 1, request: '골목' }, images: { 'board_paint.png': bytes(2), 'base_1.jpg': bytes(3) } });
  assert.deepEqual(await store.readJobFile(ID, 'base_1.jpg'), bytes(1));
});
test('그림만 적힌 채 꺼졌으면 한 벌이 없는 것이다', async () => { /* kit/draft.json 을 지운 뒤 */ assert.equal(await store.loadKit(ID), null); });
test('초안에 없는 이름은 거절한다', async () => { await assert.rejects(store.saveKit(ID, AT, { data: {}, images: { '../x.png': bytes(1) } }), BaeLocalPathError); });
test('다른 계정의 한 벌은 주지 않는다', async () => { /* 계정 1로 저장, 계정 2로 'bae:kit-load' */ assert.equal(answer, null); });
test('같은 이름이면 번호를 붙이고, 폴더 이름만 돌려준다', async () => {
  assert.equal(await f.pick('u1'), '배경'); assert.equal(await f.get('u2'), null);
  assert.deepEqual([await f.save('u1', 'BAE경_골목.png', bytes(1)), await f.save('u1', 'BAE경_골목.png', bytes(2))], ['BAE경_골목.png', 'BAE경_골목 (2).png']);
  assert.deepEqual(new Uint8Array(await readFile(join(dir, 'BAE경_골목.png'))), bytes(1));
});
test('폴더가 없어졌으면 알려 준다', async () => { await rm(dir, { recursive: true }); await assert.rejects(f.save('u1', 'a.png', bytes(1)), /저장할 폴더를 찾지 못했어요. 폴더를 다시 골라 주세요./); });
```

- [ ] **Step 2:** `node --test tests/baeGyeongKit.test.ts` → FAIL.
- [ ] **Step 3: 구현.** `save` 는 `flag: 'wx'` 로 쓰고 `EEXIST` 면 ` (2)`, ` (3)`… 으로 간다. 이름 검사는 `bae:save-as` 의 것 그대로. 폴더 고르기는 `baeMain.ts` 의 `pickZipPath` 를 본떠 `showOpenDialog({ properties: ['openDirectory'] })`. 통로는 `baeJobsIpc.ts` 의 `originFor/same/gone` 검사를 그대로 거친다. 시험용 통로는 한 벌을 메모리에 두고, 폴더는 '시험용 폴더'라고 답한다.
- [ ] **Step 4:** `node --test tests/baeGyeongKit.test.ts tests/baeGyeongJobs.test.ts tests/baeGyeongMainLocalStore.test.ts` → PASS. 커밋 `BAE경: 그림마다 재료 한 벌 남기기, PNG 저장 폴더 기억하기`.

### Task 3: 만드는 흐름에 적기

**Files:** Create `src/features/bae-gyeong/state/drawRecord.ts` · Modify `state/useBaeMake.ts`, `state/baeBases.ts`, `src/shared/bae/place/types.ts`, `state/baeViewModel.ts`, `BaeGyeongView.tsx`(`useBaseFrom` 이 기록 id 를 넘긴다), `previewMake.ts` · Test Create `tests/baeGyeongDrawRecord.test.ts`, Modify `tests/baeGyeongJobs.test.ts`

**Interfaces — Consumes:** Task 1 · 2. **Produces:**

```ts
// drawRecord.ts (순수)
export function baeDrawKind(j: { edit: BaeEditRecord | null; parentJobId: string | null; bases: readonly { jobId?: string | null }[] }): { kind: 'new' | 'same' | 'edit'; parentJobId: string | null };
export const baeCallKind = (bases: readonly unknown[]): 'new' | 'same' => (bases.length ? 'same' : 'new');   // PD 에게 말하는 종류
export function baeFromOf(bases: readonly { jobId?: string | null }[], refs: readonly { jobId?: string | null }[], rough: string): BaeFrom;
// useBaeMake.ts
BaeRef.jobId?: string | null; BaePlaceBase.jobId?: string | null; BaeBaseDraft.jobId?: string | null;
BaeActiveJob: { kind: 'new' | 'same' | 'edit' | 'angle'; parentJobId: string | null; edit: BaeEditRecord | null; partials: string[]; … }   // partial · partialCount 를 대신한다
MakeState.of: { job: string; snap: BaeMatSnap; rev: number } | null;      // 지금 초안이 어느 그림의 재료인가
openSame(src?: string | Blob, jobId?: string | null): Promise<void>;      // 지금 모양에 기록 번호만 더한다
draftBox(): Promise<{ data: unknown; images: Record<string, Uint8Array> }>;   // 초안 저장과 재료 한 벌이 같이 쓴다
```

초안 글에 더하는 칸(`v` 는 1 그대로, 없으면 지금처럼 읽는다): `of: { job, snap, moved: boolean } | null`(`moved` = 그 뒤로 러프를 고쳤나, `board.rev() !== of.rev`), `marks`(Task 6), `refs[].jobId`, `bases[].jobId`.

- [ ] **Step 1: 실패하는 시험**

```ts
test('종류와 부모', () => {
  assert.deepEqual(baeDrawKind({ edit: null, parentJobId: null, bases: [] }), { kind: 'new', parentJobId: null });
  assert.deepEqual(baeDrawKind({ edit: null, parentJobId: null, bases: [{ jobId: 'a' }, { jobId: 'b' }] }), { kind: 'same', parentJobId: 'a' });
  assert.deepEqual(baeDrawKind({ edit: null, parentJobId: null, bases: [{}] }), { kind: 'same', parentJobId: null });   // 파일에서 넣었다
  assert.deepEqual(baeDrawKind({ edit: E, parentJobId: 'p', bases: [{ jobId: 'a' }] }), { kind: 'edit', parentJobId: 'p' });
  assert.equal(baeCallKind([{}]), 'same'); assert.equal(baeCallKind([]), 'new');
});
test('무엇에서 나왔는지는 순서대로, 파일은 null', () => {
  assert.deepEqual(baeFromOf([{ jobId: 'a' }, {}], [{ jobId: null }, { jobId: 'r' }], 'abcd'), { bases: ['a', null], refs: [null, 'r'], rough: 'abcd' });
});
```

`baeGyeongJobs.test.ts` 의 `harness` 로 하나 더(메인을 지나 줄에 적히는지):

```ts
test('an edited picture is its own record: kind, parent, what it came from, order seconds', async () => {
  await jobs.draw(ORIGIN, { ...DRAW, kind: 'edit', parentJobId: PARENT, summary: { ...DRAW.summary, orderSec: 20, from: { bases: [], refs: [null], rough: 'abcd1234abcd1234' } } });
  const r = rows.at(-1); assert.deepEqual([r.kind, r.parentJobId, r.summary.orderSec, r.summary.from.rough], ['edit', PARENT, 20, 'abcd1234abcd1234']);
});
```

- [ ] **Step 2:** `node --test tests/baeGyeongDrawRecord.test.ts` → FAIL.
- [ ] **Step 3: 구현.**
  - `draw`: `kind · parentJobId` 는 `baeDrawKind`, `summary` 에 `from`(지문 = 보낸 러프 blob 의 SHA-256 앞 16자) · `orderSec` · `edit`(있을 때). `revise` 는 `orderSec` 를 **더한다**(지금은 빠져 있다). PD 에게 가는 `call.kind` 는 `baeCallKind`.
  - 그리기 시작에 `draftBox()` → `kitSave`. 기다리지 않고, 실패해도 그리기는 계속한다. 이때 `of = { job: 새 작업, snap, rev: board.rev() }`. `openMaterial('new')` · `openSame` 은 `of = null`.
  - 다 그린 뒤의 `revise` 와 `reviseRecord` 는 `kind 'edit'`, `parentJobId` = 고치는 그림.
  - 중간 그림은 `partials` 에 쌓는다. 기울기가 있으면 `baeFinishPicture(blob, z, null, …)` 로 차례대로 돌려 자른 뒤에 넣고, 실패하면 그 장을 버린다(안 맞는 자리에 찍히지 않게).
  - `inputsKey` · `baePlaceKey` 는 바꾸지 않는다(기록 id 로 그림을 다시 만들지 않게).
  - 시험용 통로의 손잡이: `previewMake` 의 주문서 · 그리기가 localStorage `bflow:preview:bae-make` = `{"partials":0|1|2,"speed":1,"fail":null|"order"|"draw"|"mend"}` 를 읽는다. 없으면 지금 그대로(중간 그림 두 장).
- [ ] **Step 4:** `npm run test:bae` → 실패 0 (`baeGyeongOrder` · `baeGyeongAngleRequests` · `baeGyeongRecordRevise` 포함).
- [ ] **Step 5: 앱 엔진에서.** 새 배경 한 장 → 다 그린 뒤 한 번 고치기: 시험용 기록의 둘째 줄이 `edit` 이고 부모가 첫 줄이며 `partials` 가 둘이다. 만든 그림을 기준으로 한 장 더: `same` 이고 부모가 그 그림이다. 커밋 `BAE경: 그림을 만들 때 무엇에서 나왔는지 적기, 중간 그림을 모두 간직하기`.

### Task 4: 보통 걸리는 시간 · 문구 · 온 그림 띠

**Files:** Create `make/usual.ts`, `make/waitWords.ts`, `make/strip.ts` · Test `tests/baeGyeongWaiting.test.ts`

**Interfaces — Produces:**

```ts
export type Span = [number, number];
export interface BaeCost { sec: Span; won: Span }
export const BAE_MEASURED: Record<'order' | 'draw' | 'mend' | 'angle', BaeCost> = { order: { sec: [12, 22], won: [40, 40] }, draw: { sec: [29, 42], won: [100, 135] }, mend: { sec: [40, 60], won: [150, 150] }, angle: { sec: [25, 31], won: [80, 115] } };
export function middleHalf(v: readonly number[]): Span | null;            // 셋 미만이면 null
export type BaeUsual = Record<'order' | 'draw' | 'mend' | 'angle', BaeCost>;   // 셋이 안 모인 것은 저마다 재 본 값
export function baeUsual(rows: readonly BaeJob[], like: { tier: string; quality: string; model: string }, krwPerUsd: number): BaeUsual;
export const secText: (s: Span) => string;   // '12~22초', 같으면 '20초'
export const wonText: (w: Span) => string;   // 5원 단위 '약 100~135원', 같으면 '약 40원'
export interface WaitNow { step: 'order' | 'draw' | 'memo' | 'angle' | 'mend' | 'inset' | 'done'; sec: number; partials: number; reads: readonly string[]; orderSec: number | null; drawSec: number | null; won: number | null }
export function waitWords(n: WaitNow): string[];                          // PHRASE_MS(4.3초)마다 다음 것, 마지막에서 머문다
export function waitReads(j: BaeActiveJob, hasLibrary: boolean): string[];   // 지금 문구 가운데 재료에 따라 붙던 말 (빨간 메모 · 기준 배경 · 레퍼런스 · 팀 배경)
export function clockText(n: WaitNow, u: BaeUsual): string;
export interface StripCell { id: 'first' | 'p1' | 'p2' | 'done'; label: string; src: string | null; note: '아직' | '완성 전' | null }
export function stripCells(s: { first: string | null; firstLabel: '러프' | '고치기 전' | '보낸 밑그림'; partials: readonly string[]; result: string | null }): StripCell[];
```

- [ ] **Step 1: 실패하는 시험**

```ts
test('가운데 절반, 셋이 모이기 전에는 재 본 값', () => {
  assert.equal(middleHalf([10, 20]), null); assert.deepEqual(middleHalf([30, 10, 20]), [10, 30]); assert.deepEqual(middleHalf([5, 1, 4, 2, 3]), [2, 4]);
  assert.deepEqual(baeUsual([], LIKE, 1400), BAE_MEASURED);
  const u = baeUsual([30, 32, 40].map((sec) => done({ sec, ...LIKE })), LIKE, 1400); assert.deepEqual([u.draw.sec, u.mend], [[30, 40], BAE_MEASURED.mend]);
  assert.deepEqual([wonText([100, 135]), wonText([40, 40]), secText([12, 22])], ['약 100~135원', '약 40원', '12~22초']);
});
test('말하는 차례', () => {   // at(step, partials, reads = [])
  assert.deepEqual(waitWords(at('order', 0)), ['PD가 러프를 읽는 중', '주문서 쓰는 중']);
  assert.deepEqual(waitWords(at('order', 0, ['빨간 메모 읽는 중'])), ['PD가 러프를 읽는 중', '빨간 메모 읽는 중', '주문서 쓰는 중']);
  assert.deepEqual(waitWords(at('draw', 0)), ['러프 따라 구도 잡는 중', '그림체 맞추는 중']);
  for (const s of ['draw', 'angle', 'mend']) assert.deepEqual(waitWords(at(s, 1)), ['중간 그림이 왔어요', '조금만 더요'], s);
  assert.deepEqual(waitWords(at('memo', 0)), ['PD가 메모 읽는 중']); assert.deepEqual(waitWords(at('angle', 0)), ['입체 판 따라 구도 잡는 중', '원래 그림 색 맞추는 중', '새로 보이는 곳 칠하는 중']);
  assert.deepEqual(waitWords(at('mend', 0)), ['그 자리만 다시 그리는 중']); assert.deepEqual(waitWords(at('inset', 2)), ['이어 붙이는 중']); assert.deepEqual(waitWords(at('done', 0)), ['완성!']);
});
test('시계에는 퍼센트가 없다', () => {
  const c = (n) => clockText({ ...N, ...n }, BAE_MEASURED);
  assert.equal(c({ step: 'order', sec: 9 }), '주문서 9초째 · 보통 12~22초'); assert.equal(c({ step: 'draw', sec: 18 }), '그림 18초째 · 보통 29~42초');
  assert.equal(c({ step: 'mend', sec: 18 }), '고치는 중 18초째 · 보통 40~60초'); assert.equal(c({ step: 'memo', sec: 5 }), '메모 5초째'); assert.equal(c({ step: 'inset' }), '');
  assert.equal(c({ step: 'done', orderSec: 20, drawSec: 35, won: 146 }), '주문서 20초 · 그림 35초 · 146원'); assert.equal(c({ step: 'done', drawSec: 28, won: 95 }), '그림 28초 · 95원');
});
test('띠: 안 온 칸은 아직, 안 온 채 끝나면 사라진다', () => {
  const s = { first: 'r', firstLabel: '러프', partials: [], result: null };
  assert.deepEqual(stripCells(s).map((c) => c.note), [null, '아직', '아직', '완성 전']);
  assert.deepEqual(stripCells({ ...s, result: 'f' }).map((c) => c.id), ['first', 'done']);
  assert.deepEqual(stripCells({ ...s, partials: ['1'], result: 'f' }).map((c) => c.label), ['러프', '중간 1', '완성']);
  assert.equal(stripCells({ ...s, partials: ['1', '2', '3'] })[2].src, '3');   // 셋째가 오면 둘째 칸이 마지막 것
});
```

- [ ] **Step 2:** `node --test tests/baeGyeongWaiting.test.ts` → FAIL.
- [ ] **Step 3: 구현.** 정렬한 뒤 `v[floor((n-1)*.25)]` ~ `v[ceil((n-1)*.75)]`. 같은 크기 · 품질 · 모델의 끝난 내 기록만 센다: `draw` 는 `new` · `same` · 주문서로 고친 `edit`, `mend` 는 그림을 보고 고친 `edit`(`summary.edit.by === 'picture'`), `angle` 은 `angle`. 주문서 돈은 따로 적힌 것이 없으므로 재 본 값. `waitReads` 는 `baeViewModel.ts:210` 의 `makingPhrases` 에서 옮기고 그 함수는 없앤다.
- [ ] **Step 4:** PASS. 커밋 `BAE경: 기다리는 화면의 말 · 시계 · 온 그림 띠 계산`.

### Task 5: 작화지

**Files:** Create `make/sheet/sheetMath.ts`, `make/sheet/sheetGl.ts`, `make/sheet/SheetStage.tsx`, `make/sheet/sheet.css`, `make/CutPaper.tsx`(`MakingStage.tsx` 의 것을 옮긴다) · Modify `make/makingStageLogic.ts`(점 · 완성 효과 계산을 빼고 글자 계산만 남긴다) · Delete `make/dotField.ts` · Test Create `tests/baeGyeongSheet.test.ts`, Rewrite `tests/baeGyeongMakingStage.test.ts`(남은 글자 계산만)

**Interfaces — Produces:**

```ts
export type Pt = [number, number];                                     // 너비 1, 높이 a(= 높이/너비), 아래가 +
export const SHEET = { DROP_MS: 620, SETTLE_MS: 300, HINT_DELAY_MS: 1000, HINT_MS: 1100, PAD: { l: 0.045, r: 0.045, b: 0.045, t: 0.09 }, MAX_DPR: 2, MAX_PX: 3_200_000 } as const;
export const sheetEar = (a: number): Pt => [1.03, a + 0.03];
export function sheetFold(grab: Pt, now: Pt): { dir: Pt; R: number; L: number } | null;
export function liftAt(value: number, a: number): Pt;                  // 모서리 손잡이 0~100
export function sheetPixels(w: number, h: number, dpr: number): Pt;    // 캔버스 해상도
export function sheetsToDrop(seen: ReadonlySet<string>, ids: readonly string[], first: boolean): string[];
export interface SheetStageProps {
  aspect: number; sheets: { id: string; src: string; kind: 'rough' | 'picture' }[];   // 아래부터
  show: string | null;                       // 띠에서 고른 장, null 이면 맨 위
  lamp: boolean; liftable: boolean; onLifted(): void; hint: boolean; label: string; children?: ReactNode;
}
export function SheetStage(p: SheetStageProps): JSX.Element;
```

- [ ] **Step 1: 실패하는 시험**

```ts
test('위쪽 핀이 종이를 잡고 있다: 아무리 끌어도 접히는 금이 핀을 넘지 않는다', () => {
  assert.equal(sheetFold([1, 0.5], [1, 0.5]), null);
  for (const m of [[0.5, 0.2], [-3, -3], [1.4, -2]]) {
    const f = sheetFold(sheetEar(9 / 16), m), dot = (p) => p[0] * f.dir[0] + p[1] * f.dir[1];
    assert.ok(f.L >= Math.max(dot([-0.03, -0.018]), dot([1.03, -0.018])) - 1e-9); assert.ok(f.R >= 0.018 && f.R <= 0.075);
  }
});
test('손잡이 0 은 내려놓은 자리, 100 은 거의 다 넘긴 자리', () => { assert.deepEqual(liftAt(0, 0.5625), [1, 0.5625]); assert.deepEqual(liftAt(100, 0.5625), [0.1, -0.05]); });
test('다시 들어왔을 때는 이미 온 장이 내려오지 않는다', () => {
  assert.deepEqual(sheetsToDrop(new Set(), ['rough', 'p1'], true), []);
  assert.deepEqual(sheetsToDrop(new Set(['rough', 'p1']), ['rough', 'p1', 'p2'], false), ['p2']);
  assert.deepEqual(sheetsToDrop(new Set(['rough']), ['rough', 'p1', 'done'], false), ['done']);   // 한꺼번에 오면 맨 위 한 장만
});
test('캔버스는 배율 2 · 320만 화소까지', () => { assert.deepEqual(sheetPixels(800, 450, 3), [1600, 900]); const [w, h] = sheetPixels(2400, 1350, 2); assert.ok(w * h <= 3_200_000); });
```

- [ ] **Step 2:** `node --test tests/baeGyeongSheet.test.ts` → FAIL.
- [ ] **Step 3: 계산과 셰이더.** 접힘은 시안 `sheet-gl.js` 의 `fold` 그대로다.

```ts
const dx = g[0] - m[0], dy = g[1] - m[1], len = Math.hypot(dx, dy); if (len < 0.004) return null;
const y = Math.max(dy, Math.abs(dx) * 0.42, 0.02), n = Math.hypot(dx, y), dir: Pt = [dx / n, y / n];
const dot = (p: Pt) => p[0] * dir[0] + p[1] * dir[1], R = clamp(0.018 + len * 0.11, 0.018, 0.075);
const peg = Math.max(dot([-0.03, -0.018]), dot([1.03, -0.018]));
return { dir, R, L: Math.max((dot(m) + dot(g) - Math.PI * R) / 2, peg) };
```

  `sheetGl.ts` 는 시안 셰이더에서 종이 방식(`mode 1`)만 옮기고 비율은 `uA` 하나로 받는다. 시안 파일은 아티팩트 `e875ecea-97bd-4711-bad6-f13fd90d2bae` 의 `list_files` · `read_file` 로 읽는다.
- [ ] **Step 4: 부품.** 필요할 때만 `requestAnimationFrame` 을 부른다(내려오기 · 들추기 · 비추기 · 크기 바뀜). 쉬는 모서리 들림 0.078 / 0.066. 첫 중간 그림 1초 뒤 `hint` 이면 한 번 들췄다 놓는다. WebGL2 가 없거나 문맥을 잃거나 `useMotionPref().reduce` 이면 `<img>` 두 장(맨 위 + 비춰 볼 러프)으로 바뀐다. 모서리는 `role="slider"`, 이름 '종이 들추기', 화살표 10 · Home · End · Esc, 초점을 잃으면 내려놓는다. 번호 층(`children`)은 그림과 같은 상자에 얹고, 종이를 들추는 동안 감춘다. 캔버스는 `aria-hidden`, 그림 설명은 `label` 로 적는다.
- [ ] **Step 5:** `npm run test:bae` → PASS, `npm run typecheck` → 오류 0. 커밋 `BAE경: 점 물결 대신 작화지로 기다리기`.

### Task 6: 그림에 번호 찍고 적기

**Files:** Create `make/MarkLayer.tsx`, `make/markPlace.ts`(순수), `state/useBaeMarks.ts` · Modify `state/useBaeMake.ts`(초안에 함께 담기) · Test `tests/baeGyeongMarkLayer.test.ts`

**Interfaces — Consumes:** Task 1 의 `BaeMark`. **Produces:**

```ts
// markPlace.ts
export const MARK_POP = { W: 292, GAP: 22, DOCK_BELOW: 560, QUIET_MS: 450 } as const;
export const QUICK_SAYS = ['지워 줘', '줄여 줘', '늘려 줘', '색을 바꿔 줘', '이대로 지켜 줘'] as const;    // 마지막은 keep 을 켠다
export function markPopAt(at: Pt, box: { w: number; h: number }, popH: number): { x: number; y: number } | 'dock';
export function markKey(e: { key: string; isComposing: boolean; keyCode?: number }): 'close' | null;
// useBaeMarks.ts — 열쇠는 그림의 작업 id (그리는 중이면 만들어질 그림의 id)
export interface BaeMarkBook { marks: BaeMark[]; whole: string; at: number }
export const useBaeMarks: UseBoundStore<{ books: Record<string, BaeMarkBook>; put(pic: string, p: Partial<Pick<BaeMarkBook, 'marks' | 'whole'>>): void; drop(pic: string): void; restore(raw: unknown): void }>;
export function trimBooks(b: Record<string, BaeMarkBook>, max?: number): Record<string, BaeMarkBook>;   // 최근 스무 장
// MarkLayer.tsx
export interface MarkLayerProps { aspect: number; marks: readonly BaeMark[]; onChange(next: BaeMark[]): void; drag: 'lift' | 'loop'; readOnly?: boolean; openId: string | null; onOpen(id: string | null): void; hotId?: string | null; dock: HTMLElement | null }
```

- [ ] **Step 1: 실패하는 시험**

```ts
test('적는 칸은 오른쪽, 넘치면 왼쪽, 좁은 그림이면 아래', () => {
  assert.deepEqual(markPopAt([300, 200], { w: 1000, h: 560 }, 180), { x: 322, y: 110 });
  assert.equal(markPopAt([900, 200], { w: 1000, h: 560 }, 180).x, 900 - 22 - 292);
  assert.equal(markPopAt([100, 100], { w: 559, h: 315 }, 180), 'dock');
  const low = markPopAt([300, 555], { w: 1000, h: 560 }, 180); assert.ok(low.y >= 0 && low.y + 180 <= 560);
});
test('조합하는 중의 Enter 는 닫지 않는다', () => {
  assert.equal(markKey({ key: 'Enter', isComposing: true }), null); assert.equal(markKey({ key: 'Enter', isComposing: false, keyCode: 229 }), null);
  assert.equal(markKey({ key: 'Enter', isComposing: false }), 'close'); assert.equal(markKey({ key: 'Escape', isComposing: false }), 'close');
});
test('찍은 것은 최근 스무 장까지, 초안에 담겼다 그대로 돌아온다', () => {
  const b = Object.fromEntries(Array.from({ length: 23 }, (_, i) => ['j' + i, { marks: [pin('a')], whole: '', at: i }]));
  assert.deepEqual(Object.keys(trimBooks(b)).sort(), Array.from({ length: 20 }, (_, i) => 'j' + (i + 3)).sort());
  store.restore(JSON.parse(JSON.stringify(b))); assert.equal(store.books.j22.marks[0].say, 'a'); store.restore({ j1: 3 }); assert.deepEqual(store.books, {});
});
```

- [ ] **Step 2:** FAIL 을 보고 **Step 3: 구현.** 적는 칸에 있는 것: 한 줄(120자) · 빠른 말 다섯(`QUICK_SAYS`) · '지킬 자리' 스위치(`keep`) · 지우기. `drag: 'lift'` 면 끌기는 바깥(작화지)에 넘기고 눌렀다 뗀 것만 번호가 된다. `'loop'` 면 끌기가 동그라미다(`markFromDrag`). 열두 곳이 차면 새로 찍지 않고 '열두 곳까지 찍을 수 있어요'라고 알린다. 새 번호는 450ms 동안 누름을 무시한다(터치의 겹침). 빈 번호는 칸을 닫을 때 사라지고, 빈 동그라미는 남는다. 키보드: 그림에 초점이 있으면 화살표로 십자선을 옮기고(1%, Shift 5%) Enter 로 찍는다. 번호는 `<button aria-label="1번 자리: 간판을 지워 줘">`. 모델에는 이 층이 가지 않는다.
- [ ] **Step 4:** `node --test tests/baeGyeongMarkLayer.test.ts` → PASS. 커밋 `BAE경: 기다리는 동안 그림에 고칠 곳 찍어 두기`.

### Task 7: 세 칸 작업판

**Files:** Create `home/benchStage.ts`, `home/WorkBoard.tsx`, `home/TaskPane.tsx`, `home/PictureCard.tsx`, `home/NowLine.tsx`, `state/benchPrefs.ts` · Modify `home/OrderPane.tsx`(`OrderTask` + `OrderSheet` 로 나눔), `home/Workbench.tsx`, `home/bench.css`, `home/benchTypes.ts`, `state/baeViewModel.ts`, `BaeGyeongView.tsx` · Delete `make/MakingStage.tsx` · Test `tests/baeGyeongBenchStage.test.ts`, Modify `tests/baeGyeongAccess.test.ts`(작업대 파일을 읽는 줄)

**Interfaces — Produces:**

```ts
export type BenchStage = 'empty' | 'ordering' | 'ordered' | 'revising' | 'drawing' | 'done' | 'fixing' | 'mending' | 'failed' | 'record';
export function benchStage(s: { job: { phase: string; edit: BaeEditRecord | null; revising: boolean } | null; fixing: boolean; record: boolean }): BenchStage;
export function materialsOpen(prev: boolean, to: BenchStage, by: 'button' | 'picture' | 'auto', kept: boolean | null): boolean;
export function pictureBox(room: { w: number; h: number }, aspect: number): { w: number; h: number };   // 오른쪽 위에 붙는다
export const benchPrefs: { get<K extends keyof BenchPrefs>(k: K): BenchPrefs[K]; set<K extends keyof BenchPrefs>(k: K, v: BenchPrefs[K]): void };
export interface BenchPrefs { matOpen: boolean | null; autoDraw: boolean; after: BaeAfterPick; lifted: boolean }   // bae-gyeong.<이름>
```

- [ ] **Step 1: 실패하는 시험** — 설계 5.1 의 표 그대로.

```ts
test('재료 칸은 언제 펼쳐지나', () => {
  for (const s of ['empty', 'ordering', 'ordered', 'revising', 'drawing', 'done']) assert.equal(materialsOpen(true, s, 'auto', true), false, s);
  assert.equal(materialsOpen(false, 'fixing', 'button', null), true);
  assert.equal(materialsOpen(false, 'fixing', 'picture', null), false);      // 누르는 사이에 그림이 움직이지 않게
  assert.equal(materialsOpen(false, 'fixing', 'button', false), false);      // 접어 둔 사람
  for (const s of ['mending', 'failed']) { assert.equal(materialsOpen(true, s, 'auto', null), true); assert.equal(materialsOpen(false, s, 'auto', null), false); }
  assert.equal(materialsOpen(false, 'record', 'auto', null), true); assert.equal(materialsOpen(true, 'record', 'auto', false), false);
});
test('그림 상자는 어느 상태에서나 같은 식으로 정한다', () => {
  assert.deepEqual(pictureBox({ w: 900, h: 700 }, 16 / 9), { w: 900, h: 506 }); assert.deepEqual(pictureBox({ w: 1400, h: 500 }, 16 / 9), { w: 889, h: 500 });
});
test('상태', () => { /* 설계 표의 열 줄을 한 줄씩: 마무리(finishing)는 drawing, 고치던 중의 실패는 failed, 다 그린 뒤 고치기를 열면 fixing … */ });
```

  마지막 시험은 표의 열 줄을 `[넣는 것, 나와야 하는 상태]` 배열로 적는다.
- [ ] **Step 2:** FAIL 을 보고 **Step 3: 뼈대.** `.bae-board { grid-template-columns: 250px 300px minmax(0, 1fr) }`, 재료 칸을 접으면 첫 칸이 44px 세로 단추('재료')다. 그림은 오른쪽 위에 붙고 상자는 `pictureBox` 하나가 정한다: 남은 높이는 스크롤 칸의 높이에서 위 자리와 그림 아래 줄을 뺀 것(240 이상). 작화지의 여백(`SHEET.PAD`)만큼은 어느 상태에서나 그림 칸이 비워 두어서, 작화지와 완성 그림의 그림 자리가 같다. 재료 칸을 펼칠 때는 새 자리로 바로 놓고 그림을 옛 자리에서 260ms 동안 transform 으로 옮긴다(FLIP, 오른쪽 위 기준). 너비가 1020px 이하이면 그림 → 지금 할 일 → 재료 → 고친 순서로 쌓는다(`@container`).
- [ ] **Step 4: 지금 할 일 칸.** 상태마다 설계 5.1 표의 것. PD가 이해한 내용은 첫 문장과 '더 보기', PD 메모는 줄이지 않는다. '주문서 보기'(접힘) 안에 지금의 나머지(보내는 그림 순서 · 꼭 지킬 말과 뺀 고정 문장 · 고친 기록 · 영어 주문서). 결과의 도구(`ResultTools`)는 그림 아래 줄에, 검수(`ReviewPanel`)는 이 칸 맨 아래에 접어 둔다. 재료 칸은 이번 묶음에서는 보기만(`MaterialsBlock`).
- [ ] **Step 5: 그림 칸(`PictureCard`).** 위에서부터: 그림 상자(작화지 또는 완성 그림 + 번호 층, 오른쪽 위에 '크게 보기' 단추 — 그림을 누르면 번호가 찍히므로 크게 보기는 이 단추로만) → 그리는 동안의 문구(`CutPaper` · `waitWords`, 4.3초마다)와 시계(`clockText`) → '여기까지 온 그림' 띠(`stripCells`) → 누르고 있는 동안만 켜지는 '러프 비춰 보기'(`SheetStage.lamp`, 키보드는 Space 를 누르는 동안) → 결과의 도구. 문구와 시계는 그림 위에 얹지 않는다.
- [ ] **Step 6: 한 줄.** 그리는 동안 기록의 다른 그림을 고르거나 '작게 보기'를 누르면 `NowLine`: '그리는 중 18초째 · 돌아가기 · 그만두기'. 작게 보기면 작업판을 감추고 이 줄만 남긴다. `BaeGyeongView.tsx` 의 `big ? … : …`, `bigDrawId`, `finaleOver` 를 없앤다.
- [ ] **Step 7:** `npm run test:bae` · `npm run typecheck` → PASS. 앱 엔진에서 새 배경 한 번: 완성 직전과 직후 그림의 `getBoundingClientRect()` 가 0.5px 안에서 같다. 커밋 `BAE경: 작업대를 세 칸 작업판 하나로 합치기`.

### Task 8: 시작 줄 셋

**Files:** Create `home/StartRow.tsx`, `home/ImportPick.tsx` · Modify `home/Workbench.tsx`, `BaeGyeongView.tsx`(숨은 파일 칸 넷 → 하나) · Test Modify `tests/baeGyeongIpc.test.ts`(시작 줄 · `data-pick`), `tests/baeGyeongUpscale.test.ts:160`

**Interfaces — Produces:** `type ImportTool = 'fix' | 'upscale' | 'denoise' | 'layers' | 'angle'`, `ImportPick({ file, onTool, onClose })`, `onStart(kind: 'new' | 'same' | 'import')`.

- [ ] **Step 1:** 두 시험을 새 모양으로 먼저 고친다: 시작 줄은 '새 배경 만들기' · '같은 장소 다른 컷' · '불러온 그림 손보기' 셋, 숨은 파일 칸은 `data-pick="import"` 하나, 네 도구는 `ImportPick` 의 단추에서 지금과 같은 함수(`layersFile` · `angleFile` · 4K · 노이즈)로 간다. 끌어다 놓는 여섯 칸의 시험은 그대로 둔다. → FAIL.
- [ ] **Step 2: 구현.** '불러온 그림 손보기'는 파일을 고른 뒤 작은 창(`BaeWindow`)에 그 그림과 할 일을 보인다: 4K로 키우기 · 노이즈 제거 · 레이어로 나누기 · 다른 각도로. '고치기'는 묶음 2가, 만든 그림에서 고르기는 묶음 3이 더한다. 권한이 없는 도구(다른 각도 · 레이어)는 지금 규칙 그대로 감춘다.
- [ ] **Step 3:** `npm run test:bae` → PASS. 커밋 `BAE경: 시작 줄을 셋으로 줄이기`.

### Task 9: 끝나면 이어서

**Files:** Create `state/afterSteps.ts`(순수), `state/useBaeAfter.ts`, `home/AfterPick.tsx` · Modify `state/useBaeTools.ts`, `state/useBaeUpscale.ts`, `state/useBaeMake.ts`(끝난 자리에서 한 번 부른다) · Test `tests/baeGyeongAfter.test.ts`

**Interfaces — Consumes:** `saveFolder` · `saveAuto`(Task 2). **Produces:**

```ts
// afterSteps.ts
export type BaeAfterStep = 'noise' | 'upscale' | 'save';
export interface BaeAfterPick { noise: boolean; upscale: boolean; save: boolean }          // 처음 값 { true, false, false }
export function afterSteps(p: BaeAfterPick, scope: 'marks' | 'all' | null): BaeAfterStep[];
export interface BaeAfterAt { jobId: string; steps: BaeAfterStep[]; done: BaeAfterStep[]; doing: BaeAfterStep | null; failed: { step: BaeAfterStep; message: string } | null; bigId: string | null }
export function runAfter(steps: readonly BaeAfterStep[], run: Record<BaeAfterStep, () => Promise<void>>, on: (at: Pick<BaeAfterAt, 'done' | 'doing' | 'failed'>) => void): Promise<void>;
useBaeTools.noiseOn(t: BaeToolTarget): Promise<void>;                     // 실패하면 던진다
useBaeUpscale.runQuiet(o: { blob: Blob; label: string; parentJobId: string; ratio: number }): Promise<string>;   // 창 없이, 4K 작업 id
```

- [ ] **Step 1: 실패하는 시험**

```ts
test('차례는 노이즈, 4K, 저장. 표시한 곳만이면 노이즈를 따로 하지 않는다', () => {
  const all = { noise: true, upscale: true, save: true };
  assert.deepEqual(afterSteps(all, null), ['noise', 'upscale', 'save']); assert.deepEqual(afterSteps(all, 'all'), ['noise', 'upscale', 'save']); assert.deepEqual(afterSteps(all, 'marks'), ['upscale', 'save']);
});
test('하나가 실패하면 멈추고 어디까지 했는지 남는다', async () => {
  const seen = []; let last;
  await runAfter(['noise', 'upscale', 'save'], { noise: async () => { seen.push('noise'); }, upscale: async () => { throw new Error('메모리가 모자라요.'); }, save: async () => { seen.push('save'); } }, (a) => { last = a; });
  assert.deepEqual(seen, ['noise']); assert.deepEqual(last, { done: ['noise'], doing: null, failed: { step: 'upscale', message: '메모리가 모자라요.' } });
});
```

- [ ] **Step 2:** FAIL 을 보고 **Step 3: 구현.** 부르는 자리는 `draw` · `drawAngle` 이 끝난 한 곳뿐이다(초안을 읽는 길에서는 부르지 않는다). 저장은 마지막에 나온 그림: 4K 를 했으면 그 작업, 아니면 이 작업. PNG 를 처음 켤 때 폴더가 없으면 고르게 하고, 그만두면 스위치가 꺼진다. 4K 가 끝나면 그림 아래에 '4K 그림 열기'. 실패 글: '4K에서 멈췄어요: 메모리가 모자라요. 노이즈 제거까지 했어요.'
- [ ] **Step 4:** PASS. 앱 엔진에서: 노이즈 제거와 저장을 켜고 그리는 중에 화면을 새로 고친다 → 돌아온 뒤 '끝나면 이어서'가 시작하지 않고 찍은 번호는 남아 있다. 커밋 `BAE경: 끝나면 노이즈 제거 · 4K · 저장까지 이어서 하기`.

### Task 10: 찍어 둔 곳 고치기와 바로 그리기

**Files:** Create `make/markImage.ts`, `home/MarkList.tsx` · Modify `src/shared/bae/edit/marks.ts`, `state/drawRecord.ts`, `home/TaskPane.tsx`, `state/useBaeMake.ts` · Test Modify `tests/baeGyeongMarks.test.ts`, `tests/baeGyeongDrawRecord.test.ts`

**Interfaces — Produces:**

```ts
// edit/marks.ts — 보낼 표시만 추려 번호를 다시 매긴다
export function editRecord(o: { scope: 'marks' | 'all'; by: 'picture' | 'order'; marks: readonly BaeMark[]; whole: string; changed?: readonly string[]; clean?: boolean }): BaeEditRecord;
// drawRecord.ts
export function shouldAutoDraw(s: { on: boolean; stale: boolean; misfit: boolean; revising: boolean }): boolean;
// make/markImage.ts — JPEG 데이터 주소, 긴 변 1024, 빨간 선과 번호
export function drawMarked(img: CanvasImageSource, w: number, h: number, marks: readonly BaeEditMark[], longSide?: number): string;
useBaeMake.fixByOrder(p: { marks: BaeMark[]; whole: string }): Promise<void>;
MarkList({ marks, whole, onChange, onHot, readOnly });      // 묶음 2의 고치기 칸이 그대로 쓴다
```

- [ ] **Step 1: 실패하는 시험**

```ts
test('바로 그리기: 켰고, 재료가 그대로이고, 어긋난 것이 없을 때만', () => {
  const ok = { on: true, stale: false, misfit: false, revising: false }; assert.equal(shouldAutoDraw(ok), true);
  for (const k of ['stale', 'misfit', 'revising']) assert.equal(shouldAutoDraw({ ...ok, [k]: true }), false, k); assert.equal(shouldAutoDraw({ ...ok, on: false }), false);
});
test('찍어 둔 곳 고치기는 전체를 주문서부터 다시 그린 것으로 적히고, 말 없는 번호는 빠진다', () => {
  const r = editRecord({ scope: 'all', by: 'order', marks: [pin('간판을 지워 줘'), pin('')], whole: ' 조금 더 밝게 ' });
  assert.deepEqual([r.v, r.scope, r.by, r.marks.length, r.marks[0].n, r.whole], [1, 'all', 'order', 1, 1, '조금 더 밝게']);
});
```

- [ ] **Step 2: 구현.** '찍어 둔 N곳 고치기'(없으면 '여기서 바로 고치기')는 목록을 열 뿐이다. 'N곳 고쳐 그리기' 옆에 '약 150원 · 1분쯤'. 누르면 `revise(marksText(…), { reviewImage: drawMarked(…) })` 를 기다렸다가 그대로 `draw()` 로 간다. 어느 쪽이 실패해도 찍은 것과 말은 남고 저절로 다시 부르지 않는다. 성공하면 그 그림의 찍은 것을 비운다. '주문서가 오면 바로 그리기'는 처음에 꺼져 있다.
- [ ] **Step 3:** `npm run test:bae` → PASS. 앱 엔진에서: 두 곳을 찍고 단추 한 번 → 주문서와 그림이 이어지고 새 그림이 그 자리에 놓인다. 주문서가 실패하면(손잡이 `"fail":"order"`) 찍은 두 곳이 남는다. 커밋 `BAE경: 찍어 둔 곳을 단추 한 번으로 고쳐 그리기`.

### Task 11: 확인과 마무리

**Files:** Modify `DEVLOG/update-notes.json`, `CLAUDE.md`(BAE경 줄), `package.json` · Create(레포 밖) `C:/BAE_stage0/harness/ui1.mjs`

- [ ] **Step 1: 숨은 창으로 확인** (`flow_polish.mjs` 의 틀, Task 3 의 손잡이). 중간 그림 0 · 1 · 2장마다: 그림 위에 덮는 것이 없다 · 띠의 칸 수 · 완성 앞뒤 그림 상자가 같다 · 러프에 찍은 번호가 완성 그림의 같은 비율 자리다(16:9, 9:16, 기울기 6도). 그리는 중 다른 메뉴에 갔다 오면 내려오는 움직임이 없다. 완성 뒤 2초 동안 `requestAnimationFrame` 호출이 0 이다. 너비 390 · 820 · 1180 · 1440, 어두운 · 밝은 화면, 움직임 '최소', 키보드로 새 배경부터 고쳐 그리기까지.
- [ ] **Step 2: 진짜 그림 한 장.** 개발 실행이 아니라 중계기(`C:/BAE_stage0/relay/relay.mjs`)와 `gpt_check` 의 주문서 · 그림 시험으로 새 배경 한 장(약 150원). 화면 쪽은 그 결과 그림을 시험용 통로에 넣어 본다. 키를 껐으면 한솔에게 한 번 부탁하고, 그동안 다음 묶음의 돈 안 드는 작업을 한다.
- [ ] **Step 3: 검토 한 번**(superpowers:requesting-code-review, 이 묶음의 diff 전체) → 고친 것 반영.
- [ ] **Step 4:** 업데이트 안내(제목 '그림을 기다리는 화면이 달라졌어요', 비개발자 말 네 줄: 작화지 · 기다리면서 찍기 · 끝나면 이어서 · 시작 줄), CLAUDE.md 의 BAE경 줄, 버전 1.194.0. `npm run build:vite` 한 번 → 통과. PR 을 만든다(본문은 pr-creator 규칙, 앞뒤 화면 그림).
