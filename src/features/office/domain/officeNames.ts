/**
 * 사무실의 이름들 — 제목 아래에 적는 '지금 있는 방'의 이름과, 의자 위에 뜨는 자리 이름표. 그리지 않고 무엇을 적을지만 정한다.
 *
 * 자리 이름표: 의자마다 꾸미기에서 적은 이름(가구의 seat.name — shared/officeLayout.ts 의 OfficeSeatTag)이 뜬다. 내 자리에는 따로
 * 적지 않아도 내 이름이 뜬다. 같이 있을 때는(officeSeatLabelsFor) 자리마다 주인(seat.owner)의 이름이 같은 규칙으로 뜬다. 이름표의 자리는 화면의 좌표가 아니라 장면 안의 자리다(의자의 한가운데) — 그리는 쪽(render/officeSeatLabels.ts)이
 * 거기에 카메라를 보는 판을 세운다.
 */
import { OFFICE_SEAT_NAME_MAX } from '../../../shared/officeLayout.ts';
import type { OfficeProp, OfficeRoom } from '../../../shared/officeLayout.ts';
import { officeNameClean, officeSeatOf } from './officeDeco.ts';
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
  /** 평소보다 더 올려 띄울 높이(칸) — 누가 앉아 있는 자리(officeSeatLabelsSat). 없으면 0. */
  lift?: number;
  /** 자리가 아니라 방에 붙이는 표시(꾸미는 동안의 '테라스')인지: 꼬리 없이, 그 자리의 바닥 바로 위에 놓는다. */
  tag?: true;
}

/** 누가 앉아 있는 자리의 이름표를 더 올리는 높이(칸): 꼬리 끝이 앉은 사람의 머리에 닿지 않게(의자 · 스툴 어디서나, 어느 시점에서나). */
export const OFFICE_SEAT_LABEL_SIT_LIFT = 0.3;

/**
 * 내가 앉아 있는 자리(sat)의 이름표만 올린다. 그런 자리가 없으면 받은 목록을 그대로 돌려준다(같은 것 — 다시 그릴 일이 없다).
 * 빈 의자의 이름표는 등받이 바로 위 그대로다.
 */
export function officeSeatLabelsSat(labels: readonly OfficeSeatLabel[], sat: string | null): readonly OfficeSeatLabel[] {
  if (sat === null || !labels.some((label) => label.id === sat)) return labels;
  return labels.map((label) => (label.id === sat ? { ...label, lift: OFFICE_SEAT_LABEL_SIT_LIFT } : label));
}

/** 꾸미는 동안 무대에 띄우는 테라스 표시의 글자. 패널의 방 목록에 적는 것과 같은 말이다. */
export const OFFICE_TERRACE_TAG = '테라스';

/**
 * 꾸미는 동안 무대에 띄울 테라스 표시: 테라스인 방마다 가장 넓은 네모의 한가운데에 하나. 방 목록에서만 알 수 있던 것을 무대에서도
 * 알아보게 한다 — 꾸밈이 아니라 표시다(걷는 화면에는 띄우지 않는다). 테라스가 없으면 빈 목록.
 */
export function officeTerraceTags(rooms: readonly Pick<OfficeRoom, 'id' | 'rects' | 'kind'>[]): OfficeSeatLabel[] {
  const tags: OfficeSeatLabel[] = [];
  for (const room of rooms) {
    if (room.kind !== 'terrace' || !room.rects.length) continue;
    const rect = room.rects.reduce((best, one) => (one.w * one.d > best.w * best.d ? one : best));
    tags.push({ id: `terrace:${room.id}`, x: rect.x + rect.w / 2, z: rect.z + rect.d / 2, text: OFFICE_TERRACE_TAG, mine: false, tag: true });
  }
  return tags;
}

/**
 * 끄는 동안의 이름표: 옮겨 보이는 가구의 이름표를 그만큼(dx, dz 칸) 옮긴다 — 배치는 놓을 때에야 바뀌므로, 그동안 이름표가 옛 자리에
 * 남지 않게. 옮길 것이 없으면 받은 목록을 그대로 돌려준다(같은 것 — 다시 그릴 일이 없다).
 */
export function officeSeatLabelsMoved(labels: readonly OfficeSeatLabel[], moved: ReadonlyMap<string, { dx: number; dz: number }>): readonly OfficeSeatLabel[] {
  if (!labels.some((label) => { const by = moved.get(label.id); return !!by && (by.dx !== 0 || by.dz !== 0); })) return labels;
  return labels.map((label) => {
    const by = moved.get(label.id);
    return by && (by.dx !== 0 || by.dz !== 0) ? { ...label, x: label.x + by.dx, z: label.z + by.dz } : label;
  });
}

/**
 * 이름표를 키울 배율. px 는 그 이름표의 글자가 지금 화면에서 몇 점으로 그려질지, min 은 읽히는 가장 작은 크기다. 작으면 min 이 되도록
 * 키우고, 충분하면 1(그대로). 크기를 모르면(0 이하) 키우지 않는다. 폭 상한에 걸려 줄여 둔 긴 이름은 px 가 더 작아 더 크게 돌아온다.
 */
