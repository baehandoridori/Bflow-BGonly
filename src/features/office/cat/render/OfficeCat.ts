/**
 * 무대 위의 고양이들 — 조종(catBrain)이 정한 것을 화면에 보이고, 이 PC 의 마우스와 F 를 고양이에게 잇는다. 무대(render/OfficeStage.ts)에는 부르는 줄만
 * 있고 고양이의 일은 모두 여기 있다. 무대에서 얻는 것은 OfficeCatPort, 무대 밖(기억 · 서버 · 이름표)에서 얻는 것은 OfficeCatHome 으로 받는다. 아기
 * 고양이를 놓고 그리는 일은 OfficeKitten 이 하고, 누르기 · F · 이름표 · 심부름은 여기서 두 마리를 함께 맡는다(who 0 까만 고양이, 1 아기 고양이).
 *
 * 한 장(step): 온전한 장마다, 그리고 쉬고 있는 무대에서는 고양이가 달라질 때마다(1초에 서른 번까지, 가만히 있으면 네 번) 불린다. 고양이만 달라졌으면
 * 무대는 화면을 다시 얹기만 하고 사무실은 다시 그리지 않는다. 문 앞에 왔거나 심부름을 하는 중이면 온전한 한 장이 필요하다고 알린다(full).
 *
 * 고양이 코드가 던진 오류는 이 파일의 guard 하나가 잡아 고양이만 끈다. 사무실은 그대로 돈다.
 */
import type { Object3D, Scene, WebGLRenderer } from 'three';
import { OFFICE_CAT_GIFTS, OFFICE_CAT_NAME, OFFICE_CAT_PAPERS, OFFICE_KITTEN_NAME, officeCatCalled, officeCatIsAnchor, officeKittenCalled, parseOfficeCatDeed } from '../../../../shared/officeCat.ts';
import type { OfficeCatDeed, OfficeCatDid, OfficeCatMail, OfficeCatMessRow, OfficeCatStage, OfficeCatTune } from '../../../../shared/officeCat.ts';
import { officeThingKeyOf } from '../../../../shared/officeDeed.ts';
import type { OfficeThingKey } from '../../../../shared/officeDeed.ts';
import type { OfficeFacing, OfficeProp } from '../../../../shared/officeLayout.ts';
import { officePropPoint } from '../../domain/officeFurniture.ts';
import { officeHits } from '../../domain/officeGrid.ts';
import type { OfficePose } from '../../domain/officePlayTypes.ts';
import { officeTurn, officeTurnFacingBack } from '../../domain/officeTurn.ts';
import { readBackgroundActivityState } from '../../../../utils/backgroundActivity.ts';
import type { OfficeCatReach } from '../../domain/officeInteract.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';
import { OFFICE_INDOOR } from '../../domain/officeSpaces.ts';
import type { OfficeFineView } from '../../render/officeDeskFine.ts';
import { CAT_DOTS, CAT_SIZE } from '../art/catArt.ts';
import type { CatMove } from '../art/catArt.ts';
import { CAT_BOX } from '../art/catBox.ts';
import type { CatBait } from '../catBait.ts';
import { CatBrain } from '../catBrain.ts';
import type { CatOther, CatSelf } from '../catBrain.ts';
import { catClamp, catDraw, catFar, catLerp, catSoft } from '../catDice.ts';
import { catDoing, kittenDoing } from '../catDoing.ts';
import type { CatFeeling } from '../catDoing.ts';
import { CAT_SCOOP, CatFollow, CatHeel } from '../catFollow.ts';
import type { CatShown } from '../catFollow.ts';
import { catTypedBy } from '../catHabits.ts';
import { CAT_STEP, catDirOf } from '../catLand.ts';
import type { CatDir, CatLand, CatPoint } from '../catLand.ts';
import type { CatLetter } from '../catMail.ts';
import { catDeskOfOwner, catDropped, catFallAt } from '../catMess.ts';
import type { CatDeskThing, CatFall } from '../catMess.ts';
import { CAT_ACTIVE, CAT_CLING, CAT_MAIL, CAT_ROD } from '../catOften.ts';
import { CAT_WALK, catAsleep } from '../catPlan.ts';
import type { CatPlace, CatStep } from '../catPlan.ts';
import type { KittenBrain } from '../kittenBrain.ts';
import { CatChoir } from '../sound/CatChoir.ts';
import { CAT_FALL_TAIL, catCuesOf, catCuesOfFall, catHeard, catSinging } from '../sound/catCries.ts';
import type { CatCue } from '../sound/catCries.ts';
import type { CatBoxView } from './CatBox.ts';
import { CatCrateWalk, catCrateHead, catCrateSeen } from './catCrateView.ts';
import { CAT_DUST, catBirdBits, catBurst, catDigDust, catDust, catEmoteBit, catEmotes, catEmoting, catGiftBit, catHeadOn, catLitterBits, catSnoring, catSplash, catStreaks } from './catExtras.ts';
import type { CatBit } from './catExtras.ts';
import { CAT_PLAIN, CAT_WATER_REACH, catRoomLook, catTerraceLook, catWallLine } from './catLight.ts';
import type { CatLook, CatSky } from './catLight.ts';
import { catScreenDir } from './catFrames.ts';
import { CAT_BETWEEN, CAT_TWITCH, catBetween, catPose } from './catManner.ts';
import type { CatHeld, CatPosed, CatSense } from './catManner.ts';
import { CatLetters } from './CatLetters.ts';
import { CatLens } from './CatLens.ts';
import type { CatLensTurn } from './CatLens.ts';
import { CatMeeting } from './CatMeeting.ts';
import type { KittenPose } from './KittenModel.ts';
import { CatRods, catLureAt } from './CatRod.ts';
import { CatScare } from './catScare.ts';
import { CatSprite } from './CatSprite.ts';
import { CatSunPatch, catSunLit, catSunRay, catSunRim, catSunWarm } from './catSunlight.ts';
import type { CatRay } from './catSunlight.ts';
import { OfficeKitten } from './OfficeKitten.ts';

type Spot = { x: number; y: number };
type Mouse = { clientX: number; clientY: number };
/** 두 마리: 0 까만 고양이, 1 아기 고양이. */
export type CatWho = 0 | 1;
/** 부르는 이름과, 임자말로 쓸 때의 꼴. */
const NAMES = [OFFICE_CAT_NAME, OFFICE_KITTEN_NAME] as const, WHO_IS = [`${OFFICE_CAT_NAME}이`, `${OFFICE_KITTEN_NAME}가`] as const;

/** 무대 밖의 것: 시계 · 기억 · 서버 · 이름표(cat/useOfficeCat.tsx). 부르는 쪽은 늘 같은 참조를 준다. */
export interface OfficeCatHome {
  /** 서버에 맞춘 지금(ms). */
  now(): number;
  bond(): { stage: OfficeCatStage; warm: number; given: boolean; gifts: readonly number[] };
  earn(what: 'pet' | 'call' | 'lap' | 'gift', gift?: number): void;
  /** 점수가 없는 일: 아기 고양이의 일기에만 적힌다. */
  did(what: OfficeCatDid, many?: number): void;
  mess(rows: OfficeCatMessRow[], index: number | null, count: number | null): Promise<boolean | null>;
  /** 그 사람의 책상으로 갈 때가 된 쪽지를 서버에 붙인다. 부르지 못했으면 false. */
  post(to: string): Promise<boolean>;
  /** 남의 PC 가 붙인 쪽지가 그 사람의 책상에 닿았다. */
  arrived(to: string): void;
  /** 이 PC 의 기억. */
  recall(key: string): string | null;
  keep(key: string, value: string): void;
  /** 고양이의 소리를 켜 두었나(이 PC 의 기억). */
  readonly loud: boolean;
  /** 아기 고양이를 만났나(상자를 열었나). 만나기 전에는 셈만 하고 그리지 않는다. parcel 은 그 상자를 내놓을 때인가, meet 는 상자에서 나왔다는 것이다. */
  met(): boolean;
  parcel(): boolean;
  meet(): void;
  /** 이름표를 이 자리(브라우저 좌표 — 머리 위)에 둔다. null 이면 치운다. */
  tag(at: Spot | null, who: CatWho): void;
  /** 고양이의 말풍선(두 마리가 하나씩). text 가 null 이면 치운다. */
  say(text: string | null, at: Spot | null, who: CatWho): void;
}

/** 서버에서 읽은 것 가운데 고양이의 셈에 드는 것. mail 은 물고 있는 쪽지들이다(맡길 수 없는 서버면 없다). */
export interface OfficeCatState { tune: OfficeCatTune; used: number; usedAt: number | null; spilled: number; mail?: readonly OfficeCatMail[] }

/** 수첩에 적을 지금. kitten 은 아기 고양이가 하는 일의 한마디(아직 만나지 않았으면 null), desks 는 쪽지를 받을 책상이 있는 사람들(나를 뺀), bar 는 지금 쪽지를 주고받을 수 없게 붙어 있는 사람. */
export interface CatBookNow { feeling: CatFeeling; doing: string; spilled: number; fallen: number; tune: OfficeCatTune; rod: number | null; kitten: string | null; desks: string[]; bar: { u: string } | null }

