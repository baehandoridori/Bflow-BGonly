/**
 * 사무실의 실시간 통로(걷기 방송과 프레즌스)의 규격 — 메인(채널)과 화면(그리기)이 같이 쓴다. 가져오는 것은 한 번짜리 일의 규격(officeDeed.ts) 하나다.
 * 위는 모양, 아래는 규칙이다: 받은 것을 읽는 법, 하루의 수, 그리고 무엇을 언제 보내고 받은 것 가운데 무엇을 화면에 줄지(OfficeLiveRoom).
 *
 * - 채널은 `bflow-office-<방 이름>` 이고 사무실을 보고 있는 앱만 붙는다. 누가 보고 있나는 프레즌스, 움직임은 방송 `m` 이다.
 * - 한 번짜리 일(방구 · 창문 여닫기 · 장난)도 같은 방송 `m` 에 새 k 로 싣는다. 움직임은 겹치면 마지막 하나만 나가지만, 이것은 합치지 않고 차례대로 나간다.
 * - 계정 id 는 프레즌스(hello)에만 싣고, 움직임에는 이번 접속의 이름 s 만 싣는다. 이름 · 글 · 편집 중인 씬은 어디에도 싣지 않는다.
 * - 남의 상태를 대신 말하는 묶음 메시지는 두지 않는다(거짓 메시지 하나로 모두를 멈춰 세울 수 없게).
 */
// @ts-ignore TS5097 — node --test 가 이 파일을 그대로 읽으므로 .ts 확장자가 있어야 한다(electron 쪽 검사만 막는다. 화면 쪽 검사에서는 오류가 아니라 expect-error 를 쓸 수 없다).
import { parseOfficeDeed } from './officeDeed.ts';
// @ts-ignore TS5097 — 앱과 Node 단위 검사에서 같은 목록을 읽는다.
import { officeBadgeCode } from './officeChallenges.ts';
// @ts-ignore TS5097 — 위와 같다.
import { isOfficeActsPiece, readOfficeWearText } from './officeActs.ts';
import type { OfficeExtraSky, OfficeLiveDeed } from './officeDeed.ts';

/** 메시지의 버전. 다르면 서로 안 보일 뿐이다 — 종류를 더할 때는 올리지 않고 새 k 를 쓴다. */
export const OFFICE_LIVE_V = 1;

/** 보는 쪽. D 앞(남) · U 뒤(북) · L 왼쪽(서) · R 오른쪽(동) — officeLayout.ts 의 OfficeFacing 과 같다. */
export type OfficeDir = 'D' | 'U' | 'L' | 'R';

/** 프레즌스에 한 번 올리는 것: 누구이고(u = 계정 id) 지금 어디에 있나. c 는 앉은 자리 id, j 는 장난을 받는다(v1.160.0 부터이고 설정이 켜져 있다). m 은 액팅을 계정에서 받는다(v1.187.0 부터 — 없으면 동작 묶음을 실시간으로 보내야 하는 옛 앱이다). */
export interface OfficeLiveHello { v: 1; u: string; x: number; z: number; d: OfficeDir; c?: string; j?: 1; b?: string; m?: 1 }

/** 한 사람의 '지금 전부'. 앞의 것을 놓쳐도 이것 하나로 맞는다. 좌표는 소수 둘째 자리까지. 방송에는 { ...move, s } 로 나간다. */
export type OfficeLiveMove = { v: 1; x: number; z: number } & (
  | { k: 'g'; i: [number, number]; r?: 1; boost?: number }     // 이 방향으로 가는 중(세계 방향, 각 축 -1·0·1). r 은 달리는 중, boost 는 운동 단계
  | { k: 'p'; t: [number, number]; r?: 1; boost?: number }     // 누른 곳으로 가는 중
  | { k: 's'; d: OfficeDir }                   // 섰다
  | { k: 'c'; d: OfficeDir; p: string });      // 앉았다(p = 앉는 자리 id)

/** 지금 사무실을 보고 있는 사람 하나. s 는 이번 접속의 이름(영문 · 숫자 8자), u 는 계정 id. 같은 사람이 두 PC 로 들어오면 둘이다. j 는 장난을 받는다. m 은 액팅을 계정에서 받는 앱이다. */
export interface OfficeLivePerson { s: string; u: string; at: OfficeLiveMove; j?: 1; b?: string; m?: 1 }

/** 메인 → 사무실을 보고 있는 화면 하나. */
export type OfficeLiveEvent =
  | { t: 'weather'; u: string; mode: 0 | 1 | 2 | 3 | 4; sky?: OfficeExtraSky; minutes?: number }
  | { t: 'motion'; s: string; frame: OfficeMotionFrame }
  | { t: 'club'; u: string; frame: OfficeClubFrame }
  // pace 는 움직임 · 한 번짜리 일의 하루 몫, game 은 게임 소식(k:'b')의 따로 센 하루 몫(v1.170.0 — 'normal' 이면 싣지 않는다)
  | { t: 'status'; on: boolean; pace: 'normal' | 'slow' | 'spent'; game?: 'slow' | 'spent' }
  | { t: 'here'; people: OfficeLivePerson[] }                  // 나를 뺀 전부. 프레즌스나 명단이 바뀔 때마다
  | { t: 'move'; s: string; move: OfficeLiveMove }
  | { t: 'deed'; u: string; deed: OfficeLiveDeed }             // 남의 한 번짜리 일(u 는 보낸 사람의 계정 id)
  | { t: 'signal'; what: 'scene' | 'chat' }                    // 내용 없는 서버 신호 — 받은 쪽이 다시 읽는다
  | { t: 'online'; ids: string[] };                            // 앱을 켜 둔 사람(명단과 겹치는 계정 id)

/** 한솔만 보는 시험 계기. 이 PC 가 세어 본 값이다(전체의 정확한 값은 Supabase 사용량 화면에 있다). */
export interface OfficeLiveMeter {
  on: boolean; pace: 'normal' | 'slow' | 'spent';
  /** 지금 보고 있는 사람(계정 id, 나 포함). */
  here: string[];
  /** 세는 날(한국 날짜). billed 는 과금 환산(보낸 1건 = 1 + 다른 사람 수), budget 은 그 하루 몫. */
  day: string; sent: number; received: number; billed: number; budget: number;
  /** 게임 소식(k:'b')의 과금 환산과 그 하루 몫 · 빠르기(v1.170.0 — billed 와 따로 센다). */
  game: number; gameBudget: number; gamePace: 'normal' | 'slow' | 'spent';
  /** 오늘 이 PC 가 사무실 때문에 서버에 부른 횟수와 그 하루 몫. */
  requests: number; requestBudget: number;
}

// ─── 하루의 수 ───

/**
 * 이 PC 가 오늘(한국 날짜) 사무실 때문에 쓴 것. 값 하나를 통로 · 요청 문 · 파일(메인의 officeUsageFile.ts)이 함께 고친다.
 * game 은 게임 소식(k:'b')의 과금 환산이다(v1.170.0 — billed 와 따로 센다). 없어도 되는 칸이다: 옛 파일 · 옛 버전이 다시 쓴 파일에는 없고, 없으면 0 이다.
 * crazy 는 '미친놈들 아케이드' 인터넷 방의 과금 환산이다(v1.182.0 — 채널도 몫도 따로다, crazyLive.ts). 역시 없어도 되는 칸이다.
 */
