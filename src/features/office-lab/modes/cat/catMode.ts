/**
 * 실험실 — 고양이 '도트'와 레이저 포인터.
 *
 *  - 마우스가 무대 위에 있으면 빨간 점(레이저)이 바닥이나 벽의 그 자리에 찍힌다. 점은 작은 빨간 불빛도 내서 둘레를 붉게 비춘다.
 *  - 도트는 혼자일 땐 앉아서 꼬리를 살랑이고, 눈을 깜빡이고, 어슬렁거리고, 세수하고, 기지개를 켜고, 졸리면 방석에서 식빵 자세로 잔다.
 *  - 점이 움직이면: 알아챔(!) → 낮게 살금살금 → 엉덩이 씰룩 → 덮치기. 빠르게 움직이면 전속력으로 쫓고, 발밑에 오면 앞발로 탁탁 친다.
 *    벽에 비추면 벽 밑으로 달려가 뛰어오른다. 가구 밑이라 닿지 않으면 그 가장자리에서 앞발을 넣어 본다.
 *  - 도트를 누르면 쓰다듬기(하트 · '골골'), '간식 주기'는 내 앞에 그릇을 놓고 도트가 달려와 먹는다.
 *  - 가구 위: 책상에 뛰어올라 위의 물건(실험실에만 있는 작은 소품)을 툭툭 치고, 가장자리로 밀어 떨어뜨린다 — 떨어진 물건은 바닥에서
 *    반짝이고 F(또는 누르기)로 주우면 책상에 돌아간다. 책장 · 냉장고처럼 높은 가구는 가까운 낮은 가구를 디딤판 삼거나 옆면에
 *    매달려 두어 번에 걸쳐 오른다. 판의 단추로 각 행동을 바로 시켜 볼 수 있고, 혼자 있을 때도 가끔 한다.
 *  - 털색은 목록(치즈 · 고등어 · 턱시도 …)이나 직접 고른 색으로 바꾸고, 이 PC 에 기억해 둔다.
 *
 * 화면은 돌아갈 수 있다(위쪽 줄의 ⟲ ⟳ · Q/E) — 화면의 왼쪽 · 오른쪽 · 앞(카메라 쪽)은 늘 카메라에서 잰다(cam).
 *
 * 몸은 빛을 받는 세워 둔 그림(LabSprite) 한 장이고 장면마다 그림만 바꿔 낀다. 길은 사무실 길찾기를 빌려 쓰고, 짧은 거리는 직접 비켜 간다.
 */
import {
  AdditiveBlending, CircleGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Sprite, SpriteMaterial, Vector3,
} from 'three';
import type { PointLight, SpotLight } from 'three';
import { OFFICE_WALL_HEIGHT } from '../../../../shared/officeLayout.ts';
import { officeEdgePassable, officeHits } from '../../../office/domain/officeGrid.ts';
import { createOfficeWalker, sendOfficeWalker, walkOffice } from '../../../office/domain/officeMove.ts';
import type { OfficeWalker } from '../../../office/domain/officeMove.ts';
import { officeColor } from '../../../office/render/officeColor.ts';
import type { LabSprite } from '../../stage/labLit.ts';
import type { LabApi, LabMode, LabPointer } from '../../stage/labTypes.ts';
import { LabAmbience } from '../labAmbience.ts';
import { clamp, damp, lerp } from '../labUtil.ts';
import { CatArt } from './catArt.ts';
import { catCoatPresetOf, CAT_COAT_PRESETS, loadCatCoat, parseCatCoat, saveCatCoat } from './catCoat.ts';
import { catPerchClamp, catPerchDistance, catPerchEdges, catPerchesOf, catPerchGap, catPerchHas } from './catPerches.ts';
import type { CatPerch } from './catPerches.ts';
import type { CatCoat, CatEmote, CatFrame } from './catPixels.ts';
import { CatThings } from './catThings.ts';
import type { CatThing } from './catThings.ts';

export const CAT_NAME = '도트';

export interface CatHudState {
  name: string;
  /** 신남 · 졸림 · 만족(0~1). */
  excite: number;
  sleepy: number;
  joy: number;
  laser: boolean;
  /** 지금 하는 일(한 줄). */
  doing: string;
  caught: number;
  coat: CatCoat;
  /** 목록의 털이면 그 id(직접 고른 털이면 null). */
  preset: string | null;
  /** 올라 있는 가구(바닥이면 null). */
  perch: string | null;
  /** 바닥에 떨어진 물건 수 · 모든 물건 수. */
  fallen: number;
  things: number;
  /** 혼자 있을 때도 가구 위 행동을 하는지. */
  autoActs: boolean;
  /** 저절로 움직이는 레이저를 쫓는 중. */
  autoLaser: boolean;
}

/** 판의 행동 단추(command 'act' 의 값). */
export type CatAct = 'desk' | 'swat' | 'drop' | 'climb' | 'down' | 'sit' | 'groom' | 'sleep' | 'stretch' | 'laser';

type CatState =
  | 'idle' | 'wander' | 'groom' | 'stretch' | 'yawn' | 'sleep'
  | 'notice' | 'stalk' | 'wiggle' | 'pounce' | 'chase' | 'bat' | 'wall' | 'leap' | 'watch' | 'search'
  | 'pet' | 'toBowl' | 'eat' | 'happy' | 'act';

const DOING: Record<CatState, string> = {
  idle: '느긋하게 앉아 있어요', wander: '어슬렁어슬렁 산책 중', groom: '앞발로 세수하는 중', stretch: '기지개 쭈욱', yawn: '하아암…', sleep: '방석에서 쿨쿨',
  notice: '어? 빨간 점이다!', stalk: '살금살금 다가가는 중', wiggle: '엉덩이 씰룩씰룩…', pounce: '덮쳤다!', chase: '전속력으로 쫓는 중', bat: '앞발로 탁탁',
  wall: '벽의 점을 노리는 중', leap: '껑충!', watch: '닿지 않는 점을 노려보는 중', search: '점이 어디 갔지?', pet: '골골송 부르는 중', toBowl: '간식이다!',
  eat: '냠냠 먹는 중', happy: '기분 최고', act: '',
};

/** 레이저 점을 쫓는 동안의 상태(점이 사라지거나 오래 멈추면 그만둔다). */
const PLAY = new Set<CatState>(['notice', 'stalk', 'wiggle', 'pounce', 'chase', 'bat', 'wall', 'leap', 'watch']);
/** 점에 눈을 돌리지 않는 상태. */
const BUSY = new Set<CatState>(['pet', 'toBowl', 'eat', 'happy', 'search', 'act']);

/** 막혔을 때 돌아 볼 각(라디안) — 곧장 → 조금 → 많이. */
const TURNS = [0, 0.6, -0.6, 1.2, -1.2, 1.57, -1.57];
/** 고양이 몸의 반지름(칸) — 사람(0.27)보다 작아 책상 사이도 지나간다. */
const BODY = 0.2;
const GRAVITY = 14;
const WALL_FACE = 0.15;
/** 방석 위에 앉는 자리: 방석 가운데보다 조금 앞(그래야 방석이 고양이를 가리지 않는다) · 방석 윗면 높이. */
const BED_FRONT = 0.28;
const BED_TOP = 0.1;
/** 뛰기 전에 웅크리는 시간(초). */
const JUMP_CROUCH = 0.16;
/** 한 번에 뛰어오르는 가장 높은 곳(칸) — 더 높으면 디딤판이나 옆면을 거친다. */
const JUMP_HIGH = 1.15;
/** 떨어진 물건을 줍는 거리(칸) — 사람은 칸 가운데에 서므로 넉넉하게. */
const PICK_REACH = 1.3;

/** 행동(가구 위 · 단추)의 한 단계. label 은 판에 보이는 '지금 하는 일'. */
type Step =
  | { k: 'walk'; x: number; z: number; speed: number; label: string }
  | { k: 'jump'; x: number; z: number; y: number; perch: CatPerch | null; cling?: { nx: number; nz: number }; label: string }
  | { k: 'top'; x: number; z: number; label: string }
  /** 윗면 위에서 물건 곁(beside — 화면에서 옆)이나 뒤(behind — 미는 쪽의 반대)로 간다. 자리(x, z)는 시작할 때 정한다. */
  | { k: 'approach'; thing: CatThing; mode: 'beside' | 'behind'; nx?: number; nz?: number; x: number; z: number; label: string }
  | { k: 'swat'; thing: CatThing; beats: number; label: string }
  | { k: 'push'; thing: CatThing; nx: number; nz: number; label: string }
  | { k: 'pose'; pose: 'sit' | 'look' | 'groom' | 'loaf'; dur: number; label: string }
  | { k: 'wait'; dur: number; label: string };

/** 벽의 방 안쪽 방향(벽 앞면이 보는 쪽). */
function wallNormal(side: 'N' | 'S' | 'W' | 'E'): { x: number; z: number } {
  if (side === 'N') return { x: 0, z: 1 };
  if (side === 'S') return { x: 0, z: -1 };
  if (side === 'W') return { x: 1, z: 0 };
  return { x: -1, z: 0 };
}

interface Dot {
  visible: boolean;
  x: number; y: number; z: number;
  /** 벽에 찍혔으면 어느 벽(벽의 선 · 쪽). */
  wall: { side: 'N' | 'S' | 'W' | 'E'; line: number } | null;
  speed: number;
  /** 최근에 움직인 거리(천천히 잊는다). */
  recent: number;
  /** 가만히 있은 시간(초). */
  still: number;
}

interface Puff { sprite: Sprite; material: SpriteMaterial; t: number; life: number; vx: number; vz: number; vy: number; x: number; y: number; z: number; wob: number }

type Go = 'arrived' | 'moving' | 'blocked';

class CatMode implements LabMode {
  readonly id = 'cat' as const;
  private api!: LabApi;
  private amb!: LabAmbience;
  private art!: CatArt;
  private body!: LabSprite;
  private shadow!: Mesh;
  private readonly owned: Array<{ dispose(): void }> = [];

  // 고양이
  private x = 0;
  private z = 0;
  private hop = 0;
  private vy = 0;
  private left = false;
  private view: 'side' | 'front' | 'back' = 'front';
  private pace = 0;
  private state: CatState = 'idle';
  private t = 0;
  private anim = 0;
  private dur = 3;
  private blinkAt = 2;
  private squash = 0;
  private walker!: OfficeWalker;
  private route: { x: number; z: number } | null = null;
  private blocked = 0;
  private goal: { x: number; z: number } | null = null;
  private from = { x: 0, z: 0 };
  private to = { x: 0, z: 0 };
  private leaps = 0;
  private toBed = false;
  private sleepAfter = false;
  private landed = false;
  private bed = { x: 0, z: 0 };
  private excite = 0.35;
  private sleepy = 0.25;
  private joy = 0.5;
  private caught = 0;
  private lastCatchSay = -99;
  private wasSleeping = false;

  // 레이저
  private laserOn = true;
  private laser!: Group;
  private laserLight: PointLight | null = null;
  private lamp: PointLight | null = null;
  /** 고양이를 비스듬히 위에서 비추는 따뜻한 빛(저녁이라 어두워 고양이가 묻히지 않게 — 그림자도 진다). */
  private keyLight: SpotLight | null = null;
  private keyAt = { x: 0, z: 0 };
  private readonly dot: Dot = { visible: false, x: 0, y: 0, z: 0, wall: null, speed: 0, recent: 0, still: 0 };
  private lastDot: { x: number; y: number; z: number } | null = null;

  // 간식
  private bowl: LabSprite | null = null;
  private bowlAt = { x: 0, z: 0 };

  // 머리 위 표시 · 날아오르는 것 · 말풍선
  private icon!: Sprite;
  private iconMaterial!: SpriteMaterial;
  private iconUntil = 0;
  private readonly puffs: Puff[] = [];
  private puffEvery = 0;
  private bubble: HTMLDivElement | null = null;
  private bubbleUntil = 0;
  private hudEvery = 0;

  // 화면의 방향(카메라에서 잰다 — 화면을 돌려도 맞게): 오른쪽(rx, rz)과 카메라 쪽(tx, tz).
  private readonly cam = { rx: 1, rz: 0, tx: 0, tz: 1 };
  private readonly look = new Vector3();

