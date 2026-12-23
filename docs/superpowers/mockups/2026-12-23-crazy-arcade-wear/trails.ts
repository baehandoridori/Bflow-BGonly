// 샤샤샥: 지나온 자리에 남는 것. step 은 한 틱마다, under 는 사람보다 먼저, over 는 사람 뒤에 그린다.
import { Bits, FEATHER, FEATHER_R, GOLD_TWINKLE, HEART, INK, NOTES, SHEET, STARS, TAU, TWINKLES, art, drawAt, dyed, flame, fly, numberTag, oval, put, reek, rnd, sheet, sketch, stepped } from './kit.ts';
import type { Face, Pen, Pic } from './kit.ts';

export interface Walker { x: number; /** 발의 자리 */ y: number; dx: number; dy: number; moving: boolean; face: Face; walked: number; tick: number; pic: Pic }
export interface Trail { step(w: Walker): void; under(g: Pen, w: Walker): void; over(g: Pen, w: Walker): void }

interface Spot { x: number; y: number; hor: boolean; id: number }
/** 지나온 길. 멈추면 꼬리가 따라붙는다. */
class Path {
  spots: Spot[] = []; private id = 0;
  constructor(readonly long: number) {}
  note(w: Walker): void {
    if (w.moving) this.spots.push({ x: w.x, y: w.y, hor: w.dx !== 0, id: this.id++ });
    const keep = w.moving ? this.long : Math.max(0, this.spots.length - 2);
    if (this.spots.length > keep) this.spots.splice(0, this.spots.length - keep);
  }
  /** 오래된 것부터. k 는 0(막 지난 자리) ~ 1(꼬리 끝). */
  each(fn: (spot: Spot, k: number) => void): void { const n = this.spots.length; this.spots.forEach((s, i) => fn(s, 1 - (i + 1) / Math.max(n, this.long * 0.5))); }
}
/** 간 거리를 재서 every 도트마다 한 번 알린다. */
class Pace { private far = 0; constructor(readonly every: number) {} go(w: Walker): boolean { if (!w.moving) { this.far = this.every * 0.7; return false; } this.far += Math.abs(w.dx) + Math.abs(w.dy); if (this.far < this.every) return false; this.far -= this.every; return true; } }
interface Ghost { x: number; y: number; pic: Pic; born: number; no: number }

/** 지금 게임에 있는 것: 제 색을 입은 모습이 도트가 성겨지며 사라진다. */
class Plain implements Trail {
  private list: Ghost[] = []; private life = 20; private no = 0;
  constructor(readonly hex = '#ad98ff', readonly mix = 0.5) {}
  step(w: Walker): void { this.list = this.list.filter((o) => w.tick < o.born + this.life); if (w.moving && w.tick % 3 === 0) this.list.push({ x: w.x, y: w.y, pic: w.pic, born: w.tick, no: this.no++ }); }
  under(g: Pen, w: Walker): void { for (const o of this.list) g.drawImage(dyed(o.pic, this.hex, this.mix, Math.min(3, Math.floor(((w.tick - o.born) / this.life) * 4))), Math.round(o.x) - 16, Math.round(o.y) - 46); }
  over(): void { /* 없다 */ }
}

const BANDS = ['#ff86c4', '#ffc4e4', '#fff6d2', '#bfe6ff', '#b69bff'];
/** 별가루 꼬리: 다섯 색 띠가 너울거리며 따라오고 별이 떨어진다. */
class Ribbon implements Trail {
  private path = new Path(36); private bits = new Bits(); private pace = new Pace(11);
  step(w: Walker): void {
    this.bits.step(); this.path.note(w);
    if (!this.pace.go(w)) return;
    const big = Math.random() < 0.28;
    this.bits.add({ pic: big ? [STARS[Math.floor(Math.random() * 3)]] : TWINKLES[Math.floor(Math.random() * 4)], x: w.x - w.dx * 4 + (Math.random() - 0.5) * 8, y: w.y - 8 - Math.random() * 28, vx: -w.dx * 0.12, vy: -0.25, fall: 0.012, life: big ? 46 : 38, rate: 5, sway: 1 });
  }
  under(g: Pen, w: Walker): void {
    this.path.each(({ x, y, hor, id }, k) => {
      const off = Math.sin(id * 0.32 - w.tick * 0.1) * (0.6 + 3.4 * k), reach = 2.7 * (1 - k * k);
      BANDS.forEach((hex, b) => {
        if (Math.abs(b - 2) > reach || (k > 0.55 && (id + b) % 2)) return;
        if (hor) put(g, hex, x - 2, y - 21 + off + b * 2.4, 4, k > 0.7 ? 2 : 3); else put(g, hex, x - 6 + off + b * 2.4, y - 18, k > 0.7 ? 2 : 3, 4);
      });
    });
  }
  over(g: Pen): void { this.bits.draw(g); }
}

