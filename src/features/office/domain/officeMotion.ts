/**
 * 현재 켜 둔 눈과 동작만 사무실에서 공유한다. 사용자별 저장소와 전송용 데이터를 분리한다.
 *
 * v1.186.0 부터 동작의 그림은 계정에 두고(domain/officeActsSync.ts) 실시간에는 그 번호(n)와 눈만 싣는다. 옛 앱이 함께 있거나, 아직 계정에 올리지
 * 못했으면(서버 글 없음 · 닿지 못함 · 받지 않은 크기) 예전처럼 동작까지 한 묶음으로 보낸다 — 앞의 다섯 줄만, 몸의 자리(32×48)만 잘라서.
 */
import type { OfficeActsHave } from '../../../shared/officeActs.ts';
import { OFFICE_ACTS_LOOK } from '../../../shared/officeActs.ts';
import { OFFICE_MOTION_BYTES } from '../../../shared/officeLive.ts';
import type { OfficeMotionFrame } from '../../../shared/officeLive.ts';
import { decodeOfficeEyes, eyeStore } from './eyeStore.ts';
import type { OfficeEyes } from './eyeStore.ts';
import { OfficeAnimationStore, encodeOfficeAnimation, officeAnimation } from './officeAnimation.ts';
import type { OfficeAnimationSlot } from './officeAnimation.ts';
import { OFFICE_OLD_CLIPS } from './officeActs.ts';
import { OFFICE_FACINGS } from './officeSprite.ts';

const MAX_UNPACKED = 1_500_000;
const CENTER = 12;
export type OfficeMotionProfile = { eyes: OfficeEyes; animation: OfficeAnimationStore };
/** 실시간으로 온 것: 동작은 계정에서 받는 새 앱이 보냈으면 null 이다. */
export type OfficeMotionShared = { eyes: OfficeEyes; animation: OfficeAnimationStore | null };

export function officeGaze(x: number, y: number) {
  const bin = (value: number) => Math.max(0, Math.min(4, Math.round(value * 2) + 2));
  return bin(x) + bin(y) * 5;
}

/** 비활성 동작과 끝 프레임 다음의 그림, 저장 오류 등은 제외한다.
 * 큰 그림이 아주 많은 경우에만 키 수를 줄이고 동작 길이는 보존한다. */
function forShare(slot: OfficeAnimationSlot, stride: number): OfficeAnimationSlot {
  const { enabled, automatic, length } = slot;
  const tracks: OfficeAnimationSlot['tracks'] = { D: {}, U: {}, L: {}, R: {} };
  if (enabled && !automatic) for (const dir of OFFICE_FACINGS) {
    let index = 0;
    for (const [key, pixels] of Object.entries(slot.tracks[dir])) {
      if (+key < length && index++ % stride === 0) tracks[dir][+key] = pixels;
    }
  }
  return { enabled, automatic, length, tracks };
}

