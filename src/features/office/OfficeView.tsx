/**
 * 사무실 화면 — 도트 캐릭터로 걸어 다니는 2.5D 사무실(1단계).
 * 한솔과, 한솔이 고른 사람에게만 보인다(featureFlag.ts 의 canAccessOffice). 그리기와 입력은 render/OfficeStage.ts 가 맡고,
 * 배치와 꾸미기 상태는 domain/officeDecoStore.ts 가, 내 캐릭터 그림과 직접 그린 그림은 domain/officeArtStore.ts 가 쥔다.
 * 저장해 둔 것을 읽어 그것들을 세우고, 바뀐 것을 저장하고, 함께 보는 사무실과 맞추는 일은 officeOpening.ts 가 한다 — 이 파일은 그것을
 * 열고 치우는 때, 안내 글, 단추와 패널만 안다.
 *
 * 꾸미기(가구 놓기·방 만들기·벽에 붙이기·방 색·직접 그린 그림)는 canEditOffice 를 거친다: 단추가 그 계정에만 보이고, store 도
 * 그 값으로만 켜진다. 내 캐릭터 그리기는 사무실에 들어온 사람이면 누구나 한다(자기 캐릭터다). 두 패널은 한 번에 하나만 열린다.
 *
 * 시점(기울기와 원근)도 사무실에 들어온 사람이면 누구나 고른다(ui/OfficeViewPanel.tsx — 오른쪽 위의 '시점'). 방의 것이 아니라
 * 보는 사람의 것이라 배치 파일이 아니라 이 PC 의 설정(officeView)에 적는다. 패널은 내 캐릭터·꾸미기와 한 번에 하나만 열린다.
 *
 * 내 책상(ui/OfficeMyDeskPanel.tsx — 오른쪽 위의 '내 책상', 또는 내 책상을 누르기)도 **꾸미기 권한과 따로** 누구나 연다: 고치는 것은
 * 자기 책상 위의 소품과 모니터 수뿐이다(domain/officeDeskStore.ts — 권한 값을 받지 않는다). 배치 파일의 myDesk 칸에 함께 적는다.
 * 무대 옆에 서는 패널이지만 열려 있는 동안 무대는 키와 누르기를 받지 않는다(open 의 'mydesk' — 보드 · 내 자리 화면과 한 번에 하나).
 *
 * 보드와 내 자리: 무대가 '열어 달라'고 알리면(F · 보드 누르기 · 숫자키 · 아래 오른쪽의 단추) 여기서 패널을 띄운다 — 화이트보드는
 * ui/OfficeWhiteboard.tsx, 공지 게시판은 ui/OfficeNoticeBoard.tsx, 일정표는 ui/OfficeBoardPanel.tsx, 내 자리 화면(기존 대시보드)은 ui/OfficeDeskFrame.tsx.
 * 한 번에 하나만 열린다(open). 벽의 판에 그릴 내용(화이트보드의 그림, 이번 달 일정, 공지 게시판의 메모지)도 여기서 읽어 무대에 넘긴다.
 *
 * 같이 있기: 출입의 답(officeGrant.ts)과 맞추는 줄의 상태를 읽어 무대에 다른 사람의 책상과 이름표를 넘기고, 한솔에게만 '같이 있기' 패널과
 * '어느 사무실을 쓸까요'를 띄운다. 손님은 배치를 받은 뒤에 열리고, 꾸미기 · 같이 있기 단추가 없다. 남의 움직임과 채팅은 useOfficeLive.tsx 가
 * 하고, 여기서는 무대와 옆 패널 자리를 내줄 뿐이다.
 *
 * 고양이(v1.186.0): 무대에 줄 것 · 이름표 · 수첩은 cat/useOfficeCat.tsx 가 가져온다. 수첩은 보드와 같은 자리에 한 번에 하나로 뜬다(open 의 'cat').
 *
 * 공지 게시판의 메모지는 서버에 있다(팀이 같이 본다). 사무실에 들어올 때 domain/officeNoticeBoard.ts 의 OfficeNoticeBoard 를 하나 세워
 * 한 번 읽고, 그 뒤로는 바뀌었다는 신호가 올 때만 다시 읽는다. '새 메모' 표시는 이 PC 의 설정에 적어 둔 '마지막으로 본 때'로 센다.
 */
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { watchVisitors } from '../habitat/aquarium/visitors';
import { officeTankFeed, tankPreference } from '../habitat/glass';
import { officeLiveInPreview } from '@/components/widgets/whiteboard/liveRun';
import { canEditOffice, isExplicitPlaygroundPreviewMode } from '@/features/playground/featureFlag';
import { useMotionPref } from '@/hooks/useMotionPref';
import { LIVEBLOCKS_PUBLIC_KEY } from '@/liveblocks.config';
import { getEvents, loadBflowEvents } from '@/services/calendarService';
import { loadPreferences, savePreferences } from '@/services/settingsService';
import { officeBoardNumber, officeWhiteboardDataProblem, officeWhiteboardMode } from '@/shared/officeBoards';
import { officeNotesFreshCount, officeNotesLatest } from '@/shared/officeNotes';
import { OFFICE_ACCESS_CLOSED } from '@/shared/officeTogether';
import type { OfficeAccess, OfficeAnswer, OfficeSceneStatus, OfficeTitle, OfficeWhy } from '@/shared/officeTogether';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useCalendarStore } from '@/stores/useCalendarStore';
import type { WhiteboardData } from '@/types/whiteboard';
import { readBackgroundActivityState, subscribeBackgroundActivity } from '@/utils/backgroundActivity';
import { createUuid } from '@/utils/createUuid';
import { canPopOutToWindow } from '@/utils/popupWindow';
import { requestMainWindowView } from '@/utils/widgetViewNavigation';
import type { OfficeArtStore } from './domain/officeArtStore';
import { OFFICE_VIEW_DEFAULT } from './domain/officeCamera';
import type { OfficeViewAngle } from './domain/officeCamera';
import { officeBuildMonth, officeCalendarNeedsLoad, officeMonthOf, officeMonthRange, officeSharedEvents, officeTodayKey } from './domain/officeCalendar';
import type { OfficeMonth } from './domain/officeCalendar';
import { OFFICE_TOOL_HINTS } from './domain/officeDecoStore';
import type { OfficeDecoStore } from './domain/officeDecoStore';
import type { OfficeDeskStore } from './domain/officeDeskStore';
import { OFFICE_MYDESK_HINT, OFFICE_MYDESK_NONE_HINT, officeMyDeskOf } from './domain/officeDeskTop';
import { officeHits, officeRoomAt } from './domain/officeGrid';
import { OFFICE_QUICK_TARGETS } from './domain/officeInteract';
import { officeRoomTitle } from './domain/officeNames';
import { OfficeNoticeBoard } from './domain/officeNoticeBoard';
import type { OfficeNoticeState } from './domain/officeNoticeBoard';
import { getOfficeGrant, setOfficeGrant, subscribeOfficeGrant } from './officeGrant';
import { officeMembersFrom, openOffice, reaskOffice } from './officeOpening';
import { openOfficeWindow } from './officeWindowState';
import type { OfficeOpened } from './officeOpening';
import { OFFICE_PANEL_SIZE_DEFAULT } from './domain/officePanelSize';
import type { OfficePanelSize } from './domain/officePanelSize';
import { officePanelSizeFromPrefs, saveOfficePanelSize } from './officePanelPrefs';
import { officeNoPlayFromPrefs, saveOfficeNoPlay } from './officePlayPrefs';
import { saveOfficeNotesSeen } from './officePrefsWrite';
import { officeEntrySpot } from './domain/officeRemote';
import type { OfficeScenePerson, OfficeSceneSync } from './domain/officeSceneSync';
import type { OfficeTurn } from './domain/officeTurn';
import { officeViewReset } from './domain/officeViewMouse';
import { officeSeatNamesShown, saveOfficeSeatNames, saveOfficeStartAtDesk } from './officeSeatPrefs';
import { officeNearFromPrefs, officeTurnFromPrefs, officeViewFromPrefs, saveOfficeView } from './officeViewPrefs';
import { OfficeStage } from './render/OfficeStage';
import type { OfficeLightsState } from './render/OfficeStage';
import { OFFICE_WHITEBOARD_PAPER, officeWhiteboardPaper } from './domain/officeWhiteboard';
import type { OfficeBoardTarget, OfficeScreenRect } from './render/OfficeStage';
import type { OfficeBoardContent, OfficeNoticeFace, OfficeWhiteboardPicture } from './render/officeBoardPaint';
import { OfficeActMenu, createOfficeActSignal } from './ui/OfficeActMenu';
import { OfficeAirHud, createOfficeAirSignal } from './ui/OfficeAirHud';
import { subscribeOfficeRenderSettings } from './render/officeRenderSettings';
import { terraceStreetStudy } from './render/terraceVariant';
import { OfficeOptions } from './ui/OfficeOptions';
import { TerraceLookout } from './ui/TerraceLookout';
import { OfficeWeatherPanel } from './ui/OfficeWeatherPanel';
import type { OfficeLightControls } from './ui/OfficeWeatherPanel';
import { OfficeBoardPanel, OfficeCalendarBody } from './ui/OfficeBoardPanel';
import { OfficeCharPanel } from './ui/OfficeCharPanel';
import type { OfficeCharTab } from './ui/OfficeCharPanel';
import { OfficeSettleContext } from './ui/OfficeDecoBits';
import { OfficeDecoPanel } from './ui/OfficeDecoPanel';
import { OfficeDeskFrame } from './ui/OfficeDeskFrame';
import { OfficeDummyBox } from './ui/OfficeDummyBox';
import { OfficeMeter } from './ui/OfficeMeter';
import { OfficeMyDeskPanel } from './ui/OfficeMyDeskPanel';
import { OfficeNoticePanel } from './ui/OfficeNoticeBoard';
import { OfficeTogetherPanel } from './ui/OfficeTogetherPanel';
import { OfficeViewPanel } from './ui/OfficeViewPanel';
import { OfficeWhichDialog } from './ui/OfficeWhichDialog';
import { OfficeWhiteboard } from './ui/OfficeWhiteboard';
import { useOfficeCat } from './cat/useOfficeCat';
import { useOfficeLeave } from './useOfficeLeave';
import { useOfficeLive } from './useOfficeLive';
import type { OfficeLive } from './useOfficeLive';
import { useOfficeSpot } from './useOfficeSpot';
import { useOfficeThings } from './useOfficeThings';
import { useOfficeGuestDeco } from './useOfficeGuestDeco';
import type { OfficeGuestEdit } from './useOfficeGuestDeco';
import './office.css';
import './ui/office-parts.css';
import { eyeStore } from './domain/eyeStore';
import { ClubHost } from './club/ClubHost';
import type { ClubInvite } from './club/clubInvite';
import { watchClubPlayers, markPreviewChat, type ClubRoom } from './club/rooms';
import { crazyParties } from './crazy/online/crazyRooms';
import { useCrazyRooms } from './useCrazyRooms';
import { Camera, Cat, ExternalLink, Fish, Gamepad2, ScanEye, Settings, ShieldOff, Trophy, Undo2 } from 'lucide-react';
import { OfficeRecordPanel, type TitleTrial } from './ui/OfficeRecordPanel';
import { useOfficeRecords } from './ui/useOfficeRecords';
import { readOfficeRecordBadge, subscribeOfficeRecordBadge, setOfficeRecordBadge } from './domain/officeRecordBadge';
import { encodeOfficeBadge } from './domain/officeBadgeWire';
import { officeActsPeers } from './domain/officeActsPeers';
import { useOfficeActs } from './ui/useOfficeActs';
import { useOfficeKit } from './ui/useOfficeKit';
import { BaeStatus } from './ui/BaeStatus';
import { BaePhoto } from './ui/BaePhoto';
import { paintOfficeCanvas } from './ui/OfficePixelPane';
import { walkSheet } from './club/walkSheet';
import { officeArtFromPalette, officeArtShown, officeDefaultPaletteFor, type OfficeArt } from './domain/officeSprite';
import { officeWornArt } from './domain/officeLook';
import { officeWear } from './domain/officeWear';

function portrait(art: OfficeArt | null | undefined) {
  if (!art) return undefined;
  const canvas = document.createElement('canvas');
  paintOfficeCanvas(canvas, officeArtShown(art).D);
  return canvas.toDataURL('image/png');
}

/** 얼굴 그림과 게임방에 쓰는 모습: 캐릭터 그림에 지금 지은 표정과 쓴 것을 얹는다(없으면 받은 그림 그대로다). */
function wornArt(id: string, me: string, avatar: OfficeArt | null | undefined): OfficeArt | undefined {
  const drawn = avatar ? officeArtShown(avatar) : officeArtFromPalette(officeDefaultPaletteFor(id));
  const seen = officeWornArt(drawn, id === me ? officeWear.getState() : officeActsPeers.worn(id, avatar ?? drawn));
  return seen === drawn ? avatar ?? undefined : seen;
}
const noWear = () => () => undefined;

type OfficeProblem = 'none' | 'unsupported' | 'lost';
/**
 * 사무실 위에 열려 있는 것: 보드 패널이거나 내 자리 화면, 또는 내 책상 패널(무대 옆에 선다 — 커지는 움직임이 없어 from 은 늘 null),
 * 또는 책상 하나의 창(spot — 낙서 · 쪽지 · 책상 위 물건. person 은 그 책상의 주인). from 은 그것이 화면에 보이던 자리(거기서부터 커진다).
 */
