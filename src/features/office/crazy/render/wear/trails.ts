/**
 * 샤샤샥: 걷는 동안 지나온 자리에 남는 것. 한 틱마다 step 으로 나아간다. 남은 것은 under 로 풍선과 사람보다 먼저 제 줄에 그리고(그래서 풍선을 가리지 않는다),
 * 몸에 붙어 다니는 것은 over 로 그 사람 바로 뒤에 그린다.
 */
import { INK } from '../crazyBrush.ts';
import { Bits, FEATHER, FEATHER_R, GOLD_TWINKLE, NOTES, SHEET, STARS, TWINKLES, art, drawAt, dyed, fly, lazy, numberTag, put, reek, rise, rnd, sheet, sketch, stepped } from './kit.ts';
import type { Near, Pen, Pic } from './kit.ts';
import type { CrazySetId } from '../../crazyWear.ts';

/**
 * 걷는 사람. x · y 는 발의 자리(도트), dx · dy 는 이번 틱에 간 거리, pic 은 지금의 그림이다. moving 이 거짓이면 아무것도 새로 남지 않는다.
 * ground 는 발밑 바닥의 y 다. 판에서는 y 와 같고, 방에서 블록 위를 날아 넘는 동안에는 y 보다 아래다. 남은 것이 몇째 줄의 것인지는 이것으로 잰다.
 */
export interface Walker { x: number; y: number; ground: number; dx: number; dy: number; moving: boolean; tick: number; pic: Pic }
export interface Trail { step(w: Walker): void; under(g: Pen, w: Walker, near?: Near): void; over(g: Pen, w: Walker): void }

/** 조각을 뒤로 날리는 데 쓰는 이번 틱의 걸음. 방에서 훌쩍 건너뛸 때도 판에서 가장 빨리 걸을 때만큼만 친다 — 그대로 쓰면 조각이 엉뚱하게 멀리 튄다. */
const stride = (w: Walker): number => Math.max(-4, Math.min(4, w.dx));

interface Spot { x: number; y: number; ground: number; hor: boolean; id: number }
/** 지나온 길. 빨리 걸어도 점이 성겨지지 않고 길이도 거의 같다. 멈추면 꼬리가 따라붙는다. */
class Path {
  private spots: Spot[] = [];
  private id = 0;
  private readonly long: number;
  constructor(long: number) { this.long = long; }

  note(w: Walker): void {
    const n = w.moving ? Math.max(1, Math.ceil((Math.abs(w.dx) + Math.abs(w.dy)) / 3)) : 0, hor = Math.abs(w.dx) >= Math.abs(w.dy);
    for (let i = n - 1; i >= 0; i--) { const y = w.y - (w.dy * i) / n; this.spots.push({ x: w.x - (w.dx * i) / n, y, ground: y + w.ground - w.y, hor, id: this.id++ }); }
    const keep = w.moving ? this.long : Math.max(0, this.spots.length - 2);
    if (this.spots.length > keep) this.spots.splice(0, this.spots.length - keep);
  }

  /** 오래된 것부터. k 는 0(막 지난 자리) ~ 1(꼬리 끝). */
  each(near: Near | undefined, draw: (spot: Spot, k: number) => void): void {
    const n = this.spots.length;
    this.spots.forEach((spot, i) => { if (!near || near(spot.x, spot.ground)) draw(spot, 1 - (i + 1) / Math.max(n, this.long * 0.5)); });
  }
}

/** 간 거리를 재서 every 도트마다 한 번 알린다. */
class Pace {
  private far = 0;
  private readonly every: number;
  constructor(every: number) { this.every = every; }

  go(w: Walker): boolean {
    if (!w.moving) { this.far = this.every * 0.7; return false; }
    this.far += Math.abs(w.dx) + Math.abs(w.dy);
    if (this.far < this.every) return false;
    this.far %= this.every;
    return true;
  }
}

/** 지나온 자리에 남은 모습 하나. no 는 몇 번째로 남은 것인지. */
interface Ghost { x: number; y: number; ground: number; pic: Pic; born: number; no: number }

const BANDS = ['#ff86c4', '#ffc4e4', '#fff6d2', '#bfe6ff', '#b69bff'];
/** 별가루 꼬리: 다섯 색 띠가 너울거리며 따라오고 별이 떨어진다. */
class Ribbon implements Trail {
  private readonly path = new Path(36);
  private readonly bits = new Bits();
  private readonly pace = new Pace(11);

