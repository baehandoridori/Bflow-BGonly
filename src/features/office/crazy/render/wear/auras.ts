/**
 * 몸: 캐릭터 둘레에 늘 따라다니는 것. back 은 사람보다 먼저, front 는 뒤에 그리고, body 가 있으면 사람을 그 모습으로 바꿔 그린다. 한 장마다 많이 찍는 것은
 * 돌아가는 장을 한 번씩만 구워 두고 돌려 쓴다 — 여덟 명이 모두 입어도 가볍게.
 */
import { INK } from '../crazyBrush.ts';
import { bigWings, halo } from './balls.ts';
import { CAN, CUP, GLASS, NOTES, STARS, TAU, drawAt, dyed, fly, lazy, line, oval, put, reek, rnd, sheet, sketch } from './kit.ts';
import type { Face, Pen, Pic } from './kit.ts';
import type { CrazySetId } from '../../crazyWear.ts';

/** 입은 사람. y 는 몸의 발(뛰어오르거나 탈것을 타면 그만큼 높다), ground 는 바닥의 발이다. 그림의 위 끝은 어느 때나 y 에서 46 위다. */
export interface Wearer { x: number; y: number; ground: number; face: Face; pic: Pic; now: number }
export interface Aura { back?(g: Pen, w: Wearer): void; body?(g: Pen, w: Wearer): void; front?(g: Pen, w: Wearer): void; /** 머리 위로 더 솟은 만큼(도트). 이름표가 그만큼 올라간다. */ crown?: number }

/** 허리를 도는 것들. 뒤에 있는 것은 뒤 차례에, 앞에 있는 것은 앞 차례에 부른다. */
function orbit(count: number, now: number, speed: number, rx: number, ry: number, front: boolean, fn: (i: number, dx: number, dy: number) => void): void {
  for (let i = 0; i < count; i++) { const a = now * speed + (i / count) * TAU; if ((Math.sin(a) >= 0) === front) fn(i, Math.cos(a) * rx, Math.sin(a) * ry); }
}
/** 사람 그림을 제자리에. grow 는 그 그림이 사방으로 더 큰 만큼. */
const at = (g: Pen, w: Wearer, pic: Pic, dx = 0, grow = 0): void => { g.drawImage(pic, Math.round(w.x) - 16 - grow + dx, Math.round(w.y) - 46 - grow); };
/** 돌아가는 그림 many 장을 처음 쓸 때 한 장씩 굽는다. (cx, cy)는 그림 안의 기준점이다. */
function reel(many: number, w: number, h: number, cx: number, cy: number, paint: (g: Pen, x: number, y: number, frame: number) => void): (g: Pen, x: number, y: number, frame: number) => void {
  const made: Pic[] = [];
  return (g, x, y, frame) => {
    const f = ((Math.floor(frame) % many) + many) % many;
    if (!made[f]) { const pen = sheet(w, h); paint(pen, cx, cy, f); made[f] = pen.canvas; }
    g.drawImage(made[f], Math.round(x) - cx, Math.round(y) - cy);
  };
}

const RX = 20, RY = 8.6;
const ring = reel(1, 46, 24, 23, 12, (g, x, y) => {
  g.globalAlpha = 0.3; oval(g, '#ffd3ec', x, y, RX - 1, RY - 1); g.globalAlpha = 1;
  for (let a = 0; a < TAU; a += 0.04) put(g, '#ff86c4', x + Math.cos(a) * RX, y + Math.sin(a) * RY);
});
/** 요술 원 */
function circle(g: Pen, { x, ground, now }: Wearer): void {
  const cy = ground - 2, turn = now * 0.022;
  ring(g, x, cy, 0);
  const tip = Array.from({ length: 5 }, (_, i) => { const a = turn + (i * 2 * TAU) / 5; return [x + Math.cos(a) * (RX - 3), cy + Math.sin(a) * (RY - 1.4)] as const; });
  tip.forEach(([ax, ay], i) => { const [bx, by] = tip[(i + 1) % 5]; line(g, '#fff6d2', ax, ay, bx, by); });
  for (let i = 0; i < 10; i++) { const a = -turn * 1.6 + (i / 10) * TAU; put(g, i % 2 ? '#ffe27a' : '#b69bff', x + Math.cos(a) * (RX + 3), cy + Math.sin(a) * (RY + 1.6), 2, 1); }
}
const stars = (g: Pen, { x, y, now }: Wearer, front: boolean): void => orbit(3, now, 0.055, 21, 7, front, (i, dx, dy) => {
  for (let k = 1; k < 5; k++) { const a = now * 0.055 + (i / 3) * TAU - k * 0.16; put(g, ['#ffe9a8', '#ffc4e4', '#d9c4ff'][i], x + Math.cos(a) * 21, y - 19 + Math.sin(a) * 7, k < 3 ? 2 : 1, k < 3 ? 2 : 1); }
  drawAt(g, STARS()[i], x + dx, y - 19 + dy);
});

