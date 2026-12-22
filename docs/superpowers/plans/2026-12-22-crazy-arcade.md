# 미친놈들 아케이드 시험판 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 사무실 게임방에서 '미친놈들 아케이드'를 연습 상대 · 옆 사람과 로비부터 결과까지 직접 해 볼 수 있게 한다(이 PC 의 미리보기에서만).

**Architecture:** 규칙은 화면 · 시계를 모르는 순수 모듈(`stepCrazy(match, inputs)` 한 틱 = 1/60초)이고, 키보드와 연습 상대는 같은 모양의 입력만 준다. 화면은 도트 그림판(2D) 위에 그래픽카드 유체(WebGL2)를 얹어 규칙의 상태와 일 목록을 읽기만 한다. 게임방에는 로비 칸 하나와 `ClubHost` 의 갈래 하나로만 잇는다.

**Tech Stack:** React 18 + TypeScript, Canvas 2D, WebGL2, WebAudio. 새 의존성 없음. 시험은 `node --test`(Node 22 의 타입 벗기기).

**Spec:** `docs/superpowers/specs/2026-12-22-crazy-arcade-design.md` (2026-12-22 한솔 승인)

**실행 방식:** 한솔이 설계를 승인할 때 "이 대화에서 끝까지 만든다"에 답했다 → Native(이 세션에서 직접, 끝에 새 검토 한 번).

## Global Constraints

- 미리보기(`?preview=1`)에서만 보인다. 판단은 `featureFlag.ts` 의 `canPlayCrazyArcade()` 하나.
- 서버 · 실시간 통로 · 파일 IPC 에 아무것도 보내지 않는다. `club/clubRules.ts` 의 `games` 에 넣지 않는다.
- 명훈카와 그림 데이터는 git 에 없다: `crazy-arcade.local`(이 워크트리 → 메인 체크아웃 순서)에서 묶을 때만 읽는다. 없으면 코드로 그린 분홍 인형.
- `rules/` · `bots/` 는 three · DOM · `Date` · `Math.random/sin/cos/exp` 없이, `.ts` 를 붙여 import, enum 금지. 무작위는 `match.rng` 하나.
- 키는 `event.code`. Shift · Ctrl 은 쓰지 않는다. CSS 의 동작 줄이기는 `@media (prefers-reduced-motion: reduce)` 만, 밝은 화면은 `[data-color-mode="light"]` + `--color-*`.
- 화면 말씨: '빼기' · '닫기' · '처음 값으로'('삭제 · 초기화 · 종료 · 치우기 · 없애기 · 모션' 금지). 기울임꼴 금지. 끈 단추 대신 `aria-disabled`.
- 시험은 `tests/officeCrazy*.test.ts`. 작업 중 확인은 `npm run typecheck` + `npm run test:office`. 화면 확인은 앱 엔진(Electron 33)으로 보이는 창 없이.
- 버전 · `update-notes.json` · PR · 배포는 하지 않는다. 다른 세션이 만지는 `ClubHost.tsx` · `ClubLobby.tsx` 는 새 줄만 더한다.

## Review Focus

1. 키를 누른 채 다른 창으로 갔다 온다 → 저절로 멈추고, 돌아왔을 때 혼자 걷지 않는다. (Task 9 `crazyKeys` 시험)
2. 조절판 슬라이더를 만진 뒤 방향키 · Space 를 누른다 → 슬라이더가 아니라 캐릭터가 움직인다. (Task 9)
3. 응가를 겨누는 중에 갇힌다 → 겨누기가 풀리고, 키를 떼도 던져지지 않으며 응가는 줄지 않는다. (Task 4)
4. 두 사람이 겹쳐 선 칸에 한 사람이 풍선을 놓는다 → 둘 다 걸어 나올 수 있다. (Task 2)
5. 판 중간에 조절판에서 풍선 시간 · 갇힌 시간을 바꾼다 → 이미 놓인 것은 처음 정한 시각을 지키고 새것부터 바뀐다. (Task 3)

## 파일

`src/features/office/crazy/` 아래:

