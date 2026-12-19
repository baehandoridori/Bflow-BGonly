/**
 * 고양이 '도트'의 그림 — 32×32 도트를 코드로 찍는다(three 도 DOM 도 없다. 그림 확인용 스크립트도 이 파일을 그대로 읽는다).
 *
 * 한 장은 1칸(32점 = 1칸 — 사무실 도트와 같은 점 크기)이고 발바닥이 30번째 줄, 테두리가 31번째 줄이다(무대의 세워 둔 그림은 아래 끝이 발밑이다).
 * 옆모습은 모두 오른쪽을 본다. 왼쪽은 catArt.ts 가 좌우를 뒤집어 만든다.
 *
 * 그리는 차례(한솔 2026-12-19 '더 고퀄로'):
 *  1. 부분마다 앞뒤 층을 정해 칠한다(꼬리 → 먼 다리 → 몸 → 가까운 다리 → 머리 → 앞에 오는 꼬리 · 든 발).
 *  2. 다듬기(finish): 앞 층이 위나 옆에서 덮는 뒤 층의 점은 그늘 색(겹친 곳의 선), 몸의 아랫면은 그늘, 윗면은 빛.
 *  3. 바깥 테두리: 윗면 · 옆면은 맞닿은 털색을 따라 짙게(부드러운 테두리), 아랫면은 짙은 밤색. 바닥 줄은 늘 짙게.
 *  (수염은 32점에서 떠다니는 점처럼 보여 그리지 않는다.)
 * 색은 모두 번호로 칠하고 털색(catPaint)이 번호를 색으로 바꾼다 — 그늘 · 빛 · 테두리도 털색에서 섞어 만든다.
 */

export const CAT_SIZE = 32;

/** 색 번호. 0 은 빈칸. */
const K = 1, O = 2, L = 3, D = 4, W = 5, S = 6, P = 7, E = 8, H = 9, B = 10, T = 11, F = 12, G = 13, N = 14;
/** 다듬기가 쓰는 색: 털 그늘 · 털 빛 · 줄무늬 그늘 · 털 윗면 테두리 · 흰 털 윗면 테두리 · 눈동자 아래 빛 · 귀 속 그늘 · 둥근 모서리. */
const Q = 15, R = 16, Y = 17, KO = 18, KW = 19, I = 20, V = 21, A = 22;

/** 색 번호 → RGB. 크림빛 주황 줄무늬 고양이, 흰 양말, 분홍 코와 귀 속. */
const PALETTE: Record<number, number> = {
  [K]: 0x4a2c20, // 테두리(짙은 밤색 — 검정보다 부드럽다)
  [O]: 0xf2a65a, // 주황 털
  [L]: 0xf9c98e, // 밝은 털(배 · 볼)
  [D]: 0xd57a3c, // 줄무늬
  [W]: 0xfff4e6, // 흰 털
  [S]: 0xe6d0bc, // 흰 털의 그늘
  [P]: 0xf59ab0, // 코 · 귀 속
  [E]: 0x2a1c14, // 눈동자
  [H]: 0xffffff, // 눈의 반짝임
  [B]: 0xff9aa0, // 볼의 발그레
  [T]: 0xff6f86, // 혀 · 입 속
  [F]: 0xd98c4c, // 먼 쪽 다리(조금 어둡게)
  [G]: 0xd8c2ad, // 먼 쪽 양말
  [N]: 0xc0603a, // 꼬리 끝 고리(줄무늬보다 짙게)
  [Q]: 0xd47b4b, // 털 그늘(겹친 곳 · 아랫면 — 붉은 쪽으로 조금 돌린다)
  [R]: 0xfdc47a, // 털 빛(윗면 — 노란 쪽으로 조금 돌린다)
  [Y]: 0xb35a2e, // 줄무늬 그늘
  [KO]: 0x9a522c, // 털 윗면의 테두리
  [KW]: 0xa08470, // 흰 털 윗면의 테두리
  [I]: 0x9a6430, // 눈동자 아래의 호박빛
  [V]: 0xd9768e, // 귀 속 그늘
  [A]: 0xc77d48, // 둥근 모서리(털과 테두리 사이)
};

const CHARS: Record<string, number> = { '.': 0, K, O, L, D, W, S, P, E, H, B, T, F, G, N, V };

/** 앞뒤 층. 큰 수가 앞이다(같은 층끼리는 그늘이 지지 않는다). */
const BACK = 1, FAR = 2, BODY = 3, NEAR = 4, HEAD = 5, FRONT = 6;

/** 앞 층에 덮인 점의 그늘 색. */
const SHADE: Partial<Record<number, number>> = { [O]: Q, [R]: O, [L]: O, [D]: Y, [N]: Y, [W]: S };
/** 윗면 테두리를 털색으로 두를 점들. */
const FURRY = new Set([O, L, D, F, N, Q, R, Y, A]);
const WHITE = new Set([W, S, G]);

/** 한 장의 도트 그림판(색 번호와 앞뒤 층). */
class Pix {
  readonly a = new Uint8Array(CAT_SIZE * CAT_SIZE);
  /** 점마다 칠한 층(0 은 빈칸). */
  readonly z = new Uint8Array(CAT_SIZE * CAT_SIZE);
  /** 지금 칠하는 층. */
  depth = BODY;

  at(depth: number): void { this.depth = depth; }

