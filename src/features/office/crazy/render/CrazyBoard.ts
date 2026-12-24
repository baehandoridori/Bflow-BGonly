/**
 * 판 그리기. 규칙의 상태(match)와 이번에 일어난 일(events)을 읽기만 한다 — 여기서 규칙을 바꾸는 길은 없다(설계 §9).
 * 도트 그림판(low)에 줄마다 [블록 → 아이템 → 풍선 → 사람 → 덤불 → 그 줄의 방귀] 차례로 그리고, 그 위에 비침 · 방울 · 표시를 얹은 뒤 화면의
 * 그림판(out)에 정수배로 키워 옮긴다. 이름과 말은 키운 그림판에 써서 또렷하다. 때는 모두 판의 틱이라 멈추면 그림도 멈춘다.
 */
import { officeShade } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';
import { buildOfficeFrames, officeArtShown } from '../../domain/officeSprite.ts';
import type { OfficeArt, OfficeFrameKey } from '../../domain/officeSprite.ts';
import { CRAZY_CURSES, CRAZY_ITEMS, pickNote } from '../crazyItems.ts';
import type { CrazyStyle } from '../crazyStyles.ts';
import { readCrazyWear } from '../crazyWear.ts';
import { eachArmCell } from '../rules/blast.ts';
import { bossJets, crossBoss } from '../rules/boss.ts';
import { groundOf } from '../rules/floor.ts';
import { closeTick, eachAround, eachStink, gasNow, puffReach } from '../rules/gas.ts';
import { CRAZY_MAPS } from '../rules/maps.ts';
import type { CrazyShop } from '../rules/maps.ts';
import { poopAim } from '../rules/poop.ts';
import { CRAZY_FIXED } from '../rules/tune.ts';
import { BLOCK, CRAZY_CELLS, CRAZY_STEP, CRAZY_TPS, CRAZY_W, CURSE, FLOOR, GAS, ITEM, airy, beltOf, bossCells, cellOf, inCrazy, onBoard } from '../rules/types.ts';
import type { CrazyBalloon, CrazyBoss, CrazyDir, CrazyEvent, CrazyMapId, CrazyMatch, CrazyPlayer, CrazyPoop, CrazySize } from '../rules/types.ts';
import { quickened } from '../rules/walk.ts';
import { CRAZY_ANGLES, CRAZY_CELL, CRAZY_SEAT_COLORS, CRAZY_TEAM_COLORS, crazyArt, crazyBalloon, crazyBlockKey, crazyBlocks, crazyRoomArt, crazyShops, eachBeltEdge, iconCrop, twinAt } from './crazyArt.ts';
import type { CrazyAngle, CrazyArtKey } from './crazyArt.ts';
import { CRAZY_BLOCK_TONES } from './crazyBlockArt.ts';
import type { CrazyPiece } from './crazyBlockArt.ts';
import { BOSS_H, BossShow } from './crazyBossShow.ts';
import { BUBBLE_FRAMES, BUBBLE_LEFT, BUBBLE_REEK, BUBBLE_SIZE, BUBBLE_SPENT, bubbleFrame, bubbleVeil } from './crazyBubble.ts';
import type { BubbleFrame } from './crazyBubble.ts';
import { BELT_FRAMES, beltSides, bushKind, crazyFloor } from './crazyFloorArt.ts';
import { CrazyFx, WORD_LIFE } from './crazyFx.ts';
import type { CrazyWord } from './crazyFx.ts';
import { BalloonPath, rustling, watching } from './crazySpots.ts';
import type { BalloonSpot } from './crazySpots.ts';
import { SandeTrail, SpeedTrail, Thrust, ghostKeeps, ghostStep, sandeGlow } from './crazyTrails.ts';
import type { CrazyGhost, CrazyWisp } from './crazyTrails.ts';
import { createCrazyGas } from './gasGpu.ts';
import { GAS_TABLE, gasColors, gasHues, gasTable, styleHue } from './gasHues.ts';
import type { CrazyGas } from './gasShapes.ts';
import { BALL, BALL_TALL, ballPic } from './wear/balls.ts';
import { WearShow } from './wear/wearShow.ts';
import type { WearPlace } from './wear/wearShow.ts';

/** 판 둘레의 도트: 왼쪽 · 오른쪽 벽, 위쪽 벽과 창문, 아래 벽. 판이 화면에서 차지하는 자리가 크도록 벽의 두께만큼만 둔다. */
const LEFT = 8, TOP = 50, BOTTOM = 8, WINDOW_Y = 10;
/** 방귀는 바닥에서 조금 떠 있다. */
const LIFT = 5;
/** 바라보는 쪽(1 위 · 2 아래 · 3 왼쪽 · 4 오른쪽)의 그림. */
const FACING = ['D', 'U', 'D', 'L', 'R'] as const;
const FONT = '"Pretendard Variable", Pretendard, "Noto Sans KR", "Malgun Gothic", sans-serif';

// ── 순수한 셈 ─────────────────────────────────────────────────────────────────

/** 그 각도와 맵 크기에서 도트 그림판의 크기와, 판이 시작하는 자리. */
export function boardLayout(angle: CrazyAngle, size: CrazySize): { w: number; h: number; left: number; top: number; cellH: number } {
  const { cellH } = CRAZY_ANGLES[angle];
  return { w: LEFT * 2 + size.w * CRAZY_CELL, h: TOP + size.h * cellH + BOTTOM, left: LEFT, top: TOP, cellH };
}

type Sheet = { readonly w: number; readonly h: number };
/** 놀이판을 칸(css 점)에 꽉 채운 크기. ratio 는 화면의 배율이고, 화면의 점으로 세면 늘 정수다. */
export function boardFit(roomW: number, roomH: number, { w, h }: Sheet, ratio: number): { width: number; height: number } {
  const wide = Math.floor(Math.min(roomW, (roomH * w) / h) * ratio);
  return { width: wide / ratio, height: Math.round((wide * h) / w) / ratio };
}
/** 폭이 width(css 점)인 판의 도트 하나가 차지하는 화면의 점(scale)과, 그 크기로 줄이기 전에 도트를 키워 둘 정수배(up). */
export function boardSheet(width: number, { w }: Sheet, ratio: number): { scale: number; up: number } {
  const scale = Math.round(width * ratio) / w;
  return { scale, up: Number.isInteger(scale) ? scale : Math.min(5, Math.ceil(scale)) };
}

/** 앞(아래) 칸에 블록이 서 있어 가려지는 자리인지. 그런 자리의 사람 · 풍선 · 아이템은 블록 너머로 비쳐 보인다. 철조망은 뒤가 그대로 보인다. */
export function hiddenBehind(match: CrazyMatch, x: number, z: number): boolean {
  const cx = Math.round(x), cz = Math.round(z) + 1;
  return cz < match.h && !airy(match.blocks[cellOf(cx, cz)]);
}

/** 가게가 선 칸들. */
export const shopCells = ({ x, z, w, h }: CrazyShop): number[] => Array.from({ length: w * h }, (_, i) => cellOf(x + (i % w), z + Math.floor(i / w)));

export type CrazyMark = 'poop' | 'close' | 'puff' | 'slam';

/** 곧 위험해질 칸: 날아오거나 부글거리는 응가의 5×5(냄새가 닿을 때까지), 2초 안에 조여 올 겹, 창문 방구가 뻗을 줄, 떠 있는 거대 명훈카와가 떨어질 자리와 그 둘레. 블록이 있는 칸은 빼고 준다. */
export function floorMarks(match: CrazyMatch): Map<number, CrazyMark> {
  const out = new Map<number, CrazyMark>(), { tick, blocks, boss } = match;
  const dye = (cell: number, kind: CrazyMark) => { if (airy(blocks[cell])) out.set(cell, kind); }, mark = (x: number, z: number, kind: CrazyMark) => { if (inCrazy(x, z)) dye(cellOf(x, z), kind); };
  if (match.closing) {
    for (let cell = 0; cell < CRAZY_CELLS; cell++) {
      const x = cell % CRAZY_W, z = Math.floor(cell / CRAZY_W), at = closeTick(match, x, z);
      if (tick >= at - CRAZY_FIXED.closeWarn && tick < at) mark(x, z, 'close');
    }
  }
  for (const puff of match.puffs) if (tick < puff.from) for (let z = 0; z < puffReach(blocks, puff.x); z++) mark(puff.x, z, 'puff');
  for (const { x, z } of match.tosses) eachStink({ x, z, stink: 0, spread: 0 }, (cx, cz) => mark(cx, cz, 'poop'));
  for (const poop of match.poops) if (tick < poop.stink + poop.spread) eachStink(poop, (x, z, from) => { if (tick < from) mark(x, z, 'poop'); });
  if (boss?.act === 'leap') {
    for (const cell of bossCells(boss)) dye(cell, 'slam');
    eachAround(boss, (cell) => dye(cell, 'slam'));
    if (crossBoss(boss)) for (const { x, z, arms } of bossJets(blocks, boss)) eachArmCell(x, z, arms, (cell) => dye(cell, 'slam'));
  }
  return out;
}

/** 숨의 빠르기(1초에 몇 번): 여느 때 · 터지기 직전. 끝의 RUSH 초 동안 뒤의 것으로 빨라진다. */
const CALM = 0.7, HURRY = 4, RUSH = 0.8;

/** 부풀었다 가라앉는 숨(-1~1)과, 끝이 얼마나 가까운지(0~1). 나이로만 정하므로 판이 길어져도 빨라지지 않는다. 시각은 틱이다. */
function breathe(from: number, until: number, now: number): { breath: number; rush: number } {
  const age = Math.max(0, now - from) / CRAZY_TPS, over = Math.max(0, RUSH - Math.max(0, until - now) / CRAZY_TPS);
  return { breath: Math.sin((CALM * age + ((HURRY - CALM) * over * over) / (2 * RUSH)) * Math.PI * 2), rush: over / RUSH };
}

/** 풍선의 가로 · 세로 배수: 놓자마자 부풀어 오르고, 천천히 숨 쉬다가, 터지기 직전에 빠르게 떨며 커진다. */
export function balloonShape(b: Pick<CrazyBalloon, 'from' | 'at'>, now: number): { w: number; h: number } {
  const { breath, rush } = breathe(b.from, b.at, now), grow = Math.min(1, 0.55 + Math.max(0, now - b.from) / 14) * (1 + 0.12 * rush * rush), sway = breath * (0.05 + 0.03 * rush);
  return { w: grow * (1 + sway), h: grow * (1 - sway) };
}

/** 머리 위로 든 풍선의 아래 끝이 발(foot, 그림판의 y)에서 얼마나 위인지(도트). 머리카락에 살짝 얹힌다. crown 은 머리 위로 솟은 것을 입은 만큼이고, 맨 윗줄에서 서 있거나 뛰어오를 때는 그림판 위로 잘리지 않게 내려온다. */
export const raiseLift = (foot: number, tall: number, crown: number): number => Math.min(44 + crown, foot - tall - 1);

/** 이름표의 위 끝(도트). lift 는 이름표의 아래 끝이 발에서 얼마나 위인지. 맨 윗줄에서도 판 안에 다 들어온다. */
export const tagTop = (foot: number, lift: number, tall: number): number => Math.max(0, foot - lift - tall);
/** 이름표의 왼쪽 끝. 판의 양 끝에 서 있어도 판 안에 다 들어온다. */
export const tagLeft = (center: number, wide: number, board: number): number => Math.max(1, Math.min(board - wide - 1, center - wide / 2));
/** 이름표 글자의 크기(도트). dot 은 도트 하나가 차지하는 화면의 점: 판이 작게 보이면 글자만은 화면에서 읽을 만하게 키운다. */
export const tagFont = (mine: boolean, dot: number): number => Math.max(mine ? 7.4 : 6.5, Math.min(14, (mine ? 11.5 : 10.5) / dot));

/** 창문마다 서 있는 사람의 자리 번호: 아주 진 사람과, 잠깐 떠나 다시 나올 때를 기다리는 사람. */
export function windowSeats(match: CrazyMatch): number[][] {
  return CRAZY_MAPS[match.map].windows.map((_, i) => match.players.filter((p) => !onBoard(p) && p.window === i).map((p) => p.seat));
}

/** 팀전이면 팀 색, 개인전이면 시작 자리의 색. */
export const crazyColor = (match: CrazyMatch, p: CrazyPlayer): string => (match.mode === 'team' ? CRAZY_TEAM_COLORS[p.team as 0 | 1] : CRAZY_SEAT_COLORS[p.spot]);

// ── 그림판 ────────────────────────────────────────────────────────────────────

