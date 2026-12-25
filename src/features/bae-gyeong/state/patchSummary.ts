/**
 * 기록의 요약(summary)을 화면부터 고친다: 장소 이름, 그 그림의 기준. 저장하지 못하면 화면도 되돌린다.
 * 셈만 한다. 줄을 읽고 보내는 것은 부르는 쪽이 준다 (node --test 가 바로 읽는다).
 */
import type { BaeJob, BaeJobSummary } from '../../../shared/bae/jobs';

export interface PatchSummaryDeps {
  row(id: string): BaeJob;
  /** 화면의 줄을 바꾼다 */
  put(j: BaeJob): void;
  /** 서버에 남긴다 (요약은 통째로 간다) */
  send(j: BaeJob, s: BaeJobSummary): Promise<unknown>;
}

/** 돌려주는 것은 되돌리기: 고치기 전의 요약을 다시 보낸다. 바뀐 것이 없으면 아무것도 보내지 않는다. */
export async function patchSummary(d: PatchSummaryDeps, id: string, change: (s: BaeJobSummary) => BaeJobSummary): Promise<() => Promise<void>> {
  const was = d.row(id).summary; const next = change(was);
  if (JSON.stringify(next) === JSON.stringify(was)) return async () => undefined;
  const save = async (to: BaeJobSummary, from: BaeJobSummary) => {
    const j = { ...d.row(id), summary: to }; d.put(j);
    try { await d.send(j, to); } catch (e) { d.put({ ...d.row(id), summary: from }); throw e; }
  };
  await save(next, was);
  return () => save(was, next);
}

export const BAE_PLACE_NAME_MAX = 40;
/** 장소 이름 (편의점 앞, 거실). 비우면 칸을 뺀다. */
export function withPlace(s: BaeJobSummary, name: string): BaeJobSummary {
  const { placeName: _was, ...rest } = s; const t = name.trim().slice(0, BAE_PLACE_NAME_MAX).trim();
  return t ? { ...rest, placeName: t } : rest;
}
