/**
 * 무대의 다른 사람들 — 누구를 어디에 세우고(그림), 머리 위에 이름과 말풍선을 띄우는 일을 한 묶음으로 쥔다. 통로는 모른다: 받은 소식
 * (OfficeLiveEvent)을 그대로 넣어 주면 된다. 걷는 계산과 '누구를 어떻게 그리나'는 domain/officeRemote.ts 에 있다.
 *
 * 한 장마다 무대가 부르는 차례: step(걷고 세운다) → 카메라 → walkers(문을 열 사람들) → layTags(이름 · 말풍선을 그 자리에 놓는다).
 * 아무도 없으면 어느 것도 하는 일이 없고, 화면에 더한 것도 없다(글의 층은 처음 쓸 때 만든다).
 *
 * 글(이름 · 말풍선)은 도트 그림이 아니라 무대 위의 HTML 이다. 겉모습은 office-live.css 가 맡는다:
 *   .office-people      { position:absolute; inset:0; overflow:hidden; pointer-events:none; user-select:none; }
 *   .office-person-name { position:absolute; left:0; top:0; max-width:160px; padding:0 6px; border-radius:6px; overflow:hidden; text-overflow:ellipsis;
 *                         background:rgb(var(--color-bg-card) / 0.82); color:rgb(var(--color-text-primary)); font-size:11px; line-height:16px; white-space:nowrap; }
 *   .office-person-name[hidden] { display:none; }
 *   .office-bubble.office-person-say { width:max-content; max-width:240px; white-space:normal; overflow-wrap:anywhere; }
 *   .office-person-say > span { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:4; overflow:hidden; }
 * 말풍선은 '뿡~'의 것(.office-bubble)에 클래스 하나를 더한 것이다. 네 줄을 넘으면 … 으로 줄인다(그래서 글을 span 에 담는다).
 * 한 사람이 이어 말하면 말 하나에 말풍선 하나씩, 가장 새 것이 머리 쪽에 오게 최근 OFFICE_SAY_LINES 개까지 위로 쌓는다(v1.163.0 — 겹치는 글을
 * 쌓는 규칙 officeStackSpeeches 그대로다).
 * 자리는 여기서 transform 으로 옮긴다: left · top · transform 을 쓰는 규칙과 움직임(animation · transition)을 이 셋에 걸지 않는다.
 * 사람끼리 하는 일(들기 · 던지기 …)이 도는 동안에는 걷기 계산 위에 그 모습(OfficePose — poseOf)을 얹어 그린다. 이름 · 말풍선 · 문을 여는 자리도
 * 그 모습의 것이고, 걷기 계산의 자리는 그대로 두었다가 풀려날 때 place 로 옮긴다. 놀이가 띄우는 짧은 말('쿵' · '으아아')은 quip 이다.
 * 둘 다 읽어 주지 않는다(aria-hidden) — 이름은 움직일 때마다 바뀌는 표시이고, 말은 채팅 목록이 읽어 준다.
 * 이름 줄에는 접두사(.office-title)를, 그 위에는 도전과제 칭호(.or-title)를 놓는다. 좁으면 이름이 먼저 남고 접두사가 줄어든다.
 * 내 머리 위에는 접두사나 칭호가 있거나 보드게임에 참여하는 동안만 이름표가 뜬다.
 */
import { BaePeerMotion } from './BaeMotion.ts';
import { officeActsPeers } from '../domain/officeActsPeers.ts';
import type { OfficeActsPeers } from '../domain/officeActsPeers.ts';
import type { OfficeOnce } from '../domain/officeActs.ts';
import { OFFICE_IDLE } from '../domain/officeActsTurn.ts';
import type { OfficeDoing } from '../domain/officeActsTurn.ts';
import type { ClubInvite } from '../club/clubInvite.ts';
import { OFFICE_TEXEL } from '../../../shared/officeLayout.ts';
import type { OfficeFacing, OfficeProp } from '../../../shared/officeLayout.ts';
import type { OfficeLiveEvent, OfficeLiveMove } from '../../../shared/officeLive.ts';
import type { OfficeTitle } from '../../../shared/officeTogether.ts';
import type { OfficeRecordBadge } from '../domain/officeRecordBadge.ts';
import { decodeOfficeBadge } from '../domain/officeBadgeWire.ts';
import type { OfficeSeat } from '../domain/officeFurniture.ts';
import type { OfficePlayPerson, OfficePose } from '../domain/officePlayTypes.ts';
import type { OfficeGrid } from '../domain/officeGrid.ts';
import type { OfficeWalker } from '../domain/officeMove.ts';
import {
  applyOfficeMove, createOfficeRemote, officeRemoteAt, officeRemoteGoing, officeRemoteRunning, officeRemoteStopped, officeSeatsByOwner, officeShownAs, rerouteOfficeRemote, stepOfficeRemote,
} from '../domain/officeRemote.ts';
import type { OfficeRemote } from '../domain/officeRemote.ts';
import { OFFICE_FACINGS, officeArtFromPalette, officeDefaultPaletteFor } from '../domain/officeSprite.ts';
import { paintSpeechCloud } from './speechCloud.ts';
import { officeEdgeSpeech } from './officeEdgeSpeech.ts';
import type { OfficeArt } from '../domain/officeSprite.ts';
import { SEATED_DROP } from './OfficeScene.ts';
import type { OfficePerson, OfficeScene } from './OfficeScene.ts';

/**
 * 세울 수 있는 한 사람: 계정 id, 이름, 그 사람이 그린 캐릭터(아직 안 그렸으면 null — 계정마다 정해진 기본 모습), 이름 옆의 칭호(없으면 null),
 * 이 PC 의 화면에만 있는 시험용 인물인지, 계정에 '장난 받지 않기'를 켜 두었는지(v1.170.0 — 앱만 켜 둔 동안에 쓴다. 사무실을 보는 동안은 통로의 표시를 따른다).
 */
export interface OfficeShownPerson { id: string; name: string; avatar: OfficeArt | null; title?: OfficeTitle | null; dummy?: true; noPrank?: true }

/** 무대의 지금. 부를 때마다 새로 묻는다. */
export interface OfficePeopleAround {
  grid: OfficeGrid;
  seats: readonly OfficeSeat[];
  props: readonly OfficeProp[];
  /** 내 계정 id · 내가 앉은 자리(서 있으면 null) · 내 자리. 내 말풍선과, 남이 겹쳐 앉지 않게 하는 데 쓴다. */
  me: string;
  sitting: string | null;
  walker: Pick<OfficeWalker, 'x' | 'z'>;
  /** 어항을 보고 있다: 다른 공간에 있어 화면에 없는 사람의 동작도 재생한다(그 어항에 비칠 수 있다). */
  glass?: boolean;
  /** 내가 뜬 높이(놀이 · 들썩임)와 누운 각. */
  pose?: Pick<OfficePose, 'lift' | 'roll'> & Partial<Pick<OfficePose, 'x' | 'z'>> | null;
  /** 움직임을 줄였는가. 내 동작의 그림이 몸 위로 올라간 점의 수(내 이름표 · 말풍선이 비킨다). */
  reduce?: boolean;
  rise?: number;
}