/** 무대에게 묻고 시키는 것. */
export interface OfficeCatPort {
  readonly me: string;
  /** 사무실 그림판과 그것이 든 곳(사진 모드의 렌즈 앞 얼굴이 그 위에 얹힌다). */
  host: HTMLElement;
  canvas: HTMLCanvasElement;
  world: Object3D;
  fine: OfficeFineView;
  /** 지금 보고 있는 공간(실내 · 테라스)의 자리인가 · 그 자리에서 열리는 문들. */
  shows(x: number, z: number): boolean;
  doorsBy(at: CatPoint): string;
  self(): Omit<CatSelf, 'sat' | 'active'>;
  others(): readonly CatOther[];
  /** 그 운동 기구를 지금 누가(나도) 쓰고 있나 · 빨간 사이렌이 울리고 있나. */
  gym(id: string): boolean;
  alarm(): boolean;
  owner(u: string): boolean;
  slow(): boolean;
  send(deed: OfficeCatDeed): void;
  things(desk: string): readonly CatDeskThing[];
  /** 그 책상에 쪽지가 한 장 더 붙으면 설 자리와, 지금 붙어 있는 장수. */
  pin(desk: string): (CatPlace & { papers: number }) | null;
  floor(): ReadonlyArray<{ of: OfficeThingKey; at: CatPoint }>;
  /** 책상 물건이 since(performance.now)부터 떨어진다. */
  fall(fall: CatFall, since: number, look: (age: number) => { x: number; y: number; z: number; roll: number }): void;
  tidy(of: readonly OfficeThingKey[]): void;
  /** 그 사람이 그려진 자리와 화면에서 보는 쪽. 그려져 있지 않으면 null. */
  pose(u: string): { x: number; z: number; y: number; face: OfficeFacing } | null;
  /** 그 사람의 지금 그림과, 이름표를 둘 높이(칸). 그려져 있지 않으면 null. */
  crown(u: string): { pixels: OfficePixels; up: number } | null;
  /** 아기 고양이를 제 그림판에 그릴 렌더러. 잃어버린 동안에는 null. */
  renderer(): WebGLRenderer | null;
  /** 꾸미는 중인가. */
  dressing(): boolean;
  /** 세계의 한 점을 브라우저 좌표로. up · right 는 화면을 보는 판에서 옮긴 칸이다. */
  project(x: number, y: number, z: number, up?: number, right?: number): Spot | null;
  /** 카메라에서 그 자리까지. */
  eyeTo(at: { x: number; y: number; z: number }): number;
  /** 화면이 돌아간 만큼(90도 단위) · 바닥이 누운 정도(기본 시점이 1) · 방의 밝기(켜진 방이 1) · 테라스의 하늘 · 이 화면에 창의 볕이 보이나. */
  view(): { yaw: number; flat: number; dim: number; sky: CatSky | null; beam: boolean };
  tank(id: string): OfficeProp | null;
  swimmer(n: number): { x: number; z: number; up: number } | null;
  reduce(): boolean;
  /** 다른 창을 보고 있다(덜 자주 그린다). */
  calm(): boolean;
  /** 사무실이 화면에 있나: 자리 화면 · 수조 화면 · 게임 탁자가 통째로 덮고 있으면 아니다(소리도 내지 않는다). */
  onScreen(): boolean;
  /** 심부름을 해도 되는 때인가(창 · 꾸미기 · 놀이 · 들려 있기가 아니다). hands 는 창이 열려 있어도 되는 것만 다르다(든 낚싯대는 그대로 들고 있는다). */
  free(): boolean;
  hands(): boolean;
  /** 나에게서 거기까지. 같은 방이 아니면 Infinity. */
  far(at: CatPoint): number;
  /** 내가 그쪽을 보고 있나. */
  facing(at: CatPoint): boolean;
  face(at: CatPoint): void;
  /** 걷기: 곁의 칸까지(갈 수 없으면 false) · 가고 있는 끝 · 멈추기 · 이동키를 누르고 있나 · 앉아 있으면 일어나기(일어났으면 true). */
  walkNear(at: CatPoint, fits: (spot: CatPoint) => boolean): boolean;
  end(): CatPoint | null;
  stop(): void;
  keyed(): boolean;
  stand(): boolean;
  note(text: string): void;
  /** 온전한 한 장을 그려 달라 · 쉬고 있으면 깨워 달라. */
  wake(): void;
  poke(): void;
}

/** 한 장의 답: 화면이 달라졌나 · 온전한 한 장이 필요한가 · 얼마 뒤에(ms) 다시 부르면 되나. */
export interface OfficeCatTurn { moved: boolean; full: boolean; next: number }

/** 이만큼(ms) 누르고 있으면 안는다. */
export const CAT_PRESS = 450;
/** 손이 닿는 거리(칸): 바닥 · 가구 위 · F · 곁으로 가기 · 낚싯대를 던지기 · 상자 열기. */
const REACH = { floor: 1.25, top: 1.9, key: 1.15, keyTop: 1.7, visit: 1.7, rod: 3.4, box: 1.75 } as const;
/** F 로 던지는 데: 앞으로 이만큼(칸)에서 이만큼 더, 옆으로 이만큼까지. 자는 고양이의 귀가 까딱하는 거리 · 앞이 막혔을 때 돌려 보는 각(라디안). */
const CAST = { from: 1.2, wide: 1, side: 0.75, ears: 2.4, turns: [0, 0.8, -0.8, 1.6, -1.6] } as const;
/** 조종은 아무 일이 없어도 이만큼(ms)마다 돈다 · 가벼운 장의 간격 · 다른 창을 보고 있거나 볕만 미끄러질 때의 간격. */
const TICK = 250, BEAT = 30, CALM = 62;
/** 심부름을 그만두는 때(ms): 만지러 갈 때 · 곁으로 갈 때. */
const PATIENCE = { touch: 12_000, visit: 45_000 } as const;
/** 이름표는 마우스가 떠난 뒤 이만큼(ms) 남는다. */
const LINGER = 250;
/** 수조의 물고기 하나를 이만큼(ms)씩 좇는다 · 유리의 반폭 · 바닥과 높이 · 뛰어오른 고양이의 앞발이 유리에 닿는 때(ms)와 높이(칸). */
const FISH = 4_200, GLASS = { half: 0.79, deep: 0.3, low: 0.54, high: 0.75 } as const, SPLASH = { at: 260, up: 1.12, long: 1_100 } as const;
/** 이름표와 말풍선은 머리에서 이만큼(도트) 위에 뜬다. */
const LABEL = { tag: 20, say: 26 } as const;
const HEART = 1_250;
/** 파고 있는 앞발은 몸 앞으로 이만큼(칸)에 있다. 벨트가 이보다 빠르면(자세의 빠르기) 속도 줄이 흐른다. */
const PAWS = 0.36, FAST = 1.3;
/** 글자가 쳐지는 동안 말풍선을, 우는 동안 입을 이만큼(ms)마다 본다. 한 번 우는 것은 이만큼(ms) 안에 끝난다. */
const TYPING = 80, SINGING = 40, CRY = 1_150;
const farFrom = (who: CatWho): string => `${WHO_IS[who]} 있는 곳까지 걸어갈 수 없어요`;

const ALWAYS = { t0: 0, t1: Infinity, x: 0, z: 0, y: 0, dir: 0 } as const;
const HANGING: CatStep = { ...ALWAYS, move: 'dangle' }, HEELING: CatStep = { ...ALWAYS, move: 'gaze' };
/** 얼굴을 막힌 사람: 좌우로 오가는 빠르기(초마다 라디안) · 걸음의 빠르기 · 던지려고 몸을 젖히고 내미는 만큼(칸)과 젖히는 데 걸리는 시간(ms) · 풀려나서 제자리로 돌아오는 시간(ms). */
const FLAIL = { turn: 2.6, step: 0.9, lean: 0.1, back: 160, free: 320 } as const;
/** 사진 모드에서 렌즈 앞으로 갈 때 사무실에서 화면 앞쪽으로 걸어 나오는 만큼(칸). */
const LEAVE = 1.35;
const FACES: Readonly<Record<OfficeFacing, CatDir>> = { D: 0, R: 2, U: 4, L: 6 };
/** 화면의 오른쪽(칸의 x · z). yaw 는 사분의 몇 바퀴 돌려 보는지. */
const rightOf = (yaw: number): readonly [number, number] => [Math.cos(yaw * Math.PI / 2), -Math.sin(yaw * Math.PI / 2)];
const REST: OfficeCatTurn = { moved: false, full: false, next: 1000 };
type What = 'pet' | 'lift' | 'gift' | 'visit' | 'open';

export class OfficeCat {
  readonly brain: CatBrain;
  /** 아기 고양이. */
  readonly kitten: OfficeKitten;
  private readonly port: OfficeCatPort;
  private readonly home: OfficeCatHome;
  private readonly sprite: CatSprite;
  private readonly follow = new CatFollow();
  private readonly heel = new CatHeel();
  private readonly scare = new CatScare();
  /** 누운 자리의 볕. */
  private readonly sunlight = new CatSunPatch();
  /** 소리와, 지금 줄(cued)에서 날 것들. */
  private readonly choir = new CatChoir();
  private cued: CatStep | null = null;
  private cues: readonly CatCue[] = [];
  /** 그날의 상자가 서 있는 자리와, 그 모습이 다음에 달라질 때까지(ms). */
  private readonly walk = new CatCrateWalk();
  private boxNext = Infinity;
  private dead = false;
  private clock = 0;
  /** 마지막으로 셈한 때 · 가벼운 장에서 다음에 셈할 때(performance.now). */
  private last = 0;
  private due = 0;
  private near: { self: CatSelf; others: readonly CatOther[] } | null = null;
  private seat: { id: string | null; at: number } = { id: null, at: 0 };
  private touched = -Infinity;
  private shown: CatShown | null = null;
  /** 화면에 그린 몸짓. 보이지 않으면 null. */
  private posed: CatPosed | null = null;
  private head = { u: 0, v: 0 };
  /** 품에 들린 정도(0~1)와 그때 판에서 비킨 만큼: 안아 드는 순간과 내려놓는 순간을 잇는다. */
  private grip = { k: 0, u: 0, v: 0, lead: 0 };
  /** 앞 장의 자세와, 거기서 지금 자세로 넘어가며 잠깐 지나는 자세 · 그 끝(ms, performance.now()). */
  private between: { from: CatMove | null; move: CatMove | null; until: number } = { from: null, move: null, until: 0 };
  private gaze: { side: number; up: number } | null = null;
  private twitched = -Infinity;
  private pats: number[] = [];
  private falls: CatFall[] = [];
  private splash: { at: number; x: number; z: number } | null = null;
  private doors = '';
  /** F 가 고양이에게 할 일(안고 있으면 'held'). */
  private hand = '';
  /** 꾹 누르는 중(마우스 · F). toss 는 안고 있던 고양이를 던지려는 것이다. */
  private pressing: { at: number; key: boolean; who: CatWho; toss?: true } | null = null;
  /** 누구의 얼굴에 달라붙어 있는 동안의 줄(그 사람을 장마다 그려야 한다). 아니면 null. */
  private stuck: CatStep | null = null;
  /** 얼굴을 붙잡힌 사람이 마지막으로 비켜나 있던 만큼(칸)과 그때(ms): 고양이가 내려가면 제자리로 돌아온다. */
  private sway: { u: string; x: number; z: number; at: number } | null = null;
  private errand: { what: What; who: CatWho; until: number; to: CatPoint | null; end: CatPoint | null } | null = null;
  private mouse: { event: Mouse; floor: CatPoint } | null = null;
  /** 이름표를 띄워 둘 때(performance.now 가 이보다 작은 동안). 마우스가 위에 있으면 Infinity. */
  private tagUntil = 0;
  private tagHeld = false;
  private tagged = false;
  private tagWho: CatWho = 0;
  private readonly said = ['', ''];
  /** 아기 고양이가 다음에 달라질 때까지(ms)와 그 곁의 작은 것들. 낚싯대들도 같다. */
  private kid: { next: number; bits: CatBit[] } = { next: Infinity, bits: [] };
  private lines: { next: number; bits: CatBit[] } = { next: Infinity, bits: [] };
  private readonly rods: CatRods;
  /** 첫 만남의 상자와 장면이 다음에 달라질 때까지(ms). */
  private readonly meeting: CatMeeting;
  private boxed = Infinity;
  /** 내 책상에 쪽지가 붙었다고 마지막으로 알린 소식의 씨앗. */
  private posted = -1;
  /** 입에 문 쪽지들. */
  private readonly letters = new CatLetters();
  /** 사진 모드의 렌즈 앞 얼굴과, 거기로 가느라 걸어 나올 길(칸 — 막혔으면 0). */
  private readonly lens: CatLens;
  private out: CatPoint | null = null;
  /** 내가 든 낚싯대: 끝에 단 것 · 이어서 휘두른 수 · 마지막으로 휘두른 때(performance.now). */
  private rod: { tip: number; count: number; at: number } | null = null;
  private alarm: ReturnType<typeof setTimeout> | null = null;

