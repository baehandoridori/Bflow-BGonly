# 사무실 대시보드 — 모든 세션이 먼저 읽는 한 장 (2026-12-10)

> 이 파일과 자기 PR 브리프(`2026-12-10-office-pr-1-N.md`), 두 개만 먼저 읽는다. 나머지는 여기와 브리프에 적힌 **줄 범위만** 읽는다.
> 줄 번호는 `main` `4154e104`(v1.153.0) 기준이다. 어긋나 있으면 옆에 적힌 이름으로 한 번 찾는다(Grep).

## 1. 토큰을 아끼는 규칙 (한솔 결정, 2026-12-10)

1. 아래 파일은 통째로 읽지 않는다. 필요한 줄만 Read의 offset·limit으로 읽는다.

   | 파일 | 크기 | 대신 |
   |---|---|---|
   | 설계 `docs/superpowers/specs/2026-12-10-office-dashboard-design.md` | 609줄 | 3절의 줄 지도 |
   | 맛보기 `docs/superpowers/mockups/2026-12-10-office-taster.html` | 2,240줄·143KB | 4절의 줄 지도와 기준 그림 |
   | 로드맵, 프롬프트 모음 | — | 읽지 않는다(사람용). 이 파일과 브리프가 기준이다 |
   | `AGENTS.md` | 83KB | 사무실과 관계있는 줄: 72–80(세션 토큰 함수와 내용 없는 신호), 161·173(계정별 이 PC 파일). 필수 규칙(14–27)은 `CLAUDE.md`와 같다 |
   | `tasks/lessons.md` | 101KB | 734–739·768–775(워크트리), 745–767(움직임과 그리기 부하), 776–786(앱 엔진으로 확인), 834–843(3D 화면 확인) |
   | `src/App.tsx` 3,272줄 · `electron/main.ts` 5,823줄 · `electron/preload.ts` 1,126줄 · `src/mocks/devElectronAPI.ts` 4,648줄 | — | 5절에 적힌 줄만 |

2. 시작할 때 레포를 훑는 탐색이나 탐색용 서브에이전트를 돌리지 않는다. 지도에 없는 것이 필요하면 이름으로 한 번 찾고 그 줄만 읽는다. (`CLAUDE.md`의 "서브에이전트 활용"보다 이 프로젝트에서는 이 줄이 먼저다.)
3. 상세 계획 문서를 따로 쓰지 않는다. 브리프의 "하는 순서"가 계획이다. 10줄 안으로 보고하고 바로 시작한다.
4. 작업 중에는 `npm run typecheck`와 `npm run test:office`만 돌린다. `npm run build:vite`는 PR을 열기 직전에 한 번. 출력이 길면 끝 30줄만 본다.
5. 화면 캡처는 브리프에 적힌 장면만, 1280×720으로 찍는다.
6. 끝낼 때 7절에 이번 PR이 만든 것을 15줄 안으로 적는다. 다음 세션은 그것만 읽고 시작한다.

## 2. 세션 규칙

1. 이 세션은 PR 하나만 한다. 최신 `main`에서 브리프에 적힌 이름으로 브랜치와 워크트리를 만든다. 커밋은 작게, 한글 메시지로.
2. 화면을 바꿨으면 앱과 같은 엔진으로 본다. `npm run dev:renderer`를 띄우고(기본 포트는 5173이다. 환경변수 `PORT=5190`으로 띄우면 `scripts/preview-electron.cjs`의 기본 주소 `http://localhost:5190/?preview=1`과 맞는다), `scripts/preview-electron.cjs`(39줄)를 본뜬 임시 스크립트로 Electron을 화면 밖 창(`show: false`, `offscreen`)으로 열어 `capturePage`로 찍는다. 임시 스크립트는 커밋하지 않는다. 한솔 PC에 보이는 창을 띄우지 않는다. 방법의 근거는 `tasks/lessons.md:834–843`, `DEVLOG/background-3d-opus-handoff-2026-10-07.md:311`.
3. 미리보기의 로그인 계정은 id `'1'`, 이름 `배한솔`이다(`src/mocks/devElectronAPI.ts:78`). 그래서 미리보기에서 사무실이 보인다.
4. PR 본문은 `pr-creator` 스킬로 쓴다. 업데이트 요약과 `DEVLOG/update-notes.json`은 비개발자 톤으로, "아직 팀에는 안 보이는 준비 작업"임을 한 줄로 밝힌다. 버전은 머지 직전 `origin/main`의 `package.json`을 보고 정한다(`package-lock.json`도 함께).
5. PR을 열면 `codex-review-loop` 스킬로 리뷰를 돌린다. 코덱스가 OK 하면 머지한다(merge commit). 한도로 못 돌면 로컬 5축 리뷰(정확성·데이터 안전·접근성·움직임·부하)를 PR에 적고 머지한다.
6. **배포하지 않는다.** `npm run build`, 드라이브 동기화, 슬랙 공지는 한솔이 "배포"라고 말할 때만.
7. **운영 DB에 쓰지 않는다.** Supabase 연결 도구가 있어도 운영 프로젝트에 SQL이나 마이그레이션을 실행하지 않는다. 서버 변경은 `DEVLOG/migrations/`에 파일로만 올린다.
8. 사무실로 들어가는 모든 길은 `canAccessOffice`를 거친다. 기존 "대시보드" 메뉴와 화면은 건드리지 않는다.
9. 문서에 없는 판단은 추측하지 않는다. PR 보고의 "열린 질문"에 적고, 막히지 않는 부분은 계속한다. 설계 문서는 고치지 않는다(줄 번호가 어긋난다).
10. 보고는 머지할 때 한 번: 바뀐 것 3줄(비개발자 톤), 완료 기준별 결과와 측정값, 한솔이 앱에서 볼 것, 열린 질문.
11. 화면 원칙: 조절판·메뉴·말풍선은 Bflow 토큰만 쓴다(색 하드코딩 금지). 도트 세계는 정수 배로만 키운다. 임시 그림에는 화면에 "임시"라고 적는다. 설정 '움직임: 최소'(`src/hooks/useMotionPref.ts`)에서는 연출을 줄인다.
12. 맛보기는 버리는 코드다(three r128, 한 파일, 전역 상태). 동작·수치·그리는 기법만 가져오고, 코드 구조와 브라우저 저장소(localStorage)는 가져오지 않는다.

## 3. 설계 문서 줄 지도

| 절 | 줄 | 절 | 줄 |
|---|---|---|---|
| 0 한 장 요약 | 17–34 | 5.10 꾸미기(전체) | 267–309 |
| 2.2 만들지 않는 것 | 64–73 | 　공간 편집 | 271–278 |
| 2.3 안티 골 | 74–86 | 　가구·자리 세트·방 색 | 279–282 |
| 3 레포의 기존 규칙 | 87–106 | 　직접 그려서 놓기 | 283–292 |
| 5.1 들어가는 길과 공개 범위 | 129–134 | 　맛보기에서 검증한 동작 | 296–309 |
| 5.2 사무실 공간 | 135–143 | 6.1 구성(폴더) | 312–325 |
| 5.3 캐릭터와 이동, F 규칙 | 144–151 | 6.2 그리기와 부하 규칙 | 326–340 |
| 5.5 내 자리 화면 | 163–169 | 6.3 서버 표와 이 PC 저장 | 341–361 |
| 5.6 보드 | 170–183 | 6.6 미리보기 모드 | 443–447 |
| 5.8 던지기(2단계) | 191–226 | 6.7 테스트 | 448–457 |
| 5.8 방구와 환기 | 227–239 | 10 구현자가 정하는 것 | 529–542 |
| 5.9 도트 편집기 | 240–266 | 13 남은 결정 | 591–609 |

## 4. 맛보기 줄 지도

기준 그림(맛보기를 직접 돌리지 말고 이것과 비교한다): `docs/superpowers/mockups/2026-12-10-office-taster-walk.jpg`(걷는 화면), `-deco.jpg`(꾸미기), `-editor.jpg`(캐릭터 편집기), `-gas.jpg`(방구와 환기). 모두 1280×720, 캐릭터 32×48, 기울기 50, 원근 26, 도트 굵기 2배.

| 줄 | 내용 | 찾을 이름 |
|---|---|---|
| 1–410 | HTML과 CSS. 꾸미기 패널 234–302, 그림 그리기 패널 303–345, 캐릭터 편집기 346–409 | `#decolist`, `#decodraw`, `#editor` |
| 412–476 | 상태, 렌더러, 낮은 해상도 그림판과 화면에 옮겨 그리기, 보드 구멍 뚫기 | `lowRT`(462), `blit`(463), `punch`(471) |
| 477–554 | 그림 만드는 도우미, 캐릭터 가려짐 셰이더 | `SPR_VS`(523), `SPR_FS`(535), `sprite`(536) |
| 555–645 | 방 색 견본, 창문·테라스 문, 방 짓기 | `FLOORS`(558), `vents`(569), `buildRoom`(598) |
| 646–714 | 벽의 보드 세 개(화이트보드, 공지, 일정) | `punch`(655) |
| 715–879 | 가구 템플릿, 직접 그린 그림, 처음 배치 | `TPL`(754), `ARTS_KEY`(788), `DEFAULT`(820), `buildProp`(842) |
| 880–1019 | 캐릭터 그리기, 걷는 그림 만들기, 사람 만들기 | `drawChar`(882), `derive`(915), `makeFrames`(935), `person`(944) |
| 1020–1095 | 이동, 충돌, 길찾기 | — |
| 1096–1153 | 던지기 계산(1/120초 고정 간격) | `knock`(1102), `stepBodies`(1114), `physics`(1149) |
| 1154–1247 | 동료 움직임, 인사·들기·던지기 | `matesTick`(1160), `throwMate`(1236) |
| 1248–1457 | 가스 계산과 그리기, 공기 단계, 환기 | `AIR_AT`(1253), `advect`(1289), `project`(1299), `fart`(1393), `gasTick`(1408) |
| 1458–1512 | 보드 열기, F 규칙, 안내 문구 | `openBoard`(1467), `facing`(1479), `interact`(1486) |
| 1513–1751 | 꾸미기: 겹침 판정, 되돌리기, 자리 세트, 방 색, 그림 목록 | `fits`(1522), `mutate`(1541), `SETS`(1546), `ghostParts`(1550), `openArt`(1712) |
| 1752–1982 | 도트 편집기: 붓, 채우기, 색판, 복사·붙여넣기, 포즈 | `BASE`(1755), `openDoc`(1796), `dab`(1831), `flood`(1838), `drawSV`(1882), `copyLayer`(1927) |
| 2003–2136 | 키와 마우스 | — |
| 2137–2176 | 카메라, 도트 굵기 자동 계산 | — |
| 2196–2236 | 한 장 그리기(tick) | `tick`(2198) |

## 5. 레포 줄 지도

**새 화면을 등록하는 자리** (BAE경이 본보기다. 한솔 계정에만 보이는 화면이라 같은 모양이다)

