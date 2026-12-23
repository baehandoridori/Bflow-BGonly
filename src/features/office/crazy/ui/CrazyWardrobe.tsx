/**
 * 치장 창: 왼쪽은 고른 것을 걸치고 뛰어다니는 거울(crazyMirror.ts), 오른쪽은 벌마다 한 줄 · 조각마다 한 칸인 표다. 칸을 가리키면 아직 못 연 것도 거울에서
 * 입어 보고, 누르면 열린 것만 입는다. 못 연 조각은 색이 없고, 도전과제를 해낸 만큼 아래에서부터 방귀 색이 찬다. 고른 것을 방에 알리는 것은 창을 닫을 때
 * 한 번이다(CrazyRoom.tsx).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import { CrazyMirror, MIRROR } from '../crazyMirror';
import type { CrazyStyle } from '../crazyStyles';
import { BALLOON, CRAZY_BARE, CRAZY_PARTS, CRAZY_SETS, JET, crazyFeatOf, crazyOpened, crazyOpenPieces, crazyPieceName, crazySetWear, wearPiece } from '../crazyWear';
import type { CrazyCounts, CrazyPart, CrazyPieceAt, CrazyWear } from '../crazyWear';
import type { CrazyLook } from '../render/CrazyBoard';
import type { CrazyAngle } from '../render/crazyArt';
import { Choice, useBoardFit } from './CrazyParts';
import { WearIcon } from './CrazyPixels';

export interface CrazyWardrobeProps {
  /** 이 계정이 지금까지 한 일의 셈과, 이 창에서 아직 보지 못한 열린 조각들. */
  counts: CrazyCounts;
  fresh: readonly CrazyPieceAt[];
  /** 지금 고르는 사람과 입은 것. */
  look: CrazyLook & { style: CrazyStyle };
  wear: CrazyWear;
  onWear(wear: CrazyWear): void;
  /** 한 키보드로 둘이 하면 누구 것을 고르는지. */
  names: readonly string[];
  pad: number;
  onPad(pad: number): void;
  /** 팀전이면 방귀와 풍선의 띠는 팀 색이다. */
  team: boolean;
  angle: CrazyAngle;
  reduce: boolean;
  /** 거울에서 내가 놓게 한 풍선이 터졌다. */
  onToot(): void;
  onClose(): void;
}

/** 가리킨 것: 조각 하나, 또는 한 벌(part 가 null). */
interface Aim { set: number; part: CrazyPart | null }

const PARTS = CRAZY_PARTS.map(({ name }, part) => ({ name, part: part as CrazyPart }));
const EVERY = CRAZY_SETS.length * PARTS.length;
/** 스치기만 할 때는 거울 속의 사람을 부르지 않는다(ms). */
const LINGER = 140;
const ARROWS: Readonly<Record<string, readonly [number, number]>> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

/** 그 조각까지 얼마나 왔는지(0~1). 여러 번 해야 하는 일만 조금씩 찬다. */
const progress = (counts: CrazyCounts, { set, part }: CrazyPieceAt): number => { const { key, need } = crazyFeatOf(set, part); return Math.min(1, (counts[key] ?? 0) / need); };

