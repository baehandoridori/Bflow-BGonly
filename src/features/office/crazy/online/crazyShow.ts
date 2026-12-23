/**
 * 인터넷 판을 보기 좋게 다듬는다. 남의 키는 늘 조금 늦게 오므로 보이는 판은 지난 틱까지 자주 고쳐 돌려진다(crazySync.ts 의 mend). 고친 것을 그대로 그리면
 * 남이 툭툭 건너뛰고, 고쳐 돌린 사이에 생긴 일(남이 놓은 풍선 · 주운 아이템)은 소리도 말도 없이 지나간다. 그래서
 *
 *  - 고친 자리로 한 번에 옮기지 않고 몇 틱에 걸쳐 따라가게 한다.
 *  - 이미 보인 일은 다시 보이지 않고, 고쳐 돌리는 사이에 새로 생긴 일은 조금 늦게라도 보인다.
 *  - 남이 갇히는 것은 조금 기다렸다가 보인다. 마지막에 피한 키가 그 사이에 온다.
 *  - 이겼다 · 졌다는 말은 끝난 판이 확정된 뒤에 한 번만 한다.
 *
 * 규칙의 상태는 건드리지 않는다. 그릴 때 쓸 사본(shown)만 다르다.
 */
import type { CrazyEvent, CrazyMatch, CrazyOver, CrazyPlayer } from '../rules/types.ts';
import type { CrazyReplayed } from './crazySync.ts';

/** 어긋난 만큼이 한 틱마다 이만큼으로 줄어든다. 이보다(칸) 멀리 어긋났으면 바로 옮긴다. */
const EASE = 0.8, FAR = 1.2;
/** 고쳐 돌린 일이 이만큼(틱)보다 오래됐으면 이제 와서 보이지 않는다 · 같은 일로 볼 때의 차이 · 남이 갇힌 것을 보이기까지. */
const LATE = 45, SAME = 30, WAIT = 8;

/** 어디서 일어났는지까지 같아야 같은 일인 것들. 나머지는 누구의 일인지만 본다(고쳐 돌리면 자리는 조금 달라질 수 있다). */
const PLACED: ReadonlySet<CrazyEvent['t']> = new Set<CrazyEvent['t']>(['push', 'gulp', 'treasure', 'land', 'peel', 'drop', 'boom', 'break', 'crack', 'burn', 'pick', 'splat', 'stink', 'harden']);

function nameOf(e: CrazyEvent): string {
  const who = 'seat' in e ? e.seat : '', where = PLACED.has(e.t) && 'x' in e && 'z' in e ? `${Math.round(e.x)},${Math.round(e.z)}` : 'ring' in e ? e.ring : '';
  return `${e.t} ${who} ${where}`;
}

/** 보였거나 보일 일. */
interface Told { name: string; tick: number }

export class CrazyShow {
  /** 그릴 판. */
  shown: CrazyMatch;
  /** 이 PC 가 누르는 자리인지. 늦게 올 키가 없다. */
  private readonly near: (seat: number) => boolean;
  private off: { x: number; z: number }[];
  private told: Told[] = [];
  /** 고쳐 돌린 사이에 새로 생겨 다음 틱에 보일 것 · 조금 기다렸다가 보일 것. */
  private fresh: CrazyEvent[] = [];
  private held: { event: Extract<CrazyEvent, { t: 'caught' }>; due: number; told: Told }[] = [];
  private ended = false;

  constructor(match: CrazyMatch, near: (seat: number) => boolean) {
    this.near = near; this.off = match.players.map(() => ({ x: 0, z: 0 }));
    this.shown = match; this.shown = this.dress(match);
  }

  private unsure(p: CrazyPlayer, tick: number): boolean { return p.state === 'caught' && tick - p.caughtAt < WAIT && !this.near(p.seat); }

  private dress(match: CrazyMatch): CrazyMatch {
    return {
      ...match, over: this.ended ? match.over : null,
      players: match.players.map((p) => { const { x, z } = this.off[p.seat]; return { ...p, x: p.x + x, z: p.z + z, state: this.unsure(p, match.tick) ? 'on' : p.state }; }),
    };
  }

  /** 새 일을 적고, 지금 보일 것이면 list 에 넣는다. */
  private note(event: CrazyEvent, tick: number, list: CrazyEvent[]): Told {
    const told = { name: nameOf(event), tick };
    this.told.push(told);
    if (event.t === 'caught' && !this.near(event.seat)) this.held.push({ event, due: tick + WAIT, told });
    else list.push(event);
    return told;
  }

  /** 판이 고쳐졌다. match 는 고친 뒤의 것이고, 틱은 그대로거나 앞으로 갔다. */
  mended(match: CrazyMatch, replayed: readonly CrazyReplayed[]): void {
    for (const p of match.players) {
      const was = this.shown.players[p.seat], x = was.x - p.x, z = was.z - p.z, near = Math.abs(x) + Math.abs(z) <= FAR && (was.state === p.state || this.unsure(p, match.tick));
      this.off[p.seat] = near ? { x, z } : { x: 0, z: 0 };
    }
    const used = new Set<Told>();
    for (const { tick, event } of replayed) {
      if (event.t === 'over' || tick < match.tick - LATE) continue;
      const name = nameOf(event), old = this.told.filter((one) => one.name === name && !used.has(one) && Math.abs(one.tick - tick) <= SAME).sort((a, b) => Math.abs(a.tick - tick) - Math.abs(b.tick - tick))[0];
      if (old) { old.tick = tick; used.add(old); } else used.add(this.note(event, tick, this.fresh));
    }
    this.shown = this.dress(match);
  }

  /** 한 틱을 넘겼다. 지금 보일 일을 준다. over 는 확정된 판의 끝이다(아직이면 null). */
  stepped(match: CrazyMatch, events: readonly CrazyEvent[], over: CrazyOver | null): readonly CrazyEvent[] {
    const out = this.fresh, { tick } = match;
    this.fresh = [];
    for (const event of events) if (event.t !== 'over') this.note(event, tick, out);
    this.held = this.held.filter(({ event, due, told }) => {
      if (tick < due) return true;
      if (match.players[event.seat].state === 'caught') out.push(event);
      else this.told = this.told.filter((one) => one !== told); // 피했다. 보이지 않았으므로 나중에 갇히면 그때 보인다
      return false;
    });
    if (over && match.over && !this.ended) { this.ended = true; out.push({ t: 'over', winner: over.winner }); }
    this.told = this.told.filter((one) => one.tick > tick - LATE - SAME);
    for (const off of this.off) { off.x *= EASE; off.z *= EASE; }
    this.shown = this.dress(match);
    return out;
  }
}
