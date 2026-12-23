/**
 * 내 캐릭터 보관(옷장 · 시선 · 기록 — 동작은 v1.187.0 부터 domain/officeActsSync.ts)을 계정과 맞춘다(v1.170.0, 한솔 결정 10). 서버 글은 DEVLOG/migrations/2026-12-20-office-kit.sql,
 * 주고받는 모양은 src/shared/officeKit.ts, 무엇을 할지의 규칙은 domain/officeKitMerge.ts(순수), 이 PC 의 것을 읽고 바꾸는 길은 domain/officeKitLocal.ts 다.
 *
 * - **이 PC 의 저장이 먼저다**: 보관들은 전처럼 이 PC 에 바로 적고(그래서 바로 열린다), 여기서는 그 글을 계정과 맞출 뿐이다. 서버가 없거나
 *   (서버 글 적용 전 · 실패 · 늦음) 명단 밖이면 아무것도 바꾸지 않는다 — 앞 버전과 똑같이 이 PC 에만 있다.
 * - **보내는 때를 늘리지 않는다**: 읽기는 사무실을 열 때와 '내 캐릭터' 창을 열 때 한 번씩, 올리기는 이 PC 에서 고친 것이 있을 때만
 *   (창을 닫을 때 · 사무실을 나갈 때 · 1분마다, 기록은 10분마다) 한다(ui/useOfficeKit.ts). 실시간 신호는 없다.
 * - **덮기 전에 남긴다**: 시선을 서로 다르게 고쳤으면 늦게 고친 쪽을 쓰고 덮이는 쪽을 이 PC 에 한 벌 남긴다(남기지 못하면 덮지 않는다).
 *   어느 쪽이 늦은지 모르면 묻는다(ask). 옷장 · 기록은 합친다.
 * - 마지막으로 맞춘 때(번호 · 표식)는 이 PC 의 `bflow:office-kit:1:<계정>` 에, 남긴 한 벌은 `bflow:office-kit-other:1:<계정>:<갈래>` 에 둔다.
 */
import { OFFICE_KIT_PARTS } from '../../../shared/officeKit.ts';
import type { OfficeKitHave, OfficeKitPage, OfficeKitPart, OfficeKitSaved } from '../../../shared/officeKit.ts';
import type { OfficeAnswer } from '../../../shared/officeTogether.ts';
import { decideOfficeKit, mergeOfficeCloset, mergeOfficeRecords, officeClosetIds, officeKitEmpty, officeKitMark } from './officeKitMerge.ts';
import type { OfficeKitBase, OfficeKitServer } from './officeKitMerge.ts';
import type { OfficeKitLocalPart } from './officeKitLocal.ts';

/** 서버의 두 함수(메인을 거친다 — 누구인지는 메인의 세션이 정한다). */
export interface OfficeKitServerApi {
  read(have: OfficeKitHave): Promise<OfficeAnswer<OfficeKitPage>>;
  save(part: OfficeKitPart, expected: number, text: string, at: string | null): Promise<OfficeAnswer<OfficeKitSaved>>;
}

/**
 * 지금 어디에 저장되나. account: 계정과 맞췄다. 나머지는 이 PC 에만 있고 그 까닭이다 —
 * off(사무실이 서버와 이어지지 않았다 · 이 앱에 길이 없다) · dev(개발용 앱) · not-ready(서버 글 적용 전) · offline(닿지 못함) ·
 * outside(명단 밖 · 다시 로그인) · busy(요청이 몰렸다). checking: 처음 읽는 중.
 */
export type OfficeKitNote = 'checking' | 'account' | 'off' | 'dev' | 'not-ready' | 'offline' | 'outside' | 'busy';
export interface OfficeKitView {
  note: OfficeKitNote;
  /** 어느 쪽을 쓸지 골라야 하는 갈래(choose). */
  ask: readonly OfficeKitPart[];
  /** 덮이기 전의 한 벌을 남겨 두었고 아직 알리는 중인 갈래(restore · dismiss). from 은 덮인 쪽. */
  kept: readonly { part: OfficeKitPart; from: 'pc' | 'account' }[];
  /** 이 PC 의 것을 읽지 못했거나 아직 적지 못한 바꿈이 있어 맞추지 않은 갈래. */
  unreadable: readonly OfficeKitPart[];
  /** 서버가 받지 않은 갈래와 그 까닭(너무 큼 등 — 이 PC 에는 그대로 있다). */
  refused: Readonly<Partial<Record<OfficeKitPart, string>>>;
}
export const officeKitView = (note: OfficeKitNote): OfficeKitView => ({ note, ask: [], kept: [], unreadable: [], refused: {} });

