/**
 * F 와 숫자키의 규칙 — 판단만 한다(무엇을 열고 닫는지는 render/OfficeStage.ts 와 OfficeView.tsx 가 한다).
 *
 * F 의 순서(설계 5.3). 무엇을 할지와 화면 아래의 한 줄은 모두 여기의 officeFAction · officeFPrompt 하나가 정한다 — 무대가 따로 F 를 먼저
 * 가로채지 않는다(v1.165.0~v1.168.0 의 의자 끌기 · 보드게임 테이블 · 운동 기구 · 사이렌이 그랬다). 새 놀이는 있던 일을 가리지 않게 그 사이에 끼운다:
 *  1. 열려 있는 것 닫기 · 들림(내려오기 · 손 놓기) · 든 것(던지기 · 든 물건은 제자리 곁이면 제자리에 두기 · 안은 고양이는 내려놓기 · 낚싯대는 휘두르기)
 *  2. 하던 일: 의자를 끄는 중이면 밀기(towing), 운동 기구 위면 그 기구의 일(exercising — 운동 끝내기, 올라서기를 확인받는 중이면 그만두기)
 *  3. 앉아 있으면 내 자리 화면 또는 일어나기
 *  4. 보드 보기 · 다른 공간으로 가는 문 · 창문과 테라스 문 여닫기
 *  5. 내 의자에 남이 앉아 있으면 서서 내 자리 화면
 *  6. 사람 → 7. 바닥의 물건 집기 → 8. 내 자리에 앉기 → 9. 고양이 → 10. 보드게임 테이블에 앉기 → 11. 비어 있는 운동 기구 타기 → 12. 소파 · 스툴에 앉기
 *  13. 걸어서 넘는 문 → 14. 남의 책상 보기 · 동료의 의자 끌기 → 15. 맨 끝, 빨간 사이렌 울리기
 * - 고양이(9)는 바로 앞에 두고 보고 있을 때만 닿는다(cat/render/OfficeCat.ts 의 reach). 짧게 누르면 쓰다듬고 꾹 누르면 안는다 — 어느 쪽인지는
 *   키를 떼거나 0.45초가 지날 때 정해진다. 소파 위 · 남의 책상 위의 고양이도 앉기 · 책상 보기보다 먼저다. 안고 있는 까만 고양이도 짧게 누르면
 *   내려놓고 꾹 누르면 던지려 드는데, 던져지지 않고 얼굴에 달라붙는다(그때의 F 는 떼어 내기다).
 * - 남이 쓰고 있는 운동 기구는 F 를 잡지 않는다: 그 위의 사람이 닿으면 인사가 되고, 달리 할 일이 없으면 'OO 사용 중'만 알린다.
 * - 일하는 동료의 곁에서는 의자다(14): F 가 닿는 사람(person)이 바로 F 가 닿는 의자(chair)에 앉아 있는 그 동료면 그 사람은 사람으로 치지 않는다 —
 *   앉은 사람에게 할 일은 인사뿐이고, 사람을 먼저 잡으면 그 의자를 끌 자리가 없다(v1.168.0 도 의자였다). 인사는 그 사람을 눌러서 한다.
 *   의자를 끌 수 없는 때(놀이가 꺼졌다 · 그 의자를 잡을 수 없다)에는 앉은 동료도 사람이다(6 — 인사). 앱만 켜 둔 동료의 의자도 곁에서 끈다.
 * - 남의 책상과 동료의 의자가 둘 다 닿으면 보고 있는 쪽이다(spotFace): 그 책상 쪽을 보고 있으면 책상 보기, 아니면 의자 끌기.
 * - 사람과 바닥의 물건이 둘 다 닿으면 가까운 쪽이다(thingFirst): 사람을 늘 먼저 잡으면 동료 곁에서는 발밑의 물건을 F 로 집을 수 없다.
 * - 남의 책상(spot) · 동료의 의자 · 사이렌은 끝 쪽이다: 책상 곁과 의자 곁은 늘 있는 자리라, 앞에 두면 다른 일을 가린다.
 * - 사람과 벽의 것이 둘 다 가까우면 '보고 있는 쪽'이 먼저다: 그 벽을 보고 있으면 벽의 것, 아니면 사람. 화이트보드 앞은 사람이
 *   모이는 곳이라, 사람을 무조건 먼저 잡으면 보드를 F 로 열 수 없다. 같이 있기가 꺼져 있으면 person 은 늘 null 이다.
 * - 내가 들렸거나 손에 이끌려 가거나 굴러가는 중이면(held) 다른 일은 하지 않는다. 들린 쪽 · 손을 잡힌 쪽의 F 는 내려오기 · 손 놓기다(Esc 도 같다 —
 *   v1.163.0 부터 이동키로는 빠져나오지 않는다. 들린 사람은 든 사람을, 손을 잡힌 사람은 잡은 사람을 따라간다).
 * - 보드와 창문·테라스 문이 둘 다 닿으면 옆으로 더 가까운 것 하나만 잡는다(officeNearerOnWall).
 * - 내 자리에 앉아 있으면 F 는 내 자리 화면(기존 대시보드)을 연다. 일어나는 것은 이동키나 바닥 누르기다.
 *   내 자리가 아닌 의자에 앉아 있으면(앉은 채로 내 자리를 다른 의자로 바꾼 경우) F 는 일어나기다.
 * - 내 자리 화면이 열려 있는 동안에는 F 가 아무 일도 하지 않는다 — 대시보드의 위젯이 글자 키를 스스로 쓴다. Esc 와 단추로 돌아온다.
 * - 다른 공간(테라스 ↔ 실내)으로 가는 문 앞이면 F 는 그 문을 지난다(way — domain/officeSpaces.ts). 그런 문은 여닫는 환기구가 아니다.
 * - 맞닿은 다른 공간으로 난 보통 문 곁이면(걸어서 넘는 문 — door) F 는 그 문을 지나 건너편 문 앞까지 걷는다(walk). 달리 할 일이
 *   없을 때만이다: 보드 · 창문 · 앉을 자리가 닿으면 그쪽이 먼저다(그 문은 걸어서도 넘는다).
 * - 이동키로 걸어서 그 문을 막 넘은 참이면(walkedThrough) 그 문은 잠깐 할 일이 아니다 — 조금 늦게 누른 F 가 도로 들여보내지 않게.
 *
 * 숫자키: 1 화이트보드 · 2 공지 게시판 · 3 일정표. 어디에 서 있든 바로 연다. 내 자리 화면은 숫자키가 없다(v1.163.0 — 내 자리에 앉아 F 로만 연다.
 * 사람에게 하는 일의 메뉴의 4 들기와 꼬였다). 누가 숫자키를 받는지는 officeNumberKey 하나가 정한다: F 로 연 메뉴가 열려 있으면 메뉴의 것,
 * 사람과 놀이 중이거나 메뉴가 막 저절로 닫혔으면 아무것도 열지 않고, 그 밖에는 바로 열기다.
 */
