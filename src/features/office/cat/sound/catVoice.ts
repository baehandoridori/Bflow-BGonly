/**
 * 고양이의 소리를 짓는다 — 야옹 · 짧은 대답 · 골골 · 하악, 떨어지는 물건, 키보드와 상자. 소리 파일이 없고 AudioContext 도 모른다: 이름을 넣으면 소리의
 * 점들이 나온다(같은 이름과 목소리면 늘 같은 소리다). 트는 것은 CatSound.ts 가 한다.
 *
 * 울음은 '성대의 떨림 x 입 모양'으로 짓는다. 떨림은 한 음과 그 배음들이고, 입 모양은 울림이 몰리는 높이 넷(포먼트)이다. 입을 다물었다(ㅁ) 벌리고(ㅑ)
 * 오므리는(ㅗ) 동안 그 넷이 옮겨 가므로 '야옹'으로 들린다. 고양이의 목은 사람의 절반이라 울림의 높이가 사람보다 두 배쯤 높다.
 */

/** 1초의 점 수. 고양이의 소리에는 12kHz 위가 거의 없다. */
export const CAT_VOICE_RATE = 32_000;

export const CAT_VOICES = [
  // 야옹 셋: 여린 것 · 능청스러운 것 · 걸걸한 것
  'meowThin', 'meowSly', 'meowGruff',
  // 짧은 대답 셋: 묻는 것 · 목을 굴리는 것 · 시큰둥한 것
  'askUp', 'askRoll', 'askFlat',
  // 골골 둘: 느긋한 것 · 우렁찬 것, 그리고 하악
  'purrSoft', 'purrDeep', 'hiss',
  // 떨어지는 것: 종이 · 작은 것 · 컵 · 책 · 그 밖의 소품
  'dropPaper', 'dropTick', 'dropCup', 'dropBook', 'dropThing',
  // 키보드에 눕기 · 상자
  'keys', 'rustle',
] as const;
export type CatVoice = typeof CAT_VOICES[number];

/** 목소리: 높이(1 이 그대로)와 걸걸함(0 이 그대로, 1 이 가장 걸걸함). 울음과 대답에만 듣는다. */
export interface CatThroat { high: number; rough: number }
export const CAT_THROAT: CatThroat = { high: 1, rough: 0 };

const { sin, cos, abs, exp, min, max, sqrt, floor, PI } = Math, TAU = PI * 2, RATE = CAT_VOICE_RATE;

/** 씨앗에서 나오는 난수(0~1). 소리마다 늘 같은 잡음이다. */
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Points = ReadonlyArray<readonly [at: number, value: number]>;
/** 점들을 꺾이지 않게 잇는다(점마다의 기울기는 양옆의 점에서 얻는다). 앞뒤를 벗어나면 끝의 값이다. */
function curve(points: Points): (t: number) => number {
  const last = points.length - 1, slope = points.map((_, i) => { const a = points[max(0, i - 1)], b = points[min(last, i + 1)]; return b[0] === a[0] ? 0 : (b[1] - a[1]) / (b[0] - a[0]); });
  let i = 0;
  return (t) => {
    if (t <= points[0][0]) return points[0][1];
    if (t >= points[last][0]) return points[last][1];
    if (points[i][0] > t) i = 0;
    while (points[i + 1][0] < t) i++;
    const [t0, a] = points[i], [t1, b] = points[i + 1], long = t1 - t0, k = (t - t0) / long, k2 = k * k, k3 = k2 * k;
    return (2 * k3 - 3 * k2 + 1) * a + (k3 - 2 * k2 + k) * long * slope[i] + (3 * k2 - 2 * k3) * b + (k3 - k2) * long * slope[i + 1];
  };
}

/** 한 높이에서 우는 울림통. hz 는 높이, wide 는 폭(Hz) — 좁을수록 오래 운다. */
class Ring {
  private a = 0; private b = 0; private c = 0; private x = 0; private y = 0;
  constructor(hz = 1000, wide = 100) { this.tune(hz, wide); }
  tune(hz: number, wide: number): void { const r = exp(-PI * wide / RATE); this.b = 2 * r * cos(TAU * hz / RATE); this.c = -r * r; this.a = 1 - r; }
  hear(input: number): number { const out = this.a * input + this.b * this.x + this.c * this.y; this.y = this.x; this.x = out; return out; }
}

