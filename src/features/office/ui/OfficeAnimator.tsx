/**
 * 내 캐릭터 → 동작 탭. 동작(숨쉬기 · 동작 1~4)마다 네 방향의 칸(초당 12장)을 그린다.
 *
 * 저장은 바꿀 때마다 이 PC 에 저절로 된다(domain/officeAnimation.ts — 저장 상태와 '다시 저장'은 패널 아래의 한 줄, ui/OfficeCharPanel.tsx).
 * 되돌리기 · 다시 하기는 동작마다의 기록이다: 칸이나 방향을 옮겨도 남고, 키 바꾸기(F5 · F6 · F7 · 키 지우기 · 붙여넣기 · 길이)도 되돌린다.
 * 동작 1~4 는 사무실에서 Ctrl+1~4 로 한다(켜 둔 것만) — 그 키를 켜기 칸 옆에 적어 둔다.
 * 그림이 많아 같이 있는 동료 화면에 칸이 줄거나 빠지면 그렇게 알린다(고치기가 1초 멈춘 뒤 한 번 재 본다 — 보내지는 않는다).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent } from 'react';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import type { OfficeFacing } from '@/shared/officeLayout';
import { officeAnimation as anim, officeAnimationBoard, OFFICE_ANIMATION_FPS as FPS, OFFICE_ANIMATION_MAX as LIMIT } from '../domain/officeAnimation';
import type { OfficeAnimationClip } from '../domain/officeAnimation';
import type { OfficeArtStore } from '../domain/officeArtStore';
import { eyeStore } from '../domain/eyeStore';
import { officeMotionDrawing, officeMotionShare, officeMotionShareNote } from '../domain/officeMotion';
import { OfficePixelEditor } from '../domain/officePixelEditor';
import { cloneOfficePixels } from '../domain/officePixelEdit';
import { createOfficePixels } from '../domain/officePixels';
import type { OfficePixels } from '../domain/officePixels';
import { officeArtShown, officePoseEmpty } from '../domain/officeSprite';
import { OfficePixelPane } from './OfficePixelPane';
import { useOfficePanelFit } from './OfficePanelSize';
import './office-animator.css';

const SLOTS = ['숨쉬기', '동작 1', '동작 2', '동작 3', '동작 4'];
const SAMPLES = ['숨쉬기', '점프', '좌우 흔들기', '인사', '한 바퀴 돌기'];
const POSES = [['D', '앞'], ['U', '뒤'], ['L', '왼쪽'], ['R', '오른쪽']] as const;
const FRAMES = Array.from({ length: LIMIT }, (_, i) => i);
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

/** viewHeight: 사무실 화면의 세로(ui/OfficePanelSize.tsx 가 잰 것 — 모르면 0). 낮으면 그림판을 줄여 시간 줄과 함께 보이게 한다. */
export function OfficeAnimator({ art, viewHeight = 0 }: { art: OfficeArtStore; viewHeight?: number }) {
  const { slots } = useSyncExternalStore(anim.subscribe, anim.getState);
  const drawn = useSyncExternalStore(art.subscribe, art.getState);
  const base = useMemo(() => officeArtShown(drawn.avatar), [drawn.avatar, drawn.rev]);
  // 그림판의 크기는 패널이 정하고(크게 보면 커진다), 사무실 화면이 낮으면 시간 줄 · 단추를 뺀 높이까지 줄인다(창의 높이가 아니라 화면의 높이를 본다).
  const size = officeAnimationBoard(useOfficePanelFit().board, viewHeight);
  const [slot, setSlot] = useState(0);
  const [dir, setDir] = useState<OfficeFacing>('D');
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const [onion, setOnion] = useState(false);
  const [opacity, setOpacity] = useState(75);
  const [clipboard, setClipboard] = useState<{ clip: OfficeAnimationClip; label: string } | null>(null);
  const [revision, setRevision] = useState(0);
  // 한 번 누른 단추(예시로 바꾸기 · 비우기). 같은 단추를 한 번 더 누르면 한다. 다른 데로 가면 풀린다.
  const [doomed, setDoomed] = useState<'sample' | 'clear' | null>(null);
  const [message, setMessage] = useState('');
  const [share, setShare] = useState<{ stride: number; dropped: boolean } | null>(null);
  const active = slots[slot];
  const { length, enabled, tracks } = active;
  const current = playing ? playhead : frame;
  const target = useRef({ slot, dir, frame });

  // 한 획이 끝날 때 그림의 복사본만 그 시점의 키로 보낸다. 캐릭터 원본·다른 키와 배열을 공유하지 않는다.
  // 여기서 쓴 색도 그림 탭처럼 '내 색'에 모인다.
  // 좌우 대칭 · 반대쪽에도 같이는 그림 탭처럼 켠 채로 연다(한솔 결정 11). 왼쪽 · 오른쪽 칸에서 '반대쪽에도 같이'가 켜져 있으면 반대쪽 같은 칸에
  // 뒤집은 그림을 함께 둔다(되돌리기 한 번 — domain/officeAnimation.ts 의 setSides). 이 탭에서 바꾼 것은 칸 · 방향을 옮겨도 그대로다.
  const editor: OfficePixelEditor = useMemo(() => new OfficePixelEditor({
    mirror: true,
    onChange: (doc, save) => {
      if (!save) return;
      const at = target.current, pixels = doc.layers.frame, empty = officePoseEmpty(pixels);
      if ((at.dir === 'L' || at.dir === 'R') && editor.getState().link) anim.setSides(at.slot, at.dir, at.frame, empty ? null : pixels);
      else if (empty) anim.blank(at.slot, at.dir, at.frame);
      else anim.setPixels(at.slot, at.dir, at.frame, pixels);
      setMessage('');
    },
    onColorUsed: (hex) => art.noteColor(hex),
  }), [art]);
  useLayoutEffect(() => {
    editor.pointerUp();
    target.current = { slot, dir, frame };
    const pixels = cloneOfficePixels(anim.pixels(slot, dir, frame, base));
    editor.open({ kind: 'art', cur: 'frame', layers: { frame: pixels }, side: dir === 'L' || dir === 'R' });
  }, [editor, slot, dir, frame, revision, base]);
  useLayoutEffect(() => () => { editor.close(); anim.flush(); }, [editor]);
  // 이 탭이 열려 있는 동안은 바뀐 동작을 같이 있는 사람에게 보내지 않고 모아 둔다(닫으면 한 번 — domain/officeMotion.ts).
  useEffect(() => {
    officeMotionDrawing(true);
    return () => officeMotionDrawing(false);
  }, []);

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

  // 동료 화면에 가는 크기: 이 탭이 열려 있고 고치기가 1초 멈췄을 때 한 번 재 본다(보내지는 않는다 — 보내는 양은 그대로다).
  useEffect(() => {
    let gone = false;
    const timer = window.setTimeout(() => {
      officeMotionShare(eyeStore.getState(), anim.getState().slots).then((result) => { if (!gone) setShare(result); }, () => undefined);
    }, 1000);
    return () => { gone = true; window.clearTimeout(timer); };
  }, [slots]);

  const ghost = useMemo(() => {
    if (!onion || playing) return null;
    const { previous, next } = anim.onion(slot, dir, frame, base);
    return onionLayer(previous, next, anim.pixels(slot, dir, frame, base));
  }, [onion, playing, slot, dir, frame, base, active, revision]);
  const kind = (i: number): keyof typeof kindText => i >= length ? 'future' : anim.kind(slot, dir, i);
  const seek = (to: number) => {
    editor.pointerUp();
    setDoomed(null);
    setMessage('');
    setPlaying(false);
    setFrame(Math.max(0, Math.min(LIMIT - 1, to)));
  };
  const togglePlay = () => {
    if (playing) { seek(current); return; }
    editor.pointerUp();
    setDoomed(null);
    setPlayhead(frame < length ? frame : 0);
    if (frame >= length) setFrame(0);
    setPlaying(true);
  };
  /** 이 동작의 되돌리기 · 다시 하기: 그 바꿈이 있던 방향 · 칸으로 가서 보여 준다. */
  const travel = (way: 'undo' | 'redo') => {
    seek(current);
    const done = way === 'undo' ? anim.undo(slot) : anim.redo(slot);
    if (!done) return;
    if (done.at) { setDir(done.at.dir); setFrame(done.at.frame); }
    setRevision((n) => n + 1);
    setMessage(way === 'undo' ? '한 단계 되돌렸어요.' : '한 단계 다시 했어요.');
  };
  const changeKey = (code: 'F5' | 'F6' | 'F7' | 'remove') => {
    seek(current);
    if (code === 'F5') {
      if (!anim.hold(slot, dir, current)) {
        setMessage('최대 48칸이에요. 마지막 칸이나 키를 살펴봐 주세요.');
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
    if (!clipboard) { setMessage('먼저 ‘키 복사’로 옮길 칸을 복사해 주세요.'); return; }
    seek(current);
    anim.pasteKey(slot, dir, current, clipboard.clip, base);
    setRevision((n) => n + 1);
    setMessage((current + 1) + '칸에 ' + (clipboard.clip.pixels ? '키프레임' : '빈 키프레임') + '을 붙여넣었어요.');
  };
  const shortcut = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing) return;
    const code = event.code;
    const node = event.target as HTMLElement;
    if (node.closest('input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable=true]')) {
      if (code === 'F5' || code === 'F6' || code === 'F7') event.preventDefault();
      return;
    }
    // 되돌리기 · 다시 하기는 이 동작의 기록으로(그림판 안에서도 — 칸을 옮겨도 남는 기록이다).
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (code === 'KeyZ' || (code === 'KeyY' && !event.shiftKey))) {
      event.preventDefault();
      event.stopPropagation();
      travel(code === 'KeyZ' && !event.shiftKey ? 'undo' : 'redo');
      return;
    }
    if (event.shiftKey) return;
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
  const filled = Object.values(tracks).some((track) => Object.keys(track).length > 0);
  /** 예시로 바꾸기 · 비우기: 지울 그림이 있으면 같은 단추를 한 번 더 눌러야 한다(되돌리기로도 되살린다). */
  const replace = (type: 'sample' | 'clear') => {
    const ask = type === 'sample' ? filled && !active.automatic : filled || !!active.automatic;
    if (ask && doomed !== type) {
      setDoomed(type);
      return;
    }
    seek(0);
    if (type === 'sample') anim.sample(slot, base);
    else anim.clear(slot);
    setRevision((n) => n + 1);
  };
  const keyName = 'Ctrl+' + slot;
  /** 동작을 쓰는 법(탭의 풍선 도움말): 숨쉬기는 서 있을 때 저절로, 동작 1~4 는 사무실에서 Ctrl+번호. 꺼 둔 것은 '켜면'으로 시작한다. */
  const howTo = (index: number, on: boolean) => (index
    ? `${on ? '' : '켜면 '}사무실에서 Ctrl+${index}`
    : on ? '서 있으면 저절로 해요' : '켜면 서 있을 때 저절로 해요');

  return (
    <section className="office-animator" aria-label="동작 애니메이션" data-office-keys="" tabIndex={-1} onKeyDownCapture={shortcut}>
      <div className="office-deco-steps office-anim-slots" role="group" aria-label="동작 선택">
        {SLOTS.map((name, index) => (
          <button key={name} type="button" className="office-deco-step" aria-pressed={slot === index}
            title={howTo(index, slots[index].enabled)}
            data-active={slots[index].enabled || undefined} onClick={() => { seek(0); setSlot(index); }}>{name}</button>
        ))}
      </div>
      <div className="office-anim-options">
        <label className="office-px-check">
          <input type="checkbox" checked={enabled} onChange={(event) => {
            anim.setEnabled(slot, event.currentTarget.checked);
            setMessage('');
          }} />{SLOTS[slot]} 사용
        </label>
        <span className="office-anim-key">
          {slot === 0 ? howTo(0, enabled) : <>{enabled ? '' : '켜면 '}사무실에서 <kbd>{keyName}</kbd></>}
        </span>
      </div>
      <div className="office-anim-options">
        <button type="button" className="office-deco-btn" aria-pressed={doomed === 'sample'}
          onClick={() => replace('sample')} onBlur={() => setDoomed((was) => (was === 'sample' ? null : was))}>
          {doomed === 'sample' ? '한 번 더 누르면 바꿔요' : `${SAMPLES[slot]} 예시 불러오기`}
        </button>
        <button type="button" className="office-deco-btn" aria-pressed={doomed === 'clear'}
          onClick={() => replace('clear')} onBlur={() => setDoomed((was) => (was === 'clear' ? null : was))}>
          {doomed === 'clear' ? '한 번 더 누르면 지워요' : '비우기'}
        </button>
      </div>
      {doomed && (
        <p className="office-deco-note" role="alert">
          {doomed === 'sample' ? '이 동작의 네 방향이 예시로 바뀌어요.' : '이 동작의 네 방향을 모두 비워요.'} 되돌리기로 되살릴 수 있어요.
        </p>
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
          }} aria-disabled={kind(current) === 'hold' || kind(current) === 'future'}>키 지우기</button>
        </div>
        <div className="office-anim-options office-anim-copy">
          <button type="button" className="office-deco-btn" aria-label="키 복사" aria-keyshortcuts="Alt+C Control+C"
            title="선택한 칸을 통째로 복사해요(빈 키도). 타임라인에서는 Ctrl+C도 쓸 수 있어요." onClick={copyFrame}>키 복사 <kbd>Alt+C</kbd></button>
          <button type="button" className="office-deco-btn" aria-label="키 붙여넣기" aria-keyshortcuts="Alt+V Control+V"
            title="현재 방향의 선택한 칸만 바꿔요. 타임라인에서는 Ctrl+V도 쓸 수 있어요." aria-disabled={!clipboard} onClick={pasteFrame}>키 붙여넣기 <kbd>Alt+V</kbd></button>
          <span title={clipboard?.label}>{clipboard?.label ?? '칸을 통째로 다른 동작 · 방향에 옮겨요'}</span>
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
      <p className="office-deco-help office-anim-say" role="status">{message || (current >= length ? '이 칸에 그리면 동작 길이가 늘어나요.' : '점은 키, 선은 이전 그림 유지')}</p>
      {officeMotionShareNote(share) && <p className="office-deco-note">{officeMotionShareNote(share)}</p>}
      <fieldset className="office-anim-board" disabled={playing}>
        <OfficePixelPane editor={editor} art={art} boardMax={size} onion={ghost} onionOpacity={opacity / 100}
          playback={playing ? anim.pixels(slot, dir, current, base) : null}
          history={{ canUndo: anim.canUndo(slot), canRedo: anim.canRedo(slot), undo: () => travel('undo'), redo: () => travel('redo') }}
          hint={onion ? ghost ? '색 윤곽은 미리보기에만 표시돼요.' : '앞뒤에 그림이 있는 키를 추가해 보세요.' : '그림을 고치면 이 칸에 새 키가 생겨요.'} />
      </fieldset>
    </section>
  );
}
