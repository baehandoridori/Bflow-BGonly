import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AlignHorizontalJustifyCenter, Box, Check, ChevronDown, Copy, Cylinder, Magnet, MousePointer2, Move, Plus, Axis3D, Rotate3D, Scan, BoxSelect, Redo2, RotateCcw, Scaling, Trash2, Undo2, X } from 'lucide-react';
import { OFFICE_ART_FACE_LAYERS } from '../domain/officeArtStore';
import type { OfficePixelEditor } from '../domain/officePixelEditor';
import { fitPart, MAX_PARTS, partColorStep, partProjections, partSample } from '../domain/officeParts';
import type { OfficeParts, FurniturePart, PartColorEvent, PartColorLive, PartShape, PartSample } from '../domain/officeParts';
import { DEFAULT_PART_SNAP, dragSpeed, PART_STEPS, previewPartDrag, type PartAxis, type PartField, type PartPreview, type PartSnap } from '../domain/officePartsSnap';
import { angleField, rotationSnap, type PartTool } from '../render/officePartGizmo';
import { createPartsView } from '../render/officePartsView';
import { OfficeSettleContext } from './OfficeDecoBits';
import { DecoColor } from './OfficeDecoKit';

const shapes: Record<PartShape, string> = { box: '직육면체', cylinder: '원기둥', oval: '타원기둥' };
const samples: Record<PartSample, string> = { desk: '컴퓨터 책상', chair: '사무용 의자', table: '타원 테이블', single: '도형 하나' };
const swatches = ['#d8b98f', '#bb986f', '#955e46', '#e4ded2', '#949bb4', '#3a3d52', '#262636', '#277878', '#7ad5c2', '#b8a1ec', '#dc7364', '#e5b444'];
const dimensions = [['w', '가로'], ['h', '높이'], ['d', '깊이']] as const;
const positions = [['x', '좌우'], ['y', '상하'], ['z', '앞뒤']] as const;
const NO_COLORS: readonly string[] = [];

const tools = [
  ['all', '통합', 'Q', Axis3D], ['move', '이동', 'G', Move], ['rotate', '회전', 'R', Rotate3D],
  ['resize', '크기', 'S', Scaling], ['face', '면 편집', 'E', Scan], ['extrude', '뽑기', 'D', BoxSelect],
] as const;

function PartIcon({ shape }: { shape: PartShape }) {
  return shape === 'box' ? <Box size={16}/> : <Cylinder size={16} style={shape === 'oval' ? { transform: 'scale(1.25, .63)' } : undefined}/>;
}

type Scrub = {
  id: number; last: number; initial: number; raw: number; shown: number | null;
};

/**
 * 클릭은 직접 입력, 가로 드래그는 미리 보기. 놓기 전에는 저장이나 되돌리기 기록을 만들지 않는다.
 * disabled(원기둥의 깊이처럼 다른 칸에 묶인 칸)는 끄지 않고 읽기만 되게 흐린다 — 꺼진 칸은 포커스를 문서 바닥으로 떨어뜨린다.
 */
