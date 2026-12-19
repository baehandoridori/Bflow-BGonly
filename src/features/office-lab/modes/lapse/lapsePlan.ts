/**
 * 오늘의 퇴근 — 시험용 동료들의 하루 일정과 사무실 안의 자리(앉을 곳 · 커피 · 회의). 화면과 무관한 셈만 한다.
 * 시각은 하루의 분(0~1440). 같은 날이면 늘 같은 하루가 나온다(날짜로 씨앗을 정한다).
 */
import type { OfficeFacing, OfficeLayout, OfficeProp } from '../../../../shared/officeLayout.ts';
import { officeFurniture } from '../../../office/domain/officeFurniture.ts';
import { facingOf, seeded } from '../labUtil.ts';

export const LAPSE_START = 8 * 60;
export const LAPSE_END = 23 * 60;

export const LAPSE_NAMES = ['김도트', '이픽셀', '박타일', '최스프라이트', '정셰이더', '한레이어', '오앵커', '윤키프레임'] as const;
/** 사람마다의 빛 줄기 색. */
export const LAPSE_COLORS = [0xff6b9a, 0x6bd5ff, 0xffd36a, 0x8cff8a, 0xc59bff, 0xff9a5a, 0x5affd8, 0xff5ae0] as const;

export type LapseEventKind = 'arrive' | 'coffee' | 'lunch-out' | 'lunch-in' | 'meeting-in' | 'meeting-out' | 'leave';

export interface LapseEvent { at: number; kind: LapseEventKind }

export interface LapsePlan {
  name: string;
  color: number;
  arrive: number;
  leave: number;
  lunch: [number, number] | null;
  meeting: [number, number] | null;
  coffees: number[];
  /** 시각 순으로 늘어선 할 일. */
  events: LapseEvent[];
}

const overlaps = (t: number, span: [number, number] | null, pad = 10) => !!span && t > span[0] - pad && t < span[1] + pad;

/** 오늘 날짜로 정해지는 씨앗. */
export function lapseDaySeed(now = new Date()): number {
  return now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
}

export function lapsePlans(seed: number): LapsePlan[] {
  const rand = seeded(seed);
  const r = (lo: number, hi: number) => Math.round(lo + rand() * (hi - lo));
  const count = LAPSE_NAMES.length;
  const first = Math.floor(rand() * count);
  let last = Math.floor(rand() * count);
  if (last === first) last = (last + 3) % count;
  // 회의에는 서넛이 같이 간다.
  const meetingAt = r(14 * 60 + 30, 15 * 60 + 30), meetingLen = r(40, 70);
  const attendees = new Set<number>();
  while (attendees.size < 3 + Math.floor(rand() * 2)) attendees.add(Math.floor(rand() * count));
  return LAPSE_NAMES.map((name, i) => {
    const arrive = i === first ? r(8 * 60 + 38, 8 * 60 + 47) : r(9 * 60, 10 * 60 + 40);
    const leave = i === last ? r(22 * 60 + 5, 22 * 60 + 30) : r(18 * 60 + 10, 21 * 60 + 40);
    const lunch: [number, number] | null = rand() < 0.8 ? (() => { const s = r(11 * 60 + 50, 12 * 60 + 40); return [s, s + r(45, 70)] as [number, number]; })() : null;
    const meeting: [number, number] | null = attendees.has(i) ? [meetingAt, meetingAt + meetingLen] : null;
    const coffees: number[] = [];
    const wanted = 1 + Math.floor(rand() * 3);
    for (let k = 0; k < wanted * 3 && coffees.length < wanted; k++) {
      const t = r(arrive + 30, leave - 30);
      if (overlaps(t, lunch) || overlaps(t, meeting) || coffees.some((c) => Math.abs(c - t) < 60)) continue;
      coffees.push(t);
    }
    coffees.sort((a, b) => a - b);
    const events: LapseEvent[] = [{ at: arrive, kind: 'arrive' }, { at: leave, kind: 'leave' }];
    for (const at of coffees) events.push({ at, kind: 'coffee' });
    if (lunch && lunch[0] > arrive + 20 && lunch[1] < leave - 20) events.push({ at: lunch[0], kind: 'lunch-out' }, { at: lunch[1], kind: 'lunch-in' });
    if (meeting && meeting[0] > arrive && meeting[1] < leave) events.push({ at: meeting[0], kind: 'meeting-in' }, { at: meeting[1], kind: 'meeting-out' });
    events.sort((a, b) => a.at - b.at);
    return { name, color: LAPSE_COLORS[i % LAPSE_COLORS.length], arrive, leave, lunch: events.some((e) => e.kind === 'lunch-out') ? lunch : null, meeting, coffees, events };
  });
}

