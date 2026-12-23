# 사무실 액팅 ② 넓은 그림판 · 앉은 동작 · 옷마다 한 벌 · 새 보관 — 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans(이 세션에서 직접). 단계는 체크 칸으로 센다.

**Goal:** 64×64점 그림판, 앉아 있기 · 앉아서 동작 1~4, 옷마다 한 벌(색 맞춰 복사), 이 PC 파일 · 계정 · 동료에게 보내는 새 길.

**Architecture:** 동작의 편집 · 재생은 있던 `OfficeAnimationStore` 하나를 넓혀 쓴다(슬롯 5 → 12, 그림 32×48 → 64×64). 보관은 그 밖으로 떼어 `OfficeActsBook` 이 옷마다의 문서를 이 PC 파일과 맞추고, `OfficeActsSync` 가 계정과, `OfficeActsPeers` 가 동료의 문서를 맡는다. 화면은 사람마다 '지금 걸친 그림'(`person.acting`) 한 장을 따로 두어 걷는 그림 열두 장을 건드리지 않는다.

**Tech Stack:** Electron 33, React 18, TypeScript, three.js, Supabase(메인만), node --test.

**Spec:** `docs/superpowers/specs/2026-12-23-office-acting-design.md` 5 · 7 · 10~12절

## Global Constraints

- 일이 먼저, 그림은 뒤따른다: 재생기는 일을 시작 · 미루기 · 끝내기를 하지 않는다. 문서를 기다리지 않는다.
- 아무것도 그리지 않은 사람의 화면은 고치기 전과 점까지 같다.
- 캐릭터 기본 그림(32×48)과 옷장 형식, `OFFICE_LAYOUT_VERSION` · `OFFICE_SCENE_FORMAT` · 배치 · 그림 파일은 건드리지 않는다.
- `k:'m'` 의 `a` 는 1~4 그대로. 새 칸은 없어도 되는 칸이다.
- 한 벌: 저장 글 6,000,000자, 줄인 글 1,000,000자, 그린 것이 있는 벌 12벌. 넘으면 이 PC 에만.
- 새 표는 세션 토큰 래퍼로만, 남의 것 · 모양 · 크기 22023, 충돌 PT409, WHERE 없는 UPDATE · DELETE 금지. 있던 함수는 다시 짓지 않는다.
- 개발용 앱은 서버에 쓰지 않는다. 옛 저장본(`bflow:office-animation:1:<계정>`)은 지우지도 고치지도 않는다.
- 화면은 `DecoHead` · `DecoGroup` · `--color-*`. 유아틱하지 않게, 상자 끝을 빛내지 않는다. 밝은 화면도 본다.

## 이 계획이 정한 것 (설계가 맡긴 것)

- **슬롯 번호**: 0 서 있기, 1~4 동작, 5 앉아 있기(반복), 6 앉을 때(시작), 7 일어설 때(끝), 8~11 앉아서 동작 1~4. 자료는 `domain/officeActs.ts` 하나.
- **문서의 행동 이름**: `stand` · `act1`~`act4` · `sit`(안에 `start` · `end` 토막) · `seat1`~`seat4`. 숨쉬기의 '옷 따라가기'는 `auto: true`.
- **그림이 넓을 때만 넓은 판**: `person.acting` 이 있을 때만 재질의 그림과 판 크기를 바꾼다(32×48이면 1×1.5칸, 64×64면 2×2칸에 축을 0.75칸으로). 안 그린 사람은 재질의 값 하나도 달라지지 않는다.
- **옮겨 온 첫 벌의 이름은 `o-first`** 로 정해 둔다: 두 PC 가 저마다 옮겨도 같은 조각이라 늦게 고친 쪽 규칙으로 하나가 된다.
- **두 PC 가 같은 벌을 다르게 고쳤으면** 늦게 고친 쪽을 쓰고 진 쪽은 **'쓰는 옷이 없는 벌'로 남긴다**(묻지 않는다). 때를 모르면 때를 아는 쪽이 이긴다. 어느 쪽도 사라지지 않고, 편집기에서 보고 색 맞춰 가져오거나 지울 수 있다.
- **지우기는 빈 줄(본문 NULL)로** 남긴다: 다른 PC 가 지운 벌을 되살리지 않는다.
- **계정 보관의 `motion` 갈래는 새 앱이 더는 읽지도 쓰지도 않는다**(옛 앱끼리는 그대로).
- **동료 문서의 보관은 메인**이 파일 하나(`office-acts-seen.<계정>.json`, 줄인 글 그대로)에 한다. 화면은 풀린 글만 받는다.
- **저절로 도는 반복의 깨우기**는 '다음에 그림이 바뀌는 칸'에 맞춘다. 자세 하나만 그린 앉아 있기는 타이머가 돌지 않는다.
- 이름표는 몸(48점)보다 위로 올라간 만큼만 더 올린다.

