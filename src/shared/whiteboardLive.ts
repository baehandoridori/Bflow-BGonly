/**
 * 같이 그리는 화이트보드(Liveblocks)의 연결 규칙 — 순수 함수만(React·SDK·DOM 을 모른다).
 * 대시보드 위젯의 '공유' 탭과 사무실의 화이트보드(v1.164.0 부터 모든 번호)가 같이 쓴다. 테스트는 tests/officeWhiteboardLive.test.ts.
 *
 * 요금은 '같은 방에 둘 이상이 함께 붙어 있는 시간(사람 수 × 분)'으로 센다(혼자면 0원, 숨겨 둔 창도 붙어 있으면 센다).
 * 그래서 여기의 규칙은 모두 '보고 있지 않은데 붙어 있는 연결'과 '보낼 필요가 없는 것'을 줄이는 쪽이다.
 *
 * 바뀌면 안 되는 것: 배포판의 방 이름(팀원 PC 의 옛 버전과 같은 방을 써야 한다)과 방에 쌓는 자료의 모양(LbStroke).
 */

// ─── 어느 실행인가 → 방 이름 ─────────────────────────────────

/** dev = 개발 실행(vite 개발 서버), preview = 미리보기 모드(가짜 데이터). 둘 다 아니면 배포판이다. */
export interface WhiteboardLiveRun {
  dev: boolean;
  preview: boolean;
}

/** 개발·미리보기 실행이 쓰는 방 이름의 꼬리. */
export const WHITEBOARD_DEV_ROOM_SUFFIX = '-dev';

/**
 * 실제로 붙을 방의 이름. 배포판은 이름 그대로다(한 글자라도 달라지면 팀이 둘로 갈린다).
 * 개발·미리보기 실행은 뒤에 '-dev' 를 붙여 팀의 진짜 방에 붙지 않는다(자동 확인이나 개발 중 실수로 팀 보드에 그리고 지우지 않게).
 */
export function whiteboardLiveRoomId(base: string, run: WhiteboardLiveRun): string {
  return run.dev || run.preview ? `${base}${WHITEBOARD_DEV_ROOM_SUFFIX}` : base;
}

// ─── 숨은 창은 스스로 끊는다 ─────────────────────────────────

/** 창이 이만큼 숨어 있으면 SDK 가 연결을 끊고, 다시 보이면 붙는다(배포 값 5분). */
export const WHITEBOARD_BACKGROUND_KEEP_ALIVE_MS = 5 * 60_000;
/** SDK 가 받는 가장 작은 값. 이보다 작으면 SDK 가 오류를 던진다. */
export const WHITEBOARD_BACKGROUND_KEEP_ALIVE_MIN_MS = 15_000;

/**
 * LiveblocksProvider 의 backgroundKeepAliveTimeout 에 줄 값.
 * 배포판은 늘 5분이다. 개발·미리보기 실행에서만 시험용 값(override, 15초 이상)을 받는다 — 5분을 기다리지 않고 끊김과 다시 붙기를 보려고.
 * (SDK 는 30초마다의 '살아 있음' 확인 때만 끊을지 정하므로 실제로는 이 값 + 최대 30초쯤 뒤에 끊긴다.)
 */
export function whiteboardBackgroundKeepAliveMs(run: WhiteboardLiveRun, override?: unknown): number {
  if (!run.dev && !run.preview) return WHITEBOARD_BACKGROUND_KEEP_ALIVE_MS;
  const value = typeof override === 'string' && override.trim() !== '' ? Number(override) : override;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < WHITEBOARD_BACKGROUND_KEEP_ALIVE_MIN_MS) return WHITEBOARD_BACKGROUND_KEEP_ALIVE_MS;
  return Math.floor(value);
}

// ─── 커서 신호 ───────────────────────────────────────────────

export interface WhiteboardCursor {
  x: number;
  y: number;
}

