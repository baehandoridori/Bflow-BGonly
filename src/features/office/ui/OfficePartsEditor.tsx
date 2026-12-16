import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AlignHorizontalJustifyCenter, Box, Check, ChevronDown, Copy, Cylinder, Magnet, MousePointer2, Move, Plus, Axis3D, Rotate3D, Scan, BoxSelect, Redo2, RotateCcw, Scaling, Trash2, Undo2, X } from 'lucide-react';
import { OFFICE_ART_FACE_LAYERS } from '../domain/officeArtStore';
import type { OfficePixelEditor } from '../domain/officePixelEditor';
import { fitPart, MAX_PARTS, partProjections, partSample } from '../domain/officeParts';
import type { OfficeParts, FurniturePart, PartShape, PartSample } from '../domain/officeParts';
import { DEFAULT_PART_SNAP, dragSpeed, PART_STEPS, previewPartDrag, type PartAxis, type PartField, type PartPreview, type PartSnap } from '../domain/officePartsSnap';
import { angleField, rotationSnap, type PartTool } from '../render/officePartGizmo';
import { createPartsView } from '../render/officePartsView';

const shapes: Record<PartShape, string> = { box: '직육면체', cylinder: '원기둥', oval: '타원기둥' };
const samples: Record<PartSample, string> = { desk: '컴퓨터 책상', chair: '사무용 의자', table: '타원 테이블', single: '도형 하나' };
const swatches = ['#d8b98f', '#bb986f', '#955e46', '#e4ded2', '#949bb4', '#3a3d52', '#262636', '#277878', '#7ad5c2', '#b8a1ec', '#dc7364', '#e5b444'];
const dimensions = [['w', '가로'], ['h', '높이'], ['d', '깊이']] as const;
const positions = [['x', '좌우'], ['y', '상하'], ['z', '앞뒤']] as const;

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

