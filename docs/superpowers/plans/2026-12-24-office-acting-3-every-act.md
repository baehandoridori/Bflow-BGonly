# 사무실 액팅 ③ 행동마다 동작 — 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans(이 세션에서 직접). 단계는 체크 칸으로 센다.

**Goal:** 걷기 · 달리기 · 점프 · 버릇 · 인사 · 하이파이브 · 손잡기 · 들기 · 들려 있기 · 던지기 · 날아가기 · 방구 · 라이터 · 담배 · 러닝머신 · 벤치프레스에도 직접 그린 동작이 나온다.

**Architecture:** 행동의 자료(`domain/officeActs.ts`)에 칸 줄을 뒤로 더하고, '지금 하는 일 → 도는 칸 줄'의 판단을 재생기에서 떼어 순수한 `domain/officeActsTurn.ts` 하나에 둔다. 무대는 그 사람을 그리려고 이미 아는 것(`OfficeDoing`)과 '방금 한 일'만 넘긴다. 새로 보내는 소식 · 서버 글은 없다.

**Tech Stack:** Electron 33, React 18, TypeScript, three.js, node --test.

**Spec:** `docs/superpowers/specs/2026-12-23-office-acting-design.md` 5-1 · 7-6 · 8 · 10~12절

## Global Constraints

- 일이 먼저, 그림은 뒤따른다: 재생기는 일을 시작 · 미루기 · 끝내기를 하지 않는다. 뜨는 높이 · 눕는 각 · 걸음 속도 · 말풍선 · 걸리는 시간은 그대로다.
- 아무것도 그리지 않은 사람의 화면은 고치기 전과 점까지 같다.
- 새로 보내는 소식 · 새 서버 글 없음. `k:'m'` 의 `a` 는 1~4 그대로. `OFFICE_LAYOUT_VERSION` · `OFFICE_SCENE_FORMAT` · 배치 · 그림 파일은 건드리지 않는다.
- 문서의 `v` 는 1 그대로. v1.187.0 은 새 행동을 모르는 채로 지키고(`others`), 새 앱은 손대지 않은 새 행동을 적지 않는다.
- 쓰러짐 · 튀어 오름 · 장외 · 변기 · 얼음땡 · 맞아 구르기는 지금 그대로 둔다.
- 화면은 `DecoHead` · `DecoGroup` · `--color-*`. 유아틱하지 않게, 상자 끝을 빛내지 않는다. 밝은 화면도 본다.

## 이 계획이 정한 것 (설계가 맡긴 것)

- **칸 줄 번호**: 12 버릇, 13 앉아서 버릇, 14 걷기, 15 달리기, 16 점프, 17 인사, 18 하이파이브, 19 손잡기, 20 들기, 21 들려 있기, 22 던지기, 23 날아가기, 24 방구, 25 라이터, 26 담배(반복) · 27 붙일 때 · 28 끌 때, 29 러닝머신, 30 벤치프레스.
- **문서의 이름**: `habit` · `seatHabit` · `walk` · `run` · `jump` · `hi` · `five` · `hand` · `carry` · `carried` · `throw` · `flung` · `fart` · `lighter` · `smoke`(`start` · `end`) · `treadmill` · `bench`.
- **시계**: 서 있기 · 앉아 있기만 공용 초당 12칸 눈금. 걷기 등 움직여 시작한 반복은 그 순간부터 세고, 달리기를 걷기로 대신하면 1.6배로 센다. 걷다가 달려도(같은 그림이면) 칸이 이어진다.
- **'그대로 두는 장면'에 더하는 것**: 꾸미는 동안, 던져진 사람에게 맞아 구르는 사람(던져진 사람만 날아가기).
- **방금 한 일의 기다림**: 동작 1~4 · 인사 · 하이파이브 · 던지기는 서서 하는 일이라 동료의 걸음이 늦게 멈추면 1초까지 기다린다. 방구 · 라이터는 걸으면서도 하므로, 걷는 중에 왔으면 버린다.
- **버릇**: 서 있기 · 앉아 있기 차례일 때만, 그 차례가 시작된 지 20~60초(무작위)에 한 번. 움직임 '최소'면 하지 않는다. 어항에 비친 모습을 깨우지 않는다.
- **담배의 시작 · 끝**: 서 있는 채로 붙이고 껐을 때만. 걸으며 붙였으면 멈춘 뒤 바로 '피우는 동안'이다. 앉아 있으면 나오지 않는다(앉아 있기가 이긴다).
- **예시**: 걷기에 새 예시(지금 걷는 그림의 네 장면), 인사에 인사. 앉아 있기는 있던 것.
- **고르는 자리**: 한 줄('앉기 › 앉아 있기 ▾')을 누르면 묶음 다섯의 접히는 목록이 열리고, 고르면 닫혀 그림판이 올라온다. 이 실행에서 처음 열면 펼쳐 둔다.

## Review Focus

- 걷다가 방구를 뀌고 멈춘다 → 뒤늦은 방구 동작이 나오지 않는다(T1 · T2).
- 들려 있거나 날아가는 사람 · 벤치프레스 위에서 숨쉬기 · 버릇 · 담배 동작이 돌지 않는다(T1).
- 담배 동작이 도는 동안 담배가 둘로 보이지 않고, 동작이 끊기면(걷기) 다시 보인다(T2).
- 걷기만 그린 사람이 달리기 · 러닝머신에서도 그 걷기로 보인다(T1).
- v1.187.0 이 새 문서를 읽고 고쳐 적어도 새 행동의 그림이 남는다(T3).

---

### Task 1: 행동의 자료와 차례