import { OFFICE_WALL_HEIGHT } from '../../../shared/officeLayout.ts';
import type { OfficeFacing, OfficeWallItem, OfficeWallSide } from '../../../shared/officeLayout.ts';
import { isOfficeBoardKind, officeBoardNumber } from '../../../shared/officeBoards.ts';
import { OFFICE_CAT_NAME } from '../../../shared/officeCat.ts';
import type { OfficeBoardKind } from '../../../shared/officeBoards.ts';
import type { OfficeDeedAsk } from '../../../shared/officeDeed.ts';
import type { OfficePlayNote } from './officePlayTypes.ts';
import { officeWallHides } from './officeCamera.ts';
import type { OfficeEye } from './officeCamera.ts';
import { officeVentRun } from './officeGas.ts';
import { officeRayIntoBox, officeRoomAt } from './officeGrid.ts';
import type { OfficeGrid } from './officeGrid.ts';
import { officeWallItemRun } from './officeRooms.ts';
import { OFFICE_WALL_THICKNESS } from './officeWalls.ts';
import type { OfficeAim, OfficeRay } from './officeRooms.ts';

/** 사무실 위에 열려 있는 것. board 는 보드 패널, desk 는 내 자리 화면, mydesk 는 내 책상 꾸미기(옆 패널 — 3차 3-5), spot 은 책상 하나의 창(낙서 · 쪽지 · 책상 위 물건), cat 은 고양이 수첩. */
export type OfficeOpenKind = 'board' | 'desk' | 'mydesk' | 'spot' | 'records' | 'options' | 'habitat' | 'cat';

export interface OfficeFState {
  open: OfficeOpenKind | null;
  /** 손을 잡고 있거나(hand) 사람을 들고 있다(carry). thing 은 책상 위 물건을 들고 있고, cat 은 고양이를 안고 있고, rod 는 고양이 낚싯대를 들고 있다. */
  holding: 'hand' | 'carry' | 'thing' | 'cat' | 'rod' | null;
  /** 들고 있는 물건의 제자리(주인의 책상) 곁인지. */
  homeBeside?: boolean;
  /** 남이 나를 들었거나(carried) 내 손을 이끈다(led), 또는 날아가거나 누워 있다(tumble). */
  held?: 'carried' | 'led' | 'tumble' | null;
  seated: boolean;
  /** 앉아 있는 의자가 내 자리인지. */
  seatIsMine: boolean;
  /** 보고 있는 쪽. U 가 북쪽(벽 쪽)이다. */
  facing: OfficeFacing;
  /** F 가 닿는 보드(벽붙이 id). 없으면 null. */
  board: string | null;
  /** F 가 닿는 창문·테라스 문과 그것이 붙은 벽의 방향. 없으면 null. 보드와 둘 다 닿을 때는 더 가까운 쪽만 넣는다. */
  vent: { id: string; side: OfficeWallSide } | null;
  /** F 가 닿는 사람(계정 id). 없으면 null. */
  person: string | null;
  /** F 가 닿는 바닥의 물건(id — domain/officeSpot.ts 의 OfficeDeskThing). */
  thing?: string | null;
  /** 그 물건이 그 사람(person)보다 나에게 가까운지. */
  thingFirst?: boolean;
  /** F 가 닿는 남의 책상의 주인(계정 id). */
  spot?: string | null;
  /** 내 자리에 앉을 수 있을 만큼 가까이 서 있는지. */
  nearMySeat: boolean;
  /** 내 의자에 걸어 다니는 남이 앉아 있는지(그 사람이 내 책상에서 그리는 중 — 그때 내 자리 곁의 F 는 인사가 아니라 내 자리 화면이다). 앱만 켜 둔 사람이 그려진 것은 세지 않는다(예전처럼 앉으면 비킨다). */
  mySeatTaken?: boolean;
  /** 누구나 앉는 자리(소파 · 스툴 · 벤치)에 앉을 수 있을 만큼 가까이 서 있는지. */
  nearSeat?: boolean;
  /** F 가 닿는, 다른 공간으로 가는 문(벽붙이 id). 없으면 null. */
  way?: string | null;
  /** 곁에 서 있는, 맞닿은 다른 공간으로 난 보통 문(벽붙이 id — domain/officeSpaces.ts 의 officeSpaceDoorNear). 없으면 null. */
  door?: string | null;
  /** 이동키를 누른 채 걸어서 다른 공간으로 막 넘어온 참인지(officeWalkedThroughLeft). 그동안 door 는 할 일이 아니다. */
  walkedThrough?: boolean;
  /** 동료의 의자를 끌고 있는지(그때의 F 는 밀기 — domain/officeChairGame.ts). */
  towing?: boolean;
  /** 운동 기구 위에 있거나 올라서기를 확인받는 중인지(그때의 F 는 운동 끝내기 · 그만두기 — render/BaePlay.ts). */
  exercising?: boolean;
  /** F 가 닿는, 앉을 자리가 남은 보드게임 테이블(가구 id). 없으면 null. */
  club?: string | null;
  aquarium?: {id:string; ahead:boolean} | null;
  /** F 가 닿는 비어 있는 운동 기구(가구 id). 남이 쓰고 있는 기구는 넣지 않는다 — 그 위의 사람에게 인사가 된다. */
  gym?: string | null;
  /** F 가 닿는 빨간 사이렌(가구 id). 없으면 null. */
  siren?: string | null;
  /** F 가 닿는, 동료가 앉아 있는 의자의 그 동료(계정 id). 없으면 null. person 과 같은 사람이면 그 사람은 사람이 아니라 이 의자다(인사는 눌러서). */
  chair?: string | null;
  /** 남의 책상(spot)을 마주 보는 쪽. 동료의 의자(chair)와 둘 다 닿을 때 이쪽을 보고 있으면 책상 보기다. */
  spotFace?: OfficeFacing | null;
  /** 바로 앞의 고양이에게 F 로 할 일: 쓰다듬기만(pet — 남에게 안겨 있거나 높은 데 있다) · 꾹 누르면 안기도(hold) · 나에게 가져온 선물 받기(gift) · 첫 만남의 상자 열기(open). */
  cat?: OfficeCatReach | null;
  /** 앞은 아니지만 곁에 와 있는, 나에게 온 고양이(찾아왔다 · 마중 나왔다 · 선물을 가져왔다). 달리 할 일이 없을 때만 F 다. */
  catBeside?: OfficeCatReach | null;
}

