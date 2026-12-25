/** 장소 이름을 다시 적으면 그 그림의 기록에도 남긴다 (화면부터 바뀌고, 저장하지 못하면 되돌아간다). 기록에서 모아 볼 때만 쓰는 이름이라 PD 에게는 가지 않는다. */
import { toast } from 'sonner';
import type { BaeJob, BaeJobSummary } from '@/shared/bae/jobs';
import { baeBaseIdOf, baePlaceNameOf } from '@/shared/bae/lineage';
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
  row: (id) => shownJobs().get(id), send: (j, s) => baeGw().jobPatch(j.id, j.status, { summary: s }),
  put: (j) => { const now = { ...j, updatedAt: new Date().toISOString() }; if (inMine(j.id)) useBaeJobs.getState().putLocal(now); useBaeTeam.getState().put(now); },
};

export const placeOf = (id: string | null | undefined): string | null => (id ? baePlaceNameOf(id, shownJobs()) : null);
/** 고르는 창의 '지금 장소': 기준 배경 가운데 기록에서 고른 첫 그림의 장소 */
export const placeOfBases = (bases: readonly { jobId?: string | null }[]): string | null => placeOf(bases.find((b) => b.jobId)?.jobId);
/** 비어 있는 장소 이름 칸에 흐리게 적는 말. 비우면 물려받는 것은 첫 기준 배경의 장소다 (drawRecord 의 baeDrawKind 와 같은 것) */
export const placeAsk = (bases: readonly { jobId?: string | null }[]): string => { const up = placeOf(bases[0]?.jobId); return up ? `비우면 기준과 같은 ‘${up}’` : '예) 편의점 앞, 거실'; };

export async function namePlace(jobId: string, name: string): Promise<void> {
  // 막 그린 그림은 아직 목록에 없을 수 있다
  if (!shownJobs().has(jobId)) await useBaeJobs.getState().load().catch(() => undefined);
  if (!shownJobs().has(jobId)) return;   // 서버에 못 남긴 그림: 적은 이름은 재료에 남아 다음 그림부터 간다
  const all = shownJobs(); const up = baeBaseIdOf(all.get(jobId)!); const put = (s: BaeJobSummary) => withPlace(s, name, up && baePlaceNameOf(up, all));
  /** 지금 재료가 따라가는 그림의 이름 (따라가는 그림이 없으면 null) */
  const drawn = () => { const { of } = useBaeMake.getState(); return of && (baePlaceNameOf(of.job, shownJobs()) ?? ''); }; const was = drawn();
  try {
    await patchSummary(summaryDeps, jobId, put);
    const { job } = useBaeMake.getState(); if (job?.id === jobId && job.summary) useBaeMake.setState({ job: { ...job, summary: put(job.summary) } });   // 이어서 고치면 이 이름을 잇는다
    const now = drawn(), make = useBaeMake.getState(); if (now !== null && now !== was && make.placeName.trim() === was) make.setPlaceName(now);   // 재료에 적힌 이름도 따라간다 (다른 이름을 적어 두었으면 그대로)
  } catch (e) { toast.error(cleanIpcErrorMessage(e, '장소 이름을 남기지 못했어요. 다시 적어 주세요.')); }
}