type Stored = { v: 1; parts: Partial<Record<OfficeKitPart, OfficeKitBase>> };
/** 남긴 한 벌. from: 덮인 쪽(pc — 이 PC 의 것을 계정의 것으로 바꿨다, account — 계정의 것을 이 PC 의 것으로 바꿨다). editedAt: 그 글을 고친 때. */
type Kept = { at: string; text: string; from: 'pc' | 'account'; editedAt: string | null; seen?: true };
type KitStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** 한 갈래를 맞춘 결과: ok(할 일을 마쳤거나 다음 기회로 넘겼다) · again(그사이 바뀌었다 — 다시 읽는다) · stop(서버에 닿지 못했다 — 그만둔다). */
type Step = 'ok' | 'again' | 'stop';

export const officeKitBaseKey = (account: string) => 'bflow:office-kit:1:' + account;
export const officeKitKeptKey = (account: string, part: OfficeKitPart) => 'bflow:office-kit-other:1:' + account + ':' + part;

/** 이 글이 마지막으로 계정과 맞춘 그대로인가(옛 동작을 옮길 때 — ui/useOfficeActs.ts). */
export function officeKitSynced(storage: Pick<Storage, 'getItem'>, account: string, part: OfficeKitPart, text: string): boolean {
  try { return (JSON.parse(storage.getItem(officeKitBaseKey(account)) ?? 'null') as Stored | null)?.parts?.[part]?.mark === officeKitMark(text); } catch { return false; }
}
export type OfficeKitSpare = (part: OfficeKitPart, text: string, at: string | null, done: () => void) => void;
/** 이 앱이 맞추지 않는 갈래(옛 동작)에서 다 옮긴 번호. 맞춘 기록(위)에 적으면 옛 앱으로 되돌렸을 때 그 앱이 '맞춘 뒤 이 PC 에서 고쳤다'로 잘못 안다. */
export const officeKitSpareKey = (account: string) => 'bflow:office-kit-spare:1:' + account;

export class OfficeKitSync {
  private view: OfficeKitView = officeKitView('checking');
  private readonly listeners = new Set<() => void>();
  private chain: Promise<void> = Promise.resolve();
  /** 고를 때까지 기다리는 서버의 글. */
  private readonly asks = new Map<OfficeKitPart, OfficeKitServer>();
  private readonly unreadable = new Set<OfficeKitPart>();
  private readonly refused: Partial<Record<OfficeKitPart, string>> = {};

  private readonly account: string;
  private readonly local: Readonly<Partial<Record<OfficeKitPart, OfficeKitLocalPart>>>;
  /** 이 앱이 맞추는 갈래(이 PC 의 것을 읽고 바꿀 길이 있는 것). */
  private readonly parts: readonly OfficeKitPart[];
  private readonly spare: OfficeKitSpare | undefined;
  private readonly server: OfficeKitServerApi;
  private readonly storage: KitStorage;
  private readonly clock: () => number;
  private readonly retryMs: number;
  /** 닿지 못했거나 요청이 몰렸을 때, 이때까지는 올리기에서 다시 읽지 않는다(앱의 하루 요청 몫을 헛되이 쓰지 않게). */
  private retryAt = 0;
  /** 이번에 켠 동안 건넨, 이 앱이 맞추지 않는 갈래의 번호(건넨 것을 또 받지 않게). */
  private readonly given: OfficeKitHave = {};

