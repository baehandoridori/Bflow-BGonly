/**
 * 고양이 놀이의 책상 소품 — 실험실에만 있는 작은 도트 물건(머그컵 · 펜꽂이 · 서류 · 작은 화분 · 고무 오리 · 귤).
 *
 * 사무실의 또렷한 책상 소품은 실험실 무대가 그리지 않으므로, 고양이가 툭툭 치고 떨어뜨릴 물건을 여기서 책상 윗면에 따로 놓는다
 * (배치 파일에도 서버에도 쓰지 않는다 — 놀이를 바꾸면 사라진다). 떨어진 물건은 바닥에서 반짝이고, 가까이에서 F(또는 누르기)로
 * 주우면 머리 위로 들었다가 제자리(책상)에 돌아간다.
 */
import { Sprite, SpriteMaterial } from 'three';
import type { DataTexture } from 'three';
import { officePixelTexture } from '../../../office/render/officeTexture.ts';
import type { LabSprite } from '../../stage/labLit.ts';
import type { LabApi } from '../../stage/labTypes.ts';
import { officePropPoint } from '../../../office/domain/officeFurniture.ts';
import { CAT_THING_HOMES, catPerchClamp, catPerchHas } from './catPerches.ts';
import type { CatPerch } from './catPerches.ts';
import type { CatPixels } from './catPixels.ts';

export type CatThingKind = 'mug' | 'pens' | 'papers' | 'plant' | 'duck' | 'tangerine';

interface ThingArt { name: string; /** 목적격 조사가 붙은 이름. */ object: string; lines: readonly string[]; ink: Readonly<Record<string, number>>; /** 바닥에 떨어져 쓰러졌을 때의 기울기(라디안). */ tip: number }

const ARTS: Readonly<Record<CatThingKind, ThingArt>> = {
  mug: {
    name: '머그컵', object: '머그컵을', tip: Math.PI / 2,
    lines: [
      '.KKKKKK...',
      '.KcccccK..',
      '.KwwwwwKK.',
      '.KrrrrrK.K',
      '.KwwwwwK.K',
      '.KwwwwwKK.',
      '.KwwwwwK..',
      '..KKKKK...',
    ],
    ink: { K: 0x3a3040, c: 0x6b4226, w: 0xf4f1ea, r: 0xe0675a },
  },
  pens: {
    name: '펜꽂이', object: '펜꽂이를', tip: -Math.PI / 2,
    lines: [
      '.b...r..',
      '.b..yr..',
      '.b..y.g.',
      'KKKKKKKK',
      'KmMmmmmK',
      'KmMmmmmK',
      'KmmmmmmK',
      'KmmmmmmK',
      'KmmmmmmK',
      '.KKKKKK.',
    ],
    ink: { K: 0x2e3040, m: 0x9aa0ad, M: 0xc9ced8, b: 0x3f6fd0, r: 0xd8443c, y: 0xf2c84a, g: 0x4fae5b },
  },
  papers: {
    name: '서류', object: '서류를', tip: 0.12,
    lines: [
      '.KKKKKKKKKK.',
      'KppppppnnppK',
      'KqqqqqqqqqqK',
      'KppppppppppK',
      'KqqqqqqqqqqK',
      '.KKKKKKKKKK.',
    ],
    ink: { K: 0x4a4650, p: 0xf6f3ec, q: 0xd9d3c6, n: 0xffd75e },
  },
  plant: {
    name: '작은 화분', object: '작은 화분을', tip: Math.PI / 2,
    lines: [
      '...g.g...',
      '..ggGgg..',
      '.gGgggGg.',
      '..gGgGg..',
      '...ggg...',
      '.KKKKKKK.',
      '.KtttttK.',
      '..KtttK..',
      '..KtttK..',
      '..KKKKK..',
    ],
    ink: { K: 0x4a2c20, g: 0x5cbf68, G: 0x2f7d3e, t: 0xc4683f },
  },
  duck: {
    name: '고무 오리', object: '고무 오리를', tip: 0.35,
    lines: [
      '...KKK....',
      '..KyyyK...',
      '..KyeyKK..',
      '..KyyyooK.',
      '.KKyyyKK..',
      'KyyyyyyyK.',
      'KyyyyyyyK.',
      '.KyyyyyK..',
      '..KKKKK...',
    ],
    ink: { K: 0x5a4020, y: 0xffd84a, e: 0x2a2030, o: 0xf08a2a },
  },
  tangerine: {
    name: '귤', object: '귤을', tip: 0,
    lines: [
      '...lL..',
      '.KKKKK.',
      'KoooooK',
      'KoOoooK',
      'KoooooK',
      '.KoooK.',
      '..KKK..',
    ],
    ink: { K: 0x7a3a10, o: 0xf2902a, O: 0xffc070, l: 0x4fae5b, L: 0x6b4a36 },
  },
};

