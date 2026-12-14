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
- **벽 가림을 정하는 자리**: `domain/officeCamera.ts` 의 `officeWallHides(wall{line,from,to}, me{x,z})` — 가로 벽의 북쪽으로 `OFFICE_WALL_HIDE_REACH`(≈2.5칸) 안, 옆으로 `OFFICE_WALL_HIDE_SIDE`(0.6칸) 안에 서 있으면 가려진 것. 적용은 `OfficeScene.stepWalls(me, dt, instant)`(한 장마다, 0.18초에 걸쳐 턱 높이 `OFFICE_CURB_HEIGHT` 0.35 로). 북쪽 벽만 내려가고, 거기 건 보드 · 창 그림은 내려간 동안 감춘다(**문은 감추지 않는다** — 4차 4-2 부터 문틀과 문짝은 벽과 함께 내려가는 묶음 밖에 있어 낮춘 벽에도 서 있다) — **보드를 누르는 PR 은 내려간 벽의 보드가 안 보인다는 것을 알아야 한다.** 꾸미는 동안(벽 도구 빼고)은 방 사이 가로 벽을 모두 내려 둔다(`setWallsAllDown`). 세로 벽과 바깥 북쪽 벽은 내려가지 않는다.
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

### 2차 2-1 독립 검증 (`사무실/21-바닥-이어붙이기-검증`)
- **따로 만든 자** `tests/helpers/officeSpaceProbe.ts`: 만든 쪽의 `checkOffice` 는 벽 평면도(`officeWallPlan`)를 믿고 잰다. 이 자는 평면도를 거치지 않는다 — 방의 네모에서 칸 지도를 따로 세고(`spaceModel` · `edgeState`), **장면에 실제로 선 상자**(`createProbeScene` → `sceneWalls`)와 걷기(`officeHits`) · 길(`findOfficePath`) · 가스를 그 지도와 견준다. `probeOffice(layout, random, { scene, heavy })` 가 문제를 글로 돌려준다(빈 배열이면 통과): 막힌 변마다 선 벽이 있다 / 선 벽 속에는 설 수 없다 / 보이지 않는 것이 막지 않는다 / 상자가 겹치거나 뜨지 않는다 / 같은 방은 걸어서 이어진다 / 내려 둔 벽에는 보라색 띠가 있다 / 가스는 벽을 넘지 않는다. 벽 모양이나 문틀을 고치면 이 자도 같이 돌린다.
- **무작위 편집 + 실제 걷기** `tests/officeSpaceProbeFuzz.test.ts`(만든 쪽과 다른 난수 · 씨앗 · 연산 비중, 가구와 화이트보드 크기까지, 걸음마다 저장 · 되돌리기 · 자 · 걷기): 기본 9씨앗 × 60걸음. 다시 돌리기 `OFFICE_PROBE_SEED=n OFFICE_PROBE_STEPS=n node --test ./tests/officeSpaceProbeFuzz.test.ts`, 여러 씨앗 `OFFICE_PROBE_RUNS=n`, 실패한 배치를 파일로 `OFFICE_PROBE_DUMP=경로`, 연산별 횟수 `OFFICE_PROBE_TALLY=1`. 밤에 150씨앗 × 120걸음을 돌려 통과(약 4분).
- **고친 것 넷**(재현 테스트 `tests/officeSpaceBreak.test.ts`):
  - **옆방을 건너가 깐 바닥** `officeFloorPaint`: 새로 깔린 칸을 변으로 이어진 덩어리(`patches`)로 나눠 **덩어리마다 자기가 실제로 맞닿은 방에 붙인다**. 시작한 방에 닿은 덩어리는 전처럼 그 방의 것이고, 어디에도 닿지 않는 덩어리만 시작한 방에 남는다. 예전에는 전부 시작한 방에 붙어, 옆방 너머의 칸이 '걸어갈 수 없고 닿은 방과는 벽으로 갈린 섬'이 됐다. 결과에 `joined: number[]`(바닥을 받은 방들, `room` 이 맨 앞)이 생겼고 안내 글은 그 방을 모두 적는다(`넓혔어요: 사무실 · 방 2(5칸).`). `walled` 는 '어느 덩어리와도 벽으로 나뉜 방'이다.
  - **나란한 문** `OfficeScene.setRoom`: 문 둘 이상을 틈 없이 붙여 달면 사이의 문틀 기둥은 세우지 않는다(넓은 문 하나). 예전에는 기둥이 길 한가운데에 서고 캐릭터가 그것을 뚫고 지나갔다. 걷기 규칙은 고치지 않았다 — 문 사이의 꼭짓점은 원래 지나갈 수 있었다.
  - **겹쳐 적힌 옛 배치에서 걷어 내기** `officeFloorErase`: 걷어 낸 네모를 덮고 있던 방은 칸을 잃지 않았더라도 네모를 다시 적는다(안 그러면 걷어 낸 칸이 뒤 방의 바닥으로 되살아난다). 지금의 편집기는 겹친 네모를 만들지 않지만 읽기는 받아 준다.
  - **한 칸 누르기의 안내**: 방 모양 한도(네모 32개)에 걸려 못 붙였으면 '한 번 눌러도 붙어요'가 아니라 그 까닭(`OFFICE_FLOOR_REFUSAL.complex`)을 알린다.
- **저장 파일의 모양은 그대로다** — 넷 다 편집할 때의 규칙이고 읽기 · 쓰기는 건드리지 않았다. `tests/officeRooms.test.ts` 의 한 줄은 옛 동작(섬)을 기대하고 있어 새 약속으로 고쳤다.
- **알고도 두는 것**: ① 바닥을 눌러 걸을 때 첫 걸음이 오목한 벽 모서리를 최대 0.09칸 스친다(1-1 부터 — `findOfficePath` 의 첫 구간이 `officeSegmentHits` 를 0.25칸마다만 잰다. 도착한 자리는 늘 깨끗하고 화면에서는 보이지 않는다. 고치려면 첫 구간을 몸의 네 귀퉁이로 잰다). ② `officeWhiteboardResize` 가 `-0` 을 낼 수 있다(2-4 의 것, 파일에는 `0` 으로 적힌다).
- 화면 확인(화면 밖 창, 한솔의 배치 사본): 옆방을 건너 끌기 → 안내 글 · 걸어 들어가기 · 되돌리기, 문 셋 나란히 → 문과 문 사이로 걷기, '방 2 합치기' 한 번 → 되돌리기 · 다시 하기 → 꾸미기를 끝내고 옛 벽 자리를 키와 누르기로 건너기. 캡처 `docs/superpowers/mockups/office-night/2-1-verify-merged-walk.jpg`. 함정: 이 배치는 남쪽 벽(z = 13)이 화면 맨 아래에 걸려, 캐릭터를 벽 바로 위 칸에 세워야 그 벽이 눌린다.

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
- **알아 둘 한계**: 같이 그리는 1번 보드에서 자르거나 옮기거나 되살린 획은 그 레이어의 맨 위로 온다(목록 끝에 더해져서 — 파일에 쓰는 보드는 제자리에 들어간다, 아래 '2차 2-4 검증'). 지우개는 지금 레이어만 지운다(긋는 동안의 미리보기는 모든 레이어를 덮어 보인다). 같이 그리는 보드에서 '모두 지우기'를 되돌리면 획을 한꺼번에 다시 보낸다. 획이 아주 많은 보드(3,000개)에서 지우개 한 번은 약 80ms.
- **미룬 것(순서대로)**: 글자 넣기 → 고른 것 복사 · 붙이기 · 방향키로 조금씩 옮기기 → 크기 바꾸는 손잡이 → 펜 압력(획에 굵기 칸이 하나뿐이다). 팀 위젯의 기본 바탕을 흰 종이로 바꾸는 것은 한솔의 결정 대기 — 기본값은 세 곳(`WhiteboardCanvas.tsx` · `WhiteboardWidget.tsx` 의 `?? '#1A1D27'`, `components/settings/ThemeSection.tsx` 의 `DEFAULT_WB_BG`)이고, 팀 위젯의 기본 펜이 흰색이라 그릴 때 `officeShownInk` 같은 잉크 규칙도 같이 넣어야 한다(안 넣으면 흰 종이에 흰 펜).
- 화면 확인: 개발 손잡이 `window.__bflowOfficeWb.stats()` → `{strokes, points, selected, view, mainPaints, topPaints, lastMainMs, frames}`(개발 실행에서만). 미리보기 실행은 모든 보드가 저장만 하는 방식(file)이라 같이 그리기는 진짜 앱에서 본다. 잰 값: 획 600개 · 점 24,000개에서 아래 캔버스 한 번 그리기 약 1.6ms, 가만히 있을 때 0장.

### 2차 2-4 검증: 겹친 순서 · 옛 버전의 그리기 코드 (`사무실/24-화이트보드-검증`)
- **겹친 순서(파일에 쓰는 보드만)** `officeWbApply(strokes, op, inPlace)`: `inPlace` 를 켜면 자른 토막 · 옮긴 획 · 되살린 획이 끝이 아니라 원래 획의 자리에 들어간다 — 굵은 띠 위에 쓴 글씨가 띠를 조금 지웠다고 띠 밑으로 내려가지 않고, 되돌리면 목록의 순서까지 전과 같다. 자리를 찾는 순서: ① `op.before`(더할 획 id → 그 획 바로 뒤에 남는 획 id, 뒤에 아무것도 없으면 `OFFICE_WB_SEAT_END`) ② 적혀 있지 않으면 이번에 빠지는 '한 핏줄'의 획 가운데 맨 앞의 것이 있던 곳(레이어 · 그린 사람 · 시각 · 색 · 굵기 · 도구가 같은 획 — 토막과 옮긴 획은 원래 획의 이 값을 그대로 지닌다) ③ 둘 다 없으면 끝. **`before` 는 일을 만드는 쪽이 `officeWbSeats(strokes, removed, swaps?)` 로 적는다**: 지우개의 토막(`officeWbErase`), 옮긴 획(`officeWbMove(strokes, targets, dx, dy, newId)` — 그림판이 손을 뗄 때 부른다), 되살릴 획(패널의 `commit`). 다시 하기는 그 일의 `before` 를 그대로 쓴다(`officeWbHistoryRedo`). ②만으로는 모자라다 — 한 획에서 나온 토막들이 목록의 여러 곳에 흩어져 있는 보드(이 규칙이 생기기 전에 고친 보드, 같이 그리던 보드의 사본)에서 그것들을 함께 옮기면 한곳으로 모인다(코덱스 1바퀴). 같은 자리에 들어갈 획들은 `before` 에 적힌 순서(= 목록의 순서)대로 놓인다 — 고른 순서와 상관없이 되돌리면 전과 같다. 그 레이어에 옛 지우개 자국이 남아 있으면 마지막 자국의 뒤로 민다(자국은 제 앞의 획을 파낸다 — 앞에 넣으면 옮겨 온 획이 다시 파인다). 새로 그린 획은 언제나 끝(맨 위)이다. 패널은 `const inPlace = !live` 로 켠다.
- **같이 그리는 1번 보드는 지금까지처럼 끝에 붙는다**: 거기서는 순서를 같이 그리기 서비스가 정한다(다리 `LiveWhiteboardSync` 가 방의 순서로 목록을 통째로 다시 채운다 — 제자리에 넣어도 곧 끝으로 간다). 자리를 맞추려면 획에 '순서' 칸이 있어야 하는데 옛 버전이 모르는 칸이다. 팀 PC 가 모두 새 버전이 된 뒤에 정할 일이다.
- `OfficeWbOp.before` 는 되돌리기 기록(메모리)에만 있다. 획 · 파일 · 방으로는 나가지 않는다(테스트가 고정). 같이 그리는 보드에서는 보지 않는다(되살릴 자리는 적지도 않는다). `officeWbHistorySwap` 은 기록을 고쳐 적을 때 이 칸도 따라 고친다 — 뒤 이웃으로 적어 둔 획이 토막(새 id)으로 되살아나게 됐으면 그 첫 토막을 가리키게, 자리의 주인이 토막이 됐으면 토막마다 같은 자리로.
- **옛 버전의 그리기 코드를 그대로 돌려 보는 테스트** `tests/officeWhiteboardReleased.test.ts` + `tests/fixtures/office/whiteboardReleased.ts`: fixture 는 origin/main c16537d7(v1.154.0)에서 그대로 뜬 `drawStroke` · `drawStrokePreview` · `strokeToLb` · 방에서 받은 획을 읽는 줄 · v1.154.0 사무실의 벽 판 `paintWhiteboard` 다(앞에 `export` 만 붙였다 — 고치지 않는다). 사무실이 만드는 모든 획(펜 · 점 · 도형 넷 · 옮긴 것 · 자른 토막 · 자국에서 떼어 낸 것)을 그 코드에 넣어 '오류 없이, 같은 점 · 같은 색 · 같은 굵기의 브러시 선으로' 그려지는지, 방을 거쳐 돌아온 것이 아홉 칸 그대로인지, 옛 버전이 더한 획(소수가 긴 좌표 · 지우개 자국 · 새 레이어)이 든 파일을 새 버전이 읽고 그리고 자르는지를 본다. 위젯의 그리기 코드를 고치면 첫 테스트가 '배포된 것과 달라졌다'고 알린다 — fixture 를 따라 고치지 말고, 옛 버전이 새 자료를 그릴 수 있는지부터 본다. 2-5 가 다리의 보내는 줄에 점 줄이기(`thinWhiteboardPoints`)를 넣은 것이 그런 경우다: 첫 테스트는 '배포된 것과 그 한 줄만 다르다'를 고정하고, 넷째 테스트가 줄여 보낸 획(사무실의 것 + 팀 위젯이 그리는 촘촘한 선)을 배포된 읽기 · 그리기에 넣어 아홉 칸 · 양 끝 · 뺀 점이 선에서 0.18 안인지를 본다.
- 화면에서 잰 것(미리보기 1280×720, 다른 사람이 그려 둔 획 위에서 글씨 · 도형 · 지우기 · 옮기기 · 고른 것 지우기 · 되돌리기 · 다시 하기 · 모두 지우기를 섞어 한 번에 70~80번, 여러 차례): 한 번 할 때마다 저장된 보드를 읽어 따졌다 — 건드리지 않은 획은 바뀌지도 자리를 옮기지도 않고, 끝까지 되돌리면 처음과 순서 · 그림이 같다(옛 지우개 자국이 남은 보드는 예외다 — 자국에 파인 획은 '지금 보이는 모양'의 토막으로 되살아나므로 id 가 바뀌고, 파인 끝이 둥글어져 그림이 수백 픽셀 다르다). 획 600개 · 점 16,000개에서 펜 · 지우개(한 번에 40획을 자름) · 모두 골라 옮기기 어느 것도 50ms 넘게 멈추지 않고, 아래 캔버스는 손을 뗄 때 한 번만 다시 그린다. 창을 760×520 까지 줄여도 종이가 다시 맞춰지고 그은 자리에 선이 생긴다(어긋남 0.1점 이하). 레이어 이름을 고치는 칸에서는 도구 · 걷기 · 방구 · 확대 키와 Ctrl+Z 가 새지 않는다.
- 함정: 지우개는 '선의 가운데가 지우개 반지름 + 선 굵기의 반 안에 든 곳'을 뺀다. 굵은 선의 둥근 끝은 지우개 둘레보다 선 굵기의 반만큼 더 지워져 보인다(화면 확인에서 '지우개에서 먼 곳이 바뀌었다'로 잘못 읽기 쉽다 — 닿는 범위는 지우개 반지름 + 선 굵기로 잡는다). 점이 드문 긴 선을 자르면 지우개에서 먼 쪽 토막의 가장자리 픽셀이 조금 달라진다(같은 선이라도 긴 꺾은선의 한 마디로 그릴 때와 짧은 선으로 그릴 때 가장자리의 흐림이 다르게 계산되는 것으로 보인다 — 획의 점은 같은 직선 위에 있다). 고르기 도구로 획 위에서 끌기 시작하면 네모로 고르기가 아니라 그 획을 옮긴다(되돌리기 한 번이 더 든다 — 화면 확인에서 걸음 수를 셀 때 주의).
- 확인 캡처: `docs/superpowers/mockups/office-night/2-4-c-stacking.jpg` — 띠의 끝을 지우고 아래 띠를 옮긴 뒤에도 글씨와 네모가 띠 위에 있다.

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

### 2차 2-5 같이 그리기 연결: 가볍고 안전하게 (`사무실/25-같이그리기-절감`)
- **규칙은 한 파일** `src/shared/whiteboardLive.ts`(순수, 테스트 `tests/officeWhiteboardLive.test.ts`): 방 이름 · 숨은 창이 끊기는 시간 · 커서를 보낼지 · 점 줄이기 · 방으로 보낼 것 고르기(획 · 레이어) · 닫을 때 사본을 써도 되는지 · 거절 안내 문구. 창과 빌드 값을 읽는 자리는 `components/widgets/whiteboard/liveRun.ts` 하나다(`whiteboardLiveRun()` = `{ dev, preview }`). 팀 위젯의 공유 탭(`WhiteboardModal`)과 사무실 1번 보드(`OfficeWhiteboard`)가 둘 다 이 두 파일을 쓴다.
- **방 이름** `whiteboardLiveRoomId(base, run)`: 개발 실행이나 미리보기 실행이면 끝에 `-dev`. **배포판의 이름은 그대로다**(`bflow-whiteboard-shared`, 사무실 n번 = `…-n` — `shared/officeBoards.ts` 의 `officeWhiteboardRoomId` 는 고치지 않았고 `-dev` 는 방을 여는 자리 `liveWhiteboardRoomId(...)` 에서만 붙는다. 테스트가 배포판 이름을 고정). 개발 실행에서는 붙는 방을 콘솔에 한 줄 적는다(`[whiteboard] room …`).
- **숨은 창** `backgroundKeepAliveTimeout` 5분(두 `LiveblocksProvider`): SDK 는 30초마다의 확인 때 `document.visibilityState === 'hidden'` 이 그 시간을 넘겼으면 연결을 놓고, 창이 다시 보이면(`visibilitychange` 가 window 까지 올라온다) 바로 붙는다. 방의 그림은 다시 붙을 때 통째로 다시 받는다. **가려지기만 한 창**(다른 창이 덮음)이 '숨음'으로 잡히는지는 화면 밖 창으로는 확인하지 못했다(Chromium 의 가림 추적은 끄지 않았다 — 켜져 있으면 숨음이 된다).
- **커서** `whiteboardCursorUpdate(sent, others, next)`: 방에 나 혼자면 보내지 않고, 정수로 맞추고, 마지막으로 보낸 자리에서 2px 넘게 움직였을 때만 보낸다(그림판을 벗어나면 한 번 지운다). `useCursorUpdater` 의 16ms 문턱은 그대로 두었다 — SDK 가 보내는 것을 0.1초마다 묶으므로 실제로 나가는 양을 정하는 것은 위의 규칙이다.
- **점 줄이기** `thinWhiteboardPoints(points)`: 방으로 보낼 때만(`strokeToLb`) 소수 한 자리로 맞추고, 겹친 점을 빼고, 남은 선에서 0.1px 안에 있는 점을 뺀다(`WHITEBOARD_POINT_TOLERANCE` — 잰 값은 그 상수의 주석). 저장만 하는 보드의 파일은 건드리지 않는다. 방에 올라간 획이 곧 내 판에도 돌아오므로(다리가 방의 그림을 판에 올린다) 두 창의 그림은 늘 같다. 사무실 그림판은 손을 뗄 때 이미 `officeWbFinishFreehand` 로 다듬으므로 더 줄어드는 것은 거의 없고(도형의 점은 그대로 — `tests/officeWhiteboard.test.ts` 가 직선 · 화살표 · 네모 · 원을 고정), 줄어드는 것은 주로 팀 위젯의 획이다.
- **다리**(`LiveWhiteboardSync.tsx`)는 **'내가 바꾼 것'만 보낸다**: 방의 그림을 판에 올릴 때마다 번호를 세고(`applied`), 판이 바뀌면 '기준'(그 번호의 방 그림이 방금 올라왔으면 그것, 아니면 마지막으로 본 판)에서 지금 판으로 달라진 것만 `planWhiteboardStrokePush` · `planWhiteboardLayerPush` 로 골라 보낸다. 방에 있지만 아직 내 판에 오르지 않은 다른 사람의 획 · 레이어는 지우지 않고, 방에서 이미 사라진 것을 내 옛 판으로 되살리지 않는다. 레이어는 바꾼 칸만(`name` · `visible` · `order`), 순서 목록은 제자리에서 고친다. **id 의 더하기 · 빼기만 본다**(2-4 와 같은 약속 — 고친 획은 새 id). 방의 첫 그림이 판에 오르기 전에는 아무것도 보내지 않는다. `onRoomPicture(picture|null)` 로 방에서 읽은 그림을 부모에게 알린다.
- **닫을 때의 사본** `canSaveWhiteboardCopy(room, run)`: 방의 그림을 한 번이라도 받은 뒤에만, **판이 아니라 방의 그림**으로 쓴다(획과 레이어가 하나 이상). 방에 붙지 못한 창(자리가 다 참 · 인터넷 끊김 · 연결 중에 닫기)은 쓰지 않는다 — 예전에는 그 창의 판(개인 탭 그림 등)이 모두의 미리보기를 덮을 수 있었다. 개발 실행(미리보기 아님)은 쓰지 않는다: 방은 `-dev` 인데 파일은 팀의 진짜 공유 폴더다.
- **거절 안내** `whiteboardRefusalText(code)`(사무실 1번 보드만, `useErrorListener`): 4005(자리가 다 참) → "지금 자리가 다 찼어요. 잠시 뒤 다시 열어 주세요." 그 밖은 예전 문구. 팀 위젯의 문구는 그대로다(테스트가 고정).
- **저장만 하는 보드**: 그린 뒤 `SAVE_DELAY_MS` 2.5초 쉬면 쓴다(닫을 때는 바로). **미룬 것**: 벽의 판을 다시 읽을 때 '안 바뀌었으면 건너뛰기' — main · preload · 타입 · 가짜 저장소를 다 고쳐야 해서 이번에는 하지 않았다.
- **공용 엔진의 고침 하나** `setLayers`: 고른 레이어가 그대로 있으면 그대로 둔다(없어졌을 때만 첫 레이어로). 예전에는 방의 소식이 올 때마다(획 하나마다) 첫 레이어로 돌아갔다 — 팀 위젯에서도 고쳐진다.
- **시험하는 법**: 미리보기 실행은 사무실 보드를 저장만 하는 방식으로 연다. 같이 그리기를 시험하려면 개발 실행에서 `localStorage['bflow:dev:office-live'] = '1'`(방은 `-dev`), 숨은 창 시간을 줄이려면 `localStorage['bflow:dev:whiteboard-keepalive-ms'] = '15000'`(개발 · 미리보기에서만 읽는다, 15초 미만은 무시). 개발 실행에서는 보낸 획마다 `[whiteboard] sent {rawPoints, sentPoints, rawBytes, sentBytes}` 가 콘솔에 찍히고 `window.__bflowWhiteboardSent` 에 쌓인다. 화면 밖 창 두 개로 볼 때: 디버거의 `Network.enable` 은 `loadURL` 뒤에 보낸다(앞에 보내면 대답이 오지 않는다), 숨음을 흉내 낼 때 `visibilitychange` 는 `{ bubbles: true }` 로 낸다(SDK 가 window 에서 듣는다), 창마다 `partition` 을 달리하고, `session.webRequest` 로 `-dev` 가 아닌 방으로 가는 요청을 막아 둔다. 자리가 다 찬 경우는 열린 소켓에 `CloseEvent('close', { code: 4005 })` 를 흘려 본다(진짜로 열 개를 붙이지 않는다).
- **하지 않은 것**: 요금제 · 대시보드 · 계정, 'Powered by Liveblocks' 를 가리는 CSS, 팀 위젯의 '전체 삭제' 확인 창, 공유 보드 '정리하기', 큰 창이 여는 탭, 신분 확인 서버(공개 열쇠를 아는 사람은 방 이름만 알면 들어온다 — `src/liveblocks.config.ts` 의 주석).

