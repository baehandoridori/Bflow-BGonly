/**
 * 사무실 '같이 있기'(2단계)의 메인 쪽: 채널 등록 · 출입의 기억 · 요청 문. 서버와 말하는 일은 officeServerStore.ts 가 한다.
 *
 * 모든 채널의 차례는 같다: 요청한 화면의 epoch 가 지금 세션과 같은가 → (누구의 것인지 말하는 채널이면) as 가 지금 세션의 계정과 같은가 →
 * 부르기 → 끝난 뒤에도 같은 세션인가. 하나라도 어긋나면 서버에 가지 않거나 답을 버린다. as 는 '누구인가'의 주장이 아니라 **어긋나면 버리는
 * 표**다 — 누구인지는 늘 메인의 세션이 정한다.
 *
 * 던지지 않고 OfficeAnswer 로 답한다. 빈 message 는 '화면에 보일 것이 없는 실패'다. 토큰과 방 이름은 어느 답에도 실리지 않고 로그에도 남지 않는다.
 */
import { ipcMain } from 'electron';
import { readOfficeActsAsk, type OfficeActsAnswer, type OfficeActsPage } from '../src/shared/officeActs';
import { officeKoreanDay } from '../src/shared/officeLive';
import { OFFICE_ACCESS_CLOSED, type OfficeAccess, type OfficeAccessAnswer, type OfficeAnswer, type OfficeSyncAnswer } from '../src/shared/officeTogether';
import { officeActsUnpackPage } from './officeActsPacked';
import type { OfficeActsSeenStore } from './officeActsSeen';
import {
  OFFICE_SERVER_SAYS, OFFICE_SYNC_LANE, createOfficeServerStore, isOfficeNo, officeNo,
  type OfficeAsker, type OfficeNo, type OfficeServerRpcClient, type OfficeServerSessionResolver,
} from './officeServerStore';

/** 어느 로그인의 것인가. 계정이 바뀔 때마다 epoch 가 오른다(sessionManager.ts). */
interface OfficeSessionMark { userId: string; epoch: number }
const sameMark = (a: OfficeSessionMark | null, b: OfficeSessionMark | null): boolean => a !== null && b !== null && a.userId === b.userId && a.epoch === b.epoch;
/** 메인만 보는 지금의 출입: 누구이고 무엇을 볼 수 있고 어느 방인가. 방 이름이 들어 있다 — 화면으로 보내지 않는다. */
export type OfficeRoomNow = OfficeSessionMark & { access: OfficeAccess; room: string };

export const OFFICE_SERVER_HELD = {
  session: '로그인 세션이 변경되었습니다. 화면을 다시 열어 주세요.',
  dev: '개발용 앱에서는 함께 보는 사무실에 저장하지 않아요.',
  minute: '요청이 잠깐 몰렸어요. 조금 뒤에 다시 해 주세요.',
  day: '오늘 서버에서 읽을 수 있는 만큼을 다 읽었어요. 내일 다시 이어져요.',
} as const;

// ─── 요청 문 ───

/**
 * 이 PC 의 사무실 요청의 한도. 고장 난 반복이 서버를 두드리는 것을 막는 마지막 문이다 — 평소에는 닿지 않는다.
 * scene 은 이미 연 배치와 책상을 다시 읽는 일(OFFICE_SYNC_LANE.again)이 스스로 멈추는 수다: 가장 잦은 것이 이것이라, 먼저 멈춰 채팅 읽기의 몫을 남긴다.
 * 받아 둔 배치가 없는 첫 읽기는 day 까지 둔다 — 여기서 막으면 손님의 사무실이 그날은 열리지 않아, 남긴 몫도 쓸 수 없다.
 */
export const OFFICE_REQUESTS = { minute: 40, day: 3000, scene: 2400 } as const;
export interface OfficeRequestDay { day: string; requests: number }

