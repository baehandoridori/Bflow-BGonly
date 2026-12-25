/** 다른 모양으로 저장하는 그림을 그린다 (설계 5.8). 크기와 자리는 exportPictures.ts 가 정한다. */
import { fhdSize, sideBySide } from './exportPictures';
import { makeCanvas, toBlob } from './inputs';

async function paint(w: number, h: number, put: (x: CanvasRenderingContext2D) => void): Promise<Blob> {
  const c = makeCanvas(w, h); const x = c.getContext('2d'); if (!x) throw new Error('그림을 만들지 못했어요');
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; put(x); return toBlob(c);
}
/** 자르지 않고 줄여서 1920×1080 (세로 그림은 1080×1920) */
export async function drawFhd(pic: Blob): Promise<Blob> {
  const b = await createImageBitmap(pic);
  try { const to = fhdSize(b.width, b.height); if (!to) throw new Error('이 그림은 1920×1080으로 줄일 수 없어요.'); return await paint(to[0], to[1], (x) => x.drawImage(b, 0, 0, to[0], to[1])); } finally { b.close(); }
}
/** 러프와 그림을 한 장에 나란히 */
export async function drawSide(rough: Blob, pic: Blob): Promise<Blob> {
  const [a, b] = await Promise.all([createImageBitmap(rough), createImageBitmap(pic)]);
  try { const s = sideBySide({ w: a.width, h: a.height }, { w: b.width, h: b.height }); return await paint(s.w, s.h, (x) => { x.drawImage(a, s.rough.x, s.rough.y, s.rough.w, s.rough.h); x.drawImage(b, s.pic.x, s.pic.y, s.pic.w, s.pic.h); }); }
  finally { a.close(); b.close(); }
}
