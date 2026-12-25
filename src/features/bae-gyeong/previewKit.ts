/** 테스트 모드의 만들기(previewMake.ts)와 고쳐 그리기(previewEdit.ts)가 같이 쓰는 작은 것들. */
import type { BaeFailure } from '@/shared/bae/makeCalls';

export const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal.aborted) { reject(new DOMException('그만뒀어요', 'AbortError')); return; }
  const t = window.setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { window.clearTimeout(t); reject(new DOMException('그만뒀어요', 'AbortError')); }, { once: true });
});
export const fail = (e: unknown, drawing = false): BaeFailure => {
  const aborted = !!e && (e as { name?: string }).name === 'AbortError';
  return { ok: false, aborted, message: aborted ? (drawing ? '그만뒀어요. 이미 보낸 요청은 비용이 들 수 있어요.' : '그만뒀어요.') : (e instanceof Error ? e.message : String(e)), code: null };
};
export const uuid = () => crypto.randomUUID();
/**
 * 확인용 손잡이 (테스트 모드만): localStorage 의 bflow:preview:bae-make 에 적은 대로 중간 그림 수 · 빠르기(2 = 두 배 빠르게) · 어디서 실패할지.
 * 없으면 중간 그림 두 장, 제 빠르기, 실패 없음.
 */
export function knob(): { partials: number; speed: number; fail: string | null } {
  let v: { partials?: unknown; speed?: unknown; fail?: unknown } = {};
  try { v = JSON.parse(localStorage.getItem('bflow:preview:bae-make') ?? '{}') ?? {}; } catch { /* 잘못 적었으면 없는 것으로 */ }
  return { partials: v.partials === 0 || v.partials === 1 ? v.partials : 2, speed: Number(v.speed) > 0 ? Number(v.speed) : 1, fail: typeof v.fail === 'string' ? v.fail : null };
}

export const toDataUrl = (bytes: Uint8Array, type = 'image/png') => new Promise<string>((resolve) => {
  const fr = new FileReader(); fr.onload = () => resolve(String(fr.result)); fr.readAsDataURL(new Blob([bytes as BlobPart], { type }));
});
export async function shrinkJpeg(bytes: Uint8Array | Blob, max: number): Promise<string> {
  const bmp = await createImageBitmap(bytes instanceof Blob ? bytes : new Blob([bytes as BlobPart]));
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height)); const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s); c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  return c.toDataURL('image/jpeg', 0.8);
}

export const pngSize = (b: Uint8Array) => (b.length > 24 ? { w: new DataView(b.buffer, b.byteOffset).getUint32(16), h: new DataView(b.buffer, b.byteOffset).getUint32(20) } : { w: 0, h: 0 });
export const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
/** 재료 미리보기를 작게 (테스트 모드는 localStorage 에 담으니 320 으로). */
export async function smallOf(dataUrl: string | null | undefined): Promise<string | null> {
  if (!dataUrl) return null;
  try { const blob = await (await fetch(dataUrl)).blob(); return await shrinkJpeg(blob, 320); } catch { return null; }
}
