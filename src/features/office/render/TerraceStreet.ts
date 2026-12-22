import { CanvasTexture, CircleGeometry, Group, Mesh, MeshBasicMaterial, NearestFilter, Sprite, SpriteMaterial, Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import { officeWalkerFrame } from '../domain/officeMove.ts';
import { buildOfficeFrames, officeArtFromPalette, OFFICE_DEFAULT_PALETTES } from '../domain/officeSprite.ts';
import type { OfficeFrameKey } from '../domain/officeSprite.ts';
import { officeColor } from './officeColor.ts';
import type { TerraceTone } from './terraceSky.js';
import type { TerraceDeck } from './terraceDeck.ts';

type Stepper = { x: number; z: number; moving: boolean };
export type TerraceInput = Stepper & { gasAt: number; people?: readonly Stepper[]; fall?: {x:number;y:number;z:number;impact:number} | null };
export const STREET_Y = -3.28;
// 원래 거리 모형의 유리벽과 난간. 실제 바닥의 범위는 꾸미기 배치에서 가져온다.
export const TERRACE_WALL = 11;
export const TERRACE_RAIL = 14;
export const TERRACE_DEPTH = TERRACE_RAIL - TERRACE_WALL;

function surface(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const map = new CanvasTexture(c);
  map.minFilter = map.magFilter = NearestFilter;
  map.generateMipmaps = false;
  return { ctx, map };
}

// 발자국은 바닥의 고정 좌표에 찍는다. 화면을 돌리면 데크와 함께 돌아가고
// 사람이 서 있거나 의자가 놓인 곳은 깊이 검사에서 빠진다.
type Print = { x: number; z: number; angle: number; at: number };
type Trail = { x: number; z: number; side: number; distance: number };
class SnowSteps {
  private canvas = surface(1, 1);
  private bounds: Pick<TerraceDeck, 'x0' | 'z0' | 'w' | 'd'> = {x0:0,z0:0,w:0,d:0};
  private resolution = 32;
  get map() { return this.canvas.map; }
  /** 아직 옅어지는 발자국이 있다(다 사라지는 장까지 그려야 한다). */
  get fading() { return this.marks.length > 0; }
  setDeck(deck: TerraceDeck) {
    const {x0, z0, w, d} = deck;
    this.marks.length = 0;
    this.trails.length = 0;
    this.bounds = {x0, z0, w, d};
    // 기본 배치의 해상도를 유지하되 최대 크기 테라스에서도 1M 픽셀을 넘기지 않는다.
    this.resolution = Math.min(32, Math.floor(Math.sqrt(1048576 / (w * d))));
    this.canvas.map.dispose();
    this.canvas = surface(w * this.resolution, d * this.resolution);
  }
  private marks: Print[] = [];
  private trails: (Trail | undefined)[] = [];
  private last = -1;
  private painted = -1;
  private track(p: Stepper, index: number, now: number): void {
    const {x0,z0,w,d:depth} = this.bounds;
    if (p.z < z0 || p.z > z0+depth || p.x < x0 || p.x > x0+w) {
      this.trails[index] = undefined;
      return;
    }
    const prev = this.trails[index];
    // 순간 이동·장소 전환은 걷는 것으로 계산하지 않는다.
    if (!prev || Math.hypot(p.x - prev.x, p.z - prev.z) > 1.4) {
      this.trails[index] = { x: p.x, z: p.z, distance: .28, side: 1 };
      return;
    }
    const dx = p.x - prev.x, dz = p.z - prev.z;
    const d = Math.hypot(dx, dz);
    if (p.moving && d > .0001) {
      const u = dx / d, v = dz / d;
      for (let j = .39 - prev.distance; j <= d; j += .39) {
        const s = prev.side * .105;
        this.marks.push({ x: prev.x + u * j - v * s, z: prev.z + v * j + u * s,
          angle: Math.atan2(u, -v) + prev.side * .12, at: now });
        prev.side *= -1;
      }
      prev.distance = (prev.distance + d) % .39;
    }
    prev.x = p.x; prev.z = p.z;
  }
  update(now: number, snow: boolean, input?: TerraceInput): void {
    const count = this.marks.length;
    if (!snow || !input || now - this.last > .65) this.trails.length = 0;
    this.last = now;
    if (snow && input) {
      this.track(input, 0, now);
      input.people?.forEach((p, i) => this.track(p, i + 1, now));
      this.trails.length = 1 + (input.people?.length ?? 0);
    } else this.marks.length = 0;
    if (!count && !this.marks.length) return;
    if (snow && now - this.painted < .065) return;
    this.painted = now;
    this.marks = this.marks.filter(p => now - p.at < 7).slice(-220);
    const {ctx} = this.canvas;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    for (const p of this.marks) {
      ctx.save();
      const {x0,z0} = this.bounds, scale = this.resolution;
      ctx.translate(Math.round((p.x - x0) * scale), Math.round((p.z - z0) * scale));
      ctx.scale(scale / 32, scale / 32);
      ctx.rotate(p.angle);
      ctx.globalAlpha = Math.min(.93, (7 - (now - p.at)) / 4.5);
      // 흰 눈 가장자리와 눌린 밑창·뒤축을 서로 다른 값으로 기록한다.
      ctx.fillStyle = '#fff';
      ctx.fillRect(-3, -5, 7, 6); ctx.fillRect(-2, 2, 5, 3);
      ctx.fillStyle = '#000';
      ctx.fillRect(-3, -5, 6, 5); ctx.fillRect(-2, 2, 4, 3);
      ctx.restore();
    }
    this.map.needsUpdate = true;
  }
}

const inks = ['#f48662', '#74d9ee', '#ffcf60', '#f48ab0', '#a692ed', '#80d6ae'];
/** 행인이 놀라 있는 시간(초). */
const STARTLED_SECONDS = 2.65;
const glyph = {
  '!': ['0110','0110','0110','0110','0110','0000','0110'],
  '?': ['01110','10001','00001','00110','00100','00000','00100'],
  'ㅋ': ['11111','00001','00001','11111','00001','00001','00001'],
};

// 기존 캐릭터 원화와 걷기 프레임을 작은 빌보드에 그린다.
// 각자의 발은 보도 위에 고정하고, 시점이 돌아갈 때 보는 방향만 바꾼다.
class Pedestrian {
  private paper = surface(48, 88);
  private body = this.paper.ctx.createImageData(32, 48);
  private key = '';
  private phase = 0;
  readonly sprite = new Sprite(new SpriteMaterial({map: this.paper.map, depthWrite: false}));
  readonly dir: number;
  readonly speed: number;
  readonly palette: number;
  startled = -100;
  laugh = false;
  /** 지난 장에 놀란 모습으로 보였다(놀람이 끝나면 그 모습을 지우는 장이 한 번 더 필요하다). */
  reacting = false;
  private left = -20;
  private span = 48;
  setDeck(deck: TerraceDeck) {
    this.span = Math.max(deck.w + 14, 48);
    this.left = deck.x0 + (deck.w - this.span) / 2;
    const edge = this.side === 1 ? deck.z0 + deck.d : deck.z0;
    this.sprite.position.x = this.left + this.span * this.i / 16 + (this.side < 0 ? 1.35 : .25);
    this.sprite.position.z = edge + this.side * (this.i % 2 ? .77 : 1.19);
  }

  constructor(readonly i: number, readonly side: number) {
    this.dir = i % 2 ? 1 : -1;
    this.palette = (i * 5 + side + 1) % OFFICE_DEFAULT_PALETTES.length;
    this.speed = .75 + (i % 2) * .11 + (side === 1 ? .06 : 0);
    this.phase = i * .57;
    const edge = side === 1 ? TERRACE_RAIL : TERRACE_WALL;
    this.sprite.position.set(-20 + 3 * i + (side < 0 ? 1.35 : .25), STREET_Y, edge + side * (i % 2 ? .77 : 1.19));
    this.sprite.center.set(.5, 4 / 88);
    this.sprite.scale.set(1.015, 1.015 * 88 / 48, 1);
  }

  private draw(frame: Uint8ClampedArray, tone: TerraceTone, react: boolean, hop: number, pulse: number): void {
    const {ctx:c,map} = this.paper;
    const rect = (col:string,x:number,y:number,w:number,h:number) => {c.fillStyle=col;c.fillRect(x,y,w,h);};
    const dark = '#342a47', bright = inks[this.i % inks.length];
    c.clearRect(0,0,48,88);
    const y = 36 - hop;
    this.body.data.set(frame);
    c.putImageData(this.body,8,y);
    c.globalCompositeOperation = 'destination-over';
    rect('#251e3e59',13,82,22,4); rect('#251e3e59',16,80,16,2);
    c.globalCompositeOperation = 'source-over';
    if (tone.snow) {
      rect(dark,13,y+1,22,7); rect(bright,15,y+1,18,5);
      rect('#f8eee1',13,y+6,22,3); rect('#f8eee1',22,y-2,6,4);
      rect(bright,14,y+23,20,4); rect(bright,15,y+27,5,6);
    } else if (tone.wet) {
      rect(dark,34,y-5,2,38);
      rect(dark,20,y-10,2,3);
      rect(dark,11,y-8,22,3); rect(dark,6,y-6,32,4);
      rect(dark,3,y-3,38,5); rect(dark,1,y+1,42,4);
      rect(bright,11,y-6,22,4); rect(bright,6,y-3,32,4);
      rect(bright,3,y+1,38,2); rect('#fff8',16,y-6,9,3); rect('#fff8',12,y-3,6,3);
      rect('#3021383d',28,y-3,5,6);
    }
    if (react) {
      // 눈을 위로 굴리고 입을 벌린 뒤 한 손으로 코를 막는다.
      rect('#f1c9a5',18,y+14,12,7);
      for (const x of [18,27]) {
        rect('#fff',x-1,y+14,5,6);
        rect('#241c32',x,y+13,3,4);
      }
      rect('#7f384b',22,y+21,5,3); rect('#f9bb96',28,y+21,5,8);
      rect('#8ce9ff',36,y+10+pulse,3,6);
      const bump = 1 + pulse;
      const col = this.laugh ? '#c3fcbe' : '#ffe87b';
      rect(dark,6,bump,36,20); rect(dark,3,bump+3,42,14);
      rect(dark,20,bump+19,8,3); rect(dark,22,bump+22,4,2);
      rect(col,8,bump+2,32,16); rect(col,5,bump+5,38,10); rect(col,22,bump+17,4,4);
      const letters = this.laugh ? [glyph['ㅋ'],glyph['ㅋ']] : [glyph['?'],glyph['!']];
      letters.forEach((letter,k) => letter.forEach((row,b) => {
        for (let a=0;a<row.length;a++) if (row[a]==='1') rect(dark,12+14*k+2*a,bump+3+b*2,2,2);
      }));
    }
    map.needsUpdate = true;
  }

  /** still: 움직임 '최소' — 걷지 않고 선 모습이다. 놀라면 말풍선만 뜨고(통통 튀거나 깜빡이지 않는다) 정해진 시간 뒤에 내려간다. */
  update(dt: number, now: number, camera: PerspectiveCamera, tone: TerraceTone,
         frames: ReturnType<typeof buildOfficeFrames>, projected: Vector3, still = false, lamps: readonly Vector3[] = [], rearCut = 0): void {
    const age = now - this.startled;
    const react = age >= 0 && age < STARTLED_SECONDS;
    const p = this.sprite.position;
    if (!react && !still) {
      const step = dt * this.speed * (tone.wet ? 1.21 : tone.snow ? .82 : 1);
      this.phase += step;
      p.x += this.dir * step;
      if (p.x > this.left + this.span) p.x -= this.span;
      if (p.x < this.left) p.x += this.span;
    }
    projected.copy(p).project(camera);
    // 뒷길을 비우는 정면에서 보행자만 안개 위에 남지 않게, 가려지는 길과 함께 옅어진다.
    const opacity = this.side < 0 ? 1 - rearCut : 1;
    const visible = opacity > 0 && Math.abs(projected.x) < 1.15 && projected.y < .015 && projected.y > -1.65;
    this.sprite.visible = visible;
    this.reacting = visible && react;
    if (!visible) return;
    const mat = this.sprite.material;
    mat.opacity = opacity * Math.min(1, (.015 - projected.y) / .205);
    // 밤에는 데크 위 사람처럼 푸르게 어둡고, 가로등 밑을 지날 때는 그 빛을 받아 고른 색이 따뜻하게 살아난다(가까운 등들을 더해 네 단으로 끊는다).
    const n = tone.n * (react ? .17 : .5);
    let glow = 0;
    for (const lamp of lamps) { const g = Math.max(0, 1 - Math.hypot(lamp.x - p.x, lamp.z - p.z) / 4.5); glow += g * g; }
    const power = Math.min(1, Math.max(0, (tone.n - .15) / .3));
    const warm = Math.round(Math.min(1, glow) * power * 4) / 4 * .45;
    mat.color.setRGB(1 - n + warm, 1 - n - tone.dusk * .1 + warm * .64, 1 - n * .54 - tone.dusk * .2 + warm * .3);
    const m = camera.matrixWorld.elements;
    const dir = react ? 'D' : Math.abs(m[0]) > .63 ? (m[0] * this.dir > 0 ? 'R' : 'L') :
      (m[8] * this.dir > 0 ? 'D' : 'U');
    const key = officeWalkerFrame({dir, moving: !react && !still, walkT: this.phase}) as OfficeFrameKey;
    const hop = react && !still && age < .67 ? Math.round(Math.abs(Math.sin(age * 9.4)) * (age < .34 ? 7 : 4)) : 0;
    const pulse = react && !still ? (Math.floor(age * 5) % 2) * 2 : 0;
    const pose = [key,tone.wet,tone.snow,react,this.laugh,hop,pulse].join('/');
    if (pose !== this.key) {
      this.draw(frames[key].data,tone,react,hop,pulse);
      this.key = pose;
    }
  }
  dispose() { this.paper.map.dispose(); this.sprite.material.dispose(); }
}

export class TerraceStreet {
  readonly group = new Group();
  private shadow = new Mesh(new CircleGeometry(1, 20), new MeshBasicMaterial({ color: officeColor(0x140e22), transparent: true, depthWrite: false }));
  private landed = false;
  /** 지난 그림에서 그림자가 어디 있었는지(보이지 않으면 ''). 그림자가 움직인 장에만 '다음 장도 다르다'고 답한다 — 내려앉은 사람의 그림자는 멈춘다. */
  private shadowAt = '';
  private shadowMoved = false;
  readonly steps = new SnowSteps();
  private frames = OFFICE_DEFAULT_PALETTES.map(p => buildOfficeFrames(officeArtFromPalette(p)));
  private projected = new Vector3();
  private last = -1;
  private gasAt = -100;
  private walkers: Pedestrian[] = [];
  private rail = TERRACE_RAIL;
  /** 가로등의 자리(세계 좌표). 밤에 행인이 그 밑을 지나면 따뜻하게 밝아진다. */
  private lamps: readonly Vector3[] = [];
  setLamps(lamps: readonly Vector3[]) { this.lamps = lamps; }
  setDeck(deck: TerraceDeck) {
    this.rail = deck.z0 + deck.d;
    this.steps.setDeck(deck);
    for (const walker of this.walkers) walker.setDeck(deck);
  }
  constructor() {
    this.shadow.rotation.x=-Math.PI/2;
    this.shadow.visible=false;
    this.shadow.renderOrder=-3;
    this.group.add(this.shadow);
    for (const side of [-1,1]) for (let i=0; i<16; i++) {
      const walker = new Pedestrian(i,side);
      this.walkers.push(walker);
      this.group.add(walker.sprite);
    }
  }
  /**
   * 움직임 '최소'(still)에서도 다음 장이 이번 장과 달라지는 것: 곧 놀라거나 놀라 있는 행인(놀란 모습이 지워지는 장까지),
   * 옅어지는 눈 위 발자국, 떨어지는 사람의 그림자(내려앉아 멈춘 뒤에는 세지 않는다). 행인이 걷는 것은 '최소'에서 멈추므로 세지 않는다.
   */
  moving(now: number): boolean {
    return this.shadowMoved || this.steps.fading
      || this.walkers.some(p => p.reacting || now - p.startled < STARTLED_SECONDS);
  }
  update(camera: PerspectiveCamera, tone: TerraceTone, now: number, input?: TerraceInput, still = false, rearCut = 0) {
    this.steps.update(now,tone.snow,input);
    const fall=input?.fall;
    this.shadow.visible=!!fall&&fall.z>=this.rail;
    if (fall) {
      const contact=Math.max(0,1-(fall.y-STREET_Y)/5);
      this.shadow.position.set(fall.x,STREET_Y+.025,fall.z);
      this.shadow.scale.set(.27+.51*contact,.15+.13*contact,1);
      this.shadow.material.opacity=.15+.3*contact;
      if(!this.landed&&fall.impact>=0) {
        for(const person of this.walkers) {
          const at=person.sprite.position,dx=at.x-fall.x;
          if(person.side!==1||Math.abs(dx)>4.6)continue;
          person.startled=now+.05*Math.abs(dx);
          person.laugh=false;
        }
      }
    }
    this.landed=!!fall&&fall.impact>=0;
    // 떨어지는 동안은 매 장 움직이고, 내려앉은 뒤(돌아올 때까지 최대 60초 누워 있다)에는 그대로다: 움직인 장 다음의 한 장까지만 센다.
    const at=this.shadow.visible&&fall?`${fall.x},${fall.y},${fall.z}`:'';
    this.shadowMoved=at!==''&&at!==this.shadowAt;
    this.shadowAt=at;
    const dt = this.last < 0 ? 0 : Math.min(.15, Math.max(0, now - this.last));
    this.last = now;
    if (input && input.gasAt > this.gasAt && now - input.gasAt < .8) {
      this.gasAt = input.gasAt;
      // 현재 보이는 방향이 바뀌어도 두 보도의 가까운 사람은 제자리에서 반응한다.
      const distance = (p: Pedestrian) => Math.hypot(p.sprite.position.x-input.x,p.sprite.position.z-input.z);
      for (const side of [-1,1]) {
        const near = this.walkers.filter(p => p.side === side && distance(p) < 6.5)
          .sort((a,b) => distance(a) - distance(b));
        const first = near[0];
        if (!first) continue;
        const second = near.find(p => Math.abs(p.sprite.position.x-first.sprite.position.x) > 1.25);
        first.startled = now + .08; first.laugh = false;
        if (second) { second.startled = now + .3; second.laugh = true; }
      }
    }
    for (const p of this.walkers) p.update(dt,now,camera,tone,this.frames[p.palette],this.projected,still,this.lamps,rearCut);
  }
  dispose() {
    this.shadow.geometry.dispose();this.shadow.material.dispose();
    for (const p of this.walkers) p.dispose();
    this.steps.map.dispose();
    this.group.clear();
  }
}
