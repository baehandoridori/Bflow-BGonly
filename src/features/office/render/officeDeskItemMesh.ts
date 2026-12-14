/**
 * 책상 위 소품을 그리는 법 — 가구와 같은 붓(officeFurnitureMesh.ts 의 OfficeFurniturePen)으로 작은 상자들과 그림을 쌓는다.
 * 장면은 OfficeFurnitureKit 을, 패널의 견본 그림은 받아 적는 붓(officeFurnitureSketch.ts)을 넘긴다 — 같은 그리는 법으로 둘 다 나온다.
 *
 * 소품은 화면 해상도로 또렷하게 그려지므로(v1.161.0) 치수와 자리는 도트 한 점(1/32칸)의 **0.25 배수**까지 쓴다. 상자의 변도 그 눈금에
 * 놓고, 소품 하나에 상자는 40개까지다(상자마다 면이 여섯이라 많으면 무대가 무거워진다). 색이 다른 두 면을 같은 평면에 겹쳐 놓지 않는다 —
 * 어느 쪽이 앞인지 정해지지 않아 깜빡인다(밖으로 0.25점 내밀거나 안으로 넣는다).
 * 자리는 소품의 발밑 가운데가 원점이고 +x 오른쪽, +z 앞(앉는 쪽), y 는 책상 윗면에서 위로다. 책상의 묶음 안에 지으므로 책상을
 * 돌리거나 옮기면 같이 돌고 같이 간다.
 *
 * 소품을 더하는 법: domain/officeDeskTop.ts 의 OFFICE_DESK_ITEMS 에 이름 · 차지하는 넓이를, 여기에 같은 이름으로 그리는 법을 적는다
 * (tests/officeDeskTop.test.ts 가 둘이 짝인지, 그린 것이 적어 둔 넓이 안인지와 위의 규칙을 본다). 색은 officeColor() 로만 만든다 — 붓이 그렇게 한다.
 *
 * 직접 그린 소품(종류 이름이 `drawn-번호`, 남의 것은 앞에 사람 id 가 붙은 열쇠 — domain/officeDeskTop.ts 의 officeDeskArtKey)은 표에
 * 없다: 받아 둔 그림을 늘 화면을 보는 작은 그림으로 세운다(OfficeFurnitureKit.deskArt).
 */
import type { Group } from 'three';
import { OFFICE_TEXEL } from '../../../shared/officeLayout.ts';
import {
  OFFICE_DESK_ITEM_FINE, officeBookCoverPixels, officeBookPagesPixels, officeBookSpinePixels, officeCalendarPixels, officeFigureFacePixels, officeFramePixels, officeLaptopKeysPixels,
  officeLaptopScreenPixels, officeSnackPixels, officeSnackTopPixels, officeTissueFrontPixels, officeTissueTopPixels,
} from '../domain/officeDeskItemArt.ts';
import { officeDeskArtKind } from '../domain/officeDeskTop.ts';
import type { OfficeDeskPlaced } from '../domain/officeDeskTop.ts';
import type { OfficeFace, OfficeFurnitureKit, OfficeFurniturePen } from './officeFurnitureMesh.ts';

const DOT = 1 / OFFICE_TEXEL;

/**
 * 점 단위로 상자를 놓는 붓: 가로 · 높이 · 앞뒤(점), 소품의 발밑 가운데에서 잰 자리(점 — y 는 상자의 바닥), 윗면 · 앞면 · 옆면의 색.
 * 치수와 자리는 0.25점의 배수다. faces 는 따로 칠할 면(2 위, 4 앞, 5 뒤 …).
 */
export type OfficeDeskBrush = (
  w: number, h: number, d: number, x: number, y: number, z: number, top: OfficeFace, front: OfficeFace, side: OfficeFace, faces?: Readonly<Record<number, OfficeFace>>,
) => void;

export type OfficeDeskItemBuilder = (box: OfficeDeskBrush) => void;

/** 한 재료의 세 단계: 윗면 · 앞면 · 옆면. */
type Tones = readonly [string, string, string];

const WHITE: Tones = ['#f1efe9', '#dcd9d1', '#c4c1b9'];
const DARK: Tones = ['#3a3d52', '#2b2d3a', '#1c1e27'];
const STEEL: Tones = ['#c9ccd4', '#a9adba', '#8a8e9c'];
const TEAL: Tones = ['#2f8f86', '#277a72', '#1f635d'];
const CLAY: Tones = ['#cf8263', '#b9684a', '#9a5239'];
const WOOD: Tones = ['#a3866e', '#8a6f5a', '#6b5646'];
const VIOLET: Tones = ['#6c5ce7', '#5a4bd0', '#4a3db5'];
/** 책의 종이 단면(옆에서 본 것). */
const PAPER = '#d3ccbc';

