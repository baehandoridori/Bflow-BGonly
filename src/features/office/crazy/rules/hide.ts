/** 누가 무엇을 볼 수 있는지: 덤불에 숨은 사람 · 풍선 · 껍질과 소리 없는 방귀. 화면(render/CrazyBoard.ts)과 연습 상대가 같은 답을 쓴다. */
import { CRAZY_MAPS } from './maps.ts';
import { CRAZY_FIXED } from './tune.ts';
import { FLOOR, cellOf } from './types.ts';
import type { CrazyBalloon, CrazyMatch, CrazyPlayer } from './types.ts';

const bushy = (match: CrazyMatch, x: number, z: number): boolean => CRAZY_MAPS[match.map].floor[cellOf(Math.round(x), Math.round(z))] === FLOOR.bush;

/** 우리 편이거나 바로 곁에 있어서 숨은 것도 보이는지. */
function close(match: CrazyMatch, seat: number, owner: number, x: number, z: number): boolean {
  const eye = match.players[seat];
  return match.players[owner].team === eye.team || Math.max(Math.abs(eye.x - x), Math.abs(eye.z - z)) <= CRAZY_FIXED.near;
}

/** 그 사람이 덤불 속에 숨어 있는지. 방울에 갇히면 떠올라서 숨지 못한다. */
export const hiding = (match: CrazyMatch, p: CrazyPlayer): boolean => p.state === 'on' && bushy(match, p.x, p.z);

export const seesPerson = (match: CrazyMatch, seat: number, p: CrazyPlayer): boolean => !hiding(match, p) || close(match, seat, p.seat, p.x, p.z);

/** 풍선이 보이는지. 껍질도 같은 셈으로 본다. */
export const seesBalloon = (match: CrazyMatch, seat: number, b: Pick<CrazyBalloon, 'x' | 'z' | 'owner' | 'hush'>): boolean =>
  (!b.hush && !bushy(match, b.x, b.z)) || close(match, seat, b.owner, b.x, b.z);
