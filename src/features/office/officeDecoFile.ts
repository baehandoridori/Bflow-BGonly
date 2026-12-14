/**
 * 배치를 이 PC 의 파일에서 읽고 쓰는 길 — 화면 → 메인 프로세스(electron/officeLayoutStore.ts). 계정은 메인의 세션이 정한다.
 * 파일에서 온 값은 남이 만든 데이터처럼 다시 검사한다. three·DOM·React 가 없다.
 */
import { OFFICE_SAVED_LAYOUT, parseOfficeSavedLayout } from '../../shared/officeLayout.ts';
import type { OfficeMyDesk, OfficeSavedLayout } from '../../shared/officeLayout.ts';
import { officeDefaultDeco, sanitizeOfficeDeco } from './domain/officeDeco.ts';
import type { OfficeDeco } from './domain/officeDeco.ts';
import { officeMyDeskSaved } from './domain/officeDeskTop.ts';

/** window.electronAPI 가운데 이 파일이 쓰는 둘. 예전 실행 파일에는 없을 수 있다. */
export interface OfficeLayoutBridge {
  officeLayoutGet?: () => Promise<unknown>;
  officeLayoutPut?: (saved: OfficeSavedLayout, as?: string) => Promise<void>;
}

export interface OfficeDecoLoaded {
  deco: OfficeDeco;
  /** 바꾼 것을 저장해도 되는지. 저장해 둔 파일을 읽지 못했을 때는 false — 못 읽은 파일을 처음 배치로 덮어쓰지 않는다. */
  writable: boolean;
  /** 저장해 둔 배치를 실제로 읽었고 모양도 맞았다. 파일이 없거나, 깨져서 옮겨졌거나, 읽지 못했으면 false(이 PC 에 꾸민 것이 없다 — 같이 있기가 본다). */
  stored: boolean;
  /** 사람에게 알릴 말. 없으면 ''. */
  note: string;
  /** 내 책상에 내가 해 둔 것(소품과 모니터 수 — 3차 3-5). 배치가 아니라 계정의 것이라 꾸미기의 되돌리기에 들지 않는다. 없으면 빠진다. */
  myDesk?: OfficeMyDesk;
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
  if (!bridge?.officeLayoutGet || !bridge.officeLayoutPut) return { deco: officeDefaultDeco(), writable: false, stored: false, note: OFFICE_DECO_NOTES.unavailable };
  let stored: unknown;
  try {
    stored = await bridge.officeLayoutGet();
  } catch {
    return { deco: officeDefaultDeco(), writable: false, stored: false, note: OFFICE_DECO_NOTES.unreadable };
  }
  const saved = stored === null || stored === undefined ? null : parseOfficeSavedLayout(stored);
  if (!saved) return { deco: officeDefaultDeco(), writable: true, stored: false, note: '' };
  const deco = sanitizeOfficeDeco({ layout: saved.layout, mySeat: saved.mySeat });
  return saved.myDesk ? { deco, writable: true, stored: true, note: '', myDesk: saved.myDesk } : { deco, writable: true, stored: true, note: '' };
}

/**
 * 파일에 적을 모양. 내 책상에 해 둔 것(mine)은 적을 것이 있을 때만 `myDesk` 칸으로 붙는다 — 아무것도 안 한 계정의 파일은
 * 예전과 한 글자도 다르지 않다. 배치를 저장할 때마다 함께 넘긴다(넘기지 않으면 파일에서 빠진다).
 */
export function officeDecoToSaved(deco: OfficeDeco, mine?: OfficeMyDesk | null): OfficeSavedLayout {
  const myDesk = mine ? officeMyDeskSaved(mine) : undefined;
  return myDesk ? { version: OFFICE_SAVED_LAYOUT.version, layout: deco.layout, mySeat: deco.mySeat, myDesk }
    : { version: OFFICE_SAVED_LAYOUT.version, layout: deco.layout, mySeat: deco.mySeat };
}

/**
 * 배치(와 내 책상에 해 둔 것)를 저장한다. 실패하면 던진다. as 는 이 값이 누구의 것인지다(계정 id) — 메인의 세션과 다르면 메인이 쓰지 않는다.
 * 주지 않으면 예전과 똑같이 부른다.
 */
export async function saveOfficeDeco(bridge: OfficeLayoutBridge | null | undefined, deco: OfficeDeco, mine?: OfficeMyDesk | null, as?: string): Promise<void> {
  if (!bridge?.officeLayoutPut) throw new Error(OFFICE_DECO_NOTES.unavailable);
  const saved = officeDecoToSaved(deco, mine);
  await (as === undefined ? bridge.officeLayoutPut(saved) : bridge.officeLayoutPut(saved, as));
}