  set(x: number, y: number, c: number): void {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= CAT_SIZE || y >= CAT_SIZE) return;
    this.a[y * CAT_SIZE + x] = c;
    this.z[y * CAT_SIZE + x] = this.depth;
  }

  get(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= CAT_SIZE || y >= CAT_SIZE) return 0;
    return this.a[y * CAT_SIZE + x];
  }

  /** 이미 칠한 칸에만 칠한다(무늬 · 그늘). 층은 그대로 둔다. */
  over(x: number, y: number, c: number): void {
    x = Math.round(x); y = Math.round(y);
    if (this.get(x, y)) this.a[y * CAT_SIZE + x] = c;
  }

  rect(x0: number, y0: number, x1: number, y1: number, c: number): void {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, c);
  }

  /** 둥근 덩어리. 가운데(cx, cy)는 칸의 경계 좌표(15.5 면 15번 칸의 가운데). round 가 크면 네모에 가깝다. */
  oval(cx: number, cy: number, rx: number, ry: number, c: number, round = 2): void {
    for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) {
      for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
        const u = Math.abs((x + 0.5 - cx) / rx), v = Math.abs((y + 0.5 - cy) / ry);
        if (u ** round + v ** round <= 1) this.set(x, y, c);
      }
    }
  }

  /** 굵기가 있는 선(꼬리 · 다리). 점 사이를 촘촘히 찍는다. */
  line(x0: number, y0: number, x1: number, y1: number, c: number, width = 1): void {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 3));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      if (width <= 1) this.set(Math.floor(x), Math.floor(y), c);
      else this.oval(x, y, width / 2, width / 2, c);
    }
  }

  /** 여러 점을 잇는 굵은 선. 끝으로 갈수록 색을 바꿀 수 있다(꼬리 줄무늬). */
  path(points: Array<[number, number]>, width: number, colorAt: (t: number) => number): void {
    let total = 0;
    for (let i = 1; i < points.length; i++) total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    let run = 0;
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1], [x1, y1] = points[i];
      const length = Math.hypot(x1 - x0, y1 - y0), steps = Math.max(1, Math.ceil(length * 4));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
        const w = width * (1 - 0.25 * ((run + length * t) / Math.max(total, 1e-6)));
        this.oval(x, y, w / 2, w / 2, colorAt((run + length * t) / Math.max(total, 1e-6)));
      }
      run += length;
    }
  }

  /** 글자 그림을 찍는다('.' 은 건너뛴다). */
  art(lines: readonly string[], x0: number, y0: number, flip = false): void {
    lines.forEach((line, y) => {
      for (let i = 0; i < line.length; i++) {
        const c = CHARS[line[i]];
        if (c) this.set(flip ? x0 + line.length - 1 - i : x0 + i, y0 + y, c);
      }
    });
  }

  /**
   * 다듬기 — 그늘 · 빛 → 테두리 → 바닥 줄. 칠한 그림을 한 번 떠 두고(a0 · z0) 그것만 보고 정한다
   * (앞에서 바꾼 점이 뒤의 판단을 흔들지 않게).
   */
  finish(): void {
    const n = CAT_SIZE, a0 = this.a.slice(), z0 = this.z.slice();
    const idx = (x: number, y: number) => (x < 0 || y < 0 || x >= n || y >= n ? -1 : y * n + x);
    const filled = (i: number) => i >= 0 && a0[i] !== 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, c = a0[i];
      if (!c) continue;
      const up = idx(x, y - 1), down = idx(x, y + 1), left = idx(x - 1, y), right = idx(x + 1, y);
      const ahead = (j: number) => j >= 0 && z0[j] > z0[i];
      // 흰 가슴 위에 흰 턱이 얹힌 곳은 그늘을 넣지 않는다(가로줄이 목걸이처럼 보인다). 옆에서 덮인 흰 털은 그대로 그늘.
      const covered = ahead(left) || ahead(right) || (ahead(up) && !(c === W && WHITE.has(a0[up])));
      if (covered) { this.a[i] = SHADE[c] ?? c; continue; }
      // 아랫면 그늘: 바로 아래가 비었으면 그늘. 몸통 · 머리는 두 줄(둥근 덩어리처럼).
      const down2 = idx(x, y + 2), mass = z0[i] === BODY || z0[i] === HEAD;
      if ((c === O || c === D) && (!filled(down) || (mass && !filled(down2) && down2 >= 0))) { this.a[i] = c === O ? Q : Y; continue; }
      if (c === O && !filled(up)) {
        // 윗면의 빛. 위와 옆이 함께 빈 모서리는 테두리 쪽으로 한 단 눌러 둥글게 보이게 한다.
        this.a[i] = mass && (!filled(left) || !filled(right)) ? A : R;
      }
    }
    // 바깥 테두리(상하좌우로 맞닿은 빈칸). 평평한 윗면(바로 아래만 그림)은 맞닿은 털의 색을 따라 짙게,
    // 비탈 · 옆 · 아랫면은 짙은 밤색 — 윤곽이 흐려지지 않게.
    const marks: Array<[number, number]> = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (this.get(x, y)) continue;
      const side = this.get(x - 1, y) || this.get(x + 1, y), above = this.get(x, y - 1), below = this.get(x, y + 1);
      if (!(side || above || below)) continue;
      const top = below && !side && !above;
      marks.push([y * n + x, top && FURRY.has(below) ? KO : top && WHITE.has(below) ? KW : K]);
    }
    for (const [i, c] of marks) this.a[i] = c;
    // 땅에 닿은 줄은 짙은 테두리 한 줄만 남긴다.
    for (let x = 0; x < n; x++) if (this.get(x, 31)) this.a[31 * n + x] = K;
  }
}

// ─── 머리 ────────────────────────────────────────────────────────────────────────────────────────
// 13×11. 눈 자리는 비워 두고(eyes 가 그린다) 코 · 입 · 볼은 여기 있다. 이마에는 줄무늬 고양이의 'M'.

const HEAD_FRONT = [
  '.O.........O.',
  '.OO.......OO.',
  '.OPOODDDOOPO.',
  'OOPVOODOOVPOO',
  'OOOOOOOOOOOOO',
  'DOOOOOOOOOOOD',
  'OOOOOOOOOOOOO',
  'DOOOOWPWOOOOD',
  'OBBOWKWKWOBBO',
  'OLLWWWWWWWLLO',
  '.OLLWWWWWLLO.',
];

/** 3/4 오른쪽(걷는 옆모습의 머리) — 얼굴이 오른쪽으로 조금 돌아 있다. */
const HEAD_TURN = [
  '..O.......O..',
  '..OO.....OO..',
  '..OPODDDOOPO.',
  '.OOVOODOOVPOO',
  'OOOOOOOOOOOOO',
  'OOOOOOOOOOOOO',
  'DOOOOOOOOOOOO',
  'OOOOOOOWPWOOO',
  'DOOOOBWKWKWBO',
  '.OOOLLWWWWWLO',
  '..OOOLLWWWL..',
];

/** 뒤통수. */
const HEAD_BACK = [
  '.O.........O.',
  '.OO.......OO.',
  '.ODOODDDOODO.',
  'OODDOODOODDOO',
  'OOOOODDDOOOOO',
  'DOOOOODOOOOOD',
  'OOOOOOOOOOOOO',
  'DOOOODDDOOOOD',
  'OOOOOODOOOOOO',
  '.OOOOOOOOOOO.',
  '...OOOOOOO...',
];

export type CatEyes = 'open' | 'blink' | 'happy' | 'wide' | 'focus' | 'sleep';
export type CatMouth = 'closed' | 'open' | 'tongue' | 'yawn' | 'munch';

/** 눈 하나(왼쪽 위 칸 x, y). 반짝임은 늘 왼쪽 위, 눈동자 아래쪽에는 호박빛이 비친다. */
function eye(p: Pix, x: number, y: number, kind: CatEyes): void {
  switch (kind) {
    case 'open':
      p.rect(x, y, x + 1, y + 2, E); p.set(x, y, H); p.set(x + 1, y + 2, I);
      break;
    case 'wide':
      p.rect(x, y - 1, x + 1, y + 2, E); p.set(x, y - 1, H); p.set(x + 1, y, H); p.set(x, y + 2, I); p.set(x + 1, y + 2, I);
      break;
    case 'focus':
      p.rect(x, y + 1, x + 1, y + 2, E); p.set(x, y + 1, H); p.set(x + 1, y + 2, I); p.rect(x - 1, y, x + 2, y, D);
      break;
    case 'blink':
      p.rect(x, y + 2, x + 1, y + 2, E); p.set(x - 1, y + 2, Q); p.set(x + 2, y + 2, Q);
      break;
    case 'happy':
      p.set(x - 1, y + 2, E); p.set(x, y + 1, E); p.set(x + 1, y + 1, E); p.set(x + 2, y + 2, E);
      break;
    case 'sleep':
      p.set(x - 1, y + 1, E); p.set(x, y + 2, E); p.set(x + 1, y + 2, E); p.set(x + 2, y + 1, E);
      break;
  }
}