type OfficePeopleActs = Pick<OfficeActsPeers, 'of' | 'heard' | 'subscribe'> & Partial<Pick<OfficeActsPeers, 'worn'>>;
export interface OfficePeopleOptions {
  wake?(): void;
  /** 동료들의 액팅을 내주는 곳(기본은 사무실의 하나 — domain/officeActsPeers.ts). */
  acts?: OfficePeopleActs;
  scene: Pick<OfficeScene, 'addPerson' | 'removePerson' | 'setPersonArt' | 'placePerson' | 'showPerson' | 'smokePerson'>;
  host: HTMLElement;
  /** 그림판. 이름표를 놓을 때 그 자리를 한 장에 한 번만 재려고 받는다(없으면 project 가 부를 때마다 잰다). */
  canvas?: HTMLCanvasElement;
  around(): OfficePeopleAround;
  /** 놀이 중인 사람의 모습(domain/officePlay.ts). 놀이 중이 아니면 null — 걷기 계산 그대로 그린다. */
  poseOf?(id: string): OfficePose | null;
  chairPose?(id: string): OfficePose | null;
  /** 그 사람이 문 담배의 불씨(domain/officeSmoke.ts). 물고 있지 않으면 null. */
  emberOf?(id: string): number | null;
  /** 걷기 · 앉기 말고 그 사람이 지금 하고 있는 일(그린 동작을 고르는 데만 쓴다 — domain/officeActsTurn.ts). */
  doingOf?(id: string): Pick<OfficeDoing, 'scene' | 'jump' | 'smoking'>;
  /** 세계의 한 점이 화면의 어디인지(브라우저 좌표). up 은 화면의 위쪽으로 올릴 칸 수. 아직 그린 적이 없으면 null. */
  project(x: number, y: number, z: number, up: number, bounds?: DOMRect): { x: number; y: number } | null;
  /** 무대 위에 늘 떠 있는 것들(위쪽 단추 줄 · 공기 표시 · 날씨 · 접어 둔 대기실)의 자리(브라우저 좌표). 파티 구함과 말풍선이 그 밑에 깔리지 않게 비킨다. */
  covers?(): ReadonlyArray<{ left: number; right: number; top: number; bottom: number }>;
}

/** 한 장의 결과: 그린 사람이 아직 움직인다(깨어 있어야 한다) · 보이는 것이 달라졌다(그려야 한다) · 누가 앉거나 일어났다(자리 이름표). */
export interface OfficePeopleStep { moving: boolean; changed: boolean; seats: boolean }

/** 말풍선이 떠 있는 시간(초). */
export const OFFICE_SAY_SECONDS = 5;
/**
 * 한 사람의 머리 위에 함께 떠 있는 말(채팅)의 수(v1.163.0). 빠르게 이어 친 말이 앞의 것을 바로 지우지 않고 머리 위에 쌓인다 — 가장 새 말이 머리에
 * 가장 가깝고, 앞의 말은 그 위로 올라간다. 말마다 제 시간(OFFICE_SAY_SECONDS)이 지나면 내려가고, 넘치면 가장 오래된 것부터 내려간다.
 */
export const OFFICE_SAY_LINES = 3;
/** 짧은 말('뿡~')이 떠 있는 시간과, 들썩이는 시간(초). 나도 남도 같다. */
export const OFFICE_QUIP_SECONDS = 1.4, OFFICE_HOP_SECONDS = 0.2;
/** 들썩이는 높이(칸). left 는 남은 시간. */
export const officeHopLift = (left: number): number => (left > 0 ? Math.sin(left / OFFICE_HOP_SECONDS * Math.PI) * 0.14 : 0);
/** 이름 · 말풍선의 아래 끝이 발에서 화면의 위쪽으로 몇 칸인지(머리 바로 위 — '뿡~'과 같다), 화면 안에 있는지 보는 점(얼굴). */
const HEAD_UP = 1.4, FACE_UP = 0.9;
/** 몸이 도는 축(발에서 몸의 가운데까지)과 몸 너비의 절반(칸). */
const MIDDLE_UP = 0.75, HALF_WIDE = 0.37;
/**
 * 글의 아래 끝을 발에서 화면의 위쪽으로 몇 칸에 둘지. 누우면 몸의 위 끝이 낮아지고, 구르는 동안에는 몸을 따라간다.
 * rise: 도는 동작의 그림이 몸의 맨 위(1.5칸)보다 올라가는 점의 수 — 가장 높은 점 바로 위에 둔다.
 */
export const officeHeadUp = (roll = 0, rise = 0): number => (roll === 0 ? (rise ? 1.5 + rise / OFFICE_TEXEL : HEAD_UP) : MIDDLE_UP + (HEAD_UP - MIDDLE_UP) * Math.abs(Math.cos(roll)) + HALF_WIDE * Math.abs(Math.sin(roll)));
/** 글끼리, 글과 무대 가장자리 사이의 틈(px). */
const GAP = 4;
/** 이름표 하나가 말풍선 아래에서 차지하는 높이(틈 2px 까지). 이름표가 없으면 0. */
const officeTagRoom = (tag: { h: number } | null | undefined): number => (tag?.h ? tag.h + 2 : 0);

interface Link {
  remote: OfficeRemote;
  badge: OfficeRecordBadge | null;
  motion?: BaePeerMotion;
  /** 마지막으로 움직인 차례(0 = 아직). */
  order: number;
  /** 장난을 받는다(새 버전이고 '장난 받지 않기'를 켜지 않았다 — 통로가 준 j). */
  plays: boolean;
  /** 액팅을 계정에 두는 앱이다(통로가 준 m). 옛 앱이면 실시간으로 온 묶음만 쓴다 — 계정의 것은 그 사람이 새 앱에서 올린 옛것일 수 있다. */
  keeps: boolean;
}
type Nameplate = { name: string; title: OfficeTitle | null; badge: OfficeRecordBadge | null };
/** mark 에는 이름을 뺀 모든 줄의 내용을 담는다. text 와 함께 같으면 글을 다시 만들지 않는다. */
interface Tag { el: HTMLElement; text: string; mark: string; w: number; h: number; at: string }
type ClubBot = { id: string; name: string; x: number; z: number; dir: OfficePlayPerson['dir'] };
interface Stood {
  source: OfficeArt;
  badge: OfficeRecordBadge | null;
  motion?: BaePeerMotion;
  /** 앱만 켜 둔 동안(접속이 없다)의 재생: 앉아 있기. */
  own?: BaePeerMotion;
  as: 'walk' | 'seat'; person: OfficePerson; art: OfficeArt | null;
  x: number; z: number; seated: boolean; seat: string | null; lift: number; roll: number;
  /** 그려 둔 모습(보이지 않으면 ''). 같으면 다시 그리지 않는다. */
  look: string;
  name: Tag | null;
  /** 들썩이는 남은 시간(초). */
  hop: number;
}
/** short: 잠깐 뜨는 짧은 말이다(채팅이 먼저다). */
interface Speech { shape?:string; back:HTMLElement; layout?:string; label:HTMLElement; el: HTMLElement; short: boolean; left: number; w: number; h: number; at: string }

const sameMove = (a: OfficeLiveMove, b: OfficeLiveMove) => JSON.stringify(a) === JSON.stringify(b);
const sameArt = (a: OfficeArt | null, b: OfficeArt | null) => a === b || (!!a && !!b && OFFICE_FACINGS.every((dir) => {
  const one = a[dir], other = b[dir];
  return one === other || (one.w === other.w && one.h === other.h && one.data.every((value, i) => value === other.data[i]));
}));

/** 글 하나가 차지하는 네모: x 가운데 · y 아래 끝(화면의 점)과 크기. */
interface TextBox { x: number; y: number; w: number; h: number }

/**
 * 앞 장에서 쌓은 모습(v1.175.0). 걸어 다니는 사람들의 표시를 장마다 처음부터 다시 쌓으면 한 점 차이로 위아래가 뒤바뀌어 계속 튄다(셋이 파티를
 * 모으며 1분 걷는 흉내에서 267번). 그래서 쌓는 순서는 뚜렷하게(SWAP) 앞서야 바꾸고, 한번 올라간 것은 넉넉히(ROOM) 비켜야 내려온다.
 */
export interface OfficeStackMemory { order: string[]; lifted: Set<string> }
export const officeStackMemory = (): OfficeStackMemory => ({ order: [], lifted: new Set() });
const SWAP = 16, ROOM = 14;

