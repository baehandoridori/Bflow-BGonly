/**
 * 내 캐릭터 → 동작 탭. 행동(서 있기 · 동작 1~4 · 앉아 있기 · 앉아서 1~4 — domain/officeActs.ts 의 목록)마다 네 방향의 칸(초당 12장)을 그린다.
 *
 * 그림은 64×64 넓은 그림이고 가운데 아래(옅은 네모)가 지금 몸의 자리다. 넓어서 점이 작으므로 '몸 크게'로 몸의 자리만 크게 놓고 그릴 수 있다.
 * 앉은 행동에는 의자 높이 선을 보인다. 액팅은 옷마다 한 벌이고(domain/officeActsBook.ts), 다른 옷의 것은 색을 맞춰 가져온다(ui/OfficeActsImport.tsx).
 * 벌을 여는 동안(수십 ms)과 읽지 못했을 때는 그림판 대신 그렇게 알린다 — 그때 고친 것은 적히지 않기 때문이다.
 *
 * 저장은 바꿀 때마다 이 PC 에 저절로 된다(domain/officeAnimation.ts — 저장 상태와 '다시 저장'은 패널 아래의 한 줄, ui/OfficeCharPanel.tsx).
 * 되돌리기 · 다시 하기는 동작마다의 기록이다: 칸이나 방향을 옮겨도 남고, 키 바꾸기(늘리기 · 빼기 · 지우기 · 옮기기 · 붙여넣기 · 길이)도 되돌린다.
 * 무슨 키가 무슨 일인지는 domain/officeAnimatorKeys.ts 하나가 정하고, 칸을 누르고 · 고르고 · 끄는 것은 ui/OfficeTimeline.tsx 가 받는다.
 * 동작 1~4 와 앉아서 1~4 는 사무실에서 Ctrl+1~4 로 한다(켜 둔 것만) — 그 키를 켜기 칸 옆에 적어 둔다.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import { HelpCircle, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import type { OfficeFacing } from '@/shared/officeLayout';
import { officeAnimation as anim, officeAnimationBoard, OFFICE_ANIMATION_FPS as FPS, OFFICE_ANIMATION_MAX as LIMIT } from '../domain/officeAnimation';
import type { OfficeAnimationClip } from '../domain/officeAnimation';
import { OFFICE_ANIMATOR_HELP, officeAnimatorKey } from '../domain/officeAnimatorKeys';
import type { OfficeAnimatorAct, OfficeAnimatorOn, OfficeAnimatorPlace } from '../domain/officeAnimatorKeys';
import { OFFICE_ACT_GROUPS, OFFICE_CLIP_BEGINS, OFFICE_CLIP_PARTS, OFFICE_CLIPS, OFFICE_SAMPLE_NAMES, officeActInfo, officeClipName, officeClipsOf } from '../domain/officeActs';
import type { OfficeActId } from '../domain/officeActs';
import { officeActs } from '../domain/officeActsBook';
import { officeClosetKey, officeClosetMarks, officeOtherOutfits } from '../domain/officeActsCloset';
import type { OfficeArtStore } from '../domain/officeArtStore';
import { officeMotionDrawing } from '../domain/officeMotion';
import { OfficePixelEditor } from '../domain/officePixelEditor';
import { cloneOfficePixels } from '../domain/officePixelEdit';
import { createOfficePixels } from '../domain/officePixels';
import type { OfficePixels } from '../domain/officePixels';
import { OFFICE_SPRITE_H, OFFICE_SPRITE_W, officeArtShown, officePoseEmpty } from '../domain/officeSprite';
import { OFFICE_BODY_X, OFFICE_BODY_Y, OFFICE_SEAT_Y } from '../domain/officeWide';
import { OfficeActsImport } from './OfficeActsImport';
import type { OfficeActsTaken } from './OfficeActsImport';
import { OfficeActsShelf } from './OfficeActsShelf';
import { OfficePixelPane } from './OfficePixelPane';
import { useOfficePanelFit } from './OfficePanelSize';
import { OfficeTimeline } from './OfficeTimeline';
import type { OfficePicked, OfficeTimelineKind } from './OfficeTimeline';
import './office-animator.css';

/** 넓은 그림 안의 몸의 자리(32×48). */
const BODY = { x: OFFICE_BODY_X, y: OFFICE_BODY_Y, w: OFFICE_SPRITE_W, h: OFFICE_SPRITE_H };
const POSES = [['D', '앞'], ['U', '뒤'], ['L', '왼쪽'], ['R', '오른쪽']] as const;
const FRAMES = Array.from({ length: LIMIT }, (_, i) => i);
const seconds = (frame: number) => (frame / FPS).toFixed(2) + '초';
const kindText = { key: '키프레임', blank: '빈 키프레임', hold: '이전 그림 유지', future: '길이 밖' };
/** '몸 크게'를 이 실행 동안 기억한다(탭을 오가도 남는다). */
let runClose = false;

