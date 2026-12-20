# CLAUDE.md — B flow

> **배경 라이브러리 팀 공개 (v1.142.0, 2026-10-16):** 배경 라이브러리(장소·도면·배경·에피소드별 배경)와 평면/3D 공동 도면은 v1.130.0(2026-10-08)부터 main에 있고, v1.142.0부터 **로그인한 팀원 모두에게 메뉴와 화면이 열려 있다**. 사이드바 노출과 화면 진입은 모두 `src/features/playground/featureFlag.ts`의 `canAccessBackgroundLibrary`(로그인한 사람이면 참)를 거치므로 공개 범위를 바꿀 때는 그 함수만 바꾼다. **고치는 권한은 서버가 정한다**: 장소·도면·배경·시점 묶음은 관리자와 관리자가 설정 '권한·노출'의 '배경 편집자 지정'에서 체크한 사람(`background_editors`, 관리자 세션 래퍼 `background_editors_session_list/set`으로만), 에피소드별 사용 기록은 팀원 누구나, 읽기는 로그인한 누구나. 운영 DB 적용 사슬은 기본(`2026-09-21-background-library.sql`) → 3D(`2026-10-07-background-map-3d.sql`) → 요소(`2026-10-09-background-map-elements.sql`) → 편집자(`2026-10-16-background-editors.sql` — 2026-10-16에 20261016105647로 적용) → 충돌 번호(`2026-11-16-conflict-errcode-pt409.sql` — 간트·캘린더 함수도 함께 고친다, 2026-11-16에 20261116110612로 적용)이며, **앞 파일을 다시 실행하면 그 뒤 파일을 모두 순서대로 다시 실행한다**(기본 파일만 돌리면 배경 편집이 사실상 모두 막히고 편집자 권한도 빠진다. 그때 도면을 지워서 풀지 않는다 — AGENTS.md '배경 라이브러리 데이터 경계'). 결정·미검증 항목은 [구현 인수인계](DEVLOG/background-3d-opus-handoff-2026-10-07.md) §13~§14, 검증 내역은 [누적 검증 기록](DEVLOG/background-library-verification-2026-09-21.md)을 본다.