/**
 * 겹치는 글을 위로 쌓는다. 주는 것은 저마다의 새 아래 끝이다. 화면에서 더 아래에 선(가까운) 사람의 것이 제자리를 지키고, 그것을 덮는 것이
 * 그 위로 올라간다. still 은 벌써 놓여 움직이지 않는 것들(말풍선에게는 이름표)이다: 모두가 그것을 비킨다. memory 와 저마다의 id 를 주면 앞 장의
 * 모습을 되도록 지킨다.
 */
export function officeStackSpeeches(boxes: ReadonlyArray<TextBox & { id?: string }>, still: readonly TextBox[] = [], memory?: OfficeStackMemory): number[] {
  const bottoms = boxes.map((box) => box.y), placed = [...still], order = boxes.map((_, i) => i).sort((a, b) => boxes[b].y - boxes[a].y);
  const id = (i: number) => boxes[i].id ?? String(i), lifted = new Set<string>();
  if (memory) {
    const known = new Map(memory.order.map((one, rank) => [one, rank]));
    // 앞 장의 순서에서 시작해 뚜렷하게 앞선 이웃끼리만 바꾼다. 새로 온 것은 제 높이의 자리에 끼운다.
    const kept = order.filter((i) => known.has(id(i))).sort((a, b) => known.get(id(a))! - known.get(id(b))!);
    for (let pass = 0; pass < kept.length; pass++) for (let k = 1; k < kept.length; k++) {
      if (boxes[kept[k]].y - boxes[kept[k - 1]].y > SWAP) [kept[k - 1], kept[k]] = [kept[k], kept[k - 1]];
    }
    for (const i of order) if (!known.has(id(i))) {
      const at = kept.findIndex((other) => boxes[other].y < boxes[i].y);
      kept.splice(at < 0 ? kept.length : at, 0, i);
    }
    order.splice(0, order.length, ...kept);
    memory.order = order.map(id);
  }
  for (const at of order) {
    const { x, y, w, h } = boxes[at], room = memory?.lifted.has(id(at)) ? ROOM : 0;
    for (;;) {
      const under = placed.find((other) => Math.abs(other.x - x) < (other.w + w) / 2 + room && bottoms[at] > other.y - other.h - GAP && bottoms[at] - h < other.y + GAP);
      if (!under) break;
      bottoms[at] = under.y - under.h - GAP;
    }
    if (bottoms[at] < y) lifted.add(id(at));
    placed.push({ x, y: bottoms[at], w, h });
  }
  if (memory) memory.lifted = lifted;
  return bottoms;
}

/** 여러 사람이 작은 게임판을 둘러싸면 앞자리 이름표가 뒷자리 얼굴 위에 온다.
 * 같은 줄은 양쪽으로 조금 벌리고, 그래도 가려지는 자리만 자기 머리 옆의 빈 곳으로 옮긴다. */
export function officeBoardLabels(tags: readonly (TextBox & { face: number })[], width: number): TextBox[] {
  const result: TextBox[] = [], occupied = tags.map(({ x, y, face }) => ({ x, y: y + face + GAP, w: face, h: face }));
  for (const i of tags.map((_, index) => index).sort((a,b) => tags[a].y - tags[b].y)) {
    const tag = tags[i], { x, y, w, h } = tag;
    const row = tags.filter(other => other !== tag && Math.abs(other.y-y) < h && Math.abs(other.x-x) < (other.w+w)/2 + GAP);
    const preferred = row.reduce((pos, other) => pos + Math.sign(x-other.x) * ((other.w+w)/2 + GAP - Math.abs(other.x-x))/2, x);
    let best = Infinity, point: TextBox = tag;
    for (const bottom of [y, y + Math.min(h + GAP, tag.face)]) {
      const obstacles = occupied.filter(o => bottom > o.y-o.h-GAP && bottom-h < o.y+GAP);
      const positions = [preferred, ...obstacles.flatMap(o => [o.x-(o.w+w)/2-GAP, o.x+(o.w+w)/2+GAP])];
      for (const pos of positions) {
        const gap = w/2+GAP, center = Math.max(gap, Math.min(width-gap,pos));
        const score = Math.abs(center-preferred) + (bottom-y);
        if (score >= best || Math.abs(center-x)>w/2+tag.face+14) continue;
        if (obstacles.some(o => Math.abs(center-o.x) < (o.w+w)/2+GAP-.01)) continue;
        best=score; point={x:center,y:bottom,w,h};
      }
    }
    result[i] = point;
    occupied.push(point);
  }
  return result;
}

export class OfficePeople {
  private freezePlayers = new Set<string>();
  private playing = new Set<string>();
  private boardPlayers: ReadonlyMap<string, string> = new Map();
  private boardSelfName = '';
  private invites: ReadonlyMap<string,ClubInvite> = new Map();
  private join?: (invite:ClubInvite)=>void;
  private selfName = '';
  private clubBots = new Map<string, ClubBot & { avatar: null; moving: false; walkT: 0 }>();

  /** 연습 상대는 그림과 이름표만 잠시 올린다. 접속·책상 명단에 넣거나 사람의 자리를 막지 않는다. */
  setClubBots(bots: readonly ClubBot[]): void {
    this.clubBots.clear();
    for (const bot of bots) if (!this.hasMember(bot.id)) {
      this.clubBots.set(bot.id, { ...bot, avatar: null, moving: false, walkT: 0 });
    }
  }

  /** 이름표와 같은 요소 안에 표시하므로 높이에 상태 줄까지 들어간다. 말풍선은 그 위에 쌓인다. */
  setBoardPlayers(labels: ReadonlyMap<string, string>, selfName = '', invites:ReadonlyMap<string,ClubInvite>=new Map(), join?:(invite:ClubInvite)=>void): void {
    this.invites=invites;
    this.join=join;
    this.boardPlayers = new Map(labels);
    this.boardSelfName = selfName || '나';
  }

  /** 같은 사람이 여러 PC에서 접속했을 때 화면에 그리는 접속 한 곳의 자리만 센다. */
  clubOccupants(): { id: string; seat: string }[] {
    const { me } = this.options.around(), here = this.here();
    return this.list.flatMap(({ id }) => {
      const seat = id !== me && here.get(id)?.remote.seat;
      return seat ? [{ id, seat }] : [];
    });
  }

  /** 게임 참여자는 게임의 위치만 덮어쓰고, 기존 아바타와 말풍선을 그대로 그린다. */
  setFreezePlayers(ids: readonly string[]) { this.freezePlayers = new Set(ids); }
  setIceMatch(ids: readonly string[]) { this.playing = new Set(ids); }
  hasMember(id: string) { return this.list.some(p => p.id === id); }
  private readonly options: OfficePeopleOptions;
  private list: readonly OfficeShownPerson[] = [];
  /** 위의 list 를 이루는 둘: 명단의 사람들과 시험용 인물들. */
  private members: readonly OfficeShownPerson[] = [];
  private dummies: readonly OfficeShownPerson[] = [];
  private links = new Map<string, Link>();
  private online: ReadonlySet<string> = new Set();
  /** 명단 가운데 계정에 '장난 받지 않기'를 켜 둔 사람(v1.170.0). */
  private refusing: ReadonlySet<string> = new Set();
  private readonly stood = new Map<string, Stood>();
  /** 사람마다 떠 있는 말풍선(오래된 것부터). 짧은 말은 혼자 뜬다 — 채팅이 떠 있으면 짧은 말은 뜨지 않고, 채팅이 오면 짧은 말은 내려간다. */
  private readonly speeches = new Map<string, Speech[]>();
  private order = 0;
  /** 사람마다의 자리와, 그것을 센 가구 목록(같은 목록이면 다시 세지 않는다). */
  private own: ReadonlyMap<string, OfficeSeat> = new Map();
  private ownFrom: unknown = null;
  /** 남이 앉아 있는 자리(id → 어떻게 그린 사람인지). */
  private sat: ReadonlyMap<string, 'walk' | 'seat'> = new Map();
  private layer: { root: HTMLElement; names: HTMLElement; says: HTMLElement } | null = null;
  /** 칭호와 게임 상태가 바뀌어도 내 이름표는 하나만 쓴다. */
  private mine: { name: Tag | null; profile: Nameplate | null } = { name: null, profile: null };
  /** 이름표와 말풍선을 쌓은 앞 장의 모습. */
  private readonly piled = { names: officeStackMemory(), says: officeStackMemory() };
  /** 머리에서 얼마나 떨어져 그려 두었나(열쇠는 이름표 'n' · 말풍선 's' + 계정). 새 자리로는 튀지 않고 미끄러진다. */
  private readonly offs = new Map<string, { x: number; y: number }>();
  /** 무대 위에 떠 있는 것들의 자리(무대 안의 점). 0.5초마다 다시 잰다. */
  private covers: Array<{ left: number; right: number; top: number; bottom: number }> = [];
  private coversLeft = 0;

