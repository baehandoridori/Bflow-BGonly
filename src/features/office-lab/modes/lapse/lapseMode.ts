/**
 * 오늘의 하루(v1.171.0 의 '오늘의 퇴근') — 첫 출근부터 마지막 퇴근까지, 사무실의 하루를 빨리 감기로 본다(시험용 동료 여덟).
 *  - 08:00 → 23:00 을 1배속 75초에. 창으로 드는 해가 바닥을 쓸고 지나가고, 노을이 지고, 밤엔 남은 사람의 모니터만 켜진다.
 *  - 실내와 테라스를 한꺼번에 멀리서 본다. 두 번 누르면(또는 오른쪽 판의 기록을 누르면) 그곳을 확대하고, '전체 보기'로 돌아온다.
 *    끌면 둘러본다(왼쪽 · 가운데 단추). 줌 · 방향 · 시각은 위쪽 줄의 것(시각을 옮기면 그 시각의 사무실로 건너뛴다).
 *  - 사람마다 걸어간 길이 바닥에 빛 줄기로 남는다(오래 노출한 사진처럼).
 *  - 하루 동안 수다 · 방구 · 운동(러닝머신 · 벤치프레스) · 잡아 던지기가 생긴다. 방구는 사무실의 방구 그대로(같은 계산 · 같은 구름 · 같은 색과 양).
 *  - 끝나면 첫 출근 · 마지막 퇴근 · 가장 오래 있던 사람 · 커피 잔 수 · 하루의 일들을 보여 준다.
 * 내 캐릭터는 숨기고 키로 움직이지 않는다. 아무것도 저장하지 않는다.
 */
import { Vector3 } from 'three';
import { OFFICE_COUGH_AT, OFFICE_FART_AMOUNT, OFFICE_GAS_DEFAULT_COLOR, OfficeGas, officeFart } from '../../../office/domain/officeGas.ts';
import { OfficeGasLayer } from '../../../office/render/officeGasLayer.ts';
import type { LabActor, LabApi, LabMode, LabPointer } from '../../stage/labTypes.ts';
import { LabAmbience } from '../labAmbience.ts';
import { facingOf } from '../labUtil.ts';
import {
  LAPSE_CHATS, LAPSE_END, LAPSE_START, lapseClock, lapseCoffeeSpot, lapseDaySeed, lapseGyms, lapseHappenings, lapseJosa, lapseMeetingSpot, lapsePlans,
  lapseSeats, lapseSpan,
} from './lapsePlan.ts';
import type { LapseEvent, LapseGym, LapseHappening, LapseHappeningKind, LapsePlan, LapseSeat } from './lapsePlan.ts';
import { LapseTrails } from './lapseTrails.ts';

/** 1배속에서 실제 1초에 흐르는 하루의 분. 15시간이 75초. */
const MINUTES_PER_SECOND = (LAPSE_END - LAPSE_START) / 75;
/** 빛 줄기가 남아 있는 시간(하루의 분). */
const TRAIL_LIFE = 150;
/** 확대해서 볼 때의 줌. */
const ZOOM_PART = 1.7;
/** 기록에 남기는 일의 수. */
const LOG_MAX = 40;

export interface LapseMarker { at: number; kind: 'in' | 'out'; name: string; color: number }

export interface LapseSummary {
  first: { at: number; name: string };
  last: { at: number; name: string };
  longest: { name: string; minutes: number };
  coffee: number;
  lunch: number;
  happened: Record<LapseHappeningKind, number>;
}

/** 하루의 일 기록 한 줄(오른쪽 판 — 누르면 그곳을 확대). */
export interface LapseLogItem { id: number; at: number; kind: LapseHappeningKind; text: string; x: number; z: number }

export interface LapseHudState {
  clock: number;
  start: number;
  end: number;
  playing: boolean;
  speed: number;
  present: number;
  total: number;
  coffee: number;
  first: { at: number; name: string };
  last: { at: number; name: string };
  markers: LapseMarker[];
  done: boolean;
  summary: LapseSummary | null;
  view: 'whole' | 'part';
  log: LapseLogItem[];
  happened: Record<LapseHappeningKind, number>;
  /** 위쪽 줄의 '흐르게'가 켜져 있으면 그 시간이 하루를 민다(빠르기는 1배). */
  flow: boolean;
}

type Phase = 'away' | 'walking' | 'seated' | 'linger' | 'gone';
type After = 'sit' | 'linger' | 'hide' | 'leave';

interface Body {
  index: number;
  plan: LapsePlan;
  actor: LabActor | null;
  seat: LapseSeat | null;
  /** 의자에서 일어설 때 설 자리. */
  standAt: { x: number; z: number } | null;
  phase: Phase;
  after: After;
  target: { x: number; z: number };
  /** 이번 걸음에 걸린 시간(실제 초, 멈춘 동안은 세지 않는다). */
  walked: number;
  next: number;
  trail: { x: number; z: number } | null;
  coffeeCount: number;
  pendingCoffee: boolean;
  /** 하루의 일(수다 · 운동 · 던지기)에 붙잡혀 있다 — 자기 일정은 끝날 때까지 미룬다. */
  busy: boolean;
}