export function officeSeatLabelGrow(px: number, min: number): number {
  return px > 0 && px < min ? min / px : 1;
}

/** 이름표 하나가 화면에서 차지하는 자리. 카메라의 오른쪽 · 위쪽으로 잰 칸이다: 가운데 u, 딱지의 아랫변 v, 폭 w, 높이 h. */
export interface OfficeSeatLabelBox { u: number; v: number; w: number; h: number }

/** 겹치는 이름표를 올려 놓는 단의 수(0단 = 제자리). */
export const OFFICE_SEAT_LABEL_LEVELS = 3;
/** 멀리 물러나 이름표를 키워 그릴 때의 단의 수: 딱지가 자리보다 훨씬 커져 세 단으로는 모자란다(붙어 있는 긴 이름들이 뭉친다). */
export const OFFICE_SEAT_LABEL_LEVELS_FAR = 6;

/**
 * 이름표마다 몇 단 올릴지(0 = 제자리). 붙어 있는 자리의 긴 이름은 옆자리의 이름표를 덮는다 — 왼쪽부터 차례로 놓으면서, 이미 놓인
 * 것과 겹치면 한 단(step 칸)씩 올려 빈 데를 찾는다. 나란한 자리는 한 칸 건너 하나씩 올라가 지그재그가 된다. 어느 단에도 빈 데가
 * 없으면 가장 덜 덮이는 단에 둔다(같으면 낮은 단 — 모두 같으면 제자리). 겹치지 않는 이름표는 건드리지 않는다(이름이 짧은 사무실의 그림은 예전과 같다).
 * 받은 순서와 상관없이 같은 답을 낸다(자리로 줄을 세운다). gap 은 옆 이름표와 두는 틈(칸), max 는 단의 수(멀리서 키워 그릴 때는 더 많이).
 */
export function officeSeatLabelLevels(boxes: readonly OfficeSeatLabelBox[], step: number, gap = 0.04, max = OFFICE_SEAT_LABEL_LEVELS): number[] {
  const levels = boxes.map(() => 0), placed: Array<{ left: number; right: number; bottom: number; top: number }> = [];
  const order = boxes.map((_, index) => index).sort((a, b) => boxes[a].u - boxes[b].u || boxes[a].v - boxes[b].v || a - b);
  for (const index of order) {
    const { u, v, w, h } = boxes[index], left = u - w / 2 - gap, right = u + w / 2 + gap;
    /** 그 단에 놓으면 이미 놓인 것들과 겹치는 넓이(0 = 빈 데). */
    const covered = (level: number) => {
      const bottom = v + level * step, top = bottom + h;
      let area = 0;
      for (const other of placed) {
        const across = Math.min(right, other.right) - Math.max(left, other.left), tall = Math.min(top, other.top) - Math.max(bottom, other.bottom);
        if (across > 0 && tall > 0) area += across * tall;
      }
      return area;
    };
    let level = 0, least = Infinity;
    for (let at = 0; at < max; at++) {
      const area = covered(at);
      if (area < least - 1e-9) { least = area; level = at; }
      if (area === 0) break;
    }
    levels[index] = level;
    placed.push({ left, right, bottom: v + level * step, top: v + level * step + h });
  }
  return levels;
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

/**
 * 같이 있을 때의 이름표: 이름을 적은 의자와, 적지 않았어도 주인이 있는 의자(주인의 이름). 주인이 팀원 목록에 없으면(나간 계정) 띄우지 않는다.
 * 내 자리(주인이 나인 의자)는 다른 색으로 그린다.
 */
export function officeSeatLabelsFor(props: readonly OfficeProp[], me: string, nameOf: (userId: string) => string | null | undefined): OfficeSeatLabel[] {
  const tags = new Map(props.map((prop) => [prop.id, prop.seat])), own = officeSeatOf({ props }, me), labels: OfficeSeatLabel[] = [];
  for (const seat of officeSeats(props)) {
    const tag = tags.get(seat.id), owner = tag?.owner;
    const text = tag?.name ?? (owner === undefined ? '' : officeNameClean(nameOf(owner) ?? '', OFFICE_SEAT_NAME_MAX));
    if (text) labels.push({ id: seat.id, x: seat.x, z: seat.z, text, mine: seat.id === own });
  }
  return labels;
}

/** 오늘 휴가인 사람의 자리 이름표에 ' · 휴가'를 붙인다(leave: 계정 → 팻말의 글). 붙일 것이 없으면 받은 목록 그대로(같은 것). */
export function officeSeatLabelsLeave(labels: readonly OfficeSeatLabel[], props: readonly OfficeProp[], leave: ReadonlyMap<string, string>): readonly OfficeSeatLabel[] {
  if (leave.size === 0) return labels;
  const signs = new Map(props.flatMap((prop) => { const sign = prop.seat?.owner === undefined ? undefined : leave.get(prop.seat.owner); return sign ? [[prop.id, sign] as const] : []; }));
  if (!labels.some((label) => signs.has(label.id))) return labels;
  return labels.map((label) => { const sign = signs.get(label.id); return sign ? { ...label, text: `${label.text} · ${sign}` } : label; });
}