  private readonly acts: OfficePeopleActs;
  private readonly unwatchActs: () => void;

  constructor(options: OfficePeopleOptions) {
    this.options = options;
    this.acts = options.acts ?? officeActsPeers;
    this.unwatchActs = this.acts.subscribe(() => options.wake?.());
  }

  /** 세울 수 있는 사람들(명단). 이름과 그림만 본다 — 정말 세울지는 통로의 소식이 정한다. */
  sync(list: readonly OfficeShownPerson[]): void {
    this.members = list; this.list = this.dummies.length > 0 ? [...list, ...this.dummies] : list;
    this.refusing = new Set(list.filter((one) => one.noPrank).map((one) => one.id));
  }
  /** 이 PC 의 화면에만 있는 시험용 인물들(domain/officeDummies.ts). 명단과 따로 받아 두어, 명단이 바뀌어도 남는다. */
  syncDummies(list: readonly OfficeShownPerson[]): void { this.dummies = list; this.sync(this.members); }

  /** 칭호가 없을 때도 보드게임 중에는 이름을 표시한다. */
  self(mine: Nameplate | null, name=''): void {
    this.selfName=name;
    this.mine.profile = mine;
  }

  /** 통로의 소식 하나. 보이는 것이 달라질 수 있는 소식이면 true. */
  apply(event: OfficeLiveEvent): boolean {
    if (event.t === 'motion') {
      const link = this.links.get(event.s);
      if (link?.keeps && event.frame.n) this.acts.heard(link.remote.u, event.frame.n);
      if (!link || (!link.motion && !link.keeps && !event.frame.p)) return false;
      link.motion ??= new BaePeerMotion(() => {
        if (this.links.get(event.s) === link) this.options.wake?.();
      });
      link.motion.receive(event.frame);
      return true;
    }
    if (event.t === 'here') {
      const next = new Map<string, Link>();
      for (const person of event.people) {
        const { s, u, at } = person, known = this.links.get(s), link = known?.remote.u === u ? known : { remote: createOfficeRemote({ s, u }, at), order: 0, plays: false, keeps: false, badge: null };
        link.plays = person.j === 1;
        link.keeps = person.m === 1;
        link.badge = decodeOfficeBadge(person.b);
        // 이미 아는 접속의 '지금'은 움직임으로도 왔던 것이다: 같은 것을 다시 따르면 걷던 사람이 출발한 자리로 돌아간다.
        if (link !== known) this.follow(link, at);
        else if (!sameMove(link.remote.told, at)) { this.follow(link, at); link.order = ++this.order; }
        next.set(s, link);
      }
      this.links = next;
    } else if (event.t === 'move') {
      const link = this.links.get(event.s);
      if (!link) return false;
      // 새 사람이 들어오면 통로가 저마다의 마지막 소식을 모두에게 한 번 더 보낸다. 이미 하고 있는 일이라 다시 따르지 않는다(걷던 사람이
      // 출발한 자리로 돌아간다) — 아직 그러고 있다는 말로만 듣는다. 움직인 것도 아니니 접속의 차례도 그대로다.
      if (sameMove(link.remote.told, event.move)) { link.remote.quiet = 0; return false; }
      this.follow(link, event.move);
      link.order = ++this.order;
    } else if (event.t === 'online') this.online = new Set(event.ids);
    else if (event.t === 'status' && !event.on && this.links.size > 0) this.links.clear();
    else return false;
    return true;
  }

  private follow(link: Link, move: OfficeLiveMove): void {
    const { grid, seats } = this.options.around();
    applyOfficeMove(link.remote, move, grid, seats);
  }

  /** 배치가 바뀌었다: 남들의 길과 앉은 자리를 새 배치에 맞춘다. */
  reroute(): void {
    if (this.links.size === 0) return;
    const { grid, seats } = this.options.around();
    for (const { remote } of this.links.values()) rerouteOfficeRemote(remote, grid, seats);
  }

  /** 사람마다 지금 그릴 접속: 같은 사람이 둘로 들어와 있으면 마지막에 움직인 쪽. */
  private here(): Map<string, Link> {
    const here = new Map<string, Link>();
    for (const link of this.links.values()) if (link.order >= (here.get(link.remote.u)?.order ?? 0)) here.set(link.remote.u, link);
    return here;
  }

  /** 사무실을 보고 있는 남들(놀이 계산이 본다 — domain/officePlayTypes.ts). 자리는 걷기 계산의 것이다. 이름을 모르는 사람은 세지 않는다. */
  present(): OfficePlayPerson[] {
    if (this.links.size === 0) return [];
    const { me } = this.options.around(), here = this.here();
    return this.list.flatMap(({ id, dummy }) => {
      const link = id === me ? undefined : here.get(id);
      if (!link) return [];
      const told = link.remote.told;
      const boost = told.k === 'g' || told.k === 'p' ? told.boost : undefined;
      return [{ u: id, ...officeRemoteAt(link.remote), seated: told.k === 'c', plays: link.plays, ...(boost ? { boost } : {}), ...(dummy ? { dummy } : {}) }];
    });
  }

  /** 통로에 있는 남들이 선 자리와 앉은 자리(고양이의 셈이 본다). 이름을 아직 모르는 사람도 센다 — 떠난 사람으로 여기지 않게. 시험용 인물은 이 화면에만 있으니 뺀다. */
  spots(): Array<{ u: string; x: number; z: number; seat: string | null }> {
    if (this.links.size === 0) return [];
    const { me } = this.options.around(), fake = new Set(this.list.flatMap(({ id, dummy }) => (dummy ? [id] : [])));
    return [...this.here()].flatMap(([u, { remote }]) => {
      if (u === me || fake.has(u)) return [];
      const { x, z } = officeRemoteAt(remote);
      return [{ u, x, z, seat: remote.seat }];
    });
  }

  /** 지금 무대에 그려진 동료의 입과 불씨 위치를 찾을 때만 쓴다. */
  smokingActor(id: string) { return this.stood.get(id)?.person; }

  trailPixels(id: string) {
    const one = this.stood.get(id);
    if (!one?.person.mesh.visible) return;
    return one.source[one.person.frame[0] as keyof OfficeArt];
  }

  /** 그 사람이 사무실을 보고 있는지(이름을 아직 몰라도 된다). */
  knows(id: string): boolean { return [...this.links.values()].some(({ remote }) => remote.u === id); }

  /** 그 접속에서 마지막으로 들은 소식. 모르는 접속이면 null. */
  told(s: string): OfficeLiveMove | null { return this.links.get(s)?.remote.told ?? null; }

  /** 그 접속의 사람(계정 id)과 걷기 계산의 자리. 모르는 접속이면 null. */
  linked(s: string): { u: string; spot: { x: number; z: number; dir: OfficePlayPerson['dir'] } } | null {
    const remote = this.links.get(s)?.remote;
    return remote ? { u: remote.u, spot: { x: remote.walker.x, z: remote.walker.z, dir: remote.walker.dir } } : null;
  }

