/**
 * 연습 상대의 판단(설계 §8). 사람과 똑같이 키 입력만 내놓는다.
 *
 * 몇 틱마다 한 번 생각한다: 앞날의 위험(forecast)으로 갈 수 있는 자리를 모두 찾고(route), 자리마다 값을 매겨 가장 좋은 곳으로 간다.
 * 풍선은 '놓았다고 치고' 다시 예보해 빠져나갈 자리가 있을 때만 놓는다. 실력은 알아채는 빠르기와 실수, 몰아넣기의 값으로, 성격은 무엇을 더
 * 좋아하는지로 갈린다.
 */
import { nextRandom } from '../../../playground/arcade/games/prng.ts';
import { blastArms, eachArmCell } from '../rules/blast.ts';
import { driftOf, restOf } from '../rules/floor.ts';
import { closeTick, puffReach } from '../rules/gas.ts';
import { hiding, seesBalloon, seesPerson } from '../rules/hide.ts';
import { balloonsOf } from '../rules/lob.ts';
import { CRAZY_MAPS } from '../rules/maps.ts';
import { handAt, throwSpot } from '../rules/poop.ts';
import { turned } from '../rules/tricks.ts';
import { CRAZY_FIXED } from '../rules/tune.ts';
import { BLOCK, CRAZY_CELLS, CRAZY_STEP, CRAZY_TPS, CRAZY_W, CURSE, FLOOR, ITEM, cellOf, inCrazy, onBoard } from '../rules/types.ts';
import type { CrazyDir, CrazyInput, CrazyMatch, CrazyPlayer } from '../rules/types.ts';
import { bodiesOn, speedOf } from '../rules/walk.ts';
import { dangerAt, forecast } from './forecast.ts';
import type { CrazyForecast, CrazyView, GhostBalloon } from './forecast.ts';
import { CrazyRoutes } from './route.ts';
import type { CrazyHop } from './route.ts';

/** 순한 맛 · 보통 맛 · 매운맛. */
export type CrazySkill = 0 | 1 | 2;

export interface CrazyBot { think(match: CrazyMatch): CrazyInput }

/** 실력마다의 손잡이. 모두 틱이나 확률이다. */
export interface CrazyKnobs {
  /** 남이 한 일(풍선 · 응가)을 알아채기까지. 가끔은 이보다 훨씬 늦다. */
  notice: number;
  /** 생각하는 간격과, 위험이 오기 앞에서 비키는 여유. */
  every: number; lead: number;
  /** 남의 풍선이 터질 때를 잘못 보는 폭과, 길이를 짧게 볼 확률. */
  blur: number; misread: number;
  /** 빠져나갈 길을 확인하지 않고 놓을 확률. */
  slip: number;
  /** 적이 가까울 때 몸을 사리는 정도(0~1): 막다른 골목을 피하고, 달아날 자리가 넉넉할 때만 놓는다. */
  wary: number;
  /** 몰아넣기의 값, 한 번에 살펴보는 몰아넣을 자리의 수, 판단의 흔들림. */
  fight: number; plans: number; noise: number;
  /** 몸이 풀리는 시간(초): 이때까지는 싸우기보다 아이템을 모은다. */
  warm: number;
}

/** 순한 맛은 늦게 보고 자주 틀린다. 매운맛은 거의 틀리지 않고 몰아넣는다. */
export const CRAZY_SKILLS: readonly CrazyKnobs[] = [
  { notice: 28, every: 14, lead: 4, blur: 24, misread: 0.1, slip: 0.06, wary: 0, fight: 0.6, plans: 1, noise: 9, warm: 180 },
  { notice: 15, every: 9, lead: 6, blur: 11, misread: 0.03, slip: 0.012, wary: 0.4, fight: 1.1, plans: 3, noise: 4, warm: 150 },
  { notice: 7, every: 6, lead: 4, blur: 4, misread: 0.006, slip: 0, wary: 1, fight: 1.7, plans: 5, noise: 1.5, warm: 80 },
];

/** 성격: 싸움 · 아이템 · 상자를 얼마나 좋아하고 적에게 얼마나 다가가는지. */
const STYLES = [
  { fight: 0.7, item: 1, box: 1.1, near: -0.4 },
  { fight: 1.5, item: 0.8, box: 0.8, near: 1 },
  { fight: 0.9, item: 1.6, box: 1.2, near: 0.2 },
] as const;

/** 노리는 적과 그 둘레의 칸. */
interface Prey { q: CrazyPlayer; near: Map<number, number> }

const REST: CrazyInput = { dir: 0, alt: 0, drop: false, toss: false, use: false };
/** 거대 명훈카와를 맞히는 것은 상자 몇 개를 부수는 것과 같은지. */
const NAP = 2.5;
/** 벨트 위에 자리를 잡는 것을 꺼리는 정도: 가만히 있어도 실려 간다. */
const SLIDE = 14;
/** 갈 수 있는 자리가 이보다 적으면 구석에 갇힌 것이다. */
const POCKET = 5;
const xOf = (cell: number): number => cell % CRAZY_W;
const zOf = (cell: number): number => Math.floor(cell / CRAZY_W);