/**
 * 분당 40 · 하루 3,000(한국 날짜). 앱이 스스로 읽는 것(auto)이 분당을 넘으면 줄(lane)마다 마지막 하나만 기다렸다가 문이 열릴 때 한 번 나가고,
 * 하루를 넘으면 그날은 멈춘다(이미 연 배치를 다시 읽는 일은 2,400 에서 먼저). 사람이 한 일(person)은 기다리게 하지 않고 바로 답한다(분당만 걸린다). must 는 세기만 하고 막지 않는다.
 * 하루의 수는 load · save 로 잇는다(officeUsageFile.ts). 잇지 않으면 이 실행 동안의 기억이다.
 */
export function createOfficeRequestGate(deps: { now?: () => number; load?: () => OfficeRequestDay | null; save?: (count: OfficeRequestDay) => void } = {}) {
  const now = deps.now ?? Date.now;
  // 마지막으로 안 하루의 수. 파일을 잇는 쪽이 던져도 이것으로 계속 돈다 — 그대로 던지면 문 앞에서 기다리던 읽기가 영영 풀리지 않는다.
  let memory: OfficeRequestDay | null = null;
  const load = () => { try { if (deps.load) memory = deps.load(); } catch { /* 안 수 그대로 */ } return memory; };
  const save = (count: OfficeRequestDay) => { memory = count; try { deps.save?.(count); } catch { /* 이 실행 동안은 기억으로 */ } };
  const waiting = new Map<string, (held: string | null) => void>();
  let sent: number[] = [], timer: ReturnType<typeof setTimeout> | null = null;

  const used = (day: string) => { const count = load(); return count?.day === day ? count.requests : 0; };
  const dayIsFull = (lane: string) => used(officeKoreanDay(now())) >= (lane === OFFICE_SYNC_LANE.again ? OFFICE_REQUESTS.scene : OFFICE_REQUESTS.day);
  function minuteIsFull(): boolean {
    const at = now();
    sent = sent.filter((then) => then <= at && at - then < 60_000); // 시계가 거꾸로 갔으면 앞날의 것은 버린다
    return sent.length >= OFFICE_REQUESTS.minute;
  }
  function pass(): null {
    const at = now(), day = officeKoreanDay(at);
    sent.push(at);
    save({ day, requests: used(day) + 1 });
    return null;
  }
  function arm(): void {
    if (timer === null && waiting.size > 0) timer = setTimeout(openUp, Math.max(1, sent[0] + 60_000 - now()));
  }
  function openUp(): void {
    timer = null;
    for (const [lane, open] of [...waiting]) {
      const full = dayIsFull(lane);
      if (!full && minuteIsFull()) break;
      waiting.delete(lane);
      open(full ? OFFICE_SERVER_HELD.day : pass());
    }
    arm();
  }
  return {
    async enter(who: OfficeAsker, lane: string): Promise<string | null> {
      if (who === 'must') return pass();
      if (who === 'person') return minuteIsFull() ? OFFICE_SERVER_HELD.minute : pass();
      if (dayIsFull(lane)) return OFFICE_SERVER_HELD.day;
      if (!minuteIsFull()) return pass();
      return new Promise((open) => {
        waiting.get(lane)?.(''); // 앞서 기다리던 것은 새것이 대신한다
        waiting.set(lane, open);
        arm();
      });
    },
  };
}

// ─── 출입의 기억 ───

/** 신호를 모으는 시간(1~3초 흩는다 — 모든 PC 가 한꺼번에 묻지 않게)과, 신호 때문에 묻는 양(연달아 8번, 그 뒤 2분에 한 번). */
export const OFFICE_ACCESS_SIGNAL = { after: 1000, spread: 2000, burst: 8, refill: 120_000 } as const;

/**
 * '내가 사무실을 볼 수 있나'의 마지막 답을 쥔다. 화면이 물으면 서버에 가지 않고 이것으로 답하고, 서버가 신호를 보내면(또는 실시간이 다시
 * 붙으면) 한 번 다시 묻는다. 되풀이하는 타이머는 없다.
 *
 * 실패의 규칙은 하나다: **닿지 못했으면 '볼 수 있나'는 마지막 답 그대로, '같이 있기'(live)는 끔(offline 표와 함께).** 서버 글이 없거나 로그인이 끝났으면 닫힘이다.
 * 출입 함수뿐 아니라 다른 함수의 답에도 같다(note). 요청 문이 막은 것(held)으로는 알게 된 것이 없으므로 아무것도 바꾸지 않는다.
 */