| 파일 | 맡은 일 |
|---|---|
| `rules/types.ts` | 판의 모양(JSON 값만)과 입력 · 일의 종류 |
| `rules/tune.ts` | 처음 값과 조절판의 범위, 저장된 값 다듬기 |
| `rules/maps.ts` | 맵 셋, 시작 자리 |
| `rules/create.ts` | 판 만들기 |
| `rules/walk.ts` | 걷기 · 모퉁이 미끄러짐 · 밀기 |
| `rules/blast.ts` | 풍선 줄기와 연쇄 |
| `rules/gas.ts` | 지금 어느 칸이 무슨 방귀로 위험한지(판정과 그림이 함께 읽는다), 조여 오는 시각 |
| `rules/step.ts` | 한 틱 |
| `rules/awards.ts` | 웃긴 상 |
| `bots/forecast.ts` · `bots/route.ts` · `bots/brain.ts` | 앞날의 위험 · 길 · 판단 |
| `render/crazyArt.ts` · `render/crazyCast.ts` | 도트 그림 · 로컬 그림 파일 |
| `render/gasShapes.ts` · `render/gasGpu.ts` · `render/gasCpu.ts` | 유체에 줄 모양(순수) · WebGL2 · 대신하는 CPU |
| `render/CrazyBoard.ts` | 판 그리기 |
| `crazyRoom.ts` · `crazyKeys.ts` · `crazyPrefs.ts` · `crazyNet.ts` · `crazySound.ts` | 방의 상태(순수) · 키 → 입력(순수) · 이 PC 저장 · 인터넷 숫자(순수) · 소리 |
| `ui/CrazyGame.tsx` · `ui/CrazyRoom.tsx` · `ui/CrazyPlay.tsx` · `ui/CrazyTunePanel.tsx` · `ui/CrazyResult.tsx` · `ui/crazy.css` | 화면 |

고칠 곳: `club/ClubLobby.tsx`(없어도 되는 prop 하나와 칸 하나), `club/ClubHost.tsx`(갈래 하나), `OfficeView.tsx`(네 방향 그림 넘기기), `render/OfficeStage.ts`(`clubRest`), `playground/featureFlag.ts`, `vite.config.ts`.

---

### Task 1: 판의 뼈대와 걷기

**Files:** Create `rules/types.ts` `rules/tune.ts` `rules/maps.ts` `rules/create.ts` `rules/walk.ts` `rules/step.ts` · Test `tests/officeCrazyWalk.test.ts`

**Interfaces — Produces:**
- `CRAZY_W = 15`, `CRAZY_H = 13`, `CRAZY_TPS = 60`, `cellOf(x, z): number`(`x + z * 15`). 자리는 칸의 가운데가 정수.
- `CrazyDir = 0|1|2|3|4`(없음 · 위 · 아래 · 왼쪽 · 오른쪽), `CrazyInput { dir; alt; drop; toss; use }` — 누르고 있는지만. `alt` 는 함께 누르고 있는 앞의 방향.
- `CrazyBlock = 0|1|2|3|4`(없음 · 상자 · 서랍장 · 막힌 것 · 응가), `CrazyItem = 0..6`(없음 · 비커 · 고구마 · 응가 · 슬리퍼 · 명훈카와 · 해적).
- `createCrazyMatch(setup: { seed; mode: 'solo'|'team'; map: CrazyMapId; tune: CrazyTune; players: { team: 0|1; kit: CrazyKit }[] }): CrazyMatch`
- `stepCrazy(match, inputs: readonly CrazyInput[]): CrazyEvent[]` — match 를 그 자리에서 고친다.
- `speedOf(match, player): number`(초당 칸), `CRAZY_TUNE: CrazyTune`(설계 §10 의 값), `readCrazyTune(value: unknown): CrazyTune`(모르는 값 · 범위 밖은 처음 값으로).

- [ ] **Step 1: 실패하는 시험** — 맵 셋이 15×13 · 180도 대칭 · 시작 자리 여덟이 비어 있고 부서지는 것을 걷으면 모두 이어진다 / 1초 걸으면 4.4칸(±0.08) / 벽에 대고 60틱 눌러도 자리가 1e-9 도 안 변한다 / 열린 길에서 0.35 어긋난 채 위를 누르면 멈추지 않고 들어가 줄 가운데에 선다 / `dir` 이 막히고 `alt` 가 열려 있으면 `alt` 로 걷다가 첫 열린 길에서 `dir` 로 꺾는다 / 서랍장은 17틱에는 그대로, 18틱에 한 칸 밀리고(0.3초) 건너편에 블록 · 풍선 · 사람이 있으면 안 밀리며 건너편 아이템은 사라진다 / 상자는 안 밀린다
- [ ] **Step 2:** `node --test tests/officeCrazyWalk.test.ts` → 모듈이 없어 실패
- [ ] **Step 3: 구현.** 걷기의 셈(시험만으로 정해지지 않는 것): 앞칸 `t` 는 진행 방향의 다음 정수. 내 줄(`round(옆)`)과 걸친 옆줄의 앞칸을 함께 본다 — 둘 다 열림: 그대로 / 내 줄만 열림: 줄 가운데로 먼저 미끄러지고 남은 거리로 전진 / 옆줄만 열리고 어긋남 ≥ 0.18: 옆줄로 미끄러짐 / 둘 다 막힘: 멈춤(미는 블록이면 어긋남을 없애며 밀기 시간을 쌓는다).
- [ ] **Step 4:** 같은 명령 → 모두 통과. **Step 5:** 커밋 `미친놈들 아케이드: 판의 뼈대와 걷기`

### Task 2: 풍선 · 줄기 · 블록 · 아이템

**Files:** Create `rules/blast.ts` `rules/gas.ts` · Modify `rules/step.ts` · Test `tests/officeCrazyRules.test.ts`

