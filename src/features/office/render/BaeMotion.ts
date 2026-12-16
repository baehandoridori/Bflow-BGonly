/** 나와 동료 모두 같은 재생기와 눈 합성을 사용한다. 그림은 각 화면에서 보는 방향을 따른다. */
import { officeAnimation, OFFICE_ANIMATION_FPS } from '../domain/officeAnimation.ts';
import type { OfficePerson } from './OfficeScene.ts';
import { eyeStore, eyesPixels } from '../domain/eyeStore.ts';
import { OfficeMotionSender, unpackOfficeMotion } from '../domain/officeMotion.ts';
import type { OfficeMotionProfile } from '../domain/officeMotion.ts';
import { deriveOfficeWalkFrame, officeArtShown } from '../domain/officeSprite.ts';
import type { OfficeArt, OfficeFrameKey } from '../domain/officeSprite.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import type { OfficeMotionFrame } from '../../../shared/officeLive.ts';
import { writeOfficePixelTexture } from './officeTexture.ts';

class Playback {
  private slot = 0;
  private start = 0;
  private written: { key: OfficeFrameKey; pixels: OfficePixels } | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private base: OfficeArt | null = null;
  private source: OfficeArt | null = null;
  private walking = new Map<OfficeFrameKey, OfficePixels>();
  readonly wake: () => void;
  constructor(wake: () => void) { this.wake = wake; }

  private normal(key: OfficeFrameKey) {
    const dir = key[0] as OfficeFacing;
    if (key[1] === '0') return this.base![dir];
    let pose = this.walking.get(key);
    if (!pose) {
      pose = deriveOfficeWalkFrame(this.base![dir], dir, key[1] === '1' ? 1 : 2);
      this.walking.set(key, pose);
    }
    return pose;
  }
  play(index: number) {
    this.slot = index;
    this.start = index ? performance.now() : 0;
    this.wake();
  }
  stop() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
  reset(person: OfficePerson) {
    this.stop();
    this.slot = this.start = 0;
    if (!this.written) return false;
    const { key } = this.written;
    this.written = null;
    return writeOfficePixelTexture(person.textures[key], this.normal(key));
  }
  draw(person: OfficePerson, avatar: OfficeArt, available: boolean, profile: OfficeMotionProfile, dx: number, dy: number) {
    if (this.source !== avatar) {
      this.source = avatar;
      this.base = officeArtShown(avatar);
      this.walking.clear();
      this.written = null;
    }
    const { animation, eyes } = profile;
    const slots = animation.getState().slots;
    const now = performance.now();
    if (!available || person.frame[1] !== '0') { this.slot = this.start = 0; }
    else if (!this.start) this.start = now;
    const elapsed = () => Math.floor((now - this.start) * OFFICE_ANIMATION_FPS / 1000);
    if (this.slot && elapsed() >= slots[this.slot].length) { this.slot = 0; this.start = now; }
    const slot = slots[this.slot];
    const dir = person.frame[0] as OfficeFacing;
    const key = person.frame as OfficeFrameKey;
    const active = !!this.start && slot.enabled;
    let changed = false;
    if (this.written && this.written.key !== key) {
      const before = this.written.key;
      writeOfficePixelTexture(person.textures[before], this.normal(before));
      this.written = null;
      changed = true;
    }
    const frame = active ? elapsed() : 0;
    const normal = this.normal(key);
    const pixels = active ? animation.pixels(this.slot, dir, frame % slot.length, this.base!) : normal;
    const drawn = eyes.enabled ? eyesPixels(pixels, dir, dx, dy, eyes) : pixels;
    if ((this.written?.pixels ?? normal) !== drawn) {
      writeOfficePixelTexture(person.textures[key], drawn);
      this.written = drawn === normal ? null : { key, pixels: drawn };
      changed = true;
    }
    if (!active) this.stop();
    // 멈춘 사무실에서는 초당 12번만 확인하고 홀드 프레임은 다시 그리지 않는다.
    else if (this.timer === undefined) this.timer = setTimeout(() => {
      this.timer = undefined;
      this.wake();
    }, Math.ceil((frame + 1) * 1000 / OFFICE_ANIMATION_FPS - (now - this.start)));
    return changed;
  }
}

