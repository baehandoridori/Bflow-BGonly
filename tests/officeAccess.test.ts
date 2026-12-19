import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { canAccessOffice, canEditOffice, resolveAllowedView } from '../src/features/playground/featureFlag.ts';
import { getOfficeGrant, officeTrialUserIds, setOfficeGrant, subscribeOfficeGrant } from '../src/features/office/officeGrant.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import { OFFICE_ACCESS_CLOSED } from '../src/shared/officeTogether.ts';
import type { OfficeAccess, OfficeAnswer, OfficeSceneStatus, OfficeWhy } from '../src/shared/officeTogether.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import type { OfficePick, OfficeTogetherPanelProps } from '../src/features/office/ui/OfficeTogetherPanel.tsx';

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
  // until the server's answer comes the list is empty: nobody but the trial account
  assert.equal(canAccessOffice(tester, false), false);
});

// ─── 2단계 '같이 있기': 시험 계정은 서버의 명단이 정한다 ───

const guest = { id: 'a2a5b1c0-0000-4000-8000-000000000001', name: '다른 팀원' };
const outsider = { id: 'a2a5b1c0-0000-4000-8000-000000000009', name: '또 다른 팀원' };
const openAccess = (more: Partial<OfficeAccess> = {}): OfficeAccess => ({
  allowed: true, owner: false, live: false, canSave: true, version: 3, savedAt: '2026-12-14T06:20:00Z', people: [hansol.id, guest.id], ...more,
});

test('허락의 답이 온 계정에게만 문이 열린다: 다른 계정 · 닫힌 답 · 비운 뒤에는 메뉴도 화면도 없다', (t) => {
  t.after(() => setOfficeGrant(null));
  assert.equal(canAccessOffice(guest, false), false, '답이 오기 전');
  setOfficeGrant({ userId: guest.id, access: openAccess() });
  assert.equal(canAccessOffice(guest, false), true);
  assert.equal(resolveAllowedView('office', guest, false), 'office');
  // 같은 명단에 있어도, 이 앱에 로그인한 계정의 답이 아니면 열리지 않는다(people 은 문이 보지 않는다)
  assert.equal(canAccessOffice(outsider, false), false);
  assert.equal(resolveAllowedView('office', outsider, false), 'dashboard');
  assert.equal(canAccessOffice(null, false), false);
  // 손님은 꾸미지 못하고, 배플레이그라운드도 열리지 않는다
  assert.equal(canEditOffice(guest, false), false);
  assert.equal(resolveAllowedView('playground', guest, false), 'dashboard');
  // 셋째 인자를 넘기는 부르기는 답을 보지 않는다
  assert.equal(canAccessOffice(guest, false, []), false);
  setOfficeGrant({ userId: guest.id, access: OFFICE_ACCESS_CLOSED });
  assert.equal(canAccessOffice(guest, false), false, '명단에서 빠졌다');
  assert.equal(resolveAllowedView('office', guest, false), 'dashboard');
  setOfficeGrant({ userId: guest.id, access: openAccess() });
  setOfficeGrant(null);
  assert.equal(canAccessOffice(guest, false), false, '비웠다');
  // 한솔 계정은 어느 답과도 관계없이 늘 열려 있다
  setOfficeGrant({ userId: hansol.id, access: OFFICE_ACCESS_CLOSED });
  assert.equal(canAccessOffice(hansol, false), true);
  assert.equal(canEditOffice(hansol, false), true);
});

test('같은 답이면 알리지 않고 같은 객체다: 지켜보는 화면이 헛되이 다시 그려지지 않는다', (t) => {
  setOfficeGrant(null);
  let told = 0;
  const off = subscribeOfficeGrant(() => { told += 1; });
  t.after(() => { off(); setOfficeGrant(null); });
  const none = officeTrialUserIds();
  assert.deepEqual(none, []);
  setOfficeGrant(null);
  assert.equal(told, 0, '이미 비어 있다');
  setOfficeGrant({ userId: guest.id, access: openAccess() });
  const first = getOfficeGrant(), ids = officeTrialUserIds();
  assert.equal(told, 1);
  assert.deepEqual(ids, [guest.id]);
  setOfficeGrant({ userId: guest.id, access: openAccess({ people: [hansol.id, guest.id] }) });
  assert.equal(told, 1, '새 객체지만 내용이 같다');
  assert.equal(getOfficeGrant(), first);
  assert.equal(officeTrialUserIds(), ids);
  // 칸 하나라도 다르면 알린다 — 그래도 사람이 그대로면 문의 목록은 같은 배열이다(메뉴와 화면은 이것만 지켜본다)
  const changes: Partial<OfficeAccess>[] = [{ live: true }, { offline: true }, { version: 4 }, { savedAt: null }, { canSave: false }, { owner: true }, { people: [hansol.id] }, { people: [hansol.id, outsider.id] }];
  for (const [i, more] of changes.entries()) {
    setOfficeGrant({ userId: guest.id, access: openAccess(more) });
    assert.equal(told, 2 + 2 * i, JSON.stringify(more));
    assert.equal(officeTrialUserIds(), ids);
    setOfficeGrant({ userId: guest.id, access: openAccess() }); // 늘 한 칸만 다르게
  }
  // 닫히면 늘 같은 빈 배열로 돌아간다. 닫힌 답에서 비우는 것은 문에는 같은 값이다.
  setOfficeGrant({ userId: guest.id, access: OFFICE_ACCESS_CLOSED });
  assert.equal(officeTrialUserIds(), none);
  setOfficeGrant(null);
  assert.equal(officeTrialUserIds(), none);
  // 다른 계정이면 새 목록이다
  setOfficeGrant({ userId: outsider.id, access: openAccess() });
  assert.deepEqual(officeTrialUserIds(), [outsider.id]);
  off();
  const before = told;
  setOfficeGrant(null);
  assert.equal(told, before, '그만 듣는다고 한 뒤에는 알리지 않는다');
});