function mouth(p: Pix, x: number, y: number, kind: CatMouth): void {
  // x, y 는 코 바로 아래 가운데 칸.
  switch (kind) {
    case 'closed': break;
    case 'open':
      p.set(x, y, T); p.set(x - 1, y, K); p.set(x + 1, y, K); p.set(x, y + 1, K);
      break;
    case 'tongue':
      p.set(x, y, T); p.set(x, y + 1, T); p.set(x - 1, y, K); p.set(x + 1, y, K);
      break;
    case 'yawn':
      p.rect(x - 1, y, x + 1, y + 1, T); p.set(x - 1, y - 1, W); p.set(x + 1, y - 1, W);
      p.set(x - 2, y, K); p.set(x + 2, y, K); p.set(x - 1, y + 2, K); p.set(x, y + 2, K); p.set(x + 1, y + 2, K);
      break;
    case 'munch':
      p.set(x, y, K); p.set(x - 1, y + 1, K); p.set(x + 1, y + 1, K);
      break;
  }
}

/** 머리를 (x, y) 왼쪽 위에 그린다(머리 층). */
function head(p: Pix, x: number, y: number, view: 'front' | 'turn' | 'back', eyes: CatEyes = 'open', mouthKind: CatMouth = 'closed', flat = false): void {
  const before = p.depth;
  p.at(HEAD);
  const lines = view === 'front' ? HEAD_FRONT : view === 'turn' ? HEAD_TURN : HEAD_BACK;
  p.art(flat ? lines.map((l, i) => (i === 0 ? '.............' : l)) : lines, x, y);
  if (view === 'front') {
    // 볼 털이 양옆으로 삐죽.
    p.set(x - 1, y + 8, O); p.set(x + 13, y + 8, O);
    eye(p, x + 2, y + 5, eyes); eye(p, x + 9, y + 5, eyes);
    mouth(p, x + 6, y + 8, mouthKind);
  } else if (view === 'turn') {
    p.set(x + 13, y + 8, O);
    eye(p, x + 3, y + 5, eyes); eye(p, x + 9, y + 5, eyes);
    mouth(p, x + 8, y + 8, mouthKind);
  }
  p.at(before);
}

// ─── 꼬리 ────────────────────────────────────────────────────────────────────────────────────────

const tailInk = (t: number): number => (t > 0.86 ? N : (t > 0.55 && t < 0.66) || (t > 0.28 && t < 0.38) ? D : O);

/** 몸 뒤의 꼬리. */
function tail(p: Pix, points: Array<[number, number]>, width = 2.2): void {
  p.at(BACK);
  p.path(points, width, tailInk);
}

/** 몸 위를 지나는 꼬리 — 같은 주황이라 묻히므로 둘레에 짙은 선을 먼저 두른다(선은 몸 층, 꼬리는 앞 층). */
function tailOver(p: Pix, points: Array<[number, number]>, width = 2.2, light = false): void {
  p.at(BODY);
  p.path(points, width + 1.6, () => K);
  p.at(FRONT);
  p.path(points, width, light ? (t) => (t > 0.86 ? N : (t > 0.55 && t < 0.66) || (t > 0.28 && t < 0.38) ? D : L) : tailInk);
}

// ─── 앉은 앞모습 ──────────────────────────────────────────────────────────────────────────────────

/** 앉은 몸(앞에서). headY 로 머리 높이, tailTip 으로 꼬리 끝(살랑). */
function sitFront(p: Pix, opts: { eyes?: CatEyes; mouth?: CatMouth; tailTip?: [number, number]; headDx?: number; headDy?: number; paw?: 'none' | 'lick' | 'wash' | 'wave' } = {}): void {
  const tip = opts.tailTip ?? [27, 22];
  // 꼬리: 오른쪽 엉덩이에서 땅을 따라 나와 위로 말린다.
  tail(p, [[20, 29.5], [24, 29.6], [26.6, 28.4], [27.6, 26], tip]);
  // 뒷다리(엉덩이) · 몸 · 가슴.
  p.at(BODY);
  p.oval(10.5, 27.2, 3.4, 3.6, O);
  p.oval(20.5, 27.2, 3.4, 3.6, O);
  p.oval(15.5, 25, 6.2, 6.5, O);
  // 엉덩이 줄무늬.
  p.over(8, 26, D); p.over(8, 27, D); p.over(9, 25, D);
  p.over(22, 26, D); p.over(22, 27, D); p.over(21, 25, D);
  // 뒷발(발가락 사이 한 점).
  p.rect(7, 30, 10, 30, W); p.rect(21, 30, 24, 30, W); p.set(8, 30, S); p.set(23, 30, S);
  // 가슴 흰 털 — 아래 끝이 털 뭉치처럼 들쭉날쭉.
  p.oval(15.5, 23, 3.2, 4, W);
  p.set(13, 26, W); p.set(18, 26, W); p.set(14, 27, W); p.set(17, 27, W);
  // 앞다리(흰 양말) — 가운데 틈은 몸 층이라 다리 옆에 그늘이 진다.
  const paw = opts.paw ?? 'none';
  p.at(NEAR);
  p.rect(12, 26, 14, 30, W); p.rect(17, 26, 19, 30, W);
  p.set(13, 30, S); p.set(18, 30, S);
  p.at(BODY);
  p.rect(15, 27, 16, 30, L);
  if (paw !== 'none') {
    // 오른쪽(화면) 앞발을 든다: 다리 자리는 엉덩이 털로 덮고 위로 올린 앞발을 그린다.
    p.rect(17, 26, 19, 30, O); p.oval(18, 28.5, 2, 2.5, O);
    p.rect(15, 27, 16, 30, L);
    p.at(FRONT);
    const to: [number, number] = paw === 'lick' ? [17.5, 18.5] : paw === 'wash' ? [19.5, 15.5] : [21.5, 17];
    p.line(18.5, 25, to[0], to[1], W, 3);
    p.rect(Math.floor(to[0]) - 1, Math.floor(to[1]) - 1, Math.floor(to[0]) + 1, Math.floor(to[1]), W);
    p.set(Math.floor(to[0]) - 1, Math.floor(to[1]) + 1, P);
  }
  head(p, 9 + (opts.headDx ?? 0), 9 + (opts.headDy ?? 0), 'front', opts.eyes, opts.mouth);
  if (paw !== 'none') {
    p.at(FRONT);
    const to: [number, number] = paw === 'lick' ? [17.5, 18.5] : paw === 'wash' ? [19.5, 15.5] : [21.5, 17];
    p.rect(Math.floor(to[0]) - 1, Math.floor(to[1]) - 1, Math.floor(to[0]) + 1, Math.floor(to[1]), W);
    p.set(Math.floor(to[0]), Math.floor(to[1]), S);
  }
}

