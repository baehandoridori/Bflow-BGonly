/**
 * 미리보기용 가짜 — 메인이 계정별 파일에 쓰는 사무실 배치(electron/officeLayoutStore.ts)를, 계정마다 브라우저 저장소의 값 하나로 흉내 낸다.
 * 같은 규칙을 지킨다: 저장하기 전에 모양을 검사하고, 읽을 때 모양이 틀리면 없는 것으로 본다(틀린 값은 옆 이름으로 옮겨 둔다).
 * 내 캐릭터 그림과 직접 그린 그림(office-art.<계정>.json)도 같은 방식으로 값 하나를 더 둔다.
 * 진짜 앱은 이 파일을 쓰지 않는다(브라우저 저장소에 배치를 두지 않는다).
 */
import {
  OFFICE_SNAPSHOT_LIST_LIMIT, isOfficeBoardNumber, officeSnapshotFileName, officeSnapshotOrder, officeSnapshotProblem, officeWhiteboardDataProblem,
  parseOfficeSnapshotName,
} from '../shared/officeBoards.ts';
import type { OfficeSnapshotInfo } from '../shared/officeBoards.ts';
import { officeSavedArtProblem, parseOfficeSavedArt } from '../shared/officeArt.ts';
import type { OfficeSavedArt } from '../shared/officeArt.ts';
import { officeSavedLayoutProblem, parseOfficeSavedLayout } from '../shared/officeLayout.ts';
import type { OfficeSavedLayout } from '../shared/officeLayout.ts';

export const OFFICE_PREVIEW_KEY = 'bflow:preview:office-layout:';
export const OFFICE_ART_PREVIEW_KEY = 'bflow:preview:office-art:';

type PreviewStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const keyOf = (userId: string) => OFFICE_PREVIEW_KEY + encodeURIComponent(userId);

/** 저장해 둔 배치. 없거나 모양이 틀리면 null. */
export function readPreviewOfficeLayout(storage: PreviewStorage, userId: string): OfficeSavedLayout | null {
  const key = keyOf(userId), text = storage.getItem(key);
  if (text === null) return null;
  let saved: OfficeSavedLayout | null = null;
  try { saved = parseOfficeSavedLayout(JSON.parse(text)); } catch { /* 깨진 글 */ }
  if (saved) return saved;
  storage.setItem(`${key}.broken`, text);
  storage.removeItem(key);
  return null;
}

/** 배치를 저장한다. 모양이 틀리면 던지고 아무것도 쓰지 않는다. */
export function writePreviewOfficeLayout(storage: PreviewStorage, userId: string, value: unknown): void {
  const problem = officeSavedLayoutProblem(value);
  if (problem) throw new Error(problem);
  storage.setItem(keyOf(userId), JSON.stringify(parseOfficeSavedLayout(value)));
}

const artKeyOf = (userId: string) => OFFICE_ART_PREVIEW_KEY + encodeURIComponent(userId);

/** 저장해 둔 그림. 없거나 모양이 틀리면 null(틀린 값은 옆 이름으로 옮겨 둔다). */
export function readPreviewOfficeArt(storage: PreviewStorage, userId: string): OfficeSavedArt | null {
  const key = artKeyOf(userId), text = storage.getItem(key);
  if (text === null) return null;
  let saved: OfficeSavedArt | null = null;
  try { saved = parseOfficeSavedArt(JSON.parse(text)); } catch { /* 깨진 글 */ }
  if (saved) return saved;
  storage.setItem(`${key}.broken`, text);
  storage.removeItem(key);
  return null;
}

/** 그림을 저장한다. 모양이 틀리면 던지고 아무것도 쓰지 않는다. */
export function writePreviewOfficeArt(storage: PreviewStorage, userId: string, value: unknown): void {
  const problem = officeSavedArtProblem(value);
  if (problem) throw new Error(problem);
  storage.setItem(artKeyOf(userId), JSON.stringify(parseOfficeSavedArt(value)));
}

// ─── 벽의 화이트보드(electron/officeBoardFiles.ts 의 흉내) ───
// 공유 폴더의 번호별 파일을 번호마다 값 하나로 둔다(계정과 무관 — 공유 폴더가 그렇다). 보관함의 PNG 는 크기가 커서 저장소에 넣지 않고
// 이 탭의 기억에만 둔다. 규칙(번호·모양 검사·이름·순서)은 진짜와 같은 것을 쓴다.

export const OFFICE_BOARD_PREVIEW_KEY = 'bflow:preview:office-board:';

/** 그 번호의 보드에 저장해 둔 것. 없으면 null. 깨진 글이면 던진다(진짜와 같다 — 빈 보드로 덮어쓰지 않게). */
export function readPreviewOfficeBoard(storage: PreviewStorage, board: unknown): unknown | null {
  if (!isOfficeBoardNumber(board)) throw new Error('보드 번호가 올바르지 않아요.');
  const text = storage.getItem(OFFICE_BOARD_PREVIEW_KEY + board);
  return text === null ? null : JSON.parse(text) as unknown;
}

export function writePreviewOfficeBoard(storage: PreviewStorage, board: unknown, data: unknown): void {
  if (!isOfficeBoardNumber(board)) throw new Error('보드 번호가 올바르지 않아요.');
  const problem = officeWhiteboardDataProblem(data);
  if (problem) throw new Error(problem);
  storage.setItem(OFFICE_BOARD_PREVIEW_KEY + board, JSON.stringify(data));
}

const previewSnapshots = new Map<string, Uint8Array>();

export function savePreviewOfficeSnapshot(board: unknown, png: unknown, when: Date): OfficeSnapshotInfo {
  if (!isOfficeBoardNumber(board)) throw new Error('보드 번호가 올바르지 않아요.');
  const problem = officeSnapshotProblem(png);
  if (problem) throw new Error(problem);
  for (let serial = 1; serial <= 99; serial++) {
    const name = officeSnapshotFileName(board, when, serial), info = parseOfficeSnapshotName(name);
    if (previewSnapshots.has(name) || !info) continue;
    previewSnapshots.set(name, (png as Uint8Array).slice());
    return info;
  }
  throw new Error('같은 시각에 저장한 그림이 너무 많아요. 잠시 뒤에 다시 눌러 주세요.');
}

export function listPreviewOfficeSnapshots(): OfficeSnapshotInfo[] {
  const found: OfficeSnapshotInfo[] = [];
  for (const name of previewSnapshots.keys()) { const info = parseOfficeSnapshotName(name); if (info) found.push(info); }
  return found.sort(officeSnapshotOrder).slice(0, OFFICE_SNAPSHOT_LIST_LIMIT);
}

export function readPreviewOfficeSnapshot(name: unknown): Uint8Array {
  const bytes = typeof name === 'string' ? previewSnapshots.get(name) : undefined;
  if (!bytes) throw new Error('보관함에 없는 그림이에요.');
  return bytes.slice();
}

/** 시험용: 이 탭이 기억하는 보관함을 비운다. */
export function clearPreviewOfficeSnapshots(): void {
  previewSnapshots.clear();
}
