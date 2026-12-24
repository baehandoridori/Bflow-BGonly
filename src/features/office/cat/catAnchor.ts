/**
 * 기준점 — 사람이 고양이에게 한 일 하나에서, 반응부터 시간표로 돌아가기까지를 짓는다. 시계도 난수도 없다: 소식의 값만으로 모든 PC 가 같은 답을 낸다.
 *
 * 받는 규칙은 src/shared/officeCat.ts 의 officeCatLater 하나다(차례가 큰 것 → 계정 id 가 앞선 쪽 → 씨앗이 작은 쪽). 반응이 끝나면 그 자리에서
 * 이번 칸의 끝까지(45초도 안 남았으면 다음 칸의 끝까지) 시간표를 이어 짓고, 그 뒤로는 보통 시간표다 — 소식 하나를 놓쳐도 늦어도 20분이면 다시 같아진다.
 *
 * 들려 있거나 졸졸 따라갈 때(tie)는 자리를 그 사람이 화면에 보이는 자리에서 얻는다. 끝낼 때는 그 사람의 PC 가 sit 으로 알리고, 상한이 지나면 알림이 없어도
 * 모든 PC 가 스스로 뗀다(catBrain.ts).
 */
import type { OfficeCatAnchor, OfficeCatStage } from '../../../shared/officeCat.ts';
import { OFFICE_CAT_STAGES } from '../../../shared/officeCat.ts';
import { catBaited } from './catBait.ts';
import type { CatBait } from './catBait.ts';
import { catToday } from './catCrate.ts';
import { catClamp, catDice, catDraw, catFar } from './catDice.ts';
import { catCrashSteps, catSpotOf } from './catCrash.ts';
import type { CatCrashDone } from './catCrash.ts';
import { catBigCount, catDayOf, catSlotOf, catSlotPlan, catSlotStart, catSunAt } from './catDay.ts';
import type { CatBigKind, CatWorld } from './catDay.ts';
import { catBoxAt } from './catHabits.ts';
import { CAT_STEP, catBeside, catDirOf, catDirOfFacing, catSpotAt } from './catLand.ts';
import type { CatDir, CatLand, CatPoint } from './catLand.ts';
import { CAT_CLING, CAT_FOLLOW, CAT_GAIT, CAT_GIFT_WAIT, CAT_LAP, CAT_MAIL, CAT_SLOT } from './catOften.ts';
import { CAT_MEET, CAT_MEET_AT, CAT_MEET_COME, catParcelAt, catParcelDir, catParcelWay } from './catParcel.ts';
import { CAT_LEAP, CatRoute, catLine } from './catPlan.ts';
import type { CatEmoteName, CatPlace, CatPlan, CatStep } from './catPlan.ts';

/** 받은 기준점: 처음 한 사람(u)이 늘 있다. */
export interface CatAnchor extends OfficeCatAnchor { u: string }

/** 사람에게 붙어 있는 동안: 들려 있거나(lift) 졸졸 따라가거나(greet) 얼굴에 달라붙어 있다(cling). 자리는 그 사람에게서 얻는다. */
export interface CatTie { kind: 'lift' | 'greet' | 'cling'; u: string; from: number; until: number }

/** 쪽지 한 장이 자리를 옮기는 때(ms)와 그 두 끝(우편): 고양이의 입이면 null 이다. 사람의 손에서 오거나 책상으로 갈 때는 그 자리다. */
export interface CatPaper { at: number; g: number; from: CatPlace | null; to: CatPlace | null }

export interface CatPlay {
  anchor: CatAnchor;
  /** 반응과 그 뒤의 시간표를 이은 계획. 붙어 있는 동안의 앞부분(달려가기)도 여기 있다. */
  plan: CatPlan;
  /** 책상의 물건을 보고 고쳐 앉기 전의 계획(고쳤을 때만). */
  first?: CatPlan;
  tie: CatTie | null;
  /** 반응이 끝나는 때와, 이 계획이 끝나고 보통 시간표가 되는 때. */
  busy: number; until: number;
  /** 우당탕탕이면 무엇이 언제 떨어지나 · 낚싯대면 줄 끝이 어떻게 움직이고 누가 잡나. */
  crash: CatCrashDone | null; bait: CatBait | null;
  /** 우편이면 쪽지가 언제 어디로 가나 · 첫 만남이면 상자의 뚜껑이 들썩이기 시작하는 때(catParcel.ts 의 CAT_MEET 가 여기서부터 잰다). */
  paper?: CatPaper; zero?: number;
}

