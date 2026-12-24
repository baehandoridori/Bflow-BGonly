/**
 * 고양이가 나르는 쪽지 — 입에 문 것 · 세수하거나 눕느라 곁에 내려놓은 것 · 사람의 손에서 입으로, 입에서 책상으로 가는 것이 화면의 어디에 있나.
 * 무엇을 물고 있는지는 catMail.ts, 언제 어디로 가는지는 계획(catAnchor.ts 의 CatPaper)이 정한다. three 도 DOM 도 없다. 자리와 걸리는 시간은 한솔이 확정한
 * 시안(docs/superpowers/mockups/2026-12-24-office-kitten/scenes.js 의 mail)의 것이다.
 */
import { OFFICE_CAT_PAPERS } from '../../../../shared/officeCat.ts';
import { CAT_DOTS, catHeadOf } from '../art/catArt.ts';
import type { CatMove } from '../art/catArt.ts';
import type { CatPaper, CatPlay } from '../catAnchor.ts';
import { catClamp, catFar, catLerp, catSoft } from '../catDice.ts';
import type { CatShown } from '../catFollow.ts';
import type { CatLetter } from '../catMail.ts';
import { CAT_MAIL } from '../catOften.ts';
import type { CatPlace } from '../catPlan.ts';
import type { CatBit } from './catExtras.ts';
import { catSpotOn } from './catFrames.ts';
import type { CatFrame } from './catFrames.ts';
import type { CatHeld, CatPosed } from './catManner.ts';

/** 머리의 한가운데에서 입 앞까지(앞 · 위, 고양이의 도트)와, 문 데에서 쪽지의 아래 끝까지. */
const MUZZLE = [11.2, -4.9] as const, HANG = 4;
/** 쪽지를 물고 있을 수 있는 자세. 나머지(세수 · 눕기 · 기지개 · 툭툭 …)에서는 내려놓는다. */
const BITING: ReadonlySet<CatMove> = new Set(['walk', 'run', 'stand', 'gaze', 'sit', 'leap', 'skid', 'spot', 'dangle', 'puff', 'wiggle']);
/** 곁의 바닥: 화면의 오른쪽 · 앞으로 몇 칸. 가구 위거나 곁이 막혔으면 몸에 붙여 둔다. */
const BESIDE = { floor: [0.5, 0.2], tight: [0.2, 0.16] } as const;
/** 내려놓고 다시 무는 데 걸리는 시간(ms) · 여러 장이면 이만큼씩(도트) 비켜 이만큼까지 보인다. */
const LAY = 170, FAN = { by: 2, most: 3 } as const;
/** 책상에 붙은 쪽지가 배달을 마칠 때까지 남아 있다가 옅어지는 시간(ms) · 사람의 손에 있는 쪽지는 그 사람이 이만큼(칸) 넘게 가 버리면 처음 자리에 둔다. */
const FADE = 260, GONE = 2.4;

export interface CatLettersSense {
  now: number; dt: number; yaw: number; reduce: boolean;
  shown: CatShown | null; posed: CatPosed | null; held: CatHeld | null;
  /** 물고 있는 것들(먼저 갈 것이 앞). */
  letters: readonly CatLetter[];
  play: CatPlay | null;
  /** 그 바닥이 비어 있나 · 보고 있는 공간인가 · 그 사람이 지금 그려진 자리. */
  clear(x: number, z: number): boolean;
  shows(x: number, z: number): boolean;
  pose(u: string): CatPlace | null;
  /** 그 책상에 쪽지가 한 장 더 붙으면 설 자리와, 지금 붙어 있는 장수. */
  pin(desk: string): (CatPlace & { papers: number }) | null;
}

const artOf = (g: number): string => `kit.note-${OFFICE_CAT_PAPERS[g] ?? OFFICE_CAT_PAPERS[0]}`;

/** 입에 문 쪽지의 아래 가운데가 발에서 얼마나 떨어져 보이나(도트). 고개를 숙이고 돌리는 대로 따라간다. */
export function catMouthOn({ move, t, dir, opts, mod }: Omit<CatFrame, 'key' | 'next'>): { u: number; v: number } {
  const [x, y, z] = catHeadOf(move, t, opts), gaze = move === 'gaze', pitch = Number(mod?.hp ?? (gaze ? opts.up ?? 0.34 : 0)), turn = Number(mod?.hy ?? (gaze ? opts.side ?? 0 : 0));
  const cos = Math.cos(pitch), sin = Math.sin(pitch), out = MUZZLE[0] * cos - MUZZLE[1] * sin, up = MUZZLE[1] * cos + MUZZLE[0] * sin;
  return catSpotOn(dir, [x + out * Math.cos(turn), y + up - HANG, z + out * Math.sin(turn)]);
}

export class CatLetters {
  /** 곁에 내려놓은 정도(0 이 입, 1 이 바닥)와, 내려놓은 자리(고양이에서 떨어진 칸). */
  private laid = 0;
  private spot: { x: number; z: number; from: string } | null = null;
  /** 배달(소식의 번호)마다 붙일 자리와 그때 붙어 있던 장수, 진짜 쪽지가 나타난 때. 자리는 처음 본 것을 지킨다(진짜가 오면 다음 자리가 옆으로 간다). */
  private pinned: { n: number; at: CatPlace; papers: number; gone: number } | null = null;
  /** 자리를 옮기는 중이다(다음 장을 바로 그린다). */
  moving = false;

