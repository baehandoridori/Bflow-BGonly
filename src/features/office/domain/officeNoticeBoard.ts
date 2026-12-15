/**
 * 공지 게시판의 메모지를 화면 쪽에서 쥔 자리 — 지금 붙어 있는 메모지, 읽는 중인지·서버 적용 전인지, 방금 한 일이 실패했는지.
 * 무대(벽의 판)와 패널(ui/OfficeNoticeBoard.tsx)이 같이 본다. three 도 DOM 도 React 도 없다(node 테스트가 그대로 가져온다).
 *
 * - 서버에 닿는 길은 넘겨받은 bridge 뿐이다(window.electronAPI.officeNotes* — IPC → 메인 → 세션 토큰 함수). 누구인지는 보내지 않는다.
 * - 바로 보이고, 실패하면 되돌린다: 붙이기·고치기·옮기기·고정·지우기는 먼저 화면에 반영하고, 서버가 거절하면 그 한 장만 되돌린 뒤 한 줄로 알린다.
 * - 바뀌었다는 신호(내용 없음)는 0.3초 모아서 한 번 다시 읽는다. 내가 보낸 일이 아직 끝나지 않았으면 그것이 끝난 뒤에 읽는다.
 * - 같은 메모지에 잇달아 한 일은 앞의 것이 끝난 뒤에 보낸다(서버에 닿는 순서가 뒤바뀌지 않게, 고치기의 버전이 맞게).
 *   메인의 로그인 세션이 다른 사람인 동안(로그아웃 포함) 이 자리는 아무것도 보내지 않는다 — 기다리던 일도, 새 일도
 *   (보내는 순간의 메인 세션이 '누구의 일인지'를 정하므로, 다른 사람의 이름으로 나가지 않게). 화면의 로그인 사용자보다 메인이 먼저 바뀐다.
 * - 고치기는 '고치기 시작할 때 본 버전'으로 보낸다. 그 사이 다른 곳에서 바뀌었으면 서버가 거절한다(쓰던 글로 조용히 덮지 않는다).
 *   거절되면 답을 돌려주기 전에 새 내용을 읽어 둔다 — 알림을 본 사람이 보는 것이 서버의 지금 내용이고, 다시 저장하면 그 버전으로 견준다.
 * - 일정 간격으로 서버를 읽지 않는다. 읽는 때는 처음 한 번, 신호가 왔을 때, '다시 확인'을 눌렀을 때뿐이다.
 * - 서버에 표가 아직 없으면(OFFICE_NOTES_NOT_READY) '서버 적용 전'으로 두고 조용히 넘어간다: 신호가 와도 다시 부르지 않고,
 *   '다시 확인'을 누르거나 사무실에 다시 들어올 때만 한 번 더 읽는다.
 */
import {
  OFFICE_NOTES_NOT_READY, OFFICE_NOTES_REFUSAL, OFFICE_NOTES_RESPONSE_DISCARDED, OFFICE_NOTES_MAX, isOfficeNoteColor, isOfficeNoteRow, officeNoteOrder,
  officeNotePos, officeNoteSize, officeNoteSizeOf, officeNoteTextProblem, sanitizeOfficeNoteBody, sanitizeOfficeNoteTitle,
} from '../../../shared/officeNotes.ts';
import type { OfficeNoteDraft, OfficeNoteRow } from '../../../shared/officeNotes.ts';
import { cleanIpcErrorMessage } from '../../../utils/ipcErrorMessage.ts';

export interface OfficeNotesBridge {
  list(): Promise<OfficeNoteRow[]>;
  add(id: string, draft: OfficeNoteDraft, x: number, y: number): Promise<OfficeNoteRow>;
  update(id: string, expectedVersion: number, draft: OfficeNoteDraft): Promise<OfficeNoteRow>;
  move(id: string, x: number, y: number): Promise<OfficeNoteRow>;
  setPinned(id: string, pinned: boolean): Promise<OfficeNoteRow>;
  remove(id: string): Promise<{ ok: boolean; deleted: boolean }>;
  /** 크기(v1.163.0). 옛 실행 파일에는 없다 — 없으면 크기를 바꾸는 손잡이를 보이지 않는다. */
  resize?(id: string, size: number): Promise<OfficeNoteRow>;
  onChanged(callback: () => void): () => void;
  /** 메인의 로그인 세션 방송(그때의 사용자 id, 로그아웃이면 null — 같은 사람인 채로도 온다). 없으면 듣지 않는다. */
  onSessionChanged?(callback: (userId: string | null) => void): () => void;
}

