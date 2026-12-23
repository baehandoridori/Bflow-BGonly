/**
 * 도트 편집기의 화면 — 내 캐릭터(ui/OfficeCharPanel.tsx)와 직접 그린 그림(ui/OfficeArtSection.tsx)이 같이 쓰는 하나.
 * 도구(연필·지우개·채우기·색 뽑기·선택), 붓 굵기 셋, 좌우 대칭, 그림판, 뼈대 뒷판, 되돌리기·복사·붙여넣기·뒤집기·비우기,
 * 색(밝기·채도 판과 색상 띠, 기본 색 24개, 내 색 12개).
 *
 * 상태는 domain/officePixelEditor.ts 의 OfficePixelEditor 가 쥔다. 이 파일은 보여 주고, 마우스의 자리를 그림판의 점 자리로
 * 바꿔 넘기고, 키를 넘기기만 한다. 그림판은 캔버스 두 장(뒷판, 그림)을 점 하나가 정수 배의 화면 점이 되게 겹쳐 놓은 것이다.
 *
 * 키: 맨 바깥에 data-office-keys 를 달아 둔다 — 포커스가 이 안에 있으면 사무실 무대가 키를 쓰지 않는다(domain/officeInput.ts).
 * 열릴 때 그림판에 포커스를 두고, 안쪽 어디를 눌러도 포커스가 이 안에 남게 한다.
 * 조절판의 색은 Bflow 토큰만 쓴다(office.css). 색 견본·색 판·색상 띠의 바탕색만 그 색 그대로다(인라인).
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import type { OfficeArtStore } from '../domain/officeArtStore';
import { OFFICE_BASE_COLORS, officeTraceRestore, officeTraceSave } from '../domain/officePixelEditor';
import type { OfficeBrushSize, OfficePixelEditor, OfficePixelTool } from '../domain/officePixelEditor';
import { cloneOfficePixels } from '../domain/officePixelEdit';
import type { OfficePixelRect } from '../domain/officePixelEdit';
import { createOfficePixels } from '../domain/officePixels';
import { officePoseEmpty } from '../domain/officeSprite';
import type { OfficePixels } from '../domain/officePixels';

/** 그림판이 차지할 수 있는 가장 큰 크기(화면 점). 점 하나의 크기는 여기에 들어가는 가장 큰 정수다. */
const BOARD_MAX_W = 256, BOARD_MAX_H = 384;
const BOARD_MAX = { w: BOARD_MAX_W, h: BOARD_MAX_H };

const TOOLS: ReadonlyArray<{ tool: OfficePixelTool; name: string; code: string; label: string }> = [
  { tool: 'pen', name: '연필', code: 'KeyB', label: 'B' },
  { tool: 'erase', name: '지우개', code: 'KeyE', label: 'E' },
  { tool: 'fill', name: '채우기', code: 'KeyG', label: 'G' },
  { tool: 'pick', name: '색 뽑기', code: 'KeyI', label: 'I' },
  { tool: 'select', name: '선택', code: 'KeyM', label: 'M' },
];
const SIZES: readonly OfficeBrushSize[] = [1, 2, 3];
/** 또렷한 소품의 64점 판(fine): 점 하나가 화면의 5점(320)이고 — 그만큼 넓어 색 견본은 그림판 아래에 눕힌다 — 굵은 붓이 있다. */
const FINE_SIZES: readonly OfficeBrushSize[] = [1, 2, 4, 8], FINE_MAX = { w: 320, h: 320 };

/** 도트 그림을 캔버스에 그대로 옮긴다(점 하나가 캔버스의 점 하나). 그림이 없으면 비운다. */
export function paintOfficeCanvas(canvas: HTMLCanvasElement | null, px: OfficePixels | null): void {
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return;
  if (!px) { ctx.clearRect(0, 0, canvas.width, canvas.height); return; }
  if (canvas.width !== px.w) canvas.width = px.w;
  if (canvas.height !== px.h) canvas.height = px.h;
  const image = ctx.createImageData(px.w, px.h);
  image.data.set(px.data);
  ctx.putImageData(image, 0, 0);
}