const KINDS = Object.keys(ARTS) as CatThingKind[];

function thingPixels(art: ThingArt): CatPixels {
  const h = art.lines.length, w = art.lines[0].length, data = new Uint8ClampedArray(w * h * 4);
  art.lines.forEach((line, y) => {
    for (let x = 0; x < w; x++) {
      const hex = art.ink[line[x]];
      if (hex === undefined) continue;
      const i = (y * w + x) * 4;
      data[i] = (hex >> 16) & 255; data[i + 1] = (hex >> 8) & 255; data[i + 2] = hex & 255; data[i + 3] = 255;
    }
  });
  return { w, h, data };
}

/** 책상 윗면 위 소품 자리(템플릿 좌표 — 모니터(뒤쪽 가운데)와 키보드 · 마우스(앞 가운데)를 비킨 곳). */
const DESK_SPOTS: ReadonlyArray<readonly [number, number]> = [[-0.74, 0.26], [0.76, 0.3], [-0.5, 0.36], [0.8, -0.12], [-0.8, -0.16]];
const SMALL_SPOTS: ReadonlyArray<readonly [number, number]> = [[0.18, 0.12], [-0.2, -0.1]];

export type CatThingMode = 'rest' | 'slide' | 'fall' | 'floor' | 'carry' | 'return';

export interface CatThing {
  readonly id: number;
  readonly kind: CatThingKind;
  readonly name: string;
  readonly object: string;
  readonly sprite: LabSprite;
  /** 그림의 크기(칸). */
  readonly w: number;
  readonly h: number;
  readonly home: { x: number; z: number; perch: CatPerch };
  /** 올라 있는 윗면(바닥 · 공중이면 null). */
  perch: CatPerch | null;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  mode: CatThingMode;
  t: number;
  dur: number;
  roll: number;
  spin: number;
  bounces: number;
  from: { x: number; y: number; z: number };
  to: { x: number; y: number; z: number };
  /** 밀려서 가장자리 밖으로 나가는 쪽(미끄러지다 떨어진다). */
  off: { nx: number; nz: number } | null;
  marker: Sprite | null;
}

const GRAVITY = 14;

