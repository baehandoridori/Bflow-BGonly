/**
 * 칭호(이름 앞에 붙는 작은 색 표)의 화면 쪽 값 — 색의 이름 · 눌러서 채우는 보기 · 같은지 보기. 글과 색의 규칙(12자 · 여섯 색)은
 * shared/officeTogether.ts 에, 저장과 '먼저 바꾸고 안 되면 되돌리기'는 officeSceneSync.ts 에 있다. React · three · DOM 이 없다.
 */
import type { OfficeTitle } from '../../../shared/officeTogether.ts';

/** 칭호 전부(계정 id → 칭호). */
export type OfficeTitles = ReadonlyMap<string, OfficeTitle>;

/** 색 번호(0 ~ 5)의 이름. 색 자체는 office-live.css 의 .office-title[data-tone] 이 정한다(밝은 · 어두운 화면이 다르다). */
export const OFFICE_TITLE_TONE_NAMES = ['보라', '파랑', '초록', '노랑', '빨강', '분홍'] as const;

/** 눌러서 채우는 보기. 웃기되 깎아내리지 않는 것만 둔다. */
export const OFFICE_TITLE_IDEAS: readonly OfficeTitle[] = [
  { text: '방구대장', tone: 3 }, { text: '야근요정', tone: 0 }, { text: '마감의 신', tone: 4 }, { text: '커피 중독', tone: 1 },
  { text: '배경 장인', tone: 2 }, { text: '회의실 지박령', tone: 5 }, { text: '간식 탐지견', tone: 3 }, { text: '퇴근 1등', tone: 2 },
];

export const officeTitleSame = (a: OfficeTitle | null | undefined, b: OfficeTitle | null | undefined): boolean =>
  a === b || (!a && !b) || (!!a && !!b && a.text === b.text && a.tone === b.tone);

/** 새로 받은 칭호들. 내용이 같은 것은 전의 객체를 그대로 쓰고, 달라진 것이 하나도 없으면 전의 것을 통째로 준다(다시 그리지 않게). */
export function officeTitlesKept(before: OfficeTitles | null, next: OfficeTitles | null): OfficeTitles | null {
  if (!before || !next) return next;
  const kept = new Map([...next].map(([id, title]) => { const was = before.get(id); return [id, was && officeTitleSame(was, title) ? was : title] as const; }));
  return kept.size === before.size && [...kept].every(([id, title]) => before.get(id) === title) ? before : kept;
}
