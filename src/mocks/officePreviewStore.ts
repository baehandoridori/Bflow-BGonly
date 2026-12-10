/**
 * 미리보기용 가짜 — 메인이 계정별 파일에 쓰는 사무실 배치(electron/officeLayoutStore.ts)를, 계정마다 브라우저 저장소의 값 하나로 흉내 낸다.
 * 같은 규칙을 지킨다: 저장하기 전에 모양을 검사하고, 읽을 때 모양이 틀리면 없는 것으로 본다(틀린 값은 옆 이름으로 옮겨 둔다).
 * 내 캐릭터 그림과 직접 그린 그림(office-art.<계정>.json)도 같은 방식으로 값 하나를 더 둔다.
 * 진짜 앱은 이 파일을 쓰지 않는다(브라우저 저장소에 배치를 두지 않는다).
 */
import { officeSavedArtProblem, parseOfficeSavedArt } from '../shared/officeArt.ts';
import type { OfficeSavedArt } from '../shared/officeArt.ts';
import { officeSavedLayoutProblem, parseOfficeSavedLayout } from '../shared/officeLayout.ts';
import type { OfficeSavedLayout } from '../shared/officeLayout.ts';

export const OFFICE_PREVIEW_KEY = 'bflow:preview:office-layout:';
export const OFFICE_ART_PREVIEW_KEY = 'bflow:preview:office-art:';

type PreviewStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const keyOf = (userId: string) => OFFICE_PREVIEW_KEY + encodeURIComponent(userId);

/** 저장해 둔 배치. 없거나 모양이 틀리면 null. */
export function readPreviewOfficeLayout(storage: PreviewStorage, userId: string): OfficeSavedLayout | null {
  const key = keyOf(userId), text = storage.getItem(key);
  if (text === null) return null;
  let saved: OfficeSavedLayout | null = null;
  try { saved = parseOfficeSavedLayout(JSON.parse(text)); } catch { /* 깨진 글 */ }
  if (saved) return saved;
  storage.setItem(`${key}.broken`, text);
  storage.removeItem(key);
  return null;
}

/** 배치를 저장한다. 모양이 틀리면 던지고 아무것도 쓰지 않는다. */
export function writePreviewOfficeLayout(storage: PreviewStorage, userId: string, value: unknown): void {
  const problem = officeSavedLayoutProblem(value);
  if (problem) throw new Error(problem);
  storage.setItem(keyOf(userId), JSON.stringify(parseOfficeSavedLayout(value)));
}

const artKeyOf = (userId: string) => OFFICE_ART_PREVIEW_KEY + encodeURIComponent(userId);

/** 저장해 둔 그림. 없거나 모양이 틀리면 null(틀린 값은 옆 이름으로 옮겨 둔다). */
export function readPreviewOfficeArt(storage: PreviewStorage, userId: string): OfficeSavedArt | null {
  const key = artKeyOf(userId), text = storage.getItem(key);
  if (text === null) return null;
  let saved: OfficeSavedArt | null = null;
  try { saved = parseOfficeSavedArt(JSON.parse(text)); } catch { /* 깨진 글 */ }
  if (saved) return saved;
  storage.setItem(`${key}.broken`, text);
  storage.removeItem(key);
  return null;
}

/** 그림을 저장한다. 모양이 틀리면 던지고 아무것도 쓰지 않는다. */
export function writePreviewOfficeArt(storage: PreviewStorage, userId: string, value: unknown): void {
  const problem = officeSavedArtProblem(value);
  if (problem) throw new Error(problem);
  storage.setItem(artKeyOf(userId), JSON.stringify(parseOfficeSavedArt(value)));
}