  /**
   * 놀이에서 풀려난 사람을 걷기 계산의 그 자리로 옮긴다(미끄러지지 않고 바로). 그 사람의 PC 가 보내는 다음 소식이 올 때까지 거기 서 있다.
   * 그 자리에 섰다는 소식을 들은 것으로 친다 — 앞서 들은 옛 소식이 한 번 더 와도(새 사람이 들어올 때) 새 소식이면 그대로 따른다.
   */
  place(id: string, spot: { x: number; z: number; dir: OfficePlayPerson['dir'] }): void {
    const link = this.here().get(id);
    if (!link) return;
    this.follow(link, { v: 1, x: Math.round(spot.x * 100) / 100 + 0, z: Math.round(spot.z * 100) / 100 + 0, k: 's', d: spot.dir });
    link.remote.lag = { x: 0, z: 0, left: 0 };
  }

  inGame(id: string) { return this.boardPlayers.has(id) || this.playing.has(id) || this.freezePlayers.has(id); }

  /**
   * 의자를 끌 수 있는 동료: 사무실을 보며 실제로 의자에 앉은 동료와, 사무실 밖(다른 화면)에서 일하는 동료. 보드게임 자리는 뺀다.
   * 사무실을 보는 동료는 그 사람의 '장난 받기' 설정(같이 있기의 표시)을 따르고, 앱만 켜 둔 동료는 계정에 적힌 설정을 따른다(v1.170.0 —
   * 서버 글 2026-12-20-office-noprank.sql 이 없는 서버에서는 알 길이 없어 v1.169.0 처럼 끌 수 있다).
   */
  chairRiders(): Map<string, string> { return this.seated(false); }
  /** 의자에 앉아 있지만 장난을 받지 않아 끌 수 없는 동료(F 안내 줄이 까닭을 알린다). 고르는 규칙은 chairRiders 와 같다. */
  chairRefusers(): Map<string, string> { return this.seated(true); }
  /** 그 사람이 장난을 받지 않는가: 사무실을 보는 동안은 통로의 표시, 앱만 켜 둔 동안은 계정에 적힌 설정. */
  refuses(id: string): boolean {
    const link = this.here().get(id);
    return link ? !link.plays : this.refusing.has(id);
  }
  private seated(refused: boolean): Map<string, string> {
    const riders = new Map<string, string>();
    const here = this.here();
    for (const [id, one] of this.stood) {
      if (!one.seat || this.inGame(id)) continue;
      const link = here.get(id);
      const sits = link ? link.remote.seat === one.seat : one.as === 'seat' && this.online.has(id);
      if (sits && (link ? !link.plays : this.refusing.has(id)) === refused) riders.set(id, one.seat);
    }
    return riders;
  }

  /** 그 사람을 지금 그려 둔 자리와 모습. 화면에 그려져 있지 않으면 null. */
  shownAt(id: string): { x: number; z: number; y: number; up: number } | null {
    const one = this.stood.get(id);
    return one && one.look !== '' ? { x: one.x, z: one.z, y: (one.seated ? SEATED_DROP : 0) + one.lift, up: officeHeadUp(one.roll, one.motion?.rise(one.person.frame[0] as OfficeFacing)) } : null;
  }

  /**
   * 한 장만큼 걷게 하고, 있어야 할 사람만 있어야 할 자리에 세운다. play 는 걷기를 계산한 뒤 · 세우기 전에 부른다 — 들고 걷는 사람의 새 자리에서
   * 들린 사람의 자리가 나온다(한 장 늦게 따라오지 않게).
   */
  step(dt: number, play?: () => void): OfficePeopleStep {
    if (this.links.size === 0 && this.online.size === 0 && this.stood.size === 0 && this.playing.size === 0 && !this.clubBots.size) { play?.(); return { moving: false, changed: false, seats: false }; }
    const { scene } = this.options, { grid, seats, props, me, sitting, glass, reduce } = this.options.around(), here = this.here(), gone = new Set(this.stood.keys());
    let moving = false, changed = false;
    for (const link of this.links.values()) {
      const going = stepOfficeRemote(link.remote, grid, dt);
      if (going && here.get(link.remote.u) === link && this.list.some((one) => one.id === link.remote.u)) moving = true;
    }
    play?.();
    if (props !== this.ownFrom) { this.ownFrom = props; this.own = officeSeatsByOwner(props, seats); }
    const sat = new Map<string, 'walk' | 'seat'>(), taken = new Set<string>(sitting === null ? [] : [sitting]);
    for (const { id } of this.list) { const seat = here.get(id)?.remote.seat; if (seat && id !== me) { sat.set(seat, 'walk'); taken.add(seat); } }
    const participants = this.clubBots.size ? [...this.list, ...this.clubBots.values()] : this.list;
    for (const { id, avatar } of participants) {
      const bot = this.clubBots.get(id);
      const game = this.playing.has(id) ? this.options.poseOf?.(id) : null;
      const own = this.own.get(id), as = id === me ? 'none' : bot ? 'seat' : game ? 'walk' : officeShownAs(id, here, this.online, own?.id ?? null, taken);
      if (as === 'none') continue;
      const link = as === 'walk' ? here.get(id) : undefined;
      const remote = link?.remote;
      const chair = game ? null : this.options.chairPose?.(id) ?? null, pose = game ?? chair ?? (remote ? this.options.poseOf?.(id) ?? null : null);
      const at = bot ?? pose ?? (remote ? officeRemoteAt(remote) : { x: own!.x, z: own!.z, dir: own!.face ?? 'D' as const, moving: false, walkT: 0 });
      let one = this.stood.get(id);
      gone.delete(id);
      if (!one) {
        const source = avatar ?? officeArtFromPalette(officeDefaultPaletteFor(id));
        one = { as, source, badge: null, person: scene.addPerson(source), art: avatar, x: 0, z: 0, seated: false, seat: null, lift: 0, roll: 0, look: '', name: null, hop: 0 };
        this.stood.set(id, one);
      } else if (!sameArt(one.art, avatar)) {
        one.source = avatar ?? officeArtFromPalette(officeDefaultPaletteFor(id));
        scene.setPersonArt(one.person, one.source);
        changed = true;
      }
      one.as = as; one.art = avatar; one.x = at.x; one.z = at.z; one.lift = pose?.lift ?? 0; one.roll = pose?.roll ?? 0;
      one.seat = bot || game ? null : remote ? remote.seat : own!.id; one.seated = !!bot || one.seat !== null;
      if (as === 'seat' && !bot) sat.set(own!.id, 'seat');
      if (one.hop > 0) { one.hop = Math.max(0, one.hop - dt); moving = true; }
      const lift = one.lift + officeHopLift(one.hop);
      scene.placePerson(one.person, at, one.seated, lift, one.roll);
      // 같은 동료가 두 번 접속하면 위치와 같은 접속의 칭호만 그린다.
      one.badge = link?.badge ?? null;
      const none = !!bot || (!!link && !link.keeps), acts = none ? null : this.acts.of(id, one.source), worn = none ? null : this.acts.worn?.(id, one.source) ?? null;
      if ((acts || worn) && link) link.motion ??= new BaePeerMotion(() => this.options.wake?.());
      const motion = link ? link.motion : acts || worn ? one.own ??= new BaePeerMotion(() => this.options.wake?.()) : undefined;
      if (one.motion !== motion) { one.motion?.reset(); one.motion = motion; }
      const doing = { ...OFFICE_IDLE, ...(remote ? this.options.doingOf?.(id) : null), moving: at.moving, running: !!remote && officeRemoteRunning(remote), seated: one.seated };
      if (scene.showPerson(one.person, motion?.step(one.person, one.source, doing, glass, reduce, acts, worn) ?? null)) changed = true;
      const ember = remote ? this.options.emberOf?.(id) ?? null : null;
      scene.smokePerson(one.person, ember, motion?.smokes);
      const look = one.person.mesh.visible ? `${at.x} ${at.z} ${one.person.frame} ${one.seated} ${lift} ${one.roll} ${ember}` : '';
      if (look !== one.look) { one.look = look; changed = true; }
    }
    for (const id of gone) { if (this.stood.get(id)!.look) changed = true; this.drop(id); }
    const moved = sat.size !== this.sat.size || [...sat].some(([seat, as]) => this.sat.get(seat) !== as);
    this.sat = sat;
    return { moving, changed, seats: moved };
  }