const BLUE = '#2f63dc', RED = '#e2474b';
const TAGS = [numberTag(BLUE), numberTag(RED)];
/** 어니언 스킨: 지난 석 장은 파랑, 다음 장은 빨강. 두 콤마마다 선이 떨린다. */
class Onion implements Trail {
  private list: Ghost[] = []; private pace = new Pace(19); private no = 0; private still = 0;
  step(w: Walker): void {
    this.still = w.moving ? 0 : this.still + 1;
    if (this.pace.go(w)) { this.list.push({ x: w.x, y: w.y, pic: w.pic, born: w.tick, no: this.no++ }); if (this.list.length > 3) this.list.shift(); }
    if (this.still > 0 && this.still % 9 === 0) this.list.shift();
  }
  under(g: Pen, w: Walker): void {
    const v = Math.floor(w.tick / 7) % 3;
    this.list.forEach((o, i) => { g.globalAlpha = [0.5, 0.75, 1][i + 3 - this.list.length]; g.drawImage(sketch(o.pic, BLUE, v, 0.62), Math.round(o.x) - 18, Math.round(o.y) - 48); drawAt(g, TAGS[0][o.no % 9], o.x, o.y - 52); });
    g.globalAlpha = 1;
    if (!w.moving) return;
    const sx = Math.sign(w.dx), sy = Math.sign(w.dy), nx = Math.round(w.x + sx * 19), ny = Math.round(w.y + sy * 17);
    g.globalAlpha = 0.85; g.drawImage(sketch(w.pic, RED, v, 0.4), nx - 18, ny - 48); drawAt(g, TAGS[1][(this.no + 1) % 9], nx, ny - 52); g.globalAlpha = 1;
  }
  over(): void { /* 없다 */ }
}

/** 날리는 서류: 뒤로 팔랑팔랑 날아가 바닥에 깔렸다가 사라진다. */
class Papers implements Trail {
  private bits = new Bits(); private pace = new Pace(13);
  step(w: Walker): void {
    this.bits.step();
    if (!this.pace.go(w)) return;
    const note = Math.random() < 0.34;
    this.bits.add({ pic: note ? [NOTES[Math.floor(Math.random() * 3)]] : [SHEET], x: w.x - w.dx * 3, y: w.y - 16 - Math.random() * 14, vx: -w.dx * (0.15 + Math.random() * 0.3) + (Math.random() - 0.5) * 0.5, vy: -0.9 - Math.random() * 0.8, fall: 0.06, drag: 0.985, floor: w.y - 1 + (Math.random() - 0.5) * 9, sway: 2.5, flutter: 0.1 + Math.random() * 0.06, life: 74, fade: 0.25 });
  }
  under(g: Pen): void { this.bits.draw(g); }
  over(): void { /* 없다 */ }
}

/** 붓질: 굵은 한 획이 뒤로 갈수록 갈라지고(비백) 먹물이 튄다. */
class Brush implements Trail {
  private path = new Path(44); private bits = new Bits(); private pace = new Pace(17);
  step(w: Walker): void {
    this.bits.step(); this.path.note(w);
    if (this.pace.go(w)) for (let i = 0; i < 2; i++) this.bits.add({ hex: INK, size: 1 + Math.floor(Math.random() * 3), x: w.x - w.dx * 3, y: w.y - 14, vx: (Math.random() - 0.5) * 1.6 - w.dx * 0.1, vy: -0.7 - Math.random(), fall: 0.12, floor: w.y - 2 + Math.random() * 6, life: 58 });
  }
  under(g: Pen): void {
    this.path.each(({ x, y, hor, id }, k) => {
      const half = 8.4 * (1 - k) ** 0.42 + (rnd(id >> 1) - 0.5) * 1.6;
      for (let o = -9; o <= 9; o++) {
        if (Math.abs(o) > half) continue;
        const hair = rnd(o * 7.7 + 3.1);
        if (hair < k * 1.05 - 0.1 || (Math.abs(o) > half - 1.4 && rnd(id * 1.3 + o) < 0.35)) continue;
        const hex = hair > 0.86 ? '#5b5866' : hair > 0.68 ? '#37343f' : INK;
        if (hor) put(g, hex, x - 2, y - 15 + o, 4, 1); else put(g, hex, x + o, y - 14, 1, 4);
      }
    });
    this.bits.draw(g);
  }
  over(): void { /* 없다 */ }
}