/** loading: 처음 읽는 중 · ready: 읽었다 · not-ready: 서버 적용 전 · error: 읽지 못했다(problem 에 까닭). */
export type OfficeNoticeStatus = 'loading' | 'ready' | 'not-ready' | 'error';

export interface OfficeNoticeState {
  status: OfficeNoticeStatus;
  /** 그리는 순서대로(먼저 붙인 것이 아래, 고정된 것이 맨 위). */
  notes: readonly OfficeNoteRow[];
  /** 읽지 못한 까닭(status 가 error 일 때). */
  problem: string;
  /** 방금 한 일이 실패했을 때의 한 줄. 다음 일이 성공하면 지워진다. */
  message: string;
}

export interface OfficeNoticeBoardOptions {
  bridge: OfficeNotesBridge;
  user: { id: string; name: string };
  newId: () => string;
  now?: () => string;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}

export const OFFICE_NOTES_SIGNAL_MS = 300;
const LOAD_FAILED = '공지 게시판을 불러오지 못했어요.';
const SAVE_FAILED = '공지 게시판에 저장하지 못했어요.';
/** 보내려고 기다리던 사이에 로그인이 다른 사람으로 바뀌어(또는 이 자리가 치워져) 보내지 않은 일의 한 줄. */
export const OFFICE_NOTES_NOT_SENT = '로그인 상태가 바뀌어 보내지 않았어요. 다시 해 주세요.';

export type OfficeNoticeResult = { ok: true } | { ok: false; message: string };

/** 새 메모지를 붙일 자리의 후보(가로 다섯, 세로 셋)와, 두 장이 겹친다고 보는 거리(판에 대한 비). */
const SPOT_COLS = 5, SPOT_ROWS = 3, SPOT_NEAR_X = 0.16, SPOT_NEAR_Y = 0.22;

/**
 * 새 메모지를 붙일 자리: 왼쪽 위부터 훑어 다른 메모지와 겹치지 않는 첫 칸. 빈칸이 없으면 다른 메모지들에서 가장 먼 칸
 * (같은 자리에 쌓이지 않게 붙어 있는 수만큼 조금씩 비켜 놓는다). 붙인 뒤에 끌어서 옮기면 된다.
 */
export function officeNoteSpot(notes: readonly { pos_x: number; pos_y: number }[]): { x: number; y: number } {
  let best = { x: 0.5, y: 0.5 }, bestGap = -1;
  for (let row = 0; row < SPOT_ROWS; row += 1) {
    for (let col = 0; col < SPOT_COLS; col += 1) {
      const x = 0.12 + col * 0.19, y = 0.2 + row * 0.3;
      let gap = Infinity;
      for (const note of notes) gap = Math.min(gap, Math.max(Math.abs(note.pos_x - x) / SPOT_NEAR_X, Math.abs(note.pos_y - y) / SPOT_NEAR_Y));
      if (gap >= 1) return { x: officeNotePos(x) ?? x, y: officeNotePos(y) ?? y };
      if (gap > bestGap) { bestGap = gap; best = { x, y }; }
    }
  }
  const shift = (notes.length % 5) * 0.012;
  return { x: officeNotePos(best.x + shift) ?? best.x, y: officeNotePos(best.y + shift) ?? best.y };
}

