/**
 * 테라스 모형 둘레의 동네 — 줌을 가장 멀리 뺐을 때 모형 옆 · 아래의 빈 안개를 길과 낮은 건물로 채운다.
 *
 * 블록(보도 한 판 + 건물 두세 채 · 가끔 작은 공원 · 주차장)이 바둑판으로 깔리고, 모형(골목 · 우리 건물 · 이웃)의 자리는 비운다.
 * 옆 블록 줄은 테라스 앞 골목의 선에서 시작해 길이 모형 밖으로 이어져 보이게 한다.
 * 지평선 위는 먼 풍경(terraceView)이 맡는다. 입체 시안은 첫 블록만 원경의 밑동과 겹쳐 보인다. 지평선 근처와 둘레의 끝은
 * 도트로 녹아 안개에 이어진다. 상자 하나하나가 아니라 세 묶음(벽 · 지붕과 소품 · 땅)으로 그린다.
 * 빛은 골목과 같은 테라스의 빛(해 · 달 방향, 구름 그림자, 안개)을 쓰고, 밤에는 창 몇 개에 불이 켜진다.
 * 그림자 지도에는 넣지 않는다(모형 밖이라 그림자 지도의 틀을 넓히지 않게).
 */
import { Box3, BoxGeometry, Frustum, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Vector4 } from 'three';
import type { PerspectiveCamera, WebGLProgramParametersWithUniforms } from 'three';
import { officeColor } from './officeColor.ts';
import { STREET_Y } from './TerraceStreet.ts';
import { litTerrace } from './terraceLight.ts';
import type { TerraceLightUniforms } from './terraceLight.ts';
import type { TerraceTone } from './terraceSky.js';
import { MIDDLE_PROPS, MIDDLE_PROP_VERTEX, MIDDLE_STREET, MIDDLE_VERTEX, middleAnchors, middleProjection, middleRoof, middleWindows } from './TerraceMiddle.ts';
import type { CarpetPiece as Piece } from './TerraceMiddle.ts';
import { terraceDepthEnabled } from './terraceVariant.ts';

/** 한 층의 높이(골목 건물과 같다). */
const FLOOR = -STREET_Y / 2;
/** 모형의 테두리에서 동네가 뻗는 거리. 바깥 40% 는 도트로 녹는다. */
const REACH = 110;
/** 블록 사이 길의 폭. */
const STREET = 3.4;
const WALLS = ['#c9b9a4', '#c7c3bc', '#d8c9a8', '#cdb48e', '#b9a48c', '#a2584a', '#8d6b5c', '#e2d8c4', '#9aa3ad', '#6f7a86', '#c4b6a0', '#d6cdbd', '#b07a5e', '#5a6070'];
// 옥상: 초록 방수 도장이 가장 흔하고, 잿빛 · 녹슨 갈색 · 파란 기와가 섞인다.
const ROOFS = ['#5f9a6a', '#5f9a6a', '#6ea377', '#5c8f64', '#a7a69f', '#8f8d86', '#9a5f48', '#5a86a8', '#b9b4a8'];
const CARS = ['#d9dde2', '#3a4a6a', '#b03a3a', '#e8e4da', '#2f3136', '#8a9099'];
const SIDEWALK = '#aaa59b';
const GROUND = '#55585f';

const CARPET_GLSL = `uniform vec4 cpLook;
uniform vec4 cpRect;
uniform vec4 cpLower;
vec3 cpGlow=vec3(0.);
float cpHash(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
float cpOut(){vec2 d=max(max(cpRect.xy-tlW.xz,tlW.xz-cpRect.zw),0.);return length(d);}
#ifdef CP_MIDDLE
varying float midFade;
uniform float cpHeight;
#endif
float cpHaze(){
 float endY=cpLook.y;
 #ifdef CP_MIDDLE
 if(midFade>=0.)endY+=cpHeight*.12;
 #endif
 return .55*(1.-.6*min(tlFog.a,1.))*smoothstep(cpLook.y-cpLook.z*7.,endY,gl_FragCoord.y);
}
// 둘레의 끝과 먼 풍경의 지평선 근처는 4×4 차례로 점을 버려 안개 · 풍경에 녹인다.
void cpCut(){
 float visible=1.-smoothstep(cpLook.y-cpLook.z,cpLook.y,gl_FragCoord.y);
 #ifdef CP_MIDDLE
 if(midFade>=0.)visible=midFade;
 #endif
 float f=(1.-smoothstep(cpLook.w*.6,cpLook.w,cpOut()))*visible;
 if(tlBayer(gl_FragCoord.xy)>=f)discard;
}
`;

