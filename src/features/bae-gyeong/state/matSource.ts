/**
 * 재료 칸에 누구의 재료를 보이고, 이어받을 때 무엇을 되살리나 (설계 5.3 '재료'). 셈만 한다 (node --test 가 바로 읽는다).
 *   - 지금 재료(초안)가 그 그림의 것이면 바로 고친다. 아니면 보기만 하고, '이 재료로 이어서'로 되살린다.
 *   - 그림을 보고 고친 그림은 제 재료가 없으므로 주문서로 그린 그림까지 올라간다. 그림 전체를 고친 그림은 그때의 한 벌을 남겨 두었다.
 */
import type { BaeJob } from '../../../shared/bae/jobs';
import { baeMatChanges, type BaeMatSnap } from '../../../shared/bae/edit/materials.ts';

/** lost = 되살릴 수 없는 것. look = 보기만 하는 까닭 (다른 각도 · 불러온 그림 · 원래 그림에서 만든 4K 와 레이어) */
export type MatSource = { kind: 'draft' } | { kind: 'kit'; jobId: string } | { kind: 'record'; jobId: string; lost: 'bases' | null } | { kind: 'look'; why: 'angle' | 'import' | 'tool' };

const byPicture = (j: BaeJob) => j.summary?.edit?.by === 'picture';
/** 이 그림의 재료를 가졌을 그림들, 가까운 것부터. 끝은 주문서로 그린 그림이거나, 더 올라갈 수 없는 그림. */
export function matOwners(j: BaeJob, byId: ReadonlyMap<string, BaeJob>): BaeJob[] {
  const out: BaeJob[] = []; const seen = new Set<string>();
  for (let at: BaeJob | undefined = j; at && !seen.has(at.id);) {
    seen.add(at.id); const up: BaeJob | undefined = byPicture(at) && at.parentJobId ? byId.get(at.parentJobId) : undefined;
    if (!up || at.summary.edit!.scope === 'all') out.push(at);
    at = up;
  }
  return out;
}

export function matSource(j: BaeJob, s: { of: string | null; hasKit: boolean; byId: ReadonlyMap<string, BaeJob> }): MatSource {
  const list = matOwners(j, s.byId); const last = list[list.length - 1] ?? j;
  if (last.kind === 'angle') return { kind: 'look', why: 'angle' };
  if (last.kind === 'upscale' || last.kind === 'layers' || last.kind === 'denoise') return { kind: 'look', why: last.parentJobId ? 'tool' : 'import' };
  if (last.kind === 'import' || byPicture(last)) return { kind: 'look', why: 'import' };
  if (s.of && list.some((x) => x.id === s.of)) return { kind: 'draft' };
  return s.hasKit ? { kind: 'kit', jobId: list[0].id } : { kind: 'record', jobId: last.id, lost: recordBox(last).lost };
}

/**
 * 한 벌이 없는 그림(예전 기록, 다른 PC 에서 만든 그림)을 기록에 남은 그림과 글로 되살린 재료. 모양은 초안(draftBox)과 같다.
 * 러프는 그림 한 장으로 들어오고 빨간 메모는 글로만 남는다. 부품으로 잘라 쓴 기준 배경은 자른 자리를 몰라서 되살릴 수 없다.
 * 그림 자리에는 이름만 적는다: 여는 쪽이 이 PC 의 파일이나 서버의 미리보기(imageUrls)로 채운다.
 */
export function recordBox(j: BaeJob): { data: unknown; imageUrls: Record<string, string>; lost: 'bases' | null } {
  const s = j.summary ?? {}; const im = j.images ?? {}; const b = s.base; const urls: Record<string, string> = {};
  const name = (n: string, url: string) => { urls[n] = url; return n; };
  const lost = b && (b.mode === 'sheet' || Number(b.parts) > 0 || !im.bases?.length) ? 'bases' as const : null;
  const jobOf = (id: string | null | undefined) => (id ? { jobId: id } : {});
  const data = {
    v: 1, board: { ratio: s.ratio ?? '16:9', mode: 'rough', bg: im.rough ? { src: name('rough.jpg', im.rough), fit: 'contain' } : null, paint: null, notes: [], tilt: s.tilt ?? 0 },
    kind: b ? 'same' : 'new', ratio: s.ratio ?? '16:9', place: s.place ?? 'auto', placeName: s.placeName ?? '', time: s.time ?? 'day', persp: s.persp ?? 'auto', request: s.request ?? '',
    refs: (im.refs ?? []).slice(0, 4).map((url, i) => ({ src: name(`ref_${i + 1}.jpg`, url), note: s.refNotes?.[i] ?? '', ...jobOf(s.from?.refs?.[i]) })),
    styleMode: s.styleMode ?? 'auto', manualPicks: s.styleMode === 'manual' ? s.picks ?? [] : [],
    bases: lost ? [] : (im.bases ?? []).slice(0, 3).map((url, i) => ({ file: name(`base_${i + 1}.jpg`, url), note: b?.notes?.[i] ?? '', parts: [], ...jobOf(s.from?.bases?.[i]) })),
  };
  return { data, imageUrls: urls, lost };
}

/** 이어받기 전에 먼저 물을까: 아직 그리지 않은 것이 있을 때만. 그린 뒤 고친 것이 없는 초안은 그 그림의 폴더에 한 벌이 있다. */
export function draftNeedsAsk(s: { hasContent: boolean; of: { rev: number; snap: BaeMatSnap } | null; rev: number; now: BaeMatSnap }): boolean {
  return s.hasContent && (!s.of || !!baeMatChanges(s.of.snap, s.now, s.rev !== s.of.rev).length);
}
