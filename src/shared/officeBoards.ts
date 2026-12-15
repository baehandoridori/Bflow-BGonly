/**
 * 사무실 벽의 보드 — 번호와 이름의 규칙. 메인(파일)과 화면(패널·그리기)이 같이 쓴다. three 도 DOM 도 모른다.
 *
 * 화이트보드의 번호는 벽붙이 id 의 숫자다(whiteboard-3 → 3번).
 * - 1번 보드 = 앱에 이미 있는 공유 화이트보드 그대로다: 같이 그리는 방 'bflow-whiteboard-shared', 저장 파일 'whiteboard-public.json'.
 *   (대시보드의 화이트보드 위젯 '공유' 탭과 같은 그림이다.)
 * - 2번부터는 번호를 붙여 따로 둔다: 방 'bflow-whiteboard-shared-2', 파일 'whiteboard-public-2.json'(1번 파일과 같은 공유 폴더).
 *   v1.164.0 부터 2번부터도 1번처럼 그 방에서 같이 그린다(한솔 결정 2026-12-15 — "화이트보드는 다같이 써야하니까").
 *   방이 처음 만들어질 때만 그 보드의 파일 그림으로 시작하고(그 전까지 파일에만 그려 둔 그림을 잃지 않게), 그 뒤로는 방이 원본이고
 *   파일은 1번처럼 닫을 때 남기는 사본이다(벽의 판이 읽는다).
 * - 보드를 벽에서 떼어도 저장한 그림은 지우지 않는다. 새로 붙이는 보드는 비어 있는 가장 작은 번호를 받으므로(officeNextBoardNumber),
 *   같은 번호로 다시 붙이면 그 그림이 다시 보인다 — 1번을 뗐다가 다시 붙여도 기존 공유 화이트보드로 돌아온다.
 *
 * '저장'(그 순간을 PNG 로 남기기)은 같은 공유 폴더의 'whiteboard-snapshots' 폴더에 'board-<번호>-<날짜>-<시각>.png' 로 쌓는다.
 */

export const OFFICE_BOARD_KINDS = ['whiteboard', 'notice', 'calendar'] as const;
export type OfficeBoardKind = typeof OFFICE_BOARD_KINDS[number];

export function isOfficeBoardKind(value: unknown): value is OfficeBoardKind {
  return typeof value === 'string' && (OFFICE_BOARD_KINDS as readonly string[]).includes(value);
}

/** 보드 번호는 1~99. */
export const OFFICE_MAX_BOARD_NUMBER = 99;

export function isOfficeBoardNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= OFFICE_MAX_BOARD_NUMBER;
}

/** 벽붙이 id('whiteboard-3')에서 보드 번호를 읽는다. 그 종류의 id 꼴이 아니거나 번호가 범위 밖이면 null. */
export function officeBoardNumber(id: string, kind: OfficeBoardKind = 'whiteboard'): number | null {
  const match = /^([a-z]+)-([1-9]\d?)$/.exec(id);
  if (!match || match[1] !== kind) return null;
  const n = Number(match[2]);
  return isOfficeBoardNumber(n) ? n : null;
}

/** 새로 붙일 보드의 번호: 쓰고 있지 않은 가장 작은 번호. 99개가 다 찼으면 null. */
export function officeNextBoardNumber(ids: Iterable<string>, kind: OfficeBoardKind = 'whiteboard'): number | null {
  const used = new Set<number>();
  for (const id of ids) { const n = officeBoardNumber(id, kind); if (n !== null) used.add(n); }
  for (let n = 1; n <= OFFICE_MAX_BOARD_NUMBER; n++) if (!used.has(n)) return n;
  return null;
}

const BOARD_NAMES: Readonly<Record<OfficeBoardKind, string>> = { whiteboard: '화이트보드', notice: '공지 게시판', calendar: '일정표' };

/** 패널 제목과 안내에 쓰는 이름. 1번은 번호 없이, 2번부터 '화이트보드 2'. */
export function officeBoardTitle(kind: OfficeBoardKind, number: number | null = 1): string {
  return number !== null && number > 1 ? `${BOARD_NAMES[kind]} ${number}` : BOARD_NAMES[kind];
}