**Interfaces — Produces:** `blastArms(blocks, x, z, reach): { arms: [up,down,left,right]; hits: number[] }` · `gasNow(match): Uint8Array`(칸마다 0 없음 · 1 줄기 · 2 응가 · 3 조여 옴 · 4 창문) · 일: `drop boom break crack pick push`

- [ ] **Step 1: 실패하는 시험** — 처음에는 두 개까지 놓인다 / 180틱 뒤 터지고 네 방향 1칸, 30틱 남는다 / 비커 하나면 2칸 / 줄기는 상자 하나를 부수고 멈추고 그 칸은 위험하지 않다, 막힌 블록은 그대로 / 옆 풍선이 같은 틱에 따라 터진다, 두 풍선이 같은 상자를 같이 때려도 아이템은 하나 / 바닥 아이템은 줄기에 사라지고 그 줄기가 부순 상자의 아이템은 남는다 / 놓은 사람은 걸어 나올 수 있고 나온 뒤에는 막힌다, **겹쳐 서 있던 남도 나올 수 있다**(Review Focus 4) / 한도(비커 8 · 고구마 8 · 슬리퍼 6 · 응가 3)를 넘지 않는다 / 확률 0 이면 안 나오고 1 이면 늘 나온다
- [ ] **Step 2:** 실패 확인 → **Step 3:** 구현(터짐은 그 틱의 처음 블록으로 모두 계산한 뒤 한꺼번에 부순다) → **Step 4:** 통과 → **Step 5:** 커밋

### Task 3: 갇힘 · 구출 · 탈것 · 비상용 · 이기고 지기

**Files:** Modify `rules/step.ts` · Test `tests/officeCrazyRules.test.ts`

**Interfaces — Produces:** `CrazyPlayer.state: 'on'|'caught'|'out'`, `match.over: null | { at; winner: number }`(팀 번호 또는 자리, 비기면 -1) · 일: `caught saved popped ride-off mask spray over`

- [ ] **Step 1: 실패하는 시험** — 몸 가운데가 가장자리에서 0.12 안이면 안 갇힌다 / 갇히고 300틱 뒤 터진다 / 내 줄기 · 우리 팀 줄기에도 갇힌다 / 우리 팀이 닿으면 살아나 72틱 동안 안 갇힌다, 적이 닿으면 바로 터진다, 같은 틱이면 구출, 갇힌 직후 18틱은 아무 일 없음, 갇힌 사람끼리는 아무 일 없음 / 탈것은 한 번 대신하고 90틱 무적, 탈것 속도 고정(4.75 · 7.9)이고 내리면 슬리퍼 속도 / 마스크는 저절로 한 번, 탈것이 먼저 / 방향제는 갇혔을 때만 쓰이고 72틱 무적 / 개인전 마지막 한 명 · 팀전 마지막 한 팀, 같은 틱이면 많이 가둔 쪽, 같으면 -1 / 지면 먹은 아이템이 최대 5개 흩어진다 / **판 중간에 `match.tune` 을 바꿔도 놓인 풍선과 갇힌 사람의 시각은 그대로**(Review Focus 5)
- [ ] **Step 2~5:** 실패 확인 → 구현 → 통과 → 커밋

### Task 4: 응가 · 조여 오기 · 창문 방구 · 상

**Files:** Create `rules/awards.ts` · Modify `rules/step.ts` `rules/gas.ts` · Test `tests/officeCrazyRules.test.ts`

**Interfaces — Produces:** `poopAim(match, seat): { x; z } | null`(표시와 던지기가 같이 쓴다) · `closeTick(match, x, z): number` · `CRAZY_WINDOWS = [1, 4, 7, 10, 13]` · `crazyAwards(match): { id: 'king'|'self'|'saver'; seats: number[]; count: number }[]` · 일: `toss splat harden close-warn close puff-warn puff`

- [ ] **Step 1: 실패하는 시험** — 키를 누르는 동안 1칸에서 6칸으로 멀어지고 떼면 던진다, 막힌 칸이면 가까운 빈 칸, **겨누는 중에 갇히면 풀린다**(Review Focus 3) / 48틱 뒤 떨어지고 바깥 칸은 24틱에 걸쳐 차며 240틱 머문다, 던진 사람도 갇힌다, 블록 칸에는 없고 아이템 · 풍선은 그대로 / 가스 있는 동안 한 번은 금, 두 번째에 부서지며 가스도 걷힌다, 풍선 하나는 한 번만 친다, 걷힌 뒤에는 한 번에 부서지고 밀린다 / 150초에 바깥 겹, 6초마다 한 겹, 한가운데가 마지막이고 그 안에서는 구출이 안 되며 방향제는 듣는다, 부서지는 블록은 아이템 없이 부서지고 막힌 블록 · 풍선 · 아이템은 그대로 / 진 사람은 창문 다섯을 옮겨 다니며 600틱에 한 번, 48틱 예고 뒤 아래 6칸(블록 앞에서 멈춤), 블록 · 풍선 · 아이템은 그대로, 조절판에서 끄면 안 나온다 / 상은 0 이면 안 뽑고 같은 수면 함께
- [ ] **Step 2~5:** 실패 확인 → 구현 → 통과 → 커밋