/** 작은 도트 그림 한 장. rev 가 바뀌면 다시 그린다. 화면에서는 scale 배(정수)로 보인다. */
export function OfficePixelThumb({ pixels, rev, scale, className }: { pixels: OfficePixels; rev: number; scale: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { paintOfficeCanvas(ref.current, pixels); }, [pixels, rev]);
  return <canvas ref={ref} className={className} width={pixels.w} height={pixels.h} style={{ width: pixels.w * scale, height: pixels.h * scale }} aria-hidden="true" />;
}

/** 그림판의 그림 위에 얹어 보이는 것(동작 탭의 표정과 모자). 점은 그 아래 그림에 찍힌다. */
function OfficePixelCover({ pixels }: { pixels: OfficePixels }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { paintOfficeCanvas(ref.current, pixels); }, [pixels]);
  return <canvas ref={ref} className="office-px-layer" width={pixels.w} height={pixels.h} aria-hidden="true" />;
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/** 그림판의 안내선과 보이는 데(동작 탭의 넓은 그림 — ui/OfficeAnimator.tsx). 자리는 모두 그림의 점이다. */
export interface OfficeBoardGuide {
  /** 서 있는 그림이 놓이는 자리(옅은 네모). */
  body: OfficePixelRect;
  /** 앉았을 때 의자의 앉는 자리가 놓이는 줄. 앉은 행동에만 준다. */
  seat: number | null;
  /** 이 네모만 크게 보인다. 마우스로 그리는 것도 보이는 데까지다. 없으면 그림 전체. */
  view: OfficePixelRect | null;
}

function Board({ editor, backdrop, backOn, backStrength, max, least, playback, guide, cover }: { editor: OfficePixelEditor; backdrop: OfficePixels | null; backOn: boolean; backStrength: number; max: { w: number; h: number }; least: number; playback?: OfficePixels | null; guide?: OfficeBoardGuide; cover?: OfficePixels | null }) {
  const state = useSyncExternalStore(editor.subscribe, editor.getState);
  const boardRef = useRef<HTMLCanvasElement>(null), backRef = useRef<HTMLCanvasElement>(null);
  const { w, h, selection } = state;
  const view = guide?.view ?? { x: 0, y: 0, w, h };
  const cell = Math.max(least, Math.floor(Math.min(max.w / Math.max(1, view.w), max.h / Math.max(1, view.h))));
  const shown = !playback && backOn && !!backdrop && backdrop.w === w && backdrop.h === h;
  useEffect(() => { paintOfficeCanvas(boardRef.current, playback ?? editor.layer()); }, [editor, playback, state.rev, state.cur, w, h]);
  useEffect(() => { paintOfficeCanvas(backRef.current, shown ? backdrop : null); }, [backdrop, shown, w, h]);
  // 편집기가 열리면 그림판에 포커스를 둔다: 도구 키가 바로 듣고, 누르던 키가 사무실 무대(걷기·가구 지우기)로 새지 않는다.
  const hostRef = useRef<HTMLDivElement>(null);
  useEffect(() => { hostRef.current?.focus({ preventScroll: true }); }, []);

  const at = (event: ReactPointerEvent<HTMLDivElement>): [number, number] => {
    const rect = event.currentTarget.getBoundingClientRect();
    return [view.x + Math.floor((event.clientX - rect.left) / Math.max(1, rect.width) * view.w), view.y + Math.floor((event.clientY - rect.top) / Math.max(1, rect.height) * view.h)];
  };
  /** 끌다가 보이는 데(view) 밖으로 나가 있다: 나간 자리에는 그리지 않고, 돌아오면 거기서부터 다시 잇는다. */
  const away = useRef(false);
  const onDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (playback || event.button !== 0) return;
    event.currentTarget.focus({ preventScroll: true });
    const [x, y] = at(event);
    away.current = false;
    if (editor.pointerDown(x, y)) event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!(event.buttons & 1)) return;
    const [x, y] = at(event);
    if (!guide?.view) { editor.pointerMove(x, y); return; }
    const nearX = Math.max(view.x, Math.min(view.x + view.w - 1, x)), nearY = Math.max(view.y, Math.min(view.y + view.h - 1, y));
    const out = nearX !== x || nearY !== y;
    if (state.tool === 'select') { editor.pointerMove(nearX, nearY); return; }
    if (!out || !away.current) editor.pointerMove(nearX, nearY, away.current);
    away.current = out;
  };
  const place = (rect: OfficePixelRect): CSSProperties => ({ left: rect.x * cell, top: rect.y * cell, width: rect.w * cell, height: rect.h * cell });
  const style = { width: view.w * cell, height: view.h * cell, '--office-px-cell': `${cell}px` } as CSSProperties;
  return (
    <div className="office-px-frame">
      <div
        ref={hostRef}
        className="office-px-board"
        style={style}
        role="application"
        tabIndex={0}
        aria-label={`그림판 ${w}×${h}점. 마우스로 그립니다.`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={() => editor.pointerUp()}
        onPointerCancel={() => editor.pointerCancel()}
        onLostPointerCapture={() => editor.pointerCancel()}
      >
        <div className="office-px-sheet" style={{ left: -view.x * cell, top: -view.y * cell, width: w * cell, height: h * cell }}>
          <canvas ref={backRef} className="office-px-layer" width={w} height={h} style={{ opacity: shown ? backStrength : 0 }} aria-hidden="true" />
          <canvas ref={boardRef} className="office-px-layer" width={w} height={h} aria-hidden="true" />
          {!playback && cover && <OfficePixelCover pixels={cover} />}
          {!playback && <div className="office-px-grid" data-wide={(guide && cell < 7) || undefined} aria-hidden="true" />}
          {!playback && guide && !guide.view && <div className="office-px-body" style={place(guide.body)} aria-hidden="true" />}
          {!playback && guide && guide.seat !== null && <div className="office-px-seat" style={place({ ...guide.body, y: guide.seat, h: 0 })} aria-hidden="true"><span>의자</span></div>}
          {!playback && state.mirror && !state.side && <div className="office-px-axis" aria-hidden="true" />}
          {!playback && selection && <div className="office-px-sel" style={place(selection)} aria-hidden="true" />}
        </div>
      </div>
    </div>
  );
}

