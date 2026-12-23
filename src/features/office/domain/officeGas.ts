/**
 * 방구와 환기 — 바닥을 한 칸에 4×4 로 나눈 격자 위에서 공기의 흐름과 가스의 양을 계산한다. three 도 DOM 도 없다.
 *
 * 구름의 정확한 모양은 꾸밈이라 PC 마다 달라도 된다(설계 5.8). 서로 맞춰야 하는 것은 "누가 어디서 뀌었나"(OfficeFart)와
 * "창문·테라스 문이 열렸나"(환기구의 id 와 열림)뿐이다.
 *
 * 방이 여러 개일 때:
 *  - 가스와 공기는 '이어진 칸'으로만 움직인다. 이어짐은 걷는 규칙과 같다(officeEdgePassable): 같은 방이거나 문으로 뚫린 경계.
 *    모든 계산이 '이웃 칸 번호표'(막힌 쪽은 자기 자신)를 거치므로 막힌 쪽의 값은 읽지도 쓰지도 않는다 — 벽을 넘지 못하고
 *    문으로만 옆방에 번진다.
 *  - 문으로 이어진 방들이 한 묶음(공기가 통하는 범위)이다. 묶음마다 따로 계산하고 따로 멈춘다.
 *  - 창문·테라스 문은 바깥벽에 붙어 있을 때만 환기구다. 열면 그 묶음의 공기가 그쪽으로 끌려가 빠진다.
 *  - 공기 단계는 방마다 센다(그 방의 평균 농도 + 바탕 농도). 옆방의 가스는 문으로 넘어온 만큼만 내 방의 공기를 흐린다.
 *  - 테라스(바깥 — domain/officeSpaces.ts)는 늘 환기 중이다: 그 묶음의 가스는 OFFICE_SKY_FLOW 로 금세 흩어진다. 실내와 테라스 사이의
 *    문으로는 가스가 넘나들지 않는다(서로 보이지 않는 공간이라, 넘어간 가스는 어디에도 그려지지 않는다).
 *
 * 담배 연기(puff)도 같은 가스다: 앞으로, 방구보다 부드럽게 나오고 늘 회색이다. 묶음마다 그 가운데 담배의 몫을 숫자 하나로 적어 두었다가 절반을
 * 넘으면 공기의 단계 이름을 담배의 것으로 부른다(OfficeAir.smoky). 옅어지는 빠르기가 같으므로 몫은 뿜을 때만 달라진다.
 *
 * 부하: 보일 만큼 짙은 곳이 없는 묶음은 격자 계산을 멈추고, 남은 양을 방마다 '바탕 농도' 숫자 하나로 넘긴다.
 * 계산 간격은 1/30초 고정이다(tick 이 흐른 시간을 모아서 돌린다).
 *
 * 속도의 단위는 '초당 가스 칸 수'(가스 칸 = 1/4칸)다. 한 번 계산에 값이 실려 가는 거리는 한 칸까지로 묶는다 — 그래야
 * 이웃 칸 번호표만으로 벽을 지킨다.
 */
import type { OfficeFacing, OfficeWallItem } from '../../../shared/officeLayout.ts';
import { officeEdgePassable } from './officeGrid.ts';
import type { OfficeGrid, OfficeWallRun } from './officeGrid.ts';
import { officeWallItemRun } from './officeRooms.ts';
import { officeSpaceOfRoom, officeSpaceOutdoor, officeSpaces } from './officeSpaces.ts';
import type { OfficeFireCells } from './officeFire.ts';

/** 한 칸을 가로세로 이만큼으로 나눈다. */
export const OFFICE_GAS_CELLS = 4;
/** 계산 간격(초). */
export const OFFICE_GAS_STEP = 1 / 30;
/** 방구 한 번의 양. 처음 방(16×11칸)에서 네 번쯤에 꿉꿉함, 여덟 번쯤에 독함, 스물네 번쯤에 숨 못 쉼이 된다. */
export const OFFICE_FART_AMOUNT = 12;
/** 남이 보낸 방구에서 받아 주는 가장 큰 양. */
export const OFFICE_FART_MAX_AMOUNT = OFFICE_FART_AMOUNT * 2;
/** 방구 한 번이 나오는 데 걸리는 시간(초). */
export const OFFICE_FART_SECONDS = 0.4;
/** 연달아 뀌는 간격(초). */
export const OFFICE_FART_COOLDOWN = 0.8;
/** 열린 환기구 하나가 끌어내는 공기의 양(초당 가스 칸). 처음 방에서 둘 다 열면 숨 못 쉼에서 상쾌함까지 13초쯤이다. */
export const OFFICE_VENT_FLOW = 200;
/** 바깥(테라스)에서 가스가 흩어지는 빠르기(초당). 1초에 절반 넘게 사라진다 — 방구 한 번이 3~4초면 보이지 않는다. */
export const OFFICE_SKY_FLOW = 0.9;
/** 닫혀 있을 때 스스로 옅어지는 빠르기(초). 3분쯤 지나면 3분의 1쯤 남는다. */
export const OFFICE_GAS_FADE_SECONDS = 165;
/** 공기 단계가 바뀌는 농도: 꿉꿉함, 독함, 숨 못 쉼. */
export const OFFICE_AIR_AT = [0.012, 0.035, 0.08] as const;
export const OFFICE_AIR_NAMES = ['상쾌함', '꿉꿉함', '독함', '숨 못 쉼'] as const;
/** 담배 연기가 절반을 넘는 방의 단계 이름. */
export const OFFICE_SMOKE_AIR_NAMES = ['상쾌함', '매캐함', '자욱함', '숨 못 쉼'] as const;
export type OfficeAirLevel = 0 | 1 | 2 | 3;
/** 고르라고 내놓는 방구 색. 첫 색이 기본이다. */
export const OFFICE_GAS_COLORS = ['#b5d568', '#fdcb6e', '#f0a6c8', '#a29bfe', '#86cfe6', '#f0b27a'] as const;
export const OFFICE_GAS_DEFAULT_COLOR: string = OFFICE_GAS_COLORS[0];
/** 담배 한 모금의 연기: 양(한 대에 열한 모금 — 방구 네 번쯤), 나오는 데 걸리는 시간(초), 색. */
export const OFFICE_PUFF_AMOUNT = 4.4;
export const OFFICE_PUFF_SECONDS = 0.7;
export const OFFICE_SMOKE_COLOR = '#d3d6dc';
/** 방구 역류: 변기가 빨아들이는 둘레(칸) · 빠르기(초당 칸) · 시간, 배수관을 지나는 시간, 저쪽에서 뿜는 시간(초), 물이 끌어가는 가장 적은 양(방구 두 방쯤). */
export const OFFICE_GULP = { reach: 4, speed: 5, secs: 1.5, pipe: 0.7, spew: 0.5, least: 20 } as const;
/** 서 있는 자리의 가스가 이보다 짙으면 기침한다. */
export const OFFICE_COUGH_AT = 0.11;
/** 한 묶음에 이보다 짙은 칸이 하나도 없으면 보이지 않는다 — 그 묶음의 격자 계산을 멈춘다. */
export const OFFICE_GAS_VISIBLE_AT = 0.02;
/** 화면이 뿌예지는 정도의 상한. */
export const OFFICE_HAZE_MAX = 0.42;