### Task 5: 연습 상대

**Files:** Create `bots/forecast.ts` `bots/route.ts` `bots/brain.ts` · Test `tests/officeCrazyBots.test.ts` · 버리는 스크립트(스크래치패드) `arena.mjs`

**Interfaces — Consumes:** Task 1~4 전부. **Produces:** `createCrazyBot(seat, { skill: 0|1|2, seed }): { think(match): CrazyInput }`

- 위험 예보: 풍선을 시각 차례로 돌려 연쇄와 부서질 블록까지 본 '칸마다 위험한 때' 목록. 길: 칸 × 안전한 때를 마디로 하는 가장 이른 길 찾기. 놓기 전에는 가상 풍선을 넣고 빠져나갈 길이 있을 때만.

- [ ] **Step 1: 실패하는 시험** — 예보가 연쇄로 앞당겨진 시각과 실제 터진 시각이 같다 / 막다른 골목에서는 풍선을 놓지 않는다 / 풍선 옆에 두면 갇히지 않고 피한다(시드 30개) / 갇힌 동료를 구하러 가고 갇힌 적을 터뜨리러 간다 / 같은 씨앗이면 끝까지 같은 판(두 번 돌려 JSON 이 같다) / 연습 상대 넷의 여섯 판이 모두 210초 안에 끝난다
- [ ] **Step 2~4:** 실패 확인 → 구현 → 통과
- [ ] **Step 5: 수백 판 돌려 다듬기** — `arena.mjs` 로 맵 셋 × (개인 4 · 8명, 팀 2:2 · 4:4) 각 50판. 볼 것: 끝나지 않는 판 0, 대부분 60~210초, 비김 5% 이하, 자기 방귀에 갇힌 비율(순한 > 보통 > 매운), 실력 셋의 승률 차례. 값이 설계와 달라지면 `tune.ts` 와 설계 §10 을 함께 고치고 까닭을 적는다.
- [ ] **Step 6:** 커밋

### Task 6: 도트 그림

**Files:** Create `render/crazyArt.ts` `render/crazyCast.ts` · Modify `vite.config.ts` · Test `tests/officeCrazyArt.test.ts` · git 밖 `crazy-arcade.local`

**Interfaces — Produces:** `crazyArt(view: 'a'|'b'): Record<CrazyArtKey, OfficePixels>`(시안의 그림 그대로) · `crazyCast: { mh: OfficePixels | null; me: OfficeArt | null }` · `withEyepatch(pixels): OfficePixels` · 전역 `__BFLOW_CRAZY_CAST__`

- [ ] **Step 1: 실패하는 시험** — 그림마다 크기와 빈 그림이 아님 / 두 각도에서 상자의 높이는 칸 높이 + 앞면(A 10 · 12 · 13, B 19 · 19 · 24) / 로컬 파일이 없으면 분홍 인형 / 읽은 그림의 크기가 틀리면 버린다 / `git check-ignore crazy-arcade.local` 이 참이고, 추적되는 파일 어디에도 그 파일의 데이터가 없다(파일이 있을 때만)
- [ ] **Step 2~5:** 실패 확인 → 구현 → 통과 → 커밋

### Task 7: 방귀 유체

**Files:** Create `render/gasShapes.ts` `render/gasGpu.ts` `render/gasCpu.ts` · Test `tests/officeCrazyGas.test.ts`

**Interfaces — Consumes:** `gasNow`. **Produces:** `gasJets(match): GasJet[]`(줄기 · 응가 · 조여 옴 · 창문마다 자리 · 방향 · 길이 · 나이 · 종류) · `interface CrazyGas { step(dt, match): void; draw(g: CanvasRenderingContext2D, x, y, cellH): void; reset(): void; dispose(): void; kind: 'gpu'|'cpu' }` · `createCrazyGas(): CrazyGas`(WebGL2 와 반정밀 그림판이 안 되면 CPU)

- [ ] **Step 1: 실패하는 시험** — `gasJets` 가 규칙의 위험한 칸을 하나도 빠뜨리지 않고 그 밖의 칸을 덮지 않는다(시드 20판을 돌려 매 30틱 비교) / CPU 유체: 줄기 0.2초 뒤 위험한 칸의 짙기 > 0.3, 끝나고 0.6초 뒤 < 0.12, 블록 칸은 늘 0
- [ ] **Step 2~4:** 실패 확인 → 구현 → 통과
- [ ] **Step 5:** 숨은 Electron 에서 GPU 판의 모습과 한 장 시간을 본다(목표 4ms 아래) → 커밋

### Task 8: 판 그리기

**Files:** Create `render/CrazyBoard.ts` · Test `tests/officeCrazyBoard.test.ts`(순수한 셈만)