/** 불 발자국: 밟은 자리마다 불이 붙었다가 잦아든다. */
class Embers implements Trail {
  private list: { x: number; y: number; born: number; tall: number; seed: number }[] = []; private pace = new Pace(9); private bits = new Bits(); private n = 0;
  step(w: Walker): void {
    this.bits.step(); this.list = this.list.filter((o) => w.tick < o.born + 44);
    if (!this.pace.go(w)) return;
    const side = this.n++ % 2 ? 3 : -3, up = w.dx === 0;
    this.list.push({ x: w.x - w.dx * 2 + (up ? side : 0), y: w.y - (up ? 0 : 1) + (up ? 0 : side), born: w.tick, tall: 21 + Math.random() * 6, seed: Math.random() });
    this.bits.add({ hex: Math.random() < 0.5 ? '#ffce4a' : '#ff7a2a', size: 1 + Math.floor(Math.random() * 2), x: w.x + (Math.random() - 0.5) * 10, y: w.y - 6, vy: -0.7 - Math.random() * 0.6, vx: (Math.random() - 0.5) * 0.5, sway: 1.5, life: 36 });
  }
  under(g: Pen, w: Walker): void {
    g.globalAlpha = 0.3;
    for (const o of this.list) { const k = (w.tick - o.born) / 44; oval(g, '#ff8a2a', o.x, o.y, 9 * (1 - k), 3.6 * (1 - k)); }
    g.globalAlpha = 1;
    for (const o of [...this.list].sort((a, b) => a.y - b.y)) { const k = (w.tick - o.born) / 44; flame(g, o.x, o.y, o.tall * Math.min(1, 0.4 + (w.tick - o.born) / 6) * (1 - k) ** 0.75, o.seed, w.tick); }
  }
  over(g: Pen): void { this.bits.draw(g); }
}

/** 깃털: 흰빛 잔상과 천천히 내려앉는 깃털. */
class Feathers implements Trail {
  private glow = new Plain('#fff6d6', 0.94); private bits = new Bits(); private pace = new Pace(15);
  step(w: Walker): void {
    this.glow.step(w); this.bits.step();
    if (!this.pace.go(w)) return;
    const plume = Math.random() < 0.72;
    this.bits.add(plume ? { pic: [Math.random() < 0.5 ? FEATHER : FEATHER_R], x: w.x - w.dx * 3, y: w.y - 26 - Math.random() * 14, vx: -w.dx * 0.12, vy: -0.5, fall: 0.022, drag: 0.98, floor: w.y - 1 + (Math.random() - 0.5) * 8, sway: 5, life: 88 } : { pic: GOLD_TWINKLE, x: w.x - w.dx * 3, y: w.y - 10 - Math.random() * 30, vy: -0.2, life: 34, rate: 5 });
  }
  under(g: Pen, w: Walker): void { this.glow.under(g, w); }
  over(g: Pen): void { this.bits.draw(g); }
}

