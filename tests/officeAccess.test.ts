import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canAccessOffice, resolveAllowedView } from '../src/features/playground/featureFlag.ts';

// 사무실 대시보드(설계 5.1): 만드는 동안 메뉴와 화면은 한솔 계정(과 시험 계정 목록)에게만 보인다. 기존 대시보드는 그대로다.
const hansol = { id: 'fcc4b438-2696-4e88-a03f-d6f34e73e08f', name: '배한솔' };
const previewHansol = { id: '1', name: '배한솔' };
const others = [
  { id: 'a2a5b1c0-0000-4000-8000-000000000001', name: '다른 팀원' },
  { id: 'fcc4b438-2696-4e88-a03f-d6f34e73e08f', name: '이름만 다른 사람' },
  { id: 'a2a5b1c0-0000-4000-8000-000000000002', name: '배한솔' },
  { id: 1, name: '배한솔' },
  null,
  undefined,
];

test('the office menu and screen are the trial account\'s alone while it is being built', () => {
  assert.equal(canAccessOffice(hansol, false), true);
  assert.equal(canAccessOffice(previewHansol, true), true, 'the preview\'s 배한솔 too');
  assert.equal(resolveAllowedView('office', hansol, false), 'office');
  for (const user of others) {
    assert.equal(canAccessOffice(user as never, false), false, JSON.stringify(user));
    // a saved view, a stale one or an address never lands on the screen
    assert.equal(resolveAllowedView('office', user as never, false), 'dashboard', JSON.stringify(user));
  }
  // the preview id '1' is not the trial account outside the preview
  assert.equal(canAccessOffice(previewHansol, false), false);
  assert.equal(resolveAllowedView('office', previewHansol, false), 'dashboard');
});

test('a trial list can open the office to more accounts later, and only to those', () => {
  const tester = { id: 'a2a5b1c0-0000-4000-8000-000000000001', name: '다른 팀원' };
  assert.equal(canAccessOffice(tester, false, [tester.id]), true);
  assert.equal(canAccessOffice({ id: 'a2a5b1c0-0000-4000-8000-000000000009', name: '또 다른 팀원' }, false, [tester.id]), false);
  // an identity without a usable id or name is never on the list
  assert.equal(canAccessOffice({ id: '', name: '빈 계정' }, false, ['']), false);
  assert.equal(canAccessOffice({ id: tester.id, name: 3 } as never, false, [tester.id]), false);
  assert.equal(canAccessOffice(null, false, [tester.id]), false);
  // today the list is empty: nobody but the trial account
  assert.equal(canAccessOffice(tester, false), false);
});

test('the menu, the routed view and the header all know the new screen, through the gate', () => {
  const sidebar = readFileSync(new URL('../src/components/layout/Sidebar.tsx', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const loaders = readFileSync(new URL('../src/views/viewLoaders.ts', import.meta.url), 'utf8');
  const title = readFileSync(new URL('../src/components/layout/headerTitle.ts', import.meta.url), 'utf8');
  const back = readFileSync(new URL('../src/utils/navigationBackStack.ts', import.meta.url), 'utf8');
  assert.match(sidebar, /item\.id !== 'office' \|\| canAccessOffice\(currentUser\)/);
  // the menu sits below 'BAE경' and above the playground, with the label '사무실'
  assert.match(sidebar, /\{ id: 'bae-gyeong', label: 'BAE경'[^\n]*\n(?:\s*\/\/[^\n]*\n)*\s*\{ id: 'office', label: '사무실', icon: <Armchair size=\{20\} \/> \},\r?\n\s*\{ id: 'playground'/);
  assert.match(app, /switch \(safeCurrentView\)[\s\S]*?case 'office':\s*\n\s*return <OfficeView \/>;/);
  assert.match(loaders, /office: loadOfficeView/);
  assert.match(title, /office: '사무실'/);
  assert.match(back, /office: '사무실'/);
});

test('the old dashboard menu and screen stay as they were (nothing changes for the team before the opening)', () => {
  const sidebar = readFileSync(new URL('../src/components/layout/Sidebar.tsx', import.meta.url), 'utf8');
  assert.match(sidebar, /\{ id: 'dashboard', label: '대시보드'/);
  for (const user of [hansol, ...others]) assert.equal(resolveAllowedView('dashboard', user as never, false), 'dashboard');
  // an unknown or stale view still falls back to the dashboard, not to the office
  assert.equal(resolveAllowedView('office-old', hansol, false), 'dashboard');
});
