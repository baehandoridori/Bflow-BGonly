/**
 * 내 액팅(옷마다 한 벌 · 표정과 쓰는 것 · 지금 입은 벌)을 계정과 맞춘다(v1.187.0). 서버 글은 DEVLOG/migrations/2026-12-24-office-acts.sql, 주고받는 모양은
 * src/shared/officeActs.ts, 이 PC 의 것은 domain/officeActsBook.ts 다. 옷장 · 시선 · 기록을 맞추는 domain/officeKitSync.ts 와 같은 뜻으로 돈다.
 *
 * - **이 PC 의 저장이 먼저다**: 그리기와 재생은 이것을 기다리지 않는다. 서버가 없거나(서버 글 적용 전 · 실패 · 늦음) 명단 밖이면 아무것도 바꾸지 않는다.
 * - 조각마다 따로 본다: 두 PC 에서 서로 다른 옷의 액팅을 고쳐도 덮지 않는다. 같은 조각을 다르게 고쳤으면 늦게 고친 쪽(때를 모르면 아는 쪽)을 쓰고,
 *   그린 것이 있는 진 쪽은 '쓰는 옷이 없는 벌'로 남긴다(OfficeActsBook.aside) — 묻지 않아도 잃는 것이 없다.
 *   표정과 쓰는 것(wear)은 한 조각이라 늦은 쪽을 쓰되 진 쪽에만 있는 표정 · 물건을 더한다(mixed).
 * - 지우기는 사람이 지웠을 때(dropped)만 계정에 전한다. 이 PC 의 파일이 없어진 것은 지운 것이 아니다 — 계정의 것을 다시 받는다.
 * - 마지막으로 맞춘 번호와 표식은 이 PC 의 `bflow:office-acts-sync:1:<계정>` 에 둔다. 잃으면 처음 맞추는 것처럼 한다(덮지 않는다).
 * - 동료에게 알릴 번호는 numbers 다: 계정에 실제로 올라가 있는 '지금 입은 벌'의 번호. 올라가 있지 않으면 null — 그때는 옛 묶음을 보낸다.
 */
import { isOfficeOutfitPiece, readOfficeActsLook, OFFICE_ACTS_LOOK, OFFICE_ACTS_OUTFITS, OFFICE_ACTS_SAYS, OFFICE_ACTS_WEAR } from '../../../shared/officeActs.ts';
import type { OfficeActsAnswer, OfficeActsAsk, OfficeActsHave, OfficeActsRow, OfficeActsSaved } from '../../../shared/officeActs.ts';
import type { OfficeAnswer } from '../../../shared/officeTogether.ts';
import { OFFICE_FIRST_OUTFIT } from './officeActsBook.ts';
import type { OfficeActsBook } from './officeActsBook.ts';
import { officeActsSameDrawing, readOfficeActsHead, OFFICE_ACTS_READS } from './officeActsDoc.ts';
import { officeKitMark } from './officeKitMerge.ts';
import { officeKitNoteLine } from './officeKitSync.ts';
import type { OfficeKitNote } from './officeKitSync.ts';
import { mergeOfficeWear, readOfficeWearAt, readOfficeWearDoc, writeOfficeWearDoc } from './officeWearDoc.ts';

export interface OfficeActsServerApi {
  read(ask: OfficeActsAsk): Promise<OfficeAnswer<OfficeActsAnswer>>;
  save(piece: string, expected: number, text: string | null, at: string | null): Promise<OfficeAnswer<OfficeActsSaved>>;
}
/** note: 지금 어디에 저장되나(옷장과 같은 까닭들). refused: 서버가 받지 않은 조각과 그 까닭(이 PC 에는 그대로 있다). numbers: 위. */
export interface OfficeActsView { note: OfficeKitNote; refused: Readonly<Record<string, string>>; numbers: OfficeActsHave | null }
export const officeActsView = (note: OfficeKitNote): OfficeActsView => ({ note, refused: {}, numbers: null });

