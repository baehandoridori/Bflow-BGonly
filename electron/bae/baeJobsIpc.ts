/**
 * BAE경 만들기 통로 (화면 → 메인). 응답은 요청 때의 로그인 세션(epoch)과 같을 때만 돌려준다.
 * 주문서 · 그림은 오류를 던지지 않고 { ok:false, aborted, message } 로 돌려준다 (ipcMain 오류는 화면에 글만 가서 '그만둠'을 구분할 수 없다).
 */
import { isBaeJobId, type BaeJobSummary } from '../../src/shared/bae/jobs';
import { maskSecrets } from '../../src/shared/bae/secrets';
import type { BaeDrawCall, BaeDrawFinishCall, BaeJobs, BaeOrderCall, BaeResultSetCall, BaeToolJobCall } from './baeJobs';
import type { BaeLocalStore } from './localStore';
import type { BaeSaveFolders } from './saveFolder';

export interface BaeJobsIpcDeps {
  ipc: { handle(channel: string, handler: (_event: unknown, ...args: unknown[]) => Promise<unknown>): void };
  getSessionOriginOrThrow(): { userId: string; epoch: number };
  canUse(actorId: string): Promise<boolean>;
  jobs: BaeJobs;
  local: BaeLocalStore;
  /** 그림이 끝나면 저절로 저장할 폴더 (계정마다 하나) */
  folders: BaeSaveFolders;
  flushOutbox(): void;
  /** 결과 저장: 저장 창을 띄우고 고른 자리에 쓴다. 고르지 않으면 null. */
  saveAs(defaultName: string, bytes: Uint8Array): Promise<string | null>;
}

