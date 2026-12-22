/**
 * 사무실의 실시간 채널(bflow-office-<방 이름>)을 붙이고 뗀다. 무엇을 보내고 무엇을 화면에 줄지는 OfficeLiveRoom(src/shared/officeLive.ts)이 정한다.
 *
 * 붙는 조건은 셋 모두다: 사무실 화면이 떠서 보이고 있음(watch) · 출입의 답에서 같이 있기가 켜짐 · 본 채널(bflow-realtime)이 붙어 있음.
 * 사무실을 열지 않은 사람에게는 채널도 요청도 하나도 늘지 않는다.
 *
 * **사무실 때문에 본 기능(씬 체크 · 댓글)의 실시간이 끊기면 안 된다 — 애매하면 사무실이 빠진다.**
 *  - 본 채널이 끊기면 바로 뗀다. 끄라는 말은 본 채널로 오므로 끊긴 동안에는 들을 수 없고, 초당 한도를 넘겨 함께 닫힌 것이면 본 기능이 먼저
 *    돌아올 자리를 내준다. 본 채널이 다시 붙어 60초를 버틴 뒤, 출입을 다시 물어 켜짐일 때만 붙는다.
 *  - 사무실 채널이 오류로 닫히면 10 · 30 · 60초 뒤 세 번만 다시 붙어 보고, 그다음은 본 채널이 다시 붙을 때까지 쉰다.
 *  - 사무실이 붙은 지 5분이 안 됐을 때(붙는 중 포함) 본 채널까지 끊긴 것도 같은 셈에 넣는다. 그렇게 세 번을 다 쓰면 본 채널이 다시 붙어도 풀지
 *    않는다 — 사무실이 붙는 것이 끊김의 까닭이면 풀 때마다 본 기능이 또 끊긴다(1분마다 끝없이). 출입이 꺼졌다 켜지거나(주인이 다시 켬) 방이
 *    바뀌거나 앱을 다시 켜야 붙는다.
 *
 * 떼는 차례: 변수를 먼저 비우고 바로 removeChannel. SDK 는 오류 · 시간 초과 뒤 **같은 채널로 스스로 끝없이 다시 붙고**, removeChannel 은 그 채널의
 * 구독 콜백을 CLOSED 로 바로 부른다 — 남겨 두면 '세 번만'이 깨지고, 비우지 않고 부르면 그 CLOSED 를 새 끊김으로 잘못 센다.
 */
import { randomUUID } from 'node:crypto';
import type { BrowserWindow } from 'electron';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { OfficeLiveRoom, officeSteadyClock, type OfficeLiveEvent, type OfficeLiveMeter } from '../src/shared/officeLive';
import type { OfficeRoomNow } from './officeServerIpc';
import type { OfficeUsageStore } from './officeUsageFile';
import { OFFICE_OWNER_USER_ID } from '../src/shared/officeTogether';

/**
 * hide 가려진 뒤 떼기까지 · rest 뗀 뒤 다시 붙기까지 · again 오류 뒤 다시 붙어 보는 때 · proven 이만큼 붙어 있었으면 오류를 처음부터 센다 ·
 * steady 본 채널이 버틸 시간 · plays '장난 받기'를 바꾼 뒤 프레즌스에 다시 올리기까지(잇따라 바꾸면 마지막 것 한 번만).
 */
export const OFFICE_LIVE_WAIT = { hide: 20_000, rest: 10_000, again: [10_000, 30_000, 60_000], proven: 300_000, steady: 60_000, track: 10_000, plays: 1_500 } as const;

// ─── 프레즌스 호출 세기 ───

/** 프레즌스 호출은 접속 하나(앱 전체)가 30초에 5번까지이고, 넘으면 접속이 닫힌다 → 본 채널의 편집 표시와 합쳐 세고, 3번이 넘었으면 사무실이 기다린다. */
const PRESENCE = { ms: 30_000, busy: 3 } as const;
let presenceCalls: number[] = [];
function recentPresenceCalls(): number[] {
  const at = Date.now();
  return presenceCalls = presenceCalls.filter((then) => then <= at && at - then < PRESENCE.ms);
}
/** 프레즌스를 한 번 부른다(electron/realtime.ts 와 아래의 place 가 부르기 직전에 적는다). */
export function notePresenceCall(): void {
  recentPresenceCalls().push(Date.now());
}

// ─── 채널 ───

