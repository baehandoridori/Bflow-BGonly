import { useLayoutEffect, useRef, useState } from 'react';
import { Crown, Snowflake } from 'lucide-react';
import { officeRoomAt } from '../domain/officeGrid';
import type { OfficeGrid } from '../domain/officeGrid';
import { createOfficeWalker, sendOfficeWalker, walkOffice } from '../domain/officeMove';
import type { OfficeWalker } from '../domain/officeMove';
import type { OfficeStage } from '../render/OfficeStage';
import { openFreezeChannel } from './rooms';
import type { ClubRoom } from './rooms';
import { RUN, ICE, OUT, CARRIED, FLYING, FREEZE_MS, body, spawn, contact, distance, freeze, freezeLineup, freezeOutcome,
  acceptSpot, flightAt, FreezeRequest, isIndoor, liftOrThrow, stepFreeze, targetOf } from './freezeGame';
import type { Packet, Player, Point, Event as IceEvent } from './freezeGame';
import type { FreezeWinner } from './clubRules';
import { FreezeMotion } from './freezeMotion';
import './freeze.css';

type Bot = { index: number; walker: OfficeWalker; thinkAt: number };
type Hud = { time: number; status: number[]; target: number; note: string };

/** 사무실의 기존 걷기와 같은 칸을 쓴다. 야외와 벽·가구 안쪽을 목적지에서 제외한다. */
function indoorGoals(grid: OfficeGrid) {
  const result: Point[] = [];
  for (let i = 0; i < grid.walkable.length; i++) {
    if (!grid.walkable[i] || grid.rooms[grid.cells[i]]?.kind === 'terrace') continue;
    result.push({ x: grid.x0 + (i % grid.w) + 0.5, z: grid.z0 + Math.floor(i / grid.w) + 0.5 });
  }
  return result;
}

function steer(bot: Bot, grid: OfficeGrid, goals: Point[], all: Player[], rescue: Player | undefined, now: number) {
  const w = bot.walker, hunter = all[0];
  const chased = distance(w, hunter) < 5;
  w.speed = rescue ? 3.95 : chased ? 3.4 : 2.6;
  bot.thinkAt = now + (chased ? 420 : 850) + bot.index * 24;
  const routes: { to: Point; score: number }[] = [];
  if (rescue) routes.push({ to: rescue, score: 100 });
  const angle = bot.index * 2.4 + Math.floor(now / 2400) * 1.7;
  const dx = Math.cos(angle), dz = Math.sin(angle);
  for (const to of goals) {
    const d = distance(w, to);
    if (d < 1.5 || d > 5.5) continue;
    const separation = Math.min(8, distance(to, hunter));
    const forward = (to.x - w.x) * dx + (to.z - w.z) * dz;
    const score = (chased ? 2 : 0.35) * separation + forward * 0.62 - Math.abs(d - 4);
    routes.push({ to, score });
  }
  routes.sort((a, b) => b.score - a.score);
  for (const { to } of routes.slice(0, 6)) {
    if (!sendOfficeWalker(w, grid, to.x, to.z)) continue;
    if (!w.path.some((p) => grid.rooms[officeRoomAt(grid, Math.floor(p.x), Math.floor(p.z))]?.kind === 'terrace')) return;
    w.path = [];
    w.goal = null;
  }
}

/**
 * 연습 상대가 술래일 때(v1.170.0 — 술래를 무작위 · 지정으로 고를 수 있다): 얼지 않은 가장 가까운 도망자를 쫓는다. 사람의 걷기(3.6)보다 조금
 * 느리고 달리기보다 훨씬 느리다 — 연습 판이다. 들기 · 던지기는 하지 않는다.
 */
function hunt(bot: Bot, grid: OfficeGrid, all: Player[], now: number) {
  const w = bot.walker;
  w.speed = 3.3;
  bot.thinkAt = now + 320;
  const prey = all.filter((p) => p.index && p.status === RUN && p.safeUntil <= now).sort((a, b) => distance(w, a) - distance(w, b))[0];
  if (!prey) { w.path = []; w.goal = null; return; }
  if (!sendOfficeWalker(w, grid, prey.x, prey.z)) return;
  if (w.path.some((p) => grid.rooms[officeRoomAt(grid, Math.floor(p.x), Math.floor(p.z))]?.kind === 'terrace')) { w.path = []; w.goal = null; }
}

