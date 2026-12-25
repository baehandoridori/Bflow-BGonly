/**
 * 테스트 모드의 고쳐 그리기: 앱(electron/bae/baeEdit.ts)과 같은 순서 · 같은 기록 · 0원.
 * 새 그림은 지금 그림의 표시한 자리만 다른 색으로 바꾼 것이다. 전체를 조금 밝게 하고 두 점 밀어서 준다 — 끼우기가 정말 일하는지 보이게.
 */
import { markPath } from '@/shared/bae/edit/marks';
import { baeEditCallProblem, type BaeEditDrawCall, type BaeEditDrawOutcome } from '@/shared/bae/edit/calls';
import { editPrompt, editRaw } from '@/shared/bae/edit/order';
import { baePickModel, baePickQuality } from '@/shared/bae/imageChoice';
import type { BaeJobImages, BaeJobResult, BaeJobSummary, BaeJobWrite } from '@/shared/bae/jobs';
import type { BaeFailure, BaeProgress } from '@/shared/bae/makeCalls';
import { BAE_SETTING_DEFAULTS } from '@/shared/bae/settings';
import type { PreviewMakeContext } from './previewGateway';
import { fail, knob, shrinkJpeg, sleep, smallOf, toDataUrl, uuid } from './previewKit';

async function redraw(q: BaeEditDrawCall, scale: number): Promise<Uint8Array> {
  const bmp = await createImageBitmap(new Blob([q.images[0] as BlobPart], { type: 'image/png' })); const [w, h] = q.size.map((v) => Math.round(v * scale));
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
  g.filter = q.edit.whole || q.edit.changed?.length ? 'brightness(.82) saturate(1.15) hue-rotate(12deg)' : 'brightness(1.015)'; g.drawImage(bmp, 2 * scale, 0, w, h); g.filter = 'none';
  for (const m of q.edit.marks) {
    if (m.keep) continue;
    const area = new Path2D(markPath(m, w, h)); g.save(); g.clip(area); g.filter = 'hue-rotate(150deg) saturate(1.5)'; g.drawImage(bmp, 0, 0, w, h); g.filter = 'none';
    g.fillStyle = 'rgba(70,120,190,.4)'; g.fillRect(0, 0, w, h); g.restore();
  }
  bmp.close();
  const blob = await new Promise<Blob>((r, j) => c.toBlob((b) => (b ? r(b) : j(new Error('그림을 만들지 못했어요'))), 'image/png')); return new Uint8Array(await blob.arrayBuffer());
}

export function createPreviewEdit(ctx: PreviewMakeContext, io: { emit(p: BaeProgress): void; keep(jobId: string, files: Record<string, Uint8Array>, meta: { result: BaeJobResult; images: BaeJobImages }): void }) {
  const running = new Map<string, { ctl: AbortController; startedAt: number }>();
  async function draw(q: BaeEditDrawCall): Promise<BaeEditDrawOutcome | BaeFailure> {
    const bad = baeEditCallProblem(q); if (bad) return fail(new Error(bad));
    if (running.has(q.jobId)) return fail(new Error('이 작업은 이미 진행 중이에요.'));
    const t0 = Date.now(); const ctl = new AbortController(); const k = knob(); const models = BAE_SETTING_DEFAULTS.models;
    const model = baePickModel(q.imageModel, models.imageModel); const summary: BaeJobSummary = { ...q.summary, edit: q.edit };
    const base: BaeJobWrite = { id: q.jobId, kind: 'edit', status: 'drawing', parentJobId: q.parentJobId, name: null, summary, pd: {}, costUsd: 0, origin: '테스트 모드', appVersion: 'preview', createdAt: q.createdAt };
    try { ctx.requireUse(); } catch (e) { return fail(e, true); }
    running.set(q.jobId, { ctl, startedAt: t0 });
    try {
      ctx.writeJob(base); io.emit({ jobId: q.jobId, phase: 'draw', memo: 'reading' }); await sleep(1400 / k.speed, ctl.signal);
      const says = [...q.note.lines.filter((l) => !l.keep).map((l) => l.say.trim()), q.note.whole.trim()].filter(Boolean);
      const heard = `(테스트 모드) ${says.join(', ')} — 이렇게 알아들었어요.`; io.emit({ jobId: q.jobId, phase: 'draw', memo: 'done' });
      for (let i = 0; i < k.partials; i++) { await sleep(1600 / k.speed, ctl.signal); io.emit({ jobId: q.jobId, phase: 'draw', partial: { index: i, dataUrl: await toDataUrl(await redraw(q, 0.25)) } }); }
      await sleep(1600 / k.speed, ctl.signal);
      if (k.fail === 'mend') throw new Error('테스트 모드: 그림 모델이 답하지 않았어요.');
      const png = await redraw(q, 1); const at = new Date().toISOString(); const [w, h] = q.size; const sec = Math.round((Date.now() - t0) / 1000);
      ctx.logUsage({ requestId: uuid(), jobId: q.jobId, kind: 'note', model: models.pdModel, tokens: {}, usd: 0, at }); ctx.logUsage({ requestId: uuid(), jobId: q.jobId, kind: 'image', model, tokens: {}, usd: 0, at });
      const thumb = await shrinkJpeg(png, 320); const rough = await smallOf(q.previews.rough); const roughNotes = await smallOf(q.previews.roughNotes);
      const refs = (await Promise.all(q.previews.refs.slice(0, 4).map(smallOf))).filter((x): x is string => !!x);
      const images: BaeJobImages = { result: thumb, thumb, ...(rough ? { rough } : {}), ...(roughNotes ? { roughNotes } : {}), refs };
      const result: BaeJobResult = { w, h, model, quality: baePickQuality(q.quality, models.imageQuality), sec, usdImage: 0, usdOrder: 0 };
      io.keep(q.jobId, { 'source.png': q.source, 'gpt.png': png, 'result.png': png }, { result, images });
      ctx.writeJob({ ...base, status: 'done', summary: { ...summary, edit: { ...q.edit, heard } }, pd: { prompt: editPrompt(editRaw(q.note, q.edit.marks), { refs: q.images.length - 1, ink: q.edit.marks.some((m) => m.kind === 'ink') }), notesKo: [heard], model: models.pdModel },
        result, images, costUsd: 0, finishedAt: at });
      return { ok: true, jobId: q.jobId, png, w, h, sec, costUsd: 0, model, heard, raw: false };
    } catch (e) {
      const f = fail(e, true);
      try { ctx.writeJob({ ...base, status: f.aborted ? 'stopped' : 'failed', result: { error: f.message, model }, finishedAt: new Date().toISOString() }); } catch { /* 기록 실패는 화면 오류로 덮지 않는다 */ }
      return f;
    } finally { running.delete(q.jobId); }
  }
  return {
    draw, abort: async (jobId: string) => { const e = running.get(jobId); if (!e) return false; e.ctl.abort(); return true; },
    active: () => [...running.entries()].map(([jobId, e]) => ({ jobId, phase: 'draw' as const, startedAt: e.startedAt })),
  };
}
