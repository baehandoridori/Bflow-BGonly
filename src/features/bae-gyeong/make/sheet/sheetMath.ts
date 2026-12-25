/**
 * 작화지의 셈 (설계 5.2): 종이를 어디서 접는지, 손잡이 값, 캔버스 크기, 어느 장이 내려오는지. 화면 · WebGL 없음.
 * 단위는 그림 너비 1, 높이 a(= 높이/너비), 아래가 +. 종이는 그림보다 사방 0.03 넓고, 위쪽은 핀 구멍 자리만큼 더 넓다.
 */
export type Pt = [number, number];

export const SHEET = {
  /** 새 장이 내려오는 · 들췄다 놓은 종이가 돌아오는 시간 */
  DROP_MS: 620, SETTLE_MS: 300,
  /** 첫 중간 그림이 온 뒤 한 번 저절로 들췄다 놓기까지, 그 길이 */
  HINT_DELAY_MS: 1000, HINT_MS: 1100,
  /** 그림 둘레에 비워 두는 자리 (그림 너비에 견줘) */
  PAD: { l: 0.045, r: 0.045, b: 0.045, t: 0.09 },
  MAX_DPR: 2, MAX_PX: 3_200_000,
} as const;

/** 여백까지 넣은 자리의 크기 */
export const sheetBox = (a: number): { w: number; h: number } => ({ w: 1 + SHEET.PAD.l + SHEET.PAD.r, h: a + SHEET.PAD.t + SHEET.PAD.b });
/** 종이의 오른쪽 아래 모서리 */
export const sheetEar = (a: number): Pt => [1.03, a + 0.03];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** 핀이 잡고 있는 위쪽 줄의 양 끝 */
const PEG: readonly Pt[] = [[-0.03, -0.018], [1.03, -0.018]];

/** 종이의 grab 자리를 now 로 끌었을 때 접히는 금: 방향 dir, 말린 반지름 R, 금까지의 거리 L. 거의 안 움직였으면 null. */
export function sheetFold(grab: Pt, now: Pt): { dir: Pt; R: number; L: number } | null {
  const dx = grab[0] - now[0]; const dy = grab[1] - now[1]; const len = Math.hypot(dx, dy); if (len < 0.004) return null;
  const y = Math.max(dy, Math.abs(dx) * 0.42, 0.02); const n = Math.hypot(dx, y); const dir: Pt = [dx / n, y / n];
  const dot = (p: Pt) => p[0] * dir[0] + p[1] * dir[1];
  const R = clamp(0.018 + len * 0.11, 0.018, 0.075);
  return { dir, R, L: Math.max((dot(now) + dot(grab) - Math.PI * R) / 2, dot(PEG[0]), dot(PEG[1])) };
}

/** 모서리 손잡이 0~100 → 모서리를 끌어다 놓을 자리 */
export function liftAt(value: number, a: number): Pt {
  const t = clamp(value, 0, 100) / 100;
  return t === 1 ? [0.1, -0.05] : [1 - 0.9 * t, a - (a + 0.05) * t];
}

/** 캔버스 해상도 */
export function sheetPixels(w: number, h: number, dpr: number): Pt {
  const area = Math.max(1, w * h); const d = Math.min(dpr > 0 ? dpr : 1, SHEET.MAX_DPR, Math.sqrt(SHEET.MAX_PX / area));
  return [Math.max(1, Math.floor(w * d)), Math.max(1, Math.floor(h * d))];
}

/** 내려올 장 (많아야 맨 위 한 장). first = 이 화면에 방금 들어왔다: 이미 온 것은 놓여 있다. */
export function sheetsToDrop(seen: ReadonlySet<string>, ids: readonly string[], first: boolean): string[] {
  return first ? [] : ids.filter((id) => !seen.has(id)).slice(-1);
}
