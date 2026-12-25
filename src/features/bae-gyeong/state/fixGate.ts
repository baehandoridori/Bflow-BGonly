/** 이 그림을 고칠 수 있나 (설계 5.3 '알아 둘 때'): 바로 고치기, 먼저 묻기, 크게 보기만. */
import type { BaeJob } from '../../../shared/bae/jobs';

export const AWAY_NOTE = '이 PC 에 원본이 없어서 미리보기(긴 변 1600)로 고쳐요.';
export type FixGate = { go: 'fix'; note: string | null } | { go: 'ask'; parentId: string; text: string } | { go: 'zoom' };
/** local = 이 PC 에 원본이 있다. 다른 그림을 그리는 중이면 찍고 적는 것은 되고 단추만 막힌다 (useBaeFix). */
export function fixGate(j: Pick<BaeJob, 'kind' | 'parentJobId'>, s: { mine: boolean; local: boolean }): FixGate {
  if (!s.mine || j.kind === 'layers') return { go: 'zoom' };
  if (j.kind === 'upscale' && j.parentJobId) return { go: 'ask', parentId: j.parentJobId, text: '키우기 전 그림을 고치고, 끝나면 다시 키울까요?' };
  return { go: 'fix', note: s.local ? null : AWAY_NOTE };
}
