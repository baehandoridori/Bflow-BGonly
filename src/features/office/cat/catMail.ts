/**
 * 고양이가 물고 있는 쪽지들 — 누구에게 갈 무슨 색 쪽지이고 언제 가져다주나. 시계도 통로도 없다(catBrain.ts 가 부른다).
 *
 * 아는 길은 둘이다: 서버에서 읽은 목록(사무실과 수첩을 열 때)과, 누가 방금 맡겼거나 붙였다는 소식. 서버가 맞으므로 읽으면 통째로 바꾼다. 다만 그 답이 오는
 * 사이에 들은 것은 답에 아직 없을 수 있고, 방금 붙인 것은 아직 있을 수 있다. 그 둘만 가린다.
 */
export interface CatLetter {
  /** 받을 사람. */
  to: string;
  /** 색의 번호(officeCat.ts 의 OFFICE_CAT_PAPERS). */
  g: number;
  /** 가져다줄 때(ms). */
  due: number;
}
/** from 은 입에 문 때, till 은 입을 떠날 때(되돌려 주러 가는 중이면 그때까지는 물고 있다). */
interface Held extends CatLetter { from: number; till: number }

/** 소식으로 들은 지 이만큼(ms)까지는 서버의 답에 없어도 둔다 · 때가 이만큼까지 달라도 같은 쪽지다(소식은 초까지만 싣는다). */
const JUST = 10_000, SAME = 3_000;
/** 붙인 지 이만큼(ms)까지는 서버의 답에 남아 있어도 붙인 것으로 본다. 서버는 그때까지 이만큼 이른 것도 함께 붙인다. */
const POSTED = 120_000, EARLY = 60_000;
const same = (a: CatLetter, b: CatLetter): boolean => a.to === b.to && a.g === b.g && Math.abs(a.due - b.due) < SAME;

export class CatMail {
  private list: Held[] = [];
  private posted: Array<{ to: string; at: number }> = [];

  /** 서버에서 읽은 목록으로 바꾼다. */
  set(read: readonly CatLetter[], t: number): void {
    const kept = this.list.filter((one) => one.till > t && (one.till < Infinity || t - one.from < JUST));
    this.posted = this.posted.filter((one) => t - one.at < POSTED);
    this.list = [...kept, ...read.filter((one) => !kept.some((had) => same(had, one)) && !this.posted.some((post) => post.to === one.to && one.due <= post.at + EARLY)).map((one) => ({ ...one, from: 0, till: Infinity }))];
  }
  /** 누가 맡겼다. from 부터 물고 있다. */
  add(letter: CatLetter, from: number): void { if (!this.list.some((one) => same(one, letter))) this.list.push({ ...letter, from, till: Infinity }); }
  /** 맡긴 사람에게 되돌려 준다: at 까지는 물고 있다. 같은 사람에게 가는 같은 색이 또 있으면 때가 가장 가까운 것이다. */
  close({ to, g, due }: CatLetter, at: number): void {
    const [one] = this.list.filter((had) => had.to === to && had.g === g && had.till === Infinity).sort((a, b) => Math.abs(a.due - due) - Math.abs(b.due - due));
    if (one) one.till = at;
  }
  /** 그 사람의 책상에 붙였다: 때가 된 것은 모두(서버도 그렇게 옮긴다). */
  post(to: string, t: number): void {
    this.list = this.list.filter((one) => one.to !== to || one.due > t + EARLY);
    this.posted.push({ to, at: t });
  }
  /** 서버에 붙이지 못했다: 다음에 읽으면 다시 물고 있다. */
  unpost(to: string): void { this.posted = this.posted.filter((one) => one.to !== to); }

  /** 지금 입에 물고 있는 것들. 먼저 가져다줄 것이 앞이다. */
  held(t: number): readonly CatLetter[] { return this.list.filter((one) => one.from <= t && t < one.till).sort((a, b) => a.due - b.due || (a.to < b.to ? -1 : 1)); }
  /** 다음에 가져다줄 것. */
  next(t: number): CatLetter | null { return this.list.filter((one) => one.from <= t && one.till === Infinity).sort((a, b) => a.due - b.due || (a.to < b.to ? -1 : 1))[0] ?? null; }
}
