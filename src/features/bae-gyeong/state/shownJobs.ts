/** 화면에 있는 기록: 내 목록과, 팀 기록에서 본 것 (내 예전 그림이나 팀 그림은 내 목록에 없을 수 있다). 무엇에서 나왔고 어디인지는 이것으로 읽는다. */
import type { BaeJob } from '@/shared/bae/jobs';
import { useBaeJobs, visibleBaeJobs } from './useBaeJobs';
import { useBaeTeam } from './useBaeTeam';

export const shownJobs = (): Map<string, BaeJob> => new Map([...useBaeTeam.getState().rows, ...visibleBaeJobs(useBaeJobs.getState())].map((j) => [j.id, j]));