type OfficeOpen =
  | { type: 'habitat'; from: null; stand?: string; viewer: string }
  | { type:'records'; from:null }
  | { type: 'cat'; from: null }
  | { type: 'board'; board: OfficeBoardTarget; from: OfficeScreenRect | null }
  | { type: 'desk'; from: OfficeScreenRect | null }
  | { type: 'mydesk'; from: null }
  | { type: 'spot'; person: string; from: null };

/** 옆 패널. 한 번에 하나만 열린다(내 책상은 무대가 입력을 멈추므로 open 쪽에 있다 — 그것과도 함께 열리지 않는다). */
type OfficeSide = 'view' | 'char' | 'together' | 'chat' | 'options';

const noStore = () => () => undefined;
const nothing = () => null;
const windowShown = () => readBackgroundActivityState().visible;
const NOBODY: ReadonlyMap<string, OfficeScenePerson> = new Map();
/** 이만큼 지나도 열리지 않으면 '불러오는 중'을 보인다(바로 열리는 사무실에서 깜빡이지 않게). */
const SLOW_MS = 300;
const NOTICE_LOADING: OfficeNoticeState = { status: 'loading', notes: [], problem: '', message: '' };
const noNotice = () => NOTICE_LOADING;
// 아래 안내 줄: 지금 할 수 있는 것만, 한 줄로(창 너비 1000까지 오른쪽의 바로 여는 단추와 나란히 놓여도 잘리지 않는 길이 — 더 좁으면
// 뒤에서부터 말줄임이라, 걷기와 달리기를 앞에 둔다). 방향키로도 걷지만 자리가 모자라 화면 읽기 글(무대의 aria-label)에만 적는다.
// 방구(G)와 보드(1~3)는 바로 옆에 단추가 있고, 창문 · 문 · 앉기는 가까이 가면 F 줄이 알려 준다 — 여기에 다시 적지 않는다.
const WALK_HINT = 'WASD로 걷기 · Shift로 달리기 · 바닥을 눌러 이동 · Q · E로 돌려 보기';
const TERRACE_WALK_HINT = 'WASD로 걷기 · 휠로 최대 확대 후 한 칸 더 올리면 1인칭';
const FIRST_PERSON_HINT = 'WASD 이동 · 우클릭 드래그나 Q/E로 둘러보기 · 휠 내리기 또는 Esc로 복귀';
/** 같이 있기가 켜져 있을 때만 위의 줄 뒤에 붙는다. */
const TALK_HINT = ' · Enter로 채팅 · 겹친 사람은 Alt+클릭';
/**
 * 점프(Space)는 줄의 맨 끝이다 — 같이 있기가 켜져 있으면 채팅 안내의 뒤. 창이 좁으면 뒤에서부터 말줄임이라 이것이 가장 먼저 잘리고, 채팅 ·
 * 겹친 사람 안내를 밀어내지 않는다(화면 읽기 글에는 늘 적혀 있다).
 */
const JUMP_HINT = ' · Space로 점프';
const WALK_LABEL = 'WASD나 방향키로 걷고, 바닥을 누르면 그 자리로 갑니다. 보드 앞에서 F를 누르거나 보드를 누르면 열립니다. 내 자리에 앉아 F를 누르면 내 자리 화면이 열립니다. 창문과 테라스 문은 앞에서 F를 누르거나 눌러서 여닫습니다.';
const STAGE_KEYS_LABEL = '숫자키 1부터 3으로 화이트보드 · 공지 게시판 · 일정표를 바로 엽니다. Q와 E로 보는 방향을 돌립니다. G를 누르면 방구를 뀝니다. C를 누르면 담배를 피우고, 한 번 더 누르면 끕니다. L을 누르면 라이터를 켜고, 방구가 짙은 곳에서 켜면 방구에 불이 붙습니다. H를 누르면 만들어 둔 모자나 후드를 쓰고 벗고, Alt+1부터 9로 만들어 둔 표정을 짓습니다. Alt+0은 기본 표정입니다.';
const FIRST_PERSON_LABEL = '테라스 1인칭 시점입니다. WASD나 방향키로 걷고, 마우스 오른쪽 버튼을 누른 채 움직여 둘러봅니다. 휠을 아래로 굴리거나 Esc를 누르면 돌아옵니다. 실내로 들어가면 3인칭으로 바뀝니다.';
/** 같은 때에 화면 읽기 글 뒤에 붙는다. */
const PEOPLE_LABEL = ' 일하는 동료 옆에서 F를 누르면 의자를 끌고, 다시 F를 누르면 앞으로 밉니다. 벤치프레스로 힘을 키우면 더 멀리 밀고, 부딪힌 동료와 의자도 밀려납니다. 돌아가기 전 가까이서 F를 누르면 다시 잡습니다. Esc로 끌기를 취소합니다. 앉아 있는 동료는 눌러서 인사합니다. 서 있는 동료 앞에서 F를 누르면 인사하거나 손을 잡거나 들어 올립니다.';
/** 내 캐릭터 패널이 열려 있을 때의 아래 줄 — 보고 있는 탭에 맞춘다(패널의 onTab, 패널이 열릴 때는 늘 '그림 · 옷장'). */
const CHAR_HINTS: Readonly<Record<OfficeCharTab, string>> = {
  draw: '그림판에 그리면 사무실의 내 캐릭터가 바로 바뀝니다',
  animate: '켜 둔 동작은 Ctrl+1~4로 합니다. 앉아 있으면 앉아서 하는 것이 나옵니다',
  wear: '사무실에서 Alt+숫자로 표정을 짓고, H로 모자를 쓰고 벗습니다',
  eyes: "'마우스 시선 사용'을 켜면 서 있을 때 눈동자가 마우스를 따라갑니다",
};
/** 창으로 돌아왔을 때 벽의 화이트보드를 다시 읽는 가장 짧은 간격. */
const BOARD_REREAD_MS = 60_000;
const NOTICE_MS = 4000;
/** 시점을 바꾼 뒤 이만큼 더 바꾸지 않으면 저장한다(막대를 끄는 동안 눈금마다 쓰지 않게). */
const VIEW_SAVE_MS = 400;
/** 이 실행에서 마지막으로 본 시점. 사무실에 다시 들어올 때, 설정을 읽기 전의 첫 장부터 그 시점으로 그린다. */
let viewAngleKept: OfficeViewAngle | null = null;
/** 이 실행에서 마지막으로 본 방향(오른쪽으로 90도씩 돌린 횟수). */
let viewTurnKept: OfficeTurn | null = null;
/** 이 실행에서 마지막으로 본 거리(기본에서 가까이 + · 멀리 - 간 단계). */
let viewNearKept: number | null = null;
/** 이 실행에서 사무실이 팀 일정을 받아 둔 계정(domain/officeCalendar.ts 의 officeCalendarNeedsLoad). */
let calendarPrimedFor: string | null = null;

const Habitat = lazy(() => import('../habitat/Habitat'));

