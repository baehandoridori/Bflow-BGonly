/**
 * 사무실 '같이 있기'의 **한 번짜리 일**(방구 · 담배 · 창문 여닫기 · 인사 · 손잡기 · 들기 · 던지기 · 책상 위 물건)의 규격 — 메인(통로)과 화면이 같이 쓴다.
 *
 * 움직임(officeLive.ts 의 OfficeLiveMove)은 '지금 전부'라 겹치면 마지막 하나만 보내도 되지만, 이것은 하나하나가 일이라 합치지 않는다.
 * 같은 방송 `m` 에 새 k 로 싣는다: v1.159.0 까지의 앱은 모르는 k 를 조용히 버린다(v 는 올리지 않는다). 쓰는 글자는 움직임의 g · p · s · c 와 겹치지 않는다.
 * 사람은 계정 id 로 가리킨다(보낸 사람은 방송에 붙는 접속 이름 s 로 안다 — 받는 쪽 통로가 계정 id 로 바꿔 준다). 이름 · 글은 싣지 않는다.
 */
// @ts-ignore TS5097 — officeLive.ts 와 같은 까닭(node --test 가 이 파일을 그대로 읽는다).
import { parseOfficeCatDeed } from './officeCat.ts';
import type { OfficeCatDeed } from './officeCat.ts';
import type { OfficeDir } from './officeLive.ts';

/** 하자고 하는 것: 인사 · 하이파이브 · 손잡기 · 들기. */
export type OfficeDeedAsk = 'hi' | 'five' | 'hand' | 'lift';

/** 던질 때 둘레에 있던 사람 하나: 계정 id, 자리, 1 이면 밀리지 않는다(앉아 있거나 장난을 받지 않는다). */
export type OfficeThrowNear = [u: string, x: number, z: number, fixed: 0 | 1];

/** 책상 위 물건 하나의 이름: 주인의 계정 id · 종류 · 책상에 적힌 자리(눈금, 정수). 서버의 office_loose 와 같다. */
export type OfficeThingKey = [u: string, kind: string, x: number, z: number];

/**
 * 새 날씨(v1.170.0): 안개 · 뇌우 · 꽃비 · 낙엽. 하늘을 보낼 때 m 은 늘 옛 앱이 아는 바탕 날씨의 번호(0 자동 · 1 맑음 · 2 흐림 · 3 비 · 4 눈)이고
 * 새 날씨의 이름은 w 에 얹는다 — 옛 앱은 모르는 칸 w 를 버리고 바탕 날씨(흐림 · 비 · 맑음)로 본다. 바탕과 맞지 않는 w 는 버린다.
 */
export const OFFICE_EXTRA_SKIES = ['fog', 'storm', 'petal', 'leaf'] as const;
export type OfficeExtraSky = typeof OFFICE_EXTRA_SKIES[number];
/** 새 날씨의 바탕 날씨. */
export function officeSkyBase(sky: OfficeExtraSky): 'sun' | 'cloud' | 'rain' {
  return sky === 'fog' ? 'cloud' : sky === 'storm' ? 'rain' : 'sun';
}
const SKY_INDEX = { sun: 1, cloud: 2, rain: 3 } as const;

