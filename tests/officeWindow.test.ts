import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { closeAfterFlush, createOfficeWindows } from '../electron/officeWindow.ts';
import { OFFICE_WINDOW_CHANGED, OFFICE_WINDOW_GET, OFFICE_WINDOW_ID, OFFICE_WINDOW_TITLE } from '../src/shared/officeWindow.ts';

// 사무실 새 창(v1.169.0): 캐릭터 현황판처럼 사무실을 새 창으로 띄운다. 사무실은 한 번에 한 창에서만 돈다 — 새 창이 열려 있으면
// 그 창이 '사무실 화면'이고 본 창의 사무실 자리에는 안내가 뜬다(electron/officeWindow.ts 머리말).

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

interface FakeWindow { name: string; dead: boolean; isDestroyed(): boolean; webContents: { mainFrame: object } }
function fakeWindow(name: string): FakeWindow {
  const win: FakeWindow = { name, dead: false, isDestroyed: () => win.dead, webContents: { mainFrame: { frame: name } } };
  return win;
}
function rig() {
  const main = fakeWindow('main');
  const told: boolean[] = [];
  let gone = 0, handed = 0;
  let mainAlive: FakeWindow | null = main;
  const windows = createOfficeWindows<FakeWindow>({
    main: () => mainAlive,
    tell: (open) => { told.push(open); },
    gone: () => { gone += 1; },
    handOver: () => { handed += 1; },
  });
  return { main, windows, told, counts: () => ({ gone, handed }), dropMain: () => { mainAlive = null; } };
}
const from = (win: FakeWindow, frame: unknown = win.webContents.mainFrame) => ({ sender: win.webContents, senderFrame: frame });

test('새 창이 없으면 본 창이 사무실 화면이다(전과 같다)', () => {
  const { main, windows, told, counts } = rig();
  assert.equal(windows.screen(), main);
  assert.equal(windows.open(), false);
  assert.equal(windows.isScreen(from(main)), true);
  assert.equal(windows.mainIsScreen(main), true);
  assert.equal(windows.isScreen(from(main, { frame: 'iframe' })), false, '본 창 안에 낀 화면은 아니다');
  assert.equal(windows.isScreen(null), false);
  assert.equal(windows.isScreen({}), false);
  assert.deepEqual(told, []);
  assert.deepEqual(counts(), { gone: 0, handed: 0 });
});

test('새 창이 열리면 그 창이 사무실 화면이 되고, 본 창이 보던 것을 넘겨받는다', () => {
  const { main, windows, told, counts } = rig();
  const popup = fakeWindow('popup');
  windows.adopt(popup);
  assert.equal(windows.screen(), popup);
  assert.equal(windows.open(), true);
  assert.equal(windows.isScreen(from(popup)), true);
  assert.equal(windows.isScreen(from(main)), false, '본 창의 요청은 이제 듣지 않는다(실시간 · 사진)');
  assert.equal(windows.mainIsScreen(main), false, '본 창이 새로 읽혀도 새 창의 사무실을 끊지 않는다');
  assert.deepEqual(told, [true]);
  assert.deepEqual(counts(), { gone: 0, handed: 1 });
  windows.adopt(popup);
  assert.deepEqual(told, [true], '같은 창을 두 번 받아도 한 번만 알린다');
  assert.deepEqual(counts(), { gone: 0, handed: 1 });
});

test('새 창의 화면이 사라지면(새로 읽음 · 죽음) 통로를 떼고, 창이 닫히면 본 창으로 돌아간다', () => {
  const { main, windows, told, counts } = rig();
  const popup = fakeWindow('popup');
  windows.adopt(popup);
  windows.left(main);
  assert.deepEqual(counts(), { gone: 0, handed: 1 }, '본 창의 일로 새 창의 통로를 떼지 않는다');
  windows.left(popup);
  assert.deepEqual(counts(), { gone: 1, handed: 1 });
  assert.equal(windows.screen(), popup, '새로 읽힌 새 창은 여전히 사무실 화면이다');
  windows.closed(fakeWindow('other'));
  assert.deepEqual(told, [true], '다른 창이 닫힌 것은 상관없다');
  windows.closed(popup);
  assert.deepEqual(told, [true, false]);
  assert.deepEqual(counts(), { gone: 2, handed: 1 });
  assert.equal(windows.screen(), main);
  assert.equal(windows.open(), false);
  assert.equal(windows.isScreen(from(main)), true);
  windows.closed(popup);
  assert.deepEqual(told, [true, false], '두 번 닫혀도 한 번만 알린다');
});