/** 앉은 뒷모습(벽의 점을 올려다볼 때). */
function sitBack(p: Pix, tipX: number, headDy = 0): void {
  tail(p, [[11, 29.5], [7, 29.6], [4.6, 28.4], [3.6, 26], [tipX, 22.5]]);
  p.at(BODY);
  p.oval(10.5, 27.2, 3.4, 3.6, O);
  p.oval(20.5, 27.2, 3.4, 3.6, O);
  p.oval(15.5, 25, 6.2, 6.5, O);
  for (const y of [22, 25, 28]) { p.over(14, y, D); p.over(15, y, D); p.over(16, y, D); p.over(15, y + 1, D); }
  p.over(10, 25, D); p.over(9, 26, D); p.over(21, 25, D); p.over(22, 26, D);
  p.rect(7, 30, 10, 30, W); p.rect(21, 30, 24, 30, W);
  head(p, 9, 9 + headDy, 'back');
}

// ─── 걷는 앞모습 · 뒷모습 ─────────────────────────────────────────────────────────────────────────

function walkFront(p: Pix, f: number): void {
  const lift = [0, 1, 0, 1][f], left = f === 1, right = f === 3, bob = (f === 1 || f === 3) ? -1 : 0;
  // 꼬리가 등 뒤로 솟아 있다(살랑).
  const sway = [0, 1, 0, -1][f];
  tail(p, [[20, 25 + bob], [23, 23 + bob], [24.5 + sway, 19.5 + bob], [23.6 + sway * 1.5, 16.5 + bob]]);
  // 뒷다리(멀리, 몸 옆으로 조금).
  p.at(FAR);
  p.rect(9, 25 + bob, 10, right ? 29 : 30, F); p.rect(21, 25 + bob, 22, left ? 29 : 30, F);
  p.rect(9, right ? 29 : 30, 10, right ? 29 : 30, G); p.rect(21, left ? 29 : 30, 22, left ? 29 : 30, G);
  // 몸.
  p.at(BODY);
  p.oval(15.5, 24.5 + bob, 6, 4.6, O);
  p.oval(15.5, 23.5 + bob, 3, 3, W);
  // 앞다리(번갈아 든다).
  const lf = left ? 30 - lift : 30, rf = right ? 30 - lift : 30;
  p.at(NEAR);
  p.rect(12, 25 + bob, 14, lf, W); p.rect(17, 25 + bob, 19, rf, W);
  p.set(13, lf, S); p.set(18, rf, S);
  p.at(BODY);
  p.rect(15, 27 + bob, 16, 29 + bob, S);
  head(p, 9, 12 + bob, 'front');
}

function walkBack(p: Pix, f: number): void {
  const left = f === 1, right = f === 3, bob = (f === 1 || f === 3) ? -1 : 0, sway = [0, 1, 0, -1][f];
  p.at(BODY);
  p.oval(15.5, 24.5 + bob, 6.2, 4.8, O);
  // 뒷다리 · 발바닥.
  const lf = left ? 29 : 30, rf = right ? 29 : 30;
  p.at(NEAR);
  p.rect(11, 26 + bob, 13, lf, O); p.rect(18, 26 + bob, 20, rf, O);
  p.rect(11, lf, 13, lf, W); p.rect(18, rf, 20, rf, W);
  p.set(12, lf, P); p.set(19, rf, P);
  for (const y of [21, 24]) { p.over(14, y + bob, D); p.over(15, y + bob, D); p.over(16, y + bob, D); }
  head(p, 9, 11 + bob, 'back');
  // 꼬리는 엉덩이에서 위로 선다(머리보다 앞 — 끝이 살짝 말린다).
  tailOver(p, [[15.5, 25 + bob], [16 + sway, 21 + bob], [17.5 + sway * 2, 17 + bob], [19.5 + sway * 2, 15.5 + bob]], 2.2, true);
}

// ─── 옆모습(오른쪽을 본다) ─────────────────────────────────────────────────────────────────────────

interface LegPose { x: number; dx: number; lift: number; far: boolean }

/** 다리 하나: 엉덩이(x, hipY)에서 발(x + dx, 30 - lift)까지. 2칸 굵기, 아래 두 줄은 양말. 층은 먼 다리 · 가까운 다리. */
function leg(p: Pix, hipY: number, leg: LegPose, footY = 30): void {
  p.at(leg.far ? FAR : NEAR);
  const fur = leg.far ? F : O, sock = leg.far ? G : W;
  const bottom = footY - leg.lift;
  const knee = Math.round((hipY + bottom) / 2);
  p.rect(leg.x, hipY, leg.x + 1, knee, fur);
  p.rect(leg.x + leg.dx, knee, leg.x + leg.dx + 1, bottom, fur);
  p.rect(leg.x + leg.dx, bottom - 1, leg.x + leg.dx + 1, bottom, sock);
  if (!leg.far) p.set(leg.x + leg.dx + 2, bottom, sock); // 발끝
}

/** 서 있는 옆몸(몸 층). bob 은 몸 전체의 위아래(-1 이 위). */
function sideBody(p: Pix, bob: number, opts: { long?: number; low?: number; arch?: number } = {}): void {
  p.at(BODY);
  const long = opts.long ?? 0, low = opts.low ?? 0, arch = opts.arch ?? 0;
  const cy = 23.5 + bob + low;
  p.oval(14, cy - arch * 0.5, 8 + long, 4 - low * 0.25 + arch * 0.3, O);
  p.oval(9 - long * 0.5, cy - 0.2 - arch, 4, 3.8, O); // 엉덩이
  // 배(밝게) · 가슴(희게 — 앞으로 털 뭉치가 삐죽).
  for (let x = 8 - long; x <= 19 + long; x++) p.over(x, Math.round(cy + 3.4 - low * 0.25), L);
  p.oval(20.5 + long * 0.6, cy + 0.6, 2.6, 3.2, W);
  p.over(Math.round(22.5 + long * 0.6), Math.round(cy + 2), W);
  // 등 줄무늬.
  for (const sx of [8, 11, 14, 17]) {
    const top = Math.round(cy - 4 - arch * 0.6);
    for (let y = top; y <= top + 2; y++) p.over(sx - long + (sx > 12 ? long * 2 : 0), y, D);
  }
}

