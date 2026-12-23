/**
 * 나와 동료 모두 같은 재생기와 눈 합성을 사용한다. 그림은 각 화면에서 보는 방향을 따른다.
 * 내 캐릭터 그림은 한 획마다 같은 객체가 제자리에서 고쳐지므로, 걷는 그림 · 빈 방향의 대신 그림은 객체가 아니라 점이 바뀌었는지로 다시
 * 만든다 — 그림 창고의 rev 를 받으면 rev 가 바뀐 때만 점을 본다(officeMotionRedraw). 동료의 그림은 바뀔 때 새 객체로 오므로 객체만 본다.
 * 다시 만들 때 서 있는 그림의 사본을 떠 두고(officeAnimationFixedArt) 재생에 쓴다 — 숨쉬기도 그 사본이면 점을 다시 견주지 않는다.
 * 동작의 그림 위 눈은 머리가 옮겨 간 만큼 옮기고(officeEyesShift), 찾지 못하는 그림(뒤돈 그림 · 다시 그린 얼굴)에는 그리지 않는다.
 * 무엇을 돌릴지(걷기 · 인사 · 담배 …)는 domain/officeActsTurn.ts 가 정한다. 여기로는 이미 일어난 일만 들어온다 — 일은 그림을 기다리지 않는다.
 * 표정과 쓰는 것(domain/officeLook.ts)은 시선까지 얹은 그림 위에 얹는다: 서 있고 걷는 그림은 제자리, 동작의 그림은 머리가 옮겨 간 자리다.
 * 만들지 않은 사람의 그림은 점까지 예전과 같다(같은 객체를 돌려준다).
 * 어항에 비친 모습(through)도 같은 재생기가 만든다: 사무실에서 마지막으로 그린 그 칸을 어항에서 보이는 방향으로 그린다.
 */
import { OFFICE_CLIPS, officePlayClip } from '../domain/officeActs.ts';
import type { OfficeOnce } from '../domain/officeActs.ts';
import { officeActsBoard } from '../domain/officeActsSync.ts';
import { OfficeActsTurn } from '../domain/officeActsTurn.ts';
import type { OfficeActRun, OfficeDoing } from '../domain/officeActsTurn.ts';
import { OfficeAnimationStore, officeAnimation, officeAnimationFixedArt } from '../domain/officeAnimation.ts';
import type { OfficePerson } from './OfficeScene.ts';
import { decodeOfficeEyes, eyeStore, eyesPixels, officeEyesMark, officeEyesShift } from '../domain/eyeStore.ts';
import { OfficeMotionSender, unpackOfficeMotion, watchOfficeMotionDrawing } from '../domain/officeMotion.ts';
import type { OfficeMotionProfile, OfficeMotionShared } from '../domain/officeMotion.ts';
import { OfficeHeadFinder } from '../domain/officeHead.ts';
import { OFFICE_UNWORN, officeLayered, officeLayersRise, officeWearIn, officeWearLayers } from '../domain/officeLook.ts';
import type { OfficeWorn } from '../domain/officeLook.ts';
import { officeWear } from '../domain/officeWear.ts';
import { OFFICE_FACINGS, deriveOfficeWalkFrame, officeArtShown } from '../domain/officeSprite.ts';
import type { OfficeArt, OfficeFrameKey } from '../domain/officeSprite.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import { officeTrim } from '../domain/officeWide.ts';
import { officeWearText, readOfficeWearText } from '../../../shared/officeActs.ts';
import type { OfficeWearNow } from '../../../shared/officeActs.ts';
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import type { OfficeMotionFrame } from '../../../shared/officeLive.ts';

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

/** 지금 보이는 칸. run 이 null 이면 서 있거나 걷는 그림이다. shut: 저절로 눈을 감은 순간이다. */
interface OfficeMotionNow { profile: OfficeMotionProfile; run: OfficeActRun | null; frame: number; worn: OfficeWorn; shut: boolean }
/** 가끔 저절로 깜빡이기: 이만큼(ms)마다 두 칸 동안 눈을 감는다. */
const BLINK = { from: 2500, to: 6500, shut: 165 };