test('부서진 새 창은 사무실 화면이 아니다 — 본 창이 없으면 아무 창도 아니다', () => {
  const { main, windows, dropMain } = rig();
  const popup = fakeWindow('popup');
  windows.adopt(popup);
  popup.dead = true;
  assert.equal(windows.screen(), main);
  assert.equal(windows.open(), false);
  main.dead = true;
  assert.equal(windows.screen(), null);
  dropMain();
  assert.equal(windows.screen(), null);
  assert.equal(windows.isScreen(from(main)), false);
});

test('닫기 전에 미뤄 둔 저장을 끝내게 하고 다시 닫는다 — 끄는 중이면 막지 않는다', async () => {
  const closes: string[] = [];
  let quitting = false, flushes = 0;
  let finish: () => void = () => undefined;
  const win = { dead: false, isDestroyed() { return this.dead; }, close() { closes.push('close'); } };
  const onClose = closeAfterFlush(win, { quitting: () => quitting, flush: () => { flushes += 1; return new Promise<void>((resolve) => { finish = resolve; }); } });
  const event = () => { const e = { prevented: false, preventDefault() { e.prevented = true; } }; return e; };

  const first = event();
  onClose(first);
  assert.equal(first.prevented, true, '처음 닫기는 막는다');
  const again = event();
  onClose(again);
  assert.equal(again.prevented, true, '저장을 끝내는 동안 다시 눌러도 막는다');
  assert.equal(flushes, 1, '저장 마무리는 한 번');
  finish();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(closes, ['close'], '끝나면 다시 닫는다');
  const last = event();
  onClose(last);
  assert.equal(last.prevented, false, '두 번째 닫기는 그대로 닫힌다');

  const quitWin = { isDestroyed: () => false, close: () => { closes.push('quit'); } };
  const onQuitClose = closeAfterFlush(quitWin, { quitting: () => quitting, flush: async () => { flushes += 1; } });
  quitting = true;
  const quit = event();
  onQuitClose(quit);
  assert.equal(quit.prevented, false, '앱을 끄는 중이면 앱 종료가 모든 창을 한꺼번에 기다린다');
  assert.equal(flushes, 1);
});

test('저장 마무리가 실패하거나 던져도 창은 닫힌다 — 이미 부서졌으면 다시 닫지 않는다', async () => {
  const closes: string[] = [];
  const event = { preventDefault() { /* 막음 */ } };
  const rejects = closeAfterFlush({ isDestroyed: () => false, close: () => { closes.push('rejected'); } }, { quitting: () => false, flush: () => Promise.reject(new Error('x')) });
  const throws = closeAfterFlush({ isDestroyed: () => false, close: () => { closes.push('threw'); } }, { quitting: () => false, flush: () => { throw new Error('y'); } });
  const dead = closeAfterFlush({ isDestroyed: () => true, close: () => { closes.push('dead'); } }, { quitting: () => false, flush: async () => undefined });
  rejects(event); throws(event); dead(event);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(closes.sort(), ['rejected', 'threw']);
});

test('창 id · 채널 이름은 한 곳에 있다', () => {
  assert.equal(OFFICE_WINDOW_ID, 'office');
  assert.equal(OFFICE_WINDOW_TITLE, '사무실');
  assert.equal(OFFICE_WINDOW_CHANGED, 'office-window:changed');
  assert.equal(OFFICE_WINDOW_GET, 'office-window:get');
});

