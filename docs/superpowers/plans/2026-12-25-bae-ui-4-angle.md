# BAE경 화면 손보기 4: 다른 각도로 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 다른 각도 창에서 그림을 잡고 끌어 카메라를 움직이고, 같은 방의 다른 그림을 바로 골라 넣어 새로 그릴 곳이 줄어드는 것을 보면서 정한다.

**Architecture:** 입체 판의 계산(`engine.ts` · `gl.ts`)은 건드리지 않는다. 끌기 · 휠 · 키보드 · 날아가기를 '지금 카메라 → 다음 카메라'인 순수 함수(`angle/drag.ts`)로 만들고, `controller` 는 그것을 늘 하나뿐인 길 `set(cam)` 으로 넣는다. 그래서 손잡이 · 도면 · 키보드가 언제나 같은 카메라를 본다. 창(`AngleWindow.tsx`)은 부품 넷으로 나눠 다시 놓는다.

**Tech Stack:** 묶음 1과 같다. 입체 판은 지금 것(WebGL2).

**Spec:** `docs/superpowers/specs/2026-12-25-bae-gyeong-ui-design.md` (5.6)

## Global Constraints

묶음 1의 것 그대로. 이 묶음에 더하는 것:

- 그림 모델과 PD 에 가는 글 · 그림의 모양은 바꾸지 않는다. `baeGyeongAngleEngine` · `baeGyeongAngleRender` · `baeGyeongAngleRequests` 의 기대 값은 고치지 않는다.
- 손잡이의 한도: 돌기 ±110°(지금 ±80°)만 넓히고, 거리 25~250% · 고개 −60~40° · 높이 0.15m 부터 방에 맞춘 데까지는 지금 그대로다.
- 카메라는 방 밖으로 나가지 않는다(`ANG.fixCam`).
- 지금 창에 있는 손잡이와 단추는 하나도 없애지 않는다. 자주 안 쓰는 것은 '자세히'로 접는다.
- 같은 방 그림은 여덟 장까지(`ANGLE_EX_MAX`).

## Review Focus

1. **창을 내리려고 굴린 휠**: 그림을 한 번 누르기 전에는 카메라가 움직이지 않는다 (Task 1 · 2).
2. **파일에서 불러온 그림이 기준**: 기록 번호가 없어도 같은 창이 그대로 되고, '원래 그림'과 견주기도 된다 (Task 5).
3. **실외 그림**: 벽을 고르는 방 그림이 나오지 않고 도면에서 자리를 잡는다. 같은 방 그림은 지금처럼 넣을 수 있다 (Task 4).
4. **날아가는 중에 다시 잡음 · 창을 닫음**: 날아가던 것이 멈추고 잡은 자리에서 이어진다 (Task 2).
5. **너비 390px 와 그래픽 문맥을 잃었을 때**: 손잡이가 모두 닿고, 문맥을 잃으면 지금처럼 다시 연다 (Task 3 · 6).

---

## 파일 지도

| 파일 | 맡는 일 |
|---|---|
| `angle/drag.ts` (새로) | 끌기 · 휠 · 키 · 날아가기 · 벽 자리의 계산 |
| `angle/controller.ts` | 잡기 · 날아가기 · 껐다 켜기. 카메라를 바꾸는 길은 `set` 하나 |
| `windows/angle/` `AngleStage.tsx` · `AngleHands.tsx` · `AngleRoom.tsx` · `AngleMore.tsx` (새로), `windows/AngleWindow.tsx` | 큰 그림과 도면 · 손잡이 · 같은 방 그림 · 자세히. 창 파일은 이 넷을 놓기만 한다 |

---

### Task 1: 끌기의 계산

**Files:** Create `angle/drag.ts` · Test `tests/baeGyeongAngleDrag.test.ts`(장면 셋 — 거실 · 교실 · 실외 주차장 — 은 `baeGyeongAngleEngine.test.ts` 처럼 `engineProbe.mjs` 의 `decodeDisp` · `PLACES` 로 짓는다. 반복 밖의 시험은 거실의 `S · cam · g` 이고 `dist · orbit` 은 `ANG.info` 의 값이다)