export interface LapseSeat { x: number; z: number; face: OfficeFacing; desk: boolean }

interface Box { x: number; z: number; w: number; d: number }

function boxOf(prop: OfficeProp): Box | null {
  const t = officeFurniture(prop.kind);
  if (!t) return null;
  const turned = prop.rot % 2 === 1;
  return { x: prop.x, z: prop.z, w: turned ? t.d : t.w, d: turned ? t.w : t.d };
}

const centerOf = (box: Box) => ({ x: box.x + box.w / 2, z: box.z + box.d / 2 });

/** 앉을 자리: 책상 곁의 의자가 먼저, 그다음 소파 · 스툴 · 회의 의자. */
export function lapseSeats(layout: OfficeLayout): LapseSeat[] {
  const desks = layout.props.filter((prop) => prop.kind === 'desk').map(boxOf).filter((box): box is Box => !!box);
  const deskSeats: LapseSeat[] = [], otherSeats: LapseSeat[] = [];
  for (const prop of layout.props) {
    const t = officeFurniture(prop.kind), box = boxOf(prop);
    if (!t || !box) continue;
    const c = centerOf(box);
    if (prop.kind === 'chair') {
      // 가장 가까운 책상(한 칸 안)을 바라본다.
      let best: Box | null = null, bestD = Infinity;
      for (const desk of desks) {
        const dx = Math.max(desk.x - c.x, 0, c.x - (desk.x + desk.w)), dz = Math.max(desk.z - c.z, 0, c.z - (desk.z + desk.d));
        const d = Math.hypot(dx, dz);
        if (d < bestD) { bestD = d; best = desk; }
      }
      if (best && bestD <= 1.05) {
        const dc = centerOf(best);
        deskSeats.push({ x: c.x, z: c.z, face: facingOf(dc.x - c.x, dc.z - c.z), desk: true });
      } else otherSeats.push({ x: c.x, z: c.z, face: 'D', desk: false });
    } else if (t.rest) {
      for (const [sx, sz] of t.rest.spots) {
        let ox = sx, oz = sz;
        for (let k = 0; k < prop.rot; k++) [ox, oz] = [-oz, ox];
        otherSeats.push({ x: c.x + ox, z: c.z + oz, face: 'D', desk: false });
      }
    } else if (t.seat) otherSeats.push({ x: c.x, z: c.z, face: 'D', desk: false });
  }
  return [...deskSeats, ...otherSeats];
}

const COFFEE_KINDS = ['coffee', 'water', 'showcase', 'fridge', 'sink', 'microwave'];
const MEETING_KINDS = ['meetingtable', 'gameboard', 'lowtable', 'bartable', 'table', 'sofa', 'sofa2'];

/** 커피를 타러 가는 곳(없으면 null). */
export function lapseCoffeeSpot(layout: OfficeLayout): { x: number; z: number } | null {
  for (const kind of COFFEE_KINDS) {
    const prop = layout.props.find((one) => one.kind === kind), box = prop && boxOf(prop);
    if (box) return centerOf(box);
  }
  return null;
}

/** 회의하러 모이는 곳(없으면 null). */
export function lapseMeetingSpot(layout: OfficeLayout): { x: number; z: number } | null {
  for (const kind of MEETING_KINDS) {
    const prop = layout.props.find((one) => one.kind === kind), box = prop && boxOf(prop);
    if (box) return centerOf(box);
  }
  return null;
}