export class OfficeNoticeBoard {
  private readonly bridge: OfficeNotesBridge;
  private readonly user: { id: string; name: string };
  private readonly newId: () => string;
  private readonly now: () => string;
  private readonly setTimer: (run: () => void, ms: number) => unknown;
  private readonly clearTimer: (timer: unknown) => void;
  private state: OfficeNoticeState = { status: 'loading', notes: [], problem: '', message: '' };
  private readonly listeners = new Set<() => void>();
  private unsubscribe: (() => void) | null = null;
  private unsubscribeSession: (() => void) | null = null;
  private timer: unknown = null;
  /** 더 새 읽기나 내가 보낸 일이 시작되면 앞선 읽기의 답은 버린다. */
  private loadSeq = 0;
  /** 아직 답을 받지 못한, 내가 보낸 일의 수(전체와 메모지별). */
  private inFlight = 0;
  private readonly pending = new Map<string, number>();
  /** 메모지마다, 내가 마지막으로 보낸 일이 끝나는 때. 다음 일은 이것을 기다렸다가 보낸다. */
  private readonly tails = new Map<string, Promise<void>>();
  /**
   * 내가 보낸 '고치기'의 답으로 알게 된 버전(잇달아 고칠 때 쓴다). 내가 고쳐서 생긴 버전이라 '본 것'으로 쳐도 된다 —
   * 그 뒤에 다른 곳에서 바뀌었으면 서버의 버전이 이것보다 커서 거절된다. 다시 읽어도 지우지 않는다(붙어 있지 않은 메모의 것만 치운다).
   * 옮기기·고정·붙이기의 답은 여기에 적지 않는다: 그 답에 실린 버전은 다른 곳에서 고친 것까지 담고 있어, 적으면 쓰던 옛 글이 새 버전으로 나간다.
   */
  private readonly versions = new Map<string, number>();
  /**
   * 메인의 세션이 지금 다른 사람이다(로그아웃 포함): 이 자리는 곧 치워진다. 그동안 아무것도 보내지 않는다.
   * 메인의 세션 시기(epoch)는 사용자가 바뀔 때만 바뀌므로, 같은 사람의 방송(내 정보 새로 고침 등)에는 아무것도 하지 않는다.
   * 화면이 그 사이를 보지 못한 채 같은 사람으로 돌아오면 다시 보내고, 놓친 것을 한 번 읽는다.
   */
  private retired = false;
  private disposed = false;

  constructor(options: OfficeNoticeBoardOptions) {
    this.bridge = options.bridge;
    this.user = options.user;
    this.newId = options.newId;
    this.now = options.now ?? (() => new Date().toISOString());
    this.setTimer = options.setTimer ?? ((run, ms) => setTimeout(run, ms));
    this.clearTimer = options.clearTimer ?? ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  }

  getState = (): OfficeNoticeState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  /** 처음 한 번 읽고, 바뀌었다는 신호를 듣기 시작한다. */
  start(): void {
    if (this.disposed || this.unsubscribe) return;
    this.unsubscribe = this.bridge.onChanged(() => this.onSignal());
    this.unsubscribeSession = this.bridge.onSessionChanged?.((userId) => {
      const away = userId !== this.user.id;
      if (away === this.retired) return;
      this.retired = away;
      if (!away && !this.disposed && this.state.status !== 'not-ready') this.scheduleLoad();
    }) ?? null;
    void this.load();
  }

  dispose(): void {
    this.disposed = true;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.unsubscribeSession?.();
    this.unsubscribeSession = null;
    if (this.timer !== null) { this.clearTimer(this.timer); this.timer = null; }
    this.listeners.clear();
  }

  /** '다시 확인': 서버 적용 전이거나 읽지 못했을 때 사람이 눌러서 한 번 더 읽는다. */
  retry(): void {
    if (this.disposed || this.retired) return;
    if (this.state.status !== 'ready') this.patch({ status: 'loading', problem: '' });
    void this.load();
  }

  clearMessage(): void {
    if (this.state.message) this.patch({ message: '' });
  }

  private patch(next: Partial<OfficeNoticeState>): void {
    if (this.disposed) return;
    this.state = { ...this.state, ...next };
    for (const listener of [...this.listeners]) listener();
  }

