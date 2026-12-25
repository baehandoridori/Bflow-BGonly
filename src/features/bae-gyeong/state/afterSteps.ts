/** 끝나면 이어서 (설계 5.2): 그림이 다 되면 이 PC 에서 이어 하는 일. 셋 다 0원이다. 여기는 셈과 글만 (돌리는 곳은 useBaeAfter). */
import { cleanIpcErrorMessage } from '../../../utils/ipcErrorMessage.ts';

export type BaeAfterStep = 'noise' | 'upscale' | 'save';
export interface BaeAfterPick { noise: boolean; upscale: boolean; save: boolean }
/** 처음에는 노이즈 제거만. 그다음부터는 마지막에 고른 대로. */
export const BAE_AFTER_FIRST: BaeAfterPick = { noise: true, upscale: false, save: false };

export interface BaeAfterAt {
  jobId: string; steps: BaeAfterStep[]; done: BaeAfterStep[]; doing: BaeAfterStep | null;
  failed: { step: BaeAfterStep; message: string } | null;
  /** 키운 그림의 작업 */
  bigId: string | null;
  /** 저장한 파일 이름 */
  file: string | null;
}

const ORDER: readonly BaeAfterStep[] = ['noise', 'upscale', 'save'];
/** 할 일의 차례. '표시한 곳만' 고친 그림은 조각이 이미 지금 그림을 따라가므로 노이즈 제거를 따로 하지 않는다. */
export const afterSteps = (p: BaeAfterPick, scope: 'marks' | 'all' | null): BaeAfterStep[] => ORDER.filter((s) => p[s] && !(s === 'noise' && scope === 'marks'));

/** 차례로 하나씩. 하나가 실패하면 거기서 멈춘다. */
export async function runAfter(steps: readonly BaeAfterStep[], run: Record<BaeAfterStep, () => Promise<void>>, on: (at: Pick<BaeAfterAt, 'done' | 'doing' | 'failed'>) => void): Promise<void> {
  const done: BaeAfterStep[] = [];
  for (const step of steps) {
    on({ done: [...done], doing: step, failed: null });
    try { await run[step](); } catch (e) { on({ done: [...done], doing: null, failed: { step, message: cleanIpcErrorMessage(e, '까닭을 알 수 없어요.') } }); return; }
    done.push(step);
  }
  on({ done, doing: null, failed: null });
}

const SHORT: Record<BaeAfterStep, string> = { noise: '노이즈 제거', upscale: '4K', save: '저장' };
/** '4K에서 멈췄어요: 메모리가 모자라요. 노이즈 제거까지 했어요.' */
export function afterFailText(at: Pick<BaeAfterAt, 'done' | 'failed'>): string {
  if (!at.failed) return '';
  const last = at.done[at.done.length - 1]; const why = at.failed.message.trim();
  return `${SHORT[at.failed.step]}에서 멈췄어요: ${why}${/[.!?]$/.test(why) ? '' : '.'}${last ? ` ${SHORT[last]}까지 했어요.` : ''}`;
}

/** 저장하는 PNG 의 이름. 같은 이름이 있으면 메인이 뒤에 번호를 붙인다. */
export const baePngName = (title: string, jobId: string, tail = '') => `BAE경_${title.replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 40) || jobId.slice(0, 8)}${tail}.png`;