  constructor(port: OfficeCatPort, home: OfficeCatHome) {
    this.port = port;
    this.home = home;
    this.sprite = new CatSprite(port.fine);
    port.world.add(this.sprite.group);
    this.brain = new CatBrain({
      get me() { return port.me; }, now: () => this.time(), random: Math.random,
      self: () => this.around().self, others: () => this.around().others, gym: port.gym, owner: port.owner, slow: port.slow, send: port.send, things: port.things, floor: port.floor,
      fall: (fall) => this.fall(fall), tidy: port.tidy, mess: (rows, index, count) => home.mess(rows, index, count), beside: () => this.kitten.brain.resting(this.time()),
      shown: () => this.follow.at, bond: () => home.bond(), earn: (what, gift) => home.earn(what, gift), did: (what, many) => home.did(what, many), post: (to) => home.post(to), arrived: (to) => home.arrived(to), recall: (key) => home.recall(key), keep: (key, value) => home.keep(key, value),
      twitch: () => { this.twitched = performance.now(); port.poke(); }, patted: () => { this.pats.push(performance.now()); this.twitched = performance.now(); port.poke(); },
    });
    this.kitten = new OfficeKitten(port, home, this.brain, { now: () => this.time(), self: () => this.around().self, others: () => this.around().others });
    this.rods = new CatRods(port, this.brain);
    this.lens = new CatLens(port);
    this.meeting = new CatMeeting(port, home, this.brain);
  }

  /** 고양이의 일은 모두 이 문을 지난다: 던진 오류를 잡아 고양이만 끈다. */
  private guard<T>(run: () => T, other: T): T {
    if (this.dead) return other;
    this.near = null;
    try { return run(); } catch (error) {
      console.error('[office-cat] 오류가 나서 고양이를 쉬게 합니다', error);
      this.dead = true;
      this.shown = this.posed = null;
      this.sprite.show(null);
      this.kitten.hide();
      this.rods.hide();
      this.meeting.hide();
      this.lens.stop();
      this.rod = null;
      this.choir.hush();
      this.quiet();
      this.port.wake();
      return other;
    }
  }

  /** 이름표와 말풍선을 치운다. */
  private quiet(): void { this.home.tag(null, this.tagWho); for (const who of [0, 1] as const) this.home.say(null, null, who); }

  /** 뒤로 가지 않는 시계. 조금 뒤로 맞춰지면 따라잡을 때까지 멈추고, 크게 달라지면(PC 의 시계를 고쳤다) 새로 시작한다. */
  private time(): number {
    const now = this.home.now();
    return now < this.clock && this.clock - now < 5_000 ? this.clock : (this.clock = now);
  }

  private around(): { self: CatSelf; others: readonly CatOther[] } {
    if (this.near) return this.near;
    const own = this.port.self(), perf = performance.now();
    if (own.seat !== this.seat.id) this.seat = { id: own.seat, at: perf };
    const active = !own.gym && perf - this.touched < CAT_ACTIVE && (typeof document.hasFocus !== 'function' || document.hasFocus());
    return this.near = { self: { ...own, sat: own.seat ? perf - this.seat.at : 0, active }, others: this.port.others() };
  }

  // ─── 세상과 소식 ───

  setLand(land: CatLand | null, sky: (at: number) => string, clock: number | null = null): void { this.guard(() => { this.brain.setLand(land, sky, clock); this.port.poke(); }, undefined); }
  setState({ tune, used, usedAt, spilled, mail = [] }: OfficeCatState): void {
    this.guard(() => { this.brain.setTune(tune); this.brain.setBig(used, usedAt, spilled); this.brain.setMail(mail.map(({ to, color, due }) => ({ to, g: OFFICE_CAT_PAPERS.indexOf(color), due }))); }, undefined);
  }
  hear(u: string, deed: OfficeCatDeed): void {
    this.guard(() => {
      if (deed.a === 'cast') this.flick(u, deed); else (deed.a === 'kpat' || (officeCatIsAnchor(deed) && deed.c === 1) ? this.kitten.brain : this.brain).hear(u, deed);
      // 내 다른 PC 에서 상자를 열었다: 이미 만난 것이므로 여기의 상자는 치운다. 다시 알린 소식은 알린 사람이 아니라 처음 연 사람(deed.u)의 것이다.
      if (officeCatIsAnchor(deed) && deed.a === 'meet' && (deed.again && deed.u ? deed.u : u) === this.port.me && this.home.parcel()) this.home.meet();
      this.soon();
    }, undefined);
  }
  welcome(): void { this.guard(() => { this.brain.welcome(); this.kitten.brain.welcome(); }, undefined); }
  /** 내가 방구를 뀌었다(at 은 그 자리). */
  smell(at: CatPoint): void { this.guard(() => { this.brain.smell(at); this.soon(); }, undefined); }
  /** 누가 채팅에 적었다: 고양이의 이름이 들어 있으면 부른 것이다. */
  heard(u: string, text: string): void {
    const big = officeCatCalled(text), small = officeKittenCalled(text) && this.home.met();
    if (big || small) this.guard(() => { if (big) this.brain.callBy(u); if (small) this.kitten.brain.callBy(u); this.soon(); }, undefined);
  }
  /** 내가 직접 무엇을 했다(걷기 · 누르기 · 채팅): 큰 우당탕은 이런 사람이 있을 때만 친다. */
  touch(): void { this.touched = performance.now(); }

  /** 다음 장에서 바로 셈하게 한다. */
  private soon(): void { this.due = 0; this.port.poke(); }

  private fall(fall: CatFall): void {
    this.falls.push(fall);
    this.port.fall(fall, performance.now() + (fall.at - this.time()), (age) => { const at = catFallAt(fall, fall.at + age); return { x: at.x, y: at.y, z: at.z, roll: at.turn * Math.PI / 2 }; });
  }

  // ─── 한 장 ───

  step(perf: number, full: boolean): OfficeCatTurn {
    if (!full && perf < this.due) return { moved: false, full: false, next: this.due - perf };
    return this.guard(() => this.advance(perf), REST);
  }

  private advance(perf: number): OfficeCatTurn {
    const { port, brain } = this, dt = Math.min(0.25, Math.max(0, perf - this.last) / 1000);
    this.last = perf;
    // 창을 열었거나 꾸미기 · 놀이 · 게임에 들어갔다: 누르던 것을 잊고, 안고 있었으면 내려놓는다. 머리 위의 아기 고양이는 창을 여는 정도로는 내려오지 않는다.
    if (!port.free()) { this.pressing = null; this.unhand(!this.around().self.ready); }
    // 낚싯대는 창을 여는 정도로는 넣지 않는다.
    if (this.rod && !port.hands()) this.stowRod();
    if (this.pressing && perf - this.pressing.at >= CAT_PRESS) {
      const { who, toss } = this.pressing;
      this.pressing = null;
      if (!toss) this.begin('lift', who); else if (brain.fling()) { this.touch(); port.wake(); }
    }
    this.run(perf);
    brain.tick();
    this.near = null;
    const flailed = this.stuck !== null;
    const now = this.time(), view = port.view(), { shown: stood, held } = this.place(now, view.yaw), { box, shown: crated, sink, mid } = this.crate(stood, now, view, dt);
    // 만진 다음에는 장면을 접고 여느 때처럼 군다.
    const scene = this.meeting.step(now, perf, view.yaw, this.around().self, stood), low = this.meeting.sunk(stood, now), born = this.kitten.brain.playing(now)?.anchor.u === port.me ? null : scene.kitten;
    const calm = crated && low ? { ...crated, y: crated.y - low } : crated, bump = calm && held === null ? this.kitten.nudge(perf, calm) : null;
    this.boxed = scene.next;
    this.arrive(now);
    const lens = this.lens.step(perf, !!brain.land && !brain.bound(now) && !this.meeting.playing && port.onScreen()), shown = this.leaving(calm && bump ? this.bumped(calm, bump, view.yaw) : calm, lens, view.yaw);
    const seen = !!shown && lens.alpha > 0 && port.shows(shown.x, shown.z);
    this.shown = shown;
    this.kitten.shy = lens.taken;
    this.posed = shown ? this.pose(shown, held, view.yaw, now, perf, dt) : null;
    if (shown && this.posed && sink) this.posed = { ...this.posed, u: this.posed.u + this.aside(shown, sink, mid, this.posed.frame.dir) };
    if (!seen) this.posed = null;
    const { posed } = this;
    if (posed) { const on = catHeadOn(posed.frame); this.head = { u: on.u + posed.u, v: on.v + posed.v }; }
    const reduce = port.reduce(), sun = view.beam ? this.sunlight.step(brain.land ? catSunRay(brain.plan(now), now, reduce) : null, now, reduce) : this.sunlight.clear(), ray = sun && port.shows(sun.x, sun.z) ? sun : null;
    const look = shown && posed ? this.look(shown, view, held === null ? ray : null) : CAT_PLAIN, kid = this.kitten.step(now, perf, dt, view, calm, (at, borne) => this.look(at, view, borne ? null : ray), this.home.met(), born);
    this.kid = kid;
    const lines = this.lines = this.rods.step(now, dt, rightOf(view.yaw), (at) => this.look(at, view, null), (bait) => this.paws(bait, now, view.yaw));
    const bits = [...this.bits(now, perf, view.yaw), ...this.letters.step({
      now, dt, yaw: view.yaw, reduce, shown, posed, held, letters: brain.mail.held(now), play: brain.playing(now),
      clear: (x, z) => !!brain.land?.clear(x, z), shows: port.shows, pose: port.pose, pin: port.pin,
    })], dots = bump && posed ? catEmoteBit('dots', { x: (shown as CatShown).x + posed.dx, y: (shown as CatShown).y, z: (shown as CatShown).z + posed.dz }, this.head, bump.dots, 0, reduce) : null;
    const redrawn = this.sprite.show({
      cat: shown && posed ? { x: shown.x, y: shown.y, z: shown.z, ground: held === null && shown.y >= 0 ? shown.ground : null, alpha: shown.alpha, posed, look } : null,
      bits: [...bits, ...(dots ? [dots] : []), ...scene.bits, ...kid.bits, ...lines.bits], box, ray, flat: view.flat,
    }), moved = redrawn || kid.moved || lines.moved || scene.moved;
    this.mark(perf, now);
    this.sing(now, view.yaw);
    // 문이 열리고 닫힐 때와, F 가 고양이에게 할 일이 달라진 때(아래 안내 줄이 바뀐다)에는 온전한 한 장이 필요하다.
    const doors = this.at.map((at) => port.doorsBy(at)).join('/'), aimed = this.within(), hand = this.rod ? 'rod' : this.holding ? `held${this.carrying}${brain.clung()}` : aimed ? `${aimed.does}${aimed.who}` : '', changed = doors !== this.doors || hand !== this.hand;
    this.doors = doors;
    this.hand = hand;
    const next = this.wait(now, perf);
    this.due = perf + Math.max(next, port.calm() ? CALM : BEAT);
    return { moved, full: changed || !!this.errand || flailed || this.stuck !== null || this.easing(now), next };
  }