export interface OfficeLiveUsage { day: string; sent: number; received: number; billed: number; requests: number; game?: number; crazy?: number }

/** 한국의 오늘(YYYY-MM-DD). */
export const officeKoreanDay = (at: number): string => new Date(at + 9 * 3_600_000).toISOString().slice(0, 10);

/** 날이 바뀌었으면 0부터 다시 센다. 받은 그 객체를 고쳐 돌려준다. */
export function officeUsageToday(usage: OfficeLiveUsage, at: number): OfficeLiveUsage {
  const day = officeKoreanDay(at);
  return usage.day === day ? usage : Object.assign(usage, { day, sent: 0, received: 0, billed: 0, requests: 0, game: 0, crazy: 0 });
}

/** 간격을 재는 시계. PC 시각을 뒤로 고쳐도 뒤로 가지 않는다 — 그대로 재면 그만큼 아무것도 못 보낸다. 날짜에는 쓰지 않는다. */
export function officeSteadyClock(now: () => number): () => number {
  let last = now(), behind = 0;
  return () => {
    const at = now();
    if (at < last) behind += last - at;
    last = at;
    return at + behind;
  };
}

// ─── 받은 것을 읽기 ───

/** 받는 쪽이 조용히 버리는 경계: 좌표의 절댓값, 글자 수(접속 이름 · 자리 id), 한 건의 바이트. */
const EDGE = 1088, NAME = /^[0-9A-Za-z]{8}$/, SEAT_CHARS = 56, MAX_BYTES = 1500;
const DIRS: readonly unknown[] = ['D', 'U', 'L', 'R'], AXIS: readonly unknown[] = [-1, 0, 1];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isDir = (value: unknown): value is OfficeDir => DIRS.includes(value);
const isSeat = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= SEAT_CHARS;
/** 좌표 하나를 소수 둘째 자리로. 쓸 수 없으면 null. 끝의 + 0 은 -0 을 없앤다(글로 견줄 때 0 과 다르지 않게). */
const spot = (value: unknown): number | null => (typeof value === 'number' && Math.abs(value) <= EDGE ? Math.round(value * 100) / 100 + 0 : null);
const isSmall = (value: unknown): boolean => new TextEncoder().encode(JSON.stringify(value)).length <= MAX_BYTES;

/** 시선은 화면 좌표 없이 가로·세로 5단계만, 동작은 재생 번호만 보낸다.
 * 입장/편집 때만 p에 압축한 눈 레이어와 키 그림을 붙인다. 빈 문자열은 해제다.
 * 여러 조각으로 나누면 한 조각만 유실돼도 재생이 불가능하고 방송 건수도 늘어난다.
 * n(v1.187.0)은 계정에 올려 둔 액팅의 번호다(조각 → 번호, 4개까지): 받은 앱이 가진 번호와 다르면 계정에서 다시 읽는다. 옛 앱은 모르는 칸이라 버린다.
 * w(v1.190.0)는 지금 짓고 쓴 것('표정|+모자' — shared/officeActs.ts 의 officeWearText)이다: 모양이 어긋나면 그 칸만 버리고, 옛 앱은 모르는 칸이라 버린다.
 * 새 앱끼리만 있으면 p 에는 눈만 들어 있고, 옛 앱이 있거나 아직 계정에 올리지 못했으면 예전처럼 동작까지 들어 있다(domain/officeMotion.ts). */
export const OFFICE_MOTION_BYTES = 32_768;
export interface OfficeMotionFrame { v: 1; k: 'm'; g: number; a?: number; p?: string; n?: Record<string, number>; w?: string }
/** 번호표의 모양. 어긋난 칸은 버리고, 남은 것이 없으면 없는 것으로 읽는다. */
function motionNumbers(value: unknown): Record<string, number> | undefined {
  if (!isRecord(value)) return undefined;
  const all = Object.entries(value).filter((one): one is [string, number] => isOfficeActsPiece(one[0]) && Number.isSafeInteger(one[1]) && (one[1] as number) >= 1).slice(0, 4);
  return all.length ? Object.fromEntries(all) : undefined;
}
export function parseOfficeMotionFrame(raw: unknown): OfficeMotionFrame | null {
  if (!isRecord(raw) || raw.v !== 1 || raw.k !== 'm') return null;
  const { g, a, p } = raw;
  if (typeof g !== 'number' || !Number.isInteger(g) || g < 0 || g > 24) return null;
  if (a !== undefined && (typeof a !== 'number' || !Number.isInteger(a) || a < 1 || a > 4)) return null;
  if (p !== undefined && (typeof p !== 'string' || p.length > OFFICE_MOTION_BYTES || p.length % 4 !== 0 || !/^[a-zA-Z0-9+/]*={0,2}$/.test(p))) return null;
  const n = motionNumbers(raw.n), w = readOfficeWearText(raw.w) ? (raw.w as string) : undefined;
  return { v: 1, k: 'm', g, ...(typeof a === 'number' ? { a } : {}), ...(typeof p === 'string' ? { p } : {}), ...(n ? { n } : {}), ...(w ? { w } : {}) };
}

/** 게임은 움직임과 따로 센 하루 몫(OFFICE_LIVE.gameBudget)을 쓴다. 단단한 상한(④)은 함께 쓴다. 발신자·닉네임·채팅·그림은 싣지 않는다.
 * q에는 조작과 판 번호를 정수로 담는다. 제목은 방 목록용 메타데이터에만 허용한다.
 * 10(v1.176.0)은 판을 바꾸지 않는 잠깐의 몸짓이다: [10, 방, 무엇, 값]. 옛 앱은 읽지 않고 버린다 — 놓쳐도 판은 어긋나지 않는다.
 * 11 · 12(v1.177.0)는 기믹이 있는 얼음땡(방 광고의 tricks)의 걸음과 판이다 — 8 · 9 를 대신한다(모양은 club/freezeWire.ts). 옛 앱이 낀 방은 8 · 9 그대로다.
 */
