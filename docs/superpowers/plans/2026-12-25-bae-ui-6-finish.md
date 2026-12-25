# BAE경 화면 손보기 6: 되살리기와 마무리 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 예전 HTML 에서 하던 '그림에 표시하며 검수하기'와 '1920×1080으로 저장'이 돌아오고, 지금 되던 일이 하나도 갈 곳 없이 남지 않았는지 끝까지 눌러 확인한다.

**Architecture:** 검수의 표시는 묶음 1의 표시(`BaeEditMark`)와 번호 층(`MarkLayer`)을 그대로 쓰고 지금 있는 칸 `selfReview` 에 담는다. 저장하는 그림은 화면이 만들고, 메인은 저장 창을 띄우고 쓰기만 한다.

**Tech Stack:** 묶음 1과 같다.

**Spec:** `docs/superpowers/specs/2026-12-25-bae-gyeong-ui-design.md` (5.8 · 5.9)

## Global Constraints

묶음 1의 것 그대로. 이 묶음에 더하는 것:

- 검수 표시는 내 검수에만. 검수자의 도장에는 넣지 않는다(서버를 바꿔야 한다).
- 1920×1080 은 자르지 않고 줄이기만 한다. 16:9 와 9:16 에서만 보인다.
- 화면은 저장할 경로를 넘기지 않는다. 자리는 메인의 저장 창이 정한다.
- 영어 주문서 직접 고치기와 ChatGPT용 글 복사는 되살리지 않는다.

## Review Focus

1. **저장 창에서 그만두기**: 아무 알림도 오류도 없이 닫힌다 (Task 2).
2. **제목에 파일 이름으로 못 쓰는 글자나 아주 긴 제목**: 그 글자를 빼고, 비면 'BAE경' 으로 저장된다 (Task 2).
3. **예전 검수 기록(표시가 숫자이거나 없음)**: 그대로 열리고 내보내기도 앞과 같다 (Task 1).
4. **러프가 없는 그림(4K · 불러온 그림)에서 '러프와 나란히'**: 단추가 눌리지 않고 까닭이 적힌다 (Task 2).
5. **검수를 적다가 다른 그림을 고름**: 적던 것이 그 그림에 남아 있고, 돌아오면 그대로다 (Task 1).

---

## 파일 지도

| 파일 | 맡는 일 |
|---|---|
| `home/ReviewTask.tsx` · `state/useBaeReviews.ts` (새로), `records/JobView.tsx` · `src/shared/bae/feedbackExport.ts` · `edit/marks.ts` | 그 자리에서 검수하기, 적던 검수, 한 건 보기와 내보내기의 표시 |
| `make/exportPictures.ts` · `make/exportDraw.ts` (새로), `home/PictureMenu.tsx` | 1920×1080 과 러프와 나란히: 셈과 그리기 |
| `electron/bae/baeJobsIpc.ts` · `localStore.ts` · preload · 게이트웨이 | 통로 둘: `bae:review-image` · `bae:save-picture` |

---

### Task 1: 그림에 표시하며 검수하기

**Files:** Create `home/ReviewTask.tsx`, `state/useBaeReviews.ts` · Modify `home/TaskPane.tsx`, `home/BenchParts.tsx`(`ReviewPanel` 을 없앤다), `home/benchStage.ts`(`'reviewing'`), `BaeGyeongView.tsx`(`saveReview`), `records/JobView.tsx`, `src/shared/bae/jobs.ts` · `edit/marks.ts` · `feedbackExport.ts`, `electron/bae/localStore.ts`, `electron/bae/baeJobsIpc.ts` 와 통로 다섯 곳 · Test `tests/baeGyeongReviewMarks.test.ts`, Modify `tests/baeGyeongFeedbackExport.test.ts`, `tests/baeGyeongJobs.test.ts`(통로 목록)

**Interfaces — Consumes:** `MarkLayer`, `MarkList`, `drawMarked`, `readMarks`, `marksToBook`, `marksForRecord`. **Produces:**