/** 0~1 의 같은 순서 난수(같은 배치면 같은 자리에 같은 물건). */
function seeded(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export class CatThings {
  readonly all: CatThing[] = [];
  private readonly textures = new Map<CatThingKind, { map: DataTexture; w: number; h: number }>();
  private readonly markerMaterial: SpriteMaterial;
  private readonly api: LabApi;

  /** perches 가운데 소품을 얹는 윗면에, 나(me)와 가까운 것부터 max 개까지 놓는다. */
  constructor(api: LabApi, perches: readonly CatPerch[], spark: DataTexture, max = 28) {
    this.api = api;
    for (const kind of KINDS) {
      const px = thingPixels(ARTS[kind]);
      this.textures.set(kind, { map: officePixelTexture(px), w: px.w / 32, h: px.h / 32 });
    }
    this.markerMaterial = new SpriteMaterial({ map: spark, depthTest: false, transparent: true });
    const me = api.me.walker, props = api.layout.props;
    const homes = perches.filter((perch) => perch.top && CAT_THING_HOMES[perch.kind])
      .sort((a, b) => Math.hypot((a.x0 + a.x1) / 2 - me.x, (a.z0 + a.z1) / 2 - me.z) - Math.hypot((b.x0 + b.x1) / 2 - me.x, (b.z0 + b.z1) / 2 - me.z));
    let id = 0;
    for (const perch of homes) {
      const prop = props[perch.prop];
      if (!prop) continue;
      const rand = seeded(perch.prop + 7);
      const spots = perch.kind === 'desk' || perch.kind === 'meetingtable' ? DESK_SPOTS : SMALL_SPOTS;
      const count = perch.kind === 'desk' ? 2 + Math.floor(rand() * 2) : Math.max(1, Math.round(CAT_THING_HOMES[perch.kind] * rand()));
      const order = spots.map((spot, i) => ({ spot, key: rand() + i * 0.01 })).sort((a, b) => a.key - b.key).slice(0, Math.min(count, spots.length));
      for (const { spot } of order) {
        if (this.all.length >= max) return;
        const at = officePropPoint(prop, spot[0], spot[1]);
        if (!at) continue;
        const kind = KINDS[Math.floor(rand() * KINDS.length)];
        const place = catPerchClamp(perch, at.x, at.z, 0.12);
        this.all.push(this.make(id++, kind, { x: place.x, z: place.z, perch }));
      }
    }
  }

  private make(id: number, kind: CatThingKind, home: { x: number; z: number; perch: CatPerch }): CatThing {
    const art = ARTS[kind], texture = this.textures.get(kind)!;
    const sprite = this.api.sprite(texture.map, texture.w, texture.h);
    sprite.mesh.position.set(home.x, home.perch.y, home.z);
    this.api.fx.add(sprite.mesh);
    return {
      id, kind, name: art.name, object: art.object, sprite, w: texture.w, h: texture.h, home, perch: home.perch,
      x: home.x, y: home.perch.y, z: home.z, vx: 0, vy: 0, vz: 0, mode: 'rest', t: 0, dur: 0, roll: 0, spin: 0, bounces: 0,
      from: { x: home.x, y: home.perch.y, z: home.z }, to: { x: home.x, y: home.perch.y, z: home.z }, off: null, marker: null,
    };
  }

  /** 이 윗면 위에 가만히 놓인 물건. */
  onPerch(perch: CatPerch): CatThing[] { return this.all.filter((thing) => thing.mode === 'rest' && thing.perch === perch); }

  /** 바닥에 떨어진 물건. */
  get fallen(): CatThing[] { return this.all.filter((thing) => thing.mode === 'floor'); }

  /** 툭 친다: 윗면 안에서 (x, z) 쪽으로 미끄러진다. */
  nudge(thing: CatThing, x: number, z: number): void {
    if (thing.mode !== 'rest' || !thing.perch) return;
    const to = catPerchClamp(thing.perch, x, z, Math.max(thing.w / 2, 0.08));
    thing.mode = 'slide'; thing.t = 0; thing.dur = 0.22; thing.off = null;
    thing.from = { x: thing.x, y: thing.y, z: thing.z }; thing.to = { x: to.x, y: thing.y, z: to.z };
  }

  /** 가장자리 밖으로 민다(nx, nz 쪽 — 가장자리를 지나면 떨어진다). */
  shove(thing: CatThing, nx: number, nz: number): void {
    if (thing.mode !== 'rest' || !thing.perch) return;
    const perch = thing.perch;
    // 가장자리까지 + 조금 더.
    const reach = nx > 0 ? perch.x1 - thing.x : nx < 0 ? thing.x - perch.x0 : nz > 0 ? perch.z1 - thing.z : thing.z - perch.z0;
    const d = Math.max(0.05, reach) + 0.12;
    thing.mode = 'slide'; thing.t = 0; thing.dur = 0.18 + d * 0.5; thing.off = { nx, nz };
    thing.from = { x: thing.x, y: thing.y, z: thing.z }; thing.to = { x: thing.x + nx * d, y: thing.y, z: thing.z + nz * d };
  }

  /** (x, z) 에서 reach 안의 떨어진 물건 가운데 가장 가까운 것. */
  fallenNear(x: number, z: number, reach: number): CatThing | null {
    let best: CatThing | null = null, bestD = reach;
    for (const thing of this.all) {
      if (thing.mode !== 'floor') continue;
      const d = Math.hypot(thing.x - x, thing.z - z);
      if (d <= bestD) { bestD = d; best = thing; }
    }
    return best;
  }

  /** 줍는다: 머리 위로 잠깐 들었다가 제자리로 돌아간다. */
  pickUp(thing: CatThing): void {
    if (thing.mode !== 'floor') return;
    thing.mode = 'carry'; thing.t = 0; thing.dur = 0.45; thing.roll = 0; thing.spin = 0;
    this.setMarker(thing, false);
  }

  /** 바로 제자리로(줍지 않고 — '다 올려놓기'). */
  sendHome(thing: CatThing): void {
    if (thing.mode !== 'floor') return;
    this.setMarker(thing, false);
    thing.mode = 'return'; thing.t = 0; thing.dur = 0.6; thing.roll = 0;
    thing.from = { x: thing.x, y: thing.y, z: thing.z };
    thing.to = { x: thing.home.x, y: thing.home.perch.y, z: thing.home.z };
  }

  update(dt: number): void {
    const api = this.api, me = api.me.walker;
    for (const thing of this.all) {
      thing.t += dt;
      switch (thing.mode) {
        case 'slide': {
          const u = Math.min(1, thing.t / thing.dur), e = 1 - (1 - u) ** 2;
          thing.x = thing.from.x + (thing.to.x - thing.from.x) * e; thing.z = thing.from.z + (thing.to.z - thing.from.z) * e;
          // 툭 칠 때는 살짝 들썩인다.
          thing.y = thing.from.y + (thing.off ? 0 : Math.sin(u * Math.PI) * 0.035);
          if (thing.off && thing.perch && !catPerchHas(thing.perch, thing.x, thing.z, -0.01)) {
            thing.mode = 'fall'; thing.t = 0; thing.perch = null; thing.bounces = 0;
            thing.vx = thing.off.nx * 1.15; thing.vz = thing.off.nz * 1.15; thing.vy = 0.5;
            thing.spin = (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 4);
          } else if (u >= 1) {
            if (thing.off) {
              // 가장자리 끝에 걸렸다 — 조금 더 민다.
              thing.from = { x: thing.x, y: thing.y, z: thing.z }; thing.t = 0; thing.dur = 0.12;
              thing.to = { x: thing.x + thing.off.nx * 0.1, y: thing.y, z: thing.z + thing.off.nz * 0.1 };
            } else thing.mode = 'rest';
          }
          break;
        }
        case 'fall': {
          thing.vy -= GRAVITY * dt;
          thing.x += thing.vx * dt; thing.z += thing.vz * dt; thing.y += thing.vy * dt;
          thing.roll += thing.spin * dt;
          if (thing.y <= 0) {
            thing.y = 0;
            if (thing.bounces === 0 && Math.abs(thing.vy) > 1) {
              thing.bounces = 1; thing.vy = -thing.vy * 0.32; thing.vx *= 0.45; thing.vz *= 0.45; thing.spin *= 0.4;
            } else {
              thing.mode = 'floor'; thing.t = 0;
              const art = ARTS[thing.kind];
              thing.roll = art.tip === 0 ? thing.roll : (thing.roll >= 0 ? 1 : -1) * art.tip;
              thing.vx = thing.vz = thing.vy = 0;
              this.setMarker(thing, true);
            }
          }
          break;
        }
        case 'carry': {
          // 사람 그림(2칸 높이)의 머리 위로 든다.
          thing.x = me.x; thing.z = me.z; thing.y = 1.78 + Math.sin(Math.min(1, thing.t / 0.2) * Math.PI / 2) * 0.24;
          if (thing.t >= thing.dur) {
            thing.mode = 'return'; thing.t = 0; thing.dur = 0.6;
            thing.from = { x: thing.x, y: thing.y, z: thing.z };
            thing.to = { x: thing.home.x, y: thing.home.perch.y, z: thing.home.z };
          }
          break;
        }
        case 'return': {
          const u = Math.min(1, thing.t / thing.dur);
          thing.x = thing.from.x + (thing.to.x - thing.from.x) * u; thing.z = thing.from.z + (thing.to.z - thing.from.z) * u;
          thing.y = thing.from.y + (thing.to.y - thing.from.y) * u + Math.sin(u * Math.PI) * 0.45;
          thing.roll = 0;
          if (u >= 1) { thing.mode = 'rest'; thing.perch = thing.home.perch; thing.y = thing.home.perch.y; }
          break;
        }
        default: break;
      }
      this.place(thing);
    }
  }

  private place(thing: CatThing): void {
    // 쓰러진 물건은 돌린 그림의 아래 끝이 바닥에 닿게 올린다(그림은 가운데를 축으로 돈다).
    const s = Math.abs(Math.sin(thing.roll)), c = Math.abs(Math.cos(thing.roll));
    const lift = thing.mode === 'floor' || thing.mode === 'fall' ? (s * thing.w + c * thing.h) / 2 - thing.h / 2 : 0;
    thing.sprite.mesh.position.set(thing.x, thing.y + lift, thing.z);
    thing.sprite.setRoll(thing.roll);
    if (thing.marker) {
      const bob = this.api.reduce ? 0 : Math.sin(this.api.time * 4 + thing.id) * 0.04;
      thing.marker.position.set(thing.x, thing.y + Math.max(thing.w, thing.h) + 0.34 + bob, thing.z);
      thing.marker.material.opacity = this.api.reduce ? 1 : 0.65 + 0.35 * Math.sin(this.api.time * 6 + thing.id);
    }
  }

  private setMarker(thing: CatThing, on: boolean): void {
    if (on && !thing.marker) {
      const marker = new Sprite(this.markerMaterial.clone());
      marker.scale.set(0.24, 0.24, 1);
      marker.renderOrder = 1003;
      this.api.fx.add(marker);
      thing.marker = marker;
    }
    if (!on && thing.marker) { thing.marker.removeFromParent(); thing.marker.material.dispose(); thing.marker = null; }
  }

  dispose(): void {
    for (const thing of this.all) {
      this.setMarker(thing, false);
      thing.sprite.mesh.removeFromParent();
      thing.sprite.dispose();
    }
    this.all.length = 0;
    for (const texture of this.textures.values()) texture.map.dispose();
    this.textures.clear();
    this.markerMaterial.dispose();
  }
}
