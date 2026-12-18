/**
 * 내 캐릭터 → 시선 탭. 방향마다 두 눈의 '움직일 테두리'(영역)와 그 안의 눈동자를 그린다(domain/eyeStore.ts).
 *
 * 다른 그림판(그림 · 동작 탭의 도트 편집기)과 같게 맞춘 것: 방향 순서(앞 · 뒤 · 왼쪽 · 오른쪽), 도구 이름과 글자 단축키
 * (영역 M · 연필 B · 지우개 E · 색 뽑기 I), 되돌리기 · 다시 하기 50단계(Ctrl+Z · Ctrl+Y · Ctrl+Shift+Z), 색(기본 색 24개 · 내 색 · 색 판).
 * 저장은 바꿀 때마다 이 PC 에 저절로 된다 — 저장 상태와 '다시 저장'은 패널의 '보관' 묶음(ui/OfficeCharPanel.tsx)이 세 탭 같은 자리에 보인다.
 * 막대를 끄는 동안의 바꿈은 한 단계로 되돌린다. 눈 바탕색은 '지금 색으로'를 누를 때 한 번 저장한다(색을 고르는 동안에는 저장하지 않는다).
 * 저장하는 모양(영역 · 이동 범위 · 바탕색 · 눈동자)과 그 검사(decodeOfficeEyes)는 그대로다 — 같이 있는 동료의 옛 앱도 그대로 읽는다.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { OfficeFacing } from '@/shared/officeLayout';
import { eyeStore, eyesOverlap, previewEyes } from '../domain/eyeStore';
import type { EyeArea, EyePair } from '../domain/eyeStore';
import type { OfficeArtStore } from '../domain/officeArtStore';
import { officeMotionDrawing } from '../domain/officeMotion';
import { OFFICE_BASE_COLORS } from '../domain/officePixelEditor';
import { officeHexToRgba, officeHsvToRgb, officeRgbToHex, officeRgbToHsv } from '../domain/officePixelEdit';
import type { OfficePixels } from '../domain/officePixels';
import { officeArtShown } from '../domain/officeSprite';
import { OfficeColorBoard, OfficeColorPalette, paintOfficeCanvas } from './OfficePixelPane';
import './office-eyes.css';

const DIRECTIONS = [['D', '앞'], ['U', '뒤'], ['L', '왼쪽'], ['R', '오른쪽']] as const;
const TOOLS = [
  { tool: 'region', name: '영역', code: 'KeyM', label: 'M' },
  { tool: 'draw', name: '연필', code: 'KeyB', label: 'B' },
  { tool: 'erase', name: '지우개', code: 'KeyE', label: 'E' },
  { tool: 'pick', name: '색 뽑기', code: 'KeyI', label: 'I' },
] as const;
const FIRST_COLOR = '#191925';
type Tool = typeof TOOLS[number]['tool'];
type Hsv = readonly [number, number, number];
type Point = { x: number; y: number };
type Side = 0 | 1;
type Drag = { first: Point; last: Point; area: EyeArea; mode: Tool; index: Side };
const contains = (area: EyeArea | null, p: Point) => !!area && p.x >= area.x && p.y >= area.y && p.x < area.x + area.w && p.y < area.y + area.h;
const hsvOf = (hex: string, was?: Hsv): Hsv => {
  const [r, g, b] = officeHexToRgba(hex), hsv = officeRgbToHsv(r, g, b);
  // 무채색이면 색상 띠의 자리를 그대로 둔다(도트 편집기와 같다).
  if (was && (hsv[1] === 0 || hsv[2] === 0)) hsv[0] = was[0];
  return hsv;
};

function rectangle(first: Point, point: Point, previous: EyeArea | null): EyeArea {
  const x = Math.min(first.x, point.x), y = Math.min(first.y, point.y);
  const w = Math.abs(first.x - point.x) + 1, h = Math.abs(first.y - point.y) + 1;
  const area: EyeArea = { x, y, w, h, rangeX: w - 1, rangeY: h - 1, pupil: {}, fill: previous?.fill ?? null };
  // 경계를 넓힐 때 겹치는 곳에 그려 둔 눈동자는 그 자리를 지킨다.
  if (previous) for (const [key, color] of Object.entries(previous.pupil)) {
    const p = { x: previous.x + Number(key) % previous.w, y: previous.y + Math.floor(Number(key) / previous.w) };
    if (contains(area, p)) area.pupil[(p.y - y) * w + p.x - x] = color;
  }
  return area;
}

function ink(area: EyeArea, from: Point, to: Point, color: string | null): EyeArea {
  const pupil = { ...area.pupil };
  const steps = Math.max(1, Math.abs(from.x - to.x), Math.abs(from.y - to.y));
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(from.x + (to.x - from.x) * i / steps);
    const y = Math.round(from.y + (to.y - from.y) * i / steps);
    if (!contains(area, { x, y })) continue;
    const key = (y - area.y) * area.w + x - area.x;
    if (color) pupil[key] = color;
    else delete pupil[key];
  }
  return { ...area, pupil };
}

/** 무대에서 사용을 켜기 전에도 확인할 수 있는 미리 보기. 그림판의 기준 위치는 따라 움직이지 않는다. */
function FollowPreview({ pixels, pair }: { pixels: OfficePixels; pair: EyePair }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cursor = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const render = () => paintOfficeCanvas(canvas.current, previewEyes(pixels, pair, cursor.current.x, cursor.current.y));
    const follow = (event: globalThis.PointerEvent) => {
      const box = canvas.current?.getBoundingClientRect();
      if (!box) return;
      const x = event.clientX - box.left - box.width / 2, y = event.clientY - box.top - box.height * 0.37;
      const length = Math.max(70, Math.hypot(x, y));
      cursor.current = { x: x / length, y: y / length };
      render();
    };
    render();
    window.addEventListener('pointermove', follow);
    return () => window.removeEventListener('pointermove', follow);
  }, [pixels, pair]);
  return <canvas ref={canvas} width={pixels.w} height={pixels.h} role="img" aria-label="시선 미리보기" />;
}

