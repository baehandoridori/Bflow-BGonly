/**
 * 책상 위 물건 들기 · 던지기를 화면의 값에 맞춘다 — 맞추기의 목록(state.loose)을 무대에 주고, 내가 놓은 자리를 서버에 적는다.
 * 셈은 domain/officeThings.ts, 무대의 일은 render/OfficeStage.ts 의 '책상 위 물건' 묶음이 한다. OfficeView 가 한 번 부른다.
 *
 * stageOptions 와 attach 는 늘 같은 참조라야 한다(달라지면 무대를 다시 세운다 — 본은 useOfficeLive.tsx).
 */
import type { OfficeAccess } from '@/shared/officeTogether';
import type { OfficeSceneSync, OfficeSceneSyncState } from './domain/officeSceneSync';
import type { OfficeDeskThing } from './domain/officeSpot';
import type { OfficeStage, OfficeStageOptions } from './render/OfficeStage';

export interface OfficeThingsHook {
  /** 늘 같은 참조. */
  stageOptions: Pick<OfficeStageOptions, 'onLoose' | 'onThings'>;
  /** 늘 같은 참조. 무대를 세운 바로 뒤와 치우기 바로 앞에 부른다. */
  attach(stage: OfficeStage | null): void;
  /** 들고 던질 수 있다(서버에 자리가 있고, 저장해도 되는 앱이다). */
  on: boolean;
  /** 그 사람 책상의 물건들(나가 있는 것도 든다). */
  onDesk(person: string): readonly OfficeDeskThing[];
  /** 열린 창을 닫고 그 물건을 집는다. */
  grab(id: string): void;
  /** 밖에 나가 있는 내 물건을 제자리로 부른다. */
  callBack(id: string): void;
}

export interface OfficeThingsInput {
  access: OfficeAccess | null;
  sync: OfficeSceneSync | null;
  /** 맞추기의 지금 상태. 아직 없으면 null. */
  state: OfficeSceneSyncState | null;
  /** 열려 있는 창이나 패널을 닫고 포커스를 무대로. */
  close(): void;
  /** 아래 안내 줄의 한 줄 알림. */
  say(text: string): void;
}

const OFF: OfficeThingsHook = {
  stageOptions: {}, attach: () => undefined, on: false, onDesk: () => [], grab: () => undefined, callBack: () => undefined,
};

export function useOfficeThings(_input: OfficeThingsInput): OfficeThingsHook {
  return OFF;   // 조각 ③
}
