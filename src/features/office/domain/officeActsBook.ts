/**
 * 옷마다 한 벌인 액팅의 보관(이 PC) — 지금 입은 옷의 벌을 officeAnimation 에 올려 두고, 고친 것을 조각 파일에 적는다.
 *
 * 벌 찾기: 옷장의 형식은 바꾸지 않으므로 옷을 그림의 표식(officeArtMark)으로 알아본다. 벌마다 그 벌을 쓰는 그림들의 표식(marks)이 적혀 있다.
 *  - 기본 그림의 점을 고치는 것은 갈아입는 것이 아니다: 벌은 그대로고, 고친 그림이 옷장에 들어가거나 다른 옷으로 갈아입을 때 그 표식을 지금 벌에 더한다.
 *  - 갈아입기(wear): 표식이 든 벌로 바꾼다. 없으면 새 벌 — 손으로 그린 것은 비고, 숨쉬기와 손대지 않은 예시만 새 옷으로 따라온다.
 *  - **그린 것이 없는 벌은 어느 옷에나 맞으므로 하나면 된다**: 새로 만들지 않고 새 옷으로 옮겨 쓴다. 그래서 그런 벌의 표식은 늘 지금 옷 하나뿐이다.
 *  - 옷장에 있는 옷을 고쳐 새 이름으로 넣으면(added) 새 벌: 지금 액팅을 색까지 맞춰 복사하고, 원래 옷의 벌은 그대로 둔다.
 *
 * 표정과 쓰는 것(domain/officeWear.ts)도 여기서 읽고 적는다: 그림은 조각 wear(옷과 상관없이 하나), 지금 고른 것은 look, 머리 상자는 지금 옷의 벌이다.
 * 머리 상자를 고친 벌은 그린 것이 없어도 그 옷만의 벌이다.
 *
 * 고치기 · 재생은 이 보관을 기다리지 않는다. 벌을 푸는 동안(수십 ms)은 지금 모습이고, 그사이에 온 일은 푼 뒤에 차례로 한다(run).
 * 쓰지 못한 것은 줄에 남아 다음에 고칠 때와 '다시 저장'(flush)에서 다시 쓴다. **읽지 못한 파일은 건드리지 않는다.** 깨진 것만(더 새 앱의 것은 아니다)
 * 계정에 멀쩡한 것이 있을 때 그것으로 채우고, 깨진 파일은 옮겨 둔다(pump).
 * 계정이 바뀌면 묶음(Session)째 새로 만든다: 앞 사람의 남은 쓰기는 앞 사람의 길로 끝난다.
 */
import { readOfficeActsLook, writeOfficeActsLook, isOfficeOutfitPiece, officeWearText, OFFICE_ACTS_LOOK, OFFICE_ACTS_WEAR } from '../../../shared/officeActs.ts';
import type { OfficeActsLook } from '../../../shared/officeActs.ts';
import { officeColorPlan, officeColorsOf, officeSlotPictures, recolorOfficeSlots } from './officeActsColors.ts';
import { officeActsDoc, officeActsDrawn, officeActsFromOld, officeActsNewer, officeArtCopy, officeArtMark, officeHasHeads, readOfficeActsDoc, readOfficeActsHead, writeOfficeActsDoc } from './officeActsDoc.ts';
import type { OfficeActsDoc, OfficeActsHead } from './officeActsDoc.ts';
import { officeAnimation, officeFreshSlots, officeRestyled } from './officeAnimation.ts';
import type { OfficeAnimationKeeper, OfficeAnimationSlot, OfficeAnimationStore } from './officeAnimation.ts';
import { officeArtShown } from './officeSprite.ts';
import type { OfficeArt } from './officeSprite.ts';
import { OfficeWearStore, officeWear } from './officeWear.ts';
import type { OfficeWearKeeper } from './officeWear.ts';
import { OFFICE_BARE } from './officeLook.ts';
import { readOfficeWearDoc, writeOfficeWearDoc } from './officeWearDoc.ts';
import type { OfficeWearDoc } from './officeWearDoc.ts';

/** 조각들이 있는 곳(앱에서는 메인이 쓰는 파일, 미리보기에서는 브라우저의 저장소). put 의 null 은 지우기다. */
export interface OfficeActsFiles { all(): Promise<Record<string, string>>; put(piece: string, text: string | null): Promise<void> }
/** 옛 앱의 저장본: 글과, 이 PC 에서 고친 때. synced: 옛 앱이 계정과 맞춘 뒤 고치지 않은 글이다(다른 PC 의 더 늦은 것에 져도 남길 것이 없다). */
export interface OfficeActsOld { raw: string; at: string | null; synced?: boolean }

