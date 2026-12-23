/**
 * 동료들의 액팅(v1.187.0)과 표정 · 쓰는 것(v1.191.0): 지금 입은 벌의 문서와 표정 · 쓰는 것의 그림을 계정에서 받아 그릴 때 내준다. 서버 글은 DEVLOG/migrations/2026-12-24-office-acts.sql 이다.
 *
 * - 사무실을 열면 이 PC 에 남겨 둔 것(electron/officeActsSeen.ts)으로 먼저 보이고, 서버에는 가진 번호를 함께 물어 달라진 것만 받는다.
 * - 같이 있는 사람이 새 번호를 알리면(실시간 k:'m' 의 n) 그 사람 것만 다시 읽는다. 여럿이 한꺼번에 알리면 모아서 한 번에 묻는다.
 * - **그리기는 이것을 기다리지 않는다**: 없거나 늦거나 읽을 수 없으면 그 사람만 지금 모습(null)이다. 문서는 그 사람을 처음 그릴 때 푼다(나누어 푼다).
 * - 옷을 갈아입은 사람: 새 벌은 그 옷의 그림이 온 때(look.mark)부터 쓴다 — 옛 옷에 새 옷의 동작이 걸치지 않게. 10초가 지나면 그냥 쓴다.
 */
import { OFFICE_ACTS_ASK, OFFICE_ACTS_LOOK, OFFICE_ACTS_WEAR, readOfficeActsLook } from '../../../shared/officeActs.ts';
import type { OfficeActsAnswer, OfficeActsAsk, OfficeActsHave, OfficeActsLook, OfficeActsPage } from '../../../shared/officeActs.ts';
import type { OfficeAnswer } from '../../../shared/officeTogether.ts';
import { officeArtMark, readOfficeActsDoc } from './officeActsDoc.ts';
import { OfficeAnimationStore } from './officeAnimation.ts';
import type { OfficeHeads } from './officeHead.ts';
import { OFFICE_BARE } from './officeLook.ts';
import type { OfficeWorn } from './officeLook.ts';
import type { OfficeArt } from './officeSprite.ts';
import { readOfficeWearDoc } from './officeWearDoc.ts';
import type { OfficeWearDoc } from './officeWearDoc.ts';

export interface OfficeActsPeersApi {
  /** 앞서 받아 이 PC 에 남긴 것(명단에 없는 사람의 것은 이때 치운다). */
  seen(ids: string[]): Promise<Record<string, OfficeActsPage>>;
  read(ask: OfficeActsAsk): Promise<OfficeAnswer<OfficeActsAnswer>>;
}
export interface OfficeActsPeersOptions {
  now?: () => number;
  later?: (work: () => void, ms: number) => unknown; cancel?: (timer: unknown) => void;
}
/** 지금 쓰는(또는 푸는 중인) 문서. key 는 조각과 번호, animation 이 null 이면 아직 푸는 중이거나 읽을 수 없는 문서다. */
interface Shown { piece: string; key: string; animation: OfficeAnimationStore | null; heads: OfficeHeads; done: boolean }
const NO_HEADS: OfficeHeads = {};
interface Peer {
  have: OfficeActsHave; texts: Map<string, string>; look: OfficeActsLook | null;
  /** 지금 입은 벌이 바뀐 것을 안 때. */
  since: number;
  now: Shown | null; next: Shown | null;
  avatar: OfficeArt | null; mark: string;
  /** 표정 · 쓰는 것의 글을 푼 것(풀 수 없으면 null)과, 마지막으로 내준 것. */
  wear: { text: string; doc: OfficeWearDoc | null } | null; worn: OfficeWorn | null;
}
/** 알림을 모으는 시간 · 새 옷의 그림을 기다리는 시간 · 닿지 못했을 때 다시 묻는 간격(되풀이되면 배로 늘려 STALE_MS 까지) · 다시 보일 때 모두를 다시 묻는 간격(ms). */
const GATHER_MS = 400, ART_MS = 10_000, AGAIN_MS = 60_000, STALE_MS = 600_000, ROUNDS = 12;

export class OfficeActsPeers {
  private readonly peers = new Map<string, Peer>();
  private members: ReadonlySet<string> = new Set();
  private api: OfficeActsPeersApi | null = null;
  private readonly wanted = new Set<string>();
  private timer: unknown = null;
  private reading = false;
  private rounds = 0;
  private fails = 0;
  private readAt = -Infinity;
  private readonly listeners = new Set<() => void>();
  private readonly how: Required<OfficeActsPeersOptions>;

