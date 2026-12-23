/**
 * 고양이의 목소리 — 어느 소리가 이 고양이의 야옹 · 대답 · 골골인지, 어느 몸짓에서 언제 나는지, 울 때 입이 얼마나 벌어지는지, 얼마나 멀리 들리는지.
 * 소리를 짓는 것은 catVoice.ts, 트는 것은 CatSound.ts, 때맞춰 내는 것은 CatChoir.ts 다. 여기에는 시계도 스피커도 없다.
 */
import type { CatFace } from '../art/catKit.ts';
import { catTypingLong } from '../catHabits.ts';
import type { CatPoint } from '../catLand.ts';
import type { CatFall } from '../catMess.ts';
import type { CatCry, CatStep } from '../catPlan.ts';
import { CAT_VOICE_RATE, catVoice } from './catVoice.ts';
import type { CatThroat, CatVoice } from './catVoice.ts';

/**
 * 고른 목소리. 한솔이 들어 보고 정했다(2026-12-24 — 여린 냐앙 · 프르릉? · 느긋한 골골, 아주 낮게, 자판 소리는 뺀다). null · false 는 넣지 않은 소리이고,
 * throat 은 울음의 높이와 걸걸함, loud 는 전체 크기(0~1)다.
 */
export const CAT_PICKED: Readonly<Record<CatCry | 'purr', CatVoice | null> & { keys: boolean; rustle: boolean; throat: CatThroat; loud: number }> = {
  meow: 'meowThin', ask: 'askRoll', purr: 'purrSoft', hiss: 'hiss', keys: false, rustle: true, throat: { high: 0.84, rough: 0 }, loud: 0.5,
};

/** 낼 소리 하나: 무엇이 언제(고양이의 시계, ms) 어디에서 나나. */
export interface CatCue { key: string; at: number; from: CatPoint; voice: CatVoice; gain: number; rate: number }

/** 자판이 한 번 눌리는 소리의 사이(ms)와, 상자의 바닥에 발이 닿기 바로 앞(ms). */
const MASH = 1_000, LAND = 40;

/** 그 줄에서 나는 소리들. */
export function catCuesOf(step: CatStep, picked = CAT_PICKED): CatCue[] {
  const { t0, t1, move, voice, type, to, spot } = step, from = { x: step.x, z: step.z }, name = `${Math.round(t0)}|${move}`, cues: CatCue[] = [];
  voice?.forEach(([cry, late], i) => { const one = picked[cry]; if (one) cues.push({ key: `${name}|${i}`, at: t0 + late, from, voice: one, gain: 1, rate: 1 }); });
  // 깔고 누운 자판은 글자가 쳐지는 동안 운다.
  if (type !== undefined && picked.keys) for (let i = 0, long = catTypingLong(type); long - i * MASH > MASH / 2; i++) cues.push({ key: `${name}|k${i}`, at: t0 + i * MASH, from, voice: 'keys', gain: 1 - i * 0.1, rate: 1 - (i % 2) * 0.04 });
  // 상자로 뛰어들 때는 닿으면서, 나올 때는 떠나면서.
  if (move === 'leap' && spot?.kind === 'box' && to && picked.rustle) cues.push({ key: `${name}|r`, at: to.y > step.y ? t1 - LAND : t0, from: to, voice: 'rustle', gain: to.y > step.y ? 1 : 0.8, rate: to.y > step.y ? 1 : 1.06 });
  return cues;
}

/** 물건마다 바닥에 닿는 소리: 잡동사니의 이름과 책상 소품의 종류. 적지 않은 것은 작은 장난감 소리다. */
const DROPS: Readonly<Record<string, CatVoice>> = {
  paper: 'dropPaper', receipt: 'dropPaper', feather: 'dropPaper', leaf: 'dropPaper', pen: 'dropTick', clip: 'dropTick', button: 'dropTick', eraser: 'dropTick', cup: 'dropCup',
  bookR: 'dropBook', bookB: 'dropBook', bookG: 'dropBook', mug: 'dropCup', tumbler: 'dropCup', pot: 'dropCup', books: 'dropBook',
};
/** 닿고 튀는 때(떨어지는 시간에서의 몫, catMess.ts 의 catFallAt 과 같다)와 그때의 크기. */
const BOUNCES = [[0.44, 1], [0.72, 0.38], [0.86, 0.14]] as const;