function sideWalk(p: Pix, f: number): void {
  const bob = [0, -1, 0, -1][f];
  const a = [1, 0, -1, 0][f], b = -a;
  const liftA = f === 1 ? 1 : 0, liftB = f === 3 ? 1 : 0;
  const sway = [0, 1, 0, -1][f];
  tail(p, [[7, 21 + bob], [4.5, 19 + bob], [3.2 + sway * 0.4, 15.5 + bob], [4.6 + sway, 12.5 + bob]]);
  const hip = 26 + bob;
  leg(p, hip, { x: 17, dx: b, lift: liftB, far: true });
  leg(p, hip, { x: 10, dx: a, lift: liftA, far: true });
  sideBody(p, bob);
  leg(p, hip, { x: 19, dx: a, lift: liftA, far: false });
  leg(p, hip, { x: 7, dx: b, lift: liftB, far: false });
  head(p, 18, 12 + bob, 'turn');
}

function sideRun(p: Pix, f: number): void {
  const reach = f === 0 || f === 2;
  const bob = reach ? 0 : -2;
  tail(p, [[6, 22 + bob], [3, 20.5 + bob], [1.2, 19 + bob + (f % 2 ? -1 : 1)]], 2.2);
  if (reach) {
    // 쭉 뻗은 장: 앞발은 앞으로, 뒷발은 뒤로.
    const far = f === 2 ? 1 : 0;
    p.at(FAR);
    p.line(18, 25, 24 - far, 29, F, 2); p.line(9, 25, 4 + far, 29, F, 2);
    sideBody(p, 0, { long: 1.5 });
    p.at(NEAR);
    p.line(19, 25, 25 + far, 29.5, O, 2.2); p.line(8, 25, 3 - far, 29, O, 2.2);
    p.rect(25 + far, 29, 27 + far, 30, W); p.rect(1 - far, 28, 3 - far, 29, W);
    head(p, 19, 13, 'turn', 'focus');
  } else {
    // 모은 장: 네 발이 배 밑으로 모이고 등이 둥글다(공중).
    const hip = 24 + bob;
    p.at(FAR);
    p.line(18, hip, 15.5, 27.5, F, 2); p.line(10, hip, 13, 27.5, F, 2);
    sideBody(p, bob, { arch: 1.5, long: -1 });
    p.at(NEAR);
    p.line(19, hip, 17, 28, O, 2.2); p.line(9, hip, 11, 28, O, 2.2);
    p.rect(16, 27, 18, 28, W); p.rect(10, 27, 12, 28, W);
    head(p, 18, 11 + bob, 'turn', 'focus');
  }
}

/** 낮게 웅크려 살금살금. f 0/1 은 앞발을 번갈아 내민다. */
function sideStalk(p: Pix, f: number, eyes: CatEyes = 'focus'): void {
  const flick = f ? -1 : 0;
  tail(p, [[6, 26], [3, 27], [1, 26.5 + flick], [0.6, 25 + flick]], 2);
  const hip = 28;
  p.at(FAR);
  p.rect(10, hip, 11, 30, F); p.rect(17 + f, hip, 18 + f, 30, F);
  sideBody(p, 0, { low: 3, long: 0.5 });
  p.at(NEAR);
  p.rect(7, hip, 8, 30, O); p.rect(7, 29, 9, 30, W);
  p.rect(20 - f, hip, 21 - f, 30, O); p.rect(20 - f, 29, 22 - f, 30, W);
  head(p, 19, 16, 'turn', eyes, 'closed', true);
}

/** 엉덩이 씰룩(덮치기 직전). f 0/1 로 엉덩이가 한 칸 오간다. */
function sideWiggle(p: Pix, f: number): void {
  const s = f ? 1 : -1;
  tail(p, [[6 + s, 24], [3 + s, 23], [1 + s * 2, 21], [1.5 + s * 2, 18.5]], 2);
  p.at(FAR);
  p.rect(9 + s, 26, 10 + s, 30, F); p.rect(18, 28, 19, 30, F);
  p.at(BODY);
  p.oval(14, 26.5, 8, 2.8, O);
  p.oval(9 + s, 24.5, 4.2, 3.8, O);
  for (let x = 8; x <= 19; x++) p.over(x, 29, L);
  p.oval(20.5, 27, 2.6, 2.6, W);
  for (const sx of [8, 11]) for (let y = 21; y <= 22; y++) p.over(sx + s, y, D);
  p.at(NEAR);
  p.rect(7 + s, 26, 8 + s, 30, O); p.rect(7 + s, 29, 9 + s, 30, W);
  p.rect(21, 28, 22, 30, O); p.rect(21, 29, 23, 30, W);
  head(p, 19, 16, 'turn', 'wide', 'closed', true);
}

/** 덮치기: 0 뛰어오름, 1 공중(쭉), 2 착지하며 앞발로 꾹. */
function sidePounce(p: Pix, f: number): void {
  if (f === 0) {
    tail(p, [[7, 25], [4, 27], [2, 29]], 2);
    p.at(FAR);
    p.line(8, 26, 6, 30, F, 2); p.line(9, 26, 8, 30, O, 2.2); p.rect(6, 29, 9, 30, W);
    p.at(BODY);
    for (let i = 0; i <= 6; i++) p.oval(9 + i * 1.8, 25 - i * 1.2, 3.6, 3.4, O);
    for (let i = 2; i <= 6; i++) p.over(9 + i * 1.8, Math.round(28 - i * 1.2), L);
    p.at(NEAR);
    p.line(21, 19, 26, 15, O, 2.2); p.rect(25, 13, 27, 15, W);
    p.oval(22, 20.5, 2.4, 2.6, W);
    head(p, 18, 6, 'turn', 'wide', 'open');
  } else if (f === 1) {
    tail(p, [[5, 20], [2, 19], [0.5, 17.5]], 2);
    p.at(FAR);
    p.line(7, 22, 2, 24, F, 2); p.line(8, 22, 3, 25, O, 2.2); p.rect(1, 24, 3, 25, W);
    p.at(BODY);
    p.oval(14, 20.5, 9.5, 3.6, O);
    for (let x = 7; x <= 21; x++) p.over(x, 24, L);
    for (const sx of [9, 12, 15, 18]) for (let y = 17; y <= 18; y++) p.over(sx, y, D);
    p.at(NEAR);
    p.line(22, 21, 28, 21, O, 2.2); p.rect(27, 20, 29, 22, W); p.set(29, 22, P);
    p.oval(21.5, 21.5, 2.4, 2.2, W);
    head(p, 18, 11, 'turn', 'wide', 'open');
  } else {
    tail(p, [[6, 25], [3, 23], [2, 20], [3, 18]], 2);
    p.at(FAR);
    p.rect(9, 27, 10, 30, F);
    p.at(BODY);
    p.oval(13.5, 26.5, 7.5, 3.2, O);
    p.oval(8.5, 24.5, 4, 3.6, O);
    for (let x = 8; x <= 19; x++) p.over(x, 29, L);
    p.at(NEAR);
    p.rect(6, 27, 7, 30, O); p.rect(6, 29, 8, 30, W);
    p.rect(20, 27, 26, 28, O); p.rect(23, 28, 27, 30, W); p.set(27, 30, S);
    head(p, 18, 17, 'turn', 'happy', 'closed', true);
  }
}

