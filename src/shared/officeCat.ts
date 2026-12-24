/**
 * 사무실 고양이의 규격 — 이름 · 친한 사이 · 점수 · 선물, 사람이 고양이에게 한 일을 알리는 소식(`k: 'd'`)의 모양과 검사, 서버 답의 모양.
 * 메인(통로 · 서버)과 화면이 같이 쓴다. 설계: docs/superpowers/specs/2026-12-23-office-cat-design.md
 *
 * 고양이는 시간표로 산다: 날짜와 시각만으로 모든 PC 가 똑같이 계산하므로 가만히 두면 아무것도 보내지 않는다. 여기의 소식은 사람이 고양이를
 * 만졌을 때(기준점)와, 시간표가 모르는 것(어느 책상 물건이 떨어졌나)을 알릴 때만 나간다.
 */
import type { OfficeThingKey } from './officeDeed.ts';

/** 도트 고양이와 아기 고양이(3차)의 이름. 이름은 여기 한 곳에만 적는다. */
export const OFFICE_CAT_NAME = '정대준';
export const OFFICE_KITTEN_NAME = '정대준주니어';

/** 채팅에서 고양이를 불렀나: '정대준'이나 '대준'. 뒤에 '주니어'가 붙으면 아기 고양이를 부른 것이다. */
export const officeCatCalled = (text: string): boolean => /대준(?!\s*주니어)/.test(text);
export const officeKittenCalled = (text: string): boolean => /주니어/.test(text);

// ─── 친한 사이 ───

/** 하트 다섯 칸: 이 점수부터, 이름, 안고 있을 수 있는 시간(초). */
export const OFFICE_CAT_STAGES = [
  { points: 0, name: '눈만 마주치는 사이', hold: 4 },
  { points: 5, name: '냄새 맡아 본 사이', hold: 15 },
  { points: 25, name: '선물 물어 오는 사이', hold: 60 },
  { points: 60, name: '책상에서 자는 사이', hold: 180 },
  { points: 120, name: '배 보여 주는 사이', hold: 600 },
] as const;
export type OfficeCatStage = 1 | 2 | 3 | 4 | 5;

/** 점수로 본 사이(하트 수). 한번 친해진 것은 줄지 않는다 — 점수는 서버에서도 늘기만 한다. */
export function officeCatStage(points: number): OfficeCatStage {
  let stage = 1;
  OFFICE_CAT_STAGES.forEach((one, at) => { if (points >= one.points) stage = at + 1; });
  return stage as OfficeCatStage;
}

/** 한 일마다의 점수와 하루에 세어 주는 횟수, 하루 전체의 한도. 서버(office_session_cat_add)가 같은 숫자로 자른다 — 바꿀 땐 둘 다. */
export const OFFICE_CAT_POINTS = { pet: { each: 1, most: 5 }, call: { each: 1, most: 2 }, gift: { each: 2, most: 1 }, lap: { each: 2, most: 1 }, day: 10 } as const;

/** 물어 오는 선물 여덟 가지. 차례가 곧 번호다(서버와 소식에는 번호만 적는다) — 끼워 넣지 말고 뒤에 더한다. */
export const OFFICE_CAT_GIFTS = [
  { key: 'cap', name: '병뚜껑' }, { key: 'feather', name: '깃털' }, { key: 'button', name: '단추' }, { key: 'ball', name: '털실' },
  { key: 'receipt', name: '영수증' }, { key: 'leaf', name: '나뭇잎' }, { key: 'eraser', name: '지우개 조각' }, { key: 'clip', name: '클립' },
] as const;

// ─── 빈도 조절판 ───

/** 툭툭 · 우당탕탕 · 수족관 앞 · 테라스가 저마다 몇 단계인지(0~4). */
export type OfficeCatTune = readonly [tap: number, big: number, tank: number, deck: number];
/** 다섯 단계의 이름. 곱하는 수는 화면 쪽 `cat/catOften.ts` 에 있다. */
export const OFFICE_CAT_LEVELS = ['안 함', '가끔', '보통', '자주', '아주 자주'] as const;
/** 처음 값(한솔, 2026-12-23): 툭툭 · 우당탕탕 · 수족관 앞은 자주, 테라스는 보통. 서버 표의 기본값과 같다. */
export const OFFICE_CAT_TUNE: OfficeCatTune = [3, 3, 3, 2];

