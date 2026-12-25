/** 새로 그려야 하는 곳과 같은 방의 다른 그림 (설계 5.6). 그림을 넣으면 숫자가 줄어드는 것이 보인다. */
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ANGLE_EX_MAX } from '@/shared/bae/angle/order';
import { useMotionPref } from '@/hooks/useMotionPref';
import { ANGLE_WALL_KO, type AngleChip, type AngleController, type AngleUi } from '../../angle/controller';
import type { AngleWall } from '../../angle/drag';
import { gapWord } from '../../angle/gapWord';
import { PickButtons } from '../../pick/PickButtons';

/** 바뀐 숫자가 보이던 숫자에서 이어진다 */
function useRoll(v: number | null) {
  const el = useRef<HTMLElement>(null); const shown = useRef(v); const { reduce } = useMotionPref();
  useLayoutEffect(() => {
    const from = shown.current; const n = el.current; shown.current = v; if (!n || v === null || from === null || from === v || reduce) return;
    let raf = 0; const t0 = performance.now(); const put = (x: number) => { shown.current = x; n.textContent = String(x); };
    const step = (t: number) => { const k = Math.min(1, Math.max(0, (t - t0) / 420)); put(Math.round(from + (v - from) * (1 - (1 - k) ** 3))); if (k < 1) raf = requestAnimationFrame(step); };
    put(from); raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
  }, [v, reduce]);
  return el;
}
const WALLS: AngleWall[] = ['front', 'right', 'back', 'left'];

export interface AngleRoomProps { c: AngleController; u: AngleUi; /** 지금 카메라와 조심할 것 */ facts?: ReactNode; onPick(): void; onFiles(f: File[]): void }
export function AngleRoom({ c, u, facts, onPick, onFiles }: AngleRoomProps) {
  const word = gapWord(u.gap); const num = useRoll(u.gap); const n = u.chips.length;
  return (
    <>
      <section className={`bae-ag-gap${word ? ` is-${word.tone}` : ''}`} aria-label="새로 그려야 하는 곳">
        <p className="bae-ag-gaph"><span>새로 그려야 하는 곳</span>{u.gap === null ? <span className="bae-hint">재는 중</span> : <strong className="bae-num"><b ref={num}>{u.gap}</b>%</strong>}</p>
        <div className="bae-ag-gapbar" aria-hidden="true"><i style={{ transform: `scaleX(${(u.gap ?? 0) / 100})` }} /></div>
        <p className="bae-ag-gapw">{word?.text ?? '카메라를 옮기면 여기에 나와요.'}{u.gapMore ? <span className="bae-hint">{u.gapMore}</span> : null}</p>
      </section>
      {facts}
      <section className="bae-ag-room" aria-label="같은 방의 다른 그림">
        <p className="bae-ag-roomh"><b>같은 방의 다른 그림</b><span className="bae-hint bae-num">{n}/{ANGLE_EX_MAX}</span></p>
        <p className="bae-hint">{!n ? '회색 자리를 채워 줄 그림이에요. 이 방의 다른 벽이 보이는 그림을 넣으면 줄어들어요.' : u.kind === 'interior' ? '방 그림에서, 그 그림이 바라보는 벽을 눌러 주세요.' : '도면에서 번호를 끌어 자리를 잡아 주세요.'}</p>
        {n ? <ul className="bae-ag-list">{u.chips.map((x) => <Card key={x.i} c={c} x={x} off={u.drawing} />)}</ul> : null}
        <PickButtons label="같은 방의 다른 그림" off={!u.canAdd} onPick={onPick} onFiles={onFiles} />
      </section>
    </>
  );
}
function Card({ c, x, off }: { c: AngleController; x: AngleChip; off: boolean }) {
  return (
    <li className={`bae-ag-card${x.on ? ' is-on' : ''}${x.off ? ' is-off' : ''}${x.err ? ' is-err' : ''}`} style={{ ['--exc' as string]: x.color }}>
      <button type="button" className="bae-ag-cardb" aria-pressed={x.on} title="도면에서 이 번호를 끌면 자리가, 과녁을 끌면 방향이 바뀌어요" onClick={() => c.exPick(x.i)}>
        {x.thumb ? <img src={x.thumb} alt="" /> : <span className="bae-ag-noimg" />}
        <span className="bae-ag-cardn"><b><span className="bae-ag-no bae-num">{x.n}</span>{x.name}</b><span className="bae-hint">{x.sub}</span></span>
      </button>
      {x.wall ? (
        <div className="bae-ag-walls" role="group" aria-label={`${x.n}번 그림이 바라보는 벽`}>
          {WALLS.map((w) => <button key={w} type="button" data-w={w} aria-label={ANGLE_WALL_KO[w]} title={ANGLE_WALL_KO[w]} aria-pressed={x.wall === w} disabled={off} onClick={() => c.exWall(x.i, w)} />)}
          <span aria-hidden="true">{ANGLE_WALL_KO[x.wall]}</span>
        </div>
      ) : null}
      <div className="bae-ag-carda">
        {x.ready ? <button type="button" className="bae-link" aria-pressed={x.off} disabled={off} onClick={() => c.exToggle(x.i)}>{x.off ? '다시 켜기' : '끄고 견주기'}</button> : null}
        <button type="button" className="bae-link" aria-label={`${x.n}번 그림 빼기`} disabled={off} onClick={() => c.exRemove(x.i)}>빼기</button>
      </div>
    </li>
  );
}
