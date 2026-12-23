# 사무실 고양이 1차(까만 고양이 정대준) 구현 계획

> **이 계획을 따르는 사람에게:** 이 세션에서 바로 만든다(superpowers:executing-plans 의 방식). 단계는 `- [ ]` 로 적었다. 실행 방법을 다시 묻지 않는다 — 한솔이 설계를 '이대로 만들기'로 승인했다(2026-12-23).

**Goal:** 까만 고양이 '정대준'이 진짜 사무실에 살며, 모든 PC 에서 같은 시각에 같은 일을 하고, 사람을 기억한다(v1.183.0).

**Architecture:** 고양이의 하루는 날짜의 씨앗 · 배치 · 빈도 · 날씨로 정해지는 순수한 계산이다(`cat/*.ts`). 사람이 만졌을 때만 소식 `k: 'd'` 하나를 보내고, 받은 PC 가 똑같이 계산한다. 무대에는 얇은 갈고리만 두고, 그리기 · 손대기 · 기억은 `cat/render/` 의 묶음 하나(`OfficeCat`)가 맡는다. 고양이는 책상 소품의 또렷한 층에 그려, 고양이만 움직일 때는 사무실을 다시 그리지 않는다.

**Tech Stack:** Electron 33(Chromium 130) · React 18 · TypeScript · three 0.186 · Supabase(세션 토큰 래퍼) · `node --test`

**Spec:** `docs/superpowers/specs/2026-12-23-office-cat-design.md`

## Global Constraints

- 고양이 이름 '정대준'. 까만 털(`black`). 확정한 그림(`cat/art/`)의 숫자는 바꾸지 않는다.
- 빈도의 처음 값: 툭툭 3 · 우당탕탕 3 · 수족관 앞 3 · 테라스 2.
- 새 무거운 의존을 더하지 않는다. 렌더러에서 Supabase 를 직접 부르지 않는다(IPC → 메인).
- 되풀이하는 서버 요청 · 신호를 만들지 않는다. 읽기는 사무실을 열 때 · 수첩을 열 때 · 통로가 다시 이어질 때, 저장은 1분에 한 번과 닫을 때.
- 개발 실행 · 미리보기는 서버에 쓰지 않는다. 시험용 인물의 일은 아무것도 보내지 않는다.
- 고양이 코드가 던진 오류로 사무실이 멈추지 않는다. 그 자리에서 잡아 고양이만 끈다.
- 고양이가 없던 화면(명단 밖 · 고양이가 살 수 없는 배치)은 예전과 점 하나까지 같다. 무대의 그림 · 누르기 · F 의 차례도 고양이가 닿지 않으면 그대로다.
- 충돌은 PT409, 거절은 22023. 서버 글을 앱보다 먼저 적용한다.
- 수조 안의 그림과 물고기의 움직임은 고치지 않는다(읽기만 한다).
- 앱에 보이는 글은 쉬운 한국어. 파일 · 함수 이름을 화면과 업데이트 내역에 쓰지 않는다.

## Review Focus

1. **고양이를 안은 채 창이 가려지거나 꾸미기 · 게임을 시작한다** — 고양이를 그 자리에 내려놓고 모두에게 알린다(붙어 있는 채로 굳지 않는다).
2. **서버를 못 읽는다(명단 밖 · 끊김 · 서버 글 앞)** — 고양이는 그대로 살고, 수첩은 "지금은 기억을 불러올 수 없어요" 라고만 말한다.
3. **'장난 받지 않기'를 켠 사람의 책상 · 얼굴 · 자리** — 고양이가 올라가지도, 물건을 건드리지도 않는다.
4. **테라스가 없거나 수족관이 없는 배치, 책상이 하나도 없는 배치** — 다른 일로 바뀌고 오류가 없다.
5. **불을 끈 방 · 테라스의 밤 · 네 방향 · 멀리 물러난 시점** — 고양이가 가구 뒤에서는 가려지고, 앞에서는 가려지지 않으며, 어두운 방에서는 눈만 남는다.

---

### 작업 1: 규격과 서버 글 — 끝(`7a6e8167`)

`src/shared/officeCat.ts`(이름 · 사이 · 소식 읽기) · `DEVLOG/migrations/2026-12-23-office-cat.sql` · 메인의 래퍼 넷 · 미리보기의 짝.

### 작업 2: 하루와 반응의 셈 — 끝(`bab7d10c`)

`cat/{catDice,catOften,catLand,catPlan,catDay,catAnchor,catCrash,catMess,catFollow,catBond,catBrain}.ts` · `cat/art/`.

### 작업 3: 수첩과 이름표의 화면 — 끝(`870cc6df`)

`cat/ui/{CatBook,CatTag}.tsx` · `office-cat.css`.

### 작업 4: 고양이 그리기