export function parseOfficeCatTune(value: unknown): OfficeCatTune | null {
  return Array.isArray(value) && value.length === 4 && value.every((one) => isWhole(one, 0, 4)) ? [value[0], value[1], value[2], value[3]] : null;
}

// ─── 소식 ───

/**
 * 기준점이 되는 일: 쓰다듬기 · 그만하라기 · 부르기 · 찾아가기 · 마중 · 선물 · 받기 · 무릎 · 들기 · 내려놓기(자리 잡기) · 우당탕탕, 그리고 v1.188.0 의 방구
 * 묻기(bury — to 가 방구 자리) · 자리 뺏기(seat — p 가 의자, m 이 1 이면 주인이 돌아와 책상 위로 비켜 준다). 그 뒤의 다섯은 아기 고양이가 온 버전의
 * 것이다: 던지려 하면 얼굴에 달라붙기(cling) · 쪽지를 받아 물고 가기(mail — p 가 받을 책상, g 가 쪽지의 색, w 가 가져다줄 때까지의 초. w 가 없으면 맡긴
 * 사람에게 되돌려 준다: 그때 i 는 남았던 분) · 배달(post — p 가 책상, g 가 색, to 가 그 앞 바닥) · 낚싯대(swing — to 가 떨어진 자리, g 가 끝의 종류, i 가 이어서 휘두른 수) · 아기
 * 고양이의 상자를 구경하러 오기(meet — to 가 상자, m 이 연 사람의 화면이 돌아간 만큼, i 가 1 이면 자다 깼다). 새 짓은 늘 새 이름으로 더한다: 모르는 앱은 그
 * 소식을 조용히 버리고 제 시간표를 이어 간다. 받은 PC 는 이 값만으로 반응부터 시간표로 돌아가기까지를 똑같이 계산한다(cat/catAnchor.ts).
 */
export const OFFICE_CAT_ACTS = ['pet', 'enough', 'call', 'visit', 'greet', 'gift', 'took', 'lap', 'lift', 'sit', 'crash', 'bury', 'seat', 'cling', 'mail', 'post', 'swing', 'meet'] as const;
/** 아기 고양이(번호 1)에게 하는 일: 쓰다듬기 · 부르기 · 들기(m 이 1 이면 머리 위) · 내려놓기 · 헬리콥터(i 가 함께 누른 사람 수, y 가 떠 있던 높이). */
export const OFFICE_KITTEN_ACTS = ['pet', 'call', 'lift', 'sit', 'heli'] as const;
export type OfficeCatAct = typeof OFFICE_CAT_ACTS[number] | typeof OFFICE_KITTEN_ACTS[number];

/** 기준점 하나. 좌표는 소수 둘째 자리, 시각은 서버에 맞춘 ms. */
export interface OfficeCatAnchor {
  k: 'd'; a: OfficeCatAct;
  /** 고양이 번호. 도트 고양이는 0, 아기 고양이는 1. */
  c: 0 | 1;
  /** 차례: 큰 것이 이긴다(officeCatLater). 보내는 쪽이 max(본 것 가운데 가장 큰 것 + 1, 지금 ms)로 정한다. */
  n: number;
  /** 시작한 때와 씨앗. */
  t: number; r: number;
  /** 그때 고양이의 자리(y 는 올라앉은 높이 — 바닥이면 없다). */
  x: number; z: number; y?: number;
  /** 갈 자리 · 그 사람이 선 자리. */
  to?: [number, number];
  /** 그 사람과의 사이(하트 수). */
  l?: OfficeCatStage;
  /** 앉은 자리 · 책상 · 책장의 id. */
  p?: string;
  /** crash: 떨어뜨릴 책상 물건. */
  of?: OfficeThingKey[];
  /** 선물 번호. */
  g?: number;
  /** 반응한 뒤 그 자리에 더 머무는 초(방송에는 접속 이름이 s 로 붙으므로 그 글자는 쓰지 않는다). */
  w?: number;
  /** 갈래: crash 의 종류(0 가로질러 뛰기 · 1 책장 · 2 빤히 보기), pet · call · mail · post 이면 1 이 자고 있었다는 뜻. */
  m?: number;
  /** crash: 그날의 몇 번째 마음인지. 다른 일에서의 뜻은 위에(OFFICE_CAT_ACTS). */
  i?: number;
  /**
   * 그때 다른 고양이가 있던 바닥. 도트 고양이의 것(c 0)이면 아기 고양이는 여기에서 새 계획을 따라간다(cat/kittenDay.ts). 아기 고양이의 것(c 1)이면 부른 사람
   * 곁의 그 자리를 비킨다. 모르는 앱은 떼고 읽는다.
   */
  j?: [number, number];
  /** 새로 온 사람에게 다시 알릴 때만: 처음 한 사람과 그 표시. */
  u?: string; again?: 1;
}

