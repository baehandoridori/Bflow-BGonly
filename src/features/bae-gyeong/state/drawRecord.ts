/**
 * 그림을 만들 때 기록에 적는 것 (설계 6장): 종류와 부모, 무엇에서 나왔는지, 말로 고친 것.
 * 셈만 한다. DOM · 상태 · '@/' 없음 (node --test 가 바로 읽는다).
 */
import type { BaeEditRecord } from '../../../shared/bae/edit/marks';
import type { BaeFrom } from '../../../shared/bae/lineage';

/** 재료로 넣은 그림. 기록에서 고른 것이면 그 번호, 파일에서 넣은 것이면 없다. */
type Picked = { jobId?: string | null };
const idOf = (p: Picked | undefined) => p?.jobId ?? null;

/** 작업의 제목: 설명에서 지문({ })을 뺀 첫 40자. */
export function baeTitleOf(request: string): string {
  const t = request.replace(/[{｛][^}｝]*[}｝]/g, '').replace(/\s+/g, ' ').trim();
  return t ? (t.length > 40 ? t.slice(0, 40) + '…' : t) : '새 배경';
}

/** 기록에 적은 요약으로 부르는 이름: 설명, 없으면 어디서 온 그림인지 ('다른 각도 오른쪽 45°' · 파일 이름). */
export const baeLabelOf = (s: { request?: string; source?: string } | undefined): string => (s?.request?.trim() ? baeTitleOf(s.request) : s?.source || '그림');

/** 기록의 종류와 부모: 고친 그림 → 고치기 전 그림, 같은 장소 → 첫 기준 배경, 나머지는 새 배경. */
export function baeDrawKind(j: { edit: BaeEditRecord | null; parentJobId: string | null; bases: readonly Picked[] }): { kind: 'new' | 'same' | 'edit'; parentJobId: string | null } {
  if (j.edit) return { kind: 'edit', parentJobId: j.parentJobId };
  return j.bases.length ? { kind: 'same', parentJobId: idOf(j.bases[0]) } : { kind: 'new', parentJobId: null };
}
/** PD 에게 말하는 종류. 고치는 중이어도 재료는 '새 배경' 아니면 '같은 장소'다. */
export const baeCallKind = (bases: readonly unknown[]): 'new' | 'same' => (bases.length ? 'same' : 'new');

/** 주문서가 오면 바로 그릴까: 사람이 켜 뒀고, 쓰는 사이에 재료가 바뀌지 않았고, 주문서가 재료와 맞고, 주문서만 고친 것이 아닐 때만. */
export const shouldAutoDraw = (s: { on: boolean; stale: boolean; misfit: boolean; revising: boolean }): boolean => s.on && !s.stale && !s.misfit && !s.revising;

/** 함께 보낸 그림들이 어느 기록에서 왔는지 (순서대로). rough = 보낸 러프 그림의 지문. */
export const baeFromOf = (bases: readonly Picked[], refs: readonly Picked[], rough: string): BaeFrom => ({ bases: bases.map(idOf), refs: refs.map(idOf), ...(rough ? { rough } : {}) });

/**
 * 말로 고칠 때의 부모와 적을 것. 다 그린 그림을 고치면 그 그림에서 나온 고친 그림이다.
 * 아직 그림이 없으면(그리기 전 · 실패 · 그만둠) 앞의 관계를 물려받고, 한 말은 이어 적는다.
 */
export function baeEditOf(from: { id: string; done: boolean; edit: BaeEditRecord | null; parentJobId: string | null }, say: string): { parentJobId: string | null; edit: BaeEditRecord | null } {
  if (from.done) return { parentJobId: from.id, edit: { v: 1, scope: 'all', by: 'order', marks: [], whole: say } };
  return { parentJobId: from.parentJobId, edit: from.edit && { ...from.edit, whole: [from.edit.whole, say].filter(Boolean).join('\n') } };
}
