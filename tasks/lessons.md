# B flow — Lessons Learned

> 작업 중 배운 패턴, 실수, 개선사항을 기록한다.

- 테라스 장외 연출에서 다른 사람이 떨어지는 모습은 모두에게 보이지만 시점과 줌 제한은 당사자에게만 적용한다. 낙하 중과 복귀 대기 중에 관전자가 끝까지 축소할 수 있는지 각각 확인한다. 1인칭은 그릴 때 쓰는 자동 난간까지 포함해 보행자 위치에서 시작한다.
> 세션 시작 시 반드시 검토할 것.

- 테라스 배경을 수정할 때는 캐릭터와 난간이 함께 보이는 사무실 전체 화면을 먼저 확인한다. 실사 파노라마는 상가 모서리와 층 경계, 소실점의 위치를 대조하는 자료로만 쓰고 일반 시점에 곡률을 강제하지 않는다. 중심 건물만 맞춰도 양옆과 발밑은 다르게 보일 수 있다.

---

## 프로젝트 설정

### 2026-02-19: 초기 세팅

- **핵심 콘셉트는 "띄워놓고 작업"**: 슬랙 캔버스처럼 항상 켜두고 실시간 협업
  - Google Sheets가 단일 진실의 원천 (Single Source of Truth)
  - 체크박스 토글 → 낙관적 업데이트 → Sheets API → 다른 사용자 폴링으로 반영