**Files:** Create `cat/render/catManner.ts` · `cat/render/catFrames.ts` · `cat/render/catLight.ts` · `cat/render/catExtras.ts` · `cat/render/CatSprite.ts`; Modify `render/officeDeskFine.ts`(재질 셋) · `render/OfficeScene.ts`(또렷한 층이 보이는지) · `render/terraceLight.ts`(빛의 숫자를 한 곳에); Test `tests/officeCatRender.test.ts`

**Interfaces:**
- Consumes: `CatShown`(`catFollow.ts`) · `drawCat` · `CAT_SIZE` · `CAT_DOTS`(`art/catArt.ts`) · `CatFallSeen`(`catMess.ts`)
- Produces:
  - `catPose(shown, turn, extra): CatFrame` — 무엇을 어느 쪽에서 몇 번째 장으로 그릴지. `CatFrame { move, t, dir, opts, mod, view, key }`. `key` 가 같으면 같은 그림이다.
  - `class CatFrames { take(frame, look): CatPictureKept }` — 최대 200장.
  - `catTerraceTint(at, tone): [r,g,b]` — 테라스에서 고양이에게 곱할 색.
  - `class CatSprite { show(view: CatView): boolean; visible; dispose() }` — 참이면 화면이 달라졌다.

- [ ] 시험: 시점을 돌리면 방향이 따라 돈다(`turn 1` 에서 세계의 남쪽을 보는 고양이는 화면에서 서쪽을 본다), `chase` 는 늘 고리의 시점, `belly` 는 뒤에서 볼 때 뒤집힌다, 같은 장이면 열쇠가 같다, 걷는 한 바퀴는 네 장, 200장을 넘기면 오래된 것부터 버린다, 테라스의 색이 셰이더 식과 같다(밤 · 노을 · 흐림 · 볕 네 때, 벽등에서 1 · 3 · 5칸)
- [ ] 구현 → `node --test tests/officeCatRender.test.ts` → 커밋

### 작업 5: 무대에 잇기

**Files:** Create `cat/render/OfficeCat.ts` · `cat/catDoing.ts`; Modify `render/OfficeStage.ts` · `domain/officeInteract.ts` · `cat/catFollow.ts`(품에 안긴 자리); Test `tests/officeCatStage.test.ts` · `tests/officeInteract.test.ts`

**Interfaces:**
- Consumes: 작업 4 의 `CatSprite`, `CatBrain` · `CatFollow` · `CatHeel` · `CatBond`
- Produces:
  - `class OfficeCat`(무대가 쥔다): `step(now, dt) → { moved, full }` · `draw(...)` · `aimed(clientX, clientY)` · `near() → 'pet' | 'hold' | null` · `press()` · `hear(u, deed)` · `called(u)` · `release()` · `dispose()`
  - `officeFAction` 의 새 답 `{ type: 'cat', hold: boolean }` · `{ type: 'catDown' }`
  - 무대의 공개 길: `setCat(state)` · `catView()` · `walkToCat()` · `tidyCat()` · `catFrame(canvas, seconds)`

- [ ] 시험: F 의 차례(사람 · 보드 · 창문 · 바닥 물건 · 내 자리 앉기 뒤, 수족관 앞), 안고 있으면 F 는 내려놓기, 꾹(0.45초)과 짧게를 가른다, 무대가 고양이만 움직일 때 사무실을 다시 그리지 않는다, 꾸미기 · 가려짐 · 게임이면 내려놓는다, 고양이 코드가 던지면 고양이만 빠진다
- [ ] 구현 → `npm run typecheck` · `npm run test:office` → 커밋

### 작업 6: 훅 · 수첩 · 같이 있기

**Files:** Create `cat/useOfficeCat.tsx`; Modify `OfficeView.tsx` · `useOfficeLive.tsx` · `domain/officeLiveLink.ts` · `render/officePeople.ts`; Test `tests/officeCatView.test.ts`

**Interfaces:**
- Consumes: `window.electronAPI.officeCat{Read,Add,Mess,Tune}` · `CatBond` · 작업 5 의 공개 길
- Produces: 위쪽 단추 줄의 고양이 단추, 수첩 창, 이름표

- [ ] 시험: 서버를 못 읽으면 수첩의 글과 고양이의 살아 있음, 채팅에 이름이 나오면 귀 까딱, 새 무대에 마지막 기준점을 다시 넣는다
- [ ] 구현 → 앱 엔진에서 화면 확인(밝은 방 · 어두운 방 · 수족관 · 테라스 낮 · 노을 · 밤 · 비, 네 방향, 가까이 · 멀리, 움직임 최소) → 커밋 → 페이지에 실제 화면 붙이기

### 작업 7: 내보내기

- [ ] `origin/main` 합치기 → `k: 'd'` 가 겹치지 않는지 확인
- [ ] 서버 글 예행 · 적용 · 확인, 머리말에 적용 번호
- [ ] CLAUDE.md · AGENTS.md · `DEVLOG/update-notes.json` · `package.json` 1.183.0
- [ ] `npm run build:vite` → PR · 머지 → `C:\Bflow-release` 에서 `npm run build` → 공유 드라이브(manifest 는 마지막) → 해시 확인