/** open 은 아기 고양이가 든 상자를 여는 것이다(아직 만나지 않은 사람의 화면에만 있다). */
export type OfficeCatReach = 'pet' | 'hold' | 'gift' | 'open';

export type OfficeFAction =
  | { type: 'close' }
  | { type: 'release' }
  | { type: 'throw' }
  | { type: 'stand' }
  /** 내 자리 화면을 연다. standing 이면 서서 연다(내 의자에 남이 앉아 있다 — 앉지 않는다). */
  | { type: 'desk'; standing?: true }
  | { type: 'board'; id: string }
  | { type: 'vent'; id: string }
  /** 다른 공간(테라스 ↔ 실내)으로 가는 문을 지난다. */
  | { type: 'way'; id: string }
  | { type: 'person'; id: string }
  | { type: 'sit' }
  /** 가까운 소파 · 스툴 · 벤치에 앉는다. 내 자리가 닿으면 내 자리가 먼저다. */
  | { type: 'rest' }
  /** 맞닿은 다른 공간(테라스 ↔ 실내)으로 난 보통 문을 걸어서 지난다. 달리 할 일이 없을 때만. */
  | { type: 'walk'; id: string }
  /** 든 물건을 보고 있는 쪽으로 던진다 · 제자리(주인의 책상)에 둔다. */
  | { type: 'toss' }
  | { type: 'home' }
  /** 바닥의 물건을 집는다. */
  | { type: 'thing'; id: string }
  /** 남의 책상 하나의 창을 연다(id 는 그 주인). */
  | { type: 'spot'; id: string }
  /** 끌고 있는 의자를 민다. */
  | { type: 'push' }
  /** 운동을 끝내고 기구에서 내려온다(올라서기를 확인받는 중이면 그만둔다). */
  | { type: 'gymOff' }
  /** 보드게임 테이블(id)에 앉는다. */
  | { type: 'club'; id: string }
  | { type: 'aquarium'; id: string }
  /** 비어 있는 운동 기구(id)에 올라선다. */
  | { type: 'gym'; id: string }
  /** 동료(id)가 앉아 있는 의자를 끈다. */
  | { type: 'chair'; id: string }
  /** 빨간 사이렌(id)을 울린다. */
  | { type: 'siren'; id: string }
  /** 앞의 고양이를 쓰다듬는다(does 가 hold 면 꾹 눌러 안을 수도 있다) · 선물을 받는다 · 첫 만남의 상자를 연다. */
  | { type: 'cat'; does: OfficeCatReach }
  /** 안고 있는 고양이를 내려놓는다(까만 고양이는 꾹 누르면 던지려 든다 — render/OfficeCat.ts 의 downKey) · 들고 있는 낚싯대를 휘두른다. */
  | { type: 'catDown' }
  | { type: 'swing' };

/** 그 벽을 마주 보는 쪽. */
const FACING_WALL: Readonly<Record<OfficeWallSide, OfficeFacing>> = { N: 'U', S: 'D', W: 'L', E: 'R' };

/** 지금 F 를 누르면 무엇이 되는지. 할 일이 없으면 null. */
export function officeFAction(state: OfficeFState): OfficeFAction | null {
  if (state.open === 'board') return { type: 'close' };
  // 보드 외의 창에서는 뒤에 있는 사물이나 사람에게 F 동작을 보내지 않는다.
  if (state.open !== null) return null;
  // 들렸거나 손을 잡혔으면 F 로 내려오고 놓는다(굴러가는 동안에는 아무 일도 없다).
  if (state.held) return state.held === 'tumble' ? null : { type: 'release' };
  if (state.holding === 'hand') return { type: 'release' };
  if (state.holding === 'carry') return { type: 'throw' };
  if (state.holding === 'thing') return state.homeBeside ? { type: 'home' } : { type: 'toss' };
  if (state.holding === 'cat') return { type: 'catDown' };
  if (state.holding === 'rod') return { type: 'swing' };
  // 하던 일이 먼저다(든 것과 같은 자리): 끌고 있는 의자는 밀고, 올라선 운동 기구에서는 내려온다.
  if (state.towing) return { type: 'push' };
  if (state.exercising) return { type: 'gymOff' };
  if (state.seated) return state.seatIsMine ? { type: 'desk' } : { type: 'stand' };
  // 닿는 사람이 바로 그 닿는 의자에 앉아 있는 동료면 사람이 아니라 의자다(14 — v1.168.0 처럼 그 의자가 인사를 이긴다). 앉은 사람에게 할 일은
  // 인사 하나뿐이라(domain/officePlay.ts 의 acts) 사람으로 먼저 잡으면 그 의자를 끌 자리가 없다 — 바닥을 눌러 설 수 있는 자리(칸의 한가운데)에서
  // 그 의자에 닿으면(1.35칸) 손도 늘 닿는다(1.25칸).
  // 그 사람에게 하는 인사는 그 사람을 눌러서 한다(OfficeStage 의 onPlayPress).
  const person = state.person && state.person === state.chair ? null : state.person;
  if (state.aquarium?.ahead && !person) return { type:'aquarium', id:state.aquarium.id };
  if (state.board && (!person || state.facing === 'U')) return { type: 'board', id: state.board };
  if (state.way && !person) return { type: 'way', id: state.way };
  if (state.vent && (!person || state.facing === FACING_WALL[state.vent.side])) return { type: 'vent', id: state.vent.id };
  // 내 의자에 남이 앉아 있으면(내 책상에서 그리는 중) 내 자리 곁의 F 는 그 사람에게 인사가 아니라 내 자리 화면이다 — 서서 연다.
  if (state.nearMySeat && state.mySeatTaken) return { type: 'desk', standing: true };
  if (person && !(state.thing && state.thingFirst)) return { type: 'person', id: person };
  if (state.thing) return { type: 'thing', id: state.thing };
  if (state.nearMySeat) return { type: 'sit' };
  if (state.cat) return { type: 'cat', does: state.cat };
  if (state.aquarium) return { type: 'aquarium', id: state.aquarium.id };
  if (state.club) return { type: 'club', id: state.club };
  if (state.gym) return { type: 'gym', id: state.gym };
  if (state.nearSeat) return { type: 'rest' };
  // 걸어서 넘는 문 곁에서 F 가 헛돌지 않게(예전에는 '…로 가는 문'이라고만 알리고 F 는 아무 일도 하지 않았다).
  if (state.door && !state.walkedThrough) return { type: 'walk', id: state.door };
  // 끝 쪽: 책상 곁 · 의자 곁은 늘 있는 자리라 다른 일을 가리지 않게. 둘 다 닿으면 그 책상 쪽을 보고 있을 때만 책상이다.
  if (state.spot && (!state.chair || state.facing === state.spotFace)) return { type: 'spot', id: state.spot };
  if (state.chair) return { type: 'chair', id: state.chair };
  if (state.siren) return { type: 'siren', id: state.siren };
  return state.catBeside ? { type: 'cat', does: state.catBeside } : null;
}