/** 색 값(#rrggbb)을 직접 적는 칸. Enter 나 칸을 떠날 때 맞는 값이면 그 색을 고른다. */
function HexField({ value, onPick }: { value: string; onPick: (hex: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  const commit = () => {
    const text = draft.trim().toLowerCase(), hex = /^#?[0-9a-f]{6}$/.test(text) ? (text.startsWith('#') ? text : `#${text}`) : '';
    if (hex) onPick(hex); else setDraft(value);
  };
  return (
    <input
      className="office-px-hex" value={draft} aria-label="색 값(#rrggbb)" spellCheck={false} maxLength={7}
      onChange={(event) => setDraft(event.currentTarget.value)}
      onBlur={commit}
      onKeyDown={(event) => { if (event.code === 'Enter' || event.code === 'NumpadEnter') commit(); }}
    />
  );
}

/**
 * 색 판(채도 · 밝기)과 색상 띠, 색 값 칸. 도트 편집기 밖(시선 편집 — ui/OfficeEyes.tsx)에서도 같은 것을 쓰도록 고른 값을 넘기기만 한다.
 * onHsv 는 끄는 동안 계속 온다 — 고를 때마다 저장하는 곳에 바로 잇지 않는다.
 */
export function OfficeColorBoard({ hsv, color, onHsv, onPick }: { hsv: readonly [number, number, number]; color: string; onHsv: (h: number, s: number, v: number) => void; onPick: (hex: string) => void }) {
  const [h, s, v] = hsv;
  const onSv = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.type === 'pointerdown') { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); } else if (!(event.buttons & 1)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    onHsv(h, clamp01((event.clientX - rect.left) / Math.max(1, rect.width)), 1 - clamp01((event.clientY - rect.top) / Math.max(1, rect.height)));
  };
  const onHue = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.type === 'pointerdown') { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); } else if (!(event.buttons & 1)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    onHsv(clamp01((event.clientX - rect.left) / Math.max(1, rect.width)) * 360, s, v);
  };
  const svKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 0.1 : 0.02;
    const move: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const by = move[event.code];
    if (!by) return;
    event.preventDefault();
    onHsv(h, s + by[0], v + by[1]);
  };
  const hueKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 30 : 3;
    const by = event.code === 'ArrowLeft' || event.code === 'ArrowDown' ? -step : event.code === 'ArrowRight' || event.code === 'ArrowUp' ? step : 0;
    if (!by) return;
    event.preventDefault();
    onHsv(h + by, s, v);
  };
  return (
    <div className="office-px-color">
      <div
        className="office-px-sv" role="slider" tabIndex={0} aria-label="채도와 밝기"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s * 100)} aria-valuetext={`채도 ${Math.round(s * 100)}%, 밝기 ${Math.round(v * 100)}%`}
        style={{ backgroundColor: `hsl(${Math.round(h)} 100% 50%)`, backgroundImage: 'linear-gradient(to top, #000, rgba(0,0,0,0)), linear-gradient(to right, #fff, rgba(255,255,255,0))' }}
        onPointerDown={onSv} onPointerMove={onSv} onKeyDown={svKey}
      >
        <i className="office-px-knob" style={{ left: `${s * 100}%`, top: `${(1 - v) * 100}%` }} />
      </div>
      <div
        className="office-px-hue" role="slider" tabIndex={0} aria-label="색상" aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(h)}
        style={{ backgroundImage: 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)' }}
        onPointerDown={onHue} onPointerMove={onHue} onKeyDown={hueKey}
      >
        <i className="office-px-knob" style={{ left: `${h / 360 * 100}%` }} />
      </div>
      <div className="office-px-now">
        <span className="office-px-chip" style={{ background: color }} aria-hidden="true" />
        <HexField value={color} onPick={onPick} />
      </div>
    </div>
  );
}

