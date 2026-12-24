/**
 * 책상 하나에 걸린 것 — 모니터 낙서 · 쪽지 · 휴가 팻말 — 을 그 책상의 묶음 안에 짓는다. 책상 위의 소품(render/officeDeskItemMesh.ts)과 같은
 * 묶음이라, 책상을 돌려 놓았든 꾸미는 중에 끌든 함께 간다. 자리는 domain/officeFurniture.ts 의 officeScreenSpots · OFFICE_SCREEN_FACE_Z 로 잡는다.
 *
 * 앞뒤의 차례(템플릿 좌표 z, 큰 쪽이 앞): 화면의 앞면 −0.275 → 흰 화면 · 꺼진 화면의 판 −0.273 → 낙서 · 큰 팻말 −0.271 → 쪽지 −0.268
 * (자리가 있는 쪽지는 또렷한 층의 판으로 −0.269 부터 붙인 차례대로 0.001 씩 앞) → 낙서 위의 작은 팻말 −0.262.
 */
import type { Group } from 'three';
import { officeNotePaper } from '../../../shared/officeNotes.ts';
import { officeDoodlePaper } from '../domain/officeDoodle.ts';
import { OFFICE_SCREEN_FACE_Z, officeDoodleScreen, officeScreenSpots } from '../domain/officeFurniture.ts';
import { createOfficePixels, fillOfficeRect, officeShade } from '../domain/officePixels.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import { OFFICE_SCREEN_DARK, OFFICE_STICKY_SIDE, officeDeskPaperPlace } from '../domain/officeSpot.ts';
import type { OfficeDeskPaper } from '../domain/officeSpot.ts';
import type { OfficeDeskTop } from './OfficeScene.ts';
import type { OfficeFurnitureKit } from './officeFurnitureMesh.ts';

/** 쪽지 한 장의 크기와 간격(칸), 책상마다 그리는 장수. */
const PAPER = 0.13, PAPER_THICK = 0.012, PAPER_STEP = 0.14, PAPERS = 6;
/** 팻말의 바탕 · 글씨, 한 칸에 그림의 몇 점인지. */
const SIGN_FACE = '#f1efe9', SIGN_INK = '#2b2d3a', SIGN_DOTS = 400;

/** 모니터가 없는 책상의 윗면 뒤쪽: 쪽지를 눕히는 높이와, 쪽지 · 팻말이 서는 깊이. */
const BARE_Y = 0.774, BARE_Z = -0.36;

/** 자리 없이 붙는 쪽지가 한 장 더 오면 설 자리(책상의 템플릿 좌표 — 종이의 아래 가운데). 고양이가 물어 온 쪽지를 여기에 붙인다. */
export function officeNextPaper(screens: number, papers: readonly OfficeDeskPaper[]): { x: number; y: number; z: number } {
  const spots = officeScreenSpots(screens), main = officeDoodleScreen(spots.length), face = main === null ? null : spots[main];
  const lined = papers.slice(0, PAPERS).filter((one) => !(face && officeDeskPaperPlace(one))).length;
  return { x: (face?.x ?? 0) + lined / 2 * PAPER_STEP, y: face ? face.y + face.h - 0.033 : BARE_Y, z: face ? OFFICE_SCREEN_FACE_Z + 0.007 + PAPER_THICK / 2 : BARE_Z };
}