// 벽의 창: 세계 좌표의 층 · 칸으로 나눠 유리를 칠하고(1층은 넓은 가게 유리), 밤에는 몇 개에 불을 켠다.
const WINDOWS = `
void cpWindows(inout vec3 c){
 vec3 n=normalize(tlN);
 if(abs(n.y)>.5)return;
 float s=(abs(n.x)>.5?tlW.z:tlW.x)/1.15,fy=(tlW.y-(${STREET_Y.toFixed(3)}))/${FLOOR.toFixed(3)};
 float fl=floor(fy),ry=fract(fy),cx=floor(s),rx=fract(s);
 bool shop=fl<.5;
 bool win=shop?(ry>.12&&ry<.66&&rx>.06&&rx<.94):(ry>.36&&ry<.76&&rx>.24&&rx<.7);
 if(!win)return;
 float h=cpHash(vec3(cx,fl,n.x*3.+n.z*5.));
 c=mix(c,vec3(.3,.36,.44)+c*.14,shop?.6:.7);
 float on=step(h,(shop?.6:.38)*cpLook.x)*(1.-.5*smoothstep(0.,cpLook.w,cpOut()));
 cpGlow=on*(h<.1*cpLook.x?vec3(.62,.78,.95):vec3(1.,.78,.45))*(.5+.32*fract(h*7.13));
}
`;

export type CarpetRect = { x0: number; x1: number; z0: number; z1: number };

function mixHex(a: string, b: string, t: number): string {
  const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return '#' + [0, 1, 2].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t).toString(16).padStart(2, '0')).join('');
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** [a, b] 를 블록과 길로 나눈다. dir 이 -1 이면 a 에서 작아지는 쪽으로. */
function blocks(a: number, b: number, rnd: () => number, out: [number, number][]): void {
  const dir = b >= a ? 1 : -1;
  let p = a;
  while ((b - p) * dir > 8) {
    let w = 12 + rnd() * 9;
    if ((b - p) * dir - w < 10) w = (b - p) * dir;
    out.push(dir > 0 ? [p, p + w] : [p - w, p]);
    p += dir * (w + STREET + (rnd() < 0.22 ? 1.6 : 0));
  }
}

// place에서 만든 순서대로 한 블록의 벽·소품·등은 각각 연속된 구간이다.
// 보이는 블록이 바뀔 때만 그 구간들을 순서대로 당겨 쓴다. 정지 시에는 복사도 GPU 전송도 없다.
type Block = { box: Box3; starts: number[]; visible: boolean };
type Strip = {
  attr: InstancedBufferAttribute;
  source: Float32Array;
  spans: Float32Array[];
  upload: { start: number; count: number };
};
type Batch = { mesh: InstancedMesh; strips: Strip[] };

function makeBatch(mesh: InstancedMesh, blocks: Block[], kind: number): Batch {
  const strips: Strip[] = [];
  for (const attr of [mesh.instanceMatrix, mesh.instanceColor, mesh.geometry.getAttribute('cpHome')]) {
    if (!(attr instanceof InstancedBufferAttribute)) continue;
    const source = new Float32Array(attr.array);
    const spans = blocks.map((b, i) => source.subarray(b.starts[kind] * attr.itemSize,
      (blocks[i + 1]?.starts[kind] ?? mesh.count) * attr.itemSize));
    strips.push({ attr, source, spans, upload: { start: 0, count: 0 } });
  }
  return { mesh, strips };
}