/** 옆으로 앉기(앞발 내림 · 들어 올림 · 탁!). */
function sideSit(p: Pix, paw: 'down' | 'up' | 'slap', eyes: CatEyes = 'open'): void {
  tail(p, [[9, 29.5], [5, 29.6], [2.6, 28.6], [2, 27]], 2.2);
  p.at(BODY);
  p.oval(11, 26.5, 5.2, 4, O);
  p.oval(13.5, 23.5, 5, 6.5, O);
  for (const [x, y] of [[8, 24], [8, 25], [9, 23], [11, 20], [11, 21]] as Array<[number, number]>) p.over(x, y, D);
  p.oval(16.5, 23, 2.6, 4, W);
  // 뒷발.
  p.rect(6, 30, 11, 30, W); p.set(8, 30, S);
  // 먼 앞다리는 늘 바닥에.
  p.at(NEAR);
  p.rect(14, 26, 15, 30, F); p.rect(14, 29, 15, 30, G);
  if (paw === 'down') {
    p.rect(16, 25, 17, 30, W); p.set(18, 30, W);
  } else if (paw === 'up') {
    p.at(FRONT);
    p.line(17, 25, 21, 19, W, 2.2); p.rect(20, 17, 22, 19, W); p.set(22, 19, P);
  } else {
    p.at(FRONT);
    p.line(17, 25, 22, 28, W, 2.2); p.rect(21, 28, 24, 30, W); p.set(24, 30, S);
  }
  head(p, 11, 10, 'turn', eyes);
}

/** 기지개(앞으로 쭉 · 엉덩이 들기 · 하품). */
function sideStretch(p: Pix, f: number): void {
  if (f === 0) {
    tail(p, [[8, 18], [6, 14], [6.5, 10.5], [8.5, 8.5]], 2);
    p.at(FAR);
    p.rect(7, 22, 8, 30, F); p.rect(9, 22, 10, 30, O); p.rect(7, 29, 11, 30, W);
    p.at(BODY);
    for (let i = 0; i <= 5; i++) p.oval(10 + i * 2, 20 + i * 1.3, 3.6, 3.3, O);
    for (const sx of [10, 13]) for (let y = 17; y <= 18; y++) p.over(sx, y, D);
    p.at(NEAR);
    p.rect(18, 28, 27, 29, O); p.rect(25, 28, 28, 30, W);
    p.at(FAR);
    p.rect(18, 30, 24, 30, F); p.rect(23, 30, 26, 30, G);
    head(p, 17, 16, 'turn', 'blink', 'open', true);
  } else {
    // 뒷다리 쭉(엉덩이는 내리고 앞을 든다).
    tail(p, [[6, 23], [3, 22], [1.5, 20], [2, 17.5]], 2);
    p.at(FAR);
    p.line(7, 26, 2, 30, O, 2.2); p.rect(0, 29, 3, 30, W);
    sideBody(p, -1, { arch: -0.5 });
    p.at(NEAR);
    p.rect(18, 25, 19, 30, O); p.rect(18, 29, 20, 30, W);
    p.at(FAR);
    p.rect(16, 25, 17, 30, F);
    head(p, 18, 11, 'turn', 'blink', 'closed');
  }
}

/** 벽의 점을 향해 껑충(옆 · 뒤). */
function reachSide(p: Pix): void {
  tail(p, [[11, 27], [8, 29], [5, 30]], 2);
  p.at(FAR);
  p.rect(12, 26, 13, 30, F); p.rect(14, 26, 15, 30, O); p.rect(12, 29, 16, 30, W);
  p.at(BODY);
  for (let i = 0; i <= 5; i++) p.oval(14.5 + i * 0.6, 25 - i * 2, 3.6, 3.2, O);
  for (let y = 15; y <= 24; y += 3) p.over(13, y, D);
  p.oval(19, 19, 2.2, 3, W);
  p.at(NEAR);
  p.line(19, 17, 24, 9, O, 2.2); p.rect(23, 7, 25, 9, W); p.set(25, 9, P);
  head(p, 13, 5, 'turn', 'wide', 'open');
}

function reachBack(p: Pix): void {
  tail(p, [[15.5, 27], [15.5, 30], [13, 31]], 2);
  p.at(BODY);
  p.oval(15.5, 22, 5.5, 7.5, O);
  p.at(NEAR);
  p.rect(11, 26, 13, 30, O); p.rect(18, 26, 20, 30, O); p.rect(11, 30, 13, 30, W); p.rect(18, 30, 20, 30, W);
  for (const y of [18, 21, 24]) { p.over(14, y, D); p.over(15, y, D); p.over(16, y, D); }
  p.line(11, 17, 8, 6, O, 2.2); p.line(20, 17, 23, 6, O, 2.2);
  p.rect(7, 4, 9, 6, W); p.rect(22, 4, 24, 6, W);
  head(p, 9, 8, 'back');
}

/** 식빵 자세로 잠. f 0/1 은 숨쉬기. */
function loaf(p: Pix, f: number, eyes: CatEyes = 'sleep'): void {
  const up = f ? 0 : 1;
  p.at(BODY);
  p.oval(15.5, 26.5 + up * 0.5, 8.4, 4.6 - up * 0.5, O);
  for (const x of [9, 12, 19, 22]) { p.over(x, 23 + up, D); p.over(x, 24 + up, D); }
  // 앞발 끝이 살짝 보인다.
  p.at(NEAR);
  p.rect(11, 29, 13, 30, W); p.rect(18, 29, 20, 30, W); p.set(12, 30, S); p.set(19, 30, S);
  head(p, 9, 15 + up, 'front', eyes, 'closed');
  // 앞쪽으로 감은 꼬리(몸 위라 둘레를 두른다).
  tailOver(p, [[24.5, 27], [22.5, 29.4], [18, 30.2], [14.5, 30]], 2);
}

/** 앞모습에서 간식 먹기(고개를 숙였다 들었다). */
function eat(p: Pix, f: number): void {
  sitFront(p, { eyes: 'happy', mouth: f ? 'munch' : 'open', headDy: 3 + f, tailTip: f ? [28, 23] : [27, 22] });
}

// ─── 감정 아이콘(빛을 받지 않는 작은 그림) ──────────────────────────────────────────────────────────

