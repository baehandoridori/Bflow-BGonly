/**
 * 벽의 보드에 내용을 그린다 — 캔버스에 그려 선명한 층(scene.sharp)의 그림으로 쓴다. 도트로 줄이지 않고 화면 해상도로 보이므로
 * 멀리서도 글자가 또렷하다(설계 5.6 · 6.2).
 *
 * - 화이트보드: 그 번호의 보드에 저장된 획을 판에 맞춰 줄여 그린다. 바탕색은 기존 화이트보드의 바탕색 설정을 따른다.
 * - 공지 게시판: 코르크 판에 붙은 메모지들(종이 색·제목·글의 첫 줄·고정 압정)과, 새 메모가 있으면 오른쪽 위의 알림 딱지.
 *   서버에 아직 적용되지 않았으면 '서버 적용 전' 쪽지 한 장.
 * - 일정표: 이번 달 달력(읽기 전용). 날마다 일정이 있으면 색 띠.
 *
 * 여기의 색은 그림의 색이다(도트 세계처럼 Bflow 토큰과 따로다). 글꼴만 앱의 글꼴을 따른다.
 */
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter } from 'three';
import { officeBoardNumber, officeBoardTitle } from '@/shared/officeBoards';
import type { OfficeBoardKind } from '@/shared/officeBoards';
import { OFFICE_NOTE_INK, OFFICE_NOTICE_CORK, officeNotePaper } from '@/shared/officeNotes';
import type { OfficeNoteRow } from '@/shared/officeNotes';
import type { OfficeMonth } from '../domain/officeCalendar';

/** 보드 한 칸(1×1)을 그리는 점의 수. 가장 굵은 도트 배율(6배 = 한 칸 192점)에서도 모자라지 않는다. */
const DOTS_PER_CELL = 192;
/** 캔버스 한 변의 상한(점). */
const MAX_SIDE = 1536;

/** 화이트보드 한 장에서 읽는 것(types/whiteboard.ts 의 WhiteboardData 와 같은 모양이다. 파일에서 온 값이라 느슨하게 받는다). */
export interface OfficeWhiteboardPicture {
  layers?: ReadonlyArray<{ id?: unknown; visible?: unknown; order?: unknown }>;
  strokes?: ReadonlyArray<{ points?: unknown; color?: unknown; width?: unknown; layerId?: unknown; tool?: unknown }>;
  canvasWidth?: unknown;
  canvasHeight?: unknown;
}

/** 공지 게시판의 판에 그릴 것. status 는 domain/officeNoticeBoard.ts 의 것과 같다. */
export interface OfficeNoticeFace {
  status: 'loading' | 'ready' | 'not-ready' | 'error';
  /** 그리는 순서대로(먼저 붙인 것이 아래). */
  notes: readonly OfficeNoteRow[];
  /** 내가 아직 보지 않은, 남이 붙인 메모의 수. */
  fresh: number;
}

export const EMPTY_OFFICE_NOTICE: OfficeNoticeFace = { status: 'loading', notes: [], fresh: 0 };

/** 보드에 그릴 내용. OfficeView 가 읽어 무대에 넘긴다. */
export interface OfficeBoardContent {
  /** 보드 번호 → 그 보드의 그림. 없거나 아직 못 읽었으면 빈 판. */
  whiteboards: ReadonlyMap<number, OfficeWhiteboardPicture | null>;
  /** 화이트보드의 바탕색(기존 화이트보드의 설정). */
  whiteboardBg: string;
  /** 일정표에 그릴 이번 달. 아직 없으면 null. */
  month: OfficeMonth | null;
  /** 공지 게시판의 메모지. */
  notice: OfficeNoticeFace;
}

export const EMPTY_OFFICE_BOARDS: OfficeBoardContent = { whiteboards: new Map(), whiteboardBg: '#1A1D27', month: null, notice: EMPTY_OFFICE_NOTICE };

export interface OfficeBoardFace {
  id: string;
  kind: OfficeBoardKind;
  canvas: HTMLCanvasElement;
  texture: CanvasTexture;
}

