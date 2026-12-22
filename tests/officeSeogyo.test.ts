import test from 'node:test';
import assert from 'node:assert/strict';
import { TerraceGlazing } from '../src/features/office/render/terraceGlazing.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';
import { calliopeEdges, calliopeLightX, paintStreetFront, paintPlate, plateSizes, streetSheets } from '../src/features/office/render/terraceSeogyo.ts';
import type { Plate } from '../src/features/office/render/terraceSeogyo.ts';
import { signDots } from '../src/features/office/render/terraceLettering.ts';

test('가게 조명은 칼리오페의 가게 폭과 좌우 방향을 따라 각 입구 중앙에 놓인다', () => {
  const x0 = -7.35, x1 = 10.65;
  assert.equal(calliopeEdges.at(-1), streetSheets.calliope[0]);
  const centers = [37, 109.5, 180.5, 235, 295.5, 348.5];
  for (const [i, at] of centers.entries()) {
    const projected = (x1 - calliopeLightX(x0, x1, i)) * streetSheets.calliope[0] / (x1 - x0);
    assert.ok(Math.abs(projected - at) < 1e-8);
  }
});

function paintLog() {
  const dots: string[] = [];
  const c = {
    globalAlpha: 1, fillStyle: '',
    fillRect(x: number, y: number, w: number, h: number) {
      dots.push([x, y, w, h, this.fillStyle, this.globalAlpha].join(','));
    },
  };
  return { dots, ctx: c as unknown as CanvasRenderingContext2D };
}

test('서교동 안내판과 가게 글씨는 브라우저가 없어도 도트로 읽을 수 있다', () => {
  for (const label of ['# 홍대 hair', '60']) assert.ok(signDots(label)?.pts.length);
  for (const word of ['김家네','つける','홍대 SMART','짱!주먹밥','복권','복권판매점','정다연','# 홍대 HAIR','네일','3F','C&C','미술','PILATES','zimo HAIR','CU','DOG','스크린야구']) {
    const glyph = signDots(word);
    assert.ok(glyph && glyph.pts.length && glyph.h <= 9, word);
  }
  for (const name of Object.keys(plateSizes) as Plate[]) {
    const { dots, ctx } = paintLog();
    paintPlate(ctx, name);
    assert.ok(dots.length > 25);
    const [width, height] = plateSizes[name];
    for (const dot of dots) {
      const [x, y, w, h] = dot.split(',').map(Number);
      assert.ok(x >= 0 && y >= 0 && x+w <= width && y+h <= height, name + ' ' + dot);
    }
    if (name === 'corner') {
      const bands = dots.filter(dot => dot.includes('#b52645')).map(dot => dot.split(',').slice(0, 4).map(Number));
      assert.equal(bands.length, 1);
      const [x, y, span, rise] = bands[0];
      assert.ok(x <= 2 && span >= width * .85);
      assert.ok(y / height > .28 && (y + rise) / height < .47);
    }
  }
});

test('칼리오페는 같은 조명에서 안정적으로 그려지고, 유리 반사는 가게 간판을 덮지 않는다', () => {
  const [w, h] = streetSheets.calliope;
  const glass = new TerraceGlazing(w, h);
  function draw(minutes: number) {
    const { ctx, dots } = paintLog();
    const tone = districtLight(minutes, 'sun', 11);
    glass.begin(tone);
    paintStreetFront(ctx, 'calliope', {
      tone, glass, lit: (_, k) => k % 2 === 0, lamp: () => '#fdb889',
      open: i => i !== 3, mix: (a, b, t) => t > .5 ? b : a,
    });
    assert.equal(ctx.globalAlpha, 1);
    return dots;
  }
  try {
    const dusk = draw(1018);
    assert.deepEqual(draw(1018), dusk);
    const mask = glass.mask.image.data!;
    const at = (x: number, y: number) => mask[(h - y - 1) * w + x];
    assert.ok(at(5, 8) > 0);
    assert.equal(at(22, 84), 0);
    assert.equal(at(154, 92), 0);
    assert.equal(at(276, 158), 0);
    // 쇼룸과 커튼은 유리 뒤에 있고 돌출 간판, 검은 석재, 창틀은 유리 앞이다.
    assert.ok(at(239, 136) > 0);
    assert.ok(at(165, 133) > 0);
    assert.equal(at(4, 79), 0);
    assert.equal(at(131, 70), 0);
    assert.ok(at(130, 98) > 0);
    for (const [x, y] of [[109, 107], [172, 90], [225, 121], [144, 134], [156, 128], [314, 121], [227, 158]]) {
      assert.equal(at(x, y), 0, x + ',' + y);
    }
    assert.notDeepEqual(draw(1200), dusk);
  } finally { glass.mask.dispose(); }
});