export interface OfficeClubFrame {
  v: 1; k: 'b'; q: number[]; title?: string; table?: number;
  /**
   * 없어도 되는 칸(v1.170.0). 옛 앱(v1.169.0 이하)은 모르는 칸을 버리고 읽으므로 q 의 뜻은 그대로다.
   *  - hunter: 얼음땡 방 광고(1 · 진행 · 결과)에서 술래의 자리 번호(1~7 — 0 인 방장이 술래면 싣지 않는다).
   *  - playTable: 위쪽 메뉴로 연 보드 · 카드게임 방 광고(1 · 진행 · 결과)에서 판을 시작할 때 고른 탁자(table 은 방을 만들 때 정해져 바뀌지 않는다).
   *  - can: 참가(3)에 싣는 '이 앱이 아는 것' 표시. 1 = 술래 고르기를 안다. 이것이 없는 참가자가 있는 방은 방장이 술래로 남는다.
   */
  hunter?: number; playTable?: number; can?: number;
  /** 얼음땡 방 광고(1 · 진행 · 결과): 이 판에는 기믹이 있다(v1.177.0). */
  tricks?: 1;
}
export function officeClubTitle(value: unknown): string {
  return typeof value === 'string'
    ? Array.from(value.replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g, ' ').trim()).slice(0, 20).join('')
    : '';
}
export function parseOfficeClubFrame(value: unknown): OfficeClubFrame | null {
  if (!isRecord(value) || value.v !== 1 || value.k !== 'b' || !Array.isArray(value.q)) return null;
  const q = value.q;
  if (!q.length || q.length > 150 || !q.every(Number.isSafeInteger) || q[0] < 0 || q[0] > 12) return null;
  if ((q[0] === 0 && q.length !== 1) || (q[0] !== 0 && !(q[1] > 0 && q[1] <= 0xffffffff))) return null;
  if ((q[0] === 2 && q.length !== 2) || ([3,4,5,7].includes(q[0]) && q.length !== 3)
    || (q[0] === 6 && q.length !== 6) || (q[0] === 8 && q.length !== 10) || (q[0] === 10 && (q.length !== 4 || q[2] < 1 || q[3] < 0 || q[3] > 4095))
    || (q[0] === 9 && (q.length < 30 || q.length > 102 || (q.length - 6) % 12 !== 0))
    || (q[0] === 11 && q.length !== 11) || (q[0] === 12 && (q[7] < 0 || q[7] > 9 || q.length < 34 + 4 * q[7] || (q.length - 8 - 4 * q[7]) % 13 !== 0))) return null;
  const title = q[0] === 1 ? officeClubTitle(value.title) : '';
  if (q[0] === 1 && (!title || q.length < 14 || q[3] < 0 || q[3] > 5 || q[5] < 0 || q[5] > 2)) return null;
  // 테이블은 방장 공지의 선택 항목이다. q의 순서를 유지해 이전 버전에서도 같은 게임판을 읽는다.
  const table = value.table;
  if (table !== undefined && (q[0] !== 1 || q[3] === 3 || typeof table !== 'number' || !Number.isSafeInteger(table) || table < 1 || table > 2 ** 32)) return null;
  // v1.170.0 의 없어도 되는 칸: 어긋나면 그 칸만 버린다(옛 앱이 이 칸 없이 읽는 것과 같다 — 방까지 버리지 않는다).
  const whole = (v: unknown, least: number, most: number): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= least && v <= most;
  const playing = q[0] === 1 && q[5] !== 0;
  const hunter = playing && q[3] === 3 && whole(value.hunter, 1, 7) && value.hunter < q[9] ? value.hunter : undefined;
  const playTable = playing && q[3] !== 3 && whole(value.playTable, 1, 2 ** 32) ? value.playTable : undefined;
  const tricks = playing && q[3] === 3 && value.tricks === 1;
  const can = q[0] === 3 && whole(value.can, 1, 2 ** 31) ? value.can : undefined;
  const frame: OfficeClubFrame = { v: 1, k: 'b', q: q.slice(), ...(title ? { title } : {}), ...(typeof table === 'number' ? { table } : {}),
    ...(hunter !== undefined ? { hunter } : {}), ...(playTable !== undefined ? { playTable } : {}), ...(can !== undefined ? { can } : {}), ...(tricks ? { tricks: 1 as const } : {}) };
  return isSmall({ ...frame, s: '00000000' }) ? frame : null;
}

/** 움직임 하나를 읽는다: 아는 칸만 남긴 새 값, 하나라도 어긋나면 null. 나가는 것과 들어오는 것에 같이 쓴다. */
export function parseOfficeMove(value: unknown): OfficeLiveMove | null {
  if (!isRecord(value) || value.v !== OFFICE_LIVE_V) return null;
  const x = spot(value.x), z = spot(value.z);
  if (x === null || z === null) return null;
  const at = { v: OFFICE_LIVE_V as 1, x, z }, pair = (pair: unknown): pair is [unknown, unknown] => Array.isArray(pair) && pair.length === 2;
  // 달리는 중(1). 다른 값이면 그 칸만 버린다 — 걷는 것으로 읽는다(이 칸을 모르는 v1.159.0 도 그렇게 읽는다).
  const boost = typeof value.boost === 'number' && Number.isInteger(value.boost) && value.boost > 0 && value.boost <= 4 ? { boost:value.boost } : {};
  const run = value.r === 1 ? { r: 1 as const, ...boost } : boost;
  if (value.k === 'g') return pair(value.i) && value.i.every((one) => AXIS.includes(one)) ? { ...at, k: 'g', i: [value.i[0] as number + 0, value.i[1] as number + 0], ...run } : null;
  if (value.k === 'p') {
    const [tx, tz] = pair(value.t) ? value.t.map(spot) : [null, null];
    return tx === null || tz === null ? null : { ...at, k: 'p', t: [tx, tz], ...run };
  }
  if (!isDir(value.d)) return null;
  if (value.k === 's') return { ...at, k: 's', d: value.d };
  return value.k === 'c' && isSeat(value.p) ? { ...at, k: 'c', d: value.d, p: value.p } : null;
}

/** 프레즌스에 올라온 '누구이고 어디에'. 어긋나면 null. 명단에 있는 사람인지는 통로가 따로 본다. j 는 1 이 아니면 없는 것으로 읽는다(사람까지 버리지 않는다). */
export function parseOfficeHello(value: unknown): OfficeLiveHello | null {
  if (!isRecord(value) || value.v !== OFFICE_LIVE_V || typeof value.u !== 'string' || !value.u || !isDir(value.d)) return null;
  const x = spot(value.x), z = spot(value.z);
  if (x === null || z === null || (value.c !== undefined && !isSeat(value.c))) return null;
  const badge = officeBadgeCode(value.b);
  return { v: OFFICE_LIVE_V, u: value.u, x, z, d: value.d, ...(badge ? { b: badge } : {}), ...(value.c === undefined ? {} : { c: value.c as string }), ...(value.j === 1 ? { j: 1 as const } : {}), ...(value.m === 1 ? { m: 1 as const } : {}) };
}

const whereIs = ({ x, z, d, c }: OfficeLiveHello): OfficeLiveMove => (c === undefined ? { v: 1, x, z, k: 's', d } : { v: 1, x, z, k: 'c', d, p: c });
/** 걷는 중이면 가는 쪽을 본다(화면의 officeMove.ts 와 같은 고르기). */
function facing(at: OfficeLiveMove): OfficeDir {
  if (at.k === 's' || at.k === 'c') return at.d;
  const [dx, dz] = at.k === 'g' ? at.i : [at.t[0] - at.x, at.t[1] - at.z];
  return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'R' : 'L') : dz < 0 ? 'U' : 'D';
}
const same = (a: OfficeLiveMove | null, b: OfficeLiveMove | null): boolean => JSON.stringify(a) === JSON.stringify(b);

// ─── 방 하나 ───