  private drop(id: string): void {
    const one = this.stood.get(id);
    if (!one) return;
    one.motion?.reset();
    this.options.scene.removePerson(one.person);
    one.name?.el.remove();
    this.offs.delete('n' + id);
    this.stood.delete(id);
    this.hush(id);
  }

  private hush(id: string): void {
    for (const speech of this.speeches.get(id) ?? []) speech.el.remove();
    this.speeches.delete(id);
  }

  /** 걸어 다니는 남들의 자리(문을 연다). 앱만 켜 둔 사람은 세지 않는다. */
  walkers(): ReadonlyArray<{ x: number; z: number }> { return [...this.stood.values()].filter((one) => one.as === 'walk'); }

  /** 수조 유리에는 실제로 서 있는 동료만 그린다. 더미와 연습 상대는 그림의 작가가 될 수 없다. */
  aquariumWalkers() {
    const walkers = [];
    for (const [id, one] of this.stood) {
      if (one.as !== 'walk' || one.seated) continue;
      const member = !this.clubBots.has(id) && !/^bot-[0-9]+$/.test(id) && this.members.some(p => p.id === id && !p.dummy);
      walkers.push({
        x: one.x, z: one.z, art: one.source, frame: one.person.frame, lift: one.person.mesh.position.y,
        userId: member ? id : undefined, motion: one.motion,
      });
    }
    return walkers;
  }

  /** 남이 앉아 있는 자리들. 'walk' 는 머리 위에 이름이 떠 있는 사람, 'seat' 은 앱만 켜 둔 사람이다. */
  seatsTaken(): ReadonlyMap<string, 'walk' | 'seat'> { return this.sat; }

  // ─── 글: 이름과 말풍선 ───

  private texts(): NonNullable<OfficePeople['layer']> {
    if (this.layer) return this.layer;
    const [root, names, says] = [0, 0, 0].map(() => document.createElement('div'));
    root.className = 'office-people';
    says.setAttribute('aria-hidden', 'true');
    // 말풍선이 이름보다 위에 온다.
    root.appendChild(names); root.appendChild(says);
    this.options.host.appendChild(root);
    return this.layer = { root, names, says };
  }

  /** 그 사람의 머리 위(무대 안의 점). 얼굴이 무대 안에 보이지 않으면 null. */
  private headOf(id: string, rect: DOMRect, includeOutside=false, bounds?: DOMRect): { x: number; y: number; face: number } | null {
    const { me, walker, sitting, pose } = this.options.around(), one = this.stood.get(id);
    const at = id === me ? { x: pose?.x ?? walker.x, z: pose?.z ?? walker.z, seated: sitting !== null, lift: pose?.lift ?? 0, roll: pose?.roll ?? 0 } : one && one.look !== '' ? one : null;
    if (!at) return null;
    const rise = id === me ? this.options.around().rise : one?.motion?.rise(one.person.frame[0] as OfficeFacing);
    const y = (at.seated ? SEATED_DROP : 0) + at.lift, face = this.options.project(at.x, y, at.z, FACE_UP, bounds), head = this.options.project(at.x, y, at.z, officeHeadUp(at.roll, rise), bounds);
    if (!face || !head || !Number.isFinite(face.x+face.y+head.x+head.y) || !rect.width || !rect.height) return null;
    if (face.x < rect.left || face.x > rect.right || face.y < rect.top || face.y > rect.bottom) {
      return includeOutside && id !== me ? { x:face.x-rect.left, y:face.y-rect.top, face:0 } : null;
    }
    return { x: head.x - rect.left, y: head.y - rect.top, face: Math.max(0, (face.y - head.y) * 1.35) };
  }

  /**
   * 그 사람의 머리 위에 말풍선을 띄운다(5초 동안). 나도 된다. 같은 사람이 또 말하면 앞의 말 아래(머리 쪽)에 더해 쌓이고, OFFICE_SAY_LINES 개를
   * 넘으면 가장 오래된 것이 내려간다. 떠 있던 짧은 말은 내려간다. 같은 공간의 화면 밖 발화는 가장자리로 옮기고, 다른 공간이거나 무대에 없으면
   * 떠 있던 것도 내리고 띄우지 않고 false.
   */
  say(id: string, text: string): boolean {
    const kept = this.speeches.get(id)?.filter((speech) => !speech.short) ?? [];
    if (kept.length === 0 || !this.headOf(id, this.options.host.getBoundingClientRect(), true)) { this.hush(id); return this.speak(id, text, false); }
    for (const speech of this.speeches.get(id) ?? []) if (speech.short) speech.el.remove();
    for (const speech of kept.splice(0, Math.max(0, kept.length - OFFICE_SAY_LINES + 1))) speech.el.remove();
    this.speeches.set(id, kept);
    return this.speak(id, text, false);
  }

  /** 머리 위에 잠깐 뜨는 짧은 말('뿡~' · '쿵' · '으아아'). 나도 된다. 그 사람이 한 말(채팅)이 떠 있으면 그것이 먼저다. 보이지 않는 사람이면 띄우지 않는다. */
  quip(id: string, text: string): void {
    if (this.speaking(id)) return;
    this.hush(id);
    this.speak(id, text, true);
  }

  /** 그 사람을 한 번 들썩인다(서 있지 않으면 아무 일도 없다). */
  hop(id: string): void {
    const one = this.stood.get(id);
    if (one) one.hop = OFFICE_HOP_SECONDS;
  }

  /**
   * 그 사람이 방금 이 일을 했다: 그린 동작이 있으면 다음 장에 첫 칸부터 돈다. standing: 서서 하는 일이다 — 섰다고 알려 왔는데 우리 화면에서만
   * 아직 걷는 중이면 멈출 때까지 잠깐 기다린다. 정말 걸으며 한 일이면 그 사람의 화면에서처럼 걷기에 밀려 버린다.
   */
  did(id: string, once: OfficeOnce, standing: boolean): void {
    const link = this.here().get(id);
    this.stood.get(id)?.motion?.did(once, standing && !!link && officeRemoteStopped(link.remote));
  }

  private speak(id: string, text: string, short: boolean): boolean {
    if (!this.headOf(id, this.options.host.getBoundingClientRect(), !short)) return false;
    const el = document.createElement('div'), line = document.createElement('span');
    el.className = 'office-bubble office-person-say';
    line.textContent = text;
    const back=document.createElement('i');
    if(!short){
      el.setAttribute('data-cloud','yes');
      back.className='office-speech-cloud';
      el.appendChild(back);
    }
    el.appendChild(line);
    const label=document.createElement('b');
    label.className='office-speech-author';
    if(!short)el.appendChild(label);
    this.texts().says.appendChild(el);
    const speech:Speech = { el, back, label, short, left: short ? OFFICE_QUIP_SECONDS : OFFICE_SAY_SECONDS, w: el.offsetWidth || 0, h: el.offsetHeight || 0, at: '' };
    this.speeches.set(id, [...this.speeches.get(id) ?? [], speech]);
    // 다음 장을 기다리면 무대의 왼쪽 위에 잠깐 비친다(창이 뒤에 있으면 장이 드물게 온다).
    this.layTags(0);
    return true;
  }

