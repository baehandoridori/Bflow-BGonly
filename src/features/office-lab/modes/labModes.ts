/** 실험실의 놀이 목록(탭 순서). 놀이마다 자기 폴더의 index.ts 가 등록 정보를 낸다. */
import type { LabModeFactory, LabModeId } from '../stage/labTypes.ts';
import type { LabModeEntry } from './labModeEntry.ts';
import { catEntry } from './cat/index.ts';
import { fireEntry } from './fire/index.ts';
import { lapseEntry } from './lapse/index.ts';
import { lightEntry } from './light/index.ts';
import { planeEntry } from './plane/index.ts';
import { seekEntry } from './seek/index.ts';

export const LAB_MODES: readonly LabModeEntry[] = [lightEntry, seekEntry, fireEntry, catEntry, planeEntry, lapseEntry];

export const LAB_MODE_FACTORIES = Object.fromEntries(LAB_MODES.map((entry) => [entry.id, entry.create])) as Record<LabModeId, LabModeFactory>;
