/**
 * 적던 검수 (설계 5.8): 그림마다 고른 것 · 적은 말 · 찍은 자리. 다른 그림을 보고 와도, 앱을 껐다 켜도 남고 '저장'과 '그만두기'에서 비운다.
 * 찍어 둔 번호(useBaeMarks)와 같은 규칙이지만 다른 책이다: 검수에 찍은 것은 '이 표시로 고치기'를 눌러야 고칠 곳이 된다.
 */
import { create } from 'zustand';
import { BAE_MARK, isBlankMark, marksForRecord, marksToBook, readMarks, type BaeMark } from '../../../shared/bae/edit/marks.ts';
import type { BaeReviewPaneView, BaeReviewView } from '../home/benchTypes';
import { newMarkId } from './useBaeMarks.ts';

export const BAE_REVIEW_SAY = 4000;   // 좋았던 점 · 아쉬운 점 한 칸에 적을 수 있는 글자 수 (메인이 받는 검수는 모두 합쳐 2만 자)
const KEEP = 20;
/** did = 열어만 본 것이 아니라 사람이 고쳤다. 남긴 검수를 다 지운 것도 적던 것이라, 비었는지로는 가를 수 없다 */
type Draft = BaeReviewView & { at: number; did?: true }; type Drafts = Record<string, Draft>;
export const NO_REVIEW: BaeReviewView = { rate: '', good: '', bad: '', marks: [] };
const RATES = ['좋음', '보통', '다시'] as const;
const text = (v: unknown) => (typeof v === 'string' ? v : '');

/** 기록에 남은 내 검수를 화면의 모양으로. 예전 검수의 marks 는 숫자다 (readMarks 가 거른다). */
export function readReview(raw: unknown, newId: (n: number) => string = (n) => `r${n}`): BaeReviewView {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>; let n = 0;
  return { rate: RATES.find((x) => x === r.rate) ?? '', good: text(r.good), bad: text(r.bad), marks: marksToBook(readMarks(r.marks), () => newId(++n)) };
}
export const isBlankReview = (v: BaeReviewView): boolean => !v.rate && !v.good.trim() && !v.bad.trim() && !v.marks.some((m) => !isBlankMark(m));

/** 기록에 남길 모양. 모두 비웠으면 null (검수를 지운다). 화면이 모르는 예전 칸(표시한 수 · 문제 고르기)은 그대로 둔다. */
export function reviewRecord(v: BaeReviewView, was: Record<string, unknown> | null): Record<string, unknown> | null {
  const { rate: _rate, good: _good, bad: _bad, marks: old, ...rest } = was ?? {};
  const marks = marksForRecord(v.marks.filter((m) => !isBlankMark(m))); const kept = { ...rest, ...(marks.length ? { marks } : typeof old === 'number' ? { marks: old } : {}) };
  return isBlankReview(v) && !Object.keys(kept).length ? null : { rate: v.rate, good: v.good.trim(), bad: v.bad.trim(), ...kept };
}

/** 남긴 검수에서 무엇이라도 바꿨나. 열어만 보았으면 적던 것이 아니다 */
export function reviewTouched(raw: unknown, draft: BaeReviewView): boolean {
  const core = (v: BaeReviewView) => JSON.stringify(reviewRecord(v, null)); return core(draft) !== core(readReview(raw));
}
/** 검수 칸에 보일 것: 남긴 것과 적던 것 */
export function reviewPane(raw: unknown, draft: BaeReviewView | undefined, on: boolean): BaeReviewPaneView {
  const saved = readReview(raw);
  return { saved: isBlankReview(saved) ? null : saved, draft: draft && (on || reviewTouched(raw, draft)) ? draft : null };
}

const same = (a: BaeMark, b: BaeMark) => { const { id: _a, ...x } = a; const { id: _b, ...y } = b; return JSON.stringify(x) === JSON.stringify(y); };
/** '이 표시로 고치기': 고칠 곳에 이미 찍은 것 뒤에 붙인다. 이미 옮긴 것은 건너뛰고, 열두 곳이 넘은 수를 돌려준다. */
export function reviewFixes(have: readonly BaeMark[], review: readonly BaeMark[], newId: () => string = newMarkId): { marks: BaeMark[]; left: number } {
  const more = review.filter((m) => !isBlankMark(m) && !have.some((h) => same(h, m))); const room = Math.max(0, BAE_MARK.MAX - have.length);
  return { marks: [...have, ...more.slice(0, room).map((m) => ({ ...m, id: newId() }))], left: Math.max(0, more.length - room) };
}

function readDrafts(raw: unknown): Drafts {
  const out: Drafts = {}; if (!raw || typeof raw !== 'object') return out;
  for (const [pic, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object' || (v as Draft).did !== true) continue; const r = v as Record<string, unknown>;
    const d = readReview({ ...r, marks: Array.isArray(r.marks) ? r.marks.map((m, i) => ({ ...(m as object), n: i + 1 })) : [] }, () => newMarkId());
    out[pic] = { ...d, did: true, at: typeof r.at === 'number' ? r.at : 0 };
  }
  return out;
}
const trim = (d: Drafts): Drafts => { const list = Object.entries(d); return list.length <= KEEP ? d : Object.fromEntries(list.sort((a, b) => b[1].at - a[1].at).slice(0, KEEP)); };

interface ReviewsState {
  drafts: Drafts;
  /** 지금 검수 칸이 열린 그림들 (다른 그림을 보고 와도 열린 채다. 앱을 끄면 닫힌다) */
  on: Readonly<Record<string, true>>;
  /** 검수 칸을 연다. 적던 것이 있으면 그것에서, 없으면 남긴 검수에서 시작한다. 비운 것을 되돌릴 때는 비우기 전의 초안을 통째로 준다 (고쳤다는 표시까지 돌아온다) */
  open(pic: string, saved: BaeReviewView): void;
  put(pic: string, p: Partial<BaeReviewView>): void;
  /** 칸만 닫는다. 고친 것이 있으면 적던 것으로 남고, 열어만 봤으면 남기지 않는다 */
  close(pic: string): void;
  /** 적던 것을 비우고 닫는다 */
  drop(pic: string): void;
  /** 초안에서 읽은 것으로 채운다. 읽는 사이에 적은 것은 그대로 둔다 */
  restore(raw: unknown): void;
}
const without = <T,>(o: Readonly<Record<string, T>>, k: string): Record<string, T> => { const { [k]: _gone, ...rest } = o; return rest; };
export const useBaeReviews = create<ReviewsState>((set) => ({
  drafts: {}, on: {},
  open: (pic, saved) => set((s) => ({ on: { ...s.on, [pic]: true }, drafts: s.drafts[pic] ? s.drafts : trim({ ...s.drafts, [pic]: { ...saved, at: Date.now() } }) })),
  put: (pic, p) => set((s) => ({ drafts: trim({ ...s.drafts, [pic]: { ...NO_REVIEW, ...s.drafts[pic], ...p, did: true, at: Date.now() } }) })),
  close: (pic) => set((s) => ({ on: without(s.on, pic), drafts: s.drafts[pic]?.did ? s.drafts : without(s.drafts, pic) })),
  drop: (pic) => set((s) => ({ on: without(s.on, pic), drafts: without(s.drafts, pic) })),
  restore: (raw) => set((s) => ({ drafts: trim({ ...readDrafts(raw), ...s.drafts }) })),
}));