export function CrazyWardrobe({ counts, fresh, look, wear, onWear, names, pad, onPad, team, angle, reduce, onToot, onClose }: CrazyWardrobeProps) {
  const shut = useRef<HTMLButtonElement>(null), grid = useRef<HTMLDivElement>(null), area = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const mirror = useRef<CrazyMirror | null>(null), [aim, setAim] = useState<Aim | null>(null), toot = useRef(onToot);
  const { art, style: { hue } } = look, tried = useMemo<CrazyWear>(() => (!aim ? wear : aim.part === null ? [aim.set, aim.set, aim.set, aim.set] : wearPiece(wear, { set: aim.set, part: aim.part })), [aim, wear]);
  const open = crazyOpenPieces(counts), isFresh = (set: number, part: CrazyPart) => fresh.some((one) => one.set === set && one.part === part);

  useEffect(() => { shut.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { toot.current = onToot; });
  useEffect(() => {
    const made = mirror.current = new CrazyMirror(canvas.current!);
    made.onToot = () => toot.current();
    return () => { mirror.current = null; made.dispose(); };
  }, []);
  useEffect(() => { mirror.current!.reduce = reduce; }, [reduce]);
  useEffect(() => { mirror.current!.setAngle(angle); }, [angle]);
  useEffect(() => { mirror.current!.dress({ ...look, style: { ...look.style, wear: tried } }); }, [look, tried]);
  useBoardFit(area, box, MIRROR, angle, (width) => mirror.current?.resize(width));
  // 가리킨 조각이 바로 보이게 거울 속의 사람을 부른다.
  useEffect(() => {
    if (!aim) return undefined;
    const timer = setTimeout(() => mirror.current?.show(aim.part ?? JET, false), LINGER);
    return () => clearTimeout(timer);
  }, [aim]);

  const pick = ({ set, part }: Aim) => {
    if (part !== null && !crazyOpened(counts, set, part)) return;
    onWear(part === null ? (set === 0 ? CRAZY_BARE : crazySetWear(counts, wear, set)) : wearPiece(wear, { set, part }));
    mirror.current?.show(part ?? JET, true);
  };
  const roam = (e: KeyboardEvent) => {
    const step = ARROWS[e.key], at = (e.target as HTMLElement).dataset.at;
    if (!step || !at) return;
    const [row, column] = at.split(',').map(Number);
    e.preventDefault();
    grid.current!.querySelector<HTMLElement>(`[data-at="${row + step[0]},${column + step[1]}"]`)?.focus();
  };
  /** 이미 가리키고 있는 것이면 그대로 둔다. 누를 때 포커스가 옮겨 오면서 거울 속의 사람이 풍선을 하나 더 놓지 않게. */
  const aimAt = ({ set, part }: Aim) => setAim((old) => (old?.set === set && old.part === part ? old : { set, part }));
  const aiming = (at: Aim) => ({ onPointerEnter: () => aimAt(at), onFocus: () => aimAt(at), onBlur: () => setAim(null), onClick: () => pick(at) });

  return (
    <div className="cz-cover" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cz-card cz-wardrobe" role="dialog" aria-modal="true" aria-label="치장">
        <header>
          <h2>치장</h2>
          <p className="cz-note">도전과제를 해내면 한 조각씩 열려요. 연습 상대와 한 판도 세요.</p>
          {names.length > 1 && <Choice label="누구 것" options={names.map((name, id) => ({ id, name }))} value={pad} onPick={onPad} />}
          <output aria-label={`${EVERY}가지 가운데 ${open.length}가지를 열었어요`}><b>{open.length}</b> / {EVERY}</output>
          <button type="button" className="cz-quiet" ref={shut} onClick={onClose} aria-label="닫기" title="닫기"><X size={16} /></button>
        </header>
        <div className="cz-glass">
          <div className="cz-stage" ref={area}>
            <div className="cz-frame" ref={box}>
              <canvas ref={canvas} role="img" aria-label="입은 모습" onPointerDown={(e) => { const { left, top, width, height } = e.currentTarget.getBoundingClientRect(); mirror.current!.send((e.clientX - left) / width, (e.clientY - top) / height); }} />
            </div>
          </div>
          <About aim={aim} wear={wear} counts={counts} team={team} />
        </div>
        <div className="cz-closet" role="group" aria-label="치장 고르기" ref={grid} onKeyDown={roam} onPointerLeave={() => setAim(null)}>
          <span />{PARTS.map(({ name }) => <span key={name} className="cz-label">{name}</span>)}
          {[{ name: '기본' }, ...CRAZY_SETS].map(({ name }, set) => (
            <div key={name} className="cz-outfit" role="group" aria-label={name}>
              <button type="button" data-at={`${set},-1`} {...aiming({ set, part: null })} aria-label={set === 0 ? '모두 벗기' : `${name} 한 벌 입기`}>{name}</button>
              {PARTS.map(({ name: kind, part }) => {
                const able = crazyOpened(counts, set, part), at = { set, part };
                return (
                  <button
                    key={kind} type="button" className="cz-piece" data-at={`${set},${part}`} aria-pressed={wear[part] === set} aria-disabled={!able || undefined} {...aiming(at)}
                    aria-label={set === 0 ? `기본 ${kind}` : `${crazyPieceName(at)}${able ? '' : `, 아직 못 열었어요: ${crazyFeatOf(set, part).goal}`}`}
                  >
                    <WearIcon at={at} art={art} hue={hue} filled={able ? 1 : Math.min(0.94, progress(counts, at))} />
                    {isFresh(set, part) && <small className="cz-fresh">새로</small>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 거울 아래의 말: 가리킨 것이 무엇이고 무엇을 하면 열리는지. 가리킨 것이 없으면 지금 입은 것이다. 줄의 수가 같아 거울이 들썩이지 않는다. */
function About({ aim, wear, counts, team }: { aim: Aim | null; wear: CrazyWear; counts: CrazyCounts; team: boolean }) {
  const say = (name: string, kind: string, first: ReactNode, second: ReactNode) => <div className="cz-about" role="status"><p><b>{name}</b><span>{kind}</span></p><p>{first}</p><p className="cz-note">{second}</p></div>;
  const tint = team ? '팀전에서는 풍선의 띠와 방귀가 팀 색이에요.' : null;
  if (!aim) {
    const worn = PARTS.flatMap(({ part }) => (wear[part] > 0 ? [crazyPieceName({ set: wear[part], part })] : []));
    return say('지금 입은 것', '', worn.length > 0 ? worn.join(' · ') : '아무것도 입지 않았어요', '바닥을 누르면 거기로 가서 풍선을 놓아요.');
  }
  const { set, part } = aim;
  if (set === 0) {
    const bare = part === null ? wear.every((one) => one === 0) : wear[part] === 0;
    return say(part === null ? '기본' : `기본 ${CRAZY_PARTS[part].name}`, '', bare ? '지금 이 모습이에요' : part === null ? '모두 벗어요' : '이 조각만 벗어요', part === JET ? '방에서 고른 방귀 색으로 뀌어요.' : part === BALLOON ? '자리마다 색이 다른 풍선이에요.' : '벗은 것은 언제든 다시 입을 수 있어요.');
  }
  const { name, line } = CRAZY_SETS[set - 1];
  if (part === null) {
    const got = PARTS.filter((one) => crazyOpened(counts, set, one.part)).length;
    return say(name, '한 벌', got === 0 ? '아직 연 조각이 없어요' : got === PARTS.length ? '네 조각을 모두 열었어요' : `네 조각 가운데 ${got}개를 열었어요`, line);
  }
  const { key, need, goal, unit } = crazyFeatOf(set, part), able = crazyOpened(counts, set, part), came = Math.min(need, counts[key] ?? 0);
  return say(
    crazyPieceName({ set, part }), `${name} · ${CRAZY_PARTS[part].name}`, <>{able && <Check size={14} strokeWidth={3} aria-hidden="true" />}{goal}</>,
    !able && need > 1 ? <span className="cz-way" role="meter" aria-label="얼마나 왔는지" aria-valuemin={0} aria-valuemax={need} aria-valuenow={came} style={{ '--part': came / need } as CSSProperties}><i /><output>{came}/{need}{unit}</output></span>
      : able ? ((part === BALLOON || part === JET) && tint) || line : line,
  );
}