const EMOTES: Record<string, { lines: string[]; ink: Record<string, number> }> = {
  bang: {
    lines: ['..KKK..', '..KYK..', '..KYK..', '..KYK..', '..KYK..', '..KKK..', '..KYK..', '..KKK..'],
    ink: { K: 0x3a2418, Y: 0xffe066 },
  },
  heart: {
    lines: ['.KK.KK.', 'KRRKRRK', 'KRwRRRK', 'KRRRRRK', '.KRRRK.', '..KRK..', '...K...'],
    ink: { K: 0x5a1830, R: 0xff5d7a, w: 0xffd0da },
  },
  z: {
    lines: ['KKKKK', 'KZZZK', 'KKKZK', '.KZK.', 'KZKKK', 'KZZZK', 'KKKKK'],
    ink: { K: 0x2a3050, Z: 0xcfe0ff },
  },
  note: {
    lines: ['...KKK', '...KYK', '...KYK', '...KYK', '.KKKYK', 'KYYYYK', 'KYYYK.', '.KKK..'],
    ink: { K: 0x3a2418, Y: 0xffe066 },
  },
  spark: {
    lines: ['...K...', '..KYK..', 'KKKYKKK', 'KYYWYYK', 'KKKYKKK', '..KYK..', '...K...'],
    ink: { K: 0x4a3010, Y: 0xffd23a, W: 0xffffff },
  },
  what: {
    lines: ['.KKKK.', 'KYYYYK', 'KKKKYK', '..KYYK', '..KYK.', '..KKK.', '..KYK.', '..KKK.'],
    ink: { K: 0x2a3050, Y: 0xd9e4ff },
  },
};

export type CatEmote = keyof typeof EMOTES;

export interface CatPixels { w: number; h: number; data: Uint8ClampedArray }

export function catEmotePixels(name: CatEmote): CatPixels {
  const { lines, ink } = EMOTES[name];
  const h = lines.length, w = lines[0].length, data = new Uint8ClampedArray(w * h * 4);
  lines.forEach((line, y) => {
    for (let x = 0; x < w; x++) {
      const hex = ink[line[x]];
      if (hex === undefined) continue;
      const i = (y * w + x) * 4;
      data[i] = (hex >> 16) & 255; data[i + 1] = (hex >> 8) & 255; data[i + 2] = hex & 255; data[i + 3] = 255;
    }
  });
  return { w, h, data };
}

export const CAT_EMOTES = Object.keys(EMOTES) as CatEmote[];

// ─── 간식 그릇(빛을 받는 작은 그림, 12×8) ─────────────────────────────────────────────────────────

export function catTreatPixels(): CatPixels {
  const lines = [
    '....KKKK....',
    '..KKyyyyKK..',
    '.KbbbbbbbbK.',
    'KbbwbbbbbbbK',
    'KbbbbbbbbbbK',
    '.KbbbbbbbbK.',
    '..KKKKKKKK..',
    '............',
  ];
  const ink: Record<string, number> = { K: 0x3a2a40, y: 0xffd08a, b: 0x6aa8ff, w: 0xd8ecff };
  const w = 12, h = 8, data = new Uint8ClampedArray(w * h * 4);
  lines.forEach((line, y) => {
    for (let x = 0; x < w; x++) {
      const hex = ink[line[x]];
      if (hex === undefined) continue;
      const i = (y * w + x) * 4;
      data[i] = (hex >> 16) & 255; data[i + 1] = (hex >> 8) & 255; data[i + 2] = hex & 255; data[i + 3] = 255;
    }
  });
  return { w, h, data };
}

// ─── 모든 장 ─────────────────────────────────────────────────────────────────────────────────────

/** 옆모습 장(오른쪽을 본다 — 왼쪽은 뒤집어 쓴다). */
export const CAT_SIDE_FRAMES = [
  'walk0', 'walk1', 'walk2', 'walk3', 'run0', 'run1', 'run2', 'run3', 'stalk0', 'stalk1', 'wiggle0', 'wiggle1',
  'pounce0', 'pounce1', 'pounce2', 'sit', 'batUp', 'batSlap', 'sitWide', 'stretch0', 'stretch1', 'reach',
] as const;
/** 앞 · 뒤 장(뒤집지 않는다). */
export const CAT_FACE_FRAMES = [
  'front0', 'front1', 'front2', 'front3', 'blink', 'wide', 'happy0', 'happy1', 'purr0', 'purr1', 'groom0', 'groom1', 'groom2', 'yawn',
  'loaf0', 'loaf1', 'eat0', 'eat1', 'walkD0', 'walkD1', 'walkD2', 'walkD3', 'walkU0', 'walkU1', 'walkU2', 'walkU3', 'back0', 'back1', 'reachBack',
] as const;

export type CatSideFrame = typeof CAT_SIDE_FRAMES[number];
export type CatFaceFrame = typeof CAT_FACE_FRAMES[number];
export type CatFrame = CatSideFrame | CatFaceFrame;

const TAIL_TIPS: Array<[number, number]> = [[27, 22], [28.4, 23], [28.6, 24.6], [28, 23.2]];

function drawFrame(name: CatFrame, p: Pix): void {
  const n = Number(name.slice(-1));
  switch (name) {
    case 'front0': case 'front1': case 'front2': case 'front3': sitFront(p, { tailTip: TAIL_TIPS[n] }); break;
    case 'blink': sitFront(p, { eyes: 'blink' }); break;
    case 'wide': sitFront(p, { eyes: 'wide', tailTip: [28, 21] }); break;
    case 'happy0': sitFront(p, { eyes: 'happy', mouth: 'open' }); break;
    case 'happy1': sitFront(p, { eyes: 'happy', mouth: 'open', headDy: 1, tailTip: [28.4, 23] }); break;
    case 'purr0': sitFront(p, { eyes: 'happy', headDx: -1 }); break;
    case 'purr1': sitFront(p, { eyes: 'happy', headDx: 1, tailTip: [28.4, 23] }); break;
    case 'groom0': sitFront(p, { eyes: 'blink', mouth: 'tongue', paw: 'lick' }); break;
    case 'groom1': sitFront(p, { eyes: 'blink', mouth: 'closed', paw: 'lick', headDy: 1 }); break;
    case 'groom2': sitFront(p, { eyes: 'blink', mouth: 'closed', paw: 'wash', headDx: 1, headDy: 1 }); break;
    case 'yawn': sitFront(p, { eyes: 'blink', mouth: 'yawn' }); break;
    case 'loaf0': case 'loaf1': loaf(p, n); break;
    case 'eat0': case 'eat1': eat(p, n); break;
    case 'walkD0': case 'walkD1': case 'walkD2': case 'walkD3': walkFront(p, n); break;
    case 'walkU0': case 'walkU1': case 'walkU2': case 'walkU3': walkBack(p, n); break;
    case 'back0': sitBack(p, 4); break;
    case 'back1': sitBack(p, 2.6, 0); break;
    case 'reachBack': reachBack(p); break;
    case 'walk0': case 'walk1': case 'walk2': case 'walk3': sideWalk(p, n); break;
    case 'run0': case 'run1': case 'run2': case 'run3': sideRun(p, n); break;
    case 'stalk0': case 'stalk1': sideStalk(p, n); break;
    case 'wiggle0': case 'wiggle1': sideWiggle(p, n); break;
    case 'pounce0': case 'pounce1': case 'pounce2': sidePounce(p, n); break;
    case 'sit': sideSit(p, 'down'); break;
    case 'sitWide': sideSit(p, 'down', 'wide'); break;
    case 'batUp': sideSit(p, 'up', 'wide'); break;
    case 'batSlap': sideSit(p, 'slap', 'focus'); break;
    case 'stretch0': case 'stretch1': sideStretch(p, n); break;
    case 'reach': reachSide(p); break;
  }
}