/** 맞춘 때의 번호와 글의 표식('' 이면 지운 자리). outfit: look 이 가리키는 벌. sent: 받은 것이 아니라 이 PC 가 올린 것. */
interface Base { version: number; mark: string; outfit?: string; sent?: true }
/**
 * gone: 이 PC 에서 지웠고 아직 전하지 못한 조각. 아래 둘은 본문을 다시 받지 않으려고만 적는 번호다 — other: 이 버전이 다루지 않는 조각,
 * foreign: 이 버전이 읽지 못하는 글(더 새 앱의 것)이 있는 조각. 이런 조각은 올리지도 받지도 않는다. reads 는 그때 이 앱이 읽던 형식이고, 달라졌으면
 * foreign 을 잊고 다시 받는다.
 */
interface Stored { v: 1; pieces: Record<string, Base>; gone: string[]; other: OfficeActsHave; foreign: OfficeActsHave; reads: number }
type Step = 'ok' | 'again' | 'stop';

export const officeActsBaseKey = (account: string) => 'bflow:office-acts-sync:1:' + account;
const editedAt = (piece: string, text: string): string | null => (piece === OFFICE_ACTS_LOOK ? readOfficeActsLook(text)?.at : piece === OFFICE_ACTS_WEAR ? readOfficeWearAt(text)?.at : readOfficeActsHead(text)?.at) ?? null;
const time = (at: string | null) => (at ? Date.parse(at) : -Infinity);
const mine = (piece: string) => piece === OFFICE_ACTS_LOOK || piece === OFFICE_ACTS_WEAR || isOfficeOutfitPiece(piece);
/** 벌을 먼저, look 은 맨 뒤에: 계정과 다른 PC 에서 look 이 가리키는 벌이 늘 먼저 있게. */
const inTurn = (pieces: Iterable<string>) => [...new Set(pieces)].filter(mine).sort((a, b) => Number(a === OFFICE_ACTS_LOOK) - Number(b === OFFICE_ACTS_LOOK) || (a < b ? -1 : 1));

export class OfficeActsSync {
  private view: OfficeActsView = officeActsView('checking');
  private readonly listeners = new Set<() => void>();
  private chain: Promise<void> = Promise.resolve();
  private stored: Stored;
  private refused: Record<string, string> = {};
  /** 깨진 이 PC 의 것을 계정의 것으로 채워 본 조각(그것도 읽지 못했으면 다시 받지 않게). */
  private readonly filled = new Set<string>();
  private retryAt = 0;
  private closed = false;

  private readonly account: string;
  private readonly book: OfficeActsBook;
  private readonly server: OfficeActsServerApi;
  private readonly storage: Pick<Storage, 'getItem' | 'setItem'>;
  private readonly clock: () => number;
  private readonly retryMs: number;

  constructor(account: string, book: OfficeActsBook, server: OfficeActsServerApi, storage: Pick<Storage, 'getItem' | 'setItem'>, options: { clock?: () => number; retryMs?: number } = {}) {
    this.account = account;
    this.book = book;
    this.server = server;
    this.storage = storage;
    this.clock = options.clock ?? Date.now;
    this.retryMs = options.retryMs ?? 5 * 60_000;
    this.stored = this.load();
  }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getView = () => this.view;
  /** 듣는 쪽을 비운다. 줄 선 일은 마저 한다. */
  dispose() { this.listeners.clear(); }
  /** 보관이 닫혔다: 벌을 푸는 것을 기다리던 일을 그만둔다. */
  close() { this.closed = true; }

  /** 사람이 이 벌을 지웠다(OfficeActsBook.drop). 다음 올리기에서 계정에서도 지운다. */
  dropped(piece: string) {
    if (!this.stored.pieces[piece] || this.stored.gone.includes(piece)) return;
    this.stored.gone.push(piece);
    this.keep();
  }