**Interfaces — Consumes:** `ANG.setOrbit · setDist · setHeight · setPitch · fixCam · info · vpCam · camView · presets`. **Produces:**

```ts
export type AngleDragMode = 'orbit' | 'look' | 'move' | 'vp';
export const ANGLE_DRAG = { DEG_PER_W: 120, M_PER_H: 3.4, ORBIT: 110, DIST: [0.25, 2.5], PITCH: [-60, 40], FLOOR: 0.15, WHEEL: 0.0011, FLY_MS: 700, PICK_PX: 9 } as const;
export interface AngleGrab { cam: AngleCam; info: AngleInfo; want: number }            // 잡은 순간. want = 사람이 정한 거리(원래 카메라 = 1)
export function turnCam(S: AngleSet, cam: AngleCam, deg: number, want: number): AngleCam;   // want 거리로 돈다. 벽에 막히는 동안에만 가까워진다
export function dragCam(S: AngleSet, g: AngleGrab, mode: AngleDragMode, dx: number, dy: number): AngleCam;   // dx · dy 는 그림 너비 · 높이의 몫
export function wheelCam(S: AngleSet, cam: AngleCam, deltaY: number): AngleCam;
export function keyCam(S: AngleSet, cam: AngleCam, mode: AngleDragMode, key: string, shift: boolean): AngleCam | null;
export function pinchCam(S: AngleSet, g: AngleGrab, ratio: number): AngleCam;          // 두 손가락
export function pickCam(S: AngleSet, cam: AngleCam, at: [number, number], view: { w: number; h: number }): AngleCam | null;   // 두 번 누른 물건을 본다
export function flyAt(S: AngleSet, a: AngleCam, b: AngleCam, t: number): AngleCam;     // 0~1
export type AngleWall = 'front' | 'right' | 'back' | 'left';
export function wallPose(S: AngleSet, wall: AngleWall): AnglePose;
```

- [ ] **Step 1: 실패하는 시험**

```ts
for (const [id, S] of scenes()) {
  const cam = ANG.presets(S).orig, g = { cam, info: ANG.info(S, cam), want: 1 }, i = (c) => ANG.info(S, c);
  test(`${id}: 너비만큼 끌면 120도, 높이만큼 끌면 3.4m, 돌기는 110도까지`, () => {
    assert.ok(Math.abs(i(dragCam(S, g, 'orbit', 0.25, 0)).orbit - (g.info.orbit - 30)) < 0.6);
    assert.ok(Math.abs(i(dragCam(S, g, 'orbit', 0, 0.1)).floorH - (g.info.floorH + 0.34)) < 0.05);
    assert.ok(Math.abs(i(dragCam(S, g, 'orbit', -3, 0)).orbit) <= 110.01);
  });
  test(`${id}: 어떻게 끌어도 방 안이다`, () => { for (const m of ['orbit', 'look', 'move']) for (const [x, y] of [[2, 2], [-2, 1], [0.7, -3]]) { const c = dragCam(S, g, m, x, y); assert.ok(near6(ANG.fixCam(S, c), c), m); } });   // 소수 여섯째 자리까지
  test(`${id}: 고개 돌리기는 자리를, 옆으로 옮기기는 보는 방향을 지킨다`, () => {
    assert.deepEqual(dragCam(S, g, 'look', 0.2, 0.1).pos, cam.pos); assert.ok(Math.abs(i(dragCam(S, g, 'look', -0.9, 0)).yaw - (g.info.yaw + 0.9 * S.hfov)) < 0.01);
    for (const [x, y] of [[0.2, 0.1], [-0.4, 0.3], [2, 0]]) assert.ok(Math.abs(i(dragCam(S, g, 'move', x, y)).yaw - g.info.yaw) < 0.01, `${x} ${y}`);
  });
  test(`${id}: 돌았다 돌아와도 거리가 그대로`, () => { const away = turnCam(S, cam, 60, 1); assert.ok(Math.abs(i(turnCam(S, away, 0, 1)).dist - 1) < 1e-6); });
}
test('휠과 두 손가락은 거리, 25~250% 를 넘지 않는다', () => { assert.ok(dist(wheelCam(S, cam, 100)) > dist(cam)); assert.ok(dist(wheelCam(S, cam, 99999)) <= 2.5 + 1e-6); assert.ok(dist(wheelCam(S, cam, -99999)) >= 0.25 - 1e-6); assert.ok(dist(pinchCam(S, g, 2)) < dist(cam)); });
test('키: 화살표 2도 · 0.1m, Shift 는 고개, + 와 − 는 거리', () => {
  assert.ok(Math.abs(orbit(keyCam(S, cam, 'orbit', 'ArrowRight', false)) - orbit(cam) - 2) < 0.1); assert.deepEqual(keyCam(S, cam, 'orbit', 'ArrowRight', true).pos, cam.pos); assert.ok(dist(keyCam(S, cam, 'orbit', '+', false)) < dist(cam)); assert.equal(keyCam(S, cam, 'orbit', 'a', false), null);
});
test('투시만: 소실점이 손을 따라간다', () => { assert.deepEqual(dragCam(S, { ...g, cam: ANG.vpCam(S, [0, 0]) }, 'vp', 0.1, 0.1).shift, [0.2, -0.2]); });
test('날아가기의 처음과 끝', () => { assert.deepEqual(flyAt(S, A, B, 0).pos, A.pos); assert.deepEqual(flyAt(S, A, B, 1), ANG.fixCam(S, B)); });
test('벽을 고르면 그 벽을 본다', () => { assert.deepEqual(['front', 'right', 'back', 'left'].map((w) => wallPose(S, w).yaw), [0, 90, 180, -90]); });
```