/** 좌표는 소수 둘째 자리, 방향 i 는 길이 1(소수 셋째 자리). */
export type OfficeLiveDeed = { v: 1 } & (
  | { k: 'z'; m: 0 | 1 | 2 | 3 | 4; w?: OfficeExtraSky; t?: number }   // 주인만 고르는 하늘과 고정 시각(분). t 생략 시 서울 현재 시각. w 는 새 날씨(위)
  | { k: 'j'; a: 'tow' | 'drop'; to: string }                       // 의자 끌기 시작·취소. 움직임은 기존 걸음으로 따라간다.
  | { k: 'j'; a: 'push'; to: string; x: number; z: number; d: OfficeDir; power?: number }
  | { k: 'e'; a: 'jump' | 'alarm' }
  | { k: 'e'; a: 'back'; p?: string }                                // 장외 · 변기에서 돌아왔다. p 는 배수관을 타고 솟아난 변기(가구 id, v1.178.0 — 옛 앱은 이 칸을 버린다)
  | { k: 'e'; a: 'gym'; p: string | null; t?: number; b?: number }             // 운동 기구 id(내려오면 null)와 탑승을 요청한 시각(ms)
  | { k: 'f'; x: number; z: number; d: OfficeDir; h: string }       // 방구: 어디서 · 어느 쪽을 보고 · 색(#rrggbb 소문자)
  | { k: 'k'; t: number }                                            // 담배: 지금부터 t 초 동안 피운다(정수). 0 이면 껐다. 새로 온 사람에게는 남은 초로 한 번 더 알린다
  | { k: 'w'; p: string; o: 0 | 1 }                                  // 창문 · 테라스 문(벽붙이 id)을 열었다(1) · 닫았다(0)
  | { k: 'n'; w: string[] }                                          // 새로 온 사람에게: 지금 열려 있는 창문 · 테라스 문 전부
  | { k: 'a'; a: OfficeDeedAsk; to: string }                         // to 에게 하자고 한다(인사 · 하이파이브는 이것으로 끝)
  | { k: 'y'; a: 'hand' | 'lift'; to: string; ok: 0 | 1 }            // to 가 하자던 것에 답한다. 1 이면 이때부터 to 가 나를 들었다(내 손을 잡았다)
  | { k: 'l'; to: string }                                           // 놓았다 · 빠져나왔다(to 는 상대)
  | { k: 't'; to: string; x: number; z: number; i: [number, number]; near: OfficeThrowNear[]; power?: number }     // 들고 있던 to 를 x · z 에서 i 쪽으로 던졌다
  // 책상 위 물건(v1.162.0). 새로 온 사람에게는 든 것만 한 번 더 알린다 — 바닥에 있는 것은 서버의 목록으로 온다.
  | { k: 'o'; of: OfficeThingKey; a: 'up'; t: number }               // 집었다. t 는 든 지 몇 초(정수, 막 집었으면 0)
  | { k: 'o'; of: OfficeThingKey; a: 'put'; x: number; z: number }   // 바닥에 내려놓았다
  | { k: 'o'; of: OfficeThingKey; a: 'toss'; x: number; z: number; i: [number, number]; near: OfficeThrowNear[]; e: [number, number]; power?: number }   // x · z 에서 i 쪽으로 던졌다. e 는 멈출 자리
  | { k: 'o'; of: OfficeThingKey; a: 'home' }                       // 제자리(주인의 책상)로 돌아갔다
  // 사무실 불(v1.172.0). 실내 전체의 형광등 하나다 — 테라스는 바깥이라 상관없다. 새로 온 사람에게는 꺼져 있을 때만 한 번 더 알린다(창문 n 처럼).
  | { k: 'i'; o: 0 | 1 }                                             // 실내 불을 켰다(1) · 껐다(0)
  // 손전등(v1.172.0). 불이 꺼진 실내에서 저절로 켜진다. a 는 비추는 쪽(세계의 16방위 — 0 이 북(-z), 시계 방향으로 하나에 22.5도).
  // 비추는 쪽은 바뀔 때마다가 아니라 16방위가 달라졌을 때만, 그것도 모아서 보낸다(걷기처럼 — 보내는 쪽이 정한다).
  | { k: 'h'; o: 0 | 1; a?: number }
  // 방구 점화(v1.173.0). r 은 라이터를 켰다(L — 받은 PC 는 그 사람 앞에 불꽃만 그린다, 켜져 있는 시간은 render/OfficeFire.ts 의
  // OFFICE_LIGHTER_SECONDS). x 는 그 라이터가 내 PC 의 짙은 방구 가스에 불을 붙였다 — 받은 PC 는 자기 가스의 그 자리 둘레에 붙인다.
  // 번지는 것 · 튀어 오르는 사람은 PC 마다 계산한다.
  | { k: 'r' }
  | { k: 'x'; x: number; z: number }
  // 미친놈들 아케이드의 인터넷 방(v1.182.0). 방장이 열었을 때 · 달라졌을 때 · 누가 새로 왔을 때 · 닫을 때만 알린다. r 은 방 번호이고 0 이면 열린 방이
  // 있는지 묻는 것이다. c 는 와 있는 사람 수(0 이면 닫혔다), m 은 정원, t 는 제목, p 는 판이 도는 중, f 는 그 앱의 규칙의 지문 — 다르면 들어가지 못한다.
  // w 는 그 사람들의 표식(club/clubWire.ts 의 memberKey)이고, 0 보다 작은 것은 도는 판에 앉아 있다가 나간 사람이다 — 판이 도는 중에도 돌아올 수 있다.
  | { k: 'q'; r: 0 }
  | { k: 'q'; r: number; c: 0 }
  | { k: 'q'; r: number; c: number; m: number; t: string; p: 0 | 1; f: string; w: readonly number[] }
  // 사무실 고양이(v1.183.0): 사람이 고양이에게 한 일과 떨어진 책상 물건. 모양과 검사는 officeCat.ts 에 있다.
  | OfficeCatDeed);

/**
 * 던질 때 같이 싣는 사람 수, 한 번에 알리는 창문 수, 담배 한 대의 시간(초)과 받아 주는 가장 긴 시간(초), 물건을 든 지 적을 수 있는 가장 긴
 * 시간(초 — 하루), 같은 물건을 거의 같이 집었을 때(집은 때의 차이가 이 초 안) 누가 든 것인지를 계정 id 로 가리는 틈.
 */