test('main: 사무실 새 창을 화면형 크기로 열고, 실시간 · 사진 · 출입 알림이 사무실 화면을 따라간다', () => {
  const main = read('electron/main.ts');
  const defaults = main.slice(main.indexOf('const WIDGET_POPUP_DEFAULTS'), main.indexOf('function openWidgetPopup('));
  assert.match(defaults, /\[OFFICE_WINDOW_ID\]: \{ width: 1280, height: 800, alwaysOnTop: false \},/);
  assert.match(main, /if \(widgetId === OFFICE_WINDOW_ID\) watchOfficeWindow\(popupWin\);/);
  assert.match(main, /ipcMain\.handle\(OFFICE_WINDOW_GET, \(\) => officeWindows\.open\(\)\);/);
  // 실시간 통로 둘(사무실 · 미친놈들 아케이드의 방)과 사진은 사무실 화면의 맨 위 프레임에서 온 요청만 받는다(새 창이 없으면 본 창 — 전과 같다)
  assert.equal((main.match(/fromScreen: \(event\) => officeWindows\.isScreen\(event\)/g) ?? []).length, 3);
  assert.doesNotMatch(main, /fromScreen: \(event\) => [^\n]*mainWindow/, '본 창만 보던 옛 검사가 남지 않는다');
  // 새 창의 첫 읽기는 '떠남'이 아니다 — 다 읽은 뒤부터 새로 읽기를 본다
  const watch = main.slice(main.indexOf('function watchOfficeWindow('), main.indexOf('function flushWindowBeforeClose('));
  assert.match(watch, /once\('did-finish-load'[\s\S]*did-start-navigation/);
  assert.match(watch, /render-process-gone/);
  assert.match(watch, /win\.on\('close', closeAfterFlush\(win, \{ quitting: \(\) => isQuitting, flush: \(\) => flushWindowBeforeClose\(win\) \}\)\);/);
  assert.match(watch, /win\.on\('closed', \(\) => officeWindows\.closed\(win\)\);/);
  // 본 창의 화면이 사라질 때 통로를 떼는 것은 본 창이 사무실 화면일 때만
  assert.match(main, /officeWindows\.mainIsScreen\(officeWindow\)/);
});

test('preload: 본 창이 새 창의 열림을 묻고 듣는다', () => {
  const preload = read('electron/preload.ts');
  assert.match(preload, /officeWindowOpen: \(\) => ipcRenderer\.invoke\(OFFICE_WINDOW_GET\) as Promise<boolean>,/);
  assert.match(preload, /ipcRenderer\.on\(OFFICE_WINDOW_CHANGED, listener\);\s*return \(\) => ipcRenderer\.removeListener\(OFFICE_WINDOW_CHANGED, listener\);/);
  assert.match(preload, /callback\(open === true\)/, '참이 아닌 값은 닫힘으로 읽는다');
});

test('본 창의 사무실 자리: 새 창이 열려 있으면 안내, 아니면 사무실 — 묻는 동안은 빈 자리', () => {
  const loaders = read('src/views/viewLoaders.ts');
  assert.match(loaders, /export const loadOfficeView = \(\) => import\('@\/features\/office\/OfficeScreen'\);/);
  const screen = read('src/features/office/OfficeScreen.tsx');
  assert.match(screen, /if \(elsewhere === null\) return <section className="office-view" aria-label="사무실" \/>;/);
  assert.match(screen, /if \(!elsewhere\) return <OfficeView \/>;/);
  assert.match(screen, /onClick=\{openOfficeWindow\}>새 창으로 가기<\/button>/);
  assert.match(screen, /onClick=\{closeOfficeWindow\}>여기서 보기<\/button>/);
  // 사이드바의 '새 창으로' 단추와 사무실 안의 단추
  const sidebar = read('src/components/layout/Sidebar.tsx');
  assert.match(sidebar, /office: \{ title: '사무실', hint: '사무실을 새 창으로 열어요', ariaLabel: '사무실을 새 창으로 열기' \},/);
  const view = read('src/features/office/OfficeView.tsx');
  assert.match(view, /const popOut = useMemo\(\(\) => canPopOutToWindow\(\), \[\]\);/);
  assert.match(view, /\{popOut && art && store && problem === 'none' && !editing && \(/, '새 창 안에서는 감춘다');
  assert.match(view, /onClick=\{\(\) => \{ keepMyDesk\(\); openOfficeWindow\(\); \}\}/, '책상에 미뤄 둔 것을 먼저 보낸다');
  // 새 창의 일정표 → 캘린더 열기는 본 창의 캘린더로
  assert.match(view, /if \(!requestMainWindowView\(\{ view: 'schedule' \}\)\) useAppStore\.getState\(\)\.setView\('schedule'\);/);
});

test('새 창 본문: 로그인 · 출입을 확인한 뒤 본 창과 같은 사무실을 그리고, 독 미리보기 · 유리 막대는 두지 않는다', () => {
  const popup = read('src/views/WidgetPopup.tsx');
  assert.match(popup, /'office': \{ label: '사무실', component: <OfficePopupBody \/>, dockPreview: false, glassControls: false \},/);
  assert.match(popup, /\{ready && widgetMeta\.dockPreview !== false \? widgetMeta\.component : null\}/, '접힌 창에 두 번째 사무실을 그리지 않는다');
  assert.match(popup, /\{widgetMeta\.glassControls !== false && <div/, '오른쪽 아래 바로 여는 단추를 가리지 않는다');
  const body = popup.slice(popup.indexOf('function OfficePopupBody()'), popup.indexOf('interface WidgetPopupEntry'));
  assert.match(body, /useOfficeAccess\(currentUser, officeAlwaysShown\);/, '출입은 이 창도 묻는다');
  assert.match(body, /const layoutsReady = useDashboardLayoutsFresh\(\);/);
  assert.ok(body.indexOf('if (!currentUser)') < body.indexOf('<OfficeView />'), '로그인 전에는 그리지 않는다');
  assert.ok(body.indexOf('!canAccessOffice(currentUser) || !layoutsReady') < body.indexOf('<OfficeView />'), '출입 · 위젯 배치를 읽기 전에는 그리지 않는다');
  assert.match(body, /<IsPopupContext\.Provider value=\{false\}>\s*<WidgetIdContext\.Provider value=\{null\}>/, "'내 자리 화면'의 위젯은 본 창 모양으로");
  assert.match(popup, /const OfficeView = lazy\(\(\) => import\('@\/features\/office\/OfficeView'\)\);/, '새 창은 안내가 아니라 사무실 그 자체');
});

test('출입이 닫혔다는 알림: 본 창은 사무실을 보고 있을 때만(새 창이 열려 있으면 그 창이 알린다)', () => {
  const access = read('src/features/office/useOfficeAccess.ts');
  assert.match(access, /const watchingInMain = \(\) => useAppStore\.getState\(\)\.currentView === 'office' && !officeWindowShown\(\);/);
  assert.match(access, /export function useOfficeAccess\(currentUser: PlaygroundIdentity, watching: \(\) => boolean = watchingInMain\): void \{/);
  assert.match(access, /const shown = canAccessOffice\(user\.current\) && watchingRef\.current\(\);/);
});

test('위젯 배치: 대시보드를 그리는 창이 둘이면 서로의 배치를 덮지 않게 파일에서 다시 읽는다', () => {
  const reload = read('src/services/dashboardLayoutReload.ts');
  assert.match(reload, /loadLayout\(\), loadLayout\('all'\), loadLayout\('episode'\)/);
  assert.match(reload, /if \(next && !same\(next, now\)\) set\(next\);/, '같으면 넣지 않는다(같은 배치를 한 번 더 쓰지 않게)');
  assert.match(reload, /window\.addEventListener\('focus', onFocus\);/);
  const app = read('src/App.tsx');
  assert.match(app, /const officeWindowOpen = useOfficeWindowOpen\(\) === true;\n\s*useDashboardLayoutsFollow\(officeWindowOpen\);/);
});

test('미리보기도 사무실 새 창을 하나만 열고, 닫히면 본 창에 알린다', () => {
  const mock = read('src/mocks/devElectronAPI.ts');
  assert.match(mock, /widgetId === 'office' \? 'width=1280,height=800'/);
  assert.match(mock, /if \(opened && widgetId === 'office'\) watchMockOfficeWindow\(opened\);/);
  assert.match(mock, /officeWindowOpen: async \(\) => mockOfficeWindowAlive\(\) !== null,/);
  assert.match(mock, /const officeAlready = widgetId === 'office' \? mockOfficeWindowAlive\(\) : null;/);
});