/** 낚싯대의 끝에 다는 것. 차례가 곧 번호다. */
export const OFFICE_CAT_TIPS = [{ key: 'mouse', name: '컴퓨터 마우스' }, { key: 'feather', name: '깃털' }, { key: 'fish', name: '물고기 인형' }] as const;

/**
 * 기준점을 바꾸지 않는 것: 책상 물건 떨어뜨리기 · 모두 제자리로 · 남의 품에 있는 고양이 쓰다듬기 · 자는 아기 고양이 쓰다듬기 · 고양이가 못 본 낚싯대질(남의
 * 화면에 낚싯대만 보인다) · 조절판이 바뀜(주인이 보낸 것만 받는다).
 */
export type OfficeCatNote =
  | { k: 'd'; a: 'kpat' }
  | { k: 'd'; a: 'cast'; t: number; g: number; to: [number, number] }
  | { k: 'd'; a: 'drop'; t: number; r: number; of: OfficeThingKey[] }
  | { k: 'd'; a: 'tidy'; of: OfficeThingKey[] }
  | { k: 'd'; a: 'pat' }
  | { k: 'd'; a: 'tune'; m: OfficeCatTune };
export type OfficeCatDeed = OfficeCatAnchor | OfficeCatNote;

export const officeCatIsAnchor = (deed: OfficeCatDeed): deed is OfficeCatAnchor => (OFFICE_CAT_ACTS as readonly string[]).includes(deed.a) || (OFFICE_KITTEN_ACTS as readonly string[]).includes(deed.a);

/** 한 소식에 싣는 책상 물건의 수: 떨어뜨리기는 여덟, 모두 제자리로는 열둘. */
export const OFFICE_CAT_LOAD = { drop: 8, tidy: 12 } as const;

/** a 가 b 를 이기나(받는 규칙): 차례가 큰 것, 같으면 계정 id 가 앞선 쪽, 그것도 같으면 씨앗이 작은 쪽. 도착한 차례와 상관없이 모두 같은 답이다. */
export function officeCatLater(a: { n: number; u: string; r: number }, b: { n: number; u: string; r: number }): boolean {
  return a.n !== b.n ? a.n > b.n : a.u !== b.u ? a.u < b.u : a.r < b.r;
}

const EDGE = 1088, ID_CHARS = 64, ITEM_CHARS = 56, STAY = 3600;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown, chars: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= chars;
function isWhole(value: unknown, least: number, most: number): value is number { return Number.isSafeInteger(value) && (value as number) >= least && (value as number) <= most; }
const spot = (value: unknown): number | null => (typeof value === 'number' && Math.abs(value) <= EDGE ? Math.round(value * 100) / 100 + 0 : null);
/** 시각은 2001년부터 2286년까지의 ms(씨앗과 차례도 함께 안전한 정수다). */
const isTime = (value: unknown): value is number => isWhole(value, 1e12, 1e13);

/**
 * 고양이 소식 하나를 읽는다: 아는 칸만 남긴 새 값, 하나라도 어긋나면 null. 나가는 것과 들어오는 것에 같이 쓴다.
 * keyOf 는 물건의 이름을 읽는 함수(officeDeed.ts 의 officeThingKeyOf) — 두 파일이 서로를 부르지 않게 받아서 쓴다.
 */