  step(w: Walker): void {
    this.bits.step(); this.path.note(w);
    if (!this.pace.go(w)) return;
    const big = Math.random() < 0.28;
    this.bits.add({ pic: big ? [STARS()[Math.floor(Math.random() * 3)]] : TWINKLES()[Math.floor(Math.random() * 4)], x: w.x - stride(w) * 4 + (Math.random() - 0.5) * 8, y: w.y - 8 - Math.random() * 28, base: w.ground, vx: -stride(w) * 0.12, vy: -0.25, fall: 0.012, life: big ? 46 : 38, rate: 5, sway: 1 });
  }

  under(g: Pen, w: Walker, near?: Near): void {
    this.path.each(near, ({ x, y, hor, id }, k) => {
      const off = Math.sin(id * 0.32 - w.tick * 0.1) * (0.6 + 3.4 * k), reach = 2.7 * (1 - k * k);
      BANDS.forEach((hex, b) => {
        if (Math.abs(b - 2) > reach || (k > 0.55 && (id + b) % 2)) return;
        if (hor) put(g, hex, x - 2, y - 21 + off + b * 2.4, 4, k > 0.7 ? 2 : 3); else put(g, hex, x - 6 + off + b * 2.4, y - 18, k > 0.7 ? 2 : 3, 4);
      });
    });
    this.bits.draw(g, near);
  }

  over(): void { /* 없다 */ }
}

const BLUE = '#2f63dc', RED = '#e2474b';
const TAGS = lazy(() => [numberTag(BLUE), numberTag(RED)]);
/** 어니언 스킨: 지난 석 장은 파랑, 다음 장은 빨강. 두 콤마마다 선이 떨린다. */
class Onion implements Trail {
  private readonly list: Ghost[] = [];
  private readonly pace = new Pace(19);
  private no = 0;
  private still = 0;

  step(w: Walker): void {
    this.still = w.moving ? 0 : this.still + 1;
    if (this.pace.go(w)) { this.list.push({ x: w.x, y: w.y, ground: w.ground, pic: w.pic, born: w.tick, no: this.no++ }); if (this.list.length > 3) this.list.shift(); }
    if (this.still > 0 && this.still % 9 === 0) this.list.shift();
  }

  under(g: Pen, w: Walker, near?: Near): void {
    const v = Math.floor(w.tick / 7) % 3, base = g.globalAlpha;
    const line = (pic: Pic, hex: string, paper: number, x: number, y: number, tag: Pic) => { g.drawImage(sketch(pic, hex, v, paper), Math.round(x) - 18, Math.round(y) - rise(pic) - 2); drawAt(g, tag, x, y - rise(pic) - 6); };
    this.list.forEach((o, i) => {
      if (near && !near(o.x, o.ground)) return;
      g.globalAlpha = base * [0.5, 0.75, 1][i + 3 - this.list.length];
      line(o.pic, BLUE, 0.62, o.x, o.y, TAGS()[0][o.no % 9]);
    });
    const nx = w.x + Math.sign(w.dx) * 19, ny = w.y + Math.sign(w.dy) * 17;
    if (w.moving && (!near || near(nx, ny + w.ground - w.y))) { g.globalAlpha = base * 0.85; line(w.pic, RED, 0.4, nx, ny, TAGS()[1][(this.no + 1) % 9]); }
    g.globalAlpha = base;
  }

  over(): void { /* 없다 */ }
}

/** 날리는 서류: 뒤로 팔랑팔랑 날아가 바닥에 깔렸다가 사라진다. */
class Papers implements Trail {
  private readonly bits = new Bits();
  private readonly pace = new Pace(13);

  step(w: Walker): void {
    this.bits.step();
    if (!this.pace.go(w)) return;
    const note = Math.random() < 0.34;
    this.bits.add({ pic: note ? [NOTES()[Math.floor(Math.random() * 3)]] : [SHEET()], x: w.x - stride(w) * 3, y: w.y - 16 - Math.random() * 14, vx: -stride(w) * (0.15 + Math.random() * 0.3) + (Math.random() - 0.5) * 0.5, vy: -0.9 - Math.random() * 0.8, fall: 0.06, drag: 0.985, floor: w.ground - 1 + (Math.random() - 0.5) * 9, sway: 2.5, flutter: 0.1 + Math.random() * 0.06, life: 74, fade: 0.25 });
  }

  under(g: Pen, _w: Walker, near?: Near): void { this.bits.draw(g, near); }
  over(): void { /* 없다 */ }
}

