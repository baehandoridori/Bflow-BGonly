import { cuFlankSheet, paintCorner } from './terraceCuCorner.ts';
import { signDots } from './terraceLettering.ts';
import { paintWindowLight } from './terraceGlazing.ts';
import type { TerraceGlazing } from './terraceGlazing.ts';
import type { TerraceTone } from './terraceSky.js';

/** 테라스에서 본 두 장의 파노라마와 거리뷰를 보고 다시 그린 정면.
 * 창틀, 반사, 간판은 모두 직접 그린다. 거리 사진이나 광고 이미지는 불러오지 않는다.
 * 캔버스의 한 점을 기준으로 유리 마스크와 입체 차양의 좌표를 맞춘다. */
export const streetSheets = {
  calliope: [360, 192],
  academy: [168, 168],
  corner: cuFlankSheet,
  brickWing: [164, 138],
} as const;
export type StreetFront = keyof typeof streetSheets;
// 각 가게의 경계. 문 앞에 비치는 조명도 같은 순서와 폭을 사용한다.
export const calliopeEdges = [0, 74, 145, 216, 254, 337, 360] as const;
export function calliopeLightX(x0: number, x1: number, i: number): number {
  const center = (calliopeEdges[i] + calliopeEdges[i + 1]) * .5;
  return x1 - center * (x1 - x0) / streetSheets.calliope[0];
}
export const canopies = [
  // 가게 앞쪽 그림의 왼쪽 끝, 폭, 지면부터의 높이(도트), 차양 깊이(칸)
  [44, 26, 23, .37, '#e7b063'],
  [75, 68, 25, .51, '#424451'],
  [145, 71, 25, .61, '#27324c'],
  [216, 121, 25, .55, '#bc5366'],
  [338, 22, 25, .49, '#f37725'],
] as const;

type Paint = {
  tone: TerraceTone;
  glass?: TerraceGlazing;
  lit: (floor: number, bay: number) => boolean;
  lamp: (floor: number, bay: number) => string;
  open: (i: number) => boolean;
  mix: (a: string, b: string, t: number) => string;
};

// 가로로 읽히는 돌출 간판 글씨를 시계 방향으로 돌린다. 좁은 벽면용은 글자 획과 간격만 줄인다.
function salonBlade(rect: (x: number, y: number, w: number, h: number, color: string) => void,
  cx: number, top: number, dark: string, red: string, compact = false) {
  for (const word of ['zimo', 'HAIR']) {
    const { pts, w } = signDots(word)!;
    const step = (j: number) => compact ? Math.round(j * .69) : j;
    for (let i = 0; i < pts.length; i += 2) {
      rect(cx + 3 - pts[i + 1], top + step(pts[i]), 1, 1, word === 'zimo' ? dark : red);
    }
    top += step(w) + 1;
  }
}

