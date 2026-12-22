import { useLayoutEffect, useRef, useState } from 'react';
import { Crown, Snowflake } from 'lucide-react';
import { officeRoomAt } from '../domain/officeGrid';
import type { OfficeGrid } from '../domain/officeGrid';
import { OFFICE_RUN_SPEED, createOfficeWalker, sendOfficeWalker, walkOffice } from '../domain/officeMove';
import type { OfficeWalker } from '../domain/officeMove';
import { OFFICE_PLAY } from '../domain/officePlay';
import { recordActivity } from '../domain/activityRecords';
import type { OfficeStage } from '../render/OfficeStage';
import { openFreezeChannel } from './rooms';
import type { ClubRoom } from './rooms';
import { RUN, ICE, OUT, CARRIED, FLYING, SLIDE, PIPE, ACT, DASHED, PIPED, SMOG, TRICK, FREEZE_BEAT, FREEZE_LEAD, FREEZE_MS, aimsAtToilet, body, spawn,
  contact, distance, eventOf, freeze, freezeLineup, freezeOutcome, acceptSpot, flightAt, FreezeRequest, isIndoor, middle, perform, pipeAt, roams, stepFreeze, targetOf,
  toiletNear } from './freezeGame';
import type { Act, Body, Mark, Packet, Player, Point, Tricks, Event as IceEvent } from './freezeGame';
import type { FreezeWinner } from './clubRules';
import { FreezeFollow, FreezeMotion } from './freezeMotion';
import { FreezeSigns, GHOST, freezeCall, type FreezeCall, type FreezeNews } from './FreezeSigns';
import './freeze.css';

/** 탈락한 사람이 바닥에 눕는 각과 높이(domain/officePlay.ts 의 누운 모습과 같다). */
const OUT_ROLL = Math.PI / 2, OUT_LIFT = OFFICE_PLAY.lie;

/** 유령이 떠 있는 높이. 동료가 들려 가도 연습 상대는 이만큼 기다렸다 구하러 온다(술래가 변기까지 걸을 틈). */
const GHOST_LIFT = .2, BRAVE = 1500;
/** 유령은 판정에 걸리지 않으므로 자리를 드물게 알린다(사무실의 걷기 소식이 그 사이를 그린다). */
const GHOST_BEAT = 1000;

type Bot = { index: number; walker: OfficeWalker; thinkAt: number; rush?: number };
/**
 * count: 술래가 눈을 감고 세는 남은 초(0 이면 뛰는 중). status 는 판의 상태에 GHOST(일어난 유령)를 더한 것이다.
 * trick: 지금 G 로 할 수 있는 일. wait: 유령이 다시 뿌리기까지 남은 초. sink: 지금 던지면 변기에 빠진다. slow: 술래가 콜록거린다. dark: 정전.
 */
type Hud = { time: number; count: number; status: number[]; target: number; note: string;
  trick: { act: Act; label: string } | null; wait: number; sink: boolean; slow: boolean; dark: boolean };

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
function hunt(bot: Bot, grid: OfficeGrid, all: Player[], now: number, slow: boolean) {
  const w = bot.walker;
  w.speed = slow ? 1.7 : 3.3;
  bot.thinkAt = now + 320;
  const prey = all.filter((p) => p.index && p.status === RUN && p.safeUntil <= now).sort((a, b) => distance(w, a) - distance(w, b))[0];
  if (!prey) { w.path = []; w.goal = null; return; }
  if (!sendOfficeWalker(w, grid, prey.x, prey.z)) return;
  if (w.path.some((p) => grid.rooms[officeRoomAt(grid, Math.floor(p.x), Math.floor(p.z))]?.kind === 'terrace')) { w.path = []; w.goal = null; }
}

/** 유령이 된 연습 상대: 술래 둘레를 떠돈다(구름은 advance 가 가까울 때 뿌린다). */
function haunt(bot: Bot, grid: OfficeGrid, goals: Point[], all: Player[], now: number) {
  const w = bot.walker, turn = bot.index * 2.1 + Math.floor(now / 1900) * 2.4;
  w.speed = 2.9;
  bot.thinkAt = now + 900 + bot.index * 60;
  const at = { x: all[0].x + Math.cos(turn) * 2.4, z: all[0].z + Math.sin(turn) * 2.4 };
  const to = goals.reduce<Point | null>((best, p) => (!best || distance(p, at) < distance(best, at) ? p : best), null);
  if (to) sendOfficeWalker(w, grid, to.x, to.z);
}

