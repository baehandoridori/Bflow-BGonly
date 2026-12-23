/**
 * 나와 동료 모두 같은 재생기와 눈 합성을 사용한다. 그림은 각 화면에서 보는 방향을 따른다.
 * 내 캐릭터 그림은 한 획마다 같은 객체가 제자리에서 고쳐지므로, 걷는 그림 · 빈 방향의 대신 그림은 객체가 아니라 점이 바뀌었는지로 다시
 * 만든다 — 그림 창고의 rev 를 받으면 rev 가 바뀐 때만 점을 본다(officeMotionRedraw). 동료의 그림은 바뀔 때 새 객체로 오므로 객체만 본다.
 * 다시 만들 때 서 있는 그림의 사본을 떠 두고(officeAnimationFixedArt) 재생에 쓴다 — 숨쉬기도 그 사본이면 점을 다시 견주지 않는다.
 * 동작의 그림 위 눈은 머리가 옮겨 간 만큼 옮기고(officeEyesShift), 찾지 못하는 그림(뒤돈 그림 · 다시 그린 얼굴)에는 그리지 않는다.
 * 어항에 비친 모습(through)도 같은 재생기가 만든다: 사무실에서 마지막으로 그린 그 칸을 어항에서 보이는 방향으로 그린다.
 */
import { officeAnimation, officeAnimationFixedArt, OFFICE_ANIMATION_FPS } from '../domain/officeAnimation.ts';
import type { OfficePerson } from './OfficeScene.ts';
import { eyeStore, eyesPixels, officeEyesMark, officeEyesShift } from '../domain/eyeStore.ts';
import { OfficeMotionSender, unpackOfficeMotion, watchOfficeMotionDrawing } from '../domain/officeMotion.ts';
import type { OfficeMotionProfile } from '../domain/officeMotion.ts';
import { OFFICE_FACINGS, deriveOfficeWalkFrame, officeArtShown } from '../domain/officeSprite.ts';
import type { OfficeArt, OfficeFrameKey } from '../domain/officeSprite.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import type { OfficeMotionFrame } from '../../../shared/officeLive.ts';
import { writeOfficePixelTexture } from './officeTexture.ts';

/** 캐릭터 그림 넷의 점이 기억해 둔 것과 같은가. */
function samePicture(art: OfficeArt, stamp: readonly Uint8ClampedArray[]): boolean {
  return OFFICE_FACINGS.every((dir, n) => {
    const now = art[dir].data, then = stamp[n];
    if (now.length !== then.length) return false;
    for (let i = 0; i < now.length; i++) if (now[i] !== then[i]) return false;
    return true;
  });
}

/** 재생기가 마지막으로 그림을 만들 때 본 것: 그 캐릭터 그림(객체), 그때의 점, 그때의 그림 창고 rev(받았으면). */
export interface OfficeMotionSeen { source: OfficeArt; stamp: readonly Uint8ClampedArray[]; rev?: number }

/**
 * 걷는 그림 · 빈 방향의 대신 그림을 다시 만들 때인가.
 *  - 다른 객체면 늘 그렇다. 동료의 그림은 바뀔 때 새 객체로 온다(render/officePeople.ts) — inPlace 가 아니면 객체만 본다.
 *  - 같은 객체: 내 캐릭터(inPlace)는 한 획마다 제자리에서 고쳐진다. 그림 창고의 rev 를 받으면 rev 가 그대로인 동안은 점을 보지 않고
 *    (한 장마다 네 방향의 점 값 24,576 개를 견주지 않게), 받지 않으면 한 장마다 점을 견준다.
 */
export function officeMotionRedraw(seen: OfficeMotionSeen | null, avatar: OfficeArt, inPlace: boolean, rev?: number): boolean {
  if (!seen || seen.source !== avatar) return true;
  if (!inPlace || (rev !== undefined && rev === seen.rev)) return false;
  return !samePicture(avatar, seen.stamp);
}

/** 지금 보이는 칸: 어느 묶음의 몇 번 동작 · 몇 번째 칸인가. active 가 아니면 서 있거나 걷는 그림이다. */
interface OfficeMotionNow { profile: OfficeMotionProfile; active: boolean; slot: number; start: number; frame: number }