/**
 * 그 F 가 창을 여는지: 보드 · 내 자리 화면(서서 여는 것도) · 남의 책상 하나의 창 · 보드게임 테이블(게임 화면 — 사진 모드도 끝난다).
 * 사진 모드인 동안 무대는 이런 F 만 받지 않는다(OfficeStage 의 onKeyDown — 찍는 사이에 창이 열려 사진 패널을 가리지 않게). 앉기 · 일어나기 ·
 * 내려오기 · 손 놓기 · 던지기 · 의자 밀기 · 운동 끝내기처럼 창을 열지 않는 F 는 사진 모드에서도 된다. 사람에게 하는 일의 메뉴는 무대 위의
 * 작은 고르기라 창으로 치지 않는다(열려 있으면 그 키는 메뉴의 것이다).
 */
export function officeFOpensWindow(action: OfficeFAction | null): boolean {
  return action?.type === 'board' || action?.type === 'desk' || action?.type === 'spot' || action?.type === 'club' || action?.type === 'aquarium';
}

/**
 * 이동키로 걸어서 문을 넘은 뒤 이만큼(초)은, 그 키를 누르고 있는 동안 F 가 방금 넘은 문을 도로 넘지 않는다.
 * 곧장 걸으면 0.4초, 비스듬히 걸으면 0.55초면 그 문의 곁(F 가 닿는 데)을 벗어난다 — 걸어 나가는 동안을 넉넉히 덮는 값이다.
 */
export const OFFICE_WALKED_THROUGH_SECONDS = 0.9;
/** 키를 먼저 떼고 조금 늦게 누른 F 도 같다: 떼고도 이만큼(초)까지는 더 쉰다. 그 뒤의 F 는 돌아오는 F 다. */
export const OFFICE_WALKED_THROUGH_LET_GO = 0.25;

/**
 * 그 남은 시간(초). 한 장마다 한 번 부른다: crossed 는 이번 장에 걸어서 다른 공간으로 넘었는지, walking 은 이동키로 걷고 있는지.
 * 키를 놓으면 남은 시간이 OFFICE_WALKED_THROUGH_LET_GO 까지로 줄어 흘러간다(그동안 무대가 쉬면 안 된다 — OfficeStage 의 busy). F · 누르기가 만든 길로 건너간 것은 이동키로 걷는 중이 아니라 여기에 들지 않는다 — 그때의 F 는 돌아오는 F 다.
 */
export function officeWalkedThroughLeft(left: number, crossed: boolean, walking: boolean, dt: number): number {
  if (!walking) return Math.max(0, Math.min(left, OFFICE_WALKED_THROUGH_LET_GO) - dt);
  return crossed ? OFFICE_WALKED_THROUGH_SECONDS : Math.max(0, left - dt);
}

/** 사람에게 하는 일의 이름(메뉴의 글). */
export const OFFICE_ACT_NAMES: Readonly<Record<OfficeDeedAsk, string>> = { hi: '인사', five: '하이파이브', hand: '손잡기', lift: '들기' };

/**
 * 화면 아래의 한 줄 안내. names 는 보드·사람·여닫는 곳의 이름과, 그것이 지금 열려 있는지. acts 는 그 사람에게 지금 할 수 있는 것.
 * thing 은 물건을 부르는 말('배한솔 님의 머그컵' · '내 머그컵'), desk 는 책상 주인의 이름, left 는 내 책상에 낙서나 쪽지가 걸려 있는지(그러면 책상을
 * 눌렀을 때 꾸미기가 아니라 온 것이 열린다), carried 는 내가 들려 있는지(그때의 release 는 내려오기다).
 * 의자(chair)는 person 이 그 동료의 이름이고 again 은 밀어 둔 의자를 다시 잡는 것인지, push 의 power 는 밀 힘의 단계(0 이면 적지 않는다),
 * gymOff 의 checking 은 아직 올라서기를 확인받는 중인지, gym · siren 의 machine 은 그 가구의 이름이다. busy 는 F 가 할 일이 없을 때만
 * 쓰는 안내다: 닿는 운동 기구를 남이 쓰고 있으면 그 이름('러닝머신 사용 중'). cat 은 F 가 닿는 고양이의 이름, rides 는 아기 고양이를 머리에 태우고 있는지,
 * flings 는 꾹 누르면 던지려 드는 고양이를 안고 있는지, clung 은 그 고양이가 내 얼굴에 달라붙어 있는지.
 * refuses 는 '장난 받지 않기'를 켠 사람의 이름이다(v1.170.0): 사람(person)에게는 인사만 되는 까닭을 덧붙이고, F 가 할 일이 없을 때는 닿는 의자에 앉은
 * 그 사람을 끌 수 없는 까닭을 알린다(busy 가 먼저다). 내가 장난을 받지 않는 중이라 막힌 것은 여기에 적지 않는다(화면 위의 표시가 알린다).
 */