export function lapseClock(minutes: number): string {
  const m = Math.max(0, Math.floor(minutes));
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function lapseSpan(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`;
}

// ─── 하루의 일들(수다 · 방구 · 운동 · 던지기) ───────────────────────────────────────────────────────

export type LapseHappeningKind = 'chat' | 'fart' | 'gym' | 'throw';
export type LapseGymKind = 'treadmill' | 'benchpress';

/** 하루 중에 생기는 일 하나. who · other 는 동료 번호(other 는 수다 · 던지기의 상대). */
export interface LapseHappening {
  at: number;
  kind: LapseHappeningKind;
  who: number;
  other: number;
  gym: LapseGymKind;
  /** 운동하는 시간(하루의 분). */
  minutes: number;
  /** 수다의 대사 번호. */
  line: number;
}

/** 수다 한 판(번갈아 말한다). */
export const LAPSE_CHATS: ReadonlyArray<readonly string[]> = [
  ['이거 오늘까지죠?', '네… 아마도요', '아마도요?!'],
  ['점심 뭐 먹었어요?', '김밥이요', '또요?'],
  ['렌더 걸어 놨어요?', '방금 걸었어요!'],
  ['이 컷 한 번 봐 줄래요?', '오 좋은데요?', '진짜요? 헤헤'],
  ['배경 수정 들어왔어요', '헉 또요?', '이번이 마지막이래요'],
  ['커피 사러 갈 사람~', '저요 저요!'],
  ['오늘 칼퇴 가능?', '…모르겠어요', '파이팅'],
  ['이 파일 누가 열어 놨어요?', '앗 저예요 닫을게요'],
];

/** 그 시각에 자리에 있을 사람인지(출퇴근 · 점심 · 회의 · 커피 둘레는 비운다). */
export function lapsePresentAt(plan: LapsePlan, t: number, pad = 15): boolean {
  if (t < plan.arrive + pad || t > plan.leave - pad) return false;
  if (plan.lunch && t > plan.lunch[0] - pad && t < plan.lunch[1] + pad) return false;
  if (plan.meeting && t > plan.meeting[0] - pad && t < plan.meeting[1] + pad) return false;
  return !plan.coffees.some((c) => Math.abs(c - t) < 12);
}

/** 하루의 일들 — 종류마다 적어도 한 번씩, 그 시각에 자리에 있는 사람으로 고른다(같은 날이면 늘 같다). */
export function lapseHappenings(seed: number, plans: readonly LapsePlan[]): LapseHappening[] {
  const rand = seeded((seed * 31 + 977) >>> 0);
  const r = (lo: number, hi: number) => Math.round(lo + rand() * (hi - lo));
  const wants: Array<[LapseHappeningKind, number, number]> = [
    ['chat', 9 * 60 + 50, 10 * 60 + 40], ['fart', 10 * 60 + 20, 11 * 60 + 20], ['gym', 12 * 60 + 5, 13 * 60 + 10],
    ['chat', 13 * 60 + 40, 14 * 60 + 10], ['fart', 13 * 60 + 50, 14 * 60 + 40], ['chat', 15 * 60 + 50, 16 * 60 + 30],
    ['throw', 16 * 60 + 20, 17 * 60 + 30], ['chat', 17 * 60 + 30, 18 * 60 + 20], ['gym', 18 * 60 + 40, 19 * 60 + 50],
    ['fart', 19 * 60 + 10, 20 * 60 + 20], ['throw', 20 * 60 + 5, 21 * 60], ['chat', 20 * 60 + 40, 21 * 60 + 20],
  ];
  const out: LapseHappening[] = [];
  let gyms = 0, line = Math.floor(rand() * LAPSE_CHATS.length);
  for (const [kind, lo, hi] of wants) {
    const pair = kind === 'chat' || kind === 'throw';
    let t = r(lo, hi);
    for (let tries = 0; tries < 24; tries++, t += 10) {
      const here = plans.map((plan, i) => (lapsePresentAt(plan, t) ? i : -1)).filter((i) => i >= 0)
        // 같은 사람이 한 시간 안에 또 나서지 않게.
        .filter((i) => !out.some((h) => Math.abs(h.at - t) < 60 && (h.who === i || h.other === i)));
      if (here.length < (pair ? 2 : 1)) continue;
      // 고루 나서게: 지금까지 덜 나온 사람부터(같으면 아무나).
      const turns = (i: number) => out.filter((h) => h.who === i || h.other === i).length;
      const least = (list: number[]) => { const low = Math.min(...list.map(turns)); const pool = list.filter((i) => turns(i) === low); return pool[Math.floor(rand() * pool.length)]; };
      const who = least(here);
      const rest = here.filter((i) => i !== who);
      const other = pair ? least(rest) : -1;
      out.push({ at: t, kind, who, other, gym: gyms % 2 === 0 ? 'treadmill' : 'benchpress', minutes: r(25, 45), line: line % LAPSE_CHATS.length });
      if (kind === 'gym') gyms += 1;
      if (kind === 'chat') line += 1 + Math.floor(rand() * 2);
      break;
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** 운동 기구 하나: 사람이 올라서는 자리(x, z — 기구 위)와 보는 쪽, 오르내리는 자리(stand), 실험실이 놓은 것이면 prop. */
export interface LapseGym {
  kind: LapseGymKind;
  x: number;
  z: number;
  dir: OfficeFacing;
  stand: { x: number; z: number };
  /** 배치에 없어서 실험실이 잠깐 놓은 기구(저장하지 않는다). */
  prop: OfficeProp | null;
}

const GYM_DIR: readonly OfficeFacing[] = ['U', 'L', 'D', 'R'];

/** 기구 둘레에서 설 수 있는 가장 가까운 자리. */
function standBeside(box: Box, walkable: (x: number, z: number) => boolean): { x: number; z: number } | null {
  const c = centerOf(box);
  const spots: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < box.w; i++) { spots.push({ x: box.x + i + 0.5, z: box.z + box.d + 0.5 }, { x: box.x + i + 0.5, z: box.z - 0.5 }); }
  for (let j = 0; j < box.d; j++) { spots.push({ x: box.x - 0.5, z: box.z + j + 0.5 }, { x: box.x + box.w + 0.5, z: box.z + j + 0.5 }); }
  const ok = spots.filter((s) => walkable(s.x, s.z)).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
  return ok[0] ?? null;
}

/**
 * 러닝머신과 벤치프레스: 배치에 있으면 그것을, 없으면 테라스(없으면 실내의 구석)에 실험실이 잠깐 놓는다. 둘 다 못 놓으면 빈 목록.
 * walkable 은 그 자리에 설 수 있는지(무대의 것).
 */
export function lapseGyms(layout: OfficeLayout, walkable: (x: number, z: number) => boolean, spawn: { x: number; z: number }): LapseGym[] {
  const out: LapseGym[] = [];
  const used: Box[] = [];
  for (const kind of ['treadmill', 'benchpress'] as const) {
    const prop = layout.props.find((one) => one.kind === kind), box = prop && boxOf(prop);
    if (prop && box) {
      const stand = standBeside(box, walkable);
      if (stand) { const c = centerOf(box); out.push({ kind, x: c.x, z: c.z + 0.12, dir: kind === 'treadmill' ? GYM_DIR[prop.rot] : 'D', stand, prop: null }); used.push(box); continue; }
    }
    // 새로 놓을 자리: 발 디딜 칸이 모두 비어 있고 곁에 설 자리가 있는 곳. 테라스면 크게 더하고, 벽 · 가구에 붙을수록(구석) 더한다.
    const t = officeFurniture(kind);
    if (!t) continue;
    const terraces = layout.rooms.filter((room) => room.kind === 'terrace').flatMap((room) => room.rects);
    const onTerrace = (x: number, z: number) => terraces.some((rc) => x >= rc.x && x < rc.x + rc.w && z >= rc.z && z < rc.z + rc.d);
    let best: { box: Box; score: number; stand: { x: number; z: number } } | null = null;
    for (const room of layout.rooms) for (const rc of room.rects) {
      for (let cx = rc.x; cx + t.w <= rc.x + rc.w; cx++) for (let cz = rc.z; cz + t.d <= rc.z + rc.d; cz++) {
        const box: Box = { x: cx, z: cz, w: t.w, d: t.d };
        let free = true;
        for (let i = 0; i < t.w && free; i++) for (let j = 0; j < t.d && free; j++) free = walkable(cx + i + 0.5, cz + j + 0.5);
        if (!free || used.some((u) => cx < u.x + u.w + 1 && cx + t.w + 1 > u.x && cz < u.z + u.d + 1 && cz + t.d + 1 > u.z)) continue;
        const stand = standBeside(box, walkable);
        if (!stand) continue;
        const c = centerOf(box);
        if (Math.hypot(c.x - spawn.x, c.z - spawn.z) < 3.5) continue;
        let tucked = 0;
        for (let i = -1; i <= t.w; i++) for (const j of [-1, t.d]) if (!walkable(cx + i + 0.5, cz + j + 0.5)) tucked += 1;
        for (let j = 0; j < t.d; j++) for (const i of [-1, t.w]) if (!walkable(cx + i + 0.5, cz + j + 0.5)) tucked += 1;
        // 다른 기구 곁이면 더한다(운동하는 구석 하나).
        const near = used.length ? -Math.min(...used.map((u) => Math.hypot(centerOf(u).x - c.x, centerOf(u).z - c.z))) * 0.6 : 0;
        // 걸어 다닐 길을 다 막지 않게: 벽에 너무 둘러싸인 곳(설 자리 하나뿐)은 괜찮지만, 사방이 열린 한가운데는 덜 고른다.
        const score = (onTerrace(c.x, c.z) ? 100 : 0) + tucked * 2 + near;
        if (!best || score > best.score) best = { box, score, stand };
      }
    }
    if (!best) continue;
    used.push(best.box);
    const c = centerOf(best.box);
    out.push({ kind, x: c.x, z: c.z + 0.12, dir: kind === 'treadmill' ? 'U' : 'D', stand: best.stand, prop: { id: `lab-lapse-${kind}`, kind, x: best.box.x, z: best.box.z, rot: 0 } });
  }
  return out;
}

/** 이름 뒤의 조사: 받침이 있으면 앞의 것(이 · 을 · 과), 없으면 뒤의 것(가 · 를 · 와). */
export function lapseJosa(name: string, withFinal: string, withoutFinal: string): string {
  const code = name.charCodeAt(name.length - 1);
  if (code < 0xac00 || code > 0xd7a3) return `${name}${withoutFinal}`;
  return `${name}${(code - 0xac00) % 28 ? withFinal : withoutFinal}`;
}