class Playback {
  /** 마지막에 그린 칸. 재생하지 않는 사람(동작을 보내지 않은 동료)은 null. */
  protected now: OfficeMotionNow | null = null;
  private slot = 0;
  private start = 0;
  private written: { key: OfficeFrameKey; pixels: OfficePixels } | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  /** 재생에 쓰는 서 있는 그림: 캐릭터 그림(빈 방향은 기본 캐릭터)의 사본이다 — 제자리에서 고치지 않는다. */
  private base: OfficeArt | null = null;
  /** base 를 만들 때 본 캐릭터 그림(제자리에서 고쳐진 것을 알아본다). */
  private seen: OfficeMotionSeen | null = null;
  /** 캐릭터 그림이 같은 객체인 채 제자리에서 고쳐질 수 있는가(내 캐릭터). 동료는 아니다. */
  protected readonly inPlace: boolean = true;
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
  /** 그 칸을 key 의 방향으로 그린 그림. 사무실의 그림과 어항에 비친 그림이 함께 쓴다. */
  private picture(key: OfficeFrameKey, { profile: { animation, eyes }, active, slot, frame }: OfficeMotionNow, dx: number, dy: number): OfficePixels {
    const dir = key[0] as OfficeFacing;
    const pixels = active ? animation.pixels(slot, dir, frame, this.base!) : this.normal(key);
    if (!eyes.enabled) return pixels;
    // 걷는 그림은 다리만 바뀌므로 서 있는 자리 그대로다. 동작의 그림은 머리가 옮겨 간 만큼 — 못 찾으면 눈을 그리지 않는다.
    const at = active ? officeEyesShift(this.base![dir], pixels, eyes.poses[dir]) : undefined;
    return at === null ? pixels : eyesPixels(pixels, dir, dx, dy, eyes, at);
  }
  protected reflect(key: OfficeFrameKey, dx: number, dy: number): OfficePixels | null {
    return this.now && this.picture(key, this.now, dx, dy);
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
    this.now = null;
    this.slot = this.start = 0;
    if (!this.written) return false;
    const { key } = this.written;
    this.written = null;
    return writeOfficePixelTexture(person.textures[key], this.normal(key));
  }
  /** rev: 그림 창고의 rev(내 캐릭터 — 주면 바뀐 때만 점을 본다). */
  draw(person: OfficePerson, avatar: OfficeArt, available: boolean, profile: OfficeMotionProfile, dx: number, dy: number, rev?: number) {
    if (officeMotionRedraw(this.seen, avatar, this.inPlace, rev)) {
      this.seen = { source: avatar, stamp: OFFICE_FACINGS.map((dir) => avatar[dir].data.slice()), rev };
      const shown = officeArtShown(avatar), base = {} as OfficeArt;
      for (const dir of OFFICE_FACINGS) base[dir] = { w: shown[dir].w, h: shown[dir].h, data: shown[dir].data.slice() };
      this.base = officeAnimationFixedArt(base);
      this.walking.clear();
      this.written = null;
    } else if (this.seen) this.seen.rev = rev;
    const slots = profile.animation.getState().slots;
    const now = performance.now();
    if (!available || person.frame[1] !== '0') { this.slot = this.start = 0; }
    else if (!this.start) this.start = now;
    const elapsed = () => Math.floor((now - this.start) * OFFICE_ANIMATION_FPS / 1000);
    if (this.slot && elapsed() >= slots[this.slot].length) { this.slot = 0; this.start = now; }
    const slot = slots[this.slot];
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
    this.now = { profile, active, slot: this.slot, start: this.start, frame: frame % slot.length };
    const drawn = this.picture(key, this.now, dx, dy);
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
  // 동료의 그림은 바뀔 때 새 객체로 온다(render/officePeople.ts — 같은 객체면 같은 그림으로 본다).
  protected override readonly inPlace = false;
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
  private get look() { return { dx: (this.gaze % 5 - 2) / 2, dy: (Math.floor(this.gaze / 5) - 2) / 2 }; }
  /** watched: 화면에 없는 사람도 재생한다(어항 너머로 보고 있다). */
  step(person: OfficePerson, avatar: OfficeArt, available: boolean, watched = false) {
    if (!this.profile || !(person.mesh.visible || watched)) return this.reset(person);
    const { dx, dy } = this.look;
    return this.draw(person, avatar, available, this.profile, dx, dy);
  }
  /** 어항에 비친 모습. side: 화면의 좌우가 어항에서 뒤집히면 -1(domain/officeAquarium.ts 의 officeGlassGaze). */
  through(key: OfficeFrameKey, side: 1 | -1): { pixels: OfficePixels } | null {
    const { dx, dy } = this.look, pixels = this.reflect(key, side * dx, dy);
    return pixels && { pixels };
  }
}

export class BaeMotion extends Playback {
  private unsubscribe: () => void;
  private unwatchEye: () => void;
  private unwatchDrawing: () => void;
  private sender?: OfficeMotionSender;
  private cursor: { x: number; y: number } | null = null;
  /** 어항에 비친 눈의 자리: 마우스가 움직였을 때만 새로 적는다(through). */
  private glance: { cursor: object | null; eyes: string } = { cursor: null, eyes: '' };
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
    // 동작 · 시선 탭이 열려 있는 동안은 바뀐 묶음을 보내지 않고 닫을 때 한 번 보낸다.
    this.unwatchDrawing = watchOfficeMotionDrawing((on) => this.sender?.hold(on));
  }
  /** 얼굴(창의 자리)에서 마우스 쪽. 마우스를 모르면 앞을 본다. */
  private toward(face: { x: number; y: number } | null) {
    const x = face && this.cursor ? this.cursor.x - face.x : 0, y = face && this.cursor ? this.cursor.y - face.y : 0;
    const length = Math.max(70, Math.hypot(x, y));
    return { dx: x / length, dy: y / length };
  }
  /**
   * 어항에 비친 내 모습. face: 비친 내 얼굴이 있는 창의 자리.
   * stir 은 누른 동작의 칸과 눈이 놓인 자리다 — 바뀌는 동안에는 비친 모습이 사라지지 않는다. 저절로 도는 숨쉬기는 넣지 않는다
   * (넣으면 숨쉬기를 켠 사람의 모습이 영영 남아 어항을 가린다). 마우스는 가만히 있는데 화면이 물고기를 따라가 눈의 방향만 바뀐 것도 넣지 않는다.
   */
  through(key: OfficeFrameKey, face: { x: number; y: number } | null): { pixels: OfficePixels; stir: string } | null {
    const { now } = this, { dx, dy } = this.toward(face), pixels = this.reflect(key, dx, dy);
    if (!now || !pixels) return null;
    if (this.glance.cursor !== this.cursor) this.glance = { cursor: this.cursor, eyes: officeEyesMark(key[0] as OfficeFacing, dx, dy, now.profile.eyes) };
    const act = now.active && now.slot ? now.start + ':' + now.frame : '', { eyes } = this.glance;
    return { pixels, stir: act || eyes ? act + '|' + eyes : '' };
  }
  audience(count: number, fresh: boolean) { this.sender?.audience(count, fresh); }
  dispose() {
    this.unsubscribe();
    this.unwatchEye();
    this.unwatchDrawing();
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
  /** rev: 내 그림 창고의 rev(domain/officeArtStore.ts). 주면 그림이 바뀌었는지 rev 가 바뀐 때만 점으로 본다 — 주지 않으면 한 장마다 본다. */
  step(me: OfficePerson, avatar: OfficeArt, state: 'moving' | 'busy' | 'idle', head: { x: number; y: number } | null, rev?: number) {
    const eyes = eyeStore.getState();
    const { dx, dy } = this.toward(head);
    if (state === 'moving') this.sender?.pauseGaze();
    else if (eyes.enabled && Object.values(eyes.poses).some(pair => pair.some(Boolean))) this.sender?.look(dx, dy);
    return this.draw(me, avatar, state === 'idle', { animation: officeAnimation, eyes }, dx, dy, rev);
  }
}