### 2차 2-3 가구 색과 바닥 무늬 (`사무실/23-색과-무늬`)
- **무늬는 방의 없어도 되는 칸** `OfficeRoom.pattern?: { kind, second?, size?, art? }`(`src/shared/officeLayout.ts`, **`OFFICE_LAYOUT_VERSION` 은 1 그대로**). `kind` = `OFFICE_FLOOR_PATTERN_KINDS`(wood · plain · check · tile · mosaic · herringbone · carpet · art), `size` 는 1(작게) · 3(크게)만 적고 보통(2)은 적지 않는다. **나무 널 · 보통 · 둘째 색 없음이면 칸 자체를 적지 않는다** — 옛 파일은 읽고 다시 써도 글자 하나 다르지 않다. `parseOfficeFloorPattern(value)` 는 엄격하고(모르는 종류 · 틀린 색 · 바닥 그림이 아닌 id), 틀리면 **그 칸만** 버린다(방은 산다). v1.154.0 의 파서로 새 파일을 읽으면 무늬만 빠지고 나머지는 그대로다(확인함).
- **그림은 한 곳** `domain/officeFloorArt.ts`(순수): `officeFloorLook(room, art?)` → `{ pixels, cellsX, cellsZ, anchorZ }`(이어 깔 한 장과 몇 칸짜리인지). 무늬 없는 방은 `officeFloorPixels` 그대로(테스트가 점 단위로 고정). `officeFloorSecond(kind, floor)` = 둘째 색의 기본, `officeFloorLookKey(room)` = 같은 그림끼리 같은 이름표(무늬 없으면 `room.floor` 그대로), `officeFloorSwatch(look, w, h, ox, oy)` = 패널의 견본 · 그리는 동안의 3×3(장면과 같은 그림에서 잘라 낸다). 새 무늬를 더할 때: 종류 목록 → `OFFICE_FLOOR_PATTERNS`(이름 · 다듬기 여부) → 그리는 함수 → `tests/officeFloorArt.test.ts`(이음매 · 결정적 · 색은 `officeColor` 길).
- **직접 그린 타일 = 1-4 의 '바닥 그림'**(`art-f[12][12]-N`)을 방에 이어 깐 것(`pattern { kind:'art', art }`). 새 저장 형식이 없다. 그림을 지우면 그 그림을 깐 방은 나무 널로(`officeDecoDropFloorArt`), 그림 파일을 못 읽은 날은 나무 널로 **그리기만** 하고 칸은 지우지 않는다(`officeDecoWithArt`).
- **가게** `OfficeDecoStore`: `setRoomPattern(roomIndex, patch, live?)`(종류를 바꾸면 둘째 색 · 크기는 처음 값) · `pickTint(hex, { live, custom })`(놓은 가구와 놓는 중인 가구 둘 다) · `recentTints`(직접 고른 색 6개, 화면에 있는 동안만). 색 창을 끄는 동안은 안쪽의 `paint(next, live, edit)` 하나로: **되돌리기 한 칸 · 저장은 닫힐 때 한 번**(방 색 `setRoomColor` 와 같은 규칙).
- **장면** `OfficeScene.setFloorLooks(rooms)`: 방마다 바닥 그림 한 장(`RoomFloor`), 이름표가 같으면 그대로, 크기가 같으면 같은 텍스처에 덮어 그리고 다르면 옛 것을 dispose. 무대(`OfficeStage.syncDeco`)는 방 모양이 같고(`officeRoomsSameShape` — 네모 배열이 **같은 배열**이고 벽색이 같다) 벽붙이가 그대로면 방 · 벽 · 가스를 다시 짓지 않고 이것만 부른다. `stats().floors` 가 방마다의 이름표.
- **가구 색**: 천 가구(의자 · 소파 · 칸막이 · 러그) 10색 · 나무 가구 8색 · 화분 7색(`OFFICE_FURNITURE[kind].colors` — **첫 색 = 색을 안 고른 가구의 색이라 바꾸지 않는다**, 옛 색은 모두 남음). 저장값(`tint`)은 고른 색 그대로 두고 **그릴 때만** 다듬는다 — 아주 어두우면 `officeFurnitureInk`(밝기 0.2 아래를 0.16~0.2 로 올려 면이 한 덩어리로 뭉치지 않게), 아주 밝으면 `officeFurnitureRaise`(더 밝아질 데가 없는 면을 반만큼 어둡게 내어 가른다). 가구 재질은 쓰는 것만 남긴다(`sweepPaints` — 색 막대를 끌어도 쌓이지 않는다, `stats().paints`).
- **화면**: `ui/OfficeDecoBits.tsx`(`Swatches` 견본 줄 · `ColorPick` 직접 고르기 · `officeRoveKeys` 방향키/Home/End · `OfficeSettleContext` 마우스로 고르면 포커스를 무대로), `ui/OfficeFloorSection.tsx`(방 상자 안의 접히는 '무늬' 묶음: 견본 여덟 → 둘째 색 → 크기, 직접 그리기는 `OfficeArtSection` 의 그림판을 그대로 연다 + 3×3 이어 붙인 모습). 견본 단추는 `aria-pressed`, 못 쓰는 단추는 `aria-disabled`(disabled 는 포커스가 body 로 빠진다).
- 함정: UV 는 Float32 라 테스트에서 `Math.fround` 로 견준다. 앱 전체의 `editableFocus` 복구가 pointerdown 뒤 한 박자 늦게 입력 칸에 포커스를 돌려준다 — 하니스에서 색 창을 흉내 낼 때는 pointerdown 뒤 80ms 쉬고 input/change 를 보낸다(진짜 색 창도 화면 밖 창에서는 보이는 창 없이 누를 수 있다 — 아래 '2-3 독립 검증'. 흉내는 진짜 창이 보내는 순서와 다를 수 있다). 화면 밖 창의 `sendInputEvent` Return 은 단추를 누르지 못한다(디버거의 `Input.dispatchKeyEvent`, text `\r`).
- 테스트: `checkOffice` (f) — 무늬를 모두 떼어도 격자 · 벽 평면도 · 걷는 칸이 같다. `officeFloorFuzz` 는 걸음마다 따로 굴리는 주사위로 무늬 · 타일 · 다듬기 · 가구 색을 섞는다(한 번에 무늬 139 · 타일 36 · 다듬기 118 · 색 79). `officeLayoutStore` OL-7(main 파일 · 미리보기 사본 · 화면이 무늬를 지우지 않는다), 옛 파일 둘(fixture · 한솔 사본)의 바닥 그림이 그대로.
- 잰 값(화면 밖 창 1280×720, 방 둘 · 가구 26): 무늬를 나무 널 ↔ 헤링본 · 체크 · 타일 · 카펫 · 작은 크기로 바꿔도 그리는 부름 441 · 텍스처 24 · 도형 54 로 같고, 걷는 동안 한 장 0.76~0.90ms(나무 널 0.83ms). 자글거림: 카메라가 1/16칸씩 따라갈 때 이어진 두 장을 '밀린 만큼' 겹쳐 남는 차이 ÷ 그림의 결 — 납작 탑뷰(62°/0)는 모든 무늬가 0.004~0.007(나무 널 0.004, 그대로 밀리기만 한다), 기본 0.07~0.13(나무 널 0.08), 깊은 원근(40°/46) 0.10~0.16(나무 널 0.10). **납작 탑뷰에서 세로줄이 한 군데씩 한 점 어긋나 보이는 것은 나무 널에도 있던 것**(원근 0 을 2° 화각으로 흉내 내서)이고 세로줄이 많은 작은 타일에서 더 눈에 띈다 — 고치지 않았다(카메라 계산의 일).

### 2차 2-5 독립 검증 (`사무실/25-같이그리기-절감-검증`)
- **고친 것 하나 — 멈춰 있는 커서**: 혼자일 때 커서를 보내지 않게 하면서, 그림판 위에 멈춰 있는 내 커서가 **들어온 사람에게 내가 다시 움직일 때까지 보이지 않게** 되어 있었다(배포판은 바로 보인다). `createWhiteboardCursorSender(send)`(`shared/whiteboardLive.ts`)가 마우스 자리를 늘 적어 두고(`at`) 규칙에 묻는다(`tell(다른 사람 수)`). `useCursorUpdater` 는 움직일 때 `at → tell`, 방의 사람이 바뀌면(`room.subscribe('others')` 의 enter · leave · reset — 남의 커서가 움직인 update 는 아니다) `WHITEBOARD_CURSOR_GREET_MS`(0.15초) 뒤에 `tell` 만 한다. 들어온 사람은 0.15~0.2초 뒤에 멈춘 커서를 보고, 마지막 사람이 나가면 한 번 거둔다.
- **0.15초를 기다리는 까닭**: SDK 는 누가 들어오면 '그 순간의 내 상태'(커서 없음)를 그 사람에게 따로 보내고, 보낼 것을 0.1초씩 묶는다(`flushNowOrSoon`). 한 묶음 안에서는 내 새 커서가 그 글보다 **앞에** 실려 들어온 사람이 '커서 없음'을 나중에 받는다. 두 `LiveblocksProvider` 에 `throttle` 을 주면 이 값도 같이 본다(테스트가 고정).
- **깨뜨려 봤으나 버틴 것**(모두 `-dev` 방, 화면 밖 창 — 창마다 요청을 막는 문지기를 두어 다른 방으로 가는 요청은 0건):
  - 방 이름: 배포 묶음(`dist/assets/index-*.js`)에 위젯 · 사무실 1번 모두 `"bflow-whiteboard-shared"` 그대로, `-dev` 는 `dev`(묶음에서 `!1`)나 미리보기일 때만 붙는다. 개발 전용 스위치 글자는 묶음에 없다.
  - 옛 버전과 섞기: `origin/main` 의 화면 코드를 따로 띄워(방 이름 상수만 `-dev` 로 고친 사본) 새 창과 한 방에. 서로의 획(휘갈긴 선 · 직선 · 꺾인 선 · 지그재그 · 점) · 레이어 더하기 · 숨기기 · 지우기 · 전체 삭제 · 되돌리기 뒤에 **두 창의 그림판 픽셀이 매번 같았다.** 방에 쌓인 획은 아홉 칸, 레이어는 네 칸, 뿌리는 다섯 칸 그대로.
  - 끊겼다 붙기 다섯 판(15초 시험 값) + **진짜 5분 값으로 한 판**(325초 뒤에 놓고 돌아오자 1.5초 안에 다시 붙음): 숨은 동안 다른 창이 긋고 · 되돌리고 · 레이어를 더하고 · 숨기고 · 지우고, 제삼자가 숨은 창의 판에 있는 획을 지웠다. 돌아온 창이 방에 쓴 것은 **돌아오는 순간 자기가 한 일 하나뿐**(다시 보낸 획 0, 엉뚱한 삭제 0), 숨기 직전에 그은 획은 매번 남았다.
  - 점 줄이기: 선 3,653개(위젯 배율 0.25~4 · 사무실 손그림 · 도형 1,600개 · 무작위)에서 줄이기 전과 후의 선이 가장 멀어진 곳 0.16px(이론 한도 0.17). 사무실 직선 · 화살표 · 네모는 점이 그대로, 원은 0.1px 안.
  - 닫을 때의 사본: 공유 탭을 누르고 0~1.4초 사이 아홉 때에 닫기, 서버로 가는 길 막기, 그림을 받기 전의 거절(4005 · 4001), 받은 뒤 개인 탭으로 갔다가 닫기 — 방의 그림이 판에 오르기 전에는 쓰기 0번, 오른 뒤에는 방의 그림 그대로 한 번. 사무실 1번 보드도 같다.
  - 팀 위젯의 화면: 옛 창과 새 창의 큰 창 DOM(공유 탭 · 개인 탭 · 최대화)과 대시보드 칸을 줄마다 견줘 다른 줄 0.
- **알고도 두는 것**(옛 버전도 같다): 받은 뒤 인터넷이 끊긴 채 그은 획은 닫을 때의 사본에는 들어가지만 방에는 올라가지 않는다(다음에 누가 열고 닫으면 사본이 방과 같아진다). 방이 비어 있으면 닫아도 사본을 쓰지 않는다. 공유 탭에서 개인 탭으로 넘어갈 때 개인 파일 읽기가 0.5초 넘게 걸리면 공유 그림이 개인 파일에 적힐 수 있는 틈이 `WhiteboardModal` 의 미룬 저장에 있다(main 부터, 고치지 않았다).
- 화면 밖 창에서 큰 창의 그림을 읽을 때: 그림판 `canvas.cursor-crosshair` 의 React 줄기를 따라 올라가 `engine.toData()` 를 읽는다. 방의 참값은 페이지 안에서 맨 클라이언트(`createClient` · `enterRoom`)를 하나 더 붙여 본다. 마우스를 휘저을 때 떠 있는 도구 패널 위를 지나면 그림판을 벗어난 것이 되어 커서가 지워진다(시험이 틀린 것이다).

### 2차 2-3 독립 검증 (`사무실/23-색과-무늬-검증`)
- **진짜 색 창이 보내는 것**(앱의 엔진 Electron 33 에서 쟀다): 끄는 동안 값마다 `input`. 새 색으로 닫히면 `change` 한 번 — **창을 닫은 그 누름이 무대에 닿고 10ms 쯤 뒤에** 온다. Esc 는 처음 색을 `input` 으로 한 번 더 보낼 뿐 `change` 가 없다(두 번째 Esc 가 창을 닫고, 그때는 아무것도 오지 않는다). 색을 바꾸지 않고 닫으면 아무것도 오지 않는다.
- **고친 것 하나 — '닫혔다'를 믿고 끝내던 것**: ① 창을 연 채 빈 바닥을 누르면 고른 가구가 풀려 색 칸이 패널에서 사라지고 `change` 가 오지 않는다 → 끌어 둔 색이 **저장되지 않은 채** 남았다(다른 화면에 다녀오면 사라졌다). ② 다른 가구를 누르면 뒤늦은 `change` 가 그 가구의 제 색을 들고 온다 → '최근' 에 **고르지 않은 색**이 남고 안내가 다른 가구를 말했다. ③ Esc 뒤에 **아무것도 되돌리지 않는 되돌리기 한 칸**이 남고, 계산해서 보여 주던 색(가구의 기본 색 · 무늬의 둘째 색)이 그 가구 · 방의 **제 색으로 적혔다**(그 뒤로 줄눈이 바닥색을 따라가지 않았다).
- **가게가 스스로 끝낸다**(`OfficeDecoStore`): 끄는 것은 한 번에 하나 — `live: LiveColor`(`key` · 끌기 전의 배치 `base` 와 되돌리기 기록 `back` · `value(deco)` 지금 보이는 색 · `shown(edit)` 패널이 아직 그것을 보여 주는가 · `tint`). `put()` 은 **끄던 것이 패널에서 사라지는 순간**(다른 가구 · 빈 바닥 · 다른 방) `closeLive()` — 저장하고, 직접 고르던 가구 색이면 최근에 남긴다. `paint(next, live, edit, what)` 은 **처음 색이 다시 오면** `base` · `back` 으로 고스란히 돌리고(되돌리기 칸 · 저장 없음, 다시 하기 목록도 그대로), 지금 보이는 색 그대로인 `live` 는 끌기로 치지 않고, 다른 것의 소식이 오면 앞의 것부터 끝낸다. `pickTint(…, { custom })` 는 **이 창에서 고른 색일 때만**(끌던 것이 그 가구이거나 색이 실제로 바뀔 때) 최근에 남긴다. 둘째 색만 바꾸는 `setRoomPattern` 은 방이 이미 보여 주는 색이면 적지 않는다('바닥색에 맞추기' 의 `second: null` 은 그대로 뗀다). 새로 '끄는 동안 바로 보이는' 것을 더할 때는 `paint` 에 `what` 을 준다.
- **고친 것 둘 — 깔아 둔 타일을 다 지웠을 때**: 바닥은 빈 타일(바닥색만)인데 패널은 '나무 널' 이라 하고 '고치기' 가 사라졌다. `officeFloorShown(room, art)`(`officeFloorArt.ts`, `officeFloorLook` 과 같은 갈래)가 패널이 말할 무늬를 정한다: 그림이 **없으면** 나무 널, **있으면 비어 있어도** 그림 무늬. 패널의 타일 줄은 이 방에 깔린 타일을 비어 있어도 남긴다.
- **진짜 색 창은 화면 밖 창에서 누를 수 있다**: 보이는 창이 뜨지 않는다(`EnumWindows` 로 열기 전후 0개). 창은 `capturePage` 에는 없고 `webContents.on('paint')` 의 그림에만 그려진다. 자리는 색 칸의 **왼쪽 아래 모서리에서 시작하는 234×252**, 위 126px 쯤이 색 판 — 칸이 화면 아래쪽이면 잘리니 `scrollIntoView({ block: 'center' })` 먼저. 색 판에서 `mouseDown → mouseMove(leftButtonDown) → mouseUp` 으로 끌면 `input` 이 온다. 키보드는 칸에서 Enter 로 열고, 방향키가 `input`, Enter 가 닫는다(`change`).
- **깨뜨려 봤으나 버틴 것**:
  - 옛 파일 둘(fixture · 한솔 사본 — 내용이 같다, 1,943자): 읽고 다시 쓴 글이 2-3 전 · main · 지금 모두 파일 그대로. 장면 전체(메시 147개의 도형 · UV · 텍스처 · 재질 · 자리)가 2-3 전과 같다(바닥 UV 한 값이 −0 → +0, 보이는 차이 없음).
  - 무늬 칸에 이상한 값 55가지(모르는 종류 · 숫자 아닌 크기 · 1e308 · 긴 글 · 그림 자료 · `__proto__` …): 배치는 늘 읽히고 무늬만 빠지거나 다듬어진다. main(v1.154.0)의 파서는 새 파일과 새 버전이 다시 쓴 파일을 거절하지 않는다(무늬만 빠진다).
  - 저장 한도 20만 자: 무늬는 방마다 많아야 76자(방 64개 4,864자). 타일은 그림 파일의 한도(200만 자 · 60장)에 든다. 저장 실패는 한 줄 알림으로 뜬다.
  - 합치기 · 새 방 · 걷어 내기 · 되돌리기 · 다시 하기와 무늬: 걸음마다 가게 · 장면의 `floorLooks()` · `checkOffice` 가 맞는다.
  - 방 13개: 모두 나무 널일 때 그리는 부름 620 · 텍스처 28 · 한 장 1.34ms, 방마다 다른 무늬 · 크기 · 색일 때 620 · 28 · 1.40ms. 무늬 · 크기 · 둘째 색을 378번 바꾼 뒤 텍스처 15 → 15 · 도형 45 → 45, 가구 색 300가지를 끈 뒤 재질 28 → 28.
  - 키보드만으로: 견본 줄(방향키 · Enter · Space, 줄 끝에서 방향키를 삼킨다) → Tab → 직접 고르기(Enter 로 창, 방향키, Enter · Esc) → 무늬 묶음(Enter 로 펴고 격자를 세 칸씩) → 크기. 내내 사람은 걷지 않았고 포커스는 패널에 남았다. 견본 줄이 아닌 보통 단추에 포커스가 있을 때의 방향키는 1차부터의 규칙대로 걷는다.
  - 순백 · 순흑 · 원색 가구: 면이 갈리고 바닥에서 떠 보인다. 밝은 화면의 패널 · 색 창도 읽힌다.