/** 보드 한 장의 캔버스와 그림을 만든다(가로·세로는 칸). 내용은 paintOfficeBoardFace 로 그린다. */
export function createOfficeBoardFace(id: string, kind: OfficeBoardKind, width: number, height: number, anisotropy: number): OfficeBoardFace {
  const canvas = document.createElement('canvas');
  const scale = Math.min(DOTS_PER_CELL, MAX_SIDE / Math.max(width, height, 0.01));
  canvas.width = Math.max(8, Math.round(width * scale)); canvas.height = Math.max(8, Math.round(height * scale));
  const texture = new CanvasTexture(canvas);
  texture.magFilter = LinearFilter; texture.minFilter = LinearMipmapLinearFilter; texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  return { id, kind, canvas, texture };
}

let uiFont = '';
/** 앱의 글꼴(본문의 글꼴 그대로). */
function fontFamily(): string {
  if (!uiFont) {
    try { uiFont = getComputedStyle(document.body).fontFamily || 'sans-serif'; } catch { uiFont = 'sans-serif'; }
  }
  return uiFont;
}

/** 색의 밝기(0~1). 읽지 못하면 어두운 것으로 본다. */
function luminance(color: string): number {
  const hex = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!hex) return 0;
  const n = parseInt(hex[1], 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

function fitText(g: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (g.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && g.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut}…`;
}

function paintWhiteboard(g: CanvasRenderingContext2D, w: number, h: number, title: string, picture: OfficeWhiteboardPicture | null, bg: string): void {
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const light = luminance(bg) > 0.55, ink = light ? 'rgba(20,22,30,' : 'rgba(255,255,255,';
  const strokes = picture && Array.isArray(picture.strokes) ? picture.strokes : [];
  if (strokes.length > 0) {
    // 레이어마다 따로 그린 뒤 얹는다(기존 화이트보드와 같다) — 지우개 획은 제 레이어만 지우고, 바탕색과 아래 레이어는 남는다.
    const layer = document.createElement('canvas');
    layer.width = w; layer.height = h;
    const lg = layer.getContext('2d');
    if (lg) {
      const cw = typeof picture?.canvasWidth === 'number' && picture.canvasWidth > 0 ? picture.canvasWidth : 1920;
      const ch = typeof picture?.canvasHeight === 'number' && picture.canvasHeight > 0 ? picture.canvasHeight : 1080;
      const scale = Math.min(w / cw, h / ch);
      const layers = Array.isArray(picture?.layers) ? [...picture.layers].sort((a, b) => Number(a.order) - Number(b.order)) : [];
      const order = layers.length ? layers.filter((item) => item.visible !== false).map((item) => item.id) : [undefined];
      for (const layerId of order) {
        lg.setTransform(1, 0, 0, 1, 0, 0);
        lg.globalCompositeOperation = 'source-over';
        lg.clearRect(0, 0, w, h);
        lg.translate((w - cw * scale) / 2, (h - ch * scale) / 2); lg.scale(scale, scale);
        lg.lineCap = 'round'; lg.lineJoin = 'round';
        for (const stroke of strokes) {
          if (layerId !== undefined && stroke.layerId !== layerId) continue;
          const points = Array.isArray(stroke.points) ? stroke.points as Array<{ x?: unknown; y?: unknown }> : [];
          const width = typeof stroke.width === 'number' && stroke.width > 0 ? stroke.width : 4;
          if (points.length === 0 || typeof points[0]?.x !== 'number' || typeof points[0]?.y !== 'number') continue;
          const eraser = stroke.tool === 'eraser', color = typeof stroke.color === 'string' ? stroke.color : '#ffffff';
          lg.globalCompositeOperation = eraser ? 'destination-out' : 'source-over';
          lg.strokeStyle = eraser ? '#000000' : color; lg.fillStyle = eraser ? '#000000' : color;
          // 멀리서도 선이 사라지지 않게 가장 가는 선도 판의 점 하나 반은 되게 한다.
          lg.lineWidth = Math.max(width, 1.5 / scale);
          lg.beginPath();
          if (points.length === 1) { lg.arc(points[0].x as number, points[0].y as number, lg.lineWidth / 2, 0, Math.PI * 2); lg.fill(); continue; }
          lg.moveTo(points[0].x as number, points[0].y as number);
          for (let i = 1; i < points.length; i++) { const p = points[i]; if (typeof p?.x === 'number' && typeof p?.y === 'number') lg.lineTo(p.x, p.y); }
          lg.stroke();
        }
        g.drawImage(layer, 0, 0);
      }
    }
  } else {
    g.fillStyle = `${ink}0.38)`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `500 ${Math.round(h * 0.075)}px ${fontFamily()}`;
    g.fillText('아직 빈 보드예요 · 눌러서 그리기', w / 2, h / 2);
  }
  // 왼쪽 위의 이름표.
  const size = Math.max(14, Math.round(h * 0.07));
  g.font = `700 ${size}px ${fontFamily()}`; g.textAlign = 'left'; g.textBaseline = 'top';
  g.fillStyle = `${ink}0.72)`;
  g.fillText(title, size * 0.7, size * 0.6);
}

/** 판 위의 메모지 한 장의 크기(판의 가로·세로에 대한 비). 패널의 메모지(ui/OfficeNoticeBoard.tsx)와 비슷한 비율이다. */
const NOTE_W = 0.2, NOTE_H = 0.27;

/** 쪽지 한 장(가운데): 그림자, 종이, 압정, 큰 글과 작은 글. 메모지가 없을 때의 안내에 쓴다. */
function paintNoticeSlip(g: CanvasRenderingContext2D, w: number, h: number, big: string, small: string): void {
  const pw = Math.round(w * 0.72), ph = Math.round(h * 0.56), px = Math.round((w - pw) / 2), py = Math.round((h - ph) / 2);
  g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(px + 5, py + 7, pw, ph);
  g.fillStyle = '#fbfaf6'; g.fillRect(px, py, pw, ph);
  g.fillStyle = '#e0675a'; g.beginPath(); g.arc(w / 2, py + ph * 0.1, Math.max(4, w * 0.02), 0, Math.PI * 2); g.fill();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#2b2d3a'; g.font = `700 ${Math.round(ph * 0.2)}px ${fontFamily()}`;
  g.fillText(big, w / 2, py + ph * 0.42);
  g.fillStyle = '#55586b'; g.font = `500 ${Math.round(ph * 0.14)}px ${fontFamily()}`;
  g.fillText(fitText(g, small, pw * 0.9), w / 2, py + ph * 0.7);
}

function paintNotice(g: CanvasRenderingContext2D, w: number, h: number, notice: OfficeNoticeFace): void {
  g.fillStyle = OFFICE_NOTICE_CORK; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 520; i++) { g.fillStyle = i % 3 ? '#ad7f52' : '#c49867'; g.fillRect((i * 53) % w, (i * 97) % h, 3, 3); }
  if (notice.status === 'not-ready') { paintNoticeSlip(g, w, h, '공지 게시판', '서버 적용 전이에요'); return; }
  if (notice.status === 'error') { paintNoticeSlip(g, w, h, '공지 게시판', '메모를 읽지 못했어요'); return; }
  if (notice.status === 'loading') { paintNoticeSlip(g, w, h, '공지 게시판', '메모를 읽는 중이에요'); return; }
  if (notice.notes.length === 0) { paintNoticeSlip(g, w, h, '공지 게시판', '눌러서 메모 붙이기'); return; }
  const pw = Math.round(w * NOTE_W), ph = Math.round(h * NOTE_H), pad = Math.max(3, Math.round(pw * 0.09));
  const titleSize = Math.max(9, Math.round(ph * 0.2)), bodySize = Math.max(8, Math.round(ph * 0.15));
  for (const note of notice.notes) {
    // 메모지가 판 밖으로 나가지 않게 가운데 점을 안쪽으로 당긴다(패널과 같다).
    const cx = Math.min(w - pw / 2 - 2, Math.max(pw / 2 + 2, note.pos_x * w)), cy = Math.min(h - ph / 2 - 2, Math.max(ph / 2 + 2, note.pos_y * h));
    const x = Math.round(cx - pw / 2), y = Math.round(cy - ph / 2);
    g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x + 2, y + 3, pw, ph);
    g.fillStyle = officeNotePaper(note.color); g.fillRect(x, y, pw, ph);
    g.save();
    g.beginPath(); g.rect(x + pad, y + pad, pw - pad * 2, ph - pad * 2); g.clip();
    g.textAlign = 'left'; g.textBaseline = 'top'; g.fillStyle = OFFICE_NOTE_INK;
    let ty = y + pad + (note.pinned ? Math.round(ph * 0.08) : 0);
    if (note.title) {
      g.font = `700 ${titleSize}px ${fontFamily()}`;
      g.fillText(fitText(g, note.title, pw - pad * 2), x + pad, ty);
      ty += Math.round(titleSize * 1.35);
    }
    if (note.body) {
      g.font = `500 ${bodySize}px ${fontFamily()}`; g.globalAlpha = 0.82;
      for (const line of note.body.split('\n')) {
        if (ty + bodySize > y + ph - pad) break;
        if (line) g.fillText(fitText(g, line, pw - pad * 2), x + pad, ty);
        ty += Math.round(bodySize * 1.35);
      }
      g.globalAlpha = 1;
    }
    g.restore();
    // 고정된 메모: 위 가운데에 빨간 압정.
    if (note.pinned) { g.fillStyle = '#d8493b'; g.beginPath(); g.arc(x + pw / 2, y + Math.max(4, ph * 0.07), Math.max(3, pw * 0.05), 0, Math.PI * 2); g.fill(); }
  }
  // 새 메모가 있으면 오른쪽 위에 딱지(멀리서도 보이게 크게).
  if (notice.fresh > 0) {
    const label = notice.fresh > 99 ? '새 메모 99+' : `새 메모 ${notice.fresh}`;
    const size = Math.max(12, Math.round(h * 0.085));
    g.font = `700 ${size}px ${fontFamily()}`;
    const bw = Math.round(g.measureText(label).width + size * 1.1), bh = Math.round(size * 1.7), bx = w - bw - Math.round(size * 0.4), by = Math.round(size * 0.4);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(bx + 2, by + 3, bw, bh);
    g.fillStyle = '#d8493b'; g.fillRect(bx, by, bw, bh);
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(label, bx + bw / 2, by + bh / 2 + 1);
  }
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function paintCalendar(g: CanvasRenderingContext2D, w: number, h: number, month: OfficeMonth | null): void {
  g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, w, h);
  const head = Math.round(h * 0.15), band = Math.round(h * 0.07);
  g.fillStyle = '#6c5ce7'; g.fillRect(0, 0, w, head);
  g.fillStyle = '#ffffff'; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.font = `700 ${Math.round(head * 0.52)}px ${fontFamily()}`;
  g.fillText(month ? `${month.month}월 일정` : '일정표', w * 0.05, head / 2);
  if (!month) return;
  if (month.count > 0) {
    g.textAlign = 'right'; g.font = `500 ${Math.round(head * 0.34)}px ${fontFamily()}`;
    g.fillText(`${month.count}건`, w * 0.95, head / 2);
  }
  const cw = w / 7, top = head + band, rh = (h - top) / month.weeks.length;
  g.textAlign = 'center'; g.font = `600 ${Math.round(band * 0.62)}px ${fontFamily()}`;
  WEEKDAYS.forEach((name, i) => { g.fillStyle = i === 0 ? '#e0675a' : '#7c7f90'; g.fillText(name, cw * (i + 0.5), head + band / 2); });
  const dayFont = Math.max(9, Math.round(Math.min(rh * 0.32, cw * 0.34)));
  month.weeks.forEach((week, row) => {
    week.forEach((day, col) => {
      const x = col * cw, y = top + row * rh;
      g.strokeStyle = '#dedbd2'; g.lineWidth = 1; g.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(cw) - 1, Math.round(rh) - 1);
      if (day.today) { g.fillStyle = '#6c5ce7'; g.beginPath(); g.arc(x + cw * 0.3, y + rh * 0.3, dayFont * 0.78, 0, Math.PI * 2); g.fill(); }
      g.font = `${day.today ? 700 : 500} ${dayFont}px ${fontFamily()}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = day.today ? '#ffffff' : !day.inMonth ? '#c5c3bb' : day.weekday === 0 ? '#e0675a' : '#55586b';
      g.fillText(String(day.day), x + cw * 0.3, y + rh * 0.3 + 1);
      // 일정은 색 띠로(둘까지, 더 있으면 점 하나).
      const barH = Math.max(3, Math.round(rh * 0.14)), shown = day.events.slice(0, 2);
      shown.forEach((event, i) => {
        g.globalAlpha = day.inMonth ? 1 : 0.4;
        g.fillStyle = event.color || '#6c5ce7';
        g.fillRect(Math.round(x + 3), Math.round(y + rh - (shown.length - i) * (barH + 2) - 2), Math.round(cw - 6), barH);
        g.globalAlpha = 1;
      });
      if (day.events.length > 2) { g.fillStyle = '#7c7f90'; g.beginPath(); g.arc(x + cw * 0.8, y + rh * 0.3, Math.max(1.5, dayFont * 0.16), 0, Math.PI * 2); g.fill(); }
    });
  });
}