**Interfaces — Consumes:** Task 6 · 7. **Produces:** `class CrazyBoard { constructor(canvas, people: CrazyLook[]); setView('a'|'b'); before(match); events(match, events); paint(match, alpha, now, { reduce, mine: number[] }); dispose() }` · `boardLayout(view): { w; h; left; top; cellH }` · `hiddenBehind(match, x, z): boolean`

- [ ] **Step 1:** 시험 — 두 각도의 크기(A 512×482, B 512×391) / 앞줄에 블록이 있는 칸만 비쳐 보이기 대상
- [ ] **Step 2~4:** 구현: 줄(z)마다 그림자 → 블록 → 아이템 → 풍선 → 사람, 그 위 방귀, 그 위 방울 · 이름 · 비침 · 떨어질 자리 · 조여 올 칸 · 창문 예고. 자리는 앞 틱과 지금 사이를 이어 그린다.
- [ ] **Step 5:** 숨은 Electron 에서 두 각도를 찍어 시안과 견준다 → 커밋

### Task 9: 판 화면 · 조작 · 조절판 · 소리

**Files:** Create `crazyKeys.ts` `crazyPrefs.ts` `crazyNet.ts` `crazySound.ts` `ui/CrazyPlay.tsx` `ui/CrazyTunePanel.tsx` `ui/CrazyResult.tsx` `ui/crazy.css` · Test `tests/officeCrazyKeys.test.ts`

**Interfaces — Produces:** `class CrazyKeys { constructor(pads: 1|2); down(code): boolean; up(code): void; clear(): void; input(pad: 0|1): CrazyInput }` · `class CrazyNet { note(tick, seat, input): void; report(): { second: number; minute: number; minutesPerDay: number } }` · `<CrazyPlay setup looks onLeave onDone />`

- [ ] **Step 1: 실패하는 시험** — 혼자면 WASD 와 방향키가 모두 나, 둘이면 갈린다(왼쪽 Space · E · Q, 오른쪽 Slash · Period · Comma) / 마지막에 누른 방향이 이기고 떼면 앞의 방향으로 돌아온다, `alt` 는 그 앞의 방향 / **`clear()` 뒤에는 아무것도 눌리지 않은 것**(Review Focus 1) / 인터넷 숫자: 1초에 9번 바꾸면 second 9, 여덟 명 하루 몫은 `60000 / (분당 수 × 8 × 8)`분 / 저장된 값이 깨져 있으면 처음 값
- [ ] **Step 2~4:** 구현: 고정 간격은 `advanceFixedStep`(`playground/arcade/games/loop.ts`), 창이 가려지거나 포커스를 잃으면 멈춤 창. 조절판을 마우스로 만지면 포커스를 판으로 돌린다(Review Focus 2). 사람이 모두 지면 '빨리 감기'(4배).
- [ ] **Step 5:** 커밋

### Task 10: 로비 · 방 · 결과 잇기

**Files:** Create `crazyRoom.ts` `ui/CrazyRoom.tsx` `ui/CrazyGame.tsx` · Modify `ClubLobby.tsx` `ClubHost.tsx` `OfficeView.tsx` `OfficeStage.ts` `featureFlag.ts` · Test `tests/officeCrazyRoom.test.ts`

**Interfaces — Produces:** `canPlayCrazyArcade(previewMode?): boolean` · `ClubLobby` 의 없어도 되는 prop `crazy?: (order: { title: string; max: number; quick: boolean }) => void` · `OfficeStage.clubRest(on: boolean): void` · `crazyRoom(order, me): CrazyRoom` 과 `changeCrazyRoom(room, action): CrazyRoom`(자리 · 팀 · 비상용 · 맵 · 실력 · 준비 · 채팅 · 이긴 횟수)

- [ ] **Step 1: 실패하는 시험** — 처음 구성은 나와 연습 상대 셋(정원이 작으면 그만큼) / 옆 사람은 한 명까지, 빈자리가 없으면 연습 상대 하나를 대신한다 / 사람이 모두 준비해야 시작할 수 있고, 자리 · 팀 · 맵을 바꾸면 준비가 풀린다 / 팀전에서 한쪽이 비면 시작할 수 없고 까닭을 말한다 / 미리보기가 아니면 `canPlayCrazyArcade()` 가 거짓이고 로비에 칸이 없다, `crazy` 를 주면 칸이 있다 / 새 폴더의 글에 금지 낱말 · 서버 부름이 없다
- [ ] **Step 2~4:** 실패 확인 → 구현 → 통과(`npm run test:office` 전부) → **Step 5:** 커밋

### Task 11: 앱 엔진에서 해 보고 다듬기

