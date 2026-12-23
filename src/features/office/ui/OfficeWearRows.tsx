/**
 * 동작 탭에서 표정과 쓰는 것을 다루는 자리(ui/OfficeAnimator.tsx 의 시간 줄 아래) — 표정 줄 · 쓰는 것 줄과, 이 칸의 머리 자리.
 *
 * 줄은 네 방향에 하나씩이고 칸에는 고른 것의 이름만 적는다(domain/officeAnimation.ts 의 face · gear). 적지 않은 칸은 사무실에서 지금 짓고 쓴 그대로다.
 * 표정도 쓰는 것도 만들지 않은 사람에게는 아무것도 보이지 않고, 계산도 하지 않는다(useOfficeDressing 이 null).
 *
 * 머리 자리는 저절로 찾는다(domain/officeHead.ts). 못 찾은 키는 시간 줄에 표시되고, 여기서 끌어 맞추거나 감춘다 — 그 방향의 그 키에 적힌다.
 */
import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { OfficeFacing } from '@/shared/officeLayout';
import type { OfficeWearNow } from '@/shared/officeActs';
import { officeAnimation as anim, officeAnimationExposure, officeAnimationFixedArt, officeHasRow, OFFICE_ANIMATION_MAX as LIMIT } from '../domain/officeAnimation';
import type { OfficeAnimationRow, OfficeAnimationSlot, OfficeRowKind } from '../domain/officeAnimation';
import { OfficeHeadFinder, officeHeadAnchor } from '../domain/officeHead';
import type { OfficeHeadAt, OfficeHeadFound } from '../domain/officeHead';
import { officeLayered, officeWearIn, officeWearLayers } from '../domain/officeLook';
import { cloneOfficePixels } from '../domain/officePixelEdit';
import type { OfficePixelRect } from '../domain/officePixelEdit';
import { createOfficePixels } from '../domain/officePixels';
import type { OfficePixels } from '../domain/officePixels';
import type { OfficeArt } from '../domain/officeSprite';
import { officeWear } from '../domain/officeWear';
import type { OfficeWearDoc } from '../domain/officeWearDoc';
import { OFFICE_BODY_X, OFFICE_BODY_Y, OFFICE_WIDE, officeWiden } from '../domain/officeWide';
import { OfficeWearBoard } from './OfficeWearBoard';
import './office-wear.css';

const EMPTY = createOfficePixels(OFFICE_WIDE, OFFICE_WIDE);

/** 보고 있는 동작의 칸에 표정과 쓰는 것을 얹어 보는 것. */
export interface OfficeDressing {
  doc: OfficeWearDoc;
  /** 이 칸의 머리(어떻게 찾았나까지). */
  found(dir: OfficeFacing, frame: number): OfficeHeadFound;
  /** 이 칸에서 짓고 쓰는 것이 있나. */
  worn(frame: number): boolean;
  /** 그림 위에 얹은 것(64×64). at: 머리를 이 자리로 본다(끄는 동안). */
  over(pixels: OfficePixels, dir: OfficeFacing, frame: number, at?: OfficeHeadAt | null): OfficePixels;
  /** 얹히는 것만(얹힐 것이 없으면 null). */
  cover(dir: OfficeFacing, frame: number): OfficePixels | null;
  /** 머리를 못 찾은 키들. */
  lost(dir: OfficeFacing): number[];
  /** 머리 상자(넓은 그림의 자리). */
  box(at: OfficeHeadAt): OfficePixelRect | null;
  /** 돌린 머리로 찾은 자리를, 이 방향의 머리 자리로 바꾼 것(손으로 맞추기 시작하는 자리). */
  own(at: OfficeHeadAt | null, dir: OfficeFacing): { x: number; y: number };
}
/** 만든 표정 · 쓰는 것이 없고 이 동작에 줄도 없으면 null. */
export function useOfficeDressing(base: OfficeArt, rev: number, slot: number, active: OfficeAnimationSlot): OfficeDressing | null {
  const { doc, now, heads: mine, ready } = useSyncExternalStore(officeWear.subscribe, officeWear.getState);
  const any = ready && (doc.faces.length > 0 || doc.gears.length > 0 || officeHasRow(active));
  // 캐릭터 그림은 제자리에서 고쳐질 수 있어 사본으로 찾는다(찾은 답을 그림마다 기억한다).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const finder = useMemo(() => (any ? new OfficeHeadFinder(officeAnimationFixedArt({ D: cloneOfficePixels(base.D), U: cloneOfficePixels(base.U), L: cloneOfficePixels(base.L), R: cloneOfficePixels(base.R) })) : null), [any, base, rev]);
  return useMemo(() => {
    if (!finder) return null;
    const heads = finder.heads(mine), wear = (frame: number): OfficeWearNow => officeWearIn(now, active, frame);
    const found = (dir: OfficeFacing, frame: number) => finder.at(anim, slot, dir, frame, mine);
    const layers = (dir: OfficeFacing, frame: number, at: OfficeHeadAt | null) => officeWearLayers({ doc, now, heads: mine }, wear(frame), at, heads);
    return {
      doc, found,
      worn: (frame) => { const { face, gear } = wear(frame); return !!face || gear.length > 0; },
      over: (pixels, dir, frame, at) => officeWiden(officeLayered(pixels, layers(dir, frame, at === undefined ? found(dir, frame).at : at))),
      cover: (dir, frame) => { const list = layers(dir, frame, found(dir, frame).at); return list.length ? officeWiden(officeLayered(EMPTY, list)) : null; },
      lost: (dir) => (active.automatic ? [] : Object.keys(active.tracks[dir]).map(Number).filter((frame) => frame < active.length && found(dir, frame).how === 'lost')),
      box: (at) => { const box = heads[at.dir]; return box ? { ...box, x: box.x + at.x + OFFICE_BODY_X, y: box.y + at.y + OFFICE_BODY_Y } : null; },
      own: (at, dir) => {
        const from = at && heads[at.dir], to = heads[dir];
        if (!at || !from || !to) return { x: 0, y: 0 };
        const a = officeHeadAnchor(from), b = officeHeadAnchor(to);
        return { x: at.x + a.x - b.x, y: at.y + a.y - b.y };
      },
    };
  }, [finder, doc, now, mine, slot, active]);
}