/** 책상 하나에 걸린 것(낙서 · 쪽지 · 휴가 팻말)을 그 책상의 묶음 안에 짓는다. 좌표는 책상의 템플릿 좌표다. */
export function buildOfficeSpot(kit: OfficeFurnitureKit, parent: Group, top: OfficeDeskTop): void {
  const screens = officeScreenSpots(top.screens ?? 0), main = officeDoodleScreen(screens.length), face = main === null ? null : screens[main];
  const z = (ahead: number) => OFFICE_SCREEN_FACE_Z + ahead, mid = face ? face.y + face.h / 2 : 0;
  const { doodle } = top;
  const papers = (top.papers ?? []).slice(0, PAPERS), screenPaper = officeDoodlePaper(doodle);
  // 화면마다 테두리만 남기고 판으로 덮는다: 휴가면 모니터가 모두 꺼져 있고(어두운 판), 낙서나 쪽지가 걸린 화면은 종이다(책상 창과 같다) — 흰 화면,
  // 옛 앱이 그린 낙서면 그린 사람이 본 어두운 화면(낙서의 빈 점과 같은 색 — 낙서는 16:9 라 화면의 남는 자리가 이어진 종이로 보이고, 또렷한 층이
  // 비켜 그리지 못하는 거의 옆에서 본 화면도 같은 색으로 보인다). 쪽지만 있는 화면은 휴가면 꺼진 그대로다. 둘 다 없는 화면은 예전 그대로다.
  const paperShown = !!doodle || (papers.length > 0 && !top.sign);
  for (const one of screens) if (top.sign || (paperShown && one === face)) {
    const color = paperShown && one === face ? screenPaper : OFFICE_SCREEN_DARK;
    kit.box(parent, one.w - 0.04, one.h - 0.04, 0.002, one.x, one.y + 0.02, z(0.002), color, color, color);
  }

  // 낙서는 그 종이 안에 16:9 로 가득(가로나 세로 한쪽이 닿게) 선다.
  const board = face && officeDoodleBoard(face);
  if (doodle && face && board) kit.picture(parent, `doodle:${doodle.key}`, () => doodle.pixels, face.x, mid, z(0.004), board.w, board.h, screenPaper);

  const lined = papers.filter((one) => !(board && officeDeskPaperPlace(one)));
  let ahead = 0;
  for (const one of papers) {
    const paper = officeNotePaper(one.color), side = officeShade(paper, -0.18), place = board && officeDeskPaperPlace(one);
    if (face && board && place) {
      // 붙인 자리 그대로: x · y 는 낙서 자리(16:9) 안의 가운데, 크기는 그 폭의 비율(OFFICE_STICKY_SIDE — 책상 창 · 내 자리 화면과 같다). 낙서 자리
      // 밖으로 나가지 않게 당기는 것은 officeDeskPaperPlace 가 이미 했다(그 셋과 같은 규칙). 뒤에 붙인 것이 앞이다.
      // 낙서 위에 겹치므로 낙서와 같은 또렷한 층의 판이다(도트 세계의 상자면 낙서가 그 위로 줄무늬처럼 비친다). 휴가 팻말(0.013)보다는 뒤다.
      const side2 = board.w * OFFICE_STICKY_SIDE * place.size;
      const x = face.x - board.w / 2 + place.x * board.w, y = mid + board.h / 2 - place.y * board.h;
      kit.picture(parent, `paper:${paper}`, () => paperPixels(paper, side), x, y, z(0.006 + ahead), side2, side2);
      ahead += 0.001;
      continue;
    }
    const x = (face?.x ?? 0) + (lined.indexOf(one) - (lined.length - 1) / 2) * PAPER_STEP;
    if (face) kit.box(parent, PAPER, PAPER, PAPER_THICK, x, face.y + face.h - 0.033, z(0.007), side, paper, side);
    else kit.box(parent, PAPER, PAPER_THICK, PAPER, x, BARE_Y, BARE_Z, paper, side, side);
  }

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

/** 낙서가 서는 자리(칸): 흰 화면(테두리 0.02 안쪽) 안에 16:9 로 가장 크게. 모니터 하나 · 둘이면 0.82 × 0.46, 셋이면 0.56 × 0.315. */
export function officeDoodleBoard(face: { w: number; h: number }): { w: number; h: number } {
  const w = Math.min(face.w - 0.04, (face.h - 0.04) * 16 / 9);
  return { w, h: w * 9 / 16 };
}

/** 자리가 있는 쪽지 한 장의 그림(16점): 종이의 색에, 아래 두 줄만 그 그늘이다 — 흰 화면 위에서도 옅은 종이의 끝이 보이게. */
function paperPixels(paper: string, side: string): OfficePixels {
  const px = createOfficePixels(16, 16);
  fillOfficeRect(px, paper, 0, 0, 16, 14);
  fillOfficeRect(px, side, 0, 14, 16, 2);
  return px;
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
