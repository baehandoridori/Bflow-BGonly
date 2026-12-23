/**
 * 나와 동료 모두 같은 재생기와 눈 합성을 사용한다. 그림은 각 화면에서 보는 방향을 따른다.
 * 내 캐릭터 그림은 한 획마다 같은 객체가 제자리에서 고쳐지므로, 걷는 그림 · 빈 방향의 대신 그림은 객체가 아니라 점이 바뀌었는지로 다시
 * 만든다 — 그림 창고의 rev 를 받으면 rev 가 바뀐 때만 점을 본다(officeMotionRedraw). 동료의 그림은 바뀔 때 새 객체로 오므로 객체만 본다.
 * 다시 만들 때 서 있는 그림의 사본을 떠 두고(officeAnimationFixedArt) 재생에 쓴다 — 숨쉬기도 그 사본이면 점을 다시 견주지 않는다.
 * 동작의 그림 위 눈은 머리가 옮겨 간 만큼 옮기고(officeEyesShift), 찾지 못하는 그림(뒤돈 그림 · 다시 그린 얼굴)에는 그리지 않는다.
 * 어항에 비친 모습(through)도 같은 재생기가 만든다: 사무실에서 마지막으로 그린 그 칸을 어항에서 보이는 방향으로 그린다.
 */
import { OFFICE_CLIP, officePlayClip, officeRestClip } from '../domain/officeActs.ts';
import { officeActsBoard } from '../domain/officeActsSync.ts';
import { OfficeAnimationStore, officeAnimation, officeAnimationFixedArt, OFFICE_ANIMATION_FPS } from '../domain/officeAnimation.ts';
import type { OfficeAnimationSlot } from '../domain/officeAnimation.ts';
import type { OfficePerson } from './OfficeScene.ts';
import { decodeOfficeEyes, eyeStore, eyesPixels, officeEyesMark, officeEyesShift } from '../domain/eyeStore.ts';
import { OfficeMotionSender, unpackOfficeMotion, watchOfficeMotionDrawing } from '../domain/officeMotion.ts';
import type { OfficeMotionProfile, OfficeMotionShared } from '../domain/officeMotion.ts';
import { OFFICE_FACINGS, deriveOfficeWalkFrame, officeArtShown } from '../domain/officeSprite.ts';
import type { OfficeArt, OfficeFrameKey } from '../domain/officeSprite.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import { officeTrim } from '../domain/officeWide.ts';
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import type { OfficeMotionFrame } from '../../../shared/officeLive.ts';

/** 한 칸의 길이(ms)와, 이만큼의 시간이 몇 칸인가. */
const CELL_MS = 1000 / OFFICE_ANIMATION_FPS;
const officeTicks = (ms: number) => Math.floor(ms / CELL_MS + 1e-6);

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

/** idle: 가만히 서 있다 · seat: 앉아 있다(내 자리 · 소파 · 게임 탁자 · 끌리는 의자) · moving: 걷는다 · busy: 들리거나 구르는 등 재생기가 끼어들지 않는 때. */
export type OfficeMotionState = 'idle' | 'seat' | 'moving' | 'busy';

/**
 * 도는 칸 줄 하나. 저절로 되풀이하는 것(서 있기 · 앉아 있기)은 모두가 같은 초당 12칸 시계의 눈금에서 세고(start = 시작한 눈금 — 스무 명이 앉아
 * 있어도 사무실은 1초에 12번보다 더 그리지 않는다), 누르거나 움직여 시작하는 한 번짜리(once)는 그 순간부터 센다(start = 시작한 시각).
 */
interface OfficeMotionRun { clip: number; once: boolean; start: number; slot: OfficeAnimationSlot }
/** 지금 보이는 칸. run 이 null 이면 서 있거나 걷는 그림이다. */
interface OfficeMotionNow { profile: OfficeMotionProfile; run: OfficeMotionRun | null; frame: number }

/** 누른 동작은 이 시간 안에 서거나 앉으면 시작한다(동료의 걸음은 조금 늦게 멈춘다). */
const WISH_MS = 1000;

