/**
 * 맵과 시작 자리. 위쪽 줄들과 가운데 줄만 적고 아래는 180도 돌려 만든다 — 어느 자리에서 시작해도 유불리가 없다(설계 §5.1).
 * 줄에 '|' 가 있으면 왼쪽만 적은 것이다: 그 뒤의 한 칸이 가운데이고 오른쪽은 거울처럼 이어진다.
 * 블록: '.' 빈 칸 · 'b' 부서지는 것 · 'd' 부서지고 밀리는 것 · 'X' · 'P' 막힌 것(그림만 다르다) · 'S' 여러 칸짜리 가게(막힌 것) · '#' 철조망.
 * 바닥: '~' 덤불 · '^' 'v' '<' '>' 벨트 · 'O' 변기 · '*' 보물칸. 모두 걸어 다닐 수 있는 칸이다.
 */
import { BLOCK, CRAZY_CELLS, FLOOR, cellOf } from './types.ts';
import type { CrazyMapId, CrazySize } from './types.ts';

type Spot = readonly [number, number];
export interface CrazyShop extends CrazySize { x: number; z: number }

export interface CrazyMapInfo extends CrazySize {
  name: string;
  /** 방의 맵 고르기에 쓰는 짧은 이름. */
  short: string;
  hint: string;
  /** 칸마다의 블록(CRAZY_CELLS 칸). 맵 바깥은 모두 막힌 칸이다. */
  blocks: readonly number[];
  /** 막힌 것 가운데 둘째 그림(화분 · 파란 지붕 집 …)으로 그릴 칸. */
  second: readonly boolean[];
  /** 칸마다의 바닥(FLOOR). */
  floor: readonly number[];
  /** 여러 칸짜리 가게가 선 자리. 칸마다는 막힌 것이고, 그림만 한 채로 그린다. */
  shops: readonly CrazyShop[];
  /** 변기의 칸: 시계 방향 차례. */
  toilets: readonly number[];
  /** 보물칸. 없으면 -1. */
  treasure: number;
  /** 시작 자리 여덟. 개인전은 앞에서부터 사람 수만큼(둘이면 마주 보는 모서리), 팀전은 자기 편(CRAZY_SIDES)의 앞에서부터 쓴다. */
  spawns: readonly Spot[];
  /** 위쪽 벽의 창문 다섯이 놓인 세로줄. 진 사람이 여기서 방구를 뀌어 넣는다(설계 §5.10). */
  windows: readonly number[];
}

/** 시작 자리 여덟의 편: 왼쪽 위의 넷이 0, 그것을 180도 돌린 넷이 1. 앞에서부터 몇 명이 서도 두 편의 수가 하나까지만 벌어진다. */
export const CRAZY_SIDES: readonly (0 | 1)[] = [0, 1, 1, 0, 0, 1, 0, 1];

const BLOCKS: Readonly<Record<string, number>> = { b: BLOCK.box, d: BLOCK.drawer, X: BLOCK.wall, P: BLOCK.wall, S: BLOCK.wall, '#': BLOCK.fence };
const FLOORS: Readonly<Record<string, number>> = { '^': FLOOR.up, v: FLOOR.down, '<': FLOOR.left, '>': FLOOR.right, '~': FLOOR.bush, O: FLOOR.toilet, '*': FLOOR.treasure };
/** 180도 돌리거나 거울에 비추면 벨트의 방향도 바뀐다. */
const TURNED: Readonly<Record<string, string>> = { '^': 'v', v: '^', '<': '>', '>': '<' }, MIRRORED: Readonly<Record<string, string>> = { '<': '>', '>': '<' };

const flipped = (row: string, swap: Readonly<Record<string, string>>): string => [...row].reverse().map((c) => swap[c] ?? c).join('');
const whole = (row: string): string => { const [left, mid] = row.split('|'); return mid === undefined ? row : left + mid + flipped(left, MIRRORED); };