**Files:** Modify `src/features/office/domain/officeActs.ts`, `domain/officeAnimation.ts`(걷기 예시 · 여러 토막 함께 켜기). Create `domain/officeActsTurn.ts`. Test `tests/officeActsTurn.test.ts`, `tests/officeActsScreen.test.ts`(목록).

**Interfaces — Produces:**

```ts
// officeActs.ts
export const OFFICE_CLIP: { …; HABIT: 12; SEAT_HABIT: 13; WALK: 14; RUN: 15; JUMP: 16; HI: 17; FIVE: 18; HAND: 19; CARRY: 20; CARRIED: 21; THROW: 22; FLUNG: 23; FART: 24; LIGHTER: 25; SMOKE: 26; SMOKE_START: 27; SMOKE_END: 28; TREADMILL: 29; BENCH: 30 }
export type OfficeOnce = 1 | 2 | 3 | 4 | 'hi' | 'five' | 'throw' | 'fart' | 'lighter';
export const officeOnceClip = (once: OfficeOnce, seated: boolean): number;
export const officePartName = (index: number): string;       // '앉을 때' · '피우는 동안' …
export const officeClipBegins = (index: number): string;     // 첫 칸 안내('' 이면 없다)
// officeActsTurn.ts
export type OfficeScene = 'keep' | 'carried' | 'flung' | 'carry' | 'treadmill' | 'bench' | 'hand';
export interface OfficeDoing { scene: OfficeScene | null; jump: boolean; moving: boolean; running: boolean; seated: boolean; smoking: boolean }
export interface OfficeActRun { clip: number; once: boolean; auto: boolean; shared: boolean; rate: number; start: number; slot: OfficeAnimationSlot }
export class OfficeActsTurn { run; due(now, animation, reduce); frame(now, reduce); want(once, wait); step(doing, animation, now, reduce); reset() }
```

- [ ] 시험: 차례 여덟 단계(위가 이김, 그리지 않은 것 건너뛰기, 대신하는 짝, 버리는 한 번, 새 한 번으로 바꾸기, 버릇의 때와 밀림, 담배의 시작 · 끝, 점프가 짧거나 길 때, 걷기 ↔ 달리기의 이어짐, 움직임 '최소')
- [ ] 자료 · 예시 · 판단 만들기 → `node --test tests/officeActsTurn.test.ts` 통과
- [ ] 커밋

### Task 2: 무대에서 재생

**Files:** Modify `render/BaeMotion.ts`, `render/OfficeStage.ts`, `render/officePeople.ts`, `render/BaePlay.ts`(`sceneOf`), `domain/officePlay.ts` · `officePlayTypes.ts`(`roleOf`, `did`), 시험 `tests/officeEveryAct.test.ts`, 있던 `officeSeatedMotion` · `officeAquariumMotion` · `officeActsPeers`.

**Interfaces — Consumes:** Task 1 의 `OfficeActsTurn` · `OfficeDoing` · `OfficeOnce`. **Produces:**

```ts
// BaeMotion: step(…, doing: OfficeDoing, …) · did(once: OfficeOnce, wait?: boolean) · get smokes(): boolean
// OfficePlay: roleOf(u): 'carried' | 'flung' | 'fallen' | 'carry' | 'hand' | null, options.did?(u, act: 'hi' | 'five' | 'throw')
// BaePlay: sceneOf(id, posed: boolean): { scene: 'keep' | 'treadmill' | 'bench' | null; jump: boolean }
// OfficePeople: did(u, once, wait?)
```

- [ ] 시험(무대 도구): 저마다의 일을 한 **그 장**에 첫 칸, 걷기 시작하면 잘림, 동료의 문서로 동료의 일, 담배 그림 감추기, 같은 키를 그린 사람 / 안 그린 사람에게 흘려 자리 · 가스 · 보낸 소식이 장마다 같음
- [ ] 만들기 → 사무실 시험 통과 → 커밋

### Task 3: 문서와 옛 버전

**Files:** Modify `domain/officeActsDoc.ts`. Create `tests/fixtures/office/acts/v1187.ts`(v1.187.0 의 읽기 · 쓰기 코드를 뜬 것). Test `tests/officeActs.test.ts`.

- [ ] 시험: 손대지 않은 새 행동은 적지 않아 v1.187.0 이 적은 글과 글자가 같다 / 새 앱의 글을 v1.187.0 이 읽고 다시 적어도 새 행동 · 담배의 세 토막이 그대로다
- [ ] 만들기 → 커밋

### Task 4: 동작 탭의 목록

**Files:** Create `ui/OfficeActPicker.tsx`. Modify `ui/OfficeAnimator.tsx`, `ui/office-animator.css`, `domain/officeAnimation.ts`(그림판 위의 높이). Test `tests/officeActsScreen.test.ts`.

- [ ] 시험: 묶음 다섯과 이름, 모든 행동에 '언제', 누르는 키, 색은 토큰만
- [ ] 만들기 → 앱 엔진에서 어두운 · 밝은 화면, 보통 · 크게 → 커밋

### Task 5: 확인 · 문서 · 배포

- [ ] `npm run typecheck`, `npm run test:office`, 앱 엔진(offscreen)에서 직접 그려 보고 모든 행동을 해 본다. 아무것도 안 그린 화면이 앞 버전과 점까지 같은지, 한 장 그리는 시간
- [ ] 새 눈으로 검토 한 번 → 고치기
- [ ] CLAUDE · AGENTS · ROADMAP · 설계 문서 · update-notes · 버전 → PR → 머지 → 정식 빌드 → G드라이브(매니페스트 마지막)
