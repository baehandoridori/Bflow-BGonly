import { memo, useLayoutEffect, useRef } from 'react';
import { ornament } from './bed';
import { fishFrame } from './fish';
import type { Ornament } from './model';

/**
 * 수조 아래 서랍에 붙는 도트 그림. 사무실 가구와 같은 규칙(먹선 외곽선 · 재질마다 색 몇 개 · 디더 없음)으로 그린다.
 * 장식은 따로 그린 아이콘이 아니라 수조에 놓이는 그 그림을 그대로 보여 준다 — 누르기 전에 무엇이 놓일지 보이게.
 */
const INK = '#1d1b26';
const hues: Record<string, string> = {
  '#': INK, W: '#ffffff', w: '#d9e6ee', g: '#a9b8c6', G: '#6f7f93', b: '#8fd8f2', B: '#4aa8d8', D: '#2b6fa3',
  o: '#ffc27a', O: '#f08a4b', R: '#c9533f', y: '#fff0b4', Y: '#f6c95a', n: '#b98a5c', N: '#865d3e',
  e: '#a5d793', E: '#5e9f63', k: '#ffd0ba', K: '#f0a48a', p: '#d8d2ff', P: '#8d7ee8', V: '#54459a',
};
const drawings: Record<string, string[]> = {
  inspect: [
    '....#####.......', '..##wwwww##.....', '.#wWWbbbbbw#....', '.#wWbbbbbbw#....', '#wWbbbbbbbbw#...', '#wbbbbbbbbBw#...',
    '#wbbbbbbbBBw#...', '#wbbbbbbBBBw#...', '.#wbbbbBBBw#....', '.#wbbbBBBBw#....', '..##wwwww##n#...', '....#####.#Nn#..',
    '...........#Nn#.', '............#Nn#', '.............#N#', '..............#.',
  ],
  tap: [
    '..b..b...b......', '...b.....b......', '.....###........', '.bb.#kK#..bb....', '....#kK#........', '....#kK#........',
    '....#kK####.....', '....#kK#kK###...', '.##.#kK#kK#kK#..', '#kK##kKkkKkkKK#.', '#kKK#kkkkkkkkK#.', '.#kKkkkkkkkkkK#.',
    '..#kkkkkkkkkKK#.', '...#kkkkkkkKK#..', '...#PPPPPPPPP#..', '...###########..',
  ],
  feed: [
    '...#########....', '..#RRRRRRRRR#...', '..#OOOOOOOOO#...', '..###########...', '..#yyyyyyyyY#...', '..#yyyyyyyyY#...',
    '..#yyOOyyOyY#...', '..#yOooOOOyY#...', '..#yO#oOOyyY#...', '..#yyOOyyOyY#...', '..#yyyyyyyyY#...', '..###########...',
    '................', '...##....##.....', '..#oO#..#oO#.##.', '...##....##..##.',
  ],
  clean: [
    '..........###...', '.........#nnN#..', '........#nnN##..', '.......#nnN#....', '......#nnN#..WW.', '.....#nnN#...WW.',
    '..####nN#.......', '.#nnnnnN#..W....', '.#nnnnnnN#......', '..#gwgwgN#...ww.', '..#gwgwgw##..ww.', '...#wgwgwgw#....',
    '...#gwgwgw#.....', '....#wgwg#..W...', '.....####..W.W..', '............W...',
  ],
  replace: [
    '.......BB.......', '......BbbB......', '.....BWbbbB.....', '.....BbbbDB.....', '......BBBB......', '.##############.',
    '#wbbbbbbbbbbbBg#', '#wwBBBBBBBBBBgg#', '.#wwwggggggggG#.', '.#wwggggggggGG#.', '.#wwggggggggGG#.', '..#wwgggggggG#..',
    '..#wwggggggGG#..', '..#wwggggggGG#..', '...#wggggggG#...', '....########....',
  ],
  pump: [
    '....BBB.........', '...BWbbB........', '...BbbbB..BBB...', '...BbbbB.BWbbB..', '....BBB..BbbbB..', '.........BbbbB..',
    '..BB......BBB...', '.BWbB...........', '.BbbB...BB......', '..BB...BWbB.....', '.......BbbB.....', '....##########..',
    '...#wggggggggG#.', '...#gGgGgGgGgG#.', '####gGGGGGGGGG#.', '...############.',
  ],
  filter: [
    '.##############.', '#wwwwwwwwwwwwwg#', '#wg##########gG#', '#g#BBBB##bbbb#G#', '#g#BbbB##bBBb#G#', '#g#BBbBB#BBb##G#',
    '#g###BBwWBB###G#', '#g###BBWwBB###G#', '#g##bBB#BBbBB#G#', '#g#bBBb##BbbB#G#', '#g#bbbb##BBBB#G#', '#gG##########GG#',
    '#gGGGGGGGGGGGGG#', '.#####bb#bb####.', '......Bb.Bb.....', '......B...B.....',
  ],
  lamp: [
    '.##############.', '#wgggggggggggGG#', '#gGGGGGGGGGGGGG#', '.##yyyyyyyyyy##.', '...##########...', '....yyyyyyyy....',
    '....yyyyyyyy....', '...yyyyyyyyyy...', '...yyyyyyyyyy...', '..YyyyyyyyyyyY..', '..YyyyyyyyyyyY..', '.YYYyyyyyyyyYYY.',
    '.YYYYYYYYYYYYYY.', 'YY.YY.YYYY.YY.YY', '................', 'Y..Y...YY...Y..Y',
  ],
  adopt: [
    '......####......', '.....#oOR#......', '......##R#......', '.....#wbb#......', '....#wbbbb#.....', '...#wbbbbbb#....',
    '..#wWbbbbbbb#...', '..#WbbbbbbbB#...', '..#wbbOOObOB#...', '..#bbOWOOOOB#...', '..#bbO#OWOOB#...', '..#bbbOOObOB#...',
    '..#bbbbbbbBB#...', '...#bbbbbBB#....', '....########....', '................',
  ],
  paint: [
    '............##..', '...........#kK#.', '..........#kKKR#', '.........#gwKR#.', '........#YgwG#..', '.......#yYOG#...',
    '......#yYYO#....', '.....#yYYO#.....', '....#yYYO#......', '...#yYYO#.......', '..#kYYO#........', '..#kkO#.........',
    '.#kkn#..........', '.##n#..B.BB.B...', '.###..B.B..B.B..', '................',
  ],
  theme: [
    '################', '#nnnnnnnnnnnnnN#', '#n############N#', '#n#bbbbbbbbbb#N#', '#n#bbWWbbbYYb#N#', '#n#bWWWWbbYYb#N#',
    '#n#bbbbbbbbbb#N#', '#n#BBBBBBBBBB#N#', '#n#BBEBBBKBKB#N#', '#n#BEBBEBBKKB#N#', '#n#BBEBEBBKBB#N#', '#n#yyyyyyyyyy#N#',
    '#n############N#', '#NNNNNNNNNNNNNN#', '################', '................',
  ],
  erase: [
    '..........###...', '.........#kkK#..', '........#kkkKK#.', '.......#kkkKKK#.', '......#kkkKKK#..', '.....##kkKKK#...',
    '....#ww#kKK#....', '...#wwww#K#.....', '..#wwwwgg#......', '..#wwwggg#......', '..#wwggg#.......', '...#ggg#........',
    '....###.........', '................', '.##########.##..', '................',
  ],
};

