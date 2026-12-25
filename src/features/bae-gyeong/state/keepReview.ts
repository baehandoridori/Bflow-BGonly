/** 적던 검수를 내 기록에 남긴다 (순서와 되돌리기는 saveReview.ts, 여기는 앱의 줄 · 통로 · 알림을 잇는다). */
import { toast } from 'sonner';
import { cleanIpcErrorMessage } from '@/utils/ipcErrorMessage';
import { markedFrom } from '../make/markImage';
import { baeGw } from '../useBaeStore';
import { baeDataUrlBytes } from './baeBases';
import { summaryDeps } from './placeName';
import { shownJobs } from './shownJobs';
import { saveReview, type SaveReviewDeps } from './saveReview';

const deps: SaveReviewDeps = {
  row: (id) => shownJobs().get(id), put: summaryDeps.put,
  send: (j, review) => baeGw().jobPatch(j.id, j.status, { selfReview: review }),
  draw: async (src, marks) => baeDataUrlBytes(await markedFrom(src, marks))!.bytes,
  keep: (id, jpeg) => baeGw().reviewImage(id, jpeg),
};
/** src = 지금 보이는 그림의 주소 (표시를 얹어 이 PC 에 남긴다) */
export async function keepReview(id: string, src: string | null): Promise<void> {
  try {
    const r = await saveReview(deps, id, src);
    if (r !== undefined) toast.success(r ? '검수를 남겼어요' : '검수를 지웠어요');
  } catch (e) { toast.error(cleanIpcErrorMessage(e, '검수를 남기지 못했어요. 적던 것은 그대로 있어요.')); }
}
