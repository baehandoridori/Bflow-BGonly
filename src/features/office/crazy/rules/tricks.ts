/** 골탕과 잠깐 듣는 것: 바나나 껍질 · 콜라 · 썩은 달걀. */
import { CRAZY_FIXED } from './tune.ts';
import { BLOCK, CURSE, cellOf } from './types.ts';
import type { CrazyCurse, CrazyDir, CrazyEvent, CrazyInput, CrazyMatch, CrazyPlayer } from './types.ts';
import { bodiesOn, overlapsCell } from './walk.ts';

/** 껍질의 가운데에서 이만큼 안쪽을 밟으면 미끄러지고, 몸이 이만큼 가까우면 부딪힌 것이다(칸). */
const TREAD = 0.3, BUMP = 0.6;

// ── 바나나 껍질 ───────────────────────────────────────────────────────────────

/** 발밑에 껍질을 놓는다. 이미 하나 있으면 놓지 못한다. */
export function putPeel(match: CrazyMatch, p: CrazyPlayer, events: CrazyEvent[]): boolean {
  const x = Math.round(p.x), z = Math.round(p.z);
  if (match.blocks[cellOf(x, z)] !== BLOCK.none || match.peels.some((peel) => peel.x === x && peel.z === z)) return false;
  match.peels.push({ id: match.nextId++, owner: p.seat, x, z, pass: bodiesOn(match, x, z) });
  events.push({ t: 'peel', seat: p.seat, x, z });
  return true;
}

/** 껍질을 밟은 사람은 보던 쪽으로 미끄러지기 시작한다. */
export function slip(match: CrazyMatch, events: CrazyEvent[]): void {
  if (match.peels.length === 0) return;
  for (const p of match.players) {
    if (p.state !== 'on' || p.slide !== 0) continue;
    const peel = match.peels.find((one) => (one.pass & (1 << p.seat)) === 0 && overlapsCell(p, one.x, one.z, TREAD));
    if (!peel) continue;
    match.peels = match.peels.filter((one) => one !== peel);
    Object.assign(p, { slide: p.face, aim: 0, want: 0 });
    events.push({ t: 'slip', seat: p.seat, x: peel.x, z: peel.z, dir: p.face });
  }
}

// ── 콜라 · 썩은 달걀 ──────────────────────────────────────────────────────────

const FLIP: readonly CrazyDir[] = [0, 2, 1, 4, 3];
/** 방향키가 거꾸로 듣는 입력. */
export const turned = (input: CrazyInput): CrazyInput => ({ ...input, dir: FLIP[input.dir], alt: FLIP[input.alt] });

/** 골탕에 걸린다. by 는 옮긴 사람이고, 달걀을 먹어서면 -1 이다. */
export function catchCurse(match: CrazyMatch, p: CrazyPlayer, kind: CrazyCurse, by: number, events: CrazyEvent[]): void {
  Object.assign(p, { curse: kind, curseFrom: match.tick, curseUntil: match.tick + CRAZY_FIXED.curse });
  events.push({ t: 'curse', seat: p.seat, kind, by });
}

/** 때가 된 것은 풀리고, 부딪힌 사람에게는 골탕이 옮겨 붙는다. */
export function wear(match: CrazyMatch, events: CrazyEvent[]): void {
  const { tick } = match, on = match.players.filter((p) => p.state === 'on');
  for (const p of match.players) {
    if (p.colaUntil > 0 && tick >= p.colaUntil) { p.colaUntil = 0; events.push({ t: 'burp', seat: p.seat }); }
    if (p.curse !== CURSE.none && tick >= p.curseUntil) p.curse = CURSE.none;
  }
  for (const p of on) {
    if (p.curse === CURSE.none || tick - p.curseFrom < CRAZY_FIXED.curseHold) continue;
    const next = on.find((q) => q !== p && q.curse === CURSE.none && overlapsCell(q, p.x, p.z, BUMP));
    if (!next) continue;
    catchCurse(match, next, p.curse, p.seat, events);
    p.curse = CURSE.none;
  }
}
