import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { PointerEvent } from 'react';
import { Eraser, Pencil, Pipette, Scan } from 'lucide-react';
import type { OfficeFacing } from '@/shared/officeLayout';
import { eyeStore, eyesOverlap, previewEyes } from '../domain/eyeStore';
import type { EyeArea, EyePair } from '../domain/eyeStore';
import type { OfficeArtStore } from '../domain/officeArtStore';
import { officeRgbToHex } from '../domain/officePixelEdit';
import type { OfficePixels } from '../domain/officePixels';
import { officeArtShown } from '../domain/officeSprite';
import { paintOfficeCanvas } from './OfficePixelPane';
import './office-eyes.css';

const DIRECTIONS = [['D', '앞'], ['L', '왼쪽'], ['R', '오른쪽'], ['U', '뒤']] as const;
const TOOLS = [
  ['region', '영역 지정', Scan], ['draw', '눈동자 그리기', Pencil],
  ['erase', '지우개', Eraser], ['pick', '색 뽑기', Pipette],
] as const;
const PALETTE = ['#191925', '#73422e', '#3463cc', '#178369', '#f45166', '#ffffff'];
type Tool = typeof TOOLS[number][0];
type Point = { x: number; y: number };
type Side = 0 | 1;
type Drag = { first: Point; last: Point; area: EyeArea; mode: Tool; index: Side };
const contains = (area: EyeArea | null, p: Point) => !!area && p.x >= area.x && p.y >= area.y && p.x < area.x + area.w && p.y < area.y + area.h;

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
  const [color, setColor] = useState(PALETTE[0]);
  const [zoom, setZoom] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState<EyeArea | null>(null);
  const [undo, setUndo] = useState<{ dir: OfficeFacing; index: Side; area: EyeArea | null } | null>(null);
  const drag = useRef<Drag | null>(null);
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
  const box = zoom ? { x: 4, y: 4, w: 24, h: 22 } : { x: 0, y: 0, w: base.w, h: base.h };
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const r = event.currentTarget.getBoundingClientRect();
    return {
      x: box.x + Math.max(0, Math.min(box.w - 1, Math.floor((event.clientX - r.left) * box.w / r.width))),
      y: box.y + Math.max(0, Math.min(box.h - 1, Math.floor((event.clientY - r.top) * box.h / r.height))),
    };
  };
  const persist = (area: EyeArea | null, i: Side = index) => {
    const old = state.poses[dir][i], other = state.poses[dir][1 - i];
    setConfirm(false);
    if (area && other && eyesOverlap(area, other)) { setNotice('두 눈의 영역은 겹치지 않게 그려 주세요.'); return false; }
    if (!eyeStore.setArea(dir, i, area)) return false;
    setUndo({ dir, index: i, area: old });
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
    setConfirm(false);
  };
  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.isPrimary || drag.current) return;
    const p = point(event);
    setNotice('');
    setConfirm(false);
    if (tool === 'pick') {
      const offset = (p.y * base.w + p.x) * 4, data = centered.data;
      if (data[offset + 3]) { setColor(officeRgbToHex(data[offset], data[offset + 1], data[offset + 2])); setTool('draw'); }
      else setNotice('투명한 곳이에요. 색이 있는 점을 눌러 주세요.');
      return;
    }
    const side = tool !== 'region' && contains(pair[1 - index], p) ? (index === 0 ? 1 : 0) : index;
    const selected = pair[side];
    if (tool !== 'region' && !contains(selected, p)) { setNotice('먼저 눈 영역을 지정하고 그 안에 그려 주세요.'); return; }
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
    if (persist(held.area, held.index) && held.mode === 'region') setTool('draw');
  };
  const hint = tool === 'region' ? '눈동자가 움직일 테두리를 마우스로 드래그하세요.'
    : tool === 'draw' ? '테두리 안에 눈동자를 그리세요. 옆 미리보기에서 움직여요.'
    : tool === 'erase' ? '눈동자만 지워요. 원래 캐릭터는 그대로 남아요.' : '그림에서 가져올 색을 누르세요.';

  return (
    <section className="office-eyes" aria-label="시선 편집" data-office-keys="" tabIndex={-1}>
      <div className="eye-row">
        <label className="office-px-check"><input type="checkbox" checked={state.enabled}
          onChange={(event) => { eyeStore.setEnabled(event.currentTarget.checked); setNotice(''); }} />마우스 시선 사용</label>
        <button type="button" className="office-deco-btn" onClick={() => setConfirm(!confirm)}>초기화</button>
        <button type="button" className="office-deco-btn office-deco-btn--main" onClick={() => {
          if (eyeStore.save()) setNotice('네 방향의 시선을 이 브라우저에 저장했어요.');
        }}>시선 저장</button>
      </div>
      {confirm && <div className="eye-row" role="alert">
        <span>네 방향 시선 설정을 모두 지울까요?</span>
        <button type="button" className="office-deco-btn" onClick={() => {
          if (eyeStore.reset()) { choose(0, 'D'); setTool('region'); setUndo(null); setNotice('시선 설정을 초기화했어요.'); }
        }}>초기화 확인</button>
        <button type="button" className="office-deco-btn" onClick={() => setConfirm(false)}>취소</button>
      </div>}
      {state.error && <p className="office-deco-note" role="alert">{state.error}</p>}
      <div className="office-deco-steps" role="group" aria-label="시선 방향">
        {DIRECTIONS.map(([key, name]) => <button type="button" className="office-deco-step" key={key}
          data-defined={state.poses[key].some(Boolean) || undefined} aria-pressed={key === dir} onClick={() => choose(0, key)}>{name}</button>)}
      </div>
      <div className="eye-row">
        {([0, 1] as const).map((n) => <button type="button" key={n} aria-pressed={n === index} className="office-deco-btn eye-side"
          data-side={n} onClick={() => choose(n)}>눈 {n + 1}</button>)}
        <button type="button" className="office-deco-btn" disabled={!current} onClick={() => { if (persist(null)) setTool('region'); }}>영역 지우기</button>
        <button type="button" className="office-deco-btn" disabled={!undo} onClick={() => {
          if (undo && eyeStore.setArea(undo.dir, undo.index, undo.area)) {
            choose(undo.index, undo.dir);
            setTool(undo.area ? 'draw' : 'region'); setUndo(null);
          }
        }}>되돌리기</button>
        <button type="button" className="office-deco-btn" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>얼굴 확대</button>
      </div>
      <div className="eye-tools" role="group" aria-label="시선 도구">
        {TOOLS.map(([key, label, Icon]) => <button type="button" className="office-deco-btn" key={key}
          aria-pressed={tool === key} onClick={() => { setTool(key); setNotice(''); }}><Icon size={14} aria-hidden />{label}</button>)}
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
            persist({ ...current, pupil: { ...current.pupil, [k]: color } });
          }}>중앙에 찍기</button>}
        </div>
      </div>
      <div className="eye-row eye-colors">
        <b>눈동자 색</b>
        {PALETTE.map((hex) => <button type="button" key={hex} className="office-deco-sw" aria-label={'눈동자 색 ' + hex}
          aria-pressed={color === hex} style={{ background: hex }} onClick={() => { setColor(hex); setTool('draw'); setNotice(''); }} />)}
        <input type="color" className="office-deco-pick" aria-label="눈동자 색 직접 선택" value={color}
          onChange={(event) => { setColor(event.currentTarget.value); setTool('draw'); setNotice(''); }} />
      </div>
      <div className="eye-settings">
        <div className="eye-row">
          <strong>눈 {index + 1} 이동 범위</strong>
          <label className="office-px-check"><input type="checkbox" disabled={!current} checked={!!current?.fill}
            onChange={(event) => { if (current) persist({ ...current, fill: event.currentTarget.checked ? '#ffffff' : null }); }} />바탕색 덮기</label>
          <input type="color" className="office-deco-pick" aria-label="눈 바탕색" disabled={!current} value={current?.fill ?? '#ffffff'}
            onChange={(event) => { if (current) persist({ ...current, fill: event.currentTarget.value }); }} />
        </div>
        {([['가로', 'rangeX', 'w'], ['세로', 'rangeY', 'h']] as const).map(([label, field, size]) => (
          <label key={field} className="eye-row">{label}
            <input type="range" className="office-px-range" aria-label={label + ' 이동 범위'} min={0} max={Math.max(1, (current?.[size] ?? 1) - 1)}
              step={1} value={current?.[field] ?? 0} disabled={!current || current[size] === 1}
              onChange={(event) => { if (current) persist({ ...current, [field]: event.currentTarget.valueAsNumber }); }} />
            <output>최대 {current?.[field] ?? 0}점</output>
          </label>
        ))}
      </div>
      <p>눈동자는 테두리 안에서만 움직여요. 한쪽 눈만 지정해도 돼요. 원본 그림은 그대로 두고 시선만 이 브라우저에 자동 저장해요.</p>
    </section>
  );
}
