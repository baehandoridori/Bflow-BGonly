/**
 * 표정과 쓰는 것(모자 · 후드 · 안경)의 보관 글 — 옷과 상관없이 한 사람에 하나이고, 액팅의 조각 `wear` 로 이 PC 의 파일 · 계정 · 동료에게 간다.
 *
 *   { v: 1, at, faces: [{ id, name, art: { D, L, R } }], gears: [{ id, name, on: { D, U, L, R }, off: { … } }], blink?: { face, on } }
 *
 * - 그림 한 장은 [묶은 글, x, y]다. 묶은 글은 64×64 넓은 그림(머리 위로 솟는 모자가 있다)이고, x · y 는 그릴 때의 머리 상자 윗변 가운데
 *   (몸 32×48 의 자리 — domain/officeHead.ts). 다른 옷에서는 그 옷의 머리에 이 점을 맞춰 옮겨 그린다.
 * - 표정은 뒷모습에 없고, 안 그린 방향은 표정 없이 둔다. off 는 벗었을 때 보이는 그림(등 뒤로 젖혀진 후드)이고 없어도 된다.
 * - 모르는 칸은 읽은 그대로 들고 있다가 다시 적는다. v 가 더 크면 더 새 앱의 것이라 건드리지 않는다.
 *
 * 지금 무엇을 짓고 쓰고 있는지는 여기 없다: 작은 조각 look 에 적는다(src/shared/officeActs.ts). 상태의 글자는 '+id'(쓰기) · '-id'(벗기)이고,
 * 적혀 있지 않은 것은 빼 둔 것이다(벗었을 때 그림도 보이지 않는다).
 */
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import { isOfficeWearId } from '../../../shared/officeActs.ts';
import { packOfficePixels, unpackOfficePixels } from './officeAnimationCodec.ts';
import type { OfficePixels } from './officePixels.ts';
import { OFFICE_FACINGS } from './officeSprite.ts';
import { OFFICE_WIDE } from './officeWide.ts';

export const OFFICE_FACES_MAX = 12, OFFICE_GEARS_MAX = 4, OFFICE_WEAR_NAME_MAX = 12;
type Bag = Record<string, unknown>;
/** x · y: 그릴 때의 머리 상자 윗변 가운데. */
export interface OfficeWearPicture { pixels: OfficePixels; x: number; y: number }
export type OfficeWearArt = Partial<Record<OfficeFacing, OfficeWearPicture>>;
/** rest: 이 버전이 모르는 칸. */
export interface OfficeFace { id: string; name: string; art: OfficeWearArt; rest: Bag }
export interface OfficeGear { id: string; name: string; on: OfficeWearArt; off: OfficeWearArt; rest: Bag }
export interface OfficeWearDoc {
  at: string | null;
  faces: readonly OfficeFace[]; gears: readonly OfficeGear[];
  /** 가끔 저절로 깜빡일 때 쓰는 표정과, 켜 두었는가. */
  blink: { face: string; on: boolean };
  rest: Bag;
}
export const OFFICE_NO_WEAR: OfficeWearDoc = Object.freeze({ at: null, faces: [], gears: [], blink: { face: '', on: false }, rest: {} });
/** 표정은 뒷모습에 나오지 않는다. */
export const OFFICE_FACE_DIRS: readonly OfficeFacing[] = OFFICE_FACINGS.filter((dir) => dir !== 'U');

const isRecord = (value: unknown): value is Bag => typeof value === 'object' && value !== null && !Array.isArray(value);
const bad = () => new Error('표정 · 모자 글의 형식이 맞지 않아요.');
const without = (bag: Bag, known: readonly string[]): Bag => Object.fromEntries(Object.entries(bag).filter(([key]) => !known.includes(key)));
const readAt = (value: unknown) => (typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null);
const readName = (value: unknown) => (typeof value === 'string' ? value.slice(0, OFFICE_WEAR_NAME_MAX) : '');

const writeArt = (art: OfficeWearArt) => Object.fromEntries(OFFICE_FACINGS.flatMap((dir) => { const one = art[dir]; return one ? [[dir, [packOfficePixels(one.pixels), one.x, one.y]]] : []; }));
const drawing = (...arts: OfficeWearArt[]) => arts.map((art) => JSON.stringify(writeArt(art))).join('').replace(/^(\{\})+$/, '');
export function writeOfficeWearDoc({ at, faces, gears, blink, rest }: OfficeWearDoc): string {
  return JSON.stringify({
    ...rest, v: 1, at,
    faces: faces.map((one) => ({ ...one.rest, id: one.id, name: one.name, art: writeArt(one.art) })),
    gears: gears.map((one) => ({ ...one.rest, id: one.id, name: one.name, on: writeArt(one.on), off: writeArt(one.off) })),
    ...(blink.face ? { blink } : {}),
  });
}