const BLUE = '#2f63dc', RED = '#e2474b';
/** 뼈대 선: 머리의 십자와 등뼈 · 관절. 두 콤마마다 떨린다. */
function bones(g: Pen, { x, y, face, now }: Wearer): void {
  const v = Math.floor(now / 7) % 3, j = (n: number) => (rnd(n + v * 13) - 0.5) * 1.6, hx = x + j(1), hy = y - 32.5 + j(2);
  for (let a = 0; a < TAU; a += 0.08) put(g, RED, hx + Math.cos(a) * 11.4, hy + Math.sin(a) * 11.2);
  if (face !== 'U') {
    const side = face === 'L' ? -5 : face === 'R' ? 5 : 0;
    for (let t = -1; t <= 1; t += 0.09) { put(g, RED, hx + side * Math.sqrt(Math.max(0, 1 - t * t)) + j(3) * 0.3, hy + t * 11); put(g, RED, hx + t * 11, hy + 8 + Math.sqrt(Math.max(0, 1 - t * t)) * 1.5); }
  }
  const joint = (px: number, py: number) => { put(g, '#fbfaf4', px - 1, py - 1, 3, 3); put(g, RED, px - 1, py - 2, 3, 1); put(g, RED, px - 1, py + 2, 3, 1); put(g, RED, px - 2, py - 1, 1, 3); put(g, RED, px + 2, py - 1, 1, 3); };
  line(g, RED, x, y - 21, x + j(4), y - 9);
  for (const s of [-1, 1]) { line(g, RED, x + s * 5, y - 7, x + s * 5, y - 2); joint(x + s * 8, y - 19); joint(x + s * 5, y - 8); }
}

const snack = lazy(() => [CUP(), NOTES()[0], CAN(), NOTES()[1]]);
/** 카페인 수혈: 커피 · 메모 · 캔이 허리를 돈다. */
const desk = (g: Pen, { x, y, now }: Wearer, front: boolean): void => orbit(4, now, 0.042, 23, 8, front, (i, dx, dy) => {
  const px = x + dx, py = y - 20 + dy + Math.sin(now * 0.09 + i * 2) * 1.5;
  if (i === 0) for (let s = 0; s < 7; s++) if ((s + (now >> 3)) % 3) put(g, '#ffffff', px + Math.sin(s * 0.8 + now * 0.1) * 1.6, py - 7 - s);
  drawAt(g, snack()[i], px, py);
});

const TURN = 60, WIND = 52;
/** 발밑에 한 붓으로 그은 동그라미. 끝으로 갈수록 갈라진다. */
const enso = reel(TURN, 50, 26, 24, 13, (g, x, y, f) => {
  for (let s = 0; s < 1; s += 0.0045) {
    const a = s * TAU * 0.93 + (f / TURN) * TAU, thick = 5.4 * Math.min(1, s * 14 + 0.3) * (1 - s * 0.45);
    for (let t = 0; t < thick; t++) if (rnd(Math.floor(t) * 3.7 + 1.3) > s * 1.15 - 0.3) put(g, rnd(t * 9.1) > 0.7 ? '#403d4a' : INK, x + Math.cos(a) * (21 - t), y + Math.sin(a) * (21 - t) * 0.43, 2, 1);
  }
});
/** 먹 기운: 붓 자국 두 가닥이 몸을 감고 오른다. */
const coils = [false, true].map((front) => reel(WIND, 72, 84, 36, 76, (g, x, y, f) => {
  for (let i = 0; i < 2; i++) {
    const head = ((f / WIND + i / 2) % 1) * 1.95;
    for (let u = Math.max(0, head - 0.95); u < Math.min(1, head); u += 0.007) {
      const a = u * 8.2 + i * Math.PI, old = (head - u) / 0.95;
      if ((Math.sin(a) >= 0) !== front) continue;
      const r = 22 - 6 * u, thick = 5.6 * Math.min(1, (head - u) * 8 + 0.2) * (1 - old * 0.8);
      for (let t = 0; t < thick; t++) if (rnd(Math.floor(t) * 5.3 + i * 7) > old * 1.15 - 0.2) put(g, t >= thick - 1 && old > 0.25 ? '#4a4756' : INK, x + Math.cos(a) * r, y - 8 - u * 44 + Math.sin(a) * r * 0.32 + t - thick / 2, 2, 1);
    }
    if (front && head < 1.05) for (let k = 0; k < 5; k++) { const a = head * 8.2 + i * Math.PI, r = 24 + rnd(k + i * 5) * 7; if (Math.sin(a) >= 0) put(g, INK, x + Math.cos(a) * r, y - 8 - head * 44 + Math.sin(a) * r * 0.32 + (rnd(k * 3) - 0.5) * 12, 1 + (k % 2), 1 + (k % 2)); }
  }
}));