/** 그림판이 쓸 수 있는 가로: 이 탭의 안쪽 폭에서 옆의 색 견본(기본 색 두 줄 · 내 색 한 줄)과 그림판 테두리를 뺀 것. 재기 전에는 0. */
function useBoardRoom(host: RefObject<HTMLElement>, roomy: boolean): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return undefined;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [host]);
  return width ? width - (roomy ? 86 : 74) : 0;
}

/** 포커스가 있는 곳: 어느 자리 안의, 무엇 위인가(domain/officeAnimatorKeys.ts 가 이것으로 키를 가른다). 시간 줄의 막대는 다른 막대로 세지 않는다. */
function placeOf(node: HTMLElement): [OfficeAnimatorPlace, OfficeAnimatorOn] {
  const on = node.closest('button, input[type=checkbox]') ? 'button'
    : node.closest('[role=slider], input[type=range]') && !node.closest('.office-anim-track') ? 'slider' : null;
  if (node.closest('input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable=true]')) return ['text', on];
  return [node.closest('.office-px') ? 'board' : node.closest('.office-anim-time') ? 'time' : 'other', on];
}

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

/**
 * viewHeight: 사무실 화면의 세로(ui/OfficePanelSize.tsx 가 잰 것 — 모르면 0). 낮으면 그림판을 줄여 시간 줄과 함께 보이게 한다.
 * bring: 열자마자 '다른 옷에서 가져오기'를 보인다(옷을 갈아입은 뒤 '색 맞춰 가져오기'를 눌렀다 — ui/OfficeCharPanel.tsx).
 */
