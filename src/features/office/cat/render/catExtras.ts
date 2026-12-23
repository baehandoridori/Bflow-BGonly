/**
 * 고양이 곁의 작은 것들 — 머리 위의 하트와 잠, 물고 온 선물, 난간의 새와 깃털, 유리에서 튄 물방울, 바닥에 굴러다니는 잡동사니. 무엇이 어디에
 * 보이는지만 셈한다(그리는 것은 CatSprite). three 도 DOM 도 없다. 때와 모양은 시안(docs/superpowers/mockups/2026-12-23-office-cat/)의 것이다.
 */
import { catHeadOf } from '../art/catArt.ts';
import type { CatDir } from '../catLand.ts';
import { CAT_STEP } from '../catLand.ts';
import { catClamp, catHop, catLerp, catSoft } from '../catDice.ts';
import type { CatLitter } from '../catMess.ts';
import { catAsleep } from '../catPlan.ts';
import type { CatBird, CatEmoteName, CatStep } from '../catPlan.ts';
import { catSpotOn } from './catFrames.ts';
import type { CatFrame } from './catFrames.ts';
import type { CatRgb } from './catLight.ts';

/** 작은 그림 하나. 자리는 그림의 아래 가운데이고, u · v 는 화면의 판 안에서 옮긴 만큼(고양이의 도트)이다. */
export interface CatBit {
  /** emote.heart · gift.3 · clutter.paper · extra.bird · dot(점 하나). */
  art: string;
  /** 90도씩 돌린 횟수 · 좌우로 뒤집기. */
  turn?: 0 | 1 | 2 | 3; flip?: boolean;
  x: number; y: number; z: number; u?: number; v?: number;
  /** 고양이의 한 점의 몇 배로. */
  k?: number;
  fade?: number; lead?: number;
  /** 점(dot)의 빛깔(0~255). */
  color?: CatRgb;
  /** 테라스의 빛을 받지 않는다(머리 위의 표시). */
  bright?: boolean;
  /** 바닥에 작은 그림자를 놓는다. */
  shade?: boolean;
}
type Anchor = { x: number; y: number; z: number };

// ─── 머리 위 ───

/** 표시마다 떠 있는 시간(ms). */
const LONG: Readonly<Record<CatEmoteName, number>> = { heart: 1250, z: 1800, bang: 950, dots: 1400, ask: 1000 };
/** 여럿이 뜰 때 옆으로 비키는 만큼(차례대로). */
const ASIDE = [0, 0.5, -0.45] as const;
/** 잠: 두 개가 0.9초 사이로 떠오르고 이만큼마다 되풀이한다. */
const SNORE = { every: 6000, apart: 900 } as const;

/** 머리 가운데가 발에서 얼마나 떨어져 보이나(도트). */
export const catHeadOn = (frame: CatFrame): { u: number; v: number } => catSpotOn(frame.dir, catHeadOf(frame.move, frame.t, frame.opts));

/** 표시 하나. k 는 지난 몫(0~1), dx 는 옆으로 비킨 만큼. 떠오르며 흔들리다 옅어진다('최소'면 그 자리에 떠 있다). */
export function catEmoteBit(name: CatEmoteName, at: Anchor, head: { u: number; v: number }, k: number, dx: number, reduce: boolean): CatBit | null {
  if (k <= 0 || k >= 1) return null;
  const base = { art: `emote.${name}`, ...at, k: 2, lead: 1, bright: true };
  if (reduce) return { ...base, u: head.u + dx * 24, v: head.v + 16, fade: 1 };
  const u = Math.round(dx * 24 + (name === 'z' ? k * 9 : 0) + Math.sin(k * 9 + dx * 9) * 1.4);
  return { ...base, u: head.u + u, v: head.v + 10 + Math.round(k * 20), fade: k > 0.7 ? (1 - k) / 0.3 : Math.min(1, k * 10) };
}

/** 이 줄에 적힌 표시들과 잠. now 는 고양이의 시계(ms). */
export function catEmotes(step: CatStep, now: number, at: Anchor, head: { u: number; v: number }, reduce: boolean): CatBit[] {
  const out: CatBit[] = [], since = now - step.t0;
  step.emotes?.forEach(([name, from], i) => { const bit = catEmoteBit(name, at, head, (since - from) / LONG[name], ASIDE[i % 3], reduce); if (bit) out.push(bit); });
  if (catAsleep(step) && since > 1500) {
    if (reduce) { const bit = catEmoteBit('z', at, head, 0.5, 0.2, true); if (bit) out.push(bit); }
    else for (let i = 0; i < 2; i++) { const bit = catEmoteBit('z', at, head, ((since - 1500) % SNORE.every - i * SNORE.apart) / LONG.z, 0.2, false); if (bit) out.push(bit); }
  }
  return out;
}
/** 자는 고양이의 잠 표시가 지금 떠 있나(그동안만 자주 그린다). */
export const catSnoring = (step: CatStep, now: number): boolean => { const since = now - step.t0 - 1500; return catAsleep(step) && since > 0 && since % SNORE.every < LONG.z + SNORE.apart; };
/** 이 줄의 표시가 아직 남아 있나. */
export const catEmoting = (step: CatStep, now: number): boolean => !!step.emotes?.some(([name, from]) => { const since = now - step.t0 - from; return since > -40 && since < LONG[name]; });

