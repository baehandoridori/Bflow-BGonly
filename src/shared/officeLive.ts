/**
 * 사무실의 실시간 통로(걷기 방송과 프레즌스)의 규격 — 메인(채널)과 화면(그리기)이 같이 쓴다. 다른 파일을 가져오지 않는다.
 * 위는 모양, 아래는 규칙이다: 받은 것을 읽는 법, 하루의 수, 그리고 무엇을 언제 보내고 받은 것 가운데 무엇을 화면에 줄지(OfficeLiveRoom).
 *
 * - 채널은 `bflow-office-<방 이름>` 이고 사무실을 보고 있는 앱만 붙는다. 누가 보고 있나는 프레즌스, 움직임은 방송 `m` 이다.
 * - 계정 id 는 프레즌스(hello)에만 싣고, 움직임에는 이번 접속의 이름 s 만 싣는다. 이름 · 글 · 편집 중인 씬은 어디에도 싣지 않는다.
 * - 남의 상태를 대신 말하는 묶음 메시지는 두지 않는다(거짓 메시지 하나로 모두를 멈춰 세울 수 없게).
 */

/** 메시지의 버전. 다르면 서로 안 보일 뿐이다 — 종류를 더할 때는 올리지 않고 새 k 를 쓴다. */
export const OFFICE_LIVE_V = 1;

/** 보는 쪽. D 앞(남) · U 뒤(북) · L 왼쪽(서) · R 오른쪽(동) — officeLayout.ts 의 OfficeFacing 과 같다. */
export type OfficeDir = 'D' | 'U' | 'L' | 'R';

/** 프레즌스에 한 번 올리는 것: 누구이고(u = 계정 id) 지금 어디에 있나. c 는 앉은 자리 id. */
export interface OfficeLiveHello { v: 1; u: string; x: number; z: number; d: OfficeDir; c?: string }

/** 한 사람의 '지금 전부'. 앞의 것을 놓쳐도 이것 하나로 맞는다. 좌표는 소수 둘째 자리까지. 방송에는 { ...move, s } 로 나간다. */
export type OfficeLiveMove = { v: 1; x: number; z: number } & (
  | { k: 'g'; i: [number, number] }            // 이 방향으로 가는 중(세계 방향, 각 축 -1·0·1)
  | { k: 'p'; t: [number, number] }            // 누른 곳으로 가는 중
  | { k: 's'; d: OfficeDir }                   // 섰다
  | { k: 'c'; d: OfficeDir; p: string });      // 앉았다(p = 앉는 자리 id)

/** 지금 사무실을 보고 있는 사람 하나. s 는 이번 접속의 이름(영문 · 숫자 8자), u 는 계정 id. 같은 사람이 두 PC 로 들어오면 둘이다. */
export interface OfficeLivePerson { s: string; u: string; at: OfficeLiveMove }

/** 메인 → 사무실을 보고 있는 화면 하나. */
export type OfficeLiveEvent =
  | { t: 'status'; on: boolean; pace: 'normal' | 'slow' | 'spent' }
  | { t: 'here'; people: OfficeLivePerson[] }                  // 나를 뺀 전부. 프레즌스나 명단이 바뀔 때마다
  | { t: 'move'; s: string; move: OfficeLiveMove }
  | { t: 'signal'; what: 'scene' | 'chat' }                    // 내용 없는 서버 신호 — 받은 쪽이 다시 읽는다
  | { t: 'online'; ids: string[] };                            // 앱을 켜 둔 사람(명단과 겹치는 계정 id)

/** 한솔만 보는 시험 계기. 이 PC 가 세어 본 값이다(전체의 정확한 값은 Supabase 사용량 화면에 있다). */
export interface OfficeLiveMeter {
  on: boolean; pace: 'normal' | 'slow' | 'spent';
  /** 지금 보고 있는 사람(계정 id, 나 포함). */
  here: string[];
  /** 세는 날(한국 날짜). billed 는 과금 환산(보낸 1건 = 1 + 다른 사람 수), budget 은 그 하루 몫. */
  day: string; sent: number; received: number; billed: number; budget: number;
  /** 오늘 이 PC 가 사무실 때문에 서버에 부른 횟수와 그 하루 몫. */
  requests: number; requestBudget: number;
}

