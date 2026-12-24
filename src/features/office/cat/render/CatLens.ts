/**
 * 사진 모드의 렌즈 앞에 불쑥 올라오는 까만 고양이의 얼굴 — 사진을 찍는 사람의 화면과 그 사진에만 있고 아무것도 보내지 않는다.
 *
 * 때: 3초 타이머로 찍으면 찍히는 순간에 꼭 올라와 있고, 그 밖에는 사진 모드를 켜 둔 동안 가끔 들여다본다. 올라오기 전에 사무실의 고양이는 화면 앞쪽으로
 * 걸어 나오며 옅어지고(OfficeCat.ts 의 leaving), 얼굴이 내려가면 있던 데에 다시 나타난다. 누가 데리고 있으면 가지 않는다.
 *
 * 그림: 도트 그림을 제 크기대로 작은 그림판에 그려 두고 화면 점의 정수 배로 키워 얹는다. 오르내리는 것은 transform 뿐이다. 사진에는 같은 자리에 찍는다.
 * 얼굴의 각도와 눈은 한솔이 확정한 시안(docs/superpowers/mockups/2026-12-24-office-kitten/scenes.js 의 photo)의 숫자다.
 */
import { CAT_SIZE, drawCat } from '../art/catArt.ts';
import { catClamp, catLerp, catSoft } from '../catDice.ts';

/** 때(ms): 처음 들여다보기까지 · 다시 들여다보기까지 · 머무는 동안 · 사무실에서 걸어 나가기 · 옅어지기 · 올라오기 · 내려가기 · 다시 나타나기 · 찍기 앞의 여유 · 찍은 뒤. */
const TIMES = { first: [4_000, 9_000], again: [12_000, 20_000], stay: [3_200, 4_600], out: 900, fade: 260, up: 340, down: 300, back: 260, spare: 120, after: 1_200 } as const;
/** 머리의 높이(화면 높이에서의 몫, 좁은 화면에서는 너비에서의 몫) · 그것이 그림에서 차지하는 점의 수 · 가운데와 발의 자리(발은 화면 아래에 있다) · 내려가는 만큼. */
const FACE = { tall: 0.4, wide: 0.46, dots: 28, mid: 0.27, foot: 1.18, away: 0.55 } as const;
/** 두 번 깜빡이는 때(올라온 뒤 초). */
const BLINKS = [[1.5, 1.62], [1.8, 1.9]] as const;

export interface CatLensTurn {
  /** 사무실의 고양이가 걸어 나온 정도(0~1)와 남은 진하기. */
  walk: number; alpha: number;
  /** 얼굴이 떠 있거나 곧 뜬다: 아기 고양이가 등을 돌린다. */
  taken: boolean;
}
const HERE: CatLensTurn = { walk: 0, alpha: 1, taken: false };

/** 얼굴을 얹을 데. host 는 사무실 그림판(canvas)이 든 곳이다. */
export interface CatLensPort { host: HTMLElement; canvas: HTMLCanvasElement; reduce(): boolean }

export class CatLens {
  private readonly port: CatLensPort;
  private sheet: HTMLCanvasElement | null = null;
  /** 다음에 들여다볼 때 · 얼굴이 올라오기 시작하는 때 · 내려가기 시작하는 때(performance.now). 사진 모드가 아니면 null. */
  private plan: { next: number; from: number; until: number } | null = null;
  /** 그려 둔 눈(감았으면 false). */
  private open: boolean | null = null;
  /** 다음에 달라질 때까지(ms). */
  next = Infinity;

  constructor(port: CatLensPort) { this.port = port; }

  start(perf: number): void { this.plan = { next: perf + this.some(TIMES.first), from: Infinity, until: Infinity }; }
  stop(): void { this.plan = null; this.next = Infinity; if (this.sheet) this.sheet.hidden = true; }
  /** 타이머가 at 에 찍는다. null 이면 타이머가 없다(찍었거나 그만두었다). */
  cue(at: number | null, perf: number): void {
    const { plan } = this;
    if (!plan) return;
    if (at === null) { if (perf < plan.from) this.rest(perf); else plan.until = Math.min(plan.until, perf + TIMES.after); return; }
    if (perf < plan.from - TIMES.out || perf >= plan.until) plan.from = at - TIMES.up - TIMES.spare;
    plan.until = at + TIMES.after;
  }