export function officeFPrompt(
  action: OfficeFAction | null,
  names: {
    board?: string; person?: string; acts?: readonly OfficeDeedAsk[]; vent?: string; ventOpen?: boolean; way?: string; myDesk?: boolean; left?: boolean; thing?: string; desk?: string; carried?: boolean;
    again?: boolean; power?: number; checking?: boolean; machine?: string; busy?: string; refuses?: string; cat?: string; rides?: boolean; flings?: boolean; clung?: boolean;
  } = {},
): string {
  if (!action) return names.busy ? `${names.busy} 사용 중` : names.refuses ? `${names.refuses} 님은 장난을 받지 않아요` : '';
  switch (action.type) {
    case 'close': return 'F 닫기';
    // 손을 잡은 쪽도 잡힌 쪽도 F 와 Esc 가 놓는다. 들린 쪽은 내려온다(이동키로는 빠져나오지 않는다).
    case 'release': return names.carried ? 'F · Esc 내려오기' : 'F · Esc 손 놓기';
    case 'throw': return 'F 던지기 · 바닥을 누르면 그쪽으로 · Esc 내려놓기';
    case 'stand': return 'F 일어나기';
    case 'aquarium': return 'F 사무실 수족관 보기';
    // 내 자리 앞에 내 책상이 있으면(myDesk) 책상을 눌러 꾸밀 수 있다는 것도 알린다. 서서 열 때(내 의자에 남이 앉아 있다)는 일어날 것이 없다.
    case 'desk': return `F 내 자리 화면 열기${names.myDesk ? ` · 책상을 누르면 ${names.left ? '온 것 보기' : '책상 꾸미기'}` : ''}${action.standing ? '' : ' · 움직이면 일어납니다'}`;
    case 'board': return `F ${names.board ?? '보드'} 보기`;
    case 'vent': return `F ${names.vent ?? '창문'} ${names.ventOpen ? '닫기' : '열기'}`;
    case 'way': case 'walk': return `F ${names.way ?? '테라스'}로`;
    case 'person': {
      const who = `F ${names.person ?? '동료'} 님`, acts = names.acts ?? [];
      // 하이파이브는 메뉴에만 적는다(한 줄에 다 늘어놓으면 길다).
      return acts.length > 1 ? `${who}과 ${acts.filter((act) => act !== 'five').map((act) => OFFICE_ACT_NAMES[act]).join(' · ')}` : `${who}에게 인사${names.refuses ? ' · 장난은 받지 않아요' : ''}`;
    }
    case 'sit': return 'F 내 자리에 앉기';
    case 'rest': return 'F 앉기';
    case 'toss': return 'F 던지기 · 바닥을 누르면 그쪽으로 · Esc 내려놓기';
    case 'home': return 'F 제자리에 두기 · 바닥을 누르면 던지기 · Esc 내려놓기';
    case 'thing': return `F ${names.thing ?? '물건'} 집기`;
    case 'spot': return `F ${names.desk ?? '동료'} 님 책상 보기`;
    // 끄는 동안 Esc 는 의자를 바로 제자리에 놓는다.
    case 'push': return `F 의자 밀기${names.power ? ` · 힘 ${names.power}단계` : ''} · Esc 제자리로`;
    case 'gymOff': return names.checking ? '운동 기구 확인 중 · F 취소' : 'F 운동 끝내기 · 이동 키로 내려오기';
    // 게임방을 연다(v1.170.0 — 탁자에 앉는 것은 판이 시작될 때다).
    case 'club': return 'F 보드게임 열기';
    case 'gym': return `F ${names.machine ?? '운동 기구'} 시작`;
    case 'chair': return `F ${names.person ?? '동료'} 님 의자 ${names.again ? '다시 잡기' : '끌기'}`;
    case 'siren': return `F ${names.machine ?? '빨간 사이렌'} 울리기`;
    case 'cat': return action.does === 'open' ? 'F 상자 열어 보기' : action.does === 'gift' ? `F ${OFFICE_CAT_NAME}의 선물 받기` : `F ${names.cat ?? OFFICE_CAT_NAME} 쓰다듬기${action.does === 'hold' ? ' · 꾹 누르면 안기' : ''}`;
    case 'catDown':
      if (names.clung) return 'F · Esc 떼어 내기';
      return names.rides ? 'F · Esc 머리에서 내려 주기 · 앉으면 내려와요' : names.flings ? 'F 내려놓기 · 꾹 누르면 던지기 · 바닥을 누르면 그쪽에' : 'F · Esc 내려놓기 · 바닥을 누르면 그쪽에';
    case 'swing': return 'F 낚싯대 휘두르기 · 바닥을 누르면 그쪽으로 · Esc 넣기';
  }
}

// ─── 사람에게 하는 일의 메뉴 ───

/** 메뉴가 열린 동안의 키: 고르기(차례) · 위아래 · 정하기 · 닫기. 메뉴의 키가 아니면 null(이동키면 메뉴를 닫고 걷는다 — OfficeStage). */
export type OfficeActKey = number | 'up' | 'down' | 'enter' | 'close' | null;

/**
 * 숫자키 1~4 는 메뉴의 차례다(그동안 보드를 바로 여는 숫자키보다 먼저 — 무대는 숫자키를 officeNumberKey 로 먼저 가른다). 다른 키와 함께 누른 것은
 * 받지 않는다. 키의 위치로 읽는다.
 */
export function officeActKey(event: { code: string; keyCode?: number; isComposing?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean }): OfficeActKey {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const digit = /^(?:Digit|Numpad)([1-4])$/.exec(event.code);
  if (digit) return Number(digit[1]) - 1;
  switch (event.code) {
    case 'ArrowUp': return 'up';
    case 'ArrowDown': return 'down';
    case 'Enter': case 'NumpadEnter': return event.isComposing || event.keyCode === 229 ? null : 'enter';
    case 'Escape': case 'KeyF': return 'close';
    default: return null;
  }
}

/** 남이 나에게 한 일, 또는 내가 하자던 것(asked)이 안 된 것을 아래 안내 줄에 알리는 한 줄. */
export function officePlayNoteText(kind: OfficePlayNote['kind'], name: string, asked: OfficeDeedAsk = 'lift'): string {
  const who = `${name || '동료'} 님`;
  switch (kind) {
    case 'hi': return `${who}이 인사했어요`;
    case 'lifted': return `${who}이 들었어요. Esc 로 내려와요`;
    case 'led': return `${who}이 손을 잡았어요. Esc 로 놓아요`;
    case 'no': return asked === 'hand' ? `지금은 ${who}의 손을 잡을 수 없어요` : asked === 'lift' ? `지금은 ${who}을 들 수 없어요` : `지금은 ${who}에게 할 수 없어요`;
  }
}

// ─── 보드에 닿는지 ───

/** 벽에서 남쪽으로 이만큼 안에 서 있으면 F 가 그 벽의 보드에 닿는다(칸). */
export const OFFICE_BOARD_REACH = 2.3;
/** 보드의 양 끝에서 옆으로 이만큼 벗어나도 닿는다(칸). */
export const OFFICE_BOARD_SIDE = 0.4;

/**
 * 지금 볼 수 있는 보드인지: 붙을 수 있는 북쪽 벽에 붙어 있고, 그 벽이 나를 가려 내려가 있지 않다.
 * eye 는 카메라의 자리 — 벽이 어디까지 가리는지는 시점에 따라 다르다(officeWallHides). 아래의 함수들도 같은 값을 받는다.
 */
function shownBoard(grid: OfficeGrid, item: OfficeWallItem, me: { x: number; z: number }, eye?: OfficeEye | null): boolean {
  if (!isOfficeBoardKind(item.kind) || item.side !== 'N') return false;
  const run = officeWallItemRun(grid, item);
  return !!run && !officeWallHides(run, me, eye);
}

/** 보드의 그림이 벽의 앞면에서 떠 있는 거리(칸) — 그리는 쪽(render/OfficeScene.ts 의 addBoard)과 같은 값이다. */
const BOARD_FACE = 0.06;

