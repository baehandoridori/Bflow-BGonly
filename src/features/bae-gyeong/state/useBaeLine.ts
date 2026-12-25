/** 기준 정하기 (설계 5.7): 예전 그림이나 파일에서 온 그림이 무엇에서 나왔는지 사람이 잇는다. 만든 사람만. 화면부터 바뀌고, 저장하지 못하면 되돌아간다. */
import { toast } from 'sonner';
import { baeBaseIdOf, baeCanSetBase, baePlaceNameOf } from '@/shared/bae/lineage';
import { cleanIpcErrorMessage } from '@/utils/ipcErrorMessage';
import { openPick } from '../pick/usePick';
import { patchSummary, withBase } from './patchSummary';
import { summaryDeps } from './placeName';
import { shownJobs } from './shownJobs';

const oops = (e: unknown) => toast.error(cleanIpcErrorMessage(e, '기준을 정하지 못했어요. 다시 눌러 주세요.'));
/** base = null 이면 잇지 않기 */
export async function setBase(id: string, base: string | null, name = ''): Promise<void> {
  try {
    const undo = await patchSummary(summaryDeps, id, (s) => withBase(s, base));
    toast.success(base ? `“${name}”에 이었어요` : '이제 다른 그림에 이어지지 않아요', { action: { label: '되돌리기', onClick: () => { void undo().then((done) => { if (!done) toast('그 뒤에 기준을 다시 정해서 되돌리지 않았어요'); }, oops); } } });
  } catch (e) { oops(e); }
}
/** 고르는 창에서 기준을 고른다. 자기와 자기에게서 나온 그림은 고를 수 없고, 이미 이어져 있으면 '잇지 않기'도 할 수 있다. */
export async function askBase(id: string): Promise<void> {
  const byId = shownJobs(); const me = byId.get(id); if (!me) return; const now = baeBaseIdOf(me);
  const [got] = await openPick({
    title: '이 그림은 무엇에서 나왔나요', go: '기준으로 정하기', max: 1, ids: true, here: baePlaceNameOf(id, byId), exclude: [...byId.keys()].filter((x) => x === now || !baeCanSetBase(id, x, byId)),
    ...(now ? { none: { label: '잇지 않기', act: () => { void setBase(id, null); } } } : {}),
  });
  if (!got?.jobId) return;
  if (!baeCanSetBase(id, got.jobId, shownJobs())) { toast.error('이 그림에서 나온 그림은 기준이 될 수 없어요.'); return; }   // 창이 열린 뒤에 받은 팀 그림
  await setBase(id, got.jobId, got.name);
}
