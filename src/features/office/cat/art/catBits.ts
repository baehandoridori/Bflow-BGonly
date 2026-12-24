/**
 * 고양이와 함께 나오는 작은 그림 — 머리 위 표시 다섯, 물어 오는 선물 여덟, 떨어뜨리는 잡동사니 열, 책상 끝의 머그와 난간의 새.
 *
 * 한솔이 확정한 시안(docs/superpowers/mockups/2026-12-23-office-cat/ 의 stage.js · plan.js · crash.js · out.js)의 도트를 글자 그대로 옮긴
 * 것이다. 다시 그리지 않는다. 글자 하나가 한 점이고 '.' 은 빈 점이다. 놓는 자리는 그림의 아래 가운데(w >> 1, h)이고, 시안은 고양이의 한 점에
 * 견주어 머리 위 표시와 잡동사니를 두 배로, 선물 · 머그 · 새를 제 크기로 그린다.
 */
import { OFFICE_CAT_GIFTS } from '../../../../shared/officeCat.ts';
import { createOfficePixels, officeHexToRgb } from '../../domain/officePixels.ts';

/** RGBA, 위에서 아래로. 한 번 만들어 모두가 같이 쓰므로 받은 쪽에서 고치지 않는다. */
export interface CatBit { w: number; h: number; data: Uint8ClampedArray }
export type CatEmote = 'heart' | 'z' | 'bang' | 'dots' | 'ask';

/** 색표와 줄 글자. */
export type Sketch = readonly [colors: Readonly<Record<string, string>>, rows: readonly string[]];

const EMOTES: Record<CatEmote, Sketch> = {
  heart: [{ a: '#ff6b81', b: '#ffb3bf', o: '#7c2338' }, [
    '.oo.oo.',
    'obaoaao',
    'oaaaaao',
    'oaaaaao',
    '.oaaao.',
    '..oao..',
    '...o...',
  ]],
  z: [{ a: '#dfe6ff', o: '#3b4468' }, [
    'oooooo',
    'oaaaao',
    'oooaoo',
    '.oaoo.',
    'oaaaao',
    'oooooo',
  ]],
  bang: [{ a: '#ffd166', o: '#5d3a12' }, [
    'oooo',
    'oaao',
    'oaao',
    'oaao',
    'oooo',
    'oaao',
    'oooo',
  ]],
  dots: [{ a: '#f4f4f8', o: '#4a4d61' }, [
    'ooooooooo',
    'oaaoaaoaa',
    'oaaoaaoaa',
    'ooooooooo',
  ]],
  ask: [{ a: '#f4f4f8', o: '#4a4d61' }, [
    '.oooo.',
    'oaaaao',
    'oaooao',
    'ooooao',
    '..oaao',
    '..oooo',
    '..oaao',
    '..oooo',
  ]],
};

