/**
 * 책상 위 소품을 그리는 법 — 가구와 같은 붓(officeFurnitureMesh.ts 의 OfficeFurniturePen)으로 작은 상자 몇 개와 도트 그림을 쌓는다.
 * 장면은 OfficeFurnitureKit 을, 패널의 견본 그림은 받아 적는 붓(officeFurnitureSketch.ts)을 넘긴다 — 같은 그리는 법으로 둘 다 나온다.
 *
 * 치수는 모두 도트 한 점(1/32칸)의 정수 배로 적는다: 사무실은 한 칸을 32점으로 그리므로 그보다 가는 것은 화면에서 깜빡인다.
 * 자리는 소품의 발밑 가운데가 원점이고 +x 오른쪽, +z 앞(앉는 쪽), y 는 책상 윗면에서 위로다. 책상의 묶음 안에 지으므로 책상을
 * 돌리거나 옮기면 같이 돌고 같이 간다.
 *
 * 소품을 더하는 법: domain/officeDeskTop.ts 의 OFFICE_DESK_ITEMS 에 이름 · 차지하는 넓이를, 여기에 같은 이름으로 그리는 법을 적는다
 * (tests/officeDeskTop.test.ts 가 둘이 짝인지, 그린 것이 적어 둔 넓이 안인지 본다). 색은 officeColor() 로만 만든다 — 붓이 그렇게 한다.
 *
 * 직접 그린 소품(종류 이름이 `drawn-번호`, 남의 것은 앞에 사람 id 가 붙은 열쇠 — domain/officeDeskTop.ts 의 officeDeskArtKey)은 표에
 * 없다: 받아 둔 그림을 늘 화면을 보는 작은 그림으로 세운다(OfficeFurnitureKit.deskArt).
 */
import type { Group } from 'three';
import { OFFICE_TEXEL } from '../../../shared/officeLayout.ts';
import {
  officeCalendarPixels, officeFigureFacePixels, officeFramePixels, officeLaptopKeysPixels, officeMugTopPixels, officeSnackPixels, officeTissueTopPixels,
} from '../domain/officeDeskItemArt.ts';
import { officeDeskArtKind } from '../domain/officeDeskTop.ts';
import type { OfficeDeskPlaced } from '../domain/officeDeskTop.ts';
import { officeScreenPixels } from '../domain/officeFurnitureArt.ts';
import type { OfficeFace, OfficeFurnitureKit, OfficeFurniturePen } from './officeFurnitureMesh.ts';

const DOT = 1 / OFFICE_TEXEL;

/**
 * 점 단위로 상자를 놓는 붓: 가로 · 높이 · 앞뒤(점), 소품의 발밑 가운데에서 잰 자리(점 — y 는 상자의 바닥), 윗면 · 앞면 · 옆면의 색.
 * faces 는 따로 칠할 면(2 위, 4 앞, 5 뒤 …).
 */
export type OfficeDeskBrush = (
  w: number, h: number, d: number, x: number, y: number, z: number, top: OfficeFace, front: OfficeFace, side: OfficeFace, faces?: Readonly<Record<number, OfficeFace>>,
) => void;

export type OfficeDeskItemBuilder = (box: OfficeDeskBrush) => void;

const WHITE = ['#f1efe9', '#dcd9d1', '#c4c1b9'] as const;
const DARK = ['#3a3d52', '#2b2d3a', '#1c1e27'] as const;
const STEEL = ['#c9ccd4', '#a9adba', '#8a8e9c'] as const;
/** 책의 종이 단면. */
const PAPER = '#e9e4d8';