/** 이만큼(그림판 좌표의 px) 움직이기 전에는 커서를 다시 보내지 않는다. */
export const WHITEBOARD_CURSOR_MIN_MOVE = 2;

/**
 * 커서를 방에 알릴지 정한다.
 * - sent: 방이 마지막으로 들은 내 커서(없으면 null), others: 방에 있는 다른 사람 수, next: 지금 커서(그림판 밖이면 null).
 * - 돌려주는 값: undefined = 보내지 않는다, null = '커서 없음'을 보낸다, {x,y} = 그 자리를 보낸다(정수로 반올림).
 * 방에 나뿐이면 보내지 않는다. 다만 예전에 보낸 자리가 남아 있으면 한 번 지워 둔다 — 나중에 들어온 사람에게 옛 자리의 커서가 보이지 않게.
 * 다른 사람이 들어온 뒤에 물으면 지금 자리를 보낸다(언제 묻는지는 아래 createWhiteboardCursorSender).
 */
export function whiteboardCursorUpdate(sent: WhiteboardCursor | null, others: number, next: WhiteboardCursor | null): WhiteboardCursor | null | undefined {
  if (next === null || !(others > 0)) return sent === null ? undefined : null;
  if (!Number.isFinite(next.x) || !Number.isFinite(next.y)) return undefined;
  const x = Math.round(next.x), y = Math.round(next.y);
  if (sent !== null && Math.hypot(x - sent.x, y - sent.y) < WHITEBOARD_CURSOR_MIN_MOVE) return undefined;
  return { x, y };
}

/**
 * 방의 사람이 바뀐 뒤(들어옴 · 나감 · 다시 붙음) 이만큼 기다렸다가 커서를 다시 묻는다.
 * SDK 는 누가 들어오면 '그 순간의 내 상태'(혼자였다면 커서 없음)를 그 사람에게 따로 보내는데, 보낼 것을 0.1초 단위로 묶는다.
 * 그 묶음보다 먼저 물으면 내 커서가 같은 묶음의 앞쪽에 실려, 들어온 사람은 '커서 없음'을 나중에 받는다. 그래서 그 묶음이 나간 뒤에 묻는다.
 */
export const WHITEBOARD_CURSOR_GREET_MS = 150;

/** 커서 알림을 맡는 작은 기계: 내 마우스 자리와 방이 마지막으로 들은 자리를 들고 있다. */
export interface WhiteboardCursorSender {
  /** 지금 내 마우스 자리를 적어 둔다(그림판 밖이면 null). 보내지는 않는다. */
  at(next: WhiteboardCursor | null): void;
  /** 적어 둔 자리를 위의 규칙대로 방에 알린다. others = 방에 있는 다른 사람 수. */
  tell(others: number): void;
}

/**
 * 마우스가 움직이면 at → tell, 방의 사람이 바뀌면 tell 만 부른다.
 * 혼자일 때는 보내지 않지만 자리는 적어 두므로, 누가 들어오면 그림판 위에 멈춰 있는 내 커서를 움직이지 않아도 알린다
 * (배포판은 멈춘 커서도 들어온 사람에게 보인다 — 혼자일 때 보내지 않게 하면서 그것이 사라졌었다).
 * 마지막 사람이 나가면 방이 듣고 있던 자리를 한 번 지운다.
 */
export function createWhiteboardCursorSender(send: (cursor: WhiteboardCursor | null) => void): WhiteboardCursorSender {
  /** 방이 마지막으로 들은 내 커서(없으면 null). */
  let sent: WhiteboardCursor | null = null;
  /** 지금 내 마우스 자리(그림판 밖이면 null). */
  let latest: WhiteboardCursor | null = null;
  return {
    at(next) {
      latest = next;
    },
    tell(others) {
      const cursor = whiteboardCursorUpdate(sent, others, latest);
      if (cursor === undefined) return;
      sent = cursor;
      send(cursor);
    },
  };
}

// ─── 새로 긋는 선의 점 줄이기(방으로 보낼 때만) ──────────────