// ─── 선물 ───

/** 입에 문 것의 아래 가운데(고양이 좌표, 도트). */
const MOUTH = [27, 16, 0] as const;

export function catGiftBit({ gift, tap, t0 }: CatStep, now: number, cat: Anchor, frame: CatFrame, dir: CatDir): CatBit | null {
  if (!gift) return null;
  const art = `gift.${gift.g}`;
  if (!gift.at) { const { u, v } = catSpotOn(frame.dir, MOUTH); return { art, ...cat, u, v, lead: frame.dir >= 3 && frame.dir <= 5 ? -0.12 : 0.1 }; }
  // 앞발로 조금 밀어 준다.
  const since = tap?.key === 'nudge' ? now - t0 - tap.beats[0] : -1, push = since < 0 ? 0 : catSoft(catClamp(since / 250, 0, 1)) - catSoft(catClamp((since - 300) / 220, 0, 1)), [dx, dz] = CAT_STEP[dir];
  return { art, x: gift.at.x + dx * push * 0.09, y: 0, z: gift.at.z + dz * push * 0.09, shade: true };
}

// ─── 테라스와 수조 ───

const span = (t: number, a: number, b: number): number => catClamp((t - a) / (b - a), 0, 1);

/**
 * 난간의 새: 골목 쪽에서 날아와 앉고, 폴짝폴짝하다 고양이가 뛰어들면 날아가고, 깃털 하나가 팔랑팔랑 내려앉는다. out 은 난간 밖을 보는 쪽(고양이가
 * 거리를 볼 때의 방향), right 는 화면의 오른쪽(세계의 방향). until 은 이 새의 줄들이 끝나는 때.
 */
export function catBirdBits(bird: CatBird, out: CatDir, right: readonly [number, number], now: number, until: number): CatBit[] {
  const t = (now - bird.t0) / 1000 + 1.4, way = bird.r & 1 ? -1 : 1, [ox, oz] = CAT_STEP[out], ax = -oz * way, az = ox * way, bits: CatBit[] = [];
  // 난간을 따라 a, 바깥으로 b, 위로 up 만큼 떨어진 자리.
  const at = (a: number, b: number, up: number): Anchor => ({ x: bird.x + ax * a + ox * b, y: Math.max(0, bird.y + up), z: bird.z + az * a + oz * b });
  const eastward = ax * right[0] + az * right[1] >= 0, flap = Math.floor(t * 14) % 2 ? 'extra.birdUp' : 'extra.birdDown';
  if (t > 1.4 && t < 2.2) { const k = span(t, 1.4, 2.2); bits.push({ art: flap, ...at(-4.25 * (1 - k), 1.6 * (1 - k), 1.97 * (1 - catSoft(k)) + Math.sin(k * 9) * 0.06), flip: !eastward }); }
  else if (t >= 2.2 && t < 4.95) {
    const a = 0.22 * catSoft(span(t, 3.1, 3.25)) - 0.3 * catSoft(span(t, 4.1, 4.25)), up = 0.1 * (catHop(span(t, 3.1, 3.25)) + catHop(span(t, 4.1, 4.25)));
    bits.push({ art: 'extra.bird', ...at(a, 0, up), flip: t > 4.1 ? eastward : !eastward });
  } else if (t >= 4.95 && t < 6.3) { const k = span(t, 4.95, 6.3); bits.push({ art: flap, ...at(-0.08 + 3.83 * k, 2 * k, 2.77 * k ** 0.8), flip: !eastward }); }
  if (t > 5.05) {
    const f = span(t, 5.05, 7.25), place = at(-0.15 + Math.sin(f * 11) * 0.2 * (1 - f) + 0.12 * f, catLerp(-0.1, -1.15, f), 0);
    bits.push({ art: 'gift.1', ...place, y: bird.y * (1 - f) ** 0.9 + 0.3 * catHop(Math.min(1, f * 2)) * (1 - f), shade: f >= 1, fade: catClamp((until - now) / 500, 0, 1) });
  }
  return bits;
}

