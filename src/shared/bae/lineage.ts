/**
 * BAE경 그림이 무엇에서 나왔는지 읽기 (설계 6장). 적는 쪽은 state/drawRecord.ts, 읽는 규칙은 여기 하나뿐이다.
 * 예전 기록에는 `summary.from` 이 없다. 그때도 부모 칸과 '다른 각도로' 기록으로 이어진다.
 */
import type { BaeJob, BaeJobSummary } from './jobs';

export interface BaeFrom {
  /** 기준 배경 순서대로, 기록 id. 파일에서 넣은 것은 null */
  bases: (string | null)[];
  /** 참고 그림 순서대로 */
  refs: (string | null)[];
  /** '기준 정하기'로 사람이 이은 것. null 이면 잇지 않는다고 정한 것, 칸이 없으면 정한 적이 없는 것 */
  set?: string | null;
  /** 같은 러프인지 알아보는 글자 (보낸 러프 그림의 지문) */
  rough?: string;
}
export type BaeLineJob = Pick<BaeJob, 'id' | 'parentJobId' | 'summary'>;

/** 무엇을 기준으로 나왔나: 사람이 정한 것 → 부모 → 다른 각도의 원래 그림 → 첫 기준 배경. */
export function baeBaseIdOf(j: BaeLineJob): string | null {
  const from = j.summary?.from;
  const id = from?.set !== undefined ? from.set : j.parentJobId ?? j.summary?.angle?.fromId ?? from?.bases?.[0] ?? null;
  return id === j.id ? null : id;
}

/** 무엇을 참고했나: 둘째부터의 기준 배경 · 참고 그림 · 다른 각도의 같은 공간 그림. 모르는 것 · 겹치는 것 · 자기 · 기준은 뺀다. */
export function baeRefIdsOf(j: BaeLineJob): string[] {
  const { from, angle } = j.summary ?? {};
  const out = new Set([...(from?.bases ?? []).slice(1), ...(from?.refs ?? []), ...(angle?.sources ?? []).map((s) => s.id)]);
  out.delete(null); out.delete(j.id); out.delete(baeBaseIdOf(j));
  return [...out] as string[];
}

/** 기준을 따라 올라가며 만나는 그림들 (가까운 것부터). 가진 목록에 없거나 한 번 지난 그림이면 멈춘다. */
export function baeAncestors(id: string, byId: ReadonlyMap<string, BaeLineJob>): string[] {
  const out: string[] = []; const seen = new Set([id]);
  for (let at = byId.get(id); at;) {
    const up = baeBaseIdOf(at);
    if (!up || seen.has(up) || !byId.has(up)) break;
    seen.add(up); out.push(up); at = byId.get(up);
  }
  return out;
}

/** 자기 것 → 기준 → 그 기준의 기준 … 으로 올라가며 처음 적힌 값. */
function upLine<T>(id: string, byId: ReadonlyMap<string, BaeLineJob>, read: (j: BaeLineJob) => T | null | undefined): T | null {
  for (const at of [id, ...baeAncestors(id, byId)]) { const j = byId.get(at); const v = j ? read(j) : null; if (v) return v; }
  return null;
}
/**
 * 이 그림에서 정한 장소 이름. 기준에서 물려받아 적어 둔 것(placeKept)은 기준이 곁에 있으면 세지 않는다: 기준의 이름을 바꾸면 함께 바뀌어야 한다.
 * 기준이 받은 목록 밖이면 적어 둔 것을 쓴다.
 */
export const baeOwnPlace = (s: BaeJobSummary | undefined, hasBase: boolean): string | null => (s?.placeKept && hasBase ? null : s?.placeName?.trim() || null);
/** 장소 이름: 고친 그림이나 다른 각도에는 안 적혀 있어도, 나온 그림에 적은 이름을 그대로 쓴다. */
export const baePlaceNameOf = (id: string, byId: ReadonlyMap<string, BaeLineJob>): string | null => upLine(id, byId, (j) => baeOwnPlace(j.summary, byId.has(baeBaseIdOf(j) ?? '')));
/** 시간대 id ('day' …) */
export const baeTimeOf = (id: string, byId: ReadonlyMap<string, BaeLineJob>): string | null => upLine(id, byId, (j) => j.summary?.time);

/** 고친 순서의 한 장. n = 몇 번째 고친 그림인지 (0 = 고친 그림이 아닌 첫 그림), from = 바로 앞이 아닌 그림에서 갈라졌으면 그 번호 */
export interface BaeEditStep { job: BaeJob; n: number; from: number | null }
/** 이 그림이 든 고친 순서: 부모를 따라 첫 그림까지 올라가고, 거기서 고쳐 나간 그림들을 만든 때 순서로 늘어놓는다. */
export function baeEditChain(id: string, jobs: readonly BaeJob[]): BaeEditStep[] {
  const byId = new Map(jobs.map((j) => [j.id, j])); let top = byId.get(id); if (!top) return [];
  const been = new Set([top.id]);
  while (top.kind === 'edit') {
    const up: BaeJob | undefined = byId.get(top.parentJobId ?? ''); if (!up || been.has(up.id)) break;
    been.add(up.id); top = up;
  }
  const list = [top]; const inLine = new Set([top.id]);
  for (const j of [...jobs].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))) {
    if (j.kind === 'edit' && j.status === 'done' && j.parentJobId && inLine.has(j.parentJobId) && !inLine.has(j.id)) { inLine.add(j.id); list.push(j); }
  }
  const first = top.kind === 'edit' ? 1 : 0;
  return list.map((job, i) => { const p = list.findIndex((x) => x.id === job.parentJobId); return { job, n: first + i, from: i === 0 || p < 0 || p === i - 1 ? null : first + p }; });
}

/** id 의 기준을 base 로 정해도 되나: 자기 자신이나, 자기에게서 나온 그림에는 이을 수 없다 (돌고 도는 잇기). */
export const baeCanSetBase = (id: string, base: string, byId: ReadonlyMap<string, BaeLineJob>): boolean => id !== base && !baeAncestors(base, byId).includes(id);
