/**
 * 거대 명훈카와의 몸짓: 움츠렸다가 뛰고, 납작하게 내려앉고, 맞으면 움찔하고, 졸릴수록 처지다가 잠든다. 셈(bossPose)은 순수하고,
 * 그리는 것은 CrazyBoard 가 부른다 — 앉은 몸은 그 줄에서, 떠 있는 몸과 머리 위의 것(별 · 짜증 · Zzz)은 맨 나중에.
 */
import type { OfficePixels } from '../../domain/officePixels.ts';
import { crossBoss } from '../rules/boss.ts';
import type { CrazyBoss } from '../rules/types.ts';
import { BOSS_FACES, bossFace, crazyBossArt } from './crazyBossArt.ts';
import type { BossFace } from './crazyBossArt.ts';
import { INK } from './crazyBrush.ts';
import { crazyCast, crazyDoll } from './crazyCast.ts';

export const BOSS_W = 96, BOSS_H = 108;
/** 뛰는 높이(도트)와, 뛰기 전에 움츠리는 몫. */
const PEAK = 190, CROUCH = 0.12;
/** 떨어져서 출렁이는 틱 · 맞고 움찔하는 틱 · 넘어지고 일어나는 틱(22.5도마다). */
const BOUNCE = 20, FLINCH = 12, TIP = 3;

export interface BossPose {
  /** 발밑의 가운데 칸. */ x: number; z: number;
  /** 바닥에서 뜬 높이(도트). */ lift: number;
  /** 가로 · 세로 배수. */ w: number; h: number;
  /** 옆으로 밀린 도트. */ dx: number;
  /** 22.5도씩 몇 번 돌아 누웠는지(4 면 벌러덩). */ turn: number;
}

/** 지금의 몸짓. hit 는 마지막으로 맞은 틱이고, reduce 면 떨림 · 숨 · 움찔을 뺀다. */
export function bossPose(boss: CrazyBoss, now: number, hit: number, reduce: boolean): BossPose {
  const { act, x, z, fromX, fromZ, from, until, slam } = boss, since = Math.max(0, now - from), part = Math.min(1, since / Math.max(1, until - from));
  const pose: BossPose = { x, z, lift: 0, w: 1, h: 1 - 0.06 * (boss.drowsy / boss.full), dx: 0, turn: 0 };
  if (act === 'leap') {
    const up = Math.max(0, (part - CROUCH) / (1 - CROUCH)), low = up > 0 ? -0.3 : Math.sin(((part / CROUCH) * Math.PI) / 2);
    return { ...pose, x: fromX + (x - fromX) * up, z: fromZ + (z - fromZ) * up, lift: 4 * up * (1 - up) * PEAK, w: 1 + 0.12 * low, h: pose.h - 0.2 * low };
  }
  if (act === 'flop') pose.turn = Math.max(0, Math.min(4, Math.floor(since / TIP), Math.floor((until - now) / TIP)));
  if (reduce) return pose;
  const [pace, deep] = act === 'sleep' ? [0.04, 0.03] : crossBoss(boss) ? [0.15, 0.014] : [0.065, 0.014], breath = Math.sin(since * pace) * deep, landed = slam ? now - slam.from : BOUNCE, hurt = now - hit;
  pose.h += breath; pose.w -= breath * 0.6;
  if (landed >= 0 && landed < BOUNCE) { const wave = Math.cos(landed * 0.5) * (1 - landed / BOUNCE); pose.h -= 0.24 * wave; pose.w += 0.16 * wave; }
  if (act === 'strain') { pose.h -= 0.06 + 0.06 * part; pose.w += 0.04; pose.dx = Math.round(Math.sin(now * 2.2) * 1.4); }
  if (hurt >= 0 && hurt < FLINCH) pose.dx += Math.round(Math.sin(hurt * 1.9) * 4 * (1 - hurt / FLINCH));
  return pose;
}

type Pen = CanvasRenderingContext2D;

/** 짙은 테를 두른 Z. */
function snore(g: Pen, x: number, y: number, n: number): void {
  const z = (hex: string, fat: number) => {
    g.fillStyle = hex;
    for (const row of [0, n - 2]) g.fillRect(x - fat, y + row - fat, n + fat * 2, 2 + fat * 2);
    for (let i = 1; i < n - 1; i++) g.fillRect(x + n - 2 - i - fat, y + i - fat, 3 + fat * 2, 1 + fat * 2);
  };
  z(INK, 1); z('#ffffff', 0);
}

function star(g: Pen, x: number, y: number): void {
  g.fillStyle = INK; g.fillRect(x - 5, y - 2, 11, 5); g.fillRect(x - 2, y - 5, 5, 11);
  g.fillStyle = '#ffe079'; g.fillRect(x - 4, y - 1, 9, 3); g.fillRect(x - 1, y - 4, 3, 9); g.fillRect(x - 2, y - 2, 5, 5);
}

/** 화가 났을 때 머리에 돋는 핏대: 네 귀퉁이가 안으로 굽은 표시. */
function vein(g: Pen, x: number, y: number): void {
  for (const [hex, fat] of [[INK, 1], ['#ff4f5e', 0]] as const) {
    g.fillStyle = hex;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const [dx, dy, w, h] of [[2, 2, 2, 6], [2, 2, 6, 2]]) {
      const left = sx > 0 ? x + dx : x - dx - w, top = sy > 0 ? y + dy : y - dy - h;
      g.fillRect(left - fat, top - fat, w + fat * 2, h + fat * 2);
    }
  }
}

