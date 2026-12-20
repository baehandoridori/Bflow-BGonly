/**
 * '같이 있기' 패널 맨 아래의 '시험용 인물' 묶음(한솔만 본다) — 혼자 있을 때 장난을 시험하려고 가짜 사람을 0~3명 부르고, 이것저것 시켜 본다.
 * 하는 일은 모두 domain/officeDummies.ts 에 있다. 겉모습은 다른 묶음과 같은 부품이고 새 규칙이 없다(office.css 의 .office-deco …).
 * 단추를 마우스로 누르면 포커스가 무대로 돌아간다(useOfficeSettle) — 부르고 바로 걸어가 F 를 누를 수 있게.
 */
import { useId, useSyncExternalStore } from 'react';
import { OFFICE_DUMMY } from '../domain/officeDummies';
import type { OfficeDummies, OfficeDummyAct } from '../domain/officeDummies';
import { useOfficeSettle } from './OfficeDecoBits';
import { DecoActions, DecoGroup, DecoHelp, DecoRow, DecoSteps } from './OfficeDecoKit';

const ROAM = [{ value: 1, name: '켬' }, { value: 0, name: '끔' }] as const;
const ACTS: ReadonlyArray<{ act: OfficeDummyAct; name: string }> = [
  { act: 'hi', name: '인사하기' }, { act: 'hand', name: '손잡기' }, { act: 'throw', name: '나를 들어 던지기' },
  { act: 'fart', name: '방구' }, { act: 'smoke', name: '담배' }, { act: 'lighter', name: '라이터' }, { act: 'say', name: '말하기' },
];

export function OfficeDummyBox({ dummies }: { dummies: OfficeDummies }) {
  const id = useId(), settle = useOfficeSettle();
  const { count, roam, note } = useSyncExternalStore(dummies.subscribe, dummies.getState, dummies.getState);
  return (
    <DecoGroup id={`${id}-dummy`} title="시험용 인물">
      <DecoHelp>{count === 0
        ? <>혼자 있을 때 <kbd>+</kbd>를 눌러 시험용 인물을 최대 {OFFICE_DUMMY.most}명까지 불러 보세요.</>
        : <>아래 행동을 누르면 가까이 있는 시험용 인물이 해요. <kbd>−</kbd>로 한 명씩 돌려보내세요.</>}</DecoHelp>
      <DecoRow label="사람 수" labelId={`${id}-count`}>
        <div className="office-deco-row" role="group" aria-labelledby={`${id}-count`}>
          <button type="button" className="office-deco-btn" title="시험용 인물 한 명 돌려보내기" aria-label="한 명 보내기" aria-disabled={count <= 0} onClick={(event) => { dummies.setCount(count - 1); settle(event); }}>−</button>
          <span role="status">{count}명</span>
          <button type="button" className="office-deco-btn" data-office-dummy-add="" title="시험용 인물 한 명 부르기" aria-label="한 명 부르기" aria-disabled={count >= OFFICE_DUMMY.most} onClick={(event) => { dummies.setCount(count + 1); settle(event); }}>+</button>
        </div>
      </DecoRow>
      <DecoRow label="자동으로 걷기" labelId={`${id}-roam`}>
        <DecoSteps labelledBy={`${id}-roam`} options={ROAM} value={roam ? 1 : 0} onPick={(value) => dummies.setRoam(value === 1)} />
      </DecoRow>
      {count > 0 && (
        <DecoActions label="시켜 보기">
          {ACTS.map(({ act, name }) => <button key={act} type="button" className="office-deco-btn" onClick={(event) => { dummies.order(act); settle(event); }}>{name}</button>)}
        </DecoActions>
      )}
      {note && <p className="office-deco-note" role="status">{note}</p>}
      <DecoHelp>내 화면에만 보여요. 다른 분들에게는 보이지 않아요.</DecoHelp>
    </DecoGroup>
  );
}
