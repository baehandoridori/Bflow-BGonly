/**
 * 규칙의 지문: 규칙의 숫자 · 맵과, 정해진 키로 맵마다 판을 잠깐씩 돌려 본 결과를 뭉친 것. 규칙이 조금이라도 다른 앱이면 달라지므로, 사람이 번호를 올리는
 * 것을 잊어도 다른 버전끼리 한 판을 하지 못한다(같은 키로도 판이 갈린다). 한 번에 0.1초쯤 걸려 처음 물을 때 한 번만 잰다.
 */
import { nextRandom } from '../../../playground/arcade/games/prng.ts';
import { createCrazyMatch } from '../rules/create.ts';
import { CRAZY_MAPS, CRAZY_SIDES } from '../rules/maps.ts';
import { stepCrazy } from '../rules/step.ts';
import { CRAZY_BOSS, CRAZY_FIXED, CRAZY_ITEM_WEIGHTS, CRAZY_TUNE } from '../rules/tune.ts';
import type { CrazyKit, CrazyMapId, CrazyMode } from '../rules/types.ts';
import { crazyMark, unpackInput } from './crazyWire.ts';

const MODES: readonly CrazyMode[] = ['solo', 'team', 'boss'], KITS: readonly CrazyKit[] = ['none', 'spray', 'mask', 'poop', 'sande'];
/** 맵 하나마다 돌리는 틱. 재우기는 거대 명훈카와가 두어 번 뛸 때까지다. */
const TICKS = 260, BOSS_TICKS = 620;

let known = '';

export function crazyRulesMark(): string {
  if (known) return known;
  const marks = (Object.keys(CRAZY_MAPS) as CrazyMapId[]).map((map, i) => {
    // 풍선이 빨리 터지고 방귀가 일찍 조여 오게 해, 짧은 동안에 여러 규칙을 지나가게 한다.
    const match = createCrazyMatch({
      seed: 1000 + i, mode: MODES[i % 3], map, tune: { ...CRAZY_TUNE, fuse: 0.6, trap: 0.6, lost: 0.5, poopFrom: 0, closeAt: 2, closeGap: 0.4, puffGap: 0.5 }, goal: i % 2 ? { kind: 'time', count: 1 } : { kind: 'lives', count: 2 }, temper: 2,
      players: CRAZY_SIDES.slice(0, 6).map((team, spot) => ({ team, kit: KITS[(spot + i) % 5], spot })),
    });
    const keys = match.players.map(() => 0);
    let rng = 77 + i;
    for (let tick = 0; tick < (match.boss ? BOSS_TICKS : TICKS); tick++) {
      for (let seat = 0; seat < keys.length; seat++) {
        const { value, next } = nextRandom(rng);
        rng = next;
        if (value < 0.08) keys[seat] = Math.floor(value * 62.5) | (value < 0.03 ? 64 : 0) | (value > 0.05 && value < 0.06 ? 128 : 0) | (value > 0.075 ? 256 : 0);
      }
      stepCrazy(match, keys.map(unpackInput));
    }
    return crazyMark(match);
  });
  return known = crazyMark([marks, CRAZY_TUNE, CRAZY_FIXED, CRAZY_BOSS, CRAZY_ITEM_WEIGHTS, CRAZY_MAPS]);
}