  /**
   * options.clock: 시계(시험용), options.retryMs: 닿지 못한 뒤 다시 읽어 보기까지(기본 5분). options.spare: 이 앱이 맞추지 않는 갈래(옛 동작)의 글이
   * 서버에서 왔다(새 PC 에서 옛 동작을 옮겨 오는 데 쓴다). **다 옮겼을 때 done 을 불러야** 번호를 적는다 — 그 전에 앱을 끄면 다음에 다시 온다.
   */
  constructor(account: string, local: Readonly<Partial<Record<OfficeKitPart, OfficeKitLocalPart>>>, server: OfficeKitServerApi, storage: KitStorage,
    options: { clock?: () => number; retryMs?: number; spare?: OfficeKitSpare } = {}) {
    this.account = account;
    this.local = local;
    this.parts = OFFICE_KIT_PARTS.filter((part) => local[part]);
    this.spare = options.spare;
    this.server = server;
    this.storage = storage;
    this.clock = options.clock ?? Date.now;
    this.retryMs = options.retryMs ?? 5 * 60_000;
    this.view = { ...this.view, kept: this.keptList() };
  }
  private now(): string { return new Date(this.clock()).toISOString(); }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getView = () => this.view;

  /** 서버를 읽고 갈래마다 맞춘다(사무실 · '내 캐릭터' 창을 열 때). */
  pull(parts: readonly OfficeKitPart[] = this.parts): Promise<void> {
    return this.queue(() => this.pullNow(parts));
  }
  /**
   * 이 PC 에서 고친 것만 올린다. 고친 것이 없으면 아무것도 부르지 않는다. 서버를 먼저 읽지 않고 마지막으로 맞춘 번호로 보내며,
   * 그사이 다른 PC 가 올렸으면(PT409) 그때 읽어 맞춘다. 서버 글이 없거나 명단 밖이면 하지 않고, 앞서 닿지 못했으면 몇 분 뒤에 읽기부터 다시 한다.
   */
  push(parts: readonly OfficeKitPart[] = this.parts): Promise<void> {
    return this.queue(async () => {
      const note = this.view.note;
      if (note === 'not-ready' || note === 'outside') return;
      if (note !== 'account') { if (this.clock() >= this.retryAt) await this.pullNow(parts); return; }
      let again = false;
      for (const part of parts) {
        if (this.asks.has(part)) continue;
        const text = await this.local[part]!.read();
        if (text === undefined || text === null) continue;
        const base = this.base(part);
        if (base ? officeKitMark(text) === base.mark : officeKitEmpty(part, text)) continue;
        const step = await this.send(part, base?.version ?? 0, text);
        if (step === 'stop') return;
        if (step === 'again') again = true;
      }
      if (again) await this.pullNow(parts);
    });
  }
  /** 물었던 갈래를 고른다: account — 계정의 것을 쓴다(이 PC 의 것을 남긴다), pc — 이 PC 의 것을 올린다(계정의 것을 남긴다). */
  choose(part: OfficeKitPart, side: 'account' | 'pc'): Promise<void> {
    return this.queue(async () => {
      const server = this.asks.get(part);
      if (!server) return;
      const local = this.local[part]!;
      if (side === 'account') {
        const done = await local.replace((now) => (now === null || this.keep(part, now, 'pc', local.editedAt()) ? server.text : false), () => {
          this.setBase(part, server.version, server.text);
          local.setEditedAt(server.at);
        });
        if (done) this.asks.delete(part);
      } else {
        const text = await local.read();
        if (text === undefined || text === null || !this.keep(part, server.text, 'account', server.at)) return this.emit();
        this.asks.delete(part);
        const step = await this.send(part, server.version, text);
        if (step === 'again') await this.pullNow([part]);
      }
      this.emit();
    });
  }
  /** 남긴 한 벌로 되돌린다(지금 것을 대신 남긴다 — 한 번 더 누르면 다시 바뀐다). 되돌린 것은 방금 고친 것으로 계정에도 올린다. */
  restore(part: OfficeKitPart): Promise<void> {
    return this.queue(async () => {
      const kept = this.kept(part);
      const local = this.local[part];
      if (!kept || !local) return;
      const done = await local.replace((now) => {
        if (now !== null && !this.keep(part, now, kept.from === 'pc' ? 'account' : 'pc', local.editedAt())) return false;
        return kept.text;
      }, () => local.setEditedAt(this.now()));
      this.emit();
      if (done && this.view.note === 'account') {
        const text = await local.read(), base = this.base(part);
        if (typeof text === 'string') { const step = await this.send(part, base?.version ?? 0, text); if (step === 'again') await this.pullNow([part]); }
      }
    });
  }
  /** 남긴 한 벌의 알림을 닫는다(한 벌은 다음에 덮일 때까지 이 PC 에 남는다). */
  dismiss(part: OfficeKitPart): void {
    const kept = this.kept(part);
    if (kept) this.write(officeKitKeptKey(this.account, part), JSON.stringify({ ...kept, seen: true }));
    this.emit();
  }
  /** 사무실을 나갈 때: 듣는 쪽을 비운다. 줄 선 일은 마저 한다. */
  dispose() { this.listeners.clear(); }