/**
 * 보내는 쪽의 예산과 받는 쪽의 묶음.
 * 예산: ① 간격 = 걷는 사람 × 보는 사람 ÷ 200초(0.1~2초, 사무실 전체가 초당 200건쯤에 머문다) ② 하루 60,000건(과금 환산), 48,000부터는 0.5초 이상
 * ④ 초당 8 · 몰아서 12 · 1분 240. ③은 서버의 스위치(live)라 여기에 없다. ④는 종류를 가리지 않는 마지막 문이다 — 매 프레임 보내는 고장이
 * 프로젝트 전체가 나눠 쓰는 초당 한도를 넘기면 씬 체크와 댓글의 실시간까지 끊긴다.
 * ②는 요금의 한도가 아니라 고장을 막는 안전선이다: 요금제에는 한 달 500만 건이 들어 있고 넘으면 100만 건마다 2.5달러인데, 열두 명이 일하는 날(22일)
 * 마다 60,000을 다 써도 한 달 약 1,600만 건 — 넘는 몫이 약 27.5달러다. 내력: 처음의 10,000은 다섯이 17분 놀고 절반 가까이 찼고(2026-12-14: 1초에
 * 한 건꼴), 그다음 30,000(다 쓴 달의 넘는 몫 약 7.5달러)도 여럿이 오래 같이 있는 날 오후에 거의 차서 한솔이 60,000으로 올렸다(2026-12-15).
 * 한 건이 보는 사람 수만큼 세어지니 **여럿이 놀수록 빨리 찬다**: 쉬지 않고 걸으면 다섯은 약 4시간 30분, 여덟은 약 2시간 50분, 열둘은 약 2시간에
 * 다 차고(30,000 때 흉내의 두 배) 그 5분의 4쯤부터 뜸해진다. 값을 바꾸려면 budget 과 slow(5분의 4)만 고친다 — 요금이 걸린 일이라 한솔이 정한다.
 * 위의 시간은 걷기만 센 어림이다. 시선 · 동작 · 운동 기구도 같은 몫에서 쓴다(보낸 한 건 × (1 + 보는 접속 수)).
 * **게임 소식(k:'b')만은 따로 센 몫(gameBudget · gameSlow, 쓴 양은 usage.game)을 쓴다(v1.170.0 — 한솔 결정 9)**: v1.169.0 까지는 같은 몫이라
 * 점심에 얼음땡을 한 시간 하면 그날 오후 내내 내 걷는 모습이 남에게 안 보였다. 게임을 많이 해도 걷기가 남도록 둘을 나눴다. 크기는 걷기와 같은
 * 60,000(48,000 부터 뜸하게)이다: 다섯이 얼음땡을 쉬지 않고 이어도 약 1시간 25분 — 점심 한 번 놀기에 넉넉하고, 그 이상은 하루 안전선의 뜻
 * 그대로 막는다. 요금 셈: 열두 명이 일하는 날마다 두 몫을 모두 다 쓰는 가장 나쁜 달은 약 3,200만 건, 넘는 몫이 약 67달러다(걷기 몫만이던 때 약
 * 27.5달러). 실제로는 게임 몫이 차는 날은 여럿이 오래 논 날뿐이다 — 다섯이 한 달에 열흘 다 채워도 300만 건, 약 7.5달러가 더해진다.
 * 값을 바꾸려면 gameBudget 과 gameSlow(5분의 4)만 고친다 — 요금이 걸린 일이라 한솔이 정한다. 단단한 상한(④)은 게임과 걷기가 함께 쓴다.
 *  - 얼음땡(k:'b' 의 8 · 9, 기믹이 있는 판은 11 · 12)은 사람마다 0.45초(club/freezeGame.ts 의 FREEZE_BEAT — v1.174.0 까지는 0.365초)에 한 건 — 걷기 어림의 약 3배다. 한 판(1분)에
 *    다섯이면 약 670, 열둘이면 약 1,600 에 얼음 · 땡 · 잡힘처럼 바로 나가는 몇 건이 더해지고, 쉬지 않고 판을 이으면 다섯은 약 1시간 25분, 열둘은
 *    약 35분에 게임 몫이 다 찬다.
 *    게임 몫 48,000 부터는 얼음땡 소식도 걷기처럼 0.5초(slowGap)에 마지막 것 하나만 나간다. 평소 간격은 늘리지 않는다 — 방장이 참가자의 걸음으로
 *    잡기를 판정하므로 늦은 자리로 판정하게 된다. 소식마다 지금의 자리와 요청을 통째로 실으므로 마지막 것 하나로 충분하다.
 *  - 보드 · 카드게임은 수마다 방 광고 한두 건(놓친 것을 메우는 한 번 더 — 연습 상대하고만 하는 판은 단계가 바뀔 때만)이라 걷기보다 훨씬 적다.
 *    게임 몫을 다 쓴 뒤에도 방 닫기(2) · 나가기(5)만은 나간다(걷기의 멈춤처럼) — 남의 화면에 끝난 방이나 떠난 사람이 남지 않게.
 *  - 시선 · 동작(k:'m')은 둘러보는 동안 정해진 간격에 한 번까지이고 그 간격이 보는 사람 수에 비례해 늘어나서(domain/officeMotion.ts 의
 *    nextGaze — 보는 사람이 적으면 더 길게 쉰다), 쉬지 않고 둘러봐도 사람 수와 상관없이 초당 약 5를 넘지 않는다 — 걷기 어림(다섯은 초당
 *    약 3.7, 열둘은 약 8.3)과 비슷한 정도다. 48,000 부터는 시선만 바뀐 것은 보내지 않는다(그림과 단축 동작, 표정 · 모자를 바꾼 것만 — 이어서 바꾸면 0.6초에 마지막 하나다).
 *  - 운동 기구(k:'e' 의 gym)는 기구 위에 있는 동안 6.5초(render/BaePlay.ts 의 GYM_REPEAT)에 한 건, 창이 포커스를 잃었거나 다 가려진 동안은
 *    8초(GYM_AWAY_REPEAT)에 한 건이고, 러닝머신 속도 단계가 오르는 장(달리기 시작하고 6 · 12 · 18초)에 한 건씩 더 나간다. 받는 쪽은 10초
 *    (GYM_TIMEOUT — v1.165.0 ~ v1.169.0 도 같다) 소식이 없으면 그 사람을 기구에서 내리므로 간격을 그보다 늘리지 않는다. 다른 프로그램으로 일하는
 *    동안 돌려 두는 것이 의도다(v1.170.0 한솔 결정 6 — v1.169.0 의 '포커스를 잃고 2분이면 내려오기'는 되돌렸다): 다 가려지면 20초 뒤 통로를
 *    내려놓으므로 그 뒤로는 나가지 않지만, 보이는 채 포커스만 잃은 창은 내려올 때까지 나간다. 한 시간에 약 560건(포커스를 잃은 동안 약 450건)
 *    × (1 + 보는 접속 수) — 다섯이 보면 약 3,300(2,700)이고, 그렇게 여덟 시간 돌려 두면 약 2만 2천이다(v1.168.0 까지의 3.5초 보고면 한 시간
 *    약 6,200). 사이렌 경보는 보내는 쪽에서 30초(SIREN_GAP)에 한 번이다.
 * 모으기(gather): 달라진 것을 바로 보내지 않고 이만큼 기다렸다 마지막 것 하나만 보낸다. 방향키는 거의 같이 눌리고 떼여서(대각선 · 방향 바꾸기 ·
 * 톡 치기) 하나로 될 것이 둘셋씩 나가고 있었다. 걷는 중의 다음 소식은 **앞의 소식이 늦은 만큼(+ drift)만** 기다린다: 남의 화면은 그만큼 뒤의 나를
 * 그리고 있으므로, 같은 만큼 늦으면 그 화면이 그리던 자리와 꼭 맞는다. 늘 gather 를 다 기다리면 모퉁이를 지나쳤다가 뒤로 미끄러진다.
 * 다섯이 17분 노는 시뮬레이션에서 보낸 수가 36% 줄고, 뒤로 밀리는 것과 순간이동은 모으기 전보다 늘지 않았다(달리기 세 판에 13 → 12번).
 * 250 이면 달리는 사람의 어긋남이 순간이동(OFFICE_REMOTE.jump)이 되기 시작한다(57번).
 * 얼음땡을 하는 동안에는 iceGather 만 모은다(v1.175.0): 달리면 0.12초가 0.75칸이라 '닿지도 않았는데 잡혔다'가 된다. 늘어난 몫은 얼음땡 소식의
 * 간격(0.365 → 0.45초)에서 뺐다 — 뛰는 사람 하나가 1분에 보내는 수는 흉내에서 249 → 220 으로 오히려 줄었다.
 * 한 번짜리 일은 모으지 않는다. 그 앞에 모으던 움직임이 있으면 그것부터 나간다 — 든 사람 · 던진 사람이 서 있던 자리를 모두가 먼저 알아야 한다.
 */