> **BAE경 (v1.151.0, 2026-11-18 main):** HTML 배경 그림 도구를 앱 안으로 옮기는 중(계획 14c 15-9). 메뉴와 화면은 `featureFlag.ts`의 `canAccessBaeGyeong`(지금은 한솔 계정만)을 거치고, 실제로 막는 것은 서버 함수(`bae_gyeong_session_*` 래퍼, anon 직접 권한 없음)다. 운영 DB 적용은 다섯: `2026-11-13-bae-gyeong-base.sql`(20261116070152) → `2026-11-16-bae-gyeong-pc-check.sql`(20261116084919) → `2026-11-16-bae-gyeong-review.sql`(20261116093630) → `2026-11-16-bae-gyeong-usage-angle.sql`(20261116110611) → `2026-11-16-bae-gyeong-comments.sql`(20261117083810 — 공용 `comments` · `comment_reactions` 에 BAE 줄을 숨기는 제한 정책을 더한다, AGENTS.md 'BAE경 코멘트 경계'). 충돌은 PT409(40001 금지). OpenAI 키는 금고에만, 렌더러로 보내지 않는다. 모델 파일은 G 드라이브 배포 폴더 옆 `models\`(2026-11-18 올림)에서 받고 확인값이 맞을 때만 쓴다.

> **사무실 (v1.173.1, 2026-12-20 main):** 2.5D 도트 사무실 화면(`src/features/office/`) 1단계(걷기 · 꾸미기 · 내 캐릭터 그리기 · 벽 화이트보드 · 공지 게시판 · 일정표 · 방구와 환기), 2차(v1.155.0 — 붙여 깐 바닥 · 시점 조절 · 화이트보드 그리기 도구 · 같이 그리기 연결 · 가구 색 · 바닥 무늬), 3차 첫 묶음(v1.156.0 — 벽 · 문 · 창 종류, 가구 추가, 꾸미기 통일 · 방 이름 · 자리 이름표, 여러 개 고르기, 시점 네 방향), 3차 둘째 묶음(v1.157.0 — 테라스 · 내 책상 소품 · 다듬기), 4차 다듬기(v1.158.0 — 마우스 시점 · 거리, 낮춘 벽에도 서 있는 문, 꾸미기 메뉴 크게), 같이 있기 첫 시험(v1.159.0), 장난과 달리기(v1.160.0), 담배 · 칭호 · 시험용 인물 · 또렷한 책상 소품(v1.161.0), 책상에서 놀기(v1.162.0 — 모니터 낙서 · 쪽지 · 물건 들고 던지기 · 휴가 팻말), 조작 다듬기 · 또렷한 모니터 낙서 · 끌어 붙이는 쪽지(v1.163.0), 화이트보드 다 같이 그리기 · 손님도 그림 놓기 · 세운 그림의 옆면과 뒷면(v1.164.0), 게임방 BaeSide(오목 · 오셀로 · 체스 · 얼음땡) · 테라스 햇빛과 사진 · 옷장 · 동작 · 운동기구(v1.165.0), 협동 카드게임 둘 · 날씨와 시각(v1.166.0), 시선 · 의자 끌기 · 3D 가구(v1.167.0), 부품 편집 · 의자 컬링 · 기록과 도전과제(v1.168.0), 새 창 · 코덱스 기능 점검(v1.169.0), 테라스 풍경과 빛 · 점검 뒤 한솔 결정 열두 가지(v1.170.0), 맑은 날 그림자 · 멀리 보는 야경 다듬기(v1.170.1 — 크게 물러나면 테라스가 화면 아래로, 멀수록 · 기울기가 낮을수록 먼 풍경이 촘촘), 테라스의 사람 · 가구가 받는 빛(v1.172.1 — 밤에는 어둡고 벽등 · 가로등 밑에서 살아나며, 낮 볕에서는 고른 색 그대로), 방구 점화(v1.173.0 — L 의 라이터로 짙은 방구에 불을 붙인다), 불빛과 부드러운 풍경(v1.173.1 — 불이 켜진 사무실 · 테라스에서도 방구 불 · 라이터가 둘레를 비추고, 테라스의 먼 풍경이 화면 한 칸씩 움직인다)이 main 에 있다. 메뉴와 화면은 `src/features/playground/featureFlag.ts`의 `canAccessOffice`(한솔 계정 + 서버의 명단에 든 계정), 꾸미기 권한은 `canEditOffice` 다(명단의 사람은 v1.164.0 부터 '직접 그린 그림' 한 묶음만 꾸민다). **같이 있기(v1.159.0)**: 한솔이 패널에서 고른 사람만 같은 사무실을 같이 보고, 걷고, 한솔이 정해 준 자리의 자기 책상과 캐릭터를 꾸미고, 오늘의 채팅을 한다. **잠금은 서버의 명단이다**: 배치 · 그림 · 책상 · 채팅은 `office_session_*` 래퍼가 부를 때마다 토큰과 명단으로 막고, 화면의 문은 그 답(`officeGrant.ts`)을 따른다. 명단 밖 · 실패 · 늦음 · 서버 글 없음은 모두 앞 버전과 똑같은 화면이고, 한솔의 사무실은 서버와 무관하게 늘 이 PC 의 파일로 바로 열린다(맞추는 줄은 `domain/officeSceneSync.ts` — 확실하지 않으면 묻고, 고르지 않은 쪽을 `.other-…` 로 남긴 뒤에만 덮는다). 실시간은 사무실을 보는 동안만 메인이 붙이는 채널 하나(`electron/officeLiveChannel.ts`)이고 **본 채널이 끊기면 사무실이 먼저 빠진다**. 배치에 새 칸을 더하는 버전은 `OFFICE_SCENE_FORMAT`(`src/shared/officeTogether.ts`)을 하나 올린다. 개발 실행은 서버에 쓰지 않는다. **장난과 달리기(v1.160.0)**: 방구 · 창문 여닫기와 사람 앞 F 의 인사 · 하이파이브 · 손잡기 · 들기 · 던지기는 한 번짜리 일(`src/shared/officeDeed.ts` — 새 `k`, `v` 는 그대로)로 모두에게 보이고, 들기 · 손잡기는 당하는 쪽 PC 가 답해야 성립하며, Shift 로 달리므로 내 걷기도 짧은 토막(`walkOffice`)으로 나눈다. 한 계정이 PC 두 대로 볼 수 있으므로 내가 청하지 않은 답에는 답하지 않는다. 왼쪽 위 채팅 내역은 `ui/OfficeChatLog.tsx`(개인 설정 `officeChatLog`)다. **담배 · 칭호 · 시험용 인물(v1.161.0)**: 담배는 한 번짜리 일의 새 `k` 하나로 시작과 끝만 알리고 연기는 방구와 같은 공기 계산을 탄다. 이름 앞의 칭호는 서버의 표 `office_titles` 한 줄이고(자기 것은 자기가, 주인은 누구의 것이든 — `office_session_title_set`, 남의 것 거절은 22023. 42501 은 앱이 명단에서 빠진 것으로 읽어 화면을 닫는다), 읽기는 `office_session_sync` 의 답에 얹힌다. 시험용 인물은 **이 PC 화면에만** 있다 — 실시간으로도 서버로도 아무것도 나가지 않는다. **또렷한 책상 소품(v1.161.0)**: 벽 · 가구 · 사람은 도트 그대로 두고 소품만 화면 해상도의 층(`render/officeDeskFine.ts`)에 그린다 — 앞뒤는 낮은 그림판의 깊이 그림으로 알므로 그 깊이 그림을 없애지 않고, 깊이를 적지 않는 반투명한 것을 새로 더하면 그 층에도 표시한다. 만든 소품 한 장은 16 · 64(그린 것) · 128(넣은 그림)점이고, 64 · 128점이면 옛 버전이 읽을 16점 `data` 와 또렷한 `fine` 을 함께 적는다(적고 푸는 길은 `domain/officeArtStore.ts` 한 곳, 글의 모양은 `src/shared/officeArt.ts` 의 `officeDeskFinePack`). 그리는 동안에는 이 PC 에만 저장하고 마치면 한 번, '내 책상' 창이 열려 있는 동안 옮긴 것은 2분에 한 번(닫으면 바로) 보낸다 — 책상은 통째로 오가므로(가장 크면 약 291KB) 서버로 보내는 때를 늘리지 않는다. `fine` 을 모르는 버전이 책상을 다시 써도 이름과 16점 그림이 같으면 또렷한 그림을 되붙인다(`domain/officeSceneSync.ts` 의 `withFine`). **책상에서 놀기(v1.162.0)**: 동료의 책상을 누르거나 곁에서 F 로 창을 열어 모니터 낙서(128×72점, 지울 때까지) · 쪽지(80자, 직접 뗄 때까지 — v1.166.0 전에는 14일, 사무실에 들어온 사람은 누구나 읽음) · 책상 위 물건 들기와 던지기(다음 날이면 제자리)를 하고, 오늘 휴가인 사람의 책상에는 팻말이 선다(종류는 안 보임). **저장된 책상은 여전히 주인만 고친다** — 남의 것에 쓰는 길은 칭호 말고는 낙서 · 쪽지 · 물건이 나가 있는 자리 셋뿐이고, 거절은 22023(42501 은 앱이 '명단에서 빠짐'으로 읽는다). 물건에는 서버 신호가 없고 통로 소식 `k: 'o'` 로만 알린다. 서버 글 `2026-12-16-office-desk-fun.sql`(20261215012245)을 **앱보다 먼저** 적용하고, `2026-12-14-office-together.sql` 이나 `2026-12-15-office-titles.sql` 을 다시 실행하면 이것도 다시 실행한다(빠뜨리면 셋이 말없이 사라진다). 테라스 바깥(하늘 · 먼 풍경 · 골목 · 둘레 동네)과 그 위의 **동적 조명**(해 · 달 방향의 빛과 그림자, 구름 그림자, 밤 불빛, 비 · 안개 · 새 날씨)은 v1.170.0 에 코덱스 시안(v1.165.0)의 도트 하늘 · 구름 · 원경 배치를 살려 다시 지었다(`render/terraceView.ts` · `terraceLight.ts` · `OfficeTerrace.ts` · `TerraceTown.ts` · `TerraceCarpet.ts`, 톤은 `terraceSky.js` 의 `districtLight`). **고치기 전에 [테라스의 빛과 룩](docs/superpowers/specs/2026-12-19-office-terrace-light.md) §1(한솔이 정한 룩 규칙 — 블롭 · 흐린 파티클 구름 · 넓은 디더 · 갈색 밤 금지, 정면은 하늘이 위를 채움, 빛은 단으로 끊은 도트 명암)과 §9(바꿀 때)를 읽는다.** 빛은 `terraceLight.ts` 한 곳이 골목 · 동네 · 데크에 함께 들어간다. 한솔이 도트를 찍어 주면 먼 풍경 그림(`terraceView.ts` 의 `build`)만 바꾸고 색표 · 빛 구조는 그대로 쓴다(장외 비행 장면도 같은 그림을 쓴다). 테라스에서 본 사무실 창 안은 실제 가구(유리에서 4칸 안)를 비춘다(`render/OfficeWindowPreview.ts`, v1.170.0). **조작 · 낙서 · 쪽지(v1.163.0)**: 숫자 4(내 자리 화면)는 없앴고 내 자리 곁에서 F 로 연다(남이 내 의자에 앉아 있어도 열리고, 그 사람은 창을 닫을 때 일어난다). 숫자 키는 `domain/officeInteract.ts` 의 `officeNumberKey` 하나가 정한다. 들린 · 손잡은 사람은 움직이는 키로 풀리지 않고 Esc · F 로만 풀린다. 말풍선은 최근 세 줄(한 줄 5초). 모니터 낙서는 앱 안에서 늘 256×144 이고, 서버에는 옛 앱이 읽는 128×72 `data` 옆에 `fine` 을 함께 건다(옛 앱이 다시 그리면 `fine` 이 비고, 그런 낙서는 어두운 종이에 보인다 — 옛 흰 선이 흰 종이에서 사라지지 않게). 쪽지는 모니터 그림 위에 끌어 붙이고 자리 · 크기(`x` · `y` · `size` — 셋이 함께 있거나 함께 없다)를 서버가 적으며, 공지 게시판 메모도 붙인 사람이 크기를 바꾼다. 서버 글은 desk-fun 뒤에 `2026-12-17-office-doodle-fine.sql`(20261215052151) → `2026-12-17-office-sticky-place.sql`(20261215052242)이고, **desk-fun 을 다시 실행하면 이 둘과 쪽지 보관 `2026-12-19-office-sticky-retention.sql`(20261215112116)도 이 차례로 다시 실행한다**(sticky-place 만 다시 실행해도 쪽지 보관을 다시 실행한다). **화이트보드 · 손님 그림 · 옆면과 뒷면(v1.164.0)**: 보드를 여는 방식은 `src/shared/officeBoards.ts` 의 `officeWhiteboardMode` 하나가 정한다(같이 그리기 열쇠가 있는 실행은 모든 번호가 같이 그리기, 미리보기는 파일, 열쇠가 없으면 보기만 — 패널에 번호로 가르는 갈래를 다시 넣지 않는다). 2번부터의 방은 처음 만들어질 때만 그 번호의 파일 그림으로 시작한다(`whiteboardRoomSeed` — 방에 붙은 뒤 '비었으면 파일로 채우기'를 넣지 않는다, 모두 지운 그림이 되살아난다). 명단의 사람도 꾸미기에서 '직접 그린 그림'(세워 두기 · 바닥에 깔기)만 그려 놓는다 — 한솔의 배치와 따로 사람마다 `office_people.deco`(그림 6장 · 놓은 것 12개, `office_session_deco_save` — 자기 것만, 주인은 남의 것을 지우기만), 맞추기는 묻는 앱(have 에 `deco`)에게만 싣고, 손님이 놓은 것은 길을 막지 않으며 무대의 열쇠는 `<계정>/<그림 id>` 다. 세운 그림 한 장은 `{ id, data, side?, back? }`(옆 · 뒤, data 와 같은 길이, 읽기는 `officeArtFaces` 하나) — 새 앱은 세워 두기 그림을 서버에 보낼 때 `side` · `back` 키를 늘 싣고 없는 면은 null 로 보내며, 키가 없으면(옛 앱) 서버는 앞면이 같을 때만 면을 남긴다. 면 없는 그림의 맞춤 표식은 `officeMark(data)` 그대로다(바꾸면 맞춘 PC 들이 그림을 다시 보낸다). **사용량(v1.160.0)**: 서 있다가 달라진 움직임은 0.2초 모아 하나만 보내고, 한 번짜리 일은 모으지 않되 그 앞에 모으던 움직임부터 나가며, 나 말고 보는 사람이 없으면 둘 다 보내지 않고(창문만은 내 다른 PC 에게도 보낸다), 하루 몫 60,000(과금 환산, v1.163.0 에서 30,000 → 60,000 — 한솔 결정)은 요금 한도가 아니라 앱이 스스로 둔 안전선이다(숫자와 까닭은 `src/shared/officeLive.ts` 머리말). 공지 게시판(`office_notes_session_*`)과 이 PC 파일 채널은 전처럼 로그인한 팀원이면 받는다. 배치와 내 그림은 메인이 계정별 파일 `%APPDATA%\Bflow-BGonly\office-layout.<계정 id>.json` · `office-art.<계정 id>.json` 에 쓰고 계정은 메인의 세션이 정한다. **저장 형식의 규칙**: 이미 배포된 버전은 모양이 어긋난 파일을 `.broken-…` 으로 옮기고 처음 배치로 시작하므로, 새 정보는 없어도 되는 새 칸에만 담고 이미 있는 칸의 값 범위를 넓히지 않으며 형식 번호(`src/shared/officeLayout.ts` 의 `OFFICE_LAYOUT_VERSION`)는 1 그대로 둔다 — 배포된 버전의 읽기 코드를 `tests/fixtures/office/released/` 에 떠 두었고(배치 v1154~v1157, 그림 v1155 · v1157 · v1161 · v1162 · v1163 · v1164 — v1.158.0~v1.160.0 은 v1157 과 같아 뜨지 않았고, v1.161.0~v1.164.0 은 그림만 달라져 그림만 떴다) `tests/officeReleasedRead.test.ts` 가 새 파일을 그 코드로 읽어 본다(**배포할 때 그 버전의 `src/shared/officeLayout.ts` · `officeArt.ts` 가 바뀌었으면 한 벌 더 뜬다**, 규칙의 전문은 `tests/helpers/officeReleased.ts` 머리말). 3차 첫 묶음이 더한 칸: 벽의 재질 `wallSkins`(유리 · 젖빛 · 난간 — 규칙은 `domain/officeWallSkins.ts`, 재질은 그림일 뿐 걷기 · 가스에는 보통 벽이다), 벽붙이의 `leaf`(문짝) · `form`(창 모양) · `blind`(블라인드) — 벽붙이의 종류 이름은 늘리지 않았다, 가구 서른 가지와 모양 옵션 `look`(책상의 모니터 수), 자리 이름표 `seat`. **테라스(v1.157.0)**: 방의 없어도 되는 칸 `kind`(`'terrace'`)와 바닥 무늬의 새 값 `deck` · `paver` 다. 실내와 테라스는 다른 '공간'이고 **무엇을 그릴지는 `domain/officeSpaces.ts` 의 `officeSpaceShown` 하나가 정한다**(꾸미는 동안에는 모두 그린다). 누르기는 그려진 것에만 닿고, 떨어진 테라스로 가는 문의 건너편 짝 문은 그리기만 하고 저장하지 않으며(파일에는 테라스 문 하나), 바깥의 방구는 `OFFICE_SKY_FLOW` 로 금세 빠진다. 걷기 · 벽 · 칸 지도는 방의 종류를 모른다. **내 책상(v1.157.0)**: 내 책상은 내 자리가 바라보는 책상이다(`domain/officeDeskTop.ts` 의 `officeMyDeskOf` 하나가 정한다). 소품과 모니터 수는 배치 파일의 `myDesk`, 직접 그린 소품은 그림 파일의 `deskArts` 에 둔다. 배치와 내 책상은 한 파일이라 **어느 쪽이 바뀌든 둘을 함께 저장한다**(`officeDecoFile.ts` 의 `saveOfficeDeco`). 패널이 사라질 때 저장하는 코드를 넣지 않고, 꾸미기 권한과 따로다(`OfficeDeskStore` — 들어온 사람이면 누구나 자기 책상을 고치고, 되돌리기 기록에는 없다). **다듬기의 규칙(v1.157.0)**: 키의 주인은 `domain/officeInput.ts` 의 `officeKeyOwner` 하나가 정하고(열려 있는 것 → 포커스가 있는 칸 → 무대), 꾸미기 키는 누르고 있어도 한 번만 한다(`officeEditPress`). 비어 있는 방향의 캐릭터 그림은 그릴 때만 기본 캐릭터로 대신하고(`officeArtShown` — 저장된 그림은 고치지 않는다), 벽 뒤에 선 내 캐릭터는 벽 너머로 비춰 보이며(`domain/officeSeeThrough.ts`), 옆 패널 넷은 `ui/OfficeDecoKit.tsx` 의 부품(`DecoHead` · `DecoGroup`)으로 짓는다. 여러 개 고르기는 화면 안의 상태일 뿐 파일에 적지 않고, 시점 네 방향은 세계 좌표를 그대로 둔 채 카메라만 돌린다(개인 설정 `officeView.turn`, 규칙 `domain/officeTurn.ts`). **4차 다듬기의 규칙(v1.158.0)**: 마우스 시점은 판단이 `domain/officeViewMouse.ts`, 듣는 자리가 `render/OfficeStage.ts` 의 '마우스 시점' 묶음 한곳이고, 거리(`officeView.near`)와 꾸미기 메뉴의 크기(`officePanelSize`)는 개인 설정의 없어도 되는 칸이다. 사무실에서 개인 설정을 적는 것은 모두 `officePrefsWrite.ts` 의 한 줄을 거친다(`savePreferences` 를 직접 부르지 않는다 — 겹쳐 쓰면 한쪽이 빠진다). 벽이 낮아져도 문틀과 문짝은 서 있다 — 벽과 함께 내려가는 묶음에 다시 넣지 않는다. **어느 버전이든 모르는 칸은 버리고 읽어, 그 앱에서 꾸미기를 저장하면 그 칸이 빠진 채 파일이 통째로 다시 쓰이므로**(v1.154.0 · v1.155.0 은 3차의 칸 모두를, v1.156.0 은 테라스 · 내 책상의 칸을 버린다), 메인 저장(`electron/officeLayoutStore.ts`)이 덮어쓰기 전의 한 벌을 본 파일 옆에 남긴다. 규칙 A(옛 버전이 덮어쓴 경우): 저장할 때마다 사본 `<본 파일>.last` 를 두고(이름은 버전과 무관하다), 저장 직전에 본 파일이 그 사본과 글자가 다르면 사본을 `<본 파일>.kept-<시각>-<번호>` 로 옮겨 둔다. 규칙 B(더 새 버전이 저장한 파일을 이 버전이 덮어쓰는 경우): 저장 직전에 본 파일의 글을 이 버전의 읽기 → 쓰기로 다시 만들어 보고 글자가 다르면 그 글을 `<본 파일>.kept-<시각>-<번호>` 로 복사해 둔다. 둘을 함께 세어 가장 새 것 다섯 개만 남기고, 옮겨 두기가 실패하면 사본을 덮어쓰지 않으며, 사본 쪽 실패는 본 저장을 막지 않는다. 되살리기는 앱을 끄고 `.kept-…` 를 — 없으면 사본 `.last` 를 — 본 파일 이름으로 바꾼다. 새 칸을 더하는 버전이 사본 때문에 할 일은 없고, 읽기 코드는 '이 버전이 쓴 글은 읽고 다시 써도 글자가 같다'를 지킨다(깨지면 저장할 때마다 헛 한 벌이 생긴다, `tests/officeLayoutStore.test.ts` 의 OL-8h). 붙여 깐 바닥은 벽 없이 같은 방으로 이어 붙고(`officeFloorPaint` 의 `join`) 나뉜 방은 `officeRoomsMerge` 로 합치며, 벽의 모양과 재질은 `officeWallPlan` 하나가 정한다. 시점(기울기 · 원근 · 방향)은 사람마다 개인 설정의 `officeView` 에 둔다. 가구 색은 고른 색 그대로 저장하고 그릴 때만 다듬으며, 방마다의 바닥 무늬는 방 정보의 없어도 되는 칸 `pattern` 하나다(이상한 값이면 그 칸만 버리고 옛 버전도 그렇다. 직접 그린 타일은 기존 바닥 그림을 이어 까는 것). 1번 화이트보드는 팀 화이트보드 위젯과 같은 방 · 같은 공유 파일이고, 2번부터는 번호마다의 방(`bflow-whiteboard-shared-<번호>`)과 공유 폴더의 파일(방의 처음 그림이자 닫을 때 남기는 사본)이라 **공유 드라이브가 안 붙은 동안에는 그 파일을 읽지도 쓰지도 않고, 읽지 못하면 방에도 붙지 않는다**(`electron/officeBoardFiles.ts`). 사무실 화이트보드는 자기 그림판을 쓴다(흰 종이가 기본, 도형은 브러시 획의 점으로 풀어 저장해 옛 버전이 그대로 그린다). **같이 그리기 규칙은 `src/shared/whiteboardLive.ts` 하나에 모였고 팀 위젯의 '공유' 탭도 같이 쓴다**: 방 이름(개발 · 미리보기 실행은 뒤에 `-dev` — 배포판의 방 이름과 획의 아홉 칸은 바꾸지 않는다), 숨은 창은 5분 뒤 끊기, 내가 바꾼 것만 보내기, 방에 붙어 방의 그림을 받은 상태에서만 사본 쓰기. 방 이름이 묶을 때의 모드로 갈리므로 **배포 묶음이 개발 모드면 `manifest.json` 을 만들지 않는다**(`scripts/bundle-mode.cjs`). 운영 DB 의 서버 글은 열이다: 공지 게시판 `2026-12-11-office-notes.sql`(20261210174018) → 같이 있기 `2026-12-14-office-together.sql`(20261214104157, **앱보다 먼저 적용한다** — 거꾸로면 새 앱이 혼자 쓰는 사무실로 남는다. 되돌리는 글은 `DEVLOG/verification/`) → 끄기 고침 `2026-12-14-office-live-off.sql`(20261214112756 — 서버 API 의 접속에는 safeupdate 가 실려 있어 **함수 안에서도 WHERE 없는 DELETE · UPDATE 는 거절되고, SQL 편집기 예행으로는 잡히지 않는다**) → 칭호 `2026-12-15-office-titles.sql`(20261214182405) → 또렷한 소품 `2026-12-15-office-desk-fine.sql`(20261214183329) → 책상에서 놀기 `2026-12-16-office-desk-fun.sql`(20261215012245) → 또렷한 낙서 `2026-12-17-office-doodle-fine.sql`(20261215052151) → 쪽지의 자리 · 메모의 크기 `2026-12-17-office-sticky-place.sql`(20261215052242) → 손님 그림 · 옆면과 뒷면 `2026-12-18-office-guest-art.sql`(20261215095741) → 쪽지 보관 `2026-12-19-office-sticky-retention.sql`(20261215112116 — 쪽지는 직접 뗄 때까지 남는다. 이 파일 없이 앞 파일만 돌면 누가 쪽지를 붙일 때마다 14일 지난 쪽지가 서버에서 영영 지워진다) → 내 캐릭터 보관 `2026-12-20-office-kit.sql`(20261219074110 — 표와 래퍼 둘뿐이라 앞 파일을 다시 실행해도 다시 실행하지 않는다) → 장난 받지 않기 `2026-12-20-office-noprank.sql`(20261219074135 — 맞추기 함수를 다시 짓는다. **together · titles · desk-fun · guest-art 가운데 하나라도 다시 실행하면 이것도 다시 실행한다**, 빠뜨리면 앱만 켠 동료의 '장난 받지 않기'가 보이지 않는다). **`2026-12-14-office-together.sql` 을 다시 실행하면 그 뒤 여덟 파일도 모두 다시 실행한다**(빠뜨리면 칭호가 사라져 보이고 큰 책상이 저장되지 않으며 낙서 · 쪽지 · 나가 있는 물건이 말없이 사라지고, 또렷한 낙서 · 쪽지의 자리 · 손님 그림 · 옆면과 뒷면이 맞추기에 실리지 않으며, 14일 지난 쪽지가 지워진다). 모두 세션 토큰 래퍼, 충돌은 PT409, 실시간은 내용 없는 신호 → 다시 읽기다. 팀 위젯 '공유' 탭의 모습 · 문구 · 단추는 그대로다(동작만 다듬었다). **게임 · 놀이 · 기록(v1.165.0~v1.168.0, 코덱스)**: 새 한 번짜리 일은 `k: 'e'`(점프 · 사이렌 경보 · 운동기구 · 장외 복귀), `'j'`(의자 끌기 · 밀기 — 힘 `power`), `'z'`(한솔만 — 하늘과 고정 시각. 새 날씨 안개 · 뇌우 · 꽃비 · 낙엽은 옛 앱이 아는 바탕 번호 `m`(흐림 · 비 · 맑음)에 이름 `w` 를 얹어 보내고, 자동 날씨에서도 그 바탕 날씨의 구간 안에서만 나온다 — `m` 의 범위를 넓히지 않는다)이고 `t` · `o` 에도 힘이 실린다(`src/shared/officeDeed.ts`, `v` 는 그대로). 시선 · 동작은 `k: 'm'`(한 소식이 최대 32,768자 — 다른 소식의 1,500자 검사 밖이다), 게임방은 `k: 'b'` 로 같은 통로 · 같은 하루 몫을 쓴다(얼음땡은 걷기 어림보다 훨씬 빨리 쓴다 — 숫자는 `src/shared/officeLive.ts` 머리말). 게임방은 방장이 판을 정하고(`club/clubNetwork.ts` — 끊긴 사람은 125초 뒤 정리), 규칙은 `board/`(오목 · 오셀로 · 체스) · `cards/`(협동 카드게임 둘) · `club/freezeGame.ts`(얼음땡)에 있다. 협동 카드게임에서 관전자가 모든 손패를 보는 것은 의도이고(참가자도 시드와 수순으로 패를 다시 만들 수 있어 보안이 필요한 게임에는 쓰지 않는다), 카드 이름은 메인 체크아웃의 git 제외 파일 `baeside-cards.local` 에서 온다. 새 가구 일곱(러닝머신 · 벤치프레스 · 빨간 사이렌 · 보드게임 테이블 · 회의 테이블 · 회의 의자 · 모니터)은 가구 종류라 `OFFICE_SCENE_FORMAT` 을 올리지 않았고 옛 앱(v1.164.0 이하) 화면에는 보이지도 막지도 않는다. 의자 힘은 v1.168.0 이상끼리만, 던지기의 힘 · 장외는 v1.165.0 이상끼리만 같게 보인다. 방구로 공기가 100% 가 되면 방 안 모두가 2초 쓰러지는 것은 한솔이 정한 동작이다(없애거나 예외를 더하지 않는다 — AGENTS.md '방구로 쓰러지기'). **F 의 차례는 `domain/officeInteract.ts` 의 `officeFAction` 하나가 정한다**(v1.169.0 — 의자 끌기 · 보드게임 테이블 · 운동기구 · 사이렌을 무대가 먼저 가로채지 않고, 기존 순서 안의 정해진 자리에 들어간다. 아래 안내 줄도 같은 판단의 `officeFPrompt` 에서 나온다. 일하는 동료 곁의 F 는 의자 끌기이고 앉은 동료에게 인사는 눌러서 한다. 사진 모드는 창을 여는 F 만 막고(`officeFOpensWindow`), 장외로 날아간 사람은 돌아올 때까지 F · 누르기의 대상이 아니다). 사무실 위의 모달 대화창(3D 가구 편집기 · 기록)도 키의 주인으로는 '열려 있는 것'이다(`officeModalOpen`). Space 는 무대에서 점프지만 키보드로 고른 단추 위에서는 단추의 것이다. Ctrl+1~4(동작 단축)도 키의 주인이 무대일 때만 하고, 겹친 사람은 Alt+클릭으로 다음 사람을 고른다. 장외의 '아무 키로 복귀'와 경보 Esc 는 창 전체에서 먼저 듣는 의도된 예외다. 옷장 · 동작 · 시선 · 기록은 이 PC 의 계정별 앱 안 저장소가 먼저다(열쇠 그대로 — 옮기지 않는다). v1.170.0 부터 `domain/officeKitSync.ts` 가 그 글을 계정(`office_kit`, 래퍼 `office_session_kit_*`)과 맞춘다. 서버가 비면 올리고, 둘 다 있으면 동작 · 시선은 늦게 고친 쪽을 쓰고 덮이는 쪽을 이 PC 에 한 벌 남기며(남기지 못하면 덮지 않는다, 모르면 묻는다), 옷장 · 기록은 합친다. 읽기는 사무실 · '내 캐릭터' 창을 열 때, 올리기는 고친 것이 있을 때만(1분 · 기록 10분 · 닫을 때) 한다. 실시간 신호는 없다. 서버 글 없음 · 명단 밖 · 개발용 앱이면 예전처럼 이 PC 에만 있다. 3D 가구는 세운 그림 옆면의 투명 화소 RGB 에 원본을 담으므로 투명 화소의 색을 지우는 고침을 넣지 않는다. 사이렌 경보는 보내는 쪽에서만 간격을 둔다(받는 쪽에서 거르면 옛 앱과 화면이 갈린다). **한솔 결정 반영(v1.170.0)**: 옛 '블록 쌓기' 3D 편집기는 없앴다 — 블록 가구는 그리기 · 저장 · 맞추기만 남고 '고치기'는 `officeBlocksToParts` 로 **새** 부품 조각을 만들어 연다(32개 넘으면 고칠 수 없다는 안내, 원본은 덮지 않는다). 기록 창의 '달기'는 '내 캐릭터'의 칭호와 같은 길(`changeTitle`, `canTitle` 일 때만)이고 '칭호 시안' 탭 · '예시 보기'는 주인(`canEdit`)만 본다. 시점 단추 이름은 `OFFICE_VIEW_PRESETS` 의 `name` 하나다. 게임방 · 기록 · 경보의 밝은 화면은 같은 선택자 앞에 `[data-color-mode="light"]` 를 붙이고 `--color-*` 를 쓴다(판 · 카드 · 천 · 판 위 이름표 · 경보 덮개에는 넣지 않는다 — `tests/officeClubLightTheme.test.ts`). 동작 탭은 그림판을 `mirror` 로 만들고 왼쪽 · 오른쪽 칸은 `side` 로 열어 `setSides` 로 반대쪽에 둔다. **운동 기구는 일하는 동안 돌려 두는 것이 의도다** — 가려지거나 포커스를 잃어도 내리지 않고 가려진 시간도 센다. 그동안의 소식은 8초마다(받는 쪽은 10초 동안 소식이 없으면 내리므로 더 늘리지 않는다). '가려지면 내려오기'를 다시 넣지 않는다(`render/BaePlay.ts` 머리말). **'장난 받지 않기'는 계정에도 적는다**(`office_people.noprank`, `office_session_noprank_set` — 자기 것만, 남의 것은 22023, 읽기는 맞추기 답에 묻는 앱(`have.noprank`)에게만) — 사무실을 보는 사람은 실시간 `j`, 앱만 켠 사람은 계정 값으로 판단한다. **게임 소식(`k:'b'`)은 걷기와 따로 센 하루 몫을 쓴다**(`OFFICE_LIVE.gameBudget` 60,000 · `gameSlow` 48,000, 사용량 파일의 없어도 되는 칸 `game`, 단단한 상한은 함께 — 숫자와 까닭은 `officeLive.ts` 머리말). 얼음땡 술래는 방장이 고른다(방장 · 무작위 · 지정 — 방 광고의 없어도 되는 칸 `hunter`, 판의 순서는 `freezeLineup`). 참가 소식에 `can` 이 없던 사람(옛 앱)이 낀 방은 방장이 술래다(`ClubNetwork.legacy` — 옛 앱은 늘 방장을 술래로 여기므로 이 확인을 빼지 않는다). 캐릭터는 보드 · 카드게임이 실제로 시작된 참가자만 탁자에 앉고(`OfficeStage.clubHold`) 끝나거나 나가면 앉기 전 자리로 돌아간다 — `clubSit` 은 게임방을 열기만 한다. 방을 만들거나 참가하면 대기실을 접어 사무실을 돌아다니고('파티 구함', `OfficeView` 의 `clubFolded`) 판이 시작되면 편다(펼 때 연 창 · 꾸미기를 닫으므로 책상부터 저장한다). 위쪽 메뉴로 연 방은 판을 시작할 때 가까운 빈 탁자를 없어도 되는 칸 `playTable` 로 싣는다. **사무실 새 창(v1.169.0)**: 캐릭터 현황판처럼 사무실을 따로 띄우는 창이다(`#widget-popup/office`, 창 id 는 `src/shared/officeWindow.ts`). 사무실은 한 번에 한 곳에서만 돈다 — 창이 열려 있으면 본 창의 사무실 메뉴는 '새 창에 열려 있어요' 자리표(새 창으로 가기 · 여기서 보기)이고, 실시간 통로 · 사진 · 출입 알림은 지금 사무실을 띄운 창만 받는다(`electron/officeWindow.ts` 의 `isScreen`). 창을 닫을 때는 저장을 마친 뒤 닫고(앱을 끄는 중이면 앱 끄기의 저장을 따른다), 창이 닫히거나 멈추면 통로를 내려놓는다. 새 창 안의 자리 화면(대시보드)은 본 창과 같은 레이아웃 파일을 다시 읽는다. **사무실 불(v1.172.0)**: 실내 불 하나(방마다가 아니라 실내 전체 — 테라스는 상관없다)를 누구나 끄고 켜며, 같이 있는 모두에게 한 번짜리 일 `k:'i'`(창문처럼 내 다른 PC 에도 가고, 새로 온 사람에게는 먼저 와 있던 사람이 꺼져 있을 때만 알린다)로 나눈다. 손전등은 `k:'h'`(켜짐과 16방위 `a`, 쪽이 바뀌었을 때만 0.4초에 한 번까지 — 무대 안에 타이머를 두지 않고 장마다 본다)다. **불이 켜져 있으면 아무것도 바꾸지 않는다** — 불을 끈 적이 없는 사무실은 예전과 점 하나까지 같고, 켜면 바꿔 끼운 재질을 모두 되돌린다(`render/light/officeLit.ts` 의 `restore`). 불이 꺼진 실내만 '조명 효과'(재질을 빛 재질로 바꾸고 바깥빛 · 창빛 · 모니터 · 손전등과 그림자)로 그리고, 이 PC 의 설정 '조명 효과 보기'를 끄거나 한 장이 45ms 넘게 4초 이어지면 화면을 방의 밝기만큼 곱하기만 한다(밤에도 0.42 밑으로 내려가지 않는다). 화면 해상도로 따로 그리는 보드 · 또렷한 책상 소품은 빛 재질로 바꾸지 않고 같은 곱하기로 어둡게 한다(보드 구멍 재질은 그대로 둔다 — 바꾸면 보드가 가려진다). 명암 단 · 점 섞기는 실험실 설정(`bflow.officeLab.look.v3`)을 같이 읽는다. 규칙은 `domain/officeLightSky.ts`(시각별 빛 · 16방위 · 이 PC 설정), 그리기는 `render/light/OfficeLighting.ts`, 단추는 날씨 단추 옆(`ui/OfficeWeatherPanel.tsx`). v1.171.0 이하는 불을 모르므로 그 화면은 밝은 그대로다. **방구 점화(v1.173.0)**: L 을 누르면 1.6초 켜지는 라이터(단추는 없다 — 담배(C)와는 따로이고, 켰다는 것은 한 번짜리 일 `k:'r'` 로 알려 남의 화면에도 불꽃이 보인다)가 짙은 방구 가스 곁이면 불이 가스를 따라 번진다(계산 `domain/officeFire.ts` — 가스 칸을 `OfficeGas.fireCells` 로 읽고 그 문으로만 태운다, 벽은 넘지 않고 담배 연기는 타지 않는다. 그림 · 불빛은 `render/OfficeFire.ts`). 붙일지는 라이터를 켠 사람의 PC 만 정해 한 번짜리 일 `k:'x'`(붙은 자리)로 알리고, 받은 PC 는 자기 가스의 그 둘레에 붙인다 — 번지는 넓이 · 튀어 오르는 사람은 PC 마다 계산하는 꾸밈이다(시험용 인물의 라이터는 이 PC 가 정하고 알리지 않는다). 불길 위의 사람(앉지 않고 장난을 받는)은 튀어 올랐다 엎어진다(`BaePlay.scorch` — 공기 100% 쓰러짐처럼 그동안 걷지 못한다). 불 꺼진 실내에서는 불길 · 라이터의 불빛이 점광원 앞자리를 먼저 쓴다(`OfficeLighting` 의 `fires` — 빛의 개수는 늘리지 않는다). 그 밖(불이 켜진 실내 · 테라스 · 조명 효과를 끈 어두운 실내)에서는 옮겨 그리는 칸이 그림판의 깊이로 둘레를 비춘다(v1.173.1, `render/officeFireGlow.ts` — 빛 넷까지, 단으로 끊는다. 불이 없으면 셰이더가 아무것도 하지 않아 화면은 예전과 같다. 어두운 화면은 뒤에서 곱하는 만큼 미리 키운다). 테라스의 먼 풍경은 그림 한 점이 늘 화면의 정수 배(k×k)이되 자리는 화면 한 칸씩 옮기고, k 는 문턱에 여유를 두어 바꾸며 바뀔 때 0.4초 동안 4×4 점 차례로 녹여 바꾼다(`terraceView.ts` 의 `terraceOutlookDots` · `terraceOutlookPlace`). v1.172.1 이하는 `r` · `x` 를 모르므로 라이터도 불도 보지 못한다. **L 은 v1.172.0 의 손전등 켜고 끄기였는데 라이터로 옮겼다** — 손전등은 불이 꺼지면 저절로 켜지고, 켜고 끄는 단추 · 키는 아직 없다(한솔 결정 2026-12-20 — 기능은 `OfficeStage.toggleHand` 로 남겨 두었으니 단추를 달 때 그것만 부른다). 설계 · 브리프는 `docs/superpowers/` 아래 `2026-12-10-office-*`, 만든 것의 지도는 그 아래 `task-briefs/2026-12-10-office-common.md` 7절, 경계는 AGENTS.md '사무실 경계'(끝에 '같이 있기') · '화이트보드 같이 그리기 경계'.