/** 떨어지는 것 하나의 소리들: 닿을 때와 튈 때마다, 튈수록 작게. 종이는 떠나면서 한 번 바스락거린다. */
export function catCuesOfFall(fall: CatFall): CatCue[] {
  const voice = DROPS[fall.name ?? fall.of?.[1] ?? ''] ?? 'dropThing', key = `${fall.id}@${Math.round(fall.at)}`;
  if (voice === 'dropPaper') return [{ key, at: fall.at, from: fall.to, voice, gain: 1, rate: 1 }];
  return BOUNCES.map(([part, gain], i) => ({ key: `${key}#${i}`, at: fall.at + fall.long * part * 1000, from: fall.to, voice, gain, rate: 1 + (1 - gain) * 0.09 }));
}
/** 바닥에 다 닿고 나서도 이만큼(ms)은 소리를 찾아본다. */
export const CAT_FALL_TAIL = 700;

// ─── 입 ───

/** 울 때의 얼굴: 벌린 입과, 목소리마다의 눈. */
export interface CatSinging { mouth: CatFace['mouth']; eyes?: { open: number } }
const EYES: Partial<Record<CatVoice, number>> = { meowSly: 0.68, meowGruff: 0.55, askFlat: 0.6 };
/** 크기의 모양을 재는 사이(1초에 몇 번)와, 입을 활짝 · 조금 벌리는 크기(가장 클 때가 1). */
const SHAPE = 30, WIDE = 0.5, AJAR = 0.16;

const shapes = new Map<CatVoice, readonly number[]>();
/** 소리의 크기가 그리는 모양(0~1). 입이 이만큼 벌어진다. */
function shapeOf(voice: CatVoice): readonly number[] {
  const had = shapes.get(voice);
  if (had) return had;
  const data = catVoice(voice, CAT_PICKED.throat), hop = CAT_VOICE_RATE / SHAPE, out: number[] = [];
  for (let from = 0; from < data.length; from += hop) {
    let sum = 0, many = 0;
    for (let i = Math.floor(from); i < Math.min(data.length, from + hop); i++) { sum += data[i] * data[i]; many++; }
    out.push(Math.sqrt(sum / Math.max(1, many)));
  }
  const top = Math.max(...out, 1e-9), made = out.map((value) => value / top);
  shapes.set(voice, made);
  return made;
}

/** 지금 울고 있으면 그 얼굴. 소리를 끈 화면에서도 입은 벌어진다. still(움직임 '최소')이면 우는 동안 조금 벌린 채로 있다. */
export function catSinging(step: CatStep, now: number, still: boolean): CatSinging | null {
  for (const [cry, late] of step.voice ?? []) {
    const since = now - step.t0 - late, voice = CAT_PICKED[cry];
    if (since < 0 || !voice) continue;
    const loud = shapeOf(voice)[Math.floor(since / 1000 * SHAPE)];
    if (loud === undefined) continue;
    const eyes = EYES[voice], face = eyes === undefined ? {} : { eyes: { open: eyes } };
    // 목을 굴리는 대답은 입을 다문 채 낸다.
    return { mouth: voice === 'askRoll' || loud <= AJAR ? 'w' : loud > WIDE && !still ? 'yawn' : 'tongue', ...face };
  }
  return null;
}

// ─── 얼마나 멀리 ───

export interface CatHeard { gain: number; pan: number }
/** 이만큼(칸)까지는 그대로 들리고, 거기서 half 칸 더 멀면 절반이 된다. side 칸 옆이면 한쪽으로 가장 치우친다. */
const NEAR = 1.5, HALF = 5, SIDE = 11, LEAN = 0.7;
/** 같은 방 · 벽 너머 · 유리문 너머(실내와 테라스). */
const WALL = { room: 1, wall: 0.45, glass: 0.22 } as const;
export type CatWall = keyof typeof WALL;

/** 나에게서 far 칸 떨어져, 화면의 오른쪽으로 side 칸 비켜난 데서 나는 소리. */
export function catHeard(far: number, side: number, wall: CatWall): CatHeard {
  return { gain: WALL[wall] / (1 + (Math.max(0, far - NEAR) / HALF) ** 1.6), pan: Math.max(-LEAN, Math.min(LEAN, side / SIDE)) };
}
