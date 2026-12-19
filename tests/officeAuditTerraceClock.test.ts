// 점검(코덱스 v1.165~v1.168) cross-17: '서울의 이번 달'을 한 곳(render/terraceWeather.ts 의 terraceMonthAt · terraceLight)에서만 센다.
// 테라스 하늘 · 창가 햇빛 · 날씨 창의 '새벽' · '노을' 시각이 같은 달을 써야 '노을'을 눌렀을 때 하늘도 노을이다.
// 30분마다의 자동 날씨(terraceSkyAt)는 같이 있기에서 PC · 버전이 달라도 같아야 하므로, 모으기 전의 셈과 한 점도 다르지 않아야 한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { districtLight } from '../src/features/office/render/terraceSky.js';
import { terraceLight, terraceMonthAt, terraceSkyAt } from '../src/features/office/render/terraceWeather.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
/** the file without its comments */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// 모으기 전의 셈 그대로(v1.168.0 의 terraceWeather.ts · OfficeTerrace.ts · OfficeDaylight.ts).
const oldMonth = (at: number) => new Date(at + 32400000).getUTCMonth();
function oldSkyAt(at: number) {
  const local = at + 9 * 3_600_000;
  const index = Math.floor(local / (30 * 60_000));
  let hash = Math.imul(index, 0x45d9f3b);
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  const u = ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
  const winter = [11, 0, 1].includes(new Date(local).getUTCMonth());
  return u < .53 ? 'sun' : u < .75 ? 'cloud' : u < .96 ? winter ? 'snow' : 'rain' : winter ? 'rain' : 'snow';
}

test('the month is Seoul\'s: it turns at midnight in Seoul (15:00 UTC), not at midnight UTC', () => {
  assert.equal(terraceMonthAt(Date.parse('2026-11-30T14:59:59.999Z')), 10, 'still 30 November in Seoul');
  assert.equal(terraceMonthAt(Date.parse('2026-11-30T15:00:00Z')), 11, '1 December in Seoul, while it is still November in UTC');
  assert.equal(terraceMonthAt(Date.parse('2026-12-31T15:00:00Z')), 0, 'the new year');
  // the light of that moment uses the same month: December rises at 07:38 and sets at 17:16, November at 07:14 and 17:24
  const before = terraceLight(720, 'sun', Date.parse('2026-11-30T14:59:59Z')), after = terraceLight(720, 'sun', Date.parse('2026-11-30T15:00:00Z'));
  assert.deepEqual([before.rise, before.set], [434, 1044]);
  assert.deepEqual([after.rise, after.set], [458, 1036]);
});

test('nothing moved: the Seoul month and the weather of every half hour are what they were before they were gathered in one place', () => {
  const start = Date.parse('2026-01-01T00:00:00Z');
  for (let i = 0; i < 366 * 48; i++) {
    const at = start + i * 1_800_000 + (i * 7919) % 1_800_000;
    assert.equal(terraceMonthAt(at), oldMonth(at), new Date(at).toISOString());
    // 새 날씨(v1.170.0)는 옛 날씨의 같은 구간 안에서만 나온다 — 바탕 날씨로 되돌리면 그대로다.
    const sky = terraceSkyAt(at), base = sky === 'fog' ? 'cloud' : sky === 'storm' ? 'rain' : sky === 'petal' || sky === 'leaf' ? 'sun' : sky;
    assert.equal(base, oldSkyAt(at), new Date(at).toISOString());
  }
});

test('terraceLight is districtLight with that month — the hour the weather window calls 새벽 or 노을 is the hour the sky shows it', () => {
  for (const at of [Date.parse('2026-06-15T03:00:00Z'), Date.parse('2026-12-18T09:30:00Z'), Date.parse('2026-03-01T14:59:00Z')]) {
    for (const weather of ['sun', 'cloud', 'rain', 'snow']) {
      for (const minutes of [0, 400, 720, 1050, 1439]) {
        const { tint, ...light } = terraceLight(minutes, weather, at);
        const { tint: same, ...expected } = districtLight(minutes, weather, oldMonth(at));
        assert.deepEqual(light, expected);
        assert.equal(tint('#706f83'), same('#706f83'));
      }
    }
  }
});

test('the terrace and the window light count the month through it — no second copy of the nine hours', () => {
  const terrace = code(read('src/features/office/render/OfficeTerrace.ts'));
  const daylight = code(read('src/features/office/render/OfficeDaylight.ts'));
  assert.match(terrace, /month=terraceMonthAt\(\);/);
  assert.match(daylight, /const tone=active\?terraceLight\(state\.minutes,state\.weather\):null;/);
  // the Seoul offset is written in one file only (the weather window is to follow: see the integration request for OfficeWeatherPanel.tsx)
  for (const file of ['src/features/office/render/OfficeTerrace.ts', 'src/features/office/render/OfficeDaylight.ts', 'src/features/office/render/TerraceStreet.ts', 'src/features/office/render/OfficeWindowPreview.ts']) {
    const shown = code(read(file));
    for (const offset of ['32400000', '32_400_000', '9 * 3_600_000', '9*3_600_000', '9*3600000', 'Asia/Seoul']) assert.ok(!shown.includes(offset), `${file}: ${offset}`);
  }
  assert.match(code(read('src/features/office/render/terraceWeather.ts')), /const KST = 9 \* 3_600_000;/);
  // the weather window too: its 새벽 · 노을 hours come from the same function as the sky's
  const panel = code(read('src/features/office/ui/OfficeWeatherPanel.tsx'));
  assert.match(panel, /const \{ rise, set, n \} = terraceLight\(minutes, weather\);/);
  for (const offset of ['districtLight', '9 * 3_600_000', 'getUTCMonth']) assert.ok(!panel.includes(offset), `OfficeWeatherPanel.tsx: ${offset}`);
});