// ─── 하루의 수 ───

/** 이 PC 가 오늘(한국 날짜) 사무실 때문에 쓴 것. 값 하나를 통로 · 요청 문 · 파일(메인의 officeUsageFile.ts)이 함께 고친다. */
export interface OfficeLiveUsage { day: string; sent: number; received: number; billed: number; requests: number }

/** 한국의 오늘(YYYY-MM-DD). */
export const officeKoreanDay = (at: number): string => new Date(at + 9 * 3_600_000).toISOString().slice(0, 10);

/** 날이 바뀌었으면 0부터 다시 센다. 받은 그 객체를 고쳐 돌려준다. */
export function officeUsageToday(usage: OfficeLiveUsage, at: number): OfficeLiveUsage {
  const day = officeKoreanDay(at);
  return usage.day === day ? usage : Object.assign(usage, { day, sent: 0, received: 0, billed: 0, requests: 0 });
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

/** 움직임 하나를 읽는다: 아는 칸만 남긴 새 값, 하나라도 어긋나면 null. 나가는 것과 들어오는 것에 같이 쓴다. */
export function parseOfficeMove(value: unknown): OfficeLiveMove | null {
  if (!isRecord(value) || value.v !== OFFICE_LIVE_V) return null;
  const x = spot(value.x), z = spot(value.z);
  if (x === null || z === null) return null;
  const at = { v: OFFICE_LIVE_V as 1, x, z }, pair = (pair: unknown): pair is [unknown, unknown] => Array.isArray(pair) && pair.length === 2;
  if (value.k === 'g') return pair(value.i) && value.i.every((one) => AXIS.includes(one)) ? { ...at, k: 'g', i: [value.i[0] as number + 0, value.i[1] as number + 0] } : null;
  if (value.k === 'p') {
    const [tx, tz] = pair(value.t) ? value.t.map(spot) : [null, null];
    return tx === null || tz === null ? null : { ...at, k: 'p', t: [tx, tz] };
  }
  if (!isDir(value.d)) return null;
  if (value.k === 's') return { ...at, k: 's', d: value.d };
  return value.k === 'c' && isSeat(value.p) ? { ...at, k: 'c', d: value.d, p: value.p } : null;
}

/** 프레즌스에 올라온 '누구이고 어디에'. 어긋나면 null. 명단에 있는 사람인지는 통로가 따로 본다. */
export function parseOfficeHello(value: unknown): OfficeLiveHello | null {
  if (!isRecord(value) || value.v !== OFFICE_LIVE_V || typeof value.u !== 'string' || !value.u || !isDir(value.d)) return null;
  const x = spot(value.x), z = spot(value.z);
  if (x === null || z === null || (value.c !== undefined && !isSeat(value.c))) return null;
  return { v: OFFICE_LIVE_V, u: value.u, x, z, d: value.d, ...(value.c === undefined ? {} : { c: value.c as string }) };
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
 * 예산: ① 간격 = 걷는 사람 × 보는 사람 ÷ 200초(0.1~2초, 사무실 전체가 초당 200건쯤에 머문다) ② 하루 30,000건(과금 환산), 24,000부터는 0.5초 이상
 * ④ 초당 8 · 몰아서 12 · 1분 240. ③은 서버의 스위치(live)라 여기에 없다. ④는 종류를 가리지 않는 마지막 문이다 — 매 프레임 보내는 고장이
 * 프로젝트 전체가 나눠 쓰는 초당 한도를 넘기면 씬 체크와 댓글의 실시간까지 끊긴다.
 * ②는 요금의 한도가 아니라 고장을 막는 안전선이다: 요금제에는 한 달 500만 건이 들어 있고 넘으면 100만 건마다 2.5달러인데, 열두 명이 일하는 날(22일)
 * 마다 30,000을 다 써도 한 달 약 790만 건 — 넘는 몫이 약 7.5달러다. 처음의 10,000은 다섯이 17분 놀고 절반 가까이 찼다(2026-12-14: 1초에 한 건꼴).
 * 한 건이 보는 사람 수만큼 세어지니 **여럿이 놀수록 빨리 찬다**: 쉬지 않고 걸으면 다섯은 약 2시간 15분, 여덟은 1시간 25분, 열둘은 1시간에 다 차고
 * 그 5분의 4쯤부터 뜸해진다(시뮬레이션). 넉넉히 하려면 budget 과 slow 만 올린다 — 60,000이면 시간이 두 배, 위와 같이 다 쓴 달의 넘는 몫이 약 27.5달러다.
 * 모으기(gather): 달라진 것을 바로 보내지 않고 이만큼 기다렸다 마지막 것 하나만 보낸다. 방향키는 거의 같이 눌리고 떼여서(대각선 · 방향 바꾸기 ·
 * 톡 치기) 하나로 될 것이 둘셋씩 나가고 있었다. 걷는 중의 다음 소식은 **앞의 소식이 늦은 만큼(+ drift)만** 기다린다: 남의 화면은 그만큼 뒤의 나를
 * 그리고 있으므로, 같은 만큼 늦으면 그 화면이 그리던 자리와 꼭 맞는다. 늘 gather 를 다 기다리면 모퉁이를 지나쳤다가 뒤로 미끄러진다.
 * 다섯이 17분 노는 시뮬레이션에서 보낸 수가 36% 줄고, 뒤로 밀리는 것과 순간이동은 모으기 전보다 늘지 않았다(달리기 세 판에 13 → 12번).
 * 250 이면 달리는 사람의 어긋남이 순간이동(OFFICE_REMOTE.jump)이 되기 시작한다(57번).
 */
export const OFFICE_LIVE = {
  spread: 200, gap: [100, 2000], slowGap: 500, walking: 3000,
  budget: 30_000, slow: 24_000,
  gather: 200, drift: 40,
  second: 8, burst: 12, minute: 240,
  /** 새로 온 사람에게 내 '지금'을 알릴 때 흩는 시간. */
  greet: 600,
  /** 받는 쪽: 한 사람의 접속, 전체 접속(나 포함), 한 접속이 1초에, 모두 합쳐 1초에. */
  perUser: 2, links: 40, heard: 12, heardAll: 100,
} as const;

/** 최근 ms 동안 limit 번까지만 지나가는 문. */
class Gate {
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
  /** 내 계정 id. */
  me: string;
  /** 오늘의 수. 부르는 쪽이 쥐고 있는 그 객체를 고친다. */
  usage: OfficeLiveUsage;
  /** 방송 m 으로 내보낸다. 붙어 있을 때만 불린다. */
  out(payload: OfficeLiveMove & { s: string }): void;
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
  private links = new Map<string, { u: string; at: OfficeLiveMove; movedAt: number; gate: Gate }>();
  private state: unknown = null;
  private sending: ReturnType<typeof setTimeout> | null = null;
  private greeting: ReturnType<typeof setTimeout> | null = null;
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
    const { x, z } = this.at, hello: OfficeLiveHello = { v: OFFICE_LIVE_V, u: this.options.me, x, z, d: facing(this.at), ...(this.at.k === 'c' ? { c: this.at.p } : {}) };
    this.placed = whereIs(hello);
    return hello;
  }

  /** 채널에서 떨어졌다. 다른 사람들은 화면에서 사라진다. 내 자리와 예산은 그대로 둔다. */
  leave(): void {
    if (this.sending !== null) clearTimeout(this.sending);
    if (this.greeting !== null) clearTimeout(this.greeting);
    this.sending = this.greeting = null;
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
    if (!link || !link.gate.take(at) || !this.heard.take(at) || !isSmall(raw)) return;
    const move = parseOfficeMove(raw);
    if (!move) return;
    link.at = move;
    link.movedAt = at;
    if (link.u !== this.options.me) this.options.event({ t: 'move', s: raw.s, move });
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
  }

  meter(): Omit<OfficeLiveMeter, 'requestBudget'> {
    const { day, sent, received, billed, requests } = this.today(), on = this.s !== null;
    const here = on ? [...new Set([this.options.me, ...[...this.links.values()].map((link) => link.u)])] : [];
    return { on, pace: this.pace(), here, day, sent, received, billed, budget: OFFICE_LIVE.budget, requests };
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
    if (this.sending === null) this.later(this.walking ? Math.min(OFFICE_LIVE.gather, this.late + OFFICE_LIVE.drift) : OFFICE_LIVE.gather);
  }
  private flush(): void {
    this.sending = null;
    const move = this.wanted;
    if (this.s === null || !move) return;
    // 나 말고 보는 사람이 없다(내 다른 PC 는 나를 그리지 않는다). 나중에 온 사람에게는 sort() 가 내 지금을 알린다.
    if (this.others().length === 0) { this.wanted = null; this.walking = false; return; }
    const at = this.time(), still = move.k === 's' || move.k === 'c';
    // ② 하루 몫을 다 썼다: 걷는 중으로 알려 둔 나를 세우는 것 하나만 더 나간다.
    if (this.pace() === 'spent' && !(still && this.walking)) { this.wanted = null; this.report(); return; }
    const wait = this.lastOut + this.gap(at) - at;
    if (wait > 0) return this.later(wait);
    if (!this.allowed(at)) return this.later(1000);
    this.wanted = null;
    this.lastOut = at;
    this.late = at - this.changedAt;
    this.walking = !still;
    this.count((usage) => { usage.sent += 1; usage.billed += 1 + this.links.size; });
    this.options.out({ ...move, s: this.s });
    this.report();
  }
  private later(ms: number): void { this.sending = setTimeout(() => this.flush(), ms); }

  // ── 안쪽: 누가 있나 ──

  /** 프레즌스에서 사람을 추린다: 바른 이름 · 바른 hello · 명단 안 · 한 사람에 둘 · 모두 마흔. 이미 보이던 접속이 먼저다. */
  private sort(): void {
    if (this.s === null) return;
    const state = isRecord(this.state) ? this.state : {}, before = this.links, next: typeof before = new Map(), count = new Map([[this.options.me, 1]]);
    let met = false;
    for (const [s, metas] of Object.entries(state).sort(([a], [b]) => Number(before.has(b)) - Number(before.has(a)))) {
      if (s === this.s || !NAME.test(s) || !Array.isArray(metas)) continue;
      const last: unknown = metas[metas.length - 1], hello = isSmall(last) ? parseOfficeHello(last) : null, mine = hello ? count.get(hello.u) ?? 0 : 0;
      if (!hello || !this.people.has(hello.u) || mine >= OFFICE_LIVE.perUser || next.size + 1 >= OFFICE_LIVE.links) continue;
      count.set(hello.u, mine + 1);
      const known = before.get(s);
      met ||= !known && hello.u !== this.options.me;
      next.set(s, known?.u === hello.u ? known : { u: hello.u, at: whereIs(hello), movedAt: -Infinity, gate: new Gate(OFFICE_LIVE.heard, 1000) });
    }
    const keys = (links: typeof before) => [...links].filter(([, link]) => link.u !== this.options.me).map(([s]) => s).sort().join();
    const changed = keys(before) !== keys(next);
    this.links = next;
    if (changed) this.tellHere();
    const shown = !this.seen && this.s in state && this.placed !== null;
    if (shown) this.seen = true;
    // 새로 온 사람(과 이제야 나를 보게 된 사람들)은 올려 둔 자리만 안다 → 그 뒤로 움직였을 때만 조금 흩어 한 번 알린다.
    if ((met || shown) && this.seen && this.greeting === null && !same(this.at, this.placed)) {
      this.greeting = setTimeout(() => { this.greeting = null; this.push(); }, (this.options.random ?? Math.random)() * OFFICE_LIVE.greet);
    }
  }
  private others(): OfficeLivePerson[] {
    return [...this.links].filter(([, { u }]) => u !== this.options.me).map(([s, { u, at }]) => ({ s, u, at }));
  }
  private tellHere(): void { this.options.event({ t: 'here', people: this.others() }); }
  private report(): void {
    const on = this.s !== null, pace = this.pace(), text = `${on} ${pace}`;
    if (text === this.told) return;
    this.told = text;
    this.options.event({ t: 'status', on, pace });
  }
}
