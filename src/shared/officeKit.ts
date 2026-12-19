/**
 * 사무실 '내 캐릭터' 보관(옷장 · 동작 · 시선 · 기록)을 계정에 맞추는 공용 규격 — 메인(서버와 말하기) · 화면 · 미리보기(가짜 서버)가 같이 쓴다.
 * three 도 DOM 도 Node 도 모른다. 다른 공용 규격을 가져오지 않는다.
 *
 * 규칙의 정본은 서버 글이다: DEVLOG/migrations/2026-12-20-office-kit.sql. 서버는 갈래마다 번호를 지키고(어긋나면 PT409) 크기를 막을 뿐이고,
 * 어느 쪽을 쓸지(맞추기)는 화면의 것이다(src/features/office/domain/officeKitMerge.ts).
 *
 * 화면과 메인 사이에는 앱 저장소의 글(JSON) 그대로가 오간다. 메인은 서버에 보낼 때 줄여(deflate raw + base64) 적고, 받을 때 푼다 —
 * 미리보기의 가짜 서버는 줄이지 않고 그대로 둔다(크기 검사는 글의 길이로만 한다).
 */

/** 갈래 넷. 순서는 화면에 보이는 순서와 무관하다. */
export const OFFICE_KIT_PARTS = ['closet', 'motion', 'eyes', 'records'] as const;
export type OfficeKitPart = (typeof OFFICE_KIT_PARTS)[number];

/**
 * 한 갈래의 글(앱 저장소의 JSON 글)의 가장 큰 길이. 동작은 앱 안 저장소의 읽기 한도(9,000,000자 — domain/officeAnimation.ts)와 같다.
 * 메인은 이보다 긴 글을 보내지도 받지도 않는다.
 */
export const OFFICE_KIT_TEXT_MAX: Readonly<Record<OfficeKitPart, number>> = Object.freeze({ closet: 9_000_000, motion: 9_000_000, eyes: 1_000_000, records: 2_000_000 });

/** 서버에 적는 줄인 글(base64)의 가장 큰 길이. 서버 글의 v_limit 과 같다(테스트가 견준다). */
export const OFFICE_KIT_PACKED_MAX: Readonly<Record<OfficeKitPart, number>> = Object.freeze({ closet: 3_000_000, motion: 3_000_000, eyes: 200_000, records: 400_000 });

/** 서버에 있는 한 갈래: 번호, 글, 그 글을 고친 때(ISO — 모르면 null). */
export interface OfficeKitRow { version: number; text: string; at: string | null }
/** 읽기의 답. now 는 서버에 있는 갈래의 번호 전부, changed 는 have 의 번호와 다른 갈래의 본문. 없는 갈래는 둘 다에 없다. */
export interface OfficeKitPage { now: Partial<Record<OfficeKitPart, number>>; changed: Partial<Record<OfficeKitPart, OfficeKitRow>> }
/** 저장의 답: 새 번호와 서버가 적은 고친 때. */
export interface OfficeKitSaved { version: number; at: string | null }
/** 읽기에 싣는 '이미 가진 번호'. */
export type OfficeKitHave = Partial<Record<OfficeKitPart, number>>;

export function isOfficeKitPart(value: unknown): value is OfficeKitPart {
  return typeof value === 'string' && (OFFICE_KIT_PARTS as readonly string[]).includes(value);
}

/** 고친 때: ISO 로 읽히는 글이면 그 글, 아니면 null. */
export function readOfficeKitAt(value: unknown): string | null {
  return typeof value === 'string' && value.length <= 64 && Number.isFinite(Date.parse(value)) ? value : null;
}

/** 가진 번호의 모양. 어긋난 칸은 뺀다(없는 것으로 읽혀 본문이 다시 올 뿐이다). */
export function readOfficeKitHave(value: unknown): OfficeKitHave {
  const have: OfficeKitHave = {};
  if (!isRecord(value)) return have;
  for (const part of OFFICE_KIT_PARTS) if (isVersion(value[part])) have[part] = value[part] as number;
  return have;
}

/**
 * 화면이 받는 읽기의 답(글은 이미 풀린 것). 모르는 갈래는 버리고, 갈래 하나라도 모양이 틀리면 null(조용한 실패 — 받는 쪽은 아무것도 바꾸지 않는다).
 */
export function readOfficeKitPage(value: unknown): OfficeKitPage | null {
  if (!isRecord(value) || !isRecord(value.now) || !isRecord(value.changed)) return null;
  const page: OfficeKitPage = { now: {}, changed: {} };
  for (const part of OFFICE_KIT_PARTS) {
    const version = value.now[part];
    if (version !== undefined) {
      if (!isVersion(version) || version < 1) return null;
      page.now[part] = version;
    }
    const row = value.changed[part];
    if (row === undefined) continue;
    if (!isRecord(row) || !isVersion(row.version) || row.version < 1 || typeof row.text !== 'string' || row.text.length > OFFICE_KIT_TEXT_MAX[part]) return null;
    if (page.now[part] !== row.version) return null;
    page.changed[part] = { version: row.version, text: row.text, at: readOfficeKitAt(row.at) };
  }
  return page;
}

export function readOfficeKitSaved(value: unknown): OfficeKitSaved | null {
  return isRecord(value) && isVersion(value.version) && value.version >= 1 ? { version: value.version, at: readOfficeKitAt(value.at) } : null;
}

/** 보낼 글의 검사(메인 · 미리보기가 같다): 갈래 · 번호 · 글의 길이 · JSON 인지. 보낼 수 없으면 까닭(글), 보내도 되면 null. */
export function officeKitSaveProblem(part: unknown, expected: unknown, text: unknown, at: unknown): string | null {
  if (!isOfficeKitPart(part) || !isVersion(expected) || (at !== null && readOfficeKitAt(at) === null)) return OFFICE_KIT_SAYS.shape;
  if (typeof text !== 'string' || text.length === 0) return OFFICE_KIT_SAYS.shape;
  if (text.length > OFFICE_KIT_TEXT_MAX[part]) return OFFICE_KIT_SAYS.big;
  try { JSON.parse(text); } catch { return OFFICE_KIT_SAYS.shape; }
  return null;
}

/** 서버 글과 같은 거절의 글(가짜 서버 · 메인이 같은 말을 한다). */
export const OFFICE_KIT_SAYS = {
  shape: '저장할 내용의 모양이 올바르지 않아요.',
  big: '너무 커서 계정에 저장하지 못했어요.',
  mine: '내 것만 저장할 수 있어요.',
  mineRead: '내 것만 읽을 수 있어요.',
} as const;

/** Postgres INTEGER 자리의 번호. */
function isVersion(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= 2_147_483_647;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