/** 좌표는 소수 한 자리까지만 보낸다(0.1px — 4배로 키워 봐도 0.4px). */
export const WHITEBOARD_POINT_DECIMALS = 1;
/**
 * 점을 빼도 되는 한도(그림판 좌표의 px): 뺀 점은 남은 선에서 이만큼 넘게 벗어나지 않는다.
 * 꺾이는 점은 이 한도를 넘으므로 저절로 남는다. 반올림 단위와 같은 0.1 로 둔다.
 *
 * 앱 엔진(Electron 33)에서 진짜 붓질 일곱 개(천천히 그린 동그라미 · 빠른 물결 · 비스듬한 직선 · 손떨림 줄 · 글씨 · 4배로 키워 쓴 잔글씨와 네모)를
 * 줄이기 전·후로 겹쳐 그려 잰 값(2026-12-11): 방에 쌓는 크기는 0.1 에서 69% 줄고, 기본 굵기(3px)에서 달라지는 것은
 * 가장자리 몇 점의 옅은 정도뿐이다(가장 심한 잔글씨에서 8점, 불투명도 차이 25% 이하 — 6배로 키워 봐도 눈으로 가리지 못했다).
 * 0.25 는 72% 로 거의 같으면서 달라지는 점이 네 배였고, 0.5 는 83% 까지 줄지만 선의 모양이 눈에 띄게 달라져(수백 점) 쓰지 않는다.
 * '1px 안의 움직임 버리기'는 51% 에 그치면서 키워 쓴 잔글씨의 모서리를 깎아 쓰지 않는다.
 */
export const WHITEBOARD_POINT_TOLERANCE = 0.1;

function roundCoord(value: number): number {
  const unit = 10 ** WHITEBOARD_POINT_DECIMALS;
  return Math.round(value * unit) / unit;
}

/** 점 p 가 선분 a–b 에서 떨어진 거리의 제곱(직선이 아니라 선분 — 갔다가 같은 길로 돌아오는 선의 끝을 지킨다). */
function segmentDistanceSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, lengthSq = dx * dx + dy * dy;
  let t = lengthSq > 0 ? ((px - ax) * dx + (py - ay) * dy) / lengthSq : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = px - (ax + t * dx), ey = py - (ay + t * dy);
  return ex * ex + ey * ey;
}

/**
 * 선 하나의 점을 줄인다: ① 좌표를 소수 한 자리로 반올림하고 ② 제자리에 겹친 점을 빼고 ③ 거의 일직선인 구간의 가운데 점을 뺀다
 * (뺀 점은 남은 선에서 tolerance 넘게 벗어나지 않는다 — Ramer–Douglas–Peucker).
 * 첫 점과 끝 점은 늘 남고, 꺾이는 점은 한도를 넘으므로 남는다(1px 안에서 꺾여도 남는다 — 크게 키워서 쓴 잔글씨를 지키려고).
 * 점의 다른 칸(필압 등)은 그대로 둔다. 받은 배열은 고치지 않는다. 같은 선에 두 번 돌려도 결과가 같다.
 */