```ts
// jobs.ts
export interface BaeSelfReview { rate?: string; good?: string; bad?: string; marks?: BaeEditMark[] }     // 지금 칸에 marks 만 더한다. 예전 기록의 marks 는 숫자이므로 늘 readMarks 로 읽는다
// edit/marks.ts
export function reviewToMarks(r: unknown, newId: () => string): BaeMark[];                              // '이 표시로 고치기' = marksToBook(readMarks(r.marks), newId)
// useBaeReviews.ts — 적던 검수. 그림마다, 최근 스무 장, 초안에 함께 담는다(찍은 것과 같은 규칙)
export const useBaeReviews: UseBoundStore<{ drafts: Record<string, BaeSelfReview & { at: number }>; put(pic: string, v: BaeSelfReview): void; drop(pic: string): void; restore(raw: unknown): void }>;
// localStore.ts · types.ts · feedbackExport.ts
removeJobFile(jobId: string, name: string): Promise<void>;                                               // saveJobFile 과 같은 이름만
BaeGateway.reviewImage(jobId: string, jpeg: Uint8Array | null): Promise<boolean>;                        // 'bae:review-image' → 작업 폴더 review.jpg. null 이면 지운다. 이 PC 에 그 작업이 없으면 쓰지 않고 false
BaeFeedbackReview.notes: string[];                                                                       // '1. 문이 벽보다 커 보여요'
```

- [ ] **Step 1: 실패하는 시험**

```ts
test('표시가 있는 검수를 내보내면 번호마다의 말이 들어간다', () => {
  const r = baeFeedbackReviewOf({ rate: '다시', marks: [{ n: 1, kind: 'pin', x: 0.5, y: 0.5, say: '문이 벽보다 커 보여요' }, { n: 2, kind: 'loop', x: 0.2, y: 0.1, pts: [[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]], say: '' }] });
  assert.equal(r.marks, 2); assert.deepEqual(r.notes, ['1. 문이 벽보다 커 보여요', '2. (말 없음)']);
});
test('예전 검수는 앞과 같다', () => { assert.deepEqual([baeFeedbackReviewOf({ rate: '좋음', marks: 3 }).marks, baeFeedbackReviewOf({ rate: '좋음', marks: 3 }).notes], [3, []]); assert.equal(baeFeedbackReviewOf({}), null); assert.equal(baeFeedbackReviewOf({ strokes: [1, 2] }).marks, 2); });
test('검수 표시를 고칠 곳으로 옮긴다', () => { const m = reviewToMarks({ marks: [{ n: 1, kind: 'pin', x: 0.5, y: 0.5, say: '문을 줄여 줘' }] }, () => 'k'); assert.deepEqual(m, [{ id: 'k', kind: 'pin', x: 0.5, y: 0.5, say: '문을 줄여 줘' }]); assert.deepEqual(reviewToMarks({ marks: 3 }, () => 'k'), []); });
const R = () => useBaeReviews.getState();
test('적던 검수는 그림마다 남고, 저장하면 비운다', () => { R().put('a', { rate: '다시', bad: '문이 커요' }); R().put('b', { good: '빛이 좋아요' }); assert.equal(R().drafts.a.bad, '문이 커요'); R().drop('a'); assert.deepEqual(Object.keys(R().drafts), ['b']); R().restore({ c: 3 }); assert.deepEqual(R().drafts, {}); });
test('표시한 그림은 만든 사람의 작업 폴더에만 적힌다', async () => { assert.equal(await invoke('bae:review-image', ID, JPEG), true); assert.ok(await local.readJobFile(ID, 'review.jpg')); assert.equal(await invoke('bae:review-image', ID, null), true); assert.equal(await local.readJobFile(ID, 'review.jpg'), null); await assert.rejects(invoke('bae:review-image', OTHERS, JPEG)); assert.equal(await invoke('bae:review-image', ELSEWHERE, JPEG), false); });
```