/** 클릭은 직접 입력, 가로 드래그는 미리 보기. 놓기 전에는 저장이나 되돌리기 기록을 만들지 않는다. */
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
    <input type="number" aria-label={label} min={min} max={max} step={1} value={draft ?? value} disabled={disabled}
      title={disabled ? '지름에 맞춰 함께 변해요' : '클릭해서 입력 · 좌우로 끌어 조절 · Shift로 미세 조절'}
      style={{ backgroundSize: `${(value - min) * 100 / Math.max(1, max - min)}% 100%` }}
      onChange={e => setDraft(e.target.value)}
      onFocus={e => e.currentTarget.select()}
      onPointerDown={e => {
        if (e.button !== 0 || drag.current || draft !== null) return;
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
        if (draft && Number.isFinite(+draft)) {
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

function PartColor({ value, onSet }: { value: string; onSet: (color: string) => void }) {
  const chooser = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const input = chooser.current!;
    input.value = value;
    const done = () => onSet(input.value);
    input.addEventListener('change', done);
    return () => input.removeEventListener('change', done);
  }, [value, onSet]);
  return <div className="op-color">
    <label title="색 직접 고르기"><input ref={chooser} type="color" aria-label="색 직접 고르기" defaultValue={value} />
      {value.toUpperCase()}</label>
    <div>{swatches.map(color => <button key={color} type="button" title={color} aria-label={color}
      aria-pressed={value === color} style={{ background: color }} onClick={() => onSet(color)} />)}</div>
  </div>;
}

export function OfficePartsEditor({ model, editor, note, onFinish }: {
  model: OfficeParts; editor: OfficePixelEditor; note: string; onFinish: (place: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<ReturnType<typeof createPartsView> | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const initial = useRef(model);
  const [choice, setChoice] = useState(0);
  const [mode, setMode] = useState<PartTool>('all');
  const [hoverHint, setHint] = useState('');
  const [snap, setSnap] = useState<PartSnap>(DEFAULT_PART_SNAP);
  const [locked, setLocked] = useState<PartAxis | null>(null);
  const [preview, setPreview] = useState<PartPreview | null>(null);
  const [sample, setSample] = useState<PartSample | null>(null);
  const [error, setError] = useState(false);
  const { canUndo, canRedo } = useSyncExternalStore(editor.subscribe, editor.getState);
  const selected = Math.min(choice, model.parts.length - 1);
  const part = model.parts[selected];
  const live = preview?.part ?? part;
  const atLimit = model.parts.length >= MAX_PARTS;
  const circular = part.shape === 'cylinder';
  const sizes = [circular ? 100 : model.width, model.height, 100];
  const limits = [model.width - part.w, model.height - part.h, 100 - part.d];

  const save = useCallback((next: OfficeParts) => {
    setSample(null);
    const { pixels, side, back } = partProjections(next);
    const keys = OFFICE_ART_FACE_LAYERS;
    editor.replaceAll({ [keys.front]: pixels, [keys.side]: side, [keys.back]: back }, '');
  }, [editor]);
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
    view.current?.update(model, selected, mode, setChoice, save);
  }, [model, selected, mode, save]);
  useLayoutEffect(() => {
    view.current?.configure(snap, locked, setPreview, setHint);
  }, [snap, locked]);
  useLayoutEffect(() => {
    list.current?.children[selected]?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  function patch(changes: Partial<FurniturePart>) {
    const updated = fitPart(model, { ...part, ...changes });
    save({ ...model, parts: model.parts.map((p, i) => i === selected ? updated : p) });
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
  const toggleSnap = () => setSnap(s => ({ ...s, enabled: !s.enabled }));
  const surface = mode === 'face' || mode === 'extrude';
  const toggleAxis = (key: PartAxis) => { if (!surface) setLocked(axis => axis === key ? null : key); };
  function tool(next: PartTool) {
    view.current?.cancel();
    setMode(next);
    setLocked(null);
    host.current?.querySelector('canvas')?.focus({ preventScroll: true });
  }
  function add(shape: PartShape, duplicate = false) {
    if (atLimit) return;
    const w = shape === 'box' ? 40 : shape === 'oval' ? 44 : 24;
    const d = shape === 'box' ? 32 : shape === 'oval' ? 22 : 24;
    const h = shape === 'box' ? 24 : 32;
    const offset = (n: number, size: number, space: number) => n + (n + size + 8 <= space ? 8 : -8);
    const next = fitPart(model, duplicate ? {
      ...part, x: offset(part.x, part.w, model.width), z: offset(part.z, part.d, 100),
      y: part.w === model.width && part.d === 100 ? offset(part.y, part.h, model.height) : part.y,
    } : {
      shape, color: '#7ad5c2', w, h, d, x: part.x + (part.w - w) / 2, y: part.y + part.h, z: part.z + (part.d - d) / 2,
    });
    save({ ...model, parts: [...model.parts, next] });
    setChoice(model.parts.length);
    tool('all');
  }
  function remove() {
    if (model.parts.length === 1) return;
    save({ ...model, parts: model.parts.filter((_, i) => i !== selected) });
    setChoice(Math.min(model.parts.length - 2, selected));
  }
  function replace(kind: PartSample) {
    const next = partSample(model.width, model.height, kind);
    save(next);
    setChoice(0);
    tool('all');
    view.current?.update(next, 0, 'all', setChoice, save);
    view.current?.reset();
    host.current?.querySelector('canvas')?.focus({ preventScroll: true });
  }
  const history = (redo: boolean) => {
    setSample(null);
    if (redo) editor.redo(); else editor.undo();
  };
  const hint = preview ? 'Shift 미세 조절 · Ctrl 스냅 전환 · Esc 취소'
    : locked ? `${locked.toUpperCase()}축만 ${mode === 'move' ? '이동' : '조절'} · ${locked.toUpperCase()} 또는 Esc로 해제`
    : mode === 'extrude' && atLimit ? '부품이 32개예요. 하나를 지우고 뽑아 주세요.'
    : hoverHint || (mode === 'extrude' ? '평평한 면을 바깥으로 끌어 새 부품 만들기'
      : mode === 'resize' ? '원은 비율 유지 · 네모는 한 축만 조절'
      : mode === 'rotate' ? '고리를 끌어 회전 · Alt + R로 각도 초기화'
      : mode === 'face' ? '면에 마우스를 올리고 끌어 밀거나 당기세요'
      : mode === 'move' ? '부품을 끌면 이동 · 빈 곳을 끌면 시점 회전'
      : '화살표 이동 · 고리 회전 · 네모 크기 · Alt 면 편집');

  return <dialog className="op-editor" aria-labelledby="op-title" ref={dialog} data-office-keys=""
    onCancel={e => {
      e.preventDefault();
      if (view.current?.cancel()) return;
      if (sample) setSample(null);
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
      if (e.code === 'Delete' && !e.repeat) { e.preventDefault(); remove(); }
      if (e.altKey && !ctrl && e.code === 'KeyR' && !e.repeat) {
        e.preventDefault();
        patch({ rx: 0, ry: 0, rz: 0 });
      }
      if (ctrl || e.altKey || e.repeat || sample) return;
      if (e.code === 'Tab' && e.shiftKey && e.target instanceof HTMLCanvasElement) { e.preventDefault(); toggleSnap(); }
      const action = tools.find(([, , key]) => e.code === 'Key' + key);
      if (action) { e.preventDefault(); tool(action[0]); }
      if (['KeyX', 'KeyY', 'KeyZ'].includes(e.code)) { e.preventDefault(); toggleAxis(e.code[3].toLowerCase() as PartAxis); }
    }}
    onKeyUp={e => e.stopPropagation()}>
    <header>
      <Box size={20} />
      <h2 id="op-title" aria-label="3D 가구 만들기">3D 가구<span> 만들기</span></h2>
      <small>{model.width / 100} × {model.height / 100}칸</small>
      <label className="op-samples">
        <select value={sample ?? ''} aria-label="기본 가구 불러오기" onChange={e => setSample(e.target.value as PartSample)}>
          <option value="" disabled>기본 가구 불러오기</option>
          {Object.entries(samples).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <ChevronDown size={14}/>
      </label>
      <span className="op-grow"/>
      <button type="button" title="되돌리기 (Ctrl+Z)" aria-label="되돌리기" disabled={!canUndo} onClick={() => history(false)}><Undo2 size={16}/></button>
      <button type="button" title="다시 실행 (Ctrl+Y)" aria-label="다시 실행" disabled={!canRedo} onClick={() => history(true)}><Redo2 size={16}/></button>
      <button type="button" title="목록으로 (Esc)" aria-label="목록으로" onClick={() => onFinish(false)}><X size={19}/></button>
    </header>
    {sample && <div className="op-prompt" role="alert">
      <span>현재 가구를 ‘{samples[sample]}’ 모양으로 바꿀까요?</span>
      <button type="button" onClick={() => setSample(null)}>취소</button>
      <button type="button" className="op-primary" onClick={() => replace(sample)}>바꾸기</button>
    </div>}
    <div className="op-body">
      <div className="op-work">
        <div className="op-tools" role="group" aria-label="부품 추가">
          <Plus size={16} /><b>추가</b>
          {(Object.keys(shapes) as PartShape[]).map(shape =>
            <button type="button" key={shape} disabled={atLimit} aria-label={shapes[shape] + ' 추가'} onClick={() => add(shape)}>
              <PartIcon shape={shape}/>{shapes[shape]}
            </button>)}
          <span className="op-grow"/>
          <div className="op-snap" role="group" aria-label="스냅 설정">
            <button type="button" title="격자에 맞춰 조절 · 드래그 중 Ctrl로 잠시 전환" aria-label="스냅"
              aria-pressed={snap.enabled} onClick={toggleSnap}><Magnet size={15}/><span>스냅</span></button>
            <select aria-label="스냅 간격" title="한 칸을 100으로 나눈 간격" value={snap.step}
              onChange={e => { setSnap({ ...snap, step: Number(e.target.value) as PartSnap['step'], enabled: true }); host.current?.querySelector('canvas')?.focus(); }}>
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
              {positions.map(([axis, name]) => <button type="button" key={axis} disabled={surface} aria-label={axis.toUpperCase() + '축 고정'}
                title={name + ' 방향만 조절 (' + axis.toUpperCase() + ')'} aria-pressed={locked === axis}
                onClick={() => toggleAxis(axis)}>{axis.toUpperCase()}</button>)}
            </div>
          </div>
          <button type="button" className="op-home" aria-label="시점 초기화" title="시점 초기화 (휠 클릭)" onClick={() => view.current?.reset()}><RotateCcw size={16}/></button>
          <span className="op-hint">{preview?.match ? <b>{preview.match}</b> : <MousePointer2 size={13}/>}{hint}</span>
        </div>
      </div>
      <div className="op-inspector">
        <div className="op-title"><b>부품</b><small>{model.parts.length} / {MAX_PARTS}</small>
          <span className="op-grow"/>
          <button type="button" title="선택한 부품 복제 (Ctrl+D)" aria-label="부품 복제" disabled={atLimit} onClick={() => add(part.shape, true)}><Copy size={15}/></button>
          <button type="button" title={model.parts.length === 1 ? '최소 한 개는 남겨 주세요' : '선택한 부품 삭제 (Del)'} aria-label="부품 삭제" disabled={model.parts.length === 1} onClick={remove}><Trash2 size={15}/></button>
        </div>
        <div className="op-list" ref={list} role="group" aria-label="부품 목록">
          {model.parts.map((p, i) => <button type="button" key={i} aria-pressed={i === selected} onPointerEnter={() => view.current?.highlight(i)} onPointerLeave={() => view.current?.highlight(-1)} onClick={() => setChoice(i)}>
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
          <div className="op-measure op-angles"><b title="Alt + R로 각도 초기화">회전</b>
            {positions.map(([key]) => <Measure key={key} label={key.toUpperCase() + ' 회전'} min={-180} max={180}
              {...scrub(angleField[key])} />)}
          </div>
          <small className="op-input-help">클릭해 입력 · 좌우로 끌어 조절 <span>100 = 한 칸</span></small>
          <PartColor value={part.color} onSet={color => patch({color})}/>
          {part.shape === 'box' && <div className="op-line"><b>표면</b>
            <select aria-label="표면 무늬" value={part.finish ?? ''} onChange={e => patch({ finish: (e.target.value || undefined) as FurniturePart['finish'] })}>
              <option value="">단색</option><option value="screen">모니터 화면</option><option value="keys">키보드</option>
            </select>
          </div>}
        </div>
      </div>
    </div>
    <footer>
      {note ? <span role="alert">{note}</span> : <span>{atLimit ? '부품을 더 추가하려면 먼저 하나를 지우세요.' : '자동 저장 · 이미 놓은 가구에도 반영돼요.'}</span>}
      <span className="op-grow"/>
      <button type="button" onClick={() => onFinish(false)}>목록으로</button>
      <button type="button" className="op-primary" onClick={() => onFinish(true)}><Check size={16}/>가구 놓기</button>
    </footer>
  </dialog>;
}
