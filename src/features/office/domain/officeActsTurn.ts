/**
 * 지금 하는 일 → 도는 칸 줄(동작). 나와 동료의 재생기(render/BaeMotion.ts)가 한 사람에 하나씩 쓴다. 화면 · three 를 모른다.
 *
 * **일이 먼저이고 그림은 뒤따른다.** 여기로는 이미 일어난 것만 들어온다: 무대가 그 사람을 그리려고 아는 것(OfficeDoing)과 방금 한 일(want).
 * 일을 시작하거나 미루거나 끝낼 길이 없다. 그린 것이 짧으면 다음 차례로 돌아가고, 길면 일이 끝날 때 잘린다.
 *
 * 차례(위가 이긴다). 그리지 않은 것은 건너뛰고 다음을 본다 — 다만 '여기까지'인 줄은 그리지 않았어도 거기서 멈춘다(지금 그림 그대로).
 * 그렸는지는 **지금 화면에 보이는 방향**으로 본다(표정 줄 · 쓰는 것 줄은 모든 방향의 것이다 — 줄만 있으면 몸은 원래 그림 그대로다): 앞만 그린 걷기로 옆을 걸으면 선 채 미끄러지지 않고 원래의 걷는 그림이 나온다.
 *   1 그대로 두는 장면(keep)                                              여기까지
 *   2 들려 있기 · 날아가기(여기까지), 들기
 *   3 러닝머신(없으면 달리기 → 걷기) · 벤치프레스                             여기까지
 *   4 점프
 *   5 걷기 · 달리기(없으면 걷기를 1.6배 빠르게)                               여기까지
 *   6 한 번 하는 것 — 새것이 앞의 것을 바꾼다. 위의 차례에 밀린 것은 버린다(멈춘 뒤에 뒤늦게 나오지 않는다).
 *     방구 · 라이터는 서 있는 그림이라, 앉아 있기를 그린 사람이 앉아서 하면 앉은 모습이 이어진다(의자 위에 벌떡 선 그림이 끼지 않게)
 *   7 손잡기 · 앉아 있기 · 담배(서서)
 *   8 서 있기
 * 버릇은 앉아 있기 · 서 있기 차례에서 20~60초마다 한 번 나오고, 무엇에든 밀린다. 때는 PC 마다 다르다(꾸밈이다 — 알리지 않는다).
 */
import { OFFICE_CLIP, OFFICE_CLIPS, officeOnceClip } from './officeActs.ts';
import type { OfficeOnce } from './officeActs.ts';
import { OFFICE_ANIMATION_FPS } from './officeAnimation.ts';
import type { OfficeAnimationSlot, OfficeAnimationStore } from './officeAnimation.ts';
import type { OfficeFacing } from '../../../shared/officeLayout.ts';

/** keep: 쓰러짐 · 튀어 오름 · 장외 · 변기 · 얼음땡 · 맞아 구르기 · 꾸미는 동안(그린 것을 쓰지 않는다). */
export type OfficeScene = 'keep' | 'carried' | 'flung' | 'carry' | 'treadmill' | 'bench' | 'hand';
/** 이 장에 그 사람이 하고 있는 일. */
export interface OfficeDoing {
  scene: OfficeScene | null;
  /** 뛰어올라 있다(Space). */
  jump: boolean;
  moving: boolean; running: boolean;
  /** 의자에 앉아 있다(내 자리 · 소파 · 게임 탁자 · 끌리는 의자). */
  seated: boolean;
  smoking: boolean;
}
export const OFFICE_IDLE: OfficeDoing = { scene: null, jump: false, moving: false, running: false, seated: false, smoking: false };

/**
 * 도는 칸 줄 하나. 저절로 되풀이하는 것(서 있기 · 앉아 있기)은 모두가 같은 초당 12칸 시계의 눈금에서 세고(shared, start = 시작한 눈금 — 스무 명이
 * 앉아 있어도 사무실은 1초에 12번보다 더 그리지 않는다), 누르거나 움직여 시작하는 것은 그 순간부터 센다(start = 시작한 시각).
 * auto: 저절로 나온 한 번(버릇). rate: 이만큼 빠르게 센다.
 */
export interface OfficeActRun { clip: number; once: boolean; auto: boolean; shared: boolean; rate: number; start: number; slot: OfficeAnimationSlot }