export function createOfficeAccessKeeper(deps: {
  ask(userId: string, who: OfficeAsker): Promise<OfficeAnswer<OfficeAccessAnswer>>;
  /** 화면이 알고 있는 것과 달라졌을 때만 부른다. */
  send(access: OfficeAccess, mark: OfficeSessionMark): void;
  /**
   * 메인의 실시간 통로가 듣는다: 방 이름 · 같이 있기 · 명단 · 사람 가운데 하나라도 달라졌을 때마다. 닫혔으면 null(채널을 떠난다).
   * send 로는 알 수 없는 것이 있다 — 한 사람을 뺐다가 바로 다시 넣으면 명단은 처음과 같고 **방 이름만** 바뀌며, 화면은 그것을 모른다.
   */
  onRoomChange?(now: OfficeRoomNow | null): void;
  canSave?: boolean;
  now?: () => number;
  random?: () => number;
}) {
  const now = deps.now ?? Date.now, random = deps.random ?? Math.random, closed = JSON.stringify(OFFICE_ACCESS_CLOSED);
  /** 누구의 기억인가. 화면이 한 번도 묻지 않았으면 null — 신호가 와도 묻지 않는다. */
  let mark: OfficeSessionMark | null = null;
  /** 서버의 마지막 답. 없으면 failure 가 그 까닭이다(둘 다 없으면 아직 묻는 중). */
  let said: OfficeAccessAnswer | null = null, failure: OfficeNo | null = null;
  /** 지금 서버에 닿고 있나. 거짓이면 live 는 끔이다. */
  let reached = false;
  /** 화면이 알고 있는 것과, 실시간 통로가 알고 있는 것. */
  let shown = closed, joined = 'null';
  // 부른 차례. 늦게 온 옛 답이 새 답을 덮지 않게 한다.
  let turns = 0, saidAt = 0, reachedAt = 0;
  let flying: { mark: OfficeSessionMark; who: OfficeAsker; done: Promise<OfficeAnswer<OfficeAccessAnswer>> } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let tokens: number = OFFICE_ACCESS_SIGNAL.burst, refilledAt = now();

  function access(): OfficeAccess {
    if (!said?.allowed) return OFFICE_ACCESS_CLOSED;
    const { owner, live, version, savedAt, people } = said;
    return { allowed: true, owner, live: live && reached, canSave: deps.canSave === true, version, savedAt, people, ...(reached ? {} : { offline: true }) };
  }
  function current(): OfficeRoomNow | null {
    return mark && said?.allowed ? { ...mark, access: access(), room: said.room } : null;
  }
  function tell(): void {
    // 배치의 번호와 저장한 때는 채널과 상관없다 → 저장할 때마다 부르지 않게 견주는 것에서 뺀다.
    const here = current(), place = JSON.stringify(here && [here.userId, here.epoch, here.room, here.access.live, here.access.people]);
    if (place !== joined) { joined = place; deps.onRoomChange?.(here); }
    const next = access(), text = JSON.stringify(next);
    if (!mark || text === shown) return;
    shown = text;
    deps.send(next, mark);
  }
  function contact(ok: boolean, turn: number): void {
    if (turn >= reachedAt) { reachedAt = turn; reached = ok; }
  }
  function remember(answer: OfficeAccessAnswer, turn: number): void {
    contact(true, turn);
    if (turn >= saidAt) { saidAt = turn; said = answer; failure = null; }
  }
  function close(why: OfficeNo, turn: number): void {
    if (turn >= saidAt) { saidAt = turn; said = null; failure = why; }
  }
  /** 출입 함수의 답. */
  function take(answer: OfficeAnswer<OfficeAccessAnswer>, from: OfficeSessionMark, turn: number): void {
    if (!sameMark(mark, from)) return;
    if (!isOfficeNo(answer)) remember(answer.value, turn);
    else if (answer.why === 'offline') { contact(false, turn); if (!said) failure = answer; }
    else if (answer.why !== 'held') close(answer, turn);
    tell();
  }
  function ask(from: OfficeSessionMark, who: OfficeAsker): Promise<OfficeAnswer<OfficeAccessAnswer>> {
    // 같은 순간의 물음은 하나로 합친다. 다만 must 는 문 앞에서 기다리고 있을지 모르는 물음을 기다리지 않는다.
    if (flying && sameMark(flying.mark, from) && (who !== 'must' || flying.who === 'must')) return flying.done;
    if (!sameMark(mark, from)) start(from);
    const turn = ++turns;
    const done = deps.ask(from.userId, who).then((answer) => {
      if (flying?.done === done) flying = null;
      take(answer, from, turn);
      return answer;
    });
    flying = { mark: { ...from }, who, done };
    return done;
  }
  function answer(): OfficeAnswer<OfficeAccess> {
    return said ? { ok: true, value: access() } : failure ?? officeNo('offline', OFFICE_SERVER_SAYS.offline);
  }
  /** 모은 신호로 묻는다. 넘친 물음은 버리지 않고 하나만 남겨, 2분에 한 번 열리는 문에서 묻는다. */
  function fire(): void {
    timer = null;
    const at = now(), back = Math.floor(Math.max(0, at - refilledAt) / OFFICE_ACCESS_SIGNAL.refill);
    tokens = Math.min(OFFICE_ACCESS_SIGNAL.burst, tokens + back);
    // 가득 찼거나 시계가 거꾸로 갔으면 지금부터 다시 센다.
    refilledAt = tokens === OFFICE_ACCESS_SIGNAL.burst || at < refilledAt ? at : refilledAt + back * OFFICE_ACCESS_SIGNAL.refill;
    if (tokens < 1) { timer = setTimeout(fire, Math.max(1, refilledAt + OFFICE_ACCESS_SIGNAL.refill - at)); return; }
    tokens -= 1;
    const from = mark;
    // 이미 나가 있는 물음의 답은 바뀌기 전의 것일 수 있다 → 끝난 뒤 새로 묻는다.
    void Promise.resolve(flying?.done).then(() => { if (sameMark(mark, from)) void ask(from, 'auto'); });
  }
  function forget(): void {
    mark = said = failure = null;
    reached = false;
    shown = closed;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    tell(); // 주인이 없으니 화면에는 가지 않는다. 실시간 통로만 '떠나라'(null)를 듣는다.
  }
  function start(from: OfficeSessionMark): void {
    forget();
    mark = { userId: from.userId, epoch: from.epoch };
  }

  return {
    /** 화면의 물음. 아는 것이 있으면(안 된 까닭도) 그대로 답하고, refresh 는 사람이 누른 '다시'라 새로 묻는다. */
    async get(from: OfficeSessionMark, refresh = false): Promise<OfficeAnswer<OfficeAccess>> {
      if (!sameMark(mark, from)) start(from);
      if (refresh || (!said && !failure)) {
        const fresh = await ask(from, refresh ? 'person' : 'auto');
        if (!said && isOfficeNo(fresh)) return fresh; // 문이 막은 물음은 기억하지 않는다 — 그 까닭만 알려 준다
      }
      return answer();
    },
    ask, access, answer, forget,
    /** 부르기 전에 받아 두는 차례. 아래 둘에 넘긴다. */
    turn: () => ++turns,
    /** 다른 함수의 답에 실려 온 출입(명단 · 켜고 끄기 · sync). 지금 세션의 것임을 확인한 뒤에만 부른다. */
    adopt(value: OfficeAccessAnswer, from: OfficeSessionMark, turn: number): void {
      if (!sameMark(mark, from)) start(from);
      remember(value, turn);
      tell();
    },
    /** 출입이 아닌 함수의 답에서 알게 된 것. */
    note(got: OfficeAnswer<unknown>, from: OfficeSessionMark, turn: number): void {
      if (!sameMark(mark, from)) return;
      if (!isOfficeNo(got) || got.why === 'conflict') contact(true, turn);
      else if (got.why === 'offline') contact(false, turn);
      else if (got.why === 'not-ready' || got.why === 'sign-in') close(got, turn);
      tell();
    },
    /** 서버가 '출입이 바뀌었을 수 있다'고 했거나 실시간이 다시 붙었다. */
    signal(): void {
      // 모으는 중이거나 문이 열리기를 기다리는 중이면 그 한 번에 함께 묻는다.
      if (!mark || timer !== null) return;
      timer = setTimeout(fire, OFFICE_ACCESS_SIGNAL.after + random() * OFFICE_ACCESS_SIGNAL.spread);
    },
    /** 메인이 쓰는 것(실시간 통로가 본다). 닫혔으면 null. */
    current,
  };
}