// ─── 울음 ───

/** 입 모양: 울림이 몰리는 높이 넷(Hz)과 저마다의 폭, 새어 나오는 정도. */
interface Mouth { at: readonly [number, number, number, number]; wide: readonly [number, number, number, number]; out: number }
const MOUTHS = {
  /** 다물었다. 코로만 난다. */
  m: { at: [430, 1500, 3000, 4800], wide: [120, 360, 560, 760], out: 0.3 },
  /** '야'의 앞머리: 옆으로 벌린다. */
  y: { at: [600, 3150, 4300, 6000], wide: [130, 280, 440, 660], out: 0.68 },
  /** 활짝 벌렸다. */
  a: { at: [1330, 2350, 4200, 6100], wide: [200, 280, 480, 720], out: 1 },
  /** 오므렸다. */
  o: { at: [900, 1520, 3900, 5700], wide: [150, 240, 480, 700], out: 0.82 },
  /** 닫으며 끝낸다. */
  u: { at: [500, 1200, 3500, 5200], wide: [130, 280, 540, 740], out: 0.42 },
} satisfies Record<string, Mouth>;

interface Cry {
  /** 길이(초) · 높이(Hz) · 세기(0~1). */
  long: number; pitch: Points; loud: Points;
  /** 입 모양의 차례: 그때 그 모양이다. 사이는 이어진다. */
  mouth: ReadonlyArray<readonly [at: number, shape: keyof typeof MOUTHS]>;
  /** 숨소리(0~1) · 걸걸함(한 번 걸러 한 번씩 약해진다) · 끝의 떨림(5.5Hz)의 폭 · 배음이 줄어드는 정도(클수록 부드럽다). */
  breath: number; rough?: Points; sway?: Points; soft: number;
  /** 목 굴리기: 1초에 몇 번, 얼마나 깊게(0~1). */
  roll?: { rate: number; deep: Points };
  seed: number;
}

/** 배음의 수와, 입 모양을 다시 셈하는 사이(점). */
const PARTIALS = 24, HOP = 48;