- **알고도 둔 것**:
  - 자글거림을 **방의 먼 끝**에서 쟀다(깊은 원근 40°/46, 가로로 1/16칸씩, 이어진 두 장을 밀린 만큼 겹쳐 남는 밝기 차이 0~255): 색을 손대지 않은 무늬는 나무 널 0.6 에 견줘 큰 타일 1.0 · 체크 1.3 · 헤링본 1.5 · 카펫 1.9 · 작은 타일(작게) 3.4. **흰 바닥에 검은 줄눈을 직접 고른 작은 타일(작게)은 21.6** — 먼 끝의 줄 간격이 고르지 않고 걸을 때 일렁인다(가까운 곳은 5.1). 기본 둘째 색이 바닥색에 가까워서 평소에는 드러나지 않는다. 점 그대로 그리는 무대의 일이라(2-3 의 '납작 탑뷰 세로줄' 과 같은 뿌리) 고치지 않았다. 납작 탑뷰에서 방 하나가 화면에 다 들어오면 카메라가 움직이지 않는다 — 걸어도 바닥은 한 점도 바뀌지 않았다.
  - 색 창을 연 채 **누름 없이** 화면이 바뀌면(무대에도 패널에도 누름이 닿지 않는 길) 끌던 색은 저장되지 않는다. 화면을 떠날 때 저장하는 코드는 넣지 않았다 — 계정이 바뀌는 순간이면 옛 계정의 배치가 새 계정의 파일에 쓰일 수 있다.