  /** 내 책상에 쪽지가 붙는 순간, 나에게만 알린다. */
  private arrive(now: number): void {
    const { brain, port } = this, play = brain.playing(now), { paper, anchor } = play ?? {};
    if (!paper || anchor?.a !== 'post' || anchor.r === this.posted || now < paper.at + CAT_MAIL.fly) return;
    this.posted = anchor.r;
    if (now - paper.at < 5_000 && brain.land?.homes.some(({ desk, owner }) => desk === anchor.p && owner === port.me)) port.note(`${WHO_IS[0]} 내 책상에 쪽지를 붙이고 갔어요`);
  }

  /** 뒤에서 오던 아기 고양이가 엉덩이에 부딪혔다: 조금 밀리고, 화면 앞쪽으로 고개를 돌려 어이없어한다. */
  private bumped(cat: CatShown, { dx, dz, turned }: { dx: number; dz: number; turned: boolean }, yaw: number): CatShown {
    const side = catScreenDir(cat.dir, yaw), dir = turned && side !== 0 ? (((cat.dir + (side <= 4 ? 7 : 1)) % 8) as CatDir) : cat.dir;
    return { ...cat, x: cat.x + dx, z: cat.z + dz, dir, ...(cat.move === 'gaze' ? { move: 'stand', opts: undefined } : {}) };
  }

  /** 렌즈 앞으로 가는 동안: 화면 앞쪽으로 걸어 나오며 옅어진다. 올라앉아 있거나 자고 있거나 앞이 막혔으면 그 자리에서 옅어진다. */
  private leaving(cat: CatShown | null, { walk, alpha }: CatLensTurn, yaw: number): CatShown | null {
    if (!walk || !cat) this.out = null;
    if (!cat || (alpha === 1 && !walk)) return cat;
    if (walk) {
      const turn = Math.round(yaw) * Math.PI / 2, dx = Math.sin(turn), dz = Math.cos(turn);
      this.out ??= this.wayOut(cat, dx, dz);
      const { x, z } = this.out, far = Math.hypot(x, z) * walk;
      if (far > 0) return { ...cat, x: cat.x + x * walk, z: cat.z + z * walk, dir: catDirOf(dx, dz), move: 'walk', t: far * CAT_WALK.perCell, opts: { reach: CAT_WALK.reach }, alpha: cat.alpha * alpha, step: null };
    }
    return { ...cat, alpha: cat.alpha * alpha };
  }
  private wayOut({ x, z, y, move, step }: CatShown, dx: number, dz: number): CatPoint {
    const { land } = this.brain, room = land?.space(x, z);
    let far = 0;
    if (land && y < 0.05 && move !== 'walk' && move !== 'run' && !(step && (step.to || catAsleep(step)))) while (far < LEAVE && land.clear(x + dx * (far + 0.15), z + dz * (far + 0.15)) && land.space(x + dx * (far + 0.15), z + dz * (far + 0.15)) === room) far += 0.15;
    return far < 0.4 ? { x: 0, z: 0 } : { x: dx * far, z: dz * far };
  }

  // ─── 사진 모드 ───

  /** 사진 모드를 켰다 · 껐다: 고양이들이 곁으로 오고, 가끔 렌즈 앞에 얼굴을 들이민다. */
  photo(on: boolean): void { this.guard(() => { if (on) { this.lens.start(performance.now()); this.brain.join(); } else this.lens.stop(); this.soon(); this.port.wake(); }, undefined); }
  /** 3초 타이머가 이만큼(ms) 뒤에 찍는다. null 이면 타이머가 없다(찍었거나 그만두었다). */
  cue(ms: number | null): void { this.guard(() => { const perf = performance.now(); this.lens.cue(ms === null ? null : perf + ms, perf); this.soon(); }, undefined); }
  /** 찍은 그림에 렌즈 앞의 얼굴을 얹는다. 고양이가 얼굴을 들이밀었거나 곁에 있는 사진이면 아기 고양이의 일기에 남는다. */
  stamp(photo: HTMLCanvasElement): void {
    this.guard(() => {
      const { self } = this.around(), by = (at: CatShown | null) => !!at && at.alpha > 0.5 && catFar(at.x, at.z, self.x, self.z) < 2.5;
      if (this.lens.stamp(photo) || (this.posed && by(this.shown)) || (this.kitten.posed && by(this.kitten.shown))) this.home.did('photo');
    }, undefined);
  }

  /** 화면의 고양이를 어디에 어떤 모습으로 둘까: 품 · 사이렌에 놀라기 · 따라가기 · 계획. */
  private place(now: number, yaw: number): { shown: CatShown | null; held: CatHeld | null } {
    const { brain, follow, heel, port, scare } = this, { land } = brain, tie = brain.tie(now), who = tie && port.pose(tie.u), clings = tie?.kind === 'cling';
    if (!clings || !who) this.stuck = null;
    if (!land) { follow.reset(); return { shown: null, held: null }; }
    const was = this.shown, on = was?.step?.spot?.kind, anchor = brain.playing(now)?.anchor ?? null, safe = tie?.kind === 'lift' || clings || on === 'box' || (anchor?.a === 'lap' && (was?.y ?? 0) > 0.05);
    const scared = scare.frame(was, { ring: port.alarm(), safe, anchor, now, yaw, land, reduce: port.reduce() });
    if (scared) { heel.reset(); follow.stay(scared, now); return { shown: scared, held: null }; }
    if (tie && who && tie.kind !== 'greet') {
      const { x, z, y, face } = who, since = Math.max(0, now - tie.from);
      // 몸을 내미는 순간부터 얼굴에 붙어 있다: 깜짝 놀랐다가(!) 어이없어한다(…).
      if (clings && this.stuck?.t0 !== tie.from) this.stuck = { ...ALWAYS, t0: tie.from, move: 'dangle', emotes: [['bang', CAT_CLING.wind + CAT_CLING.push], ['dots', 2_300]], voice: [['meow', CAT_CLING.wind + 60]] };
      return { shown: follow.carry({ x, z, y, ground: y, dir: 0, move: 'dangle', t: since / 1000, step: this.stuck ?? HANGING }, now), held: clings && since >= CAT_CLING.wind ? 'face' : FACES[face] };
    }
    if (tie && who) {
      const from = follow.at ?? who, seen = heel.step(who, { x: from.x, z: from.z, dir: this.shown?.dir }, now, land, HEELING);
      return { shown: follow.step(seen, now, land), held: null };
    }
    heel.reset();
    return { shown: follow.step(brain.seen(now), now, land), held: null };
  }

  /** 그날의 상자를 놓고, 그 안의 고양이를 상자 속으로 내려앉힌다(바닥 아래로 내려간 만큼 앞벽이 가린다). */
  private crate(shown: CatShown | null, now: number, { yaw, flat }: { yaw: number; flat: number }, dt: number): { box: CatBoxView | null; shown: CatShown | null; sink: number; mid: number } {
    // 놀라서 계획을 떠나 있는 동안에는 상자와 상관이 없다(그사이 계획만 상자에 들어갈 수 있다).
    const { brain, port, walk } = this, home = brain.land?.crate, step = shown?.step && !brain.tie(now) && !this.scare.busy ? shown.step : null;
    this.boxNext = Infinity;
    if (!home) return { box: null, shown, sink: 0, mid: 0 };
    const at = walk.step(home, shown && { x: shown.x, z: shown.z, step }, dt), { view, sink, mid, dir, next } = catCrateSeen(at, step && brain.plan(now), now, { yaw, flat, reduce: port.reduce() });
    if (port.shows(at.x, at.z)) this.boxNext = walk.away ? 0 : next;
    return { box: port.shows(at.x, at.z) ? view : null, shown: shown && (sink || dir !== null) ? { ...shown, y: shown.y - sink, dir: dir ?? shown.dir } : shown, sink, mid };
  }
  /** 상자 안의 고양이를 옆으로 옮길 만큼(도트): 내려앉은 만큼 원근으로 비켜난 것을 바로잡고, 숨어서 내다볼 때는 머리가 열린 데의 한가운데에 오게 한다. */
  private aside({ x, y, z }: CatShown, sink: number, mid: number, dir: CatDir): number {
    const { port } = this, from = port.project(x, y, z), one = port.project(x, y, z, 0, 1), floor = port.project(x, y + sink, z), rim = port.project(x, y + sink + CAT_BOX.high / CAT_DOTS, z);
    if (!from || !one || !floor || !rim) return 0;
    const wide = Math.hypot(one.x - from.x, one.y - from.y) / CAT_DOTS;
    return wide > 0 ? Math.round((catLerp(floor.x, rim.x, mid) - from.x) / wide - catCrateHead(dir).u * mid) : 0;
  }

  private pose(shown: CatShown, held: CatHeld | null, yaw: number, now: number, perf: number, dt: number): CatPosed {
    const reduce = this.port.reduce(), twitch = (perf - this.twitched) / 1000, { grip, between } = this, { move } = shown;
    if (between.from !== move) Object.assign(between, { from: move, move: reduce || held !== null ? null : catBetween(between.from, move), until: perf + CAT_BETWEEN });
    const via = between.move && perf < between.until ? { ...shown, move: between.move, t: 3, opts: { awake: 1 }, step: null } : shown;
    const posed = catPose(via, { yaw, fish: this.fish(shown, now, dt), twitch: twitch < CAT_TWITCH ? twitch : null, sing: shown.step ? catSinging(shown.step, now, reduce) : null, held, reduce });
    const step = reduce ? 1 : dt * 1000 / CAT_SCOOP;
    grip.k = held === null ? Math.max(0, grip.k - step) : Math.min(1, grip.k + step);
    if (held !== null) Object.assign(grip, { u: posed.u, v: posed.v, lead: posed.lead });
    if (grip.k === (held === null ? 0 : 1)) return posed;
    const k = catSoft(grip.k), own = held === null ? posed : { u: 0, v: 0 };
    return { ...posed, u: Math.round(own.u + grip.u * k), v: Math.round(own.v + grip.v * k), lead: grip.lead };
  }

  /** 가장 가까운 수조(땅에 든 것 가운데 most 칸 안). */
  private tankBy(at: CatPoint, most: number): { id: string; x: number; z: number } | null {
    let best = null, near = most;
    for (const tank of this.brain.land?.tanks ?? []) { const far = Math.hypot(tank.x - at.x, tank.z - at.z); if (far < near) { best = tank; near = far; } }
    return best;
  }

