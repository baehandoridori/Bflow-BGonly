/**
 * 사무실 '내 캐릭터' 액팅의 보관(v1.187.0) 공용 규격 — 메인(이 PC 의 파일 · 서버와 말하기) · 화면 · 미리보기(가짜 서버)가 같이 쓴다.
 * three 도 DOM 도 Node 도 모른다. 다른 공용 규격을 가져오지 않는다.
 *
 * 조각 하나 = 이 PC 의 파일 하나(office-acts.<계정>.<조각>.json) = 서버의 한 줄(office_acts):
 *   o-<이름>  옷 한 벌의 액팅(모양은 src/features/office/domain/officeActsDoc.ts)
 *   look      지금 입은 벌 { v: 1, at, outfit, mark, face?, gear? } — 작아서 줄이지 않고 그대로 적는다(서버가 이것으로 '지금 입은 벌'을 안다)
 *             v1.191.0 부터 지금 짓고 쓰고 있는 것(face · gear)이 함께 있다. 옛 앱이 다시 쓰면 그 둘은 빠진다
 *   wear      표정과 쓰는 것의 그림(모양은 src/features/office/domain/officeWearDoc.ts)
 * 규칙의 정본은 서버 글이다: DEVLOG/migrations/2026-12-24-office-acts.sql. 한도는 거기의 수와 같다(테스트가 견준다).
 */

/** 옷 한 벌의 저장 글(JSON)과, 서버에 적는 줄인 글(deflate raw + base64)의 가장 큰 길이. 넘으면 이 PC 에만 저장한다. */
export const OFFICE_ACTS_TEXT_MAX = 6_000_000;
export const OFFICE_ACTS_PACKED_MAX = 1_000_000;
/** look 의 글의 가장 큰 길이. */
export const OFFICE_ACTS_LOOK_MAX = 500;
/** 그린 것이 있는 벌의 수 · 한 계정의 조각 수(지운 자리도 센다). */
export const OFFICE_ACTS_OUTFITS = 12;
export const OFFICE_ACTS_PIECES = 60;
/** 한 번에 물을 수 있는 동료의 수. 본문은 서버가 한 번에 이만큼쯤(줄인 글의 글자)에서 끊으므로, 번호만 온 것은 다시 묻는다. */
export const OFFICE_ACTS_ASK = 40;
export const OFFICE_ACTS_BODY = 2_000_000;

export const OFFICE_ACTS_LOOK = 'look', OFFICE_ACTS_WEAR = 'wear';
/** 조각의 이름(글자의 모양은 isOfficeActsPiece 가 본다). 파일 이름과 서버의 열쇠에 그대로 쓰인다. */
export type OfficeActsPiece = string;
export function isOfficeActsPiece(value: unknown): value is OfficeActsPiece {
  return typeof value === 'string' && /^(look|wear|o-[a-z0-9]{1,16})$/.test(value);
}
export const isOfficeOutfitPiece = (value: unknown): value is string => isOfficeActsPiece(value) && value.startsWith('o-');

const accountName = (userId: string) => (/^[a-z0-9_-]{1,64}$/.test(userId) ? userId : '=' + Array.from(new TextEncoder().encode(userId), (byte) => byte.toString(16).padStart(2, '0')).join(''));
/** 그 계정의 조각들의 파일 이름 앞머리와, 조각 하나의 파일 이름. */
export const officeActsFileHead = (userId: string): string => `office-acts.${accountName(userId)}.`;
export const officeActsFileName = (userId: string, piece: string): string => `${officeActsFileHead(userId)}${piece}.json`;

/** 이 PC 의 파일에 적어도 되는 글인가. 안 되면 까닭. 무엇이 들었는지는 화면이 안다(모르는 칸도 그대로 두어야 하므로 여기서 고치지 않는다). */
export function officeActsFileProblem(piece: unknown, text: unknown): string | null {
  if (!isOfficeActsPiece(piece)) return OFFICE_ACTS_SAYS.shape;
  // 서버 한도를 넘는 것도 이 PC 에는 적는다 — 그린 것을 잃지 않게. 끝없이 커지는 것만 막는다.
  if (typeof text !== 'string' || !text.startsWith('{') || text.length > OFFICE_ACTS_TEXT_MAX * 10) return OFFICE_ACTS_SAYS.shape;
  return null;
}