/**
 * 둥근 것의 단면: 지름(점)마다, 겹쳐 놓으면 둥글게 깎이는 네모들의 가로 × 앞뒤(점). 가로가 넓은 것부터다.
 * 네모의 앞면은 가로가 좁을수록 앞으로 나온다 — 넓은 쪽(양 가장자리로만 보인다)을 옆면의 색으로 칠하면 둥근 기둥의 그늘이 된다.
 */
const ROUND = {
  4: [[4, 1.5], [3.5, 2.5], [3, 3], [2.5, 3.5], [1.5, 4]],
  3.5: [[3.5, 1.5], [3, 2], [2.5, 2.5], [2, 3], [1.5, 3.5]],
  3: [[3, 1], [2.5, 2], [2, 2.5], [1, 3]],
  2.5: [[2.5, 1], [2, 2], [1, 2.5]],
  2: [[2, 1], [1.5, 1.5], [1, 2]],
} as const;

/** 둥근 단을 하나 놓는다(지름 · 높이 · 자리 · 색). 상자는 지름에 따라 셋에서 다섯이다. */
function round(box: OfficeDeskBrush, size: keyof typeof ROUND, h: number, x: number, y: number, z: number, [top, front, side]: Tones): void {
  const spans = ROUND[size];
  spans.forEach(([w, d], i) => box(w, h, d, x, y, z, top, i < (spans.length - 1) / 2 ? side : front, side));
}