interface Mark { userId: string; epoch: number }
const sameMark = (a: Mark | null, b: Mark | null): boolean => a !== null && b !== null && a.userId === b.userId && a.epoch === b.epoch;
/** 붙어 있거나 붙는 중인 채널 하나. upAt 은 붙은 때(아직이면 null). */
interface Link extends Mark { name: string; channel: RealtimeChannel; upAt: number | null; timer: ReturnType<typeof setTimeout> | null }

export interface OfficeLiveChannelDependencies {
  client: Pick<SupabaseClient, 'channel' | 'removeChannel'> & { realtime: Pick<SupabaseClient['realtime'], 'isConnected'> };
  /** 지금의 출입과 방 이름(officeServerIpc.ts). 닫혔으면 null. */
  access(): OfficeRoomNow | null;
  /** 출입을 서버에 한 번 다시 묻는다. 물어보지 못했으면(요청 문이 막음) false. */
  refresh(): Promise<boolean>;
  usage: Pick<OfficeUsageStore, 'of' | 'touch' | 'flush'>;
  requestBudget: number;
  /** 본 창의 사무실 화면으로. */
  event(event: OfficeLiveEvent): void;
  /** 개발 실행이면 채널 이름 뒤에 -dev 를 붙인다(팀이 보는 방에 시험하는 사람이 나타나지 않게). */
  dev: boolean;
  now?: () => number;
  random?: () => number;
}

