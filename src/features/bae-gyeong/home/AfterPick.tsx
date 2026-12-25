/**
 * 끝나면 이어서 (설계 5.2). 기다리는 동안에는 무엇을 이어 할지 고르는 스위치(AfterPick), 다 그린 뒤에는 어디까지 했는지(AfterDone).
 */
import { useEffect } from 'react';
import { AlertTriangle, Check, Circle, FolderOpen, Loader2 } from 'lucide-react';
import { afterFailText, type BaeAfterStep } from '../state/afterSteps';
import { useBaeAfter } from '../state/useBaeAfter';
import { useBaeMake } from '../state/useBaeMake';
import { useBaeTools } from '../state/useBaeTools';
import { baeUpParent, baeUpRunning, useBaeUpscale } from '../state/useBaeUpscale';
import '../windows/bae-windows.css';

const STEPS: readonly BaeAfterStep[] = ['noise', 'upscale', 'save'];
const NAME: Record<BaeAfterStep, string> = { noise: '노이즈 제거', upscale: '4K로 키우기', save: 'PNG로 저장' };

/** scope 'marks' = 표시한 곳만 고치는 중: 끼울 조각이 지금 그림을 따라가므로 노이즈 제거를 따로 고르지 않는다. */
export function AfterPick({ scope }: { scope: 'marks' | 'all' | null }) {
  const { pick, folder, again } = useBaeAfter(); const { setPick, askAgain, askFolder, changeFolder } = useBaeAfter.getState();
  const once = useBaeMake((s) => !!again && s.job?.fix?.from === again);   // 4K 그림에서 고치러 왔다: 이번 한 번만 켜져 있다
  const isOn = (s: BaeAfterStep) => pick[s] || (s === 'upscale' && once);
  const turn = (s: BaeAfterStep) => { if (s === 'upscale' && once) askAgain(null); if (s !== 'upscale' || !once || pick[s]) void setPick(s, !isOn(s)); };
  useEffect(() => { void askFolder(); }, [askFolder]);
  return (
    <section className="bae-sec" aria-label="끝나면 이어서">
      <h4 className="bae-sec-h">끝나면 이어서</h4>
      <div className="bae-after">
        {STEPS.filter((s) => !(s === 'noise' && scope === 'marks')).map((s) => (
          <div key={s} className="bae-after-row">
            <button type="button" className="bw-switch" role="switch" aria-checked={isOn(s)} onClick={() => turn(s)}><span className="bw-switch-track" />{NAME[s]}</button>
            {s !== 'save' ? <span className="bae-hint bae-num">0원</span> : pick.save && folder ? (
              <span className="bae-after-dir"><span className="bae-hint" title={`'${folder}' 폴더에 저장해요`}>{folder}</span><button type="button" className="bae-link" onClick={() => void changeFolder()}>바꾸기</button></span>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}

/** 이 그림에 이어서 한 일. 이어서 한 일이 없으면 아무것도 보이지 않는다. running = 하는 중이거나 멈췄을 때만 보인다 (고치기로 넘어간 뒤). */
export function AfterDone({ jobId, running }: { jobId: string; running?: boolean }) {
  const at = useBaeAfter((s) => s.at[jobId]);
  const noise = useBaeTools((s) => s.busy[jobId]?.step ?? '');
  const up = useBaeUpscale((s) => (s.quiet && baeUpParent(s) === jobId ? s.quiet.step : s.quiet || baeUpRunning(s.up?.phase) ? '앞 그림을 키우는 중이에요. 끝나면 할게요' : ''));
  if (!at || (running && !at.doing && !at.failed)) return null;
  const said = (s: BaeAfterStep) => {
    if (at.done.includes(s)) return s === 'noise' ? '지웠어요' : s === 'save' ? at.file ?? '저장했어요' : at.bigId ? '키웠어요' : '이미 4K 크기예요';
    if (at.doing === s) return s === 'noise' ? noise || '지우는 중' : s === 'upscale' ? up || '키우는 중' : '저장하는 중';
    return at.failed ? (at.failed.step === s ? '멈췄어요' : '안 했어요') : '';
  };
  return (
    <section className="bae-sec" aria-label="이어서 한 일">
      <h4 className="bae-sec-h">{at.doing ? '이어서 하는 중' : '이어서 한 일'}</h4>
      <ul className="bae-after">
        {at.steps.map((s) => (
          <li key={s} className={`bae-after-row${at.failed?.step === s ? ' is-bad' : ''}`}>
            {at.done.includes(s) ? <Check size={16} aria-hidden="true" className="bae-after-ok" /> : at.doing === s ? <Loader2 size={16} aria-hidden="true" className="bae-spin" /> : at.failed?.step === s ? <AlertTriangle size={16} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" className="bae-after-wait" />}
            <span>{NAME[s]}</span><span className="bae-hint bae-num">{said(s)}</span>
          </li>
        ))}
      </ul>
      {at.failed ? <p className="bae-op-status is-error" role="alert"><AlertTriangle size={14} aria-hidden="true" /><span>{afterFailText(at)}</span></p> : null}
      {at.failed?.step === 'save' ? <button type="button" className="bae-btn bae-btn-tint bae-btn-s" onClick={() => void useBaeAfter.getState().saveAgain(jobId)}><FolderOpen size={14} aria-hidden="true" />폴더 고르고 저장</button> : null}
    </section>
  );
}