### 2차 릴리스 준비 (v1.155.0, `릴리스/1.155.0-사무실-2차`)
2차 통합(#372~#378)을 main 에 올리기 전에 네 갈래(같이 그리기 · 사무실 밖 회귀 · 저장 자료 · 부하와 빌드)로 검토했고, 막을 것은 없었다. 확인된 다섯 가지를 넷으로 고쳤다.
- **(가) 사본의 문**(팀 공용 코드): 닫을 때 쓰는 '방의 그림'은 **지금 방에 붙어 있고, 붙은 뒤로 방의 그림을 받은 동안에만** 유효하다. `shared/whiteboardLive.ts` 의 `startWhiteboardCopyGate` · `stepWhiteboardCopyGate` · `whiteboardCopyPicture`(순수) — 다리가 SDK 의 연결 상태(`room.events.status`)와 '방의 그림을 통째로 받음'(`room.events.storageDidLoad`, 다시 붙을 때마다 온다 — 방이 그대로였어도)을 한 걸음씩 넣고, 내줄 그림이 달라질 때만 `onRoomPicture(그림 | null)` 로 알린다. 숨은 창이 5분 뒤 끊겼다가 돌아와 다시 받기 전(1~2초)에 닫으면 숨기 전의 옛 그림으로 사본을 덮던 틈을 막았다. 인터넷이 끊긴 채(다시 붙는 중) 닫는 창도 이제 사본을 쓰지 않는다 — 위 2-5 검증의 '끊긴 채 그은 획은 닫을 때의 사본에 들어간다'는 더 일어나지 않는다(방의 그림은 그대로이고, 붙어 있는 누군가가 닫을 때 사본이 맞춰진다). 방으로 보내는 것 · 방 이름 · 화면은 그대로다. 사무실 패널은 닫을 때의 정리를 `useLayoutEffect` 의 정리로 한다 — 다리의 정리(그림을 거둠)보다 늘 먼저 읽게 하려고(React 가 정리를 부르는 순서에 기대지 않는다, 테스트가 고정). 다리가 그림을 거둔 뒤에 읽으면 사무실 1번 보드는 닫을 때 사본을 쓰지 않는다.
- **(나) 저장만 하는 보드의 남은 쓰기**(사무실만): 2.5초를 기다리는 동안 앱이 꺼지면(지금 업데이트 포함) 종료 전 쓰기 채널(`onBeforeQuitFlush`)이 바로 쓴다. 로그아웃은 패널의 정리가 돌기는 하지만 메인의 세션이 이미 끝나 쓰기가 거절된다 — 그래서 **패널 밖을 누르는 순간**(사용자 메뉴는 패널 밖에 있고 Tab 은 패널 안에 갇혀 있다) 바로 쓴다. 팀 공용 `UserMenu` 에는 줄을 더하지 않았다. 다른 창에서 세션이 끝나는 경우는 여전히 2.5초 안의 마지막 획을 잃을 수 있다.
- **(다) 테스트 보강**: 바닥 무작위 시험에 한솔의 배치로 시작해 기록이 담을 수 있는 길이(60 · 80 걸음)로 끝까지 되돌려 처음 배치와 견주는 판을 더했다(기본 90걸음은 기록 80을 넘어 그 견줌이 돌지 않았다). 방의 그림을 사본 쓰기로 넘기는 연결을 값(문의 일곱 상태)과 글자로 고정했다. 옛 버전의 그리기 코드 사본(`tests/fixtures/office/whiteboardReleased.ts`)은 v1.154.0(`c16537d7`)의 소스와 덩어리마다 견준 뒤 파일 전체의 sha256 으로 고정했다 — 사본을 고치면 테스트가 깨진다(고쳐야 하면 배포된 소스와 다시 견주고 값을 바꾼다).
- **(라) 배포 묶음의 모드 확인**: 방 이름이 묶을 때의 `import.meta.env.DEV` 로 갈리므로, 빌드하는 셸의 `NODE_ENV` 가 development 면 팀 PC 가 시험용 방(`-dev`)에 붙는 묶음이 아무 경고 없이 나온다. `scripts/bundle-mode.cjs` 의 `checkBundleMode` 가 개발 모드에서만 묶음에 남는 글자(`bflow:dev:office-live` — `liveRun.ts` 에서 `import.meta.env.DEV === true &&` 뒤에서만 읽는 열쇠)를 `dist/assets` 와 설치 파일용 사본에서 찾고, 있으면 `generate-manifest.js` 가 `manifest.json` 을 쓰지 않는다(개발용 manifest 도). 같은 소스를 두 모드로 묶어 확인했다: 배포 모드에는 없고 개발 모드에는 있다. **그 열쇠를 배포 모드에서도 읽게 고치면 이 확인이 배포를 막는다** — 그때는 개발 모드에서만 남는 다른 글자로 바꾼다(`tests/bundleModeBuild.test.ts` 가 열쇠의 자리를 고정).
- **두 창 시험**(`-dev` 방, 화면 밖 창, 숨은 창 시험 값 15초 — 실제로는 약 29초 뒤에 끊겼다): 제대로 받고 닫으면 방의 그림으로 한 번 / 숨어서 끊긴 사이 다른 창이 그은 뒤 돌아오자마자(0~0.6초, 다시 붙기 전) 닫으면 쓰기 0번(판에는 아직 옛 그림) / 다시 붙어 받은 뒤(0.8~1.2초) 닫으면 가장 새 그림으로 한 번 / 끊긴 동안 아무도 그리지 않았어도 다시 붙은 뒤에는 한 번. 사무실 1번 보드도 같았다. 저장만 하는 보드는 그리고 0.3초 뒤 패널 밖을 누르자 바로 쓰였다.
- **알고도 두는 것**: 돌아온 창이 자리가 다 차 거절되면(4005) 사본을 쓰지 않는다(연결된 누군가가 닫을 때 쓴다). 붙는 중에 그은 획은 main 과 같이 방에 올라가지 않는다. 아직 업데이트하지 않은 PC 는 '막 도착한 남의 선을 지우는' 옛 틈을 그대로 갖고 있다(모두 업데이트하면 사라진다). 개발 서버에서 다리 파일만 새로 고쳐지면(HMR) 문이 다음 다시 붙기까지 닫혀 있다 — 배포판에는 없는 길이다.
- **통합의 나머지를 합친 뒤**(#379 가구 색과 바닥 무늬 · #380 2-2 검증 · #382 2-3 검증 — 릴리스 PR 은 #381): 코드 충돌은 없었고 이 문서의 7절만 양쪽 덩어리를 차례로 두었다. **(다)의 '끝까지 되돌려 처음 배치와 견주는 판'은 자동으로 합쳐지면서 뜻을 잃을 뻔했다** — 2-3 이 걸음 사이에 '모습 바꾸기'(되돌리기 기록에 많게는 두 칸)를 섞으면서 견줌의 조건을 '걸음 × 3 ≤ 80'으로 바꿨는데, 릴리스 쪽 판은 60 · 80 걸음이라 테스트는 통과하면서 견줌은 한 번도 돌지 않았다(씨앗 4 의 80걸음은 실제로 기록이 넘친다). 지금은 `run` 이 기록에 들어간 칸 수의 위 한도를 센다(`held` — 바닥을 바꾼 걸음 1, 모습을 바꾼 걸음 2. 잰 값: 바닥 걸음은 많아야 1칸, 모습은 많아야 2칸, 바뀌지 않은 걸음은 0칸) → `held ≤ OFFICE_HISTORY_LIMIT` 이면 처음 배치와 견준다. 한솔 배치의 판은 `run(seed, steps, true)` 로 부른다: 기록에 다 담기지 않게 되면 **건너뛰지 않고 실패한다**. 고른 판은 씨앗 1 · 60걸음, 4 · 40걸음, 7 · 60걸음(위 한도 69 · 72 · 75, 바닥을 바꾼 횟수: 합치기 11 · 문 8 · 이어 붙이기 21 · 새 방 9 · 걷어 내기 15). 걸음 종류나 주사위를 바꿔 이 판이 실패하면 씨앗 · 걸음 수를 다시 고른다(단언을 지우지 않는다). **(라)의 개발 표지는 그것을 읽는 함수 `officeLiveInPreview()` 를 화면이 실제로 불러야 묶음에 남는다** — 부르는 곳은 `OfficeView.tsx` 한 곳이고, 그 호출이 사라지면 개발 모드 묶음에도 표지가 없어 확인이 조용히 꺼진다. `tests/bundleModeBuild.test.ts` 가 그 호출도 고정한다(릴리스 가지를 다시 읽은 담당이 찾은 것).

### 3차 3-3 가구 추가 (`사무실/33-가구-추가`)
- **가구 서른 가지**(스물한 가지를 더함): `domain/officeFurniture.ts` 의 표에 묶음(`group`: work · rest · pantry · toilet · outdoor — `OFFICE_FURNITURE_GROUPS`), 앉는 자리(`rest: { spots, face }`), 모양 옵션(`options`), 윗면(`top`)이 붙었다. 그리는 법은 `render/officeFurnitureMesh.ts`, 큰 면의 그림은 `domain/officeFurnitureArt.ts`. 모두 상자에 면마다 색을 입혀 지었다(세워 둔 그림은 화분 · 큰 화분뿐) — 시점을 돌려도 뒷면이 있다.
- **새 저장 칸은 하나**: 가구의 `look?: { [열쇠]: 0~99 정수 }`(열쇠는 소문자 · 숫자 16자까지, 많아야 8개, 열쇠 순으로 적는다). 지금 쓰는 것은 책상의 `look.screens`(모니터 0 · 2 · 3 — 기본값 1 은 적지 않는다, 그래서 옛 책상은 파일도 그림도 그대로다). 틀린 `look` 은 그 칸만 버린다(`shared/officeLayout.ts` 의 `parseOfficePropLook`). v1.154.0 · v1.155.0 은 새 가구를 그리지 않고 지나가되 파일에 그대로 두고, `look` 은 읽을 때 버린다 — 옛 버전에서 꾸미기를 저장하면 모니터 수가 하나로 돌아간다(`tests/officeReleasedRead.test.ts`).
- **모양 옵션을 더하려면**: 표의 `options` 에 `{ key, name, base, choices }` 를 넣고 그리는 법에서 `opt('열쇠')` 로 읽는다. 패널의 옵션 줄 · 놓기 전에 고르기 · 저장 · 되돌리기는 따라온다(`officePropOption` · `officeLookWith` · `officeDecoPropOption` · 창고의 `setOption`).
- **책상 위에 소품을 올릴 3-5 에게**: `officePropTop(prop)` 이 윗면의 높이 `y` 와 바닥 좌표의 네모(돌린 것 반영), 앞이 보는 쪽 `front` 를 준다(책상 0.77 · 서랍장 0.62 · 탁자 0.42 · 낮은 탁자 0.36 · 바 테이블 1.04 · 야외 테이블 0.73 — 테스트가 그리는 상자의 윗면과 맞는지 본다). `officePropPoint(prop, x, z)` 는 가구 기준 좌표(가운데가 원점, +z 가 앞)를 바닥 좌표로 바꾼다. 책상의 모니터는 뒤쪽(z −0.42 ~ −0.2), 키보드는 가운데 앞(z 0.06 ~ 0.22)에 있다 — 모니터 없음이면 키보드도 없다.
- **앉기**: `officeSeats(props)` 가 의자에 더해 `rest` 가구의 자리를 `open: true` 로 준다(자리가 하나면 id 가 가구 id, 여럿이면 `가구id#n`). 스툴은 `face` 가 없어 앉아도 보던 쪽 그대로다. F 는 내 자리가 먼저, 다음이 `officeNearestOpenSeat`(`{ type: 'rest' }`). 내 자리로 정할 수 있는 것은 의자와 스툴(`seat: true`)뿐이다. 자리를 누가 쓰고 있는지는 아직 없다 — 혼자 쓰는 화면이라 두 사람이 같은 자리에 앉는 일은 없다.
- **고르기**: 묶음은 한 번에 하나만 펴진다(`officeDecoStore.openGroup`, 마지막 묶음은 화면에 있는 동안 기억 · 저장하지 않는다). 견본 그림은 `render/officeFurnitureSketch.ts` 가 그리는 법을 그대로 받아 적어 만든다 — 가구를 더하면 견본도 생긴다. 직접 그린 그림은 여섯째 묶음(`OFFICE_ART_GROUP`).
- **색이 입는 곳**: 냉장고 · 정수기 · 복합기 · 쓰레기통 · 변기는 몸통, 음료 냉장고는 틀, 싱크대 · 전자레인지 · 커피 머신 · 세면대는 아래 수납장(위의 기계 · 상판 · 대야 · 거울은 그대로), 스툴은 방석, 바 테이블 · 야외 테이블은 상판, 벤치는 나무 널, 파라솔은 천의 색 줄, 재떨이는 받침 · 기둥 · 그릇, 큰 화분은 화분.
- **알고도 둔 것**: 파라솔은 기둥 둘레만 막는다(천 아래로 걸어 들어가고, 천은 사람 위에 그려진다). 변기에도 앉는다. 견본 그림은 돌리지 않은 기본 색의 모습이다. 캡처: `docs/superpowers/mockups/office-r3/3-3-*.jpg`.

### 3차 3-4 꾸미기 통일 · 방 이름 · 자리 이름표 (`사무실/34-꾸미기-통일`)
- **패널의 공용 부품** `ui/OfficeDecoKit.tsx`: `DecoGroup`(묶음 제목) · `DecoRow`(옵션 한 줄 — 왼쪽에 두 글자쯤의 이름) · `DecoChoices`(이름+한마디 칸, 2·3칸) · `DecoSteps`(이어 붙은 단계 단추) · `DecoColor`(색) · `DecoText`(글자 칸) · `DecoFold`(접는 묶음) · `DecoDrawers` · `DecoDrawer`(펼치는 줄 — 가구 고르기의 묶음) · `DecoPicked`(고른 것 상자) · `DecoActions` · `DecoHelp`. **새 옵션은 이 부품으로 놓는다**(쓰는 법은 그 파일의 머리말). 꾸미기 패널 · 바닥 무늬 · 직접 그린 그림 목록 · 시점 패널의 '보기'가 모두 이것이다. 묶음 안의 줄 간격은 묶음이 정하고(8px) 안내 글은 묶음의 끝에 둔다. **3-3 이 더한 것도 이 부품으로 옮겼다**: 가구 고르기의 묶음 줄은 `DecoDrawer`, 견본 그림은 `DecoChoices` 의 `thumb`, 책상의 모니터 수는 `DecoRow` + `DecoSteps`(이름이 두 글자를 넘는 줄은 그 줄만 이름 칸이 넓어진다), '앉아요' 한 줄은 `DecoHelp`. 3-3 의 `.office-pick` · `.office-pick-head` · `.office-pick-body` · `.office-deco-option` 은 없어졌다(`.office-deco-drawer*` · `.office-deco-grid--thumb`).
- **색은 `DecoColor` 하나**: 첫 줄은 견본과 아무 색이나 고르는 칸, 둘째 줄은 최근 색. `onPick`(견본 · 최근 색 — 바로 한 번) · `onLive`(창에서 끄는 동안) · `onDone`(창이 닫힘). 방 색과 무늬의 둘째 색은 `setRoomColor(i, part, hex, live, custom)` · `setRoomPattern(i, patch, live, custom)` 의 **custom** 으로 '직접 고른 색'임을 알린다(견본 · 최근 색을 누른 것은 남기지 않는다). 창의 닫힘 · 그만두기 · 저장 규칙(2-3 검증)은 그대로다.
- **최근 색은 한곳**: 그림 파일의 '내 색'(`colors`, 12개)이다 — 새 저장 칸이 없다. `OfficeDecoStore.setRecent({ list, remember })` 로 넘기고(`OfficeView`), 도트 편집기에서 쓴 색이 오면 `syncRecent()`. 패널은 앞의 6개를 보인다(`OFFICE_RECENT_TINTS`). `OfficeArtStore.rememberColor(hex)` 가 맨 앞으로 올리고 저장한다.
- **방 이름**: `officeDecoRoomName` · `OfficeDecoStore.renameRoom(roomIndex, name)` — 다듬고(`officeNameClean`, 12자 `OFFICE_ROOM_NAME_INPUT`) 빈 이름이면 예전 이름 그대로, 되돌리기 한 단계. 저장 칸은 예전의 `rooms[].name`.
- **지금 있는 방**: 무대가 `onRoom(roomIndex)` 로 알리고(`pushRoom` — 걸을 때마다 `officeRoomAt`, 방을 다시 지으면 한 번 더), `OfficeView` 가 `officeRoomTitle`(`domain/officeNames.ts`)로 화면 왼쪽 위 '임시 그림' 앞에 적는다(`.office-room`). 방이 하나이고 이름이 '사무실'이면 적지 않는다. 화면 읽기에는 숨긴 `role="status"` 한 줄.
- **자리 이름표 — 새 저장 칸** `props[].seat = { name?: string(24자까지, 앞뒤 빈칸 · 제어 문자 없음), owner?: string }`(`shared/officeLayout.ts` 의 `parseOfficeSeatTag`). 틀리면 그 부분만 버린다. 가구의 칸 순서는 `id · kind · x · z · rot · tint · look · seat` 다. **`owner` 는 2단계에 계정 id 를 적을 자리**다(지금은 쓰지 않고, 읽은 것은 지킨다). 입력은 10자(`OFFICE_SEAT_NAME_INPUT`), `OfficeDecoStore.setSeatName(id, name)` — 빈 이름이면 `seat` 칸째 지운다. '하나 더'는 이름을 베끼지 않는다. v1.154.0 · v1.155.0 은 이 칸을 버리고 읽는다(`tests/officeReleasedRead.test.ts`) — 옛 버전이 배치를 저장하면 이름표만 사라진다.
- **이름표 그리기** `render/officeSeatLabels.ts`: 이름표만 든 장면을 `OfficeStage.draw` 의 **맨 끝**(낮은 그림을 화면에 옮긴 뒤)에 같은 카메라로 그린다 — 화면 해상도라 선명하고, 깊이를 보지 않아 가려지지 않는다. 자리는 장면 안이다(의자 한가운데에서 카메라의 위쪽으로 `LABEL_UP`, 판은 그릴 때마다 카메라의 회전을 베낀다 → 시점을 돌려도 따라 돈다). 꾸미는 동안에는 늘, 걸을 때는 시점 패널의 '자리 이름'이 켬일 때만(`setSeatNames`, 이 PC 의 `officeSeatNames` — `officeSeatPrefs.ts`). 내 자리는 이름을 적지 않아도 내 이름(강조색 딱지).
- 점검 손잡이 `stats()` 에 `room` · `seatLabels` 가 더해졌다. 글자 칸은 `data-office-keys` 안이라 치는 동안 무대가 키를 받지 않는다. 테스트는 `tests/officeNames.test.ts`.
- **글자 칸은 사람이 한 일에만 적용한다**: Enter · 포커스가 떠남 · **칸 밖을 누름**(그 누름이 다른 곳에 닿기 전에, 문서의 붙잡는 단계 — 무대의 다른 의자를 눌러 칸이 사라지기 전에 제 의자에 적힌다). 칸이 사라질 때(화면을 떠남 · 계정이 바뀜)는 적용하지 않는다 — 배치는 화면을 떠날 때 저장하지 않는다(AGENTS.md '사무실 경계', 코덱스가 짚음).
- **이름표는 의자와 스툴에**(내 자리로 정할 수 있는 가구 — `seat: true`). 소파 · 벤치처럼 누구나 앉는 자리(`rest`)에는 이름 칸이 없다. 이름표의 높이는 의자 등받이에 맞춘 것이라 스툴 위에서는 조금 떠 보인다(다듬기의 몫). 캡처: `docs/superpowers/mockups/office-r3/3-4-*.jpg`.
- 한솔의 저장된 캐릭터 그림은 **앞모습(D)이 비어 있다**(2026-12-11 사본) — 아래를 볼 때 캐릭터가 안 보이는 것은 그 그림 때문이다(코드의 문제가 아니다).

### 3차 3-6 시점 돌리기 (`사무실/36-시점-돌리기`)
- **방향**(`domain/officeTurn.ts`, `OfficeTurn` 0~3): 화면을 오른쪽으로 90도씩 돌린 횟수. 0 = 예전 그대로(카메라가 남쪽, 화면 위 = 북). 1 = 북쪽이 화면 오른쪽(카메라 동쪽), 2 = 아래, 3 = 왼쪽. **세계의 좌표는 그대로다** — 배치 · 걷기 · 가스 · 가구 · 사람은 방향을 모른다. 카메라만 그 방향으로 돈다(`officeCameraFocus(…, turn)` · `officeCameraPose(…, quarter)` — 돌아가는 동안은 정수가 아닌 값).
- **보이기 · 가리기를 정하는 자리는 하나: '화면에서 본 틀'**. 카메라가 남쪽에 있다고 굳혀 둔 계산(벽의 평면도 — 낮은 턱은 카메라 쪽 바깥벽, 벽 가림 `officeWallHides`, 보드 · 창문 가리키기)은 고치지 않았다. `officeTurnedRoom(grid, wallItems, turn)` 이 방을 그만큼 돌려 놓은 칸 지도와 벽붙이를 돌려주고, `OfficeScene.setRoom` 이 그것으로 바닥 · 벽 · 벽붙이를 지은 뒤 묶음(`roomWorld` · `roomSharp`)을 정수 행렬로 되돌려 놓는다(`setTurn`). `stepWalls` 와 무대의 `boardAimed` · `ventAimed` 도 나 · 카메라 · 마우스를 그 틀로 옮겨(`officeTurnPoint` · `officeTurnEye` · `officeTurnAim`) 예전 함수를 그대로 부른다. **방의 종류에 따라 그리지 않을 것(3-2)은 `setRoom` 맨 위의 `seen.grid` · `layout.wallItems` 를 걸러 넘기면 네 방향에 다 먹는다.** `setRoom` 안의 좌표는 모두 '화면에서 본 틀'의 값이다(세계의 값이 필요하면 `cell()` 처럼 `officeTurnPointBack`).
- **돌린 화면의 약속**: 이동 키는 화면 기준(`officeTurnPointBack(builtTurn, 키)`), 사람 그림은 화면에서 보이는 쪽(`officeTurnFacing`), 세워 둔 그림은 그 방향의 카메라를 향해 선다(`officeTexture.ts` 의 `toward` — 방향 0 은 예전 식 그대로). 보드는 **카메라를 마주 보는 벽의 것만** 그려지고 눌린다(북쪽 벽에만 건다는 저장 규칙은 그대로 — 돌린 화면에서는 안 보인다). F · 숫자 키는 어느 방향에서나 연다. 앉았다 일어날 때 의자 · 스툴은 화면의 아래쪽으로, 소파 · 벤치(3-3)는 방에 놓인 대로 보던 쪽 앞으로 나온다(`standUp`). 꾸미기의 벽 가리키기는 `OfficeAim.turn`(무대가 넣는다)을 `officeRooms.ts` 의 `aimOn` 이 읽는다 — 가게와 `officeWallSnap` · `officePickWallItem` 은 세계의 값 그대로다.
- **돌아가는 움직임**: 무대의 `yaw`(90도 = 1)가 0.26초(`OFFICE_TURN_SECONDS`) 동안 `yawGoal` 로 간다('최소'면 바로). 반을 넘는 순간 벽을 그 방향 것으로 다시 짓는다(`buildTurn` — 방 다시 짓기와 같은 값). 다 돌면 그리기를 쉰다. `setViewTurn(turn, instant?)`, 키는 Q · E(`officeTurnKey`), 점검 손잡이 `turnTo(turn, instant?)` · `stats().turn` · `toClient(x, z, y?)`.
- **저장**: 이 PC 설정 `preferences.json` 의 `officeView.turn`(1 · 2 · 3, 없어도 되는 칸 — 돌리지 않았으면 적지 않는다). 배치 · 그림 파일은 손대지 않았다. v1.155.0 은 이 칸을 읽지 않고, 시점을 저장할 때 빼고 적는다(방향만 처음으로).
- **알고도 둔 것**: 화면 세로로 뻗은 벽은 어느 방향에서도 내려가지 않는다(예전 규칙). 카메라가 사무실 가장자리에 멈춘 채 그런 벽 바로 너머에 서면 벽이 나를 덮는다 — 한솔의 배치, 기본 시점에서 9,700여 자리 중 기본 236 · 오른쪽 552 · 뒤 128 · 왼쪽 638(`officeViewVerify.test.ts` 가 더 늘지 않게 쥔다. 옆에서 본 테라스 띠가 가장 심해 몸의 절반). 세로 벽도 내리면 0 이 되지만 기본 방향의 그림이 달라진다 — 다듬기에서 한솔과 정한다. 가로 벽의 잣대는 네 방향 모두 0(왼쪽에서 62/60 한 자리만 벽 끝 0.15칸을 스친다).
- 점의 크기(`baseScale`)는 돌려도 같다(돌린 사무실이 화면에 다 들어오지 않으면 카메라가 따라간다). 한솔의 저장된 캐릭터는 앞모습 그림이 비어 있다(앞을 보면 그림자만 — 이번 작업과 무관).
- 테스트: `tests/officeTurn.test.ts`(틀 옮김 · 카메라 숫자 고정 · 네 방향의 보드 · 창문 · 벽 붙이기 · 저장 칸 · 패널), `officeViewVerify.test.ts` 의 네 방향 잣대. 화면 밖 창 시나리오는 스크래치 `office-r3/3-6/t3.cjs`(네 방향 × 걷기 · 앉기 · 보드 · 창문 · 꾸미기 · 방구, 146개 확인).

### 3차 3-7 가구 일괄 선택 · 이동 (`사무실/37-일괄-이동`)
가구 도구에서 놓인 가구를 여러 개 골라 한꺼번에 옮기고 · 돌리고 · 복제하고 · 색을 바꾸고 · 지운다. **저장 파일은 건드리지 않았다** — 고른 것은 화면에 있는 동안의 상태일 뿐이다(새 칸 없음, version 1 그대로, 옛 버전이 버릴 것도 없다).
- **상태**(`domain/officeDecoStore.ts`): `OfficeDecoState.picked: readonly string[]`(고른 순서의 id). **`edit.selectedId` 는 꼭 하나를 골랐을 때만 그 id 이고 여럿이면 null 이다** — `put()` 의 `settlePicks` 가 둘을 맞춘다. 예전부터 `selectedId` 만 쓰던 길은 그대로 돈다: `selectedId` 를 주면 목록은 그 하나, 가구 도구가 아니거나 놓는 중이면 목록을 비우고, 배치가 바뀌면 사라진 가구를 뺀다. 되돌리기 · 다시 하기 · 처음 배치 · `replace` 는 고른 것을 놓는다. `edit` 의 모양은 바꾸지 않았다. **이름이 닮은 둘**: 상태의 `group`(문자열)은 3-3 의 '펼쳐 둔 가구 묶음'이고, 여럿을 고른 덩어리는 `picked` · `getGroup()` · 안쪽의 `haul`(함께 끄는 중)이다.
- **고르기**: `pointerDown(point, { add })` — 빈 바닥이면 고르기 네모(`Band`: 바닥의 칸 좌표, 반 칸 눈금에 바깥쪽으로 맞춤, 0.2칸 넘게 끌어야 네모)를 시작하고 true 를 돌려준다(무대가 포인터를 붙잡는다). `add`(Shift)면 누른 가구를 더하거나 빼고, 네모는 고른 것에 더한다. 놓을 가구를 고른 동안(`edit.place`)에는 예전처럼 놓는다. `pickAll(at)` = 그 자리가 든 방의 가구 전부(Ctrl+A — 무대는 내 캐릭터의 자리를 준다). 읽기: `getBand()` · `getGroup()`(`OfficeGroup { items[{ id, box, cx, cz }], ok, dragging, preview }` — 네모로 고르는 중에는 걸린 것을 미리 보여 준다) · `getCursor()`(`'move' | 'crosshair' | ''`).
- **함께 하기**: 고른 것 가운데 하나를 끌면 `GroupDrag` — 잡은 가구가 `officeDragSpot` 으로 맞춰 간 만큼(dx, dz) 모두가 간다. 놓을 수 있는지는 `officeFitField`(덩어리 밖 가구의 네모를 한 번 모아 둔 것) + `officeGroupFits`(규칙은 `officePropFits` 와 같다 — 테스트가 600번 견준다. 덩어리 안끼리는 따지지 않는다)로 반 칸이 바뀔 때만 따진다. 하나라도 못 놓으면 `ok = false`, 떼면 모두 제자리. `nudge(dx, dz)`(방향키. 둘 이상 골랐을 때만 true — 아니면 걷기) · `rotate()`(→ `officeGroupTurn`: 두르는 네모의 가운데를 축으로 (rx, rz) → (rz, -rx), 돌린 뒤 서로 겹치면 `officeGroupApart` 가 막는다) · `duplicateSelected()`(→ `officeGroupCopySpot`: 동 · 남 · 서 · 북, 반 칸씩 `OFFICE_COPY_REACH` 12칸까지. 새 id, 내 자리는 원래 의자 그대로, 복제한 것이 골라진다) · `pickTint`(색을 받는 가구만. 색이 섞인 덩어리에서는 색 칸이 견본의 첫 색을 보여 주므로, 패널이 끄는 동안 `from`(칸이 보여 주던 색)을 함께 넘긴다 — 창에서 Esc 로 그 색이 다시 오면 끌기 전의 배치를 그대로 돌려준다. 코덱스가 찾은 것) · `removeSelected()`(`officeDecoRemoveMany` — 내 자리 의자가 들어 있으면 `mySeat` 도 null). 모두 `commit` 한 번 = 되돌리기 한 단계 = 저장 한 번. 하나만 골랐을 때의 '하나 더' · R · Delete 는 예전 그대로다.
- **키**(`domain/officeInput.ts`): `officeEditKey` 에 `'all'`(Ctrl+A) · `'copy'`(Ctrl+D), `officeNudgeKey`(방향키만 — WASD 는 늘 걷기). 누르고 있어도 한 번에 한 칸이다(`event.repeat` 은 삼키기만 한다).
- **그리기**: `OfficeScene.setPicks(boxes, ok)` — 고른 가구마다의 네모를 **한 물체**에 모아 그린다(꼭짓점만 다시 채우고, 모자랄 때만 자리를 두 배로). `setBand(box)` = 옅은 면 + 테두리. 무대 `syncDeco` 는 끄는 동안 가구마다 `movePropTo` 만 부른다 — `setProps`(전부 다시 짓기)는 끌기가 옮기지 않고 끝났을 때 한 번뿐이다. 패널의 '고른 가구' 칸은 여럿을 고르면 보이는 데까지 스스로 내려온다(`scrollIntoView({ block: 'nearest' })`).
- **`officeSnapHalf` 는 이제 -0 을 내지 않는다**(`+ 0`): -0 은 파일에 0 으로 적혀, 쓴 것과 읽은 것이 `deepEqual` 로 달라진다. 가구 좌표를 계산으로 만드는 곳은 끝에 `+ 0` 을 둔다.
- **뒤에 오는 사람이 알 것**: 방향키 옮기기는 **화면의 그쪽**으로 간다 — `officeNudgeKey` 가 준 방향을 무대가 걷기 키와 같은 규칙으로 바닥의 방향으로 되돌린다(`officeTurnPointBack(builtTurn, …)`, 3-6 의 시점 돌리기와 합치며 넣었다). 가게의 `nudge(dx, dz)` · 덩어리 돌리기 · 복제 자리(동 → 남 → 서 → 북) · Ctrl+A 는 바닥의 좌표 그대로다(방향을 모른다). 네모는 화면이 아니라 `floorPoint` 가 준 바닥 좌표로 잡으므로 시점이 돌아도 고르는 것은 맞다(90도씩이라 화면에서도 네모다). 돌지 않는 2칸 그림이 든 덩어리는 네 번 돌려도 제자리로 오지 않을 수 있다. **3-3 · 3-4 와 합치며 정한 것**: 옮기기 · 돌리기는 가구가 지닌 것(색 · 모양 옵션 `look` · 자리 이름표 `seat`)을 그대로 두고, **복제는 `seat`(이름표 · 주인)만 옮기지 않는다**('하나 더'와 같다 — 같은 이름표의 자리가 둘이 되지 않게). 여럿의 색 줄도 `DecoColor` 하나이고, 색이 섞였을 때 눌린 견본이 없게 `mark`(없어도 되는 칸, 기본은 `value`)를 더했다. '고른 가구' 묶음은 제목 id(`office-deco-selected`)로 찾아 내린다 — 이 묶음을 접는 묶음으로 바꾸면 여럿을 골랐을 때 펼쳐 줘야 개수가 보인다. 여럿을 고른 동안에는 모양 옵션 · 자리 이름 줄이 없다(하나를 골라 고친다). 키보드만으로는 '방 전부'만 고를 수 있다(일부 고르기는 마우스).
- 테스트 `tests/officeMultiSelect.test.ts`(20개): 규칙 · 고르기 · 옮기기 · 그 밖의 일 · 12월 배치의 책상 여섯 + 의자 여섯 · 장면 · 무대의 줄 · **무작위 편집**(씨앗 10개 × 140걸음, 걸음마다 `checkOffice` + 놓일 수 없는 자리에 놓인 것 없음 + 목록과 `selectedId` 의 맞음 + 한 편집 = 한 저장. `OFFICE_MULTI_SEED` · `OFFICE_MULTI_STEPS` 로 다시 돌린다). 캡처 `docs/superpowers/mockups/office-r3/3-7-*.jpg`.

### 3차 3-3 독립 검증 (`사무실/33-가구-추가-검증`)
- **고친 것 하나 — 자리는 그 방의 것**: 방 사이의 벽에 붙여(또는 벽을 보게) 놓은 소파에 **옆방에서** F 로 앉았고, 일어나면 **벽 너머 옆방**에 섰다(앉은 채 그 가구를 지웠을 때도). 남쪽이 방 사이의 벽인 의자 · 벽 너머의 내 자리는 v1.155.0 부터 그랬다. `officeNearestFree` 와 자리까지의 거리가 벽을 가리지 않아서다. 이제 `officeSameRoom(grid, a, b)` 로 내가 선 방의 자리만 닿고(내 자리도), 일어설 곳은 `officeStandSpot(grid, seat, step)` 이 자리의 방 안에서 찾는다(그 방에 설 칸이 없을 때만 방을 가리지 않는다). 숫자키 4 는 예전처럼 어디서든 내 자리에 앉힌다. 문 앞의 자리도 문 너머에서는 닿지 않는다(한 걸음 들어가서 앉는다). 한솔의 지금 배치(자리 31개)에서는 일어서는 칸이 하나도 달라지지 않는다. 테스트는 `tests/officeSeatRoom.test.ts`.
- **고친 것 둘 — 마우스로 가구를 고른 뒤의 방향키**: 3-3 만 있을 때, 묶음 안의 가구 단추가 방향키로 포커스를 옮기게 되면서(`officeRoveKeys`) 마우스로 고른 뒤에도 방향키가 걷기 대신 목록 안을 돌았다(그 키가 없던 예전에는 다른 단추처럼 방향키가 무대로 가서 걸었다). 3-4 의 공용 부품 `DecoChoices` 가 마우스로 고르면 포커스를 무대에 돌려주어(`settle`) 합친 지금은 걷는다 — 앱의 엔진에서 다시 확인했고 `tests/officeSeatRoom.test.ts` 가 그 줄을 고정한다. 키보드로 고르면(Enter · Space) 포커스는 목록에 남는다.
- **기록을 바로잡음**: 위의 '옛 버전은 새 가구를 파일에 그대로 둔다'는 맞다. 다만 **스툴을 내 자리로 정한 파일**을 v1.154.0 · v1.155.0 이 열면 내 자리가 '없음'으로 열린다(옛 `sanitizeOfficeDeco` 가 모르는 종류를 자리로 치지 않는다 — 파서만 보는 기준 테스트에는 드러나지 않는다). 그 버전에서 꾸미기를 저장하면 '없음'이 파일에 남는다. 가구는 그대로다.
- **깨뜨려 봤으나 버틴 것**(앱의 엔진, 진짜 마우스 · 키):
  - 옛 배치 셋(한솔 사본 403 · fixture 153 · 처음 배치 125 메시)의 장면이 v1.155.0 의 코드로 지은 것과 메시마다 같다(자리 · 도형 · UV · 재질 · 텍스처의 점). 한솔 사본은 읽고 다시 써도 파일 그대로다.
  - 서른 가지 × 네 방향 × 벽 · 모서리 840 자리: 그려진 아랫부분이 막는 네모를 0.11칸 넘게 벗어나지 않는다(사람 반지름 0.27). 벽 너머 · 바닥 밖에는 놓이지 않는다. 냉장고로 문을 막으면 길찾기는 0.8ms 에 '없음'. 이상한 `look`(5 · 99 · 모르는 열쇠 · 의자에 붙은 것)은 책상을 깨뜨리지 않는다.
  - 앉기: 소파 세 자리 · 바깥벽을 본 소파 · 벤치 · 1인 소파 · 변기 · 스툴(보던 쪽 그대로) · 스툴을 내 자리로(F · 숫자키 4) · 앉은 채 방구 · 앉은 채 그 소파를 돌리고 지우고 되돌리기 · 앉은 채 옆방으로 끌어 옮기기(같이 가고, 그 방에서 일어난다).
  - 그리는 순서: 냉장고 · 파라솔 · 큰 화분 · 바 테이블 · 소파의 앞뒤, 시점 셋. 자리 세트를 네 방향으로(모니터 셋 · 색 — 옆과 뒤에서도 모니터가 맞게 선다).
  - 가구 300개(40×22 방, 한 칸짜리 240 + 넓은 것 60): 그리는 부름 1,744 · 걷는 동안 한 장 4.2ms · 텍스처 66 · 하나를 바꿔 전부 다시 짓기 9ms.
  - 고르기 패널: 키보드만으로(Space 로 펴기 → Tab → 방향키 · Home · End → Enter → Esc → Shift+Tab → Enter 로 접기, 그동안 사람은 걷지 않는다), 낮은 창(1000×520)에서 묶음을 바꿔 펴도 누른 줄이 화면에 남는다, 밝은 화면, 휠은 패널만 굴린다.
- **알고도 둔 것**: 가구가 내 위에 놓여 밀려날 때(`stepOfficeWalker`)는 여전히 벽을 가리지 않고 가장 가까운 칸으로 간다(v1.155.0 과 같다). 파라솔의 천은 제 칸보다 0.45칸 넓어 옆 칸의 것을 덮어 그린다.

### 3차 3-1 벽 · 문 · 창 종류 (`사무실/31-벽-문-창`)
- **저장 칸(모두 없어도 되는 새 칸, 파일 버전 1 그대로)**: 배치의 `wallSkins: [{ dir:'h'|'v', line, from, to, kind:'glass'|'frost'|'rail', dim?:2|3|4, blind?:1|2 }]`(`h` = z=line 위에서 x 를 따라, `v` = x=line 위에서 z 를 따라. 한 칸 단위, 많아야 512, 늘 정돈된 모양: h 먼저 · 줄 · 시작 순, 같은 모습은 이어 붙임, 기본값은 쓰지 않음) / 벽에 붙은 것의 `leaf?:'wood'|'glass'|'frost'`(문 · 테라스 문) · `form?:'wide'|'full'` · `blind?:1|2`(창). `OFFICE_WALL_ITEM_KINDS` 에는 이름을 더하지 않았다. 옛 버전(v1.154.0 · v1.155.0)은 이 칸만 버리고 나머지를 그대로 읽는다(`tests/officeReleasedRead.test.ts`) — 버리면 유리 · 난간은 보통 벽, 문짝은 없음, 창은 같은 자리 · 같은 크기의 보통 창.
- **파일**: `shared/officeLayout.ts`(`parseOfficeWallSkins` — 틀린 칸만 버린다) · `domain/officeWallSkins.ts`(새 파일: 이름표 · `officeWallLooks` · `officeWallLookAt` · `officeWallSkinPaint` · `officePruneWallSkins` · `officeDecoPruneWallSkins` · `OFFICE_WINDOW_SHAPES` · `officeWallItemWith`) · `domain/officeWalls.ts`(`officeWallPlan(grid, items, skins)` 의 조각마다 `skins` 구간) · `domain/officeRoomArt.ts`(`officeGlassPixels` · `officeRailPixels` · `officeDoorLeafPixels` · `officeVentPixels(..., look)`) · `render/OfficeScene.ts`(유리 상자 · 난간 상자 · 문짝, `stepDoors(people, dt, instant)` · `doorsOpen()`) · `domain/officeRooms.ts`(`officeWallEdgeAim` · `officeWindowReshape` · `officeWallItemOption`) · `domain/officeDecoStore.ts`(`setWallMode` · `chooseSkin` · `setSkinOption` · `chooseDoorLeaf` · `chooseWindowForm` · `nudgeWindowWidth` · `setWindowBlind`) · `ui/OfficeDecoPanel.tsx`(벽의 묶음도 3-4 의 부품 `DecoGroup` · `DecoChoices` · `DecoRow` · `DecoSteps` 로 놓았다).
- **규칙**: 재질은 **서 있는 벽 변**에만 남는다 — 방을 합치거나 바닥을 걷어 벽이 사라지면 `officeDecoPruneWallSkins` 가 그 구간을 지운다(읽을 때도 `sanitizeOfficeDeco` 가 한다). 걷기 · 방구 · 벽에 붙이는 규칙은 재질과 무관하다(유리 · 난간도 벽). **난간에는 보드 · 창 · 테라스 문을 붙이지 못하고**(문은 된다), 그런 것이 붙은 변은 난간으로 칠해지지 않는다. 유리 틀 색은 방의 벽 색에서 셈한다(`officeShade`). 통창은 y 0.12~2.88(벽 높이 0~3 안).
- **그리기**: 유리는 벽 높이의 상자에 반투명 면(`depthWrite:false`, `renderOrder 2`), 난간은 높이 `OFFICE_RAIL_HEIGHT`(0.875)의 상자(`alphaTest`). `DropWall.clear`(난간, 블라인드 없는 '맑음 · 옅음' 투명 유리)는 **나를 가려도 내려가지 않는다** — 젖빛 · 흐린 유리 · 블라인드 친 유리, 그리고 **보드나 창이 붙은 벽**(맑은 유리라도 붙은 것이 뒤를 가린다)은 보통 벽처럼 내려간다. 어느 벽이 가리는지는 그대로 `officeWallHides` · `stepWalls` 가 정한다(북쪽이라는 가정을 더하지 않았다). **3-6 을 합친 뒤**: 재질도 방과 같이 '화면에서 본 틀'로 옮겨 짓고(`officeTurn.ts` 의 `officeTurnWallSkins`), `stepDoors` 는 사람의 자리를 그 틀로 옮겨 본다 — 네 방향에서 유리 · 난간 · 문짝이 서고 열린다(테스트 · 화면 확인). 남쪽 낮은 턱의 유리는 턱 위 허리 높이 띠로만 그린다.
- **문짝**: 그림일 뿐 걷기를 막지 않는다. 사람이 `OFFICE_DOOR_OPEN_REACH`(1.2) 안에 오면 접히듯 열리고 떠나면 닫힌다. 움직임 '최소' · OS 동작 줄이기면 중간 없이 바로. 나란히 붙인 문들은 넓은 문 하나다(사이 기둥 없음, 바깥 문틀로 접히고 손잡이가 가운데서 만나며, 어느 쪽 앞에 서도 같이 열린다). 테라스 문의 문짝은 그림만 바꾸고 여닫기는 예전대로 F 다. **다른 사람을 무대에 넣는 조각은 `stepDoors` 의 `people` 에 그 사람들도 넘긴다(지금은 나 하나).**
- **꾸미기**: '벽' 도구(이름을 '벽 · 문 · 창' → '벽'으로 줄임) 안에 '붙이기 / 재질' 두 갈래. 재질은 벽을 따라 끌어 칠하고(한 번 = 되돌리기 한 칸 = 저장 한 번), 칠한 벽을 누르면 '비침'(맑음 · 옅음 · 흐림 · 짙음) · '블라인드'(걷음 · 반 · 내림). 창은 '모양'(보통 · 넓은 창 · 통창) · '폭'(1~12칸) · '블라인드'. `officeWallEdgeAim` 은 **가리킨 자리를 실제로 품은 벽**을 먼저 고른다(같은 줄의 옆 벽 끝 칸이 잡히던 것을 고침).
- **테스트**: `tests/officeWallSkins.test.ts`(12) · `officeInvariants.ts`(재질 불변식 (g)) · 무작위 둘에 '재질 칠하기'(바닥 시험은 자기 주사위 `skinRnd`, 공간 시험은 `repaint` — 기존 걸음의 주사위 순서를 건드리지 않는다). 점검 손잡이 `stats().doors`(문짝마다 0~1).
- **알고도 둔 것**: 난간 너머가 빈 땅이면 사이로 화면 바탕이 보인다(테라스 방이 붙어 있으면 그 바닥이 보인다). 사무실 안에서 블라인드를 올리고 내리는 조작은 넣지 않았다(꾸미기에서만). 한솔의 그림 파일은 캐릭터 **앞모습(D)이 빈 그림**이라 아래로 걸으면 캐릭터가 안 보인다 — 이번 변경과 무관한 저장 자료다.

### 3차 3-4 검증에서 고친 것 (`사무실/34-꾸미기-통일-검증`)
- **붙어 있는 자리의 이름표가 서로를 덮지 않는다**: 한 칸 간격의 자리(스툴 · 1인 소파)에 긴 이름을 적으면 옆 이름표가 글자를 가렸다. `officeSeatLabelLevels(boxes, step, gap)`(`domain/officeNames.ts`, 그리지 않는 순수 함수)가 왼쪽부터 놓으면서 겹치는 것만 한 단씩(`OFFICE_SEAT_LABEL_LEVELS` = 3단까지) 올린다. 겹치지 않는 이름표는 건드리지 않는다(짧은 이름의 사무실은 예전 그림). 세 단이 다 찼으면 제자리(예전처럼 겹친다 — 날아가지 않게).
- **멀리 물러나도 이름이 읽힌다**: 꾸미기에서 휠로 물러나면 이름표가 점 몇 개로 뭉개졌다. `OfficeSeatLabels.face(camera, cellPx)` 가 글자가 화면에서 9점 아래로 내려가는 만큼만 판을 키운다(`officeSeatLabelGrow` — 판마다 제 글자 크기로 센다. 폭 상한에 걸려 줄여 둔 긴 이름은 더 키운다. 앱에서 적을 수 있는 이름은 평소 배율에서 1배 — 그림이 같다). 무대가 한 칸의 화면 크기(`OFFICE_TEXEL × scale ÷ minify ÷ 화면 배율`)를 넘겨준다.
- 판의 자리는 카메라의 **방향**에만 달렸다(자리는 장면 안의 것). 그래서 `face` 는 방향 · 배율 · 이름표가 달라졌을 때만 다시 센다 — 걷는 동안에는 세지 않고, 이름표가 걷는 중에 단을 바꾸지도 않는다. 겹침은 카메라의 오른쪽 · 위쪽 축으로 잰다(같은 줄의 자리는 카메라에서 같은 거리라 원근이 있어도 맞다).
- **끄는 동안 이름표가 가구를 따라간다**: 배치는 놓을 때에야 바뀌어서, 의자 하나를 끌든 여럿(3-7)을 끌든 이름표는 옛 자리에 남았다가 놓는 순간 건너뛰었다. 무대 `syncDeco` 가 `movePropTo` 에 준 가운데(`hauled`)를 `syncSeatLabels` 에 넘기고, `officeSeatLabelsMoved(labels, moved)` 가 그만큼 옮긴 목록을 준다(옮길 것이 없으면 받은 목록 그대로 — 다시 그리지 않는다). 가구를 끌어 옮겨 보이는 길을 새로 만들면 여기에도 넘긴다.
- **보이는 글자가 없는 이름은 빈 이름**: 붙여 넣은 폭 없는 빈칸이나 한글 채움 글자(U+3164)만으로 방 이름 · 자리 이름을 적으면 빈 제목 · 빈 이름표가 남았다. `officeNameClean` 이 그런 이름을 ''로 돌려준다(방은 예전 이름 그대로, 자리는 이름표를 뗀다). 이름 안에 섞인 것(그림 글자를 잇는 글자)은 그대로 둔다. 둘째 묶음의 조종 글자(U+0080~009F)도 빈칸으로. **읽는 쪽(`parseOfficeSeatTag` · 방 이름)은 손대지 않았다** — 파일의 모양과 예전 버전이 읽는 것은 그대로다.
- **알고도 둔 것**: 글자 칸의 길이 제한이 국기 같은 그림 글자를 반만 남길 수 있다(칸은 UTF-16 단위로 세고 다듬기는 글자 수로 센다 — 깨진 글자는 아니고 낱글자 하나가 남는다). 가장 멀리 물러난 채 긴 이름이 한데 몰려 있으면 세 단으로도 모자라 겹친다. 돌려 보기(3-6)의 묶음은 시점 패널의 예전 묶음과 같은 모양이라(제목 줄 오른쪽에 나침반 — 공용 부품에 그 자리가 없다) 옮기지 않았다.
- 테스트: `tests/officeNames.test.ts` 에 둘(이름표의 단 · 안 보이는 이름). 화면 밖 창 시나리오는 스크래치 `office-r3/3-4v/`(진짜 색 고르는 창 · 방 이름 · 이름표 · 키보드만으로 패널 · Q/E 가 글자 칸에서 새지 않는가). 캡처: `mockups/office-r3/3-4-labels-side-by-side.jpg` · `3-4-labels-far.jpg`.

### 3차 3-7 독립 검증 (`사무실/37-일괄-이동-검증`)
저장 파일 · 패널 · 그리기는 건드리지 않았다. 고친 것은 가게 두 줄과 무대의 듣는 사건 하나다(3-1 · 3-3 · 3-4 · 3-6 을 합친 통합 가지 위에서 봤다).
- **고친 것 하나 — 덩어리를 놓은 뒤에도 남던 한 줄**: 여럿을 골랐다가 빈 바닥을 누르거나, 고른 것 하나만 눌렀다 떼거나, 덩어리 밖의 가구를 누르면 고른 것은 풀리는데 무대 아래 한 줄은 계속 '골랐어요: 가구 N개. 끌거나 방향키로 함께 옮깁니다.'였다(그때 방향키는 걷기다). `put()` 이 `settlePicks` 바로 뒤에서 **고른 것이 둘 미만인데 줄이 `GROUP_HINT` 로 끝나면 비운다**(빈 줄이면 도구의 기본 안내가 뜬다). 방금 한 일의 줄(옮겼어요 · 색을 바꿨어요)은 그대로 둔다. 여럿에게 `GROUP_HINT` 로 끝나는 줄을 새로 만들면 이 규칙이 알아서 지운다.
- **고친 것 둘 — '뗐다'가 오지 않은 끌기**: 3-7 로 가구 도구의 끌기가 셋(하나 `drag` · 덩어리 `haul` · 네모 `band`)이 되면서, 끌기가 열린 채 다시 눌리면 둘이 겹쳐 뗄 때 하나만 끝났다 — 남은 덩어리가 단추 없이 마우스를 따라다니다 다음에 뗄 때 그 자리에 놓였다(저장까지). 앱의 엔진(Electron 33)은 끄는 사이 단추 상태를 놓치면 **`pointerup` 도 `pointercancel` 도 없이 `lostpointercapture` 만** 보낸다(쟀다. 보통 뗄 때는 `pointerup` → `lostpointercapture` 순서). 그래서 ① `pointerDown` 은 첫머리에서 열린 끌기를 `pointerCancel()` 로 끝내고(놓지 않는다 — 모든 도구), ② 무대는 `lostpointercapture` 에도 `onPointerCancel` 을 건다(보통 뗄 때는 이미 끝난 뒤라 아무 일도 없다). **끌기를 새로 만들면 `dropGestures` · `isDragging` 에 넣는 것만으로 둘 다 따라온다.**
- **깨뜨려 봤으나 버틴 것**(앱의 엔진, 진짜 마우스 · 키, 한솔 배치 사본 58개):
  - 꾸미기 밖의 바닥 끌기는 걷기뿐 · 놓는 중의 누름은 놓기 · 한 개 끌기 그대로. 끄는 도중의 Esc · 되돌리기 · 방향키 · R · Delete · Ctrl+D · Ctrl+A · 색 · 도구 바꾸기 · 꾸미기 끄기(네모와 덩어리 끌기 각각 — 편집은 그 키의 것 하나뿐, 뒤늦은 '뗐다'는 아무것도 안 한다). Shift+누름 · Ctrl+A 가 글자를 고르지 않는다.
  - 덩어리 옮기기: 바닥 끝 · 벽 너머는 거절, 테라스 방으로는 한 번에, 내 캐릭터가 선 칸은 거절(끌기 · 방향키 모두, 나는 걷지 않는다), 덩어리 안끼리 서로의 자리로, 카펫과 그 위의 소파 · 탁자는 한 네모에 함께 잡히고, 3-1 의 유리벽도 벽이다. 내 자리 의자가 든 덩어리: 앉은 채 옮기면 같이 가고, 지우면 일어서며 내 자리도 지워지고, 되돌리면 돌아오고, 복제해도 내 자리는 원래 의자.
  - 돌리기: 1×1(반 칸) · 2×1 · 3×1 · 4×4 를 섞은 덩어리 3,000개가 네 번 돌면 제자리(규칙 함수로. 돌지 않는 그림이 든 것은 위에 적힌 대로라 보지 않았다). 3-6 의 네 방향에서 네모는 바닥의 같은 네모를 잡고, 방향키 오른쪽은 화면의 오른쪽이다. 모니터 셋 책상(3-3)은 복제해도 셋이고, 이름표(3-4)는 복제에 따라오지 않는다.
  - 한솔 배치에서 무작위 편집 40씨앗 × 220걸음(서 있는 사람 포함) + 기존 무작위 시험 씨앗 11~60 × 400걸음: 걸음마다 불변식, 끝에 저장 → 읽기가 같고 v1.154.0 · v1.155.0 파서가 읽는다. 되돌리기 · 다시 하기를 섞은 뒤 새로 고침해도 화면과 파일이 같다. 1,024개에서 복제는 알리고 거절.
  - 가구 460개 방에서 400개를 네모로 골라 끌기: 한 걸음(가게 + 무대) 가운데값 0.3ms · 가장 느린 것 1.8ms, 끄는 동안 147장 모두 16.8ms 안(느린 장 0), 고른 표시 400개가 더하는 그리는 부름은 2. 색을 고른 뒤에도 방향키 · Delete 는 무대로 간다. 밝은 화면에서도 네모와 고른 표시가 보인다.
- **알고도 둔 것**: 카펫 위에서 누르면 네모가 아니라 카펫 한 장을 잡는다(카펫도 가구 — 휴게 자리를 통째로 고르려면 카펫 밖 빈 바닥에서 네모를 시작하거나 Ctrl+A). Shift 없이 네모를 시작한 뒤의 Esc 는 누르는 순간 풀린 고르기를 돌려주지 않는다. 복제는 12칸 안에 같은 모양의 빈자리가 없으면 거절한다(꽉 찬 방). 끄는 동안의 이름표는 3-4 검증이 고쳤고(위), 합친 뒤 같이 봤다 — 덩어리를 끌면 이름표가 따라가고, 붙잡기를 잃어 끌기가 끝나면 가구 · 고른 표시 · 이름표가 함께 제자리로 온다.
- 테스트: `tests/officeMultiSelect.test.ts` 에 둘(한 줄이 덩어리와 함께 사라진다 · 새 누름이 열린 끌기를 끝낸다 + 무대의 `lostpointercapture` 줄).

### 3차 3-1 독립 검증 (`사무실/31-벽-문-창-검증`)
- **고친 것 하나 — 나란한 문 셋 이상의 가운데 문짝**: 문을 셋 넷 나란히 달면 열린 가운데 문짝이 제 자리의 끝에 접혀 **지나다니는 길 한가운데**에 서 있었고 사람이 그것을 뚫고 지나갔다. 이제 문짝은 넓은 문(`doorway`)의 **가까운 바깥 문틀**로 접혀 옆 문짝 곁에 겹쳐 선다(`OfficeScene.setRoom` 의 `leaf(…, door, inset, line)` — 경첩이 바깥 문틀, 문짝은 거기서 제 자리만큼 떨어져 있어 묶음을 줄이면 차례로 겹친다). 하나 · 둘은 예전 자리 그대로다.
- **고친 것 둘 — 맑은 유리 벽의 닫힌 문짝 뒤**: 맑은 유리 벽은 나를 가려도 내려가지 않는데, 그 벽의 닫힌 **나무 · 젖빛 문짝** 뒤 1.2~1.8칸에 서면(앉으면) 몸이 문짝에 묻혔다. `stepDoors(people, dt, instant, watch?)` 에 내 자리와 카메라의 자리를 주면, 카메라를 마주 보는 벽의 비치지 않는 문짝(`DoorLeaf.solid`)은 **나를 가릴 자리에 내가 있는 동안** 열려 있다. 잣대는 벽 가림과 같다 — `officeWallHides(wall, me, eye, height)` 에 높이(문의 위 끝)를 줄 수 있게 했다(안 주면 벽 높이, 예전 답). 옆으로는 '문 가까이'와 같은 폭(`DOOR_SIDE_REACH`)까지만 본다: 문 옆 칸의 유리 뒤에서는 닫혀 있다. 시점(기울기 30 이면 3칸 뒤까지, 80 이면 거의 없음) · 돌려 보기에서도 같은 답이고, 가만히 있으면 다시 그리지 않는다.
- **고친 것 셋 — 옛 버전을 거친 통창**: v1.155.0 은 새 칸(`form` · `leaf` · `blind` · `wallSkins`)을 버리고 높이는 둔다. 그 버전이 다시 저장한 통창은 '모양: 보통'인데 키는 통창이고, '보통'을 눌러도 바뀌지 않았다(`chooseWindowForm` 이 '이미 같은 모양'으로 봤다). 이제 높이까지 그 모양일 때만 같은 것으로 본다. 저장 형식은 그대로다.
- **깨뜨려 봤으나 버틴 것**(앱의 엔진, 진짜 마우스 · 키, 한솔 배치 사본): 재질 14줄을 섞은 파일 읽기 · 유리 + 난간 + 젖빛 + 블라인드가 만나는 모서리 · 방 합치기 → 되돌리기 → 다시 하기와 바닥 걷어 내기 → 다시 깔기(유리는 벽이 선 칸에만 남고 되살아나지 않는다, 저장 = 화면) · 젖빛 유리 위 보드 붙였다 떼기 · 유리 너머의 가구 · 화분 · 가스 · 캐릭터(시점 30/80 × 원근 0/60, 네 방향) · 문 사이 빠른 왕복 · 문 뒤 스툴(3-3)에 앉기 · 움직임 줄이기 · Ctrl+A(3-7) 뒤의 재질 · E/Q 로 돌린 화면(3-6).
- **성능**: 유리 40구간에서도 가만히 있으면 다시 그리지 않는다(2초에 0장). 걷는 동안 한 장 2.1ms · 그리는 부름 989.
- **알고도 둔 것**: 난간끼리 만나는 꼭짓점의 기둥(`post`)은 늘 벽 높이다(한솔 배치에는 그런 자리가 없다). 남쪽(카메라 쪽) 난간은 바로 안쪽에 선 사람의 발을 가린다. 붙일 것을 든 채 **벽 끝 근처의 바닥**을 누르면 가까운 벽이 아니라 그 옆의 벽에 붙을 수 있다(벽면을 누르면 그 벽에 붙는다). 보통 벽이 내려가 있을 때도 그 벽의 문짝은 열린다(턱 안이라 티가 나지 않는다).
- 테스트: `tests/officeWallKindsVerify.test.ts`(셋 — 고치기 전 코드로 되돌리면 셋 다 실패한다). 스크래치 `office-r3/3-1v/`(v1~v7). 캡처: `mockups/office-r3/3-1-verify-doors.jpg`.

### 3차 3-6 독립 검증 (`사무실/36-시점-돌리기-검증`)
- **고친 것 하나 — 옆에서 볼 때의 발밑 그림자**: 사람 · 화분 · 큰 화분 · 세워 둔 그림의 그림자는 바닥에 눕힌 타원(가로 1 : 깊이 0.75)인데 늘 세계의 x 쪽으로 길게 눕혀 두어, 옆에서 보는 방향(1 · 3)에서는 좁고 깊게 보였다. 이제 `OfficeScene.layShadow` 가 그 방향에서 두 축을 바꿔 눕힌다 — `setTurn` 이 사람 · 가구 · 미리 보기의 것을 다시 눕히고, 돌린 채로 새로 짓는 길(`addPerson` · `setProps` · `setGhost`)도 같은 함수를 거친다. 방향 0 · 2 는 지은 숫자 그대로다. **그림자를 새로 만드는 곳을 더하면 `layShadow` 를 부른다**(그림자는 모두 `shadowGeometry` 하나를 쓰고 `layShadows` 가 그것으로 찾는다). 테스트는 `tests/officeScene.test.ts` 의 'foot shadows…'(고친 일곱 줄을 하나씩 망가뜨려 모두 잡히는 것을 봤다). 캡처 `office-r3/3-6-verify-shadow.jpg`.
- **기록을 바로잡음 — 옆에서 본 테라스**: 위의 '몸의 절반'은 발의 자리로 잰 값이다. 화면의 점으로 세면(캐릭터를 한 색으로 칠해 보이는 점의 수) 한솔의 배치 · 기본 시점에서 테라스에 선 캐릭터는 **옆에서 보는 두 방향에서 거의 다 가린다**(카메라 쪽 끝에서 보이는 것이 몸의 7~15%, 캡처 `office-r3/3-6-verify-terrace.jpg`). 두 칸마다 잰 202 자리 가운데 몸이 7% 넘게 가린 자리는 기본 15 · 오른쪽 45 · 뒤 39 · 왼쪽 51 — 눈으로 본 것은 모두 화면 세로로 뻗은 벽과 그 끝(문 옆의 벽 끝)이었고, 가로 벽은 네 방향 모두 내려갔다. 세로 벽을 내릴지는 여전히 한솔과 정할 일이다. **코드를 고치지 않는 길**: 사무실과 테라스 사이의 두 벽을 3-1 의 유리(맑음)로 칠하면 옆에서도 테라스의 캐릭터가 유리 너머로 비쳐 보인다(해 봤다).
- **깨뜨려 봤으나 버틴 것**(앱의 엔진, 진짜 마우스 · 키. 시나리오는 스크래치 `office-r3/3-6v/`):
  - **돌려 본 화면 = 돌려 놓은 방을 기본 방향에서 본 화면**(따로 만든 자): 한솔의 배치를 90 · 180 · 270도 돌려 놓은 파일을 기본 방향에서 찍은 것과, 원래 배치를 그만큼 돌려 본 것을 점마다 견줬다(시점 셋 × 방향 셋 × 아홉 자리 — 칸 가운데가 아닌 자리 둘 포함, 무늬 없는 바닥). 벽 · 벽 가림 · 바닥 · 가구가 같다(81쌍 가운데 80쌍은 한 점도 다르지 않고 한 쌍은 네 점. 고치기 전에는 위의 그림자만 달랐다 — 돌려 놓는 가구의 방향은 `rot - turn`).
  - 기본 방향: 3-6 이전의 코드와 지금 코드로 찍은 37장(처음 방 · 한솔 배치 × 시점 셋 × 자리, 꾸미기)이 점 하나 다르지 않다.
  - 도는 중 · 연타: E 20번 · Q/E 번갈아 · 누르고 있기(한 번만), 돌면서 걷기 · 눌러 가기 · 방구 · 꾸미기 켜고 끄기 · 가구를 끄는 채로 돌리기(마우스 밑에 놓인다), 시점 막대에 포커스(안 돈다) · 도트 편집기의 E(지우개 — 안 돈다), '최소'(바로), 숨은 창(그리지 않고, 돌아오면 고른 방향), 나갔다 들어오기(남는 것 0).
  - 방향 기억: 방향 칸이 없는 옛 설정 · 0 · 4 · -1 · 1.5 · "1" · null · 참 · 물체, 시점 칸이 목록 · 글자 · null — 모두 기본 방향으로 열리고 다른 설정을 지우지 않는다. 한 번 돌리면 깨끗한 값으로 적히고, 돌리자마자 나가도 적힌다. 시점 숫자가 틀려도 방향은 따로 읽는다.
  - 점 흔들림: 납작 시점에서 한 칸 · 1/4칸 · 1/10칸씩 걸어 카메라가 간 만큼 밀어 겹친 두 장의 차이가 네 방향에서 같다(오른쪽 한 칸 1.5~2.3%, 1/4칸 0.4~0.6%). 카메라가 점에 맞춰 서지 않는 것은 예전부터다.
  - 다른 조각과 함께(같은 견줌, 모두 한 점도 다르지 않다): **3-3** 가구 서른 가지를 네 방향으로 놓은 방(45쌍), **3-1** 한솔의 배치에 유리 · 젖빛 · 난간 · 블라인드 친 유리, 문짝 셋, 넓은 창 · 통창 · 블라인드를 더한 것(문 앞에 선 자리 포함 54쌍). **3-7** 네 방향에서 네모로 고르기 · 방향키 넷(화면의 그쪽, 막힌 쪽은 그대로) · 함께 끌기 · R · Ctrl+D · 되돌리기, 새 가구 놓기(미리 보기가 마우스 밑의 칸에 선다). **3-4** 의 자리 이름표도 네 방향에서 의자 위에 선다. 구현 쪽 시나리오(`office-r3/3-6/t3.cjs`)는 이제 여섯이 틀리게 나온다 — 가구 묶음의 클래스 이름이 3-4 에서 바뀌었고(소파 놓기 넷), 일어선 자리를 화면의 높이로 재는데 카메라가 따라가서다(둘). 일어서는 칸은 네 방향 모두 화면 아래쪽이다(막혔으면 그 방의 가장 가까운 칸).
- **알고도 둔 것**: 돌린 화면에서 숫자 키로 보드를 열면 창이 보드가 '있을 자리'(화면 가장자리나 밖)에서 자라난다 — 0.2초의 움직임일 뿐이다.

### 3차 3-5 내 책상 소품 (`사무실/35-내-책상`)
- **내 책상 = 내 자리(의자)가 바라보는 쪽에 닿은 책상**(반 칸 떨어진 것까지, 같은 방). 책상 id 를 적어 두지 않는다 — `officeMyDeskOf(props, mySeat, grid?)`(`domain/officeDeskTop.ts`). 스툴은 북 · 동 · 남 · 서 순으로 닿은 책상. 그래서 내 자리를 옮기면 소품이 새 책상으로 따라가고, 내 책상을 복제한 것(3-7)에는 아무것도 없고, 책상이나 의자를 지우면 소품은 파일에 남은 채 그려지지 않는다(되돌리면 다시 보인다).
- **저장 칸 둘(둘 다 없어도 되는 새 칸, 버전 1 그대로)**: 배치 파일 `myDesk: { items: [{ kind, x, z }], look?: { screens } }`(`mySeat` 옆. x · z 는 책상 가운데에서 잰 **1/16칸 눈금의 정수**, +z 가 앞, |값| ≤ 64, 소품 ≤ 10, 비면 적지 않는다) · 그림 파일 `deskArts: [{ id: 'drawn-N', data }]`(16×16 RGBA base64, ≤ 12, `arts` 에는 절대 넣지 않는다). 파서 `parseOfficeMyDesk` · `parseOfficeDeskArts` 는 틀린 것만 버린다. v1.154.0 · v1.155.0 은 두 칸을 버리고 읽고, 그 버전에서 저장하면 사라진다(`tests/officeReleasedRead.test.ts`).
- 소품 11가지(`OFFICE_DESK_ITEMS` — 머그컵 · 텀블러 · 작은 화분 · 책 더미 · 스탠드 · 액자 · 노트북 · 피규어 · 탁상 달력 · 휴지 · 간식)는 점 단위 상자로 짓는다(`render/officeDeskItemMesh.ts` `OFFICE_DESK_ITEM_BUILDERS`, 표와 짝). 직접 그린 것은 반 칸짜리 세운 그림(`OfficeFurnitureKit.setDeskArt/deskArt`). 장면은 책상의 그룹 안에 짓는다(`OfficeScene.setDeskTop` · `setProps(props, deskTop?)`) — 책상 네 방향 · 시점 네 방향 · 끌어 옮기기에 그대로 붙어 있다.
- **모니터가 있으면 그 뒤(z < −0.19)에는 놓지 못한다**. 적어 둔 자리는 바꾸지 않고 그릴 때만 앞으로 당긴다(`officeDeskItemSteps`). 소품끼리는 겹쳐도 된다(깊이로 가린다). 걷기 · 방구 · 앉기에는 영향이 없다(그림뿐).
- **내 모니터 수**는 `myDesk.look.screens` 가 배치의 책상 옵션을 덮는다(`officeMyDeskLook`, 무대의 `applyProps` 가 `scene.setProps(` 를 부르는 한 곳). 배치와 같은 값을 고르면 내 것을 지운다.
- **여는 길은 꾸미기 권한과 따로다**: 오른쪽 위 '내 책상' 단추 · 내 책상을 누르기(`OfficeStage.myDesk()` — 내 자리에 앉히고 연다) · 앉아 있을 때의 안내 줄. `OfficeDeskStore` 에는 권한 값이 없다. 패널(`ui/OfficeMyDeskPanel.tsx`)이 열린 동안 무대는 키도 누름도 받지 않는다(`open === 'mydesk'`), Esc · 닫기로 닫는다. 내 자리나 책상이 없으면 패널이 까닭만 알린다. 끌기는 손을 떼거나(놓쳤을 때도) 닫기 · Esc 를 누를 때 저장한다 — **패널이 사라질 때(언마운트)에는 저장하지 않는다**(계정이 바뀌는 순간일 수 있다, 테스트로 고정).
- 배치와 내 책상은 한 파일이라 **어느 쪽이 바뀌어도 둘을 함께 쓴다**: `saveOfficeDeco(bridge, deco, mine)` · `officeDecoToSaved(deco, mine?)`. 배치만 저장하는 새 길을 만들면 `myDesk` 가 지워진다.
- 패널의 책상 그림은 가구 견본과 같은 길로 찍는다(`officeSketchShot` · `officeSketchSpot` · `officeSketchSpotBack`, `render/officeFurnitureSketch.ts`). 테스트 `tests/officeDeskTop.test.ts`(18) · `tests/officeDeskScene.test.ts`(3), 고정 자료 `tests/fixtures/office/layout-desks-2026-12-11.json`(한솔의 12-11 배치). 캡처 `docs/superpowers/mockups/office-r3/3-5-*.jpg`.
- **서버로 올릴 때의 모양(뒤 단계)**: 계정마다 한 줄 — 소품 `{ kind, x, z }` ≤ 10(kind 는 표의 이름이거나 `drawn-N`), 모니터 수 0~3, 직접 그린 그림은 16×16 RGBA(1,024바이트) ≤ 12장. 남의 책상은 그 사람의 `mySeat` 로 찾는다(지금은 내 것만 그린다).

### 3차 3-2 테라스 (`사무실/32-테라스`)
- **저장 칸(없어도 되는 새 칸, 파일 버전 1 그대로)**: 방의 `kind?: 'terrace'`(실내면 칸 자체가 없다) · 바닥 무늬 `pattern.kind` 에 `'deck'`(데크 널) · `'paver'`(바깥 타일). 옛 버전(v1.154.0 · v1.155.0)은 `kind` 와 모르는 무늬만 버린다 — 테라스가 보통 방(실내에서 그대로 보임 · 보통 벽 · 나무 널)이 되고 나머지는 그대로(`tests/officeReleasedRead.test.ts` · `tests/officeSpaces.test.ts`). **벽에 붙는 것의 종류는 더하지 않았다.**
- **공간(`domain/officeSpaces.ts`, 새 파일)**: 공간 0 = 실내 전부, 벽을 맞댄 테라스 방들이 한 공간(1…). `officeSpaces(grid)` · `officeSpaceOfRoom` · `officeSpaceAt` · `officeSpaceOutdoor` · `officeSpaceBounds(grid, spaces, space, portals, doors)`(카메라가 머무는 네모 — 문 바깥 한 칸까지).
- **무엇을 그릴지는 한 곳**: `officeSpaceShown(view, space)`(`view` = 내가 있는 공간, 꾸미는 중 · 공간이 하나면 `null` = 다 그린다). 사람은 `officePersonShown(grid, spaces, view, at)`, 무대에서는 `scene.spaceShows(x, z)`. **다른 사람을 무대에 넣는 조각은 그 사람을 그리기 전에 이것을 묻는다**(자리 이름표 · 바닥 누르기 · 방구 그림도 같은 것을 쓴다). **누르는 것도 그린 것만이다**: 마우스로 가리키는 벽붙이와 그 선을 막는 벽은 보이는 공간의 것만(무대 `aimItems` · `seenRoom` — 코덱스 P2), 눌러서 걸어갈 칸도 보이는 공간에서만 고른다(`officeNearestFreeShown` — 하늘을 눌러 실내로 걸어 들어가지 않게), 내 책상(3-5) 누르기는 공간 확인 뒤다.
- **장면은 다시 짓지 않는다**: `OfficeScene.setRoom(world, placed, ways)` 가 바닥 · 벽 · 벽붙이를 공간별 묶음(`spaceParts`)에 나눠 담고, `scene.setSpace(view)` 가 `visible` 만 바꾼다(가구는 `propSpots`, 방구는 `OfficeGasLayer.setMask`). 두 공간 사이의 벽은 양쪽 묶음에 다 든다. 그 벽의 문 구멍과 유리 뒤에는 어두운 얇은 판(가림막 `veil`, 꾸미는 동안에는 감춘다)이 서서 건너편이 비치지 않는다 — 그런 유리 벽은 보통 벽처럼 나를 가리면 내려간다. 점검 손잡이 `stats().space`(`builds` 가 드나드는 동안 그대로인지) · `passWay()`.
- **잇기**: 맞닿은 방은 보통 `door`(걸어서 넘는다 — `officeSpaceDoors` · `officeSpaceDoorNear`. 문 곁의 안내 글은 4차 4-2 부터 'F 테라스로' · 'F 실내로'이고 F 로도 걸어서 지난다 — `officeSpaceDoorBeside`. 3차에는 '테라스로 가는 문'이라고 알리기만 했다). **떨어진 방**은 바깥벽의 `terrace` 문 하나가 곧장 `OFFICE_PORTAL_REACH`(3)칸 안의 다른 공간 바닥을 마주 보면 길이 된다(`officePortals`) — 건너편 벽의 짝 문(id 꼬리 `OFFICE_PORTAL_TWIN` = `~out`)은 **그리기만 하고 저장하지 않는다**. F('F 테라스로' · 'F 실내로') 또는 문에 대고 0.22초 걸으면 건너편 문 앞 칸으로 옮긴다(무대 `passWay`, `officePortalInReach`). 길이 된 문은 환기구가 아니다(F 여닫기 · 누르기 · 방구의 문에서 빠진다 — `ventItems`).
- **테라스의 벽**: 칠하지 않은 바깥 둘레는 난간으로 **보인다**(`officeWallLooksShown` — 저장하지 않는다. 칠한 재질 · 붙은 것이 있는 변 · 실내를 마주 보는 변은 그대로 벽). 그래서 테라스 둘레를 '보통 벽'으로 고정할 수는 없다(유리 · 젖빛은 된다). 불변식 (g)도 이 규칙으로 바꿨다(`tests/helpers/officeInvariants.ts`).
- **공기**: 공간이 다른 문으로는 방구가 넘지 않는다. 바깥 묶음(`sky`)은 `OFFICE_SKY_FLOW`(초당 0.9)로 빠지고 `OfficeAir.outdoor` 가 참 — HUD 는 '바깥'. 잰 값(세 번 뀐 뒤 5초): 실내 97% 남음 · 테라스 0.35%, 8초 뒤 0.
- **무대(`OfficeStage.ts`)**: `syncSpaces(items)`(배치가 바뀔 때) · `syncSpace(fade)`(공간이 바뀔 때 — 캔버스에 `office-space-in` 0.2초, 동작 줄이기면 없음) · `wayAimed(point)` · 하늘은 바탕색만 바꾼다(`OFFICE_SKY`). 꾸미기를 테라스에서 켜면 가구가 '야외' 묶음부터 열린다(`store.setHere` · `suggestGroup`).
- **꾸미기**: '방' 묶음에 '종류'(실내 · 테라스, `store.setRoomKind` — 되돌리기 한 칸). 테라스로 바꾸면 무늬가 없는 방에만 데크를 깔고 색은 건드리지 않는다(`officeDecoRoomKind`). 방 목록에 ' · 테라스'.
- **알고도 둔 것**: 꾸미는 동안 장면 안에는 테라스 표시가 없다(패널의 방 목록 · 종류 단추에만). 하늘은 한 가지 색이다(구름 · 시간 없음). 도트 배율은 전체 배치 기준 그대로다(공간마다 다시 재지 않는다). 캡처: `mockups/office-r3/3-2-indoor-door.jpg` · `3-2-terrace.jpg`. 스크래치 시나리오 `office-r3/3-2/`(t1-flow 47 · t3-touching 11 · t4-together 12 — 이름표 · 여럿 고르기 · 돌려 보기 · 유리와 함께).

### 3차 3-5 독립 검증 (`사무실/35-내-책상-검증`)
- **깨진 것 셋을 고쳤다**(저장 형식은 건드리지 않았다. 테스트 `tests/officeDeskVerify.test.ts` 5).
  - **방만 합치거나 나눠도 내 책상이 달라진다**: 가구 목록은 그대로인데 벽 너머의 책상이 내 책상이 되거나 아니게 된다. 무대는 가구 · 내 자리 · 내 것 셋만 견줘 그대로 두었고(패널은 책상을 보여 주는데 무대에는 소품이 없고 눌러도 안 열림), 이제 **칸 지도까지 넷**을 견준다 — `officeMyDeskFromSame`(`domain/officeDeskTop.ts`), 무대의 `deskShown` 에 `grid`. 칸 지도만 바뀌고 내 책상이 그 책상 그대로면 다시 짓지 않는다(바닥 색을 끄는 동안 매번 새 지도가 온다).
  - **내 책상 패널의 포커스**: 그리기에서 돌아오거나 그린 소품을 지우거나 '그림이 없어진 소품 치우기'를 누르면 포커스가 문서 바닥으로 떨어졌다. 보드 패널과 같은 방식으로, 그릴 때마다 바닥에 떨어져 있으면 패널로 되가져온다.
  - **꾸미기에서 내 책상의 모니터 수**: '내 책상'에서 고른 값(`myDesk.look`)이 배치의 값을 덮으므로, 꾸미기에서 그 책상의 모니터를 골라도 책상이 그대로였다. 이제 꾸미기에서 내 책상의 옵션을 고르면 덮어 둔 값을 지운다(`OfficeDeskStore.dropLook` · `officeMyDeskWithoutLook`, 패널의 `pickOption`). 꾸미기의 옵션 줄도 내 책상이면 덮어 둔 값까지 쳐서 보여 준다(줄과 책상이 같은 말을 한다). **어디서 고르든 마지막에 고른 것이 보인다.** 꾸미기의 되돌리기는 배치의 값만 되돌린다(지운 내 값은 돌아오지 않는다).
- **깨뜨려 봤지만 멀쩡한 것**(Electron 33 숨은 창, 한솔의 12-11 배치 사본): 자리 없음 · 책상 없는 의자 · 책상 둘에 낀 의자(바라보는 쪽) · 스툴 · 의자나 책상을 지움 → 되돌림 · 책상만 끌어 멀리 · 책상과 의자를 함께 골라 다른 방으로 · 돌려 놓인 책상 넷 · 소품 10개와 그린 소품 12장의 한도 · 책상 끝과 모니터 뒤로 끌기 · 그린 소품 고치기와 두 번 눌러 지우기 · 배치에만 남은 그린 소품(치우기 단추) · 그림 파일 읽기가 실패한 날(그린 소품은 안 보이되 파일에 남고, 그림 파일은 그대로, 새로 그리기는 까닭만 알림) · Esc(끄는 중에도) · 무대 누르기 · 열린 채 다른 화면 · 키보드만으로 · 밝은 화면 · 시점 프리셋 셋 · 시점 네 방향 · 앉은 캐릭터와 소품.
- **알고도 둔 것**: 깨진 그림 파일은 예전부터 옆으로 치우고 빈 그림으로 연다 — 그때 그린 소품은 '그림이 없어진 소품'으로 남고, 새로 그리면 같은 번호의 옛 소품은 치워진다. 그림을 읽지 못한 날에는 안 보이는 그린 소품도 10개 한도에 든다(치울 수 없다 — 파일을 지키려고). 꾸미기 권한이 없는 계정이 내 책상을 바꾸면 그때의 기본 배치가 그 계정의 파일에 함께 적힌다(서버로 올리는 단계에서 볼 것). 자리가 없어도 패널 아래 안내 줄은 보인다.

### 3차 3-2 독립 검증 (`사무실/32-테라스-검증`)
- **고친 것 넷**(재현 테스트는 `tests/officeSpaces.test.ts` 의 'the mouse alone can cross…' · 'the cloud of a space that is not shown…'):
  - **마우스만으로는 공간을 넘지 못했다**: 떨어진 문은 눌러도 문 앞까지만 걸었고(지나려면 F 나 문에 대고 걷기), 맞닿은 문은 문 너머를 눌러도 문 앞에서 멈췄다. 이제 문 앞(F 가 닿는 데)에서 그 문을 누르면 지나가고(`passWay(only)` — 누른 그 문만), 맞닿은 문 곁('F 테라스로' 안내가 뜨는 자리 — 3차의 글은 '테라스로 가는 문')에서 문 너머를 누르면 건너편 문 앞까지 걷는다(`officeSpaceDoorNear` 가 `beyond` 를 함께 돌려준다). 멀리서 누르면 예전처럼 문 앞까지다.
  - **보드 곁 벽의 문 앞에서 F 가 보드를 열었다**: 길이 된 문은 보드보다 늘 뒤였다(그 문이 여닫는 문일 때는 가까운 쪽이 이겼다). 이제 보드와 문이 함께 닿으면 가운데가 옆으로 더 가까운 쪽이다(무대 `doorFirst` — `officeNearerOnWall` 그대로). 창문과 문은 예전대로 문이 먼저다.
  - **가려진 공간의 방구가 빈 땅에 가는 줄로 비쳤다**: 가스 그림은 가스 칸 반 개(1/8칸)만큼 번지는데 방이 아닌 칸은 '그리는 칸'이었다 — 테라스에서 보면 사무실의 먼 벽 너머 하늘에 연두색 실선(1280×720 에서 2점 높이 · 100~140점 길이). 이제 `officeGasCellShown` 이 보는 공간의 방 안 칸만 그린다(공간이 하나 · 꾸미는 중이면 예전 그대로). 가스 격자가 그 방의 둘레보다 넓을 때만 나온다(들쭉날쭉한 사무실).
  - **넘어가는 순간 무대가 한 장 통째로 비었다**: `office-space-in` 이 불투명도 0 에서 시작해, 문턱에서 앞뒤로 오가거나 F 를 거듭 누르면 화면이 꺼졌다 켜졌다. 0.4 에서 시작한다(0.2초 · 동작 줄이기면 없음은 그대로).
- **깨뜨려 봤으나 버틴 것**(앱의 엔진 · 진짜 마우스와 키, 스크래치 `office-r3/3-2v/` v1~v5): 문턱에서 앞뒤로 14번 · F 9번 연타(모든 장에서 보는 공간 = 내가 선 공간, 다시 짓기 0), 테라스 둘 · 테라스로만 가는 실내 방 · 그 위에 선 채 테라스를 실내로 되돌리기 · 합치기(남는 방의 종류를 따른다) · 지우기 · 되돌리기, 테라스에서 실내의 보드 · 창문 누르기(안 눌린다) · 숫자 키 · 4번(내 자리로 간다), 앉은 채 문 너머 누르기, 돌려 본 세 방향, 꾸미는 동안(다 보임 · 문은 지나지 않음 · 실내 가구를 테라스로 끌기 · 두 공간의 가구를 묶어 옮기기), 문 사이로 방구가 넘지 않음 · 길이 된 문과 보통 문은 환기구가 아님, 34×2 테라스의 시점 셋 × 방향 넷, 그리는 양(실내 1,508번 → 테라스 102번), 앱이 저장한 파일을 옛 두 버전의 읽기로(읽힌다 — 종류와 데크 · 타일만 잃는다).
- **3-6 이 부탁한 것 — 세로 벽에 발이 가려지는 자리 수를 테라스로 다시 쟀다**(`tests/officeViewVerify.test.ts` 의 'the same count with the strip… a terrace'): 같은 자(기본 시점, 1/10칸)로, 아래 띠를 테라스로 두면 방향별 236 · 552 · 128 · 638 이 **174 · 142 · 115 · 266** 이 된다(실내 174 · 103 · 82 · 224, 테라스 0 · 39 · 33 · 42). 카메라가 내가 선 공간에만 머물고, 그 공간의 벽만 서고, 테라스 둘레가 난간이라서다. 더 나빠지지 않게 고정했다 — 세로 벽이 내려가지 않는 것은 그대로다.
- **알고도 둔 것**: 떨어진 방으로 건너간 자리는 문 곁이라 화면 세로로 뻗은 그 벽에 몸이 가릴 수 있다(3-6 의 '세로 벽'과 같은 일). 돌린 화면에서 카메라 쪽 벽의 길 문은 허리 높이의 유리 띠라 그 띠를 눌러야 한다. 캡처 `mockups/office-r3/3-2-verify-door-by-board.jpg` · `3-2-verify-terrace-clean-sky.jpg`.

### 3차 3-8b 다듬기 — 무대 그리기 (`사무실/38b-무대-다듬기`)
- **저장 형식은 건드리지 않았다**(배치 · 그림 파일 version 1 그대로, 새 칸 없음). `OfficeWallPost.rail` · `OfficeSeatLabel.tag` 는 그릴 때만 쓰는 계산값이다(파일에 없다). 테스트 `tests/officeStagePolish.test.ts` 7 + `officeSprite` · `officePixelEditor` · `officeSeatRoom` 에 넷.
- **빈 방향의 캐릭터**(`domain/officeSprite.ts`): `officePoseEmpty` · `officeEmptyPoses` · `officeDefaultArt` · `officeArtShown(art)` — 한 방향이 통째로 비어 있으면(알파 128 미만뿐) **그릴 때만** 기본 캐릭터의 같은 방향으로 바꾼다. 다 그려져 있으면 받은 것을 그대로 돌려준다(같은 객체 — 한 점도 다르지 않다). 쓰는 곳: `OfficeScene.addPerson · setPersonArt`, 그리기 패널의 걷는 미리 보기. 저장된 그림은 고치지 않는다. 패널의 방향 단추에 점선 네모(`.office-px-empty`, aria-label '앞, 빈 그림')와 한 줄(`.office-px-blank`).
- **왜 비었나**: 다른 방향을 그리거나 방향을 바꾸거나 저장하는 길에서는 비지 않는다(테스트로 고정). 비는 길은 '비우기' · 전체 선택 뒤 Delete · 잘라내기 · 빈 그림 붙여넣기뿐 — 한솔의 사본은 앞만 0, 뒤는 기본 그대로, 옆 둘은 고친 그림이라 직접 비웠을 가능성이 크다. 다만 '비우기'가 네모를 골라 둔 채로도 그 방향을 통째로 지웠다 → 이제 고른 부분만(`OfficePixelEditor.clear`). 밝은 화면에서는 빈 방향도 뼈대 밑그림 때문에 옅게 그려진 것처럼 보인다.
- **벽 너머로 비춰 보이기**(`domain/officeSeeThrough.ts` 새 파일 — `officeBodyCover(feet, sight, boxes)` · `officeSeeThroughShown(on, cover)`): 내 몸의 18점(가로 3 × 세로 6)에서 카메라로 가는 선이 서 있는 벽 상자에 먼저 닿는 비율. 반을 넘으면 켜고 0.4 아래에서 끈다. 장면은 `setRoom` 의 `markSolid` 로 벽 상자를 모으고(`wallBox` · 벽 높이 기둥 — 난간 · 유리 · 가구는 넣지 않는다) `OfficeScene.stepSeeThrough(person, camera)` 가 그리는 장마다 센다(내려가는 중이거나 내려간 벽 · 안 보이는 공간의 벽은 뺀다 — 가로 벽이 내려가는 몇 장 동안 깜빡 비치지 않게). 기본 방향에서는 한 번도 켜지지 않는다(한솔의 배치 138자리 × 배치 둘).
  - 그리는 법: 벽 상자는 `renderOrder -2`(먼저), 비추는 판(`person.through`, `officeSpriteThroughMaterial`)은 `-1` — 깊이 비교를 거꾸로(`GreaterDepth`) 해서 **이미 그린 벽에 가린 점에만** 캐릭터 색을 42% 섞는다(깊이는 쓰지 않는다). 벽 앞의 가구는 뒤에 그려져 비친 몸을 덮는다. 꺼져 있으면 `visible=false`(부름 +0, 켜지면 +1). `addPerson(art, true)` 로 만든 사람만 가진다(지금은 나). 점검: `__bflowOffice.setSeeThrough(false)` · `stats().seeThrough`.
- **난간 꼭짓점**(`domain/officeWalls.ts`): 기둥에 모이는 벽이 모두 난간이면 `post.rail = true` → 난간 높이 · 난간 틀 색. 벽이나 유리가 하나라도 섞이면 벽 높이 그대로. 테라스 둘레의 기본 난간은 모서리를 벽 조각이 채워서 기둥이 서지 않는다(바뀐 것 없음).
- **테라스 표시**(`domain/officeNames.ts` `officeTerraceTags(rooms)`): 꾸미는 동안 테라스마다 가장 큰 바닥 네모의 한가운데에 '테라스' 딱지 하나(자리 이름표 층, 꼬리 없음 `tag: true`). 걷는 화면에는 없다.
- **돌려 본 화면**: `OfficeStage.project(x, y, z, up, right)` — `seatRect` 가 폭을 화면에서 잰다(옆에서 보면 6px 띠였다). `boardRect` 는 판의 앞면이 카메라를 보지 않으면 null(창이 제자리에서 열린다. 기본 방향에서도 판이 카메라보다 남쪽이면 같다). `officeStandSpot`(`domain/officeGrid.ts`)은 그 방의 **걸어서 이어진 가장 큰 덩어리**에서만 고르고 같은 거리면 자리에 가까운 칸 — 한솔의 배치에서 자리 × 네 방향 124가지 가운데 29가지가 가구에 갇힌 칸이었다. 기본 방향에서 걸어 나올 수 있던 자리는 그대로다.
- **2차에서 미룬 셋**: (가) 원근 없음의 옆벽 창 — 재현됨 → 원근(화각)이 6 이하일 때만 벽 윗면에 유리 띠(`OFFICE_FLAT_FOV_DEG` · `OfficeScene.setFlatView`, 기본 시점에서는 그리지 않는다). (나) 맨 아랫줄에서 화면 아래에 걸림 — **재현되지 않음**(세 시점 모두 발이 화면 아래 끝에서 63~93px 위. `officeViewSpan` 의 남쪽 깊이가 이미 원근을 넣어 계산한다). (다) 작은 타일의 일렁임 — 한솔의 배치에서는 깊은 원근에서 사무실 가로가 화면에 다 들어와 옆으로 걸어도 카메라가 서 있다(두 장의 차이 0). 먼 끝의 줄 굵기가 고르지 않은 것은 그대로다 — 먼 바닥을 흐리게 그리는 일이라 기본 시점의 바닥이 달라져 손대지 않았다. 앞뒤로 걸을 때는 재지 않았다.
- **알고도 둔 것**: 비춰 보이는 것은 벽뿐이다(가구 · 내려가는 가로 벽 · 난간 · 유리는 아님). 다른 사람의 캐릭터는 비추지 않는다(사람이 늘면 `addPerson(art, true)`). 잰 값(한솔의 배치 · 방 7 을 테라스로, 걷는 152장 안팎, 캐릭터 둘): 그리는 부름 1,400 · 1,388 → 1,388 · 1,394, 한 장 1.80 · 1.75ms → 1.78 · 1.53ms(벽 뒤에서 비칠 때만 부름 +1). 캡처 `mockups/office-r3/3-8b-wall-see-through.jpg` · `3-8b-empty-front.jpg`. 덤(걷는 중 가까운 배율 한 단계 · 꾸미기 밖에서 블라인드)은 하지 않았다.

### 3차 3-8a 다듬기 — 패널 · 키보드 · 꾸미기 조작 (`사무실/38a-조작-다듬기`)
- **저장 형식은 건드리지 않았다**(새 칸 없음). 테스트는 `tests/officePolish.test.ts`(6, 패널의 결 · Esc · 안내 줄)와 기존 파일에 더한 것(`officeInput` · `officeMultiSelect` · `officeRooms` · `officeNames`).
- **패널의 결(`ui/OfficeDecoKit.tsx` 머리말에 약속을 적어 둠)**: 옆 패널의 맨 위 줄은 `DecoHead`(이름 + 닫기), 그 아래는 `DecoGroup` 뿐. 놓인 것을 없애는 말은 `지우기`(벽붙이만 `떼기`, 바닥은 `걷어 내기`). 쓸 수 없는 단추는 `disabled` 가 아니라 `aria-disabled` + 눌러도 아무 일 없음(꺼진 단추는 포커스를 문서로 떨어뜨린다).
- **키의 주인은 한 규칙**: `officeKeyOwner(open, focused)`(`domain/officeInput.ts`) — 열린 것 → 키를 스스로 쓰는 칸(`KEY_OWNERS`) → 무대. **보통 단추에 포커스가 있어도 방향키 · 글자키는 무대로 간다**(무대는 Enter · Space · Tab 을 쓰지 않는다). 무대는 `isOfficeTypingTarget` 을 직접 부르지 않는다.
- **누르고 있는 키**: 꾸미기 키 일곱(되돌리기 · 다시 하기 · 돌리기 · 지우기 · 그만두기 · 모두 고르기 · 복제)은 `officeEditPress(event)` 의 `act` 가 참일 때만 한다(되풀이는 삼키기만). 새 꾸미기 키는 `officeEditKey` 에 더하면 저절로 따른다.
- **Esc 와 포커스**: `useOfficePanelEsc(onClose, off)` — 시점(위에 보드 · 내 자리 화면이 열려 있으면 `covered` 로 꺼 둔다) · 내 책상(그리는 동안은 꺼 둔다)이 쓴다. 내 캐릭터 · 꾸미기는 Esc 로 닫히지 않는다(그림판 · 쥔 것 놓기의 키다). 닫으면 `OfficeView` 의 `focusOpener(view | char | mydesk)` 가 연 단추로 포커스를 돌려준다.
- **아래 줄**: 안내와 바로 여는 단추가 한 줄(`.office-foot`)이다 — 새 단추를 아래 오른쪽에 더하면 `.office-quick` 안에. 걷는 안내는 48자 안(테스트). 내 책상이 없으면 `OFFICE_MYDESK_NONE_HINT`.
- **깔린 것(러그 · 바닥 그림, `solid === null`) 위의 마우스**: 고르지 않은 것 위에서 누르면 고르기 네모가 시작된다(`Band.press` · `Band.under`) — 끌지 않고 떼면 그것을 고르고, 고른 것은 가구처럼 끌린다. 그 위에서 시작한 네모는 발밑의 깔린 것을 통째로 둘렀을 때만 고른다. 빈 바닥에서 시작한 네모는 3-7 그대로.
- **복제 자리**: `officeGroupCopySpot(field, members, standers, seen?)` — 무대가 `deco.setSeen`(`floorBoxSeen`: 네 귀퉁이가 캔버스 안 + 보이는 공간)으로 알려 준 "화면에 보이는 자리"를 먼저 고른다. 없으면 가장 가까운 자리 + `hidden` → 안내 줄 `OFFICE_COPY_HIDDEN_HINT`. 카메라는 건드리지 않는다.
- **벽 조준(`officeWallSnap`)**: 가리킨 자리가 구간 안에 드는 벽이 먼저다(끝에서 반 칸 벗어난 옆 벽보다). **문은 방 사이 벽의 두 쪽 구간(N↔S, W↔E)을 다 보고 적을 때만 N · W 로 고친다**(`doorSide`) — 어느 방향으로 돌려 봐도 보이는 벽면을 가리키면 놓이고, `officePickWallItem` 도 문은 두 쪽에서 잡는다. 저장하는 모양은 그대로다.
- **자리 이름표**: 내가 앉은 자리의 이름표는 `officeSeatLabelsSat` 이 `lift`(0.3칸)를 달아 머리 위로 올린다(무대의 `sit` · `standUp` 이 `syncSeatLabels` 를 부른다). 멀리 물러나 키워 그릴 때는 단이 6(`OFFICE_SEAT_LABEL_LEVELS_FAR`), 빈 단이 없으면 가장 덜 덮이는 단.
- **테라스에서 내 책상**: 내 자리가 보이지 않는 공간이면 앉힌 뒤 `OFFICE_MYDESK_AWAY_NOTICE` 한 줄(`onNotice`). 걸어가게 하지는 않았다.
- **밝은 화면의 포커스 테두리**는 진한 강조색이다(`office.css` 의 `[data-color-mode="light"] :is(…):focus-visible`) — 새 단추 종류를 만들면 그 목록에도 넣는다.
- **알고도 둔 것**: Tab 순서는 무대 위의 단추(위 → 아래) 다음에 옆 패널이다(시점은 연 뒤 Tab 여덟 번). 키보드만으로는 여럿 고르기가 Ctrl+A 뿐이고 가구 놓기는 마우스가 필요하다. 내 캐릭터의 색 견본 24개는 하나씩 Tab 이 선다. 멀리서 본 이름표는 단을 쌓아 겹치지 않게 했지만 꼬리가 자리에서 멀어진다.

### 3차 3-8c 다듬기: 합쳐진 상태의 버그 사냥 (`사무실/38c-버그-사냥`)
- **고친 것 하나 — 자리 이름을 고쳐 적으면 이름표가 앞 이름으로 남았다**(`render/officeSeatLabels.ts` 의 `paint`): three 는 그림을 처음 올릴 때의 크기로 자리를 잡아 두고 그 뒤에는 그 안에 덮어 쓰기만 한다. 이름의 길이가 달라져 캔버스 폭이 바뀌면 덮어 쓰기가 실패하거나(짧은 → 긴 이름: 앞 이름이 늘어난 채 남고 WebGL 경고 `GL_INVALID_VALUE`) 한구석에만 들어갔다(긴 → 짧은: 뭉개진 작은 표). 의자를 내 자리로 삼은 뒤 이름을 적어도 같았다. 폭이 바뀌면 `texture.dispose()` 로 버리고 새 크기로 다시 올린다. **크기가 달라질 수 있는 `CanvasTexture` 를 새로 만들면 같은 일을 해야 한다**(보드 · 방구 · 도트 그림은 크기가 안 바뀌거나 그때마다 새로 만든다 — 훑어봄). 재현 `tests/officeSeatLabelLayer.test.ts`(가짜 캔버스로 층을 그대로 돌린다: 버리는 횟수 · 끄는 동안 표의 자리 · 멀리서 커지는 정도).
- **3차 조작을 섞은 무작위 시험** `tests/officeMixedFuzz.test.ts`(약 6초): 벽 재질 · 비침 · 블라인드 · 문짝 · 창 모양/폭 · 방 종류(테라스) · 방/자리 이름 · 모니터 수 · 내 자리 · 내 책상 소품 · 여럿 고르기(옮기기 · 돌리기 · 복사 · 지우기 · 색) · 합치기 · 걷어 내기를 `OfficeDecoStore` + `OfficeDeskStore` 로 패널과 무대가 부르는 그대로 섞는다. 씨앗 8 × 110걸음(시작 배치 넷: 처음 방 · 한솔의 12-11 배치 + 테라스 · 옛 버전의 겹침 · 12월의 나뉜 바닥) + 겹친 배치 3 × 70. 걸음마다 저장 한 번 = 되돌리기 한 칸(되돌리면 조작 전 글자, 다시 하면 조작 뒤 글자) · `checkOffice` · 파일로 적어 다시 읽으면 같음 · `assertReleasedReadLayout` · 겹침이 늘지 않음 · 고른 것이 있는 가구뿐임, 끝에서 처음까지 한 칸씩 되돌리고 끝까지 다시 한다. 실패하면 걸음 목록과 다시 돌리는 한 줄(`OFFICE_MIXED_SEED=… OFFICE_MIXED_STEPS=…`)을 낸다. **꾸미기에 새 조작을 더하면 여기에 한 갈래를 더하고 끝의 `tally` 단언에 이름을 넣는다.** 되돌리기에 일부러 결함(블라인드만 안 돌아오게)을 넣어 이 시험과 아래 벽 단언이 잡는 것을 한 번 확인했다.
- **되돌리기는 배치 전체의 글자로 견준다**: `officeWallSkins`(문짝 · 창 모양 · 폭 넓히기/좁히기 · 창 블라인드 · 재질 · 비침 · 재질 블라인드 13걸음 — 폭과 블라인드에는 되돌리기 단언이 아예 없었다) · `officeFurnitureLook`(가구 옵션) · `officeWallKindsVerify`(키 큰 창)가 '그 칸'만 보던 것을 전체 글자로, 다시 하기까지. 소스의 글자를 맞춰 보던 단언 넷은 동작으로 바꿨다(이름표를 끄는 동안의 자리 · 멀리서 커지는 글자 · 가장 가까운 빈 자리 · 앉는 방향). 무대가 그 함수를 부르는지만 보는 줄들은 남겼다(무대는 브라우저 없이 돌릴 수 없다).
- **옛 버전이 겹쳐 놓은 배치** `tests/officeOldOverlap.test.ts`: 읽은 그대로 두고(풀어 주지 않는다) 걷기(겹친 더미는 막힌 칸, 낀 사람은 밀려 나온다) · 앉기(묻힌 자리도 자리, 서는 곳은 빈 바닥) · 고르기(위의 것부터) · 끌어 내기 · 더미째 옮기기/돌리기/복사 · 내 자리 유지 · 끝까지 되돌리기. 깨진 것 없음.
- **섞어 써 봤으나 버틴 것**(Electron 33 숨은 창 · 진짜 마우스와 키, 스크래치 `office-r3/3-8c/` a1 34 · b2 23 · c1 11 · d1 13 · e1 14 · f1 10, 3-2 검증 #397 을 합친 뒤 다시): 테라스에 유리 문짝 문 · 통창 + 블라인드 · 유리/불투명 벽 · 모니터 둘 세트 · 내 자리와 이름표, 방 전체 고르기(내가 선 방만) · 두 공간에 걸친 띠 고르기와 방향키, 네 방향에서 테라스만 보이고 내 책상을 찾음, 돌려 본 화면에서 방향키가 화면 쪽으로 감, 테라스 책상에 소품 → 실내에서는 안 보임(치워도 화면이 한 점도 안 달라짐), 내 책상과 의자를 함께 옮기기/돌리기/복사(복사본은 보통 책상) · 책상이나 의자를 지움 → 되돌림, 꾸미기와 '내 책상'에서 번갈아 고른 모니터 수(마지막 것이 보임), 내 책상 패널을 연 채 꾸미기 · 시점 · 내 캐릭터, 가구가 놓인 테라스를 걷어 냄 → 되돌림, 테라스와 실내를 합침(양쪽 방향) → 되돌림, 28가지 조작 뒤 Ctrl+Z 끝까지 · Ctrl+Y/Ctrl+Shift+Z 끝까지 세 판(파일까지 글자 그대로, 장면에 쌓이는 것 없음).
- **알고도 둔 것 · 3-8a/3-8b 가 볼 것**: 가구나 자리 세트를 놓을 수 없는 칸을 누르면 아무 말 없이 안 놓인다(안내 줄이 그대로다). 내 책상 패널이 열린 동안 Q/E 는 듣지 않는다. 내 것이 아닌 의자가 냉장고에 묻혀 있으면 앉기 안내가 안 뜬다(옛 겹침). 테라스에서 '내 책상'을 누르면 실내의 내 자리로 옮겨 간다(3-2 검증과 같음). 방이 테라스 하나뿐이어도 공간은 둘로 센다(빈 실내 + 바깥 — 화면은 다 보인다). 캡처 `mockups/office-r3/3-8c-1-name-tag-before-after.jpg` · `3-8c-2-terrace-my-desk.jpg`.

### 3차 3-8b 독립 검증 (`사무실/38b-무대-다듬기-검증`)
- **고친 것 1 — 빈 방향에 첫 점을 찍으면 그림판이 밀렸다**: 안내 한 줄('빈 방향(앞)은 …')이 포즈 단추와 그림판 사이에 있어, 첫 점으로 그 방향이 비지 않게 되는 순간 줄이 사라지고 그림판이 25px 올라갔다 — 누른 채 긋던 획이 세 점 아래로 꺾였다(20행을 그었는데 23행까지). 안내는 `OfficePixelPane` 의 `hint` 로 넘겨 그림판 아래의 알림 줄(`.office-px-say` — 자리가 늘 잡혀 있다)에 띄운다. **`above` 자리(그림판 위)에는 그림에 따라 나타났다 사라지는 것을 두지 않는다.** 편집기가 할 말(되돌렸어요 등)이 있으면 그것이 먼저다.
- **고친 것 2 — 뒤가 그대로 보이지 않는 유리벽 뒤에서는 몸이 통째로 묻혔다**: 비춰 보이기는 보통 벽만 셌다. 돌려 본 화면에서 카메라가 사무실 끝에 붙들린 자리의, 화면에서 세로로 선 유리벽(내려가지 않는다)이 짙은 젖빛 · 블라인드면 그 뒤의 몸이 한 점도 보이지 않았다. 이제 `officeWallLookClear` 가 아닌 유리(벽이 나를 가릴 때 내려가는 것과 같은 기준)는 `glassBox` 가 가리는 벽으로 적는다(`markSolid`).
- **그런 유리는 상자를 두 번 건다**: 틀(윗면 · 끝)은 `WALL_ORDER`(비친 몸이 그 위에 섞인다), 유리 면은 `GLASS_ORDER`. 제 몫이 아닌 면에는 `unseen`(보이지 않는 재질)을 걸어 그리는 면이 겹치지 않는다 — 그리는 횟수도 그림도 그대로다. 시험의 벽 상자 읽기(`tests/helpers/officeSpaceProbe.ts` 의 `sceneWalls`)는 두 번 건 상자를 하나로 센다.
- **유리 면 위의 비친 몸은 따로 그린다** `OfficePerson.throughGlass`(`officeSpriteOverGlassMaterial`): 유리 면은 깊이를 적지 않아 `GreaterDepth` 로는 그 위에 비치지 않는다. 유리를 다 그린 뒤(`THROUGH_GLASS_ORDER` 2.5 — 가스 3 앞), 몸보다 앞에 깊이를 적은 것이 없는 점에만 섞는다(제 몸의 깊이와 같은 점이라 한 끗 앞당긴다). 유리가 없는 점에서는 제 색을 덧칠할 뿐이다. **`through` 를 다루는 곳(그림 바꾸기 · 자리 · 켜고 끄기)은 `throughGlass` 도 같이 다룬다.**
- **맑은 유리 · 난간은 예전 그대로**(상자 하나, 세지 않음): 맑은 유리벽 바로 뒤에서는 틀이 몸의 절반쯤을 가릴 수 있다(나머지는 유리로 보인다) — 알고 둔 것.
- **깨 봤으나 버틴 것**(Electron 33 숨은 창, 스크래치 `office-r3/3-8bv/`): 한솔의 배치에서 가구를 뺀 모든 칸 636 × 네 방향(기본 시점) + 깊은 시점 두 방향 + 납작 두 방향 + 테라스 두 방향, 모두 6,360칸 — 화면의 점으로 잰 가려짐과 견줘 '묻혔는데 안 비침' 0 · '안 가렸는데 비침' 0 · '켜졌는데 안 그려짐' 0. 일어설 자리 31 자리 × 네 방향 124 — 갇히는 자리 0(옛 규칙 29). 빈 방향(넷 모두 · 그리기 · 기본 캐릭터로 · 되돌리기 · 방향 바꾸기 · 비우기 · 못 읽는 파일) 18 단언 — 파일은 그리기 전까지 글자 하나 바뀌지 않는다.
- **기본 방향의 그림**: 3-8b 전(01eedf7e)과 한 점도 다르지 않다 — 14 자리 + 꾸미기 둘(비춰 보이기 켠 채), 네 방향 37 장면(끈 채). 그리는 횟수 1492 로 같다. 다만 **기본 방향에서도 비춰 보이기는 켜진다**(가구를 뺀 636칸 중 2칸 — 예: 방 2 의 문 옆 벽 조각 뒤, 카메라가 끝에 붙들린 자리. 3-8b 기록의 '한 번도 켜지지 않는다'는 가구가 있는 138 자리의 값이다).
- 시험 `tests/officeStagePolishVerify.test.ts`(6). 캡처 `mockups/office-r3/3-8b-verify-empty-note.jpg` · `3-8b-verify-frosted-glass.jpg`.

### 3차 3-8a 독립 검증 (`사무실/38a-조작-다듬기-검증`)
- **고친 것 둘, 저장 형식은 그대로**(새 칸 없음). 테스트 `tests/officePolishVerify.test.ts`(2).
- **내 책상의 소품을 방향키로 누르고 있기**: 되풀이마다 배치 파일을 썼다(한 번 누르고 있기에 11번). `OfficeDeskStore.nudge(…, save)` — 되풀이(`event.repeat`)는 화면만 따라가고, 방향키를 뗄 때 패널(`onPanelKeyUp`)이 `desk.commit()` 한 번. 톡 누르기는 예전처럼 바로 저장하고, 떼기 전에 Esc · 닫기로 닫아도 `close` 가 저장한다. **포커스를 잃을 때 · 패널이 사라질 때 저장하는 코드는 넣지 않았다**(AGENTS.md '화면을 떠날 때 배치를 저장하는 코드를 넣지 않는다' — 창이 키를 놓쳐 '뗐다'가 오지 않으면 그 밀기는 다음 누름까지 파일에 없다). 패널의 `desk.commit()` 은 이제 셋이다(`officeDeskTop.test.ts` 가 센다).
- **Shift + 러그 위에서 끌기**: 네모가 시작되지 않고 러그만 더해졌다(러그 위의 가구를 네모로 더할 길이 없었다). 이제 Shift 없이와 같다 — 끌면 네모 안의 것을 고른 것에 더하고(발밑의 러그는 통째로 둘렀을 때만), 끌지 않고 떼면 러그를 더한다(누를 때가 아니라 뗄 때). 이미 고른 러그를 Shift 로 누르면 바로 빠진다(그대로).
- **깨 보았으나 그대로 둔 것**: (가) 네모는 반 칸 눈금에 맞춰지므로 러그의 네 변에서 반 칸 안쪽까지 두르면 러그가 통째로 둘린 것이 되어 함께 골라진다(보이는 네모가 러그를 다 덮는다). (나) 네모가 스친 옆 러그(누른 자리 밑이 아닌 것)는 3-7 대로 골라진다. (다) 가구를 끄는 중의 키: R · Ctrl+Z 는 무시, Delete 는 끌던 덩어리를 지우고, Ctrl+D 는 복제, Q · E 는 화면을 돌리고 끌기는 이어진다 — 걸린 끌기 · 겹친 id 는 없었다. (라) 벽 조준에서 남은 빗나감은 두 벽이 만나는 모서리 0.25칸 안과 뒤에서 본 벽면뿐이다. (마) 포커스가 선 단추에서 Enter 를 누르고 있으면 그 단추가 되풀이해 눌린다(브라우저의 기본 동작 — '되돌리기' 단추에서 여섯 번 눌려 세 단계가 다 되돌아갔다. 무대에서 누르고 있는 Ctrl+Z 는 한 번이다).
- **잰 값(오프스크린 Electron 33, 한솔의 배치 사본과 방 넷짜리 시험 배치)**: 벽 조준 2,160표본(네 방향 × 문 · 창문 · 화이트보드 × 벽 18구간 × 다섯 자리 × 벽면 · 발치) — 붙일 수 있는 벽의 구간 안을 가리킨 528개 가운데 그 벽이 잡힌 것이 315 → 385(3-8a 전 → 후), 벽 한가운데 176개는 152 → 160. 나빠 보인 넷(옆에서 본 화면의 발치)은 앞 벽에 가려진 자리였고, 그려진 표시는 마우스 밑에 있었다. 걷는 화면 36장(네 방향 × 여덟 자리 + 이름표 넷)은 3-8a 전과 아래 안내 줄 말고 픽셀이 같다. 네 패널을 여닫고 걸은 뒤 배치 · 그림 파일의 글자가 그대로다. 캡처 `mockups/office-r3/3-8a-verify-shift-band-on-rug.jpg`.

### 4차 다듬기 — 마우스 시점 · 서 있는 문 · 꾸미기 메뉴 크게 (v1.158.0, PR #406 · #407 · #405 와 릴리스 PR)
- **저장 형식은 그대로다**(배치 · 그림 파일에 새 칸 없음). 개인 설정에 **없어도 되는 칸** 둘: `officeView.near`(거리)와 `officePanelSize.deco { wide, width }`(꾸미기 메뉴의 크기). 처음 값이면 적지 않는다.
- **새 파일과 하는 일**
  - `domain/officeViewMouse.ts` — 오른쪽 끌기 · 휠 · 가운데 단추의 판단(수만). 듣는 자리는 `render/OfficeStage.ts` 의 '마우스 시점' 묶음 한곳.
  - `domain/officePanelSize.ts`(폭의 규칙) · `ui/OfficePanelSize.tsx`('크게 보기' 단추 · 왼쪽 손잡이 · `useOfficePanelFit`) · `officePanelPrefs.ts`(기억하기).
  - `officePrefsWrite.ts` — 사무실의 설정 쓰기를 한 줄로 세우는 `writeOfficePrefs(bridge, existed, change)` 와 `saveOfficeNotesSeen`. **사무실에서 설정을 적는 새 코드는 이것을 거친다**(`tests/officePrefsWrite.test.ts` 가 사무실 폴더에 다른 쓰기가 생기면 실패한다).
  - `tests/helpers/officeStageHarness.ts` — **진짜 무대를 화면 없이 돌리는 도우미**(`runOfficeStage`). 이벤트를 넣고(`press` · `move` · `sweep` · `wheel(dy, buttons)` · `glass.fire('keydown' | 'contextmenu', …)`) 장을 넘기며(`frames(n)`) 값과 알림(`told`)을 본다. 무대의 이음새는 글자를 맞춰 보는 대신 이것으로 확인한다. 오른쪽 메뉴와 키는 캔버스가 아니라 창(`glass`)이 듣는다.
- **정한 값**: 180px 에 90도 · 4px 에 기울기 1도, 문턱 4px, 흐름 여유 옆 6px · 위아래 14px, 휠 한 칸 60. 패널은 보통 300(그리는 동안 380), 크게 400 ~ 화면의 절반(상한 720), 처음 480. 문 곁에서 F 가 닿는 거리 벽을 건너 1.4칸 · 벽을 따라 1칸(`officeSpaceDoorBeside`).
- **다음 조각이 알아야 할 것**
  - **카메라를 바로 붙이는 것(`snapCamera`)은 서 있을 때만이다**: 걷는 나를 따라가던 중(`focusSettled` 가 거짓)에 어떤 장에만 붙이면 나머지 장과 번갈아 어긋나 화면이 떤다. 시점을 바꾸는 길은 모두 이 규칙이다.
  - **가운데 단추가 눌린 채 온 휠(`buttons & 4`)은 어느 쪽에도 세지 않는다**(걷는 중의 거리 · 꾸미는 중의 물러나기). 본문 스크롤만 막는다.
  - 저장하는 방향은 늘 0~3 이고, 끄는 동안(`held`)에는 저장하지 않는다. 글자를 치는 칸이 막는지는 누름이 끝나 포커스가 무대로 온 **뒤에** 묻는다.
  - 문틀 · 문짝은 늘 보이는 방 묶음(`this.home`)에 있다 — 벽과 함께 내려가는 묶음에 넣으면 문 앞에서 문이 사라진다. 무엇을 눌렀는지는 문(`officeDoorAimed`) → 바닥 순서로 본다.
  - 무대의 크기가 바뀌면 그 자리에서 한 장 그린다(그림판의 크기를 바꾸면 그려 둔 것이 지워져 빈 장이 나간다). 고른 것은 `keepPicked` 가 화면에 남긴다.
  - 크게 볼 수 있는 패널을 더하려면 `OfficePanelName` 과 `SPECS` 에 한 줄, 패널에는 단추 · 손잡이 · `sizing`.
- **알고도 둔 것**: 옆으로 돌릴 때 손이 위아래로 20~30px 흐르면 기울기가 2~4도 남는다. 터치패드처럼 잘게 오는 휠은 금세 끝까지 간다. 나란히 붙은 두 문은 옆 문짝을 누르면 한 번은 옆으로 옮겨 서기만 한다. 움직임 '최소'에서 밝은 화면으로 바꾸면 방 바깥이 어두운 색으로 남을 수 있다.