  /** 한 장. can 은 고양이가 갈 수 있나(누가 데리고 있지 않다). */
  step(perf: number, can: boolean): CatLensTurn {
    const { plan } = this, reduce = this.port.reduce();
    if (!plan) return HERE;
    if (plan.from === Infinity) {
      if (perf < plan.next) { this.next = plan.next - perf; return HERE; }
      if (!can) { plan.next = perf + this.some(TIMES.first); this.next = plan.next - perf; return HERE; }
      plan.from = perf + (reduce ? 0 : TIMES.out); plan.until = plan.from + this.some(TIMES.stay);
    } else if (!can) { if (perf < plan.from) { this.rest(perf); return HERE; } plan.until = Math.min(plan.until, perf); }
    const { from, until } = plan, gone = until + (reduce ? 0 : TIMES.down);
    if (perf >= gone + (reduce ? 0 : TIMES.back)) { this.show(perf); this.rest(perf); return HERE; }
    this.show(perf);
    const still = perf >= from + TIMES.up && perf < until;
    this.next = perf < from - TIMES.out ? from - TIMES.out - perf : still ? Math.min(60, until - perf) : reduce ? 60 : 0;
    if (reduce) return perf >= from && perf < until ? { walk: 0, alpha: 0, taken: true } : HERE;
    return {
      walk: perf < from ? catClamp((perf - from + TIMES.out) / TIMES.out, 0, 1) : 0, taken: perf >= from - TIMES.out && perf < until,
      alpha: perf < from ? catClamp((from - perf) / TIMES.fade, 0, 1) : perf < gone ? 0 : catClamp((perf - gone) / TIMES.back, 0, 1),
    };
  }

  /** 찍은 그림(사무실 그림판과 같은 크기)에 지금의 얼굴을 얹는다. 얹었으면 true. */
  stamp(photo: HTMLCanvasElement): boolean {
    const perf = performance.now(), k = this.risen(perf), over = k > 0 ? photo.getContext('2d') : null;
    if (!over) return false;
    const sheet = this.paint(perf), { x, y, dot } = this.at(photo.width, photo.height, k);
    if (!sheet) return false;
    over.imageSmoothingEnabled = false;
    over.drawImage(sheet, x, y, CAT_SIZE.w * dot, CAT_SIZE.h * dot);
    return true;
  }

  dispose(): void { this.plan = null; this.sheet?.remove(); this.sheet = null; }

  private some([least, most]: readonly [number, number]): number { return catLerp(least, most, Math.random()); }
  private rest(perf: number): void { if (this.plan) this.plan = { next: perf + this.some(TIMES.again), from: Infinity, until: Infinity }; this.next = this.plan ? this.plan.next - perf : Infinity; if (this.sheet) this.sheet.hidden = true; }

  /** 얼굴이 올라온 정도(0~1). */
  private risen(perf: number): number {
    const { from, until } = this.plan ?? { from: Infinity, until: Infinity };
    if (perf < from) return 0;
    if (this.port.reduce()) return perf < until ? 1 : 0;
    return catSoft(catClamp((perf - from) / TIMES.up, 0, 1)) * (1 - catSoft(catClamp((perf - until) / TIMES.down, 0, 1)));
  }
  /** 그 크기의 그림판에서의 자리(왼쪽 위)와 한 점의 크기. */
  private at(w: number, h: number, k: number): { x: number; y: number; dot: number } {
    const dot = Math.max(2, Math.round(Math.min(h * FACE.tall, w * FACE.wide) / FACE.dots));
    return { dot, x: Math.round(w * FACE.mid) - CAT_SIZE.ox * dot, y: Math.round(h * (FACE.foot + (1 - k) * FACE.away)) - CAT_SIZE.oy * dot };
  }
  /** 지금의 눈으로 그려 둔 작은 그림. */
  private paint(perf: number): HTMLCanvasElement | null {
    const since = (perf - (this.plan?.from ?? perf)) / 1000, open = !BLINKS.some(([from, until]) => since >= from && since < until), sheet = this.sheet ??= this.make(), under = sheet.getContext('2d');
    if (!under) return null;
    if (this.open !== open) {
      const { w, h, data } = drawCat('gaze', 0, 1, { up: 0.02, eyes: { open: open ? 1 : 0.08, pupil: 1.02 } }), image = under.createImageData(w, h);
      image.data.set(data);
      under.putImageData(image, 0, 0);
      this.open = open;
    }
    return sheet;
  }
  private make(): HTMLCanvasElement {
    const sheet = document.createElement('canvas');
    sheet.width = CAT_SIZE.w; sheet.height = CAT_SIZE.h; sheet.className = 'office-cat-lens'; sheet.hidden = true;
    sheet.setAttribute('aria-hidden', 'true');
    this.port.host.append(sheet);
    this.open = null;
    return sheet;
  }
  private show(perf: number): void {
    const k = this.risen(perf);
    if (k <= 0) { if (this.sheet) this.sheet.hidden = true; return; }
    const sheet = this.paint(perf), { canvas } = this.port, one = canvas.clientWidth / canvas.width || 1, { x, y, dot } = this.at(canvas.width, canvas.height, k);
    if (!sheet) return;
    sheet.hidden = false;
    sheet.style.width = `${CAT_SIZE.w * dot * one}px`; sheet.style.height = `${CAT_SIZE.h * dot * one}px`;
    sheet.style.transform = `translate(${x * one}px, ${y * one}px)`;
  }
}