export function thinWhiteboardPoints<P extends WhiteboardCursor>(points: readonly P[], tolerance: number = WHITEBOARD_POINT_TOLERANCE): P[] {
  const rounded: P[] = [];
  for (let i = 0; i < points.length; i++) {
    const point = points[i], x = roundCoord(point.x), y = roundCoord(point.y);
    const before = rounded[rounded.length - 1];
    // 제자리에 겹친 점: 가운데 것만 뺀다(끝 점은 남긴다 — 점 하나를 찍은 선이 두 점이어도 그대로 둔다).
    if (before && before.x === x && before.y === y && i < points.length - 1) continue;
    rounded.push(x === point.x && y === point.y ? point : { ...point, x, y });
  }
  const count = rounded.length;
  if (count <= 2 || !(tolerance > 0)) return rounded;

  const limitSq = tolerance * tolerance;
  const keep = new Uint8Array(count);
  keep[0] = 1; keep[count - 1] = 1;
  // 되부름 대신 쌓아 두고 돈다(점이 수천 개인 선에서도 깊이가 문제 되지 않게).
  const stack: number[] = [0, count - 1];
  while (stack.length > 0) {
    const last = stack.pop() as number, first = stack.pop() as number;
    if (last - first < 2) continue;
    const a = rounded[first], b = rounded[last];
    let far = -1, farSq = limitSq;
    for (let i = first + 1; i < last; i++) {
      const distSq = segmentDistanceSq(rounded[i].x, rounded[i].y, a.x, a.y, b.x, b.y);
      if (distSq > farSq) { farSq = distSq; far = i; }
    }
    if (far < 0) continue;
    keep[far] = 1;
    stack.push(first, far, far, last);
  }
  const thinned: P[] = [];
  for (let i = 0; i < count; i++) if (keep[i]) thinned.push(rounded[i]);
  return thinned;
}

// ─── 그림판 → 방: 무엇을 보내고 무엇을 지울까 ────────────────
//
// 그림판(내 화면)과 방(서버의 그림) 사이의 다리는 '내가 한 일'만 방에 보낸다. 내가 한 일 = 바탕(base)과 지금 그림판의 차이.
// 바탕은 '내가 아무것도 하지 않았다면 그림판에 있었을 것'이다: 방의 그림이 막 그림판에 올라온 참이면 그 그림이고, 아니면 지난번에 본 그림판이다.
// 예전 다리는 그림판을 '방에서 마지막으로 읽은 것'과 견주었는데, 읽은 것이 그림판에 올라오기 전에 내 붓질이 먼저 그려지는 순간
// (창이 돌아와 밀린 변화가 한꺼번에 내려올 때처럼) 아직 올라오지 않은 남의 획·레이어를 '내가 지운 것'으로 알고 방에서 지웠다.

export interface WhiteboardStrokePushInput<T extends { id: string }> {
  /** 바탕에 있던 획들의 id. */
  base: ReadonlySet<string>;
  /** 지금 그림판에 올라와 있는 획들. */
  current: readonly T[];
  /** 지금 방에 그 id 가 있는지. */
  inRoom: (id: string) => boolean;
}

export interface WhiteboardStrokePushPlan<T> {
  /** 방에 새로 넣을 획. */
  add: T[];
  /** 방에서 지울 획의 id. */
  remove: string[];
}

/**
 * 획: 바탕에 없다가 생긴 것(내가 그었거나 되살린 것)은 방에 없을 때만 넣고, 바탕에 있다가 없어진 것(내가 되돌렸거나 지운 것)은
 * 방에 있을 때만 지운다. 바탕에 없던 것은 지우지 않으므로, 그림판에 아직 올라오지 않은 남의 획은 건드리지 않는다.
 * 바탕에 있던 것은 넣지 않으므로, 방에서 이미 사라진 획을 그림판의 옛 모습만 보고 되살리지도 않는다.
 */
export function planWhiteboardStrokePush<T extends { id: string }>(input: WhiteboardStrokePushInput<T>): WhiteboardStrokePushPlan<T> {
  const { base, current, inRoom } = input;
  const now = new Set<string>();
  const add: T[] = [];
  for (const stroke of current) {
    if (now.has(stroke.id)) continue;
    now.add(stroke.id);
    if (!base.has(stroke.id) && !inRoom(stroke.id)) add.push(stroke);
  }
  const remove: string[] = [];
  for (const id of base) if (!now.has(id) && inRoom(id)) remove.push(id);
  return { add, remove };
}

/** 레이어 하나(방에 쌓는 모양과 그림판의 모양이 같다). order 가 작은 것이 아래에 깔린다. */
export interface WhiteboardLayerShape {
  id: string;
  name: string;
  visible: boolean;
  order: number;
}

/** 레이어 하나에서 내가 바꾼 칸만. */
export type WhiteboardLayerPatch = { id: string } & Partial<Pick<WhiteboardLayerShape, 'name' | 'visible' | 'order'>>;