export const OFFICE_DESK_ITEM_BUILDERS: Readonly<Record<string, OfficeDeskItemBuilder>> = {
  mug(box) {
    // 굽, 둥근 몸통, 속이 파인 테두리와 그 안의 커피, 가운데가 뚫린 오른쪽 손잡이.
    const x = -0.75;
    round(box, 3, 0.5, x, 0, 0, [WHITE[2], WHITE[2], WHITE[2]]);
    round(box, 3.5, 2.5, x, 0.5, 0, WHITE);
    round(box, 2.5, 0.25, x, 3, 0, ['#6b4a36', '#6b4a36', '#6b4a36']);
    for (const s of [-1, 1]) {
      box(0.5, 1, 1.5, x + s * 1.5, 3, 0, WHITE[0], WHITE[2], WHITE[2]);
      box(1.5, 1, 0.5, x, 3, s * 1.5, WHITE[0], WHITE[1], WHITE[2]);
      for (const t of [-1, 1]) {
        box(0.5, 1, 0.5, x + s * 1.25, 3, t * 0.75, WHITE[0], WHITE[2], WHITE[2]);
        box(0.5, 1, 0.5, x + s, 3, t, WHITE[0], WHITE[2], WHITE[2]);
        box(0.5, 1, 0.5, x + s * 0.75, 3, t * 1.25, WHITE[0], WHITE[1], WHITE[2]);
      }
    }
    box(1.5, 0.5, 1, 1.5, 2.75, 0, WHITE[0], WHITE[1], WHITE[2]);
    box(0.5, 1.5, 1, 2.25, 1.25, 0, WHITE[0], WHITE[1], WHITE[2]);
    box(1.5, 0.5, 1, 1.5, 0.75, 0, WHITE[0], WHITE[1], WHITE[2]);
  },
  tumbler(box) {
    // 아래로 좁아지는 몸통, 미끄럼 막는 띠, 쇠 테, 뚜껑과 마시는 꼭지. 앞면에 세로로 빛이 한 줄 든다.
    round(box, 2.5, 2, 0, 0, 0, TEAL);
    round(box, 3, 1, 0, 2, 0, [TEAL[1], TEAL[2], '#19504b']);
    round(box, 3, 2.25, 0, 3, 0, TEAL);
    box(0.5, 1.5, 0.5, -0.75, 3.5, 1.25, '#6cc0b6', '#6cc0b6', TEAL[2]);
    round(box, 2.5, 0.25, 0, 5.25, 0, STEEL);
    round(box, 3, 0.75, 0, 5.5, 0, DARK);
    round(box, 2, 0.25, 0, 6.25, 0, ['#4b4f68', DARK[0], DARK[1]]);
    box(0.5, 0.5, 1, 0, 6.5, 0.25, '#6d7190', '#4b4f68', DARK[0]);
  },
  pot(box) {
    // 테를 두른 화분과, 네 쪽으로 늘어진 아래 잎 · 그 사이의 위 잎 · 가운데의 새잎. 잎 사이로 속의 그늘이 비친다.
    round(box, 3.5, 2, 0, 0, 0, CLAY);
    round(box, 4, 1, 0, 2, 0, CLAY);
    box(3, 2, 3, 0, 3, 0, '#3f7349', '#2f5737', '#2f5737');
    const leaf = (w: number, d: number, x: number, y: number, z: number, [top, front, side]: Tones) => box(w, 0.5, d, x, y, z, top, front, side);
    const low: Tones = ['#5fa36b', '#437a4d', '#3a6b43'], mid: Tones = ['#74b783', '#4f8a5b', '#437a4d'], high: Tones = ['#8ccb99', '#5fa36b', '#4f8a5b'];
    for (const s of [-1, 1]) {
      leaf(1.5, 1.5, s * 1.75, 4, 0, low); leaf(0.5, 1, s * 2.75, 3.75, 0, low);
      leaf(1.5, 1.5, 0, 4, s * 1.75, low); leaf(1, 0.5, 0, 3.75, s * 2.75, low);
      for (const t of [-1, 1]) { leaf(1.5, 1.5, s * 1.5, 4.75, t * 1.5, mid); leaf(0.5, 0.5, s * 2.25, 4.5, t * 2.25, mid); }
      leaf(1.5, 1, s, 5.75, s * 0.25, high); leaf(1, 1.5, s * -0.25, 5.75 + s * 0.25, s, high);
    }
    box(1, 0.75, 0.5, -0.25, 6.5, 0.25, '#a5dcaf', '#74b783', '#5fa36b');
    box(0.5, 1.25, 0.5, 0.25, 6.5, -0.25, '#bfe9c6', '#8ccb99', '#74b783');
  },
  books(box) {
    // 세 권을 조금씩 어긋나게 쌓는다. 맨 아래와 맨 위는 책등이, 가운데 책은 종이 단면이 앞을 본다.
    const pages = (w: number, h: number) => ({ key: `desk:book-pages:${w}x${h}`, paint: () => officeBookPagesPixels(w * OFFICE_DESK_ITEM_FINE, h * OFFICE_DESK_ITEM_FINE) });
    box(9, 2, 0.5, 0, 0, 3.25, '#4a6fb5', { key: 'desk:book-spine-blue', paint: () => officeBookSpinePixels(36, 8, '#3d5c96', '#e0c37a', '#dfe6f4') }, '#3d5c96');
    for (const y of [0, 1.75]) box(9, 0.25, 6.5, 0, y, -0.25, '#4a6fb5', '#3d5c96', '#3d5c96');
    box(8.5, 1.5, 6, 0, 0.25, 0, '#efeadf', PAPER, PAPER, { 0: pages(6, 1.5), 1: pages(6, 1.5), 5: pages(8.5, 1.5) });
    box(0.5, 2, 6, -4.25, 2, 0, '#e0675a', '#b9544a', '#b9544a');
    for (const y of [2, 3.75]) box(7.5, 0.25, 6, -0.25, y, 0, '#e0675a', '#c9594d', '#b9544a');
    box(7, 1.5, 5.5, -0.5, 2.25, 0, '#efeadf', pages(7, 1.5), PAPER, { 0: pages(5.5, 1.5), 5: pages(7, 1.5) });
    box(7, 1, 0.5, 0.5, 4, 2.75, '#e0a340', { key: 'desk:book-spine-yellow', paint: () => officeBookSpinePixels(28, 4, '#c98d30', '#f5ead2', '#f5ead2') }, '#b98533');
    box(7, 0.25, 4.5, 0.5, 4, 0.25, '#e0a340', '#b98533', '#b98533');
    box(7, 0.25, 4.5, 0.5, 4.75, 0.25, { key: 'desk:book-cover', paint: officeBookCoverPixels }, '#b98533', '#b98533');
    box(6.5, 0.5, 4, 0.5, 4.25, 0.5, '#efeadf', PAPER, PAPER, { 0: pages(4, 0.5), 1: pages(4, 0.5), 5: pages(6.5, 0.5) });
  },
  lamp(box) {
    // 둥근 받침, 팔꿈치에서 꺾인 두 마디의 팔, 앞으로 내민 갓. 갓의 아래 테가 안쪽의 불빛으로 빛난다.
    round(box, 4, 0.5, 1, 0, -0.5, DARK);
    box(1, 0.5, 1, 1, 0.5, -0.25, '#6d7190', '#4b4f68', DARK[0]);
    for (let i = 0; i < 4; i++) box(0.5, 1.5, 0.5, 1 + i * 0.5, 0.75 + i * 1.25, -0.25, STEEL[0], STEEL[1], STEEL[2]);
    box(1, 1, 1, 2.5, 5.75, -0.25, DARK[0], DARK[1], DARK[2]);
    for (let i = 0; i < 4; i++) box(1, 0.5, 0.5, 2.25 - i * 0.5, 6.75 + i * 0.5, -0.25, STEEL[0], STEEL[1], STEEL[2]);
    const shade: Tones = ['#3f9a72', '#3a9069', '#34805f'];
    round(box, 4, 0.75, -1, 7.5, 0.5, ['#fdf0b8', '#fdf0b8', '#f3dc8e']);
    round(box, 4, 0.75, -1, 8.25, 0.5, shade);
    round(box, 3.5, 0.5, -1, 9, 0.5, shade);
    round(box, 3, 0.5, -1, 9.5, 0.5, shade);
    round(box, 2, 0.5, -1, 10, 0.5, ['#57b38b', '#3f9a72', '#34805f']);
    box(0.5, 0.5, 0.5, -1, 10.5, 0.5, STEEL[0], STEEL[1], STEEL[2]);
  },
  frame(box) {
    // 얇은 나무 테 안의 풍경과, 뒤로 비스듬히 벌린 받침.
    box(7, 6, 0.5, 0, 0, 0.75, WOOD[0], WOOD[1], WOOD[2], { 5: WOOD[2] });
    box(6, 5, 0.5, 0, 0.5, 1, WHITE[1], { key: 'desk:frame', paint: officeFramePixels }, WHITE[2]);
    for (const y of [0, 5.5]) box(7, 0.5, 0.5, 0, y, 1.25, WOOD[0], WOOD[1], WOOD[2]);
    for (const s of [-1, 1]) box(0.5, 5, 0.5, s * 3.25, 0.5, 1.25, WOOD[0], WOOD[1], WOOD[2]);
    for (let i = 0; i < 4; i++) box(1, 1.25, 0.5, 0, 3 - i, 0.25 - i * 0.5, WOOD[2], WOOD[2], '#55443a');
  },
  laptop(box) {
    // 얇은 몸통(윗면이 자판), 경첩, 켜진 화면. 화면의 뒤에는 작은 표시가 있다.
    box(11.5, 0.25, 8.5, 0, 0, 0, STEEL[2], '#6f7382', '#6f7382');
    box(12, 0.75, 9, 0, 0.25, 0, { key: 'desk:laptop-keys', paint: officeLaptopKeysPixels }, STEEL[1], STEEL[2]);
    box(10, 0.25, 0.5, 0, 1, -3.5, DARK[0], DARK[1], DARK[2]);
    box(12, 8, 0.5, 0, 1, -4, STEEL[0], { key: 'desk:laptop-screen', paint: officeLaptopScreenPixels }, STEEL[2], { 5: STEEL[1] });
    box(1.5, 1.5, 0.5, 0, 4.5, -4.25, WHITE[0], WHITE[0], WHITE[1]);
  },
  figure(box) {
    // 받침 위의 작은 로봇: 장화와 다리, 몸통과 팔, 얼굴이 있는 큰 머리와 귀, 노란 더듬이.
    box(4, 0.5, 2, 0, 0, 0, DARK[0], DARK[2], DARK[2]);
    box(3, 0.5, 3, 0, 0, 0, DARK[0], DARK[1], DARK[2]);
    for (const s of [-1, 1]) {
      box(1, 0.5, 1.5, s * 0.75, 0.5, 0.25, VIOLET[0], VIOLET[1], VIOLET[2]);
      box(0.5, 0.5, 0.5, s * 0.75, 1, 0, STEEL[0], STEEL[1], STEEL[2]);
      box(0.5, 1.25, 1, s * 1.25, 1.5, 0.25, '#b3adff', '#a29bfe', '#8c84e8');
      box(0.5, 1.25, 1, s * 1.75, 3.75, 0, VIOLET[0], VIOLET[1], VIOLET[2]);
    }
    box(2, 1.5, 1, 0, 1.5, 0, VIOLET[0], VIOLET[1], VIOLET[2]);
    box(0.5, 0.5, 0.5, 0, 2, 0.5, '#fdcb6e', '#fdcb6e', '#e0a340');
    box(3.5, 2.5, 2, 0, 3, 0, '#b3adff', { key: 'desk:figure', paint: officeFigureFacePixels }, '#8c84e8');
    box(3, 0.25, 1.5, 0, 5.5, 0, '#c4bfff', '#b3adff', '#8c84e8');
    box(0.5, 0.25, 0.5, 0, 5.75, 0, STEEL[0], STEEL[1], STEEL[2]);
    box(0.5, 0.75, 0.5, 0, 6, 0, '#fdcb6e', '#fdcb6e', '#e0a340');
  },
  calendar(box) {
    // 세모로 세운 받침, 이번 달의 낱장, 위쪽의 고리 다섯.
    box(6, 0.25, 3, 0, 0, 0, DARK[0], DARK[1], DARK[2]);
    box(6, 6, 0.5, 0, 0.25, 0.5, DARK[0], DARK[1], DARK[2]);
    for (let i = 0; i < 3; i++) box(6, 2, 0.5, 0, 0.25 + i * 1.75, -1 + i * 0.5, DARK[0], DARK[1], DARK[2]);
    box(5.5, 6, 0.5, 0, 0.25, 1, WHITE[0], { key: 'desk:calendar', paint: officeCalendarPixels }, WHITE[2]);
    for (let x = -2; x <= 2; x++) box(0.5, 0.75, 1.5, x, 5.75, 0.75, STEEL[0], STEEL[1], STEEL[2]);
  },
  tissue(box) {
    // 모서리를 깎은 상자(윗면에 갸름한 구멍)와, 접힌 결대로 올라온 휴지 한 장.
    box(8, 2.75, 3.5, 0, 0, 0, '#a9cbe3', '#779fbd', '#779fbd');
    box(7.5, 2.75, 4, 0, 0, 0, '#a9cbe3', { key: 'desk:tissue-front', paint: officeTissueFrontPixels }, '#779fbd');
    box(7.5, 0.25, 3.5, 0, 2.75, 0, { key: 'desk:tissue', paint: officeTissueTopPixels }, '#9dc2dc', '#779fbd');
    const fold = (w: number, h: number, x: number, z: number, lit: boolean) => box(w, h, 1, x, 3, z, '#fbfaf6', lit ? '#f6f4ee' : '#e4e1d9', lit ? WHITE[1] : WHITE[2]);
    fold(1, 0.75, -1.5, 0, false); fold(0.5, 1.5, -0.75, 0.25, true); fold(0.5, 2.25, -0.25, 0, false);
    fold(1, 2.5, 0.5, 0.25, true); fold(0.5, 1.75, 1.25, 0, false); fold(0.5, 0.75, 1.75, 0.25, true);
    // 뒤로 접혀 보이는 자락.
    box(1.5, 2, 0.5, 0.25, 3, -0.5, WHITE[0], WHITE[1], WHITE[2]);
  },
  snack(box) {
    // 위가 주름진 과자 봉지와, 양쪽을 비틀어 싼 사탕 둘.
    box(4, 0.5, 1, -2, 0, 0, '#f1d28a', '#b98533', '#a87829');
    box(4, 0.5, 1.5, -2, 0.5, 0, '#f1d28a', '#c98d30', '#b98533');
    box(4, 3.5, 2, -2, 1, 0, '#f1d28a', { key: 'desk:snack', paint: officeSnackPixels }, '#b98533', { 5: '#d2962f' });
    box(4, 0.5, 1, -2, 4.5, 0, '#e8c069', '#d2962f', '#b98533');
    box(4, 1, 0.5, -2, 5, 0, '#fbe3a6', { key: 'desk:snack-top', paint: officeSnackTopPixels }, '#d2962f');
    // along 이면 옆으로, 아니면 앞뒤로 눕힌다: 둥근 알, 비튼 목, 벌어진 양 끝.
    const candy = (x: number, z: number, along: boolean, [top, front, side]: Tones, shine: string) => {
      const at = (long: number, h: number, wide: number, far: number, y: number, a: string, b: string, c: string) => box(along ? long : wide, h, along ? wide : long, x + (along ? far : 0), y, z + (along ? 0 : far), a, b, c);
      at(1, 0.75, 1.5, 0, 0, top, front, side);
      at(1, 0.25, 1, 0, 0.75, shine, top, top);
      at(2, 0.5, 0.5, 0, 0, side, side, side);
      for (const s of [-1, 1]) at(0.5, 0.75, 1, s, 0, top, front, side);
    };
    candy(1.5, 1, true, ['#f08a7e', '#e0675a', '#b9544a'], '#f9c9c2');
    candy(3.25, -0.75, false, ['#4fb5ab', '#2f8f86', '#277a72'], '#a5dcd5');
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