export function FreezeRun({ room, me, stage, finish }: {
  room: ClubRoom; me: string; stage: OfficeStage; finish: (winner: FreezeWinner) => void;
}) {
  const names = useRef<(HTMLButtonElement | null)[]>([]);
  const area = useRef<HTMLElement>(null);
  const touch = useRef<() => void>(() => {});
  const complete = useRef(finish);
  complete.current = finish;
  // 판의 순서: 술래가 0번(freezeLineup). 판을 다루는 것(연습 상대 · 잡기 판정 · 판 소식)은 늘 방장이고(host), 술래는 그와 따로다(hunting).
  const lineup = freezeLineup(room.players, room.hunter);
  const mine = lineup.findIndex((p) => p.id === me);
  const host = room.host === me, hunting = mine === 0;
  const [hud, setHud] = useState<Hud>({ time: 60, status: room.players.map(() => RUN), target: -1, note: '' });

  useLayoutEffect(() => {
    if (mine < 0) return;
    const members = freezeLineup(room.players, room.hunter);
    const spots = stage.iceStart(mine, members.map(p => p.id));
    if (!spots) {
      setHud(v => ({ ...v, note:'실내에 출발 자리가 부족해요. 나가서 인원을 줄이거나 가구를 옮겨 주세요.' }));
      return;
    }
    const channel = openFreezeChannel<Packet>(room);
    const start = room.started || Date.now();
    let end = start + FREEZE_MS, last = Date.now(), lastSent = 0, lastNote = '', until = 0, done = false;
    let offset = 0, signature = '', retry = 0, raf = 0, previousFrame = performance.now();
    const request = new FreezeRequest();
    const all = spots.map(spawn);
    const seen = all.map((p) => ({ ...body(p.index, p), id: members[p.index].id, lift: 0, roll: 0, frozen: false, blocked: false }));
    // 내 캐릭터와 방장이 직접 움직이는 연습 상대는 통신을 기다리지 않는다.
    const motion = all.map(p => p.index === mine || (host && members[p.index].bot) ? null : new FreezeMotion(p, previousFrame));
    const useOfficeWalks = members.some((p,i) => i !== mine && !p.bot);
    const received = all.map(() => 0);
    const bots: Bot[] = host ? all.filter(p => p.index && members[p.index].bot)
      .map(p => ({ index:p.index, walker:createOfficeWalker(p), thinkAt:start + p.index * 95 })) : [];
    // 연습 상대가 술래면 방장의 화면이 움직인다. 도망자가 흩어지도록 1.5초 늦게 쫓기 시작한다.
    const chaser: Bot | null = host && members[0].bot ? { index:0, walker:createOfficeWalker(all[0]), thinkAt:start + 1500 } : null;
    let grid = stage.iceWorld()!.grid, goals = host ? indoorGoals(grid) : [];

    function announce(event: IceEvent | null) {
      if (!event) return;
      lastNote = members[event.who].name + ' ' + event.kind;
      until = Date.now() + 1300;
    }
    // 실시간 통로 예산을 위해 바뀐 위치나 동작만 보내고, 멈춘 뒤 한 번 더 보낸다.
    function send(now: number, immediate = false) {
      if (!immediate && now - lastSent < 365) return;
      const packet: Packet = host
        ? { type:'state', started:room.started, seq:now, id:me, players:all, end, at:now }
        : { type:'walk', started:room.started, seq:now, id:me, pose:body(mine, all[mine]), ice:request.number };
      const key = JSON.stringify(packet.type === 'state' ? packet.players : [packet.pose, packet.ice]);
      if (signature === key && !immediate) {
        if (!retry || now < retry) return;
        retry = 0;
      } else {
        signature = key; retry = request.waiting ? 0 : now + 750;
      }
      lastSent = now;
      channel.postMessage(packet);
    }
    function advance(now: number, dt: number) {
      if (chaser) {
        if (now >= chaser.thinkAt) hunt(chaser, grid, all, now);
        walkOffice(chaser.walker, grid, { x: 0, z: 0 }, dt);
        Object.assign(all[0], body(0, chaser.walker));
      }
      const rescue = new Map<number, Player>();
      for (const frozen of all) {
        if (frozen.status !== ICE || now - frozen.since < 450 || distance(frozen, all[0]) < 2.1) continue;
        const helper = bots.filter(b => all[b.index].status === RUN && !rescue.has(b.index))
          .sort((a, b) => distance(a.walker, frozen) - distance(b.walker, frozen))[0];
        if (helper) rescue.set(helper.index, frozen);
      }
      for (const bot of bots) {
        const actor = all[bot.index];
        if (actor.status !== RUN) continue;
        if (rescue.has(bot.index) && bot.thinkAt > now + 500) bot.thinkAt = now;
        if (now >= bot.thinkAt) steer(bot, grid, goals, all, rescue.get(bot.index), now);
        walkOffice(bot.walker, grid, { x: 0, z: 0 }, dt);
        Object.assign(actor, body(actor.index, bot.walker));
        // 남은 한 명은 얼어 버리면 도울 동료가 없으므로 도망간다.
        if (actor.safeUntil <= now && contact(grid, actor, all[0], 1.36) && distance(actor, all[0]) > 0.78
          && all.some(p => p.index > 0 && p !== actor && p.status === RUN)) announce(freeze(actor, now));
      }
      for (const event of stepFreeze(grid, all, now)) {
        announce(event);
        if (event.kind === '땡!') {
          const bot = bots.find(b => b.index === event.who);
          if (bot) { bot.walker = createOfficeWalker(all[bot.index]); bot.thinkAt = 0; }
        }
      }
    }

    function tick() {
      if (done) return;
      const now = Date.now(), world = stage.iceWorld();
      if (!world) return;
      if (grid !== world.grid) { grid = world.grid; goals = host ? indoorGoals(grid) : []; }
      if (all[mine].status === RUN && !seen[mine].blocked) Object.assign(all[mine], body(mine, world.walker));
      if (host) {
        if (now < end) advance(now, Math.min((now - last) / 1000, 0.16));
        const result = freezeOutcome(all, end - now);
        if (result) {
          done = true;
          complete.current(result.winner);
          return;
        }
      }
      last = now;
      const ack = request.poll(now);
      if (ack === 'timeout') {
        all[mine].status = RUN;
        lastNote = hunting ? '방장에게서 응답이 없어요. F로 다시 시도하세요.' : '방장에게서 응답이 없어 얼음을 취소했어요. F로 다시 시도하세요.';
        until = now + 2800;
      }
      send(now, ack === 'retry' || ack === 'timeout');
      const time = Math.min(60, Math.max(0, Math.ceil((end - now - offset) / 1000)));
      const target = hunting ? targetOf(grid, all) : -1;
      const status = all.map(p => p.status), note = ack === 'waiting' ? (hunting ? '들기 요청을 다시 보내고 있어요…' : '얼음 요청을 다시 보내고 있어요…') : until > now ? lastNote : '';
      setHud(v => v.time === time && v.target === target && v.note === note && v.status.every((s,i)=>s===status[i])
        ? v : { time, target, status, note });
    }

    channel.onmessage = ({ data }: MessageEvent<Packet>) => {
      if (!data || done || data.started !== room.started || !Number.isFinite(data.seq)) return;
      if (host && data.type === 'walk') {
        // 방장이 아닌 사람의 걸음. 통로가 적은 번호(pose.index)는 방의 순서라 판의 순서(i)로 바꿔 쓴다 — 술래가 방장이면 둘이 같다.
        const i = members.findIndex(p => !p.bot && p.id === data.id), pose = data.pose;
        if (i < 0 || members[i].id === room.host || data.seq <= received[i] || !pose || !acceptSpot(grid, pose)
          || !['U','D','L','R'].includes(pose.dir) || !Number.isFinite(pose.walkT)
          || !Number.isSafeInteger(data.ice) || data.ice < 0) return;
        const p = all[i], now = Date.now();
        received[i] = data.seq;
        if (p.status === RUN && data.ice >= p.ice && now - p.since > 220) Object.assign(p, body(i, pose));
        if (data.ice > p.ice) {
          p.ice = data.ice;
          // 요청 번호가 오르면: 도망자는 얼음, 방장이 아닌 술래는 곁의 얼음을 들기 · 던지기(판정은 방장의 판에서).
          announce(i === 0 ? liftOrThrow(grid, all, targetOf(grid, all), now) : freeze(p, now));
          send(now, true);
        } else if (data.ice < p.ice || (p.ice && p.status !== RUN)) {
          // 확인 응답만 유실된 경우, 다음 전송 시간에 방장의 판정을 다시 알려 준다.
          retry = now;
        }
      } else if (!host && data.type === 'state' && data.id === room.host && data.seq > received[0]
        && data.players?.length === all.length && data.players.every((p,i) => p?.index === i && acceptSpot(grid, p)
          && [RUN, ICE, OUT, CARRIED, FLYING].includes(p.status) && (p.status !== FLYING || (p.launch && acceptSpot(grid,p.launch)
            && ['U','D','L','R'].includes(p.launch.dir))))) {
        received[0] = data.seq;
        offset = data.at - Date.now(); end = data.end;
        for (const p of data.players) {
          const prev = all[p.index];
          if (p.index === mine && !request.accept(p)) continue;
          if (p.status !== prev.status && p.index) announce({ who:p.index, kind: p.status === OUT ? '잡힘!' :
            p.status === RUN ? '땡!' : p.status === CARRIED ? '들기' : p.status === FLYING ? '던지기' : '얼음!' });
          if (p.index === mine && p.status === RUN && prev.status === RUN) continue;
          all[p.index] = p;
        }
      }
    };
    touch.current = () => {
      if (done) return;
      const now = Date.now(), own = all[mine];
      if (host && hunting) {
        const event = liftOrThrow(grid, all, targetOf(grid, all), now);
        if (!event) return;
        announce(event);
      } else if (hunting) {
        // 방장이 아닌 술래: 들기 · 던지기를 방장에게 청한다(요청 번호를 올린 걸음 소식). 판은 방장의 답으로 바뀐다.
        if (targetOf(grid, all) < 0 || request.waiting) return;
        request.begin(now);
      } else if (host) {
        // 방장이 도망자: 판을 다루는 것이 나이므로 바로 언다.
        if (own.status !== RUN) return;
        const world = stage.iceWorld(); if (!world) return;
        Object.assign(own, body(mine, world.walker));
        announce(freeze(own, now));
      } else {
        if (own.status !== RUN) return;
        const world = stage.iceWorld(); if (!world) return;
        Object.assign(own, body(mine, world.walker));
        request.begin(now);
        announce(freeze(own, now));
      }
      send(now, true);
    };
    const key = (event: KeyboardEvent) => {
      if (event.code !== 'KeyF' || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable ||
        event.target.closest('input,textarea,select,[role="dialog"],[role="textbox"]'))) return;
      if (area.current?.parentElement?.querySelector('[role="dialog"]')) return;
      event.preventDefault(); event.stopImmediatePropagation();
      if (!event.repeat) touch.current();
    };
    const draw = () => {
      if (done) return;
      const now = Date.now() + offset, frame = performance.now();
      const dt = (frame - previousFrame) / 1000;
      const moves = useOfficeWalks ? stage.iceMoves() : [];
      previousFrame = frame;
      const bounds = area.current?.getBoundingClientRect();
      for (const p of all) {
        const v = seen[p.index];
        const track = motion[p.index];
        if (track) track.draw(grid, v, p, frame, dt, moves.find(m => m.u === v.id));
        else {
          v.x = p.x; v.z = p.z; v.dir = p.dir; v.walkT = p.walkT; v.moving = p.moving;
        }
        v.blocked = p.status !== RUN;
        v.frozen = v.blocked && p.status !== OUT;
        v.lift = 0; v.roll = 0;
        if (p.status === CARRIED) {
          v.x = seen[0].x; v.z = seen[0].z; v.lift = 1.48;
        } else if (p.status === FLYING && p.launch) {
          const flight = flightAt(grid, p, now);
          if (isIndoor(grid, flight)) {
            v.x = flight.x; v.z = flight.z; v.lift = flight.lift; v.roll = flight.roll;
          }
        }
        const el = names.current[p.index];
        if (!el || !bounds) continue;
        const label = stage.iceLabel(v.x, v.z, v.lift);
        el.hidden = !label;
        if (!label) continue;
        const x = Math.max(bounds.left + 60, Math.min(bounds.right - 60, label.x));
        const center = Math.abs(x - (bounds.left + bounds.right) / 2) < 158;
        const y = Math.max(bounds.top + (center || x > bounds.right - 120 ? 103 : 53),
          Math.min(bounds.bottom - (center ? 95 : 8), label.y - 8));
        const edge = x !== label.x || y !== label.y - 8;
        el.toggleAttribute('data-edge', edge);
        if (edge) el.style.setProperty('--ice-point', Math.atan2(label.y - 8 - y, label.x - x) + 'rad');
        el.style.transform = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0) translate(-50%,-100%)';
      }
      stage.icePeers(seen);
      raf = requestAnimationFrame(draw);
    };
    window.addEventListener('keydown', key, true);
    tick(); draw();
    const timer = window.setInterval(tick, 33);
    return () => {
      done = true;
      window.removeEventListener('keydown', key, true);
      window.clearInterval(timer); cancelAnimationFrame(raf);
      channel.close();
      stage.iceStop();
    };
  }, [room.id, room.host, room.hunter, room.started, me, mine, stage, host]);

  const active = hud.status.slice(1).filter(s => s === RUN).length;
  const out = hud.status[mine] === OUT, iced = !out && hud.status[mine] !== RUN;
  const held = hud.status[hud.target] === CARRIED;
  const hint = hunting ? (held ? '움직여 방향을 정한 뒤 F로 던져요.' : '도망자에게 닿으면 잡고, 얼음 곁에서 F로 들어요.')
    : out ? '잡혔어요. 남은 동료의 경기를 지켜보세요.'
    : iced ? '얼음! 동료가 닿아야 다시 움직일 수 있어요.'
    : active === 1 ? '마지막 도망자예요. 지금 얼면 구해 줄 사람이 없어 술래가 이겨요.'
    : '잡히기 전에 F로 얼음! 얼어 있는 동료에 닿으면 땡!';
  return (
    <section className="freeze-run" aria-label="얼음땡" ref={area}>
      <div className="freeze-hud">
        <span>{hunting ? <Crown size={15} aria-hidden /> : <Snowflake size={15} aria-hidden />}
          {hunting ? '술래' : out ? '탈락' : iced ? '얼음' : '도망자'}</span>
        <b role="timer" data-last={hud.time <= 10 || undefined}>{hud.time === 60 ? '1:00' : '0:' + String(hud.time).padStart(2, '0')}</b>
        <span>도망 중 {active}/{lineup.length - 1}</span>
      </div>
      <p className="freeze-tip" role="status">{hud.note || hint}</p>
      {lineup.map((p, index) => {
        const status = hud.status[index], caught = status === OUT, frozen = !caught && status !== RUN;
        // 누를 수 없는 이름표는 끄지(disabled) 않고 aria-disabled 로 둔다. 이름표는 키보드로 고르지 않는다(tabIndex -1) — F 와 아래 단추가
        // 같은 일을 하고, 포커스가 이름표에 남으면 그동안 방향키가 무대로 가지 않는다.
        const idle = hud.target !== index;
        return (
          <button type="button" key={p.id} className="freeze-label" ref={el => { names.current[index] = el; }}
            data-role={index === 0 ? 'hunter' : caught ? 'out' : frozen ? 'ice' : 'runner'}
            data-mine={index === mine || undefined} aria-disabled={idle || undefined} tabIndex={-1}
            onMouseDown={event => event.preventDefault()} onClick={() => { if (idle) return; touch.current(); }}>
            <small>얼음땡 플레이 중</small>
            <span>{!index ? <Crown size={12} aria-hidden /> : frozen ? <Snowflake size={12} aria-hidden /> : null}
              {p.name}{index === mine ? ' (나)' : ''}{caught ? ' · 탈락' : frozen ? ' · 얼음' : ''}</span>
          </button>
        );
      })}
      {(hunting ? hud.target >= 0 : !out && !iced) && <button type="button" className="freeze-touch"
        onMouseDown={event => event.preventDefault()} onClick={event => { touch.current(); event.currentTarget.blur(); }}>
        <kbd>F</kbd> {hunting ? lineup[hud.target]?.name + (held ? ' 던지기' : ' 들기') : '얼음!'}
      </button>}
    </section>
  );
}