/** 붓질: 굵은 한 획이 뒤로 갈수록 갈라지고(비백) 먹물이 튄다. */
class Brush implements Trail {
  private readonly path = new Path(44);
  private readonly bits = new Bits();
  private readonly pace = new Pace(17);

  step(w: Walker): void {
    this.bits.step(); this.path.note(w);
    if (this.pace.go(w)) for (let i = 0; i < 2; i++) this.bits.add({ hex: INK, size: 1 + Math.floor(Math.random() * 3), x: w.x - stride(w) * 3, y: w.y - 14, vx: (Math.random() - 0.5) * 1.6 - stride(w) * 0.1, vy: -0.7 - Math.random(), fall: 0.12, floor: w.ground - 2 + Math.random() * 6, life: 58 });
  }

  under(g: Pen, _w: Walker, near?: Near): void {
    this.path.each(near, ({ x, y, hor, id }, k) => {
      const half = 8.4 * (1 - k) ** 0.42 + (rnd(id >> 1) - 0.5) * 1.6;
      for (let o = -9; o <= 9; o++) {
        if (Math.abs(o) > half) continue;
        const hair = rnd(o * 7.7 + 3.1);
        if (hair < k * 1.05 - 0.1 || (Math.abs(o) > half - 1.4 && rnd(id * 1.3 + o) < 0.35)) continue;
        const hex = hair > 0.86 ? '#5b5866' : hair > 0.68 ? '#37343f' : INK;
        if (hor) put(g, hex, x - 2, y - 15 + o, 4, 1); else put(g, hex, x + o, y - 14, 1, 4);
      }
    });
    this.bits.draw(g, near);
  }

  over(): void { /* 없다 */ }
}

/** 깃털: 흰빛 잔상과 천천히 내려앉는 깃털. */
class Feathers implements Trail {
  private glow: Ghost[] = [];
  private readonly bits = new Bits();
  private readonly pace = new Pace(15);
  private no = 0;

  step(w: Walker): void {
    this.bits.step(); this.glow = this.glow.filter((o) => w.tick < o.born + 20);
    if (w.moving && w.tick % 3 === 0) this.glow.push({ x: w.x, y: w.y, ground: w.ground, pic: w.pic, born: w.tick, no: this.no++ });
    if (!this.pace.go(w)) return;
    const plume = Math.random() < 0.72;
    this.bits.add(plume ? { pic: [Math.random() < 0.5 ? FEATHER() : FEATHER_R()], x: w.x - stride(w) * 3, y: w.y - 26 - Math.random() * 14, vx: -stride(w) * 0.12, vy: -0.5, fall: 0.022, drag: 0.98, floor: w.ground - 1 + (Math.random() - 0.5) * 8, sway: 5, life: 88 } : { pic: GOLD_TWINKLE(), x: w.x - stride(w) * 3, y: w.y - 10 - Math.random() * 30, base: w.ground, vy: -0.2, life: 34, rate: 5 });
  }

  under(g: Pen, w: Walker, near?: Near): void {
    for (const o of this.glow) if (!near || near(o.x, o.ground)) g.drawImage(dyed(o.pic, '#fff6d6', 0.94, Math.min(3, Math.max(0, Math.floor(((w.tick - o.born) / 20) * 4)))), Math.round(o.x) - 16, Math.round(o.y) - rise(o.pic));
    this.bits.draw(g, near);
  }

  over(): void { /* 없다 */ }
}

/** 따라오는 파리: 다섯 마리가 조금씩 늦게 쫓아오고, 지나온 자리에서 구린내가 오른다. */
class Flies implements Trail {
  private readonly flock = Array.from({ length: 5 }, (_, i) => ({ x: NaN, y: 0, seed: i * 1.7 }));
  private readonly past: { x: number; y: number }[] = [];
  private fumes: { x: number; y: number; ground: number; born: number; seed: number }[] = [];
  private readonly pace = new Pace(26);

  step(w: Walker): void {
    this.past.push({ x: w.x, y: w.y }); if (this.past.length > 60) this.past.shift();
    this.fumes = this.fumes.filter((o) => w.tick < o.born + 52);
    if (this.pace.go(w)) this.fumes.push({ x: w.x - stride(w) * 2, y: w.y - 4, ground: w.ground - 4, born: w.tick, seed: Math.random() * 6 });
    this.flock.forEach((f, i) => {
      const at = this.past[Math.max(0, this.past.length - 1 - (5 + i * 5))], tx = at.x + Math.sin(w.tick * 0.17 + f.seed * 3) * 9, ty = at.y - 26 + Math.cos(w.tick * 0.23 + f.seed * 5) * 12;
      if (Number.isNaN(f.x)) { f.x = tx; f.y = ty; }
      f.x += (tx - f.x) * 0.3; f.y += (ty - f.y) * 0.3;
    });
  }