export function OfficeEyes({ art }: { art: OfficeArtStore }) {
  const state = useSyncExternalStore(eyeStore.subscribe, eyeStore.getState);
  const drawn = useSyncExternalStore(art.subscribe, art.getState);
  const [dir, setDir] = useState<OfficeFacing>('D');
  const [index, setIndex] = useState<Side>(0);
  const [tool, setTool] = useState<Tool>('region');
  const [color, setColor] = useState(FIRST_COLOR);
  const [hsv, setHsv] = useState<Hsv>(() => hsvOf(FIRST_COLOR));
  const [zoom, setZoom] = useState(true);
  // '처음으로'를 한 번 눌렀다. 한 번 더 누르면 한다. 다른 데로 가면 풀린다.
  const [doomed, setDoomed] = useState(false);
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState<EyeArea | null>(null);
  const drag = useRef<Drag | null>(null);
  // 막대를 한 번 끄는 동안(누르고 뗄 때까지)의 바꿈을 되돌리기 한 단계로 묶는 번호.
  const run = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pair: EyePair = useMemo(() => {
    const areas: EyePair = [...state.poses[dir]];
    if (draft) areas[index] = draft;
    return areas;
  }, [state.poses, dir, draft, index]);
  const current = pair[index];
  const base = useMemo(() => officeArtShown(drawn.avatar)[dir], [drawn.avatar, drawn.rev, dir]);
  const centered = useMemo(() => previewEyes(base, pair, 0, 0), [base, pair]);
  useEffect(() => paintOfficeCanvas(canvas.current, centered), [centered, drawn.rev]);
  // 이 탭이 열려 있는 동안은 바뀐 시선을 같이 있는 사람에게 보내지 않고 모아 둔다(닫으면 한 번 — domain/officeMotion.ts).
  useEffect(() => {
    officeMotionDrawing(true);
    return () => officeMotionDrawing(false);
  }, []);
  const box = zoom ? { x: 4, y: 4, w: 24, h: 22 } : { x: 0, y: 0, w: base.w, h: base.h };
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const r = event.currentTarget.getBoundingClientRect();
    return {
      x: box.x + Math.max(0, Math.min(box.w - 1, Math.floor((event.clientX - r.left) * box.w / r.width))),
      y: box.y + Math.max(0, Math.min(box.h - 1, Math.floor((event.clientY - r.top) * box.h / r.height))),
    };
  };
  /** 여기서 고른 다른 색을 썼다: 그림판처럼 '내 색'에 모은다. */
  const used = (hex: string | null) => { if (hex && !OFFICE_BASE_COLORS.includes(hex)) art.noteColor(hex); };
  /** group: 막대를 끄는 동안처럼 이어서 오는 바꿈은 같은 이름으로 보내 되돌리기 한 단계로 모은다. */
  const persist = (area: EyeArea | null, i: Side = index, group = '') => {
    const other = state.poses[dir][1 - i];
    setDoomed(false);
    if (area && other && eyesOverlap(area, other)) { setNotice('두 눈의 영역은 겹치지 않게 그려 주세요.'); return false; }
    if (!eyeStore.setArea(dir, i, area, group)) {
      // 읽지 못한 저장본은 덮어쓰지 않는다(쓰지 못한 것은 '보관'의 '다시 저장'이 다시 쓴다).
      if (eyeStore.getState().failed === 'read') setNotice('저장해 둔 시선을 읽지 못해 지금은 고칠 수 없어요. 위의 ‘처음으로’를 두 번 누르면 새로 시작해요.');
      return false;
    }
    setNotice('');
    return true;
  };
  const choose = (side: Side, direction: OfficeFacing = dir) => {
    drag.current = null;
    setDraft(null);
    setDir(direction);
    setIndex(side);
    setTool(state.poses[direction][side] ? 'draw' : 'region');
    setNotice('');
    setDoomed(false);
  };
  const canUndo = eyeStore.canUndo(), canRedo = eyeStore.canRedo();
  /** 되돌리기 · 다시 하기: 그 바꿈이 있던 방향과 눈으로 가서 보여 준다. */
  const travel = (redo: boolean) => {
    if (redo ? !eyeStore.canRedo() : !eyeStore.canUndo()) return;
    drag.current = null;
    setDraft(null);
    const at = redo ? eyeStore.redo() : eyeStore.undo();
    if (!at) return;
    setDir(at.dir);
    setIndex(at.index);
    if (!eyeStore.getState().poses[at.dir][at.index]) setTool('region');
    setDoomed(false);
    setNotice(redo ? '한 단계 다시 했어요.' : '한 단계 되돌렸어요.');
  };
  const pickColor = (hex: string) => {
    setHsv((was) => hsvOf(hex, was));
    setColor(hex);
    setTool('draw');
    setNotice('');
  };
  const pickHsv = (h: number, s: number, v: number) => {
    const clamp = (value: number, max: number) => (Number.isFinite(value) ? Math.max(0, Math.min(max, value)) : 0);
    const next: Hsv = [clamp(h, 359.999), clamp(s, 1), clamp(v, 1)];
    const [r, g, b] = officeHsvToRgb(next[0], next[1], next[2]);
    setHsv(next);
    setColor(officeRgbToHex(r, g, b));
    setTool('draw');
  };
  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.isPrimary || drag.current) return;
    const p = point(event);
    setNotice('');
    setDoomed(false);
    if (tool === 'pick') {
      const offset = (p.y * base.w + p.x) * 4, data = centered.data;
      if (data[offset + 3]) pickColor(officeRgbToHex(data[offset], data[offset + 1], data[offset + 2]));
      else setNotice('투명한 곳이에요. 색이 있는 점을 눌러 주세요.');
      return;
    }
    const side = tool !== 'region' && contains(pair[1 - index], p) ? (index === 0 ? 1 : 0) : index;
    const selected = pair[side];
    if (tool !== 'region' && !contains(selected, p)) { setNotice('먼저 눈 영역을 정하고 그 안에 그려 주세요.'); return; }
    const area = tool === 'region' ? rectangle(p, p, selected) : ink(selected!, p, p, tool === 'draw' ? color : null);
    setIndex(side);
    drag.current = { first: p, last: p, area, mode: tool, index: side };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraft(area);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current;
    if (!held || !event.isPrimary) return;
    const p = point(event);
    if (held.last.x === p.x && held.last.y === p.y) return;
    held.area = held.mode === 'region' ? rectangle(held.first, p, state.poses[dir][held.index])
      : ink(held.area, held.last, p, held.mode === 'draw' ? color : null);
    held.last = p;
    setDraft(held.area);
  };
  const cancel = () => { drag.current = null; setDraft(null); };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current;
    if (!held || !event.isPrimary) return;
    move(event);
    cancel();
    if (!persist(held.area, held.index)) return;
    if (held.mode === 'draw') used(color);
    if (held.mode === 'region') setTool('draw');
  };
  /** 되돌리기 · 다시 하기와 도구 글자. 글자를 치는 칸에서는 그 칸의 것이다. */
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing) return;
    const node = event.target as HTMLElement;
    if (node.closest('input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable=true]')) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (event.code === 'KeyZ' || (event.code === 'KeyY' && !event.shiftKey))) {
      event.preventDefault();
      event.stopPropagation();
      travel(!(event.code === 'KeyZ' && !event.shiftKey));
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const pick = TOOLS.find((item) => item.code === event.code);
    if (!pick) return;
    event.preventDefault();
    setTool(pick.tool);
    setNotice('');
  };
  const clearArea = () => {
    if (!current) return;
    if (persist(null)) setTool('region');
  };
  const restart = () => {
    if (!doomed) { setDoomed(true); return; }
    setDoomed(false);
    if (eyeStore.reset()) { choose(0, 'D'); setTool('region'); setNotice('시선을 처음 상태로 되돌렸어요.'); }
  };
  const hint = tool === 'region' ? '눈동자가 움직일 테두리를 마우스로 드래그하세요.'
    : tool === 'draw' ? '테두리 안에 눈동자를 그리세요. 옆 미리보기에서 움직여요.'
    : tool === 'erase' ? '눈동자만 지워요. 원래 캐릭터는 그대로 남아요.' : '그림에서 가져올 색을 누르세요.';

  return (
    <section className="office-eyes" aria-label="시선 편집" data-office-keys="" tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="eye-row">
        <label className="office-px-check"><input type="checkbox" checked={state.enabled}
          onChange={(event) => { eyeStore.setEnabled(event.currentTarget.checked); setNotice(''); }} />마우스 시선 사용</label>
        <button type="button" className="office-deco-btn" aria-pressed={doomed} onClick={restart} onBlur={() => setDoomed(false)}>
          {doomed ? '한 번 더 누르면 지워요' : '처음으로'}
        </button>
      </div>
      {doomed && <p className="office-deco-note" role="alert">네 방향의 눈 영역과 눈동자를 모두 지우고 시선을 꺼요. 되돌릴 수 없어요.</p>}
      <div className="office-deco-steps" role="group" aria-label="시선 방향">
        {DIRECTIONS.map(([key, name]) => <button type="button" className="office-deco-step" key={key}
          data-defined={state.poses[key].some(Boolean) || undefined} aria-pressed={key === dir} onClick={() => choose(0, key)}>{name}</button>)}
      </div>
      <div className="eye-row">
        {([0, 1] as const).map((n) => <button type="button" key={n} aria-pressed={n === index} className="office-deco-btn eye-side"
          data-side={n} onClick={() => choose(n)}>눈 {n + 1}</button>)}
        <button type="button" className="office-deco-btn" aria-disabled={!current} onClick={clearArea}>영역 지우기</button>
        <button type="button" className="office-deco-btn" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>얼굴 확대</button>
      </div>
      <div className="eye-tools" role="group" aria-label="시선 도구">
        {TOOLS.map((item) => <button type="button" className="office-px-tool" key={item.tool}
          aria-pressed={tool === item.tool} onClick={() => { setTool(item.tool); setNotice(''); }}>{item.name} <kbd>{item.label}</kbd></button>)}
      </div>
      <p role="status">{notice || hint}</p>
      <div className="eye-workspace">
        <div className="eye-grid" role="application" tabIndex={0} aria-label="시선 픽셀 그림판" data-full={!zoom || undefined}
          style={{ width: 'calc(var(--eye-cell) * ' + box.w + ')', height: 'calc(var(--eye-cell) * ' + box.h + ')' }}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onLostPointerCapture={cancel}>
          <canvas ref={canvas} width={base.w} height={base.h} style={{
            left: (-box.x / box.w * 100) + '%', top: (-box.y / box.h * 100) + '%', width: (base.w / box.w * 100) + '%', height: (base.h / box.h * 100) + '%',
          }} aria-hidden />
          {pair.map((eye, n) => eye && <i key={n} data-side={n} data-selected={n === index || undefined} style={{
            left: ((eye.x - box.x) / box.w * 100) + '%', top: ((eye.y - box.y) / box.h * 100) + '%',
            width: (eye.w / box.w * 100) + '%', height: (eye.h / box.h * 100) + '%',
          }} />)}
        </div>
        <div className="eye-preview">
          <b>미리보기</b>
          <FollowPreview pixels={base} pair={pair} />
          <span>마우스를 움직여 보세요.</span>
          <span>{current ? current.w + ' × ' + current.h + '점' : '영역 없음'}</span>
          {current && <button type="button" className="office-deco-btn" onClick={() => {
            const k = Math.floor((current.h - 1) / 2) * current.w + Math.floor((current.w - 1) / 2);
            if (persist({ ...current, pupil: { ...current.pupil, [k]: color } })) used(color);
          }}>중앙에 찍기</button>}
        </div>
      </div>
      <div className="eye-row">
        {/* 할 것이 없을 때도 단추를 끄지 않고 흐리게만 한다: 꺼진 단추는 포커스를 잃어, 누르던 손의 다음 키가 사무실 무대로 샌다. */}
        <button type="button" className="office-deco-btn" aria-disabled={!canUndo} onClick={() => travel(false)}>되돌리기</button>
        <button type="button" className="office-deco-btn" aria-disabled={!canRedo} onClick={() => travel(true)}>다시 하기</button>
      </div>
      <div className="eye-colors" role="group" aria-label="눈동자 색">
        <b>눈동자 색</b>
        <OfficeColorPalette label="기본 색" colors={OFFICE_BASE_COLORS} value={color} onPick={pickColor} />
        {drawn.colors.length > 0 && <OfficeColorPalette label="내 색" colors={drawn.colors} value={color} onPick={pickColor} />}
        <OfficeColorBoard hsv={hsv} color={color} onHsv={pickHsv} onPick={pickColor} />
      </div>
      <div className="eye-settings">
        <div className="eye-row">
          <strong>눈 {index + 1} 이동 범위</strong>
          <label className="office-px-check"><input type="checkbox" aria-disabled={!current} checked={!!current?.fill}
            onChange={(event) => { if (current) persist({ ...current, fill: event.currentTarget.checked ? '#ffffff' : null }); }} />바탕색 덮기</label>
          <button type="button" className="office-deco-btn eye-fill" aria-disabled={!current?.fill || current.fill === color}
            title="눈동자 색에서 고른 색을 이 눈의 바탕색으로 써요." onClick={() => {
              if (!current?.fill || current.fill === color) return;
              if (persist({ ...current, fill: color })) used(color);
            }}><i style={{ background: current?.fill ?? 'transparent' }} aria-hidden />지금 색으로</button>
        </div>
        {([['가로', 'rangeX', 'w'], ['세로', 'rangeY', 'h']] as const).map(([label, field, size]) => {
          const off = !current || current[size] === 1;
          return (
            <label key={field} className="eye-row">{label}
              <input type="range" className="office-px-range" aria-label={label + ' 이동 범위'} min={0} max={Math.max(1, (current?.[size] ?? 1) - 1)}
                step={1} value={current?.[field] ?? 0} aria-disabled={off}
                onPointerDown={() => { run.current += 1; }} onKeyDown={() => { run.current += 1; }}
                onChange={(event) => {
                  if (!current || off) return;
                  persist({ ...current, [field]: event.currentTarget.valueAsNumber }, index, `${dir}:${index}:${field}:${run.current}`);
                }} />
              <output>최대 {current?.[field] ?? 0}점</output>
            </label>
          );
        })}
      </div>
      <p>눈동자는 테두리 안에서만 움직여요. 한쪽 눈만 정해도 돼요. 원래 캐릭터 그림은 그대로 두고 시선만 따로 저장해요.</p>
    </section>
  );
}