- [ ] 숨은 Electron(`?preview=1`)에서 로비 → 방 만들기 → 준비 → 판 → 결과 → 한 판 더를 실제 키로 한다: 혼자 · 둘이, 개인전 · 팀전, 각도 A · B, 멈춤 · 이어 하기, 조절판, 밝은 화면, 창 크기 셋(1600×1000 · 1280×720 · 1000×680).
- [ ] 한 장 시간과 틱 시간을 재고(16ms 안), 콘솔 오류가 없는지 본다.
- [ ] `canPlayCrazyArcade` 가 거짓인 실행에서 로비가 예전과 같은지 본다.
- [ ] 새 검토 한 번(전체 변경) → 진짜 문제만 고친다 → `npm run typecheck` · `npm run test:office` → 커밋.
- [ ] AGENTS.md '사무실 경계' 끝에 이 게임의 경계 한 줄을 더한다.

---

## 만들면서 정한 것

계획과 설계가 말하지 않아 만드는 사람이 정한 것이다. 줄마다 무엇을 — 왜 — 틀렸을 때 고칠 곳 차례로 적었다. 2026-12-22 첫 판의 기록이라, 그 뒤 바뀐 숫자와 화면은 [설계 문서](../specs/2026-12-22-crazy-arcade-design.md)가 맞다. 2026-12-23 에 더한 맵 · 아이템 · 승패 · 재우기 · 꾸미기 · 새 화면에서 정한 것은 설계 문서에 **[제안]** 으로 적었다.

**규칙**

- 규칙 시험을 한 파일(officeCrazyRules) 대신 셋(Rules · Trap · Poop)으로 나눈다 — 한 파일이 너무 길어져 읽기 어렵다 — 틀려도 파일 이름뿐

**응가와 창문 방구**

- 응가가 떨어진 칸에 있던 아이템은 깔려 사라진다 — 블록을 밀 때(설계 §5.4 '깔려 사라진다')와 같게 — 틀려도 한 줄 고침(rules/poop.ts landPoops)
- 응가의 셈은 rules/poop.ts, 창문 자리는 rules/maps.ts 로 나눴다(계획의 파일 표에 없음) — step.ts 가 너무 길어져서 — 틀려도 파일 이름뿐
- 진 직후 1초는 창문 방구 키가 듣지 않는다 — 터지는 순간 연타하던 키가 바로 나가지 않게 — 틀려도 한 줄 고침(rules/step.ts lose)

**연습 상대**

- 새 규칙 '시작하고 20초 동안은 응가를 못 던진다'(poopFrom, 조절판에서 0초로 끌 수 있음) — 여덟이 하면 첫 5초의 응가에 피할 길 없이 갇히는 일이 갇힌 일의 1/5 이었다(설계 §10 에 숫자) — 틀리면 조절판에서 0초, 또는 tune.ts 한 줄
- 연습 상대는 풍선 · 응가를 늦게 알아채고(실력마다 다름), 터질 때와 길이를 조금 잘못 본다 — 완벽하게 읽으면 150초의 조여 오기까지 아무도 안 잡혔다 — 틀리면 bots/brain.ts 의 CRAZY_SKILLS 숫자
- 피하기 시험은 보통 맛에 30번 가운데 27번을 요구한다(매운맛은 30번 모두) — 보통 맛은 3% 로 길이를 잘못 보게 만들었으므로 — 틀려도 시험 한 줄

**맵 그림**

- 테라스 맵의 막힌 블록은 칸을 꽉 채운 네모 화분(planter)으로 그린다 — 사무실 화분 그림은 가늘어 지나갈 수 있어 보인다 — 틀려도 그림 한 장
- 맵마다 바닥을 다르게(사무실 나무 널 · 창고 타일 · 테라스 데크), 창문은 규칙대로 다섯(시안은 셋) — 진 사람이 창문 다섯에서 방구를 뀌므로 — 틀려도 색표 한 줄

**방귀 유체**

- 유체에는 줄기 모양(gasJets) 대신 칸마다의 흐름표(readGasField)를 준다 — 규칙의 위험한 칸(gasNow)과 칸 단위로 꼭 맞고, 그래픽카드와 CPU 가 같은 표를 읽는다 — 틀려도 render/ 안의 일
- 위험이 끝난 방귀는 바로 옅은 단으로 떨어뜨리고(짙기 상한 0.32), 위험한 칸은 짙기 바닥값으로 늘 꽉 차 보이게 한다 — '보이는 것과 판정이 어긋나지 않게'(설계 §9) — 틀리면 gasGpu.ts · gasCpu.ts 의 숫자 둘

**판 그리기**

- CrazyBoard 의 이름을 setView → setAngle, before/events → beforeStep/afterStep 으로 — 연습 상대의 CrazyView('알고 있는 것')와 헷갈리지 않게 — 틀려도 안쪽 이름뿐
- 이름표 · 떠오르는 말은 도트 그림판이 아니라 키운 그림판에 글자로 쓴다 — 도트로 줄이면 한글 이름을 읽을 수 없다 — 틀려도 show() 한 곳
- 응가 가스에 덮인 풍선 · 아이템 · 사람도 비쳐 보인다(설계는 '묻히지 않게 한다'까지만 적음) — 응가 가스 속의 풍선은 터지지 않고 남아 있으므로 — 틀려도 paintVeiled 한 줄