function sheet(w: number, h: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('그림판을 만들 수 없다');
  g.imageSmoothingEnabled = false;
  return g;
}

function sprite(px: OfficePixels): HTMLCanvasElement {
  const g = sheet(px.w, px.h);
  g.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.w, px.h), 0, 0);
  return g.canvas;
}

/** 그림의 둘레를 2점 굵기로 두른 것(속까지 그 색으로 찬 한 장). 그림의 왼쪽 위에서 2점씩 밖에 대고 먼저 그린다. */
function haloOf(image: HTMLCanvasElement, hex: string): HTMLCanvasElement {
  const g = sheet(image.width + 4, image.height + 4);
  for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (a * a + b * b <= 5) g.drawImage(image, 2 + a, 2 + b);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = hex; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  return g.canvas;
}

/** 그림을 그 색 하나로 채운 것. */
function dyed(image: HTMLCanvasElement, hex: string): HTMLCanvasElement {
  const g = sheet(image.width, image.height);
  g.drawImage(image, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = hex; g.fillRect(0, 0, image.width, image.height);
  return g.canvas;
}

/** 샤샤샥 잔상 한 단: 그 사람의 색을 반쯤 입히고, 단이 뒤일수록 도트를 성기게 뺀다. */
function thinned(image: HTMLCanvasElement, hex: string, step: number): HTMLCanvasElement {
  const g = sheet(image.width, image.height);
  g.drawImage(image, 0, 0);
  g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.5;
  g.fillStyle = hex; g.fillRect(0, 0, image.width, image.height);
  g.globalAlpha = 1;
  for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) if (!ghostKeeps(step, x, y)) g.clearRect(x, y, 1, 1);
  return g.canvas;
}

/** 갇힌 사람을 감싸고 도는 방귀 방울 한 바퀴의 그림. 처음 쓸 때 한 번만 굽는다. */
let bubbles: readonly { back: HTMLCanvasElement; front: HTMLCanvasElement; rim: BubbleFrame['rim'] }[] | null = null;
function bubbleArt(): NonNullable<typeof bubbles> {
  return bubbles ??= Array.from({ length: BUBBLE_FRAMES }, (_, frame) => {
    const { back, front, rim } = bubbleFrame(frame), bake = (data: Uint8ClampedArray) => sprite({ w: BUBBLE_SIZE, h: BUBBLE_SIZE, data });
    return { back: bake(back), front: bake(front), rim };
  });
}

/** 색표의 색을 그림판이 읽는 글로. */
const TONES = GAS_TABLE.map((tones) => tones.map(([r, g, b]) => `rgb(${r},${g},${b})`));
/** 산데비스탄으로 갈라진 두 색과, 판에 깔리는 색. */
const SPLIT = ['#22e0dc', '#ff3f96'] as const, DUSK = '#2c8f9c';

/** 이름표의 아래 끝이 발에서 얼마나 위인지(도트). */
const tagLift = (p: CrazyPlayer): number => (p.state === 'caught' ? 53 : p.ride ? 62 : 47) + (p.aim > 0 ? 22 : 0);
/** 블록이 부서질 때 튀는 조각. */
const WIRE_SHARDS = ['#7d8698', '#2f333d', '#dfe5ee'] as const, SHOP_SHARDS = ['#c96a50', '#78b893', '#e9e4d8'] as const, POOP_SHARDS = ['#8d5b33', '#6b4122', '#b88350'] as const, POOP_BITS = ['#eedea0', '#d0ba62', '#a48c3e'] as const;
function shardsOf(map: CrazyMapId, cell: number, block: number): readonly string[] {
  if (block === BLOCK.poop) return POOP_SHARDS;
  const key = crazyBlockKey(map, cell, block);
  if (key === 'fence' || key === 'ruin') return key === 'fence' ? WIRE_SHARDS : SHOP_SHARDS;
  const [body, mark] = CRAZY_BLOCK_TONES[map][key];
  return [body, officeShade(body, -0.24), mark];
}
const WATER = ['#ffffff', '#b9e4f5', '#6fb8dc'] as const;
/** 바닥에 물드는 예고의 색. */
const MARK_COLOR: Readonly<Record<CrazyMark, string>> = { poop: '208,186,98', close: '160,205,66', puff: '160,205,66', slam: '255,92,128' };
/** 금이 간 응가의 금(칸 안의 자리, 아래에서 위로). */
const CRACKS = [[17, 31], [16, 29], [17, 27], [19, 25], [18, 23], [16, 21], [17, 19], [11, 13], [12, 15], [10, 16], [23, 12], [22, 14]] as const;

/** 판에 나오는 한 사람의 모습. 자리 차례대로 준다. */
export interface CrazyLook { name: string; art: OfficeArt; /** 방귀 색과 소리와 입은 것. 없으면 초록 부우욱이다. */ style?: CrazyStyle }

/** 방의 무대(crazyLounge.ts)에서 정하는 한 사람의 몸짓. 판에서는 쓰지 않는다. */
export interface CrazyPose { /** 발이 바닥에서 뜬 높이(도트). */ lift: number; /** 0 이면 그리지 않는다. */ alpha: number; /** 집어 든 사람: 블록에 가려지지 않게 맨 나중에 그린다. */ held: boolean; /** 준비하며 머리 위로 풍선을 든 틱. 들지 않았으면 null. */ ball: number | null }
/** 방의 무대에서 한 사람이 그 틱에 있던 자리(칸)와 뜬 높이(도트). moving 은 자리를 옮기는 중인지다 — 그동안만 입은 샤샤샥이 남는다. */
export interface CrazyStride { x: number; z: number; lift: number; moving: boolean }

export type Frames = Record<OfficeFrameKey, HTMLCanvasElement>;
const drawnFrames = new WeakMap<OfficeArt, Frames>();
/** 한 사람의 걷는 그림들. 같은 그림은 한 번만 굽는다. */
export function framesOf(art: OfficeArt): Frames {
  let drawn = drawnFrames.get(art);
  if (!drawn) {
    const frames = buildOfficeFrames(officeArtShown(art));
    drawnFrames.set(art, drawn = {} as Frames);
    for (const key of Object.keys(frames) as OfficeFrameKey[]) drawn[key] = sprite(frames[key]);
  }
  return drawn;
}

/** 앞 틱과 지금 사이를 이어 그릴 자리. */
interface Shown { p: CrazyPlayer; x: number; z: number; /** 덤불에 숨어 이 화면에 안 보인다. */ unseen: boolean }
/** 풍선과 그것이 그려질 자리. */
interface Ball { b: CrazyBalloon; spot: BalloonSpot }
/** 사람이 변기에서 솟아나는 틱 · 위에서 떨어져 내려앉는 틱과 그 높이(도트). */
const RISE = 12, FALL = 16, HIGH = 96;
/** 여느 풍선의 키(도트, 숨으로 부풀 때까지). 입은 풍선의 것은 BALL_TALL 이다. */
const PLAIN_TALL = 34;
/** 떨어지기 시작하고 since 틱 뒤에 바닥에서 뜬 높이. */
const falling = (since: number): number => (since < FALL ? (1 - (since / FALL) ** 2) * HIGH : 0);
/** 한 차례에 여럿이 떨어질 때 다음 것이 뒤따르는 틱. 후두둑 떨어진다. */
const PATTER = 4;
/** 주웠다는 딱지의 글자색: 얻은 것이 있을 때 · 없을 때(그림도 흐리다). */
const GOT = '#ffe79a', FAINT = '#c9ccd8';

export class CrazyBoard {
  /** 이 키보드로 하는 사람의 자리. 이름을 또렷하게 하고, 겨눈 자리와 주운 것을 보여 준다. */
  mine: readonly number[] = [];
  /** 이름표를 그리는지. 방에서는 누를 수 있는 단추가 그 자리를 대신한다. */
  tags = true;
  poses: readonly CrazyPose[] = [];
  /** 맵이 바뀔 때 그 칸의 블록이 얼마나 떠 있는지: 1 아직 없음 → 0 내려앉음. */
  fall: ((x: number, z: number) => number) | null = null;
  private readonly out: CanvasRenderingContext2D;
  private low = sheet(1, 1);
  private fog = sheet(1, 1);
  private readonly gas: CrazyGas;
  private readonly fx = new CrazyFx();
  private people: readonly { name: string; frames: Frames; hue: number }[] = [];
  /** 팀전에서 쓰는 그림: 몸과 탈것의 둘레(색마다), 띠를 두른 풍선(자리마다). 처음 쓸 때 만든다. */
  private readonly halos = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>();
  private readonly banded = new Map<string, HTMLCanvasElement>();
  /** 잔상에 쓰는 그림: 그림마다 색과 단(또는 채운 색)으로 찾는다. */
  private readonly shades = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>();
  /** 맵의 크기(칸). 판 하나를 하는 동안 바뀌지 않는다. */
  private size: CrazySize;
  private angle: CrazyAngle = 'a';
  private layout: ReturnType<typeof boardLayout>;
  private art = {} as Record<CrazyArtKey, HTMLCanvasElement>;
  /** 지어 둔 방과 그 맵의 블록 · 바닥 장치. 각도나 맵이 바뀌면 다시 짓는다. */
  private map: CrazyMapId | null = null;
  private room: HTMLCanvasElement | null = null;
  private windows: readonly HTMLCanvasElement[] = [];
  private blocks = {} as Record<CrazyPiece, HTMLCanvasElement>;
  private shops: readonly HTMLCanvasElement[] = [];
  private floors: Record<'bushes' | 'toilets', readonly HTMLCanvasElement[]> & { belts: readonly (readonly HTMLCanvasElement[])[] } = { belts: [], bushes: [], toilets: [] };
  /** 움직이는 바닥의 칸: 벨트(dir 과 테두리가 있는 쪽)와 변기(dir 0). */
  private moving: readonly { cell: number; dir: number; sides: number }[] = [];
  /** 도트 하나가 차지하는 화면의 점(소수일 수 있다)과, 도트를 먼저 키워 두는 정수배. */
  private scale = 2;
  private up = 2;
  /** 도트를 up 배로 키운 그림판. scale 이 정수면 바로 키우면 되므로 없다. */
  private big: CanvasRenderingContext2D | null = null;
  /** 도트 하나가 차지하는 css 점. */
  private dot = 2;
  private readonly labels = new Map<string, HTMLCanvasElement>();
  /** 앞 틱의 자리 · 미끄러지는 블록 · 튀어나온 아이템. */
  private before: { x: number; z: number }[] = [];
  private readonly slides = new Map<number, { dir: number; tick: number }>();
  private readonly hops = new Map<number, number>();
  /** 위에서 떨어진 아이템(칸마다)과 다시 나온 사람(자리마다)의 그때. */
  private readonly gifts = new Map<number, number>();
  private readonly landed = new Map<number, number>();
  /** 굴러가고 실려 가는 풍선의 자리 · 변기에서 솟아난 사람(자리마다 그때). */
  private readonly path = new BalloonPath();
  private readonly trail = new SpeedTrail();
  private readonly split = new SandeTrail();
  private readonly thrust = new Thrust();
  /** 입은 것(render/wear/). */
  private readonly wear = new WearShow();
  private readonly risen = new Map<number, number>();
  /** 거대 명훈카와. 재우기에서 처음 쓸 때 만든다. */
  private giant: BossShow | null = null;
  /** 유체에 아직 흘리지 않은 시간(초). */
  private owed = 0;

  /** gas 는 방귀를 흘리는 것이다. 판은 그래픽카드로 흘리고(없으면 CPU), 치장 거울과 방의 무대는 저마다 가벼운 것을 준다. */
  constructor(canvas: HTMLCanvasElement, people: readonly CrazyLook[], size: CrazySize, gas: CrazyGas = createCrazyGas()) {
    const out = canvas.getContext('2d');
    if (!out) throw new Error('그림판을 만들 수 없다');
    this.gas = gas;
    const art = crazyArt();
    for (const key of Object.keys(art) as CrazyArtKey[]) this.art[key] = sprite(art[key]);
    this.out = out; this.size = size; this.layout = boardLayout('a', size);
    this.setPeople(people);
    this.setAngle('a');
  }

  /** was 는 저마다 앞에서는 몇 번째였는지다(방에서만 준다 — 사람이 들고 나며 차례가 밀린다). */
  setPeople(people: readonly CrazyLook[], was?: readonly number[]): void {
    this.people = people.map(({ name, art, style }) => ({ name, frames: framesOf(art), hue: styleHue(style) }));
    this.wear.dress(people.map(({ style }) => readCrazyWear(style?.wear)), was);
    this.labels.clear();
  }