/** 한 칸의 길이(ms)와, 이만큼의 시간이 몇 칸인가. */
const CELL_MS = 1000 / OFFICE_ANIMATION_FPS;
export const officeTicks = (ms: number) => Math.floor(ms / CELL_MS + 1e-6);
/** 걸음이 늦게 멈추는 동료를 기다려 주는 시간. */
const WISH_MS = 1000;
/** 버릇이 나오는 사이(ms). 정한 때에서 이만큼(late) 넘게 지났으면 가려져 있던 것이다 — 돌아온 첫 장에 모두가 한꺼번에 하지 않게 다시 정한다. */
export const OFFICE_HABIT = { from: 20_000, to: 60_000, late: 1000 } as const;
/** 달리기를 걷기로 대신할 때의 빠르기. */
export const OFFICE_RUN_RATE = 1.6;

export class OfficeActsTurn {
  /** 도는 것. 켜지 않았거나 그리지 않은 되풀이도 들고 있는다(보일지는 step 의 답이 정한다). */
  private run: OfficeActRun | null = null;
  private wish: { once: OfficeOnce; by: number; wait: boolean } | null = null;
  /** 앞 장: 6번 아래의 차례까지 왔는가(open), 앉아 · 피우고 있었는가. 처음 보는 사람이면 null. */
  private was: { open: boolean; seated: boolean; smoking: boolean } | null = null;
  /** 그대로 두는 장면을 뺀 마지막 자세. 처음 보는 사람이 이미 앉아 있으면 앉는 동작 없이 앉아 있기부터 한다. */
  private posture: 'seat' | 'up' | null = null;
  /** 이번 점프의 그림을 다 했다. */
  private leapt = false;
  private habitAt = 0;

  /** 방금 이 일을 했다. wait: 서서 하는 일이라, 걷는 중으로 보이면 멈출 때까지 잠깐 기다린다(아니면 이번 장에 밀리면 버린다). */
  want(once: OfficeOnce, now: number, wait: boolean) { this.wish = { once, by: now + WISH_MS, wait }; }
  reset() {
    this.run = this.wish = this.was = this.posture = null;
    this.leapt = false;
    this.habitAt = 0;
  }

  /** 이 장에 돌 것. null 이면 걷는 그림 · 서 있는 그림 그대로다. dir: 지금 화면에 보이는 방향. */
  step(doing: OfficeDoing, dir: OfficeFacing, animation: OfficeAnimationStore, now: number, reduce: boolean): OfficeActRun | null {
    const { slots } = animation.getState(), { was } = this, { seated, smoking } = doing;
    const has = (clip: number) => !!slots[clip]?.enabled && animation.made(clip, dir);
    const start = (clip: number, more: Partial<OfficeActRun> = {}): OfficeActRun => ({ clip, once: false, auto: false, shared: false, rate: 1, start: now, slot: slots[clip], ...more });
    const over = (run: OfficeActRun) => officeTicks(now - run.start) >= run.slot.length;
    // 고쳤거나 다른 옷의 동작으로 바뀌었다.
    if (this.run && slots[this.run.clip] !== this.run.slot) this.run = null;
    if (!doing.jump) this.leapt = false;
    else if (this.run?.clip === OFFICE_CLIP.JUMP && over(this.run)) this.leapt = true;

    const upper = this.upper(doing, has), before = this.posture;
    this.was = { open: upper === undefined, seated, smoking };
    if (doing.scene !== 'keep') this.posture = seated ? 'seat' : 'up';
    if (upper !== undefined) {
      this.habitAt = 0;
      if (this.wish && (!this.wish.wait || now > this.wish.by)) this.wish = null;
      if (!upper) return this.run = null;
      const { clip, rate } = upper;
      if (this.run?.clip !== clip) this.run = start(clip, { rate, once: clip === OFFICE_CLIP.JUMP });
      // 걷다가 달린다(같은 그림): 보던 칸에서 이어서 빨라진다.
      else if (this.run.rate !== rate) this.run = { ...this.run, rate, start: now - (now - this.run.start) * this.run.rate / rate };
      return this.run;
    }

    // 앞 장에 위의 차례였거나 앉고 일어섰으면, 하던 것은 거기서 잘렸다.
    const cut = !was?.open || was.seated !== seated;
    if (cut) this.run = null;
    // 다 했거나, 도중에 그리지 않은 쪽으로 돌아섰다.
    if (this.run?.once && (over(this.run) || !has(this.run.clip))) this.run = null;
    if (this.wish) {
      const clip = officeOnceClip(this.wish.once, seated);
      if (now <= this.wish.by && has(clip) && !(seated && !OFFICE_CLIPS[clip].seated && has(OFFICE_CLIP.SIT))) this.run = start(clip, { once: true });
      this.wish = null;
    }
    const rest = doing.scene === 'hand' && has(OFFICE_CLIP.HAND) ? OFFICE_CLIP.HAND : seated ? OFFICE_CLIP.SIT : smoking && has(OFFICE_CLIP.SMOKE) ? OFFICE_CLIP.SMOKE : OFFICE_CLIP.STAND;
    // 앉을 때 · 일어설 때 · 불붙일 때 · 끌 때: 하던 한 번이 있으면 그것이 먼저이고, 움직임을 줄였으면 앉고 일어서는 것은 하지 않는다.
    if (rest !== OFFICE_CLIP.HAND && (!this.run?.once || this.run.auto)) {
      const edge = seated ? (before === 'up' ? OFFICE_CLIP.SIT_START : null)
        : !was?.open ? null : was.seated ? OFFICE_CLIP.SIT_END : was.smoking !== smoking ? (smoking ? OFFICE_CLIP.SMOKE_START : OFFICE_CLIP.SMOKE_END) : null;
      if (edge !== null && has(edge) && !(reduce && (edge === OFFICE_CLIP.SIT_START || edge === OFFICE_CLIP.SIT_END))) this.run = start(edge, { once: true });
    }
    const shared = rest === OFFICE_CLIP.SIT || rest === OFFICE_CLIP.STAND;
    if (!this.run || (this.run.once ? this.run.auto && !shared : this.run.clip !== rest)) {
      this.run = start(rest, shared ? { shared, start: officeTicks(now) } : {});
      this.habitAt = 0;
    }
    const habit = seated ? OFFICE_CLIP.SEAT_HABIT : OFFICE_CLIP.HABIT;
    if (this.run.once || !shared || reduce || !has(habit)) this.habitAt = 0;
    else if (!this.habitAt || now > this.habitAt + OFFICE_HABIT.late) this.habitAt = now + OFFICE_HABIT.from + Math.random() * (OFFICE_HABIT.to - OFFICE_HABIT.from);
    else if (now >= this.habitAt) { this.run = start(habit, { once: true, auto: true }); this.habitAt = 0; }
    return this.run.once || has(this.run.clip) ? this.run : null;
  }