  /** 서버를 읽고 조각마다 맞춘다(사무실 · '내 캐릭터' 창을 열 때). */
  pull(): Promise<void> { return this.queue(() => this.pullNow()); }
  /**
   * 이 PC 에서 고친 조각만 올린다. 고친 것이 없으면 아무것도 부르지 않는다. 그사이 다른 PC 가 올렸으면(PT409) 그때 읽어 맞춘다.
   * last: 곧 보관이 닫힌다(사무실을 나간다) — 지금의 글을 떠 두고, 닫힌 뒤에도 그것으로 마저 올린다.
   */
  push(last = false): Promise<void> {
    const left = last ? this.book.pieces() : null;
    return this.queue(async () => {
      const { note } = this.view;
      if (note === 'not-ready' || note === 'outside') return;
      if (note !== 'account') { if (this.clock() >= this.retryAt) await this.pullNow(); return; }
      const local = left ?? await this.local();
      if (!local) return;
      let again = false;
      for (const piece of inTurn([...Object.keys(local), ...this.stored.gone])) {
        if (!this.edited(piece, local[piece] ?? null) || this.held(piece, local[piece] ?? null)) continue;
        const step = await this.send(piece, this.stored.pieces[piece]?.version ?? 0, local[piece] ?? null, local);
        if (step === 'stop') return;
        again ||= step === 'again';
      }
      if (again) await this.pullNow();
    });
  }

  // ─── 맞추기 ───

  private queue(run: () => Promise<void>): Promise<void> {
    const next = this.chain.then(run).catch(() => undefined);
    this.chain = next;
    return next;
  }
  /** 이 PC 의 조각들. 읽거나 벌을 푸는 중이면 끝날 때까지 기다린다. 다른 계정이 되었거나 닫혔으면 null. */
  private async local(): Promise<Record<string, string> | null> {
    for (;;) {
      if (this.closed || this.book.getState().account !== this.account) return null;
      const pieces = this.book.pieces();
      if (pieces) return pieces;
      await new Promise<void>((done) => {
        const timer = setTimeout(end, 1000), off = this.book.subscribe(end);
        (timer as { unref?: () => void }).unref?.();
        function end() { clearTimeout(timer); off(); done(); }
      });
    }
  }
  /** 마지막으로 맞춘 뒤 이 PC 에서 고쳤나. 파일이 없는 것은 고친 것이 아니다(지웠다고 적힌 것만). */
  private edited(piece: string, text: string | null): boolean {
    if (this.stored.foreign[piece] || this.book.unread().has(piece)) return false;
    if (text === null) return this.stored.gone.includes(piece);
    return this.stored.pieces[piece]?.mark !== officeKitMark(text);
  }
  /** 서버가 받지 않은 그대로다: 고친 것이지만 다시 보내지 않는다. */
  private held(piece: string, text: string | null): boolean { return text !== null && this.refused[piece] === officeKitMark(text); }

  private async pullNow(round = 0): Promise<void> {
    const local = await this.local();
    if (!local) return;
    // 이 PC 에 있거나 지운 자리로 아는 것만 가진 번호로 적는다: 파일을 잃은 조각은 본문을 다시 받는다.
    const have: OfficeActsHave = { ...this.stored.other };
    for (const [piece, { version, mark }] of Object.entries(this.stored.pieces)) if (local[piece] !== undefined || !mark || this.stored.gone.includes(piece)) have[piece] = version;
    Object.assign(have, this.stored.foreign);
    const answer = await this.server.read({ mine: have, others: {} });
    if (!answer.ok) return this.fail(answer.why);
    const page = answer.value.mine;
    if (!page) return this.fail('offline');
    this.view = { ...this.view, note: 'account' };
    for (const [piece, version] of Object.entries(page.now)) if (!mine(piece)) this.stored.other[piece] = version;
    // 본문은 한 번에 다 오지 않을 수 있다. 받은 벌이 있을 때만 이어 받고(풀리지 않는 글을 끝없이 묻지 않게), '지금 입은 벌'은 벌이 다 온 뒤에 본다.
    const waiting = round < 12 && Object.keys(page.changed).some(isOfficeOutfitPiece) && Object.keys(page.now).some((piece) => isOfficeOutfitPiece(piece) && have[piece] !== page.now[piece] && !page.changed[piece]);
    let again = false;
    for (const piece of inTurn([...Object.keys(local), ...Object.keys(page.now), ...Object.keys(this.stored.pieces)])) {
      if (waiting && piece === OFFICE_ACTS_LOOK) continue;
      const step = await this.settle(piece, page.now[piece] ?? 0, page.changed[piece] ?? null);
      if (step === 'stop') return;
      if (step === 'again') again = true;
    }
    this.keep();
    this.emit();
    // 계정의 새 보관에 다른 PC 가 올린 벌이 없으면 옛 앱이 올려 둔 동작을 옮겨 올 수 있다.
    if (!waiting) this.book.checked(this.account, Object.keys(page.now).every((piece) => !isOfficeOutfitPiece(piece) || (piece === OFFICE_FIRST_OUTFIT && !!this.stored.pieces[piece]?.sent)));
    if (waiting || (round < 2 && again)) await this.pullNow(round + 1);
  }

