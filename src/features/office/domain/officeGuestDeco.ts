/**
 * 손님 그림 놓기(v1.164.0) — 사무실 명단의 사람이 직접 그린 그림(세워 두기 · 바닥에 깔기)을 사무실에 놓는다. three · DOM · React 가 없다.
 *
 * 한 사람의 묶음({ arts, items }, shared/officeTogether.ts 의 OfficeGuestDeco)은 서버의 office_people.deco 한 칸이고, 그 사람만 고친다
 * (사무실의 주인은 지우기만). 배치(office_layout)와 따로라 옛 앱은 이것을 모르고, 주인의 배치 파일에도 적히지 않는다.
 *
 * 이름(열쇠) 둘 — 두 사람의 art-s11-1 은 다른 그림이다:
 *  - 그림의 열쇠 `<사람>/<그림 id>`: 무대의 텍스처 · 가구 종류 이름(kind)으로 쓴다(officeFurniture.ts 의 officeArtOfKey 가 그림 id 를 읽는다).
 *  - 놓은 것의 무대 id `g:<사람>:<놓은 것 id>`.
 * 손님이 놓은 것은 길을 막지 않는다: 걷기의 칸 지도는 주인의 배치에서만 만든다(무대는 이것을 그리기만 한다).
 */
import { OFFICE_ART_VERSION, parseOfficeSavedArt } from '../../../shared/officeArt.ts';
import type { OfficeSavedArtPiece } from '../../../shared/officeArt.ts';
import type { OfficeLayout, OfficeProp } from '../../../shared/officeLayout.ts';
import { OFFICE_GUEST_ITEMS_MAX, readOfficeGuestDeco } from '../../../shared/officeTogether.ts';
import type { OfficeGuestDeco, OfficeGuestItem } from '../../../shared/officeTogether.ts';
import type { OfficeDeco } from './officeDeco.ts';

/** 다 읽은 한 사람의 묶음: 그림은 그림 파일의 그림과 같은 모양이다. */
export interface OfficeGuestDecoRead { arts: OfficeSavedArtPiece[]; items: OfficeGuestItem[] }

/** 그림의 열쇠(무대의 텍스처 · 가구 종류 이름). */
export const officeGuestArtKey = (person: string, art: string): string => `${person}/${art}`;
/** 놓은 것의 무대 id. */
export const officeGuestPropId = (person: string, item: string): string => `g:${person}:${item}`;

/**
 * 한 사람의 묶음을 읽는다. 그림은 그림 파일의 읽기(parseOfficeSavedArt)를 그대로 쓰고, 놓은 것은 그 묶음의 그림만 가리킨다.
 * null 은 다 치운 것, undefined 는 읽을 수 없는 것이다(통째로 — 어긋난 것만 조용히 빼면 저장할 때 그것이 사라진다).
 */
export function readOfficeGuestDecoFull(value: unknown): OfficeGuestDecoRead | null | undefined {
  const deco = readOfficeGuestDeco(value);
  if (deco === null || deco === undefined) return deco;
  const read = parseOfficeSavedArt({ version: OFFICE_ART_VERSION, avatar: null, arts: deco.arts, colors: [] });
  if (!read || read.arts.length !== deco.arts.length) return undefined;
  const ids = new Set(read.arts.map((art) => art.id));
  if (!deco.items.every((item) => ids.has(item.art)) || new Set(deco.items.map((item) => item.id)).size !== deco.items.length) return undefined;
  return { arts: read.arts, items: deco.items };
}

/** 무대에 놓을 손님의 것 전부(사람 차례대로). 그림이 없는 것은 뺀다. */
export function officeGuestProps(decos: ReadonlyMap<string, OfficeGuestDecoRead>): OfficeProp[] {
  const props: OfficeProp[] = [];
  for (const [person, deco] of [...decos].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const arts = new Set(deco.arts.map((art) => art.id));
    for (const item of deco.items) {
      if (arts.has(item.art)) props.push({ id: officeGuestPropId(person, item.id), kind: officeGuestArtKey(person, item.art), x: item.x, z: item.z, rot: item.rot });
    }
  }
  return props;
}

/**
 * 손님이 꾸미는 동안 쓰는 배치: 사무실의 배치에 다른 사람이 놓은 것과 내가 놓은 것을 더한 것. 방 · 벽은 같은 것을 그대로 쓴다(무대가 방을 다시
 * 짓지 않게). 내 것만 고를 수 있다(officeGuestFixed).
 */
export function officeGuestEditDeco(deco: OfficeDeco, decos: ReadonlyMap<string, OfficeGuestDecoRead>): OfficeDeco {
  return { layout: { ...deco.layout, props: [...deco.layout.props, ...officeGuestProps(decos)] }, mySeat: deco.mySeat };
}

/** 꾸미는 손님(me)이 고를 수 없는 것인가: 사무실의 가구와 다른 사람이 놓은 것. 내가 방금 놓은 것은 새 id(p-…)다. */
export function officeGuestFixed(me: string, base: ReadonlySet<string>): (id: string) => boolean {
  const mine = `g:${me}:`;
  return (id) => base.has(id) || (id.startsWith('g:') && !id.startsWith(mine));
}

/**
 * 꾸미는 배치에서 내가 놓은 것만 뽑는다. 놓은 것의 id 는 앞의 'g:<나>:' 를 뗀다. 방금 놓은 것(p-…)이 앞에 놓은 것과 이름이 겹치면 뒤에 번호를
 * 붙인다 — 배치의 차례대로 보므로 같은 배치에서는 늘 같은 이름이 나온다.
 */
export function officeGuestItemsOf(layout: OfficeLayout, me: string, fixed: (id: string) => boolean): OfficeGuestItem[] {
  const mine = `g:${me}:`, art = `${me}/`, used = new Set<string>(), items: OfficeGuestItem[] = [];
  for (const prop of layout.props) {
    if (fixed(prop.id) || !prop.kind.startsWith(art)) continue;
    const base = prop.id.startsWith(mine) ? prop.id.slice(mine.length) : prop.id;
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base.slice(0, 40)}-${n}`;
    used.add(id);
    items.push({ id, art: prop.kind.slice(art.length), x: prop.x, z: prop.z, rot: prop.rot });
  }
  return items;
}

/** 묶음 하나를 서버에 보낼 모양으로. 놓은 것이 없는 그림도 남는다(다시 놓을 수 있게). 아무것도 없으면 null(다 치움). */
export function officeGuestDecoOf(arts: readonly OfficeSavedArtPiece[], items: readonly OfficeGuestItem[]): OfficeGuestDeco | null {
  if (arts.length === 0 && items.length === 0) return null;
  const ids = new Set(arts.map((piece) => piece.id));
  return { arts: [...arts], items: items.filter((item) => ids.has(item.art)).slice(0, OFFICE_GUEST_ITEMS_MAX) };
}