export default function OfficeView() {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<OfficeStage | null>(null);
  const { reduce } = useMotionPref();
  const reduceRef = useRef(reduce);
  reduceRef.current = reduce;
  const currentUser = useAuthStore((state) => state.currentUser);
  const userId = currentUser?.id ?? '';
  const canEdit = canEditOffice(currentUser);
  const [activeStage,setActiveStage] = useState<OfficeStage|null>(null);
  const [aquariumVisible, setAquariumVisible] = useState(false);
  // 사무실 불(v1.172.0)의 지금 — 무대가 알린다(onLights).
  const [lights, setLights] = useState<OfficeLightsState | null>(null);
  const [club,setClub] = useState(false);
  // 게임방 대기실을 접어 두고 사무실을 돌아다니며 기다리는 중(파티 구함 — v1.170.0, 한솔 결정 13). 게임방(ClubHost)은 그대로 붙어 있다.
  const [clubFolded,setClubFolded] = useState(false);
  const [joinInvite,setJoinInvite] = useState<ClubInvite>();
  const clearInvite = useCallback(()=>setJoinInvite(undefined),[]);
  const clubWatch = useRef<ReturnType<typeof watchClubPlayers> | null>(null);
  const clubLabels = useRef<ReadonlyMap<string,string>>(new Map());
  // 미친놈들 아케이드의 열린 방들. 머리 위의 표시는 다른 게임의 것과 합쳐 무대에 알린다(showClub).
  const { list: crazies, ask: askCrazies } = useCrazyRooms(activeStage !== null);
  const craziesRef = useRef(crazies);
  craziesRef.current = crazies;
  const showClub = useRef<() => void>(() => undefined);
  const updateClubRoom = useCallback((room?:ClubRoom)=>clubWatch.current?.update(room),[]);
  const [photo,setPhoto] = useState(false);
  const [firstPerson, setFirstPerson] = useState(false);
  const [lookout, setLookout] = useState<{ stage: OfficeStage; room: number } | null>(null);
  const [store, setStore] = useState<OfficeDecoStore | null>(null);
  const [art, setArt] = useState<OfficeArtStore | null>(null);
  // 손님이 직접 그린 그림을 놓는 동안의 꾸미기 상자(v1.164.0 — useOfficeGuestDeco.tsx). 그동안의 꾸미기 상태는 이 상자에서 읽는다.
  const [guestEdit, setGuestEdit] = useState<OfficeGuestEdit | null>(null);
  // 내 책상에 내가 해 둔 것(소품과 모니터 수). 꾸미기 권한과 따로다 — 사무실에 들어온 사람이면 누구나 자기 책상을 고친다.
  const [desk, setDesk] = useState<OfficeDeskStore | null>(null);
  const [note, setNote] = useState('');
  const [artNote, setArtNote] = useState('');
  const [side, setSide] = useState<OfficeSide | null>(null);
  const [prompt, setPrompt] = useState('');
  const [problem, setProblem] = useState<OfficeProblem>('none');
  const [attempt, setAttempt] = useState(0);
  // 같이 있기: 서버가 준 출입의 답(없으면 혼자 쓰는 사무실), 함께 보는 사무실과 맞추는 줄, 팀원 목록(이름은 늘 여기서).
  const showStreetCredit = useSyncExternalStore(subscribeOfficeRenderSettings, terraceStreetStudy);
  const grant = useSyncExternalStore(subscribeOfficeGrant, getOfficeGrant);
  const access = grant && grant.userId === userId ? grant.access : null;
  const accessRef = useRef(access);
  accessRef.current = access;
  const users = useAuthStore((state) => state.users);
  const usersRef = useRef(users);
  usersRef.current = users;
  const openedRef = useRef<OfficeOpened | null>(null);
  const [sync, setSync] = useState<OfficeSceneSync | null>(null);
  /** 남의 움직임과 채팅(아래에서 세운다). 여는 일이 아래의 effect 보다 먼저 시작하므로 ref 로 본다. */
  const liveRef = useRef<OfficeLive | null>(null);
  const together = useSyncExternalStore(sync ? sync.subscribe : noStore, sync ? sync.getState : nothing);
  /** 여는 일이 오래 걸린다 / 손님이 사무실을 받지 못했다 / 다시 여는 횟수. */
  const [slow, setSlow] = useState(false);
  const [missed, setMissed] = useState(false);
  const [reopen, setReopen] = useState(0);
  /** 마지막 출입 물음이 안 된 까닭('같이 있기' 패널이 보인다). */
  const [why, setWhy] = useState<OfficeWhy | null>(null);
  /** 이 창이 보이는가(최소화 · 가려짐이면 거짓). */
  const shown = useSyncExternalStore(subscribeBackgroundActivity, windowShown);
  const [open, setOpen] = useState<OfficeOpen | null>(null);
  const habitat = open?.type === 'habitat' && open.viewer === userId ? open : null;
  const tankPreview = isExplicitPlaygroundPreviewMode();
  const tankChoice = useMemo(() => {
    const option = tankPreference(userId, tankPreview);
    return { ...option, initial: option.read() };
  }, [userId, tankPreview]);
  const [tankMode, setTankMode] = useState<{ key: string; team: boolean }>();
  const tankTeam = tankMode?.key === tankChoice.key ? tankMode.team : tankChoice.initial;
  const selectTank = (team: boolean) => {
    setTankMode({ key: tankChoice.key, team });
    tankChoice.write(team);
  };
  const tankFeed = useMemo(() => officeTankFeed(userId, tankPreview, tankTeam), [userId, tankPreview, tankTeam]);
  const tankAllowed = !!userId && (tankPreview || !tankTeam || !!access?.allowed);
  const [trial, setTrial] = useState<TitleTrial | null>(null);
  const badge = useSyncExternalStore(subscribeOfficeRecordBadge, () => readOfficeRecordBadge(userId));
  const settleRecords = useOfficeRecords(userId, shown && !!activeStage && !!access?.allowed && problem === 'none');
  useEffect(() => { setTrial(null); }, [userId]);
  const [notice, setNotice] = useState('');
  // 꾸미기 모드인지와, 방금 한 일을 알리는 한 줄(놓았어요, 여기에는 놓을 수 없어요…).
  const editStore = guestEdit?.deco ?? store;
  const edit = useSyncExternalStore(editStore ? editStore.subscribe : noStore, () => (editStore ? editStore.getState().edit : null));
  const editing = !!edit?.on;
  // 패널(시점 · 내 캐릭터 · 같이 있기 · 채팅 · 옵션)은 꾸미는 동안에는 닫힌다. 한 번에 하나다(side 하나가 정한다).
  const sideShown = !editing && !!store && !!art && problem === 'none' ? side : null;
  const optionsOpen = sideShown === 'options';
  const charOpen = sideShown === 'char', viewOpen = sideShown === 'view', togetherOpen = sideShown === 'together' && canEdit;
  // 내 캐릭터의 액팅(옷마다 한 벌)을 연다(ui/useOfficeActs.ts). 옷장 · 시선 · 기록은 계정과 맞춘다(v1.170.0 — ui/useOfficeKit.ts, 사무실이 보이는 동안만).
  useOfficeActs(userId, art, access, shown, charOpen);
  useOfficeKit(userId, shown ? access : null, charOpen);
  useEffect(() => { if (editing) setSide(null); }, [editing]);
  // 내 책상 패널도 옆 패널이라 한 번에 하나다: 꾸미기를 켜거나 다른 옆 패널을 열면 닫힌다(여는 쪽은 아래의 onOpenMyDesk 가 그것을 닫는다).
  const deskOpen = open?.type === 'mydesk' && !editing && !!store && !!art && !!desk && problem === 'none';
  useEffect(() => {
    if (editing || side) setOpen((before) => (before?.type === 'mydesk' ? null : before));
  }, [editing, side]);

  // 한 줄 알림(그 보드가 벽에 없어요 등). 잠시 뒤에 걷는 안내로 돌아간다.
  const say = useCallback((text: string) => setNotice(text), []);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // 사무실을 연다(officeOpening.ts): 주인은 이 PC 의 파일로 바로, 손님은 함께 보는 사무실을 받은 뒤에. 계정이 바뀌면 다시 연다.
  useEffect(() => {
    let alive = true, mine: OfficeOpened | null = null;
    setStore(null);
    setArt(null);
    setDesk(null);
    setSync(null);
    setGuestEdit(null);
    setSide(null);
    setOpen(null);
    setSlow(false);
    setMissed(false);
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    void openOffice({
      bridge: window.electronAPI, me: userId, owner: canEdit, canEdit, access: accessRef.current, onNote: setNote, onArtNote: setArtNote,
      // 다른 사람들과 먼저 이어지고(최대 1.5초) 맞춘다: 그사이에 온 말과 배치의 신호를 놓치지 않는다. 주인은 이것을 기다리지 않고 열린다.
      // (한 박자 늦춘다: 출입의 답이 늦게 와 그때 맞추기 시작하면, 같은 답이 useOfficeLive 에 닿은 뒤에 물어야 한다.)
      beforeSync: async () => { await null; return alive ? liveRef.current?.joined() : undefined; },
      onChat: (page) => { if (alive) liveRef.current?.receiveChat(page); },
    }).then((opened) => {
      if (!alive) { opened.dispose(); return; }
      mine = opened;
      window.clearTimeout(timer);
      setSlow(false);
      if (opened.failed) { setMissed(true); return; }
      openedRef.current = opened;
      setNote(opened.note);
      setArtNote(opened.artNote);
      setArt(opened.art);
      // 꾸미기에서 직접 고른 색(가구 · 벽 · 바닥 · 무늬)은 그림 파일의 '내 색'에 모은다: 도트 편집기와 한 벌이고, 껐다 켜도 남는다.
      opened.deco.setRecent({ list: () => opened.art.getState().colors, remember: (hex) => opened.art.rememberColor(hex) });
      setDesk(opened.desk);
      setStore(opened.deco);
      setSync(opened.join(accessRef.current));
    });
    return () => { alive = false; window.clearTimeout(timer); openedRef.current = null; mine?.dispose(); };
  }, [userId, canEdit, reopen]);
  // 출입의 답이 사무실을 연 뒤에 왔다: 그때 함께 보는 사무실과 맞추기 시작한다(주인만 — 손님은 답이 있어야 들어온다).
  useEffect(() => {
    const made = openedRef.current?.join(access);
    if (made) setSync(made);
  }, [access]);
  // 도트 편집기에서 새 색으로 그리면 '내 색'이 는다: 꾸미기의 최근에 쓴 색도 따라온다.
  useEffect(() => (store && art ? art.subscribe(() => store.syncRecent()) : undefined), [store, art]);

  // ── 이 PC 의 설정: 화이트보드 바탕색(흰 종이가 기본 — 설정에서 직접 고른 색이 있으면 그 색)과 '사무실을 열면 내 자리 화면부터'. ──
  const [whiteboardBg, setWhiteboardBg] = useState(OFFICE_WHITEBOARD_PAPER);
  const [startAtDesk, setStartAtDesk] = useState(false);
  const [prefsReady, setPrefsReady] = useState(false);
  /** 공지 게시판을 마지막으로 열어 본 때의 가장 새 메모 시각(이 계정). 본 적이 없으면 null. */
  const [notesSeen, setNotesSeen] = useState<string | null>(null);
  /** 내 책상의 쪽지를 마지막으로 본 때(이 계정). 본 적이 없으면 null. 설정에서 읽은 값이고, 그 뒤에 본 것은 useOfficeSpot 이 쥔다. */
  const [spotSeen, setSpotSeen] = useState<string | null>(null);
  /** 들어올 때 설정 파일이 읽혔는가. 읽혔던 파일이 나중에 읽히지 않으면(잠깐의 읽기 실패) 스스로 덮어쓰지 않는다. */
  const prefsExisted = useRef(false);
  const startedRef = useRef(false);
  /** 꾸미기 패널의 크기('크게 보기'와 그때의 폭 — ui/OfficePanelSize.tsx). 이 PC 에 기억한다. 직접 바꾼 뒤에는 늦게 읽힌 설정으로 덮지 않는다. */
  const [decoSize, setDecoSize] = useState<OfficePanelSize>(OFFICE_PANEL_SIZE_DEFAULT);
  const decoSizeTouched = useRef(false);
  /** 내 캐릭터 패널의 크기 — 꾸미기와 같은 부품 · 같은 길로 이 PC 에 기억한다(설정의 칸은 officePanelSize.char). */
  const [charSize, setCharSize] = useState<OfficePanelSize>(() => officePanelSizeFromPrefs(null, 'char'));
  const charSizeTouched = useRef(false);
  /** 내 캐릭터 패널이 보고 있는 탭(아래 안내 줄만 쓴다). 패널이 닫히면 '그림 · 옷장'으로 돌아간다 — 패널도 늘 그 탭으로 열린다. */
  const [charTab, setCharTab] = useState<OfficeCharTab>('draw');
  /** '자리 이름 보기': 걸어 다니는 동안에도 의자 위에 이름표를 보일지(꾸미는 동안에는 늘 보인다). 이 PC 에 기억한다. */
  const [seatNames, setSeatNames] = useState(false);
  /** 장난을 받는지('장난 받지 않기'의 반대). 계정마다 이 PC 에 기억한다. */
  const [playPreference, setPlays] = useState(true);
  // 수조 안에서는 이번 접속의 장난만 막는다. 계정과 기기에 맞추는 playsRef는 원래 설정을 유지한다.
  const plays = playPreference && !habitat;
  /** 이번에 들어와서 '자리 이름 보기'를 직접 바꿨는가. 바꿨으면 늦게 읽힌 설정으로 덮지 않는다. */
  const seatNamesTouched = useRef(false);
  // 시점(기울기와 원근). 설정을 읽기 전에는 이 실행에서 마지막으로 본 시점, 그것도 없으면 기본 시점이다.
  const [viewAngle, setViewAngle] = useState<OfficeViewAngle>(() => viewAngleKept ?? OFFICE_VIEW_DEFAULT);
  const viewAngleRef = useRef(viewAngle);
  viewAngleRef.current = viewAngle;
  // 보는 방향(90도씩 네 방향). 시점과 함께 이 PC 에 기억한다.
  const [viewTurn, setViewTurn] = useState<OfficeTurn>(() => viewTurnKept ?? 0);
  const viewTurnRef = useRef(viewTurn);
  viewTurnRef.current = viewTurn;
  // 거리(기본에서 가까이 + · 멀리 - 간 단계). 시점 · 방향과 함께 이 PC 에 기억한다.
  const [viewNear, setViewNear] = useState(() => viewNearKept ?? 0);
  const viewNearRef = useRef(viewNear);
  viewNearRef.current = viewNear;
  // 이 화면에서 실제로 먹는 거리(무대가 알린다 — 고른 거리가 갈 수 있는 끝을 넘으면 그 끝). 시점 패널에 적는 글만 이것을 쓴다.
  const [viewNearShown, setViewNearShown] = useState(viewNear);
  /** 아직 저장하지 않은 시점(과 방향 · 거리)과, 그것을 저장할 때를 기다리는 타이머. */
  const viewUnsaved = useRef<(OfficeViewAngle & { turn: OfficeTurn; near: number }) | null>(null);
  const viewTimer = useRef<number | null>(null);
  useEffect(() => {
    let alive = true;
    startedRef.current = false;
    setPrefsReady(false);
    setNotesSeen(null);
    setSpotSeen(null);
    setPlays(true);
    void loadPreferences().then((prefs) => {
      if (!alive) return;
      prefsExisted.current = prefs !== null;
      setWhiteboardBg(officeWhiteboardPaper(prefs?.whiteboardBgColor));
      setStartAtDesk(prefs?.officeStartAtDesk === true);
      const seen = userId ? prefs?.officeNotesSeen?.[userId] : undefined;
      setNotesSeen(typeof seen === 'string' ? seen : null);
      const spotAt = userId ? prefs?.officeSpotSeen?.[userId] : undefined;
      setSpotSeen(typeof spotAt === 'string' ? spotAt : null);
      setPlays(!officeNoPlayFromPrefs(prefs, userId));
      if (!decoSizeTouched.current) setDecoSize(officePanelSizeFromPrefs(prefs));
      if (!charSizeTouched.current) setCharSize(officePanelSizeFromPrefs(prefs, 'char'));
      // 고른 적이 없으면 주인은 끔, 손님은 켬이다(어느 자리가 누구 것인지 바로 보이게).
      if (!seatNamesTouched.current) setSeatNames(officeSeatNamesShown(prefs, canEdit));
      // 고른 시점. 모양이 틀린 값은 기본 시점으로 읽는다. 읽는 사이에 벌써 시점을 바꿨으면(저장을 기다리는 중) 그 값을 두고,
      // 설정 파일이 읽히지 않은 날에는 이 실행에서 보던 시점을 둔다.
      if (!viewUnsaved.current && (prefs || !viewAngleKept)) {
        const angle = officeViewFromPrefs(prefs);
        viewAngleKept = angle;
        setViewAngle(angle);
        stageRef.current?.setViewAngle(angle, true);
        const turn = officeTurnFromPrefs(prefs);
        viewTurnKept = turn;
        setViewTurn(turn);
        stageRef.current?.setViewTurn(turn, true);
        const near = officeNearFromPrefs(prefs);
        viewNearKept = near;
        setViewNear(near);
        stageRef.current?.setViewNear(near, true);
      }
      setPrefsReady(true);
    });
    return () => { alive = false; };
  }, [userId, canEdit]);
  const changeStartAtDesk = useCallback((next: boolean) => {
    setStartAtDesk(next);
    // 시점 · 자리 이름과 같은 길로 적는다(있던 설정 파일이 이번에 읽히지 않으면 적지 않는다 — 이 값만 든 설정으로 덮어쓰면 다른 개인
    // 설정이 모두 사라진다). 쓰지 못하면 되돌리고 알린다.
    void saveOfficeStartAtDesk({ load: loadPreferences, save: savePreferences }, next, prefsExisted.current).then((ok) => {
      // 처음 쓴 PC 라면 이제 파일이 있다.
      if (ok) { prefsExisted.current = true; return; }
      setStartAtDesk(!next);
      say('설정을 저장하지 못했어요.');
    });
  }, [say]);
  /** 꾸미기 패널의 크기를 바꿨다(단추 · 손잡이를 끌고 놓음 — 끄는 동안에는 오지 않는다): 화면이 먼저 따라오고, 이 PC 에 한 번 적는다. */
  const changeDecoSize = useCallback((next: OfficePanelSize) => {
    decoSizeTouched.current = true;
    setDecoSize(next);
    // 시점 · 자리 이름과 같은 길로 적는다(있던 설정 파일이 이번에 읽히지 않으면 적지 않는다). 쓰지 못하면 알린다 — 보이는 것은 그대로 둔다.
    void saveOfficePanelSize({ load: loadPreferences, save: savePreferences }, 'deco', next, prefsExisted.current).then((ok) => {
      if (ok) prefsExisted.current = true;
      else say('패널 크기를 저장하지 못했어요. 다음에 열면 예전 크기로 보여요.');
    });
  }, [say]);
  /** 내 캐릭터 패널의 크기를 바꿨다: 꾸미기 패널과 같다(화면이 먼저 따라오고, 이 PC 에 한 번 적는다). */
  const changeCharSize = useCallback((next: OfficePanelSize) => {
    charSizeTouched.current = true;
    setCharSize(next);
    void saveOfficePanelSize({ load: loadPreferences, save: savePreferences }, 'char', next, prefsExisted.current).then((ok) => {
      if (ok) prefsExisted.current = true;
      else say('패널 크기를 저장하지 못했어요. 다음에 열면 예전 크기로 보여요.');
    });
  }, [say]);
  useEffect(() => { if (!charOpen) setCharTab('draw'); }, [charOpen]);
  /**
   * '장난 받지 않기'(오늘 채팅 패널의 맨 아래 · 켜 둔 동안 위쪽 단추 줄의 표시)를 바꿨다. 계정마다 이 PC 에 적는다 — 쓰지 못하면 알리고, 지금 고른 것은
   * 그대로 둔다. told 가 아니면(사람이 바꿨다) 계정에도 적는다(v1.170.0 — 사무실을 안 보고 앱만 켠 동안에도 남의 화면이 알게). 계정에 적지 못한 것은
   * 알리지 않는다: 사무실을 보는 동안의 표시와 이 PC 의 설정은 그대로다(앞 버전과 같다).
   */
  const changePlays = useCallback((next: boolean, told = false) => {
    setPlays(next);
    if (!told) void sync?.setNoPrank(!next);
    if (!userId) return;
    void saveOfficeNoPlay({ load: loadPreferences, save: savePreferences }, userId, !next, prefsExisted.current).then((ok) => {
      if (ok) prefsExisted.current = true;
      else say('설정을 저장하지 못했어요. 다음에 열면 예전대로 보여요.');
    });
  }, [say, userId, sync]);
  const changeSeatNames = useCallback((next: boolean) => {
    seatNamesTouched.current = true;
    setSeatNames(next);
    // 시점과 같은 길로 적는다(있던 설정 파일이 이번에 읽히지 않으면 적지 않는다). 쓰지 못하면 알린다 — 보이는 것은 그대로 둔다.
    void saveOfficeSeatNames({ load: loadPreferences, save: savePreferences }, next, prefsExisted.current).then((ok) => {
      if (ok) prefsExisted.current = true;
      else say('설정을 저장하지 못했어요. 다음에 열면 예전대로 보여요.');
    });
  }, [say]);
  const saveViewAngle = useCallback(() => {
    if (viewTimer.current !== null) { window.clearTimeout(viewTimer.current); viewTimer.current = null; }
    const next = viewUnsaved.current;
    viewUnsaved.current = null;
    if (!next) return;
    // 설정 파일은 통째로 쓰므로, 지금 적힌 것을 읽어 이 값만 바꿔 쓴다(있던 파일이 이번에 읽히지 않으면 적지 않는다 — 다른 설정을
    // 지우지 않게). 쓰지 못하면 알린다 — 보고 있는 시점은 그대로 둔다(한참 맞춘 화면을 되돌리면 더 헷갈린다).
    void saveOfficeView({ load: loadPreferences, save: savePreferences }, next, prefsExisted.current).then((ok) => {
      // 처음 쓴 PC 라면 이제 파일이 있다.
      if (ok) prefsExisted.current = true;
      if (!ok) say('시점을 저장하지 못했어요. 다음에 열면 예전 시점으로 보여요.');
    });
  }, [say]);
  /** 시점을 바꾼다: 화면이 먼저 따라오고(instant 면 바로, 아니면 부드럽게), 저장은 손을 멈춘 뒤에 한 번 한다. */
  const changeViewAngle = useCallback((next: OfficeViewAngle, instant: boolean) => {
    viewAngleKept = next;
    setViewAngle(next);
    stageRef.current?.setViewAngle(next, instant);
    // (방향은 이 실행에서 마지막으로 고른 값으로: '처음으로'는 시점과 방향을 잇달아 바꾼다 — 그 사이에 화면은 아직 다시 그려지지 않았다.)
    viewUnsaved.current = { ...next, turn: viewTurnKept ?? viewTurnRef.current, near: viewNearKept ?? viewNearRef.current };
    if (viewTimer.current !== null) window.clearTimeout(viewTimer.current);
    viewTimer.current = window.setTimeout(saveViewAngle, VIEW_SAVE_MS);
  }, [saveViewAngle]);
  /** 보는 방향이 바뀌었다(키로 돌리면 무대가 알린다): 패널의 표시가 따라가고, 저장은 시점과 함께 손을 멈춘 뒤에 한 번 한다. */
  const keepViewTurn = useCallback((next: OfficeTurn) => {
    viewTurnKept = next;
    setViewTurn(next);
    viewUnsaved.current = { ...(viewAngleKept ?? viewAngleRef.current), turn: next, near: viewNearKept ?? viewNearRef.current };
    if (viewTimer.current !== null) window.clearTimeout(viewTimer.current);
    viewTimer.current = window.setTimeout(saveViewAngle, VIEW_SAVE_MS);
  }, [saveViewAngle]);
  /** 패널의 단추로 보는 방향을 돌린다. */
  const changeViewTurn = useCallback((next: OfficeTurn) => {
    stageRef.current?.setViewTurn(next);
    keepViewTurn(next);
  }, [keepViewTurn]);
  /**
   * 마우스로 시점을 바꿨다(무대가 알린다 — 오른쪽 단추로 끌기 · 휠 · 패널의 거리 단추): 패널의 표시가 바로 따라가고, 저장은 시점과
   * 같은 길로 한 번 한다. 끄는 동안(held)에는 적지 않고, 손을 뗀 뒤(휠은 굴리기를 멈춘 뒤) VIEW_SAVE_MS 가 지나면 적는다.
   */
  const keepViewMouse = useCallback((angle: OfficeViewAngle, turn: OfficeTurn, near: number, held: boolean) => {
    viewAngleKept = angle;
    setViewAngle(angle);
    viewTurnKept = turn;
    setViewTurn(turn);
    viewNearKept = near;
    setViewNear(near);
    viewUnsaved.current = { ...angle, turn, near };
    if (viewTimer.current !== null) { window.clearTimeout(viewTimer.current); viewTimer.current = null; }
    if (!held) viewTimer.current = window.setTimeout(saveViewAngle, VIEW_SAVE_MS);
  }, [saveViewAngle]);
  /** 시점 패널의 거리 단추: 휠 한 칸과 같은 길이다(무대가 옮기고 keepViewMouse 로 알려 온다). */
  const stepViewNear = useCallback((step: -1 | 1) => stageRef.current?.nearBy(step), []);
  /** 시점을 처음으로(시점 패널의 '처음으로' · 무대의 가운데 단추가 같은 길이다): 기본 시점으로 부드럽게, 방향과 거리도 처음으로. */
  const resetView = useCallback(() => {
    const angle = viewAngleKept ?? viewAngleRef.current, turn = viewTurnKept ?? viewTurnRef.current;
    const back = officeViewReset(angle, turn, viewNearKept ?? viewNearRef.current);
    if (back.angle) changeViewAngle(back.angle, false);
    if (back.turn !== null) changeViewTurn(back.turn);
    if (back.near !== null) { stageRef.current?.setViewNear(back.near); keepViewMouse(back.angle ?? angle, back.turn ?? turn, back.near, false); }
  }, [changeViewAngle, changeViewTurn, keepViewMouse]);
  // 사무실을 나갈 때 아직 저장하지 않은 시점이 있으면 기다리지 않고 저장한다.
  useEffect(() => saveViewAngle, [saveViewAngle]);
  /** 막대를 마우스로 끌고 놓으면 포커스를 무대로 돌려준다(바로 WASD 로 걸을 수 있게). */
  const focusStage = useCallback(() => hostRef.current?.focus({ preventScroll: true }), []);
  /** 지금의 옆 패널을 키보드로 열었는가. */
  const openedByKeys = useRef(false);
  /** 무대 위의 단추를 눌렀다: 마우스면(detail 이 0 보다 크다) 포커스를 무대로 돌려주고, 무엇으로 눌렀는지를 적어 둔다. */
  const pressed = useCallback((event: { detail: number }) => {
    openedByKeys.current = event.detail === 0;
    if (event.detail > 0) focusStage();
  }, [focusStage]);
  /**
   * 옆 패널을 닫을 때의 포커스. **키보드로 열었으면** 그것을 연 단추로 돌려준다 — 키보드로 쓰는 사람이 Tab 을 문서의 처음부터 다시 돌지 않게.
   * 단추는 키의 주인이 아니라서(domain/officeInput.ts 의 officeKeyOwner) 거기서도 바로 WASD 로 걷는다. 마우스로 열었거나 단추가 없으면 무대로
   * (단추에 남은 포커스로 Enter 를 누르면 말하기 대신 그 단추가 눌린다).
   */
  const focusOpener = useCallback((panel: OfficeSide | 'mydesk') => {
    if (!openedByKeys.current) { focusStage(); return; }
    const opener = hostRef.current?.parentElement?.querySelector<HTMLElement>(`.office-${panel}-toggle`);
    if (opener) opener.focus({ preventScroll: true }); else focusStage();
  }, [focusStage]);
  const closeSide = useCallback((panel: OfficeSide) => { setSide((before) => (before === panel ? null : before)); focusOpener(panel); }, [focusOpener]);
  const closeOptions = useCallback(() => closeSide('options'), [closeSide]);
  const closeView = useCallback(() => closeSide('view'), [closeSide]);
  const closeChar = useCallback(() => closeSide('char'), [closeSide]);
  const closeTogether = useCallback(() => closeSide('together'), [closeSide]);

  // ── 같이 있기: 출입을 다시 묻기, 맞추는 줄에 알리기, 다른 사람들을 무대에 넘기기. 되풀이하는 타이머는 없다. ──
  /** 받은 출입의 답을 넣는다. 닫힌 답은 넣지 않는다 — 그것은 메인이 알려 오고, 화면을 닫는 일과 그 알림은 useOfficeAccess.ts 가 한다. */
  const takeAccess = useCallback((next: OfficeAccess) => {
    setWhy(next.offline ? 'offline' : null);
    if (next.allowed) setOfficeGrant({ userId, access: next });
  }, [userId]);
  /** 출입을 서버에 다시 묻는다. 서버에 닿았으면 참. */
  const askAccess = useCallback(async (): Promise<boolean> => {
    const answer = await Promise.resolve(window.electronAPI?.officeAccessGet?.(true)).catch(() => null);
    if (useAuthStore.getState().currentUser?.id !== userId) return true;
    if (!answer?.ok) { setWhy(answer?.why ?? 'offline'); return !!answer && answer.why !== 'offline'; }
    takeAccess(answer.value);
    return !answer.value.offline;
  }, [userId, takeAccess]);
  // 메인이 스스로 다시 이어져 새 답을 알려 왔으면 앞의 까닭은 지난 일이다.
  useEffect(() => { if (access && !access.offline) setWhy(null); }, [access]);
  useEffect(() => { if (togetherOpen) void askAccess(); }, [togetherOpen, askAccess]);
  /** 명단이나 켜고 끄기를 바꾼다. 성공한 답은 바로 넣는다. */
  const changeAccess = useCallback(async (send: () => Promise<OfficeAnswer<OfficeAccess>> | undefined): Promise<OfficeAnswer<OfficeAccess>> => {
    const answer = await send() ?? { ok: false as const, why: 'not-ready' as const, message: '' };
    if (answer.ok) takeAccess(answer.value);
    return answer;
  }, [takeAccess]);
  const changeViewer = useCallback((id: string, on: boolean) => changeAccess(() => window.electronAPI?.officeAccessSetViewer?.(id, on)), [changeAccess]);
  const changeLive = useCallback((on: boolean) => changeAccess(() => window.electronAPI?.officeAccessSetLive?.(on)), [changeAccess]);
  /** 다시 이어졌거나 창으로 돌아왔다: 그사이 바뀐 것을 한 번 받는다. 받지 못해 열지 못한 사무실은 다시 연다. */
  const catchUp = useCallback(() => { if (missed) setReopen((n) => n + 1); else sync?.signal(); }, [missed, sync]);
  const askAgain = useCallback(async () => {
    const reached = await askAccess();
    if (reached) catchUp();
    return reached;
  }, [askAccess, catchUp]);
  // 끊긴 동안: 사무실을 보고 있으면 30초 · 2분 · 10분 뒤에 한 번씩만 다시 묻는다. 창이 가려지거나 떠나면 멈추고, 돌아오면 처음부터 센다.
  const offline = !!access?.offline;
  const askAgainRef = useRef(askAgain);
  askAgainRef.current = askAgain;
  useEffect(() => (offline && shown ? reaskOffice(() => askAgainRef.current()) : undefined), [offline, shown]);
  // 다른 곳에서 바뀐 것은 창으로 돌아왔을 때도 받는다(1분에 한 번까지 — 화이트보드와 같은 규칙). 보고 있는 동안의 신호는 useOfficeLive 가 전한다.
  const backAt = useRef(Date.now());
  useEffect(() => {
    const onFocus = () => {
      if (Date.now() - backAt.current < BOARD_REREAD_MS) return;
      backAt.current = Date.now();
      if (offline) void askAgain(); else catchUp();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [offline, askAgain, catchUp]);
  // 모으던 것을 바로 보내는 때: 창이 가려졌을 때, 내 책상 · 내 캐릭터 패널을 닫았을 때, 꾸미기를 끝냈을 때(미뤄 둔 판정도 그때 한다),
  // 앱을 끌 때(트레이 '종료' · '지금 업데이트' — 메인이 최대 3초 기다려 준다). 패널을 열 때에도 부르지만 모으던 것이 없으면 아무 일도 없다.
  useEffect(() => { void sync?.flush(); }, [shown, deskOpen, charOpen, sync]);
  // '내 책상' 창이 열려 있는 동안 옮긴 것은 모아 보낸다: 저장 한 번에 그림까지 통째로 보는 사람 모두에게 내려간다. 닫으면 바로 위의 줄이 보낸다.
  useEffect(() => { sync?.deskOpen(deskOpen); }, [deskOpen, sync]);
  // 소품을 그리는 동안에는 이 PC 에만 저장하고, 그리기를 마치면 보낸다.
  const holdDesk = useCallback((on: boolean) => sync?.holdDesk(on), [sync]);
  useEffect(() => window.electronAPI?.onBeforeQuitFlush?.(() => sync?.flush()), [sync]);
  useEffect(() => { if (!editing) sync?.editingEnded(); }, [editing, sync]);
  // 맞추는 줄이 알릴 것(앱을 업데이트해야 한다 · 다시 로그인해야 한다 …)은 바뀔 때 한 번만 한 줄로 알린다.
  const togetherNote = together?.note ?? '';
  useEffect(() => { if (togetherNote) say(togetherNote); }, [togetherNote, say]);
  /** 무대에 책상을 세울 사람들: 들어올 수 있는 사람 가운데 지금 팀원인 사람(나를 뺀다). */
  const allowedIds = access?.people, people = together?.people ?? NOBODY;
  /** 칭호 전부. null 이면 이 서버에 칭호가 없거나(옛 서버) 같이 있기가 없다 — 칭호의 칸을 아예 보이지 않는다. */
  const titles = together?.titles ?? null, myTitle = titles?.get(userId) ?? null;
  const myTitleRef = useRef(myTitle);
  myTitleRef.current = myTitle;
  const changeTitle = useCallback((id: string, title: OfficeTitle | null) => { void sync?.setTitle(id, title).then((failed) => { if (failed) say(failed); }); }, [sync, say]);
  const canTitle = titles !== null && access?.canSave === true;
  /** 계정에 적힌 '장난 받지 않기'(v1.170.0). null 이면 이 서버에 그 자리가 없다 — 앱만 켠 동료의 설정을 모른다(앞 버전과 같다). */
  const noPrankTold = together?.noPrank ?? null;
  const refusing = useMemo(() => noPrankTold && new Set([...noPrankTold].filter(([, on]) => on).map(([id]) => id)), [noPrankTold]);
  const members = useMemo(() => officeMembersFrom(allowedIds ?? [], users, people, userId, titles, refusing), [allowedIds, users, people, userId, titles, refusing]);
  const membersRef = useRef(members);
  membersRef.current = members;
  const myId = access ? userId : '';
  const myIdRef = useRef(myId);
  myIdRef.current = myId;
  /** 내 책상과 내 캐릭터가 다른 사람에게도 보이는가: 손님이거나, 사무실을 올린 뒤의 주인. */
  const shared = !canEdit || (together?.version ?? 0) > 0;

  // ── 벽의 화이트보드에 그릴 그림: 벽에 붙어 있는 번호들의 파일을 읽는다. 패널에서 저장하면 그 보드만 바꾼다. ──
  const wallItems = useSyncExternalStore(store ? store.subscribe : noStore, () => (store ? store.getState().deco.layout.wallItems : null));
  const numbersKey = useMemo(() => {
    const numbers = new Set<number>();
    for (const item of wallItems ?? []) {
      const n = item.kind === 'whiteboard' ? officeBoardNumber(item.id) : null;
      if (n !== null) numbers.add(n);
    }
    return [...numbers].sort((a, b) => a - b).join(',');
  }, [wallItems]);
  const [whiteboards, setWhiteboards] = useState<ReadonlyMap<number, OfficeWhiteboardPicture | null>>(() => new Map());
  /** 패널에서 저장할 때마다 오른다. 그보다 먼저 시작한 읽기는 버린다(옛 그림으로 덮지 않게). */
  const savedStamp = useRef(0);
  useEffect(() => {
    if (!numbersKey) { setWhiteboards(new Map()); return undefined; }
    let alive = true, last = 0;
    const bridge = window.electronAPI, numbers = numbersKey.split(',').map(Number);
    const read = () => {
      last = Date.now();
      const stamp = savedStamp.current;
      void Promise.all(numbers.map((n) => bridge.officeBoardRead(n).then(
        (data) => [n, officeWhiteboardDataProblem(data) === null ? data as OfficeWhiteboardPicture : null] as const,
        () => [n, null] as const,
      ))).then((entries) => {
        if (!alive) return;
        if (stamp !== savedStamp.current) { read(); return; }
        setWhiteboards(new Map(entries));
      });
    };
    read();
    // 다른 PC 에서 그린 것은 창으로 돌아왔을 때 다시 읽는다(일정 간격으로 훑지 않는다).
    const onFocus = () => { if (Date.now() - last >= BOARD_REREAD_MS) read(); };
    window.addEventListener('focus', onFocus);
    return () => { alive = false; window.removeEventListener('focus', onFocus); };
  }, [numbersKey, userId]);
  const onBoardSaved = useCallback((number: number, data: WhiteboardData) => {
    savedStamp.current += 1;
    setWhiteboards((before) => new Map(before).set(number, data));
  }, []);

  // ── 벽 달력: 팀이 같이 보는 캘린더의 이번 달(읽기 전용). 앱이 이미 받아 둔 일정에서 고른다. 받아 둔 것이 없는 실행(캘린더 화면이나
  //    달력 위젯을 아직 연 적이 없다)에서만 들어올 때 한 번 받는다 — 들어올 때마다, 또는 일정 간격으로 받지 않는다. ──
  const calendars = useCalendarStore((state) => state.calendars);
  const [month, setMonth] = useState<OfficeMonth | null>(null);
  const refreshMonth = useRef<() => void>(() => undefined);
  /** 이번에 사무실에 들어와 일정 받기를 시도한 계정(실패해도 되풀이하지 않는다). */
  const calendarTried = useRef<string | null>(null);
  useEffect(() => {
    let alive = true;
    const refresh = () => {
      const today = officeTodayKey(new Date()), at = officeMonthOf(today);
      if (!at) return;
      void getEvents(officeMonthRange(at.year, at.month)).then((events) => {
        if (!alive) return;
        const next = officeBuildMonth(at.year, at.month, today, officeSharedEvents(events, useCalendarStore.getState().calendars));
        // 달라진 것이 없으면 그대로 둔다(벽의 판을 다시 그리지 않게).
        setMonth((before) => (before && JSON.stringify(before) === JSON.stringify(next) ? before : next));
      }, () => undefined);
    };
    refreshMonth.current = refresh;
    refresh();
    if (userId) {
      void getEvents().then((cached) => {
        const state = { listLoaded: useCalendarStore.getState().loaded, cached: cached.length, primed: calendarPrimedFor === userId, tried: calendarTried.current === userId };
        if (!alive || !officeCalendarNeedsLoad(state)) return undefined;
        calendarTried.current = userId;
        // 받는 동안 캘린더 목록이 바뀌어 이 effect 가 다시 돌 수 있다 — 다 받은 뒤에는 그때의 refresh 로 달력을 다시 짓는다.
        return loadBflowEvents({ broadcast: false }).then((ok) => { if (ok) { calendarPrimedFor = userId; refreshMonth.current(); } });
      }).catch(() => undefined);
    }
    window.addEventListener('bflow:calendar-changed', refresh);
    window.addEventListener('focus', refresh);
    return () => { alive = false; window.removeEventListener('bflow:calendar-changed', refresh); window.removeEventListener('focus', refresh); };
  }, [calendars, userId]);

  // ── 공지 게시판: 서버의 메모지를 쥔 자리를 하나 세운다(사무실에 들어올 때 한 번 읽고, 그 뒤로는 신호가 올 때만). ──
  const userName = currentUser?.name ?? '';
  const [noticeBoard, setNoticeBoard] = useState<OfficeNoticeBoard | null>(null);
  useEffect(() => {
    if (!userId) { setNoticeBoard(null); return undefined; }
    const api = window.electronAPI;
    const made = new OfficeNoticeBoard({
      bridge: {
        list: () => api.officeNotesList(), add: (id, draft, x, y) => api.officeNotesAdd(id, draft, x, y),
        update: (id, version, draft) => api.officeNotesUpdate(id, version, draft), move: (id, x, y) => api.officeNotesMove(id, x, y),
        setPinned: (id, pinned) => api.officeNotesSetPinned(id, pinned), remove: (id) => api.officeNotesDelete(id),
        resize: (id, size) => api.officeNotesResize(id, size),
        onChanged: (callback) => api.onOfficeNotesChanged(callback),
        // 메인의 세션이 다른 사람으로 바뀌면(이 화면의 로그인 사용자보다 먼저 바뀐다) 그때부터 아무것도 보내지 않게 알린다.
        onSessionChanged: (callback) => api.onSessionChanged?.((payload) => {
          const { user } = (payload ?? {}) as { user?: { id?: unknown } | null };
          callback(typeof user?.id === 'string' ? user.id : null);
        }) ?? (() => undefined),
      },
      user: { id: userId, name: userName }, newId: createUuid,
    });
    made.start();
    setNoticeBoard(made);
    return () => { made.dispose(); };
  }, [userId, userName]);
  const noticeState = useSyncExternalStore(noticeBoard ? noticeBoard.subscribe : noStore, noticeBoard ? noticeBoard.getState : noNotice);
  const noticeOpen = open?.type === 'board' && open.board.kind === 'notice';
  // 게시판을 열어 보고 있는 동안에는 붙어 있는 것을 다 본 것으로 친다: 남이 붙인 가장 새 메모의 시각을 이 PC 의 설정에 적어 둔다.
  const latestNote = useMemo(() => officeNotesLatest(noticeState.notes, userId), [noticeState.notes, userId]);
  const notesSeenRef = useRef(notesSeen);
  notesSeenRef.current = notesSeen;
  /** 패널을 연 순간의 '마지막으로 본 때'. 패널은 이것보다 새로운 남의 메모에 '새' 딱지를 단다(열어 둔 동안에는 바뀌지 않는다). */
  const freshSinceRef = useRef<string | null>(null);
  const noticeWasOpen = useRef(false);
  if (noticeOpen && !noticeWasOpen.current) freshSinceRef.current = notesSeen;
  noticeWasOpen.current = noticeOpen;
  useEffect(() => {
    if (!noticeOpen || !prefsReady || !userId || noticeState.status !== 'ready' || !latestNote) return;
    const seen = notesSeenRef.current;
    if (seen && Date.parse(seen) >= Date.parse(latestNote)) return;
    setNotesSeen(latestNote);
    // 설정 파일은 통째로 쓰므로, 지금 적힌 것을 읽어 이 값만 바꿔 쓴다. 쓰지 못해도 알리지 않는다(다음에 열 때 다시 적는다).
    // 사람이 누른 일이 아니라 스스로 적는 값이라, 있던 파일이 이번에 읽히지 않았으면 적지 않는다(다른 설정을 지우지 않게).
    void saveOfficeNotesSeen({ load: loadPreferences, save: savePreferences }, userId, latestNote, prefsExisted.current);
  }, [noticeOpen, prefsReady, userId, noticeState.status, latestNote]);
  const noticeFresh = useMemo(
    () => (prefsReady && !noticeOpen ? officeNotesFreshCount(noticeState.notes, notesSeen, userId) : 0),
    [prefsReady, noticeOpen, noticeState.notes, notesSeen, userId],
  );
  const noticeFace = useMemo<OfficeNoticeFace>(
    () => ({ status: noticeState.status, notes: noticeState.notes, fresh: noticeFresh }),
    [noticeState.status, noticeState.notes, noticeFresh],
  );

  const boards = useMemo<OfficeBoardContent>(() => ({ whiteboards, whiteboardBg, month, notice: noticeFace }), [whiteboards, whiteboardBg, month, noticeFace]);
  const boardsRef = useRef(boards);
  boardsRef.current = boards;
  // 내가 선 방의 공기(화면 위의 표시). 자주 바뀌므로 state 가 아니라 작은 신호에 담아 그 표시만 다시 그린다.
  const airSignal = useMemo(() => createOfficeAirSignal(), []);
  // 사람에게 하는 일의 메뉴(같이 있기). 무대가 열고 닫고 옮긴다.
  const actSignal = useMemo(() => createOfficeActSignal(), []);
  // 내가 담배를 피우는 중인지(담배 단추의 눌린 모습). 무대가 물 때와 끌 때 한 번씩 알린다.
  const [smoking, setSmoking] = useState(false);
  // 지금 있는 방: 무대가 '내가 선 방'이 바뀔 때 알린다. 제목('사무실') 아래에 그 방의 이름을 작은 글자로 적는다.
  const [roomAt, setRoomAt] = useState(-1);
  const rooms = useSyncExternalStore(store ? store.subscribe : noStore, () => (store ? store.getState().deco.layout.rooms : null));
  const roomTitle = problem === 'none' && rooms ? officeRoomTitle(rooms, roomAt) : '';
  // 걷는 시점은 실제 테라스 어디서나 쓴다. 사진 구도만 서교동 전용이다.
  const canWalkTerrace = rooms?.[roomAt]?.kind === 'terrace' && problem === 'none'
    && !!store && !!art && !missed && !editing && !photo && (!club || clubFolded) && !open;
  useEffect(() => {
    if (firstPerson && !canWalkTerrace) activeStage?.setFirstPerson(false);
  }, [activeStage, firstPerson, canWalkTerrace]);
  const canLookOut = showStreetCredit && canWalkTerrace && !club;
  const lookingOut = canLookOut && side === null && lookout?.room === roomAt && lookout.stage === activeStage ? activeStage : null;
  const returnFromLookout = useRef(false);
  useEffect(() => {
    if (lookout && !lookingOut) setLookout(null);
    if (!lookingOut && returnFromLookout.current) {
      returnFromLookout.current = false;
      if (!open && !side) focusOpener('options');
    }
  }, [lookout, lookingOut, open, side, focusOpener]);
  const userNameRef = useRef(userName);
  userNameRef.current = userName;
  const seatNamesRef = useRef(seatNames);
  seatNamesRef.current = seatNames;
  const playsRef = useRef(playPreference);
  playsRef.current = playPreference;
  /**
   * 계정에 적힌 내 '장난 받지 않기'(v1.170.0). 계정의 값이 바뀌면(다른 PC 에서 바꿨다 · 처음 읽었다) 이 PC 도 따른다. 계정에 적힌 적이 없으면 — 앞 버전까지는
   * 이 PC 에만 있었다 — 이 PC 에서 켜 둔 것을 한 번 올린다. 따르는 것은 내 값이 바뀔 때만이다: 계정에 적지 못한 채(인터넷 · 개발 실행) 남의 값만 바뀐
   * 때 이 PC 에서 고른 것을 되돌리지 않는다. 설정 파일을 읽은 뒤에만 견준다.
   */
  const toldMine = useRef<{ user: string; on: boolean | undefined } | null>(null);
  useEffect(() => {
    if (!noPrankTold || !userId || !prefsReady) return;
    const mine = noPrankTold.get(userId), before = toldMine.current?.user === userId ? toldMine.current.on : undefined;
    toldMine.current = { user: userId, on: mine };
    if (mine === undefined) { if (!playsRef.current) void sync?.setNoPrank(true); return; }
    if (mine !== before && mine === playsRef.current) changePlays(!mine, true);
  }, [noPrankTold, userId, prefsReady, sync, changePlays]);

  /**
   * 내 책상 패널을 내리게 되는 누름(위쪽의 내 책상 · 시점 · 내 캐릭터 · 채팅 · 같이 있기 · 꾸미기 단추)의 맨 앞에서 부른다. 방향키를 누른 채 그 단추를 누르면
   * 키를 떼는 것이 패널에 닿지 않아, 되풀이로 민 눈금이 화면에만 남는다 — 이 누름에서 저장한다(저장하지 않은 것이 없으면 아무 일도 없다).
   * **누름에서만 부른다**: effect 나 화면이 사라질 때는 부르지 않는다(계정이 바뀐 뒤 다른 계정의 파일에 쓰지 않게 — AGENTS.md '사무실 경계').
   */
  const keepMyDesk = useCallback(() => { desk?.commit(); }, [desk]);
  // 이 창이 본 창이고 새 창을 열 수 있을 때만 '새 창으로' 단추를 둔다(창의 성질이라 바뀌지 않는다).
  const popOut = useMemo(() => canPopOutToWindow(), []);
  /** '채팅' 패널을 열고 닫는다(누름에서만 부른다). 옆 패널의 규칙은 여기 것이다: 한 번에 하나, 닫으면 연 방법에 맞는 곳으로 포커스. */
  const setChatWanted = useCallback((next: boolean, byKeyboard: boolean) => {
    keepMyDesk();
    if (!next) { closeSide('chat'); return; }
    openedByKeys.current = byKeyboard;
    setSide('chat');
  }, [keepMyDesk, closeSide]);
  // 고양이: 무대에 줄 것과 이름표 · 수첩(cat/useOfficeCat.tsx).
  const openCat = useCallback(() => { keepMyDesk(); setSide(null); setOpen({ type: 'cat', from: null }); }, [keepMyDesk]);
  const cat = useOfficeCat({
    me: userId, owner: canEdit, shown, open: open?.type === 'cat' && problem === 'none', onOpen: openCat, onClose: () => setOpen(null), say, mates: members,
    nameOf: (id) => usersRef.current.find((one) => one.id === id)?.name ?? '',
    artOf: (id) => wornArt(id, userId, id === userId ? art?.getState().avatar : membersRef.current.find((one) => one.id === id)?.avatar) ?? null,
  });
  // 남의 움직임과 채팅(useOfficeLive.tsx). 무대를 세우는 아래의 effect 보다 먼저 부른다: 떠날 때 무대가 치워지기 전에 선 자리를 알리게.
  // 내 책상 패널은 '덮인 것'이 아니다(무대 옆에 선다).
  const live = useOfficeLive({
    access, me: { id: userId, name: userName }, users, sync, ready: !!store && !!art && !!desk && problem === 'none', editing,
    chatWanted: sideShown === 'chat', setChatWanted, focusStage, say, covered: open !== null && open.type !== 'mydesk',
    plays, setPlays: changePlays, titles, badge: encodeOfficeBadge(badge), activity: id=>clubLabels.current.get(id),
    onSending: club ? markPreviewChat : undefined, onJoined: cat.joined,
  });
  liveRef.current = live;
  // 책상 하나의 창(낙서 · 쪽지)과 책상 위 물건, 오늘 휴가인 사람. 속은 모두 훅 셋에 있다(useOfficeSpot.tsx · useOfficeThings.ts · useOfficeLeave.ts).
  const openSpot = useCallback((person: string) => {
    keepMyDesk();
    openedByKeys.current = false;
    setSide(null);
    setOpen({ type: 'spot', person, from: null });
  }, [keepMyDesk]);
  // 열려 있는 것을 닫고 무대로 간다. 책상 하나의 창은 닫힐 때 열기 전의 자리로 포커스를 돌린다(useOfficeFocusHold).
  const closeOpen = useCallback(() => { focusStage(); setOpen(null); }, [focusStage]);
  const openMyDesk = useCallback(() => {
    const stage = stageRef.current;
    stage?.setOpen(null);
    // 열 수 없으면(들려 있다 …) 무대도 화면도 닫힌 채로 맞춘다.
    if (!stage?.myDesk()) setOpen(null);
  }, []);
  const things = useOfficeThings({ access, sync, state: together, close: closeOpen, say });
  const spot = useOfficeSpot({
    access, me: { id: userId, name: userName }, users, sync, state: together, things, person: open?.type === 'spot' ? open.person : null,
    open: openSpot, close: closeOpen, openMyDesk, reduce, say, prefsReady, prefsExisted, seen: spotSeen,
  });
  const leave = useOfficeLeave({ on: access !== null && !!store && problem === 'none', users });
  const guestDeco = useOfficeGuestDeco({
    me: userId, owner: canEdit, access, sync, state: together, deco: store, art, ready: !!desk && problem === 'none' && !missed, edit: guestEdit, setEdit: setGuestEdit,
    users, say, focusStage, size: decoSize, onSize: changeDecoSize,
  });
  // 모두 늘 같은 참조다 — 아래 effect 의 의존에 있어도 무대를 다시 세우지 않는다.
  const { stageOptions, attach } = live, { stageOptions: thingOptions, attach: attachThings } = things, { stageOptions: spotOptions, attach: attachSpot } = spot;
  const { stageOptions: guestOptions, attach: attachGuests } = guestDeco, { stageOptions: catOptions, attach: attachCat } = cat;

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !store || !art || !desk) return undefined;
    let stage: OfficeStage | null = null;
    try {
      eyeStore.selectAccount(userId);
      stage = new OfficeStage(host, {
        terracePreview: true,
        deco: store, art, desk, reduceMotion: reduceRef.current, viewAngle: viewAngleRef.current, viewTurn: viewTurnRef.current, onViewTurn: keepViewTurn,
        // 마우스로 시점 조작: 오른쪽 단추로 끌기 · 휠은 값을 알려 오고, 가운데 단추는 '처음으로'를 청한다.
        viewNear: viewNearRef.current, onViewMouse: keepViewMouse, onViewNear: setViewNearShown, onViewReset: resetView,
        onContextLost: () => setProblem('lost'), onPrompt: setPrompt,
        onOpenBoard: (board, from) => setOpen({ type: 'board', board, from }),
        onOpenAquarium: stand => { setSide(null); setOpen({ type: 'habitat', from: null, stand, viewer: userId }); },
        onAquariumVisible: setAquariumVisible,
        onOpenDesk: (from) => setOpen({ type: 'desk', from }),
        // 내 책상 패널: 옆 패널은 한 번에 하나라 열려 있던 것을 닫고 연다. 무대에서 열었으니 닫으면 무대로 돌아간다(단추로 열면 그 단추가 다시 적는다).
        onOpenMyDesk: () => { openedByKeys.current = false; setSide(null); setOpen({ type: 'mydesk', from: null }); },
        onClose: () => setOpen(null),
        onNotice: say,
        onLights: setLights,
        onAir: airSignal.set,
        onSmoke: setSmoking,
        plays: playsRef.current, onActMenu: actSignal.setMenu, onActAt: actSignal.setAt,
        onRoom: setRoomAt,
        onFirstPerson: on => {
          setFirstPerson(on);
          if (on) setSide(current => current === 'view' ? null : current);
        },
        userName: userNameRef.current, seatNames: seatNamesRef.current,
        // 같이 있기: 다른 사람들의 책상과, 자리의 주인 이름(늘 지금의 팀원 목록에서). 손님은 시작 자리 둘레에 한 사람씩 떨어져 선다.
        members: membersRef.current, myId: myIdRef.current, myTitle: myTitleRef.current, nameOf: (id) => usersRef.current.find((one) => one.id === id)?.name,
        ...(canEdit ? {} : { enterAt: officeEntrySpot(store.getGrid(), store.getState().deco.layout.spawn, accessRef.current?.people ?? [], userId) }),
        ...stageOptions, ...thingOptions, ...spotOptions, ...guestOptions, ...catOptions,
      });
      stage.setBoards(boardsRef.current);
      setProblem('none');
    } catch {
      setProblem('unsupported');
    }
    setActiveStage(stage);
    setLights(stage ? stage.lightsState() : null);
    let club: { labels: ReadonlyMap<string,string>; invites: ReadonlyMap<string,ClubInvite> } = { labels: new Map(), invites: new Map() };
    showClub.current = ()=>{
      const wild=crazyParties(craziesRef.current,membersRef.current.map(({id})=>id)), waiting=[...club.invites.values()].some(({mine})=>mine);
      const labels=new Map([...club.labels,...wild.labels]);
      // 내가 다른 게임의 방에서 기다리는 동안에는 들어가자고 하지 않는다.
      stage?.setBoardPlayers(labels,waiting?club.invites:new Map([...club.invites,...wild.invites]),(invite)=>{
        // 앉지 못하면 까닭을 알린다(무대의 clubSit 은 조용히 거절한다 — F 의 차례가 그 거절에 기댄다).
        if(!stage)return;
        if(stage.clubSit())setJoinInvite(invite);
        else say(stage.clubBlocked()||'지금은 게임을 열 수 없어요.');
      });
      clubLabels.current=labels;
    };
    clubWatch.current = stage ? watchClubPlayers(myIdRef.current, (ids,labels,invites)=>{
      stage?.setFreezePlayers(ids);
      club={labels,invites};
      showClub.current();
    }) : null;
    const enterClub = () => { setClub(true); setClubFolded(false); setSide(null); setPhoto(false); };
    window.addEventListener('bae:club',enterClub);
    stageRef.current = stage;
    attach(stage);
    attachThings(stage);
    attachSpot(stage);
    attachGuests(stage);
    attachCat(stage);
    return () => {
      attachCat(null);
      attachGuests(null);
      attachSpot(null);
      attachThings(null);
      attach(null);
      stageRef.current = null;
      stage?.dispose();
      clubWatch.current?.stop();
      clubWatch.current=null;
      showClub.current=()=>undefined;
      clubLabels.current=new Map();
      setJoinInvite(undefined);
      window.removeEventListener('bae:club',enterClub);
      setActiveStage(null);
      setFirstPerson(false);
      setLights(null);
      setClub(false);
      setClubFolded(false);
      setPhoto(false);
      setPrompt('');
      airSignal.set(null);
      actSignal.setMenu(null);
      setRoomAt(-1);
    };
  }, [attempt, store, art, desk, say, airSignal, actSignal, keepViewTurn, keepViewMouse, resetView, canEdit, userId, stageOptions, attach, thingOptions, attachThings, spotOptions, attachSpot, guestOptions, attachGuests, catOptions, attachCat]);
  useEffect(() => { showClub.current(); }, [crazies, members]);
  // 오늘 휴가인 사람의 책상에 팻말을 세우고 이름표에 알린다.
  useEffect(() => { stageRef.current?.setLeave(leave); }, [leave, attempt, store, art]);
  // 다른 사람들이나 그들의 책상이 바뀌면 무대에 알린다(무대를 새로 세울 때는 그때의 값으로 세운다).
  useEffect(() => {
    stageRef.current?.setMyId(myId);
    stageRef.current?.setMembers(members);
    // 그 사람들의 액팅(지금 입은 벌)을 받는다.
    officeActsPeers.people(members.map(({ id }) => id).filter((id) => id !== myId));
  }, [members, myId]);
  // 접두사와 도전과제 칭호는 다른 줄이다. 미리보기는 내 무대의 윗줄만 바꾼다.
  useEffect(() => {
    activeStage?.setMyTitle(myTitle, trial ?? badge);
  }, [myTitle, users, myId, activeStage, trial, badge]);
  // '자리 이름 보기'를 바꾸면 무대에 알린다(무대를 새로 세울 때는 그때의 값으로 세운다).
  useEffect(() => {
    stageRef.current?.setSeatNames(seatNames);
  }, [seatNames]);

  useEffect(() => {
    stageRef.current?.setReduceMotion(reduce);
  }, [reduce]);
  // '장난 받지 않기'를 켜면 들려 있던 것도 바로 풀린다.
  useLayoutEffect(() => {
    activeStage?.setPlays(plays);
  }, [plays, activeStage]);
  // 아래 셋은 무대를 세운 뒤에 돈다(위의 effect 가 먼저다): 벽의 판에 그릴 내용, 무엇이 열려 있는지, 그리고 '내 자리 화면부터'.
  useEffect(() => {
    stageRef.current?.setBoards(boards);
  }, [boards, attempt, store, art]);
  // 옵션도 모달이다. 창 안에서 키를 놓기 전부터 이동·달리기와 시점 끌기를 끝낸다.
  const openType = optionsOpen ? 'options' : open?.type ?? null;
  useLayoutEffect(() => {
    activeStage?.setOpen(openType);
  }, [openType, activeStage]);
  useLayoutEffect(() => {
    if (!habitat || !activeStage) return;
    return watchVisitors(() => activeStage.aquariumVisitors(habitat.stand));
  }, [activeStage, habitat]);
  // 계정·권한·선택이 바뀌면 이전 수조의 그림부터 걷는다. 개인 그림은 내 화면에서만 보인다.
  useLayoutEffect(() => () => activeStage?.setAquariumFish([]), [activeStage, tankAllowed, tankFeed]);
  useLayoutEffect(() => {
    if (!activeStage || !tankAllowed || !aquariumVisible || !shown || habitat || problem !== 'none') return;
    return tankFeed(fish => activeStage.setAquariumFish(fish));
  }, [activeStage, tankAllowed, aquariumVisible, shown, habitat, problem, tankFeed]);
  useEffect(() => {
    if (startedRef.current || !prefsReady || !stageRef.current) return;
    startedRef.current = true;
    if (startAtDesk) stageRef.current.quick('desk');
  }, [prefsReady, startAtDesk, attempt, store, art]);

  const close = useCallback(() => setOpen(null), []);
  /** 내 책상 패널을 닫고 포커스를 그것을 연 단추로 돌려준다(시점 · 내 캐릭터와 같다 — 거기서도 바로 WASD 로 걷는다). */
  const closeMyDesk = useCallback(() => { keepMyDesk(); setOpen((before) => (before?.type === 'mydesk' ? null : before)); focusOpener('mydesk'); }, [keepMyDesk, focusOpener]);
  // 내 책상이 있는지(내 자리와 그 앞의 책상). 없으면 패널은 까닭만 알린다 — 아래 안내 줄도 '소품을 올리면…'이라고 하지 않는다.
  const hasMyDesk = useSyncExternalStore(store ? store.subscribe : noStore, () => {
    if (!store) return false;
    const { deco } = store.getState();
    return !!officeMyDeskOf(deco.layout.props, deco.mySeat, store.getGrid());
  });
  // 새 창에서 보는 사무실이면 본 창을 앞으로 가져와 캘린더를 연다(v1.169.0 — 사무실은 그 창에 그대로 있다).
  const openCalendar = useCallback(() => {
    setOpen(null);
    if (!requestMainWindowView({ view: 'schedule' })) useAppStore.getState().setView('schedule');
  }, []);
  // '같이 있기' 패널에 적을 것: 이 PC 의 사무실에 있는 것의 수와, 자리가 있는 사람. 패널이 열려 있을 때만 센다.
  const layoutShown = useSyncExternalStore(togetherOpen && store ? store.subscribe : noStore, () => (togetherOpen && store ? store.getState().deco.layout : null));
  const seated = useMemo(() => new Set((layoutShown?.props ?? []).flatMap((prop) => (prop.seat?.owner ? [prop.seat.owner] : []))), [layoutShown]);
  // 맞추는 줄이 없으면(개발 실행 · 서버가 아직 준비되지 않음) 올리기를 잠근 모습이다.
  const scene: OfficeSceneStatus = together ?? { save: 'none', savedAt: access?.savedAt ?? null, version: access?.version ?? 0, upload: 'off', note: '' };
  const canShare = canEdit && !!window.electronAPI?.officeAccessGet;
  const board = open?.type === 'board' ? open.board : null;
  // 내 책상 패널이 열려 있는 동안에는 무대가 키와 누르기를 받지 않는다: 바로 여는 단추와 방구 단추도 감춘다.
  const quickShown = !!store && !!art && problem === 'none' && !editing && !deskOpen;
  // 게임방을 열 때(접었다 펼 때도) 저마다 지금 지은 표정과 쓴 것을 얹은 모습으로 앉는다.
  const looks = useSyncExternalStore(club ? officeWear.subscribe : noWear, () => (club ? officeWear.getState() : null));
  const peerLooks = useSyncExternalStore(club ? officeActsPeers.subscribe : noWear, () => (club ? officeActsPeers.getRev() : 0));
  const profiles = useMemo(()=>club ? members.map(person=>{ const seen=wornArt(person.id,userId,person.avatar); return {id:person.id, name:person.name, avatar:portrait(seen), ...(seen?{walk:walkSheet(seen)}:{})}; }) : [],[members,club,clubFolded,userId,looks,peerLooks]);
  const myDrawn = useMemo(()=>{ if(!club||!art)return undefined; const {avatar,custom}=art.getState(), seen=wornArt(userId,userId,avatar) ?? avatar; return {avatar:seen,custom:custom||seen!==avatar}; },[art,club,userId,looks]);
  const myPortrait = useMemo(()=>portrait(myDrawn?.avatar),[myDrawn]);
  const myWalk = useMemo(()=>myDrawn && walkSheet(myDrawn.avatar),[myDrawn]);
  const artOf = useCallback((id: string) => wornArt(id, userId, membersRef.current.find((one) => one.id === id)?.avatar), [userId]);
  // quiet: 접어 둔 채 방이 사라져 닫는 것 — 그 사이 열어 둔 옆 패널과 포커스는 그대로 둔다.
  const leaveClub = useCallback((quiet?: boolean)=>{ setJoinInvite(undefined); setClub(false); setClubFolded(false); if (!quiet) { setSide(null); focusStage(); } },[focusStage]);
  /** 게임방 대기실을 접고 펴기(파티 구함). 펼 때는 접어 둔 사이 사무실에서 연 것을 닫는다 — 게임방이 사무실을 덮는다. */
  const foldClub = useCallback((fold: boolean) => {
    setClubFolded(fold);
    if (fold) { focusStage(); return; }
    setSide(null); setPhoto(false);
    if (open) { keepMyDesk(); setOpen(null); }
    if (editing) { keepMyDesk(); store?.setOn(false); }
  }, [focusStage, open, editing, keepMyDesk, store]);
  /**
   * 꾸미기를 켜고 끄는 일: 책상을 저장하고(keepMyDesk) 꾸미기를 켜고 끈다. 꾸미기 단추와 꾸미기 패널의 '꾸미기를 끝내고 테라스 시간·날씨 조절'
   * (finishDecoForWeather)이 부른다 — 꾸미기를 켜고 끄는 곳은 여기 한 곳이다. 무엇으로 눌렀는지(pressed)는 부르는 쪽이 적는다.
   */
  const toggleDeco = () => { keepMyDesk(); store?.setOn(!editing); };
  // 날씨 창을 열어 달라는 요청(늘어나는 수). 꾸미는 동안에는 날씨 단추가 숨으므로 꾸미기가 끝난 다음 그림에서 열린다(OfficeWeatherPanel 의 ask).
  const [weatherAsk, setWeatherAsk] = useState(0);
  // 사무실 불(v1.172.0): 무대가 알려 온 지금(onLights)과, 날씨 단추 옆 · 날씨 창 맨 아래의 단추가 바꾸는 길.
  const lightControls = useMemo<OfficeLightControls | undefined>(() => lights ? {
    ...lights,
    setDark: (dark) => stageRef.current?.setIndoorLights(!dark),
    setFx: (on) => stageRef.current?.setLightFx(on),
  } : undefined, [lights]);
  const finishDecoForWeather = () => {
    // 꾸미기 단추와 같은 길로 끝낸다(책상 저장). 마우스로 누른 것으로 친다(포커스는 무대로): 패널의 단추는 패널과 함께 사라진다.
    if (editing) { pressed({ detail: 1 }); toggleDeco(); }
    setWeatherAsk((n) => n + 1);
  };
  /** '게임' 단추: 게임 자리에 앉는다. 앉지 못하면 까닭을 알린다(무대의 clubSit 은 조용히 거절한다 — F 의 차례가 그 거절에 기댄다). */
  const openClub = (stage: OfficeStage) => { if (!stage.clubSit()) say(stage.clubBlocked() || '지금은 게임을 열 수 없어요.'); };
  const exitAquarium = useCallback(() => {
    setOpen(null);
    requestAnimationFrame(focusStage);
  }, [focusStage]);

  return (
    <>
    {/* 숨겨도 무대의 크기와 동료들의 위치 수신은 유지한다. */}
    <section className="office-view" aria-label="사무실" data-record-look={trial?.look}
      style={habitat ? { visibility: 'hidden', pointerEvents: 'none' } : undefined}>
      {optionsOpen && <OfficeOptions lights={lightControls} onClose={closeOptions} onLookout={canLookOut && activeStage ? () => {
        activeStage.setFirstPerson(false);
        setSide(null);
        setLookout({ stage: activeStage, room: roomAt });
      } : undefined}/>}
      {open?.type === 'records' && activeStage && problem === 'none' && <OfficeRecordPanel
        key={userId} userId={userId} name={userName} avatar={portrait(wornArt(userId, userId, art?.getState().avatar))}
        prefix={myTitle} trial={trial} onTrial={setTrial} onClose={closeOpen}
        wear={userId ? { value: badge, onSet: (next) => {
          if (!setOfficeRecordBadge(userId, next)) say('칭호를 저장하지 못했어요. 달성한 과제인지 확인하고 다시 시도해 주세요.');
        } } : null} design={canEdit}/>}
      {activeStage && problem==='none' && club && <ClubHost stage={activeStage} invite={joinInvite} clearInvite={clearInvite} onDone={leaveClub} name={userName} userId={userId}
        users={profiles} avatar={myPortrait} walk={myWalk} onRoom={updateClubRoom} quickChat={live.quickChat} chat={live.button && !clubFolded ? <>{live.button}{live.panel}</> : undefined}
        folded={clubFolded} onFold={foldClub} onNotice={say} drawn={myDrawn} artOf={artOf} crazies={crazies} askCrazies={askCrazies}/>}
      {activeStage && problem==='none' && photo && <BaePhoto stage={activeStage} covered={open !== null} exit={()=>{setPhoto(false);focusStage();}}/>}
      <div className="office-main">
        <div
          ref={hostRef}
          className="office-stage"
          role="application"
          tabIndex={lookingOut ? -1 : 0}
          aria-hidden={lookingOut ? true : undefined}
          aria-label={`사무실 화면. ${firstPerson ? FIRST_PERSON_LABEL : WALK_LABEL} Shift를 누르고 있으면 달립니다. Space를 누르면 점프합니다. ${STAGE_KEYS_LABEL}${live.on && !firstPerson ? PEOPLE_LABEL : ''}`}
        />
        {showStreetCredit && rooms?.[roomAt]?.kind === 'terrace' && <small className="office-street-credit">
          © OpenStreetMap contributors · openstreetmap.org/copyright
        </small>}
        {activeStage && problem === 'none' && cat.marks}
        {lookingOut && <TerraceLookout stage={lookingOut} onClose={() => {
          returnFromLookout.current = true;
          setLookout(null);
        }}/>}
        {/* 공기 표시(위쪽 가운데)와 독해지면 화면을 덮는 누런 기운. 무대 바로 위, 다른 단추들 아래에 깔린다. */}
        {problem === 'none' && <OfficeAirHud signal={airSignal} />}
        <OfficeActMenu signal={actSignal} onPick={(index) => stageRef.current?.act(index)} onAim={(index) => stageRef.current?.aimAct(index)} />
        {/* 지금 있는 방: 제목('사무실') 바로 아래의 작은 글자. 방을 옮기면 바뀐다. 화면 읽기 프로그램에는 바뀔 때 한 번 알린다. */}
        <p className="sr-only" role="status">{roomTitle ? `지금 있는 방: ${roomTitle}` : ''}</p>
        <div className="office-top">
          {roomTitle && <p className="office-room" aria-hidden="true"><span key={roomTitle} className="office-room-name">{roomTitle}</span></p>}
          <p className="office-chip">BaeSide</p>
        </div>
        {/* 운동 · 효과 표시와 장외 안내. 채팅 칸이 열리면 그 위에 선다(ui/bae-status.css). */}
        {activeStage && problem==='none' && <BaeStatus stage={activeStage} covered={!!habitat}/>}
        {/* 칭호 미리보기를 끝내는 단추: 무대(.office-main) 안이라야 좁은 무대에서 오른쪽으로 비킨다(ui/office-records.css). 아래 가운데의 효과 표시와는 떨어져 있다. */}
        {trial && !open && !editing && !club && !photo && <button className="or-dismiss" type="button" onClick={()=>{setTrial(null);focusStage();}}>칭호 미리보기 끝내기</button>}
        {/* 꾸미거나 수조를 보는 동안에는 날씨 창이 Esc를 가로채지 않게 닫는다. 공동 날씨 수신은 유지한다. */}
        {problem === 'none' && <OfficeWeatherPanel canEdit={canEdit} onSettle={focusStage} hidden={editing || !!habitat} ask={weatherAsk} lights={lightControls}/>}
        <div className="office-actions">
          {/* 내가 '장난 받지 않기'를 켜 둔 동안 늘 보이는 작은 표시(v1.170.0). 누르면 바로 끈다(채팅 패널의 맨 아래 칸과 같은 설정). */}
          {!plays && problem === 'none' && (
            <button type="button" className="office-noprank" title="누르면 다시 장난을 받아요" aria-label="장난 받지 않기 끄기" onClick={() => { changePlays(true); focusStage(); }}>
              <ShieldOff size={14} aria-hidden/>장난 받지 않는 중
            </button>
          )}
          {art && store && problem === 'none' && !editing && (
            <button type="button" className="office-view-toggle" aria-pressed={viewOpen} onClick={(event) => { keepMyDesk(); activeStage?.setFirstPerson(false); pressed(event); setSide(viewOpen ? null : 'view'); }}>
              시점
            </button>
          )}
          {art && store && problem === 'none' && !editing && (
            <button type="button" className="office-char-toggle" aria-pressed={charOpen} onClick={(event) => { keepMyDesk(); pressed(event); setSide(charOpen ? null : 'char'); }}>
              내 캐릭터
            </button>
          )}
          {/* 내 책상: 꾸미기 권한과 따로, 사무실에 들어온 사람이면 누구나 연다(자기 책상 위만 고친다). */}
          {art && store && desk && problem === 'none' && !editing && (
            <button type="button" className="office-mydesk-toggle" aria-pressed={deskOpen} onClick={(event) => { if (deskOpen) { pressed(event); closeMyDesk(); } else { stageRef.current?.myDesk(); pressed(event); } }}>
              내 책상{spot.badge}
            </button>
          )}
          {quickShown && activeStage && !open && <>
            {/* 다른 화면으로 들어가는 단추(켜고 끄는 단추가 아니라 aria-pressed 가 없다). 모양은 옆의 글자 단추와 같고, 좁은 창 규칙은 .bae-menu 에 걸려 있다. */}
            <button type="button" className="office-bae-toggle bae-menu" onClick={()=>openClub(activeStage)}><Gamepad2 size={16} aria-hidden/>게임</button>
            <button type="button" className="office-bae-toggle bae-menu" title="사무실 수족관" onClick={() => { if (!activeStage.openAquarium()) say('지금은 수족관을 열 수 없어요.'); }}><Fish size={16} aria-hidden/>수족관</button>
            <button type="button" className="office-bae-toggle bae-menu" title="고양이 수첩" onClick={openCat}><Cat size={16} aria-hidden/>고양이</button>
            <button type="button" className="office-bae-toggle bae-menu" title="통계 및 도전과제" aria-label="통계 및 도전과제" onClick={()=>{setSide(null);settleRecords();setOpen({type:'records',from:null});}}><Trophy size={16} aria-hidden/>기록</button>
            <button type="button" className="office-bae-toggle bae-menu" title="사진 찍기" aria-label="사진 찍기" onClick={()=>{setSide(null);setPhoto(true);focusStage();}}><Camera size={16} aria-hidden/>사진</button>
          </>}
          {(!club || clubFolded) && live.button}
          {/* 같이 있기: 사무실을 올리고 보일 사람을 고른다. 주인에게만 있다. */}
          {canShare && art && store && problem === 'none' && !editing && (
            <button type="button" className="office-together-toggle" aria-pressed={togetherOpen} onClick={(event) => { keepMyDesk(); pressed(event); setSide(togetherOpen ? null : 'together'); }}>
              같이 있기
            </button>
          )}
          {canEdit && store && problem === 'none' && (
            <button type="button" className="office-deco-toggle" aria-pressed={editing} onClick={(event) => { pressed(event); toggleDeco(); }}>
              {editing ? '꾸미기 끝내기' : '꾸미기'}
            </button>
          )}
          {/* 손님: 직접 그린 그림만 그려 놓는다(같이 있기가 켜져 있고 서버에 그 자리가 있을 때). */}
          {store && problem === 'none' && guestDeco.button}
          {/* 새 창으로(v1.169.0): 본 창에서만. 사무실은 한 번에 한 창에서만 돌므로 새 창이 열리면 이 자리에는 안내가 뜬다. */}
          {popOut && art && store && problem === 'none' && !editing && (
            <button type="button" className="office-bae-toggle bae-menu" title="사무실을 새 창으로 열기" aria-label="사무실을 새 창으로 열기" onClick={() => { keepMyDesk(); openOfficeWindow(); }}><ExternalLink size={16} aria-hidden/></button>
          )}
          {art && store && problem === 'none' && !editing && (
            <button type="button" className="office-bae-toggle bae-menu office-options-toggle" aria-label="옵션" title="사무실 옵션 · 그래픽 및 최적화" aria-haspopup="dialog" aria-expanded={optionsOpen} onClick={(event) => { keepMyDesk(); pressed(event); setSide('options'); }}>
              <Settings size={17} aria-hidden/>
            </button>
          )}
        </div>
        {canWalkTerrace && activeStage && !lookingOut && (
          <button type="button" className="office-bae-toggle office-first-person" data-active={firstPerson || undefined}
            title={firstPerson ? '휠을 아래로 굴리거나 Esc로 돌아가기' : '1인칭으로 걷기 · 휠로 최대 확대 후 한 칸 더 올려도 돼요'}
            onClick={() => { activeStage.setFirstPerson(!firstPerson); focusStage(); }}>
            {firstPerson ? <Undo2 size={16} aria-hidden/> : <ScanEye size={16} aria-hidden/>}
            {firstPerson ? '3인칭으로' : '난간에서 보기'}
          </button>
        )}
        {/* 어디에 서 있든 바로 여는 단추(숫자키 1~3 과 같다 — 내 자리 화면은 단추가 없다: 내 자리에 앉아 F). 꾸미는 동안에는 감춘다. */}
        {/* 마우스로도 뀔 수 있게(G 와 같다). 누를 때마다 한 번이다. 담배(C)는 물고, 한 번 더 누르면 끈다. */}
        {quickShown && (
          <div className="office-toots">
            <button type="button" className="office-quick-btn office-toot" onClick={(event) => { pressed(event); stageRef.current?.fart(); }}><kbd>G</kbd>방구</button>
            <button type="button" className="office-quick-btn office-smoke" aria-pressed={smoking} onClick={(event) => { pressed(event); stageRef.current?.smoke(); }}><kbd>C</kbd>담배</button>
          </div>
        )}
        {problem === 'none' && <p className="office-prompt" role="status">{prompt}</p>}
        {/* 맨 아래 한 줄: 왼쪽에 안내, 오른쪽에 바로 여는 단추. 한 줄에 함께 놓여 서로 덮지 않는다(좁으면 안내가 말줄임으로 줄어든다). */}
        <div className="office-foot">
          {/* 꾸미는 동안에는 방금 한 일을 여기서 알린다(무대 바로 아래라 눈이 가는 자리다). 저장하지 못했다는 알림은 그보다 먼저 보인다(잠깐). */}
          {problem === 'none' && !missed && (editing
            ? <p className="office-hint" role="status">{notice || edit?.message || OFFICE_TOOL_HINTS[edit?.tool ?? 'prop']}</p>
            : <p className="office-hint" role="status">{notice || (charOpen ? CHAR_HINTS[charTab] : deskOpen ? (hasMyDesk ? OFFICE_MYDESK_HINT : OFFICE_MYDESK_NONE_HINT)
              : firstPerson ? FIRST_PERSON_HINT
              : canWalkTerrace ? TERRACE_WALK_HINT + (live.on ? ' · Enter로 채팅' : '')
              : WALK_HINT + (live.on ? TALK_HINT : '') + JUMP_HINT)}</p>)}
          {quickShown && (
            <nav className="office-quick" aria-label="바로 열기">
              {OFFICE_QUICK_TARGETS.map((entry) => (
                <button key={entry.target} type="button" className="office-quick-btn" onClick={(event) => { pressed(event); stageRef.current?.quick(entry.target); }}>
                  <kbd>{entry.key}</kbd>{entry.name}
                </button>
              ))}
            </nav>
          )}
        </div>
        {slow && problem === 'none' && <p className="office-loading" role="status">사무실을 불러오는 중…</p>}
        {missed && problem === 'none' && (
          <div className="office-problem" role="alert">
            <p>사무실을 불러오지 못했어요.</p>
            <button type="button" onClick={() => { void askAccess(); setReopen((n) => n + 1); }}>다시</button>
          </div>
        )}
        {problem !== 'none' && (
          <div className="office-problem" role="alert">
            <p>
              {problem === 'unsupported'
                ? '이 PC에서는 사무실 화면을 그릴 수 없어요. 그래픽 기능이 꺼져 있는지 확인해 주세요.'
                : '그래픽 연결이 끊겨 사무실 화면이 멈췄어요.'}
            </p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>다시 열기</button>
          </div>
        )}
        {live.overlay}
      </div>
      {canEdit && store && editing && <OfficeDecoPanel store={store} art={art as OfficeArtStore} desk={desk} note={note} artNote={artNote} userName={userName} people={access ? users : undefined} me={userId} onSettle={focusStage} guest={guestDeco.picked} onWeather={finishDecoForWeather} size={decoSize} onSize={changeDecoSize} />}
      {editing && guestDeco.panel}
      {charOpen && art && <OfficeCharPanel art={art} reduce={reduce} note={artNote} shared={shared} onClose={closeChar} size={charSize} onSize={changeCharSize} onTab={setCharTab}
        title={canTitle ? { name: userName, value: myTitle, onSet: (title) => changeTitle(userId, title), onSettle: focusStage } : null} />}
      {/* 내 책상 패널. 여는 데에는 권한을 보지 않는다 — canDecorate 는 내 자리가 없을 때의 안내 글만 바꾼다. */}
      {deskOpen && store && art && desk && (
        <OfficeMyDeskPanel deco={store} desk={desk} art={art} note={note} artNote={artNote} canDecorate={canEdit} shared={shared} onDrawing={holdDesk} onClose={closeMyDesk}
          spotLine={spot.deskLine} things={things.on ? things.onDesk(userId) : undefined} onGrab={things.grab} onCallBack={things.callBack} />
      )}
      {togetherOpen && art && layoutShown && (
        <OfficeSettleContext.Provider value={focusStage}>
          <OfficeTogetherPanel access={access ?? OFFICE_ACCESS_CLOSED} why={why ?? (offline ? 'offline' : null)} scene={scene} users={users} me={userId} seated={seated}
            here={{ rooms: layoutShown.rooms.length, props: layoutShown.props.length, wallItems: layoutShown.wallItems.length, arts: art.getState().arts.length }}
            onUpload={() => sync?.upload()} onRetry={() => { void askAccess(); sync?.retry(); }} onViewer={changeViewer} onLive={changeLive}
            titles={canTitle ? titles : null} onTitle={changeTitle}
            dummies={<OfficeDummyBox dummies={live.dummies} />}
            showLive meter={scene.version > 0 ? <OfficeMeter users={users} /> : undefined} onClose={closeTogether} covered={open !== null}
          />
        </OfficeSettleContext.Provider>
      )}
      {(!club || clubFolded) && live.panel}
      {viewOpen && (
        <OfficeViewPanel angle={viewAngle} turn={viewTurn} near={viewNear} nearShown={viewNearShown} onChange={changeViewAngle} onTurn={changeViewTurn} onNear={stepViewNear} onReset={resetView}
          seatNames={seatNames} onSeatNames={changeSeatNames} onSettle={focusStage} onClose={closeView} covered={open !== null}
        />
      )}
      {board?.kind === 'whiteboard' && board.number !== null && (
        <OfficeWhiteboard
          key={board.id}
          number={board.number}
          title={board.title}
          mode={officeWhiteboardMode(board.number, { preview: isExplicitPlaygroundPreviewMode() && !officeLiveInPreview(), key: !!LIVEBLOCKS_PUBLIC_KEY })}
          bg={whiteboardBg}
          userId={userId || 'anonymous'}
          userName={currentUser?.name ?? '익명'}
          from={open?.from ?? null}
          reduce={reduce}
          onClose={close}
          onSaved={onBoardSaved}
        />
      )}
      {board?.kind === 'whiteboard' && board.number === null && (
        <OfficeBoardPanel title={board.title} from={open?.from ?? null} reduce={reduce} onClose={close} size="small">
          <div className="office-board-empty"><p>이 화이트보드는 번호를 읽지 못해 열 수 없어요. 꾸미기에서 떼었다가 다시 붙여 주세요.</p></div>
        </OfficeBoardPanel>
      )}
      {board?.kind === 'notice' && noticeBoard && (
        <OfficeNoticePanel
          title={board.title}
          board={noticeBoard}
          user={currentUser ? { id: currentUser.id, role: currentUser.role } : null}
          freshSince={freshSinceRef.current}
          from={open?.from ?? null}
          reduce={reduce}
          onClose={close}
        />
      )}
      {board?.kind === 'calendar' && (
        <OfficeBoardPanel
          title={month ? `일정표 · ${month.title}` : board.title}
          from={open?.from ?? null}
          reduce={reduce}
          onClose={close}
          size="mid"
          actions={<button type="button" className="office-deco-btn office-deco-btn--main" onClick={openCalendar}>캘린더 열기</button>}
        >
          <OfficeCalendarBody month={month} />
        </OfficeBoardPanel>
      )}
      {spot.panel}
      {cat.panel}
      {open?.type === 'desk' && (
        <OfficeDeskFrame from={open.from} reduce={reduce} startAtDesk={startAtDesk} onStartAtDesk={changeStartAtDesk} onClose={close} mine={spot.desk} />
      )}
      {/* 이 PC 의 사무실과 함께 보는 사무실이 다른데 어느 쪽이 맞는지 모를 때 주인에게 묻는다. 꾸미거나 무엇을 열어 보는 중에는 띄우지 않는다. */}
      {sync && together?.ask && !editing && open === null && problem === 'none' && (
        <OfficeWhichDialog ask={together.ask} note={together.note} onChoose={sync.choose.bind(sync)} />
      )}
    </section>
    {habitat && currentUser && <Suspense fallback={<section className="office-view" role="status">수족관 여는 중…</section>}>
      <Habitat key={tankChoice.key} userId={userId} name={userName} preview={tankPreview}
        together={tankTeam} onTeamChange={selectTank} lights={lights} onExit={exitAquarium}
        onMotion={(slot) => activeStage?.playMotion(slot) ?? null} onFace={(n) => activeStage?.playFace(n) ?? null} />
    </Suspense>}
    </>
  );
}