  private async settle(piece: string, version: number, row: OfficeActsRow | null): Promise<Step> {
    const local = await this.local();
    if (!local) return 'stop';
    const unread = this.book.unread().get(piece);
    // 읽지 못하는 글은 번호만 적어 두고 건드리지 않는다: 더 새 앱의 것이거나, 계정의 것으로 채워도 읽지 못했다.
    if (row && row.text !== null && (!this.known(piece, row.text) || unread === 'newer' || (unread && this.filled.has(piece)))) { this.stored.foreign[piece] = version; return 'ok'; }
    if (unread && !row?.text) { if (row) this.based(piece, version, null); return 'ok'; }
    if (row || version === 0) delete this.stored.foreign[piece];
    const text = local[piece] ?? null, edited = this.edited(piece, text), held = this.held(piece, text), before = this.stored.pieces[piece];
    if (version === 0) {
      // 계정에 없다: 이 PC 의 것을 올린다. 지운 것이면 더 할 일이 없다.
      if (text !== null) return held ? 'ok' : this.send(piece, 0, text, local);
      this.forget(piece);
      return 'ok';
    }
    if (!row) return edited && !held && before?.version === version ? this.send(piece, version, text, local) : 'ok';
    if (row.text === text) { this.based(piece, version, text); return 'ok'; }
    const take = (keep: boolean): Step => {
      if (!this.book.adopt(piece, row.text, text)) return 'again';
      if (unread) this.filled.add(piece);
      if (keep && text !== null) this.book.aside(text);
      // 받은 글은 이 PC 의 모양으로 다시 적힐 수 있다(look): 표식은 적힌 것으로 잡는다.
      const now = this.book.pieces()?.[piece] ?? row.text;
      // 표정 · 쓰는 것을 모르는 옛 앱의 look 에 이 PC 의 것을 되붙였으면 고친 것으로 남겨 다시 올린다.
      this.based(piece, version, piece !== OFFICE_ACTS_LOOK || (readOfficeActsLook(now)?.wear && !readOfficeActsLook(row.text)?.wear) ? row.text : now);
      return 'ok';
    };
    if (!edited || text === null) return take(false);
    if (piece === OFFICE_ACTS_WEAR && row.text !== null) return this.mixed(version, row.text, text, held, local);
    const same = row.text !== null && (piece === OFFICE_ACTS_LOOK || officeActsSameDrawing(text, row.text));
    if (row.text !== null && time(editedAt(piece, text)) < time(row.at ?? editedAt(piece, row.text))) return take(!same);
    // 이 PC 의 것을 쓴다. 서버가 받지 않은 것이면 보내지 않고, 서버의 번호와 글을 맞춘 때로만 적는다(고친 채로 남는다).
    if (held) this.stored.pieces[piece] = { version, mark: officeKitMark(row.text) };
    const step = held ? 'ok' : await this.send(piece, version, text, local);
    if (step === 'ok' && row.text !== null && !same) this.book.aside(row.text);
    return step;
  }
  private known(piece: string, text: string): boolean {
    if (piece === OFFICE_ACTS_WEAR) { try { readOfficeWearDoc(text); return true; } catch { return false; } }
    return piece === OFFICE_ACTS_LOOK ? readOfficeActsLook(text) !== null : readOfficeActsHead(text) !== null;
  }
  /** 두 PC 에서 표정 · 쓰는 것을 다르게 고쳤다: 늦은 쪽을 쓰고, 진 쪽에만 있는 것은 자리가 있는 만큼 더한다. */
  private async mixed(version: number, theirs: string, text: string, held: boolean, local: Readonly<Record<string, string>>): Promise<Step> {
    const piece = OFFICE_ACTS_WEAR, a = readOfficeWearDoc(text), b = readOfficeWearDoc(theirs), [kept, lost] = time(a.at) < time(b.at) ? [b, a] : [a, b];
    const both = mergeOfficeWear(kept, lost), next = both === b ? theirs : both === a ? text : writeOfficeWearDoc(both);
    if (next !== text && !this.book.adopt(piece, next, text)) return 'again';
    this.stored.pieces[piece] = { version, mark: officeKitMark(theirs) };
    return next === theirs || (held && next === text) ? 'ok' : this.send(piece, version, next, local);
  }

