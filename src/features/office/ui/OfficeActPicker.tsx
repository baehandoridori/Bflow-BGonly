/**
 * 동작 탭에서 무엇을 그릴지 고르는 자리(목록은 domain/officeActs.ts 하나에서 나온다).
 *
 * 행동이 스무 개가 넘으므로 묶음 줄 하나와, 펼친 묶음의 행동만 보인다. 펼친 묶음은 따로 기억하지 않는다 — 보고 있는 행동이 든 묶음이다.
 * 묶음을 누르면 그 묶음에서 마지막으로 보던 행동으로 간다(처음이면 첫 행동). 토막이 여럿인 행동(앉아 있기 · 담배)은 한 줄 더 나온다.
 * 그린 것에는 점: 켜 두었으면 꽉 찬 점, 꺼 두었으면 빈 점.
 */
import { officeAnimation as anim } from '../domain/officeAnimation';
import type { OfficeAnimationSlot } from '../domain/officeAnimation';
import { OFFICE_ACT_GROUPS, OFFICE_CLIPS, officeActInfo, officeClipsOf, officeMainClip, officePartsOf } from '../domain/officeActs';
import type { OfficeActId } from '../domain/officeActs';

/** 묶음마다 마지막으로 보던 행동(이 실행 동안). */
const seen = new Map<string, OfficeActId>();
type Dot = 'on' | 'off' | undefined;

export function OfficeActPicker({ slot, slots, onOpen }: { slot: number; slots: readonly OfficeAnimationSlot[]; onOpen(index: number): void }) {
  const { act } = OFFICE_CLIPS[slot], group = OFFICE_ACT_GROUPS.find((one) => one.acts.some((info) => info.act === act))!, parts = officePartsOf(act);
  const dot = (indexes: readonly number[]): Dot => (!indexes.some((index) => anim.drawn(index)) ? undefined : slots[indexes[0]].enabled ? 'on' : 'off');
  const dots = new Map(OFFICE_ACT_GROUPS.flatMap(({ acts }) => acts.map((one) => [one.act, dot(officeClipsOf(one.act))] as const)));
  const groupDot = (acts: readonly { act: OfficeActId }[]): Dot => (['on', 'off'] as const).find((want) => acts.some((one) => dots.get(one.act) === want));
  seen.set(group.name, act);
  return (
    <div className="office-act-picker">
      <div className="office-deco-steps office-act-groups" role="group" aria-label="행동의 묶음">
        {OFFICE_ACT_GROUPS.map(({ name, acts }) => (
          <button key={name} type="button" className="office-deco-step" aria-pressed={name === group.name} data-dot={groupDot(acts)}
            onClick={() => { if (name !== group.name) onOpen(officeMainClip(seen.get(name) ?? acts[0].act)); }}>{name}</button>
        ))}
      </div>
      <div className="office-act-list" role="group" aria-label={group.name + ' 묶음의 행동'}>
        {group.acts.map((one) => (
          <button key={one.act} type="button" aria-pressed={one.act === act} data-dot={dots.get(one.act)}
            title={(slots[officeMainClip(one.act)].enabled ? '' : '켜면 ') + one.when + (one.key ? ' ' + one.key : '')} onClick={() => onOpen(officeMainClip(one.act))}>{one.name}</button>
        ))}
      </div>
      {parts.length > 0 && (
        <div className="office-deco-steps office-act-parts" role="group" aria-label={officeActInfo(act).name + '의 토막'}>
          {parts.map(({ index, name }) => (
            <button key={index} type="button" className="office-deco-step" aria-pressed={slot === index} data-dot={dot([index])} onClick={() => onOpen(index)}>{name}</button>
          ))}
        </div>
      )}
    </div>
  );
}