export function createOfficeLiveChannel(deps: OfficeLiveChannelDependencies) {
  const clock = officeSteadyClock(deps.now ?? Date.now);
  /** 사무실을 보고 있는 로그인(가려지면 null)과, 사건을 들을 화면이 있는지(가려져도 참, 화면이 사라지면 거짓). */
  let watcher: Mark | null = null, listening = false;
  let link: Link | null = null, room: { userId: string; live: OfficeLiveRoom } | null = null;
  let hiding: ReturnType<typeof setTimeout> | null = null, joining: ReturnType<typeof setTimeout> | null = null, steadying: ReturnType<typeof setTimeout> | null = null;
  /** 이 때까지는 붙지 않는다 · 떨어진 횟수와 마지막으로 떨어진 때 · 세 번을 다 써서 쉰다(본 채널이 다시 붙을 때까지 · 주인이 다시 켤 때까지). */
  let nextAt = -Infinity, fails = 0, failedAt = -Infinity, resting: false | 'main' | 'owner' = false;
  /** 본 채널: 붙어 있나 · 믿고 따라 붙어도 되나 · 끊긴 적이 있나, 그리고 그 프레즌스. */
  let mainUp = false, mainReady = false, mainDropped = false, mainState: unknown = null;
  let lastName: string | null = null, toldOnline = '', closed = false;

  const nameOf = (now: OfficeRoomNow | null) => (now?.access.live && now.room ? `bflow-office-${now.room}${deps.dev ? '-dev' : ''}` : null);
  const log = (what: string, name: string) => console.log(`[사무실] 실시간 ${what} (${name.slice('bflow-office-'.length, 'bflow-office-'.length + 4)}…)`);
  const tell = (event: OfficeLiveEvent) => { if (listening) deps.event(event); };
  const stop = (timer: ReturnType<typeof setTimeout> | null): null => { if (timer !== null) clearTimeout(timer); return null; };

  function liveOf(userId: string): OfficeLiveRoom {
    if (room?.userId === userId) return room.live;
    room?.live.dispose();
    const live = new OfficeLiveRoom({
      weatherOwner: OFFICE_OWNER_USER_ID,
      canSetWeather() {
        const now = deps.access();
        return !!now && now.access.allowed && now.access.owner && now.access.live && sameMark(watcher, now)
          && sameMark(link, now) && link?.name === nameOf(now);
      },
      me: userId, usage: deps.usage.of(userId), used: () => deps.usage.touch(userId), event: tell, now: deps.now, random: deps.random,
      // 붙지 않은 채널로 보내면 SDK 가 HTTP 요청으로 바꿔 보낸다. 선이 조용히 죽으면 채널은 소켓이 닫힌 것을 늦게 안다 → 소켓도 본다.
      out: (payload) => {
        if (link && link.upAt !== null && deps.client.realtime.isConnected()) link.channel.send({ type: 'broadcast', event: 'm', payload }).catch(() => { /* 다음 소식이 고친다 */ });
      },
    });
    room = { userId, live };
    return live;
  }

  /** 지금 있어야 할 모습으로 맞춘다: 방이 다르거나 닫혔으면 떼고, 붙을 조건이 다 되면 붙는다. 기다렸다가 다시 부를 때는 그때의 출입을 본다. */
  function settle(now: OfficeRoomNow | null = deps.access()): void {
    joining = stop(joining);
    const name = closed ? null : nameOf(now);
    if (link && (link.name !== name || !sameMark(link, now))) detach(name ? '방이 바뀜' : '닫힘');
    if (!now || !name) return;
    if (link) { liveOf(now.userId).setPeople(now.access.people); return; }
    if (!mainReady || resting || !sameMark(watcher, now)) return;
    const wait = nextAt - clock();
    if (wait > 0) joining = setTimeout(() => settle(), wait);
    else attach(now, name);
  }

  function attach(now: OfficeRoomNow, name: string): void {
    const s = randomUUID().slice(0, 8), live = liveOf(now.userId);
    live.setPeople(now.access.people);
    try {
      const channel = deps.client.channel(name, { config: { broadcast: { ack: false, self: false }, presence: { key: s } } });
      const mine: Link = link = { userId: now.userId, epoch: now.epoch, name, channel, upAt: null, timer: null };
      // 이미 뗀 채널이 늦게 하는 말은 듣지 않는다(떼는 순간의 CLOSED 도 여기에 걸린다).
      const current = () => link === mine;
      channel
        .on('presence', { event: 'sync' }, () => { if (current()) live.presence(channel.presenceState()); })
        .on('broadcast', { event: 'm' }, ({ payload }) => { if (current()) live.message(payload); })
        .on('broadcast', { event: 'office-scene-changed' }, () => { if (current()) live.signal('scene'); })
        .on('broadcast', { event: 'office-chat-changed' }, () => { if (current()) live.signal('chat'); })
        .subscribe((status) => {
          if (!current()) return;
          if (status !== 'SUBSCRIBED') return lost(status);
          if (mine.upAt !== null) return;
          mine.upAt = clock();
          log('붙음', name);
          live.enter(s);
          place(mine, live);
        });
    } catch {
      lost('붙지 못함');
    }
  }

  /** 누구이고 어디에 있는지를 프레즌스에 올린다. 붙을 때와 '장난 받기'를 바꿨을 때 한 번이고, 안 되면 10초 뒤 한 번만 더 해 본다. */
  function place(mine: Link, live: OfficeLiveRoom, again = true): void {
    const later = (ms: number, more: boolean) => { mine.timer = setTimeout(() => place(mine, live, more), ms); };
    const calls = recentPresenceCalls();
    if (calls.length > PRESENCE.busy) return later(calls[calls.length - 1 - PRESENCE.busy] + PRESENCE.ms - Date.now(), again);
    notePresenceCall();
    // track 은 실패를 던지지 않고 'error' · 'timed out' 으로 답한다.
    mine.channel.track(live.hello()).catch(() => 'error').then((answer) => { if (answer !== 'ok' && again && link === mine) later(OFFICE_LIVE_WAIT.track, false); });
  }

  function detach(why: string): void {
    hiding = stop(hiding);
    const old = link;
    if (!old) return;
    link = null;
    stop(old.timer);
    nextAt = Math.max(nextAt, clock() + OFFICE_LIVE_WAIT.rest);
    try { deps.client.removeChannel(old.channel).catch(() => { /* 이미 닫힌 것 */ }); } catch { /* 이미 닫힌 것 */ }
    room?.live.leave();
    deps.usage.flush();
    log(`뗌: ${why}`, old.name);
  }

  /** 떨어진 것을 센다(떼기 전에 부른다). 5분 넘게 붙어 있었으면 처음부터 센다. mine: 사무실 채널이 스스로 떨어졌나, 본 채널이 끊겨 떼는 것인가. */
  function count(mine: boolean): void {
    const at = clock(), proven = !!link && link.upAt !== null && at - link.upAt > OFFICE_LIVE_WAIT.proven;
    if (proven) fails = 0;
    if (proven && !mine) return; // 오래 잘 붙어 있다가 본 채널이 끊긴 것은 사무실 탓이 아니다
    fails += 1;
    failedAt = at;
  }

  /** 사무실 채널이 스스로 떨어졌다(CHANNEL_ERROR · TIMED_OUT · CLOSED). */
  function lost(status: string): void {
    count(true);
    detach(status);
    const wait = OFFICE_LIVE_WAIT.again[fails - 1];
    if (wait === undefined) resting = 'main';
    else nextAt = Math.max(nextAt, failedAt + wait);
    settle();
  }

  /** 본 채널이 다시 붙어 60초를 버텼다. 끊긴 사이 꺼졌을 수 있으니, 사무실을 보고 있으면 출입을 한 번 다시 묻고 나서 붙는다. */
  async function steady(): Promise<void> {
    steadying = null;
    const asked = watcher === null || await deps.refresh().catch(() => false);
    if (!mainUp || steadying !== null || closed) return;
    // 물어보지 못했다: 켜져 있는지 모르므로 붙지 않고 다음 60초에 다시 본다(요청 문이 막은 것이라 서버에는 가지 않는다).
    if (!asked) { steadying = setTimeout(() => void steady(), OFFICE_LIVE_WAIT.steady); return; }
    mainReady = true;
    if (resting === 'main') resting = false;
    settle();
  }

  /** 앱을 켜 둔 사람: 본 채널의 프레즌스에서 계정 id 만, 명단과 겹치는 것만(나는 뺀다). 사무실을 보고 있을 때만 화면에 보낸다. */
  function tellOnline(now: OfficeRoomNow | null = deps.access(), force = false): void {
    if (!watcher) return;
    const on = new Set<unknown>();
    if (mainUp && now?.access.live && sameMark(watcher, now)) {
      for (const metas of Object.values((mainState ?? {}) as Record<string, unknown>)) {
        if (Array.isArray(metas)) for (const meta of metas) on.add((meta as { userId?: unknown } | null)?.userId);
      }
    }
    const ids = on.size ? now!.access.people.filter((id) => id !== now!.userId && on.has(id)) : [], text = JSON.stringify(ids);
    if (!force && text === toldOnline) return;
    toldOnline = text;
    tell({ t: 'online', ids });
  }

  /** 화면이 사라졌다(새로 읽음 · 화면 프로세스가 죽음 · 창이 사라짐). */
  function gone(): void {
    listening = false;
    watcher = null;
    joining = stop(joining);
    detach('화면이 사라짐');
  }

  return {
    /**
     * 사무실 화면이 보이기 시작했다(from 은 지금 로그인) · 가려지거나 떠났다(null). at 은 지금 자리 — 걷다가 가려졌으면 선 자리를 남기고 간다.
     * plays 는 장난을 받는지: 보는 동안 달라지면 화면이 at 없이 다시 부르고, 붙어 있으면 프레즌스에 다시 올린다.
     */
    watch(from: Mark | null, at?: unknown, plays = false, badge?: unknown): void {
      if (closed) return;
      if (!from) {
        if (watcher) liveOf(watcher.userId).send(at);
        watcher = null;
        joining = stop(joining);
        if (link && hiding === null) hiding = setTimeout(() => { hiding = null; detach('가려짐'); }, OFFICE_LIVE_WAIT.hide);
        return;
      }
      hiding = stop(hiding);
      watcher = { userId: from.userId, epoch: from.epoch };
      listening = true;
      liveOf(from.userId).send(at);
      const changed = liveOf(from.userId).setProfile(plays, badge);
      settle();
      if (changed && link && link.upAt !== null) {
        const mine = link, live = liveOf(from.userId);
        stop(mine.timer);
        mine.timer = setTimeout(() => place(mine, live), OFFICE_LIVE_WAIT.plays);
      }
      liveOf(from.userId).tell();
      tellOnline(undefined, true);
    },
    /** 내 움직임. 보고 있는 화면의 것만 받는다. */
    move(value: unknown, epoch: unknown): void {
      if (watcher && watcher.epoch === epoch) liveOf(watcher.userId).send(value);
    },
    /** 내가 한 번 한 일. 가려진 뒤에도 채널이 남아 있는 동안(20초)은 받는다 — 창을 내리면서 들고 있던 사람을 내려놓은 것까지는 알린다. */
    deed(value: unknown, epoch: unknown): void {
      const from = watcher ?? link;
      if (from && from.epoch === epoch) liveOf(from.userId).deed(value);
    },
    meter(userId: string): OfficeLiveMeter {
      return { ...liveOf(userId).meter(), requestBudget: deps.requestBudget };
    },
    /** 방 이름 · 같이 있기 · 명단 · 사람 가운데 하나라도 달라졌다(officeServerIpc.ts 의 onRoomChange). null 이면 바로 뗀다. */
    room(now: OfficeRoomNow | null): void {
      const name = nameOf(now);
      // 주인이 다시 켰거나 방이 바뀌었다: 쉬고 있었으면 한 번 다시 붙어 본다.
      if (name && name !== lastName) resting = false;
      lastName = name;
      settle(now);
      tellOnline(now);
    },
    /** 본 채널의 상태가 바뀌었다. */
    mainStatus(status: string): void {
      if (status === 'SUBSCRIBED') {
        if (mainUp) return;
        mainUp = true;
        if (mainDropped) steadying = setTimeout(() => void steady(), OFFICE_LIVE_WAIT.steady);
        else mainReady = true;
      } else {
        steadying = stop(steadying);
        mainUp = mainReady = false;
        mainDropped = true;
        mainState = null;
        if (link) count(false);
        // 사무실이 먼저 닫히고 곧바로 본 채널이 뒤따른 것도 함께 끊긴 것이다(새로 붙기까지 적어도 10초라 그 안이면 같은 일이다).
        if (fails > OFFICE_LIVE_WAIT.again.length && clock() - failedAt < OFFICE_LIVE_WAIT.rest) resting = 'owner';
        detach('본 채널이 끊김');
      }
      settle();
      tellOnline();
    },
    /** 본 채널의 프레즌스가 달라졌다. 보고 있지 않으면 가리키기만 해 둔다. */
    mainPresence(state: unknown): void {
      mainState = state;
      tellOnline();
    },
    gone,
    /** 앱을 끈다. 다시 붙지 않는다. */
    dispose(): void {
      closed = true;
      steadying = stop(steadying);
      gone();
      deps.usage.flush();
    },
  };
}
export type OfficeLiveChannel = ReturnType<typeof createOfficeLiveChannel>;

