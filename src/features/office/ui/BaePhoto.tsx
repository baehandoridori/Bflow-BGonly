import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Camera, RotateCcw, RotateCw, SlidersHorizontal, Timer, X } from 'lucide-react';
import { OFFICE_VIEW_FOV, OFFICE_VIEW_TILT } from '../domain/officeCamera';
import { officeTurn } from '../domain/officeTurn';
import type { OfficeStage } from '../render/OfficeStage';
import { officeFovLabel, officeNearLabel } from './OfficeViewPanel';
import './bae-photo.css';

type View = ReturnType<OfficeStage['photoView']>;
type Status = { message: string; error?: boolean };
type Span = { min: number; max: number };
/** 거리 막대의 가장 넓은 범위. 무대가 실제로 갈 수 있는 범위(photoNearRange)가 더 좁으면 그것으로 좁힌다 — 넓히지는 않는다(무대가 잘라 막대와 어긋난다). */
const NEAR_SPAN: Span = { min: -4, max: 4 };
/** 이름과 값을 읽는 글은 시점 패널(ui/OfficeViewPanel.tsx)과 같다: 원근 · 기울기 · 거리. */
const DIALS = [
  { key: 'fov', name: '원근', ...OFFICE_VIEW_FOV },
  { key: 'tilt', name: '기울기', ...OFFICE_VIEW_TILT },
  { key: 'near', name: '거리', ...NEAR_SPAN, step: 1 },
] as const;

/** 사진 패널의 거리 막대가 쓸 범위: 무대의 실제 범위(모르면 null)로 NEAR_SPAN 을 좁힌 것. */
export function photoNearSpan(stage: Span | null): Span {
  if (!stage) return NEAR_SPAN;
  const min = Math.max(NEAR_SPAN.min, Math.min(0, stage.min)), max = Math.min(NEAR_SPAN.max, Math.max(0, stage.max));
  return { min, max };
}

/** 막대 하나의 값과 그것을 읽는 글(보이는 글 · 화면 읽기 프로그램이 읽는 글). 거리는 막대의 범위 안으로 자른 값이다(무대도 그 값으로 그린다). */
export function photoDial(key: 'fov' | 'tilt' | 'near', view: Pick<View, 'fov' | 'tilt' | 'near'>, span: Span = NEAR_SPAN): { value: number; shown: string; spoken: string } {
  if (key === 'fov') return { value: view.fov, shown: officeFovLabel(view.fov), spoken: view.fov <= 0 ? '원근 없음' : `원근 ${view.fov}` };
  if (key === 'tilt') return { value: view.tilt, shown: `${view.tilt}°`, spoken: `${view.tilt}도` };
  const near = Math.max(span.min, Math.min(span.max, view.near));
  return { value: near, shown: officeNearLabel(near), spoken: officeNearLabel(near) };
}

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

/**
 * covered: 사무실에 다른 창(보드 · 내 자리 화면 · 책상 창 등 — OfficeView 의 open)이 열려 있다. 그동안 Esc · Enter 는 이 패널이 쓰지 않는다 —
 * Esc 는 위에 열린 창부터 닫고, 창이 열린 채로 Enter 에 사진이 찍히지 않는다. 걷기 · Q/E · 동작 같은 키는 그대로 무대의 것이다.
 */