- [ ] **Step 2:** `node --test tests/baeGyeongAngleDrag.test.ts` → FAIL.
- [ ] **Step 3: 구현.** 식은 시안 `s-camera.js` 의 것이다: 돌기 `orbit − dx × 120`, 높이 `floorH + dy × 3.4`, 고개 `(−dx × hfov, dy × vfov)`, 옆으로 `−V.r × dx × 2d·tx`, 위아래로 `dy × 2d·ty`(`d` = 보는 점까지의 거리), 투시 `shift + (dx × 2, −dy × 2)`, 휠 `dist × exp(deltaY × 0.0011)`. 날아가기는 자리와 바라보는 점을 세제곱 가속 · 감속으로 섞는다. 두 번 누르기는 9px 안에서 가장 가까운 점을 바라본다. 벽 자리: 오른쪽 `[xmin + .241w, 0, −.471z]`, 왼쪽 `[xmax − .241w, 0, −.471z]`, 뒤 `[가운데, 0, −.76z]`, 정면 `[가운데, 0, −.1z]` (`w = xmax − xmin`, `z = Zback`). 모두 마지막에 `fixCam` 을 거친다(투시만은 빼고).

  시안에 없던 셋 (세 장면에 돌려 보고 정한 것):
  - `setOrbit` 은 벽에 막히면 가까워지고, 돌아와도 다시 멀어지지 않는다(거실에서 60° 갔다 오면 거리 100% → 43%). 그래서 `turnCam` 은 늘 `want` 거리에서 시작한다. 각도는 부르기 전에 ±110° 로 자른다(엔진에는 한도가 없다).
  - 고개를 많이 돌리면 `fixCam` 이 보는 점을 눌러 방향이 틀어진다. 보는 점을 같은 방향으로, 눌리지 않는 데까지만 멀리 둔다.
  - 옆으로 옮길 때 카메라와 보는 점이 갈 수 있는 데가 달라 방향이 틀어진다(실외에서 18°). 축마다 둘 가운데 덜 간 만큼만 함께 옮긴다.
- [ ] **Step 4:** PASS. 커밋 `BAE경: 다른 각도 창에서 그림을 끌어 카메라를 움직이는 계산`.

### Task 2: 창의 엔진에 잇기

**Files:** Modify `angle/controller.ts` · Test `tests/baeGyeongAngleDrag.test.ts` 에 더함

