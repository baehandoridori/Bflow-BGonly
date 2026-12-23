# 사무실 액팅 ① — 키프레임 단축키와 어항에 비친 시선 · 동작 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 동작 탭에서 손을 키보드에 둔 채 키를 고르고 · 옮기고 · 지우고 · 복사하게 하고, 어항 유리에 비친 사람이 지금 하는 동작과 시선 그대로 보이게 한다.

**Architecture:** 키 묶음의 계산은 `OfficeAnimationStore` 의 새 메서드 다섯, 어떤 키가 무슨 일인지는 순수 함수 `officeAnimatorKey`, 시간 줄의 누르기 · 끌기는 새 컴포넌트 `OfficeTimeline` 이 맡고 `OfficeAnimator` 는 잇기만 한다. 어항은 재생기(`Playback`)가 마지막으로 그린 순간을 기억해 두었다가 **어항에서 보이는 방향**으로 같은 칸을 만들어 주고(`reflect`), `visitors.ts` 는 그 그림을 받아 지금의 옅기 · 물결 그대로 그린다.

**Tech Stack:** React 18 + TypeScript, Canvas 2D, three.js. 새 의존성 없음. 시험은 `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-23-office-acting-design.md` 6절 · 5-1 · 10절 · 11절 (2026-12-23 한솔 승인 — "이대로 진행")

**실행 방식:** Native(이 세션에서 직접, 끝에 새 검토 한 번). 사무실 작업은 확인 뒤 배포까지 묻지 않는다(한솔의 상시 지시).

## Global Constraints

- 저장 형식 · 서버 · 실시간 소식은 바꾸지 않는다. 남에게 가는 시선(`sender.look`)의 계산도 그대로다.
- 수조 안의 그림(물고기 · 풀 · 물 · 빛)은 손대지 않는다. 옅기 · 물결 · 가림 규칙은 그대로다.
- 아무것도 안 그린 사람의 화면(사무실 · 어항)은 고치기 전과 같다.
- 한 번의 조작은 되돌리기 한 단계다. 칸은 0~47.
- 키는 `event.code`. 글을 적는 칸에서는 하나도 듣지 않고, 들은 키는 편집기 밖으로 새지 않는다.
- 그림판 위의 `Ctrl+C · X · V` · `Delete` · 방향키는 지금처럼 점의 것이다.
- 화면 말씨: 짧고 쉬운 말. 끈 단추는 `aria-disabled`. 기울임꼴 금지.
- 확인: `npm run typecheck` + `npm run test:office` + `npm run test:habitat`. 화면은 보이지 않는 앱 엔진 창으로.

## Review Focus

1. 시간 줄의 재생 위치를 잡고 훑으려다 키가 옮겨진다 → 눌러서 **고른** 키를 끌 때만 옮겨지고, 고르지 않은 칸에서 끌면 전처럼 훑는다. (Task 2)
2. 색 막대 · 길이 막대에 포커스가 있을 때 `Home` · `Delete` · `Alt+←` 를 누른다 → `Home` · `End` 는 막대의 것이고 키를 지우지 않는다. (Task 2)
3. 처음의 숨쉬기(지금 옷을 따라가는 것)에서 한 칸을 옮기거나 지운다 → 그 순간 보통 동작으로 굳고 네 방향의 나머지 키가 그대로 남는다. (Task 1)
4. 사무실과 어항이 같은 그림을 서로 다른 시선으로 함께 그린다 → 매 장 새로 만들지 않는다. (Task 3)
5. 어항에서 마우스로 먹이를 주는 동안 내 모습이 깜빡인다 → 눈이 실제로 옮겨 갈 때만 다시 나타나고, 튀지 않고 0.3초에 걸쳐 짙어진다. (Task 3)

---

### Task 1: 키 묶음의 계산

