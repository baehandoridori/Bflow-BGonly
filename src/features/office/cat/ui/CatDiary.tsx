/**
 * 수첩의 일기 — 아기 고양이가 쓴 날마다의 쪽(글은 kittenDiary.ts). 종이와 글씨는 한솔이 확정한 시안(docs/superpowers/mockups/2026-12-24-office-kitten/fresh.js 의 diary)의
 * 색과 흔들림 그대로이고, 글은 진짜 글이라 읽어 주는 프로그램에도 읽힌다. 수첩을 열고 처음 펼친 쪽만 글자가 하나씩 적히고, 다 적히면 발도장을 찍는다.
 */
import { Fragment, useState } from 'react';
import type { CSSProperties } from 'react';
import type { KittenPage } from '../kittenDiary';
import { CatDots } from './CatDots';

export interface CatDiaryView { state: 'loading' | 'ready' | 'off'; pages: readonly KittenPage[] }
export interface CatDiaryProps {
  view: CatDiaryView;
  moving: boolean;
  /** 수첩을 연 뒤로 처음 펼치는 것인가. */
  first: boolean;
  /** 곁에서 쓰고 있는 아기 고양이. writing 은 글을 다 적기까지 걸리는 시간(초). */
  paintWriter(canvas: HTMLCanvasElement, seconds: number, writing: number): void;
}

/** 글자 하나를 적는 시간(초) · 줄 사이에 쉬는 만큼(글자 수). */
const PEN = 0.038, REST = 8;
/** 발도장(도트). */
const PAW = ['.x.x.', 'x.x.x', '.xxx.', 'xxxxx', '.xxx.'];

export function CatDiary({ view: { state, pages }, moving, first, paintWriter }: CatDiaryProps) {
  // 펼친 쪽의 날(null 이면 마지막 쪽).
  const [day, setDay] = useState<string | null>(null), [turned, setTurned] = useState(!first);
  if (state !== 'ready' || pages.length === 0) return <p className="office-cat-hush" role="status">{state === 'loading' ? '일기장을 가져오고 있어요…' : '지금은 일기장을 펼 수 없어요. 잠시 뒤에 다시 열어 주세요.'}</p>;
  const found = pages.findIndex((one) => one.day === day), at = found < 0 ? pages.length - 1 : found, page = pages[at], fresh = moving && !turned;
  const starts = [page.title, ...page.lines].reduce<number[]>((all, line) => [...all, all[all.length - 1] + line.length + REST], [0]), long = starts[starts.length - 1] * PEN;
  const turn = (by: number) => { const next = pages[at + by]; if (next) { setTurned(true); setDay(next.day); } };
  return (
    <div className="office-cat-diary">
      <article key={page.day} className="office-cat-sheet" data-fresh={fresh || undefined} style={{ '--pen': `${PEN * 1000}ms` } as CSSProperties}>
        <h3><Written text={page.title} line={0} from={starts[0]} /></h3>
        {page.lines.map((line, i) => <p key={line}><Written text={line} line={i + 1} from={starts[i + 1]} /></p>)}
        {page.done ? (
          <svg className="office-cat-stamp" viewBox="0 0 5 5" width={30} height={30} shapeRendering="crispEdges" aria-hidden="true" style={{ '--n': starts[starts.length - 1] } as CSSProperties}>
            {PAW.map((row, y) => [...row].map((dot, x) => dot === 'x' && <rect key={`${x}${y}`} x={x} y={y} width={1} height={1} />))}
          </svg>
        ) : <small>아직 쓰는 중</small>}
        <div className="office-cat-writer"><CatDots paint={(canvas, seconds) => paintWriter(canvas, seconds, fresh ? long : 0)} moving={moving} /></div>
      </article>
      <div className="office-cat-turn">
        <button type="button" className="office-deco-btn" aria-disabled={at === 0} onClick={() => turn(-1)}>앞 장</button>
        <span aria-live="polite">{at + 1} / {pages.length}</span>
        <button type="button" className="office-deco-btn" aria-disabled={at === pages.length - 1} onClick={() => turn(1)}>다음 장</button>
      </div>
    </div>
  );
}

/** 삐뚤빼뚤한 글씨 한 줄. 글자마다 조금씩 흔들고 기울이되(시안의 셈), 낱말 가운데에서 줄이 바뀌거나 짧은 끝 낱말 하나만 다음 줄로 떨어지지는 않는다. */
function Written({ text, line, from }: { text: string; line: number; from: number }) {
  let j = -1;
  const said = text.split(' '), pair = said.length > 2 && said[said.length - 1].length <= 4 ? said.length - 2 : said.length;
  const words = said.map((word, w) => {
    if (w) j++;
    return (
      <span key={w} className="office-cat-word">{[...word].map((letter) => {
        j++;
        const q = line * 31 + j * 13;
        return <span key={j} style={{ transform: `translateY(${(Math.sin(q * 1.7) * 1.7).toFixed(2)}px) rotate(${(Math.sin(q * 2.9) * 0.075).toFixed(3)}rad)`, '--n': from + j } as CSSProperties}>{letter}</span>;
      })}</span>
    );
  });
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.slice(0, pair).map((word, w) => <Fragment key={w}>{w > 0 && ' '}{word}</Fragment>)}
        {pair < said.length && <>{' '}<span className="office-cat-pair">{words[pair]} {words[pair + 1]}</span></>}
      </span>
    </>
  );
}
