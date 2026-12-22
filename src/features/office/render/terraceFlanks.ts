import { signDots } from './terraceLettering.ts';
import type { TerraceTone } from './terraceSky.js';
import { terraceLightEnabled } from './terraceVariant.ts';

type FlankLot = { seed: number; floors: number; wall: string; front?: string };

/** 도로에서 확인한 면은 가게의 정면과 같은 층에 맞춘다. 보이지 않는 뒷골목은 주변의 재료와 설비로 재구성했다.
 * +X면은 그림 오른쪽이 와우산로23길, -X면은 왼쪽이 길이다. 후면에서는 방향 인자를 쓰지 않는다. */
export function paintSeogyoFlank(
  c: CanvasRenderingContext2D, lot: FlankLot, tone: TerraceTone, rear: boolean,
  mix: (a: string, b: string, t: number) => string, face: 1 | -1,
): void {
  const { width: W, height: H } = c.canvas;
  const { seed, floors, front } = lot;
  const tint = (col: string) => tone.tint(col, .7);
  const ink = tint('#252839'), metal = tint('#686978'), frame = tint('#aaa9a6'), paper = tint('#ede7d9');
  const wall = tint(mix(lot.wall, '#343745', rear ? .22 : .16));
  const joint = mix(wall, ink, .23), rim = mix(wall, paper, .27);
  const glass = tint('#445875'), blue = tint('#265877'), sky = tint('#8baabe');
  const night = tone.n, lit = terraceLightEnabled();
  const minute = ((tone.m % 1440) + 1440) % 1440;
  const evening = minute < 360 ? minute + 1440 : minute;
  const salt = seed * 7 + (rear ? 0 : face);
  function sample(x: number, y: number) {
    let n = Math.imul(x + salt * 31, 0x45d9f3b) ^ Math.imul(y + salt, 0x27d4eb2d);
    n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
    return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
  }
  // 전체를 불투명한 벽으로 채우고 정수 격자 안에서만 그린다. 날씨가 바뀌어도 이전 그림이 비치지 않는다.
  c.globalAlpha = 1;
  function box(x: number, y: number, w: number, h: number, color: string) {
    const left = Math.max(0, x), top = Math.max(0, y);
    const right = Math.min(W, x + w), bottom = Math.min(H, y + h);
    if (right <= left || bottom <= top) return;
    c.fillStyle = color;
    c.fillRect(left, top, right - left, bottom - top);
  }
  function text(s: string, cx: number, y: number, col: string) {
    const dots = signDots(s);
    if (!dots) return;
    const x = Math.floor(cx - dots.w / 2);
    for (let i = 0; i < dots.pts.length; i += 2) box(x + dots.pts[i], y + dots.pts[i + 1], 1, 1, col);
  }
  function brick(base: string, height: number) {
    const mortar = mix(base, ink, .19), worn = mix(base, paper, .09);
    box(0, 0, W, height, base);
    for (let y = 2; y < height; y += 3) {
      box(0, y, W, 1, mortar);
      for (let x = y % 2 ? 1 : 5; x < W; x += 9) {
        box(x, y - 2, 1, 2, mortar);
        if (sample(x, y) < .17) box(x + 1, y - 2, 7, 1, worn);
      }
    }
  }
  // 같은 창은 매분 같은 조명 색을 갖는다. 가게가 닫힌 뒤에는 층마다 다른 시각에 불이 꺼진다.
  function pane(x: number, y: number, w: number, h: number, cold = glass, always = false) {
    const k = sample(x, y), end = 1240 + sample(y, x) * 315;
    const occupied = always ? 1 : k < .06 ? .52 : k > .55 ? 0 : Math.max(0, Math.min(1, (end - evening) / 18));
    const warmth = k < .32 || always ? '#ffd7a0' : '#b6cde0';
    const strength = night * occupied;
    const paneColor = strength ? mix(cold, warmth, strength * .82) : cold;
    box(x, y, w, h, paneColor);
    box(x, y, w, 1, mix(paneColor, ink, .33));
    if (w > 3) box(x, y + 1, 1, h - 1, mix(paneColor, paper, .22));
    if (lit && strength > .03) box(x, y + h, w, 1, mix(metal, warmth, strength * .54));
  }
  function pipe(x: number, y = 2) {
    box(x, y, 3, H, ink); box(x, y, 1, H, frame); box(x + 1, y, 1, H, metal);
    for (let j = y + 7; j < H; j += 13) box(x - 1, j, 4, 1, ink);
  }
  function fan(x: number, y: number) {
    box(x - 1, y + 1, 10, 6, metal); box(x, y, 8, 6, frame);
    box(x + 1, y + 1, 4, 4, ink); box(x + 2, y + 2, 2, 2, metal);
    box(x + 6, y + 1, 1, 4, metal); box(x, y, 8, 1, paper);
  }
  box(0, 0, W, H, wall);

  if (!rear && front === 'corner' && face === 1) {
    // CU의 낮은 벽. 도로 쪽 끝으로 이어지는 보라색 띠와 계단, 위쪽의 열어 둔 여닫이창.
    brick(tint('#9c5d50'), 13);
    const stone = tint('#cac6be'), green = tint('#6d9fa0');
    box(0, 13, W, H, stone);
    for (let y = 14; y < H; y += 5) box(0, y, W, 1, frame);
    for (let x = 3; x < W; x += 8) box(x, 14, 1, H, frame);
    for (const x of [1, 11, 21]) {
      box(x, 16, 9, 10, ink);
      pane(x + 1, 17, 7, 8, green);
      box(x, 20, 9, 1, ink); box(x + 4, 17, 1, 8, ink);
      box(x, 24, 4, 1, metal);
    }
    box(11, 20, 6, 6, paper); box(12, 22, 4, 1, tint('#a15e48'));
    box(0, 27, W, 9, mix(tint('#653ca1'), '#9256c5', night * .78));
    const lime = mix(tint('#93c240'), '#c4f064', night * .9);
    box(1, 30, 6, 3, lime); box(21, 30, 11, 3, lime);
    text('CU', 14, 28, '#fff7df');
    box(0, 36, W, 1, ink);
    for (const x of [2, 10, 18, 25]) pane(x, 37, 6, 8, green, true);
    box(10, 39, 4, 4, tint('#9f71a7')); box(11, 40, 2, 1, paper);
    box(0, 44, 23, 5, metal);
    for (let x = 2; x < 22; x += 3) box(x, 45 + x % 2, 2, 2, frame);
    for (let i = 0; i < 3; i++) box(23 + i * 2, H - 1 - i * 2, 9 - i * 2, 1, frame);
    return;
  }

  if (!rear && front === 'calliope') {
    // +X는 야구장 입구 위의 파란 유리와 금빛 원호, -X는 골목 쪽의 검은 석재와 계단실이다.
    const gap = face === 1, start = gap ? 16 : 0, end = gap ? W : W - 14;
    const gold = mix(tint('#f6af37'), '#ffcb63', night * .8);
    box(start, 0, end - start, H, ink);
    for (let x = start; x < end; x += 8) {
      for (let y = 2; y < H - 44; y += 7) {
        const reflection = gap ? (y < 16 + (x % 19) ? tint('#3b749d') : blue)
          : tint(y > 30 + (x % 13) ? '#27364e' : '#28435f');
        pane(x, y, 7, 6, reflection);
        if (sample(x, y) < .25) box(x + 5, y + 1, 1, 4, sky);
      }
      pane(x, H - 35, 7, 15, gap ? blue : glass);
      box(x, H - 35, 1, 15, frame);
    }
    box(start, H - 40, end - start, 4, frame);
    box(start, H - 19, end - start, 3, paper);
    const shaft = gap ? 0 : W - 13;
    for (let f = 0; f < 5; f++) {
      const y = 3 + f * 16;
      box(shaft, y, 13, 14, frame);
      pane(shaft + 1, y + 1, 11, 9, glass);
      for (let j = 1; j < 13; j += 3) box(shaft + j, y + 6, 1, 5, metal);
      box(shaft, y + 6, 13, 1, frame);
    }
    if (gap) {
      box(start, H - 57, W - start, 16, tint('#697b78'));
      for (let x = start; x < W; x += 7) box(x, H - 57, 1, 16, frame);
      for (let x = -9; x <= 9; x++) {
        const r = Math.round(Math.sqrt(81 - x * x));
        box(37 + x, H - 54 + r, 1, 2, gold);
        box(24 + x, H - 42 - r, 1, 2, gold);
      }
      box(W - 18, H - 56, 18, 9, ink); text('zimo', W - 9, H - 55, paper);
      box(0, H - 16, W, 3, tint('#559d84'));
      for (let x = 0; x < W; x += 9) {
        box(x, H - 13, 2, 13, tint('#76b697'));
        pane(x + 2, H - 13, 7, 10);
      }
      // 좁은 차양 뒤로 들어가는 스크린야구장 덕트. 간판은 모서리 앞에 입체로 달린다.
      for (const x of [8, 12, 16]) {
        box(x - 1, H - 23, 3, 18, metal); box(x, H - 23, 1, 18, frame);
        box(x, H - 25, 4, 2, frame); box(x + 3, H - 25, 1, 2, ink);
        for (const y of [H - 20, H - 12]) box(x - 1, y, 3, 1, ink);
      }
      box(W - 18, H - 15, 18, 6, paper); box(W - 16, H - 13, 13, 2, tint('#b84037'));
    } else {
      // 골목에서 보이는 검은 통유리, 반사되는 맞은편 창, 지모의 층별 안내가 붙은 계단.
      const black = tint('#1f2b40'), ruby = mix(tint('#b92f36'), '#ef6253', night * .55);
      box(0, H - 56, end, 56, ink);
      for (const y of [H - 54, H - 37]) {
        for (let x = 1; x < end - 7; x += 9) {
          pane(x, y, 8, 14, black);
          for (let j = 1; j < 6; j++) box(x + j, y + 9 - j, 1, 2, glass);
        }
        box(1, y, end - 2, 1, metal);
      }
      box(5, H - 39, 31, 2, frame);
      for (let x = 9; x < 35; x += 5) box(x, H - 39, 2, 1, paper);
      text('zimo', 11, H - 22, paper); text('HAIR', 33, H - 22, ruby);
      box(1, H - 14, 40, 1, frame);
      const strips = [frame, ruby, metal, paper, tint('#9cab48'), gold];
      for (let j = 0; j < strips.length; j++) {
        const y = H - 12 + 2 * j;
        box(5 - Math.floor(j / 2), y, 10 + j, 1, metal);
        box(7 - Math.floor(j / 2), y, 6 + j, 1, strips[j]);
        box(16 + Math.floor(j / 2), y, 1, 2, frame);
      }
      for (let x = 21; x < end - 6; x += 8) pane(x, H - 12, 6, 11, black);
      box(21, H - 11, 10, 2, paper); box(21, H - 9, 10, 1, ruby);
      box(37, H - 13, 2, 13, ruby); box(48, H - 13, 2, 13, ruby);
      box(40, H - 15, 12, 3, ruby); box(42, H - 14, 7, 1, gold);
      pipe(W - 4);
    }
    return;
  }

  if (!rear && front === 'academy' && face === -1) {
    // 와우산로23길에서 본 미술학원 측면. 가는 베이지 타일과 뒤쪽의 환기창 세 쌍.
    // 오른쪽 아래 실외기는 마당 안에 따로 서 있으므로 벽에는 전선과 낙서만 찍는다.
    const tile = tint(tone.wet ? '#a99b8a' : '#c6b9a6');
    const grout = mix(tile, metal, .28), scuff = mix(tile, paper, .24);
    box(0, 0, W, H, tile);
    for (let y = 2; y < H; y += 2) box(0, y, W, 1, grout);
    for (let x = 1; x < W; x += 4) {
      box(x, 0, 1, H, grout);
      for (let y = 5; y < H; y += 8) if (sample(x, y) < .39) box(x + 1, y, 3, 1, scuff);
    }
    box(0, 0, W, 2, paper); box(0, 2, W, 2, metal);
    box(0, 4, W, 2, ink); box(0, H - 3, W, 3, metal);
    for (const y of [18, 36, 54]) {
      for (const x of [W - 22, W - 14]) {
        const w = y === 18 && x === W - 14 ? 9 : 5;
        box(x - 1, y - 1, w + 1, 6, metal);
        box(x, y, w, 5, ink);
        for (let v = 1; v < w; v += 2) box(x + v, y, 1, 4, tint('#444146'));
        box(x - 1, y + 5, w + 1, 1, scuff);
      }
    }
    // 공터 입구에서 이어지는 검은 배관과 접속함, 청색/황토색 벽화.
    const tagBlue = tint('#325773'), ochre = tint('#b4974f'), faded = tint('#748fa1');
    box(2, H - 15, 2, 14, ink); box(0, H - 16, 5, 1, ink);
    for (let i = 0; i < 8; i++) box(4 + i, H - 16 + i, 1, 2, ink);
    box(11, H - 9, W - 14, 1, ink);
    box(8, H - 11, 5, 7, frame); box(9, H - 10, 3, 1, tint('#994c46'));
    box(W - 4, H - 18, 1, 18, metal); box(W - 3, H - 18, 1, 18, paper);
    for (let x = 12; x < 38; x++) {
      const y = H - 18 + Math.round(Math.sin(x * .92));
      const pigment = x < 25 ? tagBlue : ochre;
      box(x, y, 1, 4 + x % 3, pigment);
      if (x % 4) box(x, y + 1, 1, 2, x < 25 ? faded : scuff);
      if (x % 5 === 1) box(x, y - 2, 1, 2, pigment);
    }
    for (let x = 14; x < 46; x++) {
      const offset = Math.round(Math.cos(x * .7) * 2);
      box(x, H - 8 + offset, 1, 1, ink);
      box(x, H - 4 + offset, 1, 1, metal);
      if (x % 6 === 2) box(x, H - 8 + offset, 1, 4, ink);
    }
    return;
  }

  // 몰탈 줄눈을 층마다 되풀이하지 않고 엇갈리게 찍는다. CU 뒤편은 흰 패널과 붉은 벽돌이 맞닿는다.
  const tower = floors >= 12, wing = front === 'brickWing' || seed === 39;
  const brickWall = wing || [7, 11, 16, 35].includes(seed);
  const stairLeft = rear ? seed % 2 === 0 : face === (seed % 2 ? 1 : -1);
  const stair = stairLeft ? 4 : W - 13;
  if (brickWall) brick(wall, H);
  else {
    for (let x = 4; x < W; x += tower ? 25 : 16) box(x, 0, 1, H, joint);
    if (!tower) for (let y = 7; y < H; y += 8) box(0, y, W, 1, joint);
  }
  if (wing && !rear && face === 1) {
    box(0, H - 31, W, 31, tint('#b9bab6'));
    for (let x = 0; x < W; x += 9) box(x, H - 31, 1, 31, frame);
    box(0, H - 32, W, 2, metal);
  }
  const floorH = H / floors;
  const span = W - 20, bays = Math.max(1, Math.floor(span / (tower ? 18 : 21)));
  const bay = span / bays;
  const begin = stairLeft ? 16 : 4;
  const balcony = !rear && (tower || seed === 13 || seed === 14 || wing && face === -1);
  box(stair - 1, 0, 11, H, joint);
  for (let f = 0; f < floors; f++) {
    const y = Math.round(f * floorH);
    const base = Math.round((f + 1) * floorH);
    if (!brickWall) box(0, y, W, 1, joint);
    if (f !== floors - 1) {
      pane(stair, y + 7, 8, 6);
      box(stair + 3, y + 7, 1, 6, metal);
      box(stair - 1, y + 13, 10, 1, rim);
    }
    for (let k = 0; k < bays; k++) {
      const x = begin + Math.floor(k * bay), w = Math.floor(bay) - 3;
      if (!balcony && k && sample(k, f) < (rear ? .12 : .3)) continue;
      const width = balcony ? w : Math.min(w, wing ? 8 : 12);
      box(x, y + 3, width, 10, ink);
      pane(x + 1, y + 4, width - 2, 8, wing ? blue : glass);
      box(x + Math.floor(width / 2), y + 4, 1, 8, metal);
      if (balcony) {
        box(x, y + 9, width, 4, mix(glass, sky, .53));
        box(x, y + 9, width, 1, frame);
        for (let j = 3; j < width; j += 6) box(x + j, y + 10, 1, 3, metal);
        box(x - 1, y + 13, width + 2, 2, rim);
      } else {
        box(x - 1, y + 13, width + 2, 1, frame);
        if (w >= 18 && sample(k + 13, f) < .44) fan(x + w - 7, y + 9);
      }
    }
    if (balcony) box(begin - 1, base - 1, span, 1, metal);
  }
  // 계단실 아래의 철문과 노출 배관. 후면에서만 실외기를 한 줄 더 보인다.
  pipe(stairLeft ? W - 4 : 1);
  box(stair - 1, H - 14, 10, 14, ink); box(stair, H - 13, 8, 13, metal);
  box(stair + 1, H - 12, 6, 4, glass); box(stair + 6, H - 6, 1, 2, frame);
  box(stair + 2, H - 15, 4, 1, mix(paper, '#ffdc98', night));
  if (rear) {
    const duct = stairLeft ? 17 : W - 26;
    for (let i = 0; i < 2; i++) fan(duct, H - 9 - i * 7);
    box(duct - 2, H - 16, 1, 16, metal);
  }
  box(0, H - 2, W, 2, joint);
  box(0, 0, W, 2, tone.snow ? tint('#e1edfa') : rim);
  box(0, 2, W, 1, metal);
}
