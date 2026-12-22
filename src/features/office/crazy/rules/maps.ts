/**
 * 맵 셋과 시작 자리. 위 여섯 줄과 가운데 줄만 적고 아래는 180도 돌려 만든다 — 어느 자리에서 시작해도 유불리가 없다(설계 §5.1).
 * '.' 빈 칸 · 'b' 상자 · 'd' 서랍장(밀림) · 'X' 캐비닛 · 'P' 화분(둘 다 막힌 것 — 그림만 다르다).
 */
import { BLOCK, CRAZY_H } from './types.ts';
import type { CrazyMapId } from './types.ts';

export interface CrazyMapInfo {
  name: string;
  hint: string;
  blocks: readonly number[];
  /** 막힌 것 가운데 화분으로 그릴 칸. */
  plants: readonly boolean[];
}

const KINDS: Readonly<Record<string, number>> = { '.': BLOCK.none, b: BLOCK.box, d: BLOCK.drawer, X: BLOCK.wall, P: BLOCK.wall };

function build(name: string, hint: string, top: readonly string[]): CrazyMapInfo {
  const half = (CRAZY_H - 1) / 2;
  const turned = top.slice(0, half).reverse().map((row) => [...row].reverse().join(''));
  const cells = [...[...top, ...turned].join('')];
  return { name, hint, blocks: cells.map((c) => KINDS[c]), plants: cells.map((c) => c === 'P') };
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
};

/** 개인전의 시작 자리. 앞에서부터 사람 수만큼 쓴다(둘이면 마주 보는 모서리). */
export const CRAZY_SPAWNS: readonly (readonly [number, number])[] = [[0, 0], [14, 12], [14, 0], [0, 12], [0, 6], [14, 6], [7, 0], [7, 12]];

/** 팀전의 시작 자리: 왼쪽 편과 오른쪽 편(서로 180도). */
export const CRAZY_TEAM_SPAWNS: readonly (readonly (readonly [number, number])[])[] = [
  [[0, 0], [0, 12], [0, 6], [7, 0]],
  [[14, 12], [14, 0], [14, 6], [7, 12]],
];

/** 위쪽 벽의 창문 다섯이 놓인 세로줄. 진 사람이 여기서 방구를 뀌어 넣는다(설계 §5.10). */
export const CRAZY_WINDOWS: readonly number[] = [1, 4, 7, 10, 13];