export function FreezeRun({ room, me, stage, finish }: {
  room: ClubRoom; me: string; stage: OfficeStage; finish: (winner: FreezeWinner) => void;
}) {
  const names = useRef<(HTMLButtonElement | null)[]>([]);
  const area = useRef<HTMLElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const touch = useRef<(what: 'f' | 'g') => void>(() => {});
  const complete = useRef(finish);
  complete.current = finish;
  // 판의 순서: 술래가 0번(freezeLineup). 판을 다루는 것(연습 상대 · 잡기 판정 · 판 소식)은 늘 방장이고(host), 술래는 그와 따로다(hunting).
  const lineup = freezeLineup(room.players, room.hunter);
  const mine = lineup.findIndex((p) => p.id === me);
  const host = room.host === me, hunting = mine === 0;
  const [hud, setHud] = useState<Hud>({ time: 60, count: Math.ceil(FREEZE_LEAD / 1000), status: room.players.map(() => RUN), target: -1, note: '',
    trick: null, wait: 0, sink: false, slow: false, dark: false });
  const [call, setCall] = useState<FreezeCall | null>(null);
  const [news, setNews] = useState<FreezeNews[]>([]);
  /** 큰 글 · 소식의 열쇠. 판을 다시 붙여도 앞의 것과 겹치지 않는다. */
  const newsKey = useRef(0);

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
    // 방장이 끝나는 때를 정한다. 그 1분 앞까지는 술래가 눈을 감고 센다. 방장의 첫 소식이 오기 전의 참가자는 자기 시계로 센다.
    let end = (host ? start : Date.now()) + FREEZE_LEAD + FREEZE_MS, last = Date.now(), lastSent = 0, lastNote = '', until = 0, done = false;
    let urgent = false, count = -1;
    let offset = 0, signature = '', retry = 0, raf = 0, previousFrame = performance.now();
    const request = new FreezeRequest();
    // 기믹(v1.177.0). act 는 요청 번호에 붙여 보낸 일, puffReady 는 유령인 내가 다시 뿌릴 수 있는 때, mist 는 방장의 답이 올 때까지 먼저 그리는 내 구름.
    const tricks: Tricks | null = room.tricks ? { marks: [], slow: 0 } : null;
    let act: Act = ACT.main, puffReady = 0, mist: Mark | null = null, dark = false;
    const poured = new Map<string, number>();
    const all = spots.map(spawn);
    // 세는 동안에는 잡히지 않는다.
    if (host) for (const p of all) p.safeUntil = end - FREEZE_MS;
    const seen = all.map((p) => ({ ...body(p.index, p), id: members[p.index].id, lift: 0, roll: 0, frozen: false, blocked: false, ghost: false, small: 1, gone: false }));
    // 내 캐릭터와 방장이 직접 움직이는 연습 상대는 통신을 기다리지 않는다.
    const motion = all.map(p => p.index === mine || (host && members[p.index].bot) ? null : new FreezeMotion(p, previousFrame));
    const useOfficeWalks = members.some((p,i) => i !== mine && !p.bot);
    const received = all.map(() => 0);
    // 방장: 참가자가 알린 마지막 자리와, 그 자리로 가려낸 '지금 화면에 보이는 걸음'. 잡기는 보이는 자리로 판정한다.
    const told: (Body | null)[] = all.map(() => null);
    const walks = all.map(() => new FreezeFollow());
    const bots: Bot[] = host ? all.filter(p => p.index && members[p.index].bot)
      .map(p => ({ index:p.index, walker:createOfficeWalker(p), thinkAt:start + p.index * 95 })) : [];
    // 연습 상대가 술래면 방장의 화면이 움직인다. 다 센 뒤에 쫓기 시작한다.
    const chaser: Bot | null = host && members[0].bot ? { index:0, walker:createOfficeWalker(all[0]), thinkAt:end - FREEZE_MS } : null;
    let { grid, sinks, door } = stage.iceWorld()!, goals = host ? indoorGoals(grid) : [];

    function announce(event: IceEvent | null) {
      if (!event) return;
      lastNote = members[event.who].name + ' ' + event.kind;
      until = Date.now() + 1300;
      urgent = true;
      const key = ++newsKey.current, own = freezeCall(event.kind, event.who === mine, hunting, key, !!tricks);
      if (own) setCall(own);
      if (!members.some(p => p.bot) && (event.kind === '퐁당!' || event.kind === '변기로!')) {
        if (event.who === mine) recordActivity(me, 'sunk');
        else if (hunting && event.kind === '퐁당!') recordActivity(me, 'plumb');
      }
      if (event.kind !== '던지기') setNews(list => [...list.slice(-2), { key, name: members[event.who].name, kind: event.kind }]);
    }
    // 실시간 통로 예산을 위해 바뀐 위치나 동작만 보내고, 멈춘 뒤 한 번 더 보낸다.
    function send(now: number, immediate = false) {
      if (!immediate && now - lastSent < (!host && all[mine].status === OUT ? GHOST_BEAT : FREEZE_BEAT)) return;
      const packet: Packet = host
        ? { type:'state', started:room.started, seq:now, id:me, players:all, end, at:now, ...(tricks ?? {}) }
        : { type:'walk', started:room.started, seq:now, id:me, pose:body(mine, all[mine]), ice:request.number, ...(tricks ? { act } : {}) };
      const key = JSON.stringify(packet.type === 'state' ? [packet.players, packet.marks, packet.slow] : [packet.pose, packet.ice]);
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
        const slow = !!tricks && now < tricks.slow;
        if (now >= chaser.thinkAt || (slow && chaser.walker.speed > 2)) hunt(chaser, grid, all, now, slow);
        walkOffice(chaser.walker, grid, { x: 0, z: 0 }, dt);
        Object.assign(all[0], body(0, chaser.walker));
      }
      const rescue = new Map<number, Player>();
      const held = tricks ? all.find(p => p.status === CARRIED) : undefined;
      for (const frozen of all) {
        // 술래에게 들린 동료도 구하러 간다: 술래에 닿으면 떨어뜨린다(기믹이 있는 판).
        if (frozen === held ? now - frozen.since < BRAVE : frozen.status !== ICE || now - frozen.since < 450 || distance(frozen, all[0]) < 2.1) continue;
        const helper = bots.filter(b => all[b.index].status === RUN && !rescue.has(b.index))
          .sort((a, b) => distance(a.walker, frozen) - distance(b.walker, frozen))[0];
        if (helper) rescue.set(helper.index, frozen);
      }
      for (const bot of bots) {
        const actor = all[bot.index];
        if (tricks && actor.status === OUT && roams(actor, now, true)) {
          if (now >= bot.thinkAt) haunt(bot, grid, goals, all, now);
          walkOffice(bot.walker, grid, { x: 0, z: 0 }, dt);
          Object.assign(actor, body(actor.index, bot.walker));
          if (now - actor.since > 3000 + bot.index * 900 && distance(actor, all[0]) < 3) perform(grid, all, bot.index, ACT.puff, now, tricks);
          continue;
        }
        if (actor.status !== RUN) continue;
        if (rescue.has(bot.index) && bot.thinkAt > now + 500) bot.thinkAt = now;
        if (now >= bot.thinkAt) steer(bot, grid, goals, all, rescue.get(bot.index), now);
        if (tricks && !held && actor.safeUntil <= now && contact(grid, actor, all[0], 2)) {
          // 술래가 바짝 붙으면 변기가 곁일 때는 뛰어들고, 아니면 한 번은 방구로 튀어 나간다.
          const dive = perform(grid, all, bot.index, ACT.dive, now, tricks, sinks, door);
          if (dive) { announce(dive); continue; }
          const dash = perform(grid, all, bot.index, ACT.dash, now, tricks);
          if (dash) { announce(dash); bot.rush = now + TRICK.dash; }
        }
        if (bot.rush) {
          bot.walker.speed = now < bot.rush ? OFFICE_RUN_SPEED * 1.6 : 3.4;
          if (now >= bot.rush) bot.rush = 0;
        }
        walkOffice(bot.walker, grid, { x: 0, z: 0 }, dt);
        Object.assign(actor, body(actor.index, bot.walker));
        // 남은 한 명은 얼어 버리면 도울 동료가 없으므로 도망간다.
        if (!held && !bot.rush && actor.safeUntil <= now && contact(grid, actor, all[0], 1.36) && distance(actor, all[0]) > 0.78
          && all.some(p => p.index > 0 && p !== actor && p.status === RUN)) announce(freeze(actor, now));
      }
      for (const event of stepFreeze(grid, all, now, tricks, sinks)) {
        announce(event);
        if (event.kind === '땡!' || event.kind === '푸하!' || event.kind === '잡힘!' || event.kind === '퐁당!') {
          const bot = bots.find(b => b.index === event.who);
          if (bot) { bot.walker = createOfficeWalker(all[bot.index]); bot.thinkAt = 0; bot.rush = 0; }
        }
      }
    }

    /** 지금 G 로 할 수 있는 일. now 는 판의 시각. */
    function offer(now: number, target: number): Hud['trick'] {
      if (!tricks || count > 0) return null;
      if (hunting) return target > 0 && all[target].status === ICE ? { act: ACT.push, label: members[target].name + ' 밀기' } : null;
      const own = all[mine];
      if (own.status === OUT) return roams(own, now, true) && Date.now() >= puffReady ? { act: ACT.puff, label: '구름 뿌리기' } : null;
      if (own.status !== RUN) return null;
      const toilet = own.used & PIPED ? null : toiletNear(own, sinks, tricks.marks, now);
      if (toilet && !toilet.clogged) return { act: ACT.dive, label: '변기로 탈출' };
      return own.used & DASHED ? null : { act: ACT.dash, label: '방구 가속' };
    }

    function tick() {
      if (done) return;
      const now = Date.now(), world = stage.iceWorld();
      if (!world) return;
      if (grid !== world.grid) { grid = world.grid; goals = host ? indoorGoals(grid) : []; }
      sinks = world.sinks; door = world.door;
      if (roams(all[mine], now + offset, !!tricks) && !seen[mine].blocked) Object.assign(all[mine], body(mine, world.walker));
      if (host) {
        const moves = useOfficeWalks ? stage.iceMoves() : [];
        for (const p of all) {
          const i = p.index, at = told[i];
          if (!roams(p, now, !!tricks)) { walks[i].reset(); told[i] = null; continue; }
          // 걸음을 믿을 수 없게 되면 그 사람이 마지막으로 알린 자리로 돌아간다.
          if (at) Object.assign(p, body(i, walks[i].pick(grid, at, moves.find(m => m.u === members[i].id), now) ?? at));
        }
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
        // 얼음은 내 화면에서 먼저 굳으므로 되돌린다. 다른 일은 방장의 답으로만 바뀌어 되돌릴 것이 없다.
        if (act === ACT.main) all[mine].status = RUN;
        lastNote = act !== ACT.main ? '방장에게서 응답이 없어요. G로 다시 시도하세요.' : hunting ? '방장에게서 응답이 없어요. F로 다시 시도하세요.' : '방장에게서 응답이 없어 얼음을 취소했어요. F로 다시 시도하세요.';
        until = now + 2800;
      }
      send(now, (host && urgent) || ack === 'retry' || ack === 'timeout');
      urgent = false;
      const time = Math.min(60, Math.max(0, Math.ceil((end - now - offset) / 1000)));
      // 센 수는 줄기만 한다: 늦게 온 방장의 소식이 시계를 조금 되돌려도 '시작'이 두 번 뜨거나 술래가 다시 묶이지 않는다.
      const left = Math.max(0, Math.ceil((end - FREEZE_MS - now - offset) / 1000)), next = count < 0 ? left : Math.min(count, left);
      if (next !== count) {
        if (count < 0) setCall(freezeCall('role', true, hunting, ++newsKey.current));
        else if (!next) setCall(freezeCall('go', true, hunting, ++newsKey.current));
        count = next;
      }
      const target = hunting ? targetOf(grid, all) : -1, clock = now + offset;
      if (tricks && !dark && !count && time <= TRICK.dark) setCall(freezeCall('dark', true, hunting, ++newsKey.current));
      dark = !!tricks && !count && time <= TRICK.dark;
      const status = all.map(p => (p.status === OUT && roams(p, clock, !!tricks) ? GHOST : p.status)), note = ack === 'waiting' ? '방장에게 다시 알리고 있어요…' : until > now ? lastNote : '';
      const shown: Hud = { time, count, target, status, note, dark, trick: offer(clock, target), slow: !!tricks && clock < tricks.slow,
        wait: status[mine] === GHOST ? Math.max(0, Math.ceil((puffReady - now) / 1000)) : 0,
        sink: !!tricks && target > 0 && status[target] === CARRIED && aimsAtToilet(grid, all[0], sinks) };
      setHud(v => JSON.stringify(v) === JSON.stringify(shown) ? v : shown);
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
        const roaming = roams(p, now, !!tricks);
        if (roaming && data.ice >= p.ice && now - p.since > 220) told[i] = body(i, pose);
        if (data.ice > p.ice) {
          // 얼음은 그 사람의 화면에서 이미 선 자리로 굳힌다(어림한 걸음의 자리면 그 화면에서 옆으로 튄다).
          if (roaming && told[i]) Object.assign(p, told[i]);
          p.ice = data.ice;
          // 요청 번호가 오르면: 도망자는 얼음, 방장이 아닌 술래는 곁의 얼음을 들기 · 던지기(판정은 방장의 판에서). 기믹은 함께 온 act 가 정한다.
          announce(perform(grid, all, i, tricks ? data.act ?? ACT.main : ACT.main, now, tricks, sinks, door));
          send(now, true);
        } else if (data.ice < p.ice || (p.ice && !roaming)) {
          // 확인 응답만 유실된 경우, 다음 전송 시간에 방장의 판정을 다시 알려 준다.
          retry = now;
        }
      } else if (!host && data.type === 'state' && data.id === room.host && data.seq > received[0]
        && data.players?.length === all.length && data.players.every((p,i) => p?.index === i && acceptSpot(grid, p)
          && [RUN, ICE, OUT, CARRIED, FLYING, ...(tricks ? [SLIDE, PIPE] : [])].includes(p.status)
          && (p.status !== PIPE || !!p.launch) && ((p.status !== FLYING && p.status !== SLIDE) || (p.launch && acceptSpot(grid,p.launch)
            && ['U','D','L','R'].includes(p.launch.dir))))) {
        received[0] = data.seq;
        offset = data.at - Date.now(); end = data.end;
        if (tricks) {
          const slow = data.slow ?? 0;
          if (slow > tricks.slow && slow > data.at) announce({ who:0, kind:'콜록!' });
          tricks.marks = data.marks ?? []; tricks.slow = slow;
          if (mist && tricks.marks.some(m => m.kind === mist!.kind && distance(m, mist!) < 1.5)) mist = null;
        }
        for (const p of data.players) {
          const prev = all[p.index];
          if (p.index === mine && !request.accept(p)) continue;
          announce(eventOf(prev, p));
          // 스스로 걷는 동안의 내 자리는 내 화면이 정한다. 쓴 것만 방장의 판을 따른다.
          if (p.index === mine && p.status === prev.status && roams(prev, data.at, !!tricks)) { prev.used = p.used; continue; }
          all[p.index] = p;
        }
      }
    };
    touch.current = (what) => {
      // 세는 동안에는 아무도 잡지 못하므로 도망자의 얼음도 받지 않는다(도망자가 하나뿐이면 얼자마자 진다).
      if (done || count > 0) return;
      const now = Date.now(), clock = now + offset, own = all[mine], target = hunting ? targetOf(grid, all) : -1;
      const todo = what === 'f' ? ACT.main : offer(clock, target)?.act;
      if (todo === undefined) return;
      if (hunting ? target < 0 : todo === ACT.main && own.status !== RUN) return;
      // 방장의 답을 기다리는 동안에는 같은 일을 겹쳐 청하지 않는다. 얼음만은 언제든 된다.
      if (!host && request.waiting && (hunting || todo !== ACT.main)) return;
      if (!hunting) {
        // 얼음 · 뿡 · 뛰어들기는 내 화면에서 지금 선 자리에서 한다.
        const world = stage.iceWorld(); if (!world) return;
        Object.assign(own, body(mine, world.walker));
      }
      if (host) {
        // 판을 다루는 것이 나이므로 바로 된다.
        const event = perform(grid, all, mine, todo, now, tricks, sinks, door);
        if (!event && todo !== ACT.puff) return;
        announce(event);
      } else {
        // 방장에게 청한다(요청 번호를 올린 걸음 소식). 얼음과 뿡은 내 화면에서 먼저 하고, 나머지는 방장의 답으로 바뀐다.
        request.begin(now, own.status === OUT);
        act = todo;
        if (todo === ACT.main && !hunting) announce(freeze(own, now));
        if (todo === ACT.dash) {
          own.used |= DASHED;
          announce({ who:mine, kind:'뿡!' });
          mist = { kind:SMOG, x:own.x, z:own.z, at:clock };
        }
      }
      if (todo === ACT.dash) stage.iceRush();
      if (todo === ACT.puff) puffReady = now + TRICK.puff;
      send(now, true);
    };
    const key = (event: KeyboardEvent) => {
      // 기믹이 있는 판에서는 G 도 판의 것이다: 할 일이 없을 때도 사무실의 방구가 나가지 않게 막는다(공기가 차면 모두 쓰러진다).
      const what = event.code === 'KeyF' ? 'f' : event.code === 'KeyG' && tricks ? 'g' : null;
      if (!what || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable ||
        event.target.closest('input,textarea,select,[role="dialog"],[role="textbox"]'))) return;
      if (area.current?.parentElement?.querySelector('[role="dialog"]')) return;
      event.preventDefault(); event.stopImmediatePropagation();
      if (!event.repeat) touch.current(what);
    };
    /** 물은 한 장면에 한 번만 튄다. late 는 그 장면이 이미 지나온 시간(ms) — 방장의 소식은 조금 늦게 온다. */
    function pour(what: string, since: number, at: Point, out: boolean, late: number) {
      if (poured.get(what) === since) return;
      poured.set(what, since);
      if (late < 900) stage.icePour(at, out, Math.max(0, late));
    }
    const drowned = new Set<number>();
    const draw = () => {
      if (done) return;
      const now = Date.now() + offset, frame = performance.now(), reduce = !!stage.iceWorld()?.reduce;
      const dt = (frame - previousFrame) / 1000;
      const moves = useOfficeWalks ? stage.iceMoves() : [];
      previousFrame = frame;
      const bounds = area.current?.getBoundingClientRect();
      for (const p of all) {
        const v = seen[p.index];
        const track = motion[p.index];
        if (track) track.draw(grid, v, p, frame, dt, moves.find(m => m.u === v.id), roams(p, now, !!tricks));
        else {
          v.x = p.x; v.z = p.z; v.dir = p.dir; v.walkT = p.walkT; v.moving = p.moving;
        }
        // 술래는 다 셀 때까지 그 자리에 서 있는다. 탈락한 사람은 바닥에 누워 있어 뛰는 사람과 한눈에 갈린다.
        const roaming = roams(p, now, !!tricks);
        v.ghost = roaming && p.status === OUT;
        v.blocked = !roaming || (hunting && p.index === mine && count > 0);
        v.frozen = p.status !== RUN && p.status !== OUT && p.status !== PIPE;
        // 유령은 누운 자리(변기에 빠졌으면 변기 앞)에서 떠오른다.
        const risen = reduce ? 1 : Math.min(1, (now - p.since - TRICK.ghost) / 450);
        v.lift = v.ghost ? (GHOST_LIFT + (reduce ? 0 : Math.sin(frame / 380 + p.index) * .06)) * risen : p.status === OUT ? OUT_LIFT : 0;
        v.roll = p.status === OUT && !v.ghost ? OUT_ROLL : 0;
        if (p.status !== FLYING && p.status !== OUT) drowned.delete(p.index);
        // 변기에 빠져 탈락한 사람은 바닥에 눕지 않는다 — 물속에 있다가 유령으로 나온다.
        v.small = 1; v.gone = p.status === OUT && !v.ghost && drowned.has(p.index);
        if (p.status === CARRIED) {
          v.x = seen[0].x; v.z = seen[0].z; v.lift = 1.48;
        } else if ((p.status === FLYING || p.status === SLIDE) && p.launch) {
          const flight = flightAt(grid, p, now, tricks ? sinks : [], reduce);
          if (flight.sunk || isIndoor(grid, flight)) {
            v.x = flight.x; v.z = flight.z; v.lift = flight.lift; v.roll = flight.roll;
            v.dir = flight.dir ?? v.dir; v.small = flight.small ?? 1; v.gone = !!flight.gone;
          }
          // 변기에 빠지면 얼음은 깨지고 사람만 내려간다.
          if (flight.sunk) {
            const bowl = sinks.find(s => s.id === flight.sunk);
            v.frozen = false; drowned.add(p.index);
            pour('sink' + p.index, p.since, bowl ? middle(bowl) : v, false, flight.sunkFor!);
          }
        } else if (p.status === PIPE && p.launch) {
          const pipe = pipeAt(p, now, reduce);
          v.x = pipe.x; v.z = pipe.z; v.lift = pipe.lift; v.roll = pipe.roll; v.dir = pipe.dir; v.small = pipe.small; v.gone = pipe.gone;
          v.moving = false; v.walkT = 0;
          if (pipe.out < 0) pour('dive' + p.index, p.since, p.launch, false, now - p.since);
          else pour('rise' + p.index, p.since, p, true, pipe.out);
        }
        const el = names.current[p.index];
        if (!el || !bounds) continue;
        // 불이 꺼지면 이름표가 자리를 알려 주지 않는다: 술래에게는 불빛 밖의 도망자, 도망자에게는 술래.
        const lost = dark && p.index !== mine && all[mine].status !== OUT && p.status === RUN && (hunting ? distance(v, seen[0]) > 3.4 : !p.index);
        const label = v.gone || lost ? null : stage.iceLabel(v.x, v.z, v.lift);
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
      if (tricks) {
        if (mist && now - mist.at > 1500) mist = null;
        stage.iceEffects(mist ? [...tricks.marks, mist] : tricks.marks, now, hunting && now < tricks.slow, dark, seen[0], hunting ? null : seen[mine]);
      }
      // 도망자에게만: 술래가 가까울수록 화면 가장자리가 붉어진다.
      const fear = hunting || count > 0 || all[mine].status !== RUN ? 0 : Math.max(0, Math.min(1, (6.5 - distance(seen[0], seen[mine])) / 5));
      const shade = String(Math.round(fear * 20) / 20);
      if (veil.current && veil.current.style.opacity !== shade) veil.current.style.opacity = shade;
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
  }, [room.id, room.host, room.hunter, room.started, room.tricks, me, mine, stage, host]);

  const active = hud.status.slice(1).filter(s => s === RUN || s === PIPE).length;
  const ghost = hud.status[mine] === GHOST, out = ghost || hud.status[mine] === OUT, iced = !out && hud.status[mine] !== RUN;
  const held = hud.status[hud.target] === CARRIED, counting = hud.count > 0, tricks = !!room.tricks;
  const hint = hunting ? (counting ? '눈을 감고 세는 중이에요. 다 세면 도망자를 쫓아요.'
      : hud.slow ? '방구 냄새에 콜록거려요. 잠깐 달릴 수 없어요.'
      : held ? (tricks ? '변기에 던져 넣으면 탈락이에요. 도망자가 건드리면 떨어뜨려요.' : '움직여 방향을 정한 뒤 F로 던져요.')
      : tricks ? '도망자에게 닿으면 잡아요. 얼음 곁에서 F로 들고, G로 밀어요.' : '도망자에게 닿으면 잡고, 얼음 곁에서 F로 들어요.')
    : ghost ? (hud.wait ? '방구를 모으는 중이에요. ' + hud.wait + '초 뒤에 또 뿌릴 수 있어요.' : '방구 유령이에요. G로 구름을 뿌려 훼방을 놓아요.')
    : out ? (tricks ? '잡혔어요. 곧 방구 유령으로 일어나요.' : '남은 동료의 경기를 지켜보세요.')
    : counting ? '술래가 세는 동안 멀리 도망가세요!'
    : hud.status[mine] === PIPE ? '배수관을 지나는 중이에요…'
    : iced ? '동료가 와서 닿아야 다시 움직일 수 있어요.'
    : hud.trick?.act === ACT.dive ? '변기 곁이에요. G로 뛰어들면 다른 곳으로 솟아나요. 한 판에 한 번!'
    : active === 1 ? '마지막 도망자예요. 지금 얼면 구해 줄 사람이 없어 술래가 이겨요.'
    : '잡히기 전에 F로 얼음! 얼어 있는 동료에 닿으면 땡!';
  return (
    <section className="freeze-run" aria-label="얼음땡" ref={area} data-me={hunting ? 'hunter' : ghost ? 'ghost' : out ? 'out' : iced ? 'ice' : 'runner'}>
      {tricks && hunting && <div className="freeze-fog" data-on={hud.slow || undefined} data-dark={hud.dark || undefined} aria-hidden><i/><i/><i/></div>}
      <div className="freeze-veil is-danger" ref={veil} style={{ opacity: 0 }} aria-hidden />
      <FreezeSigns hunting={hunting} out={out} ghost={ghost} iced={iced && hud.status[mine] !== PIPE} time={hud.time} count={hud.count} active={active}
        players={lineup.map((p, i) => ({ id:p.id, name:p.name, me:i === mine, status:hud.status[i] }))} call={call} news={news}/>
      <p className="freeze-tip" role="status">{hud.note || hint}</p>
      {lineup.map((p, index) => {
        const status = hud.status[index], risen = status === GHOST, caught = risen || status === OUT, frozen = !caught && status !== RUN && status !== PIPE;
        // 누를 수 없는 이름표는 끄지(disabled) 않고 aria-disabled 로 둔다. 이름표는 키보드로 고르지 않는다(tabIndex -1) — F 와 아래 단추가
        // 같은 일을 하고, 포커스가 이름표에 남으면 그동안 방향키가 무대로 가지 않는다.
        const idle = hud.target !== index;
        return (
          <button type="button" key={p.id} className="freeze-label" ref={el => { names.current[index] = el; }}
            data-role={index === 0 ? 'hunter' : caught ? 'out' : frozen ? 'ice' : 'runner'}
            data-mine={index === mine || undefined} aria-disabled={idle || undefined} tabIndex={-1}
            onMouseDown={event => event.preventDefault()} onClick={() => { if (idle) return; touch.current('f'); }}>
            <span>{!index ? <Crown size={12} aria-hidden /> : frozen ? <Snowflake size={12} aria-hidden /> : null}
              {p.name}{index === mine ? ' (나)' : ''}{!index ? (hud.slow ? ' · 콜록콜록' : ' · 술래') : risen ? ' · 유령' : caught ? ' · 탈락' : frozen ? ' · 얼음' : ''}</span>
          </button>
        );
      })}
      <div className="freeze-acts">
        {!counting && (hunting ? hud.target >= 0 : !out && !iced) && <button type="button" className="freeze-touch"
          onMouseDown={event => event.preventDefault()} onClick={event => { touch.current('f'); event.currentTarget.blur(); }}>
          <kbd>F</kbd> {hunting ? (hud.sink ? '변기에 던져 넣기' : lineup[hud.target]?.name + (held ? ' 던지기' : ' 들기')) : '얼음!'}
        </button>}
        {hud.trick && <button type="button" className="freeze-touch is-trick" data-act={hud.trick.act}
          onMouseDown={event => event.preventDefault()} onClick={event => { touch.current('g'); event.currentTarget.blur(); }}>
          <kbd>G</kbd> {hud.trick.label}
        </button>}
      </div>
    </section>
  );
}