/**
 * 북쪽 벽에 건 보드의 그림이 실제로 그려지는 깊이(z). 바깥벽은 벽 선이 곧 앞면이고, 방 사이 벽은 경계선 위에 서 있어 앞면이
 * 벽 두께의 절반만큼 방 안쪽이다(그리는 쪽과 같은 규칙). 마우스가 가리키는 자리와 화면의 자리는 이 깊이에서 잰다 — 벽 선에서
 * 재면 위에서 내려다볼수록 그림과 어긋난다(기울기 80 에서 방 사이 벽의 보드는 그림의 아래 절반이 눌리지 않았다).
 * 붙을 수 없는 자리의 것이면 벽 선 그대로.
 */
export function officeBoardFaceZ(grid: OfficeGrid, item: OfficeWallItem): number {
  const run = officeWallItemRun(grid, item);
  return item.line + (run && run.other >= 0 ? OFFICE_WALL_THICKNESS / 2 : 0) + BOARD_FACE;
}

/**
 * F 가 닿는 보드: 내가 서 있는 방의 북쪽 벽에 걸려 있고, 그 앞(남쪽) OFFICE_BOARD_REACH 안에 서 있어야 한다.
 * 여러 개가 닿으면 내가 그 앞에 서 있는 것(보드의 폭 안), 다음으로 옆으로 덜 벗어난 것. 벽 너머의 방에 걸린 보드는 닿지 않는다.
 */
export function officeBoardInReach(grid: OfficeGrid, items: readonly OfficeWallItem[], me: { x: number; z: number }, eye?: OfficeEye | null): OfficeWallItem | null {
  const cx = Math.floor(me.x), cz = Math.floor(me.z), room = officeRoomAt(grid, cx, cz);
  if (room < 0) return null;
  let best: OfficeWallItem | null = null, bestOff = Infinity, bestMid = Infinity;
  for (const item of items) {
    if (!shownBoard(grid, item, me, eye)) continue;
    const run = officeWallItemRun(grid, item);
    if (!run || run.room !== room) continue;
    const depth = me.z - item.line;
    if (depth < 0 || depth > OFFICE_BOARD_REACH || me.x < item.from - OFFICE_BOARD_SIDE || me.x > item.to + OFFICE_BOARD_SIDE) continue;
    // 벽까지의 칸이 모두 같은 방이어야 한다(오목한 방에서 빈 땅 너머의 벽을 잡지 않게).
    let clear = true;
    for (let z = item.line; z < cz; z++) if (officeRoomAt(grid, cx, z) !== room) { clear = false; break; }
    if (!clear) continue;
    // 보드의 폭에서 옆으로 벗어난 거리(그 앞에 서 있으면 0). 같으면 가운데가 가까운 쪽.
    const off = Math.max(0, item.from - me.x, me.x - item.to), mid = Math.abs(me.x - (item.from + item.to) / 2);
    if (off < bestOff - 1e-9 || (Math.abs(off - bestOff) <= 1e-9 && mid < bestMid)) { best = item; bestOff = off; bestMid = mid; }
  }
  return best;
}

/**
 * 마우스가 가리키는 보드(보드의 판을 가리켜야 한다 — 벽 발치의 바닥은 걷는 자리다). 카메라에 더 가까운 서 있는 벽이
 * 그 앞을 가리고 있으면 null. 마우스에서 뻗은 선(aim.ray)이 없으면 null.
 */
export function officeBoardAimed(grid: OfficeGrid, items: readonly OfficeWallItem[], aim: OfficeAim, me: { x: number; z: number }, eye?: OfficeEye | null): OfficeWallItem | null {
  const ray = aim.ray;
  if (!ray || Math.abs(ray.dz) < 1e-6) return null;
  const at = (line: number) => { const t = (line - ray.oz) / ray.dz; return { t, x: ray.ox + t * ray.dx, y: ray.oy + t * ray.dy }; };
  let best: OfficeWallItem | null = null, bestT = Infinity;
  for (const item of items) {
    if (!shownBoard(grid, item, me, eye)) continue;
    const hit = at(officeBoardFaceZ(grid, item));
    if (hit.t <= 0 || hit.t >= bestT || hit.x < item.from || hit.x > item.to || hit.y < item.y0 || hit.y > item.y1) continue;
    best = item; bestT = hit.t;
  }
  if (!best) return null;
  // 카메라는 남쪽에 있다: 보드보다 남쪽(line 이 큰)의 서 있는 가로 벽이 선을 먼저 막으면 가려진 것이다.
  for (const run of grid.walls) {
    if (run.side !== 'N' || run.line <= best.line || officeWallHides(run, me, eye)) continue;
    const hit = at(run.line);
    if (hit.t > 0 && hit.t < bestT && hit.x >= run.from && hit.x <= run.to && hit.y >= 0 && hit.y <= OFFICE_WALL_HEIGHT) return null;
  }
  return best;
}

// ─── 창문·테라스 문에 닿는지 ───

/** 벽에서 방 안쪽으로 이만큼 안에 서 있으면 F 가 그 벽의 창문·테라스 문에 닿는다(칸). */
export const OFFICE_VENT_REACH = 1.9;
/** 양 끝에서 옆으로 이만큼 벗어나도 닿는다(칸). */
export const OFFICE_VENT_SIDE = 0.5;
/** 남쪽 턱 위의 유리 띠를 가리킬 때 받아 주는 높이(칸): 벽 선에 세운 면에서 이 높이까지. 띠가 가늘어서 그 앞의 바닥도 조금 받아 준다. */
const SOUTH_STRIP_TOP = 0.6;
/** 그렇게 받아 주는 바닥은 턱 앞 이만큼(칸)까지다 — 그 너머는 어느 시점에서든 걷는 자리다(옆에서 볼수록 같은 높이가 더 먼 바닥을 덮는다). */
const SOUTH_STRIP_FLOOR = 0.5;
/** 남쪽 턱과 그 위에 얹은 유리 띠를 합친 높이(칸): 턱 0.35 + 띠 0.1 — 그리는 쪽(render/OfficeScene.ts 의 addVent)과 같은 값이다. */
const SOUTH_STRIP_DRAWN = 0.45;

export function officeVentName(kind: OfficeWallItem['kind']): string {
  return kind === 'terrace' ? '테라스 문' : '창문';
}

const alongX = (side: OfficeWallSide) => side === 'N' || side === 'S';

/**
 * 북쪽 벽의 테라스 문(벽면의 그림)이 내 캐릭터를 가리는지 — 벽과 같은 잣대(officeWallHides)를 그 문의 폭과 높이로 잰다.
 * **문은 벽이 내려가도 서 있다**: 벽이 나를 가려 내려가도 테라스 문은 남고, 그 문이 나를 가릴 자리에 서 있는 동안만 벽과 함께 숨는다.
 * 그리는 쪽(render/OfficeScene.ts 의 stepWalls)과 누르는 쪽(officeVentAimed)이 이 함수 하나로 정한다 — 보이는 문은 눌리고, 숨은 문은 안 눌린다.
 */