/** 묶은 결과: 보낼 글, 키를 몇 개에 하나씩 남겼는지(1 이면 모두), 손으로 그린 동작을 뺐는지. */
type Packed = { packed: string; stride: number; dropped: boolean };
async function pack(eyes: OfficeEyes, all: readonly OfficeAnimationSlot[] | null, dropped = false): Promise<Packed> {
  const layer = eyes.enabled && OFFICE_FACINGS.some(dir => eyes.poses[dir].some(Boolean))
    ? { enabled: true, poses: eyes.poses } : null;
  const slots = all?.slice(0, OFFICE_OLD_CLIPS) ?? [];
  if (!layer && !slots.some(slot => slot.enabled)) return { packed: '', stride: 1, dropped };
  for (const stride of [1, 2, 4, 8, 16, 32, 48]) {
    const motion = all && encodeOfficeAnimation(slots.map(slot => forShare(slot, stride)));
    const file = new Blob([JSON.stringify([layer, motion])]);
    if (file.size > MAX_UNPACKED) continue;
    const bytes = await new Response(file.stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
    if (bytes.byteLength <= OFFICE_MOTION_BYTES * 3 / 4) {
      return { packed: btoa(String.fromCharCode(...new Uint8Array(bytes))), stride, dropped };
    }
  }
  // 비정상적으로 복잡한 그림은 내 캐릭터에만 남기고 자동 숨쉬기와 눈은 유지한다.
  if (slots.some(slot => slot.enabled && !slot.automatic)) {
    return pack(eyes, slots.map(slot => slot.automatic ? slot : { ...slot, enabled: false }), true);
  }
  return { packed: '', stride: 1, dropped: true };
}

/** slots 가 null 이면 눈만 싣는다(동작은 계정에 있다). */
export async function packOfficeMotion(eyes: OfficeEyes, slots: readonly OfficeAnimationSlot[] | null): Promise<string> {
  return (await pack(eyes, slots)).packed;
}

/**
 * 같이 있는 동료의 화면에 내 동작이 어떻게 가는지 재 본다(보내지는 않는다): 그림이 많으면 키를 stride 개에 하나씩만 남기고,
 * 그래도 크면 손으로 그린 동작을 뺀다(dropped). 동작 탭이 열려 있고 고치기가 1초 넘게 멈췄을 때 한 번만 부른다 —
 * 혼자 있을 때 압축하지 않는 보내는 쪽의 뜻은 그대로다(ui/OfficeAnimator.tsx).
 */
export async function officeMotionShare(eyes: OfficeEyes, slots: OfficeAnimationSlot[]): Promise<{ stride: number; dropped: boolean }> {
  const { stride, dropped } = await pack(eyes, slots);
  return { stride, dropped };
}

/** 위의 결과를 동작 탭에 알리는 한마디(그림이 많아 줄거나 빠질 때만 — 아니면 빈 글). */
export function officeMotionShareNote(share: { stride: number; dropped: boolean } | null): string {
  if (!share) return '';
  if (share.dropped) return '그림이 많아 같이 있는 동료 화면에는 직접 그린 동작이 보이지 않아요. 키를 줄이면 보여요.';
  if (share.stride > 1) return `그림이 많아 같이 있는 동료 화면에는 키가 ${share.stride}개에 하나씩만 보여요.`;
  return '';
}

/**
 * 내 캐릭터의 동작 · 시선 탭이 열려 있는가(열 때 true, 닫을 때 false 로 짝지어 부른다). 열려 있는 동안 바뀐 동작 묶음은 동료에게 보내지 않고,
 * 닫을 때 한 번 보낸다(OfficeMotionSender.hold — 그리는 동안 손을 멈출 때마다 묶음 전체가 다시 가던 것을 막는다).
 */
let drawing = 0;
const drawingWatchers = new Set<(on: boolean) => void>();
export function officeMotionDrawing(on: boolean): void {
  const was = drawing > 0;
  drawing = Math.max(0, drawing + (on ? 1 : -1));
  if (was !== drawing > 0) for (const fn of drawingWatchers) fn(drawing > 0);
}
/** 위의 열림을 듣는다. 듣기 시작할 때 지금 값을 한 번 알린다. 돌려준 함수로 그만 듣는다. */
export function watchOfficeMotionDrawing(fn: (on: boolean) => void): () => void {
  drawingWatchers.add(fn);
  fn(drawing > 0);
  return () => { drawingWatchers.delete(fn); };
}

export async function unpackOfficeMotion(packed: string): Promise<OfficeMotionShared> {
  if (!packed || packed.length > OFFICE_MOTION_BYTES) throw new Error('동작 크기 초과');
  const bytes = Uint8Array.from(atob(packed), ch => ch.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  let size = 0, raw = '';
  const text = new TextDecoder('utf-8', { fatal: true });
  try {
    for (;;) {
      const { done, value } = await stream.read();
      if (done) break;
      if ((size += value.byteLength) > MAX_UNPACKED) throw new Error('동작 크기 초과');
      raw += text.decode(value, { stream: true });
    }
  } finally { await stream.cancel().catch(() => undefined); }
  const data = JSON.parse(raw + text.decode());
  if (!Array.isArray(data) || data.length !== 2 || (data[1] !== null && typeof data[1] !== 'string')) throw new Error('잘못된 동작');
  return {
    eyes: decodeOfficeEyes(data[0] === null ? null : JSON.stringify(data[0])),
    animation: data[1] === null ? null : OfficeAnimationStore.playback(data[1]),
  };
}

/**
 * 혼자 있을 때는 압축도 하지 않는다. 연속 편집/입장은 마지막 한 번, 시선은 달라진 방향 하나만 보낸다.
 * 시선은 보낸 뒤 적어도 2초(보는 사람이 많으면 더) 지나야 다음 것이 간다. 그리는 동안(hold)에는 바뀐 묶음을 보내지 않는다.
 * numbers 는 계정에 올라가 있는 내 액팅의 번호다: null 이면 올라가 있지 않다(동작까지 묶어 보낸다), undefined 면 아직 맞추는 중이다(잠깐 기다린다).
 */
const WAIT_MS = 4000;
export class OfficeMotionSender {
  private readonly send: (frame: OfficeMotionFrame) => void;
  private viewers = 0;
  private packed: string | undefined;
  private previous = '';
  private nextGaze = 0;
  private gaze = CENTER;
  private lastGaze = CENTER;
  private pending = 0;
  private fresh = false;
  private version = 0;
  private held = false;
  private stale = false;
  private numbers: OfficeActsHave | null | undefined = null;
  /** 옛 앱이 함께 있다. / packed 에 동작까지 들었다. */
  private old = false;
  private whole = true;
  /** 마지막으로 알린 번호. */
  private told = '';
  private until = 0;
  private preparing?: ReturnType<typeof setTimeout>;
  private trailing?: ReturnType<typeof setTimeout>;

  constructor(send: (frame: OfficeMotionFrame) => void) { this.send = send; }

  /** old: 보는 사람 가운데 액팅을 계정에서 받지 못하는 앱이 있다. */
  audience(count: number, fresh: boolean, old = false) {
    const was = this.old;
    if (!this.viewers) this.until = Date.now() + WAIT_MS;
    this.viewers = count;
    this.old = old;
    if (!count) { this.dispose(); return; }
    if (fresh) this.fresh = true;
    if (fresh || was !== old) this.prepare();
  }

  /** 계정에 올라간 내 액팅의 번호가 바뀌었다. 그리는 동안에는 옷을 갈아입은 것만 바로 알리고, 나머지는 닫을 때 한 번 알린다. */
  numbered(numbers: OfficeActsHave | null | undefined) {
    const before = this.numbers;
    if (JSON.stringify(before) === JSON.stringify(numbers)) return;
    this.numbers = numbers;
    if (this.held && !!before === !!numbers && before?.[OFFICE_ACTS_LOOK] === numbers?.[OFFICE_ACTS_LOOK]) { this.stale = true; return; }
    if (this.viewers) this.prepare();
  }

  /**
   * 그리는 동안(동작 · 시선 탭이 열려 있는 동안): 바뀐 것은 기억만 하고 보내지 않는다 — 시선 · 단축 동작 · 새로 온 동료에게는 마지막으로
   * 묶은 것이 그대로 간다. 풀릴 때 바뀐 것이 있었으면 한 번 묶어 보낸다.
   */
  hold(on: boolean) {
    if (this.held === on) return;
    this.held = on;
    if (!on && this.stale) { this.stale = false; this.edited(); }
  }

  edited() {
    if (this.held) { this.stale = true; return; }
    this.packed = undefined;
    this.pending = 0;
    if (this.viewers) this.prepare();
  }

  private prepare() {
    clearTimeout(this.preparing);
    const version = ++this.version;
    this.preparing = setTimeout(async () => {
      this.preparing = undefined;
      // 계정과 맞추는 중이면 번호를 알 때까지 잠깐 기다린다: 곧 필요 없어질 큰 묶음을 모두에게 보내지 않게.
      if (this.numbers === undefined && !this.old && Date.now() < this.until) { this.prepare(); return; }
      const whole = this.old || !this.numbers;
      if (whole !== this.whole) this.packed = undefined;
      const packed = this.packed ?? await packOfficeMotion(eyeStore.getState(), whole ? officeAnimation.getState().slots : null).catch(() => '');
      if (this.version !== version || !this.viewers) return;
      this.packed = packed;
      this.whole = whole;
      const n = this.numbers && Object.keys(this.numbers).length ? this.numbers : undefined, told = n ? JSON.stringify(n) : this.told;
      const anew = this.previous !== packed || (this.fresh && !!packed);
      if (anew || told !== this.told || (this.fresh && n) || this.pending) {
        this.previous = packed;
        this.told = told;
        this.publish({ ...(anew || this.pending ? { p: packed } : {}), ...(n ? { n } : {}), ...(this.pending ? { a: this.pending } : {}) });
      }
      this.pending = 0;
      this.fresh = false;
    }, 700);
  }

  private publish(extra: Pick<OfficeMotionFrame, 'a' | 'p' | 'n'>) {
    clearTimeout(this.trailing);
    this.trailing = undefined;
    this.lastGaze = this.gaze;
    this.nextGaze = Date.now() + Math.max(2000, (this.viewers + 1) * 200);
    this.send({ v: 1, k: 'm', g: this.gaze, ...extra });
  }

  /** 이동 직전에 예약한 방향도 버린다. 새 동료·단축 동작에는 마지막으로 공유한 방향만 붙인다. */
  pauseGaze() {
    if (this.trailing !== undefined) {
      clearTimeout(this.trailing);
      this.trailing = undefined;
    }
    this.gaze = this.lastGaze;
  }

  look(x: number, y: number) {
    this.gaze = officeGaze(x, y);
    if (this.gaze === this.lastGaze || this.trailing !== undefined || !this.viewers || !this.packed) return;
    this.trailing = setTimeout(() => {
      this.trailing = undefined;
      if (this.gaze !== this.lastGaze && this.viewers && this.packed) this.publish({});
    }, Math.max(0, this.nextGaze - Date.now()));
  }

  play(a: number) {
    if (!this.viewers) return;
    if (this.packed === undefined) this.pending = a;
    else if (this.packed || this.told) this.publish({ a });
  }

  dispose() {
    this.version++;
    this.viewers = this.pending = 0;
    this.previous = this.told = '';
    this.fresh = false;
    clearTimeout(this.preparing);
    clearTimeout(this.trailing);
    this.preparing = this.trailing = undefined;
  }
}