  // ─── 맞추기 ───

  private queue(run: () => Promise<void>): Promise<void> {
    const next = this.chain.then(run).catch(() => undefined);
    this.chain = next;
    return next;
  }

  private async pullNow(parts: readonly OfficeKitPart[], round = 0): Promise<void> {
    const stored = this.stored();
    const have: OfficeKitHave = {};
    const spent = this.spent();
    for (const part of OFFICE_KIT_PARTS) have[part] = (this.local[part] ? undefined : this.given[part] ?? spent[part]) ?? stored.parts[part]?.version ?? 0;
    const answer = await this.server.read(have);
    if (!answer.ok) return this.fail(answer.why);
    this.view = { ...this.view, note: 'account' };
    // 이 앱이 맞추지 않는 갈래는 건네기만 하고, 다 옮겼다는 답이 오면 번호를 적는다(다음부터 그 글을 다시 받지 않는다).
    for (const part of OFFICE_KIT_PARTS) {
      const row = this.local[part] ? null : answer.value.changed[part];
      if (!row) continue;
      this.given[part] = row.version;
      const done = () => { this.write(officeKitSpareKey(this.account), JSON.stringify({ ...this.spent(), [part]: row.version })); };
      if (this.spare) this.spare(part, row.text, row.at, done); else done();
    }
    const again: OfficeKitPart[] = [];
    for (const part of parts) {
      const row = answer.value.changed[part];
      const step = await this.settle(part, answer.value.now[part] ?? 0, row ? { version: row.version, text: row.text, at: row.at } : null);
      if (step === 'stop') return;
      if (step === 'again') again.push(part);
    }
    this.emit();
    if (again.length && round < 2) await this.pullNow(again, round + 1);
  }

  private async settle(part: OfficeKitPart, serverVersion: number, server: OfficeKitServer | null): Promise<Step> {
    const local = this.local[part]!;
    const text = await local.read();
    const base = this.base(part);
    const verdict = decideOfficeKit({ part, local: text, localAt: local.editedAt(), base, serverVersion, server });
    this.unreadable.delete(part);
    if (verdict.do !== 'ask') this.asks.delete(part);
    const same = (now: string | null) => officeKitMark(now) === officeKitMark(text ?? null);
    switch (verdict.do) {
      case 'unreadable':
        this.unreadable.add(part);
        return 'ok';
      case 'none':
        if (serverVersion === 0 && base) this.clearBase(part);
        return 'ok';
      case 'number':
        this.setBase(part, server!.version, server!.text);
        return 'ok';
      case 'send':
        return this.send(part, serverVersion, text!);
      case 'take': {
        const done = await local.replace((now) => (same(now) ? server!.text : false), () => {
          this.setBase(part, server!.version, server!.text);
          local.setEditedAt(server!.at);
        });
        return done ? 'ok' : 'again';
      }
      case 'take-keep': {
        const done = await local.replace((now) => (same(now) && (now === null || this.keep(part, now, 'pc', local.editedAt())) ? server!.text : false), () => {
          this.setBase(part, server!.version, server!.text);
          local.setEditedAt(server!.at);
        });
        return done ? 'ok' : 'again';
      }
      case 'send-keep':
        if (!this.keep(part, server!.text, 'account', server!.at)) { this.asks.set(part, server!); return 'ok'; }
        return this.send(part, serverVersion, text!);
      case 'merge': {
        // 합치기는 바꾸는 그 순간의 이 PC 의 글로 다시 한다(그사이 기록이 더 쌓였을 수 있다). 맞춘 때를 서버의 것으로 적는 것은 이 PC 에
        // 합친 글을 적은 바로 뒤다 — 그래야 올리기가 실패해도 다음에 서버의 몫을 두 번 더하지 않는다.
        let merged: string | null = null;
        const done = await local.replace((now) => {
          if (now === null) return false;
          merged = part === 'closet' ? mergeOfficeCloset(base?.ids ?? [], now, server!.text) : mergeOfficeRecords(base?.text ?? null, now, server!.text);
          return merged ?? false;
        }, () => this.setBase(part, server!.version, server!.text));
        if (!done || merged === null) return 'again';
        return this.send(part, server!.version, merged);
      }
      case 'ask':
        this.asks.set(part, server!);
        return 'ok';
    }
  }

