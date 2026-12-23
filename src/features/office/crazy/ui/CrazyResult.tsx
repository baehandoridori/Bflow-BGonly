/** 판이 끝난 뒤: 누가 이겼는지와 웃긴 상(설계 §5.11). 이긴 쪽이 카드 위에 올라서고(재우기에서 지면 거대 명훈카와가 앉는다), 상은 한 줄씩이다. */
import { useEffect, useMemo, useRef } from 'react';
import { officeArtShown } from '../../domain/officeSprite';
import { crazyVerdict } from '../crazyHud';
import { crazyPieceName } from '../crazyWear';
import type { CrazyPieceAt } from '../crazyWear';
import type { CrazyLook } from '../render/CrazyBoard';
import { crazyBossArt } from '../render/crazyBossArt';
import { crazyCast, crazyDoll } from '../render/crazyCast';
import { crazyAwards } from '../rules/awards';
import type { CrazyAward } from '../rules/awards';
import type { CrazyMatch } from '../rules/types';
import { CrazyFace, CrazyPixels, WearIcon } from './CrazyPixels';

const AWARDS: Readonly<Record<CrazyAward['id'], { name: string; why: string }>> = {
  lull: { name: '자장가왕', why: '거대 명훈카와를 가장 많이 재웠어요' },
  king: { name: '방귀왕', why: '적을 가장 많이 가뒀어요' },
  self: { name: '자폭왕', why: '자기 방귀에 가장 많이 갇혔어요' },
  saver: { name: '구조왕', why: '우리 팀을 가장 많이 구했어요' },
};

export interface CrazyResultProps {
  match: CrazyMatch;
  looks: readonly CrazyLook[];
  mine: readonly number[];
  /** 이 판에서 새로 열린 치장. */
  gained?: readonly CrazyPieceAt[];
  /** 한 판 더: 같은 사람 · 같은 설정으로 방에 돌아간다. */
  onRoom(): void;
  /** 방을 거치지 않고 바로 다시. 인터넷 판에는 없다 — 다시 할지는 방에서 모두 정한다. */
  onAgain?(): void;
  /** 단추 위에 적을 말. */
  note?: string;
}

export function CrazyResult({ match, looks, mine, gained = [], note, onRoom, onAgain }: CrazyResultProps) {
  const card = useRef<HTMLDivElement>(null), names = looks.map((look) => look.name), { tone, title, sub } = crazyVerdict(match, mine, names), awards = crazyAwards(match);
  const beaten = match.mode === 'boss' && match.over?.winner !== 0, giant = useMemo(() => (beaten ? crazyBossArt(crazyCast.mh ?? crazyDoll(), 'smile') : null), [beaten]);
  const winners = match.players.filter((p) => p.team === match.over?.winner);
  // 단추가 아니라 창에 포커스를 둔다. 끝까지 연타하던 Space 가 단추를 눌러 결과를 보기도 전에 닫히지 않게(Enter 는 '한 판 더' 다 — CrazyPlay).
  useEffect(() => { card.current?.focus({ preventScroll: true }); }, []);
  return (
    <div className="cz-cover" data-result={tone}>
      <div className="cz-card cz-result" role="dialog" aria-label="판이 끝났어요" tabIndex={-1} ref={card}>
        {giant && <div className="cz-stand cz-giant" aria-hidden="true"><span><CrazyPixels px={giant} up={6} /></span></div>}
        {winners.length > 0 && <div className="cz-stand" aria-hidden="true">{winners.map((p) => <span key={p.seat}><CrazyPixels px={officeArtShown(looks[p.seat].art).D} up={8} /></span>)}</div>}
        <h2>{title}</h2>
        <p className="cz-note">{sub}</p>
        {awards.length > 0 && (
          <ul className="cz-awards">
            {awards.map(({ id, seats, count }) => (
              <li key={id}>
                <b>{AWARDS[id].name}</b><span>{AWARDS[id].why}</span>
                <span className="cz-winners">{seats.slice(0, 3).map((seat) => <CrazyFace key={seat} art={looks[seat].art} />)}{seats.length > 2 ? `${names[seats[0]]} 외 ${seats.length - 1}명` : seats.map((seat) => names[seat]).join(' · ')}</span>
                <output>{count}번</output>
              </li>
            ))}
          </ul>
        )}
        {gained.length > 0 && (
          <div className="cz-gained" role="status">
            <div>{gained.slice(0, 4).map((at) => <WearIcon key={`${at.set}${at.part}`} at={at} art={looks[mine[0]].art} hue={looks[mine[0]].style?.hue ?? 0} />)}</div>
            <p><b>{gained.length > 2 ? `${crazyPieceName(gained[0])} 외 ${gained.length - 1}가지` : gained.map(crazyPieceName).join(' · ')}</b>새 치장이 열렸어요. 방의 치장 단추에서 입어요.</p>
          </div>
        )}
        {note && <p className="cz-note" role="status">{note}</p>}
        <div className="cz-ends">
          {onAgain && <button type="button" onClick={onAgain}>바로 다시</button>}
          <button type="button" className="cz-prime" onClick={onRoom}>한 판 더<kbd>Enter</kbd></button>
        </div>
      </div>
    </div>
  );
}