**Files:** Modify `src/features/office/domain/officeAnimation.ts` · Test `tests/officeAnimatorKeys.test.ts`(새로), 기존 `officeAnimationAccount` · `officeAuditChar` 의 `copyKey` · `pasteKey` 부르는 자리

**Interfaces — Produces:**
- `OfficeAnimationClip = { span: number; keys: { at: number; pixels: OfficePixels | null }[] }` (앞의 `{ source, pixels }` 를 대신한다. `at` 은 첫 칸에서의 거리)
- `keysIn(index, dir, from, to): number[]` · `nextKey(index, dir, frame, way: -1 | 1): number | null`
- `copyKeys(index, dir, from, to, base): OfficeAnimationClip | null` — 첫 칸은 키가 아니어도 그 칸에 보이는 그림으로 담는다(보이는 그대로 붙는다). 길이 밖에서 시작하면 null.
- `pasteKeys(index, dir, frame, clip, base): number` — 넘쳐서 빠진 키 수. 붙인 길이(span) 안에 있던 키는 새것으로 바뀐다.
- `removeKeys(index, dir, frames, base): number` — 지운 수. 0 이면 기록하지 않는다.
- `moveKeys(index, dir, frames, by, base): number` — 실제로 옮긴 칸 수(0칸 · 47칸에서 멈춘다). 0 이면 기록하지 않는다.
- `pull(index, dir, frame): boolean` — `hold` 의 반대. 보는 칸이 키이고 바로 다음도 키면 다음 키가 그 자리를 차지한다. 길이는 끝 칸을 뺐거나(보는 칸이 끝 칸) 이 방향의 끝 키가 당겨졌을 때만, 다른 방향의 키가 끝 칸에 없으면 한 칸 준다.

- [x] 시험을 쓴다: 구간의 키 찾기(자동 숨쉬기 포함) / 여러 키 복사 → 다른 방향에 붙이면 간격과 점이 같고 되돌리기 한 번 / 45칸에 붙이면 넘친 수를 돌려주고 48칸 밖은 없음 / 옮기기가 0 · 47에서 멈추고 간격 유지, 겹친 키는 새것 / 자동 숨쉬기에서 지우면 `automatic: false` 이고 다른 방향의 키가 그대로 / `hold` 뒤 `pull` 이면 키와 길이가 처음과 같다(중간 · 끝 칸 · 끝 키 세 경우) / 붙은 두 키에서 `pull` 하면 앞 키가 빠진다 / 할 일이 없으면 `canUndo` 가 그대로다
- [x] 실패를 본다 → 구현 → `node --test tests/officeAnimatorKeys.test.ts` 통과 → 커밋

### Task 2: 단축키와 시간 줄

**Files:** Create `src/features/office/domain/officeAnimatorKeys.ts`, `src/features/office/ui/OfficeTimeline.tsx` · Modify `ui/OfficeAnimator.tsx`, `ui/office-animator.css` · Test `tests/officeAnimatorKeys.test.ts`

**Interfaces — Produces:**
- `type OfficeAnimatorPlace = 'text' | 'slider' | 'board' | 'time' | 'button' | 'other'`
- `officeAnimatorKey(event, place): OfficeAnimatorAct | 'swallow' | null` — 누르고 있어 되풀이된 복사 · 자르기 · 붙여넣기 · 지우기는 `'swallow'`
- `OFFICE_ANIMATOR_HELP: readonly { keys: string; does: string }[]` — `?` 에 보이는 표
- `<OfficeTimeline length current kinds picked onSeek onPick onMove />` — 누르면 그 칸, 키를 누르면 고르기, `Shift`+누르기는 범위, 고른 키를 끌면 옮기기(끄는 동안은 갈 자리만 비추고 놓을 때 한 번), 그 밖의 끌기와 위의 초 눈금은 훑기. 안의 `input[type=range]` 는 키보드 · 화면 읽기용으로 남긴다.