**Interfaces — Produces:** `controller` 에 `mode: AngleDragMode` · `setDragMode(m)` · `grab(id: number, x: number, y: number, o?: { shift?: boolean })` · `pull(id, x, y)` · `letGo(id)` · `wheel(deltaY): boolean` · `key(e): boolean` · `look(x, y)` · `fly(p: AnglePreset)` · `want: number` · `exToggle(i: number)` · `exWall(i: number, w: AngleWall)`. `AngleUi` 에 `mode: AngleDragMode; armed: boolean; gap: number | null`, `AngleChip.off: boolean`.

- [ ] **Step 1: 실패하는 시험.** `AngleController` 는 WebGL 그림판을 처음 그릴 때만 만들므로 node 에서 돈다. `requestAnimationFrame` · `cancelAnimationFrame` 을 손으로 넘기는 시계(`tick(ms)`)로 두고, `t · key · S · P · cam` 을 거실 장면으로 채운다. 작은 그림 둘(`a` · `b`)은 `ex` 에 `status: 'ready'` 로 넣는다.

```ts
test('누르기 전의 휠은 카메라를 움직이지 않는다', () => { const before = c.cam; assert.equal(c.wheel(100), false); assert.equal(c.cam, before); c.grab(1, 0.5, 0.5, {}); c.letGo(1); assert.equal(c.wheel(100), true); assert.notEqual(c.cam, before); });
test('손잡이 · 끌기 · 키가 같은 숫자를 본다', () => { c.orbit(20); c.grab(1, 0.5, 0.5, {}); c.pull(1, 0.5 - 10 / 120, 0.5); c.letGo(1); assert.equal(c.getUi().orbit, 30); c.key({ key: 'ArrowRight', shiftKey: false }); assert.equal(c.getUi().orbit, 32); });
test('돌았다 돌아와도 정한 거리로 돌아온다', () => { c.orbit(60); c.orbit(0); assert.equal(c.getUi().dist, 100); c.dist(70); c.orbit(60); c.orbit(0); assert.equal(c.getUi().dist, 70); });
test('날아가는 중에 잡으면 거기서 멈춘다', () => { c.fly('left20'); tick(200); const mid = c.cam; c.grab(1, 0.5, 0.5, {}); tick(700); assert.deepEqual(c.cam, mid); });
test('날아가는 중에 창을 닫으면 멈춘다', () => { c.fly('left20'); tick(200); const mid = c.cam; c.close(); tick(700); assert.deepEqual(c.cam, mid); });
test('그리는 동안에는 아무것도 카메라를 움직이지 않는다', () => { c.grab(1, 0.5, 0.5); c.letGo(1); c.drawing = true; const at = c.cam; c.grab(2, 0.5, 0.5); c.pull(2, 0.2, 0.2); assert.equal(c.wheel(100), false); assert.equal(c.key({ key: 'ArrowRight', shiftKey: false }), false); c.fly('left20'); tick(700); assert.equal(c.cam, at); });
test('끈 그림은 새로 그릴 곳과 보내는 그림에서 빠진다', () => { const sent = () => c.exReady().map((e) => e.key); c.exToggle(0); assert.equal(c.getUi().chips[0].off, true); assert.deepEqual(sent(), ['b']); c.exToggle(0); assert.deepEqual(sent(), ['a', 'b']); });
```

- [ ] **Step 2:** FAIL 을 보고 **Step 3: 구현.** 모든 길이 `set(cam)` 으로 모인다. 돌기 손잡이도 `turnCam` 을 쓴다. 돌기와 높이가 아닌 길(거리 손잡이 · 휠 · 빠른 각도 · 도면 · 옆으로 옮기기)로 카메라가 바뀌면 그때의 거리가 새 `want` 다. 끈 그림은 창을 닫았다 열어도 꺼져 있다(`KeptExtra.off`). 그림 위의 누름은 붓 층(`els.paint`)이 받으므로, 고른 붓이 없을 때만 그 층이 `grab · pull · letGo` 로 넘긴다. 끄는 동안의 무거운 셈('새로 그릴 곳')은 지금처럼 멈춘 뒤 220ms 에 한 번이다. 움직임 '최소'면 날아가지 않고 바로 간다. `armed` 는 그림을 한 번 누르면 켜지고 창 밖을 누르면 꺼진다. 도면에서 카메라 · 바라보는 곳 · 더한 그림을 끄는 것은 지금 코드 그대로다.
- [ ] **Step 4:** `npm run test:bae` → PASS (각도 시험 셋의 기대 값은 그대로). 커밋 `BAE경: 끌기 · 손잡이 · 키보드가 같은 카메라를 움직이게 잇기`.

