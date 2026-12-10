/**
 * 배치를 이 PC 의 파일에서 읽고 쓰는 길 — 화면 → 메인 프로세스(electron/officeLayoutStore.ts). 계정은 메인의 세션이 정한다.
 * 파일에서 온 값은 남이 만든 데이터처럼 다시 검사한다. three·DOM·React 가 없다.
 */
import { OFFICE_SAVED_LAYOUT, parseOfficeSavedLayout } from '../../shared/officeLayout.ts';
import type { OfficeSavedLayout } from '../../shared/officeLayout.ts';
import { officeDefaultDeco, sanitizeOfficeDeco } from './domain/officeDeco.ts';
import type { OfficeDeco } from './domain/officeDeco.ts';

/** window.electronAPI 가운데 이 파일이 쓰는 둘. 예전 실행 파일에는 없을 수 있다. */
export interface OfficeLayoutBridge {
  officeLayoutGet?: () => Promise<unknown>;
  officeLayoutPut?: (saved: OfficeSavedLayout) => Promise<void>;
}

export interface OfficeDecoLoaded {
  deco: OfficeDeco;
  /** 바꾼 것을 저장해도 되는지. 저장해 둔 파일을 읽지 못했을 때는 false — 못 읽은 파일을 처음 배치로 덮어쓰지 않는다. */
  writable: boolean;
  /** 사람에게 알릴 말. 없으면 ''. */
  note: string;
}

export const OFFICE_DECO_NOTES = {
  unreadable: '저장해 둔 배치를 읽지 못해 처음 배치로 열었어요. 지금 바꾸는 것은 저장되지 않아요.',
  unavailable: '이 실행에서는 배치를 저장할 수 없어요. 바꾼 것은 화면을 떠나면 사라져요.',
  saveFailed: '이 PC에 저장하지 못했어요. 한 번 더 바꾸면 다시 저장해 봐요.',
} as const;

/**
 * 저장해 둔 배치를 읽는다. 없거나 모양이 틀리면 코드에 든 처음 배치. 바닥 밖의 가구는 뺀다. 모르는 가구 종류는
 * 그리지 않을 뿐 목록에 남겨 둔다(sanitizeOfficeDeco).
 */
export async function loadOfficeDeco(bridge: OfficeLayoutBridge | null | undefined): Promise<OfficeDecoLoaded> {
  if (!bridge?.officeLayoutGet || !bridge.officeLayoutPut) return { deco: officeDefaultDeco(), writable: false, note: OFFICE_DECO_NOTES.unavailable };
  let stored: unknown;
  try {
    stored = await bridge.officeLayoutGet();
  } catch {
    return { deco: officeDefaultDeco(), writable: false, note: OFFICE_DECO_NOTES.unreadable };
  }
  const saved = stored === null || stored === undefined ? null : parseOfficeSavedLayout(stored);
  if (!saved) return { deco: officeDefaultDeco(), writable: true, note: '' };
  return { deco: sanitizeOfficeDeco({ layout: saved.layout, mySeat: saved.mySeat }), writable: true, note: '' };
}

export function officeDecoToSaved(deco: OfficeDeco): OfficeSavedLayout {
  return { version: OFFICE_SAVED_LAYOUT.version, layout: deco.layout, mySeat: deco.mySeat };
}

/** 배치를 저장한다. 실패하면 던진다. */
export async function saveOfficeDeco(bridge: OfficeLayoutBridge | null | undefined, deco: OfficeDeco): Promise<void> {
  if (!bridge?.officeLayoutPut) throw new Error(OFFICE_DECO_NOTES.unavailable);
  await bridge.officeLayoutPut(officeDecoToSaved(deco));
}