/** 이보다 옅은 칸은 비운다. */
const DUST = 0.0005;
/** 바탕 농도가 이보다 옅어지면 0 으로 친다. */
const BG_FLOOR = 0.0002;
const HEX = /^#[0-9a-f]{6}$/;
const FACE: Readonly<Record<OfficeFacing, readonly [number, number]>> = { D: [0, 1], U: [0, -1], L: [-1, 0], R: [1, 0] };
/** 환기구 칸에서 바깥으로 나가도 되는 방향: 서 1, 동 2, 북 4, 남 8. */
const OUT_W = 1, OUT_E = 2, OUT_N = 4, OUT_S = 8;

export function officeAirLevel(air: number): OfficeAirLevel {
  return air >= OFFICE_AIR_AT[2] ? 3 : air >= OFFICE_AIR_AT[1] ? 2 : air >= OFFICE_AIR_AT[0] ? 1 : 0;
}

/**
 * 방구 한 번. 2단계에서는 이 모양 그대로 메시지로 보낸다 — 받은 쪽은 parseOfficeFart 로 검사한 뒤 OfficeGas.fart 에 넘긴다.
 * 구름이 어떻게 퍼졌는지는 보내지 않는다(PC 마다 스스로 계산한다).
 */
export interface OfficeFart {
  /** 뀐 사람이 서 있던 자리(칸, 소수). */
  x: number;
  z: number;
  /** 뀐 사람이 보던 쪽. 가스는 그 반대쪽(등 뒤)으로 나간다. */
  dir: OfficeFacing;
  /** 가스의 색(#rrggbb, 소문자). */
  color: string;
  /** 양. 보통 OFFICE_FART_AMOUNT. */
  amount: number;
}

export function officeFart(from: { x: number; z: number; dir: OfficeFacing }, color: string, amount: number = OFFICE_FART_AMOUNT): OfficeFart {
  return { x: from.x, z: from.z, dir: from.dir, color: HEX.test(color) ? color : OFFICE_GAS_DEFAULT_COLOR, amount };
}

/** 모르는 값을 방구 한 번으로 읽는다. 모양이 어긋나면 null. 아는 칸만 새 객체로 옮겨 담는다. */
export function parseOfficeFart(value: unknown): OfficeFart | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const { x, z, dir, color, amount } = value as Record<string, unknown>;
  if (typeof x !== 'number' || typeof z !== 'number' || !Number.isFinite(x) || !Number.isFinite(z)) return null;
  if (dir !== 'D' && dir !== 'U' && dir !== 'L' && dir !== 'R') return null;
  if (typeof color !== 'string' || !HEX.test(color)) return null;
  if (typeof amount !== 'number' || !(amount > 0) || amount > OFFICE_FART_MAX_AMOUNT) return null;
  return { x, z, dir, color, amount };
}

/**
 * 환기구가 되는 벽붙이인지: 바깥벽에 제대로 붙어 있는 창문·테라스 문. 그렇다면 붙어 있는 벽 구간을, 아니면 null 을 준다.
 * F·누르기의 규칙(domain/officeInteract.ts)도 이 함수로 고른다 — 여닫을 수 있는 것과 실제로 환기되는 것이 늘 같다.
 */
export function officeVentRun(grid: OfficeGrid, item: OfficeWallItem): OfficeWallRun | null {
  if (item.kind !== 'window' && item.kind !== 'terrace') return null;
  const run = officeWallItemRun(grid, item);
  return run && run.other < 0 ? run : null;
}

/** 여닫는 곳 하나(바깥벽에 붙은 창문·테라스 문). */
export interface OfficeGasVent {
  /** 벽붙이의 id. */
  id: string;
  kind: 'window' | 'terrace';
  /** 이것이 붙은 방의 번호. */
  room: number;
  open: boolean;
}

/** 한 자리의 공기. */
export interface OfficeAir {
  /** 그 방의 평균 농도(바탕 농도 포함). 한 방의 바닥이 끊겨 있으면 내가 선 쪽 조각의 것이다. */
  air: number;
  level: OfficeAirLevel;
  /** 숨 못 쉼을 100 으로 본 정도(0~100, 정수). */
  pct: number;
  /** 그 방과 공기가 통하는 범위에 열린 창문·테라스 문이 있는지. */
  venting: boolean;
  /** 그 범위에 여닫을 창문·테라스 문이 하나라도 있는지(없으면 '열어 보세요'라고 권하지 않는다). */
  ventable: boolean;
  /** 화면이 뿌예지는 정도(0~OFFICE_HAZE_MAX, 소수 둘째 자리까지). */
  haze: number;
  /** 바깥(테라스)에 서 있을 때만 true: 늘 환기 중이고, 여닫을 것이 없어도 된다. 실내에서는 칸이 없다. */
  outdoor?: true;
  /** 이 방의 공기에서 담배 연기가 절반을 넘을 때만 true: 단계를 담배의 이름으로 부르고, 화면의 기운도 회색이다. */
  smoky?: true;
}

const CLEAN_AIR: OfficeAir = { air: 0, level: 0, pct: 0, venting: false, ventable: false, haze: 0 };

