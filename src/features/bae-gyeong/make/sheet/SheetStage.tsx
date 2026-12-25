// 작화지 (설계 5.2): 맨 아래 러프 위로 새 그림이 한 장씩 내려와 쌓이고, 아무 데나 잡고 들추면 러프가 보인다.
// 그림 위에는 아무것도 덮지 않는다. 다 그려지면(liftable 이 꺼지면) 같은 자리에 진짜 그림을 놓아 또렷하게 보인다.
// WebGL2 가 없거나 움직임이 '최소'이면 평평한 그림이 바뀌기만 하고, 비춰 보기는 그대로 된다.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useMotionPref } from '@/hooks/useMotionPref';
import { createSheetPlayer, type SheetItem, type SheetPlayer } from './sheetPlayer';
import { SHEET, liftAt, sheetBox, sheetEar, type Pt } from './sheetMath';
import './sheet.css';

export type { SheetItem };
export interface SheetStageProps {
  /** 그림의 너비/높이 */
  aspect: number;
  /** 아래부터 (첫 장 = 러프 · 고치기 전 · 보낸 밑그림) */
  sheets: SheetItem[];
  /** 띠에서 고른 장, null 이면 맨 위 */
  show: string | null;
  /** 러프 비춰 보기를 누르고 있다 */
  lamp: boolean;
  /** 끌어서 들출 수 있나 (기다리는 동안) */
  liftable: boolean;
  /** 손으로 들춰 봤다 */
  onLifted(): void;
  /** 처음 온 그림을 한 번 저절로 들춰 보여도 되나 */
  hint: boolean;
  /** 종이가 움직일 일이 없는 그림 (기록): WebGL 없이 평평하게 */
  still?: boolean;
  /** 그림 설명 */
  label: string;
  /** 그림과 같은 상자에 얹는 것 (번호 층). 종이를 들추는 동안 감춘다 */
  children?: ReactNode;
}
const pct = (v: number) => `${(v * 100).toFixed(4)}%`;
const STEP: Record<string, number> = { ArrowLeft: 10, ArrowUp: 10, ArrowRight: -10, ArrowDown: -10, Home: -100, End: 100, Escape: -100 };

