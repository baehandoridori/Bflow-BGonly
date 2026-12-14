/**
 * 책상 하나의 창(모니터 낙서 · 쪽지 · 책상 위 물건)을 화면의 값에 맞춘다 — 맞추기의 낙서와 쪽지를 무대에 주고(OfficeStage.setSpots), 창과
 * '내 책상' 단추의 수, 내 책상 패널의 한 줄을 그린다. OfficeView 가 한 번 부른다.
 *
 * stageOptions 와 attach 는 늘 같은 참조라야 한다(달라지면 무대를 다시 세운다 — 본은 useOfficeLive.tsx).
 */
import type { ReactNode } from 'react';
import type { OfficeAccess } from '@/shared/officeTogether';
import type { OfficeSceneSync, OfficeSceneSyncState } from './domain/officeSceneSync';
import type { OfficeStage, OfficeStageOptions } from './render/OfficeStage';
import type { OfficeThingsHook } from './useOfficeThings';

export interface OfficeSpotHook {
  /** 늘 같은 참조. */
  stageOptions: Pick<OfficeStageOptions, 'onOpenSpot'>;
  /** 늘 같은 참조. 무대를 세운 바로 뒤와 치우기 바로 앞에 부른다. */
  attach(stage: OfficeStage | null): void;
  /** 책상 하나의 창(ui/OfficeBoardPanel.tsx 의 OfficeBoardPanel 로 짓는다). person 이 null 이면 null. */
  panel: ReactNode;
  /** '내 책상' 단추에 붙는 못 본 쪽지의 수. 없으면 null. */
  badge: ReactNode;
  /** 내 책상 패널 맨 위의 한 줄('낙서 · 쪽지 2장 [보기]'). 아무것도 없으면 null. */
  deskLine: ReactNode;
}

export interface OfficeSpotInput {
  access: OfficeAccess | null;
  me: { id: string; name: string };
  users: readonly { id: string; name: string }[];
  sync: OfficeSceneSync | null;
  /** 맞추기의 지금 상태. 아직 없으면 null. */
  state: OfficeSceneSyncState | null;
  things: OfficeThingsHook;
  /** 열려 있는 창의 주인. 닫혀 있으면 null. */
  person: string | null;
  /** 그 사람의 책상 창을 연다(열려 있던 옆 패널은 닫힌다) · 닫는다 · 닫고 내 책상 패널을 연다. 셋 다 늘 같은 참조다. */
  open(person: string): void;
  close(): void;
  openMyDesk(): void;
  /** 움직임 '최소'. */
  reduce: boolean;
  /** 아래 안내 줄의 한 줄 알림. */
  say(text: string): void;
  /** 개인 설정이 읽혔는지 · 그때 파일이 있었는지(officePrefsWrite 의 existed. 처음 쓴 뒤에는 참으로 바꿔 둔다) · 마지막으로 본 쪽지의 때. */
  prefsReady: boolean;
  prefsExisted: { current: boolean };
  seen: string | null;
}

const OFF: OfficeSpotHook = { stageOptions: {}, attach: () => undefined, panel: null, badge: null, deskLine: null };

export function useOfficeSpot(_input: OfficeSpotInput): OfficeSpotHook {
  return OFF;   // 조각 ②
}
