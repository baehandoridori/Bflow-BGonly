/**
 * 작화지의 움직임: 새 장이 내려오고, 들춘 종이가 돌아오고, 러프가 비친다. 바뀌는 동안에만 requestAnimationFrame 을 부른다.
 * 화면(React)은 SheetStage.tsx, 그리기는 sheetGl.ts.
 */
import { createSheetGl, type SheetKind } from './sheetGl';
import { SHEET, sheetEar, sheetFold, sheetsToDrop, type Pt } from './sheetMath';

export interface SheetItem { id: string; src: string; kind: SheetKind }
export interface SheetView { sheets: readonly SheetItem[]; now: SheetItem; liftable: boolean; lamp: boolean }
export interface SheetPlayer {
  set(v: SheetView): void;
  /** 종이의 grab 자리를 to 로 */
  lift(grab: Pt, to: Pt): void;
  drop(): void;
  /** 한 번 살짝 들췄다 내려놓기 */
  hint(): void;
  redraw(): void;
  dispose(): void;
}
export interface SheetEvents {
  /** 가만히 놓인 장 (내려오는 중 · 들춘 중 · 비추는 중이면 null) */
  onRest(id: string | null): void;
  onLift(on: boolean): void;
  /** 그릴 수 없게 됐다 (그래픽을 잃음 · 그림을 못 읽음): 평평한 그림으로 */
  onLost(): void;
}

const MAX_SIDE = 2560;
/** 쉬는 동안 모서리가 들린 만큼 (손잡이) */
const EAR: Pt = [0.078, 0.066];
const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

async function bitmapOf(src: string): Promise<ImageBitmap> {
  const img = new Image(); img.src = src; await img.decode();
  const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  return createImageBitmap(img, { resizeWidth: Math.max(1, Math.round(img.naturalWidth * k)), resizeHeight: Math.max(1, Math.round(img.naturalHeight * k)), resizeQuality: 'high' });
}

export function createSheetPlayer(canvas: HTMLCanvasElement, a: number, ev: SheetEvents): SheetPlayer | null {
  const gl = createSheetGl(canvas, a); if (!gl) return null;
  const ear = sheetEar(a);
  const seen = new Set<string>(); const loading = new Set<string>();
  let view: SheetView | null = null; let want: { item: SheetItem; drop: boolean } | null = null;
  let now: SheetItem | null = null; let prev: SheetItem | null = null;
  let fall = 1; let fallAt = 0; let earUp = 0; let lamp = 0;
  let pull: { g: Pt; m: Pt; from?: Pt; backAt?: number } | null = null; let hintAt = 0;
  let raf = 0; let last = 0; let dirty = false; let off = false; let rest: string | null = null; let lifting = false;

  const wake = () => { dirty = true; if (!raf && !off) raf = requestAnimationFrame(tick); };
  const sayRest = (id: string | null) => { if (rest !== id) { rest = id; ev.onRest(id); } };
  const sayLift = (on: boolean) => { if (lifting !== on) { lifting = on; ev.onLift(on); } };
  const settle = () => { pull = null; hintAt = 0; sayLift(false); };

  /** 그림이 준비된 뒤에 갈아 끼운다: 새로 온 장은 내려오고, 고른 장은 바로 바뀐다. */
  const swap = () => {
    if (!want || !gl.has(want.item.src) || !view || !gl.has(view.sheets[0].src)) return;
    prev = now; now = want.item; fall = want.drop && prev ? 0 : 1; fallAt = 0; want = null;
    settle(); sayRest(null); wake();
  };
  const fetchSheet = (src: string) => {
    if (gl.has(src) || loading.has(src)) return; loading.add(src);
    void bitmapOf(src).then((bmp) => { if (!off) gl.load(src, bmp); bmp.close(); swap(); wake(); }).catch(() => { if (!off) ev.onLost(); }).finally(() => loading.delete(src));
  };

  function paint() {
    if (!view || !now) return;
    const bottom = view.sheets[0]; const first = now.id === bottom.id; const falling = fall < 1; const e = ease(earUp);
    const p = pull ?? (view.liftable && !first && !falling && e > 0.02 ? { g: ear, m: [ear[0] - EAR[0] * e, ear[1] - EAR[1] * e] as Pt } : null);
    gl!.draw({
      now, bottom, under: falling ? prev : first ? null : bottom, fold: p && sheetFold(p.g, p.m), lamp: first ? 0 : lamp,
      drop: falling ? (1 - ease(fall)) * (a + 0.3) + 0.0001 : 0, count: 1 + Math.max(0, view.sheets.findIndex((s) => s.id === now!.id)),
    });
  }
  function tick(ts: number) {
    raf = 0; if (off || !view || !now) return;
    const dt = last ? Math.min(0.1, (ts - last) / 1000) : 0; last = ts; let busy = false;
    if (fall < 1) { fallAt ||= ts; fall = Math.min(1, (ts - fallAt) / SHEET.DROP_MS); busy = true; }
    const lampTo = view.lamp ? 1 : 0;
    if (lamp !== lampTo) { lamp += (lampTo - lamp) * (1 - Math.exp(-dt * 11)); if (Math.abs(lampTo - lamp) < 0.004) lamp = lampTo; busy = true; }
    if (hintAt) {
      const q = (ts - hintAt) / SHEET.HINT_MS;
      if (q >= 1) { settle(); earUp = 1; } else { const k = EAR[0] + Math.sin(Math.max(0, q) * Math.PI) ** 0.8 * 0.2; pull = { g: ear, m: [ear[0] - k, ear[1] - k * 0.85] }; }
      busy = true;
    }
    if (pull?.from) {
      pull.backAt ||= ts; const q = ease((ts - pull.backAt) / SHEET.SETTLE_MS);
      pull.m = [pull.from[0] + (pull.g[0] - pull.from[0]) * q, pull.from[1] + (pull.g[1] - pull.from[1]) * q];
      if (q >= 1) settle(); busy = true;
    }
    if (pull || fall < 1) earUp = 0; else if (earUp < 1 && view.liftable) { earUp = Math.min(1, earUp + dt * 3.4); busy = true; }
    if (busy || dirty) { dirty = false; paint(); }
    if (busy) raf ||= requestAnimationFrame(tick); else { last = 0; sayRest(pull || lamp > 0 ? null : now.id); }
  }

  const lost = (e: Event) => { e.preventDefault(); ev.onLost(); };
  canvas.addEventListener('webglcontextlost', lost);
  return {
    set(v) {
      const drops = sheetsToDrop(seen, v.sheets.map((s) => s.id), !view); const was = view; view = v;
      for (const s of v.sheets) { seen.add(s.id); fetchSheet(s.src); }
      const to = want?.item ?? now;
      if (!to || to.id !== v.now.id || to.src !== v.now.src) { want = { item: v.now, drop: drops.includes(v.now.id) }; swap(); }
      if (was && (was.lamp !== v.lamp || was.liftable !== v.liftable)) { if (v.lamp) sayRest(null); if (!v.liftable) settle(); wake(); }
    },
    lift(g, m) { if (fall < 1 || !now) return; hintAt = 0; pull = { g, m }; sayLift(true); sayRest(null); wake(); },
    drop() { if (pull && !pull.from) { hintAt = 0; pull.from = pull.m; wake(); } },
    hint() { if (pull || fall < 1 || !now) return; hintAt = performance.now(); sayLift(true); sayRest(null); wake(); },
    redraw: wake,
    dispose() { off = true; cancelAnimationFrame(raf); canvas.removeEventListener('webglcontextlost', lost); gl.dispose(); },
  };
}