test('파노라마의 가게 출입문과 광고판은 정수 도트로 면을 가득 채우고 셔터는 해당 가게에서만 바뀐다', () => {
  function render(front: 'calliope' | 'academy', closed: number) {
    const [w, h] = streetSheets[front];
    const pixels = new Uint32Array(w * h);
    const ctx = {
      globalAlpha: 1, fillStyle: '',
      fillRect(x: number, y: number, width: number, height: number) {
        assert.ok([x, y, width, height].every(Number.isInteger));
        assert.ok(x >= 0 && y >= 0 && width > 0 && height > 0 && x + width <= w && y + height <= h);
        assert.match(this.fillStyle, /^#[0-9a-f]{6}$/i);
        const value = 0xff000000 + parseInt(this.fillStyle.slice(1), 16);
        for (let j = y; j < y + height; j++) pixels.fill(value, j * w + x, j * w + x + width);
      },
    };
    paintStreetFront(ctx as unknown as CanvasRenderingContext2D, front, {
      tone: districtLight(720, 'sun', 5), lit: () => false, lamp: () => '#ffdaba',
      open: i => i !== closed, mix: (a, b, t) => t > .5 ? b : a,
    });
    assert.ok(!pixels.includes(0));
    return pixels;
  }
  render('academy', -1);
  const open = render('calliope', -1);
  const [w] = streetSheets.calliope;
  for (let k = 0; k < calliopeEdges.length - 1; k++) {
    const closed = render('calliope', k);
    let diff = 0;
    for (let i = 0; i < open.length; i++) {
      if (open[i] === closed[i]) continue;
      assert.ok(i >= 165 * w && i % w >= calliopeEdges[k] && i % w < calliopeEdges[k + 1]);
      diff++;
    }
    assert.ok(diff > 20, '가게 ' + k);
  }
});

test('낮의 청록 반사와 밤에 켜진 방, 출입문의 유리와 손잡이는 각자 명암을 유지한다', () => {
  const [width, height] = streetSheets.calliope;
  const frame = (time: number, lights: boolean) => {
    const pixels = new Uint32Array(width * height);
    const ctx = {
      fillStyle: '',
      fillRect(x: number, y: number, w: number, h: number) {
        const color = parseInt(this.fillStyle.slice(1), 16);
        for (let j = y; j < y + h; j++) pixels.fill(color, j * width + x, j * width + x + w);
      },
    };
    paintStreetFront(ctx as unknown as CanvasRenderingContext2D, 'calliope', {
      tone: districtLight(time, 'sun', 6), lit: (_, bay) => lights && bay === 2, lamp: () => '#f8cb99', open: () => true,
      mix(a, b, t) {
        const start = parseInt(a.slice(1),16), end = parseInt(b.slice(1),16);
        const channel = (s:number) => Math.round(((start >> s) & 255) * (1 - t) + ((end >> s) & 255) * t);
        return '#' + ((1<<24) + (channel(16)<<16) + (channel(8)<<8) + channel(0)).toString(16).slice(1);
      },
    });
    return (x: number, y: number) => pixels[y * width + x];
  };
  const day = frame(730,false), lit = frame(1300,true), dark = frame(1300,false);
  const panes = Array.from({ length: 24 }, (_, i) => day(15 * i + 5, 9));
  assert.ok(new Set(panes).size > 12);
  for (const rgb of panes) assert.ok((rgb >> 8 & 255) > (rgb >> 16) + 10);
  assert.ok((lit(165,133) >> 16) > (dark(165,133) >> 16) + 70);
  assert.equal(lit(106,133), dark(106,133));
  assert.equal(lit(144,133), dark(144,133));
  for (const [x, span] of [[41,14],[84,12],[96,11],[255,13],[268,14],[284,14],[341,14]]) {
    const panel = day(x + 4, 184);
    assert.notEqual(day(x + 4, 169), panel);
    assert.ok((day(x + span - 3, 181) >> 16) > (panel >> 16) + 80);
    assert.notEqual(day(x + 4, 190), panel);
  }
});
