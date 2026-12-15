import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Camera, RotateCcw, RotateCw, SlidersHorizontal, Timer, X } from 'lucide-react';
import { OFFICE_VIEW_FOV, OFFICE_VIEW_TILT } from '../domain/officeCamera';
import { officeTurn } from '../domain/officeTurn';
import type { OfficeStage } from '../render/OfficeStage';
import './bae-photo.css';

type View = ReturnType<OfficeStage['photoView']>;
type Status = { message: string; error?: boolean };
const DIALS = [
  { key: 'fov', name: '화각', ...OFFICE_VIEW_FOV },
  { key: 'tilt', name: '기울기', ...OFFICE_VIEW_TILT },
  { key: 'near', name: '줌', min: -4, max: 4, step: 1 },
] as const;

/** WebGL 버퍼가 지워지기 전에, 다시 그린 무대만 바로 PNG로 읽는다. */
function capture(stage: OfficeStage) {
  return new Promise<Blob>((resolve, reject) => {
    stage.photoCanvas().toBlob((blob) => blob ? resolve(blob) : reject(new Error()), 'image/png');
  });
}

async function savePhoto(blob: Blob): Promise<Status> {
  const desktop = window.electronAPI?.officePhotoSave;
  if (desktop) {
    try {
      const {name, copied} = await desktop(new Uint8Array(await blob.arrayBuffer()));
      if (name) return {
        message: (copied ? '바탕 화면에 저장하고 클립보드에 복사했어요.' : '바탕 화면에 저장했어요. 클립보드 복사는 실패했어요.') + ' ' + name,
        error: !copied,
      };
      return { error: true, message: copied ? '클립보드에만 복사했어요. 바탕 화면에 저장하지 못했어요.' : '저장과 복사에 실패했어요. 다시 촬영해 주세요.' };
    } catch {
      return { error:true, message:'사진을 저장하지 못했어요. 사무실을 다시 열고 촬영해 주세요.' };
    }
  }

  // 웹 미리보기의 사진은 현재 브라우저에서만 처리한다.
  const copy = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    } catch { return false; }
  };
  const copying = copy();
  let downloaded = false;
  try {
    const link = document.createElement('a');
    link.download = 'Bflow-Office-' + Date.now() + '.png';
    link.href = URL.createObjectURL(blob);
    window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
    link.click();
    downloaded = true;
  } catch { /* 다운로드가 안 되는 환경에서도 복사 결과는 안내한다. */ }
  const copied = await copying;
  if (!downloaded) return {error:true, message:copied ? '클립보드에만 복사했어요. 다운로드가 차단됐어요.' : '사진을 다운로드하거나 복사할 수 없어요.'};
  return {
    message: copied ? 'PNG 다운로드를 시작하고 클립보드에 복사했어요.' : 'PNG 다운로드를 시작했어요. 클립보드 복사는 실패했어요.',
    error: !copied,
  };
}