## Review Focus

- 앉자마자 일어서기 · 앉은 채 의자가 끌려가기 · 게임 탁자에 앉기: 시작/끝 토막이 겹치거나 남지 않는다. (Task 4)
- 파일을 읽기 전에 그리기 시작하거나 계정이 바뀐 경우: 앞 사람의 것이 뒤 사람의 파일에 적히지 않는다. (Task 2)
- 옷을 연달아 갈아입고 되돌리기: 벌이 섞이지 않고, 그리던 벌이 저장된다. (Task 2)
- 옛 앱이 섞여 있을 때: 옛 앱이 새 소식을 버리지 않고 읽고, 새 앱은 옛 앱의 묶음을 재생한다. (Task 5)
- 동료 문서가 깨졌거나 크거나 늦게 옴: 그 사람만 지금 모습. (Task 5)

---

### Task 1: 순수 자료 — 넓은 그림, 행동 목록, 문서, 색 짝

**Files:** Create `domain/officeActs.ts` · `domain/officeWide.ts` · `domain/officeActsDoc.ts` · `domain/officeActsColors.ts`(모두 `src/features/office/`), `src/shared/officeActs.ts`. Modify `domain/officeAnimation.ts` · `domain/officeAnimationCodec.ts` · `domain/eyeStore.ts` · `domain/officeMotion.ts`. Test `tests/officeActs.test.ts`.

**Produces:**
- `OFFICE_CLIPS: readonly { act: OfficeActId; part: 'loop'|'once'|'start'|'end'; name: string; seated: boolean; length: number }[]`, `OFFICE_CLIP = { stand:0, sit:5, sitStart:6, sitEnd:7, seat:7 }`(앉아서 동작 n = 7+n)
- `OFFICE_WIDE = 64`, `officeWiden(px)`, `officeNarrow(px)`(가운데 아래 32×48), `officeWideArt(art)`, `officeWideRise(pixels): number`(몸 위로 올라간 점), `officeWideOnly(px): boolean`(몸 밖에 점이 있나)
- `packOfficePixels(px)` · `unpackOfficePixels(text, w, h)`
- `OfficeActsDoc { v:1; at: string|null; name?: string; base: OfficeArt|null; marks: string[]; slots: OfficeAnimationSlot[]; rest: unknown }`, `readOfficeActsDoc(text): Promise<OfficeActsDoc>`(나누어 푼다), `writeOfficeActsDoc(doc): string`, `officeActsFromOld(raw, base, mark, at)`, `officeActsEmpty(doc)`, `officeActsFor(slots, from, to)`(새 옷의 첫 벌: 숨쉬기 · 손대지 않은 예시만)
- `officeArtMark(art): string`
- `matchOfficeColors(from: OfficeArt, to: OfficeArt): Map<string,string>`, `recolorOfficePixels(px, map, from, to)`, `officeColorMatch(...)`

- [ ] 시험: 넓히고 줄이면 같은 그림 / 옛 저장본(숨쉬기 automatic · 켬 · 길이 · 빈 키)이 그대로 옮겨짐 / 모르는 행동 · 칸 · 토막이 읽고 다시 써도 남음 / 같은 그림은 한 번만 적힘 / 깨진 글은 throw / 색 짝(같은 자리 가장 많이 만난 색, 살색 그대로, 없던 색은 가까운 색의 밝기 차) / 넓은 그림 위의 시선이 옮겨 감 / 옛 앱의 읽기(`decodeOfficeAnimation`)가 줄여 보낸 묶음을 읽음
- [ ] 구현 → `node --test tests/officeActs.test.ts` 통과 → 커밋

### Task 2: 이 PC 의 보관 — 옷마다 한 벌