/** 1번 보드가 쓰는, 앱에 이미 있는 이름들(components/widgets/whiteboard/WhiteboardModal.tsx 의 ROOM_ID · electron/main.ts 의 SHARED_WHITEBOARD_FILE). */
export const OFFICE_FIRST_WHITEBOARD_ROOM = 'bflow-whiteboard-shared';
export const OFFICE_FIRST_WHITEBOARD_FILE = 'whiteboard-public.json';

/** 같이 그리는 방의 이름. */
export function officeWhiteboardRoomId(number: number): string {
  if (!isOfficeBoardNumber(number)) throw new Error('보드 번호가 올바르지 않아요.');
  return number === 1 ? OFFICE_FIRST_WHITEBOARD_ROOM : `${OFFICE_FIRST_WHITEBOARD_ROOM}-${number}`;
}

/** 공유 폴더에 두는 저장 파일의 이름. */
export function officeWhiteboardFileName(number: number): string {
  if (!isOfficeBoardNumber(number)) throw new Error('보드 번호가 올바르지 않아요.');
  return number === 1 ? OFFICE_FIRST_WHITEBOARD_FILE : `whiteboard-public-${number}.json`;
}

/**
 * 이 보드를 어떻게 여는가 — 정하는 곳은 여기 하나다(사무실 화면은 실행의 두 값을 읽어 넘기기만 하고, 패널은 받은 대로 연다).
 * - live: 같이 그리기(Liveblocks). 같이 그리기 열쇠가 있는 실행(미리보기가 아닌)에서는 번호와 상관없이 모든 보드다
 *   (v1.164.0 — 그 전에는 1번만이었다). 방은 officeWhiteboardRoomId(번호).
 * - view: 같이 그리는 보드인데 이 실행에 같이 그리기 열쇠가 없다. 파일의 그림을 보여 주기만 한다 — 거기서 파일에 쓰면
 *   팀이 같이 그린 그림을 혼자 그린 것으로 덮게 된다(1번만 그렇던 것을 모든 번호가 따른다).
 * - file: 같이 그리기 없이 저장만(열 때 파일을 읽고, 그리면 파일에 쓴다). 미리보기(가짜 데이터)의 모든 보드다 — 팀이 쓰는 진짜 방에 붙지 않는다.
 *   번호가 보드 번호가 아니면 file 이다(파일 통로가 그 번호를 받지 않으므로 읽지도 쓰지도 못하고 막힌다).
 */
export type OfficeWhiteboardMode = 'live' | 'view' | 'file';
export interface OfficeWhiteboardRun {
  /** 미리보기(가짜 데이터) 실행인가. */
  preview: boolean;
  /** 같이 그리기 열쇠가 있는가. */
  key: boolean;
}
export function officeWhiteboardMode(number: number, run: OfficeWhiteboardRun): OfficeWhiteboardMode {
  if (!isOfficeBoardNumber(number) || run.preview) return 'file';
  return run.key ? 'live' : 'view';
}

// ─── 화이트보드 파일의 모양 (추가 보드를 쓸 때 검사한다. 1번 파일은 기존 화이트보드가 쓰던 모양 그대로다) ───

/** 파일 한 개의 글자 수 상한(약 20MB). 기존 화이트보드는 5MB 부터 경고한다. */
export const OFFICE_WHITEBOARD_MAX_CHARS = 20_000_000;
export const OFFICE_WHITEBOARD_REFUSAL = {
  shape: '저장할 화이트보드의 모양이 올바르지 않아요.',
  size: '저장할 화이트보드가 너무 커요.',
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 저장해도 되는 화이트보드 자료인지(겉모양만 본다 — 획 하나하나는 그리는 쪽이 견딘다). 되면 null, 안 되면 까닭. */
export function officeWhiteboardDataProblem(value: unknown): string | null {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.layers) || !Array.isArray(value.strokes)) return OFFICE_WHITEBOARD_REFUSAL.shape;
  if (!value.layers.every(isRecord) || !value.strokes.every((stroke) => isRecord(stroke) && Array.isArray(stroke.points))) return OFFICE_WHITEBOARD_REFUSAL.shape;
  let size = 0;
  try { size = JSON.stringify(value).length; } catch { return OFFICE_WHITEBOARD_REFUSAL.shape; }
  return size > OFFICE_WHITEBOARD_MAX_CHARS ? OFFICE_WHITEBOARD_REFUSAL.size : null;
}

