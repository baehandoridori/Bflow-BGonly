/**
 * 끼우기 웹 워커 (설계 7.2). 계산은 shared/bae/edit/mend.ts, 여기서는 그림 파일을 점으로 풀고 다시 PNG 로 묶기만 한다.
 *   { id, type: 'mend', cur, next, marks } → { id, ok: true, blob, inside, outside, apart?, areas: [{ n, url }] }
 *   { id, type: 'diff', a, b, marks }      → { id, ok: true, blob, inside, outside }
 *   실패 → { id, ok: false, error }
 */
import type { BaeEditMark } from '@/shared/bae/edit/marks';
import type { BaeInsetShare } from '@/shared/bae/jobs';
import { MEND, areaLine, changedOnly, changedShare, markCells, mendGrid, mendPicture, type BaePixels } from '@/shared/bae/edit/mend';

export type MendJob =
  | { id: number; type: 'mend'; cur: Blob; next: Blob; marks: BaeEditMark[] }
  | { id: number; type: 'diff'; a: Blob; b: Blob; marks: BaeEditMark[] };
export type MendReply =
  | ({ id: number; ok: true; blob: Blob; areas: { n: number; url: string }[] } & BaeInsetShare)
  | { id: number; ok: false; error: string };

interface WorkerScope { onmessage: ((e: MessageEvent) => void) | null; postMessage(message: unknown): void }
const scope = self as unknown as WorkerScope;
const ctx = (w: number, h: number) => new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;

/** 그림 파일의 점을 있는 그대로 (색을 바꾸지 않는다: 표시 밖이 바이트까지 같아야 한다). */
async function read(b: Blob): Promise<BaePixels> {
  const bmp = await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); const c = ctx(bmp.width, bmp.height); c.drawImage(bmp, 0, 0);
  const d = c.getImageData(0, 0, bmp.width, bmp.height); const out = { w: bmp.width, h: bmp.height, data: d.data }; bmp.close(); return out;
}
function write(p: BaePixels): Promise<Blob> {
  const c = ctx(p.w, p.h); c.putImageData(new ImageData(p.data as Uint8ClampedArray<ArrayBuffer>, p.w, p.h), 0, 0); return (c.canvas as OffscreenCanvas).convertToBlob({ type: 'image/png' });
}
async function dataUrl(p: BaePixels): Promise<string> {
  const bytes = new Uint8Array(await (await write(p)).arrayBuffer()); let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return 'data:image/png;base64,' + btoa(s);
}

async function run(m: MendJob): Promise<Omit<Extract<MendReply, { ok: true }>, 'id' | 'ok'>> {
  if (m.type === 'mend') {
    const [cur, next] = await Promise.all([read(m.cur), read(m.next)]); const r = mendPicture(cur, next, m.marks); const g = mendGrid(cur.w, cur.h);
    return { blob: await write(r.pic), inside: r.inside, outside: r.outside, ...(r.apart ? { apart: true as const } : {}), areas: await Promise.all(r.areas.map(async (a) => ({ n: a.n, url: await dataUrl(areaLine(a.cells, g)) }))) };
  }
  const [a, b] = await Promise.all([read(m.a), read(m.b)]); const g = mendGrid(b.w, b.h); const open = new Uint8Array(g.w * g.h);
  for (const k of m.marks) if (!k.keep) markCells(k, g, MEND.REACH).forEach((v, i) => { open[i] |= v; });
  return { blob: await write(changedOnly(a, b)), ...changedShare(a, b, open, g), areas: [] };   // 크기가 다른 그림끼리도 (4K 와 키우기 전) 칸이 맞게
}
scope.onmessage = (e: MessageEvent) => {
  const m = e.data as MendJob;
  run(m).then((r) => scope.postMessage({ id: m.id, ok: true, ...r } satisfies MendReply), (err) => scope.postMessage({ id: m.id, ok: false, error: String((err && (err as Error).message) || err) } satisfies MendReply));
};