  private setNotes(notes: OfficeNoteRow[], extra: Partial<OfficeNoticeState> = {}): void {
    this.patch({ ...extra, notes: [...notes].sort(officeNoteOrder) });
  }

  private onSignal(): void {
    // 서버 적용 전에는 신호가 와도(다시 연결됐다는 알림 등) 다시 부르지 않는다.
    if (this.disposed || this.retired || this.state.status === 'not-ready') return;
    this.scheduleLoad();
  }

  private scheduleLoad(): void {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = this.setTimer(() => {
      this.timer = null;
      // 내가 보낸 일이 아직 끝나지 않았으면 그것이 끝날 때 다시 읽는다(화면에 먼저 반영한 것을 중간에 덮지 않게).
      if (this.inFlight === 0) void this.load();
    }, OFFICE_NOTES_SIGNAL_MS);
  }

  private async load(): Promise<void> {
    if (this.disposed || this.retired || this.inFlight > 0) return;
    const seq = ++this.loadSeq;
    try {
      const rows = (await this.bridge.list()).filter(isOfficeNoteRow);
      if (seq !== this.loadSeq || this.disposed) return;
      for (const id of [...this.versions.keys()]) if (!rows.some((row) => row.id === id)) this.versions.delete(id);
      this.setNotes(rows, { status: 'ready', problem: '' });
    } catch (error) {
      if (seq !== this.loadSeq || this.disposed) return;
      const text = cleanIpcErrorMessage(error, LOAD_FAILED);
      if (text === OFFICE_NOTES_NOT_READY) this.patch({ status: 'not-ready', notes: [], problem: '' });
      // 이미 읽어 둔 것이 있으면 그대로 보여 주고 한 줄로만 알린다(잠깐 끊긴 것일 수 있다).
      else if (this.state.status === 'ready') this.patch({ message: text });
      else this.patch({ status: 'error', problem: text });
    }
  }

  /** 지금 바로 한 번 다시 읽는다(기다리던 다시 읽기는 거둔다). 내가 보낸 일이 남아 있으면 그것이 끝난 뒤의 다시 읽기에 맡긴다. */
  private async reloadNow(): Promise<void> {
    if (this.inFlight > 0) return;
    if (this.timer !== null) { this.clearTimer(this.timer); this.timer = null; }
    await this.load();
  }

  private find(id: string): OfficeNoteRow | undefined {
    return this.state.notes.find((note) => note.id === id);
  }

  private replace(id: string, next: OfficeNoteRow | null, extra: Partial<OfficeNoticeState> = {}): void {
    const rest = this.state.notes.filter((note) => note.id !== id);
    this.setNotes(next ? [...rest, next] : rest, extra);
  }

  /** 지금 새 일을 받을 수 있는가(읽어 둔 상태이고, 치워지지도 다른 사람으로 바뀌지도 않았다). */
  private open(): boolean {
    return !this.disposed && !this.retired && this.state.status === 'ready';
  }