| 무엇 | 자리 |
|---|---|
| 화면 이름 목록 | `src/stores/useAppStore.ts:22` `ViewMode` |
| 공개 범위 함수 · 아는 화면 목록 · 화면 전환 검사 | `src/features/playground/featureFlag.ts:45` `canAccessBaeGyeong` · `:52` `KNOWN_VIEWS` · `:57` `resolveAllowedView` |
| 사이드바 항목 · 걸러 내기 | `src/components/layout/Sidebar.tsx:66`(`NAV_ITEMS`의 BAE경 줄) · `:240` |
| 화면 불러오기 | `src/views/viewLoaders.ts:23` · `:40` |
| 화면 그리기 | `src/App.tsx:14` · `:43`(`lazy`) · `:3097`(`switch (safeCurrentView)`) · `:3124` |
| 머리글 제목 · 뒤로 가기 이름 | `src/components/layout/headerTitle.ts:13` · `src/utils/navigationBackStack.ts:49` |
| 본보기 테스트 | `tests/baeGyeongAccess.test.ts`(51줄) |

사이드바 항목은 `bae-gyeong` 줄 **아래**, `playground` 줄 위에 넣는다(`tests/baeGyeongAccess.test.ts:38`이 "배경 바로 아래가 BAE경"인지 글자 모양으로 검사한다). 이 자리들을 고치면 `test:playground`, `test:background`, `test:bae`, `test:ui`, `test:motion`을 한 번씩 돌린다.

**테스트**

- `node --test`가 `.ts`를 타입만 지우고 그대로 돌린다. 테스트가 직접 가져오는 모듈끼리는 상대 경로에 `.ts`를 붙여 가져온다(본보기 `src/features/backgrounds/map3dScene.ts:8–13`). `@/` 별칭은 타입 가져오기에만 쓰고, enum·namespace처럼 변환이 필요한 문법은 쓰지 않는다.
- `package.json`에 `"test:office": "node --test ./tests/office*.test.ts"`를 넣는다(`test:bae`와 같은 모양). 묶음 이름이라 `tests/testScriptRegistration.test.ts`를 통과한다. `build:vite`와 `build` 사슬의 `npm run test:bae` 뒤에 `npm run test:office`를 넣는다.
- three 장면을 node에서 시험한 본보기: `tests/backgroundMap3dScene.test.ts:1–40`.

**three를 쓰는 본보기** (three 0.186.1, R3F 없음, 이름으로 골라 가져온다)

- `src/features/backgrounds/BackgroundMap3D.tsx`의 `Map3DViewport`(70): 렌더러 만들기와 실패 처리 128–146, 컨텍스트 잃음과 크기 관찰 210–212, 치우기 296–329, **요청이 있을 때만 그리기** 332–352(`requestRender`), 크기 맞추기 404–414.
- `src/features/backgrounds/map3dScene.ts:140–145`: 캔버스 그림의 색 공간 지정.

**보이는지·포커스·반복 그리기** (새로 만들지 말고 쓴다)

- `src/utils/backgroundActivity.ts`(172줄): 창이 보이는지·포커스가 있는지 읽고 구독한다(`readBackgroundActivity` 101, `subscribeBackgroundActivity` 146).
- `src/utils/frameLoop.ts`(167줄): 초당 장 수 제한과 서서히 멈추기(`createFrameLoop` 91).
- `src/features/playground/arcade/games/loop.ts`(139줄): 고정 간격 계산 루프(`advanceFixedStep` 18, `createFixedStepLoop` 45). 시계를 주입할 수 있어 테스트가 된다.

**계정별로 이 PC에 파일을 저장하는 사슬** (배경 도면의 "저장 안 한 편집"이 본보기)

| 단계 | 자리 |
|---|---|
| 같이 쓰는 규칙(파일 이름, 모양 검사) | `src/shared/backgroundKeptEdits.ts` |
| 메인: 저장소와 채널 | `electron/backgroundKeptEdits.ts`(108줄, 전부 읽어도 됨) |
| 메인: 등록 · 종료 전 마무리 | `electron/main.ts:30` · `:2597–2598` · `:5793` |
| preload | `electron/preload.ts:524–525`(`canonicalSessionEpoch` 59–61) |
| 화면 쪽 타입 | `src/types/index.ts:1069–1070` |
| 미리보기용 가짜 | `src/mocks/devElectronAPI.ts:4164–4165` |
| 화면에서 쓰는 곳 · 테스트 | `src/features/backgrounds/mapKeptSignal.ts:45–49` · `tests/backgroundKeptEdits.test.ts` |

계정은 메인의 세션이 정한다. 화면은 계정을 말하지 않는다. 파일은 남이 만든 데이터처럼 검사한다.

**키**

- 전역 단축키는 모두 Ctrl 조합과 F11이다(`src/hooks/useGlobalShortcuts.ts:14–30`). Esc는 전역이 `bflow:escape` 이벤트로 넘긴다(129–134). 글자 칸에 포커스가 있는지 보는 방식은 112–114.

**서버 표를 새로 만들 때의 본보기** (PR 1-6에서만)

- 팀 할 일: `DEVLOG/migrations/2026-09-14-comment-thread-todos.sql`, `electron/threadTodoStore.ts`(99줄), `electron/threadTodoIpc.ts`(76줄), `electron/main.ts:2671–2672`, `electron/realtime.ts:218`, `electron/preload.ts:538–540`, `src/types/index.ts:1078–1079`, `src/mocks/threadTodoPreviewStore.ts`(167줄), `tests/threadTodo*.test.ts`.
- 충돌 번호 검사: `tests/conflictErrcodeMigration.test.ts`(새 마이그레이션에 40001이 있으면 실패한다).

## 6. 정해 둔 자리와 이름

| 자리 | 내용 |
|---|---|
| `src/features/office/domain/` | 순수 모듈(three·DOM 없음). 테스트는 여기를 직접 가져온다 |
| `src/features/office/render/` | three로 그리기 |
| `src/features/office/ui/` | React 패널, 이름표, 편집기 |
| `src/shared/office*.ts` | 메인과 화면이 같이 쓰는 규칙 |
| `electron/office*.ts` | 채널, 파일 저장, 서버 호출 |
| `src/mocks/officePreviewStore.ts` | 미리보기용 가짜 |
| `tests/office*.test.ts` | `test:office` |

화면 이름 `office`, 사이드바 글자 "사무실", 공개 범위 `canAccessOffice`, 꾸미기 권한 `canEditOffice`(지금은 한솔 계정만), 서버 표와 함수 `office_`.

## 7. 지금까지 만든 것

PR이 끝날 때마다 아래에 덧붙인다(15줄 안으로): 만든 파일과 그 역할, 밖으로 내놓은 함수 이름, 채널 이름, 저장 파일 이름과 모양, 다음 PR이 알아야 할 것.