class Playback {
  /** 마지막에 그린 칸. 재생하지 않는 사람(동작을 보내지 않은 동료)은 null. */
  protected now: OfficeMotionNow | null = null;
  private run: OfficeMotionRun | null = null;
  private last: OfficeMotionState | null = null;
  /** busy 를 뺀 마지막 상태. 처음 보는 사람(null)이 이미 앉아 있으면 앉는 동작 없이 앉아 있기부터 한다. */
  private posture: OfficeMotionState | null = null;
  private wish: { n: number; by: number } | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  /** 다음에 깨울 시각(0 이면 깨울 일이 없다). */
  private due = 0;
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
  /** 그 칸을 key 의 방향으로 그린 그림(몸 밖에 그린 것이 있을 때만 64×64). 사무실의 그림과 어항에 비친 그림이 함께 쓴다. */
  private picture(key: OfficeFrameKey, { profile: { animation, eyes }, run, frame }: OfficeMotionNow, dx: number, dy: number): OfficePixels {
    const dir = key[0] as OfficeFacing;
    const pixels = run ? officeTrim(animation.pixels(run.clip, dir, frame, this.base!)) : this.normal(key);
    if (!eyes.enabled) return pixels;
    // 걷는 그림은 다리만 바뀌므로 서 있는 자리 그대로다. 동작의 그림은 머리가 옮겨 간 만큼 — 못 찾으면 눈을 그리지 않는다.
    const at = run ? officeEyesShift(this.base![dir], pixels, eyes.poses[dir]) : undefined;
    return at === null ? pixels : eyesPixels(pixels, dir, dx, dy, eyes, at);
  }
  protected reflect(key: OfficeFrameKey, dx: number, dy: number): OfficePixels | null {
    return this.now && this.picture(key, this.now, dx, dy);
  }
  /** 도는 동작이 몸의 맨 위보다 가장 높이 올라가는 점의 수(이름표 · 말풍선이 그만큼 비킨다 — 칸마다 움직이지 않는다). */
  rise(dir: OfficeFacing): number {
    return this.now?.run ? this.now.profile.animation.rise(this.now.run.clip, dir) : 0;
  }
  /** 동작 n(1~4)을 시작하려 한다. 서 있으면 동작 n, 앉아 있으면 앉아서 동작 n 이 다음 장에 첫 칸부터 돈다. */
  protected want(n: number) {
    this.wish = { n, by: performance.now() + WISH_MS };
    this.wake();
  }
  stop() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.due = 0;
  }
  /** 재생을 접는다: 다시 보이면 처음 보는 사람처럼 시작한다. */
  reset() {
    this.stop();
    this.now = this.run = this.last = this.posture = this.wish = null;
  }
  /** 상태가 바뀐 장에 무엇을 돌릴지 정한다. 걷거나 바빠지면 하던 것은 그 자리에서 잘린다(일은 이 재생기를 기다리지 않는다). */
  private turn(state: OfficeMotionState, slots: readonly OfficeAnimationSlot[], animation: OfficeAnimationStore, now: number, tick: number, reduce: boolean) {
    const loop = (): OfficeMotionRun => { const clip = officeRestClip(state === 'seat'); return { clip, once: false, start: tick, slot: slots[clip] }; };
    const once = (clip: number): OfficeMotionRun | null => (slots[clip]?.enabled && animation.drawn(clip) ? { clip, once: true, start: now, slot: slots[clip] } : null);
    const rests = state === 'idle' || state === 'seat';
    if (state !== this.last) {
      // 앉을 때 · 일어설 때의 토막: 움직임을 줄였으면 하지 않는다. 일하느라 잠깐 끊겼다 이어진 앉아 있기는 다시 앉는 것이 아니다.
      const edge = state === 'seat' ? (this.posture && this.posture !== 'seat' ? OFFICE_CLIP.SIT_START : null) : state === 'idle' && this.last === 'seat' ? OFFICE_CLIP.SIT_END : null;
      this.run = !rests ? null : (edge !== null && !reduce ? once(edge) : null) ?? loop();
      this.last = state;
      if (state !== 'busy') this.posture = state;
    } else if (this.run && slots[this.run.clip] !== this.run.slot) this.run = loop(); // 고쳤거나 다른 옷의 동작으로 바뀌었다
    if (this.wish && now > this.wish.by) this.wish = null;
    if (this.wish && rests) {
      this.run = once(officePlayClip(this.wish.n, state === 'seat')) ?? this.run;
      this.wish = null;
    }
    if (this.run?.once && officeTicks(now - this.run.start) >= this.run.slot.length) this.run = loop();
  }
  /** 이 장에 걸칠 그림. 걷는 그림 그대로면 null(OfficeScene 의 showPerson 에 넘긴다). rev: 그림 창고의 rev(내 캐릭터 — 주면 바뀐 때만 점을 본다). */
  protected draw(person: Pick<OfficePerson, 'frame'>, avatar: OfficeArt, state: OfficeMotionState, profile: OfficeMotionProfile, dx: number, dy: number, reduce: boolean, rev?: number): OfficePixels | null {
    if (officeMotionRedraw(this.seen, avatar, this.inPlace, rev)) {
      this.seen = { source: avatar, stamp: OFFICE_FACINGS.map((dir) => avatar[dir].data.slice()), rev };
      const shown = officeArtShown(avatar), base = {} as OfficeArt;
      for (const dir of OFFICE_FACINGS) base[dir] = { w: shown[dir].w, h: shown[dir].h, data: shown[dir].data.slice() };
      this.base = officeAnimationFixedArt(base);
      this.walking.clear();
    } else if (this.seen) this.seen.rev = rev;
    const { animation } = profile, { slots } = animation.getState(), now = performance.now(), tick = officeTicks(now), key = person.frame as OfficeFrameKey;
    this.turn(key[1] === '0' ? state : 'moving', slots, animation, now, tick, reduce);
    const run = this.run?.slot.enabled && animation.drawn(this.run.clip) ? this.run : null;
    // 움직임을 줄였으면 앉아 있기는 첫 칸에 멈춘다(숨쉬기와 누른 동작은 예전부터 돌던 것이라 그대로다).
    const still = reduce && run?.clip === OFFICE_CLIP.SIT;
    const frame = !run || still ? 0 : run.once ? officeTicks(now - run.start) : (tick - run.start) % run.slot.length;
    this.now = { profile, run, frame };
    this.sleep(now, !run || still ? 0 : this.next(run, frame, tick, animation));
    const drawn = this.picture(key, this.now, dx, dy);
    return drawn === this.normal(key) ? null : drawn;
  }
  /** 그림이 다음에 바뀌는 시각. 바뀔 일이 없으면 0. */
  private next(run: OfficeMotionRun, frame: number, tick: number, animation: OfficeAnimationStore): number {
    const cells = animation.nextChange(run.clip, frame), { length } = run.slot;
    if (run.once) return run.start + Math.min(length, frame + (cells || length)) * CELL_MS;
    return cells ? (tick + cells) * CELL_MS : 0;
  }
  /** 멈춘 사무실을 그때 한 번 깨운다. 그림이 그대로인 칸에서는 깨우지 않는다. */
  private sleep(now: number, due: number) {
    if (due === this.due) return;
    this.stop();
    if (!due) return;
    this.due = due;
    this.timer = setTimeout(() => { this.due = 0; this.timer = undefined; this.wake(); }, Math.max(1, Math.ceil(due - now)));
  }
}