**판 화면과 조작**

- 하루에 할 수 있는 시간은 60000 ÷ (한 사람의 분당 수 × 8)분으로 센다(계획은 ×8×8) — 하루 몫은 PC 마다 자기가 보낸 것만 세므로(src/shared/officeLive.ts) — 틀리면 표시되는 숫자 하나
- 그 숫자는 10초 넘게 해 본 뒤부터 보여 준다 — 처음 몇 초의 빠르기로 하루를 말하면 크게 어긋나므로 — 틀려도 crazyNet.ts 의 상수 하나
- 함께 누른 앞 방향(alt)은 지금 방향과 직각인 것만 센다 — 모퉁이를 돌 때만 쓰는 값이고, 왼쪽 · 오른쪽을 함께 누르면 떨리지 않아야 하므로 — 틀리면 crazyKeys.ts 한 줄
- 파일을 셋 더 나눴다(crazyHud.ts 보일 것 고르기 · crazyRunner.ts 판 돌리기 · ui/CrazyPixels.tsx 도트 그림 놓기), 시험도 officeCrazyHud 하나 더 — 화면 파일이 규칙 · 시간 · 소리를 함께 들지 않게 — 틀려도 폴더 안의 일
- 조절판의 아이템 받기는 하나씩 받는 단추 여섯을 더했다(설계는 '모두 받기'만) — 탈것처럼 드물게 나오는 것을 바로 타 볼 수 있어야 규칙을 견줄 수 있으므로 — 틀려도 단추 여섯
- 판을 시작할 때 1.5초 · 이어 할 때 0.7초 '준비!' 로 서 있는다 — 멈춤을 풀자마자 터지지 않게 — 틀리면 crazyRunner.ts 의 숫자 둘
- 끝난 뒤 약 1.8초 뒤에 결과를 띄우고, 포커스는 단추가 아니라 창에 둔다(Enter · Esc 는 방으로) — 끝까지 연타하던 Space 가 결과를 닫지 않게 — 틀려도 화면의 일
- 각도는 V, 빨리 감기는 F 로도 바꾼다(설계에 없던 키) — 하면서 두 각도를 견주라고 — 틀리면 키 두 줄
- 조절판을 펴 둔 것도 이 PC 에 남긴다 — 고쳐 가며 여러 판 할 때 판마다 다시 펴지 않게 — 틀려도 없어도 되는 칸 하나

**로비와 방**

- 방의 일에 open(닫힌 자리 열기)과 start(판에 들어갈 때 준비 풀기)를 더함 — 정원보다 많은 자리를 방 안에서 늘릴 길이 없고, 판에서 도중에 돌아오면 저절로 다시 시작했다 — 틀리면 두 가지를 빼면 된다
- 옆 사람의 생김새는 기본 캐릭터 여덟 가지 중 비어 있는 뒤쪽부터, 새로 온 사람은 적은 편으로 — 설계가 말하지 않음 — 틀리면 crazyRoom.ts 한 곳
- 준비를 풍선 놓는 키(Space, 옆 사람은 /)로도 누른다. Enter 는 채팅 칸, Esc 는 나가기 확인 — 한 키보드 둘이 저마다 준비할 수 있어야 하고 마우스는 하나다 — 틀리면 crazy/ui/CrazyRoom.tsx 의 press
- 시작할 수 없을 때(혼자 · 한쪽 팀이 빔 · 한 팀이 다섯) 준비가 먹지 않고 까닭을 말한다 — 준비한 채 아무 일도 안 일어나는 것보다 낫다 — 틀리면 crazyBlocked
- 로비의 칸은 한 줄을 다 차지하고 clubRules 의 games 에 넣지 않는다 — 그 목록은 실시간 소식 · 기록 · 작은 그림이 함께 센다 — 서버를 붙일 때 옮긴다
- 맵 고르기의 그림은 큰 그림을 줄이지 않고 칸마다 6점으로 따로 그린다 — 줄이면 상자가 줄무늬로 뭉개졌다 — 틀리면 crazyMapArt
- ClubHost 에 없어도 되는 prop drawn(내 네 방향 그림)을 더하고, 그린 캐릭터가 없으면 개발 실행에만 있는 crazyCast.me 를 쓴다 — 미리보기의 가짜 계정에는 그림이 없다 — 틀리면 기본 캐릭터가 보인다
- 떠 있는 동안 사무실 무대를 그리지 않는다(OfficeStage.clubRest) — 다 덮인 화면을 그리느라 판이 느려지지 않게 — 틀리면 그 한 줄을 뺀다

**앱에서 다듬기**

