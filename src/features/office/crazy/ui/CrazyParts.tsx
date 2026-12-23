/** 방과 판이 같이 쓰는 조각: 키 이름 · 키 안내 · 글자로 고르는 줄 · 놀이판을 칸에 맞추기. */
import { useEffect, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { crazyKeyNames } from '../crazyKeys';
import type { CrazyKeyNames } from '../crazyKeys';
import { PICK_LINE, pickLine } from '../crazyHud';
import { boardFit, boardLayout } from '../render/CrazyBoard';
import type { CrazyAngle } from '../render/crazyArt';
import { CRAZY_MAPS } from '../rules/maps';
import type { CrazyMapId } from '../rules/types';

/** 키보드에 적힌 글자. 점 하나로는 알아보기 어려운 셋은 자판처럼 위 글자도 적는다. */
const CAPS: Readonly<Record<string, string>> = { '/': '/ ?', '.': '. >', ',': ', <' };
export const KeyCap = ({ name }: { name: string }) => <kbd>{CAPS[name] ?? name}</kbd>;

const WORKS: readonly (readonly [work: string, key: keyof CrazyKeyNames])[] = [['걷기', 'walk'], ['방귀풍선', 'drop'], ['손에 든 것', 'toss'], ['비상용', 'use']];

/** 하는 일마다의 키. 둘이면 두 사람의 키가 나란히 선다. */
export function KeyHelp({ names }: { names: readonly string[] }) {
  const pads = names.map((_, pad) => crazyKeyNames(names.length, pad));
  return (
    <table className="cz-keys" aria-label="키">
      {names.length > 1 && <thead><tr><td />{names.map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>}
      <tbody>{WORKS.map(([work, key]) => <tr key={key}><th scope="row">{work}</th>{pads.map((keys, pad) => <td key={pad}><KeyCap name={keys[key]} /></td>)}</tr>)}</tbody>
    </table>
  );
}

interface ChoiceProps<T> {
  label: string;
  options: readonly { id: T; name: ReactNode; hint?: string; title?: string }[];
  value: T;
  onPick(value: T): void;
  /** 지금은 바꿀 수 없는 까닭. 있으면 무엇을 골랐는지만 보인다. */
  locked?: string;
  /** 가리킨 것의 설명을 한곳에 띄운다. 벗어나면 null. */
  onHint?(hint: string | null): void;
}

/** 이름 하나와, 글자로 고르는 것들. 고른 것 밑의 줄이 미끄러져 옮겨 간다. */
export function Choice<T extends string | number>({ label, options, value, onPick, locked, onHint }: ChoiceProps<T>) {
  const row = useRef<HTMLDivElement>(null), line = useRef<HTMLElement>(null);
  useEffect(() => {
    const host = row.current!, mark = line.current!;
    const slide = () => {
      const picked = host.querySelector<HTMLElement>('[aria-pressed="true"]');
      mark.style.transform = picked ? pickLine(picked.offsetLeft, picked.offsetTop + picked.offsetHeight, picked.offsetWidth) : 'scaleX(0)';
    };
    slide();
    const watch = new ResizeObserver(slide);
    watch.observe(host);
    return () => watch.disconnect();
  }, [value, options]);
  return (
    <div className="cz-choice" role="group" aria-label={label}>
      <span className="cz-label">{label}</span>
      <div className="cz-picks" ref={row}>
        {options.map(({ id, name, hint, title }) => (
          <button
            key={id} type="button" aria-pressed={value === id} aria-disabled={locked ? true : undefined} title={title} onClick={() => { if (!locked) onPick(id); else if (id !== value) onHint?.(locked); }}
            onPointerEnter={() => hint && onHint?.(hint)} onPointerLeave={() => onHint?.(null)} onFocus={() => hint && onHint?.(hint)} onBlur={() => onHint?.(null)}
          >{name}</button>
        ))}
        <i ref={line} style={{ width: PICK_LINE }} aria-hidden="true" />
      </div>
    </div>
  );
}

/**
 * 놀이판을 그 비율대로 칸에 꽉 채운다. --k 는 도트 하나가 차지하는 화면의 점이고 --wide 는 판의 폭이다. 크기가 달라질 때마다 onFit(폭)을 부른다 — 창의 크기는 그대로인데 화면의
 * 배율만 달라져도(배율이 다른 모니터로 옮김) 부르도록 화면의 점으로 지켜본다.
 */
export function useBoardFit(area: RefObject<HTMLElement | null>, box: RefObject<HTMLElement | null>, map: CrazyMapId, angle: CrazyAngle, onFit: (width: number) => void): void {
  const told = useRef(onFit);
  useEffect(() => { told.current = onFit; });
  useEffect(() => {
    const outer = area.current!, inner = box.current!, layout = boardLayout(angle, CRAZY_MAPS[map]);
    const fit = () => {
      const { width, height } = boardFit(outer.clientWidth, outer.clientHeight, layout, window.devicePixelRatio);
      if (width <= 0) return;
      Object.assign(inner.style, { width: `${width}px`, height: `${height}px` });
      inner.style.setProperty('--k', `${width / layout.w}px`); inner.style.setProperty('--wide', `${width}px`);
      told.current(width);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(outer, { box: 'device-pixel-content-box' });
    return () => watch.disconnect();
  }, [area, box, map, angle]);
}