export const OFFICE_LIVE = {
  spread: 200, gap: [100, 2000], slowGap: 500, walking: 3000,
  budget: 60_000, slow: 48_000,
  /** 게임 소식(k:'b')의 따로 센 하루 몫과 뜸해지는 곳(v1.170.0 — 까닭과 요금 셈은 위). */
  gameBudget: 60_000, gameSlow: 48_000,
  gather: 200, drift: 40,
  /** 얼음땡을 하는 동안의 모으기(v1.175.0)와, 마지막 얼음땡 소식 뒤로 그렇게 치는 시간. */
  iceGather: 80, iceMatch: 1500,
  second: 8, burst: 12, minute: 240,
  /** 새로 온 사람에게 내 '지금'을 알릴 때 흩는 시간. */
  greet: 600,
  /** 한 번짜리 일의 줄: 여섯까지 세우고, 문(④)에 막히면 이만큼 뒤에 다시 해 보고, 이만큼 묵은 것은 버린다(늦게 나가면 엉뚱한 때의 일이 된다). */
  deeds: 6, deedAgain: 125, deedOld: 2000,
  /** 받는 쪽: 한 사람의 접속, 전체 접속(나 포함), 한 접속이 1초에, 모두 합쳐 1초에. */
  perUser: 2, links: 40, heard: 12, heardAll: 100,
} as const;

/** 최근 ms 동안 limit 번까지만 지나가는 문. */
export class Gate {
  private readonly times: number[] = [];
  private readonly limit: number;
  private readonly ms: number;
  constructor(limit: number, ms: number) { this.limit = limit; this.ms = ms; }
  take(at: number): boolean {
    if (this.times.length >= this.limit) {
      if (at - this.times[0] < this.ms) return false;
      this.times.shift();
    }
    this.times.push(at);
    return true;
  }
}

export interface OfficeLiveRoomOptions {
  /** 서버의 출입 답과 계정이 모두 맞을 때만 보내며, 받는 쪽도 주인의 접속인지를 확인한다. */
  weatherOwner?: string;
  canSetWeather?(): boolean;
  /** 내 계정 id. */
  me: string;
  /** 오늘의 수. 부르는 쪽이 쥐고 있는 그 객체를 고친다. */
  usage: OfficeLiveUsage;
  /** 방송 m 으로 내보낸다. 붙어 있을 때만 불린다. */
  out(payload: (OfficeLiveMove | OfficeLiveDeed | OfficeClubFrame | OfficeMotionFrame) & { s: string }): void;
  /** 화면으로. */
  event(event: OfficeLiveEvent): void;
  /** 오늘의 수가 늘었다(파일에 적을 때를 정하는 쪽이 듣는다). */
  used?(): void;
  now?: () => number;
  random?: () => number;
}

/**
 * 내가 붙어 있는 방 하나: 무엇을 언제 보내고, 받은 것 가운데 무엇을 화면에 줄지. 채널을 붙이고 떼는 일은 모른다(메인은 officeLiveChannel.ts,
 * 미리보기는 officeTogetherPreview.ts). 채널을 새로 붙여도 이것은 한 사람에 하나 그대로 쓴다 — 예산이 붙을 때마다 0이 되지 않게.
 *
 * 차례: enter(붙었다) → hello()(프레즌스에 올릴 것) → 내 이름이 프레즌스에 보이면 그때부터 보낸다(그 전에 보낸 것은 받는 쪽이 버린다) → leave.
 */
export class OfficeLiveRoom {
  private readonly options: OfficeLiveRoomOptions;
  private readonly time: () => number;
  private people = new Set<string>();
  /** 이번 접속의 이름. 붙어 있지 않으면 null. */
  private s: string | null = null;
  /** 내 지금 · 프레즌스에 올려 둔 자리 · 아직 못 보낸 마지막 소식. */
  private at: OfficeLiveMove = { v: 1, x: 0, z: 0, k: 's', d: 'D' };
  private placed: OfficeLiveMove | null = null;
  private wanted: OfficeLiveMove | null = null;
  /** 내 이름이 프레즌스에 보인다. / 다른 사람이 나를 걷는 중으로 알고 있다. */
  private seen = false;
  private walking = false;
  /** 나 말고 붙어 있는 접속들(내 다른 PC 도 든다 — 세기만 하고 화면에는 주지 않는다). */
  private links = new Map<string, { u: string; at: OfficeLiveMove; j?: 1; b?: string; m?: 1; movedAt: number; gate: Gate; profile?: OfficeMotionFrame }>();
  /** 내가 장난을 받는다(프레즌스의 j). */
  private plays = false;
  private badge?: string;
  /** 아직 못 보낸 한 번짜리 일들. 앞엣것부터 하나씩 나간다. before 는 그때 모으고 있던 움직임 — 이 일보다 먼저 나가야 한다. */
  private deeds: { deed: OfficeLiveDeed; at: number; before: OfficeLiveMove | null }[] = [];
  private deeding: ReturnType<typeof setTimeout> | null = null;
  /** 책상 위 물건을 집었다고 알렸고, 놓았다는 말은 아직 안 나갔다. */
  private lifted = false;
  private state: unknown = null;
  private sending: ReturnType<typeof setTimeout> | null = null;
  private greeting: ReturnType<typeof setTimeout> | null = null;
  private pendingMotion: OfficeMotionFrame | null = null;
  private motionTimer: ReturnType<typeof setTimeout> | null = null;
  /** 얼음땡 소식(k:'b' 의 8 · 9 · 11 · 12): 마지막으로 나간 때 · 하루 몫이 얼마 안 남아 기다리는 마지막 것. */
  private iceOut = -Infinity;
  private icePending: OfficeClubFrame | null = null;
  private iceTimer: ReturnType<typeof setTimeout> | null = null;
  private lastOut = -Infinity;
  /** 내 지금이 달라진 때 · 마지막으로 나간 소식이 그때보다 늦은 만큼(남의 화면은 그만큼 뒤의 나를 그린다). */
  private changedAt = 0;
  private late = 0;
  private tokens: number = OFFICE_LIVE.burst;
  private filledAt: number;
  private readonly minute = new Gate(OFFICE_LIVE.minute, 60_000);
  private readonly heard = new Gate(OFFICE_LIVE.heardAll, 1000);
  private told = '';

  constructor(options: OfficeLiveRoomOptions) {
    this.options = options;
    this.time = officeSteadyClock(options.now ?? Date.now);
    this.filledAt = this.time();
  }

