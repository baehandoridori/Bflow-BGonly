/**
 * BAE경 고쳐 그리기 (메인, 설계 7.1). 화면이 만든 지금 그림과 표시한 그림을 받아 baeAngle.ts 와 같은 순서로:
 *   작업 줄 '그리는 중' (종류 'edit') → 지금 그림을 이 PC 에 → PD 가 말을 옮김 (장부 'note') → 새 그림 (장부 'image') → 원본 · 미리보기 → 작업 줄 '완성'.
 * 다른 것 셋: 지금 그림(source.png)은 기다려 저장하고 못 하면 돈을 쓰기 전에 멈춘다 (끼우기와 앞뒤 비교가 이것을 쓴다),
 * PD 를 늘 부른다 (못 부르면 적은 말 그대로), PD 가 알아들은 말을 기록에 남긴다.
 * 여기서 남는 gpt.png 는 받은 그림 전체다. 표시한 곳만 끼운 그림(alt.png)은 화면 쪽 일꾼이 만들어 'bae:result-set' 으로 보낸다.
 * electron 을 import 하지 않는다 (node 시험이 그대로 읽는다).
 */
import { randomUUID } from 'node:crypto';
import { imageCost, imageFields, pdCost } from '../../src/shared/bae/order';
import { baePickModel, baePickQuality } from '../../src/shared/bae/imageChoice';
import { baeEditCallProblem, type BaeEditDrawCall, type BaeEditDrawOutcome } from '../../src/shared/bae/edit/calls';
import { editMemoBody, editPrompt, editRaw, fullMemo, readEditMemo, type BaeEditMemo } from '../../src/shared/bae/edit/order';
import { isBaeJobId, type BaeJobImages, type BaeJobResult, type BaeJobSummary, type BaeJobWrite, type BaePreviewName } from '../../src/shared/bae/jobs';
import type { BaeFailure } from '../../src/shared/bae/makeCalls';
import { postImageEdit, postResponses, responseOutputText, type BaeImageFormField } from './openaiClient';
import type { BaeAngleDeps } from './baeAngle';
import { decodeJpeg, failure, numbers, outWriter, pngSize } from './callKit';

export type { BaeEditDrawCall, BaeEditDrawOutcome } from '../../src/shared/bae/edit/calls';
export type BaeEditDeps = BaeAngleDeps;

