/**
 * '미친놈들 아케이드'의 인터넷 방 채널(bflow-crazy-<사무실의 방 이름>-<방 번호>)을 붙이고 뗀다. 무엇을 보내고 무엇을 화면에 줄지는
 * CrazyLiveRoom(src/shared/crazyLive.ts)이, 방과 판은 화면(src/features/office/crazy/online/)이 정한다.
 *
 * 붙는 조건은 사무실 통로(officeLiveChannel.ts)와 같다: 같이 있기가 켜짐 · 본 채널(bflow-realtime)이 붙어 있음. 거기에 화면이 방을 열었거나 들어가
 * 있어야 한다 — 게임을 하지 않는 사람에게는 채널도 소식도 하나도 늘지 않는다. 채널의 이름은 여기서 짓고 메인 밖으로 내보내지 않는다.
 * 다만 이미 연 방은 서버에 잠깐 닿지 못한 것(offline)만으로 닫지 않는다: 그때 알게 된 것은 없고, 닫으면 하던 판에서 혼자 나가게 된다.
 *
 * **게임 때문에 본 기능(씬 체크 · 댓글)의 실시간이 끊기면 안 된다.** 본 채널이 끊기면 함께 빠지고, 10분에 두 번까지는 5초 뒤에, 그다음은 60초 뒤에 다시
 * 붙는다. 60초 동안 이어지지 않으면 방(crazyParty.ts)이 스스로 그만두므로, 게임이 끊김의 까닭이어도 되풀이되지 않는다.
 *
 * 떼는 차례는 사무실 통로와 같다: 변수를 먼저 비우고 바로 removeChannel(SDK 는 오류 뒤 같은 채널로 스스로 다시 붙으려 한다).
 */
import { randomUUID } from 'node:crypto';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { CRAZY_LIVE, CrazyLiveRoom, crazyShare, isCrazyRoomNumber, type CrazyLiveEvent, type CrazyLiveOpened, type CrazyShare } from '../src/shared/crazyLive';
import { officeSteadyClock } from '../src/shared/officeLive';
import type { OfficeRoomNow } from './officeServerIpc';
import type { OfficeUsageStore } from './officeUsageFile';

/** again 떨어진 뒤 다시 붙기까지 · within 안에 often 번을 넘으면 slow. */
export const CRAZY_LIVE_WAIT = { again: 5_000, slow: 60_000, often: 2, within: 600_000 } as const;

interface Mark { userId: string; epoch: number }
/** 화면이 연 방 하나. */
interface Room extends Mark { number: number; live: CrazyLiveRoom; beat: ReturnType<typeof setInterval> }
/** 붙어 있거나 붙는 중인 채널 하나. */
interface Link { name: string; channel: RealtimeChannel; up: boolean }

export interface CrazyChannelDependencies {
  client: Pick<SupabaseClient, 'channel' | 'removeChannel'> & { realtime: Pick<SupabaseClient['realtime'], 'isConnected'> };
  /** 지금의 출입과 사무실의 방 이름(officeServerIpc.ts). 닫혔으면 null. */
  access(): OfficeRoomNow | null;
  usage: Pick<OfficeUsageStore, 'of' | 'touch' | 'flush'>;
  /** 사무실 화면으로. */
  event(event: CrazyLiveEvent): void;
  /** 개발 실행이면 이름 뒤에 -dev 를 붙인다. */
  dev: boolean;
  now?: () => number;
}

