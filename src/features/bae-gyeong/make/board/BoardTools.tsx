/**
 * 그림판 도구 줄 (설계 5.4). 누가 보는지로 나눈 다섯 묶음, 그 아래 정해진 자리의 설명 한 줄, 색과 고른 도구의 옵션.
 * 이름은 늘 보이고 스위치로 끈다(이 PC 에 기억). 단추에는 말풍선을 달지 않는다: 설명이 나오는 자리는 한 곳이다.
 */
import { useId, useState } from 'react';
import {
  type LucideIcon, ArrowUpRight, Circle, Eraser, Highlighter, MousePointer2, Move, PaintBucket, Pencil, Pipette, Redo2, Slash, Square, Trash2, Type, Undo2,
} from 'lucide-react';
import { SWATCHES } from '@/shared/bae/order/constants';
import { benchPrefs } from '../../state/benchPrefs';
import type { Board, BoardTool, BoardUi, PlaceColor } from './Board';
import { ACT_TEXT, CLEAR_TOAST, FILLS, GAPS, GUIDE_AUTO_HINT, NOTE_TOOLS, TOOL_GROUPS, TOOL_TEXT, WIDTHS, toldOf, toolOptions, type BoardAct } from './boardText';

type Key = BoardTool | BoardAct;
const ICON: Record<Key, LucideIcon> = {
  pen: Pencil, line: Slash, rect: Square, ellipse: Circle, fill: PaintBucket, eraser: Eraser, picker: Pipette, arrow: ArrowUpRight, text: Type, mark: Highlighter, select: MousePointer2, guide: Move,
  undo: Undo2, redo: Redo2, clearPaint: Eraser, clearNotes: Highlighter, clearAll: Trash2,
};
const isTool = (k: Key): k is BoardTool => k in TOOL_TEXT;

