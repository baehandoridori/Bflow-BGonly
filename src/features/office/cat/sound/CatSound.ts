/**
 * 고양이의 소리를 튼다. 소리를 짓는 것은 catVoice.ts 이고, 여기는 그것을 스피커에 잇는다. 언제 무엇을 내는지는 부르는 쪽(CatChoir.ts)이 정한다.
 * 스피커는 낼 소리가 있을 때만 깨우고(wake) 한동안 조용하면 재운다(rest). 소리를 낼 수 없는 PC 면 조용히 넘어간다.
 */
import { CAT_THROAT, CAT_VOICE_RATE, catVoice } from './catVoice.ts';
import type { CatThroat, CatVoice } from './catVoice.ts';

export interface CatSay {
  /** 크기(0~1)와 왼쪽 · 오른쪽(-1~1). */
  gain?: number; pan?: number;
  /** 이만큼 뒤에(초) · 빠르기(높이도 같이 바뀐다). */
  after?: number; rate?: number;
  throat?: CatThroat;
}

/** 이만큼(초) 조용하면 스피커를 재운다 · 골골은 이만큼(초) 다시 부르지 않으면 잦아든다. */
const REST = 8, HOLD = 1.4;

export class CatSound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  /** 이어지는 골골과, 맞춰 둔 크기 · 그 크기를 다시 맞출 때(스피커의 시계). */
  private purring: { name: CatVoice; node: AudioBufferSourceNode; gain: GainNode; much: number; until: number } | null = null;
  private level = 0;
  /** 스피커의 시계로, 마지막 소리가 끝나는 때. */
  private busy = 0;
  /** 이 PC 에서는 소리를 낼 수 없다. */
  private broken = false;

  /** 전체 크기 0~1. 0 이면 끈 것이다: 하던 소리도 바로 잦아든다. */
  setLevel(level: number): void {
    if (level === this.level) return;
    this.level = level;
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(level, this.ctx.currentTime, 0.03);
  }

  wake(): void {
    if (this.level === 0 || this.broken) return;
    try {
      if (!this.ctx) {
        const ctx = new AudioContext(), out = ctx.createGain(), squeeze = ctx.createDynamicsCompressor();
        out.gain.value = this.level;
        // 여럿이 한꺼번에 떨어져도 찢어지지 않게 큰 데만 누른다.
        squeeze.threshold.value = -9; squeeze.knee.value = 6; squeeze.ratio.value = 8; squeeze.attack.value = 0.002; squeeze.release.value = 0.12;
        out.connect(squeeze).connect(ctx.destination);
        this.ctx = ctx; this.out = out;
      }
      const { ctx } = this;
      this.busy = Math.max(this.busy, ctx.currentTime);
      // 깨어나는 사이에 끄거나 창이 가려졌으면, 다 깨어난 뒤에 다시 재운다(깨어나는 중에 재우라는 말은 엔진이 흘려듣는다).
      if (ctx.state !== 'running') void ctx.resume().then(() => { if (this.level === 0 && this.ctx === ctx) return ctx.suspend(); }).catch(() => undefined);
    } catch { this.broken = true; this.ctx = null; this.out = null; }
  }

  /** 한동안 조용했으면 스피커를 재운다. */
  rest(): void {
    const { ctx } = this;
    if (ctx?.state === 'running' && !this.purring && ctx.currentTime > this.busy + REST) void ctx.suspend().catch(() => undefined);
  }
  /** 바로 조용해지고 곧 잠든다(사무실이 가려졌다). */
  sleep(): void {
    const { ctx } = this;
    this.purr('purrSoft', 0); this.setLevel(0);
    if (ctx) setTimeout(() => { if (this.level === 0 && this.ctx === ctx) void ctx.suspend().catch(() => undefined); }, 240);
  }

  /** 지금 소리가 나는 때인가. */
  get ready(): boolean { return this.level > 0 && this.ctx?.state === 'running'; }

  private buffer(ctx: AudioContext, name: CatVoice, throat: CatThroat): AudioBuffer {
    const key = `${name}|${throat.high}|${throat.rough}`, had = this.buffers.get(key);
    if (had) return had;
    const data = catVoice(name, throat), made = ctx.createBuffer(1, data.length, CAT_VOICE_RATE);
    made.copyToChannel(data, 0);
    this.buffers.set(key, made);
    return made;
  }

  /** 소리 하나를 낸다. 낸 길이(초)를 돌려준다 — 내지 못했으면 0. */
  play(name: CatVoice, { gain = 1, pan = 0, after = 0, rate = 1, throat = CAT_THROAT }: CatSay = {}): number {
    const { ctx, out } = this;
    if (!ctx || !out || !this.ready || gain <= 0.01) return 0;
    const node = ctx.createBufferSource(), much = ctx.createGain(), side = ctx.createStereoPanner();
    node.buffer = this.buffer(ctx, name, throat); node.playbackRate.value = rate;
    much.gain.value = gain; side.pan.value = Math.max(-1, Math.min(1, pan));
    node.connect(much).connect(side).connect(out);
    node.start(ctx.currentTime + Math.max(0, after));
    const long = node.buffer.duration / rate;
    this.busy = Math.max(this.busy, ctx.currentTime + Math.max(0, after) + long);
    return long;
  }

  /** 골골을 이만큼의 크기로 이어서 낸다. 0 이면 잦아들며 멈춘다. 부르기를 그쳐도(무대가 멈췄다) 1초쯤 뒤에 저절로 잦아든다. */
  purr(name: CatVoice, gain: number): void {
    const { ctx, out, purring } = this;
    if (!ctx || !out) return;
    const much = this.ready ? gain : 0;
    if (purring && (much <= 0.01 || purring.name !== name)) {
      purring.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.16);
      purring.node.stop(ctx.currentTime + 1);
      this.busy = Math.max(this.busy, ctx.currentTime + 1);
      this.purring = null;
    }
    if (much <= 0.01) return;
    if (!this.purring) {
      const node = ctx.createBufferSource(), level = ctx.createGain();
      node.buffer = this.buffer(ctx, name, CAT_THROAT); node.loop = true;
      level.gain.value = 0;
      node.connect(level).connect(out); node.start();
      this.purring = { name, node, gain: level, much: 0, until: 0 };
    }
    const now = this.purring;
    if (Math.abs(now.much - much) < 0.01 && ctx.currentTime < now.until) return;
    const { gain: loud } = now.gain;
    loud.cancelScheduledValues(ctx.currentTime);
    loud.setTargetAtTime(much, ctx.currentTime, 0.22); loud.setTargetAtTime(0, ctx.currentTime + HOLD, 0.25);
    now.much = much; now.until = ctx.currentTime + HOLD / 3;
  }

  dispose(): void { void this.ctx?.close().catch(() => undefined); this.ctx = null; this.out = null; this.purring = null; this.buffers.clear(); }
}