/** 색 견본 묶음(기본 색 24개 · 내 색). 도트 편집기 밖에서도 같은 것을 쓴다. */
export function OfficeColorPalette({ label, colors, value, onPick }: { label: string; colors: readonly string[]; value: string; onPick: (hex: string) => void }) {
  return (
    <div className="office-px-pal" role="group" aria-label={label}>
      {colors.map((hex) => (
        <button key={hex} type="button" className="office-deco-sw" style={{ background: hex }} aria-label={`${label} ${hex}`} aria-pressed={value === hex} onClick={() => onPick(hex)} />
      ))}
    </div>
  );
}

export interface OfficePixelPaneProps {
  editor: OfficePixelEditor;
  /** '내 색'을 여기서 읽는다. */
  art: OfficeArtStore;
  /** 그림판 뒤에 흐리게 비출 그림(뼈대 뒷판). 없으면 그 조절이 보이지 않는다. */
  backdrop?: OfficePixels | null;
  /** 캐릭터의 네 방향을 먼저 옷장에 보관한다. 실패하면 지금 그린 내용을 건드리지 않는다. */
  onTrace?: () => boolean;
  /**
   * 보관하지 못한 까닭(onTrace 가 false 일 때 단추 곁에 보인다 — 그 곁의 '그래도 바꾸기'는 보관 없이 밑그림으로 바꾼다).
   * 주지 않으면 까닭 없이 '옷장에 보관하지 못했어요.'다.
   */
  traceWhy?: () => string;
  poses?: ReadonlyArray<{ key: string; name: string }>;
  /** 애니메이션에서만 비추는 이웃 키와 재생 중 프레임. 편집 중인 그림과 섞지 않는다. */
  onion?: OfficePixels | null;
  onionOpacity?: number;
  playback?: OfficePixels | null;
  /**
   * 그림판 바로 위에 끼울 것(캐릭터의 포즈 단추). 그림에 따라 나타났다 사라지는 것은 여기에 두지 않는다 — 그림판이 그 높이만큼
   * 밀려, 긋던 획이 어긋난다(빈 포즈에 첫 점을 찍는 순간 안내 한 줄이 사라져 그림판이 25px 올라갔다).
   */
  above?: ReactNode;
  /** 편집기가 할 말이 없을 때 알림 줄(그림판 아래 — 자리가 늘 잡혀 있다)에 띄울 한 줄. */
  hint?: string;
  /**
   * 그림판이 차지할 수 있는 가장 큰 크기(화면 점). 주지 않으면 예전 그대로다(256×384). 꾸미기 패널을 크게 볼 때 그 폭에 맞춰 넘긴다
   * (ui/OfficePanelSize.tsx) — 점 하나는 여기에 들어가는 가장 큰 정수 배다.
   */
  boardMax?: { w: number; h: number };
  /** 그림판의 안내선과 보이는 데(동작 탭). 주지 않으면 그림 전체를 안내선 없이 보인다. */
  guide?: OfficeBoardGuide;
  /** 그림이 얹힐 몸(표정 · 모자 — ui/OfficeWearTab.tsx): 뼈대 뒷판 자리에 그대로 진하게 보인다. 진하기는 줄일 수 있다. */
  body?: OfficePixels;
  /** 그림 위에 얹어 보일 것(동작 탭의 표정과 모자). 재생 중에는 보이지 않는다(그때는 playback 이 다 얹은 그림이다). */
  cover?: OfficePixels | null;
  /** 또렷한 소품의 64점 판이다(ui/OfficeMyDeskPanel.tsx): 그림판이 더 크고 붓 굵기가 1·2·4·8이다. 주지 않으면 예전 그대로다. */
  fine?: boolean;
  /** 점 하나의 가장 작은 크기(화면 점). 주지 않으면 2(예전 그대로). 모니터 낙서(256점 폭)는 작은 창에서 1까지 준다. */
  minCell?: number;
  /**
   * 되돌리기 · 다시 하기를 그림판 밖의 기록이 맡을 때(동작 탭 — 칸을 옮겨도 남는 동작마다의 기록, ui/OfficeAnimator.tsx).
   * 주지 않으면 편집기의 기록이다(예전 그대로).
   */
  history?: OfficePixelHistory;
  /**
   * 밑그림을 기억해 둘 계정(내 캐릭터 — onTrace 와 함께 준다). 주면 패널을 닫았다 열어도, 사무실 화면을 나갔다 와도 이 창을 닫기 전까지
   * 밑그림이 남는다(domain/officePixelEditor.ts 의 officeTraceRestore — 파일에는 적지 않는다). 주지 않으면 이 그림판이 떠 있는 동안만이다.
   * 계정이 바뀌면 그림판을 새로 띄운다(key) — 앞 계정의 밑그림을 다음 계정 몫으로 적지 않게.
   */
  traceKey?: string;
}