export function paintStreetFront(c: CanvasRenderingContext2D, front: StreetFront, p: Paint): void {
  const { tone, glass, lit, lamp, mix } = p;
  const [W, H] = streetSheets[front];
  const night = tone.n;
  const tint = (hex: string) => tone.tint(hex, .65);
  const ink = tint('#282c40'), steel = tint('#7e8795'), silver = tint('#ced1d2');
  const box = (x: number, y: number, w: number, h: number, col: string) => {
    c.fillStyle = col;
    c.fillRect(x, y, w, h);
  };
  const label = (word: string, cx: number, y: number, col: string, scale = 1) => {
    const glyph = signDots(word);
    if (!glyph) return;
    const x = Math.round(cx - glyph.w * scale / 2);
    for (let i = 0; i < glyph.pts.length; i += 2)
      box(x + glyph.pts[i] * scale, y + glyph.pts[i + 1], scale, 1, col);
  };
  const pane = (x: number, y: number, w: number, h: number, col: string, light?: string) => {
    box(x, y, w, h, light ? mix(tint(col), light, .08 + .72 * night) : tint(col));
    if (!glass) return;
    glass.pane(x, y, w, h);
    if (light && night > .05) paintWindowLight(c, x, y, w, h, light, night * night);
  };
  const windows = (x: number, y: number, w: number, n: number, floor: number) => {
    for (let k = 0; k < n; k++) {
      const left = x + k * w;
      box(left, y, w, 19, ink);
      pane(left + 1, y + 1, w - 2, 16, '#628195', lit(floor, k) ? lamp(floor, k) : undefined);
      box(left + 1, y + 5, w - 2, 1, ink);
      box(left, y + 18, w, 1, steel);
    }
  };
  const ivory = mix(tint('#f4f0eb'), '#ffe6bb', night * .54);
  if (front === 'calliope') {
    // 파노라마의 창 하나를 약 15×14점으로 잡았다. 반사되는 건물은 여러 창에 걸쳐 이어지지만
    // 같은 층 안에서도 유리마다 반사 방향이 조금씩 어긋난다. 바람에 흔들리는 무늬가 아니다.
    const chrome = tint('#898986'), black = tint('#11151d'), shadow = tint('#222830');
    const skyBlue = tint('#6b9dbc');
    const tube = mix('#b4ebdd', '#e0fff0', tone.over * .46);
    const show = (base: string, on: boolean) => mix(tint(base), base, on ? .84 * night : 0);
    const cover = (x: number, y: number, w: number, h: number, col: string) => {
      box(x, y, w, h, col);
      glass?.pane(x, y, w, h, true);
    };
    // 간판에 들어가는 작은 인쇄선과 무늬. 실제 코드나 연락처를 넣지 않는다.
    const microtype = (x: number, y: number, w: number, col: string) => {
      for (let j = 0; j < w - 1; j += 3) box(x + j, y, (j + y) % 4 ? 2 : 1, 1, col);
    };
    const pattern = (x: number, y: number, size: number) => {
      box(x, y, size, size, ivory);
      for (let j = 1; j < size - 1; j++) for (let i = 1; i < size - 1; i++) {
        if ((i * 17 + j * 23 + (i ^ j) * 13 + i * j) % 19 < 9) box(x + i, y + j, 1, 1, ink);
      }
    };

    box(0, 0, W, H, black);
    box(0, 0, W, 114, tint('#192c36'));
    const noon = tone.m >= 540 && tone.m < 1140;
    const blue = ['#2d5268', '#1c354b', '#153040', '#192d3b', '#1b4354', '#1b3243', '#16405a', '#142d3e'];
    // 하늘의 밝은 띠가 왼쪽에서 끊겼다가 가운데 유리에 다시 잡힌다. 반사색은 밤이면 약해진다.
    const sea = mix(tint('#4d9b9d'), tone.sky[1], .23);
    const broad = [0, .1, .18, .1, 0, .04, .01, .08, .12, .1, .16, .32, .22, .16, .28, .37, .24, .06, .09, .02, .08, 0, .02, .05];
    const lampBays = [[12, 14], [11, 12, 14, 15], [1, 4, 6, 7, 9, 11, 12, 14, 15], [6, 8, 12, 14], [], [14, 18, 20], [12], []];
    for (let row = 0; row < 8; row++) for (let k = 0; k < 24; k++) {
      const x = 15 * k, y = 2 + row * 14, bay = Math.floor(k / 3), floor = row < 4 ? 4 : 3;
      if (y >= 72 && x + 14 <= 122) continue;
      const a = (k * 31 + row * 17 + k * row * 7) % 23;
      const on = lit(floor, bay) && (k + row) % 4 !== 0;
      const light = lamp(floor, bay);
      const hue = mix(blue[row], k < 10 ? '#718c9e' : '#557e82', .02 + a * .009);
      const cloud = broad[k] * (row > 4 ? .29 : row === 1 ? .44 : 1);
      const reflection = mix(tint(hue), sea, (.02 + cloud + a % 4 * .025) * (1 - night));
      const amber = (.08 + .43 * night) * [.43, .24, 1, .78][row % 4];
      const color = on ? mix(reflection, light, amber) : reflection;
      box(x, y, 14, 13, color);
      // 금속 프레임과 실내 형광등은 반사로 덮이지 않도록 가장자리를 비운다.
      glass?.pane(x + 1, y + 1, 13, 12);
      // 맞은편 지붕과 수직 기둥은 얇은 유리 이음매 앞에서 끊긴다.
      const dark = mix(color, black, .36), glint = mix(color, tone.sky[2], .17);
      const step = 2 + (a % 9);
      for (let j = 0; j < 14; j += 2) {
        const u = x + j;
        const bend = (a % 5) - 2 + Math.round(1.7 * Math.sin(u * .18));
        const line = 21 + (k < 16 ? 13 : 4) + Math.floor(Math.abs(u - 183) * .11) + bend;
        const v = line - y;
        if (v >= 1 && v < 13) box(u, y + v - 1, 2, 1, glint);
        if (v < 13) {
          const start = Math.max(0, v);
          if ((u + bend + row) % 29 < 5) box(u, y + start, 2, 13 - start, dark);
          const ledge = (v + 152) % 19;
          if (ledge < 12) box(u, y + ledge, 2, 2, dark);
          if (ledge > 0 && ledge < 13) box(u, y + ledge - 1, 2, 1, mix(glint, color, .58));
        }
      }
      if (cloud > .13 && a % 4) {
        const streak = mix(color, sea, (.24 + .05 * (a % 5)) * (1 - night));
        for (let j = 0; j < 3; j++) {
          box(x + 1 + step + j, y + j * 3 + 1, 2, 5, streak);
        }
      }
      box(x, y, 1, 13, a % 3 ? mix(color, glint, .56) : dark);
      box(x + 1, y, 13, 1, a % 5 ? dark : glint);
      if (a % 3 === 1) box(x + step, y + 1, 1, 12, a % 2 ? glint : dark);
      if ((row === 1 && (k < 10 || k > 17)) || (row === 5 && k > 19)) {
        for (let j = 2; j < 14; j += 3) box(x + j, y + 1, 1, 12, dark);
      }
      if (row === 6 && k >= 14 && k <= 18) {
        cover(x, y, 14, 1, chrome);
        cover(x, y + 9, 14, 2, shadow);
        box(x + 1, y + 1, 11, 8, mix(color, skyBlue, .42));
      }
      // 유리 안의 형광등은 보는 각도와 창가의 밝기에 따라 한쪽 관만 엷게 비치기도 한다.
      if (lampBays[row].includes(k) && (on || noon)) {
        const dir = k < 10 ? 1 : k < 14 ? 0 : -1, u = x + 4 + a % 3, v = y + 2 + a % 4;
        const strength = (row === 2 ? .66 : .46) + .085 * (a % 3) + .08 * night;
        for (const gap of [0, 3]) {
          const gain = strength * (gap && a % 4 === 0 ? .36 : 1);
          const beam = mix(color, tube, gain), glow = mix(color, tube, gain * .32);
          const length = 2 + a % 2 - (gap && a % 5 === 0 ? 1 : 0);
          for (let j = 0; j < length; j++) {
            box(u + gap + dir * j - 1, v + j * 2, 3, 2, glow);
            cover(u + gap + dir * j, v + j * 2, 1, 2, beam);
          }
        }
      }
    }

    // 지모의 우윳빛 창과 노란 원호, 오른쪽 짙은 자주색 필라테스 현수막.
    cover(0, 70, 122, 42, shadow);
    const milk = mix(tint('#bbc4b1'), '#e9cb99', night * (lit(3, 0) ? .76 : .12));
    for (let x = 2; x < 120; x += 15) {
      box(x, 72, 14, 36, x < 75 ? milk : tint('#495354'));
      box(x, 72, 1, 36, chrome);
      box(x + 1, 72, 13, 9, tint('#454b4c'));
      box(x + 1, 82, 2, 25, x < 75 ? mix(milk, shadow, .15) : steel);
      if (x >= 75) {
        box(x + 1, 83, 12, 1, silver);
        box(x + 1, 85, 12, 20, mix(tint('#40535c'), ivory, .15));
        box(x + 1, 99, 12, 1, steel);
        box(x + 3, 86, 5, 1, lit(3, 1) ? ivory : chrome);
        box(x + 5, 94, 1, 13, shadow);
      }
    }
    for (let x = 0; x < 120; x++) {
      const dx = x - (x < 53 ? 15 : 96);
      if (Math.abs(dx) < 20) box(x, 106 - Math.round(Math.sqrt(400 - dx * dx)), 1, 3, tint(x < 53 ? '#e7bc36' : '#b85535'));
    }
    label('zimo', 34, 75, black, 2); label('zimo', 34, 74, ivory, 2);
    label('HAIR', 66, 76, black); label('HAIR', 66, 75, show('#f18f81', true));
    microtype(83, 77, 31, chrome);
    cover(0, 72, 11, 38, black);
    box(0, 72, 9, 37, silver);
    salonBlade(box, 4, 73, black, tint('#b12d47'), true);
    box(1, 104, 7, 5, tint('#a1253c'));
    box(2, 105, 2, 1, ivory); box(3, 106, 1, 2, ivory);
    box(5, 105, 1, 3, ivory); box(6, 105, 1, 1, ivory);
    cover(122, 66, 104, 28, black);
    box(123, 66, 102, 26, tint('#292835'));
    box(123, 66, 102, 1, steel);
    label('PILATES', 147, 75, ivory);
    microtype(127, 71, 30, silver); microtype(127, 86, 36, ivory);
    pattern(170, 69, 21);
    for (let j = 0; j < 5; j++) {
      microtype(194, 70 + j * 4, 26 + j % 2 * 3, silver);
      microtype(194, 71 + j * 4, 24, steel);
    }

    // 검은 석재 기둥으로 나뉜 2층 통창. 왼쪽은 청색 커튼, 오른쪽은 거울과 의자가 있는 미용실.
    cover(0, 110, W, 43, black);
    const marble = tint('#0c1216'), vein = tint('#303538');
    const posts = [2, 73, 144, 215, 277, 336, 360];
    for (let i = 0; i < posts.length - 1; i++) {
      const left = posts[i], right = posts[i + 1], x = left + 5, w = right - x - 4;
      const on = lit(2, i), warm = lamp(2, i);
      const edge = Math.max(0, left - 4);
      box(edge, 111, x - edge, 41, marble);
      box(x - 1, 111, 1, 39, shadow);
      for (const y of [121, 132, 144]) {
        box(edge, y, x - edge, 1, vein);
        box(left, y + 2, 1, 2, vein);
      }
      box(x, 112, w, 9, i < 3 ? tint('#aba394') : tint('#27282c'));
      for (let j = 11; j < w; j += 13) {
        box(x + j, 112, 1, 9, steel);
        box(x + j + 2, 113, 1, (i + j) % 4 + 1, tint('#857d71'));
      }
      box(x, 122, w, 29, chrome);
      const bluePane = ['#143c58', '#153953', '#134c70', '#57858f', '#102231', '#193442'][i];
      const inside = mix(tint(bluePane), warm, on ? .1 + night * .56 : .015);
      box(x + 1, 123, w - 2, 27, inside);
      glass?.pane(x + 1, 123, w - 2, 27);
      if (i < 3) {
        const length = i === 2 ? 26 : 16 + i * 3;
        box(x + 9, 123, w - 18, 2, mix(inside, shadow, .36));
        const fold = mix(inside, black, .3), edge = mix(inside, skyBlue, .18);
        for (let u = 9; u < w - 9; u += 3) {
          const h = length - (u % 7 === 0 ? 1 : 0);
          box(x + u, 123, 1, h, fold);
          if (u % 2) box(x + u + 1, 123, 1, h, edge);
        }
        if (on) box(x + 11, 124, w - 23, 1, mix(inside, warm, .55 * night));
        if (length < 26) {
          box(x + 9, 123 + length, w - 18, 27 - length, mix(inside, black, .46));
          box(x + 9, 124 + length, w - 18, 1, shadow);
          for (let j = 13; j < w - 14; j += 11) {
            box(x + j, 126 + length, 4, 2, mix(inside, black, .62));
            box(x + j, 126 + length, 3, 1, on ? mix(inside, warm, .35 * night) : shadow);
          }
        }
        if (i === 2) {
          cover(x + 29, 140, 20, 3, mix(inside, '#3a7cf7', .66));
          microtype(x + 30, 141, 18, '#90ccfc');
        }
      } else if (i === 3) {
        box(x + 10, 124, w - 20, 24, mix(inside, ivory, .42));
        box(x + 10, 124, w - 20, 2, on ? ivory : chrome);
        for (const u of [x + 14, x + 30]) {
          box(u, 125, 10, 12, steel); box(u + 1, 126, 8, 10, inside);
          box(u, 139, 10, 5, ink); box(u + 4, 144, 2, 4, ink); box(u + 1, 147, 8, 1, steel);
          box(u + 1, 139, 8, 1, chrome);
          box(u + 2, 135, 3, 3, steel); box(u + 7, 132, 1, 5, silver);
          box(u - 1, 141, 2, 2, steel); box(u + 9, 141, 2, 2, steel);
        }
      } else {
        const slate = mix(inside, skyBlue, .23);
        for (let u = 10; u < w - 11; u += 4) {
          box(x + u, 125 + Math.floor((w - u) / 10), 4, 1, slate);
          box(x + u, 138 + Math.floor(u / 4), 4, 2, slate);
          box(x + u, 142 + Math.floor(u / 6), 2, 1, slate);
        }
        cover(x + 12, 123, 1, 27, black);
      }
      if (w > 25) for (const u of [x + 7, x + w - 10]) {
        cover(u, 122, 3, 29, chrome);
        cover(u === x + 7 ? x + 1 : u + 3, 134, 6, 1, steel);
        cover(u + 2, 122, 1, 29, shadow);
      }
      box(x, 150, w, 1, chrome); box(x, 151, w, 1, tint('#423e39'));
    }
    cover(218, 111, 57, 11, tint('#181b22')); label('# 홍대 hair', 246, 112, ivory);
    cover(280, 111, 55, 11, black);
    label('정다연', 295, 113, silver); label('HAIR', 320, 114, show('#d65a66', true));

    // 차양 위 13점은 각 가게의 간판, 아래 22점은 진열장과 출입문이다.
    const litSign = (i: number, color: string) => show(color, p.open(i));
    const red = tint('#9d2932'), yellow = litSign(3, '#ffc848');
    // 문 위 고정창과 아래 미닫이 유리의 창틀이 서로 독립되어 있다.
    const door = (x: number, w: number, i: number) => {
      if (!p.open(i)) return;
      const frame = tint('#504b49'), handle = tint('#beafa0');
      const shop = mix(tint('#18222b'), '#b47749', night * .48);
      box(x, 168, w, 22, black);
      box(x + 1, 169, w - 2, 5, mix(shop, steel, .37));
      box(x + 1, 171, w - 2, 1, frame);
      box(x + 1, 174, w - 2, 15, shop);
      box(x + 1, 175, 1, 13, frame);
      box(x + 2, 175, w - 5, 1, mix(shop, steel, .38));
      box(x + 1, 187, w - 2, 2, frame);
      box(x + w - 3, 180, 1, 4, handle);
      box(x + w - 4, 181, 1, 2, shadow);
      box(x, 190, w, 1, chrome);
    };
    box(0, 152, W, 40, shadow);
    for (let i = 0; i < calliopeEdges.length - 1; i++) {
      const left = calliopeEdges[i], right = calliopeEdges[i + 1], w = right - left;
      const on = p.open(i);
      const interior = on ? mix(tint('#18252d'), '#f0b870', night * .55) : tint('#383d46');
      box(left + 1, 166, w - 2, 25, black);
      box(left + 2, 169, w - 4, 20, interior);
      if (!on) {
        // 문을 닫은 가게에는 가로 줄눈이 있는 셔터가 내려온다.
        for (let y = 170; y < 188; y += 2) box(left + 2, y, w - 4, 1, tint('#555762'));
      } else {
        box(left + 3, 168, w - 6, 5, mix(interior, steel, .38));
        box(left + 4, 170, w - 8, 1, litSign(i, '#ffe3b1'));
        box(left + 2, 172, w - 4, 2, black);
        for (let u = left + 3; u < right - 7; u += 8) {
          box(u, 177, 7, 1, steel);
          box(u, 183, 7, 1, shadow);
          box(u + 1, 175, 2, 2, chrome); box(u + 4, 174, 2, 3, red);
          box(u + 1, 180, 5, 3, mix(interior, ivory, .34));
        }
      }
      for (let u = left + 3; u < right - 3; u += 17) {
        box(u, 168, 1, 22, chrome);
        box(u + 1, 168, 1, 22, shadow);
      }
      box(left + 2, 190, w - 4, 1, steel);
    }
    // 김가네의 흰 기둥과 작은 조리대, 옆 가게의 가로로 긴 나무 간판.
    box(0, 153, 73, 14, litSign(0, '#cecac0'));
    box(0, 152, 73, 1, tint('#a97a4c'));
    box(15, 155, 10, 10, litSign(0, '#cca24d'));
    label('김家네', 20, 155, black); microtype(51, 157, 15, steel);
    box(0, 167, 10, 25, silver); box(38, 167, 3, 24, chrome);
    box(11, 183, 26, 7, chrome); microtype(15, 185, 15, shadow);
    door(41, 14, 0);
    box(42, 176, 2, 6, ivory);
    box(74, 153, 70, 14, litSign(1, '#a39884'));
    for (let y = 154; y < 167; y += 3) box(74, y, 70, 1, tint('#89806e'));
    for (let x = 79; x < 144; x += 12) box(x, 153, 1, 14, tint('#716d64'));
    label('つける', 120, 155, black); microtype(84, 159, 21, black);
    box(75, 164, 9, 3, litSign(1, '#ffdb6b'));
    box(78, 168, 5, 22, steel); box(137, 168, 5, 22, steel);
    door(84, 12, 1); door(96, 11, 1);
    if (p.open(1)) {
      box(107, 178, 20, 11, black);
      box(107, 179, 18, 4, mix(tint('#39291f'), '#b17540', night * .68));
      box(109, 178, 6, 2, shadow); box(121, 178, 4, 4, shadow);
      box(107, 184, 20, 2, tint('#916b4f'));
      box(107, 186, 20, 1, tint('#664934'));
    }
    box(128, 170, 7, 14, ivory);
    for (let y = 172; y < 182; y += 3) box(129, y, 4, 1, red);

    // 홍대 SMART 옆 파란 간판, 붉은 매대와 안내문.
    box(145, 153, 70, 13, litSign(2, '#e8e7de'));
    label('홍대 SMART', 170, 154, tint('#364e50'));
    microtype(167, 164, 22, steel);
    box(195, 153, 20, 13, litSign(2, '#246598'));
    box(197, 156, 5, 3, red); microtype(204, 156, 10, ivory); microtype(198, 162, 15, silver);
    box(145, 168, 5, 22, red); box(178, 168, 4, 22, red);
    if (p.open(2)) {
      box(150, 170, 28, 4, litSign(2, '#db7246')); microtype(153, 172, 20, ivory);
      box(151, 179, 26, 6, litSign(2, '#b23754')); microtype(156, 181, 16, ivory);
      box(151, 185, 26, 1, tint('#6c2334'));
      box(155, 186, 16, 2, black); box(175, 184, 2, 5, red);
    }
    for (const x of [184, 200]) {
      box(x, 170, 11, 18, red); box(x + 1, 172, 9, 11, silver);
      for (let y = 174; y < 183; y += 3) microtype(x + 2, y, 7, black);
    }

    // 복권 판매점과 분홍색 간판. 문 양옆의 노란 테두리와 사진 메뉴판.
    box(215, 153, 40, 13, litSign(3, '#333a40')); label('복권판매점', 235, 155, litSign(3, '#fbf4e1'));
    box(216, 166, 38, 2, red);
    for (const x of [217, 233, 251]) box(x, 169, 2, 21, yellow);
    box(220, 173, 10, 5, tint('#1d487b')); microtype(221, 175, 8, yellow);
    box(236, 173, 14, 8, yellow); microtype(238, 175, 11, red); microtype(238, 178, 9, ink);
    box(255, 153, 81, 13, litSign(4, '#edcadb'));
    label('네일', 267, 154, tint('#845067')); microtype(259, 164, 18, steel);
    label('짱!주먹밥', 309, 154, litSign(4, '#c33346')); microtype(299, 164, 23, red);
    door(255, 13, 4); door(268, 14, 4); door(284, 14, 4);
    box(282, 168, 2, 22, silver); box(298, 169, 2, 21, steel);
    box(284, 176, 11, 6, black); microtype(285, 178, 9, ivory);
    for (let y = 169; y < 189; y += 7) for (let x = 303; x < 334; x += 8) {
      box(x, y, 8, 7, litSign(4, '#f4e5cf'));
      box(x + 1, y + 1, 6, 3, tint((x + y) % 3 ? '#af7350' : '#a94f49'));
      box(x + 2, y + 1, 2, 1, ivory); box(x + 2, y + 5, 4, 1, steel);
    }
    box(337, 153, 23, 13, litSign(5, '#ffddd6'));
    for (let x = 338; x < 360; x += 3) { box(x, 153, 1, 3, red); box(x, 163, 1, 3, red); }
    label('DOG', 348, 156, litSign(5, '#a9263f'));
    door(341, 14, 5);
    box(339, 168, 2, 22, red); box(355, 168, 2, 22, red);
    microtype(342, 172, 12, ivory);
    microtype(344, 178, 7, red);
  } else if (front === 'corner') {
    paintCorner(c, tone, mix, false, glass);
  } else if (front === 'brickWing') {
    box(0, 0, W, H, tint('#a35e4c'));
    for (let y = 1; y < H; y += 4) {
      box(0, y, W, 1, tint('#8a534d'));
      for (let x = y % 8; x < W; x += 9) box(x, y, 1, 4, tint('#8e564b'));
    }
    for (let y = 8; y < H; y += 25) {
      windows(117, y, 14, 3, y);
      box(112, y + 19, 52, 4, silver);
      pane(69, y + 2, 13, 13, '#394b64', lit(y, 2) ? lamp(y, 2) : undefined);
      box(96, y + 4, 8, 8, ink);
    }
  } else {
    // 미술학원 대형 광고판. 실제 인물 사진 대신 연필과 종이의 도트 그림을 쓴다.
    box(0, 0, W, H, tint('#c7bbac'));
    box(2, 3, 163, 65, tint('#dbe0e5'));
    for (let x = 3; x < 126; x += 12) {
      box(x, 3, 1, 64, tint('#acb2c0'));
      box(x + 1, 3, 1, 64, ivory);
      box(x + 2, 9 + x % 5, 9, 11, tint('#ced7df'));
      box(x + 2, 22 + x % 5, 9, 3, tint('#e6eaee'));
    }
    box(2, 67, 122, 2, steel);
    for (let y = 75; y < 168; y += 8) box(0, y, 125, 1, tint('#958f86'));
    for (let j = 0; j < 3; j++) {
      box(8, 38 + j * 7, 25 - j * 6, 2, ink);
      box(8, 41 + j * 7, 13 + j * 4, 1, steel);
    }
    box(59, 44, 61, 19, tint('#ccd3d9'));
    label('C&C', 78, 50, ink, 2);
    label('미술', 104, 49, ink);
    box(3, 69, 51, 98, tint('#cbcfd8')); box(59, 69, 60, 98, tint('#e7e7e7'));
    box(3, 69, 51, 2, steel); box(59, 69, 60, 2, steel);
    box(126, 4, 40, 116, tint('#5a4863'));
    // 같은 비율로 그린 학원 수채화 포스터. 말아 올린 종이와 비스듬히 놓인 연필.
    for (let j = 0; j < 55; j++) {
      const x = 131 + Math.floor(j / 7);
      box(x, 20 + j, 24, 1, tint('#bba6ae'));
      box(x, 20 + j, 7, 1, tint('#dbbda7'));
      if (j < 19) box(x, 20 + j, Math.floor((20 - j) * .67), 1, ivory);
    }
    for (let i = 0; i < 66; i++) {
      const x = 157 - Math.floor(i / 3);
      box(x, 14 + i, 6, 1, tint('#f1b277'));
      box(x + 4, 14 + i, 2, 1, tint('#bd554e'));
    }
    for (let i = 0; i < 7; i++) box(135, 80 + i, 6 - Math.floor(i * .8), 1, i < 4 ? ivory : ink);
    label('ART', 146, 103, ivory);
    for (let x = 8; x < 53; x++) box(x, 108 - Math.round(Math.sqrt(529 - (x - 30) ** 2)), 1, 12, tint('#424767'));
    box(7, 125, 44, 4, ink);
    label('C&C', 87, 88, ink, 2); label('미술', 90, 100, ink);
    for (let y = 117; y < 149; y += 6) box(69, y, 40 - y % 5 * 3, 2, steel);
    label('CLASS', 29, 115, ink);
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++)
      if ((x * 5 + y * 3 + x * y) % 9 < 4) box(107 + x, 139 + y, 1, 1, ink);
    for (let j = 0; j < 4; j++) box(10, 133 + j * 4, 29 + j * 3, 1, steel);
    for (const x of [8, 36, 92]) {
      box(x, 150, 13, 18, steel);
      box(x + 1, 151, 11, 15, ivory);
      box(x + 2, 152, 9, 3, ink);
      for (let j = 0; j < 3; j++) box(x + 2, 158 + j * 2, 7, 1, steel);
    }
    label('CLASS', 146, 92, ivory);
    box(120, 122, 48, 46, tint('#472f36'));
    box(120, 122, 48, 6, tint('#684237'));
    box(124, 125, 14, 1, ivory);
    label('C&C', 144, 130, ivory);
    pane(128, 142, 31, 26, '#36445c', p.open(0) ? '#ffdda8' : undefined);
    box(142, 142, 2, 26, ink); box(128, 151, 31, 1, ink);
    box(131, 154, 8, 6, ivory); box(147, 154, 8, 6, silver);
    glass?.pane(128, 151, 31, 10, true);
  }
  if (tone.wet) { c.globalAlpha = .14; box(0, 0, W, H, '#1c2733'); c.globalAlpha = 1; }
}