- [x] 시험을 쓴다: 표의 키마다 하는 일 / `text` 는 F5~F7 을 삼키기만 하고 나머지는 넘김 / `board` 의 Ctrl+C·X·V·Delete 는 null, Alt+C·X·V 와 `,` `.` 는 동작 / `slider` 의 Home · End 는 null / Ctrl+Alt 겹침은 null / 편집기 소스가 `officeAnimatorKey` 하나로만 가르고 들은 키를 `stopPropagation` 한다
- [x] 실패 → 구현 → 통과. 화면에서 단추 줄이 패널 폭 500 · 380 에서 어수선하지 않은지 본다 → 커밋

### Task 3: 어항에 비친 시선과 동작

**Files:** Modify `render/BaeMotion.ts`, `render/officePeople.ts`, `render/OfficeStage.ts`, `domain/eyeStore.ts`, `domain/officeAquarium.ts`, `habitat/aquarium/visitors.ts`, `habitat/aquarium/stage.ts`, `habitat/Habitat.tsx`, `OfficeView.tsx` · Test `tests/officeAquariumMotion.test.ts`(새로)

**Interfaces — Produces:**
- `Playback.reflect(key: OfficeFrameKey, dx, dy): OfficePixels | null` — `draw` 도 이것으로 그린다(한 길). 재생하지 않는 사람은 null.
- `BaePeerMotion.through(key, sign: 1 | -1)` · `BaeMotion.through(key, face: {x,y} | null): { pixels, stir: string } | null` — `stir` 은 누른 동작의 칸과 눈이 그려진 자리. 숨쉬기는 세지 않는다.
- `officeGlassGaze(tank, camera): 1 | -1` — 화면의 좌우가 어항에서 뒤집히는가.
- `Visitor.look?: (face: {x,y} | null) => { pixels: OfficePixels; stir?: string } | null`, `Visitor.pixels?`
- `visibleVisitors(now, place?: (u, v) => {x,y})` — 어항의 자리 → 창의 자리. 내 얼굴 자리는 `visitorFace(visitor)`.
- `OfficeStage.playMotion(slot): string | null` — 할 수 없으면 까닭. `Habitat` 의 `onMotion?: (slot) => string | null`.

- [x] 시험을 쓴다: 동작 중인 나 · 동료의 어항 그림이 **어항 방향**의 같은 칸과 점까지 같다 / 동작 · 시선이 없으면 앞 버전과 같은 그림 / 시선의 좌우가 뒤집힌다(180도 돌린 어항은 그대로) / 동작이 도는 동안 5초가 지나도 남고 끝나면 5초 뒤 사라진다 / 숨쉬기만 켜면 5초 뒤 사라진다 / 동료의 옅기는 동작으로 바뀌지 않는다 / 어항을 연 채 `playMotion(1)` 이 내 동작을 시작하고 앉아 있으면 까닭을 준다 / 같은 그림 · 두 시선을 번갈아 물어도 같은 객체를 준다 / `Habitat` 이 `Ctrl+1~4` 를 꾸미는 중 · 패널 · 글 칸에서 받지 않는다
- [x] 실패 → 구현 → 통과 → `npm run test:habitat` 도 통과 → 커밋

### Task 4: 확인 · 문서 · 배포

- [x] `npm run typecheck` · `test:office` · `test:habitat`
- [x] 보이지 않는 앱 엔진 창으로: 동작 탭(500 · 380, 밝은 · 어두운 화면)에서 고르기 · 끌기 · 붙여넣기 · 되돌리기, 어항에서 인사하는 내 모습과 마우스를 따라가는 눈
- [x] 새 눈으로 하는 검토 한 번, 나온 것을 고친다
- [x] 버전 1.184.0(1.183.0 은 다른 묶음이 먼저 썼다) · `update-notes.json` · CLAUDE.md · AGENTS.md · ROADMAP.md
- [ ] `npm run build:vite` → PR → 머지 → 정식 빌드 → G드라이브(manifest 마지막) → 확인