  private async send(piece: string, expected: number, text: string | null, local: Readonly<Record<string, string>>): Promise<Step> {
    if (text !== null && !this.stored.pieces[piece]?.mark && isOfficeOutfitPiece(piece) && this.crowded(text, local)) { this.refuse(piece, text, OFFICE_ACTS_SAYS.many); return 'ok'; }
    const answer = await this.server.save(piece, expected, text, text === null ? new Date(this.clock()).toISOString() : editedAt(piece, text));
    if (answer.ok) {
      this.based(piece, answer.value.version, text);
      this.stored.pieces[piece].sent = true;
      // 벌을 지워 자리가 났다: 자리가 없어 못 올린 벌을 다시 올려 본다.
      if (text === null) this.refused = Object.fromEntries(Object.entries(this.refused).filter(([one]) => this.says[one] !== OFFICE_ACTS_SAYS.many));
      this.keep();
      this.emit();
      return 'ok';
    }
    if (answer.why === 'conflict') return 'again';
    if (answer.why === 'refused') { this.refuse(piece, text, answer.message || OFFICE_ACTS_SAYS.shape); return 'ok'; }
    this.fail(answer.why);
    return 'stop';
  }
  /** 그린 것이 있는 벌이 계정에 이미 한도만큼 있다. */
  private crowded(text: string, local: Readonly<Record<string, string>>): boolean {
    if (!readOfficeActsHead(text)?.drawn.length) return false;
    return Object.entries(local).filter(([piece, one]) => this.stored.pieces[piece]?.mark && readOfficeActsHead(one)?.drawn.length).length >= OFFICE_ACTS_OUTFITS;
  }
  /** 받지 않은 글의 표식을 기억해, 고치기 전에는 같은 것을 다시 보내지 않는다. */
  private says: Record<string, string> = {};
  private refuse(piece: string, text: string | null, why: string) {
    this.refused = { ...this.refused, [piece]: officeKitMark(text) };
    this.says = { ...this.says, [piece]: why };
    this.emit();
  }
  private fail(why: string) {
    const note: OfficeKitNote = why === 'not-ready' ? 'not-ready' : why === 'denied' || why === 'sign-in' ? 'outside' : why === 'held' ? 'busy' : 'offline';
    this.retryAt = this.clock() + this.retryMs;
    this.view = { ...this.view, note };
    this.keep();
    this.emit();
  }

  // ─── 이 PC 의 기록 ───

