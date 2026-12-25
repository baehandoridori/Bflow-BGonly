/** 작업판에서 고칠 곳을 고칠 때 지나는 곳. 그려서 알려 준 번호를 지우면 그린 것도 함께 사라지므로 되돌리기를 보인다. */
import { toast } from 'sonner';
import { BAE_MARK, type BaeMark } from '@/shared/bae/edit/marks';
import { marksOf, useBaeMarks, type BaeInk } from './useBaeMarks';

const isInk = (m: BaeMark) => m.kind === 'ink';
export function bookMarks(pic: string, next: { marks?: BaeMark[]; whole?: string }): void {
  const M = useBaeMarks.getState(); const was = M.books[pic]; M.put(pic, next);
  const at = was?.marks.findIndex(isInk) ?? -1; if (at < 0 || !was.ink || marksOf(useBaeMarks.getState().books, pic).some(isInk)) return;
  const mark = was.marks[at]; const { ink } = was; toast('그려서 알려 준 것을 지웠어요', { action: { label: '되돌리기', onClick: () => back(pic, at, mark, ink) } });
}
/** 있던 차례로 돌려놓는다. 그사이에 새로 그렸으면 새 것이 남는다 */
function back(pic: string, at: number, mark: BaeMark, ink: BaeInk): void {
  const M = useBaeMarks.getState(); const now = marksOf(M.books, pic); if (now.some(isInk)) return;
  if (now.length >= BAE_MARK.MAX) { toast(`한 번에 ${BAE_MARK.MAX}곳까지 찍을 수 있어요`); return; }
  M.put(pic, { marks: [...now.slice(0, at), mark, ...now.slice(at)], ink });
}