- 끝난 판의 이긴 편은 사람 목록에 '승리'로 보이고, 마지막에 한꺼번에 터졌으면 결과 글이 '한꺼번에 터졌어요. 적을 더 많이 가둔 사람(팀)'이라고 말한다. 방의 알림은 '누구 승리'로만 — 이긴 사람이 '탈락' · '끝까지 버틴 사람'으로 보였다(연습 상대끼리 432판 중 21판) — 틀리면 crazyHud.ts 한 곳
- 게임 안의 막대는 앱 공용 모양 대신 채워지는 원래 막대 — 앱 공용 모양이 이 화면에서는 네모 상자처럼 보였다 — 틀리면 crazy.css 두 줄
- 맨 윗줄에서는 떠오르는 말이 떠 있는 0.9초 동안 그 사람의 이름을 빼고, 새 말이 앞말을 밀어낸다 — 판의 위 끝에 걸려 글자가 겹쳤다 — 틀리면 crazyFx.ts

**마지막 검토**

- 작은 것 다섯(첫 예고 · 겹친 줄기 · 예보 · 겨눔 · Math.log)도 이번 고침에 넣음 — 한두 줄이고, 연습 상대 수치를 어차피 한 번 다시 재야 했다 — 틀리면 그 줄들만 되돌린다
- 끝난 판에서는 조여 오기만 멈추고 판은 계속 돈다 — 이긴 사람이 뛰고 남은 방귀가 걷히는 모습이 이어지게 — 틀리면 rules/gas.ts 한 줄
- 설계 §10 의 '비김 0'은 잘못 센 것이었다(세는 글이 비김을 못 알아봄) — 고친 뒤 다시 세어 288판에 2, 섞은 개인전 240판에 5 로 적음 — 드물다는 목표(설계 §12)는 그대로 맞다
- 이 PC 에서 배포 묶음을 만들면 명훈카와 그림은 들어간다 — 설계 §3 이 정한 대로(앱을 묶을 때 넣는다). GitHub 에는 없고 내 캐릭터는 넣지 않는다 — 틀리면 vite.config.ts 한 줄
- main 이 v1.177.0 까지 나가 세 파일(OfficeView · ClubHost · ClubLobby)이 부딪힌다 — 이번에는 합치지 않는다(시험판은 미리보기만) — 나중에 합칠 때 손으로 맞춘다
- 빠른 탈것(해적)에서 보통 명훈카와를 주우면 느려진다 — 설계 §5.7 '갈아탄다' 그대로 — 틀리면 rules/step.ts take 한 줄
- 두 사람이 같은 순간 같은 아이템에 닿으면 앞자리가 가진다 — 1/60초까지 같은 일은 드물다 — 틀려도 한 줄
- 판 중에 '방으로'를 마우스로 누르면 묻지 않고 나간다 — 시험판이고 마우스로 고른 일이다 — 틀리면 CrazyPlay 에 묻는 창 하나
- 벽을 보고 던진 응가가 바로 옆 칸에 떨어질 수 있다 — 설계 §5.6 '막히면 가까운 빈 칸' — 떨어질 자리는 던지기 전부터 보인다
- 응가가 떨어진 칸에서 방향제로 풀려나 서 있으면 굳은 응가 안에 숨을 수 있다(일부러 만든 상황에서 조여 온 뒤 60초 버팀) — 설계 §5.6 '서 있던 사람은 걸어 나갈 수 있다'에서 나온 일 — 재미로 둘지 한솔이 정한다
- 응가 가스가 남은 4초 동안은 그 속의 우리 팀을 구할 수 없다(구하러 가면 같이 갇힌다) — 설계 '닿으면 바로 갇힘' 그대로 — 조절판의 '응가 가스가 남는 시간'으로 견준다
- 판 중에 Ctrl+Space 로 앱 검색을 열어도 판은 멈추지 않는다 — 창을 떠난 것이 아니고, 그동안 키는 판에 가지 않는다 — 틀리면 CrazyPlay 한 줄
- 멈춤 창이 떠 있어도 Tab 으로 뒤의 단추 · 조절판에 갈 수 있다 — 멈추고 조절판을 만지는 것이 이 시험판의 쓰임이다 — 틀리면 포커스를 가두면 된다
- 소리의 느낌과 재미, 한 키보드에서 여러 키가 한꺼번에 먹는지는 확인하지 못했다 — 사람이 해 봐야 안다 — 한솔에게 알린다
- 서버 · 다국어 · 전적 기록은 만들지 않았다 — 요청하지 않았거나 나중으로 미룬 일 — 필요해지면 따로

**알고도 미룬 것**

- 연습 상대는 블록을 밀 줄 모른다 — 굳은 응가에 네 방향이 막히면 누가 부숴 줄 때까지 기다린다(528판에 두 번)
- ~~'준비!' 동안 톡 친 풍선 키가 시작하자마자 풍선 하나가 된다~~ (2026-12-23 고침)
- 방에서 Tab 을 누르고 있어도 한 칸만 옮겨진다
- 게임에서 로비로 돌아오면 고른 게임과 방 제목이 처음으로 돌아간다
- 방을 나갈 때 연습 상대의 대꾸 타이머를 끄지 않는다(보이는 해는 없음)