// ─── 보관함: '저장'을 누른 순간의 PNG ───

export const OFFICE_SNAPSHOT_FOLDER = 'whiteboard-snapshots';
/** PNG 한 장의 크기 상한(바이트). 1920×1080 한 장은 보통 수백 KB 다. */
export const OFFICE_SNAPSHOT_MAX_BYTES = 20 * 1024 * 1024;
/** 보관함 목록에 보여 주는 수(최근 것부터). */
export const OFFICE_SNAPSHOT_LIST_LIMIT = 60;

export interface OfficeSnapshotInfo {
  /** 파일 이름(폴더 없이). */
  name: string;
  /** 어느 보드의 것인지. */
  board: number;
  /** 저장한 때(이 PC 의 시각, 'YYYY-MM-DD HH:MM:SS'). */
  at: string;
}

const two = (n: number) => String(n).padStart(2, '0');

/**
 * 보관함 파일 이름. 시각은 저장하는 PC 의 시계다. 같은 초에 한 번 더 저장하면 뒤에 -2, -3 을 붙인다(serial).
 * 예: board-1-20261211-031502.png, board-2-20261211-031502-2.png
 */
export function officeSnapshotFileName(board: number, when: Date, serial = 1): string {
  if (!isOfficeBoardNumber(board)) throw new Error('보드 번호가 올바르지 않아요.');
  const day = `${when.getFullYear()}${two(when.getMonth() + 1)}${two(when.getDate())}`;
  const time = `${two(when.getHours())}${two(when.getMinutes())}${two(when.getSeconds())}`;
  return `board-${board}-${day}-${time}${serial > 1 ? `-${serial}` : ''}.png`;
}

/** 보관함 파일 이름을 읽는다. 규칙에 맞지 않는 이름(다른 파일, 폴더를 벗어나려는 글자)은 null. */
export function parseOfficeSnapshotName(name: unknown): OfficeSnapshotInfo | null {
  if (typeof name !== 'string') return null;
  const match = /^board-([1-9]\d?)-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(?:-([2-9]|[1-9]\d))?\.png$/.exec(name);
  if (!match) return null;
  const [, board, y, mo, d, h, mi, s] = match;
  if (Number(mo) < 1 || Number(mo) > 12 || Number(d) < 1 || Number(d) > 31 || Number(h) > 23 || Number(mi) > 59 || Number(s) > 59) return null;
  return { name, board: Number(board), at: `${y}-${mo}-${d} ${h}:${mi}:${s}` };
}

/** 보관함 목록의 순서: 최근 것부터(같은 초면 뒤에 저장한 것이 먼저). */
export function officeSnapshotOrder(a: OfficeSnapshotInfo, b: OfficeSnapshotInfo): number {
  if (a.at !== b.at) return a.at < b.at ? 1 : -1;
  // 같은 초: 뒤에 붙은 -2, -3 이 나중에 저장한 것이다(이름이 더 길거나, 같은 길이면 글자가 더 크다).
  if (a.name.length !== b.name.length) return a.name.length < b.name.length ? 1 : -1;
  return a.name < b.name ? 1 : a.name > b.name ? -1 : 0;
}

/** PNG 파일의 첫 여덟 바이트. */
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** 보관함에 넣어도 되는 PNG 인지. 되면 null, 안 되면 까닭. */
export function officeSnapshotProblem(bytes: unknown): string | null {
  if (!(bytes instanceof Uint8Array) || bytes.length < PNG_SIGNATURE.length) return '저장할 그림이 올바르지 않아요.';
  if (!PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) return '저장할 그림이 올바르지 않아요.';
  return bytes.length > OFFICE_SNAPSHOT_MAX_BYTES ? '저장할 그림이 너무 커요.' : null;
}
