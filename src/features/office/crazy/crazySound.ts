/**
 * 소리. 파일 없이 그 자리에서 만들어 낸다(설계 §7.5). 판의 일(events)을 듣기만 한다.
 * 브라우저는 사람이 누른 뒤에만 소리를 허락하므로 누르기 · 키 안에서 wake() 를 부른다. 소리를 낼 수 없는 PC 라면 조용히 넘어간다.
 */
import { watching } from './render/crazySpots.ts';
import { ITEM } from './rules/types.ts';
import type { CrazyEvent, CrazyMatch } from './rules/types.ts';
import { quickened } from './rules/walk.ts';

type Wave = OscillatorType;

/** 이 화면에 안 보이는 풍선은 놓는 소리도 나지 않는다. */
const muffled = (match: CrazyMatch, { seat, x, z }: { seat: number; x: number; z: number }, mine: readonly number[]): boolean =>
  !watching(match, mine, { x, z, seat, hush: match.balloons.some((b) => b.owner === seat && b.x === x && b.z === z && b.hush) });

/** 방귀 소리를 고르지 않은 자리는 부우욱이다(crazyStyles.ts 의 CRAZY_TOOTS). */
const PLAIN = 1;
/** 뚜껑이 닿는 높이(Hz): 열려 있을 때와, 산데비스탄이 켜져 온 세상이 먹먹할 때. */
const OPEN = 20000, SHUT = 620;

export class CrazySound {
  /** 자리마다의 방귀 소리. */
  toots: readonly number[] = [];
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private lid: BiquadFilterNode | null = null;
  private hiss: AudioBuffer | null = null;
  private level = 0;
  private slowed = false;

  /** 0~1. 0 이면 끈 것이다. */
  setLevel(level: number): void {
    this.level = level;
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(level * 0.7, this.ctx.currentTime, 0.02);
  }