export function createCrazyBot(seat: number, options: { skill: CrazySkill; seed: number }): CrazyBot {
  const knobs = CRAZY_SKILLS[options.skill];
  let rng = options.seed | 0;
  const roll = (): number => { const draw = nextRandom(rng); rng = draw.next; return draw.value; };
  const style = STYLES[Math.floor(roll() * STYLES.length)];

  /** 다음에 생각할 틱. 자리마다 어긋나게 시작해 한 틱에 몰리지 않는다. */
  let nextAt = 1 + (seat * 5) % knobs.every;
  let path: CrazyHop[] = [];
  let goal = -1;
  let dropping = false;
  let still = 0, lastX = -1, lastZ = -1, movedAt = 0;
  /** 응가를 던지는 중: 돌아볼 방향과 누르고 있을 틱. */
  let throwing: { dir: CrazyDir; hold: number; facing: boolean } | null = null;
  /** 정해 둔 차례대로 누를 키(풍선 차기 · 집어 던지기 · 껍질 놓기). */
  let script: CrazyInput[] = [];
  /** 놓아 봤자 빠져나갈 길이 없던 칸(한동안 다시 재지 않는다). */
  const dead = new Map<number, number>();
  let sprayAt = 0, tapped = false;
  /** 이번 입력에 비상용 키를 얹는다. 산데비스탄은 하던 걸음을 멈추지 않고 켠다. */
  let boost = false;
  /** 칸마다의 취향(판단의 흔들림). 생각할 때마다 새로 뽑으면 제자리에서 떨므로 1~2초씩 그대로 둔다. */
  let taste: number[] = [], tasteUntil = 0;

  // ── 눈: 늦게 알아채고, 조금씩 잘못 본다 ──────────────────────────────────────

  /** 풍선 · 응가마다 한 번 정한다: 언제 알아챘는지, 터질 때와 길이를 얼마나 잘못 봤는지. */
  const eyes = new Map<number, { late: number; at: number; reach: number }>();
  function eyeOn(id: number): { late: number; at: number; reach: number } {
    let eye = eyes.get(id);
    if (!eye) {
      // 늦는 정도는 대개 1 안팎이고 가끔 3 을 넘는다. 어느 PC 에서나 같은 값이 나오게 곱셈과 나눗셈만 쓴다.
      const slow = roll();
      eye = { late: knobs.notice * (0.5 + (0.7 * slow) / (1.35 - 1.09 * slow)), at: Math.round((roll() * 2 - 1) * knobs.blur), reach: roll() < knobs.misread ? 1 + Math.floor(roll() * 2) : 0 };
      eyes.set(id, eye);
    }
    return eye;
  }
  /** 풍선마다 처음 본 때. 숨은 풍선은 곁에 갔을 때부터다. */
  const spotted = new Map<number, number>();
  const viewOf = (match: CrazyMatch): CrazyView => ({
    me: seat,
    // 뛰어오를 때마다 새로 알아챈다.
    dazed: match.boss?.act === 'leap' && match.tick < match.boss.from + eyeOn(match.boss.id).late,
    see(b) {
      if (b.owner === seat) return b;
      let since = b.hush || CRAZY_MAPS[match.map].floor.includes(FLOOR.bush) ? spotted.get(b.id) : b.from;
      if (since === undefined) {
        if (!seesBalloon(match, seat, b)) return null;
        spotted.set(b.id, since = match.tick - b.from <= knobs.every + 2 ? b.from : match.tick);
      }
      const eye = eyeOn(b.id);
      return match.tick < since + eye.late ? null : { at: b.at + eye.at, reach: Math.max(1, b.reach - eye.reach) };
    },
    miss: (toss) => toss.owner !== seat && match.tick < toss.from + eyeOn(toss.id).late,
  });

  /** 덤불로 숨은 적을 잠깐은 기억한다. */
  const seen = new Map<number, number>();
  const RECALL = 45;
  function knows(match: CrazyMatch, q: CrazyPlayer): boolean {
    if (seesPerson(match, seat, q)) { seen.set(q.seat, match.tick); return true; }
    return match.tick - (seen.get(q.seat) ?? -Infinity) < RECALL;
  }

  // ── 값 매기기 ───────────────────────────────────────────────────────────────

  function itemWorth(p: CrazyPlayer, item: number): number {
    if (item === ITEM.beaker) return p.reach >= CRAZY_FIXED.maxReach ? 1 : 16;
    if (item === ITEM.potato) return p.cap >= CRAZY_FIXED.maxCap ? 1 : 16;
    if (item === ITEM.slipper) return p.slippers >= CRAZY_FIXED.maxSlippers ? 1 : 15;
    if (item === ITEM.poop || item === ITEM.banana) return p.hand.length >= CRAZY_FIXED.maxHand ? 1 : item === ITEM.poop ? 12 : 8;
    if (item === ITEM.boot) return p.boot ? 1 : 12;
    if (item === ITEM.glove) return p.glove ? 1 : 12;
    if (item === ITEM.chili) return p.reach >= CRAZY_FIXED.maxReach ? 1 : 30;
    if (item === ITEM.pharmacy) return p.kit === 'none' ? 14 : 1;
    if (item === ITEM.cola || item === ITEM.hush) return 10;
    // 순한 맛은 썩은 달걀도 좋은 것인 줄 안다.
    if (item === ITEM.egg) return knobs.wary > 0 ? -20 : 8;
    return p.ride === 0 ? 24 : item === ITEM.pirate && p.ride === 1 ? 14 : 2;
  }

  /** 밟지 않고 돌아갈 칸: 썩은 달걀과 눈에 보이는 껍질. 순한 맛은 가리지 않는다. */
  function traps(match: CrazyMatch): Set<number> {
    if (knobs.wary === 0) return new Set();
    const out = new Set(match.peels.filter((peel) => seesBalloon(match, seat, peel)).map((peel) => cellOf(peel.x, peel.z)));
    match.items.forEach((item, cell) => { if (item === ITEM.egg) out.add(cell); });
    return out;
  }

  /** 거기에 놓으면 터질 칸: 벨트에 실려 가고 변기로 내려간다. */
  const boomAt = (match: CrazyMatch, cell: number): number => driftOf(match, cell, Math.round(match.tune.fuse * CRAZY_TPS));

  /** 거기에 놓으면 부서질 블록의 수(이미 부서질 것은 빼고). 거대 명훈카와에 닿으면 상자 몇 개로 친다. */
  function boxesFrom(match: CrazyMatch, cast: CrazyForecast, p: CrazyPlayer, cell: number): number {
    if (match.blocks[cell] !== BLOCK.none) return 0;
    const boom = boomAt(match, cell);
    let count = 0, nap = 0;
    for (const hit of blastArms(match.blocks, xOf(boom), zOf(boom), p.reach).hits) {
      if (match.blocks[hit] === BLOCK.boss) nap = NAP;
      else if (!cast.doomed.has(hit)) count += match.blocks[hit] === BLOCK.poop ? 0.3 : 1;
    }
    return count + nap;
  }

  /** 거기에 놓았다고 칠 풍선. since 는 놓는 틱. */
  const ghostAt = (match: CrazyMatch, p: CrazyPlayer, cell: number, since: number, pass: number): GhostBalloon => ({
    x: xOf(cell), z: zOf(cell), reach: p.reach, at: since + Math.round(match.tune.fuse * CRAZY_TPS), pass, roll: 0, hop: since + restOf(CRAZY_MAPS[match.map].floor[cell]),
  });

  const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);

  /** 싸울 마음: 처음에는 상자를 까며 아이템을 모으고, 시간이 가고 힘이 붙을수록 덤빈다. */
  const nerve = (match: CrazyMatch, p: CrazyPlayer): number => {
    const power = (p.reach + p.cap + p.slippers / 2 - 3) / 8, late = match.tick / CRAZY_TPS / knobs.warm;
    return knobs.fight * style.fight * Math.min(1, Math.max(0.05, (power + late) / 2 - 0.15));
  };

  /** 여기에 놓으면 그 사람이 1.5초 안에 숨을 수 있는 곳이 얼마나 주는지(0~1). 숨을 곳이 아예 없어지면 1.5. */
  function squeeze(match: CrazyMatch, before: CrazyForecast, after: CrazyForecast, q: CrazyPlayer): number {
    const was = new CrazyRoutes(match, before, q.seat, 1).refuges(90), then = new CrazyRoutes(match, after, q.seat, 1);
    if (was === 0) return 0;
    return then.refuges() === 0 ? 1.5 : Math.max(0, 1 - then.refuges(90) / was);
  }

  /** 그 사람 둘레의 칸: 세 걸음 안에 갈 수 있는 곳. 가까울수록 값이 크다. */
  function around(match: CrazyMatch, q: CrazyPlayer): Map<number, number> {
    const out = new Map([[cellOf(Math.round(q.x), Math.round(q.z)), 3]]);
    for (const [cell, worth] of out) {
      if (worth <= 0.5) continue;
      for (let dir = 1; dir <= 4; dir++) {
        const x = xOf(cell) + CRAZY_STEP[dir][0], z = zOf(cell) + CRAZY_STEP[dir][1], next = cellOf(x, z);
        if (inCrazy(x, z) && match.blocks[next] === BLOCK.none && !out.has(next) && !match.balloons.some((b) => b.x === x && b.z === z)) out.set(next, worth === 3 ? 2 : worth / 2);
      }
    }
    return out;
  }

  /** 그 칸에서 나갈 수 있는 쪽의 수. 하나뿐이면 막다른 골목이다. */
  function exits(match: CrazyMatch, cell: number): number {
    let count = 0;
    for (let dir = 1; dir <= 4; dir++) {
      const x = xOf(cell) + CRAZY_STEP[dir][0], z = zOf(cell) + CRAZY_STEP[dir][1];
      if (inCrazy(x, z) && match.blocks[cellOf(x, z)] === BLOCK.none && !match.balloons.some((b) => b.x === x && b.z === z)) count++;
    }
    return count;
  }

  /** 그 칸에 놓으면 그 사람 둘레를 얼마나 덮는지. */
  function cover(match: CrazyMatch, p: CrazyPlayer, cell: number, near: Map<number, number>): number {
    const boom = boomAt(match, cell), blast = blastArms(match.blocks, xOf(boom), zOf(boom), p.reach);
    let sum = 0;
    eachArmCell(xOf(boom), zOf(boom), blast.arms, (hit) => { sum += near.get(hit) ?? 0; });
    return sum;
  }

  // ── 생각하기 ────────────────────────────────────────────────────────────────

  function decide(match: CrazyMatch, p: CrazyPlayer): void {
    nextAt = match.tick + knobs.every;
    const view = viewOf(match), shun = traps(match);
    let cast = forecast(match, view), routes = new CrazyRoutes(match, cast, seat, knobs.lead, shun);
    // 숨을 곳이 그쪽뿐이거나 그 뒤의 구석에 갇혔으면 밟고라도 간다.
    if (shun.size > 0 && routes.refuges() < POCKET) { shun.clear(); routes = new CrazyRoutes(match, cast, seat, knobs.lead); }
    const here = cellOf(Math.round(p.x), Math.round(p.z)), there = dist(p, { x: xOf(here), z: zOf(here) }) < 0.2;
    const free = match.players.filter((q) => q.team !== p.team && q.state === 'on' && knows(match, q));
    // 풍선이 저절로 나오거나 안 나오는 동안에는 제 뜻대로 놓을 수 없다.
    let spare = p.curse >= CURSE.leak ? 0 : p.cap - balloonsOf(match, seat);

    const prey = free.filter((q) => dist(p, q) <= 9).sort((a, b) => dist(p, a) - dist(p, b)).slice(0, 2).map((q) => ({ q, near: around(match, q) }));
    const drop = spare > 0 ? tryDrop(match, p, cast, here, prey, view, shun) : null;
    if (drop) {
      // 놓기로 했으면, 놓은 뒤의 앞날로 이어서 어디로 갈지 고른다(따로 고르면 한 걸음 가다 되돌아선다).
      dropping = true;
      spare--;
      ({ cast, routes } = drop);
    } else if (there && (tryKick(match, p, routes, here, free, view) || (spare > 0 && tryLob(match, p, here, prey, view, shun)) || tryPeel(match, p, here, free))) {
      path = [];
      return;
    } else if (tryToss(match, p, routes, here, match.boss && match.boss.act !== 'leap' ? [match.boss] : free)) return;
    boost = p.kit === 'sande' && quickNow(match, p, cast, routes, prey, view, shun);

    let best = -1, top = -Infinity;
    const offer = (state: number, value: number) => { if (value > top) { top = value; best = state; } };
    const cost = (state: number) => ((routes.at[state] - match.tick) / routes.step) * 2;

    // 갇힌 사람: 우리 팀이면 구하러, 적이면 터뜨리러.
    for (const q of match.players) {
      if (q.state !== 'caught' || q.seat === seat) continue;
      const friend = q.team === p.team, x = Math.round(q.x), z = Math.round(q.z);
      if (friend && match.closing && match.tick >= closeTick(match, x, z)) continue;
      for (const state of CrazyRoutes.states(cellOf(x, z))) {
        if (routes.at[state] < q.popAt - 2) offer(state, (friend ? 80 : 45 * style.fight + 10) - cost(state));
      }
    }

    // 골탕은 적에게 옮긴다.
    if (p.curse !== CURSE.none && match.tick >= p.curseFrom + CRAZY_FIXED.curseHold - 40) {
      for (const q of free) {
        if (q.curse !== CURSE.none) continue;
        for (const state of CrazyRoutes.states(cellOf(Math.round(q.x), Math.round(q.z)))) if (routes.at[state] < Infinity) offer(state, 60 - cost(state));
      }
    }
    const rotten = knobs.wary > 0 && p.curse === CURSE.none ? free.filter((q) => q.curse !== CURSE.none) : [];

    // 숨을 수 있는 자리마다 아이템 · 부술 상자 · 적과의 거리로 값을 매긴다.
    const hits = Array.from({ length: CRAZY_CELLS }, (_, cell) => (routes.refuge(cell) < 0 || (dead.get(cell) ?? 0) > match.tick ? 0 : boxesFrom(match, cast, p, cell)));
    const hunt = style.near + nerve(match, p) * (hits.some((n) => n >= 1) ? 0.8 : 3), bored = Math.min(26, Math.max(0, match.tick - movedAt - 20) * 0.35);
    if (match.tick >= tasteUntil) {
      taste = Array.from({ length: CRAZY_CELLS }, (_, cell) => (xOf(cell) < match.w && zOf(cell) < match.h ? roll() * knobs.noise : 0));
      tasteUntil = match.tick + 70 + Math.floor(roll() * 60);
    }
    /** 가던 곳은 조금 더 좋게, 서 있는 자리는 오래 서 있을수록 싫게 친다 — 적과 겹쳐 서면 그 자리가 늘 가장 좋아 보여 떠나지 않는다. */
    const pull = (cell: number): number => (cell === here && there ? -bored : cell === goal ? 9 : 0);
    for (let cell = 0; cell < CRAZY_CELLS; cell++) {
      const state = routes.refuge(cell);
      if (state < 0) continue;
      let value = -cost(state) + hits[cell] * 8 * style.box * (spare > 0 ? 1 : 0.5) + taste[cell] + pull(cell) - (routes.slides(cell) ? SLIDE : 0);
      if (match.items[cell] !== ITEM.none && routes.direct(cell) === state) value += itemWorth(p, match.items[cell]) * style.item;
      if (free.length > 0) {
        const far = Math.min(...free.map((q) => Math.abs(q.x - xOf(cell)) + Math.abs(q.z - zOf(cell))));
        if (far <= 6 && exits(match, cell) <= 1) value -= 16 * knobs.wary;
        value += hunt * Math.max(0, 11 - Math.abs(far - 2));
      }
      for (const q of rotten) value -= 6 * Math.max(0, 4 - dist(q, { x: xOf(cell), z: zOf(cell) }));
      offer(state, value);
    }

    // 몰아넣을 자리: 그 사람 둘레를 많이 덮는 칸 몇 곳만 골라, 거기에 놓았다고 치고 얼마나 막히는지 본다.
    if (spare > 0 && knobs.plans > 0 && prey.length > 0) {
      const spots: { state: number; cell: number; q: CrazyPlayer; covers: number; score: number }[] = [];
      for (const { q, near } of prey) {
        for (let cell = 0; cell < CRAZY_CELLS; cell++) {
          if (match.blocks[cell] !== BLOCK.none || dist({ x: xOf(cell), z: zOf(cell) }, q) > p.reach + 3 || (dead.get(cell) ?? 0) > match.tick) continue;
          const state = routes.visit(cell, 45);
          if (state < 0 || routes.at[state] > match.tick + 110) continue;
          const covers = cover(match, p, cell, near);
          if (covers > 0) spots.push({ state, cell, q, covers, score: covers * 3 - cost(state) });
        }
      }
      spots.sort((a, b) => b.score - a.score || a.cell - b.cell);
      for (const spot of spots.slice(0, knobs.plans)) {
        const ghost = ghostAt(match, p, spot.cell, Math.round(routes.at[spot.state]), 0);
        const tight = squeeze(match, cast, forecast(match, { ...view, ghost }), spot.q);
        offer(spot.state, nerve(match, p) * (spot.covers * 2 + (tight > 1 ? 90 : tight * 36)) - cost(spot.state) + pull(spot.cell));
      }
    }
    if (best < 0) best = routes.nearest();
    goal = best < 0 ? -1 : CrazyRoutes.cell(best);
    path = best < 0 ? [] : routes.path(best);
  }

  /** 여기에 놓을 만한지: 부술 것이나 가둘 사람이 있고, 놓고 나서 빠져나갈 자리가 있어야 한다. */
  function tryDrop(match: CrazyMatch, p: CrazyPlayer, cast: CrazyForecast, here: number, prey: Prey[], view: CrazyView, shun: Set<number>): { cast: CrazyForecast; routes: CrazyRoutes } | null {
    const x = xOf(here), z = zOf(here);
    if (match.blocks[here] !== BLOCK.none || match.balloons.some((b) => b.x === x && b.z === z) || (dead.get(here) ?? 0) > match.tick) return null;
    // 줄기 위에서 놓으면 놓자마자 터진다(탈것이 대신 맞아 잠깐 안 갇히는 동안에 그러기 쉽다).
    if (dangerAt(cast, here, match.tick + 1)) return null;
    const boxes = boxesFrom(match, cast, p, here), covers = prey.map(({ near }) => cover(match, p, here, near));
    if (boxes === 0 && covers.every((c) => c === 0)) return null;
    // 더 좋은 자리로 가는 길이면 상자 하나에 풍선을 쓰지 않는다.
    let gain = boxes * 10 * style.box * (goal === here || goal < 0 || boxes >= 2 ? 1 : 0.6);

    const ghost = ghostAt(match, p, here, match.tick + 1, bodiesOn(match, x, z));
    const after = forecast(match, { ...view, ghost }), routes = new CrazyRoutes(match, after, seat, knobs.lead, shun), refuges = routes.refuges(150);
    const careless = roll() < knobs.slip;
    if (refuges === 0 && !careless) { dead.set(here, match.tick + 90); return null; }
    // 달아날 자리가 몇 곳뿐인데 적이 가까우면 되레 갇힌다.
    if (!careless && prey.some(({ q }) => dist(p, q) <= 5) && routes.refuges(80) < 3 + 4 * knobs.wary) return null;
    if (match.mode !== 'solo' && match.players.some((q) => q.team === p.team && q.seat !== seat && q.state === 'on' && squeeze(match, cast, after, q) > 1)) return null;
    prey.forEach(({ q }, i) => {
      if (covers[i] === 0) return;
      const tight = squeeze(match, cast, after, q);
      gain += nerve(match, p) * (covers[i] * 2 + (tight > 1 ? 90 : tight * 36));
    });
    return gain < 8 ? null : { cast: after, routes };
  }

  /**
   * 산데비스탄을 켤 때인지: 그냥 두면 빠져나갈 적이 느려지면 못 빠져나가거나, 내가 피할 데가 없는데 거대 명훈카와가 느려지면 생길 때.
   * 순한 맛은 재지 않고 곁에 적이 오면 불쑥 켠다.
   */
  function quickNow(match: CrazyMatch, p: CrazyPlayer, cast: CrazyForecast, routes: CrazyRoutes, prey: readonly Prey[], view: CrazyView, shun: Set<number>): boolean {
    const slow: CrazyMatch = { ...match, players: match.players.map((q) => (q.seat === seat ? { ...q, sandeUntil: match.tick + CRAZY_FIXED.sande } : q)) };
    if (match.boss) return match.boss.act === 'leap' && routes.refuges() === 0 && new CrazyRoutes(slow, forecast(slow, view), seat, knobs.lead, shun).refuges() > 0;
    if (knobs.wary === 0) return prey.some(({ q }) => dist(p, q) <= 3) && roll() < 0.06;
    const stuck = (one: CrazyMatch, q: CrazyPlayer) => new CrazyRoutes(one, cast, q.seat, 1).refuges() === 0;
    return prey.some(({ q }) => q.ride === 0 && stuck(slow, q) && !stuck(match, q));
  }

  /** 안전화: 곁의 풍선을 같은 줄의 적 쪽으로 차거나, 숨을 곳이 없으면 길을 막은 풍선을 차서 치운다. */
  function tryKick(match: CrazyMatch, p: CrazyPlayer, routes: CrazyRoutes, here: number, free: CrazyPlayer[], view: CrazyView): boolean {
    if (!p.boot) return false;
    const x = xOf(here), z = zOf(here), stuck = routes.refuges() === 0;
    for (let dir = 1 as CrazyDir; dir <= 4; dir++) {
      const [sx, sz] = CRAZY_STEP[dir], b = match.balloons.find((o) => o.x === x + sx && o.z === z + sz);
      if (!b || b.roll !== 0 || !view.see!(b)) continue;
      const open = (i: number) => { const nx = x + sx * i, nz = z + sz * i; return inCrazy(nx, nz) && match.blocks[cellOf(nx, nz)] === BLOCK.none && !match.balloons.some((o) => o.x === nx && o.z === nz); };
      let room = 1;
      while (open(room + 1)) room++;
      if (room === 1) continue;
      const aimed = free.some((q) => {
        const along = (q.x - x) * sx + (q.z - z) * sz, side = Math.abs((q.x - x) * sz) + Math.abs((q.z - z) * sx);
        return side < 0.7 && along > 2.5 && along <= room + 0.5;
      });
      if (!stuck && (!aimed || roll() > 0.3 + 0.2 * knobs.fight)) continue;
      if (new CrazyRoutes(match, forecast(match, { ...view, kick: { id: b.id, dir: dir as CrazyDir } }), seat, knobs.lead).refuges(150) === 0) continue;
      // 칸 가운데까지 가서 한 번 더 밀어야 차진다.
      const gap = Math.max(0, (x - p.x) * sx + (z - p.z) * sz);
      script = Array.from({ length: Math.ceil((gap * CRAZY_TPS) / speedOf(match, p)) + 2 }, () => ({ ...REST, dir: dir as CrazyDir }));
      return true;
    }
    return false;
  }

  /** 고무장갑: 네 칸 앞에 떨어질 풍선이 적의 둘레를 넉넉히 덮으면, 놓자마자 집어 던진다. */
  function tryLob(match: CrazyMatch, p: CrazyPlayer, here: number, prey: Prey[], view: CrazyView, shun: Set<number>): boolean {
    if (!p.glove || prey.length === 0 || match.balloons.some((b) => b.x === xOf(here) && b.z === zOf(here)) || roll() > 0.1 + 0.4 * nerve(match, p)) return false;
    let best = 0 as CrazyDir, at = -1, top = 4;
    for (let dir = 1 as CrazyDir; dir <= 4; dir++) {
      const to = throwSpot(match, { x: xOf(here), z: zOf(here) }, dir as CrazyDir, CRAZY_FIXED.lobFar), cell = cellOf(to.x, to.z);
      if (cell === here || match.players.some((q) => q.team === p.team && q.seat !== seat && onBoard(q) && dist(q, to) <= 2)) continue;
      const sum = Math.max(...prey.map(({ near }) => cover(match, p, cell, near)));
      if (sum > top) { top = sum; best = dir as CrazyDir; at = cell; }
    }
    if (best === 0) return false;
    const ghost = ghostAt(match, p, at, match.tick + 2, 0);
    if (new CrazyRoutes(match, forecast(match, { ...view, ghost }), seat, knobs.lead, shun).refuges(150) === 0) return false;
    script = [{ ...REST, dir: best }, { ...REST, drop: true }, REST, { ...REST, drop: true }, REST];
    return true;
  }

  /** 바나나 껍질: 적이 가까울 때 좁은 길에 놓고 간다. 뒤에 쓸 것이 있으면 아무 데나 놓는다. */
  function tryPeel(match: CrazyMatch, p: CrazyPlayer, here: number, free: CrazyPlayer[]): boolean {
    if (p.hand[handAt(match, p)] !== ITEM.banana || (exits(match, here) > 2 && p.hand.length < 2)) return false;
    if (match.peels.some((peel) => cellOf(peel.x, peel.z) === here) || !free.some((q) => dist(p, q) <= 5) || roll() > 0.3) return false;
    script = [{ ...REST, toss: true }, REST];
    return true;
  }

  /** 응가: 줄이 맞는 적(재우기에서는 거대 명훈카와)이 서너 칸 앞에 있으면 겨눠 던진다. 던지는 동안 서 있을 자리가 안전해야 한다. */
  function tryToss(match: CrazyMatch, p: CrazyPlayer, routes: CrazyRoutes, here: number, free: readonly { x: number; z: number }[]): boolean {
    if (p.hand[handAt(match, p)] !== ITEM.poop || routes.refuge(here) < 0 || roll() > 0.25 * knobs.fight * style.fight + 0.05) return false;
    const x = xOf(here), z = zOf(here);
    for (let dir = 1 as CrazyDir; dir <= 4; dir++) {
      const [sx, sz] = CRAZY_STEP[dir];
      for (const q of free) {
        const along = (q.x - x) * sx + (q.z - z) * sz, side = Math.abs((q.x - x) * sz) + Math.abs((q.z - z) * sx);
        if (along < 3 || along > 7.4 || side > 1.4) continue;
        const far = Math.min(CRAZY_FIXED.aimFar, Math.round(along)), tx = x + sx * far, tz = z + sz * far;
        if (match.players.some((o) => o.team === p.team && onBoard(o) && Math.max(Math.abs(o.x - tx), Math.abs(o.z - tz)) < 2.6)) continue;
        if (match.tosses.some((o) => Math.max(Math.abs(o.x - tx), Math.abs(o.z - tz)) < 3)) continue;
        throwing = { dir: dir as CrazyDir, hold: (far - 1) * CRAZY_FIXED.aimStep + 1, facing: false };
        path = [];
        return true;
      }
    }
    return false;
  }

  function throwOn(match: CrazyMatch): CrazyInput {
    const t = throwing!;
    if (!t.facing) { t.facing = true; return { ...REST, dir: t.dir }; }
    // 겨누는 사이에 여기가 위험해지면 그만 던지고 피한다.
    if (t.hold % 6 === 0 && new CrazyRoutes(match, forecast(match, viewOf(match)), seat, 30).refuge(cellOf(Math.round(match.players[seat].x), Math.round(match.players[seat].z))) < 0) t.hold = 0;
    if (t.hold-- > 0) return { ...REST, toss: true };
    throwing = null;
    nextAt = match.tick + 1;
    return REST;
  }

  // ── 몸 움직이기 ─────────────────────────────────────────────────────────────

  function steer(match: CrazyMatch, p: CrazyPlayer): CrazyInput {
    if (p.moving) movedAt = match.tick;
    const near = Math.max(0.06, speedOf(match, p) / CRAZY_TPS / 2 + 0.005);
    while (path.length > 0 && Math.abs(xOf(path[0].cell) - p.x) <= near && Math.abs(zOf(path[0].cell) - p.z) <= near) path.shift();
    if (path.length === 0 || match.tick + 1 < path[0].depart) { still = 0; return REST; }
    const to = path[0].via ?? path[0].cell, dx = xOf(to) - p.x, dz = zOf(to) - p.z;
    // 오래 못 움직이면 길이 막힌 것이다(못 본 풍선 등) — 곧바로 다시 생각한다.
    still = p.x === lastX && p.z === lastZ ? still + 1 : 0;
    lastX = p.x; lastZ = p.z;
    if (still > 10) { still = 0; goal = -1; nextAt = match.tick; }
    const sideways = Math.abs(dx) > near && (Math.abs(dz) <= near || Math.abs(dx) < Math.abs(dz));
    return { ...REST, dir: sideways ? (dx < 0 ? 3 : 4) : dz < 0 ? 1 : 2 };
  }

  /** 갇혔을 때: 방향제가 있으면 쓰고, 우리 팀 쪽으로(혼자면 적에게서 멀어지게) 떠간다. */
  function struggle(match: CrazyMatch, p: CrazyPlayer): CrazyInput {
    if (sprayAt < p.caughtAt) sprayAt = p.caughtAt + knobs.notice + 20 + Math.floor(roll() * 30);
    const input: CrazyInput = { ...REST };
    if (p.kit === 'spray' && match.tick >= sprayAt) { tapped = !tapped; input.use = tapped; }
    const others = match.players.filter((q) => q.state === 'on'), far = (q: CrazyPlayer) => Math.abs(q.x - p.x) + Math.abs(q.z - p.z);
    const friend = others.filter((q) => q.team === p.team).sort((a, b) => far(a) - far(b))[0];
    const foe = others.filter((q) => q.team !== p.team).sort((a, b) => far(a) - far(b))[0];
    const to = friend ?? foe, sign = friend ? 1 : -1;
    if (!to) return input;
    const dx = (to.x - p.x) * sign, dz = (to.z - p.z) * sign;
    const flat: CrazyDir = dx < 0 ? 3 : 4, tall: CrazyDir = dz < 0 ? 1 : 2;
    input.dir = Math.abs(dx) > Math.abs(dz) ? flat : tall;
    input.alt = Math.abs(dx) > Math.abs(dz) ? tall : flat;
    return input;
  }

  /** 진 뒤: 적이 창문 아래에 있으면 그 창문으로 가서 방구를 뀐다. */
  function haunt(match: CrazyMatch, p: CrazyPlayer): CrazyInput {
    if (tapped) { tapped = false; return REST; }
    if (!match.tune.puffs || match.tick < p.puffAt || match.tick < nextAt) return REST;
    nextAt = match.tick + 14;
    let best = -1, top = 0;
    CRAZY_MAPS[match.map].windows.forEach((x, i) => {
      const reach = puffReach(match.blocks, x);
      let value = 0;
      for (const q of match.players) {
        if (q.state !== 'on' || q.z > reach - 0.5 || hiding(match, q)) continue;
        const off = Math.abs(q.x - x);
        value += (off < 0.6 ? 3 : off < 1.7 ? 1 : 0) * (q.team === p.team ? -2 : 1);
      }
      if (value > top) { top = value; best = i; }
    });
    if (best < 0) return REST;
    tapped = true;
    return best === p.window ? { ...REST, drop: true } : { ...REST, dir: best < p.window ? 3 : 4 };
  }

  function press(match: CrazyMatch): CrazyInput {
    const p = match.players[seat];
    if (match.over) return REST;
    if (p.state !== 'on' || p.slide !== 0) { path = []; goal = -1; throwing = null; dropping = false; script = []; }
    if (p.state === 'out') return haunt(match, p);
    if (p.state === 'caught') { nextAt = match.tick; return struggle(match, p); }
    if (p.state === 'away' || p.slide !== 0) { nextAt = match.tick; return REST; }
    if (throwing) return throwOn(match);
    if (script.length === 0 && match.tick >= nextAt) decide(match, p);
    if (throwing) return throwOn(match);
    if (script.length > 0) return script.shift()!;
    if (!dropping) return steer(match, p);
    // 규칙은 걷고 나서 놓는다. 놓는 틱에 발을 떼면 칸의 경계에서는 옆 칸에 놓여, 달아날 길을 제 풍선이 막는다.
    dropping = false;
    return { ...REST, drop: true };
  }

  return {
    think(match) {
      const plain = press(match), p = match.players[seat], input = boost ? { ...plain, use: true } : plain;
      boost = false;
      // 방향키가 거꾸로 듣기 시작하면 한동안 헤매다가 익숙해진다.
      return p.state === 'on' && p.curse === CURSE.turn && match.tick >= p.curseFrom + knobs.notice * 3 ? turned(input) : input;
    },
  };
}
