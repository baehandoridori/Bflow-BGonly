/**
 * 사무실 화이트보드의 도구 막대 — 그림판 위의 얇은 한 줄. 그리는 자리를 가리지 않는다(그림판 위에 떠 있지 않다).
 *
 * 왼쪽부터 종류별로 묶는다: 그리기(펜 · 지우개) / 도형(직선 · 화살표 · 네모 · 원) / 고치기(고르기 · 고른 것 지우기) / 색 / 굵기,
 * 오른쪽에 되돌리기 · 레이어 · 모두 지우기 · 화면(배율 · 맞춤). 단축키는 단추의 풍선말에 적는다.
 * 아이콘은 앱이 쓰는 묶음(lucide)의 것이고, 색은 앱의 토큰만 쓴다(종이와 잉크의 색만 그림의 색이라 인라인이다).
 *
 * - 색 견본은 '이 종이에서 보이는 색'으로 칠한다(officeShownInk). 저장하는 값과 다를 수 있다 — 기본 펜이 그렇다.
 * - 마우스로 단추를 눌러도 포커스는 그림판에 남긴다(Space 로 옮기기 · 단축키가 계속 먹게). Tab 으로는 단추에 갈 수 있다.
 * - 쓸 수 없는 단추는 disabled 대신 aria-disabled 다(포커스가 바닥으로 떨어지면 키가 사무실로 샌다).
 */
import { useState } from 'react';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { ArrowDown, ArrowUp, Circle, Eraser, Eye, EyeOff, Layers, Minus, MousePointer2, MoveUpRight, Pencil, Plus, Redo2, Scan, Square, Trash2, Undo2 } from 'lucide-react';
import type { WhiteboardLayer } from '@/types/whiteboard';
import { OFFICE_WB_ERASER_WIDTHS, OFFICE_WB_PEN_WIDTHS, officeInkOn, officeInkSwatches, officeSameColor, officeShownInk } from '../domain/officeWhiteboard';
import type { OfficeWbTool } from '../domain/officeWhiteboard';

export type OfficeWbMenu = 'shot' | 'clear' | 'layers' | null;

export interface OfficeWhiteboardBarProps {
  tool: OfficeWbTool;
  onTool: (tool: OfficeWbTool) => void;
  /** 펜의 색(저장하는 값)과 종이의 색. */
  color: string;
  bg: string;
  onColor: (color: string) => void;
  /** 지금 도구의 굵기. */
  width: number;
  onWidth: (width: number) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  /** 고른 획의 수. */
  selected: number;
  onRemoveSelected: () => void;
  /** 보드에 획이 있는지(없으면 '모두 지우기'를 쓸 수 없다). */
  hasStrokes: boolean;
  /** 같이 그리는 보드인지(모두 지우기의 안내가 달라진다). */
  live: boolean;
  onClear: () => void;
  /** 보이는 배율(1 = 100%). 아직 모르면 null. */
  zoom: number | null;
  onZoom: (step: number) => void;
  onFit: () => void;
  /** 보기만 하는 중(그리는 도구를 쓸 수 없다). */
  locked: boolean;
  menu: OfficeWbMenu;
  onMenu: (menu: OfficeWbMenu) => void;
  layers: WhiteboardLayer[];
  activeLayerId: string;
  /** 레이어마다 획이 몇 개인지(지우기 전에 한 번 더 묻는 데 쓴다). */
  strokeCount: (layerId: string) => number;
  onLayerSelect: (id: string) => void;
  onLayerToggle: (id: string) => void;
  onLayerAdd: () => void;
  onLayerRemove: (id: string) => void;
  onLayerRename: (id: string, name: string) => void;
  onLayerUp: (id: string) => void;
  onLayerDown: (id: string) => void;
}

const ICON = { size: 16, strokeWidth: 1.75 } as const;