/** 본 창의 화면이 사라지면(새로 읽음 · 화면 프로세스가 죽음 · 창이 사라짐) 그만 본다는 말이 오지 않는다 → 메인이 바로 뗀다. */
export function leaveOfficeWithWindow(win: Pick<BrowserWindow, 'on' | 'webContents'>, isMain: () => boolean, gone: () => void): void {
  const leave = () => { if (isMain()) gone(); };
  win.webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => { if (isMainFrame && !isInPlace) leave(); });
  win.webContents.on('render-process-gone', leave);
  win.on('closed', leave);
}

// ─── 화면과의 채널 ───

export interface OfficeLiveIpcDependencies {
  ipc: {
    handle(channel: string, handler: (event: unknown, ...args: unknown[]) => unknown): void;
    on(channel: string, listener: (event: unknown, ...args: unknown[]) => void): void;
  };
  live: Pick<OfficeLiveChannel, 'watch' | 'move' | 'deed' | 'meter'>;
  getSessionOriginOrThrow(): Mark;
  /** 사무실 화면의 맨 위 프레임이 부른 것인가 — 사무실 새 창이 열려 있으면 그 창, 아니면 본 창(v1.169.0, electron/officeWindow.ts). 안에 낀 화면 · 다른 창은 아니다. */
  fromScreen(event: unknown): boolean;
}

