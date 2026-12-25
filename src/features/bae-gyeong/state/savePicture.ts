/** 그림을 파일로 저장하기: 원래 크기 그대로, 또는 다른 모양으로 (설계 5.8). 저장 창은 메인이 띄운다. */
import { toast } from 'sonner';
import { drawSizes, type RatioId, type TierId } from '@/shared/bae/order';
import { cleanIpcErrorMessage } from '@/utils/ipcErrorMessage';
import { baeFinishPicture } from '../engines';
import { drawFhd, drawSide } from '../make/exportDraw';
import { exportName, type BaeSaveKind } from '../make/exportPictures';
import { shapeOf, type ShapeDeps, type ShapeOf } from '../make/saveShape';
import { baeGw } from '../useBaeStore';

const deps: ShapeDeps = {
  file: (id, name) => baeGw().localFile(id, name).catch(() => null),
  get: async (url) => { const r = await fetch(url).catch(() => null); if (!r?.ok) throw new Error('그림을 불러오지 못했어요. 인터넷이 되는지 보고 다시 눌러 주세요.'); return r.blob(); },
  fhd: drawFhd, side: drawSide, back: async (rough, t) => (await baeFinishPicture(rough, drawSizes(t.ratio as RatioId, t.tier as TierId, t.tilt), null, false)).blob,
  save: (name, png) => baeGw().savePicture(name, png),
};
/** 그만두면 아무 말도 하지 않는다 */
function say(where: string | null, more = '') {
  if (where) toast.success(`저장했어요${more}`); else if (!window.baeGyeongAPI) toast.message('테스트 모드에서는 파일로 저장하지 않아요.');
}
const fail = (e: unknown) => toast.error(cleanIpcErrorMessage(e, '저장하지 못했어요.'));
export async function savePng(id: string, title: string): Promise<void> {
  try { say(await baeGw().saveAs(id, exportName(title.trim() || id.slice(0, 8)))); } catch (e) { fail(e); }
}
export async function saveShape(kind: BaeSaveKind, t: ShapeOf): Promise<void> {
  try { const r = await shapeOf(deps, kind, t); say(r.where, r.preview ? '. 이 PC에 원본이 없어서 미리보기로 만들었어요' : ''); } catch (e) { fail(e); }
}