  wake(): void {
    if (this.level === 0) return;
    try {
      if (!this.ctx) {
        const ctx = new AudioContext(), out = ctx.createGain(), lid = ctx.createBiquadFilter(), squeeze = ctx.createDynamicsCompressor();
        out.gain.value = this.level * 0.7; lid.type = 'lowpass'; lid.frequency.value = OPEN;
        out.connect(lid).connect(squeeze).connect(ctx.destination);
        const hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), data = hiss.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        this.ctx = ctx; this.out = out; this.lid = lid; this.hiss = hiss;
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch { this.ctx = null; }
  }

  dispose(): void { void this.ctx?.close().catch(() => undefined); this.ctx = null; this.out = null; this.lid = null; }

  /** 이번 틱의 일을 소리로. 같은 일이 겹치면 한 번만 낸다. mine 은 이 키보드로 하는 사람의 자리다. */
  hear(match: CrazyMatch, events: readonly CrazyEvent[], mine: readonly number[]): void {
    if (this.level === 0 || this.ctx?.state !== 'running') return;
    if (quickened(match) !== this.slowed) { this.slowed = !this.slowed; this.slow(this.slowed); }
    const said = new Set<string>(), blown = new Map<number, number>();
    for (const e of events) if (e.t === 'boom') { const kind = this.toots[e.seat] ?? PLAIN; blown.set(kind, Math.max(blown.get(kind) ?? 0, e.reach)); }
    for (const [kind, reach] of blown) this.toot(kind, reach);
    for (const e of events) {
      if (said.has(e.t) || (e.t === 'drop' && muffled(match, e, mine))) continue;
      // 점수는 이 키보드의 사람 것만 들린다.
      if (e.t === 'score') { if (mine.includes(e.seat)) this.chime(e.n > 0 ? [880, 1319] : [392, 294], 0.2, 0.08); continue; }
      said.add(e.t);
      if (e.t === 'drop') this.blip('sine', 250, 660, 0.075, 0.5);
      else if (e.t === 'pick') this.chime(!e.got ? [440, 330] : e.item === ITEM.mh || e.item === ITEM.pirate ? [660, 880, 1320] : [780, 1170], e.got ? 0.2 : 0.13);
      else if (e.t === 'caught') { this.blip('sine', 330, 95, 0.28, 0.5); this.fart(0.16, 150, 0.35, 0.05); }
      else if (e.t === 'saved') { this.blip('sine', 320, 1250, 0.13, 0.55); this.puff(1800, 0.05, 0.25, 0.09); }
      else if (e.t === 'popped') { this.fart(0.3, 190, 0.8); this.puff(900, 0.16, 0.6); }
      else if (e.t === 'ride-off') this.blip('square', 940, 260, 0.24, 0.16);
      else if (e.t === 'spray' || e.t === 'mask') this.puff(4200, 0.32, 0.4);
      else if (e.t === 'toss' || e.t === 'lob') this.sweep(420, 1500, 0.34, 0.35);
      else if (e.t === 'land') { this.blip('sine', 210, 90, 0.12, 0.6); this.puff(700, 0.08, 0.35); }
      else if (e.t === 'kick') { this.blip('triangle', 260, 70, 0.14, 0.9); this.puff(1500, 0.06, 0.6); }
      else if (e.t === 'burp') this.burp();
      else if (e.t === 'curse') this.chime([466, 440, 415, 311], 0.18, 0.08);
      else if (e.t === 'peel') this.puff(2400, 0.07, 0.3);
      else if (e.t === 'slip') this.blip('sine', 1500, 260, 0.5, 0.4);
      else if (e.t === 'splat') { this.blip('sine', 150, 44, 0.2, 0.9); this.puff(520, 0.18, 0.7); }
      else if (e.t === 'stink') { this.wind(520, 260, 1.3, 0.4, 0, 0.35); this.fart(1.15, 74, 0.5, 0.05); }
      else if (e.t === 'push') this.puff(340, 0.16, 0.4);
      else if (e.t === 'break') this.puff(1300, 0.09, 0.35);
      else if (e.t === 'crack') this.puff(800, 0.07, 0.35);
      else if (e.t === 'puff') this.toot(this.toots[e.seat] ?? PLAIN, 4);
      else if (e.t === 'flush') { this.wind(900, 240, 0.7, 0.45, 0, 0.12); this.blip('sine', 190, 520, 0.2, 0.3, 0.5); }
      else if (e.t === 'gulp') { this.blip('sine', 420, 120, 0.16, 0.45); this.wind(700, 260, 0.35, 0.25, 0.05); }
      else if (e.t === 'treasure') this.chime([988, 1319, 1568], 0.16, 0.09);
      else if (e.t === 'gift') for (let i = 0; i < Math.min(4, e.cells.length); i++) this.blip('sine', 640 + i * 70, 300, 0.09, 0.2, 0.24 + i * 0.07); // 후두둑
      else if (e.t === 'back') { this.blip('sine', 240, 720, 0.18, 0.4); this.puff(700, 0.08, 0.3, 0.2); }
      else if (e.t === 'lull') this.blip('sine', 640, 360, 0.24, 0.35);
      else if (e.t === 'leap') { this.blip('sine', 90, 430, 0.34, 0.6); this.puff(420, 0.2, 0.4); }
      else if (e.t === 'slam') { this.blip('sine', 120, 32, 0.42, 1); this.puff(240, 0.3, 0.9); this.fart(0.62, 66, 0.8, 0.04); }
      else if (e.t === 'flop') { this.blip('sine', 1300, 160, 0.6, 0.45); this.blip('sine', 130, 40, 0.3, 0.9, 0.5); }
      else if (e.t === 'strain') this.fart(0.75, 260, 0.22);
      else if (e.t === 'grumpy') this.chime([233, 220, 233, 196], 0.26, 0.13, 0.22);
      else if (e.t === 'sleep') { this.chime([784, 659, 587, 523], 0.18, 0.24, 0.5); for (const later of [1.2, 3, 4.8]) this.wind(150, 95, 1, 0.45, later, 0.55); }
      else if (e.t === 'close-warn') this.chime([220, 165, 220, 165], 0.16, 0.16);
      else if (e.t === 'close') this.fart(1.1, 52, 0.75);
      else if (e.t === 'over') {
        const won = mine.some((seat) => match.players[seat].team === e.winner);
        if (e.winner < 0) this.chime([392, 392, 440, 392], 0.22, 0.14, 0.22);
        else if (won) this.chime([523, 659, 784, 1047], 0.24, 0.11, 0.25);
        else this.chime([311, 294, 277, 247], 0.3, 0.17, 0.35);
      }
    }
  }

  /** 준비(0) · 시작(1). */
  start(go: 0 | 1): void { if (this.ctx?.state === 'running') this.blip('square', go ? 880 : 440, go ? 880 : 440, go ? 0.3 : 0.12, 0.13); }

  /** 방귀 한 번. 닿는 길이가 길수록 길고 낮다. */
  toot(kind: number, reach: number): void {
    if (this.level === 0 || this.ctx?.state !== 'running') return;
    if (kind === 0) { this.blip('sine', 230, 520, 0.08, 0.5); this.fart(0.14 + reach * 0.02, 285 - reach * 12, 0.85); }
    else if (kind === 2) this.squeal(0.4 + reach * 0.06, 880 - reach * 42, 0.85);
    else if (kind === 3) {
      // 끊어지며 튀는 짧은 방귀 여럿과 그 사이의 바스락.
      for (let t = 0, seconds = 0.36 + reach * 0.07; t < seconds;) {
        const bit = 0.045 + Math.random() * 0.075;
        this.fart(bit, 95 + Math.random() * 120, 0.8, t);
        this.puff(1500 + Math.random() * 1900, 0.03, 0.45, t + bit * 0.7);
        t += bit + Math.random() * 0.035;
      }
    } else this.fart(0.34 + reach * 0.075, Math.max(58, 128 - reach * 9), 0.9);
  }

  // ── 소리를 만드는 것들 ──────────────────────────────────────────────────────

  /** 산데비스탄이 켜지면 쓸려 내려가며 세상의 소리가 먹먹해지고, 풀리면 도로 트인다. */
  private slow(on: boolean): void {
    const ctx = this.ctx!, { frequency } = this.lid!;
    frequency.cancelScheduledValues(ctx.currentTime); frequency.setTargetAtTime(on ? SHUT : OPEN, ctx.currentTime + (on ? 0.22 : 0), on ? 0.09 : 0.05);
    if (on) { this.wind(3400, 210, 0.8, 1.5, 0, 0.05); this.blip('sawtooth', 340, 46, 0.95, 0.7); this.blip('sine', 1760, 110, 0.8, 0.6); }
    else { this.wind(260, 2600, 0.4, 0.9, 0, 0.24); this.blip('sine', 110, 880, 0.5, 0.55); }
  }

  /** 시작부터 끝까지의 크기. */
  private shape(at: number, seconds: number, gain: number, attack = 0.006): GainNode {
    const node = this.ctx!.createGain();
    node.gain.setValueAtTime(0.0001, at);
    node.gain.exponentialRampToValueAtTime(gain, at + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    node.connect(this.out!);
    return node;
  }

  /** 뿌우웅: 떨리는 톱니 소리를 낮은 곳만 남기고, 구멍이 열렸다 닫히듯 세기를 흔든다. 길수록 낮게 처진다. */
  private fart(seconds: number, pitch: number, gain: number, later = 0): void {
    const ctx = this.ctx!, at = ctx.currentTime + later, end = at + seconds;
    const reed = ctx.createOscillator(), flap = ctx.createOscillator(), depth = ctx.createGain(), gate = ctx.createGain(), tone = ctx.createBiquadFilter(), air = ctx.createBufferSource(), airy = ctx.createGain(), loud = ctx.createGain();
    reed.type = 'sawtooth'; flap.type = 'square'; tone.type = 'lowpass'; tone.Q.value = 5;
    reed.frequency.setValueAtTime(pitch * 1.7, at);
    for (let t = 0.05; t < seconds; t += 0.035) reed.frequency.linearRampToValueAtTime(pitch * (0.84 + Math.random() * 0.34) * (1.12 - 0.34 * (t / seconds)), at + t);
    flap.frequency.setValueAtTime(38, at); flap.frequency.linearRampToValueAtTime(17, end);
    tone.frequency.setValueAtTime(1500, at); tone.frequency.exponentialRampToValueAtTime(430, end);
    gate.gain.value = 0.62; depth.gain.value = 0.36; airy.gain.value = 0.22;
    this.hold(loud, at, seconds, gain);
    air.buffer = this.hiss; air.loop = true;
    flap.connect(depth).connect(gate.gain);
    reed.connect(tone); air.connect(airy).connect(tone);
    tone.connect(gate).connect(loud).connect(this.out!);
    for (const source of [reed, flap, air]) { source.start(at); source.stop(end + 0.02); }
  }

  /** 삐이익: 좁은 틈으로 새는 가늘고 높은 소리. 떨면서 올라가다 끝에서 힘이 빠진다. */
  private squeal(seconds: number, pitch: number, gain: number): void {
    const ctx = this.ctx!, at = ctx.currentTime, end = at + seconds, reed = ctx.createOscillator(), shake = ctx.createOscillator(), depth = ctx.createGain(), tone = ctx.createBiquadFilter(), loud = ctx.createGain();
    reed.type = 'sawtooth'; tone.type = 'bandpass'; tone.Q.value = 1.6; tone.frequency.value = pitch * 1.6;
    reed.frequency.setValueAtTime(pitch * 0.7, at); reed.frequency.linearRampToValueAtTime(pitch, at + seconds * 0.18);
    for (let t = seconds * 0.24; t < seconds * 0.8; t += 0.05) reed.frequency.linearRampToValueAtTime(pitch * (0.94 + Math.random() * 0.2), at + t);
    reed.frequency.exponentialRampToValueAtTime(pitch * 0.45, end);
    shake.frequency.value = 27; depth.gain.value = pitch * 0.045;
    this.hold(loud, at, seconds, gain);
    shake.connect(depth).connect(reed.frequency);
    reed.connect(tone).connect(loud).connect(this.out!);
    for (const source of [reed, shake]) { source.start(at); source.stop(end + 0.02); }
  }

  /** 금세 커져 버티다가 뒤에서 잦아드는 크기. */
  private hold({ gain: loud }: GainNode, at: number, seconds: number, gain: number): void {
    loud.setValueAtTime(0.0001, at); loud.exponentialRampToValueAtTime(gain, at + 0.012);
    loud.setValueAtTime(gain, at + Math.max(0.013, seconds * 0.62)); loud.exponentialRampToValueAtTime(0.0001, at + seconds);
  }

  /** 꺼어억: 목에서 끓어오르다 뚝 떨어지는 낮은 소리. */
  private burp(): void {
    const ctx = this.ctx!, at = ctx.currentTime, seconds = 0.62, reed = ctx.createOscillator(), roll = ctx.createOscillator(), depth = ctx.createGain(), tone = ctx.createBiquadFilter();
    reed.type = 'sawtooth'; roll.type = 'sawtooth'; tone.type = 'bandpass'; tone.Q.value = 3;
    reed.frequency.setValueAtTime(92, at); reed.frequency.linearRampToValueAtTime(138, at + seconds * 0.45); reed.frequency.exponentialRampToValueAtTime(64, at + seconds);
    roll.frequency.setValueAtTime(31, at); roll.frequency.linearRampToValueAtTime(19, at + seconds); depth.gain.value = 26;
    tone.frequency.setValueAtTime(320, at); tone.frequency.linearRampToValueAtTime(760, at + seconds * 0.4); tone.frequency.exponentialRampToValueAtTime(240, at + seconds);
    roll.connect(depth).connect(reed.frequency);
    reed.connect(tone).connect(this.shape(at, seconds, 0.9, 0.04));
    for (const source of [reed, roll]) { source.start(at); source.stop(at + seconds + 0.02); }
  }

  /** 높이가 미끄러지는 짧은 소리. */
  private blip(wave: Wave, from: number, to: number, seconds: number, gain: number, later = 0): void {
    const ctx = this.ctx!, at = ctx.currentTime + later, osc = ctx.createOscillator();
    osc.type = wave; osc.frequency.setValueAtTime(from, at); osc.frequency.exponentialRampToValueAtTime(to, at + seconds * 0.8);
    osc.connect(this.shape(at, seconds, gain)); osc.start(at); osc.stop(at + seconds + 0.02);
  }

  /** 짧은 가락. */
  private chime(notes: readonly number[], gain: number, gap = 0.07, seconds = 0.18): void {
    notes.forEach((note, i) => this.blip('triangle', note, note, seconds, gain * 1.6, i * gap));
  }

  /** 바람 소리 한 줌. */
  private puff(pitch: number, seconds: number, gain: number, later = 0): void { this.wind(pitch, pitch * 0.7, seconds, gain, later); }
  private sweep(from: number, to: number, seconds: number, gain: number): void { this.wind(from, to, seconds, gain, 0, seconds * 0.5); }

  private wind(from: number, to: number, seconds: number, gain: number, later: number, attack = 0.006): void {
    const ctx = this.ctx!, at = ctx.currentTime + later, air = ctx.createBufferSource(), tone = ctx.createBiquadFilter();
    air.buffer = this.hiss; air.loop = true;
    tone.type = 'bandpass'; tone.Q.value = 1.1; tone.frequency.setValueAtTime(from, at); tone.frequency.exponentialRampToValueAtTime(to, at + seconds);
    air.connect(tone).connect(this.shape(at, seconds, gain, attack));
    air.start(at, Math.random() * 0.5); air.stop(at + seconds + 0.02);
  }
}