  /** 끝을 붙드는 고양이의 앞발이 있는 자리와, 그 고양이가 화면에서 보는 옆. 화면에 없거나, 아기 고양이가 딴 데 있어 끌어안지 못했으면 null. */
  private paws({ held }: CatBait, now: number, yaw: number): { at: CatPlace; side: number } | null {
    const who = held?.who ?? 0, at = who ? this.kitten.posed && this.kitten.shown : this.posed && this.shown, [rx, rz] = rightOf(yaw);
    if (!at || (who && !this.kitten.brain.plan(now)?.steps.some((step) => step.way === 'rub' && step.t1 === held?.until))) return null;
    const side = catScreenDir(at.dir, yaw) > 4 ? -1 : 1, aside = who ? 0 : side * 0.1;
    return { at: { x: at.x + rx * aside, y: at.y + (who ? 0.42 : 0.3), z: at.z + rz * aside }, side };
  }

  /** 수조 앞에서 좇는 물고기나 낚싯대의 끝: 고개를 얼마나 돌리고 드나. */
  private fish(shown: CatShown, now: number, dt: number): CatSense['fish'] {
    if (shown.step?.watch === 'bait' && shown.move === 'gaze') {
      const bait = this.brain.playing(now)?.bait, lure = bait && (this.rods.end(bait.u) ?? catLureAt(bait, now));
      if (!lure) return null;
      const [fx, fz] = CAT_STEP[shown.dir], dx = lure.x - shown.x, dz = lure.z - shown.z;
      return { side: Math.atan2(dx * fz - dz * fx, dx * fx + dz * fz), up: 0.06 + Math.atan2(lure.y - shown.y - 0.62, Math.max(0.35, Math.hypot(dx, dz))) * 0.62, close: false };
    }
    if (shown.step?.watch !== 'tank' || shown.move !== 'gaze') { this.gaze = null; return null; }
    const tank = this.tankBy(shown, 4), prop = tank && this.port.tank(tank.id), fish = this.port.swimmer(Math.floor(catDraw(Math.floor(now / FISH), 'fish') * 997));
    const at = prop && fish && officePropPoint(prop, fish.x * GLASS.half, fish.z * GLASS.deep);
    if (!fish || !at) return null;
    const [fx, fz] = CAT_STEP[shown.dir], dx = at.x - shown.x, dz = at.z - shown.z, far = Math.hypot(dx, dz);
    const side = Math.atan2(dx * fz - dz * fx, dx * fx + dz * fz), up = Math.atan2(GLASS.low + GLASS.high * fish.up - shown.y - 0.42, far) - 0.42, k = this.gaze ? 1 - Math.exp(-dt / 0.16) : 1;
    this.gaze = { side: catLerp(this.gaze?.side ?? 0, side, k), up: catLerp(this.gaze?.up ?? 0, up, k) };
    return { ...this.gaze, close: fish.z > 0.55 && Math.abs(side) < 0.22 };
  }

  private look(shown: CatPlace, { yaw, dim, sky }: { yaw: number; dim: number; sky: CatSky | null }, ray: CatRay | null): CatLook {
    const { land } = this.brain;
    if (!land) return CAT_PLAIN;
    if (land.space(shown.x, shown.z) !== OFFICE_INDOOR) return sky ? catTerraceLook({ x: shown.x, y: shown.y + 0.4, z: shown.z }, catWallLine(land.space, shown.x, shown.z), sky) : CAT_PLAIN;
    const tank = this.tankBy(shown, CAT_WATER_REACH), turn = yaw * Math.PI / 2, dx = tank ? tank.x - shown.x : 0, dz = tank ? tank.z - shown.z : 0;
    const room = catRoomLook(dim, tank && { x: dx * Math.cos(turn) - dz * Math.sin(turn), z: dx * Math.sin(turn) + dz * Math.cos(turn) }), lit = Math.round(catSunLit(ray, shown) * 20) / 20;
    return ray && lit > 0 ? { ...room, add: catSunWarm(lit), glow: Math.max(room.glow, lit), rim: catSunRim(ray, turn) } : room;
  }

  /** 곁의 작은 그림들. 보이는 공간의 것만. */
  private bits(now: number, perf: number, yaw: number): CatBit[] {
    const { brain, port, shown, posed, head } = this, reduce = port.reduce(), right = rightOf(yaw), out: CatBit[] = [], step = shown?.step;
    this.pats = this.pats.filter((at) => perf - at < HEART);
    this.falls = this.falls.filter((fall) => now < fall.at + fall.long * 1000);
    if (shown && posed) {
      const at = { x: shown.x + posed.dx, y: shown.y, z: shown.z + posed.dz };
      if (step) {
        out.push(...catEmotes(step, now, at, head, reduce));
        const gift = catGiftBit(step, now, at, posed.frame, shown.dir);
        if (gift) out.push(gift);
        // 유리를 톡 친 자리에서 물방울이 튄다.
        if (step.move === 'swat' && step.to && this.splash?.at !== step.t0 + SPLASH.at && this.tankBy(step.to, 2.4)) { const [fx, fz] = CAT_STEP[step.dir]; this.splash = { at: step.t0 + SPLASH.at, x: step.to.x + fx * 0.32, z: step.to.z + fz * 0.32 }; }
        if (!reduce) out.push(...this.motes(step, at, right, (now - step.t0) / 1000));
      }
      this.pats.forEach((from, i) => { const heart = catEmoteBit('heart', at, head, (perf - from) / HEART, i % 3 - 1, reduce); if (heart) out.push(heart); });
    }
    // 얼굴에서 뛰어내려 닿은 자리의 먼지.
    const landed = this.landed(now);
    if (landed && !reduce && port.shows(landed.x, landed.z)) out.push(...catDust({ x: landed.x, y: 0, z: landed.z }, right, landed.since, 0, 8));
    if (this.splash && now - this.splash.at >= SPLASH.long) this.splash = null;
    if (this.splash && !reduce && port.shows(this.splash.x, this.splash.z)) out.push(...catSplash({ x: this.splash.x, y: SPLASH.up, z: this.splash.z }, right, (now - this.splash.at) / 1000));
    const bird = step?.bird;
    if (bird && port.shows(bird.x, bird.z)) {
      const until = brain.plan(now)?.steps.reduce((end, one) => (one.bird?.t0 === bird.t0 ? one.t1 : end), step.t1) ?? step.t1;
      out.push(...catBirdBits(bird, step.spot?.dir ?? step.dir, right, now, until));
    }
    for (const bit of catLitterBits(brain.litter, now)) if (port.shows(bit.x, bit.z)) out.push(bit);
    for (const fall of this.falls) { const { x, z, hit } = catFallAt(fall, now); if (hit >= 0 && port.shows(x, z)) out.push(...catBurst({ x, y: 0, z }, hit)); }
    return out;
  }

  /** 몸짓에 딸린 것: 바닥을 긁어 묻을 때의 흙먼지 · 벨트에서 못 따라갈 때 흘러가는 줄 · 뒤로 떨어졌을 때 이는 먼지. */
  private motes(step: CatStep, at: { x: number; y: number; z: number }, right: readonly [number, number], since: number): CatBit[] {
    if (step.move === 'dig') { const [fx, fz] = CAT_STEP[step.dir]; return catDigDust({ x: at.x + fx * PAWS, y: at.y, z: at.z + fz * PAWS }, right, since); }
    if (step.spot?.kind !== 'belt') return [];
    if (step.move === 'run' && (step.beat?.[1] ?? 1) >= FAST) return catStreaks(at, step.dir, this.posed?.frame.dir === 2 || this.posed?.frame.dir === 6, since);
    return step.move === 'belly' && !step.to ? catDust(at, right, since) : [];
  }

  /** 얼굴에서 뛰어내려 막 닿았으면 그 자리와 닿은 뒤(초). */
  private landed(now: number): (CatPoint & { since: number }) | null {
    const anchor = this.brain.playing(now)?.anchor, since = anchor?.a === 'sit' && anchor.m === 2 ? (now - anchor.t - CAT_CLING.off) / 1000 : -1;
    return anchor && since > 0 && since < CAT_DUST ? { x: anchor.x, z: anchor.z, since } : null;
  }

  /** 머리 위 한 점(브라우저 좌표). more 는 머리에서 더 위로(도트). */
  private over(more: number): Spot | null {
    const { shown, posed, head } = this;
    return shown && posed && this.port.project(shown.x + posed.dx, shown.y, shown.z + posed.dz, (head.v + more) / CAT_DOTS, head.u / CAT_DOTS);
  }

  /** 이름표와 말풍선을 머리를 따라 옮긴다. */
  private mark(perf: number, now: number): void {
    const { home, mouse } = this;
    // 마우스는 가만있는데 고양이가 걸어 나갔다.
    if (this.tagUntil === Infinity) { const on = mouse && this.aim(mouse.event, mouse.floor); if (on?.what === 'cat') this.tagWho = on.who; else this.tagUntil = perf + LINGER; }
    const at = this.tagHeld || perf < this.tagUntil ? this.above(this.tagWho, LABEL.tag) : null;
    if (at || this.tagged) { this.tagged = !!at; home.tag(at, this.tagWho); }
    const step = this.posed && this.shown?.step, typed = step && step.type !== undefined ? catTypedBy(step.type, now - step.t0) : '', words = [typed ? `${OFFICE_CAT_NAME}  ${typed}` : step?.say ?? '', this.kitten.says(now)];
    for (const who of [0, 1] as const) if (words[who] || this.said[who]) { this.said[who] = words[who]; home.say(words[who] || null, words[who] ? this.above(who, LABEL.say) : null, who); }
  }
  private above(who: CatWho, more: number): Spot | null { return who ? this.kitten.over(more) : this.over(more); }

  /** 이번 장에 날 소리: 계획에 적힌 울음 · 자판 · 상자, 바닥에 닿는 것들, 골골. 사무실을 보고 있을 때만 들리고, 나에게서 멀수록 작다. */
  private sing(now: number, yaw: number): void {
    const { port, brain, shown, choir, home } = this, { self } = this.around(), [rx, rz] = rightOf(yaw), { visible, focused } = readBackgroundActivityState(), step = shown?.step ?? null;
    // 줄이 바뀌면 아직 때가 안 된 앞 줄의 소리는 버리고, 막 때가 된 것은 마저 낸다.
    if (step !== this.cued) { this.cued = step; this.cues = [...this.cues.filter(({ at }) => at <= now && now - at < TICK), ...(step ? catCuesOf(step) : [])]; }
    const falling = [...this.falls, ...brain.litter.seen(now).map(({ fall }) => fall)].filter((fall) => now < fall.at + fall.long * 1000 + CAT_FALL_TAIL).flatMap(catCuesOfFall);
    const hear = ({ x, z }: CatPoint) => { const dx = x - self.x, dz = z - self.z; return catHeard(Math.hypot(dx, dz), dx * rx + dz * rz, Number.isFinite(port.far({ x, z })) ? 'room' : port.shows(x, z) ? 'wall' : 'glass'); };
    // 골골은 곁에서만 들린다.
    const purr = shown && (step?.purr || this.pats.length) ? hear(shown).gain ** 2 : 0;
    choir.frame(now, home.loud && visible && focused && port.onScreen(), falling.length || this.meeting.playing ? [...this.cues, ...falling, ...this.meeting.cues()] : this.cues, purr, hear);
  }

