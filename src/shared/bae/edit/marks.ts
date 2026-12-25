/**
 * BAE경 그림 위 표시 (설계 5.3 · 6장): 번호 · 동그라미 · 그려서 알려 준 자리와 거기 적은 말.
 * 자리는 0~1(가로 · 세로 각각), 반지름은 그림 너비의 몫이다. 화면 · 메인 · 기록이 같은 모양을 쓴다.
 */
export const BAE_MARK = { MAX: 12, SAY: 120, WHOLE: 160, R: 0.055, LOOP_MIN: 0.03, PTS: 40 } as const;
export const BAE_KEEP_SAY = '이대로 지켜 줘';
/** 그려서 알려 준 자리의 말. 고쳐 적을 수 있고, 지워도 그린 것은 보낸다 */
export const BAE_INK_SAY = '그린 대로';
const KINDS = ['pin', 'loop', 'ink'] as const;
export type BaeMarkKind = (typeof KINDS)[number];

export interface BaeMark {
  id: string; kind: BaeMarkKind;
  /** 번호표가 놓이는 자리 */
  x: number; y: number;
  r?: number; pts?: [number, number][];
  say: string;
  /** 지킬 자리 (고치지 않고 그대로 둘 곳) */
  keep?: boolean;
}
/** 기록에 남는 모양: 번호가 붙고, 화면에서만 쓰는 id 는 빠진다. */
export interface BaeEditMark extends Omit<BaeMark, 'id' | 'keep'> { n: number; keep?: true }
export interface BaeEditRecord {
  v: 1;
  scope: 'marks' | 'all';
  /** 지금 그림을 보고 그렸나, 주문서부터 다시 그렸나 */
  by: 'picture' | 'order';
  /** 지금 그림이 노이즈를 뺀 그림이라 끼운 조각도 뺐다 */
  clean?: true;
  marks: BaeEditMark[];
  /** 그림 전체에 할 말 */
  whole: string;
  /** 바꾼 재료 ('시간대: 낮 → 밤') */
  changed?: string[];
  /** PD 가 알아들은 말 (한국어 한 줄) */
  heard?: string;
}

type Pt = readonly [number, number];
const unit = (v: number) => Math.min(1, Math.max(0, v));
const at3 = (v: number) => Math.round(v * 1000) / 1000;

/** 손으로 끈 길을 표시로. 시작한 자리에서 너비의 3% 보다 멀리 가지 않았으면 번호다. aspect = 너비/높이. */
export function markFromDrag(id: string, path: readonly Pt[], aspect: number): BaeMark {
  const pts = path.map(([x, y]) => [unit(x), unit(y)] as [number, number]);
  const [x0, y0] = pts[0];
  const far = Math.max(...pts.map(([x, y]) => Math.hypot(x - x0, (y - y0) / aspect)));
  if (far < BAE_MARK.LOOP_MIN) return { id, kind: 'pin', x: x0, y: y0, say: '' };
  const top = pts.reduce((a, b) => (b[1] < a[1] ? b : a));
  return { id, kind: 'loop', x: top[0], y: Math.max(0.03, top[1]), pts: thinPoints(pts, BAE_MARK.PTS), say: '' };
}

/** 점을 max 개로 줄인다. 천천히 그린 곳에 점이 몰려 있어도 길이로 고르게 남긴다. */
export function thinPoints(pts: readonly Pt[], max: number): [number, number][] {
  if (pts.length <= max) return pts.map(([x, y]) => [x, y]);
  const run = [0];
  for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const all = run[run.length - 1];
  if (!all) return pts.slice(0, max).map(([x, y]) => [x, y]);
  const out: [number, number][] = [];
  for (let k = 0, i = 1; k < max; k++) {
    const want = (all * k) / (max - 1);
    while (i < run.length - 1 && run[i] < want) i++;
    const t = run[i] > run[i - 1] ? (want - run[i - 1]) / (run[i] - run[i - 1]) : 0;
    out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]);
  }
  return out;
}

const sayOf = (m: BaeMark) => m.say.trim() || (m.kind === 'ink' ? BAE_INK_SAY : '');
/** 기록에 담을 모양으로: 번호를 1부터 다시 매기고, 점은 마흔 개까지, 자리는 소수 셋째 자리까지. */
export function marksForRecord(list: readonly BaeMark[]): BaeEditMark[] {
  return list.slice(0, BAE_MARK.MAX).map((m, i) => ({
    n: i + 1, kind: m.kind, x: at3(m.x), y: at3(m.y),
    ...(m.r != null ? { r: at3(m.r) } : {}),
    ...(m.pts ? { pts: thinPoints(m.pts, BAE_MARK.PTS).map(([x, y]) => [at3(x), at3(y)] as [number, number]) } : {}),
    say: sayOf(m).slice(0, BAE_MARK.SAY),
    ...(m.keep ? { keep: true as const } : {}),
  }));
}