export const OFFICE_DEED = { near: 10, vents: 24, smoke: 40, smokeMax: 60, thingHold: 86_400, thingTie: 2, aims: 16 } as const;

const EDGE = 1088, ID_CHARS = 64, ITEM_CHARS = 56, HEX = /^#[0-9a-f]{6}$/, MARK = /^[0-9a-z]{4,32}$/;
const DIRS: readonly unknown[] = ['D', 'U', 'L', 'R'], ASKS: readonly unknown[] = ['hi', 'five', 'hand', 'lift'];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown, chars: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= chars;
const isBit = (value: unknown): value is 0 | 1 => value === 0 || value === 1;
const THING_KIND = /^[a-z][a-z0-9-]{0,23}$/, THING_REACH = 64;
const isStep = (value: unknown): value is number => Number.isInteger(value) && Math.abs(value as number) <= THING_REACH;
const spot = (value: unknown): number | null => (typeof value === 'number' && Math.abs(value) <= EDGE ? Math.round(value * 100) / 100 + 0 : null);

/** 물건의 이름을 읽는다. 어긋나면 null. */
export function officeThingKeyOf(value: unknown): OfficeThingKey | null {
  if (!Array.isArray(value) || value.length !== 4) return null;
  const [u, kind, x, z] = value as unknown[];
  return isText(u, ID_CHARS) && typeof kind === 'string' && THING_KIND.test(kind) && isStep(x) && isStep(z) ? [u, kind, x + 0, z + 0] : null;
}

/** 방향 하나를 길이 1 로. 0 에 가깝거나 숫자가 아니면 null. */
export function officeDeedDirection(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const [x, z] = value as unknown[];
  if (typeof x !== 'number' || typeof z !== 'number') return null;
  const far = Math.sqrt(x * x + z * z);
  if (!(far > 0.01) || !Number.isFinite(far)) return null;
  return [Math.round(x / far * 1000) / 1000 + 0, Math.round(z / far * 1000) / 1000 + 0];
}

function nearOf(value: unknown): OfficeThrowNear[] | null {
  if (!Array.isArray(value) || value.length > OFFICE_DEED.near) return null;
  const near: OfficeThrowNear[] = [];
  for (const one of value as unknown[]) {
    if (!Array.isArray(one) || one.length !== 4) return null;
    const [u, x, z, fixed] = one as unknown[], at = [spot(x), spot(z)];
    if (!isText(u, ID_CHARS) || at[0] === null || at[1] === null || !isBit(fixed) || near.some((other) => other[0] === u)) return null;
    near.push([u, at[0], at[1], fixed]);
  }
  return near;
}