  /** 다른 맵으로 바꾼다. */
  setSize(size: CrazySize): void { this.size = size; this.setAngle(this.angle); }

  setAngle(angle: CrazyAngle): void {
    this.angle = angle; this.layout = boardLayout(angle, this.size);
    const { w, h, cellH } = this.layout;
    this.low = sheet(w, h); this.fog = sheet(this.size.w * CRAZY_CELL, this.size.h * cellH);
    this.map = null;
    this.wear.clear(); // 남은 자국의 자리는 각도마다 다르다
    this.fit(this.scale, this.up);
  }

  /**
   * 화면에 보이는 폭(css 점)과 화면의 배율에 그림판을 맞춘다. 그림판의 점과 화면의 점이 하나씩 맞으므로 글자가 또렷하고, 도트는 정수배로 키웠다가 그 크기로
   * 부드럽게 줄여 어느 배율에서도 고르다(그대로 늘리면 어떤 도트는 한 점, 어떤 도트는 두 점이 된다).
   */
  resize(width: number, ratio: number): void {
    const dot = width / this.layout.w, { scale, up } = boardSheet(width, this.layout, ratio);
    if (dot !== this.dot) { this.dot = dot; this.labels.clear(); }
    this.fit(scale, up);
  }

  private fit(scale: number, up: number): void {
    const { w, h } = this.layout, { canvas } = this.out, wide = Math.round(w * scale), tall = Math.round(h * scale);
    if (this.scale !== scale) this.labels.clear();
    this.scale = scale; this.up = up;
    if (canvas.width !== wide || canvas.height !== tall) { canvas.width = wide; canvas.height = tall; }
    if (up === scale) this.big = null;
    else if (this.big?.canvas.width !== w * up || this.big.canvas.height !== h * up) { this.big = sheet(w * up, h * up); this.big.globalCompositeOperation = 'copy'; }
  }

  /** 판을 새로 시작한다. */
  reset(): void { this.fx.clear(); this.gas.reset(); this.slides.clear(); this.hops.clear(); this.gifts.clear(); this.landed.clear(); this.path.clear(); this.trail.clear(); this.split.clear(); this.thrust.clear(); this.wear.clear(); this.risen.clear(); this.before = []; this.owed = 0; }

  dispose(): void { this.gas.dispose(); }

  /** 틱을 돌리기 바로 앞에 부른다: 앞자리를 적어 두고 그 사이를 이어 그린다. */
  beforeStep(match: CrazyMatch): void { this.before = match.players.map(({ x, z }) => ({ x, z })); }

  /** 틱을 돌린 뒤에 부른다. */
  afterStep(match: CrazyMatch, events: readonly CrazyEvent[]): void {
    this.owed += 1 / CRAZY_TPS;
    this.trail.note(match, this.before, (seat) => this.wear.trailing(seat)); this.split.note(match, this.before); this.thrust.note(match, this.before);
    this.wear.step(match, this.before, this.place(), { pic: (p) => this.whole(match, p), unseen: (p) => this.unseen(match, p) });
    for (const event of events) this.react(match, event);
  }

  /** 방의 무대에서 온 틱 하나가 지났다. 규칙을 돌리지 않으므로 afterStep 대신 부른다. 비쳐 보이기만 하는 사람의 걸음은 null 이다. */
  beat(match: CrazyMatch, tick: number, strides: readonly (CrazyStride | null)[]): void {
    const at = this.place();
    this.owed += 1 / CRAZY_TPS;
    strides.forEach((one, seat) => {
      if (!this.wear.trailing(seat)) return;
      const ground = at.foot(one?.z ?? 0);
      this.wear.stroll(seat, one && { x: at.x(one.x), y: ground - one.lift, ground, moving: one.moving, tick, pic: this.whole(match, match.players[seat]) });
    });
    this.wear.blow(match.jets, tick, at);
  }

  // ── 일어난 일 ───────────────────────────────────────────────────────────────

  private spot(x: number, z: number): readonly [number, number] { return [LEFT + x * CRAZY_CELL + 16, TOP + z * this.layout.cellH + (this.layout.cellH >> 1)]; }

  /** 팀전이면 그 사람의 팀 색, 개인전이면 null. */
  private side(match: CrazyMatch, p: CrazyPlayer): string | null { return match.mode === 'team' ? crazyColor(match, p) : null; }

  private halo(image: HTMLCanvasElement, hex: string): HTMLCanvasElement {
    let kept = this.halos.get(image);
    if (!kept) this.halos.set(image, kept = new Map());
    let ring = kept.get(hex);
    if (!ring) kept.set(hex, ring = haloOf(image, hex));
    return ring;
  }

  /** 그림을 고쳐 만든 것을 한 번만 만들어 둔다. */
  private shade(image: HTMLCanvasElement, key: string, make: () => HTMLCanvasElement): HTMLCanvasElement {
    let kept = this.shades.get(image);
    if (!kept) this.shades.set(image, kept = new Map());
    let made = kept.get(key);
    if (!made) kept.set(key, made = make());
    return made;
  }

  /** 자리마다의 방귀 색. */
  private hues(match: CrazyMatch): number[] { return gasHues(match, this.people.map(({ hue }) => hue)); }
  /** 그 사람의 방귀가 튀는 조각의 색. 임자가 없으면 초록이다. */
  private bits(match: CrazyMatch, seat: number): readonly string[] { return gasColors(this.hues(match)[seat] ?? 0); }

  private balloonOf(match: CrazyMatch, seat: number): HTMLCanvasElement {
    const { spot } = match.players[seat], band = this.side(match, match.players[seat]);
    if (!band) return this.art[`balloon${spot as 0}`];
    let image = this.banded.get(`${spot}|${band}`);
    if (!image) this.banded.set(`${spot}|${band}`, image = sprite(crazyBalloon(CRAZY_SEAT_COLORS[spot], band)));
    return image;
  }

  /** 덤불에 숨어 이 화면에 안 보이는지. */
  private unseen(match: CrazyMatch, p: CrazyPlayer): boolean { return p.state === 'on' && !watching(match, this.mine, { x: p.x, z: p.z, seat: p.seat }); }

  /** 그 줄에 선 사람의 발. */
  private foot(z: number): number { return TOP + (z + 1) * this.layout.cellH - 4; }

  /** 입은 것이 쓰는 자리(render/wear/wearShow.ts). */
  private place(): WearPlace {
    const { cellH } = this.layout, last = this.size.h - 1;
    return { cellH, lift: LIFT, x: (x) => LEFT + x * CRAZY_CELL + 16, foot: (z) => this.foot(z), row: (y) => Math.min(last, Math.max(0, Math.round((y + 4 - TOP) / cellH) - 1)) };
  }

  /** 이름표와 말이 앉을 높이: 머리 위로 솟은 것을 입었으면 그만큼 더 위다. */
  private lift(p: CrazyPlayer): number { return tagLift(p) + (p.state === 'on' ? this.crown(p.seat) : 0); }
  /** 몸에 입은 것이 머리 위로 솟은 만큼(도트). */
  crown(seat: number): number { return this.wear.aura(seat)?.crown ?? 0; }
  /** 준비한 사람이 머리 위로 든 풍선의 아래 끝과 위 끝이 발에서 얼마나 위인지(도트). feet 는 뜬 만큼 올라간 발의 y 다. */
  raised(seat: number, feet: number): { low: number; high: number } {
    const set = this.wear.ball(seat), tall = set ? BALL_TALL[set] : PLAIN_TALL, low = raiseLift(feet, tall, this.crown(seat));
    return { low, high: low + tall };
  }

  /** 그 사람의 지금 그림 한 장. 탈것을 탔으면 둘을 합친 32×60 이다. */
  private whole(match: CrazyMatch, p: CrazyPlayer): HTMLCanvasElement {
    const image = this.frame(match, p);
    if (!p.ride) return image;
    return this.shade(image, `ride${p.ride}`, () => { const g = sheet(32, 60); g.drawImage(image, 0, 0, 32, 38, 0, 0, 32, 38); g.drawImage(p.ride === 2 ? this.art.pirate : this.art.mh, 0, 20); return g.canvas; });
  }

  /** 바닥에서 뿡 하고 튀는 조각. hue 가 null 이면 방귀가 아니라 발밑의 먼지다. */
  poof(tick: number, x: number, z: number, hue: number | null): void {
    const [cx, cy] = this.spot(x, z);
    if (hue === null) this.fx.burst(tick, cx, cy + 6, ['#ffffff', '#d9c2a5'], 6, 40, 0);
    else this.fx.burst(tick, cx, cy + 6, gasColors(hue), 9, 56, 0);
  }

  /** 방에서 색이나 소리를 골랐을 때: 그 사람이 시원하게 한 번 뀐다. */
  gush(tick: number, seat: number, x: number, z: number, face: CrazyDir): void { this.thrust.gush(seat, x, z, face, tick); }

  /** 방에서 나가는 사람: 뿡 하고 돌면서 날아간다. */
  eject(tick: number, art: OfficeArt, x: number, z: number, hue: number): void {
    const [cx, cy] = this.spot(x, z);
    this.fx.burst(tick, cx, cy - 14, gasColors(hue), 16, 90, 40);
    this.fx.fling(tick, framesOf(art).D0, cx, cy - 24, x < this.size.w / 2 ? -70 : 70, -230);
  }

