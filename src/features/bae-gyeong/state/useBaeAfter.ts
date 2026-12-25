/**
 * 끝나면 이어서 (설계 5.2): 그림이 다 되면 고른 대로 노이즈 제거 → 4K → 저장. 셋 다 이 PC 에서 하고 0원이다.
 *   시작하는 곳은 그리기가 끝난 자리 하나뿐이다 (useBaeMake 의 drawn). 초안 · 기록을 읽는 길에서는 부르지 않으므로, 앱을 껐다 켜도 저절로 시작하지 않는다.
 *   4K 는 따로 한 장으로 남고, 저장은 마지막에 나온 그림을 한다. 하나가 실패하면 거기서 멈추고 어디까지 했는지 말한다.
 */
import { create } from 'zustand';
import { toast } from 'sonner';
import type { BaeVariant } from '@/shared/bae/jobs';
import { baeUpscalePlan } from '@/shared/bae/upscaleView';
import { cleanIpcErrorMessage } from '@/utils/ipcErrorMessage';
import { baeGw } from '../useBaeStore';
import { afterFailText, afterSteps, baePngName, runAfter, type BaeAfterAt, type BaeAfterPick, type BaeAfterStep } from './afterSteps';
import { benchPrefs } from './benchPrefs';
import { useBaeTools } from './useBaeTools';
import { useBaeUpscale } from './useBaeUpscale';

/** 막 다 그린 그림 한 장 */
export interface BaeDrawn {
  jobId: string; title: string; w: number; h: number; ratio: string | null; variant: BaeVariant; hasLock: boolean; scope: 'marks' | 'all' | null;
  /** 고친 그림이면 고치기 전 그림의 번호 */
  from: string | null;
}

interface AfterState {
  pick: BaeAfterPick;
  /** 이 그림을 고치면 이번 한 번만 4K 까지 한다 (4K 그림에서 '키우기 전 그림 고치기'로 왔다). 늘 고르는 것(pick)은 그대로 둔다 */
  again: string | null;
  askAgain(from: string | null): void;
  /** 저장할 폴더의 이름 (null = 아직 안 골랐다). 어디에 있는지는 메인만 안다 */
  folder: string | null;
  /** 작업마다 어디까지 했나 (앱이 켜져 있는 동안만) */
  at: Record<string, BaeAfterAt>;
  /** 스위치. 저장을 처음 켜면 폴더를 고르게 하고, 그만두면 꺼진 채로 둔다 */
  setPick(step: BaeAfterStep, on: boolean): Promise<void>;
  /** 골라 둔 폴더를 메인에 묻는다. 없으면 저장 스위치를 끈다 */
  askFolder(): Promise<void>;
  changeFolder(): Promise<void>;
  start(d: BaeDrawn): Promise<void>;
  /** 저장하지 못했을 때: 폴더를 다시 고르고 저장만 이어서 */
  saveAgain(jobId: string): Promise<void>;
}

const noFolder = (e: unknown) => toast.error(cleanIpcErrorMessage(e, '폴더를 고르지 못했어요.'));

export const useBaeAfter = create<AfterState>((set, get) => {
  const keep = (pick: BaeAfterPick) => { benchPrefs.set('after', pick); set({ pick }); };
  const pickFolder = async () => { const name = await baeGw().saveFolder('pick'); if (name) set({ folder: name }); return name; };
  const drawn = new Map<string, BaeDrawn>();
  /** 정한 차례를 한다. had = 앞에서 이미 한 것 */
  const go = async (d: BaeDrawn, steps: BaeAfterStep[], had: BaeAfterStep[]) => {
    const put = (p: Partial<BaeAfterAt>) => set((s) => ({ at: { ...s.at, [d.jobId]: { ...(s.at[d.jobId] ?? { jobId: d.jobId, steps, done: [], doing: null, failed: null, bigId: null, file: null }), ...p } } }));
    await runAfter(steps, {
      noise: () => useBaeTools.getState().noiseOn({ jobId: d.jobId, variant: d.variant, hasLock: d.hasLock }),
      upscale: async () => {
        if (baeUpscalePlan({ ratio: d.ratio, w: d.w, h: d.h }).done) return;   // 이미 그 크기로 그렸다
        const png = await baeGw().localFile(d.jobId, 'result.png'); if (!png) throw new Error('이 PC 에 원본이 없어요.');
        put({ bigId: await useBaeUpscale.getState().runQuiet({ blob: new Blob([png as BlobPart], { type: 'image/png' }), label: d.title, parentJobId: d.jobId, ratio: d.ratio }) });
      },
      save: async () => {
        const big = get().at[d.jobId]?.bigId ?? null;
        put({ file: await baeGw().saveAuto(big ?? d.jobId, baePngName(d.title, d.jobId, big ? '_4K' : '')) });
      },
    }, (p) => put({ ...p, done: [...had, ...p.done] }));
    const at = get().at[d.jobId]; if (at?.failed) toast.error(afterFailText(at));
  };

  return {
    pick: benchPrefs.get('after'), again: null, folder: null, at: {},
    askAgain: (again) => set({ again }),

    setPick: async (step, on) => {
      if (step === 'save' && on) {
        try { if (!(get().folder ?? await baeGw().saveFolder('get').then((f) => { set({ folder: f }); return f; })) && !(await pickFolder())) return; }
        catch (e) { noFolder(e); return; }
      }
      keep({ ...get().pick, [step]: on });
    },
    askFolder: async () => {
      const folder = await baeGw().saveFolder('get').catch(() => undefined); if (folder === undefined) return;   // 못 물었으면 그대로 둔다
      set({ folder });
      if (!folder && get().pick.save) keep({ ...get().pick, save: false });
    },
    changeFolder: async () => { try { await pickFolder(); } catch (e) { noFolder(e); } },

    start: async (d) => {
      const { pick, again } = get(); const once = !!d.from && d.from === again; if (once) set({ again: null });
      const steps = afterSteps({ ...pick, upscale: pick.upscale || once }, d.scope); if (!steps.length) return;
      drawn.set(d.jobId, d); await go(d, steps, []);
    },
    saveAgain: async (jobId) => {
      const at = get().at[jobId]; const d = drawn.get(jobId); if (!d || at?.failed?.step !== 'save') return;
      try { if (!(await pickFolder())) return; } catch (e) { noFolder(e); return; }
      if (get().at[jobId]?.failed) await go(d, ['save'], at.done);
    },
  };
});