/** 유리를 친 자리에서 튀는 물방울 넷. since 는 친 뒤(초). */
export function catSplash(at: Anchor, right: readonly [number, number], since: number): CatBit[] {
  const k = since / 1.1, bits: CatBit[] = [];
  if (k <= 0 || k >= 1) return bits;
  for (let i = 0; i < 4; i++) if (k < 0.55 + i * 0.12) bits.push({ art: 'dot', x: at.x + right[0] * (i - 1.5) * 0.08, y: at.y + k * (0.24 + i * 0.05), z: at.z + right[1] * (i - 1.5) * 0.08, k: 1 + (i % 2), color: [214, 248, 255], fade: 0.9, lead: 0.1 });
  return bits;
}

// ─── 먼지와 속도 줄 ───

/** 바닥의 흙빛 둘. */
const DUST = [[232, 214, 180], [166, 140, 100]] as const satisfies readonly CatRgb[];
/** 한 번 인 먼지가 떠 있는 시간(초). */
export const CAT_DUST = 0.6;
/** 먼지: 그 자리에서 둥글게 퍼지며 떴다 가라앉는다. since 는 인 뒤(초), right 는 화면의 오른쪽(세계의 방향), tone 은 흙빛의 번호, big 은 점의 크기에 더할 만큼. */
export function catDust({ x, y, z }: Anchor, right: readonly [number, number], since: number, tone: 0 | 1 = 0, count = 6, big = 0): CatBit[] {
  const u = since / CAT_DUST;
  if (u <= 0 || u >= 1) return [];
  return Array.from({ length: count }, (_, i) => {
    const angle = i / count * Math.PI * 2 + 0.4 + tone, side = Math.cos(angle) * u * 0.42, near = Math.sin(angle) * u * 0.2 + 0.12;
    return { art: 'dot', x: x + right[0] * side - right[1] * near, y: y + 0.03 + Math.sin(u * Math.PI) * 0.14 * (1 + i % 2), z: z + right[1] * side + right[0] * near, k: 2 + i % 2 + big, color: DUST[tone], fade: 1 - u * u, lead: 0.1 };
  });
}
/** 바닥을 긁어 묻는 동안 앞발 밑에서 자꾸 이는 먼지. paws 는 앞발이 닿는 자리, since 는 파기 시작한 뒤(초). */
export function catDigDust(paws: Anchor, right: readonly [number, number], since: number): CatBit[] {
  return [0, 1, 2].flatMap((i) => { const at = since * 1.6 + i / 3; return at < 1 ? [] : catDust(paws, right, (at % 1) * CAT_DUST, i % 2 ? 1 : 0, 5, 1); });
}

/** 못 따라가게 빨라졌을 때 몸 뒤로 흘러가는 흰 줄 셋. dir 은 고양이가 보는 쪽(세계), flat 은 화면에서 옆을 보나, since 는 초. */
export function catStreaks({ x, y, z }: Anchor, dir: CatDir, sideways: boolean, since: number): CatBit[] {
  const [fx, fz] = CAT_STEP[dir];
  return [0, 1, 2].map((i) => {
    const k = (since * 5 + i * 0.4) % 1, back = 0.62 + k * 0.5, aside = sideways ? 0 : (i - 1) * 0.14;
    return { art: 'dash', turn: sideways ? 0 : 1, x: x - fx * back + fz * aside, y: y + 0.16 + (sideways ? i * 0.12 : 0.1), z: z - fz * back - fx * aside, color: [255, 255, 255] as const, fade: 0.6 * Math.min(1, (1 - k) * 3) };
  });
}

// ─── 잡동사니 ───

/** 바닥에 닿는 순간 튀는 점 다섯. hit 는 0~1. */
function burst(at: Anchor, hit: number): CatBit[] {
  return Array.from({ length: 5 }, (_, i) => {
    const angle = Math.PI * (0.08 + 0.84 * i / 4), far = 4 + 7 * hit;
    return { art: 'dot2', ...at, u: Math.round(Math.cos(angle) * far), v: Math.round(Math.sin(angle) * far * 0.8), color: [255, 233, 196] as const, fade: 1 - 0.8 * hit, lead: 0.05 };
  });
}

/** 떨어지는 것과 바닥에 있는 것들. */
export function catLitterBits(litter: CatLitter, now: number): CatBit[] {
  const out: CatBit[] = [];
  for (const { fall, x, y, z, turn, done, hit, fade } of litter.seen(now)) {
    out.push({ art: `clutter.${fall.name}`, turn, x, y, z, k: 2, fade, shade: done || y < 0.4 });
    if (hit >= 0) out.push(...burst({ x, y: 0, z }, hit));
  }
  return out;
}
/** 책상 물건이 바닥에 닿는 순간(물건의 그림은 물건 쪽이 그린다). */
export const catBurst = burst;