const DRAW_TOOLS: ReadonlyArray<{ tool: OfficeWbTool; name: string; keys: string; icon: ReactNode }> = [
  { tool: 'pen', name: '펜', keys: 'P', icon: <Pencil {...ICON} /> },
  { tool: 'eraser', name: '지우개', keys: 'E', icon: <Eraser {...ICON} /> },
];
const SHAPE_TOOLS: ReadonlyArray<{ tool: OfficeWbTool; name: string; keys: string; icon: ReactNode }> = [
  { tool: 'line', name: '직선', keys: 'L', icon: <Minus {...ICON} /> },
  { tool: 'arrow', name: '화살표', keys: 'A', icon: <MoveUpRight {...ICON} /> },
  { tool: 'rect', name: '네모', keys: 'R', icon: <Square {...ICON} /> },
  { tool: 'ellipse', name: '원', keys: 'O', icon: <Circle {...ICON} /> },
];
/** 굵기 네 칸의 점 크기(화면의 점). */
const DOTS = [3, 5, 8, 12];

/** 마우스로 단추를 눌러도 포커스를 옮기지 않는다(글자 칸은 그대로 둔다). */
function keepFocus(event: ReactMouseEvent): void {
  if ((event.target as HTMLElement).closest('button')) event.preventDefault();
}

function IconButton({ label, keys, pressed, off, danger, onClick, children }: {
  label: string; keys?: string; pressed?: boolean; off?: boolean; danger?: boolean; onClick: () => void; children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`office-wb-btn${danger ? ' office-wb-btn--danger' : ''}`}
      title={keys ? `${label} (${keys})` : label}
      aria-label={label}
      aria-pressed={pressed}
      aria-disabled={off || undefined}
      onClick={() => { if (!off) onClick(); }}
    >
      {children}
    </button>
  );
}

