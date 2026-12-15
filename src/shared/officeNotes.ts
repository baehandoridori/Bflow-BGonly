/**
 * 사무실 공지 게시판(office_notes)의 경계 계약 — 메인(electron/officeNotesStore.ts) · 화면(features/office) · 미리보기용 가짜
 * (mocks/officePreviewStore.ts) · node --test 가 같은 파일을 쓴다. 런타임 import 0개(tsconfig.node.json 의 src/shared 대상).
 *
 * 규칙의 SQL 짝은 DEVLOG/migrations/2026-12-11-office-notes.sql 이다 — 길이·색·문구를 바꿀 때는 둘 다 바꾼다
 * (tests/officeNotes.test.ts 가 숫자와 문구가 같은지 본다).
 *
 * 메모지 한 장: 제목과 글(둘 중 하나는 있어야 한다), 종이 색, 게시판 위의 자리(가운데 점, 0~1), 고정.
 * 누구나 붙인다. 고치기는 붙인 사람, 지우기는 붙인 사람과 관리자, 고정은 관리자, 옮기기는 누구나(고정된 메모는 관리자만).
 * 마지막 판정은 서버가 한다 — 여기의 can… 은 단추를 보여 줄지 정하는 데만 쓴다.
 */

export const OFFICE_NOTE_TITLE_MAX = 40;
export const OFFICE_NOTE_BODY_MAX = 300;
/** 게시판 한 장에 붙는 메모지 수. */
export const OFFICE_NOTES_MAX = 100;

/** 종이 색의 이름(서버에는 이름만 둔다). */
export const OFFICE_NOTE_COLORS = ['yellow', 'pink', 'green', 'blue', 'purple'] as const;
export type OfficeNoteColor = typeof OFFICE_NOTE_COLORS[number];
/** 종이의 색(그림의 색이다 — 벽의 판과 패널이 같이 쓴다). 글자는 늘 어두운 색으로 얹는다. */
export const OFFICE_NOTE_PAPER: Record<OfficeNoteColor, string> = {
  yellow: '#fbe58a', pink: '#f8b8c8', green: '#b9e6b0', blue: '#aed4f6', purple: '#d2c2f4',
};
export const OFFICE_NOTE_INK = '#2b2d3a';
/** 게시판의 코르크 판 색(벽의 판과 패널이 같이 쓴다). */
export const OFFICE_NOTICE_CORK = '#b98a5a';
export const OFFICE_NOTE_COLOR_NAMES: Record<OfficeNoteColor, string> = {
  yellow: '노랑', pink: '분홍', green: '연두', blue: '하늘', purple: '보라',
};

/** 서버와 미리보기용 가짜가 같은 글로 답한다. */
export const OFFICE_NOTES_REFUSAL = {
  session: '로그인 세션이 만료되었습니다. 다시 로그인해 주세요.',
  request: '메모 요청이 올바르지 않습니다.',
  text: `메모는 제목 ${OFFICE_NOTE_TITLE_MAX}자, 글 ${OFFICE_NOTE_BODY_MAX}자까지예요. 둘 중 하나는 적어 주세요.`,
  full: '게시판이 가득 찼어요. 지난 메모를 지운 뒤에 붙여 주세요.',
  taken: '이미 쓰인 메모 번호예요. 다시 붙여 주세요.',
  gone: '이미 지워진 메모예요.',
  conflict: '이 메모는 다른 곳에서 먼저 바뀌었어요. 새 내용을 확인한 뒤 다시 고쳐 주세요.',
  editOthers: '내가 붙인 메모만 고칠 수 있어요.',
  deleteOthers: '내가 붙인 메모만 지울 수 있어요.',
  pinAdmin: '메모 고정은 관리자만 할 수 있어요.',
  movePinned: '고정된 메모는 관리자만 옮길 수 있어요.',
  resizeOthers: '내가 붙인 메모만 크기를 바꿀 수 있어요.',
  /** 크기 함수만 아직 없는 서버(v1.163.0 의 서버 글 전). 게시판 전체를 '서버 적용 전'으로 돌리지 않고 이 한 줄만 보인다. */
  resizeLater: '지금은 메모 크기를 바꿀 수 없어요.',
} as const;

