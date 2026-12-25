/** 이 PC 의 두 그림으로 표시한 곳만 끼운다 (insetJob 에 앱의 통로와 엔진을 이어 준다). 0원. */
import type { BaeEditRecord } from '@/shared/bae/edit/marks';
import { baeDenoise, baeMend } from '../engines';
import { baeGw } from '../useBaeStore';
import { insetJob, type Inset, type InsetDeps } from './insetJob';

const deps: InsetDeps = {
  read: (id, name) => baeGw().localFile(id, name as 'source.png' | 'gpt.png'), mend: baeMend, set: (c) => baeGw().resultSet(c),
  clean: async (b) => (await baeDenoise(b, () => undefined)).blob,
};
export const insetHere = (jobId: string, edit: BaeEditRecord) => insetJob(deps, { id: jobId, summary: { edit } });

/** 표시마다 어디까지 넓혀 붙였나 ('달라진 곳'의 테두리). 저장하지 않으므로 볼 때 한 번 다시 셈한다. 원본이 없는 PC 에서는 빈 목록. */
const seen = new Map<string, Promise<Inset['areas']>>();
export function insetAreas(jobId: string, edit: BaeEditRecord): Promise<Inset['areas']> {
  const was = seen.get(jobId); if (was) return was;
  const now = insetJob({ ...deps, set: async () => undefined }, { id: jobId, summary: { edit } }).then((r) => r.areas, () => []);
  seen.set(jobId, now); if (seen.size > 12) seen.delete(seen.keys().next().value!);
  return now;
}