  /** 떠 있는 말풍선을 모두 내린다(창이 가려졌다). */
  hushAll(): void { for (const id of [...this.speeches.keys()]) this.hush(id); }

  /** 그 사람이 한 말(채팅)의 말풍선이 떠 있는지. 짧은 말은 세지 않는다. */
  speaking(id: string): boolean { return !!this.speeches.get(id)?.some((speech) => !speech.short); }

  /** 머리(at)에서 새 자리(to)까지의 차이를 잠깐에 걸쳐 옮긴다. 처음 놓는 것 · 시간이 흐르지 않은 장 · 움직임 '최소'는 바로다. 아직 옮기는 중이면 moving. */
  private glide(key: string, at: { x: number; y: number }, to: { x: number; y: number }, dt: number, reduce: boolean): { x: number; y: number; moving: boolean } {
    const goal = { x: to.x - at.x, y: to.y - at.y }, off = this.offs.get(key);
    if (off && !reduce) {
      const keep = Math.exp(-dt / 0.09);
      off.x = goal.x + (off.x - goal.x) * keep; off.y = goal.y + (off.y - goal.y) * keep;
      if (Math.hypot(off.x - goal.x, off.y - goal.y) >= 0.6) return { x: at.x + off.x, y: at.y + off.y, moving: true };
    }
    this.offs.set(key, goal);
    return { ...to, moving: false };
  }