function cry({ long, pitch, loud, mouth, breath, rough, sway, soft, roll, seed }: Cry, throat: CatThroat): Float32Array {
  const n = floor(long * RATE), out = new Float32Array(n), random = dice(seed);
  const f0 = curve(pitch), level = curve(loud), harsh = curve(rough ?? [[0, 0]]), wave = sway && curve(sway), depth = roll && curve(roll.deep);
  const shapes = [0, 1, 2, 3].map((i) => ({ at: curve(mouth.map(([t, name]) => [t, MOUTHS[name].at[i]] as const)), wide: curve(mouth.map(([t, name]) => [t, MOUTHS[name].wide[i]] as const)) }));
  const open = curve(mouth.map(([t, name]) => [t, MOUTHS[name].out] as const));
  /** 이 높이의 소리가 입에서 얼마나 커져 나오나. */
  const mouthed = (f: number, form: ReadonlyArray<readonly [number, number]>): number => {
    let gain = 1;
    for (const [at, wide] of form) gain *= at * at / sqrt((at * at - f * f) ** 2 + (wide * f) ** 2);
    return gain;
  };
  let phase = 0, was = new Float64Array(PARTIALS + 1), now = new Float64Array(PARTIALS + 1), before = 0, thin = 0, shake = 0, shakeTo = 0, sag = 0, sagTo = 0;
  const air = [new Ring(), new Ring(), new Ring()];
  for (let from = 0; from < n; from += HOP) {
    const t = from / RATE, form = shapes.map(({ at, wide }) => [at(t), wide(t)] as const), base = f0(t) * throat.high, size = open(t);
    was = now; now = new Float64Array(PARTIALS + 1);
    for (let k = 1; k <= PARTIALS; k++) { const f = k * base; now[k] = f > 12_500 ? 0 : k ** -soft * mouthed(f, form) * size; }
    if (from === 0) was = now;
    air.forEach((ring, i) => ring.tune(form[i + 1][0], form[i + 1][1] * 2.2));
    // 목소리는 가만있지 않는다: 높이와 세기가 조금씩 떠돈다(1초에 열댓 번 다른 데로).
    if (random() < 0.03) shakeTo = (random() * 2 - 1) * 0.011;
    if (random() < 0.03) sagTo = random() * 0.16;
    for (let i = from; i < min(n, from + HOP); i++) {
      const u = (i - from) / HOP, at = i / RATE;
      shake += (shakeTo - shake) * 0.0016; sag += (sagTo - sag) * 0.0022;
      phase += TAU * f0(at) * throat.high * (1 + shake + (wave ? wave(at) * sin(TAU * 5.5 * at) : 0)) / RATE;
      // 배음은 앞의 둘에서 이어 셈한다(sin 을 배음마다 부르지 않는다).
      const twice = 2 * cos(phase);
      let voice = 0, s0 = 0, s1 = sin(phase);
      for (let k = 1; k <= PARTIALS; k++) { voice += (was[k] + (now[k] - was[k]) * u) * s1; const next = twice * s1 - s0; s0 = s1; s1 = next; }
      // 숨은 성대가 열릴 때마다 새어 나와 같은 입을 지난다.
      const white = random() * 2 - 1, puff = (white - before * 0.7) * (0.62 + 0.38 * sin(phase)), husk = min(1, harsh(at) + throat.rough * 0.62);
      before = white;
      let hush = 0;
      for (const ring of air) hush += ring.hear(puff);
      thin += (hush - thin) * 0.55;
      let gain = level(at) * (1 - sag) * (1 - husk * (0.5 + 0.5 * sin(phase / 2)) * (0.72 + 0.28 * random()));
      if (roll && depth) gain *= 1 - depth(at) * (0.5 - 0.5 * cos(TAU * roll.rate * at)) ** 1.5;
      out[i] = gain * (voice + thin * (breath + husk * 0.12) * 9 * size);
    }
  }
  // 큰 소리는 조금 눌린다: 목이 좁아 뾰족한 데가 뭉개진다.
  let top = 0;
  for (const v of out) top = max(top, abs(v));
  for (let i = 0; i < n; i++) { const v = out[i] / (top || 1) * 1.35; out[i] = v / (1 + abs(v) * 0.42); }
  return room(out);
}

/** 방 안에서 들리는 소리로: 벽에서 돌아온 짧고 흐린 메아리를 얹는다. */
function room(dry: Float32Array): Float32Array {
  const taps = [[0.0113, 0.17], [0.0171, 0.14], [0.0247, 0.115], [0.0341, 0.09], [0.0463, 0.068], [0.0617, 0.05], [0.0811, 0.032]] as const, tail = floor(0.09 * RATE), out = new Float32Array(dry.length + tail);
  out.set(dry);
  for (const [late, gain] of taps) {
    const shift = floor(late * RATE);
    let dull = 0;
    for (let i = 0; i < dry.length; i++) { dull += (dry[i] - dull) * 0.42; out[i + shift] += dull * gain; }
  }
  return out;
}