/** 그림판 밖의 되돌리기 기록. */
export interface OfficePixelHistory { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void }

export function OfficePixelPane({ editor, art, backdrop = null, onTrace, traceWhy, poses, onion, onionOpacity = 0.75, playback, above, hint = '', fine = false, boardMax = fine ? FINE_MAX : BOARD_MAX, minCell = 2, guide, body, cover, history, traceKey }: OfficePixelPaneProps) {
  const state = useSyncExternalStore(editor.subscribe, editor.getState);
  const mine = useSyncExternalStore(art.subscribe, art.getState).colors;
  const [backOn, setBackOn] = useState(true);
  const [backStrength, setBackStrength] = useState(body ? 1 : 0.35);
  // 밑그림('현재 그림을 밑그림으로'): 원본은 옷장에 자동 보관되어 있다(보관하지 못해 '그래도 바꾸기'로 바꿨으면 그림판의 되돌리기에만 남는다).
  const keep = onTrace && traceKey !== undefined ? traceKey : null;
  const [traces, setTraces] = useState<Readonly<Record<string, OfficePixels>>>(() => (keep === null ? {} : officeTraceRestore(keep).traces));
  const [showTrace, setShowTrace] = useState(() => keep !== null && officeTraceRestore(keep).show);
  useEffect(() => { if (keep !== null) officeTraceSave(keep, { traces, show: showTrace }); }, [keep, traces, showTrace]);
  const [copied, setCopied] = useState('');
  const canUndo = history ? history.canUndo : state.canUndo, canRedo = history ? history.canRedo : state.canRedo;
  const undo = () => { if (!canUndo) return; if (history) history.undo(); else editor.undo(); };
  const redo = () => { if (!canRedo) return; if (history) history.redo(); else editor.redo(); };
  const pose = poses?.find((item) => item.key === state.cur)?.name;
  const source = pose + (state.selection ? ' 선택' : ' 그림');
  const activeLayer = editor.layer();
  const trace = traces[state.cur];
  // 밑그림으로 바꾸려 했지만 옷장에 보관하지 못한 까닭(곁에 '그래도 바꾸기'가 선다). 다른 방향으로 가면 풀린다.
  const [traceStuck, setTraceStuck] = useState<string | null>(null);
  useEffect(() => { setTraceStuck(null); }, [state.cur]);
  /** force: 옷장에 보관하지 못했어도 바꾼다('그래도 바꾸기' — 지금 그림은 되돌리기와 밑그림에만 남는다). */
  const startTrace = (force = false) => {
    const layer = editor.layer();
    if (!layer || !poses || officePoseEmpty(layer)) return;
    if (!force && !onTrace?.()) { setTraceStuck(traceWhy?.() || '옷장에 보관하지 못했어요.'); return; }
    setTraceStuck(null);
    // 네 방향을 고정한다. 이미 따라 그리고 있는 다른 방향의 밑그림은 남겨 둔다.
    const next = { ...traces };
    for (const item of poses) {
      const original = editor.layerOf(item.key);
      if (original && (item.key === state.cur || !next[item.key])) next[item.key] = cloneOfficePixels(original);
    }
    setTraces(next);
    setShowTrace(true);
    setBackOn(true);
    editor.setTool('pen');
    editor.replaceAll({ [state.cur]: createOfficePixels(layer.w, layer.h) }, force
      ? '흐린 그림 위에 그려 보세요. 원본은 옷장에 없어요 — 패널을 닫기 전까지만 되돌리기로 되살릴 수 있어요.'
      : '원본은 옷장에 있어요. 흐린 그림 위에 그려 보세요.');
  };
  const pasteTo = (key: string) => {
    if (!state.canPaste) return;
    editor.setPose(key);
    // 옆모습을 하나만 골라 붙여넣을 때 반대 방향의 원본까지 뒤집혀 덮어써지지 않게 한다. 끈 채로 두고 그렇다고 알린다 — 다시 켜 두면
    // 다음 획에서 반대쪽이 통째로 덮인다.
    const unlink = (key === 'L' || key === 'R') && state.link;
    if (unlink) editor.toggleLink();
    editor.paste(unlink ? '‘반대쪽에도 같이’를 껐어요. 다시 켜면 다음 획부터 반대쪽이 이 그림을 뒤집은 것으로 바뀌어요.' : '');
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (playback) return;
    // 글자 칸과 조절 막대는 자기 키를 스스로 쓴다.
    if ((event.target as HTMLElement).closest('input,select,textarea,[role="slider"]')) return;
    // 그림판 밖의 기록이 되돌리기를 맡으면 Ctrl+Z · Ctrl+Y · Ctrl+Shift+Z 도 그 기록으로 간다.
    if (history && (event.ctrlKey || event.metaKey) && !event.altKey && (event.code === 'KeyZ' || (event.code === 'KeyY' && !event.shiftKey))) {
      event.preventDefault();
      event.stopPropagation();
      if (event.code === 'KeyZ' && !event.shiftKey) undo(); else redo();
      return;
    }
    if (poses && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey) {
      if (event.code === 'KeyC' || (event.code === 'KeyX' && state.selection)) setCopied(source);
      if (event.code === 'KeyV' && state.canPaste) {
        pasteTo(state.cur);
        event.preventDefault();
        event.stopPropagation();
        return;
      }
    }
    if (!event.ctrlKey && !event.metaKey && !event.altKey) {
      const tool = TOOLS.find((item) => item.code === event.code);
      if (tool) { editor.setTool(tool.tool); event.preventDefault(); return; }
    }
    if (editor.key({ code: event.code, ctrlKey: event.ctrlKey, metaKey: event.metaKey, altKey: event.altKey, shiftKey: event.shiftKey })) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  if (!state.open) return null;
  return (
    // tabIndex -1: 안쪽의 글자나 빈 데를 눌러도 포커스가 이 안에 남는다(밖으로 나가면 키가 무대로 간다).
    <div className={fine ? 'office-px office-px--fine' : 'office-px'} data-office-keys="" tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="office-px-tools" role="group" aria-label="도구">
        {TOOLS.map((item) => (
          <button key={item.tool} type="button" className="office-px-tool" aria-pressed={state.tool === item.tool} onClick={() => editor.setTool(item.tool)}>
            {item.name} <kbd>{item.label}</kbd>
          </button>
        ))}
      </div>
      <div className="office-deco-row">
        <span className="office-px-label">굵기</span>
        {(fine ? FINE_SIZES : SIZES).map((size) => (
          <button key={size} type="button" className="office-px-size" aria-label={`붓 굵기 ${size}`} aria-pressed={state.size === size} onClick={() => editor.setSize(size)}>
            <i style={fine ? { width: size * 2 + 2, height: size * 2 + 2 } : { width: size * 3 + 1, height: size * 3 + 1 }} />
          </button>
        ))}
        {state.side
          ? <button type="button" className="office-deco-btn" aria-pressed={state.link} onClick={() => editor.toggleLink()}>반대쪽에도 같이</button>
          : <button type="button" className="office-deco-btn" aria-pressed={state.mirror} onClick={() => editor.toggleMirror()}>좌우 대칭</button>}
      </div>
      {above}
      {poses && (
        <div className="office-char-copy">
          <button type="button" className="office-deco-btn" title={source + ' 복사 (Ctrl+C)'}
            onClick={() => { editor.copy(); setCopied(source); }}>{source} 복사</button>
          <span>{copied && <b>{copied}</b>}붙여넣기 →</span>
          <div className="office-deco-steps" role="group" aria-label="붙여넣을 방향">
            {/* 위의 포즈 단추와 헷갈리지 않게 '…에'로 적는다(누르면 그 방향에 붙인다). */}
            {poses.map(({ key, name }) => (
              <button type="button" key={key} className="office-deco-step" aria-disabled={!state.canPaste}
                aria-label={name + '에 붙여넣기'} title={state.canPaste ? copied + '을 ' + name + '에 붙여넣기' : '먼저 그림을 복사하세요'}
                onClick={() => pasteTo(key)}>{name}에</button>
            ))}
          </div>
        </div>
      )}
      {/* 색 견본은 그림판 바로 옆에 세로로 둔다: 그리는 동안 패널을 내리지 않고 색을 바꾼다. */}
      <div className="office-px-stage" data-onion={!!onion || undefined}>
        <Board editor={editor} backdrop={onion ?? (showTrace && trace ? trace : body ?? backdrop)} backOn={backOn} backStrength={onion ? onionOpacity : backStrength} playback={playback} max={boardMax} least={minCell} guide={guide} cover={cover} />
        <OfficeColorPalette label="기본 색" colors={OFFICE_BASE_COLORS} value={state.color} onPick={(hex) => editor.setColor(hex)} />
        {mine.length > 0 && <OfficeColorPalette label="내 색" colors={mine} value={state.color} onPick={(hex) => editor.setColor(hex)} />}
      </div>
      {backdrop && onTrace && (
        <div className="office-char-trace">
          <div className="office-deco-row">
            <button type="button" className="office-deco-btn" onClick={() => startTrace()}
              aria-disabled={!activeLayer || officePoseEmpty(activeLayer)}>현재 그림을 밑그림으로</button>
            <span>옷장에 보관 후 {pose}만 비워요.</span>
          </div>
          {traceStuck !== null && (
            <>
              <p className="office-deco-note" role="alert">{traceStuck} 그래도 바꾸면 지금 그림은 패널을 닫기 전까지만 되돌리기로 되살릴 수 있어요.</p>
              <div className="office-deco-row">
                <button type="button" className="office-deco-btn" onClick={() => startTrace(true)}>그래도 바꾸기</button>
              </div>
            </>
          )}
          <div className="office-deco-row">
            <div className="office-deco-steps" role="group" aria-label="밑그림">
              <button type="button" className="office-deco-step" aria-pressed={!backOn} onClick={() => setBackOn(false)}>끔</button>
              <button type="button" className="office-deco-step" aria-pressed={backOn && !(showTrace && trace)}
                onClick={() => { setBackOn(true); setShowTrace(false); }}>뼈대</button>
              <button type="button" className="office-deco-step" aria-disabled={!trace} aria-pressed={backOn && showTrace && !!trace}
                onClick={() => { if (!trace) return; setBackOn(true); setShowTrace(true); }}>내 그림</button>
            </div>
            <input type="range" className="office-px-range" min={5} max={95} step={5} value={Math.round(backStrength * 100)}
              aria-label="밑그림 농도" aria-valuetext={Math.round(backStrength * 100) + '%'} aria-disabled={!backOn}
              onChange={(event) => { if (backOn) setBackStrength(event.currentTarget.valueAsNumber / 100); }} />
            <span>{backOn ? Math.round(backStrength * 100) : 0}%</span>
          </div>
        </div>
      )}
      {(body ?? backdrop) && !onTrace && (
        <div className="office-deco-row">
          <label className="office-px-check">
            <input type="checkbox" checked={backOn} onChange={(event) => setBackOn(event.currentTarget.checked)} /> {body ? '몸 보이기' : '뼈대 뒷판'}
          </label>
          <input
            type="range" className="office-px-range" min={10} max={body ? 100 : 80} step={5} value={Math.round(backStrength * 100)} aria-disabled={!backOn} aria-label={body ? '몸 진하기' : '뼈대 뒷판 진하기'}
            onChange={(event) => { if (backOn) setBackStrength(Number(event.currentTarget.value) / 100); }}
          />
        </div>
      )}
      <p className="office-px-say" role="status">{state.message || hint}</p>
      <div className="office-deco-row">
        {/* 할 것이 없을 때도 단추를 끄지 않고 흐리게만 한다: 꺼진 단추는 포커스를 잃어, 누르던 손의 다음 키가 사무실 무대로 샌다. */}
        <button type="button" className="office-deco-btn" aria-disabled={!canUndo} onClick={undo}>되돌리기</button>
        <button type="button" className="office-deco-btn" aria-disabled={!canRedo} onClick={redo}>다시 하기</button>
        {/* 무엇을 나르는지 이름으로: 그림판의 점(고른 부분이 있으면 그것만). 동작 탭의 '키 복사'(칸 통째)와 다르다. */}
        {!poses && <button type="button" className="office-deco-btn" onClick={() => editor.copy()}>{state.selection ? '고른 부분 복사' : '그림 복사'}</button>}
        {!poses && <button type="button" className="office-deco-btn" aria-disabled={!state.canPaste} onClick={() => { if (state.canPaste) editor.paste(); }}>그림 붙여넣기</button>}
        <button type="button" className="office-deco-btn" onClick={() => editor.flip()}>좌우 뒤집기</button>
        <button type="button" className="office-deco-btn" onClick={() => editor.clear()}>비우기</button>
      </div>
      <OfficeColorBoard hsv={state.hsv} color={state.color} onHsv={(h, s, v) => editor.setHsv(h, s, v)} onPick={(hex) => editor.setColor(hex)} />
      <p className="office-deco-help">그림판 {fine ? '아래' : '옆'}의 두 줄은 기본 색 24개입니다. 여기서 고른 다른 색으로 그리면 그 옆에 &lsquo;내 색&rsquo;으로 12개까지 모입니다.</p>
      <dl className="office-deco-keys">
        <dt>선택</dt><dd>네모를 끌어 고른 뒤, 끌거나 방향키로 옮기기</dd>
        <dt>복사</dt><dd><kbd>Ctrl</kbd>+<kbd>C</kbd> · 붙여넣기 <kbd>Ctrl</kbd>+<kbd>V</kbd></dd>
        <dt>되돌리기</dt><dd><kbd>Ctrl</kbd>+<kbd>Z</kbd> · 다시 하기 <kbd>Ctrl</kbd>+<kbd>Y</kbd></dd>
      </dl>
    </div>
  );
}