/** 눈도 동작도 켜지 않은 것(온 것에 한쪽만 있을 때 나머지 자리에 쓴다). */
const NO_EYES = decodeOfficeEyes(null), NO_ACTS = new OfficeAnimationStore();
/**
 * 동료 한 사람의 재생. 실시간으로 온 눈 · 동작 번호 · 방향과, 계정에서 받은 액팅(step 의 acts — domain/officeActsPeers.ts)을 함께 쓴다.
 * 액팅을 계정에서 받지 못한 사람(옛 앱 · 아직 못 올린 사람)은 실시간으로 온 묶음의 동작이다.
 */
export class BaePeerMotion extends Playback {
  // 동료의 그림은 바뀔 때 새 객체로 온다(render/officePeople.ts — 같은 객체면 같은 그림으로 본다).
  protected override readonly inPlace = false;
  private packed = '';
  private shared?: OfficeMotionShared;
  private profile: OfficeMotionProfile | null = null;
  private gaze = 12;
  receive({ p, a, g }: OfficeMotionFrame) {
    this.gaze = g;
    if (p !== undefined && p !== this.packed) {
      this.packed = p;
      this.shared = undefined;
      if (p) void unpackOfficeMotion(p).then(shared => {
        if (this.packed !== p) return;
        this.shared = shared;
        this.wake();
      }).catch(() => { if (this.packed === p) this.packed = ''; });
    }
    if (a) this.want(a);
    this.wake();
  }
  private get look() { return { dx: (this.gaze % 5 - 2) / 2, dy: (Math.floor(this.gaze / 5) - 2) / 2 }; }
  /** 이 장에 걸칠 그림(없으면 null). acts: 계정에서 받은 액팅. watched: 화면에 없는 사람도 재생한다(어항 너머로 보고 있다). */
  step(person: OfficePerson, avatar: OfficeArt, state: OfficeMotionState, watched = false, reduce = false, acts: OfficeAnimationStore | null = null): OfficePixels | null {
    const animation = acts ?? this.shared?.animation ?? null, eyes = this.shared?.eyes ?? NO_EYES;
    // 재생할 것이 아직 없다. 그사이 온 동작 번호는 버리지 않는다 — 곧(1초 안에) 풀리면 그때 시작한다.
    if (!(animation || this.shared) || !(person.mesh.visible || watched)) { if (this.now) this.reset(); return null; }
    if (this.profile?.eyes !== eyes || this.profile.animation !== (animation ?? NO_ACTS)) this.profile = { eyes, animation: animation ?? NO_ACTS };
    const { dx, dy } = this.look;
    return this.draw(person, avatar, state, this.profile, dx, dy, reduce);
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
  private unwatchNumbers: () => void;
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
    this.unsubscribe = officeAnimation.subscribe(() => { this.sender?.edited(); this.wake(); });
    // 동작 · 시선 탭이 열려 있는 동안은 바뀐 묶음을 보내지 않고 닫을 때 한 번 보낸다.
    this.unwatchDrawing = watchOfficeMotionDrawing((on) => this.sender?.hold(on));
    // 계정에 올라간 액팅의 번호. 아직 맞추는 중이면 undefined 다.
    const numbered = () => { const { note, numbers } = officeActsBoard.get(); this.sender?.numbered(note === 'checking' ? undefined : numbers); };
    this.unwatchNumbers = officeActsBoard.subscribe(numbered);
    numbered();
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
    const act = now.run?.once ? now.run.start + ':' + now.frame : '', { eyes } = this.glance;
    return { pixels, stir: act || eyes ? act + '|' + eyes : '' };
  }
  /** old: 액팅을 계정에서 받지 못하는 옛 앱이 함께 있다. */
  audience(count: number, fresh: boolean, old = false) { this.sender?.audience(count, fresh, old); }
  dispose() {
    this.unsubscribe();
    this.unwatchEye();
    this.unwatchDrawing();
    this.unwatchNumbers();
    this.stop();
    this.sender?.dispose();
    window.removeEventListener('pointermove', this.point, true);
    document.documentElement.removeEventListener('pointerleave', this.center);
    window.removeEventListener('blur', this.center);
  }
  /** 동작 n(1~4)을 시작한다. seated: 앉아 있으면 앉아서 하는 동작이다. 꺼 두었거나 그리지 않았으면 false. */
  trigger(n: number, seated: boolean) {
    const clip = officePlayClip(n, seated);
    if (!officeAnimation.getState().slots[clip]?.enabled || (seated && !officeAnimation.drawn(clip))) return false;
    this.want(n);
    this.sender?.play(n);
    window.dispatchEvent(new CustomEvent('bae:motion', { detail: n }));
    return true;
  }
  /** 이 장에 걸칠 내 그림(없으면 null). rev: 내 그림 창고의 rev(domain/officeArtStore.ts). 주면 그림이 바뀌었는지 rev 가 바뀐 때만 점으로 본다. */
  step(me: OfficePerson, avatar: OfficeArt, state: OfficeMotionState, head: { x: number; y: number } | null, reduce: boolean, rev?: number): OfficePixels | null {
    const eyes = eyeStore.getState();
    const { dx, dy } = this.toward(head);
    if (state === 'moving') this.sender?.pauseGaze();
    else if (eyes.enabled && Object.values(eyes.poses).some(pair => pair.some(Boolean))) this.sender?.look(dx, dy);
    return this.draw(me, avatar, state, { animation: officeAnimation, eyes }, dx, dy, reduce, rev);
  }
}
