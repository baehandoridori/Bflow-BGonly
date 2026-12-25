/** 기다리는 동안의 문구와 시계 (설계 5.2). 셈만 한다. */
import type { BaeActiveJob } from '../state/useBaeMake';
import { secText, type BaeUsual } from './usual.ts';

export interface WaitNow {
  step: 'order' | 'revise' | 'draw' | 'memo' | 'angle' | 'mend' | 'inset' | 'done';
  /** 이 걸음이 시작된 뒤 몇 초 */
  sec: number; partials: number;
  /** 재료에 따라 붙는 말 (주문서), 이 PC 에서 마무리하는 일의 이름 (inset) */
  reads: readonly string[];
  orderSec: number | null; drawSec: number | null; won: number | null;
}

/** 지금 작업이 어느 걸음인지. hasLibrary = 비슷한 팀 배경을 PD 가 고르는 중인지. */
export function waitNow(j: BaeActiveJob, sec: number, hasLibrary: boolean, krwPerUsd: number): WaitNow {
  const n: Omit<WaitNow, 'step'> = { sec, partials: j.partials.length, reads: [], orderSec: j.orderSec, drawSec: null, won: null };
  if (j.phase === 'done' && j.result) return { ...n, step: 'done', drawSec: j.result.sec, won: j.result.costUsd == null ? null : Math.round(j.result.costUsd * krwPerUsd) };
  if (j.phase === 'ordering') return { ...n, step: 'order', reads: waitReads(j, hasLibrary) };
  if (j.phase === 'revising' || (j.phase === 'ordered' && j.fix && j.orderSec === null)) return { ...n, step: 'revise' };   // 고쳐 그리기를 막 눌러 PD 에게 보낼 것을 준비하는 동안도
  if (j.finishing) return { ...n, step: 'inset', reads: [j.finishing] };
  if (j.edit?.by === 'picture') return { ...n, step: 'mend', reads: j.memo === 'reading' ? ['PD가 고칠 곳 보는 중'] : j.edit.scope === 'all' ? ['그림 전체를 다시 그리는 중'] : [] };
  return { ...n, step: j.angle ? (j.angle.memo === 'reading' ? 'memo' : 'angle') : 'draw' };
}

/** 문구. PHRASE_MS(4.3초)마다 다음 것으로 가고 마지막에서 머문다. */
export function waitWords(n: WaitNow): string[] {
  if (n.partials > 0 && (n.step === 'draw' || n.step === 'angle' || n.step === 'mend')) return ['중간 그림이 왔어요', '조금만 더요'];
  switch (n.step) {
    case 'order': return ['PD가 러프를 읽는 중', ...n.reads, '주문서 쓰는 중'];
    case 'revise': return ['PD가 고칠 곳 보는 중', '주문서 고치는 중'];
    case 'draw': return ['러프 따라 구도 잡는 중', '그림체 맞추는 중'];
    case 'memo': return ['PD가 메모 읽는 중'];
    case 'angle': return ['입체 판 따라 구도 잡는 중', '원래 그림 색 맞추는 중', '새로 보이는 곳 칠하는 중'];
    case 'mend': return n.reads.length ? [...n.reads] : ['그 자리만 다시 그리는 중'];
    case 'inset': return n.reads.length ? [...n.reads] : ['이어 붙이는 중'];
    case 'done': return ['완성!'];
  }
}

/** PD 가 러프 말고 읽는 것 (보낸 재료에 있는 것만). */
export function waitReads(j: Pick<BaeActiveJob, 'inputs'>, hasLibrary: boolean): string[] {
  const inp = j.inputs; if (!inp) return [];
  return [
    inp.rough.noteCount > 0 && '빨간 메모 읽는 중',
    inp.place && (inp.place.mode === 'sheet' ? '부품 시트 보는 중' : '기준 배경 보는 중'),
    inp.refs.length > 0 && '참고 그림 보는 중',
    hasLibrary && !inp.place && '비슷한 팀 배경 찾는 중',
  ].filter((v): v is string => typeof v === 'string');
}

export function clockText(n: WaitNow, u: BaeUsual): string {
  switch (n.step) {
    case 'order': case 'revise': return `주문서 ${n.sec}초째 · 보통 ${secText(u.order.sec)}`;
    case 'draw': return `그림 ${n.sec}초째 · 보통 ${secText(u.draw.sec)}`;
    case 'angle': return `그림 ${n.sec}초째 · 보통 ${secText(u.angle.sec)}`;
    case 'mend': return `고치는 중 ${n.sec}초째 · 보통 ${secText(u.mend.sec)}`;
    case 'memo': return `메모 ${n.sec}초째`;
    case 'inset': return '';
    case 'done': return [n.orderSec !== null && `주문서 ${n.orderSec}초`, n.drawSec !== null && `그림 ${n.drawSec}초`, n.won !== null && `${n.won.toLocaleString('ko-KR')}원`].filter(Boolean).join(' · ');
  }
}
