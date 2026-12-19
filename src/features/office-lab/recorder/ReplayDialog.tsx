/**
 * 지난 30초 다시보기 창. 열 때 모아 둔 장들을 붙잡아(창이 열린 동안은 새로 모으지 않는다) 제 박자로 다시 틀고,
 * 앞뒤를 잘라 영상(webm) · 사진(png)으로 내려받는다. 모든 일은 이 PC 안에서만 한다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { labDownload, labReplayFileName, labReplayToWebm, labReplayVideoType } from './labRecorder.ts';
import type { LabRecorder, LabReplayFrame } from './labRecorder.ts';

/** 자른 구간의 가장 짧은 길이(밀리초). */
const MIN_SPAN = 500;
const STEP = 1000 / 15;

// 두 손잡이를 한 줄에 겹친 자르기 막대 — 손잡이만 누를 수 있게 한다.
const STYLE = `
.lab-replay-dialog { gap:12px; }
.lab-replay-head { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.lab-replay-head h2 { margin:0; font-size:15px; font-weight:700; }
.lab-replay-view { position:relative; border-radius:10px; overflow:hidden; background:#000; border:1px solid rgb(var(--color-bg-border)); }
.lab-replay-view canvas { display:block; width:100%; height:auto; image-rendering:pixelated; }
.lab-replay-time { position:absolute; left:8px; bottom:8px; padding:2px 8px; border-radius:999px; background:rgb(0 0 0 / 0.6); color:#fff; font-size:12px; font-variant-numeric:tabular-nums; }
.lab-replay-bar { position:relative; height:28px; }
.lab-replay-track { position:absolute; left:0; right:0; top:11px; height:6px; border-radius:999px; background:rgb(var(--color-bg-primary)); border:1px solid rgb(var(--color-bg-border)); }
.lab-replay-sel { position:absolute; top:11px; height:6px; border-radius:999px; background:rgb(var(--color-accent) / 0.55); }
.lab-replay-bar input[type=range] { position:absolute; inset:0; width:100%; margin:0; background:transparent; pointer-events:none; -webkit-appearance:none; appearance:none; }
.lab-replay-bar input[type=range]::-webkit-slider-runnable-track { background:transparent; height:28px; }
.lab-replay-bar input[type=range]::-webkit-slider-thumb { -webkit-appearance:none; pointer-events:auto; width:14px; height:26px; margin-top:1px; border-radius:4px;
  background:rgb(var(--color-accent)); border:2px solid rgb(var(--color-bg-card)); cursor:ew-resize; }
.lab-replay-bar input.lab-replay-scrub::-webkit-slider-thumb { width:4px; height:28px; margin-top:0; border:0; border-radius:2px; background:#fff; cursor:pointer; }
.lab-replay-bar input:focus-visible { outline:none; }
.lab-replay-bar input:focus-visible::-webkit-slider-thumb { outline:2px solid rgb(var(--color-accent-sub)); outline-offset:1px; }
.lab-replay-scrubbar input.lab-replay-scrub { pointer-events:auto; cursor:pointer; }
.lab-replay-legend { display:flex; justify-content:space-between; gap:8px; font-size:12px; color:rgb(var(--color-text-secondary)); font-variant-numeric:tabular-nums; }
.lab-replay-actions { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.lab-replay-actions .lab-replay-gap { flex:1 1 auto; }
`;

const sec = (ms: number) => (ms / 1000).toFixed(1);

function frameAt(frames: readonly LabReplayFrame[], ms: number): number {
  if (!frames.length) return -1;
  const t = frames[0].t + ms;
  let lo = 0, hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (frames[mid].t <= t) lo = mid; else hi = mid - 1;
  }
  return lo;
}

