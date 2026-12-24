/** 치장 창의 표에 놓는 작은 그림: 벌마다 · 조각마다 한 장이고, 판에서 쓰는 것과 같은 붓으로 그린다. 창을 열 때 한 번만 만든다. */
import { createOfficePixels } from '../../../domain/officePixels.ts';
import { AURA, BALLOON, CRAZY_SETS, JET, TRAIL } from '../../crazyWear.ts';
import type { CrazyPart, CrazySetId } from '../../crazyWear.ts';
import type { Frames } from '../CrazyBoard.ts';
import { crazyArt } from '../crazyArt.ts';
import { CEL, CEL_LOOK, CHUNK, GAS_LOOK, GAS_TABLE, WORN_HUE, gasTable } from '../gasHues.ts';
import { AURAS } from './auras.ts';
import { BALL, ballPic, halo } from './balls.ts';
import { JETS } from './jets.ts';
import { FEATHER, HEART, NOTES, SHEET, SKULL, STARS, bake, drawAt, dyed, sheet } from './kit.ts';
import type { Pen, Pic } from './kit.ts';
import { TRAILS } from './trails.ts';
import type { Walker } from './trails.ts';

export const ICON_W = 44, ICON_H = 48;
const CX = ICON_W / 2, CY = ICON_H / 2, FOOT = ICON_H - 1;

/** 그 색의 방귀를 옆으로 지나가는 한 토막 떠 놓은 것. 겉모습(셀화 · 깨진 화면)도 판의 방귀와 같다. */
function gasPatch(hue: number): Pic {
  const px = createOfficePixels(ICON_W, ICON_H), { look } = GAS_LOOK[gasTable(hue, 0)];
  const inside = (x: number, y: number) => { const off = y - CY; return x >= 0 && x < ICON_W && Math.abs(off) < 14.5 + 1.4 * Math.sin(x * 0.5 + (off > 0 ? 1.6 : 0)); };
  const tone = (x: number, y: number) => { const a = x * 0.24, b = y * 0.24, swirl = Math.sin(a * 0.9 + 1.7 * Math.sin(b * 0.7 + 0.6)) + Math.sin(b * 1.1 - a * 0.4 + 1.2); return swirl > 0.95 ? 0 : swirl > -0.1 ? 1 : swirl > -1.1 ? 2 : 3; };
  for (let y = 0; y < ICON_H; y++) for (let x = 0; x < ICON_W; x++) {
    const [qx, qy] = look === CHUNK ? [(x & ~3) + 1, (y & ~3) + 1] : [x, y];
    if (!inside(qx, qy)) continue;
    const shade = tone(qx, qy), light = shade < 2;
    let rgb: readonly number[] = GAS_TABLE[gasTable(hue, (qx + qy) / ICON_H)][shade];
    if (look === CEL && (!inside(x, y - 1) || !inside(x, y + 1))) rgb = CEL_LOOK.rim;
    else if (look === CEL && (tone(x + 1, y) < 2 !== light || tone(x, y + 1) < 2 !== light) && (x + y) % 3 !== 0) rgb = CEL_LOOK.fold;
    px.data.set([...rgb, 255], (y * ICON_W + x) * 4);
  }
  return bake(px);
}

/** 그 벌의 줄기임을 알아보게 얹는 것. 없으면 판에서 얹는 무늬를 그대로 쓴다. */
const EMBLEM: Partial<Readonly<Record<CrazySetId, (g: Pen) => void>>> = {
  shalala: (g) => { drawAt(g, HEART(), CX + 9, CY - 6); drawAt(g, STARS()[0], CX - 8, CY + 5); },
  papers: (g) => { drawAt(g, SHEET(), CX - 10, CY - 4); drawAt(g, NOTES()[1], CX + 2, CY + 7); drawAt(g, SHEET(), CX + 12, CY - 1); },
  holy: (g) => { halo(g, CX, CY - 2, 15, undefined); drawAt(g, FEATHER(), CX + 7, CY + 8); },
  stink: (g) => { drawAt(g, SKULL(), CX, CY); },
};

/** 먹은 어두운 화면에서 안 보이므로 한지를 한 장 깐다. */
function hanji(g: Pen, top: number, bottom: number): void {
  g.fillStyle = '#e9dec5';
  for (let x = 1; x < ICON_W - 1; x++) { const from = top + Math.round(1 + Math.sin(x * 0.7)), to = bottom - Math.round(1 + Math.sin(x * 0.55 + 2)); g.fillRect(x, from, 1, to - from); }
}

function draw(g: Pen, set: number, part: CrazyPart, frames: Frames, hue: number): void {
  const id = CRAZY_SETS[set - 1]?.id ?? null;
  if (id === 'ink' && part === TRAIL) hanji(g, 19, 46); else if (id === 'ink' && part === AURA) hanji(g, 5, ICON_H);
  if (part === TRAIL) {
    // 오른쪽으로 달려 지나가는 참이다.
    const x = ICON_W + 1, pic = frames.R1, walker = (tick: number): Walker => ({ x: x - (52 - tick) * 3, y: FOOT, ground: FOOT, dx: 3, dy: 0, moving: true, tick, pic });
    if (id) { const trail = TRAILS[id](); for (let tick = 1; tick <= 52; tick++) trail.step(walker(tick)); trail.under(g, walker(52)); g.drawImage(pic, x - 16, FOOT - 46); trail.over(g, walker(52)); }
    else { for (let i = 3; i > 0; i--) { g.globalAlpha = 0.5 - i * 0.12; g.drawImage(dyed(pic, '#a9b0c4', 0.5), x - 16 - i * 9, FOOT - 46); } g.globalAlpha = 1; g.drawImage(pic, x - 16, FOOT - 46); }
  } else if (part === BALLOON) {
    if (id) g.drawImage(ballPic(id, { w: 1, h: 1 }, 34, 120, null), CX - BALL.cx, FOOT - 1 - BALL.foot);
    else { const pic = bake(crazyArt().balloon0); g.drawImage(pic, CX - (pic.width >> 1), FOOT - 1 - pic.height); }
  } else if (part === JET) {
    g.drawImage(gasPatch(id ? WORN_HUE + set - 1 : hue), 0, 0);
    if (!id) return;
    if (EMBLEM[id]) EMBLEM[id](g); else JETS[id].over?.(g, { cx: CX, cy: CY, ch: 32, arms: [0, 0, 1, 1], born: 0 }, 14, 14, false);
  } else {
    const aura = id && AURAS[id], y = FOOT + (aura?.crown ?? 0), who = { x: CX, y, ground: y, face: 'D' as const, pic: frames.D0, now: 40 };
    aura?.back?.(g, who);
    if (aura?.body) aura.body(g, who); else g.drawImage(who.pic, CX - 16, y - 46);
    aura?.front?.(g, who);
  }
}

/** 표 한 칸의 그림. set 이 0 이면 기본이고, hue 는 기본 방귀 줄기의 색이다. */
export function wearIcon(set: number, part: CrazyPart, frames: Frames, hue: number): Pic {
  const g = sheet(ICON_W, ICON_H);
  draw(g, set, part, frames, hue);
  return g.canvas;
}
