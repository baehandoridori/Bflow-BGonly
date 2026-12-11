/**
 * 사무실의 이름들 — 제목 아래에 적는 '지금 있는 방'의 이름과, 의자 위에 뜨는 자리 이름표. 그리지 않고 무엇을 적을지만 정한다.
 *
 * 자리 이름표: 의자마다 꾸미기에서 적은 이름(가구의 seat.name — shared/officeLayout.ts 의 OfficeSeatTag)이 뜬다. 내 자리에는 따로
 * 적지 않아도 내 이름이 뜬다. 이름표의 자리는 화면의 좌표가 아니라 장면 안의 자리다(의자의 한가운데) — 그리는 쪽(render/officeSeatLabels.ts)이
 * 거기에 카메라를 보는 판을 세운다.
 */
import { OFFICE_SEAT_NAME_MAX } from '../../../shared/officeLayout.ts';
import type { OfficeProp, OfficeRoom } from '../../../shared/officeLayout.ts';
import { officeNameClean } from './officeDeco.ts';
import { officeSeats } from './officeFurniture.ts';

/** 사무실 화면의 제목. 방이 하나뿐이고 그 이름이 이것이면 방 이름을 따로 적지 않는다. */
export const OFFICE_TITLE = '사무실';

/** 방의 이름(비어 있으면 '방 N'). 없는 방이면 ''. */
export function officeRoomName(rooms: readonly Pick<OfficeRoom, 'name'>[], index: number): string {
  const room = rooms[index];
  return room ? room.name.trim() || `방 ${index + 1}` : '';
}

/**
 * 제목 아래에 적을 '지금 있는 방'의 이름. 방 밖(바닥이 없는 곳)이면 '', 방이 하나뿐이고 이름이 제목과 같으면 ''(두 번 쓰지 않는다).
 */
export function officeRoomTitle(rooms: readonly Pick<OfficeRoom, 'name'>[], index: number): string {
  const name = officeRoomName(rooms, index);
  return rooms.length === 1 && name === OFFICE_TITLE ? '' : name;
}

export interface OfficeSeatLabel {
  /** 의자의 id. */
  id: string;
  /** 의자의 한가운데(칸). */
  x: number;
  z: number;
  text: string;
  /** 내 자리인지(다른 색으로 그린다). */
  mine: boolean;
}

/**
 * 이름표를 띄울 자리들. 이름을 적은 의자와, 이름을 적지 않았어도 내 자리(내 이름). 내 이름이 비었으면 내 자리에도 띄우지 않는다.
 */
export function officeSeatLabels(props: readonly OfficeProp[], mySeat: string | null, myName: string): OfficeSeatLabel[] {
  const names = new Map<string, string>();
  for (const prop of props) if (prop.seat?.name) names.set(prop.id, prop.seat.name);
  const labels: OfficeSeatLabel[] = [], fallback = officeNameClean(myName, OFFICE_SEAT_NAME_MAX);
  for (const seat of officeSeats(props)) {
    const mine = seat.id === mySeat, text = names.get(seat.id) ?? (mine ? fallback : '');
    if (text) labels.push({ id: seat.id, x: seat.x, z: seat.z, text, mine });
  }
  return labels;
}