### PR 1-1 무대 뼈대 (`사무실/11-무대`)
- 배치 모양 `src/shared/officeLayout.ts`: `OfficeLayout { version:1, rooms[{id,name,rects[{x,z,w,d}],floor,wall}], wallItems[{id,kind,side:'N'|'S'|'W'|'E',line,from,to,y0,y1}], props[{id,kind,x,z,rot:0~3,tint?}], spawn{x,z,dir} }`. 한 칸=1, 도트 32개(`OFFICE_TEXEL`), 벽 높이 3. `line` 은 N·S 벽이면 z, W·E 벽이면 x. 읽을 때는 `parseOfficeLayout(값)`(틀리면 null), 기본은 `DEFAULT_OFFICE_LAYOUT`(16×11 방 하나). 색은 소문자 `#rrggbb` 만.
- 칸 지도 `domain/officeGrid.ts`: `buildOfficeGrid(layout, solids=[])` → `OfficeGrid { x0,z0,w,d,rooms,cells(방 번호, 없으면 -1),walls(OfficeWallRun[]),solids,openEdges,walkable }`. 가구가 막는 자리는 `solids:[{x0,z0,x1,z1}]` 로 넘긴다(props → solids 변환은 가구 PR 몫). 문(`kind:'door'`)은 칸 한 변을 다 덮어야 열린다. `officeHits(grid,x,z)` · `officeSegmentHits` · `officeCellWalkable` · `officeNearestFree` · `officeRoomAt`.
- 길 · 이동: `domain/officePath.ts` `findOfficePath(grid,fromX,fromZ,toCx,toCz)`, `domain/officeMove.ts` `createOfficeWalker(spawn)` · `stepOfficeWalker(walker,grid,{x,z},dt)` · `sendOfficeWalker(walker,grid,x,z)` · `officeWalkerFrame` · `officeWalkerBusy`. 다른 사람도 `OfficeWalker` 를 하나씩 만들어 같은 함수로 움직인다.
- 그림: `domain/officePixels.ts`(`OfficePixels {w,h,data}`, 줄은 위→아래), `domain/officeSprite.ts` `officePalette(머리,윗옷,바지,살)` → `officeArtFromPalette` → `buildOfficeFrames`(12장) · `deriveOfficeWalkFrame`. `domain/officeRoomArt.ts` 는 바닥 · 벽 · 창의 임시 그림.
- 카메라 `domain/officeCamera.ts`: `officeDotScale`(화면 배율을 뺀 크기 기준 2~6) → `officeDeviceDotScale`(배율을 곱해 정수로) → `officeLowResView` · `officeCameraFocus` · `easeOfficeFocus` · `officeCameraPose`.
- 그리기 `render/OfficeScene.ts` 의 `OfficeScene`(DOM 없음, node 테스트가 그대로 가져온다): `world`(낮은 해상도 도트) · `sharp`(선명한 층) · `actors`. 물체를 더할 때는 world/sharp/actors 에 add 하고 새 geometry · material · texture 를 `scene.own(…)` 에 맡긴다(방과 함께 다시 짓는 것은 `setRoom` 안의 `own`). 사람은 `addPerson(art)` → `placePerson(person, walker)`. 보드는 `addBoard` 가 world 에 구멍을, sharp 에 그림을 놓고, 내용은 생성자에 넘기는 `paintBoard(kind,w,h)` 가 그린다(지금은 `OfficeStage.ts` 의 `paintEmptyBoard` — 빈 판).
- 색 규칙 `render/officeColor.ts`: 색은 반드시 `officeColor('#rrggbb')` 로 만들고 텍스처의 `colorSpace` 는 건드리지 않는다. `new Color('#…')` 나 `color: 0x…` 를 쓰면 어둡게 나온다(#8a6f5a → #41291a) — `tests/officeScene.test.ts` 가 막는다.
- 무대 `render/OfficeStage.ts` 의 `OfficeStage(host, {layout, reduceMotion, onContextLost})`: 렌더러 · 그림판 · 반복 그리기(`createFrameLoop`, 움직임이 없으면 `setStill`) · 창 상태(`subscribeBackgroundActivity` + 이번에 더한 `readBackgroundActivityState`). 움직이는 것을 더하면 `onFrame` 끝의 `busy` 계산에 넣어야 다시 그린다.
- 입력을 받는 자리: 키는 `OfficeStage` 의 `onKeyDown` · `onKeyUp`(window, `event.code`), 바닥 누르기는 `onPointerDown`(캔버스). 규칙은 `domain/officeInput.ts`(`isOfficeTypingTarget` 이 글자 칸 · 대화상자에서 이동키를 무시한다). 새 단축키(G, E, Enter)도 여기에 더한다.
- 화면 `OfficeView.tsx`(기본 내보내기) + `office.css`(토큰만, 안내는 왼쪽 아래 — 가운데 아래는 앱 알림 자리). 접근은 `featureFlag.ts` 의 `canAccessOffice`(시험 계정 목록 `OFFICE_TRIAL_USER_IDS`). 테스트는 `tests/office*.test.ts` → `npm run test:office`.
- 화면 확인: 개발 실행에서 `window.__bflowOffice.stats()` · `walkTo(x,z)` · `place(x,z,dir)`, 떠난 뒤 `window.__bflowOfficeLeft`(전부 0 이어야 한다). 화면 밖 Electron 창(`show:false` + offscreen, `force-device-scale-factor=1`)으로 `http://127.0.0.1:5190/?preview=1` → 스플래시 클릭 → 'CLICK ANYWHERE' 클릭 → 사이드바 '사무실'. 포커스는 `Emulation.setFocusEmulationEnabled`, '안 보임'은 `visibilityState` 를 흉내 낸다.

### PR 1-2 꾸미기: 가구 (`사무실/12-꾸미기-가구`)
- 저장 파일: `%APPDATA%\Bflow-BGonly\office-layout.<계정 id>.json` 한 줄 JSON `{ version:1, layout: OfficeLayout(방 색 포함), mySeat: 가구 id | null }`. 규칙은 `src/shared/officeLayout.ts` 끝(`parseOfficeSavedLayout` · `officeSavedLayoutProblem`(20만 자 상한) · `officeLayoutFileName`). 내 자리는 계정 것이라 배치 밖에 둔다(2-0 에서 배치만 서버로 올리기 쉽게).
- 저장 사슬: 메인 `electron/officeLayoutStore.ts`(`createOfficeLayoutStore(folder)` → `get(userId)` · `put(userId, 값)` · `flush()`, 한 번에 하나씩 · 임시 이름 → 디스크 → 이름 바꾸기 · 모양이 틀린 파일은 `.broken-<시각>-<n>` 으로 옮기고 null · 못 읽는 파일은 던짐) → 채널 `office-layout:get` · `office-layout:put`(둘 다 세션 번호 확인, 계정은 메인이 정함) → preload `officeLayoutGet()` · `officeLayoutPut(값)` → 미리보기 가짜 `src/mocks/officePreviewStore.ts`(localStorage `bflow:preview:office-layout:<id>`) → 화면 쪽 `src/features/office/officeDecoFile.ts`(`loadOfficeDeco(bridge)` → `{deco, writable, note}` · `saveOfficeDeco`). 못 읽었으면 `writable:false` 라 덮어쓰지 않는다.
- 가구 템플릿 `domain/officeFurniture.ts`: `OFFICE_FURNITURE`(아홉 가지: desk · chair · sofa · table · shelf · cabinet · partition · plant · rug) · `OFFICE_FURNITURE_KINDS` · `officePropSize/Rect/Solid` · `officeFurnitureSolids(props)`(→ `buildOfficeGrid` 의 solids) · `officeSeats(props)`(의자마다 `{id,x,z,face}`). **가구를 더하는 법**: ① `OFFICE_FURNITURE` 에 한 줄 + `OFFICE_FURNITURE_KINDS` 에 순서, ② `render/officeFurnitureMesh.ts` 의 `OFFICE_FURNITURE_BUILDERS` 에 같은 이름으로 그리는 법(상자는 `kit.box`, 바닥 그림은 `kit.flat`, 세워 둔 그림은 `kit.upright`), 도트 그림은 `domain/officeFurnitureArt.ts`. 테스트가 둘이 짝인지 본다. 모르는 종류는 그리기 · 충돌 · 고르기가 건너뛸 뿐 목록과 파일에는 남는다(`sanitizeOfficeDeco` 는 바닥 밖의 가구만 뺀다). 가구는 `OFFICE_MAX_PROPS`(1024)개까지.
- 꾸미기 규칙 `domain/officeDeco.ts`(순수): `officePropFits(grid, props, prop, {skipId, standers})` · `officePlaceShape(place, rot, tint)`(`OFFICE_SEAT_SET='set'` 이면 책상+의자 네 방향) · `officeRotatedProp` · `officePickProp` · `officeDecoAdd/PatchProp/Remove/RoomColor/MySeat` · `sanitizeOfficeDeco` · 되돌리기 `officeHistoryPush/Undo/Redo`(80단계).
- **꾸미기 상태를 쥔 자리** `domain/officeDecoStore.ts` 의 `OfficeDecoStore({initial, canEdit, onCommit})`: 지금 배치(`getState().deco`) · 되돌리기 · 모드(`edit: {on, place, rot, tint, selectedId, message}`) · 칸 지도(`getGrid()`, 가구가 막는 자리 포함). 패널은 `subscribe`(React), 무대는 `watch`. 배치가 한 번 바뀔 때마다 `onCommit(deco)` → 저장. 방 모양 편집(1-3)도 여기에 함수를 더하고 `deco.layout.rooms/wallItems` 를 새 객체로 바꾸면 무대가 방을 다시 짓는다.
- 무대가 바뀐 것: `OfficeStage(host, {deco: OfficeDecoStore, reduceMotion, onContextLost, onPrompt})`(예전 `layout` 옵션은 없다). `syncDeco` 가 바뀐 것만 다시 짓는다(방 = `rooms`/`wallItems` 객체가 바뀔 때, 가구 = `props` 가 바뀔 때). F 는 `interact()`(지금은 앉기 · 일어나기만 — 보드 · 사람은 이 앞뒤에 끼운다), 꾸미기 키는 `officeEditKey`(Ctrl+Z/Y · R · Delete · Esc). `OfficeScene` 에 `setProps` · `movePropTo` · `setGhost/placeGhost` · `setHighlight` · `setGridVisible` · `placePerson(…, seated)`.
- 화면: `OfficeView.tsx` 가 배치를 읽어 store 와 무대를 세우고, `ui/OfficeDecoPanel.tsx`(오른쪽 300px 패널)를 꾸미기 모드에서만 그린다. 권한은 `featureFlag.ts` 의 `canEditOffice`(한솔 계정만. 시험 계정 목록은 들어오기만 하고 꾸미지 못한다) — 단추 · 패널 · store 의 `canEdit` 가 모두 이 값 하나다.
- 화면 확인: 개발 손잡이에 `stats()` 의 `props · seated · editing · prompt`, `toClient(x,z)`(바닥 자리 → 화면 좌표, 진짜 마우스로 누를 때), `deco`(store)가 더해졌다. 미리보기의 배치를 처음으로 돌리려면 `localStorage.removeItem('bflow:preview:office-layout:1')`.

### PR 1-3 꾸미기: 공간 (`사무실/13-꾸미기-공간`)
- 방의 자료 모양은 그대로다(`rooms[{id,name,rects,floor,wall}]`, 저장 파일 버전 1 — PR 1-2 가 쓴 파일을 그대로 읽는다). 달라진 한도만: 칸 좌표는 0 아래로도 간다(서쪽 · 북쪽으로 넓히기, 절댓값 `OFFICE_MAX_COORD` 1024 까지), 방 전체의 테두리는 가로세로 64칸(`OFFICE_MAX_EXTENT`), 방 64개 · 방마다 네모 32개 · 벽붙이 256개(`OFFICE_MAX_ROOMS` · `OFFICE_MAX_RECTS_PER_ROOM` · `OFFICE_MAX_WALL_ITEMS`). 이어 붙인 네모는 한 방이고, 벽은 자료에 없다 — 바닥이 끝나는 데와 두 방이 맞닿는 데에 저절로 선다.
- **벽 구간을 만드는 함수**: `buildOfficeGrid(layout, solids)` → `grid.walls: OfficeWallRun[] {side,line,from,to,room,other}`(`other` 가 -1 이면 바깥벽. 방 사이 벽은 양쪽 방에 한 번씩 N↔S · W↔E 로 들어 있다). 벽붙이가 붙은 구간은 `officeWallItemRun(grid, item)` — 붙을 수 없는 자리면 null 이고, 그런 것은 그리지도 않고 길도 열지 않는다.
- 공간 편집 규칙 `domain/officeRooms.ts`(순수): `officeFloorPaint(deco, rect, fromRoom)`(fromRoom 이 -1 이면 새 방 `room-N` · `방 N`, 아니면 그 방을 넓힌다. 빈칸만 깐다) · `officeFloorErase(deco, rect, standers)`(그 위의 가구 · 벽을 잃은 벽붙이 · 칸이 안 남은 방을 한 번에 지운다. 사람 발밑과 마지막 바닥은 거절) · `OFFICE_FLOOR_REFUSAL`(거절 문구) · `officeCellRect`.
- 벽붙이(같은 파일): 모양은 그대로 `wallItems[{id,kind,side,line,from,to,y0,y1}]`. `OFFICE_WALL_ITEM_SHAPES`(종류별 이름 · 폭 · 높이 · 간격). 문은 방 사이 벽에 한 칸 단위로(N · W 쪽으로 적는다), 창문 · 테라스 문은 바깥벽에 반 칸 단위, 보드 셋은 북쪽 벽(`side:'N'`, 방 사이 벽도 된다)에 반 칸 단위. `officeWallSnap(grid, kind, width, aim)` · `officeWallItemFits` · `officePickWallItem` · `officeWallItemAdd/Move/Remove` · `officePruneWallItems`. `aim` 은 `OfficeAim {x,z,ray?}` — 북쪽 벽은 벽면을 가리켜도 잡힌다. **보드 PR 은 보드 자리를 `wallItems` 의 whiteboard · notice · calendar 에서 읽는다: 종류마다 여러 개일 수 있고 방 사이 벽에도 있다.**
- **벽 가림을 정하는 자리**: `domain/officeCamera.ts` 의 `officeWallHides(wall{line,from,to}, me{x,z})` — 가로 벽의 북쪽으로 `OFFICE_WALL_HIDE_REACH`(≈2.5칸) 안, 옆으로 `OFFICE_WALL_HIDE_SIDE`(0.6칸) 안에 서 있으면 가려진 것. 적용은 `OfficeScene.stepWalls(me, dt, instant)`(한 장마다, 0.18초에 걸쳐 턱 높이 `OFFICE_CURB_HEIGHT` 0.35 로). 북쪽 벽만 내려가고, 거기 건 보드 · 창 그림은 내려간 동안 감춘다 — **보드를 누르는 PR 은 내려간 벽의 보드가 안 보인다는 것을 알아야 한다.** 꾸미는 동안(벽 도구 빼고)은 방 사이 가로 벽을 모두 내려 둔다(`setWallsAllDown`). 세로 벽과 바깥 북쪽 벽은 내려가지 않는다.
- store 가 바뀐 것: `edit: {on, tool:'prop'|'floor'|'erase'|'wall', place, rot, tint, selectedId, wallKind, wallId, roomIndex, message}`. `setTool` · `chooseWall(kind)` · `pickRoom(i)` · `getFloorArea()` · `getWallTarget()` · `isDragging()`. `pointerDown/Move` 는 `OfficeAim` 을 받는다. 방 · 벽붙이 편집도 `commit` 한 번 = 되돌리기 한 단계 = 저장 한 번이다.
- 무대: 꾸미는 동안에만 휠로 물러난다 — `officeZoomView(scale, step)` 이 도트 굵기를 1까지 줄인 뒤 같은 그림판에 2 · 4배 범위를 담는다(`view.minify`). 바닥 도구에서는 카메라 범위가 `OFFICE_GROUND_MARGIN` 6칸 넓어지고 빈 땅 격자(`setGroundVisible`)가 보인다. 사무실이 화면보다 크면 카메라가 캐릭터를 따라간다(PR 1-1 의 `officeCameraFocus` 그대로). 바닥이 사라져 설 곳을 잃은 캐릭터는 `stepOfficeWalker` 가 가까운 빈칸으로 옮긴다.
- 화면 확인: 개발 손잡이에 `stats()` 의 `rooms · wallsDown · zoom · minify`, `zoomBy(±1)`, `setWallDrop(on)`(벽 가림 끄고 켜기 — 전후 비교)이 더해졌다. 화면 밖 창에서는 창 밖에서 마우스를 뗄 수 없으니 큰 네모를 끌기 전에 휠로 물러난다(`sendInputEvent` 의 `mouseWheel deltaY:-120` 이 물러나기).

### PR 1-4 도트 편집기 (`사무실/14-도트편집기`)
- **그림 자료의 모양** `src/shared/officeArt.ts`: 저장 파일 `%APPDATA%\Bflow-BGonly\office-art.<계정 id>.json` 한 줄 JSON `{ version:1, avatar: {D,U,L,R} | null, arts:[{id,data}], colors:['#rrggbb'] }`(배치 파일과 따로 — 그림이 커서. 200만 자 상한 `OFFICE_SAVED_ART`). 그림 한 장은 RGBA 를 base64 로 적은 글자(`officeBytesToBase64` · `officeBase64ToBytes`). 캐릭터는 32×48 포즈 넷(`OFFICE_AVATAR_POSES`), `avatar:null` 이면 기본 캐릭터. 직접 그린 그림은 `OFFICE_MAX_ARTS` 60개, 내 색은 12개까지.
- **그림의 id 가 종류와 크기를 말한다**: `art-s12-3` = 세워 두기(s) · 가로 1칸 · 세로 2칸 · 3번째, `art-f22-1` = 바닥에 깔기(f) 2×2칸(`officeArtId` · `officeArtShape`, 1칸 = 32점, 1×1~2×2). 사무실에 놓으면 `props[{kind: 그림 id}]` — 배치 파일의 모양은 그대로다(버전 1). `officeFurniture(kind)` 가 표에 없는 그림 id 도 받아 템플릿을 돌려준다: 세운 그림은 가로 칸×1칸 자리 · 지나갈 수 없음(`solid:'slim'`) · 돌리지 않음, 바닥 그림은 가로×세로 칸 · 밟고 지나감 · 돌릴 수 있음.
- **그림을 쥔 자리** `domain/officeArtStore.ts` 의 `OfficeArtStore({initial, writable, onCommit})`: `getState() {avatar, custom, arts, colors, rev}` · `piece(id)` · `avatarDoc(pose)` · `artDoc(id)`(편집기에 넘길 문서) · `touchAvatar(save)` · `touchArt(id, save)` · `createArt(kind, tw, th)` · `removeArt(id)` · `noteColor(hex)` · `library()`. 그림판(`OfficePixels`)은 그 자리에서 고치고 `rev` 로 알린다. 패널은 `subscribe`, 무대는 `watch(change)`(`{type:'avatar'} | {type:'art',id} | {type:'removed',id}`). 한 획이 끝날 때마다 `onCommit(library)` → 저장.
- 저장 사슬(PR 1-2 와 같은 길): 메인 `electron/officeLayoutStore.ts` 의 `createOfficeFileStore`(배치 · 그림이 같이 쓰는 틀) → `createOfficeArtFileStore(folder)` → 채널 `office-art:get` · `office-art:put`(세션 번호 확인) → preload `officeArtGet()` · `officeArtPut(값)` → 미리보기 가짜(localStorage `bflow:preview:office-art:<id>`) → 화면 쪽 `officeArtFile.ts`(`loadOfficeArt` · `saveOfficeArt` · `officeDecoWithArt` — 그림이 없는 가구는 배치에서 빼고, 그림 파일을 못 읽은 날은 가구만 감추고 배치를 덮어쓰지 않는다).
- 순수 모듈: `domain/officePixelEdit.ts`(`officeDab` · `officeDabLine`(굵기 1~3, 좌우 대칭) · `officeFlood` · `officeRectBetween` · `officeCopyRect` · `officeMoveRect` · `officeStamp` · `officeFlipInPlace` · `officePasteWhole` · `officePixelsBlank`), `domain/officePixelEditor.ts` 의 `OfficePixelEditor`(도구 `pen|erase|fill|pick|select`, 되돌리기 50단계, 포즈 복사 · 붙여넣기, 옆모습의 '반대쪽에도 같이', `key({code,…})`, `replaceAll`). 걷는 그림은 PR 1-1 의 `buildOfficeFrames` 그대로다.
- **편집기를 여는 방법**: ① 사무실 오른쪽 위 '내 캐릭터' 단추(들어올 수 있으면 누구나, 꾸미는 중에는 숨는다) → `ui/OfficeCharPanel.tsx`. ② 꾸미기 → 가구 도구 → '직접 그린 그림' → '그리기' 또는 '고치기'(꾸미기 권한자만) → `ui/OfficeArtSection.tsx` 의 `OfficeArtDraw`. 둘 다 `ui/OfficePixelPane.tsx` 의 `OfficePixelPane({editor, art, backdrop?, above?})` 하나를 쓴다. 새 편집 화면을 만들 때는 `new OfficePixelEditor({onChange, onColorUsed})` → `editor.open(문서)` → 닫을 때 `editor.close()`.
- **캐릭터 그림이 사무실에 반영되는 길**: 그림판에 찍는다 → `OfficePixelEditor` 가 `onChange` → `art.touchAvatar(save)` → `watch` → `OfficeStage.onArt` → `scene.setPersonArt(me, avatar)`(걷는 그림 열두 장을 같은 텍스처에 다시 담는다, 물체를 다시 짓지 않는다) → `wake()` 로 한 장 그린다. 직접 그린 그림은 `touchArt` → `scene.setArt(id, pixels)`(그림마다 텍스처 하나 — 놓아 둔 것이 모두 함께 바뀐다), 지우면 `store.dropKind(id)`(놓아 둔 것 지우기, 되돌리기 기록 비움) 다음에 `art.removeArt(id)` → `scene.dropArt`. **다른 사람의 캐릭터(2단계)도 `addPerson(art)` · `setPersonArt` 로 그린다.**
- 키: 편집기의 맨 바깥에 `data-office-keys` 를 달았다 — 포커스가 그 안에 있으면 무대가 키를 쓰지 않는다(`domain/officeInput.ts` 의 `KEY_OWNERS`). 키를 직접 쓰는 패널을 더하면 같은 속성을 단다. 단추를 `disabled` 로 바꾸면 포커스가 body 로 빠져 키가 무대로 가니 `aria-disabled` 를 쓴다.
- 화면 확인: 개발 손잡이에 `art`(store), `stats()` 의 `arts · avatarCustom` 이 더해졌다. 미리보기의 그림을 처음으로 돌리려면 `localStorage.removeItem('bflow:preview:office-art:1')`. 화면 밖 창에서 그림판을 끌 때는 `mouseMove` 에 `modifiers:['leftButtonDown']` 을 넣는다(그림판은 `event.buttons` 를 본다). 그림판의 한 점 크기는 CSS 변수 `--office-px-cell`.

### PR 1-5 보드와 내 자리 (`사무실/15-보드-내자리`)
- **보드를 여는 방법**: 보드 앞(같은 방, 북쪽 벽에서 `OFFICE_BOARD_REACH` 2.3칸 안)에서 F · 보드를 누르기 · 숫자키 1·2·3(4 = 내 자리 화면) · 아래 오른쪽 단추. 무대(`OfficeStage`)는 '열어 달라'고 알리기만 한다 — 옵션 `onOpenBoard(board, from)` · `onOpenDesk(from)` · `onClose()` · `onNotice(text)`, 그리고 `setOpen('board'|'desk'|null)`(열려 있는 동안 무대는 키를 받지 않는다. 보드 패널만 F 로 닫힌다) · `quick(target)` · `setBoards(content)`. 패널은 `OfficeView` 가 띄운다(한 번에 하나, 꾸미는 중에는 열리지 않는다): 화이트보드 `ui/OfficeWhiteboard.tsx`, 공지 · 일정표는 `ui/OfficeBoardPanel.tsx`(틀 `OfficeBoardPanel({title, from, reduce, onClose, size, actions?, status?})` — Esc · 바깥 누르기 · Tab 가두기 · 보드 자리에서 커지는 테두리 `OfficeGrow`). **공지는 지금 '준비 중'이다 — PR 1-6 은 `OfficeNoticeBody` 자리와 `paintOfficeBoardFace` 의 notice 갈래를 채우면 된다.**
- **F 규칙** `domain/officeInteract.ts` 의 `officeFAction(state)`: 열린 보드 닫기 → (손 놓기·던지기 — 3단계 자리) → 내 자리에 앉아 있으면 내 자리 화면 열기(일어나기는 이동키) · 다른 의자면 일어나기 → 사람 또는 보드(바라보는 쪽 먼저. **2단계는 `state.person` 에 닿는 사람을 넣기만 하면 된다** — 지금은 늘 null) → 내 자리에 앉기. 안내 글은 `officeFPrompt`. 같은 파일에 `officeBoardInReach` · `officeBoardAimed`(누른 곳의 보드) · `officeQuickTarget`(숫자키) · `officeQuickBoard`.
- **보드 번호와 저장 이름** `src/shared/officeBoards.ts`: 화이트보드의 번호 = 벽에 붙인 것의 id 숫자(`whiteboard-N`, 1~99. 새로 붙이면 비어 있는 가장 작은 수). **1번 = 기존 공유 화이트보드 그대로**(방 `bflow-whiteboard-shared`, 파일 `whiteboard-public.json`), N번(2~) = 방 `bflow-whiteboard-shared-N`, 파일 `whiteboard-public-N.json`(같은 공유 폴더). 1번만 같이 그리고(`officeWhiteboardMode` → `live`), 2번부터와 미리보기 실행은 저장만 한다(`file`: 열 때 읽고, 그린 뒤 0.8초와 닫을 때 쓴다 — 나중에 쓴 쪽이 남는다). 보드를 떼어도 파일은 남는다. 보관함 = 같은 폴더의 `whiteboard-snapshots/board-<번호>-<YYYYMMDD>-<HHMMSS>.png`(`officeSnapshotFileName` · `officeSnapshotOrder` 최근 것부터, 지우기 없음).
- 파일 채널: 메인 `electron/officeBoardFiles.ts`(`createOfficeBoardFiles(getSharedWhiteboardDir)`) → `office-board:read|write|snapshot-save|snapshot-list|snapshot-read`(세션 번호 확인. 쓰기의 임시 파일 이름은 쓸 때마다 다르다 — 기존 화이트보드의 `whiteboard-public.json.tmp` 와 겹치지 않게) → preload `officeBoardRead(n)` · `officeBoardWrite(n, data)` · `officeBoardSnapshotSave(n, png)` · `officeBoardSnapshotList()` · `officeBoardSnapshotRead(name)` → 미리보기 가짜(localStorage `bflow:preview:office-board:<n>`, 보관함은 탭 메모리).
- **벽의 판 그림** `render/officeBoardPaint.ts`: `createOfficeBoardFace` · `paintOfficeBoardFace(face, content)`(1칸 192점의 캔버스 — 선명한 층에 붙는다) · `renderOfficeWhiteboardPng`(사진 1920×1080). 장면의 `OfficeBoardPainter` 는 `(kind, 폭, 높이, 벽 물건 id)` 를 받는다. 내용(`OfficeBoardContent {whiteboards, whiteboardBg, month}`)은 `OfficeView` 가 읽어 `stage.setBoards` 로 넘긴다(바뀐 판만 다시 그린다. 화이트보드 파일은 들어올 때 · 패널이 저장할 때 · 창으로 돌아올 때(1분에 한 번까지)만 읽는다 — 일정 간격으로 훑지 않는다). 벽 달력은 `domain/officeCalendar.ts`(`officeBuildMonth` · `officeSharedEvents` — 팀이 같이 보는 캘린더만, 앱이 받아 둔 일정에서 고른다. 받아 둔 것이 없는 실행에서만 들어올 때 한 번 받는다 `officeCalendarNeedsLoad`).
- **내 자리 화면의 틀** `ui/OfficeDeskFrame.tsx`: 기존 `Dashboard` 를 고치지 않고 그대로 감싼다(`loadDashboardView`). 머리줄에 '사무실로 돌아가기(Esc)'와 '사무실을 열면 이 화면부터'(preferences.json 의 `officeStartAtDesk` — 켜 두면 `OfficeView` 가 무대를 세운 뒤 `stage.quick('desk')`). 위에 다른 창이 떠 있거나 글자 칸에 있으면 Esc 를 가로채지 않는다(`somethingOpenAbove` · `isOfficeTextEntry`). 틀의 조상에 transform 을 주지 않는다(대시보드 배경이 `fixed` 다). **대시보드에 위젯을 더하는 일은 이 파일을 건드리지 않는다.**
- 화이트보드 크기 셋 `OFFICE_WHITEBOARD_SIZES`(작게 3.5칸 · 보통 5×2.2칸 · 크게 7칸): `officeWallItemAdd(deco, kind, spot, size)` · `officeWhiteboardResize` · store 의 `chooseWallSize`. 화이트보드는 99개까지.
- 화면 확인: 개발 손잡이에 `stats().open · boards`, `boardRect(id)`(보드의 화면 자리), `quick(target)` 이 더해졌다. 미리보기의 보드 그림은 `localStorage.removeItem('bflow:preview:office-board:1')` 로 지운다. 화면 밖 창에서 화이트보드에 그릴 때는 `mouseDown` 에도 `modifiers:['leftButtonDown']` 을 넣는다(그림판이 포인터를 붙잡는다 — 없으면 도구 상자 위에서 획이 끊긴다). 같이 그리기(1번 보드의 `live`)는 미리보기 실행에서 열리지 않는다 — 진짜 앱에서 본다.

### PR 1-6 공지 게시판 (`사무실/16-공지게시판`)
- **서버 표(이 단계의 첫 서버 표)**: 마이그레이션 `DEVLOG/migrations/2026-12-11-office-notes.sql` — **운영 DB 미적용**(진행 담당이 적용한다). 새것만 더한다: 표 `office_notes`(RLS 켜짐 · 정책 0 · anon 직접 권한 없음 · 색인은 기본 키뿐), 함수 `office_notes_session_list|add|update|move|set_pinned|delete`(세션 토큰 래퍼) · `office_notes_notify_change()`, 트리거 `office_notes_notify_change`(내용 없는 신호 `office-notes-changed`, publication 없음). 되돌리기 SQL 은 파일 머리말. 확인은 `DEVLOG/verification/2026-12-11-office-notes-smoke.sql`(BEGIN…ROLLBACK).
- **권한**: 누구나 붙인다(100장, 제목 40자 · 글 300자 · 색 다섯) · 고치기 = 붙인 사람(버전이 다르면 PT409) · 지우기 = 붙인 사람과 관리자 · 고정 = 관리자 · 옮기기 = 누구나(고정된 것은 관리자). 요청 번호 = 메모 id(앱이 만든 UUID — 같은 붙이기가 두 번 와도 한 장). 게시판은 팀 전체에 하나다(벽에 여러 개 걸어도 같은 내용).
- **같이 쓰는 규칙** `src/shared/officeNotes.ts`(길이 · 색 · 문구 · 다듬기 · `canEdit|Delete|Pin|MoveOfficeNote` · `officeNotesFreshCount` — SQL 과 글자까지 같다. 바꿀 때는 둘 다, `tests/officeNotes.test.ts` 가 견준다).
- **채널**: 메인 `electron/officeNotesStore.ts`(RPC, 토큰은 여기서만) · `electron/officeNotesIpc.ts` → `office-notes:list|add|update|move|set-pinned|delete` + 방송 `office-notes:changed`(realtime.ts 의 `onOfficeNotesChange`) → preload `officeNotesList()` · `officeNotesAdd(id, draft, x, y)` · `officeNotesUpdate(id, version, draft)` · `officeNotesMove` · `officeNotesSetPinned` · `officeNotesDelete` · `onOfficeNotesChanged(cb)`.
- **서버 적용 전**: 함수가 없다는 답(42883 · PGRST202 · 42P01 · PGRST205)은 메인이 `OFFICE_NOTES_NOT_READY` 로 바꾼다 → 화면은 '서버 적용 전'(벽의 판에도 쪽지)으로 두고 신호가 와도 다시 부르지 않는다. '다시 확인'을 누르거나 사무실에 다시 들어올 때만 한 번 읽는다.
- **화면 쪽 자리** `domain/officeNoticeBoard.ts` 의 `OfficeNoticeBoard`(바로 보이고 실패하면 되돌림 · 신호는 0.3초 모아 한 번 읽기 · 같은 메모의 일은 차례로 보냄 · 메인의 세션이 다른 사람인 동안에는 기다리던 일도 새 일도 보내지 않음(`bridge.onSessionChanged`) · 고치기는 연 때 본 버전으로 보냄(`edit(id, draft, base)` — 쓰는 동안 다른 곳에서 바뀌면 PT409 → 새 내용을 읽어 두고 알림, 그 버전으로 다시 저장하면 감. 옮기기 · 고정의 답에 실린 버전은 '본 것'으로 치지 않음) · 일정 간격 읽기 없음 · `officeNoteSpot`). `OfficeView` 가 사무실에 들어올 때 하나 세운다. 패널은 `ui/OfficeNoticeBoard.tsx`(`OfficeNoticePanel` — 끌기 · 방향키 · 읽는 자리 · 쓰는 자리). `OfficeBoardPanel` 에 `onEscape`(안에 열어 둔 것부터 닫기)와 포커스 되가져오기가 더해졌다.
- **벽의 판**: `OfficeBoardContent.notice {status, notes, fresh}` → `paintNotice`. '새 메모 N' = 남이 붙인 것 중 내가 마지막으로 게시판을 열어 본 뒤의 것(이 PC 의 preferences.json `officeNotesSeen[계정 id]` — 남이 붙인 가장 새 메모의 시각. 내 메모의 시각은 답이 오기 전에는 PC 의 시계라 쓰지 않는다).
- **미리보기의 가짜 서버**: `src/mocks/officePreviewStore.ts` 의 `createOfficeNotesPreviewStore`(localStorage `bflow:preview:office-notes:v1` + Web Locks + BroadcastChannel `bflow:preview:office-notes:changed`, 서버와 같은 규칙 · 문구). 서버 적용 전 화면은 `localStorage.setItem('bflow:preview:office-notes:not-ready', '1')` 뒤 새로 고침. 미리보기의 설정은 창의 기억이라 새로 고치면 '새 메모'가 다시 센다.
- 화면 확인: `stats().notice {status, notes, fresh}`. 사무실은 한솔 계정에만 보여서 다른 사람의 메모는 저장소에 한 줄 더하고 BroadcastChannel 로 신호를 보내 흉내 낸다. SQL 을 실제로 돌리는 테스트(`tests/officeNotesDatabase.test.ts`)는 `BFLOW_PGLITE_MODULE` 이 있을 때만 돈다. **낙서 층은 만들지 않았다**(열린 질문).
- 함정: 앱의 엔진은 `<button>` 안의 flex 자식을 가로로 늘리지 않는다 — `align-items:stretch` 를 직접 적는다. 미리보기는 React StrictMode 라 처음 읽기가 두 번 보인다(빌드에서는 한 번).

### PR 1-7 방구와 환기 (`사무실/17-방구-환기`)
- **가스 계산** `domain/officeGas.ts`(순수, 테스트 `tests/officeGas.test.ts`): `new OfficeGas(grid, wallItems, before?)` — 방 모양이 바뀌면 새로 만들고 `before` 에서 열린 창문·방마다의 공기를 이어받는다(구름 모양은 버림). `fart(fart)` · `tick(dt, movers)`(1/30초 고정 걸음, 돈 횟수를 돌려줌) · `settle(seconds)`(쉬던 시간 채우기) · `setVentOpen(id, open)` · `ventOpen(id)` · `vents()` · `airAt(x, z)` → `OfficeAir {air, level 0~3, pct, venting, ventable, haze}` · `densityAt` · `live` · `pixels`(가스 칸마다 RGBA, 그림이 그대로 쓴다) · `rev`.
- **방구 하나의 모양(2단계에 메시지로 보낼 것)**: `OfficeFart { x, z, dir: 'U'|'D'|'L'|'R', color: '#rrggbb'(소문자), amount }` — `officeFart(from, color, amount = OFFICE_FART_AMOUNT 12)` 로 만들고 받은 쪽은 `parseOfficeFart(value)` 로 검사한다(양은 `OFFICE_FART_MAX_AMOUNT` 24 까지, 틀리면 null). 그 밖에 맞춰야 할 것은 **창문·테라스 문이 열렸는지**(벽 물건 id → 참/거짓)뿐이다. 구름 자체는 보내지 않는다(각자 계산).
- 격자: 1칸 = 4×4(`OFFICE_GAS_CELLS`). 벽은 `officeEdgePassable`(officeGrid.ts 에서 꺼냄)로 막고 문은 통과. 문으로 이어진 방들이 한 묶음 — 묶음에 보일 만큼 짙은 칸이 없으면(`OFFICE_GAS_VISIBLE_AT`) 격자 계산을 멈추고 방마다 숫자 하나(바탕 농도)로 넘긴다(바닥을 지워 한 방이 끊겨 있으면 끊긴 조각마다 — 공기와 환기를 조각별로 센다). 공기 단계는 방 평균 + 그 숫자(`OFFICE_AIR_AT` · `OFFICE_AIR_NAMES`).
- **환기구** = 바깥벽(`run.other < 0`)에 붙은 창문·테라스 문만: `officeVentRun(grid, item)`. 열린 상태는 저장하지 않는다(다시 들어오면 닫혀 있다).
- **F·누르기 규칙** `domain/officeInteract.ts`: `OfficeFState.vent {id, side}` → `{type:'vent'}`(보드 다음, 사람은 그 벽을 볼 때만 양보, 앉기보다 먼저) · `officeVentInReach`(네 벽 모두, `OFFICE_VENT_REACH` 1.9칸) · `officeNearerOnWall`(보드와 겹치면 옆으로 가까운 것) · `officeVentAimed`(마우스) · `officeVentName`.
- **그리기** `render/officeGasLayer.ts` `OfficeGasLayer`(낮은 겹 y 0.5 · 높은 겹 y 1.0, 띠 셋 + 점 가장자리, 그림판 안에 그린다) · 장면 `setGas(gas)` · `syncGas(calm)` · `setVentOpen(id, open)`(열린 그림은 `officeVentPixels(…, open)`) · `placePerson(…, lift)`. 그림판을 화면에 옮기는 재질이 `premultipliedAlpha` 가 됐다.
- **무대** `OfficeStage`: 공개 `fart()`(G · '방구' 단추, 0.8초 간격, 패널이 열렸거나 꾸미는 중이면 안 됨) · 옵션 `onAir(air)` → `ui/OfficeAirHud.tsx`(작은 신호 `createOfficeAirSignal`, OfficeView 의 state 가 아니다). **이제 한 장을 늘 그리지 않는다**: `mustDraw || active || wasActive || gasChanged` 일 때만 — 장면을 바꾸는 새 코드는 `wake()` 를 부르거나 `active` 에 넣는다. `busy` 에는 가스(`gas.live`) · 말풍선 · 공기가 아직 '상쾌함'이 아닌 동안이 들어간다(타이머 없음).
- **내 방구 색**: 내 캐릭터와 같은 파일 사슬(`OfficeSavedArt.gas?` → `OfficeArtStore.setGasColor(hex)` · `getState().gas`, 변경 종류 `'gas'`). 고르는 곳은 '내 캐릭터' 패널의 '내 방구 색'.
- 움직임 '최소': `gas.reduce`(흐름·휘젓기 없이 제자리에서 번짐) + 그림의 `calm`(일렁임 없음, 더 옅게) + 들썩임 없음.
- 화면 확인: 개발 손잡이 `fart()` · `toggleVent(id)` · `stats().gas {live, cells, level, pct, venting, open, stepMs, steps, here, color}` · `boardRect('window-1'|'terrace-1')`(벽 물건이면 다 된다). `place(x, z)` 는 막힌 칸이면 가까운 빈 칸으로 옮겨진다 — 놓은 뒤 `stats().me` 를 읽는다.
- 잰 값: 16×11 방(가스 칸 2,816) 가득일 때 계산 한 번 앱에서 평균 0.56~0.60ms(맛보기 0.55ms), node 에서 닫힘 0.6 · 환기 0.85ms. 함정: 앱의 엔진은 알약 너비를 잴 때 `flex-basis` 를 세지 않는다 — 폭이 정해진 자식은 `width` 로 준다.

### 2차 PR 2-1 붙여 깐 바닥과 보이지 않는 벽 (`사무실/21-바닥-이어붙이기`)
- **원인**: 빈 땅에서 끌어 깐 네모는 늘 새 방이 됐고, 방 사이에는 벽이 저절로 선다. 꾸미는 동안에는 그 벽이 낮은 턱으로 내려가 바닥이 이어져 보이는데 걸음은 막혔다. **저장 파일의 모양은 그대로다(버전 1) — 읽을 때 방을 합치지 않는다.**
- **바닥 깔기** `officeFloorPaint(deco, rect, fromRoom, { mode: 'join'|'new', start })`(`domain/officeRooms.ts`): 기본 `join` — 닿거나 겹치는 방이 넓어진다(벽 없음), 어디에도 안 닿으면 새 방. 두 방에 닿으면 끌기 시작한 칸에 가까운 방(같으면 더 길게 닿는 방 → 앞 번호)에 붙고 다른 방과는 벽이 남는다(결과의 `walled`). `new` 는 예전처럼 벽으로 나뉜 방. store: `edit.floorMode` · `setFloorMode(mode)`(꾸미기를 다시 켜면 `join`), 깔린 바닥 옆 빈칸 하나는 누르기만 해도 붙는다.
- **방 합치기** `officeRoomsMerge(deco, keep, absorb)` · `officeRoomNeighbors(rooms, i)` · store `mergeRoom(other)`(고른 방 `edit.roomIndex` 로 옆방을 들인다): 이름·색은 고른 방 것, 사라지는 벽의 문·보드는 지우고 가구·시작 자리·내 자리는 그대로, 되돌리기 한 단계. 거절 문구 `OFFICE_MERGE_REFUSAL`. 패널의 '방' 묶음에 '○○ 합치기' 단추(맞닿은 방마다 하나).
- **벽 평면도** `domain/officeWalls.ts`(새 파일, 순수): `officeWallPlan(grid, wallItems)` → `{ pieces: OfficeWallPiece[], posts: OfficeWallPost[] }` — 벽 조각이 어디에 서는지·만나는 자리(모서리·T자·네 방이 만나는 점·한 칸 튀어나온 곳)에서 누가 모서리를 채우는지·문 구멍. `officeWallAt(plan, x, z)`. 두께 `OFFICE_WALL_THICKNESS` 0.3. **장면(`OfficeScene.setRoom`)은 이 평면도대로만 상자를 세운다 — 벽 모양을 바꾸려면 여기를 고친다.**
- **문은 규칙 하나**: `officeDoorRun(walls, door)`(`officeGrid.ts`)을 걷기(`officeEdgePassable`)·그리기(평면도)·가스가 같이 쓴다. `officeWallRunAt` 은 벽붙이가 붙은 구간. **벽 모서리** `officeWallCorner(grid, vx, vz)`: 가로 벽과 세로 벽이 만나는 꼭짓점은 양쪽이 다 문이어도 몸이 지나가지 못한다(`officeHits`, 대각선 한 걸음 `officeCanStep`).
- **꾸미는 동안의 표시**: 내려 둔 방 사이 벽 위에 보라색 띠(`DIVIDER_MARK`, 문 자리는 비움) — 막는 것은 늘 보인다. `setWallsAllDown(true)` 일 때만 보인다.
- **가스** `new OfficeGas(grid, wallItems, before)`: 방이 넓어지거나 합쳐지면 양은 그대로 두고 새 모양에 나눈다(넓어진 만큼 옅어짐, 새 칸은 깨끗). 이어 붙인 바닥은 같은 공기, 남은 벽은 막고 문은 통한다.
- **고정한 약속(테스트)**: `tests/helpers/officeInvariants.ts` 의 `checkOffice(deco)` — (가) 걸음을 막는 변에는 벽이 그려진다 (나) 벽이 그려진 자리는 못 지나간다 (다) 벽 조각이 겹치거나 떠 있지 않다 (라) 저장→읽기가 같다 (마) 방·칸·벽붙이가 서로 맞는다. 방·벽을 건드리는 PR 은 새 모양을 이 함수에 넣어 본다. `tests/officeFloorFuzz.test.ts` 는 store 로 무작위 편집 12씨앗×90걸음마다 이 검사를 돌리고, 실패하면 씨앗과 순서를 찍는다(`OFFICE_FUZZ_SEED=n OFFICE_FUZZ_STEPS=n node --test ./tests/officeFloorFuzz.test.ts` 로 다시). 한솔의 실제 배치는 `tests/fixtures/office/layout-split-rooms-2026-12.json`(고치지 않는다 — 옛 파일 읽기의 기준).
- 함정: `officeWallSnap` 의 반올림이 `-0` 을 내면 저장한 것과 읽은 것이 달라 보인다(`+ 0` 으로 막음). 벽 검사는 띠의 한가운데가 아니라 ±0.04 에서 잰다(맞닿은 조각의 이음매). 화면 밖 창에서 바닥을 누를 때는 그 자리가 화면 안인지 먼저 본다(`toClient` 의 y 가 화면 높이면 안 눌린다).
- **미룬 것**: 사무실이 화면보다 깊을 때 남쪽 끝(마지막 반 칸쯤)에 선 캐릭터가 화면 아래에 걸린다 — `officeCameraFocus` 가 원근을 빼고 깊이를 계산해서다(1-1 부터, 첫 방에서도 같다). 카메라 PR 에서 `officeViewSpan` 의 남쪽·북쪽 깊이를 따로 계산하면 된다.

### 2차 2-4 화이트보드: 흰 종이와 그리기 보완 (`사무실/24-화이트보드`)
- **무엇이 사무실의 것이고 무엇이 팀과 같이 쓰는 것인가**: 획 · 레이어의 자료(`useWhiteboardEngine`), 같이 그리기 다리(`LiveWhiteboardSync`), 다른 사람의 커서(`CursorsOverlay`)는 팀 대시보드의 화이트보드 위젯과 같은 것을 그대로 쓴다. **그리는 화면만 사무실의 것으로 새로 뒀다**: 그림판 `ui/OfficeWhiteboardCanvas.tsx`, 도구 막대 `ui/OfficeWhiteboardBar.tsx`, 규칙 `domain/officeWhiteboard.ts`(순수, 테스트 `tests/officeWhiteboard.test.ts`), 그리는 함수 `render/officeWhiteboardPaint.ts`. 팀 위젯의 `WhiteboardCanvas` · `WhiteboardToolbar` · `LayerPanel` · `WhiteboardModal` 은 고치지 않았고 사무실 패널은 그것들을 가져오지 않는다(테스트가 고정). 공용 엔진에 더한 것은 `mutateStrokes(change)` 하나다(가장 새 목록을 받아 새 목록을 돌려주는 함수형 고치기 — 팀 위젯은 쓰지 않는다).
- **바탕** `officeWhiteboardPaper(saved)`: 설정(`preferences.json` 의 `whiteboardBgColor`)에 색이 있으면 그 색, 없으면 흰 종이(`OFFICE_WHITEBOARD_PAPER`). `OfficeView` 가 이 값 하나를 패널 · 벽의 판(`EMPTY_OFFICE_BOARDS.whiteboardBg`) · 사진(`renderOfficeWhiteboardPng`)에 넘긴다. **바탕색은 보드의 자료가 아니라 보는 사람의 설정이다** — 파일에도 방에도 적지 않는다. 팀 위젯의 기본 바탕(어두운 색)은 그대로다. 설정 화면의 '기본' 표시는 아직 어두운 색을 가리킨다(사무실만 '안 골랐으면 흰 종이'로 읽는다).
- **잉크 규칙** `officeShownInk(color, bg)`: 획의 색이 종이와 구분되지 않으면(명암비 `OFFICE_INK_MIN_CONTRAST` 1.3 미만) 그 종이의 잉크(`officeInkOn` — 밝은 종이면 `OFFICE_INK_DARK`, 어두운 종이면 흰색)로 바꿔 **그리기만** 한다. 저장하는 색은 바꾸지 않는다. 그래서 어두운 바탕에서 흰 펜으로 그려 둔 옛 그림이 흰 종이에서 보이고, 기본 펜은 옛 기본값 `OFFICE_LEGACY_PEN`(`#FFFFFF`) 그대로 저장된다(옛 버전과 팀 위젯의 어두운 바탕에서는 지금처럼 흰 선). 색 칸은 `officeInkSwatches(bg)` 여섯(첫 칸이 그 종이의 잉크). 패널 · 벽의 판 · 사진 · 보관함 그림이 모두 `paintOfficeWbStrokes` 하나로 그려 이 규칙이 어디서나 같다.
- **획은 예전 그대로 아홉 칸**(`id · points · color · width · layerId · tool · userId · userName · timestamp`)**, `tool` 은 `brush` 뿐**: 도형(직선 · 화살표 · 네모 · 원)은 `officeWbShapePoints` 가 브러시 획의 점들로 풀어 낸다. 새 획 종류도 새 칸도 없다 — 같이 그리기 다리의 `strokeToLb` 가 아홉 칸만 옮기고 옛 버전의 `drawStroke` 가 그대로 그린다(테스트가 두 소스를 고정). 새 도구를 더할 때도 이 규칙을 지킨다(글자 도구가 미뤄진 이유다 — 획으로 풀 수 없는 것은 옛 버전과 팀 위젯에서 사라진다).
- **지우개는 자국을 더하지 않는다** `officeWbErase(strokes, layerId, eraser, eraserWidth, newId)`: 지금 레이어에서 닿은 브러시 획을 빼고 남은 토막(`officeWbCut` — 새 id, 색 · 굵기 · 그린 사람 · 시각은 그대로)을 더한다. 사무실은 `tool: 'eraser'` 획을 만들지 않는다. 옛 버전과 팀 위젯이 남긴 지우개 자국은 그대로 그린다(레이어마다 따로 그려 그 레이어만 파낸다). **그 자국에 파인 획을 옮기거나 되살릴 때는 `officeWbLift`** 로 파인 곳을 뺀 토막으로 바꾼다 — 목록 끝에 다시 더해지면 자국보다 뒤가 되어 지워졌던 곳이 다시 보이기 때문이다.
- **한 일 = `OfficeWbOp { removed, added }`**: 그림판은 손을 뗄 때 한 번 `onCommit(op, select?)` 만 한다(그리는 동안에는 아무것도 내놓지 않는다 — 테스트가 고정). 패널(`ui/OfficeWhiteboard.tsx` 의 `commit`)이 `engine.mutateStrokes((list) => officeWbApply(list, op))` 로 적용한다. id 로 빼고 끝에 더한다. **고친 획은 새 id 로 낸다**(옮기기 `officeWbMoved`, 자르기) — 같이 그리기 다리는 id 의 더하기 · 빼기만 보내고 같은 id 의 내용 바뀜은 보내지 않는다.
- **되돌리기** `OfficeWbHistory`(`officeWbHistoryPush|Undo|Redo`, 100번): 패널을 연 동안 내가 한 일만 거꾸로 한다. 되돌릴 때 적용할 것(`step.back`)을 한 일과 따로 적는다 — 지운 것을 되살릴 때는 `officeWbLift` 를 거친 모양, 모두 지우기는 원래 목록 그대로. 레이어를 지우면 기록을 비운다(레이어 지우기는 되돌릴 수 없다). 엔진의 옛 `undo` · `redo` 는 사무실에서 쓰지 않는다.
- **같이 그리는 중에 목록이 바뀌는 경우**: 끌어 옮기는 동안 다른 사람이 지웠거나 잘라 바꾼 획은 옮기지 않는다(`officeWbPresent` — 목록이 바뀔 때와 손을 뗄 때 다시 본다. 패널의 `commit` 도 이미 없는 획은 '내가 뺀 것'에 적지 않는다). 되살릴 때 토막으로 바뀌어 나올 획(`officeWbLiftSwaps` 의 `swaps`)은 앞선 기록에서도 그 토막들로 바꿔 적는다(`officeWbHistorySwap` — 안 바꾸면 그 획을 그린 일을 되돌릴 때 옛 id 를 찾다가 토막이 보드에 남는다).
- **그림판**: 종이(`OFFICE_WB_PAGE` 1920×1080)를 화면에 맞춘다(`officeWbFit`, 창 크기가 바뀌면 다시 — 직접 확대하거나 옮긴 뒤에는 그대로). 캔버스 둘(아래 = 다 그린 획, 위 = 그리는 중 · 고른 것). **바뀔 때만 그린다** — `invalidate(main, top)` 가 `requestAnimationFrame` 을 한 번 부르는 유일한 자리다(가만히 있으면 0장). 휠 = 마우스 자리 기준 확대(`officeWbZoomAt`), Space · 휠 단추 = 옮기기. 펜은 `officeWbSmooth` 로 손떨림을 줄이고 손을 떼면 `officeWbFinishFreehand`(점 줄이기 + 소수 한 자리)로 내놓는다 — 보내고 저장하는 점이 준다. 펜 태블릿: 촘촘한 점(`getCoalescedEvents`) · 펜 뒤 지우개(button 5) · 펜을 쓴 뒤의 손바닥 터치 무시. 테마가 바뀌면 `<html>` 을 지켜보다 다시 그린다. 손잡이 `ref`: `fit()` · `zoomBy(step)` · `cancel()`.
- **고르기**: `officeWbPick`(위에 그린 것부터) · `officeWbInRect`(네모) · `officeWbSelectable`(보이는 레이어의 브러시 획만). 고른 것은 패널의 state(`selection`)이고, 목록에서 사라진 id 는 `chosen` 에서 빠진다.
- **키** `officeWbKey(event)`(`event.code` 로 읽는다 — 한글 자판에서도 같다): P · B 펜, E 지우개, L 직선, A 화살표, R 네모, O 원, V 고르기, `[` `]` 굵기, Ctrl+Z · Ctrl+Shift+Z · Ctrl+Y, Ctrl+A, Delete · Backspace, `+` `-` 확대 · 축소, `0` 맞춤. **F 는 쓰지 않는다**(보드를 닫는 키다). 글자 칸에서는 받지 않고(`isOfficeTextEntry`), 패널 맨 바깥에 `data-office-keys` 가 있다. Esc 는 `OfficeBoardPanel` 의 `onEscape` 로 안쪽부터: 작은 창 → 하던 것 → 고른 것 → 패널.
- **도구 막대**: 그림판 위의 얇은 한 줄(`.office-wb-bar` — 왼쪽 `.office-wb-side` 그리기 · 도형 · 고치기 · 색 · 굵기, 오른쪽 `--end` 되돌리기 · 레이어/모두 지우기 · 화면). 좁으면 오른쪽 묶음이 통째로 내려간다. 단추는 `aria-disabled`(`disabled` 를 쓰면 포커스가 body 로 빠진다), 마우스로 눌러도 포커스를 가져가지 않는다(`keepFocus`). 레이어는 작은 창(`LayerMenu`)으로 옮겼다. 작은 창은 `[data-wb-menu]` 밖을 누르면 닫힌다.
- **건드리지 않은 것**: `LiveWhiteboardSync.tsx` · `src/liveblocks.config.ts` · 방에 들어가고 나오는 때 · 파일 형식(`WhiteboardData`) · 보관함 PNG. 같이 그리는 방으로 나가는 것은 지금까지처럼 손을 뗄 때의 획 더하기 · 빼기와 내 커서(자리는 정수로 보낸다)뿐이다.
- **알아 둘 한계**: 자르거나 옮기거나 되살린 획은 그 레이어의 맨 위로 온다(목록 끝에 더해져서). 지우개는 지금 레이어만 지운다(긋는 동안의 미리보기는 모든 레이어를 덮어 보인다). 같이 그리는 보드에서 '모두 지우기'를 되돌리면 획을 한꺼번에 다시 보낸다. 획이 아주 많은 보드(3,000개)에서 지우개 한 번은 약 80ms.
- **미룬 것(순서대로)**: 글자 넣기 → 고른 것 복사 · 붙이기 · 방향키로 조금씩 옮기기 → 크기 바꾸는 손잡이 → 펜 압력(획에 굵기 칸이 하나뿐이다). 팀 위젯의 기본 바탕을 흰 종이로 바꾸는 것은 한솔의 결정 대기 — 기본값은 세 곳(`WhiteboardCanvas.tsx` · `WhiteboardWidget.tsx` 의 `?? '#1A1D27'`, `components/settings/ThemeSection.tsx` 의 `DEFAULT_WB_BG`)이고, 팀 위젯의 기본 펜이 흰색이라 그릴 때 `officeShownInk` 같은 잉크 규칙도 같이 넣어야 한다(안 넣으면 흰 종이에 흰 펜).
- 화면 확인: 개발 손잡이 `window.__bflowOfficeWb.stats()` → `{strokes, points, selected, view, mainPaints, topPaints, lastMainMs, frames}`(개발 실행에서만). 미리보기 실행은 모든 보드가 저장만 하는 방식(file)이라 같이 그리기는 진짜 앱에서 본다. 잰 값: 획 600개 · 점 24,000개에서 아래 캔버스 한 번 그리기 약 1.6ms, 가만히 있을 때 0장.

### 2차 2-2 시점 조절 (`사무실/22-시점-조절`)
- **시점 = `OfficeViewAngle { tilt, fov }`**(`domain/officeCamera.ts`): 기울기 30~80°(1° 눈금) · 원근 0~60(2 눈금, 0 = 원근 없음 — 화각 2°로 흉내). 기본 `OFFICE_VIEW_DEFAULT` {50, 26}, 미리 정한 셋 `OFFICE_VIEW_PRESETS`(flat {62, 0} · dp {50, 26} · deep {40, 46}). `officeViewAngle(tilt, fov)` 가 눈금에 맞추고 `parseOfficeViewAngle(value)` 는 틀린 모양을 기본으로 읽는다.
- **보는 사람의 것, 이 PC 의 설정**: `preferences.json` 의 `officeView`(`settingsService.ts` 의 `UserPreferences` 에 칸 하나) — `officeViewPrefs.ts` 의 `officeViewFromPrefs(prefs)` · `saveOfficeView(bridge, angle)`(읽고 → 그 칸만 바꿔 쓰기). **방 배치 파일(`office-layout`)에도 그림 파일에도 넣지 않는다**(테스트가 고정). 계정이 아니라 PC 단위다. 2단계에서 다른 사람에게 보내지 않는다 — 사람마다 다른 시점으로 같은 방을 본다.
- **카메라 계산은 전부 기울기 · 원근을 받는다**(뒤의 두 인자, 안 주면 기본): `officeCameraFocus` · `officeViewFits` · `officeCameraPose` · `officeScreenPoint`(세계 → 화면) · `officeFloorPoint`(화면 → 바닥). 안쪽의 `optics()` 가 원근을 한 번 깎는다 — **카메라는 바닥에서 벽 높이의 두 배(6칸) 아래로 내려오지 않는다**(좁은 화면에서 원근을 올리면 어느 값부터 화면이 같다. 막대의 숫자는 그대로 올라간다).
- **벽 가림은 카메라의 눈으로**: `officeWallHides(wall, me, eye?)` — 눈(`pose.position`)에서 내 발까지 그은 선이 그 벽의 윗선 아래를 지나면 가린다. `eye` 를 안 주면 예전 상수(`OFFICE_WALL_HIDE_REACH`). `officeBoardInReach` · `officeBoardAimed` · `officeVentAimed` · 장면의 `stepWalls(me, dt, instant, eye)` 가 같은 눈을 받는다(무대의 `this.eye`). 새 판정을 더할 때도 `this.eye` 를 넘긴다.
- **사람(과 세워 둔 도트 그림)은 화면을 향해 선 그림**이라 기울기가 어떻든 화면에서 같은 키다. 그 그림에 맞추는 것(말풍선, '내 자리 화면'이 펼쳐지는 자리)은 세계의 높이가 아니라 `OfficeStage.project(x, y, z, up)` 의 `up`(화면 위쪽으로 몇 칸)으로 올린다 — 말풍선 `BUBBLE_UP` 1.4. 카메라의 북쪽 끝도 벽의 윗선과 '벽에 붙어 선 사람의 머리 + 말풍선'(`PERSON_TOP` 1.9) 가운데 화면에서 더 높은 쪽으로 잡는다(위에서 내려다보면 벽은 낮아지고 사람은 그대로라서).
- **무대** `OfficeStage`: 옵션 `viewAngle`(첫 장부터 그 시점) · `setViewAngle(angle, instant)`(막대 = `instant` 참, 미리 정한 시점 = 거짓 → `easeOfficeViewAngle` 로 1초쯤, 움직임 '최소'면 바로). 시점이 바뀌는 장에는 보는 점도 바로 붙인다(둘이 따로 따라오면 방이 출렁인다). 도착하면 반복을 쉰다(`!turned.settled` 가 `active` 에 들어 있다). `stats().angle {tilt, fov, moving}`.
- **화면**: 오른쪽 위 '시점' 단추(`.office-view-toggle`) → `ui/OfficeViewPanel.tsx`(꾸미기 패널의 틀 `.office-deco` 을 그대로 쓴다 — 패널은 한 번에 하나, 꾸미는 동안에는 숨김). 저장은 손이 멈추고 0.4초 뒤 한 번 + 사무실을 나갈 때(`VIEW_SAVE_MS`). 저장에 실패하면 알리기만 하고 화면은 그대로 둔다(들어올 때 읽혔던 설정 파일이 이번에 읽히지 않으면 적지 않는다 — 시점만 든 파일로 덮어쓰면 다른 설정이 사라진다). 막대는 진짜 `<input type="range">`: 포커스가 있는 동안 방향키는 막대의 것이고, 마우스를 떼면 포커스를 무대로 돌려준다(`onSettle`).
- **도트 굵기 조절은 넣지 않았다**: 굵기는 창 크기로 자동(`officeDotScale`)이고 꾸미기에는 휠로 물러나기가 있다. 따로 두면 셋이 서로 싸운다.
- 함정: `index.css` 의 `input[type="range"]` 가 바탕을 칠한다 — 막대의 규칙은 선택자를 한 단 더 붙여야 이긴다(`.office-view-dial .office-view-range`). 화면 밖 창에서 막대를 끌 때는 `sendInputEvent` 가 아니라 디버거의 `Input.dispatchMouseEvent`(눌린 단추 상태가 있어야 손잡이가 잡힌다). 가구는 반 칸 눈금에 붙는다(누른 자리 − 반 칸을 반올림).
- 화면 확인(1280×720 · 1000×620, 끝값 30/80 × 0/60 과 셋): 바닥 눌러 걷기 · 보드 · 창문 · 꾸미기에서 누른 자리에 놓기 · 벽붙이 고르기가 모두 맞고, 방 귀퉁이와 북쪽 벽에서 발 · 머리 · 말풍선이 화면 안. 테스트 `tests/officeViewAngle.test.ts`(값 · 저장 · three 카메라와 견주기 · 소스의 약속), `tests/officeCamera.test.ts`(무작위 1,500가지에서 담기는지 · 따라가는지).

### 2차 2-2 검증에서 고친 것 (`사무실/22-시점-조절-검증`)
재는 법: 한솔의 배치(가구는 뺌)에서 캐릭터를 한 색으로 칠해 276자리에 세우고, 화면에 보이는 점의 수를 '다 보일 때'와 견준다(93% 아래면 어딘가 가린 것). 시점 15가지(기울기 30 · 40 · 50 · 62 · 80 × 원근 0 · 26 · 60).
- **가파른 시점은 원근을 덜 준다**(`optics()` 의 둘째 한도, `domain/officeCamera.ts`): 기울기 + 화각의 절반이 90°를 넘으면 카메라가 화면에 담긴 바닥보다 북쪽에 놓여 방을 뒤에서 본다 — 남쪽 방에 서면 앞의 벽이 몸을 가렸다(80/60 에서 67자리, 가장 나쁜 곳 60%). `tan(화각/2) ≤ cos/sin` 으로 깎는다: 기울기 60까지는 60 그대로, 70에서 40, 80에서 20. 막대의 숫자는 그대로 올라가고 화면만 같다(카메라 높이 한도와 같은 방식). 미리 정한 셋은 그대로다.
- **벽 가림은 벽의 내 쪽 면에서 잰다**: `officeWallHides` 가 눈 → 발 선의 높이를 벽의 선이 아니라 거기서 두께(`OFFICE_WALL_THICKNESS`)만큼 내 쪽에서 잰다. 선에서 재면 그만큼 늦게 내려가 기본 시점에서도 발이 묻혔다((8.5, 9.5) 에서 87%).
- **세워 둔 그림(사람 · 가구 도트)의 깊이는 점마다 계산한다**(`render/officeTexture.ts`): 그림은 '발 자리에 똑바로 선 판'처럼 가려져야 한다. 예전에는 화면 세로 거리를 `stretch`(최대 3)배 해서 흉내 냈는데, 기울기 70° 위(3배로 모자람)와 원근이 있을 때 화면 아래쪽(거기서는 시선이 더 가파르다)에서 등 뒤의 벽에 그림의 띠가 묻혔다(62/60 남쪽 방 76%, 80/0 은 81%). 지금은 조각 셰이더가 '그 점의 시선이 판과 만나는 자리'의 깊이를 `gl_FragDepth` 로 쓴다(판의 깊이는 화면에서 곧게 변해서 꼭짓점 사이를 그대로 이어도 정확하다). **`stretch` uniform 과 `OfficeCameraPose.stretch` 는 없앴다.** 발이 카메라 발밑이거나 그 남쪽(가장 가파른 시점의 화면 맨 아랫줄)이면 그림 전체를 맨 앞에 그린다 — 이 갈래를 빼면 그 자리의 화분이 통째로 사라진다. `vec4 bb = …` 줄은 `officeViewAngle.test.ts` 가 고정하고 있다.
- **보드는 그려진 자리에서 눌린다**: `officeBoardFaceZ(grid, item)`(`domain/officeInteract.ts`) — 방 사이 벽에 건 보드는 벽의 선에서 두께의 절반 + 0.06 앞에 그려진다(`OfficeScene.addBoard`). `officeBoardAimed` 와 무대의 `boardRect`(패널이 자라나는 자리)가 이 면을 쓴다. 선에서 재던 때는 위에서 내려다볼수록 그려진 종이의 아래쪽이 안 눌렸다(80/0 에서 위 40%만 열림).
- **남쪽 턱의 창문(턱 위의 유리 띠)은 그려진 턱과 띠에서 눌린다**(`officeVentAimed`): 예전에는 '벽 선에 세운 면의 0.6칸'으로만 쟀다 — 기본 시점에 맞춘 값이라 위에서 볼수록 그려진 띠에서 벗어났고(62/60 과 기울기 70 위로는 띠 전체가 안 눌림, 기본 시점에서도 띠의 남쪽 면은 안 눌림) 옆에서 볼수록 그 앞의 바닥을 먹었다(기울기 30 에서 한 칸 — 거기를 눌러도 걷지 않고 창이 열렸다). 지금은 턱 + 띠의 상자(벽 선에서 남쪽으로 벽 두께, 높이 `SOUTH_STRIP_DRAWN` 0.45)를 가리켜도 그 창이고, 면으로 받아 주는 바닥은 턱 앞 반 칸(`SOUTH_STRIP_FLOOR`)까지다. 북쪽 창 · 테라스 문 · 옆벽 창은 그려진 자리와 눌리는 자리가 맞는다(확인만).
- **시점 패널**: 고른 시점 줄의 값(옅은 글자)이 어두운 화면에서 대비 4.3 : 1 이었다 — 그 줄에서만 본문 글자색을 쓴다(`.office-view-preset[aria-pressed="true"] span`). 같은 모양(고른 줄의 옅은 글자)이 꾸미기 목록 · 화이트보드 목록에도 있다(`.office-deco-item[aria-pressed="true"] span` — 그쪽은 건드리지 않았다).
- 함정: 원근이 있으면 벽의 보드는 화면에서 기울어진 네모다(위아래 변은 수평, 옆 변은 화면 가운데 아래로 모인다) — `boardRect` 는 네 귀퉁이를 감싸는 네모라서 그 귀퉁이는 빈 벽일 수 있다. 화면 확인에서 보드를 누를 때는 네 귀퉁이를 따로 구해 그 안을 누른다. 개발 손잡이 `boardRect(id)` 는 보드의 면(벽 선 + 0.06)에서 잰 것이라 창문(벽 선 + 0.02 에 그리고 벽 선에서 눌림)에 쓰면 기울기 80 에서 4px 어긋난다 — 창문은 열었을 때 바뀌는 점을 찾아 누른다. 화면을 통째로 찍으면 안내 글 · 단추 · 공기 표시도 같이 찍히고(공기 표시는 누름을 받지 않아 `elementFromPoint` 로는 안 걸린다), 방구의 말풍선은 0.2초 폴짝 뛰는 동안 같이 뜨므로 내려온 뒤에 잰다.
- **'원근 없음'에서는 옆벽(동 · 서)의 창문이 보이지 않는다**: 옆벽의 창은 벽의 안쪽 면에 그리는데 원근이 없으면 그 면이 화면에 1~2px 로 선다(바닥의 햇빛과 F 는 그대로). 고치려면 벽 윗면에도 유리를 그려야 한다 — 벽에 붙인 것을 그리는 쪽(`addVent`)의 일이라 손대지 않았다.
- **못 고친 것(벽 모양 쪽의 일)**: 세로 벽(동 · 서)은 내려가지 않는다(1-3 의 설계). 방이 꺾인 자리의 세로 벽 바로 옆에 서면 원근 때문에 몸이 벽 뒤로 들어간다 — 한솔의 배치에서 기본 시점 12자리(가장 나쁜 곳 68%, (5.3, 12.5)), 62/60 은 6자리(63%), 30/60 은 51자리(36%, 서쪽으로 튀어나온 곳 (−2.5, 8.7)). 기울기 80 에서는 3자리(90%)뿐이다. 고치려면 `officeWallHides` 와 `stepWalls` 가 세로 벽도 받아야 한다.
- 화면 확인에서 더 본 것(고칠 것 없음): 창 크기를 살아 있는 채로 바꾸기(1280×720 → 900×600 → 1600×900 → 1024×768 → 760×520 → 되돌리기, 시점 넷)에서 걷기 · 보드 누르기 · 멈춘 뒤 그리지 않기가 그대로이고 빠르게 여러 번 바꿔도 빈 점이 없다. 화면 배율 1.25 · 1.5 도 같다. 남쪽 창의 띠는 왼쪽 끝 1px(도트의 반)만 안 눌린다 — 누른 자리 그대로 시선을 쏘고 그림은 도트 가운데로 그려서다. 고치기 전 · 뒤 그림 `docs/superpowers/mockups/office-night/2-2-verify-before-after.jpg`.
- 테스트 `tests/officeViewVerify.test.ts`: 위 것들의 가장 작은 재현 + three 카메라로 다시 계산한 값과 견주기(판의 깊이 = 시선이 판과 만나는 자리의 깊이, 화면 크기 셋 × 시점 35가지에서 묻히는 줄 0, 앞에 선 가구 · 벽은 시선이 지나가는 줄만 가림, 남쪽 창의 띠는 화면 크기 셋 × 시점 24가지 × 선 자리 넷에서 모두 그 창).