function pack(batch: Batch, blocks: Block[], repaint: boolean): void {
  for (let j = 0; j < batch.strips.length; j++) {
    const { attr, source, spans, upload } = batch.strips[j];
    if (repaint) {
      if (attr !== batch.mesh.instanceColor) continue;
      source.set(attr.array);
    }
    let dst = 0;
    for (let i = 0; i < blocks.length; i++) {
      if (!blocks[i].visible) continue;
      attr.array.set(spans[i], dst);
      dst += spans[i].length;
    }
    batch.mesh.count = dst / attr.itemSize;
    if (dst > 0) {
      attr.clearUpdateRanges();
      upload.count = dst;
      attr.updateRanges.push(upload);
      attr.needsUpdate = true;
    }
  }
}

export class TerraceCarpet {
  private readonly blocks: Block[] = [];
  private batches: Batch[] = [];
  private readonly frustum = new Frustum();
  private readonly clip = new Matrix4();
  private readonly previous = new Matrix4();
  private culling = false;
  readonly group = new Group();
  private flat = new PlaneGeometry(1, 1);
  private bodyMat = new MeshBasicMaterial();
  private capMat = new MeshBasicMaterial();
  private groundMat = new MeshBasicMaterial();
  private lampMat = new MeshBasicMaterial();
  private bodies: InstancedMesh | null = null;
  private caps: InstancedMesh | null = null;
  private lamps: InstancedMesh | null = null;
  private ground = new Mesh(this.flat, this.groundMat);
  private bodyHex: string[] = [];
  private capHex: string[] = [];
  private lampHex: string[] = [];
  private u = { cpLook: { value: new Vector4(0, 1e5, 8, REACH) }, cpRect: { value: new Vector4() },
    cpLower: { value: new Vector4() }, cpHomes: { value: 1 }, cpHeight: { value: 0 }, cpRoad: { value: 0 } };
  private readonly middle: boolean;

  constructor(lights: TerraceLightUniforms, middle = terraceDepthEnabled()) {
    this.middle = middle;
    this.prepare(this.bodyMat, 'carpet-body', 'body');
    this.prepare(this.capMat, 'carpet-cap', 'cap');
    this.prepare(this.groundMat, 'carpet-ground', 'ground');
    this.prepare(this.lampMat, 'carpet-lamp', 'lamp');
    for (const m of [this.bodyMat, this.capMat, this.groundMat, this.lampMat]) litTerrace(m, lights);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.renderOrder = -20;
    this.group.add(this.ground);
    this.group.visible = false;
  }

