/** 이 PC 의 두 그림으로 표시한 곳만 끼운다 (insetJob 에 앱의 통로와 엔진을 이어 준다). 0원. */
import type { BaeEditRecord } from '@/shared/bae/edit/marks';
import { baeDenoise, baeMend } from '../engines';
import { baeGw } from '../useBaeStore';
import { insetJob } from './insetJob';

export const insetHere = (jobId: string, edit: BaeEditRecord) => insetJob({
  read: (id, name) => baeGw().localFile(id, name as 'source.png' | 'gpt.png'), mend: baeMend, set: (c) => baeGw().resultSet(c),
  clean: async (b) => (await baeDenoise(b, () => undefined)).blob,
}, { id: jobId, summary: { edit } });