/** 보드 한 장을 지금의 내용으로 다시 그린다. */
export function paintOfficeBoardFace(face: OfficeBoardFace, content: OfficeBoardContent): void {
  const g = face.canvas.getContext('2d');
  if (!g) return;
  const w = face.canvas.width, h = face.canvas.height;
  g.save();
  g.clearRect(0, 0, w, h);
  if (face.kind === 'whiteboard') {
    const number = officeBoardNumber(face.id);
    paintWhiteboard(g, w, h, officeBoardTitle('whiteboard', number), number === null ? null : content.whiteboards.get(number) ?? null, content.whiteboardBg);
  } else if (face.kind === 'notice') paintNotice(g, w, h, content.notice);
  else paintCalendar(g, w, h, content.month);
  g.restore();
  face.texture.needsUpdate = true;
}

/** 보관함과 '사진 찍기'에 쓰는 한 장: 화이트보드의 논리 크기(1920×1080) 그대로, 바탕색 위에 획을 그린다. 이름표는 넣지 않는다. */
export function renderOfficeWhiteboardPng(picture: OfficeWhiteboardPicture, bg: string): Uint8Array {
  const cw = typeof picture.canvasWidth === 'number' && picture.canvasWidth > 0 ? picture.canvasWidth : 1920;
  const ch = typeof picture.canvasHeight === 'number' && picture.canvasHeight > 0 ? picture.canvasHeight : 1080;
  const canvas = document.createElement('canvas');
  canvas.width = cw; canvas.height = ch;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('그림을 만들 수 없어요.');
  // 빈 보드 안내 글이 들어가지 않게, 획이 없을 때는 바탕만 칠한다.
  if (Array.isArray(picture.strokes) && picture.strokes.length > 0) paintWhiteboard(g, cw, ch, '', picture, bg);
  else { g.fillStyle = bg; g.fillRect(0, 0, cw, ch); }
  // 그 자리에서 바꾸는 toDataURL 을 쓴다 — toBlob 은 창이 가려지면 미뤄진다(utils/imageActions.ts 와 같은 까닭).
  const binary = atob(canvas.toDataURL('image/png').split(',')[1] ?? '');
  if (!binary) throw new Error('그림을 만들 수 없어요.');
  const png = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) png[i] = binary.charCodeAt(i);
  return png;
}