> **밤 사무실 실험실 (v1.171.0, 2026-12-19 main):** 사무실 위에 실시간 동적 조명(형광등 · 손전등 · 라이터 · 스탠드 · 시간대별 햇빛, 도트 명암)을 얹어 보는 시험 화면(`src/features/office-lab/`)이다. 놀이는 빛 놀이 · 방구 점화 · 숨바꼭질(귀신 셋 · 무서운 일 다섯) · 고양이 · 종이비행기(테라스에서만) · 오늘의 하루(v1.171.0 의 '오늘의 퇴근') · 30초 돌려보기. 메뉴와 화면은 `featureFlag.ts` 의 `canAccessOfficeLab`(한솔 계정만), 명암 단 · 점 섞기 기본값(7 · 0.20)은 설정 '실험 › 밤 사무실'(이 PC 의 저장소)에서 바꾼다. **이 PC 의 사무실 배치와 내 캐릭터를 읽기만 하고 서버 · 실시간으로 아무것도 보내지 않는다** — 같이 있기의 사람들은 지금처럼 조명 없는 사무실을 본다. 사무실 렌더 코드에 더한 것은 `OfficeScene.propGroup` 하나다(사무실 쪽을 고쳐도 실험실이 깨지지 않게 의존을 늘리지 않는다). 개발 실행에서만 시험 손잡이(`window.__officeLab` · `__seekHaunt` · `__labCat` · `__labRecorder`)를 연다. 조명은 v1.172.0 에 사무실로 옮겼다(아래 '사무실 불' — 실험실의 빛 코드와 따로 산다). 방구 점화는 v1.173.0 에 사무실로 옮겼다(아래 '방구 점화' — 실험실의 불 코드와 따로 산다). 숨바꼭질 · 고양이 · 종이비행기는 아직 실험실에만 있다. 소개 영상 작업은 `C:\PROJECT_Bflow_trailer`(README 에 다시 찍는 법).