/** 한 번짜리 일 하나를 읽는다: 아는 칸만 남긴 새 값, 하나라도 어긋나면 null. 나가는 것과 들어오는 것에 같이 쓴다. */
export function parseOfficeDeed(value: unknown): OfficeLiveDeed | null {
  if (!isRecord(value) || value.v !== 1) return null;
  const v = 1 as const;
  const power = typeof value.power === 'number' && Number.isInteger(value.power) && value.power > 0 && value.power <= 4 ? { power: value.power } : {};
  switch (value.k) {
    case 'j': {
      const { a, to } = value;
      if (!isText(to, ID_CHARS)) return null;
      if (a === 'tow' || a === 'drop') return { v, k: 'j', a, to };
      const x = spot(value.x), z = spot(value.z);
      if (a !== 'push' || x === null || z === null || !DIRS.includes(value.d)) return null;
      return { v, k: 'j', a, to, x, z, d: value.d as OfficeDir, ...power };
    }
    case 'z': {
      const { m, t } = value;
      if (m !== 0 && m !== 1 && m !== 2 && m !== 3 && m !== 4) return null;
      const w = (OFFICE_EXTRA_SKIES as readonly unknown[]).includes(value.w) && SKY_INDEX[officeSkyBase(value.w as OfficeExtraSky)] === m ? { w: value.w as OfficeExtraSky } : {};
      if (t === undefined) return { v, k: 'z', m, ...w };
      return typeof t === 'number' && Number.isInteger(t) && t >= 0 && t < 1440 ? { v, k: 'z', m, ...w, t } : null;
    }
    case 'e':
      if (value.a === 'gym') {
        const { p, t } = value;
        if (t !== undefined && (typeof t !== 'number' || !Number.isSafeInteger(t) || t <= 0)) return null;
        const stamp = typeof t === 'number' ? { t } : {};
        if (p === null) return { v, k: 'e', a: 'gym', p: null, ...stamp };
        const b = value.b;
        if (b !== undefined && (typeof b !== 'number' || !Number.isInteger(b) || b < 1 || b > 4)) return null;
        return isText(p, ITEM_CHARS) ? { v, k: 'e', a: 'gym', p, ...stamp, ...(typeof b === 'number' ? { b } : {}) } : null;
      }
      if (value.a === 'back') return { v, k: 'e', a: 'back', ...(isText(value.p, ITEM_CHARS) ? { p: value.p } : {}) };
      return value.a === 'jump' || value.a === 'alarm' ? { v, k: 'e', a: value.a } : null;
    case 'f': {
      const x = spot(value.x), z = spot(value.z);
      return x !== null && z !== null && DIRS.includes(value.d) && typeof value.h === 'string' && HEX.test(value.h)
        ? { v, k: 'f', x, z, d: value.d as OfficeDir, h: value.h } : null;
    }
    case 'k': return Number.isInteger(value.t) && (value.t as number) >= 0 && (value.t as number) <= OFFICE_DEED.smokeMax ? { v, k: 'k', t: value.t as number } : null;
    case 'w': return isText(value.p, ITEM_CHARS) && isBit(value.o) ? { v, k: 'w', p: value.p, o: value.o } : null;
    case 'n': return Array.isArray(value.w) && value.w.length <= OFFICE_DEED.vents && value.w.every((one) => isText(one, ITEM_CHARS))
      ? { v, k: 'n', w: [...value.w as string[]] } : null;
    case 'a': return ASKS.includes(value.a) && isText(value.to, ID_CHARS) ? { v, k: 'a', a: value.a as OfficeDeedAsk, to: value.to } : null;
    case 'y': return (value.a === 'hand' || value.a === 'lift') && isText(value.to, ID_CHARS) && isBit(value.ok) ? { v, k: 'y', a: value.a, to: value.to, ok: value.ok } : null;
    case 'l': return isText(value.to, ID_CHARS) ? { v, k: 'l', to: value.to } : null;
    case 't': {
      const x = spot(value.x), z = spot(value.z), i = officeDeedDirection(value.i), near = nearOf(value.near);
      return isText(value.to, ID_CHARS) && x !== null && z !== null && i && near ? { v, k: 't', to: value.to, x, z, i, near, ...power } : null;
    }
    case 'o': {
      const of = officeThingKeyOf(value.of);
      if (!of) return null;
      if (value.a === 'home') return { v, k: 'o', of, a: 'home' };
      if (value.a === 'up') return Number.isInteger(value.t) && (value.t as number) >= 0 && (value.t as number) <= OFFICE_DEED.thingHold ? { v, k: 'o', of, a: 'up', t: value.t as number } : null;
      const x = spot(value.x), z = spot(value.z);
      if (x === null || z === null) return null;
      if (value.a === 'put') return { v, k: 'o', of, a: 'put', x, z };
      const i = officeDeedDirection(value.i), near = nearOf(value.near), e = Array.isArray(value.e) && value.e.length === 2 ? [spot(value.e[0]), spot(value.e[1])] : null;
      return value.a === 'toss' && i && near && e && e[0] !== null && e[1] !== null ? { v, k: 'o', of, a: 'toss', x, z, i, near, e: [e[0], e[1]], ...power } : null;
    }
    case 'i': return isBit(value.o) ? { v, k: 'i', o: value.o } : null;
    case 'r': return { v, k: 'r' };
    case 'x': {
      const x = spot(value.x), z = spot(value.z);
      return x !== null && z !== null ? { v, k: 'x', x, z } : null;
    }
    case 'q': {
      const { r, c, m, t, p, f, w } = value, whole = (one: unknown, least: number, most: number): one is number => Number.isInteger(one) && (one as number) >= least && (one as number) <= most;
      if (r === 0) return { v, k: 'q', r: 0 };
      if (!whole(r, 1, 0x7fffffff)) return null;
      if (c === 0) return { v, k: 'q', r, c: 0 };
      const title = typeof t === 'string' ? Array.from(t.replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g, ' ').trim()).slice(0, 20).join('') : '';
      if (!Array.isArray(w) || w.length > 8 || !w.every((one) => whole(one, -0x100000000, 0x100000000) && one !== 0)) return null;
      return whole(m, 1, 8) && whole(c, 1, m) && title && isBit(p) && typeof f === 'string' && MARK.test(f) ? { v, k: 'q', r, c, m, t: title, p, f, w: [...w] as number[] } : null;
    }
    case 'h': {
      if (!isBit(value.o)) return null;
      if (value.a === undefined) return { v, k: 'h', o: value.o };
      return Number.isInteger(value.a) && (value.a as number) >= 0 && (value.a as number) < OFFICE_DEED.aims ? { v, k: 'h', o: value.o, a: value.a as number } : null;
    }
    case 'd': {
      const cat = parseOfficeCatDeed(value, officeThingKeyOf);
      return cat ? { v, ...cat } : null;
    }
    default: return null;
  }
}