const GIFTS: Record<typeof OFFICE_CAT_GIFTS[number]['key'], Sketch> = {
  cap: [{ o: '#5d2020', a: '#d9544f', b: '#f3a09a' }, [
    '..oooo..',
    '.obbaao.',
    'obbaaaao',
    'oaaaaaao',
    'oaoaaoao',
    '.oooooo.',
  ]],
  feather: [{ o: '#23456b', a: '#6fb1ec', b: '#cfe8ff', s: '#8a6b4c' }, [
    '......ooo.',
    '....ooabbo',
    '..ooaabbao',
    '.oaabbaao.',
    'oaabbaao..',
    'oabbaaoo..',
    'obbooo....',
    's.........',
  ]],
  button: [{ o: '#1e3340', a: '#59b6c8', b: '#a7dde6', h: '#1e3340' }, [
    '.oooo.',
    'oabbao',
    'obhhbo',
    'oahhao',
    'oaaaao',
    '.oooo.',
  ]],
  ball: [{ o: '#7b7468', a: '#f3eee4', b: '#cfc7b8' }, [
    '..oooo..',
    '.oaabao.',
    'oabaaabo',
    'oaababao',
    'obaaabao',
    '.oabaao.',
    '..oooo..',
  ]],
  receipt: [{ o: '#7c7f92', a: '#f6f6f2', k: '#a9abb8', s: '#d9d9d2' }, [
    '.ooooooo.',
    'oaaaaaaao',
    'oakkkkaao',
    'oaaaaaaao',
    'oakkakkao',
    'oaaaaaaao',
    'oakkkakao',
    'oaaaaaaao',
    'oasasasao',
    '.o.o.o.o.',
  ]],
  leaf: [{ o: '#5a2c12', a: '#e08a3a', b: '#f4bd72' }, [
    '....oo..',
    '..ooabo.',
    '.oaabao.',
    'oaababo.',
    'oababao.',
    '.obaao..',
    'o.ooo...',
  ]],
  eraser: [{ o: '#3b3f57', a: '#f2f2f6', b: '#cfd0dc', p: '#6f8fe0', q: '#5570bd' }, [
    '...oooooo..',
    '..oaaappppo',
    '.oaaapppppo',
    'oaaapppppqo',
    'obbbqqqqqo.',
    '.ooooooooo.',
  ]],
  clip: [{ o: '#5b6078', a: '#c9ced9' }, [
    '..ooooo..',
    '.oaaaaao.',
    'oao...oao',
    'oa.ooo.ao',
    'oaoaaaoao',
    'oaoaoaoao',
    'oaoaoaoao',
    'oao.oaoao',
    '.o..oaoao',
    '....oaaao',
    '.....ooo.',
  ]],
};

/** 누운 책 한 권. 색만 다르다. */
const book = (a: string, b: string, o: string): Sketch => [{ o, a, b, w: '#f4efe2', k: '#cfc6b0' }, [
  'ooooooooooo.',
  'obbbbbbbbbbo',
  'oaaaaaaaaaao',
  'oaaaaaaaaaao',
  'owwwwwwwwwwo',
  'okwkwkwkwkwo',
  'ooooooooooo.',
]];

/** 영수증 · 클립 · 지우개 · 단추는 선물과 같은 그림이다. */
const CLUTTER: Readonly<Record<string, Sketch>> = {
  paper: [{ o: '#80839a', a: '#f7f7f3', k: '#b4b7c6' }, [
    'oooooooooo.',
    'oaaaaaaaaoo',
    'oakkkkkaaao',
    'oaaaaaaaaao',
    'oakkkkkkkao',
    'oaaaaaaaaao',
    'oakkkkaaaao',
    'oaaaaaaaaao',
    'ooooooooooo',
  ]],
  receipt: GIFTS.receipt,
  pen: [{ o: '#20304f', a: '#5b83d6', b: '#a9c1f2', s: '#e8e8ee' }, [
    '..........oo',
    '........ooao',
    '......ooabo.',
    '....ooabao..',
    '..ooabao....',
    'osabaoo.....',
    'osooo.......',
    'oo..........',
  ]],
  clip: GIFTS.clip,
  eraser: GIFTS.eraser,
  cup: [{ o: '#5b3a2a', a: '#f4efe6', b: '#d8cfbf', r: '#c96f4a' }, [
    'oooooooo',
    'obbbbbbo',
    'oaaaaabo',
    '.orrrro.',
    '.orrrro.',
    '.oaaabo.',
    '.oaaabo.',
    '..oooo..',
  ]],
  button: GIFTS.button,
  bookR: book('#c65a4b', '#e58a78', '#4a1f1c'),
  bookB: book('#4d74c4', '#86a5e4', '#1d2c4e'),
  bookG: book('#3f9a86', '#7cc7b5', '#173c35'),
};

