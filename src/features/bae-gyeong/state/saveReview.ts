/**
 * 내 검수 남기기 (설계 5.8). 화면부터 바꾸고, 남기지 못하면 앞의 검수로 돌리고 적던 것을 다시 연다.
 * 표시한 그림(review.jpg)은 이 PC 의 그 작업 폴더에 둔다: 피드백 내보내기에 들어간다. 그림을 못 남겨도 검수는 남는다.
 */
import type { BaeEditMark } from '../../../shared/bae/edit/marks.ts';
import type { BaeJob } from '../../../shared/bae/jobs';
import { readMarks } from '../../../shared/bae/edit/marks.ts';
import { reviewRecord, reviewTouched, useBaeReviews } from './useBaeReviews.ts';

export interface SaveReviewDeps {
  row(id: string): BaeJob | undefined;
  /** 화면의 줄을 바꾼다 */
  put(j: BaeJob): void;
  send(j: BaeJob, review: Record<string, unknown> | null): Promise<unknown>;
  /** 표시를 얹은 그림 (JPEG) */
  draw(src: string, marks: readonly BaeEditMark[]): Promise<Uint8Array>;
  /** 표시한 그림을 그 작업 폴더에 (null = 지운다) */
  keep(id: string, jpeg: Uint8Array | null): Promise<unknown>;
}

/** src = 지금 보이는 그림의 주소. 돌려주는 것은 남긴 검수 (null = 비워서 지웠다, undefined = 바뀐 것이 없다) */
export async function saveReview(d: SaveReviewDeps, id: string, src: string | null): Promise<Record<string, unknown> | null | undefined> {
  const { drafts, drop } = useBaeReviews.getState(); const draft = drafts[id]; const j = d.row(id); if (!draft || !j) return undefined;
  const was = (j.selfReview ?? null) as Record<string, unknown> | null; drop(id);
  if (!reviewTouched(was, draft)) return undefined;   // 글자로 견주지 않는다: 서버를 다녀오면 칸의 차례가 바뀐다
  const next = reviewRecord(draft, was);
  const show = (selfReview: Record<string, unknown> | null) => d.put({ ...(d.row(id) ?? j), selfReview });
  show(next);
  try { await d.send(d.row(id) ?? j, next); } catch (e) { show(was); useBaeReviews.getState().open(id, draft); throw e; }
  const marks = readMarks(next?.marks);
  try { await d.keep(id, marks.length && src ? await d.draw(src, marks).catch(() => null) : null); } catch { /* 내보낼 때 표시한 그림만 빠진다 */ }
  return next;
}