  /** 다음에 달라질 때까지(ms). */
  private wait(now: number, perf: number): number {
    const { shown, posed, brain, grip } = this, step = shown?.step;
    if (this.pressing || this.errand || this.stuck || this.letters.moving || this.landed(now) || (grip.k > 0 && grip.k < 1) || this.falls.some((fall) => fall.at < now + 100) || brain.litter.busy(now) || this.splash) return 0;
    let next = Math.min(TICK, this.boxNext, this.boxed, this.kid.next, this.lines.next, this.choir.next, this.lens.next, this.sunlight.moving ? CALM : TICK);
    if (this.tagged && this.tagUntil !== Infinity && !this.tagHeld) next = Math.min(next, this.tagUntil - perf);
    if (!shown || !posed) return Math.max(0, next);
    if (this.follow.busy || step?.to || step?.bird || this.scare.moving || (step && this.stirs(step, now))) return 0;
    if (step?.type !== undefined) next = Math.min(next, TYPING);
    if (step?.voice?.some(([, late]) => now < step.t0 + late + CRY)) next = Math.min(next, SINGING);
    if (this.between.move && perf < this.between.until) next = Math.min(next, this.between.until - perf);
    if (this.pats.length || (step && (catEmoting(step, now) || catSnoring(step, now)))) next = Math.min(next, 80);
    if (step && step !== HANGING && step !== HEELING) next = Math.min(next, step.t1 - now);
    return Math.max(0, Math.min(next, posed.frame.next * 1000));
  }

  /** 먼지나 속도 줄이 움직이는 중인가. */
  private stirs({ move, spot, beat, t0 }: CatStep, now: number): boolean {
    if (this.port.reduce()) return false;
    return move === 'dig' || (spot?.kind === 'belt' && ((move === 'run' && (beat?.[1] ?? 1) >= FAST) || (move === 'belly' && now - t0 < CAT_DUST * 1000)));
  }

  // ─── 손대기 ───

  /** 고양이 · 첫 만남의 상자 · 나에게 온 선물 · 잡동사니 가운데 마우스가 가리키는 것. 고양이는 그림의 꽉 찬 점으로 가린다(둘레 몇 점까지 넉넉하게). 겹쳐 있으면 앞의 고양이다. */
  private aim(event: Mouse, floor: CatPoint): { what: 'cat'; who: CatWho; far: number } | { what: 'box' } | { what: 'gift' } | { what: 'litter'; id: string } | null {
    const { shown, posed, port, brain } = this, small = this.kitten.aim(event);
    if (shown && posed && shown.alpha > 0.5) {
      const x = shown.x + posed.dx, z = shown.z + posed.dz, foot = port.project(x, shown.y, z), up = port.project(x, shown.y, z, 1, 0), right = port.project(x, shown.y, z, 0, 1);
      if (foot && up && right && right.x > foot.x && up.y < foot.y) {
        const wide = (right.x - foot.x) / CAT_DOTS, tall = (foot.y - up.y) / CAT_DOTS, far = port.eyeTo({ x, y: shown.y, z });
        if ((small === null || far < small) && this.sprite.solid((event.clientX - foot.x) / wide - posed.u + CAT_SIZE.ox, (foot.y - event.clientY) / tall - posed.v + CAT_SIZE.h - CAT_SIZE.oy, Math.min(12, Math.max(5, 6 / wide)))) return { what: 'cat', who: 0, far };
      }
    }
    if (small !== null) return { what: 'cat', who: 1, far: small };
    if (this.meeting.aim(event) !== null) return { what: 'box' };
    if (!port.shows(floor.x, floor.z)) return null;
    const gift = brain.gift();
    if (gift && Math.hypot(gift.at.x - floor.x, gift.at.z - floor.z) < 0.4) return { what: 'gift' };
    const id = brain.litter.at(floor.x, floor.z, this.time());
    return id === null ? null : { what: 'litter', id };
  }

  /** 무대를 눌렀다. person 은 같은 데를 가리키는 사람까지의 거리(없으면 Infinity) — 카메라에 더 가까운 쪽이 이긴다. 고양이의 일이면 true. */
  press(event: Mouse, floor: CatPoint, person: number): boolean {
    return this.guard(() => {
      const { x, z } = this.around().self;
      if (this.carrying) { this.putDown({ x: floor.x - x, z: floor.z - z }); return true; }
      const hit = this.aim(event, floor);
      // 낚싯대를 들고 있으면 닿는 데는 모두 던질 자리다(가져온 선물만은 받는다).
      if (this.rod && hit?.what !== 'gift' && !(hit?.what === 'cat' && hit.who === 0 && this.brain.gift()) && catFar(x, z, floor.x, floor.z) <= REACH.rod && this.swingRod(floor)) return true;
      if (!hit || (hit.what === 'cat' ? hit.far > person + 0.2 : person < Infinity)) return false;
      this.errand = null;
      if (hit.what === 'litter') { this.brain.litter.drop(hit.id); this.soon(); return true; }
      if (hit.what === 'box') { this.begin('open', 0); return true; }
      if (hit.what === 'gift' || (hit.who === 0 && this.brain.gift())) { this.begin('gift', 0); return true; }
      this.pressing = { at: performance.now(), key: false, who: hit.who };
      this.soon();
      return true;
    }, false);
  }
  /** 마우스를 뗐다: 안기 전에 뗐으면 쓰다듬기다. 누르기가 끊긴 것(lost)이면 아무 일도 없다. */
  release(lost = false): void { this.guard(() => { if (this.pressing && !this.pressing.key) { const { who } = this.pressing; this.pressing = null; if (!lost) this.begin('pet', who); } }, undefined); }

  /** 마우스가 움직였다. 누를 것이 있으면 true(손 모양). */
  hover(event: Mouse, floor: CatPoint | null, person: number): boolean {
    return this.guard(() => {
      const hit = floor && this.aim(event, floor), cat = hit?.what === 'cat' && hit.far <= person + 0.2;
      this.mouse = floor && { event: { clientX: event.clientX, clientY: event.clientY }, floor };
      if (this.rod && floor && catFar(this.around().self.x, this.around().self.z, floor.x, floor.z) <= REACH.rod && Number.isFinite(this.port.far(floor))) { if (this.tagUntil === Infinity) { this.tagUntil = 0; this.soon(); } return true; }
      if (cat) { if (this.tagUntil !== Infinity || this.tagWho !== hit.who) { this.tagUntil = Infinity; this.tagWho = hit.who; this.soon(); } } else if (this.tagUntil === Infinity) { this.tagUntil = performance.now() + LINGER; this.soon(); }
      return cat || (!!hit && hit.what !== 'cat' && person === Infinity);
    }, false);
  }
  /** 마우스가 무대를 떠났다 · 이름표 위에 있다(떠났다). */
  leave(): void { this.mouse = null; if (this.tagUntil === Infinity) { this.tagUntil = performance.now() + LINGER; this.soon(); } }
  holdTag(over: boolean): void { this.tagHeld = over; if (!over) this.tagUntil = performance.now() + LINGER; this.soon(); }
  /** 창이 열렸다 · 꾸미기를 시작했다: 가리키던 것과 심부름을 잊는다(안고 있던 것은 내려놓는다). */
  quit(): void {
    this.guard(() => {
      this.mouse = this.pressing = this.errand = null; this.tagHeld = false; this.tagUntil = 0;
      this.unhand(false);
      this.soon();
    }, undefined);
  }

  /** F 가 닿는 고양이와 그 고양이에게 할 일. 바로 앞에 두고 보고 있을 때만 — beside 면 내 곁에 와 있는 고양이는 다른 쪽을 보고 있어도. 둘 다 닿으면 더 가깝고 더 똑바로 앞에 있는 쪽이다. */
  private choose(beside: boolean): { who: CatWho; does: OfficeCatReach } | null {
    const { brain, port, shown, posed, kitten } = this, gift = brain.gift(), ahead = (at: CatPoint) => beside || port.facing(at);
    if (this.rod || this.carrying || kitten.brain.holding()) return null;
    const { x, z } = this.around().self, [dx, dz] = this.ahead({ x, z });
    const near = (at: CatShown | null) => {
      const far = at && at.alpha >= 1 && ahead(at) ? port.far(at) : Infinity;
      return at && far <= (at.y > 0.3 ? REACH.keyTop : REACH.key) ? far * 2 - ((at.x - x) * dx + (at.z - z) * dz) : Infinity;
    };
    const big = posed && (!beside || brain.came()) ? shown : null;
    if (big && gift && big.alpha >= 1 && port.far(gift.at) <= REACH.floor && (ahead(gift.at) || ahead(big))) return { who: 0, does: 'gift' };
    const far = near(big), small = near(kitten.posed && (!beside || kitten.brain.came()) ? kitten.shown : null), { closed } = this.meeting;
    if (closed && !beside && ahead(closed) && port.far(closed) <= REACH.box && Math.min(far, small) === Infinity) return { who: 0, does: 'open' };
    if (far === Infinity && small === Infinity) return null;
    return small < far ? { who: 1, does: kitten.brain.liftBar() ? 'pet' : 'hold' } : { who: 0, does: brain.liftBar() ? 'pet' : 'hold' };
  }
  private within(): { who: CatWho; does: OfficeCatReach } | null { return this.choose(false) ?? this.choose(true); }
  reach(beside = false): OfficeCatReach | null { return this.guard(() => this.choose(beside)?.does ?? null, null); }
  /** 아래 안내 줄에 적을 것: F 가 닿는(또는 데리고 있는) 고양이의 이름과, 머리 위에 태우고 있나 · 던지려 들 수 있나 · 얼굴에 달라붙어 있나. */
  prompt(): { cat: string; rides: boolean; flings: boolean; clung: boolean } {
    return this.guard(() => {
      const { brain, kitten } = this, flings = brain.holding(), clung = brain.clung(), rides = !this.carrying && kitten.brain.holding() === 'head', who = flings || clung ? 0 : this.holding ? 1 : this.within()?.who ?? 0;
      return { cat: NAMES[who], rides, flings, clung };
    }, { cat: OFFICE_CAT_NAME, rides: false, flings: false, clung: false });
  }
  /** F 를 눌렀다. 안을 수도 있으면 떼거나 꾹 누를 때까지 기다린다. */
  key(does: OfficeCatReach): void {
    this.guard(() => {
      const who = this.within()?.who ?? 0;
      this.errand = null;
      if (does === 'hold') { this.pressing = { at: performance.now(), key: true, who }; this.soon(); } else this.begin(does, who);
    }, undefined);
  }
  /** 데리고 있는 동안의 F: 품의 까만 고양이는 뗄 때까지 기다렸다가 짧았으면 내려놓고, 꾹 누르면 던지려 든다. 나머지는 바로 내려놓는다. */
  downKey(): void {
    this.guard(() => {
      if (!this.brain.holding()) { this.putDown(null); return; }
      this.pressing = { at: performance.now(), key: true, who: 0, toss: true };
      this.soon();
    }, undefined);
  }
  keyUp(): void {
    this.guard(() => {
      if (!this.pressing?.key) return;
      const { who, toss } = this.pressing;
      this.pressing = null;
      if (toss) this.putDown(null); else this.begin('pet', who);
    }, undefined);
  }