/** 따라오는 파리: 다섯 마리가 조금씩 늦게 쫓아오고, 지나온 자리에서 구린내가 오른다. */
class Flies implements Trail {
  private flock = Array.from({ length: 5 }, (_, i) => ({ x: NaN, y: 0, seed: i * 1.7 })); private past: { x: number; y: number }[] = [];
  private fumes: { x: number; y: number; born: number; seed: number }[] = []; private pace = new Pace(26);
  step(w: Walker): void {
    this.past.push({ x: w.x, y: w.y }); if (this.past.length > 60) this.past.shift();
    this.fumes = this.fumes.filter((o) => w.tick < o.born + 52);
    if (this.pace.go(w)) this.fumes.push({ x: w.x - w.dx * 2, y: w.y - 4, born: w.tick, seed: Math.random() * 6 });
    this.flock.forEach((f, i) => {
      const at = this.past[Math.max(0, this.past.length - 1 - (5 + i * 5))], tx = at.x + Math.sin(w.tick * 0.17 + f.seed * 3) * 9, ty = at.y - 26 + Math.cos(w.tick * 0.23 + f.seed * 5) * 12;
      if (Number.isNaN(f.x)) { f.x = tx; f.y = ty; }
      f.x += (tx - f.x) * 0.3; f.y += (ty - f.y) * 0.3;
    });
  }
  under(g: Pen, w: Walker): void {
    for (const o of this.fumes) { const k = (w.tick - o.born) / 52; g.globalAlpha = stepped(1.3 - k * 1.2); reek(g, o.x, o.y - k * 10, 8 + Math.min(1, k * 3) * 12, w.tick, o.seed); }
    g.globalAlpha = 1;
  }
  over(g: Pen, w: Walker): void { for (const f of this.flock) if (!Number.isNaN(f.x)) fly(g, f.x, f.y, w.tick + f.seed * 7); }
}

const ARROW = art('k........ kk....... kwk...... kwwk..... kwwwk.... kwwwwk... kwwwwwk.. kwwwkkkk. kwkwk.... kk.kwk... k..kwk... ....kk...', { k: INK, w: '#ffffff' });
/** 겹쳐 그린 모습들. 겹쳐도 짙어지지 않고 맨 위의 것만 그 옅기로 남아, 뒤의 풍선 · 방귀가 늘 비친다. */
const film = sheet(1, 1);
function veil(g: Pen, list: readonly { x: number; y: number; pic: Pic; alpha: number }[]): void {
  if (list.length === 0) return;
  const x0 = Math.min(...list.map((o) => o.x)), y0 = Math.min(...list.map((o) => o.y)), w = Math.max(...list.map((o) => o.x + o.pic.width)) - x0, h = Math.max(...list.map((o) => o.y + o.pic.height)) - y0, c = film.canvas;
  if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); }
  film.globalCompositeOperation = 'source-over'; film.globalAlpha = 1; film.clearRect(0, 0, w, h);
  for (const o of list) {
    film.globalCompositeOperation = 'destination-out'; film.globalAlpha = 1; film.drawImage(o.pic, o.x - x0, o.y - y0);
    film.globalCompositeOperation = 'source-over'; film.globalAlpha = o.alpha; film.drawImage(o.pic, o.x - x0, o.y - y0);
  }
  g.drawImage(c, 0, 0, w, h, x0, y0, w, h);
}
/** 렉: 화면이 굳은 듯 제 모습이 겹겹이 남는다. 앞이 비치게 옅고, 꼬리로 갈수록 더 옅다. 꼬리부터 하나씩 지워진다. */
class Lag implements Trail {
  private list: Ghost[] = []; private pace = new Pace(7); private no = 0;
  step(w: Walker): void { if (this.pace.go(w)) this.list.push({ x: w.x, y: w.y, pic: w.pic, born: w.tick, no: this.no++ }); if (this.list.length > 12 || (!w.moving && w.tick % 3 === 0)) this.list.shift(); }
  under(g: Pen): void { const n = this.list.length; veil(g, this.list.map((o, i) => ({ x: Math.round(o.x) - 16, y: Math.round(o.y) - 46, pic: o.pic, alpha: 0.18 + 0.32 * ((i + 13 - n) / 12) }))); }
  over(g: Pen, w: Walker): void { if (w.moving) g.drawImage(ARROW, Math.round(w.x) + 8, Math.round(w.y) - 28); }
}

export const TRAILS: Readonly<Record<string, () => Trail>> = {
  plain: () => new Plain(), shalala: () => new Ribbon(), rough: () => new Onion(), papers: () => new Papers(), ink: () => new Brush(), fire: () => new Embers(), holy: () => new Feathers(), stink: () => new Flies(), error: () => new Lag(),
};
export { HEART, TAU };