export function BoardTools({ board, u, ink = false }: { board: Board; u: BoardUi; /** 그림 위에 그려서 알려 주는 종이 (투시선이 없다) */ ink?: boolean }) {
  const id = useId();
  const [names, setNames] = useState(() => benchPrefs.get('boardNames'));
  const [at, setAt] = useState<Key | null>(null);   // 올려 둔 · 초점이 간 단추
  const told = at ?? u.tool; const was = isTool(told) ? TOOL_TEXT[told].was : null;
  const { name: toldName } = isTool(told) ? TOOL_TEXT[told] : ACT_TEXT[told];
  const act: Record<BoardAct, { off: boolean; go(): void }> = {
    undo: { off: !u.canUndo, go: () => void board.undo() }, redo: { off: !u.canRedo, go: () => void board.redo() },
    clearPaint: { off: !u.painted, go: () => board.clearPaint() }, clearNotes: { off: !u.noteCount, go: () => board.clearNotes() },
    clearAll: { off: !u.hasContent && !u.tilt, go: () => { board.clearAll(); board.toast(CLEAR_TOAST); } },
  };
  // 못 누르는 단추도 disabled 로 만들지 않는다: 누른 뒤에 꺼지면 초점이 창 밖으로 빠져 Esc 와 Tab 이 듣지 않는다
  const button = (k: Key, name: string, more: Record<string, unknown>) => {
    const I = ICON[k];
    return (
      <button key={k} type="button" className="bb-tool" aria-label={name} aria-describedby={`${id}say`} data-k={k} {...more}
        onPointerEnter={() => setAt(k)} onPointerLeave={() => setAt(null)} onFocus={() => setAt(k)} onBlur={() => setAt(null)}>
        <I size={16} aria-hidden="true" />{names ? <span className="bb-tool-name">{name}</span> : null}
      </button>
    );
  };
  const options = toolOptions(u.tool);

  return (
    <div className={`bb-tools${names ? '' : ' is-bare'}`} role="group" aria-label="그림판 도구">
      <div className="bb-groups">
        {TOOL_GROUPS.map((g) => (
          <div key={g.title} className={`bb-group${g.tools.some((t) => NOTE_TOOLS.includes(t)) ? ' is-note' : ''}`} role="group" aria-label={g.title}>
            <p className="bb-group-h" aria-hidden="true">{g.title}</p>
            <div className="bb-group-tools">
              {g.tools.filter((t) => !(ink && t === 'guide')).map((t) => button(t, TOOL_TEXT[t].name, { 'aria-pressed': u.tool === t, onClick: () => board.setTool(t) }))}
              {g.acts.map((a) => button(a, ACT_TEXT[a].name, { 'aria-disabled': act[a].off || undefined, onClick: () => { if (!act[a].off) act[a].go(); } }))}
            </div>
          </div>
        ))}
      </div>
      <div className="bb-say">
        <p id={`${id}say`}><b>{toldName}</b>{told === 'guide' && u.guide.type === 'auto' ? GUIDE_AUTO_HINT : toldOf(told, ink)}{was ? <span className="bb-was">예전 이름: {was}</span> : null}</p>
        <button type="button" className="bw-switch bb-names" role="switch" aria-checked={names} onClick={() => { benchPrefs.set('boardNames', !names); setNames(!names); }}><span className="bw-switch-track" />이름 보이기</button>
      </div>
      <div className="bb-opts">
        <div className="bb-colors" role="group" aria-label="색">
          {SWATCHES.map((c) => <button key={c} type="button" className="bb-swatch" style={{ background: c }} title={c} aria-label={`색 ${c}`} aria-pressed={u.color === c} onClick={() => board.setColor(c)} />)}
          <label className={`bb-any${SWATCHES.includes(u.color) ? '' : ' is-on'}`} title="직접 고르기"><span className="bae-vh">색 직접 고르기</span><span className="bb-any-now" style={{ background: u.color }} aria-hidden="true" /><input type="color" value={u.color.toLowerCase()} onChange={(e) => board.setColor(e.target.value)} /></label>
        </div>
        {u.placeColors.length ? <PlaceColors board={board} id={id} color={u.color} list={u.placeColors} /> : null}
        {options.includes('width') ? <Seg label="굵기" items={WIDTHS} value={u.width} onPick={(v) => board.setWidth(v)} /> : null}
        {options.includes('fillMode') ? <Seg label="안쪽" items={FILLS} value={u.fillMode} onPick={(v) => board.setFillMode(v)} /> : null}
        {options.includes('gap') ? <Seg label="선이 끊긴 곳도 채우기" items={GAPS} value={u.gap} onPick={(v) => board.setGap(v)} /> : null}
        {NOTE_TOOLS.includes(u.tool) || u.tool === 'select' ? <label className="bae-switch bb-small"><input type="checkbox" checked={u.showNotes} onChange={(e) => board.setShowNotes(e.target.checked)} />메모 보이기</label> : null}
      </div>
    </div>
  );
}

function Seg<T extends string | number>({ label, items, value, onPick }: { label: string; items: [T, string][]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="bb-seg-row" role="group" aria-label={label}>
      <span className="bae-label" aria-hidden="true">{label}</span>
      <div className="bae-seg">{items.map(([v, name]) => <button key={String(v)} type="button" className="bae-btn bae-btn-s" aria-pressed={value === v} onClick={() => onPick(v)}>{name}</button>)}</div>
    </div>
  );
}

function PlaceColors({ board, id, color, list }: { board: Board; id: string; color: string; list: PlaceColor[] }) {
  return (
    <div className="bb-place" role="group" aria-labelledby={`${id}pl`}>
      <span className="bae-label" id={`${id}pl`} title="이 색으로 칠하면 이 장소의 색이 돼요">기준 배경 색</span>
      <div className="bb-colors">
        {list.map((c, i) => (
          <button key={c.hex + i} type="button" className="bb-swatch" style={{ background: c.hex }} aria-pressed={color === c.hex.toUpperCase()} title={(c.name ? c.name + ' ' : '') + c.hex} aria-label={'기준 배경 색 ' + c.hex} onClick={() => board.pickPlaceColor(c.hex)} />
        ))}
      </div>
    </div>
  );
}