const fishKinds: Record<string, number> = { book: 7 };
const decorKinds: Record<string, Ornament['kind']> = {
  plant: 'plant', kelp: 'kelp', lantern: 'lamp', arch: 'arch', terrace: 'terrace', coral: 'coral', vent: 'vent', study: 'study', deco: 'coral',
};

const sheets = new Map<string, HTMLCanvasElement>();
/** 그려진 자리만 잘라 낸다 — 장식마다 크기가 달라도 가운데에 놓이게. */
function crop(source: HTMLCanvasElement) {
  const { width, height } = source;
  const alpha = source.getContext('2d')!.getImageData(0, 0, width, height).data;
  let left = width, right = 0, top = height, bottom = 0;
  // 바닥 그림자처럼 옅은 것은 세지 않는다.
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (alpha[(y * width + x) * 4 + 3] > 200) {
    left = Math.min(left, x); right = Math.max(right, x + 1);
    top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
  }
  const out = document.createElement('canvas');
  out.width = Math.max(1, right - left);
  out.height = Math.max(1, bottom - top);
  out.getContext('2d')!.drawImage(source, -left, -top);
  return out;
}
function sheet(id: string) {
  const ready = sheets.get(id);
  if (ready) return ready;
  let made = document.createElement('canvas');
  const c = made.getContext('2d', { willReadFrequently: true })!;
  const rows = drawings[id], decor = decorKinds[id], fish = fishKinds[id];
  if (rows) {
    made.width = 16;
    made.height = rows.length;
    rows.forEach((row, y) => [...row].forEach((code, x) => {
      const color = hues[code];
      if (color) { c.fillStyle = color; c.fillRect(x, y, 1, 1); }
    }));
  } else if (fish !== undefined) {
    const { w, h, data } = fishFrame(fish, false, false, 0, false);
    made.width = w;
    made.height = h;
    const frame = c.createImageData(w, h);
    frame.data.set(data);
    c.putImageData(frame, 0, 0);
  } else if (decor) {
    made.width = 160;
    made.height = 130;
    ornament(c, { x: .5, kind: decor, ...(decor === 'terrace' ? { level: 2 } : {}) }, made.width, 0, made.height);
    made = crop(made);
  }
  sheets.set(id, made);
  return made;
}

/** 자리(가로 · 세로)에 들어가는 가장 큰 정수 배로 놓는다. 자리보다 큰 그림은 원래 크기로 두고 아래를 맞춘다. */
export const TankIcon = memo(function TankIcon({ id, width = 40, height = 34 }: { id: string; width?: number; height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current!, art = sheet(id);
    const scale = Math.max(1, Math.min(2, Math.floor(Math.min(width / art.width, height / art.height))));
    const c = canvas.getContext('2d')!;
    canvas.width = width;
    canvas.height = height;
    c.imageSmoothingEnabled = false;
    const w = art.width * scale, h = art.height * scale;
    c.drawImage(art, Math.round((width - w) / 2), h > height ? height - h : Math.round((height - h) / 2), w, h);
  }, [id, width, height]);
  return <canvas ref={ref} className="tank-icon" style={{ width, height }} aria-hidden="true" />;
});
