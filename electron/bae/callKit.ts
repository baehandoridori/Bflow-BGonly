/** BAE경 메인의 그림 통로(만들기 · 다른 각도로 · 고쳐 그리기 · 레이어)가 같이 쓰는 작은 것들. electron 을 import 하지 않는다. */
import { randomUUID } from 'node:crypto';
import { baePreviewPath, type BaeJobWrite, type BaePreviewName, type BaeUsageLine } from '../../src/shared/bae/jobs';
import type { BaeFailure } from '../../src/shared/bae/makeCalls';
import { maskSecrets } from '../../src/shared/bae/secrets';
import type { BaeOutbox } from './outbox';

/** 화면이 준 JPEG 데이터 주소를 바이트로 (모양이 다르면 null). */
export const decodeJpeg = (u: string | null | undefined): Uint8Array | null => {
  const m = typeof u === 'string' ? /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(u) : null;
  return m ? new Uint8Array(Buffer.from(m[1], 'base64')) : null;
};
/** 오류를 화면에 줄 글로 (키 같은 것은 가린다). */
export const failure = (e: unknown): BaeFailure => {
  const err = e as { name?: string; message?: string; code?: string } | null;
  const aborted = !!err && err.name === 'AbortError';
  return { ok: false, aborted, message: aborted ? '그만뒀어요.' : maskSecrets(err && err.message ? err.message : String(e)), code: (err && typeof err.code === 'string') ? err.code : null };
};
/** PNG IHDR: 16~23 바이트에 가로 · 세로 (PNG 가 아니면 0 × 0). */
export function pngSize(bytes: Uint8Array): { w: number; h: number } {
  if (bytes.length < 24 || bytes[0] !== 0x89 || bytes[1] !== 0x50) return { w: 0, h: 0 };
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { w: v.getUint32(16), h: v.getUint32(20) };
}
/** usage 에서 숫자만 (장부 tokens 칸). */
export function numbers(u: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  const walk = (o: unknown, prefix: string) => {
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) out[prefix + k] = v;
      else if (v && typeof v === 'object' && prefix === '') walk(v, k + '.');
    }
  };
  walk(u, ''); return out;
}

/** 서버로 갈 것을 '못 보낸 것 줄'에 넣는다. 줄에 넣기는 실패해도 그림 작업을 막지 않는다 (줄 자체의 오류는 기록만). */
export function outWriter(deps: { outbox: Pick<BaeOutbox, 'enqueue'>; publicUrl(path: string): string }) {
  const quiet = (p: Promise<unknown>) => p.catch((e) => console.warn('[bae] 줄에 넣지 못함:', maskSecrets(e instanceof Error ? e.message : String(e))));
  return {
    usage: (owner: string, line: BaeUsageLine) => quiet(deps.outbox.enqueue('usage', line, { id: line.requestId, owner })),
    jobWrite: (owner: string, w: BaeJobWrite) => quiet(deps.outbox.enqueue('job', w, { id: `job-${w.id}-${randomUUID()}`, owner, orderKey: `job:${w.id}` })),
    preview: (owner: string, jobId: string, name: BaePreviewName, file: string, max: number) =>
      quiet(deps.outbox.enqueue('preview', { jobId, file, name, max }, { id: `preview-${jobId}-${name}`, owner, orderKey: `preview:${jobId}` })),
    urlOf: (jobId: string, n: BaePreviewName) => deps.publicUrl(baePreviewPath(jobId, n)),
  };
}