  private react(match: CrazyMatch, e: CrazyEvent): void {
    const { fx, art } = this, { tick, players } = match;
    // 이름표 위와 몸 가운데.
    const at = (seat: number) => { const p = players[seat], [x, y] = this.spot(p.x, p.z); return { x, top: this.foot(p.z) - this.lift(p) - 13, mid: y - 14 }; };
    /** 머리 위의 말. 덤불에 숨어 이 화면에 안 보이는 사람의 말은 뜨지 않는다. */
    const say = (seat: number, text: string, color: string, icon?: CrazyArtKey) => { const { x, top } = at(seat); if (!this.unseen(match, players[seat])) fx.say(tick, seat, x, top, text, color, icon); };
    if (e.t === 'push') {
      const [sx, sz] = CRAZY_STEP[e.dir];
      this.slides.set(cellOf(e.x + sx, e.z + sz), { dir: e.dir, tick });
    } else if (e.t === 'boom') fx.shake(tick, Math.min(4, 1 + e.reach * 0.4));
    else if (e.t === 'break') {
      fx.burst(tick, ...this.spot(e.x, e.z), shardsOf(match.map, cellOf(e.x, e.z), e.block), e.block === BLOCK.poop ? 16 : 11);
      this.slides.delete(cellOf(e.x, e.z));
      if (e.item) this.hops.set(cellOf(e.x, e.z), tick);
    } else if (e.t === 'crack') fx.burst(tick, ...this.spot(e.x, e.z), POOP_SHARDS, 6, 50);
    else if (e.t === 'burn') fx.burst(tick, ...this.spot(e.x, e.z), ['#d9d9d9', '#a8a8a8', '#7d7d7d'], 5, 26, 0);
    else if (e.t === 'pick') {
      const p = at(e.seat), image = art[CRAZY_ITEMS.get(e.item)!.art], { art: icon, word } = pickNote(e.item, e.got, players[e.seat].kit);
      fx.burst(tick, p.x, p.mid, ['#fff6c9', '#ffe08a'], 5, 40, 0);
      if (!this.unseen(match, players[e.seat])) fx.gulp(tick, e.seat, image, LEFT + e.x * CRAZY_CELL + 16, this.shelf(e.z, e.item) - image.height / 2);
      if (this.mine.includes(e.seat) && e.item !== ITEM.egg) say(e.seat, word, e.got ? GOT : FAINT, icon); // 달걀은 걸린 골탕을 말한다
    } else if (e.t === 'curse') {
      const p = at(e.seat);
      fx.burst(tick, p.x, p.mid, ['#a9d35c', '#7fae3a', '#ead9b4'], 14, 70, 0);
      say(e.seat, CRAZY_CURSES[e.kind].word, '#d9f28a', e.by < 0 && this.mine.includes(e.seat) ? 'egg' : undefined);
      if (e.by >= 0) say(e.by, '휴, 넘겼다!', '#ffffff');
    } else if (e.t === 'kick') {
      fx.burst(tick, ...this.spot(e.x, e.z), ['#ffffff', '#ffe08a'], 8, 80, 0);
      say(e.seat, '뻥!', '#ffe79a');
    } else if (e.t === 'lob') say(e.seat, '읏차!', '#ffc4d2');
    else if (e.t === 'land') fx.burst(tick, ...this.spot(e.x, e.z), ['#ffffff', '#d9c2a5'], 7, 44, 0);
    else if (e.t === 'burp') {
      const p = at(e.seat);
      fx.burst(tick, p.x, p.mid - 6, ['#ffffff', '#cfe9f2', '#e8cfa8'], 14, 46, -60);
      say(e.seat, '꺼어억~', '#ffd9b0');
    } else if (e.t === 'slip') {
      fx.burst(tick, ...this.spot(e.x, e.z), ['#ffd93f', '#fff3b0', '#e0a92a'], 12, 80);
      say(e.seat, '미끄덩!', '#ffe79a');
    } else if (e.t === 'caught') {
      const p = at(e.seat);
      fx.burst(tick, p.x, p.mid, e.gas === GAS.poop ? POOP_BITS : this.bits(match, e.by), 10, 60, 0);
      say(e.seat, e.gas === GAS.poop ? '우웩!' : '켁!', '#dff29a');
    } else if (e.t === 'saved') {
      const p = at(e.seat);
      fx.burst(tick, p.x, p.mid, ['#d9fff0', '#8fe9c7', '#ffffff'], 14, 80, 0);
      say(e.seat, '살았다!', '#a6f3d6');
    } else if (e.t === 'popped') {
      const p = at(e.seat);
      fx.burst(tick, p.x, p.mid, this.bits(match, players[e.seat].caughtBy), 24, 110, 40);
      say(e.seat, '뿌웅!', '#ecf7ac');
      fx.shake(tick, 2);
      fx.fling(tick, this.people[e.seat].frames.D0, p.x, p.mid - 8, players[e.seat].x < match.w / 2 ? -46 : 46, -230);
    } else if (e.t === 'ride-off') {
      const p = at(e.seat);
      fx.fling(tick, e.ride === 2 ? art.pirate : art.mh, p.x, p.mid, players[e.seat].face === 4 ? -60 : 60, -170);
      say(e.seat, '대신 맞았다!', '#ffd1ff');
    } else if (e.t === 'mask') {
      const p = at(e.seat);
      fx.burst(tick, p.x, p.mid, ['#ffffff', '#cfe9f2'], 10, 60, 0);
      say(e.seat, '마스크!', '#e6f6ff');
    } else if (e.t === 'spray') {
      const p = at(e.seat);
      fx.burst(tick, p.x, p.mid, ['#dff3fb', '#9fd3e6', '#ffffff'], 18, 90, 0);
      say(e.seat, '칙—!', '#c9f1ff');
    } else if (e.t === 'sande') {
      const p = at(e.seat);
      fx.burst(tick, p.x, p.mid, SPLIT, 16, 130, 0);
      say(e.seat, '산데비스탄!', '#8ffaf2');
    } else if (e.t === 'back') {
      this.landed.set(e.seat, tick);
      fx.burst(tick, at(e.seat).x, this.foot(e.z), ['#ffffff', '#d9c2a5'], 10, 60, 0);
    } else if (e.t === 'score') say(e.seat, e.n > 0 ? '+1' : '−1', e.n > 0 ? '#ecf7ac' : '#ffb7a0');
    else if (e.t === 'gift') e.cells.forEach((cell, i) => {
      // 덤은 받을 사람의 색으로 튄다. 그 사람이 덤불에 숨어 이 화면에 안 보이면 자리가 드러나지 않게 여느 것과 같다.
      const from = tick + i * PATTER, more = i >= e.cells.length - e.more && !this.unseen(match, players[e.to]);
      this.gifts.set(cell, from);
      fx.burst(from + FALL, ...this.spot(cell % CRAZY_W, Math.floor(cell / CRAZY_W)), ['#ffffff', more ? crazyColor(match, players[e.to]) : '#ffe08a'], more ? 12 : 6, more ? 60 : 44, 0);
    });
    else if (e.t === 'scatter') for (const cell of e.cells) this.hops.set(cell, tick);
    else if (e.t === 'splat') { fx.burst(tick, ...this.spot(e.x, e.z), POOP_SHARDS, 18, 100); fx.shake(tick, 2); }
    else if (e.t === 'stink') fx.burst(tick, ...this.spot(e.x, e.z), POOP_BITS, 16, 70, 0);
    else if (e.t === 'harden') fx.burst(tick, ...this.spot(e.x, e.z), ['#ffffff', '#d9c2a5'], 6, 36, 0);
    else if (e.t === 'puff') fx.shake(tick, 2);
    else if (e.t === 'flush' || e.t === 'gulp') {
      for (const [x, z] of [[e.x, e.z], [e.toX, e.toZ]]) fx.burst(tick, ...this.spot(x, z), WATER, 12, 70, 200);
      if (e.t === 'flush') { this.risen.set(e.seat, tick); if (this.mine.includes(e.seat)) say(e.seat, '쏴아—', '#c9efff'); }
    } else if (e.t === 'treasure') { this.hops.set(cellOf(e.x, e.z), tick); fx.burst(tick, ...this.spot(e.x, e.z), ['#fff6c9', '#ffd76a', '#ffffff'], 18, 80, 0); }
    else if (match.boss) this.reactBoss(match, match.boss, e);
  }

  private reactBoss(match: CrazyMatch, boss: CrazyBoss, e: CrazyEvent): void {
    const { fx } = this, { tick, players } = match, [cx, cy] = this.spot(boss.x, boss.z), foot = TOP + (boss.z + 2) * this.layout.cellH;
    const say = (text: string, color: string) => fx.say(tick, -1, cx, foot - BOSS_H - 6, text, color);
    if (e.t === 'lull') {
      this.show().flinch(tick);
      fx.burst(tick, cx, cy, this.bits(match, e.seat), 8, 90, 40);
      say(`+${e.n}`, crazyColor(match, players[e.seat]));
    } else if (e.t === 'leap') fx.burst(tick, ...this.spot(boss.fromX, boss.fromZ + 1), ['#ffffff', '#d9c2a5'], 14, 90, 0);
    else if (e.t === 'slam') {
      for (const dx of [-1.4, 0, 1.4]) for (const dz of [-1, 1.3]) fx.burst(tick, ...this.spot(boss.x + dx, boss.z + dz), ['#ffffff', '#d9c2a5', '#c5e26e'], 7, 110, 0);
      fx.shake(tick, 6);
      say('쿵!!', '#ffffff');
    } else if (e.t === 'flop') { fx.burst(tick, cx, foot - 8, ['#ffd93f', '#fff3b0', '#e0a92a'], 22, 120); say('미끄덩!', '#ffe79a'); }
    else if (e.t === 'strain') say('끄으응…', '#ffd9b0');
    else if (e.t === 'grumpy') { fx.shake(tick, 3); say('안 졸려!!!', '#ff9aa6'); }
    else if (e.t === 'sleep') for (const { seat, state, x, z } of players) if (state === 'on') fx.say(tick, seat, this.spot(x, z)[0], this.foot(z) - this.lift(players[seat]) - 13, '쉿…', '#c9efff');
  }

  private show(): BossShow { return (this.giant ??= new BossShow(sprite)); }

  /** 방의 무대에서 거대 명훈카와를 콕 눌렀다. */
  tickle({ boss, tick }: CrazyMatch): void {
    if (!boss) return;
    this.show().flinch(tick);
    this.fx.say(tick, -1, this.spot(boss.x, 0)[0], TOP + (boss.z + 2) * this.layout.cellH - BOSS_H - 6, '간지러워!', '#ffd1ff');
  }

  // ── 그리기 ──────────────────────────────────────────────────────────────────

  /** 지금의 판을 그린다. alpha 는 앞 틱과 이번 틱 사이의 어디쯤인지(0~1), reduce 면 흔들림과 깜빡임을 뺀다. */
  paint(match: CrazyMatch, alpha: number, reduce: boolean): void {
    if (this.map !== match.map) this.build(match.map);
    const { low: g, fog, layout: { cellH } } = this, now = Math.max(0, match.tick - 1 + alpha), wide = match.w * CRAZY_CELL, tall = match.h * cellH, hues = this.hues(match);
    // 산데비스탄이 켜져 있으면 거대 명훈카와의 때는 한 틱에 조금씩만 간다(rules/boss.ts). 틱 사이도 그만큼만 잇는다.
    const heavy = quickened(match) ? match.tick - CRAZY_FIXED.sandeSlow * (1 - alpha) : now, dusk = sandeGlow(match, now);
    // 유체는 한 번에 1/30초까지만, 한 장에 0.1초까지만 흘린다. 빨리 감거나 화면이 밀려도 흐트러지지 않는다.
    for (let left = Math.min(this.owed, 0.1); left > 1e-6; left -= 1 / 30) this.gas.step(Math.min(left, 1 / 30), match, hues);
    this.owed = 0;
    fog.clearRect(0, 0, wide, tall);
    this.gas.draw(fog, 0, 0, cellH);
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    if (this.room) g.drawImage(this.room, 0, 0);
    this.paintWindows(match, now, reduce);
    this.paintFloor(now, reduce);
    const marks = floorMarks(match), glow = reduce ? 0.32 : 0.26 + 0.14 * Math.sin(now * 0.37), at = this.place();
    this.wear.floor(g, now);
    this.paintMarks(match, marks, glow, now, reduce);
    const people = match.players.map((p): Shown => {
      const from = this.before[p.seat] ?? p, k = Math.abs(p.x - from.x) + Math.abs(p.z - from.z) > 1.5 ? 1 : alpha; // 변기로 건너뛴 사이는 잇지 않는다
      return { p, x: from.x + (p.x - from.x) * k, z: from.z + (p.z - from.z) * k, unseen: this.poses[p.seat]?.alpha === 0 || this.unseen(match, p) };
    });
    const ground = groundOf(match), balls = match.balloons.flatMap((b): Ball[] => { const spot = this.path.at(ground, b, now); return watching(match, this.mine, { x: b.x, z: b.z, seat: b.owner, hush: b.hush }) ? [{ b, spot }] : []; });
    this.path.sweep(match.balloons);
    const peels = match.peels.filter(({ x, z, owner }) => watching(match, this.mine, { x, z, seat: owner })), seen = ({ x, z, pose }: CrazyGhost) => watching(match, this.mine, { x, z, seat: pose.seat });
    // 산데비스탄의 갈라진 모습은 색이 가라앉은 뒤에 그린다. 앞 블록에 가려진 것만 제 줄에서 그린다.
    const ghosts = this.trail.ghosts(now).filter(seen), split = reduce ? [] : this.split.ghosts(now).filter(seen), veiledSplit = split.filter(({ x, z }) => hiddenBehind(match, x, z));
    const wisps = reduce ? [] : this.thrust.wisps(now).filter(({ x, z, seat }) => people[seat] && !people[seat].unseen && watching(match, this.mine, { x, z, seat })), puff = (z: number, front: boolean) => { for (const wisp of wisps) if (wisp.front === front && Math.round(wisp.z) === z) this.paintWisp(wisp, hues); };
    // 안에 든 것이 보이는 덤불은 비쳐 보이게 그린다.
    const { floor } = CRAZY_MAPS[match.map], bushy = this.floors.bushes.length > 0 && floor.includes(FLOOR.bush), shake = bushy ? rustling(match) : null, thin = new Set<number>();
    if (bushy) {
      for (const { p, x, z, unseen } of people) if (p.state === 'on' && !unseen) for (const a of [-0.35, 0.35]) for (const b of [-0.35, 0.35]) thin.add(cellOf(Math.round(x + a), Math.round(z + b)));
      for (const { spot } of balls) thin.add(cellOf(Math.round(spot.x), Math.round(spot.z)));
      for (const { x, z } of peels) thin.add(cellOf(x, z));
    }
    /** 그 줄에 남은 그 사람의 자국 가운데 이 화면에 보이는 것. 덤불 속의 것은 안 보인다. 방에서는 사람이 블록 위를 날아 넘으므로 어디에나 남는다. */
    const lounging = this.poses.length > 0, left = (z: number) => (seat: number) => (px: number, py: number) => { const x = Math.round((px - LEFT - 16) / CRAZY_CELL); return at.row(py) === z && (lounging || (inCrazy(x, z) && airy(match.blocks[cellOf(x, z)]) && watching(match, this.mine, { x, z, seat }))); };
    /** 사람 하나와, 그 몸에 붙어 다니는 것. */
    const stand = (who: Shown) => { this.paintPerson(match, who, now, reduce); this.wear.follow(g, who.p.seat, LEFT + who.x * CRAZY_CELL + 16, this.foot(who.z) - (this.poses[who.p.seat]?.lift ?? 0)); };
    // 온전한 가게는 맨 앞줄에서 한 채로 그리고, 한 칸이라도 부서졌으면 남은 칸마다 무너진 벽으로 그린다.
    const shops = CRAZY_MAPS[match.map].shops.filter((shop) => shopCells(shop).every((cell) => match.blocks[cell] === BLOCK.wall)), whole = new Set(shops.flatMap(shopCells));
    for (let z = 0; z < match.h; z++) {
      for (const shop of shops) if (shop.z + shop.h - 1 === z) this.paintShop(match, shop);
      for (let x = 0; x < match.w; x++) { if (!whole.has(cellOf(x, z))) this.paintBlock(match, x, z, now); this.paintItem(match, x, z, now); }
      if (match.boss && match.boss.act !== 'leap' && match.boss.z + 1 === z) this.paintBoss(match.boss, heavy, reduce);
      for (const peel of peels) if (peel.z === z) this.paintPeel(peel.x, z);
      for (const ghost of ghosts) if (Math.round(ghost.z) === z) this.paintGhost(match, ghost);
      for (const ghost of veiledSplit) if (Math.round(ghost.z) === z) this.paintSplit(match, ghost);
      this.wear.trails(g, left(z));
      puff(z, false);
      for (const ball of balls) if (Math.round(ball.spot.z) === z) this.paintBalloon(match, ball, now, reduce);
      for (const who of people) if (who.p.state === 'on' && !who.unseen && !this.poses[who.p.seat]?.held && Math.round(who.z) === z) stand(who);
      puff(z, true);
      if (shake) for (let x = 0; x < match.w; x++) {
        const cell = cellOf(x, z), mark = marks.get(cell);
        if (floor[cell] !== FLOOR.bush || match.blocks[cell] !== BLOCK.none) continue;
        this.paintBush(cell, now, shake.get(cell) ?? 0, thin.has(cell), reduce);
        if (mark) { g.fillStyle = `rgba(${MARK_COLOR[mark]},${glow * 1.5})`; g.fillRect(LEFT + x * CRAZY_CELL, TOP + z * cellH - 5, CRAZY_CELL, cellH); }
      }
      g.drawImage(fog.canvas, 0, z * cellH, wide, cellH, LEFT, TOP + z * cellH - LIFT, wide, cellH);
      this.wear.bits(g, (_, py) => at.row(py) === z);
    }
    // 방귀를 조금 띄워 그린 만큼 맨 아래가 비므로 한 번 더 댄다.
    g.drawImage(fog.canvas, 0, tall - LIFT, wide, LIFT, LEFT, TOP + tall - LIFT, wide, LIFT);
    this.wear.top(g, now, reduce);
    this.paintVeiled(match, people, balls, now, reduce);
    for (const who of people) if (who.p.state === 'caught') this.paintBubble(match, who, now, reduce);
    for (const who of people) if (this.poses[who.p.seat]?.held && !who.unseen) stand(who);
    this.paintTosses(match, now, reduce);
    if (match.boss) this.paintAloft(match.boss, heavy, reduce);
    if (dusk > 0 && !match.over) this.paintDusk(match, people, split.filter((ghost) => !veiledSplit.includes(ghost)), dusk, now, reduce);
    // 머리 위의 말이 따라간다. 덤불에 숨은 사람의 것은 마지막으로 보인 자리에 남는다 — 따라가면 숨은 데가 드러난다.
    for (const { p, x, z, unseen } of people) if (onBoard(p) && !unseen) this.fx.follow(p.seat, LEFT + x * CRAZY_CELL + 16, this.foot(z) - this.lift(p) - 13, this.spot(x, z)[1] - 14);
    this.fx.draw(g, now);
    this.present(match, people, now, reduce);
  }