export function parseOfficeCatDeed(value: Record<string, unknown>, keyOf: (value: unknown) => OfficeThingKey | null): OfficeCatDeed | null {
  const k = 'd' as const, { a } = value;
  const things = (most: number): OfficeThingKey[] | null => {
    if (!Array.isArray(value.of) || value.of.length > most) return null;
    const list = value.of.map(keyOf);
    return list.every((one) => one !== null) && new Set(list.map((one) => JSON.stringify(one))).size === list.length ? list as OfficeThingKey[] : null;
  };
  const place = (at: unknown): [number, number] | null => { const x = Array.isArray(at) && at.length === 2 ? spot(at[0]) : null, z = Array.isArray(at) && at.length === 2 ? spot(at[1]) : null; return x === null || z === null ? null : [x, z]; };
  if (a === 'pat' || a === 'kpat') return { k, a };
  if (a === 'cast') { const to = place(value.to); return to && isTime(value.t) && isWhole(value.g, 0, OFFICE_CAT_TIPS.length - 1) ? { k, a, t: value.t, g: value.g, to } : null; }
  if (a === 'tune') { const m = parseOfficeCatTune(value.m); return m ? { k, a, m } : null; }
  if (a === 'tidy') { const of = things(OFFICE_CAT_LOAD.tidy); return of?.length ? { k, a, of } : null; }
  if (a === 'drop') { const of = things(OFFICE_CAT_LOAD.drop); return of?.length && isTime(value.t) && isWhole(value.r, 0, 0xffffffff) ? { k, a, t: value.t, r: value.r, of } : null; }
  const { c } = value;
  if ((c !== 0 && c !== 1) || !((c === 1 ? OFFICE_KITTEN_ACTS : OFFICE_CAT_ACTS) as readonly unknown[]).includes(a)) return null;
  const { n, t, r, l, p, of, g, w, m, i, u, again } = value, x = spot(value.x), z = spot(value.z), y = value.y === undefined ? 0 : spot(value.y);
  if (!isTime(n) || !isTime(t) || !isWhole(r, 0, 0xffffffff) || x === null || z === null || y === null || y < 0 || y > 4) return null;
  const goal = value.to === undefined ? undefined : place(value.to), beside = value.j === undefined ? undefined : place(value.j);
  if (goal === null || beside === null) return null;
  const load = of === undefined ? undefined : things(OFFICE_CAT_LOAD.drop);
  if (load === null) return null;
  if ((l !== undefined && !isWhole(l, 1, 5)) || (p !== undefined && !isText(p, ITEM_CHARS)) || (g !== undefined && !isWhole(g, 0, OFFICE_CAT_GIFTS.length - 1))) return null;
  if ((w !== undefined && !isWhole(w, 0, STAY)) || (m !== undefined && !isWhole(m, 0, 9)) || (i !== undefined && !isWhole(i, 0, 99))) return null;
  if ((u !== undefined && !isText(u, ID_CHARS)) || (again !== undefined && (again !== 1 || u === undefined))) return null;
  return {
    k, a: a as OfficeCatAct, c, n, t, r, x, z, ...(y > 0 ? { y } : {}), ...(goal ? { to: goal } : {}), ...(beside ? { j: beside } : {}),
    ...(l === undefined ? {} : { l: l as OfficeCatStage }), ...(p === undefined ? {} : { p: p as string }), ...(load ? { of: load } : {}), ...(g === undefined ? {} : { g: g as number }),
    ...(w === undefined ? {} : { w: w as number }), ...(m === undefined ? {} : { m: m as number }), ...(i === undefined ? {} : { i: i as number }),
    ...(again === 1 ? { u: u as string, again: 1 as const } : {}),
  };
}

// ─── 서버 ───

/**
 * 점수가 없는 일(일기에만 적는다): 아기 고양이 쓰다듬기 · 머리 위에 태우기 · 헬리콥터(함께 누른 사람의 수 — 더하지 않고 가장 큰 수가 남는다) · 방구 묻기 ·
 * 낚싯대 · 얼굴에 달라붙기 · 사진. 서버(2026-12-24-office-kitten.sql)가 같은 이름만 받는다 — 바꿀 땐 둘 다.
 */