  private async send(part: OfficeKitPart, expected: number, text: string): Promise<Step> {
    const answer = await this.server.save(part, expected, text, this.local[part]!.editedAt());
    if (answer.ok) {
      this.setBase(part, answer.value.version, text);
      delete this.refused[part];
      this.emit();
      return 'ok';
    }
    if (answer.why === 'conflict') return 'again';
    if (answer.why === 'refused') { this.refused[part] = answer.message; this.emit(); return 'ok'; }
    this.fail(answer.why);
    return 'stop';
  }

  private fail(why: string) {
    const note: OfficeKitNote = why === 'not-ready' ? 'not-ready' : why === 'denied' || why === 'sign-in' ? 'outside' : why === 'held' ? 'busy' : 'offline';
    this.retryAt = this.clock() + this.retryMs;
    this.view = { ...this.view, note };
    this.emit();
  }

  // ─── 이 PC 의 기록 ───

  private stored(): Stored {
    try {
      const raw = this.storage.getItem(officeKitBaseKey(this.account));
      const data: unknown = raw === null ? null : JSON.parse(raw);
      if (typeof data === 'object' && data !== null && (data as Stored).v === 1 && typeof (data as Stored).parts === 'object' && (data as Stored).parts !== null) {
        const parts: Stored['parts'] = {};
        for (const part of OFFICE_KIT_PARTS) {
          const base = (data as Stored).parts[part];
          if (base && Number.isSafeInteger(base.version) && base.version >= 1 && typeof base.mark === 'string') parts[part] = base;
        }
        return { v: 1, parts };
      }
    } catch { /* 처음 맞추는 것처럼 한다(덮지 않고 묻거나 합친다) */ }
    return { v: 1, parts: {} };
  }
  private spent(): OfficeKitHave {
    try {
      const data = JSON.parse(this.storage.getItem(officeKitSpareKey(this.account)) ?? 'null') as OfficeKitHave | null, out: OfficeKitHave = {};
      for (const part of OFFICE_KIT_PARTS) if (Number.isSafeInteger(data?.[part])) out[part] = data![part];
      return out;
    } catch {
      return {};
    }
  }
  private base(part: OfficeKitPart): OfficeKitBase | null {
    return this.stored().parts[part] ?? null;
  }
  /** 마지막으로 맞춘 때를 적는다: 그때의 번호와 글의 표식(기록은 글, 옷장은 옷들의 표식도). 적지 못하면 다음에 처음 맞추는 것처럼 한다. */
  private setBase(part: OfficeKitPart, version: number, text: string) {
    const stored = this.stored();
    const base: OfficeKitBase = { version, mark: officeKitMark(text) };
    if (part === 'records') base.text = text;
    if (part === 'closet') base.ids = officeClosetIds(text);
    stored.parts[part] = base;
    this.write(officeKitBaseKey(this.account), JSON.stringify(stored));
  }
  private clearBase(part: OfficeKitPart) {
    const stored = this.stored();
    delete stored.parts[part];
    this.write(officeKitBaseKey(this.account), JSON.stringify(stored));
  }
  /** 덮이기 전의 한 벌을 남긴다. 남기지 못하면 false — 그러면 덮지 않는다. */
  private keep(part: OfficeKitPart, text: string, from: Kept['from'], editedAt: string | null): boolean {
    const kept: Kept = { at: this.now(), text, from, editedAt };
    return this.write(officeKitKeptKey(this.account, part), JSON.stringify(kept));
  }
  private kept(part: OfficeKitPart): Kept | null {
    try {
      const raw = this.storage.getItem(officeKitKeptKey(this.account, part));
      const data = raw === null ? null : JSON.parse(raw) as Kept;
      return data && typeof data.text === 'string' && (data.from === 'pc' || data.from === 'account') ? data : null;
    } catch {
      return null;
    }
  }
  private keptList(): OfficeKitView['kept'] {
    const out: { part: OfficeKitPart; from: Kept['from'] }[] = [];
    for (const part of this.parts) { const kept = this.kept(part); if (kept && !kept.seen) out.push({ part, from: kept.from }); }
    return out;
  }
  private write(key: string, value: string): boolean {
    try { this.storage.setItem(key, value); return true; } catch { return false; }
  }