  private load(): Stored {
    const empty: Stored = { v: 1, pieces: {}, gone: [], other: {}, foreign: {}, reads: OFFICE_ACTS_READS };
    try {
      const data = JSON.parse(this.storage.getItem(officeActsBaseKey(this.account)) ?? 'null') as Partial<Stored> | null;
      if (data?.v !== 1 || typeof data.pieces !== 'object') return empty;
      for (const [piece, base] of Object.entries(data.pieces ?? {})) if (mine(piece) && Number.isSafeInteger(base?.version) && base.version >= 1 && typeof base.mark === 'string') empty.pieces[piece] = base;
      if (Array.isArray(data.gone)) empty.gone = data.gone.filter((piece) => isOfficeOutfitPiece(piece));
      // 이 버전이 다루게 된 조각은 다시 받는다.
      for (const [piece, version] of Object.entries(data.other ?? {})) if (!mine(piece) && Number.isSafeInteger(version)) empty.other[piece] = version;
      if (data.reads === OFFICE_ACTS_READS) for (const [piece, version] of Object.entries(data.foreign ?? {})) if (mine(piece) && Number.isSafeInteger(version)) empty.foreign[piece] = version;
    } catch { /* 처음 맞추는 것처럼 한다 */ }
    return empty;
  }
  private keep() { try { this.storage.setItem(officeActsBaseKey(this.account), JSON.stringify(this.stored)); } catch { /* 다음에 처음 맞추는 것처럼 한다 */ } }
  private based(piece: string, version: number, text: string | null) {
    const outfit = piece === OFFICE_ACTS_LOOK ? readOfficeActsLook(text)?.outfit : undefined;
    this.stored.pieces[piece] = { version, mark: officeKitMark(text), ...(outfit ? { outfit } : {}) };
    this.stored.gone = this.stored.gone.filter((one) => one !== piece);
    const { [piece]: _old, ...refused } = this.refused;
    this.refused = refused;
  }
  private forget(piece: string) {
    delete this.stored.pieces[piece];
    this.stored.gone = this.stored.gone.filter((one) => one !== piece);
  }

  private numbers(): OfficeActsHave | null {
    if (this.view.note !== 'account') return null;
    const { look } = this.stored.pieces;
    // 그린 것도 켠 것도 없는 사람은 올린 것이 없다: 알릴 번호도 없지만 '옛 묶음을 보내야 하는 사람'도 아니다.
    if (!look?.outfit) return this.book.getState().outfits.length ? null : {};
    const worn = this.stored.pieces[look.outfit];
    const { wear } = this.stored.pieces;
    return worn?.mark ? { [OFFICE_ACTS_LOOK]: look.version, [look.outfit]: worn.version, ...(wear?.mark ? { [OFFICE_ACTS_WEAR]: wear.version } : {}) } : null;
  }
  private emit() {
    this.view = { note: this.view.note, refused: Object.fromEntries(Object.keys(this.refused).map((piece) => [piece, this.says[piece] ?? OFFICE_ACTS_SAYS.shape])), numbers: this.numbers() };
    for (const listener of [...this.listeners]) listener();
  }
}

// ─── 화면과 보내는 쪽이 보는 한 곳 ───

let board: { sync: OfficeActsSync | null; view: OfficeActsView; off?: () => void } = { sync: null, view: officeActsView('off') };
const boardListeners = new Set<() => void>();
const tellBoard = () => { for (const listener of [...boardListeners]) listener(); };

/** 지금 사무실이 쓰는 맞추기(ui/useOfficeActs.ts 가 하나만 붙인다)와 그 상태. */
export const officeActsBoard = {
  subscribe(listener: () => void) { boardListeners.add(listener); return () => { boardListeners.delete(listener); }; },
  get: (): OfficeActsView => board.view,
  attach(sync: OfficeActsSync | null, note: OfficeKitNote = 'off') {
    board.off?.();
    board = sync
      ? { sync, view: sync.getView(), off: sync.subscribe(() => { board = { ...board, view: sync.getView() }; tellBoard(); }) }
      : { sync: null, view: officeActsView(note) };
    tellBoard();
  },
  detach(sync: OfficeActsSync) { if (board.sync === sync) officeActsBoard.attach(null); },
};

/** 지금 입은 옷의 동작(piece: 그 옷의 조각)이나 표정 · 쓰는 것(OFFICE_ACTS_WEAR)이 어디에 저장되는지의 한 줄. */
export function officeActsLine(view: OfficeActsView, piece: string): string {
  return view.refused[piece] ? `${view.refused[piece]} ${piece === OFFICE_ACTS_WEAR ? '표정과 모자는' : '이 옷의 동작은'} 이 PC에만 저장되고, 동료에게는 보이지 않을 수 있어요.` : officeKitNoteLine(view.note);
}
