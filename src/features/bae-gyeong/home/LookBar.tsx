/** 보는 법 넷 (설계 5.3): 그림 바로 아래 한 줄. 볼 것이 없는 보는 법은 눌리지 않고, 까닭을 말해 준다. */
import { eulReul } from '@/shared/bae/hangulKeys';
import type { BaeLooksView } from './benchTypes';
import { lookWords, noRough, type BaeLook } from './looks/looks';

export function LookBar({ look, onLook, v, canMark, review }: { look: BaeLook; onLook(l: BaeLook): void; v: BaeLooksView; canMark: boolean; review: boolean }) {
  const words = lookWords(v.before); const under = v.under?.name ?? '러프';
  const list: readonly [id: BaeLook, name: string, title: string, on: boolean][] = [
    ['fix', !canMark ? '그림' : review ? '검수' : '고치기', canMark ? '그림을 누르면 번호, 끌면 동그라미를 그려요' : '그림만 봐요', true],
    ['compare', '앞뒤 비교', words.compare, !!v.before],
    ['rough', `${under} 겹치기`, v.under ? `그림 위에 ${under}${eulReul(under)} 얹어 봐요` : noRough(v.far, '겹쳐 볼 러프가 없는 그림이에요'), !!v.under],
    ['diff', '달라진 곳', words.diff, words.canDiff],
  ];
  return (
    <div className="bae-seg bae-looks" role="group" aria-label="보는 법">
      {list.map(([id, name, title, on]) => <button key={id} type="button" className="bae-btn bae-btn-s" aria-pressed={look === id} disabled={!on} title={title} onClick={() => onLook(id)}>{name}</button>)}
    </div>
  );
}