- **데이터 저장 2층 구조**:
  - 작업 데이터 (체크박스, 씬, 에피소드): **Google Sheets** — 모든 사용자 공유
  - 개인 설정 (레이아웃, 테마): **%APPDATA%/Bflow-BGonly/** — 각 PC 로컬
  - ~~공유 드라이브에 users/ 폴더 만들기~~ → 불필요, AppData로 충분

- **AppData 활용**: Electron의 `app.getPath('userData')` 사용
  - Windows: `C:\Users\{사용자}\AppData\Roaming\Bflow-BGonly\`
  - `app.name = 'Bflow-BGonly'` 설정 필수

- **한글 경로 처리**: 배포 경로에 한글이 포함됨
  - `G:\공유 드라이브\JBBJ 자료실\한솔이의 두근두근 실험실\Bflow-BGonly`
  - Node.js `path` 모듈 사용, 하드코딩 피하기, `{ encoding: 'utf-8' }` 명시

- **Bflow 원본**: 절대 수정하지 말 것. 참고 전용.
  - 위젯 시스템 참고: `react-grid-layout`, `ResponsiveGridLayout`
  - 상태 관리 참고: Zustand persist 패턴 (localStorage → AppData 파일로 교체)

### 2026-02-19: Electron + Vite 빌드 이슈

- **package.json에 `"type": "module"` 쓰지 말 것**
  - Electron은 CJS가 기본. ESM으로 하면 `__dirname` 미정의, preload 로딩 실패
  - `vite-plugin-electron`이 CJS로 빌드해야 `__dirname`이 자동으로 동작함
  - postcss.config.js, tailwind.config.js 모두 `module.exports` 사용 (ESM `export default` 아님)

- **빈 창 디버깅**: index.html에 로딩 표시 + 전역 에러 핸들러 유지
  - React 마운트 실패 시 하단 빨간 바에 에러 메시지 표시
  - `window.electronAPI` 없으면 방어적으로 처리 (preload 실패 대비)

- **실시간 동기화**: 폴링 대신 `fs.watch` 사용
  - 다른 사용자 변경 → 200ms debounce → IPC `sheet:changed` → 렌더러 리로드
  - 자기 쓰기 시 `ignoreNextChange` 플래그로 자기 반영 방지

---

## 규칙

1. **브런치명은 반드시 한글로** — 영어 브런치명 금지 (필수 요건)
2. **Bflow 원본 레포 수정 금지** — 읽기/참고만 가능
3. **작업 데이터는 Google Sheets에만** — 로컬에 작업 데이터 캐시하지 않음 (Sheets가 원본)
4. **개인 설정은 AppData에** — 공유 드라이브에 개인 데이터 저장하지 않음
5. **커밋 메시지 한글** — 변경 내용을 명확히 한글로 기술

### 2026-04-21: 라이트 모드 표면 하드코딩 금지

- 라이트 모드 이슈의 대부분은 `rgba(26, 29, 39, ...)`, `#1E1E28`, `hover:bg-white/5` 같은 다크 전용 표면값 하드코딩에서 발생했다
- 토스트, 드롭다운, 툴팁, 상세 패널은 색을 직접 박지 말고 `bg-card`, `bg-border`, `text-*`, `glass` 계열 시맨틱 변수/유틸을 사용한다
- 라이트 모드에서 흰 카드 위 보조 표면은 `bg-primary`보다 `bg-card/70` 또는 `bg-border/저알파`가 더 자연스럽다
- 전역 배경 강도는 다크 기준 값을 라이트 모드에 그대로 재사용하면 씬 뷰처럼 회색 막이 낀다. 배경 그라데이션 강도는 색상 모드별로 분기해야 한다
- 1차 수정 뒤에는 보이는 화면만 끝내지 말고 `calendar/*`, `tooltip`, `side panel`, 미사용 후보 컴포넌트까지 색상 하드코딩을 grep으로 재점검해야 한다. 이번 누락은 `EventQuickEdit`, `EventSidePanel`, `MiniCalendar`, `EventCreateTooltip`이 그 단계에서 빠진 탓이었다
- 완료 축하 오버레이는 페이지 전체가 아니라 실제 콘텐츠 캔버스에만 씌워야 한다. 그래야 상단 필터/액션 버튼은 건드리지 않으면서도 화면 안에서 몰입감 있는 연출을 만들 수 있다
- 성취 메시지는 오버레이에 실어도 되지만, 완료자/완료 시각 같은 메타 정보는 상단 고정 카드에 계속 남겨야 사용자가 나중에 다시 확인할 수 있다
- 낙관적으로만 채운 완료 메타(`completedBy`, `completedAt`)는 다음 동기화에서 바로 사라진다. 축하 연출에 쓰이는 데이터라도 이후 화면에 남겨야 한다면 토글 직후 별도 필드 업데이트까지 함께 저장해야 한다
- 씬 뷰의 접기/펼치기 상태처럼 사용자별 선호가 갈리는 UI 상태는 전역 스토어보다 `preferences.json`에 context key(에피소드/파트/부서)로 저장하는 편이 재진입 경험이 안정적이다
- 드롭다운 잘림을 전역 포털로 우회하면 클릭/포커스 버그가 새로 생길 수 있다. 사용처가 제한된 경우에는 먼저 부모 래퍼의 `overflow`와 z-index를 바로잡고, 컴포넌트 자체는 단순한 로컬 레이어링을 유지하는 편이 안전하다

--- 

## 실수 방지 체크리스트

- [ ] 작업 데이터를 로컬에 영구 저장하려 하진 않는가? (Google Sheets가 원본)
- [ ] 개인 설정을 공유 드라이브에 저장하려 하진 않는가? (AppData 사용)
- [ ] Google Sheets API 호출 시 에러 핸들링 있는가?
- [ ] 네트워크 실패 시 오프라인 큐잉 동작하는가?
- [ ] 낙관적 업데이트 실패 시 롤백 로직이 있는가?
- [ ] package.json에 `"type": "module"` 넣지 않았는가? (Electron CJS 필수)

---

## 2026-04-20: 낙관적 업데이트 × 인덱스 기반 ID 해석 — "엉뚱한 씬이 삭제됨"

### 증상
- 씬 삭제 시 고르지 않은 다른 씬이 삭제되거나 "씬 UUID를 찾을 수 없음" 에러
- 드래그 다중 선택 후 일괄 삭제 시 엉뚱한 씬 여러 개 삭제
- 씬 카드 클릭이 먹통 (여러 번 시도하면 동작)

### 근본 원인 — 순서 의존성
```ts
// 문제 패턴 (Before)
deleteSceneOptimistic(sheetName, sceneIndex);   // 1) 스토어 변경
await deleteScene(sheetName, sceneIndex);        // 2) 내부에서 resolveSceneUuid 가 "현재 스토어" 에서 인덱스 해석
//    → 이미 1)에서 스토어가 바뀌었으므로 엉뚱한 UUID 를 Supabase 로 보냄
```
배치 삭제는 더 나쁨: 낙관적 삭제 N개 → 배치 액션들이 실행 시점에 인덱스 해석 → 이미 축소된 배열에서 인덱스가 전부 밀려 **전혀 다른 씬들**이 Supabase 에서 삭제됨.

### 교훈 — "ID 를 먼저 캡처하고, 그 다음 낙관적 업데이트"
낙관적 업데이트와 원격 호출이 같은 스토어를 참조할 때:
1. **원격 호출에 필요한 식별자(UUID)는 낙관적 업데이트 *이전* 에 추출**해 둬라.
2. 원격 호출은 캡처된 UUID만 사용해야 한다. 스토어를 재조회하면 안 된다.
3. 배치 액션 빌더는 **인덱스가 아닌 UUID/영속 ID** 를 받아라 (`batchActions.deleteSceneByUuid(uuid)`).

### 적용 위치
- `src/views/ScenesView.tsx`: `handleDeleteSceneForSheet` 단일 삭제, 일괄 삭제 버튼
- `src/services/supabaseService.ts`: `batchActions.deleteSceneByUuid` 추가, `batchExecute` 에 새 케이스

### 부가 교훈 — 라쏘 선택 훅이 카드 클릭을 가로채지 않게
- 전역 `mousedown` 을 잡는 라쏘 훅은 mouseup 에서 "드래그 안 했으면 선택 초기화" 로직을 가지기 쉽다. 그런데 이게 **카드 내부 클릭**까지 가로채면 카드 onClick 이 먹통처럼 보인다.
- 해결: mousedown 시점에 `startedOnCard` 플래그를 저장해 두고, 카드 내부에서 시작된 클릭이면 라쏘 박스도 그리지 않고 선택 초기화도 하지 않는다.
- 임계값(8px → 10px) 상향도 손떨림에 유리.

### 실수 방지 체크리스트 (추가)
- [ ] 낙관적 업데이트 전에 원격 호출용 ID 를 변수로 캡처했는가?
- [ ] 배치 액션 빌더가 "인덱스" 를 캡처한 뒤 실행 시점에 재해석하는 구조라면, 낙관적 업데이트와 절대 섞지 마라 (UUID/영속 ID 시그니처로 교체).
- [ ] 전역 마우스 이벤트 훅이 카드/버튼의 클릭 이벤트를 silently 가로채고 있지는 않은가? (`startedOnCard` 플래그 패턴 검토)

---

## 2026-04-20: 병합 뷰(MergedScene) × 사용자 네이밍 변형

### 증상
- 전체 뷰에서 BG 의 `ac001` 과 ACT 의 `a001` 이 "같은 씬" 임에도 sceneId 가 달라 2 개의 분리된 카드로 노출.
- 상세 모달이 "BG 우선" 고정 로직 때문에 BG 만 단일 모달로 열려, BG+ACT 를 함께 편집 불가.

### 근본 원인
1. `mergedScenes` 빌더가 `sceneId` 완전 일치만 병합했다. 현실 데이터는 부서별로 접두사 컨벤션이 달라 완벽 일치가 깨진다.
2. `SceneDetailModal` 은 단일 `Scene` 전용 API 라서 양쪽 부서를 한 화면에 못 담았다. `UnifiedSceneCard` 더블클릭은 `bgScene` 이 있으면 BG 파트로 고정 라우팅.

### 교훈 — "뷰 레이어 병합은 정규화 키로, 데이터는 그대로"
- 사용자 입력에 어떤 접두사/자릿수 변형이 있든, **뷰에서는 정규화 키** (첫 숫자 그룹) 로 매칭하라. 2단계 매칭 (완전 일치 → 정규화 매칭) 으로 가장 보수적 동작 보장.
- 모달이 "단일 도메인" 을 전제하는 API 라면 억지로 확장하지 말고 **통합 전용 모달을 별도로 작성** 하라. 뷰 단에서 분기 (`selectedDepartment === 'all'`) 해서 렌더 모달을 다르게 하면 기존 단일 부서 UX 도 안전.
- 데이터 구조는 절대 건드리지 않는다. SSOT (BG/ACT 파트 분리) 는 유지하고 런타임 뷰만 병합.

### 적용 위치
- `src/utils/sceneIdKey.ts` (`normalizeSceneIdKey` 신규)
- `src/views/ScenesView.tsx` 의 `mergedScenes` 빌더 2단계화
- `src/components/scenes/UnifiedSceneCard.tsx` · `UnifiedSceneSheetView.tsx` 에 `onOpenMerged` 콜백 추가 (기존 `onOpenDetail` 폴백 유지)
- `src/components/scenes/UnifiedSceneDetailModal.tsx` 신규 (좌/우 분할, BG 전용 이미지 슬롯, 부서별 삭제 + 전체 삭제, merged 단위 네비, `+ 부서 추가`)

---

## 2026-04-20: 통합 뷰의 "한 씬 = 하나" 멘탈 모델 × 분리 저장 데이터

### 사용자 멘탈 모델
- **"1번 씬은 하나"** — 내부에 BG 담당자/체크박스와 ACT 담당자/체크박스가 같이 있는 한 덩어리.
- **댓글·리비전은 씬 단위로 하나**. BG 쪽에 달렸든 ACT 쪽에 달렸든 한 목록에 시간순.
- **이미지는 BG 전용**. ACT 전용 이미지 슬롯은 정책적으로 제거. 기존 데이터는 UI 에서 표시 안 함.

### 데이터 vs 뷰 정책
| 관점 | 데이터 (불변) | 뷰 (통합) |
|------|---------------|-----------|
| 씬 | BG 파트 · ACT 파트 별도 행 | `mergedScenes` 로 한 카드/한 모달 |
| 댓글 | `sheetName:sceneNo` 키로 부서별 분리 저장 | `CommentPanel` 의 `secondarySceneKey` 로 양쪽 조회 후 시간순 병합, `_sourceKey` 메타로 수정/삭제 원본 추적 |
| 리비전 | `EP:Part:sceneId` 키 (sheetName 의 부서 부분 제거) | **이미 공용 키** — 추가 작업 없이 RevisionPanel 그대로 재사용 |
| 이미지 | BG/ACT 각자 컬럼 | **BG 만 노출** — UnifiedSceneCard/SheetView 썸네일, SceneDetailModal 에서 ACT 일 때 이미지 섹션 숨김 |

### 교훈
- **사용자 멘탈 모델 ≠ DB 스키마**. DB 는 분리되어 있어도 UI/상호작용은 "하나"로 묶어야 할 수 있다. 뷰 레이어에서 우아하게 병합하는 게 SSOT 손상 없이 UX 를 맞추는 방법.
- 기존 컴포넌트(CommentPanel) 에 **"secondary key"** 같은 옵션 하나만 추가해도 통합 조회 + 원본별 수정/삭제가 가능. 신규 컴포넌트 두 개를 만드는 것보다 훨씬 유지보수 용이.
- "어디에 저장할지" 는 **primary 정책** (BG 우선) 로 못 박으면 사용자/개발자 모두 혼란 없음.

### 적용 위치 (2차 리팩토링)
- `src/components/scenes/CommentPanel.tsx` — `secondarySceneKey` 옵션 + `_sourceKey` 메타 기반 수정/삭제
- `src/components/scenes/UnifiedSceneDetailModal.tsx` — 레이아웃 재구성 (헤더 → 이미지 → 좌/우 → 하단 댓글/리비전 탭), 쿨다운 기반 중복 호출 방지
- `src/components/scenes/SceneDetailModal.tsx` — `department === 'bg'` 일 때만 이미지 섹션 렌더
- `src/components/scenes/UnifiedSceneCard.tsx` · `UnifiedSceneSheetView.tsx` — 썸네일/이미지 셀을 BG 전용으로 변경
- `src/views/ScenesView.tsx` — `onAddDept` 중복 체크, `handleSheetError` 에 `duplicate key` 사용자 친화적 메시지

---

## 2026-04-21: 모달 `click` 차단만으로는 부족함 — 배경 `mousedown` 리스너가 입력을 가로챔

### 증상
- ScenesView 에서 가끔 입력 모달이 첫 클릭에 포커스를 못 잡거나, 파트 우클릭 메뉴/메모 편집이 간헐적으로 불안정해 보임.

### 근본 원인
- 모달/컨텍스트 메뉴 패널은 `onClick={(e) => e.stopPropagation()}` 만 가지고 있었고, 배경의 드롭다운/셀렉트는 `document.addEventListener('mousedown', ...)` 로 외부 클릭을 감지하고 있었다.
- 그래서 **모달 안 클릭도 먼저 document `mousedown` 에 도달**해 배경 드롭다운이 닫히거나 상태를 바꾸고, 그 렌더가 입력 포커스/메뉴 상호작용과 충돌할 수 있었다.

### 교훈
- 바깥 클릭 닫기 로직이 `mousedown` 기반이면, 오버레이 패널 내부는 **`click` 뿐 아니라 `mousedown` 도 막아야 한다.**
- 우클릭으로 다른 메뉴를 여는 드롭다운은 기존 드롭다운을 즉시 닫아, 두 개의 팝업이 동시에 열린 상태를 남기지 마라.
- 전역 `keydown` 를 가진 드롭다운/팝업은 입력창(`input`/`textarea`/`select`/contenteditable) 에 포커스가 있으면 키를 가로채지 않게 해야 한다.

### 적용 위치
- `src/components/common/GlassDropdown.tsx` — 우클릭 컨텍스트 메뉴 시 즉시 닫기, 입력 필드 포커스 중 전역 키 처리 무시
- `src/components/ui/ContextMenu.tsx` — 패널 내부 `mousedown`/우클릭 전파 차단
- `src/views/ScenesView.tsx` — 파트 메모/에피소드 편집/일괄 편집/아카이브/에피소드 추가 모달 패널에 `onMouseDown` 차단 추가

---

## 2026-05-08: TypeScript 백틱 안의 PowerShell 변수는 `${...}`로 쓰지 말 것

### 증상
- 자동 업데이트 토스트와 pending 다운로드는 성공했지만, `지금 업데이트` 클릭 후 앱만 종료되고 새 버전으로 교체되지 않았다.
- `%LOCALAPPDATA%\Bflow-BGonly\.swap-attempted`는 생겼지만 `swap.log`에 `[main] spawnSwapHelper start`조차 남지 않았다.

### 근본 원인
- `helperSwap.ts`의 PowerShell helper 스크립트가 TypeScript 백틱 문자열 안에 들어 있는데, PowerShell 변수 `$stepName`을 고치면서 `${stepName}`으로 작성했다.
- `${stepName}`은 PowerShell 문법이 아니라 JavaScript 템플릿 보간으로 먼저 평가된다. 런타임에 `stepName` JS 변수가 없어 `ReferenceError`가 발생했고, helper script 생성/earlyLog/spawn까지 도달하지 못했다.
- 기존 `tsc --noEmit`은 `src`만 검사해서 `electron/**` 타입 오류를 잡지 못했다.

### 교훈
- PowerShell 스크립트를 TypeScript 백틱 안에 넣을 때는 PowerShell 변수 보간을 `$($stepName)`처럼 쓴다.
- Electron main 코드 변경은 `npm run typecheck`로 `src`와 `electron`을 모두 검사해야 한다.
- 토스트 감지나 `.ready` 생성은 업데이트 성공이 아니다. 성공 판정은 다음 실행 버전, `.swap-attempted` 정리, `swap.log`의 `[main]`/`[helper]` 로그로 한다.
- 수동 설치로 현재 버전이 pending 버전보다 높아진 경우, 남은 `.ready + .swap-attempted`는 현재 버전 실패가 아니라 오래된 실패 찌꺼기다. 이때 `.swap-suppressed`를 현재 버전으로 쓰면 다음 업데이트 감지를 막는다.

### 적용 위치
- `electron/autoUpdate/helperSwap.ts` — `${stepName}` → `$($stepName)` 수정
- `tests/autoUpdateHelperSwap.test.ts` — 같은 회귀를 잡는 테스트 추가
- `electron/autoUpdate/failurePolicy.ts` — 수동 설치 후 오래된 pending 실패 상태 판별
- `package.json`, `tsconfig.node.json` — Electron main 타입체크와 자동 업데이트 회귀 테스트를 빌드 경로에 포함

---

## 2026-05-08: 실행 중 앱 폴더를 직접 swap하지 말고 installer를 실행할 것

### 증상
- `v1.22.12 → v1.22.13`에서 helper 실행 자체는 성공했지만, `bflow` 폴더를 `bflow-backup`으로 옮기는 단계가 실패했다.
- rename 실패 후 copy fallback이 몇 초 이상 걸리고, 결국 앱은 재시작되지 않았다.

### 근본 원인
- Windows/Defender/인덱서가 실행 직후 앱 설치 폴더를 잠깐 잡으면 directory rename/copy가 예측 불가능해진다.
- 앱 폴더를 직접 갈아끼우는 구조는 hotfix가 잦은 팀 배포에서 실패 비용과 대기 시간이 크다.

### 교훈
- Electron/NSIS 배포에서는 이미 만들어지는 `BFLOW-Setup.exe`를 업데이트 적용 단위로 삼는 편이 안전하다.
- 앱은 G드라이브에서 installer를 로컬 `installer-pending`으로 받아두고, 적용 시 앱 종료 후 installer helper가 `/S`로 실행한다.
- installer helper는 현재 BFLOW 프로세스가 완전히 종료된 뒤 installer를 실행해야 한다. helper를 띄웠다는 이유만으로 바로 `BFLOW-Setup.exe`를 시작하면 실행 중 앱 파일 잠금과 다시 충돌한다.
- 배포용 manifest는 `BFLOW-Setup.exe`가 있을 때만 생성해야 한다. installer 없는 manifest는 모든 클라이언트에게 쓸 수 없는 최신 버전을 알리는 사고가 된다.
- 사용자가 버튼을 누른 뒤 아무 화면도 없으면 실패처럼 느낀다. renderer는 `applying` 상태를 먼저 표시하고, 앱 종료 후 helper는 별도 진행 창을 띄워야 한다.

### 적용 위치
- `electron/autoUpdate/checker.ts` — win-unpacked mirror 대신 installer 캐시 다운로드
- `electron/autoUpdate/installerApply.ts` — installer helper + 진행 창 + 재실행
- `src/components/update/UpdateCenterModal.tsx` — 다운로드 진행률/적용 중 상태 표시
- `tests/autoUpdateInstallerFlow.test.ts` — win-unpacked swap 회귀 방지

---

## 2026-05-08: UI가 펼치기를 지원해도 manifest가 잘라내면 과거 내역은 안 보인다

### 증상
- 업데이트 모달에는 "이전 업데이트 내역 보기" UI가 있었지만, 실제 배포 manifest에는 최신 3개 release note만 들어갔다.
- 결과적으로 모달의 펼치기 기능이 있어도 사용자는 오래된 버전 내역을 볼 수 없었다.

### 근본 원인
- `UpdateCenterModal.tsx`는 `releaseNotes` 배열 전체를 펼칠 수 있게 만들었지만, `scripts/generate-manifest.js`가 `DEVLOG/update-notes.json`을 읽을 때 `.slice(0, 3)`으로 잘라냈다.
- UI 요구사항과 배포 데이터 생성 규칙을 같이 검토하지 않아 생긴 불일치다.

### 교훈
- 버전 모달처럼 manifest 데이터를 표시하는 UI를 바꿀 때는 `DEVLOG/update-notes.json` → `scripts/generate-manifest.js` → `dist/manifest.json` → renderer 표시까지 전체 파이프라인을 확인한다.
- `DEVLOG/update-notes.json`의 과거 항목은 앱에서 펼쳐 보는 사용자 기록이다. 삭제하지 말고, manifest 생성에서도 자르지 않는다.
- 자동 업데이트 관련 최신 운영 기준은 `DEVLOG/AUTO_UPDATE_OPERATIONS.md`를 우선한다. 옛 plan/spec의 directory swap 설명은 역사 기록이다.

### 적용 위치
- `scripts/generate-manifest.js` — releaseNotes 전체 이력 보존
- `tests/autoUpdateInstallerFlow.test.ts` — manifest 생성기가 releaseNotes를 최신 3개로 자르지 않는 회귀 테스트
- `DEVLOG/AUTO_UPDATE_OPERATIONS.md` — 현재 운영 기준 문서

---

## 2026-04-21: 통합 사이드바에서 "그룹 항목" 기능 누락

### 증상
- 씬 뷰 좌측 사이드바에서 파트를 우클릭했을 때, 개별 부서 모드에서는 되는데 전체 모드에서는 파트 메모가 안 뜨거나 일관되지 않음.

### 근본 원인
- 사이드바의 전체 모드는 `partId` 기준 그룹 행을 별도로 렌더링하고 있었는데, 이 그룹 행에는 `onContextMenu` 자체가 없었다.
- 파트 메모 로딩도 `현재 에피소드의 parts` 만 읽고 있어서, 사이드바에 보이는 다른 에피소드 파트 메모 상태와 어긋날 수 있었다.

### 교훈
- 개별 행과 그룹 행을 따로 렌더링할 때, "클릭/우클릭/배지/메모" 같은 상호작용을 한쪽에만 넣으면 전체 모드에서 조용히 기능이 빠진다.
- 사이드바처럼 여러 에피소드를 동시에 보여주는 UI 는 **선택된 항목 기준 로딩** 이 아니라 **현재 화면에 보이는 항목 기준 로딩** 으로 맞춰야 한다.
- 전체 모드의 그룹 항목에서 메모를 편집할 때는, 연결된 BG/ACT 파트들에 같은 메모를 같이 쓰는 정책이 가장 덜 놀랍다.

### 적용 위치
- `src/components/scenes/EpisodeTreeNav.tsx` — 그룹 파트에 우클릭/메모 표시 추가
- `src/views/ScenesView.tsx` — 파트 메모 타깃을 단일 sheetName 에서 다중 sheetNames 로 확장, 사이드바 표시 대상 전체 메모 로드
- `src/utils/partMemoHelpers.ts` — 그룹 파트 메모 합치기/동시 저장 헬퍼

---

## 2026-04-21: 큰 뷰 파일을 줄일 때는 "순수 규칙"과 "상태 오케스트레이션"을 먼저 분리

### 상황
- `ScenesView.tsx` 안에 통합 씬 계산, 파트 메모 로딩/저장, 상세 모달 동기화가 한 파일에 같이 들어 있어 읽기도 어렵고 수정 범위도 넓었다.

### 교훈
- 먼저 **순수 계산 규칙**을 유틸로 빼고 테스트로 고정한 뒤, 그 위에 **상태 훅**을 얹는 순서가 가장 안전하다.
- 이렇게 하면 구조는 정리되지만 사용자 동작은 그대로 유지할 수 있고, 회귀 테스트도 유틸 레벨에서 빠르게 돌릴 수 있다.
- 컴포넌트 파일에서 다른 컴포넌트 타입을 직접 끌어다 쓰기보다, 공용 타입/헬퍼 경계로 옮기는 편이 의존성이 덜 꼬인다.

### 적용 위치
- `src/utils/mergedSceneHelpers.ts` — 통합 씬 계산/상세 동기화 규칙 추가
- `src/utils/partMemoHelpers.ts` — 파트 메모 대상/표시 대상 계산 규칙 추가
- `src/hooks/useUnifiedScenes.ts` — 통합 씬 파생 상태 훅
- `src/hooks/usePartMemos.ts` — 파트 메모 로드/저장 훅

---

## 2026-04-21: 통합 뷰에서는 "표시용 ID" 와 "내부 고유 키"를 절대 같은 값으로 쓰지 말 것

### 증상
- 통합 씬 번호를 `a001` 같은 공통 번호로 정규화한 뒤, 같은 숫자를 가진 레거시 씬(`a001`, `v2a001`)이 한 뷰 안에 같이 있을 때 벌크 토글/선택/React key가 서로 덮였다.
- 공용 리비전은 부서 라벨 없이 저장해야 하는데, Supabase 쪽 `part_uuid` 역조회는 실제 부서 정보가 필요해 ACT-only 파트에서 실패할 수 있었다.

### 교훈
- 사용자가 보는 번호(`sceneId`)는 **표시용** 으로만 두고, 선택/맵/React key/벌크 동작은 반드시 별도 내부 키(`mergedKey`)를 써라.
- "공용 데이터" 와 "저장 경로를 찾기 위한 힌트" 는 분리하라. 공용 리비전이라도 DB의 part UUID 를 찾기 위한 `lookupDepartment` 는 따로 전달해야 한다.

### 적용 위치
- `src/utils/mergedSceneHelpers.ts` — `mergedKey` 추가, 벌크 토글/상세 동기화에 내부 키 사용
- `src/views/ScenesView.tsx`, `src/components/scenes/UnifiedSceneCard.tsx`, `src/components/scenes/UnifiedSceneSheetView.tsx` — 선택/라쏘/React key를 `mergedKey` 기준으로 전환
- `src/services/revisionService.ts`, `electron/preload.ts`, `electron/main.ts`, `electron/supabase.ts`, `src/views/CompositingView.tsx` — 공용 리비전은 유지하면서 part UUID 역조회용 `lookupDepartment` 분리

---

## 2026-04-21: 씬번호 정규화 규칙은 병합/리비전/lookup 전부가 같은 헬퍼를 써야 한다

### 증상
- `ac001` 과 `a001` 을 같은 씬으로 보이게 하려고 끝자리 숫자만 보는 규칙을 여러 파일에 각각 넣었더니, `v2a001` 같은 버전형 ID 까지 `a001` 과 같은 씬으로 잘못 묶였다.
- 그 결과 전체 뷰 병합은 하나로 붙고, 리비전은 분리되거나, 반대로 이미지 fallback / 반대 부서 찾기에서 다른 씬을 잘못 집는 식으로 규칙이 서로 어긋났다.

### 교훈
- "같은 씬으로 취급할 수 있는 ID" 규칙은 한 곳에서만 정의하라.
- 그 규칙은 **숫자만 있는 ID**, **파트 접두사만 붙은 ID(`a001`, `ac001`)** 는 같은 씬으로 보고, **버전/별칭 접두사가 섞인 ID(`v2a001`)** 는 별도 씬으로 남겨야 한다.
- 표시용 씬번호, 전체 뷰 병합, 반대 부서 lookup, 공용 리비전 키가 서로 다른 정규화 규칙을 쓰면 같은 버그가 다른 형태로 반복된다.

### 적용 위치
- `src/utils/sceneIdKey.ts` — part-aware 씬 정규화/표시 ID 규칙 단일화
- `src/utils/mergedSceneHelpers.ts` — unmatched 병합과 통합 표시 ID 생성에 공용 규칙 사용
- `src/utils/revisionSceneKey.ts` — 리비전 키도 동일 규칙 재사용
- `src/views/ScenesView.tsx` — ACT 이미지 fallback, 반대 부서 씬 찾기 lookup 도 동일 규칙 사용

---

## 2026-05-23: 컴포지팅 대시보드 v1.30.0 시리즈 (PR 1~4)

### CSS 토큰 형태가 두 종류 섞여 있으면 함수 사용법이 갈린다

`--color-accent: 108 92 231` (RGB triplet) 과 `--part-a: #FF9F43` (full hex) 가 한 파일에 공존한다.
- triplet 은 `rgb(var(--color-accent) / 0.5)` 식 wrap 필요. 그냥 `var(--color-accent)` 은 invalid color.
- hex 는 `var(--part-a)` 그대로 color/border/color-mix() 슬롯에 사용 가능.
- 헬퍼(`partCssColor()`)를 두고 fallback 도 같은 형태(완성된 color 값)로 반환하게 통일. 코덱스가 이 함정을 3 라운드에 걸쳐 잡아냄.

### framer-motion `Reorder` 는 스크롤 컨테이너 안에서 측정값이 흔들린다

부모가 `overflow-y-auto` 면 Motion docs 가 unsupported 케이스로 명시. 스크롤 위치 변동 시 drag 좌표 drift.
- 대안: HTML5 native drag-drop (`draggable` + `onDragStart/Over/Drop`). edge auto-scroll 도 브라우저 기본.
- `splice(from, 1)` 후 `to` 인덱스 시프트 주의 — `from < to` 면 `to - 1` 로 조정.

### 모듈 스코프 캐시 + 리스너 패턴 — 여러 카드가 같은 partUuid 데이터를 공유

씬 카드 50개가 같은 partUuid 의 댓글 카운트를 보여줘야 할 때, 카드마다 fetch 하면 N 번 호출. 대신:
- 모듈 스코프 `Map<partUuid, Cache>` + `Map<partUuid, Set<listener>>`
- `fetchPartComments(partUuid)` 가 `shouldRefetch()` 로 dedupe (stale/error/done 상태 + 마지막 fetch 시각)
- 각 카드 hook 은 `useEffect` 안에서 listener 등록 + cleanup
- mutation 시 `invalidateCommentCountForPart()` 호출로 즉시 갱신, 또는 60s 주기 stale refresh + visibilitychange.

### 단일 lookup 출처 — 두 경로가 어긋나면 댓글이 가끔 안 불러와진다

`buildCardScenes(ep)` 가 한 번에 sheetName/partUuid/sceneIndex 를 다 계산해 `CardScene` 에 박는다.
상세 모달은 그 `CardScene` 의 필드만 읽고, 다시 `ep.parts` 를 들여다보지 않음 — 두 lookup 결과가 어긋날 여지 자체를 차단.

### useEffect deps 가 over-fire 하는 함정

- "EP 가 바뀔 때만 reset" 의도였지만 deps 에 `partGroups.map(...).join(',')` 추가하니 reorder 시에도 발화.
- partGroups 의 useMemo deps 가 episodeNumber 를 이미 포함하면, effect deps 는 `[episodeNumber]` 만으로 충분.
  closure 가 새 render 의 최신 partGroups 를 자동으로 본다.

### 낙관적 업데이트 + Realtime + Rollback 의 race

같은 씬에 두 사용자가 거의 동시에 다른 단계로 바꾸면:
1. 로컬 낙관적 업데이트 → Supabase 저장 시도
2. 그 사이 다른 사용자의 Realtime broadcast 가 도착 (더 최신 updatedAt)
3. 내 저장이 실패해서 rollback 시 — `prev` 로 덮으면 더 최신 Realtime 값을 잃음
**Fix**: rollback 전에 `current.updatedAt > prev.updatedAt` 비교. 더 최신이면 rollback skip.

또한 빠른 연속 클릭 시 응답이 out-of-order 도착 → 오래된 응답이 최신 값을 덮음:
**Fix**: 씬별 monotonic `sceneSeq` 카운터로 stale 응답 차단.

### update-notes 비개발자 톤 룰의 가치

`PostgREST`, `IPC`, `Tailwind` 같은 용어는 비개발자 매니저가 읽으면 무의미. "X 상황 → Y → Z" 시나리오로 풀어 쓰면
슬랙 그대로 공유 가능. 한솔 본인이 팀에 안내할 때 그대로 쓸 수 있어야 한다.
파일경로/컴포넌트명/IPC 채널명 노출 금지. PR 본문의 '📋 업데이트 요약' 섹션에도 같은 룰 적용.

### 코덱스 리뷰 루프의 실용성

PR #116 에서 12 라운드 (P1×3, P2×6, P3×2) 끝에 silent-done. Monitor 폴링으로 라운드 사이 idle 토큰 소모 거의 없음.
- 같은 P3 (`partCssColor` 폴백) 가 3 라운드에 걸쳐 다른 파일에서 다시 나옴 — 헬퍼 도입 후엔 호출처를 모두 한 번에 일관시킬 것.
- silent-done 신호: 새 코멘트 0 + 트리거 코멘트의 👀 반응 사라짐. 30분 응답 없으면 머지 게이트로 전환 OK.

### 적용 위치
- `src/utils/compositingLabels.ts` — `partCssColor()` 헬퍼 + `isCompositorForCompositing()` + `isCompletedStatus()`
- `src/views/compositing-dashboard/cardSceneHelpers.ts` — buildCardScenes 단일 lookup
- `src/views/compositing-dashboard/useCommentCount.ts` — 모듈 스코프 캐시 + listener 패턴 + stale refresh
- `src/views/compositing-dashboard/compositingActions.ts` — sequence guard + rollback skip
- `src/views/compositing-dashboard/timeline/TimelinePanel.tsx` — HTML5 native drag-drop

---

## 구현 계획의 "배선" 단계를 UI 재작성 중 누락 (2026-06-18, 리테이크 허브 2단계)

증상: `sideBarColorClass` 유틸 + index.css 4색 클래스 + node 테스트를 다 만들고 RevisionPanel 에 import 까지 했으나, 정작 카드 렌더에서 `sideBarColorClass(...)` 호출을 빠뜨려 좌측 4색 막대가 죽은 코드가 됨(계획 Step 2=import 는 했고 Step 4=배선을 건너뜀). `noUnusedLocals: false` 라 typecheck/build 모두 통과 → 6차원 심층 코드리뷰가 4회 중복으로 잡아냄.

교훈:
- 계획의 각 Step(특히 "기존 X 를 Y 로 교체")을 끝까지 추적. 유틸을 만들면 "import 했다"가 아니라 "호출처가 실제 렌더에 도달한다"까지 확인.
- 새 유틸/상수 추가 후 `grep` 으로 호출 0건(=import만 있고 미사용)이 아닌지 검증 — 배선 누락의 신호.
- UI 시각 요소는 typecheck 가 못 잡는다(noUnusedLocals=false, ESLint 빌드 미포함). 멀티에이전트 리뷰 또는 preview 로 별도 검증.
- 좋았던 패턴: 표현 컴포넌트를 store 비종속 props 기반으로 분리하면 카드/허브 양쪽 재사용 + 단위 테스트 + 리뷰가 쉬워진다.

---

## 2026-07-11: 승인 목업이 Git 밖에 있으면 구현 계획에서 시각 구조가 사라질 수 있다

### 증상

- 사용자가 승인한 배플레이그라운드 v3 목업에는 대형 게임 hero, 포인트 랭킹 레일, JBBJ 하우스 팀 챌린지가 있었지만 실제 구현은 중앙 추천 카드와 일반 카드 목록으로 축약됐다.
- 기능 이름과 이동 테스트는 모두 통과했지만 화면은 승인 목업과 크게 달랐다.

### 원인

- 최종 목업이 `.superpowers/` 아래에 있어 `.gitignore` 대상이었고 feature worktree와 구현 담당 에이전트가 원본을 보지 못했다.
- 구현 계획이 원본의 정보 계층·비율·아트·밀도를 명시하지 않고 문구 순서만 새로운 요구사항으로 고정했다.
- 테스트가 텍스트 존재만 확인하여 로컬 헤더, 2열 구조, hero, ranking rail 누락을 감지하지 못했다.

### 교훈

- 사용자가 승인한 최종 시각 목업은 구현 전에 반드시 Git이 추적하는 `docs/` 경로로 복사해 source of truth로 남긴다.
- UI 계획은 문구뿐 아니라 주요 영역, 열 비율, 정보 밀도, 전환 규칙, 반응형 붕괴 지점까지 acceptance criteria로 기록한다.
- 구현 후에는 현재 화면만 보는 것이 아니라 승인 목업과 1440·1024·390px 화면을 직접 나란히 비교한다.
- 구조 검증 테스트는 핵심 layout anchor와 상호작용 계약을 실행 가능한 형태로 확인하고, 텍스트 존재 테스트만으로 시각 완료를 판단하지 않는다.

---

## 2026-07-12: 비멱등 쓰기의 응답 유실은 단순 실패나 rollback으로 단정하면 안 된다

### 증상

- 관리자 이벤트 생성·삭제 RPC가 서버 반영 뒤 응답만 유실해도 renderer가 이전 snapshot으로 되돌리고 실패로 표시했다.
- 사용자가 같은 생성을 다시 누르면 중복 이벤트가 생길 수 있었고, UI의 거래정지는 직접 IPC/RPC 체결을 막지 못했다.

### 교훈

- request ID가 없는 비멱등 write는 자동 재시도하지 않는다. 실패 뒤 idempotent read 한 번으로 authoritative 상태를 확인해 의도한 변화가 이미 반영됐는지 판정한다.
- read까지 실패해 결과를 모르면 해당 write 종류를 잠그고, 성공한 reload 전에는 같은 작업을 다시 보내지 않는다. 오래된 reconcile은 session key와 load generation 양쪽으로 차단한다.
- domain 오류는 Electron IPC prefix가 붙어도 핵심 문구를 정규화해 보존한다. 가격 변경·거래정지를 일반 저장 실패로 덮지 않는다.
- UI 차단은 편의 기능일 뿐 신뢰 경계가 아니다. 거래정지처럼 체결 규칙인 조건은 Electron service와 DB RPC 양쪽에서 검사하고, idempotent replay 판정은 그 검사보다 먼저 유지한다.

---

## 2026-07-12: 멱등 키는 버튼 클릭이 아니라 하나의 거래 의도에 묶는다

### 증상

- 주문·포인트 이동 결과를 받지 못한 뒤 사용자가 다시 확인 버튼을 누르면 UI가 새 request ID를 만들었다.
- 서버가 첫 요청을 이미 반영한 상태라면 DB의 멱등 처리를 우회해 같은 거래가 두 번 체결될 수 있었다.

### 교훈

- 금액·주식 수량을 바꾸는 요청은 최초 확인 순간에 request ID, command fingerprint, 화면에 보여 준 가격·수량을 함께 동결한다.
- 결과가 불명확하면 새 요청을 만들지 않고 같은 command를 그대로 재전송한다. 다른 거래와 창 닫기는 동일 요청의 성공 또는 authoritative reload 전까지 잠근다.
- 가격 변경·거래정지처럼 서버가 명확히 거절한 경우에만 pending을 버리고 최신 정보로 새 확인 절차를 시작한다.
- 테스트는 단순히 UUID 호출 횟수만 세지 말고, 서버 반영 뒤 응답만 유실하는 fake gateway에서 재시도 request ID와 fingerprint가 같고 잔액·보유량이 정확히 한 번만 바뀌는지 검증한다.

---

## 2026-07-13: 장기 exact 시계열은 render 동기 계산과 현재 진행 봉을 분리한다

### 증상

- 600일 exact 일봉을 render-time `useMemo`에서 한 번에 계산해 화면이 약 11초 멈췄다.
- 과거 계산을 분 단위로 묶어 비동기화한 뒤에는 현재 일봉의 거래량이 최대 59초 늦었고, KST 자정 직후에는 전날 데이터가 오늘 일봉에 섞였다.

### 교훈

- 장기 exact 집계는 완료 일봉 cache를 재사용하면서 작은 단위로 yield하고, 최신 구간부터 점진 표시해 render thread의 긴 동기 차단을 피한다.
- 완료된 과거 일봉과 현재 진행 일봉을 분리한다. 과거는 progressive 계산하고 현재 일봉 하나만 실제 `nowMs`로 다시 계산해야 OHLCV 전체가 함께 갱신된다.
- UTC 일봉과 KST 화면 범위가 만나는 현재 봉의 시작은 `max(UTC day start, visible range start)`로 잘라 이전 KST 일자 데이터가 섞이지 않게 한다.
- 비동기 차트 결과는 요청 key와 함께 저장하고 현재 종목·기간·이벤트 key가 일치할 때만 표시해 이전 요청의 한 프레임 노출을 막는다.

### 추가 교훈 — 범위 경계·인과 key·모든 간격을 같은 계약으로 다룬다

- rolling 기간의 시작을 편의상 UTC 자정으로 내리면 첫 partial 일봉의 시가·저가·거래량에 요청 전 데이터가 섞인다. `첫 partial / 완료된 전체 일자 / 현재 partial`로 분할하고 세 구간의 합이 단일 exact builder와 `deepEqual`인지 고정한다.
- 과거 비동기 요청 key와 effect 입력에는 그 구간 종료 전 시작한 동일 종목 이벤트만 넣는다. 미래 이벤트 때문에 유효한 과거 결과를 숨기거나 다시 계산하지 않되, 과거 shock과 그 가격을 참조하는 halt 의존성은 보존한다.
- 일봉만 비동기화해도 주간 10분봉·월간 1시간봉은 render에서 수백 ms를 막을 수 있다. 모든 간격을 UTC 일자 단위로 yield·abort 가능하게 계산하고, 현재 partial 구간만 매초 동기로 갱신한다.

---

## 2026-08-25: 결합된 설정 저장과 응답 유실 정본화를 한 계약으로 설계한다

### 증상

- 캘린더 공개 범위와 멤버 교체를 별도 RPC로 저장해 첫 저장만 반영되는 부분 성공이 가능했다.
- 태그·캘린더 쓰기가 서버에 반영된 뒤 응답이나 후속 재조회만 실패하면 UI가 이전 draft를 복원하거나 다시 저장을 허용해, 삭제 부활·UUID 중복·캘린더 중복 생성 위험이 생겼다.
- 저장 중 팝오버를 닫고 다시 열면 컴포넌트 로컬 `saving` 상태가 사라져 같은 전체 목록 쓰기가 겹칠 수 있었다.

### 교훈

- 함께 성립해야 하는 설정과 멤버 변경은 DB의 한 트랜잭션·한 RPC에서 검증하고 적용한다. renderer 보상 호출로 원자성을 흉내 내지 않는다.
- persistence 성공 여부와 canonical refresh 성공 여부를 별도 상태로 다룬다. 저장 성공+재조회 실패는 재저장을 허용하지 않고, 저장 응답 유실+재조회 성공은 정본이 사용자의 의도와 일치하는지 확인한 뒤에만 성공으로 채택한다.
- 결과를 확정할 수 없으면 제출 draft와 필요한 재조회 강도를 보존하고 mutation을 잠근다. 더 약한 후속 metadata 재조회가 미해결 event 재조회 의무를 지우면 안 된다.
- 비동기 쓰기 잠금과 reconciliation 상태는 닫기·재마운트로 사라지는 컴포넌트 로컬 state에만 두지 않는다. 모듈 범위 불변 snapshot과 구독 또는 동등한 생명주기 경계를 사용한다.
- 테스트는 `commit 후 응답 유실`, `저장 성공 후 reload 실패`, `둘 다 실패`, `저장 중 닫기→재열기`, `후속 더 약한 저장`을 각각 분리해 실제 재시도 가능 여부와 canonical 수렴을 검증한다.

---

## 2026-08-25: 실시간 invalidation과 낙관적 메타데이터의 신뢰 경계를 분리한다

### 증상

- Supabase Realtime 행 payload를 renderer까지 그대로 전달하면 정본 재조회 전에 권한 없는 일정 제목·메모가 프로세스 경계를 넘을 수 있었다.
- 캘린더 설정을 한 번만 낙관 반영하면 동시 `loadAll()`이나 A→B→A 계정 전환이 임시 상태를 덮고, 삭제 중에는 설정 모달이 정본 확인 전에 닫힐 수 있었다.
- preview 일정 쓰기가 존재하지 않거나 삭제된 태그 ID를 허용해 실제 DB의 UUID·FK 계약과 달랐다.

### 교훈

- Realtime은 신뢰할 수 없는 행 전달 통로가 아니라 `{ table, eventType }` 수준의 row-free invalidation 신호로만 쓴다. renderer는 현재 actor를 다시 검증하는 canonical IPC로 데이터를 재조회한다.
- 낙관적 메타데이터는 actor와 mutation token에 묶인 overlay/tombstone으로 보존하고, 정본 snapshot과 분리한다. 동시 refresh 뒤에는 overlay를 재적용하고, 계정 전환 중 오래된 완료는 다른 actor 상태를 검증하거나 닫지 못하게 한다.
- metadata freshness와 event-row freshness를 별도로 판정한다. 정본 메타데이터가 새로 왔다면 event 재조회 실패와 무관하게 commit 여부를 판정할 수 있어야 한다.
- preview/mock도 실제 쓰기와 같은 UUID·FK 검증을 mutation 전에 수행하고, 실패 전후 전체 상태가 동일한지 테스트한다.

---

## 2026-08-25: 일정 정체성과 현재 저장 가능 여부를 저장 직전에 다시 확인한다

### 증상

- Google 인증이 풀린 뒤 대체할 편집 가능 캘린더가 없는데도 이전 Google 선택값이 남아 저장 버튼과 submit 경로가 열릴 수 있었다.
- B flow 일정이 다른 캘린더로 이동하면 `sourceCalendarId`가 바뀌므로, 이를 일정 정체성에 포함하면 같은 UUID의 정본 행을 놓쳤다. 반대로 ID만 비교하면 Google·legacy 등 다른 저장소의 같은 ID 행을 잘못 채택할 수 있었다.
- 실시간 갱신 경로만 정체성 helper를 쓰고 드래그·상세·빠른 편집 후 정본화가 ID만 비교하면 같은 결함이 다른 경로에서 다시 나타났다.

### 교훈

- 저장 대상의 가용성은 선택 effect뿐 아니라 버튼 활성화와 실제 submit 경계에서 모두 다시 확인한다. 인증·권한 변경 뒤 fallback이 없으면 stale 선택을 즉시 비운다.
- canonical B flow 일정의 불변 identity는 저장소 namespace와 일정 UUID다. 캘린더 ID처럼 이동 가능한 속성은 identity에 넣지 않는다.
- 같은 raw UUID가 다른 저장소에 존재할 수 있으므로 Google·legacy·vacation은 source namespace를 유지한다.
- 정본화 helper는 실시간 알림, 드래그, 상세 편집, 빠른 편집, 연결된 할일 역동기화까지 모든 소비 경로에 동일하게 적용하고, 비동기 요청 시작 전 identity snapshot을 보존한다.

---

## 2026-08-25: 전체 목록 낙관 반영은 정본·projection·응답 유실 상태를 분리한다

### 증상

- 태그 팝오버의 로컬 draft만 먼저 바꾸면 상단 TagBar와 일정 필터·표시는 저장과 재조회가 끝날 때까지 이전 값을 유지했다.
- full-list 저장은 응답만 유실돼도 실제 반영 여부가 불명확하며, 정본 재조회 전 다음 전체 목록 쓰기를 허용하면 다른 관리자의 변경을 덮을 수 있었다.
- 새 태그의 임시 ID나 삭제된 태그의 stale UUID가 일정 작성·편집과 로컬 필터 설정으로 흘러갈 수 있었다.

### 교훈

- 공유 소비자가 읽는 store에 actor+token overlay를 먼저 반영하되, raw canonical snapshot과 projected 목록은 별도로 보존한다. 동시 재조회는 raw 정본을 갱신한 뒤 overlay를 다시 적용한다.
- full-list 저장 결과는 `반영 확인 / 정확한 미반영 / 판정 불가`로 나누고, 판정 불가 또는 저장 성공 뒤 재조회 실패에서는 fresh canonical 확인 전 다음 쓰기를 잠근다.
- 사용자별 draft·overlay는 격리하지만 전역 태그 테이블의 in-flight/reconciliation 쓰기 잠금은 모든 사용자에게 적용한다. 모든 await 뒤에는 시작 actor와 token을 다시 확인한다.
- 생성용 임시 ID는 명시적 prefix로 구분하고 IPC, 일정 FK, localStorage에 보내지 않는다. 서버 응답이 준 실제 UUID로 같은 overlay를 교체한다.
- 삭제 overlay는 tombstone으로 stale event tag를 즉시 `태그 없음`처럼 표시하되, 빈 태그 배열이 단순 로드 실패일 수도 있으므로 raw canonical freshness나 정확한 tombstone 없이 기존 tagId를 지우지 않는다.

---

## 2026-08-25: 공급자 로컬 ID는 모든 일정 경로에서 source namespace와 함께 보존한다

### 증상

- 서로 다른 Google 캘린더나 B flow 일정이 같은 raw ID를 쓰면 캐시 병합이 한 행을 지우고, 편집·삭제가 먼저 찾은 다른 저장소 행으로 향할 수 있었다.
- 화면의 React key만 source-aware로 바꿔도 동기화, 드래그, 상세 패널, 검색, 위젯, 재시도·롤백이 ID만 비교하면 같은 오배선이 다른 경로에서 재발했다.
- 같은 raw ID의 privacy migration 둘이 겹칠 때 단일 active lease와 raw alias 하나만 유지하면, 먼저 끝난 작업이 아직 진행 중인 다른 작업의 대기·별칭을 지울 수 있었다.

### 교훈

- 공급자 로컬 ID는 단독 정체성이 아니다. Google은 calendar ID, legacy는 저장소 표식, canonical B flow는 이동 가능한 calendar ID를 제외한 B flow namespace와 UUID를 함께 사용한다.
- 하나의 composite identity helper를 캐시 dedupe, full·incremental sync, React key·선택, 드래그 ghost, mutation resolve, optimistic update, retry, rollback에 동일하게 적용한다.
- target identity가 없는 legacy 호출은 후보가 정확히 하나일 때만 진행하고, 여러 namespace가 같은 raw ID를 공유하면 fail closed한다.
- migration alias와 intent mutex도 source-aware로 유지한다. raw follower는 관련된 모든 active lease가 끝날 때까지 기다리고, 하나라도 결과가 불명확하면 다른 replacement를 추측하지 않고 실패해야 한다.
- 회귀 테스트는 같은 ID의 Google A·Google B·B flow를 동시에 두고 full/partial/incremental sync, exact edit/delete, 실패 rollback, 겹친 migration의 staggered completion, 모든 UI consumer key·선택을 함께 검증한다.

---

## 2026-08-26: 파생된 표시 문구와 저장 필수값을 분리한다

### 증상

- 에피소드·파트·씬 연결 대상을 고르지 않아도 `에피소드 선택...` 같은 자동 제목이 비어 있지 않아 만들기 버튼과 submit 경로가 열렸다.
- 불완전한 연결 일정은 재조회 때 `custom` 또는 더 낮은 연결 유형으로 바뀌면서 placeholder 제목만 남을 수 있었다.

### 교훈

- 자동 제목·placeholder는 표시 상태일 뿐 저장 완결성의 증거로 사용하지 않는다.
- 연결형 일정은 현재 episode → part → scene 목록의 실제 membership을 단계별로 검증하고, 버튼 활성화와 submit handler가 동일한 gate를 재사용한다.
- truthy ID만 확인하지 말고 옵션 목록이 갱신되어 stale 선택이 사라진 경우도 저장 직전에 차단한다.

---

## 2026-08-26: Realtime 재연결은 이벤트 재생이 아니라 정본 재조회 경계다

### 증상

- Realtime이 끊긴 동안 멤버 권한이 회수되거나 비공개 일정이 바뀌면, 재가입 뒤에도 누락된 `postgres_changes`는 자동 재생되지 않았다.
- 메인 화면의 일반 `loadData()`는 공유 캘린더 event cache를 갱신하지 않았고, 팝업 위젯은 재연결 상태 자체를 구독하지 않아 접근 불가 일정이 화면에 남을 수 있었다.
- 최초 join과 reconnect가 같은 `SUBSCRIBED` 문자열이라 renderer가 구독 횟수만으로 구분하면 초기 연결 실패나 SDK의 같은 채널 auto-rejoin을 놓칠 수 있었다.

### 교훈

- Realtime 상태의 정본인 구독 계층이 최초 join과 단절 뒤 join을 구분해 row-free metadata로 전달한다. 오류·타임아웃·종료 뒤 다음 `SUBSCRIBED` 한 번만 reconnect catch-up으로 소비한다.
- 재연결은 놓친 행을 추측하거나 replay로 간주하지 않고, 현재 actor 권한을 다시 검증하는 canonical `loadBflowEvents({ broadcast: false })`로 수렴시킨다.
- 메인 창과 팝업 창은 같은 coalescing queue를 사용해 burst는 한 번으로 합치고, 조회 중 새 신호만 직렬 재조회한다. 최초 연결의 기존 일반 로드는 유지하되 캘린더 추가 조회는 하지 않는다.
- 상태 IPC를 확장할 때 기존 문자열 첫 인자는 유지하고, 메인 창·모든 팝업·preload가 boolean reconnect metadata를 빠뜨리지 않는지 전송 경계 테스트로 고정한다.

---

## 2026-08-26: 캘린더 변경은 전용 갱신 경로와 실제 수신부를 함께 검증한다

### 증상

- 캘린더 테이블의 `data-change`가 일반 전체 새로고침 분기로 흘러, 일정 하나를 저장해도 앱 전체가 다시 불러와질 수 있었다.
- 송신부 주석에는 캘린더 변경 전달이 남아 있었지만, 수신부 실제 분기에 해당 소스가 빠져 비공개 일정 변경이 화면에 반영되지 않는 문제가 2026-08까지 잠복했다.

### 교훈

- 전체 새로고침 분기가 있는 앱에 새 테이블을 추가할 때는 같은 PR에서 `data-change` 제외 목록도 갱신해, 해당 데이터가 전용 재조회 경로만 타는지 확인한다.
- 실시간 전달을 추가하거나 고칠 때는 송신부 주석이나 이벤트 이름만 믿지 말고, 수신부가 해당 테이블·소스를 실제로 분기해 재조회하는지 mock/preview 테스트로 확인한다.

---

## 2026-08-27: 임시 일정 이관은 화면이 아니라 메인 프로세스가 끝까지 책임진다

### 증상

- 원본 일정 삭제가 확인되기 전에도 replacement를 보관할 수 있어 원본과 공개 replacement가 함께 남을 수 있었다.
- 로그인 전환·앱 종료·renderer 새로고침 사이에 continuation이 사라지면, 이미 만들어진 replacement를 정리할 주체가 없어질 수 있었다.
- 테스트 모드가 이관 상태만 흉내 내고 알림과 세션 전환 경계를 다르게 처리하면 실제 앱에서만 생기는 중복·노출 문제를 놓칠 수 있었다.

### 교훈

- replacement는 원본 삭제가 성공하거나 결과가 불확실해 보존해야 한다는 메인 판단이 난 뒤에만 보관한다. 그 전에는 exact target 삭제만 허용한다.
- 이관 receipt의 전환·종료·만료 정리는 renderer callback에 맡기지 않는다. 메인 프로세스가 작업 시작 전부터 추적하고, 세션 publish 전과 종료 drain 안에서 terminal 상태까지 직접 정리한다.
- preview/mock도 같은 provisional→source 결과→keep/delete 규칙과 수신자별 알림 흐름을 행동 테스트로 고정한다.

## 2026-09-05: 간트 빠른 편집은 입력 전체를 하나의 변경으로 저장한다

- 빠른 편집 안의 색상 선택은 제목·메모·날짜와 같은 draft에 보관한다. 색상만 즉시 저장하며 메뉴를 닫으면 작성 중인 내용이 유실된다.
- 낙관적 revision 증가만으로 편집창을 닫지 않는다. 원격 수정은 저장 시 revision으로 검사하고, 실패한 초안은 남겨야 한다.
- 날짜축을 프로젝트별로 다시 계산할 때 현재 보던 날짜가 바뀌지 않도록 원점과 스크롤을 보정한다. 시간 일정·그룹·연결선은 같은 좌표 계산을 사용한다.
- 시각적 시안의 별도 tooltip 대신 앱의 공통 glassStyle, 커서 추종, 지연·취소 동작을 확인한다.

## 2026-09-05: 생성 대상은 화면 선택과 같은 상태를 사용한다

- 간트 선택 프로젝트와 생성용 드롭다운을 별도 상태로 두면 다른 프로젝트에 작업을 만들 수 있다. 추가 대상은 같은 선택 상태를 사용하고 그룹의 자식/작업의 다음 형제를 명시적으로 결정한다.
- 저장 중 잠금은 편집 권한과 구분한다. pending 때문에 선택 목록을 지우거나 보기 전용 안내로 바꾸지 않는다.
- 기존 엔티티 수정은 배열의 기존 자리를 교체한다. filter+push는 저장할 때마다 프로젝트/폴더 순서를 바꾼다.
- 그룹 기간은 실제 하위 작업으로 계산하며 빈 그룹에 기본 작업 기간을 보여주지 않는다.

## 2026-09-05: anon 키 앱의 권한 모델은 서버가 검증하는 세션 없이는 무의미하다

- 호출자가 `p_actor_id` 를 보내는 RPC 는 anon 키만 있으면 누구든 다른 사람 행세를 할 수 있다. 소유자/편집자/보기 같은 ACL 을 새로 도입할 때는 서버가 발급·검증하는 세션 토큰(`app_login` → `gantt_session_*`)으로 신원을 확정하고, 테이블과 내부 함수는 anon 에서 완전히 회수한다.
- 세션 토큰이 있어도 `users.password` 를 anon 이 읽을 수 있으면 "비밀번호 읽기 → 로그인 → 토큰" 으로 우회된다. 컬럼 권한 축소는 `select *` 클라이언트를 통째로 깨므로(Supabase 문서 명시) 배포 순서(앱 먼저 → DB 나중)를 마이그레이션 파일 머리에 적고, 앱의 `users` 조회는 명시 컬럼으로 바꿔 둔다.
- 이 프로젝트의 default privileges 는 새 테이블/함수에 anon·authenticated EXECUTE/CRUD 를 자동 부여한다. 내부 전용 객체는 만든 직후 `REVOKE ... FROM PUBLIC, anon, authenticated` 를 명시한다.
- 로그인 실패를 `RAISE EXCEPTION` 으로 끝내면 실패 횟수 기록이 같은 트랜잭션과 함께 롤백된다. 인증 실패는 `{ok:false}` 반환값으로 돌려 잠금 카운터가 커밋되게 한다.
- 행 내용을 anon 구독자에게 흘리지 않으려면 테이블을 Realtime publication 에 넣지 말고, statement 트리거에서 `realtime.send(...)` 로 "변경됐다" 신호만 공개 채널에 보낸다. 앱은 신호를 받고 RPC 로 다시 읽는다.
- 라이브 SQL 검증은 마이그레이션 + smoke 를 `BEGIN … ROLLBACK` 한 배치로 먼저 돌린 뒤 적용하고, 적용 후 같은 smoke 를 다시 돌린다. 검증용 사용자는 트랜잭션 안에서만 만든다.


### 2026-09-06: 간트의 저장 검증과 실제 사용 흐름은 따로 확인

- 완료 직후 기본 필터에서 숨기고 상세까지 닫으면 삭제로 오해한다. 기본 전체 보기에서 완료 상태를 표시하고 명시적 필터로만 숨긴다.
- 폴더는 프로젝트 묶음과 공유 범위, 그룹은 프로젝트 내부 작업 묶음이다. 생성·상세·삭제 화면에서 이 차이를 설명한다.
- 프로젝트 다시 열기는 개별 작업의 완료·진행률 초기화와 분리한다. 그룹 표시와 버튼은 같은 하위 작업 상태를 사용한다.
- 손 커서는 실제 이동 가능한 곳에만 사용한다. 화면 이동 드래그는 데이터 저장·작업 생성을 일으키지 않는지 마우스로 확인한다.


### 2026-09-06: 자동 저장과 드래그는 클릭 이후의 입력까지 보호한다

- 입력 blur 직후 추가 버튼이 비활성화되면 첫 클릭이 사라진다. 자체 저장 중인 초안은 flush를 기다린 뒤 원래 클릭을 이어서 처리한다.
- 저장 대기 중 상세 선택이나 같은 상세의 입력이 바뀔 수 있다. 최종 선택 직전에도 초안 guard와 선택·계정 세대를 다시 확인한다.
- 트리와 차트는 정렬값이 같을 때도 같은 안정 순서를 사용한다. 선택창 높이는 명목 최대 높이가 아니라 실제 남은 화면 공간으로 제한한다.
- 프로젝트 간 이동은 두 프로젝트와 공유 폴더 revision을 한 트랜잭션으로 검사한다. 실패·재시도·실행 취소에서 어느 한쪽만 반영되어서는 안 된다.

### 2026-09-06: 표시 정보도 정본 경계를 따른다

- 연결 일정의 색은 캘린더 색으로 덮어쓰지 말고 작업→그룹→프로젝트 상속 결과를 main·preview·renderer·실패 복구에서 같은 규칙으로 유지한다.
- 보기 전환은 별도 인덱스만 바꾸지 말고 사용자가 보고 있던 기준 날짜를 함께 전달한다.
- 0분 마일스톤의 최소 표시 높이는 화면에만 적용하고, 저장값이나 크기 조절에 가짜 기간을 만들지 않는다.
- 밝은 태그 색은 테두리·배경으로 남기고 작은 본문 글자는 테마 잉크로 읽기 쉽게 한다. 부모 팝업의 바깥 클릭 판단에는 포털 메뉴 영역도 포함한다.

### 2026-09-06: 간트 탐색과 상세 정보는 작업 공간을 차지하지 않게 분리한다

- 사이드바 트리의 접힘은 탐색 상태이고 차트의 접힘은 작업 표시 상태다. 서로 별도 저장하고 생성·이동 결과를 보여줄 때도 사이드바를 임의로 펼치지 않는다.
- 종류·상위 위치·성공 메시지를 상시 늘어놓으면 일정이 보이는 공간이 줄어든다. 상시는 이름·진행·필수 조작에 집중하고 긴 메모는 끝까지 읽을 수 있는 호버로 제공한다.
- 입력과 공용 드롭다운에 서로 다른 글자 배율을 적용하면 상세창의 폰트가 불균형해진다. 실제 앱의 사용자 글자 설정을 함께 반영하며 긴 제목과 낮은 창에서 확인한다.

### 2026-09-07: 간트 막대의 이름 배치는 현재 화면 좌표를 따른다

- 날짜 원점에서의 x 좌표만으로 이름을 막대 앞에 둘지 판단하면 전체 일정 맞춤이나 가로 이동 뒤 이름이 화면 왼쪽으로 잘릴 수 있다. 현재 스크롤과 보이는 날짜 영역의 여백을 함께 계산한다.
- 그룹 일정 이동은 렌더링된 행 목록이 아니라 정본의 모든 후손을 대상으로 저장한다. 접힌 항목과 완료 항목도 같은 날짜 차이를 적용하고, 자동 일정 전환은 한 번 확인한다.
- 진행률 효과는 증가 때만 짧게 재생하며 입력 요소를 다시 만들지 않는다. 완료는 숨김·삭제와 별도 상태로 분명히 표시한다.

### 2026-09-07: 저장과 알림 준비를 분리하고 IPC 수신 준비를 확인한다

- 리테이크 저장 전에 필요한 것은 인증된 사용자와 세션의 고정이다. Slack용 사용자 정보 조회가 실패했다는 이유로 본문 저장까지 막지 않는다. 전송용 최신 역할·Slack 정보 조회 실패는 저장 후 알림 결과로 보고한다.
- Electron 창이 존재하거나 로딩을 마쳤다고 renderer의 React 수신 효과까지 준비된 것은 아니다. 딥링크는 실제 리스너 설치 확인을 받은 뒤 전달하고, 새로고침 중에는 보관한다. Windows의 second-instance와 파일 fallback이 같은 실행을 중복 전달할 수 있으므로 실행 ID로 중복만 제거하고 같은 URL의 새 실행은 허용한다.
- 본문 저장 뒤 실행하는 외부 알림도 저장 IPC에서 기다리면 화면 반영을 지연한다. 저장 응답은 즉시 반환하고 알림 결과는 현재 발신자에게 별도로 전달한다.
- 메인 위젯의 최초 데이터 조회는 연결 모드와 로컬 모드 모두 준비한다. 서버 알림 보충 조회의 연결 조건으로 로컬 저장소 초기화까지 건너뛰지 않는다.
- 정확한 항목 바로가기는 캐시의 위치로 먼저 이동하지 않는다. 조회 중 요청과 검증 완료 대상을 분리해야 이미 열린 화면이 요청을 미리 소비하지 않으며, 같은 ID 재요청도 순번으로 구분한다. 단건 검증이 성공한 요청은 전체 목록 조회가 실패해도 열 수 있어야 한다. 진행 중인 정상 목록 조회는 보존하고, 조회가 끝난 뒤 검증된 대상을 반영해 목록 누락과 오래된 대상 덮어쓰기를 막는다.
- 목록의 작은 배지를 카드별 전체 댓글 조회로 구현하면 읽음 처리 한 번에도 조회가 증폭된다. 경량 요약을 묶어서 읽고 댓글 변경과 읽음 상태 변경을 분리하며, DB의 기본 행 제한을 넘는 경우도 검증한다.
- DB 전체 조회 결과에서 ID를 찾지 못했다고 바로 삭제로 판단하면 서버의 기본 행 제한에 잘린 항목을 오판한다. 정확한 대상은 ID 단건 조회를 사용하고 리테이크·세트·댓글·읽음 기록처럼 연결된 전체 목록은 모두 빈 페이지가 반환될 때까지 읽으며, 서버 제한이 요청 개수보다 낮아도 중단하지 않는다. 네트워크 실패와 실제 없음은 구분한다.
- 배치 캐시는 조회 대상을 dirty 목록에서 꺼낸 뒤 실패했을 때 복구 경로가 필요하다. 요약과 읽음 상태 각각에 독립된 재시도를 두고, 활성·최신 대상만 제한된 횟수로 다시 요청하며 화면·계정 전환 이후에는 취소한다.
- DB 요청 성공과 실제 행 수정 성공을 구분한다. 사전 조회 뒤 삭제될 수 있으므로 update 결과의 affected 여부를 renderer까지 전달하고, 미갱신이면 낙관적 상태를 롤백하며 완료 알림을 보내지 않는다.
- 재시도 테스트는 mock의 throw만 확인하지 말고 실제 persistence에서 오류가 helper까지 전달되는지 연결해 확인한다. 하위 서비스가 오류를 빈 결과로 바꾸면 상위 재시도는 실행되지 않으므로 기존 fallback과 엄격한 조회 계약을 분리한다.
- 로그인 대기 중 링크 ID 보존과 검증된 대상 snapshot 보존은 다르다. 계정·연결 전환은 동기 경계에서 검증을 무효화하고 새 요청 순번으로 재조회하며, 늦은 화면 효과도 현재 요청과 일치할 때만 소비한다.

## 2026-09-07: 로그인 오류를 계정 삭제 문제로 바꾸지 않는다

- PC 버전을 사용자가 확인할 수 없어도 코드로 재현 가능한 공통 예방 조치는 진행할 수 있다. 단, 해당 PC의 원인 확정·실제 업데이트 성공과 혼동하지 않는다. 로그인 화면 버전 버튼은 v1.117.1 이후 기능이므로 구버전에도 보인다고 안내하지 않는다.
- 서버를 확인하지 못한 새 로그인은 사용자 명단이나 저장된 옛 비밀번호로 성공·미등록·비밀번호 오류를 결정하지 않는다. 오프라인 로그인 폐지는 사용자 승인을 받은 뒤 적용하며, 기존 계정·설정 파일을 정리하거나 초기화하는 작업과 분리한다.

- “등록되지 않은 사용자”가 표시된다는 신고는 먼저 정확한 오류 문구·설치 버전·원격 조회 결과를 확인한다. 목록에 원치 않는 사용자가 보인다는 뜻으로 단정하지 않는다.
- 초기 비밀번호와 다르다는 사실만으로 계정이 잘못되었다고 판단하지 않는다. 등록 여부·서버 연결 실패·비밀번호 불일치는 분리해서 검증한다.
- 로그인 복구를 위해 계정을 삭제하거나 재생성하지 않는다. 삭제가 정말 필요하면 대상·작업 기록에 미치는 영향·복구 방법을 설명하고 별도 확인을 받는다.
- 컬럼 권한 강화 후 구버전 `select *`는 실패할 수 있다. 앱 업데이트와 로그인 전 복구 경로를 확인하고, 불완전한 로컬 목록으로 미등록을 확정하지 않는다.
- UI 테스트의 별도 성공 stub은 실제 preview API의 누락을 가릴 수 있다. 실제 설치된 mock을 통해 준비·적용·완료까지 검증하며, 앱 종료가 없는 preview에서 무한 loading 알림이 남지 않게 한다.
- 알림 본문에 사용자가 입력한 `G:\\...` 경로를 포함할 때는 평문 `<p>`로 렌더하지 말고 공용 `PathLinkifiedText`/`PathBadge` 경로를 사용한다. 클릭 가능한 경로는 미리보기 길이로 자르면 잘린 주소가 열리므로 원문을 보존하고 CSS로만 표시 길이를 제어한다.
- 같은 리테이크 완료 메모도 알림 목록, 씬 상세 카드, 리테이크 허브, 컴포지팅 우측 상세처럼 렌더링 표면이 여러 개다. 한 화면만 고치고 완료하지 말고 동일 데이터가 보이는 실제 신고 화면을 렌더 테스트에 포함한다.

### 2026-09-17: 캘린더 가져오기에서 컨테이너와 일정 복사를 구분한다

- 공유 캘린더를 간트로 가져온다는 요청을 일정 몇 건의 독립 복사로 좁혀 해석하지 않는다. 캘린더 자체의 폴더·프로젝트 대응, 소유자, 공유 대상, 보기·편집 권한 유지와 이후 자동 연동 여부를 함께 확인한다.
- 원본 연동은 일정뿐 아니라 공유 인원 변경·접근 회수·팀 신규 인원까지 같은 원본 권한을 따르게 한다. 기존에 개별 복사한 항목을 임의로 자동 연동 대상으로 전환하지 않는다.

### 2026-09-14: 워크트리 안의 node_modules junction 은 지우기 전에 링크부터 끊는다

- `git worktree remove --force`·`rm -rf`·`Remove-Item -Recurse` 는 Windows junction 을 실제 디렉터리처럼 따라 들어가 **대상(다른 워크트리의 node_modules) 내용을 지운다**. 검증 에이전트 워크트리를 지우다 공유 node_modules 의 `.bin`·`@`-scoped 패키지가 사라져 다른 워크트리의 `tsc` 가 통째로 실패했다. 반드시 `cmd /c rmdir "<워크트리>\node_modules"` 로 링크를 먼저 끊은 뒤 워크트리를 지운다(`cmd /c "dir /AL"` 로 junction 유무 확인).
- 워크트리에 node_modules 를 연결해 쓸 때는 `npm install`/`npm ci` 를 그 워크트리에서 실행하지 않는다(연결 대상이 지워진다). 손상되면 대상 워크트리에서 `npm ci` 로 복구한다.
- 서브에이전트에게 워크트리 격리 작업을 시킬 때는 "워크트리는 지우지 마라" 를 지시하고, 정리는 메인 세션이 위 순서로 한다.

### 2026-09-21: 카드 선택은 부모 연결과 화면 순서까지 확인한다

- 카드 내부 Shift 분기에 성공 callback을 주입하는 테스트만으로 실제 화면의 Shift 지원을 증명할 수 없다. 부모 JSX가 callback을 전달하는지와 실제 클릭 시 선택 개수·범위를 함께 확인한다.
- 범위 선택 앵커를 그룹 내부 배열 index로 기억하면 정렬·필터·다른 그룹 클릭에서 엉뚱한 범위를 선택한다. 안정된 씬 식별자로 기억하고 현재 화면의 표시 순서에서 위치를 다시 찾는다.

### 2026-10-02: 화면 전환이 버벅이면 '그리기'부터 의심하고 측정으로 확인한다

- 전환이 버벅인다는 신고에 스크립트 최적화부터 하지 않는다. 월 넘김 버벅임의 실제 원인은 JS 가 아니라 GPU 였다(0.8초 동안 GPU 바쁨 425ms, 대부분 같은 내용 재래스터). 운영 빌드를 로컬에서 띄우고 CDP 트레이스(CrGpuMain·RendererRasterWorker)와 rAF 프레임 간격으로 원인을 먼저 갈라낸다. 측정 하네스는 `?preview` mock 로그인 + 일정 주입 + 보기별 넘김을 자동으로 돌린다.
- **여러 개 반복되는 요소에 `backdrop-filter` 를 걸지 않는다.** 요소마다 합성 레이어·렌더 패스가 생겨, 부모가 움직이는 동안 매 프레임 다시 그린다. 숨은 요소(opacity 0, `blur(0)`)도 마찬가지다. 배경이 단색이면 흐림은 눈에 보이지 않는다(제거 전후 픽셀 차 평균 0.03). 일정 막대 흐림이 v1.127.4 까지 월 넘김 끊김의 주범이었다.
- framer-motion v10 에서 `x`·`y`·`scale` 같은 개별 값은 메인 스레드가 매 프레임 계산한다. 전환은 `transform` **문자열**로 넘겨 WAAPI(합성 스레드)로 돌리고, 끝값은 `transitionEnd: { transform: 'none' }` 으로 둔다(`translateY(0)` 이 남으면 fixed 자손의 기준 상자가 바뀐다).
- framer `layout` 은 크기가 바뀌는 요소를 scale 로 맞춰 안의 글자가 찌그러지고, 매 프레임 재래스터를 일으킨다. 크기가 바뀌는 목록 넘김은 줄 묶음 하나를 WAAPI 로 미끄러뜨리고(useStackFlip) 크기는 바로 바꾼다.
- `AnimatePresence` 의 나가는 자식은 마지막 렌더의 props 에 묶인다. 방향처럼 '지금' 값이 필요한 exit 은 `custom` + 함수형 variants 로 넘긴다.
- 기간을 넘길 때마다 정본 캐시가 같은 내용의 새 객체를 주면 화면 전체가 한 번 더 그려진다. 상태에 넣기 전에 내용이 같은 객체는 재사용한다(`reuseUnchangedCalendarEvents`).
- `scrollIntoView` 는 overflow:hidden 바깥 상자까지 움직인다. 사이드바 목록 맞춤은 가장 가까운 스크롤 상자 하나만 `scrollTo` 한다.

### 2026-10-03: 전역 전환 규칙은 특이도로 컴포넌트 움직임을 끈다 / '최소' 설정은 정보 표시를 지운다 / 재전송은 기준값을 앞당긴다

- `body.theme-ready button, … svg { transition: background-color … }` 같은 전역 전환 규칙(특이도 0,1,2)은 Tailwind `transition-transform`·`duration-*`(0,1,0)을 이겨, 버튼·아이콘의 회전·확대·페이드를 넉 달 동안 조용히 0초로 만들었다(v1.36.0~v1.127.5, 약 160곳). 전역 규칙은 `:where()` 로 특이도를 0 으로 낮추고, 새 움직임이 안 보이면 빌드된 화면에서 `getComputedStyle(el).transitionProperty` 부터 확인한다.
- 앱 안 '움직임: 최소'처럼 모든 애니메이션 길이를 0 으로 만드는 규칙은 '나타났다 사라지는' 정보 표시(팀원 변경 빛·이름표, 저장됨 칩, 되돌리기 남은 시간 등)를 첫 프레임에 끝내 버려 아예 안 보이게 한다. OS 동작 줄이기와 똑같이, 정보 표시는 움직임 없는 정적 대체 표시로 남긴다(전수 검사 테스트로 고정).
- 저장 자동 재전송에서 앞 클릭(A)의 저장이 넘겨받힌 뒤 성공하면, 뒤 클릭(B)의 되돌림 기준값을 A 가 실제로 쓴 값으로 앞당겨야 한다. 안 그러면 B 가 끝내 실패할 때 A 까지 되돌리고 서버에도 A 이전 값을 쓴다. 같은 칸 묶음의 요청은 차례로 보낸다.
- 재전송을 기다리는 동안 주기 받아오기가 옛 서버 값을 가져오면 내 값이 풀린다. '처음 값으로 돌아갔을 뿐'이면 내 값을 다시 얹고 계속 보내고(Last-Write-Wins), 제3의 값일 때만 멈춘다. 멈춤 안내는 원인을 짐작하지 않는다.
- 실시간 scenes UPDATE 는 '바뀐 칸'이 아니라 서버 행 전체를 싣는다(내 저장 일부의 메아리·팀원의 메모 수정에도 옛 단계 값이 실린다). 이름이 '실시간'이어도 행 전체 스냅샷이면 받아오기와 같은 다시 얹기 규칙을 거친다. 칸을 빼고 다시 보낼 때는 그 칸에서 파생된 값(완료 도장)도 다시 판단하고, 끝내 실패의 되돌림은 곁 값(완료 기록·단계·담당자 진행)도 지금 값이 내 것일 때만 넣는다. 종료 직전 정리처럼 '이 작업이 끝나면'을 기다리는 대기자는 넘겨받은 새 작업으로 옮긴다.
- 큰 작업을 여러 갈래 워크트리로 나눌 때는 기준 커밋에 갈래별 CSS 파일·테스트 폴더·import 를 미리 만들어 두면 '파일 끝에 덧붙이기' 충돌이 사라진다. 그래도 통합에서 '조용히 잘못 합쳐짐'(다른 갈래가 끼운 래퍼 때문에 CSS 선택자가 엉뚱한 요소를 가리킴, 두 갈래의 등장 애니메이션이 정렬 때 다시 돔)이 생기니, 병합마다 다른 갈래도 고친 파일의 diff 를 직접 읽고 화면에서 확인한다.
- 애니메이션·지연 뒤에 하는 삭제·읽음·정리는 **누른 순간의 대상만** 처리한다. 0.15초 옅어짐 뒤 '그때의 전체 목록'을 지우면 그 사이 실시간으로 온 알림이 보이지도 못하고 사라진다(코덱스 지적, v1.128.0).
- 저장을 확인하기 전에는 다른 창·서버에 '바뀌었다'고 알리지 않는다. 설정 저장이 예외를 삼키면 다른 창은 새 값을 쓰는데 다음 실행엔 옛 값이 돌아온다. 실패하면 방송하지 말고 이 창을 되돌리고 알린다.
- 지연·재전송 작업은 로그인 세션에 묶는다. 모듈 전역 대기 작업이 로그아웃 뒤에도 살아 있으면 다음 사람 세션 중에 앞사람 값·이름으로 저장된다. 세션이 바뀌면 모두 멈추고, 다시 보낼 때는 그 사이 남이 바꾼 곁 값(차수·완료 기록·담당자 진행)을 덮지 않는다.
- 워크트리 여러 개가 node_modules junction 을 공유할 때 Vite dev 서버를 동시에 띄우면 `node_modules/.vite` 캐시가 겹친다. 갈래마다 `cacheDir` 을 따로 준다(scratch 의 lane-dev.mjs 방식).

### 2026-10-06: gitignore 된 빌드 재료는 워크트리에 없다 — 빠지면 빌드가 멈추게 한다

- 휴가 연동 토큰은 `.env.local`(gitignore)에서 읽어 번들에 넣는데, 이 파일은 메인 체크아웃에만 있다. 워크트리에서 만든 배포 빌드(v1.127.5·v1.128.0)는 토큰이 빈 문자열로 들어갔고, 팀 PC 의 휴가 연동이 '인증 토큰이 유효하지 않습니다'로 끊겼다. 타입 검사·테스트·빌드·배포 검증(해시·버전)은 전부 통과했다.
- **없어도 빌드가 통과하는 재료는 언젠가 빠진 채로 나간다.** "비어 있으면 폴백하므로 빌드는 실패하지 않는다"는 개발 빌드에만 맞는 말이다. 배포 빌드는 꼭 있어야 하는 재료가 없으면 시작할 때 멈추고(`node scripts/vacation-token.cjs`), 끝날 때 결과물에 실제로 들어갔는지 확인한 뒤에만 배포 신호(`manifest.json`)를 쓴다.
- 빌드 폴더가 바뀌면(메인 체크아웃 → 워크트리) 커밋되지 않은 파일(`.env*`, 자격 증명, 로컬 설정)이 따라오지 않는다. 워크트리의 `.git` 파일 → `commondir` 로 메인 체크아웃을 찾아 거기서 읽는다. 재료를 찾는 규칙은 한 파일에 두고 빌드 설정과 배포 전 확인이 같이 쓴다 — 둘이 따로 읽으면 "확인은 통과했는데 묶음엔 없는" 틈이 생긴다.
- 배포 검증에 "버전·해시가 맞는다"만 있으면 내용이 빠진 빌드를 못 잡는다. 꼭 들어가야 하는 것은 결과물에서 직접 찾는다(이번엔 묶음 안의 토큰 문자열). 비밀 값은 확인 과정에서도 출력하지 않는다 — '있다/없다'와 출처만 말한다.
- 셸 한 줄(`node -e "…"`)에 정규식·역슬래시를 넣으면 따옴표 처리로 깨진다(이번에도 한 번 깨졌다). 확인 스크립트는 파일로 쓴다.

### 2026-10-06: 화면 검증은 앱과 같은 엔진으로 한다 — PC 의 Chrome 은 앱이 아니다

- v1.128.0 에서 캐릭터 현황판 카드 그림이 앱에서만 통째로 사라졌다(카드에 이름·진행 표시만 남음). 미리보기를 PC 의 Chrome(153)으로만 확인했는데, 앱은 Electron 33 = **Chromium 130** 이다. 같은 빌드를 두 엔진으로 열어 상자 크기를 재 보니 그림 칸이 Chrome 192×256, 앱 엔진 0×0 이었다.
- 갈린 지점: Chromium 130 은 `<button>` 의 기본 `align-items` 가 `flex-start`, 새 Chrome 은 `normal`(늘림)이다. `<button class="flex flex-col">` 안의 자식은 앱에서 가로로 늘어나지 않는다. 그동안은 흐름 안의 `<img>` 가 칸의 폭을 만들어 줘서 티가 안 났고, 그림을 겹친 층(`absolute`)으로 바꾸자 내용 폭이 0 이 되어 `aspect-ratio` 칸이 통째로 접혔다.
- **button 이 flex 컨테이너일 때 자식의 폭을 기본값에 맡기지 않는다.** 폭이 필요한 자식에는 `w-full`(또는 루트에 `items-stretch`)을 직접 준다. 흐름 안 내용을 `absolute` 로 빼는 변경은 "이 칸의 크기를 지금 누가 만들고 있나"를 먼저 확인한다 — 내용이 만들고 있었다면 칸이 접힌다.
- 검증 도구가 실제 실행 환경과 같은지부터 확인한다. 엔진 버전은 `process.versions.chrome`(Electron) / `navigator.userAgent`. 앱 엔진으로 미리보기를 여는 법: `npm run dev:renderer` 후 `npm run preview:electron`(`scripts/preview-electron.cjs`, `BFLOW_PREVIEW_DEBUG_PORT` 로 자동 조작 도구를 붙일 수 있다).
- 엔진 차이를 한 번에 훑는 법: 같은 빌드를 두 엔진으로 열고 화면마다 모든 요소의 크기를 적어 비교하되, **부모 크기는 같은데 자기 크기만 다른 요소**만 뽑으면 차이가 시작되는 곳만 남는다. v1.128.0 을 18개 화면 상태로 훑었을 때 새로 생긴 차이는 캐릭터 카드 하나였고, 컴포지팅 카드·에피소드 에셋 칩의 `justify-between` 줄이 앱에서 늘어나지 않는 것은 그 전부터 있던 차이였다(같은 원인, 별도 정리 대상).
- JS·CSS 기능 자체가 엔진보다 새것인지도 본다(이번엔 해당 없음 — `structuredClone`·`.at()`·`color-mix()`·`@starting-style` 모두 130 에서 지원). 문법은 빌드가 낮춰 주지만 API 와 CSS 기본값은 낮춰 주지 않는다.
- Electron 을 스크립트로 띄울 때 주소·포트를 명령줄 인자로 넘기면(`electron main.js about:blank 9391`) 스크립트를 실행하지도 않고 -1 로 꺼졌다. 환경변수로 넘긴다.
- (같은 날, 휴가 토큰) `.env` 를 직접 읽는 코드는 vite(dotenv-expand)가 풀어서 읽는 꼴(`${VAR}`, `\"`, 여러 줄)을 흉내 내지 말고 거부한다. 글자 그대로 읽은 값이 묶음에 들어가면, 같은 규칙으로 읽는 확인 단계가 그 틀린 값을 서로 맞다고 해 준다(코덱스 지적). 확인 대상이 여러 곳이면 "있는 것만 확인"하지 않는다 — 없는 것을 건너뛰면 가장 중요한 것(설치 파일용 사본)이 빠진 채 통과한다.

### 2026-10-06: 창을 되살릴 때는 자리만이 아니라 크기도 그 화면에 맞춘다 — 그리고 실제 창으로 잰다

- 새 창(위젯·현황판·캘린더)의 기억한 자리·크기를 되살릴 때 자리만 화면 안으로 옮기고 크기는 그대로 줬다. 큰 모니터에서 쓰던 크기를 작은 화면(노트북·원격 접속)에서 되살리면 아래·오른쪽이 화면 밖으로 나가 내용과 크기 조절 모서리에 손이 닿지 않는다(코덱스 지적, v1.129.0). 크기를 먼저 그 화면의 작업 영역에 맞추고, 맞춘 크기로 자리를 민다 — `electron/widgetPopupBounds.ts`.
- Electron 33(Windows) 실측: **처음 여는 창**(자리 없이 크기만)은 엔진이 스스로 작업 영역에 맞춘다(2960×1692 요청 → 2560×1392). **`setBounds` 는 준 값을 그대로 받는다.** "처음 열 때 괜찮다"가 "되살릴 때도 괜찮다"를 뜻하지 않는다 — 두 길을 따로 잰다.
- 창은 주 화면에서 만들어진다. **배율(확대 비율)이 다른 모니터**로 `setBounds` 를 한 번만 주면 크기가 '대상 배율 ÷ 주 화면 배율'만큼 어긋난다(주 화면 150%·대상 100%: 600×500 → 400×333). 그 값이 다시 기억되면 열 때마다 줄어 최소 크기까지 간다. 창이 그 화면에 놓인 뒤 한 번 더 주면 맞는다. 배율이 소수(125%)인 보조 모니터에서는 엔진의 좌표 반올림으로 ±1 이 남는다 — 이건 못 없앤다.
- 모니터 한 대·배율 하나인 PC 에서는 위 두 문제가 전혀 보이지 않는다. 창 자리·크기를 다루는 코드는 **모니터 여러 대·배율이 섞인 PC** 에서 재야 한다.
- main 프로세스의 창 다루기는 앱 본체를 띄우지 않고도 잴 수 있다: 같은 창 옵션과 같은 계산(소스를 esbuild 로 옮겨 그대로 불러옴)을 쓰는 작은 Electron 스크립트를 따로 돌리고 `getBounds()` 를 적는다. 창은 `show:false`(또는 `opacity:0`)로, 창을 닫을 때마다 앱이 끝나지 않게 `window-all-closed` 를 비워 둔다. 고치기 전 계산도 같이 넣어 같은 입력으로 전후를 비교한다.

### 2026-10-06: 창 사이에서 상대를 가리키는 값은 적어 두지 말고 쓸 때 읽는다

- 미리보기에서 새 창이 '자기를 연 본 창'만 따르게 하려고(코덱스 2차 지적) 연 창의 id 를 시작할 때 한 번 읽어 적어 뒀다. 본 창을 새로 고치면 그 창의 mock 이 다시 돌아 id 가 바뀌므로, 그 뒤로는 새 창의 화면 이동 부탁이 아무에게도 닿지 않고 본 창의 로그아웃도 따라가지 못했다. 지적을 고친 코드가 '상대가 다시 시작하는 경우'에서 끊긴 것이다.
- 상대 창·프로세스의 식별자는 **상대가 다시 시작하면 바뀐다.** 적어 둔 값 대신 살아 있는 연결(`window.opener` 처럼 새로 고친 뒤에도 같은 창을 가리키는 것)에서 쓸 때마다 읽는다. 그리고 다시 시작한 쪽이 '지금 상태'를 먼저 알리게 한다 — 묻는 쪽은 상대가 다시 시작했는지 모른다.
- 창 사이 기능을 고쳤으면 "두 창을 띄워 눌러 본다"에서 끝내지 말고 **한쪽만 새로 고친 뒤 다시 눌러 본다.** 개발 미리보기에서는 코드가 바뀔 때마다 창이 새로 고쳐지므로 이 경우가 오히려 흔하다.
- 흉내 낸 창으로 도는 테스트에서 '새로 고침'은 같은 창 객체에 모듈을 새로 설치하는 것으로 흉내 낸다(이미 설치된 흔적 — `electronAPI` — 은 직접 지운다). 테스트끼리 같은 방송 채널을 쓰므로 앞 테스트가 남긴 창들도 답한다 — "아무 일도 일어나지 않았다"는 개수 대신 보낸 쪽 id 로 가려서 본다.
- 여러 창이 저마다 적는 저장은 **창마다 다른 칸**에 둔다. 한 칸에 모아 '읽고-고치고-쓰기'를 하면 두 창이 거의 동시에 적을 때 늦게 쓴 창이 먼저 쓴 창의 값을 지운다(코덱스 5차 지적 — 미리보기의 새 창 위치·크기 기억). Electron 앱은 main 한 곳이 모아 적으니 괜찮고, 창이 직접 적는 미리보기에서만 생기는 문제다. 테스트는 '뜰 때 본 내용으로 읽기가 굳은 저장소'를 창마다 줘서 흉내 낸다.
- 오류 처리를 안팎 두 층에 겹쳐 두면 안쪽은 테스트로 지킬 수 없다(지워도 바깥이 받아 줘서 뮤테이션이 살아남는다). 부르는 쪽이 어차피 다 받아야 하면(저장소 접근 자체가 던질 수 있다) 안쪽은 던지게 두고 한 층만 둔다.
- 엔진이 이미 해 주는 일을 코드로 또 하지 않는다 — 넣기 전에 잰다. 미리보기 새 창을 '화면에 맞추기'·'이미 열린 창 앞으로 가져오기'는 재 보니 엔진(Chrome 153·Electron 33)이 이미 하고 있거나 코드로는 바꿀 수 없었다. 넣었다면 효과 없는 코드만 늘었을 것이다.

### 2026-10-06: 출력 폴더를 통째로 담는 포함 규칙은 방금 만든 산출물까지 담는다 — 크기에도 기준을 둔다

- 화면 묶음 폴더와 electron-builder 출력 폴더가 둘 다 `dist` 인데 `build.files` 에 `dist/**/*` 가 있어서, 패키징 때 먼저 풀린 런타임(`dist/win-unpacked`, 71개 268MB)이 앱 안(`resources/app/dist/win-unpacked`)으로 한 번 더 복사됐다. 설치 파일 192MB 중 77MB 가 쓰이지 않는 사본이었다(v1.129.0 까지). 2026-08 에 "패키징만 다시 돌리면 400MB 가 된다"까지 봤지만 200MB 를 '정상 크기'로 여기고 넘어갔다. **산출물 크기에 기준이 없으면 부풀어도 모른다** — 기준(설치 파일 약 115MB)을 문서에 적고, 결과물의 화면 폴더에 다른 것이 섞였는지 `generate-manifest.js` 가 직접 본다.
- electron-builder 에는 이 상황을 위한 자동 제외(`!<출력폴더>/*-unpacked`)가 있다. 그런데 24.13.3 은 설정을 읽으며 문자열 `files` 목록을 묶음 객체 하나로 바꾸고, 자동 제외는 비어 있어 버려지는 기본 매처에 붙는다 — 그래서 적용되지 않는다. **도구에 보호 장치가 있다는 것과 그것이 내 설정에서 듣는다는 것은 다르다.** `builder-debug.yml` 의 실제 패턴 목록과 결과물로 확인한다.
- 규칙 글자만 떼어 electron-builder 의 판정 코드에 넣어 본 첫 시험은 "고치기 전에도 런타임이 빠진다"는 틀린 답을 냈다(설정 읽기 단계의 변형을 건너뛰었다). 도구 동작을 흉내 내는 테스트는 **도구가 실제로 밟는 순서(설정 읽기부터)** 를 그대로 밟고, 고치기 전 설정에서 실패하는지 뮤테이션으로 확인한다.
- 원인은 변수 하나씩 바꿔 확정한다: ① 그대로 빌드(재현) ② 출력 폴더만 dist 밖으로(사라짐) ③ vite 정리 없이 재패키징(이전 설치 파일까지 섞임) ④ 중복 폴더의 실행 파일 해시가 손대지 않은 런타임 원본과 같음(이름·아이콘을 바꾸기 전에 복사됐다는 증거).
- 내가 돌리는 방식에서는 안 생기는 산출물이 있다(`builder-effective-config.yaml` 은 터미널에서 직접 돌릴 때만, `*.nsis.7z` 는 설치 파일을 만들다 멈췄을 때만 남는다). 도구 소스에서 출력 폴더에 쓰는 이름을 찾아 규칙에 넣고, 그 파일을 실제로 놓아 둔 채 패키징해 확인한다.
- 제외 규칙은 뒤에 오는 것이 앞의 것을 덮는다. `dist/**/*` 뒤에 `!dist/…` 를 둔다 — 순서를 바꾸면 조용히 듣지 않는다.
- 패키징된 앱(`dist\win-unpacked\BFLOW.exe`)을 검증하려고 띄우면 **한솔 화면 앞에 진짜 앱과 똑같은 로그인 창이 뜬다.** 이번에 10초 사이 그 창에 실제 로그인이 들어갔고, 확인을 마친 내가 창을 꺼서 로그인하자마자 앱이 사라지는 일이 생겼다. 띄우기 전에 먼저 알리고, 로그인 화면이 확인되면 그 즉시 끈다. 띄울 때는 `--user-data-dir=<임시 폴더>`(설정·로그인 기억·단일 실행 잠금 분리)와 환경변수 `LOCALAPPDATA=<임시 폴더>`(업데이트 표식 분리)를 주고, 시작하며 바뀌는 `bflow://` 링크 등록은 끝나고 원래 값으로 되돌린다. 다시 빌드한 뒤에는 창을 또 띄우지 않고 `win-unpacked` 파일별 해시가 띄워 본 빌드와 같은지로 갈음한다. 설치 파일(`BFLOW-Setup.exe`)은 실행해 보지 않는다(같은 앱 ID 라 쓰고 있는 설치본을 덮어쓴다).

