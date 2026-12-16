/** 현재 켜 둔 눈과 동작만 사무실에서 공유한다. 사용자별 저장소와 전송용 데이터를 분리한다. */
import { OFFICE_MOTION_BYTES } from '../../../shared/officeLive.ts';
import type { OfficeMotionFrame } from '../../../shared/officeLive.ts';
import { decodeOfficeEyes, eyeStore } from './eyeStore.ts';
import type { OfficeEyes } from './eyeStore.ts';
import { OfficeAnimationStore, encodeOfficeAnimation, officeAnimation } from './officeAnimation.ts';
import type { OfficeAnimationSlot } from './officeAnimation.ts';
import { OFFICE_FACINGS } from './officeSprite.ts';

const MAX_UNPACKED = 1_500_000;
const CENTER = 12;
export type OfficeMotionProfile = { eyes: OfficeEyes; animation: OfficeAnimationStore };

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

export async function packOfficeMotion(eyes: OfficeEyes, slots: OfficeAnimationSlot[]): Promise<string> {
  const layer = eyes.enabled && OFFICE_FACINGS.some(dir => eyes.poses[dir].some(Boolean))
    ? { enabled: true, poses: eyes.poses } : null;
  if (!layer && !slots.some(slot => slot.enabled)) return '';
  for (const stride of [1, 2, 4, 8, 16, 32, 48]) {
    const motion = encodeOfficeAnimation(slots.map(slot => forShare(slot, stride)));
    const file = new Blob([JSON.stringify([layer, motion])]);
    if (file.size > MAX_UNPACKED) continue;
    const bytes = await new Response(file.stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
    if (bytes.byteLength <= OFFICE_MOTION_BYTES * 3 / 4) {
      return btoa(String.fromCharCode(...new Uint8Array(bytes)));
    }
  }
  // 비정상적으로 복잡한 그림은 내 캐릭터에만 남기고 자동 숨쉬기와 눈은 유지한다.
  if (slots.some(slot => slot.enabled && !slot.automatic)) {
    return packOfficeMotion(eyes, slots.map(slot => slot.automatic ? slot : { ...slot, enabled: false }));
  }
  return '';
}

export async function unpackOfficeMotion(packed: string): Promise<OfficeMotionProfile> {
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
  if (!Array.isArray(data) || data.length !== 2 || typeof data[1] !== 'string') throw new Error('잘못된 동작');
  return {
    eyes: decodeOfficeEyes(data[0] === null ? null : JSON.stringify(data[0])),
    animation: OfficeAnimationStore.playback(data[1]),
  };
}

/** 혼자 있을 때는 압축도 하지 않는다. 연속 편집/입장은 마지막 한 번, 시선은 달라진 방향 하나만 보낸다. */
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
  private preparing?: ReturnType<typeof setTimeout>;
  private trailing?: ReturnType<typeof setTimeout>;

  constructor(send: (frame: OfficeMotionFrame) => void) { this.send = send; }

  audience(count: number, fresh: boolean) {
    this.viewers = count;
    if (!count) { this.dispose(); return; }
    if (!fresh) return;
    this.fresh = true;
    this.prepare();
  }

  edited() {
    this.packed = undefined;
    this.pending = 0;
    if (this.viewers) this.prepare();
  }

  private prepare() {
    clearTimeout(this.preparing);
    const version = ++this.version;
    this.preparing = setTimeout(async () => {
      this.preparing = undefined;
      const packed = this.packed ?? await packOfficeMotion(eyeStore.getState(), officeAnimation.getState().slots).catch(() => '');
      if (this.version !== version || !this.viewers) return;
      this.packed = packed;
      if (this.previous !== packed || (this.fresh && packed) || this.pending) {
        this.previous = packed;
        this.publish({ p: packed, ...(this.pending ? { a: this.pending } : {}) });
      }
      this.pending = 0;
      this.fresh = false;
    }, 700);
  }

  private publish(extra: Pick<OfficeMotionFrame, 'a' | 'p'>) {
    clearTimeout(this.trailing);
    this.trailing = undefined;
    this.lastGaze = this.gaze;
    this.nextGaze = Date.now() + Math.max(1000, (this.viewers + 1) * 200);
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
    else if (this.packed) this.publish({ a });
  }

  dispose() {
    this.version++;
    this.viewers = this.pending = 0;
    this.previous = '';
    this.fresh = false;
    clearTimeout(this.preparing);
    clearTimeout(this.trailing);
    this.preparing = this.trailing = undefined;
  }
}