/** 시계 방향으로 다음 변기의 칸. */
export const nextToilet = (toilets: readonly number[], cell: number): number => toilets[(toilets.indexOf(cell) + 1) % toilets.length];

function build(name: string, short: string, hint: string, top: readonly string[]): CrazyMapInfo {
  const half = top.map(whole), rows = [...half, ...half.slice(0, -1).reverse().map((row) => flipped(row, TURNED))];
  const w = rows[0].length, h = rows.length, right = w - 1, low = h - 1, cx = right / 2, cz = low / 2, gap = Math.floor((cx - 1) / 2);
  const blocks = new Array<number>(CRAZY_CELLS).fill(BLOCK.wall), second = new Array<boolean>(CRAZY_CELLS).fill(false), floor = new Array<number>(CRAZY_CELLS).fill(FLOOR.none);
  const above: number[] = [], below: number[] = [], shops: CrazyShop[] = [], shop = (x: number, z: number) => rows[z]?.[x] === 'S';
  rows.forEach((row, z) => [...row].forEach((c, x) => {
    const cell = cellOf(x, z);
    blocks[cell] = BLOCKS[c] ?? BLOCK.none; second[cell] = c === 'P'; floor[cell] = FLOORS[c] ?? FLOOR.none;
    if (c === 'O') { if (z < cz) above.push(cell); else below.unshift(cell); }
    if (c === 'S' && !shop(x - 1, z) && !shop(x, z - 1)) {
      let wide = 1, deep = 1;
      while (shop(x + wide, z)) wide++;
      while (shop(x, z + deep)) deep++;
      shops.push({ x, z, w: wide, h: deep });
    }
  }));
  const spawns: readonly Spot[] = [[0, 0], [right, low], [right, 0], [0, low], [0, cz], [right, cz], [cx, 0], [cx, low]];
  return {
    name, short, hint, w, h, blocks, second, floor, shops, toilets: [...above, ...below], treasure: floor.indexOf(FLOOR.treasure),
    spawns, windows: [-2, -1, 0, 1, 2].map((i) => cx + i * gap),
  };
}