export function OfficeAnimator({ art, viewHeight = 0, bring = false }: { art: OfficeArtStore; viewHeight?: number; bring?: boolean }) {
  const { slots, error } = useSyncExternalStore(anim.subscribe, anim.getState);
  const book = useSyncExternalStore(officeActs.subscribe, officeActs.getState);
  const drawn = useSyncExternalStore(art.subscribe, art.getState);
  const base = useMemo(() => officeArtShown(drawn.avatar), [drawn.avatar, drawn.rev]);
  // 그림판의 크기는 패널의 폭이 정하고(크게 보면 커진다), 사무실 화면이 낮으면 시간 줄 · 단추를 뺀 높이까지 줄인다(창의 높이가 아니라 화면의 높이를 본다).
  const host = useRef<HTMLElement>(null);
  const size = officeAnimationBoard(useBoardRoom(host, useOfficePanelFit().roomy), viewHeight);
  const [close, setClose] = useState(runClose);
  // 다른 옷에서 가져오기 · 지금 그림 색에 맞추기를 보는 중인가. 그사이 옷이 바뀌면(다른 PC) 없던 일이다.
  const [asked, setAsked] = useState<{ mode: 'bring' | 'match'; outfit: string } | null>(() => (bring ? { mode: 'bring', outfit: book.outfit } : null));
  const [taken, setTaken] = useState<OfficeActsTaken | null>(null);
  // 옷장의 옷들(벌의 이름과, 쓰는 옷이 없는 벌을 가리는 데). 이 탭에서는 옷장이 바뀌지 않는다.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const closet = useMemo(() => { try { return officeClosetMarks(localStorage.getItem(officeClosetKey(book.account))); } catch { return null; } }, [book.account, book.outfits.length]);
  const others = useMemo(() => officeOtherOutfits(book.outfits, book.outfit), [book.outfits, book.outfit]);
  const asking = asked && asked.outfit === book.outfit && (asked.mode === 'match' || others.length > 0) ? asked.mode : null;
  const [slot, setSlot] = useState(0);
  const [dir, setDir] = useState<OfficeFacing>('D');
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const [onion, setOnion] = useState(false);
  const [opacity, setOpacity] = useState(75);
  const [clipboard, setClipboard] = useState<{ clip: OfficeAnimationClip; label: string } | null>(null);
  // 시간 줄에서 고른 칸들. 다른 칸으로 가거나 방향 · 동작을 바꾸면 풀린다(그때는 보는 칸 하나가 고른 것이다).
  const [picked, setPicked] = useState<OfficePicked | null>(null);
  const [help, setHelp] = useState(false);
  const [revision, setRevision] = useState(0);
  // 한 번 누른 단추(예시로 바꾸기 · 비우기). 같은 단추를 한 번 더 누르면 한다. 다른 데로 가면 풀린다.
  const [doomed, setDoomed] = useState<'sample' | 'clear' | null>(null);
  const [message, setMessage] = useState('');
  const clip = OFFICE_CLIPS[slot], act = officeActInfo(clip.act);
  const active = slots[slot];
  const { length, enabled, tracks } = active;
  const current = playing ? playhead : frame;
  const target = useRef({ slot, dir, frame });
  /** 키보드로 키를 옮기던 중인가. 그 사이에 다른 일을 하면(seek) 끝난다. */
  const nudging = useRef(false);

  // 한 획이 끝날 때 그림의 복사본만 그 시점의 키로 보낸다. 캐릭터 원본·다른 키와 배열을 공유하지 않는다.
  // 여기서 쓴 색도 그림 탭처럼 '내 색'에 모인다.
  // 좌우 대칭 · 반대쪽에도 같이는 그림 탭처럼 켠 채로 연다(한솔 결정 11). 왼쪽 · 오른쪽 칸에서 '반대쪽에도 같이'가 켜져 있으면 반대쪽 같은 칸에
  // 뒤집은 그림을 함께 둔다(되돌리기 한 번 — domain/officeAnimation.ts 의 setSides). 이 탭에서 바꾼 것은 칸 · 방향을 옮겨도 그대로다.
  const editor: OfficePixelEditor = useMemo(() => new OfficePixelEditor({
    mirror: true,
    onChange: (doc, save) => {
      if (!save || !officeActs.getState().ready) return;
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
  }, [editor, slot, dir, frame, revision, base, book.outfit, book.ready]);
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

  // 가져오기 창을 열면 포커스를 이 탭에 둔다(누른 단추가 사라져도 키가 무대로 새지 않게). 닫으면 그림판이 스스로 가져간다.
  useEffect(() => { if (asking) host.current?.focus({ preventScroll: true }); }, [asking]);

  const ghost = useMemo(() => {
    if (!onion || playing) return null;
    const { previous, next } = anim.onion(slot, dir, frame, base);
    return onionLayer(previous, next, anim.pixels(slot, dir, frame, base));
  }, [onion, playing, slot, dir, frame, base, active, revision]);
  const kind = (i: number): OfficeTimelineKind => i >= length ? 'future' : anim.kind(slot, dir, i);
  const seek = (to: number, keep: OfficePicked | null = null) => {
    editor.pointerUp();
    nudging.current = false;
    setDoomed(null);
    setMessage('');
    setPlaying(false);
    setPicked(keep);
    setFrame(Math.max(0, Math.min(LIMIT - 1, to)));
  };
  /** 고른 칸들 안의 키. 고른 것이 없으면 보는 칸. */
  const chosen = () => anim.keysIn(slot, dir, picked?.from ?? current, picked?.to ?? current);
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
  const jump = (way: -1 | 1) => {
    const to = anim.nextKey(slot, dir, current, way);
    seek(to ?? current);
    if (to === null) setMessage(way < 0 ? '앞에는 키가 없어요.' : '뒤에는 키가 없어요.');
  };
  const changeKey = (act: 'hold' | 'pull' | 'key' | 'blank') => {
    seek(current);
    if (act === 'hold') {
      if (!anim.hold(slot, dir, current)) {
        setMessage('최대 48칸이에요. 마지막 칸이나 키를 살펴봐 주세요.');
        return;
      }
      setFrame(Math.min(current + 1, LIMIT - 1));
    } else if (act === 'pull') {
      // 늘리기의 반대라 보는 칸도 하나 앞으로 간다. 키 위에서는 그 자리에 머문다(뒤가 당겨져 온다).
      const at = kind(current) === 'hold' ? Math.max(0, current - 1) : current;
      if (!anim.pull(slot, dir, current)) {
        setMessage('이 칸 뒤에는 당길 키가 없어요. 전체 길이는 아래 막대로 줄여요.');
        return;
      }
      setFrame(Math.min(at, anim.getState().slots[slot].length - 1));
    } else if (act === 'key') anim.key(slot, dir, current, base);
    else anim.blank(slot, dir, current);
    setRevision((n) => n + 1);
  };
  const removePicked = () => {
    const keys = chosen();
    seek(current);
    if (!anim.removeKeys(slot, dir, keys, base)) { setMessage('지울 키가 없어요. 점이 있는 칸을 골라 주세요.'); return; }
    setRevision((n) => n + 1);
    setMessage(keys.length > 1 ? '키 ' + keys.length + '개를 지웠어요.' : (keys[0] + 1) + '칸의 키를 지웠어요.');
  };
  const copyFrames = (cut: boolean) => {
    const from = Math.min(picked?.from ?? current, picked?.to ?? current), to = Math.max(picked?.from ?? current, picked?.to ?? current), keys = chosen();
    seek(current, picked);
    if (cut && !keys.length) { setMessage('자를 키가 없어요. 점이 있는 칸을 골라 주세요.'); return; }
    const clip = anim.copyKeys(slot, dir, from, to, base);
    if (!clip) { setMessage('동작 길이 안에서 복사할 칸을 골라 주세요.'); return; }
    const direction = POSES.find(([key]) => key === dir)?.[1];
    const where = clip.span > 1 ? (from + 1) + '~' + (from + clip.span) + '칸 · 키 ' + clip.keys.length + '개' : (from + 1) + '칸' + (clip.keys[0].pixels ? '' : ' · 빈 키');
    setClipboard({ clip, label: officeClipName(slot) + ' · ' + direction + ' · ' + where });
    if (cut) {
      anim.removeKeys(slot, dir, keys, base);
      setRevision((n) => n + 1);
    }
    setMessage((cut ? '잘라 뒀어요. ' : '') + '붙여넣을 동작과 방향, 칸을 골라 주세요.');
  };
  const pasteFrames = () => {
    if (!clipboard) { setMessage('먼저 ‘키 복사’로 옮길 칸을 복사해 주세요.'); return; }
    const { clip } = clipboard;
    // 붙인 것을 고른 채로 둔다: 바로 끌거나 Alt+방향키로 자리를 맞춘다.
    seek(current, { from: current, to: Math.min(LIMIT - 1, current + clip.span - 1) });
    const lost = anim.pasteKeys(slot, dir, current, clip, base);
    setRevision((n) => n + 1);
    const what = clip.keys.length > 1 ? '키 ' + (clip.keys.length - lost) + '개를' : clip.keys[0].pixels ? '키프레임을' : '빈 키프레임을';
    setMessage((current + 1) + '칸' + (clip.keys.length > 1 ? '부터 ' : '에 ') + what + ' 붙여넣었어요.' + (lost ? ' 48칸을 넘는 ' + lost + '개는 빠졌어요.' : ''));
  };
  /** 고른 키들(없으면 보는 칸의 키)을 옮긴다. 고른 것과 보는 칸이 따라간다. typed: 키보드로 — 이어서 누르면 한 번에 옮긴 것과 같다. */
  const nudge = (by: number, typed = false) => {
    const keys = chosen(), run = typed && nudging.current;
    seek(current, picked);
    if (!keys.length) { setMessage('옮길 키가 없어요. 점이 있는 칸을 골라 주세요.'); return; }
    const step = anim.moveKeys(slot, dir, keys, by, base, run);
    nudging.current = typed;
    if (!step) { setMessage(by < 0 ? '맨 앞이에요. 더 옮길 수 없어요.' : '맨 뒤예요. 더 옮길 수 없어요.'); return; }
    const from = keys[0] + step, to = keys[keys.length - 1] + step;
    setPicked({ from, to });
    setFrame(Math.max(from, Math.min(to, current + step)));
    setRevision((n) => n + 1);
  };
  const run = (act: OfficeAnimatorAct) => {
    if (act === 'prev') seek(current - 1);
    else if (act === 'next') seek(current + 1);
    else if (act === 'prevKey') jump(-1);
    else if (act === 'nextKey') jump(1);
    else if (act === 'first') seek(0);
    else if (act === 'last') seek(length - 1);
    else if (act === 'play') togglePlay();
    else if (act === 'undo' || act === 'redo') travel(act);
    else if (act === 'copy' || act === 'cut') copyFrames(act === 'cut');
    else if (act === 'paste') pasteFrames();
    else if (act === 'left' || act === 'right') nudge(act === 'left' ? -1 : 1, true);
    else if (act === 'remove') removePicked();
    else changeKey(act);
  };
  const shortcut = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing || asking || !book.ready) return;
    const act = officeAnimatorKey(event.nativeEvent, ...placeOf(event.target as HTMLElement));
    if (!act) return;
    event.preventDefault();
    if (act === 'swallow') return;
    event.stopPropagation();
    // 칸 빼기를 누르고 있으면 키에 닿을 때까지만 이어진다(뒤의 키들이 줄줄이 지워지지 않게).
    if (act === 'pull' && event.repeat && kind(current) !== 'hold') return;
    run(act);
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
  /** 그 행동의 칸 줄 가운데 저절로 되풀이되거나 눌러서 하는 것(앉아 있기는 '앉아 있는 동안'). */
  const mainClip = (id: OfficeActId) => officeClipsOf(id).find((index) => OFFICE_CLIPS[index].part === 'loop' || OFFICE_CLIPS[index].part === 'once')!;
  /** 켜 둔 것은 꽉 찬 점, 그려 두고 꺼 둔 것은 빈 점. */
  const dot = (indexes: readonly number[]) => (!indexes.some((index) => anim.drawn(index)) ? undefined : slots[indexes[0]].enabled ? 'on' : 'off');
  const open = (index: number) => { seek(0); setSlot(index); };
  const ask = (mode: 'bring' | 'match') => { seek(current); setTaken(null); setAsked({ mode, outfit: book.outfit }); };
  const bare = !book.outfits.find((one) => one.id === book.outfit)?.drawn.length;
  const parts = officeClipsOf(clip.act);
  const says = message || (current >= length ? '이 칸에 그리면 동작 길이가 늘어나요.'
    : parts.length > 1 && clip.part !== 'loop' && !anim.drawn(slot) ? '비워 두면 이 토막 없이 바로 이어져요.'
      : current === 0 && clip.part !== 'loop' ? OFFICE_CLIP_BEGINS[clip.part]
        : clipboard ? '복사해 둔 것 · ' + clipboard.label : '점은 키, 선은 이전 그림 유지');

  if (!book.ready || asking) {
    return (
      <section ref={host} className="office-animator" aria-label="동작 애니메이션" data-office-keys="" tabIndex={-1}>
        {!book.ready ? <p className="office-deco-help" role="status">{error ? '동작을 읽지 못해 지금은 고칠 수 없어요.' : '이 옷의 동작을 여는 중이에요.'}</p>
          : asking && (
            <OfficeActsImport key={asking} mode={asking} art={base} closet={closet ?? []} onClose={() => setAsked(null)}
              onTaken={(next) => { setAsked(null); setTaken(next); setRevision((n) => n + 1); }} />
          )}
      </section>
    );
  }
  return (
    <section ref={host} className="office-animator" aria-label="동작 애니메이션" data-office-keys="" tabIndex={-1} onKeyDownCapture={shortcut}>
      {bare && others.length > 0 && !taken && (
        <div className="office-acts-note">
          <span>이 옷에는 그린 동작이 없어요.</span>
          <button type="button" className="office-deco-btn office-deco-btn--main" onClick={() => ask('bring')}>색 맞춰 가져오기</button>
        </div>
      )}
      {taken && taken.kept() && (
        <div className="office-acts-note" role="status">
          <span>{taken.says}</span>
          <button type="button" className="office-deco-btn" onClick={() => { taken.undo(); setTaken(null); setRevision((n) => n + 1); }}>되돌리기</button>
        </div>
      )}
      <div className="office-anim-acts">
        {OFFICE_ACT_GROUPS.map((group) => (
          <div key={group.name} className="office-anim-group" role="group" aria-label={group.name + '의 동작'}>
            <span>{group.name}</span>
            <div className="office-deco-steps office-anim-slots">
              {group.acts.map((one) => {
                const index = mainClip(one.act), on = slots[index].enabled;
                return (
                  <button key={one.act} type="button" className="office-deco-step" aria-pressed={clip.act === one.act}
                    title={(on ? '' : '켜면 ') + one.when + (one.key ? ' ' + one.key : '')}
                    data-dot={dot(officeClipsOf(one.act))} onClick={() => open(index)}>{one.name}</button>
                );
              })}
            </div>
          </div>
        ))}
        {parts.length > 1 && (
          <div className="office-anim-group" role="group" aria-label={act.name + '의 토막'}>
            <span>차례</span>
            <div className="office-deco-steps office-anim-slots">
              {OFFICE_CLIP_PARTS.map(({ part, name }) => {
                const index = parts.find((one) => OFFICE_CLIPS[one].part === part)!;
                return (
                  <button key={part} type="button" className="office-deco-step" aria-pressed={slot === index}
                    data-dot={dot([index])} onClick={() => open(index)}>{name}</button>
                );
              })}
            </div>
          </div>
        )}
      </div>
      <div className="office-anim-options">
        <label className="office-px-check">
          <input type="checkbox" checked={enabled} onChange={(event) => {
            anim.setEnabled(slot, event.currentTarget.checked);
            setMessage('');
          }} />{act.name} 사용
        </label>
        <span className="office-anim-key">{enabled ? '' : '켜면 '}{act.when}{act.key && <> <kbd>{act.key}</kbd></>}</span>
      </div>
      <div className="office-anim-options">
        {clip.sample !== null && (
          <button type="button" className="office-deco-btn" aria-pressed={doomed === 'sample'}
            onClick={() => replace('sample')} onBlur={() => setDoomed((was) => (was === 'sample' ? null : was))}>
            {doomed === 'sample' ? '한 번 더 누르면 바꿔요' : `${OFFICE_SAMPLE_NAMES[clip.sample]} 예시 불러오기`}
          </button>
        )}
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
      <div className="office-anim-aim">
        <div className="office-deco-steps" role="group" aria-label="애니메이션 방향">
          {POSES.map(([key, label]) => (
            <button key={key} type="button" className="office-deco-step" aria-pressed={dir === key}
              onClick={() => { seek(current); setDir(key); }}>{label}</button>
          ))}
        </div>
        <div className="office-deco-steps" role="group" aria-label="그림판에 보이는 데">
          {([[false, '전체'], [true, '몸 크게']] as const).map(([on, label]) => (
            <button key={label} type="button" className="office-deco-step" aria-pressed={close === on}
              onClick={() => { editor.pointerUp(); runClose = on; setClose(on); }}>{label}</button>
          ))}
        </div>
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
          <button type="button" className="office-deco-btn" aria-label="단축키 보기" title="단축키 보기" aria-expanded={help} aria-controls="office-anim-help"
            onClick={() => setHelp((on) => !on)}><HelpCircle size={13} aria-hidden /></button>
        </div>
        {help && (
          <div id="office-anim-help" className="office-anim-help">
            <dl>{OFFICE_ANIMATOR_HELP.map(({ keys, does }) => (
              <div key={keys}><dt>{keys.split('  ').map((key) => <kbd key={key}>{key}</kbd>)}</dt><dd>{does}</dd></div>
            ))}</dl>
            <p>키를 눌러 고른 뒤 끌면 옮겨져요. Shift 를 누른 채 누르면 여러 칸을 골라요.</p>
          </div>
        )}
        <OfficeTimeline kinds={FRAMES.map(kind)} current={current} picked={picked} begins={clip.part !== 'loop'}
          label={seconds(current) + ' · ' + (current + 1) + '번째 칸 · ' + kindText[kind(current)]}
          onSeek={(to) => seek(to)} onPick={(next, at) => seek(at, next)} onMove={(by) => nudge(by)} />
        <div className="office-anim-options office-anim-keys">
          <button type="button" className="office-deco-btn" aria-keyshortcuts="F5" onClick={() => changeKey('hold')}>프레임 연장 <kbd>F5</kbd></button>
          <button type="button" className="office-deco-btn" aria-keyshortcuts="Shift+F5" title="이 칸을 빼고 뒤의 키를 한 칸씩 당겨요." onClick={() => changeKey('pull')}>프레임 빼기 <kbd>Shift+F5</kbd></button>
          <button type="button" className="office-deco-btn" aria-keyshortcuts="F6" onClick={() => changeKey('key')}>키프레임 <kbd>F6</kbd></button>
          <button type="button" className="office-deco-btn" aria-keyshortcuts="F7" onClick={() => changeKey('blank')}>빈 키프레임 <kbd>F7</kbd></button>
          <button type="button" className="office-deco-btn" aria-keyshortcuts="Shift+F6 Delete" onClick={removePicked}
            aria-disabled={!chosen().length}>키 지우기 <kbd>Shift+F6</kbd></button>
          <button type="button" className="office-deco-btn" aria-label="키 복사" aria-keyshortcuts="Alt+C Control+C"
            title="고른 칸을 보이는 그대로 복사해요(빈 키도). 시간 줄에서는 Ctrl+C도 쓸 수 있어요." onClick={() => copyFrames(false)}>키 복사 <kbd>Alt+C</kbd></button>
          <button type="button" className="office-deco-btn" aria-label="키 자르기" aria-keyshortcuts="Alt+X Control+X"
            title="고른 키를 담고 지워요. 시간 줄에서는 Ctrl+X도 쓸 수 있어요." aria-disabled={!chosen().length} onClick={() => copyFrames(true)}>키 자르기 <kbd>Alt+X</kbd></button>
          <button type="button" className="office-deco-btn" aria-label="키 붙여넣기" aria-keyshortcuts="Alt+V Control+V"
            title={clipboard ? '복사해 둔 것: ' + clipboard.label : '먼저 키를 복사해 주세요.'} aria-disabled={!clipboard} onClick={pasteFrames}>키 붙여넣기 <kbd>Alt+V</kbd></button>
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
      <p className="office-deco-help office-anim-say" role="status">{says}</p>
      <fieldset className="office-anim-board" disabled={playing}>
        <OfficePixelPane editor={editor} art={art} boardMax={size} guide={{ body: BODY, seat: clip.seated ? OFFICE_SEAT_Y : null, view: close ? BODY : null }} onion={ghost} onionOpacity={opacity / 100}
          playback={playing ? anim.pixels(slot, dir, current, base) : null}
          history={{ canUndo: anim.canUndo(slot), canRedo: anim.canRedo(slot), undo: () => travel('undo'), redo: () => travel('redo') }}
          hint={onion ? ghost ? '색 윤곽은 미리보기에만 표시돼요.' : '앞뒤에 그림이 있는 키를 추가해 보세요.' : '그림을 고치면 이 칸에 새 키가 생겨요.'} />
      </fieldset>
      <OfficeActsShelf book={book} closet={closet} others={others.length} onAsk={ask} />
    </section>
  );
}