  private prepare(m: MeshBasicMaterial, key: string, kind: 'body' | 'cap' | 'lamp' | 'ground'): void {
    // 테라스의 먼 안개는 모형 둘레에서 이미 짙다(비 · 눈에는 동네가 하얗게 지워진다) — 동네는 그 절반만 받는다.
    m.defines = { ...m.defines, TL_FOG_SCALE: '0.5' };
    const anchored = this.middle && (kind === 'body' || kind === 'cap');
    if (anchored) m.defines.CP_MIDDLE = 1;
    m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, this.u);
      let finish = '', operation = '';
      if (kind === 'body') {
        finish = this.middle ? middleWindows(FLOOR) : WINDOWS;
        operation = 'cpWindows';
      } else if (anchored) {
        finish = MIDDLE_PROPS;
        operation = 'cpFinish';
      } else if (this.middle && kind === 'ground') {
        finish = MIDDLE_STREET;
        operation = 'cpStreet';
      }
      if (anchored) {
        const wall = kind === 'body' ? MIDDLE_VERTEX : MIDDLE_PROP_VERTEX;
        shader.vertexShader = 'attribute vec4 cpHome; uniform float cpHeight; uniform vec4 cpLook; varying float midFade; varying vec4 midWall; varying vec2 midUV;\n' + shader.vertexShader
          .replace('#include <project_vertex>', `${wall}\n#include <project_vertex>\n${middleProjection(STREET_Y)}`);
      }
      let f = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${CARPET_GLSL}\n${finish}`)
        .replace('#include <clipping_planes_fragment>', 'cpCut();\n#include <clipping_planes_fragment>');
      if (kind === 'ground') f = f.replace('cpCut();', 'cpCut(); if(all(greaterThan(tlW.xz,cpLower.xy)) && all(lessThan(tlW.xz,cpLower.zw)))discard;');
      if (operation) f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${operation}(diffuseColor.rgb);`);
      // 빛을 받은 뒤: 지평선 쪽 안개, 그다음 창 · 가로등 불빛(안개에 조금만 묻힌다).
      const glow = kind === 'lamp' ? 'vec3(1.,.8,.5)*smoothstep(.35,.7,cpLook.x)' : 'cpGlow';
      f = f.replace('#include <tonemapping_fragment>', `float cpH=cpHaze();gl_FragColor.rgb=mix(gl_FragColor.rgb,tlFog.rgb,cpH)+(${glow})*(1.-cpH*.6);\n#include <tonemapping_fragment>`);
      shader.fragmentShader = f;
    };
    m.customProgramCacheKey = () => key;
  }

  /** 모형의 테두리와 앞 골목의 선(세계 z)에 맞춰 동네를 다시 깐다. 같은 테두리면 늘 같은 동네다. */
  place(e: CarpetRect, roadZ: number, slopeX?: number): void {
    // 내리막을 수평인 원경 바닥으로 가리지 않는다. 바깥 경계에서는 경사가 0으로 이어진다.
    if (slopeX == null) this.u.cpLower.value.set(0, 0, 0, 0);
    else this.u.cpLower.value.set(slopeX - 54, roadZ - 6, slopeX - 15, roadZ + 27);
    this.culling = false;
    this.blocks.length = 0;
    this.u.cpRect.value.set(e.x0, e.z0, e.x1, e.z1);
    this.u.cpRoad.value = roadZ;
    const rnd = seeded(20261219);
    const X0 = e.x0 - REACH, X1 = e.x1 + REACH, Z0 = e.z0 - REACH, Z1 = e.z1 + REACH;
    // 옆 줄(모형의 왼쪽 · 오른쪽): 앞 골목의 선에서 앞뒤로. 가운데 줄(모형의 앞 · 뒤): 모형의 테두리에서 바깥으로.
    const side: [number, number][] = [], mid: [number, number][] = [];
    blocks(e.x1 + 3, X1, rnd, side);
    blocks(e.x0 - 3, X0, rnd, side);
    blocks(e.x0 - 3, e.x1 + 3 - STREET, rnd, mid);
    const sideRows: [number, number][] = [], midRows: [number, number][] = [];
    blocks(roadZ + 3.2, Z1, rnd, sideRows);
    blocks(roadZ - 3.2, Z0, rnd, sideRows);
    blocks(e.z1 + 3, Z1, rnd, midRows);
    blocks(e.z0 - 3, Z0, rnd, midRows);
    const bodies: Piece[] = [], caps: Piece[] = [], lamps: Piece[] = [];
    const lots: [number, number, number, number][] = [];
    for (const [x0, x1] of side) for (const [z0, z1] of sideRows) lots.push([x0, x1, z0, z1]);
    for (const [x0, x1] of mid) for (const [z0, z1] of midRows) lots.push([x0, x1, z0, z1]);
    const pick = <T,>(list: readonly T[]) => list[Math.floor(rnd() * list.length)];
    const top = STREET_Y;
    for (const [bx0, bx1, bz0, bz1] of lots) {
      // 모형과 겹치는 블록은 비운다.
      if (bx1 > e.x0 - 1 && bx0 < e.x1 + 1 && bz1 > e.z0 - 1 && bz0 < e.z1 + 1) continue;
      const starts = [bodies.length, caps.length, lamps.length];
      const bw = bx1 - bx0, bd = bz1 - bz0;
      caps.push({ x: (bx0 + bx1) / 2, y: top + 0.09, z: (bz0 + bz1) / 2, w: bw, h: 0.18, d: bd, hex: SIDEWALK });
      // 가로등: 보도 가장자리를 따라 9칸쯤마다 기둥 하나, 밤에는 갓이 노랗게 켜진다.
      for (const [ax, az, len, along] of [[bx0, bz0, bw, true], [bx0, bz1, bw, true], [bx0, bz0, bd, false], [bx1, bz0, bd, false]] as const) {
        const n = Math.max(1, Math.round(len / 9));
        for (let k = 0; k < n; k++) {
          if (rnd() < 0.35) continue;
          const t = ((k + 0.5) / n) * len;
          const lx = along ? ax + t : ax + (ax === bx0 ? 0.35 : -0.35), lz = along ? az + (az === bz0 ? 0.35 : -0.35) : az + t;
          caps.push({ x: lx, y: top + 1.25, z: lz, w: 0.14, h: 2.3, d: 0.14, hex: '#4a4d55' });
          lamps.push({ x: lx, y: top + 2.45, z: lz, w: 0.42, h: 0.18, d: 0.42, hex: '#c9c6bb' });
        }
      }
      // 블록 안을 두세 칸 × 한두 줄의 필지로 나눈다.
      const nx = bw > 17 ? 3 : 2, nz = bd > 14 ? 2 : 1;
      const cutsX = [0], cutsZ = [0];
      for (let i = 1; i < nx; i++) cutsX.push(i / nx + (rnd() - 0.5) * 0.18);
      for (let i = 1; i < nz; i++) cutsZ.push(i / nz + (rnd() - 0.5) * 0.2);
      cutsX.push(1); cutsZ.push(1);
      const ix0 = bx0 + 0.8, iw = bw - 1.6, iz0 = bz0 + 0.8, id = bd - 1.6;
      const outer = Math.max(Math.max(e.x0 - bx1, bx0 - e.x1, 0), Math.max(e.z0 - bz1, bz0 - e.z1, 0));
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        const lx0 = ix0 + iw * cutsX[a], lx1 = ix0 + iw * cutsX[a + 1], lz0 = iz0 + id * cutsZ[b], lz1 = iz0 + id * cutsZ[b + 1];
        const cx = (lx0 + lx1) / 2, cz = (lz0 + lz1) / 2, lw = lx1 - lx0, ld = lz1 - lz0;
        const r = rnd();
        if (r < 0.07) {
          // 작은 공원: 잔디 한 판과 나무 몇 그루.
          caps.push({ x: cx, y: top + 0.24, z: cz, w: lw - 0.3, h: 0.12, d: ld - 0.3, hex: '#6c8f52' });
          const n = 2 + Math.floor(rnd() * 3);
          for (let k = 0; k < n; k++) {
            const tx = lx0 + 1 + rnd() * (lw - 2), tz = lz0 + 1 + rnd() * (ld - 2), s = 1.3 + rnd() * 0.8;
            caps.push({ x: tx, y: top + 0.9, z: tz, w: 0.3, h: 1.2, d: 0.3, hex: '#6b5443' });
            caps.push({ x: tx, y: top + 1.4 + s / 2, z: tz, w: s, h: s, d: s, hex: rnd() < 0.5 ? '#4d7a43' : '#5b8a4a' });
          }
          continue;
        }
        if (r < 0.15) {
          // 주차장: 어두운 바닥과 차 몇 대.
          caps.push({ x: cx, y: top + 0.22, z: cz, w: lw - 0.3, h: 0.08, d: ld - 0.3, hex: '#62656d' });
          const n = 1 + Math.floor(rnd() * 3), along = lw > ld;
          for (let k = 0; k < n; k++) {
            const t = (k + 0.5) / n - 0.5;
            caps.push({ x: cx + (along ? t * (lw - 2) : 0), y: top + 0.7, z: cz + (along ? 0 : t * (ld - 2)), w: along ? 0.95 : 1.9, h: 0.85, d: along ? 1.9 : 0.95, hex: pick(CARS) });
          }
          continue;
        }
        // 건물: 대개 2~5층, 모형에서 먼 곳에 가끔 높은 오피스텔.
        let floors = 2 + Math.floor(Math.pow(rnd(), 1.6) * 4);
        if (outer > 24 && rnd() < 0.06) floors = 6 + Math.floor(rnd() * 4);
        const gap = 0.3 + rnd() * 0.4, fw = lw - gap, fd = ld - gap, h = floors * FLOOR + 0.35;
        if (fw < 2 || fd < 2) continue;
        const wall = pick(WALLS);
        bodies.push({ x: cx, y: top + h / 2, z: cz, w: fw, h, d: fd, hex: wall });
        const roofY = top + h;
        caps.push({ x: cx, y: roofY + 0.02, z: cz, w: fw - 0.34, h: 0.06, d: fd - 0.34, hex: pick(ROOFS) });
        // 옥상 소품: 물탱크 · 계단실 · 실외기.
        const firstProp = caps.length;
        const sx = (fw - 1.6) / 2, sz = (fd - 1.6) / 2;
        if (rnd() < 0.6) caps.push({ x: cx + (rnd() < 0.5 ? -sx : sx) * 0.8, y: roofY + 0.5, z: cz + (rnd() < 0.5 ? -sz : sz) * 0.8, w: 0.9, h: 0.9, d: 0.9, hex: rnd() < 0.55 ? '#dfe3e6' : '#3f6fa8' });
        if (rnd() < 0.45 && fw > 4 && fd > 4) caps.push({ x: cx + sx * 0.3, y: roofY + 0.7, z: cz - sz * 0.4, w: 1.6, h: 1.4, d: 1.4, hex: wall });
        for (let k = Math.floor(rnd() * 3); k > 0; k--) caps.push({ x: cx + (rnd() - 0.5) * (fw - 1.2), y: roofY + 0.22, z: cz + (rnd() - 0.5) * (fd - 1.2), w: 0.55, h: 0.4, d: 0.42, hex: '#cfd2d4' });
        if (this.middle) {
          const i = bodies.length - 1;
          if (outer < 25) middleRoof(caps, bodies[i], firstProp);
          bodies[i].house = i;
          for (let k = firstProp - 1; k < caps.length; k++) caps[k].house = i;
        }
      }
      // 보도 밖으로 뻗는 나뭇가지나 옥탑 장식도 빠지지 않도록 실제 상자를 모두 포함한다.
      const box = new Box3();
      const parts = [bodies, caps, lamps];
      for (let k = 0; k < parts.length; k++) for (let j = starts[k]; j < parts[k].length; j++) {
        const p = parts[k][j];
        box.min.x = Math.min(box.min.x, p.x - p.w / 2);
        box.min.y = Math.min(box.min.y, p.y - p.h / 2);
        box.min.z = Math.min(box.min.z, p.z - p.d / 2);
        box.max.x = Math.max(box.max.x, p.x + p.w / 2);
        box.max.y = Math.max(box.max.y, p.y + p.h / 2);
        box.max.z = Math.max(box.max.z, p.z + p.d / 2);
      }
      this.blocks.push({ box: box.expandByScalar(.1), starts, visible: true });
    }
    this.bodies = this.fill(this.bodies, this.bodyMat, bodies, bodies);
    this.caps = this.fill(this.caps, this.capMat, caps, bodies);
    this.lamps = this.fill(this.lamps, this.lampMat, lamps);
    this.batches = [this.bodies, this.caps, this.lamps].map((mesh, i) => makeBatch(mesh, this.blocks, i));
    this.bodyHex = bodies.map((p) => p.hex);
    this.capHex = caps.map((p) => p.hex);
    this.lampHex = lamps.map((p) => p.hex);
    this.ground.position.set((X0 + X1) / 2, STREET_Y - 0.08, (Z0 + Z1) / 2);
    this.ground.scale.set(X1 - X0, Z1 - Z0, 1);
    this.group.visible = true;
  }

  private fill(old: InstancedMesh | null, material: MeshBasicMaterial, pieces: Piece[], buildings?: Piece[]): InstancedMesh {
    if (old) { this.group.remove(old); old.geometry.dispose(); old.dispose(); }
    const unit = new BoxGeometry(1, 1, 1);
    if (this.middle && buildings) unit.setAttribute('cpHome', new InstancedBufferAttribute(middleAnchors(pieces, buildings), 4));
    const mesh = new InstancedMesh(unit, material, Math.max(1, pieces.length));
    const m = new Matrix4();
    pieces.forEach((p, i) => {
      m.makeScale(p.w, p.h, p.d).setPosition(p.x, p.y, p.z);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, officeColor(p.hex));
    });
    mesh.count = pieces.length;
    mesh.computeBoundingSphere();
    this.group.add(mesh);
    return mesh;
  }

  /** 분 · 날씨가 바뀔 때: 벽 · 지붕 · 땅의 색을 그 시각의 빛으로 물들이고, 밤의 창 불빛을 켠다. */
  paint(tone: TerraceTone): void {
    const tint = (hex: string) => officeColor(tone.tint(hex, 0.65));
    // 눈 오는 날: 옥상 · 보도 · 소품 · 땅 위가 하얗게 덮인다(벽은 그대로).
    const snowy = (hex: string) => (tone.snow ? mixHex(hex, '#eef2f6', 0.62) : hex);
    for (const [mesh, hex, cover] of [[this.bodies, this.bodyHex, false], [this.caps, this.capHex, true], [this.lamps, this.lampHex, false]] as const) {
      if (!mesh) continue;
      hex.forEach((h, i) => mesh.setColorAt(i, tint(cover ? snowy(h) : h)));
    }
    // paint는 원래 필지 순서로 전체를 칠한다. 화면 밖의 색도 보관한 뒤 보이는 색만 다시 모은다.
    for (const batch of this.batches) pack(batch, this.blocks, true);
    this.groundMat.color.copy(tint(tone.snow ? mixHex(GROUND, '#dfe4ea', 0.45) : GROUND));
    this.u.cpLook.value.x = tone.n;
    // 밤 10시부터 새벽 2시까지 창의 절반쯤이 차례로 꺼진다.
    this.u.cpHomes.value = 1 - Math.min(1, Math.max(0, ((tone.m + 720) % 1440 - 600) / 240)) * .55;
  }

  /** 매 장: 먼 풍경의 지평선(화면 아래에서 센 점), 한 점 크기, 그림판 높이. */
  frame(horizonPx: number, dotPx: number, height = 0): void {
    this.u.cpLook.value.y = horizonPx;
    this.u.cpLook.value.z = Math.max(2, dotPx * 3);
    this.u.cpHeight.value = height;
  }

  /** 카메라 바깥에 완전히 놓인 블록만 제외한다. 지평선에서 낮아지는 건물은 화면 Y로 판정하지 않는다. */
  setCulling(camera: PerspectiveCamera, optimized: boolean): void {
    if (!optimized && !this.culling) return;
    if (optimized) {
      this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.group.matrixWorld);
      // middleProjection은 gl_Position.y만 바꾼다. Y행을 0으로 두면 위·아래 두 면은 W >= 0만 검사한다.
      if (this.middle) {
        const e = this.clip.elements;
        e[1] = e[5] = e[9] = e[13] = 0;
      }
      if (this.culling && this.previous.equals(this.clip)) return;
      this.previous.copy(this.clip);
      this.frustum.setFromProjectionMatrix(this.clip);
    }
    this.culling = optimized;
    let changed = false;
    for (let i = 0; i < this.blocks.length; i++) {
      const block = this.blocks[i];
      const visible = !optimized || this.frustum.intersectsBox(block.box);
      if (block.visible !== visible) { block.visible = visible; changed = true; }
    }
    if (changed) for (let i = 0; i < this.batches.length; i++) pack(this.batches[i], this.blocks, false);
  }

  dispose(): void {
    this.batches.length = 0;
    this.blocks.length = 0;
    for (const mesh of [this.bodies, this.caps, this.lamps]) { mesh?.geometry.dispose(); mesh?.dispose(); }
    this.lampMat.dispose();
    this.flat.dispose();
    this.bodyMat.dispose();
    this.capMat.dispose();
    this.groundMat.dispose();
  }
}