### 2026-10-06: 의존성 목록에 프로젝트 폴더가 적히면 그 폴더가 통째로 설치 파일에 담긴다

- `package.json` `dependencies` 에 `"bflow": "file:.claude/worktrees/hardcore-bardeen-8d3837"` 가 다섯 달(v1.24.1~v1.129.1) 들어 있었다. 워크트리 하나를 패키지처럼 설치한 흔적이고 코드에서는 쓰지 않는다. 그 폴더가 지워진 뒤라 설치된 `node_modules` 마다 끊어진 junction 만 남아 결과물은 멀쩡했다. **지금 아무 일도 없다는 것이 안전하다는 뜻은 아니다** — 그 자리에 폴더를 만들고 패키징하니 소스·`.env.local`·`dist`(옛 런타임·설치 파일)가 `resources/app/node_modules/bflow` 로 통째로 들어갔다(그 폴더의 `node_modules` 만 빠진다). 의존성에서 지운 뒤에는 폴더와 junction 이 살아 있어도 담기지 않는다.
- 커밋 전에 `package.json` diff 의 `dependencies` 를 본다. 화면 수정 PR(v1.24.1, #95)에 한 줄이 섞여 들어간 뒤 다섯 달 동안 아무도 몰랐다. `npm install <폴더>` 는 그 폴더를 의존성으로 적는다 — 워크트리 경로를 넘기지 않는다. 이제 `tests/packagedAppContents.test.ts` 가 폴더를 가리키는 의존성과 lock 의 폴더 연결을 막는다.
- lock 정리는 `npm install --package-lock-only` 만으로 끝나지 않는다. 맨 위 목록과 `node_modules/bflow` 연결은 지우지만 연결 대상 항목(`.claude/worktrees/…`)은 `"extraneous": true` 를 붙여 남기고, 다시 돌려도 그대로다. 세 군데를 직접 지운 뒤 ① 다시 돌려도 한 글자도 안 바뀌는지 ② `npm ci` 가 통과하는지 ③ 설치된 패키지 목록(`node_modules/.package-lock.json`)이 전과 같은지로 확인한다.
- 이미 설치된 폴더들의 끊어진 junction 은 새 lock 을 받은 뒤 `npm install` 한 번이면 npm 이 지운다(lock 은 건드리지 않는다). 손으로 지울 때는 `cmd /c rmdir` 로 링크만 끊는다.
- 전후 비교를 파일 해시로 할 때: **화면 묶음은 같은 입력에서도 두 가지 모양으로 나온다.** `clsx` 를 CommonJS 껍데기로 감싸느냐에 따라 `vendor-grid` 가 29바이트 다르고, 그것을 불러오는 파일 62개의 이름(해시)이 함께 바뀐다. 같은 상태로 다섯 번 묶어 3:2 로 갈렸다. 변경의 영향을 보려면 같은 모양이 나온 빌드끼리 대고, 해시가 다르다고 곧바로 "내 변경 때문"이라고 읽지 않는다 — 고치지 않은 상태로 한 번 더 묶어 본다.


### 2026-09-21: 배경 도면은 설정 항목보다 작업 순서로 연결한다

- 도면 트리와 공간의 상세 도면을 각각 먼저 만들게 한 뒤 여러 설정에서 연결하도록 요구하지 않는다. 선택한 공간에서 내부 도면 생성 또는 기존 도면 연결을 시작하고, 생성·연결·이동을 한 흐름으로 완료한다.
- 기본 화면에는 탐색과 다음 행동을 먼저 보여 준다. 좌표·크기·잠금·위치 변경 같은 세부 설정은 필요할 때 펼치고, 실용성이 확인되지 않은 점 그리드는 추가하지 않는다.
- 부모·자식 도면을 함께 바꾸는 작업은 원자적으로 저장하여 중간 성공 상태를 만들지 않는다. UI에서 잘 흐르는지 실제 새 도면 생성 → 공간 배치 → 내부 도면 생성 → 더블클릭 진입으로 검증한다.
- 기호 종류를 임의로 늘려 메뉴를 복잡하게 하지 않는다. 배경 도면은 문·의자·테이블·침대만 전용 기호로 두고 나머지는 이름을 붙이는 기타 사물로 묶는다. 종류를 줄일 때 기존 배치의 이름·위치·크기는 보존한다.
- 도면에서 이미지를 찾는 흐름은 도면 아래의 넓은 그리드를 기본으로 한다. 속성 패널에 세로로 쌓지 않으며, 공간/카메라 선택에 따라 범위를 좁히고 상세를 닫으면 도면과 필터가 그대로 남도록 한다. 짧은 창에서도 도면과 이미지 첫 줄을 함께 확인한다.
- 에피소드 배경 관리처럼 기존 현황판과 같은 흐름을 요청하면 그 화면의 실제 목록/상세 구조를 먼저 확인한다. 캐릭터는 캐릭터 목록·복장 선택, 배경은 장소 목록·시점/낮밤 선택으로 대응시키고 미저장 초안·저장 실패 복구는 유지한다.


### 2026-10-07: 3D 화면은 보이는 엔진에서 실제 입력으로 확인한다

- 화면에 보이지 않는 브라우저 창(숨겨진 패널, 최소화된 창)에서는 화면 갱신과 크기 관찰이 멈춰 요청형으로 그리는 3D가 아예 그려지지 않는다. 사용자가 작업 중인 화면의 창을 끌어올려 해결하려 하지 말고, 워크트리의 Electron을 offscreen 창으로 띄워 실제 입력 이벤트와 화면 캡처로 확인한다. 앱의 main은 싣지 않고 사용자 데이터 폴더를 따로 둔다.
- offscreen 창은 포커스가 없어 blur가 발생하지 않는다. 입력 칸이 "갱신되지 않는" 것처럼 보이면 앱보다 도구의 포커스부터 확인한다.
- 요청이 있을 때만 그리는 화면에서 three.js 기즈모는 마지막으로 그린 프레임의 기준면으로 드래그 시작점을 계산한다. 가리킨 직후(터치는 항상) 바로 누르면 첫 움직임이 튄다. 누르는 순간 기즈모 행렬을 갱신한다.
- 화면 좌표에 기대는 테스트에 기즈모 크기 같은 숫자를 박아 두지 않는다. 크기 규칙을 함수로 빼서 코드와 테스트가 같은 값을 쓰게 한다.
- 3D의 처음 화면·기즈모 크기·회전 속도처럼 "쓸 수 있는가"는 테스트 통과만으로 알 수 없다. 낮은 창(높이 330 안팎)에서 캡처해 눈으로 본다.
- 세션이 세션 폴더 밖 편집을 막을 때는 우회하지 않는다. 원래 작업 폴더의 미커밋·미추적 파일을 해시 확인과 함께 복제해 그 위에서 작업하고, 되돌려 놓는 일은 사용자에게 묻는다.


### 2026-10-08: 병합 중에 더한 수정은 충돌 파일과 따로 논다 — 커밋 전에 색인을 본다

- 병합 충돌을 푸는 도중에 고친 "충돌 아닌 파일"과 새 파일은 자동으로 커밋에 들어가지 않는다. 충돌 파일만 올려 커밋하면 작업 폴더에서는 통과하던 빌드가 깨끗한 체크아웃에서 깨진다(이번에는 공개 범위 장치와 그 테스트가 빠질 뻔했다). 병합 커밋 직전에 `git status --short`에 수정·미추적 줄이 남지 않았는지 본다.
- 테스트 묶음을 파일 이름 무늬(`tests/background*.test.ts`)로 돌리면 파일이 커밋에서 빠져도 조용히 통과한다. 새 테스트 파일은 추적 여부까지 확인한다.
- 빌드 순서는 테스트가 고정하고 있을 수 있다. 새 테스트 묶음을 `build` 순서에 넣을 때는 끝이 아니라 고정된 구간 밖에 넣고, 그 고정 테스트를 먼저 읽는다.


### 2026-10-08: 운영 DB에 넣은 SQL은 "성공" 응답이 아니라 본문 대조로 확인한다

- 긴 SQL을 도구로 붙여 넣어 적용할 때는 옮기는 과정에서 글자가 바뀔 수 있다. 적용 뒤 함수 본문의 md5(`pg_proc.prosrc`)를 저장소 파일에서 뽑은 본문 md5와 하나씩 대조한다. 전부 `CREATE OR REPLACE`이면 어긋난 함수만 다시 넣을 수 있다.
- 적용 전에는 SQL이 기대는 기존 항목(표·열 형식·함수·역할·버킷 정책)을 읽기 전용으로 먼저 확인하고, 적용 뒤에는 권한(누가 실행·읽기 가능한지), 정책 수, 행 수, 잘못된 입력의 거절을 확인한다.
- 테스트용 표 정의가 운영보다 엄격하면(예: NOT NULL) 운영에서만 나는 경우를 놓친다. 테스트의 준비 표는 운영 정의에 맞춘다.
- 시험 공개 장치는 "메뉴 숨김 + 화면 진입 차단"을 한 함수로 묶고 테스트로 고정한다. 그것이 화면 노출용인지 서버 권한인지 문서에 구분해 적는다.


### 2026-10-11: 네이티브 모달 창(`<dialog>` + `showModal`)이 "뒤를 막는다"는 것은 마우스와 Tab 순서까지다

- Tab이 마지막 버튼을 지나면 포커스가 한 번 문서 자체(`body`)에 놓인다. 그때의 키는 대상이 `body`라 창에 단 `onKeyDown`을 지나지 않고, 뒤 화면이 `window`로 듣는 단축키에 그대로 닿는다(v1.134.0 검증: 화살표가 뒤의 씬을 넘기고, 숫자가 뒤의 씬의 상태를 바꾸고, Esc가 뒤의 창까지 닫았다). 창이 떠 있는 동안 `window` 캡처 단계에서 **창 밖에서 온 키**를 멈추고, 창이 닫힐 때 뗀다. 체크 칸·버튼에 포커스가 있을 때의 붙여넣기도 `body`로 온다.
- 이런 구멍은 "포커스를 버튼에 두고 키를 누른다"로는 드러나지 않는다. 수동 확인 목록에 **"Tab을 끝까지 돌려 포커스가 사라진 순간에 키를 누른다"**를 따로 넣는다. 뒤 화면이 무엇을 듣는지는 `addEventListener('keydown'`을 찾아 캡처 단계인 것까지 본다.
- 사용자의 동작이 아니라 **저장 뒤에 스스로 뜨는 창**은, 뜨는 순간 이미 누르고 있던 클릭을 받는다. 바깥을 누르면 닫히는 창이면 그 클릭 하나로 사용자가 보지도 못한 채 닫힌다. 뜬 뒤 잠깐(0.4초)은 바깥 누름을 듣지 않는다. Esc에는 같은 유예를 두지 않는다 — `cancel`을 한 번 막으면 엔진이 다음 Esc에 창을 스스로 닫아, 창은 없는데 "떠 있음"만 남는다.
- 모달 창이 떠 있는 동안 문서 본문에 그려진 알림(되돌리기 버튼 포함)은 눌리지 않는다. 알림의 시간은 그대로 흐른다. 되돌리기가 걸린 동작 뒤에 모달이 다시 뜰 수 있는 흐름이면 그 사실을 설계에 적고 사용자에게 알린다.
- 기다림(`await`) 뒤에 부르는 핸들러는 자기가 만들어진 렌더의 상태를 쥐고 있다. "지금 저장 중인가" 같은 가드를 상태로 보면, 파일 선택창을 기다린 뒤에는 이미 끝난 저장을 "도는 중"으로 읽어 입력을 조용히 버린다. 그런 가드는 ref로 보고, 켜는 자리는 일찍 돌아가는 검사(빈 값 등) **뒤**에 둔다 — 앞에서 켜면 `finally`를 지나지 않는 길에서 영영 꺼지지 않는다.
- 글자로 고정하는 테스트(소스 앵커)는 "그 줄이 있다"만 보면 구멍이 남는다. 무엇을 **넘기는지**(체크한 줄만), **기다리는지**, **몇 초인지**, 리스너를 **떼는지**까지 고정한다. 리뷰에서 변형을 넣어 살아남는 것을 찾고, 남의 자료가 바뀔 수 있는 종류부터 막는다.

### 2026-10-12: 화면용으로 줄인 그림은 화면에만 쓴다 — 앱 밖으로 나가는 길은 원본으로

- 캐릭터 현황판을 가볍게 하려고 긴 변 800px 로 줄인 그림만 보관했는데, '이미지 복사'도 그 그림을 써서 모호에 원래보다 작게 붙었다(590×930 → 508×800). 줄여서만 보관하면 원본은 되살릴 수 없다 — 복사·내려받기처럼 앱 밖으로 나가는 길이 있는 자료는 올릴 때 원본을 함께 둔다(v1.134.1: 화면용 옆 `{이름}.orig`, 규칙은 `src/shared/characterImageOriginal.ts`).
- 고치는 방식은 운영 데이터를 먼저 재고 정한다. 원본 긴 변이 중앙값 699·최대 4032 라서 "원본을 화면에 그대로 쓰기"가 아니라 "화면은 800 유지 + 복사만 원본"으로 갔다.
- 저장소 `remove()` 는 아무것도 지우지 못해도 오류를 내지 않는다(대상이 안 보이면 빈 목록을 돌려준다). 성공은 `error` 가 아니라 돌려준 목록으로 판정한다. 실제 저장소에 탐침 파일을 올리기 전에는 지울 수 있는지부터 확인한다 — 이번에 탐침 파일 2개가 남았다.
- 화면이 숨겨진 미리보기 창에서는 화면을 몰 수 없다. 앱 엔진(Electron)을 화면 밖으로 띄워 실제 붙여넣기 이벤트를 넣고, 가로챈 올리기 인자의 크기·바이트를 재는 방식이 올리기 검증에 잘 맞았다.
- 화면 쪽 클립보드 쓰기(`navigator.clipboard.write`)는 창이 앞에 있을 때만 된다(앱 엔진에서 `Document is not focused` 로 확인). 복사 전에 내려받기가 끼면 "복사 누르고 곧바로 다른 프로그램으로" 가는 실제 쓰임새에서 실패한다 — 쓰기는 main(`clipboard.writeImage`)이 한다. 같은 이유로 `canvas.toBlob` 은 창이 가려지면 1초쯤 미뤄지므로(실측 1,017ms) 그 자리에서 바꾸는 `toDataURL`(35ms)을 쓴다. 독립 리뷰가 짚었고, 짚인 것은 추측으로 넘기지 않고 앱 엔진에서 재서 확인했다.

### 2026-10-12: 같은 일을 하는 칸은 부품 하나로 — 버튼의 무게는 글자 수가 아니라 쓰는 빈도가 정한다

- 씬 상세의 '작업 링크'와 캐릭터 현황판의 '작업 경로'는 같은 일(열기·수정·해제)을 하는데 따로 만들어져 모양·순서·이름이 달랐다(아이콘 셋 / 글자 버튼 셋, '링크 해제' / '지우기'). 한쪽에서 받은 피드백(이름만 보고 알 수 있게)이 다른 쪽에는 반영되지 않는다. 같은 일을 하는 칸은 공용 부품(`PathLinkCard`)으로 만들고 화면마다 다른 것(고르는 방식, 경고 표시)만 꽂는다.
- 글자 버튼을 나란히 두면 글자 수가 크기를 정해 덜 쓰는 버튼('경로 수정')이 더 커 보인다. 자주 쓰는 것 하나만 폭을 채우고 나머지는 같은 크기의 아이콘으로 둔다(아이콘뿐인 버튼은 읽어 주는 이름과 올리면 뜨는 설명을 꼭 갖는다).
- 긴 경로는 끝을 줄이면 정작 이름이 사라진다. 이름과 위치를 두 줄로 나누고, 위치는 넘칠 때 앞쪽이 줄게 한다(글 방향을 뒤집고 글자는 `<bdi dir="ltr">` 로 감싼다).

### 2026-10-14: 글자색을 고정 hex 로 둘 때는 밝은 화면 짝을 같이 — 대비는 글자가 실제로 놓이는 바탕마다 잰다

- 배경 도면 편집기의 위험 버튼(`.bmap-danger`)이 v1.130.0부터 글자색을 `#ec8c8c` 하나로 고정해, 밝은 화면의 흰 바탕에서 2.41:1이었다(v1.137.1에서 바로 아래에 밝은 화면 한 줄을 더해 고침). 같은 꼴이 라이브러리의 `.bg-danger`(`#ed7e79`, 2.67:1)에도 있다.
- 흰 바탕 하나로 재면 모자란다. 라이브러리 버튼의 hover 규칙(`.bg-library button:hover:not(:disabled)`, 특이도 0,3,1)이 글자 버튼의 hover 규칙(0,3,0)을 이겨 마우스를 올리면 강조색 10%가 깔리고, 사용자 지정 밝은 테마의 페이지(`hsl(h,15%,88%)`)는 기본 밝은 테마보다 어둡다. 예시로 받은 `#c0392b`는 흰 바탕 5.44:1이었지만 그 두 곳에서 4.19:1·3.99:1이었다.
- 앱에 위험색 변수는 따로 없다. `--status-error`는 합성 현황판의 '오류' 단계 색이고 밝은 화면 값(`#D74A4A`)이 흰 바탕 4.23:1이라 글자색으로는 모자란다(캘린더의 오류 문장은 그래서 글자색과 섞어 쓴다).
- 재는 법: `src/features/backgrounds/mapEditColor.ts`의 `colorContrast`(테스트 C-0이 숫자로 고정)로 기본 테마 여섯의 밝은 카드·페이지와 그 위 hover, `deriveThemeFromAccent(…, 'light')`의 색조 0~359를 훑는다(`tests/backgroundMapElements.test.ts`).

- 2026-12-15 사무실 게임은 실제 사무실 안에서 대국·채팅·관전자로 나눠 검증한다. 얼음땡은 잡히기 전 자발적 얼음과 아군 접촉 해제를 구분하고, 낙하 시 안내가 착지 지점을 가리지 않게 한다. 카드게임 명칭과 세계관은 사용자 결정을 따른다.
- 2026-12-15 운동 효과는 1단계부터 실제 이동과 정지를 모두 확인한다. 밝은 바닥과 좁은 창에서도 머리 위 운동 게이지와 하단의 버프 시간이 겹치지 않아야 한다. 오목·오셀로·체스는 회전, 카드게임은 고정된 판에서 크기 조절만 제공한다. 휠 클릭으로 기본 크기와 시점에 돌아가는지, 연습 상대 대신 다른 참가자와 채팅할 때도 얼굴 옆 말풍선이 보이는지 확인한다.
- 2026-12-15 사무실 채팅은 로비·대기·플레이·관전·낙하·착지 상태별로 Enter 입력, 전송, Esc, 복귀를 확인한다. 실제 아바타의 위치와 말풍선도 대조한다. 기본 배치와 모서리를 늘린 테라스에서 모두 날씨와 거리 경계를 검증하고, 공용 운동기구는 두 창에서 동시 탑승과 양보를 시험한다.

- 2026-12-16 시선·동작·운동 효과는 만든 사람과 동료 화면을 따로 확인한다. 운동 효과는 기구 두 개를 번갈아 쓸 때 두 시간이 함께 멈췄다가 내려오면 줄어드는지 검증한다. 얼음땡은 송신 횟수와 화면의 걸음 수를 구분하고, 대화는 시점 이동과 화면 가장자리에서도 확인한다.
- 2026-12-16 연속 채팅의 블롭은 개별 상자를 이은 모양으로 처리하지 않는다. 실제 문장 크기로 한 개의 연속 곡선을 그려 이름을 첫 줄 왼쪽 위에 걸고, 두 줄·세 줄과 화면 경계에서 직접 확인한다.
- 2026-12-16 기존 책상처럼 3D 가구를 만들고 싶다는 요청은 실제 책상 생성 코드에서 상판·다리·모니터가 어떻게 구성되는지 먼저 확인한다. 편집 단위도 기존 가구와 같은 크기 조절 가능한 부품으로 맞추고, 도형 하나를 추가해서 배치하고 다시 여는 전체 흐름을 확인한다.
- 2026-12-16 편집기의 숫자칸은 클릭 입력과 드래그 조절을 모두 검증한다. 드래그 한 번은 한 단계로 되돌리고 취소하면 값이 바뀌지 않아야 한다. 면 맞춤은 예시 책상에서 모니터 받침이 옆의 키보드가 아닌 바로 아래 상판에 닿는지 확인한다.
- 2026-12-16 연기는 정지한 화면으로만 판단하지 않는다. 걸으며 내뿜은 연기가 앞쪽으로 퍼지는지, 캐릭터가 지나간 뒤에도 연기가 남아서 흩어지는지 연속 장면으로 확인한다.
- 2026-12-16 의자 컬링에서 원래 좌석은 복귀 전용이다. 문 통과·카메라·다시 잡기는 현재 의자를 기준으로 검사하고, 맞닿은 방과 떨어진 테라스를 끄는 사람과 탑승자 양쪽에서 검증한다.
- 2026-12-16 가구 모델링은 실제로 면을 밀고 당기거나 독립 부품을 뽑아 형태를 바꿀 수 있어야 한다. 마우스를 올린 면·축이 실제로 잡히는지, 작은 창의 도구 막대와 겹치는지, 새 견본을 불러온 직후에도 단축키가 작동하는지 확인한다.
- 2026-12-16 여러 PC에서 같은 경로를 계산하는 사무실 놀이에는 한 화면에만 있는 시험용 인물이 개입하지 않게 한다. 시험용 인물이 있는 쪽과 없는 쪽에서 같은 이벤트를 재생해 매 프레임의 위치와 다음 충돌 결과까지 비교한다.
- 테라스 별빛은 출현을 결정한 난수를 반짝임 주기와 위상에 재사용하지 않는다. 고정 야경을 20초 이상 연속으로 확인하고 구름은 한 방향에서 보이는 높이, 형태, 빛과 그늘의 차이까지 점검한다.
- 구름의 움직임은 이동을 보정한 연속 화면에서 성장·분리·합류를 따로 확인한다. 실제 사진의 긴 밑면과 찢어진 가장자리를 참고하고 타원을 겹쳐 찍은 윤곽이 반복되지 않게 한다.
- 렌더링 최적화는 갱신 속도 조절과 별개로 검증한다. 같은 해상도·장면·프레임 수에서 한 장의 CPU와 GPU 작업, 그리기 횟수, 전후 픽셀 차이를 함께 측정한다. 깊이 경계의 날씨 효과도 확인한다.
- 2026-12-21 실제 장소를 옮길 때는 간판과 정면만으로 마감을 판단하지 않는다. 양쪽 길 끝까지 따라가고 골목 안에서 되돌아본 뒤, 차선이 건물에 막히는지, 모퉁이·보행로·전신주·기단에 끊김과 겹침이 있는지 도트 화면으로 다시 확인한다.
- 2026-12-21 실제 파노라마의 한 시점만으로 골목과 주차장 용도를 단정하지 않는다. 도로 양쪽에서 정면과 출입 방향을 확인하고, 상가 뒤에 가려지는 교문은 건물을 옮기지 않고 별도 시점으로 살핀다.

- 서교동 거리 수정 시 한쪽 시야에서 간판만 맞추면 건물 필지와 샛길이 뒤바뀐다. 항공사진과 현장 시선의 좌우를 먼저 연결하고, 23길의 어느 쪽인지, 사무실과의 사이에 29가길이 있는지, 길이 지붕을 관통하지 않는지 원근을 끈 탑뷰까지 확인한다.

- 사무실 테라스에서는 줌을 미리 돌린 평균과 첫 전환을 구분한다. 에펙 등 실작업 중 그래픽 부하나 녹화 충돌이 감지되면 추가 GPU 실행과 녹화를 멈추고 이미 저장한 화면으로 검토한다. 건물 배치는 정면 사진과 함께 옥상 외곽, 후면과 주차장 입구를 확인한다.
- 사무실에서 이름 앞의 자유 접두사와 도전과제로 얻은 칭호는 저장·표시·미리보기 경로를 나눈다. 획득, 모양 변경, 해제와 다른 PC에서의 동기화 뒤에도 원래 문구와 색이 유지되는지 검증한다.

## 2026-12-21 · 사무실 수족관의 색과 거리

- 사용자는 수조 전체가 붉어진 버전보다 기존 실험판의 노을을 선호했다. 테라스와 시각·광원 방향을 맞추고, 수면의 금빛과 수심에 따른 푸른색을 따로 비교한다. 유적처럼 분위기가 강한 배경은 개인이 선택하도록 한다.
- 입장 전 가구도 실제 수조의 일부다. 가장 최근에 그린 물고기가 사무실 기본 시점과 확대 시점에서 모두 알아볼 수 있는지, 물고기 한 마리를 움직이려고 방 전체를 다시 그리는지 함께 점검한다.
- 수조 바깥 책장과 화분은 사무실의 원본 픽셀을 재사용하고 원경은 사용자가 지정한 테라스 세션의 현행본과 대조한다. 수조 안에서는 밝은 산호 옆과 야간에 물고기 윤곽을 함께 확인한다.
- 정지 중 조명 유무와 관계없이 물고기만 그릴 수 있는지 수조 없는 사무실과 비교한다. 걸을 때의 화면 갱신 속도와 서 있을 때 유리 갱신 횟수를 구분해 기록한다.

## 2026-12-23 · 새로 만든 파일의 줄 끝과 정식 빌드

- 작업 폴더에서 새로 만든 파일은 줄 끝이 LF 로 남는데, 새로 받아 온 배포 폴더(`C:\Bflow-release`)에서는 같은 파일이 CRLF 다. 소스를 글자로 읽는 시험은 줄바꿈이 든 정규식이 맞지 않아 **정식 빌드에서만** 실패한다(v1.186.0 이 이것으로 한 번 멈췄다). 소스를 읽는 시험은 읽자마자 CRLF 를 LF 로 바꾸고, PR 전에 `git ls-files --eol` 에서 `i/lf w/lf` 로 나오는 파일을 — 작업 트리가 깨끗할 때만 — 지웠다가 `git checkout -- <파일>` 로 다시 받아 놓고 시험을 한 번 돌린다.

## 2026-12-24 · 시험이 화면 코드를 흉내 내면 진짜 줄의 오류를 못 잡는다

- '치장' 창의 거울은 시험이 셋이나 있었는데도 오류가 났다. 시험 파일에 거울의 한 걸음을 **비슷하게 다시 적어** 돌렸고, 오류가 난 줄(소리를 낼 풍선의 번호를 적는 줄)은 그 흉내에 없었다. 판단이 든 줄은 화면 없이 부를 수 있는 쪽으로 옮기고 시험은 그 함수를 그대로 부른다.
- 어떤 일이 '일어났다'는 사건을 받았어도 그 물건이 목록에 아직 있다고 믿지 않는다. 같은 틱에 생기고 사라질 수 있다(방귀가 남은 칸에 놓은 풍선). 목록의 마지막을 '방금 생긴 것'으로 읽으면 비었을 때는 멈추고, 다른 것이 있을 때는 말없이 엉뚱한 것을 고친다.

## 2026-12-26 · 멀쩡한 시험이 가끔 'fetch failed' 로 떨어지면 포트 번호부터 본다

- 이 PC 는 새 포트를 1024번부터 나눠 준다(`netsh int ipv4 show dynamicport tcp`). `listen(0)` 이 6665~6669 · 10080 같은 번호를 받으면 `fetch` 가 규칙상 아예 가지 않아('bad port') 서버도 코드도 멀쩡한데 시험이 떨어진다. 하루에 몇 번씩, 그것도 다른 시험이 번갈아 떨어져 'PC 가 바빠서'로 읽기 쉽다.
- 시험용 서버는 `tests/helpers/localServer.ts` 의 `listenLocal` 로 연다(막힌 번호면 다시 고른다). 까닭은 `error.message` 가 아니라 `error.cause` 에 있다.