// ─── 서버와 주고받는 것 ───

/** 가진 번호: 조각 → 번호. */
export type OfficeActsHave = Record<string, number>;
/** 서버의 한 조각. text 가 null 이면 지운 자리다. */
export interface OfficeActsRow { version: number; text: string | null; at: string | null }
/** now: 서버에 있는 조각의 번호 전부(동료의 것은 look · wear 와 지금 입은 벌만). changed: 가진 번호와 다른 것의 본문. */
export interface OfficeActsPage { now: OfficeActsHave; changed: Record<string, OfficeActsRow> }
/** 물음: 내 것(null 이면 묻지 않는다)과 동료들의 것. */
export interface OfficeActsAsk { mine: OfficeActsHave | null; others: Record<string, OfficeActsHave> }
export interface OfficeActsAnswer { mine: OfficeActsPage | null; others: Record<string, OfficeActsPage> }
export interface OfficeActsSaved { version: number; at: string | null }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isVersion = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= 2_147_483_647;
export const readOfficeActsAt = (value: unknown): string | null => (typeof value === 'string' && value.length <= 64 && Number.isFinite(Date.parse(value)) ? value : null);

/** 가진 번호의 모양. 어긋난 칸은 뺀다(없는 것으로 읽혀 본문이 다시 올 뿐이다). */
export function readOfficeActsHave(value: unknown): OfficeActsHave {
  const have: OfficeActsHave = {};
  if (isRecord(value)) for (const [piece, version] of Object.entries(value)) if (isOfficeActsPiece(piece) && isVersion(version)) have[piece] = version;
  return have;
}
export function readOfficeActsAsk(value: unknown): OfficeActsAsk {
  const ask: OfficeActsAsk = { mine: null, others: {} };
  if (!isRecord(value)) return ask;
  if (isRecord(value.mine)) ask.mine = readOfficeActsHave(value.mine);
  if (isRecord(value.others)) for (const [id, have] of Object.entries(value.others).slice(0, OFFICE_ACTS_ASK)) if (id && id.length <= 200) ask.others[id] = readOfficeActsHave(have);
  return ask;
}

/** 조각 하나의 글이 받을 만한 크기인가(풀린 글). */
const fits = (piece: string, text: string) => text.length <= (piece === OFFICE_ACTS_LOOK ? OFFICE_ACTS_LOOK_MAX : OFFICE_ACTS_TEXT_MAX);
/** 읽기의 답 한 묶음(글은 이미 풀린 것). 모르는 이름의 조각은 버리고, 아는 조각의 모양이 틀리면 그 조각만 뺀다 — 한 벌이 깨져도 나머지는 쓴다. */
export function readOfficeActsPage(value: unknown): OfficeActsPage | null {
  if (!isRecord(value) || !isRecord(value.now) || !isRecord(value.changed)) return null;
  const page: OfficeActsPage = { now: {}, changed: {} };
  for (const [piece, version] of Object.entries(value.now)) if (isOfficeActsPiece(piece) && isVersion(version) && version >= 1) page.now[piece] = version;
  for (const [piece, row] of Object.entries(value.changed)) {
    if (page.now[piece] === undefined || !isRecord(row) || row.version !== page.now[piece]) continue;
    if (row.text !== null && (typeof row.text !== 'string' || !fits(piece, row.text))) continue;
    page.changed[piece] = { version: row.version as number, text: row.text as string | null, at: readOfficeActsAt(row.at) };
  }
  return page;
}
export function readOfficeActsAnswer(value: unknown): OfficeActsAnswer | null {
  if (!isRecord(value) || !isRecord(value.others)) return null;
  const mine = value.mine === null || value.mine === undefined ? null : readOfficeActsPage(value.mine);
  if (value.mine && !mine) return null;
  const answer: OfficeActsAnswer = { mine, others: {} };
  for (const [id, page] of Object.entries(value.others)) { const read = readOfficeActsPage(page); if (read) answer.others[id] = read; }
  return answer;
}
export function readOfficeActsSaved(value: unknown): OfficeActsSaved | null {
  return isRecord(value) && isVersion(value.version) && value.version >= 1 ? { version: value.version, at: readOfficeActsAt(value.at) } : null;
}

