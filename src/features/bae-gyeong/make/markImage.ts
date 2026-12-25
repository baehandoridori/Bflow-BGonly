/**
 * 표시한 그림 (설계 5.3 · 7.3): 만든 그림 위에 빨간 선과 번호를 그려 PD 에게 보여 준다. 그림 모델에는 가지 않는다.
 */
import { BAE_MARK, markPath, type BaeEditMark } from '@/shared/bae/edit/marks';
import { baeDataUrlBytes } from '../state/baeBases';

const RED = '#E5322D';
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

/** 긴 변 longSide 의 JPEG 데이터 주소. 어느 바탕에서나 보이게 선마다 흰 테를 두른다. over = 그림 위에 그려서 알려 준 것 (표시 아래에 깔린다) */
export function drawMarked(img: CanvasImageSource, w: number, h: number, marks: readonly BaeEditMark[], over: readonly CanvasImageSource[] = [], longSide = 1024): string {
  const k = Math.min(1, longSide / Math.max(w, h)); const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); if (!x) throw new Error('표시한 그림을 만들지 못했어요.');
  x.imageSmoothingQuality = 'high'; for (const v of [img, ...over]) x.drawImage(v, 0, 0, W, H);
  const line = Math.max(W, H) / 256; const r = line * 3.5;
  const edge = (p: Path2D, width: number) => { x.lineWidth = width * 2; x.strokeStyle = '#fff'; x.stroke(p); x.lineWidth = width; x.strokeStyle = RED; x.stroke(p); };
  x.lineJoin = 'round'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `700 ${Math.round(r * 1.3)}px sans-serif`;
  for (const m of marks) edge(new Path2D(markPath(m, W, H)), line);
  for (const m of marks) {   // 번호표는 선 위에. 번호는 테두리 왼쪽 위, 동그라미는 맨 위 점
    const out = m.pts?.length ? 0 : (m.r ?? BAE_MARK.R) * W * Math.SQRT1_2; const cx = clamp(m.x * W - out, r, W - r), cy = clamp(m.y * H - out, r, H - r);
    const tag = new Path2D(); tag.arc(cx, cy, r, 0, Math.PI * 2);
    x.lineWidth = line; x.strokeStyle = '#fff'; x.stroke(tag); x.fillStyle = RED; x.fill(tag); x.fillStyle = '#fff'; x.fillText(String(m.n), cx, cy + r * 0.06);
  }
  return c.toDataURL('image/jpeg', 0.86);
}

/** 이 크기의 PNG 로 다시 그린다 (이 PC 에 원본이 없어 미리보기로 고칠 때). */
export async function pngBytes(b: Blob, w: number, h: number): Promise<Uint8Array> {
  const bmp = await createImageBitmap(b);
  try {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); if (!x) throw new Error('그림을 준비하지 못했어요.');
    x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, w, h);
    return new Uint8Array(await (await blobOf(c)).arrayBuffer());
  } finally { bmp.close(); }
}
/** 그려서 알려 준 것 (투명한 PNG 의 데이터 주소)을 그림으로 */
export async function inkBitmap(url: string): Promise<ImageBitmap> {
  const d = baeDataUrlBytes(url); if (!d) throw new Error('그린 것을 읽지 못했어요.');
  return createImageBitmap(new Blob([d.bytes as BlobPart], { type: 'image/png' }));
}
/** 지금 그림에 칠한 것을 얹은 PNG (그림 모델이 받는 그림) */
export async function paintedPng(img: ImageBitmap, paint: ImageBitmap): Promise<Uint8Array> {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); if (!x) throw new Error('그림을 준비하지 못했어요.');
  x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0); x.drawImage(paint, 0, 0, c.width, c.height);
  return new Uint8Array(await (await blobOf(c)).arrayBuffer());
}
const blobOf = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('그림을 준비하지 못했어요.'))), 'image/png'));

/**
 * 고치는 동안의 중간 그림: 표시한 자리에만 부드럽게 비춘다. 흐린 중간 그림으로 끼우는 계산(baeMend)을 돌리면
 * 방 전체가 달라 보여 얼룩이 지므로, 여기서는 표시한 모양만 쓰고 진짜 끼우기는 다 그린 뒤에 한 번 한다.
 */
export async function peekMarks(cur: Blob, next: Blob, marks: readonly BaeEditMark[]): Promise<Blob> {
  const [a, b] = await Promise.all([createImageBitmap(cur), createImageBitmap(next)]);
  try {
    const w = a.width, h = a.height; const make = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); if (!x) throw new Error('중간 그림을 만들지 못했어요.'); return { c, x }; };
    const hole = make(); const soft = Math.max(w, h) / 90; hole.x.filter = `blur(${soft}px)`; hole.x.lineJoin = 'round'; hole.x.lineWidth = soft * 4;
    for (const m of marks) if (!m.keep) { const p = new Path2D(markPath(m.pts?.length ? m : { ...m, r: (m.r ?? BAE_MARK.R) * 1.6 }, w, h)); hole.x.fill(p); hole.x.stroke(p); }
    hole.x.filter = 'none'; hole.x.globalCompositeOperation = 'source-in'; hole.x.drawImage(b, 0, 0, w, h);
    const out = make(); out.x.drawImage(a, 0, 0); out.x.drawImage(hole.c, 0, 0);
    return await blobOf(out.c);
  } finally { a.close(); b.close(); }
}

/** 주소(이 PC 원본 · 미리보기)의 그림에 표시해서. over = 그려서 알려 준 것의 데이터 주소들 */
export async function markedFrom(src: string, marks: readonly BaeEditMark[], over: readonly string[] = []): Promise<string> {
  const [bmp, ...ink] = await Promise.all([fetch(src).then(async (r) => createImageBitmap(await r.blob())), ...over.map(inkBitmap)]);
  try { return drawMarked(bmp, bmp.width, bmp.height, marks, ink); } finally { for (const b of [bmp, ...ink]) b.close(); }
}