export const OFFICE_ACTS_WRITE_ERROR = '동작을 이 PC에 저장하지 못했어요. ‘다시 저장’을 눌러 주세요. 저장하지 못한 채 앱을 끄거나 사무실 새 창을 닫으면 방금 그린 동작이 사라져요.';
export const OFFICE_ACTS_READ_ERROR = '저장해 둔 동작을 읽지 못했어요. 읽지 못한 것은 그대로 두었어요 — 사무실을 다시 열면 다시 읽어 봐요.';
export const OFFICE_ACTS_UNREAD_NOTE = '이 앱이 읽지 못하는 동작이 있어 그대로 두었어요. 앱을 업데이트하면 보일 수 있어요.';
/** 옮겨 온 첫 벌의 이름: PC 두 대가 저마다 옮겨도 같은 조각이라 하나로 합쳐진다. */
export const OFFICE_FIRST_OUTFIT = 'o-first';
const SAVE_MS = 300, MARKS_MAX = 60;

export interface OfficeOutfitInfo extends OfficeActsHead { id: string; /** 저장 글의 길이. */ size: number }
export interface OfficeActsBookState { ready: boolean; account: string; outfit: string; outfits: readonly OfficeOutfitInfo[]; unread: number }
interface Page { text: string; head: OfficeActsHead }
interface Session {
  account: string; files: OfficeActsFiles; avatar: () => OfficeArt; pages: Map<string, Page>;
  /** 읽지 못한 조각: 더 새 앱의 것인지, 깨진 것인지. broken: 깨진 파일이 아직 그 자리에 있는 조각. */
  unread: Map<string, 'newer' | 'broken'>; broken: Set<string>;
  /** 옛 앱이 이 PC 에 남긴 동작(첫 벌로 옮겨 온 것). */
  brought: OfficeActsOld | null;
  look: OfficeActsLook | null; outfit: string; doc: OfficeActsDoc;
  /** 읽는 중(파일 · 벌)이면 참 — 그동안 온 일은 waiting 에 선다. */
  busy: boolean; turn: number; waiting: Array<() => void>; dirty: boolean; timer: unknown;
  /** 표정 · 쓰는 것의 글. dirtyWear: 그림을, dirtyNow: 지금 고른 것을 고치고 아직 적지 않았다. */
  wear: string | null; dirtyWear: boolean; dirtyNow: boolean;
  queue: Map<string, string | null>; writing: Promise<void> | null; error: string;
  /** 바로 앞에 입었던 벌(되돌리면 다시 풀지 않는다). */
  last: { id: string; doc: OfficeActsDoc } | null;
}
export interface OfficeActsBookOptions {
  now?: () => string; id?: () => string;
  later?: (work: () => void, ms: number) => unknown; cancel?: (timer: unknown) => void;
  /** 표정과 쓰는 것이 있는 곳. */
  wear?: OfficeWearStore;
}
const later = (work: () => void, ms: number): unknown => { const timer = setTimeout(work, ms); (timer as { unref?: () => void }).unref?.(); return timer; };
const randomId = () => { let id = 'o-'; for (let i = 0; i < 12; i++) id += Math.floor(Math.random() * 36).toString(36); return id; };
const time = (at: string | null) => (at ? Date.parse(at) : 0);

export class OfficeActsBook implements OfficeAnimationKeeper, OfficeWearKeeper {
  private s: Session | null = null;
  private state: OfficeActsBookState = { ready: false, account: '', outfit: '', outfits: [], unread: 0 };
  private readonly listeners = new Set<() => void>();
  private readonly store: OfficeAnimationStore;
  private readonly how: Required<OfficeActsBookOptions>;
  /** 앞서 닫은 묶음: 같은 계정을 다시 열면 그 쓰기가 끝난 뒤에 읽고, 쓰지 못한 것은 이어받는다. */
  private left: Session | null = null;
  /** 옛 앱이 계정에 올려 둔 동작(offer)과, 계정의 새 보관을 읽어 본 결과(checked). */
  private old: { account: string; from: OfficeActsOld; done: () => void } | null = null;
  private server: { account: string; free: boolean } | null = null;
  /** 벌이나 지금 입은 벌이 바뀌었다(계정 맞추기가 듣는다 — domain/officeActsSync.ts). 받은 것을 적을 때는 부르지 않는다. dressed: 옷을 갈아입었다(표정 · 모자만 바꾼 것이면 거짓). */
  onSaved: ((piece: string, dressed?: boolean) => void) | null = null;
  /** 사람이 벌을 지웠다(onSaved 바로 앞에 부른다). */
  onDropped: ((piece: string) => void) | null = null;