const inUnit = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;
/** 기록에서 읽은 표시. 모양이 어긋난 것은 버린다 (예전 검수에는 표시한 자리의 수만 적혀 있다). */
export function readMarks(raw: unknown): BaeEditMark[] {
  if (!Array.isArray(raw)) return [];
  const out: BaeEditMark[] = [];
  for (const v of raw as Record<string, unknown>[]) {
    if (out.length >= BAE_MARK.MAX) break;
    if (!v || typeof v !== 'object' || !(KINDS as readonly unknown[]).includes(v.kind) || !Number.isSafeInteger(v.n) || !inUnit(v.x) || !inUnit(v.y) || typeof v.say !== 'string') continue;
    const pts = Array.isArray(v.pts) ? v.pts.slice(0, BAE_MARK.PTS) : null;
    if (pts && !pts.every((p) => Array.isArray(p) && p.length === 2 && inUnit(p[0]) && inUnit(p[1]))) continue;
    if (v.kind !== 'pin' && !pts?.length) continue;
    out.push({ n: v.n as number, kind: v.kind as BaeMarkKind, x: v.x, y: v.y, ...(inUnit(v.r) ? { r: v.r } : {}),
      ...(pts?.length ? { pts: pts as [number, number][] } : {}), say: v.say.slice(0, BAE_MARK.SAY), ...(v.keep === true ? { keep: true as const } : {}) });
  }
  return out;
}

/** 기록의 표시를 다시 고칠 수 있는 표시로 (번호 대신 새 id). */
export const marksToBook = (list: readonly BaeEditMark[], newId: () => string): BaeMark[] => list.map(({ n: _n, ...m }) => ({ ...m, id: newId() }));

/** 내 검수에 찍은 표시를 다시 고칠 수 있는 표시로. 예전 검수의 marks 는 표시한 수(숫자)라 빈 목록이다. */
export const reviewToMarks = (r: unknown, newId: () => string): BaeMark[] => marksToBook(readMarks((r as { marks?: unknown } | null)?.marks), newId);

/** 아무것도 안 적은 번호 (자리를 그려 둔 동그라미와 지킬 자리는 아니다). */
export const isBlankMark = (m: BaeMark): boolean => m.kind === 'pin' && !m.keep && !m.say.trim();

/** 보낼 표시: 말이 있거나 지킬 자리인 것. */
export const sentMarks = (list: readonly BaeMark[]): BaeMark[] => list.filter((m) => m.keep || sayOf(m));

/** PD 에게 보내는 말. 번호는 보내는 것만 추려 1부터다 (표시한 그림의 번호와 같다). */
export function marksText(list: readonly BaeMark[], whole: string, changed: readonly string[] = []): string {
  const lines = sentMarks(list).map((m, i) => {
    const say = sayOf(m);
    return `${i + 1}번 자리: ${!m.keep ? say : say && say !== BAE_KEEP_SAY ? `${BAE_KEEP_SAY} (${say})` : BAE_KEEP_SAY}`;
  });
  if (whole.trim()) lines.push(`그림 전체: ${whole.trim()}`);
  return [...lines, ...changed].join('\n');
}

/** 고칠 곳이 몇 군데인지 (지킬 자리는 고칠 곳이 아니다). */
export const fixCount = (list: readonly BaeMark[]): number => sentMarks(list).filter((m) => !m.keep).length;

/** 기록에 적을 고치기 한 번. 보내는 표시만 추려 1부터 번호를 매긴다 (marksText · 표시한 그림과 같은 번호). */
export function editRecord(o: { scope: 'marks' | 'all'; by: 'picture' | 'order'; marks: readonly BaeMark[]; whole: string; changed?: readonly string[]; clean?: boolean }): BaeEditRecord {
  return {
    v: 1, scope: o.scope, by: o.by, ...(o.clean ? { clean: true as const } : {}), marks: marksForRecord(sentMarks(o.marks)), whole: o.whole.trim().slice(0, BAE_MARK.WHOLE),
    ...(o.changed?.length ? { changed: [...o.changed] } : {}),
  };
}

/** 표시를 그림 크기의 선으로 (SVG path 의 d, 캔버스 Path2D 도 같은 글). */
export function markPath(m: BaeMark | BaeEditMark, w: number, h: number): string {
  const f = (v: number) => v.toFixed(1);
  if (m.pts?.length) {   // 점과 점의 가운데를 지나야 손으로 그은 한 줄로 읽힌다
    const p = m.pts.map(([x, y]) => [x * w, y * h]);
    const mid = (i: number) => { const a = p[i], b = p[(i + 1) % p.length]; return `${f((a[0] + b[0]) / 2)} ${f((a[1] + b[1]) / 2)}`; };
    return `M${mid(p.length - 1)}` + p.map((q, i) => `Q${f(q[0])} ${f(q[1])} ${mid(i)}`).join('') + 'Z';
  }
  const k = (m.r ?? BAE_MARK.R) * w;
  return `M${f(m.x * w - k)} ${f(m.y * h)}a${f(k)} ${f(k)} 0 1 0 ${f(k * 2)} 0a${f(k)} ${f(k)} 0 1 0 ${f(-k * 2)} 0Z`;
}