  /** 이름과 말풍선을 이번 장의 카메라에 맞춰 놓는다. 말풍선이 하나라도 떠 있거나 자리를 옮기는 중이면 true — 시간이 흘러야 한다. */
  layTags(dt: number, reduce = false): boolean {
    let sliding = false;
    // 말마다 제 시간이 지나면 내려간다(앞의 말이 먼저 내려가고, 남은 말은 머리 쪽으로 내려앉는다).
    for (const [id, list] of [...this.speeches]) {
      const kept = list.filter((speech) => { speech.left -= dt; if (speech.left > 0) return true; speech.el.remove(); return false; });
      if (kept.length === 0) this.speeches.delete(id); else if (kept.length !== list.length) this.speeches.set(id, kept);
    }
    const { mine } = this;
    if (!this.stood.size && !this.speeches.size && !mine.name && !mine.profile && !this.boardPlayers.size) return false;
    const { me } = this.options.around();
    const selfName = mine.profile?.name || (this.boardPlayers.has(me) ? this.boardSelfName : '');
    if (!selfName && mine.name) { mine.name.el.remove(); mine.name = null; }
    // 먼저 모두 재고 나서 옮긴다(옮기고 재기를 번갈아 하면 그때마다 화면의 배치를 다시 잰다).
    const rect = this.options.host.getBoundingClientRect(), bounds = this.options.canvas?.getBoundingClientRect(), known = new Map(this.list.map((person) => [person.id, person]));
    const heads = new Map([...new Set([...this.stood.keys(), ...this.speeches.keys(), ...(selfName ? [me] : [])])].map((id) => [id, this.headOf(id, rect, false, bounds)]));
    const tagged: Array<{ id: string; one: { name: Tag | null }; text: string; title: OfficeTitle | null; badge: OfficeRecordBadge | null }> = [...this.stood].filter(([id, one]) => one.as === 'walk' || one.name || this.clubBots.has(id) || !!this.options.chairPose?.(id))
      .map(([id, one]) => ({ id, one, text: one.as === 'walk' || this.options.chairPose?.(id) ? known.get(id)?.name ?? '' : this.clubBots.get(id)?.name ?? '', title: known.get(id)?.title ?? null, badge: one.badge }));
    if (selfName) tagged.push({ id: me, one: mine, text: selfName, title: mine.profile?.title ?? null, badge: mine.profile?.badge ?? null });
    for (const tag of tagged) {
      const { id, one, title } = tag;
      // 경기 화면은 직접 그린 이름표와 상태를 띄우므로 같은 이름이 두 번 보이지 않게 한다.
      const text = this.playing.has(id) ? '' : tag.text;
      const ice = !!text && this.freezePlayers.has(id);
      const board = text && !ice ? this.boardPlayers.get(id) : '';
      const invite = board ? this.invites.get(id) : undefined;
      const record = text && !ice ? tag.badge : null;
      const mark = (invite ? JSON.stringify(invite) : '') + (ice ? 'ice ' : board ? 'board ' + board + ' ' : '')
        + (text && title ? `${title.tone} ${title.text}` : '') + (record ? `\n${record.look} ${record.title}` : '');
      const cover = this.speaking(id) && !board && !ice;
      if (one.name && one.name.el.style.visibility !== (cover ? 'hidden' : '')) one.name.el.style.visibility = cover ? 'hidden' : '';
      if (one.name?.text === text && one.name.mark === mark) continue;
      if (!one.name) {
        const el = document.createElement('div');
        el.className = 'office-person-name';
        if (id === me) el.setAttribute('data-record-self', '');
        el.style.visibility = cover ? 'hidden' : '';
        this.texts().names.appendChild(el);
        one.name = { el, text: '', mark: '', w: 0, h: 0, at: 'none' };
      }
      one.name.el.hidden = false;
      one.name.el.textContent = one.name.text = text;
      this.offs.delete('n' + id);
      if (one.name.mark !== mark) {
        one.name.el.className = 'office-person-name' + (mark ? ' office-person-name--titled' : '') + (record ? ' office-person-name--record' : '');
      }
      one.name.mark = mark;
      if (mark) {
        const label = one.name.el;
        label.textContent = '';
        if (invite) {
          const full = invite.count >= invite.max;
          const button = document.createElement('button');
          button.type='button';
          button.className='office-board-invite';
          // 내 방 · 정원이 찬 방은 누를 수 없지만 disabled 로 끄지 않는다(꺼진 단추는 포커스를 떨어뜨린다 — 키가 무대로 샌다). 누르면 아래에서 아무 일도 없다.
          button.setAttribute('aria-disabled',String(invite.mine || full));
          button.setAttribute('aria-label',invite.game+' 파티 구함 · '+invite.title+' · '+invite.count+'/'+invite.max+'명 · '+(full?'정원 마감':invite.mine?'모집 중':'참가'));
          button.title=invite.title;
          const room = document.createElement('strong'), meta = document.createElement('span'), action=document.createElement('b');
          room.textContent=invite.title;
          // 방장은 방을 만든 뒤 사무실을 돌아다니며 모은다(v1.170.0): 머리 위에 '체스 파티 구함 (1/2)'.
          meta.textContent=invite.game+' 파티 구함 ('+invite.count+'/'+invite.max+')';
          action.textContent=full?'마감':invite.mine?'모집 중':'참가';
          button.appendChild(room);button.appendChild(meta);button.appendChild(action);
          button.onclick=(event)=>{
            event.preventDefault(); event.stopPropagation();
            const current=this.invites.get(id);
            if(current && current.id===invite.id && current.host===invite.host && !current.mine && current.count<current.max)this.join?.(current);
          };
          label.appendChild(button);
        } else if (ice || board) {
          const badge = document.createElement('span');
          badge.className = ice ? 'office-freeze-badge' : 'office-board-badge';
          badge.textContent = board || '얼음땡 플레이 중';
          label.appendChild(badge);
        }
        if (record) {
          const ribbon = document.createElement('span');
          ribbon.className = 'or-title';
          ribbon.setAttribute('data-record-look', String(record.look));
          ribbon.textContent = record.title;
          label.appendChild(ribbon);
        }
        const line = board || record ? document.createElement('span') : label;
        if (line !== label) { line.className = 'office-titled'; label.appendChild(line); }
        if (title && !ice) {
          const chip = document.createElement('span');
          chip.className = 'office-title';
          chip.setAttribute('data-tone', String(title.tone));
          chip.textContent = title.text;
          line.appendChild(chip);
        }
        const who = document.createElement('span');
        who.textContent = text;
        line.appendChild(who);
      }
      one.name.h = text ? one.name.el.offsetHeight || 0 : 0;
      one.name.w = text ? one.name.el.offsetWidth || 0 : 0;
      one.name.at = 'none';
    }
    const put = (tag: { el: HTMLElement; at: string }, at: string) => {
      if (tag.at === at) return;
      tag.at = at;
      tag.el.hidden = at === '';
      if (at) tag.el.style.transform = at;
    };
    if ((this.coversLeft -= dt) <= 0) {
      this.coversLeft = 0.5;
      this.covers = (this.options.covers?.() ?? []).map((one) => ({ left: one.left - rect.left, right: one.right - rect.left, top: one.top - rect.top, bottom: one.bottom - rect.top }))
        .sort((a, b) => a.top - b.top);
    }
    /** 떠 있는 것에 가리지 않는 아래 끝: 가리면 그 바로 밑으로 내린다. */
    const clear = (x: number, y: number, w: number, h: number) => {
      for (const one of this.covers) if (x + w / 2 > one.left - GAP && x - w / 2 < one.right + GAP && y > one.top - GAP && y - h < one.bottom + GAP) y = one.bottom + GAP + h;
      return y;
    };
    const place = (x: number, y: number) => `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    const shown = tagged.flatMap(({ id, one }) => {
      const head = heads.get(id), name = one.name!;
      if (!head || !name.text) { put(name, ''); this.offs.delete('n' + id); return []; }
      return [{ id, name, head, ...head, w: name.w, h: name.h }];
    });
    // 칭호가 붙은 이름표는 길어서 곁에 선 사람의 것을 덮는다: 하나라도 있으면 말풍선과 같은 규칙으로 겹치는 것을 위로 쌓고, 말풍선은 그렇게 놓인
    // 이름표들을 비킨다(말풍선이 떴다고 이름표가 움직이지는 않는다). 칭호가 하나도 없으면 예전 그대로 머리 바로 위다.
    const board = shown.filter(({ id }) => this.boardPlayers.has(id));
    for (const tag of board) if(this.invites.has(tag.id)){
      tag.x=Math.min(rect.width-tag.w/2-GAP,Math.max(tag.w/2+GAP,tag.x));
      tag.y=clear(tag.x,Math.max(tag.h+GAP,tag.y),tag.w,tag.h);
    }
    // 옆으로 비키는 것은 탁자에 둘러앉은 사람들뿐이다: 걸어 다니는 사람들(파티 구함)의 것까지 옆자리를 고르면 스칠 때마다 이쪽저쪽으로 튄다.
    const table = board.filter(({ id }) => id === me ? this.options.around().sitting !== null : !!this.stood.get(id)?.seated);
    if (table.length > 1) officeBoardLabels(table, rect.width).forEach(({ x,y }, i) => { table[i].x=x; table[i].y=y; });
    const piles = shown.some(({ name }) => name.mark);
    if (piles) officeStackSpeeches(shown, [], this.piled.names).forEach((y, i) => { shown[i].y = y; });
    for (const { id, name, head, x, y } of shown) {
      const at = this.glide('n' + id, head, { x, y }, dt, reduce);
      sliding ||= at.moving;
      put(name, place(at.x, at.y));
    }
    // 같은 화자의 채팅 묶음은 한 덩어리로 배치해서 다른 사람의 말이 중간에 끼지 않는다.
    const edges:TextBox[]=[];
    const up = [...this.speeches].flatMap(([id, list]) => {
      const head = heads.get(id);
      const away = !head && !list[0].short ? this.headOf(id, rect, true, bounds) : null;
      if (!head && !away) { for (const line of list) put(line,''); return []; }
      const who = id === me ? this.selfName || selfName || '나' : known.get(id)?.name || '';
      let w=0,h=0;
      list.forEach((line,i)=>{
        const name=i===0&&!line.short?who:'', more=i<list.length-1;
        const layout=[name,more,!!away,rect.width].join('/');
        if(line.layout!==layout){
          line.layout=layout;
          line.shape='';
          line.el.hidden=false;
          line.el.setAttribute('data-first',name?'yes':'no');
          line.el.setAttribute('data-more',more?'yes':'no');
          line.el.setAttribute('data-away',away?'yes':'no');
          line.label.setAttribute('data-name',name);
          line.w=line.el.offsetWidth||0;line.h=line.el.offsetHeight||0;
        }
        w=Math.max(w,line.w);h+=line.h+(i?GAP:0);
      });
      const cloud=(side:'left'|'right'|'top'|'bottom')=>{
        const first=list[0];
        if(first.short)return;
        const key=side+'/'+list.length+'/'+w+'/'+h;
        if(first.shape===key)return;
        first.shape=key;
        paintSpeechCloud(first.back,first.label,list,side);
      };
      if(!head){
        const box=officeEdgeSpeech(rect.width,rect.height,away!,w,h,edges);
        edges.push(box);
        cloud(box.side);
        let y=box.y;
        for(let i=list.length-1;i>=0;i--){
          const s=list[i];
          put(s,place(box.x,y));y-=s.h+GAP;
        }
        return [];
      }
      cloud('bottom');
      const half = w / 2 + GAP, tag = shown.find((one) => one.id === id);
      const y = (tag ?? head).y - officeTagRoom(tag);
      let x = tag?.x ?? head.x;
      if (tag && table.includes(tag)) for (const other of table) {
        if (id === other.id) continue;
        const otherHead = heads.get(other.id)!;
        if (y <= otherHead.y || y - h >= otherHead.y + otherHead.face) continue;
        const side = Math.sign(x - otherHead.x), avoid = otherHead.x + side * (otherHead.face / 2 + half);
        if (side * (avoid - x) > 0 && Math.abs(avoid-tag.x) < tag.w / 2 - GAP) x = avoid;
      }
      return [{ id, list, head, x: Math.max(half, Math.min(rect.width - half, x)), y, w, h }];
    });
    officeStackSpeeches(up, piles ? [...shown,...edges] : edges, this.piled.says).forEach((bottom, i) => {
      const { id,list,head,h }=up[i], at=this.glide('s'+id,head,{ x:up[i].x, y:clear(up[i].x,Math.max(bottom,h+GAP),up[i].w,h) },dt,reduce), x=at.x;
      let y=at.y;
      for(let j=list.length-1;j>=0;j--){
        const line=list[j];
        put(line,place(x,y));
        y-=line.h+GAP;
      }
    });
    for (const key of this.offs.keys()) if (key[0] === 's' && !up.some(({ id }) => key === 's' + id)) this.offs.delete(key);
    return this.speeches.size > 0 || sliding;
  }

  /** 점검용: 그린 사람마다 어떻게 · 어디에 있는지. */
  stats(): Array<{ id: string; as: 'walk' | 'seat'; x: number; z: number; moving: boolean; seat: string | null; shown: boolean; name: string; says: boolean; lift: number; roll: number; plays: boolean }> {
    const here = this.here();
    return [...this.stood].map(([id, one]) => {
      const link = one.as === 'walk' ? here.get(id) : undefined, remote = link?.remote;
      return {
        id, as: one.as, x: one.x, z: one.z, moving: !!remote && (officeRemoteGoing(remote) || remote.lag.left > 0), seat: one.seat, shown: one.look !== '',
        name: one.name && !one.name.el.hidden ? one.name.text : '', says: this.speeches.has(id),
        lift: one.lift, roll: one.roll, plays: !!link?.plays,
      };
    });
  }

  dispose(): void {
    this.unwatchActs();
    for (const id of [...this.stood.keys()]) this.drop(id);
    this.hushAll();
    this.links.clear();
    this.mine = { name: null, profile: null };
    this.boardPlayers = new Map();
    this.clubBots.clear();
    this.layer?.root.remove();
    this.layer = null;
  }
}