const MAX_ORDER_JSON = 40 * 1024 * 1024;
const MAX_PICTURE_BYTES = 64 * 1024 * 1024;
/** 화면이 읽을 수 있는 이 PC 보관 그림: 지금 결과 · 판 파일(색 맞춤 · 노이즈 제거) · 재료 미리보기. */
const LOCAL_READ_NAMES = new Set([
  'result.png', 'gpt.png', 'final.png', 'alt.png', 'final_noise.png', 'alt_noise.png', 'source.png',
  'rough.jpg', 'rough_notes.jpg', 'ref_1.jpg', 'ref_2.jpg', 'ref_3.jpg', 'ref_4.jpg', 'base_1.jpg', 'base_2.jpg', 'base_3.jpg', 'sheet.jpg',
]);
const picture = (b: unknown, nullable = false) => (nullable && b == null) || (b instanceof Uint8Array && b.byteLength > 0 && b.byteLength <= MAX_PICTURE_BYTES);
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** 저장할 파일 이름. 경로가 될 수 있는 글자가 있으면 쓰지 않는다. */
const pngName = (v: unknown) => (typeof v === 'string' && /^[^\\/:*?"<>|]{1,120}\.png$/.test(v) ? v : 'BAE경.png');
/** 화면이 보낸 초안 · 재료 한 벌에 주인을 적는다. 다른 계정에는 돌려주지 않는다. */
function ownedDraft(owner: string, draft: unknown) {
  const d = draft as { data?: unknown; images?: Record<string, unknown> } | null;
  if (!d || typeof d !== 'object') throw new Error('초안 모양이 올바르지 않아요.');
  const images: Record<string, Uint8Array> = {};
  for (const [k, v] of Object.entries(d.images ?? {})) if (v instanceof Uint8Array) images[k] = v;
  return { data: { owner, data: d.data ?? null }, images };
}
function myDraft<T extends { data: unknown }>(owner: string, d: T | null): T | null {
  const box = d?.data as { owner?: unknown; data?: unknown } | null | undefined;
  return d && box && box.owner === owner ? { ...d, data: box.data ?? null } : null;
}

export function registerBaeJobsIpc(deps: BaeJobsIpcDeps): void {
  function originFor(requestEpoch: unknown) {
    const origin = { ...deps.getSessionOriginOrThrow() };
    if (!Number.isSafeInteger(requestEpoch) || requestEpoch !== origin.epoch) throw new Error('로그인 세션이 바뀌었어요. 화면을 다시 열어 주세요.');
    return origin;
  }
  const same = (origin: { userId: string; epoch: number }) => {
    try { const n = deps.getSessionOriginOrThrow(); return n.userId === origin.userId && n.epoch === origin.epoch; } catch { return false; }
  };
  const gone = { ok: false as const, aborted: false, message: '로그인 세션이 바뀌어 BAE경 응답을 버렸어요.', code: 'SESSION' };
  /** 그 작업의 지금 그림 (이 PC 원본). */
  async function resultOf(jobId: unknown): Promise<Uint8Array> {
    if (!isBaeJobId(jobId)) throw new Error('BAE경 작업 번호가 올바르지 않아요.');
    const bytes = await deps.local.readJobFile(jobId, 'result.png');
    if (!bytes) throw new Error('이 PC 에 원본이 없어요. 만든 PC 에서 저장해 주세요.');
    return bytes;
  }
  async function useOrThrow(userId: string) {
    if (!(await deps.canUse(userId))) throw new Error('BAE경을 쓸 권한이 없습니다. 관리자에게 BAE경 사용자로 지정해 달라고 요청해 주세요.');
  }

  deps.ipc.handle('bae:order', async (_e, call, epoch) => {
    const origin = originFor(epoch);
    const q = call as BaeOrderCall;
    if (!q || typeof q !== 'object' || !isBaeJobId(q.jobId)) throw new Error('BAE경 작업 번호가 올바르지 않아요.');
    if (JSON.stringify(q).length > MAX_ORDER_JSON) throw new Error('보낼 재료가 너무 커요. 그림 수를 줄여 주세요.');
    await useOrThrow(origin.userId);
    const r = await deps.jobs.order(origin, q);
    return same(origin) ? r : gone;
  });
  deps.ipc.handle('bae:draw', async (_e, call, epoch) => {
    const origin = originFor(epoch);
    const q = call as BaeDrawCall;
    if (!q || typeof q !== 'object' || !isBaeJobId(q.jobId)) throw new Error('BAE경 작업 번호가 올바르지 않아요.');
    if (q.parentJobId !== null && !isBaeJobId(q.parentJobId)) throw new Error('BAE경 작업 번호가 올바르지 않아요.');
    if (typeof q.createdAt !== 'string' || !Number.isFinite(Date.parse(q.createdAt))) throw new Error('작업 시각이 올바르지 않아요.');
    await useOrThrow(origin.userId);
    const r = await deps.jobs.draw(origin, q);
    return same(origin) ? r : gone;
  });
  /** 화면이 그린 뒤 마무리한 그림 (기울기 되돌리기 · 색 맞춤). 그때 작업이 끝난다. */
  deps.ipc.handle('bae:draw-finish', async (_e, call, epoch) => {
    const origin = originFor(epoch);
    const q = call as BaeDrawFinishCall;
    if (!q || typeof q !== 'object' || !isBaeJobId(q.jobId)) throw new Error('BAE경 작업 번호가 올바르지 않아요.');
    if (!picture(q.png) || !picture(q.alt, true)) throw new Error('마무리한 그림이 올바르지 않아요.');
    await useOrThrow(origin.userId);
    const r = await deps.jobs.drawFinish(origin, q);
    return same(origin) ? r : gone;
  });
  /** 결과 판 바꾸기: 색 맞춤 켜고 끄기 · 노이즈 제거와 되돌리기. */
  deps.ipc.handle('bae:result-set', async (_e, call, epoch) => {
    const origin = originFor(epoch);
    const q = call as BaeResultSetCall;
    if (!q || typeof q !== 'object' || !isBaeJobId(q.jobId) || !q.variant || typeof q.variant !== 'object') throw new Error('BAE경 작업 번호가 올바르지 않아요.');
    if (!picture(q.png, true)) throw new Error('보낸 그림이 올바르지 않아요.');
    await useOrThrow(origin.userId);
    const r = await deps.jobs.setResult(origin.userId, q);
    return same(origin) ? r : gone;
  });
  /** 도구만 쓴 작업 (노이즈 제거 창). */
  deps.ipc.handle('bae:tool-job', async (_e, call, epoch) => {
    const origin = originFor(epoch);
    const q = call as BaeToolJobCall;
    if (!q || typeof q !== 'object' || !isBaeJobId(q.jobId)) throw new Error('BAE경 작업 번호가 올바르지 않아요.');
    if (!picture(q.source) || !picture(q.png)) throw new Error('보낸 그림이 올바르지 않아요.');
    await useOrThrow(origin.userId);
    const r = await deps.jobs.toolJob(origin.userId, q);
    return same(origin) ? r : gone;
  });
  deps.ipc.handle('bae:abort', async (_e, jobId, epoch) => {
    const origin = originFor(epoch);
    if (!isBaeJobId(jobId)) return false;
    return deps.jobs.abort(jobId, origin.userId);
  });
  deps.ipc.handle('bae:job-patch', async (_e, jobId, status, patch, epoch) => {
    const origin = originFor(epoch);
    if (!isBaeJobId(jobId) || typeof status !== 'string' || !['ordering', 'ordered', 'drawing', 'done', 'failed', 'stopped'].includes(status)) throw new Error('BAE경 작업 번호가 올바르지 않아요.');
    // 요약은 기록 하나치를 통째로 보내므로 따로 센다 (6만 자까지, patch 가 본다). 검수에는 표시가 열두 곳까지 든다 (동그라미 하나에 점 마흔 개)
    const { summary, ...rest } = (patch && typeof patch === 'object' ? patch : {}) as { name?: string | null; selfReview?: Record<string, unknown> | null; summary?: BaeJobSummary };
    if (JSON.stringify(rest).length > 20_000) throw new Error('검수 글이 너무 길어요.');
    return deps.jobs.patch(origin.userId, jobId, status as 'done', summary === undefined ? rest : { ...rest, summary });
  });
  deps.ipc.handle('bae:active', async (_e, epoch) => deps.jobs.active(originFor(epoch).userId));
  /** 이 PC 의 원본 (결과 · 재료 미리보기). 없으면 null — 다른 PC 에서 만든 것은 서버 미리보기를 쓴다. */
  deps.ipc.handle('bae:local-file', async (_e, jobId, name, epoch) => {
    originFor(epoch);
    if (!isBaeJobId(jobId) || typeof name !== 'string' || !LOCAL_READ_NAMES.has(name)) throw new Error('보관한 파일 이름이 올바르지 않아요.');
    try { return await deps.local.readJobFile(jobId, name); } catch { return null; }
  });
  deps.ipc.handle('bae:save-as', async (_e, jobId, defaultName, epoch) => {
    originFor(epoch);
    // 파일 이름은 사용자가 고르는 저장 창의 처음 값일 뿐 — 경로는 창이 정한다.
    return deps.saveAs(pngName(defaultName), await resultOf(jobId));
  });
  /** 화면이 만든 PNG 를 저장 창으로 (다른 모양으로 저장하기). 그만두면 null. */
  deps.ipc.handle('bae:save-picture', async (_e, defaultName, png, epoch) => {
    originFor(epoch); if (!picture(png) || !PNG_HEAD.every((b, i) => (png as Uint8Array)[i] === b)) throw new Error('PNG 그림만 저장할 수 있어요.');
    return deps.saveAs(pngName(defaultName), png as Uint8Array);
  });
  /** 저절로 저장할 폴더: 지금 것의 이름 · 고르기 (그만두면 null). */
  deps.ipc.handle('bae:save-folder', async (_e, action, epoch) => {
    const origin = originFor(epoch);
    if (action !== 'get' && action !== 'pick') throw new Error('저장할 폴더 요청이 올바르지 않아요.');
    const name = await deps.folders[action](origin.userId);
    return same(origin) ? name : null;
  });
  /** 그 작업의 지금 그림을 고른 폴더에. 적은 파일 이름을 돌려준다. */
  deps.ipc.handle('bae:save-auto', async (_e, jobId, defaultName, epoch) => {
    const origin = originFor(epoch);
    return deps.folders.save(origin.userId, pngName(defaultName), await resultOf(jobId));
  });
  /** 그릴 때의 재료 한 벌 (그림마다 이 PC 에). */
  deps.ipc.handle('bae:kit-save', async (_e, jobId, createdAt, kit, epoch) => {
    const origin = originFor(epoch);
    if (!isBaeJobId(jobId)) throw new Error('BAE경 작업 번호가 올바르지 않아요.');
    if (typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt))) throw new Error('작업 시각이 올바르지 않아요.');
    try { await deps.local.saveKit(jobId, createdAt, ownedDraft(origin.userId, kit)); return true; }
    catch (e) { throw new Error(maskSecrets(e instanceof Error ? e.message : String(e))); }
  });
  deps.ipc.handle('bae:kit-load', async (_e, jobId, epoch) => {
    const origin = originFor(epoch);
    if (!isBaeJobId(jobId)) throw new Error('BAE경 작업 번호가 올바르지 않아요.');
    const kit = myDraft(origin.userId, await deps.local.loadKit(jobId));
    return same(origin) ? kit : null;
  });
  /** 내 검수에 표시한 그림 (피드백 내보내기에 들어간다). null = 지운다. 이 PC 에 그 작업이 없으면 쓰지 않고 false. */
  deps.ipc.handle('bae:review-image', async (_e, jobId, jpeg, epoch) => {
    const origin = originFor(epoch);
    if (!isBaeJobId(jobId)) throw new Error('BAE경 작업 번호가 올바르지 않아요.');
    if (!picture(jpeg, true) || (jpeg instanceof Uint8Array && !(jpeg[0] === 0xff && jpeg[1] === 0xd8))) throw new Error('보낸 그림이 올바르지 않아요.');
    const meta = (await deps.local.readJobMeta(jobId)) as { ownerId?: unknown; createdAt?: unknown } | null;
    if (!meta) return false;
    if (meta.ownerId && meta.ownerId !== origin.userId) throw new Error('내가 만든 그림만 바꿀 수 있어요.');
    if (jpeg instanceof Uint8Array) await deps.local.saveJobFile(jobId, String(meta.createdAt), 'review.jpg', jpeg); else await deps.local.dropReviewImage(jobId);
    return true;
  });
  deps.ipc.handle('bae:draft-save', async (_e, draft, epoch) => {
    const origin = originFor(epoch);
    // 초안은 이 PC 에 하나: 주인(로그인한 계정)을 적어 두고, 다른 계정에는 돌려주지 않는다.
    try { await deps.local.saveDraft(ownedDraft(origin.userId, draft)); return true; }
    catch (e) { throw new Error(maskSecrets(e instanceof Error ? e.message : String(e))); }
  });
  deps.ipc.handle('bae:draft-load', async (_e, epoch) => {
    const origin = originFor(epoch);
    return myDraft(origin.userId, await deps.local.loadDraft());
  });
  deps.ipc.handle('bae:draft-clear', async (_e, epoch) => { originFor(epoch); await deps.local.clearDraft(); return true; });
  /** 화면이 다시 연결됐다고 알릴 때 (window 'online') · BAE경을 열 때: 못 보낸 줄을 바로 보낸다. */
  deps.ipc.handle('bae:online', async (_e, epoch) => { originFor(epoch); deps.flushOutbox(); return true; });
}