  /** 차례 1~5. undefined 면 아래 차례를 본다. null 이면 여기까지인데 그리지 않았다. */
  private upper({ scene, jump, moving, running, seated }: OfficeDoing, has: (clip: number) => boolean): { clip: number; rate: number } | null | undefined {
    const one = (clip: number, rate = 1) => (has(clip) ? { clip, rate } : null);
    const run = () => one(OFFICE_CLIP.RUN) ?? one(OFFICE_CLIP.WALK, OFFICE_RUN_RATE);
    if (scene === 'keep') return null;
    if (scene === 'carried') return one(OFFICE_CLIP.CARRIED);
    if (scene === 'flung') return one(OFFICE_CLIP.FLUNG);
    if (scene === 'carry' && has(OFFICE_CLIP.CARRY)) return one(OFFICE_CLIP.CARRY);
    if (scene === 'treadmill') return one(OFFICE_CLIP.TREADMILL) ?? run();
    if (scene === 'bench') return one(OFFICE_CLIP.BENCH);
    if (jump && !this.leapt && has(OFFICE_CLIP.JUMP)) return one(OFFICE_CLIP.JUMP);
    if (moving && !seated) return running ? run() : one(OFFICE_CLIP.WALK);
    return undefined;
  }

  /** 도는 것의 지금 칸. 움직임을 줄였으면 앉아 있기는 첫 칸에 멈춘다(숨쉬기와, 누르거나 움직여 시작한 것은 그대로 돈다). */
  frame(run: OfficeActRun, now: number, reduce: boolean): number {
    if (run.once) return officeTicks(now - run.start);
    if (run.shared) return reduce && run.clip === OFFICE_CLIP.SIT ? 0 : (officeTicks(now) - run.start) % run.slot.length;
    return officeTicks((now - run.start) * run.rate) % run.slot.length;
  }

  /** 다음에 바뀔 시각(ms). 바뀔 일이 없으면 0 — 멈춘 사무실은 그때까지 잔다. */
  due(run: OfficeActRun | null, now: number, reduce: boolean, animation: OfficeAnimationStore): number {
    const next = run ? this.next(run, now, reduce, animation) : 0;
    return this.habitAt && (!next || this.habitAt < next) ? this.habitAt : next;
  }
  private next(run: OfficeActRun, now: number, reduce: boolean, animation: OfficeAnimationStore): number {
    const frame = this.frame(run, now, reduce), cells = animation.nextChange(run.clip, frame), { length } = run.slot;
    if (run.once) return run.start + Math.min(length, frame + (cells || length)) * CELL_MS;
    if (!cells || (reduce && run.clip === OFFICE_CLIP.SIT)) return 0;
    if (run.shared) return (officeTicks(now) + cells) * CELL_MS;
    return run.start + (officeTicks((now - run.start) * run.rate) + cells) * CELL_MS / run.rate;
  }
}