export function officeTerraceDoorHides(item: Pick<OfficeWallItem, 'line' | 'from' | 'to' | 'y1'>, me: { x: number; z: number }, eye?: OfficeEye | null): boolean {
  return officeWallHides({ line: item.line, from: item.from, to: item.to }, me, eye, item.y1);
}

/**
 * F 가 닿는 창문·테라스 문: 내가 서 있는 방의 바깥벽에 붙어 있고, 그 벽에서 방 안쪽으로 OFFICE_VENT_REACH 안에 서 있어야 한다.
 * 네 방향의 벽 모두 같다. 여러 개가 닿으면 내가 그 앞에 서 있는 것, 다음으로 옆으로 덜 벗어난 것.
 */
export function officeVentInReach(grid: OfficeGrid, items: readonly OfficeWallItem[], me: { x: number; z: number }): OfficeWallItem | null {
  const cx = Math.floor(me.x), cz = Math.floor(me.z), room = officeRoomAt(grid, cx, cz);
  if (room < 0) return null;
  let best: OfficeWallItem | null = null, bestOff = Infinity, bestMid = Infinity;
  for (const item of items) {
    const run = officeVentRun(grid, item);
    if (!run || run.room !== room) continue;
    const flat = alongX(item.side), near = item.side === 'N' || item.side === 'W';
    const across = flat ? me.z : me.x, along = flat ? me.x : me.z;
    const depth = near ? across - item.line : item.line - across;
    if (depth < 0 || depth > OFFICE_VENT_REACH || along < item.from - OFFICE_VENT_SIDE || along > item.to + OFFICE_VENT_SIDE) continue;
    // 벽까지의 칸이 모두 같은 방이어야 한다(오목한 방에서 빈 땅 너머의 벽을 잡지 않게).
    const mine = flat ? cz : cx, edge = near ? item.line : item.line - 1;
    let clear = true;
    for (let c = Math.min(mine, edge); c <= Math.max(mine, edge); c++) if (officeRoomAt(grid, flat ? cx : c, flat ? c : cz) !== room) { clear = false; break; }
    if (!clear) continue;
    const off = Math.max(0, item.from - along, along - item.to), mid = Math.abs(along - (item.from + item.to) / 2);
    if (off < bestOff - 1e-9 || (Math.abs(off - bestOff) <= 1e-9 && mid < bestMid)) { best = item; bestOff = off; bestMid = mid; }
  }
  return best;
}

/** 보드와 창문·테라스 문이 둘 다 닿을 때 F 가 잡는 쪽: 그 가운데까지 옆으로 더 가까운 것. 같으면 보드. */
export function officeNearerOnWall(me: { x: number; z: number }, board: OfficeWallItem | null, vent: OfficeWallItem | null): 'board' | 'vent' | null {
  if (!board) return vent ? 'vent' : null;
  if (!vent) return 'board';
  const mid = (item: OfficeWallItem) => Math.abs((alongX(item.side) ? me.x : me.z) - (item.from + item.to) / 2);
  return mid(vent) < mid(board) ? 'vent' : 'board';
}

/**
 * 마우스가 가리키는 창문·테라스 문(그 그림을 가리켜야 한다). 나를 가려 내려가 있는 벽의 창문(테라스 문은 내려간 벽에도 서 있다 —
 * 그 문이 나를 가릴 때만 숨는다: officeTerraceDoorHides), 카메라에 더 가까운 서 있는 가로 벽에
 * 가려진 것은 null. 남쪽 벽에서는 턱 위의 유리 띠를 가리킨다. 마우스에서 뻗은 선(aim.ray)이 없으면 null.
 *
 * 남쪽 턱의 띠는 벽 선이 아니라 그 너머(남쪽)의 턱 위에 얹혀 있다. 벽 선에 세운 면만으로 재면 기본 시점에서만 그림과 맞는다 —
 * 위에서 내려다볼수록 그려진 띠가 그 면에서 벗어나고(기울기 70 위로는 띠 전체가 안 눌렸다), 옆에서 볼수록 그 면이 앞의 바닥을
 * 한 칸까지 덮는다. 그래서 그려진 턱과 띠의 상자를 가리켜도 그 창이고, 면으로 받아 주는 바닥은 턱 앞 반 칸까지다.
 */
export function officeVentAimed(grid: OfficeGrid, items: readonly OfficeWallItem[], aim: OfficeAim, me: { x: number; z: number }, eye?: OfficeEye | null): OfficeWallItem | null {
  const ray = aim.ray;
  if (!ray) return null;
  let best: OfficeWallItem | null = null, bestT = Infinity;
  for (const item of items) {
    const run = officeVentRun(grid, item);
    if (!run) continue;
    const flat = alongX(item.side);
    // 나를 가려 내려간 벽의 창문은 벽과 함께 숨는다. 테라스 문은 서 있다 — 그 문이 나를 가릴 때만 함께 숨는다(그리는 쪽과 같은 잣대).
    if (item.side === 'N' && officeWallHides(run, me, eye) && (item.kind !== 'terrace' || officeTerraceDoorHides(item, me, eye))) continue;
    const south = item.side === 'S', d = flat ? ray.dz : ray.dx;
    let t = Infinity;
    if (Math.abs(d) >= 1e-6) {
      const on = (item.line - (flat ? ray.oz : ray.ox)) / d;
      const along = flat ? ray.ox + on * ray.dx : ray.oz + on * ray.dz, y = ray.oy + on * ray.dy;
      const y0 = south ? 0 : item.y0, y1 = south ? Math.min(SOUTH_STRIP_TOP, SOUTH_STRIP_FLOOR * Math.abs(ray.dy / d)) : item.y1;
      if (on > 0 && along >= item.from && along <= item.to && y >= y0 && y <= y1) t = on;
    }
    if (south) t = Math.min(t, officeRayIntoBox(ray, item.from, item.to, 0, SOUTH_STRIP_DRAWN, item.line, item.line + OFFICE_WALL_THICKNESS));
    if (t >= bestT) continue;
    best = item; bestT = t;
  }
  return best && !standingWallBefore(grid, ray, bestT, me, eye) ? best : null;
}

