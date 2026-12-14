/**
 * '어느 사무실을 쓸까요?' — 이 PC 의 사무실과 함께 보는 사무실이 서로 다르고, 어느 쪽이 새것인지 알 수 없을 때만 주인에게 뜬다
 * (domain/officeSceneSync.ts 의 decideOfficeScene 이 'ask' 인 때). 고르기 전에는 어느 쪽도 바뀌지 않는다.
 *
 * - 단추는 셋이다: 이 PC 것으로 · 함께 보는 것으로 · 나중에. 닫기 단추는 없다. 두 쪽은 같은 모양이다(권하는 쪽이 없다).
 * - Esc 는 '나중에'와 같다: 아무것도 바꾸지 않고, 다음에 사무실을 열 때 다시 묻는다. 바깥을 눌러서는 닫히지 않는다.
 * - 열릴 때 포커스는 창 자체에 둔다 — 무대에서 누르던 Enter · Space 가 한쪽을 고르지 않게. 포커스의 나머지 규칙(Tab 이 안에서 돈다,
 *   닫으면 열기 전의 자리로)은 보드 패널과 같다(ui/OfficeBoardPanel.tsx).
 * - 꾸미는 동안에는 부르는 쪽이 띄우지 않는다.
 */
import { useEffect, useId, useRef } from 'react';
import type { OfficeSceneAsk } from '../domain/officeSceneSync';
import { keepTabInside, useOfficeFocusHold } from './OfficeBoardPanel';
import { officeSavedAtText } from './OfficeTogetherPanel';

/** 한 쪽의 설명: '가구 73 · 12월 14일 15:20에 고침'. 때를 모르면 가구의 수만. 두 쪽이 같은 분이면(seconds) 초까지 적어 어느 쪽이 나중인지 보이게 한다. */
export function officeWhichDetail(side: OfficeSceneAsk['here'], done: '고침' | '저장', seconds = false): string {
  const at = officeSavedAtText(side.savedAt, seconds);
  return `가구 ${side.props}${at && ` · ${at}에 ${done}`}`;
}

export function OfficeWhichDialog({ ask, note = '', onChoose }: {
  ask: OfficeSceneAsk;
  /** 고른 것이 되지 않았을 때의 까닭(연결이 끊김 · 남겨 두지 못함). 창은 그대로 떠 있으므로 그 안에 보여 준다. */
  note?: string;
  onChoose: (which: 'here' | 'there' | 'later') => void;
}) {
  const id = useId(), ref = useRef<HTMLDivElement>(null), choose = useRef(onChoose);
  choose.current = onChoose;
  useOfficeFocusHold(ref);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Tab') { keepTabInside(event, ref.current); return; }
      if (event.key !== 'Escape' || event.repeat) return;
      event.preventDefault();
      choose.current('later');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const sameMinute = officeSavedAtText(ask.here.savedAt) === officeSavedAtText(ask.there.savedAt);
  const sides = [
    { which: 'here', name: '이 PC 것으로', detail: officeWhichDetail(ask.here, '고침', sameMinute) },
    { which: 'there', name: '함께 보는 것으로', detail: officeWhichDetail(ask.there, '저장', sameMinute) },
  ] as const;
  return (
    <div className="office-over">
      <div ref={ref} className="office-panel office-panel--small office-which" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`} data-office-keys="" tabIndex={-1}>
        <h2 id={`${id}-title`}>어느 사무실을 쓸까요?</h2>
        <p id={`${id}-text`}>이 PC의 사무실과 함께 보는 사무실이 서로 달라요. 고르지 않은 쪽은 이 PC에 따로 남겨 둬요.</p>
        {note && <p className="office-which-note" role="alert">{note}</p>}
        {sides.map(({ which, name, detail }) => (
          <button key={which} type="button" className="office-which-side" aria-label={`${name} · ${detail}`} onClick={() => onChoose(which)}>
            <b>{name}</b>
            <span>{detail}</span>
          </button>
        ))}
        <button type="button" className="office-deco-btn office-which-later" onClick={() => onChoose('later')}>나중에</button>
      </div>
    </div>
  );
}