  /** 데리고 있나(안았거나 머리 위에 태웠거나 얼굴에 달라붙어 있다) · 손이 비어 있지 않나(머리 위의 아기 고양이는 손을 쓰지 않는다). */
  get holding(): boolean { return this.guard(() => this.brain.holding() || this.brain.clung() || this.kitten.brain.holding() !== null, false); }
  get carrying(): boolean { return this.guard(() => this.brain.holding() || this.brain.clung() || this.kitten.brain.holding() === 'arms', false); }
  /** 데리고 있는 고양이를 그쪽(없으면 보고 있는 쪽)에 내려놓는다. 품의 고양이가 먼저이고, 머리 위의 아기 고양이는 그다음이다. 내려놓았으면 true. */
  putDown(to: CatPoint | null): boolean {
    return this.guard(() => {
      const brain = this.brain.holding() || this.brain.clung() ? this.brain : this.kitten.brain.holding() ? this.kitten.brain : null;
      if (brain) this.lay(brain, to);
      return !!brain;
    }, false);
  }
  private lay(brain: CatBrain | KittenBrain, to: CatPoint | null): void {
    const { x, z } = this.around().self, long = to ? Math.hypot(to.x, to.z) : 0, [dx, dz] = to && long > 0.2 ? [to.x / long, to.z / long] : this.ahead({ x, z });
    brain.putDown({ x: x + dx * 0.8, z: z + dz * 0.8 });
    this.soon();
  }
  /** 창을 열거나 앉아서 저절로 내려놓는다: 손에 든 것, head 면 머리 위의 아기 고양이도. 내 다른 PC 가 데리고 있는 것은 그대로 둔다. */
  private unhand(head: boolean): void {
    const { brain } = this, small = this.kitten.brain, kid = small.mine ? small.holding() : null;
    if (brain.mine && (brain.holding() || brain.clung())) this.lay(brain, null); else if (kid === 'arms' || (kid && head)) this.lay(small, null);
  }
  /** Esc: 낚싯대를 넣거나, 데리고 있던 고양이를 내려놓는다. 한 것이 있으면 true. */
  escape(): boolean { return this.stowRod() || this.putDown(null); }

  /** 얼굴에서 막 풀려난 사람이 제자리로 돌아오는 중인가. */
  private easing(now: number): boolean { return !!this.sway && now - this.sway.at < FLAIL.free; }
  /** 그 사람이 지금 고양이에게 얼굴을 붙잡혀 있나(막 풀려났을 때까지). */
  clings(u: string): boolean { return this.guard(() => { const now = this.time(), tie = this.brain.tie(now); return (tie?.kind === 'cling' && tie.u === u) || (this.sway?.u === u && this.easing(now)); }, false); }
  /** 얼굴을 붙잡힌 사람 u 의 모습: 던지려고 몸을 젖혔다 내밀고, 그 뒤로는 앞을 못 보고 좌우로 허둥댄다(막힌 데로는 가지 않는다). at 은 그 사람의 원래 자리다. */
  flail(u: string, { x, z, dir }: { x: number; z: number; dir: OfficeFacing }): OfficePose | null {
    return this.guard(() => {
      const { port, brain } = this, now = this.time(), tie = brain.tie(now), grid = brain.land?.grid, reduce = port.reduce(), stand = { x, z, dir, moving: false, walkT: 0, lift: 0, roll: 0 };
      if (tie?.kind !== 'cling' || tie.u !== u || !grid) {
        const { sway } = this, k = sway?.u === u ? 1 - catSoft(Math.min(1, (now - sway.at) / FLAIL.free)) : 0;
        return sway && k > 0 ? { ...stand, x: x + sway.x * k, z: z + sway.z * k, moving: !reduce, walkT: (now - sway.at) / 1000 } : null;
      }
      const since = now - tie.from, t = (since - CAT_CLING.wind - CAT_CLING.push) / 1000;
      if (t < 0) {
        const [dx, dz] = CAT_STEP[FACES[dir]], lean = reduce ? 0 : FLAIL.lean * (since < CAT_CLING.wind ? -catSoft(Math.min(1, since / FLAIL.back)) : 1);
        return { ...stand, x: x + dx * lean, z: z + dz * lean };
      }
      const { yaw } = port.view(), front = officeTurnFacingBack(officeTurn(Math.round(yaw)), 'D'), [rx, rz] = rightOf(yaw), goal = reduce ? 0 : Math.sin(t * FLAIL.turn) * CAT_CLING.sway, way = Math.sign(goal);
      let far = 0;
      while (far < Math.abs(goal)) { const next = Math.min(Math.abs(goal), far + 0.1); if (officeHits(grid, x + rx * way * next, z + rz * way * next)) break; far = next; }
      this.sway = { u, x: rx * way * far, z: rz * way * far, at: now };
      return { ...stand, x: x + rx * way * far, z: z + rz * way * far, dir: front, moving: !reduce, walkT: reduce ? 0 : t * FLAIL.step };
    }, null);
  }

  // ─── 낚싯대 ───

  /** 낚싯대를 들고 있나. */
  get rodding(): boolean { return !this.dead && this.rod !== null; }
  /** 끝에 tip(OFFICE_CAT_TIPS 의 번호)을 달고 든다(null 이면 넣는다). 안고 있던 고양이는 내려놓는다. 들 수 없는 때면 false. */
  takeRod(tip: number | null): boolean {
    if (tip === null) return this.stowRod();
    return this.guard(() => {
      const { port, rods } = this;
      if (!port.hands()) { port.note('지금은 낚싯대를 들 수 없어요'); return false; }
      if (this.carrying) this.putDown(null);
      this.errand = this.pressing = null;
      this.rod = { tip, count: 0, at: -Infinity };
      rods.mine = tip;
      this.touch(); this.soon(); port.wake();
      return true;
    }, false);
  }
  stowRod(): boolean {
    if (!this.rod) return false;
    this.rod = null;
    this.rods.mine = null;
    this.soon();
    this.port.wake();
    return true;
  }

  /** 휘두른다. to 는 끝을 던질 바닥이고, 없으면 보고 있는 쪽 앞이다. 던질 데가 없으면 false. */
  swingRod(to: CatPoint | null): boolean {
    return this.guard(() => {
      const { rod, port, brain, rods } = this, spot = rod && port.free() ? this.castTo(to) : null, perf = performance.now(), now = this.time();
      if (!rod || !spot) return false;
      this.touch();
      port.face(spot);
      const bait = brain.playing(now)?.bait;
      // 막 던졌거나 고양이가 덤비는 중이면 대만 까딱인다: 끝은 정해진 대로 간다.
      if (perf - rod.at < CAT_ROD.every || (bait?.u === port.me && now < bait.free)) rods.nod();
      else {
        const count = perf - rod.at < CAT_ROD.again ? Math.min(99, rod.count + 1) : 0;
        this.rod = { ...rod, count, at: perf };
        this.home.did('rod');
        if (!brain.swing(spot, rod.tip, count)) {
          const deed = parseOfficeCatDeed({ k: 'd', a: 'cast', t: Math.round(now), g: rod.tip, to: [spot.x, spot.z] }, officeThingKeyOf);
          if (deed?.a === 'cast') { this.flick(port.me, deed); if (!port.slow()) port.send(deed); }
        }
      }
      this.soon();
      return true;
    }, false);
  }
  /** 던질 바닥: 누른 데(가구 위면 그 곁), 없으면 보고 있는 쪽 앞의 아무 데나. 앞이 벽이면 조금씩 옆으로 돌려 본다. */
  private castTo(to: CatPoint | null): CatPoint | null {
    const { brain: { land }, port } = this, { x, z } = this.around().self;
    if (!land) return null;
    const fits = (at: CatPoint | null): at is CatPoint => !!at && land.clear(at.x, at.z) && catFar(x, z, at.x, at.z) > 0.5 && Number.isFinite(port.far(at));
    if (to) { const at = land.clear(to.x, to.z) ? to : land.near(to.x, to.z, 1.2); return fits(at) ? { x: at.x, z: at.z } : null; }
    const [ax, az] = this.ahead({ x, z });
    for (const turn of CAST.turns) {
      const cos = Math.cos(turn), sin = Math.sin(turn), dx = ax * cos - az * sin, dz = az * cos + ax * sin;
      for (let i = 0; i < 8; i++) {
        const far = CAST.from + Math.random() * CAST.wide, side = (Math.random() * 2 - 1) * CAST.side, at = { x: x + dx * far - dz * side, z: z + dz * far + dx * side };
        if (fits(at)) return at;
      }
    }
    const at = land.near(x + ax * CAST.from, z + az * CAST.from, 2);
    return fits(at) ? at : null;
  }
  /** 고양이가 못 본 낚싯대질(남의 것도 이렇게 온다): 낚싯대만 보인다. 가까이에서 자고 있으면 귀가 까딱한다. */
  private flick(u: string, deed: Extract<OfficeCatDeed, { a: 'cast' }>): void {
    const { shown } = this;
    this.rods.cast(u, deed, this.time());
    if (shown?.step && catAsleep(shown.step) && catFar(shown.x, shown.z, deed.to[0], deed.to[1]) < CAST.ears) this.twitched = performance.now();
  }

  /** 내가 보고 있는 쪽(세계). */
  private ahead(at: CatPoint): readonly [number, number] {
    for (const [dx, dz] of [CAT_STEP[0], CAT_STEP[2], CAT_STEP[4], CAT_STEP[6]]) if (this.port.facing({ x: at.x + dx * 2, z: at.z + dz * 2 })) return [dx, dz];
    return CAT_STEP[0];
  }
  /** 사무실이 보이지 않게 됐다 · 떠난다: 나에게 붙어 있던 고양이를 그 자리에 놓는다. */
  letGo(): void { this.guard(() => { this.pressing = this.errand = this.mouse = null; this.tagUntil = 0; this.tagHeld = false; this.stowRod(); this.rods.hide(); this.choir.hush(); this.brain.letGo(); this.kitten.brain.letGo(); }, undefined); }

  // ─── 심부름: 멀면 걸어가서 ───

  /** 수첩에서 고양이를 눌렀다: 그 곁으로 걸어간다. */
  visit(who: CatWho = 0): void { this.guard(() => { if (!this.shownOf(who)) this.port.note(farFrom(who)); else this.begin('visit', who); }, undefined); }
  private shownOf(who: CatWho): CatShown | null { return who ? this.kitten.shown : this.shown; }

  private begin(what: What, who: CatWho): void {
    const bar = what === 'lift' ? (who ? this.kitten.brain.liftBar() : this.brain.liftBar()) : null;
    if (bar === 'high') { this.port.note('너무 높은 데 있어서 손이 닿지 않아요'); return; }
    if (bar) this.port.note('지금은 다른 동료와 있어서 안을 수 없어요');
    if (what === 'lift') this.stowRod();
    this.errand = { what: bar ? 'pet' : what, who, until: performance.now() + (what === 'visit' ? PATIENCE.visit : PATIENCE.touch), to: null, end: null };
    this.touch();
    this.port.wake();
  }