export interface WhiteboardLayerPushInput<L extends WhiteboardLayerShape> {
  /** 바탕의 레이어들. */
  base: ReadonlyMap<string, L>;
  /** 지금 그림판의 레이어들. */
  current: readonly L[];
  /** 지금 방의 레이어들. */
  room: ReadonlyMap<string, WhiteboardLayerShape>;
  /** 지금 방의 레이어 순서 목록(아래부터). */
  roomOrder: readonly string[];
}

export interface WhiteboardLayerPushPlan<L> {
  /** 방에 새로 넣을 레이어. */
  add: L[];
  /** 방의 레이어에서 고칠 칸. */
  update: WhiteboardLayerPatch[];
  /** 방에서 지울 레이어의 id(그 레이어의 획도 함께 지운다). */
  remove: string[];
  /** 방의 순서 목록을 이것으로 바꾼다. 바꿀 것이 없으면 null. */
  order: string[] | null;
}

function layerSequence(layers: Iterable<WhiteboardLayerShape>): string[] {
  return [...layers].sort((a, b) => a.order - b.order).map((layer) => layer.id);
}

/**
 * 레이어: 획과 같은 규칙에, 고친 칸은 그 칸만 보낸다(이름을 바꾼 사람과 눈을 끈 사람이 서로의 것을 되돌리지 않게).
 * 순서 목록은 내가 넣거나 지우거나 옮긴 만큼만 고친다 — 내 그림판에 아직 올라오지 않은 남의 레이어는 제자리에 둔다.
 * 방에 레이어가 하나도 없으면(두 사람이 서로 다른 레이어를 동시에 지운 뒤) 내가 레이어를 고칠 때 내 것을 모두 넣어 고쳐 둔다.
 */
export function planWhiteboardLayerPush<L extends WhiteboardLayerShape>(input: WhiteboardLayerPushInput<L>): WhiteboardLayerPushPlan<L> {
  const { base, current, room, roomOrder } = input;
  const now = new Map<string, L>();
  for (const layer of current) if (!now.has(layer.id)) now.set(layer.id, layer);

  const remove: string[] = [];
  let touched = false;
  for (const id of base.keys()) {
    if (now.has(id)) continue;
    touched = true;
    if (room.has(id)) remove.push(id);
  }
  const add: L[] = [];
  const update: WhiteboardLayerPatch[] = [];
  for (const layer of now.values()) {
    const before = base.get(layer.id);
    if (!before) {
      touched = true;
      if (!room.has(layer.id)) add.push(layer);
      continue;
    }
    const there = room.get(layer.id);
    const patch: WhiteboardLayerPatch = { id: layer.id };
    if (layer.name !== before.name) { touched = true; if (there && there.name !== layer.name) patch.name = layer.name; }
    if (layer.visible !== before.visible) { touched = true; if (there && there.visible !== layer.visible) patch.visible = layer.visible; }
    if (layer.order !== before.order) { touched = true; if (there && there.order !== layer.order) patch.order = layer.order; }
    if (Object.keys(patch).length > 1) update.push(patch);
  }
  const nowSequence = layerSequence(now.values());
  if (room.size === 0) return touched ? { add: [...now.values()], update: [], remove: [], order: nowSequence } : { add: [], update: [], remove: [], order: null };

  // 순서 목록: 방의 것에서 시작해(겹친 이름은 하나로) 내가 지운 것을 빼고,
  const removed = new Set(remove);
  const listed = new Set<string>();
  let order: string[] = [];
  for (const id of roomOrder) if (!removed.has(id) && !listed.has(id)) { listed.add(id); order.push(id); }
  // 내가 옮겼으면(두 번 다 내 그림판에 있던 레이어들의 앞뒤가 달라졌으면) 그 레이어들이 차지한 자리에 내 순서대로 다시 놓고,
  const kept = nowSequence.filter((id) => base.has(id));
  const keptBefore = layerSequence(base.values()).filter((id) => now.has(id));
  if (kept.some((id, index) => id !== keptBefore[index])) {
    const mine = kept.filter((id) => listed.has(id));
    const places = new Set(mine);
    let next = 0;
    order = order.map((id) => (places.has(id) ? mine[next++] : id));
  }
  // 내가 넣은 것은 내 그림판에서 바로 아래에 있는 레이어 다음에 끼운다.
  const added = new Set(add.map((layer) => layer.id));
  for (let index = 0; index < nowSequence.length; index++) {
    if (!added.has(nowSequence[index])) continue;
    let at = 0;
    for (let below = index - 1; below >= 0; below--) {
      const found = order.indexOf(nowSequence[below]);
      if (found >= 0) { at = found + 1; break; }
    }
    order.splice(at, 0, nowSequence[index]);
  }
  const same = order.length === roomOrder.length && order.every((id, index) => id === roomOrder[index]);
  return { add, update, remove, order: same ? null : order };
}