/** 머리 뒤에서 도는 햇살. 멀어질수록 옅다. 다섯에 하나씩 되풀이되므로 서른 장이면 된다. */
const rays = reel(30, 65, 65, 32, 32, (g, cx, cy, f) => {
  const turn = (f / 150) * TAU;
  for (let y = -32; y <= 32; y++) for (let x = -32; x <= 32; x++) {
    const r = Math.hypot(x, y); if (r < 9 || r >= 32) continue;
    const u = ((Math.atan2(y, x) - turn) / TAU) * 10, k = Math.round(u); if (Math.abs(u - k) > 0.215 || (k % 2 === 0 && r >= 26)) continue;
    g.globalAlpha = r < 19 ? 0.85 : r < 25 ? 0.55 : 0.26; g.fillStyle = k % 2 ? '#fff3c4' : '#ffffff'; g.fillRect(x + cx, y + cy, 1, 1);
  }
});

export const AURAS: Readonly<Record<CrazySetId, Aura>> = {
  shalala: { back(g, w) { circle(g, w); stars(g, w, false); }, front(g, w) { stars(g, w, true); } },
  rough: {
    body(g, w) { const v = Math.floor(w.now / 7) % 3, base = g.globalAlpha; at(g, w, dyed(w.pic, '#fbfaf4', 1)); g.globalAlpha = base * 0.6; at(g, w, w.pic); g.globalAlpha = base; at(g, w, sketch(w.pic, BLUE, v), 0, 2); },
    front: bones,
  },
  papers: { back(g, w) { desk(g, w, false); }, /* 카페인에 손이 떨린다 */ body(g, w) { at(g, w, w.pic, Math.floor(w.now / 3) % 2 && w.now % 90 < 56 ? 1 : 0); }, front(g, w) { desk(g, w, true); } },
  ink: { back(g, w) { enso(g, w.x, w.ground - 2, (w.now * 0.012 * TURN) / TAU); coils[0](g, w.x, w.y, w.now / 2); }, front(g, w) { coils[1](g, w.x, w.y, w.now / 2); } },
  holy: {
    crown: 6,
    back(g, { x, y, face, now }) {
      rays(g, x, y - 32, (now * 0.009 * 150) / TAU);
      bigWings(g, x, y - 21, face === 'R' ? 'left' : face === 'L' ? 'right' : 'both', now); halo(g, x, y - 48, 9, 'back');
    },
    front(g, { x, y }) { halo(g, x, y - 48, 9, 'front'); },
  },
  stink: {
    body(g, w) { at(g, w, dyed(w.pic, '#93b02f', 0.3)); },
    front(g, { x, y, now }) { reek(g, x - 19, y - 12, 20, now, 0); reek(g, x + 1, y - 45, 13, now, 2.1); reek(g, x + 17, y - 9, 22, now, 4.4); for (let i = 0; i < 4; i++) fly(g, x + Math.sin(now * (0.06 + i * 0.013) + i * 2) * 19, y - 28 + Math.cos(now * (0.083 + i * 0.011) + i * 1.3) * 17, now + i * 5); },
  },
  error: {
    crown: 13,
    body(g, { x, y, pic, now }) {
      const bad = now % 74 < 26, beat = Math.floor(now / 5), wash = dyed(pic, '#ffffff', 0.4), X = Math.round(x) - 16, Y = Math.round(y) - 46, base = g.globalAlpha;
      for (let s = 0; s * 6 < pic.height; s++) {
        const off = bad && rnd(s * 3 + beat) > 0.35 ? Math.round((rnd(s * 7 + beat * 3) - 0.5) * 13) : 0, cut = (p: Pic, dx: number) => g.drawImage(p, 0, s * 6, 32, 6, X + dx, Y + s * 6, 32, 6);
        if (off) { g.globalAlpha = base * 0.75; cut(dyed(pic, '#22d3ee', 1), off - 3); cut(dyed(pic, '#ff3fa4', 1), off + 3); g.globalAlpha = base; }
        cut(wash, off);
      }
    },
    front(g, { x, y, now }) {
      const turn = now % 90 < 14 ? (now % 90) / 14 : 0, pic = GLASS(); // 모래시계가 넘어간다
      g.save(); g.translate(Math.round(x), Math.round(y) - 53); g.rotate(turn * Math.PI); g.drawImage(pic, -(pic.width >> 1), -(pic.height >> 1)); g.restore();
    },
  },
};