const HOW = { still: '서 있는 자리', found: '저절로 찾았어요', set: '맞춰 뒀어요', hidden: '감췄어요', lost: '못 찾아서 앞 칸의 자리를 써요' } as const;
const ROWS: readonly { row: OfficeRowKind; name: string; now: string }[] = [{ row: 'face', name: '표정', now: '지금 표정대로' }, { row: 'gear', name: '쓰는 것', now: '지금 쓴 대로' }];
/** 줄의 값의 이름. */
function says(doc: OfficeWearDoc, row: OfficeRowKind, value: string): string {
  if (value === '*') return ROWS.find((one) => one.row === row)!.now;
  if (row === 'face') return value ? doc.faces.find((one) => one.id === value)?.name ?? '지운 표정' : '기본 얼굴';
  return (doc.gears.find((one) => one.id === value.slice(1))?.name ?? '지운 것') + (value[0] === '+' ? ' 쓰기' : ' 벗기');
}

export function OfficeWearRows({ dress, slot, active, dir, frame, placing, shown, onPlacing, onShown, onSeek, onSay }: {
  dress: OfficeDressing; slot: number; active: OfficeAnimationSlot; dir: OfficeFacing; frame: number;
  placing: boolean; shown: boolean; onPlacing: (on: boolean) => void; onShown: (on: boolean) => void; onSeek: (frame: number) => void;
  /** 바꾼 뒤의 한마디. */
  onSay: (text: string) => void;
}) {
  const { doc } = dress, rows = ROWS.filter(({ row }) => (row === 'face' ? doc.faces : doc.gears).length > 0 || officeHasRow(active, row));
  const head = dress.found(dir, frame), blank = head.how === 'hidden' && anim.kind(slot, dir, Math.max(0, officeAnimationExposure(active.tracks[dir], frame))) === 'blank';
  return (
    <div className="office-wear-rows">
      {rows.map(({ row, name }) => <Strip key={row} name={name} row={active[row] ?? {}} length={active.length} frame={frame} says={(value) => says(doc, row, value)} onSeek={onSeek} />)}
      <div className="office-wear-picks">
        {rows.map(({ row, name, now }) => {
          const line = active[row] ?? {}, own = line[frame], before = officeAnimationExposure(line, frame - 1);
          const options = row === 'face' ? ['', ...doc.faces.map((one) => one.id)] : doc.gears.flatMap((one) => ['+' + one.id, '-' + one.id]);
          return (
            <label key={row}>{name}
              <select className="office-deco-select" value={own === undefined ? 'none' : '=' + own} aria-label={`${frame + 1}칸의 ${name}`}
                onChange={(event) => { const { value } = event.currentTarget; anim.setRow(slot, row, frame, value === 'none' ? null : value.slice(1), dir); onSay(''); }}>
                <option value="none">{before < 0 ? now : `앞 칸과 같게 — ${says(doc, row, line[before])}`}</option>
                {(before >= 0 || own === '*') && <option value="=*">{now}</option>}
                {own !== undefined && own !== '*' && !options.includes(own) && <option value={'=' + own}>{says(doc, row, own)}</option>}
                {options.map((value) => <option key={value} value={'=' + value}>{says(doc, row, value)}</option>)}
              </select>
            </label>
          );
        })}
      </div>
      <div className="office-anim-options office-wear-head">
        <span data-lost={head.how === 'lost' || undefined}>머리 · {blank ? '빈 칸이라 보이지 않아요' : HOW[head.how]}</span>
        <label className="office-px-check"><input type="checkbox" checked={shown} onChange={(event) => onShown(event.currentTarget.checked)} />표정 · 모자 비추기</label>
        <button type="button" className="office-deco-btn" aria-pressed={placing} aria-disabled={blank} onClick={() => { if (!blank || placing) onPlacing(!placing); }}>머리 자리 맞추기</button>
      </div>
    </div>
  );
}