const CRIES = {
  // 여리고 짧게 "냐앙"
  meowThin: {
    long: 0.56, pitch: [[0, 560], [0.09, 700], [0.2, 830], [0.33, 800], [0.46, 690], [0.56, 590]], loud: [[0, 0], [0.05, 0.42], [0.16, 1], [0.3, 0.92], [0.44, 0.42], [0.56, 0]],
    mouth: [[0, 'm'], [0.07, 'y'], [0.2, 'a'], [0.38, 'o'], [0.54, 'u']], breath: 0.12, soft: 0.8, sway: [[0.28, 0], [0.45, 0.012]], seed: 11,
  },
  // 다 알면서 묻는 "야아오옹"
  meowSly: {
    long: 1.02, pitch: [[0, 390], [0.13, 510], [0.3, 640], [0.46, 625], [0.66, 570], [0.86, 470], [1.02, 380]], loud: [[0, 0], [0.07, 0.38], [0.24, 0.96], [0.42, 1], [0.64, 0.82], [0.86, 0.36], [1.02, 0]],
    mouth: [[0, 'm'], [0.1, 'y'], [0.28, 'a'], [0.48, 'a'], [0.72, 'o'], [0.98, 'u']], breath: 0.1, soft: 0.72, sway: [[0.4, 0], [0.7, 0.018], [1.02, 0.024]], rough: [[0, 0.1], [0.3, 0.02], [0.8, 0.05], [1.02, 0.22]], seed: 23,
  },
  // 불만이 많은 "먀아우"
  meowGruff: {
    long: 0.88, pitch: [[0, 300], [0.12, 375], [0.28, 455], [0.5, 425], [0.7, 345], [0.88, 275]], loud: [[0, 0], [0.06, 0.45], [0.2, 1], [0.46, 0.94], [0.68, 0.52], [0.88, 0]],
    mouth: [[0, 'm'], [0.1, 'y'], [0.26, 'a'], [0.48, 'a'], [0.66, 'o'], [0.86, 'u']], breath: 0.14, soft: 0.6, rough: [[0, 0.2], [0.25, 0.3], [0.55, 0.36], [0.88, 0.5]], sway: [[0.3, 0], [0.8, 0.014]], seed: 37,
  },
  // "냐?"
  askUp: {
    long: 0.28, pitch: [[0, 460], [0.09, 550], [0.19, 730], [0.28, 860]], loud: [[0, 0], [0.04, 0.6], [0.13, 1], [0.22, 0.6], [0.28, 0]],
    mouth: [[0, 'm'], [0.05, 'y'], [0.16, 'a'], [0.28, 'a']], breath: 0.12, soft: 0.8, seed: 41,
  },
  // 목을 굴리는 "프르릉?"
  askRoll: {
    long: 0.48, pitch: [[0, 330], [0.16, 385], [0.32, 530], [0.48, 690]], loud: [[0, 0], [0.05, 0.62], [0.2, 0.8], [0.35, 1], [0.43, 0.6], [0.48, 0]],
    mouth: [[0, 'm'], [0.2, 'u'], [0.35, 'o'], [0.48, 'o']], breath: 0.08, soft: 0.85, roll: { rate: 27, deep: [[0, 0.9], [0.24, 0.85], [0.36, 0.2], [0.46, 0]] }, seed: 53,
  },
  // 시큰둥한 "옹."
  askFlat: {
    long: 0.27, pitch: [[0, 530], [0.06, 555], [0.17, 480], [0.27, 390]], loud: [[0, 0], [0.03, 0.8], [0.09, 1], [0.18, 0.5], [0.27, 0]],
    mouth: [[0, 'y'], [0.06, 'o'], [0.18, 'o'], [0.27, 'u']], breath: 0.1, soft: 0.85, seed: 61,
  },
} satisfies Partial<Record<CatVoice, Cry>>;

// ─── 잡음으로 짓는 것 ───

