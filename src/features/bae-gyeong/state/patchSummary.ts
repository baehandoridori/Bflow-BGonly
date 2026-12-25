/**
 * 기록의 요약(summary)을 화면부터 고친다: 장소 이름, 그 그림의 기준. 저장하지 못하면 화면도 되돌린다.
 * 셈만 한다. 줄을 읽고 보내는 것은 부르는 쪽이 준다 (node --test 가 바로 읽는다).
 */
import type { BaeJob, BaeJobSummary } from '../../../shared/bae/jobs';

export interface PatchSummaryDeps {
  /** 그사이 사라졌으면 undefined (계정이 바뀌었다) */
  row(id: string): BaeJob | undefined;
  /** 화면의 줄을 바꾼다 */
  put(j: BaeJob): void;
  /** 서버에 남긴다 (요약은 통째로 간다) */
  send(j: BaeJob, s: BaeJobSummary): Promise<unknown>;
}

/**
 * 돌려주는 것은 되돌리기: 이번에 바꾼 칸만 앞의 값으로 (그사이 고친 다른 칸은 그대로). 같은 칸을 그사이 또 고쳤으면 아무것도 하지 않고 false.
 * 바뀐 것이 없으면 아무것도 보내지 않는다.
 */
export async function patchSummary(d: PatchSummaryDeps, id: string, change: (s: BaeJobSummary) => BaeJobSummary): Promise<() => Promise<boolean>> {
  const have = d.row(id); if (!have) return async () => false; const was = have.summary; const next = change(was); const keys = [...new Set([...Object.keys(was), ...Object.keys(next)])] as (keyof BaeJobSummary)[];
  const changed = keys.filter((k) => JSON.stringify(was[k]) !== JSON.stringify(next[k])); if (!changed.length) return async () => false;
  /** 지금의 요약에서 이번에 바꾼 칸만 from 의 값으로 */
  const only = (now: BaeJob, from: BaeJobSummary): BaeJob => { const pick = (s: BaeJobSummary, ours: boolean) => Object.entries(s).filter(([k]) => changed.includes(k as keyof BaeJobSummary) === ours); return { ...now, summary: Object.fromEntries([...pick(now.summary, false), ...pick(from, true)]) as BaeJobSummary }; };
  const save = async (to: BaeJobSummary, back: BaeJobSummary) => {
    const now = d.row(id); if (!now) return; const j = only(now, to); d.put(j);
    try { await d.send(j, j.summary); } catch (e) { const left = d.row(id); if (left) d.put(only(left, back)); throw e; }
  };
  await save(next, was);
  return async () => {
    const now = d.row(id)?.summary; if (!now || changed.some((k) => JSON.stringify(now[k]) !== JSON.stringify(next[k]))) return false;
    await save(was, next); return true;
  };
}

/** 이 그림이 나온 기준을 사람이 정한다. null = 잇지 않기. 만들 때 적힌 것(기준 배경 · 참고)은 그대로 둔다. */
export const withBase = (s: BaeJobSummary, base: string | null): BaeJobSummary => ({ ...s, from: { bases: [], refs: [], ...s.from, set: base } });

export const BAE_PLACE_NAME_MAX = 40;
/** 장소 이름 (편의점 앞, 거실). 비우면 칸을 뺀다. up = 기준에서 물려받는 이름: 그것과 같으면 물려받은 것으로 적는다 (기준의 이름을 바꾸면 따라가게). */
export function withPlace(s: BaeJobSummary, name: string, up: string | null = null): BaeJobSummary {
  const { placeName: _was, placeKept: _kept, ...rest } = s; const t = name.trim().slice(0, BAE_PLACE_NAME_MAX).trim();
  return t ? { ...rest, placeName: t, ...(t === up ? { placeKept: true } : {}) } : rest;
}