  constructor(store: OfficeAnimationStore, options: OfficeActsBookOptions = {}) {
    this.store = store;
    store.keeper = this;
    this.how = { now: () => new Date().toISOString(), id: randomId, later, cancel: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>), wear: new OfficeWearStore(), ...options };
    this.how.wear.keeper = this;
  }
  readonly getState = (): OfficeActsBookState => this.state;
  readonly subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  private tell() {
    const s = this.s;
    if (s) {
      this.state = {
        ready: !s.busy, account: s.account, outfit: s.outfit, unread: s.unread.size,
        outfits: [...s.pages].map(([id, { text, head }]) => ({ id, size: text.length, ...head })),
      };
    } else this.state = { ...this.state, ready: false };
    for (const fn of [...this.listeners]) fn();
  }

  // ─── 열고 닫기 ───

  /** 이 계정의 보관을 연다(사무실을 열 때마다 파일을 다시 읽는다 — 사무실은 본 창과 새 창을 오간다). avatar: 지금 캐릭터 그림(제자리에서 고쳐지는 그대로). */
  async open(account: string, files: OfficeActsFiles, avatar: () => OfficeArt, old: OfficeActsOld | null = null): Promise<void> {
    this.close();
    if (this.state.account !== account) { this.store.load(officeFreshSlots()); this.how.wear.load(null); } else this.how.wear.pause();
    const s: Session = {
      account, files, avatar, pages: new Map(), unread: new Map(), broken: new Set(), brought: old, look: null, outfit: '', doc: officeActsDoc(null),
      busy: true, turn: 0, waiting: [], dirty: false, timer: null, queue: new Map(), writing: null, error: '', last: null,
      wear: null, dirtyWear: false, dirtyNow: false,
    };
    this.s = s;
    this.tell();
    const { left } = this;
    let texts: Record<string, string>;
    try {
      if (left?.account === account) while (left.writing) await left.writing;
      texts = await files.all();
    } catch {
      // 읽지 못했으면 이번에는 쓰지도 않는다(busy 로 남는다): 있는 것을 빈 것으로 덮지 않게.
      if (this.s === s) this.store.setError(OFFICE_ACTS_READ_ERROR);
      return;
    }
    if (this.s !== s) return;
    if (left?.account === account && left.queue.size) {
      s.queue = left.queue;
      s.broken = left.broken;
      s.error = left.error;
      for (const [piece, text] of left.queue) if (text === null) delete texts[piece]; else texts[piece] = text;
    }
    this.left = null;
    let made: OfficeWearDoc | null = null;
    for (const [piece, text] of Object.entries(texts)) made = this.take(s, piece, text) ?? made;
    this.how.wear.load({ doc: made, now: s.look?.wear, locked: s.unread.get(OFFICE_ACTS_WEAR) === 'newer' });
    if (!s.pages.size && !s.unread.size && old) {
      try {
        const doc = officeActsFromOld(old.raw, officeArtShown(avatar()), old.at);
        doc.marks = [officeArtMark(avatar())];
        this.put(s, OFFICE_FIRST_OUTFIT, doc);
      } catch { s.error = OFFICE_ACTS_READ_ERROR; }
    }
    await this.settle(s);
    // 옮겨 온 벌(또는 기록을 잃은 PC)이면 '지금 입은 벌'도 적어 둔다 — 동료와 다른 PC 는 이것으로 안다.
    if (this.s === s) this.wearing(s);
    this.moveIn();
  }
  /**
   * 옛 앱이 계정에 올려 둔 동작이 있다(ui/useOfficeKit.ts). 계정의 새 보관을 읽어 본 뒤에 옮길지 정하고, 다 정했으면(옮겨 적었거나 옮길 일이 없다) done 을
   * 부른다 — 그 전에 앱을 끄면 다음에 다시 온다.
   */
  offer(account: string, from: OfficeActsOld, done: () => void = () => undefined): void { this.old = { account, from, done }; this.moveIn(); }
  /** 계정의 새 보관을 읽어 보았다(domain/officeActsSync.ts). free: 다른 PC 가 올린 벌이 없다(비었거나, 이 PC 가 올린 첫 벌뿐이다). */
  checked(account: string, free: boolean): void { this.server = { account, free }; this.moveIn(); }
  /**
   * 계정의 옛 동작을 옮긴다. 이 PC 가 비었으면 첫 벌로, 이 PC 의 옛 저장본을 옮긴 그대로의 첫 벌뿐이고 계정의 것이 더 늦으면(오래 안 쓴 PC) 그 벌을 바꾸고,
   * 이미 고친 것이 있으면 '쓰는 옷이 없는 벌'로 남긴다. 계정에 다른 PC 의 벌이 있으면 그 PC 가 이미 옮겼다.
   */
  private moveIn(): void {
    this.run((s) => {
      const { old, server } = this;
      if (!old || old.account !== s.account || server?.account !== s.account) return;
      this.save(s);
      const { brought } = s, { from } = old, first = s.pages.get(OFFICE_FIRST_OUTFIT);
      if (server.free && brought?.raw !== from.raw) {
        if (!s.pages.size && s.unread.size) return;
        const later = !brought?.at || !from.at || time(from.at) > time(brought.at);
        const asBrought = !!brought && !!from.at && s.pages.size === 1 && s.outfit === OFFICE_FIRST_OUTFIT && first?.head.at === brought.at;
        try {
          const doc = officeActsFromOld(from.raw, officeArtShown(s.avatar()), from.at);
          if (!s.pages.size || (asBrought && later)) {
            doc.marks = [officeArtMark(s.avatar())];
            this.fresh(s, doc, OFFICE_FIRST_OUTFIT);
            this.put(s, OFFICE_FIRST_OUTFIT, doc);
            this.wearing(s);
            this.tell();
          } else if (later) this.aside(writeOfficeActsDoc(doc));
        } catch { /* 읽을 수 없는 옛 글이다 — 서버에 그대로 있다 */ }
      }
      this.old = null;
      void (async () => { while (s.writing) await s.writing; if (!s.queue.size) old.done(); })();
    });
  }
  /** 그만 본다. 남은 것은 적는다. */
  close(): void {
    const s = this.s;
    if (!s) return;
    this.flush();
    this.left = s;
    this.s = null;
    this.tell();
  }
  /** 조각 하나의 글을 들고 있는다. 표정 · 쓰는 것이면 푼 것을 돌려준다. */
  private take(s: Session, piece: string, text: string): OfficeWearDoc | null {
    if (piece === OFFICE_ACTS_LOOK) { s.look = readOfficeActsLook(text); return null; }
    if (piece === OFFICE_ACTS_WEAR) {
      try { const doc = readOfficeWearDoc(text); s.wear = text; s.unread.delete(piece); return doc; } catch { s.wear = null; this.unreadable(s, piece, text); return null; }
    }
    if (!isOfficeOutfitPiece(piece)) return null;
    const head = readOfficeActsHead(text);
    if (head) { s.pages.set(piece, { text, head }); s.unread.delete(piece); } else this.unreadable(s, piece, text);
    return null;
  }
  private unreadable(s: Session, piece: string, text: string): void {
    const newer = officeActsNewer(text);
    s.pages.delete(piece);
    s.unread.set(piece, newer ? 'newer' : 'broken');
    if (!newer) s.broken.add(piece);
  }
  /** 지금 그림과 '지금 입은 벌'의 기록으로 벌을 정해 올린다(처음 · 다른 PC 의 것을 받은 뒤). */
  private async settle(s: Session): Promise<void> {
    const mark = officeArtMark(s.avatar()), { look } = s, kept = look && s.pages.has(look.outfit) ? look.outfit : null;
    const latest = [...s.pages].sort((a, b) => time(b[1].head.at) - time(a[1].head.at))[0]?.[0] ?? null;
    // 기록을 잃었을 때만(look 이 없다) 마지막으로 고친 벌이다. 기록이 있는데 그 벌이 없으면 지운 것이니 새로 시작한다.
    const id = (kept && look!.mark === mark ? kept : this.owner(s, mark)) ?? kept ?? (look ? null : latest);
    if (id) await this.show(s, id); else this.blank(s);
  }
  /** 지금 그림의 빈 벌. 처음 고칠 때 적힌다. */
  private blank(s: Session): void {
    this.fresh(s, officeActsDoc(officeArtCopy(officeArtShown(s.avatar())), officeFreshSlots(), [officeArtMark(s.avatar())]),
      s.unread.size || s.pages.size ? this.how.id() : OFFICE_FIRST_OUTFIT);
  }
  /** 이 표식의 벌. 여럿이면(PC 두 대에서 따로 만들었다) 지금 벌, 그린 것이 있는 벌, 나중에 고친 벌의 차례. */
  private owner(s: Session, mark: string): string | null {
    const found = [...s.pages].filter(([, { head }]) => head.marks.includes(mark));
    found.sort(([a, x], [b, y]) => Number(b === s.outfit) - Number(a === s.outfit) || Number(y.head.drawn.length > 0) - Number(x.head.drawn.length > 0) || time(y.head.at) - time(x.head.at));
    return found[0]?.[0] ?? null;
  }
  /** 있는 벌을 올린다. 푸는 동안은 지금 모습(숨쉬기는 켜 둔 대로)이다. restyle: 예시 그대로인 동작을 이 옷으로 다시 만든다. then: 올린 바로 뒤에. */
  private async show(s: Session, id: string, restyle: OfficeArt | null = null, then?: () => void): Promise<void> {
    const turn = ++s.turn, page = s.pages.get(id)!;
    s.outfit = id;
    s.busy = true;
    let doc = s.last?.id === id ? s.last.doc : null;
    if (!doc) {
      const [stand, ...rest] = officeFreshSlots();
      this.store.load([{ ...stand, enabled: this.store.getState().slots[0].enabled }, ...rest], s.error);
      this.how.wear.loadHeads({});
      this.tell();
      try { doc = await readOfficeActsDoc(page.text); } catch { /* 아래에서 */ }
      if (this.s !== s || turn !== s.turn) return;
    }
    if (!doc) {
      this.unreadable(s, id, page.text);
      this.blank(s);
      return;
    }
    s.last = null;
    s.doc = doc;
    this.store.load(restyle ? officeRestyled(doc.slots, restyle) : doc.slots, s.error);
    this.how.wear.loadHeads(doc.heads);
    this.ready(s, then);
  }
  /** 아직 적지 않은 새 벌을 올린다(처음 고칠 때 적힌다). */
  private fresh(s: Session, doc: OfficeActsDoc, id: string): void {
    s.outfit = id;
    s.doc = doc;
    this.store.load(doc.slots, s.error);
    this.how.wear.loadHeads(doc.heads);
    this.ready(s);
  }
  private ready(s: Session, then?: () => void): void {
    s.busy = false;
    then?.();
    this.tell();
    while (this.s === s && !s.busy && s.waiting.length) s.waiting.shift()!();
    if (this.s === s && !s.busy && s.dirtyNow) this.soon(s);
  }
  /** 지금 할 수 있으면 지금, 벌을 푸는 중이면 푼 뒤에 차례로. */
  private run(work: (s: Session) => void): void {
    const s = this.s;
    if (!s) return;
    if (s.busy) s.waiting.push(() => work(s)); else work(s);
  }

  // ─── 적기 ───

  /** officeAnimation 이 부른다: 고쳤다. */
  edited(): void {
    const s = this.s;
    if (!s || s.busy) return;
    s.dirty = true;
    this.soon(s);
  }
  private soon(s: Session): void { if (s.timer === null) s.timer = this.how.later(() => { s.timer = null; this.save(s); }, SAVE_MS); }
  /** officeWear 가 부른다: 표정 · 쓰는 것의 그림(doc)이나 지금 고른 것(now), 지금 옷의 머리 상자(heads)를 고쳤다. */
  wore(what: 'doc' | 'now' | 'heads'): void {
    const s = this.s;
    if (!s || (what === 'heads' && s.busy)) return;
    if (what === 'doc') s.dirtyWear = true;
    else if (what === 'now') s.dirtyNow = true;
    else { s.doc.heads = this.how.wear.getState().heads; s.dirty = true; }
    this.soon(s);
  }
  /** 남은 것을 지금 적기 시작한다. 앞의 쓰기가 실패한 채면 false. 끝난 때는 settled 가 안다. */
  flush(): boolean {
    const s = this.s;
    if (!s) return true;
    this.save(s);
    const failed = !!s.error;
    this.pump(s);
    return !failed;
  }
  /** 적는 일이 모두 끝날 때까지(실패해도 끝난다). 앱을 끄거나 창을 닫기 전에. */
  async settled(): Promise<void> {
    const s = this.s;
    this.flush();
    while (s?.writing) await s.writing;
  }
  private plain(s: Session): boolean { return !officeHasHeads(s.doc.heads) && officeActsDrawn({ ...s.doc, slots: this.store.getState().slots }).length === 0; }
  private save(s: Session): void {
    if (s.timer !== null) { this.how.cancel(s.timer); s.timer = null; }
    if (this.s !== s) return;
    if (s.dirtyWear) {
      s.dirtyWear = false;
      s.wear = writeOfficeWearDoc({ ...this.how.wear.getState().doc, at: this.how.now() });
      s.unread.delete(OFFICE_ACTS_WEAR);
      this.write(s, OFFICE_ACTS_WEAR, s.wear);
      this.onSaved?.(OFFICE_ACTS_WEAR);
    }
    if (s.busy) return;
    if (s.dirty) this.saveOutfit(s);
    if (s.dirtyNow) this.saveNow(s);
  }
  /** 지금 짓고 쓴 것을 look 에 적는다. look 은 벌을 가리키므로, 벌이 하나도 없는 사람이면 빈 벌부터 적는다. */
  private saveNow(s: Session): void {
    s.dirtyNow = false;
    const { now } = this.how.wear.getState();
    if (s.look?.outfit === s.outfit && s.look.wear && officeWearText(s.look.wear) === officeWearText(now)) return;
    if (!s.pages.has(s.outfit)) { s.doc = { ...s.doc, at: this.how.now() }; this.put(s, s.outfit, s.doc); }
    this.dress(s, s.look?.outfit === s.outfit ? s.look.mark : officeArtMark(s.avatar()), false);
    this.tell();
  }
  /** look 을 새로 적는다. 표정 · 쓰는 것을 만든 적이 없는 사람의 글은 예전과 같다. */
  private dress(s: Session, mark: string, dressed = true): void {
    const { doc, now } = this.how.wear.getState(), wears = doc.faces.length > 0 || doc.gears.length > 0 || !!s.look?.wear;
    s.look = { at: this.how.now(), outfit: s.outfit, mark, ...(wears ? { wear: now } : {}) };
    this.write(s, OFFICE_ACTS_LOOK, writeOfficeActsLook(s.look));
    this.onSaved?.(OFFICE_ACTS_LOOK, dressed);
  }
  private saveOutfit(s: Session): void {
    s.dirty = false;
    // 아직 그린 것이 없던 벌에 처음 그렸으면, 색 맞추기의 기준은 그 그림을 그릴 때의 모습이다.
    if (!s.pages.get(s.outfit)?.head.drawn.length) s.doc.base = officeArtCopy(officeArtShown(s.avatar()));
    s.doc = { ...s.doc, at: this.how.now(), slots: this.store.getState().slots };
    this.put(s, s.outfit, s.doc);
    this.wearing(s);
    this.tell();
  }
  /** 벌 하나를 적는다. */
  private put(s: Session, id: string, doc: OfficeActsDoc): void {
    const text = writeOfficeActsDoc(doc);
    this.write(s, id, text);
    this.onSaved?.(id);
  }
  private write(s: Session, piece: string, text: string | null): void {
    if (isOfficeOutfitPiece(piece)) { if (text === null) s.pages.delete(piece); else this.take(s, piece, text); }
    s.queue.set(piece, text);
    this.pump(s);
  }
  /** '지금 입은 벌'의 기록을 지금 그림의 표식과 함께 적는다. 달라진 것이 없으면 적지 않는다. */
  private wearing(s: Session): void {
    if (!s.pages.has(s.outfit) || s.look?.outfit === s.outfit) return;
    this.dress(s, officeArtMark(s.avatar()));
  }
  private pump(s: Session): void {
    if (s.writing || !s.queue.size) return;
    s.writing = (async () => {
      let failed = false;
      while (s.queue.size && !failed) {
        const [piece, text] = s.queue.entries().next().value!;
        s.queue.delete(piece);
        try {
          // 깨진 파일 위에 적을 때는 그 파일을 먼저 옮겨 둔다(지우기 = `.kept-…` 로 옮기기 — electron/officeActsFiles.ts).
          if (s.broken.has(piece) && text !== null) await s.files.put(piece, null);
          s.broken.delete(piece);
          await s.files.put(piece, text);
        } catch {
          if (!s.queue.has(piece)) s.queue.set(piece, text);
          failed = true;
        }
      }
      s.writing = null;
      this.fail(s, failed ? OFFICE_ACTS_WRITE_ERROR : '');
    })();
  }
  private fail(s: Session, error: string): void {
    if (!error && s.error !== OFFICE_ACTS_WRITE_ERROR) return;
    s.error = error;
    if (this.s === s) this.store.setError(error);
  }

  // ─── 옷 ───

  /** 지금 벌을 떠난다: 고친 것을 적고, 되돌리면 바로 다시 올리게 들고 있는다. */
  private leave(s: Session): void {
    this.save(s);
    s.last = s.pages.has(s.outfit) ? { id: s.outfit, doc: { ...s.doc, slots: this.store.getState().slots } } : null;
  }
  /** 이 그림도 지금 벌이 쓰는 옷이다. 그린 것이 없는 벌은 늘 그 옷 하나만 적는다. 다른 벌의 옷이면 그대로 둔다. */
  private mark(s: Session, mark: string): void {
    const { marks } = s.doc;
    if (marks.at(-1) === mark || (marks.includes(mark) && !this.plain(s))) return;
    const other = this.owner(s, mark);
    if (other && other !== s.outfit) return;
    s.doc.marks = this.plain(s) ? [mark] : [...marks, mark].slice(-MARKS_MAX);
    // 아직 한 번도 적지 않은 벌은 표식만으로 적지 않는다.
    if (s.pages.has(s.outfit)) s.dirty = true;
  }
  /** 다른 옷으로(입기 · 기본 캐릭터로 · 그 일을 되돌리기). before: 갈아입기 전의 모습. 그림판의 그림을 바꾸기 전에 불러도 된다. */
  wear(next: OfficeArt, before: OfficeArt | null = null, name = ''): void {
    const mark = officeArtMark(next), art = officeArtCopy(officeArtShown(next)), was = before && officeArtMark(before);
    this.run((s) => {
      if (was && was !== mark) this.mark(s, was);
      const plain = this.plain(s), found = s.doc.marks.includes(mark) ? s.outfit : this.owner(s, mark);
      if (found && found !== s.outfit) {
        this.leave(s);
        void this.show(s, found, art);
        this.looked(s, mark);
        return;
      }
      if (!found && !plain) {
        // 그린 것이 없는 벌이 이미 있으면 그것을 이 옷으로 옮겨 쓴다.
        const slots = officeRestyled(this.store.getState().slots, art, true), spare = [...s.pages].find(([id, { head }]) => id !== s.outfit && !head.drawn.length && !head.heads)?.[0];
        this.leave(s);
        if (spare) void this.show(s, spare, art, () => { s.doc.marks = [mark]; s.doc.name = name; s.dirty = true; this.save(s); });
        else {
          this.fresh(s, officeActsDoc(art, slots, [mark], name), this.how.id());
          s.dirty = true;
          this.save(s);
        }
        this.looked(s, mark);
        return;
      }
      // 같은 벌: 그린 것이 없으면 새 옷의 벌이 된다. 예시 그대로인 동작은 새 옷으로 다시 만든다.
      if (plain) { this.mark(s, mark); s.doc.name = name || s.doc.name; }
      const slots = this.store.getState().slots;
      this.store.assign(new Map(officeRestyled(slots, art).map((slot, index) => [index, slot] as const)));
      if (s.dirty) this.save(s);
      this.looked(s, mark);
    });
  }
  /** 이 그림의 옷에 직접 그린 행동들(그 옷의 벌이 없으면 빈 목록). */
  drawnFor(avatar: OfficeArt): readonly string[] {
    const s = this.s, id = s && this.owner(s, officeArtMark(avatar));
    if (!s || !id) return [];
    return id === s.outfit && !s.busy ? officeActsDrawn({ ...s.doc, slots: this.store.getState().slots }) : s.pages.get(id)!.head.drawn;
  }
  /** 갈아입은 그림의 표식을 '지금 입은 벌'에 적는다(동료는 그 그림이 온 때부터 새 벌을 쓴다). */
  private looked(s: Session, mark: string): void {
    if (!s.pages.has(s.outfit) || (s.look?.outfit === s.outfit && s.look.mark === mark)) return;
    this.dress(s, mark);
    this.tell();
  }
  /** 지금 모습이 자동 보관됐다(밑그림을 덮기 전처럼): 나중에 다시 입어도 이 벌이다. */
  kept(avatar: OfficeArt): void {
    const mark = officeArtMark(avatar);
    this.run((s) => { this.mark(s, mark); if (s.dirty) this.save(s); });
  }
  /**
   * 지금 모습을 새 이름으로 옷장에 넣었다. closet: 옷장의 다른 옷들. 옷장에 있는 옷을 입고 고친 것이면 새 옷이므로 지금 액팅을 색까지 맞춰 복사한
   * 새 벌로 옮긴다(원래 벌은 그대로다). 새 벌을 만들었으면 done 에 true.
   */
  added(avatar: OfficeArt, name: string, closet: readonly OfficeArt[] = [], done: (copied: boolean) => void = () => undefined): void {
    const mark = officeArtMark(avatar), art = officeArtCopy(officeArtShown(avatar)), others = new Set(closet.map(officeArtMark));
    this.run((s) => {
      const known = s.doc.marks.includes(mark), shared = !this.plain(s) && s.doc.marks.some((one) => one !== mark && others.has(one));
      if (others.has(mark) || !shared) {
        this.mark(s, mark);
        if (!known || !s.doc.name) { s.doc.name = name; if (s.pages.has(s.outfit)) s.dirty = true; }
        if (s.dirty) this.save(s);
        this.tell();
        done(false);
        return;
      }
      const { slots } = this.store.getState(), from = s.doc.base;
      if (known) { s.doc.marks = s.doc.marks.filter((one) => one !== mark); s.dirty = true; }
      this.leave(s);
      const { others: more, rests, parts, rest, heads } = s.doc;
      const copy = { ...officeActsDoc(art, officeRestyled(from ? recolored(slots, from, art) : slots, art), [mark], name), others: more, rests, parts, rest, heads };
      this.fresh(s, copy, this.how.id());
      s.dirty = true;
      this.save(s);
      this.looked(s, mark);
      done(true);
    });
  }
  /** 내 캐릭터 그림이 바뀌었다(그림판의 되돌리기 · 다른 PC 에서 온 그림): 다른 벌의 옷이면 그 벌로 바꾼다. 점을 고친 것이면 아무 일도 없다. */
  seen(): void {
    this.run((s) => {
      const mark = officeArtMark(s.avatar());
      if (s.doc.marks.includes(mark)) return;
      const id = s.look?.mark === mark && s.pages.has(s.look.outfit) ? s.look.outfit : this.owner(s, mark);
      if (!id || id === s.outfit) return;
      this.leave(s);
      void this.show(s, id, officeArtCopy(officeArtShown(s.avatar())));
      this.looked(s, mark);
    });
  }
  /** 이름만 바꾼다(옷장의 이름을 바꿨을 때). */
  renamed(avatar: OfficeArt, name: string): void {
    const mark = officeArtMark(avatar);
    this.run((s) => {
      const id = this.owner(s, mark);
      if (!id) return;
      if (id === s.outfit) { s.doc.name = name; s.dirty = true; this.save(s); return; }
      const page = s.pages.get(id)!;
      try { this.write(s, id, JSON.stringify({ ...JSON.parse(page.text), name })); this.onSaved?.(id); this.tell(); } catch { /* 이름은 꾸밈이다 */ }
    });
  }
  /** 쓰는 옷이 없는 벌을 지운다. 지금 입은 벌은 지우지 않는다. */
  drop(id: string): boolean {
    const s = this.s;
    if (!s || s.busy || id === s.outfit || !s.pages.has(id)) return false;
    if (s.last?.id === id) s.last = null;
    this.write(s, id, null);
    this.onDropped?.(id);
    this.onSaved?.(id);
    this.tell();
    return true;
  }
  /** 다른 벌을 풀어 본다(색 맞춰 가져오기). 지금 벌이면 지금 그대로. 읽지 못하면 null. */
  async peek(id: string): Promise<OfficeActsDoc | null> {
    const s = this.s, page = s?.pages.get(id);
    if (s && id === s.outfit) return { ...s.doc, slots: this.store.getState().slots };
    try { return page ? await readOfficeActsDoc(page.text) : null; } catch { return null; }
  }
  /** 지금 벌의 색 맞추기의 기준(이 액팅을 그릴 때의 모습)과 그것을 지금 모습으로 바꾸기. */
  base(): OfficeArt | null { return this.s?.doc.base ?? null; }
  rebase(base: OfficeArt): void { this.run((s) => { s.doc.base = officeArtCopy(officeArtShown(base)); s.dirty = true; this.save(s); }); }

  // ─── 계정 맞추기(domain/officeActsSync.ts) ───

  /** 지금 이 PC 의 조각들(고치던 것도 적은 뒤의 글). 아직 읽지 못했으면 null. */
  pieces(): Record<string, string> | null {
    const s = this.s;
    if (!s || s.busy) return null;
    this.save(s);
    return { ...Object.fromEntries([...s.pages].map(([id, { text }]) => [id, text])), ...(s.wear ? { [OFFICE_ACTS_WEAR]: s.wear } : {}), ...(s.look ? { [OFFICE_ACTS_LOOK]: writeOfficeActsLook(s.look) } : {}) };
  }
  /** 이 앱이 읽지 못해 그대로 둔 조각들: 없는 것이 아니다. 깨진 것(broken)은 계정의 것으로 채울 수 있다(adopt). */
  unread(): ReadonlyMap<string, 'newer' | 'broken'> { return this.s?.unread ?? new Map(); }
  /** 서버의 것을 받아 적는다(null 이면 지운다). was: 맞추기가 견주어 본 이 PC 의 글 — 그사이 고쳤으면 받지 않는다(false). */
  adopt(piece: string, text: string | null, was: string | null): boolean {
    const s = this.s;
    if (!s || s.busy) return false;
    if ((this.pieces()?.[piece] ?? null) !== was) return false;
    if (piece === OFFICE_ACTS_LOOK) {
      const look = readOfficeActsLook(text);
      if (!look) return false;
      // 표정 · 쓰는 것을 모르는 옛 앱이 다시 쓴 것이면 이 PC 의 것을 지킨다.
      s.look = { ...look, ...(!look.wear && s.look?.wear ? { wear: s.look.wear } : {}) };
      this.how.wear.loadNow(s.look.wear ?? OFFICE_BARE);
      this.write(s, piece, writeOfficeActsLook(s.look));
    } else if (piece === OFFICE_ACTS_WEAR) {
      let doc: OfficeWearDoc | null = null;
      try { doc = text === null ? null : readOfficeWearDoc(text); } catch { return false; }
      s.wear = text;
      s.unread.delete(piece);
      this.write(s, piece, text);
      this.how.wear.load({ doc, now: this.how.wear.getState().now });
      this.tell();
      return true;
    } else {
      if (text !== null && !readOfficeActsHead(text)) return false;
      if (s.last?.id === piece) s.last = null;
      this.write(s, piece, text);
    }
    // 입고 있는 벌의 글이 바뀌었으면 다시 올리고, 다른 PC 에서 옷을 갈아입었거나 아직 적지 않은 빈 벌이면 '지금 입은 벌'로 바꾼다.
    const look = s.look && s.look.outfit !== s.outfit && s.pages.has(s.look.outfit) ? s.look.outfit : null;
    if (piece === s.outfit) { if (s.pages.has(piece)) void this.show(s, piece); else this.blank(s); }
    else if (look && (piece === OFFICE_ACTS_LOOK || !s.pages.has(s.outfit))) { this.leave(s); void this.show(s, look); }
    else this.tell();
    return true;
  }
  /** 두 PC 에서 다르게 그렸을 때 쓰지 않게 된 쪽을 '쓰는 옷이 없는 벌'로 남긴다. 그린 것이 없으면 남기지 않는다. */
  aside(text: string): void {
    const s = this.s, head = readOfficeActsHead(text);
    if (!s || !head?.drawn.length || (s.brought?.synced && s.brought.at === head.at)) return;
    this.write(s, this.how.id(), JSON.stringify({ ...JSON.parse(text), marks: [], name: `${head.name || '이름 없는 옷'} (다른 PC와 겹친 것)`.slice(0, 60) }));
    this.tell();
  }
}

/** 이 옷에서 그린 칸 줄들을 다른 옷의 색으로(pick: 사람이 고른 짝). */
export function recolored(slots: readonly OfficeAnimationSlot[], from: OfficeArt, to: OfficeArt, pick?: ReadonlyMap<string, string>): OfficeAnimationSlot[] {
  return recolorOfficeSlots(slots, officeColorPlan(officeColorsOf(officeSlotPictures(slots)), from, to, pick));
}

/** 내 캐릭터의 액팅 보관(officeAnimation 이 고친 것을 여기에 알린다). */
export const officeActs = new OfficeActsBook(officeAnimation, { wear: officeWear });