export const CAT_BIG_ORDER: readonly CatBigKind[] = ['dash', 'shelf', 'stare'];
/** 손이 닿는 높이(칸): 책상 위까지. 그보다 높은 데(책장 위) 있으면 만지지 못하고, 고양이가 내려다본다. */
export const CAT_REACH_Y = 1.3;
/** 들고 있을 수 있는 시간(ms). */
export const catHoldFor = (stage: OfficeCatStage | undefined): number => OFFICE_CAT_STAGES[(stage ?? 1) - 1].hold * 1000;

const hearts = (count: number, from = 300): Array<readonly [CatEmoteName, number]> => Array.from({ length: count }, (_, i) => ['heart', from + i * 420] as const);
const point = (to: readonly [number, number] | undefined): CatPoint | null => (to ? { x: to[0], z: to[1] } : null);

/** 다리를 감고 돈다: 그 사람 둘레를 한 바퀴 돌고 있던 자리로(볕에 누워 있었으면 그 볕으로). 막힌 데가 있으면 false. */
function aroundLegs(route: CatRoute, who: CatPoint, emotes: Array<readonly [CatEmoteName, number]>, more: Pick<CatStep, 'voice' | 'purr'> = {}): boolean {
  const ring = CAT_STEP.map(([dx, dz]) => ({ x: who.x + dx * 0.52, z: who.z + dz * 0.52 }));
  if (!ring.every((at) => route.land.clear(at.x, at.z))) return false;
  let first = 0;
  ring.forEach((at, i) => { if (catFar(at.x, at.z, route.x, route.z) < catFar(ring[first].x, ring[first].z, route.x, route.z)) first = i; });
  const { spot } = route, home = { x: route.x, z: route.z }, path = catLine(home, ...Array.from({ length: 9 }, (_, i) => ring[(first + i) % 8]), home);
  route.along(path, 'walk', path.far / 1.35 * 1000, { emotes, ...more });
  route.spot = spot;
  return true;
}

/** 쓰다듬으면: 친한 만큼 다르게 군다. */
function petted(route: CatRoute, a: CatAnchor, who: CatPoint): void {
  const toward = catDirOf(who.x - route.x, who.z - route.z, route.dir), stage = a.l ?? 1, u = catDraw(a.r, 'pet');
  // 아는 손이면 골골거리고, 세 번에 두 번은 짧게 대답한다.
  const glad = (late: number): Pick<CatStep, 'voice' | 'purr'> => ({ purr: true, ...(catDraw(a.r, 'ask') < 2 / 3 ? { voice: [['ask', late]] } : {}) });
  if (route.y > CAT_REACH_Y) { route.act('peek', 2600, { dir: toward, emotes: stage >= 3 ? hearts(1, 700) : [] }); return; }
  // 상자 안에서는 드러누우면 보이지 않는다: 낯선 손에는 뚜껑을 덮고 숨고, 아는 손에는 고개를 내밀고 비빈다.
  if (route.spot?.kind === 'box') { route.act('gaze', 3000, stage === 1 ? { dir: 0, tuck: 'lid' } : { dir: 0, way: stage === 2 ? 'sniff' : 'rub', opts: { up: 0.24 }, emotes: hearts(stage > 3 ? 3 : stage - 1), ...glad(260) }); return; }
  if (stage === 1) {
    route.act('loaf', 1900, { dir: toward, way: 'shy', opts: { awake: 1, eyes: { open: 1, pupil: 1.02 } } });
    // 세 번에 한 번은 슬쩍 피한다.
    if (u < 1 / 3) slipAway(route, who, 2.6, a.r);
  } else if (stage === 2) route.act(route.y > 0 ? 'gaze' : 'stand', 2600, { dir: toward, way: 'sniff', emotes: hearts(1, 1200), ...glad(1100) });
  else if (stage === 5 || (stage === 3 && u < 0.22)) route.act('belly', 5200, { dir: route.y > 0 ? route.dir : toward, opts: { awake: 1 }, emotes: hearts(stage === 5 ? 4 : 3), ...glad(260) });
  else if (stage === 4 && route.y === 0 && catFar(who.x, who.z, route.x, route.z) < 1.8 && aroundLegs(route, who, hearts(3), glad(260))) route.act('gaze', 1800, { dir: catDirOf(who.x - route.x, who.z - route.z, 0), way: 'rub', opts: { up: 0.3 }, purr: true });
  else route.act('gaze', 3000, { dir: toward, way: 'rub', opts: { up: 0.24 }, emotes: hearts(stage === 4 ? 3 : 2), ...glad(260) });
}