  /** 채널에 붙었다. s 는 이번 접속의 이름(영문 · 숫자 8자, 붙을 때마다 새로). */
  enter(s: string): void {
    this.leave();
    this.s = s;
    this.told = '';
    this.report();
  }

  /** 프레즌스에 올릴 것: 나와 지금 자리. */
  hello(): OfficeLiveHello {
    const { x, z } = this.at, hello: OfficeLiveHello = { v: OFFICE_LIVE_V, u: this.options.me, x, z, d: facing(this.at), ...(this.at.k === 'c' ? { c: this.at.p } : {}), ...(this.plays ? { j: 1 as const } : {}), ...(this.badge ? { b: this.badge } : {}), m: 1 };
    this.placed = whereIs(hello);
    return hello;
  }

  /** 장난과 칭호가 동시에 바뀌어도 접속 정보는 한 번만 갱신한다. */
  setProfile(plays: boolean, badge?: unknown): boolean {
    const next = officeBadgeCode(badge);
    const changed = this.setPlays(plays) || this.badge !== next;
    this.badge = next;
    return changed;
  }

  /** 장난을 받을지. 달라졌으면 true — 붙어 있으면 부른 쪽이 hello() 를 프레즌스에 다시 올린다. */
  setPlays(on: boolean): boolean {
    if (this.plays === on) return false;
    this.plays = on;
    return true;
  }

  /** 채널에서 떨어졌다. 다른 사람들은 화면에서 사라진다. 내 자리와 예산은 그대로 둔다. */
  leave(): void {
    for (const timer of [this.sending, this.greeting, this.deeding]) if (timer !== null) clearTimeout(timer);
    this.sending = this.greeting = this.deeding = null;
    this.clearMotion();
    this.clearIce();
    this.deeds = [];
    this.lifted = false;
    if (this.s === null) return;
    const others = this.others().length > 0;
    this.s = this.placed = this.wanted = this.state = null;
    this.seen = this.walking = false;
    this.links.clear();
    if (others) this.tellHere();
    this.report();
  }

  dispose(): void { this.leave(); }

  /** 내 지금이 달라졌다. 붙어 있지 않으면 자리만 기억한다(붙을 때 그 자리로 올린다). 모양이 어긋난 것과 앞과 같은 것은 버린다. */
  send(value: unknown): void {
    const move = parseOfficeMove(value);
    if (!move || same(move, this.at)) return;
    this.at = move;
    this.changedAt = this.time();
    this.push();
  }

  private clearMotion() {
    if (this.motionTimer !== null) clearTimeout(this.motionTimer);
    this.motionTimer = this.pendingMotion = null;
  }

  private clearIce() {
    if (this.iceTimer !== null) clearTimeout(this.iceTimer);
    this.iceTimer = this.icePending = null;
  }

  /**
   * 얼음땡 소식. 평소에는 오는 대로 보낸다(0.45초 간격은 FreezeRun 이 정한다). 게임 몫이 얼마 안 남았으면(slow) 걷기처럼 slowGap 마다
   * 마지막 것 하나만, 다 썼으면 보내지 않는다. 소식마다 그때의 자리와 요청을 통째로 실으므로 앞의 것을 버려도 된다.
   */
  private sendIce(frame: OfficeClubFrame) {
    const pace = this.gamePace();
    if (pace === 'spent' || !this.s) { this.clearIce(); return; }
    const at = this.time(), wait = pace === 'normal' ? 0 : this.iceOut + OFFICE_LIVE.slowGap - at;
    if (wait > 0) {
      this.icePending = frame;
      this.iceTimer ??= setTimeout(() => {
        this.iceTimer = null;
        const next = this.icePending;
        this.icePending = null;
        if (next && this.s && this.seen && this.others().length) this.sendIce(next);
      }, wait);
      return;
    }
    this.clearIce();
    if (!this.allowed(at)) return;
    this.iceOut = at;
    this.emit(frame, this.s);
  }

  /** 프레임을 쌓지 않고 설정(빈 문자열로 해제 포함) 하나만 보관한다. 뒤늦은 단축 동작은 재생하지 않는다. */
  private sendMotion(frame: OfficeMotionFrame) {
    if (!this.s || !this.others().length || this.pace() === 'spent') { this.clearMotion(); return; }
    const p = frame.p ?? this.pendingMotion?.p, n = frame.n ?? this.pendingMotion?.n, w = frame.w ?? this.pendingMotion?.w;
    const kept = { ...(p === undefined ? {} : { p }), ...(n ? { n } : {}), ...(w ? { w } : {}) };
    if (p === undefined && !n && !w && !frame.a && this.pace() !== 'normal') return;
    if (this.seen && this.allowed(this.time())) {
      this.clearMotion();
      this.emit({ ...frame, ...kept }, this.s);
    } else if (p !== undefined || n || w) {
      this.pendingMotion = { v: 1, k: 'm', g: frame.g, ...kept };
      if (this.seen && this.motionTimer === null) {
        this.motionTimer = setTimeout(() => {
          this.motionTimer = null;
          if (this.pendingMotion) this.sendMotion(this.pendingMotion);
        }, 1000);
      }
    }
  }

  /** 한 번짜리 일 하나를 알린다. 붙어 있고 내 이름이 프레즌스에 보일 때만이고, 모양이 어긋난 것과 줄이 찬 뒤의 것은 버린다. */
  deed(value: unknown): void {
    if (isRecord(value) && value.k === 'm') {
      const frame = parseOfficeMotionFrame(value);
      if (frame) this.sendMotion(frame);
      return;
    }
    if (isRecord(value) && value.k === 'b') {
      const frame = parseOfficeClubFrame(value);
      if (!frame || !this.s || !this.seen || !this.others().length) return;
      const kind = frame.q[0];
      if (kind === 8 || kind === 9 || kind === 11 || kind === 12) { this.sendIce(frame); return; }
      // 게임 몫을 다 쓴 뒤에도 방 닫기(2) · 나가기(5)는 나간다 — 남의 화면에 끝난 방이나 떠난 사람이 남지 않게. 단단한 상한(④)은 그대로다.
      if ((this.gamePace() !== 'spent' || kind === 2 || kind === 5) && this.allowed(this.time())) this.emit(frame, this.s);
      return;
    }
    const deed = parseOfficeDeed(value);
    if (!deed || this.s === null || !this.seen || this.deeds.length >= OFFICE_LIVE.deeds) return;
    if (deed.k === 'z' && (this.options.me !== this.options.weatherOwner || !this.options.canSetWeather?.())) return;
    this.deeds.push({ deed, at: this.time(), before: this.wanted });
    if (this.deeding === null) this.flushDeeds();
  }

  /** 프레즌스가 달라졌다(presenceState() 그대로: 접속 이름 → 올린 것들). */
  presence(raw: unknown): void {
    this.state = raw;
    this.sort();
  }

