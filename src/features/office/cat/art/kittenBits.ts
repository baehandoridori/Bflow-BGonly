/**
 * 아기 고양이와 놀 때 나오는 작은 그림 — 캣타워에 매달린 공, 낚싯대의 끝 셋, 물고 가는 쪽지. 한솔이 확정한 시안(docs/superpowers/mockups/
 * 2026-12-24-office-kitten/ 의 play3.js · rod.js · stage.js)의 도트를 그대로 옮긴 것이다. 다시 그리지 않는다. 읽는 법은 catBits.ts 와 같다.
 */
import { bake } from './catBits.ts';
import type { CatBit, Sketch } from './catBits.ts';

/** 쪽지: 모양은 하나이고 종이의 빛깔은 고른 것을 입힌다(o 테두리 · k 글씨 · a 종이 · b 접힌 귀퉁이). */
const NOTE = ['ooooooooooo', 'oaaaaaaaaao', 'oakkkkkkaao', 'oaaaaaaaaao', 'oakkkkaaaao', 'oaaaaaaaaao', 'oaaaaaaabbo', 'ooooooooooo'];
const note = (ink: string, paper: string, fold: string): Sketch => [{ o: ink, k: ink, a: paper, b: fold }, NOTE];

const BITS: Readonly<Record<string, Sketch>> = {
  ball: [{ a: '#c4584a', d: '#933f34', h: '#e39080' }, [
    '...aaaa...',
    '..aaaaaa..',
    '.ahhhaaaa.',
    'aahhhaaaaa',
    'aaaaaaaaaa',
    'aaaaaaaaaa',
    'aaaaaaaaaa',
    'aaaaaaaaaa',
    '.dddddddd.',
    '..dddddd..',
    '...dddd...',
  ]],
  feather: [{ o: '#23456b', a: '#5fa5e6', b: '#cfe8ff', s: '#8a6b4c' }, ['....s....', '....s....', '...osoo..', '..oabbao.', '.oaabbaao', '.oabbsaao', 'oaabbsaao', 'oaabsbaao', 'oaabsbaao', '.oaabbaao', '.oaabbao.', '..oaabao.', '..oaaao..', '...oao...', '....o....']],
  fish: [{ o: '#7a3210', a: '#ff9a3d', b: '#ffd08a', k: '#2b1410', w: '#ffffff' }, ['....o....', '...oao...', '..oaaao..', '.oawkaao.', '.oakkaao.', 'oabbaaaao', 'oabbbaaao', 'oaabbaaao', 'oaaabaaao', '.oaaaaao.', '..oaaao..', '...oao...', '..oaaao..', '.oaaoaao.', '.oao.oao.', '..o...o..']],
  mouse: [{ o: '#3a3f55', w: '#eceef4', b: '#b9bdcc', k: '#6c5ce7' }, ['...ooooo...', '..owwowwo..', '.owwwkwwwo.', 'owwwwkwwwwo', 'owwwwowwwwo', 'ooooooooooo', 'owwwwwwwwwo', 'owwwwwwwwwo', 'obwwwwwwwbo', '.obbbbbbbo.', '..ooooooo..']],
  'note-yellow': note('#8a6a1c', '#ffe27a', '#e2b93f'), 'note-pink': note('#8c3a5b', '#ffb8cf', '#e88aa9'), 'note-green': note('#3d6b34', '#bfe8a6', '#90c674'),
  'note-blue': note('#2d5680', '#abd6ff', '#78b0e2'), 'note-purple': note('#553d8c', '#d3c2ff', '#a98fe6'),
};

/** 이름(ball · feather · fish · mouse · note-yellow …)의 그림. 모르는 이름이면 null. */
export const kittenBit = (name: string): CatBit | null => (Object.keys(BITS).includes(name) ? bake(BITS[name]) : null);