// ─── 채널 ───

export interface OfficeServerIpcDependencies {
  getSessionOriginOrThrow(): OfficeSessionMark;
  /** 본 창으로 보내는 office-access:changed. */
  send(access: OfficeAccess): void;
  /** 방 · 같이 있기 · 명단 · 사람이 달라졌다(닫혔으면 null). 실시간 통로가 채널을 붙이고 떼는 자리 — send 는 방 이름만 바뀌면 불리지 않는다. */
  onRoomChange?(now: OfficeRoomNow | null): void;
  /** app.isPackaged. 거짓(개발 실행)이면 서버에 쓰지 않는다 — 개발용 앱도 진짜 운영 DB 에 붙는다. */
  packaged: boolean;
  env?: Record<string, string | undefined>;
  /** 요청 문의 하루 수를 파일로 잇는 자리(officeUsageFile.ts 의 gate). */
  load?: () => OfficeRequestDay | null;
  save?: (count: OfficeRequestDay) => void;
  /** 받은 동료들의 액팅을 이 PC 에 남기는 자리(officeActsSeen.ts). 없으면 열 때마다 다시 받는다. */
  actsSeen?: OfficeActsSeenStore;
  /** 테스트가 Electron 과 DB 없이 돌 수 있게 넣는 자리. */
  ipc?: { handle(channel: string, handler: (_event: unknown, ...args: unknown[]) => Promise<unknown>): void };
  client?: OfficeServerRpcClient;
  session?: OfficeServerSessionResolver;
  now?: () => number;
  random?: () => number;
}