### Task 3: 창 다시 놓기

**Files:** Create `windows/angle/AngleStage.tsx`, `windows/angle/AngleHands.tsx`, `windows/angle/AngleMore.tsx` · Modify `windows/AngleWindow.tsx`, 그 css, `state/benchPrefs.ts`(`angleDrag: AngleDragMode`, 처음 `'orbit'`)

**Interfaces — Produces:** `AngleStage({ c, u, plan })`, `AngleHands({ c, u })`, `AngleMore({ c, u })`

- [ ] **Step 1: 자리.** 큰 그림 위 왼쪽에 끌기 넷(돌아가며 보기 · 고개 돌리기 · 옆으로 옮기기 · 투시만)과 한 줄 안내, 오른쪽 아래 구석에 도면(누르면 큰 자리와 바뀐다). 그 아래 손잡이 넷을 한 줄에 둘씩(돌기 ±110° · 거리 / 카메라 높이 · 고개). 그 아래 빠른 각도 다섯: 정면(`orig`) · 왼쪽 20°(`left20`) · 오른쪽 20°(`right20`) · 높이서(`high`) · 낮게(`low`). '자세히'(접힘): 화각 · 실내/실외 · 더한 그림 크기와 눈높이 · 왼쪽/오른쪽 45° · 원래 그림 기준으로. '투시만'에서는 돌기 · 거리 · 높이 · 고개가 흐려지고 빨간 점이 나온다.

```text
안내 한 줄
돌아가며 보기: 끌면 방을 돌아가며 봐요. 위아래는 카메라 높이예요.
고개 돌리기: 선 자리에서 고개만 돌려요.
옆으로 옮기기: 보는 방향은 그대로, 카메라만 옮겨요.
투시만: 빨간 점(소실점)을 끌어요.
```

- [ ] **Step 2: 눌러 보기.** 그림에 `tabindex="0"`, 이름 '카메라: 끌거나 방향키로 움직여요'. 숨은 창에서 끌기 넷 · Shift · 휠(누르기 전과 후) · 두 번 누르기 · 방향키 · + − · 도면 바꾸기 · 도면에서 끌기를 하나씩 하고 손잡이 숫자가 함께 바뀌는 것을 본다. 손잡이 하나의 너비가 창 너비의 33% 이상이다. 너비 390 에서는 손잡이가 한 줄에 하나.
- [ ] **Step 3: 빠진 것이 없나.** 앞 버전 창의 단추 · 손잡이 이름을 모두 적은 목록(`git show origin/main:src/features/bae-gyeong/windows/AngleWindow.tsx` 의 `aria-label` 과 글자)과 새 창을 한 줄씩 견준다 → 갈 곳 없는 것 0.
- [ ] **Step 4:** 커밋 `BAE경: 다른 각도 창을 큰 그림 중심으로 다시 놓기`.

### Task 4: 같은 방의 다른 그림

**Files:** Create `windows/angle/AngleRoom.tsx`, `angle/gapWord.ts` · Modify `windows/AngleWindow.tsx`, `state/useBaeAngle.ts`(`baeAngleResults()` 대신 고르는 창) · Test `tests/baeGyeongAngleRoom.test.ts`

**Interfaces — Consumes:** `openPick`(묶음 3). **Produces:** `gapWord(pct: number | null): { tone: 'ok' | 'mid' | 'far'; text: string } | null` · `AngleRoom({ c, u })`

- [ ] **Step 1: 실패하는 시험**

```ts
test('새로 그려야 하는 곳의 말', () => {
  assert.deepEqual([13, 14, 31, 32].map((v) => gapWord(v).tone), ['ok', 'mid', 'mid', 'far']); assert.equal(gapWord(null), null);
  assert.equal(gapWord(5).text, '원래 그림과 거의 똑같이 나와요.'); assert.equal(gapWord(20).text, '회색 자리만 새로 그려요.'); assert.equal(gapWord(60).text, '많이 지어내야 해요. 같은 방 그림을 넣거나 덜 돌려 보세요.');
});
```