export const OFFICE_CAT_DID = ['kid', 'ride', 'heli', 'dig', 'rod', 'cling', 'photo'] as const;
export type OfficeCatDid = typeof OFFICE_CAT_DID[number];
export type OfficeCatDidMany = Partial<Record<OfficeCatDid, number>>;

/**
 * 지난번에 알린 뒤로 내가 한 일의 수(office_session_cat_add 에 싣는다). got 은 받은 선물의 번호들. met(상자를 열어 아기 고양이를 만났다)과 did 는 있을 때만
 * 싣는다 — 셋째 차례의 서버 글이 없는 서버도 앞의 넷은 받는다(모르는 칸은 보지 않는다).
 */
export interface OfficeCatDone { pet: number; call: number; lap: number; got: number[]; met?: true; did?: OfficeCatDidMany }

/**
 * 나와 고양이: 점수 · 요즘 정(이레에 절반으로 줄어든 지금 값) · 오늘 센 횟수(쓰다듬기 · 부르기 · 선물 · 무릎) · 선물마다 받은 수.
 * met 은 아기 고양이를 만난 때(ms). 아직이면 null, 셋째 차례의 서버 글이 없는 서버면 칸이 없다.
 */
export interface OfficeCatMe { points: number; warm: number; today: number[]; gifts: number[]; met?: number | null }

/** 고양이가 물고 있는 쪽지 한 장: 누구의 책상으로 · 색 · 가져다줄 때(ms). 글과 맡긴 때는 내가 맡긴 것에만 있다. */
export interface OfficeCatMail { to: string; color: OfficeCatPaper; due: number; text?: string; at?: number }
/** 쪽지의 색. 차례가 곧 소식에 싣는 번호다(officeNotes.ts 의 OFFICE_NOTE_COLORS 와 같은 차례 — 테스트가 견준다). */
export const OFFICE_CAT_PAPERS = ['yellow', 'pink', 'green', 'blue', 'purple'] as const;
export type OfficeCatPaper = typeof OFFICE_CAT_PAPERS[number];

/** 일기에 쓸 하루의 한 갈래: 날(한국 날짜) · 갈래 · 몇 번 · 마지막 사람 · 무엇. 갈래의 뜻은 서버 글의 머리말과 cat/kittenDiary.ts. 모르는 갈래는 쓰는 쪽이 지나친다. */
export type OfficeCatDay = [day: string, kind: string, n: number, who: string | null, what: string | null];
/** office_session_cat_diary 의 답. since 는 처음 적힌 날. */
export interface OfficeCatDiary { now: number; since: string | null; days: OfficeCatDay[] }

/** office_session_cat_read 의 답. */
export interface OfficeCatRead {
  /** 서버의 지금(ms). 시계를 맞추는 데 쓴다. */
  now: number;
  me: OfficeCatMe;
  /** 모두 가운데 가장 큰 정, 요즘 제일 좋아하는 사람 셋(큰 순서). */
  best: number;
  top: { id: string; warm: number }[];
  /** 오늘의 우당탕탕: 몇 번째 마음까지 썼나 · 마지막에 친 때(ms, 없으면 null) · 떨어뜨린 수. */
  used: number; usedAt: number | null; spilled: number;
  tune: OfficeCatTune;
  /** 고양이가 물고 있는 쪽지(가져다줄 차례대로). 셋째 차례의 서버 글이 없는 서버면 칸이 없다. */
  mail?: OfficeCatMail[];
}

/** office_session_cat_mess 에 싣는 한 줄: 물건 하나와 놓일 바닥의 자리. 자리가 없으면 제자리로 돌린다. */
export interface OfficeCatMessRow { o: string; k: string; x: number; z: number; ax?: number; az?: number }
/** 한 번에 싣는 줄 수와, 바닥에 나와 있는 물건이 이만큼이면 더 떨어뜨리지 않는 수(서버의 한도 40 가운데 나머지는 사람이 던질 몫이다). */
export const OFFICE_CAT_MESS = { rows: 12, floor: 28 } as const;