  /** 방송 m 하나가 왔다. */
  message(raw: unknown): void {
    if (this.s === null) return;
    this.count((usage) => { usage.received += 1; });
    if (!isRecord(raw) || typeof raw.s !== 'string') return;
    const at = this.time(), link = this.links.get(raw.s);
    // 아는 접속인지 → 그 접속의 몫 → 모두의 몫. 모두의 몫을 먼저 보면 쏟아지는 접속 하나가 다른 사람들의 움직임까지 막는다.
    if (!link || !link.gate.take(at) || !this.heard.take(at)) return;
    if (raw.k === 'm') {
      if (link.u === this.options.me) return;
      const frame = parseOfficeMotionFrame(raw);
      if (!frame) return;
      const p = frame.p ?? link.profile?.p, n = frame.n ?? link.profile?.n, w = frame.w ?? link.profile?.w;
      link.profile = p || n || w ? { v: 1, k: 'm', g: frame.g, ...(p ? { p } : {}), ...(n ? { n } : {}), ...(w ? { w } : {}) } : undefined;
      this.options.event({ t: 'motion', s: raw.s, frame });
      return;
    }
    if (!isSmall(raw)) return;
    if (raw.k === 'b') {
      const frame = parseOfficeClubFrame(raw);
      if (frame && link.u !== this.options.me) this.options.event({ t: 'club', u: link.u, frame });
      return;
    }
    const move = parseOfficeMove(raw), deed = move ? null : parseOfficeDeed(raw), mine = link.u === this.options.me;
    if (deed?.k === 'z') {
      if (link.u === this.options.weatherOwner) this.options.event({ t: 'weather', u: link.u, mode: deed.m, ...(deed.w ? { sky: deed.w } : {}), ...(deed.t === undefined ? {} : { minutes: deed.t }) });
      return;
    }
    // 내 다른 PC 가 한 일은 화면에 주지 않는다. 창문만은 준다 — 이 PC 에만 닫힌 채로 남으면, 새로 온 사람에게 그 옛 목록을 알려 모두의 화면에서 닫는다.
    // 사무실 불(i)과 고양이(d)도 같은 까닭으로 준다 — 고양이는 한 마리라 내 두 화면에서도 같은 자리에 있어야 한다.
    if (deed && (!mine || deed.k === 'w' || deed.k === 'n' || deed.k === 'i' || deed.k === 'd')) this.options.event({ t: 'deed', u: link.u, deed });
    if (!move) return;
    link.at = move;
    link.movedAt = at;
    if (!mine) this.options.event({ t: 'move', s: raw.s, move });
  }

  /** 서버의 내용 없는 신호가 왔다. */
  signal(what: 'scene' | 'chat'): void {
    if (this.s === null) return;
    this.count((usage) => { usage.received += 1; });
    this.options.event({ t: 'signal', what });
  }

  /** 들어올 수 있는 사람들. 달라지면 지금 보이는 사람들을 다시 거른다. */
  setPeople(ids: readonly string[]): void {
    if (ids.length === this.people.size && ids.every((id) => this.people.has(id))) return;
    this.people = new Set(ids);
    this.sort();
  }

  /** 화면이 새로 보기 시작했다: 지금의 상태와 사람들을 처음부터 알린다. */
  tell(): void {
    this.told = '';
    this.report();
    this.tellHere();
    // 화면을 다시 열었지만 같은 접속이 유지되는 동안에는 재방송 없이 복원한다.
    for (const [s, { profile }] of this.links) if (profile) this.options.event({ t: 'motion', s, frame: { ...profile } });
  }

  meter(): Omit<OfficeLiveMeter, 'requestBudget'> {
    const { day, sent, received, billed, requests, game = 0 } = this.today(), on = this.s !== null;
    const here = on ? [...new Set([this.options.me, ...[...this.links.values()].map((link) => link.u)])] : [];
    return { on, pace: this.pace(), here, day, sent, received, billed, budget: OFFICE_LIVE.budget, game, gameBudget: OFFICE_LIVE.gameBudget, gamePace: this.gamePace(), requests };
  }

  // ── 안쪽: 보내기 ──