/** 몇 칸 비켜 앉는다. */
function slipAway(route: CatRoute, who: CatPoint, far: number, r: number, gait: 'walk' | 'run' = 'walk'): void {
  const { land } = route, away = catDirOf(route.x - who.x, route.z - who.z, route.dir), turn = catDraw(r, 'slip') < 0.5 ? 1 : 7;
  for (const more of [0, turn, 8 - turn, 2, 6]) {
    const [dx, dz] = CAT_STEP[(away + more) % 8], to = land.near(route.x + dx * far, route.z + dz * far, 1.2);
    if (to && land.space(to.x, to.z) === land.space(route.x, route.z) && land.space(to.x, to.z) >= 0 && route.floor(to, gait)) return;
  }
}

/** 그 사람 곁으로 간다. 닿을 수 없으면 false. */
function comeTo(route: CatRoute, who: CatPoint, more: Parameters<CatRoute['floor']>[2] = {}, gait: 'walk' | 'run' | 'fit' = 'fit'): boolean {
  const at = catBeside(route.land, who, route, 0.8, route.other);
  if (!at) return false;
  return route.floor(at, gait === 'fit' ? (catFar(at.x, at.z, route.x, route.z) > 7 ? 'run' : 'walk') : gait, more);
}
const facing = (route: CatRoute, who: CatPoint): CatDir => catDirOf(who.x - route.x, who.z - route.z, route.dir);
/** 그 사람이 쪽지를 내민 손: 고양이 쪽으로, 허리 높이. */
const handOf = (route: CatRoute, who: CatPoint): CatPlace => ({ x: who.x + (route.x - who.x) * 0.36, y: 0.62, z: who.z + (route.z - who.z) * 0.36 });

/** 곁에서 쉰다: 앉아 있다가 식빵을 굽고, 오래면 잔다. */
function rest(route: CatRoute, ms: number, r: number): void {
  const dice = catDice(r ^ 0x5bd1), end = route.t + ms;
  route.act('gaze', Math.min(ms, 6000), { opts: { up: 0.26 } });
  while (end - route.t > 500) {
    const left = end - route.t, u = dice();
    if (left > 70000 && u < 0.4) route.act('curl', Math.min(left, 40000 + dice() * 60000));
    else if (u < 0.7) route.act('loaf', Math.min(left, 12000 + dice() * 20000), { opts: { awake: 1 } });
    else if (u < 0.85) route.act('groom', Math.min(left, 7800));
    else route.act('gaze', Math.min(left, 6000 + dice() * 6000), { look: Math.floor(dice() * 1e9) });
  }
}

/** 그 사람 앞, 앉아 있으면 무릎 위의 자리. */
export function catLapOf(land: CatLand, id: string | undefined): { x: number; z: number; y: number; dir: CatDir } | null {
  const seat = land.seats.find((one) => one.id === id);
  if (!seat) return null;
  const dir = catDirOfFacing(seat.face ?? 'D'), [dx, dz] = CAT_STEP[dir];
  return { x: seat.x + dx * 0.2, z: seat.z + dz * 0.2, y: 0.5, dir };
}

/** 의자를 차지한다: 올라앉아 한 바퀴 둘러보고, 털을 고르고, 눌러앉아 존다. */
function squat(route: CatRoute, ms: number, r: number): void {
  const { dir } = route, dice = catDice(r ^ 0x3c6e), end = route.t + ms;
  route.act('gaze', 2600, { opts: { up: 0.14 } }).act('gaze', 3400, { look: Math.floor(dice() * 0x7fffffff) }).act('groom', 5200, { dir: 1 }).act('loaf', 9000, { dir, opts: { awake: 1 } });
  if (end - route.t > 9000) route.act('curl', end - route.t - 5600, { dir: 1 }).act('stretch', 3200, { dir }).act('yawn', 2400, { dir });
}

