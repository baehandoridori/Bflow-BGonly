import { promisify } from 'node:util';
import { deflateRaw, inflateRaw } from 'node:zlib';
import { OFFICE_ACTS_LOOK, OFFICE_ACTS_LOOK_MAX, OFFICE_ACTS_PACKED_MAX, OFFICE_ACTS_TEXT_MAX, isOfficeActsPiece, readOfficeActsAt } from '../src/shared/officeActs';
import type { OfficeActsPage } from '../src/shared/officeActs';

// 액팅의 글을 서버에 적는 모양(deflate raw + base64)으로 줄이고 푼다. look 만은 짧은 JSON 그대로다. 서버와 말하기(officeServerStore.ts)와 동료 것 남겨 두기(officeActsSeen.ts)가 같이 쓴다.
const squeeze = promisify(deflateRaw), spread = promisify(inflateRaw);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 1 && (value as number) <= 2_147_483_647;

/** 보낼 글. null(지우기)은 그대로. */
export const officeActsPackText = async (piece: string, text: string | null): Promise<string | null> =>
  (text === null || piece === OFFICE_ACTS_LOOK ? text : (await squeeze(Buffer.from(text, 'utf8'))).toString('base64'));

/** 서버의 한 조각(줄인 글 그대로). data 가 null 이면 지운 자리다. */
export interface OfficeActsPackedRow { version: number; data: string | null; at: string | null }
export interface OfficeActsPackedPage { now: Record<string, number>; changed: Record<string, OfficeActsPackedRow> }
export interface OfficeActsPacked { mine: OfficeActsPackedPage | null; others: Record<string, OfficeActsPackedPage> }

/** 읽기의 답(또는 이 PC 에 남긴 것)의 모양을 본다. 모르는 조각은 버리고, 본문의 모양이 틀린 조각은 그것만 뺀다 — 번호는 남으므로 화면은 '받지 못했다'로 안다. */
export function readOfficeActsPackedPage(value: unknown): OfficeActsPackedPage | null {
  if (!isRecord(value) || !isRecord(value.now) || !isRecord(value.changed)) return null;
  const page: OfficeActsPackedPage = { now: {}, changed: {} };
  for (const [piece, version] of Object.entries(value.now)) if (isOfficeActsPiece(piece) && isCount(version)) page.now[piece] = version;
  for (const [piece, row] of Object.entries(value.changed)) {
    if (!isRecord(row) || page.now[piece] === undefined || row.version !== page.now[piece]) continue;
    const { data } = row;
    if (data !== null && (typeof data !== 'string' || data.length > (piece === OFFICE_ACTS_LOOK ? OFFICE_ACTS_LOOK_MAX : OFFICE_ACTS_PACKED_MAX))) continue;
    page.changed[piece] = { version: row.version as number, data: data as string | null, at: readOfficeActsAt(row.at) };
  }
  return page;
}
export function readOfficeActsPacked(data: unknown): OfficeActsPacked | null {
  if (!isRecord(data) || !isRecord(data.others)) return null;
  const mine = data.mine === null || data.mine === undefined ? null : readOfficeActsPackedPage(data.mine);
  if (data.mine && !mine) return null;
  const others: OfficeActsPacked['others'] = {};
  for (const [id, value] of Object.entries(data.others)) { const page = readOfficeActsPackedPage(value); if (page) others[id] = page; }
  return { mine, others };
}
/** 줄인 글을 푼 한 묶음. 풀리지 않는 조각은 본문만 빠진다. */
export async function officeActsUnpackPage(page: OfficeActsPackedPage): Promise<OfficeActsPage> {
  const changed: OfficeActsPage['changed'] = {};
  for (const [piece, { version, data, at }] of Object.entries(page.changed)) {
    if (data === null || piece === OFFICE_ACTS_LOOK) { changed[piece] = { version, text: data, at }; continue; }
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) continue;
    try {
      const text = (await spread(Buffer.from(data, 'base64'), { maxOutputLength: OFFICE_ACTS_TEXT_MAX * 2 })).toString('utf8');
      if (text.length <= OFFICE_ACTS_TEXT_MAX) changed[piece] = { version, text, at };
    } catch { /* 이 조각만 쓰지 않는다 */ }
  }
  return { now: { ...page.now }, changed };
}