  private today(): OfficeLiveUsage { return officeUsageToday(this.options.usage, (this.options.now ?? Date.now)()); }
  private count(add: (usage: OfficeLiveUsage) => void): void {
    add(this.today());
    this.options.used?.();
  }
  private pace(): OfficeLiveMeter['pace'] {
    const { billed } = this.today();
    return billed >= OFFICE_LIVE.budget ? 'spent' : billed >= OFFICE_LIVE.slow ? 'slow' : 'normal';
  }
  /** 게임 소식(k:'b')의 하루 몫(v1.170.0 — 움직임의 몫과 따로 센다). */
  private gamePace(): OfficeLiveMeter['pace'] {
    const { game = 0 } = this.today();
    return game >= OFFICE_LIVE.gameBudget ? 'spent' : game >= OFFICE_LIVE.gameSlow ? 'slow' : 'normal';
  }
  /** ① 보내는 간격. 걷는 사람 = 최근 3초 안에 움직임을 보낸 접속(보내려는 나 포함), 보는 사람 = 붙어 있는 접속. */
  private gap(at: number): number {
    const walkers = 1 + [...this.links.values()].filter((link) => at - link.movedAt < OFFICE_LIVE.walking).length;
    const least = this.pace() === 'normal' ? OFFICE_LIVE.gap[0] : OFFICE_LIVE.slowGap;
    return Math.min(OFFICE_LIVE.gap[1], Math.max(least, walkers * (this.links.size + 1) * 1000 / OFFICE_LIVE.spread));
  }
  /** ④ 단단한 상한. */
  private allowed(at: number): boolean {
    this.tokens = Math.min(OFFICE_LIVE.burst, this.tokens + (at - this.filledAt) * OFFICE_LIVE.second / 1000);
    this.filledAt = at;
    if (this.tokens < 1 || !this.minute.take(at)) return false;
    this.tokens -= 1;
    return true;
  }
  /** 지금 자리를 보낸다. 조금 모았다가(gather), 그때도 못 보내면 문이 열릴 때 **그때의 마지막 것 하나만** 나간다. */
  private push(): void {
    if (this.s === null || !this.seen) return;
    this.wanted = this.at;
    const gather = this.time() - this.iceOut < OFFICE_LIVE.iceMatch ? OFFICE_LIVE.iceGather : OFFICE_LIVE.gather;
    if (this.sending === null) this.later(this.walking ? Math.min(gather, this.late + OFFICE_LIVE.drift) : gather);
  }
  /** early: 뒤에 한 번짜리 일이 서 있다 → 모으기와 간격(①)을 기다리지 않는다. 하루 몫(②)과 단단한 상한(④)은 그대로다. */
  private flush(early = false): void {
    if (this.sending !== null) clearTimeout(this.sending);
    this.sending = null;
    const move = this.wanted;
    if (this.s === null || !move) return;
    // 나 말고 보는 사람이 없다(내 다른 PC 는 나를 그리지 않는다). 나중에 온 사람에게는 sort() 가 내 지금을 알린다.
    if (this.others().length === 0) { this.wanted = null; this.walking = false; return; }
    const at = this.time(), still = move.k === 's' || move.k === 'c';
    // ② 하루 몫을 다 썼다: 걷는 중으로 알려 둔 나를 세우는 것 하나만 더 나간다.
    if (this.pace() === 'spent' && !(still && this.walking)) { this.wanted = null; this.report(); return; }
    // 상한에 막혀 줄에 선 한 번짜리 일이 있으면 그것이 먼저다(빠져나온 뒤에 걷는다).
    const wait = early ? 0 : Math.max(this.lastOut + this.gap(at) - at, this.deeds.length > 0 ? OFFICE_LIVE.deedAgain : 0);
    if (wait > 0) return this.later(wait);
    if (!this.allowed(at)) return this.later(1000);
    this.wanted = null;
    this.lastOut = at;
    this.late = at - this.changedAt;
    this.walking = !still;
    this.emit(move, this.s);
  }
  private later(ms: number): void { this.sending = setTimeout(() => this.flush(), ms); }
  private emit(payload: OfficeLiveMove | OfficeLiveDeed | OfficeClubFrame | OfficeMotionFrame, s: string): void {
    // 게임 소식은 따로 센 몫에 적는다(보낸 수 sent 는 함께 센다).
    this.count((usage) => { usage.sent += 1; if (payload.k === 'b') usage.game = (usage.game ?? 0) + 1 + this.links.size; else usage.billed += 1 + this.links.size; });
    this.options.out({ ...payload, s });
    this.report();
  }
  /**
   * 줄에 선 한 번짜리 일들을 차례대로 보낸다. 걷기의 간격(①)은 기다리지 않고 하루 몫(②)과 단단한 상한(④) 안에서만이다. '놓았다'만은 하루 몫을
   * 다 쓴 뒤에도 나간다(걷기의 멈춤처럼) — 내려놓은 사람이 남의 화면에서 들린 채로 남지 않게. 같은 까닭으로 그때의 던지기는 '놓았다'로 바꿔 내보내고,
   * 내 화면에는 그 사람이 빠져나왔다고 알려 던지기를 없던 일로 한다(모두의 화면에서 내 곁에 선다).
   * 책상 위 물건도 같다: 집었다고 알린 물건을 놓는 것(put · toss · home) 하나는 하루 몫을 다 쓴 뒤에도 나간다 — 남의 화면에서 든 채로 남지 않게.
   * 움직임처럼 나 말고 보는 사람이 없으면 보내지 않는다. 창문(w · n)만은 내 다른 PC 에게도 보낸다(까닭은 message 에).
   */
  private flushDeeds(): void {
    this.deeding = null;
    for (let next = this.deeds[0]; next && this.s !== null; next = this.deeds[0]) {
      // 창문(w · n)과 사무실 불(i) · 고양이(d)는 내 다른 PC 에게도 간다 — 한 PC 에만 다르게 남지 않게(message 의 까닭과 같다).
      const at = this.time(), vents = next.deed.k === 'w' || next.deed.k === 'n' || next.deed.k === 'z' || next.deed.k === 'i' || next.deed.k === 'd';
      if (next.deed.k === 'z' && !this.options.canSetWeather?.()) { this.deeds.shift(); continue; }
      if ((vents ? this.links.size : this.others().length) === 0) { this.deeds.shift(); continue; }
      if (this.pace() === 'spent' && next.deed.k === 't') {
        const { to } = next.deed;
        next.deed = { v: 1, k: 'l', to };
        this.options.event({ t: 'deed', u: to, deed: { v: 1, k: 'l', to: this.options.me } });
      }
      const thing = next.deed.k === 'o' ? next.deed.a : null;
      // 게임 방 알림(q)도 나간다: 방을 열고 닫을 때의 몇 건뿐이고, 막으면 남의 화면에 끝난 방이 남는다.
      // 안고 있던 고양이를 내려놓는 것(d 의 sit)도 나간다 — 남의 화면에서 안긴 채로 남지 않게.
      if (this.pace() === 'spent' && next.deed.k !== 'l' && next.deed.k !== 'q' && !(next.deed.k === 'd' && next.deed.a === 'sit') && !(this.lifted && thing && thing !== 'up')) { this.deeds.shift(); this.report(); continue; }
      if (at - next.at > OFFICE_LIVE.deedOld) { this.deeds.shift(); continue; }
      // 이 일보다 먼저 달라진 내 자리를 아직 모으고 있다. 그사이 또 달라졌으면 그것은 이 일의 뒤에 간다.
      if (this.wanted && this.wanted === next.before) this.flush(true);
      if (!this.allowed(at)) { this.deeding = setTimeout(() => this.flushDeeds(), OFFICE_LIVE.deedAgain); return; }
      this.deeds.shift();
      if (thing) this.lifted = thing === 'up';
      this.emit(next.deed, this.s);
    }
  }

  // ── 안쪽: 누가 있나 ──

  /** 프레즌스에서 사람을 추린다: 바른 이름 · 바른 hello · 명단 안 · 한 사람에 둘 · 모두 마흔. 이미 보이던 접속이 먼저다. */
  private sort(): void {
    if (this.s === null) return;
    const state = isRecord(this.state) ? this.state : {}, before = this.links, next: typeof before = new Map(), count = new Map([[this.options.me, 1]]);
    // 화면에 알릴 것이 달라졌나: 누가 있나와, 저마다 장난을 받나.
    const keys = (links: typeof before) => [...links].filter(([, link]) => link.u !== this.options.me).map(([s, link]) => JSON.stringify([s, link.u, link.j, link.b, link.m])).sort().join(), was = keys(before);
    let met = false;
    for (const [s, metas] of Object.entries(state).sort(([a], [b]) => Number(before.has(b)) - Number(before.has(a)))) {
      if (s === this.s || !NAME.test(s) || !Array.isArray(metas)) continue;
      const last: unknown = metas[metas.length - 1], hello = isSmall(last) ? parseOfficeHello(last) : null, mine = hello ? count.get(hello.u) ?? 0 : 0;
      if (!hello || !this.people.has(hello.u) || mine >= OFFICE_LIVE.perUser || next.size + 1 >= OFFICE_LIVE.links) continue;
      count.set(hello.u, mine + 1);
      const known = before.get(s);
      met ||= !known && hello.u !== this.options.me;
      const link = known?.u === hello.u ? known : { u: hello.u, at: whereIs(hello), movedAt: -Infinity, gate: new Gate(OFFICE_LIVE.heard, 1000) };
      link.j = hello.j;
      link.b = hello.b;
      link.m = hello.m;
      next.set(s, link);
    }
    this.links = next;
    if (was !== keys(next)) this.tellHere();
    const shown = !this.seen && this.s in state && this.placed !== null;
    if (shown) this.seen = true;
    if (this.pendingMotion && (!this.others().length || shown)) this.sendMotion(this.pendingMotion);
    // 새로 온 사람(과 이제야 나를 보게 된 사람들)은 올려 둔 자리만 안다 → 그 뒤로 움직였을 때만 조금 흩어 한 번 알린다.
    if ((met || shown) && this.seen && this.greeting === null && !same(this.at, this.placed)) {
      this.greeting = setTimeout(() => { this.greeting = null; this.push(); }, (this.options.random ?? Math.random)() * OFFICE_LIVE.greet);
    }
  }
  private others(): OfficeLivePerson[] {
    return [...this.links].filter(([, { u }]) => u !== this.options.me).map(([s, { u, at, j, b, m }]) => ({ s, u, at, ...(j ? { j } : {}), ...(b ? { b } : {}), ...(m ? { m } : {}) }));
  }
  private tellHere(): void { this.options.event({ t: 'here', people: this.others() }); }
  private report(): void {
    const on = this.s !== null, pace = this.pace(), game = this.gamePace(), text = `${on} ${pace} ${game}`;
    if (text === this.told) return;
    this.told = text;
    this.options.event({ t: 'status', on, pace, ...(game !== 'normal' ? { game } : {}) });
  }
}