  // 가구 위
  private perches: CatPerch[] = [];
  private things!: CatThings;
  /** 올라 있는 윗면. */
  private surface: CatPerch | null = null;
  /** 옆면에 매달린 높이와 가구 바깥쪽(고양이 쪽). */
  private cling: { y: number; nx: number; nz: number } | null = null;
  private flying = false;
  private plan: Step[] = [];
  private planThen: CatState = 'idle';
  private stepInit = false;
  private stepT = 0;
  private actLabel = '';
  private jumpFrom = { x: 0, z: 0, y: 0 };
  private jumpDur = 0.5;
  private jumpPeak = 0.3;
  private slaps = 0;
  private slapBeat = -1;
  private queued: CatAct | null = null;
  private lastClimb: string | null = null;
  private autoActs = true;

  // 털 · 줍기 · 저절로 움직이는 레이저
  private coat: CatCoat = loadCatCoat();
  private pendingPick: CatThing | null = null;
  private pendingUntil = 0;
  private hinted: CatThing | null = null;
  private autoLaser = 0;
  private autoClock = 0;
  private autoCenter = { x: 0, z: 0 };
  private autoLast: { x: number; z: number } | null = null;

  enter(api: LabApi): void {
    this.api = api;
    this.amb = new LabAmbience(api);
    this.amb.setHour(19.5);
    this.updateCam();
    this.art = new CatArt(this.coat);
    this.perches = catPerchesOf(api.layout.props);
    this.things = new CatThings(api, this.perches, this.art.emote('spark'));
    // 고양이가 작으므로(32점) 카메라를 당겨 둔다. 카메라는 나와 고양이의 가운데를 본다(update).
    api.zoom(1.7);
    // 개발 실행에서만: 녹화 도구가 고양이 자리를 읽는다.
    if (import.meta.env.DEV) (window as unknown as { __labCat?: unknown }).__labCat = this;

    // 방석(잠자리): 나와 가까운, 벽이나 가구에 둘러싸인 아늑한 칸.
    this.bed = this.cozySpot();
    const cushionMaterial = api.litMaterial({ color: 0xb8708e }), topMaterial = api.litMaterial({ color: 0xd99ab2 });
    const cushion = new Mesh(new CylinderGeometry(0.36, 0.38, 0.07, 18), cushionMaterial);
    const top = new Mesh(new CylinderGeometry(0.27, 0.3, 0.03, 18), topMaterial);
    cushion.position.set(this.bed.x, 0.035, this.bed.z);
    top.position.set(this.bed.x, 0.08, this.bed.z);
    cushion.userData.labNoCast = true; top.userData.labNoCast = true;
    api.fx.add(cushion, top);
    this.owned.push(cushion.geometry, cushionMaterial, top.geometry, topMaterial);
    // 방석 위의 스탠드 불빛 · 고양이를 따라다니는 조명 · 레이저 둘레의 붉은 빛은 두지 않는다(한솔 2026-12-19 — 고양이와 캐릭터 둘레만
    // 밝아지고 둘레에 점 무늬가 생긴다). 고양이와 방은 공통 빛(형광등 · 시각)만 받는다.

    // 고양이는 내 옆에서 시작한다.
    const me = api.me.walker;
    const start = this.freeNear(me.x + 1.3, me.z + 0.4) ?? this.freeNear(me.x, me.z) ?? { x: me.x, z: me.z };
    this.x = start.x; this.z = start.z;
    this.walker = createOfficeWalker({ x: this.x, z: this.z, dir: 'D' });
    this.keyAt = { x: this.x, z: this.z };
    this.body = api.sprite(this.art.frame('front0', false), 1, 1);
    api.fx.add(this.body.mesh);
    this.owned.push(this.body);

    // 발밑의 옅은 그림자(빛이 없어도 바닥에 붙어 보이게).
    const shadowGeometry = new CircleGeometry(0.5, 18);
    const shadowMaterial = new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false });
    this.shadow = new Mesh(shadowGeometry, shadowMaterial);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.userData.labSkip = true; this.shadow.userData.labNoCast = true;
    this.shadow.renderOrder = 2;
    api.fx.add(this.shadow);
    this.owned.push(shadowGeometry, shadowMaterial);

    // 레이저 점: 밝은 가운데 + 붉은 번짐. 늘 맨 위에 그린다(빛을 받지 않는다).
    this.laser = new Group();
    const coreGeometry = new CircleGeometry(0.045, 12), haloGeometry = new CircleGeometry(0.13, 18);
    const coreMaterial = new MeshBasicMaterial({ color: officeColor(0xfff0f0), transparent: true, blending: AdditiveBlending, depthTest: false, depthWrite: false });
    const haloMaterial = new MeshBasicMaterial({ color: officeColor(0xff2a2a), transparent: true, opacity: 0.7, blending: AdditiveBlending, depthTest: false, depthWrite: false });
    const halo = new Mesh(haloGeometry, haloMaterial), core = new Mesh(coreGeometry, coreMaterial);
    for (const mesh of [halo, core]) { mesh.userData.labSkip = true; mesh.userData.labNoCast = true; mesh.renderOrder = 1000; }
    core.renderOrder = 1001;
    this.laser.add(halo, core);
    this.laser.visible = false;
    api.fx.add(this.laser);
    this.owned.push(coreGeometry, haloGeometry, coreMaterial, haloMaterial);

    // 머리 위 아이콘(! · ?).
    this.iconMaterial = new SpriteMaterial({ map: this.art.emote('bang'), depthTest: false, transparent: true });
    this.icon = new Sprite(this.iconMaterial);
    this.icon.renderOrder = 1002;
    this.icon.visible = false;
    api.fx.add(this.icon);
    this.owned.push(this.iconMaterial);

    this.enterState('idle');
    api.notice(`${CAT_NAME}가 놀아 달래요 — 마우스로 레이저를 비춰 보세요. Space 레이저 · 오른쪽 판의 단추로 행동 시험 · F 떨어진 물건 줍기.`);
    this.publish(true);
  }

  // ─── 매 장 ──────────────────────────────────────────────────────────────────────────────────

  update(dt: number): void {
    const api = this.api;
    this.amb.update(dt, api.time);
    this.updateCam();
    const me = api.me.walker;
    // 높이 오른 고양이는 화면에서 그만큼 위로 간다 — 그 높이만큼 화면 안쪽 바닥을 본 셈으로 친다(책장 위가 화면 밖으로 나가지 않게).
    const lift = Math.min(this.hop, 2.4) * 0.7, catX = this.x - this.cam.tx * lift, catZ = this.z - this.cam.tz * lift;
    api.focusOn({ x: (me.x + catX) / 2, z: (me.z + catZ) / 2 });
    this.trackDot(dt);
    this.moods(dt);
    this.t += dt; this.anim += dt;
    this.think(dt);
    this.physics(dt);
    this.things.update(dt);
    this.watchPicks();
    this.drawCat(dt);
    this.drawPuffs(dt);
    this.drawBubble();
    this.hudEvery -= dt;
    if (this.hudEvery <= 0) this.publish();
  }

  /** 화면의 오른쪽 · 카메라 쪽(바닥에서). */
  private updateCam(): void {
    const dir = this.api.camera.getWorldDirection(this.look);
    const len = Math.hypot(dir.x, dir.z) || 1, fx = dir.x / len, fz = dir.z / len;
    this.cam.rx = -fz; this.cam.rz = fx; this.cam.tx = -fx; this.cam.tz = -fz;
  }

  exit(): void {
    const api = this.api;
    this.bubble?.remove(); this.bubble = null;
    for (const puff of this.puffs) { puff.sprite.removeFromParent(); puff.material.dispose(); }
    this.puffs.length = 0;
    this.removeBowl();
    this.things.dispose();
    this.laser.removeFromParent(); this.icon.removeFromParent(); this.body.mesh.removeFromParent(); this.shadow.removeFromParent();
    for (const thing of this.owned) thing.dispose();
    this.owned.length = 0;
    api.lights.release(this.laserLight); api.lights.release(this.lamp); api.lights.release(this.keyLight);
    this.amb.dispose();
    this.art.dispose();
  }

  key(code: string, down: boolean): boolean {
    if (code === 'Space') { if (down) this.setLaser(!this.laserOn); return true; }
    if (code === 'KeyT') { if (down) this.snack(); return true; }
    if (code === 'KeyF') {
      const me = this.api.me.walker, thing = this.things.fallenNear(me.x, me.z, PICK_REACH);
      if (!thing) return false;
      if (down) this.pickUp(thing);
      return true;
    }
    return false;
  }

  pointer(kind: 'down' | 'up' | 'move' | 'wheel', pointer: LabPointer, event: PointerEvent | WheelEvent): boolean {
    if (kind !== 'down' || (event as PointerEvent).button !== 0) return false;
    const thing = this.fallenUnder(pointer);
    if (thing) { this.tryPick(thing); return true; }
    if (!this.underPointer(pointer)) return false;
    this.pet();
    return true;
  }

  command(name: string, value?: unknown): void {
    if (name === 'laser') this.setLaser(typeof value === 'boolean' ? value : !this.laserOn);
    else if (name === 'snack') this.snack();
    else if (name === 'pet') this.pet();
    else if (name === 'act') this.doAct(value as CatAct);
    else if (name === 'auto') { this.autoActs = typeof value === 'boolean' ? value : !this.autoActs; this.publish(true); }
    else if (name === 'collect') { for (const thing of this.things.fallen) this.things.sendHome(thing); this.publish(true); }
    else if (name === 'preset') { const found = CAT_COAT_PRESETS.find((one) => one.id === value); if (found) this.setCoat(found.coat); }
    else if (name === 'coat') { const coat = parseCatCoat({ ...this.coat, ...(value as Partial<CatCoat>) }); if (coat) this.setCoat(coat); }
  }

  private setCoat(coat: CatCoat): void {
    this.coat = coat;
    this.art.recolor(coat);
    saveCatCoat(coat);
    this.publish(true);
  }

  // ─── 레이저 ─────────────────────────────────────────────────────────────────────────────────

  private setLaser(on: boolean): void {
    this.laserOn = on;
    this.api.notice(on ? '레이저 켬 — 마우스로 빨간 점을 움직여 보세요.' : '레이저 끔.');
    this.publish(true);
  }

  /** 마우스가 가리키는 곳의 점: 바닥보다 앞에 벽(북 · 서 · 동)이 있으면 그 벽에 찍는다. */
  private trackDot(dt: number): void {
    const api = this.api, dot = this.dot, pointer = api.pointer;
    let floor = pointer.inside ? pointer.floor : null;
    // 판의 '레이저 쫓기': 마우스 대신 저절로 움직이는 점(빨랐다 느렸다 하며 고양이 둘레를 돈다).
    const auto = this.autoLaser > 0;
    if (auto) {
      this.autoLaser -= dt;
      this.autoClock += dt * (0.5 + 1.7 * Math.abs(Math.sin(api.time * 0.8)));
      floor = this.autoPoint();
    }
    if ((!this.laserOn && !auto) || !floor) {
      dot.visible = false; this.laser.visible = false; this.lastDot = null;
      dot.speed = damp(dot.speed, 0, 6, dt); dot.recent *= Math.exp(-dt / 1.2);
      if (this.laserLight) this.laserLight.intensity = 0;
      return;
    }
    const cam = api.camera.position;
    const rx = floor.x - cam.x, ry = -cam.y, rz = floor.z - cam.z;
    // 카메라에서 바닥의 점으로 가는 길에 먼저 닿는 벽의 앞면(방 안쪽을 보는 면만 — 카메라 쪽 벽은 등을 보이므로 건너뛴다).
    let best = 1, hit: { x: number; y: number; z: number; side: 'N' | 'S' | 'W' | 'E'; line: number } | null = null;
    for (const wall of api.grid.walls) {
      const lo = Math.min(wall.from, wall.to), hi = Math.max(wall.from, wall.to);
      let t: number;
      if (wall.side === 'N') { if (rz >= 0) continue; t = (wall.line + WALL_FACE - cam.z) / rz; }
      else if (wall.side === 'S') { if (rz <= 0) continue; t = (wall.line - WALL_FACE - cam.z) / rz; }
      else if (wall.side === 'W') { if (rx >= 0) continue; t = (wall.line + WALL_FACE - cam.x) / rx; }
      else { if (rx <= 0) continue; t = (wall.line - WALL_FACE - cam.x) / rx; }
      if (!(t > 0 && t < best)) continue;
      const x = cam.x + rx * t, y = cam.y + ry * t, z = cam.z + rz * t;
      if (y < 0.04 || y > OFFICE_WALL_HEIGHT - 0.05) continue;
      const across = wall.side === 'N' || wall.side === 'S';
      const along = across ? x : z;
      if (along < lo || along > hi) continue;
      // 문 자리(아래쪽)는 뚫려 있다.
      const cell = Math.floor(along);
      if (y < 2.1 && (across ? officeEdgePassable(api.grid, cell, wall.line, false) : officeEdgePassable(api.grid, wall.line, cell, true))) continue;
      best = t; hit = { x, y, z, side: wall.side, line: wall.line };
    }
    // 손 떨림(아주 조금).
    const time = api.time;
    const jitter = api.reduce ? 0 : 0.012;
    const ja = (Math.sin(time * 13.1) * 0.6 + Math.sin(time * 7.3 + 1.3) * 0.4) * jitter, jb = (Math.sin(time * 11.7 + 2.1) * 0.6 + Math.sin(time * 5.9) * 0.4) * jitter;
    let nx = 0, ny = 1, nz = 0;
    if (hit) {
      dot.wall = { side: hit.side, line: hit.line };
      dot.x = hit.x; dot.y = hit.y; dot.z = hit.z;
      const n = wallNormal(hit.side);
      if (hit.side === 'N' || hit.side === 'S') { dot.x += ja; dot.y += jb; nx = 0; ny = 0; nz = n.z; this.laser.rotation.set(0, hit.side === 'N' ? 0 : Math.PI, 0); }
      else { dot.z += ja; dot.y += jb; nx = n.x; ny = 0; nz = 0; this.laser.rotation.set(0, hit.side === 'W' ? Math.PI / 2 : -Math.PI / 2, 0); }
    } else {
      dot.wall = null;
      dot.x = floor.x + ja; dot.y = 0; dot.z = floor.z + jb;
      this.laser.rotation.set(-Math.PI / 2, 0, 0);
    }
    this.laser.position.set(dot.x + nx * 0.02, dot.y + ny * 0.02, dot.z + nz * 0.02);
    this.laser.visible = true;
    const pulse = api.reduce ? 1 : 0.9 + 0.1 * Math.sin(time * 31);
    this.laser.scale.setScalar(pulse);
    if (this.laserLight) {
      this.laserLight.position.set(dot.x + nx * 0.14, dot.y + ny * 0.14, dot.z + nz * 0.14);
      // 불이 켜진 방에서는 레이저 둘레의 붉은 빛무리를 없앤다(점 무늬가 생긴다 — 빨간 점 자체는 그대로 보인다).
      const lit = api.world.lightsOn ? Math.min(1, api.world.lightLevel) : 0;
      this.laserLight.intensity = 1.5 * pulse * (1 - lit);
    }
    // 빠르기 · 최근 움직임 · 멈춘 시간. 손 떨림은 빼고 잰다.
    const across = hit ? hit.side === 'N' || hit.side === 'S' : false;
    const raw = { x: dot.x - (hit ? (across ? ja : 0) : ja), y: dot.y - (hit ? jb : 0), z: dot.z - (hit ? (across ? 0 : ja) : jb) };
    if (this.lastDot && dt > 0) {
      const moved = Math.hypot(raw.x - this.lastDot.x, raw.y - this.lastDot.y, raw.z - this.lastDot.z);
      const jump = moved > 2.5; // 벽 ↔ 바닥으로 건너뛴 것은 빠르기에 넣지 않는다.
      dot.speed = damp(dot.speed, jump ? dot.speed : moved / dt, 8, dt);
      dot.recent = dot.recent * Math.exp(-dt / 1.2) + (jump ? 0.5 : moved);
      dot.still = moved < 0.01 ? dot.still + dt : 0;
    } else {
      dot.recent += 0.5; dot.still = 0;
    }
    this.lastDot = raw;
    dot.visible = true;
  }

  // ─── 기분 ───────────────────────────────────────────────────────────────────────────────────

  private moods(dt: number): void {
    const playing = PLAY.has(this.state);
    if (playing) this.excite += (this.state === 'chase' ? 0.1 : 0.05) * dt;
    else this.excite -= 0.022 * dt;
    if (this.state === 'sleep') this.sleepy -= 0.035 * dt;
    else this.sleepy += (playing ? 0.008 : 0.0035) * dt;
    this.joy -= 0.004 * dt;
    this.excite = clamp(this.excite, 0, 1); this.sleepy = clamp(this.sleepy, 0, 1); this.joy = clamp(this.joy, 0, 1);
  }

  private publish(now = false): void {
    if (!now && this.hudEvery > 0) return;
    this.hudEvery = 0.15;
    const state: CatHudState = {
      name: CAT_NAME, excite: this.excite, sleepy: this.sleepy, joy: this.joy, laser: this.laserOn,
      doing: this.state === 'act' ? this.actLabel : this.surface && this.state === 'idle' ? `${this.surface.name} 위에서 느긋하게` : DOING[this.state],
      caught: this.caught, coat: this.coat, preset: catCoatPresetOf(this.coat), perch: this.surface?.name ?? null,
      fallen: this.things.fallen.length, things: this.things.all.length, autoActs: this.autoActs, autoLaser: this.autoLaser > 0,
    };
    this.api.hud.set(state);
  }

  // ─── 머리(무엇을 할지) ───────────────────────────────────────────────────────────────────────

  private enterState(state: CatState): void {
    this.state = state; this.t = 0; this.anim = 0;
    this.route = null; this.blocked = 0;
    switch (state) {
      case 'idle': this.dur = 2.5 + Math.random() * 3.5; this.view = 'front'; break;
      case 'groom': this.dur = 3.2 + Math.random() * 1.5; this.view = 'front'; break;
      case 'stretch': this.dur = 2; break;
      case 'yawn': this.dur = 1.3; this.view = 'front'; break;
      case 'sleep': this.view = 'front'; this.puffEvery = 0.6; break;
      case 'notice':
        this.dur = 0.55;
        this.showIcon('bang', 0.9);
        this.squash = -0.6;
        break;
      case 'wiggle': this.dur = 0.65 + Math.random() * 0.45; break;
      case 'bat': this.dur = 1 + Math.random() * 0.7; break;
      case 'watch': this.dur = 2.5 + Math.random() * 2; break;
      case 'search': this.dur = 1.9; this.showIcon('what', 1.5); this.view = 'front'; break;
      case 'pet': this.dur = 2.6; this.view = 'front'; this.puffEvery = 0; break;
      case 'eat': this.dur = 2.6; this.view = 'front'; this.say('냠냠', 2.4); break;
      case 'happy': this.dur = 1.8; this.view = 'front'; this.puffEvery = 0; break;
      default: break;
    }
  }

  private think(dt: number): void {
    const dot = this.dot;
    // 뛰는 중에 누른 단추는 내려앉은 뒤에 한다.
    if (this.queued && !this.flying && this.state !== 'pounce' && this.state !== 'leap') {
      const act = this.queued;
      this.queued = null;
      this.doAct(act);
    }
    // 노는 중: 점이 사라졌거나 오래 멈췄으면 그만둔다(뛰는 중이면 내려온 뒤).
    if (PLAY.has(this.state) && this.state !== 'pounce' && this.state !== 'leap') {
      if (!dot.visible) { this.enterState('search'); return; }
      // 멈춘 점에는 곧 시들해진다 — 아직 멀리서 달려가는 중이면 조금 더 참는다.
      const near = this.dotDistance() < 1.6 || this.state === 'watch' || this.state === 'bat';
      if (dot.still > (near ? 4.5 : 10)) {
        this.excite = Math.max(0, this.excite - 0.1);
        this.enterState(Math.random() < 0.5 ? 'groom' : 'idle');
        return;
      }
    } else if (!BUSY.has(this.state) && !PLAY.has(this.state) && this.wantsDot()) {
      this.wasSleeping = this.state === 'sleep';
      // 가구 위면 먼저 내려온다(점은 바닥 · 벽에 있다).
      if (this.surface || this.cling) { this.showIcon('bang', 0.9); this.startPlan(this.planDown(), 'notice'); return; }
      this.enterState('notice');
      return;
    }

    switch (this.state) {
      case 'idle': {
        if (this.t > this.blinkAt) this.blinkAt = this.t + 2 + Math.random() * 3;
        if (this.t < this.dur) break;
        this.idleChoice();
        break;
      }
      case 'act': this.runPlan(dt); break;
      case 'wander': {
        const goal = this.goal;
        if (!goal || this.t > 14) { this.enterState('idle'); break; }
        const status = this.go(goal.x, goal.z, this.toBed ? 1.3 : 1.1, dt, 0.08);
        if (status === 'arrived' || status === 'blocked') {
          const spot = this.bedSpot();
          if (this.toBed && Math.hypot(this.x - spot.x, this.z - spot.z) < 0.4) { this.x = spot.x; this.z = spot.z; this.enterState('sleep'); }
          else this.enterState('idle');
        }
        break;
      }
      case 'groom': case 'yawn':
        if (this.t >= this.dur) {
          if (this.state === 'yawn' && this.sleepy > 0.7) this.goToBed();
          else this.enterState('idle');
        }
        break;
      case 'stretch':
        if (this.t >= this.dur) { if (!this.surface && Math.random() < 0.5) this.startWander(); else this.enterState('idle'); }
        break;
      case 'sleep':
        this.puffEvery -= dt;
        if (this.puffEvery <= 0) { this.puffEvery = 1.5; this.puff('z', 0.18, 0.62); }
        if (this.sleepy < 0.12) { this.say('하암~', 1.5); this.enterState('stretch'); }
        break;
      case 'notice':
        this.faceTo(dot.x, dot.z);
        if (this.t >= this.dur) this.engage();
        break;
      case 'stalk': this.stalk(dt); break;
      case 'wiggle': {
        this.faceTo(dot.x, dot.z);
        if (dot.wall) { this.enterState('wall'); break; }
        const d = this.dotDistance();
        if (d > 2.4 || dot.speed > 3.4) { this.enterState('chase'); break; }
        if (this.t >= this.dur) this.startPounce();
        break;
      }
      case 'pounce': this.pounce(); break;
      case 'chase': this.chase(dt); break;
      case 'bat': this.bat(); break;
      case 'wall': this.wall(dt); break;
      case 'leap': this.leap(); break;
      case 'watch':
        if (!dot.wall) { this.engage(); break; }
        this.faceWall();
        if (this.t >= this.dur) { this.leaps = 0; this.enterState('wall'); }
        break;
      case 'search':
        if (this.t >= this.dur) this.enterState(Math.random() < 0.4 ? 'groom' : 'idle');
        break;
      case 'pet':
        this.puffEvery -= dt;
        if (this.puffEvery <= 0) { this.puffEvery = 0.55; this.puff('heart', 0.12, 0.9); }
        if (this.t >= this.dur) {
          if (this.wasSleeping && this.sleepy > 0.45) { this.enterState('sleep'); this.say('…쿨', 1.5); }
          else this.enterState(this.sleepy > 0.8 ? 'yawn' : 'idle');
          this.wasSleeping = false;
        }
        break;
      case 'toBowl': {
        if (!this.bowl) { this.enterState('idle'); break; }
        // 그릇의 나와 먼 쪽(화면의 좌우)에 앉아 먹는다(말풍선이 겹치지 않게).
        const me = this.api.me.walker, { rx, rz, tx, tz } = this.cam;
        const far = (this.bowlAt.x - me.x) * rx + (this.bowlAt.z - me.z) * rz >= 0 ? 1 : -1;
        const status = this.go(this.bowlAt.x + rx * far * 0.4 + tx * 0.02, this.bowlAt.z + rz * far * 0.4 + tz * 0.02, 3.2, dt, 0.1);
        if (status === 'arrived' || this.t > 10) { this.faceTo(this.bowlAt.x, this.bowlAt.z); this.enterState('eat'); }
        else if (status === 'blocked' && this.t > 3) this.enterState('eat');
        break;
      }
      case 'eat':
        this.puffEvery -= dt;
        if (this.puffEvery <= 0) { this.puffEvery = 0.8; this.puff('note', 0.15, 0.7); }
        if (this.t >= this.dur) {
          this.removeBowl();
          this.joy = Math.min(1, this.joy + 0.3); this.sleepy = Math.min(1, this.sleepy + 0.08);
          this.enterState('happy');
        }
        break;
      case 'happy':
        this.puffEvery -= dt;
        if (this.puffEvery <= 0) { this.puffEvery = 0.6; this.puff('heart', 0.12, 0.9); }
        if (this.t >= this.dur) this.enterState('idle');
        break;
    }
  }

  /** 점에 눈이 가는지: 움직이는 점이면 대개, 졸릴수록 가까운 것만. 자는 중엔 코앞에서 흔들어야 깬다. */
  private wantsDot(): boolean {
    const dot = this.dot;
    if (!dot.visible) return false;
    const d = this.dotDistance();
    if (this.state === 'sleep') return d < 1.3 && dot.recent > 0.6;
    if (this.sleepy > 0.9 && d > 1.4) return false;
    return dot.recent > 0.35 || (d < 1.5 && dot.recent > 0.12);
  }

  /** 알아챈 뒤 어떻게 다가갈지. */
  private engage(): void {
    const dot = this.dot;
    if (!dot.visible) { this.enterState('search'); return; }
    if (dot.wall) { this.leaps = 0; this.enterState('wall'); return; }
    const d = this.dotDistance();
    if (d < 0.4) { this.enterState('bat'); return; }
    if (dot.speed > 2.6 || d > 3.2) { this.enterState('chase'); return; }
    if (d < 1.2) { this.enterState('wiggle'); return; }
    this.enterState('stalk');
  }

  private stalk(dt: number): void {
    const dot = this.dot;
    if (dot.wall) { this.leaps = 0; this.enterState('wall'); return; }
    if (dot.speed > 3 || this.dotDistance() > 4) { this.enterState('chase'); return; }
    const aim = this.reachable(dot.x, dot.z);
    if (!aim) { this.enterState('watch'); return; }
    const status = this.go(aim.x, aim.z, 0.75, dt, aim.under ? 0.3 : 1.05);
    this.faceTo(dot.x, dot.z);
    if (status === 'arrived') this.enterState(aim.under ? 'bat' : 'wiggle');
    else if (status === 'blocked') this.enterState('watch');
  }

  private chase(dt: number): void {
    const dot = this.dot;
    if (dot.wall) { this.leaps = 0; this.enterState('wall'); return; }
    const aim = this.reachable(dot.x, dot.z);
    if (!aim) { this.enterState('watch'); return; }
    const d = this.dotDistance();
    const speed = Math.min(4.8, 2.6 + dot.speed * 0.5);
    if (!aim.under && d < 1 && dot.speed < 2.2 && d > 0.45) { this.startPounce(); return; }
    const status = this.go(aim.x, aim.z, speed, dt, aim.under ? 0.25 : 0.32);
    if (status === 'arrived') { this.faceTo(dot.x, dot.z); this.enterState(aim.under || dot.speed < 1.5 ? 'bat' : 'chase'); }
    else if (status === 'blocked') this.enterState('watch');
    else if (dot.still > 0.8 && d < 2.2 && !aim.under) this.enterState('stalk');
  }

  private startPounce(): void {
    const dot = this.dot;
    // 앞발이 점 위에 오도록 몸은 점보다 조금 뒤(화면에서 보는 쪽의 반대)에 내린다.
    this.faceTo(dot.x, dot.z);
    const side = this.left ? -1 : 1;
    const tx = dot.x - this.cam.rx * side * 0.28, tz = dot.z - this.cam.rz * side * 0.28;
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
    const reach = Math.min(d, 1.7);
    // 착지 자리는 벽 · 가구 앞에서 멈춘다.
    let land = { x: this.x, z: this.z };
    for (let i = 1; i <= 12; i++) {
      const s = reach * i / 12, x = this.x + dx / Math.max(d, 1e-6) * s, z = this.z + dz / Math.max(d, 1e-6) * s;
      if (this.hits(x, z)) break;
      land = { x, z };
    }
    this.from = { x: this.x, z: this.z }; this.to = land;
    this.faceTo(dot.x, dot.z);
    this.enterState('pounce');
    this.dur = 0.4 + Math.hypot(land.x - this.x, land.z - this.z) * 0.09;
    this.landed = false;
    this.squash = -1;
  }

  private pounce(): void {
    const u = clamp(this.t / this.dur, 0, 1);
    if (!this.landed) {
      this.x = lerp(this.from.x, this.to.x, u); this.z = lerp(this.from.z, this.to.z, u);
      const d = Math.hypot(this.to.x - this.from.x, this.to.z - this.from.z);
      this.hop = 4 * (0.22 + d * 0.12) * u * (1 - u);
      if (u >= 1) {
        this.landed = true; this.hop = 0; this.squash = 1;
        this.dur = this.t + 0.5;
        if (this.dot.visible && !this.dot.wall && this.pawDistance() < 0.5) this.caughtIt();
      }
      return;
    }
    if (this.t >= this.dur) {
      const dot = this.dot;
      if (!dot.visible) this.enterState('search');
      else if (!dot.wall && this.pawDistance() < 0.45) this.enterState('bat');
      else this.engage();
    }
  }

  private bat(): void {
    const dot = this.dot;
    this.faceTo(dot.x, dot.z);
    // 치는 장(slap)으로 넘어갈 때마다 발 밑의 점을 확인한다.
    const beat = Math.floor(this.anim * 5);
    if (beat !== this.batBeat) {
      this.batBeat = beat;
      if (beat % 2 === 1 && dot.visible && !dot.wall && this.pawDistance() < 0.45) {
        this.joy = Math.min(1, this.joy + 0.025);
        if (Math.random() < 0.35) this.puff('spark', 0.2, 0.5);
      }
    }
    if (dot.wall) { this.leaps = 0; this.enterState('wall'); return; }
    if (this.t < this.dur) return;
    const d = this.dotDistance(), aim = this.reachable(dot.x, dot.z);
    if (aim?.under && Math.hypot(aim.x - this.x, aim.z - this.z) < 0.35) { this.enterState(dot.still > 2.5 ? 'watch' : 'bat'); return; }
    if (d < 0.45) { this.enterState('bat'); return; }
    if (d < 1.3) this.enterState('wiggle');
    else this.engage();
  }

  private batBeat = -1;

  /** 벽의 점: 그 벽 밑으로 가서 뛰어오른다. 너무 높으면 올려다본다. */
  private wall(dt: number): void {
    const dot = this.dot, wall = dot.wall;
    if (!wall) { this.engage(); return; }
    const n = wallNormal(wall.side), off = WALL_FACE + 0.33;
    const base = wall.side === 'N' || wall.side === 'S' ? { x: dot.x, z: wall.line + n.z * off } : { x: wall.line + n.x * off, z: dot.z };
    const aim = this.reachable(base.x, base.z);
    if (!aim) { this.enterState('watch'); return; }
    const status = this.go(aim.x, aim.z, this.t < 0.2 ? 2 : 3.6, dt, 0.18);
    this.faceWall();
    if (status === 'blocked') { this.enterState('watch'); return; }
    if (status !== 'arrived') return;
    // 도착: 점이 닿을 만하면 뛰고, 아니면 몇 번만 뛰어 보다가 올려다본다.
    if (this.leaps < (dot.y < 2 ? 5 : 2)) this.startLeap();
    else this.enterState('watch');
  }

  private startLeap(): void {
    const peak = clamp(this.dot.y - 0.85, 0.3, 1.25);
    this.vy = Math.sqrt(2 * GRAVITY * peak);
    this.hop = 0.001;
    this.leaps++;
    this.squash = -1;
    this.enterState('leap');
    this.landed = false;
  }

  private leap(): void {
    const dot = this.dot;
    if (!this.landed) {
      // 꼭대기 근처에서 점과 닿았는지.
      if (dot.visible && dot.wall && Math.abs(this.vy) < 2.2) {
        const along = dot.wall.side === 'N' || dot.wall.side === 'S' ? Math.abs(dot.x - this.x) : Math.abs(dot.z - this.z);
        if (along < 0.4 && Math.abs(this.hop + 0.85 - dot.y) < 0.3 && this.t - this.lastCatchSay > 0.3) this.caughtIt();
      }
      if (this.hop <= 0 && this.t > 0.05) { this.landed = true; this.squash = 1; this.dur = this.t + 0.55; }
      return;
    }
    if (this.t < this.dur) return;
    if (!dot.visible) { this.enterState('search'); return; }
    if (!dot.wall) { this.engage(); return; }
    this.enterState('wall');
  }

  private caughtIt(): void {
    this.caught++;
    this.joy = Math.min(1, this.joy + 0.08);
    this.excite = Math.min(1, this.excite + 0.05);
    this.puff('spark', 0.25, 0.7);
    this.puff('spark', -0.2, 0.55);
    const now = this.api.time;
    if (now - this.lastCatchSay > 6) { this.lastCatchSay = now; this.say(Math.random() < 0.5 ? '잡았다!' : '냥!', 1.4); }
  }

  private startWander(): void {
    const me = this.api.me.walker;
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2, r = 1.2 + Math.random() * 3;
      // 나와 너무 멀어지지 않게(화면 밖으로 나가지 않게) 내 둘레에서 고른다.
      const cx = (this.x + me.x) / 2, cz = (this.z + me.z) / 2;
      const spot = this.freeNear(cx + Math.cos(a) * r, cz + Math.sin(a) * r, 0.6);
      if (spot && Math.hypot(spot.x - this.x, spot.z - this.z) > 0.8) {
        this.toBed = false; this.goal = spot;
        this.enterState('wander');
        this.reroute(spot.x, spot.z);
        return;
      }
    }
    this.enterState('idle');
  }

  private goToBed(): void {
    // 가구 위면 거기서 잔다(고양이는 아무 데서나 잔다).
    if (this.surface) { this.enterState('sleep'); return; }
    this.toBed = true; this.goal = this.bedSpot();
    this.enterState('wander');
    this.reroute(this.goal.x, this.goal.z);
  }

  /** 방석 위에 앉는 자리 — 방석 가운데보다 조금 카메라 쪽(방석이 고양이를 가리지 않게). */
  private bedSpot(): { x: number; z: number } {
    return { x: this.bed.x + this.cam.tx * BED_FRONT, z: this.bed.z + this.cam.tz * BED_FRONT };
  }

  private pet(): void {
    if (this.state === 'pounce' || this.state === 'leap') return;
    // 행동 중에는 앉아 있는 단계에서만 쓰다듬는다(뛰거나 미는 도중에 멈추지 않게).
    if (this.state === 'act' && this.plan[0]?.k !== 'pose') return;
    this.plan = [];
    this.wasSleeping = this.state === 'sleep' || this.wasSleeping;
    this.joy = Math.min(1, this.joy + 0.12);
    this.excite = Math.max(0, this.excite - 0.05);
    if (!this.surface && !this.cling) this.hop = 0;
    this.enterState('pet');
    this.say(Math.random() < 0.5 ? '골골골…' : '골골', 2.2);
  }

  private snack(): void {
    if (this.bowl) return;
    if (this.flying) return;
    const api = this.api, me = api.me.walker, { rx, rz, tx, tz } = this.cam;
    // 그릇은 내 앞 비스듬히(고양이가 있는 쪽) — 내 그림에 가리지 않게 조금 카메라 쪽에 둔다.
    const side = (this.x - me.x) * rx + (this.z - me.z) * rz >= 0 ? 1 : -1;
    const at = (s: number, front: number) => ({ x: me.x + rx * s * 0.9 + tx * front, z: me.z + rz * s * 0.9 + tz * front });
    const a = at(side, 0.55), b = at(-side, 0.55), c = at(0, 0.8);
    const spot = this.freeNear(a.x, a.z, 0.8) ?? this.freeNear(b.x, b.z, 0.8) ?? this.freeNear(c.x, c.z, 1.5);
    if (!spot) { api.notice('그릇을 놓을 자리가 없어요.'); return; }
    this.bowlAt = spot;
    const size = this.art.treatSize;
    this.bowl = api.sprite(this.art.treat, size.w / 32, size.h / 32, { castShadow: false });
    this.bowl.mesh.position.set(spot.x, 0, spot.z);
    api.fx.add(this.bowl.mesh);
    api.me.say(`${CAT_NAME}야, 간식!`, 2);
    this.showIcon('bang', 0.8);
    this.wasSleeping = false;
    if (this.surface || this.cling) { this.plan = []; this.startPlan(this.planDown(), 'toBowl'); return; }
    this.hop = 0;
    this.enterState('toBowl');
  }

  private removeBowl(): void {
    if (!this.bowl) return;
    this.bowl.mesh.removeFromParent();
    this.bowl.dispose();
    this.bowl = null;
  }

  // ─── 가구 위 행동(판의 단추 · 혼자 있을 때) ─────────────────────────────────────────────────────

  /** 쉬다가 다음에 할 일. 가구 위면 물건을 치거나 떨어뜨리거나 내려오고, 바닥이면 가끔 가구에 오른다. */
  private idleChoice(): void {
    if (this.sleepy > 0.8) { this.enterState('yawn'); return; }
    const r = Math.random();
    if (this.cling) { this.startPlan(this.planDown(), 'idle'); return; }
    if (this.surface) {
      const here = this.things.onPerch(this.surface).length;
      if (this.autoActs && here && r < 0.3 && !this.startAct('swat', true)) return;
      if (this.autoActs && here && r < 0.4 && this.things.fallen.length < 3 && !this.startAct('drop', true)) return;
      if (r < 0.62) { this.startPlan(this.planDown(), 'idle'); return; }
      this.enterState(r < 0.8 ? 'groom' : 'idle');
      return;
    }
    if (this.autoActs) {
      if (r < 0.1 && !this.startAct('swat', true)) return;
      if (r >= 0.1 && r < 0.16 && !this.startAct('climb', true)) return;
      if (r >= 0.16 && r < 0.2 && !this.startAct('desk', true)) return;
    }
    const r2 = Math.random();
    if (r2 < 0.4) this.startWander();
    else if (r2 < 0.62) this.enterState('groom');
    else if (r2 < 0.74) this.enterState('stretch');
    else this.enterState('idle');
  }

  /** 판의 단추: 바로 그 행동을 한다(뛰는 중이면 내려앉은 뒤에). */
  private doAct(act: CatAct): void {
    if (this.flying || this.state === 'pounce' || this.state === 'leap') { this.queued = act; return; }
    const why = this.startAct(act, false);
    if (why) { this.api.notice(why); this.showIcon('what', 1.2); }
    this.publish(true);
  }

  /** 행동을 시작한다. 못 하면 그 까닭(글), 시작했으면 null. */
  private startAct(act: CatAct, auto: boolean): string | null {
    switch (act) {
      case 'desk': {
        const desk = this.nearestPerch((perch) => perch.kind === 'desk' && perch.top, auto ? 6 : 30);
        if (!desk) return '가까운 책상이 없어요.';
        const steps = this.planOnto(desk, '책상으로 폴짝');
        if (!steps) return '책상에 오를 자리가 없어요.';
        steps.push({ k: 'pose', pose: 'look', dur: 2.6, label: '책상 위에서 두리번' });
        return this.startPlan(steps) ? null : '책상에 오를 수 없어요.';
      }
      case 'swat': {
        const perch = this.thingPerch(auto ? 6 : 30);
        if (!perch) return '툭툭 칠 물건이 있는 가구가 없어요.';
        const steps = this.planOnto(perch, '물건을 노리며 폴짝');
        if (!steps) return '물건이 있는 가구에 오를 자리가 없어요.';
        const items = this.things.onPerch(perch).sort(() => Math.random() - 0.5).slice(0, 1 + Math.floor(Math.random() * 2));
        for (const thing of items) {
          steps.push({ k: 'approach', thing, mode: 'beside', x: 0, z: 0, label: `${thing.object} 노려보는 중` });
          steps.push({ k: 'swat', thing, beats: 3 + Math.floor(Math.random() * 3), label: `${thing.object} 툭툭 치는 중` });
        }
        steps.push({ k: 'pose', pose: 'sit', dur: 1.6, label: '시치미 떼는 중' });
        return this.startPlan(steps) ? null : '물건 있는 곳에 오를 수 없어요.';
      }
      case 'drop': {
        const perch = this.thingPerch(auto ? 6 : 30);
        if (!perch) return '떨어뜨릴 물건이 남아 있지 않아요 — 떨어진 물건을 주워 주세요.';
        const pick = this.dropChoice(perch);
        if (!pick) return '물건을 떨어뜨릴 빈 바닥이 없어요.';
        const steps = this.planOnto(perch, '물건을 노리며 폴짝');
        if (!steps) return '물건이 있는 가구에 오를 자리가 없어요.';
        steps.push({ k: 'approach', thing: pick.thing, mode: 'behind', nx: pick.nx, nz: pick.nz, x: 0, z: 0, label: `${pick.thing.object} 가장자리로 미는 중` });
        steps.push({ k: 'push', thing: pick.thing, nx: pick.nx, nz: pick.nz, label: `${pick.thing.object} 툭 — 떨어뜨리는 중` });
        steps.push({ k: 'pose', pose: 'look', dur: 1.8, label: '떨어진 걸 내려다보는 중' });
        steps.push({ k: 'pose', pose: 'sit', dur: 1.4, label: '모른 척하는 중' });
        return this.startPlan(steps) ? null : '물건 있는 곳에 오를 수 없어요.';
      }
      case 'climb': {
        const perch = this.climbTarget(auto ? 6 : 14);
        if (!perch) return '올라갈 가구가 근처에 없어요.';
        const steps = this.planOnto(perch, `${perch.name}에 오르는 중`);
        if (!steps) return `${perch.name}에 오를 자리가 없어요.`;
        this.lastClimb = perch.id;
        steps.push({ k: 'pose', pose: Math.random() < 0.5 ? 'loaf' : 'look', dur: 3.2, label: `${perch.name} 위에 올라앉았어요` });
        return this.startPlan(steps) ? null : `${perch.name}에 오를 수 없어요.`;
      }
      case 'down': {
        if (!this.surface && !this.cling) return '이미 바닥에 있어요.';
        return this.startPlan(this.planDown()) ? null : '내려갈 빈 바닥이 없어요.';
      }
      case 'sit':
        this.plan = [];
        return this.startPlan([{ k: 'pose', pose: 'sit', dur: 3.5, label: '얌전히 앉아 있어요' }]) ? null : '';
      case 'groom': this.plan = []; this.enterState('groom'); return null;
      case 'stretch': this.plan = []; this.enterState('stretch'); return null;
      case 'sleep':
        this.plan = [];
        this.sleepy = Math.max(this.sleepy, 0.62);
        if (this.cling) { this.startPlan(this.planDown(), 'sleep'); return null; }
        this.goToBed();
        return null;
      case 'laser': {
        this.plan = [];
        this.autoLaser = 8; this.autoClock = 0; this.autoLast = null;
        const spot = this.surface || this.cling ? this.freeNear(this.x, this.z, 2) : { x: this.x, z: this.z };
        this.autoCenter = spot ?? { x: this.api.me.walker.x, z: this.api.me.walker.z };
        this.excite = Math.max(this.excite, 0.5);
        this.wasSleeping = false;
        if (this.surface || this.cling) this.startPlan(this.planDown(), 'notice');
        else this.enterState('notice');
        return null;
      }
    }
  }

  private startPlan(steps: Step[] | null, then: CatState = 'idle'): boolean {
    if (!steps || !steps.length) return false;
    this.plan = steps; this.planThen = then; this.stepInit = false;
    this.actLabel = steps[0].label;
    this.enterState('act');
    return true;
  }

  private endPlan(failed = false): void {
    this.plan = []; this.flying = false;
    const then = failed ? 'idle' : this.planThen;
    this.planThen = 'idle';
    if (failed) this.showIcon('what', 1.2);
    this.enterState(then);
    if (then === 'sleep' && this.surface) this.say('…쿨', 1.4);
  }

  private runPlan(dt: number): void {
    const step = this.plan[0];
    if (!step) { this.endPlan(); return; }
    if (!this.stepInit) { this.stepInit = true; this.stepT = 0; this.anim = 0; this.beginStep(step); }
    this.actLabel = step.label;
    this.stepT += dt;
    const done = this.doStep(step, dt);
    if (done === 'fail') { this.endPlan(true); return; }
    if (done === 'done') {
      this.plan.shift(); this.stepInit = false;
      if (!this.plan.length) this.endPlan();
    }
  }

  private beginStep(step: Step): void {
    switch (step.k) {
      case 'walk': this.route = null; this.blocked = 0; break;
      case 'approach': {
        const perch = this.surface, thing = step.thing;
        if (!perch) break;
        let x: number, z: number;
        if (step.mode === 'behind') { x = thing.x - (step.nx ?? 0) * 0.26; z = thing.z - (step.nz ?? 0) * 0.26; }
        else {
          // 화면에서 물건 옆(고양이가 있던 쪽) — 앞발이 물건에 닿게.
          const s = (this.x - thing.x) * this.cam.rx + (this.z - thing.z) * this.cam.rz >= 0 ? 1 : -1;
          x = thing.x + this.cam.rx * s * 0.27; z = thing.z + this.cam.rz * s * 0.27;
        }
        const at = catPerchClamp(perch, x, z, 0.08);
        step.x = at.x; step.z = at.z;
        break;
      }
      case 'jump': {
        this.jumpFrom = { x: this.x, z: this.z, y: this.hop };
        const d = Math.hypot(step.x - this.x, step.z - this.z), dy = step.y - this.hop;
        this.jumpDur = clamp(0.3 + d * 0.16 + Math.abs(dy) * 0.12, 0.32, 0.78);
        this.jumpPeak = Math.max(this.hop, step.y) + 0.14 + d * 0.08;
        this.faceTo(step.x, step.z);
        this.squash = 0.7;
        break;
      }
      case 'swat': this.slaps = 0; this.slapBeat = -1; this.faceTo(step.thing.x, step.thing.z); break;
      case 'push': this.faceTo(step.thing.x, step.thing.z); break;
      case 'pose': this.view = 'front'; break;
      default: break;
    }
  }

  private doStep(step: Step, dt: number): 'done' | 'fail' | 'going' {
    switch (step.k) {
      case 'walk': {
        if (this.surface || this.cling) return 'fail';
        const status = this.go(step.x, step.z, step.speed, dt, 0.06);
        if (status === 'arrived') { this.x = step.x; this.z = step.z; return 'done'; }
        if (status === 'blocked' || this.stepT > 14) return 'fail';
        return 'going';
      }
      case 'top': case 'approach': {
        if (step.k === 'approach' && !this.surface) return 'fail';
        const dx = step.x - this.x, dz = step.z - this.z, d = Math.hypot(dx, dz);
        if (d < 0.02) { this.pace = 0; if (step.k === 'approach') this.faceTo(step.thing.x, step.thing.z); return 'done'; }
        const move = Math.min(d, 0.85 * dt);
        const vx = dx / d * move, vz = dz / d * move;
        this.x += vx; this.z += vz;
        this.stepped(vx, vz, dt);
        return this.stepT > 6 ? 'done' : 'going';
      }
      case 'jump': {
        if (this.stepT < JUMP_CROUCH) { this.pace = 0; return 'going'; }
        const u = (this.stepT - JUMP_CROUCH) / this.jumpDur;
        if (u < 1) {
          if (!this.flying) { this.flying = true; this.surface = null; this.cling = null; this.squash = -1; }
          const from = this.jumpFrom, c = 2 * this.jumpPeak - (from.y + step.y) / 2;
          this.x = lerp(from.x, step.x, u); this.z = lerp(from.z, step.z, u);
          this.hop = from.y * (1 - u) * (1 - u) + 2 * c * u * (1 - u) + step.y * u * u;
          this.pace = 0;
          return 'going';
        }
        if (this.flying) {
          this.flying = false;
          this.x = step.x; this.z = step.z; this.hop = step.y;
          this.surface = step.perch;
          this.cling = step.cling ? { y: step.y, nx: step.cling.nx, nz: step.cling.nz } : null;
          this.squash = step.cling ? 0.3 : 1;
          if (!step.perch && !step.cling) { this.walker.x = this.x; this.walker.z = this.z; }
        }
        return u >= 1 + 0.18 / this.jumpDur ? 'done' : 'going';
      }
      case 'swat': {
        const thing = step.thing, perch = this.surface;
        if (!perch || thing.perch !== perch || (thing.mode !== 'rest' && thing.mode !== 'slide')) return this.stepT > 0.3 ? 'done' : 'going';
        this.faceTo(thing.x, thing.z);
        // 물건이 밀려 멀어지면 따라간다(앞발이 닿게 — 화면에서 물건의 옆).
        const s = (this.x - thing.x) * this.cam.rx + (this.z - thing.z) * this.cam.rz >= 0 ? 1 : -1;
        const want = catPerchClamp(perch, thing.x + this.cam.rx * s * 0.27, thing.z + this.cam.rz * s * 0.27, 0.08);
        const fx = want.x - this.x, fz = want.z - this.z, fd = Math.hypot(fx, fz);
        if (fd > 0.05) { const move = Math.min(fd, 0.7 * dt); this.x += fx / fd * move; this.z += fz / fd * move; }
        const beat = Math.floor(this.anim * 5);
        if (beat !== this.slapBeat) {
          this.slapBeat = beat;
          if (beat % 2 === 1 && this.slaps < step.beats && thing.mode === 'rest' && fd < 0.2) {
            this.slaps++;
            // 고양이에게서 먼 쪽으로 조금씩, 방향은 매번 조금 다르게.
            const ax = thing.x - this.x, az = thing.z - this.z, len = Math.hypot(ax, az) || 1;
            const a = Math.atan2(az / len, ax / len) + (Math.random() - 0.5) * 1.6, d = 0.06 + Math.random() * 0.08;
            this.things.nudge(thing, thing.x + Math.cos(a) * d, thing.z + Math.sin(a) * d);
            if (Math.random() < 0.35) this.puff('spark', 0.22, 0.45);
            this.excite = Math.min(1, this.excite + 0.02); this.joy = Math.min(1, this.joy + 0.015);
          }
        }
        return (this.slaps >= step.beats && this.stepT > step.beats * 0.4 + 0.15) || this.stepT > 8 ? 'done' : 'going';
      }
      case 'push': {
        const thing = step.thing;
        if (this.stepT >= 0.5 && thing.mode === 'rest' && thing.perch === this.surface) {
          this.things.shove(thing, step.nx, step.nz);
          this.joy = Math.min(1, this.joy + 0.06);
        }
        if (this.stepT > 0.5 && thing.mode === 'rest' && thing.perch !== this.surface) return 'fail';
        return this.stepT >= 1.05 ? 'done' : 'going';
      }
      case 'pose': {
        if (step.pose === 'look' && this.stepT > 0.2) {
          // 떨어진 물건이 있으면 그쪽을 본다.
          const fell = this.things.fallenNear(this.x, this.z, 2.5);
          if (fell) this.faceTo(fell.x, fell.z);
        }
        if (this.t > this.blinkAt) this.blinkAt = this.t + 2 + Math.random() * 3;
        return this.stepT >= step.dur ? 'done' : 'going';
      }
      case 'wait': return this.stepT >= step.dur ? 'done' : 'going';
    }
  }

  /** 지금 자리(바닥 · 가구 위)에서 perch 위로 오르는 단계들. 오를 길이 없으면 null. */
  private planOnto(perch: CatPerch, label: string): Step[] | null {
    if (this.surface === perch) return [];
    const steps: Step[] = [];
    // 다른 가구 위면 먼저 내려온다(가구에서 가구로 건너뛰는 것은 디딤판일 때만).
    let from = { x: this.x, z: this.z };
    if (this.surface || this.cling) {
      const down = this.planDown();
      if (!down.length) return null;
      steps.push(...down);
      const last = down[down.length - 1];
      if (last.k === 'jump') from = { x: last.x, z: last.z };
    }
    if (perch.y <= JUMP_HIGH) {
      const way = this.floorApproach(perch, from);
      if (!way) return null;
      steps.push({ k: 'walk', x: way.fx, z: way.fz, speed: 1.6, label });
      steps.push({ k: 'jump', x: way.tx, z: way.tz, y: perch.y, perch, label });
      return steps;
    }
    // 높은 가구: 가까운 낮은 가구를 디딤판으로.
    const step = this.perches
      .filter((one) => one !== perch && one.y >= 0.35 && one.y <= Math.min(JUMP_HIGH, perch.y - 0.3) && catPerchGap(one, perch) < 1.1)
      .sort((a, b) => catPerchGap(a, perch) - catPerchGap(b, perch) || b.y - a.y)[0];
    if (step) {
      const way = this.floorApproach(step, from);
      if (way) {
        steps.push({ k: 'walk', x: way.fx, z: way.fz, speed: 1.6, label });
        steps.push({ k: 'jump', x: way.tx, z: way.tz, y: step.y, perch: step, label: `${step.name}을 디딤판 삼아` });
        // 디딤판 위에서 높은 가구와 가장 가까운 곳으로 가서 뛴다.
        const pcx = (perch.x0 + perch.x1) / 2, pcz = (perch.z0 + perch.z1) / 2;
        const edge = catPerchClamp(step, pcx, pcz, 0.1);
        const land = catPerchClamp(perch, edge.x, edge.z, 0.12);
        steps.push({ k: 'top', x: edge.x, z: edge.z, label: `${step.name} 위에서 자리 잡는 중` });
        steps.push({ k: 'pose', pose: 'look', dur: 0.45, label: `${perch.name}을 올려다보는 중` });
        steps.push({ k: 'jump', x: land.x, z: land.z, y: perch.y, perch, label });
        return steps;
      }
    }
    // 디딤판이 없으면 옆면에 매달려 두어 번에 오른다.
    const way = this.floorApproach(perch, from);
    if (!way) return null;
    steps.push({ k: 'walk', x: way.fx, z: way.fz, speed: 1.6, label });
    const hops = perch.y > 1.9 ? 2 : 1, cx = way.ex + way.nx * 0.2, cz = way.ez + way.nz * 0.2;
    for (let i = 1; i <= hops; i++) {
      const y = perch.y * i / (hops + 1) - 0.15;
      steps.push({ k: 'jump', x: cx, z: cz, y, perch: null, cling: { nx: way.nx, nz: way.nz }, label: `${perch.name} 옆면에 매달리는 중` });
      steps.push({ k: 'wait', dur: 0.32, label: `${perch.name} 옆면을 기어오르는 중` });
    }
    steps.push({ k: 'jump', x: way.tx, z: way.tz, y: perch.y, perch, label });
    return steps;
  }

  /**
   * perch 의 가장자리 가운데 바닥에서 다가갈 곳: 바닥의 선 자리(fx, fz)와 윗면에 내려앉을 자리(tx, tz), 가장자리(ex, ez)와 바깥 방향.
   * 가까울수록, 카메라 쪽 가장자리일수록(오르는 모습이 보이게) 좋다.
   */
  private floorApproach(perch: CatPerch, from: { x: number; z: number }) {
    let best: { fx: number; fz: number; tx: number; tz: number; ex: number; ez: number; nx: number; nz: number } | null = null, bestScore = Infinity;
    for (const edge of catPerchEdges(perch, 5)) {
      const fx = edge.x + edge.nx * 0.34, fz = edge.z + edge.nz * 0.34;
      if (this.hits(fx, fz) || this.perches.some((one) => one !== perch && catPerchHas(one, fx, fz, 0.05))) continue;
      const toward = edge.nx * this.cam.tx + edge.nz * this.cam.tz;
      const score = Math.hypot(fx - from.x, fz - from.z) - toward * 0.9;
      if (score < bestScore) {
        const land = catPerchClamp(perch, edge.x - edge.nx * 0.22, edge.z - edge.nz * 0.22, 0.1);
        bestScore = score;
        best = { fx, fz, tx: land.x, tz: land.z, ex: edge.x, ez: edge.z, nx: edge.nx, nz: edge.nz };
      }
    }
    return best;
  }

  /** 지금 자리에서 바닥으로 내려오는 단계들(바닥이면 빈 목록). */
  private planDown(): Step[] {
    const label = '바닥으로 폴짝';
    if (this.cling) {
      const spot = this.freeNear(this.x + this.cling.nx * 0.3, this.z + this.cling.nz * 0.3, 1);
      return spot ? [{ k: 'jump', x: spot.x, z: spot.z, y: 0, perch: null, label }] : [];
    }
    const perch = this.surface;
    if (!perch) return [];
    let best: { ex: number; ez: number; fx: number; fz: number } | null = null, bestScore = Infinity;
    for (const edge of catPerchEdges(perch, 5)) {
      const fx = edge.x + edge.nx * 0.38, fz = edge.z + edge.nz * 0.38;
      if (this.hits(fx, fz) || this.perches.some((one) => one !== perch && catPerchHas(one, fx, fz, 0.05))) continue;
      const toward = edge.nx * this.cam.tx + edge.nz * this.cam.tz;
      const score = Math.hypot(edge.x - this.x, edge.z - this.z) - toward * 0.6;
      if (score < bestScore) {
        const at = catPerchClamp(perch, edge.x - edge.nx * 0.1, edge.z - edge.nz * 0.1, 0.08);
        bestScore = score; best = { ex: at.x, ez: at.z, fx, fz };
      }
    }
    if (!best) {
      const spot = this.freeNear(this.x, this.z, 1.6);
      return spot ? [{ k: 'jump', x: spot.x, z: spot.z, y: 0, perch: null, label }] : [];
    }
    return [
      { k: 'top', x: best.ex, z: best.ez, label: '가장자리로 가는 중' },
      { k: 'jump', x: best.fx, z: best.fz, y: 0, perch: null, label },
    ];
  }

  /** 조건에 맞는 윗면 가운데 고양이와 가장 가까운 것(reach 안). */
  private nearestPerch(test: (perch: CatPerch) => boolean, reach: number): CatPerch | null {
    let best: CatPerch | null = null, bestD = reach;
    for (const perch of this.perches) {
      if (!test(perch)) continue;
      const d = this.surface === perch ? 0 : catPerchDistance(perch, this.x, this.z);
      if (d < bestD) { bestD = d; best = perch; }
    }
    return best;
  }

  /** 가만히 놓인 물건이 있는 윗면(지금 올라 있는 곳이 먼저). */
  private thingPerch(reach: number): CatPerch | null {
    if (this.surface && this.things.onPerch(this.surface).length) return this.surface;
    return this.nearestPerch((perch) => this.things.onPerch(perch).length > 0, reach);
  }

  /** 오를 가구: 책상 · 탁자가 아닌 가구 가운데 높고 가까운 것(방금 오른 곳은 빼고). */
  private climbTarget(reach: number): CatPerch | null {
    let best: CatPerch | null = null, bestScore = -Infinity;
    for (const perch of this.perches) {
      if (perch.top || perch === this.surface || perch.id === this.lastClimb) continue;
      const d = catPerchDistance(perch, this.x, this.z);
      if (d > reach) continue;
      const score = perch.y * 1.2 - d * 0.35 + Math.random() * 0.8;
      if (score > bestScore && this.floorApproach(perch, { x: this.x, z: this.z })) { bestScore = score; best = perch; }
    }
    return best;
  }

  /** 떨어뜨릴 물건과 미는 쪽: 가장자리와 가깝고 그 밖이 빈 바닥인 것(카메라 쪽이면 더 좋다 — 떨어지는 게 보이게). */
  private dropChoice(perch: CatPerch): { thing: CatThing; nx: number; nz: number } | null {
    let best: { thing: CatThing; nx: number; nz: number } | null = null, bestScore = Infinity;
    const grid = this.api.grid;
    for (const thing of this.things.onPerch(perch)) {
      for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const reach = nx > 0 ? perch.x1 - thing.x : nx < 0 ? thing.x - perch.x0 : nz > 0 ? perch.z1 - thing.z : thing.z - perch.z0;
        const ex = thing.x + nx * (reach + 0.35), ez = thing.z + nz * (reach + 0.35);
        if (officeHits(grid, ex, ez, 0.08) || this.perches.some((one) => one !== perch && catPerchHas(one, ex, ez))) continue;
        // 고양이가 설 자리(물건 뒤)가 윗면 안이어야 한다.
        if (!catPerchHas(perch, thing.x - nx * 0.2, thing.z - nz * 0.2, 0.05)) continue;
        const score = reach - (nx * this.cam.tx + nz * this.cam.tz) * 0.5 + Math.random() * 0.2;
        if (score < bestScore) { bestScore = score; best = { thing, nx, nz }; }
      }
    }
    return best;
  }

  // ─── 떨어진 물건 줍기 · 저절로 움직이는 레이저 ──────────────────────────────────────────────────

  private watchPicks(): void {
    const api = this.api, me = api.me.walker;
    if (this.pendingPick) {
      const thing = this.pendingPick;
      if (thing.mode !== 'floor' || api.time > this.pendingUntil) this.pendingPick = null;
      else if (Math.hypot(thing.x - me.x, thing.z - me.z) < PICK_REACH) { this.pendingPick = null; this.pickUp(thing); }
    }
    const near = this.things.fallenNear(me.x, me.z, PICK_REACH);
    if (near && near !== this.hinted) api.notice(`F 로 ${near.object} 주워 제자리에 올려놓아요.`);
    this.hinted = near;
  }

  private pickUp(thing: CatThing): void {
    if (thing.mode !== 'floor') return;
    this.things.pickUp(thing);
    this.api.me.say(Math.random() < 0.5 ? '영차' : `${thing.name} 제자리!`, 1.4);
    this.hinted = null;
    // 고양이가 보고 있으면 고개를 갸웃.
    if (!this.surface && Math.hypot(this.x - thing.x, this.z - thing.z) < 3.5 && !BUSY.has(this.state)) this.showIcon('what', 1.1);
    this.publish(true);
  }

  /** 누른 물건: 가까우면 바로 줍고, 멀면 걸어가서 줍는다. */
  private tryPick(thing: CatThing): void {
    const me = this.api.me.walker;
    if (Math.hypot(thing.x - me.x, thing.z - me.z) < PICK_REACH) { this.pickUp(thing); return; }
    const spot = this.freeNear(thing.x, thing.z, 1) ?? { x: thing.x, z: thing.z };
    if (this.api.me.walkTo(spot.x, spot.z)) { this.pendingPick = thing; this.pendingUntil = this.api.time + 12; }
    else this.api.notice(`${thing.object} 주우러 갈 길이 없어요.`);
  }

  /** 마우스 아래의 떨어진 물건. */
  private fallenUnder(pointer: LabPointer): CatThing | null {
    let best: CatThing | null = null, bestD = Infinity;
    for (const thing of this.things.fallen) {
      const at = this.api.project(thing.x, thing.y + Math.max(thing.w, thing.h) / 2, thing.z), up = this.api.project(thing.x, thing.y + 0.5, thing.z);
      if (!at || !up) continue;
      const radius = Math.max(14, Math.abs(at.sy - up.sy) * 0.6), d = Math.hypot(pointer.sx - at.sx, pointer.sy - at.sy);
      if (d < radius && d < bestD) { bestD = d; best = thing; }
    }
    return best;
  }

  /** 고양이 아래의 바닥(그림자를 놓는 높이). */
  private groundUnder(): number {
    if (this.surface) return this.surface.y;
    let best = 0;
    if (this.flying || this.hop > 0.2) for (const perch of this.perches) if (perch.y <= this.hop + 0.02 && perch.y > best && catPerchHas(perch, this.x, this.z)) best = perch.y;
    return best;
  }

  /** 저절로 움직이는 레이저의 바닥 자리(가구 · 벽 속이면 직전 자리). */
  private autoPoint(): { x: number; z: number } | null {
    const c = this.autoCenter, k = this.autoClock;
    const x = c.x + Math.sin(k * 1.3) * 1.7 + Math.sin(k * 3.1) * 0.25, z = c.z + Math.sin(k * 2.1 + 1) * 1.1;
    if (!officeHits(this.api.grid, x, z, 0.05)) this.autoLast = { x, z };
    return this.autoLast;
  }

  // ─── 걷기 · 비켜 가기 ────────────────────────────────────────────────────────────────────────

  private hits(x: number, z: number): boolean { return officeHits(this.api.grid, x, z, BODY); }

  /** (x, z) 가까이에서 설 수 있는 자리(사람 몸 크기로 잰다 — 길찾기가 쓰는 크기). */
  private freeNear(x: number, z: number, reach = 1.2): { x: number; z: number } | null {
    const grid = this.api.grid;
    if (!officeHits(grid, x, z)) return { x, z };
    for (let r = 0.25; r <= reach; r += 0.25) {
      for (let k = 0; k < 12; k++) {
        const a = k / 12 * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (!officeHits(grid, px, pz)) return { x: px, z: pz };
      }
    }
    return null;
  }

  /**
   * 점에 닿을 자리: 점이 가구 밑이면 점에서 가장 가까운 설 수 있는 곳(가장자리 — 같은 거리면 고양이 쪽).
   * 고양이의 자리로 정하지 않는다: 걸으면서 목표가 바뀌면 길을 자꾸 다시 찾아 오락가락한다.
   */
  private reachable(x: number, z: number): { x: number; z: number; under: boolean } | null {
    if (!this.hits(x, z)) return { x, z, under: false };
    for (let r = 0.1; r <= 1.6; r += 0.1) {
      let best: { x: number; z: number } | null = null, bestCat = Infinity;
      for (let k = 0; k < 16; k++) {
        const a = k / 16 * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (this.hits(px, pz)) continue;
        const toCat = Math.hypot(px - this.x, pz - this.z);
        if (toCat < bestCat) { bestCat = toCat; best = { x: px, z: pz }; }
      }
      if (best) return { ...best, under: true };
    }
    return null;
  }

  /** (tx, tz) 쪽으로 한 장만큼. 짧으면 직접 비켜 가고, 막히면 사무실 길찾기로 돌아간다. */
  private go(tx: number, tz: number, speed: number, dt: number, stopAt: number): Go {
    const grid = this.api.grid, w = this.walker;
    const dist = Math.hypot(tx - this.x, tz - this.z);
    if (dist <= stopAt) { this.pace = damp(this.pace, 0, 12, dt); return 'arrived'; }
    if (this.route) {
      if (Math.hypot(this.route.x - tx, this.route.z - tz) > 1.2) this.route = null;
      else {
        w.x = this.x; w.z = this.z; w.speed = speed;
        walkOffice(w, grid, { x: 0, z: 0 }, dt);
        const vx = w.x - this.x, vz = w.z - this.z;
        this.x = w.x; this.z = w.z;
        this.stepped(vx, vz, dt);
        if (!w.path.length && !w.goal) this.route = null;
        return 'moving';
      }
    }
    const step = Math.min(dist - stopAt * 0.5, speed * dt);
    const ux = (tx - this.x) / dist, uz = (tz - this.z) / dist;
    for (const turn of TURNS) {
      const cs = Math.cos(turn), sn = Math.sin(turn);
      const vx = (ux * cs - uz * sn) * step, vz = (ux * sn + uz * cs) * step;
      if (this.hits(this.x + vx, this.z + vz)) continue;
      this.x += vx; this.z += vz;
      this.stepped(vx, vz, dt);
      this.blocked = turn === 0 ? Math.max(0, this.blocked - dt) : this.blocked + dt * 0.6;
      if (this.blocked > 0.6) this.reroute(tx, tz);
      return 'moving';
    }
    this.blocked += dt;
    this.pace = damp(this.pace, 0, 12, dt);
    if (this.blocked > 0.25 && !this.reroute(tx, tz)) return 'blocked';
    return 'moving';
  }

  /** 사무실 길찾기로 길을 낸다. 길이 없으면 false. */
  private reroute(tx: number, tz: number): boolean {
    this.blocked = 0;
    const w = this.walker;
    w.x = this.x; w.z = this.z; w.path = []; w.goal = null;
    const to = sendOfficeWalker(w, this.api.grid, tx, tz);
    this.route = to ? { x: tx, z: tz } : null;
    return !!to;
  }

  /** 움직인 만큼 보는 쪽 · 걷는 빠르기를 정한다. 앞뒤 ↔ 옆은 한쪽이 확실히 클 때만 바꾼다(그림이 깜빡이지 않게). */
  private stepped(vx: number, vz: number, dt: number): void {
    if (dt <= 0) return;
    this.pace = Math.hypot(vx, vz) / dt;
    // 화면에서 본 움직임: 오른쪽(sr) · 카메라 쪽(st).
    const sr = vx * this.cam.rx + vz * this.cam.rz, st = vx * this.cam.tx + vz * this.cam.tz;
    if (Math.abs(sr) > 1e-4) this.left = sr < 0;
    const ax = Math.abs(sr), az = Math.abs(st);
    if (this.view === 'side') { if (az > ax * 1.7) this.view = st > 0 ? 'front' : 'back'; }
    else if (ax > az * 1.7) this.view = 'side';
    else if (az > 1e-4) this.view = st > 0 ? 'front' : 'back';
  }

  /** (x, z) 쪽을 본다(화면의 왼쪽 · 오른쪽). */
  private faceTo(x: number, z: number = this.z): void {
    const s = (x - this.x) * this.cam.rx + (z - this.z) * this.cam.rz;
    if (Math.abs(s) > 0.06) this.left = s < 0;
  }

  /** 점이 찍힌 벽을 본다: 벽이 화면 안쪽이면 등을 보이고(back 장), 옆이면 그쪽을 본다. */
  private faceWall(): void {
    const wall = this.dot.wall;
    if (!wall || this.wallAway()) return;
    const n = wallNormal(wall.side);
    const s = -n.x * this.cam.rx - n.z * this.cam.rz;
    if (Math.abs(s) > 0.2) this.left = s < 0;
  }

  /** 점이 찍힌 벽이 화면 안쪽(카메라에서 먼 쪽)인지 — 그 벽을 보는 고양이는 등을 보인다. */
  private wallAway(): boolean {
    const wall = this.dot.wall;
    if (!wall) return true;
    const n = wallNormal(wall.side);
    return -n.x * this.cam.tx - n.z * this.cam.tz < -0.5;
  }

  private dotDistance(): number { return Math.hypot(this.dot.x - this.x, this.dot.z - this.z); }

  /** 앞발이 닿는 자리와 점 사이. */
  private pawDistance(): number {
    const side = this.left ? -0.3 : 0.3;
    return Math.hypot(this.dot.x - (this.x + this.cam.rx * side), this.dot.z - (this.z + this.cam.rz * side));
  }

  /** 무대의 사람이 서 있는 바닥 높이와 같은 규칙: 뛰는 동안만 떠 있다. */
  private physics(dt: number): void {
    if (this.flying) {
      // 뛰는 중(행동의 jump 단계가 높이를 정한다).
    } else if (this.state === 'leap' && !this.landed) {
      this.vy -= GRAVITY * dt;
      this.hop = Math.max(0, this.hop + this.vy * dt);
    } else if (this.state !== 'pounce') {
      // 가구 위면 그 윗면, 매달렸으면 그 높이, 방석 위면 방석 두께만큼.
      const bed = this.bedSpot();
      const onBed = Math.hypot(this.x - bed.x, this.z - bed.z) < 0.15;
      const base = this.surface ? this.surface.y : this.cling ? this.cling.y : onBed ? BED_TOP : 0;
      this.hop = damp(this.hop, base, 20, dt);
    }
    // 작은 꿈틀(알아챔)이나 착지의 찌그러짐은 0 으로 돌아온다.
    this.squash = damp(this.squash, 0, 9, dt);
  }

  // ─── 그리기 ─────────────────────────────────────────────────────────────────────────────────

  private pick(): CatFrame {
    const a = this.anim, moving = this.pace > 0.15;
    const cycle = <T extends CatFrame>(frames: readonly T[], fps: number): T => frames[Math.floor(a * fps) % frames.length];
    switch (this.state) {
      case 'idle':
        if (this.blinkAt - this.t < 0.14 && this.blinkAt - this.t > 0) return 'blink';
        return cycle(['front0', 'front1', 'front2', 'front3', 'front2', 'front1'] as const, 4);
      case 'wander': case 'toBowl': {
        const run = this.state === 'toBowl';
        if (!moving) return 'front0';
        if (this.view === 'front') return cycle(['walkD0', 'walkD1', 'walkD2', 'walkD3'] as const, run ? 11 : 7);
        if (this.view === 'back') return cycle(['walkU0', 'walkU1', 'walkU2', 'walkU3'] as const, run ? 11 : 7);
        return run ? cycle(['run0', 'run1', 'run2', 'run3'] as const, 11) : cycle(['walk0', 'walk1', 'walk2', 'walk3'] as const, 7);
      }
      case 'groom': return cycle(['groom0', 'groom1', 'groom0', 'groom1', 'groom0', 'groom1', 'groom2', 'groom2', 'groom1'] as const, 3.5);
      case 'stretch': return this.t < 1.2 ? 'stretch0' : 'stretch1';
      case 'yawn': return this.t < 1 ? 'yawn' : 'blink';
      case 'sleep': return cycle(['loaf0', 'loaf1'] as const, 0.8);
      case 'notice': return this.dot.wall && this.wallAway() ? 'back0' : 'sitWide';
      case 'stalk': return moving ? cycle(['stalk0', 'stalk1'] as const, 3.2) : 'stalk0';
      case 'wiggle': return cycle(['wiggle0', 'wiggle1'] as const, 9);
      case 'pounce': {
        if (this.landed) return 'pounce2';
        const u = this.t / Math.max(this.dur, 1e-3);
        return u < 0.2 ? 'pounce0' : 'pounce1';
      }
      case 'chase':
        if (!moving) return 'sitWide';
        return cycle(['run0', 'run1', 'run2', 'run3'] as const, 8 + this.pace * 1.2);
      case 'bat': return cycle(['batUp', 'batSlap'] as const, 5);
      case 'wall': {
        if (moving) {
          if (this.view === 'back') return cycle(['walkU0', 'walkU1', 'walkU2', 'walkU3'] as const, 11);
          if (this.view === 'front') return cycle(['walkD0', 'walkD1', 'walkD2', 'walkD3'] as const, 11);
          return cycle(['run0', 'run1', 'run2', 'run3'] as const, 11);
        }
        return this.wallAway() ? 'back0' : 'sitWide';
      }
      case 'leap': {
        const away = this.wallAway();
        if (this.landed) return away ? 'back1' : 'sitWide';
        return away ? 'reachBack' : 'reach';
      }
      case 'watch': {
        if (this.dot.wall && this.wallAway()) return cycle(['back0', 'back1'] as const, 2.2);
        return cycle(['sit', 'sitWide', 'sit', 'sit'] as const, 1.5);
      }
      case 'search': return this.t < 0.6 ? 'wide' : 'sit';
      case 'pet': return cycle(['purr0', 'purr1', 'purr0', 'purr1', 'happy0'] as const, 2.5);
      case 'eat': return cycle(['eat0', 'eat1'] as const, 4);
      case 'happy': return cycle(['happy0', 'happy1'] as const, 3);
      case 'act': return this.pickAct(cycle, moving);
    }
  }

  private pickAct(cycle: <T extends CatFrame>(frames: readonly T[], fps: number) => T, moving: boolean): CatFrame {
    const step = this.plan[0];
    if (!step) return this.surface ? 'sit' : 'front0';
    switch (step.k) {
      case 'walk': case 'top': case 'approach': {
        if (!moving) return step.k === 'walk' ? 'front0' : 'sit';
        const fps = step.k === 'walk' && step.speed > 2 ? 11 : 7;
        if (this.view === 'front') return cycle(['walkD0', 'walkD1', 'walkD2', 'walkD3'] as const, fps);
        if (this.view === 'back') return cycle(['walkU0', 'walkU1', 'walkU2', 'walkU3'] as const, fps);
        return fps > 7 ? cycle(['run0', 'run1', 'run2', 'run3'] as const, fps) : cycle(['walk0', 'walk1', 'walk2', 'walk3'] as const, fps);
      }
      case 'jump':
        if (step.cling && this.flying) return this.clingFrame(step.cling);
        if (this.stepT < JUMP_CROUCH) return this.cling ? this.clingFrame(this.cling) : 'pounce0';
        return this.flying ? 'pounce1' : 'pounce2';
      case 'wait': return this.cling ? this.clingFrame(this.cling) : 'sit';
      case 'swat': return cycle(['batUp', 'batSlap'] as const, 5);
      case 'push':
        if (this.stepT < 0.25) return 'sitWide';
        if (this.stepT < 0.5) return 'batUp';
        if (this.stepT < 0.8) return 'batSlap';
        return 'sitWide';
      case 'pose':
        switch (step.pose) {
          case 'groom': return cycle(['groom0', 'groom1', 'groom0', 'groom1', 'groom2', 'groom2', 'groom1'] as const, 3.5);
          case 'loaf': return cycle(['loaf0', 'loaf1'] as const, 0.8);
          case 'look': return cycle(['sitWide', 'sit', 'sit', 'front0', 'front1', 'sitWide'] as const, 1.4);
          default:
            if (this.blinkAt - this.t < 0.14 && this.blinkAt - this.t > 0) return 'blink';
            return cycle(['front0', 'front1', 'front2', 'front3', 'front2', 'front1'] as const, 4);
        }
    }
  }

  /** 옆면에 매달린 모습: 가구가 화면 안쪽이면 등을, 옆이면 옆모습을 보인다. nx, nz 는 가구 바깥쪽(고양이 쪽). */
  private clingFrame(side: { nx: number; nz: number }): CatFrame {
    const into = -side.nx * this.cam.tx - side.nz * this.cam.tz;
    if (into < -0.4) return 'reachBack';
    const s = -side.nx * this.cam.rx - side.nz * this.cam.rz;
    if (Math.abs(s) > 0.2) this.left = s < 0;
    return 'reach';
  }

  private drawCat(dt: number): void {
    const frame = this.pick();
    // 찾는 중(search)엔 좌우를 번갈아 본다.
    if (this.state === 'search' && this.t > 0.6) this.left = Math.floor(this.t / 0.6) % 2 === 0;
    this.body.setMap(this.art.frame(frame, this.left));
    // 찌그러짐: squash < 0 은 위로 늘어남(뛰기 직전 · 알아챔), > 0 은 납작(착지).
    let sx = 1, sy = 1;
    if (!this.api.reduce) {
      const s = this.squash;
      sx = 1 + s * 0.12; sy = 1 - s * 0.12;
      if (this.state === 'pet' || this.state === 'happy') { const b = Math.sin(this.anim * 9) * 0.025; sx += b; sy -= b; }
      if (this.state === 'sleep') sy += Math.sin(this.anim * Math.PI * 1.6) * 0.012;
    }
    this.body.setSize(sx, sy);
    this.body.mesh.position.set(this.x, this.hop, this.z);
    const { rx, rz, tx, tz } = this.cam;
    if (this.keyLight) {
      this.keyAt.x = damp(this.keyAt.x, this.x, 2.5, dt); this.keyAt.z = damp(this.keyAt.z, this.z, 2.5, dt);
      // 카메라 쪽 왼편 위에서 비춘다. 형광등이 켜져 있으면 끈다 — 불이 켜진 사무실은 어디나 고르게 밝아야 한다(고양이 둘레만 밝아지지 않게).
      const lit = this.api.world.lightsOn ? Math.min(1, this.api.world.lightLevel) : 0;
      this.keyLight.position.set(this.keyAt.x - rx * 0.7 + tx * 1.7, 3.6 + this.hop, this.keyAt.z - rz * 0.7 + tz * 1.7);
      this.keyLight.target.position.set(this.keyAt.x, 0.25 + this.hop, this.keyAt.z);
      this.keyLight.intensity = 12 * (1 - lit);
      if (this.lamp) this.lamp.intensity = 2.4 * (1 - lit);
    }
    const ground = this.groundUnder();
    const lift = Math.min(0.7, Math.max(0, this.hop - ground) * 0.6);
    this.shadow.position.set(this.x + tx * 0.02, ground + 0.012, this.z + tz * 0.02);
    this.shadow.scale.set(0.62 * (1 - lift), 0.26 * (1 - lift), 1);
    (this.shadow.material as MeshBasicMaterial).opacity = 0.3 * (1 - lift);
    // 머리 위 아이콘.
    const now = this.api.time;
    this.icon.visible = now < this.iconUntil;
    if (this.icon.visible) {
      const age = 1 - (this.iconUntil - now);
      const bounce = this.api.reduce ? 0 : Math.max(0, 0.08 * Math.sin(Math.min(1, age * 4) * Math.PI));
      const side = this.left ? -0.08 : 0.08;
      this.icon.position.set(this.x + rx * side, this.hop + 0.92 + bounce, this.z + rz * side);
    }
  }

  private showIcon(name: CatEmote, seconds: number): void {
    const map = this.art.emote(name);
    this.iconMaterial.map = map; this.iconMaterial.needsUpdate = true;
    const image = map.image as { width: number; height: number };
    this.icon.scale.set(image.width / 32 * 1.25, image.height / 32 * 1.25, 1);
    this.iconUntil = this.api.time + seconds;
  }

  /** 떠오르는 작은 그림(하트 · z · 음표 · 반짝). dx 는 머리 옆으로 비킨 정도, life 는 떠 있는 시간(초). */
  private puff(name: CatEmote, dx: number, life: number): void {
    if (this.api.reduce && this.puffs.length >= 2) return;
    if (this.puffs.length >= 8) { const old = this.puffs.shift()!; old.sprite.removeFromParent(); old.material.dispose(); }
    const map = this.art.emote(name), image = map.image as { width: number; height: number };
    const material = new SpriteMaterial({ map, depthTest: false, transparent: true });
    const sprite = new Sprite(material);
    sprite.renderOrder = 1002;
    sprite.scale.set(image.width / 32, image.height / 32, 1);
    const side = this.left ? -1 : 1, { rx, rz } = this.cam, drift = (name === 'z' ? 0.18 : 0.06) * side;
    const base = this.state === 'sleep' ? 0.5 : 0.82;
    const puff: Puff = {
      sprite, material, t: 0, life: name === 'z' ? life * 3 : life * 1.6, vx: drift * rx, vz: drift * rz, vy: name === 'spark' ? 0.25 : 0.4,
      x: this.x + dx * side * rx, y: this.hop + base + (name === 'spark' ? -0.3 : 0), z: this.z + dx * side * rz, wob: Math.random() * 6,
    };
    this.api.fx.add(sprite);
    this.puffs.push(puff);
  }

  private drawPuffs(dt: number): void {
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const puff = this.puffs[i];
      puff.t += dt;
      if (puff.t >= puff.life) { puff.sprite.removeFromParent(); puff.material.dispose(); this.puffs.splice(i, 1); continue; }
      const u = puff.t / puff.life;
      const wob = this.api.reduce ? 0 : Math.sin(puff.t * 5 + puff.wob) * 0.05;
      puff.sprite.position.set(puff.x + puff.vx * puff.t + wob * this.cam.rx, puff.y + puff.vy * puff.t, puff.z + puff.vz * puff.t + wob * this.cam.rz);
      puff.material.opacity = u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3;
    }
  }

  // ─── 말풍선(사람의 것과 같은 모양 — 무대에는 고양이용 말풍선이 없어 직접 단다) ────────────────────────

  private say(text: string, seconds: number): void {
    if (!this.bubble) {
      const host = document.querySelector('.lab-view .lab-bubbles');
      if (!host) return;
      this.bubble = document.createElement('div');
      this.bubble.className = 'lab-bubble';
      host.appendChild(this.bubble);
    }
    this.bubble.textContent = text;
    this.bubbleUntil = this.api.time + seconds;
  }

  private drawBubble(): void {
    const bubble = this.bubble;
    if (!bubble) return;
    const at = this.api.time < this.bubbleUntil ? this.api.project(this.x, this.hop + 0.95, this.z) : null;
    if (!at) { bubble.style.display = 'none'; return; }
    bubble.style.display = '';
    bubble.style.transform = `translate(${Math.round(at.sx)}px, ${Math.round(at.sy)}px) translate(-50%, -100%)`;
  }

  /** 마우스가 고양이 위에 있는지(화면에서 잰다). */
  private underPointer(pointer: LabPointer): boolean {
    const mid = this.api.project(this.x, this.hop + 0.3, this.z), top = this.api.project(this.x, this.hop + 0.72, this.z);
    if (!mid || !top) return false;
    const radius = Math.max(16, Math.abs(mid.sy - top.sy) * 1.25);
    return Math.hypot(pointer.sx - mid.sx, pointer.sy - mid.sy) < radius;
  }

  /** 나와 가까운, 둘레가 막혀 아늑한 칸(방석 자리). */
  private cozySpot(): { x: number; z: number } {
    const api = this.api, grid = api.grid, me = api.me.walker;
    let best: { x: number; z: number } | null = null, bestScore = -Infinity;
    for (let cz = grid.z0; cz < grid.z0 + grid.d; cz++) for (let cx = grid.x0; cx < grid.x0 + grid.w; cx++) {
      const x = cx + 0.5, z = cz + 0.5;
      const d = Math.hypot(x - me.x, z - me.z);
      if (d > 6 || d < 1.5 || officeHits(grid, x, z, 0.4) || officeHits(grid, x + this.cam.tx * BED_FRONT, z + this.cam.tz * BED_FRONT)) continue;
      let walls = 0;
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) if (officeHits(grid, x + ox * 0.75, z + oz * 0.75, 0.2)) walls++;
      // 화면 아래쪽(카메라 쪽) 벽에 붙으면 가려지므로 화면 안쪽 벽 쪽을 조금 더 좋아한다.
      const score = walls - d * 0.35 + (officeHits(grid, x - this.cam.tx * 0.75, z - this.cam.tz * 0.75, 0.2) ? 0.6 : 0);
      if (score > bestScore) { bestScore = score; best = { x, z }; }
    }
    return best ?? this.freeNear(me.x - 1.5, me.z - 0.5) ?? { x: me.x, z: me.z };
  }
}

export function createCatMode(): LabMode { return new CatMode(); }