export function ReplayDialog({ recorder, onClose }: { recorder: LabRecorder; onClose(): void }) {
  // 창을 연 때의 장들. 창이 열린 동안은 모으기를 멈춘다.
  const frames = useMemo(() => recorder.snapshot(), [recorder]);
  const total = frames.length > 1 ? frames[frames.length - 1].t - frames[0].t : 0;
  const [range, setRange] = useState<[number, number]>([0, total]);
  const [head, setHead] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const headRef = useRef(0);
  const rangeRef = useRef(range);
  const shown = useRef(-1);
  const drawToken = useRef(0);
  const cancel = useRef<{ cancelled: boolean } | null>(null);
  const videoType = useMemo(() => labReplayVideoType(), []);
  const empty = frames.length < 2;

  useEffect(() => {
    recorder.paused = true;
    return () => { recorder.paused = false; };
  }, [recorder]);

  // 닫히면 만들던 영상도 그만둔다.
  useEffect(() => () => { if (cancel.current) cancel.current.cancelled = true; }, []);

  const draw = useCallback((ms: number) => {
    const index = frameAt(frames, ms);
    if (index < 0 || index === shown.current) return;
    shown.current = index;
    const token = ++drawToken.current;
    const frame = frames[index];
    createImageBitmap(frame.blob).then((bitmap) => {
      const canvas = canvasRef.current;
      if (token === drawToken.current && canvas) {
        if (canvas.width !== frame.w || canvas.height !== frame.h) { canvas.width = frame.w; canvas.height = frame.h; }
        canvas.getContext('2d')?.drawImage(bitmap, 0, 0, frame.w, frame.h);
      }
      bitmap.close();
    }).catch(() => { /* 한 장을 못 풀면 그 장만 건너뛴다 */ });
  }, [frames]);

  const seek = useCallback((ms: number) => {
    headRef.current = ms;
    setHead(ms);
    draw(ms);
  }, [draw]);

  useEffect(() => { if (!empty) draw(0); }, [draw, empty]);

  // 재생: 실제 시간대로 넘기고, 자른 구간의 끝에 닿으면 처음으로 돌아간다.
  useEffect(() => {
    if (!playing || empty) return;
    let raf = 0, last = performance.now(), shownAt = 0;
    const tick = (now: number) => {
      const [start, end] = rangeRef.current;
      let next = headRef.current + (now - last);
      last = now;
      if (next > end || next < start) next = start;
      headRef.current = next;
      draw(next);
      if (now - shownAt > 100) { shownAt = now; setHead(next); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, empty, draw]);

  useEffect(() => { rootRef.current?.focus({ preventScroll: true }); }, []);

  // Esc 는 어디에 초점이 있든 닫는다.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const setTrim = (which: 0 | 1, value: number) => {
    const [start, end] = rangeRef.current;
    const next: [number, number] = which === 0 ? [Math.min(value, end - MIN_SPAN), end] : [start, Math.max(value, start + MIN_SPAN)];
    next[0] = Math.max(0, next[0]); next[1] = Math.min(total, next[1]);
    rangeRef.current = next;
    setRange(next);
    // 손잡이를 끄는 동안은 그 자리의 장면을 보여 준다.
    seek(which === 0 ? next[0] : next[1]);
  };

  const saveVideo = async () => {
    if (progress !== null) { if (cancel.current) cancel.current.cancelled = true; return; }
    const signal = { cancelled: false };
    cancel.current = signal;
    setPlaying(false);
    setMessage('');
    setProgress(0);
    try {
      const [start, end] = rangeRef.current;
      const blob = await labReplayToWebm(frames, start, end, (done) => setProgress(done), signal);
      if (signal.cancelled) { setMessage('영상 만들기를 그만뒀어요.'); return; }
      if (!blob || !blob.size) { setMessage('영상을 만들지 못했어요. 사진으로 저장해 보세요.'); return; }
      labDownload(blob, labReplayFileName('webm'));
      setMessage(`영상을 내려받았어요 (${(blob.size / 1024 / 1024).toFixed(1)}MB).`);
    } catch (error) {
      console.error('[office-lab] replay video failed', error);
      setMessage('영상을 만들다가 문제가 생겼어요. 사진으로 저장해 보세요.');
    } finally {
      cancel.current = null;
      setProgress(null);
    }
  };

  const savePhoto = () => {
    canvasRef.current?.toBlob((blob) => {
      if (!blob) { setMessage('사진을 만들지 못했어요.'); return; }
      labDownload(blob, labReplayFileName('png'));
      setMessage('지금 장면을 사진으로 내려받았어요.');
    }, 'image/png');
  };

  // 창 안의 키는 무대(캐릭터 걷기)로 넘기지 않는다. Esc 는 위의 창 전체 듣기가 닫는다.
  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key !== 'Escape') event.stopPropagation();
  };

  const [start, end] = range;
  const pct = (ms: number) => (total ? (ms / total) * 100 : 0);

  return (
    <div ref={rootRef} className="lab-dialog lab-replay-dialog" role="dialog" aria-modal="true" aria-label="지난 30초 다시보기" tabIndex={-1} onKeyDown={onKeyDown}>
      <style>{STYLE}</style>
      <div className="lab-replay-head">
        <h2>지난 30초 다시보기</h2>
        <button type="button" className="lab-chip" onClick={onClose}>닫기 <kbd>Esc</kbd></button>
      </div>
      {empty ? (
        <p className="lab-text">아직 모아 둔 장면이 없어요. 실험실에서 조금 놀다가 다시 눌러 주세요 — 늘 마지막 30초를 기억해 둬요.</p>
      ) : (
        <>
          <div className="lab-replay-view">
            <canvas ref={canvasRef} width={frames[0].w} height={frames[0].h} />
            <span className="lab-replay-time">{sec(head)}초 / {sec(total)}초</span>
          </div>
          <div className="lab-replay-bar lab-replay-scrubbar">
            <div className="lab-replay-track" />
            <div className="lab-replay-sel" style={{ left: `${pct(start)}%`, width: `${pct(end - start)}%` }} />
            <input className="lab-replay-scrub" type="range" min={0} max={total} step={STEP} value={head} aria-label="재생 위치"
              onChange={(e) => { setPlaying(false); seek(Number(e.target.value)); }} />
          </div>
          <div className="lab-replay-bar">
            <div className="lab-replay-track" />
            <div className="lab-replay-sel" style={{ left: `${pct(start)}%`, width: `${pct(end - start)}%` }} />
            <input type="range" min={0} max={total} step={STEP} value={start} aria-label="자를 구간의 시작"
              onChange={(e) => { setPlaying(false); setTrim(0, Number(e.target.value)); }} />
            <input type="range" min={0} max={total} step={STEP} value={end} aria-label="자를 구간의 끝"
              onChange={(e) => { setPlaying(false); setTrim(1, Number(e.target.value)); }} />
          </div>
          <div className="lab-replay-legend">
            <span>시작 {sec(start)}초</span>
            <span>고른 구간 <strong>{sec(end - start)}초</strong> · 전체 {sec(total)}초</span>
            <span>끝 {sec(end)}초</span>
          </div>
          {progress !== null && (
            <>
              <div className="lab-meter" aria-label="영상 만드는 중"><i style={{ transform: `scaleX(${progress})` }} /></div>
              <p className="lab-text">영상으로 만드는 중이에요… 고른 길이만큼 걸려요.</p>
            </>
          )}
          <div className="lab-replay-actions">
            <button type="button" className="lab-chip" onClick={() => setPlaying((on) => !on)} disabled={progress !== null}>{playing ? '일시정지' : '재생'}</button>
            <button type="button" className="lab-chip" onClick={() => { seek(start); setPlaying(true); }} disabled={progress !== null}>고른 구간 처음부터</button>
            <span className="lab-replay-gap" />
            <button type="button" className="lab-chip" onClick={savePhoto} disabled={progress !== null}>지금 장면 사진 저장</button>
            <button type="button" className="lab-chip" aria-pressed={progress !== null} onClick={saveVideo} disabled={!videoType}>
              {progress !== null ? '그만두기' : '영상으로 저장'}
            </button>
          </div>
          {!videoType && <p className="lab-text">이 PC 에서는 영상을 만들 수 없어요. 사진으로 저장해 주세요.</p>}
          {message && <p className="lab-text" role="status">{message}</p>}
          <p className="lab-text">모아 둔 장면은 이 PC 에만 있고, 저장할 때만 파일로 내려받아요.</p>
        </>
      )}
    </div>
  );
}