export const OFFICE_DESK_ITEM_BUILDERS: Readonly<Record<string, OfficeDeskItemBuilder>> = {
  mug(box) {
    // 흰 컵(윗면에 커피)과 오른쪽의 손잡이.
    box(4, 4, 4, -0.5, 0, 0, { key: 'desk:mug', paint: officeMugTopPixels }, WHITE[1], WHITE[2]);
    box(1, 2, 1, 2, 1, 0, WHITE[1], WHITE[1], WHITE[2]);
  },
  tumbler(box) {
    box(3, 6, 3, 0, 0, 0, '#2f8f86', '#277a72', '#1f635d');
    box(3, 1, 3, 0, 6, 0, DARK[0], DARK[1], DARK[2]);
  },
  pot(box) {
    // 화분(윗면은 흙)과 두 단의 잎.
    box(4, 3, 4, 0, 0, 0, '#5b4636', '#b9684a', '#9a5239');
    box(6, 3, 6, 0, 3, 0, '#5fa36b', '#4f8a5b', '#3f7349');
    box(4, 2, 4, 0, 6, 0, '#74b783', '#5fa36b', '#4f8a5b');
  },
  books(box) {
    // 세 권을 조금씩 어긋나게 쌓는다. 앞면은 종이 단면이다.
    box(9, 2, 7, 0, 0, 0, '#4a6fb5', PAPER, '#3d5c96');
    box(8, 2, 6, -0.5, 2, 0, '#e0675a', PAPER, '#b9544a');
    box(7, 1, 5, 0.5, 4, 0.5, '#e0a340', PAPER, '#b98533');
  },
  lamp(box) {
    // 받침, 뒤쪽의 기둥, 앞으로 내민 갓과 그 아래의 불빛.
    box(5, 1, 4, 0, 0, -0.5, DARK[0], DARK[1], DARK[2]);
    box(1, 8, 1, 0, 1, -1.5, STEEL[0], STEEL[1], STEEL[2]);
    box(4, 1, 2, 0, 8, 0.5, '#fdf0b8', '#fdf0b8', '#e8d48a');
    box(6, 2, 4, 0, 9, 0.5, '#3f9a72', '#34805f', '#2a684d');
  },
  frame(box) {
    // 세운 액자와 뒤의 받침.
    box(7, 6, 1, 0, 0, 1, '#8a6f5a', { key: 'desk:frame', paint: officeFramePixels }, '#6b5646', { 5: '#6b5646' });
    box(1, 4, 2, 0, 0, -0.5, '#6b5646', '#6b5646', '#55443a');
  },
  laptop(box) {
    // 몸통(윗면이 자판)과 뒤쪽에 세운 화면.
    box(12, 1, 9, 0, 0, 0, { key: 'desk:laptop-keys', paint: officeLaptopKeysPixels }, STEEL[1], STEEL[2]);
    box(12, 8, 1, 0, 1, -4, STEEL[0], { key: 'desk:laptop-screen', paint: () => officeScreenPixels(12 * DOT, 8 * DOT, 1) }, STEEL[2], { 5: STEEL[1] });
  },
  figure(box) {
    // 받침 위의 작은 로봇: 몸통과 머리(앞면에 얼굴).
    box(4, 1, 3, 0, 0, 0, DARK[0], DARK[1], DARK[2]);
    box(2, 3, 2, 0, 1, 0, '#6c5ce7', '#5a4bd0', '#4a3db5');
    box(4, 3, 3, 0, 4, 0, '#b3adff', { key: 'desk:figure', paint: officeFigureFacePixels }, '#8c84e8');
  },
  calendar(box) {
    box(6, 1, 3, 0, 0, 0, DARK[0], DARK[1], DARK[2]);
    box(6, 4, 1, 0, 1, 0, WHITE[0], { key: 'desk:calendar', paint: officeCalendarPixels }, WHITE[2], { 5: WHITE[1] });
  },
  tissue(box) {
    // 상자(윗면에 뽑는 구멍)와 올라온 휴지 한 장.
    box(8, 3, 4, 0, 0, 0, { key: 'desk:tissue', paint: officeTissueTopPixels }, '#8fb8d6', '#779fbd');
    box(2, 2, 1, 0, 3, 0, WHITE[0], WHITE[0], WHITE[1]);
  },
  snack(box) {
    // 과자 봉지와 그 옆의 사탕 둘.
    box(4, 6, 2, -2, 0, 0, '#f1d28a', { key: 'desk:snack', paint: officeSnackPixels }, '#b98533');
    box(2, 1, 2, 1.5, 0, 1, '#f08a7e', '#e0675a', '#b9544a');
    box(2, 1, 2, 3, 0, -1, '#4fb5ab', '#2f8f86', '#277a72');
  },
};

/** 그 소품을 그리는 법. 직접 그린 소품이나 모르는 이름이면 null. */
export function officeDeskItemBuilder(kind: string): OfficeDeskItemBuilder | null {
  return Object.prototype.hasOwnProperty.call(OFFICE_DESK_ITEM_BUILDERS, kind) ? OFFICE_DESK_ITEM_BUILDERS[kind] : null;
}

/** 점 단위의 붓을 만든다: 소품의 발밑 가운데가 (x, y, z)(칸, y 는 책상 윗면의 높이)에 오게 붓(pen)으로 상자를 놓는다. */
export function officeDeskBrush<G>(pen: OfficeFurniturePen<G>, parent: G, x: number, y: number, z: number): OfficeDeskBrush {
  return (w, h, d, dx, dy, dz, top, front, side, faces) => pen.box(parent, w * DOT, h * DOT, d * DOT, x + dx * DOT, y + dy * DOT, z + dz * DOT, top, front, side, faces);
}

/**
 * 책상 위의 소품들을 parent(책상의 묶음 — 원점이 책상 자리의 가운데 바닥) 안에 짓는다. 자리는 책상의 템플릿 좌표(칸), y 는 윗면의 높이.
 * 그리는 법이 없는 종류, 받아 둔 그림이 없는 직접 그린 소품은 건너뛴다. 지은 소품의 수를 돌려준다.
 */
export function buildOfficeDeskItems(kit: OfficeFurnitureKit, parent: Group, items: readonly OfficeDeskPlaced[], y: number): number {
  let built = 0;
  for (const item of items) {
    const build = officeDeskItemBuilder(item.kind);
    if (build) { kit.deskModel(parent, item.kind, (pen) => build(officeDeskBrush(pen, null, 0, 0, 0)), item.x, y, item.z); built++; }
    else if (officeDeskArtKind(item.kind) !== null && kit.deskArt(parent, item.kind, item.x, y, item.z)) built++;
  }
  return built;
}
