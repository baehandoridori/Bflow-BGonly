/**
 * 종이비행기 — 종이의 그림(쪽지 낙서 + 글 자국)과 작은 반짝이 · 시험용 낙서.
 * 종이 그림은 48×68 점(종이 비 1 : 1.4). 위쪽(코 쪽)에 낙서 48×32 를 1:1 로, 아래에 글을 작은 점 자국으로 적는다 — 접으면 그림도 같이 접힌다.
 */
import { CanvasTexture, ClampToEdgeWrapping, DataTexture, NearestFilter } from 'three';

export const PAD_W = 48;
export const PAD_H = 32;
const PAPER_W = 48;
const PAPER_H = 68;

function nearest<T extends CanvasTexture | DataTexture>(texture: T): T {
  texture.magFilter = NearestFilter; texture.minFilter = NearestFilter;
  texture.wrapS = ClampToEdgeWrapping; texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  return texture;
}

/** 종이 한 장의 그림. doodle 은 그림판(캔버스)이나 PNG 주소. 주소면 읽히는 대로 다시 그린다. */
export function paperTexture(memo: string, doodle: HTMLCanvasElement | string | null): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = PAPER_W; canvas.height = PAPER_H;
  const texture = nearest(new CanvasTexture(canvas));
  const paint = (image: CanvasImageSource | null) => {
    const g = canvas.getContext('2d');
    if (!g) return;
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#f6f1e3'; g.fillRect(0, 0, PAPER_W, PAPER_H);
    // 옅은 줄.
    g.fillStyle = '#dfe6f2';
    for (let y = 40; y < PAPER_H - 2; y += 5) g.fillRect(2, y, PAPER_W - 4, 1);
    g.fillStyle = '#efc9c4'; g.fillRect(5, 38, 1, PAPER_H - 40);
    if (image) g.drawImage(image, 0, 4);
    // 글은 읽을 수 없는 작은 자국으로(가까이 가서 펼쳐야 보인다).
    g.fillStyle = '#4a4f66';
    let x = 8, y = 41;
    for (const ch of memo.slice(0, 80)) {
      if (ch === '\n' || x > PAPER_W - 5) { x = 8; y += 5; if (ch === '\n') continue; }
      if (y > PAPER_H - 4) break;
      if (ch.trim()) g.fillRect(x, y, ch.charCodeAt(0) > 0x2fff ? 2 : 1, 2);
      x += ch.charCodeAt(0) > 0x2fff ? 3 : 2;
    }
    texture.needsUpdate = true;
  };
  if (typeof doodle === 'string') {
    paint(null);
    const img = new Image();
    img.onload = () => paint(img);
    img.src = doodle;
  } else paint(doodle);
  return texture;
}

/** 내려앉은 비행기 위의 반짝이(네 갈래 별, 7×7). */
export function sparkleTexture(): DataTexture {
  const size = 7, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = Math.abs(x - 3), dy = Math.abs(y - 3);
    const on = (dx === 0 && dy <= 3) || (dy === 0 && dx <= 3) || (dx === 1 && dy === 1);
    const i = (y * size + x) * 4;
    data[i] = 255; data[i + 1] = 247; data[i + 2] = 214; data[i + 3] = on ? (dx + dy <= 1 ? 255 : 190) : 0;
  }
  const texture = nearest(new DataTexture(data, size, size));
  texture.needsUpdate = true;
  return texture;
}

/** 시험용 동료가 보내는 낙서(하트 · 별 · 웃는 얼굴 · 해 · 귤). PNG 주소. */
export function testDoodle(kind: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = PAD_W; canvas.height = PAD_H;
  const g = canvas.getContext('2d');
  if (!g) return '';
  const dot = (x: number, y: number, color: string) => { g.fillStyle = color; g.fillRect(x, y, 1, 1); };
  const shape = ((kind % 5) + 5) % 5;
  for (let y = 0; y < PAD_H; y++) for (let x = 0; x < PAD_W; x++) {
    const cx = x - 24 + 0.5, cy = y - 16 + 0.5;
    if (shape === 0) {
      // 하트.
      const hx = cx / 9, hy = -cy / 9 + 0.25;
      if ((hx * hx + hy * hy - 1) ** 3 - hx * hx * hy ** 3 < 0) dot(x, y, '#e2574c');
    } else if (shape === 1) {
      // 별.
      const a = Math.atan2(cy, cx), r = Math.hypot(cx, cy);
      const edge = 6 + 5 * Math.cos(5 * (a + Math.PI / 2)) ** 2;
      if (r < edge * 0.95) dot(x, y, '#f0b030');
    } else if (shape === 2) {
      // 웃는 얼굴.
      const r = Math.hypot(cx, cy);
      if (r < 12 && r > 10.6) dot(x, y, '#2b2b3a');
      if ((Math.hypot(cx + 4, cy + 3) < 1.6) || (Math.hypot(cx - 4, cy + 3) < 1.6)) dot(x, y, '#2b2b3a');
      if (cy > 1 && Math.abs(Math.hypot(cx, cy - 0.5) - 6) < 0.8) dot(x, y, '#e2574c');
    } else if (shape === 3) {
      // 해.
      const r = Math.hypot(cx, cy), a = Math.atan2(cy, cx);
      if (r < 6) dot(x, y, '#f0a830');
      else if (r < 12 && Math.abs(Math.sin(a * 4)) > 0.92) dot(x, y, '#f0c060');
    } else {
      // 귤 하나.
      if (Math.hypot(cx, cy - 1) < 8) dot(x, y, Math.hypot(cx + 3, cy + 2) < 2.5 ? '#ffc067' : '#f08a24');
      if (cx > -1 && cx < 3 && cy > -10 && cy < -7) dot(x, y, '#3aa36f');
    }
  }
  return canvas.toDataURL('image/png');
}
