/** 작업대에 넘기는 '보는 법 넷'과 '고친 순서' (설계 5.3). 지금 작업이든 기록이든 같은 모양으로 만든다. */
import type { BaeJob } from '@/shared/bae/jobs';
import type { BaeEditRecord } from '@/shared/bae/edit/marks';
import { baeEditChain } from '@/shared/bae/lineage';
import { lookSources, roughOwner, type BaeLookFile } from '../home/looks/looks';
import type { BaeChainCard, BaeLookPic, BaeLooksView } from '../home/benchTypes';
import { fhdSize, sideRough, type BaeSavesView } from '../make/exportPictures';
import { roughShown } from '../make/strip';
import type { BaeActiveJob } from './useBaeMake';

export const NO_LOOKS: BaeLooksView = { before: null, under: null, edit: null, share: null };
type Rows = readonly BaeJob[]; type Under = BaeLooksView['under'];
const rowOf = (rows: Rows, id: string | null | undefined) => (id ? rows.find((r) => r.id === id) ?? null : null);
/** 비율이 다른 그림끼리는 견주지 않는다 (비율을 바꿔 다시 그린 것) */
const sameShape = (was: BaeJob | null, w = 0, h = 0) => !was?.result.w || !was.result.h || !w || !h || Math.abs((was.result.w / was.result.h) / (w / h) - 1) < 0.02;

/** 기록에 남은 러프(다른 각도면 밑그림). 기울인 컷의 저장된 러프는 수평으로 돌린 것이라 완성 그림과 틀이 다르다: 겹치지 않는다. */
function roughOf(id: string, rows: Rows): Under {
  const j = roughOwner(id, new Map(rows.map((r) => [r.id, r]))); const src = j?.images.rough; if (!j || !src || j.summary.tilt) return null;
  return j.kind === 'angle' ? { src, name: '밑그림', lines: false } : { src, name: '러프', lines: true };
}
const resultOf = (jobId: string, rows: Rows): BaeLookPic => ({ file: { jobId, name: 'result' }, src: rowOf(rows, jobId)?.images.result ?? null });

export function recordLooks(j: BaeJob, rows: Rows): BaeLooksView {
  const { before: file } = lookSources(j); const f = j.result.finish; const edit = j.summary.edit;
  const pic = (at: BaeLookFile): BaeLookPic | null => (at.name === 'source' ? { file: at, src: (edit ? j.images.rough : j.images.source) ?? null }
    : at.name === 'rough' ? (j.images.rough ? { file: at, src: j.images.rough, name: '밑그림' } : null)
    : sameShape(rowOf(rows, at.jobId), j.result.w, j.result.h) ? resultOf(at.jobId, rows) : null);
  return { before: file && pic(file), under: roughOf(j.id, rows), edit: edit ?? null, share: f?.inset?.on ? { inside: f.inset.inside, outside: f.inset.outside } : null };
}
/** 지금 작업의 다 그린 그림 */
export function activeLooks(j: BaeActiveJob, rows: Rows): BaeLooksView {
  const r = j.result!; const from = j.fix?.from ?? j.parentJobId; const rough = j.inputs?.rough; const look = j.edit?.by === 'picture';
  const before: BaeLookPic | null = j.angle ? { file: { jobId: j.id, name: 'rough' }, src: j.angle.rough, name: '밑그림' } : !j.edit || !from ? null : look ? { file: { jobId: j.id, name: 'source' }, src: j.fix?.src ?? null }
    : sameShape(rowOf(rows, from), r.w, r.h) ? { ...resultOf(from, rows), ...(j.fix ? { src: j.fix.src } : {}) } : null;
  const under: Under = j.angle ? { src: j.angle.rough, name: '밑그림', lines: false } : look ? roughOf(from ?? '', rows) : rough ? { src: roughShown(rough, false), name: '러프', lines: true } : null;
  return { before, under, edit: j.edit, share: r.inset && r.variant.alt ? r.inset : null };
}

/** 지금 작업을 다른 모양으로 저장할 때: 막 그린 그림은 러프가 아직 기록에 올라가지 않았을 수 있어 넣은 것을 쓴다 */
export function activeSaves(j: BaeActiveJob, rows: Rows): BaeSavesView {
  const r = j.result!; const rough = j.inputs?.rough; const was = j.edit?.by === 'picture' ? rowOf(rows, j.fix?.from ?? j.parentJobId) : null;
  return { fhd: fhdSize(r.w, r.h), side: j.angle ? null : j.edit?.by === 'picture' ? was && sideRough(was, rows) : rough ? { jobId: j.id, src: roughShown(rough, false) } : null };
}

/** 이 그림에 부탁한 말 한 줄 */
const askedOf = (e: BaeEditRecord | undefined): string => [...(e?.marks.filter((m) => !m.keep).map((m) => m.say) ?? []), e?.whole ?? '', ...(e?.changed ?? [])].map((t) => t.trim()).filter(Boolean).join(', ');
const nameOf = (n: number) => (n ? `${n}번` : '첫 그림');
export function chainCards(id: string, rows: Rows): BaeChainCard[] {
  const list = baeEditChain(id, rows); if (list.length < 2) return [];
  return list.map(({ job: j, n, from }) => ({
    id: j.id, name: n ? String(n) : '첫 그림', text: n ? askedOf(j.summary.edit) || '고친 그림' : '', from: from === null ? '' : `${nameOf(from)}에서 이어짐`,
    thumb: j.images.thumb ?? j.images.result ?? null, on: j.id === id,
  }));
}