export const CRAZY_MAPS: Readonly<Record<CrazyMapId, CrazyMapInfo>> = {
  office: build('사무실', '사무실', '골고루 섞인 기본 맵', [
    '..bdbb...bbdb..',
    '.XbXbXb.bXbXbX.',
    'bb.bdb.b.bdb.bb',
    'bXbX.XbXbX.XbXb',
    '.bdbb.....bbdb.',
    '.X.Xb.....bX.X.',
    '..bd.......db..',
  ]),
  store: build('창고', '창고', '상자가 빽빽하고 미는 상자가 많아요', [
    '..bbdb...bdbb..',
    '.bdbXbb.bbXbdb.',
    'bdbbbdb.bdbbbdb',
    'bbXbdbXbXbdbXbb',
    'dbbdb.....bdbbd',
    '.bbXb.....bXbb.',
    '..db.......bd..',
  ]),
  terrace: build('테라스', '테라스', '상자가 듬성듬성하고 화분이 많아요', [
    '..b.b.....b.b..',
    '.P.bP.b.b.Pb.P.',
    '..bb..b.b..bb..',
    'bb.P.b.b.b.P.bb',
    '.b.b.d...d.b.b.',
    '..P.b.b.b.b.P..',
    '..bd.......db..',
  ]),
  town: build('서교동 골목', '서교동', '사거리에서 금방 마주치고, 덤불에 들어가면 안 보여요', [
    '..bbXb.b.|.',
    '.XbPb~Xb.|.',
    'bb.b.bb~.|.',
    'bPbX.XbPb|.',
    '~b.bb.b.b|.',
    '.Xb~XbXb.|d',
    '..b.b.~b.|.',
    '....d..b.|.',
  ]),
  belt: build('택배 물류센터', '물류센터', '바닥의 벨트가 사람도 풍선도 실어 날라요', [
    '..bbXb.b...b.bXbb..',
    '.Xb.bbXb...bXbb.bX.',
    'b.bdb.bb.b.bb.bdb.b',
    'b.b>>>>>>>>>>>>vb.b',
    'bXb^b.bXb.bXb.bvbXb',
    '.b.^.XbdbXbdbX.v.b.',
    '.Xb^b.b.b.b.b.bvbX.',
    '..b^.Xb..X..bX.vb..',
  ]),
  toilet: build('화장실', '화장실', '변기에 들어가면 다음 변기에서 솟아나요', [
    '..b..Xb.|.',
    '.XbObbXb|.',
    'b.b.b.b.|b',
    'bXb.bXbX|.',
    '.bdb.b.b|b',
    '.X.XbXbX|.',
    '...b.b.d|.',
  ]),
  ship: build('해적선', '해적선', '술통이 빽빽해요. 한가운데 보물은 해적 명훈카와', [
    '..bbdb.b.|.',
    '.Xdb.bXd.|.',
    'bdb.XbdbX|b',
    'b.dbdb.bd|b',
    'dXb.bXdb.|d',
    '.bdbd.bX.|.',
    '..X.bdb.d|b',
    '...bX.d.b|*',
  ]),
  camp: build('뒷산 캠핑장', '캠핑장', '절반이 덤불이에요. 누가 숨었는지 잎만 흔들려요', [
    '..b~~b.b.|.',
    '.P~~bX~~.|.',
    'b~~b~~b~b|~',
    '~~bXb~~P~|b',
    'b~b~~b~~b|~',
    '~X~bP~bX~|~',
    '..~~b~~~b|.',
    '...~~Xb~.|~',
  ]),
  roof: build('옥상 파티', '옥상', '두 배로 넓은 판. 여럿이 할 때 좋아요', [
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
  drill: build('예비군 훈련장', '훈련장', '넓은 벌판을 철조망이 갈라요. 방귀는 철조망을 지나가요', [
    '..bb..~b.....b.X.bb..',
    '.Xb.~X..b...~.bb..bX.',
    'b...bb..P....dX...b.b',
    '..bX...b..#.b..bP..b.',
    'bb...d.X..#..b...X.bb',
    '.X.b..b...#..Xb.b..X.',
    '...bX~.b..#.b..~b....',
    '....d...........d....',
  ]),
  road: build('출근길', '출근길', '공사 중인 두 동네 사이의 찻길에서 만나요. 택시는 밀 수 있어요', [
    '..bb.b...|.',
    '.XbXbXbP.|d',
    'b.bbb.b..|.',
    'bXbXbXbP.|b',
    '.bb.bb.Pb|.',
    'bXbXbXbP.|d',
    '..bbb.bP.|.',
    '.Xb.b.b..|.',
  ]),
  beach: build('워크숍 바닷가', '바닷가', '모래성이 빽빽하고 바위가 바둑판처럼 서 있어요', [
    '..b.bbb.|.',
    '.XbXbXbX|.',
    'bbb.bb.b|b',
    'bXbPbXbX|b',
    'b.bbdb.b|d',
    'bXbXbXbP|b',
    '..bb.bb.|.',
    '.XbXdXbX|.',
  ]),
  chicken: build('원조 통닭 골목', '통닭 골목', '원조와 진짜 원조가 마주 보고, 튀김 상자가 산처럼 쌓였어요', [
    '..b.bb.b...bbbbbb..',
    '.Pbb.bb..d.bXbbXbb.',
    'b.SSSSSb...bbbbbbbb',
    'bbSSSSS.b..bbbXbbXb',
    '.bSSSSSb..bbbbbbbbb',
    'bP.b.b.P.d.PbbbbbXb',
    '....b.......d..b...',
    '..d..b.......b..d..',
  ]),
};