  private emit() {
    this.view = {
      note: this.view.note,
      ask: this.parts.filter((part) => this.asks.has(part)),
      kept: this.keptList(),
      unreadable: this.parts.filter((part) => this.unreadable.has(part)),
      refused: { ...this.refused },
    };
    for (const listener of [...this.listeners]) listener();
  }
}

// ─── 화면이 보는 한 곳 ───

let board: { sync: OfficeKitSync | null; view: OfficeKitView; off?: () => void } = { sync: null, view: officeKitView('off') };
const boardListeners = new Set<() => void>();
const tellBoard = () => { for (const listener of [...boardListeners]) listener(); };

/** 지금 사무실이 쓰는 맞추기(ui/useOfficeKit.ts 가 하나만 붙인다)와 그 상태. 화면은 useSyncExternalStore 로 본다. */
export const officeKitBoard = {
  subscribe(listener: () => void) { boardListeners.add(listener); return () => { boardListeners.delete(listener); }; },
  get: (): OfficeKitView => board.view,
  sync: (): OfficeKitSync | null => board.sync,
  /** 맞추기를 붙인다(없으면 note 의 까닭으로 이 PC 에만 — 앞 버전과 같다). */
  attach(sync: OfficeKitSync | null, note: OfficeKitNote = 'off') {
    board.off?.();
    board = sync
      ? { sync, view: sync.getView(), off: sync.subscribe(() => { board = { ...board, view: sync.getView() }; tellBoard(); }) }
      : { sync: null, view: officeKitView(note) };
    tellBoard();
  },
  /** 그 맞추기가 아직 붙어 있으면 뗀다. */
  detach(sync: OfficeKitSync) { if (board.sync === sync) officeKitBoard.attach(null); },
};

const WHAT: Readonly<Record<OfficeKitPart, string>> = { closet: '옷장', motion: '동작', eyes: '시선', records: '기록' };
export const officeKitWhat = (part: OfficeKitPart) => WHAT[part];

/** 그 갈래가 어디에 저장되는지의 한 줄(화면 글). */
export function officeKitLine(view: OfficeKitView, part: OfficeKitPart): string {
  const what = WHAT[part];
  if (view.refused[part]) return `${view.refused[part]} ${what}은 이 PC에만 저장돼요.`;
  if (view.unreadable.includes(part)) return `이 PC의 ${what}을 읽지 못해 계정과 맞추지 않았어요.`;
  if (view.ask.includes(part)) return `계정의 ${what}과 이 PC의 ${what}이 달라요. 어느 쪽을 쓸지 골라 주세요.`;
  return officeKitNoteLine(view.note);
}
/** 어디에 저장되는지의 까닭만(액팅의 한 줄도 같은 글이다 — domain/officeActsSync.ts). */
export function officeKitNoteLine(note: OfficeKitNote): string {
  switch (note) {
    case 'account': return '계정에도 저장돼 다른 PC에서도 같아요.';
    case 'checking': return '계정과 맞추는 중이에요.';
    case 'dev': return '개발용 앱이라 이 PC에만 저장돼요.';
    case 'not-ready': return '서버에 계정 저장 자리가 아직 없어 이 PC에만 저장돼요.';
    case 'offline': return '서버에 닿지 못해 지금은 이 PC에만 저장돼요. 다시 닿으면 계정에도 올려요.';
    case 'busy': return '요청이 몰려 잠시 이 PC에만 저장해 두었어요. 조금 뒤 계정에도 올려요.';
    case 'outside': return '지금은 사무실 명단 밖이라 이 PC에만 저장돼요.';
    default: return '지금은 이 PC에만 저장돼요. 사무실이 서버와 이어지면 계정에도 올려요.';
  }
}
