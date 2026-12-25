/**
 * 그림마다 찍어 둔 번호와 그 자리에 적은 말 (설계 5.2). 열쇠는 그림의 작업 id — 그리는 중이면 만들어질 그림의 id 라서, 다 그려지면 그대로 고칠 곳이 된다.
 * 최근 스무 장까지, 이 PC 의 초안에 함께 담는다 (담고 되읽는 곳은 useBaeMake.ts).
 */
import { create } from 'zustand';
import { BAE_INK_SAY, BAE_MARK, isBlankMark, marksToBook, readMarks, type BaeMark } from '../../../shared/bae/edit/marks.ts';
import type { BoardNote } from '../make/board/notesMath';

/** 그려서 알려 준 것 (설계 5.4): 칠한 것 · 빨간 것만 그린 투명한 PNG 의 데이터 주소, 그리고 이어 그릴 때 다시 고를 수 있는 빨간 메모들 */
export interface BaeInk { paint: string | null; notes: string | null; items: BoardNote[] }
export interface BaeMarkBook { marks: BaeMark[]; whole: string; ink?: BaeInk; at: number }
type Books = Record<string, BaeMarkBook>;
const KEEP = 20;

let seq = 0;
export const newMarkId = (): string => `m${Date.now().toString(36)}${(seq++).toString(36)}`;

export function trimBooks(b: Books, max = KEEP): Books {
  const list = Object.entries(b);
  return list.length <= max ? b : Object.fromEntries(list.sort((x, y) => y[1].at - x[1].at).slice(0, max));
}

/** 그린 것과 그 표시(kind 'ink')는 함께 있거나 함께 없다: 표시를 지우면 그린 것도 가고, 그린 것을 못 읽으면 표시도 뺀다 */
function paired(b: BaeMarkBook): BaeMarkBook {
  const { ink, ...rest } = b; const drawn = b.marks.some((m) => m.kind === 'ink');
  return drawn === !!ink ? b : drawn ? { ...rest, marks: b.marks.filter((m) => m.kind !== 'ink') } : rest;
}
const png = (v: unknown) => (typeof v === 'string' && v.startsWith('data:image/png;base64,') ? v : null);
function readInk(raw: unknown): BaeInk | null {
  const v = raw as Partial<Record<keyof BaeInk, unknown>> | null; const paint = png(v?.paint); const notes = png(v?.notes);
  return paint || notes ? { paint, notes, items: Array.isArray(v!.items) ? (v!.items as BoardNote[]) : [] } : null;
}

function readBooks(raw: unknown): Books {
  const out: Books = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [pic, v] of Object.entries(raw as Record<string, Partial<Record<keyof BaeMarkBook, unknown>>>)) {
    if (!v || typeof v !== 'object') continue;
    const list = Array.isArray(v.marks) ? v.marks.map((m, i) => ({ ...(m as object), n: i + 1 })) : [];
    const marks = marksToBook(readMarks(list), newMarkId).filter((m) => !isBlankMark(m)); const whole = typeof v.whole === 'string' ? v.whole.slice(0, BAE_MARK.WHOLE) : '';
    const ink = readInk(v.ink); const book = paired({ marks, whole, ...(ink ? { ink } : {}), at: typeof v.at === 'number' ? v.at : 0 });
    if (book.marks.length || whole) out[pic] = book;
  }
  return trimBooks(out);
}

/** 고치기로 보낸 표시와 말 */
export type BaeMarksSent = Pick<BaeMarkBook, 'marks' | 'whole' | 'ink'>;
/** 보낸 것을 뺀 나머지: 번호도 내용도 그대로인 것만 뺀다 (보낸 뒤에 바꾼 말과 이어 그린 것은 새로 할 일이다). */
function leftOver(b: BaeMarkBook, sent: BaeMarksSent): BaeMarkBook {
  const gone = new Map(sent.marks.map((m) => [m.id, JSON.stringify(m)])); const redrawn = b.ink !== sent.ink;
  return paired({ ...b, marks: b.marks.filter((m) => gone.get(m.id) !== JSON.stringify(m) || (m.kind === 'ink' && redrawn)), whole: b.whole === sent.whole ? '' : b.whole });
}

interface MarksState {
  books: Books;
  put(pic: string, p: Partial<Pick<BaeMarkBook, 'marks' | 'whole' | 'ink'>>): void;
  /** 그려서 알려 준 것을 고칠 곳 하나로. 이미 그렸으면 번호와 적은 말은 그대로 두고 그림만 바꾼다. null = 다 지웠다 */
  putInk(pic: string, drawn: (BaeInk & { loop: [number, number][] }) | null): void;
  /** 고친 그림이 나왔다: 보낸 것만 지운다 (그리는 사이에 새로 적은 것은 남는다) */
  spend(pic: string, sent: BaeMarksSent): void;
  /** 찍어 둔 것을 다른 작업으로 (그림이 나오기 전에 주문서를 다시 만들면 작업 번호가 바뀐다) */
  move(from: string, to: string): void;
  /** 초안에서 읽은 것으로 채운다. 읽는 사이에 찍은 것은 그대로 둔다 */
  restore(raw: unknown): void;
}
export const useBaeMarks = create<MarksState>((set, get) => ({
  books: {},
  put: (pic, p) => set((s) => {
    const { [pic]: was = { marks: [], whole: '' }, ...rest } = s.books; const now = paired({ ...was, ...p, at: Date.now() });
    return { books: now.marks.length || now.whole ? trimBooks({ ...rest, [pic]: now }) : rest };
  }),
  putInk: (pic, drawn) => {
    const marks = get().books[pic]?.marks ?? []; const had = marks.find((m) => m.kind === 'ink');
    if (!drawn) { if (had) get().put(pic, { marks: marks.filter((m) => m !== had) }); return; }
    const { loop, ...ink } = drawn; const [x, y] = loop.reduce((a, b) => (b[1] < a[1] ? b : a));   // 번호표는 고리의 가장 위에 (동그라미와 같다)
    const mark: BaeMark = { id: had?.id ?? newMarkId(), kind: 'ink', x, y: Math.max(0.03, y), pts: loop, say: had?.say ?? BAE_INK_SAY };
    get().put(pic, { marks: had ? marks.map((m) => (m === had ? mark : m)) : [...marks, mark], ink });
  },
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
