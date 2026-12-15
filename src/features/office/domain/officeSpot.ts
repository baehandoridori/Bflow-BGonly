/**
 * 책상 하나에 걸린 것과 올려 둔 것의 모양 — 무대 · 장면 · 책상 하나의 창 · 내 책상 패널이 같이 본다.
 * 아래쪽은 그 창(useOfficeSpot.tsx · ui/OfficeSpotPanel.tsx)의 셈이다: 무대에 줄 지도, 누가 지우고 떼는지, 못 본 쪽지, 그리던 낙서, 때를 적는 글.
 */
import { officeKoreanDay } from '../../../shared/officeLive.ts';
import { OFFICE_STICKY } from '../../../shared/officeTogether.ts';
import type { OfficeSticky } from '../../../shared/officeTogether.ts';
import { officeDoodleBlank, officeDoodleCopy } from './officeDoodle.ts';
import type { OfficeDoodle } from './officeDoodle.ts';
import type { OfficePixels } from './officePixels.ts';

/**
 * 쪽지 한 장이 무대에 서는 모양: 색과, 붙인 자리(x · y — 모니터 화면 안 쪽지 가운데, 왼쪽 위 0,0 · 오른쪽 아래 1,1)와 크기 배율(size).
 * 자리가 없으면(옛 앱이 붙인 것) 예전처럼 화면 위 테두리에 차례로 선다. shared/officeTogether.ts 의 OfficeSticky 의 같은 칸이다.
 */
export interface OfficeDeskPaper { color: string; x?: number; y?: number; size?: number }
/** 책상 하나에 걸린 것: 낙서(열쇠가 같으면 같은 그림이다)와, 붙은 쪽지들(차례대로). 무대와 장면이 함께 본다. */
export interface OfficeDeskSpot { doodle: { key: string; pixels: OfficePixels } | null; papers: readonly OfficeDeskPaper[] }

/**
 * 모니터 화면(16:9 의 낙서 자리) 위 쪽지 한 장(크기 1)의 한 변 — 그 화면 폭에 대한 비율. 무대의 모니터 하나 · 둘(낙서 폭 0.82칸)에서
 * 0.133칸으로, 자리가 없는 쪽지(0.13칸)와 거의 같다. 내 자리 화면도 이 비율로 그리면 무대와 같은 크기로 보인다.
 */
export const OFFICE_SCREEN_PAPER = 0.1625;
/** 쪽지의 크기 배율이 들 수 있는 폭(shared/officeTogether.ts 의 약속: 0.6~2, 없으면 1). */
export const OFFICE_PAPER_SIZE = { min: 0.6, max: 2 } as const;

/** 쪽지가 붙은 자리(x · y 가 둘 다 0~1 의 수)면 그 자리와 크기(0.6~2 로 맞춘다), 아니면 null(차례대로 선다). */
export function officeDeskPaperPlace(paper: OfficeDeskPaper): { x: number; y: number; size: number } | null {
  const { x, y, size } = paper, unit = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
  if (!unit(x) || !unit(y)) return null;
  const scale = typeof size === 'number' && Number.isFinite(size) ? Math.min(OFFICE_PAPER_SIZE.max, Math.max(OFFICE_PAPER_SIZE.min, size)) : 1;
  return { x, y, size: scale };
}
/** 쪽지 한 장의 모양을 글 하나로(같은지 견주는 데 쓴다). */
export const officeDeskPaperMark = (paper: OfficeDeskPaper): string => {
  const place = officeDeskPaperPlace(paper);
  return place ? `${paper.color}@${place.x},${place.y},${place.size}` : paper.color;
};
const samePapers = (a: readonly OfficeDeskPaper[], b: readonly OfficeDeskPaper[]) => a.length === b.length && a.every((one, at) => officeDeskPaperMark(one) === officeDeskPaperMark(b[at]));

/**
 * 책상 위의 물건 하나(창의 '책상 위 물건'과 내 책상 패널이 보인다). id 는 물건의 이름(shared/officeDeed.ts 의 OfficeThingKey)을 '|' 로
 * 이은 것, index 는 책상의 소품 목록에서의 차례, out 은 밖에 나가 있을 때의 한마디(책상에 있으면 '').
 */
export interface OfficeDeskThing { id: string; index: number; kind: string; name: string; out: string }

/** 꺼진 화면의 색: 휴가로 꺼진 모니터. 낙서의 빈 점은 흰 화면이다(v1.163.0 — domain/officeDoodle.ts 의 OFFICE_DOODLE_PAPER). */
export const OFFICE_SCREEN_DARK = '#141824';
/** F 가 닿는 남의 책상: 책상의 가장자리까지(칸). 물건에 손이 닿는 거리(OFFICE_THINGS.reach)와 같다 — 반 칸에 걸친 책상은 곁의 칸 가운데가 꼭 한 칸이라, 더 짧으면 바닥을 눌러 곁에 가도 닿지 않는다. */
export const OFFICE_SPOT_REACH = 1.1;

type Doodles = ReadonlyMap<string, OfficeDoodle>;
type Stickies = ReadonlyMap<string, readonly OfficeSticky[]>;

/**
 * 맞추기의 낙서와 쪽지를 무대에 줄 지도로. 아무것도 걸리지 않은 책상은 넣지 않는다. 앞의 것(before)과 같은 책상은 같은 객체를, 모두 같으면 같은
 * 지도를 준다. 둘 다 없으면(이 서버에 그 기능이 없다) null.
 */