function bubble(g: Pen, x: number, y: number, r: number): void {
  for (let b = -r; b <= r; b++) {
    const half = Math.round(Math.sqrt(r * r - b * b)), inner = Math.abs(b) >= r - 1 ? 0 : Math.round(Math.sqrt((r - 1) ** 2 - b * b));
    g.fillStyle = '#6fa9cc'; g.fillRect(x - half, y + b, half * 2, 1);
    g.fillStyle = '#d8f0fb'; g.fillRect(x - inner, y + b, inner * 2, 1);
  }
  g.fillStyle = '#ffffff'; g.fillRect(x - Math.round(r * 0.5), y - Math.round(r * 0.5), 2, 2);
}

export class BossShow {
  private readonly bodies = {} as Record<BossFace, HTMLCanvasElement>;
  /** 하얗게 찬 몸(맞은 순간). */
  private readonly pale = {} as Record<BossFace, HTMLCanvasElement>;
  private hit = -99;

  constructor(sprite: (px: OfficePixels) => HTMLCanvasElement) {
    const src = crazyCast.mh ?? crazyDoll();
    for (const face of BOSS_FACES) {
      const px = crazyBossArt(src, face);
      this.bodies[face] = sprite(px);
      for (let i = 0; i < px.data.length; i += 4) if (px.data[i + 3]) px.data.set([244, 255, 214], i);
      this.pale[face] = sprite(px);
    }
  }

  flinch(tick: number): void { this.hit = tick; }

  pose(boss: CrazyBoss, now: number, reduce: boolean): BossPose { return bossPose(boss, now, this.hit, reduce); }

  /** 몸. (cx, foot) 은 발밑의 가운데이고, 뜬 높이는 이미 뺀 것이다. */
  body(g: Pen, boss: CrazyBoss, pose: BossPose, cx: number, foot: number, now: number, reduce: boolean): void {
    const face = bossFace(boss), w = Math.round(BOSS_W * pose.w), h = Math.round(BOSS_H * pose.h), glare = reduce ? 0 : 0.7 * (1 - (now - this.hit) / 8), kept = g.globalAlpha;
    const stamp = (image: HTMLCanvasElement) => {
      if (pose.turn === 0) { g.drawImage(image, cx + pose.dx - (w >> 1), foot - h, w, h); return; }
      g.save(); g.translate(cx + pose.dx, foot - 54 + pose.turn * 1.5); g.rotate((pose.turn * Math.PI) / 8);
      g.drawImage(image, -(w >> 1), -(h >> 1), w, h); g.restore();
    };
    stamp(this.bodies[face]);
    if (glare > 0) { g.globalAlpha = kept * Math.min(0.7, glare); stamp(this.pale[face]); g.globalAlpha = kept; }
  }

  /** 머리 위의 것: 자면 Zzz 와 콧방울, 자빠지면 도는 별, 힘주면 땀, 짜증이 났으면 핏대. */
  mood(g: Pen, boss: CrazyBoss, pose: BossPose, cx: number, foot: number, now: number, reduce: boolean): void {
    const top = foot - Math.round(BOSS_H * pose.h), still = reduce ? 0 : now;
    if (boss.act === 'sleep') {
      const since = reduce ? 40 : now - boss.from;
      bubble(g, cx + 14, top + 50, Math.max(2, Math.round(6 + Math.sin(since * 0.04 - 1.2) * 4)));
      for (let i = 0; i < 3; i++) {
        const age = reduce ? i / 3 : since / 110 + i / 3, up = age % 1;
        if (age < i / 3 + 0.02 && !reduce) continue;
        g.globalAlpha = Math.min(1, up * 6, (1 - up) * 3 + (reduce ? 1 : 0));
        snore(g, cx + 34 + Math.round(up * 20 + Math.sin(age * 7) * 2), top + 14 - Math.round(up * 34), 7 + Math.round(up * 5));
      }
      g.globalAlpha = 1;
    } else if (boss.act === 'flop') {
      if (pose.turn < 4) return;
      for (let i = 0; i < 4; i++) { const a = still * 0.09 + (i * Math.PI) / 2; star(g, Math.round(cx + 28 + Math.cos(a) * 26), Math.round(foot - 92 + Math.sin(a) * 7)); }
    } else if (boss.act === 'strain') {
      for (const side of [-1, 1]) { const drop = reduce ? 4 : (now * 0.5 + (side > 0 ? 7 : 0)) % 14, x = cx + side * 40, y = top + 26 + Math.round(drop); g.fillStyle = INK; g.fillRect(x - 3, y - 1, 6, 7); g.fillStyle = '#a5dcf2'; g.fillRect(x - 2, y, 4, 5); g.fillStyle = '#ffffff'; g.fillRect(x - 1, y + 1, 1, 2); }
    } else if (crossBoss(boss)) vein(g, cx + 36, top + 16 + (Math.floor(still / 12) % 2));
  }
}