export function OfficeWhiteboardBar(props: OfficeWhiteboardBarProps) {
  const { tool, color, bg, width, locked, menu, layers } = props;
  const swatches = officeInkSwatches(bg);
  const custom = !swatches.some((swatch) => officeSameColor(swatch.color, color));
  const widths = tool === 'eraser' ? OFFICE_WB_ERASER_WIDTHS : OFFICE_WB_PEN_WIDTHS;
  const toolButton = (item: { tool: OfficeWbTool; name: string; keys: string; icon: ReactNode }) => (
    <IconButton key={item.tool} label={item.name} keys={item.keys} pressed={tool === item.tool} off={locked} onClick={() => props.onTool(item.tool)}>{item.icon}</IconButton>
  );
  return (
    <div className="office-wb-bar" role="toolbar" aria-label="화이트보드 도구" onMouseDown={keepFocus}>
      {/* 좁은 창에서는 오른쪽 묶음이 통째로 다음 줄로 내려간다. */}
      <div className="office-wb-side">
      <div className="office-wb-group" role="group" aria-label="그리기">{DRAW_TOOLS.map(toolButton)}</div>
      <div className="office-wb-group" role="group" aria-label="도형">{SHAPE_TOOLS.map(toolButton)}</div>
      <div className="office-wb-group" role="group" aria-label="고치기">
        {toolButton({ tool: 'select', name: '고르기', keys: 'V', icon: <MousePointer2 {...ICON} /> })}
        {props.selected > 0 && (
          <button type="button" className="office-wb-text" title="고른 것 지우기 (Delete)" onClick={props.onRemoveSelected}>{props.selected}개 지우기</button>
        )}
      </div>
      <div className="office-wb-group" role="group" aria-label="색">
        {/* 받침은 종이의 색, 그 위의 점은 그 종이에서 보이는 색(그림의 색이라 인라인이다). */}
        <span className="office-wb-tray" style={{ background: bg, color: officeInkOn(bg) }}>
        {swatches.map((swatch) => (
          <button
            key={swatch.color}
            type="button"
            className="office-wb-swatch"
            title={swatch.name}
            aria-label={swatch.name}
            aria-pressed={officeSameColor(swatch.color, color)}
            aria-disabled={locked || undefined}
            onClick={() => { if (!locked) props.onColor(swatch.color); }}
          >
            <i style={{ background: officeShownInk(swatch.color, bg) }} />
          </button>
        ))}
        <label className="office-wb-swatch office-wb-swatch--custom" title="다른 색" data-on={custom || undefined}>
          {custom ? <i style={{ background: officeShownInk(color, bg) }} /> : <Plus size={12} strokeWidth={2} aria-hidden="true" />}
          <input type="color" aria-label="다른 색 고르기" value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#000000'} onChange={(event) => { if (!locked) props.onColor(event.target.value); }} />
        </label>
        </span>
      </div>
      <div className="office-wb-group" role="group" aria-label="굵기">
        {widths.map((value, i) => (
          <button
            key={value}
            type="button"
            className="office-wb-btn office-wb-width"
            title={`굵기 ${value} ( [ · ] 로 조절 )`}
            aria-label={`굵기 ${value}`}
            aria-pressed={width === value}
            aria-disabled={locked || undefined}
            onClick={() => { if (!locked) props.onWidth(value); }}
          >
            <i style={{ width: DOTS[i], height: DOTS[i] }} />
          </button>
        ))}
        <span className="office-wb-num" aria-label={`지금 굵기 ${width}`}>{width}</span>
      </div>
      </div>

      <div className="office-wb-side office-wb-side--end">
      <div className="office-wb-group" role="group" aria-label="되돌리기">
        <IconButton label="되돌리기" keys="Ctrl+Z" off={locked || !props.canUndo} onClick={props.onUndo}><Undo2 {...ICON} /></IconButton>
        <IconButton label="다시 하기" keys="Ctrl+Shift+Z" off={locked || !props.canRedo} onClick={props.onRedo}><Redo2 {...ICON} /></IconButton>
      </div>
      <div className="office-wb-group" role="group" aria-label="보드">
        <span className="office-wb-anchor" data-wb-menu>
          <button type="button" className="office-wb-btn office-wb-btn--wide" title="레이어" aria-label={`레이어 ${layers.length}장`} aria-expanded={menu === 'layers'} aria-disabled={locked || undefined}
            onClick={() => { if (!locked) props.onMenu(menu === 'layers' ? null : 'layers'); }}>
            <Layers {...ICON} />{layers.length > 1 && <span className="office-wb-count">{layers.length}</span>}
          </button>
          {menu === 'layers' && <LayerMenu {...props} />}
        </span>
        <span className="office-wb-anchor" data-wb-menu>
          <IconButton label="모두 지우기" danger off={locked || !props.hasStrokes} onClick={() => props.onMenu(menu === 'clear' ? null : 'clear')}><Trash2 {...ICON} /></IconButton>
          {menu === 'clear' && (
            <div className="office-wb-pop office-wb-pop--confirm" role="alertdialog" aria-label="모두 지우기">
              <p>{props.live ? '보드의 그림을 모두 지워요. 같이 보는 사람의 화면에서도 지워져요.' : '이 보드의 그림을 모두 지워요.'}</p>
              <div className="office-deco-row">
                <button type="button" className="office-deco-btn office-deco-btn--danger" onClick={() => { props.onMenu(null); props.onClear(); }}>모두 지우기</button>
                <button type="button" className="office-deco-btn" onClick={() => props.onMenu(null)}>취소</button>
              </div>
            </div>
          )}
        </span>
      </div>
      <div className="office-wb-group" role="group" aria-label="화면">
        <IconButton label="축소" keys="-" onClick={() => props.onZoom(-1)}><Minus {...ICON} /></IconButton>
        <span className="office-wb-num office-wb-num--zoom" aria-label="배율">{props.zoom === null ? '' : `${Math.round(props.zoom * 100)}%`}</span>
        <IconButton label="확대" keys="+" onClick={() => props.onZoom(1)}><Plus {...ICON} /></IconButton>
        <IconButton label="종이에 맞춤" keys="0" onClick={props.onFit}><Scan {...ICON} /></IconButton>
      </div>
      </div>
    </div>
  );
}