- [ ] **Step 2:** FAIL 을 보고 **Step 3: 구현.** '검수 남기기'를 누르면 지금 할 일 칸이 검수로 바뀐다(`benchStage` 에 `reviewing: boolean` 을 넣어 `'reviewing'` 을 돌려준다. `materialsOpen` 은 이때 `prev` 그대로라 재료 칸과 그림이 움직이지 않는다): 좋음 · 보통 · 다시, 좋았던 점, 아쉬운 점, 표시 목록(`MarkList`), '저장' · '그만두기' · '이 표시로 고치기'. 이미 남긴 검수가 있으면 그것에서 시작한다. 그림을 누르면 고치기와 똑같이 번호와 동그라미가 찍힌다(고칠 곳과는 다른 책이다). '이 표시로 고치기'는 고칠 곳에 이미 찍은 것 뒤에 붙이고, 열두 곳이 넘으면 넘친 수를 알린다. 적던 것은 `useBaeReviews` 에 남아 다른 그림을 보고 와도 그대로이고, '저장'과 '그만두기'에서 비운다. 저장은 화면부터 바뀌고 실패하면 되돌린다(적던 것도 남는다). 저장할 때 `drawMarked` 로 만든 그림을 `reviewImage` 로 남긴다(실패해도 검수는 남는다). 한 건 보기에서는 결과 그림 위에 표시가 읽기만으로 보이고, 스위치로 끌 수 있다. 내보내기의 마크다운에 번호마다의 말을 적고, 표시한 그림(`marked`)은 이미 있는 자리로 들어간다.
- [ ] **Step 4:** `npm run test:bae` → PASS. 앱 엔진에서: 적다가 다른 그림을 골랐다 돌아오면 그대로다 · 한 건 보기의 표시가 찍은 자리와 1px 안에서 같고 스위치로 꺼진다. 커밋 `BAE경: 그림에 표시하며 검수하기`.

### Task 2: 1920×1080 과 러프와 나란히

**Files:** Create `make/exportPictures.ts`(셈), `make/exportDraw.ts`(캔버스) · Modify `home/PictureMenu.tsx`, `records/JobView.tsx`(같은 저장 메뉴), `electron/bae/baeJobsIpc.ts` 와 통로 다섯 곳 · Test `tests/baeGyeongExportPictures.test.ts`, Modify `tests/baeGyeongJobs.test.ts`(통로 목록)

**Interfaces — Produces:**

```ts
// exportPictures.ts
export function fhdSize(w: number, h: number): [number, number] | null;               // [1920,1080] · [1080,1920]. null 이면 단추가 보이지 않는다
export function sideBySide(rough: { w: number; h: number }, pic: { w: number; h: number }): { w: number; h: number; rough: Rect; pic: Rect };   // 높이를 그림에 맞추고 사이 24, 바탕 흰색
export function exportName(title: string, what: [number, number] | 'side'): string;    // 지금 저장처럼 못 쓰는 글자를 빼고 40자까지
export function sideOff(j: BaeJob): string | null;                                     // '러프와 나란히'를 못 누르는 까닭
// exportDraw.ts
export function drawFhd(pic: Blob): Promise<Blob>;
export function drawSide(rough: Blob, pic: Blob): Promise<Blob>;
// types.ts
BaeGateway.savePicture(defaultName: string, png: Uint8Array): Promise<string | null>;  // 'bae:save-picture'. `bae:save-as` 처럼 저장한 자리, 그만두면 null
```

- [ ] **Step 1: 실패하는 시험**

```ts
test('자르지 않고 줄일 수 있는 비율에서만', () => { assert.deepEqual(fhdSize(2048, 1152), [1920, 1080]); assert.deepEqual(fhdSize(1152, 2048), [1080, 1920]); assert.equal(fhdSize(1536, 1024), null); assert.equal(fhdSize(1600, 900), null); });   // 커지게 하지는 않는다
test('나란히', () => { const r = sideBySide({ w: 1024, h: 576 }, { w: 2048, h: 1152 }); assert.deepEqual([r.w, r.h, r.rough, r.pic], [2048 * 2 + 24, 1152, { x: 0, y: 0, w: 2048, h: 1152 }, { x: 2072, y: 0, w: 2048, h: 1152 }]); });
test('파일 이름', () => {
  assert.equal(exportName('편의점 앞 저녁', [1920, 1080]), 'BAE경_편의점 앞 저녁_1920x1080.png'); assert.equal(exportName('골목', [1080, 1920]), 'BAE경_골목_1080x1920.png'); assert.equal(exportName('골목', 'side'), 'BAE경_골목_러프와 나란히.png');
  assert.equal(exportName('a/b:c*?', 'side'), 'BAE경_abc_러프와 나란히.png'); assert.equal(exportName('///', [1920, 1080]), 'BAE경_1920x1080.png'); assert.equal(exportName('가'.repeat(200), 'side'), `BAE경_${'가'.repeat(40)}_러프와 나란히.png`);
});
test('러프가 없으면 까닭을 말한다', () => { assert.equal(sideOff(rec('u', { kind: 'upscale' })), '러프가 없는 그림이에요'); assert.equal(sideOff(rec('n', { images: { rough: 'x' } })), null); });
test('저장 창은 메인이 띄운다: 그만두면 null, 이름이 이상하면 BAE경.png, PNG 가 아니면 거절', async () => {
  const asked = []; deps.saveAs = async (n) => { asked.push(n); return null; };
  assert.equal(await invoke('bae:save-picture', 'BAE경_a.png', PNG), null); await invoke('bae:save-picture', 'C:/x/y.png', PNG); assert.deepEqual(asked, ['BAE경_a.png', 'BAE경.png']);
  await assert.rejects(invoke('bae:save-picture', 'BAE경_a.png', new Uint8Array([1, 2, 3])));
});
```