/** 한 줄: 칸마다 무엇인지 이름을 적은 띠. 누르거나 끌면 그 칸으로 간다(고르는 것은 아래의 목록이다). */
function Strip({ name, row, length, frame, says: label, onSeek }: { name: string; row: OfficeAnimationRow; length: number; frame: number; says: (value: string) => string; onSeek: (frame: number) => void }) {
  const keys = Object.keys(row).map(Number).filter((at) => at < length).sort((a, b) => a - b), starts = keys[0] === 0 ? keys : [0, ...keys], held = useRef<number | null>(null);
  const seek = (event: { clientX: number; currentTarget: HTMLElement }) => {
    const { left, width } = event.currentTarget.getBoundingClientRect(), to = Math.max(0, Math.min(LIMIT - 1, Math.floor((event.clientX - left) / Math.max(1, width) * LIMIT)));
    if (to !== held.current) { held.current = to; onSeek(to); }
  };
  return (
    <div className="office-wear-strip" aria-hidden
      onPointerDown={(event) => { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); held.current = null; seek(event); }}
      onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) seek(event); }}>
      {starts.map((at, n) => (
        <span key={at} data-key={row[at] !== undefined || undefined} style={{ left: `${at / LIMIT * 100}%`, width: `${((starts[n + 1] ?? length) - at) / LIMIT * 100}%` }}>
          {n === 0 && <b>{name}</b>}{row[at] === undefined ? '' : label(row[at])}
        </span>
      ))}
      <i style={{ left: `${frame / LIMIT * 100}%` }} />
    </div>
  );
}

/** 이 칸의 머리를 끌어 맞추는 판(그림판 자리에 선다). */
export function OfficeWearPlace({ dress, slot, dir, frame, base, view, side, still, onStop, onDone }: {
  dress: OfficeDressing; slot: number; dir: OfficeFacing; frame: number; base: OfficeArt; view: OfficePixelRect; side: number;
  /** 재생 중이다: 누르면 멈춘다. */
  still: boolean; onStop: () => void; onDone: () => void;
}) {
  const [draft, setDraft] = useState<{ x: number; y: number } | null>(null);
  const held = useRef<{ x: number; y: number; from: { x: number; y: number } } | null>(null), last = useRef<{ x: number; y: number } | null>(null);
  const { at, how } = dress.found(dir, frame), shown: OfficeHeadAt | null = draft ? { dir, ...draft } : at;
  const inside = (x: number, y: number) => ({ x: Math.max(-OFFICE_WIDE, Math.min(OFFICE_WIDE, x)), y: Math.max(-OFFICE_WIDE, Math.min(OFFICE_WIDE, y)) });
  const put = (next: { x: number; y: number } | null) => { last.current = next; setDraft(next); };
  const picture = anim.pixels(slot, dir, frame, base), box = shown && dress.box(shown);
  return (
    <>
      <OfficeWearBoard pixels={dress.over(picture, dir, frame, shown)} view={view} side={side} grab label="이 칸의 머리 자리. 끌거나 방향키로 옮깁니다." boxes={box ? [box] : []}
        onPress={(x, y) => { if (still) { onStop(); return; } held.current = { x, y, from: dress.own(at, dir) }; }}
        onDrag={(x, y) => { const from = held.current; if (from) put(inside(from.from.x + x - from.x, from.from.y + y - from.y)); }}
        onDrop={(kept) => { const next = last.current; held.current = null; put(null); if (kept && next) anim.setHead(slot, dir, frame, next, base); }}
        onArrow={(dx, dy) => { const from = dress.own(at, dir); anim.setHead(slot, dir, frame, inside(from.x + dx, from.y + dy), base, true); }} onEsc={onDone} />
      <p className="office-deco-help">{dress.worn(frame) ? '표정과 모자를 끌어 머리에 맞춰 주세요. 이 방향의 이 키에 적혀요.' : '지금은 표정도 모자도 없어 상자만 보여요. 상자를 머리에 맞춰 주세요.'}</p>
      <div className="office-deco-row">
        <button type="button" className="office-deco-btn office-deco-btn--main" onClick={onDone}>다 했어요</button>
        <button type="button" className="office-deco-btn" aria-pressed={how === 'hidden'} onClick={() => anim.setHead(slot, dir, frame, how === 'hidden' ? undefined : null, base)}>이 키에서 감추기</button>
        <button type="button" className="office-deco-btn" aria-disabled={how !== 'set' && how !== 'hidden'} onClick={() => anim.setHead(slot, dir, frame, undefined, base)}>다시 저절로</button>
      </div>
    </>
  );
}
