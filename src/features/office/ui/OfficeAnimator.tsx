import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent } from 'react';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import type { OfficeFacing } from '@/shared/officeLayout';
import { officeAnimation as anim, OFFICE_ANIMATION_FPS as FPS, OFFICE_ANIMATION_MAX as LIMIT } from '../domain/officeAnimation';
import type { OfficeAnimationClip } from '../domain/officeAnimation';
import type { OfficeArtStore } from '../domain/officeArtStore';
import { OfficePixelEditor } from '../domain/officePixelEditor';
import { cloneOfficePixels } from '../domain/officePixelEdit';
import { createOfficePixels } from '../domain/officePixels';
import type { OfficePixels } from '../domain/officePixels';
import { officeArtShown, officePoseEmpty } from '../domain/officeSprite';
import { OfficePixelPane } from './OfficePixelPane';
import './office-animator.css';

const SLOTS = ['숨쉬기', '동작 1', '동작 2', '동작 3', '동작 4'];
const SAMPLES = ['숨쉬기', '점프', '좌우 흔들기', '인사', '한 바퀴 돌기'];
const POSES = [['D', '앞'], ['U', '뒤'], ['L', '왼쪽'], ['R', '오른쪽']] as const;
const FRAMES = Array.from({ length: LIMIT }, (_, i) => i);
const boardSize = () => {
  const scale = window.innerHeight < 940 ? 5 : window.innerHeight < 1060 ? 6 : 8;
  return { w: 32 * scale, h: 48 * scale };
};
const seconds = (frame: number) => (frame / FPS).toFixed(2) + '초';
const kindText = { key: '키프레임', blank: '빈 키프레임', hold: '이전 그림 유지', future: '길이 밖' };

/** 불투명한 옷 위에도 바뀐 점이 보이도록 전경에 그린다. 같은 점은 경계만 남겨 바탕의 색을 지킨다. */
function onionLayer(previous: OfficePixels | null, next: OfficePixels | null, current: OfficePixels) {
  const source = previous || next;
  if (!source) return null;
  const ghost = createOfficePixels(source.w, source.h);
  const strength = (pixels: OfficePixels | null, i: number) => {
    if (!pixels) return 0;
    const { data, w } = pixels;
    if (!data[i + 3]) return 0;
    const differs = (to: Uint8ClampedArray, j: number) =>
      data[i] !== to[j] || data[i + 1] !== to[j + 1] || data[i + 2] !== to[j + 2] || data[i + 3] !== to[j + 3];
    const x = (i / 4) % w;
    const edge = !x || x === w - 1 || differs(data, i - 4) || differs(data, i + 4)
      || differs(data, i - 4 * w) || differs(data, i + 4 * w);
    if (differs(current.data, i)) return edge ? 255 : 165;
    return edge ? 94 : 0;
  };
  for (let i = 0; i < ghost.data.length; i += 4) {
    const before = strength(previous, i), after = strength(next, i);
    if (!before && !after) continue;
    const earlier = before > after;
    ghost.data[i] = earlier ? 42 : before === after ? 210 : 255;
    ghost.data[i + 1] = earlier ? 215 : before === after ? 140 : 151;
    ghost.data[i + 2] = after > before ? 45 : 255;
    ghost.data[i + 3] = Math.max(before, after);
  }
  return ghost;
}