- [ ] **Step 2:** FAIL 을 보고 **Step 3: 구현.** 줄이기는 `scaled`(고품질)로 한 번에 한다. 메인은 이름 검사(`bae:save-as` 의 것)와 PNG 머리 여덟 바이트, 64MB 한도(`MAX_PICTURE_BYTES`)만 본다. 러프는 이 PC 의 `rough.jpg`, 없으면 서버 미리보기. 크기 안내 글('줄여서 저장할 수 있어요')은 HTML 기대 값이 지키므로 그대로 둔다(단추가 생겨 그 말이 맞게 된다). 저장에 성공하면 지금처럼 '저장했어요', 그만두면 아무 말도 하지 않는다. 지금 '크게 보기' 안의 저장은 그대로다.
- [ ] **Step 4:** PASS. 앱 엔진에서: 16:9 와 9:16 그림을 두 가지로 저장하고, 시험용 통로가 받은 PNG 를 다시 읽어 크기(1920×1080 · 1080×1920 · 두 그림과 사이 24)를 잰다. 커밋 `BAE경: 1920×1080 과 러프와 나란히 한 장으로 저장하기`.

### Task 3: 한 줄씩 눌러 보기와 문서

**Files:** Modify `AGENTS.md`, `CLAUDE.md`, `CONTEXT.md`(BAE경 파일 지도), `DEVLOG/update-notes.json`, `package.json`, 설계 문서(상태) · Create(레포 밖) `C:/BAE_stage0/harness/ui6.mjs`

- [ ] **Step 1: 갈 곳 없는 기능이 없나.** 설계 5.9 의 표 열다섯 줄을 숨은 창에서 한 줄씩 누른다. 줄마다 '새 자리에서 눌림 · 앞 버전과 같은 결과'를 적은 표를 PR 에 넣는다. 앞 버전(v1.193.0)의 화면에 있던 단추 이름을 모두 모아(`aria-label` 과 단추 글) 새 화면과 견줘, 사라진 이름마다 새 이름이나 새 자리를 적는다 → 빈칸 0.
- [ ] **Step 2: 여섯 묶음을 이어서 한 바퀴.** 새 배경 → 기다리며 찍기 → 고치기 두 번 → 검수 → 다른 각도로 → 같은 장소 새 컷 → 기록에서 선 따라가기 → 1920×1080 저장. 어두운 · 밝은 화면, 너비 넷, 움직임 '최소', 키보드만.
- [ ] **Step 3: 남은 것이 없나.** `make/dotField` · `MakingStage` · `ReviewPanel` · `ResultTools` · 안 쓰는 css 가 남지 않았는지 `npm run typecheck` 와 검색으로 본다.
- [ ] **Step 4: 검토 한 번** → 반영.
- [ ] **Step 5:** AGENTS.md 에 BAE경 화면의 규칙(표시 밖 0% · 끼우지 않은 그림 · 재료 한 벌은 이 PC 에만 · 기준 읽는 차례 · 선은 그림을 가리지 않음), 설계 문서의 상태를 '만들었음'으로, 11장 '나중에'에서 이번에 알게 된 것 고치기. 업데이트 안내('검수할 때 그림에 바로 표시하고, 1920×1080으로 저장해요'), 버전 1.199.0, `npm run build:vite` 한 번, PR.