const amount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const counts = (value: unknown, length: number): number[] | null => (Array.isArray(value) && value.length === length && value.every((one) => isWhole(one, 0, 1e9)) ? value.slice() as number[] : null);

export function parseOfficeCatMe(value: unknown): OfficeCatMe | null {
  if (!isRecord(value) || !isWhole(value.points, 0, 1e9) || !amount(value.warm)) return null;
  const today = counts(value.today, 4), gifts = counts(value.gifts, OFFICE_CAT_GIFTS.length), { met } = value;
  if (met !== undefined && met !== null && !isTime(met)) return null;
  return today && gifts ? { points: value.points, warm: value.warm, today, gifts, ...(met === undefined ? {} : { met: met as number | null }) } : null;
}

/** 점수가 없는 일의 수를 읽는다: 아는 이름에 1~100. 하나라도 어긋나면 null(서버도 통째로 거절한다). */
export function readOfficeCatDid(value: unknown): OfficeCatDidMany | null {
  if (!isRecord(value)) return null;
  return Object.entries(value).every(([name, times]) => (OFFICE_CAT_DID as readonly string[]).includes(name) && isWhole(times, 1, 100)) ? { ...value } as OfficeCatDidMany : null;
}

export function parseOfficeCatMail(value: unknown): OfficeCatMail | null {
  if (!isRecord(value) || !isText(value.to, 200) || !(OFFICE_CAT_PAPERS as readonly unknown[]).includes(value.color) || !isTime(value.due)) return null;
  const { to, due, text, at } = value, color = value.color as OfficeCatPaper;
  if (text === undefined && at === undefined) return { to, color, due };
  return isText(text, 200) && isTime(at) ? { to, color, due, text, at } : null;
}

const DAY_OF = /^\d{4}-\d{2}-\d{2}$/, KIND_OF = /^[a-z]{2,12}$/;
export function parseOfficeCatDiary(value: unknown): OfficeCatDiary | null {
  if (!isRecord(value) || !isTime(value.now) || !(value.since === null || (typeof value.since === 'string' && DAY_OF.test(value.since))) || !Array.isArray(value.days)) return null;
  const days: OfficeCatDay[] = [];
  for (const row of value.days as unknown[]) {
    if (!Array.isArray(row) || row.length !== 5) return null;
    const [day, kind, n, who, what] = row as unknown[];
    if (typeof day !== 'string' || !DAY_OF.test(day) || typeof kind !== 'string' || !KIND_OF.test(kind) || !isWhole(n, 0, 999)) return null;
    if (!(who === null || isText(who, 200)) || !(what === null || isText(what, 24))) return null;
    days.push([day, kind, n, who as string | null, what as string | null]);
  }
  return { now: value.now, since: value.since as string | null, days };
}

export function parseOfficeCatRead(value: unknown): OfficeCatRead | null {
  if (!isRecord(value) || !isTime(value.now) || !amount(value.best) || !isWhole(value.used, 0, 99) || !isWhole(value.spilled, 0, 1e6) || !Array.isArray(value.top)) return null;
  const me = parseOfficeCatMe(value.me), tune = parseOfficeCatTune(value.tune);
  if (!me || !tune || (value.usedAt !== null && !isTime(value.usedAt))) return null;
  const top: OfficeCatRead['top'] = [];
  for (const one of value.top as unknown[]) {
    if (!isRecord(one) || !isText(one.id, ID_CHARS) || !amount(one.warm)) return null;
    if (top.length < 3) top.push({ id: one.id, warm: one.warm });
  }
  // 쪽지 하나를 읽지 못했다고 고양이의 기억까지 버리지 않는다: 그 장만 뺀다.
  const mail = Array.isArray(value.mail) ? (value.mail as unknown[]).map(parseOfficeCatMail).filter((one): one is OfficeCatMail => one !== null) : undefined;
  return { now: value.now, me, best: value.best, top, used: value.used, usedAt: value.usedAt as number | null, spilled: value.spilled, tune, ...(mail ? { mail } : {}) };
}
