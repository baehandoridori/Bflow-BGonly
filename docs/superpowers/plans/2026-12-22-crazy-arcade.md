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