/** 레이어 목록(위에 놓인 레이어가 위). 이름을 두 번 누르면 고친다. 그림이 있는 레이어는 지우기를 한 번 더 눌러야 지워진다. */
function LayerMenu(props: OfficeWhiteboardBarProps) {
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const sorted = [...props.layers].sort((a, b) => b.order - a.order);
  const rename = () => {
    if (editing && editing.name.trim()) props.onLayerRename(editing.id, editing.name.trim().slice(0, 30));
    setEditing(null);
  };
  const remove = (layer: WhiteboardLayer) => {
    if (props.strokeCount(layer.id) > 0 && armed !== layer.id) { setArmed(layer.id); return; }
    setArmed(null);
    props.onLayerRemove(layer.id);
  };
  return (
    <div className="office-wb-pop office-wb-pop--layers" role="group" aria-label="레이어">
      <ul>
        {sorted.map((layer, i) => (
          <li key={layer.id} data-on={layer.id === props.activeLayerId || undefined}>
            <button type="button" className="office-wb-btn" title={layer.visible ? '숨기기' : '보이기'} aria-label={`${layer.name} ${layer.visible ? '숨기기' : '보이기'}`} onClick={() => props.onLayerToggle(layer.id)}>
              {layer.visible ? <Eye size={14} strokeWidth={1.75} /> : <EyeOff size={14} strokeWidth={1.75} />}
            </button>
            {editing?.id === layer.id ? (
              <input
                className="office-wb-name"
                aria-label="레이어 이름"
                autoFocus
                maxLength={30}
                value={editing.name}
                onChange={(event) => setEditing({ id: layer.id, name: event.target.value })}
                onBlur={rename}
                onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); rename(); } }}
              />
            ) : (
              <button type="button" className="office-wb-name" title="두 번 누르면 이름 고치기" aria-pressed={layer.id === props.activeLayerId}
                onClick={() => props.onLayerSelect(layer.id)} onDoubleClick={() => setEditing({ id: layer.id, name: layer.name })}>
                {layer.name}
              </button>
            )}
            <button type="button" className="office-wb-btn" title="위로" aria-label={`${layer.name} 위로`} aria-disabled={i === 0 || undefined} onClick={() => { if (i > 0) props.onLayerUp(layer.id); }}><ArrowUp size={14} strokeWidth={1.75} /></button>
            <button type="button" className="office-wb-btn" title="아래로" aria-label={`${layer.name} 아래로`} aria-disabled={i === sorted.length - 1 || undefined} onClick={() => { if (i < sorted.length - 1) props.onLayerDown(layer.id); }}><ArrowDown size={14} strokeWidth={1.75} /></button>
            <button
              type="button"
              className={`office-wb-btn${armed === layer.id ? ' office-wb-btn--danger' : ''}`}
              title={armed === layer.id ? '한 번 더 누르면 그림과 함께 지워요' : '레이어 지우기'}
              aria-label={armed === layer.id ? `${layer.name} 지우기 — 한 번 더 누르면 그림과 함께 지워요` : `${layer.name} 지우기`}
              aria-disabled={sorted.length <= 1 || undefined}
              onClick={() => { if (sorted.length > 1) remove(layer); }}
            >
              <Trash2 size={14} strokeWidth={1.75} />
            </button>
          </li>
        ))}
      </ul>
      {armed && <p className="office-wb-warn" role="alert">그림이 있는 레이어예요. 한 번 더 누르면 그림과 함께 지워지고, 되돌릴 수 없어요.</p>}
      <button type="button" className="office-deco-btn" onClick={props.onLayerAdd}>레이어 추가</button>
    </div>
  );
}