export function SheetStage(p: SheetStageProps) {
  const { reduce } = useMotionPref();
  const a = 1 / (p.aspect > 0 ? p.aspect : 16 / 9); const box = sheetBox(a); const ear = sheetEar(a);
  const root = useRef<HTMLDivElement>(null); const canvas = useRef<HTMLCanvasElement>(null); const player = useRef<SheetPlayer | null>(null);
  const [lost, setLost] = useState(false); const [rest, setRest] = useState<string | null>(null); const [up, setUp] = useState(false); const [corner, setCorner] = useState(0);
  const flat = reduce || lost || !!p.still;
  const bottom = p.sheets[0]; const now = p.sheets.find((s) => s.id === p.show) ?? p.sheets[p.sheets.length - 1];
  const canLift = !flat && p.liftable && !!now && now.id !== bottom.id;

  useEffect(() => {
    if (flat || !canvas.current) return undefined;
    const pl = createSheetPlayer(canvas.current, a, { onRest: setRest, onLift: setUp, onLost: () => setLost(true) });
    if (!pl) { setLost(true); return undefined; }
    player.current = pl;
    const ro = new ResizeObserver(() => pl.redraw()); ro.observe(canvas.current);
    return () => { ro.disconnect(); player.current = null; pl.dispose(); setRest(null); setUp(false); };
  }, [flat, a]);
  // 바뀐 것이 없으면 아무 일도 하지 않으므로 그릴 때마다 넘긴다
  useEffect(() => { if (now) player.current?.set({ sheets: p.sheets, now, liftable: p.liftable, lamp: p.lamp }); });

  const hinted = useRef(false);
  useEffect(() => {
    if (!canLift || !p.hint || hinted.current) return undefined;
    const t = setTimeout(() => { hinted.current = true; player.current?.hint(); }, SHEET.HINT_DELAY_MS);
    return () => clearTimeout(t);
  }, [canLift, p.hint]);

  // ── 손으로 들추기 ──
  const hold = useRef<{ id: number; x: number; y: number; grab: Pt; moved: boolean; told?: boolean } | null>(null);
  const spot = (e: PointerEvent): Pt => { const r = root.current!.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * box.w - SHEET.PAD.l, ((e.clientY - r.top) / r.height) * box.h - SHEET.PAD.t]; };
  const down = (e: PointerEvent, byCorner: boolean) => {
    if (e.button !== 0 || !canLift || (!byCorner && (e.target as Element).closest('[data-no-lift]'))) return;
    if (up) { setCorner(0); player.current?.drop(); }   // 저절로 들춰 보이는 중에 누르면 내려놓는다 (그 자리에 번호가 찍힌다)
    const g = byCorner ? ear : spot(e);
    hold.current = { id: e.pointerId, x: e.clientX, y: e.clientY, grab: [Math.min(1.03, Math.max(0, g[0])), Math.min(a + 0.03, Math.max(0.03, g[1]))], moved: byCorner };
    if (byCorner) root.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const h = hold.current; if (!h || h.id !== e.pointerId) return;
    if (!h.moved) { if (Math.hypot(e.clientX - h.x, e.clientY - h.y) <= 6) return; h.moved = true; root.current!.setPointerCapture(e.pointerId); }
    if (canLift) { player.current?.lift(h.grab, spot(e)); if (!h.told) { h.told = true; p.onLifted(); } }   // 이 PC 에 적는 일이라 한 번만
  };
  const end = (e: PointerEvent) => { const h = hold.current; if (!h || h.id !== e.pointerId) return; hold.current = null; if (h.moved) player.current?.drop(); };
  const turn = (v: number) => { const n = Math.min(100, Math.max(0, v)); setCorner(n); if (n) { player.current?.lift(ear, liftAt(n, a)); p.onLifted(); } else player.current?.drop(); };
  const onKey = (e: KeyboardEvent) => { const s = STEP[e.key]; if (!s || (e.key === 'Escape' && !corner)) return; e.preventDefault(); e.stopPropagation(); turn(corner + s); };
  useEffect(() => { setCorner(0); }, [now?.id]);

  if (!now) return null;
  const crisp = flat || (now.kind === 'picture' && !p.liftable && !p.lamp && rest === now.id);   // 러프는 종이에 그린 채로 둔다
  const at: CSSProperties = { left: pct(SHEET.PAD.l / box.w), top: pct(SHEET.PAD.t / box.h), width: pct(1 / box.w), height: pct(a / box.h) };
  return (
    <div
      ref={root} className={`bae-sheet${canLift ? ' is-liftable' : ''}${up ? ' is-up' : ''}${flat ? ' is-flat' : ''}`} style={{ aspectRatio: `${box.w} / ${box.h}` }}
      onPointerDown={(e) => down(e, false)} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
    >
      {flat ? null : <canvas ref={canvas} className="bae-sheet-gl" aria-hidden="true" />}
      <div className="bae-sheet-pic" style={at}>
        <img className={`bae-sheet-img${crisp ? ' is-seen' : ''}`} src={now.src} alt={p.label} draggable={false} />
        {flat && now.id !== bottom.id ? <img className={`bae-sheet-lamp is-${bottom.kind}${p.lamp ? ' is-on' : ''}`} src={bottom.src} alt="" draggable={false} /> : null}
        <div className="bae-sheet-over">{p.children}</div>
      </div>
      {canLift ? (
        <button
          type="button" className="bae-sheet-corner" data-no-lift role="slider" aria-label="종이 들추기" aria-valuemin={0} aria-valuemax={100} aria-valuenow={corner} title="들춰서 러프 보기"
          onPointerDown={(e) => { down(e, true); }} onKeyDown={onKey} onBlur={() => { if (corner) turn(0); }}
        />
      ) : null}
    </div>
  );
}