- [ ] **Step 2:** FAIL 을 보고 **Step 3: 구현.** '새로 그려야 하는 곳 N%'(`unseen.all`)가 늘 보인다. 그림을 더하면 앞 숫자에서 새 숫자로 바뀐다. 단추 둘(`PickButtons`)이 늘 보이고 `openPick({ title: '같은 방의 어느 그림을 더할까요', go: '같은 방으로 넣기', max: 8 − 넣은 수, here })`. 더한 그림마다: 작은 그림 · 이름 · 켜고 끄기 · 빼기 · 벽 고르기(실내에서만, 방을 위에서 본 네모의 네 변 단추 '정면 · 오른쪽 · 뒤쪽 · 왼쪽'). 처음 자리는 아직 안 쓴 벽을 오른쪽 · 왼쪽 · 뒤 차례로 준다(`wallPose`. 네 장째부터는 지금의 `exDefaultPose`).
- [ ] **Step 4:** PASS. 실내 · 실외 장면 하나씩을 숨은 창으로 본다. 커밋 `BAE경: 같은 방 그림을 골라 넣고 벽을 눌러 자리 잡기`.

### Task 5: 이 위에 그리기와 견주기

**Files:** Modify `windows/angle/AngleStage.tsx`, `windows/AngleWindow.tsx`, `home/looks/CompareView.tsx`(밑그림과 결과) · Test 앱 엔진 확인

- [ ] **Step 1: 이 위에 그리기.** 지금의 '러프 덧대기'와 'PD메모'를 '이 위에 그리기' 한 단추로 묶는다. 켜면 큰 그림 위에 도구 줄이 나온다: '그림에 들어가요'(펜 `brush` · 지우개 `erase` · 색 집기 `pick`, 색과 굵기 4~120) / 'PD만 읽어요'(빨간 글씨 `text` · 빨간 화살표 `arrow` · 빨간 펜 `mark`) / 되돌리기 · 모두 지우기. 엔진이 지금 받는 도구 여섯 그대로이고 새 도구를 만들지 않는다. 켜 둔 동안에는 끌기가 카메라를 움직이지 않는다. 카메라를 옮기면 그린 것이 지금처럼 된다(엔진 규칙 그대로).
- [ ] **Step 2: 견주기.** '원래 그림'을 누르고 있으면 원래 그림이 보인다(키보드는 Space). 다 그린 뒤의 작업판에서 앞뒤 비교의 앞 그림은 보낸 밑그림이다. 창 머리의 '기준 <이름> 바꾸기'는 고르는 창(한 장)으로 간다. 파일이면 기록 번호 없이 지금의 `openAngleFile` 길로 간다.
- [ ] **Step 3:** `npm run test:bae` → PASS. 칠한 것 하나와 빨간 글씨 하나를 두고 '이 각도로 그리기'를 눌러, 시험용 통로가 받은 `BaeAngleDrawCall` 이 앞 버전과 같은 모양인지 본다(칠한 것은 밑그림에, 글씨는 `memo` 에). 커밋 `BAE경: 밑그림 위에 그리기를 한 단추로 묶고 원래 그림과 견주기`.

### Task 6: 확인과 마무리

**Files:** Modify `DEVLOG/update-notes.json`, `CLAUDE.md`, `package.json` · Create(레포 밖) `C:/BAE_stage0/harness/ui4.mjs`

- [ ] **Step 1: 숨은 창으로 확인.** 실내 · 실외 · 불러온 그림 셋에서 끌기 · 손잡이 · 도면 · 키보드, 같은 방 그림 둘 더하고 하나 끄기, 이 위에 그리기, 가짜로 한 장 그려 작업판에서 견주기. `WEBGL_lose_context` 로 문맥을 잃게 했다가 다시 여는지. 한 바퀴 확인 목록.
- [ ] **Step 2: 검토 한 번** → 반영.
- [ ] **Step 3:** 업데이트 안내('다른 각도로: 그림을 잡고 끌어서 카메라를 움직여요'), 버전 1.197.0, `npm run build:vite` 한 번, PR.