  /** 바뀌지 않는 것(벽 · 바닥)을 한 장에 그려 둔다. */
  private build(map: CrazyMapId): void {
    const { w, h, cellH } = this.layout, { size } = this, g = sheet(w, h), art = crazyRoomArt(map), wall = sprite(art.wall);
    const wide = size.w * CRAZY_CELL, tall = size.h * cellH, right = LEFT + wide, bottom = TOP + tall, { floor, treasure } = CRAZY_MAPS[map], blocks = crazyBlocks(map, this.angle), floors = crazyFloor(this.angle);
    for (const key of Object.keys(blocks) as CrazyPiece[]) this.blocks[key] = sprite(blocks[key]);
    this.shops = crazyShops(map, this.angle).map(sprite);
    this.floors = { belts: floors.belts.map((frames) => frames.map(sprite)), bushes: floors.bushes.map(sprite), toilets: floors.toilets.map(sprite) };
    this.moving = floor.flatMap((kind, cell) => (beltOf(kind) || kind === FLOOR.toilet ? [{ cell, dir: beltOf(kind), sides: beltOf(kind) ? beltSides(map, cell) : 0 }] : []));
    for (let x = LEFT - 8; x < right + 8; x += 2) g.drawImage(wall, 0, 38, 2, 58, x, 4, 2, TOP - 4);
    g.fillStyle = art.trim; g.fillRect(LEFT - 8, 0, wide + 16, 4);
    g.drawImage(sprite(art.floor), 0, 0, wide, size.h * CRAZY_CELL, LEFT, TOP, wide, tall);
    for (let z = 0; z < size.h; z++) for (let x = 0; x < size.w; x++) {
      g.fillStyle = (x + z) % 2 ? 'rgba(255,244,220,.10)' : 'rgba(70,40,20,.07)';
      g.fillRect(LEFT + x * CRAZY_CELL, TOP + z * cellH, CRAZY_CELL, cellH);
    }
    if (treasure >= 0) g.drawImage(sprite(floors.treasure), LEFT + (treasure % CRAZY_W) * CRAZY_CELL, TOP + Math.floor(treasure / CRAZY_W) * cellH);
    g.fillStyle = 'rgba(30,20,30,.28)'; g.fillRect(LEFT, TOP, wide, 3);
    g.fillStyle = art.side; g.fillRect(LEFT - 8, TOP, 8, tall + 6); g.fillRect(right, TOP, 8, tall + 6);
    g.fillStyle = art.trim; g.fillRect(LEFT - 8, bottom, wide + 16, 8);
    g.fillStyle = 'rgba(60,40,40,.35)'; g.fillRect(LEFT - 1, TOP, 1, tall); g.fillRect(right, TOP, 1, tall); g.fillRect(LEFT - 8, bottom + 7, wide + 16, 1);
    this.room = g.canvas; this.windows = [sprite(art.window), sprite(art.windowOpen)]; this.map = map;
  }

  /** 창문 다섯. 터진 사람이 서 있는 창은 열려 있고, 뀌기 직전부터는 돌아서 엉덩이를 내민다. 아래의 줄은 다음에 뀔 수 있을 때까지(다시 나올 사람은 나올 때까지)다. */
  private paintWindows(match: CrazyMatch, now: number, reduce: boolean): void {
    const g = this.low, seats = windowSeats(match), [shut, open] = this.windows;
    CRAZY_MAPS[match.map].windows.forEach((column, i) => {
      const cx = LEFT + column * CRAZY_CELL + 16, x = cx - (shut.width >> 1), here = seats[i];
      g.drawImage(here.length > 0 ? open : shut, x, WINDOW_Y);
      if (here.length === 0) return;
      g.save();
      g.beginPath(); g.rect(x + 2, WINDOW_Y + 2, shut.width - 4, shut.height - 8); g.clip();
      here.forEach((seat, n) => {
        const blowing = match.puffs.some((puff) => puff.owner === seat && puff.x === column && now < puff.until);
        const wiggle = blowing && !reduce ? Math.round(Math.sin(now * 0.9)) : 0, spread = (n - (here.length - 1) / 2) * 12;
        const image = this.people[seat].frames[blowing ? 'U0' : 'D0'], side = this.side(match, match.players[seat]), left = Math.round(cx - 16 + spread + wiggle), top = WINDOW_Y + (blowing ? -16 : 0);
        if (side) g.drawImage(this.halo(image, side), left - 2, top - 2);
        g.drawImage(image, left, top);
      });
      g.restore();
      here.forEach((seat, n) => {
        const p = match.players[seat], back = p.state === 'away';
        if (!back && !match.tune.puffs) return;
        const left = back ? (p.backAt - now) / CRAZY_FIXED.back : (p.puffAt - now) / (match.tune.puffGap * CRAZY_TPS), y = WINDOW_Y + shut.height - 4 + n * 3;
        g.fillStyle = 'rgba(20,16,30,.55)'; g.fillRect(cx - 12, y, 24, 2);
        g.fillStyle = left <= 0 && !back ? '#d6ec84' : crazyColor(match, p); g.fillRect(cx - 12, y, Math.round(24 * (1 - Math.min(1, Math.max(0, left)))), 2);
      });
    });
  }

  /** 움직이는 바닥: 흐르는 벨트와 물이 도는 변기. */
  private paintFloor(now: number, reduce: boolean): void {
    const g = this.low, { cellH } = this.layout, { belts, toilets } = this.floors, run = reduce ? 0 : Math.floor((now * CRAZY_CELL) / CRAZY_FIXED.belt / (16 / BELT_FRAMES)) % BELT_FRAMES;
    for (const { cell, dir, sides } of this.moving) {
      const x = LEFT + (cell % CRAZY_W) * CRAZY_CELL, y = TOP + Math.floor(cell / CRAZY_W) * cellH;
      g.drawImage(dir ? belts[dir][run] : toilets[reduce ? 0 : Math.floor(now / 5) % toilets.length], x, y);
      eachBeltEdge(sides, cellH, (hex, dx, dy, w, h) => { g.fillStyle = hex; g.fillRect(x + dx, y + dy, w, h); });
    }
  }

  /** 덤불 한 칸. shake 만큼 잎이 흔들리고(움직임을 줄였으면 한쪽으로 누워 있다), thin 이면 안이 비쳐 보인다. */
  private paintBush(cell: number, now: number, shake: number, thin: boolean, reduce: boolean): void {
    const g = this.low, { cellH } = this.layout, image = this.floors.bushes[bushKind(cell)], left = LEFT + (cell % CRAZY_W) * CRAZY_CELL, top = TOP + (Math.floor(cell / CRAZY_W) + 1) * cellH - image.height;
    if (thin) g.globalAlpha = 0.5;
    if (shake === 0) g.drawImage(image, left, top);
    else for (let y = 0; y < image.height; y += 4) {
      const lean = Math.round((reduce ? 1 : Math.sin(now * 0.42 + cell)) * 3 * shake * (1 - y / image.height)), h = Math.min(4, image.height - y);
      g.drawImage(image, 0, y, CRAZY_CELL, h, left + lean, top + y, CRAZY_CELL, h);
    }
    g.globalAlpha = 1;
  }

  /** 곧 위험해질 칸과, 내가 응가를 겨눈 자리. */
  private paintMarks(match: CrazyMatch, marks: ReadonlyMap<number, CrazyMark>, pulse: number, now: number, reduce: boolean): void {
    const g = this.low, { cellH } = this.layout;
    for (const [cell, kind] of marks) {
      const cx = cell % CRAZY_W, cz = Math.floor(cell / CRAZY_W), x = LEFT + cx * CRAZY_CELL, y = TOP + cz * cellH, color = MARK_COLOR[kind];
      const edge = (dx: number, dz: number) => !inCrazy(cx + dx, cz + dz) || marks.get(cellOf(cx + dx, cz + dz)) !== kind;
      g.fillStyle = `rgba(${color},${pulse})`; g.fillRect(x, y, CRAZY_CELL, cellH);
      g.fillStyle = `rgba(${color},${Math.min(1, pulse * 2.4)})`;
      if (edge(0, -1)) g.fillRect(x, y, CRAZY_CELL, 1);
      if (edge(0, 1)) g.fillRect(x, y + cellH - 1, CRAZY_CELL, 1);
      if (edge(-1, 0)) g.fillRect(x, y, 1, cellH);
      if (edge(1, 0)) g.fillRect(x + CRAZY_CELL - 1, y, 1, cellH);
    }
    for (const seat of this.mine) {
      const spot = poopAim(match, seat);
      if (!spot) continue;
      const x = LEFT + (spot.x - 2) * CRAZY_CELL, y = TOP + (spot.z - 2) * cellH, w = 5 * CRAZY_CELL, h = 5 * cellH, crawl = reduce ? 0 : Math.floor(now / 3) % 8;
      g.save();
      g.beginPath(); g.rect(LEFT, TOP, match.w * CRAZY_CELL, match.h * cellH); g.clip();
      g.fillStyle = 'rgba(255,224,138,.16)'; g.fillRect(x, y, w, h);
      g.fillStyle = '#ffe08a';
      for (let i = -crawl; i < w; i += 8) { g.fillRect(x + i, y, 4, 1); g.fillRect(x + w - i - 4, y + h - 1, 4, 1); }
      for (let i = -crawl; i < h; i += 8) { g.fillRect(x + w - 1, y + i, 1, 4); g.fillRect(x, y + h - i - 4, 1, 4); }
      const [cx, cy] = this.spot(spot.x, spot.z);
      g.fillRect(cx - 8, cy, 5, 1); g.fillRect(cx + 4, cy, 5, 1); g.fillRect(cx, cy - 7, 1, 4); g.fillRect(cx, cy + 4, 1, 4);
      g.restore();
    }
  }