**Files:** Create `domain/officeActsBook.ts`, `electron/officeActsFiles.ts`. Modify `electron/main.ts` · `electron/preload.ts` · `src/types`(electronAPI) · 미리보기(`src/mocks/devElectronAPI.ts` 는 브라우저 저장소로 저절로). Test `tests/officeActsBook.test.ts` · `tests/officeActsFiles.test.ts`.

**Produces:**
- `interface OfficeActsFiles { list(): Promise<{piece:string;size:number}[]>; get(piece): Promise<string|null>; put(piece, text): Promise<void>; drop(piece): Promise<void> }`, `officeActsBrowserFiles(storage, account)`, `officeActsBridgeFiles(bridge, account)`
- `class OfficeActsBook { open(account, files, avatar): Promise<void>; getState(): { ready; outfit; outfits: {id,name,marks,size,acts,at}[]; size; error }; wear(avatar, before?): 'same'|'found'|'new'; kept(avatar); renamed(avatar)(새 이름으로 넣기 → 'copied'|'same'); seen(avatar); drop(id); source(id): Promise<OfficeActsDoc>; flush(); }` — 편집 그 자체는 `officeAnimation`
- 채널 `office-acts:list|get|put|drop`(as · epoch 는 있던 규칙)

- [ ] 시험: 옮겨 오기 한 번 / 갈아입으면 벌이 바뀌고 되돌리면 돌아옴 / 점 고치기는 벌 그대로 / 새 이름으로 넣으면 색 맞춘 새 벌, 원래 벌 그대로 / 표식은 한 벌에만 / 읽는 중에 계정이 바뀜 / 저장 실패 → 다시 저장 / 읽지 못한 파일을 덮지 않음(`.kept-`)
- [ ] 구현 → 통과 → 커밋

### Task 3: 무대 — 걸친 그림, 넓은 판

**Files:** Modify `render/officeTexture.ts`(축 `axis`) · `render/light/officeLit.ts` · `src/features/office-lab/stage/labLit.ts` · `render/OfficeScene.ts`(`showPerson(person, pixels|null): boolean`) · `render/OfficeWindowPreview.ts` · `render/BaeMotion.ts` · `src/features/habitat/aquarium/visitors.ts` · `render/officePeople.ts`(이름표 높이 · 잔상) · `render/OfficeStage.ts`(내 잔상). Test `tests/officeWideStage.test.ts`.

- [ ] 시험: 걸친 그림이 없으면 재질 값이 예전 그대로 / 넓은 그림이면 판 2×2 · 축 −0.25, 돌려도 몸 가운데가 제자리 / 비침 둘 · 그림자도 함께 / 벗으면 걷는 그림으로 / 어항의 넓은 그림이 발 자리 · 크기 그대로 / 이름표는 몸 위로 오른 만큼만
- [ ] 구현 → `npm run test:office` · `npm run test:habitat` 통과 → 커밋

### Task 4: 앉은 동작의 재생

**Files:** Modify `render/BaeMotion.ts` · `render/OfficeStage.ts` · `render/officePeople.ts`. Test `tests/officeSeatedMotion.test.ts`.

- 상태는 `'moving' | 'busy' | 'idle' | 'seat'`. 앉으면(자리 · 게임 탁자 · 끌리는 의자) `seat`: 시작 토막 한 번 → 반복. 앉아서 동작이 끝나면 반복으로. 일어서서 `idle` 이면 끝 토막 한 번, 걷거나 바쁘면 버린다. 사무실을 연 때부터 이미 앉아 있던 사람은 시작 토막 없이 반복부터.
- 반복은 모두 같은 초당 12칸 시계, 한 번짜리는 그 순간부터. `reduce` 면 앉아 있기만 첫 칸.
- `playMotion(n)`: 앉아 있으면 `seat n`, 없으면 `앉아서 하는 동작 n을 아직 그리지 않았어요.`(그렸지만 껐으면 켜라는 안내)
- [ ] 시험: 위 규칙 + Review Focus 첫 줄 + 늦음 없음(동작을 그린 사람과 안 그린 사람에게 같은 키를 흘려 자리 · 가스 · 보낸 소식이 장마다 같다)
- [ ] 구현 → 통과 → 커밋

### Task 5: 계정과 동료