/** watch · meter 는 답하고 move · deed 는 답하지 않는다. 요청한 화면의 epoch 가 지금 로그인과 다르면 아무것도 하지 않는다. 사건(office-live:event)은 deps.event 로 나간다. */
export function registerOfficeLiveIpc({ ipc, live, getSessionOriginOrThrow, fromScreen }: OfficeLiveIpcDependencies): void {
  function sessionOf(event: unknown, epoch: unknown): Mark | null {
    if (!fromScreen(event)) return null;
    try { const from = getSessionOriginOrThrow(); return from.epoch === epoch ? from : null; } catch { return null; }
  }
  ipc.handle('office-live:watch', async (event, on, at, plays, epoch, badge) => {
    if (on !== true) { if (fromScreen(event)) live.watch(null, at); return; } // 그만 보는 것은 로그인이 바뀐 뒤에도 듣는다
    const from = sessionOf(event, epoch);
    if (from) live.watch(from, at, plays === true, badge);
  });
  ipc.on('office-live:move', (event, move, epoch) => { if (fromScreen(event)) live.move(move, epoch); });
  ipc.on('office-live:deed', (event, deed, epoch) => { if (fromScreen(event)) live.deed(deed, epoch); });
  ipc.handle('office-live:meter', async (event, epoch) => {
    const from = sessionOf(event, epoch);
    return from && live.meter(from.userId);
  });
}
