/**
 * 책상 하나에 걸린 것 — 모니터 낙서 · 쪽지 · 휴가 팻말 — 을 그 책상의 묶음 안에 짓는다. 책상 위의 소품(render/officeDeskItemMesh.ts)과 같은
 * 묶음이라, 책상을 돌려 놓았든 꾸미는 중에 끌든 함께 간다. 자리는 domain/officeFurniture.ts 의 officeScreenSpots · OFFICE_SCREEN_FACE_Z 로 잡는다.
 *
 * 앞뒤의 차례(템플릿 좌표 z, 큰 쪽이 앞): 화면의 앞면 −0.275 → 꺼진 화면의 판 −0.273 → 낙서 · 큰 팻말 −0.271 → 쪽지 −0.268 → 낙서 위의 작은 팻말 −0.262.
 */
import type { Group } from 'three';
import { officeNotePaper } from '../../../shared/officeNotes.ts';
import { OFFICE_SCREEN_FACE_Z, officeDoodleScreen, officeScreenSpots } from '../domain/officeFurniture.ts';
import { createOfficePixels, fillOfficeRect, officeHexToRgb, officeShade } from '../domain/officePixels.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import { OFFICE_SCREEN_DARK } from '../domain/officeSpot.ts';
import type { OfficeDeskTop } from './OfficeScene.ts';
import type { OfficeFurnitureKit } from './officeFurnitureMesh.ts';

/** 쪽지 한 장의 크기와 간격(칸), 책상마다 그리는 장수. */
const PAPER = 0.13, PAPER_THICK = 0.012, PAPER_STEP = 0.14, PAPERS = 6;
/** 팻말의 바탕 · 글씨, 한 칸에 그림의 몇 점인지. */
const SIGN_FACE = '#f1efe9', SIGN_INK = '#2b2d3a', SIGN_DOTS = 400;

/** 모니터가 없는 책상의 윗면 뒤쪽: 쪽지를 눕히는 높이와, 쪽지 · 팻말이 서는 깊이. */
const BARE_Y = 0.774, BARE_Z = -0.36;

/** 책상 하나에 걸린 것(낙서 · 쪽지 · 휴가 팻말)을 그 책상의 묶음 안에 짓는다. 좌표는 책상의 템플릿 좌표다. */
export function buildOfficeSpot(kit: OfficeFurnitureKit, parent: Group, top: OfficeDeskTop): void {
  const screens = officeScreenSpots(top.screens ?? 0), main = officeDoodleScreen(screens.length), face = main === null ? null : screens[main];
  const z = (ahead: number) => OFFICE_SCREEN_FACE_Z + ahead, mid = face ? face.y + face.h / 2 : 0;
  const { doodle } = top;
  // 화면마다 테두리만 남기고 어두운 판으로 덮는다: 휴가면 모니터가 모두 꺼져 있고, 낙서가 걸린 화면은 낙서가 화면보다 조금 작아 켜진 화면이 둘레로 비친다.
  for (const one of screens) if (top.sign || (doodle && one === face)) {
    kit.box(parent, one.w - 0.04, one.h - 0.04, 0.002, one.x, one.y + 0.02, z(0.002), OFFICE_SCREEN_DARK, OFFICE_SCREEN_DARK, OFFICE_SCREEN_DARK);
  }

  if (doodle && face) {
    const w = face.w - 0.06;
    kit.picture(parent, `doodle:${doodle.key}`, () => lit(doodle.pixels), face.x, mid, z(0.004), w, w * 9 / 16);
  }

  const papers = (top.papers ?? []).slice(0, PAPERS);
  papers.forEach((color, at) => {
    const paper = officeNotePaper(color), side = officeShade(paper, -0.18), x = (face?.x ?? 0) + (at - (papers.length - 1) / 2) * PAPER_STEP;
    if (face) kit.box(parent, PAPER, PAPER, PAPER_THICK, x, face.y + face.h - 0.033, z(0.007), side, paper, side);
    else kit.box(parent, PAPER, PAPER_THICK, PAPER, x, BARE_Y, BARE_Z, paper, side, side);
  });

  if (!top.sign) return;
  const sign = top.sign, hang = (x: number, y: number, at: number, w: number, h: number) =>
    kit.picture(parent, `sign:${sign}:${w}x${h}`, () => officeSignPixels(sign, Math.round(w * SIGN_DOTS), Math.round(h * SIGN_DOTS)), x, y, at, w, h);
  if (!face) {
    // 모니터가 없으면 윗면 뒤에 세운다: 뒤에서 봐도 있는 것이게 얇은 판에 붙인다.
    kit.box(parent, 0.5, 0.28, 0.02, 0, 0.77, BARE_Z - 0.012, SIGN_FACE, SIGN_FACE, officeShade(SIGN_FACE, -0.2));
    hang(0, 0.77 + 0.14, BARE_Z, 0.5, 0.28);
  } else if (doodle) hang(face.x - face.w / 2 + 0.2, face.y + 0.115, z(0.013), 0.34, 0.19);
  else if (screens.length >= 3) hang(face.x, mid, z(0.004), 0.44, 0.2475);
  else hang(face.x, mid, z(0.004), 0.5, 0.28);
}

/** 낙서의 빈 점을 꺼진 화면의 색으로 채운 사본(받은 그림은 그대로 둔다). */
function lit(pixels: OfficePixels): OfficePixels {
  const out: OfficePixels = { w: pixels.w, h: pixels.h, data: new Uint8ClampedArray(pixels.data) }, [r, g, b] = officeHexToRgb(OFFICE_SCREEN_DARK);
  for (let at = 0; at < out.data.length; at += 4) if (out.data[at + 3] === 0) { out.data[at] = r; out.data[at + 1] = g; out.data[at + 2] = b; out.data[at + 3] = 255; }
  return out;
}

let uiFont = '';
/** 앱의 글씨체(이름표와 같다). */
function fontFamily(): string {
  if (!uiFont) {
    try { uiFont = getComputedStyle(document.body).fontFamily || 'sans-serif'; } catch { uiFont = 'sans-serif'; }
  }
  return uiFont;
}

/** 휴가 팻말 한 장: 밝은 판에 가는 테두리와 글 한 줄. 캔버스가 없으면(테스트) 글 없는 판이다. */
function officeSignPixels(text: string, w: number, h: number): OfficePixels {
  const px = createOfficePixels(w, h), edge = Math.max(2, Math.round(h * 0.03));
  fillOfficeRect(px, SIGN_INK, 0, 0, w, h);
  fillOfficeRect(px, SIGN_FACE, edge, edge, w - edge * 2, h - edge * 2);
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  if (!canvas) return px;
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return px;
  const write = (size: number) => { ctx.font = `700 ${size}px ${fontFamily()}`; };
  let size = Math.round(h * 0.5);
  write(size);
  const wide = ctx.measureText(text).width, room = w * 0.84;
  if (wide > room) { size = Math.floor(size * room / wide); write(size); }
  ctx.fillStyle = SIGN_INK; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = SIGN_FACE; ctx.fillRect(edge, edge, w - edge * 2, h - edge * 2);
  ctx.fillStyle = SIGN_INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + size * 0.04);
  return { w, h, data: ctx.getImageData(0, 0, w, h).data };
}
