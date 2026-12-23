/** 판 위의 짧은 효과: 튀는 조각 · 떠오르는 말 · 날아가는 그림 · 흔들림. 때는 모두 판의 틱으로 재서, 멈추면 같이 멈춘다. 자리는 도트다. */
import { CRAZY_TPS } from '../rules/types.ts';
import type { CrazyArtKey } from './crazyArt.ts';

interface Bit { x: number; y: number; vx: number; vy: number; fall: number; size: number; color: string; born: number; life: number }
interface Flyer { image: HTMLCanvasElement; x: number; y: number; vx: number; vy: number; spin: number; born: number; life: number }
/** 먹힌 아이템: 놓여 있던 자리(from)에서 먹은 사람의 몸(x, y)으로 빨려 들어간다. */
interface Gulp { image: HTMLCanvasElement; seat: number; fromX: number; fromY: number; x: number; y: number; born: number }
/** seat: 누구의 머리 위에 뜨는지. up: 한꺼번에 뜬 앞말 위로 비킨 높이. icon: 주운 아이템의 그림 — 있으면 이름표 같은 딱지로 뜬다. */
export interface CrazyWord { seat: number; text: string; x: number; y: number; up: number; color: string; born: number; icon?: CrazyArtKey }

/** 떠오르는 말이 보이는 틱. */
export const WORD_LIFE = 54;
/** 이보다 위에서 뜨기 시작하면 판의 위 끝에 걸려 이름을 벗어나지 못한다(도트). */
const WORD_ROOM = 18;
/** 말 한 줄과 딱지 한 장의 높이(도트) · 먹힌 아이템이 빨려 들어가는 틱. */
const LINE = 11, NOTE = 16, GULP = 8;

export class CrazyFx {
  private bits: Bit[] = [];
  private flyers: Flyer[] = [];
  private gulps: Gulp[] = [];
  private words: CrazyWord[] = [];
  private quake = { from: -99, size: 0 };

  clear(): void { this.bits = []; this.flyers = []; this.gulps = []; this.words = []; this.quake = { from: -99, size: 0 }; }

  /** (x, y)에서 조각이 튄다. speed 는 초당 도트, fall 은 떨어지는 세기. */
  burst(tick: number, x: number, y: number, colors: readonly string[], count: number, speed = 70, fall = 260): void {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random(), pace = speed * (0.5 + Math.random() * 0.7);
      this.bits.push({
        x: x + (Math.random() - 0.5) * 10, y: y + (Math.random() - 0.5) * 8, vx: Math.cos(angle) * pace, vy: Math.sin(angle) * pace * 0.7 - (fall ? 60 : 0),
        fall, size: 1 + Math.floor(Math.random() * 3), color: colors[i % colors.length], born: tick, life: 20 + Math.random() * 18,
      });
    }
  }

  /** 머리 위에 뜨는 말. 그 사람의 앞말은 사라지고, 한꺼번에 뜨는 말은 위로 쌓인다. */
  say(tick: number, seat: number, x: number, y: number, text: string, color = '#ffffff', icon?: CrazyArtKey): void {
    this.words = this.words.filter((word) => word.seat !== seat || word.born === tick);
    const up = this.words.reduce((sum, word) => sum + (word.seat !== seat ? 0 : word.icon ? NOTE : LINE), 0);
    this.words.push({ seat, text, x, y: y - up, up, color, born: tick, icon });
  }

  /** 그 사람이 지금 선 자리: 이름표 위(x, y)와 몸 가운데(mid). 떠 있는 말과 먹힌 아이템이 따라간다. */
  follow(seat: number, x: number, y: number, mid: number): void {
    for (const word of this.words) if (word.seat === seat) { word.x = x; word.y = y - word.up; }
    for (const gulp of this.gulps) if (gulp.seat === seat) { gulp.x = x; gulp.y = mid; }
  }

  /** 그림 하나가 빙글빙글 돌며 날아간다. */
  fling(tick: number, image: HTMLCanvasElement, x: number, y: number, vx: number, vy: number): void {
    this.flyers.push({ image, x, y, vx, vy, spin: vx < 0 ? -9 : 9, born: tick, life: 50 });
  }

  /** (x, y)에 놓여 있던 아이템이 줄어들며 그 사람에게 빨려 들어간다. */
  gulp(tick: number, seat: number, image: HTMLCanvasElement, x: number, y: number): void { this.gulps.push({ image, seat, fromX: x, fromY: y, x, y, born: tick }); }

  shake(tick: number, size: number): void { if (tick - this.quake.from > 10 || size >= this.quake.size) this.quake = { from: tick, size }; }

  /** 지금 화면이 얼마나 밀려 있는지(도트). */
  offset(now: number): readonly [number, number] {
    const left = 1 - (now - this.quake.from) / 12;
    if (left <= 0 || left > 1) return [0, 0];
    return [Math.round(Math.sin(now * 2.7) * this.quake.size * left), Math.round(Math.cos(now * 3.3) * this.quake.size * left)];
  }

  draw(g: CanvasRenderingContext2D, now: number): void {
    this.bits = this.bits.filter((b) => now < b.born + b.life);
    this.flyers = this.flyers.filter((f) => now < f.born + f.life);
    for (const b of this.bits) {
      if (now < b.born) continue; // 조금 뒤에 튈 조각
      const t = (now - b.born) / CRAZY_TPS;
      g.fillStyle = b.color;
      g.fillRect(Math.round(b.x + b.vx * t), Math.round(b.y + b.vy * t + b.fall * t * t), b.size, b.size);
    }
    this.gulps = this.gulps.filter((one) => now < one.born + GULP);
    for (const { image, fromX, fromY, x, y, born } of this.gulps) {
      const t = Math.max(0, now - born) / GULP, size = 1 - 0.7 * t, w = Math.round(image.width * size), h = Math.round(image.height * size);
      g.drawImage(image, Math.round(fromX + (x - fromX) * t - w / 2), Math.round(fromY + (y - fromY) * t - h / 2), w, h);
    }
    for (const f of this.flyers) {
      const t = (now - f.born) / CRAZY_TPS;
      g.save();
      g.translate(Math.round(f.x + f.vx * t), Math.round(f.y + f.vy * t + 150 * t * t));
      g.rotate(Math.round(f.spin * t / (Math.PI / 8)) * (Math.PI / 8));
      g.globalAlpha = Math.min(1, (f.born + f.life - now) / 14);
      g.drawImage(f.image, -(f.image.width >> 1), -(f.image.height >> 1));
      g.restore();
    }
  }

  /** 지금 떠 있는 말. 도트 그림판이 아니라 큰 그림판에 쓴다. */
  spoken(now: number): readonly CrazyWord[] { return (this.words = this.words.filter((w) => now < w.born + WORD_LIFE)); }

  /** 이름을 잠깐 빼 둘 사람: 맨 윗줄이라 떠 있는 말이 이름을 가린다. */
  hushed(now: number): number[] { return this.spoken(now).filter((word) => word.y < WORD_ROOM).map((word) => word.seat); }
}