  under(g: Pen, w: Walker, near?: Near): void {
    const base = g.globalAlpha;
    for (const o of this.fumes) {
      if (near && !near(o.x, o.ground)) continue;
      const k = Math.max(0, w.tick - o.born) / 52;
      g.globalAlpha = base * stepped(1.3 - k * 1.2); reek(g, o.x, o.y - k * 10, 8 + Math.min(1, k * 3) * 12, w.tick, o.seed);
    }
    g.globalAlpha = base;
  }

  over(g: Pen, w: Walker): void { for (const f of this.flock) if (!Number.isNaN(f.x)) fly(g, f.x, f.y, w.tick + f.seed * 7); }
}

const ARROW = lazy(() => art('k........ kk....... kwk...... kwwk..... kwwwk.... kwwwwk... kwwwwwk.. kwwwkkkk. kwkwk.... kk.kwk... k..kwk... ....kk...', { k: INK, w: '#ffffff' }));
const film = lazy(() => sheet(1, 1));
/** 렉: 화면이 굳은 듯 제 모습이 겹겹이 남는다. 뒤의 풍선과 방귀가 비치게 옅고(한솔 2026-12-24), 꼬리로 갈수록 더 옅다. 꼬리부터 하나씩 지워진다. */
class Lag implements Trail {
  private readonly list: Ghost[] = [];
  private readonly pace = new Pace(7);
  private no = 0;

  step(w: Walker): void {
    if (this.pace.go(w)) this.list.push({ x: Math.round(w.x), y: Math.round(w.y), ground: Math.round(w.ground), pic: w.pic, born: w.tick, no: this.no++ });
    if (this.list.length > 12 || (!w.moving && w.tick % 3 === 0)) this.list.shift();
  }

  /**
   * 겹친 데는 맨 위의 것만 남긴다 — 그대로 겹쳐 그리면 옅은 것들이 쌓여 도로 짙어진다. 줄마다 나눠 그릴 때도 다른 줄의 것이 위에 있는 자리는 도려내어,
   * 위아래로 걸어도 짙어지지 않는다.
   */
  under(g: Pen, _w: Walker, near?: Near): void {
    const first = this.list.findIndex((o) => !near || near(o.x, o.ground));
    if (first < 0) return;
    const list = this.list.slice(first).map((o, i) => ({ ...o, x: o.x - 16, y: o.y - rise(o.pic), here: !near || near(o.x, o.ground), alpha: 0.18 + 0.32 * ((first + i + 13 - this.list.length) / 12) })), shown = list.filter(({ here }) => here);
    const x0 = Math.min(...shown.map((o) => o.x)), y0 = Math.min(...shown.map((o) => o.y)), w = Math.max(...shown.map((o) => o.x + o.pic.width)) - x0, h = Math.max(...shown.map((o) => o.y + o.pic.height)) - y0, pen = film(), c = pen.canvas;
    if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); }
    pen.globalCompositeOperation = 'source-over'; pen.globalAlpha = 1; pen.clearRect(0, 0, w, h);
    for (const o of list) {
      if (o.x >= x0 + w || o.x + o.pic.width <= x0 || o.y >= y0 + h || o.y + o.pic.height <= y0) continue;
      pen.globalCompositeOperation = 'destination-out'; pen.globalAlpha = 1; pen.drawImage(o.pic, o.x - x0, o.y - y0);
      if (o.here) { pen.globalCompositeOperation = 'source-over'; pen.globalAlpha = o.alpha; pen.drawImage(o.pic, o.x - x0, o.y - y0); }
    }
    g.drawImage(c, 0, 0, w, h, x0, y0, w, h);
  }

  over(g: Pen, w: Walker): void { if (w.moving) g.drawImage(ARROW(), Math.round(w.x) + 8, Math.round(w.y) - 28); }
}

export const TRAILS: Readonly<Record<CrazySetId, () => Trail>> = {
  shalala: () => new Ribbon(), rough: () => new Onion(), papers: () => new Papers(), ink: () => new Brush(), holy: () => new Feathers(), stink: () => new Flies(), error: () => new Lag(),
};