/** 접속별로 그림을 한 번만 풀고 뒤따르는 동작 번호와 방향을 재생한다. */
export class BaePeerMotion extends Playback {
  private packed = '';
  private profile?: OfficeMotionProfile;
  private pending = 0;
  private gaze = 12;
  receive({ p, a, g }: OfficeMotionFrame) {
    this.gaze = g;
    if (p !== undefined && p !== this.packed) {
      this.packed = p;
      this.profile = undefined;
      this.pending = 0;
      if (p) void unpackOfficeMotion(p).then(profile => {
        if (this.packed !== p) return;
        this.profile = profile;
        this.play(profile.animation.getState().slots[this.pending]?.enabled ? this.pending : 0);
        this.pending = 0;
      }).catch(() => { if (this.packed === p) this.packed = ''; });
    }
    if (a && this.profile?.animation.getState().slots[a]?.enabled) this.play(a);
    else if (a && !this.profile && this.packed) this.pending = a;
    this.wake();
  }
  step(person: OfficePerson, avatar: OfficeArt, available: boolean) {
    if (!this.profile || !person.mesh.visible) return this.reset(person);
    return this.draw(person, avatar, available, this.profile, (this.gaze % 5 - 2) / 2, (Math.floor(this.gaze / 5) - 2) / 2);
  }
}

export class BaeMotion extends Playback {
  private unsubscribe: () => void;
  private unwatchEye: () => void;
  private sender?: OfficeMotionSender;
  private cursor: { x: number; y: number } | null = null;
  private readonly point = (e: PointerEvent) => {
    if (!eyeStore.getState().enabled || e.pointerType === 'touch') return;
    this.cursor = { x: e.clientX, y: e.clientY };
    this.wake();
  };
  private readonly center = () => {
    if (this.cursor) { this.cursor = null; this.wake(); }
  };
  get tracksEyes() { return eyeStore.getState().enabled && !!this.cursor; }
  constructor(wake: () => void, send?: (frame: OfficeMotionFrame) => void) {
    super(wake);
    if (send) this.sender = new OfficeMotionSender(send);
    this.unwatchEye = eyeStore.subscribe(() => {
      if (!eyeStore.getState().enabled) this.cursor = null;
      this.sender?.edited();
      this.wake();
    });
    window.addEventListener('pointermove', this.point, { passive: true, capture: true });
    document.documentElement.addEventListener('pointerleave', this.center);
    window.addEventListener('blur', this.center);
    this.unsubscribe = officeAnimation.subscribe(() => { this.play(0); this.sender?.edited(); });
  }
  audience(count: number, fresh: boolean) { this.sender?.audience(count, fresh); }
  dispose() {
    this.unsubscribe();
    this.unwatchEye();
    this.stop();
    this.sender?.dispose();
    window.removeEventListener('pointermove', this.point, true);
    document.documentElement.removeEventListener('pointerleave', this.center);
    window.removeEventListener('blur', this.center);
  }
  trigger(index: number) {
    if (!officeAnimation.getState().slots[index]?.enabled) return false;
    this.play(index);
    this.sender?.play(index);
    window.dispatchEvent(new CustomEvent('bae:motion', { detail: index }));
    return true;
  }
  step(me: OfficePerson, avatar: OfficeArt, state: 'moving' | 'busy' | 'idle', head: { x: number; y: number } | null) {
    const eyes = eyeStore.getState();
    const dx = head && this.cursor ? this.cursor.x - head.x : 0;
    const dy = head && this.cursor ? this.cursor.y - head.y : 0;
    const length = Math.max(70, Math.hypot(dx, dy));
    if (state === 'moving') this.sender?.pauseGaze();
    else if (eyes.enabled && Object.values(eyes.poses).some(pair => pair.some(Boolean))) this.sender?.look(dx / length, dy / length);
    return this.draw(me, avatar, state === 'idle', { animation: officeAnimation, eyes }, dx / length, dy / length);
  }
}
