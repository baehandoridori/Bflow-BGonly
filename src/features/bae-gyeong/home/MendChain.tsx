/** 고친 순서 (설계 5.3): 첫 그림부터 고칠 때마다 한 장씩. 앞 그림을 누르면 그 그림이 열리고, 거기서 고치면 갈라진다. */
import { useEffect, useRef } from 'react';
import type { BaeChainCard } from './benchTypes';

export function MendChain({ cards, onPick }: { cards: BaeChainCard[]; onPick(id: string): void }) {
  const list = useRef<HTMLUListElement>(null); const on = cards.find((c) => c.on)?.id;
  // 지금 보는 카드가 줄 안에 보이게 (화면은 움직이지 않고 줄만 민다)
  useEffect(() => {
    const ul = list.current; const li = ul?.querySelector<HTMLElement>('[aria-current="true"]')?.parentElement; if (!ul || !li) return;
    const l = li.offsetLeft - ul.offsetLeft; if (l < ul.scrollLeft || l + li.offsetWidth > ul.scrollLeft + ul.clientWidth) ul.scrollLeft = l - (ul.clientWidth - li.offsetWidth) / 2;
  }, [on, cards.length]);
  return (
    <section className="bae-chain" aria-label="고친 순서">
      <h4 className="bae-sec-h">고친 순서</h4>
      <ul ref={list}>
        {cards.map((c) => (
          <li key={c.id}>
            <button type="button" className="bae-chain-card" aria-current={c.on || undefined} title={c.on ? '지금 보는 그림이에요' : '이 그림을 열어요. 여기서 고치면 갈라져서 이어져요'} onClick={() => { if (!c.on) onPick(c.id); }}>
              <span className="bae-chain-pic">{c.thumb ? <img src={c.thumb} alt="" draggable={false} loading="lazy" /> : null}</span>
              <span className="bae-chain-say"><b className="bae-num">{c.name}</b> {c.text}</span>
              {c.from ? <span className="bae-hint">{c.from}</span> : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
