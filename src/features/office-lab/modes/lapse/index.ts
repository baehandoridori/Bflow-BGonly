import type { LabModeEntry } from '../labModeEntry.ts';
import { LapseHud } from './LapseHud.tsx';
import { createLapseMode } from './lapseMode.ts';

export const lapseEntry: LabModeEntry = {
  id: 'lapse',
  label: '오늘의 하루',
  blurb: '첫 출근부터 마지막 퇴근까지, 사무실의 하루를 빨리 감기로 봐요',
  create: createLapseMode,
  Hud: LapseHud,
};
