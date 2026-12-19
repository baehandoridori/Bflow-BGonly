import type { LabModeEntry } from '../labModeEntry.ts';
import { SeekHud } from './SeekHud.tsx';
import { createSeekMode } from './seekMode.ts';

export const seekEntry: LabModeEntry = {
  id: 'seek',
  label: '불 끄고 숨바꼭질',
  blurb: '동료들이 사무실 물건으로 변해 숨었어요. 손전등을 비춰 사람 모양 그림자를 찾으세요.',
  create: createSeekMode,
  Hud: SeekHud,
};