export function officeSpotMap(doodles: Doodles | null, stickies: Stickies | null, before: ReadonlyMap<string, OfficeDeskSpot> | null): ReadonlyMap<string, OfficeDeskSpot> | null {
  if (!doodles && !stickies) return null;
  const next = new Map<string, OfficeDeskSpot>();
  for (const person of new Set([...(doodles?.keys() ?? []), ...(stickies?.keys() ?? [])])) {
    // 자리 · 크기는 있을 때만 옮긴다(옛 앱이 붙인 것에는 없다 — 그러면 예전처럼 선다).
    const doodle = doodles?.get(person), was = before?.get(person);
    const papers = (stickies?.get(person) ?? []).map(({ color, x, y, size }): OfficeDeskPaper => ({ color, ...(x !== undefined ? { x } : {}), ...(y !== undefined ? { y } : {}), ...(size !== undefined ? { size } : {}) }));
    if (!doodle?.pixels && papers.length === 0) continue;
    let hung = was?.doodle ?? null;
    if (!doodle?.pixels) hung = null;
    else if (hung?.pixels !== doodle.pixels) {
      // 번호가 그대로인데 그림이 다르면(아직 저장되지 않은 내 것) 다른 그림이다 — 열쇠도 달라야 다시 그려진다.
      let key = `${person}:${doodle.version}`;
      if (hung?.key === key) key += '+';
      hung = { key, pixels: doodle.pixels };
    }
    next.set(person, was && was.doodle === hung && samePapers(was.papers, papers) ? was : { doodle: hung, papers });
  }
  return before && before.size === next.size && [...next].every(([person, spot]) => before.get(person) === spot) ? before : next;
}

// ─── 누가 할 수 있는가(서버도 같은 것을 본다) ───

/** 낙서를 지울 수 있는가: 자리의 주인 · 그린 사람 · 사무실의 주인. */
export const officeCanErase = (me: string, host: boolean, desk: string, by: string): boolean => host || me === desk || me === by;
/** 쪽지를 뗄 수 있는가: 받은 사람 · 붙인 사람 · 사무실의 주인. */
export const officeCanUnstick = (me: string, host: boolean, desk: string, paper: Pick<OfficeSticky, 'by'>): boolean => host || me === desk || me === paper.by;
/** 이 책상에 더 붙일 수 없는 까닭. 붙일 수 있으면 ''. */
export function officeStickFull(me: string, desk: string, papers: readonly Pick<OfficeSticky, 'by'>[]): string {
  if (papers.length >= OFFICE_STICKY.desk) return `이 책상에는 쪽지를 ${OFFICE_STICKY.desk}장까지 붙일 수 있어요.`;
  return me !== desk && papers.filter(({ by }) => by === me).length >= OFFICE_STICKY.each
    ? `한 책상에는 ${OFFICE_STICKY.each}장까지 붙일 수 있어요. 앞의 것을 떼고 붙여 주세요.` : '';
}

// ─── 못 본 쪽지 ───

/** 내 책상의 쪽지 가운데 남이 붙인, seen 보다 새로운 것의 수. 본 적이 없으면(null) 모두 새것이다. */
export function officeStickiesFresh(papers: readonly OfficeSticky[], seen: string | null, me: string): number {
  const at = Date.parse(seen ?? '');
  return papers.filter((paper) => paper.by !== me && !(Date.parse(paper.at) <= at)).length;
}

/** 남이 붙인 것 가운데 가장 새 것의 때. 없으면 null. */
export function officeStickiesLatest(papers: readonly OfficeSticky[], me: string): string | null {
  let best: string | null = null;
  for (const { by, at } of papers) if (by !== me && Number.isFinite(Date.parse(at)) && (best === null || Date.parse(at) > Date.parse(best))) best = at;
  return best;
}

// ─── 그리던 낙서 ───

/** 아직 걸지 않은 낙서: 그리기 시작할 때 걸려 있던 것(base — 저장할 때 견준다)과 그리고 있는 그림(편집기가 그 자리에서 고친다). */
export interface OfficeSpotDraft { base: { version: number; pixels: OfficePixels | null }; pixels: OfficePixels }

/** 지금 걸린 것 위에 그리기 시작한다. 걸린 것의 사본이라 원본은 바뀌지 않는다. */
export const officeSpotDraft = (doodle: OfficeDoodle | null | undefined): OfficeSpotDraft => (
  { base: { version: doodle?.version ?? 0, pixels: doodle?.pixels ?? null }, pixels: officeDoodleCopy(doodle?.pixels ?? null) });

/** 바꾼 점이 하나라도 있는가. 없으면 이어 그릴 것도 없다. */
export function officeSpotDrawn({ base, pixels }: OfficeSpotDraft): boolean {
  const from = base.pixels ?? officeDoodleBlank();
  return pixels.data.some((value, at) => value !== from.data[at]);
}

// ─── 글 ───

/** '오늘 14:20' · '어제 17:05' · '12월 3일'(한국 시각). 읽을 수 없는 때면 ''. */
export function officeSpotTime(iso: string, now: number): string {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return '';
  const day = officeKoreanDay(at), clock = new Date(at + 9 * 3600_000).toISOString().slice(11, 16);
  if (day === officeKoreanDay(now)) return `오늘 ${clock}`;
  if (day === officeKoreanDay(now - 86_400_000)) return `어제 ${clock}`;
  return `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`;
}
