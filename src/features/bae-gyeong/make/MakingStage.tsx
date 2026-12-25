// 만드는 화면, 크게 보기: 머리 줄 '작게 보기' · 제목 · 작업 종류 · '그만두기', 작화지(sheet/), 오려 붙인 글자, 걸음 줄 셋.
import { useEffect, useRef } from 'react';
import { Check, Loader2, Minimize2 } from 'lucide-react';
import { useMotionPref } from '@/hooks/useMotionPref';
import type { MakingStageProps } from './ui';
import { WaitWords } from './CutPaper';
import { SheetStage } from './sheet/SheetStage';
import { SHEET } from './sheet/sheetMath';
import '../home/bench.css';
import './making-stage.css';

export function MakingStage(p: MakingStageProps) {
  const { reduce } = useMotionPref(); const done = p.phase === 'done';
  const end = useRef(p.onFinaleEnd); end.current = p.onFinaleEnd;
  useEffect(() => {
    if (!done) return undefined;
    const t = setTimeout(() => end.current?.(), reduce ? 0 : SHEET.DROP_MS + 900);
    return () => clearTimeout(t);
  }, [done, reduce]);
  return (
    <section className="bae-view bae-making" aria-labelledby="bae-make-h">
      <div className="bae-view-head">
        <button type="button" className="bae-btn bae-btn-s" onClick={p.onFold}><Minimize2 size={14} aria-hidden="true" />작게 보기</button>
        <h2 className="bae-view-title" id="bae-make-h">{p.title}</h2>
        <p className="bae-job"><span>{p.kindLabel}</span></p>
        <button type="button" className="bae-btn bae-btn-s" onClick={p.onStop}>그만두기</button>
      </div>
      <SheetStage aspect={p.aspect} sheets={p.sheets} show={null} lamp={false} liftable={!done} onLifted={() => undefined} hint label={p.phase === 'order' ? '러프' : done ? '완성된 그림' : '그리는 중인 그림'} />
      <div className="bae-make-line"><WaitWords words={p.phrases} calm={reduce} /><span className="bae-num">{p.label}</span></div>
      <ol className="bae-make-steps">
        {p.steps.map((s, i) => (
          <li key={`${i}-${s.state}`} className={`bae-make-step is-${s.state}`} aria-current={s.state === 'now' ? 'step' : undefined}>
            <p className="bae-make-step-name">
              {s.state === 'ok' ? <Check size={14} aria-hidden="true" /> : null}
              {s.state === 'now' ? <Loader2 size={14} className="bae-spin" aria-hidden="true" /> : null}
              <span>{s.name}</span>
            </p>
            <p className="bae-make-step-text">{s.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