test('모양이 어긋난 답은 쥐지 않는다: 알고 있던 것이 그대로고, 그다음 바른 답이 제대로 들어간다', (t) => {
  setOfficeGrant(null);
  let told = 0;
  const off = subscribeOfficeGrant(() => { told += 1; });
  t.after(() => { off(); setOfficeGrant(null); });
  const wrong = [undefined, null, '네', 1, {}, { allowed: true }, { allowed: 'true', people: [] }, { people: [] }];
  for (const access of wrong) assert.doesNotThrow(() => setOfficeGrant({ userId: guest.id, access: access as never }), JSON.stringify(access));
  assert.deepEqual([getOfficeGrant(), officeTrialUserIds(), told], [null, [], 0]);
  setOfficeGrant({ userId: guest.id, access: openAccess() });
  assert.equal(canAccessOffice(guest, false), true);
  const kept = getOfficeGrant();
  for (const access of wrong) setOfficeGrant({ userId: guest.id, access: access as never });
  assert.equal(getOfficeGrant(), kept);
  assert.equal(told, 1);
  setOfficeGrant({ userId: guest.id, access: OFFICE_ACCESS_CLOSED });
  assert.equal(canAccessOffice(guest, false), false);
});

test('문의 글자: 시험 계정은 코드에 적힌 목록이 아니라 답에서 오고, 메뉴와 화면은 그 답이 바뀔 때 다시 그린다', () => {
  const src = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
  const flag = src('features/playground/featureFlag.ts'), sidebar = src('components/layout/Sidebar.tsx'), app = src('App.tsx'), grant = src('features/office/officeGrant.ts');
  assert.match(flag, /trialUserIds: readonly string\[\] = officeTrialUserIds\(\),/);
  assert.doesNotMatch(flag, /OFFICE_TRIAL_USER_IDS/);
  // featureFlag.ts 가 officeGrant.ts 를 가져온다 → officeGrant.ts 는 타입 말고는 아무것도 가져오지 않는다(돌고 도는 가져오기 없음)
  assert.equal((grant.match(/^import /gm) ?? []).length, (grant.match(/^import type /gm) ?? []).length);
  // 메뉴: 거르는 줄은 그대로, 목록을 다시 고르는 까닭에 답이 든다
  const items = sidebar.slice(sidebar.indexOf('const navItems = useMemo('), sidebar.indexOf('const [showSplash'));
  assert.match(sidebar, /const officeIds = useSyncExternalStore\(subscribeOfficeGrant, officeTrialUserIds\);/);
  assert.match(items, /canAccessOffice\(currentUser\)\)/);
  assert.match(items, /\[currentUser, currentUserName, officeIds\],/);
  // 화면: 묻는 줄 · 지켜보는 줄 · 문을 거치는 줄이 이 순서로 잇달아 있다(모두 일찍 돌아가는 return 들보다 앞이다)
  assert.match(app, /useOfficeAccess\(currentUser\);\r?\n\s*useSyncExternalStore\(subscribeOfficeGrant, officeTrialUserIds\);\r?\n\s*const safeCurrentView = resolveAllowedView\(currentView, currentUser\);/);
  assert.equal((app.match(/useOfficeAccess\(/g) ?? []).length, 1);
  // 위젯 창에서는 묻지 않는다 — 사무실 새 창(v1.169.0)만 자기 본문에서 한 번 묻는다(창마다 자기 기억을 쥔다)
  const popup = src('views/WidgetPopup.tsx');
  assert.doesNotMatch(src('main.tsx'), /useOfficeAccess|officeAccessGet/);
  assert.doesNotMatch(popup, /officeAccessGet/);
  assert.deepEqual(popup.match(/useOfficeAccess\(/g), ['useOfficeAccess(']);
  const officeBody = popup.slice(popup.indexOf('function OfficePopupBody()'), popup.indexOf('interface WidgetPopupEntry'));
  assert.match(officeBody, /useOfficeAccess\(currentUser, officeAlwaysShown\);/);
});

// 훅은 React 를 작은 흉내로 바꿔 돌린다: 다시 그리기(render)마다 효과의 까닭(deps)이 바뀌었을 때만 치우고 다시 건다.
type Identity = { id?: unknown; name?: unknown } | null;
async function accessHook(t: TestContext) {
  const bundled = await build({
    stdin: {
      contents: "export * from './src/features/office/useOfficeAccess'; export * from './src/features/office/officeGrant'; export { canAccessOffice } from './src/features/playground/featureFlag';",
      resolveDir: process.cwd(), loader: 'ts',
    },
    bundle: true, write: false, platform: 'node', format: 'cjs', logLevel: 'silent', external: ['react', 'sonner', '@/stores/useAppStore'],
  });
  const refs: { current: unknown }[] = [];
  let cursor = 0, effect: (() => (() => void) | undefined) | null = null, deps: unknown[] | null = null, cleanup: (() => void) | undefined, changed = false;
  const react = {
    useRef: (value: unknown) => (refs[cursor++] ??= { current: value }),
    useEffect: (next: typeof effect, nextDeps: unknown[]) => { changed = !deps || nextDeps.some((value, i) => value !== deps![i]); effect = next; deps = nextDeps; },
  };
  const toasts: string[] = [], moved: string[] = [];
  const screen = { currentView: 'dashboard', setView: (view: string) => { moved.push(view); } };
  const module = { exports: {} as any };
  new Function('require', 'module', 'exports', bundled.outputFiles[0].text)((id: string) => {
    if (id === 'react') return react;
    if (id === 'sonner') return { toast: (text: string) => { toasts.push(text); } };
    if (id === '@/stores/useAppStore') return { useAppStore: { getState: () => screen } };
    throw new Error(`뜻밖의 가져오기: ${id}`);
  }, module, module.exports);
  const asked: { resolve: (answer: OfficeAnswer<OfficeAccess>) => void; reject: (error: Error) => void }[] = [];
  const heard = new Set<(access: OfficeAccess) => void>();
  const bridge = {
    officeAccessGet: () => new Promise<OfficeAnswer<OfficeAccess>>((resolve, reject) => { asked.push({ resolve, reject }); }),
    onOfficeAccessChanged: (callback: (access: OfficeAccess) => void) => { heard.add(callback); return () => { heard.delete(callback); }; },
  };
  const before = (globalThis as any).window;
  (globalThis as any).window = { electronAPI: bridge };
  const noise: unknown[] = [];
  for (const level of ['log', 'info', 'warn', 'error'] as const) t.mock.method(console, level, (...args: unknown[]) => { noise.push(args); });
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  t.after(() => { cleanup?.(); (globalThis as any).window = before; });
  return {
    ...module.exports as { canAccessOffice(user: Identity, preview: boolean): boolean; getOfficeGrant(): { userId: string; access: OfficeAccess } | null; OFFICE_CLOSED_NOTE: string },
    asked, heard, toasts, moved, noise, screen,
    window: (globalThis as any).window as { electronAPI?: Partial<typeof bridge> },
    render(user: Identity) {
      cursor = 0; changed = false;
      module.exports.useOfficeAccess(user);
      if (changed) { cleanup?.(); cleanup = effect!() ?? undefined; }
    },
    send(access: OfficeAccess) { for (const callback of [...heard]) callback(access); },
    settle: () => new Promise<void>((resolve) => { setImmediate(resolve); }),
    tick: (ms: number) => t.mock.timers.tick(ms),
  };
}

test('훅: 로그인한 계정마다 한 번 묻고, 허락의 답이 오면 열린다. 답이 왔다고 화면을 옮기지 않고, 되풀이해 묻지 않는다', async (t) => {
  const hook = await accessHook(t);
  hook.render(null);
  assert.equal(hook.asked.length, 0, '로그인 전에는 묻지 않는다');
  hook.render(guest);
  hook.render({ ...guest });   // 같은 계정의 새 객체(사용자 목록을 다시 받음 · 비밀번호 바꿈)
  assert.equal(hook.asked.length, 1);
  assert.equal(hook.heard.size, 1);
  assert.equal(hook.canAccessOffice(guest, false), false);
  hook.asked[0].resolve({ ok: true, value: openAccess() });
  await hook.settle();
  assert.equal(hook.canAccessOffice(guest, false), true);
  assert.deepEqual(hook.getOfficeGrant(), { userId: guest.id, access: openAccess() });
  assert.deepEqual(hook.moved, [], "기본 시작 화면이 사무실이어도 보던 화면 그대로다");
  hook.tick(3_600_000);
  await hook.settle();
  assert.equal(hook.asked.length, 1, '한 시간이 지나도 다시 묻지 않는다');
  // 그 뒤로는 메인이 알려 준 답만 넣는다
  hook.send(openAccess({ live: true, version: 9 }));
  assert.equal(hook.getOfficeGrant()?.access.version, 9);
  assert.deepEqual([hook.toasts, hook.noise], [[], []]);
});

test('훅: 계정이 바뀌면 답을 기다리지 않고 먼저 닫고, 늦게 온 앞 계정의 답과 신호는 버린다', async (t) => {
  const hook = await accessHook(t);
  hook.render(guest);
  hook.asked[0].resolve({ ok: true, value: openAccess() });
  await hook.settle();
  hook.screen.currentView = 'office';
  hook.render(outsider);
  assert.equal(hook.getOfficeGrant(), null, '새 답이 오기 전에 비었다');
  assert.equal(hook.canAccessOffice(guest, false), false);
  assert.equal(hook.asked.length, 2);
  assert.equal(hook.heard.size, 1, '앞 계정의 듣는 자리는 치웠다');
  // 두 번째 물음의 답보다 세 번째 계정이 먼저다: 늦게 온 outsider 의 허락은 guest 의 것이 되지 않는다
  hook.render(guest);
  hook.asked[1].resolve({ ok: true, value: openAccess({ version: 77 }) });
  await hook.settle();
  assert.equal(hook.getOfficeGrant(), null);
  assert.equal(hook.canAccessOffice(guest, false), false);
  assert.equal(hook.canAccessOffice(outsider, false), false);
  hook.tick(1000);
  assert.deepEqual(hook.toasts, [], '계정을 바꾼 것은 알리지 않는다');
});

test('훅: 물음이 실패하거나(여섯 까닭 · 던짐) 다리가 없으면 닫힌 채 조용하다', async (t) => {
  const hook = await accessHook(t);
  for (const why of ['not-ready', 'sign-in', 'denied', 'refused', 'offline', 'held'] as OfficeWhy[]) {
    hook.render(null);
    hook.render(guest);
    hook.asked.at(-1)!.resolve({ ok: false, why, message: '안 됐어요' });
    await hook.settle();
    assert.equal(hook.getOfficeGrant(), null, why);
  }
  hook.render(null);
  hook.render(guest);
  hook.asked.at(-1)!.reject(new Error('끊김'));
  await hook.settle();
  assert.equal(hook.getOfficeGrant(), null);
  // 처음 물음이 실패한 뒤, 연결이 돌아와 메인이 다시 물은 답이 오면 열린다
  hook.send(openAccess());
  assert.equal(hook.canAccessOffice(guest, false), true);
  // 옛 실행 파일: 다리가 없다
  hook.render(null);
  hook.window.electronAPI = {};
  const asked = hook.asked.length;
  hook.render(guest);
  hook.window.electronAPI = undefined;
  hook.render(null);
  hook.render(guest);
  assert.equal(hook.asked.length, asked);
  assert.equal(hook.getOfficeGrant(), null);
  hook.tick(1000);
  assert.deepEqual([hook.toasts, hook.noise], [[], []]);
});

test('훅: 다리가 어긋난 값으로 답하거나 바로 던져도 닫힌 채 조용하고(전역 오류 띠 없음), 그다음 바른 답은 들어간다', async (t) => {
  const hook = await accessHook(t);
  const loose: unknown[] = [];
  const caught = (error: unknown) => { loose.push(error); };
  process.on('unhandledRejection', caught);
  t.after(() => { process.off('unhandledRejection', caught); });
  const odd: [string, () => unknown][] = [
    ['값 없음', async () => undefined], ['null', async () => null], ['글자', async () => '네'],
    ['value 가 null', async () => ({ ok: true, value: null })], ['value 없음', async () => ({ ok: true })],
    ['value 가 글자', async () => ({ ok: true, value: '네' })], ['빈 value', async () => ({ ok: true, value: {} })], ['명단 없는 허락', async () => ({ ok: true, value: { allowed: true } })],
    ['Promise 가 아님', () => ({ ok: true, value: null })], ['바로 던짐', () => { throw new TypeError('다리가 어긋났다'); }],
  ];
  for (const [name, get] of odd) {
    hook.render(null);
    hook.window.electronAPI!.officeAccessGet = get as never;
    hook.render(guest);
    await hook.settle();
    assert.equal(hook.getOfficeGrant(), null, name);
    assert.equal(hook.heard.size, 1, name);
    // 메인이 알려 주는 값도 어긋나면 버린다 — 바른 답이 오면 열린다
    for (const wrong of [undefined, null, '네', {}, { allowed: true }]) hook.send(wrong as never);
    assert.equal(hook.getOfficeGrant(), null, name);
    hook.send(openAccess());
    assert.equal(hook.canAccessOffice(guest, false), true, name);
  }
  // 사무실을 보는 중에 어긋난 값이 와도 화면은 그대로다
  hook.screen.currentView = 'office';
  for (const wrong of [undefined, null, '네', {}, { allowed: true }]) hook.send(wrong as never);
  hook.tick(1000);
  assert.equal(hook.canAccessOffice(guest, false), true);
  await hook.settle();
  assert.deepEqual([loose, hook.toasts, hook.noise], [[], [], []]);
});

test('훅: 사무실을 보다가 명단에서 빠지면 한 번 알린다 — 다른 화면 · 로그아웃 · 한솔 계정에는 알리지 않는다', async (t) => {
  const hook = await accessHook(t);
  const note = '지금은 사무실을 볼 수 없어요. 꾸민 책상은 그대로 남아 있어요.';
  const enter = (view: string, user: Identity = guest) => { hook.render(null); hook.render(user); hook.send(openAccess()); hook.screen.currentView = view; hook.toasts.length = 0; };
  enter('office');
  hook.send(OFFICE_ACCESS_CLOSED);
  assert.equal(hook.canAccessOffice(guest, false), false, '화면은 바로 닫힌다');
  hook.screen.currentView = 'dashboard';   // App 이 대시보드로 보낸다
  hook.send({ ...OFFICE_ACCESS_CLOSED });
  hook.tick(1000);
  assert.deepEqual(hook.toasts, [note]);
  hook.tick(10_000);
  assert.deepEqual(hook.toasts, [note], '한 번뿐이다');
  // 다른 화면을 보던 사람에게는 메뉴만 조용히 사라진다
  enter('scenes');
  hook.send(OFFICE_ACCESS_CLOSED);
  hook.tick(1000);
  assert.deepEqual(hook.toasts, []);
  // 로그아웃: 메인의 로그인이 먼저 바뀌어 닫힘이 먼저 오고, 바로 뒤에 화면의 계정이 빈다
  enter('office');
  hook.send(OFFICE_ACCESS_CLOSED);
  hook.render(null);
  hook.tick(1000);
  assert.deepEqual(hook.toasts, []);
  // 로그아웃만 했다
  enter('office');
  hook.render(null);
  hook.tick(1000);
  assert.deepEqual(hook.toasts, []);
  // 뺐다가 바로 다시 넣었다
  enter('office');
  hook.send(OFFICE_ACCESS_CLOSED);
  hook.send(openAccess());
  hook.tick(1000);
  assert.deepEqual(hook.toasts, []);
  // 한솔 계정은 답이 닫힘이어도 사무실을 그대로 본다
  enter('office', hansol);
  hook.send(OFFICE_ACCESS_CLOSED);
  hook.tick(1000);
  assert.equal(hook.canAccessOffice(hansol, false), true);
  assert.deepEqual(hook.toasts, []);
});

// ─── '같이 있기' 패널 ───

type PanelModule = {
  OfficeTogetherPanel(props: OfficeTogetherPanelProps): React.ReactNode;
  OfficePicks: new () => { getState(): Readonly<Record<string, OfficePick>>; subscribe(listener: () => void): () => void; pick(key: string, on: boolean, save: () => Promise<OfficeAnswer<OfficeAccess>>): Promise<void>; fresh(): void };
  officeTogetherFail(answer: { why: OfficeWhy; message: string } | null): string;
  officeSavedAtText(savedAt: string | null): string;
  officeTogetherPeople(users: { id: string; name: string }[], me: string): { id: string; name: string; mark: string }[];
  OfficeSettleContext: React.Context<() => void>;
};
let panelModule: Promise<PanelModule> | null = null;
/** 마지막으로 그린 label 과 input 의 props. 브라우저가 부르는 차례대로 손으로 불러 본다. */
const drawn: { type: 'label' | 'input'; props: any }[] = [];
function loadPanel(): Promise<PanelModule> {
  return panelModule ??= build({
    stdin: { contents: "export * from './src/features/office/ui/OfficeTogetherPanel'; export { OfficeSettleContext } from './src/features/office/ui/OfficeDecoBits';", resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    external: ['react', 'react/jsx-runtime'], logLevel: 'silent',
  }).then((result) => {
    const module = { exports: {} as PanelModule }, real = createRequire(import.meta.url), runtime = real('react/jsx-runtime');
    const watch = (make: (...args: any[]) => unknown) => (type: any, props: any, ...rest: unknown[]) => { if (type === 'label' || type === 'input') drawn.push({ type, props }); return make(type, props, ...rest); };
    const watched = { ...runtime, jsx: watch(runtime.jsx), jsxs: watch(runtime.jsxs) };
    new Function('require', 'module', 'exports', result.outputFiles[0].text)((id: string) => (id === 'react/jsx-runtime' ? watched : real(id)), module, module.exports);
    return module.exports;
  });
}

const savedLocal = new Date(2026, 11, 14, 15, 20).toISOString();
const ownerAccess = (more: Partial<OfficeAccess> = {}) => openAccess({ owner: true, version: 0, savedAt: null, people: [hansol.id], ...more });
const sceneOf = (more: Partial<OfficeSceneStatus> = {}): OfficeSceneStatus => ({ save: 'none', savedAt: null, version: 0, upload: 'ready', note: '', ...more });
async function panelHtml(more: Partial<OfficeTogetherPanelProps> = {}, onSettle = () => {}): Promise<string> {
  const { OfficeTogetherPanel, OfficeSettleContext } = await loadPanel();
  const answer = async (): Promise<OfficeAnswer<OfficeAccess>> => ({ ok: true, value: ownerAccess() });
  drawn.length = 0;
  return renderToStaticMarkup(React.createElement(OfficeSettleContext.Provider, { value: onSettle }, React.createElement(OfficeTogetherPanel as React.FC<OfficeTogetherPanelProps>, {
    access: ownerAccess(), why: null, scene: sceneOf(), here: { rooms: 9, props: 71, wallItems: 19, arts: 1 },
    users: [hansol, guest, outsider], me: hansol.id, seated: new Set([guest.id]), showLive: true,
    onUpload() {}, onRetry() {}, onViewer: answer, onLive: answer, onClose() {}, ...more,
  })));
}
/** 줄 서 있는 저장이 나갈 틈. */
const settled = () => new Promise<void>((resolve) => { setImmediate(resolve); });
const plain = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const button = (html: string, name: string) => html.match(new RegExp(`<button[^>]*>${name}</button>`))?.[0] ?? '';
const UPLOAD_TEXT = '이 PC의 사무실(방 9 · 가구 71 · 벽에 붙인 것 19 · 그림 1)을 올려요. 올린 뒤에는 보이는 사람 모두가 이 사무실을 봐요.';
const NOT_YET = '사무실을 올려야 고른 사람에게 보여요';

test('패널 — 올리기 전: 무엇이 올라가는지와 켜진 올리기 단추, 사람은 고를 수 있되 아직 안 보인다고 적는다', async () => {
  const html = await panelHtml({ access: ownerAccess({ people: [hansol.id, guest.id] }) }), text = plain(html);
  assert.ok(text.includes(UPLOAD_TEXT));
  assert.match(button(html, '올리기'), /aria-disabled="false"/);
  assert.ok(text.includes(NOT_YET));
  assert.doesNotMatch(text, /마지막 저장|저장됨/);
  // 나는 목록에 없고, 이름순이고, 체크는 답의 명단과 자리는 seated 와 같다
  const rows = [...html.matchAll(/<li>(.*?)<\/li>/g)].map(([, row]) => [plain(row).trim(), /<input[^>]* checked=""/.test(row)]);
  assert.deepEqual(rows, [['다른 팀원 자리 있음', true], ['또 다른 팀원 자리 없음', false]]);
  assert.ok(text.includes('고른 사람에게 안 보이면 앱 업데이트나 다시 로그인이 필요할 수 있어요'));
  // 올리는 동안에는 두 번 눌리지 않는다
  assert.match(button(await panelHtml({ scene: sceneOf({ save: 'sending' }) }), '올리는 중…'), /aria-disabled="true"/);
});

test('패널 — 올린 뒤: 마지막 저장의 때와 지금 상태, 못 올렸을 때만 다시', async () => {
  const access = ownerAccess({ version: 12, savedAt: savedLocal, live: true });
  const saved = await panelHtml({ access, scene: sceneOf({ version: 12, savedAt: savedLocal, save: 'saved', upload: 'done' }) });
  assert.ok(plain(saved).includes('함께 보는 사무실 · 마지막 저장 12월 14일 15:20'));
  assert.ok(plain(saved).includes('저장됨'));
  assert.equal(button(saved, '올리기') + button(saved, '다시'), '');
  assert.equal(plain(saved).includes(NOT_YET), false);
  for (const [save, words, again] of [['waiting', '10초 뒤에 저장해요', false], ['stuck', '아직 못 올렸어요', true]] as const) {
    const html = await panelHtml({ access, scene: sceneOf({ version: 12, savedAt: savedLocal, save, upload: 'done' }) });
    assert.ok(plain(html).includes(words), save);
    assert.equal(button(html, '다시') !== '', again, save);
  }
  // 맞추기가 아직 때를 모르면 출입의 답에 실린 때를 쓴다. 맞추기의 한 줄은 그대로 보인다.
  const note = '그림 하나를 읽지 못해 올리지 않았어요';
  const early = plain(await panelHtml({ access, scene: sceneOf({ upload: 'done', note }) }));
  assert.ok(early.includes('마지막 저장 12월 14일 15:20') && early.includes(note));
});

test('패널 — 로그인이 끝난 날: 올리기가 꺼지고 까닭만 적는다. 고르는 칸과 켜고 끄기는 보이지 않는다', async () => {
  for (const access of [OFFICE_ACCESS_CLOSED, ownerAccess()]) {
    const html = await panelHtml({ access, why: 'sign-in' });
    assert.match(button(html, '올리기'), /aria-disabled="true"/);
    assert.ok(plain(html).includes('다시 로그인하면 사무실이 올라가요'));
    // 명단을 모르는 채 빈 체크 칸을 보이면 '아무도 안 골랐다'로 읽힌다
    assert.doesNotMatch(html, /type="checkbox"|보이는 사람<|켜기 \/ 끄기/);
  }
  // 이미 올렸으면 올리기를 다시 권하지 않는다
  const after = await panelHtml({ access: ownerAccess({ version: 4, savedAt: savedLocal }), why: 'sign-in' });
  assert.equal(button(after, '올리기'), '');
  assert.ok(plain(after).includes('다시 로그인하면 사무실이 올라가요'));
});

test('패널 — 올리기가 꺼지는 네 경우마다 까닭이 다르고, 켜진 경우에는 까닭이 없다', async () => {
  const notes: Record<string, string> = {
    'no-file': '이 PC에는 꾸민 사무실이 없어요. 꾸민 PC에서 올려 주세요',
    default: '이 PC에는 꾸민 사무실이 없어요. 꾸민 PC에서 올려 주세요',
    unread: '읽지 못했어요. 앱을 다시 켜 보세요',
    off: '개발용 앱에서는 함께 보는 사무실에 저장하지 않아요',
  };
  for (const [upload, note] of Object.entries(notes)) {
    const html = await panelHtml({ scene: sceneOf({ upload: upload as OfficeSceneStatus['upload'] }) });
    assert.match(button(html, '올리기'), /aria-disabled="true"/, upload);
    assert.ok(plain(html).includes(note), upload);
  }
  const ready = plain(await panelHtml());
  for (const note of Object.values(notes)) assert.equal(ready.includes(note), false);
  // 개발용 앱은 이미 올린 사무실에도 저장하지 않는다 — 그때도 적는다
  assert.ok(plain(await panelHtml({ access: ownerAccess({ version: 4, savedAt: savedLocal }), scene: sceneOf({ upload: 'off' }) })).includes(notes.off));
});

test('패널 — 연결이 안 된 날: 모르는 것을 아는 척하지 않는다(올린 적 없음 · 아무도 안 골랐음 · 꺼져 있음)', async () => {
  const never = await panelHtml({ access: OFFICE_ACCESS_CLOSED, why: 'offline' });
  assert.equal(button(never, '올리기'), '', '올린 적이 있는지 모른다');
  assert.doesNotMatch(never, /type="checkbox"/);
  assert.ok(button(never, '다시'));
  // 앞서 받은 답이 있으면 명단은 마지막 답 그대로 보이고, 켜져 있는지만 모른다고 적는다(앱이 안전하게 꺼 둔 값이라)
  const kept = await panelHtml({ access: ownerAccess({ version: 4, savedAt: savedLocal, people: [hansol.id, guest.id] }), why: 'offline' });
  assert.match(kept, /type="checkbox"[^>]* checked=""/);
  assert.ok(plain(kept).includes('지금은 켜져 있는지 알 수 없어요'));
  assert.equal(button(kept, '켬') + button(kept, '끔'), '');
  // 밀린 저장이 함께 있어도 '다시'는 하나다
  const stuck = await panelHtml({ access: ownerAccess({ version: 4, savedAt: savedLocal }), why: 'offline', scene: sceneOf({ version: 4, save: 'stuck', upload: 'done' }) });
  assert.ok(plain(stuck).includes('아직 못 올렸어요'));
  assert.equal((stuck.match(/>다시<\/button>/g) ?? []).length, 1);
  // 서버 글이 아직 없을 때와 답을 기다리는 동안
  const early = await panelHtml({ access: OFFICE_ACCESS_CLOSED, why: 'not-ready' });
  assert.ok(plain(early).includes('지금은 이 PC에서 혼자 쓰는 사무실이에요'));
  assert.equal(button(early, '올리기') + button(early, '다시'), '');
  assert.ok(plain(await panelHtml({ access: OFFICE_ACCESS_CLOSED })).includes('확인하는 중이에요'));
});

test('패널 — 켜고 끄기와 숫자 자리: 묶음에 없으면 그리지 않고, 있으면 지금 값과 지워지는 것을 적는다', async () => {
  const on = await panelHtml({ access: ownerAccess({ live: true }), meter: React.createElement('section', { id: 'meter' }, '시험 숫자') });
  assert.match(button(on, '켬'), /aria-pressed="true"/);
  assert.match(button(on, '끔'), /aria-pressed="false"/);
  assert.ok(plain(on).includes('끄면 걷는 모습과 채팅이 사라지고 오늘 채팅도 지워져요. 사무실과 책상은 그대로 보여요'));
  assert.match(on, /<section id="meter">시험 숫자<\/section><\/aside>$/, '맨 아래');
  assert.match(button(await panelHtml(), '끔'), /aria-pressed="true"/);
  const off = await panelHtml({ showLive: false });
  assert.doesNotMatch(off, /켜기 \/ 끄기|오늘 채팅|id="meter"/);
});

test('패널의 글에는 기술 용어가 없다(까닭 · 상태의 모든 조합)', async () => {
  const { officeTogetherFail } = await loadPanel();
  const whys: (OfficeWhy | null)[] = [null, 'not-ready', 'sign-in', 'denied', 'conflict', 'refused', 'offline', 'held'];
  const terms = /서버|동기화|버전|토큰|세션|데이터|네트워크|요청|API|undefined|null/;
  for (const why of whys) {
    assert.doesNotMatch(officeTogetherFail(why && { why, message: '' }), terms);
    for (const version of [0, 5]) for (const upload of ['ready', 'no-file', 'default', 'unread', 'done', 'off'] as const) for (const save of ['none', 'saved', 'waiting', 'sending', 'stuck'] as const) {
      for (const access of [OFFICE_ACCESS_CLOSED, ownerAccess({ version })]) assert.doesNotMatch(plain(await panelHtml({ access, why, scene: sceneOf({ version, upload, save }) })), terms);
    }
  }
});

test('고르기: 누르자마자 바뀌고, 안 되면 되돌리고 까닭을 남긴다. 한 사람이 저장되는 동안 그 사람만 다시 눌리지 않는다', async () => {
  const { OfficePicks, officeTogetherFail } = await loadPanel();
  const picks = new OfficePicks();
  let told = 0;
  picks.subscribe(() => { told += 1; });
  const held: Record<string, (answer: OfficeAnswer<OfficeAccess>) => void> = {}, sent: string[] = [];
  const save = (who: string) => () => new Promise<OfficeAnswer<OfficeAccess>>((resolve) => { sent.push(who); held[who] = resolve; });
  const a = picks.pick('a', true, save('a'));
  assert.deepEqual(picks.getState().a, { on: true, busy: true, fail: '' }, '답을 기다리지 않는다');
  assert.equal(told, 1);
  await picks.pick('a', false, save('a 또'));
  const b = picks.pick('b', true, save('b'));
  assert.deepEqual(picks.getState().b, { on: true, busy: true, fail: '' }, '다른 사람의 체크는 앞의 저장을 기다리지 않는다');
  await settled();
  assert.deepEqual(sent, ['a'], '보내는 것은 하나씩이다. 같은 사람은 한 번뿐');
  // 먼저 온 새 답(명단에 아직 b 가 없을 수 있다)은 저장하는 중인 칸을 건드리지 않는다
  held.a({ ok: true, value: ownerAccess() });
  await a;
  assert.deepEqual(picks.getState().a, { on: true, busy: false, fail: '' }, '새 답이 올 때까지 고른 대로 보인다');
  await settled();
  assert.deepEqual(sent, ['a', 'b'], '앞의 답이 온 뒤에 다음 것이 나간다');
  picks.fresh();
  assert.deepEqual(Object.keys(picks.getState()), ['b']);
  // 안 되면 받은 값으로(null) 되돌리고 까닭을 남긴다. 까닭은 다른 사람의 답이 와도 남고, 다시 누르면 사라진다
  held.b({ ok: false, why: 'refused', message: '없는 사용자예요.' });
  await b;
  assert.deepEqual(picks.getState().b, { on: null, busy: false, fail: '없는 사용자예요.' });
  picks.fresh();
  assert.equal(picks.getState().b.fail, '없는 사용자예요.');
  const again = picks.pick('b', true, () => Promise.reject(new Error('끊김')));
  assert.equal(picks.getState().b.fail, '');
  await again;
  assert.deepEqual(picks.getState().b, { on: null, busy: false, fail: officeTogetherFail(null) });
  // 까닭마다 글이 있고, 서버와 앱이 말한 글은 그대로다
  assert.equal(officeTogetherFail({ why: 'held', message: '개발용 앱에서는 저장하지 않아요.' }), '개발용 앱에서는 저장하지 않아요.');
  for (const why of ['not-ready', 'sign-in', 'denied', 'conflict', 'refused', 'offline', 'held'] as OfficeWhy[]) assert.ok(officeTogetherFail({ why, message: '' }).length > 5, why);
});

test('고르기: 잇달아 고른 셋의 답이 늦고 빠르기가 달라도, 저장된 사람의 체크가 풀려 보이지 않는다', async () => {
  const { OfficePicks } = await loadPanel();
  const picks = new OfficePicks();
  const server = new Set<string>([hansol.id]);
  let access = ownerAccess(), sending = 0, most = 0;
  // 서버는 처리한 순간의 명단으로 답하고, 답이 닿는 데 걸리는 시간은 저마다 다르다(첫 답이 가장 늦다). 온 답은 access 에 넣고 화면이 따른다.
  const save = (who: string, ms: number) => async (): Promise<OfficeAnswer<OfficeAccess>> => {
    most = Math.max(most, ++sending);
    server.add(who);
    const value = ownerAccess({ people: [...server] });
    await new Promise((resolve) => { setTimeout(resolve, ms); });
    sending -= 1;
    access = value;
    picks.fresh();
    return { ok: true, value };
  };
  const shown = () => ['a', 'b', 'c'].map((who) => picks.getState()[who]?.on ?? access.people.includes(who));
  const all = [picks.pick('a', true, save('a', 45)), picks.pick('b', true, save('b', 25)), picks.pick('c', true, save('c', 5))];
  assert.deepEqual(shown(), [true, true, true], '누른 순간');
  const seen: boolean[][] = [];
  picks.subscribe(() => { seen.push(shown()); });
  await Promise.all(all);
  assert.deepEqual(access.people, [hansol.id, 'a', 'b', 'c'], '마지막에 온 답에 셋이 다 있다');
  picks.fresh();
  assert.deepEqual(shown(), [true, true, true]);
  assert.ok(seen.length > 0 && seen.every((row) => row.every(Boolean)), '가운데에도 풀려 보인 적이 없다');
  assert.equal(most, 1, '서버에는 한 번에 하나');
});

test('고르기: 저장이 바로 던지거나 값 없이 끝나도 칸이 잠기지 않고, 그 자리에 한 줄을 남기고, 뒤의 고르기가 막히지 않는다', async () => {
  const { OfficePicks, officeTogetherFail } = await loadPanel();
  const picks = new OfficePicks();
  const odd: (() => unknown)[] = [() => { throw new TypeError('다리가 없다'); }, () => undefined, async () => undefined, async () => null, async () => { throw new Error('끊김'); }];
  const all = odd.map((save, i) => picks.pick(`odd${i}`, true, save as never));
  let saved = false;
  const last = picks.pick('last', true, async () => { saved = true; return { ok: true, value: ownerAccess() }; });
  await Promise.all([...all, last]);
  for (const i of odd.keys()) assert.deepEqual(picks.getState()[`odd${i}`], { on: null, busy: false, fail: officeTogetherFail(null) }, String(i));
  assert.deepEqual([saved, picks.getState().last], [true, { on: true, busy: false, fail: '' }]);
});

test('마우스로 이름을 눌러도 포커스가 무대로 돌아가고, 키보드로 고르면 그 칸에 남는다', async () => {
  let settled = 0;
  await panelHtml({}, () => { settled += 1; });
  const [label, other] = drawn.filter(({ type }) => type === 'label').map(({ props }) => props), [input, otherInput] = drawn.filter(({ type }) => type === 'input').map(({ props }) => props);
  const from = (act: () => void) => { const before = settled; act(); return settled - before; };
  // 이름을 누르면 브라우저는 label 에 pointerdown 을, 칸에는 detail 이 0 인 click 을 보낸다
  assert.equal(from(() => { label.onPointerDown(); input.onClick({ detail: 0 }); }), 1, '이름');
  assert.equal(from(() => { label.onPointerDown(); input.onClick({ detail: 1 }); }), 1, '칸');
  assert.equal(from(() => { input.onClick({ detail: 0 }); }), 0, '앞의 마우스가 다음 고르기에 남지 않는다');
  assert.equal(from(() => { label.onKeyDown(); input.onClick({ detail: 0 }); }), 0, '빈칸');
  // 이름을 누른 채 밖에서 떼면 click 이 없다 → 그다음 다른 사람에서 누른 빈칸은 키보드다
  assert.equal(from(() => { label.onPointerDown(); other.onKeyDown(); otherInput.onClick({ detail: 0 }); }), 0, '누르다 만 뒤의 빈칸');
});

test('사람 목록: 나를 빼고 이름순, 이름이 같은 사람에게만 아이디 앞 네 글자. 때는 이 PC 의 시각이다', async () => {
  const { officeTogetherPeople, officeSavedAtText } = await loadPanel();
  const users = [{ id: 'me00', name: '한솔' }, { id: 'zzzz9999', name: '김가' }, { id: 'aaaa1111', name: '이나' }, { id: 'bbbb2222', name: '김가' }, { id: 'cccc3333', name: '한솔' }];
  assert.deepEqual(officeTogetherPeople(users, 'me00'), [
    { id: 'bbbb2222', name: '김가', mark: 'bbbb' }, { id: 'zzzz9999', name: '김가', mark: 'zzzz' }, { id: 'aaaa1111', name: '이나', mark: '' }, { id: 'cccc3333', name: '한솔', mark: 'cccc' },
  ]);
  assert.match(await panelHtml({ users, me: 'me00' }), /김가<small>bbbb<\/small>/);
  assert.equal(officeSavedAtText(new Date(2027, 0, 3, 4, 5).toISOString()), '1월 3일 04:05');
  assert.equal(officeSavedAtText(null) + officeSavedAtText('어제'), '');
});

test('패널은 props 로만 이어진다: 가게도 다리도 가져오지 않고, 체크와 켜고 끄기는 고르기 하나를 거친다', () => {
  const panel = readFileSync(new URL('../src/features/office/ui/OfficeTogetherPanel.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(panel, /@\/stores|electronAPI|officeGrant'|toast\(/);
  assert.match(panel, /onChange=\{\(\) => \{ void picks\.pick\(key, !on, \(\) => onViewer\(person\.id, !on\)\); \}\}/);
  assert.match(panel, /void picks\.pick\('live', on, \(\) => onLive\(on\)\);/);
  assert.match(panel, /useEffect\(\(\) => picks\.fresh\(\), \[picks, access\]\);/);
  assert.match(panel, /useOfficePanelEsc\(onClose, covered\);/);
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

test('decorating is one account\'s: nobody else gets the button, and the store would not open for them either', () => {
  assert.equal(canEditOffice(hansol, false), true);
  assert.equal(canEditOffice(previewHansol, true), true, 'the preview\'s 배한솔 too');
  assert.equal(canEditOffice(previewHansol, false), false);
  for (const user of others) assert.equal(canEditOffice(user as never, false), false, JSON.stringify(user));
  // an account on the trial list walks in the office but does not decorate (the list is for phase 2's testers)
  const tester = { id: 'a2a5b1c0-0000-4000-8000-000000000001', name: '다른 팀원' };
  assert.equal(canAccessOffice(tester, false, [tester.id]), true);
  assert.equal(canEditOffice(tester, false), false);
  const flag = readFileSync(new URL('../src/features/playground/featureFlag.ts', import.meta.url), 'utf8');
  assert.match(flag, /export function canEditOffice\([\s\S]*?\): boolean \{\r?\n\s*return canAccessPlayground\(user, previewMode\);\r?\n\}/, 'no trial list in it');
  // the screen: the button and the panel are rendered only under that one value, and the same value is what the store is made with
  const view = readFileSync(new URL('../src/features/office/OfficeView.tsx', import.meta.url), 'utf8');
  assert.match(view, /const canEdit = canEditOffice\(currentUser\);/);
  // (the store is made where the office is opened — officeOpening.ts; a guest's store and the empty one of a failed opening are closed outright)
  const opening = readFileSync(new URL('../src/features/office/officeOpening.ts', import.meta.url), 'utf8');
  assert.match(view, /openOffice\(\{\s*bridge: window\.electronAPI, me: userId, owner: canEdit, canEdit, /);
  assert.deepEqual(opening.match(/new OfficeDecoStore\(\{[^\n]*?canEdit: [\w.]+/g)?.map((made) => made.split('canEdit: ')[1]), ['options.canEdit', 'false', 'false']);
  const buttons = view.match(/<button[^>]*className="office-deco-toggle"/g) ?? [];
  assert.equal(buttons.length, 1);
  assert.match(view, /\{canEdit && store && problem === 'none' && \(\r?\n\s*<button type="button" className="office-deco-toggle"/);
  assert.match(view, /\{canEdit && store && editing && <OfficeDecoPanel /);
  assert.equal((view.match(/<OfficeDecoPanel /g) ?? []).length, 1);
  // nothing else in the office's own files turns decorating on
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('../src/features/office/ui/OfficeDecoPanel.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(stage + panel, /setOn\(/);
  // (v1.170.0: 게임방 대기실이 펴질 때(foldClub) 꾸미기를 끈다 — 끄기만 하므로 켜는 곳은 여전히 꾸미기 단추 하나다)
  assert.deepEqual(view.match(/setOn\([^)]*\)/g), ['setOn(false)', 'setOn(!editing)']);
  // and even if something called it: a store made for an account that may not decorate stays closed
  const store = new OfficeDecoStore({ initial: { layout: DEFAULT_OFFICE_LAYOUT, mySeat: null }, canEdit: canEditOffice(others[0] as never, false) });
  store.setOn(true);
  assert.equal(store.getState().edit.on, false);
  store.setRoomColor(0, 'floor', '#4b5d7a');
  assert.equal(store.getState().deco.layout, DEFAULT_OFFICE_LAYOUT);
});
