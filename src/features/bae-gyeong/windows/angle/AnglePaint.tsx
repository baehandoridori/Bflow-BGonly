/** '이 위에 그리기'의 도구 (설계 5.6). 이름과 묶음은 그림판과 같다: 칠한 것은 밑그림에 들어가고, 빨간 것은 PD 만 읽는다. */
import { useState } from 'react';
import { ArrowUpRight, Eraser, Highlighter, Pencil, Pipette, Trash2, Type, Undo2, type LucideIcon } from 'lucide-react';
import { SWATCHES } from '@/shared/bae/order/constants';
import type { AngleController, AngleTool, AngleUi } from '../../angle/controller';
import { ACT_TEXT, TOOL_TEXT } from '../../make/board/boardText';
import '../../make/board/board.css';

type Tool = Exclude<AngleTool, ''>;
const TOOLS: Record<Tool, { name: string; say: string; icon: LucideIcon }> = {
  brush: { name: TOOL_TEXT.pen.name, say: '회색 자리를 대충 칠해요. 그 색과 모양대로 채워 줘요.', icon: Pencil },
  erase: { name: TOOL_TEXT.eraser.name, say: '칠한 것만 지워요. 그림은 그대로예요.', icon: Eraser },
  pick: { name: TOOL_TEXT.picker.name, say: TOOL_TEXT.picker.desc, icon: Pipette },
  text: { name: TOOL_TEXT.text.name, say: '누른 자리에 말을 적어요. 적은 말을 다시 누르면 고쳐요. 그림에는 안 나와요.', icon: Type },
  arrow: { name: TOOL_TEXT.arrow.name, say: TOOL_TEXT.arrow.desc, icon: ArrowUpRight },
  mark: { name: TOOL_TEXT.mark.name, say: TOOL_TEXT.mark.desc, icon: Highlighter },
};
const GROUPS: { title: string; tools: Tool[]; note?: true }[] = [{ title: '그림에 들어가요', tools: ['brush', 'erase', 'pick'] }, { title: 'PD만 읽어요', tools: ['text', 'arrow', 'mark'], note: true }];

export function AnglePaint({ c, u }: { c: AngleController; u: AngleUi }) {
  const [at, setAt] = useState<Tool | null>(null); const now = u.tool || 'brush'; const told = TOOLS[at ?? now]; const color = u.color.toUpperCase(); const paints = now !== 'text' && now !== 'arrow' && now !== 'mark';
  const act = (k: 'undo' | 'clearAll', name: string, off: boolean, I: LucideIcon, go: () => void) => <button type="button" className="bb-tool" title={k === 'undo' ? '칠한 것과 메모를 마지막 것부터 하나씩' : '칠한 것과 메모를 모두 지워요'} aria-disabled={off || undefined} onClick={() => { if (!off) go(); }}><I size={16} aria-hidden="true" /><span className="bb-tool-name">{name}</span></button>;
  return (
    <div className="bb-root bae-ag-paintbar" role="group" aria-label="이 위에 그리기">
      <div className="bb-tools">
        <div className="bb-groups">
          {GROUPS.map((g) => (
            <div key={g.title} className={`bb-group${g.note ? ' is-note' : ''}`} role="group" aria-label={g.title}>
              <p className="bb-group-h" aria-hidden="true">{g.title}</p>
              <div className="bb-group-tools">
                {g.tools.map((k) => { const I = TOOLS[k].icon; return <button key={k} type="button" className="bb-tool" data-k={k} aria-pressed={now === k} onClick={() => c.setTool(k)} onPointerEnter={() => setAt(k)} onPointerLeave={() => setAt(null)} onFocus={() => setAt(k)} onBlur={() => setAt(null)}><I size={16} aria-hidden="true" /><span className="bb-tool-name">{TOOLS[k].name}</span></button>; })}
              </div>
            </div>
          ))}
          <div className="bb-group" role="group" aria-label="되돌리기">
            <p className="bb-group-h" aria-hidden="true">되돌리기</p>
            <div className="bb-group-tools">{act('undo', ACT_TEXT.undo.name, !u.undo, Undo2, () => c.undo())}{act('clearAll', '모두 지우기', !u.clear, Trash2, () => c.clearPaint())}</div>
          </div>
        </div>
        <div className="bb-say"><p><b>{told.name}</b>{told.say}</p></div>
        <div className="bb-opts">
          {paints ? (
            <>
              <div className="bb-colors" role="group" aria-label="색">
                {SWATCHES.map((v) => <button key={v} type="button" className="bb-swatch" style={{ background: v }} title={v} aria-label={`색 ${v}`} aria-pressed={color === v} onClick={() => c.setColor(v)} />)}
                <label className={`bb-any${SWATCHES.includes(color) ? '' : ' is-on'}`} title="직접 고르기"><span className="bae-vh">색 직접 고르기</span><span className="bb-any-now" style={{ background: u.color }} aria-hidden="true" /><input type="color" value={u.color.toLowerCase()} onChange={(e) => c.setColor(e.target.value)} /></label>
              </div>
              <label className="bae-ag-wide"><span className="bae-label">굵기</span><input className="bae-ag-range" type="range" min={4} max={120} step={1} value={u.brush} aria-valuetext={`${u.brush}`} onChange={(e) => c.setBrush(Number(e.target.value))} /><span className="bae-ag-dot" aria-hidden="true" style={{ transform: `scale(${u.brush / 120})` }} /></label>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