/** 기준점 하나를 푼다. */
export function catPlayOf(world: CatWorld, a: CatAnchor): CatPlay {
  const land = catToday(world.land, catDayOf(a.t)), y = a.y ?? 0, spot = catBoxAt(land, a.x, a.z, y) ?? catSunAt(world, a.t, a.x, a.z, y) ?? catSpotAt(land, a.x, a.z, y), who = point(a.to) ?? { x: a.x, z: a.z + 1 };
  const route = new CatRoute(land, a.t, { x: a.x, z: a.z, y, dir: spot?.dir ?? catDirOf(who.x - a.x, who.z - a.z, 0), spot }), stay = (a.w ?? 0) * 1000, stage = a.l ?? 1;
  // 아기 고양이가 벌써 그 사람 곁에 와 있으면 그 자리는 비킨다.
  if (a.j) route.other = { x: a.j[0], z: a.j[1] };
  let tie: CatTie | null = null, crash: CatCrashDone | null = null, bait: CatBait | null = null, paper: CatPaper | undefined, zero: number | undefined;

  switch (a.a) {
    case 'pet': petted(route, a, who); if (stay) rest(route, stay, a.r); break;
    case 'swing': bait = catBaited(route, a, who); rest(route, 6_000, a.r); break;
    case 'enough': {
      const toward = facing(route, who);
      route.act('swat', 700, { dir: toward, beat: [0.42, 1], emotes: [['bang', 120]], voice: [['hiss', 90]] });
      slipAway(route, who, 4.2, a.r);
      route.act('sit', 5200, { dir: catDirOf(route.x - who.x, route.z - who.z, 0), way: 'proud' }).act('groom', 5200, { dir: 1 });
      break;
    }
    case 'call':
      // 자다가 불리면 하품부터 한다. 아직 서먹하면 대답만 하고 딴 데를 본다.
      if (a.m) route.act('yawn', 2000, { way: 'twitch' }); else route.act(route.y > 0 || spot ? 'gaze' : 'stand', 500, { way: 'twitch', dir: facing(route, who), voice: [['ask', 160]] });
      if (stage < 3) { const dir = facing(route, who); route.act('gaze', 2600, { dir, way: 'proud', opts: { up: 0.02, side: catDraw(a.r, 'side') < 0.5 ? -1.5 : 1.5 } }); break; }
      if (comeTo(route, who)) route.act('gaze', 2600, { dir: facing(route, who), opts: { up: 0.34 }, emotes: hearts(2), voice: [['meow', 200]] });
      rest(route, Math.max(8000, stay), a.r);
      break;
    case 'visit': {
      if (a.m === 1) {
        // 그 사람의 책상에 올라가 잔다.
        const desk = catSpotOf(land, a.p);
        if (desk && route.goto(desk)) { route.act('gaze', 2400, { opts: { up: 0.24 }, emotes: hearts(1) }).act('curl', Math.max(20000, stay), { dir: 1 }); break; }
      }
      if (a.m === 2) {
        // 운동 기구 곁: 구경하다가 하품하고 잔다. 기구를 멈추게 하지 않는다.
        const at = catBeside(land, who, route, 1.4);
        if (at && route.floor(at)) { const dir = facing(route, who); route.act('gaze', 9000, { dir, opts: { up: 0.26 } }).act('yawn', 2400, { dir: 1 }).act('loaf', 6000, { opts: { awake: 1 } }).act('curl', Math.max(20000, stay)); break; }
      }
      // 아직 낯선 사람에게는 두 칸쯤 떨어져 앉는다.
      if (stage === 1) { const at = catBeside(land, who, route, 1.9); if (at && route.floor(at)) { route.dir = facing(route, who); rest(route, Math.max(8000, stay), a.r); } break; }
      if (!comeTo(route, who)) break;
      if (stage >= 2 && aroundLegs(route, who, hearts(stage >= 4 ? 2 : 1))) route.act('stand', 260);
      route.dir = facing(route, who);
      rest(route, Math.max(8000, stay), a.r);
      break;
    }
    case 'greet':
      route.act(route.y > 0 || spot ? 'gaze' : 'stand', 420, { dir: facing(route, who), emotes: [['bang', 0]] });
      comeTo(route, who, {}, 'run');
      route.act('gaze', 1500, { dir: facing(route, who), opts: { up: 0.34 }, emotes: hearts(4, 100), voice: [['ask', 120]] });
      tie = { kind: 'greet', u: a.u, from: route.t, until: route.t + CAT_FOLLOW * 1000 };
      break;
    case 'gift': {
      const g = a.g ?? 0;
      comeTo(route, who, { way: 'carry', gift: { g } }, 'walk');
      const dir = facing(route, who), [dx, dz] = CAT_STEP[dir], at = { x: route.x + dx * 0.4, z: route.z + dz * 0.4 }, down = { g, at }, end = route.t + CAT_GIFT_WAIT * 1000;
      route.act('stand', 480, { dir, way: 'carry', gift: { g } }).act('gaze', 5200, { dir, opts: { up: 0.32 }, gift: down, voice: [['ask', 420]] });
      for (let i = 0; route.t < end; i++) {
        // 받을 때까지 빤히 보고, 앞발로 조금 밀어 준다.
        if (i < 4 || i % 3 === 0) route.act('tap', 1500, { dir, gift: down, tap: { key: 'nudge', desk: '', beats: [700], r: a.r } });
        route.act(i % 4 === 3 ? 'loaf' : 'gaze', Math.min(12000, Math.max(1000, end - route.t)), { dir, gift: down, opts: i % 4 === 3 ? { awake: 1 } : { up: 0.32 } });
      }
      route.act('stand', 500, { dir, way: 'carry', gift: { g } });
      slipAway(route, who, 5, a.r);
      break;
    }
    case 'took':
      route.act('gaze', 2800, { dir: facing(route, who), way: 'rub', opts: { up: 0.3 }, emotes: hearts(3), purr: true });
      rest(route, Math.max(6000, stay), a.r);
      break;
    case 'lap': {
      const lap = catLapOf(land, a.p);
      if (!lap) break;
      const [dx, dz] = CAT_STEP[lap.dir], foot = land.near(lap.x + dx * 0.75, lap.z + dz * 0.75, 2);
      if (!foot || !route.floor(foot)) break;
      route.act('wiggle', 700, { dir: catDirOf(lap.x - route.x, lap.z - route.z, 4) }).leap(lap, 460, 0.3).act('stand', 420, { dir: catDirOf(-dx, -dz, 4) }).act('gaze', 1500, { dir: lap.dir, opts: { up: 0.3 }, emotes: hearts(2), purr: true });
      route.act('curl', CAT_LAP.most - (route.t - a.t), { dir: lap.dir === 4 ? 4 : lap.dir === 6 ? 7 : 1, purr: true });
      route.act('stretch', 2400, { dir: lap.dir }).leap({ ...foot, y: 0 }, 360, 0.14);
      break;
    }
    case 'lift': tie = { kind: 'lift', u: a.u, from: a.t, until: a.t + catHoldFor(a.l) }; break;
    // 던지려 했다: 던져지지 않는다.
    case 'cling': tie = { kind: 'cling', u: a.u, from: a.t, until: a.t + CAT_CLING.wind + CAT_CLING.push + CAT_CLING.stuck }; break;
    case 'sit':
      // 얼굴에서 뛰어내린다: 적힌 자리가 내려설 바닥이다(모르는 앱은 그 자리에 그만큼 서 있는다).
      if (a.m === 2) {
        Object.assign(route, { x: who.x, z: who.z, y: CAT_CLING.up, spot: null });
        route.leap({ x: a.x, z: a.z, y: 0 }, CAT_CLING.off, 0.2);
        if (stay) rest(route, stay, a.r);
        break;
      }
      // 무릎이나 품에서 놓였다: 바닥부터 딛는다.
      if (y > 0 && !spot) route.down();
      if (a.m === 1) route.act('puff', 420, { dir: facing(route, who) }).act('groom', 2600, { dir: 1 }); else route.act('stand', 420);
      if (stay) rest(route, stay, a.r);
      break;
    case 'bury': {
      // 냄새를 맡으러 갔다가 굳고, 바닥을 긁어 묻는다. 그러고는 모르는 얼굴로 간다.
      route.act(route.y > 0 || spot ? 'gaze' : 'stand', 560, { way: 'twitch', dir: facing(route, who) });
      const at = catBeside(land, who, route, 1.02);
      if (!at || !route.floor(at)) break;
      const dir = facing(route, who);
      route.act('stand', 1000, { dir, way: 'sniff' }).act('stink', 1700, { dir }).act('dig', 2600 + Math.floor(catDraw(a.r, 'dig') * 1400), { dir }).act('stand', 380, { dir, way: 'sniff' });
      slipAway(route, who, 2.6, a.r);
      route.act('gaze', 2000, { dir: catDirOf(route.x - who.x, route.z - who.z, route.dir), way: 'proud', opts: { up: 0.02 } });
      break;
    }
    case 'seat': {
      const chair = land.by.chair.find((one) => one.seat === a.p);
      if (!chair) break;
      if (a.m === 1) {
        // 주인이 돌아와 앉는다: 책상 위로 비켜 주고 빤히 내려다본다.
        const desk = land.desks.find((one) => one.chair === a.p), tops = desk ? land.by.desk.filter((one) => one.prop === desk.id) : [], top = tops[Math.floor(catDraw(a.r, 'top') * tops.length)];
        if (!top) break;
        if (spot?.seat === a.p) { route.leap(top, CAT_LEAP.up, 0.42, 'leap', { spot: top }); route.spot = top; } else if (!route.goto(top)) break;
        route.act('gaze', 3600, { dir: facing(route, who), opts: { up: 0.2 }, voice: [['ask', 300]] });
        rest(route, Math.max(8000, stay), a.r);
        break;
      }
      if (route.goto(chair)) squat(route, stay, a.r);
      break;
    }
    case 'mail': {
      // 쪽지를 맡긴다(w 가 가져다줄 때까지의 초). w 가 없으면 맡겼던 것을 되돌려 준다.
      const g = a.g ?? 0;
      if (a.m) route.act('yawn', 1_800, { way: 'twitch' }); else route.act(route.y > 0 || spot ? 'gaze' : 'stand', 420, { way: 'twitch', dir: facing(route, who) });
      comeTo(route, who, a.w ? {} : { way: 'carry' });
      const dir = facing(route, who), hand = handOf(route, who);
      if (!a.w) {
        route.act('stand', 620, { dir, way: 'carry' });
        paper = { at: route.t, g, from: null, to: hand };
        route.act('gaze', 2_600, { dir, way: 'proud', opts: { up: 0.1 } });
        rest(route, 6_000, a.r);
        break;
      }
      // 올려다보고 냄새를 맡아 보고 문다. 그러고는 곧바로 가져다주지 않는다: 몇 칸 비켜 가서 세수부터 한다.
      route.act('gaze', 1_000, { dir, opts: { up: 0.34 }, voice: [['ask', 160]] }).act('stand', 1_100, { dir, way: 'sniff' });
      paper = { at: route.t, g, from: hand, to: null };
      route.act('stand', 700, { dir, way: 'carry' });
      slipAway(route, who, 2.6, a.r);
      route.act('gaze', 1_700, { dir: 0, look: Math.floor(catDraw(a.r, 'where') * 0x7fffffff) }).act('groom', 6_200, { dir: 1 });
      break;
    }
    case 'post': {
      // 맡아 둔 쪽지를 그 책상(p)에 붙인다. 오르지 않는 책상이면 앞 바닥(to)에서 한다.
      const home = land.homes.find((one) => one.desk === a.p) ?? { ...who, y: 0.74 }, tops = land.by.desk.filter((one) => one.prop === a.p), top = tops[Math.floor(catDraw(a.r, 'top') * tops.length)];
      if (a.m) route.act('yawn', 2_000).act('stretch', 2_400);
      if (!top || !route.goto(top)) route.floor(who);
      const dir = catDirOf(home.x - route.x, home.z - route.z, route.dir);
      route.act('stand', 700, { dir, way: 'carry' });
      paper = { at: route.t, g: a.g ?? 0, from: null, to: { x: home.x, y: home.y + 0.42, z: home.z } };
      // 앞발로 꾹 눌러 붙이고, 해냈다는 얼굴을 한다.
      route.act('tap', 1_400, { dir, tap: { key: 'nudge', desk: '', beats: [CAT_MAIL.fly + 60], r: a.r } }).act('gaze', 2_800, { dir: top && route.spot === top ? top.dir : 0, way: 'proud', opts: { up: 0.2 } });
      rest(route, 8_000, a.r);
      break;
    }
    case 'meet': {
      // 아기 고양이의 상자(to)를 누가 열었다: 달려와 지켜보다가 털을 세우고, 끝에는 빈 상자를 차지한다. 상자는 연 사람의 화면에만 있다(catParcel.ts). m 은 그 화면이 돌아간 만큼.
      const turn = a.m ?? 0, at = (by: readonly [number, number]) => ({ ...catParcelAt(who, turn, by), y: 0 }), east = catParcelDir(turn, 2), front = catParcelDir(turn, 0), wide = { open: 1, pupil: 1 };
      if (a.i) route.act('yawn', 900, { way: 'twitch' }); else route.act(route.y > 0 || spot ? 'gaze' : 'stand', 360, { way: 'twitch', dir: facing(route, who), emotes: [['bang', 0]] });
      route.down();
      const path = catParcelWay(land, who, turn, route);
      if (path) route.along(path, 'run', Math.min(CAT_MEET_COME.most, path.far / CAT_GAIT.run * 1000));
      route.act('gaze', CAT_MEET_COME.ready, { dir: path ? east : facing(route, who), opts: { up: 0.05 } });
      const from = zero = route.t, till = (ms: number) => Math.max(0, from + ms - route.t);
      if (!path) { rest(route, 9_000, a.r); break; }
      route.act('gaze', till(CAT_MEET.puff), { dir: east, opts: { up: -0.1, eyes: { open: 1, pupil: 1.06 } } }).leap(at(CAT_MEET_AT.back), 330, 0.34, 'puff', { dir: east, emotes: [['bang', 80]] }).act('puff', till(CAT_MEET.calm), { dir: east, beat: [0.33, 1] });
      route.act('gaze', till(CAT_MEET.peer), { dir: east, opts: { up: 0.05, eyes: wide } }).act('gaze', till(CAT_MEET.go), { dir: east, opts: { up: -0.12, side: 0.3, eyes: wide } });
      route.along(catLine(route, at(CAT_MEET_AT.ready)), 'walk', till(CAT_MEET.wiggle)).act('wiggle', till(CAT_MEET.leap), { dir: east }).leap(at(CAT_MEET_AT.in), till(CAT_MEET.sit), 0.8, 'leap', { dir: east });
      route.act('sit', till(CAT_MEET.glad), { dir: front }).act('sit', till(CAT_MEET.loaf), { dir: front, opts: { eyes: { style: 'happy', open: 1 } } }).act('loaf', Math.max(6_000, stay), { dir: front, opts: { awake: 1 } });
      route.leap(at(CAT_MEET_AT.out), 440, 0.6).act('stand', 220);
      break;
    }
    case 'crash': {
      const kind = CAT_BIG_ORDER[a.m ?? 0] ?? 'dash';
      crash = catCrashSteps(route, kind, a.p ?? '', catBigCount(kind, a.r), a.r, who);
      break;
    }
  }

  const busy = route.t;
  if (tie) return { anchor: a, plan: route.plan(), tie, busy: tie.until, until: tie.until, crash, bait };
  const plan = catAfter(world, route, a.r);
  return { anchor: a, plan, tie, busy, until: plan.t1, crash, bait, ...(paper ? { paper } : {}), ...(zero === undefined ? {} : { zero }) };
}

/** route 가 끝난 자리와 시각에서 시간표로 돌아가는 길을 이어 붙인다. */
export function catAfter(world: CatWorld, route: CatRoute, salt: number): CatPlan {
  const n = catDayOf(route.t), k = catSlotOf(route.t), late = catSlotStart(n, k) + CAT_SLOT - route.t < 45000;
  const tail = catSlotPlan(world, n, late ? k + 1 : k, { t: route.t, at: route, salt: catClamp(salt, 1, 0xffffffff) }), own = route.plan();
  return tail ? { ...tail, t0: own.t0, steps: [...own.steps, ...tail.steps] } : own;
}

/** 이 시각의 보통 시간표. 자리가 하나도 없는 배치면 null. */
export const catDaily = (world: CatWorld, at: number): CatPlan | null => (world.land.alive ? catSlotPlan(world, catDayOf(at), catSlotOf(at)) : null);
