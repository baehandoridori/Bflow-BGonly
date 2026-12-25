/** 장소 이름을 다시 적으면 그 그림의 기록에도 남긴다 (화면부터 바뀌고, 저장하지 못하면 되돌아간다). 기록에서 모아 볼 때만 쓰는 이름이라 PD 에게는 가지 않는다. */
import { toast } from 'sonner';
import type { BaeJob } from '@/shared/bae/jobs';
import { cleanIpcErrorMessage } from '@/utils/ipcErrorMessage';
import { baeGw } from '../useBaeStore';
import { patchSummary, withPlace, type PatchSummaryDeps } from './patchSummary';
import { useBaeJobs, visibleBaeJobs } from './useBaeJobs';
import { useBaeMake } from './useBaeMake';
import { useBaeTeam } from './useBaeTeam';

/** 화면에 있는 기록: 내 목록과, 팀 기록에서 본 것 (내 예전 그림은 내 목록에 아직 없을 수 있다) */
export const shownJobs = (): Map<string, BaeJob> => new Map([...useBaeTeam.getState().rows, ...visibleBaeJobs(useBaeJobs.getState())].map((j) => [j.id, j]));
const inMine = (id: string) => visibleBaeJobs(useBaeJobs.getState()).some((r) => r.id === id);
/** 내 기록의 요약을 고칠 때 쓰는 길 (장소 이름 · 기준 정하기) */
export const summaryDeps: PatchSummaryDeps = {
  row: (id) => shownJobs().get(id)!, send: (j, s) => baeGw().jobPatch(j.id, j.status, { summary: s }),
  put: (j) => { const now = { ...j, updatedAt: new Date().toISOString() }; if (inMine(j.id)) useBaeJobs.getState().putLocal(now); useBaeTeam.getState().put(now); },
};

export async function namePlace(jobId: string, name: string): Promise<void> {
  // 막 그린 그림은 아직 목록에 없을 수 있다
  if (!shownJobs().has(jobId)) await useBaeJobs.getState().load().catch(() => undefined);
  if (!shownJobs().has(jobId)) return;   // 서버에 못 남긴 그림: 적은 이름은 재료에 남아 다음 그림부터 간다
  const mine = (set: (s: NonNullable<BaeJob['summary']>) => BaeJob['summary']) => { const { job } = useBaeMake.getState(); if (job?.id === jobId && job.summary) useBaeMake.setState({ job: { ...job, summary: set(job.summary) } }); };
  try {
    await patchSummary(summaryDeps, jobId, (s) => withPlace(s, name));
    mine((s) => withPlace(s, name));   // 이어서 고치면 이 이름을 잇는다
  } catch (e) { toast.error(cleanIpcErrorMessage(e, '장소 이름을 남기지 못했어요. 다시 적어 주세요.')); }
}
