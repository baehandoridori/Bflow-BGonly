/**
 * 미리보기(?preview=1)용 가짜 — '미친놈들 아케이드'의 인터넷 방(진짜는 electron/crazyChannel.ts). 진짜와 같은 CrazyLiveRoom 에 창끼리 듣는 채널을
 * 끼우므로 하루 몫 · 속도의 상한 · 받는 쪽 검사까지 진짜와 같다. 본 채널이 없어, 끊겼다 다시 붙는 것은 손잡이(cut)로만 흉내 낸다 — 진짜의 때는
 * tests/officeCrazyLive.test.ts 가 지킨다. 진짜 앱은 이 파일을 쓰지 않는다.
 */
import { CRAZY_LIVE, CrazyLiveRoom, crazyShare, isCrazyRoomNumber } from '../shared/crazyLive.ts';
import type { CrazyLiveEvent, CrazyLiveOpened, CrazyShare } from '../shared/crazyLive.ts';
import type { OfficeLiveUsage } from '../shared/officeLive.ts';
import { createUuid } from '../utils/createUuid.ts';
import type { OfficeTogetherChannel } from './officeTogetherPreview.ts';

/** 한 방의 창들이 함께 듣는 채널(뒤에 사무실의 방 이름과 방 번호가 붙는다). */
export const CRAZY_LIVE_PREVIEW_CHANNEL = 'bflow:preview:crazy-live:';
/** 끊긴 뒤 다시 붙기까지(진짜의 첫 번째와 같다). */
const CUT = 5000;

export interface CrazyLivePreviewOptions {
  /** 지금 붙을 수 있는 사무실의 방. 닫혔거나 같이 있기가 꺼져 있으면 null. */
  place(): { userId: string; room: string; people: readonly string[] } | null;
  usage(userId: string): OfficeLiveUsage;
  event(event: CrazyLiveEvent): void;
  openChannel(name: string): OfficeTogetherChannel | null;
  now(): number;
}

export function createCrazyLivePreview(options: CrazyLivePreviewOptions) {
  interface Room { userId: string; name: string; live: CrazyLiveRoom; channel: OfficeTogetherChannel; up: boolean; beat: ReturnType<typeof setInterval>; again: ReturnType<typeof setTimeout> | null }
  let room: Room | null = null;
  const nameOf = (place: ReturnType<CrazyLivePreviewOptions['place']>, number: number) => place && `${CRAZY_LIVE_PREVIEW_CHANNEL}${place.room}:${number}`;

  function close(quiet = false): void {
    const old = room;
    if (!old) return;
    if (!quiet && old.live.others() > 0) old.live.send({ k: 'bye' });
    room = null;
    clearInterval(old.beat);
    if (old.again !== null) clearTimeout(old.again);
    old.channel.close?.();
  }

  return {
    open(number: unknown): CrazyLiveOpened {
      const place = options.place(), name = isCrazyRoomNumber(number) ? nameOf(place, number) : null;
      if (!place || !name) return { ok: false, why: 'off' };
      const usage = options.usage(place.userId);
      if (crazyShare(usage, options.now()).pace !== 'normal') return { ok: false, why: 'spent' };
      close();
      const channel = options.openChannel(name);
      if (!channel) return { ok: false, why: 'off' };
      const live = new CrazyLiveRoom({
        me: createUuid().slice(0, 8), user: place.userId, usage, event: options.event, now: options.now,
        out: (payload) => { if (!at.up) return null; channel.postMessage(payload); return Promise.resolve(true); },
      });
      const at: Room = { userId: place.userId, name, live, channel, up: true, again: null, beat: setInterval(() => live.beat(), CRAZY_LIVE.tick) };
      room = at;
      live.setPeople(place.people);
      channel.addEventListener('message', ({ data }) => { if (room === at && at.up) live.message(data); });
      options.event({ t: 'up' });
      return { ok: true, me: live.me };
    },
    send(note: unknown): void { room?.live.send(note); },
    close,
    share: (userId: string): CrazyShare => crazyShare(options.usage(userId), options.now()),
    /** 출입이 달라졌다. 방이 아직 그 방이면 명단만 고치고, 아니면 닫는다. */
    settle(): void {
      if (!room) return;
      const place = options.place();
      if (place && place.userId === room.userId && room.name.startsWith(`${CRAZY_LIVE_PREVIEW_CHANNEL}${place.room}:`)) { room.live.setPeople(place.people); return; }
      close();
      options.event({ t: 'closed' });
    },
    /** 이 창의 줄을 잠깐 끊는다. ms 뒤 스스로 다시 붙는다. */
    cut(ms: number = CUT): void {
      const at = room;
      if (!at?.up) return;
      at.up = false;
      options.event({ t: 'down' });
      at.again = setTimeout(() => { at.again = null; at.up = true; options.event({ t: 'up' }); }, ms);
    },
  };
}