/** 난간에 앉는 파랑새. 떨구고 간 깃털이 고양이의 선물이 된다. */
const BLUE = { o: '#1d2b45', b: '#6fb1ec', d: '#3f7fc0', w: '#f6efe0', k: '#10141f', y: '#f0a63c' };
const BIRD: Sketch = [BLUE, [
  '.......ooooo....',
  '......obbbbbo...',
  '.....obbbbbbbo..',
  '.....obbbwkwbo..',
  '.....obwwkkwyyo.',
  '....oobwwwwwyo..',
  '..oobbbwwwwwo...',
  '.obbdbbwwwwwwo..',
  'obbdddbbwwwwwo..',
  'obdddddbwwwwwo..',
  '.odddddwwwwwo...',
  '..oodddwwwwo....',
  '....ooooooo.....',
  '......o..o......',
]];
const EXTRA: Readonly<Record<string, Sketch>> = {
  /** 앉은 새는 두 이름으로 부른다(bird 는 시안의 이름). */
  new: BIRD, bird: BIRD,
  /** 날갯짓의 두 장: 날개를 든 것과 내린 것. */
  birdUp: [BLUE, [
    '......oo..........',
    '.....oddo.........',
    '.....odddo........',
    '......odddo.ooo...',
    '......oddddobbbo..',
    '.oo...oodddbbkbyo.',
    'obboooobdddbwwwyo.',
    'obbbbbbbbddwwwwo..',
    '.ooobbbbwwwwwwo...',
    '....oobwwwwwoo....',
    '......ooooooo.....',
  ]],
  birdDown: [BLUE, [
    '............ooo...',
    '.oo........obbbo..',
    'obboo..oooobbkbyo.',
    'obbbboobbbbbwwwyo.',
    '.oobbbbbbbbwwwwo..',
    '...obbddddbwwwo...',
    '....oodddddwwo....',
    '......odddddo.....',
    '.......odddo......',
    '........oddo......',
    '.........oo.......',
  ]],
  mug: [{ o: '#23324a', a: '#e9eef5', b: '#c2ccd9', c: '#6f4a33' }, [
    '.ooooooo...',
    'occccccco..',
    'oaaaaaabooo',
    'oaaaaaabo.o',
    'oaaaaaabo.o',
    'oaaaaaabooo',
    'oaaaaaabo..',
    '.ooooooo...',
  ]],
};

const baked = new Map<Sketch, CatBit>();
/** 글자로 적은 도트를 그림으로 만든다. 같은 것은 한 번만 만든다. */
export function bake(sketch: Sketch): CatBit {
  const had = baked.get(sketch);
  if (had) return had;
  const [colors, rows] = sketch, bit = createOfficePixels(rows[0].length, rows.length);
  rows.forEach((row, y) => [...row].forEach((dot, x) => { if (dot !== '.') bit.data.set([...officeHexToRgb(colors[dot]), 255], (y * bit.w + x) * 4); }));
  baked.set(sketch, bit);
  return bit;
}

export const catEmote = (name: CatEmote): CatBit => bake(EMOTES[name]);

/** 선물 하나. 번호는 OFFICE_CAT_GIFTS 의 차례다(소식과 서버의 답을 읽는 쪽이 이미 0~7 로 거른다). */
export function catGift(index: number): CatBit {
  const gift = OFFICE_CAT_GIFTS[index];
  if (!gift) throw new RangeError(`없는 선물 번호: ${index}`);
  return bake(GIFTS[gift.key]);
}

/**
 * 잡동사니의 이름: 종이 · 영수증 · 펜 · 클립 · 지우개 · 종이컵 · 단추 · 책 셋. 무엇이 떨어지는지는 모든 PC 가 같은 씨앗으로 여기서 뽑으므로,
 * 차례나 개수를 바꾸면 그 앞 버전과 다른 것이 떨어져 보인다.
 */
export const CAT_CLUTTER: readonly string[] = Object.keys(CLUTTER);
export function catClutter(name: string): CatBit {
  if (!CAT_CLUTTER.includes(name)) throw new RangeError(`없는 잡동사니: ${name}`);
  return bake(CLUTTER[name]);
}

/** 그 밖의 그림: new · bird(난간에 앉은 새) · birdUp · birdDown(날갯짓) · mug(책상 끝의 머그). 없는 이름이면 null. */
export const catExtra = (name: string): CatBit | null => (Object.keys(EXTRA).includes(name) ? bake(EXTRA[name]) : null);