class Playback {
  /** 마지막에 그린 칸. 재생하지 않는 사람(동작을 보내지 않은 동료)은 null. */
  protected now: OfficeMotionNow | null = null;
  private readonly turn = new OfficeActsTurn();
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
  /** 머리 찾기(쓴 사람만, 서 있는 그림이 바뀌면 새로). */
  private finder: OfficeHeadFinder | null = null;
  /** 쓴 것이 몸 위로 올라간 점의 수를 마지막으로 셈한 것(rise). */
  private high: { dir: OfficeFacing; worn: OfficeWorn; slot: unknown; finder: OfficeHeadFinder; rise: number } | null = null;
  /** 다음에 눈을 감을 시각(0 이면 깜빡이지 않는다). */
  private blinkAt = 0;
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
  private picture(key: OfficeFrameKey, now: OfficeMotionNow, dx: number, dy: number): OfficePixels {
    const { profile: { animation }, run, frame, worn, shut } = now, dir = key[0] as OfficeFacing, seen = this.gazed(key, now, dx, dy);
    if (!worn.doc.faces.length && !worn.doc.gears.length) return seen;
    let wear = officeWearIn(worn.now, run?.slot, frame);
    if (shut && !wear.face) wear = { ...wear, face: worn.doc.blink.face };
    if (!wear.face && !wear.gear.length) return seen;
    const finder = this.finder ??= new OfficeHeadFinder(this.base!), heads = finder.heads(worn.heads);
    const at = run && animation.drawn(run.clip, dir) ? finder.at(animation, run.clip, dir, frame, worn.heads).at : { dir, x: 0, y: 0 };
    return officeLayered(seen, officeWearLayers(worn, wear, at, heads));
  }
  /** 시선까지 얹은 몸. */
  private gazed(key: OfficeFrameKey, { profile: { animation, eyes }, run, frame }: OfficeMotionNow, dx: number, dy: number): OfficePixels {
    const dir = key[0] as OfficeFacing;
    // 유리에는 다른 쪽이 비친다 — 그쪽을 그리지 않은 동작이면 걷고 서 있는 그림 그대로다.
    const acting = !!run && animation.drawn(run.clip, dir);
    const pixels = acting ? officeTrim(animation.pixels(run.clip, dir, frame, this.base!)) : this.normal(key);
    if (!eyes.enabled) return pixels;
    // 걷는 그림은 다리만 바뀌므로 서 있는 자리 그대로다. 동작의 그림은 머리가 옮겨 간 만큼 — 못 찾으면 눈을 그리지 않는다.
    const at = acting ? officeEyesShift(this.base![dir], pixels, eyes.poses[dir]) : undefined;
    return at === null ? pixels : eyesPixels(pixels, dir, dx, dy, eyes, at);
  }
  protected reflect(key: OfficeFrameKey, dx: number, dy: number): OfficePixels | null {
    return this.now && this.picture(key, this.now, dx, dy);
  }
  /** 도는 동작이 몸의 맨 위보다 가장 높이 올라가는 점의 수(이름표 · 말풍선이 그만큼 비킨다 — 칸마다 움직이지 않는다). */
  rise(dir: OfficeFacing): number {
    if (!this.now) return 0;
    const { run, profile: { animation }, worn } = this.now, slot = run?.slot, own = run ? animation.rise(run.clip, dir) : 0;
    if (!this.base || (!worn.now.gear.length && !slot?.gear) || !worn.doc.gears.length) return own;
    const finder = this.finder ??= new OfficeHeadFinder(this.base), { high } = this;
    if (high?.dir === dir && high.worn === worn && high.slot === slot && high.finder === finder) return Math.max(own, high.rise);
    // 도는 동안 한 번이라도 올라가는 만큼: 그 동작의 키마다의 머리와, 줄에서 바꿔 쓰는 것까지.
    const keys = (row: object | undefined) => Object.keys(row ?? {}).map(Number).filter((key) => key < slot!.length);
    const places = run && animation.drawn(run.clip, dir) ? keys(slot!.tracks[dir]).map((key) => finder.at(animation, run.clip, dir, key, worn.heads).at) : [{ dir, x: 0, y: 0 }];
    let rise = 0;
    for (const wear of new Set([worn.now, ...keys(slot?.gear).map((key) => officeWearIn(worn.now, slot, key))])) for (const at of places) rise = Math.max(rise, officeLayersRise(officeWearLayers(worn, { ...wear, face: '' }, at, finder.heads(worn.heads))));
    this.high = { dir, worn, slot, finder, rise };
    return Math.max(own, rise);
  }
  /** 방금 이 일을 했다: 그렸으면 다음 장에 첫 칸부터 돈다. wait: 걷는 중으로 보이면 멈출 때까지 잠깐(1초) 기다린다 — 아니면 걷기에 밀려 버린다. */
  did(once: OfficeOnce, wait = false) {
    this.turn.want(once, performance.now(), wait);
    this.wake();
  }
  /** 담배 동작이 도는 중인가(그동안 입에 물린 담배는 그리지 않는다 — 손에 든 것을 그렸을 수 있다). */
  get smokes() { return !!this.now?.run && OFFICE_CLIPS[this.now.run.clip].act === 'smoke'; }
  stop() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.due = 0;
  }
  /** 재생을 접는다: 다시 보이면 처음 보는 사람처럼 시작한다. */
  reset() {
    this.stop();
    this.now = null;
    this.blinkAt = 0;
    this.turn.reset();
  }
  /** 이 장에 걸칠 그림. 걷는 그림 그대로면 null(OfficeScene 의 showPerson 에 넘긴다). rev: 그림 창고의 rev(내 캐릭터 — 주면 바뀐 때만 점을 본다). */
  protected draw(person: Pick<OfficePerson, 'frame'>, avatar: OfficeArt, doing: OfficeDoing, profile: OfficeMotionProfile, worn: OfficeWorn, dx: number, dy: number, reduce: boolean, rev?: number): OfficePixels | null {
    if (officeMotionRedraw(this.seen, avatar, this.inPlace, rev)) {
      this.seen = { source: avatar, stamp: OFFICE_FACINGS.map((dir) => avatar[dir].data.slice()), rev };
      const shown = officeArtShown(avatar), base = {} as OfficeArt;
      for (const dir of OFFICE_FACINGS) base[dir] = { w: shown[dir].w, h: shown[dir].h, data: shown[dir].data.slice() };
      this.base = officeAnimationFixedArt(base);
      this.walking.clear();
      this.finder = null;
    } else if (this.seen) this.seen.rev = rev;
    const { animation } = profile, now = performance.now(), key = person.frame as OfficeFrameKey;
    const run = this.turn.step(doing, key[0] as OfficeFacing, animation, now, reduce);
    const lid = this.blink(worn, !reduce && !doing.scene && !doing.moving && !doing.jump && (!run || run.shared), now), due = this.turn.due(run, now, reduce, animation);
    this.now = { profile, run, frame: run ? this.turn.frame(run, now, reduce) : 0, worn, shut: lid.shut };
    this.sleep(now, due && lid.due ? Math.min(due, lid.due) : due || lid.due);
    const drawn = this.picture(key, this.now, dx, dy);
    return drawn === this.normal(key) ? null : drawn;
  }
  /** 서 있거나 앉아 있고 기본 표정일 때만 가끔 눈을 감는다. */
  private blink({ doc, now: { face } }: OfficeWorn, calm: boolean, now: number): { shut: boolean; due: number } {
    if (!calm || !doc.blink.on || !doc.faces.some((one) => one.id === doc.blink.face) || doc.faces.some((one) => one.id === face)) { this.blinkAt = 0; return { shut: false, due: 0 }; }
    if (!this.blinkAt || now >= this.blinkAt + BLINK.shut) this.blinkAt = now + BLINK.from + Math.random() * (BLINK.to - BLINK.from);
    const shut = now >= this.blinkAt;
    return { shut, due: shut ? this.blinkAt + BLINK.shut : this.blinkAt };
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
 * 표정과 쓰는 것도 그림은 계정에서(step 의 worn), 지금 고른 것은 실시간으로 온 것이 먼저다.
 * 액팅을 계정에서 받지 못한 사람(옛 앱 · 아직 못 올린 사람)은 실시간으로 온 묶음의 동작이다.
 */
export class BaePeerMotion extends Playback {
  // 동료의 그림은 바뀔 때 새 객체로 온다(render/officePeople.ts — 같은 객체면 같은 그림으로 본다).
  protected override readonly inPlace = false;
  private packed = '';
  private shared?: OfficeMotionShared;
  private profile: OfficeMotionProfile | null = null;
  private gaze = 12;
  /** 실시간으로 온 지금 짓고 쓴 것과, 계정의 것에 그것을 끼운 것. */
  private live: OfficeWearNow | null = null;
  private mixed: { from: OfficeWorn; worn: OfficeWorn } | null = null;
  /** 앞 장에 쓰고 있던 것. 바뀌면 '쓰고 벗기' 동작을 한다(처음 보일 때는 아니다). */
  private gear: string | null = null;
  receive({ p, a, g, w }: OfficeMotionFrame) {
    this.gaze = g;
    this.live = readOfficeWearText(w) ?? this.live;
    if (p !== undefined && p !== this.packed) {
      this.packed = p;
      this.shared = undefined;
      if (p) void unpackOfficeMotion(p).then(shared => {
        if (this.packed !== p) return;
        this.shared = shared;
        this.wake();
      }).catch(() => { if (this.packed === p) this.packed = ''; });
    }
    if (a) this.did(a as OfficeOnce, true);
    this.wake();
  }
  private get look() { return { dx: (this.gaze % 5 - 2) / 2, dy: (Math.floor(this.gaze / 5) - 2) / 2 }; }
  private dressed(worn: OfficeWorn | null): OfficeWorn {
    if (!worn || !this.live) return worn ?? OFFICE_UNWORN;
    if (this.mixed?.from !== worn || this.mixed.worn.now !== this.live) this.mixed = { from: worn, worn: { ...worn, now: this.live } };
    return this.mixed.worn;
  }
  /** 이 장에 걸칠 그림(없으면 null). acts · account: 계정에서 받은 액팅과 표정 · 쓰는 것. watched: 화면에 없는 사람도 재생한다(어항 너머로 보고 있다). */
  step(person: OfficePerson, avatar: OfficeArt, doing: OfficeDoing, watched = false, reduce = false, acts: OfficeAnimationStore | null = null, account: OfficeWorn | null = null): OfficePixels | null {
    const animation = acts ?? this.shared?.animation ?? null, eyes = this.shared?.eyes ?? NO_EYES;
    // 재생할 것이 아직 없다. 그사이 온 동작 번호는 버리지 않는다 — 곧(1초 안에) 풀리면 그때 시작한다.
    if (!(animation || this.shared || account) || !(person.mesh.visible || watched)) { if (this.now) this.reset(); this.gear = null; return null; }
    const worn = this.dressed(account), gear = account && worn.now.gear.join();
    if (gear !== null && this.gear !== null && gear !== this.gear) this.did('wear', true);
    this.gear = gear;
    if (this.profile?.eyes !== eyes || this.profile.animation !== (animation ?? NO_ACTS)) this.profile = { eyes, animation: animation ?? NO_ACTS };
    const { dx, dy } = this.look;
    return this.draw(person, avatar, doing, this.profile, worn, dx, dy, reduce);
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
  private unwatchWear: () => void;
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
    // 표정 · 쓰는 것: 고른 순간 바뀌고(그림을 기다리지 않는다), 쓰거나 벗었으면 그린 동작이 그 위에 돈다. 저장해 둔 것을 읽어 온 것은 쓴 것이 아니다.
    let last: { ready: boolean; gear: string } | null = null;
    const dressed = () => {
      const { doc, now, ready } = officeWear.getState(), gear = now.gear.join();
      if (last?.ready && ready && last.gear !== gear) this.did('wear');
      last = { ready, gear };
      this.sender?.wearing(doc.faces.length || doc.gears.length ? officeWearText(now) : '');
      this.wake();
    };
    this.unwatchWear = officeWear.subscribe(dressed);
    dressed();
  }
  /** 얼굴(창의 자리)에서 마우스 쪽. 마우스를 모르면 앞을 본다. */
  private toward(face: { x: number; y: number } | null) {
    const x = face && this.cursor ? this.cursor.x - face.x : 0, y = face && this.cursor ? this.cursor.y - face.y : 0;
    const length = Math.max(70, Math.hypot(x, y));
    return { dx: x / length, dy: y / length };
  }
  /**
   * 어항에 비친 내 모습. face: 비친 내 얼굴이 있는 창의 자리.
   * stir 은 누른 동작의 칸과 눈이 놓인 자리다 — 바뀌는 동안에는 비친 모습이 사라지지 않는다. 저절로 도는 숨쉬기 · 버릇은 넣지 않는다
   * 표정 · 쓰는 것을 바꾼 것도 넣는다(쓴 채로 가만히 있으면 달라지지 않으므로 남아 있지 않는다).
   * (넣으면 숨쉬기를 켠 사람의 모습이 영영 남아 어항을 가린다). 마우스는 가만히 있는데 화면이 물고기를 따라가 눈의 방향만 바뀐 것도 넣지 않는다.
   */
  through(key: OfficeFrameKey, face: { x: number; y: number } | null): { pixels: OfficePixels; stir: string } | null {
    const { now } = this, { dx, dy } = this.toward(face), pixels = this.reflect(key, dx, dy);
    if (!now || !pixels) return null;
    if (this.glance.cursor !== this.cursor) this.glance = { cursor: this.cursor, eyes: officeEyesMark(key[0] as OfficeFacing, dx, dy, now.profile.eyes) };
    const act = now.run?.once && !now.run.auto ? now.run.start + ':' + now.frame : '', { eyes } = this.glance, wears = now.worn.now;
    return { pixels, stir: (act || eyes ? act + '|' + eyes : '') + (wears.face || wears.gear.length ? '#' + officeWearText(wears) : '') };
  }
  /** old: 액팅을 계정에서 받지 못하는 옛 앱이 함께 있다. */
  audience(count: number, fresh: boolean, old = false) { this.sender?.audience(count, fresh, old); }
  dispose() {
    this.unsubscribe();
    this.unwatchEye();
    this.unwatchDrawing();
    this.unwatchNumbers();
    this.unwatchWear();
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
    this.did(n as OfficeOnce, true);
    this.sender?.play(n);
    window.dispatchEvent(new CustomEvent('bae:motion', { detail: n }));
    return true;
  }
  /** 이 장에 걸칠 내 그림(없으면 null). rev: 내 그림 창고의 rev(domain/officeArtStore.ts). 주면 그림이 바뀌었는지 rev 가 바뀐 때만 점으로 본다. */
  step(me: OfficePerson, avatar: OfficeArt, doing: OfficeDoing, head: { x: number; y: number } | null, reduce: boolean, rev?: number): OfficePixels | null {
    const eyes = eyeStore.getState();
    const { dx, dy } = this.toward(head);
    if (doing.moving && !doing.seated) this.sender?.pauseGaze();
    else if (eyes.enabled && Object.values(eyes.poses).some(pair => pair.some(Boolean))) this.sender?.look(dx, dy);
    return this.draw(me, avatar, doing, { animation: officeAnimation, eyes }, officeWear.getState(), dx, dy, reduce, rev);
  }
}
