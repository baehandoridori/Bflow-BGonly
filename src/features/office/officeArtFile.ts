/**
 * 내 캐릭터 그림과 직접 그린 그림을 이 PC 의 파일에서 읽고 쓰는 길 — 화면 → 메인 프로세스(electron/officeLayoutStore.ts 의
 * 그림 저장소). 계정은 메인의 세션이 정한다. 파일에서 온 값은 남이 만든 데이터처럼 다시 검사한다. three·DOM·React 가 없다.
 */
import { officeArtShape, parseOfficeSavedArt } from '../../shared/officeArt.ts';
import type { OfficeSavedArt } from '../../shared/officeArt.ts';
import type { OfficeRoom } from '../../shared/officeLayout.ts';
import { emptyOfficeArtLibrary, officeArtLibraryFromSaved, officeArtLibraryToSaved } from './domain/officeArtStore.ts';
import type { OfficeArtLibrary } from './domain/officeArtStore.ts';
import type { OfficeDecoLoaded } from './officeDecoFile.ts';

/** window.electronAPI 가운데 이 파일이 쓰는 둘. 예전 실행 파일에는 없을 수 있다. */
export interface OfficeArtBridge {
  officeArtGet?: () => Promise<unknown>;
  officeArtPut?: (saved: OfficeSavedArt, as?: string) => Promise<void>;
}

export interface OfficeArtLoaded {
  library: OfficeArtLibrary;
  /** 고친 것을 저장해도 되는지. 저장해 둔 파일을 읽지 못했을 때는 false — 못 읽은 파일을 빈 목록으로 덮어쓰지 않는다. */
  writable: boolean;
  /** 저장해 둔 것을 확인했는지(파일이 없는 것도 확인한 것이다). 읽지 못했으면 false. */
  known: boolean;
  /** 사람에게 알릴 말. 없으면 ''. */
  note: string;
}

export const OFFICE_ART_NOTES = {
  unreadable: '저장해 둔 그림을 읽지 못해 기본 캐릭터로 열었어요. 지금 그리는 것은 저장되지 않아요.',
  unavailable: '이 실행에서는 그림을 저장할 수 없어요. 그린 것은 화면을 떠나면 사라져요.',
  saveFailed: '그림을 이 PC에 저장하지 못했어요. 한 번 더 고치면 다시 저장해 봐요.',
  propsHeld: '직접 그린 그림을 읽지 못해 그 그림으로 놓은 것을 감췄어요. 지금 바꾸는 배치는 저장되지 않아요.',
} as const;

/** 저장해 둔 그림을 읽는다. 없거나 모양이 틀리면 기본 캐릭터와 빈 목록. */
export async function loadOfficeArt(bridge: OfficeArtBridge | null | undefined): Promise<OfficeArtLoaded> {
  if (!bridge?.officeArtGet || !bridge.officeArtPut) return { library: emptyOfficeArtLibrary(), writable: false, known: false, note: OFFICE_ART_NOTES.unavailable };
  let stored: unknown;
  try {
    stored = await bridge.officeArtGet();
  } catch {
    return { library: emptyOfficeArtLibrary(), writable: false, known: false, note: OFFICE_ART_NOTES.unreadable };
  }
  const saved = stored === null || stored === undefined ? null : parseOfficeSavedArt(stored);
  return { library: saved ? officeArtLibraryFromSaved(saved) : emptyOfficeArtLibrary(), writable: true, known: true, note: '' };
}

/** 그림을 저장한다. 실패하면 던진다. as 는 배치의 것과 같다(officeDecoFile.ts 의 saveOfficeDeco). */
export async function saveOfficeArt(bridge: OfficeArtBridge | null | undefined, library: OfficeArtLibrary, as?: string): Promise<void> {
  if (!bridge?.officeArtPut) throw new Error(OFFICE_ART_NOTES.unavailable);
  const saved = officeArtLibraryToSaved(library);
  await (as === undefined ? bridge.officeArtPut(saved) : bridge.officeArtPut(saved, as));
}

/**
 * 읽어 온 배치를 읽어 온 그림에 맞춘다: 없는 그림으로 놓은 가구는 뺀다(그림을 지우면 놓아 둔 것도 사라진다 — 지우던 중에
 * 앱이 꺼졌을 때 남은 것). 고칠 것이 없으면 받은 값을 그대로 돌려준다.
 *
 * 그림 파일을 읽지 못한 날에는 뺀 채로 저장하면 안 된다(그림은 파일에 그대로 있다): 이번에는 감추기만 하고 배치 저장을 끈다.
 */
export function officeDecoWithArt(loaded: OfficeDecoLoaded, art: Pick<OfficeArtLoaded, 'library' | 'known'>): OfficeDecoLoaded {
  const have = new Set(art.library.arts.map((piece) => piece.id)), layout = loaded.deco.layout;
  const props = layout.props.filter((prop) => !officeArtShape(prop.kind) || have.has(prop.kind));
  // 없는 그림을 바닥 무늬로 깐 방은 나무 널로 돌린다 — 그림을 확인한 날에만. 읽지 못한 날에는 장면이 나무 널로 그리기만 하고
  // (officeFloorLook) 무늬는 그대로 둔다: 가구와 달리 무늬는 감출 것이 없어 배치 저장을 끌 까닭이 없다.
  const lost = (room: OfficeRoom) => room.pattern?.kind === 'art' && !have.has(room.pattern.art ?? '');
  const rooms = art.known && layout.rooms.some(lost)
    ? layout.rooms.map((room) => { if (!lost(room)) return room; const { pattern: _gone, ...rest } = room; return rest; })
    : layout.rooms;
  if (props.length === layout.props.length && rooms === layout.rooms) return loaded;
  const deco = { ...loaded.deco, layout: { ...layout, props, rooms } };
  if (props.length === layout.props.length) return { ...loaded, deco };
  // 배치 저장을 끄는 날에도 그 밖에 읽은 것(내 책상에 해 둔 것)은 그대로 들고 간다 — 화면에는 보여야 한다.
  return art.known ? { ...loaded, deco } : { ...loaded, deco, writable: false, note: loaded.note || OFFICE_ART_NOTES.propsHeld };
}
