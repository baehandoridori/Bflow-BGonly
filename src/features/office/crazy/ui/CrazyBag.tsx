/** 내 아이템(설계 §7.3). 몸에 밴 셋은 숫자와 눈금으로, 가진 것은 또렷한 그림으로, 없는 것은 흐린 그림으로 자리를 지킨다. 둘이 하면 좁게 두 개가 선다. */
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { CrazyMine, CrazySpell } from '../crazyHud';
import { CRAZY_CURSES, CRAZY_ITEMS } from '../crazyItems';
import type { CrazyKeyNames } from '../crazyKeys';
import type { CrazyArtKey } from '../render/crazyArt';
import { CRAZY_FIXED } from '../rules/tune';
import { CURSE, ITEM } from '../rules/types';
import type { CrazyKit } from '../rules/types';
import { KeyCap } from './CrazyParts';
import { CrazyIcon } from './CrazyPixels';

const SPELLS: Readonly<Record<CrazySpell['kind'], { art: CrazyArtKey; name: string; about: string; bad?: true }>> = {
  sande: { art: 'sande', name: '산데비스탄', about: '남들만 느려요' },
  slow: { art: 'sande', name: '느려짐', about: '누가 산데비스탄을 켰어요', bad: true },
  cola: { art: 'cola', name: '콜라', about: '엄청 빨라요' },
  hush: { art: 'hush', name: '소리 없는 풍선', about: '남에게는 안 보여요' },
  turn: { art: 'egg', name: CRAZY_CURSES[CURSE.turn].short, about: CRAZY_CURSES[CURSE.turn].about, bad: true },
  leak: { art: 'egg', name: CRAZY_CURSES[CURSE.leak].short, about: CRAZY_CURSES[CURSE.leak].about, bad: true },
  clog: { art: 'egg', name: CRAZY_CURSES[CURSE.clog].short, about: CRAZY_CURSES[CURSE.clog].about, bad: true },
};
/** 비상용 칸에 남아 있는 것. more 는 넓은 칸(혼자 할 때)에만 이어 적는다. */
const SPARES: Readonly<Partial<Record<CrazyKit, { art: CrazyArtKey; name: string; more?: string; title(key: string): string }>>> = {
  spray: { art: 'spray', name: '방향제', title: (key) => `갇혔을 때 ${key} 를 눌러요` },
  mask: { art: 'mask', name: '마스크', more: ', 저절로 써요', title: () => '처음 닿은 방귀를 저절로 막아요. 쓰고 있는 동안은 숨이 차서 조금 느려요' },
  sande: { art: 'sande', name: '산데비스탄', title: (key) => `${key} 를 누르면 3초 동안 남들만 느려져요` },
};

/** 값이 늘어날 때마다 그림이 한 번 통 튄다. */
function Art({ name, value }: { name: CrazyArtKey; value: number }) {
  const before = useRef(value), [pops, setPops] = useState(0);
  useEffect(() => { if (value > before.current) setPops((n) => n + 1); before.current = value; }, [value]);
  return <span key={pops} className="cz-art" data-pop={pops > 0 || undefined}><CrazyIcon name={name} /></span>;
}

export function CrazyBag({ one, keys, name, color }: { one: CrazyMine; keys: CrazyKeyNames; name: string | null; color: string }) {
  const { state, reach, cap, slippers, boot, glove, hand, next, lock, kit, ready, ride, spells } = one, { maxReach, maxCap, maxSlippers, maxHand } = CRAZY_FIXED;
  const powers = [
    { art: 'beaker', label: '길이', value: reach, most: maxReach, title: `방귀 줄기가 ${reach}칸 뻗어요` },
    { art: 'potato', label: '풍선', value: cap, most: maxCap, title: `풍선을 한꺼번에 ${cap}개까지 놓아요` },
    { art: 'slipper', label: '속도', value: slippers, most: maxSlippers, title: `슬리퍼 ${slippers}개만큼 빨라요` },
  ] as const;
  const gears = [
    { art: 'boot', label: '안전화', on: boot, title: '풍선에 대고 걸으면 뻥 차요' },
    { art: 'glove', label: '장갑', on: glove, title: `내 풍선 위에서 ${keys.drop} 를 한 번 더 누르면 던져요` },
    { art: ride === 2 ? 'pirate' : 'mh', label: ride === 2 ? '해적' : ride ? '명훈카와' : '탈것', on: ride > 0, title: '타고 있으면 방귀에 한 번 맞아도 살아요' },
  ] as const;
  const spare = SPARES[kit], waiting = lock > 0 && hand.includes(ITEM.poop);
  return (
    <section className="cz-plate cz-bag" data-small={name !== null || undefined} data-state={state} aria-label={name === null ? '내 아이템' : `${name}의 아이템`} style={{ '--who': color } as CSSProperties}>
      <h3>{name ?? '내 아이템'}</h3>
      <ul className="cz-powers">
        {powers.map(({ art, label, value, most, title }) => (
          <li key={art} title={title} data-off={value === 0 || undefined}>
            <Art name={art} value={value} /><span>{label}</span><b>{value >= most ? '최대' : value}</b>
            <i style={{ '--n': value / most, '--m': most } as CSSProperties} aria-hidden="true" />
          </li>
        ))}
      </ul>
      <ul className="cz-gears">
        {gears.map(({ art, label, on, title }) => <li key={label} title={on ? title : `${label} 없음`} data-off={!on || undefined}><Art name={art} value={Number(on)} /><small>{label}</small></li>)}
      </ul>
      <div className="cz-hand" title="앞의 것부터 써요">
        <KeyCap name={keys.toss} />
        <ol>
          {Array.from({ length: maxHand }, (_, i) => {
            const item = hand[i], info = item === undefined ? null : CRAZY_ITEMS.get(item)!;
            return <li key={i} data-next={(state === 'on' && i === next) || undefined} data-off={(item === ITEM.poop && lock > 0) || undefined} title={info?.name}>{info && <Art name={info.art} value={1} />}</li>;
          })}
        </ol>
        <small>{waiting ? `응가는 ${lock}초 뒤` : next >= 0 ? CRAZY_ITEMS.get(hand[next])!.name : '빈손'}</small>
      </div>
      <div className="cz-hand" title={spare?.title(keys.use) ?? '비상용이 없어요'}>
        <KeyCap name={keys.use} />
        <ol><li data-next={ready || undefined}>{spare && <Art name={spare.art} value={1} />}</li></ol>
        <small>{spare ? spare.name + (name === null && spare.more || '') : '비상용 없음'}</small>
      </div>
      {spells.length > 0 && (
        <ul className="cz-spells">
          {spells.map(({ kind, left }) => <li key={kind} data-bad={SPELLS[kind].bad} title={SPELLS[kind].about}><CrazyIcon name={SPELLS[kind].art} /><span>{SPELLS[kind].name}</span><b>{left}{kind === 'hush' ? '개' : '초'}</b></li>)}
        </ul>
      )}
    </section>
  );
}