/** 이 실행이 함께 보는 사무실에 저장해도 되는가(개발 실행은 거짓 — 손으로 켠 때만 참). */
export function officeMayWrite(packaged: boolean, env: Record<string, string | undefined> = process.env): boolean {
  return packaged || env.BFLOW_OFFICE_DEV_WRITE === '1';
}

export function registerOfficeServerIpc(deps: OfficeServerIpcDependencies) {
  const ipc = deps.ipc ?? ipcMain;
  const canWrite = officeMayWrite(deps.packaged, deps.env);
  const gate = createOfficeRequestGate({ now: deps.now, load: deps.load, save: deps.save });
  const store = createOfficeServerStore(deps.client, deps.session, gate.enter);

  function session(): OfficeSessionMark | null {
    try {
      const { userId, epoch } = deps.getSessionOriginOrThrow();
      return { userId, epoch };
    } catch {
      return null;
    }
  }
  const keeper = createOfficeAccessKeeper({
    ask: (userId, who) => store.access(userId, who),
    // 계정이 막 바뀐 사이의 답이 다음 사람의 화면에 닿지 않게 한다.
    send: (access, mark) => { if (sameMark(session(), mark)) deps.send(access); },
    // 방도 같다(앞 사람의 방은 '떠나라'로 읽는다). 채널이 말썽이어도 출입의 답은 그대로 간다.
    onRoomChange: (now) => { try { deps.onRoomChange?.(sameMark(session(), now) ? now : null); } catch { /* 실시간만 빠진다 */ } },
    canSave: canWrite, now: deps.now, random: deps.random,
  });

  /** 요청한 화면이 지금 세션의 것인가. 아니면 까닭. */
  function enter(requestEpoch: unknown): OfficeSessionMark | OfficeNo {
    const from = session();
    if (!from) return officeNo('sign-in', OFFICE_SERVER_SAYS.signIn);
    return Number.isSafeInteger(requestEpoch) && requestEpoch === from.epoch ? from : officeNo('held', OFFICE_SERVER_HELD.session);
  }
  const moved = (from: OfficeSessionMark): boolean => !sameMark(session(), from);

  /** 출입이 아닌 함수 하나를 부르는 차례. claim 은 '누구의 것'인지 말하는 채널만 넘긴다(주인만 쓰는 명단 · 켜고 끄기에는 없다). */
  async function call<T, V = T>(
    /** later 는 나중에 더한 함수: 서버에 아직 없다는 답(not-ready)이 '같이 있기의 자리가 없다'는 뜻이 아니다 — 출입의 기억을 닫지 않는다. */
    request: { epoch: unknown; claim?: { as: unknown }; write: boolean; later?: boolean },
    work: (userId: string) => Promise<OfficeAnswer<T>>,
    finish: (value: T, from: OfficeSessionMark, turn: number) => OfficeAnswer<V>,
  ): Promise<OfficeAnswer<V>> {
    const from = enter(request.epoch);
    if (isOfficeNo(from)) return from;
    if (request.claim && request.claim.as !== from.userId) return officeNo('held', OFFICE_SERVER_HELD.session);
    if (request.write && !canWrite) return officeNo('held', OFFICE_SERVER_HELD.dev);
    const turn = keeper.turn(), got = await work(from.userId);
    if (moved(from)) return officeNo('held', OFFICE_SERVER_HELD.session);
    if (!isOfficeNo(got)) return finish(got.value, from, turn);
    if (!(request.later && got.why === 'not-ready')) keeper.note(got, from, turn);
    if (got.why !== 'denied') return got;
    // 다른 함수의 42501 은 '명단에 없음'과 '로그인이 끝남'을 가리지 못한다 → 출입을 한 번 다시 묻는다(요청 문에 막히지 않는다).
    const access = await keeper.ask(from, 'must');
    if (moved(from)) return officeNo('held', OFFICE_SERVER_HELD.session);
    return isOfficeNo(access) ? access : got;
  }
  const asIs = <T>(value: T, from: OfficeSessionMark, turn: number): OfficeAnswer<T> => {
    keeper.note({ ok: true, value: null }, from, turn);
    return { ok: true, value };
  };
  const newAccess = (value: OfficeAccessAnswer, from: OfficeSessionMark, turn: number): OfficeAnswer<OfficeAccess> => {
    keeper.adopt(value, from, turn);
    return keeper.answer();
  };

  ipc.handle('office-access:get', async (_event, refresh, epoch) => {
    const from = enter(epoch);
    if (isOfficeNo(from)) return from;
    const answer = await keeper.get(from, refresh === true);
    return moved(from) ? officeNo('held', OFFICE_SERVER_HELD.session) : answer;
  });
  ipc.handle('office-access:set-viewer', async (_event, userId, on, epoch) => call({ epoch, write: true }, (me) => store.viewerSet(me, userId, on), newAccess));
  ipc.handle('office-access:set-live', async (_event, on, epoch) => call({ epoch, write: true }, (me) => store.liveSet(me, on), newAccess));
  ipc.handle('office-scene:sync', async (_event, have, as, epoch) => call({ epoch, claim: { as }, write: false }, (me) => store.sync(me, have), (value, from, turn): OfficeAnswer<OfficeSyncAnswer> => {
    // 출입을 먼저 본다: 읽는 순간 명단에서 빠졌으면 '볼 수 없음'과 본문이 함께 온다 — 닫고, 본문은 화면에 주지 않는다.
    keeper.adopt(value.access, from, turn);
    const access = keeper.access();
    return access.allowed ? { ok: true, value: { ...value, access } } : officeNo('denied', OFFICE_SERVER_SAYS.denied);
  }));
  ipc.handle('office-scene:save', async (_event, save, as, epoch) => call({ epoch, claim: { as }, write: true }, (me) => store.sceneSave(me, save), asIs));
  ipc.handle('office-me:save', async (_event, part, value, as, epoch) => call({ epoch, claim: { as }, write: true }, (me) => store.meSave(me, part, value), asIs));
  ipc.handle('office-title:set', async (_event, userId, title, as, epoch) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.titleSet(me, userId, title), asIs));
  // 내 '장난 받지 않기'(v1.170.0). 자기 것만이다. 이 서버 글이 없는 서버면 not-ready 이고, 그것으로 사무실을 닫지 않는다(later).
  ipc.handle('office-noprank:set', async (_event, on, as, epoch) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.noprankSet(me, on), asIs));
  // 남의 책상에 하는 일 넷: 누구의 것인지(owner)는 화면이 말하고, 해도 되는지는 서버가 정한다.
  // fine(또렷한 판, v1.163.0)은 epoch 뒤에 온다 — 예전 화면은 싣지 않는다(그러면 data 만 건다).
  ipc.handle('office-doodle:save', async (_event, owner, expected, data, as, epoch, fine) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.doodleSave(me, owner, expected, data, fine), asIs));
  ipc.handle('office-sticky:add', async (_event, owner, id, text, color, as, epoch) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.stickyAdd(me, owner, id, text, color), asIs));
  ipc.handle('office-sticky:remove', async (_event, id, as, epoch) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.stickyRemove(me, id), asIs));
  // 쪽지의 자리와 크기(v1.163.0). 이 서버 글이 없는 서버면 not-ready 이고, 그것으로 사무실을 닫지 않는다(later).
  ipc.handle('office-sticky:add-at', async (_event, owner, id, text, color, place, as, epoch) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.stickyAddAt(me, owner, id, text, color, place), asIs));
  ipc.handle('office-sticky:move', async (_event, id, place, as, epoch) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.stickyMove(me, id, place), asIs));
  // 손님 그림 묶음(v1.164.0). 이 서버 글이 없는 서버면 not-ready 이고, 그것으로 사무실을 닫지 않는다(later).
  ipc.handle('office-deco:save', async (_event, userId, expected, value, as, epoch) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.decoSave(me, userId, expected, value), asIs));
  ipc.handle('office-loose:set', async (_event, of, at, as, epoch) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.looseSet(me, of, at), asIs));
  // 공동 수조도 기존 출입·세션·개발 실행 제한을 거친다. 별도 서버 글이 아직 없어도 사무실은 계속 연다.
  ipc.handle('habitat:read', async (_event, kind, as, epoch) => call({ epoch, claim: { as }, write: false, later: true }, (me) => store.habitatRead(me, kind), asIs));
  ipc.handle('habitat:save', async (_event, kind, expected, snapshot, as, epoch) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.habitatSave(me, kind, expected, snapshot), asIs));
  ipc.handle('office-chat:send', async (_event, clientId, body, as, epoch) => call({ epoch, claim: { as }, write: true }, (me) => store.chatSend(me, clientId, body), asIs));
  ipc.handle('office-chat:read', async (_event, after, as, epoch) => call({ epoch, claim: { as }, write: false }, (me) => store.chatRead(me, after), asIs));
  // 내 캐릭터 보관(v1.170.0 — 옷장 · 동작 · 시선 · 기록). 자기 것만이다. 이 서버 글이 없는 서버면 not-ready 이고, 그것으로 사무실을 닫지 않는다(later).
  // 액팅의 보관(v1.187.0): 저장은 내 것만, 읽기는 내 것 전부와 동료의 지금 입은 것. 이 서버 글이 없는 서버면 not-ready 이고, 그것으로 사무실을 닫지 않는다(later).
  // 동료의 것은 줄인 글 그대로 이 PC 에 남기고 화면에는 풀어서 준다. 토큰도, 줄인 글도 화면으로 가지 않는다.
  ipc.handle('office-acts:read', async (_event, ask, as, epoch) => {
    const got = await call({ epoch, claim: { as }, write: false, later: true }, (me) => store.actsRead(me, ask), asIs);
    if (isOfficeNo(got)) return got;
    const { mine, others } = got.value, asked = Object.keys(readOfficeActsAsk(ask).others);
    if (asked.length) void deps.actsSeen?.learn(as as string, asked, others);
    const answer: OfficeActsAnswer = { mine: mine && await officeActsUnpackPage(mine), others: {} };
    for (const [id, page] of Object.entries(others)) answer.others[id] = await officeActsUnpackPage(page);
    return { ok: true, value: answer };
  });
  ipc.handle('office-acts:save', async (_event, piece, expected, text, at, as, epoch) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.actsSave(me, piece, expected, text, at), asIs));
  // 앞서 받아 둔 동료들의 것(서버에 가지 않는다). ids: 지금 명단의 사람들 — 빠진 사람의 것은 이때 치운다.
  ipc.handle('office-acts:seen', async (_event, ids, as, epoch): Promise<Record<string, OfficeActsPage>> => {
    const from = enter(epoch), out: Record<string, OfficeActsPage> = {};
    if (isOfficeNo(from) || as !== from.userId || !deps.actsSeen) return out;
    const keep = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
    for (const [id, page] of Object.entries(await deps.actsSeen.all(from.userId, keep))) out[id] = await officeActsUnpackPage(page);
    return moved(from) ? {} : out;
  });
  ipc.handle('office-kit:read', async (_event, have, as, epoch) => call({ epoch, claim: { as }, write: false, later: true }, (me) => store.kitRead(me, have), asIs));
  ipc.handle('office-kit:save', async (_event, part, expected, text, at, as, epoch) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.kitSave(me, part, expected, text, at), asIs));
  // 사무실 고양이의 기억(v1.186.0 — 사이 · 어지른 물건 · 조절판). 이 서버 글이 없는 서버면 not-ready 이고, 그것으로 사무실을 닫지 않는다(later) — 고양이는 기억 없이 산다.
  ipc.handle('office-cat:read', async (_event, as, epoch) => call({ epoch, claim: { as }, write: false, later: true }, (me) => store.catRead(me), asIs));
  ipc.handle('office-cat:add', async (_event, done, as, epoch) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.catAdd(me, done), asIs));
  ipc.handle('office-cat:mess', async (_event, rows, index, count, as, epoch) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.catMess(me, rows, index, count), asIs));
  ipc.handle('office-cat:tune', async (_event, tune, as, epoch) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.catTune(me, tune), asIs));
  // 셋째 차례(v1.193.0 — 고양이 우편과 아기 고양이의 일기). 이 서버 글만 없는 서버면 둘만 쉰다.
  ipc.handle('office-cat:mail', async (_event, to, text, color, as, epoch) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.catMail(me, to, text, color), asIs));
  ipc.handle('office-cat:post', async (_event, to, as, epoch) => call({ epoch, claim: { as }, write: true, later: true }, (me) => store.catPost(me, to), asIs));
  ipc.handle('office-cat:diary', async (_event, as, epoch) => call({ epoch, claim: { as }, write: false, later: true }, (me) => store.catDiary(me), asIs));

  return {
    /** 서버가 '출입이 바뀌었을 수 있다'고 했거나 실시간이 다시 붙었다. */
    signal: keeper.signal,
    /** 계정이 바뀌었다: 쥐고 있던 것을 버린다. */
    forget: keeper.forget,
    /** 실시간 통로가 다시 붙기 전에 출입을 한 번 다시 묻는다. 요청 문이 막아 묻지 못했으면 false(켜져 있는지 모른다). */
    async refresh(): Promise<boolean> {
      const now = keeper.current();
      const answer = now && await keeper.ask(now, 'auto');
      return !answer || !isOfficeNo(answer) || answer.why !== 'held';
    },
    /** 메인이 쓰는 지금의 출입과 방 이름(닫혔으면 null). 화면으로 보내지 않는다. */
    access: keeper.current,
  };
}
export type OfficeServerHandle = ReturnType<typeof registerOfficeServerIpc>;