  /**
   * 내가 보낸 일 하나: 시작을 세고, 같은 메모지의 앞선 일이 끝나기를 기다렸다가 보내고, 끝나면 세기를 줄인 뒤 다시 읽어 서버와 맞춘다.
   * onDone·onFail 의 last 는 '이 메모지에 내가 보낸 일이 더 남지 않았다'는 뜻 — 남아 있으면 화면은 나중 일이 정한다.
   * 누구의 일인지는 보내는 순간의 메인 세션이 정한다. 그래서 기다렸다가 보내는 일은, 기다리는 사이에 세션이 다른 사람으로 바뀌었으면 보내지 않는다.
   */
  private async send<T>(id: string, run: () => Promise<T>, onDone: (value: T, last: boolean) => void, onFail: (last: boolean) => void): Promise<OfficeNoticeResult> {
    this.inFlight += 1;
    this.loadSeq += 1; // 앞서 시작한 읽기의 답은 이 일을 모른다 — 버린다
    this.pending.set(id, (this.pending.get(id) ?? 0) + 1);
    const settle = () => {
      const left = (this.pending.get(id) ?? 1) - 1;
      if (left > 0) this.pending.set(id, left); else this.pending.delete(id);
      this.inFlight -= 1;
      return left === 0;
    };
    const before = this.tails.get(id);
    const later = (): Promise<T> => (this.disposed || this.retired ? Promise.reject(new Error(OFFICE_NOTES_NOT_SENT)) : run());
    const sent = before ? before.then(later) : run();
    const tail = sent.then(() => undefined, () => undefined);
    this.tails.set(id, tail);
    try {
      const value = await sent;
      const last = settle();
      if (!this.disposed) onDone(value, last);
      return { ok: true };
    } catch (error) {
      const last = settle();
      const text = cleanIpcErrorMessage(error, SAVE_FAILED);
      // 서버에는 저장됐고 답만 버려진 경우: 되돌리지도 알리지도 않고 다시 읽기에 맡긴다.
      if (text === OFFICE_NOTES_RESPONSE_DISCARDED) return { ok: true };
      if (!this.disposed) {
        onFail(last);
        if (text === OFFICE_NOTES_NOT_READY) this.patch({ status: 'not-ready', notes: [], message: '' });
        else this.patch({ message: text });
      }
      return { ok: false, message: text };
    } finally {
      if (this.tails.get(id) === tail) this.tails.delete(id);
      if (!this.disposed && !this.retired && this.inFlight === 0 && this.state.status !== 'not-ready') this.scheduleLoad();
    }
  }

  private refuse(message: string): OfficeNoticeResult {
    this.patch({ message });
    return { ok: false, message };
  }

  private draftOf(input: OfficeNoteDraft): OfficeNoteDraft | string {
    if (!isOfficeNoteColor(input.color)) return OFFICE_NOTES_REFUSAL.request;
    const title = sanitizeOfficeNoteTitle(input.title), body = sanitizeOfficeNoteBody(input.body);
    return officeNoteTextProblem(title, body) ?? { title, body, color: input.color };
  }

  /** 메모지를 붙인다. (x, y)는 게시판 위의 자리(0~1). */
  async add(input: OfficeNoteDraft, x: number, y: number): Promise<OfficeNoticeResult> {
    if (!this.open()) return { ok: false, message: '' };
    const draft = this.draftOf(input), px = officeNotePos(x), py = officeNotePos(y);
    if (typeof draft === 'string') return this.refuse(draft);
    if (px === null || py === null) return this.refuse(OFFICE_NOTES_REFUSAL.request);
    if (this.state.notes.length >= OFFICE_NOTES_MAX) return this.refuse(OFFICE_NOTES_REFUSAL.full);
    const id = this.newId(), at = this.now();
    const mine: OfficeNoteRow = {
      id, ...draft, pos_x: px, pos_y: py, pinned: false,
      created_by: this.user.id, created_by_name: this.user.name, created_at: at, updated_at: at, version: 1,
    };
    this.replace(id, mine, { message: '' });
    return this.send(id, () => this.bridge.add(id, draft, px, py),
      (row, last) => { if (last && isOfficeNoteRow(row) && this.find(id)) this.replace(id, row); },
      (last) => { if (last) this.replace(id, null); });
  }