// 남쪽 좁은 입구와 모서리의 세로 안내판. 한 안내판의 여러 층을 같은 도트 그림에 넣는다.
export const plateSizes = { gap: [46, 17], corner: [26, 137], hair: [26, 61] } as const;
export type Plate = keyof typeof plateSizes;
export function paintPlate(c: CanvasRenderingContext2D, name: Plate): void {
  const [w, h] = plateSizes[name];
  const rect = (x: number, y: number, width: number, height: number, fill: string) => {
    c.fillStyle = fill;
    c.fillRect(x, y, width, height);
  };
  const print = (s: string, y: number, color: string) => {
    const { pts, w: width } = signDots(s)!;
    for (let j = 0; j < pts.length; j += 2) rect(Math.floor((w - width) / 2) + pts[j], y + pts[j + 1], 1, 1, color);
  };
  const paper = '#ece9dd', dark = '#21252e', red = '#ad3c4b';
  rect(0, 0, w, h, paper);
  rect(0, 0, 1, h, '#989390'); rect(w - 1, 0, 1, h, '#aaa6a2');
  if (name === 'gap') {
    print('스크린야구', 4, red);
    rect(6, 14, 34, 1, '#8c7764');
  } else if (name === 'hair') {
    rect(1, 0, w - 2, h, dark);
    print('홍대', 5, paper); print('HAIR', 16, paper);
    rect(4, 25, 17, 1, '#91898d'); rect(1, 29, w - 2, 1, paper);
    rect(8, 31, 10, 5, red); print('정다연', 38, paper); print('HAIR', 49, '#dc655d');
    rect(6, 58, 15, 1, '#bdaead');
  } else {
    // 파노라마의 오른쪽 안내판은 높이 약 1/3에 붉은 원형 표식이 들어간다.
    for (const y of [23, 40, 61, 78, 95, 123]) rect(1, y, w - 2, 1, '#797676');
    print('정다연', 3, dark); print('HAIR', 14, dark);
    print('홍대', 26, dark);
    for (let j = 0; j < 2; j++) rect(5, 36 + j * 2, 12 + j * 2, 1, '#786a68');
    rect(1, 41, w - 2, 20, '#b52645');
    rect(7, 44, 12, 14, paper); rect(5, 46, 16, 10, paper);
    print('60', 47, red);
    print('DOG', 65, red);
    rect(6, 74, 14, 1, '#c2a39b');
    rect(1, 79, w - 2, 16, '#72aeab');
    for (let j = 0; j < 5; j++) rect(7 + j, 81 + j * 2, 9, 2, j % 2 ? '#d4e3dc' : '#cfaf7c');
    print('zimo', 99, dark); print('HAIR', 108, red);
    rect(4, 118, 18, 1, '#cebbac');
    print('홍대', 126, dark);
  }
}