function Measure({ label, value, min, max, onSet, disabled, onDrag, onEnd }: {
  label: string; value: number; min: number; max: number; onSet: (n: number) => void; disabled?: boolean;
  onDrag: (n: number, event: React.PointerEvent<HTMLInputElement>) => number; onEnd: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const drag = useRef<Scrub | null>(null);
  const [active, setActive] = useState(false);

  function finish(input: HTMLInputElement, accept: boolean) {
    const gesture = drag.current;
    if (!gesture) return;
    drag.current = null;
    if (input.hasPointerCapture(gesture.id)) input.releasePointerCapture(gesture.id);
    if (gesture.shown === null) {
      if (accept) input.select();
      return;
    }
    setActive(false);
    onEnd();
    if (accept && gesture.shown !== gesture.initial) onSet(gesture.shown);
    input.closest('dialog')?.querySelector('canvas')?.focus({ preventScroll: true });
  }

  return <label className={active ? 'op-scrubbing' : ''}>
    <span>{label}</span>
    <input type="number" aria-label={label} min={min} max={max} step={1} value={draft ?? value} readOnly={disabled} aria-disabled={disabled || undefined}
      title={disabled ? '지름에 맞춰 함께 변해요' : '클릭해서 입력 · 좌우로 끌어 조절 · Shift로 미세 조절'}
      style={{ backgroundSize: `${(value - min) * 100 / Math.max(1, max - min)}% 100%` }}
      onChange={e => { if (!disabled) setDraft(e.target.value); }}
      onFocus={e => e.currentTarget.select()}
      onPointerDown={e => {
        if (disabled || e.button !== 0 || drag.current || draft !== null) return;
        e.preventDefault();
        const input = e.currentTarget;
        input.focus({ preventScroll: true });
        input.setPointerCapture(e.pointerId);
        drag.current = { id: e.pointerId, last: e.clientX, initial: value, raw: value, shown: null };
      }}
      onPointerMove={e => {
        const gesture = drag.current;
        if (!gesture || e.pointerId !== gesture.id) return;
        const dx = e.clientX - gesture.last;
        if (gesture.shown === null && Math.abs(dx) < 3) return;
        gesture.raw = Math.min(max, Math.max(min, gesture.raw + dx * dragSpeed(e) / 2));
        gesture.last = e.clientX;
        gesture.shown = onDrag(gesture.raw, e);
        setActive(true);
      }}
      onPointerUp={e => { if (e.pointerId === drag.current?.id) finish(e.currentTarget, true); }}
      onPointerCancel={e => finish(e.currentTarget, false)}
      onLostPointerCapture={e => finish(e.currentTarget, false)}
      onBlur={e => {
        finish(e.currentTarget, false);
        if (!disabled && draft && Number.isFinite(+draft)) {
          const n = Math.min(max, Math.max(min, Math.round(+draft)));
          if (n !== value) onSet(n);
        }
        setDraft(null);
      }}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const canvas = e.currentTarget.closest('dialog')?.querySelector('canvas');
          if (canvas) canvas.focus({ preventScroll: true }); else e.currentTarget.blur();
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          finish(e.currentTarget, false);
          setDraft(null);
          e.currentTarget.select();
        }
      }}/>
  </label>;
}

/**
 * 3D 가구 편집기(큰 대화창). 바꾸는 대로 그림판(editor)에 저장한다 — 저장 단추가 없다.
 * fresh: 방금 만든 가구다(제목이 '만들기', 아니면 '고치기'). placed: 이 가구가 이미 사무실에 놓여 있다(마침 단추가 '하나 더 놓기').
 * recent · onRememberColor: 꾸미기의 색 고르기와 같은 '최근에 쓴 색'(그림 파일의 내 색)과, 직접 고른 색을 그 맨 앞에 두는 곳.
 * 부품 색의 차례(무엇을 언제 저장하고 기억하는가)는 domain/officeParts.ts 의 partColorStep 하나가 정한다 — 색 고르는 창의 '닫혔다'는 믿지 않는다.
 * 쓸 수 없는 단추는 끄지 않고(aria-disabled) 누르면 아무 일도 없게 한다: 꺼진 단추는 포커스를 문서 바닥으로 떨어뜨려 다음 키가 사무실 무대로 샌다.
 */
