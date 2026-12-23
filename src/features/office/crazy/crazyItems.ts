/** 아이템마다의 그림 · 이름 · 주웠을 때 뜨는 말 · 하는 일. 판 · 내 아이템 칸 · 조절판 · 아이템 도감이 함께 쓴다. 차례가 곧 보이는 차례다. */
import type { CrazyArtKey } from './render/crazyArt.ts';
import { CURSE, ITEM } from './rules/types.ts';
import type { CrazyKit } from './rules/types.ts';

export interface CrazyItemInfo {
  art: CrazyArtKey;
  name: string;
  /** 좁은 칸에 적을 이름. 없으면 name 이다. */
  short?: string;
  word: string;
  /** 주워도 얻는 것이 없을 때(가득 찼거나 이미 있을 때) 뜨는 말. 없으면 그런 때가 없는 아이템이다. */
  full?: string;
  about: string;
}

const LIST: readonly (readonly [item: number, info: CrazyItemInfo])[] = [
  [ITEM.beaker, { art: 'beaker', name: '비커', word: '길이 +1', full: '이미 최대!', about: '방귀 줄기가 한 칸 길어져요' }],
  [ITEM.potato, { art: 'potato', name: '고구마', word: '풍선 +1', full: '이미 최대!', about: '한꺼번에 놓을 수 있는 풍선이 하나 늘어요' }],
  [ITEM.slipper, { art: 'slipper', name: '슬리퍼', word: '속도 +1', full: '이미 최대!', about: '걸음이 조금 빨라져요' }],
  [ITEM.chili, { art: 'chili', name: '청양고추', word: '길이 최대!', full: '이미 최대!', about: '방귀 길이가 한 번에 끝까지 늘어나요. 아주 드물어요' }],
  [ITEM.boot, { art: 'boot', name: '안전화', word: '안전화!', full: '이미 있어요', about: '풍선에 대고 걸으면 뻥 차요. 막힐 때까지 굴러가요' }],
  [ITEM.glove, { art: 'glove', name: '고무장갑', short: '장갑', word: '고무장갑!', full: '이미 있어요', about: '내 풍선 위에서 풍선 키를 한 번 더 누르면 네 칸 앞으로 던져요' }],
  [ITEM.poop, { art: 'poopItem', name: '응가', word: '응가 +1', full: '손이 가득!', about: '꾹 눌러 겨누고 떼면 던져요. 떨어진 둘레 5×5칸에 냄새가 퍼져요' }],
  [ITEM.banana, { art: 'banana', name: '바나나 껍질', short: '바나나', word: '바나나 +1', full: '손이 가득!', about: '발밑에 놓고 가면 밟은 사람이 막힐 때까지 미끄러져요' }],
  [ITEM.cola, { art: 'cola', name: '콜라', word: '콜라!', about: '8초 동안 엄청 빨라져요. 끝나면 꺼억' }],
  [ITEM.hush, { art: 'hush', name: '소리 없는 방귀', short: '쉿 방귀', word: '쉿… 풍선 셋', about: '다음에 놓는 풍선 셋이 남에게는 안 보여요' }],
  [ITEM.pharmacy, { art: 'pharmacy', name: '약국 봉투', word: '비상용!', full: '이미 있어요', about: '빈 비상용 칸에 방향제나 마스크가 하나 들어와요' }],
  [ITEM.egg, { art: 'egg', name: '썩은 달걀', word: '썩은 달걀…', about: '7초 동안 골탕에 걸려요. 남과 부딪히면 옮겨 붙어요' }],
  [ITEM.mh, { art: 'mh', name: '명훈카와', word: '명훈카와!', full: '이미 탔어요', about: '타고 있으면 방귀에 한 번 맞아도 살아요' }],
  [ITEM.pirate, { art: 'pirate', name: '해적 명훈카와', short: '해적', word: '해적 명훈카와!', full: '이미 탔어요', about: '명훈카와와 같은데 아주 빨라요' }],
];

export const CRAZY_ITEMS: ReadonlyMap<number, CrazyItemInfo> = new Map(LIST);

/** 주웠을 때 머리 위에 뜨는 것: 방금 먹은 그 아이템의 그림과 달라진 것. kit 은 주운 뒤의 비상용이다 — 약국 봉투는 그 안에 들어 있던 것을 보인다. */
export function pickNote(item: number, got: boolean, kit: CrazyKit): { art: CrazyArtKey; word: string } {
  const { art, word, full = word } = CRAZY_ITEMS.get(item)!;
  if (got && item === ITEM.pharmacy) return kit === 'mask' ? { art: 'mask', word: '마스크!' } : { art: 'spray', word: '방향제!' };
  return { art, word: got ? word : full };
}

/** 썩은 달걀의 골탕: 걸렸을 때의 말과 내 아이템 칸에 적을 말. */
export const CRAZY_CURSES: Readonly<Record<number, { word: string; short: string; about: string }>> = {
  [CURSE.turn]: { word: '방향키가 거꾸로!', short: '거꾸로', about: '방향키가 거꾸로 들어요. 남과 부딪히면 옮겨 붙어요' },
  [CURSE.leak]: { word: '풍선이 줄줄!', short: '줄줄', about: '풍선이 저절로 나와요. 남과 부딪히면 옮겨 붙어요' },
  [CURSE.clog]: { word: '풍선이 안 나와!', short: '막힘', about: '풍선이 안 나와요. 남과 부딪히면 옮겨 붙어요' },
};
