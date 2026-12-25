/**
 * 고치기 한 번의 계획 (설계 5.3 · 7.3): 어디까지, 어느 길로, 단추가 눌리는지. 화면에 보이는 것과 단추가 하는 일이 이 셈 하나에서 나온다.
 * 셈만 한다. DOM · 상태 · '@/' 없음 (node --test 가 바로 읽는다).
 */
import type { BaeJobSummary } from '../../../shared/bae/jobs';
import type { BaeEditRecord, BaeMark } from '../../../shared/bae/edit/marks.ts';
import type { BaeMatChange } from '../../../shared/bae/edit/materials.ts';
import type { TierId } from '../../../shared/bae/order';
import { RATIOS } from '../../../shared/bae/order/constants.ts';
import { fixRoute, type BaePicKind, type FixRoute } from '../../../shared/bae/edit/route.ts';
import { autoScope, fixReady, type BaeFixScope } from '../../../shared/bae/edit/scope.ts';

export interface FixAsk {
  pic: BaePicKind; marks: readonly BaeMark[]; whole: string;
  /** 이 그림의 재료에서 바꾼 것 */
  changed: readonly BaeMatChange[];
  /** 늘 쓰는 범위와, 이번에 사람이 고른 것 */
  first: BaeFixScope; picked: BaeFixScope | null;
}
export interface FixPlan { scope: BaeFixScope; why: string | null; warn: string | null; route: FixRoute; ready: ReturnType<typeof fixReady> }

export function fixPlan(a: FixAsk): FixPlan {
  const at = autoScope(a); const changed = a.changed.map((c) => c.field);
  return { ...at, route: fixRoute(a.pic, { scope: at.scope, ink: a.marks.some((m) => m.kind === 'ink'), changed }), ready: fixReady({ scope: at.scope, marks: a.marks, whole: a.whole, changed }) };
}

/** 부모를 따라 올라갈 때 보는 것 */
export interface FixJob { id: string; parentJobId: string | null; summary?: Pick<BaeJobSummary, 'edit'> | null }
type Find = (id: string) => FixJob | null | undefined;

/** 이 그림의 재료는 누구의 것인가. 그림을 보고 고친 그림은 부모의 재료를 쓴다. of = 지금 재료가 그 그림의 것으로 적혀 있는 작업 (거기까지만 올라간다). */
export function matJobOf(id: string, of: string | null, find: Find): string {
  const seen = new Set<string>(); let at = id;
  while (at !== of && !seen.has(at)) {
    seen.add(at); const j = find(at);
    if (j?.summary?.edit?.by !== 'picture' || !j.parentJobId) break;
    at = j.parentJobId;
  }
  return at;
}
/** 주문서로 그린 뒤 그림을 보고 고친 것들 (먼저 고친 것부터). 새 주문서를 쓰면 그림에는 남지 않으므로 말로 이어 보낸다. */
export function editsBefore(id: string, find: Find): BaeEditRecord[] {
  const out: BaeEditRecord[] = []; const seen = new Set<string>();
  for (let at: string | null = id; at && !seen.has(at);) {
    seen.add(at); const j = find(at); const e = j?.summary?.edit;
    if (!j || e?.by !== 'picture') break;
    out.unshift(e); at = j.parentJobId;
  }
  return out;
}

/** 이 그림에 가장 가까운 크기의 이름 (고친 그림의 크기는 지금 그림과 같아서 고르지 않는다). */
export function nearTier(w: number, h: number): TierId {
  const far = (t: TierId) => { const [a, b] = RATIOS['16:9'].sizes[t]; return Math.abs(Math.log((w * h) / (a * b))); };
  return (['s', 'm', 'l', 'x'] as const).reduce<TierId>((best, t) => (far(t) < far(best) ? t : best), 's');
}

/** 그림을 보고 고친 기록의 요약: 무엇을 그린 그림인지는 고치기 전 것을 잇고, 이번에 정한 것만 새로 적는다 (표시와 말은 메인이 얹는다). 장소 이름은 고치기 전 그림에서 물려받은 것으로 적는다. */
export function fixSummary(was: BaeJobSummary, o: { label: string; size: [number, number]; tier: string; time?: { id: string; label: string }; refs: readonly { note: string; jobId?: string | null }[] }): BaeJobSummary {
  const out: BaeJobSummary = { size: o.size, tier: o.tier, refNotes: o.refs.map((r) => r.note), from: { bases: [], refs: o.refs.map((r) => r.jobId ?? null) } };
  const { request, ratio, place, placeName, persp, perspLabel, time, timeLabel, source } = was;
  const kept = { request, ratio, place, placeName, placeKept: placeName ? true : undefined, persp, perspLabel, time: o.time?.id ?? time, timeLabel: o.time?.label ?? timeLabel, source: source ?? (request?.trim() ? undefined : o.label) };
  for (const [k, v] of Object.entries(kept)) if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  return out;
}