  /**
   * 제목·글·색을 고친다(붙인 사람만 — 서버가 가른다).
   * baseVersion 은 고치기 시작할 때 본 버전이다: 쓰는 동안 다른 곳에서 바뀌어 화면의 메모가 새로 읽혔어도, 쓰던 글은 옛 내용에서 나온 것이라
   * 옛 버전으로 보내 서버가 거절하게 한다. 주지 않으면 지금 화면의 버전으로 보낸다.
   * 다른 곳에서 먼저 바뀌어 거절됐으면, 답을 돌려주기 전에 새 내용을 읽어 둔다(부른 쪽은 그 버전을 '본 것'으로 삼아 다시 보낼 수 있다).
   */
  async edit(id: string, input: OfficeNoteDraft, baseVersion?: number): Promise<OfficeNoticeResult> {
    const before = this.find(id);
    if (!this.open() || !before) return { ok: false, message: '' };
    const draft = this.draftOf(input);
    if (typeof draft === 'string') return this.refuse(draft);
    const base = typeof baseVersion === 'number' ? baseVersion : before.version;
    this.replace(id, { ...before, ...draft }, { message: '' });
    // 버전은 보내는 순간에 고른다: 내가 앞서 보낸 고치기가 그 사이 끝났으면 그 답의 버전이 더 새롭다(내가 고친 것끼리는 충돌이 아니다).
    const result = await this.send(id, () => this.bridge.update(id, Math.max(base, this.versions.get(id) ?? 0), draft),
      (row, last) => {
        if (!isOfficeNoteRow(row)) return;
        this.versions.set(id, row.version);
        if (last && this.find(id)) this.replace(id, row);
      },
      (last) => { const now = this.find(id); if (last && now) this.replace(id, { ...now, title: before.title, body: before.body, color: before.color }); });
    if (!result.ok && result.message === OFFICE_NOTES_REFUSAL.conflict) await this.reloadNow();
    return result;
  }

  /** 메모지를 옮긴다. */
  async move(id: string, x: number, y: number): Promise<OfficeNoticeResult> {
    const before = this.find(id), px = officeNotePos(x), py = officeNotePos(y);
    if (!this.open() || !before || px === null || py === null) return { ok: false, message: '' };
    if (before.pos_x === px && before.pos_y === py) return { ok: true };
    this.replace(id, { ...before, pos_x: px, pos_y: py }, { message: '' });
    return this.send(id, () => this.bridge.move(id, px, py),
      (row, last) => { if (last && isOfficeNoteRow(row) && this.find(id)) this.replace(id, row); },
      (last) => { const now = this.find(id); if (last && now) this.replace(id, { ...now, pos_x: before.pos_x, pos_y: before.pos_y }); });
  }

  /** 크기를 바꿀 수 있는 실행 파일인가(다리에 resize 가 있다). 누가 바꿀 수 있는지는 canEditOfficeNote(붙인 사람)와 같다. */
  get canResize(): boolean { return typeof this.bridge.resize === 'function'; }

  /** 메모지의 크기를 바꾼다(0.6~2, 붙인 사람만 — 서버가 가른다). 버전은 오르지 않는다. */
  async resize(id: string, size: number): Promise<OfficeNoticeResult> {
    const before = this.find(id), scale = officeNoteSizeOf(size), bridge = this.bridge;
    if (!bridge.resize || !this.open() || !before || scale === null) return { ok: false, message: '' };
    if (officeNoteSize(before) === scale) return { ok: true };
    this.replace(id, { ...before, size: scale }, { message: '' });
    return this.send(id, () => bridge.resize!(id, scale),
      (row, last) => { if (last && isOfficeNoteRow(row) && this.find(id)) this.replace(id, row); },
      (last) => { const now = this.find(id); if (last && now) this.replace(id, { ...now, size: before.size ?? null }); });
  }

  /** 고정하거나 푼다(관리자만 — 서버가 가른다). */
  async setPinned(id: string, pinned: boolean): Promise<OfficeNoticeResult> {
    const before = this.find(id);
    if (!this.open() || !before) return { ok: false, message: '' };
    if (before.pinned === pinned) return { ok: true };
    this.replace(id, { ...before, pinned }, { message: '' });
    return this.send(id, () => this.bridge.setPinned(id, pinned),
      (row, last) => { if (last && isOfficeNoteRow(row) && this.find(id)) this.replace(id, row); },
      (last) => { const now = this.find(id); if (last && now) this.replace(id, { ...now, pinned: before.pinned }); });
  }

  /** 메모지를 지운다(붙인 사람과 관리자 — 서버가 가른다). */
  async remove(id: string): Promise<OfficeNoticeResult> {
    const before = this.find(id);
    if (!this.open() || !before) return { ok: false, message: '' };
    this.replace(id, null, { message: '' });
    return this.send(id, () => this.bridge.remove(id),
      () => undefined,
      (last) => { if (last && !this.find(id)) this.replace(id, before); });
  }
}
