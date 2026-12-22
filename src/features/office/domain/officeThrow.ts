/**
 * 던지기 계산 — 던지는 순간에 처음부터 끝까지 한꺼번에 계산해, 사람마다 언제 어디를 지나 어디서 멈추는지를 돌려준다. three 도 DOM 도 없다.
 *
 * 사람은 원, 벽 · 가구는 걷기와 같은 판정(officeHits)이다. **같은 값(누구를 · 어디서 · 어느 쪽으로 · 둘레의 사람들)과 같은 배치면 어느
 * PC 에서 돌려도 같은 자리에서 멈춘다**: 늘 1/120초씩, 사람은 계정 id 의 순서로, 사칙연산과 Math.sqrt 만 쓴다(난수 · sin · cos 를 넣지 않는다).
 * 그린 뒤의 화면은 이 결과를 시간으로 읽기만 하므로(domain/officePlay.ts) 화면의 프레임 수와 무관하다.
 * 숫자는 한솔이 만져 본 맛보기의 값이다(docs/superpowers/mockups/2026-12-10-office-taster.html 의 '던지기').
 */
import type { OfficeLiveDeed, OfficeThrowNear } from '../../../shared/officeDeed.ts';
import { OFFICE_BODY_RADIUS, officeHits, officeNearestFree } from './officeGrid.ts';
import type { OfficeGrid } from './officeGrid.ts';
import type { OfficeSink } from './officeFlush.ts';

export const OFFICE_THROW = {
  /** 계산 한 걸음(초). */
  step: 1 / 120,
  /** 던지는 속도(초당 칸), 나는 시간(초), 나는 동안과 바닥에서 한 걸음마다 남는 속도. */
  speed: 10.5, air: 0.5, dragAir: 0.99875, dragGround: 0.9802,
  /** 사람과 사람이 닿는 거리(칸), 손을 떠나는 자리(던지는 사람 앞 칸). */
  body: 0.6, hand: 0.3,
  /** 벽 · 가구에서 되튀는 몫, 서 있는 사람에게 넘겨주는 힘, 밀리지 않는 사람에게서 되튀는 힘. */
  wall: 0.62, push: 0.85, fixed: 1.7,
  /** 이보다 느려지면 멈춘다. 구른 거리 1칸에 도는 각(라디안). */
  rest: 0.55, spin: 2.6,
  /** 아무리 길어도 여기서 끊는다(초). 부딪히지 않으면 1.7초에 멈춘다. */
  longest: 2,
  /** 밀리지 않는 사람이 휘청하는 거리(그 사람의 책상 · 의자에 부딪혔을 때), 다시 휘청할 때까지(초). */
  shake: 1, again: 0.46,
} as const;

export type OfficeThrowTune = Readonly<Record<keyof typeof OFFICE_THROW, number>>;
/** 책상 위 물건(domain/officeThings.ts): 사람보다 느리고 작다. 벽에 부딪혀도 곁의 사람을 휘청하게 하지 않는다 — 직접 맞은 사람만 휘청한다. */
export const OFFICE_THROW_THING: OfficeThrowTune = { ...OFFICE_THROW, speed: 8, air: 0.45, body: 0.45, shake: 0 };

/** 한 사람의 궤적. from 부터 움직이고(연쇄로 맞은 때) to 에 멈춘다 — 둘 다 던진 순간에서 센 초. 그 뒤로 누워 있는 것은 읽는 쪽이 센다. */
export interface OfficeThrowTrack {
  readonly u: string;
  readonly from: number;
  readonly to: number;
  /** 던져진 사람인지(포물선으로 떠서 난다). 부딪혀 넘어진 사람이면 false. */
  readonly thrown: boolean;
  /** 한 걸음마다 [x, z, 돈 각, 빠르기]. 첫 묶음은 from 의 자리다. officeThrowAt 으로 읽는다. */
  readonly path: readonly number[];
  /** 멈춘 자리. 늘 설 수 있는 자리다. */
  readonly end: { readonly x: number; readonly z: number };
  /** 변기에 빠졌다(domain/officeFlush.ts): 그 가구의 id. 이때 to 는 닿은 때, end 는 닿은 자리다. */
  readonly sunk?: string;
}

/** 소리(말풍선) 하나: 쿵(벽 · 가구에 부딪혔다) · 으악(맞아서 넘어졌다) · 앗(밀리지 않는 사람이 휘청했다). */
export interface OfficeThrowSound { readonly at: number; readonly u: string; readonly what: 'thud' | 'hit' | 'shake' }

export interface OfficeThrowResult {
  /** 움직인 사람들. 움직이기 시작한 차례다(첫째가 던져진 사람). */
  readonly tracks: readonly OfficeThrowTrack[];
  /** 시간의 차례. */
  readonly sounds: readonly OfficeThrowSound[];
}

