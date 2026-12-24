/**
 * 사무실 무대 — 렌더러, 낮은 해상도 그림판, 카메라, 반복 그리기, 입력을 쥔다. 화면을 떠날 때 dispose() 한 번으로 전부 치운다.
 *
 * 한 장을 그리는 순서:
 *   1. 도트 세계(scene.world)를 낮은 해상도 그림판에 그린다(깊이 24비트).
 *   2. 화면에 선명한 층(scene.sharp, 보드)을 먼저 그린다.
 *   3. 그 위에 그림판을 정수 배로 뚝뚝 끊어 키워 덮는다. 보드 자리는 그림판에 구멍이 나 있어 선명한 층이 비친다.
 *   4. 책상 소품을 화면에 바로 그리고, 그 위에만 유리 · 가스를 한 번 더 덮는다(drawFine — 규칙은 render/officeDeskFine.ts). 소품이 없으면
 *      건너뛴다.
 *
 * 부하 규칙(설계 6.2): 창이 안 보이면 반복 그리기를 세운다. 움직이는 것이 없으면 다시 그리지 않는다.
 * 창이 보이지만 다른 프로그램에서 일하는 중이면 초당 15장으로 낮춘다.
 *
 * 입력을 받는 자리: 키는 window 의 keydown·keyup(onKeyDown·onKeyUp), 바닥 누르기는 캔버스의 pointerdown(onPointerDown).
 * 규칙(어떤 키를 받고 언제 무시하는지)은 domain/officeInput.ts 에 있다.
 *
 * 배치와 꾸미기 상태는 domain/officeDecoStore.ts 의 OfficeDecoStore 가 쥔다. 무대는 그것을 지켜보다가(watch) 바뀐 것만
 * 다시 짓고(syncDeco) 한 장 그린다. 꾸미기 모드에서는 마우스가 걷기 대신 가구를 놓고 고르고 끌거나, 바닥을 깔고 걷어 내거나,
 * 벽에 문·창문·보드를 붙인다. 꾸미는 동안에만 휠로 물러나 사무실 전체를 본다(onWheel).
 *
 * 벽 가림: 한 장마다 scene.stepWalls 에 내 자리와 카메라의 자리를 넘긴다 — 나를 가리는 가로 벽이 낮은 턱으로 내려간다.
 *
 * 시점: 기울기와 원근은 보는 사람이 고른다(setViewAngle). 미리 정한 시점을 고르면 그리는 시점(angle)이 고른 시점(angleGoal)으로
 * 부드럽게 옮겨 가고, 막대를 끄는 동안과 움직임 '최소'에서는 바로 붙는다. 옮겨 가는 동안에만 그리고, 끝나면 쉰다.
 * 누른 자리 읽기(floorPoint)와 화면 위의 자리(project)는 지금의 카메라를 그대로 쓰므로 어느 시점에서나 맞는다.
 *
 * 보는 방향: 90도씩 네 방향으로 돌려 본다(setViewTurn, 키는 Q · E — 규칙은 domain/officeTurn.ts). 카메라만 돌고 세계의 좌표는
 * 그대로다: 그리는 각도(yaw, 90도 = 1)가 고른 방향(yawGoal)으로 0.26초 동안 가고('최소'면 바로), 반을 넘는 순간 벽을 그 방향의
 * 것으로 다시 짓는다(buildTurn — 낮은 턱 · 내려가는 벽 · 보이는 보드가 방향마다 다르다). 이동 키는 화면 기준이고, 마우스로 보드 ·
 * 창문 · 벽을 가리키는 계산은 '화면에서 본 틀'로 옮겨서 한다(boardAimed · ventAimed · floorPoint 의 aim.turn).
 *
 * 마우스로 시점 조작(규칙은 domain/officeViewMouse.ts, 코드는 아래의 '마우스 시점' 묶음 한곳): 오른쪽 단추로 끌면 방향이 손을 따라 돌고
 * (위아래는 기울기) 손을 떼면 가장 가까운 네 방향에 가서 선다. 휠은 거리(꾸미는 동안에는 예전처럼 물러나기), 가운데 단추는 '처음으로'.
 * 끄는 동안의 어중간한 각도는 Q · E 로 돌 때와 같은 길(yaw)로 그린다 — 움직임 '최소'에서는 그리지 않고 90도씩 바로 넘어간다.
 *
 * 그림: 내 캐릭터와 직접 그린 그림은 domain/officeArtStore.ts 의 OfficeArtStore 가 쥔다. 무대는 그것을 지켜보다가(watch)
 * 바뀐 그림만 장면에 다시 올리고(onArt) 한 장 그린다 — 도트 편집기에서 점을 찍는 즉시 사무실에 보인다.
 *
 * 같이 있기(2단계): 나를 뺀 명단의 사람들은 setMembers 로, 내 계정 id 는 setMyId 로 받는다. 무대는 그 사람들의 책상을 각자의 자리(주인
 * 칸이 그 사람인 의자) 앞 책상에 올려 그린다 — 규칙은 domain/officeDeskTop.ts 의 officeOtherDeskViews, 코드는 syncOtherDesks. 받은 것이
 * 없으면 지금까지와 똑같은 화면이다.
 *
 * 다른 사람들: 세울 수 있는 사람(이름 · 그림)은 명단에서 오고, 누가 어디에 있는지는 통로의 소식(applyLive)으로 온다. 세우고 걷게 하고 머리
 * 위에 이름과 말풍선을 띄우는 일은 render/officePeople.ts 가 한 묶음으로 하고, 무대는 한 장마다 부르기만 한다(onFrame). 내가 하는 일이
 * 달라지면 onMove 로 알린다(domain/officeRemote.ts 의 OfficeMoveReporter). 무대는 통로를 모른다 — 받고 내보내는 것은 OfficeView 가 잇는다.
 * 움직이는 사람이 있는 동안에는 깨어 있고, 모두 서면 지금처럼 쉰다. 소식을 듣지 못하면 아무도 없는 사무실이다.
 *
 * 사람끼리 하는 일(인사 · 하이파이브 · 손잡기 · 들기 · 던지기): 계산은 domain/officePlay.ts 의 OfficePlay 가 하고, 무대는 아래의 '사람끼리 하는
 * 일' 묶음 한곳에서 잇는다 — F · 누르기 · 메뉴가 그것을 부르고, 한 장마다 진행시키고(stepPlay), 그 모습으로 그린다. 남이 나를 들었거나 손을
 * 이끌거나 내가 굴러가는 중이면(heldState) 걷기 계산과 움직임 소식을 멈추고 walker 를 놀이의 자리에 맞춘다: 카메라 · 방 · 공기 · 공간이 모두
 * walker 를 본다. 알릴 길(onDeed)이 없으면 아무 일도 하지 않는다 — 혼자 보는 사무실은 예전 그대로다.
 *
 * 보드와 내 자리: F·숫자키·보드 누르기가 무엇을 여는지는 domain/officeInteract.ts 가 정하고, 무대는 '열어 달라'고 알리기만 한다
 * (onOpenBoard·onOpenDesk — 패널을 띄우는 것은 OfficeView). 무엇이 열려 있는지는 setOpen 으로 듣고, 그동안에는 키를 받지 않는다.
 * 보드의 그림은 render/officeBoardPaint.ts 가 캔버스에 그린다. 내용이 바뀌면 setBoards 로 받아 그 판만 다시 그린다.
 *
 * 책상에 걸린 것과 책상 위 물건(v1.162.0): 클래스 맨 끝의 두 묶음에 있다 — '책상 하나의 창과 그 책상에 걸린 것'(모니터 낙서 · 쪽지 · 휴가
 * 팻말 · 남의 책상 누르기)과 '책상 위 물건 들기 · 던지기'. 책상마다 무엇을 올릴지는 topsOf 한곳에서 모은다. 아무것도 걸리지 않고 나간 물건이
 * 없으면 예전과 똑같은 화면이다.
 *
 * 고양이(v1.186.0): 하는 일은 모두 cat/ 에 있고(render/OfficeCat.ts 가 문이다), 무대는 물음에 답하고 때마다 부르기만 한다 — 클래스 맨 끝의
 * '고양이' 묶음. 옵션 cat 을 주지 않으면 한 줄도 돌지 않는다. 다른 것이 멈춰 있고 고양이만 움직이면 사무실을 다시 그리지 않고 마지막 그림판
 * 위에 화면만 다시 얹는다(onFrame 맨 앞의 가벼운 장 — 수조의 물고기와 같은 길).
 *
 * 방구와 환기: 가스의 계산은 domain/officeGas.ts 의 OfficeGas 가 한다(방 모양이 바뀌면 새로 만든다 — syncDeco). 무대는 한 장마다
 * 흐른 시간을 넘기고(tick), 그림을 옮기고(scene.syncGas), 내가 선 방의 공기가 달라지면 알린다(onAir — 화면 위의 공기 표시).
 * G 와 '방구' 단추는 fart(), 창문·테라스 문은 앞에서 F 또는 누르기(toggleVent). 가스만 남아 있을 때는 계산이 돈 장에만 다시 그린다
 * (초당 30장). 구름이 사라진 뒤에도 내가 선 방의 공기가 '상쾌함'이 될 때까지는 반복을 세우지 않는다 — 그리지는 않고 숫자만 줄여
 * 공기 표시를 따라가게 한다. 반복이 쉬던 동안 흐른 시간은 다음 장에서 한꺼번에 반영한다(gas.settle). 타이머는 쓰지 않는다.
 */
import {
  DepthTexture, Mesh, NearestFilter, OrthographicCamera, PerspectiveCamera, Plane, PlaneGeometry,
  Raycaster, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer,
} from 'three';
import { officeArtShape, officeBase64ToBytes, parseOfficeDeskArts } from '@/shared/officeArt';
import type { OfficeSavedArtPiece } from '@/shared/officeArt';
import { TerraceDeckDetails } from './terraceDeckDetails.ts';
import { TerraceLookoutCamera } from './terraceLookout.ts';
import { TerraceRainPass } from './TerraceRainPass.ts';
import { terraceWalkInput, terraceWalkPose, terraceWalkStart } from '../domain/officeTerraceWalk.ts';
import type { TerraceWalkView } from '../domain/officeTerraceWalk.ts';
import { OfficeTerrace, terraceBlit, terraceUniforms } from './OfficeTerrace.ts';
import { recordActivity } from '../domain/activityRecords.ts';
import { BaePlay } from './BaePlay.ts';
import { OFFICE_FLUSH, officeSinks, type OfficeSink } from '../domain/officeFlush.ts';
import { FreezeFx } from './FreezeFx.ts';
import { FLUSH_RATE, TRICK } from '../club/freezeGame.ts';
import type { Mark } from '../club/freezeGame.ts';
import type { OfficeFireGlow } from './officeFireGlow.ts';
import { OfficeFire } from './OfficeFire.ts';
import { officeFireGlowUniforms, setOfficeFireGlow } from './officeFireGlow.ts';
import type { OfficeFireSpot } from './OfficeFire.ts';
import { officeArtFromPalette, OFFICE_DEFAULT_PALETTES } from '../domain/officeSprite.ts';
import { BaeMotion } from './BaeMotion.ts';
import { officePlayClip } from '../domain/officeActs.ts';
import type { OfficeOnce } from '../domain/officeActs.ts';
import type { OfficeDoing } from '../domain/officeActsTurn.ts';
import { officeAnimation } from '../domain/officeAnimation.ts';
import { officeWear } from '../domain/officeWear.ts';
import { readOfficeRenderSettings, subscribeOfficeRenderSettings } from './officeRenderSettings.ts';
import { TerraceGpuTimer, TerraceLoad, TerracePacer } from './terracePerformance.ts';
import { readTerraceQuality, reportTerraceLevel, subscribeTerraceQuality } from './terraceQualitySetting.ts';
import { readWeather, subscribeWeather, terraceSkyAt } from './terraceWeather.ts';
import { buildCatLand } from '../cat/catLand.ts';
import type { CatDeskThing } from '../cat/catMess.ts';
import type { CatPlace } from '../cat/catPlan.ts';
import type { CatSky } from '../cat/render/catLight.ts';
import { OfficeCat } from '../cat/render/OfficeCat.ts';
import type { OfficeCatHome, OfficeCatState, OfficeCatTurn } from '../cat/render/OfficeCat.ts';
import { OfficeLighting } from './light/OfficeLighting.ts';
import type { OfficeLightHand, OfficeLightMode } from './light/OfficeLighting.ts';
import { OFFICE_HAND_ON, officeFacingAim, officeHandAim, officeHandAimVec, officeLightFxOn, officeLightLook, saveOfficeLightFx } from '../domain/officeLightSky.ts';
import { officeBoardNumber, officeBoardTitle } from '@/shared/officeBoards';
import type { OfficeCatTune } from '@/shared/officeCat';
import { OFFICE_DEED } from '@/shared/officeDeed';
import type { OfficeDeedAsk, OfficeLiveDeed, OfficeThingKey } from '@/shared/officeDeed';
import { OFFICE_TEXEL, parseOfficeMyDesk } from '@/shared/officeLayout';
import type { OfficeFacing, OfficeLayout, OfficeMyDeskItem, OfficeProp, OfficeSpawn, OfficeWallItem } from '@/shared/officeLayout';
import { officeKoreanDay } from '@/shared/officeLive';
import type { OfficeLiveEvent, OfficeLiveMove, OfficeMotionFrame } from '@/shared/officeLive';
import { OFFICE_OWNER_USER_ID } from '@/shared/officeTogether';
import type { OfficeLooseRow, OfficePersonDesk, OfficeTitle } from '@/shared/officeTogether';
import { officeArtFacesShown, officeDeskArtPixels } from '../domain/officeArtStore';
import type { OfficeArtChange, OfficeArtStore } from '../domain/officeArtStore';
import type { OfficeDecoStore } from '../domain/officeDecoStore';
import { officePartsBox, officePickProp } from '../domain/officeDeco';
import type { OfficeFloorPoint, OfficePlaceShape } from '../domain/officeDeco';
import { officeGuestArtKey, officeGuestProps } from '../domain/officeGuestDeco';
import type { OfficeGuestDecoRead } from '../domain/officeGuestDeco';
import type { OfficeDeskStore } from '../domain/officeDeskStore';
import {
  OFFICE_MYDESK_AWAY_NOTICE, officeDeskArtKey, officeDeskHit, officeDeskItem, officeDeskLooksSame, officeMyDeskFromSame, officeMyDeskView, officeOtherDeskViews, officeOtherDesksFromSame,
  officePersonDeskSame, officePropsWithDesks,
} from '../domain/officeDeskTop';
import type { OfficeDeskPerson, OfficeMyDeskFrom, OfficeMyDeskView, OfficeOtherDeskView, OfficeOtherDesksFrom } from '../domain/officeDeskTop';
import { isOfficeDummy, officeDummyName, officeDummyPerson } from '../domain/officeDummies';
import type { OfficeDummyWorld } from '../domain/officeDummies';
import { officeRoomsSameShape } from '../domain/officeFloorArt';
import { officeArtOfKey, officeFurniture, officeNearestOpenSeat, officePropOption, officePropPoint, officePropRect, officePropSize, officePropTop, officeSeats } from '../domain/officeFurniture';
import type { OfficeSeat } from '../domain/officeFurniture';
import type { OfficePixels } from '../domain/officePixels';
import { readBackgroundActivityState, subscribeBackgroundActivity } from '@/utils/backgroundActivity';
import { createFrameLoop } from '@/utils/frameLoop';
import type { FrameInfo, FrameLoop } from '@/utils/frameLoop';
import {
  OFFICE_DOT_SCALE_MAX, OFFICE_VIEW_DEFAULT, easeOfficeFocus, easeOfficeNear, easeOfficeViewAngle, officeCameraFocus, officeCameraPose, officeDeviceDotScale, officeDotScale,
  officeExpandBounds, officeLowResView, officeNearRange, officeNearStep, officeNearView, officeScreenPoint, officeTerraceLift, terraceZoomSpan, officeViewAngle, officeViewFits, officeViewSame, parseOfficeNear,
} from '../domain/officeCamera';
import type { OfficeBounds, OfficeEye, OfficeViewAngle } from '../domain/officeCamera';
import { officeFocusShowing } from '../domain/officeCamera';
import { officeCellWalkable, officeHits, officeRoomAt, officeSameRoom, officeSegmentHits, officeStandSpot } from '../domain/officeGrid';
import type { OfficeGrid } from '../domain/officeGrid';
import { OFFICE_COUGH_AT, OFFICE_FART_AMOUNT, OFFICE_FART_COOLDOWN, OFFICE_GAS_DEFAULT_COLOR, OfficeGas, officeFart, parseOfficeFart } from '../domain/officeGas';
import type { OfficeAir } from '../domain/officeGas';
import { OFFICE_SMOKE, OFFICE_SMOKE_ME, OfficeSmokers } from '../domain/officeSmoke';
import { OFFICE_SEAT_REACH, OfficeFocusPick, isOfficeChatKey, isOfficeJumpKey, isOfficeMoveCode, isOfficeShortcutChord, isOfficeTextEntry, officeDrawPace, officeEditPress, officeKeyDirection, officeKeyOwner, officeModalOpen, officeNudgeKey, officePickPerson, officeTurnKey } from '../domain/officeInput';
import type { OfficeDrawPace } from '../domain/officeInput';
import {
  OFFICE_NUMBER_REST, officeActKey, officeBoardAimed, officeBoardFaceZ, officeBoardInReach, officeDoorAimed, officeFAction, officeFOpensWindow, officeFPrompt, officeNearerOnWall, officeNumberKey, officePlayNoteText,
  officeQuickBoard, officeQuickTarget, officeVentAimed, officeVentInReach, officeVentName, officeWalkedThroughLeft,
} from '../domain/officeInteract';
import type { OfficeFAction, OfficeOpenKind, OfficeQuickTarget } from '../domain/officeInteract';
import { OFFICE_CLICK_REACH, OFFICE_RUN_SPEED, OFFICE_WALK_SPEED, createOfficeWalker, officeFacingFrom, officeWalkerBusy, rerouteOfficeWalker, sendOfficeWalker, walkOffice } from '../domain/officeMove';
import type { OfficeWalker } from '../domain/officeMove';
import { officeSeatLabels, officeSeatLabelsFor, officeSeatLabelsLeave, officeSeatLabelsMoved, officeSeatLabelsSat, officeTerraceTags } from '../domain/officeNames';
import type { OfficeSeatLabel } from '../domain/officeNames';
import { OfficeChairGame } from '../domain/officeChairGame';
import { OFFICE_PLAY, OfficePlay } from '../domain/officePlay';
import type { OfficePlayPerson, OfficePose } from '../domain/officePlayTypes';
import { FreezeIce } from '../club/freezeIce';
import { freezeStarts } from '../club/freezeGame';
import { closestClubSeat, clubTaken, nearestFreeClubTable, officeClubTables, planClubSeats, temporaryClubTable, withClubTable } from '../domain/officeClubSeats';
import type { ClubSeatPlayer, ClubTable } from '../domain/officeClubSeats';
import { OfficeMoveReporter, officeBoost } from '../domain/officeRemote';
import { officeWallItemRun } from '../domain/officeRooms';
import type { OfficeAim } from '../domain/officeRooms';
import { officeDoorTop } from '../domain/officeWallSkins';
import {
  OFFICE_PORTAL_TWIN, officeNearestFreeShown, officeOffRail, officePortalInReach, officePortals, officeSpaceBounds, officeSpaceDoorBeside, officeSpaceDoorNear, officeSpaceDoors, officeSpaceName, officeSpaceOfRoom,
  officeSpaceAt, officeSpaceOutdoor, officeSpaceShown, officeSpaces, officeWallLooksShown,
} from '../domain/officeSpaces';
import type { OfficePortal, OfficeSpaceDoor, OfficeSpaces } from '../domain/officeSpaces';
import { OFFICE_SPOT_REACH } from '../domain/officeSpot';
import type { OfficeDeskSpot, OfficeDeskThing } from '../domain/officeSpot';
import type { OfficeArt } from '../domain/officeSprite';
import { OFFICE_THINGS, OfficeThings, officeThingHand, officeThingId, officeThingOf } from '../domain/officeThings';
import { officeTitleSame } from '../domain/officeTitles';
import type { OfficeRecordBadge } from '../domain/officeRecordBadge';
import { OFFICE_TURN_SECONDS, officeTurn, officeTurnAim, officeTurnEye, officeTurnFacing, officeTurnFacingBack, officeTurnPoint, officeTurnPointBack, officeTurnWallItem, officeTurnedRoom } from '../domain/officeTurn';
import type { OfficeTurn, OfficeTurnedRoom } from '../domain/officeTurn';
import { OFFICE_VIEW_MENU_MS, officeViewDrag, officeViewDragEnd, officeViewDragTurn, officeViewMouseFree, officeViewWheelStep } from '../domain/officeViewMouse';
import { OFFICE_FLAT_FOV_DEG, OFFICE_GROUND_MARGIN, OfficeScene } from './OfficeScene';
import type { OfficeBoardKind, OfficeDeskTop, OfficePerson } from './OfficeScene';
import { EMPTY_OFFICE_BOARDS, createOfficeBoardFace, paintOfficeBoardFace } from './officeBoardPaint';
import type { OfficeBoardContent, OfficeBoardFace } from './officeBoardPaint';
import { OFFICE_OUTPUT_COLOR_SPACE, officeColor } from './officeColor';
import { OFFICE_FINE_LAYER, OFFICE_FINE_MARK, OFFICE_OVER_LAYER } from './officeDeskFine';
import type { ClubInvite } from '../club/clubInvite';
import { OFFICE_HOP_SECONDS, OfficePeople, officeHeadUp, officeHopLift } from './officePeople';
import { officeAquaria, officeAquariumAimed, officeAquariumNear, officeFacesAquarium, officeGlassGaze, officeThroughGlass, type AquariumStand } from '../domain/officeAquarium';
import type { Visitor } from '../../habitat/aquarium/visitors';
import type { Swimmer } from '../../habitat/aquarium/model.ts';
import { OfficeTankGlass } from '../domain/officeTankGlass.ts';
import type { OfficeShownPerson } from './officePeople';
import { officeNextPaper } from './officeSpotMesh';
import { OfficeSeatLabels } from './officeSeatLabels';

/** 방구 불에 튀어 오를 때 머리 위에 뜨는 말(실험실과 같다). */
const OFFICE_HOT_LINES = ['앗 뜨거!', '으악!', '내 머리!', '뜨뜨뜨', '살려줘~'] as const;

/**
 * 테라스(바깥)에 나가 있을 때 그림판을 비우는 바탕색(하늘색 한 가지). 바탕일 뿐이다: 테라스를 보는 동안 바깥 풍경(하늘 · 원경 · 거리 —
 * terraceView.ts 의 실제 서교동 360° 풍경과 OfficeTerrace.ts 의 거리)이 날씨를 켜 두었으면 늘, 껐으면 장외 비행 중에만 그 위를
 * 덮는다(draw 의 exterior). 이 색만 보이는 것은 바깥 풍경을 그리지 않는 때다.
 */
const OFFICE_SKY = '#a9d8ec';
/** 다른 공간으로 가는 문에 대고 이만큼(초) 걸으면 F 를 누르지 않아도 지나간다. */
const OFFICE_WAY_PUSH_SECONDS = 0.22;
/** 그 문 앞의 이 거리(칸) 안에서 문 쪽으로 걸을 때만 센다. */
const OFFICE_WAY_PUSH_REACH = 0.85;

/** 보는 쪽으로 한 칸. 소파 · 벤치에서 일어날 때 그 앞에 선다. */
const OFFICE_FACING_STEP: Readonly<Record<OfficeFacing, { x: number; z: number }>> = { U: { x: 0, z: -1 }, D: { x: 0, z: 1 }, L: { x: -1, z: 0 }, R: { x: 1, z: 0 } };

/** 화면 위의 네모(브라우저 좌표). 패널이 여기서부터 커진다. */
export interface OfficeScreenRect { x: number; y: number; w: number; h: number }

/** 열어 달라는 보드. */
export interface OfficeBoardTarget {
  /** 벽붙이의 id. */
  id: string;
  kind: OfficeBoardKind;
  /** 보드 번호(화이트보드 1번 = 기존 공유 화이트보드). id 에서 읽지 못하면 null. */
  number: number | null;
  title: string;
}

/** 사무실을 같이 보는 한 사람(나는 넣지 않는다). */
export interface OfficeMember {
  id: string;
  name: string;
  /** 그 사람이 책상에 해 둔 것(받은 그대로). 아직 없으면 null. */
  desk: OfficePersonDesk | null;
  /** 그 사람이 그린 캐릭터. 아직 안 그렸으면 null — 계정마다 정해진 기본 캐릭터다(officeDefaultPaletteFor). */
  avatar: OfficeArt | null;
  /** 이름 앞에 붙는 칭호. 없으면 null. */
  title?: OfficeTitle | null;
  /** 계정에 '장난 받지 않기'를 켜 두었다(v1.170.0). 앱만 켜 둔 동안 그 사람의 의자를 끌지 못한다 — 사무실을 보는 동안은 통로의 표시를 따른다. */
  noPrank?: true;
}

/** 사람에게 하는 일의 메뉴: 누구에게(계정 id · 이름 · 칭호), 할 수 있는 것(차례 그대로), 지금 가리키는 것의 차례. */
export interface OfficeActMenuState { u: string; name: string; title?: OfficeTitle | null; acts: readonly OfficeDeedAsk[]; at: number }

/** 사람에게 닿는 거리(칸)와, 열어 둔 메뉴가 닫히는 거리. */
const OFFICE_ACT_REACH = OFFICE_PLAY.reach, OFFICE_ACT_LEAVE = OFFICE_PLAY.menuReach;
/** 놀이의 자리가 한 장에 이만큼(칸) 넘게 옮겨지면(나를 든 사람이 다른 공간으로 가는 문을 지났다) 카메라도 바로 건너간다. */
const OFFICE_HELD_LEAP = 3;
/** 들린 채 버둥거릴 때 몸이 흔들리는 각(라디안, 내 화면에서만). */
const OFFICE_KICK_SWAY = 0.1;

/** 바닥의 물건을 이만큼 가까이(칸) 가리키면 그것이다. */
const OFFICE_THING_AIM = 0.3;
const OFFICE_THING_FAR = '거기까지 갈 수 없어요';

/** 기본 시점에서 바닥이 누운 정도(카메라의 위쪽이 바닥에 눕는 만큼): 고양이의 그림자를 이것과 견주어 누인다. */
const OFFICE_CAT_FLAT = Math.sin(OFFICE_VIEW_DEFAULT.tilt * Math.PI / 180);

/** 책상 위에 올릴 것 한 벌로 옮긴다(높이는 그 책상의 윗면). */
const deskTopOf = (view: OfficeMyDeskView): OfficeDeskTop => ({ id: view.desk.id, y: officeFurniture(view.desk.kind)?.top?.y ?? 0, items: view.items });

/** 내 손전등의 쪽을 알리는 가장 짧은 간격(ms). 조명 효과가 무겁다고 보는 한 장의 간격(ms — 약 22장/초 아래). */
const OFFICE_HAND_GAP_MS = 400, OFFICE_LIGHT_SLOW_MS = 45;

/** 사무실 불(v1.172.0)의 지금(단추가 그린다). */
export interface OfficeLightsState {
  /** 실내 불이 꺼져 있다(같이 있는 모두의 것). */
  dark: boolean;
  /** 이 PC 에서 조명 효과(그림자 · 손전등 빛)를 본다. */
  fx: boolean;
  /** 지금 실내를 보고 있다(테라스 · 꾸미기가 아니다). */
  indoor: boolean;
  /** 내 손전등이 켜져 있다(불이 꺼졌을 때. 지금은 손전등을 꺼 두어 늘 거짓이다 — OFFICE_HAND_ON). */
  hand: boolean;
}

export interface OfficeStageOptions {
  terracePreview?: boolean;
  onFirstPerson?: (active: boolean) => void;
  onOpenAquarium?: (standId?: string) => void;
  /** 화면 안에 수조가 한 대라도 있을 때만 물고기 소식을 받는다. */
  onAquariumVisible?: (visible: boolean) => void;
  /** 배치와 꾸미기 상태. 무대는 읽고 지켜보기만 한다(마우스로 한 일은 이 store 의 함수로 넘긴다). */
  deco: OfficeDecoStore;
  /** 내 캐릭터 그림과 직접 그린 그림. 무대는 읽고 지켜보기만 한다. */
  art: OfficeArtStore;
  /** 내 책상에 내가 해 둔 것(소품과 모니터 수). 무대는 읽고 지켜보기만 한다. 없으면 책상 위에 아무것도 올리지 않는다. */
  desk?: OfficeDeskStore;
  /** 내 책상 꾸미기 패널을 열어 달라(내 책상을 눌렀다 · 오른쪽 위의 단추). */
  onOpenMyDesk?: () => void;
  /** 설정 '움직임: 최소' 또는 OS 동작 줄이기. 카메라 이동을 바로 끝난 모습으로 바꾼다(걷는 모습은 정보라서 남긴다). */
  reduceMotion: boolean;
  /** 처음 그릴 시점(기울기와 원근). 없으면 기본 시점. 뒤에 바꿀 때는 setViewAngle. */
  viewAngle?: OfficeViewAngle;
  /** 처음 그릴 방향(오른쪽으로 90도씩 돌린 횟수). 없으면 돌리지 않은 방향. 뒤에 바꿀 때는 setViewTurn. */
  viewTurn?: OfficeTurn;
  /** 처음 그릴 거리(기본에서 가까이 + · 멀리 - 간 단계). 없으면 기본 거리. 뒤에 바꿀 때는 setViewNear. */
  viewNear?: number;
  /** 키(Q · E)로 보는 방향을 돌렸다. 고른 방향을 알린다(패널의 표시와 저장). */
  onViewTurn?: (turn: OfficeTurn) => void;
  /**
   * 마우스로 시점을 바꿨다(오른쪽 단추로 끌기 · 휠 — 시점 패널의 거리 단추도 이 길로 온다). 고른 시점 · 방향 · 거리를 알린다(패널의
   * 표시와 저장). held 면 아직 끄는 중이다 — 표시만 따라가고, 저장은 손을 뗀 뒤(held 가 거짓인 알림)에 한다.
   */
  onViewMouse?: (angle: OfficeViewAngle, turn: OfficeTurn, near: number, held: boolean) => void;
  /**
   * 이 화면에서 실제로 먹는 거리가 달라졌다: 고른 거리를 갈 수 있는 끝으로 자른 값이다(그 끝은 창의 크기와 모니터에 따라 다르다).
   * 처음 그릴 때 한 번 알리고, 그 뒤로는 달라질 때만 알린다. 시점 패널에 적는 글이 쓴다 — 저장하는 것은 고른 거리다.
   */
  onViewNear?: (near: number) => void;
  /** 무대에서 가운데 단추를 눌렀다: 시점을 처음으로 돌려 달라(시점 패널의 '처음으로'와 같은 길). */
  onViewReset?: () => void;
  /** 그래픽 연결이 끊겨 더 그릴 수 없게 됐을 때. */
  onContextLost: () => void;
  /** F 로 할 수 있는 일이 바뀌었다(화면 아래 한 줄 안내). 없으면 ''. */
  onPrompt?: (text: string) => void;
  /** 보드를 열어 달라(앞에서 F · 보드 누르기 · 숫자키). from 은 그 보드가 화면에 보이는 자리. */
  onOpenBoard?: (board: OfficeBoardTarget, from: OfficeScreenRect | null) => void;
  /** 내 자리 화면을 열어 달라(내 자리에 앉아 F · 사무실을 열면 내 자리 화면부터). from 은 내 캐릭터가 화면에 보이는 자리. */
  onOpenDesk?: (from: OfficeScreenRect | null) => void;
  /** 책상 하나의 창을 열어 달라(person 은 그 책상의 주인). 없으면 남의 책상은 눌리지 않는다. */
  onOpenSpot?: (person: string) => void;
  /** 물건의 자리가 정해졌다: 서버에 적는다(null 이면 제자리). 내가 놓은 것만. */
  onLoose?: (of: OfficeThingKey, at: { x: number; z: number } | null) => void;
  /** 밖에 나가 있는 물건이나 내가 든 것이 달라졌다(창과 내 책상 패널이 다시 그린다). */
  onThings?: () => void;
  /** 열려 있는 것을 닫아 달라(보드 패널이 열린 채로 F). */
  onClose?: () => void;
  /** 한 줄 알림(그 보드가 벽에 없어요 등). */
  onNotice?: (text: string) => void;
  /** 사무실의 주인이 꾸미는 중에 손님이 놓은 그림을 골랐다 · 고른 것을 풀었다(null). 없으면 손님의 것은 눌리지 않는다(v1.164.0). */
  onGuestPick?: (pick: { person: string; item: string } | null) => void;
  /** 고른 손님의 그림을 치워 달라(Delete). */
  onGuestRemove?: (pick: { person: string; item: string }) => void;
  /** 내가 서 있는 방의 공기가 달라졌다(단계, 환기 중인지, 화면이 뿌예지는 정도). */
  onAir?: (air: OfficeAir) => void;
  /** 내가 담배를 물었다(true) · 껐거나 다 피웠다(false). */
  onSmoke?: (on: boolean) => void;
  /** 내가 서 있는 방이 바뀌었다(방의 순서. 바닥 밖이면 -1). 방을 다시 지은 뒤에도 한 번 알린다 — 제목 아래의 방 이름이 듣는다. */
  onRoom?: (roomIndex: number) => void;
  /** 처음 설 자리(손님이 들어오는 자리 — domain/officeRemote.ts 의 officeEntrySpot). 없으면 배치의 시작 자리. */
  enterAt?: OfficeSpawn;
  /** 내가 하는 일이 달라졌다(방향을 바꿨다 · 저기로 간다 · 섰다 · 앉았다 · 문을 지났다). 서 있거나 벽에 대고 걷는 동안에는 부르지 않는다. */
  onMove?: (move: OfficeLiveMove) => void;
  /** 내가 한 번 하는 일(방구를 뀌었다 · 창문을 여닫았다 · 새로 온 사람에게 지금 열린 창문들을 알린다 · 장난). 같이 보는 사람들의 화면에도 일어나게 알린다. 주지 않으면 사람끼리 하는 일이 없다. */
  onDeed?: (deed: OfficeLiveDeed) => void;
  onMotion?: (frame: OfficeMotionFrame) => void;
  /** 사무실 불(v1.172.0)의 지금 — 꺼졌나 · 이 PC 의 조명 효과 · 내가 실내에 있나 · 내 손전등. 달라질 때만. */
  onLights?: (state: OfficeLightsState) => void;
  /**
   * Enter: 채팅 칸을 열어 달라. 주지 않으면 Enter 를 건드리지 않는다. false 를 돌려주면(같이 있기가 꺼져 있다) 주지 않은 것과 같다 —
   * 무대를 새로 만들지 않고도 켜고 끌 수 있게.
   */
  onChatKey?: () => boolean | void;
  /** 장난을 받는지(손잡기 · 들기 · 던져진 사람에게 밀리기). 없으면 받는다. 뒤에 바꿀 때는 setPlays. */
  plays?: boolean;
  /** 사람에게 하는 일의 메뉴가 열렸다 · 달라졌다 · 닫혔다(null). 키는 무대가 받고, 누르기는 act 로 돌려준다(ui/OfficeActMenu.tsx). */
  onActMenu?: (menu: OfficeActMenuState | null) => void;
  /** 그 메뉴를 놓을 자리(무대 안의 점 — 상대의 머리 곁). 카메라나 상대가 움직여 달라졌을 때만. */
  onActAt?: (at: { x: number; y: number }) => void;
  /** 말한 사람이 지금 화면에 보이지 않는다(화면 밖 · 다른 공간 · 무대에 없음): 말풍선 대신 다른 데에 적어 달라. 내 말에는 부르지 않는다. */
  onSpeechAway?: (userId: string, text: string) => void;
  /** 사무실의 고양이가 무대 밖에서 얻는 것(시계 · 기억 · 서버 · 이름표 — cat/useOfficeCat.tsx). 없으면 고양이도 없다. */
  cat?: OfficeCatHome;
  /** 내 이름. 내 자리의 이름표는 따로 적지 않으면 이 이름이다. */
  userName?: string;
  /** 걸어 다니는 동안에도 자리 이름표를 보일지(꾸미는 동안에는 늘 보인다). 뒤에 바꿀 때는 setSeatNames. */
  seatNames?: boolean;
  /** 처음부터 있는 명단의 사람들과 내 계정 id. 뒤에 바꿀 때는 setMembers · setMyId. 없으면 혼자 보는 사무실이다. */
  members?: readonly OfficeMember[];
  myId?: string;
  /** 이름 앞에 붙는 자유 접두사와 그 위에 다는 도전과제 칭호. 둘 중 하나만 있어도 내 이름표가 뜬다. */
  myTitle?: OfficeTitle | null;
  myBadge?: OfficeRecordBadge | null;
  /** 계정 id 의 이름(팀원 목록에서). 명단 밖의 사람도 의자의 주인일 수 있어 따로 묻는다. 모르는 계정이면 null — 그 자리에는 이름표가 없다. */
  nameOf?: (userId: string) => string | null | undefined;
}

/** 점검용 손잡이(개발 실행에서만 window.__bflowOffice 로 열린다). */
export interface OfficeDevHandle {
  stats(): {
    draws: number; scale: number; lowWidth: number; lowHeight: number; deviceWidth: number; deviceHeight: number; depthBits: number;
    me: { x: number; z: number; dir: OfficeFacing; moving: boolean }; busy: boolean; pace: OfficeDrawPace;
    geometries: number; textures: number; live: number;
    /** 놓인 가구 수, 앉아 있는지, 꾸미기 모드인지, F 안내 글. */
    props: number; seated: boolean; editing: boolean; prompt: string;
    aquarium: { placed: number; visible: boolean; fish: number; custom: number; updates: number; fine: boolean; reused: number; litReused: number; fps: number };
    /** 방의 수, 내려가 있는 가로 벽의 수, 휠로 물러난 단계와 그때의 축소 배수. */
    rooms: number; wallsDown: number; zoom: number; minify: number;
    /** 문짝마다 얼마나 열려 있는지(0 닫힘 ~ 1 다 열림). */
    doors: number[];
    /** 직접 그린 그림의 수, 내 캐릭터를 고친 적이 있는지. */
    arts: number; avatarCustom: boolean;
    /** 열려 있는 것(보드 패널·내 자리 화면), 그려 둔 보드의 수. */
    open: OfficeOpenKind | null; boards: number;
    /** 공지 게시판의 판에 그린 것: 상태, 메모지 수, 새 메모 수. */
    notice: { status: string; notes: number; fresh: number };
    /**
     * 가스: 격자 계산이 도는지와 계산하는 칸 수, 내가 선 방의 공기(단계·퍼센트·환기 중), 열려 있는 창문·테라스 문,
     * 계산 한 번에 걸린 시간의 평균(ms)과 그 횟수, 내 발밑의 농도, 내 방구 색.
     */
    gas: { live: boolean; cells: number; level: number; pct: number; venting: boolean; open: string[]; stepMs: number; steps: number; here: number; color: string };
    /** 담배: 내가 피우는 중인지, 피우는 남들, 내가 선 방의 공기에서 담배 연기가 절반을 넘는지. */
    smoke: { mine: boolean; others: string[]; air: boolean };
    /** 방구 점화(v1.173.0): 지금 타는 가스 칸, 이 화면에서 지금까지 탄 가스 칸, 켜져 있는 라이터. */
    fire: { burning: number; burnt: number; lighters: number };
    /** 지금 그리는 시점(기울기 · 원근)과, 고른 시점으로 옮겨 가는 중인지. */
    angle: { tilt: number; fov: number; moving: boolean };
    /** 보는 방향: 고른 방향, 벽을 지어 둔 방향, 지금 그리는 각도(90도 = 1), 돌아가는 중인지. */
    turn: { turn: OfficeTurn; built: OfficeTurn; yaw: number; moving: boolean };
    /** 거리: 고른 단계와, 새 거리로 옮겨 가는 중인지. */
    near: { near: number; moving: boolean };
    /** 방마다 깔려 있는 바닥 그림의 이름표(바탕색 | 무늬 | 둘째 색 | 크기 | 그림), 가구가 쥔 색 · 그림 재질의 수. */
    floors: string[]; paints: number;
    /** 마지막 한 장의 그리는 부름 수(도트 세계 + 선명한 층 + 화면에 옮기기)와, 한 장을 그리는 데 든 시간의 평균(ms). */
    calls: number; drawMs: number; seeThrough: boolean;
    /** 고른 가구의 수, 화면에 그린 고른 표시 네모의 수, 캔버스에 걸린 커서. */
    picked: number; pickMarks: number; cursor: string;
    /** 내가 서 있는 방(순서, 바닥 밖이면 -1)과, 지금 보이는 자리 이름표의 글자들. */
    room: number; seatLabels: string[];
    /**
     * 공간(실내 · 테라스): 공간의 수, 내가 있는 공간, 지금 보이는 공간(꾸미는 중이면 null = 모두), 다른 공간으로 가는 문의 수,
     * 공간마다의 묶음 수 · 켜진 수 · 가구 수 · 보이는 가구 수, 방을 통째로 다시 지은 횟수(공간만 바뀔 때는 늘지 않는다).
     */
    space: { count: number; here: number; view: number | null; ways: number; parts: number; shown: number; props: number; propsShown: number; builds: number };
    /** 내 책상: 그 가구의 id(없으면 null), 보이는 모니터 수, 올려 둔 소품의 수와 장면에 지어 둔 소품의 수. */
    myDesk: { id: string | null; screens: number; items: number; built: number };
    /** 나를 뺀 명단: 사람 수, 그 사람들의 책상(누구의 것이 어느 가구에 · 모니터 수 · 지어 둔 소품의 수), 받아 둔 그린 소품의 수. */
    members: { count: number; desks: { person: string; id: string; screens: number; built: number }[]; arts: number };
    /** 지금 무대에 세운 다른 사람들: 걷는 모습인지 앉은 모습인지, 그린 자리, 움직이는 중인지, 앉은 자리, 보이는지, 떠 있는 이름, 말풍선. */
    people: ReturnType<OfficePeople['stats']>;
    /** 사람끼리 하는 일: 내가 하는 중인 것과 그 상대, 내 모습(놀이 중이 아니면 null), 열린 메뉴. */
    play: { state: string; who: string | null; pose: OfficePose | null; menu: OfficeActMenuState | null };
  };
  /** 바닥의 (x, z) 를 누른 것처럼 걸어가게 한다. */
  walkTo(x: number, z: number): boolean;
  /** 사람을 바로 옮겨 놓는다. */
  place(x: number, z: number, dir: OfficeFacing): void;
  /** 바닥의 (x, z) 가 화면의 어디인지(브라우저 좌표). 진짜 마우스로 그 자리를 누를 때 쓴다. y 를 주면 그 높이의 점(벽에 붙은 것). */
  toClient(x: number, z: number, y?: number): { x: number; y: number } | null;
  /** 꾸미기 상태를 쥔 곳. */
  deco: OfficeDecoStore;
  /** 내 캐릭터 그림과 직접 그린 그림을 쥔 곳. */
  art: OfficeArtStore;
  /** 내 책상에 해 둔 것을 쥔 곳(없으면 null)과, 내 책상 패널을 여는 길(단추를 누른 것처럼). */
  desk: OfficeDeskStore | null;
  myDesk(): boolean;
  /** 명단의 사람들을 넣어 본다(무대의 setMembers 그대로). */
  setMembers(members: readonly OfficeMember[]): void;
  /** 통로의 소식 · 남의 말을 넣어 본다(무대의 applyLive · sayOf 그대로). */
  applyLive(event: OfficeLiveEvent): void;
  sayOf(userId: string, text: string): void;
  /** 휠을 n 칸 굴린 것처럼 물러나거나(+) 다가간다(-). 꾸미기 모드에서만 먹는다. */
  zoomBy(steps: number): void;
  /** 벽 가림 처리를 끄고 켠다(전후 비교용). */
  setWallDrop(on: boolean): void;
  /** 벽 너머로 비춰 보이기를 끄고 켠다(끄면 고치기 전의 그림). */
  setSeeThrough(on: boolean): void;
  /** 그 보드(벽붙이 id)가 화면의 어디에 보이는지(브라우저 좌표). 진짜 마우스로 보드를 누를 때 쓴다. */
  boardRect(id: string): OfficeScreenRect | null;
  /** 숫자키·가장자리 단추처럼 바로 연다(desk 는 숫자키 · 단추가 없다 — 내 자리 화면부터의 길). */
  quick(target: OfficeQuickTarget): boolean;
  /** G 를 누른 것처럼 방구를 뀐다. */
  fart(): boolean;
  /** C 를 누른 것처럼 담배를 물거나 끈다. */
  smoke(): boolean;
  /** L 을 누른 것처럼 라이터를 켠다. */
  lighter(): boolean;
  /** 그 창문·테라스 문(벽붙이 id)을 여닫는다. */
  toggleVent(id: string): boolean;
  /** 다른 공간으로 가는 문 앞에서 F 를 누른 것처럼 지나간다. 닿는 문이 없으면 false. */
  passWay(): boolean;
  /** 책상에 걸린 것 · 오늘 휴가인 사람 · 나가 있는 물건을 넣어 보고, 남의 자리에 앉고, 물건을 집고 부른다(무대의 같은 이름 그대로). */
  setSpots(spots: ReadonlyMap<string, OfficeDeskSpot> | null): void;
  setLeave(leave: ReadonlyMap<string, string>): void;
  sitAt(person: string): boolean;
  setLoose(rows: readonly OfficeLooseRow[] | null, may: boolean): void;
  thingsOn(person: string): readonly OfficeDeskThing[];
  grabThing(id: string): void;
  callThing(id: string): void;
  /** 책상을 떠나 있는 물건들의 지금 자리(장면에 놓인 그대로). */
  looseItems(): ReturnType<OfficeScene['looseItems']>;
  /** 보는 방향을 고른다(패널의 단추를 누른 것처럼 — 표시와 저장도 따라간다). instant 면 돌아가는 움직임 없이 바로. */
  turnTo(turn: number, instant?: boolean): void;
  /** 고양이의 지금(없으면 null)과, 고양이만 움직여 화면만 다시 얹은 횟수. */
  cat(): (ReturnType<OfficeCat['peek']> & { reused: number }) | null;
  /** 고양이에게 시켜 본다: 쓰다듬기 · 안기 · 내려놓기 · 선물 받기, 이 종류(m)의 우당탕탕. */
  catDo(what: 'pet' | 'lift' | 'down' | 'gift' | 'riot' | 'fling', m?: number): boolean;
}

declare global {
  interface Window {
    __bflowOffice?: OfficeDevHandle;
    /** 마지막으로 치운 무대가 남긴 것(전부 0 이어야 한다). */
    __bflowOfficeLeft?: { geometries: number; textures: number; live: number };
  }
}

/** minify: 1배 도트에서 더 물러났을 때 같은 그림판에 몇 배 넓은 범위를 담는지(평소 1). */
interface StageView { scale: number; minify: number; lowW: number; lowH: number; offsetX: number; offsetY: number }

/** 휠을 이만큼 굴리면 한 단계다(보통 마우스의 한 칸이 100). */
const WHEEL_STEP = 60;
/** 남의 방구는 한 사람마다 이 시간에 한 번까지만 듣는다(ms). */
const OFFICE_HEARD_FART_MS = 500;
/** 통로에 붙고 이만큼은 '새로 온 사람'을 가리지 않는다(ms): 먼저 와 있던 사람들이 하나씩 보이기 시작하는 동안이다. */
const OFFICE_NEWCOMER_MS = 3000;

/** 사람끼리 하는 일이 없는 한 장. */
const NO_PLAY: { busy: boolean; changed: boolean } = { busy: false, changed: false };

/** 방구 가속의 빠르기 단계(domain/officeRemote.ts 의 officeBoost). 0.45초에 다섯 칸쯤 간다. */
const ICE_DASH_BOOST = 3;
/** 얼음땡 정전의 빛: 술래의 라이터 · 내 발밑(setOfficeFireGlow 가 officeColor 로 바꾼다). */
const ICE_TORCH = 0xffb35a, ICE_GLEAM = 0x9fc4ff;

let liveStages = 0;

export class OfficeStage {
  private iceSelf: OfficePose | null = null;
  private icePoses = new Map<string, OfficePose>();
  private iceBlocks: FreezeIce | null = null;
  private iceIndex = -1;
  /** 유령인 내가 떠 있는 높이(걷기는 그대로다). */
  private iceFloat = 0;
  /**
   * 게임방(v1.170.0 — 한솔 결정 13): clubOpen 은 게임방이 열려 있는 동안(clubSit → clubExit), clubActive 는 게임방이 화면을 덮어 무대가 키 ·
   * 누르기를 받지 않는 동안이다(접어 둔 '파티 구함'이면 꺼져 사무실을 돌아다닌다). 탁자에 앉는 것은 보드 · 카드게임이 실제로 시작된
   * 참가자뿐이고(clubSeated), 앉기 전 자리(clubHome)로 판이 끝나거나 방을 나가면 돌아간다. clubPick 은 F · 누르기로 고른 탁자(방을 만들 때 실린다).
   */
  private clubOpen=false;
  private clubActive=false;
  private clubPick=0;
  private clubSeated:string|null=null;
  private clubHome:{x:number;z:number;dir:OfficeFacing;seat:string|null}|null=null;
  private clubBots=0;
  private clubTables:ClubTable[]=[];
  private temporaryTable:OfficeProp|null=null;
  private temporaryShown=false;
  private clubEditing=false;
  private clubRoom:{key:number;players:readonly (ClubSeatPlayer & {name?:string})[];mine:number}|null=null;
  setBoardPlayers(labels:ReadonlyMap<string,string>, invites:ReadonlyMap<string,ClubInvite>, join:(invite:ClubInvite)=>void){
    this.people?.setBoardPlayers(labels,this.nameOf(this.myId)??'',invites,join);
    this.stir();
  }
  private iceActive=false;
  private iceActors=new Map<number,OfficePerson>();
  iceStarts(count:number){return freezeStarts(this.grid,count)}
  setFreezePlayers(ids: readonly string[]) {
    this.people?.setFreezePlayers(ids);
    this.wake();
  }
  /** door 는 처음 서는 자리(변기가 하나뿐일 때 솟아나는 곳), sinks 는 실내의 변기들. */
  iceWorld() {
    if (this.disposed || !this.iceActive) return null;
    const { spawn, props } = this.deco.getState().deco.layout;
    if (this.iceProps !== props) {
      this.iceProps = props;
      this.iceSinks = officeSinks(props).filter((s) => !officeSpaceOutdoor(officeSpaceAt(this.grid, this.spaces, (s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2)));
    }
    return { grid: this.grid, walker: this.walker, sinks: this.iceSinks, door: spawn, reduce: this.reduce };
  }
  // ─── 얼음땡의 기믹(v1.177.0 — 규칙은 club/freezeGame.ts, 언제 무엇을 켤지는 FreezeRun) ───
  private iceProps: readonly OfficeProp[] | null = null;
  private iceSinks: ReturnType<typeof officeSinks> = [];
  private iceFx: FreezeFx | null = null;
  /** 방구 가속이 끝나는 때(performance.now 의 ms). 이 동안은 키를 놓아도 보던 쪽으로 튀어 나간다. */
  private iceDash = 0;
  /** 술래가 콜록거린다: 달리지 못한다(걷기 소식의 r 도 빠지므로 남의 화면도 같은 빠르기로 그린다). */
  private iceSlow = false;
  private iceDark = false;
  private iceGlow: OfficeFireGlow[] = [];
  private readonly iceGhosts = new Set<OfficePerson>();
  /** 내 캐릭터가 뿡 하고 튀어 나간다. */
  iceRush(): void {
    if (!this.iceActive) return;
    this.iceDash = performance.now() + TRICK.dash;
    this.walker.path.length = 0; this.walker.goal = null;
    this.wake();
  }
  /** 물이 튄다: 변기로 빨려 드는 물(out 이 거짓)이거나 솟아나는 물. late 는 그 장면이 이미 지나온 시간(ms). */
  icePour(at: { x: number; z: number }, out: boolean, late = 0): void {
    const sink = out ? undefined : this.iceSinks.find((s) => at.x > s.x0 && at.x < s.x1 && at.z > s.z0 && at.z < s.z1);
    this.lab?.pour(at, sink?.id ?? '', FLUSH_RATE, (out ? OFFICE_FLUSH.burp : 0) + late / 1000 * FLUSH_RATE);
  }
  /** 장마다: 바닥의 구름, 술래의 콜록, 정전(hunter 는 불을 든 술래의 자리, me 는 술래가 아닌 내 자리). now 는 판의 시각. */
  iceEffects(marks: readonly Mark[], now: number, slow: boolean, dark: boolean, hunter: { x: number; z: number; dir: OfficeFacing }, me: { x: number; z: number } | null): void {
    const scene = this.scene;
    if (!scene || !this.iceActive) return;
    this.iceSlow = slow;
    if (this.iceDark !== dark) { this.iceDark = dark; this.mustDraw = true; }
    this.iceGlow = [];
    let torch: { x: number; z: number } | null = null;
    if (dark) {
      const step = OFFICE_FACING_STEP[hunter.dir], flick = this.reduce ? 1 : .9 + .1 * Math.sin(now / 34) * Math.sin(now / 59 + 1.3);
      torch = { x: hunter.x + step.x * .42, z: hunter.z + step.z * .42 };
      this.iceGlow.push({ x: torch.x, y: 1.05, z: torch.z, color: ICE_TORCH, strength: 2 * flick, reach: 5 });
      // 도망자는 제 발밑만 겨우 보인다 — 어디로 뛰는지는 알 수 있게.
      if (me) this.iceGlow.push({ x: me.x, y: .9, z: me.z, color: ICE_GLEAM, strength: .5, reach: 1.9 });
    }
    if (!marks.length && !torch && !this.iceFx) return;
    this.iceFx ??= new FreezeFx(scene.world);
    if (this.iceFx.draw(marks, now, torch, (x, z) => scene.spaceShows(x, z), this.reduce)) this.mustDraw = true;
  }
  iceStart(index:number, ids:readonly string[]){
    const spots=this.iceStarts(ids.length);
    if(!spots?.[index])return null;
    this.clubBots=0; this.clubRoom=null; this.people?.setClubBots([]); this.icePeers([]);
    this.clubActive=false;this.iceActive=true;this.iceIndex=index;
    this.people?.setIceMatch([...ids,this.myId]);
    this.iceBlocks = new FreezeIce();
    // 던져져 날아가는 중이거나 변기 · 장외에 있던 사람도 출발 자리에서 시작한다. 남겨 두면 판 도중에 돌아온 자리로 옮겨진다.
    if(this.heldState())this.play?.clear();
    this.lab?.returnToRoom();
    this.standUp();this.syncClubSeats();this.quitPlay();this.dropKeys();this.lab?.stop();
    Object.assign(this.walker,{...spots[index],dir:'D',moving:false,walkT:0,path:[],goal:null});
    this.snapCamera=true;this.mustTell=true;this.host.focus({preventScroll:true});this.wake();
    return spots;
  }
  iceMoves() { return this.people?.present() ?? []; }
  iceLabel(x:number,z:number,lift=0){return this.scene?.spaceShows(x,z)?this.project(x,lift,z,1.72):null}
  icePeers(peers:readonly (OfficePose & {index:number;id:string;frozen:boolean;blocked:boolean;ghost?:boolean;small?:number;gone?:boolean})[]){
    const scene=this.scene;if(!scene||this.disposed)return;
    this.icePoses.clear();
    for(const [index,actor] of this.iceActors)if(!peers.some(p=>p.index===index&&!this.people?.hasMember(p.id))){
      scene.removePerson(actor);this.iceActors.delete(index);
    }
    for(const peer of peers){
      const person = peer.index===this.iceIndex ? this.me : this.people?.smokingActor(peer.id) ?? this.iceActors.get(peer.index);
      if (person && !!peer.ghost !== this.iceGhosts.has(person)) {
        scene.ghostPerson(person, !!peer.ghost);
        if (peer.ghost) this.iceGhosts.add(person); else this.iceGhosts.delete(person);
      }
      this.iceBlocks?.show(scene.actors, peer.index, peer.frozen, peer.x, peer.z, peer.lift, peer.roll, this.reduce, this.camera);
      if(peer.index===this.iceIndex){
        if(peer.blocked || this.iceSelf){
          if(!this.iceSelf || !peer.blocked){ this.dropKeys(); this.mustTell=true; }
          Object.assign(this.walker,{x:peer.x,z:peer.z,dir:peer.dir,moving:false,walkT:0,goal:null});
          this.walker.path.length=0;
          this.iceSelf=peer.blocked?peer:null;
        }
        this.iceFloat=peer.ghost?peer.lift:0;
        continue;
      }
      if(this.people?.hasMember(peer.id)){
        this.icePoses.set(peer.id,peer);
        continue;
      }
      // 연습 상대나 명단에 없는 시험 계정만 별도로 만든다.
      let actor=this.iceActors.get(peer.index);
      if(!actor){actor=scene.addPerson(officeArtFromPalette(OFFICE_DEFAULT_PALETTES[(peer.index||OFFICE_DEFAULT_PALETTES.length-1)%OFFICE_DEFAULT_PALETTES.length]),false);this.iceActors.set(peer.index,actor)}
      scene.placePerson(actor,peer,false,peer.lift,peer.roll);
    }
    this.wake();
  }
  iceStop(){
    // 변기 장면이나 들린 채로 판이 끝나면 걸을 수 없는 칸에 서 있을 수 있다. 곁의 빈칸으로 내려선다.
    const {x,z}=this.walker;
    if(this.iceSelf&&!officeCellWalkable(this.grid,Math.floor(x),Math.floor(z))){
      const spot=officeNearestFreeShown(this.grid,this.spaces,0,x,z);
      if(spot)Object.assign(this.walker,spot);
    }
    this.iceSelf=null; this.iceIndex=-1; this.iceActive=false;
    for (const person of this.iceGhosts) this.scene?.ghostPerson(person, false);
    this.iceGhosts.clear();
    this.iceFx?.dispose(); this.iceFx=null;
    this.iceDash=0; this.iceSlow=false; this.iceDark=false; this.iceGlow=[]; this.iceFloat=0; this.iceProps=null;
    this.people?.setIceMatch([]);
    this.iceBlocks?.dispose(); this.iceBlocks=null;
    this.icePeers([]); this.dropKeys(); this.mustTell=true; this.wake();
  }
  private aquaria: AquariumStand[] = [];
  private tankGlass: OfficeTankGlass | null = null;
  private tankRate: number | null = null;
  private tankFish = 0;
  private tankCustom = 0;
  private tankUpdates = 0;
  private tankFine = false;
  private tankReused = 0;
  private tankLitReused = 0;
  private tankLast = -Infinity;

  /** 저장소가 보낸 물고기만 쓴다. 비어 있으면 마지막 그림 한 장을 지운 뒤 쉰다. */
  setAquariumFish(fish: readonly Swimmer[]): void {
    if (this.disposed || this.lost || (!fish.length && !this.tankFish)) return;
    this.tankGlass ??= new OfficeTankGlass();
    this.tankGlass.setFish(fish);
    this.tankFish = fish.length;
    this.tankCustom = fish.filter(f => f.art).length;
    this.tankLast = -Infinity;
    if (this.tankRate) this.stir();
  }

  private setTankRate(rate: number): void {
    const previous = this.tankRate;
    if (rate === previous) return;
    this.tankRate = rate;
    if (previous === null || !!previous !== !!rate) {
      this.tankLast = -Infinity;
      this.options.onAquariumVisible?.(rate > 0);
    }
  }

  private tankMoving(): boolean {
    return !!this.tankRate && this.tankFish > 0 && !this.reduce;
  }

  private paintTank(now: number): boolean {
    if (!this.tankGlass || !this.tankRate || !this.scene) return false;
    // 움직임 최소는 새 명단이 왔을 때 한 장. 60Hz에서 4장 또는 8장마다 그릴 때 시각 반올림을 허용한다.
    if (this.tankLast !== -Infinity && (this.reduce || now - this.tankLast < 1000 / this.tankRate - 1)) return false;
    this.tankLast = now;
    const { front, side } = this.tankGlass.paint(now);
    if (!this.tankFish) this.tankGlass = null;
    if (!this.scene.writeAquarium(front, side)) return false;
    this.tankUpdates++;
    return true;
  }

  private tankAimed(aim: OfficeAim) {
    if (!this.options.onOpenAquarium || this.photo) return;
    return officeAquariumAimed(this.aquaria, aim, stand => !!this.scene?.spaceShows(stand.x, stand.z));
  }

  /** 메뉴에서는 가까운 수조를 고른다. 가구가 없는 사무실에서도 같은 수조를 열 수 있다. */
  openAquarium(standId?: string): boolean {
    if (!this.options.onOpenAquarium || this.disposed || this.lost || this.open || this.photo || this.deco.getState().edit.on
      || this.iceActive || this.clubActive || this.lab?.down || this.lab?.flying) return false;
    const chosen = standId ?? officeAquariumNear(this.aquaria, this.grid, this.walker)?.id ?? this.aquaria[0]?.id;
    this.options.onOpenAquarium(chosen);
    return true;
  }

  /** 고른 가구가 치워졌다면 다른 수조 앞 사람으로 바꿔 보여 주지 않는다. */
  aquariumVisitors(id?: string): Visitor[] {
    if (this.disposed || !this.me || !id) return [];
    const tank = this.aquaria.find(t => t.id === id);
    if (!tank) return [];
    const visitors: Visitor[] = [], side = officeGlassGaze(tank, this.builtTurn);
    for (const { motion, ...person } of this.people?.aquariumWalkers() ?? []) {
      const visitor = officeThroughGlass(this.grid, tank, person, this.builtTurn);
      if (visitor) visitors.push({ ...visitor, stayVisible: true, look: () => motion?.through(visitor.frame, side) ?? null });
    }
    if (!this.seatId) {
      const { x, y, z } = this.me.mesh.position;
      const reflection = officeThroughGlass(this.grid, tank, {
        x, z, lift: y, art: this.art.getState().avatar, frame: this.me.frame, userId: this.myId || undefined,
      }, this.builtTurn);
      if (reflection) visitors.push({ ...reflection, look: (face) => this.motion?.through(reflection.frame, face) ?? null });
    }
    return visitors;
  }

  private gameTable(aim:OfficeAim){
    return this.clubTables.find(({prop})=>{
      if(prop===this.temporaryTable&&!this.temporaryShown)return false;
      const r=officePropRect(prop);if(!r)return false;
      if(!this.scene?.spaceShows((r.x0+r.x1)/2,(r.z0+r.z1)/2))return false;
      const ray=aim.ray;
      const t=ray&&Math.abs(ray.dy)>.0001?(.82-ray.oy)/ray.dy:0;
      const x=ray&&t>0?ray.ox+ray.dx*t:aim.x,z=ray&&t>0?ray.oz+ray.dz*t:aim.z;
      return x>=r.x0&&x<=r.x1&&z>=r.z0&&z<=r.z1;
    })?.prop;
  }
  /** 방을 만들 때 싣는 탁자: F · 누르기로 연 탁자(위쪽 메뉴로 열었으면 0 — 판을 시작할 때 clubNearTable 로 고른다). */
  clubTable(){
    return this.clubPick;
  }
  /** 판을 시작할 때 쓸 탁자(위쪽 메뉴로 연 방): 아무도 앉지 않은 탁자 가운데 내게서 가장 가까운 것. 탁자가 없으면 0. */
  clubNearTable(){
    const busy=new Set([...(this.people?.seatsTaken().keys()??[]),...(this.people?.clubOccupants()??[]).map(o=>o.seat)]);
    return nearestFreeClubTable(this.clubTables,this.walker,busy);
  }
  private nearbyClubTable(){
    const visible=this.clubTables.filter(({prop})=>prop!==this.temporaryTable||this.temporaryShown);
    const near=visible.filter(t=>t.seats.some(s=>this.scene?.spaceShows(s.x,s.z)&&officeSameRoom(this.grid,this.walker,s)));
    const seat=closestClubSeat(near,this.walker,new Set(this.people?.seatsTaken().keys()),1.45);
    return seat?near.find(t=>t.seats.includes(seat))?.prop:undefined;
  }
  /** 무대가 게임판 뒤에서 쉬더라도 실제 착석·기립을 기존 이동 통로에 바로 알린다. */
  private publishClubSeat(){
    this.snapCamera=true;
    this.options.onMove?.(this.liveSpot());
    this.wake();
  }
  /**
   * 지금 게임 자리(clubSit)에 앉을 수 없는 까닭 한 줄. 앉을 수 있으면 ''. 안내는 부르는 쪽(OfficeView 의 '게임' 단추 · 머리 위 '참가')만 띄운다 —
   * clubSit 은 조용히 거절한다: F 의 차례(officeFAction)가 그 거절에 기대어 다음 일(기구에서 내리기 등)로 넘어간다.
   */
  clubBlocked():string{
    const lab=this.lab, held=this.heldState();
    if(!lab||this.disposed)return '지금은 게임을 열 수 없어요.';
    if(this.deco.getState().edit.on)return '꾸미기를 끝낸 뒤에 게임을 열 수 있어요.';
    if(this.open)return '열려 있는 창을 닫은 뒤에 게임을 열 수 있어요.';
    if(lab.flying)return '사무실로 돌아온 뒤에 게임을 열 수 있어요.';
    if(lab.occupied)return '운동 기구에서 내려온 뒤에 게임을 열 수 있어요.';
    if(this.iceActive)return '얼음땡이 끝난 뒤에 게임을 열 수 있어요.';
    if(held==='carried')return '들려 있는 동안에는 게임을 열 수 없어요.';
    if(held==='led')return '손을 잡고 있는 동안에는 게임을 열 수 없어요.';
    if(lab.down||held==='tumble')return '일어난 뒤에 게임을 열 수 있어요.';
    return '';
  }
  /**
   * 게임방을 연다(F · 누르기 · '게임' 단추 · 머리 위 '참가'). 캐릭터는 그 자리에 그대로 있다 — 탁자에 앉는 것은 판이 실제로 시작될 때다(clubHold).
   * table 은 F · 누르기로 고른 탁자(방을 만들 때 실린다). 이미 열려 있으면(접어 둔 '파티 구함') 다시 펼 뿐이다.
   */
  clubSit(table?:OfficeProp){
    if(!this.lab||this.lab.held||this.deco.getState().edit.on||this.open||this.iceActive||this.heldState())return false;
    this.lab.stop();this.dropKeys();this.clubOpen=true;this.clubActive=true;
    this.walker.path=[];this.walker.goal=null;this.walker.moving=false;
    this.clubPick=table?this.clubTables.find(t=>t.prop.id===table.id)?.key??0:0;
    window.dispatchEvent(new Event('bae:club'));this.wake();return true;
  }
  /** 게임방이 화면을 덮는가(덮는 동안 무대는 키 · 누르기를 받지 않는다). 접어 둔 대기실(파티 구함)이면 끄고 사무실을 돌아다닌다. */
  clubCover(on:boolean){
    if(!this.clubOpen||this.disposed||this.clubActive===on)return;
    this.clubActive=on;
    if(on){this.dropKeys();this.walker.path=[];this.walker.goal=null;this.walker.moving=false;}
    this.wake();
  }
  /** 화면을 다 덮고 스스로 그리는 게임(미친놈들 아케이드)이 떠 있는 동안 사무실을 그리지 않는다. 창이 가려졌을 때와 같은 길이다(applyPace). */
  clubRest(on:boolean){this.clubResting=on;this.applyPace();}
  private clubResting=false;
  /** 판이 시작된 보드 · 카드게임의 참가자를 탁자에 앉힌다. 명단이 비면(대기 · 구경 · 결과 · 얼음땡) 게임 때문에 앉은 자리에서 일어나 앉기 전 자리로 간다. */
  clubHold(key=0,players:readonly (ClubSeatPlayer & {name?:string})[]=[],mine?:number){
    if(!this.lab||this.disposed||!this.clubOpen)return;
    if(this.iceActive)this.iceStop();
    this.clubRoom=players.length?{key,players,mine:mine??players.findIndex(p=>p.id===this.myId)}:null;
    this.syncClubSeats();
  }
  clubGuests(practiceCount:number){
    if(!this.clubOpen||!this.scene||this.disposed)return;
    this.clubBots=practiceCount;
    this.syncClubSeats();
  }
  /** 게임 때문에 앉은 자리에서 일어나 앉기 전 자리로: 그 의자가 비어 있으면 다시 앉고, 아니면 서 있던 곳(막혔으면 일어선 곳)이다. */
  private clubGoHome(){
    const home=this.clubHome, seated=this.clubSeated;
    this.clubHome=null;this.clubSeated=null;this.clubWait=false;
    if(!seated||this.seatId!==seated)return;
    this.standUp();
    const chair=home?.seat?this.seatOf(home.seat):null;
    if(chair&&!this.people?.seatsTaken().has(chair.id))this.sit(chair);
    else if(home&&!officeHits(this.grid,home.x,home.z))Object.assign(this.walker,{x:home.x,z:home.z,dir:home.dir,moving:false,walkT:0,path:[],goal:null});
    this.publishClubSeat();
  }
  /** 앉아야 하는데 지금은 앉을 수 없어(넘어짐 · 날아감 · 들림 · 꾸미기) 기다리는 중 — 반복 그리기가 다시 해 본다. */
  private clubWait=false;
  private syncClubSeats(){
    if(!this.scene||this.disposed)return;
    const occupants=this.people?.clubOccupants()??[], room=this.clubRoom;
    if(this.clubOpen||this.clubSeated){
      const taken=clubTaken(occupants,this.myId,this.seatId);
      const roster=room?.players??[];
      const plan=planClubSeats(this.clubTables,room?.key??0,roster,occupants,this.myId,this.seatId);
      const seat=room?plan.get(roster[room.mine]?.id):undefined;
      this.clubWait=false;
      if(seat&&seat.id!==this.seatId){
        if(this.deco.getState().edit.on||this.heldState()||this.lab?.down||this.lab?.flying)this.clubWait=true;
        else{
          if(!this.clubSeated)this.clubHome={x:this.walker.x,z:this.walker.z,dir:this.walker.dir,seat:this.seatId};
          this.lab?.stop();this.sit(seat);this.clubSeated=seat.id;
          this.publishClubSeat();
        }
      }else if(!seat&&this.clubSeated)this.clubGoHome();
      const bots=roster.filter(p=>p.bot).slice(0,this.clubBots);
      this.people?.setClubBots(bots.flatMap((bot,i)=>{
        const s=plan.get(bot.id);
        return !s||taken.has(s.id)?[]:[{id:bot.id,name:bot.name??'연습 상대 '+(i+1),x:s.x,z:s.z,dir:s.face??'D'}];
      }));
      this.stir();
    }
    // 임시 탁자는 누군가 앉아 있는 동안만 보인다. 다른 PC는 일반 좌석 소식만으로 같은 탁자를 그린다.
    const loan=this.temporaryTable;
    if(!loan)return;
    const shown=!this.deco.getState().edit.on&&(!!this.seatId?.startsWith(loan.id+'#')||occupants.some(o=>o.seat.startsWith(loan.id+'#')));
    if(shown===this.temporaryShown)return;
    this.temporaryShown=shown;
    const grid=this.deco.getGrid();
    this.grid=shown?withClubTable(grid,loan):grid;
    if(!this.seatId)rerouteOfficeWalker(this.walker,this.grid);
    this.people?.reroute();
    this.applyProps();this.wake();
  }
  clubExit(){
    if(!this.clubOpen&&!this.clubActive&&!this.iceActive&&!this.clubSeated)return;
    this.clubOpen=false;this.clubActive=false;this.clubBots=0;this.clubRoom=null;this.clubPick=0;this.people?.setClubBots([]);
    if(this.iceActive)this.iceStop();
    // 게임 때문에 앉았으면 일어나 앉기 전 자리로(syncClubSeats). 원래 앉아 있던 내 자리 · 소파에서는 일어나지 않는다.
    this.syncClubSeats();this.publishClubSeat();
    this.host.focus({preventScroll:true});this.wake();
  }
  private lab:BaePlay|null=null;
  private motion:BaeMotion|null=null;
  /** 내 동작을 시작한다(Ctrl+1~4). 어항 화면에서도 부른다. 할 수 없으면 그 까닭을 돌려준다. */
  playMotion(slot:number):string|null{
    const seated=!!this.seatId;
    if(this.iceActive)return '얼음땡이 끝난 뒤에 다시 눌러 주세요.';
    if(!this.motion||this.lab?.held||this.play?.mine().state!=='none')return '하던 동작을 마친 뒤 다시 눌러 주세요.';
    if(!this.motion.trigger(slot,seated)){
      if(!seated)return '내 캐릭터 → 동작 애니메이션에서 동작 '+slot+' 사용을 켜세요.';
      return officeAnimation.drawn(officePlayClip(slot,true))?'내 캐릭터 → 동작 애니메이션에서 앉아서 '+slot+' 사용을 켜세요.'
        :'앉아서 하는 동작 '+slot+(slot%2?'을':'를')+' 아직 그리지 않았어요.';
    }
    if(seated)return null;
    this.dropKeys();this.walker.path=[];this.walker.goal=null;this.walker.moving=false;this.walker.walkT=0;
    return null;
  }
  private startMotion(slot:number){
    const why=this.playMotion(slot);
    if(why)this.options.onNotice?.(why);
  }
  /** 표정을 짓는다(Alt+1~9, Alt+0 은 기본). 어항 화면에서도 부른다. 아직 만들지 않은 번호면 그 까닭을 돌려준다. 걷거나 앉은 채로도 된다. */
  playFace(n:number):string|null{
    return !officeWear.getState().ready||officeWear.pickFace(n)!==null?null:'표정 '+n+(n===2||n===4||n===5||n===9?'는':'은')+' 아직 없어요. 내 캐릭터 → 표정 · 모자에서 만들 수 있어요.';
  }
  /** 첫째 모자 · 후드를 쓰고 벗는다(H). 누르는 순간 바뀌고, 그린 동작이 있으면 그 위에 돈다(render/BaeMotion.ts). */
  private wearHat():void{
    if(officeWear.getState().ready&&!officeWear.toggle())this.options.onNotice?.('쓰고 벗을 것이 아직 없어요. 내 캐릭터 → 표정 · 모자에서 만들 수 있어요.');
  }
  private shotYaw=0;
  /**
   * 사진 모드인 동안(ui/BaePhoto.tsx 가 켜고 끈다): 키 · 휠 · 끌기 · 가운데 단추로 바꾼 시점을 평소 시점으로 알리지 않는다(개인 설정에 적히지
   * 않는다) — 나가면 사진 모드를 열기 전의 시점으로 돌아가므로, 화면 · 시점 패널 · 다음 실행이 같은 시점이다. 창을 여는 F(보드 · 내 자리 화면 ·
   * 남의 책상 · 보드게임 테이블)와 숫자키 1~3 도 받지 않는다 — 앉기 · 일어나기 · 내려오기 같은 F 는 된다(onKeyDown).
   */
  private photo=false;
  private readonly deckDetails = new TerraceDeckDetails();
  private railView?: TerraceLookoutCamera;
  /** 사진용 고정 시점과 달리 실제 보행자와 같은 공간·좌표를 사용한다. 개인 시점 설정은 바꾸지 않는다. */
  private firstPerson: TerraceWalkView | null = null;

  private canWalkFirstPerson(): boolean {
    return !!this.view && !this.lost && !this.open && !this.photo && !this.railView && !this.deco.getState().edit.on
      && !this.clubActive && !this.iceActive && !this.seatId && !this.lab?.held && !this.heldState()
      && this.viewSpace !== null && officeSpaceOutdoor(this.viewSpace)
      && officeSpaceAt(this.grid, this.spaces, this.walker.x, this.walker.z) === this.viewSpace;
  }

  setFirstPerson(on: boolean): void {
    if (this.disposed || !!this.firstPerson === on) return;
    if (on && !this.canWalkFirstPerson()) {
      if (this.viewSpace !== null && officeSpaceOutdoor(this.viewSpace)) this.options.onNotice?.('자리에서 일어나거나 하던 동작을 마친 뒤 다시 눌러 주세요.');
      return;
    }
    this.dropViewDrag();
    this.dropKeys();
    this.viewWheel = 0;
    this.nearSpan = 1;
    this.terraceZoom = null;
    this.wayPush = 0;
    if (on) {
      this.walker.path.length = 0;
      this.walker.goal = null;
      this.walker.moving = false;
      const room = officeRoomAt(this.grid, Math.floor(this.walker.x), Math.floor(this.walker.z));
      const looks = officeWallLooksShown(this.grid, this.shownItems, this.deco.getState().deco.layout.wallSkins);
      this.firstPerson = terraceWalkStart(this.walker, room, this.grid.walls, looks);
    } else {
      this.firstPerson = null;
      this.snapCamera = true;
    }
    this.applyView();
    this.options.onFirstPerson?.(on);
  }


  lookout(yaw: number | null, zoom = 0, campus = false, photo: 0 | 1 | 2 = 0): void {
    if (this.disposed) return;
    if (yaw === null) this.railView = undefined;
    else {
      this.setFirstPerson(false);
      const first = !this.railView;
      if (first) {
        this.endViewDrag();
        this.dropKeys();
        this.walker.path = [];
        this.walker.goal = null;
        this.walker.moving = false;
      }
      const view = this.railView ??= new TerraceLookoutCamera();
      view.aim(yaw, zoom, first || campus !== view.campus || photo !== view.photo);
      view.photo = campus ? 0 : photo;
      view.campus = campus;
    }
    this.wake();
  }
  photoMode(on:boolean){if(on)this.setFirstPerson(false);if(this.photo!==on)this.cat?.photo(on);this.photo=on}
  /** 사진 패널의 타이머: 이만큼(ms) 뒤에 찍는다. null 이면 타이머가 없다(찍었거나 그만두었다). */
  photoCue(ms:number|null){this.cat?.cue(ms)}
  photoView():{tilt:number;fov:number;near:number;turn:number}{return {...this.angleGoal,near:this.viewNear,turn:this.turn}}
  photoSet(v:{tilt:number;fov:number;near:number;turn:number}){
    this.setViewAngle({tilt:v.tilt,fov:v.fov},true);this.setViewNear(v.near,true);this.setViewTurn(officeTurn(v.turn),true);this.wake();
  }
  /**
   * 사진 패널의 거리 막대가 쓸 범위: 무대가 실제로 받는 거리(setViewNear 가 자르는 범위)다. 아직 그림판이 없으면 null(패널은 제 범위를 쓴다).
   * 패널은 이 범위로 좁히기만 한다 — 넓히면 무대가 잘라서 막대와 화면이 어긋난다.
   */
  photoNearRange():{min:number;max:number}|null{
    if(this.disposed||!this.view)return null;
    return this.nearRange(this.baseScale());
  }
  photoCanvas(){
    if(!this.lab||this.lost||this.disposed)throw Error('촬영할 수 없는 상태예요.');
    this.draw();const shot=this.lab.capture(this.canvas);this.cat?.stamp(shot);return shot;
  }
  quietAlarm(){this.lab?.quiet()}
  /**
   * 장외에서 사무실로 돌아온다. 설 자리: 던져진 테라스로 난 문의 실내 쪽 → 없으면 내 자리 곁 → 그것도 없으면 처음 자리(spawn), 그 근처의 빈칸이다
   * (막혀 있을 수 있어 빈칸 찾기를 거친다). 돌아온 자리는 다음 장에 한 번 알린다(mustTell).
   */
  backFromFlight(){
    const drained=!!this.lab?.flushed;
    if(!this.lab||!this.lab.away&&!drained)return;
    const from=this.lab.flightFrom, pipe=drained&&!this.iceActive?this.pipeOut(this.lab.sunkIn??''):null;
    this.lab.returnToRoom(pipe?.id);this.dropKeys();
    if(pipe&&this.surface(this.myId,pipe)){
      this.snapCamera=true;this.mustTell=true;this.wake();
      this.say('푸하!');
      return;
    }
    const near=this.flightReturnNear(from);
    const spot=(near&&officeNearestFreeShown(this.grid,this.spaces,0,near.x,near.z,4))??this.deco.getState().deco.layout.spawn;
    Object.assign(this.walker,{...spot,dir:'U',moving:false,walkT:0,path:[],goal:null});
    this.snapCamera=true;this.mustTell=true;this.wake();
    if(drained)this.say('푸하!');
  }
  // ─── 배수관 여행과 방구 역류(v1.178.0 — domain/officeFlush.ts · officeGas.ts 의 backflow) ───

  private bowlList: { from: readonly OfficeProp[] | null; sinks: OfficeSink[] } = { from: null, sinks: [] };
  private bowls(): OfficeSink[] {
    const { props } = this.deco.getState().deco.layout;
    if (this.bowlList.from !== props) this.bowlList = { from: props, sinks: officeSinks(props) };
    return this.bowlList.sinks;
  }
  /** 그 변기에서 솟은 사람이 내려설 자리. taken 이면 앉아 있던 사람이 일어설 앞자리를 비켜 옆으로. */
  private bowlSide(bowl: OfficeSink, taken: boolean): { x: number; z: number } | null {
    const x = (bowl.x0 + bowl.x1) / 2, z = (bowl.z0 + bowl.z1) / 2;
    return officeNearestFreeShown(this.grid, this.spaces, null, x + (taken ? 1.1 : 0), z + (taken ? 0.7 : 0.9), 3);
  }
  /** 그 변기에 앉아 있는 사람(나도). */
  private onBowl(bowl: OfficeSink): OfficePlayPerson | undefined {
    return this.playPeople().find((p) => p.seated && p.x >= bowl.x0 && p.x <= bowl.x1 && p.z >= bowl.z0 && p.z <= bowl.z1);
  }
  /** 빠진 변기(from) 말고 솟을 변기 하나. 장난을 받지 않는 사람이 앉은 곳은 피한다. 없으면 null — 예전처럼 내 자리 곁으로 돌아온다. */
  private pipeOut(from: string): OfficeSink | null {
    const ways = this.bowls().filter((one) => one.id !== from && this.onBowl(one)?.plays !== false && !!this.bowlSide(one, false));
    return ways[Math.floor(Math.random() * ways.length)] ?? null;
  }
  /** u 가 그 변기에서 솟는다. 앉아 있던 사람은 위로 튕겨 오르고, 일어나는 것은 그 사람의 PC 가 한다. 설 자리가 없으면 false. */
  private surface(u: string, bowl: OfficeSink): boolean {
    const sitter = this.onBowl(bowl), spot = this.bowlSide(bowl, !!sitter), at = { x: (bowl.x0 + bowl.x1) / 2, z: (bowl.z0 + bowl.z1) / 2 };
    if (!spot || !this.lab) return false;
    if (u === this.myId) Object.assign(this.walker, { ...spot, dir: 'D', moving: false, walkT: 0, path: [], goal: null });
    else this.people?.place(u, { ...spot, dir: 'D' });
    this.lab.rise(u, at);
    this.lab.pour(at, bowl.id, 1, OFFICE_FLUSH.burp);
    if (sitter && sitter.u !== u && sitter.plays) {
      if (sitter.u === this.myId) { this.standUp(); this.dropKeys(); this.mustTell = true; this.say('으악!'); }
      else this.people?.quip(sitter.u, '으악!');
      this.lab.rise(sitter.u, at, true);
    }
    this.stir();
    return true;
  }
  /** 누가 앉아 있던 변기들. 일어나면 물이 내려간다. */
  private readonly bowlsUsed = new Set<string>();
  private watchBowls(): void {
    const taken = this.people?.seatsTaken();
    for (const bowl of this.bowls()) {
      // 자리가 하나뿐인 가구라 자리의 이름이 곧 가구의 이름이다(domain/officeFurniture.ts).
      const used = this.seatId === bowl.id || !!taken?.has(bowl.id);
      if (used) this.bowlsUsed.add(bowl.id);
      else if (this.bowlsUsed.delete(bowl.id) && this.loop) {
        this.lab?.pour({ x: (bowl.x0 + bowl.x1) / 2, z: (bowl.z0 + bowl.z1) / 2 }, bowl.id, 1.15, OFFICE_FLUSH.dive);
        this.gulpGas(bowl);
      }
    }
  }
  /** 물을 내린 변기: 둘레에 방구가 두 방쯤 모여 있으면(OFFICE_GULP.least) 빨아들였다가 테라스 문 앞에서 한꺼번에 뿜는다. 테라스가 없으면 다른 변기로 나온다. */
  private gulpGas(bowl: OfficeSink): void {
    const gas = this.gas, at = { x: (bowl.x0 + bowl.x1) / 2, z: (bowl.z0 + bowl.z1) / 2 };
    if (!gas || officeSpaceOutdoor(officeSpaceAt(this.grid, this.spaces, at.x, at.z))) return;
    const out = this.gasOutlet(at, bowl.id);
    if (out) gas.backflow(at, out, () => {
      this.options.onNotice?.(out.sky ? '방구가 배수관을 타고 테라스로 뿜어져 나왔어요!' : '방구가 배수관을 타고 다른 변기로 솟아올랐어요!');
    });
  }
  private gasOutlet(at: { x: number; z: number }, from: string): { x: number; z: number; dx: number; dz: number; sky: boolean } | null {
    let best: { x: number; z: number; dx: number; dz: number; sky: boolean } | null = null, far = Infinity;
    const take = (out: { x: number; z: number }, inside: { x: number; z: number }) => {
      const d = Math.hypot(out.x - at.x, out.z - at.z), x = out.x - inside.x, z = out.z - inside.z;
      if (d < far) { far = d; best = { x: out.x, z: out.z, dx: Math.abs(x) >= Math.abs(z) ? Math.sign(x) : 0, dz: Math.abs(x) >= Math.abs(z) ? 0 : Math.sign(z), sky: true }; }
    };
    for (const way of this.ways) {
      if (officeSpaceOutdoor(way.otherSpace) && !officeSpaceOutdoor(way.space)) take(way.far, way.near);
      else if (officeSpaceOutdoor(way.space) && !officeSpaceOutdoor(way.otherSpace)) take(way.near, way.far);
    }
    for (const door of this.spaceDoors) {
      const out = door.sides.find((side) => officeSpaceOutdoor(side.space)), inside = door.sides.find((side) => !officeSpaceOutdoor(side.space));
      if (out && inside) take(out.front, inside.front);
    }
    if (best) return best;
    const bowl = this.bowls().find((one) => one.id !== from), side = bowl && this.bowlSide(bowl, false);
    return side ? { ...side, dx: 0, dz: 1, sky: false } : null;
  }

  /** 장외에서 돌아올 곳(빈칸을 찾기 전의 자리). from 은 던져진 자리. 찾을 곳이 없으면 null(처음 자리로 간다). */
  private flightReturnNear(from:{x:number;z:number}|null):{x:number;z:number}|null{
    const space=from?officeSpaceAt(this.grid,this.spaces,from.x,from.z):-1;
    if(from&&officeSpaceOutdoor(space)){
      let best:{x:number;z:number}|null=null, far=Infinity;
      const take=(door:{x:number;z:number},inside:{x:number;z:number})=>{
        const d=Math.hypot(door.x-from.x,door.z-from.z);
        if(d<far){far=d;best=inside;}
      };
      // 떨어진 테라스(공간)와 실내(0)를 잇는 문: 테라스 문(이어 붙지 않은 테라스)과 걸어서 넘는 보통 문.
      for(const way of this.ways){
        if(way.space===space&&way.otherSpace===0)take(way.near,way.far);
        else if(way.otherSpace===space&&way.space===0)take(way.far,way.near);
      }
      for(const door of this.spaceDoors){
        const out=door.sides.find(side=>side.space===space), inside=door.sides.find(side=>side.space===0);
        if(out&&inside)take(out.front,inside.front);
      }
      if(best)return best;
    }
    const seat=this.seatOf(this.deco.getState().deco.mySeat);
    return seat?{x:seat.x,z:seat.z}:null;
  }
  private readonly host: HTMLElement;
  private readonly options: OfficeStageOptions;
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly camera = new PerspectiveCamera(30, 1, 1, 500);
  private lowTarget: WebGLRenderTarget | null = null;
  private readonly blitScene = new Scene();
  private readonly blitCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private rainPass?: TerraceRainPass;
  private blitGeometry: PlaneGeometry | null = null;
  private blitMaterial: ShaderMaterial | null = null;
  private terrace: OfficeTerrace | null = null;
  private readonly terraceState = terraceUniforms();
  /** 방구 불 · 라이터가 둘레를 비추는 빛(옮겨 그리는 칸 — officeFireGlow.ts). */
  private readonly fireGlow = officeFireGlowUniforms();
  private offWeather: (() => void) | null = null;
  private offRenderSettings?: () => void;
  private offQuality?: () => void;
  private readonly terracePacer = new TerracePacer();
  private readonly terraceLoad = new TerraceLoad();
  private terraceTimer?: TerraceGpuTimer;
  private monitoring = false;

  private resetTerracePace() {
    this.terracePacer.reset();
    this.terraceLoad.reset();
    this.terraceTimer?.reset();
    this.monitoring = false;
  }
  /** 테라스에서 본 창 안 그림이 1초 20번 간격 때문에 한 장 늦었다: 다음 장을 한 번 더 그려 따라잡는다(사람이 멈춘 마지막 자리까지). */
  private windowsBehind = false;
  private scene: OfficeScene | null = null;
  /** 꾸미기 입력과 미리 보기를 받는 상자. 늘 사무실의 것(options.deco)이고, 손님이 그림을 놓는 동안만 그 손님의 상자다(setEditDeco). */
  private deco: OfficeDecoStore;
  private offDeco: (() => void) | null = null;
  /** 손님이 직접 그려 놓은 것(v1.164.0): 무대에 더하는 가구 · 그 가구가 누구의 무엇인지 · 올려 둔 그림(열쇠 → 글). 걷기의 칸 지도에는 넣지 않는다. */
  private guestProps: OfficeProp[] = [];
  private guestOf = new Map<string, { person: string; item: string }>();
  private readonly guestArts = new Map<string, string>();
  /** 주인이 꾸미는 동안 고른 손님의 것. */
  private guestPick: { person: string; item: string; prop: OfficeProp } | null = null;
  private readonly art: OfficeArtStore;
  private offArt: (() => void) | null = null;
  private readonly desk: OfficeDeskStore | null;
  private offDesk: (() => void) | null = null;
  /**
   * 장면에 지어 둔 내 책상: 그때의 가구 목록 · 내 자리 · 내 책상에 해 둔 것 · 칸 지도와, 거기서 나온 것(view — 내 책상이 없으면 null).
   * 넷 가운데 하나라도 달라졌을 때만 다시 본다(syncMyDesk). 칸 지도도 센다 — 방만 합쳐지거나 나뉘어도 내 책상이 달라진다.
   */
  private deskShown: (OfficeMyDeskFrom & { view: OfficeMyDeskView | null }) | null = null;
  /** 나를 뺀 명단의 사람들(받은 그대로)과 내 계정 id(받은 적 없으면 ''). 이름표와 남의 책상이 본다. */
  private members: readonly OfficeMember[] = [];
  private myId = '';
  /** 그 사람들이 책상에 해 둔 것(읽어 둔 것). 명단을 받을 때만 새 목록이 된다 — 무대는 같은 목록인지로 견준다. */
  private deskPeople: readonly OfficeDeskPerson[] = [];
  /** 장면에 올려 둔 남의 그린 소품: 열쇠(officeDeskArtKey) → 받은 그림의 글(또렷한 그림이 있으면 그것, 없으면 16점). 글이 달라진 그림만 다시 푼다. */
  private readonly memberArts = new Map<string, string>();
  /** 장면에 지어 둔 남들의 책상과, 그때 든 것(사람들 · 가구 목록 · 내 책상 · 칸 지도). 하나라도 달라졌을 때만 다시 본다(syncOtherDesks). */
  private othersShown: (OfficeOtherDesksFrom & { views: readonly OfficeOtherDeskView[] }) | null = null;
  /** 무대의 다른 사람들(그림 · 이름 · 말풍선)과, 내가 하는 일을 언제 알릴지. */
  private people: OfficePeople | null = null;
  private readonly reporter = new OfficeMoveReporter();
  /** 사람끼리 하는 일의 계산. 나머지는 아래의 '사람끼리 하는 일' 묶음에 있다. */
  private play: OfficePlay | null = null;
  private readonly chairs = new OfficeChairGame({
    me: () => this.myId,
    grid: () => this.grid,
    seats: () => this.seats(),
    riders: () => {
      const riders = this.people?.chairRiders() ?? new Map<string, string>();
      if (this.plays && this.seatId && !this.clubActive && !this.iceActive) riders.set(this.myId, this.seatId);
      return riders;
    },
    drivers: () => this.playPeople(),
    strength: () => this.lab?.strength ?? 0,
    ways: () => this.ways,
    knock: (by, who, vx, vz) => {
      if (this.people?.inGame(who) || this.lab?.avoidsChair(who) || (who === this.myId && this.clubActive)) return false;
      return this.play?.chairHit(by, who, vx, vz) ?? false;
    },
    draw: (id, pose) => this.scene?.rollChair(id, pose),
    send: deed => {
      if (deed.a === 'push' && !isOfficeDummy(deed.to)) recordActivity(this.myId, 'chair');
      this.options.onDeed?.(deed);
    },
  });
  /** 포커스가 있는 단추를 키보드로 골랐는지(Enter 가 누구의 것인지 — onKeyDown). */
  private readonly focusPick = new OfficeFocusPick();
  /** 지금 화면에 지어 둔 배치·미리 보기·끄는 가구. 달라졌을 때만 다시 짓는다. */
  private shownLayout: OfficeLayout | null = null;
  private shownShape: OfficePlaceShape | null = null;
  private shownDrag: string | null = null;
  /** 꾸미기(가구 도구)가 캔버스에 걸어 둔 커서. */
  private editCursor = '';
  private grid!: OfficeGrid;
  private bounds!: OfficeBounds;
  private walker!: OfficeWalker;
  private me: OfficePerson | null = null;
  /** 앉아 있는 자리(officeSeats 의 id — 의자 · 스툴은 가구 id, 소파 · 벤치는 `가구 id#번호`). 서 있으면 null. */
  private seatId: string | null = null;
  /** 지금 배치의 앉는 자리들과, 그것을 센 가구 목록(같은 목록이면 다시 세지 않는다). */
  private seatList: readonly OfficeSeat[] = [];
  private seatsFrom: unknown = null;
  private prompt = '';
  /** 사무실 위에 열려 있는 것(보드 패널·내 자리 화면). 열려 있는 동안에는 키를 받지 않는다. */
  private open: OfficeOpenKind | null = null;
  /** 보드에 그릴 내용과, 지금 벽에 걸려 있는 보드들의 판(벽붙이 id → 판). */
  private boards: OfficeBoardContent = EMPTY_OFFICE_BOARDS;
  private readonly faces = new Map<string, OfficeBoardFace>();
  private readonly keys = new Set<string>();
  /** Shift 를 누르고 있다(달린다). 키와 누르기의 event.shiftKey 로 그때그때 맞추고, 이동키를 비우는 자리에서 함께 비운다(dropKeys). */
  private running = false;
  private focus = { x: 0, z: 0 };
  /** 다음 장에서 카메라를 목표에 바로 붙인다(처음 그릴 때). */
  private snapCamera = true;
  /** 보는 점이 목표에 붙어 있는지(걷는 나를 따라가는 중이 아닌지). */
  private focusSettled = true;
  /**
   * 화면에 남겨 두는 것: 꾸미다가 옆 패널의 폭을 바꿨을 때(무대의 크기가 바뀐 때) 보이고 있던 '고른 것'의 자리. 있는 동안 보는 점은
   * 캐릭터를 따라가되 이것이 화면에 남는 만큼만 비킨다. 그 뒤에 다른 것을 고르거나 놓아도 그대로다(화면이 저 혼자 밀리지 않는다).
   * 걷기 시작하거나 꾸미기를 끄면 놓고, 다시 캐릭터만 따라간다.
   */
  private kept: OfficeBounds | null = null;
  /** 고른 시점과, 지금 그리는 시점. 미리 정한 시점을 고르면 그리는 시점이 고른 시점으로 옮겨 간다. */
  private angleGoal: OfficeViewAngle;
  private angle: OfficeViewAngle;
  /** 다음 장에서 시점을 고른 값에 바로 붙인다(막대를 끄는 중). */
  private snapAngle = false;
  /**
   * 보는 방향(domain/officeTurn.ts). turn 은 고른 방향, yaw 는 지금 그리는 각도(90도 = 1 — 돌아가는 동안 정수가 아니다),
   * yawGoal 은 yaw 가 가는 곳(turn 과 같은 방향이고, 가까운 쪽으로 돌도록 4 의 배수만큼 다를 수 있다).
   * builtTurn 은 벽을 지어 둔 방향 — 돌아가는 한가운데(45도)에서 가까운 쪽으로 바꿔 짓는다. 키 · 누르기 · 벽 가림은 이 방향으로 읽는다.
   */
  private turn: OfficeTurn = 0;
  private yaw = 0;
  private yawGoal = 0;
  private builtTurn: OfficeTurn = 0;
  /** 돌기 시작한 각도와, 거기서부터 흐른 정도(0~1). */
  private swingFrom = 0;
  private swingT = 1;
  /** 다음 장에서 고른 방향에 바로 붙인다. */
  private snapTurn = false;
  /** 화면에서 본 틀로 돌려 둔 방(마우스로 보드 · 창문을 가리키는지 볼 때 쓴다)과, 그것을 만든 재료. */
  private seen: { room: OfficeTurnedRoom; grid: OfficeGrid; items: readonly OfficeWallItem[] } | null = null;
  /** 지금 보이는 공간에서 가리킬 수 있는 벽붙이(aimItems)와, 그것을 고른 재료. */
  private aimable: { items: readonly OfficeWallItem[]; view: number; grid: OfficeGrid; list: readonly OfficeWallItem[] } | null = null;
  /** 마지막 장의 카메라 자리. 가로 벽이 어디까지 가리는지를 정한다(시점에 따라 다르다). */
  private eye: OfficeEye | null = null;
  private reduce: boolean;
  private view: StageView | null = null;
  private deviceW = 0;
  private deviceH = 0;
  /** 꾸미는 동안 휠로 물러난 단계(0 = 평소). 꾸미기를 끄면 0 으로 돌아간다. */
  private zoomStep = 0;
  private wheelSum = 0;
  private clearColor = officeColor(0x0f1117);
  private loop: FrameLoop | null = null;
  private pace: OfficeDrawPace = { draw: false, maxFps: undefined };
  private busy = true;
  private draws = 0;
  private drawCalls = 0;
  private drawMs = 0;
  private lost = false;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;
  private themeObserver: MutationObserver | null = null;
  private offActivity: (() => void) | null = null;
  private devHandle: OfficeDevHandle | null = null;
  /** 가스의 계산. 방 모양이 바뀌면 새로 만든다(syncDeco). */
  private gas: OfficeGas | null = null;
  /** 방구 점화(v1.173.0 — render/OfficeFire.ts). 장면을 지을 때 하나 만들고, 가스를 새로 만들 때마다 그 가스를 넘긴다. */
  private fire: OfficeFire | null = null;
  /** 걸어 다니며 가스를 휘젓는 사람들(1단계에는 나 하나). */
  private movers: Array<{ x: number; z: number }> = [];
  /** 마지막으로 뀐 때(performance.now). */
  private lastFart = -Infinity;
  /** 뀔 때 들썩이는 남은 시간(초). */
  private hop = 0;
  /** 남의 방구를 마지막으로 들은 때(계정 id → performance.now). */
  private readonly heardFarts = new Map<string, number>();
  /** 이번에 누가(나도) 창문 · 테라스 문을 한 번이라도 만졌다. 처음 모습(모두 닫힘) 그대로면 새로 온 사람에게 알릴 것도 없다. */
  private ventsTouched = false;
  /** 통로에 붙은 때(떨어져 있으면 null)와, 마지막으로 들은 '지금 보고 있는 사람들'의 접속 이름. 누가 새로 왔는지를 안다(greetNew). */
  private lineSince: number | null = null;
  private lineHere: ReadonlySet<string> = new Set();
  /** 내 캐릭터가 벽 너머로 비춰 보이는 중인지(점검용 — 정하는 곳은 scene.stepSeeThrough). */
  private seeThrough = false;
  /** 짙은 가스 속에서 다음 기침까지 잰 시간(초). */
  private coughT = 0;
  private shownAir: OfficeAir | null = null;
  /** 마지막으로 알린 '내가 선 방'. 방을 다시 지으면 null 로 돌려 한 번 더 알린다. */
  private shownRoom: number | null = null;
  /** 공간(실내 · 테라스)과 그 사이를 잇는 문(domain/officeSpaces.ts). 방 · 벽붙이가 바뀔 때 다시 센다. */
  private spaces: OfficeSpaces = { ofRoom: [], count: 1 };
  private ways: readonly OfficePortal[] = [];
  /** 맞닿은 두 공간 사이의 보통 문(걸어서 넘는다 — 안내 글과 '문을 누르면 문 앞으로'에 쓴다). */
  private spaceDoors: readonly OfficeSpaceDoor[] = [];
  /** 그 문들의 벽붙이(세계의 자리, y1 은 그려진 높이 — 난간의 쪽문은 낮다). 마우스가 서 있는 문을 가리키는지 볼 때 쓴다. */
  private spaceDoorItems: readonly OfficeWallItem[] = [];
  /** 장면이 그리는 벽붙이(배치의 것 + 건너편 벽에 그려 주는 짝 문)와, 그 가운데 다른 공간으로 가는 문의 id 들. */
  private shownItems: readonly OfficeWallItem[] = [];
  private wayIds: ReadonlySet<string> = new Set();
  /** 여닫는 환기구로 치는 벽붙이: 다른 공간으로 가는 문은 뺀다(그 문은 F 로 지나간다). */
  private ventItems: readonly OfficeWallItem[] = [];
  /** 내가 있는 공간과, 지금 장면이 보여 주는 공간(꾸미는 중이거나 공간이 하나뿐이면 null = 모두). */
  private space = 0;
  private viewSpace: number | null = null;
  // ─── 사무실 불(v1.172.0) — 불을 끈 실내의 동적 조명(render/light/OfficeLighting.ts) ───
  /** 처음 불이 꺼질 때 만든다(불을 끈 적이 없으면 없다 — 그 사무실은 예전 그대로다). */
  private light: OfficeLighting | null = null;
  /** 실내 불이 꺼져 있다(같이 있는 모두의 것 — k:'i'). */
  private lightsDark = false;
  /** 이 PC 에서 조명 효과를 본다(끄면 어둡게만 — 느린 PC). */
  private lightFx = officeLightFxOn();
  private lightMode: OfficeLightMode = 'off';
  /** 내 손전등을 껐다(toggleHand — 켜고 끄는 단추 · 키는 아직 없다). 손전등을 꺼 둔 동안(OFFICE_HAND_ON 거짓)은 늘 참이다. */
  private handOff = !OFFICE_HAND_ON;
  /** 남의 손전등: 마지막으로 들은 켜짐과 비추는 쪽(16방위). 들은 적이 없으면 켜짐 · 보는 쪽이다. */
  private readonly hands = new Map<string, { o: 0 | 1; a?: number }>();
  /** 마우스가 가리키는 바닥(무대 위에 있을 때만). 내 손전등이 비춘다. */
  private handAim: { x: number; z: number } | null = null;
  /** 남들에게 마지막으로 알린 내 손전등의 쪽 · 그때. 아직 알리지 않았으면 null. */
  private handSent: number | null = null;
  private handSentAt = 0;
  /** 조명 효과가 무거운지 재는 값: 한 장의 평균 간격(ms)과, 느렸던 시간 · 들어온 뒤의 시간(초). */
  private lightPace = 16;
  private lightSlow = 0;
  private lightSince = 0;
  private lightsTold = '';
  /** 보이는 공간의 테두리(카메라가 이 안에 머문다). 모두 보일 때는 null — 사무실 전체의 테두리를 쓴다. */
  private spaceBounds: OfficeBounds | null = null;
  private readonly skyColor = officeColor(OFFICE_SKY);
  /** 다른 공간으로 가는 문에 대고 걸은 시간(초). */
  private wayPush = 0;
  /** 이동키로 걸어서 다른 공간으로 넘은 뒤, 그 문의 F 를 쉬는 남은 시간(초 — domain/officeInteract.ts 의 officeWalkedThroughLeft). */
  private walkedThrough = 0;
  /** 방을 통째로 다시 지은 횟수(점검용). */
  private roomBuilds = 0;
  /** 자리 이름표의 층(도트 세계를 화면에 옮긴 뒤에 그 위에 그린다)과, 걸어 다니는 동안에도 보일지. */
  private seatLabels: OfficeSeatLabels | null = null;
  private seatNamesOn: boolean;
  /** 이름표를 고른 때의 가구 목록 · 내 자리와, 그때 고른 이름표들. */
  private labelProps: readonly OfficeProp[] | null = null;
  private labelSeat: string | null = null;
  private labelList: readonly OfficeSeatLabel[] = [];
  /** 꾸미는 동안 무대에 띄우는 테라스 표시(방이 달라졌을 때만 다시 고른다). */
  private tagRooms: OfficeLayout['rooms'] | null = null;
  private tagList: readonly OfficeSeatLabel[] = [];
  /** 가스에 마지막으로 시간을 넘긴 때(performance.now). 반복이 쉬던 시간을 다음 장에서 채우는 데 쓴다. */
  private gasClock = 0;
  /** 다음 장은 꼭 그린다(무언가 바뀌었다). 가스만 남아 있을 때는 계산이 돈 장에만 그리므로 따로 적어 둔다. */
  private mustDraw = true;
  private wasActive = false;
  private gasMs = 0;
  private gasSteps = 0;
  private readonly raycaster = new Raycaster();
  private readonly floor = new Plane(new Vector3(0, 1, 0), 0);
  private readonly pointer = new Vector2();
  private readonly hit = new Vector3();

  /** WebGL 을 켤 수 없으면 던진다. 그때는 아무것도 남기지 않는다. */
  constructor(host: HTMLElement, options: OfficeStageOptions) {
    this.host = host; this.options = options; this.reduce = options.reduceMotion; this.deco = options.deco; this.art = options.art;
    this.desk = options.desk ?? null;
    this.myId = options.myId ?? '';
    this.seatNamesOn = options.seatNames === true;
    this.plays = options.plays !== false;
    const angle = options.viewAngle ?? OFFICE_VIEW_DEFAULT;
    this.angleGoal = officeViewAngle(angle.tilt, angle.fov);
    this.angle = { ...this.angleGoal };
    this.turn = officeTurn(options.viewTurn ?? 0);
    this.yaw = this.yawGoal = this.builtTurn = this.turn;
    this.viewNear = parseOfficeNear(options.viewNear);
    // 시작할 때마다 새 캔버스: 치울 때 일부러 끊은 그래픽 연결은 다시 쓸 수 없다.
    const canvas = document.createElement('canvas');
    canvas.className = 'office-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    this.canvas = canvas;
    let renderer: WebGLRenderer;
    try {
      // 저전력 그래픽을 먼저 고른다 — AE·Moho 가 쓰는 그래픽카드를 차지하지 않게.
      // 스텐실은 책상 소품을 그린 점을 표시하는 데 쓴다(drawFine).
      renderer = new WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'low-power' });
    } catch (error) {
      canvas.remove();
      throw error;
    }
    if (renderer.getContext().isContextLost()) {
      renderer.dispose();
      canvas.remove();
      throw new Error('WebGL context is not available.');
    }
    this.renderer = renderer;
    liveStages += 1;
    try {
      this.start();
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  private start(): void {
    const { renderer, canvas, host } = this;
    renderer.outputColorSpace = OFFICE_OUTPUT_COLOR_SPACE;
    renderer.autoClear = false;
    // 화면의 실제 점 단위로 직접 다룬다(도트를 정수 배로 맞추기 위해).
    renderer.setPixelRatio(1);
    // 깊이는 24비트(three 0.186 의 기본). 16비트면 벽과 보드가 겹쳐 줄무늬로 깜빡인다.
    // 깊이는 그림으로 남긴다(같은 24비트): 책상 소품을 화면에 그릴 때 무엇이 앞에 있는지 읽는다.
    this.lowTarget = new WebGLRenderTarget(4, 4, { minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: true, stencilBuffer: false, generateMipmaps: false, depthTexture: new DepthTexture(4, 4) });
    this.blitGeometry = new PlaneGeometry(2, 2);
    this.blitMaterial = new ShaderMaterial({
      uniforms: { map: { value: this.lowTarget.texture }, terraceDepth: {value:this.lowTarget.depthTexture}, ...this.terraceState, ...this.fireGlow },
      vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: terraceBlit,
      // 그림판에서 투명한 곳(보드 자리의 구멍, 그 위에 걸친 반투명한 가스)의 색은 이미 투명도가 곱해져 있다.
      transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false,
    });
    const blit = new Mesh(this.blitGeometry, this.blitMaterial);
    blit.frustumCulled = false;
    this.blitScene.add(blit);
    if (this.options.terracePreview) {
      this.offWeather = subscribeWeather(() => { this.syncCat(); this.wake(); });
      this.offRenderSettings = subscribeOfficeRenderSettings(() => {
        this.resetTerracePace();
        this.wake();
      });
      this.offQuality = subscribeTerraceQuality(() => {
        this.resetTerracePace();
        this.wake();
      });
    }

    const anisotropy = renderer.capabilities.getMaxAnisotropy();
    this.scene = new OfficeScene((kind, width, height, id) => {
      const face = createOfficeBoardFace(id, kind, width, height, anisotropy);
      paintOfficeBoardFace(face, this.boards);
      this.faces.set(id, face);
      return face.texture;
    });
    if (this.options.terracePreview) this.scene.enableDaylight();
    this.fire = new OfficeFire(this.scene.world);
    this.scene.fine.low.value = this.lowTarget.depthTexture;
    this.scene.fine.hard.value = renderer.getContext().getContextAttributes()?.antialias ? 0.03 : 0.5;
    // 처음부터 고른 방향으로 짓는다(방은 아래의 syncDeco 가 짓는다).
    this.scene.setTurn(this.turn);
    this.seatLabels = new OfficeSeatLabels();
    if(this.options.terracePreview)this.motion=new BaeMotion(()=>this.stir(),this.options.onMotion);
    if(this.options.terracePreview)this.lab=new BaePlay(this.host,this.myId,()=>this.wake(),
      s=>this.options.onNotice?.(s),d=>this.options.onDeed?.(d),(x,z)=>this.scene?.spaceShows(x,z)??false,id=>this.nameOf(id));
    this.walker = createOfficeWalker(this.options.enterAt ?? this.deco.getState().deco.layout.spawn);
    this.movers = [this.walker];
    this.people = new OfficePeople({
      wake: () => this.stir(),
      scene: this.scene, host, canvas: this.canvas,
      around: () => ({ grid: this.grid, seats: this.seats(), props: this.deco.getState().deco.layout.props, me: this.myId, sitting: this.seatId, walker: this.walker, pose: this.labelPose, glass: this.open === 'habitat', reduce: this.reduce, rise: this.me ? this.motion?.rise(this.me.frame[0] as OfficeFacing) : 0 }),
      project: (x, y, z, up, bounds) => this.project(x, y, z, up, 0, bounds),
      // 숨은 것(display:none)은 크기가 0 이라 빠진다.
      covers: () => [...(host.closest?.('.office-view')?.querySelectorAll('.office-top, .office-actions, .office-air, .office-weather, .club-party') ?? [])]
        .map((one) => one.getBoundingClientRect()).filter((box) => box.width > 0 && box.height > 0),
      chairPose: id => this.chairs.pose(id),
      poseOf: (id) => {
        const ice=this.icePoses.get(id); if(ice)return ice;
        const p=this.play?.poseOf(id)??null;
        if (!this.space && this.lab?.inFlight(id) && !this.lab.draining(id)) return p;
        return this.lab?.pose(id,p)??p??this.flailing(id);
      },
      emberOf: (id) => this.smokers.ember(id, performance.now(), this.reduce),
      doingOf: (id) => this.doingOf(id),
    });
    this.startPlay();
    this.startCat();
    // 직접 그린 그림을 가구보다 먼저 올린다(그 그림으로 놓은 가구가 처음부터 그려지게).
    const drawn = this.art.getState();
    // 세운 그림은 그린 옆면 · 뒷면도 함께(빈 면은 넘기지 않는다 — 그쪽에서도 앞면이 보인다).
    for (const piece of drawn.arts) this.scene.setArt(piece.id, piece.pixels, officeArtFacesShown(piece));
    // 책상 위의 직접 그린 소품도 먼저 올린다(내 책상에 올려 둔 것이 처음부터 그려지게).
    for (const piece of drawn.deskArts) this.scene.setDeskArt(piece.id, piece.pixels);
    // 처음부터 있는 명단의 사람들도: 그린 소품의 그림을 먼저 올려 두고, 책상은 아래의 syncDeco 가 가구와 함께 짓는다.
    if (this.options.members) this.takeMembers(this.options.members);
    this.setMyTitle(this.options.myTitle ?? null, this.options.myBadge);
    this.me = this.scene.addPerson(drawn.avatar, true);
    this.offArt = this.art.watch(this.onArt);
    this.offDesk = this.desk?.subscribe(this.syncMyDesk) ?? null;
    // 서 있는 사람 위에는 가구를 놓지 않는다. 앉아 있으면 의자와 한 몸이라 세지 않는다.
    this.deco.setStanders(() => (this.seatId ? [] : [{ x: this.walker.x, z: this.walker.z }]));
    // 꾸미기를 켤 때 내가 테라스에 서 있으면 가구 고르기가 '야외'부터 열린다.
    this.deco.setHere(() => ({ x: this.walker.x, z: this.walker.z }));
    // 복제한 것은 화면에 보이는 빈자리에 먼저 놓는다(화면 밖에 놓이면 놓인 줄 모른다).
    this.deco.setSeen((box) => this.floorBoxSeen(box));
    this.deco.setModelCheck((kind) => this.scene?.hasModel(kind) ?? false);
    this.syncDeco();
    this.offDeco = this.deco.watch(this.syncDeco);
    this.scene.placePerson(this.me, this.walker);
    // 처음 선 자리는 붙을 때 알린 것이다(liveSpot): 여기서부터 달라진 것만 알린다.
    this.liveSpot();
    this.refreshClearColor();

    if(this.lab)window.addEventListener('keydown',this.onPreviewCapture,true);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    // 포커스를 어떻게 얻었는지(키보드로 고른 단추인지)는 Enter 의 채팅과 Space 의 점프(실험실)가 묻는다.
    if (this.options.onChatKey || this.lab) {
      this.focusPick.enter(document.activeElement as HTMLElement | null);
      window.addEventListener('focusin', this.onFocusIn);
      window.addEventListener('focusout', this.onFocusOut);
    }
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    // 끄는 사이 창이 마우스를 놓치면(다른 창으로 갔다) '뗐다'도 '끊겼다'도 오지 않고 붙잡기를 잃었다는 것만 온다: 그때도 끌기를 그만둔다.
    // 보통 뗄 때는 '뗐다'가 먼저 와서 끌기가 이미 끝나 있다(아무 일도 하지 않는다).
    canvas.addEventListener('lostpointercapture', this.onPointerCancel);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    // 마우스로 시점 조작(오른쪽 단추로 끌기 · 가운데 단추 — 아래의 '마우스 시점' 묶음). 휠은 onWheel 이 꾸미는 중이 아닐 때 넘긴다.
    this.listenViewMouse(true);
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.resizeObserver = new ResizeObserver((entries) => this.resize(entries[0]));
    try {
      // 화면의 실제 점 수를 그대로 받는다. 배율이 1.25 같은 값이어도 도트가 고르게 나온다.
      this.resizeObserver.observe(host, { box: 'device-pixel-content-box' });
    } catch {
      this.resizeObserver.observe(host);
    }
    this.themeObserver = new MutationObserver(() => { this.refreshClearColor(); this.mustDraw = true; this.loop?.invalidate(); });
    this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-color-mode', 'class', 'style'] });
    this.offActivity = subscribeBackgroundActivity(this.onActivity);
    this.resize();
    this.applyPace();

    if (import.meta.env.DEV) {
      this.devHandle = {
        stats: () => ({
          draws: this.draws, scale: this.view?.scale ?? 0, lowWidth: this.view?.lowW ?? 0, lowHeight: this.view?.lowH ?? 0,
          deviceWidth: this.deviceW, deviceHeight: this.deviceH, depthBits: this.readDepthBits(),
          me: { x: this.walker.x, z: this.walker.z, dir: this.walker.dir, moving: this.walker.moving }, busy: this.busy, pace: this.pace,
          geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, live: liveStages,
          props: this.deco.getState().deco.layout.props.length, seated: this.seatId !== null, editing: this.deco.getState().edit.on, prompt: this.prompt,
          aquarium: { placed: this.aquaria.length, visible: !!this.tankRate, fish: this.tankFish, custom: this.tankCustom,
            updates: this.tankUpdates, fine: this.tankFine, reused: this.tankReused, litReused: this.tankLitReused, fps: this.tankMoving() ? this.tankRate! : 0 },
          rooms: this.deco.getState().deco.layout.rooms.length, wallsDown: this.scene?.wallsDown() ?? 0, zoom: this.zoomStep, minify: this.view?.minify ?? 1,
          doors: this.scene?.doorsOpen() ?? [],
          arts: this.art.getState().arts.length, avatarCustom: this.art.getState().custom,
          open: this.open, boards: this.faces.size,
          notice: { status: this.boards.notice.status, notes: this.boards.notice.notes.length, fresh: this.boards.notice.fresh },
          gas: this.gasStats(),
          smoke: { mine: this.smoking, others: this.smokers.others(performance.now()), air: !!this.gas?.airAt(this.walker.x, this.walker.z).smoky },
          fire: this.fire?.stats() ?? { burning: 0, burnt: 0, lighters: 0 },
          angle: { tilt: this.angle.tilt, fov: this.angle.fov, moving: !officeViewSame(this.angle, this.angleGoal) },
          turn: { turn: this.turn, built: this.builtTurn, yaw: this.yaw, moving: this.yaw !== this.yawGoal },
          near: { near: this.viewNear, moving: this.nearSpan !== 1 },
          floors: this.scene?.floorLooks() ?? [], paints: this.scene?.furniturePaints() ?? 0,
          calls: this.drawCalls, drawMs: this.drawMs, seeThrough: this.seeThrough,
          picked: this.deco.getState().picked.length, pickMarks: this.scene?.pickMarks() ?? 0, cursor: this.canvas.style.cursor,
          room: this.shownRoom ?? -1, seatLabels: this.seatLabels?.texts() ?? [],
          space: { count: this.spaces.count, here: this.space, view: this.viewSpace, ways: this.ways.length, ...(this.scene?.spaceCounts() ?? { parts: 0, shown: 0, props: 0, propsShown: 0 }), builds: this.roomBuilds },
          myDesk: {
            id: this.deskShown?.view?.desk.id ?? null, screens: this.deskShown?.view?.screens ?? 0,
            items: this.desk?.getState().items.length ?? 0, built: this.deskShown?.view ? this.scene?.deskItems(this.deskShown.view.desk.id) ?? 0 : 0,
          },
          members: {
            count: this.members.length, arts: this.memberArts.size,
            desks: (this.othersShown?.views ?? []).map(({ person, desk, screens }) => ({ person, id: desk.id, screens, built: this.scene?.deskItems(desk.id) ?? 0 })),
          },
          people: this.people?.stats() ?? [],
          play: { state: this.play?.mine().state ?? 'none', who: this.play?.mine().who ?? null, pose: this.play?.poseOf(this.myId) ?? null, menu: this.acting },
        }),
        walkTo: (x, z) => { if (this.seatId) this.standUp(); return this.walkTo(x, z); },
        place: (x, z, dir) => {
          this.seatId = null;
          this.syncSeatLabels();
          this.walker.x = x; this.walker.z = z; this.walker.dir = dir; this.walker.path = []; this.walker.goal = null;
          this.snapCamera = true;
          this.wake();
        },
        toClient: (x, z, y) => this.project(x, y ?? 0, z),
        deco: this.deco,
        art: this.art,
        desk: this.desk,
        myDesk: () => this.myDesk(),
        setMembers: (members) => this.setMembers(members),
        applyLive: (event) => this.applyLive(event),
        sayOf: (userId, text) => this.sayOf(userId, text),
        zoomBy: (steps) => this.zoomBy(steps),
        setWallDrop: (on) => { this.scene?.setWallDropEnabled(on); this.wake(); },
        setSeeThrough: (on) => { this.scene?.setSeeThroughEnabled(on); this.wake(); },
        boardRect: (id) => { const item = this.boardItem(id); return item ? this.boardRect(item) : null; },
        quick: (target) => this.quick(target),
        fart: () => this.fart(),
        smoke: () => this.smoke(),
        lighter: () => this.lighter(),
        toggleVent: (id) => this.toggleVent(id),
        passWay: () => this.passWay(),
        setSpots: (spots) => this.setSpots(spots),
        setLeave: (leave) => this.setLeave(leave),
        sitAt: (person) => this.sitAt(person),
        setLoose: (rows, may) => this.setLoose(rows, may),
        thingsOn: (person) => this.thingsOn(person),
        grabThing: (id) => this.grabThing(id),
        callThing: (id) => this.callThing(id),
        looseItems: () => this.scene?.looseItems() ?? [],
        turnTo: (turn, instant) => { const next = officeTurn(turn); this.setViewTurn(next, instant); this.options.onViewTurn?.(next); },
        cat: () => (this.cat ? { ...this.cat.peek(), reused: this.catReused } : null),
        catDo: (what, m) => this.cat?.dev(what, m) ?? false,
      };
      window.__bflowOffice = this.devHandle;
    }
  }

  // ─── 사무실 불(v1.172.0) ───

  /** 실내 불을 켜거나 끈다(같이 있는 모두에게). 꾸미는 중에도 된다. */
  setIndoorLights(on: boolean): void {
    if (this.disposed || on === !this.lightsDark) return;
    this.applyDark(!on, null);
    this.options.onDeed?.({ v: 1, k: 'i', o: on ? 1 : 0 });
  }

  /** 이 PC 에서 조명 효과(그림자 · 손전등 빛)를 볼지. 끄면 불이 꺼져도 어둡게만 보인다. 이 PC 에 기억한다. */
  setLightFx(on: boolean): void {
    if (this.disposed) return;
    saveOfficeLightFx(on);
    if (this.lightFx === on) return;
    this.lightFx = on;
    this.lightSlow = 0; this.lightSince = 0;
    this.tellLights();
    this.wake();
  }

  /**
   * 내 손전등을 켜고 끈다(불이 꺼진 실내에서). 끈 것은 같이 있는 사람들의 화면에서도 꺼진다. 손전등을 쓸 수 있으면(OFFICE_HAND_ON)
   * 불이 꺼질 때 저절로 켜지고, 이것을 부르는 단추 · 키는 아직 없다(v1.173.0 — L 은 라이터로 옮겼다. 단추를 달 때 여기만 부르면 된다).
   * 손전등을 꺼 둔 동안(OFFICE_HAND_ON 거짓 — v1.173.2)은 아무것도 하지 않는다.
   */
  toggleHand(): void {
    if (this.disposed || !this.lightsDark || !OFFICE_HAND_ON) return;
    this.handOff = !this.handOff;
    this.sendHand(true);
    this.tellLights();
    this.wake();
  }

  lightsState(): OfficeLightsState {
    return { dark: this.lightsDark, fx: this.lightFx, indoor: this.lightIndoor(), hand: !this.handOff };
  }

  setReduceMotion(reduce: boolean): void {
    this.reduce = reduce;
    // 움직임 '최소'에서는 가스가 흐르지 않고 제자리에서 옅게 번지기만 한다.
    if (this.gas) this.gas.reduce = reduce;
    if (!this.disposed) this.wake();
  }

  /**
   * 시점(기울기와 원근)을 바꾼다. instant(막대를 끄는 중)이면 다음 장에 바로 그 시점이 되고, 아니면(미리 정한 시점 · 처음으로)
   * 부드럽게 옮겨 간다 — 움직임 '최소'에서는 늘 바로다. 값은 고를 수 있는 범위로 맞춰 쓴다.
   */
  setViewAngle(angle: OfficeViewAngle, instant = false): void {
    if (this.disposed) return;
    const next = officeViewAngle(angle.tilt, angle.fov);
    // 이미 그 시점이면 할 일이 없다. 다만 그리로 옮겨 가는 중에 '바로'가 오면 남은 길을 건너뛴다.
    if (officeViewSame(next, this.angleGoal) && !(instant && !officeViewSame(next, this.angle))) return;
    this.angleGoal = next;
    if (instant) this.snapAngle = true;
    this.wake();
  }

  /**
   * 보는 방향을 고른다(오른쪽으로 90도씩 돌린 횟수). 가까운 쪽으로 부드럽게 돌아가고, instant 이거나 움직임 '최소'면 바로다.
   * 돌아가는 중에 또 고르면 거기서부터 새 방향으로 이어 돈다.
   */
  setViewTurn(turn: OfficeTurn, instant = false): void {
    if (this.disposed) return;
    // 마우스로 끌어 돌리던 중이면 그 끌기를 먼저 끝낸다(가까운 방향에 선 것으로 치고, 거기서부터 고른 방향으로 간다).
    this.endViewDrag();
    const next = officeTurn(turn);
    if (next !== this.turn) {
      // 가까운 쪽으로: 3(왼쪽)에서 0 으로는 오른쪽으로 한 번이다.
      let step = next - this.turn;
      if (step === 3) step = -1; else if (step === -3) step = 1;
      this.turn = next;
      this.yawGoal += step;
      this.swingFrom = this.yaw; this.swingT = 0;
    } else if (!(instant && this.yaw !== this.yawGoal)) return;
    if (instant) this.snapTurn = true;
    this.wake();
  }

  /** 보는 방향을 왼쪽(-1) · 오른쪽(1)으로 90도 돌리고, 고른 방향을 알린다(키로 돌렸을 때 — 사진 모드에서는 알리지 않는다). */
  private turnBy(step: -1 | 1): void {
    const next = officeTurn(this.turn + step);
    this.setViewTurn(next);
    if (!this.photo) this.options.onViewTurn?.(next);
  }

  /**
   * 한 장만큼 돌린다. 지어 둔 벽이 지금 각도에서 가까운 방향의 것이 아니면 다시 짓는다 — 낮은 턱이 되는 벽과 내려가는 벽이 그
   * 방향의 것으로 바뀐다(돌아가는 한가운데라 눈에 덜 띈다). 이번 장에 각도가 달라졌으면 true.
   */
  private stepTurn(dt: number): boolean {
    if (this.firstPerson) {
      const facing = officeViewDragTurn(this.builtTurn, this.firstPerson.yaw);
      if (facing === this.builtTurn) return false;
      this.buildTurn(facing);
      return true;
    }
    const before = this.yaw;
    if (this.yaw !== this.yawGoal) {
      this.swingT = this.snapTurn || this.reduce ? 1 : Math.min(1, this.swingT + Math.max(0, dt) / OFFICE_TURN_SECONDS);
      // 처음에 빠르고 끝에 느리게.
      this.yaw = this.swingT >= 1 ? this.yawGoal : this.swingFrom + (this.yawGoal - this.swingFrom) * (1 - (1 - this.swingT) ** 3);
      // 다 돌았으면 0~3 으로 접어 둔다(여러 바퀴를 돌아도 값이 커지지 않게).
      if (this.yaw === this.yawGoal) this.yaw = this.yawGoal = this.turn;
    }
    this.snapTurn = false;
    // 마우스로 끄는 동안에는 고른 방향의 벽을 둔다(문턱을 조금 더 지나야 넘어간다 — 문턱 위에서 손이 떨려도 벽을 거듭 짓지 않는다).
    if (this.viewDragging()) { if (this.turn !== this.builtTurn) this.buildTurn(this.turn); return this.yaw !== before; }
    const near = officeTurn(Math.round(this.yaw));
    if (near !== this.builtTurn) this.buildTurn(near);
    return this.yaw !== before;
  }

  /** 벽과 벽붙이를 이 방향에서 본 틀로 다시 짓는다. 가구 · 사람 · 가스는 세계의 자리 그대로라 건드리지 않는다. */
  private buildTurn(turn: OfficeTurn): void {
    const scene = this.scene;
    this.builtTurn = turn;
    if (!scene || !scene.setTurn(turn)) return;
    // 방을 다시 지으면 보드의 판도 새로 만든다(syncDeco 와 같다). 열어 둔 창문 · 테라스 문은 열린 모습으로.
    this.faces.clear();
    scene.setRoom(this.grid, { wallItems: this.shownItems, wallSkins: this.deco.getState().deco.layout.wallSkins }, this.wayIds);
    this.roomBuilds += 1;
    if (this.gas) for (const vent of this.gas.vents()) if (vent.open) scene.setVentOpen(vent.id, true);
    // 꾸미는 중이면 내려 둔 벽의 띠와 벽 표시(턱 높이인지)도 새 방향에 맞춘다.
    this.syncDeco();
  }

  /** 지어 둔 방향에서 본 틀로 돌린 방(칸 지도 · 벽붙이). 돌리지 않았으면 세계의 것 그대로다. */
  private seenRoom(): OfficeTurnedRoom {
    const items = this.aimItems(), kept = this.seen;
    if (kept && kept.room.turn === this.builtTurn && kept.grid === this.grid && kept.items === items) return kept.room;
    const turned = officeTurnedRoom(this.grid, items, this.builtTurn), view = this.viewSpace, spaces = this.spaces;
    // 보이지 않는 공간의 벽은 서 있지 않은 것이다: 그 벽이 마우스에서 뻗은 선을 막는다고 보지 않는다(방의 번호는 돌려도 그대로다).
    const stands = (room: number) => room >= 0 && officeSpaceShown(view, officeSpaceOfRoom(spaces, room));
    const room = view === null ? turned : { ...turned, grid: { ...turned.grid, walls: turned.grid.walls.filter((run) => stands(run.room) || stands(run.other)) } };
    this.seen = { room, grid: this.grid, items };
    return room;
  }

  /**
   * 마우스로 가리킬 수 있는 벽붙이: 그려진 것만이다. 짝 문(건너편 벽에 그려 주는 문)도 들고, 보이지 않는 공간의 벽에 걸린 것
   * (테라스에서 본 실내의 보드 · 창, 그 반대)은 뺀다 — 그리지 않은 것이 눌리면 안 된다. 같은 재료면 같은 목록을 돌려준다.
   */
  private aimItems(): readonly OfficeWallItem[] {
    const items = this.shownItems, view = this.viewSpace;
    if (view === null) return items;
    const kept = this.aimable;
    if (kept && kept.items === items && kept.view === view && kept.grid === this.grid) return kept.list;
    const list = items.filter((item) => {
      const run = officeWallItemRun(this.grid, item);
      return !run || officeSpaceShown(view, officeSpaceOfRoom(this.spaces, run.room));
    });
    this.aimable = { items, view, grid: this.grid, list };
    return list;
  }

  /**
   * 마우스가 가리키는 보드. 화면에서 본 틀로 옮겨 본다(규칙은 domain/officeInteract.ts — 카메라가 남쪽에 있다고 읽는다):
   * 지금 방향에서 정면으로 보이는 벽의 보드만 잡힌다(뒤나 옆에서 보는 벽의 보드는 그려지지 않는다).
   */
  private boardAimed(point: OfficeAim): OfficeWallItem | null {
    const turn = this.builtTurn, seen = this.seenRoom();
    const hit = officeBoardAimed(seen.grid, seen.wallItems, officeTurnAim(turn, point), officeTurnPoint(turn, this.walker.x, this.walker.z), officeTurnEye(turn, this.eye));
    return hit ? this.boardItem(hit.id) : null;
  }

  /** 마우스가 가리키는 창문 · 테라스 문. 그려진 모습(벽면의 그림 · 옆벽의 그림 · 카메라 쪽 턱 위의 띠)이 방향마다 달라 같은 틀에서 본다. */
  private ventAimed(point: OfficeAim): OfficeWallItem | null {
    const turn = this.builtTurn, seen = this.seenRoom();
    const hit = officeVentAimed(seen.grid, seen.wallItems, officeTurnAim(turn, point), officeTurnPoint(turn, this.walker.x, this.walker.z), officeTurnEye(turn, this.eye));
    // 다른 공간으로 가는 문은 여닫는 것이 아니다(wayAimed 가 잡는다).
    return hit && !this.wayIds.has(hit.id) ? this.boardItem(hit.id) : null;
  }

  /** 마우스가 가리키는, 다른 공간으로 가는 문(그 문이나 건너편의 짝). 없으면 null. */
  private wayAimed(point: OfficeAim): OfficePortal | null {
    if (!this.ways.length) return null;
    const turn = this.builtTurn, seen = this.seenRoom();
    const hit = officeVentAimed(seen.grid, seen.wallItems, officeTurnAim(turn, point), officeTurnPoint(turn, this.walker.x, this.walker.z), officeTurnEye(turn, this.eye));
    if (!hit || !this.wayIds.has(hit.id)) return null;
    const id = hit.id.endsWith(OFFICE_PORTAL_TWIN) ? hit.id.slice(0, -OFFICE_PORTAL_TWIN.length) : hit.id;
    return this.ways.find((way) => way.id === id) ?? null;
  }

  /**
   * 마우스가 가리키는, 맞닿은 다른 공간으로 난 문(걸어서 넘는 문). 서 있는 문을 가리키면 그 문이다 — 문틀 사이로 비쳐 보이는 바닥이
   * 어느 방의 것인지는 보지 않는다(officeDoorAimed). front 는 내 쪽에서 그 문 앞에 서는 자리. 지금 보이는 공간의 문이 아니면 null.
   */
  private spaceDoorAimed(point: OfficeAim): { door: OfficeSpaceDoor; front: { x: number; z: number } } | null {
    const view = this.viewSpace;
    if (view === null || !this.spaceDoors.length) return null;
    const turn = this.builtTurn, seen = this.seenRoom();
    const hit = officeDoorAimed(seen.grid, this.spaceDoorItems.map((item) => officeTurnWallItem(turn, item)), officeTurnAim(turn, point), officeTurnPoint(turn, this.walker.x, this.walker.z), officeTurnEye(turn, this.eye));
    const door = hit && this.spaceDoors.find((item) => item.id === hit.id), mine = door && door.sides.find((side) => side.space === view);
    return door && mine ? { door, front: mine.front } : null;
  }

  /**
   * 배치의 방 · 벽붙이에서 공간과 그 사이의 문을 다시 센다(syncDeco 가 방을 짓기 전에 부른다).
   * 짝 문은 장면에만 넘기고(배치에는 없다), 다른 공간으로 가는 문은 환기구에서 뺀다.
   */
  private syncSpaces(items: readonly OfficeWallItem[], skins: OfficeLayout['wallSkins']): void {
    this.spaces = officeSpaces(this.grid);
    this.ways = officePortals(this.grid, items, this.spaces);
    this.spaceDoors = officeSpaceDoors(this.grid, items, this.spaces);
    this.spaceDoorItems = items.filter((item) => this.spaceDoors.some((door) => door.id === item.id)).map((item) => ({ ...item, y1: officeDoorTop(item, skins) }));
    const twins = this.ways.flatMap((way) => (way.twin ? [way.twin] : [])), doors = new Set(this.ways.map((way) => way.id));
    this.shownItems = twins.length ? [...items, ...twins] : items;
    this.ventItems = doors.size ? items.filter((item) => !doors.has(item.id)) : items;
    this.wayIds = new Set([...doors, ...twins.map((twin) => twin.id)]);
  }

  /**
   * 보는 공간을 내가 있는 공간에 맞춘다(꾸미는 중이거나 공간이 하나뿐이면 모두 보인다). 방을 다시 짓지 않는다 — 장면이 공간마다의
   * 묶음을 켜고 끈다. 걸어 다니다 공간이 바뀐 것이면(fade) 바뀐 장면이 잠깐 옅었다가 또렷해진다(움직임 '최소'면 바로).
   */
  private syncSpace(fade: boolean): void {
    const view = this.deco.getState().edit.on || this.spaces.count < 2 ? null : this.space;
    const bounds = view === null ? null : officeSpaceBounds(this.grid, this.spaces, view, this.ways, this.spaceDoors);
    const same = this.spaceBounds === bounds || (!!this.spaceBounds && !!bounds && this.spaceBounds.x0 === bounds.x0 && this.spaceBounds.z0 === bounds.z0 && this.spaceBounds.x1 === bounds.x1 && this.spaceBounds.z1 === bounds.z1);
    if (!same) { this.spaceBounds = bounds; this.wake(); }
    if (view === this.viewSpace) return;
    const walked = fade && view !== null && this.viewSpace !== null;
    this.viewSpace = view;
    if (this.firstPerson && !this.canWalkFirstPerson()) this.setFirstPerson(false);
    this.scene?.setSpace(view);
    this.syncSeatLabels();
    if (walked && !this.reduce) {
      const canvas = this.canvas;
      canvas.classList.remove('office-space-in');
      // 같은 움직임을 처음부터 다시 걸려면 한 번 읽어 준다.
      void canvas.offsetWidth;
      canvas.classList.add('office-space-in');
    }
    this.wake();
  }

  /**
   * 다른 공간으로 가는 문을 지난다(문 앞에서 F, 문에 대고 걷기, 문 앞에서 그 문 누르기): 건너편 문 앞에 서고, 보는 공간이 바뀐다.
   * 닿는 문이 없거나 건너편에 설 자리가 없으면 false. only 를 주면 그 문(벽붙이 id)만 본다 — 누른 문이 아닌 옆 문으로 지나가지 않게.
   */
  private passWay(only?: string): boolean {
    if (this.disposed || this.seatId !== null || this.deco.getState().edit.on) return false;
    const way = officePortalInReach(this.grid, only === undefined ? this.ways : this.ways.filter((item) => item.id === only), this.walker);
    if (!way) return false;
    const walker = this.walker;
    if (this.chairs.towing) { this.chairs.throughDoor(way); this.mustTell = true; }
    walker.x = way.to.x; walker.z = way.to.z; walker.dir = way.dir;
    walker.path = []; walker.goal = null; walker.moving = false;
    this.wayPush = 0;
    // 카메라는 따라 미끄러지지 않고 바로 건너간다.
    this.snapCamera = true;
    this.pushRoom();
    this.wake();
    return true;
  }

  /** '자리 이름 보기'를 켜고 끈다(걸어 다니는 동안의 이름표. 꾸미는 동안에는 늘 보인다). */
  setSeatNames(on: boolean): void {
    if (this.disposed || this.seatNamesOn === on) return;
    this.seatNamesOn = on;
    this.syncSeatLabels();
  }

  /**
   * 나를 뺀 명단의 사람들을 받는다(이름 · 책상에 해 둔 것 · 캐릭터 그림). 같은 값이면 아무 일도 하지 않는다. 책상에 올린 것이 바뀐
   * 사람의 책상만 새로 짓고, 모니터 수가 바뀌었을 때만 가구를 다시 짓는다. 빈 목록이면 혼자 보는 사무실로 돌아간다.
   */
  setMembers(members: readonly OfficeMember[]): void {
    if (this.disposed || !this.scene) return;
    const was = this.members;
    if (members.length === was.length && members.every((one, at) => one === was[at]
      || (one.id === was[at].id && one.name === was[at].name && one.avatar === was[at].avatar && officePersonDeskSame(one.desk, was[at].desk)))) {
      if (members.every((one, at) => officeTitleSame(one.title, was[at].title) && !!one.noPrank === !!was[at].noPrank)) return;
      // 칭호나 '장난 받지 않기'만 바뀌었다: 사람의 목록만 다시 준다(책상 · 가구 · 자리 이름표는 그대로다).
      this.members = members;
      this.people?.sync(members);
      this.syncCat();
      this.stir();
      return;
    }
    this.takeMembers(members);
    this.syncMembers();
  }

  /** 내 계정 id. 명단에 내가 섞여 와도 내 책상을 남의 것으로 한 번 더 그리지 않고, 이름표가 '나'를 알아본다. */
  setMyId(id: string): void {
    if (this.disposed || !this.scene || id === this.myId) return;
    this.chairs.clear();
    this.myId = id;
    this.lab?.setMe(id);
    this.takeMembers(this.members);
    this.syncMembers();
  }

  /** 내 이름표. 접두사와 도전과제 칭호는 따로 표시하며 미리 보기 중에도 접두사를 유지한다. */
  setMyTitle(prefix: OfficeTitle | null, badge: OfficeRecordBadge | null = null): void {
    if (this.disposed || !this.people) return;
    const name = this.nameOf(this.myId) ?? '';
    this.people.self(prefix || badge ? { name, title: prefix, badge } : null, name);
    this.stir();
  }

  /** 명단이나 내 id 가 바뀌었다: 남들의 책상을 맞추고 이름표를 다시 고른다(가구는 그대로라 syncSeatLabels 가 스스로는 알지 못한다). */
  private syncMembers(): void {
    this.labelProps = null;
    this.syncDeco();
  }

  /**
   * 세울 수 있는 사람들(이름 · 그림)을 받는다. 명단(setMembers)을 받으면 그 사람들로 저절로 바뀌므로 따로 부르지 않아도 된다 — 책상 없이
   * 사람만 넣을 때 쓴다. 정말 세울지, 걷는 모습인지 앉은 모습인지는 통로의 소식(applyLive)이 정한다.
   */
  setPeople(shown: readonly OfficeShownPerson[]): void {
    if (this.disposed || !this.people) return;
    this.people.sync(shown);
    this.stir();
  }

  /** 시험용 인물들의 이름과 모습(domain/officeDummies.ts). 명단과 따로라 책상 · 자리 이름표 · 사람 수에는 들지 않는다. 걷고 노는 것은 applyLive 로 온다. */
  setDummies(shown: readonly OfficeShownPerson[]): void {
    if (this.disposed || !this.people) return;
    this.people.syncDummies(shown);
    this.stir();
  }

  /** 시험용 인물들이 보는 무대의 지금: 모두의 걷기 계산의 자리(첫째가 나)와 놀이의 모습. */
  dummyWorld(): OfficeDummyWorld | null {
    const { people, play, grid } = this;
    return this.disposed || !people || !play ? null : { grid, turn: this.builtTurn, people: this.playPeople(), mine: play.mine(), poseOf: (u) => play.poseOf(u), told: (s) => people.told(s) };
  }

  /**
   * 통로의 소식 하나(누가 보고 있나 · 움직였다 · 앱을 켜 두었다 · 통로가 끊겼다). 서버의 신호(signal)는 무대의 일이 아니다. 무대를 새로 만들면
   * (그래픽 연결이 끊겼다 돌아왔다) 앞의 소식은 남지 않는다 — 마지막 here 와 online, 그리고 열려 있던 창문들({ k: 'n' })을 다시 넣어 준다.
   */
  applyLive(event: OfficeLiveEvent): void {
    if (this.disposed) return;
    // 통로가 끊겨도(가려지고 20초 · 연결이 끊김) 내 운동은 이어진다 — 남의 기구만 잊는다(돌려 두기가 의도 — render/BaePlay.ts 의 GYM_ 머리말).
    if(event.t==='status'&&!event.on){this.lab?.offline();this.motion?.audience(0,false)}
    if (event.t === 'motion') { this.people?.apply(event); return; }
    if (event.t === 'deed') { this.hearDeed(event.u, event.deed); return; }
    this.greetNew(event);
    if (event.t === 'here' || event.t === 'status') this.catHears = true;
    const { people } = this;
    if (!people) return;
    const seatChange=event.t==='move'&&(event.move.k==='c'||people.told(event.s)?.k==='c');
    const before = event.t === 'here' ? people.present().map(({ u }) => u) : [], changed = people.apply(event);
    if(changed&&(event.t==='here'||event.t==='status'||seatChange))this.syncClubSeats();
    this.yieldSeat();
    if (event.t === 'here' || event.t === 'status') this.smokers.keep((u) => people.knows(u));
    if (event.t === 'here' || event.t === 'status') for (const u of [...this.hands.keys()]) if (!people.knows(u)) this.hands.delete(u);
    if (this.catHears) { this.catHears = false; this.syncCat(); }
    if (changed) this.stir();
    // 장외로 날아간 사람이 정말 다시 움직였다(같은 소식이 한 번 더 온 것이 아니다): 그 사람의 'back' 을 놓쳤어도 돌아온 것이다.
    if (changed && event.t === 'move') { const u = people.linked(event.s)?.u; if (u) this.lab?.moved(u); }
    this.playFollows(event, changed, before);
  }

  /**
   * 새로 온 사람에게 지금 열려 있는 창문 · 테라스 문을 한 번 알린다. 모두가 알리면 사람 수만큼 나가므로, 그 전부터 있던 사람들(나도) 가운데
   * 계정 id 가 가장 앞인 한 사람만이다. 장난을 받는다고 올린 사람(j)만 센다 — 옛 앱은 알릴 줄 모른다. 저마다 따로 정하므로 드물게 둘이 같은
   * 것을 알릴 수 있지만, 전부를 그대로 다시 맞추는 것이라 괜찮다. 내가 막 들어온 동안에는 하지 않는다: 먼저 와 있던 사람들이 내게는 새로 온
   * 사람으로 보이고, 끊겨 있던 사이의 일은 내가 모른다(그들이 알려 준다).
   */
  private greetNew(event: OfficeLiveEvent): void {
    if (event.t === 'status') {
      this.livePace = event.pace;
      // 끊긴 동안에는 남들이 무대에 없다: 그들이 들고 있던 물건도 '사라진 사람'의 것이다. 다시 이어지면 든 사람이 저마다 한 번 더 알린다(greetThing).
      if (event.on) this.lineSince ??= performance.now(); else { this.lineSince = null; this.lineHere = new Set(); this.thingsHere(new Set()); }
    }
    if (event.t !== 'here') return;
    // 시험용 인물은 통로의 사람이 아니다: 세지 않고, 이어져 있지 않은 동안 그들만 나타난 것은 듣지 않은 것과 같다.
    const people = event.people.filter((one) => !isOfficeDummy(one.u));
    if (people.length === 0 && event.people.length > 0 && this.lineSince === null) return;
    const before = this.lineHere, settled = performance.now() - (this.lineSince ??= performance.now()) > OFFICE_NEWCOMER_MS;
    this.lineHere = new Set(people.map((one) => one.s));
    this.thingsHere(new Set(event.people.map((one) => one.u)));
    // 내가 피우는 담배와 내가 든 물건은 나만 안다: 새로 온 사람에게 한 번 알린다(창문과 달리 저마다 제 것을).
    const burns = this.smokers.left(OFFICE_SMOKE_ME, performance.now()), fresh = people.some((one) => one.u !== this.myId && !before.has(one.s));
    this.motion?.audience(people.length, fresh, people.some((one) => !one.m));
    if (burns > 0 && fresh) this.options.onDeed?.({ v: 1, k: 'k', t: burns });
    if (fresh) { this.greetThing(); this.lab?.greet(); this.cat?.welcome(); }
    // 사무실 불(v1.172.0): 새로 온 사람에게 내 손전등을 알리고, 불이 꺼져 있으면 그것도 알린다 — 창문과 달리 먼저 와 있던 사람 모두가
    // 알린다(옛 앱은 불을 모르므로 '가장 앞의 한 사람'을 고를 수 없다. 같은 것을 여럿이 알려도 그대로 맞출 뿐이다).
    if (fresh && this.lightsDark) {
      this.sendHand(true);
      if (settled) this.options.onDeed?.({ v: 1, k: 'i', o: 0 });
    }
    if (!settled || !this.ventsTouched || !this.gas || people.every((one) => before.has(one.s))) return;
    if (people.some((one) => one.j && before.has(one.s) && one.u < this.myId)) return;
    this.options.onDeed?.({ v: 1, k: 'n', w: this.gas.vents().filter((vent) => vent.open).slice(0, OFFICE_DEED.vents).map((vent) => vent.id) });
  }

  /** 남이 한 번 한 일(u 는 그 사람의 계정 id). 여기서 다시 알리지 않는다. */
  private hearDeed(u: string, deed: OfficeLiveDeed): void {
    // 고양이의 일은 창이 가려져 있어도 듣는다: 돌아왔을 때 모두와 같은 데에 있게.
    if (deed.k === 'd') { this.cat?.hear(u, deed); return; }
    if (deed.k === 'i') { this.applyDark(deed.o === 0, u); return; }
    if (deed.k === 'h') {
      if (u !== this.myId) this.hands.set(u, deed.a === undefined ? { o: deed.o } : { o: deed.o, a: deed.a });
      if (this.lightsDark) this.wake();
      return;
    }
    if (deed.k === 'r') {
      // 남이 라이터를 켰다: 그 사람 앞에 불꽃이 켜진다. 불을 붙일지는 그 사람의 PC 가 정해 알린다(k:'x'). 시험용 인물은 이 화면에만 있으므로
      // 이 PC 가 정하고 알리지 않는다. 창이 가려져 있으면 넘긴다(x 와 같이).
      if (this.loop && u !== this.myId && this.people?.knows(u)) {
        this.fire?.lighter(u, isOfficeDummy(u), false);
        this.people.quip(u, '찰칵');
        this.did(u, 'lighter');
        this.stir();
      }
      return;
    }
    if (deed.k === 'x') {
      // 남이 방구에 불을 붙였다: 내 가스의 그 자리 둘레에 붙인다. 창이 가려져 있으면(그리지 않는다) 넘긴다 — 돌아왔을 때 지난 불이 붙지 않게.
      if (this.loop && u !== this.myId && this.people?.knows(u)) { this.fire?.hear(deed.x, deed.z, performance.now() / 1000); this.stir(); }
      return;
    }
    if (deed.k === 'f') this.hearFart(u, deed);
    else if (deed.k === 'k') this.hearSmoke(u, deed.t);
    else if (deed.k === 'w') this.hearVents((id) => (id === deed.p ? deed.o === 1 : null));
    else if (deed.k === 'n') this.hearVents((id) => deed.w.includes(id));
    else if (deed.k === 'o') this.hearThing(u, deed);
    else if (deed.k === 'j') {
      if (this.loop && u !== this.myId && this.chairs.apply(u, deed)) this.stir();
    }
    else if (deed.k === 'e') { if (this.loop && this.people?.knows(u)) {
      const sunk = deed.a === 'back' && !!this.lab?.draining(u);
      if (sunk) this.people.quip(u, '푸하!');
      this.lab?.hear(u, deed);
      const pipe = sunk && deed.a === 'back' && deed.p ? this.bowls().find((one) => one.id === deed.p) : undefined;
      if (pipe) this.surface(u, pipe);
    } }
    else this.playDeed(u, deed);
  }

  /** 남의 방구: 그 사람의 색으로 구름이 나오고, 머리 위에 '뿡~'이 뜨며 들썩인다. 창이 가려져 있으면(그리지 않는다) 넘긴다 — 돌아왔을 때 한꺼번에 나오지 않게. */
  private hearFart(u: string, deed: Extract<OfficeLiveDeed, { k: 'f' }>): void {
    const fart = parseOfficeFart({ x: deed.x, z: deed.z, dir: deed.d, color: deed.h, amount: OFFICE_FART_AMOUNT }), now = performance.now();
    if (!fart || !this.gas || !this.loop || now - (this.heardFarts.get(u) ?? -Infinity) < OFFICE_HEARD_FART_MS) return;
    this.heardFarts.set(u, now);
    if (!this.gas.fart(fart)) return;
    this.people?.quip(u, '뿡~');
    if (!this.reduce) this.people?.hop(u);
    this.did(u, 'fart');
    this.stir();
  }

  /** 남이 만진 창문 · 테라스 문을 내 화면에도 맞춘다. want 는 id 마다 열려야 하는지(null 이면 그대로). 내 사무실에 없는 것은 저절로 빠진다. */
  private hearVents(want: (id: string) => boolean | null): void {
    const gas = this.gas, scene = this.scene;
    if (!gas || !scene) return;
    this.ventsTouched = true;
    const turned = gas.vents().filter((vent) => { const open = want(vent.id); return open !== null && open !== vent.open; }).map((vent) => [vent.id, !vent.open] as const);
    if (turned.length === 0) return;
    for (const [id, open] of turned) { gas.setVentOpen(id, open); scene.setVentOpen(id, open); }
    this.pushAir();
    this.wake();
  }

  /**
   * 누가 말했다(나도 된다): 머리 위에 말풍선을 5초 띄운다. 화면 밖은 가장자리에 띄우고 다른 공간이면 onSpeechAway 로 넘긴다. 창이 가려져 있으면
   * (그리지 않는다) 아무것도 하지 않는다 — 한참 뒤에 돌아왔을 때 옛말이 떠오르지 않게. 그동안의 말은 채팅 목록에 있다.
   */
  sayOf(userId: string, text: string): void {
    if (this.disposed || !this.people || !this.loop) return;
    if (userId === this.myId) this.cat?.touch();
    this.cat?.heard(userId, text);
    if (this.people.say(userId, text)) this.stir();
    else if (userId !== this.myId) this.options.onSpeechAway?.(userId, text);
  }

  /**
   * 지금 선(앉은) 자리 — 통로에 붙을 때와, 창이 가려지거나 사무실을 떠날 때 넘긴다. 걷던 중이어도 선 것으로 준다(가려진 동안에는 걷지
   * 않는다). 돌아와 이어 걸으면 onMove 로 다시 알린다.
   */
  liveSpot(): OfficeLiveMove {
    // 들려 있거나 굴러가던 중이면 먼저 바닥에 내려선다: 그 자리가 남들이 볼 내 자리다.
    if (this.heldState()) this.play?.clear();
    this.mustTell = false;
    return this.reporter.stand({ walker: this.walker, seat: this.seatId }, performance.now());
  }

  /** 명단을 받아 적고, 그린 소품의 그림을 장면에 맞춘다: 새 그림 · 달라진 그림만 풀어 올리고, 없어진 그림과 떠난 사람의 그림은 치운다. */
  private takeMembers(members: readonly OfficeMember[]): void {
    const scene = this.scene;
    if (!scene) return;
    const others = members.filter((one) => one.id !== this.myId), arts = new Set<string>();
    this.members = members;
    this.people?.sync(members);
    this.deskPeople = others.map(({ id, desk }) => ({ id, mine: parseOfficeMyDesk(desk) ?? null }));
    // 이름이나 크기가 틀린 그림은 그 낱장만 버린다(그 그림으로 올린 소품은 그려지지 않는다).
    for (const { id, desk } of others) for (const art of parseOfficeDeskArts(desk?.arts) ?? []) {
      // 또렷한 그림(fine)이 있으면 그것이 곧 그 그림이다(16점 그림은 그것을 줄인 것이다).
      const key = officeDeskArtKey(id, art.id), text = art.fine ?? art.data;
      if (this.memberArts.get(key) !== text) {
        const pixels = officeDeskArtPixels(art);
        if (!pixels || !scene.setDeskArt(key, pixels)) continue;
        this.memberArts.set(key, text);
      }
      arts.add(key);
    }
    for (const key of [...this.memberArts.keys()]) if (!arts.has(key)) { scene.dropDeskArt(key); this.memberArts.delete(key); }
  }

  /**
   * 자리 이름표를 지금의 배치 · 꾸미기 상태 · 설정에 맞춘다. 달라진 것이 있으면 한 장 다시 그린다.
   * hauled 는 지금 끌어 옮겨 보이는 가구들의 가운데(syncDeco 가 movePropTo 에 준 값) — 배치는 놓을 때 바뀌므로, 끄는 동안의 이름표는 이것을 따라간다.
   */
  private syncSeatLabels(hauled?: ReadonlyArray<{ id: string; cx: number; cz: number }>): void {
    const labels = this.seatLabels;
    if (!labels || this.disposed) return;
    const { deco, edit } = this.deco.getState(), shown = edit.on || this.seatNamesOn, props = deco.layout.props;
    // 꾸미는 동안에는 마우스를 움직일 때마다 불린다: 가구나 내 자리가 달라졌을 때만 다시 고른다.
    if (props !== this.labelProps || deco.mySeat !== this.labelSeat) {
      this.labelProps = props; this.labelSeat = deco.mySeat;
      // 내 id 를 받았으면(같이 보는 사무실) 자리마다 주인의 이름이다. 명단이나 내 id 가 바뀌어도 이 줄에 다시 온다(syncMembers).
      // 오늘 휴가인 사람의 자리에는 ' · 휴가'가 붙는다(setLeave).
      this.labelList = officeSeatLabelsLeave(
        this.myId ? officeSeatLabelsFor(props, this.myId, this.nameOf) : officeSeatLabels(props, deco.mySeat, this.options.userName ?? ''), props, this.leave,
      );
    }
    let list = this.labelList;
    if (shown && hauled && hauled.length > 0 && list.length > 0) {
      const moved = new Map<string, { dx: number; dz: number }>();
      for (const item of hauled) {
        if (!list.some((label) => label.id === item.id)) continue;
        const prop = props.find((one) => one.id === item.id), size = prop ? officePropSize(prop) : null;
        if (prop && size) moved.set(item.id, { dx: item.cx - (prop.x + size.w / 2), dz: item.cz - (prop.z + size.d / 2) });
      }
      list = officeSeatLabelsMoved(list, moved);
    }
    // 내가 앉아 있는 자리의 이름표는 머리 위로 올린다(꼬리 끝이 머리에 닿지 않게).
    list = officeSeatLabelsSat(list, this.seatId);
    // 남이 앉아 있는 자리도 같다. 다만 머리 위에 이름이 떠 있는 사람(사무실을 보고 있다)의 자리는 이름표를 감춘다 — 같은 이름이 겹쳐 뜬다.
    // 꾸미는 동안의 이름표는 누구의 자리인지를 보는 것이라 남긴다.
    for (const [seat, as] of this.people?.seatsTaken() ?? []) list = as === 'walk' && !edit.on ? list.filter((label) => label.id !== seat) : officeSeatLabelsSat(list, seat);
    // 보이지 않는 공간의 자리는 이름표도 그리지 않는다.
    const scene = this.scene;
    if (shown && scene && this.viewSpace !== null) list = list.filter((label) => scene.spaceShows(label.x, label.z));
    // 꾸미는 동안에는 어느 방이 테라스인지 무대에서도 보인다(방 목록에만 적혀 있던 것 — 걷는 화면에는 띄우지 않는다).
    if (edit.on) {
      if (deco.layout.rooms !== this.tagRooms) { this.tagRooms = deco.layout.rooms; this.tagList = officeTerraceTags(deco.layout.rooms); }
      if (this.tagList.length) list = [...list, ...this.tagList];
    }
    if (labels.set(list, shown)) this.wake();
  }

  /** 이름표에 적을 이름: 밖에서 준 팀원 목록(nameOf)이 먼저, 없으면 내 이름과 명단의 이름. */
  private readonly nameOf = (id: string): string | null | undefined =>
    this.options.nameOf?.(id) ?? (id === this.myId ? this.options.userName : this.members.find((one) => one.id === id)?.name ?? officeDummyName(id));

  /** 내가 선 방이 바뀌었으면 알린다(제목 아래의 방 이름). */
  private pushRoom(): void {
    // 의자 탑승 중에는 카메라와 표시할 방만 옮긴다. 원래 자리의 소유권과 착석 신호는 유지한다.
    const focus = this.chairs.pose(this.myId) ?? this.walker;
    const room = officeRoomAt(this.grid, Math.floor(focus.x), Math.floor(focus.z));
    if (room === this.shownRoom) return;
    this.shownRoom = room;
    // 내가 있는 공간도 방을 따라간다(바닥 밖에 잠깐 걸친 동안에는 앞의 공간 그대로).
    if (room >= 0) {
      const space = officeSpaceOfRoom(this.spaces, room);
      if (space !== this.space) { this.space = space; this.syncSpace(true); }
    }
    this.options.onRoom?.(room);
  }

  /** 방구를 뀐다(G 와 '방구' 단추). 누를 때마다 한 번이고, 0.8초 안에 다시 누른 것은 넘긴다. 뀌었으면 true. */
  fart(): boolean {
    const gas = this.gas;
    if (this.disposed || this.lost || this.open || this.deco.getState().edit.on || !gas) return false;
    const now = performance.now();
    if (now - this.lastFart < OFFICE_FART_COOLDOWN * 1000) return false;
    const fart = officeFart(this.walker, this.art.getState().gas ?? OFFICE_GAS_DEFAULT_COLOR);
    if (!gas.fart(fart)) return false;
    this.lastFart = now;
    recordActivity(this.myId, 'fart');
    if (!this.reduce) this.hop = OFFICE_HOP_SECONDS;
    this.say('뿡~');
    this.did(this.myId, 'fart');
    this.wake();
    this.options.onDeed?.({ v: 1, k: 'f', x: fart.x, z: fart.z, d: fart.dir, h: fart.color });
    this.cat?.smell(fart);
    return true;
  }

  /** 창문·테라스 문을 여닫는다(앞에서 F, 또는 누르기). 환기구가 아니면 false. */
  private toggleVent(id: string): boolean {
    const gas = this.gas, scene = this.scene;
    if (!gas || !scene || this.disposed) return false;
    const open = !gas.ventOpen(id);
    if (!gas.setVentOpen(id, open)) return false;
    scene.setVentOpen(id, open);
    this.ventsTouched = true;
    this.pushAir();
    this.wake();
    this.options.onDeed?.({ v: 1, k: 'w', p: id, o: open ? 1 : 0 });
    return true;
  }

  /** 내 머리 위에 잠깐 뜨는 말('뿡~' · '콜록' · '후우~'). 남의 것과 같은 층에 놓여 곁의 이름표 · 말풍선을 비킨다. 그리지 않는 동안에는 띄우지 않는다. */
  private say(text: string): void {
    if (!this.loop) return;
    this.people?.quip(this.myId, text);
    this.wake();
  }

  /** 내가 선 방의 공기가 앞서 알린 것과 달라졌으면 알린다. */
  private pushAir(): void {
    const gas = this.gas;
    if (!gas) return;
    const air = gas.airAt(this.walker.x, this.walker.z), shown = this.shownAir;
    if (shown && shown.level === air.level && shown.pct === air.pct && shown.venting === air.venting && shown.ventable === air.ventable && shown.haze === air.haze && shown.smoky === air.smoky) return;
    this.shownAir = air;
    this.options.onAir?.(air);
  }

  private gasStats(): ReturnType<OfficeDevHandle['stats']>['gas'] {
    const gas = this.gas, air = gas ? gas.airAt(this.walker.x, this.walker.z) : null;
    return {
      live: !!gas?.live, cells: gas?.activeCells ?? 0, level: air?.level ?? 0, pct: air?.pct ?? 0, venting: !!air?.venting,
      open: gas ? gas.vents().filter((vent) => vent.open).map((vent) => vent.id) : [],
      stepMs: this.gasSteps ? this.gasMs / this.gasSteps : 0, steps: this.gasSteps,
      here: gas ? gas.densityAt(this.walker.x, this.walker.z) : 0, color: this.art.getState().gas ?? OFFICE_GAS_DEFAULT_COLOR,
    };
  }

  /** 사무실 위에 무엇이 열렸는지(닫혔으면 null). 열려 있는 동안 무대는 키를 받지 않는다(F 로 보드 패널 닫기만). */
  setOpen(open: OfficeOpenKind | null): void {
    if (this.disposed || this.open === open) return;
    // 마우스로 시점을 끌던 중에 무엇이 열리면 그 끌기는 여기서 끝낸다(가까운 방향에 선다).
    if (open !== null) this.setFirstPerson(false);
    if (open !== null) this.quitPlay();
    if (open !== null) this.endViewDrag();
    this.open = open;
    // 열리는 순간 누르고 있던 이동키는 keyup 을 받지 못할 수 있다. 눌린 채로 남지 않게 비운다.
    this.dropKeys();
    if (open === 'habitat') {
      this.setTankRate(0);
      this.lab?.stop();
      this.chairs.cancel();
      this.walker.path.length = 0;
      this.walker.goal = null;
      this.walker.moving = false;
      this.walker.walkT = 0;
      this.mustTell = true;
      this.windowsBehind = false;
    }
    this.canvas.style.cursor = '';
    this.wake();
  }

  /** 보드에 그릴 내용이 바뀌었다: 벽에 걸린 판을 다시 그리고 한 장 그린다. */
  setBoards(content: OfficeBoardContent): void {
    if (this.disposed) return;
    const before = this.boards;
    this.boards = content;
    let painted = false;
    for (const face of this.faces.values()) {
      // 달라진 판만 다시 그린다(획이 많은 화이트보드를 일정이 바뀔 때마다 다시 그리지 않게).
      if (face.kind === 'notice') { if (before.notice === content.notice) continue; }
      else if (face.kind === 'calendar') { if (before.month === content.month) continue; }
      else {
        const number = officeBoardNumber(face.id);
        if (before.whiteboardBg === content.whiteboardBg && (number === null || before.whiteboards.get(number) === content.whiteboards.get(number))) continue;
      }
      paintOfficeBoardFace(face, content);
      painted = true;
    }
    if (painted) this.wake();
  }

  /** 숫자키(1~3)와 가장자리 단추: 어디에 서 있든 그 보드를 바로 연다. desk 는 '사무실을 열면 내 자리 화면부터'의 길이다(내 자리 화면을 연다). 열었으면 true. */
  quick(target: OfficeQuickTarget): boolean {
    if (this.disposed || this.lost || this.open || this.deco.getState().edit.on) return false;
    if (this.heldState()) return false;
    if (target === 'desk') { this.openDesk(true); return true; }
    const item = officeQuickBoard(this.grid, this.deco.getState().deco.layout.wallItems, target);
    if (!item) {
      this.options.onNotice?.(`${officeBoardTitle(target)}: 벽에 붙어 있지 않아요. 꾸미기에서 벽에 붙일 수 있어요.`);
      return false;
    }
    this.openBoard(item);
    return true;
  }

  /**
   * 내 책상 꾸미기 패널을 열어 달라고 알린다(오른쪽 위의 단추 · 내 책상 누르기). 내 자리가 있으면 거기에 앉혀 놓는다 — 화면이 내 책상을
   * 비추고, 닫고 돌아오면 내 자리다. 꾸미는 동안이나 다른 것이 열려 있으면 열지 않는다. 열었으면 true.
   */
  myDesk(): boolean {
    if (this.disposed || this.lost || this.open || this.deco.getState().edit.on) return false;
    if (this.heldState()) return false;
    const mine = this.seatOf(this.deco.getState().deco.mySeat);
    if (mine && this.seatId !== mine.id) {
      // 내 자리가 지금 보이지 않는 공간에 있으면(테라스에서 눌렀다) 화면이 그 공간으로 넘어간다 — 무슨 일이 일어났는지 한 줄로 알린다.
      const away = !!this.scene && this.viewSpace !== null && !this.scene.spaceShows(mine.x, mine.z);
      this.sit(mine);
      if (away) this.options.onNotice?.(OFFICE_MYDESK_AWAY_NOTICE);
    }
    this.dropKeys();
    this.options.onOpenMyDesk?.();
    return true;
  }

  /**
   * 마우스가 가리키는 임자 있는 책상(내 것 · 남의 것). 여럿이 걸리면 시선이 먼저 닿는(화면에서 앞에 보이는) 것이고, 보이는 공간의 것만이다 —
   * 모니터를 가리키면 시선이 떨어지는 바닥은 책상 뒤라, 공간은 바닥이 아니라 책상의 자리로 본다. screen 은 모니터(낙서 · 쪽지)에 닿았는지.
   */
  private deskAimed(point: OfficeAim): { person: string; screen: boolean } | null {
    const mine = this.deskShown?.view;
    let best: { person: string; screen: boolean } | null = null, near = Infinity;
    for (const view of [...(mine ? [{ ...mine, person: this.myId }] : []), ...(this.othersShown?.views ?? [])]) {
      const hit = officeDeskHit(view.desk, view.screens, point), rect = hit && hit.far < near ? officePropRect(view.desk) : null;
      if (!hit || !rect || (this.scene && !this.scene.spaceShows((rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2))) continue;
      best = { person: view.person, screen: hit.screen }; near = hit.far;
    }
    return best;
  }

  /** 마우스가 내 책상을 가리키는지(누르면 내 책상 패널이 열린다). 내 책상이 없거나 무엇이 열려 있으면 아니다. */
  private myDeskSeen(point: OfficeAim): boolean {
    return !this.open && this.deskAimed(point)?.person === this.myId;
  }

  /** 책상을 눌렀다: 남의 책상은 그 책상의 창, 내 책상은 온 것이 있으면 그 창 · 없으면 내 책상 패널. 할 일이 없는 데를 눌렀으면 false. */
  private pressDesk(point: OfficeAim): boolean {
    const whose = this.open ? null : this.spotAimed(point);
    if (whose !== null && this.openSpot(whose)) return true;
    if (!this.myDeskSeen(point)) return false;
    this.myDesk();
    return true;
  }

  /** 시작이 중간에 실패했을 때도 불린다. 그래서 무엇이든 아직 없을 수 있다. */
  dispose(): void {
    if (this.disposed) return;
    this.putOut();
    this.closeActs();
    this.play?.clear();
    this.play = null;
    this.endThings();
    this.endCat();
    this.disposed = true;
    this.setTankRate(0);
    this.tankGlass = null;
    liveStages = Math.max(0, liveStages - 1);
    this.light?.dispose();
    this.light = null;
    this.fire?.dispose();
    this.fire = null;
    this.loop?.dispose();
    this.loop = null;
    this.offActivity?.();
    this.offDeco?.();
    this.offDeco = null;
    this.offArt?.();
    this.offArt = null;
    this.offDesk?.();
    this.offDesk = null;
    this.deco.setStanders(() => []);
    this.deco.setHere(() => null);
    this.deco.setSeen(null);
    this.deco.setModelCheck(null);
    this.gas = null;
    this.resizeObserver?.disconnect();
    this.themeObserver?.disconnect();
    window.removeEventListener('keydown',this.onPreviewCapture,true);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('focusin', this.onFocusIn);
    window.removeEventListener('focusout', this.onFocusOut);
    const canvas = this.canvas;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerCancel);
    canvas.removeEventListener('lostpointercapture', this.onPointerCancel);
    canvas.removeEventListener('pointerleave', this.onPointerLeave);
    canvas.removeEventListener('wheel', this.onWheel);
    this.listenViewMouse(false);
    // 아래에서 그래픽 연결을 일부러 끊는다. 그 전에 떼어서, 화면을 떠나는 것이 '끊김'으로 보고되지 않게 한다.
    canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.dropKeys();
    this.iceBlocks?.dispose(); this.iceBlocks=null;
    this.people?.dispose();
    this.people = null;
    this.deckDetails.dispose();
    this.scene?.dispose();
    this.scene = null;
    this.seatLabels?.dispose();
    this.seatLabels = null;
    this.faces.clear();
    this.rainPass?.dispose();
    this.blitScene.clear();
    this.blitGeometry?.dispose();
    this.blitMaterial?.dispose();
    this.motion?.dispose();this.motion=null;
    this.chairs.clear();
    this.lab?.dispose();this.lab=null;
    this.offWeather?.();
    this.offRenderSettings?.();
    this.offQuality?.();
    this.resetTerracePace();
    this.terrace?.dispose();
    this.terrace = null;
    this.lowTarget?.dispose();
    if (this.devHandle) {
      window.__bflowOfficeLeft = { geometries: this.renderer.info.memory.geometries, textures: this.renderer.info.memory.textures, live: liveStages };
      if (window.__bflowOffice === this.devHandle) delete window.__bflowOffice;
    }
    this.renderer.dispose();
    // 이미 끊긴 연결에는 끊는 기능이 남아 있지 않다. 다시 요청하면 경고만 찍힌다.
    if (!this.renderer.getContext().isContextLost()) this.renderer.forceContextLoss();
    canvas.remove();
  }

  /** 멈춰 있던 반복 그리기를 깨운다(키를 눌렀거나 갈 곳이 생겼을 때). */
  private wake(): void {
    this.busy = true;
    this.mustDraw = true;
    this.loop?.setStill(false);
  }

  /** 남의 소식이 왔다: 반복만 깨운다. 그릴 것이 있는지는 그 장이 정한다(보이지 않는 사람이 걷는 동안 같은 그림을 다시 그리지 않는다). */
  private stir(): void {
    this.busy = true;
    this.loop?.setStill(false);
  }

  /** 누르고 있던 이동키와 Shift 를 놓은 것으로 친다(keyup 을 받지 못할 수 있는 자리에서 부른다). */
  private dropKeys(): void {
    this.keys.clear();
    this.running = false;
  }

  private walkTo(x: number, z: number): boolean {
    const target = sendOfficeWalker(this.walker, this.grid, x, z);
    if (!target) return false;
    this.scene?.showMark(target.x, target.z);
    this.wake();
    return true;
  }

  // ─── 손님이 직접 그려 놓은 그림(v1.164.0) ───

  /**
   * 손님이 그려 놓은 것 전부(사람 → 묶음, 서버에 그 자리가 없으면 null). 그림을 먼저 올리고(점만 바뀐 그림은 놓인 것이 함께 바뀐다) 놓인 것이
   * 달라졌거나 새 그림이 생겼을 때만 가구를 다시 짓는다. 손님의 것이 없으면 무대는 그 전과 같다.
   */
  setGuests(decos: ReadonlyMap<string, OfficeGuestDecoRead> | null): void {
    const scene = this.scene;
    if (!scene || this.disposed) return;
    // 그림마다 앞 · 옆 · 뒤의 글을 함께 견준다: 옆면 · 뒷면만 바뀌어도 다시 올린다(세운 그림은 보는 방향에 따라 그 면이 보인다).
    const next = new Map<string, OfficeSavedArtPiece>(), markOf = (piece: OfficeSavedArtPiece) => `${piece.data}|${piece.side ?? ''}|${piece.back ?? ''}`;
    for (const [person, deco] of decos ?? []) for (const piece of deco.arts) next.set(officeGuestArtKey(person, piece.id), piece);
    let fresh = false;
    for (const [key, piece] of next) {
      const mark = markOf(piece);
      if (this.guestArts.get(key) === mark) continue;
      const shape = officeArtShape(officeArtOfKey(key)), size = shape ? shape.w * shape.h * 4 : 0;
      const pixels = (text: string | undefined): OfficePixels | null => {
        const bytes = shape && text !== undefined ? officeBase64ToBytes(text, size) : null;
        return shape && bytes ? { w: shape.w, h: shape.h, data: bytes } : null;
      };
      const front = pixels(piece.data);
      // 빈 면은 넘기지 않는다(그쪽에서도 앞면이 보인다) — 내 그림과 같은 규칙(officeArtFacesShown).
      if (!front || !scene.setArt(key, front, officeArtFacesShown({ side: pixels(piece.side) ?? undefined, back: pixels(piece.back) ?? undefined }))) continue;
      if (!this.guestArts.has(key)) fresh = true;
      this.guestArts.set(key, mark);
    }
    const props = officeGuestProps(decos ?? new Map<string, OfficeGuestDecoRead>());
    const moved = props.length !== this.guestProps.length || props.some((prop, at) => {
      const was = this.guestProps[at];
      return prop.id !== was.id || prop.kind !== was.kind || prop.x !== was.x || prop.z !== was.z || prop.rot !== was.rot;
    });
    this.guestProps = props;
    this.guestOf = new Map([...(decos ?? [])].flatMap(([person, deco]) => deco.items.map((item) => [`g:${person}:${item.id}`, { person, item: item.id }] as const)));
    let picked = false;
    if (this.guestPick) {
      const still = props.find((prop) => prop.id === this.guestPick?.prop.id);
      if (still) this.guestPick = { ...this.guestPick, prop: still }; else this.pickGuest(null, false);
      picked = true;
    }
    if (moved || fresh) this.applyProps();
    // 더 쓰지 않는 그림을 치운다(놓인 것을 다시 지은 뒤에). 손님이 꾸미는 동안에는 그 상자의 배치가 아직 쓸 수 있어 남긴다.
    if (this.deco === this.options.deco) for (const key of [...this.guestArts.keys()]) if (!next.has(key)) { scene.dropArt(key); this.guestArts.delete(key); }
    if (picked) this.syncDeco();
  }

  /** 손님이 그림을 놓는 동안 꾸미기 입력과 미리 보기를 받을 상자(null 이면 사무실의 상자로 돌아간다). 그 상자의 배치는 방 · 벽을 같은 것으로 쓴다. */
  setEditDeco(store: OfficeDecoStore | null): void {
    const next = store ?? this.options.deco;
    if (this.disposed || next === this.deco) return;
    this.offDeco?.();
    this.deco.setStanders(() => []);
    this.deco.setHere(() => null);
    this.deco.setSeen(null);
    this.deco.setModelCheck(null);
    this.deco = next;
    this.deco.setStanders(() => (this.seatId ? [] : [{ x: this.walker.x, z: this.walker.z }]));
    this.deco.setHere(() => ({ x: this.walker.x, z: this.walker.z }));
    this.deco.setSeen((box) => this.floorBoxSeen(box));
    this.deco.setModelCheck((kind) => this.scene?.hasModel(kind) ?? false);
    this.offDeco = this.deco.watch(this.syncDeco);
    this.syncDeco();
  }

  /** 주인이 꾸미는 중에 손님의 것을 눌렀으면 그것을 고른다(사무실의 가구가 그 자리에 없을 때만). 고르지 않았으면 고른 것을 풀고 거짓. */
  private pressGuest(point: OfficeFloorPoint): boolean {
    const edit = this.deco.getState().edit;
    if (!this.options.onGuestPick || this.deco !== this.options.deco || edit.tool !== 'prop' || edit.place || this.guestProps.length === 0) return false;
    const hit = officePickProp(this.guestProps, point.x, point.z);
    if (!hit || officePickProp(this.deco.getState().deco.layout.props, point.x, point.z)) { if (this.guestPick) this.pickGuest(null); return false; }
    const who = this.guestOf.get(hit.id);
    if (!who) return false;
    this.deco.cancel();
    this.guestPick = { ...who, prop: hit };
    this.options.onGuestPick({ ...who });
    this.syncDeco();
    return true;
  }
  private pickGuest(pick: null, sync = true): void {
    if (!this.guestPick) return;
    this.guestPick = pick;
    this.options.onGuestPick?.(null);
    if (sync) this.syncDeco();
  }

  /**
   * 꾸미기 상태가 바뀔 때마다 불린다: 배치가 달라졌으면 방·가구·충돌을 다시 맞추고, 격자·미리 보기·표시 네모를 지금 상태로 놓는다.
   * 그리고 한 장 다시 그리게 깨운다(그 뒤 움직이는 것이 없으면 다시 멈춘다).
   */
  private readonly syncDeco = (): void => {
    const scene = this.scene;
    if (!scene || this.disposed) return;
    const state = this.deco.getState(), layout = state.deco.layout, before = this.shownLayout;
    this.lab?.setProps(layout.props);
    this.light?.setLayout(layout);
    const changedEdit=this.clubEditing!==state.edit.on;
    this.clubEditing=state.edit.on;
    let rebuilt = false;
    // 꾸미기를 켜면 들고 있던 사람을 놓는다(끄는 동안 · 걷는 동안에는 할 일이 없다).
    if (state.edit.on) this.quitPlay();
    if (layout !== before) {
      this.grid = this.deco.getGrid();
      this.aquaria = officeAquaria(this.grid, layout.props);
      this.temporaryTable=temporaryClubTable(layout,this.grid);
      this.temporaryShown=false;
      this.clubTables=officeClubTables(this.temporaryTable?[this.temporaryTable]:layout.props);
      this.seatsFrom=null;
      const bounds = { x0: this.grid.x0, z0: this.grid.z0, x1: this.grid.x0 + this.grid.w, z1: this.grid.z0 + this.grid.d };
      const resized = !before || bounds.x0 !== this.bounds.x0 || bounds.z0 !== this.bounds.z0 || bounds.x1 !== this.bounds.x1 || bounds.z1 !== this.bounds.z1;
      this.bounds = bounds;
      // 방을 다시 지으면 보드의 판도 새로 만든다(옛 판의 그림은 장면이 치운다).
      if (before && before.wallItems === layout.wallItems && before.wallSkins === layout.wallSkins && before.rooms !== layout.rooms && officeRoomsSameShape(before.rooms, layout.rooms)) {
        // 바닥의 색 · 무늬만 바뀌었다: 그 방의 바닥 그림만 바꾼다. 벽 · 보드 · 가스(구름의 모양까지)는 그대로다.
        scene.setFloorLooks(this.grid.rooms);
      } else if (!before || before.rooms !== layout.rooms || before.wallItems !== layout.wallItems || before.wallSkins !== layout.wallSkins) {
        // 벽의 재질(유리 · 난간)이 바뀌어도 벽을 다시 짓는다.
        this.faces.clear();
        // 공간(실내 · 테라스)과 그 사이의 문을 다시 센다: 건너편 벽의 짝 문은 장면에만 넘긴다(배치에는 없다).
        this.syncSpaces(layout.wallItems, layout.wallSkins);
        scene.setRoom(this.grid, { wallItems: this.shownItems, wallSkins: layout.wallSkins }, this.wayIds);
        this.roomBuilds += 1;
        // 가스의 격자도 방 모양을 따라 새로 만든다. 열어 둔 창문·테라스 문과 방마다의 공기는 이어받고, 구름의 모양은 버린다.
        // 다른 공간으로 가는 문은 환기구가 아니다(여닫지 않고 지나간다).
        const gas = new OfficeGas(this.grid, this.ventItems, this.gas ?? undefined);
        gas.reduce = this.reduce;
        this.gas = gas;
        scene.setGas(gas);
        this.fire?.setGas(gas);
        for (const vent of gas.vents()) if (vent.open) scene.setVentOpen(vent.id, true);
        this.shownAir = null;
      }
      if (!before || before.props !== layout.props || this.temporaryTable) { this.applyProps(); rebuilt = true; }
      this.shownLayout = layout;
      // 방의 순서 · 모양이 달라졌을 수 있다: 내가 선 방을 다음 장에서 다시 알린다.
      this.shownRoom = null;
      // 찍어 둔 길은 옛 배치로 찾은 것이다. 걷는 중에 다른 사람이 꾸민 배치가 들어왔으면 가던 곳까지 새 배치로 다시 찾아 이어 걷고, 그 자리에
      // 무엇이 놓였거나 갈 길이 없으면 멈춘다. 내가 꾸미는 중이면 멈춘다. 가구에 끼었으면 다음 장에서 가까운 빈칸으로 빠져나온다(stepOfficeWalker).
      if (state.edit.on) { this.walker.path = []; this.walker.goal = null; } else rerouteOfficeWalker(this.walker, this.grid);
      this.syncSeat();
      // 남들도 같다: 가던 길을 새 배치로 다시 찾고, 앉은 사람은 그 자리를 따라간다.
      this.people?.reroute();
      this.syncClubSeats();
      // 방의 크기가 달라지면 도트 굵기도 다시 고른다.
      if (before && resized) this.applyView();
      // 방의 종류가 바뀌었을 수 있다: 내가 있는 공간을 다시 읽는다(바닥 밖이면 실내로).
      const here = officeRoomAt(this.grid, Math.floor(this.walker.x), Math.floor(this.walker.z));
      this.space = here >= 0 ? officeSpaceOfRoom(this.spaces, here) : Math.min(this.space, this.spaces.count - 1);
    }
    if(layout===before&&changedEdit&&this.temporaryTable)this.syncClubSeats();
    // 꾸미는 동안에는 모든 공간이 보이고, 끄면 내가 있는 공간만 보인다.
    this.syncSpace(false);
    const tool = state.edit.tool, flooring = state.edit.on && (tool === 'floor' || tool === 'erase');
    scene.setGridVisible(state.edit.on);
    scene.setGroundVisible(flooring);
    // 꾸미는 동안에는 방 사이의 가로 벽을 내려 둔다(가려진 바닥에도 놓을 수 있게). 벽에 붙일 때는 벽면이 보여야 하니 세운다.
    scene.setWallsAllDown(state.edit.on && tool !== 'wall');
    // 꾸미기를 끄면 물러났던 화면도 제자리로 돌아온다.
    if (!state.edit.on && this.zoomStep !== 0) { this.zoomStep = 0; this.applyView(); }
    if (!state.edit.on) this.kept = null;
    if (this.guestPick && (!state.edit.on || this.deco !== this.options.deco)) this.pickGuest(null, false);
    const shape = this.deco.getPlaceShape();
    if (shape !== this.shownShape) { scene.setGhost(shape ? shape.parts : null); this.shownShape = shape; }
    const placement = this.deco.getPlacement(), selection = this.deco.getSelection(), group = this.deco.getGroup();
    scene.placeGhost(placement ? placement.origin : null);
    // 끄는 동안은 그 가구만 옮겨 보여 준다. 놓지 못하고 끝났으면 원래 자리로 다시 짓는다.
    // 여럿을 함께 끌 때도 같은 길이다: 가구마다 자리만 옮기고, 가구 전체를 다시 짓지 않는다.
    if (group?.dragging) {
      for (const item of group.items) scene.movePropTo(item.id, item.cx, item.cz);
      this.shownDrag = '*';
    } else if (selection?.dragging) {
      const size = officePropSize(selection.prop);
      if (size) scene.movePropTo(selection.prop.id, selection.prop.x + size.w / 2, selection.prop.z + size.d / 2);
      this.shownDrag = selection.prop.id;
    } else if (this.shownDrag) {
      if (!rebuilt) this.applyProps();
      this.shownDrag = null;
    }
    // 내 자리를 다른 의자로 정했으면(배치는 그대로다) 내 책상도 따라 바뀐다.
    this.syncMyDesk();
    this.syncOtherDesks();
    // 바닥 도구가 잡은 네모: 깔 자리는 놓을 수 있는 색, 걷어 낼 자리와 깔 수 없는 자리는 빨갛게.
    const area = this.deco.getFloorArea(), wallTarget = this.deco.getWallTarget();
    const guestBox = this.guestPick ? officePartsBox([this.guestPick.prop]) : null;
    scene.setHighlight(
      placement ? placement.box : selection ? selection.box : area ? area.box : guestBox,
      placement ? placement.ok : selection ? selection.ok : area ? area.ok && !area.erase : true,
    );
    scene.setWallMark(wallTarget, wallTarget ? wallTarget.ok : true);
    // 여럿을 고른 것(과 네모로 고르는 중에 걸린 것)은 가구마다 네모로, 끌어 잡는 고르기 네모는 테두리로.
    scene.setPicks(group ? group.items.map((item) => item.box) : null, group ? group.ok : true);
    scene.setBand(this.deco.getBand());
    this.syncEditCursor();
    // 끄는 동안의 이름표는 옮겨 보이는 가구를 따라간다(위에서 movePropTo 에 준 것과 같은 가운데).
    const dragSize = !group?.dragging && selection?.dragging ? officePropSize(selection.prop) : null;
    const hauled = group?.dragging ? group.items
      : selection && dragSize ? [{ id: selection.prop.id, cx: selection.prop.x + dragSize.w / 2, cz: selection.prop.z + dragSize.d / 2 }] : undefined;
    this.syncSeatLabels(hauled);
    this.syncCat();
    this.wake();
  };

  /** 지금의 배치 · 내 자리 · 내 책상에 해 둔 것에서, 내 책상과 그 위에 그릴 것을 읽는다. 내 책상이 없으면 view 가 null 이다. */
  private readMyDesk(): NonNullable<OfficeStage['deskShown']> {
    const from = this.myDeskFrom();
    return { ...from, view: this.desk ? officeMyDeskView(from.props, from.seat, from.mine, from.grid) : null };
  }

  /** 내 책상을 정하는 데 드는 지금의 넷(가구 목록 · 내 자리 · 내 책상에 해 둔 것 · 칸 지도). */
  private myDeskFrom(): OfficeMyDeskFrom {
    const { layout, mySeat } = this.deco.getState().deco;
    return { props: layout.props, seat: mySeat, mine: this.desk?.getState() ?? null, grid: this.grid };
  }

  /** 지금의 명단 · 배치에서 남들의 책상과 그 위에 그릴 것을 읽는다. 내 책상(mine)은 이미 임자가 있는 책상이다. */
  private readOtherDesks(mine: OfficeMyDeskView | null): NonNullable<OfficeStage['othersShown']> {
    const from = this.otherDesksFrom(mine);
    return { ...from, views: officeOtherDeskViews(from) };
  }

  private otherDesksFrom(mine: OfficeMyDeskView | null): OfficeOtherDesksFrom {
    return { people: this.deskPeople, props: this.deco.getState().deco.layout.props, taken: mine?.desk.id ?? null, grid: this.grid };
  }

  /**
   * 가구를 통째로 다시 짓는다. 책상마다 그 주인이 고른 모니터 수를 덮어 짓고(배치의 값은 그대로다), 그 위에 그 사람의 소품을 올린다 —
   * 내 책상과 남의 책상들. 책상의 묶음 안에 올리므로 책상을 돌려 놓았든 꾸미는 중에 끌든 소품이 함께 간다.
   */
  private applyProps(): void {
    const scene = this.scene;
    if (!scene) return;
    const shown = this.readMyDesk(), others = this.readOtherDesks(shown.view), views = shown.view ? [shown.view, ...others.views] : others.views;
    // 손님이 놓은 것은 사무실의 상자일 때만 더한다 — 손님이 꾸미는 동안에는 그 상자의 배치에 이미 들어 있다.
    const furniture = officePropsWithDesks(shown.props, views);
    const props = this.temporaryShown && this.temporaryTable ? [...furniture, this.temporaryTable] : furniture;
    const guests = this.deco === this.options.deco ? this.guestProps : [];
    scene.setProps(guests.length > 0 ? [...props, ...guests] : props, this.topsOf(shown.view, others.views));
    this.deskShown = shown; this.othersShown = others;
  }

  /** 가구는 그대로 두고 책상들 위의 소품만 맞춘다. 올린 것이 달라진 책상만 새로 짓는다(OfficeScene.setDeskTops). */
  private layDeskTops(mine: OfficeMyDeskView | null, others: readonly OfficeOtherDeskView[]): void {
    this.scene?.setDeskTops(this.topsOf(mine, others));
  }

  /**
   * 내 자리나 내 책상에 해 둔 것이 바뀌었다: 소품만 달라졌으면 책상 위만 다시 올리고, 내 책상이 다른 책상이 됐거나 모니터 수가
   * 달라졌으면 가구를 다시 짓는다. 달라진 것이 없으면 아무 일도 없다(꾸미는 동안 마우스를 움직일 때마다 불린다).
   */
  private readonly syncMyDesk = (): void => {
    const scene = this.scene, before = this.deskShown;
    if (!scene || this.disposed || !this.shownLayout) return;
    if (officeMyDeskFromSame(before, this.myDeskFrom())) return;
    const next = this.readMyDesk(), view = next.view, was = before?.view ?? null;
    const other = (was?.desk.id ?? null) !== (view?.desk.id ?? null);
    // 방의 모양만 달라졌고(가구 · 내 자리 · 내 것은 그대로) 내 책상도 그 책상 그대로다: 다시 지을 것이 없다.
    // 바닥 색을 끄는 동안에도 칸 지도는 새로 온다 — 그때마다 책상 위를 다시 짓지 않는다.
    if (before && !other && before.props === next.props && before.seat === next.seat && before.mine === next.mine) { this.deskShown = next; return; }
    if (!before || before.props !== next.props || other || JSON.stringify(was?.look ?? null) !== JSON.stringify(view?.look ?? null)) {
      this.applyProps();
      // 끌던 가구가 있으면 손에 다시 올린다(syncOtherDesks 와 같다).
      if (this.shownDrag) this.syncDeco();
    } else {
      this.layDeskTops(view, this.othersShown?.views ?? []);
      this.deskShown = next;
    }
    this.wake();
  };

  /**
   * 명단의 누가 책상에 해 둔 것이 바뀌었거나, 자리 · 방의 모양이 달라져 누구의 책상이 어느 것인지가 바뀌었다: 소품만 달라졌으면 그 책상
   * 위만 다시 올리고, 덮어 그릴 모니터 수가 달라졌으면 가구를 다시 짓는다. 달라진 것이 없으면 아무 일도 없다(syncMyDesk 와 같은 까닭).
   */
  private syncOtherDesks(): void {
    const before = this.othersShown, mine = this.deskShown?.view ?? null;
    if (!this.scene || this.disposed || !this.shownLayout) return;
    if (officeOtherDesksFromSame(before, this.otherDesksFrom(mine))) return;
    const next = this.readOtherDesks(mine);
    if (before && before.props === next.props && officeDeskLooksSame(before.views, next.views)) {
      this.layDeskTops(mine, next.views);
      this.othersShown = next;
    } else {
      this.applyProps();
      // 내가 가구를 끄는 중이었으면 다시 지은 가구는 제자리에 서 있다: 끌던 자리로 한 번 더 옮긴다.
      if (this.shownDrag) this.syncDeco();
    }
    this.wake();
  }

  /** 가구 도구의 커서: 놓인 가구 위는 옮기기, 빈 바닥은 네모 고르기(십자). 꾸미기를 끄면 한 번 지운다. */
  private syncEditCursor(): void {
    const cursor = this.deco.getCursor();
    if (cursor === this.editCursor) return;
    this.editCursor = cursor;
    this.canvas.style.cursor = cursor;
  }

  /** 그림이 바뀌었다: 그 그림만 장면에 다시 올리고 한 장 그린다. */
  private readonly onArt = (change: OfficeArtChange): void => {
    const scene = this.scene;
    if (!scene || this.disposed) return;
    if (change.type === 'avatar') {
      if (this.me) scene.setPersonArt(this.me, this.art.getState().avatar);
    } else if (change.type === 'art') {
      const piece = this.art.piece(change.id);
      if (piece) scene.setArt(piece.id, piece.pixels, officeArtFacesShown(piece));
    } else if (change.type === 'gas') {
      // 방구 색: 다음에 뀔 때부터 그 색이다. 다시 그릴 것이 없다.
      return;
    } else if (change.type === 'deskArt') {
      // 책상 위의 직접 그린 소품: 그 그림만 다시 올린다(처음 받은 그림이면 장면이 책상 위를 다시 짓는다).
      const piece = this.art.deskArt(change.id);
      if (piece) scene.setDeskArt(piece.id, piece.pixels);
    } else if (change.type === 'deskArtRemoved') {
      scene.dropDeskArt(change.id);
    } else {
      // 지운 그림: 그림을 치우고, 그 그림을 쓰던 미리 보기와 가구를 다시 짓는다(없는 그림으로 놓은 것은 지어지지 않는다).
      scene.dropArt(change.id);
      scene.setGhost(null); this.shownShape = null;
      this.applyProps();
      this.syncDeco();
    }
    this.wake();
  };

  /** 지금 배치의 앉는 자리들(의자, 소파 · 스툴 · 벤치의 자리). 가구 목록이 바뀔 때만 다시 센다. */
  private seats(): readonly OfficeSeat[] {
    const props = this.deco.getState().deco.layout.props;
    if (props !== this.seatsFrom) {
      this.seatsFrom = props;
      this.seatList = officeSeats(this.temporaryTable?[...props,this.temporaryTable]:props);
    }
    return this.seatList;
  }

  private seatOf(id: string | null): OfficeSeat | null {
    if (!id) return null;
    return this.seats().find((seat) => seat.id === id) ?? null;
  }

  /** 앉아 있는 자리가 옮겨지거나 돌려졌으면 같이 따라가고, 없어졌으면 일어난다. */
  private syncSeat(): void {
    if (!this.seatId) return;
    const seat = this.seatOf(this.seatId);
    if (seat) { this.walker.x = seat.x; this.walker.z = seat.z; if (seat.face) this.walker.dir = seat.face; } else this.standUp();
  }

  /** 내 자리에 닿을 만큼 가까운지. 같은 방 안에서만 닿는다 — 벽 너머의 자리에는 앉지 않는다. */
  private nearMySeat(): OfficeSeat | null {
    const seat = this.seatOf(this.deco.getState().deco.mySeat);
    return seat && Math.hypot(this.walker.x - seat.x, this.walker.z - seat.z) < OFFICE_SEAT_REACH && officeSameRoom(this.grid, this.walker, seat) ? seat : null;
  }

  /**
   * 닿는 소파 · 스툴 · 벤치의 자리 가운데 가장 가까운 것. 내가 서 있는 방의 것만(벽에 붙여 놓은 소파에 옆방에서 앉지 않게), 지금 남이
   * 앉아 있는 자리는 빼고. 주인이 있어도 비어 있으면 앉는다.
   */
  private nearOpenSeat(): OfficeSeat | null {
    const hidden = !this.temporaryShown && this.temporaryTable?.id;
    return officeNearestOpenSeat(this.seats(), this.walker.x, this.walker.z, OFFICE_SEAT_REACH, (seat) => !officeSameRoom(this.grid, this.walker, seat) || !!this.people?.seatsTaken().has(seat.id)
      || (!!hidden && seat.id.startsWith(hidden + '#')));
  }

  /** 앉는다. 보는 쪽이 정해진 자리(의자 · 소파 · 벤치)면 그쪽을 보고, 스툴은 보던 쪽 그대로다. */
  private sit(seat: OfficeSeat): void {
    this.quitPlay();
    this.seatId = seat.id;
    const walker = this.walker;
    walker.x = seat.x; walker.z = seat.z; walker.path = []; walker.goal = null; walker.moving = false; walker.walkT = 0;
    if (seat.face) walker.dir = seat.face;
    this.dropKeys();
    this.syncSeatLabels();
    this.wake();
  }

  /**
   * 가장 가까운 빈칸으로 일어난다: 소파 · 벤치는 앉아서 보던 쪽 앞(방에 놓인 방향 — 시점을 돌려도 같다),
   * 의자 · 스툴은 화면의 아래쪽(돌리지 않았으면 예전처럼 남쪽)으로 일어나 화면 쪽을 본다.
   * 자리가 이미 없어졌으면(가구를 지웠다) 내가 있던 곳에서 화면의 아래쪽이다. 자리가 있는 방을 벗어나지 않는다 — 그 앞이 벽이면
   * 벽 너머가 아니라 같은 방의 가까운 칸이다(officeStandSpot).
   */
  private standUp(): void {
    if (!this.seatId) return;
    this.spotStand = null;
    const seat = this.seatOf(this.seatId), faced = seat?.open && seat.face ? seat.face : null;
    const step = faced ? OFFICE_FACING_STEP[faced] : officeTurnPointBack(this.builtTurn, 0, 1);
    this.seatId = null;
    const walker = this.walker, free = officeStandSpot(this.grid, seat ?? walker, step);
    if (free) { walker.x = free.x; walker.z = free.z; }
    walker.dir = faced ?? officeTurnFacingBack(this.builtTurn, 'D');
    this.syncSeatLabels();
    this.wake();
  }

  private boardItem(id: string): OfficeWallItem | null {
    return this.deco.getState().deco.layout.wallItems.find((item) => item.id === id) ?? null;
  }

  /**
   * 지금 F 를 누르면 무엇이 되는지(규칙은 domain/officeInteract.ts). 손잡기 · 들기(holding · held)와 닿는 사람(person)은 놀이의 계산이 안다.
   * 꾸미는 동안에는 보드와 내 자리 화면을 열지 않는다(패널은 한 번에 하나) — 앉아 있으면 예전처럼 일어난다.
   */
  private fAction(): OfficeFAction | null {
    const state = this.deco.getState(), deco = state.deco, editing = state.edit.on, seated = this.seatId !== null;
    const board = seated || editing ? null : officeBoardInReach(this.grid, deco.layout.wallItems, this.walker, this.eye);
    const vent = seated || editing ? null : officeVentInReach(this.grid, this.ventItems, this.walker);
    // 보드와 창문·테라스 문이 둘 다 닿으면 옆으로 더 가까운 것 하나만.
    const pick = officeNearerOnWall(this.walker, board, vent);
    // 다른 공간으로 가는 문 앞이면 F 는 그 문을 지난다.
    const way = seated || editing || !this.ways.length ? null : officePortalInReach(this.grid, this.ways, this.walker);
    // 보드도 닿을 때는 같은 규칙으로 견준다: 그 문의 가운데가 옆으로 더 가까우면 문이다(보드 옆 벽에 낸 문 앞에 서면 문, 보드 앞에
    // 서면 보드 — 그 문이 여닫는 문이었을 때와 같다).
    const doorFirst = !!way && pick === 'board' && officeNearerOnWall(this.walker, board, way.portal.door) === 'vent';
    const mine = this.play?.mine().state, person = seated || editing ? null : this.personInReach(), thing = seated || editing ? null : this.thingInReach();
    const spot = seated || editing ? null : this.spotInReach();
    // 실험실의 것(보드게임 테이블 · 운동 기구 · 사이렌)과 동료의 의자는 그 차례에 끼워 넣는다 — 무대가 F 를 먼저 가로채지 않는다.
    const free = this.labFree(), lab = free ? this.lab?.reach(this.walker) : null;
    const tank = free && this.options.onOpenAquarium && officeAquariumNear(this.aquaria, this.grid, this.walker);
    return officeFAction({
      open: this.open, holding: mine === 'carry' || mine === 'hand' ? mine : this.holdingThing() ? 'thing' : this.cat?.rodding ? 'rod' : this.cat?.holding ? 'cat' : null, held: this.heldState(),
      seated, seatIsMine: seated && !editing && this.seatId === deco.mySeat,
      facing: this.walker.dir, board: pick === 'board' && board && !doorFirst ? board.id : null, vent: pick === 'vent' && vent ? { id: vent.id, side: vent.side } : null,
      person, nearMySeat: !seated && !!this.nearMySeat(), mySeatTaken: !seated && this.people?.seatsTaken().get(deco.mySeat ?? '') === 'walk', nearSeat: !seated && !!this.nearOpenSeat(),
      cat: !seated && this.cat && this.catFree() ? this.cat.reach() : null, catBeside: !seated && this.cat && this.catFree() ? this.cat.reach(true) : null,
      way: way ? way.portal.id : null, door: this.doorBeside()?.door.id ?? null, walkedThrough: this.walkedThrough > 0,
      homeBeside: this.thingHomeBeside(), thing: thing?.id ?? null, thingFirst: !!thing && person !== null && thing.far < this.farFrom(person),
      spot: spot?.person ?? null, spotFace: spot?.face ?? null,
      towing: this.chairs.towing, exercising: !!this.lab?.occupied,
      aquarium: tank ? { id: tank.id, ahead: officeFacesAquarium(tank, this.walker) } : null,
      club: free ? this.nearbyClubTable()?.id ?? null : null, gym: lab?.gym?.id ?? null, siren: lab?.siren?.id ?? null,
      chair: free && this.plays && !this.holdingThing() && !this.cat?.holding ? this.chairs.nearest(this.walker, OFFICE_SEAT_REACH) : null,
    });
  }

  /**
   * 실험실의 놀이(보드게임 테이블 · 운동 기구 · 사이렌)와 동료의 의자 끌기가 F 에 닿는 때: 실험실이 있고, 서 있고, 열린 것이 없고, 꾸미는 중 ·
   * 보드게임 · 컬링 · 사람과 놀이하는 중이 아니며, 기구 위 · 쓰러짐 · 날아감도 아니다(그때의 F 는 하던 일의 것이다).
   */
  private labFree(): boolean {
    const lab = this.lab;
    return !!lab && !lab.held && this.seatId === null && this.open === null && !this.deco.getState().edit.on && !this.iceActive && !this.clubActive
      && this.play?.mine().state === 'none';
  }

  /**
   * 의자 끌기가 닿았을 곳에 앉은 동료가 '장난 받지 않기'라 끌 수 없으면 그 이름(v1.170.0 — F 안내 줄의 까닭). 끌기와 같은 때만 본다
   * (labFree 안에서, 내가 장난을 받고 물건을 들지 않았을 때). 사무실을 보는 동료는 통로의 표시, 앱만 켠 동료는 계정에 적힌 설정을 따른다.
   */
  private chairRefuserName(): string | undefined {
    if (!this.plays || this.holdingThing() || !this.people) return undefined;
    const id = this.chairs.nearest(this.walker, OFFICE_SEAT_REACH, this.people.chairRefusers());
    return id ? this.nameOf(id) ?? '동료' : undefined;
  }

  /** 배치에 놓인 가구(id)의 이름(사이렌 · 운동 기구의 안내에 쓴다). */
  private propName(id: string | null | undefined): string | undefined {
    const kind = id ? this.deco.getState().deco.layout.props.find((prop) => prop.id === id)?.kind : undefined;
    return kind ? officeFurniture(kind)?.name : undefined;
  }

  /** 곁에 서 있는, 맞닿은 다른 공간으로 난 보통 문(걸어서 넘는 문 — 가구로 막힌 문은 아니다). 꾸미는 중이거나 공간이 하나뿐이면 없다. */
  private doorBeside(): ReturnType<typeof officeSpaceDoorBeside> {
    return this.viewSpace === null || !this.spaceDoors.length ? null : officeSpaceDoorBeside(this.grid, this.spaceDoors, this.viewSpace, this.walker);
  }

  /** F: 지금 할 수 있는 일 하나를 한다. */
  private interact(): void {
    const action = this.fAction();
    if (!action) return;
    if (action.type === 'close') this.options.onClose?.();
    else if (action.type === 'person') this.meet(action.id);
    // 고양이: 안을 수도 있으면 짧게 누르기는 쓰다듬기, 꾹 누르기는 안기다(떼거나 때가 될 때 정한다 — render/OfficeCat.ts).
    else if (action.type === 'cat') this.cat?.key(action.does);
    else if (action.type === 'catDown') this.cat?.downKey();
    else if (action.type === 'swing') this.cat?.swingRod(null);
    else if (action.type === 'throw') { const ahead = OFFICE_FACING_STEP[this.walker.dir]; this.throwTo(ahead.x, ahead.z); }
    else if (action.type === 'release') this.play?.letGo();
    else if (action.type === 'stand') this.standUp();
    else if (action.type === 'desk') this.openDesk(false);
    else if (action.type === 'board') { const item = this.boardItem(action.id); if (item) this.openBoard(item); }
    else if (action.type === 'vent') this.toggleVent(action.id);
    else if (action.type === 'way') this.passWay();
    // 걸어서 넘는 문 곁: 그 문을 지나 건너편 문 앞까지 걷는다(문 너머를 누른 것과 같은 길).
    // 걸어가며 눌렀으면 누르고 있던 이동키를 비운다 — 남겨 두면 바로 다음 장에서 그 키가 길을 버려 F 가 아무 일도 하지 않는다(Shift 는 그대로 — 달려서 지난다).
    else if (action.type === 'walk') { const door = this.doorBeside(); if (door && this.walkTo(door.beyond.x, door.beyond.z)) this.keys.clear(); }
    else if (action.type === 'sit') { const seat = this.nearMySeat(); if (seat) this.sit(seat); }
    else if (action.type === 'rest') { const seat = this.nearOpenSeat(); if (seat) this.sit(seat); }
    else if (action.type === 'toss') { const ahead = OFFICE_FACING_STEP[this.walker.dir]; this.tossThing(ahead.x, ahead.z); }
    else if (action.type === 'home') this.homeThing();
    else if (action.type === 'thing') this.grabThing(action.id);
    else if (action.type === 'spot') this.openSpot(action.id);
    // 동료의 의자: 끌고 있으면 밀고(push), 아니면 그 동료의 의자를 끈다(domain/officeChairGame.ts).
    else if (action.type === 'push' || action.type === 'chair') { if (this.chairs.interact(action.type === 'chair' ? action.id : null, this.walker)) this.stir(); }
    // 운동 기구 위에서는 내려오고, 비어 있는 기구에는 올라서고, 사이렌은 울린다. 누르고 있던 이동키로 바로 내려오지 않게 키를 비운다.
    else if (action.type === 'gymOff') { if (this.lab?.interact(this.walker)) this.dropKeys(); }
    else if (action.type === 'gym' || action.type === 'siren') { if (this.lab?.use(this.walker, action.id)) this.dropKeys(); }
    else if (action.type === 'aquarium') this.openAquarium(action.id);
    else if (action.type === 'club') { const table = this.clubTables.find(({ prop }) => prop.id === action.id)?.prop; if (table) this.clubSit(table); }
  }

  private boardTarget(item: OfficeWallItem): OfficeBoardTarget {
    const kind = item.kind as OfficeBoardKind, number = officeBoardNumber(item.id, kind);
    return { id: item.id, kind, number, title: officeBoardTitle(kind, number) };
  }

  private openBoard(item: OfficeWallItem): void {
    // 누르고 있던 이동키로 계속 걷지 않게 한다(패널이 뜨면 keyup 을 놓칠 수 있다).
    this.dropKeys();
    this.options.onOpenBoard?.(this.boardTarget(item), this.boardRect(item));
  }

  /** 내 자리 화면을 연다. seat 이면(내 자리 화면부터로 연 것) 내 자리에 앉혀 놓는다 — 닫고 돌아오면 내 자리다. */
  private openDesk(seat: boolean): void {
    if (seat) {
      const mine = this.seatOf(this.deco.getState().deco.mySeat);
      if (mine && this.seatId !== mine.id) this.sit(mine);
    }
    this.dropKeys();
    this.options.onOpenDesk?.(this.seatRect());
  }

  /**
   * 세계의 한 점이 화면의 어디인지(브라우저 좌표). up 은 그 점에서 화면의 위쪽으로 더 올릴 칸 수다 — 화면을 향해 선 도트 그림
   * (사람·화분)은 시점이 어떻든 화면에서 같은 키로 보이므로, 그 그림에 맞추는 것은 세계의 높이가 아니라 이것으로 올린다.
   * right 는 화면의 오른쪽으로 옮길 칸 수다 — 그 그림의 폭도 보는 방향과 상관없이 화면에서 잰다(세계의 x 로 벌리면 옆에서 본
   * 방향에서는 화면의 앞뒤가 되어 폭이 0 이 된다).
   */
  private project(x: number, y: number, z: number, up = 0, right = 0, bounds?: DOMRect): { x: number; y: number } | null {
    if (!this.view) return null;
    const rect = bounds ?? this.canvas.getBoundingClientRect(), { scale, lowW, lowH, offsetX, offsetY } = this.view;
    if (rect.width <= 0 || rect.height <= 0 || this.deviceW <= 0 || this.deviceH <= 0) return null;
    const v = this.hit.set(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
    v.x += right; v.y += up;
    v.applyMatrix4(this.camera.projectionMatrix);
    if (this.firstPerson && (!(v.z >= -1 && v.z <= 1) || (x === this.walker.x && z === this.walker.z))) return null;
    const px = (v.x + 1) / 2 * lowW * scale + offsetX, py = (v.y + 1) / 2 * lowH * scale + offsetY;
    return { x: rect.left + px * rect.width / this.deviceW, y: rect.bottom - py * rect.height / this.deviceH };
  }

  private toClient(x: number, z: number): { x: number; y: number } | null {
    return this.project(x, 0, z);
  }

  /** 바닥의 네모가 지금 무대에 다 보이는지: 네 귀퉁이가 모두 무대 안이고, 보이는 공간(실내 · 테라스)의 것이다. 알 수 없으면 보이는 것으로 친다. */
  private floorBoxSeen(box: { x0: number; z0: number; x1: number; z1: number }): boolean {
    if (!this.view || this.lost || this.disposed) return true;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return true;
    if (this.scene && this.viewSpace !== null && !this.scene.spaceShows((box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2)) return false;
    for (const [x, z] of [[box.x0, box.z0], [box.x1, box.z0], [box.x0, box.z1], [box.x1, box.z1]]) {
      const at = this.toClient(x, z);
      if (!at || at.x < rect.left || at.x > rect.right || at.y < rect.top || at.y > rect.bottom) return false;
    }
    return true;
  }

  /**
   * 보드의 판이 화면에 보이는 자리: 그림이 그려지는 깊이에서 네 귀퉁이를 모두 담는 네모다. 원근이 있으면 판은 사다리꼴로 보여서
   * 두 귀퉁이만으로는 한쪽이 잘린다(원근 60 에서 폭의 1/6 까지 — 패널이 판에서 자라나는 움직임이 판보다 좁은 데서 시작했다).
   * 판의 앞면(남쪽)이 카메라 쪽을 보지 않으면 없다(null): 돌려 본 화면에서 판을 뒤에서 보고 있으면 화면에 그 판이 없다 — 숫자키로
   * 연 창이 벽 뒤쪽의 자리(화면 끝)에서 자라지 않고 제자리에서 열린다.
   */
  private boardRect(item: OfficeWallItem): OfficeScreenRect | null {
    const z = officeBoardFaceZ(this.grid, item);
    if (this.eye && this.eye.z <= z) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of [[item.from, item.y0], [item.from, item.y1], [item.to, item.y0], [item.to, item.y1]]) {
      const at = this.project(x, y, z);
      if (!at) return null;
      x0 = Math.min(x0, at.x); y0 = Math.min(y0, at.y); x1 = Math.max(x1, at.x); y1 = Math.max(y1, at.y);
    }
    const rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    return rect.w > 1 && rect.h > 1 ? rect : null;
  }

  /** 내 캐릭터가 화면에 보이는 자리(한 칸 남짓). 폭과 키는 화면에서 잰다 — 어느 방향에서 보든 같은 크기다. */
  private seatRect(): OfficeScreenRect | null {
    const a = this.project(this.walker.x, 0, this.walker.z, 0.9, -0.6), b = this.project(this.walker.x, 0, this.walker.z, 0.05, 0.6);
    if (!a || !b) return null;
    const rect = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
    return rect.w > 1 && rect.h > 1 ? rect : null;
  }

  private readonly onActivity = (): void => {
    // 다른 프로그램으로 넘어가면 keyup 을 받지 못한다. 눌린 채로 남지 않게 비운다.
    if (!readBackgroundActivityState().focused && (this.keys.size || this.running)) { this.dropKeys(); this.wake(); }
    this.applyPace();
  };

  /** 창 상태에 맞춰 반복 그리기를 세우거나, 속도를 바꿔 다시 건다. */
  private applyPace(): void {
    if (this.disposed || this.lost) return;
    const state = readBackgroundActivityState();
    const pace = this.clubResting ? { draw: false, maxFps: undefined } : officeDrawPace(state);
    if (this.clubResting || !state.visible || !state.focused) this.setTankRate(0);
    if (this.loop && pace.draw && pace.maxFps === this.pace.maxFps) return;
    if (!this.loop && !pace.draw) { this.pace = pace; return; }
    this.pace = pace;
    this.resetTerracePace();
    this.loop?.dispose();
    this.loop = null;
    if (!pace.draw) { this.lab?.pauseExercise(); this.chairs.cancel(); this.chairs.clear(); this.putOut(); this.dropThing(); this.people?.hushAll(); this.closeActs(); this.play?.clear(); this.cat?.rouse(); this.cat?.letGo(); return; }
    // 처음 한 장은 늘 그린다. 그 장에서 움직이는 것이 없으면 스스로 멈춘다.
    // 한 장의 시간 상한을 0.1초로 둔다 — 초당 15장(한 장 0.067초)에서도 걷는 빠르기가 그대로다. 달리면 그동안 0.63칸을 가서 몸의 폭
    // (0.54칸)보다 길다: 벽을 건너뛰지 않게 짧은 걸음으로 나눠 걷는다(walkOffice).
    this.mustDraw = true;
    this.loop = createFrameLoop(this.onFrame, { still: false, maxFps: pace.maxFps, maxDtMs: 100 });
  }

  private readonly onFrame = (_now: number, info: FrameInfo): boolean => {
    if (this.disposed || this.lost || !this.scene || !this.me) return true;
    // 크기가 아직 0(가려진 탭)이면 그리지 않는다. 크기가 생기면 resize 가 다시 그리게 한다.
    if (!this.view) { this.setTankRate(0); this.loop?.setStill(true); return true; }
    // 다른 움직임이 없을 때는 카메라·인물·조명을 다시 계산하지 않는다. 입력이나 배치 변경은 wake/stir가 깨운다.
    if (!this.busy && !this.mustDraw && (this.tankMoving() || this.cat)) {
      // 고양이만 달라졌으면 화면만 다시 얹는다. 문이 열릴 때 · 심부름 중 · 책상 물건이 떨어질 때는 온전한 한 장이 필요하다.
      const cat = this.stepCat(false);
      if (!cat?.full && !(cat && this.things.due())) {
        const tank = this.tankMoving() && this.paintTank(_now);
        if (tank && !this.tankFine) this.draw();
        else if (tank || (cat?.moved && this.catShows())) {
          if (tank) { this.tankReused++; if (this.lightMode === 'lit') this.tankLitReused++; } else this.catReused++;
          this.present(this.renderer, this.scene, performance.now(), 0);
        }
        return this.restStill(cat);
      }
    }
    const dt = info.dtMs / 1000;
    // 보는 방향: 고른 방향으로 돌아간다(움직임 '최소'면 바로).
    if (this.firstPerson && !this.canWalkFirstPerson()) this.setFirstPerson(false);
    const swung = this.stepTurn(dt);
    // 거리: 새 거리로 옮겨 간다(움직임 '최소'면 바로). 아래에서 시점이 바뀐 것과 같게 다룬다(보는 점이 함께 간다).
    const nearing = this.stepNear(dt);
    // 이동키는 화면 기준이다(위 키 = 화면 위): 돌려 본 화면에서는 그만큼 돌려 세계의 방향으로 바꾼다.
    // 남이 나를 들었거나 손을 이끌거나 내가 굴러가는 중이면(held) 걷지 않는다: 자리는 놀이의 계산이 정한다(아래의 stepPlay).
    const lab=this.lab;
    // 창이 보이지만 포커스를 잃었는지(그리는 빠르기가 줄어든 때 — officeDrawPace): 기구 위의 소식만 드물게 보낸다. 기구에서 내리지는 않는다
    // (돌려 두기가 의도 — render/BaePlay.ts 의 GYM_ 머리말).
    if (lab) lab.rush = this.iceActive && performance.now() < this.iceDash ? ICE_DASH_BOOST : 0;
    // 얼음땡에서는 사람을 판의 자리에 그리므로, 발의 불꽃 · 잔상도 그 자리를 따라간다(소식의 자리는 그보다 조금 앞이라 잔상이 몸 앞에 섰다).
    const shown = this.icePoses.size ? this.playPeople().map((p) => { const at = this.icePoses.get(p.u); return at ? { ...p, x: at.x, z: at.z } : p; }) : this.playPeople();
    const playingFX=lab?.frame(this.walker,shown,this.reduce,this.deco.getState().edit.on,this.pace.maxFps!==undefined)??false;
    if(lab?.flushed)this.backFromFlight();
    this.shakeBowls();
    const held = this.holdStill() || lab?.held || !!this.iceSelf, seated = this.seatId !== null;
    if(playingFX)this.mustDraw=true;
    const pressed = held ? { x: 0, z: 0 } : officeKeyDirection(this.keys);
    const dashing = this.iceActive && !held && performance.now() < this.iceDash;
    const input = dashing && pressed.x === 0 && pressed.z === 0 ? OFFICE_FACING_STEP[this.walker.dir]
      : this.firstPerson ? terraceWalkInput(this.firstPerson, pressed)
      : this.builtTurn === 0 ? pressed : officeTurnPointBack(this.builtTurn, pressed.x, pressed.z);
    // 앉아 있는 동안은 걷지 않는다(의자 자리는 길을 막는 곳이라, 걷는 계산에 넣으면 밖으로 밀려난다).
    // 이동키로 걷든 바닥을 눌러 걷든 Shift 를 누르고 있는 동안에는 달린다.
    const running = dashing || (this.running && !(this.iceActive && this.iceSlow));
    this.walker.speed = running ? OFFICE_RUN_SPEED : OFFICE_WALK_SPEED;
    if (dashing) this.walker.speed *= officeBoost(ICE_DASH_BOOST);
    if(lab&&!this.iceActive)this.walker.speed*=lab.speed;
    const beforeX = this.walker.x, beforeZ = this.walker.z;
    if (!seated && !held) walkOffice(this.walker, this.grid, input, dt);
    if (this.iceActive && !held && officeSpaceOfRoom(this.spaces, officeRoomAt(this.grid, Math.floor(this.walker.x), Math.floor(this.walker.z))) !== 0) {
      Object.assign(this.walker, { x: beforeX, z: beforeZ, goal: null, moving: false, walkT: 0 });
      this.walker.path.length = 0;
    }
    // 걸으면 고른 것을 화면에 남겨 두던 것을 놓는다: 다시 나를 따라온다.
    if (input.x !== 0 || input.z !== 0) this.kept = null;
    // 다른 공간으로 가는 문에 대고 잠깐 걸으면 F 없이도 지나간다(키로 걸을 때 — 문 앞에 서기만 해서는 지나가지 않는다).
    if (!this.iceActive && !seated && this.ways.length > 0 && (input.x !== 0 || input.z !== 0) && !this.open && !this.deco.getState().edit.on) {
      const way = officePortalInReach(this.grid, this.ways, this.walker, OFFICE_WAY_PUSH_REACH);
      // 문 안의 착지점은 반 칸씩 보정된다. 옆걸음을 통과 의사로 해석하지 않도록 문 자체의 방향으로 판정한다.
      const normal = way && OFFICE_FACING_STEP[way.dir];
      const toward = normal ? normal.x * input.x + normal.z * input.z : 0;
      const threshold = this.firstPerson ? .4 * Math.hypot(input.x, input.z) : 0;
      this.wayPush = way && toward > threshold ? this.wayPush + dt : 0;
      if (this.wayPush >= OFFICE_WAY_PUSH_SECONDS) this.passWay();
    } else if (this.wayPush !== 0) this.wayPush = 0;
    const cameFrom = this.space;
    this.pushRoom();
    // 이동키로 걸어서 다른 공간으로 막 넘었으면, 잠깐은 조금 늦게 누른 F 가 도로 들여보내지 않는다(안내 글도 쉰다).
    this.walkedThrough = officeWalkedThroughLeft(this.walkedThrough, this.space !== cameFrom, !seated && (input.x !== 0 || input.z !== 0), dt);
    // 같이 보는 사람들에게: 내가 하는 일이 앞서 알린 것과 달라졌을 때만 하나(이번 장의 걸음까지 계산한 값으로).
    let told = this.options.onMove && (!held || this.iceSelf || lab?.occupied) ? this.reporter.update({
      walker: this.walker, input, seat: this.seatId, running, boost:this.iceActive ? (dashing ? ICE_DASH_BOOST : 0) : lab?.boost
    }, performance.now()) : null;
    // 놀이에서 막 풀려났으면 앞서 알린 자리와 같아도 한 번 알린다: 남들은 저마다 계산한 자리에 나를 세워 두었다.
    if (this.mustTell && !held) { if (!told && this.options.onMove) told = this.reporter.stand({ walker: this.walker, seat: this.seatId }, performance.now()); this.mustTell = false; }
    if (told) this.options.onMove?.(told);
    // 방구를 뀔 때 살짝 들썩인다.
    if (this.hop > 0) this.hop = Math.max(0, this.hop - dt);
    // 남들도 같은 계산으로 걷는다. 모두의 걸음이 정해진 뒤에 사람끼리 하는 일을 진행시킨다(든 사람의 새 자리에서 들린 사람의 자리가 나온다).
    // 누가 앉거나 일어났으면 그 자리의 이름표도 따라간다(가구를 끌던 중이면 이름표도 손에 있는 채로).
    let playing = NO_PLAY;
    const others = this.people?.step(dt, () => {
      playing = this.stepPlay(dt);
      if (this.chairs.step(dt, this.reduce)) {
        if (seated) this.pushRoom();
        playing = { busy: true, changed: true };
      }
    });
    const chairPose = this.chairs.pose(this.myId), mine = this.iceSelf ?? chairPose ?? lab?.pose(this.myId, this.myPose, this.walker) ?? this.myPose ?? this.flailing(this.myId);
    const lift = officeHopLift(this.hop) + (mine?.lift ?? this.iceFloat);
    this.labelPose = mine || lift ? { x: mine?.x ?? this.walker.x, z: mine?.z ?? this.walker.z, lift, roll: mine?.roll ?? 0 } : null;
    this.scene.placePerson(this.me, mine ?? this.walker, seated, lift, mine?.roll ?? 0);
    const things = this.stepThings(), burning = this.stepSmoke(), firing = this.stepFire();
    if (firing) this.mustDraw = true;
    this.watchBowls();
    if (others?.seats) {
      this.yieldSeat();
      this.syncClubSeats();
      if (this.shownDrag) this.syncDeco(); else this.syncSeatLabels();
    } else if (this.clubWait) this.syncClubSeats();
    // 가스: 흐른 시간을 넘기고(계산은 1/30초마다 돈다), 그림을 옮기고, 내가 선 방의 공기를 알린다.
    const gas = this.gas;
    let gasChanged = false;
    if (gas) {
      const began = performance.now(), slept = (began - this.gasClock) / 1000 - dt, steps = gas.tick(dt, this.movers);
      if (steps > 0) { this.gasMs += performance.now() - began; this.gasSteps += steps; }
      // 반복 그리기가 쉬던 동안에도 공기에 남은 것은 옅어졌어야 한다: 그 시간을 지금 채운다.
      if (this.gasClock > 0 && slept > 0.25) gas.settle(slept);
      this.gasClock = began;
      gasChanged = this.scene.syncGas(this.reduce);
      lab?.checkGas(gas);
      this.pushAir();
      // 짙은 가스 속에 서 있으면 가끔 기침한다.
      if (gas.live) {
        this.coughT += dt;
        if (this.coughT >= 0.7) { this.coughT = 0; if (!this.open && gas.densityAt(this.walker.x, this.walker.z) > OFFICE_COUGH_AT) this.say('콜록'); }
      }
    }
    // 시점: 고른 시점으로 옮겨 간다(미리 정한 시점은 부드럽게, 막대를 끄는 중이거나 움직임 '최소'면 바로).
    const turned = this.snapAngle ? { ...this.angleGoal, settled: true } : easeOfficeViewAngle(this.angle, this.angleGoal, dt, this.reduce);
    const turning = !officeViewSame(turned, this.angle) || swung || nearing;
    this.snapAngle = false;
    this.angle = { tilt: turned.tilt, fov: turned.fov };
    const aspect = this.view.lowW / this.view.lowH, halfHeight = this.viewHalfHeight(this.view) * this.nearSpan, bounds = this.cameraBounds();
    // 보는 점: 딱 떨어진 방향이면 그 방향의 것, 돌아가는 도중이면 앞뒤 두 방향의 것 사이.
    const quarter = Math.floor(this.yaw), part = this.yaw - quarter;
    // 남겨 둘 것(kept)이 있으면 그것이 화면에 들어오는 만큼만 비킨다.
    const kept = this.kept, showing = (at: { x: number; z: number }, way: number) => (kept ? officeFocusShowing(at, kept, halfHeight, aspect, turned.tilt, turned.fov, officeTurn(way)) : at);
    const focusAt = this.chairs.pose(this.myId) ?? this.walker;
    const settledAt = showing(officeCameraFocus(bounds, focusAt, halfHeight, aspect, turned.tilt, turned.fov, officeTurn(quarter)), quarter);
    const ahead = part === 0 ? settledAt : showing(officeCameraFocus(bounds, focusAt, halfHeight, aspect, turned.tilt, turned.fov, officeTurn(quarter + 1)), quarter + 1);
    const target = part === 0 ? settledAt : { x: settledAt.x + (ahead.x - settledAt.x) * part, z: settledAt.z + (ahead.z - settledAt.z) * part };
    // 시점이 달라진 장에는 보는 점을 바로 붙인다 — 둘이 따로 늦게 따라오면 방이 출렁인다. 걷는 나를 따라가던 중이면 그대로 따라간다.
    const eased = this.snapCamera || (turning && this.focusSettled) ? { ...target, settled: true } : easeOfficeFocus(this.focus, target, dt, this.reduce);
    this.snapCamera = false;
    this.focus = { x: eased.x, z: eased.z };
    this.focusSettled = eased.settled;
    // 문을 넘은 장부터는 반드시 실내 카메라를 쓴다. 자기 이름표·그림자가 눈앞에 따라오지 않게 한다.
    if (this.firstPerson && !this.canWalkFirstPerson()) this.setFirstPerson(false);
    const walk = this.firstPerson;
    if (walk) {
      this.me.mesh.visible = this.me.shadow.visible = this.me.cast.visible = false;
      if (this.me.cigarette) this.me.cigarette.visible = false;
    }
    const pose = walk ? terraceWalkPose(walk, this.walker, aspect, lift)
      : officeCameraPose(this.focus, halfHeight, bounds, turned.tilt, turned.fov, this.yaw);
    this.shotYaw = walk?.yaw ?? this.yaw;
    // 난간을 넘으면 시선을 아래로 내린다. 원래 회전·확대 설정은 바꾸지 않는다.
    const track = this.viewSpace !== null && officeSpaceOutdoor(this.viewSpace) ? lab?.track() : null;
    if (track) {
      const { follow } = track;
      const pan = {
        x: this.focus.x + (track.x - this.focus.x) * follow,
        z: this.focus.z + (track.rail + .85 - this.focus.z) * follow,
      };
      this.shotYaw -= (this.yaw - 4 * Math.round(this.yaw / 4)) * follow;
      const viewHeight = halfHeight + (Math.min(4.6, Math.max(3.3, halfHeight * .78)) - halfHeight) * follow;
      Object.assign(pose, officeCameraPose(pan, viewHeight, bounds, turned.tilt + (47 - turned.tilt) * follow, turned.fov, this.shotYaw));
      pose.target.y -= 1.72 * follow;
      pose.position.y -= 1.72 * follow;
      pose.near = Math.max(.25, pose.near - 2 * follow);
      pose.far += 6;
    }
    this.eye = pose.position;
    // 화면 아래 한 줄: 지금 F 를 누르면 되는 일. 무엇이 열려 있는 동안에는 비운다(패널이 스스로 알린다).
    // 카메라의 자리를 정한 뒤에 본다 — 가려져 내려간 벽의 보드는 닿지 않는데, 어느 벽이 가리는지는 시점에 따라 다르다.
    const action = this.open ? null : this.fAction(), boardItem = action?.type === 'board' ? this.boardItem(action.id) : null;
    const ventItem = action?.type === 'vent' ? this.boardItem(action.id) : null;
    const wayTo = action?.type === 'way' ? officePortalInReach(this.grid, this.ways, this.walker) : null;
    // 달리 할 일이 없을 때, 맞닿은 다른 공간으로 난 문 곁이면 F 는 그 문을 걸어서 지난다(walk): 어디로 가는지 알려 준다.
    const walkOut = action?.type === 'walk' ? this.doorBeside() : null;
    const prompt = officeFPrompt(action, boardItem ? { board: this.boardTarget(boardItem).title }
      : ventItem ? { vent: officeVentName(ventItem.kind), ventOpen: !!gas?.ventOpen(ventItem.id) }
        : wayTo ? { way: officeSpaceName(wayTo.toSpace) }
          : walkOut ? { way: officeSpaceName(walkOut.to) }
            : action?.type === 'person' ? { person: this.nameOf(action.id) ?? undefined, acts: this.actsFor(action.id), refuses: this.people?.refuses(action.id) ? this.nameOf(action.id) ?? '동료' : undefined }
              : action?.type === 'thing' ? { thing: this.thingName(action.id) }
                : action?.type === 'spot' ? { desk: this.nameOf(action.id) ?? undefined }
                  : action?.type === 'desk' ? { myDesk: !!this.deskShown?.view, left: this.leftOnMine() }
                    : action?.type === 'release' ? { carried: held === 'carried' }
                      : action?.type === 'chair' ? { person: this.nameOf(action.id) ?? undefined, again: !!this.chairs.pose(action.id) }
                        : action?.type === 'push' ? { power: lab?.strength ?? 0 }
                          : action?.type === 'gymOff' ? { checking: !lab?.exercising }
                            : action?.type === 'gym' || action?.type === 'siren' ? { machine: this.propName(action.id) }
                              : action?.type === 'cat' || action?.type === 'catDown' ? this.cat?.prompt()
                              // F 가 할 일이 없을 때만: 닿는 운동 기구를 남이 쓰고 있으면 알린다(그 기구는 F 를 잡지 않는다).
                              // 끌 수 있었을 의자에 '장난 받지 않기'인 동료가 앉아 있으면 그 까닭도(운동 기구의 안내가 먼저다).
                              : !action && !this.open && this.labFree() ? { busy: this.propName(lab?.reach(this.walker).busy?.id), refuses: this.chairRefuserName() } : {});
    // 한 줄은 F 의 판단 하나(officeFPrompt)에서 나온다 — 그 위에 따로 얹는 안내가 없다. 날아가는 동안은 비우고, 사람의 메뉴가 열려 있으면 메뉴의 것이다.
    const line = lab?.flying ? '' : this.acting ? '숫자키나 화살표로 골라요 · Esc 닫기' : prompt;
    if (line !== this.prompt) { this.prompt = line; this.options.onPrompt?.(line); }
    const camera = this.camera;
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    camera.fov = pose.fov; camera.aspect = aspect; camera.near = pose.near; camera.far = pose.far;
    // 테라스 바깥이 보이는 채로 크게 물러나면 야경을 보려는 것이다: 사무실 · 테라스를 화면 아래쪽으로 내려 하늘과 먼 풍경을 넓게 담는다
    // (2026-12-19 한솔). 화면만 옮기므로 누르기 · 이름표 · 책상 소품도 같은 카메라라 그대로 맞는다. 날아가는 동안은 옮기지 않는다.
    let skyward = 0;
    if (!walk && this.terraceOutside() && !track && !this.deco.getState().edit.on) {
      const theta = this.yaw * Math.PI / 2;
      const dz = (focusAt.x - this.focus.x) * Math.sin(theta) + (focusAt.z - this.focus.z) * Math.cos(theta);
      const foot = officeScreenPoint({ dx: 0, y: 0, dz }, halfHeight, aspect, turned.tilt, pose.fov);
      const lift = officeTerraceLift(this.terraceFar(), this.yaw, turned.tilt, foot?.v ?? -1, readOfficeRenderSettings().street);
      skyward = Math.round(this.view.lowH * lift);
    }
    if (skyward > 0) camera.setViewOffset(this.view.lowW, this.view.lowH, 0, -skyward, this.view.lowW, this.view.lowH);
    else if (camera.view) camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
    camera.updateMatrixWorld();
    if (this.motion) {
      const p = this.me.mesh.position;
      const face = this.motion.tracksEyes ? this.project(p.x, p.y, p.z, 1.02) : null;
      // 의자에 있으면(게임 탁자 · 끌려가는 의자도) 앉아 있기다. 꾸미는 동안에는 그린 동작을 쓰지 않는다.
      const doing: OfficeDoing = { ...this.doingOf(this.myId), moving: this.walker.moving || !!mine?.moving, running, seated };
      if (this.deco.getState().edit.on) doing.scene = 'keep';
      // 그림 창고의 rev 를 넘긴다: 내 그림이 바뀌었는지는 rev 가 바뀐 때만 점으로 본다(한 장마다 보지 않는다).
      const drawn = this.art.getState();
      if (this.scene.showPerson(this.me, this.motion.step(this.me, drawn.avatar, doing, face, this.reduce, drawn.rev))) this.mustDraw = true;
    }
    // 담배 동작이 도는 동안에는 입에 물린 담배를 그리지 않는다. 연기가 나는 자리는 그대로다(stepSmoke).
    this.scene.smokePerson(this.me, this.myEmber, this.motion?.smokes);
    // 원근이 거의 없으면 옆벽의 창이 화면에 서지 않는다: 그때만 벽 윗면에 유리 띠를 보인다.
    this.scene.setFlatView(pose.fov <= OFFICE_FLAT_FOV_DEG);
    const marking = this.scene.stepMark(dt, this.reduce);
    // 나를 가리는 가로 벽은 낮은 턱으로 내려간다. 내려가고 올라오는 동안은 계속 그린다.
    const dropping = this.scene.stepWalls(focusAt, dt, this.reduce || !!walk, pose.position, !!walk);
    const cat = this.stepCat(true);
    // 문짝은 누가 가까이 가면 열리고 지나가면 닫힌다 — 나와, 걸어 다니는 남들과 고양이들(움직임 '최소'면 바로). 열리고 닫히는 동안은 계속 그린다.
    // 닫힌 나무 · 젖빛 문짝이 나를 가릴 자리에 서 있는 동안에도 열어 둔다(벽 가림과 같은 눈으로 본다).
    const leafing = this.scene.stepDoors([this.walker, ...(this.people?.walkers() ?? []), ...this.chairs.poses(), ...(this.cat?.at ?? [])], dt, this.reduce, walk ? undefined : { me: focusAt, eye: pose.position });
    // 세로로 선 벽은 내려가지 않는다: 몸이 그런 벽에 절반 넘게 가려지면 가려진 부분을 벽 위에 옅게 비춘다(켜고 끄는 표시 — 움직임이 아니다).
    this.seeThrough = this.scene.stepSeeThrough(this.me, camera);
    const talking = !!this.people?.layTags(dt, this.reduce);
    this.stepActs();
    const looking = this.railView?.step(dt, this.reduce) ?? false;
    const active = (!seated && (officeWalkerBusy(this.walker) || input.x !== 0 || input.z !== 0)) || !eased.settled || !turned.settled || marking || dropping || leafing || this.hop > 0;
    // 보는 방향이 이번 장에 돌았으면 그린다. 아직 돌아가는 중이면(swinging) 반복도 세우지 않는다.
    const swinging = !walk && this.yaw !== this.yawGoal;
    if (swung) this.mustDraw = true;
    // 새 거리로 옮겨 가는 동안도 같다.
    if (nearing) this.mustDraw = true;
    // 사무실 불(v1.172.0): 불 꺼진 실내의 빛을 이번 장에 맞춘다. 형광등이 깜빡이거나 남의 손전등이 도는 동안은 다음 장도 그린다.
    // 수조에 있는 동안 동료의 움직임과 재실은 계속 받되 가려진 사무실의 조명과 렌더링은 쉰다.
    const lighting = this.open !== 'habitat' && this.stepLight(dt, info, seated, lift);
    if (lighting) this.mustDraw = true;
    // 보이는 남이 걸었거나, 나타나고 사라졌다.
    if (others?.changed || playing.changed || things.changed) this.mustDraw = true;
    const outside = !!this.options.terracePreview && this.viewSpace !== null && officeSpaceOutdoor(this.viewSpace) && (readWeather().enabled || !!this.railView);
    // 테라스의 다음 장이 이번 장과 달라질 때만 다시 그린다: 움직임 '최소'면 테라스가 멈춘 한 장을 그리고 moving() 으로 답한다(차 · 행인 · 비는 멈추고,
    // 놀라는 행인 · 옅어지는 발자국 · 떨어지는 사람의 그림자만 센다). 분 · 날씨가 바뀐 것은 subscribeWeather → wake() 가 한 장을 그리게 한다.
    const sky = this.open !== 'habitat' && outside && (this.terrace?.moving(_now / 1000, this.reduce) ?? true);
    if (looking) this.mustDraw = true;
    const canSeeTank = this.aquaria.length && this.pace.draw && this.pace.maxFps === undefined && !this.clubActive
      && (!this.open || this.open === 'mydesk');
    this.setTankRate(canSeeTank ? this.scene.aquariumRate(this.aquaria, camera, this.walker, this.deviceW / (window.devicePixelRatio || 1)) : 0);
    if (this.paintTank(_now)) this.mustDraw = true;
    // 테라스에서 고양이가 걷거나 뛰는 동안은 사람이 걸을 때처럼 그린다.
    if (sky && cat?.moved && cat.next === 0) this.mustDraw = true;
    const requested = this.mustDraw || active || this.wasActive || gasChanged;
    let draw = requested;
    if (outside) {
      const { mode, level } = readTerraceQuality();
      const blurred = this.pace.maxFps !== undefined;
      if (!info.realDtMs) this.resetTerracePace(); // 크기 변경은 바로 반영한다.
      if (mode === 'auto' && !blurred && info.realDtMs > 0) {
        reportTerraceLevel(this.terraceLoad.tick(_now, info.realDtMs, level));
        this.monitoring = true;
      }
      draw = this.terracePacer.due(_now, readTerraceQuality().level, sky, requested, this.reduce, blurred);
    } else if (this.monitoring) this.resetTerracePace();
    // 조작이 끝난 마지막 한 장도 놓치지 않는다. 그리기를 미뤄도 걷기와 입력은 매 프레임 처리한다.
    this.mustDraw = requested && !draw;
    if (draw) { this.draw(); }
    else if (cat?.moved && !requested && !sky && this.catShows()) { this.catReused++; this.present(this.renderer, this.scene, performance.now(), 0); }
    this.wasActive = active;
    // 구름이 있는 동안, 그리고 구름이 사라진 뒤에도 내 방의 공기 표시가 '상쾌함'으로 돌아올 때까지는 반복을 세우지 않는다.
    this.busy = active || (!!gas && gas.live) || (this.shownAir?.level ?? 0) > 0;
    if (looking) this.busy = true;
    if (this.nearSpan !== 1) this.busy = true;
    // 남이 걷는 동안과 말풍선이 떠 있는 동안에도 시간이 흘러야 한다. 모두 서고 말풍선이 내려가면 쉰다.
    if (others?.moving || talking || playing.busy || things.busy) this.busy = true;
    // 누가 담배를 피우는 동안에도: 다음 모금의 때가 와야 한다.
    if (burning) this.busy = true;
    // 라이터가 켜져 있거나 방구 불이 타는 동안에도.
    if (firing) this.busy = true;
    // 이번 장에 놀이에서 풀려났으면 다음 장에 자리를 알린다(위의 mustTell).
    if (this.mustTell) this.busy = true;
    // 걸어서 막 넘은 문의 F 를 쉬는 시간도 흘러야 한다(키를 떼고 서 있어도). 쉬면 남은 시간이 멈춰 안내도 F 도 돌아오지 않는다.
    if (this.walkedThrough > 0) this.busy = true;
    // 창 안 그림이 간격 때문에 한 장 늦었으면 다음 장도 그린다(따라잡으면 false 가 되어 쉰다).
    if (this.windowsBehind) { this.mustDraw = true; this.busy = true; }
    // F 의 안내 줄과 문은 고양이보다 먼저 셈했다: 이번 장에 그 답이 달라졌으면 한 장 더.
    if (cat?.full) this.mustDraw = true;
    if(playingFX||lab?.active)this.busy=true;
    if (sky || this.mustDraw) this.busy = true;
    if (lighting) this.busy = true;
    // 사무실 시계는 멈추고 공유 루프에 다음 수조 그림 · 고양이의 다음 모습만 요청한다.
    if (!swinging && !this.busy && (this.tankMoving() || cat)) { this.loop?.setStill(true); return this.restStill(cat); }
    if (swinging) this.busy = true;
    this.loop?.setStill(!this.busy);
    return true;
  };

  // ─── 사무실 불(v1.172.0) — 안쪽 ───

  /** 지금 실내를 보고 있나(테라스 · 꾸미기가 아니다). 공간이 하나뿐이면 늘 실내다. */
  private lightIndoor(): boolean {
    if (this.deco.getState().edit.on) return false;
    return this.viewSpace === null || !officeSpaceOutdoor(this.viewSpace);
  }

  /** 실내 불이 바뀌었다. u 는 바꾼 사람 — 남이면 알린다(내가 바꿨거나, 통로가 새 무대에 다시 넣어 준 것이면 null 이나 내 id). */
  private applyDark(dark: boolean, u: string | null): void {
    if (dark === this.lightsDark) return;
    this.lightsDark = dark;
    if (!dark) this.handSent = null;
    // 손전등을 꺼 둔 동안: 불이 꺼지면 내 손전등이 꺼져 있다고 알린다 — 옛 앱(v1.172.0~v1.173.1)은 듣지 못한 사람의 손전등을 켜진 것으로 그린다.
    else if (!OFFICE_HAND_ON) this.sendHand(true);
    if (u && u !== this.myId) {
      // 막 들어왔으면(먼저 와 있던 사람들이 알려 준 것) 누가 껐는지가 아니라 꺼져 있다는 것만 알린다.
      const name = this.nameOf(u) ?? '동료', arrived = this.lineSince !== null && performance.now() - this.lineSince < OFFICE_NEWCOMER_MS * 2;
      this.options.onNotice?.(!dark ? `${name} 님이 사무실 불을 켰어요` : arrived ? '사무실 불이 꺼져 있어요' : `${name} 님이 사무실 불을 껐어요`);
    }
    this.tellLights();
    this.wake();
  }

  private tellLights(): void {
    const state = this.lightsState(), key = `${state.dark}${state.fx}${state.indoor}${state.hand}`;
    if (key === this.lightsTold) return;
    this.lightsTold = key;
    this.options.onLights?.(state);
  }

  /** 마우스가 가리키는 바닥(무대 위에 있을 때 — 카메라가 움직여도 같은 화면 자리를 다시 잰다). */
  private handPointer: { clientX: number; clientY: number } | null = null;

  /** 내 손전등이 비추는 바닥(마우스가 무대 위에 있고 내게서 조금 떨어진 곳을 가리킬 때). 아니면 null — 보는 쪽을 비춘다. */
  private myHandAim(): { x: number; z: number } | null {
    const aim = this.handAim, w = this.walker;
    return aim && Math.hypot(aim.x - w.x, aim.z - w.z) > 0.3 ? aim : null;
  }

  /** 내 손전등의 16방위(남들에게 알리는 값). */
  private myHandIndex(): number {
    const aim = this.myHandAim(), w = this.walker;
    return (aim ? officeHandAim(aim.x - w.x, aim.z - w.z) : null) ?? officeFacingAim(w.dir);
  }

  /**
   * 내 손전등을 같이 있는 사람들에게 알린다. now 면 바로(켜고 끔 · 새로 온 사람). 아니면 장마다 불려, 쪽이 16방위로 달라졌고 앞서 알린 뒤
   * 0.4초가 지났을 때만 보낸다(걷기를 모아 보내듯이 — 마우스를 휘저어도 몇 번 나가지 않는다). 참을 돌려주면 아직 보내지 못한 쪽이 있다(다음
   * 장도 그려 그때 보낸다). 앉아 있으면 남들이 내 손전등을 끈 것으로 보므로 보내지 않는다.
   */
  private sendHand(now = false): boolean {
    if (!this.options.onDeed || !this.lightsDark) return false;
    const a = this.myHandIndex(), at = performance.now();
    if (now) {
      this.handSent = a; this.handSentAt = at;
      this.options.onDeed({ v: 1, k: 'h', o: this.handOff ? 0 : 1, a });
      return false;
    }
    if (this.handOff || this.seatId !== null || a === this.handSent) return false;
    if (at - this.handSentAt < OFFICE_HAND_GAP_MS) return true;
    this.handSent = a; this.handSentAt = at;
    this.options.onDeed({ v: 1, k: 'h', o: 1, a });
    return false;
  }

  /** 손전등을 든 사람들(보이는 실내에 서 있고 켜 둔 사람). 첫째는 나(들고 있으면). 손전등을 꺼 둔 동안은 아무도 없다(남이 켰다고 알려 와도). */
  private lightHands(seated: boolean, lift: number): OfficeLightHand[] {
    const hands: OfficeLightHand[] = [], walker = this.walker;
    if (!OFFICE_HAND_ON) return hands;
    if (!this.handOff && !seated && !this.lab?.airborne(this.myId)) {
      const aim = this.myHandAim(), [fx, fz] = officeHandAimVec(officeFacingAim(walker.dir));
      const angle = aim ? Math.atan2(aim.x - walker.x, -(aim.z - walker.z)) : Math.atan2(fx, -fz);
      hands.push({ u: this.myId, x: walker.x, z: walker.z, angle, lift, aim });
    }
    for (const one of this.playPeople().slice(1)) {
      if (one.seated || this.lab?.airborne(one.u)) continue;
      if (this.viewSpace !== null && officeSpaceAt(this.grid, this.spaces, one.x, one.z) !== this.viewSpace) continue;
      const told = this.hands.get(one.u);
      if (told?.o === 0) continue;
      const [dx, dz] = officeHandAimVec(told?.a ?? officeFacingAim(one.dir));
      hands.push({ u: one.u, x: one.x, z: one.z, angle: Math.atan2(dx, -dz), lift: 0 });
    }
    return hands;
  }

  /**
   * 한 장마다: 불 꺼진 실내의 빛을 맞춘다. 참을 돌려주면 다음 장도 그린다(형광등이 깜빡이는 중 · 남의 손전등이 도는 중).
   * 불을 끈 적이 없으면 아무것도 만들지 않는다. 조명 효과가 이 PC 에 무거우면(한 장에 45ms 넘게 4초) 저절로 끄고 알린다.
   */
  private stepLight(dt: number, info: FrameInfo, seated: boolean, lift: number): boolean {
    if (!this.lightsDark && !this.light && !this.iceDark) return false;
    const light = this.light ??= this.makeLight();
    const indoor = this.lightIndoor();
    if (OFFICE_HAND_ON && !this.handOff && this.handPointer && this.lightsDark) {
      const point = this.floorPoint(this.handPointer as PointerEvent);
      this.handAim = point ? { x: point.x, z: point.z } : null;
    }
    const weather = readWeather();
    const lit = this.lightsDark && indoor && this.lightFx && !this.iceDark;
    const { mode, animating } = light.step({
      dark: this.lightsDark || this.iceDark, indoor, fx: this.lightFx && !this.iceDark, gloom: this.iceDark, minutes: weather.minutes, weather: weather.weather, blind: weather.blind,
      me: { x: this.walker.x, z: this.walker.z }, hands: lit ? this.lightHands(seated, lift) : [], reduce: this.reduce,
      fires: lit && this.fire?.active ? this.fire.lights(performance.now() / 1000, this.reduce) : undefined,
    }, dt);
    if (mode !== this.lightMode) {
      this.lightMode = mode;
      this.mustDraw = true;
      this.scene?.daylight?.hideBeam(mode === 'lit');
      if (mode !== 'lit') light.release();
      this.lightSince = 0; this.lightSlow = 0; this.lightPace = 16;
    }
    const waiting = this.lightsDark && indoor && this.sendHand();
    this.tellLights();
    // 무거운지: 창이 보이고 제 빠르기로 그리는 동안의 장 간격만 잰다(처음 3초는 재질을 짓느라 늦으므로 넘긴다).
    if (mode === 'lit' && info.realDtMs > 0 && this.pace.maxFps === undefined && document.visibilityState === 'visible') {
      const seconds = info.realDtMs / 1000;
      this.lightSince += seconds;
      this.lightPace = this.lightPace * 0.9 + info.realDtMs * 0.1;
      this.lightSlow = this.lightSince > 3 && this.lightPace > OFFICE_LIGHT_SLOW_MS ? this.lightSlow + seconds : Math.max(0, this.lightSlow - seconds / 2);
      if (this.lightSlow > 4) {
        this.setLightFx(false);
        this.options.onNotice?.('이 PC 에서는 조명 효과가 무거워 껐어요. 왼쪽 위 불 단추에서 다시 켤 수 있어요.');
      }
    }
    return animating || waiting;
  }

  private makeLight(): OfficeLighting {
    const light = new OfficeLighting(this.renderer, officeLightLook());
    light.setLayout(this.deco.getState().deco.layout);
    return light;
  }

  /**
   * 무대가 쉬는 동안의 다음 장: 물고기나 고양이가 바로 이어 움직이면 false(다음 장을 청한다), 고양이가 잠깐 가만있으면 그때 깨우는 시계를 걸고
   * true(그때까지 잔다). 둘 다 없으면 부르지 않는다.
   */
  private restStill(cat: OfficeCatTurn | null): boolean {
    this.cat?.rouse();
    if (this.tankMoving() || !cat || cat.next < 34) return false;
    this.cat?.doze(cat.next);
    return true;
  }

  private draw(): void {
    if (this.open === 'habitat') return;
    const { renderer, scene, lowTarget } = this;
    if (!scene || !lowTarget) return;
    const began = performance.now();
    let gpuMs: number | undefined;
    if (this.monitoring) {
      const gl = renderer.getContext();
      if ('createQuery' in gl) gpuMs = (this.terraceTimer ??= new TerraceGpuTimer(gl)).begin(began);
    }
    // 테라스에 나가 있으면 바탕이 하늘이다. 실내와 꾸미는 동안은 앱의 배경색.
    renderer.setClearColor(this.viewSpace !== null && officeSpaceOutdoor(this.viewSpace) ? this.skyColor : this.clearColor, 1);
    renderer.setRenderTarget(lowTarget);
    renderer.clear();
    const exterior = this.terraceOutside();
    // 실제 화면 크기로 그리는 유리는 소품과 같은 깊이 검사와 반투명 겹침 처리를 받는다.
    // 테라스, 편집 미리보기와 스텐실 없는 장치는 원래 재질을 쓴다.
    this.tankFine = scene.setAquariumFine(!!this.tankRate && !exterior
      && !this.deco.getState().edit.on && !!renderer.getContext().getContextAttributes()?.stencil,
      this.lightMode === 'lit' ? this.light?.look : undefined);
    this.terraceState.exterior.value = exterior ? 1 : 0;
    this.terraceState.lookoutLens.value.x = 0;
    const streetDeck = exterior && readOfficeRenderSettings().street && !this.deco.getState().edit.on;
    this.deckDetails.sync(scene.world, this.grid, this.spaces, streetDeck ? this.viewSpace : null,
      this.shownItems, this.deco.getState().deco.layout.wallSkins, this.roomBuilds);
    this.terraceState.glassRail.value = streetDeck ? 1 : 0;
    scene.daylight?.update(readWeather(), this.viewSpace === 0);
    let extra = 0;
    this.windowsBehind = false;
    if (exterior) {
      const seconds = began / 1000;
      const terrace = this.terrace ??= new OfficeTerrace(this.terraceState);
      terrace.setDeck(this.grid,this.spaces,this.viewSpace);
      const view = this.railView;
      if (view && readOfficeRenderSettings().street) {
        view.place(this.terraceState.deckRect.value, lowTarget.width / lowTarget.height, this.terraceState.lookoutLens.value, terrace.frontZ);
        const { calls } = terrace.update(renderer, view.camera, view.focus, view.yaw, lowTarget.width, lowTarget.height,
          seconds, undefined, this.reduce, 1, this.view?.scale ?? 1);
        renderer.setRenderTarget(null);
        renderer.clear();
        renderer.render(this.blitScene, this.blitCamera);
        this.finishDraw(calls + renderer.info.render.calls, began, gpuMs);
        return;
      }
      const {tone,calls} = terrace.update(renderer, this.camera, this.firstPerson ? this.walker : this.focus, this.shotYaw, lowTarget.width, lowTarget.height, seconds,{
        x:this.walker.x,z:this.walker.z,moving:this.walker.moving&&!this.lab?.airborne(this.myId),gasAt:Number.isFinite(this.lastFart)?this.lastFart/1000:-100,
        people:this.playPeople().slice(1).filter(p=>officeSpaceAt(this.grid,this.spaces,p.x,p.z)===this.viewSpace).map(p=>this.lab?.airborne(p.u)?{...p,moving:false}:p),
        fall:this.lab?.flight
      }, this.reduce, this.firstPerson ? 1 : this.terraceFar(), this.view?.scale ?? 1, !!this.firstPerson);
      this.catSky = tone;
      this.windowsBehind = scene.previewWindows(true, tone.n, tone.dusk, seconds);
      extra = calls;
      // 해 · 달이 테라스의 사람에게 드리우는 그림자: 바깥의 빛과 같은 방향 · 세기로(낮게 뜰수록 길다).
      const light = this.terraceState.tlSun.value, flat = Math.hypot(light.x, light.z);
      scene.castLight(light.w > 0.01 && light.y > 0.03 && flat > 1e-3
        ? { dirX: -light.x / flat, dirZ: -light.z / flat, length: Math.min(6, 1.5 * flat / light.y), strength: Math.min(1, light.w * 1.4), clip: this.terraceState.deckRect.value,
          map: this.terraceState.tlShadowMap.value, matrix: this.terraceState.tlShadowMatrix.value, shade: this.terraceState.tlShade.value }
        : null);
    } else {
      scene.castLight(null);
      if (this.terrace) scene.previewWindows(false, 0, 0, 0);
    }
    // 사무실 불(v1.172.0): 불 꺼진 실내를 조명 효과로 보는 동안은 재질을 빛 재질로 맞추고 빛을 넣는다(render/light/OfficeLighting.ts).
    const light = this.light, mode = light ? this.lightMode : 'off';
    if (light && mode === 'lit') light.prepare(scene.world, this.tankFine);
    // 방구 불 · 라이터의 빛(v1.173.1): 옮겨 그리는 칸이 그림판의 깊이로 둘레를 비춘다(officeFireGlow.ts). 조명 효과로 보는 불 꺼진 실내는
    // 진짜 점광원이 비추므로(fire.lights) 여기서는 비추지 않는다. 조명 효과를 끈 어두운 화면은 뒤에서 곱해 어두워지는 만큼 미리 키운다.
    const glows = this.fire?.active && mode !== 'lit' ? this.fire.glowLights(began / 1000, this.reduce) : [];
    // 얼음땡의 정전: 그림판은 옮겨 그리는 칸이 어둡게 한 뒤 불빛을 더하고(night), 따로 그리는 보드 · 책상 소품은 조명 효과로 볼 때처럼 따로 곱한다.
    const night = this.iceDark && !!light && mode === 'dim', apart = mode === 'lit' || night;
    if (night) glows.unshift(...this.iceGlow);
    if (night) this.fireGlow.fireGlowNight.value.copy(light.tone); else this.fireGlow.fireGlowNight.value.setRGB(1, 1, 1);
    if (setOfficeFireGlow(this.fireGlow, glows, light && mode === 'dim' && !night ? 1 / light.dimLevel : 1) > 0 && !exterior) {
      // 테라스 바깥을 그릴 때는 OfficeTerrace.update 가 같은 카메라로 이미 맞췄다.
      this.camera.updateMatrixWorld();
      this.terraceState.inverseViewProjection.value.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse);
      this.terraceState.screenDots.value.set(lowTarget.width, lowTarget.height);
    }
    scene.cullBoxFaces = readOfficeRenderSettings().optimized && !(mode === 'lit' && light?.activeShadows);
    try {
      renderer.render(scene.world, this.camera);
    } finally {
      scene.restoreBoxFaces();
    }
    this.present(renderer, scene, began, renderer.info.render.calls + extra, gpuMs);
  }

  /** 사무실이 멈춰 있고 유리만 움직이면 마지막 그림판의 색과 깊이로 화면만 다시 합성한다. */
  private present(renderer: WebGLRenderer, scene: OfficeScene, began: number, calls: number, gpuMs?: number): void {
    const light = this.light, mode = light ? this.lightMode : 'off', exterior = this.terraceOutside();
    // 얼음땡의 정전: 따로 그리는 보드 · 책상 소품 · 수조 유리는 조명 효과로 볼 때처럼 따로 곱한다.
    const night = this.iceDark && !!light && mode === 'dim', apart = mode === 'lit' || night;
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(scene.sharp, this.camera);
    calls += renderer.info.render.calls;
    // 화면 해상도로 따로 그리는 보드는 빛 재질로 바꿀 수 없다: 방의 밝기만큼 어둡게 곱한다(그 위를 그림판이 덮고, 보드 자리만 뚫려 보인다).
    if (light && apart) light.dim();
    if (exterior && this.terraceState.rainSnow.value.x > 0 && this.view && this.view.scale >= 2 &&
        this.blitGeometry && this.blitMaterial && readOfficeRenderSettings().optimized) {
      this.rainPass ??= new TerraceRainPass(this.blitGeometry);
      calls += this.rainPass.draw(renderer, this.blitScene, this.blitCamera, this.blitMaterial, this.lowTarget!.width, this.lowTarget!.height);
    } else {
      renderer.render(this.blitScene, this.blitCamera);
      calls += renderer.info.render.calls;
    }
    const fineProps = scene.finePropsShown() || !!this.cat?.visible;
    if (this.tankFine || fineProps) {
      calls += this.drawFine(renderer, scene);
      // 또렷한 책상 소품도 같은 까닭으로 — 소품이 그려진 점(스텐실)만. 조명 효과의 유리는 빛을 직접 받으므로 정전 때만 함께 곱한다.
      if (light && apart && (fineProps || night)) light.dim(true);
    }
    // 조명 효과를 끈 PC: 그림자 · 손전등 없이 화면 전체를 방의 밝기만큼 어둡게만 한다.
    if (light && mode === 'dim' && !night) light.dim();
    // 불 꺼진 방에서 반짝이는 고양이의 눈: 어둠을 곱한 그 위에.
    const eyes = this.cat?.glow;
    if (eyes) { renderer.render(eyes, this.camera); calls += renderer.info.render.calls; }
    // 자리 이름표: 도트 세계를 옮긴 그 위에, 같은 카메라로 화면 해상도 그대로 그린다(없으면 부르지 않는다).
    const labels = this.seatLabels;
    if (labels && labels.count > 0) {
      // 한 칸이 화면에서 몇 점인지 알려 준다: 멀리 물러났을 때 글자가 읽히는 크기 아래로 내려가지 않게.
      const view = this.view;
      labels.face(this.camera, view ? OFFICE_TEXEL * view.scale / (view.minify * this.nearSpan) / (window.devicePixelRatio || 1) : 0);
      renderer.render(labels.scene, this.camera);
      calls += renderer.info.render.calls;
    }
    if(this.lab&&this.me)this.lab.draw(this.camera,this.canvas,this.walker,!!this.space,this.art.getState().avatar[this.me.frame[0] as OfficeFacing],id=>this.people?.trailPixels(id),this.chairs.active?this.chairs.spins():undefined,!!this.firstPerson);
    this.finishDraw(calls, began, gpuMs);
  }

  private finishDraw(calls: number, began: number, gpuMs?: number): void {
    this.drawCalls = calls;
    // 점검용: 한 장을 그리는 데 든 시간의 평균(최근 장일수록 무겁게 센다).
    if (this.monitoring) this.terraceTimer?.end();
    const took = performance.now() - began;
    if (this.monitoring) this.terraceLoad.draw(took, gpuMs);
    this.drawMs = this.draws ? this.drawMs * 0.9 + took * 0.1 : took;
    this.draws += 1;
  }

  /**
   * 책상 소품을 화면의 실제 점 그대로 그리고(앞을 가리는 것은 그림판의 깊이로 안다), 소품이 그려진 점에만 유리 · 가스 · 꾸미기 표시를 한 번
   * 더 덮는다(render/officeDeskFine.ts). 카메라도 장면도 도트 세계의 것 그대로이고, 보는 층만 바꾼다. 그리는 부름의 수를 돌려준다.
   */
  private drawFine(renderer: WebGLRenderer, scene: OfficeScene): number {
    const { world } = scene, { layers } = this.camera, { stencil } = renderer.state.buffers, gl = renderer.getContext();
    // 자리는 도트 세계를 그릴 때 이미 계산했다.
    world.matrixWorldAutoUpdate = false;
    try {
      layers.set(OFFICE_FINE_LAYER);
      renderer.render(this.tankFine ? world : scene.overlay, this.camera);
      const calls = renderer.info.render.calls;
      // 소품이 화면 밖이면 덮을 것도 없다.
      if (calls === 0 || !gl.getContextAttributes()?.stencil) return calls;
      layers.set(OFFICE_OVER_LAYER);
      scene.fine.dots.value.copy(scene.fine.lens.value);
      stencil.setTest(true);
      stencil.setMask(0);
      // 일반 소품과 직접 조명된 유리 모두에 반투명 창과 가스를 덧칠한다. 밝기 보정은 소품에만 한다.
      stencil.setFunc(gl.EQUAL, OFFICE_FINE_MARK, OFFICE_FINE_MARK);
      stencil.setOp(gl.KEEP, gl.KEEP, gl.KEEP);
      // 잠가 두면 재질이 스텐실 시험을 끄지 못한다.
      stencil.setLocked(true);
      renderer.render(scene.overlay, this.camera);
      return calls + renderer.info.render.calls;
    } finally {
      stencil.setLocked(false);
      stencil.setTest(false);
      layers.set(0);
      scene.fine.dots.value.set(0, 0, 1);
      world.matrixWorldAutoUpdate = true;
    }
  }

  private resize(entry?: ResizeObserverEntry): void {
    if (this.disposed) return;
    const ratio = window.devicePixelRatio || 1, exact = entry?.devicePixelContentBoxSize?.[0];
    const deviceW = exact ? Math.round(exact.inlineSize) : Math.round(this.host.clientWidth * ratio);
    const deviceH = exact ? Math.round(exact.blockSize) : Math.round(this.host.clientHeight * ratio);
    if (deviceW === this.deviceW && deviceH === this.deviceH) return;
    this.keepPicked();
    this.deviceW = deviceW; this.deviceH = deviceH;
    this.applyView();
    // 그림판의 크기를 바꾸면 그려 둔 것이 지워진다. 반복의 다음 장을 기다리면 빈 장이 한 번 화면에 나간다 — 옆 패널의 폭을 끄는 동안에는
    // 장마다 깜빡인다. 그래서 크기가 바뀐 바로 그 자리에서 한 장 그린다(시간은 흐르지 않는다 — 걷기 · 문 · 가스는 반복이 움직인다).
    if (this.loop) this.onFrame(performance.now(), { dtMs: 0, realDtMs: 0, time: 0, scale: 0 });
  }

  /**
   * 무대의 크기가 바뀌기 바로 전에: 고른 것이 지금 보이고 있으면 새 크기에서도 화면에 남게 적어 둔다(kept). 보이지 않던 것은 데려오지
   * 않는다 — 걸어서 떠나온 가구 쪽으로 화면이 튀지 않게. 마지막으로 그린 카메라로 본다(네 귀퉁이나 한가운데가 보이면 보이는 것이다).
   */
  private keepPicked(): void {
    const box = this.view ? this.deco.getPickedBox() : null;
    if (box) {
      const spots = [[box.x0, box.z0], [box.x1, box.z0], [box.x0, box.z1], [box.x1, box.z1], [(box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2]];
      if (spots.some(([x, z]) => { const at = this.hit.set(x, 0, z).project(this.camera); return Math.abs(at.x) <= 1 && Math.abs(at.y) <= 1; })) this.kept = box;
    }
    // 폭이 바뀐 바로 그 장부터 제자리다: 패널의 폭이 미끄러지지 않으니 화면도 미끄러지지 않는다(늦게 따라가면 그동안 패널 밑에 있다).
    if (this.kept) this.snapCamera = true;
  }

  /** 평소의 도트 굵기(화면의 실제 점 몇 개가 도트 하나인지). 사무실 전체가 들어오는 가장 굵은 정수 배다. */
  private baseScale(): number {
    const ratio = window.devicePixelRatio || 1;
    // 도트 굵기는 화면 배율을 뺀 크기로 고르고(맛보기와 같은 크기로 보인다), 화면의 실제 점의 정수 배로 옮긴다.
    return officeDeviceDotScale(officeDotScale(this.deviceW / ratio, this.deviceH / ratio, this.bounds), ratio);
  }

  /** 지금의 화면 크기·사무실 크기·물러난 단계에 맞춰 그림판과 옮겨 그릴 자리를 다시 잡는다. */
  private applyView(): void {
    if (this.disposed) return;
    const { deviceW, deviceH } = this;
    if (deviceW === 0 || deviceH === 0) { this.view = null; return; }
    const limits = this.zoomLimits();
    if (limits.near !== this.nearTold) { this.nearTold = limits.near; this.options.onViewNear?.(limits.near); }
    this.zoomStep = Math.max(limits.min, Math.min(this.zoomStep, limits.max));
    // 최대 확대 직후에도 눈높이에서는 거리와 난간이 선명하도록 평상시 도트 크기를 쓴다.
    const zoom = this.firstPerson ? { scale: officeDeviceDotScale(2, window.devicePixelRatio || 1), minify: 1 }
      : officeNearView(limits.base, limits.near - this.zoomStep);
    const scale = zoom.scale;
    const view = { scale, minify: zoom.minify, ...officeLowResView(deviceW, deviceH, scale) };
    this.view = view;
    // 휠 조작 중 같은 크기를 다시 쓰면 다음 그리기 전까지 캔버스가 비어 보인다(렌더러 배율은 1).
    if (this.canvas.width !== deviceW || this.canvas.height !== deviceH) this.renderer.setSize(deviceW, deviceH, false);
    // 그림판을 정수 배로 옮겨 그릴 자리. 화면이 배수로 나누어떨어지지 않으면 가장자리가 조금 화면 밖으로 나간다.
    this.renderer.setViewport(view.offsetX, view.offsetY, view.lowW * scale, view.lowH * scale);
    this.lowTarget?.setSize(view.lowW, view.lowH);
    this.scene?.fine.lens.value.set(view.offsetX, view.offsetY, scale);
    this.wake();
    this.loop?.invalidate();
  }

  /** 테라스 바깥(하늘 · 먼 풍경 · 골목)을 그리는 화면인가. */
  private terraceOutside(): boolean {
    return !!this.options.terracePreview && this.viewSpace !== null && officeSpaceOutdoor(this.viewSpace) && (readWeather().enabled || !!this.lab?.overboard || !!this.railView);
  }

  /** 기본 거리보다 몇 배 멀리서 보고 있나(1 = 기본, 가까이 가면 1 아래). 거리를 옮겨 가는 중이면 그 중간 값이다. */
  private terraceFar(): number {
    const view = this.view;
    return view ? view.minify * this.nearSpan / view.scale * this.baseScale() : 1;
  }

  /** 화면 세로의 절반이 담는 높이(칸). */
  private viewHalfHeight(view: StageView): number {
    return view.lowH / (2 * OFFICE_TEXEL) * view.minify;
  }

  /** 카메라가 담을 범위: 바닥을 깔거나 걷어 내는 동안은 사무실 바깥의 빈 땅(격자가 보이는 데)까지. */
  private cameraBounds(): OfficeBounds {
    const edit = this.deco.getState().edit;
    if (edit.on) return edit.tool === 'floor' || edit.tool === 'erase' ? officeExpandBounds(this.bounds, OFFICE_GROUND_MARGIN) : this.bounds;
    // 걸어 다니는 동안은 지금 보이는 공간의 테두리 안에 머문다(테라스에 나가면 테라스만).
    return this.spaceBounds ?? this.bounds;
  }

  /** 휠 한 칸만큼 물러나거나(+) 다가간다(-). 사무실이 이미 통째로 보이면 더 물러나지 않는다. */
  private zoomBy(steps: number): void {
    const view = this.view;
    if (!view || !this.deco.getState().edit.on || !Number.isFinite(steps) || steps === 0) return;
    if (steps > 0 && this.viewFits(view)) return;
    const limits = this.zoomLimits(), next = Math.min(limits.max, Math.max(limits.min, this.zoomStep + Math.sign(steps)));
    if (next === this.zoomStep) return;
    this.zoomStep = next;
    this.applyView();
  }

  private readonly onWheel = (event: WheelEvent): void => {
    if (this.railView) return;
    // 가운데 단추(휠)를 누르는 동안 휠이 같이 구른 것은 굴린 것이 아니다: 세면 '처음으로'가 한 칸 어긋난 거리에 선다. 본문 스크롤만 막는다.
    if (event.buttons & 4) { event.preventDefault(); return; }
    // 걸어 다니는 동안의 휠은 시점의 거리다(아래의 '마우스 시점' 묶음). 꾸미는 동안에는 예전처럼 물러나기다(저장하지 않는다).
    if (!this.deco.getState().edit.on) { this.onViewWheel(event); return; }
    // 꾸미는 동안의 휠은 화면을 물러나게 한다(본문이 스크롤되지 않게).
    event.preventDefault();
    this.wheelSum += event.deltaY;
    if (Math.abs(this.wheelSum) < WHEEL_STEP) return;
    const steps = Math.sign(this.wheelSum);
    this.wheelSum = 0;
    this.zoomBy(steps);
  };

  // ─── 마우스 시점: 오른쪽 단추로 끌어 돌리기 · 기울이기, 휠로 가까이 · 멀리, 가운데 단추로 처음 시점(규칙은 domain/officeViewMouse.ts) ───

  /** 고른 거리(기본에서 가까이 + · 멀리 - 간 단계 — domain/officeCamera.ts 의 '거리'). 꾸미는 동안의 물러나기(zoomStep)는 여기서부터 센다. */
  private viewNear = 0;
  /** 마지막으로 알린 '먹는 거리'(onViewNear). 아직 알린 적이 없으면 null. */
  private nearTold: number | null = null;
  /** 거리를 바꾼 뒤 옮겨 가는 중인 정도: 지금 화면이 담는 범위 ÷ 새 거리가 담는 범위. 다 왔으면 1. */
  private nearSpan = 1;
  private terraceZoom: { from: number; elapsed: number } | null = null;

  /**
   * 이 화면의 기본 도트 굵기(base), 지금 먹는 거리(near — 고른 거리를 갈 수 있는 끝으로 자른 것), 꾸미는 동안 물러날 수 있는 두 끝.
   * 물러나기는 고른 거리에서 시작한다: 기본 거리면 예전과 같고(0 부터), 멀리 보다가 꾸미기를 켰으면 기본 거리까지는 다가갈 수 있다.
   */
  private zoomLimits(): { base: number; near: number; min: number; max: number } {
    const base = this.baseScale(), range = this.nearRange(base), near = officeNearStep(this.viewNear, 0, range, false);
    return { base, near, min: Math.min(0, near), max: near - range.min };
  }

  /** 이 화면에서 갈 수 있는 거리의 두 끝(휠과 시점 패널이 같이 쓴다). 가장 가까운 끝은 가장 굵은 도트다. */
  private nearRange(base: number): { min: number; max: number } {
    return officeNearRange(base, officeDeviceDotScale(OFFICE_DOT_SCALE_MAX, window.devicePixelRatio || 1));
  }

  /** 지금 보이는 공간이 이 거리에서 화면에 통째로 들어오는지. 들어오면 더 멀어질 것이 없다. */
  private viewFits(view: StageView): boolean {
    return officeViewFits(this.cameraBounds(), this.viewHalfHeight(view), view.lowW / view.lowH, this.angleGoal.tilt, this.angleGoal.fov, this.turn);
  }

  /** 거리를 고른다('처음으로' · 설정에서 읽은 값 · 휠과 패널의 한 단계). 부드럽게 옮겨 가고, instant 이거나 움직임 '최소'면 바로다. */
  setViewNear(near: number, instant = false): void {
    const next = parseOfficeNear(near), before = this.view;
    if (this.disposed || next === this.viewNear) return;
    // 지금 화면이 담고 있는 범위(도트 하나의 굵기로 잰다)에서 새 거리의 범위로 옮겨 간다 — 옮겨 가는 중이었으면 거기서부터.
    const seen = before ? before.minify * this.nearSpan / before.scale : 0;
    this.viewNear = next;
    this.applyView();
    const view = this.view;
    this.nearSpan = view && seen > 0 && !instant && !this.reduce ? seen * view.scale / view.minify : 1;
    this.terraceZoom = this.nearSpan !== 1 && this.terraceOutside() && !this.lab?.overboard
      ? { from: this.nearSpan, elapsed: 0 } : null;
  }

  /** 한 단계 가까이(1) · 멀리(-1) 가고 알린다 — 휠 한 칸과 시점 패널의 단추가 같은 길이다. 끝에 닿아 있으면 아무 일도 하지 않는다. */
  nearBy(step: -1 | 1): void {
    const view = this.view;
    if (!view || this.lost || this.disposed) return;
    // 테라스 전체가 보인 뒤에도 거리의 마지막 단계까지 야경을 볼 수 있다.
    const landscape = this.terraceOutside() && !this.deco.getState().edit.on && !this.lab?.overboard;
    const { base, near } = this.zoomLimits(), next = officeNearStep(near, step, this.nearRange(base), !landscape && this.viewFits(view));
    if (next === near) return;
    this.setViewNear(next);
    if (!this.photo) this.options.onViewMouse?.({ ...this.angleGoal }, this.turn, this.viewNear, false);
  }

  /** 한 장만큼 새 거리로 옮겨 간다. 이번 장에 담는 범위가 달라졌으면 true. */
  private stepNear(dt: number): boolean {
    if (this.nearSpan === 1) return false;
    const zoom = this.terraceZoom;
    if (zoom && !this.reduce && this.terraceOutside() && !this.lab?.overboard) {
      zoom.elapsed += dt;
      this.nearSpan = terraceZoomSpan(zoom.from, zoom.elapsed);
    } else {
      this.nearSpan = easeOfficeNear(this.nearSpan, dt, this.reduce);
    }
    if (this.nearSpan === 1 || !this.terraceOutside()) this.terraceZoom = null;
    return true;
  }

  /**
   * 오른쪽 단추를 누르고 있는 동안의 것(단추를 뗄 때까지 둔다): 누른 자리(x · y)와 그때의 각도 · 기울기(yaw · tilt), 문턱을 넘어 정말
   * 끈 것인지(moved), 단추는 아직 눌려 있지만 끌기는 이미 끝냈는지(done — 끄는 사이 키로 방향을 골랐거나 무엇이 열렸다 · 글자를 치는 칸이
   * 포커스를 놓지 않아 받지 않기로 했다), 끄는 동안 값을 알린 적이 있는지(told), 시작할 때 고른 방향과 시점(turn0 · angle0 — 달라진
   * 것이 없으면 끝낼 때 알리지 않는다), 어중간한 각도를 그리는지(free — 움직임 '최소'면 거짓: 90도씩 바로 넘어간다).
   */
  private viewDrag: {
    id: number; x: number; y: number; yaw: number; tilt: number; moved: boolean; done: boolean; told: boolean;
    turn0: OfficeTurn; angle0: OfficeViewAngle; free: boolean;
  } | null = null;
  /** 휠을 모은 값(한 칸이 될 때까지). */
  private viewWheel = 0;
  /** 끈 뒤에 오른쪽 단추를 뗀 때(performance.now). 바로 뒤에 오는 오른쪽 메뉴를 띄우지 않는 데 쓴다. */
  private viewMenuAt = -Infinity;

  /** 지금 마우스로 시점을 끌고 있는가(문턱을 넘겼고 아직 끝내지 않았다). */
  private viewDragging(): boolean {
    const drag = this.viewDrag;
    return !!drag && drag.moved && !drag.done;
  }

  /** 마우스 시점의 듣는 자리를 붙이고(on) 뗀다. 끌기는 캔버스가 붙잡으므로 캔버스 밖 · 창 밖에서 떼도 끝난다. */
  private listenViewMouse(on: boolean): void {
    const canvas = this.canvas;
    if (on) {
      canvas.addEventListener('pointerdown', this.onViewDown);
      canvas.addEventListener('pointermove', this.onViewMove);
      canvas.addEventListener('pointerup', this.onViewUp);
      canvas.addEventListener('pointercancel', this.onViewUp);
      // 끄는 사이 창이 마우스를 놓치면 붙잡기를 잃었다는 것만 온다: 그때도 끌기를 끝낸다(가까운 방향에 선다).
      canvas.addEventListener('lostpointercapture', this.onViewUp);
      canvas.addEventListener('mousedown', this.onViewPress);
      // 끌다가 캔버스 밖(패널 위)에서 떼면 오른쪽 메뉴는 그 밑의 것에서 뜬다: 창에서 먼저 듣는다.
      window.addEventListener('contextmenu', this.onViewMenu, true);
      return;
    }
    this.viewDrag = null;
    canvas.removeEventListener('pointerdown', this.onViewDown);
    canvas.removeEventListener('pointermove', this.onViewMove);
    canvas.removeEventListener('pointerup', this.onViewUp);
    canvas.removeEventListener('pointercancel', this.onViewUp);
    canvas.removeEventListener('lostpointercapture', this.onViewUp);
    canvas.removeEventListener('mousedown', this.onViewPress);
    window.removeEventListener('contextmenu', this.onViewMenu, true);
  }

  /** 오른쪽 단추를 눌렀다: 끌기를 준비한다. 문턱을 넘겨 끌기 전에는 아무것도 바꾸지 않는다(그냥 눌렀다 떼면 예전과 같다). */
  private readonly onViewDown = (event: PointerEvent): void => {
    if (this.railView) return;
    // 무엇이 열려 있으면 받지 않는다. 글자를 치는 칸은 여기서 보지 않는다: 포커스는 이 누름이 끝나야 무대로 온다(문턱을 넘을 때 본다).
    if (event.button !== 2 || this.viewDrag || this.lost || !this.view || this.open !== null) return;
    // 움직임 '최소'가 아니면 지금 그리던 각도에서 이어 잡는다(Q · E 로 돌던 중이어도 그 자리에서).
    const free = !this.reduce;
    this.viewDrag = {
      id: event.pointerId, x: event.clientX, y: event.clientY, yaw: free ? this.yaw : this.turn, tilt: this.angleGoal.tilt,
      moved: false, done: false, told: false, turn0: this.turn, angle0: this.angleGoal, free,
    };
    try { this.canvas.setPointerCapture(event.pointerId); } catch { /* 붙잡기가 막힌 환경 */ }
  };

  private readonly onViewMove = (event: PointerEvent): void => {
    const drag = this.viewDrag;
    if (!drag || event.pointerId !== drag.id) return;
    // 오른쪽 단추가 이미 떨어져 있으면(다른 단추와 함께 눌렀다가 먼저 뗐다) 뗀 것이다.
    if (!(event.buttons & 2)) { this.dropViewDrag(); return; }
    // 이미 끝낸 끌기는 단추를 뗄 때까지 아무 일도 하지 않는다. 그사이 무엇이 열렸으면 끌기를 끝낸다.
    if (drag.done) return;
    if (this.open !== null) { this.endViewDrag(); return; }
    let at = officeViewDrag(drag, event.clientX - drag.x, event.clientY - drag.y, drag.moved);
    if (!at.moved) return;
    if (!drag.moved) {
      // 누른 뒤에도 글자를 치는 칸이 포커스를 쥐고 있으면 이 누름은 끌기가 아니다(단추를 뗄 때까지).
      if (!officeViewMouseFree(this.open !== null, document.activeElement as HTMLElement | null)) { drag.done = true; return; }
      // 문턱을 넘은 이때부터 끈 것이다. 누른 뒤로 Q · E 의 돌기나 시점이 더 옮겨 갔으면 지금의 값에서 잡는다(뒤로 튀지 않게).
      drag.moved = true;
      drag.yaw = this.firstPerson?.yaw ?? (drag.free ? this.yaw : this.turn);
      drag.tilt = this.firstPerson?.pitch ?? this.angleGoal.tilt;
      at = officeViewDrag(drag, event.clientX - drag.x, event.clientY - drag.y, true);
      this.canvas.style.cursor = 'grabbing';
    }
    if (this.firstPerson) {
      // 손을 뗀 뒤에도 본 방향을 유지한다. 일반 시점과 그 저장값에는 손대지 않는다.
      this.firstPerson.yaw = drag.yaw - (event.clientX - drag.x) / 270;
      this.firstPerson.pitch = Math.max(-45, Math.min(68, drag.tilt + (event.clientY - drag.y) / 5));
      this.wake();
      return;
    }
    const turn = officeViewDragTurn(this.turn, at.yaw), tilted = at.tilt !== this.angleGoal.tilt, changed = tilted || turn !== this.turn;
    // 방향: 평소에는 손을 따라 어중간한 각도까지 그대로 그리고, 움직임 '최소'에서는 고른 방향으로 바로 넘어간다(그 사이를 그리지 않는다).
    this.turn = turn;
    this.yaw = this.yawGoal = drag.free ? at.yaw : turn;
    // 보는 점도 같은 장에 바로 붙인다 — 따로 늦게 따라오면 방이 출렁인다. 걷는 나를 따라가던 중이면 그대로 따라간다(막대 · 휠과 같다 —
    // 마우스가 움직인 장에만 붙이면 나머지 장과 번갈아 어긋나 화면이 떤다).
    if (this.focusSettled) this.snapCamera = true;
    // 기울기: 막대를 끄는 것과 같다(다음 장에 바로 그 기울기).
    if (tilted) { this.angleGoal = officeViewAngle(at.tilt, this.angleGoal.fov); this.snapAngle = true; }
    this.wake();
    // 패널의 표시가 따라오게 알린다(저장은 손을 뗀 뒤에). 사진 모드에서는 알리지 않는다(나가면 열기 전의 시점으로 돌아간다).
    if (changed && !this.photo) { drag.told = true; this.options.onViewMouse?.({ ...this.angleGoal }, this.turn, this.viewNear, true); }
  };

  private readonly onViewUp = (event: PointerEvent): void => {
    if (this.viewDrag && event.pointerId === this.viewDrag.id) this.dropViewDrag();
  };

  /** 오른쪽 단추를 뗐다(또는 끄는 사이 붙잡기를 잃었다): 끌기를 끝내고 치운다. 끈 것이었으면 바로 뒤의 오른쪽 메뉴를 띄우지 않는다. */
  private dropViewDrag(): void {
    const drag = this.viewDrag;
    if (!drag) return;
    this.endViewDrag();
    this.viewDrag = null;
    try { if (this.canvas.hasPointerCapture(drag.id)) this.canvas.releasePointerCapture(drag.id); } catch { /* 이미 놓였다 */ }
    if (drag.moved) this.viewMenuAt = performance.now();
  }

  /**
   * 끌기를 끝낸다(손을 뗐다 · 끊겼다 · 끄는 사이 다른 길로 방향을 골랐다 · 무엇이 열렸다): 네 방향 가운데 가장 가까운 쪽에 가서 서고
   * (움직임 '최소'면 이미 서 있다), 바뀐 것이 있으면 고른 시점과 방향을 알린다(저장은 이때 한 번 — OfficeView 가 한다).
   * 끌지 않은 누름이면 아무 일도 하지 않는다(그 뒤에 끌면 그때부터 끈다).
   */
  private endViewDrag(): void {
    const drag = this.viewDrag;
    if (!drag || !drag.moved || drag.done) return;
    drag.done = true;
    this.canvas.style.cursor = this.deco.getState().edit.on ? this.editCursor : '';
    if (this.firstPerson) return;
    if (drag.free) {
      const end = officeViewDragEnd(this.yawGoal);
      this.turn = end.turn;
      this.snapTurn = false;
      // 가까운 방향으로 부드럽게 간다(stepTurn 이 Q · E 와 같은 빠르기로 옮기고, 다 가면 0~3 으로 접는다). 이미 그 각도면 접기만 한다.
      if (this.yaw === end.yaw) this.yaw = this.yawGoal = end.turn;
      else { this.yawGoal = end.yaw; this.swingFrom = this.yaw; this.swingT = 0; }
    }
    this.wake();
    if (!this.photo && (drag.told || this.turn !== drag.turn0 || !officeViewSame(this.angleGoal, drag.angle0))) this.options.onViewMouse?.({ ...this.angleGoal }, this.turn, this.viewNear, false);
  }

  /** 걸어 다니는 동안의 휠: 위로 굴리면 가까이, 아래로 굴리면 멀리(끝에 닿으면 멈춘다). */
  private onViewWheel(event: WheelEvent): void {
    // Ctrl+휠(화면 확대)은 건드리지 않는다. 받을 때가 아니면(무엇이 열려 있다 · 글자를 치는 칸에 포커스) 아무 일도 하지 않는다.
    if (event.ctrlKey || event.metaKey || !officeViewMouseFree(this.open !== null, document.activeElement as HTMLElement | null)) return;
    // 본문이 스크롤되지 않게. 오른쪽 단추로 끄는 동안의 휠은 삼키기만 한다(끌다가 거리까지 바뀌지 않게).
    event.preventDefault();
    if (this.viewDragging()) return;
    const step = officeViewWheelStep(this.viewWheel, event.deltaY, event.deltaMode);
    this.viewWheel = step.rest;
    if (step.near === 0) return;
    if (this.firstPerson) {
      if (step.near < 0) this.setFirstPerson(false);
      return;
    }
    if (step.near > 0 && this.canWalkFirstPerson()) {
      const { base, near } = this.zoomLimits();
      if (near === this.nearRange(base).max) { this.setFirstPerson(true); return; }
    }
    this.nearBy(step.near);
  }

  /**
   * 가운데 단추: 시점을 처음으로 돌려 달라고 알린다(시점 패널의 '처음으로'와 같은 길 — OfficeView 가 한다). 누르면 켜지는 자동 스크롤
   * (끌어서 넘기는 화살표)은 기본 동작을 막아 끈다. 그러면 포커스도 오지 않으므로 무대로 직접 가져온다(다른 단추로 무대를 누른 것과 같게) —
   * 받아도 되는지는 그 뒤에 본다(글자를 치던 칸은 이 누름으로 떠났다).
   */
  private readonly onViewPress = (event: MouseEvent): void => {
    if (event.button !== 1) return;
    event.preventDefault();
    this.host.focus({ preventScroll: true });
    const free = officeViewMouseFree(this.open !== null, document.activeElement as HTMLElement | null);
    // 다른 단추를 누른 채 함께 눌린 것은 세지 않는다(가구를 끌거나 시점을 끄는 도중에 화면이 되돌아가지 않게).
    if (!free || this.viewDrag || this.lost || (event.buttons & ~4)) return;
    if (this.firstPerson) { this.setFirstPerson(false); return; }
    // 사진 모드에서도 하지 않는다: 처음 시점이 개인 설정에 적히면 나간 뒤의 화면과 어긋난다(사진 모드의 '처음 시점' 단추가 그 안에서 되돌린다).
    if (this.photo) return;
    // 꾸미는 동안 휠로 물러나 있었으면 그것도 처음으로(저장하는 값이 아니라 여기서 바로 되돌린다).
    if (this.zoomStep !== 0) { this.zoomStep = 0; this.applyView(); }
    this.options.onViewReset?.();
  };

  /** 오른쪽 단추로 끌고 난 바로 뒤의 오른쪽 메뉴는 띄우지 않는다. 끌지 않은 누름의 것은 그대로 둔다. */
  private readonly onViewMenu = (event: Event): void => {
    if (performance.now() - this.viewMenuAt > OFFICE_VIEW_MENU_MS) return;
    this.viewMenuAt = -Infinity;
    event.preventDefault();
  };

  // ─── 사람끼리 하는 일: 인사 · 하이파이브 · 손잡기 · 들기 · 던지기(계산은 domain/officePlay.ts, 키와 글의 규칙은 domain/officeInteract.ts) ───

  /** 장난을 받는지(setPlays). */
  private plays = true;
  /** 열려 있는 메뉴와, 마지막으로 놓은 자리. */
  private acting: OfficeActMenuState | null = null;
  private actAt = '';
  /** 마지막으로 하자고 한 것(답이 없을 때의 글). */
  private asked: OfficeDeedAsk = 'lift';
  /** 앞 장에도 들려 있었는지 · 놀이에서 풀려나 다음 장에 내 자리를 꼭 알려야 하는지 · 이번 장의 내 모습(놀이 중이 아니면 null). */
  private wasHeld = false;
  private mustTell = false;
  private myPose: OfficePose | null = null;
  // 테라스 장외·운동·점프 때에는 걷기 좌표에서 벗어난 아바타를 말풍선도 따라간다.
  private labelPose: Pick<OfficePose,'x'|'z'|'lift'|'roll'> | null = null;

  /** 물이 도는 변기들(domain/officeFlush.ts)을 흔들어 그린다. 끝난 것은 제자리에 되돌린다. */
  private readonly shakenBowls = new Set<string>();
  private shakeBowls(): void {
    const bowls = this.lab?.bowls();
    if (!bowls || (!bowls.size && !this.shakenBowls.size)) return;
    for (const [id, sway] of bowls) { this.shakenBowls.add(id); this.scene?.swayProp(id, sway); }
    for (const id of this.shakenBowls) if (!bowls.has(id)) { this.shakenBowls.delete(id); this.scene?.swayProp(id, 0); this.mustDraw = true; }
  }

  private startPlay(): void {
    if (this.lab) this.lab.surfaced = (u, from) => { const pipe = this.pipeOut(from); if (pipe) { this.surface(u, pipe); this.people?.quip(u, '푸하!'); } };
    this.play = new OfficePlay({
      sinks: () => officeSinks(this.deco.getState().deco.layout.props),
      flush: (u, at, sink) => {
        const prop = this.deco.getState().deco.layout.props.find((one) => one.id === sink), rect = prop && officePropRect(prop);
        // 남은 변기 앞에 세워 둔다(그 사람이 돌아와 알리는 자리로 옮겨 간다). 나는 돌아올 때 옮긴다(backFromFlight).
        if (u !== this.myId) this.people?.place(u, { x: at.x, z: at.z, dir: 'D' });
        if (rect) this.lab?.flush(u, at, { x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2 }, sink);
        const bowl = this.bowls().find((one) => one.id === sink);
        if (bowl) this.gulpGas(bowl);
      },
      onActivity: key => recordActivity(this.myId, key),
      throwPower:()=>this.lab?.strength??0,
      flyOut:(_by,to,x,z,ix,iz,power)=>{
        const space = officeSpaceAt(this.grid, this.spaces, x, z);
        if (!officeSpaceOutdoor(space)) return false;
        const bounds = officeSpaceBounds(this.grid, this.spaces, space);
        return !!bounds && !!this.lab?.launch(to,x,z,ix,iz,power,bounds.z1);
      },
      world: {
        me: () => this.myId, grid: () => this.grid,
        people: () => this.playPeople(),
        // 창이 가려져 있으면(그리지 않는다) 놀이에 들어가지 않는다. 책상 위 물건을 들고 있는 동안에도 그렇다(손이 없다).
        // 장외로 날아가 있는 동안(돌아올 때까지)에도 받지 않는다: 내 화면에서 나는 거리에 있다. 기구 위는 그대로 받는다(들리면 내려온다 — holdStill).
        free: () => this.seatId === null && this.open === null && this.loop !== null && !this.lost && !this.deco.getState().edit.on && !this.cat?.carrying && !this.holdingThing() && !this.lab?.flying,
      },
      send: (deed) => this.options.onDeed?.(deed),
      say: (u, text) => { if (u === this.myId) this.say(text); else if (this.loop) { this.people?.quip(u, text); this.stir(); } },
      note: ({ kind, u }) => this.options.onNotice?.(officePlayNoteText(kind, this.nameOf(u) ?? '', this.asked)),
      place: (u, spot) => {
        if (u !== this.myId) { this.people?.place(u, spot); this.wake(); return; }
        const walker = this.walker;
        walker.x = spot.x; walker.z = spot.z; walker.dir = spot.dir;
        walker.path = []; walker.goal = null; walker.moving = false; walker.walkT = 0;
        this.mustTell = true;
        this.wake();
      },
      tell: () => { this.mustTell = true; this.wake(); },
      did: (u, act) => this.did(u, act),
    });
  }

  /**
   * 그 사람이 방금 이 일을 했다: 그린 동작이 있으면 다음 장에 첫 칸부터 돈다. 일은 이미 일어난 뒤에 부른다 — 그림을 기다리는 일은 없다.
   * 동료의 걸음은 우리 화면에서 조금 늦게 멈추므로, 서서 하는 일(인사 · 하이파이브 · 던지기)은 멈출 때까지 잠깐 기다려 준다(officePeople.ts 의 did).
   */
  private did(u: string, once: Exclude<OfficeOnce, number>): void {
    if (u === this.myId) this.motion?.did(once);
    else this.people?.did(u, once, once !== 'fart' && once !== 'lighter');
  }

  /** 걷기 · 앉기 말고 그 사람이 지금 하고 있는 일 — 그린 동작을 고르는 데만 쓴다(차례는 domain/officeActsTurn.ts). 모습을 정하는 poseOf 와 같은 것을 본다. */
  private doingOf(id: string): Pick<OfficeDoing, 'scene' | 'jump' | 'smoking'> {
    const mine = id === this.myId, smoking = mine ? this.smoking : this.smokers.burning(id, performance.now());
    if (mine ? this.iceActive : this.icePoses.has(id)) return { scene: 'keep', jump: false, smoking };
    const role = this.play?.roleOf(id) ?? null, lab = this.lab?.sceneOf(id, !!this.play?.poseOf(id));
    return { scene: lab?.scene ?? (role === 'fallen' ? 'keep' : role), jump: lab?.jump ?? false, smoking };
  }

  private playPeople(): OfficePlayPerson[] {
    const { x, z, dir, moving, walkT } = this.walker;
    return [{ u: this.myId, x, z, dir, moving, walkT, seated: this.seatId !== null, plays: this.plays && !this.iceActive }, ...(this.people?.present() ?? [])];
  }

  /** '장난 받지 않기'를 켜고 끈다(on 이 참이면 받는다). 받지 않기로 하면 하고 있던 것(들려 있기 · 들기 · 손잡기)도 바로 풀린다. */
  setPlays(on: boolean): void {
    if (this.disposed || this.plays === on) return;
    this.plays = on;
    this.syncCat();
    if (!on) { this.quitPlay(); this.wake(); }
  }

  /**
   * 남이 하는 일 하나(a · y · l · t). u 는 보낸 사람의 계정 id. 그 밖의 것(방구 · 창문)은 여기로 오지 않는다. 창이 가려져 있으면(그리지 않는다)
   * 던지기의 시간이 흐르지 않으므로 '놓았다'로만 듣는다 — 돌아왔을 때 지난 던지기가 처음부터 다시 돌지 않게. 멈춘 자리는 저마다의 움직임 소식이 알린다.
   */
  playDeed(u: string, deed: OfficeLiveDeed): void {
    if (this.disposed || !this.play || u === this.myId) return;
    this.play.hear(u, deed.k === 't' && !this.loop ? { v: 1, k: 'l', to: deed.to } : deed);
    this.stir();
  }

  /** 통로의 소식을 놀이에도 전한다: 새 사람이 왔다 · 누가 정말 움직였다(같은 소식이 한 번 더 온 것은 아니다) · 통로가 끊겼다. */
  private playFollows(event: OfficeLiveEvent, changed: boolean, before: readonly string[]): void {
    const play = this.play;
    if (!play) return;
    if (event.t === 'here') { if (this.people?.present().some(({ u, dummy }) => !dummy && !before.includes(u))) play.greet(); }
    else if (event.t === 'move') { const at = changed ? this.people?.linked(event.s) : null; if (at) play.moved(at.u, at.spot, event.move.k === 'g' || event.move.k === 'p'); }
    else if (event.t === 'status' && !event.on) { this.closeActs(); play.clear(); }
  }

  /** 남이 나를 들었거나(carried) 손을 이끌거나(led), 내가 날아가거나 누워 있다(tumble). 그동안 나는 놀이의 자리에 있다. */
  private heldState(): 'carried' | 'led' | 'tumble' | null {
    const state = this.play?.mine().state;
    return state === 'carried' || state === 'led' || state === 'tumble' ? state : null;
  }

  /**
   * 한 장의 맨 앞에서: 들려 있는지. 막 들렸으면 걷던 것을 멈추고 누르고 있던 이동키와 Shift 를 비운다(걷다가 들린 키로 내려온 뒤에 저절로 걷지 않게) —
   * 걷는다고 알려 둔 채였으면 여기서 섰다고 한 번 알린다(들려 있는 동안에는 자리를 알리지 않는다). 맞아서 넘어지는 때에는 알리지 않는다: 남의
   * 화면에서는 벌써 구르는 중이라 일어난 뒤의 자리로 듣는다 — 일어난 자리를 그때 알린다(mustTell).
   */
  private holdStill(): ReturnType<OfficeStage['heldState']> {
    const held = this.heldState(), walker = this.walker;
    // 들리거나 구르면 담배가 꺼지고 들고 있던 물건을 놓친다(손에 이끌려 가는 동안에는 그대로다).
    if (held === 'carried' || held === 'tumble') { this.putOut(); this.dropThing(); }
    if (held && !this.wasHeld) {
      this.lab?.stop();
      // 끌던 의자도 제자리에 놓는다(quitPlay 와 같다) — 그래야 들린 뒤의 첫 F · Esc 가 내려오기 · 손 놓기다(의자 밀기 · 놓기가 아니다).
      this.chairs.cancel();
      walker.path = []; walker.goal = null; walker.moving = false; walker.walkT = 0;
      this.dropKeys();
      this.closeActs();
      const stood = this.options.onMove && held !== 'tumble' ? this.reporter.update({ walker, input: { x: 0, z: 0 }, seat: this.seatId }, performance.now()) : null;
      if (stood) this.options.onMove?.(stood);
    }
    this.wasHeld = !!held;
    return held;
  }

  /** 놀이를 한 장 진행시키고, 들려 있으면 나를 그 자리에 둔다. 내 모습(myPose)도 여기서 정한다. */
  private stepPlay(dt: number): { busy: boolean; changed: boolean } {
    const play = this.play;
    if (!play) return NO_PLAY;
    const step = play.step(dt, this.reduce), pose = play.poseOf(this.myId), walker = this.walker;
    this.myPose = pose;
    const held = this.heldState();
    if (pose && held) {
      if (Math.hypot(pose.x - walker.x, pose.z - walker.z) > OFFICE_HELD_LEAP) this.snapCamera = true;
      walker.x = pose.x; walker.z = pose.z; walker.dir = pose.dir; walker.moving = false; walker.walkT = 0;
    }
    // 들린 채 이동키를 누르고 있으면 내 화면에서만 버둥거린다(다리를 젓고 몸이 살짝 흔들린다). 남에게는 알리지 않는다 — 알릴 것이 늘지 않게.
    // 움직임 '최소'에서는 하지 않는다. 키를 떼면 바로 멈춘다(몸이 놓인 각은 놀이의 계산 그대로다).
    const pressed = officeKeyDirection(this.keys), kicking = held === 'carried' && !this.reduce && (pressed.x !== 0 || pressed.z !== 0);
    if (!kicking || !pose) { if (this.kickT > 0) { this.kickT = 0; return { busy: step.busy, changed: true }; } return step; }
    this.kickT += dt;
    this.myPose = { ...pose, moving: true, walkT: this.kickT * 1.5, roll: pose.roll + Math.sin(this.kickT * 15) * OFFICE_KICK_SWAY };
    return { busy: true, changed: true };
  }

  /** 들린 채 버둥거린 시간(초). 0 이면 버둥거리지 않는다. */
  private kickT = 0;

  /** 하던 것(들기 · 손잡기 · 들려 있기 · 답 기다리기 · 든 물건)을 놓는다: 앉기 · 패널 열기 · 꾸미기 시작 앞에서. 굴러가는 중이면 그대로 둔다. */
  private quitPlay(): void {
    this.chairs.cancel();
    this.dropThing();
    this.cat?.quit();
    this.closeActs();
    const state = this.play?.mine().state ?? 'none';
    if (state !== 'none' && state !== 'tumble') this.play?.letGo();
  }

  /** 그 사람에게 지금 할 수 있는 것. 알릴 길이 없으면 없다. */
  private actsFor(u: string): readonly OfficeDeedAsk[] {
    return this.options.onDeed ? this.play?.acts(u) ?? [] : [];
  }

  /** 그 사람이 손 닿는 데 있는지: 화면에 보이고, 가깝고, 벽 너머가 아니다(앉은 사람은 의자가 길을 막고 있어 같은 방이면 된다). */
  private within(u: string, reach: number): boolean {
    const at = this.people?.shownAt(u);
    const { x, z } = this.walker;
    return !!at && Math.hypot(at.x - x, at.z - z) <= reach && (officeSameRoom(this.grid, this.walker, at) || !officeSegmentHits(this.grid, x, z, at.x, at.z));
  }

  /**
   * F 가 닿는 사람. 장외로 날아간 사람은 아니다(flown): 놀이의 계산에는 던져진 테라스의 자리가 남아 있지만 그 사람은 거리에 누워 있다 —
   * 돌아올 때까지(그 사람의 'back' · 다음 움직임 · 늦어도 1분) F 도 누르기도 닿지 않는다.
   */
  private personInReach(): string | null {
    const u = this.options.onDeed ? this.play?.target(this.flown) ?? null : null;
    return u !== null && this.people?.shownAt(u) && this.actsFor(u).length > 0 ? u : null;
  }

  /** 장외로 날아가 아직 돌아오지 않은 남(render/BaePlay.ts 의 inFlight). */
  private readonly flown = (u: string): boolean => !!this.lab?.inFlight(u);

  /** 사람에게 F 를 눌렀다(또는 곁의 사람을 눌렀다): 할 일이 하나면 바로 하고, 여럿이면 메뉴를 연다. */
  private meet(u: string, choose = false): void {
    const acts = this.actsFor(u);
    // 할 일이 인사 하나면 메뉴 없이 바로 한다 — 메뉴를 기대하고 이어 누른 숫자키가 보드를 열지 않게 잠깐 쉰다.
    if (acts.length === 1 && !choose) { this.askFor(acts[0], u); this.restNumbers(); }
    else if (acts.length) this.showActs({ u, name: this.nameOf(u) ?? '동료', title: (isOfficeDummy(u) ? officeDummyPerson(u) : this.members.find((one) => one.id === u))?.title ?? null, acts, at: 0 });
  }

  private askFor(a: OfficeDeedAsk, u: string): void {
    this.closeActs();
    this.asked = a;
    // 상대를 보고 서는 것도 놀이의 계산이 한다(place). 돌아선 것은 다음 장의 움직임 소식이 된다.
    if (!this.play?.ask(a, u)) this.options.onNotice?.(officePlayNoteText('no', this.nameOf(u) ?? '', a));
    this.wake();
  }

  /** 들고 있는 사람을 세계의 그쪽으로 던진다. 너무 가까운 데를 가리켰으면 보고 있는 쪽이다. */
  private throwTo(dx: number, dz: number): void {
    const to = Math.hypot(dx, dz) < 0.2 ? OFFICE_FACING_STEP[this.walker.dir] : { x: dx, z: dz };
    if (this.play?.throwTo(to.x, to.z)) this.wake();
  }

  private showActs(menu: OfficeActMenuState | null): void {
    if (!menu && !this.acting) return;
    this.acting = menu;
    this.actAt = '';
    this.options.onActMenu?.(menu);
    if (!this.disposed) this.wake();
  }

  /** 메뉴를 닫는다(Esc · F 다시 · 이동 · 다른 데 누르기). 열려 있지 않으면 아무 일도 없다. */
  closeActs(): void { this.showActs(null); }

  /** 숫자키가 보드를 열지 않는 때(OFFICE_NUMBER_REST 초 뒤까지 — officeNumberKey 의 resting). */
  private numbersRestUntil = -Infinity;
  private restNumbers(): void { this.numbersRestUntil = performance.now() + OFFICE_NUMBER_REST * 1000; }

  /** 메뉴에서 골랐다(누르기 · 숫자키 · Enter). 차례가 없는 것이면 아무 일도 없다. */
  act(index: number): void {
    const menu = this.acting, a = menu?.acts[index];
    if (menu && a) this.askFor(a, menu.u);
  }

  /** 메뉴에서 가리키는 것을 옮긴다(위아래 화살표 · 마우스). 끝에서는 반대쪽 끝으로 돈다. */
  aimAct(index: number): void {
    const menu = this.acting;
    if (!menu) return;
    const at = (index + menu.acts.length) % menu.acts.length;
    if (at === menu.at) return;
    this.acting = { ...menu, at };
    this.options.onActMenu?.(this.acting);
  }

  /** 열린 메뉴를 상대의 머리 곁에 둔다(카메라를 맞춘 뒤에 부른다). 상대가 멀어졌거나 사라졌거나 할 일이 없어졌으면 닫는다. */
  private stepActs(): void {
    const menu = this.acting, at = menu && this.people?.shownAt(menu.u);
    if (!menu) return;
    const acts = this.actsFor(menu.u);
    // 저절로 닫힐 때는 잠깐 숫자키가 쉰다(officeNumberKey 의 resting) — 메뉴의 번호를 누르려던 키가 보드를 열지 않게.
    if (!at || !acts.length || !this.within(menu.u, OFFICE_ACT_LEAVE)) { this.closeActs(); this.restNumbers(); return; }
    if (acts.length !== menu.acts.length || acts.some((act, i) => act !== menu.acts[i])) this.showActs({ ...menu, acts, at: Math.min(menu.at, acts.length - 1) });
    const head = this.project(at.x, at.y, at.z, at.up - 0.15, 0.45), rect = this.host.getBoundingClientRect();
    if (!head) return;
    const x = Math.round(head.x - rect.left), y = Math.round(head.y - rect.top), key = `${x} ${y}`;
    if (key === this.actAt) return;
    this.actAt = key;
    this.options.onActAt?.({ x, y });
  }

  /**
   * 사람끼리 하는 일의 키. 여기서 다 쓴 키면 true(무대의 다른 일로 넘기지 않는다).
   * 숫자키는 officeNumberKey 하나가 가른다(메뉴의 차례 · 놀이 중이면 삼키기 · 그 밖에는 아래 무대의 바로 열기).
   */
  private onPlayKey(event: KeyboardEvent): boolean {
    const menu = this.acting;
    const number = officeNumberKey(event, { menu: !!menu, playing: (this.play?.mine().state ?? 'none') !== 'none', resting: performance.now() < this.numbersRestUntil });
    if (number?.to === 'act') { if (!event.repeat) this.act(number.index); return true; }
    if (number?.to === 'rest') return true;
    if (menu) {
      const key = officeActKey(event);
      if (key === null) { if (isOfficeMoveCode(event.code)) this.closeActs(); } else {
        if (event.repeat && key !== 'up' && key !== 'down') return true;
        if (key === 'up' || key === 'down') this.aimAct(menu.at + (key === 'up' ? -1 : 1));
        else if (key === 'close') this.closeActs();
        else this.act(key === 'enter' ? menu.at : key);
        return true;
      }
    }
    const held = this.heldState();
    if (event.code === 'Escape') return !event.repeat && held !== 'tumble' && (this.dropThing() || !!this.cat?.escape() || !!this.play?.letGo());
    // 들렸거나 손을 잡힌 동안의 이동키는 빠져나오는 키가 아니다(v1.163.0 — 상대가 움직이면 풀리던 것): 무대가 받아 두되 걷지 않고(onFrame 의 held),
    // 들린 사람은 제 화면에서 버둥거린다. 내려오고 놓는 것은 Esc · F 다. 놓이면 누르고 있던 그 키로 걷는다. 굴러가는 동안의 키와, 들리기 전부터
    // 누르고 있던 키의 되풀이는 예전처럼 버린다(들리는 순간 holdStill 이 비운 키를 되살리지 않는다).
    if (held && isOfficeMoveCode(event.code) && (held === 'tumble' || event.repeat)) return true;
    // 들린 채로도 방구(G) · 말하기(Enter) · 돌려 보기(Q · E)는 된다. F 는 fAction 이 정한다.
    return false;
  }

  /** 무대를 눌렀다: 던지기 · 사람 누르기면 true. 들렸거나 손을 잡혀 있으면 누르기는 아무 일도 하지 않는다(빠져나오지 않는다 — Esc · F 로). */
  private onPlayPress(event: PointerEvent, point: OfficeAim): boolean {
    const play = this.play, shown = this.acting?.u, state = play?.mine().state ?? 'none';
    this.closeActs();
    if (!play || this.open) return false;
    if (state === 'tumble' || state === 'carried' || state === 'led') return true;
    if (this.holdingThing()) { this.pressWithThing(point); return true; }
    if (state === 'carry') { this.throwTo(point.x - this.walker.x, point.z - this.walker.z); return true; }
    const u = state === 'none' ? this.personAimed(event, event.altKey ? shown : undefined) : null;
    // 고양이(안고 있으면 어디를 눌러도 내려놓기다). 사람과 겹쳐 있으면 카메라에 가까운 쪽이다. 캔버스 밖에서 떼어도 듣게 마우스를 붙잡는다.
    if (state === 'none' && this.cat?.press(event, point, this.eyeToPerson(u))) {
      try { this.canvas.setPointerCapture(event.pointerId); } catch { /* 붙잡기가 막힌 환경 */ }
      return true;
    }
    if (u === null) return false;
    // 메뉴를 열어 둔 그 사람을 다시 누른 것은 닫기다.
    if (u === shown && !event.altKey) return true;
    if (this.seatId) this.standUp();
    if (this.within(u, OFFICE_ACT_REACH)) this.meet(u, event.altKey); else this.walkBeside(u);
    return true;
  }

  /** 마우스가 가리키는 사람(사무실을 보고 있는 남 — 앱만 켜 둔 사람 · 장외로 날아간 사람은 아니다). 여럿이 겹치면 가운데가 가까운 쪽. */
  private personAimed(event: { clientX: number; clientY: number }, after?: string): string | null {
    if (!this.options.onDeed || !this.play) return null;
    const hits: { id: string; distance: number }[] = [];
    for (const { u } of this.people?.present() ?? []) {
      if (this.flown(u)) continue;
      const at = this.people?.shownAt(u), top = at && this.project(at.x, at.y, at.z, at.up, -0.3), foot = at && this.project(at.x, at.y, at.z, 0, 0.3);
      if (!top || !foot || event.clientX < top.x || event.clientX > foot.x || event.clientY < top.y || event.clientY > foot.y) continue;
      const far = Math.hypot(event.clientX - (top.x + foot.x) / 2, event.clientY - (top.y + foot.y) / 2);
      hits.push({ id: u, distance: far });
    }
    return officePickPerson(hits, after);
  }

  /** 그 사람의 곁(손 닿는 칸 가운데 나에게 가까운 것부터)으로 걸어간다. */
  private walkBeside(u: string): void {
    const at = this.people?.shownAt(u);
    if (!at) return;
    this.walkNear(at, (spot) => { const far = Math.hypot(spot.x - at.x, spot.z - at.z); return far >= 0.5 && far <= 1.2 && officeSameRoom(this.grid, at, spot); });
  }

  /** at 둘레의 설 수 있는 칸 가운데 fits 인 곳으로 걸어간다(나에게 가까운 것부터). 갈 수 있는 칸이 없으면 false. */
  private walkNear(at: { x: number; z: number }, fits: (spot: { x: number; z: number }) => boolean): boolean {
    const spots: Array<{ x: number; z: number; far: number }> = [];
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      const cx = Math.floor(at.x) + dx, cz = Math.floor(at.z) + dz, x = cx + 0.5, z = cz + 0.5;
      if (officeCellWalkable(this.grid, cx, cz) && fits({ x, z })) spots.push({ x, z, far: Math.hypot(x - this.walker.x, z - this.walker.z) });
    }
    spots.sort((a, b) => a.far - b.far);
    return spots.some(({ x, z }) => this.walkTo(x, z));
  }

  // ─── 담배(박자는 domain/officeSmoke.ts, 연기는 domain/officeGas.ts 의 puff, 그림은 render/officeCigarette.ts) ───

  private readonly smokers = new OfficeSmokers();
  /** 내가 피우는 중인지(onSmoke 로 알린 값) · 마지막으로 불을 붙인 때 · 그려 둔 내 불씨. */
  private smoking = false;
  private lastLit = -Infinity;
  private myEmber: number | null = null;

  /** 담배를 문다(C 와 '담배' 단추). 피우는 중이면 끈다. 걷기 · 앉기 · 말하기는 그대로 된다. 달라진 것이 있으면 true. */
  smoke(): boolean {
    if (this.disposed || this.lost || this.open || !this.loop || this.deco.getState().edit.on) return false;
    if (this.putOut()) return true;
    const held = this.heldState(), now = performance.now();
    if (held === 'carried' || held === 'tumble' || now - this.lastLit < OFFICE_SMOKE.again) return false;
    this.lastLit = now;
    this.smokers.light(OFFICE_SMOKE_ME, OFFICE_DEED.smoke, now);
    this.smoking = true;
    recordActivity(this.myId, 'smoke');
    this.options.onSmoke?.(true);
    this.options.onDeed?.({ v: 1, k: 'k', t: OFFICE_DEED.smoke });
    this.wake();
    return true;
  }

  /** 피우던 것을 일찍 끈다(C 를 다시 · 들렸다 · 굴렀다 · 창이 가려졌다 · 사무실을 떠난다). 다 피워 저절로 꺼질 때는 알리지 않는다 — 남들도 시간을 안다. */
  private putOut(): boolean {
    if (!this.smokers.out(OFFICE_SMOKE_ME, performance.now())) return false;
    this.smoking = false;
    this.options.onSmoke?.(false);
    this.options.onDeed?.({ v: 1, k: 'k', t: 0 });
    this.wake();
    return true;
  }

  /**
   * 라이터를 켠다(L — v1.173.0). OFFICE_LIGHTER_SECONDS 초 동안 내 앞에 작은 불꽃이 켜지고, 그 둘레의 방구 가스가 짙으면 불이 붙는다(내 PC 가
   * 정해 알린다 — stepFire). 켜져 있는 동안 다시 누른 것은 넘긴다(소식을 한 번만). 걷기 · 앉기 · 담배는 그대로 된다. 켰으면 true.
   */
  lighter(): boolean {
    const fire = this.fire;
    if (!fire || this.disposed || this.lost || this.open || !this.loop || this.deco.getState().edit.on) return false;
    const held = this.heldState();
    if (held === 'carried' || held === 'tumble' || fire.lit(this.myId)) return false;
    fire.lighter(this.myId, true, true);
    this.say('찰칵');
    this.did(this.myId, 'lighter');
    this.options.onDeed?.({ v: 1, k: 'r' });
    this.wake();
    return true;
  }

  /** 남이 담배를 물었다(seconds 초 동안) · 껐다(0). 창이 가려져 있어도 적어 둔다: 돌아왔을 때 아직 피우고 있으면 그대로 보인다. */
  private hearSmoke(u: string, seconds: number): void {
    if (u === this.myId || !this.people?.knows(u)) return;
    if (seconds > 0) this.smokers.light(u, seconds, performance.now()); else this.smokers.out(u, performance.now());
    this.stir();
  }

  /** 한 장: 들린 남의 담배를 끄고, 내뿜을 때가 된 사람의 연기를 내고, 내 불씨를 그린다. 누가 물고 있으면 true. */
  private stepSmoke(): boolean {
    const now = performance.now(), { smokers } = this;
    const smokingPeers = smokers.others(now);
    for (const u of smokingPeers) { const pose = this.play?.poseOf(u); if (pose && (pose.lift > 0.5 || Math.abs(pose.roll) > 1)) smokers.out(u, now); }
    const held = smokers.step(now, (u, first) => this.puff(u, first));
    if (this.smoking && !smokers.burning(OFFICE_SMOKE_ME, now)) { this.smoking = false; this.options.onSmoke?.(false); }
    const ember = smokers.ember(OFFICE_SMOKE_ME, now, this.reduce);
    if (ember !== this.myEmber) { this.myEmber = ember; this.mustDraw = true; }
    if (this.lab) {
      if (this.me && this.smoking) this.lab.smoke(this.me, this.builtTurn);
      for (const u of smokingPeers) {
        const person = this.people?.smokingActor(u);
        if (person && smokers.burning(u, now)) this.lab.smoke(person, this.builtTurn);
      }
    }
    return held;
  }

  // ─── 방구 점화(v1.173.0 — 불의 계산은 domain/officeFire.ts, 라이터 · 불꽃 · 불빛은 render/OfficeFire.ts) ───

  /**
   * 한 장: 라이터 · 불 · 불똥을 진행시킨다. 내 라이터로 불이 붙었으면 알리고(k:'x'), 불길 위에 선 사람(앉지 않고 장난을 받는)을 튀어 오르게 한다
   * (render/BaePlay.ts 의 scorch — 공기 100% 쓰러짐과 같이 그동안 걷지 못한다). 그릴 것이 있으면 true.
   */
  private stepFire(): boolean {
    const fire = this.fire;
    if (!fire || !fire.active) return false;
    const people = this.playPeople().filter((one) => !one.seated && one.plays);
    const step = fire.step(performance.now() / 1000, (u) => this.fireSpot(u), people, (x, z) => this.scene?.spaceShows(x, z) ?? true, this.lightsDark, this.reduce);
    if (step.lit) this.options.onDeed?.({ v: 1, k: 'x', x: Math.round(step.lit.x * 100) / 100, z: Math.round(step.lit.z * 100) / 100 });
    for (const u of step.hit) {
      if (!this.lab?.scorch(u)) continue;
      const line = OFFICE_HOT_LINES[Math.floor(Math.random() * OFFICE_HOT_LINES.length)];
      if (u === this.myId) {
        // 가던 길과 누르고 있던 이동키를 비운다 — 일어난 뒤 저절로 걷지 않게(쓰러지는 동안 걷지 않는 것은 BaePlay 의 down 이 막는다).
        const walker = this.walker;
        walker.path = []; walker.goal = null; walker.moving = false;
        this.dropKeys();
        this.say(line);
      } else this.people?.quip(u, line);
    }
    if (step.done !== null && step.done >= 12) this.options.onNotice?.(`와, 방구가 ${Math.round(step.done)}칸이나 한꺼번에 탔어요!`);
    return true;
  }

  /** 라이터를 든 사람의 지금 자리(나는 걷는 자리, 남은 놀이 · 걸음의 자리). 보이지 않는 사람이면 null. */
  private fireSpot(u: string): OfficeFireSpot | null {
    if (u === this.myId) return this.walker;
    const at = this.play?.poseOf(u) ?? this.people?.present().find((one) => one.u === u);
    return at ? { x: at.x, z: at.z, dir: at.dir } : null;
  }

  /** 한 모금을 내뿜는다: 지금 서 있는 자리에서 보는 쪽으로. 첫 모금에만 머리 위에 '후우~'가 뜬다. */
  private puff(u: string, first: boolean): void {
    const mine = u === OFFICE_SMOKE_ME, at = mine ? this.walker : this.play?.poseOf(u) ?? this.people?.present().find((one) => one.u === u);
    const person = mine ? this.me : this.people?.smokingActor(u);
    if (person) this.lab?.puff(person);
    if (!at || !this.gas?.puff(at) || !first) return;
    if (mine) this.say('후우~'); else this.people?.quip(u, '후우~');
  }

  private refreshClearColor(): void {
    // 방 바깥은 앱 배경색 그대로(밝은 화면에서도). 읽지 못하면 앞의 색을 둔다.
    try {
      const value = getComputedStyle(this.host).backgroundColor;
      if (/^rgb\(/.test(value)) this.clearColor = officeColor(value);
    } catch { /* 앞의 색을 그대로 쓴다 */ }
  }

  private readDepthBits(): number {
    if (!this.lowTarget || this.lost) return 0;
    // three 0.186 은 WebGL2 만 쓴다.
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    this.renderer.setRenderTarget(this.lowTarget);
    const bits = gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.FRAMEBUFFER_ATTACHMENT_DEPTH_SIZE) as number;
    this.renderer.setRenderTarget(null);
    return bits;
  }

  private readonly onFocusIn = (event: FocusEvent): void => { this.focusPick.enter(event.target as HTMLElement | null); };
  /** 다른 프로그램으로 넘어갈 때의 것은 넘긴다 — 돌아오면 같은 곳에 다시 들어온다. */
  private readonly onFocusOut = (): void => { if (document.hasFocus()) this.focusPick.leave(); };

  /**
   * 무대가 키의 주인을 묻기 전에 창에서 먼저 받는 키(머리말의 규칙은 domain/officeInput.ts). 키의 주인을 따르지 않는 것은 의도한 예외 둘 —
   * 떨어진 뒤의 '아무 키로 돌아오기'와 경보의 Esc — 뿐이고, Ctrl+1~4(동작) · Alt+0~9(표정)는 키의 주인이 무대일 때만 받는다. 글자를 치는 칸이면 아무것도 받지 않는다.
   */
  private readonly onPreviewCapture = (event: KeyboardEvent) => {
    if (this.open === 'habitat') return;
    if(this.clubActive||!this.lab || event.defaultPrevented || isOfficeTextEntry(document.activeElement as HTMLElement|null))return;
    if (this.lab.flying) {
      // 낙하 중에도 채팅은 열 수 있다. 조합·전송·단추 활성화는 복귀 입력이 아니다.
      const focused = document.activeElement as HTMLElement | null;
      if (event.isComposing || event.keyCode === 229 || isOfficeShortcutChord(event)) return;
      if (event.code === 'Enter' || event.code === 'NumpadEnter') {
        if (!isOfficeChatKey(event, focused, this.focusPick.byKeyboard(focused))) return;
        if (this.options.onChatKey && this.options.onChatKey() !== false) this.dropKeys();
        else if (this.lab.away) this.backFromFlight();
      } else if (this.lab.away && !event.repeat && !/^(Shift|Control|Alt|Meta)(Left|Right)$/.test(event.code)) this.backFromFlight();
      else return;
    }
    // 경보가 울리는 동안의 Esc 는 경보 끄기다(의도한 예외 — 열려 있는 것 · 사진 모드보다 먼저. 위에서 넘긴 Esc 는 경보 그림이 따로 들어 끈다).
    else if(this.lab.alarm&&event.code==='Escape')this.lab.quiet();
    // Ctrl+1~4 동작: 키의 주인이 무대일 때만(열려 있는 것이 없고, 포커스가 키를 스스로 쓰는 칸이 아닐 때). 아니면 건드리지 않고 넘긴다.
    else if(this.keyOwner()==='stage'&&!this.deco.getState().edit.on&&event.ctrlKey&&!event.altKey&&!event.shiftKey&&!event.metaKey&&/^(Digit|Numpad)[1-4]$/.test(event.code)){
      if(!event.repeat)this.startMotion(Number(event.code.slice(-1)));
    // Alt+0~9 표정. 같은 문을 지난다(옆 숫자판은 받지 않는다 — Alt 와 함께 누르면 윈도우가 글자로 바꾼다).
    }else if(this.keyOwner()==='stage'&&!this.deco.getState().edit.on&&event.altKey&&!event.ctrlKey&&!event.shiftKey&&!event.metaKey&&/^Digit[0-9]$/.test(event.code)){
      const why=event.repeat?null:this.playFace(Number(event.code.slice(-1)));
      if(why)this.options.onNotice?.(why);
    }else return;
    event.preventDefault();event.stopImmediatePropagation();
  };
  private gameKey(event: KeyboardEvent, editing: boolean): boolean {
    if (this.firstPerson && event.code === 'Escape') {
      event.preventDefault();
      this.setFirstPerson(false);
      return true;
    }
    if (this.iceActive) {
      if (event.code === 'KeyF' || event.code === 'Space' || officeQuickTarget(event) || (this.iceSelf && isOfficeMoveCode(event.code))) {
        event.preventDefault(); return true;
      }
    } else {
      if (this.onPreviewKey(event, editing)) return true;
      if (!editing && this.onPlayKey(event)) { event.preventDefault(); return true; }
    }
    return false;
  }
  /**
   * 실험실의 키(보드게임 · 의자 끌기 · 쓰러짐 · 점프 · 운동 기구). F 는 여기서 받지 않는다 — 의자 밀기 · 끌기, 보드게임 테이블, 운동 기구,
   * 사이렌도 모두 아래 무대의 F(fAction — domain/officeInteract.ts 의 순서 하나)가 한다.
   */
  private onPreviewKey(event: KeyboardEvent,editing:boolean){
    if(!this.lab||editing)return false;
    if(this.clubActive)return true;
    if (this.chairs.towing && event.code === 'Escape') {
      this.chairs.cancel(); this.stir(); event.preventDefault(); return true;
    }
    if(this.lab.down||this.lab.flying){event.preventDefault();return true}
    // Space: 점프. 키보드로 고른 단추 위에서는 그 단추의 Space 다(isOfficeJumpKey — Enter 와 같은 규칙). 마우스로 누른 뒤 포커스만 남은 단추면 점프한다.
    const focused=document.activeElement as HTMLElement|null;
    if(event.code==='Space'&&!this.seatId&&!this.acting&&this.play?.mine().state==='none'&&isOfficeJumpKey(event,focused,this.focusPick.byKeyboard(focused))){
      event.preventDefault();
      if(!event.repeat)this.lab.jump();
      return true;
    }
    if(isOfficeMoveCode(event.code)||event.code==='Escape'){
      const riding=this.lab.occupied;
      this.lab.stop();
      // 기구에서 내려오는 Esc 는 그것만 한다 — 같은 Esc 로 들고 있던 물건까지 내려놓지 않게(이동키는 내려와서 그대로 걷는다).
      if(riding&&event.code==='Escape'){event.preventDefault();return true}
    }
    return false;
  }
  /** 키의 주인(domain/officeInput.ts 의 officeKeyOwner). 사무실 위의 모달 대화창(3D 가구 편집기 · 기록)도 '열려 있는 것'이다. */
  private keyOwner() {
    return officeKeyOwner(this.open !== null || officeModalOpen(document), document.activeElement as HTMLElement | null);
  }
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    // 패널이 먼저 받아 쓴 Esc(그 패널을 닫았다 — 기본 동작을 막아 알린다)는 무대가 또 쓰지 않는다: 같은 Esc 로 든 물건을 내려놓거나 손을
    // 놓거나 끌던 의자를 놓지 않게. Esc 만이다 — 다른 키는 막혀 있어도 예전처럼 본다.
    if (event.code === 'Escape' && event.defaultPrevented) return;
    if (this.railView || this.open === 'habitat') return;
    // 달리기는 키마다 Shift 로 맞춘다 — 아래의 무대 차례에서만 켠다(글자 칸의 Shift 가 아니다).
    this.running = false;
    // 키의 주인은 한 가지 규칙으로 정한다(domain/officeInput.ts 의 officeKeyOwner): 열려 있는 것 → 포커스가 있는 칸 → 무대.
    const owner = this.keyOwner();
    if (owner === 'open') {
      // 열려 있는 패널과 내 자리 화면이 키를 쓴다. F 만 규칙대로 받는다(보드 패널이면 닫기) — 글자를 치는 칸에서는 받지 않는다.
      if (event.code === 'KeyF' && !event.repeat && !isOfficeShortcutChord(event) && !event.shiftKey && !isOfficeTextEntry(document.activeElement as HTMLElement | null)
        && this.fAction()?.type === 'close') {
        event.preventDefault();
        this.options.onClose?.();
      }
      return;
    }
    if (owner !== 'stage') return;
    this.running = event.shiftKey;
    const editing = this.deco.getState().edit.on;
    if (editing && this.onEditKey(event)) { event.preventDefault(); return; }
    if (isOfficeShortcutChord(event)) return;
    this.cat?.touch();
    // 사진 모드인 동안에는 창을 여는 F(보드 · 내 자리 화면 · 남의 책상 · 보드게임 테이블 — officeFOpensWindow)와 숫자키 1~3 을 받지 않는다 —
    // 찍는 사이에 창이 열려 사진 패널을 가리지 않게. 앉기 · 일어나기 · 내려오기 · 던지기 · 의자 밀기 · 운동 끝내기 같은 F 는 된다(걷기 · 돌려 보기 ·
    // 방구도). 사람의 메뉴가 열려 있으면 그 키는 메뉴의 것이라(번호 고르기 · F 닫기) 그대로 둔다.
    if (this.photo && !this.acting && (officeQuickTarget(event) !== null || (event.code === 'KeyF' && officeFOpensWindow(this.fAction())))) { event.preventDefault(); return; }
    if (this.gameKey(event, editing)) return;
    if (event.code === 'KeyF') {
      event.preventDefault();
      if (!event.repeat) this.interact();
      return;
    }
    // G: 방구. 누를 때마다 한 번이다(누르고 있어도 이어서 나오지 않는다). 꾸미는 동안에는 받지 않는다.
    if (event.code === 'KeyG' && !editing) {
      event.preventDefault();
      if (!event.repeat) this.fart();
      return;
    }
    // C: 담배를 물고, 한 번 더 누르면 끈다. G 와 같은 문을 지난다(Ctrl+C 는 위에서 걸러진다).
    if (event.code === 'KeyC' && !editing) {
      event.preventDefault();
      if (!event.repeat) this.smoke();
      return;
    }
    // L: 라이터를 켠다(v1.173.0 — 짙은 방구 곁이면 불이 붙는다). v1.172.0 의 손전등 켜고 끄기는 떼었다(v1.173.2 부터 손전등은 꺼 두었다 — OFFICE_HAND_ON).
    if (event.code === 'KeyL' && !editing) {
      event.preventDefault();
      if (!event.repeat) this.lighter();
      return;
    }
    // H: 첫째 모자 · 후드를 쓰고 벗는다(v1.191.0).
    if (event.code === 'KeyH' && !editing && this.motion) {
      event.preventDefault();
      if (!event.repeat) this.wearHat();
      return;
    }
    // 숫자키 1~3: 보드를 바로 연다(꾸미는 동안에는 받지 않는다). 메뉴 · 놀이 중의 숫자키는 위의 onPlayKey(officeNumberKey)가 먼저 가져간다.
    const quick = editing ? null : officeQuickTarget(event);
    if (quick) {
      event.preventDefault();
      if (!event.repeat) this.quick(quick);
      return;
    }
    // Enter: 채팅 칸을 연다(같이 있기가 켜져 있을 때만 — 아니면 예전처럼 건드리지 않는다). 키보드로 고른 단추 위에서는 그 단추의 것이다.
    const focused = document.activeElement as HTMLElement | null;
    if (!editing && this.options.onChatKey && isOfficeChatKey(event, focused, this.focusPick.byKeyboard(focused))) {
      if (this.options.onChatKey() === false) return;
      event.preventDefault();
      // 포커스가 칸으로 넘어가면 누르고 있던 이동키의 keyup 을 놓칠 수 있다.
      this.dropKeys();
      return;
    }
    // Q · E: 보는 방향을 왼쪽 · 오른쪽으로 90도 돌린다(앉아 있어도, 꾸미는 동안에도). 누르고 있어도 한 번이다.
    if (event.code === 'KeyQ' || event.code === 'KeyE') {
      const swing = officeTurnKey(event);
      if (swing !== null) {
        event.preventDefault();
        if (this.firstPerson) { this.firstPerson.yaw -= swing; this.wake(); }
        else this.turnBy(swing);
      }
      return;
    }
    if (!isOfficeMoveCode(event.code)) return;
    // 방향키로 본문이 스크롤되지 않게. Tab 과 그 밖의 키는 건드리지 않는다.
    event.preventDefault();
    // 시점 전환 때 놓은 키를 운영체제의 자동 반복으로 다시 잡으면 문을 거꾸로 넘어간다.
    if (event.repeat || this.keys.has(event.code)) return;
    if (this.seatId) this.standUp();
    this.keys.add(event.code);
    this.wake();
  };

  /** 꾸미기 모드의 키. 받은 키면 true. */
  private onEditKey(event: KeyboardEvent): boolean {
    // 한 번 누르면 한 번만 한다: 누르고 있어 되풀이된 키는 삼키기만 한다(되돌리기 · 돌리기 · 지우기는 한 번이 저장 한 번이다).
    const press = officeEditPress(event);
    if (press) {
      if (!press.act) return true;
      const key = press.key;
      if (key === 'undo') this.deco.undo();
      else if (key === 'redo') this.deco.redo();
      else if (key === 'rotate') this.deco.rotate();
      else if (key === 'remove' && this.guestPick) this.options.onGuestRemove?.({ person: this.guestPick.person, item: this.guestPick.item });
      else if (key === 'remove') this.deco.removeSelected();
      else if (key === 'cancel' && this.guestPick) this.pickGuest(null);
      else if (key === 'cancel') return this.deco.cancel();
      // Ctrl+A: 내가 선 방의 가구 전부. Ctrl+D: 고른 것을 하나 더(여럿이면 옆 빈자리에 복제).
      else if (key === 'all') this.deco.pickAll(this.walker);
      else if (key === 'copy') this.deco.duplicateSelected();
      return true;
    }
    // 방향키: 여럿을 골랐으면 한 칸씩 함께 옮긴다(그때만 — 아니면 예전처럼 걷는다). 누르고 있어도 한 번에 한 칸.
    // 돌려 본 화면에서도 화면의 그쪽으로 간다(걷기 키와 같은 규칙 — 화면의 방향을 바닥의 방향으로 되돌린다).
    const nudge = officeNudgeKey(event);
    if (!nudge || this.deco.getState().picked.length < 2) return false;
    const toward = officeTurnPointBack(this.builtTurn, nudge[0], nudge[1]);
    return event.repeat || this.deco.nudge(toward.x, toward.z);
  }

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (!event.shiftKey) this.running = false;
    if (event.code === 'KeyF') this.cat?.keyUp();
    if (this.keys.delete(event.code)) this.wake();
  };

  /** 마우스가 가리키는 바닥의 자리와, 마우스에서 뻗은 선(벽면을 가리키는지 볼 때 쓴다). 바닥을 가리키지 않으면 null. */
  private floorPoint(event: PointerEvent): OfficeAim | null {
    if (!this.view || this.lost) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const { scale, lowW, lowH, offsetX, offsetY } = this.view;
    // 누른 자리를 화면의 실제 점으로 바꾼 뒤, 그림판을 옮겨 그린 자리 안에서의 비율로 읽는다(아래가 0).
    const px = (event.clientX - rect.left) * this.deviceW / rect.width, py = (rect.bottom - event.clientY) * this.deviceH / rect.height;
    this.pointer.set((px - offsetX) / (lowW * scale) * 2 - 1, (py - offsetY) / (lowH * scale) * 2 - 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const ray = this.raycaster.ray;
    if (!ray.intersectPlane(this.floor, this.hit)) return null;
    const aim: OfficeAim = { x: this.hit.x, z: this.hit.z, ray: { ox: ray.origin.x, oy: ray.origin.y, oz: ray.origin.z, dx: ray.direction.x, dy: ray.direction.y, dz: ray.direction.z } };
    // 돌려 본 화면에서는 어느 벽이 카메라를 마주 보는지가 다르다(벽붙이를 벽면으로 겨냥할 때 — domain/officeRooms.ts 의 aimOn).
    if (this.builtTurn !== 0) aim.turn = this.builtTurn;
    return aim;
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (this.railView || this.firstPerson) return;
    if (event.button !== 0 || this.open === 'habitat') return;
    // 누르는 순간의 Shift 로도 맞춘다: 칸에 있다가 Shift 를 누른 채 바닥을 누르면 달려간다.
    this.running = !!event.shiftKey;
    const point = this.floorPoint(event);
    if (!point) return;
    if (this.iceActive) {
      if (!this.iceSelf) {
        const spot = officeNearestFreeShown(this.grid, this.spaces, 0, point.x, point.z, OFFICE_CLICK_REACH);
        if (spot) this.walkTo(spot.x, spot.z);
      }
      return;
    }
    const editing = this.deco.getState().edit.on;
    this.cat?.touch();
    if (!this.open && (this.lab?.down || this.lab?.flying || this.clubActive)) return;
    // 화면에 그려진 사람은 발밑의 운동기구·게임판보다 먼저 고른다. 꾸미기에서는 가구를 그대로 누른다.
    if (!editing && !this.open && this.onPlayPress(event, point)) return;
    const tank = !editing && !this.open && this.tankAimed(point);
    if (tank && this.openAquarium(tank.id)) return;
    if (this.lab&&!this.open) {
      if(!editing&&!this.iceActive&&!this.seatId){const table=this.gameTable(point);if(table){this.clubSit(table);return}}
      // 꾸미는 동안에는 기구가(사이렌도) 누르기를 받지 않는다(hit 이 없다) — 다른 가구처럼 아래의 꾸미기가 고른다.
      const hit=this.iceActive?null:this.lab.hit(point,editing);
      if(hit&&!editing&&this.play?.mine().state==='none'){
        if(this.seatId)this.standUp();this.dropKeys();
        this.lab.visit(hit,(x,z)=>this.walkTo(x,z));return;
      }
      if(!editing)this.lab.stop();
    }
    if (this.deco.getState().edit.on) {
      if (this.pressGuest(point)) return;
      // 가구·바닥 네모·벽붙이를 끌기 시작했으면 캔버스 밖으로 나가도 끝까지 따라오게 붙잡는다.
      // Shift 를 누른 채면 고른 것에 더하거나 뺀다(가구 도구).
      if (this.deco.pointerDown(point, { add: event.shiftKey })) { try { this.canvas.setPointerCapture(event.pointerId); } catch { /* 붙잡기가 막힌 환경 */ } }
      this.syncEditCursor();
      return;
    }
    // 내 책상 패널이 열려 있는 동안에는 무대를 눌러도 걷지 않는다(패널 옆에 무대가 그대로 보인다 — 닫기 단추와 Esc 가 닫는다).
    if (this.open === 'mydesk') return;
    // 모니터(거기 걸린 낙서 · 쪽지)를 눌렀으면 그 책상이다. 시선이 떨어지는 바닥은 책상 뒤라, 뒤의 물건 · 벽 · 문 · 바닥보다 먼저 본다.
    if (!this.open && this.deskAimed(point)?.screen && this.pressDesk(point)) return;
    // 바닥에 나와 있는 물건을 눌렀으면 걸어가 집는다.
    if (!this.open && this.pressThing(point)) return;
    // 보드의 판을 누르면 그 보드를 연다(멀리서도, 앉은 채로도). 창문·테라스 문을 누르면 여닫는다. 내 책상을 누르면 내 책상 패널이
    // 열린다. 그 밖의 자리는 걸어간다.
    const board = this.open ? null : this.boardAimed(point);
    if (board) { this.openBoard(board); return; }
    const vent = this.open ? null : this.ventAimed(point);
    if (vent) { this.toggleVent(vent.id); return; }
    // 다른 공간으로 가는 문을 누르면 그 문 앞까지 걸어간다. 이미 그 문 앞(F 가 닿는 데)에 서 있으면 지나간다 — 마우스만으로도 넘어간다.
    const way = this.open ? null : this.wayAimed(point);
    if (way) {
      if (this.passWay(way.id)) return;
      const spot = officeSpaceShown(this.viewSpace, way.space) ? way.near : way.far;
      if (this.seatId) this.standUp();
      this.walkTo(spot.x, spot.z);
      return;
    }
    // 걸어서 넘는 문(맞닿은 다른 공간으로 난 보통 문)을 누른 것도 같다: 그 문 앞까지 걷고, 이미 그 문 곁에 서 있으면(F 가 'F 테라스로'라고
    // 알리는 자리) 문을 지나 건너편 문 앞까지 걷는다. 문틀 사이로 보이는 바닥이 어디인지보다 먼저 본다 — 낮춘 벽에 서 있는 문 너머로는
    // 내가 선 방의 바닥이 보인다. 문틀 사이로 보이는 내 책상은 그대로 책상이다.
    const standing = this.open || this.myDeskSeen(point) ? null : this.spaceDoorAimed(point);
    if (standing) {
      const beside = this.doorBeside(), spot = beside?.door === standing.door ? beside.beyond : standing.front;
      if (this.seatId) this.standUp();
      this.walkTo(spot.x, spot.z);
      return;
    }
    // 보이지 않는 공간의 바닥은 누를 수 없다(실내에서 본 테라스의 자리, 그 반대). 그 공간으로 난 문(문 너머로 보이는 자리)을 누른
    // 것이면 문 앞까지 걸어가고, 이미 그 문 곁에 서 있으면(아래 한 줄이 'F 테라스로'라고 알리는 자리) 문을 지나 건너편 문 앞까지 걷는다.
    if (this.scene && !this.scene.spaceShows(point.x, point.z)) {
      const view = this.viewSpace, door = view === null ? null : officeSpaceDoorNear(this.spaceDoors, view, point, 0.9, 2.6);
      if (door && view !== null) {
        const beside = officeSpaceDoorNear(this.spaceDoors, view, this.walker, 1, 1.4)?.door === door.door;
        const spot = beside ? door.beyond : door.front;
        if (this.seatId) this.standUp();
        this.walkTo(spot.x, spot.z);
      }
      return;
    }
    // 책상의 윗면이나 발치를 누르면 그 책상의 창(내 것은 내 책상 패널)을 연다. (내 책상도 남의 책상도 보이는 공간에 있을 때만 눌린다 — 테라스에서 실내의 책상 자리를 눌러도 열리지 않는다.)
    if (this.pressDesk(point)) return;
    // 걸어갈 자리는 지금 보이는 공간의 칸에서만 고른다: 하늘 · 빈 땅 · 벽을 눌러도 보이지 않는 공간으로 걸어 들어가지 않는다.
    const spot = this.viewSpace === null ? point : officeNearestFreeShown(this.grid, this.spaces, this.viewSpace, point.x, point.z, OFFICE_CLICK_REACH);
    if (!spot) return;
    if (this.seatId) this.standUp();
    this.walkTo(spot.x, spot.z);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.firstPerson) return;
    // 불 꺼진 실내의 내 손전등은 마우스가 가리키는 바닥을 비춘다(v1.172.0).
    if (OFFICE_HAND_ON) this.handPointer = { clientX: event.clientX, clientY: event.clientY };
    if (this.lightMode === 'lit' && !this.handOff) this.wake();
    // 오른쪽 단추로 시점을 끄는 동안에는 가리키기(미리 보기 · 손 모양)를 쉰다 — 끌기는 '마우스 시점' 묶음이 듣는다.
    if (this.viewDragging()) return;
    if (this.deco.getState().edit.on) {
      this.deco.pointerMove(this.floorPoint(event));
      // 걷는 동안 걸어 둔 손 모양이 남아 있을 수 있다: 꾸미는 동안의 커서로 늘 다시 건다.
      const cursor = this.deco.getCursor();
      this.editCursor = cursor;
      if (this.canvas.style.cursor !== cursor) this.canvas.style.cursor = cursor;
      return;
    }
    // 누르면 열리는 보드 · 내 책상 · 남의 책상, 누르면 여닫는 창문·테라스 문, 누르면 걸어가 지나는 문, 누르면 집는 물건 위에서는 손 모양으로 바꾼다.
    const point = this.open ? null : this.floorPoint(event);
    const over = !!this.cat?.hover(event, point, point ? this.eyeToPerson(this.personAimed(event)) : Infinity) || !!point && (!!this.tankAimed(point) || !!this.boardAimed(point) || !!this.ventAimed(point) || !!this.wayAimed(point) || !!this.personAimed(event)
      || this.myDeskSeen(point) || !!this.spaceDoorAimed(point) || this.spotAimed(point) !== null || this.thingAimed(point) !== null);
    this.canvas.style.cursor = over ? 'pointer' : '';
  };

  private readonly onPointerUp = (): void => {
    this.cat?.release();
    this.deco.pointerUp();
    this.syncEditCursor();
  };

  /** 끌기가 끊겼을 때는 놓지도 깔지도 않는다(가던 자리에 놓이면 의도하지 않은 편집이 저장된다). */
  private readonly onPointerCancel = (): void => {
    this.deco.pointerCancel();
    this.cat?.release(true);
  };

  private readonly onPointerLeave = (): void => {
    this.handPointer = null; this.handAim = null;
    this.cat?.leave();
    if (this.lightMode === 'lit') this.wake();
    if (this.deco.getState().edit.on && !this.deco.isDragging()) this.deco.pointerMove(null);
  };

  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    this.lost = true;
    this.setTankRate(0);
    this.loop?.dispose();
    this.loop = null;
    this.options.onContextLost();
  };

  // ─── 책상 하나의 창과 그 책상에 걸린 것(v1.162.0 — 낙서 · 쪽지 · 휴가 팻말) ───

  private spots: ReadonlyMap<string, OfficeDeskSpot> | null = null;
  private leave: ReadonlyMap<string, string> = new Map();

  /** 책상마다 걸린 낙서와 쪽지(계정 → 것). null 이면 이 서버에 그 기능이 없다: 남의 책상은 눌리지 않는다. */
  setSpots(spots: ReadonlyMap<string, OfficeDeskSpot> | null): void {
    if (this.disposed || spots === this.spots) return;
    this.spots = spots;
    this.relay();
  }

  /** 오늘 휴가인 사람(계정 → 팻말의 글). */
  setLeave(leave: ReadonlyMap<string, string>): void {
    if (this.disposed || leave === this.leave) return;
    this.leave = leave;
    this.labelProps = null;   // 이름표의 글을 다시 고르게 한다
    this.syncSeatLabels();
    this.relay();
  }

  /** 가구는 그대로 두고 책상 위만 다시 맞춘다. 달라진 책상만 새로 짓는다. */
  private relay(): void {
    this.layDeskTops(this.deskShown?.view ?? null, this.othersShown?.views ?? []);
    this.wake();
  }

  /** 책상마다 올릴 것: 소품(밖에 나가 있는 것은 뺀다) + 낙서 · 쪽지 + 휴가 팻말. 명단 밖의 사람의 책상에는 팻말만 선다. */
  private topsOf(mine: OfficeMyDeskView | null, others: readonly OfficeOtherDeskView[]): OfficeDeskTop[] {
    const tops: OfficeDeskTop[] = [], used = new Set<string>(), done = new Set<string>();
    const lay = (view: OfficeMyDeskView, person: string) => {
      const spot = this.spots?.get(person), sign = this.leave.get(person);
      used.add(view.desk.id);
      done.add(person);
      tops.push({
        ...deskTopOf(view), items: view.items.filter((item) => !this.thingOut(person, item.index)), screens: view.screens,
        ...(spot?.doodle ? { doodle: spot.doodle } : {}), ...(spot?.papers.length ? { papers: spot.papers } : {}), ...(sign ? { sign } : {}),
      });
    };
    if (mine) lay(mine, this.myId);
    for (const view of others) lay(view, view.person);
    if (this.leave.size === 0) return tops;
    const { props } = this.deco.getState().deco.layout;
    for (const chair of props) {
      const who = chair.seat?.owner;
      if (who === undefined || done.has(who) || !this.leave.has(who)) continue;
      const view = officeMyDeskView(props, chair.id, null, this.grid);
      done.add(who);
      if (view && !used.has(view.desk.id)) lay(view, who);
    }
    return tops;
  }

  /** 마우스가 가리키는 책상의 주인: 남의 책상은 늘, 내 책상은 낙서나 쪽지가 있을 때만(없으면 예전처럼 내 책상 패널이 열린다). 보이는 공간의 것만. */
  private spotAimed(point: OfficeAim): string | null {
    if (!this.spots || !this.options.onOpenSpot || this.deco.getState().edit.on) return null;
    const person = this.deskAimed(point)?.person ?? null;
    return person === this.myId && !this.leftOnMine() ? null : person;
  }

  /** 내 책상에 낙서나 쪽지가 걸려 있는가(그러면 내 책상을 눌렀을 때 온 것이 열린다). */
  private leftOnMine(): boolean {
    const left = this.options.onOpenSpot ? this.spots?.get(this.myId) : undefined;
    return !!left && (!!left.doodle || left.papers.length > 0);
  }

  /**
   * F 가 닿는 남의 책상의 주인: 같은 방에서, 책상의 가장자리까지 OFFICE_SPOT_REACH 안에 있는 것 가운데 가장 가까운 것. face 는 그 책상을
   * 마주 보는 쪽(내게서 책상의 가장 가까운 점으로 — 동료의 의자도 닿을 때 어느 쪽을 보고 있는지로 가른다).
   */
  private spotInReach(): { person: string; face: OfficeFacing } | null {
    if (!this.spots || !this.options.onOpenSpot) return null;
    const { walker } = this;
    let best: { person: string; face: OfficeFacing } | null = null, near = OFFICE_SPOT_REACH;
    for (const { desk, person } of this.othersShown?.views ?? []) {
      const rect = officePropRect(desk);
      if (!rect) continue;
      const dx = Math.max(rect.x0 - walker.x, walker.x - rect.x1, 0), dz = Math.max(rect.z0 - walker.z, walker.z - rect.z1, 0), far = Math.hypot(dx, dz);
      if (far < near && officeSameRoom(this.grid, walker, { x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2 })) {
        // 책상의 가장 가까운 점 쪽: 맞닿아 있으면(거리 0) 책상의 가운데 쪽이다.
        const x = Math.min(Math.max(walker.x, rect.x0), rect.x1) - walker.x, z = Math.min(Math.max(walker.z, rect.z0), rect.z1) - walker.z;
        best = { person, face: x === 0 && z === 0 ? officeFacingFrom((rect.x0 + rect.x1) / 2 - walker.x, (rect.z0 + rect.z1) / 2 - walker.z) : officeFacingFrom(x, z) };
        near = far;
      }
    }
    return best;
  }

  /** 그 책상의 창을 열어 달라고 한다. 열 수 있으면 true. */
  private openSpot(person: string): boolean {
    if (this.disposed || !this.options.onOpenSpot || this.open || this.deco.getState().edit.on || this.heldState()) return false;
    this.dropKeys();
    this.options.onOpenSpot(person);
    return true;
  }

  /** 그 사람의 의자가 비었으면 거기에 앉는다(내 의자는 남이 앉아 있어도 앉는다 — 그 사람이 비켜 준다). 앉았으면(이미 앉아 있어도) true. 책상 하나의 창이 낙서를 시작할 때 부른다. */
  sitAt(person: string): boolean {
    if (this.disposed || this.deco.getState().edit.on || this.heldState()) return false;
    const seat = this.seatOf(this.deco.getState().deco.layout.props.find((prop) => prop.seat?.owner === person)?.id ?? null);
    if (!seat) return false;
    if (this.seatId === seat.id) return true;
    if (person !== this.myId && this.people?.seatsTaken().has(seat.id)) return false;
    const from = person !== this.myId ? { seat: seat.id, stood: this.seatId === null, x: this.walker.x, z: this.walker.z, dir: this.walker.dir } : null;
    this.sit(seat);
    this.spotStand = from;
    return true;
  }

  /** 남의 책상에서 그리려고 그 의자에 앉기(sitAt) 전에 서 있던 곳(stood 가 거짓이면 다른 자리에 앉아 있었다). 그 창을 닫으면 leaveSpot 이 일어난다. 일어나면 잊는다. */
  private spotStand: { seat: string; stood: boolean; x: number; z: number; dir: OfficeFacing } | null = null;

  /**
   * 책상 하나의 창을 닫았다(다른 책상으로 바뀌었다): 그 창에서 그리려고 남의 의자에 앉았으면 일어나 앉기 전에 서 있던 곳으로 돌아간다(그 자리가
   * 그사이 막혔거나 앉기 전에 다른 자리에 앉아 있었으면 보통처럼 의자 곁으로 — standUp). 그사이 스스로 일어났거나 다른 데 앉았으면 아무것도 하지 않는다. 내 의자는 비켜 줄 일이 없다.
   */
  leaveSpot(): void {
    const back = this.spotStand;
    this.spotStand = null;
    if (this.disposed || !back || this.seatId !== back.seat) return;
    this.standUp();
    if (back.stood && !officeHits(this.grid, back.x, back.z)) { this.walker.x = back.x; this.walker.z = back.z; this.walker.dir = back.dir; this.wake(); }
  }

  /** 누가 앉거나 일어났을 때마다: 내가 앉아 있는 남의 자리에 주인이 왔으면 비켜 준다. 주인이 없는 자리는 먼저 앉은 사람의 것이다. */
  private yieldSeat(): void {
    if (!this.seatId || !this.people?.seatsTaken().has(this.seatId)) return;
    const owner = this.deco.getState().deco.layout.props.find((prop) => prop.id === this.seatId)?.seat?.owner;
    if (owner === undefined || owner === this.myId) return;
    this.standUp();
    this.mustTell = true;   // 한 장의 알리기가 끝난 뒤에 불린다: 다음 장에서 알리지 않으면 남들 화면에는 겹쳐 앉은 채로 남는다
  }

  /** '내 색'을 쥔 곳: 책상 하나의 창의 그림판이 내 캐릭터 · 내 그림의 그림판과 같은 색 열두 개를 쓴다. */
  palette(): OfficeArtStore { return this.art; }

  // ─── 책상 위 물건 들기 · 던지기(v1.162.0 — 셈은 domain/officeThings.ts) ───

  private readonly things = new OfficeThings({
    throwPower:()=>this.lab?.strength??0,
    me: () => this.myId, now: () => performance.now(), grid: () => this.grid,
    lay: (at) => officeOffRail(this.grid, officeWallLooksShown(this.grid, this.shownItems, this.deco.getState().deco.layout.wallSkins), at),
    known: (of) => this.thingIndex(of) >= 0,
    send: (deed) => this.options.onDeed?.(deed),
    save: (of, at) => this.options.onLoose?.(of, at),
    note: (kind, u) => this.options.onNotice?.(kind === 'lost' ? `${this.nameOf(u) ?? '동료'} 님이 먼저 집었어요` : '주인이 다시 가져갔어요'),
    hit: (u) => this.play?.bump(u, '아야!'),
  });
  /** 내가 들 수 있는가(setLoose). 아니어도 남이 든 것은 보인다. */
  private mayThing = false;
  /** 책상 위와 알림을 맞춘 때의 셈의 번호 · 마지막으로 본 날(한국). */
  private thingsRev = 0;
  private thingDay = '';
  /** 집으러(제자리에 두러) 가는 중. end 는 걷기 시작한 길의 끝 — 길이 달라지면(다른 데를 눌렀다) 그만둔다. */
  private thingErrand: { what: 'grab' | 'home'; of: OfficeThingKey; end: { x: number; z: number } | null } | null = null;

  /** 그 사람의 책상에 적힌 소품들(밖에 나가 있는 것도 든다). */
  private deskItemsOf(person: string): readonly OfficeMyDeskItem[] {
    return (person === this.myId ? this.desk?.getState() : this.deskPeople.find((one) => one.id === person)?.mine)?.items ?? [];
  }

  /** 그 이름의 물건이 주인의 목록에서 몇 번째인가. 없으면 -1. 같은 종류가 같은 자리에 둘이면 앞의 것이다. */
  private thingIndex([person, kind, x, z]: OfficeThingKey): number {
    return this.deskItemsOf(person).findIndex((item) => item.kind === kind && item.x === x && item.z === z);
  }

  /** 그 사람의 책상이 차지한 네모. 책상이 없으면 null. */
  private thingDesk(person: string): OfficeMyDeskView['desk'] | null {
    return (person === this.myId ? this.deskShown?.view : this.othersShown?.views.find((view) => view.person === person))?.desk ?? null;
  }

  /** 그 사람 책상의 index 번째 소품이 지금 밖에 나가 있는가. */
  private thingOut(person: string, index: number): boolean {
    if (this.things.size === 0) return false;
    const item = this.deskItemsOf(person)[index], of: OfficeThingKey | null = item ? [person, item.kind, item.x, item.z] : null;
    return !!of && this.things.isOut(of) && this.thingIndex(of) === index;
  }

  private holdingThing(): boolean { return this.things.mine() !== null; }

  /** 네모(한 점이어도 된다)의 가장자리까지 손이 닿는가. 벽 너머는 아니다. */
  private reachesThing(rect: { x0: number; z0: number; x1: number; z1: number }): boolean {
    const { x, z } = this.walker;
    return Math.hypot(Math.max(rect.x0 - x, 0, x - rect.x1), Math.max(rect.z0 - z, 0, z - rect.z1)) <= OFFICE_THINGS.reach
      && officeSameRoom(this.grid, this.walker, { x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2 });
  }

  private thingHomeBeside(): boolean {
    const of = this.things.mine(), desk = of && this.thingDesk(of[0]), rect = desk && officePropRect(desk);
    return !!rect && this.reachesThing(rect);
  }

  /** 지금 물건을 집을 수 있는 때인가: 서 있거나 앉아 있고, 꾸미는 중 · 누구를 들거나 손을 잡은 중이 아니다. */
  private handsFree(): boolean {
    return !this.disposed && this.mayThing && !this.holdingThing() && !this.cat?.carrying && !this.cat?.rodding && !this.deco.getState().edit.on && (this.play?.mine().state ?? 'none') === 'none';
  }

  /** F 가 닿는 바닥의 물건(가장 가까운 것)과 거기까지의 거리. */
  private thingInReach(): { id: string; far: number } | null {
    if (this.things.size === 0 || !this.handsFree()) return null;
    let best: { id: string; far: number } | null = null;
    for (const { of, at } of this.things.floor()) {
      const far = Math.hypot(at.x - this.walker.x, at.z - this.walker.z);
      if (far < (best?.far ?? Infinity) && this.reachesThing({ x0: at.x, z0: at.z, x1: at.x, z1: at.z })) best = { id: officeThingId(of), far };
    }
    return best;
  }

  /** 화면에 보이는 그 사람까지의 거리. 보이지 않으면 Infinity. */
  private farFrom(u: string): number {
    const at = this.people?.shownAt(u);
    return at ? Math.hypot(at.x - this.walker.x, at.z - this.walker.z) : Infinity;
  }

  /** 마우스가 가리키는 바닥의 물건: 시선이 물건의 가운데를 스치는 것. 보이는 공간의 것만. */
  private thingAimed(point: OfficeAim): string | null {
    const { ray } = point;
    if (this.things.size === 0 || !ray || !this.handsFree()) return null;
    let best: string | null = null, bestFar: number = OFFICE_THING_AIM;
    for (const { of, at } of this.things.floor()) {
      if (!this.scene?.spaceShows(at.x, at.z)) continue;
      const x = at.x - ray.ox, y = OFFICE_THING_AIM / 2 - ray.oy, z = at.z - ray.oz, t = (x * ray.dx + y * ray.dy + z * ray.dz) / (ray.dx * ray.dx + ray.dy * ray.dy + ray.dz * ray.dz);
      const far = t > 0 ? Math.hypot(ray.dx * t - x, ray.dy * t - y, ray.dz * t - z) : Infinity;
      if (far < bestFar) { best = officeThingId(of); bestFar = far; }
    }
    return best;
  }

  /** 이름을 읽는다. 주인 칸이 비었으면 내 것이다(내 책상 패널이 그렇게 부른다). */
  private thingOf(id: string): OfficeThingKey | null { return officeThingOf(id.startsWith('|') ? this.myId + id : id); }

  /** 물건을 부르는 말: '내 머그컵' · '배한솔 님의 머그컵'. */
  private thingName(id: string): string {
    const of = this.thingOf(id), kind = officeDeskItem(of?.[1])?.name ?? '물건';
    return !of ? kind : of[0] === this.myId ? `내 ${kind}` : `${this.nameOf(of[0]) ?? '동료'} 님의 ${kind}`;
  }

  /** 바닥의 물건을 눌렀으면 걸어가 집는다(true). 무대를 누를 때마다 불린다. */
  private pressThing(point: OfficeAim): boolean {
    const id = this.thingAimed(point);
    if (id === null) return false;
    // 고양이가 떨어뜨린 것은 누르면 바로 제자리로 올라간다.
    if (!this.cat?.tidyOne(id)) this.grabThing(id);
    return true;
  }

  /** 든 채로 무대를 눌렀다: 제자리(주인의 책상)면 걸어가 두고, 아니면 그쪽으로 던진다. */
  private pressWithThing(point: OfficeAim): void {
    const of = this.things.mine();
    if (of && this.deskAimed(point)?.person === of[0]) this.homeThing();
    else this.tossThing(point.x - this.walker.x, point.z - this.walker.z);
  }

  /** 이 물건을 집는다(멀면 걸어가서). 창이 열려 있으면 닫힌 뒤에 시작한다. */
  grabThing(id: string): void {
    const of = this.thingOf(id);
    if (of && this.handsFree()) this.setErrand('grab', of);
  }

  private homeThing(): void {
    const of = this.things.mine();
    if (of) this.setErrand('home', of);
  }

  private setErrand(what: 'grab' | 'home', of: OfficeThingKey): void {
    this.thingErrand = { what, of, end: null };
    this.wake();
  }

  /** 심부름 한 걸음: 손이 닿으면 하고, 멀면 곁의 칸까지 걷는다. 이동키를 누르거나 다른 데를 눌러 길이 달라지면 그만둔다. */
  private runErrand(): void {
    const errand = this.thingErrand, { walker } = this;
    if (!errand || this.open) return;
    const { what, of } = errand, holder = this.things.holder(of);
    if (what === 'grab' ? !this.handsFree() : holder !== this.myId) { this.thingErrand = null; return; }
    const spot = what === 'grab' ? this.things.floor().find((one) => officeThingId(one.of) === officeThingId(of))?.at : undefined, desk = spot || holder && what === 'grab' ? null : this.thingDesk(of[0]);
    const rect = spot ? { x0: spot.x, z0: spot.z, x1: spot.x, z1: spot.z } : desk && officePropRect(desk);
    if (!rect) {
      this.thingErrand = null;
      this.options.onNotice?.(holder && what === 'grab' ? `${this.nameOf(holder) ?? '동료'} 님이 먼저 집었어요` : OFFICE_THING_FAR);
      return;
    }
    // 앉은 채로는 들 수 없다: 일어난 자리에서 다시 본다(다음 장).
    if (this.seatId) { this.standUp(); return; }
    const center = { x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2 }, { x: ix, z: iz } = officeKeyDirection(this.keys);
    if (this.reachesThing(rect)) {
      this.thingErrand = null;
      if (errand.end) { walker.path = []; walker.goal = null; }
      if (!ix && !iz && !officeWalkerBusy(walker) && (center.x !== walker.x || center.z !== walker.z)) walker.dir = officeFacingFrom(center.x - walker.x, center.z - walker.z);
      if (what === 'grab') this.things.grab(of); else this.things.home();
      return;
    }
    if (ix || iz) { this.thingErrand = null; return; }
    const ends = () => walker.path[walker.path.length - 1] ?? walker.goal;
    if (errand.end) {
      const end = ends();
      if (!end || Math.hypot(end.x - errand.end.x, end.z - errand.end.z) > 0.01) this.thingErrand = null;
    } else if (this.walkNear(center, (at) => Math.hypot(Math.max(rect.x0 - at.x, 0, at.x - rect.x1), Math.max(rect.z0 - at.z, 0, at.z - rect.z1)) <= OFFICE_THINGS.reach && officeSameRoom(this.grid, center, at))) {
      errand.end = ends() ?? null;
    } else { this.thingErrand = null; this.options.onNotice?.(OFFICE_THING_FAR); }
  }

  /** 주인이 제자리로 부른다. */
  callThing(id: string): void {
    const of = this.thingOf(id);
    if (!of || this.disposed || !this.mayThing) return;
    this.things.call(of);
    this.wake();
  }

  /** 그 책상에 올려 둔 물건들(나가 있는 것도 든다). */
  thingsOn(person: string): readonly OfficeDeskThing[] {
    return this.deskItemsOf(person).flatMap(({ kind, x, z }, index): OfficeDeskThing[] => {
      const of: OfficeThingKey = [person, kind, x, z], name = officeDeskItem(kind)?.name, holder = this.things.holder(of);
      if (!name || this.thingIndex(of) !== index) return [];
      const out = !this.things.isOut(of) ? '' : holder === null ? '바닥에 있어요' : holder === this.myId ? '내가 들고 있어요' : `${this.nameOf(holder) ?? '동료'} 님이 들고 있어요`;
      return [{ id: officeThingId(of), index, kind, name, out }];
    });
  }

  /** 맞추기의 목록. rows 가 null 이면 기능이 없다. may: 내가 들 수 있는가(서버에 저장해도 되는 앱인가). */
  setLoose(rows: readonly OfficeLooseRow[] | null, may: boolean): void {
    if (this.disposed) return;
    this.mayThing = may && rows !== null;
    this.turnThingDay();
    this.things.take(rows ?? []);
    if (this.things.rev !== this.thingsRev) this.wake();
  }

  private tossThing(dx: number, dz: number): void {
    const { walker, play } = this, ahead = OFFICE_FACING_STEP[walker.dir], [ix, iz] = Math.hypot(dx, dz) > 0.02 ? [dx, dz] : [ahead.x, ahead.z];
    if (this.thingErrand?.end) { walker.path = []; walker.goal = null; }
    this.thingErrand = null;
    // 맞을 수 있는 사람: 장난을 받는 남들(밀리지는 않는다). 받지 않는 사람은 물건이 지나간다. 시험용 인물은 이 화면에만 있다: 진짜 사람이 없을 때만.
    const others = this.playPeople().slice(1), real = others.some((one) => !one.dummy);
    const near = others.filter((one) => this.plays && one.plays && !(real && one.dummy))
      .map((one) => { const at = play?.poseOf(one.u) ?? one; return { u: one.u, x: at.x, z: at.z, far: Math.hypot(at.x - walker.x, at.z - walker.z) }; })
      .filter(({ far }) => far <= OFFICE_PLAY.near).sort((a, b) => a.far - b.far || (a.u < b.u ? -1 : 1)).slice(0, OFFICE_DEED.near);
    if (!this.things.toss(walker.x, walker.z, [ix, iz], near.map(({ u, x, z }) => [u, x, z, 1]))) return;
    if (!walker.moving) walker.dir = officeFacingFrom(ix, iz);
    this.wake();
  }

  /** 들고 있으면 바닥에 내려놓는다. 놓았으면 true. 앉기 · 패널 열기 · 꾸미는 동안의 다시 맞추기마다 불리니, 든 것이 없으면 아무 일도 하지 않아야 한다. */
  private dropThing(): boolean {
    if (this.thingErrand?.end) this.thingErrand = null;
    if (this.things.size === 0 || !this.holdingThing()) return false;
    const { x, z, dir } = this.walker, step = OFFICE_FACING_STEP[dir], ax = x + step.x * OFFICE_THINGS.ahead, az = z + step.z * OFFICE_THINGS.ahead, free = !officeHits(this.grid, ax, az);
    this.thingErrand = null;
    if (!this.things.put(free ? ax : x, free ? az : z)) return false;
    this.wake();
    return true;
  }

  private hearThing(u: string, deed: Extract<OfficeLiveDeed, { k: 'o' }>): void {
    if (u === this.myId) return;
    this.things.hear(u, deed);
    this.stir();
  }

  /** 지금 통로에 있는 사람들(계정 id). 여기 없는 사람이 들고 있던 것은 집기 전 자리로 돌아간다. 통로가 끊기면 빈 묶음이 온다. */
  private thingsHere(people: ReadonlySet<string>): void {
    if (this.things.size === 0) return;
    this.turnThingDay();
    this.things.here(people);
    if (this.things.rev !== this.thingsRev) this.stir();
  }

  /** 새로 온 사람이 있다: 내가 들고 있으면 한 번 더 알린다. */
  private greetThing(): void {
    const of = this.things.mine();
    if (of) this.options.onDeed?.({ v: 1, k: 'o', of, a: 'up', t: this.things.heldFor() });
  }

  /** 든 사람의 손. 보이지 않는 사람이면 null. */
  private thingHand(u: string): { x: number; y: number; z: number } | null {
    const at = u === this.myId ? this.myPose ?? this.walker : this.play?.poseOf(u) ?? this.people?.present().find((one) => one.u === u);
    return at ? officeThingHand(at, this.builtTurn) : null;
  }

  /** 한 장마다(모두의 걸음과 놀이가 정해진 뒤). busy 면 반복을 세우지 않고, changed 면 이번 장을 그린다. */
  private stepThings(): { busy: boolean; changed: boolean } {
    if (this.thingErrand) this.runErrand();
    const { things } = this, errand = !!this.thingErrand && !this.open;
    if (things.size === 0 && things.rev === this.thingsRev) return errand ? { busy: true, changed: false } : NO_PLAY;
    this.turnThingDay();
    const step = things.step();
    const moved = this.scene?.setLoose(things.list((u) => this.thingHand(u), this.builtTurn, this.reduce)
      .map(({ of, x, y, z, roll }) => ({ id: officeThingId(of), kind: officeDeskArtKey(of[0] === this.myId ? null : of[0], of[1]), x, y, z, roll })));
    if (things.rev !== this.thingsRev) {
      this.thingsRev = things.rev;
      this.relay();   // 나간 것은 책상에서 빠지고, 돌아온 것은 다시 놓인다
      this.options.onThings?.();
    }
    return { busy: step.busy || errand, changed: step.changed || !!moved };
  }

  /** 날이 바뀌었으면(한국) 바닥의 것을 모두 제자리로. */
  private turnThingDay(): void {
    const day = officeKoreanDay(Date.now()), before = this.thingDay;
    this.thingDay = day;
    if (before !== '' && before !== day) this.things.newDay();
  }

  /**
   * 날짜를 다시 본다. 바닥에 물건이 남아 있으면 true — 그동안에는 다음 자정에 한 번 더 불러야 한다(useOfficeThings.ts 의 시계. 아무도 움직이지
   * 않아 쉬고 있는 화면에서도 제자리로 돌아가게).
   */
  checkThingDay(): boolean {
    if (this.disposed) return false;
    this.turnThingDay();
    if (this.things.rev !== this.thingsRev) this.wake();
    return this.things.floor().length > 0;
  }

  /**
   * 통로가 이 무대를 놓기 바로 앞에 묻는다(domain/officeLiveLink.ts): 내가 들고 있던 것이 있으면 남들에게 알릴 것. 치운 뒤에 물어도 같은 답이다.
   * 안고 있던 고양이는 그 자리에서 내려놓는다(그 소식은 여느 때처럼 onDeed 로 나간다).
   */
  parting(): OfficeLiveDeed | null { this.cat?.letGo(); return this.things.parting(); }

  /** 떠난다. 물건에는 아무 일도 하지 않는다 — 든 채로 떠나면 집기 전 자리로 돌아가는 것이 규칙이다(남들에게는 parting 이 알린다). */
  private endThings(): void { this.thingErrand = null; }

  // ─── 고양이(v1.186.0 — 하는 일은 cat/, 문은 cat/render/OfficeCat.ts. 여기서는 물음에 답하고 때마다 부르기만 한다) ───

  private cat: OfficeCat | null = null;
  /** 고양이의 땅을 지은 배치와, 그때 장난을 받지 않던 주인들 · 정해 둔 날씨. */
  private catFrom: { layout: OfficeLayout; key: string } | null = null;
  /** 이번 소식으로 장난 받지 않기가 달라졌을 수 있다. */
  private catHears = false;
  /** 고양이만 움직여 화면만 다시 얹은 횟수(점검용). */
  private catReused = 0;
  /** 마지막으로 그린 테라스의 빛깔(밤 · 노을 · 흐림). */
  private catSky: { n: number; dusk: number; over: number } | null = null;
  private livePace: 'normal' | 'slow' | 'spent' = 'normal';

  private startCat(): void {
    const { scene, options: { cat: home } } = this;
    if (!scene || !home) return;
    const stage = this, { walker } = this;
    this.cat = new OfficeCat({
      get me() { return stage.myId; }, host: this.host, canvas: this.canvas, world: scene.world, fine: scene.fine,
      shows: (x, z) => scene.spaceShows(x, z), doorsBy: (at) => scene.doorsBy(at),
      self: () => {
        const { seatId } = this, id = seatId?.split('#')[0], kind = id && this.deco.getState().deco.layout.props.find((prop) => prop.id === id)?.kind;
        return { x: walker.x, z: walker.z, seat: seatId, lap: kind === 'sofa' || kind === 'sofa2' || kind === 'armchair' || kind === 'bench', gym: !!this.lab?.occupied, plays: this.plays, ready: this.catReady() };
      },
      others: () => this.people?.spots() ?? [], gym: (id) => !!this.lab?.using(id), alarm: () => !!this.lab?.alarm,
      owner: (u) => u === OFFICE_OWNER_USER_ID, slow: () => this.livePace !== 'normal',
      send: (deed) => this.options.onDeed?.({ v: 1, ...deed }),
      things: (desk) => this.catThings(desk), pin: (desk) => this.catPin(desk), floor: () => this.things.floor(),
      fall: (fall, since, look) => { this.things.fall(fall.of as OfficeThingKey, since, fall.long * 1000, fall.to, look); this.loop?.invalidate(); },
      tidy: (of) => { this.things.tidy(of); this.wake(); },
      pose: (u) => {
        const mine = u === this.myId, at = mine ? { x: walker.x, z: walker.z, y: this.labelPose?.lift ?? 0, ...(this.labelPose ? { x: this.labelPose.x, z: this.labelPose.z } : {}) } : this.people?.shownAt(u);
        const dir = mine ? walker.dir : this.people?.present().find((one) => one.u === u)?.dir;
        return at && dir ? { x: at.x, z: at.z, y: at.y, face: officeTurnFacing(this.builtTurn, dir) } : null;
      },
      crown: (u) => {
        const face = this.me?.frame[0] as OfficeFacing | undefined, pixels = u === this.myId ? face && this.art.getState().avatar[face] : this.people?.trailPixels(u);
        return pixels ? { pixels, up: u === this.myId ? officeHeadUp(0, face && this.motion?.rise(face)) : this.people?.shownAt(u)?.up ?? 0 } : null;
      },
      renderer: () => (this.lost ? null : this.renderer), dressing: () => this.deco.getState().edit.on,
      project: (x, y, z, up, right) => this.project(x, y, z, up, right),
      eyeTo: ({ x, y, z }) => { const eye = this.camera.position; return Math.hypot(x - eye.x, y - eye.y, z - eye.z); },
      view: () => {
        const { elements: e } = this.camera.matrixWorld, { light, catSky: tone } = this, sun = this.terraceState.tlSun.value, tint = this.terraceState.tlSunColor.value;
        const sky: CatSky | null = tone && this.terraceOutside() ? { n: tone.n, dusk: tone.dusk, over: tone.over, sun: sun.w, sunColor: [tint.x, tint.y, tint.z] } : null;
        return { yaw: this.shotYaw, flat: Math.hypot(e[4], e[6]) / OFFICE_CAT_FLAT, dim: light && this.lightMode !== 'off' ? light.dimLevel : 1, sky, beam: !!this.options.terracePreview && readWeather().enabled && readWeather().blind !== 2 };
      },
      tank: (id) => this.deco.getState().deco.layout.props.find((prop) => prop.id === id) ?? null,
      swimmer: (n) => this.tankGlass?.swimmer(n) ?? null,
      reduce: () => this.reduce, calm: () => this.pace.maxFps !== undefined || this.open !== null, free: () => this.catFree(), hands: () => this.catHands(),
      onScreen: () => this.catShows() && !this.clubActive,
      far: (at) => (officeSameRoom(this.grid, walker, at) ? Math.hypot(at.x - walker.x, at.z - walker.z) : Infinity),
      facing: (at) => { const dx = at.x - walker.x, dz = at.z - walker.z, far = Math.hypot(dx, dz), ahead = OFFICE_FACING_STEP[walker.dir]; return far < 0.45 || (dx * ahead.x + dz * ahead.z) / far >= 0.5; },
      face: (at) => { if (!this.seatId && !officeWalkerBusy(walker) && Math.hypot(at.x - walker.x, at.z - walker.z) > 0.1) { walker.dir = officeFacingFrom(at.x - walker.x, at.z - walker.z); this.wake(); } },
      walkNear: (at, fits) => this.walkNear(at, (spot) => fits(spot) && officeSameRoom(this.grid, at, spot)),
      end: () => walker.path[walker.path.length - 1] ?? walker.goal ?? null,
      stop: () => { walker.path = []; walker.goal = null; },
      keyed: () => { const { x, z } = officeKeyDirection(this.keys); return x !== 0 || z !== 0; },
      stand: () => { if (!this.seatId) return false; this.standUp(); return true; },
      note: (text) => this.options.onNotice?.(text),
      wake: () => this.wake(), poke: () => this.loop?.invalidate(),
    }, home);
  }

  private endCat(): void {
    this.cat?.letGo();
    this.cat?.dispose();
    this.cat = null;
  }

  private stepCat(full: boolean): OfficeCatTurn | null { return this.cat?.step(performance.now(), full) ?? null; }
  /** 고양이가 달라진 것을 바로 화면에 얹어도 되나: 사무실이 가려져 있지 않다. */
  private catShows(): boolean { return !this.railView && this.open !== 'habitat' && this.open !== 'desk'; }

  /** 고양이에게 얼굴을 붙잡혀 서서 허둥대는 사람의 모습. 그런 사람이 아니면 null. */
  private flailing(u: string): OfficePose | null {
    if (!this.cat?.clings(u)) return null;
    const at = u !== this.myId ? this.people?.present().find((one) => one.u === u && !one.seated) : this.seatId ? null : this.walker;
    return at ? this.cat.flail(u, at) : null;
  }
  /** 이 PC 가 고양이의 일을 정해도 되는 때: 사무실이 보이고, 꾸미는 중 · 얼음땡 · 게임 중이 아니다. */
  private catReady(): boolean {
    return this.loop !== null && !this.lost && this.catShows() && !this.iceActive && !this.clubActive && !this.lab?.flying && !this.deco.getState().edit.on;
  }
  /** 고양이를 만지거나 안고 있을 수 있는 때: 창이 열려 있지 않고, 꾸미기 · 게임 · 사람끼리 하는 일 · 기구 위가 아니며 손이 비어 있다. 앉아 있어도 된다. */
  private catFree(): boolean { return this.open === null && this.catHands(); }
  /** 손이 비어 있나(낚싯대는 창이 열려 있는 동안에도 들고 있는다). */
  private catHands(): boolean {
    return !this.iceActive && !this.clubActive && !this.lab?.held && !this.lab?.flying && !this.lab?.occupied && !this.holdingThing()
      && !this.deco.getState().edit.on && (this.play?.mine().state ?? 'none') === 'none';
  }

  /** 배치 · 장난 받지 않기 · 정해 둔 날씨가 달라졌으면 고양이가 다닐 땅을 새로 짓는다. 꾸미는 동안에는 시작할 때의 땅 그대로다. */
  private syncCat(): void {
    const { cat } = this, { edit, deco: { layout } } = this.deco.getState(), weather = readWeather();
    if (!cat || edit.on) return;
    const shy = layout.props.flatMap(({ seat }) => (seat?.owner && (seat.owner === this.myId ? !this.plays : this.people?.refuses(seat.owner)) ? [seat.owner] : [])), clock = weather.live ? null : weather.minutes, key = [weather.mode, clock, ...shy].join('|');
    if (this.catFrom?.layout === layout && this.catFrom.key === key) return;
    this.catFrom = { layout, key };
    cat.setLand(buildCatLand(layout, new Set(shy)), (at) => { const { mode } = readWeather(); return mode === 'auto' ? terraceSkyAt(at) : mode; }, clock);
  }

  /** 그 책상을 꾸며 놓은 모습과 그 주인. */
  private catDesk(desk: string): { view: OfficeMyDeskView; person: string } | null {
    const mine = this.deskShown?.view, other = this.othersShown?.views.find((view) => view.desk.id === desk);
    return mine?.desk.id === desk ? { view: mine, person: this.myId } : other ? { view: other, person: other.person } : null;
  }
  /** 그 책상에 쪽지가 한 장 더 붙으면 설 자리와, 지금 붙어 있는 장수(고양이가 물어다 붙인다). */
  private catPin(desk: string): (CatPlace & { papers: number }) | null {
    const shown = this.catDesk(desk), prop = shown?.view.desk ?? this.deco.getState().deco.layout.props.find((one) => one.id === desk), papers = (shown && this.spots?.get(shown.person)?.papers) ?? [];
    const spot = prop && officeNextPaper(shown?.view.screens ?? officePropOption(prop, 'screens'), papers), at = prop && spot && officePropPoint(prop, spot.x, spot.z);
    return spot && at ? { x: at.x, y: spot.y, z: at.z, papers: papers.length } : null;
  }

  /** 그 책상에 지금 올라가 있는 소품들과 세계의 자리(고양이가 칠 수 있는 것). */
  private catThings(desk: string): CatDeskThing[] {
    const shown = this.catDesk(desk), y = shown && officePropTop(shown.view.desk)?.y;
    if (!shown || typeof y !== 'number') return [];
    const { view, person } = shown;
    return view.items.flatMap(({ x, z, index }): CatDeskThing[] => {
      const item = this.deskItemsOf(person)[index], at = officePropPoint(view.desk, x, z), of: OfficeThingKey | null = item ? [person, item.kind, item.x, item.z] : null;
      return of && at && this.thingIndex(of) === index && !this.things.isOut(of) ? [{ of, x: at.x, z: at.z, y }] : [];
    });
  }

  /** 카메라에서 그 사람까지(없으면 Infinity): 고양이와 겹쳐 있을 때 앞에 있는 쪽을 가린다. */
  private eyeToPerson(u: string | null): number {
    const at = u === null ? null : this.people?.shownAt(u), eye = this.camera.position;
    return at ? Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z) : Infinity;
  }

  /** 서버에서 읽은 것(조절판 · 오늘의 우당탕탕). */
  setCat(state: OfficeCatState): void { this.cat?.setState(state); }
  /** 수첩에 적을 고양이의 지금. 고양이가 없으면 null. */
  catBook(): ReturnType<OfficeCat['book']> {
    return this.cat?.book((u) => this.nameOf(u) ?? '동료', (x, z) => { const room = officeRoomAt(this.grid, Math.floor(x), Math.floor(z)); return room < 0 ? '사무실' : this.deco.getState().deco.layout.rooms[room]?.name ?? '사무실'; }) ?? null;
  }
  /** 수첩에서: 고양이 곁으로 걸어간다 · 떨어뜨린 것을 모두 제자리로 · 조절판을 바꾼다(주인). */
  visitCat(who: 0 | 1 = 0): void { this.cat?.visit(who); }
  /** 수첩에서 낚싯대를 골랐다: 끝에 그것을 달고 든다(null 이면 넣는다). */
  takeRod(tip: number | null): boolean { return this.cat?.takeRod(tip) ?? false; }
  tidyCat(): void { this.cat?.tidy(); }
  /** 수첩에서: 서버가 맡아 준 내 쪽지를 받으러 온다 · 되돌려 받은 쪽지를 돌려주러 온다 · 아기 고양이의 사진. */
  giveCatMail(letter: Parameters<OfficeCat['giveMail']>[0]): void { this.cat?.giveMail(letter); }
  takeCatMail(letter: Parameters<OfficeCat['takeMail']>[0]): void { this.cat?.takeMail(letter); }
  kittenPortrait(...asked: Parameters<OfficeCat['portrait']>): ReturnType<OfficeCat['portrait']> { return this.cat?.portrait(...asked) ?? null; }
  /** 수첩에서 소리를 켰다: 고양이가 짧게 대답한다. */
  chirpCat(): void { this.cat?.chirp(); }
  tuneCat(tune: OfficeCatTune): void { this.cat?.retune(tune); }
  /** 마우스가 이름표 위에 있다(떠났다). */
  holdCatTag(over: boolean): void { this.cat?.holdTag(over); }
}