export function createCrazyChannel(deps: CrazyChannelDependencies) {
  const clock = officeSteadyClock(deps.now ?? Date.now);
  let room: Room | null = null, link: Link | null = null, again: ReturnType<typeof setTimeout> | null = null;
  let mainUp = false, closed = false, nextAt = -Infinity, drops: number[] = [];

  /** kept 는 이미 연 방이다. */
  const nameOf = (now: OfficeRoomNow | null, number: number, kept = false) => (now?.room && (now.access.live || (kept && now.access.offline)) ? `bflow-crazy-${now.room}-${number}${deps.dev ? '-dev' : ''}` : null);
  const sameMark = (a: Mark, b: Mark | null): boolean => b !== null && a.userId === b.userId && a.epoch === b.epoch;
  const log = (what: string) => console.log(`[미친놈들 아케이드] 실시간 ${what}`);

  /** 지금 있어야 할 모습으로 맞춘다. 기다렸다가 다시 부를 때는 그때의 출입을 본다. */
  function settle(now: OfficeRoomNow | null = deps.access()): void {
    if (again !== null) { clearTimeout(again); again = null; }
    if (!room) return;
    const name = nameOf(now, room.number, true);
    // 같이 있기가 꺼졌거나 로그인이 바뀌었다.
    if (!now || !name || !sameMark(room, now)) { close(); deps.event({ t: 'closed' }); return; }
    room.live.setPeople(now.access.people);
    if (link && link.name !== name) detach('사무실의 방이 바뀜');
    if (link || !mainUp) return;
    const wait = nextAt - clock();
    if (wait > 0) again = setTimeout(() => settle(), wait);
    else attach(room.live, name);
  }

  function attach(live: CrazyLiveRoom, name: string): void {
    try {
      // ack: 서버가 받았다는 답으로 내 줄이 살아 있는지 안다(혼자 끊긴 사람이 방장을 이어받지 않게).
      const channel = deps.client.channel(name, { config: { broadcast: { ack: true, self: false } } });
      const mine: Link = link = { name, channel, up: false };
      // 이미 뗀 채널이 늦게 하는 말은 듣지 않는다(떼는 순간의 CLOSED 도 여기에 걸린다).
      channel
        .on('broadcast', { event: 'n' }, ({ payload }) => { if (link === mine) live.message(payload); })
        .subscribe((status) => {
          if (link !== mine) return;
          if (status !== 'SUBSCRIBED') { lost(status); return; }
          if (mine.up) return;
          mine.up = true;
          log('붙음');
          deps.event({ t: 'up' });
        });
    } catch {
      lost('붙지 못함');
    }
  }

  function detach(why: string): void {
    const old = link;
    if (!old) return;
    link = null;
    try { deps.client.removeChannel(old.channel).catch(() => { /* 이미 닫힌 것 */ }); } catch { /* 이미 닫힌 것 */ }
    deps.usage.flush();
    log(`뗌: ${why}`);
    if (old.up) deps.event({ t: 'down' });
  }

  function lost(status: string): void {
    const at = clock();
    drops = [...drops.filter((then) => at - then < CRAZY_LIVE_WAIT.within), at];
    nextAt = at + (drops.length > CRAZY_LIVE_WAIT.often ? CRAZY_LIVE_WAIT.slow : CRAZY_LIVE_WAIT.again);
    detach(status);
    settle();
  }

  /** 방에서 나온다. 화면이 말없이 사라졌으면(quiet 가 아니면) 같이 있던 사람들이 기다리지 않게 대신 나간다고 말하고 뗀다. */
  function close(quiet = false): void {
    const old = room;
    if (!old) return;
    room = null;
    clearInterval(old.beat);
    if (again !== null) { clearTimeout(again); again = null; }
    if (!quiet && old.live.others() > 0) old.live.send({ k: 'bye' });
    detach('방에서 나옴');
  }

  return {
    /** 방 하나를 열거나 들어간다. 이미 있던 방에서는 나온다. */
    open(from: Mark, number: unknown): CrazyLiveOpened {
      const now = deps.access();
      if (closed || !isCrazyRoomNumber(number) || !nameOf(now, number) || !sameMark(from, now)) return { ok: false, why: 'off' };
      if (crazyShare(deps.usage.of(from.userId), (deps.now ?? Date.now)()).pace !== 'normal') return { ok: false, why: 'spent' };
      close();
      const live = new CrazyLiveRoom({
        me: randomUUID().slice(0, 8), user: from.userId, usage: deps.usage.of(from.userId), used: () => deps.usage.touch(from.userId), event: deps.event, now: deps.now,
        // 붙지 않은 채널로 보내면 SDK 가 HTTP 요청으로 바꿔 보낸다 → 채널과 소켓을 모두 본다.
        out: (payload) => {
          const to = link;
          if (!to?.up || !deps.client.realtime.isConnected()) return null;
          return to.channel.send({ type: 'broadcast', event: 'n', payload }).then((answer) => answer === 'ok' && link === to);
        },
      });
      room = { userId: from.userId, epoch: from.epoch, number, live, beat: setInterval(() => live.beat(), CRAZY_LIVE.tick) };
      settle(now);
      return { ok: true, me: live.me };
    },
    /** 방에 있는 화면의 소식 하나. */
    send(note: unknown, epoch: unknown): void { if (room && room.epoch === epoch) room.live.send(note); },
    close,
    share(userId: string): CrazyShare { return crazyShare(deps.usage.of(userId), (deps.now ?? Date.now)()); },
    /** 방 이름 · 같이 있기 · 명단 가운데 하나라도 달라졌다(officeServerIpc.ts 의 onRoomChange). */
    room(now: OfficeRoomNow | null): void { settle(now); },
    /** 본 채널의 상태가 바뀌었다. */
    mainStatus(status: string): void {
      if (status === 'SUBSCRIBED') { if (!mainUp) { mainUp = true; settle(); } return; }
      mainUp = false;
      if (link) lost('본 채널이 끊김');
    },
    /** 앱을 끈다. */
    dispose(): void { closed = true; close(); },
  };
}
export type CrazyChannel = ReturnType<typeof createCrazyChannel>;

// ─── 화면과의 채널 ───

export interface CrazyLiveIpcDependencies {
  ipc: {
    handle(channel: string, handler: (event: unknown, ...args: unknown[]) => unknown): void;
    on(channel: string, listener: (event: unknown, ...args: unknown[]) => void): void;
  };
  live: Pick<CrazyChannel, 'open' | 'send' | 'close' | 'share'>;
  getSessionOriginOrThrow(): Mark;
  /** 사무실 화면의 맨 위 프레임이 부른 것인가(officeLiveChannel.ts 와 같다). */
  fromScreen(event: unknown): boolean;
}

/** 요청한 화면의 epoch 가 지금 로그인과 다르면 아무것도 하지 않는다. 그만두는 것만은 늘 듣는다. */
export function registerCrazyLiveIpc({ ipc, live, getSessionOriginOrThrow, fromScreen }: CrazyLiveIpcDependencies): void {
  function sessionOf(event: unknown, epoch: unknown): Mark | null {
    if (!fromScreen(event)) return null;
    try { const from = getSessionOriginOrThrow(); return from.epoch === epoch ? from : null; } catch { return null; }
  }
  ipc.handle('crazy-live:open', async (event, number, epoch) => {
    const from = sessionOf(event, epoch);
    return from ? live.open(from, number) : { ok: false, why: 'off' };
  });
  ipc.on('crazy-live:send', (event, note, epoch) => { if (fromScreen(event)) live.send(note, epoch); });
  // 화면이 스스로 나올 때는 인사를 이미 했다(crazyParty.ts 의 leave).
  ipc.on('crazy-live:close', (event) => { if (fromScreen(event)) live.close(true); });
  ipc.handle('crazy-live:share', async (event, epoch) => {
    const from = sessionOf(event, epoch);
    return from && live.share(from.userId);
  });
}