/** 서 있는 가로 벽(나를 가려 내려간 벽은 빼고)이 선을 자리 limit 보다 먼저 막는지. 카메라는 남쪽에 있다 — 그러면 그 뒤의 것은 가려진 것이다. */
function standingWallBefore(grid: OfficeGrid, ray: OfficeRay, limit: number, me: { x: number; z: number }, eye?: OfficeEye | null): boolean {
  if (Math.abs(ray.dz) < 1e-6) return false;
  for (const run of grid.walls) {
    if (run.side !== 'N' || officeWallHides(run, me, eye)) continue;
    const t = (run.line - ray.oz) / ray.dz;
    if (t <= 0 || t >= limit - 1e-6) continue;
    const x = ray.ox + t * ray.dx, y = ray.oy + t * ray.dy;
    if (x >= run.from && x <= run.to && y >= 0 && y <= OFFICE_WALL_HEIGHT) return true;
  }
  return false;
}

// ─── 걸어서 넘는 문을 누르기 ───

/** 문틀이 벽의 앞뒤로 나온 만큼(칸) — 그리는 쪽(render/OfficeScene.ts 의 문틀 기둥 · 윗막이)과 같은 값이다. */
const DOOR_FRAME_OUT = 0.03;

/**
 * 마우스가 가리키는 보통 문: 선이 문틀이 선 자리(폭 · 높이 · 벽 두께)를 지나면 그 문이다. 여럿이면 카메라에 가까운 것, 더 가까운 서 있는
 * 가로 벽에 가려졌으면 null. 마우스에서 뻗은 선(aim.ray)이 없으면 null.
 * **문 너머로 비쳐 보이는 바닥이 어디인지는 보지 않는다** — 낮춘 벽에 서 있는 문은 문틀 사이로 내가 선 방의 바닥이 보이고, 옆에서 본
 * 문은 문 옆의 바닥이 보인다. 바닥으로만 정하면 문을 눌렀는데 방 안의 그 바닥으로 걷거나 아무 일도 없다.
 * doors 의 y1 은 그려진 문의 높이다(난간의 문은 officeDoorTop).
 */
export function officeDoorAimed(grid: OfficeGrid, doors: readonly OfficeWallItem[], aim: OfficeAim, me: { x: number; z: number }, eye?: OfficeEye | null): OfficeWallItem | null {
  const ray = aim.ray;
  if (!ray) return null;
  const out = OFFICE_WALL_THICKNESS / 2 + DOOR_FRAME_OUT;
  let best: OfficeWallItem | null = null, bestT = Infinity;
  for (const door of doors) {
    const t = alongX(door.side)
      ? officeRayIntoBox(ray, door.from, door.to, door.y0, door.y1, door.line - out, door.line + out)
      : officeRayIntoBox(ray, door.line - out, door.line + out, door.y0, door.y1, door.from, door.to);
    if (t < bestT) { best = door; bestT = t; }
  }
  return best && !standingWallBefore(grid, ray, bestT, me, eye) ? best : null;
}

// ─── 숫자키와 가장자리 단추 ───

/**
 * 바로 여는 것. desk(내 자리 화면)는 숫자키와 단추가 없다 — '사무실을 열면 내 자리 화면부터'(OfficeView)만 이 길로 연다(내 자리에 앉혀 놓고 연다).
 * 걸어 다니다 내 자리 화면을 여는 길은 내 자리에 앉아 F 하나다.
 */
export type OfficeQuickTarget = OfficeBoardKind | 'desk';

export const OFFICE_QUICK_TARGETS: ReadonlyArray<{ key: string; target: OfficeBoardKind; name: string }> = [
  { key: '1', target: 'whiteboard', name: '화이트보드' },
  { key: '2', target: 'notice', name: '공지 게시판' },
  { key: '3', target: 'calendar', name: '일정표' },
];

/** 숫자키(글자판 위의 숫자와 숫자판) → 바로 열 것. Ctrl·Alt·Shift 와 함께 누른 것은 받지 않는다. 키의 위치(event.code)로 읽는다. */
export function officeQuickTarget(event: { code: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean }): OfficeBoardKind | null {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return null;
  const match = /^(?:Digit|Numpad)([1-9])$/.exec(event.code);
  return match ? OFFICE_QUICK_TARGETS[Number(match[1]) - 1]?.target ?? null : null;
}

/**
 * 메뉴가 저절로 닫힌 뒤(상대가 멀어졌다 · 할 일이 없어졌다) · F 가 메뉴 없이 곧바로 인사한 뒤, 이만큼(초)은 숫자키가 아무것도 열지 않는다 —
 * 메뉴의 번호를 누르려던 키가 보드를 열지 않게.
 */
export const OFFICE_NUMBER_REST = 1;

/**
 * 무대가 키의 주인일 때(domain/officeInput.ts 의 officeKeyOwner 가 'stage') 숫자키 하나를 누가 받는가 — 규칙은 이것 하나다:
 *  1) F 로 연 고르기(사람에게 하는 일의 메뉴 — menu)가 열려 있으면 그것의 차례다(act, 0 부터). 메뉴에 없는 번호여도 메뉴가 삼킨다.
 *  2) 사람과 놀이 중이면(들고 있다 · 손을 잡았다 · 답을 기다린다 · 들렸다 · 손을 잡혔다 · 굴러간다 — playing) 또는 메뉴가 막 저절로 닫혔으면
 *     (resting) 아무것도 열지 않고 삼킨다(rest). 보드를 열면 든 사람을 놓치고, 메뉴의 번호로 누른 것이 보드를 연다.
 *  3) 그 밖에는 바로 열기(quick)다. 바로 열 것이 없는 숫자는 null(무대가 쓰지 않는다).
 * 숫자키가 아니거나 다른 키와 함께 누른 것은 null.
 */
export function officeNumberKey(
  event: { code: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean },
  at: { menu: boolean; playing: boolean; resting: boolean },
): { to: 'act'; index: number } | { to: 'rest' } | { to: 'quick'; target: OfficeBoardKind } | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code);
  if (!digit) return null;
  if (at.menu) return { to: 'act', index: Number(digit[1]) - 1 };
  const target = officeQuickTarget(event);
  if (!target) return null;
  return at.playing || at.resting ? { to: 'rest' } : { to: 'quick', target };
}

/**
 * 숫자키와 단추가 여는 보드: 그 종류 가운데 번호가 가장 작은 것(화이트보드라면 1번 = 기존 공유 화이트보드).
 * 벽에 붙어 있지 못한 것(벽이 없어진 자리)은 세지 않는다. 없으면 null.
 */
export function officeQuickBoard(grid: OfficeGrid, items: readonly OfficeWallItem[], kind: OfficeBoardKind): OfficeWallItem | null {
  let best: OfficeWallItem | null = null, bestN = Infinity;
  for (const item of items) {
    if (item.kind !== kind || item.side !== 'N' || !officeWallItemRun(grid, item)) continue;
    const n = officeBoardNumber(item.id, kind) ?? 1000;
    if (n < bestN) { best = item; bestN = n; }
  }
  return best;
}