interface Vent extends OfficeGasVent { comp: number; cells: Int32Array; bit: number }
/** push · burst: 공기를 미는 빠르기(초당 가스 칸)와, 처음에 더 세게 미는 만큼. secs: 나오는 시간. smoke: 담배 연기면 1, 방구면 0. */
interface Emit { k: number; dx: number; dz: number; c: readonly [number, number, number]; left: number; rate: number; t: number; secs: number; push: number; burst: number; smoke: 0 | 1 }
/** 빨아들이는 변기(k)와 뿜을 곳(to · dx · dz), 지난 시간, 모은 양(seen — 보이던 것, thin — 바탕 농도)과 색(양이 곱해진 값). */
interface Gulp { k: number; to: number; dx: number; dz: number; t: number; seen: number; thin: number; c: [number, number, number]; smoke: 0 | 1; done?: (amount: number) => void }
interface Bundle {
  cells: number; live: boolean; emits: number; vents: number; open: number; /** 바깥(테라스)의 묶음이면 1, 아니면 0. */ sky: number;
  /** 이 묶음의 가스 가운데 담배 연기의 몫(0~1)과, 이번 계산에서 벌써 뿜은 양(다음 계산부터는 mean 에 든다). */
  smoke: number; fresh: number;
}

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export class OfficeGas {
  /** 격자가 덮는 범위(칸)와 가스 칸의 수. 그리는 쪽이 pixels 를 이 범위에 펴 놓는다. */
  readonly x0: number;
  readonly z0: number;
  readonly w: number;
  readonly d: number;
  readonly nx: number;
  readonly nz: number;
  /**
   * 화면에 쓸 그림(가스 칸마다 4바이트, 북쪽 줄부터). 투명도 칸에는 농도의 제곱근을(옅은 쪽을 더 잘게 나누려고),
   * 색 칸에는 색 × 그 값을 담는다.
   */
  readonly pixels: Uint8Array;
  /** pixels 가 바뀔 때마다 하나씩 는다. */
  rev = 0;
  /** 설정 '움직임: 최소': 공기의 흐름을 계산하지 않는다 — 가스는 제자리에서 옅게 번지기만 한다. */
  reduce = false;
  /** 일렁임에 쓰는 시계(초). 가스가 보이는 동안에만 흐른다. */
  time = 0;

  private readonly n: number;
  private readonly room: Int16Array;
  private readonly comp: Int16Array;
  /** 이웃 칸의 번호. 막혀 있으면(벽, 바닥 없음) 자기 번호. */
  private readonly nW: Int32Array;
  private readonly nE: Int32Array;
  private readonly nN: Int32Array;
  private readonly nS: Int32Array;
  // u, v: 공기의 속도. a: 가스의 양. r, g, b: 색을 섞으려고 색마다 따로 센 양.
  private readonly u: Float32Array;
  private readonly v: Float32Array;
  private readonly u0: Float32Array;
  private readonly v0: Float32Array;
  private readonly p: Float32Array;
  private readonly div: Float32Array;
  private readonly want: Float32Array;
  private readonly a: Float32Array;
  private readonly r: Float32Array;
  private readonly g: Float32Array;
  private readonly b: Float32Array;
  private readonly tmp: Float32Array;
  private readonly out: Uint8Array;
  /** 지금 계산하는 칸들(살아 있는 묶음의 칸, 번호 순). */
  private readonly cells: Int32Array;
  private count = 0;
  private readonly bundles: Bundle[] = [];
  private readonly roomIds: string[];
  /**
   * 조각: 한 방 안에서 공기가 통하는 범위(방 × 묶음). 방은 보통 조각 하나지만, 바닥을 지워 방이 둘로 끊기면 조각도 둘이다 —
   * 끊긴 쪽마다 공기와 환기를 따로 센다. zone 은 가스 칸마다의 조각 번호(바닥이 아니면 -1).
   */
  private readonly zone: Int16Array;
  private readonly zoneRoom: number[] = [];
  private readonly zoneComp: number[] = [];
  private readonly zoneCells: Int32Array;
  /** 조각마다: 격자에 있는 가스의 평균, 격자 계산을 멈춘 뒤에 남은 바탕 농도. */
  private readonly mean: Float64Array;
  private readonly bg: Float64Array;
  private readonly zoneSum: Float64Array;
  private readonly bundleA: Float64Array;
  private readonly bundleB: Float64Array;
  private readonly keep: Float64Array;
  private readonly ventList: Vent[] = [];
  private emits: Emit[] = [];
  /** 물을 내린 변기가 빨아들이는 중인 것(backflow). */
  private gulps: Gulp[] = [];
  /** 지나가며 공기를 휘젓는 사람들의 지난 자리와 빠르기(칸/초). */
  private prev: number[] = [];
  private vel: number[] = [];
  private movers: ReadonlyArray<{ x: number; z: number }> = [];
  private acc = 0;

  /**
   * before 를 주면 방 모양이 바뀐 것이다: 열어 둔 곳은 이어받고, 구름의 모양은 버리고, 공기는 칸을 따라 물려받는다
   * (가스의 양이 그대로 — 방을 합치면 두 방의 가스를 더해 넓이로 나눈 값이 된다).
   */
  constructor(grid: OfficeGrid, wallItems: readonly OfficeWallItem[], before?: OfficeGas) {
    const R = OFFICE_GAS_CELLS, w = grid.w, d = grid.d, nx = w * R, nz = d * R, n = nx * nz;
    this.x0 = grid.x0; this.z0 = grid.z0; this.w = w; this.d = d; this.nx = nx; this.nz = nz; this.n = n;
    this.pixels = new Uint8Array(n * 4);
    const fa = () => new Float32Array(n);
    this.u = fa(); this.v = fa(); this.u0 = fa(); this.v0 = fa(); this.p = fa(); this.div = fa(); this.want = fa();
    this.a = fa(); this.r = fa(); this.g = fa(); this.b = fa(); this.tmp = fa();
    this.out = new Uint8Array(n);
    this.cells = new Int32Array(n);
    this.room = new Int16Array(n).fill(-1);
    this.comp = new Int16Array(n).fill(-1);
    this.zone = new Int16Array(n).fill(-1);
    this.nW = new Int32Array(n); this.nE = new Int32Array(n); this.nN = new Int32Array(n); this.nS = new Int32Array(n);

    // 공기가 통하는 경계: 걷는 규칙과 같되, 실내와 테라스 사이의 문은 막힌 것으로 본다(가스는 공간을 넘지 않는다).
    const spaces = officeSpaces(grid), split = spaces.count > 1;
    const spaceOfCell = (cx: number, cz: number) => {
      const x = cx - grid.x0, z = cz - grid.z0;
      return x < 0 || z < 0 || x >= w || z >= d ? -1 : officeSpaceOfRoom(spaces, grid.cells[z * w + x]);
    };
    const passable = (cx: number, cz: number, vertical: boolean) => officeEdgePassable(grid, cx, cz, vertical)
      && (!split || spaceOfCell(cx, cz) === (vertical ? spaceOfCell(cx - 1, cz) : spaceOfCell(cx, cz - 1)));

    // 1) 문으로 이어진 방들을 한 묶음으로 묶는다(큰 칸 단위로 번져 가며 센다).
    const cellBundle = new Int16Array(w * d).fill(-1), stack: number[] = [];
    for (let c = 0; c < w * d; c++) {
      if (grid.cells[c] < 0 || cellBundle[c] >= 0) continue;
      const id = this.bundles.length;
      let size = 0;
      cellBundle[c] = id; stack.push(c);
      while (stack.length) {
        const q = stack.pop() as number, x = q % w, z = (q - x) / w, cx = grid.x0 + x, cz = grid.z0 + z;
        size += 1;
        if (x + 1 < w && cellBundle[q + 1] < 0 && passable(cx + 1, cz, true)) { cellBundle[q + 1] = id; stack.push(q + 1); }
        if (x > 0 && cellBundle[q - 1] < 0 && passable(cx, cz, true)) { cellBundle[q - 1] = id; stack.push(q - 1); }
        if (z + 1 < d && cellBundle[q + w] < 0 && passable(cx, cz + 1, false)) { cellBundle[q + w] = id; stack.push(q + w); }
        if (z > 0 && cellBundle[q - w] < 0 && passable(cx, cz, false)) { cellBundle[q - w] = id; stack.push(q - w); }
      }
      this.bundles.push({ cells: size * R * R, live: false, emits: 0, vents: 0, open: 0, sky: officeSpaceOutdoor(officeSpaceOfRoom(spaces, grid.cells[c])) ? 1 : 0, smoke: 0, fresh: 0 });
    }

    // 2) 가스 칸마다 방·묶음·조각·이웃 칸. 큰 칸 안쪽의 이웃은 늘 이어져 있고, 큰 칸의 경계를 넘는 이웃은 걷는 규칙을 따른다.
    this.roomIds = grid.rooms.map((room) => room.id);
    const cellZone = new Int16Array(w * d).fill(-1), zoneOf = new Map<number, number>();
    for (let c = 0; c < w * d; c++) {
      const room = grid.cells[c];
      if (room < 0) continue;
      const key = room * this.bundles.length + cellBundle[c];
      let zone = zoneOf.get(key);
      if (zone === undefined) { zone = this.zoneRoom.length; zoneOf.set(key, zone); this.zoneRoom.push(room); this.zoneComp.push(cellBundle[c]); }
      cellZone[c] = zone;
    }
    const zones = this.zoneRoom.length;
    this.zoneCells = new Int32Array(zones);
    this.mean = new Float64Array(zones); this.bg = new Float64Array(zones); this.zoneSum = new Float64Array(zones);
    this.bundleA = new Float64Array(this.bundles.length); this.bundleB = new Float64Array(this.bundles.length); this.keep = new Float64Array(this.bundles.length);
    for (let j = 0, k = 0; j < nz; j++) {
      const z = (j / R) | 0;
      for (let i = 0; i < nx; i++, k++) {
        const c = z * w + ((i / R) | 0), room = grid.cells[c];
        this.nW[k] = k; this.nE[k] = k; this.nN[k] = k; this.nS[k] = k;
        if (room < 0) continue;
        this.room[k] = room; this.comp[k] = cellBundle[c]; this.zone[k] = cellZone[c];
        this.zoneCells[cellZone[c]] += 1;
      }
    }
    for (let j = 0, k = 0; j < nz; j++) {
      const cz = grid.z0 + ((j / R) | 0);
      for (let i = 0; i < nx; i++, k++) {
        if (this.room[k] < 0) continue;
        const cx = grid.x0 + ((i / R) | 0);
        // 바닥이 없는 칸과는 잇지 않는다(바깥으로 난 문이 있어도 가스가 그리로 새지 않는다 — 빠지는 길은 환기구뿐이다).
        if (i > 0 && this.room[k - 1] >= 0 && (i % R !== 0 || passable(cx, cz, true))) this.nW[k] = k - 1;
        if (i + 1 < nx && this.room[k + 1] >= 0 && ((i + 1) % R !== 0 || passable(cx + 1, cz, true))) this.nE[k] = k + 1;
        if (j > 0 && this.room[k - nx] >= 0 && (j % R !== 0 || passable(cx, cz, false))) this.nN[k] = k - nx;
        if (j + 1 < nz && this.room[k + nx] >= 0 && ((j + 1) % R !== 0 || passable(cx, cz + 1, false))) this.nS[k] = k + nx;
      }
    }

    // 3) 환기구: 바깥벽에 붙은 창문·테라스 문만. 그 벽에 닿은 방 안쪽의 가스 칸들이 '빠져나가는 칸'이다.
    for (const item of wallItems) {
      const run = officeVentRun(grid, item);
      if (!run || (item.kind !== 'window' && item.kind !== 'terrace')) continue;
      const alongX = item.side === 'N' || item.side === 'S';
      const start = Math.floor((item.from - (alongX ? grid.x0 : grid.z0)) * R + 1e-6), end = Math.ceil((item.to - (alongX ? grid.x0 : grid.z0)) * R - 1e-6) - 1;
      const line = (item.line - (alongX ? grid.z0 : grid.x0)) * R - (item.side === 'S' || item.side === 'E' ? 1 : 0);
      const found: number[] = [];
      for (let s = start; s <= end; s++) {
        const i = alongX ? s : line, j = alongX ? line : s;
        if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
        const k = i + j * nx;
        if (this.room[k] === run.room) found.push(k);
      }
      if (!found.length) continue;
      this.bundles[this.comp[found[0]]].vents += 1;
      this.ventList.push({
        id: item.id, kind: item.kind, room: run.room, open: before ? before.ventOpen(item.id) : false, comp: this.comp[found[0]], cells: Int32Array.from(found),
        bit: item.side === 'N' ? OUT_N : item.side === 'S' ? OUT_S : item.side === 'W' ? OUT_W : OUT_E,
      });
    }
    this.applyVents();
    if (before) {
      this.reduce = before.reduce;
      // 방 모양이 바뀌어도 가스의 양은 그대로다: 칸마다 '앞서 그 칸이 들어 있던 방의 공기'를 물려받고, 새 조각의 넓이로 고르게 편다.
      //  - 그대로인 방은 공기가 그대로다. 넓힌 방은 그만큼 옅어지고, 합친 방은 두 방의 가스를 더해 넓이로 나눈 값이 된다.
      //  - 새로 깐 칸은 맑은 공기에서 시작한다.
      //  - 담배의 몫도 물려받은 양으로 다시 섞는다.
      const sums = new Float64Array(zones), counts = new Int32Array(zones), airs = new Map<number, number>();
      const held = new Float64Array(this.bundles.length), smoked = new Float64Array(this.bundles.length);
      for (let c = 0; c < w * d; c++) {
        const zone = cellZone[c];
        if (zone < 0) continue;
        counts[zone] += 1;
        const x = c % w, old = before.roomOfCell(grid.x0 + x, grid.z0 + (c - x) / w);
        if (old < 0) continue;
        let air = airs.get(old);
        if (air === undefined) { air = before.airOfRoom(old); airs.set(old, air); }
        sums[zone] += air;
        held[cellBundle[c]] += air; smoked[cellBundle[c]] += air * before.smokeOfCell(grid.x0 + x, grid.z0 + (c - x) / w);
      }
      for (let zone = 0; zone < zones; zone++) this.bg[zone] = counts[zone] > 0 ? sums[zone] / counts[zone] : 0;
      this.bundles.forEach((bundle, b) => { bundle.smoke = held[b] > 0 ? smoked[b] / held[b] : 0; });
    }
  }

  /** 그 칸(큰 칸)이 든 방의 번호. 바닥이 아니면 -1. */
  private roomOfCell(cx: number, cz: number): number {
    const x = cx - this.x0, z = cz - this.z0;
    if (x < 0 || z < 0 || x >= this.w || z >= this.d) return -1;
    return this.room[z * OFFICE_GAS_CELLS * this.nx + x * OFFICE_GAS_CELLS];
  }

  /** 그 칸(큰 칸)이 든 묶음에서 담배 연기의 몫(0~1). 바닥이 아니면 0. */
  private smokeOfCell(cx: number, cz: number): number {
    const k = this.cellAt(cx + 0.5, cz + 0.5);
    return k < 0 ? 0 : this.bundles[this.comp[k]].smoke;
  }

  /** 격자 계산이 돌고 있는지(보일 만큼 짙은 가스가 어딘가에 있다). */
  get live(): boolean {
    return this.count > 0 || this.gulps.length > 0;
  }

  /** 지금 계산하는 가스 칸의 수. */
  get activeCells(): number {
    return this.count;
  }

  vents(): readonly OfficeGasVent[] {
    return this.ventList;
  }

  ventOpen(id: string): boolean {
    return this.ventList.some((vent) => vent.id === id && vent.open);
  }

  /** 창문·테라스 문을 여닫는다. 환기구가 아니면(없는 id, 방 사이 벽에 붙은 것) false. */
  setVentOpen(id: string, open: boolean): boolean {
    const vent = this.ventList.find((item) => item.id === id);
    if (!vent) return false;
    if (vent.open !== open) { vent.open = open; this.applyVents(); }
    return true;
  }

  private applyVents(): void {
    this.want.fill(0); this.out.fill(0);
    for (const bundle of this.bundles) bundle.open = 0;
    for (const vent of this.ventList) {
      if (!vent.open) continue;
      this.bundles[vent.comp].open += 1;
      const share = OFFICE_VENT_FLOW / vent.cells.length;
      for (const k of vent.cells) { this.want[k] -= share; this.out[k] |= vent.bit; }
    }
  }

  /** 그 자리를 담은 가스 칸의 번호. 바닥이 아니면 -1. */
  private cellAt(x: number, z: number): number {
    const i = Math.floor((x - this.x0) * OFFICE_GAS_CELLS), j = Math.floor((z - this.z0) * OFFICE_GAS_CELLS);
    if (!(i >= 0 && j >= 0 && i < this.nx && j < this.nz)) return -1;
    const k = i + j * this.nx;
    return this.room[k] < 0 ? -1 : k;
  }

  /** 이웃 칸으로 한 칸 간다. 막혀 있으면 제자리. */
  private hop(k: number, sx: number, sz: number): number {
    if (sx < 0) k = this.nW[k]; else if (sx > 0) k = this.nE[k];
    if (sz < 0) k = this.nN[k]; else if (sz > 0) k = this.nS[k];
    return k;
  }

  private relist(): void {
    let count = 0;
    for (let k = 0; k < this.n; k++) { const c = this.comp[k]; if (c >= 0 && this.bundles[c].live) this.cells[count++] = k; }
    this.count = count;
  }

  /** 방구 한 번을 받는다. 바닥이 아닌 자리에서 뀐 것은 받지 않는다(false). */
  fart(fart: OfficeFart): boolean {
    const at = this.cellAt(fart.x, fart.z);
    if (at < 0 || !(fart.amount > 0) || !HEX.test(fart.color)) return false;
    const face = FACE[fart.dir];
    // 등 뒤로 가스 칸 하나(1/4칸) 물러난 자리에서 나온다. 벽을 등지고 있으면 제자리에서.
    const k = this.hop(at, -face[0], -face[1]), bundle = this.bundles[this.comp[k]];
    this.emits.push({ k, dx: -face[0], dz: -face[1], c: hexRgb(fart.color), left: fart.amount, rate: fart.amount / OFFICE_FART_SECONDS, t: OFFICE_FART_SECONDS, secs: OFFICE_FART_SECONDS, push: 8, burst: 30, smoke: 0 });
    bundle.emits += 1;
    if (!bundle.live) { bundle.live = true; this.relist(); }
    return true;
  }

  /** 담배 연기 한 모금: 보는 쪽 얼굴 앞(가스 칸 둘 — 반 칸)에서 앞으로, 방구보다 부드럽게 나온다. 바닥이 아닌 자리면 false. */
  puff(from: { x: number; z: number; dir: OfficeFacing }, amount: number = OFFICE_PUFF_AMOUNT): boolean {
    const at = this.cellAt(from.x, from.z);
    if (at < 0 || !(amount > 0)) return false;
    const [dx, dz] = FACE[from.dir], k = this.hop(this.hop(at, dx, dz), dx, dz), bundle = this.bundles[this.comp[k]];
    this.emits.push({ k, dx, dz, c: hexRgb(OFFICE_SMOKE_COLOR), left: amount, rate: amount / OFFICE_PUFF_SECONDS, t: OFFICE_PUFF_SECONDS, secs: OFFICE_PUFF_SECONDS, push: 4, burst: 9, smoke: 1 });
    bundle.emits += 1;
    if (!bundle.live) { bundle.live = true; this.relist(); }
    return true;
  }

  /**
   * 방구 역류(v1.178.0): at 의 변기가 둘레(OFFICE_GULP.reach 칸, 같은 방)의 가스를 빨아들였다가, 배수관을 지나 out 에서 dx · dz 쪽으로 한꺼번에
   * 뿜는다. 양은 그대로 옮겨 간다. 둘 가운데 하나라도 바닥이 아니거나 빨아들일 가스가 없으면 false. done 은 뿜기 시작할 때 한 번 그 양을 알린다.
   */
  backflow(at: { x: number; z: number }, out: { x: number; z: number; dx: number; dz: number }, done?: (amount: number) => void): boolean {
    const k = this.cellAt(at.x, at.z), to = this.cellAt(out.x, out.z);
    if (k < 0 || to < 0 || !this.bundles[this.comp[k]].live || this.gulps.some((one) => one.k === k) || this.around(k) < OFFICE_GULP.least) return false;
    this.gulps.push({ k, to, dx: out.dx, dz: out.dz, t: 0, seen: 0, thin: 0, c: [0, 0, 0], smoke: this.bundles[this.comp[k]].smoke > 0.5 ? 1 : 0, done });
    return true;
  }

  /** 변기 둘레(OFFICE_GULP.reach, 같은 방)에 모여 있는 가스의 양. */
  private around(k: number): number {
    const { a, nx, nz, zone, bg } = this, reach = OFFICE_GULP.reach * OFFICE_GAS_CELLS, ci = k % nx, cj = (k - ci) / nx;
    let sum = 0;
    for (let j = Math.max(0, cj - reach); j <= Math.min(nz - 1, cj + reach); j++) for (let i = Math.max(0, ci - reach); i <= Math.min(nx - 1, ci + reach); i++) {
      const at = j * nx + i;
      if (zone[at] === zone[k] && Math.hypot(i - ci, j - cj) <= reach) sum += a[at] + bg[zone[k]];
    }
    return sum;
  }

  /** 빨아들이기와 뿜기 한 번. 당기기: 둘레의 가스를 한 걸음씩 구멍 쪽으로 옮기고, 그러면서 준 양을 색과 함께 모은다. */
  private drink(dt: number): void {
    const { a, r, g, b, tmp, nx, nz, zone, bg, zoneCells } = this, reach = OFFICE_GULP.reach * OFFICE_GAS_CELLS, step = OFFICE_GULP.speed * OFFICE_GAS_CELLS * dt;
    for (const gulp of this.gulps) {
      gulp.t += dt;
      if (gulp.t <= OFFICE_GULP.secs) {
        const ci = gulp.k % nx, cj = (gulp.k - ci) / nx, home = zone[gulp.k];
        const pull = (field: Float32Array): number => {
          tmp.set(field);
          let lost = 0;
          for (let j = Math.max(0, cj - reach); j <= Math.min(nz - 1, cj + reach); j++) for (let i = Math.max(0, ci - reach); i <= Math.min(nx - 1, ci + reach); i++) {
            const k = j * nx + i, far = Math.hypot(i - ci, j - cj);
            if (zone[k] !== home || far > reach) continue;
            let next = 0;
            if (far > 1.5) {
              // 한 칸 바깥쪽에서 온다. 닿는 곳의 끝 · 벽 너머에서는 오지 않는다.
              const fi = ci + Math.round((i - ci) * (1 + 1 / far)), fj = cj + Math.round((j - cj) * (1 + 1 / far));
              const from = fi >= 0 && fj >= 0 && fi < nx && fj < nz && Math.hypot(fi - ci, fj - cj) <= reach ? fj * nx + fi : -1;
              next = tmp[k] * (1 - step) + (from >= 0 && zone[from] === home ? tmp[from] : 0) * step;
            }
            lost += tmp[k] - next; field[k] = next;
          }
          return lost;
        };
        gulp.seen += pull(a); gulp.c[0] += pull(r); gulp.c[1] += pull(g); gulp.c[2] += pull(b);
        const thin = bg[home] * Math.min(1, dt * 1.6);
        bg[home] -= thin; gulp.thin += thin * zoneCells[home];
      } else if (gulp.t >= OFFICE_GULP.secs + OFFICE_GULP.pipe) {
        const amount = gulp.seen + gulp.thin, bundle = this.bundles[this.comp[gulp.to]];
        if (gulp.seen > 0.5) {
          const c = gulp.c.map((one) => Math.max(0, Math.min(1, one / gulp.seen))) as [number, number, number];
          this.emits.push({ k: gulp.to, dx: gulp.dx, dz: gulp.dz, c, left: amount, rate: amount / OFFICE_GULP.spew, t: OFFICE_GULP.spew, secs: OFFICE_GULP.spew, push: 30, burst: 90, smoke: gulp.smoke });
          bundle.emits += 1;
          if (!bundle.live) { bundle.live = true; this.relist(); }
          gulp.done?.(amount);
        }
        gulp.k = -1;
      }
    }
    this.gulps = this.gulps.filter((one) => one.k >= 0);
  }

  /**
   * 방구 점화(domain/officeFire.ts — v1.173.0)가 읽고 태우는 가스 칸. 배열은 복사하지 않고 그대로 준다 — 불은 a 를 읽기만 하고, 비우는 것은
   * burn(그 칸의 양과 색을 0 으로) 하나다. 담배 연기가 절반 넘는 묶음의 칸은 smoky 다(타지 않는다).
   */
  fireCells(): OfficeFireCells {
    const { a, r, g, b, comp, bundles } = this;
    return {
      nx: this.nx, nz: this.nz, x0: this.x0, z0: this.z0, a, nW: this.nW, nE: this.nE, nN: this.nN, nS: this.nS, room: this.room,
      burn: (k) => { a[k] = 0; r[k] = 0; g[k] = 0; b[k] = 0; },
      smoky: (k) => comp[k] >= 0 && bundles[comp[k]].smoke > 0.5,
    };
  }

  /** 뿜은 만큼 그 묶음에서 담배의 몫을 다시 셈한다. 있던 양은 앞 계산의 끝에 센 것(mean)과 바탕 농도다. */
  private blend(comp: number, give: number, smoke: 0 | 1): void {
    const bundle = this.bundles[comp];
    let held = bundle.fresh;
    for (let zone = 0; zone < this.zoneComp.length; zone++) if (this.zoneComp[zone] === comp) held += (this.mean[zone] + this.bg[zone]) * this.zoneCells[zone];
    bundle.smoke = (bundle.smoke * held + give * smoke) / (held + give);
    bundle.fresh += give;
  }

  /**
   * dt 초만큼 흐르게 한다. movers 는 지금 걸어 다니는 사람들의 자리(늘 같은 순서로) — 지나가며 공기를 휘젓는다.
   * 이번에 격자 계산을 몇 번 돌렸는지 돌려준다(0 이면 그림이 바뀌지 않았다).
   */
  tick(dt: number, movers: ReadonlyArray<{ x: number; z: number }> = []): number {
    if (!(dt > 0)) return 0;
    const prev = this.prev, vel: number[] = [], next: number[] = [];
    for (let i = 0; i < movers.length; i++) {
      const m = movers[i], known = prev.length > i * 2 + 1;
      vel.push(known ? (m.x - prev[i * 2]) / dt : 0, known ? (m.z - prev[i * 2 + 1]) / dt : 0);
      next.push(m.x, m.z);
    }
    this.prev = next; this.vel = vel; this.movers = movers;
    this.acc = Math.min(this.acc + dt, 0.1);
    let steps = 0;
    while (this.acc >= OFFICE_GAS_STEP) {
      this.acc -= OFFICE_GAS_STEP;
      if (this.gulps.length > 0) this.drink(OFFICE_GAS_STEP);
      if (this.count > 0) { this.step(OFFICE_GAS_STEP); steps += 1; }
    }
    this.settle(dt);
    if (this.count > 0 && !this.reduce) this.time += dt;
    return steps;
  }

  /**
   * 격자 계산을 멈춘 뒤에 남은 바탕 농도를 seconds 만큼 옅게 한다: 천천히, 열어 두었으면 빠르게. tick 이 스스로 부른다.
   * 반복 그리기가 쉬던 동안(tick 을 부르지 못한 시간)은 깨어났을 때 그 시간만큼 따로 불러 채운다.
   */
  settle(seconds: number): void {
    if (!(seconds > 0)) return;
    for (let zone = 0; zone < this.bg.length; zone++) {
      if (this.bg[zone] <= 0) continue;
      // 그 조각과 공기가 통하는 묶음에 열린 곳이 있어야 빨리 빠진다(같은 방이라도 끊긴 건너편의 창문은 소용없다).
      const bundle = this.bundles[this.zoneComp[zone]];
      this.bg[zone] *= Math.exp(-seconds / OFFICE_GAS_FADE_SECONDS - seconds * OFFICE_VENT_FLOW * bundle.open / bundle.cells - seconds * OFFICE_SKY_FLOW * bundle.sky);
      // 격자가 도는 동안에는 옅은 칸에서 넘어온 양이 조금씩 쌓이는 중이라 버리지 않는다.
      if (this.bg[zone] < BG_FLOOR && !bundle.live) this.bg[zone] = 0;
    }
  }

  /** 격자 계산 한 번(1/30초). 살아 있는 묶음의 칸만 돈다. */
  step(dt: number = OFFICE_GAS_STEP): void {
    const count = this.count;
    if (!count) return;
    const { u, v, a, r, g, b, tmp, nW, nE, nN, nS, comp, cells, bundles, reduce } = this;
    const R = OFFICE_GAS_CELLS;

    // 1) 뿜기: 처음에 세게, 점점 약하게. 3×3 칸에 나눠 담는다(막힌 쪽의 몫은 제자리에 담긴다).
    for (let e = this.emits.length - 1; e >= 0; e--) {
      const emit = this.emits[e], jet = emit.push + emit.burst * Math.max(0, emit.t / emit.secs);
      const give = Math.min(emit.left, emit.rate * dt), amt = give / 9;
      if (give > 0) this.blend(comp[emit.k], give, emit.smoke);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const k = this.hop(this.hop(emit.k, di, 0), 0, dj);
        a[k] += amt; r[k] += amt * emit.c[0]; g[k] += amt * emit.c[1]; b[k] += amt * emit.c[2];
        if (!reduce) { u[k] += (emit.dx * jet - u[k]) * 0.7; v[k] += (emit.dz * jet - v[k]) * 0.7; }
      }
      emit.left -= give; emit.t -= dt;
      if (emit.left <= 1e-9) { bundles[comp[emit.k]].emits -= 1; this.emits.splice(e, 1); }
    }

    if (!reduce) {
      // 2) 걷는 사람이 공기를 휘젓는다(가만히 있거나, 순간이동처럼 너무 빠른 것은 세지 않는다).
      for (let m = 0; m < this.movers.length; m++) {
        const sx = this.vel[m * 2], sz = this.vel[m * 2 + 1], speed = sx * sx + sz * sz;
        if (!(speed >= 0.25 && speed <= 900)) continue;
        const at = this.cellAt(this.movers[m].x, this.movers[m].z);
        if (at < 0 || !bundles[comp[at]].live) continue;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const k = this.hop(this.hop(at, di, 0), 0, dj);
          u[k] += (sx * R * 0.8 - u[k]) * 0.5; v[k] += (sz * R * 0.8 - v[k]) * 0.5;
        }
      }
      // 3) 공기: 스스로 실려 가고, 서서히 잦아들고, 새지 않게 고른다.
      this.u0.set(u); this.v0.set(v);
      this.advect(u, this.u0, this.u0, this.v0, dt); this.advect(v, this.v0, this.u0, this.v0, dt);
      const damp = Math.exp(-1.1 * dt);
      for (let n = 0; n < count; n++) {
        const k = cells[n];
        // 아주 작아진 값은 0 으로 접는다(한없이 작은 수의 계산은 느리다).
        let s = u[k] * damp; u[k] = s < 1e-4 && s > -1e-4 ? 0 : s;
        s = v[k] * damp; v[k] = s < 1e-4 && s > -1e-4 ? 0 : s;
      }
      this.project();
    }

    // 4) 가스: 흐름에 실려 가고, 조금씩 번지고, 옅어진다. 닫혀 있으면 아주 천천히, 열려 있으면 빠르게 빠진다.
    //    실어 나르는 계산은 양을 정확히 지키지 못한다(조금 늘거나 준다) — 묶음마다 앞뒤의 합을 재서 앞의 합에 맞춘다.
    //    그래서 가스의 양은 뿜을 때만 늘고, 그 밖에는 줄기만 한다.
    const before = this.bundleA, after = this.bundleB, keep = this.keep, fields = [a, r, g, b];
    before.fill(0); after.fill(0);
    if (!reduce) {
      for (let n = 0; n < count; n++) { const k = cells[n]; before[comp[k]] += a[k]; }
      for (const f of fields) { tmp.set(f); this.advect(f, tmp, u, v, dt); }
      for (let n = 0; n < count; n++) { const k = cells[n]; after[comp[k]] += a[k]; }
    }
    for (let c = 0; c < bundles.length; c++) {
      const bundle = bundles[c];
      keep[c] = Math.exp(-dt / OFFICE_GAS_FADE_SECONDS - dt * OFFICE_VENT_FLOW * bundle.open / bundle.cells - dt * OFFICE_SKY_FLOW * bundle.sky) * (after[c] > 0 ? Math.min(1.5, before[c] / after[c]) : 1);
    }
    const spread = 0.8 * dt;
    for (const f of fields) {
      tmp.set(f);
      for (let n = 0; n < count; n++) {
        const k = cells[n], s = tmp[k];
        f[k] = (s + spread * (tmp[nW[k]] + tmp[nE[k]] + tmp[nN[k]] + tmp[nS[k]] - 4 * s)) * keep[comp[k]];
      }
    }
    // 열린 칸에 닿은 가스는 밖으로 나간다.
    for (const vent of this.ventList) {
      if (!vent.open || !bundles[vent.comp].live) continue;
      for (const k of vent.cells) {
        const outward = vent.bit === OUT_N ? -v[k] : vent.bit === OUT_S ? v[k] : vent.bit === OUT_W ? -u[k] : u[k];
        const stay = Math.max(0, 1 - Math.max(0, outward) * dt - 3 * dt);
        a[k] *= stay; r[k] *= stay; g[k] *= stay; b[k] *= stay;
      }
    }

    // 5) 조각마다의 합과 화면에 쓸 그림.
    const pixels = this.pixels, zone = this.zone, zoneSum = this.zoneSum, zoneCells = this.zoneCells, peak = before;
    zoneSum.fill(0); peak.fill(0);
    for (let n = 0; n < count; n++) {
      const k = cells[n], amount = a[k], o = k * 4;
      if (amount < DUST) {
        // 너무 옅어 그리지 않는 칸은 비우되, 그 양은 버리지 않고 방의 바탕 농도로 넘긴다(공기 단계에는 계속 잡힌다).
        if (amount > 0) this.bg[zone[k]] += amount / zoneCells[zone[k]];
        a[k] = 0; r[k] = 0; g[k] = 0; b[k] = 0; pixels[o] = 0; pixels[o + 1] = 0; pixels[o + 2] = 0; pixels[o + 3] = 0;
        continue;
      }
      zoneSum[zone[k]] += amount;
      if (amount > peak[comp[k]]) peak[comp[k]] = amount;
      // 옅은 쪽을 더 잘게 나누려고 제곱근으로 담는다.
      const shade = Math.sqrt(amount > 1 ? 1 : amount), scale = shade * 255 / amount;
      pixels[o] = Math.min(255, r[k] * scale); pixels[o + 1] = Math.min(255, g[k] * scale); pixels[o + 2] = Math.min(255, b[k] * scale); pixels[o + 3] = shade * 255;
    }

    // 6) 보일 만큼 짙은 곳이 없는 묶음은 격자 계산을 멈추고, 남은 양을 방마다 '바탕 농도' 숫자 하나로 넘긴다.
    let stopped = false;
    for (let c = 0; c < bundles.length; c++) {
      const bundle = bundles[c];
      if (bundle.live && bundle.emits <= 0 && peak[c] < OFFICE_GAS_VISIBLE_AT) { bundle.live = false; stopped = true; }
    }
    if (stopped) {
      for (let n = 0; n < count; n++) {
        const k = cells[n];
        if (bundles[comp[k]].live) continue;
        if (a[k] > 0) { this.bg[zone[k]] += a[k] / zoneCells[zone[k]]; zoneSum[zone[k]] -= a[k]; }
        a[k] = 0; r[k] = 0; g[k] = 0; b[k] = 0; u[k] = 0; v[k] = 0;
        const o = k * 4;
        pixels[o] = 0; pixels[o + 1] = 0; pixels[o + 2] = 0; pixels[o + 3] = 0;
      }
      this.relist();
    }
    for (let i = 0; i < zoneSum.length; i++) this.mean[i] = zoneCells[i] > 0 ? Math.max(0, zoneSum[i]) / zoneCells[i] : 0;
    for (const bundle of bundles) bundle.fresh = 0;
    this.rev += 1;
  }

  /**
   * src 에 든 값을 흐름(au, av)을 거슬러 올라간 자리에서 읽어 와 dst 에 적는다 — 값이 흐름에 '실려 가는' 계산이다.
   * 거슬러 올라가는 거리는 한 칸까지이고, 읽는 칸은 이웃 칸 번호표로만 찾는다(벽 너머의 값은 읽지 않는다).
   */
  private advect(dst: Float32Array, src: Float32Array, au: Float32Array, av: Float32Array, dt: number): void {
    const { nW, nE, nN, nS, cells } = this;
    for (let n = 0; n < this.count; n++) {
      const k = cells[n];
      let dx = -au[k] * dt, dz = -av[k] * dt;
      dx = dx < -1 ? -1 : dx > 1 ? 1 : dx; dz = dz < -1 ? -1 : dz > 1 ? 1 : dz;
      const kx = dx < 0 ? nW[k] : nE[k], kz = dz < 0 ? nN[k] : nS[k], kxz = dz < 0 ? nN[kx] : nS[kx];
      const fx = dx < 0 ? -dx : dx, fz = dz < 0 ? -dz : dz;
      dst[k] = (src[k] * (1 - fx) + src[kx] * fx) * (1 - fz) + (src[kz] * (1 - fx) + src[kxz] * fx) * fz;
    }
  }

  /**
   * 공기가 한곳에 몰리거나 비지 않게 속도를 고른다. 이 단계 덕분에 가스가 소용돌이치며 퍼진다.
   * 열린 환기구 칸에는 '여기로 빠져나간다'(want < 0)가 걸려 있어, 그 묶음의 공기가 그쪽으로 끌려간다.
   */
  private project(): void {
    const { u, v, p, div, want, out, nW, nE, nN, nS, comp, cells, bundles } = this, count = this.count, sums = this.bundleA;
    sums.fill(0);
    for (let n = 0; n < count; n++) {
      const k = cells[n], value = 0.5 * (u[nE[k]] - u[nW[k]] + v[nS[k]] - v[nN[k]]) - want[k];
      div[k] = value; sums[comp[k]] += value; p[k] = 0;
    }
    for (let c = 0; c < bundles.length; c++) sums[c] /= bundles[c].cells;
    for (let n = 0; n < count; n++) { const k = cells[n]; div[k] -= sums[comp[k]]; }
    for (let it = 0; it < 20; it++) for (let n = 0; n < count; n++) {
      const k = cells[n];
      p[k] = (p[nW[k]] + p[nE[k]] + p[nN[k]] + p[nS[k]] - div[k]) * 0.25;
    }
    for (let n = 0; n < count; n++) {
      const k = cells[n];
      let su = u[k] - 0.5 * (p[nE[k]] - p[nW[k]]), sv = v[k] - 0.5 * (p[nS[k]] - p[nN[k]]);
      // 벽으로는 못 나간다(열린 환기구 칸의 바깥쪽만 빼고).
      const open = out[k];
      if (su < 0 ? nW[k] === k && !(open & OUT_W) : nE[k] === k && !(open & OUT_E)) su = 0;
      if (sv < 0 ? nN[k] === k && !(open & OUT_N) : nS[k] === k && !(open & OUT_S)) sv = 0;
      u[k] = su; v[k] = sv;
    }
  }

  /** 방(번호)의 공기: 격자에 있는 가스의 평균 + 바탕 농도. 방이 끊겨 조각이 여럿이면 넓이로 고르게 본 값이다. */
  airOfRoom(room: number): number {
    const cells = this.roomCellsOf(room);
    return cells > 0 ? this.roomTotal(room) / cells : 0;
  }

  private roomCellsOf(room: number): number {
    let cells = 0;
    for (let zone = 0; zone < this.zoneRoom.length; zone++) if (this.zoneRoom[zone] === room) cells += this.zoneCells[zone];
    return cells;
  }

  airOfRoomId(id: string): number {
    return this.airOfRoom(this.roomIds.indexOf(id));
  }

  /** 그 자리(칸, 소수)가 든 방의 공기. 바닥이 아니면 맑은 공기다. */
  airAt(x: number, z: number): OfficeAir {
    const k = this.cellAt(x, z);
    if (k < 0) return CLEAN_AIR;
    const zone = this.zone[k], air = this.mean[zone] + this.bg[zone], bundle = this.bundles[this.comp[k]];
    const at: OfficeAir = {
      air, level: officeAirLevel(air), pct: Math.round(Math.min(100, air / OFFICE_AIR_AT[2] * 100)),
      venting: bundle.open > 0 || bundle.sky > 0, ventable: bundle.vents > 0,
      haze: Math.round(Math.min(OFFICE_HAZE_MAX, Math.max(0, (air - 0.03) * 5)) * 100) / 100,
    };
    if (bundle.sky > 0) at.outdoor = true;
    if (bundle.smoke > 0.5 && air > 0) at.smoky = true;
    return at;
  }

  /** 그 자리의 가스 농도(격자에 있는 것만). */
  densityAt(x: number, z: number): number {
    const k = this.cellAt(x, z);
    return k < 0 ? 0 : this.a[k];
  }

  /** 방(번호)에 있는 가스의 양(바탕 농도로 넘긴 것 포함). */
  roomTotal(room: number): number {
    let sum = 0;
    for (let zone = 0; zone < this.zoneRoom.length; zone++) if (this.zoneRoom[zone] === room) sum += (this.mean[zone] + this.bg[zone]) * this.zoneCells[zone];
    return sum;
  }

  /** 사무실 전체에 있는 가스의 양(바탕 농도로 넘긴 것 포함, 아직 뿜지 않은 것은 빼고). */
  total(): number {
    let sum = 0;
    for (let n = 0; n < this.count; n++) sum += this.a[this.cells[n]];
    for (let zone = 0; zone < this.bg.length; zone++) sum += this.bg[zone] * this.zoneCells[zone];
    return sum;
  }
}