  constructor(options: OfficeActsPeersOptions = {}) {
    this.how = { now: Date.now, later: (work, ms) => setTimeout(work, ms), cancel: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>), ...options };
  }

  /** 그릴 것이 달라질 수 있다(무대가 듣고 한 장 그린다). */
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  /** 알릴 때마다 하나씩 는다(화면이 다시 지을 때를 안다). */
  readonly getRev = () => this.rev;
  private rev = 0;
  private tell() { this.rev++; for (const listener of [...this.listeners]) listener(); }

  /** 서버와 이어졌다(null 이면 끊겼다 — 받아 둔 것도 내려놓는다. 다음에 열 때 이 PC 에 남긴 것부터 다시 보인다). */
  attach(api: OfficeActsPeersApi | null): void {
    if (this.timer !== null) this.how.cancel(this.timer);
    this.timer = null;
    this.api = api;
    this.reading = false;
    this.fails = 0;
    this.wanted.clear();
    this.peers.clear();
    const ids = [...this.members];
    this.members = new Set();
    this.people(ids);
    this.tell();
  }
  /** 사무실에 들어올 수 있는 동료들(나를 뺀다). 빠진 사람의 것은 치우고, 처음 보는 사람의 것은 받는다. */
  people(ids: readonly string[]): void {
    const { api, members } = this, fresh = ids.filter((id) => !members.has(id));
    this.members = new Set(ids);
    for (const id of [...this.peers.keys()]) if (!this.members.has(id)) this.peers.delete(id);
    if (!api || !fresh.length) return;
    void api.seen([...ids]).catch(() => ({} as Record<string, OfficeActsPage>)).then((pages) => {
      if (this.api !== api) return;
      for (const id of fresh) if (pages[id] && this.members.has(id) && !this.peers.has(id)) this.take(id, pages[id], true);
      this.tell();
      this.ask(fresh, 0);
    });
  }
  /** 오래 가려져 있다가 다시 보인다: 그사이 앱만 켜 둔 사람이 바꾼 것을 받는다(같이 있는 사람은 저마다 알린다). */
  refresh(): void { if (this.how.now() - this.readAt > STALE_MS) this.ask([...this.members], 0); }
  /** 같이 있는 사람이 알린 번호. 가진 것과 다를 때만 다시 읽는다. */
  heard(id: string, numbers: OfficeActsHave): void {
    const have = this.peers.get(id)?.have ?? {};
    if (this.members.has(id) && Object.entries(numbers).some(([piece, version]) => have[piece] !== version)) this.ask([id], GATHER_MS);
  }

  private ask(ids: readonly string[], wait: number): void {
    if (!this.api) return;
    for (const id of ids) this.wanted.add(id);
    if (this.timer !== null || this.reading || !this.wanted.size) return;
    this.timer = this.how.later(() => { this.timer = null; void this.read(); }, wait);
  }
  private async read(): Promise<void> {
    const { api } = this, all = [...this.wanted].filter((id) => this.members.has(id)), ids = all.slice(0, OFFICE_ACTS_ASK), rest = all.slice(OFFICE_ACTS_ASK);
    this.wanted.clear();
    if (!api || !ids.length) return;
    this.reading = true;
    const answer = await api.read({ mine: null, others: Object.fromEntries(ids.map((id) => [id, this.peers.get(id)?.have ?? {}])) }).catch(() => null);
    if (this.api !== api) return;
    this.reading = false;
    if (!answer?.ok) {
      // 서버 글이 없거나 들어올 수 없으면 묻기를 그만둔다(옛 묶음으로 보인다). 그 밖에는 조금 뒤에 다시 묻는다.
      if (answer?.why !== 'not-ready' && answer?.why !== 'denied' && answer?.why !== 'sign-in') this.ask(all, Math.min(AGAIN_MS * 2 ** this.fails++, STALE_MS));
      return;
    }
    this.fails = 0;
    if (ids.length === this.members.size) this.readAt = this.how.now();
    const more: string[] = [];
    let got = 0;
    for (const id of ids) {
      const page = answer.value.others[id];
      if (!page) { this.peers.delete(id); continue; }
      got += Object.keys(page.changed).length;
      this.take(id, page, false);
      const { have } = this.peers.get(id)!;
      if (Object.entries(page.now).some(([piece, version]) => have[piece] !== version)) more.push(id);
    }
    this.tell();
    // 한 번에 다 오지 못한 본문은 이어 받는다. 받은 것이 하나도 없으면(이 앱이 풀지 못하는 글) 더 묻지 않는다.
    this.rounds = more.length && got ? this.rounds + 1 : 0;
    this.ask([...rest, ...(got && this.rounds < ROUNDS ? more : [])], 0);
  }
  /** 받은 것을 적는다. first: 처음 보는 사람(이 PC 에 남긴 것) — 새 옷의 그림을 기다리지 않는다. */
  private take(id: string, page: OfficeActsPage, first: boolean): void {
    let peer = this.peers.get(id);
    if (!peer) { first = true; this.peers.set(id, peer = { have: {}, texts: new Map(), look: null, since: -Infinity, now: null, next: null, avatar: null, mark: '', wear: null, worn: null }); }
    for (const piece of Object.keys(peer.have)) if (page.now[piece] === undefined) { delete peer.have[piece]; peer.texts.delete(piece); }
    for (const [piece, { version, text }] of Object.entries(page.changed)) {
      peer.have[piece] = version;
      if (piece === OFFICE_ACTS_LOOK) {
        const look = readOfficeActsLook(text);
        if (!first && look?.outfit !== peer.look?.outfit) peer.since = this.how.now();
        peer.look = look;
      } else if (text === null) peer.texts.delete(piece); else peer.texts.set(piece, text);
    }
  }

  /** 이 사람의 동작(없으면 null). avatar 는 지금 화면에 선 그 사람의 그림이다. 한 장마다 불러도 된다. */
  of(id: string, avatar: OfficeArt): OfficeAnimationStore | null { return this.shown(id, avatar)?.animation ?? null; }
  /** 이 사람의 표정과 쓰는 것(만든 것이 없으면 null). now 는 계정에 적힌 것이다 — 같이 있는 사람이면 실시간으로 온 것이 먼저다(render/BaeMotion.ts). */
  worn(id: string, avatar: OfficeArt): OfficeWorn | null {
    const peer = this.peers.get(id), text = peer?.texts.get(OFFICE_ACTS_WEAR);
    if (!peer || !text) return null;
    if (peer.wear?.text !== text) { let doc: OfficeWearDoc | null = null; try { doc = readOfficeWearDoc(text); } catch { /* 더 새 앱의 것이거나 깨졌다: 그 사람만 표정 · 모자 없이 보인다 */ } peer.wear = { text, doc }; }
    const { doc } = peer.wear, now = peer.look?.wear ?? OFFICE_BARE, heads = this.shown(id, avatar)?.heads ?? NO_HEADS, last = peer.worn;
    if (!doc) return null;
    return last?.doc === doc && last.now === now && last.heads === heads ? last : (peer.worn = { doc, now, heads });
  }
  private shown(id: string, avatar: OfficeArt): Shown | null {
    const peer = this.peers.get(id);
    if (!peer) return null;
    const { look } = peer, text = look && peer.texts.get(look.outfit);
    if (!look || !text) return null;
    const key = `${look.outfit}:${peer.have[look.outfit]}`;
    if (peer.now?.key === key) return peer.now;
    const other = !!peer.now && peer.now.piece !== look.outfit;
    if (other && this.how.now() - peer.since < ART_MS) {
      if (peer.avatar !== avatar) { peer.avatar = avatar; peer.mark = officeArtMark(avatar); }
      if (peer.mark !== look.mark) return peer.now;
    }
    if (peer.next?.key !== key) this.open(peer, look.outfit, key, text);
    if (peer.next!.done) { peer.now = peer.next; peer.next = null; return peer.now; }
    // 푸는 동안: 같은 옷을 고친 것이면 앞의 것 그대로, 다른 옷이면 지금 모습.
    return other ? null : peer.now;
  }
  private open(peer: Peer, piece: string, key: string, text: string): void {
    const next: Shown = { piece, key, animation: null, heads: NO_HEADS, done: false };
    peer.next = next;
    // 읽을 수 없는 문서(더 새 앱 · 깨진 글)면 animation 이 null 인 채로 끝난다: 그 사람만 지금 모습이고, 새 번호가 오면 다시 본다.
    void readOfficeActsDoc(text).then(({ slots, heads }) => { next.animation = new OfficeAnimationStore(slots); next.heads = heads; }, () => undefined).then(() => {
      next.done = true;
      if (peer.next === next) this.tell();
    });
  }
}

/** 사무실이 쓰는 하나(ui/useOfficeActs.ts 가 잇고, render/officePeople.ts 가 그릴 때 묻는다). */
export const officeActsPeers = new OfficeActsPeers();
