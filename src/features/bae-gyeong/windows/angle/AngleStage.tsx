/**
 * 다른 각도 창의 큰 그림과 도면 (설계 5.6). 그림 전체가 손잡이다: 잡고 끌면 카메라가 움직이고, 구석의 작은 쪽을 누르면 둘이 바뀐다.
 * 끌기 · 휠 · 키를 듣고 그리는 것은 controller 가 한다. 여기는 자리와 글. 단추와 안내는 그림 위가 아니라 그림 바깥 윗줄에 둔다 (그림을 가리지 않고, 귀퉁이에도 칠할 수 있게).
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Eye, Maximize2, Pencil } from 'lucide-react';
import type { AngleController, AngleUi } from '../../angle/controller';
import type { AngleDragMode } from '../../angle/drag';
import { HoldButton } from '../../home/HoldButton';

const MODES: [AngleDragMode, string, string][] = [
  ['orbit', '돌아가며 보기', '끌면 방을 돌아가며 봐요. 위아래는 카메라 높이예요.'],
  ['look', '고개 돌리기', '선 자리에서 고개만 돌려요.'],
  ['move', '옆으로 옮기기', '보는 방향은 그대로, 카메라만 옮겨요.'],
  ['vp', '투시만', '빨간 점(소실점)을 끌어요. 지평선이 같이 움직이고 뒷벽은 그대로예요.'],
];
/** 그림을 한 번 잡은 뒤의 안내: 이때부터 휠을 듣는다 */
const HELD = '휠로 다가가고, 두 번 누르면 그 물건을 봐요. Shift를 누르고 끌면 고개만 돌아요.';
const PLAN = '빨간 점을 끌면 카메라가, 과녁을 끌면 보는 곳이 움직여요. 바닥을 누르면 그 자리로 가요.';
const PAINT = '그리는 동안에는 끌어도 카메라가 움직이지 않아요.';

export function AngleStage({ c, u, onMode }: { c: AngleController; u: AngleUi; onMode(m: AngleDragMode): void }) {
  const planWrap = useRef<HTMLDivElement>(null), viewWrap = useRef<HTMLDivElement>(null);
  const plan = useRef<HTMLCanvasElement>(null), planUi = useRef<HTMLCanvasElement>(null), view = useRef<HTMLCanvasElement>(null), paint = useRef<HTMLCanvasElement>(null), note = useRef<HTMLCanvasElement>(null);
  const noteText = useRef<HTMLTextAreaElement>(null), vpDot = useRef<HTMLElement>(null);
  useEffect(() => {
    c.attach({ plan: plan.current!, planUi: planUi.current!, view: view.current!, paint: paint.current!, note: note.current!, noteText: noteText.current!, planWrap: planWrap.current!, viewWrap: viewWrap.current!, vpDot: vpDot.current });
    return () => c.close();
  }, [c]);
  useLayoutEffect(() => { c.layout(); }, [c, u.planBig]);   // 두 칸의 크기가 바뀌었다
  const on = u.ready && !u.drawing; const small = u.planBig ? '그림을 크게 보기' : '도면을 크게 보기';
  const hint = !u.ready ? '' : u.tool ? PAINT : u.planBig ? PLAN : u.armed && u.mode !== 'vp' ? HELD : MODES.find(([k]) => k === u.mode)![2];
  const ar = u.base.w && u.base.h ? u.base.w / u.base.h : 16 / 9;
  return (
    <div className="bae-ag-frame" style={{ ['--ar' as string]: String(ar), ['--car' as string]: String(u.planBig ? ar : 1.6) }}>
      <div className="bae-ag-over">
        <div className="bae-seg" role="group" aria-label="그림을 끌면">
          {MODES.map(([k, name]) => <button key={k} type="button" className="bae-btn bae-btn-s" aria-pressed={!u.tool && u.mode === k} disabled={!on} onClick={() => onMode(k)}>{name}</button>)}
        </div>
        <p className="bae-hint">{hint}</p>
        <div className="bae-ag-acts">
          <button type="button" className="bae-btn bae-btn-s bae-lamp" aria-pressed={!!u.tool} disabled={!on} title="회색 자리를 대충 칠하거나, 빨간 메모로 PD에게 알려요" onClick={() => c.setTool(u.tool ? '' : 'brush')}><Pencil size={14} aria-hidden="true" />이 위에 그리기</button>
          <HoldButton on={u.showOrig} off={!on} title="누르고 있는 동안 원래 그림이 보여요" onHold={(v) => c.setShowOrig(v)}><Eye size={14} aria-hidden="true" />원래 그림</HoldButton>
        </div>
      </div>
      <div className="bae-ag-panes">
        <div ref={viewWrap} className={`bae-ag-pane bae-ag-view${u.planBig ? ' is-small' : ''}${u.showOrig || !u.ready ? ' is-orig' : ''}`} tabIndex={0} role="application" aria-label="카메라: 끌거나 방향키로 움직여요">
          <canvas ref={view} aria-hidden="true" />
          <canvas ref={paint} className="bae-ag-paint" aria-hidden="true" />
          <canvas ref={note} className="bae-ag-note" aria-hidden="true" />
          <textarea ref={noteText} className="bae-ag-notetx" hidden rows={1} spellCheck={false} aria-label="빨간 글씨 (Enter로 넣기, Shift+Enter로 줄 바꿈, Esc로 그만두기)" />
          <div className="bae-ag-vp" hidden={!u.vp.on} style={{ ['--vx' as string]: u.vp.x + '%', ['--vy' as string]: u.vp.y + '%' }}>
            <i className="bae-ag-vph" />
            <b ref={vpDot} className="bae-ag-vpd" tabIndex={u.vp.on && !u.planBig ? 0 : -1} role="slider" aria-label="소실점. 끌거나 화살표 키로 옮겨요" aria-valuetext={u.vp.text} />
          </div>
          {u.origSrc ? <img className="bae-ag-orig" src={u.origSrc} alt="원래 그림" draggable={false} /> : null}
        </div>
        <div ref={planWrap} className={`bae-ag-pane bae-ag-plan${u.planBig ? '' : ' is-small'}${u.tool ? ' is-away' : ''}`}>
          <canvas ref={plan} aria-hidden="true" />
          <canvas ref={planUi} tabIndex={u.tool ? -1 : 0} role="application" aria-label="도면. 빨간 점은 새 카메라, 과녁은 보는 곳이에요. 끌거나, 왼쪽 오른쪽 키로 돌고 위아래 키로 다가가요" />
        </div>
        {u.tool || !u.ready ? null : <button type="button" className="bae-ib bae-ag-swap" aria-label={small} title={small} onClick={() => c.swap()}><Maximize2 size={14} aria-hidden="true" /></button>}
        {u.wait.on ? (
          <div className="bae-ag-wait" role="status">
            <div>
              <b>{u.wait.title}</b>
              {u.wait.frac != null ? <div className="bae-ag-bar"><i style={{ transform: `scaleX(${Math.max(0, Math.min(1, u.wait.frac))})` }} /></div> : null}
              {u.wait.hint ? <p className="bae-hint">{u.wait.hint}</p> : null}
              {u.wait.retry ? <button type="button" className="bae-btn bae-btn-s" onClick={() => c.retry()}>다시 해 보기</button> : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