// ─── 닫을 때 공유 폴더에 남기는 사본 ─────────────────────────

/**
 * 사본으로 써도 되는 '방의 그림'을 가리는 문. 다리(LiveWhiteboardSync)가 방의 소식마다 한 걸음씩 옮긴다(stepWhiteboardCopyGate).
 * 방의 그림은 '지금 방에 붙어 있고, 이번에 붙은 뒤로 방의 그림을 받은' 동안에만 사본으로 쓸 수 있다.
 * 끊기면(다시 붙는 중에도) 거두고, 다시 붙어 방의 그림을 다시 받으면 되살린다 — 끊긴 사이 방이 그대로였어도 되살린다
 * (SDK 는 다시 붙을 때마다 방의 그림을 통째로 다시 받고 그것을 알린다).
 * 숨겨 둔 창은 5분 뒤 끊겼다가 돌아오면 다시 붙는데, 다시 받기까지의 1~2초 동안 그 창이 쥔 그림은 숨기 전의 것이다.
 * 그때 닫으면 그 옛 그림으로 모두의 미리보기를 덮게 되므로 그동안에는 내주지 않는다.
 */
export interface WhiteboardCopyGate<P> {
  /** 지금 방에 붙어 있는가(SDK 의 상태가 'connected'). */
  connected: boolean;
  /** 이번에 붙은 뒤로 방의 그림을 받았는가. */
  received: boolean;
  /** 방에서 마지막으로 읽은 그림(한 번도 읽지 못했으면 null). */
  picture: P | null;
}

/** 방에 들어서기 전의 문: 붙지 않았고 받은 것도 없다. */
export function startWhiteboardCopyGate<P>(): WhiteboardCopyGate<P> {
  return { connected: false, received: false, picture: null };
}

export type WhiteboardCopyEvent<P> =
  /** SDK 가 알린 연결 상태. 'connected' 만 붙은 것이다('connecting' · 'reconnecting' · 'disconnected' 는 아니다 — 거절당한 창은 'disconnected' 에 머문다). */
  | { type: 'status'; status: string }
  /** 방의 그림을 통째로 받았다(처음 붙었을 때와 다시 붙을 때마다, 방이 그대로였어도). picture = 그 자리에서 방을 읽은 그림. */
  | { type: 'received'; picture: P }
  /** 방이 바뀌어 다시 읽었다. */
  | { type: 'read'; picture: P };

/** 문을 한 걸음 옮긴다. 달라진 것이 없으면 받은 문을 그대로 돌려준다. */
export function stepWhiteboardCopyGate<P>(gate: WhiteboardCopyGate<P>, event: WhiteboardCopyEvent<P>): WhiteboardCopyGate<P> {
  if (event.type === 'status') {
    const connected = event.status === 'connected';
    // 끊겼거나 새로 붙었다: 어느 쪽이든 방의 그림을 다시 받아야 한다.
    return connected === gate.connected ? gate : { connected, received: false, picture: gate.picture };
  }
  // 붙어 있지 않을 때 온 것은 세지 않는다(SDK 는 붙은 뒤에만 방의 그림을 받는다 — 순서가 어긋나도 문은 닫힌 채다).
  if (event.type === 'received') return gate.connected ? { connected: true, received: true, picture: event.picture } : gate;
  return { ...gate, picture: event.picture };
}