/** 하루의 일 하나를 진행하는 짧은 대본. 기다림은 초(대본 시간) 또는 '됐는지' 묻는 함수(장마다 불린다 — 움직임도 여기서). */
type Wait = number | ((dt: number) => boolean);
interface Script { gen: Generator<Wait, void, void>; wait: Wait | null; left: number; t: number; locks: Body[]; stop(): void }

const ZERO_COUNTS = (): Record<LapseHappeningKind, number> => ({ chat: 0, fart: 0, gym: 0, throw: 0 });

export function createLapseMode(): LabMode {
  let api: LabApi;
  let ambience: LabAmbience;
  let trails: LapseTrails;
  let gas: OfficeGas | null = null;
  let gasLayer: OfficeGasLayer | null = null;
  let plans: LapsePlan[] = [];
  let bodies: Body[] = [];
  let seats: LapseSeat[] = [];
  let gyms: LapseGym[] = [];
  const gymUser = new Map<LapseGym, Body>();
  let happenings: Array<LapseHappening & { done?: boolean }> = [];
  let scripts: Script[] = [];
  let entrance = { x: 0, z: 0 };
  let coffeeSpot: { x: number; z: number } | null = null;
  let meetingSpot: { x: number; z: number } | null = null;
  let clock = LAPSE_START;
  let playing = true;
  let speed = 1;
  let real = 0;
  let coffee = 0;
  let lunch = 0;
  let done = false;
  let summary: LapseSummary | null = null;
  let hudClock = 0;
  let coughClock = 0;
  let first = { at: 0, name: '' };
  let last = { at: 0, name: '' };
  let markers: LapseMarker[] = [];
  let log: LapseLogItem[] = [];
  let logId = 0;
  let happened = ZERO_COUNTS();
  // 보기: 전체(멀리서 다 보기) · 부분(한곳을 확대). 끌어서 옮긴 만큼은 이쪽이 센다(전체 보기로 돌아갈 때 되돌린다).
  let view: 'whole' | 'part' = 'whole';
  let center = { x: 0, z: 0 };
  let partAt = { x: 0, z: 0 };
  let wholeZoom = 0.55;
  let fitAt: number[] = [];
  let panned = { x: 0, z: 0 };
  let drag: { anchor: { x: number; z: number }; sx: number; sy: number; moved: boolean } | null = null;
  let lastClick = { t: -10, sx: 0, sy: 0 };

  const publish = () => {
    const present = bodies.filter((b) => b.phase !== 'away' && b.phase !== 'gone').length;
    const state: LapseHudState = {
      clock, start: LAPSE_START, end: LAPSE_END, playing, speed, present, total: bodies.length, coffee,
      first, last, markers, done, summary, view, log, happened: { ...happened }, flow: api.world.flow,
    };
    api.hud.set(state);
  };

  const near = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

  // ─── 보기 ──────────────────────────────────────────────────────────────────────────────────

  function unpan() {
    if (panned.x || panned.z) api.panBy(-panned.x, -panned.z);
    panned = { x: 0, z: 0 };
  }

  function goWhole() {
    view = 'whole';
    unpan();
    api.focusOn(center);
    api.zoom(wholeZoom);
    publish();
  }

  function zoomTo(at: { x: number; z: number }) {
    view = 'part';
    unpan();
    partAt = { x: at.x, z: at.z };
    api.focusOn(partAt);
    api.zoom(Math.max(ZOOM_PART, api.world.zoom));
    publish();
  }

  /**
   * 사무실 전체(벽 높이까지)가 화면에 들어오도록 줌을 맞춘다(지금 줌에서 잰 화면 폭으로). 무대는 사무실이 화면에 다 들어오면 가운데에
   * 두므로, 오른쪽 판과 위쪽 줄에 덜 가리게 조금 작게 담는다.
   */
  function fitWhole() {
    if (view !== 'whole') return;
    const b = api.bounds, v = new Vector3();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const x of [b.x0, b.x1]) for (const z of [b.z0, b.z1]) for (const y of [0, 2.4]) {
      v.set(x, y, z).project(api.camera);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    const spanX = x1 - x0, spanY = y1 - y0;
    if (!(spanX > 0.01) || !(spanY > 0.01)) return;
    const k = Math.min(1.22 / spanX, 1.28 / spanY);
    wholeZoom = Math.max(0.5, Math.min(1.6, api.world.zoom * k));
    api.zoom(wholeZoom);
  }

  // ─── 사람 ──────────────────────────────────────────────────────────────────────────────────

  /** 사람을 어디로 보낸다. 도착하면 after 를 한다. 길이 없으면 그 자리로 옮긴다. */
  function send(body: Body, target: { x: number; z: number }, after: After) {
    const actor = body.actor;
    if (!actor) return;
    standUp(body);
    body.phase = 'walking';
    body.after = after;
    body.target = { ...target };
    body.walked = 0;
    if (!actor.walkTo(target.x, target.z)) {
      actor.walker.x = target.x; actor.walker.z = target.z;
      body.trail = null;
    }
  }

  function standUp(body: Body) {
    const actor = body.actor;
    if (!actor || !actor.seated) return;
    actor.seated = false;
    actor.walker.goal = null;
    actor.walker.path = [];
    if (body.standAt) { actor.walker.x = body.standAt.x; actor.walker.z = body.standAt.z; }
    body.trail = actor ? { x: actor.walker.x, z: actor.walker.z } : null;
  }

  function deskOf(body: Body): { x: number; z: number } {
    return body.seat ? { x: body.seat.x, z: body.seat.z } : body.target;
  }

  function appear(body: Body) {
    if (body.actor) return;
    const actor = api.spawn(body.plan.name, entrance);
    body.actor = actor;
    body.trail = { x: actor.walker.x, z: actor.walker.z };
  }

  function vanish(body: Body, phase: 'away' | 'gone') {
    if (body.actor) api.despawn(body.actor);
    body.actor = null;
    body.trail = null;
    body.phase = phase;
  }

  /** 의자에 바로 앉힌다(걸어오지 않고). */
  function seatNow(body: Body) {
    const actor = body.actor;
    if (!actor) return;
    if (body.seat) {
      if (!body.standAt) body.standAt = besideOf(body.seat) ?? { x: body.seat.x, z: body.seat.z };
      actor.walker.x = body.seat.x; actor.walker.z = body.seat.z;
      actor.walker.path = []; actor.walker.goal = null;
      actor.face(body.seat.face);
      actor.seated = true;
      body.trail = null;
    }
    body.phase = 'seated';
  }

  /** 그 자리 곁의 설 수 있는 자리(가까운 것부터). */
  function besideOf(at: { x: number; z: number }, reach = 1.2): { x: number; z: number } | null {
    const offsets = [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [0, 2], [2, 0], [-2, 0], [0, -2]];
    for (const [dx, dz] of offsets) {
      const x = Math.floor(at.x + dx * reach * 0.84) + 0.5, z = Math.floor(at.z + dz * reach * 0.84) + 0.5;
      if (api.walkable(x, z)) return { x, z };
    }
    return null;
  }

  function act(body: Body, event: LapseEvent) {
    const say = (text: string) => body.actor?.say(text, 1.6);
    switch (event.kind) {
      case 'arrive':
        appear(body);
        say(clock < 10 * 60 ? '좋은 아침!' : '안녕하세요');
        send(body, deskOf(body), 'sit');
        break;
      case 'coffee':
        if (!body.actor || body.phase === 'away' || body.phase === 'gone') return;
        body.pendingCoffee = true;
        say('커피 한 잔');
        send(body, coffeeSpot ?? api.randomSpot(), 'linger');
        break;
      case 'lunch-out':
        if (!body.actor) return;
        say('점심 먹고 올게요');
        lunch += 1;
        send(body, entrance, 'hide');
        break;
      case 'lunch-in':
        appear(body);
        send(body, deskOf(body), 'sit');
        break;
      case 'meeting-in': {
        if (!body.actor) return;
        say('회의 가요');
        send(body, meetingPlace(body), 'linger');
        body.next = Infinity;
        break;
      }
      case 'meeting-out':
        if (!body.actor) return;
        send(body, deskOf(body), 'sit');
        break;
      case 'leave':
        if (!body.actor) appear(body);
        say(body.plan.name === last.name ? '불 끄고 갑니다' : '내일 봬요!');
        send(body, entrance, 'leave');
        break;
    }
  }

  function meetingPlace(body: Body): { x: number; z: number } {
    const spot = meetingSpot ?? api.randomSpot();
    const k = bodies.indexOf(body), angle = (k / Math.max(1, bodies.length)) * Math.PI * 2;
    return { x: spot.x + Math.cos(angle) * 1.4, z: spot.z + Math.sin(angle) * 1.4 };
  }

  function arrive(body: Body) {
    const actor = body.actor;
    if (!actor) return;
    if (body.after === 'sit') {
      if (body.seat) {
        body.standAt = { x: actor.walker.x, z: actor.walker.z };
        seatNow(body);
      }
      body.phase = 'seated';
    } else if (body.after === 'linger') {
      body.phase = 'linger';
      if (body.pendingCoffee) { body.pendingCoffee = false; coffee += 1; body.coffeeCount += 1; body.next = clock + 10; }
    } else if (body.after === 'hide') {
      vanish(body, 'away');
    } else if (body.after === 'leave') {
      vanish(body, 'gone');
    }
  }

  // ─── 하루의 일들 ───────────────────────────────────────────────────────────────────────────

  const available = (body: Body | undefined): body is Body => !!body && !!body.actor && !body.busy && (body.phase === 'seated' || body.phase === 'linger');

  function note(kind: LapseHappeningKind, text: string, at: { x: number; z: number }) {
    happened[kind] += 1;
    log = [{ id: ++logId, at: clock, kind, text, x: at.x, z: at.z }, ...log].slice(0, LOG_MAX);
    publish();
  }

  function run(gen: Generator<Wait, void, void>, locks: Body[], stop: () => void = () => {}) {
    for (const body of locks) body.busy = true;
    scripts.push({ gen, wait: null, left: 0, t: 0, locks, stop });
  }

  function release(script: Script, aborted: boolean) {
    for (const body of script.locks) {
      body.busy = false;
      if (body.actor) { body.actor.lift = 0; body.actor.roll = 0; }
    }
    script.stop();
    if (aborted) for (const body of script.locks) if (body.actor && body.phase !== 'away' && body.phase !== 'gone') seatNow(body);
  }

  function stepScripts(dt: number) {
    for (const script of [...scripts]) {
      script.t += dt;
      let guard = 0;
      while (guard++ < 8) {
        const wait = script.wait;
        if (typeof wait === 'number') { script.left -= dt; if (script.left > 0) break; dt = 0; }
        else if (typeof wait === 'function') { if (!wait(dt)) break; }
        const next = script.gen.next();
        if (next.done) { scripts = scripts.filter((one) => one !== script); release(script, false); break; }
        script.wait = next.value;
        if (typeof next.value === 'number') script.left = next.value;
      }
    }
  }

  /** 어디로 걸어간다(도착하거나 오래 걸리면 끝). */
  function* walk(body: Body, to: { x: number; z: number }): Generator<Wait, void, void> {
    const actor = body.actor;
    if (!actor) return;
    standUp(body);
    body.phase = 'linger';
    if (!actor.walkTo(to.x, to.z)) { actor.walker.x = to.x; actor.walker.z = to.z; return; }
    let waited = 0;
    yield (dt) => {
      waited += dt;
      const settled = !actor.walker.moving && actor.walker.path.length === 0 && !actor.walker.goal;
      if (settled || near(actor.walker, to) < 0.3) return true;
      if (waited > 8) { actor.walker.x = to.x; actor.walker.z = to.z; actor.walker.path = []; actor.walker.goal = null; return true; }
      return false;
    };
  }

  /** 일이 끝나면 자리로(미뤄 둔 자기 일정은 다음 장에 이어서 한다). */
  function backToDesk(body: Body) {
    if (!body.actor) return;
    body.busy = false;
    send(body, deskOf(body), 'sit');
  }

  function* chatScript(a: Body, b: Body, lines: readonly string[]): Generator<Wait, void, void> {
    const bActor = b.actor, aActor = a.actor;
    if (!aActor || !bActor) return;
    const spot = besideOf(bActor.walker) ?? { x: bActor.walker.x, z: bActor.walker.z };
    yield* walk(a, spot);
    aActor.face(facingOf(bActor.walker.x - aActor.walker.x, bActor.walker.z - aActor.walker.z));
    if (!bActor.seated) bActor.face(facingOf(aActor.walker.x - bActor.walker.x, aActor.walker.z - bActor.walker.z));
    note('chat', `${a.plan.name} ↔ ${b.plan.name} 수다`, { x: (aActor.walker.x + bActor.walker.x) / 2, z: (aActor.walker.z + bActor.walker.z) / 2 });
    for (let i = 0; i < lines.length; i++) {
      (i % 2 === 0 ? aActor : bActor).say(lines[i], 2.2);
      yield 1.35;
    }
    yield 0.4;
    backToDesk(a);
    if (b.phase !== 'seated') backToDesk(b);
  }

  /** 방구: 사무실의 방구 그대로(같은 계산 · 같은 색과 양, 뀐 사람은 폴짝). 곁의 사람이 한마디 한다. 하던 일은 그대로다. */
  function* fartScript(a: Body): Generator<Wait, void, void> {
    const actor = a.actor;
    if (!actor || !gas) return;
    const fart = officeFart(actor.walker, OFFICE_GAS_DEFAULT_COLOR, OFFICE_FART_AMOUNT);
    if (!gas.fart(fart)) return;
    actor.say('뿡~', 1.8);
    note('fart', `${a.plan.name} 방구 뿡`, actor.walker);
    let t = 0;
    const hop = actor.seated ? 0.08 : 0.3;
    yield (dt) => { t += dt; const u = Math.min(1, t / 0.35); actor.lift = hop * 4 * u * (1 - u); return u >= 1; };
    actor.lift = 0;
    yield 1.1;
    const others = bodies.filter((b) => b !== a && b.actor && near(b.actor.walker, fart) < 4.5).sort((p, q) => near(p.actor!.walker, fart) - near(q.actor!.walker, fart));
    const lines = ['아 누구야!', '헉 냄새…', '창문 좀 열어요!', '방금 뭐였어요?'];
    if (others[0]?.actor) others[0].actor.say(lines[Math.floor(Math.random() * lines.length)], 2);
    yield 1.2;
    if (others.length && a.actor) a.actor.say('…저 아니에요', 1.8);
  }

  function* gymScript(a: Body, gym: LapseGym, minutes: number): Generator<Wait, void, void> {
    const actor = a.actor;
    if (!actor) return;
    actor.say('운동 좀 하고 올게요', 1.6);
    yield* walk(a, gym.stand);
    const started = clock, run = gym.kind === 'treadmill';
    note('gym', `${a.plan.name} ${run ? '러닝머신' : '벤치프레스'}`, gym);
    let t = 0, said = 0;
    yield (dt) => {
      t += dt;
      const u = api.reduce ? 0 : Math.sin(api.time * 6.2);
      actor.walker.x = gym.x; actor.walker.z = gym.z;
      actor.walker.dir = gym.dir;
      actor.walker.path = [];
      if (run) {
        // 제자리 달리기: 앞으로 아주 조금 가게 두어 걷는 그림이 돌고, 다음 장에 기구 위로 되돌린다.
        const [fx, fz] = gym.dir === 'U' ? [0, -1] : gym.dir === 'D' ? [0, 1] : gym.dir === 'L' ? [-1, 0] : [1, 0];
        actor.walker.speed = 2.4;
        actor.walker.goal = { x: gym.x + fx, z: gym.z + fz };
        actor.lift = 0.18 + Math.abs(u) * 0.05; actor.roll = 0;
      } else {
        actor.walker.goal = { x: gym.x, z: gym.z };
        actor.lift = 0.34 + u * 0.095; actor.roll = Math.PI / 2 - 0.08 * u;
      }
      if (t - said > 2.2) { said = t; actor.say(run ? ['헉헉', '조금만 더', '하나 둘'][Math.floor(t) % 3] : ['흡!', '으라차', '끄응'][Math.floor(t) % 3], 1.2); }
      return clock - started >= minutes && t >= 4;
    };
    actor.lift = 0; actor.roll = 0;
    actor.walker.goal = null; actor.walker.x = gym.stand.x; actor.walker.z = gym.stand.z;
    actor.say('개운하다~', 1.6);
    gymUser.delete(gym);
    yield 0.6;
    backToDesk(a);
  }

  /** 잡아 던지기: a 가 b 에게 가서 들어 올렸다가 앞으로 던진다. b 는 한 바퀴 돌아 떨어져 잠깐 누웠다가 자리로 간다. */
  function* throwScript(a: Body, b: Body): Generator<Wait, void, void> {
    const aActor = a.actor, bActor = b.actor;
    if (!aActor || !bActor) return;
    standUp(b);
    b.phase = 'linger';
    bActor.walker.path = []; bActor.walker.goal = null;
    const spot = besideOf(bActor.walker) ?? { x: bActor.walker.x, z: bActor.walker.z };
    yield* walk(a, spot);
    aActor.face(facingOf(bActor.walker.x - aActor.walker.x, bActor.walker.z - aActor.walker.z));
    bActor.face(facingOf(aActor.walker.x - bActor.walker.x, aActor.walker.z - bActor.walker.z));
    aActor.say('잠깐 일어나 봐요', 1.4);
    yield 0.9;
    bActor.say('네?', 1.2);
    yield 0.6;
    // 들어 올리기.
    const dir = aActor.walker.dir, [fx, fz] = dir === 'U' ? [0, -1] : dir === 'D' ? [0, 1] : dir === 'L' ? [-1, 0] : [1, 0];
    const hold = { x: aActor.walker.x + fx * 0.3, z: aActor.walker.z + fz * 0.3 };
    const from = { x: bActor.walker.x, z: bActor.walker.z };
    aActor.say('영차!', 1.4);
    bActor.say('어어?!', 1.4);
    let t = 0;
    const pin = (at: { x: number; z: number }) => { bActor.walker.x = at.x; bActor.walker.z = at.z; bActor.walker.path = []; bActor.walker.goal = { x: at.x, z: at.z }; };
    yield (dt) => {
      t += dt;
      const u = Math.min(1, t / 0.45);
      pin({ x: from.x + (hold.x - from.x) * u, z: from.z + (hold.z - from.z) * u });
      bActor.lift = 1.05 * u;
      return u >= 1;
    };
    t = 0;
    yield (dt) => { t += dt; pin(hold); bActor.lift = 1.05 + Math.sin(t * 9) * 0.04; bActor.roll = Math.sin(t * 7) * 0.12; return t >= 0.8; };
    // 앞으로 던진다: 닿는 곳은 앞쪽 2.5칸쯤의 설 수 있는 곳(없으면 다른 쪽, 그래도 없으면 처음 자리).
    let land = from;
    const tries: Array<[number, number]> = [[fx, fz], [fz, -fx], [-fz, fx], [-fx, -fz]];
    search: for (const [dx, dz] of tries) for (const reach of [2.6, 2.1, 1.6]) {
      const x = Math.floor(aActor.walker.x + dx * reach) + 0.5, z = Math.floor(aActor.walker.z + dz * reach) + 0.5;
      if (api.walkable(x, z)) { land = { x, z }; break search; }
    }
    note('throw', `${lapseJosa(a.plan.name, '이', '가')} ${lapseJosa(b.plan.name, '을', '를')} 던짐`, land);
    bActor.say('으아아~', 1.6);
    t = 0;
    const spin = Math.sign((land.x - hold.x) || 1) * Math.PI * 3;
    yield (dt) => {
      t += dt;
      const u = Math.min(1, t / 0.9);
      pin({ x: hold.x + (land.x - hold.x) * u, z: hold.z + (land.z - hold.z) * u });
      bActor.lift = 1.05 * (1 - u) + 1.3 * 4 * u * (1 - u);
      bActor.roll = spin * u;
      return u >= 1;
    };
    // 쿵 — 잠깐 누워 있다가 일어난다.
    pin(land);
    bActor.lift = -0.2; bActor.roll = Math.PI / 2;
    bActor.say('쿵', 1.2);
    aActor.say('하하 미안!', 1.6);
    yield 1.1;
    bActor.lift = 0; bActor.roll = 0;
    bActor.walker.goal = null;
    bActor.say('…다시 일하러 갈게요', 1.8);
    yield 0.5;
    backToDesk(a);
    backToDesk(b);
  }

  /** 때가 된 일을 시작한다(사람이 자리에 없거나 바쁘면 다른 사람으로, 그래도 안 되면 조금 뒤에 — 한 시간 반이 지나면 그만둔다). */
  function startHappenings() {
    for (const h of happenings) {
      if (h.done || h.at > clock) continue;
      if (clock > h.at + 90) { h.done = true; continue; }
      const pick = (want: number, not?: Body) => {
        const body = bodies[want];
        if (available(body) && body !== not) return body;
        const free = bodies.filter((one) => available(one) && one !== not);
        return free[Math.floor(Math.random() * free.length)];
      };
      const a = pick(h.who);
      if (!a) continue;
      if (h.kind === 'fart') { h.done = true; run(fartScript(a), []); continue; }
      if (h.kind === 'gym') {
        const gym = gyms.find((one) => one.kind === h.gym && !gymUser.has(one)) ?? gyms.find((one) => !gymUser.has(one));
        if (!gym) { if (!gyms.length) h.done = true; continue; }
        h.done = true;
        gymUser.set(gym, a);
        run(gymScript(a, gym, h.minutes), [a], () => { gymUser.delete(gym); });
        continue;
      }
      const b = pick(h.other, a);
      if (!b) continue;
      h.done = true;
      if (h.kind === 'chat') run(chatScript(a, b, LAPSE_CHATS[h.line % LAPSE_CHATS.length]), [a, b]);
      else run(throwScript(a, b), [a, b]);
    }
  }

  function abortScripts() {
    const all = scripts;
    scripts = [];
    for (const script of all) release(script, true);
    gymUser.clear();
  }

  // ─── 하루 ──────────────────────────────────────────────────────────────────────────────────

  function reset() {
    abortScripts();
    for (const body of bodies) if (body.actor) api.despawn(body.actor);
    trails?.clear();
    const seed = lapseDaySeed();
    plans = lapsePlans(seed);
    happenings = lapseHappenings(seed, plans);
    const standing = (i: number) => {
      const rand = (() => { let s = 1234 + i * 77; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
      return api.randomSpot(rand);
    };
    bodies = plans.map((plan, i) => {
      const seat = seats[i] ?? null;
      return {
        index: i, plan, actor: null, seat, standAt: null, phase: 'away' as Phase, after: 'sit' as After,
        target: seat ? { x: seat.x, z: seat.z } : standing(i), walked: 0, next: Infinity, trail: null, coffeeCount: 0, pendingCoffee: false, busy: false,
      };
    });
    const firstPlan = plans.reduce((a, b) => (b.arrive < a.arrive ? b : a));
    const lastPlan = plans.reduce((a, b) => (b.leave > a.leave ? b : a));
    first = { at: firstPlan.arrive, name: firstPlan.name };
    last = { at: lastPlan.leave, name: lastPlan.name };
    markers = plans.flatMap((plan) => [
      { at: plan.arrive, kind: 'in' as const, name: plan.name, color: plan.color },
      { at: plan.leave, kind: 'out' as const, name: plan.name, color: plan.color },
    ]).sort((a, b) => a.at - b.at);
    clock = LAPSE_START;
    coffee = 0; lunch = 0; done = false; summary = null; playing = true;
    log = []; happened = ZERO_COUNTS();
    for (const body of bodies) body.next = Infinity;
    publish();
  }

  /** 그 시각의 사무실로 건너뛴다(위쪽 줄에서 시각을 옮겼을 때): 일정대로 있을 사람은 제자리에, 지난 일은 한 것으로 친다. */
  function jumpTo(minutes: number) {
    const target = Math.max(LAPSE_START, Math.min(LAPSE_END - 1, minutes));
    abortScripts();
    trails.clear();
    if (done) { done = false; summary = null; playing = true; }
    clock = target;
    coffee = 0; lunch = 0;
    for (const body of bodies) {
      const plan = body.plan;
      for (const event of plan.events) (event as LapseEvent & { done?: boolean }).done = event.at <= target;
      body.coffeeCount = plan.coffees.filter((c) => c <= target).length;
      coffee += body.coffeeCount;
      if (plan.lunch && plan.lunch[0] <= target) lunch += 1;
      body.pendingCoffee = false;
      body.next = Infinity;
      body.busy = false;
      if (target < plan.arrive || target >= plan.leave) { vanish(body, target < plan.arrive ? 'away' : 'gone'); continue; }
      if (plan.lunch && target >= plan.lunch[0] && target < plan.lunch[1]) { vanish(body, 'away'); continue; }
      appear(body);
      const actor = body.actor;
      if (!actor) continue;
      actor.lift = 0; actor.roll = 0;
      if (plan.meeting && target >= plan.meeting[0] && target < plan.meeting[1]) {
        actor.seated = false;
        const at = meetingPlace(body);
        actor.walker.x = at.x; actor.walker.z = at.z; actor.walker.path = []; actor.walker.goal = null;
        body.phase = 'linger';
        body.trail = null;
        continue;
      }
      seatNow(body);
    }
    for (const h of happenings) h.done = h.at <= target;
    log = log.filter((item) => item.at <= target);
    happened = ZERO_COUNTS();
    for (const item of log) happened[item.kind] += 1;
    publish();
  }

  function finish() {
    done = true;
    playing = false;
    const longest = plans.reduce((best, plan) => {
      const minutes = plan.leave - plan.arrive - (plan.lunch ? plan.lunch[1] - plan.lunch[0] : 0);
      return minutes > best.minutes ? { name: plan.name, minutes } : best;
    }, { name: '', minutes: 0 });
    summary = { first, last, longest, coffee, lunch, happened: { ...happened } };
    api.notice(`오늘의 하루: ${lapseClock(first.at)} ${first.name} 출근 → ${lapseClock(last.at)} ${last.name} 퇴근. 가장 오래 있던 사람은 ${longest.name}(${lapseSpan(longest.minutes)}).`);
    publish();
  }

  return {
    id: 'lapse',
    enter(next) {
      api = next;
      api.me.hidden = true;
      api.setControls(false);
      // 실내와 테라스를 한꺼번에, 멀리서.
      api.showAll(true);
      const b = api.bounds;
      center = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 };
      view = 'whole';
      panned = { x: 0, z: 0 };
      wholeZoom = 0.55;
      api.focusOn(center);
      api.zoom(wholeZoom);
      // 줌이 따라간 뒤 화면 폭을 재서 사무실 전체가 들어오게 두 번 맞춘다.
      fitAt = [1.0, 2.0];
      real = 0;
      ambience = new LabAmbience(api, { glows: 10 });
      trails = new LapseTrails();
      api.fx.add(trails.mesh);
      // 방구: 사무실과 같은 계산 · 같은 구름.
      gas = new OfficeGas(api.grid, api.layout.wallItems);
      gas.reduce = api.reduce;
      gasLayer = new OfficeGasLayer(gas, { value: new Vector3(0, 0, 1) });
      gasLayer.group.traverse((object) => { object.userData.labSkip = true; object.userData.labNoCast = true; });
      api.fx.add(gasLayer.group);
      seats = lapseSeats(api.layout);
      const spawn = api.layout.spawn;
      entrance = { x: spawn.x, z: spawn.z };
      coffeeSpot = lapseCoffeeSpot(api.layout);
      meetingSpot = lapseMeetingSpot(api.layout);
      gyms = lapseGyms(api.layout, (x, z) => api.walkable(x, z), entrance);
      const extra = gyms.flatMap((gym) => (gym.prop ? [gym.prop] : []));
      if (extra.length) api.setExtraProps(extra);
      reset();
      api.notice('오늘 하루를 빨리 감아 봐요. 두 번 누르면 그곳을 확대 · 끌어서 둘러보기 · Space 멈춤');
    },
    update(dt) {
      real += dt;
      while (fitAt.length && real >= fitAt[0]) { fitAt.shift(); fitWhole(); }
      // 끌어서 둘러보기(왼쪽 단추): 잡은 바닥이 마우스를 따라오게. 옮긴 만큼은 사무실 범위 안에서만 센다 — 무대는 사무실이 화면에
      // 다 들어오면 카메라를 옮기지 않으므로(멀리서 볼 때), 그때 끈 만큼이 쌓이지 않게.
      if (drag?.moved && api.pointer.floor) {
        const b = api.bounds, base = view === 'whole' ? center : partAt;
        const want = { x: base.x + panned.x + drag.anchor.x - api.pointer.floor.x, z: base.z + panned.z + drag.anchor.z - api.pointer.floor.z };
        const next = { x: Math.max(b.x0, Math.min(b.x1, want.x)) - base.x, z: Math.max(b.z0, Math.min(b.z1, want.z)) - base.z };
        const dx = next.x - panned.x, dz = next.z - panned.z;
        if (Math.abs(dx) + Math.abs(dz) > 0.001) { api.panBy(dx, dz); panned = next; }
      }
      const flow = api.world.flow;
      if (playing && !done) {
        if (flow) {
          // 위쪽 줄의 '흐르게': 그 시간(1배)을 따라간다. 자정을 넘어 되돌아가면 하루를 마친다.
          const at = api.world.hour * 60;
          if (at >= clock) clock = Math.min(LAPSE_END, at);
          else if (clock - at > 60) clock = LAPSE_END;
        } else clock = Math.min(LAPSE_END, clock + dt * MINUTES_PER_SECOND * speed);
        // 할 일: 각자의 다음 일정 시각이 지나면 한다(빨리 감으면 한 장에 여럿이 지나갈 수 있다). 일에 붙잡힌 사람은 끝난 뒤에.
        for (const body of bodies) {
          if (body.busy) continue;
          for (const event of body.plan.events) {
            const key = (event as LapseEvent & { done?: boolean });
            if (key.done || event.at > clock) continue;
            key.done = true;
            act(body, event);
          }
          // 커피 한 잔 · 회의가 끝나면 자리로.
          if (body.phase === 'linger' && clock >= body.next && body.actor) { body.next = Infinity; send(body, deskOf(body), 'sit'); }
        }
        startHappenings();
        if (clock >= LAPSE_END) finish();
      }
      // 걷기와 도착.
      // 멈춘 동안은 걸음도 멈춘다(빠르기 0 — 가던 길은 그대로 둔다).
      const going = playing && !done;
      const walkSpeed = going ? Math.min(18, 6.5 * speed) : 0;
      for (const body of bodies) {
        const actor = body.actor;
        if (!actor) continue;
        actor.walker.speed = walkSpeed;
        if (actor.seated && body.seat) {
          // 앉은 사람: 의자 칸은 막힌 칸이라 무대가 빈 칸으로 밀어낸다. 가야 할 곳을 의자로 걸어 두면 밀지 않고 그 자리에 머문다.
          actor.walker.path = [];
          actor.walker.goal = { x: body.seat.x, z: body.seat.z };
        }
        if (body.busy) continue;
        if (body.phase === 'walking') {
          if (walkSpeed > 0) body.walked += dt;
          const settled = !actor.walker.moving && actor.walker.path.length === 0 && !actor.walker.goal;
          if (settled || near(actor.walker, body.target) < 0.3) arrive(body);
          else if (body.walked > 8) { actor.walker.x = body.target.x; actor.walker.z = body.target.z; actor.walker.path = []; actor.walker.goal = null; body.trail = null; arrive(body); }
        }
      }
      // 하루의 일(대본). 빨리 감을수록 조금 빨리(너무 빠르면 말풍선을 못 읽는다). 멈춘 동안은 멈춘다.
      if (going) stepScripts(dt * Math.min(2, Math.max(1, speed / 2)));
      // 빛 줄기.
      for (const body of bodies) {
        const a = body.actor;
        if (!a || a.seated || a.lift > 0.05) { if (a?.seated) body.trail = null; continue; }
        const here = { x: a.walker.x, z: a.walker.z };
        if (!body.trail) body.trail = here;
        else if (near(here, body.trail) > 0.28) { trails.add(body.trail.x, body.trail.z, here.x, here.z, body.plan.color, clock); body.trail = here; }
      }
      // 방구 구름: 사무실과 같은 계산(실제 시간으로 흐른다 — 빨리 감아도 구름은 몇 초 보인다). 짙은 곳에 선 사람은 기침한다.
      if (gas && gasLayer) {
        if (going) gas.tick(dt, bodies.flatMap((body) => (body.actor && body.actor.walker.moving ? [body.actor.walker] : [])));
        gasLayer.sync(api.reduce);
        coughClock += dt;
        if (coughClock >= 0.7 && gas.live) {
          coughClock = 0;
          for (const body of bodies) if (body.actor && gas.densityAt(body.actor.walker.x, body.actor.walker.z) > OFFICE_COUGH_AT && Math.random() < 0.4) body.actor.say('콜록', 1);
        }
      }
      // 빛: 시각대로, 남은 사람이 적을수록 모니터가 어둡다.
      ambience.setHour(clock / 60);
      const present = bodies.filter((b) => b.phase !== 'away' && b.phase !== 'gone').length;
      ambience.glowScale = present === 0 ? 0 : 0.3 + 0.7 * present / Math.max(1, bodies.length);
      ambience.update(dt, api.time);
      const night = ambience.sky.night;
      trails.update(clock, TRAIL_LIFE, (api.reduce ? 0.6 : 1) * (0.45 + 0.85 * night));
      if (real - hudClock > 0.1) { hudClock = real; publish(); }
    },
    exit() {
      abortScripts();
      for (const body of bodies) if (body.actor) api.despawn(body.actor);
      bodies = [];
      ambience?.dispose();
      trails?.dispose();
      if (gasLayer) { api.fx.remove(gasLayer.group); gasLayer.dispose(); }
      gasLayer = null; gas = null;
      drag = null;
    },
    key(code, down) {
      if (!down) return false;
      if (code === 'Space') { if (done) { reset(); return true; } playing = !playing; publish(); return true; }
      if (code === 'Escape' && view === 'part') { goWhole(); return true; }
      return false;
    },
    pointer(kind, pointer: LabPointer, event) {
      const e = event as PointerEvent;
      if (kind === 'down' && e.button === 0) {
        drag = pointer.floor ? { anchor: { ...pointer.floor }, sx: pointer.sx, sy: pointer.sy, moved: false } : null;
        return true;
      }
      if (kind === 'move' && drag && !drag.moved && (e.buttons & 1) && Math.hypot(pointer.sx - drag.sx, pointer.sy - drag.sy) > 5) { drag.moved = true; return true; }
      if (kind === 'up' && e.button === 0) {
        const was = drag;
        drag = null;
        if (!was || was.moved) return !!was;
        // 두 번 누르기: 그곳을 확대(확대한 채로 두 번 누르면 그 자리로 옮긴다).
        const again = real - lastClick.t < 0.4 && Math.hypot(pointer.sx - lastClick.sx, pointer.sy - lastClick.sy) < 10;
        lastClick = { t: again ? -10 : real, sx: pointer.sx, sy: pointer.sy };
        if (again && pointer.floor) zoomTo(pointer.floor);
        return true;
      }
      return false;
    },
    command(name, value) {
      if (name === 'play') { if (done) reset(); else playing = !!value; }
      else if (name === 'speed') speed = Math.max(1, Math.min(8, Number(value) || 1));
      else if (name === 'restart') reset();
      else if (name === 'hour') jumpTo(Number(value) * 60);
      else if (name === 'whole') goWhole();
      else if (name === 'zoom-to') { const at = value as { x: number; z: number } | undefined; if (at && Number.isFinite(at.x) && Number.isFinite(at.z)) zoomTo(at); }
      publish();
    },
  };
}
