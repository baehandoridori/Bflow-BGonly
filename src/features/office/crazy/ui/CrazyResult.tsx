/** 판이 끝난 뒤: 누가 이겼는지와 웃긴 상(설계 §5.11). */
import { useEffect, useRef } from 'react';
import { crazyVerdict } from '../crazyHud';
import type { CrazyLook } from '../render/CrazyBoard';
import { crazyAwards } from '../rules/awards';
import type { CrazyAward } from '../rules/awards';
import type { CrazyMatch } from '../rules/types';
import { CrazyFace, CrazyIcon } from './CrazyPixels';

const AWARDS: Readonly<Record<CrazyAward['id'], { name: string; why: string; art: 'balloon5' | 'poopItem' | 'mh' }>> = {
  king: { name: '방귀왕', why: '적을 가장 많이 가뒀어요', art: 'balloon5' },
  self: { name: '자폭왕', why: '자기 방귀에 가장 많이 갇혔어요', art: 'poopItem' },
  saver: { name: '구조왕', why: '우리 팀을 가장 많이 구했어요', art: 'mh' },
};

export interface CrazyResultProps {
  match: CrazyMatch;
  looks: readonly CrazyLook[];
  mine: readonly number[];
  /** 한 판 더: 같은 사람 · 같은 설정으로 방에 돌아간다. */
  onRoom(): void;
  /** 방을 거치지 않고 바로 다시. */
  onAgain(): void;
}

export function CrazyResult({ match, looks, mine, onRoom, onAgain }: CrazyResultProps) {
  const card = useRef<HTMLDivElement>(null), names = looks.map((look) => look.name), { tone, title, sub } = crazyVerdict(match, mine, names), awards = crazyAwards(match);
  // 단추가 아니라 창에 포커스를 둔다. 끝까지 연타하던 Space 가 단추를 눌러 결과를 보기도 전에 닫히지 않게(Enter 는 '한 판 더' 다 — CrazyPlay).
  useEffect(() => { card.current?.focus({ preventScroll: true }); }, []);
  return (
    <div className="cz-cover">
      <div className="cz-card cz-result" role="dialog" aria-label="판이 끝났어요" tabIndex={-1} ref={card} data-tone={tone}>
        <h2>{title}</h2>
        <p>{sub}</p>
        {awards.length > 0 && (
          <ul className="cz-awards">
            {awards.map(({ id, seats, count }) => (
              <li key={id}>
                <CrazyIcon name={AWARDS[id].art} />
                <span><b>{AWARDS[id].name}</b><small>{AWARDS[id].why}</small></span>
                <span className="cz-winners">
                  {seats.slice(0, 3).map((seat) => <CrazyFace key={seat} art={looks[seat].art} />)}
                  <span><b>{seats.length > 2 ? `${names[seats[0]]} 외 ${seats.length - 1}명` : seats.map((seat) => names[seat]).join(' · ')}</b><small>{count}번</small></span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="cz-buttons">
          <button type="button" onClick={onAgain}>바로 다시</button>
          <button type="button" className="cz-prime" onClick={onRoom}>한 판 더<kbd>Enter</kbd></button>
        </div>
      </div>
    </div>
  );
}