/** 지금 사본으로 써도 되는 방의 그림. 없으면 null(붙기 전 · 끊김 · 다시 붙었지만 아직 못 받음 · 거절당함). */
export function whiteboardCopyPicture<P>(gate: WhiteboardCopyGate<P>): P | null {
  return gate.connected && gate.received ? gate.picture : null;
}

/**
 * 닫을 때 공유 폴더의 사본 파일을 써도 되는가. room = 지금 사본으로 써도 되는 방의 그림(위의 whiteboardCopyPicture, 없으면 null).
 * 방에 붙어 방의 그림을 받은 상태에서만 쓴다 — 방에 붙지 못한 창(정원 초과 · 사용량 소진 · 인터넷 끊김 · 연결 중에 바로 닫기)이
 * 그 창에 올라와 있던 그림(개인 탭 그림이나 끊긴 채 그은 낙서)으로 모두의 미리보기를 덮어쓰지 않게,
 * 숨었다 돌아온 창이 숨기 전의 그림으로 덮어쓰지 않게.
 * 빈 판은 쓰지 않는다(사본은 '전체 삭제' 실수 뒤에 남는 마지막 모습이기도 하다). 레이어가 하나도 없는 그림도 쓰지 않는다
 * (읽는 쪽은 레이어마다 획을 그리므로 그런 파일은 빈 판으로 보인다).
 * 개발 실행은 쓰지 않는다: 붙는 방은 시험용 방('-dev')인데 사본 파일은 팀이 같이 보는 진짜 공유 폴더에 있다 — 시험 그림으로 팀의 미리보기를
 * 덮으면 안 된다. 미리보기 모드는 가짜 저장소에 쓰므로 그대로 쓴다.
 */
export function canSaveWhiteboardCopy(room: { strokes: readonly unknown[]; layers: readonly unknown[] } | null | undefined, run: WhiteboardLiveRun): boolean {
  if (run.dev && !run.preview) return false;
  return !!room && room.strokes.length > 0 && room.layers.length > 0;
}

// ─── 사무실 2번부터의 보드: 방이 처음 만들어질 때의 그림 ───────

/** 방에 쌓는 획 한 개(src/liveblocks.config.ts 의 LbStroke 와 같은 아홉 칸 — 바꾸지 않는다). points 는 x · y 를 번갈아 적은 숫자 배열. */
export interface WhiteboardRoomStroke {
  id: string;
  points: number[];
  color: string;
  width: number;
  layerId: string;
  tool: 'brush' | 'eraser';
  userId: string;
  userName: string;
  timestamp: number;
}

/** 방의 처음 저장소에 넣을 그림(획 · 레이어 · 레이어 순서). */
export interface WhiteboardRoomSeed {
  strokes: WhiteboardRoomStroke[];
  layers: WhiteboardLayerShape[];
  layerOrder: string[];
}

/** 레이어가 하나도 없을 때 까는 레이어 — 기존 화이트보드의 방이 처음 갖는 것과 같다. */
export const WHITEBOARD_FIRST_LAYER: Readonly<WhiteboardLayerShape> = { id: 'layer-1', name: '레이어 1', visible: true, order: 0 };