interface Body {
  u: string; x: number; z: number; vx: number; vz: number;
  fixed: boolean; rolling: boolean; thrown: boolean; thud: boolean;
  /** 멈춘 자리까지 적었다. */
  done: boolean;
  air: number; roll: number;
  from: number; to: number; path: number[];
  shaken: number;
  sunk?: string;
}

/**
 * 받은 자리는 소수 둘째 자리로 맞춘 것이라 벽 · 가구의 가장자리에 걸칠 수 있다. 그대로 두면 한 걸음도 못 구른다: 그만큼만 비키고,
 * 그래도 걸리면 가장 가까운 설 수 있는 칸으로 옮긴다(모든 PC 가 같은 함수로 고른다).
 */
function unstuck(grid: OfficeGrid, x: number, z: number): { x: number; z: number } {
  for (const dx of [0, 0.006, -0.006]) for (const dz of [0, 0.006, -0.006]) if (!officeHits(grid, x + dx, z + dz)) return { x: x + dx, z: z + dz };
  return officeNearestFree(grid, x, z) ?? { x, z };
}

/**
 * 던지기 하나. by 는 던진 사람(부딪히는 사람에서 뺀다), deed 는 **방송으로 나간 그 값**이다 — 던진 사람도 반올림된 이 값으로 계산해야 모두와 같다.
 * tune 은 던지는 것의 성질이다: 주지 않으면 사람, 책상 위 물건은 OFFICE_THROW_THING.
 * sinks 는 빠지는 자리(변기 — domain/officeFlush.ts)다: 던져진 사람이 거기에 부딪히면 튕기지 않고 그 자리에서 궤적이 끝난다(sunk). 누가 앉아 있는
 * 변기는 여느 가구와 같다 — 앉은 사람도 deed 에 실려 있어 모든 PC 가 같게 안다.
 */