  private shadow(cx: number, cy: number, rx: number, ry: number): void {
    const g = this.low;
    g.fillStyle = 'rgba(20,16,30,.24)';
    for (let y = -ry; y <= ry; y++) {
      const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry + 0.01))));
      g.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2, 1);
    }
  }

  /** 발밑에 깔린 색: 누구 편인지. */
  private pad(match: CrazyMatch, p: CrazyPlayer, cx: number, foot: number): void {
    const g = this.low, oval = (hex: string, rx: number, ry: number) => {
      g.fillStyle = hex;
      for (let y = -ry; y <= ry; y++) { const half = Math.round(rx * Math.sqrt(1 - (y * y) / ((ry + 0.5) * (ry + 0.5)))); g.fillRect(cx - half, foot - 1 + y, half * 2, 1); }
    };
    oval('rgba(29,27,38,.5)', 15, 6); oval(crazyColor(match, p), 14, 5);
  }

  private paintBlock(match: CrazyMatch, x: number, z: number, now: number): void {
    const cell = cellOf(x, z), kind = match.blocks[cell];
    if (kind === BLOCK.none || kind === BLOCK.boss) return;
    const { low: g, art } = this, { cellH } = this.layout, slide = this.slides.get(cell), high = this.fall?.(x, z) ?? 0;
    if (high >= 1) return;
    let px = LEFT + x * CRAZY_CELL, py = TOP + (z + 1) * cellH - Math.round(high * high * 26);
    if (slide) {
      const left = 1 - (now - slide.tick) / 7, [sx, sz] = CRAZY_STEP[slide.dir];
      if (left <= 0) this.slides.delete(cell);
      else { px -= Math.round(sx * CRAZY_CELL * Math.min(1, left)); py -= Math.round(sz * cellH * Math.min(1, left)); }
    }
    if (kind === BLOCK.poop) {
      const poop = match.poops.find((one) => one.x === x && one.z === z);
      this.shadow(px + 16, py - 4, 13, 3);
      if (poop && now < poop.stink) this.paintStew(poop, px + 16, py - 1, now);
      else g.drawImage(art.poop, px, py - art.poop.height - 1);
      if (poop?.cracked && match.tick < poop.until) {
        g.fillStyle = '#2c1a0d';
        for (const [dx, dy] of CRACKS) g.fillRect(px + dx, py - dy, 2, 2);
      }
      return;
    }
    const key = crazyBlockKey(match.map, cell, kind), image = this.blocks[key === 'box' && twinAt(cell) ? 'twin' : key];
    g.globalAlpha = Math.min(1, (1 - high) * 2);
    if (kind !== BLOCK.fence) { g.fillStyle = 'rgba(20,14,26,.24)'; g.fillRect(px + 2, py, 30, 3); }
    g.drawImage(image, px, py - image.height);
    g.globalAlpha = 1;
  }

  /** 여러 칸짜리 가게 한 채. 맵이 바뀔 때는 블록들처럼 위에서 내려앉는다. */
  private paintShop(match: CrazyMatch, shop: CrazyShop): void {
    const { low: g } = this, image = this.shops[CRAZY_MAPS[match.map].shops.indexOf(shop)], high = this.fall?.(shop.x + (shop.w >> 1), shop.z + shop.h - 1) ?? 0;
    if (high >= 1 || !image) return;
    const x = LEFT + shop.x * CRAZY_CELL, y = TOP + (shop.z + shop.h) * this.layout.cellH - Math.round(high * high * 40);
    g.globalAlpha = Math.min(1, (1 - high) * 2);
    g.fillStyle = 'rgba(20,14,26,.24)'; g.fillRect(x + 2, y, image.width - 2, 4);
    g.drawImage(image, x, y - image.height);
    g.globalAlpha = 1;
  }

  /** 거대 명훈카와의 몸. 맵이 바뀔 때는 블록들처럼 위에서 내려앉는다. */
  private paintBoss(boss: CrazyBoss, now: number, reduce: boolean): void {
    const { low: g } = this, { cellH } = this.layout, giant = this.show(), pose = giant.pose(boss, now, reduce), high = this.fall?.(boss.x, boss.z) ?? 0;
    if (high >= 1) return;
    const cx = Math.round(LEFT + pose.x * CRAZY_CELL + 16), ground = Math.round(TOP + (pose.z + 2) * cellH), foot = ground - Math.round(pose.lift + high * high * 60);
    g.globalAlpha = Math.min(1, (1 - high) * 2);
    if (pose.lift === 0) { g.fillStyle = 'rgba(20,14,26,.24)'; g.fillRect(cx - 44, ground, 88, 3); }
    giant.body(g, boss, pose, cx, foot, now, reduce);
    g.globalAlpha = 1;
  }

  /** 떠 있는 거대 명훈카와와 떨어질 자리: 그림자가 짙어지고 네 모서리가 조여든다. 앉아 있으면 머리 위의 것만 그린다. */
  private paintAloft(boss: CrazyBoss, now: number, reduce: boolean): void {
    const { low: g } = this, { cellH } = this.layout, giant = this.show(), pose = giant.pose(boss, now, reduce);
    if (boss.act === 'leap') {
      const near = Math.min(1, Math.max(0, (now - boss.from) / (boss.until - boss.from))), out = reduce ? 0 : Math.round((1 - near) * 14), left = LEFT + (boss.x - 1) * CRAZY_CELL - out, top = TOP + (boss.z - 1) * cellH - out, w = 3 * CRAZY_CELL + out * 2, h = 3 * cellH + out * 2;
      this.shadow(Math.round(LEFT + pose.x * CRAZY_CELL + 16), Math.round(TOP + (pose.z + 0.5) * cellH), 26 + 20 * near, Math.round((26 + 18 * near) * cellH / CRAZY_CELL * 0.9));
      for (const [hex, fat] of [['rgba(29,27,38,.75)', 1], ['#ff5c80', 0]] as const) {
        g.fillStyle = hex;
        for (const sx of [0, 1]) for (const sz of [0, 1]) {
          g.fillRect(left + sx * (w - 18) - fat, top + sz * (h - 3) - fat, 18 + fat * 2, 3 + fat * 2);
          g.fillRect(left + sx * (w - 3) - fat, top + sz * (h - 18) - fat, 3 + fat * 2, 18 + fat * 2);
        }
      }
      this.paintBoss(boss, now, reduce);
    }
    if (this.fall?.(boss.x, boss.z)) return;
    giant.mood(g, boss, pose, Math.round(LEFT + pose.x * CRAZY_CELL + 16), Math.round(TOP + (pose.z + 2) * cellH - pose.lift), now, reduce);
  }

  /** 냄새가 나기 전의 응가: 부글부글 끓듯 들썩이고, 위로 거품이 떠오른다. */
  private paintStew(poop: CrazyPoop, cx: number, foot: number, now: number): void {
    const { low: g, art: { poop: image } } = this, { breath, rush } = breathe(poop.from, poop.stink, now), sway = breath * (0.05 + 0.06 * rush);
    const w = Math.round(image.width * (1 + sway)), h = Math.round(image.height * (1 - sway));
    g.drawImage(image, cx - (w >> 1), foot - h, w, h);
    for (let i = 0; i < 4; i++) {
      const age = (now - poop.from) / 34 + i / 4, up = age % 1, bx = cx + Math.round(Math.sin((Math.floor(age) * 4 + i) * 2.4) * 11), by = Math.round(foot - h * 0.5 - up * 26);
      if (age < i / 4 + 0.1) continue;
      if (up > 0.82) { // 터진 거품
        g.fillStyle = '#eedea0';
        for (const [dx, dy] of [[-4, 0], [4, 0], [0, -4], [0, 4]]) g.fillRect(bx + dx, by + dy, 2, 2);
        continue;
      }
      g.fillStyle = '#8f7a34'; g.fillRect(bx - 2, by - 3, 5, 7); g.fillRect(bx - 3, by - 2, 7, 5);
      g.fillStyle = '#d0ba62'; g.fillRect(bx - 2, by - 2, 5, 5);
      g.fillStyle = '#f6eab8'; g.fillRect(bx - 1, by - 2, 2, 2);
    }
  }

  /** 그 줄에 놓인 아이템의 아래 끝. 바닥에서 조금 떠 있고, 큰 탈것은 덜 뜬다. */
  private shelf(z: number, item: number): number { return TOP + (z + 1) * this.layout.cellH - (item === ITEM.mh || item === ITEM.pirate ? 7 : 13); }

  private paintItem(match: CrazyMatch, x: number, z: number, now: number): void {
    const cell = cellOf(x, z), item = match.items[cell], fell = now - (this.gifts.get(cell) ?? -99);
    if (item === ITEM.none || match.blocks[cell] !== BLOCK.none || fell < 0) return;
    const image = this.art[CRAZY_ITEMS.get(item)!.art], cx = LEFT + x * CRAZY_CELL + 16, since = now - (this.hops.get(cell) ?? -99);
    const hop = since < 18 ? Math.sin((since / 18) * Math.PI) * 16 : falling(fell), bob = Math.round(Math.sin(now * 0.05 + x) * 1.4);
    this.shadow(cx, TOP + (z + 1) * this.layout.cellH - 5, 9, 2);
    this.low.drawImage(image, cx - (image.width >> 1), Math.round(this.shelf(z, item) - image.height + bob - hop));
  }

  /** 바닥에 납작하게 놓인 껍질. 떠 있는 아이템과 헷갈리지 않게 흔들리지 않는다. */
  private paintPeel(x: number, z: number): void {
    const { banana: image } = this.art, foot = TOP + (z + 1) * this.layout.cellH, w = 26, h = 17;
    this.low.drawImage(image, LEFT + x * CRAZY_CELL + 16 - (w >> 1), foot - 5 - h, w, h);
  }

  /** 지나온 자리에 선 그 사람의 그림 한 장(탈것을 탔으면 탈것까지). change 로 그림을 고쳐 그린다. */
  private echo(match: CrazyMatch, { x, z, pose }: CrazyGhost, dx: number, change: (image: HTMLCanvasElement) => HTMLCanvasElement): void {
    const g = this.low, image = change(this.frame(match, pose)), cx = Math.round(LEFT + x * CRAZY_CELL + 16) + dx, foot = Math.round(TOP + (z + 1) * this.layout.cellH - 4);
    if (pose.ride) {
      g.drawImage(image, 0, 0, 32, 38, cx - 16, foot - 60, 32, 38);
      g.drawImage(change(pose.ride === 2 ? this.art.pirate : this.art.mh), cx - 16, foot - 40);
    } else g.drawImage(image, cx - 16, foot - 46);
  }

  /** 샤샤샥: 그 사람의 색을 입은 모습이 도트가 성겨지며 사라진다. */
  private paintGhost(match: CrazyMatch, ghost: CrazyGhost): void {
    const color = crazyColor(match, match.players[ghost.pose.seat]), step = ghostStep(ghost.fade);
    this.echo(match, ghost, 0, (image) => this.shade(image, `${color}${step}`, () => thinned(image, color, step)));
  }

  /** 산데비스탄을 켠 사람이 지나온 자리: 제 모습에서 두 색이 양옆으로 갈라져 나간다. */
  private paintSplit(match: CrazyMatch, ghost: CrazyGhost): void {
    const g = this.low, { fade } = ghost, apart = 2 + Math.round((1 - fade) * 5);
    g.globalAlpha = 0.62 * fade;
    SPLIT.forEach((hex, i) => this.echo(match, ghost, i === 0 ? -apart : apart, (image) => this.shade(image, hex, () => dyed(image, hex))));
    g.globalAlpha = 0.7 * fade;
    this.echo(match, ghost, 0, (image) => image);
    g.globalAlpha = 1;
  }

  /** 산데비스탄이 켜진 동안: 판의 색이 가라앉고, 켠 사람과 그가 지나온 모습만 제 색으로 또렷하다. */
  private paintDusk(match: CrazyMatch, people: readonly Shown[], split: readonly CrazyGhost[], dusk: number, now: number, reduce: boolean): void {
    const g = this.low, { width, height } = g.canvas;
    g.fillStyle = DUSK;
    g.globalCompositeOperation = 'color'; g.globalAlpha = 0.4 * dusk; g.fillRect(0, 0, width, height);
    g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.3 * dusk; g.fillRect(0, 0, width, height);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    for (const ghost of split) this.paintSplit(match, ghost);
    for (const who of people) if (who.p.state === 'on' && who.p.sandeUntil > now && !who.unseen && !hiddenBehind(match, who.x, who.z)) this.paintPerson(match, who, now, reduce, false);
  }

  /** 엉덩이에서 나온 작은 연기 한 덩이. 왼쪽 위가 밝고, 사라질 때는 도트가 성겨진다. */
  private paintWisp({ seat, x, z, up, size, fade, at }: CrazyWisp, hues: readonly number[]): void {
    const g = this.low, tones = TONES[gasTable(hues[seat], at)], cx = Math.round(LEFT + x * CRAZY_CELL + 16), cy = Math.round(TOP + (z + 1) * this.layout.cellH - 4 - up), step = ghostStep(Math.min(1, fade * 1.5)), r = Math.ceil(size);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > size * size || !(step === 0 || ghostKeeps(step, cx + dx, cy + dy))) continue;
      const shade = (dx + dy) / size;
      g.fillStyle = tones[shade < -0.65 ? 0 : shade < 0.85 ? 1 : 2]; g.fillRect(cx + dx, cy + dy, 1, 1);
    }
  }

  /** 바닥에 깔리는 자리 색. 입은 풍선은 누구 것이든 겉모습이 같으므로 이것으로 임자를 알린다. */
  private dais(match: CrazyMatch, seat: number, cx: number, foot: number): void {
    const g = this.low;
    for (const [hex, rx, ry] of [['rgba(29,27,38,.45)', 13, 4], [crazyColor(match, match.players[seat]), 12, 3]] as const) {
      g.fillStyle = hex;
      for (let y = -ry; y <= ry; y++) { const half = Math.round(rx * Math.sqrt(1 - (y * y) / ((ry + 0.5) * (ry + 0.5)))); g.fillRect(cx - half, foot - 5 + y, half * 2, 1); }
    }
  }

  /** 입은 풍선. 숨 · 흐린 정도 · 물에 잠기는 것은 여느 풍선과 같다. toss 는 던져져 떠 있는 높이. */
  private paintWorn(match: CrazyMatch, { b, spot }: Ball, now: number, reduce: boolean, toss = 0): boolean {
    const set = this.wear.ball(b.owner);
    if (!set) return false;
    const g = this.low, kept = g.globalAlpha, shape = balloonShape(b, now), cx = Math.round(LEFT + spot.x * CRAZY_CELL + 16), foot = Math.round(TOP + (spot.z + 1) * this.layout.cellH);
    const down = Math.round(spot.sink * (32 * shape.h - 6)), high = spot.sink > 0 ? BALL.foot - 3 - Math.round(6 * spot.sink) - down : BALL.h;
    if (high < 2 || spot.sink >= 1) return true;
    if (b.hush) g.globalAlpha = kept * 0.45;
    if (spot.sink === 0 && toss === 0) this.dais(match, b.owner, cx, foot);
    g.drawImage(ballPic(set, shape, reduce ? 0 : now, b.at - now, this.side(match, match.players[b.owner])), 0, 0, BALL.w, high, cx - BALL.cx, foot - BALL.foot + down - toss, BALL.w, high);
    g.globalAlpha = kept;
    return true;
  }

  private paintBalloon(match: CrazyMatch, ball: Ball, now: number, reduce: boolean): void {
    if (this.paintWorn(match, ball, now, reduce)) return;
    const { b, spot } = ball, { cellH } = this.layout, image = this.balloonOf(match, b.owner), shape = balloonShape(b, now), up = 1 - spot.sink, g = this.low, kept = g.globalAlpha;
    const w = Math.round(image.width * shape.w), h = Math.round(image.height * shape.h * up), cx = Math.round(LEFT + spot.x * CRAZY_CELL + 16), foot = Math.round(TOP + (spot.z + 1) * cellH);
    if (h < 2) return;
    // 소리 없는 방귀는 볼 수 있는 사람에게도 어렴풋하다.
    if (b.hush) g.globalAlpha = kept * 0.45;
    if (up === 1) this.shadow(cx, foot - 5, 10, 3);
    // 물에 잠긴 만큼은 아래를 잘라 낸다.
    g.drawImage(image, 0, 0, image.width, image.height * up, cx - (w >> 1), foot - 3 - Math.round(6 * spot.sink) - h, w, h);
    g.globalAlpha = kept;
  }

  /** 준비한 사람이 머리 위로 번쩍 든 풍선. feet 는 뜬 만큼 올라간 발의 y 다. 판에 놓을 때처럼 부풀어 오르고 천천히 숨을 쉰다. */
  private paintRaised(match: CrazyMatch, p: CrazyPlayer, cx: number, feet: number, from: number, now: number, reduce: boolean): void {
    const g = this.low, set = this.wear.ball(p.seat), shape = reduce ? { w: 1, h: 1 } : balloonShape({ from, at: Infinity }, now), base = feet - Math.round(this.raised(p.seat, feet).low);
    if (set) { g.drawImage(ballPic(set, shape, reduce ? 0 : now, Infinity, this.side(match, p)), cx - BALL.cx, base + 3 - BALL.foot); return; }
    const image = this.balloonOf(match, p.seat), w = Math.round(image.width * shape.w), h = Math.round(image.height * shape.h);
    g.drawImage(image, cx - (w >> 1), base - h, w, h);
  }

  private facing(match: CrazyMatch, p: CrazyGhost['pose']): (typeof FACING)[number] { return match.over && p.state === 'on' ? 'D' : FACING[p.face]; }

  private frame(match: CrazyMatch, p: CrazyGhost['pose']): HTMLCanvasElement {
    const step = p.moving && p.state === 'on' && !p.ride ? [1, 0, 2, 0][Math.floor(p.walked * 2.2) % 4] : 0;
    return this.people[p.seat].frames[`${this.facing(match, p)}${step}` as OfficeFrameKey];
  }

  private paintPerson(match: CrazyMatch, who: Shown, now: number, reduce: boolean, ground = true): void {
    const { p, x, z } = who, { low: g, art } = this, { cellH } = this.layout, image = this.frame(match, p), side = this.side(match, p), pose = this.poses[p.seat], kept = g.globalAlpha * (pose?.alpha ?? 1), sunk = Math.max(0, 1 - (now - (this.risen.get(p.seat) ?? -RISE)) / RISE);
    const cx = Math.round(LEFT + x * CRAZY_CELL + 16), water = Math.round(TOP + (z + 1) * cellH - 4), foot = water + Math.round(sunk * 44);
    const jump = match.over?.winner === p.team && !reduce, hop = pose ? Math.round(pose.lift) : Math.abs(Math.round(jump ? Math.sin(now * 0.16 + p.seat) * 7 : p.ride && p.moving ? Math.sin(now * 0.3) * 3 : falling(now - (this.landed.get(p.seat) ?? -99))));
    // 몸에 입은 것. 둘레의 것은 제대로 서 있을 때만 그린다 — 가려진 사람을 비춰 보일 때나 미끄러질 때는 몸만 바꾼다.
    const aura = this.wear.aura(p.seat), round = aura && ground && sunk === 0 && p.slide === 0, worn = { x: cx, y: foot - hop - (p.ride ? 14 : 0), ground: foot, face: this.facing(match, p), pic: aura ? this.whole(match, p) : image, now: reduce ? 0 : now };
    g.globalAlpha = kept;
    if (sunk > 0) { g.save(); g.beginPath(); g.rect(cx - 30, water - 100, 60, 98); g.clip(); } // 변기에서 솟아나는 동안은 물 밑이 안 보인다
    else if (ground) { this.pad(match, p, cx, foot); this.shadow(cx, foot - 1, 9, 2); }
    // 잠깐 갇히지 않는 동안은 깜빡인다.
    if (p.safeUntil > now) g.globalAlpha = kept * (reduce ? 0.6 : Math.floor(now / 4) % 2 ? 0.35 : 1);
    if (round) aura.back?.(g, worn);
    // 껍질을 밟으면 벌러덩 누운 채로 미끄러진다.
    if (p.slide !== 0) { g.save(); g.translate(cx, foot - 14); g.rotate((p.slide === 3 ? 1 : -1) * Math.PI / 2); g.translate(-cx, 26 - foot); }
    if (aura?.body) {
      if (side) g.drawImage(this.halo(worn.pic, side), cx - 18, worn.y - 48);
      aura.body(g, worn);
    } else if (p.ride) {
      const mount = p.ride === 2 ? art.pirate : art.mh;
      if (side) { g.drawImage(this.halo(image, side), 0, 0, 36, 40, cx - 18, foot - 62 - hop, 36, 40); g.drawImage(this.halo(mount, side), cx - 18, foot - 42 - hop); }
      g.drawImage(image, 0, 0, 32, 38, cx - 16, foot - 60 - hop, 32, 38);
      g.drawImage(mount, cx - 16, foot - 40 - hop);
    } else {
      if (side) g.drawImage(this.halo(image, side), cx - 18, foot - 48 - hop);
      g.drawImage(image, cx - 16, foot - 46 - hop);
    }
    if (p.slide !== 0) g.restore();
    if (round) aura.front?.(g, worn);
    if (pose && pose.ball !== null) this.paintRaised(match, p, cx, foot - hop, pose.ball, now, reduce);
    if (p.aim > 0) g.drawImage(art.poopItem, cx - (art.poopItem.width >> 1), foot - (p.ride ? 82 : 68) - hop);
    if (sunk > 0) g.restore();
    g.globalAlpha = kept;
    if (p.curse !== CURSE.none) this.paintCurse(cx, foot - (p.ride ? 58 : 44) - hop, now, reduce);
    if (pose) g.globalAlpha = kept / pose.alpha;
  }

  /** 골탕에 걸린 사람의 머리 위를 도는 썩은 달걀과 구린내. */
  private paintCurse(cx: number, y: number, now: number, reduce: boolean): void {
    const g = this.low, turn = reduce ? 0.6 : now * 0.11, { egg } = this.art;
    for (let i = 0; i < 3; i++) {
      const a = turn + (i * Math.PI * 2) / 3, x = Math.round(cx + Math.cos(a) * 14), top = Math.round(y + Math.sin(a) * 4);
      if (i === 0) { g.drawImage(egg, x - 8, top - 8, 16, 16); continue; }
      g.fillStyle = '#5f8a24'; g.fillRect(x - 3, top - 2, 6, 5); g.fillRect(x - 2, top - 3, 4, 7);
      g.fillStyle = '#b9e05f'; g.fillRect(x - 2, top - 2, 4, 4);
    }
  }

  /** 앞 블록 · 방귀 · 덤불에 가려진 아이템 · 풍선 · 사람과, 앞 블록에 가려진 칸의 방귀를 비쳐 보인다. */
  private paintVeiled(match: CrazyMatch, people: readonly Shown[], balls: readonly Ball[], now: number, reduce: boolean): void {
    const g = this.low, { cellH } = this.layout, rises = CRAZY_ANGLES[this.angle], gas = gasNow(match), { floor } = CRAZY_MAPS[match.map];
    const veiled = (x: number, z: number) => hiddenBehind(match, x, z) || gas[cellOf(Math.round(x), Math.round(z))] !== GAS.none;
    g.globalAlpha = 0.55;
    for (let cell = 0; cell < CRAZY_CELLS; cell++) {
      const x = cell % CRAZY_W, z = Math.floor(cell / CRAZY_W);
      if (match.blocks[cell] !== BLOCK.none || !(veiled(x, z) || floor[cell] === FLOOR.bush)) continue;
      if (hiddenBehind(match, x, z)) {
        const front = match.blocks[cellOf(x, z + 1)], rise = front === BLOCK.box ? rises.box : front === BLOCK.drawer ? rises.push : front === BLOCK.poop ? 8 : front === BLOCK.boss ? BOSS_H - 3 * cellH : rises.hard;
        g.drawImage(this.fog.canvas, x * CRAZY_CELL, (z + 1) * cellH - rise + LIFT, CRAZY_CELL, rise, LEFT + x * CRAZY_CELL, TOP + (z + 1) * cellH - rise, CRAZY_CELL, rise);
      }
      this.paintItem(match, x, z, now);
    }
    for (const ball of balls) if (veiled(ball.spot.x, ball.spot.z)) this.paintBalloon(match, ball, now, reduce);
    for (const who of people) if (who.p.state === 'on' && !who.unseen && !this.poses[who.p.seat]?.held && veiled(who.x, who.z)) this.paintPerson(match, who, now, reduce, false);
    g.globalAlpha = 1;
  }

  /** 갇힌 사람: 방귀 방울 안. 앞을 가리는 가스가 갈수록 짙어지고, 둘레의 밝은 줄(팀전이면 갇힌 사람의 팀 색)이 줄어들어 다 없어지면 터진다. */
  private paintBubble(match: CrazyMatch, { p, x, z }: Shown, now: number, reduce: boolean): void {
    const g = this.low, { cellH } = this.layout, left = Math.max(0, (p.popAt - now) / Math.max(1, p.popAt - p.caughtAt)), hurry = p.popAt - now < 90 && !reduce;
    const wobble = reduce ? 0 : Math.round(Math.sin(now * 0.05 + p.seat) * 1.5), jitter = hurry ? Math.round(Math.sin(now * 1.7)) : 0;
    const cx = Math.round(LEFT + x * CRAZY_CELL + 16) + jitter, foot = Math.round(TOP + (z + 1) * cellH - 4), mid = foot - 26 + wobble, at = cx - (BUBBLE_SIZE >> 1), top = mid - (BUBBLE_SIZE >> 1);
    const image = this.frame(match, p), side = this.side(match, p), { back, front, rim } = bubbleArt()[Math.floor(Math.max(0, now) * 0.2) % BUBBLE_FRAMES];
    this.pad(match, p, cx, foot);
    this.shadow(cx, foot - 1, 12, 3);
    g.drawImage(back, at, top);
    if (side) g.drawImage(this.halo(image, side), cx - 18, foot - 50 + wobble);
    g.drawImage(image, cx - 16, foot - 48 + wobble);
    g.globalAlpha = bubbleVeil(left);
    g.drawImage(front, at, top);
    g.globalAlpha = 1;
    for (const dot of rim) {
      g.fillStyle = dot.at >= left ? BUBBLE_SPENT : hurry && Math.floor(now / 5) % 2 ? '#ffffff' : side ?? BUBBLE_LEFT;
      g.fillRect(at + dot.x, top + dot.y, 1, 1);
    }
    // 어깨 위로 김이 샌다.
    if (!reduce) for (const [i, shoulder] of [-19, 20, 13].entries()) {
      const up = (now / 66 + i / 3 + p.seat * 0.29) % 1, fat = up < 0.35 ? 4 : up < 0.7 ? 3 : 2, bx = cx + shoulder + Math.round(Math.sin(up * 7 + i) * 2), by = Math.round(mid - 17 - up * 15);
      g.globalAlpha = 1 - up * up;
      g.fillStyle = BUBBLE_REEK[1]; g.fillRect(bx - (fat >> 1), by, fat, fat);
      g.fillStyle = BUBBLE_REEK[0]; g.fillRect(bx - (fat >> 1), by, fat - 1, fat - 1);
    }
    g.globalAlpha = 1;
  }

  private paintTosses(match: CrazyMatch, now: number, reduce: boolean): void {
    const { cellH } = this.layout, image = this.art.poopItem, g = this.low;
    for (const { ball: b, x: toX, z: toZ, from, at } of match.lobs) {
      if (!watching(match, this.mine, { x: b.x, z: b.z, seat: b.owner, hush: b.hush })) continue;
      const t = Math.min(1, Math.max(0, (now - from) / (at - from))), balloon = this.balloonOf(match, b.owner), shape = balloonShape(b, now), w = Math.round(balloon.width * shape.w), h = Math.round(balloon.height * shape.h);
      const cx = Math.round(LEFT + (b.x + (toX - b.x) * t) * CRAZY_CELL + 16), foot = Math.round(TOP + (b.z + (toZ - b.z) * t + 1) * cellH), left = LEFT + toX * CRAZY_CELL, top = TOP + toZ * cellH;
      // 떨어질 칸의 네 모서리.
      g.fillStyle = '#ffe08a';
      for (const [sx, sz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { g.fillRect(left + sx * (CRAZY_CELL - 8), top + sz * (cellH - 2), 8, 2); g.fillRect(left + sx * (CRAZY_CELL - 2), top + sz * (cellH - 8), 2, 8); }
      this.shadow(cx, foot - 5, 8, 2);
      if (this.paintWorn(match, { b, spot: { x: b.x + (toX - b.x) * t, z: b.z + (toZ - b.z) * t, sink: 0 } }, now, reduce, Math.max(1, Math.round(Math.sin(t * Math.PI) * 58)))) continue;
      if (b.hush) g.globalAlpha = 0.45;
      g.drawImage(balloon, cx - (w >> 1), Math.round(foot - 3 - h - Math.sin(t * Math.PI) * 58), w, h);
      g.globalAlpha = 1;
    }
    for (const toss of match.tosses) {
      const t = Math.min(1, Math.max(0, (now - toss.from) / (toss.at - toss.from))), x = toss.fromX + (toss.x - toss.fromX) * t, z = toss.fromZ + (toss.z - toss.fromZ) * t;
      const cx = LEFT + x * CRAZY_CELL + 16, foot = TOP + (z + 1) * cellH - 4;
      this.shadow(cx, foot, 8, 2);
      this.low.drawImage(image, Math.round(cx - (image.width >> 1)), Math.round(foot - 26 - (1 - t) * 20 - Math.sin(t * Math.PI) * 50));
    }
  }

  /** 도트 그림판을 화면으로 키워 옮기고, 이름과 말을 쓴다. */
  private present(match: CrazyMatch, people: readonly Shown[], now: number, reduce: boolean): void {
    const { out, low, big, scale } = this, [dx, dy] = reduce ? [0, 0] : this.fx.offset(now);
    big?.drawImage(low.canvas, 0, 0, big.canvas.width, big.canvas.height);
    out.imageSmoothingEnabled = big !== null;
    out.clearRect(0, 0, out.canvas.width, out.canvas.height);
    out.drawImage((big ?? low).canvas, dx * scale, dy * scale, low.canvas.width * scale, low.canvas.height * scale);
    const words = this.fx.spoken(now), hushed = this.fx.hushed(now), wide = this.layout.w * scale;
    /** 이름표의 위 끝(화면의 점). 주운 것을 알리는 딱지는 그 위에 앉고, 앉을 자리가 없으면 이름을 잠깐 뺀다. */
    const roofs = new Map<number, number>();
    if (this.tags) for (const { p, x, z, unseen } of people) {
      if (!onBoard(p) || unseen || hushed.includes(p.seat)) continue;
      const mine = this.mine.includes(p.seat), label = this.label(match, p, mine), top = Math.round((tagTop(this.foot(z), this.lift(p), label.height / scale) + dy) * scale);
      if (words.some((word) => word.seat === p.seat && word.icon && this.note(word).height > top)) continue;
      roofs.set(p.seat, top);
      out.drawImage(label, Math.round(tagLeft((LEFT + x * CRAZY_CELL + 16 + dx) * scale, label.width, wide)), top);
    }
    out.textAlign = 'center'; out.textBaseline = 'middle'; out.lineJoin = 'round';
    out.font = `700 ${Math.round(Math.max(8.4, 11.5 / this.dot) * scale)}px ${FONT}`;
    for (const word of words) {
      const t = (now - word.born) / WORD_LIFE, x = (word.x + dx) * scale, y = (Math.max(7, word.y - (reduce ? 8 : 4 + 14 * (1 - (1 - t) ** 3))) + dy) * scale;
      out.globalAlpha = Math.min(1, (1 - t) * 3);
      if (word.icon) {
        const note = this.note(word), under = (roofs.get(word.seat) ?? (word.y + word.up + 13 + dy) * scale) - (word.up + 1) * scale, slip = reduce ? 0 : 5 * scale * Math.max(0, 1 - t * 6) ** 2;
        out.drawImage(note, Math.round(tagLeft(x, note.width, wide)), Math.round(Math.max(0, under - note.height) + slip));
        continue;
      }
      out.lineWidth = 2.2 * scale; out.strokeStyle = 'rgba(15,17,23,.82)'; out.strokeText(word.text, x, y);
      out.fillStyle = word.color; out.fillText(word.text, x, y);
    }
    out.globalAlpha = 1;
  }

  /** 주운 것을 알리는 딱지 한 장: 이름표처럼 짙은 바탕에 작은 그림과 말. 바닥에 놓인 아이템은 이보다 크고 바탕이 없어, 다시 주울 수 있는 것으로 보이지 않는다. */
  private note({ text, color, icon }: CrazyWord): HTMLCanvasElement {
    const key = `${icon}|${text}|${color}`, kept = this.labels.get(key);
    if (kept) return kept;
    const k = this.scale, size = Math.round(Math.max(7.6, 11.5 / this.dot) * k), side = Math.round(size * 1.6), pad = Math.round(2.2 * k), gap = Math.round(1.8 * k), g = sheet(1, 1), font = `700 ${size}px ${FONT}`;
    const image = this.art[icon!], [x, y, w, h] = iconCrop(icon!) ?? [0, 0, image.width, image.height], large = sheet(w * 4, h * 4);
    large.drawImage(image, x, y, w, h, 0, 0, w * 4, h * 4);
    g.font = font;
    const wide = pad + side + gap + Math.ceil(g.measureText(text).width) + Math.round(3.4 * k), tall = Math.round(size * 1.85);
    g.canvas.width = wide; g.canvas.height = tall;
    g.fillStyle = 'rgba(26,29,39,.92)'; g.beginPath(); g.roundRect(0, 0, wide, tall, 2.6 * k); g.fill();
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    if (color === FAINT) g.globalAlpha = 0.45;
    g.drawImage(large.canvas, pad, Math.round((tall - side) / 2), side, side);
    g.globalAlpha = 1;
    g.font = font; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, pad + side + gap, tall / 2 + size * 0.05);
    this.labels.set(key, g.canvas);
    return g.canvas;
  }

  /**
   * 이름표 한 장. 사무실의 이름표처럼 짙은 바탕에 흰 글자이고 앞에 그 사람의 색 점이 있다. 팀전이면 팀 색으로 채운다. 이 키보드로 하는 사람은 흰 바탕에
   * (팀전이면 흰 테) 화살표가 달려 한눈에 보인다. 글자는 비싸서 한 번 그려 두고 쓴다.
   */
  private label(match: CrazyMatch, p: CrazyPlayer, mine: boolean): HTMLCanvasElement {
    const color = crazyColor(match, p), key = `${p.seat}|${mine}|${color}`, kept = this.labels.get(key);
    if (kept) return kept;
    const k = this.scale, team = match.mode === 'team', size = Math.round(tagFont(mine, this.dot) * k), dot = team ? 0 : Math.round(2 * k), g = sheet(1, 1), text = this.people[p.seat].name, font = `${mine ? 700 : 600} ${size}px ${FONT}`;
    g.font = font;
    const words = Math.ceil(g.measureText(text).width), gap = dot && Math.round(1.8 * k), w = words + dot * 2 + gap + Math.round(6 * k), tall = Math.round(size * 1.5), mid = w / 2, back = mine && !team ? '#f4f4f8' : team ? color : 'rgba(26,29,39,.88)';
    g.canvas.width = w; g.canvas.height = tall + (mine ? Math.round(3.4 * k) : 0);
    g.fillStyle = mine ? '#f4f4f8' : back;
    g.beginPath(); g.roundRect(0, 0, w, tall, 2.6 * k); g.fill();
    if (mine) {
      g.beginPath(); g.moveTo(mid - 3 * k, tall - 1); g.lineTo(mid + 3 * k, tall - 1); g.lineTo(mid, tall + 3.2 * k); g.fill();
      if (team) { g.fillStyle = color; g.beginPath(); g.roundRect(0.8 * k, 0.8 * k, w - 1.6 * k, tall - 1.6 * k, 1.9 * k); g.fill(); }
    }
    if (dot) { g.fillStyle = color; g.beginPath(); g.arc(3 * k + dot, tall / 2, dot, 0, Math.PI * 2); g.fill(); }
    g.font = font; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillStyle = mine && !team ? '#0f1117' : '#ffffff'; g.fillText(text, 3 * k + dot * 2 + gap, tall / 2 + size * 0.05);
    this.labels.set(key, g.canvas);
    return g.canvas;
  }
}