/** 한 장의 도트(RGBA, 위에서 아래로) — 기본 털(치즈). */
export function catFramePixels(name: CatFrame): CatPixels {
  return { w: CAT_SIZE, h: CAT_SIZE, data: catPaint(catFrameIndex(name), CAT_COAT_DEFAULT) };
}

/** 한 장의 색 번호(위에서 아래로, 0 은 빈칸) — 털색을 바꿔 칠할 때 쓴다. */
export function catFrameIndex(name: CatFrame): Uint8Array {
  const p = new Pix();
  drawFrame(name, p);
  p.finish();
  return p.a;
}

// ─── 털색 ────────────────────────────────────────────────────────────────────────────────────────

/** 무늬: 줄무늬(줄 색) · 단색(줄 없음) · 얼룩(몸 · 무늬 · 배 색이 덩어리로 섞인다 — 삼색이). */
export type CatPattern = 'stripes' | 'solid' | 'patches';

/** 털색 네 가지와 무늬. 나머지 색(테두리 · 볼 · 먼 쪽 다리 · 그늘 · 빛 …)은 여기서 섞어 만든다. */
export interface CatCoat {
  body: number;
  /** 줄무늬 · 얼룩의 색. */
  mark: number;
  /** 배 · 발 · 입가의 흰 털. */
  belly: number;
  /** 눈동자. */
  eyes: number;
  pattern: CatPattern;
}

/** 처음 그린 털(치즈 줄무늬) — 이 털이면 처음 팔레트를 그대로 쓴다. */
export const CAT_COAT_DEFAULT: CatCoat = { body: 0xf2a65a, mark: 0xd57a3c, belly: 0xfff4e6, eyes: 0x2a1c14, pattern: 'stripes' };

const INK = 0x1e1014;

function mixHex(a: number, b: number, t: number): number {
  const ch = (shift: number) => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** 밝기를 바꾼다(-1 검정 ~ 1 흰색 쪽). */
function shadeHex(hex: number, amount: number): number {
  return amount < 0 ? mixHex(hex, 0x000000, -amount) : mixHex(hex, 0xffffff, amount);
}

const sameCoat = (a: CatCoat, b: CatCoat) => a.body === b.body && a.mark === b.mark && a.belly === b.belly && a.eyes === b.eyes && a.pattern === b.pattern;

/** 털색 → 색 번호의 팔레트. */
export function catCoatPalette(coat: CatCoat): Record<number, number> {
  if (sameCoat(coat, CAT_COAT_DEFAULT)) return PALETTE;
  const stripes = coat.pattern === 'stripes';
  const shadow = shadeHex(coat.body, -0.14);
  return {
    [K]: mixHex(coat.body, INK, 0.72),
    [O]: coat.body,
    [L]: mixHex(coat.body, coat.belly, 0.5),
    [D]: stripes ? coat.mark : coat.body,
    [W]: coat.belly,
    [S]: shadeHex(coat.belly, -0.1),
    [P]: PALETTE[P],
    [E]: coat.eyes,
    [H]: 0xffffff,
    [B]: mixHex(PALETTE[B], coat.body, 0.35),
    [T]: PALETTE[T],
    [F]: shadeHex(coat.body, -0.12),
    [G]: shadeHex(coat.belly, -0.15),
    [N]: stripes ? shadeHex(coat.mark, -0.1) : shadeHex(coat.body, -0.08),
    [Q]: shadow,
    [R]: shadeHex(coat.body, 0.16),
    [Y]: stripes ? shadeHex(coat.mark, -0.14) : shadow,
    [KO]: mixHex(coat.body, INK, 0.55),
    [KW]: mixHex(coat.belly, INK, 0.5),
    [I]: mixHex(coat.eyes, 0xffffff, 0.35),
    [V]: PALETTE[V],
    [A]: mixHex(coat.body, INK, 0.25),
  };
}

/** 얼룩 무늬의 덩어리(0~1) — 7점 크기의 부드러운 값 잡음. 같은 자리는 늘 같은 값. */
function patchNoise(x: number, y: number): number {
  const cell = 7;
  const hash = (ix: number, iy: number) => {
    let h = (ix * 374761393 + iy * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const gx = x / cell, gy = y / cell, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const top = hash(x0, y0) * (1 - sx) + hash(x0 + 1, y0) * sx, bottom = hash(x0, y0 + 1) * (1 - sx) + hash(x0 + 1, y0 + 1) * sx;
  return top * (1 - sy) + bottom * sy;
}

/** 얼룩 털이 덩어리 색을 따르는 번호들(몸 털 · 무늬 · 먼 다리 · 꼬리 끝 · 밝은 털 · 그늘 · 빛 · 털 옆 테두리). */
const PATCHED = new Set([O, D, F, N, L, Q, R, Y, KO, A]);

/** 색 번호 그림을 털색으로 칠한다(RGBA). */
export function catPaint(index: Uint8Array, coat: CatCoat): Uint8ClampedArray {
  const palette = catCoatPalette(coat), patches = coat.pattern === 'patches';
  const out = new Uint8ClampedArray(index.length * 4);
  for (let i = 0; i < index.length; i++) {
    const c = index[i];
    if (!c) continue;
    let hex = palette[c];
    if (patches && PATCHED.has(c)) {
      // 삼색이: 흰 바탕에 몸 색 · 무늬 색 덩어리.
      const v = patchNoise(i % CAT_SIZE, Math.floor(i / CAT_SIZE));
      const base = c === L ? coat.belly : v < 0.4 ? coat.belly : v < 0.68 ? coat.body : coat.mark;
      hex = c === F ? shadeHex(base, -0.12)
        : c === N ? shadeHex(base, -0.08)
          : c === Q || c === Y ? shadeHex(base, -0.14)
            : c === R ? shadeHex(base, 0.16)
              : c === KO ? mixHex(base, INK, 0.55)
                : c === A ? mixHex(base, INK, 0.25)
                : base;
    }
    out[i * 4] = (hex >> 16) & 255; out[i * 4 + 1] = (hex >> 8) & 255; out[i * 4 + 2] = hex & 255; out[i * 4 + 3] = 255;
  }
  return out;
}

/** 좌우를 뒤집은 도트. */
export function mirrorPixels(px: CatPixels): CatPixels {
  const { w, h } = px, data = new Uint8ClampedArray(px.data.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const from = (y * w + x) * 4, to = (y * w + (w - 1 - x)) * 4;
    data[to] = px.data[from]; data[to + 1] = px.data[from + 1]; data[to + 2] = px.data[from + 2]; data[to + 3] = px.data[from + 3];
  }
  return { w, h, data };
}