export function officeThrow(grid: OfficeGrid, by: string, deed: Extract<OfficeLiveDeed, { k: 't' }>, tune: OfficeThrowTune = OFFICE_THROW, sinks: readonly OfficeSink[] = []): OfficeThrowResult {
  const { step, hand, body: reach } = tune, [ix, iz] = deed.i, sounds: OfficeThrowSound[] = [], order: Body[] = [];
  const body = (u: string, x: number, z: number, fixed: boolean): Body => ({
    u, x, z, vx: 0, vz: 0, fixed, rolling: false, thrown: false, thud: false, done: false, air: 0, roll: 0, from: -1, to: -1, path: [], shaken: -1,
  });
  const start = unstuck(grid, deed.x, deed.z), thrown = body(deed.to, start.x, start.z, false);
  if (!officeHits(grid, start.x + ix * hand, start.z + iz * hand)) { thrown.x += ix * hand; thrown.z += iz * hand; }   // 바로 벽이면 벽 속에 넣지 않는다
  const bodies = [thrown];
  for (const [u, x, z, fixed] of deed.near as readonly OfficeThrowNear[]) {
    if (u === by || bodies.some((one) => one.u === u)) continue;
    const at = fixed ? { x, z } : unstuck(grid, x, z);
    bodies.push(body(u, at.x, at.z, fixed === 1));
  }
  bodies.sort((a, b) => (a.u < b.u ? -1 : 1));

  const inside = (box: OfficeSink, x: number, z: number, pad: number) => x > box.x0 - pad && x < box.x1 + pad && z > box.z0 - pad && z < box.z1 + pad;
  const open = sinks.filter((sink) => !deed.near.some(([, x, z, fixed]) => fixed === 1 && inside(sink, x, z, 0)));
  // 부딪힌 것이 정말 변기인지: 변기를 뺀 격자에서는 닿지 않아야 한다(변기 바로 뒤의 벽에 부딪힌 것은 아니다).
  const bare: OfficeGrid = open.length ? { ...grid, solids: grid.solids.filter((s) => !open.some((one) => one.x0 === s.x0 && one.z0 === s.z0 && one.x1 === s.x1 && one.z1 === s.z1)) } : grid;
  const sinkAt = (one: Body, x: number, z: number) => (one.thrown && open.length ? open.find((sink) => inside(sink, x, z, OFFICE_BODY_RADIUS) && !officeHits(bare, x, z)) : undefined);

  const knock = (one: Body, now: number) => {
    // 멈췄다가 또 맞은 사람: 누워 있던 동안은 그 자리로 채워 궤적 하나로 잇는다.
    if (one.from < 0) { one.from = now; one.path.push(one.x, one.z, 0, 0); order.push(one); }
    else for (let k = one.path.length / 4; k <= Math.round((now - one.from) / step); k++) one.path.push(one.x, one.z, one.roll, 0);
    one.rolling = true; one.thud = false; one.done = false;
  };
  const shake = (one: Body, now: number) => {
    if (one.shaken >= 0 && now - one.shaken < tune.again) return;
    one.shaken = now;
    sounds.push({ at: now, u: one.u, what: 'shake' });
  };
  const thud = (one: Body, now: number) => {
    if (!one.thud) { one.thud = true; sounds.push({ at: now, u: one.u, what: 'thud' }); }
    for (const other of bodies) {
      const dx = other.x - one.x, dz = other.z - one.z;
      if (other.fixed && dx * dx + dz * dz < tune.shake * tune.shake) shake(other, now);
    }
  };

  thrown.thrown = true; thrown.air = tune.air;
  thrown.vx = ix * tune.speed; thrown.vz = iz * tune.speed;
  knock(thrown, 0);

  const last = Math.round(tune.longest / step);
  for (let n = 0; n < last && bodies.some((one) => one.rolling); n++) {
    const now = n * step;
    for (const one of bodies) {
      if (!one.rolling) continue;
      let x = one.x + one.vx * step, z = one.z + one.vz * step;
      const sink = open.length ? sinkAt(one, x, one.z) ?? sinkAt(one, officeHits(grid, x, one.z) ? one.x : x, z) : undefined;
      if (sink) { one.sunk = sink.id; one.rolling = false; one.vx = 0; one.vz = 0; continue; }
      if (officeHits(grid, x, one.z)) { one.vx = -one.vx * tune.wall; x = one.x; thud(one, now); }
      if (officeHits(grid, x, z)) { one.vz = -one.vz * tune.wall; z = one.z; thud(one, now); }
      one.x = x; one.z = z;
      for (const other of bodies) {
        if (other === one || other.sunk) continue;
        const dx = other.x - one.x, dz = other.z - one.z, d = Math.sqrt(dx * dx + dz * dz);
        if (d >= reach || d < 1e-4) continue;
        const ux = dx / d, uz = dz / d, closing = (one.vx - other.vx) * ux + (one.vz - other.vz) * uz;
        if (closing > 0) {
          const force = (other.fixed ? tune.fixed : tune.push) * closing;
          one.vx -= force * ux; one.vz -= force * uz;
          if (other.fixed) shake(other, now);
          else {
            if (!other.rolling) { knock(other, now); sounds.push({ at: now, u: other.u, what: 'hit' }); }
            other.vx += force * ux; other.vz += force * uz;
          }
        }
        // 겹친 만큼 떼어 놓는다. 구르지 않는 사람은 그대로 두고(그려지는 자리와 어긋난다) 구르는 쪽이 다 비킨다.
        const push = (reach - d) * (other.rolling ? 0.5 : 1);
        if (!officeHits(grid, one.x - ux * push, one.z - uz * push)) { one.x -= ux * push; one.z -= uz * push; }
        if (other.rolling && !officeHits(grid, other.x + ux * push, other.z + uz * push)) { other.x += ux * push; other.z += uz * push; }
      }
      const keep = one.air > 0 ? tune.dragAir : tune.dragGround;
      one.vx *= keep; one.vz *= keep; one.air -= step;
      const speed = Math.sqrt(one.vx * one.vx + one.vz * one.vz);
      one.roll += speed * step * tune.spin;
      if (one.air <= 0 && speed < tune.rest) { one.rolling = false; one.vx = 0; one.vz = 0; }
    }
    // 이 걸음이 끝난 자리를 적는다(다음 사람이 밀어 옮긴 것까지).
    for (const one of order) {
      if (one.done) continue;
      one.path.push(one.x, one.z, one.roll, Math.sqrt(one.vx * one.vx + one.vz * one.vz));
      one.to = now + step;
      one.done = !one.rolling;
    }
  }
  return {
    sounds,
    tracks: order.map((one) => ({
      u: one.u, from: one.from, to: one.to, thrown: one.thrown, path: one.path,
      end: officeHits(grid, one.x, one.z) ? officeNearestFree(grid, one.x, one.z) ?? { x: one.x, z: one.z } : { x: one.x, z: one.z },
      ...(one.sunk ? { sunk: one.sunk } : {}),
    })),
  };
}

/** 궤적을 한 때(던진 순간에서 센 초)에서 읽는다: 자리 · 돈 각 · 빠르기. from 앞이면 처음, to 뒤면 멈춘 자리다. */
export function officeThrowAt(track: OfficeThrowTrack, at: number): { x: number; z: number; roll: number; speed: number } {
  const { path } = track, last = path.length / 4 - 1;
  if (at >= track.to) return { ...track.end, roll: path[last * 4 + 2], speed: 0 };
  const k = Math.min(last, Math.max(0, (at - track.from) / OFFICE_THROW.step)), a = Math.floor(k) * 4, b = Math.min(last * 4, a + 4), part = k - Math.floor(k);
  const mix = (i: number) => path[a + i] + (path[b + i] - path[a + i]) * part;
  return { x: mix(0), z: mix(1), roll: mix(2), speed: mix(3) };
}