/** 서버에 보낼 것의 검사(메인 · 미리보기가 같다). text 가 null 이면 지우기. 보내도 되면 null. */
export function officeActsSaveProblem(piece: unknown, expected: unknown, text: unknown, at: unknown): string | null {
  if (!isOfficeActsPiece(piece) || !isVersion(expected) || (at !== null && readOfficeActsAt(at) === null)) return OFFICE_ACTS_SAYS.shape;
  if (text === null) return piece === OFFICE_ACTS_LOOK ? OFFICE_ACTS_SAYS.shape : null;
  if (typeof text !== 'string' || !text.startsWith('{')) return OFFICE_ACTS_SAYS.shape;
  return fits(piece, text) ? null : OFFICE_ACTS_SAYS.big;
}

/** 서버 글과 같은 거절의 글. */
export const OFFICE_ACTS_SAYS = {
  shape: '저장할 내용의 모양이 올바르지 않아요.',
  big: '그림이 너무 많아 계정에 저장하지 못했어요.',
  many: '액팅을 보관하는 옷이 너무 많아요.',
  mine: '내 것만 저장할 수 있어요.',
} as const;

// ─── look ───

/** 표정 · 쓰는 것 하나의 이름표(domain/officeWearDoc.ts). */
export const isOfficeWearId = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9]{1,12}$/.test(value);
/** 쓰는 것의 상태: '+id' 쓰고 있다 · '-id' 벗었다(벗었을 때 그림이 보인다). 적혀 있지 않으면 빼 둔 것이다. */
export const isOfficeGearState = (value: unknown): value is string => typeof value === 'string' && (value[0] === '+' || value[0] === '-') && isOfficeWearId(value.slice(1));
/** 지금 짓고 쓰고 있는 것. face 가 '' 이면 기본 표정이다. */
export interface OfficeWearNow { face: string; gear: readonly string[] }
export const OFFICE_GEAR_STATES = 8;
/** 실시간으로 알리는 글: '표정|+id|-id'(소식 k:'m' 의 w). 아무것도 없으면 '|' — 없는 칸(옛 앱)과 다르다. */
export const officeWearText = ({ face, gear }: OfficeWearNow): string => [face, ...(gear.length ? gear : [''])].join('|');
export function readOfficeWearText(value: unknown): OfficeWearNow | null {
  if (typeof value !== 'string' || value.length > 160) return null;
  const [face, ...gear] = value.split('|');
  if ((face && !isOfficeWearId(face)) || !gear.length || gear.length > OFFICE_GEAR_STATES) return null;
  if (gear.length === 1 && gear[0] === '') return { face, gear: [] };
  return gear.every(isOfficeGearState) ? { face, gear } : null;
}

/**
 * 지금 입은 벌. mark 는 그 벌을 입은 그림의 표식(domain/officeActsDoc.ts 의 officeArtMark): 동료는 그 그림이 온 때부터 이 벌로 바꾼다.
 * wear(v1.191.0): 지금 짓고 쓰고 있는 것. 옛 앱이 다시 쓴 look 에는 없다 — 없으면(undefined) 이 PC 의 것을 지킨다. 한 번도 만들지 않은 사람은 적지 않는다.
 */
export interface OfficeActsLook { at: string | null; outfit: string; mark: string; wear?: OfficeWearNow }
export function readOfficeActsLook(text: string | null | undefined): OfficeActsLook | null {
  if (!text || text.length > OFFICE_ACTS_LOOK_MAX) return null;
  try {
    const data: unknown = JSON.parse(text);
    if (!isRecord(data) || data.v !== 1 || !isOfficeOutfitPiece(data.outfit)) return null;
    const wear = typeof data.face === 'string' && Array.isArray(data.gear) ? readOfficeWearText(officeWearText({ face: data.face, gear: data.gear.map(String) })) : null;
    return { at: readOfficeActsAt(data.at), outfit: data.outfit, mark: typeof data.mark === 'string' && data.mark.length <= 64 ? data.mark : '', ...(wear ? { wear } : {}) };
  } catch {
    return null;
  }
}
export const writeOfficeActsLook = ({ at, outfit, mark, wear }: OfficeActsLook): string => JSON.stringify({ v: 1, at, outfit, mark, ...(wear ? { face: wear.face, gear: wear.gear } : {}) });