/** 서버에 아직 표와 함수가 없을 때 메인이 내는 글. 화면은 이 글을 보면 '서버 적용 전'으로 보여 주고 다시 부르지 않는다. */
export const OFFICE_NOTES_NOT_READY = '공지 게시판은 아직 서버 적용 전이에요.';
/** 서버에는 저장됐지만 답을 돌려주는 사이 로그인 세션이 바뀌어 답만 버렸을 때. 화면은 되돌리지 않고 다시 읽는다. */
export const OFFICE_NOTES_RESPONSE_DISCARDED = '로그인 세션이 변경되어 공지 게시판 응답을 폐기했습니다.';

/** 서버 to_jsonb 그대로(snake_case). */
export interface OfficeNoteRow {
  id: string;
  title: string;
  body: string;
  /** OFFICE_NOTE_COLORS 의 이름. 모르는 이름이면 노랑으로 그린다(officeNotePaper). */
  color: string;
  /** 게시판 위의 자리: 메모지 가운데 점, 왼쪽 위가 (0,0) · 오른쪽 아래가 (1,1). */
  pos_x: number;
  pos_y: number;
  pinned: boolean;
  created_by: string;
  created_by_name: string;
  created_at: string;
  updated_at: string;
  /** 내용(제목·글·색)을 고칠 때마다 1씩 오른다. 옮기기와 고정은 올리지 않는다. */
  version: number;
  /** 메모지의 크기 배율(0.6~2, v1.163.0). 없거나 null 이면 1 — 읽을 때는 officeNoteSize 로만 읽는다. */
  size?: number | null;
}

/** 붙이거나 고칠 때 보내는 내용. */
export interface OfficeNoteDraft { title: string; body: string; color: string }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isOfficeNoteId(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function isOfficeNoteColor(value: unknown): value is OfficeNoteColor {
  return typeof value === 'string' && (OFFICE_NOTE_COLORS as readonly string[]).includes(value);
}

export function officeNotePaper(color: string): string {
  return isOfficeNoteColor(color) ? OFFICE_NOTE_PAPER[color] : OFFICE_NOTE_PAPER.yellow;
}

/** 서버 PostgreSQL length() 와 같이 글자(코드 포인트)로 센다 — 이모지 하나도 한 자. */
export function officeNoteCharCount(text: string): number {
  return Array.from(text).length;
}

/** 제목: 이어진 공백은 한 칸으로, 앞뒤 공백은 뺀다(서버의 regexp_replace + btrim 과 같다). */
export function sanitizeOfficeNoteTitle(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
}

/** 글: 줄바꿈은 \n 하나로 맞추고, 빈 줄은 하나까지만, 앞뒤의 공백·탭·줄바꿈은 뺀다(서버와 같다). */
export function sanitizeOfficeNoteBody(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/^[ \t\n]+|[ \t\n]+$/g, '');
}

/** 다듬은 제목과 글이 규칙에 맞는지. 맞으면 null, 아니면 보여 줄 글. */
export function officeNoteTextProblem(title: string, body: string): string | null {
  if (title === '' && body === '') return OFFICE_NOTES_REFUSAL.text;
  if (officeNoteCharCount(title) > OFFICE_NOTE_TITLE_MAX || officeNoteCharCount(body) > OFFICE_NOTE_BODY_MAX) return OFFICE_NOTES_REFUSAL.text;
  return null;
}

/** 자리 값 하나(0~1). 숫자가 아니면 null. 소수 넷째 자리까지만 둔다. */
export function officeNotePos(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round(Math.min(1, Math.max(0, value)) * 10000) / 10000;
}

/** 메모지 크기의 한도(서버의 CHECK 와 같다). 크기를 바꾸는 사람은 고치기와 같다(붙인 사람). */
export const OFFICE_NOTE_SIZE = { min: 0.6, max: 2 } as const;

