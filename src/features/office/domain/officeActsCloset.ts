/**
 * 액팅의 벌과 옷장의 옷을 잇는다: 벌의 이름, 쓰는 옷이 없는 벌, 다른 옷에서 가져올 수 있는 벌. 순수 함수만 있다(옷장을 읽는 것은 부른 쪽).
 * 옷장의 형식은 바꾸지 않으므로 옷은 그림의 표식(domain/officeActsDoc.ts 의 officeArtMark)으로 알아본다.
 */
import type { OfficeSavedAvatar } from '../../../shared/officeArt.ts';
import { OFFICE_SAVED_ART } from '../../../shared/officeArt.ts';
import { officeArtMark } from './officeActsDoc.ts';
import type { OfficeOutfitInfo } from './officeActsBook.ts';
import { officeArtLibraryFromSaved } from './officeArtStore.ts';
import { officeClosetRead } from './officeKitMerge.ts';
import { officeDefaultArt } from './officeSprite.ts';

/** 옷장의 옷 하나: 이름과 그림의 표식. auto: 저절로 보관한 것. */
export interface OfficeClosetMark { name: string; mark: string; auto: boolean }
export const officeClosetKey = (userId: string) => 'bflow:baeside:wardrobe:v1:' + userId;

const markOf = (avatar: OfficeSavedAvatar): string | null => {
  const art = officeArtLibraryFromSaved({ version: OFFICE_SAVED_ART.version, avatar, arts: [], colors: [] }).avatar;
  return art ? officeArtMark(art) : null;
};
/** 옷장의 옷들과, 언제든 입을 수 있는 기본 캐릭터. 옷장을 읽지 못하면 null — 그때는 쓰는 옷이 없다고 하지 않는다. */
export function officeClosetMarks(raw: string | null): OfficeClosetMark[] | null {
  const base = { name: '기본 캐릭터', mark: officeArtMark(officeDefaultArt()), auto: false };
  if (raw === null) return [base];
  try {
    return [base, ...officeClosetRead(raw).flatMap(({ name, avatar, auto }) => { const mark = markOf(avatar); return mark ? [{ name, mark, auto: !!auto }] : []; })];
  } catch {
    return null;
  }
}

/** 이 벌의 이름: 이 벌을 쓰는 옷의 이름(내가 붙인 이름 먼저), 없으면 적어 둔 이름. */
export function officeOutfitName(outfit: Pick<OfficeOutfitInfo, 'marks' | 'name'>, closet: readonly OfficeClosetMark[]): string {
  const worn = closet.filter((one) => outfit.marks.includes(one.mark));
  return (worn.find((one) => !one.auto) ?? worn[0])?.name || outfit.name || '이름 없는 옷';
}

/** 그린 것이 있는데 옷장에 그 옷이 없는 벌(지금 입은 벌은 빼고). 저절로 지우지 않는다. */
export function officeLooseOutfits(outfits: readonly OfficeOutfitInfo[], wearing: string, closet: readonly OfficeClosetMark[] | null): OfficeOutfitInfo[] {
  if (!closet) return [];
  const marks = new Set(closet.map((one) => one.mark));
  return outfits.filter((one) => one.id !== wearing && one.drawn.length > 0 && !one.marks.some((mark) => marks.has(mark)));
}

/** 동작을 가져올 수 있는 다른 벌(그린 것이 있는 것만, 나중에 고친 것부터). */
export function officeOtherOutfits(outfits: readonly OfficeOutfitInfo[], wearing: string): OfficeOutfitInfo[] {
  return outfits.filter((one) => one.id !== wearing && one.drawn.length > 0).sort((a, b) => (a.at ?? '') < (b.at ?? '') ? 1 : -1);
}