  private run(perf: number): void {
    const { errand, port, brain, kitten } = this;
    if (!errand) return;
    const { what, who } = errand, opens = what === 'open', shown = opens ? null : this.shownOf(who), target: CatPoint | null = opens ? this.meeting.closed : what === 'gift' ? brain.gift()?.at ?? null : shown;
    if (!target || (!shown && !opens) || perf > errand.until || !port.free()) { this.errand = null; return; }
    const high = what !== 'gift' && !!shown && shown.y > 0.3, close = opens ? REACH.box : high ? REACH.keyTop : REACH.key, reach = opens ? REACH.box : what === 'visit' ? REACH.visit : high ? REACH.top : REACH.floor;
    // 놓은 길을 걷는 중이면 고양이 옆까지 마저 간다. 돌아다니는 고양이는 손이 닿는 대로 만진다.
    const end = port.end(), going = errand.end !== null && end !== null, far = port.far(target), near = far <= (what === 'visit' && !errand.to ? close : reach) && (!going || shown?.move === 'walk' || shown?.move === 'run'), keyed = port.keyed();
    // 걷는 키를 누르고 있으면 그만둔다. 이미 손이 닿으면 걷던 채로 한다.
    if (keyed && !near) { this.errand = null; return; }
    // 화면에서 고양이의 옆자리부터: 앞에 서면 사람의 등에 고양이가 가린다.
    const [rx, rz] = rightOf(port.view().yaw), aside = (at: CatPoint) => (at.x - target.x) * rx + (at.z - target.z) * rz, within = (at: CatPoint, most: number) => { const away = Math.hypot(at.x - target.x, at.z - target.z); return away >= (opens ? 0.85 : 0.35) && away <= most - 0.05; };
    // 상자는 오른쪽 옆에서 연다: 왼쪽은 정대준이 지켜볼 자리이고, 앞은 아기 고양이가 뛰어나올 자리다(오른쪽 앞은 그다음).
    const beside = () => (opens ? port.walkNear(target, (at) => within(at, close) && aside(at) >= 0.9 && (at.z - target.z) * rx - (at.x - target.x) * rz < 0.6) || port.walkNear(target, (at) => within(at, close) && aside(at) >= 0.9)
      : port.walkNear(target, (at) => within(at, close) && Math.abs(aside(at)) >= 0.6));
    if (near && opens && !keyed && !errand.to && this.blocks(target) && beside()) { errand.to = { x: target.x, z: target.z }; errand.end = port.end(); return; }
    if (near) {
      this.errand = null;
      if (going) port.stop();
      port.face(target);
      this.touch();
      if (opens) this.meeting.open(this.time(), perf);
      else if (who === 1) { if (what === 'pet') kitten.brain.pet(); else if (what === 'lift') { if (kitten.brain.lift()) this.home.keep('held', '1'); else if (kitten.brain.liftBar()) kitten.brain.pet(); } } else if (what === 'pet') brain.pet();
      else if (what === 'lift') { if (brain.lift()) this.home.keep('held', '1'); else if (brain.liftBar()) brain.pet(); }
      else if (what === 'gift') { const got = brain.takeGift(); if (got !== null) port.note(`${WHO_IS[0]} 준 ${OFFICE_CAT_GIFTS[got].name}! 수첩에 담았어요`); }
      return;
    }
    if (port.stand()) return;
    // 다른 데를 눌러 길이 달라졌다.
    if (errand.end && end && Math.hypot(end.x - errand.end.x, end.z - errand.end.z) > 0.01) { this.errand = null; return; }
    if (errand.to && end && Math.hypot(errand.to.x - target.x, errand.to.z - target.z) < 0.9) return;
    if (!beside() && !port.walkNear(target, (at) => within(at, reach))) {
      this.errand = null;
      if (far > reach) port.note(opens ? '상자가 있는 곳까지 걸어갈 수 없어요' : farFrom(who));
      return;
    }
    errand.to = { x: target.x, z: target.z };
    errand.end = port.end();
  }

  /** 내가 서 있는 데가 상자를 가리거나 고양이들이 설 데인가: 상자의 앞과 왼쪽. 앉아 있거나 상자 뒤에 있으면 아니다. */
  private blocks(box: CatPoint): boolean {
    const { x, z, seat } = this.around().self, [rx, rz] = rightOf(this.port.view().yaw), dx = x - box.x, dz = z - box.z;
    return seat === null && dx * rx + dz * rz < 0.7 && dz * rx - dx * rz > -0.4;
  }

  // ─── 떨어뜨린 것 ───

  /** 바닥의 책상 물건 가운데 고양이가 떨어뜨린 것들. */
  private spills(): OfficeThingKey[] {
    const { land } = this.brain;
    return land ? this.port.floor().filter(({ of, at }) => catDropped(land, catDeskOfOwner(land, of[0]), of, at)).map(({ of }) => of) : [];
  }
  /** 바닥의 그 물건을 눌렀다: 고양이가 떨어뜨린 것이면 바로 제자리로 올리고 true. */
  tidyOne(id: string): boolean {
    return this.guard(() => { const of = this.spills().find((one) => one.join('|') === id); if (!of) return false; this.touch(); this.brain.tidy([of]); this.port.wake(); return true; }, false);
  }
  /** 모두 제자리로(사람이 던진 것은 그대로). 내 화면의 잡동사니도 치운다. */
  tidy(): void { this.guard(() => { this.brain.tidy(this.spills()); this.brain.litter.clear(); this.port.wake(); this.soon(); }, undefined); }

  // ─── 수첩 ───

  /** 소리를 켰다: 짧게 대답해 얼마나 큰지 들려준다. */
  chirp(): void { this.guard(() => this.choir.say('ask'), undefined); }

  /** 수첩에 적을 지금. 고양이가 없으면 null. */
  book(nameOf: (u: string) => string, roomOf: (x: number, z: number) => string): CatBookNow | null {
    return this.guard(() => {
      const { brain, port: { me }, scare: { step: fright } } = this, small = this.kitten.brain, { land } = brain, now = this.time(), plain = brain.seen(now), play = fright ? null : brain.playing(now), seen = plain && fright ? { ...plain, move: fright.move, step: fright } : plain;
      if (!land || !seen) return null;
      const kid = this.home.met() ? small.seen(now) : null, heels = small.heeling(now);
      return {
        ...catDoing({ seen, at: now, play: play && (play.tie || now < play.busy) ? play : null, tie: brain.tie(now), land, me, nameOf, roomOf }),
        spilled: brain.spilledBy(now), fallen: this.spills().length + brain.litter.seen(now).length, tune: brain.tuned, rod: this.rod?.tip ?? null,
        kitten: kid && kittenDoing({ seen: kid, play: small.playing(now), heels: heels !== null, me, nameOf }), desks: [...new Set(land.homes.map(({ owner }) => owner))].filter((u) => u !== me), bar: brain.mailBar(),
      };
    }, null);
  }
  /** 수첩에서: 서버가 맡아 준 내 쪽지를 받으러 온다 · 서버에서 되돌려 받은 쪽지를 돌려주러 온다. */
  giveMail(letter: CatLetter): void { this.guard(() => { this.brain.giveMail(letter); this.soon(); }, undefined); }
  takeMail(letter: CatLetter): void { this.guard(() => { this.brain.takeMail(letter); this.soon(); }, undefined); }
  /** 수첩에 붙일 아기 고양이의 사진(한 변이 side 점). 그림판이 없으면 null. */
  portrait(pose: KittenPose, side: number): OfficePixels | null { return this.guard(() => { const renderer = this.port.renderer(); return renderer && this.kitten.portrait(pose, side, renderer); }, null); }
  /** 주인이 조절판을 바꿨다: 다음 칸부터, 모두에게. */
  retune(tune: OfficeCatTune): void { this.guard(() => { this.brain.setTune(tune, true); this.port.send({ k: 'd', a: 'tune', m: tune }); }, undefined); }

  // ─── 무대가 보는 것 ───

  /** 문을 여닫을 때 볼 자리들. */
  get at(): CatPoint[] { return [this.shown, this.kitten.posed && this.kitten.shown].flatMap((one) => (one ? [{ x: one.x, z: one.z }] : [])); }
  get visible(): boolean { return !this.dead && (this.sprite.visible || this.kitten.visible || this.rods.visible || this.meeting.visible); }
  /** 방의 어둠을 곱한 뒤 따로 그릴 것(눈빛 · 물빛). 없으면 null. */
  get glow(): Scene | null { return !this.dead && this.sprite.glowing ? this.sprite.glow : null; }

  /** 점검용(개발 실행의 손잡이와 시험). */
  peek() {
    const { shown, posed, brain, sprite } = this, now = this.time(), tie = brain.tie(now), play = brain.playing(now);
    return {
      dead: this.dead, now, at: shown && { x: shown.x, z: shown.z, y: shown.y }, move: shown?.move ?? null, dir: shown?.dir ?? null, visible: this.visible, glowing: sprite.glowing, frame: posed?.frame.key ?? null, drawn: sprite.frames.drawn,
      act: play && (play.tie || now < play.busy) ? play.anchor.a : null, tie: tie && { kind: tie.kind, u: tie.u }, errand: this.errand?.what ?? null, pressing: !!this.pressing, litter: brain.litter.seen(now).length, head: this.over(0), step: shown?.step ?? null, kitten: this.kitten.peek(now),
      rod: this.rod && { ...this.rod, end: this.rods.end(this.port.me) }, bait: play?.bait ?? null, parcel: this.meeting.closed, meeting: this.meeting.playing,
    };
  }

  /** 점검용: 고양이에게 시켜 본다(거리를 보지 않는다). m 은 우당탕탕의 갈래이거나, 만지고 드는 고양이의 번호다. */
  dev(what: 'pet' | 'lift' | 'down' | 'gift' | 'riot' | 'fling' | 'open', m = 0): boolean {
    return this.guard(() => {
      const brain = m === 1 ? this.kitten.brain : this.brain;
      this.soon();
      return what === 'open' ? this.meeting.open(this.time(), performance.now()) : what === 'pet' ? !!brain.pet() : what === 'lift' ? brain.lift() : what === 'down' ? this.putDown(null) : what === 'fling' ? this.brain.fling() : what === 'gift' ? this.brain.takeGift() !== null : this.brain.riotNow(m);
    }, false);
  }

  /** 다음에 볼 것이 있을 때까지 무대가 자는 동안의 시계(무대는 제 시계를 두지 않는다): 때가 되면 무대를 깨운다. */
  doze(ms: number): void { this.rouse(); this.alarm = setTimeout(() => { this.alarm = null; this.port.poke(); }, ms); }
  rouse(): void { if (this.alarm !== null) { clearTimeout(this.alarm); this.alarm = null; } }

  dispose(): void {
    this.dead = true;
    this.rouse();
    this.choir.dispose();
    this.sprite.dispose();
    this.kitten.dispose();
    this.rods.dispose();
    this.meeting.dispose();
    this.lens.dispose();
    this.quiet();
  }
}