const isText = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function seedStroke(value: unknown): WhiteboardRoomStroke | null {
  if (typeof value !== 'object' || value === null) return null;
  const s = value as Record<string, unknown>;
  if (!isText(s.id) || s.id === '' || !Array.isArray(s.points) || !isText(s.color) || !isNumber(s.width) || !isText(s.layerId)
    || (s.tool !== 'brush' && s.tool !== 'eraser') || !isText(s.userId) || !isText(s.userName) || !isNumber(s.timestamp)) return null;
  const points: WhiteboardCursor[] = [];
  for (const point of s.points as unknown[]) {
    const p = point as { x?: unknown; y?: unknown } | null;
    if (!p || !isNumber(p.x) || !isNumber(p.y)) return null;
    points.push({ x: p.x, y: p.y });
  }
  const flat: number[] = [];
  for (const p of thinWhiteboardPoints(points)) flat.push(p.x, p.y);
  return { id: s.id, points: flat, color: s.color, width: s.width, layerId: s.layerId, tool: s.tool, userId: s.userId, userName: s.userName, timestamp: s.timestamp };
}

/**
 * 사무실 2번부터의 보드가 방에 처음 넣을 그림. picture = 그 보드의 파일에 있는 그림(파일이 없으면 null — 빈 판).
 * v1.163.0 까지 2번부터의 보드는 파일에만 그렸다. 그 그림을 잃지 않게 방이 처음 만들어질 때 이것으로 시작한다.
 *
 * 이것은 방의 '처음 저장소'(RoomProvider 의 initialStorage)로만 넘긴다. SDK 는 처음 저장소를 방에 그 칸이 없을 때만 쓴다 —
 * 방이 처음 만들어질 때뿐이다. 방에 이미 그림이 있으면 덮지 않고, 누가 모두 지워 빈 방이 되었어도 파일의 옛 그림으로 되살리지 않는다
 * (그 규칙은 SDK 의 것이다 — tests/officeWhiteboardLive.test.ts 가 설치된 SDK 의 그 줄을 쥐고 있다).
 *
 * 획의 점은 새로 긋는 선을 방에 보낼 때와 같이 줄인다(thinWhiteboardPoints). 모양이 어긋난 획(파일을 손으로 고친 것 등)은 방에 넣을 수 없어 뺀다.
 * 레이어는 같은 id 가 둘이면 앞의 것, 하나도 없으면 첫 레이어를 깐다. 순서는 order 가 작은 것부터(같으면 파일의 차례).
 */
export function whiteboardRoomSeed(picture: { strokes: readonly unknown[]; layers: readonly unknown[] } | null): WhiteboardRoomSeed {
  const strokes: WhiteboardRoomStroke[] = [];
  const strokeIds = new Set<string>();
  for (const value of picture?.strokes ?? []) {
    const stroke = seedStroke(value);
    if (!stroke || strokeIds.has(stroke.id)) continue;
    strokeIds.add(stroke.id);
    strokes.push(stroke);
  }
  const layers: WhiteboardLayerShape[] = [];
  const layerIds = new Set<string>();
  for (const value of picture?.layers ?? []) {
    const l = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
    if (!isText(l.id) || l.id === '' || layerIds.has(l.id) || !isText(l.name) || typeof l.visible !== 'boolean' || !isNumber(l.order)) continue;
    layerIds.add(l.id);
    layers.push({ id: l.id, name: l.name, visible: l.visible, order: l.order });
  }
  if (layers.length === 0) layers.push({ ...WHITEBOARD_FIRST_LAYER });
  return { strokes, layers, layerOrder: layerSequence(layers) };
}

// ─── 연결이 거절된 까닭 ──────────────────────────────────────

/** 서버가 연결을 닫으며 알려 주는 번호(SDK 의 ROOM_CONNECTION_ERROR.code) 중 안내를 따로 하는 것. */
export const WHITEBOARD_CLOSE_ROOM_FULL = 4005;

/** 거절 번호에 맞는 안내. 따로 안내할 까닭이 아니면 null(지금까지의 '연결이 끊겼어요' 문구를 쓴다). */
export function whiteboardRefusalText(code: unknown): string | null {
  return code === WHITEBOARD_CLOSE_ROOM_FULL ? '지금 자리가 다 찼어요. 잠시 뒤 다시 열어 주세요.' : null;
}