export function createBaeEdit(deps: BaeEditDeps) {
  const now = deps.now ?? Date.now;
  const running = new Map<string, { ctl: AbortController; startedAt: number; owner: string }>();
  const { usage, jobWrite, preview, urlOf } = outWriter(deps);

  async function draw(origin: { userId: string; epoch: number }, q: BaeEditDrawCall): Promise<BaeEditDrawOutcome | BaeFailure> {
    const owner = origin.userId; const t0 = now(); const stamp = () => new Date(now()).toISOString();
    if (!q || !isBaeJobId(q.jobId) || (q.parentJobId !== null && !isBaeJobId(q.parentJobId))) return failure(new Error('BAE경 작업 번호가 올바르지 않아요.'));
    if (typeof q.createdAt !== 'string' || !Number.isFinite(Date.parse(q.createdAt))) return failure(new Error('작업 시각이 올바르지 않아요.'));
    const bad = baeEditCallProblem(q); if (bad) return failure(new Error(bad));
    if (running.has(q.jobId)) return failure(new Error('이 작업은 이미 진행 중이에요.'));
    const entry = { ctl: new AbortController(), startedAt: t0, owner };
    running.set(q.jobId, entry);
    const summary: BaeJobSummary = { ...q.summary, edit: q.edit };
    const base: BaeJobWrite = { id: q.jobId, kind: 'edit', status: 'drawing', parentJobId: q.parentJobId, name: null, summary, pd: {},
      costUsd: 0, origin: deps.origin, appVersion: deps.appVersion, createdAt: q.createdAt };
    let model = ''; let memoUsd: number | null = null;
    try {
      const s = await deps.settings.get(owner);
      const key = await deps.keyFor(origin);
      model = baePickModel(q.imageModel, s.models.imageModel); const quality = baePickQuality(q.quality, s.models.imageQuality);
      await jobWrite(owner, base);
      try { await deps.local.saveJobFile(q.jobId, q.createdAt, 'source.png', q.source); }
      catch { throw new Error('지금 그림을 이 PC 에 저장하지 못해서 그리지 않았어요. 디스크 자리를 확인해 주세요. 비용은 들지 않았어요.'); }
      q.images.forEach((b, i) => { if (i || q.edit.marks.some((m) => m.kind === 'ink')) void deps.local.saveJobFile(q.jobId, q.createdAt, `input_${i + 1}.png`, b).catch(() => {}); });
      const shots: Array<[BaePreviewName, string, number]> = []; const images: BaeJobImages = {};
      const keep = async (name: BaePreviewName, url: string | null) => {
        const b = decodeJpeg(url); if (!b) return null;
        try { await deps.local.saveJobFile(q.jobId, q.createdAt, name, b); } catch { return null; }   // 미리보기는 없어도 그린다
        shots.push([name, name, 1600]); return urlOf(q.jobId, name);
      };
      const rough = await keep('rough.jpg', q.previews.rough); if (rough) images.rough = rough;
      const marked = await keep('rough_notes.jpg', q.previews.roughNotes); if (marked) images.roughNotes = marked;
      images.refs = [];
      for (const [i, r] of q.previews.refs.slice(0, 4).entries()) { const u = await keep(`ref_${i + 1}.jpg` as BaePreviewName, r); if (u) images.refs.push(u); }

      // PD: 그림 모델은 표시를 못 본다. 표시한 그림과 적은 말을 읽고 그림 모델에게 할 말을 쓴다
      let memo: BaeEditMemo; let raw = false;
      deps.progress({ jobId: q.jobId, phase: 'draw', memo: 'reading' });
      const pdModel = s.models.pdModel; const pdId = randomUUID(); const pdAt = stamp();
      try {
        const r = await postResponses({ apiBase: s.apiBase, key, body: editMemoBody(pdModel, q.note), signal: entry.ctl.signal, fetch: deps.fetch });
        // 돈이 나간 부름은 답을 읽기 전에 장부에 적는다
        memoUsd = pdCost(r.usage as Parameters<typeof pdCost>[0], pdModel, s.prices.pd);
        await usage(owner, { requestId: pdId, jobId: q.jobId, kind: 'note', model: pdModel, tokens: numbers(r.usage), usd: memoUsd ?? 0, at: pdAt });
        memo = fullMemo(readEditMemo(responseOutputText(r.json)), q.note, q.edit.marks);
      } catch (e) {
        if ((e as { name?: string } | null)?.name === 'AbortError') throw e;
        memo = editRaw(q.note, q.edit.marks); raw = true;
      }
      deps.progress({ jobId: q.jobId, phase: 'draw', memo: raw ? 'raw' : 'done' });

      const prompt = editPrompt(memo, { refs: q.images.length - 1, ink: q.edit.marks.some((m) => m.kind === 'ink') });
      const prefs = deps.imagePrefs.get();
      const fields: BaeImageFormField[] = imageFields({ model, prompt, size: q.size, quality, stream: false, imageCount: q.images.length }, 'image[]')
        .map((f) => ('file' in f ? { name: f.name, file: { bytes: q.images[f.file], filename: f.filename, type: f.type } } : f));
      const requestId = randomUUID(); const at = stamp();
      const r = await postImageEdit({
        apiBase: s.apiBase, key, fields, signal: entry.ctl.signal, imageField: prefs.imageField, stream: prefs.stream, fetch: deps.fetch,
        onPartial: (b64, index) => deps.progress({ jobId: q.jobId, phase: 'draw', partial: { index, dataUrl: 'data:image/png;base64,' + b64 } }),
        onFieldChange: (p) => deps.imagePrefs.set(p),
      });
      const imageUsd = imageCost(r.usage as Parameters<typeof imageCost>[0], s.prices.image);
      await usage(owner, { requestId, jobId: q.jobId, kind: 'image', model, tokens: numbers(r.usage), usd: imageUsd ?? 0, at });
      const png = new Uint8Array(Buffer.from(r.b64, 'base64'));
      await deps.local.saveJobFile(q.jobId, q.createdAt, 'gpt.png', png);
      await deps.local.saveJobFile(q.jobId, q.createdAt, 'result.png', png);
      const { w, h } = pngSize(png); const sec = Math.round((now() - t0) / 1000);
      const costUsd = imageUsd != null || memoUsd != null ? (imageUsd ?? 0) + (memoUsd ?? 0) : null;
      for (const [name, file, max] of ([['result_1600.jpg', 'gpt.png', 1600], ['result_320.jpg', 'gpt.png', 320]] as typeof shots).concat(shots)) await preview(owner, q.jobId, name, file, max);
      images.result = urlOf(q.jobId, 'result_1600.jpg'); images.thumb = urlOf(q.jobId, 'result_320.jpg');
      const result: BaeJobResult = { w, h, model, quality, sec, usdImage: imageUsd ?? undefined, usdOrder: memoUsd ?? undefined };
      const doneWrite: BaeJobWrite = {
        ...base, status: 'done', summary: memo.heard ? { ...summary, edit: { ...q.edit, heard: memo.heard } } : summary,
        pd: { prompt, notesKo: [raw ? 'PD가 답하지 못해서 적은 말을 그대로 보냈어요.' : memo.heard].filter(Boolean), model: pdModel },
        result, images, costUsd: costUsd ?? 0, finishedAt: stamp(),
      };
      await deps.local.writeJobMeta(q.jobId, q.createdAt, { ...doneWrite, requestPrompt: prompt, size: [q.size[0], q.size[1]], ownerId: owner });
      await jobWrite(owner, doneWrite);
      return { ok: true, jobId: q.jobId, png, w, h, sec, costUsd, model, heard: memo.heard, raw };
    } catch (e) {
      const f = failure(e); if (f.aborted) f.message = '그만뒀어요. 이미 보낸 요청은 비용이 들 수 있어요.';
      await jobWrite(owner, { ...base, status: f.aborted ? 'stopped' : 'failed', result: { error: f.message, model }, costUsd: memoUsd ?? 0, finishedAt: stamp() });
      return f;
    } finally { running.delete(q.jobId); }
  }

  return {
    draw,
    abort(jobId: string, owner: string): boolean { const e = running.get(jobId); if (!e || e.owner !== owner) return false; e.ctl.abort(); return true; },
    active(owner: string) { return [...running.entries()].filter(([, e]) => e.owner === owner).map(([jobId, e]) => ({ jobId, phase: 'draw' as const, startedAt: e.startedAt })); },
    /** 로그아웃 · 앱 끄기 */
    abortAll() { for (const e of running.values()) e.ctl.abort(); },
  };
}
export type BaeEdit = ReturnType<typeof createBaeEdit>;
