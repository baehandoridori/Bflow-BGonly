/**
 * 보통 걸리는 시간과 돈 (설계 5.2): 내 지난 기록 가운데 크기 · 품질 · 모델이 같은 것의 가운데 절반.
 * 셋이 모이기 전에는 재 본 값(설계 3장)을 쓴다. 얼마나 남았는지는 아무도 모르므로 퍼센트는 없다.
 */
import type { BaeJob } from '../../../shared/bae/jobs';

export type Span = [number, number];
export interface BaeCost { sec: Span; won: Span }
export type BaeUsual = Record<'order' | 'draw' | 'mend' | 'angle', BaeCost>;
export const BAE_MEASURED: BaeUsual = {
  order: { sec: [12, 22], won: [40, 40] },
  draw: { sec: [29, 42], won: [100, 135] },
  mend: { sec: [24, 30], won: [90, 95] },   // 지금 그림을 보고 고치기: PD 가 말을 옮기는 값까지 (모델 시험 2026-12-25, 2048×1152 높음)
  angle: { sec: [25, 31], won: [80, 115] },
};

/** 가운데 절반의 양 끝. 셋 미만이면 null. */
export function middleHalf(v: readonly number[]): Span | null {
  if (v.length < 3) return null;
  const s = [...v].sort((a, b) => a - b); const last = s.length - 1;
  return [s[Math.floor(last * 0.25)], s[Math.ceil(last * 0.75)]];
}

export function baeUsual(rows: readonly BaeJob[], like: { tier: string; quality: string; model: string }, krwPerUsd: number): BaeUsual {
  const same = rows.filter((r) => r.status === 'done' && r.summary?.tier === like.tier && r.result?.quality === like.quality && r.result?.model === like.model);
  const mend = same.filter((r) => r.kind === 'edit' && r.summary.edit?.by === 'picture');
  const draw = same.filter((r) => r.kind === 'new' || r.kind === 'same' || (r.kind === 'edit' && r.summary.edit?.by !== 'picture'));
  const angle = same.filter((r) => r.kind === 'angle');
  const span = (list: readonly BaeJob[], pick: (r: BaeJob) => number | undefined, times = 1) =>
    middleHalf(list.map(pick).filter((v): v is number => typeof v === 'number' && v > 0).map((v) => v * times));
  const cost = (list: readonly BaeJob[], m: BaeCost, paid = (r: BaeJob) => r.result.usdImage): BaeCost => ({ sec: span(list, (r) => r.result.sec) ?? m.sec, won: span(list, paid, krwPerUsd) ?? m.won });
  return {
    order: { sec: span(draw, (r) => r.summary.orderSec) ?? BAE_MEASURED.order.sec, won: span(draw, (r) => r.result.usdOrder, krwPerUsd) ?? BAE_MEASURED.order.won },
    draw: cost(draw, BAE_MEASURED.draw), angle: cost(angle, BAE_MEASURED.angle),
    mend: cost(mend, BAE_MEASURED.mend, (r) => (r.result.usdImage ? r.result.usdImage + (r.result.usdOrder ?? 0) : undefined)),
  };
}

/** 지금 그림을 보고 고치는 값: 넓이(±10%) · 품질 · 모델이 같은 내 기록에서. 셋이 안 되면 null (재 본 값은 부르는 쪽이 쓴다). */
export function mendUsual(rows: readonly BaeJob[], like: { area: number; quality: string; model: string }, krwPerUsd: number): BaeCost | null {
  const same = rows.filter((r) => r.status === 'done' && r.kind === 'edit' && r.summary?.edit?.by === 'picture' && r.result?.quality === like.quality && r.result?.model === like.model
    && !!r.result.sec && !!r.result.usdImage && Math.abs((r.result.w ?? 0) * (r.result.h ?? 0) / like.area - 1) <= 0.1);
  const sec = middleHalf(same.map((r) => r.result.sec!)); const won = middleHalf(same.map((r) => (r.result.usdImage! + (r.result.usdOrder ?? 0)) * krwPerUsd));
  return sec && won ? { sec, won } : null;
}

/** 이어서 하는 두 가지의 값을 더한다 (주문서를 고치고 그리기). */
export const bothCost = (a: BaeCost, b: BaeCost): BaeCost => ({ sec: [a.sec[0] + b.sec[0], a.sec[1] + b.sec[1]], won: [a.won[0] + b.won[0], a.won[1] + b.won[1]] });

const between = ([a, b]: Span, unit: string) => (a === b ? `${a}${unit}` : `${a}~${b}${unit}`);
export const secText = (s: Span): string => between([Math.round(s[0]), Math.round(s[1])], '초');
/** '35초쯤' · '1분쯤' */
export const aboutText = (s: Span): string => { const mid = (s[0] + s[1]) / 2; return mid < 50 ? `${Math.floor(mid / 5) * 5}초쯤` : `${Math.max(1, Math.round(mid / 60))}분쯤`; };
/** 5원 단위 */
export const wonText = (w: Span): string => '약 ' + between([Math.round(w[0] / 5) * 5, Math.round(w[1] / 5) * 5], '원');