  step(sense: CatLettersSense): CatBit[] {
    const { now, shown, posed, play } = sense, paper = play?.paper, out: CatBit[] = [];
    this.moving = false;
    const mouth = shown && posed ? this.mouth(shown, posed, sense) : null, age = paper ? now - paper.at : -1, flies = !!paper && age >= 0 && age < CAT_MAIL.fly;
    // 받는 중인 것은 아직 입에 없다.
    const coming = flies && paper.from ? play.anchor.t + (play.anchor.w ?? 0) * 1000 : null, held = sense.letters.filter(({ g, due }) => coming === null || g !== paper?.g || Math.abs(due - coming) > 3_000).slice(0, FAN.most);
    if (mouth && shown) held.forEach(({ g }, i) => out.push({ ...mouth, art: artOf(g), u: (mouth.u ?? 0) + i * FAN.by, v: (mouth.v ?? 0) + i * FAN.by, lead: (mouth.lead ?? 0) - i * 0.01, fade: shown.alpha }));
    if (paper && play) { const bit = this.flight(paper, age, play, mouth, sense); if (bit && sense.shows(bit.x, bit.z)) out.push(bit); }
    return out;
  }

  /** 문 자리와 내려놓은 자리 사이의 어디. 상자 안에 있거나 얼굴에 달라붙어 있으면 보이지 않는다. */
  private mouth(shown: CatShown, posed: CatPosed, { dt, yaw, reduce, held, clear }: CatLettersSense): CatBit | null {
    const { frame } = posed, { step } = shown, lay = !BITING.has(shown.move), most = dt * 1000 / LAY;
    if (held === 'face' || step?.spot?.kind === 'box') { this.laid = lay ? 1 : 0; return null; }
    this.laid = reduce ? Number(lay) : catClamp(this.laid + (lay ? most : -most), 0, 1);
    this.moving = this.laid > 0 && this.laid < 1;
    const on = catMouthOn(frame), k = catSoft(this.laid), a = yaw * Math.PI / 2, cos = Math.cos(a), sin = Math.sin(a), x = shown.x + posed.dx, z = shown.z + posed.dz;
    const name = `${Math.round(shown.x * 10)}|${Math.round(shown.z * 10)}|${Math.round(yaw * 4)}`;
    if (lay && this.spot?.from !== name) {
      const [side, front] = shown.y > 0.05 || !clear(x + cos * BESIDE.floor[0] + sin * BESIDE.floor[1], z - sin * BESIDE.floor[0] + cos * BESIDE.floor[1]) ? BESIDE.tight : BESIDE.floor;
      this.spot = { x: cos * side + sin * front, z: -sin * side + cos * front, from: name };
    }
    const { spot } = this, away = frame.dir >= 3 && frame.dir <= 5;
    return { art: '', x: x + (spot?.x ?? 0) * k, y: shown.y + 0.02 * k, z: z + (spot?.z ?? 0) * k, u: Math.round((on.u + posed.u) * (1 - k)), v: Math.round((on.v + posed.v) * (1 - k)), lead: catLerp(posed.lead + (away ? -0.12 : 0.1), 0.02, k), shade: this.laid === 1 };
  }

  /** 손과 입과 책상 사이를 가는 한 장. 받기 전에는 사람의 손에, 붙인 뒤에는 책상에 있다. */
  private flight({ at, from, to, g }: CatPaper, age: number, { anchor, busy }: CatPlay, mouth: CatBit | null, { now, yaw, reduce, pose, pin }: CatLettersSense): CatBit | null {
    const a = yaw * Math.PI / 2, off = mouth && { x: mouth.x + Math.cos(a) * (mouth.u ?? 0) / CAT_DOTS, y: mouth.y + (mouth.v ?? 0) / CAT_DOTS, z: mouth.z - Math.sin(a) * (mouth.u ?? 0) / CAT_DOTS };
    const base = { art: artOf(g), lead: 0.2, bright: false }, k = reduce ? Number(age >= 0) : catSoft(catClamp(age / CAT_MAIL.fly, 0, 1));
    /** 사람의 손: 그 사람이 조금 움직였으면 손도 따라간다. */
    const hand = (at: CatPlace): CatPlace => { const who = pose(anchor.u), [x, z] = anchor.to ?? [at.x, at.z]; return who && catFar(who.x, who.z, x, z) < GONE ? { x: at.x + who.x - x, y: at.y, z: at.z + who.z - z } : at; };
    if (from) {
      const start = hand(from);
      if (age >= CAT_MAIL.fly || !off) return age < 0 ? { ...base, ...start } : null;
      if (k > 0 && k < 1) this.moving = true;
      return { ...base, x: catLerp(start.x, off.x, k), y: catLerp(start.y, off.y, k), z: catLerp(start.z, off.z, k) };
    }
    // 책상에 붙인 것은 진짜 쪽지가 그 자리에 나타날 때까지 거기 있다(늦어도 고양이가 뜰 때까지). 사람에게 돌려준 것은 그 사람이 받아 넣는다.
    const posts = anchor.a === 'post';
    if (!to || age < 0 || (!posts && age >= CAT_MAIL.fly)) return null;
    const put = posts && anchor.p ? pin(anchor.p) : null;
    if (put && this.pinned?.n !== anchor.n) this.pinned = { n: anchor.n, at: put, papers: put.papers, gone: Infinity };
    const goal = this.pinned?.n === anchor.n ? this.pinned : null;
    if (goal && put && put.papers > goal.papers) goal.gone = Math.min(goal.gone, Math.max(now, at + CAT_MAIL.fly));
    const fade = posts ? catClamp((Math.min(busy, (goal?.gone ?? Infinity) + FADE) - now) / FADE, 0, 1) : 1;
    if (fade === 0) return null;
    const end = posts ? goal?.at ?? to : hand(to), begin = off ?? end;
    if (k < 1 || fade < 1) this.moving = true;
    return { ...base, x: catLerp(begin.x, end.x, k), y: catLerp(begin.y, end.y, k), z: catLerp(begin.z, end.z, k), fade };
  }
}