**Files:** Create `DEVLOG/migrations/2026-12-24-office-acts.sql` · `DEVLOG/verification/2026-12-24-office-acts-smoke.sql` · `domain/officeActsSync.ts` · `domain/officeActsPeers.ts` · `electron/officeActsSeen.ts` · `ui/useOfficeActs.ts`. Modify `electron/officeServerStore.ts` · `electron/officeServerIpc.ts` · `electron/preload.ts` · `src/shared/officeLive.ts`(`hello.m`, `frame.n`) · `electron/officeLiveChannel.ts`(필요하면) · `domain/officeMotion.ts`(눈만 담은 `p` / 옛 묶음) · `domain/officeKitLocal.ts` · `domain/officeKitSync.ts`(motion 빼기) · `src/mocks/officeTogetherPreview.ts` · `render/officePeople.ts`. Test `tests/officeActsSync.test.ts` · `tests/officeActsServer.test.ts` · `tests/officeActsPeers.test.ts`.

- 표 `office_acts(user_id, piece, version, data NULL 가능, edited_at, updated_at)`. 조각 이름 `look` · `wear` · `o-[a-z0-9]{1,16}`. 한 사람 40줄까지.
- `office_session_acts_read(p_session_token, p_user_id, p_ask)`: `p_ask = { mine?: {조각:번호}, others?: { 계정: {조각:번호} } }` → `{ mine: {now, changed}, others: { 계정: {now, changed} } }`. 남의 것은 물은 조각만, 사무실에 들어올 수 있는 사람의 것만.
- `office_session_acts_save(p_session_token, p_user_id, p_piece, p_expected, p_data, p_at)`: 있던 kit 저장과 같은 규칙, `p_data NULL` 은 지우기.
- `look` 글: `{ v:1, at, outfit, mark }`. 동료는 새 `outfit` 을 그 사람 그림의 표식이 `mark` 와 같아진 때부터(10초가 지나면 그냥) 쓴다.
- [ ] 시험: 맞추기의 갈래(올리기 · 받기 · 진 쪽 남기기 · 지우기 · 명단 밖 · 서버 글 없음) / 동료는 지금 입은 벌만 / 두 번째 열 때 본문이 오지 않음 / 옛 앱이 새 소식을 읽음 / 옛 동료가 있으면 옛 묶음을 함께 / 깨진 문서는 그 사람만 / 서버 글과 앱의 한도가 같음
- [ ] 구현 → 통과 → 커밋

### Task 6: 편집기

**Files:** Modify `ui/OfficeAnimator.tsx` · `ui/office-animator.css` · `ui/OfficePixelPane.tsx`(안내선) · `ui/OfficeWardrobe.tsx` · `ui/OfficeCharPanel.tsx`. Create `ui/OfficeActsShelf.tsx`(크기 막대 · 쓰는 옷이 없는 벌) · `ui/OfficeActsImport.tsx`(색 맞춰 가져오기). Test `tests/officeActsScreen.test.ts`.

- 행동 고르기: '서 있을 때' · '앉아 있을 때' 두 묶음, 앉아 있기는 [앉을 때] [앉아 있는 동안] [일어설 때]. 그린 것에 점. '언제 나오는지' 한 줄.
- 그림판 64×64, 몸 자리(가운데 32×48) 옅은 선, 앉은 행동은 의자 높이 선. 누르면 시작하는 행동의 첫 칸에 '이때 일어나요'.
- 색 맞춰 가져오기: 어느 옷에서 · 행동(그린 것은 꺼 둠) · 색 짝(눌러 고침) · 서 있는 그림에 맞춰 본 모습(다른 점 깜빡) · 되돌리기 한 단계. '지금 그림 색에 맞추기'.
- [ ] 시험 → 구현 → `npm run typecheck` · `npm run test:office` → 커밋

### Task 7: 확인 · 검토 · 배포

- [ ] 앱 엔진(offscreen)으로: 넓은 인사 · 앉은 동작 · 옷 갈아입기 · 색 맞추기 · 어항 · 밝은 화면. 아무것도 안 그린 화면의 앞뒤 견주기, 한 장 그리는 시간 견주기
- [ ] 새 눈 검토 한 번 → 고치기
- [ ] 문서(CLAUDE · AGENTS · ROADMAP · update-notes · package) → 서버 글 예행 → 적용 → 확인 → PR · 머지 → `npm run build` → G드라이브(manifest 마지막)