> **프로젝트**: Studio JBBJ 프로덕션 진행 현황 대시보드 (BG + 액팅)
> **타입**: Electron + React + TypeScript 독립 앱
> **현재 상태**: Phase 0-1~0-3 완료, Phase 1~2 완료, Phase 4-1~4-3 완료, Phase 6 Step 1~4 완료, Phase 7-1~7-5 완료, Phase 8-0~8-1, 8-3~8-5 완료, Phase 9 M-0~M-5 완료, M-6 준비 완료 (빌드/배포만 남음)
> **로드맵**: `ROADMAP.md` 참조 | **세션 가이드**: `CONTEXT.md` 참조
>
> **이력**: 원래 BG(배경) 전용 현황판(`Bflow-BGonly`)으로 시작했으나, 액팅까지 포함한 통합 앱이 되면서 정식 명칭 **B flow**로 전환됨. 레포 이름(`Bflow-BGonly`)과 `app.name`은 기존 사용자 데이터 경로(`%APPDATA%\Bflow-BGonly\`) 호환을 위해 유지.

---

## ⚠️ 필수 규칙

1. **Bflow 레포 (`/home/user/Bflow`)는 참고 전용이다. 절대 직접 수정하지 말 것.**
   - 코드 구조, 패턴 참고만 가능
   - 파일 수정, 커밋, 푸시 일절 금지
   - 모든 개발은 반드시 `Bflow-BGonly` 레포에서만 진행
2. **빌드 검증**: 작업 중에는 `npm run typecheck` + **고친 기능의 시험만**(사무실이면 `npm run test:office`, 그 밖은 바꾼 파일에 걸린 시험 파일) 돌린다 — B flow 전체 시험 · `npm run build:vite` 를 작은 수정마다 돌리지 않는다(2026-12-18 한솔: "사무실 때는 사무실만 하고, 다른 기능 때는 다른 기능만"). PR 을 올리기 전에 `npm run build:vite` 한 번, 정식 배포는 `npm run build`(전체 시험이 묶여 있다)까지 확인
3. **낙관적 업데이트 패턴**: 모든 데이터 변경은 즉시 UI 반영 → Supabase 동기화 → 실패 시 롤백
4. **Supabase 단일 경로**: 새 기능은 `supabaseService` 경유로만 구현 (Sheets 분기 추가 금지)
5. **IPC 구조 유지**: 렌더러에서 직접 Supabase 호출 금지, 반드시 IPC → 메인 → Supabase
6. **자동 업데이트 배포 원칙**: G드라이브에는 빌드 파일을 먼저 모두 올리고 `manifest.json`을 마지막에 갱신한다. 앱은 manifest를 보고 업데이트를 감지하므로, 반쯤 올라간 빌드가 최신으로 보이면 안 된다.
7. **호출자 검증은 서버 세션 토큰으로**: 개인·공유 권한이 있는 데이터(간트 등)의 RPC 는 호출자가 보내는 `p_actor_id` 같은 신원 주장을 믿지 않고, `app_login` 이 발급한 세션 토큰(`gantt_session_*` 래퍼 패턴)으로 신원을 확정한다. 새 테이블은 anon 직접 권한 없이 SECURITY DEFINER 래퍼로만 열고, 토큰은 main 프로세스 밖(renderer payload)으로 내보내지 않는다. `users` 조회는 명시 컬럼만 쓴다(`select *` 금지 — 비밀번호 컬럼 권한이 회수되면 통째로 실패). 원격 로그인 환경에서 토큰 없이 기억된 계정은 재로그인을 안내한다. 설계: `docs/superpowers/specs/2026-09-05-gantt-session-auth-design.md`.
8. **간트 삭제 후 버전 보존**: 비공개 `gantt_entity_revisions`와 preview revision 기록으로 복원 시 버전을 증가시킨다. 실행 취소 응답은 새 버전만 정규화하며 원격 내용 변경까지 승인하지 않는다. 배포 시 `20260905173804_gantt_revision_ledger.sql` 적용을 확인한다.
9. **새 로그인은 서버 전용**: v1.117.4부터 `app_login` 서버 결과만 인증 근거로 사용한다. 서버 불가·로그인 기능 누락·통신 예외 시 새 로그인을 보류하며 `users.dat`나 표시용 사용자 디렉터리로 인증을 대신하지 않는다. 기존 저장 데이터·토큰 복원 정책은 임의로 초기화하거나 변경하지 않는다.
10. **팀 할 일은 세션 토큰 래퍼 + 내용 없는 신호**: `comment_thread_todos`는 anon 직접 권한 없이 `comment_thread_todos_session_*` 래퍼로만 열고, 실시간은 내용 없는 `thread-todos-changed` 신호 → 재조회만 쓴다(publication 금지). preview는 `src/mocks/threadTodoPreviewStore.ts`(localStorage + Web Locks + BroadcastChannel)로 같은 규칙을 지킨다. 상세는 AGENTS.md '팀 할 일 경계'.
11. **RPC 충돌은 40001 로 내지 않는다**: '다른 사용자가 먼저 바꿈' 같은 판정은 `RAISE ... USING ERRCODE='PT409'`(서버 API 가 바로 HTTP 409 로 답함)로 낸다. `40001`(serialization_failure)을 내면 서버 API(PostgREST 14)가 같은 요청을 끝없이 다시 실행해 앱은 답을 못 받고 DB 는 계속 돈다(2026-11-16 BAE경 개발 DB 에서 9분에 약 530번). 앱은 충돌을 오류 번호가 아니라 글로 알아본다. 기존 함수는 `DEVLOG/migrations/2026-11-16-conflict-errcode-pt409.sql` 로 바꿨고, `tests/conflictErrcodeMigration.test.ts` 가 새 마이그레이션에 40001·40P01 이 들어오면 실패한다.

---

## 프로젝트 개요

Studio JBBJ 팀(~20명)이 에피소드별 BG/액팅 씬의 진행 상황을 실시간 추적하는 Electron 앱.
Supabase(PostgreSQL + Realtime)를 SSOT로 사용 (Google Sheets에서 전환 중). 여러 사용자가 동시에 앱을 열어두고 협업.

**동기화**: 체크박스 토글 → 로컬 즉시 반영(낙관적) → Supabase 저장 → 실패 시 롤백. 다른 사용자 변경은 Realtime WebSocket으로 즉시 수신 (~100ms). 주기적 '전부 다시 받기'는 놓친 알림용 안전망일 뿐이다(v1.142.1~, `src/utils/autoSyncScheduler.ts`): 본 창은 보이고 실시간이 붙어 있으면 10분·끊겼으면 1분·숨었으면(트레이·최소화·완전히 가려짐) 30분이고(v1.142.2), 숨은 동안 온 '전부 다시 받아야 하는 변경'은 미뤘다가 다시 보일 때 받는다. 한 번 받을 때 씬과 전체 메타데이터를 동시에 한 번씩만 읽는다(`readAllWithMetadata` — 씬 완료 기록·담당자별 진행·제목/메모를 모두 여기서 고른다). **씬·메타데이터는 메인 프로세스의 '바뀐 것만 받기' 캐시를 거친다(v1.144.0, `electron/incrementalRowCache.ts`)**: 처음만 전부, 그다음은 `updated_at` 이 최근인 행만(시계 차이 대비 10분 겹침) 받고, 서버 행 개수가 다르면(지운 행) 그때만 전부, 1시간마다·직접 새로고침(`force`) 때 전부 다시 받는다. 씬·메타를 고치는 길은 `updated_at` 을 반드시 갱신해야 한다(DB 트리거가 없다 — 빠뜨리면 다른 PC 가 최대 1시간 늦게 본다). 고정 간격 폴링이나 파트·씬·에피소드마다 한 건씩 읽는 조회를 다시 넣지 않는다(2026-10-02 DB 과부하 사고, 2026-10-20 하루 약 49만 건, 2026-10-21 서버 전송 한도 초과로 402 차단 — 매번 전부 받던 것이 원인). **댓글은 '전부 다시 받기'를 부르지 않는다(v1.145.0, `src/utils/commentRowCache.ts`)**: 댓글 행은 파트마다 한 벌만 캐시하고(진행 중 요청 합치기), 실시간 comments 이벤트·`comment-added/updated/deleted` 방송으로 받은 댓글은 캐시에 끼워 넣기·바꾸기·빼기만 한다. `data-change` 의 `comments` 는 무시하고, `bflow:comments-invalidated` 를 듣는 화면은 자기 시트·캐릭터 신호만 받는다(`isCommentsInvalidationRelevant`). **댓글 알림 '누가 받나'는 순수 함수 하나(v1.146.0, `src/utils/sceneCommentNotification.ts` `decideSceneCommentNotification`)**: 실시간 행·`comment-added`·`comment-updated`(수정으로 새로 넣은 @)·놓친 멘션 복원이 모두 `services/sceneCommentNotifier.ts` 를 거친다. 답글 상대·리테이크 요청자를 `mentions` 배열에 넣지 않는다(답글=`parent_comment_id`, 리테이크=`revision`). 슬랙은 `notifyMentionsForComment` 하나(직접 @ + 리테이크 요청자, 답글 상대는 보내지 않음). 알림 설정은 `resolveNotificationSettings`(`sceneAuto`·`retake`·`reaction`·`osNotification`)로만 읽는다. **받는 사람은 서버도 정한다(v1.149.0, PR 6)**: 댓글 저장·수정(`mentions`)·삭제 트리거가 `comment_notifications` 에 받는 사람별 줄을 만들고(`DEVLOG/migrations/2026-11-05-comment-notifications.sql`, 규칙의 TypeScript 짝 `src/shared/commentNotificationRecipients.ts` — 바꿀 땐 둘 다), 내용 없는 `comment-notifications-changed` 신호 → 본 창이 `comment_notifications_session_list` 로 내 줄만 읽는다(`src/utils/commentNotificationInbox.ts`). 실시간 판정은 그대로 두어 바로 뜨고, 서버 줄은 놓친 것을 채운다(같은 중복 키·알림 정체성이라 한 번만). 놓친 알림 모으기는 서버 줄이 있으면 내 줄 목록, 없으면(DB 적용 전) 예전 `fetchMissedMentions` 훑기. 트리거는 예외를 모두 삼킨다 — 알림 때문에 댓글 저장이 막히면 안 된다. 상세는 AGENTS.md '씬 댓글 알림 경계'.

---

## 경로

| 구분 | 경로 |
|------|------|
| 개발 | `C:\Bflow-BGonly` |
| 배포 | `G:\공유 드라이브\JBBJ 자료실\한솔이의 두근두근 실험실\Bflow-BGonly\` |
| 개인 설정 | `%APPDATA%\Bflow-BGonly\` (layout.json, preferences.json) |

**데이터**: 씬/에피소드/체크박스/메모/캘린더(공유·개인 일정/태그/알림) → Supabase (PostgreSQL, 캘린더는 렌더러 → IPC → 메인에서 권한 강제), 이미지 → Supabase Storage (`scene-images` 버킷, 800px/JPEG 80% 리사이즈 — 씬 그림 경로 `{EP}/{파트}/{부서}/{씬 번호}/` 의 씬 번호는 영문·숫자·-·_ 밖의 글자를 `.{UTF-8 16진수}.` 로 바꿔 적는다: 쿠키001 → `.ecbfa0ed82a4.001`. 저장소는 경로에 한글을 받지 않아(400 Invalid key) v1.150.1 까지 한글 씬의 그림이 늘 실패했다. 규칙은 `src/shared/sceneImageStoragePath.ts`, 사용자가 쓴 글자를 저장소 경로에 그대로 넣지 않는다), 리테이크 첨부 그림도 메인이 저장할 때 `revisions/{리테이크 id}/` 로 올리고 줄에는 주소만 담는다(v1.149.2~, `prepareRevisionImage` — data URL 을 `comp_revisions.image_url` 에 다시 담지 않는다. 옛 31장은 2026-11-05 옮김, 백업 `C:\Bflow-BGonly-storage-backup\2026-11-05-retake-images`. 저장소는 DB 가 가리키는 파일을 지우지 않으므로 줄을 먼저 지우고 파일을 지운다), 캐릭터 현황판 그림은 화면용(800px) 옆에 올린 파일 그대로를 `{이름}.orig` 로 함께 보관하고 '이미지 복사'는 그 원본을 쓴다(v1.134.1~, 주소 규칙은 `src/shared/characterImageOriginal.ts`), 레거시 Drive 이미지는 `drive-img://` 프로토콜로 표시만 유지, 위젯 레이아웃/개인 설정 → %APPDATA% 로컬 파일. 캐릭터 현황판 '최근 수정순'(v1.138.0~)은 `characters.updated_at` 을 쓰므로 카드 순서만 바뀐 UPDATE 는 수정 시각을 유지한다(`DEVLOG/migrations/2026-10-15-characters-updated-at-ignore-sort-order.sql` — 캐릭터 MVP 마이그레이션을 다시 돌리면 공용 트리거로 되돌아가니 이 파일도 다시 실행) 배경 도면의 저장 안 한 편집(v1.140.0~)은 메인 프로세스가 계정별 파일 %APPDATA%\Bflow-BGonly\background-map-kept.<계정 id>.json 에 쓴다(채널 background-kept:list·background-kept:put, 계정은 메인의 세션이 정하고 Supabase에 보내지 않는다 — AGENTS.md '배경 라이브러리 데이터 경계').

### 제약 사항

- **한글 경로 인코딩**: 배포 경로에 한글 포함 → Node.js `path` 모듈 사용, 경로 하드코딩 금지
- **동시 편집 충돌**: Last-Write-Wins 전략. Realtime으로 충돌 창 최소화 (~100ms 전파)

---

## 기술 스택

Electron + React 18 + TypeScript + Tailwind CSS + Zustand + react-grid-layout + @supabase/supabase-js + googleapis (이미지 전용)

### 디자인 토큰

```
배경: #0F1117 | 카드: #1A1D27 | 보더: #2D3041
텍스트: #E8E8EE | 텍스트 약: #8B8DA3 | 액센트: #6C5CE7

단계: LO=#74B9FF  완료=#A29BFE  검수=#FDCB6E  PNG=#00B894

모션: 빠름 120ms / 보통 180ms / 느림 260ms (--motion-fast/base/slow)
      곡선 --ease-out(.16,1,.3,1) · --ease-in · --ease-std · --ease-spring · --ease-snap
      JS 는 src/utils/motion.ts (motionPreset·transformPreset·animateEl)
```

**움직임 규칙 (v1.128.0)**: 움직임은 transform/opacity 중심(framer 는 transform 문자열 + `transitionEnd: { transform: 'none' }`), 반복·움직이는 요소에 backdrop-filter 금지, 레이아웃 속성·무한 paint 애니메이션 금지. 설정 '움직임: 최소'와 OS 동작 줄이기는 같게 처리하되 **정보를 알려 주는 표시는 정적 대체로 남긴다**(useMotionPref → { reduce, lite, level }). 갈래 CSS 에는 동작 줄이기(@media reduce) 규칙만 쓰면 빌드 때 `scripts/postcss-motion-minimal.cjs` 가 '최소' 짝을 만든다. '가볍게'·'최소'를 CSS 에서 고를 땐 html 의 존재 속성 `[data-motion-lite]`·`[data-motion-minimal]` 만 쓴다(값 비교 `[data-motion='…']` 선택자는 모든 요소의 스타일 계산을 무겁게 한다). 전역 전환 규칙은 `:where()` 로 특이도 0 — 컴포넌트 전환을 덮지 않게. 상세: tasks/lessons.md 2026-10-02·2026-10-03.

---

## 위젯 목록

| 위젯 ID | 이름 | 설명 |
|---------|------|------|
| overall-progress | 전체 진행률 | 원형 멀티컬러 진행률 |
| stage-bars | 단계별 진행률 | LO/완료/검수/PNG 바 차트 |
| assignee-cards | 담당자별 현황 | 담당자 카드 목록 |
| episode-summary | 에피소드 요약 | EP별 × 파트별 현황 |
| dept-comparison | 부서별 비교 | BG vs 액팅 비교 (통합 모드) |

---

## 워크플로우 규칙

1. **플랜 우선**: 비자명한 작업(3단계+)은 플랜 모드 진입. 틀어지면 STOP 후 재계획.
2. **서브에이전트 활용**: 리서치/탐색/병렬 분석은 서브에이전트에 위임. 메인 컨텍스트 깨끗하게 유지.
3. **자기개선**: 수정 받으면 `tasks/lessons.md`에 패턴 기록. 동일 실수 반복 방지.
4. **완료 전 검증**: 작동 증명 없이 완료 표시 금지. typecheck + 관련 테스트 + 빌드 + 동작 확인. **화면을 바꿨으면 앱과 같은 엔진으로 본다** — 앱은 Electron 33(Chromium 130)이고 PC 의 Chrome 은 훨씬 새 버전이라 같은 코드가 다르게 놓일 수 있다(`npm run preview:electron`, tasks/lessons.md 2026-10-06).
5. **자율 버그 수정**: 버그 리포트 받으면 지시 없이 바로 수정. 로그/오류 직접 추적.
6. **단순함 우선**: 최소한의 코드 영향. 과잉 설계 금지. 근본 원인 해결.

---

## Git 규칙

- **커밋 메시지**: 한글로 작성, 변경 내용 명확히 설명
- **Bflow 원본 레포**: **절대 수정 금지** (참고 전용)

---

## 자동 업데이트 원칙

- 팀원은 로컬 PC에 설치된 BFLOW 본체를 실행한다. G드라이브는 배포 창고 역할만 한다.
- 앱 시작 시 스플래시에서 업데이트 상태를 안내하고, 새 버전 준비는 최대 10초까지만 기다린다. 10초 안에 준비되지 않으면 현재 버전으로 먼저 진입한다.
- 앱 사용 중에는 5분 주기로 manifest를 다시 확인해 새 버전을 백그라운드로 받아두고, 좌하단 버전 버튼과 업데이트 모달에서 계속 표시한다.
- 실제 교체는 `지금 업데이트`를 누르거나 앱 종료 시 installer helper로 수행한다. 앱 폴더를 직접 rename/copy하지 말고, 로컬 `installer-pending\BFLOW-Setup.exe`를 실행해 갱신한다.
- installer helper는 현재 BFLOW 프로세스가 완전히 종료된 뒤 `BFLOW-Setup.exe /S`를 실행해야 한다. 앱이 살아있는 동안 installer를 시작하면 Windows 파일 잠금으로 실패할 수 있다.
- 앱 시작 자동 적용은 `.installer-attempted` 시작 확인 마커가 생긴 뒤에만 종료한다. helper 시작 확인 없이 앱을 닫으면 바로가기 실행이 계속 실패하는 루프가 생긴다.
- 좌하단 버전 버튼은 업데이트 유무와 무관하게 항상 업데이트 내역 모달을 연다. 모달은 열자마자 자동 확인하지 않고, 사용자가 `새로고침`을 눌렀을 때만 `update:check-now` IPC로 배포 manifest를 다시 확인한다. 새로고침 중에는 기존 표시 내용을 유지해 중간 상태 때문에 레이아웃이 흔들리지 않게 한다.
- 업데이트 내역 모달은 최신 몇 개 내역을 기본 표시하고, 과거 release note는 사용자가 펼쳐 볼 수 있어야 한다. `DEVLOG/update-notes.json` 항목을 누락하지 말 것.
- **update-notes.json 작성 톤 (한솔 결정)**: B flow 의 사용자는 비개발자 팀원이다. `summary` 와 `description` 둘 다 다음 룰을 따른다:
  - 기술 스택 용어 금지: `PostgREST`, `broadcast`, `Tailwind 토큰`, `dual-write`, `IPC`, `supabase-js`, `cache reload`, `state machine` 같은 단어는 절대 쓰지 않는다.
  - 비개발자가 "아 이게 이래서 이렇게 된거구나" 정도로 알 수 있게 **상황 + 영향 + 결과**를 풀어 쓴다. 예: "잠깐 인터넷이 불안한 사이 변경이 화면에 안 비치던 문제를 잡았어요" (X "PostgREST schema cache stale 대응").
  - 파일명·함수명·컬럼명·IPC 채널명·타입명 같은 식별자 노출 금지. 컴포넌트 이름조차 풀어 설명한다. 예: "확인 창" (O), "FeedbackRequestModal" (X).
  - 컴포넌트/모듈 경로 (`src/...`) 도 노출하지 않는다.
  - 시나리오로 설명한다: "X 상황이었는데 → Y 가 일어났고 → 이제 Z 로 동작해요". 1~3문장 안에 결말까지.
  - `tldr_for_users.md` 처럼 슬랙에 그대로 공유해도 어색하지 않은 톤이 기준. 한솔이 직접 팀에 안내할 때 그대로 쓸 수 있어야 한다.
  - 같은 룰을 PR 본문의 `📋 업데이트 요약` 섹션에도 적용한다 (상세 기술 설명 섹션은 개발자 톤 OK).
- 배포용 `manifest.json`은 `BFLOW-Setup.exe`가 있을 때만 생성한다. `--allow-missing-installer`는 개발용 `build:vite`에서만 사용한다.
- **휴가 연동 토큰은 배포 빌드에 항상 넣는다 (v1.128.1~)**: 값(`BFLOW_VACATION_TOKEN`)은 레포에 커밋하지 않고 메인 체크아웃의 `.env.local` 에만 둔다. `scripts/vacation-token.cjs` 가 환경변수 → 빌드 폴더 → 메인 체크아웃 순서로 찾으므로 워크트리 빌드에도 들어간다. `npm run build` 는 토큰이 없으면 첫 단계에서 멈추고, 묶음에 토큰이 없으면 `manifest.json` 을 만들지 않는다 — 이 확인을 끄거나 우회하지 말 것. 토큰 값은 로그·PR·문서에 적지 않는다.
- **앱 안에 빌드 산출물을 다시 담지 않는다 (v1.129.1~)**: 화면 묶음 폴더와 electron-builder 출력 폴더가 둘 다 `dist` 다. `package.json` `build.files` 의 `dist/**/*` 바로 뒤 `!dist/…` 제외 규칙 세 줄을 지우거나 순서를 바꾸지 말 것(런타임 한 벌이 앱 안에 더 들어가 설치 파일이 115MB → 192MB 로 커진다). 출력 폴더(`directories.output`)도 바꾸지 않는다. `generate-manifest.js` 는 앱의 화면 폴더에 다른 것이 섞이면 `manifest.json` 을 만들지 않는다.
- **배포 묶음이 개발 모드면 manifest 를 만들지 않는다 (v1.155.0~)**: 같이 그리는 화이트보드의 방 이름이 묶을 때의 모드로 갈린다(배포판은 `bflow-whiteboard-shared`, 개발 · 미리보기 실행은 뒤에 `-dev`). `NODE_ENV=development` 가 남은 셸에서 배포 빌드를 하면 배포판이 시험용 방에 붙어 팀이 둘로 갈리므로, `generate-manifest.js` 가 화면 묶음에서 개발 표지를 찾으면(`scripts/bundle-mode.cjs`) `manifest.json` 을 만들지 않는다 — 이 확인을 끄거나 우회하지 말 것. 표지로 쓰는 열쇠를 배포 모드에서도 읽게 고치면 정상 배포가 막힌다(AGENTS.md '화이트보드 같이 그리기 경계').
- 토스트가 떴다는 것만으로 업데이트 성공으로 판단하지 말고, 다음 실행 버전과 `swap.log`의 `[installer-main]`/`[installer]` 로그, `installer-pending` 정리 여부를 확인한다.
- 설치/적용 중에는 사용자가 상황을 알 수 있어야 한다. renderer는 `applying` 상태를 표시하고, 앱 종료 후 helper는 별도 진행 창을 띄운다.
- PowerShell helper를 TypeScript 백틱 문자열 안에 넣을 때 PowerShell 변수는 `$($name)` 형태로 쓴다. `${name}`은 JavaScript 보간으로 실행되어 helper 시작 전 `ReferenceError`를 만들 수 있다.

---

## 참조 문서

- **`CONTEXT.md`** — 세션 컨텍스트 가이드 (아키텍처, 파일 맵, 알려진 이슈, 스킬 활용법)
- **`ROADMAP.md`** — 전체 개발 로드맵 (Phase 0~9, 기능별 상세 스펙)
- **`DEVLOG/AUTO_UPDATE_OPERATIONS.md`** — 자동 업데이트 운영 기준 (현재 구현/배포 방식의 1차 기준)
- **`DEVLOG/DEPLOYMENT.md`** — 배포 가이드 (배포 목적/경로/방식, 한솔 워크플로우, 자동 업데이트 시스템)
- **`DEVLOG/auto-update-test-scenario.md`** — 자동 업데이트 E2E 테스트 체크리스트
- `tasks/lessons.md` — 과거 실수/패턴 기록 (세션 시작 시 검토)
- `DEVLOG/supabase-migration-plan.md` — Supabase 마이그레이션 상세 계획서
- `DEVLOG/supabase-init.sql` — Supabase DB 스키마 초기화 SQL
- `DEVLOG/migrations/` — 라이브 DB 적용된 SQL 마이그레이션 기록
- `BG_DASHBOARD_PLAN.md` — 초기 구현 계획서
- Bflow 원본 (`/home/user/Bflow`) — 패턴 참고만 (읽기 전용, 수정 금지)

---

## 문서 갱신 규칙

1. **ROADMAP.md**: 항목 착수/완료 시 상태 갱신
2. **CLAUDE.md**: 아키텍처 변경 시 업데이트
3. **package.json**: 기능 추가 → 마이너 버전, 버그 수정 → 패치 버전

---

*문서 버전: 2026-10-03*
*작성: Claude × 한솔 (Studio JBBJ)*