export function OfficePartsEditor({ model, editor, note, onFinish, fresh = true, placed = false, recent = NO_COLORS, onRememberColor }: {
  model: OfficeParts; editor: OfficePixelEditor; note: string; onFinish: (place: boolean) => void;
  fresh?: boolean; placed?: boolean; recent?: readonly string[]; onRememberColor?: (hex: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<ReturnType<typeof createPartsView> | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const ask = useRef<HTMLDivElement>(null);
  const initial = useRef(model);
  const [choice, setChoice] = useState(0);
  const [mode, setMode] = useState<PartTool>('all');
  const [hoverHint, setHint] = useState('');
  const [snap, setSnap] = useState<PartSnap>(DEFAULT_PART_SNAP);
  const [locked, setLocked] = useState<PartAxis | null>(null);
  const [preview, setPreview] = useState<PartPreview | null>(null);
  const [sample, setSample] = useState<PartSample | null>(null);
  const [error, setError] = useState(false);
  // 색 고르는 창을 끄는 동안의 색(어느 부품의 것인지와 함께). 그동안은 3D 화면만 바꾸고 저장하지 않는다.
  // ref 에도 둔다 — 3D 판의 고르기(choose)는 다시 그리기를 기다리지 않고 지금 끄던 색을 봐야 한다.
  const [liveColor, setLiveColor] = useState<PartColorLive>(null);
  const liveColorNow = useRef<PartColorLive>(null);
  const { canUndo, canRedo } = useSyncExternalStore(editor.subscribe, editor.getState);
  const selected = Math.min(choice, model.parts.length - 1);
  const part = model.parts[selected];
  const live = preview?.part ?? part;
  const atLimit = model.parts.length >= MAX_PARTS;
  const circular = part.shape === 'cylinder';
  const sizes = [circular ? 100 : model.width, model.height, 100];
  const limits = [model.width - part.w, model.height - part.h, 100 - part.d];
  const shownColor = liveColor?.index === selected ? liveColor.hex : part.color;

  /** 포커스를 3D 판으로. 누른 것이 사라지거나 마우스로 색을 고른 뒤에도 키가 이 대화창 안에 머물게 한다. */
  const focusCanvas = useCallback(() => {
    host.current?.querySelector('canvas')?.focus({ preventScroll: true });
  }, []);
  /** 기본 가구 묻기를 닫는다. 그 안의 단추에 포커스가 있었으면 3D 판으로 옮긴다(사라지는 단추의 포커스는 문서 바닥으로 떨어진다). */
  const dropSample = useCallback(() => {
    if (ask.current?.contains(document.activeElement)) focusCanvas();
    setSample(null);
  }, [focusCanvas]);
  const save = useCallback((next: OfficeParts) => {
    dropSample();
    const { pixels, side, back } = partProjections(next);
    const keys = OFFICE_ART_FACE_LAYERS;
    editor.replaceAll({ [keys.front]: pixels, [keys.side]: side, [keys.back]: back }, '');
  }, [editor, dropSample]);
  const colorStepNow = useRef(colorStep);
  colorStepNow.current = colorStep;
  /**
   * 부품 고르기(3D 판 · 목록). 색 고르는 창을 끄던 부품이 따로 있으면 그 색을 거기에 먼저 저장한다 — 창을 연 채 판에서 다른 부품을 누르면
   * 판이 바로 고르고, 뒤늦은 '닫혔다'는 새로 고른 부품의 색을 들고 온다. 3D 판이 붙잡아 두는 것이라 늘 같은 함수다.
   */
  const choose = useCallback((index: number) => {
    colorStepNow.current({ type: 'select', index });
    setChoice(index);
  }, []);
  useLayoutEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    try {
      view.current = createPartsView(host.current!, initial.current);
      host.current?.querySelector('canvas')?.focus({ preventScroll: true });
    }
    catch { setError(true); }
    return () => {
      view.current?.dispose();
      view.current = null;
      panel.close();
    };
  }, []);
  useLayoutEffect(() => {
    view.current?.update(model, selected, mode, choose, save);
  }, [model, selected, mode, choose, save]);
  useLayoutEffect(() => {
    view.current?.configure(snap, locked, setPreview, setHint);
  }, [snap, locked]);
  useLayoutEffect(() => {
    list.current?.children[selected]?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  function patchAt(index: number, changes: Partial<FurniturePart>) {
    const updated = fitPart(model, { ...model.parts[index], ...changes });
    save({ ...model, parts: model.parts.map((p, i) => i === index ? updated : p) });
  }
  function patch(changes: Partial<FurniturePart>) {
    patchAt(selected, changes);
  }
  function scrub(key: PartField | typeof angleField[PartAxis]) {
    return {
      value: live[key] ?? 0,
      onSet: (n: number) => patch({ [key]: n }),
      onDrag: (n: number, e: React.PointerEvent<HTMLInputElement>) => {
        const next: PartPreview = key === 'rx' || key === 'ry' || key === 'rz'
          ? { part: fitPart(model, { ...part, [key]: rotationSnap(n, snap, e) }),
              match: e.shiftKey ? '미세' : snap.enabled !== (e.ctrlKey || e.metaKey) ? '15°' : null }
          : previewPartDrag(model, selected, { [key]: n }, snap, e);
        view.current?.preview(next.part);
        setPreview(next);
        return next.part[key] ?? 0;
      },
      onEnd: () => {
        view.current?.preview(null);
        setPreview(null);
      },
    };
  }

  // ─── 부품 색: 꾸미기의 색 고르기와 같다(견본 · 직접 고르기 · 최근에 쓴 색). 차례는 partColorStep 이 정한다 ───
  /**
   * 부품 색의 소식 하나: 3D 화면의 미리 보기를 맞추고(끄는 중이면 그 색, 끝났으면 저장된 색), 바뀐 것을 한 번 저장하고, 고른 색을 최근에
   * 쓴 색에 남긴다. 저장할 모습을 돌려준다. hold 면 저장은 부르는 쪽이 그 모습에서 이어 바꿔 한 번에 한다(두 번 저장하면 앞의 것이 덮인다).
   */
  function colorStep(event: PartColorEvent, hold = false): OfficeParts {
    const before = liveColorNow.current;
    const step = partColorStep(model, selected, before, event);
    liveColorNow.current = step.live;
    setLiveColor(step.live);
    if (step.live) view.current?.preview({ ...step.model.parts[step.live.index], color: step.live.hex });
    else if (before) view.current?.preview(null);
    if (!hold && step.model !== model) save(step.model);
    for (const hex of step.remember) onRememberColor?.(hex);
    return step.model;
  }
  /** 견본 · 최근 색을 눌렀다: 그 색으로 한 번 저장한다(같은 색이면 아무 일도 없다 — 빈 되돌리기 기록을 만들지 않는다). */
  const pickColor = (hex: string) => { colorStep({ type: 'pick', hex }); };
  /** 직접 고르는 창을 끄는 중: 3D 화면만 바꾼다. 창에서 Esc 를 누르면 처음 색이 다시 와서 미리 보기도 그만둔다. */
  const previewColor = (hex: string) => { colorStep({ type: 'live', hex }); };
  /** 직접 고르는 창이 닫혔다: 끄던 부품에 한 번 저장하고 고른 색을 최근에 쓴 색의 맨 앞에 둔다. 끄던 것 없이 온 제 색이면 아무 일도 없다. */
  const chooseColor = (hex: string) => { colorStep({ type: 'done', hex }); };

  const toggleSnap = () => setSnap(s => ({ ...s, enabled: !s.enabled }));
  const surface = mode === 'face' || mode === 'extrude';
  const toggleAxis = (key: PartAxis) => { if (!surface) setLocked(axis => axis === key ? null : key); };
  function tool(next: PartTool) {
    view.current?.cancel();
    setMode(next);
    setLocked(null);
    focusCanvas();
  }
  function add(shape: PartShape, duplicate = false) {
    if (atLimit) return;
    const w = shape === 'box' ? 40 : shape === 'oval' ? 44 : 24;
    const d = shape === 'box' ? 32 : shape === 'oval' ? 22 : 24;
    const h = shape === 'box' ? 24 : 32;
    const offset = (n: number, size: number, space: number) => n + (n + size + 8 <= space ? 8 : -8);
    // 부품을 더하거나 지우거나 통째로 바꾸기 전에는 끄던 색을 끝낸다(창을 닫는 누름보다 이 누름이 먼저 닿았다): 번호가 당겨지거나
    // 고른 부품이 바뀌면 뒤늦은 '닫혔다'가 다른 부품을 칠한다. 끄던 색은 그 부품에 칠한 모습에서 이어 바꿔 한 번에 저장한다(복제도 그 색으로).
    const base = colorStep({ type: 'end' }, true);
    const next = fitPart(model, duplicate ? {
      ...base.parts[selected], x: offset(part.x, part.w, model.width), z: offset(part.z, part.d, 100),
      y: part.w === model.width && part.d === 100 ? offset(part.y, part.h, model.height) : part.y,
    } : {
      shape, color: '#7ad5c2', w, h, d, x: part.x + (part.w - w) / 2, y: part.y + part.h, z: part.z + (part.d - d) / 2,
    });
    save({ ...base, parts: [...base.parts, next] });
    setChoice(model.parts.length);
    tool('all');
  }
  function remove() {
    if (model.parts.length === 1) return;
    const base = colorStep({ type: 'end' }, true);
    save({ ...base, parts: base.parts.filter((_, i) => i !== selected) });
    setChoice(Math.min(model.parts.length - 2, selected));
  }
  function replace(kind: PartSample) {
    colorStep({ type: 'end' }, true);
    const next = partSample(model.width, model.height, kind);
    save(next);
    setChoice(0);
    tool('all');
    view.current?.update(next, 0, 'all', choose, save);
    view.current?.reset();
    focusCanvas();
  }
  const history = (redo: boolean) => {
    // 끄던 색이 있으면 먼저 그 부품에 저장한다 — 꾸미기처럼 끄던 색도 되돌리기 한 단계다.
    colorStep({ type: 'end' });
    const now = editor.getState();
    if (redo ? !now.canRedo : !now.canUndo) return;
    dropSample();
    if (redo) editor.redo(); else editor.undo();
  };
  const hint = preview ? 'Shift 미세 조절 · Ctrl 자석 잠시 켜고 끄기 · Esc 그만두기'
    : locked ? `${locked.toUpperCase()}축만 ${mode === 'move' ? '이동' : '조절'} · ${locked.toUpperCase()} 또는 Esc로 해제`
    : mode === 'extrude' && atLimit ? '부품이 32개예요. 하나를 지우고 뽑아 주세요.'
    : hoverHint || (mode === 'extrude' ? '평평한 면을 바깥으로 끌어 새 부품 만들기'
      : mode === 'resize' ? '원은 비율 유지 · 네모는 한 축만 조절'
      : mode === 'rotate' ? '고리를 끌어 회전 · Alt + R로 각도를 처음으로'
      : mode === 'face' ? '면에 마우스를 올리고 끌어 밀거나 당기세요'
      : mode === 'move' ? '부품을 끌면 이동 · 빈 곳을 끌면 시점 회전'
      : '화살표 이동 · 고리 회전 · 네모 크기 · Alt 면 편집');
  const title = fresh ? '만들기' : '고치기';

  // tabIndex -1: 대화창 안의 빈 곳(글자 · 여백)을 눌러도 포커스가 대화창에 머문다 — 문서 바닥으로 떨어지면 다음 키가 사무실 꾸미기로 샌다.
  return <OfficeSettleContext.Provider value={focusCanvas}>
  <dialog className="op-editor" aria-labelledby="op-title" ref={dialog} data-office-keys="" tabIndex={-1}
    onCancel={e => {
      e.preventDefault();
      if (view.current?.cancel()) return;
      if (sample) dropSample();
      else if (locked) setLocked(null);
      else if (mode !== 'all') tool('all');
      else onFinish(false);
    }}
    onKeyDown={e => {
      e.stopPropagation();
      if (e.nativeEvent.isComposing || e.target instanceof HTMLInputElement) return;
      if (e.target instanceof HTMLSelectElement) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && (e.code === 'KeyZ' || e.code === 'KeyY')) { e.preventDefault(); history(e.shiftKey || e.code === 'KeyY'); }
      if (ctrl && e.code === 'KeyD') { e.preventDefault(); if (!e.repeat) add(part.shape, true); }
      // 지우기: 꾸미기 · 그림판처럼 Delete 와 Backspace 둘 다(글자 칸이면 위에서 먼저 빠진다).
      if ((e.code === 'Delete' || e.code === 'Backspace') && !e.repeat) { e.preventDefault(); remove(); }
      if (e.altKey && !ctrl && e.code === 'KeyR' && !e.repeat) {
        e.preventDefault();
        patch({ rx: 0, ry: 0, rz: 0 });
      }
      if (ctrl || e.altKey || e.repeat || sample) return;
      // Shift+Tab 은 가로채지 않는다(대화창 안에서 앞 칸으로 가는 길이다). 자석은 단추로 켜고 끈다.
      const action = tools.find(([, , key]) => e.code === 'Key' + key);
      if (action) { e.preventDefault(); tool(action[0]); }
      if (['KeyX', 'KeyY', 'KeyZ'].includes(e.code)) { e.preventDefault(); toggleAxis(e.code[3].toLowerCase() as PartAxis); }
    }}
    onKeyUp={e => e.stopPropagation()}>
    <header>
      <Box size={20} />
      <h2 id="op-title" aria-label={'3D 가구 ' + title}>3D 가구<span> {title}</span></h2>
      <small>{model.width / 100} × {model.height / 100}칸</small>
      <label className="op-samples">
        <select value={sample ?? ''} aria-label="기본 가구 불러오기" onChange={e => setSample(e.target.value as PartSample)}>
          <option value="" disabled>기본 가구 불러오기</option>
          {Object.entries(samples).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <ChevronDown size={14}/>
      </label>
      <span className="op-grow"/>
      <button type="button" title="되돌리기 (Ctrl+Z)" aria-label="되돌리기" aria-disabled={!canUndo} onClick={() => history(false)}><Undo2 size={16}/></button>
      <button type="button" title="다시 하기 (Ctrl+Y)" aria-label="다시 하기" aria-disabled={!canRedo} onClick={() => history(true)}><Redo2 size={16}/></button>
      <button type="button" title="닫기 (Esc)" aria-label="닫기" onClick={() => onFinish(false)}><X size={19}/></button>
    </header>
    {sample && <div className="op-prompt" role="alert" ref={ask}>
      <span>현재 가구를 ‘{samples[sample]}’ 모양으로 바꿀까요?</span>
      <button type="button" onClick={dropSample}>취소</button>
      <button type="button" className="op-primary" onClick={() => replace(sample)}>바꾸기</button>
    </div>}
    <div className="op-body">
      <div className="op-work">
        <div className="op-tools" role="group" aria-label="부품 추가">
          <Plus size={16} /><b>추가</b>
          {(Object.keys(shapes) as PartShape[]).map(shape =>
            <button type="button" key={shape} aria-disabled={atLimit} aria-label={shapes[shape] + ' 추가'} title={atLimit ? '부품은 32개까지예요. 하나를 지우고 더해 주세요.' : undefined}
              onClick={() => { if (!atLimit) add(shape); }}>
              <PartIcon shape={shape}/>{shapes[shape]}
            </button>)}
          <span className="op-grow"/>
          <div className="op-snap" role="group" aria-label="자석 설정">
            <button type="button" title="격자에 맞춰 조절 · 드래그하는 동안 Ctrl로 잠시 켜고 끄기" aria-label="자석"
              aria-pressed={snap.enabled} onClick={toggleSnap}><Magnet size={15}/><span>자석</span></button>
            <select aria-label="자석 간격" title="한 칸을 100으로 나눈 간격" value={snap.step}
              onChange={e => { setSnap({ ...snap, step: Number(e.target.value) as PartSnap['step'], enabled: true }); focusCanvas(); }}>
              {PART_STEPS.map(step => <option key={step} value={step}>{step}</option>)}
            </select>
            <button type="button" aria-label="면과 중심 맞춤" title="가까운 부품의 면 또는 중심에 맞추기"
              aria-pressed={snap.enabled && snap.align} onClick={() => setSnap({ ...snap, enabled: true, align: !snap.enabled || !snap.align })}>
              <AlignHorizontalJustifyCenter size={15}/><span>면·중심</span>
            </button>
          </div>
        </div>
        <div className="op-stage">
          <div className="op-host" ref={host}/>
          {error && <span role="alert">3D 화면을 열지 못했어요. 화면 설정을 확인하고 다시 열어 주세요.</span>}
          <div className="op-modes">
            {tools.map(([key, label, shortcut, Icon]) => <button type="button" key={key} aria-label={label}
              title={label + ' (' + shortcut + ')'} aria-pressed={mode === key} onClick={() => tool(key)}>
              <Icon size={15}/><span>{label}</span><kbd>{shortcut}</kbd>
            </button>)}
            <div className="op-axes" hidden={surface} role="group" aria-label="축 고정">
              {positions.map(([axis, name]) => <button type="button" key={axis} aria-disabled={surface} aria-label={axis.toUpperCase() + '축 고정'}
                title={name + ' 방향만 조절 (' + axis.toUpperCase() + ')'} aria-pressed={locked === axis}
                onClick={() => toggleAxis(axis)}>{axis.toUpperCase()}</button>)}
            </div>
          </div>
          <button type="button" className="op-home" aria-label="시점 처음으로" title="시점 처음으로 (휠 클릭)" onClick={() => view.current?.reset()}><RotateCcw size={16}/></button>
          <span className="op-hint">{preview?.match ? <b>{preview.match}</b> : <MousePointer2 size={13}/>}{hint}</span>
        </div>
      </div>
      <div className="op-inspector">
        <div className="op-title"><b>부품</b><small>{model.parts.length} / {MAX_PARTS}</small>
          <span className="op-grow"/>
          <button type="button" title={atLimit ? '부품은 32개까지예요' : '고른 부품 복제 (Ctrl+D)'} aria-label="부품 복제" aria-disabled={atLimit} onClick={() => { if (!atLimit) add(part.shape, true); }}><Copy size={15}/></button>
          <button type="button" title={model.parts.length === 1 ? '최소 한 개는 남겨 주세요' : '고른 부품 지우기 (Del)'} aria-label="부품 지우기" aria-disabled={model.parts.length === 1} onClick={() => { if (model.parts.length > 1) remove(); }}><Trash2 size={15}/></button>
        </div>
        <div className="op-list" ref={list} role="group" aria-label="부품 목록">
          {model.parts.map((p, i) => <button type="button" key={i} aria-pressed={i === selected} onPointerEnter={() => view.current?.highlight(i)} onPointerLeave={() => view.current?.highlight(-1)} onClick={() => choose(i)}>
            <span style={{color:p.color}}><PartIcon shape={p.shape}/></span>
            {p.label || shapes[p.shape]}<small>{String(i + 1).padStart(2, '0')}</small>
          </button>)}
        </div>
        <div className="op-detail">
          <div className="op-line"><b>{preview && mode === 'extrude' ? '새 부품' : part.label || shapes[part.shape]}</b>
            <select aria-label="부품 모양" value={part.shape} onChange={e => patch({ shape: e.target.value as PartShape })}>
              {Object.entries(shapes).map(([shape, label]) => <option key={shape} value={shape}>{label}</option>)}
            </select>
          </div>
          <div className="op-measure"><b>크기</b>
            {dimensions.map(([key, label], i) => <Measure key={key} label={circular && key === 'w' ? '지름' : label}
              min={1} max={sizes[i]} disabled={circular && key === 'd'} {...scrub(key)} />)}
          </div>
          <div className="op-measure"><b>위치</b>
            {positions.map(([key, label], i) => <Measure key={key} label={label} min={0} max={limits[i]}
              {...scrub(key)} />)}
          </div>
          <div className="op-measure op-angles"><b title="Alt + R로 각도를 처음으로">회전</b>
            {positions.map(([key]) => <Measure key={key} label={key.toUpperCase() + ' 회전'} min={-180} max={180}
              {...scrub(angleField[key])} />)}
          </div>
          <small className="op-input-help">클릭해 입력 · 좌우로 끌어 조절 <span>100 = 한 칸</span></small>
          <div className="op-color"><b>색</b>
            <DecoColor label="부품 색" swatches={swatches} value={shownColor} recent={recent}
              onPick={pickColor} onLive={previewColor} onDone={chooseColor} />
          </div>
          {part.shape === 'box' && <div className="op-line"><b>표면</b>
            <select aria-label="표면 무늬" value={part.finish ?? ''} onChange={e => patch({ finish: (e.target.value || undefined) as FurniturePart['finish'] })}>
              <option value="">단색</option><option value="screen">모니터 화면</option><option value="keys">키보드</option>
            </select>
          </div>}
          {/* 키 안내: 좁은 창에서도 한 줄로 접어 둔다(펼치면 그림판의 키 안내와 같은 표). */}
          <details className="op-keys">
            <summary>조작 키</summary>
            <dl className="office-deco-keys">
              <dt>도구</dt><dd>{tools.map(([key, label, shortcut], i) => <span key={key}>{i > 0 && ' · '}<kbd>{shortcut}</kbd> {label}</span>)}</dd>
              <dt>축만</dt><dd><kbd>X</kbd> · <kbd>Y</kbd> · <kbd>Z</kbd> (한 번 더 누르면 풀려요)</dd>
              <dt>되돌리기</dt><dd><kbd>Ctrl</kbd>+<kbd>Z</kbd> · 다시 하기 <kbd>Ctrl</kbd>+<kbd>Y</kbd></dd>
              <dt>복제</dt><dd><kbd>Ctrl</kbd>+<kbd>D</kbd></dd>
              <dt>지우기</dt><dd><kbd>Delete</kbd> · <kbd>Backspace</kbd></dd>
              <dt>각도</dt><dd><kbd>Alt</kbd>+<kbd>R</kbd> 처음으로</dd>
              <dt>드래그 중</dt><dd><kbd>Shift</kbd> 미세 조절 · <kbd>Ctrl</kbd> 자석 잠시 켜고 끄기</dd>
              <dt>시점</dt><dd>빈 곳 끌어 돌리기 · <kbd>Shift</kbd>+오른쪽 버튼으로 옮기기 · 휠 클릭 처음으로</dd>
              <dt>닫기</dt><dd><kbd>Esc</kbd> (하던 것부터 하나씩 그만둬요)</dd>
            </dl>
          </details>
        </div>
      </div>
    </div>
    <footer>
      {note ? <span key="note" className="op-note" role="alert">{note}</span>
        : atLimit ? <span key="limit" className="op-note">부품을 더 추가하려면 먼저 하나를 지우세요.</span>
        : placed ? <span key="placed" className="op-note">이미 놓은 가구에도 바로 반영돼요.</span> : null}
      <span className="op-grow"/>
      {/* 알림(note)이 있으면 — 그림을 저장하지 못했다는 말 — '자동 저장됨'을 함께 두지 않는다(서로 어긋난 말이다). */}
      {!note && <small className="op-saved">자동 저장됨</small>}
      <button type="button" onClick={() => onFinish(false)}>목록으로</button>
      <button type="button" className="op-primary" onClick={() => onFinish(true)}><Check size={16}/><span className="op-lead">다 만들었어요 · </span>{placed ? '하나 더 놓기' : '놓으러 가기'}</button>
    </footer>
  </dialog>
  </OfficeSettleContext.Provider>;
}