export function OfficeAnimator({ art }: { art: OfficeArtStore }) {
  const { slots, error } = useSyncExternalStore(anim.subscribe, anim.getState);
  const drawn = useSyncExternalStore(art.subscribe, art.getState);
  const base = useMemo(() => officeArtShown(drawn.avatar), [drawn.avatar, drawn.rev]);
  const [slot, setSlot] = useState(0);
  const [dir, setDir] = useState<OfficeFacing>('D');
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const [onion, setOnion] = useState(false);
  const [opacity, setOpacity] = useState(75);
  const [clipboard, setClipboard] = useState<{ clip: OfficeAnimationClip; label: string } | null>(null);
  const [revision, setRevision] = useState(0);
  const [confirm, setConfirm] = useState<'sample' | 'clear' | null>(null);
  const [message, setMessage] = useState('');
  const [size, setSize] = useState(boardSize);
  useEffect(() => {
    const resize = () => setSize(boardSize());
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const active = slots[slot];
  const { length, enabled, tracks } = active;
  const current = playing ? playhead : frame;
  const target = useRef({ slot, dir, frame });

  // 한 획이 끝날 때 그림의 복사본만 그 시점의 키로 보낸다. 캐릭터 원본·다른 키와 배열을 공유하지 않는다.
  const editor = useMemo(() => new OfficePixelEditor({
    onChange: (doc, save) => {
      if (!save) return;
      const at = target.current;
      if (officePoseEmpty(doc.layers.frame)) anim.blank(at.slot, at.dir, at.frame);
      else anim.setPixels(at.slot, at.dir, at.frame, doc.layers.frame);
      setMessage('');
    },
  }), []);
  useLayoutEffect(() => {
    editor.pointerUp();
    target.current = { slot, dir, frame };
    const pixels = cloneOfficePixels(anim.pixels(slot, dir, frame, base));
    editor.open({ kind: 'art', cur: 'frame', layers: { frame: pixels } });
  }, [editor, slot, dir, frame, revision, base]);
  useLayoutEffect(() => () => { editor.close(); anim.flush(); }, [editor]);

  // 화면을 그리는 속도와 무관하게 초당 12장으로 재생한다.
  useEffect(() => {
    if (!playing) return;
    const start = performance.now();
    let id = 0, last = -1;
    const tick = (time: number) => {
      const step = Math.floor(Math.max(0, time - start) * FPS / 1000);
      if (last !== step) { setPlayhead((frame + step) % length); last = step; }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, frame, length]);

  const ghost = useMemo(() => {
    if (!onion || playing) return null;
    const { previous, next } = anim.onion(slot, dir, frame, base);
    return onionLayer(previous, next, anim.pixels(slot, dir, frame, base));
  }, [onion, playing, slot, dir, frame, base, active, revision]);
  const kind = (i: number): keyof typeof kindText => i >= length ? 'future' : anim.kind(slot, dir, i);
  const seek = (to: number) => {
    editor.pointerUp();
    setConfirm(null);
    setMessage('');
    setPlaying(false);
    setFrame(Math.max(0, Math.min(LIMIT - 1, to)));
  };
  const togglePlay = () => {
    if (playing) { seek(current); return; }
    editor.pointerUp();
    setConfirm(null);
    setPlayhead(frame < length ? frame : 0);
    if (frame >= length) setFrame(0);
    setPlaying(true);
  };
  const changeKey = (code: 'F5' | 'F6' | 'F7' | 'remove') => {
    seek(current);
    if (code === 'F5') {
      if (!anim.hold(slot, dir, current)) {
        setMessage('최대 48칸이에요. 마지막 칸이나 키를 확인해 주세요.');
        return;
      }
      setFrame(Math.min(current + 1, LIMIT - 1));
    } else if (code === 'F6') anim.key(slot, dir, current, base);
    else if (code === 'F7') anim.blank(slot, dir, current);
    else anim.removeKey(slot, dir, current);
    setRevision((n) => n + 1);
  };
  const copyFrame = () => {
    seek(current);
    const clip = anim.copyKey(slot, dir, current, base);
    if (!clip) { setMessage('동작 길이 안에서 복사할 칸을 골라 주세요.'); return; }
    const direction = POSES.find(([key]) => key === dir)?.[1];
    const label = SLOTS[slot] + ' · ' + direction + ' · ' + (clip.source + 1) + '칸' + (clip.pixels ? '' : ' · 빈 키');
    setClipboard({ clip, label });
    setMessage('붙여넣을 동작과 방향, 칸을 골라 주세요.');
  };
  const pasteFrame = () => {
    if (!clipboard) { setMessage('먼저 복사할 키프레임을 골라 주세요.'); return; }
    seek(current);
    anim.pasteKey(slot, dir, current, clipboard.clip, base);
    setRevision((n) => n + 1);
    setMessage((current + 1) + '칸에 ' + (clipboard.clip.pixels ? '키프레임' : '빈 키프레임') + '을 붙여넣었어요.');
  };
  const shortcut = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing || event.shiftKey) return;
    const code = event.code;
    const node = event.target as HTMLElement;
    if (node.closest('input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable=true]')) {
      if (code === 'F5' || code === 'F6' || code === 'F7') event.preventDefault();
      return;
    }
    // 도트 그림판의 Ctrl+C/V는 기존 픽셀 선택 복사에 맡긴다. Alt+C/V는 어느 쪽에서도 키 단위로 동작한다.
    if (event.altKey || event.ctrlKey || event.metaKey) {
      if ((code !== 'KeyC' && code !== 'KeyV') || (event.altKey && (event.ctrlKey || event.metaKey))) return;
      if (!event.altKey && node.closest('.office-px')) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) code === 'KeyC' ? copyFrame() : pasteFrame();
      return;
    }
    if (code === 'F5' || code === 'F6' || code === 'F7') changeKey(code);
    else if (code === 'Space' && !(event.target as HTMLElement).closest('button,input')) togglePlay();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const replace = (type: 'sample' | 'clear') => {
    if (confirm !== type && Object.values(tracks).some((track) => Object.keys(track).length > 0)) {
      setConfirm(type);
      return;
    }
    seek(0);
    if (type === 'sample') anim.sample(slot, base);
    else anim.clear(slot);
    setRevision((n) => n + 1);
  };

  return (
    <section className="office-animator" aria-label="동작 애니메이션" data-office-keys="" tabIndex={-1} onKeyDownCapture={shortcut}>
      <div className="office-deco-steps office-anim-slots" role="group" aria-label="동작 선택">
        {SLOTS.map((name, index) => (
          <button key={name} type="button" className="office-deco-step" aria-pressed={slot === index}
            data-active={slots[index].enabled || undefined} onClick={() => { seek(0); setSlot(index); }}>{name}</button>
        ))}
      </div>
      <div className="office-anim-options">
        <label className="office-px-check">
          <input type="checkbox" checked={enabled} onChange={(event) => {
            anim.setEnabled(slot, event.currentTarget.checked);
            setMessage('');
          }} />{slot === 0 ? '기본 동작' : SLOTS[slot]} 사용
        </label>
        <button type="button" className="office-deco-btn" onClick={() => replace('sample')}>{SAMPLES[slot]} 예시 불러오기</button>
        <button type="button" className="office-deco-btn" onClick={() => replace('clear')}>초기화</button>
      </div>
      {confirm && (
        <div className="office-anim-options" role="alert">
          <span>이 동작의 네 방향을 {confirm === 'sample' ? '예시로 바꿀까요?' : '초기화할까요?'}</span>
          <button type="button" className="office-deco-btn" onClick={() => replace(confirm)}>확인</button>
          <button type="button" className="office-deco-btn" onClick={() => setConfirm(null)}>취소</button>
        </div>
      )}
      <div className="office-deco-steps" role="group" aria-label="애니메이션 방향">
        {POSES.map(([key, label]) => (
          <button key={key} type="button" className="office-deco-step" aria-pressed={dir === key}
            onClick={() => { seek(current); setDir(key); }}>{label}</button>
        ))}
      </div>
      <div className="office-anim-time">
        <div className="office-anim-options">
          <button type="button" className="office-deco-btn" aria-label="이전 프레임" onClick={() => seek(current - 1)}><SkipBack size={13} /></button>
          <button type="button" className="office-deco-btn office-deco-btn--main" onClick={togglePlay} aria-keyshortcuts="Space">
            {playing ? <Pause size={13} aria-hidden /> : <Play size={13} aria-hidden />}{playing ? '정지' : '재생'}
          </button>
          <button type="button" className="office-deco-btn" aria-label="다음 프레임" onClick={() => seek(current + 1)}><SkipForward size={13} /></button>
          <output>{seconds(current)} · {current + 1}칸</output>
          <label className="office-px-check" title="이전 키는 파랑, 다음 키는 주황으로 비쳐요.">
            <input type="checkbox" checked={onion} onChange={(event) => setOnion(event.currentTarget.checked)} />어니언 스킨
          </label>
        </div>
        <div className="office-anim-track">
          <div className="office-anim-ruler" aria-hidden>{[0, 1, 2, 3, 4].map((n) => <span key={n}>{n}초</span>)}</div>
          <div className="office-anim-frames" aria-hidden>
            {FRAMES.map((i) => <i key={i} data-kind={kind(i)} data-current={current === i || undefined} />)}
          </div>
          <input type="range" min={0} max={LIMIT - 1} step={1} value={current} aria-label="시간 스크럽"
            aria-valuetext={seconds(current) + ' · ' + (current + 1) + '번째 칸 · ' + kindText[kind(current)]}
            onChange={(event) => seek(event.currentTarget.valueAsNumber)} />
        </div>
        <div className="office-anim-options office-anim-keys">
          <button type="button" className="office-deco-btn" aria-keyshortcuts="F5" onClick={() => changeKey('F5')}>프레임 연장 <kbd>F5</kbd></button>
          <button type="button" className="office-deco-btn" aria-keyshortcuts="F6" onClick={() => changeKey('F6')}>키프레임 <kbd>F6</kbd></button>
          <button type="button" className="office-deco-btn" aria-keyshortcuts="F7" onClick={() => changeKey('F7')}>빈 키프레임 <kbd>F7</kbd></button>
          <button type="button" className="office-deco-btn" onClick={() => {
            if (kind(current) === 'key' || kind(current) === 'blank') changeKey('remove');
          }} aria-disabled={kind(current) === 'hold' || kind(current) === 'future'}>키 삭제</button>
        </div>
        <div className="office-anim-options office-anim-copy">
          <button type="button" className="office-deco-btn" aria-label="키프레임 복사" aria-keyshortcuts="Alt+C Control+C"
            title="선택한 칸의 그림을 복사해요. 타임라인에서는 Ctrl+C도 쓸 수 있어요." onClick={copyFrame}>키프레임 복사 <kbd>Alt+C</kbd></button>
          <button type="button" className="office-deco-btn" aria-label="키프레임 붙여넣기" aria-keyshortcuts="Alt+V Control+V"
            title="현재 방향의 선택한 칸만 바꿔요. 타임라인에서는 Ctrl+V도 쓸 수 있어요." aria-disabled={!clipboard} onClick={pasteFrame}>키프레임 붙여넣기 <kbd>Alt+V</kbd></button>
          <span title={clipboard?.label}>{clipboard?.label ?? '동작 · 방향 간 복사'}</span>
        </div>
        <label className="office-anim-options">
          길이 <input className="office-px-range" aria-label="동작 길이" aria-valuetext={seconds(length)} type="range" min={1} max={LIMIT} step={1} value={length}
            onChange={(event) => {
              const next = event.currentTarget.valueAsNumber;
              seek(Math.min(current, next - 1));
              anim.setLength(slot, next);
              setRevision((n) => n + 1);
            }} />
          <span>{seconds(length)} · {length}칸 · 12fps</span>
        </label>
        {onion && (
          <div className="office-anim-options office-anim-onion">
            <span>이전 키</span><span>다음 키</span><span>겹침</span>
            <label>강도 <input type="range" className="office-px-range" aria-label="어니언 스킨 강도" min={5} max={100} step={5}
              value={opacity} aria-valuetext={opacity + '%'} onChange={(event) => setOpacity(event.currentTarget.valueAsNumber)} />
              <output>{opacity}%</output></label>
          </div>
        )}
      </div>
      <div className="office-anim-options">
        <span className="office-deco-help" role="status">{message || (current >= length ? '이 칸에 그리면 동작 길이가 늘어나요.' : '점은 키, 선은 이전 그림 유지 · 자동 저장')}</span>
        <button type="button" className="office-deco-btn" onClick={() => { editor.pointerUp(); anim.flush(); setMessage(anim.getState().error ? '' : '이 브라우저에 동작을 저장했어요.'); }}>동작 저장</button>
      </div>
      {error && <p role="alert" className="office-deco-note">{error}</p>}
      <fieldset className="office-anim-board" disabled={playing}>
        <OfficePixelPane editor={editor} art={art} boardMax={size} onion={ghost} onionOpacity={opacity / 100}
          playback={playing ? anim.pixels(slot, dir, current, base) : null}
          hint={onion ? ghost ? '색 윤곽은 미리보기에만 표시돼요.' : '앞뒤에 그림이 있는 키를 추가해 보세요.' : '그림을 고치면 이 칸에 새 키가 생겨요.'} />
      </fieldset>
    </section>
  );
}