export function BaePhoto({ stage, exit }: { stage: OfficeStage; exit: () => void }) {
  const [initial] = useState(() => ({ ...stage.photoView() }));
  const [view, setView] = useState<View>(initial);
  const [dials, setDials] = useState(true);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const timer = useRef<number | null>(null);
  const saving = useRef(false);
  const closed = useRef(false);
  const panel = useRef<HTMLElement>(null);

  const restore = useCallback(() => {
    if (closed.current) return;
    closed.current = true;
    if (timer.current !== null) window.clearInterval(timer.current);
    stage.photoSet(initial);
  }, [stage, initial]);
  useLayoutEffect(() => {
    closed.current = false;
    panel.current?.focus({ preventScroll: true });
    return restore;
  }, [restore]);
  const leave = useCallback(() => { restore(); exit(); }, [restore, exit]);

  // 무대의 기존 Q/E, 휠, 우클릭 드래그도 표시값에 반영한다. 값이 바뀔 때만 다시 그린다.
  useEffect(() => {
    const sync = window.setInterval(() => {
      const v = stage.photoView();
      setView((prev) => prev.turn === v.turn && prev.fov === v.fov && prev.tilt === v.tilt && prev.near === v.near ? prev : { ...v });
    }, 100);
    return () => window.clearInterval(sync);
  }, [stage]);
  function adjust(delta: Partial<View>) {
    stage.photoSet({ ...stage.photoView(), ...delta });
    setView({ ...stage.photoView() });
  }
  function turn(by: number) {
    adjust({ turn: officeTurn(stage.photoView().turn + by) });
  }

  const stopTimer = useCallback(() => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    setSeconds(0);
  }, []);
  const shoot = useCallback(async () => {
    if (saving.current || closed.current) return;
    stopTimer();
    saving.current = true;
    setBusy(true);
    setStatus(null);
    try {
      const photo = await capture(stage);
      if (closed.current) return;
      const result = await savePhoto(photo);
      if (!closed.current) setStatus(result);
    } catch {
      if (!closed.current) setStatus({ message: '사진을 만들지 못했어요. 다시 촬영해 주세요.', error: true });
    } finally {
      saving.current = false;
      if (!closed.current) setBusy(false);
    }
  }, [stage, stopTimer]);
  const countdown = () => {
    if (timer.current !== null) { stopTimer(); return; }
    if (saving.current) return;
    setStatus(null);
    let left = 3;
    setSeconds(left);
    timer.current = window.setInterval(() => {
      left -= 1;
      if (left > 0) setSeconds(left);
      else void shoot();
    }, 1000);
  };

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
      if ((event.code === 'KeyQ' || event.code === 'KeyE') && event.target instanceof HTMLInputElement && panel.current?.contains(event.target)) {
        panel.current.focus({ preventScroll: true });
        return;
      }
      const enter = event.code === 'Enter' || event.code === 'NumpadEnter';
      if (event.code !== 'Escape' && !enter) return;
      if (enter && (event.target as HTMLElement)?.closest?.('button, textarea, input:not([type="range"]), [contenteditable="true"]')) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (enter) void shoot();
      else leave();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [leave, shoot]);

  return (
    <section className="bae-photo" ref={panel} tabIndex={-1} aria-label="사진 모드"
      onClick={(event) => { if (event.detail > 0) panel.current?.focus({ preventScroll: true }); }}>
      <div className="bae-photo-head">
        <span><Camera size={16} aria-hidden />사진 모드</span>
        <button type="button" onClick={leave} aria-label="사진 모드 종료" aria-keyshortcuts="Escape">
          <X size={15} aria-hidden />종료 <kbd>Esc</kbd>
        </button>
      </div>
      {seconds > 0 && <div className="bae-photo-count" role="status">{seconds}</div>}
      {busy && <div className="bae-photo-flash" aria-hidden />}
      <div className="bae-photo-foot">
        {(status || busy) && <p role={status?.error ? 'alert' : 'status'}>{busy ? '저장하는 중…' : status?.message}</p>}
        <div className="bae-photo-controls">
          {dials && (
            <div className="bae-photo-settings" id="bae-photo-settings">
              {DIALS.map(({ key, name, min, max, step }) => {
                const value = key === 'near' ? (view.near > 0 ? '+' : '') + view.near : view[key] + '°';
                return (
                  <label key={key}>
                    <span>{name}<b>{value}</b></span>
                    <input type="range" aria-label={name} aria-valuetext={value} min={min} max={max} step={step} value={view[key]}
                      onChange={(event) => adjust({ [key]: event.currentTarget.valueAsNumber })}
                      onPointerUp={() => panel.current?.focus({ preventScroll: true })} />
                  </label>
                );
              })}
              <div className="bae-photo-turn">
                <button type="button" onClick={() => turn(-1)} aria-label="왼쪽으로 회전" aria-keyshortcuts="Q"><RotateCcw size={14} aria-hidden />Q</button>
                <b>{view.turn * 90}°</b>
                <button type="button" onClick={() => turn(1)} aria-label="오른쪽으로 회전" aria-keyshortcuts="E">E<RotateCw size={14} aria-hidden /></button>
                <button type="button" onClick={() => adjust(initial)}>처음 시점</button>
              </div>
            </div>
          )}
          <div className="bae-photo-actions">
            <button type="button" aria-expanded={dials} aria-controls="bae-photo-settings" onClick={() => setDials(!dials)}>
              <SlidersHorizontal size={15} aria-hidden />시점 조절
            </button>
            <button type="button" className="bae-photo-shutter" aria-label="바로 촬영" aria-keyshortcuts="Enter" onClick={() => void shoot()} disabled={busy}>
              <Camera size={17} aria-hidden />바로 촬영 <kbd>Enter</kbd>
            </button>
            <button type="button" onClick={countdown} aria-pressed={seconds > 0} disabled={busy}>
              <Timer size={15} aria-hidden />{seconds > 0 ? '타이머 취소' : '3초 타이머'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
