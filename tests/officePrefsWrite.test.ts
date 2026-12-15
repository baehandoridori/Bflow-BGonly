// 사무실 4차 다듬기: 사무실의 개인 설정 쓰기는 한 줄로 선다(src/features/office/officePrefsWrite.ts). 설정 파일은 통째로 쓰므로, 둘이 겹쳐
// 읽고 쓰면 나중에 쓴 쪽이 앞의 것을 지운다. 저마다의 규칙(무엇을 적고 무엇을 지우는가)은 officeViewAngle · officePanelSize · officeNames 테스트에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { saveOfficeNotesSeen, saveOfficeSpotSeen } from '../src/features/office/officePrefsWrite.ts';
import { saveOfficePanelSize } from '../src/features/office/officePanelPrefs.ts';
import { saveOfficeSeatNames, saveOfficeStartAtDesk } from '../src/features/office/officeSeatPrefs.ts';
import { saveOfficeView } from '../src/features/office/officeViewPrefs.ts';

const later = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });
/** The settings file, read and written as slowly as given — the way two saves come to overlap. */
function slowFile(first: Record<string, unknown> | null) {
  const disk = { file: first, order: [] as string[], readable: true, writable: true };
  const bridge = {
    load: async () => { disk.order.push('load'); await later(4); return disk.readable ? disk.file : null; },
    save: async (prefs: object) => { await later(4); disk.order.push('save'); if (!disk.writable) return false; disk.file = JSON.parse(JSON.stringify(prefs)); return true; },
  };
  return { disk, bridge };
}

test('five things changed at the same moment are all kept: each save reads what the one before it wrote', async () => {
  const before = { theme: 'dark', officeNotesSeen: { other: '2026-12-01T00:00:00.000Z' } };
  const { disk, bridge } = slowFile(before);
  const answers = await Promise.all([
    saveOfficeView(bridge, { tilt: 62, fov: 0, turn: 1, near: -1 }, true),
    saveOfficePanelSize(bridge, 'deco', { wide: true, width: 540 }, true),
    saveOfficeSeatNames(bridge, true, true),
    saveOfficeStartAtDesk(bridge, true, true),
    saveOfficeNotesSeen(bridge, 'me', '2026-12-14T00:00:00.000Z', true),
  ]);
  assert.deepEqual(answers, [true, true, true, true, true]);
  assert.deepEqual(disk.file, {
    theme: 'dark', officeView: { tilt: 62, fov: 0, turn: 1, near: -1 }, officePanelSize: { deco: { wide: true, width: 540 } }, officeSeatNames: true, officeStartAtDesk: true,
    officeNotesSeen: { other: '2026-12-01T00:00:00.000Z', me: '2026-12-14T00:00:00.000Z' },
  });
  assert.deepEqual(disk.order, Array.from({ length: 5 }, () => ['load', 'save']).flat(), 'one at a time');
});

test('a save that fails — told, thrown, or kept back — does not hold up the next one, and the next one does not lose anything', async () => {
  const { disk, bridge } = slowFile({ theme: 'dark', officeSeatNames: true });
  const throwing = { load: async () => { throw new Error('EIO'); }, save: async () => { throw new Error('EPERM'); } };
  const answers = await Promise.all([
    saveOfficeView(throwing, { tilt: 62, fov: 0 }, true),
    saveOfficeSeatNames({ load: bridge.load, save: async () => { throw new Error('EPERM'); } }, false, true),
    saveOfficePanelSize({ load: bridge.load, save: async () => false }, 'deco', { wide: true, width: 540 }, true),
    saveOfficeNotesSeen({ load: async () => null, save: bridge.save }, 'me', '2026-12-14T00:00:00.000Z', true),
    saveOfficeStartAtDesk(bridge, true, true),
  ]);
  assert.deepEqual(answers, [false, false, false, false, true]);
  assert.deepEqual(disk.file, { theme: 'dark', officeSeatNames: true, officeStartAtDesk: true });
});

test('the notes that were seen: only this account\'s mark changes, and a settings file that was there and cannot be read this once is left alone', async () => {
  const { disk, bridge } = slowFile({ theme: 'dark', officeNotesSeen: { other: 'a', me: 'b' } });
  assert.equal(await saveOfficeNotesSeen(bridge, 'me', 'c', true), true);
  assert.deepEqual(disk.file, { theme: 'dark', officeNotesSeen: { other: 'a', me: 'c' } });
  disk.readable = false;
  assert.equal(await saveOfficeNotesSeen(bridge, 'me', 'd', true), false);
  assert.deepEqual(disk.file, { theme: 'dark', officeNotesSeen: { other: 'a', me: 'c' } });
  // a PC that never had the file gets one with just this
  disk.file = null;
  assert.equal(await saveOfficeNotesSeen(bridge, 'me', 'd', false), true);
  assert.deepEqual(disk.file, { officeNotesSeen: { me: 'd' } });
});

test('the papers on my desk that were seen: the same rule, and the notes\' own mark is not touched', async () => {
  const { disk, bridge } = slowFile({ theme: 'dark', officeNotesSeen: { me: 'b' }, officeSpotSeen: { other: 'a' } });
  assert.equal(await saveOfficeSpotSeen(bridge, 'me', 'c', true), true);
  assert.deepEqual(disk.file, { theme: 'dark', officeNotesSeen: { me: 'b' }, officeSpotSeen: { other: 'a', me: 'c' } });
  disk.readable = false;
  assert.deepEqual([await saveOfficeSpotSeen(bridge, 'me', 'd', true), disk.file?.officeSpotSeen], [false, { other: 'a', me: 'c' }]);
});

test('there is one line and one place that writes: every save of the office goes through it, and nothing in the office writes the settings by itself', () => {
  const at = new URL('../src/features/office/', import.meta.url), read = (name: string) => readFileSync(new URL(name, at), 'utf8').replace(/\r\n/g, '\n');
  const files = (readdirSync(at, { recursive: true }) as string[]).map((name) => name.replace(/\\/g, '/')).filter((name) => /\.tsx?$/.test(name));
  assert.deepEqual(files.filter((name) => /bridge\.(load|save)\(/.test(read(name))), ['officePrefsWrite.ts']);
  for (const name of ['officeViewPrefs.ts', 'officePanelPrefs.ts', 'officeSeatPrefs.ts']) assert.match(read(name), /writeOfficePrefs\(bridge, existed, /, name);
  // the screen hands the two functions over and never calls the writing one; what it calls of the reading one is the first read
  for (const name of files) assert.doesNotMatch(read(name), /savePreferences\(/, name);
  const view = read('OfficeView.tsx');
  assert.equal(view.match(/loadPreferences\(\)/g)?.length, 1);
  assert.match(view, /void saveOfficeNotesSeen\(\{ load: loadPreferences, save: savePreferences \}, userId, latestNote, prefsExisted\.current\);/);
});