/** 줄의 크기(없거나 어긋나면 1). */
export function officeNoteSize(row: Pick<OfficeNoteRow, 'size'>): number {
  const size = row.size;
  return typeof size === 'number' && Number.isFinite(size) && size >= OFFICE_NOTE_SIZE.min && size <= OFFICE_NOTE_SIZE.max ? size : 1;
}

/** 보낼 크기: 한도 안으로 당기고 소수 둘째 자리까지. 숫자가 아니면 null. */
export function officeNoteSizeOf(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round(Math.min(OFFICE_NOTE_SIZE.max, Math.max(OFFICE_NOTE_SIZE.min, value)) * 100) / 100;
}

export function isOfficeNoteRow(value: unknown): value is OfficeNoteRow {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  const str = (k: string) => typeof r[k] === 'string';
  const unit = (k: string) => typeof r[k] === 'number' && Number.isFinite(r[k] as number) && (r[k] as number) >= 0 && (r[k] as number) <= 1;
  return isOfficeNoteId(r.id) && str('title') && str('body') && str('color') && unit('pos_x') && unit('pos_y') && typeof r.pinned === 'boolean'
    && str('created_by') && str('created_by_name') && str('created_at') && str('updated_at') && Number.isSafeInteger(r.version) && (r.version as number) >= 1;
}

type NoteUser = { id: string; role?: string } | null | undefined;
export function canEditOfficeNote(row: OfficeNoteRow, user: NoteUser): boolean {
  return !!user && row.created_by === user.id;
}
export function canDeleteOfficeNote(row: OfficeNoteRow, user: NoteUser): boolean {
  return !!user && (row.created_by === user.id || user.role === 'admin');
}
export function canPinOfficeNote(user: NoteUser): boolean {
  return !!user && user.role === 'admin';
}
export function canMoveOfficeNote(row: OfficeNoteRow, user: NoteUser): boolean {
  return !!user && (!row.pinned || user.role === 'admin');
}

function timeOf(text: string): number {
  const at = Date.parse(text);
  return Number.isFinite(at) ? at : 0;
}

/** 그리는 순서: 먼저 붙인 것이 아래, 고정된 것은 늘 맨 위. */
export function officeNoteOrder(a: OfficeNoteRow, b: OfficeNoteRow): number {
  return Number(a.pinned) - Number(b.pinned) || timeOf(a.created_at) - timeOf(b.created_at) || a.id.localeCompare(b.id);
}

/**
 * 남이 가장 늦게 붙인 메모의 시각(없으면 null). '여기까지 봤다'로 적어 둔다.
 * 내가 붙인 메모는 세지 않는다: 새 메모는 남의 것만 세고, 방금 붙여 아직 답이 오지 않은 내 메모의 시각은 이 PC 의 시계라서
 * (시계가 빠른 PC 에서는) 그 시각을 적어 두면 그 사이 남이 붙인 메모를 놓친다. 남의 메모의 시각은 늘 서버의 시계다.
 */
export function officeNotesLatest(rows: readonly OfficeNoteRow[], userId: string): string | null {
  let latest: OfficeNoteRow | null = null;
  for (const row of rows) if (row.created_by !== userId && (!latest || timeOf(row.created_at) > timeOf(latest.created_at))) latest = row;
  return latest ? latest.created_at : null;
}

/** 새 메모 수: 남이 붙인 것 가운데, 내가 마지막으로 본 시각보다 뒤에 붙은 것. 본 적이 없으면 남의 메모 전부. */
export function officeNotesFreshCount(rows: readonly OfficeNoteRow[], seenAt: string | null | undefined, userId: string): number {
  const seen = typeof seenAt === 'string' ? timeOf(seenAt) : 0;
  let count = 0;
  for (const row of rows) if (row.created_by !== userId && timeOf(row.created_at) > seen) count += 1;
  return count;
}
