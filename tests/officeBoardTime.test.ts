// How long board 1 was open together today: the sum by itself, and the two places that use it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OFFICE_BOARD_TIME_KEY, noteOfficeBoardTime, officeBoardTimeAdd, officeBoardTimeRead, officeBoardTimeText, readOfficeBoardTime } from '../src/features/office/domain/officeBoardTime.ts';

const at = (time: string) => Date.parse(`2026-12-14T${time}+09:00`);
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('the seconds of one Korean day add up, and a new day starts from nothing', () => {
  let time = officeBoardTimeRead(null, at('10:00:00'));
  assert.deepEqual(time, { day: '2026-12-14', seconds: 0 });
  time = officeBoardTimeAdd(time, at('10:00:00'), at('10:00:30'));
  time = officeBoardTimeAdd(time, at('10:00:30'), at('10:00:42'));
  assert.deepEqual(time, { day: '2026-12-14', seconds: 42 });
  // over midnight only the new day's part is left
  const over = officeBoardTimeAdd(time, at('23:59:50'), at('23:59:50') + 30_000);
  assert.deepEqual(over, { day: '2026-12-15', seconds: 20 });
  // a PC that slept in between, and a clock set back
  assert.equal(officeBoardTimeAdd(time, at('11:00:00'), at('13:00:00')).seconds, 42 + 90);
  assert.equal(officeBoardTimeAdd(time, at('13:00:00'), at('11:00:00')).seconds, 42);
});

test('what is kept on this PC is read back for today only, and a broken or missing store is simply nothing', () => {
  const kept = new Map<string, string>();
  const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } };
  noteOfficeBoardTime(store, at('10:00:00'), at('10:00:30'));
  noteOfficeBoardTime(store, at('10:00:30'), at('10:01:00'));
  assert.deepEqual([...kept.keys()], [OFFICE_BOARD_TIME_KEY]);
  assert.equal(readOfficeBoardTime(store, at('18:00:00')).seconds, 60);
  assert.equal(readOfficeBoardTime(store, at('18:00:00') + 86_400_000).seconds, 0);
  for (const raw of ['', '{', '[]', '7', '{"day":"2026-12-14","seconds":"9"}', '{"day":"2026-12-14","seconds":-1}', '{"day":"2026-12-14","seconds":1e9}']) {
    assert.deepEqual(officeBoardTimeRead(raw, at('10:00:00')), { day: '2026-12-14', seconds: 0 }, raw);
  }
  const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
  assert.equal(readOfficeBoardTime(broken, at('10:00:00')).seconds, 0);
  assert.doesNotThrow(() => noteOfficeBoardTime(broken, at('10:00:00'), at('10:00:30')));
});

test('the time is said in plain words', () => {
  assert.deepEqual([0, 59, 60, 725, 3600, 3900].map(officeBoardTimeText), ['없음', '1분 안 됨', '1분', '12분', '1시간', '1시간 5분']);
});

test('the board only looks at how many others are there, and the meter asks nothing but this app', () => {
  const board = read('src/features/office/ui/OfficeWhiteboard.tsx'), meter = read('src/features/office/ui/OfficeMeter.tsx');
  assert.match(board, /function TogetherTime\(\): null \{\n\s*const together = useOthers\(\(others\) => others\.length\) > 0;/);
  assert.equal(board.match(/<TogetherTime \/>/g)?.length, 1);
  assert.doesNotMatch(meter, /@liveblocks\/|setInterval|useOthers/);
  assert.deepEqual(meter.match(/electronAPI\?\.\w+/g), ['electronAPI?.officeLiveMeter']);
});