/** 한 높이의 둘레만 남기는 문. wide 는 폭(Hz). */
function band(at: number, wide: number): (x: number) => number {
  const w = TAU * at / RATE, alpha = sin(w) * wide / at / 2, a0 = 1 + alpha, b = alpha / a0, a1 = -2 * cos(w) / a0, a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => { const y = b * x - b * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
const blank = (seconds: number): Float32Array => new Float32Array(floor(seconds * RATE));
/** 때린 것이 우는 소리: 높이와 잦아드는 시간(초)들. */
function knock(out: Float32Array, at: number, gain: number, tones: ReadonlyArray<readonly [hz: number, fade: number, much: number]>): void {
  const from = floor(at * RATE);
  for (const [hz, fade, much] of tones) {
    const end = min(out.length, from + floor(fade * 7 * RATE));
    for (let i = from; i < end; i++) { const t = (i - from) / RATE; out[i] += gain * much * sin(TAU * hz * t) * exp(-t / fade) * min(1, t * 1400); }
  }
}
/** 짧은 잡음 하나. */
function brush(out: Float32Array, random: () => number, at: number, seconds: number, gain: number, hz: number, wide: number): void {
  const from = floor(at * RATE), many = floor(seconds * RATE), gate = band(hz, wide);
  for (let i = 0; i < many && from + i < out.length; i++) { const k = i / many; out[from + i] += gain * gate(random() * 2 - 1) * min(1, k * 14) * (1 - k) ** 2; }
}

/** 골골이 한 번 이어지는 길이(초): 내쉬고 들이쉬기를 두 번. 이만큼마다 되풀이해도 이은 자리가 들리지 않는다. */
export const CAT_PURR = 3.8;
/**
 * 골골: 1초에 스물몇 번 목이 여닫히며 가슴이 우는 둔한 소리. 내쉴 때는 굵고 들이쉴 때는 가늘고 조금 빠르다. 여닫힐 때마다 가슴의 울림통 넷을 두드린다.
 * 작은 스피커에서도 들리게 200~700Hz 를 넉넉히 둔다.
 */
function purr(rate: number, chest: ReadonlyArray<readonly [hz: number, wide: number, much: number]>, seed: number): Float32Array {
  const n = floor(CAT_PURR * RATE), hit = new Float32Array(n), out = new Float32Array(n), random = dice(seed), rings = chest.map(([hz, wide]) => new Ring(hz, wide)), breath = CAT_PURR / 2;
  for (let t = 0; t < CAT_PURR;) {
    const at = t % breath, inward = at > 1.06, mid = inward ? (at - 1.06) / (breath - 1.06) : at / 1.06, gain = sin(PI * mid) ** 0.5 * (inward ? 0.5 : 1) * (0.8 + 0.4 * random());
    const from = floor(t * RATE), many = floor((inward ? 0.012 : 0.017) * RATE);
    for (let i = 0; i < many; i++) { const k = i / many; hit[(from + i) % n] += gain * (random() * 2 - 1) * min(1, k * 7) * (1 - k) ** 1.6; }
    t += (1 + (random() - 0.5) * 0.12) / (rate * (inward ? 1.1 : 1));
  }
  // 앞의 한 번을 미리 울려 두고 짓는다: 끝과 처음이 이어진다.
  let dull = 0;
  for (let i = -RATE; i < n; i++) {
    const input = hit[(i + n) % n];
    let sum = 0;
    rings.forEach((ring, at) => { sum += ring.hear(input) * chest[at][2]; });
    dull += (sum - dull) * 0.24;
    if (i >= 0) out[i] = dull;
  }
  return out;
}

/** 하악: 숨을 세게 뱉는다. 처음에 목이 한 번 긁힌다. */
function hiss(): Float32Array {
  const out = blank(0.62), random = dice(71), gates = [band(2300, 1500), band(4700, 2200), band(7600, 3200)], much = [0.7, 1, 0.75];
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE, x = random() * 2 - 1, shape = min(1, t / 0.025) * (t < 0.3 ? 1 : max(0, 1 - (t - 0.3) / 0.32) ** 1.7) * (1 - 0.35 * max(0, 1 - abs(t - 0.06) / 0.05));
    out[i] = shape * gates.reduce((sum, gate, at) => sum + gate(x) * much[at], 0) * (1 + (t < 0.09 ? 0.5 * sin(TAU * 62 * t) : 0));
  }
  return room(out);
}

/** 바닥에 한 번 닿는 소리(종이는 나풀거리는 소리). 두세 번 튀는 것은 트는 쪽이 정말 튀는 때마다 더 작게 되풀이한다. */
function dropped(kind: 'dropPaper' | 'dropTick' | 'dropCup' | 'dropBook' | 'dropThing'): Float32Array {
  const out = blank(0.34), random = dice(83 + kind.length);
  if (kind === 'dropPaper') { brush(out, random, 0, 0.16, 0.9, 3600, 3800); brush(out, random, 0.09, 0.13, 0.6, 5200, 4200); brush(out, random, 0.19, 0.12, 0.35, 4100, 3600); }
  else if (kind === 'dropBook') { knock(out, 0, 1, [[96, 0.045, 1.1], [168, 0.03, 0.9], [340, 0.014, 0.6]]); brush(out, random, 0, 0.05, 1.9, 900, 1100); brush(out, random, 0.04, 0.2, 0.36, 3000, 3200); }
  else {
    if (kind === 'dropTick') knock(out, 0, 1, [[2150, 0.007, 0.8], [3420, 0.005, 0.6], [5300, 0.003, 0.4], [640, 0.006, 0.4]]);
    else if (kind === 'dropCup') knock(out, 0, 1, [[430, 0.024, 1], [985, 0.016, 0.7], [1720, 0.009, 0.35]]);
    else knock(out, 0, 1, [[190, 0.026, 1], [515, 0.02, 0.8], [1240, 0.011, 0.45], [2600, 0.005, 0.25]]);
    brush(out, random, 0, 0.02, 0.5, kind === 'dropTick' ? 4200 : 1600, 2200);
  }
  return room(out);
}

/** 배로 누르는 자판: 다다다닥, 딱. */
function keys(): Float32Array {
  const out = blank(0.95), random = dice(97);
  for (let t = 0.01; t < 0.86; t += 0.038 + random() * random() * 0.16) {
    const gain = 0.45 + random() * 0.55;
    knock(out, t, gain, [[210 + random() * 60, 0.008, 0.7], [1900 + random() * 900, 0.004, 0.6]]);
    brush(out, random, t, 0.012, gain * 1.3, 3300 + random() * 1500, 2600);
    brush(out, random, t + 0.03 + random() * 0.02, 0.008, gain * 0.5, 4600, 2600);
  }
  return room(out);
}

/** 상자에 드나든다: 부스럭부스럭, 쿵. */
function rustle(): Float32Array {
  const out = blank(0.8), random = dice(101);
  knock(out, 0.02, 0.9, [[118, 0.04, 1], [236, 0.022, 0.6]]);
  for (let i = 0; i < 9; i++) brush(out, random, 0.02 + i * 0.062 + random() * 0.03, 0.05 + random() * 0.09, 0.35 + random() * 0.6, 900 + random() * 1500, 1300);
  return room(out);
}

function make(name: CatVoice, throat: CatThroat): Float32Array {
  switch (name) {
    case 'purrSoft': return purr(23, [[104, 70, 0.8], [228, 90, 1.5], [430, 130, 1.9], [760, 240, 1.3]], 67);
    case 'purrDeep': return purr(26, [[126, 70, 0.8], [276, 90, 1.6], [560, 140, 2.6], [1010, 280, 2.2]], 73);
    case 'hiss': return hiss();
    case 'dropPaper': case 'dropTick': case 'dropCup': case 'dropBook': case 'dropThing': return dropped(name);
    case 'keys': return keys();
    case 'rustle': return rustle();
    default: return cry(CRIES[name], throat);
  }
}

/** 소리마다의 크기(가장 큰 점이 이만큼이 되게 맞춘다). 울음이 가장 크고 종이가 가장 작다. */
const PEAK: Readonly<Record<CatVoice, number>> = {
  meowThin: 0.6, meowSly: 0.62, meowGruff: 0.6, askUp: 0.5, askRoll: 0.48, askFlat: 0.48, purrSoft: 0.42, purrDeep: 0.52, hiss: 0.4,
  dropPaper: 0.2, dropTick: 0.32, dropCup: 0.46, dropBook: 0.72, dropThing: 0.52, keys: 0.3, rustle: 0.36,
};

const made = new Map<string, Float32Array<ArrayBuffer>>();
/** 그 소리의 점들(-1~1, 한 줄기). 한 번 지으면 담아 둔다. */
export function catVoice(name: CatVoice, throat: CatThroat = CAT_THROAT): Float32Array<ArrayBuffer> {
  const key = name in CRIES ? `${name}|${throat.high}|${throat.rough}` : name, had = made.get(key);
  if (had) return had;
  const out = Float32Array.from(make(name, throat)), purring = name === 'purrSoft' || name === 'purrDeep';
  let top = 0, still = 0, mean = 0;
  // 한쪽으로 치우친 만큼을 뺀다(스피커가 '퍽' 하지 않게).
  for (let i = 0; i < out.length; i++) mean += out[i] / out.length;
  for (let i = 0; i < out.length; i++) { if (!purring) still += (out[i] - mean - still) * 0.0035; out[i] -= mean + still; top = max(top, abs(out[i])); }
  const gain = top > 0 ? PEAK[name] / top : 0, end = floor(0.004 * RATE);
  for (let i = 0; i < out.length; i++) out[i] *= gain * (purring ? 1 : min(1, (i + 1) / 12, (out.length - 1 - i) / end));
  made.set(key, out);
  return out;
}
