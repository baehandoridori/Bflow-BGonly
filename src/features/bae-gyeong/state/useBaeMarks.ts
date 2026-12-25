/**
 * 그림마다 찍어 둔 번호와 그 자리에 적은 말 (설계 5.2). 열쇠는 그림의 작업 id — 그리는 중이면 만들어질 그림의 id 라서, 다 그려지면 그대로 고칠 곳이 된다.
 * 최근 스무 장까지, 이 PC 의 초안에 함께 담는다 (담고 되읽는 곳은 useBaeMake.ts).
 */
import { create } from 'zustand';
import { BAE_MARK, isBlankMark, marksToBook, readMarks, type BaeMark } from '../../../shared/bae/edit/marks.ts';

export interface BaeMarkBook { marks: BaeMark[]; whole: string; at: number }
type Books = Record<string, BaeMarkBook>;
const KEEP = 20;

let seq = 0;
export const newMarkId = (): string => `m${Date.now().toString(36)}${(seq++).toString(36)}`;

export function trimBooks(b: Books, max = KEEP): Books {
  const list = Object.entries(b);
  return list.length <= max ? b : Object.fromEntries(list.sort((x, y) => y[1].at - x[1].at).slice(0, max));
}

function readBooks(raw: unknown): Books {
  const out: Books = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [pic, v] of Object.entries(raw as Record<string, Partial<Record<keyof BaeMarkBook, unknown>>>)) {
    if (!v || typeof v !== 'object') continue;
    const list = Array.isArray(v.marks) ? v.marks.map((m, i) => ({ ...(m as object), n: i + 1 })) : [];
    const marks = marksToBook(readMarks(list), newMarkId).filter((m) => !isBlankMark(m)); const whole = typeof v.whole === 'string' ? v.whole.slice(0, BAE_MARK.WHOLE) : '';
    if (marks.length || whole) out[pic] = { marks, whole, at: typeof v.at === 'number' ? v.at : 0 };
  }
  return trimBooks(out);
}

/** 고치기로 보낸 표시와 말 */
export type BaeMarksSent = Pick<BaeMarkBook, 'marks' | 'whole'>;
/** 보낸 것을 뺀 나머지: 번호도 내용도 그대로인 것만 뺀다 (보낸 뒤에 바꾼 말은 새로 할 일이다). */
function leftOver(b: BaeMarkBook, sent: BaeMarksSent): BaeMarkBook {
  const gone = new Map(sent.marks.map((m) => [m.id, JSON.stringify(m)]));
  return { ...b, marks: b.marks.filter((m) => gone.get(m.id) !== JSON.stringify(m)), whole: b.whole === sent.whole ? '' : b.whole };
}

interface MarksState {
  books: Books;
  put(pic: string, p: Partial<Pick<BaeMarkBook, 'marks' | 'whole'>>): void;
  /** 고친 그림이 나왔다: 보낸 것만 지운다 (그리는 사이에 새로 적은 것은 남는다) */
  spend(pic: string, sent: BaeMarksSent): void;
  /** 찍어 둔 것을 다른 작업으로 (그림이 나오기 전에 주문서를 다시 만들면 작업 번호가 바뀐다) */
  move(from: string, to: string): void;
  /** 초안에서 읽은 것으로 채운다. 읽는 사이에 찍은 것은 그대로 둔다 */
  restore(raw: unknown): void;
}
export const useBaeMarks = create<MarksState>((set) => ({
  books: {},
  put: (pic, p) => set((s) => {
    const was = s.books[pic]; const now: BaeMarkBook = { marks: was?.marks ?? [], whole: was?.whole ?? '', ...p, at: Date.now() };
    const { [pic]: _old, ...rest } = s.books;
    return { books: now.marks.length || now.whole ? trimBooks({ ...rest, [pic]: now }) : rest };
  }),
  spend: (pic, sent) => set((s) => {
    const { [pic]: book, ...rest } = s.books; if (!book) return s; const now = leftOver(book, sent);
    return { books: now.marks.length || now.whole ? { ...rest, [pic]: now } : rest };
  }),
  move: (from, to) => set((s) => {
    const { [from]: book, ...rest } = s.books;
    return book && from !== to ? { books: { ...rest, [to]: book } } : s;
  }),
  restore: (raw) => set((s) => ({ books: trimBooks({ ...readBooks(raw), ...s.books }) })),
}));

const NONE: BaeMark[] = [];
/** 이 그림에 찍어 둔 것 (없으면 빈 목록, 늘 같은 것) */
export const marksOf = (books: Books, pic: string | null | undefined): BaeMark[] => (pic ? books[pic]?.marks ?? NONE : NONE);
