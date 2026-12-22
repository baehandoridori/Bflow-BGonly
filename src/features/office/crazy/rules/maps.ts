/**
 * 맵과 시작 자리. 위쪽 줄들과 가운데 줄만 적고 아래는 180도 돌려 만든다 — 어느 자리에서 시작해도 유불리가 없다(설계 §5.1).
 * 줄에 '|' 가 있으면 왼쪽만 적은 것이다: 그 뒤의 한 칸이 가운데이고 오른쪽은 거울처럼 이어진다.
 * '.' 빈 칸 · 'b' 상자 · 'd' 서랍장(밀림) · 'X' 캐비닛 · 'P' 화분(둘 다 막힌 것 — 그림만 다르다).
 */
import { BLOCK, CRAZY_CELLS, cellOf } from './types.ts';
import type { CrazyMapId, CrazySize } from './types.ts';

type Spot = readonly [number, number];

export interface CrazyMapInfo extends CrazySize {
  name: string;
  hint: string;
  /** 칸마다의 블록(CRAZY_CELLS 칸). 맵 바깥은 모두 막힌 칸이다. */
  blocks: readonly number[];
  /** 막힌 것 가운데 화분으로 그릴 칸. */
  plants: readonly boolean[];
  /** 개인전의 시작 자리. 앞에서부터 사람 수만큼 쓴다(둘이면 마주 보는 모서리). */
  spawns: readonly Spot[];
  /** 팀전의 시작 자리: 왼쪽 편과 오른쪽 편(서로 180도). */
  teams: readonly (readonly Spot[])[];
  /** 위쪽 벽의 창문 다섯이 놓인 세로줄. 진 사람이 여기서 방구를 뀌어 넣는다(설계 §5.10). */
  windows: readonly number[];
}

const KINDS: Readonly<Record<string, number>> = { '.': BLOCK.none, b: BLOCK.box, d: BLOCK.drawer, X: BLOCK.wall, P: BLOCK.wall };

const flipped = (row: string): string => [...row].reverse().join('');
const whole = (row: string): string => { const [left, mid] = row.split('|'); return mid === undefined ? row : left + mid + flipped(left); };

function build(name: string, hint: string, top: readonly string[]): CrazyMapInfo {
  const half = top.map(whole), rows = [...half, ...half.slice(0, -1).reverse().map(flipped)];
  const w = rows[0].length, h = rows.length, right = w - 1, low = h - 1, cx = right / 2, cz = low / 2, gap = Math.floor((cx - 1) / 2);
  const blocks = new Array<number>(CRAZY_CELLS).fill(BLOCK.wall), plants = new Array<boolean>(CRAZY_CELLS).fill(false);
  rows.forEach((row, z) => [...row].forEach((c, x) => { blocks[cellOf(x, z)] = KINDS[c]; plants[cellOf(x, z)] = c === 'P'; }));
  return {
    name, hint, w, h, blocks, plants,
    spawns: [[0, 0], [right, low], [right, 0], [0, low], [0, cz], [right, cz], [cx, 0], [cx, low]],
    teams: [[[0, 0], [0, low], [0, cz], [cx, 0]], [[right, low], [right, 0], [right, cz], [cx, low]]],
    windows: [-2, -1, 0, 1, 2].map((i) => cx + i * gap),
  };
}

export const CRAZY_MAPS: Readonly<Record<CrazyMapId, CrazyMapInfo>> = {
  office: build('사무실', '골고루 섞인 기본 맵', [
    '..bdbb...bbdb..',
    '.XbXbXb.bXbXbX.',
    'bb.bdb.b.bdb.bb',
    'bXbX.XbXbX.XbXb',
    '.bdbb.....bbdb.',
    '.X.Xb.....bX.X.',
    '..bd.......db..',
  ]),
  store: build('창고', '상자가 빽빽하고 미는 상자가 많아요', [
    '..bbdb...bdbb..',
    '.bdbXbb.bbXbdb.',
    'bdbbbdb.bdbbbdb',
    'bbXbdbXbXbdbXbb',
    'dbbdb.....bdbbd',
    '.bbXb.....bXbb.',
    '..db.......bd..',
  ]),
  terrace: build('테라스', '트여 있고 화분이 많아요', [
    '...b.b...b.b...',
    '.P.b.P...P.b.P.',
    '..b...b.b...b..',
    'b..P.b...b.P..b',
    '.b...d...d...b.',
    '..b.P.....P.b..',
    '...d.......d...',
  ]),
  ship: build('해적선', '구르는 술통이 잔뜩 실려 있어요', [
    '..bbdb.b.|.',
    '.Xdb.bXd.|.',
    'bdb.XbdbX|b',
    'b.dbdb.bd|b',
    'dXb.bXdb.|d',
    '.bdbd.bX.|.',
    '..X.bdb.d|b',
    '...bX.d.b|.',
  ]),
  roof: build('옥상 파티', '두 배로 넓은 판. 여럿이 할 때 좋아요', [
    '..b.bb.b.b.|.',
    '.X.bX.bP.X.|.',
    'b.b..b..b.b|b',
    'bX.P.bX.b.P|.',
    '.b.b.d..b.b|b',
    'b.X.bX.P.bX|.',
    '.b..b..b.d.|b',
    '.P.bX.bX.b.|.',
    '...b..d..b.|.',
  ]),
};
