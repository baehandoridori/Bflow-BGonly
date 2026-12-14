// 사무실 왼쪽 위의 채팅 내역: 어느 줄을 보이나(domain/officeChatLog.ts)와 '화면에도 보이기'의 기억(officeSeatPrefs.ts).
import assert from 'node:assert/strict';
import test from 'node:test';
import type { OfficeChatEntry } from '../src/features/office/domain/officeChat.ts';
import { officeChatLogMark, officeChatRecent } from '../src/features/office/domain/officeChatLog.ts';
import { officeChatLogFromPrefs, saveOfficeChatLog } from '../src/features/office/officeSeatPrefs.ts';

const line = (id: number, state: OfficeChatEntry['state'] = 'sent', clientId = `c${id}`): OfficeChatEntry => (
  { id: state === 'sent' ? id : 0, clientId, userId: 'bob', name: '장삐쭈', body: `말 ${id}`, at: '2026-12-14T05:03:00.000Z', state }
);
const bodies = (lines: readonly OfficeChatEntry[]) => officeChatRecent(lines).map((one) => one.body);

test('마지막 여섯 줄만, 새것이 아래. 못 보낸 말이 쌓여도 가장 나중 둘만 자리를 쓰고 새 말은 밀려나지 않는다', () => {
  assert.deepEqual(bodies([]), []);
  assert.deepEqual(bodies([1, 2].map((id) => line(id))), ['말 1', '말 2']);
  assert.deepEqual(bodies([1, 2, 3, 4, 5, 6, 7, 8].map((id) => line(id))), ['말 3', '말 4', '말 5', '말 6', '말 7', '말 8']);
  // 책은 안 보내진 내 말을 늘 맨 뒤에 둔다.
  const stuck = [21, 22, 23, 24, 25, 26].map((id) => line(id, 'failed'));
  assert.deepEqual(bodies([1, 2, 3, 4, 5].map((id) => line(id)).concat(stuck)), ['말 2', '말 3', '말 4', '말 5', '말 25', '말 26']);
  assert.deepEqual(bodies([line(1), line(21, 'failed'), line(22, 'sending')]), ['말 1', '말 21', '말 22']);
});

test('새 말이 오거나 못 보낸 말이 생기면 다시 또렷해지고, 내 말이 보내진 것만으로는 그러지 않는다', () => {
  const going = [line(1), line(2, 'sending')], sent = [line(1), line(2)];
  assert.equal(officeChatLogMark([]), '');
  assert.equal(officeChatLogMark(going), officeChatLogMark(sent));
  assert.notEqual(officeChatLogMark([line(1), line(2, 'failed')]), officeChatLogMark(sent));
  // 못 보낸 말이 맨 뒤에 남아 있어도, 그 앞에 끼어드는 새 말을 안다.
  assert.notEqual(officeChatLogMark([line(1), line(3), line(2, 'failed')]), officeChatLogMark([line(1), line(2, 'failed')]));
});

test("'화면에도 보이기'는 계정마다 기억하고 기본은 켬이다. 다른 설정과 다른 계정의 칸은 그대로 두고, 읽히던 파일이 안 읽히면 적지 않는다", async () => {
  for (const prefs of [null, undefined, {}, { officeChatLog: null }, { officeChatLog: 'off' }, { officeChatLog: { me: 0, bob: false } }]) assert.equal(officeChatLogFromPrefs(prefs, 'me'), true);
  let file: object | null = { theme: 'dark', officeChatLog: { bob: false } };
  const bridge = { load: async () => file, save: async (next: object) => { file = next; return true; } };
  assert.equal(await saveOfficeChatLog(bridge, 'me', false, true), true);
  assert.deepEqual(file, { theme: 'dark', officeChatLog: { bob: false, me: false } });
  assert.equal(officeChatLogFromPrefs(file, 'me'), false);
  assert.equal(await saveOfficeChatLog(bridge, 'me', true, true), true);
  assert.equal(officeChatLogFromPrefs(file, 'me'), true);
  assert.equal(await saveOfficeChatLog({ ...bridge, load: async () => null }, 'me', false, true), false);
  assert.equal(officeChatLogFromPrefs(file, 'me'), true);
});