function readArt(value: unknown, dirs: readonly OfficeFacing[]): OfficeWearArt {
  const art: OfficeWearArt = {};
  if (value === undefined) return art;
  if (!isRecord(value)) throw bad();
  for (const dir of dirs) {
    const one = value[dir];
    if (one === undefined) continue;
    if (!Array.isArray(one) || !Number.isInteger(one[1]) || !Number.isInteger(one[2]) || Math.abs(one[1]) > OFFICE_WIDE || Math.abs(one[2]) > OFFICE_WIDE) throw bad();
    art[dir] = { pixels: unpackOfficePixels(one[0], OFFICE_WIDE, OFFICE_WIDE), x: one[1], y: one[2] };
  }
  return art;
}
function readItems<T extends { id: string }>(value: unknown, max: number, read: (one: Bag & { id: string }) => T): T[] {
  if (!Array.isArray(value) || value.length > max) throw bad();
  const items = value.map((one) => { if (!isRecord(one) || !isOfficeWearId(one.id)) throw bad(); return read(one as Bag & { id: string }); });
  if (new Set(items.map((one) => one.id)).size !== items.length) throw bad();
  return items;
}
/** 모양이 틀리면 던진다(그 글은 쓰지도 덮지도 않는다). */
export function readOfficeWearDoc(text: string): OfficeWearDoc {
  const data: unknown = JSON.parse(text);
  if (!isRecord(data) || data.v !== 1) throw bad();
  const { blink } = data;
  return {
    at: readAt(data.at),
    faces: readItems(data.faces, OFFICE_FACES_MAX, (one) => ({ id: one.id, name: readName(one.name), art: readArt(one.art, OFFICE_FACE_DIRS), rest: without(one, ['id', 'name', 'art']) })),
    gears: readItems(data.gears, OFFICE_GEARS_MAX, (one) => ({ id: one.id, name: readName(one.name), on: readArt(one.on, OFFICE_FACINGS), off: readArt(one.off, OFFICE_FACINGS), rest: without(one, ['id', 'name', 'on', 'off']) })),
    blink: isRecord(blink) && isOfficeWearId(blink.face) ? { face: blink.face, on: blink.on === true } : { face: '', on: false },
    rest: without(data, ['v', 'at', 'faces', 'gears', 'blink']),
  };
}
/** 고친 때만(그림을 풀지 않는다). 이 버전의 글이 아니면 null. */
export function readOfficeWearAt(text: string): { at: string | null } | null {
  try { const data: unknown = JSON.parse(text); return isRecord(data) && data.v === 1 && Array.isArray(data.faces) && Array.isArray(data.gears) ? { at: readAt(data.at) } : null; } catch { return null; }
}
/** 고친 때만 다른 두 글인가. */
export function officeWearSame(a: string, b: string): boolean {
  const what = (text: string) => { const { at: _at, ...more } = JSON.parse(text) as Bag; return JSON.stringify(more); };
  try { return what(a) === what(b); } catch { return false; }
}
/** 진 쪽의 그림을 곁에 남길 때의 이름표: 그림에서 지으므로 두 PC 가 같은 것을 두 번 더하지 않는다. */
function otherId(head: string, drawn: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < drawn.length; i++) hash = Math.imul(hash ^ drawn.charCodeAt(i), 0x01000193) >>> 0;
  return head + 'x' + hash.toString(36);
}
const OTHER = ' (다른 PC)';
/**
 * 두 PC 에서 다르게 고쳤다: kept 를 쓰되, lost 에만 있는 표정 · 쓰는 것은 자리가 있는 만큼 뒤에 더한다. 같은 것을 다르게 그렸으면 진 쪽의 그림도
 * '이름 (다른 PC)'로 더한다 — 그린 것이 말없이 사라지지 않게. 어느 쪽에서 지웠는지는 모르므로 지운 것도 돌아온다. 더할 것이 없으면 kept 그대로.
 */
export function mergeOfficeWear(kept: OfficeWearDoc, lost: OfficeWearDoc): OfficeWearDoc {
  const more = <T extends { id: string; name: string }>(head: string, a: readonly T[], b: readonly T[], max: number, art: (one: T) => string) => {
    const alone = b.filter((one) => !a.some((mine) => mine.id === one.id));
    const other = b.flatMap((one) => {
      const mine = a.find((item) => item.id === one.id), drawn = art(one);
      if (!mine || !drawn || drawn === art(mine)) return [];
      const id = otherId(head, drawn);
      return [...a, ...b].some((item) => item.id === id) ? [] : [{ ...one, id, name: one.name.slice(0, OFFICE_WEAR_NAME_MAX - OTHER.length) + OTHER }];
    });
    return alone.length || other.length ? [...a, ...alone, ...other].slice(0, max) : a;
  };
  const faces = more('f', kept.faces, lost.faces, OFFICE_FACES_MAX, (one) => drawing(one.art)), gears = more('g', kept.gears, lost.gears, OFFICE_GEARS_MAX, (one) => drawing(one.on, one.off));
  return faces.length === kept.faces.length && gears.length === kept.gears.length ? kept : { ...kept, faces, gears };
}