export function BaePhoto({ stage, exit, covered = false }: { stage: OfficeStage; exit: () => void; covered?: boolean }) {
  const [initial] = useState(() => ({ ...stage.photoView() }));
  const [view, setView] = useState<View>(initial);
  const [span, setSpan] = useState<Span>(() => photoNearSpan(stage.photoNearRange()));
  const coveredRef = useRef(covered);
  coveredRef.current = covered;
  const [dials, setDials] = useState(true);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const timer = useRef<number | null>(null);
  const saving = useRef(false);
  const closed = useRef(false);
  const panel = useRef<HTMLElement>(null);

  // 사진 모드인 동안 무대는 키 · 휠 · 끌기로 바꾼 시점을 평소 시점으로 알리지 않는다(저장하지 않는다). 나갈 때 열기 전의 시점으로 돌린 뒤에 끈다 —
  // 그래야 화면 · 시점 패널 · 다음 실행이 같은 시점이다.
  const restore = useCallback(() => {
    if (closed.current) return;
    closed.current = true;
    if (timer.current !== null) window.clearInterval(timer.current);
    stage.photoSet(initial);
    stage.photoMode(false);
  }, [stage, initial]);
  useLayoutEffect(() => {
    closed.current = false;
    stage.photoMode(true);
    panel.current?.focus({ preventScroll: true });
    return restore;
  }, [stage, restore]);
  const leave = useCallback(() => { restore(); exit(); }, [restore, exit]);

  // 무대의 기존 Q/E, 휠, 우클릭 드래그도 표시값에 반영한다. 값이 바뀔 때만 다시 그린다.
  useEffect(() => {
    const sync = window.setInterval(() => {
      const v = stage.photoView(), s = photoNearSpan(stage.photoNearRange());
      setView((prev) => prev.turn === v.turn && prev.fov === v.fov && prev.tilt === v.tilt && prev.near === v.near ? prev : { ...v });
      // 창의 크기가 바뀌면 무대가 갈 수 있는 거리도 바뀐다.
      setSpan((prev) => prev.min === s.min && prev.max === s.max ? prev : s);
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
    stage.photoCue(null);
    setSeconds(0);
  }, [stage]);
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
    stage.photoCue(left * 1000);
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
      // 다른 창이 위에 열려 있으면 그 창의 Esc · Enter 다(건드리지 않는다).
      if (coveredRef.current) return;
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
        <button type="button" onClick={leave} aria-label="사진 모드 닫기" aria-keyshortcuts="Escape">
          <X size={15} aria-hidden />닫기 <kbd>Esc</kbd>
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
                const { value, shown, spoken } = photoDial(key, view, span);
                const [low, high] = key === 'near' ? [span.min, span.max] : [min, max];
                return (
                  <label key={key}>
                    <span>{name}<b>{shown}</b></span>
                    <input type="range" aria-label={name} aria-valuetext={spoken} min={low} max={high} step={step} value={value}
                      onChange={(event) => adjust({ [key]: event.currentTarget.valueAsNumber })}
                      onPointerUp={() => panel.current?.focus({ preventScroll: true })} />
                  </label>
                );
              })}
              <div className="bae-photo-turn">
                <button type="button" onClick={() => turn(-1)} aria-label="왼쪽으로 회전" aria-keyshortcuts="Q"><RotateCcw size={14} aria-hidden />Q</button>
                <b>{view.turn * 90}°</b>
                <button type="button" onClick={() => turn(1)} aria-label="오른쪽으로 회전" aria-keyshortcuts="E">E<RotateCw size={14} aria-hidden /></button>
                <button type="button" title="사진 모드를 열기 전의 시점으로 돌아가요" onClick={() => adjust(initial)}>찍기 전 시점으로</button>
              </div>
            </div>
          )}
          <div className="bae-photo-actions">
            <button type="button" aria-expanded={dials} aria-controls="bae-photo-settings" onClick={() => setDials(!dials)}>
              <SlidersHorizontal size={15} aria-hidden />시점 조절
            </button>
            {/* 저장하는 동안에는 누를 수 없지만 disabled 로 끄지 않는다(꺼진 단추는 포커스를 떨어뜨려 다음 키가 무대로 샌다) — 누르면 아무 일도 없다. */}
            <button type="button" className="bae-photo-shutter" aria-label="바로 촬영" aria-keyshortcuts="Enter" aria-disabled={busy} onClick={() => { if (busy) return; void shoot(); }}>
              <Camera size={17} aria-hidden />바로 촬영 <kbd>Enter</kbd>
            </button>
            <button type="button" aria-pressed={seconds > 0} aria-disabled={busy} onClick={() => { if (busy) return; countdown(); }}>
              <Timer size={15} aria-hidden />{seconds > 0 ? '타이머 취소' : '3초 타이머'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
