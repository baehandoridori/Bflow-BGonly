import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import { emptyOfficeArtLibrary, OfficeArtStore, officeArtLibraryToSaved } from '../src/features/office/domain/officeArtStore.ts';
import { officeGuestArtKey, type OfficeGuestDecoRead } from '../src/features/office/domain/officeGuestDeco.ts';
import { partSample } from '../src/features/office/domain/officeParts.ts';
import type { OfficeGuestDecoHook, OfficeGuestDecoInput, OfficeGuestEdit } from '../src/features/office/useOfficeGuestDeco.tsx';

// React와 패널만 대신한다. 훅의 상자, 실제 무대의 가구 읽기, 예약된 전송은 그대로 사용한다.
async function loadGuest() {
  const bundle = await build({
    entryPoints: ['src/features/office/useOfficeGuestDeco.tsx'], bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic',
    write: false, external: ['react', 'react/jsx-runtime', './ui/OfficeGuestDecoPanel'],
  });
  const module = { exports: {} as { useOfficeGuestDeco(input: OfficeGuestDecoInput): OfficeGuestDecoHook } };
  const require = createRequire(import.meta.url);
  const refs: { current: unknown }[] = [];
  let pos = 0;
  const hooks = {
    useRef: (initial: unknown) => refs[pos++] ??= { current: initial },
    useState: (initial: unknown) => [initial, () => {}],
    useCallback: (fn: unknown) => fn,
    useEffect: (fn: () => void) => fn(),
    useLayoutEffect: () => {},
    useSyncExternalStore: (_sub: unknown, get: () => unknown) => get(),
  };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)((id: string) =>
    id === 'react' ? hooks : id.endsWith('/OfficeGuestDecoPanel') ? { OfficeGuestDecoPanel: () => null } : require(id),
  module, module.exports);
  return (input: OfficeGuestDecoInput) => { pos = 0; return module.exports.useOfficeGuestDeco(input); };
}

test('손님 그림은 저장 전에도 돌릴 수 있고, 동료 갱신·무대 재연결·실패 복구에 섞이지 않는다', async t => {
  const render = await loadGuest();
  const run = await runOfficeStage();
  const me = 'me', other = new OfficeArtStore({ initial: emptyOfficeArtLibrary() });
  const desk = other.createArt('stand', 2, 2, partSample(200, 200, 'desk'))!;
  const peerKind = officeGuestArtKey('other', desk.id);
  const decos = new Map([['other', { arts: officeArtLibraryToSaved(other.library()).arts, items: [] }]]);
  const sent: (OfficeGuestDecoRead | null)[] = [], notes: string[] = [];
  const input = {
    me, owner: false, access: {}, ready: true, edit: null, deco: run.deco, art: run.dev.art, state: { decos },
    sync: { canSaveDeco: () => true, saveDeco: async (_id: string, value: () => OfficeGuestDecoRead | null) => {
      sent.push(value());
      return '저장 실패';
    } },
    setEdit: (edit: OfficeGuestEdit | null) => { input.edit = edit; },
    say: (note: string) => notes.push(note),
  } as unknown as OfficeGuestDecoInput;
  try {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
    const hook = render(input);
    hook.attach(run.stage);
    (hook.button as { props: { onClick(): void } }).props.onClick();
    render(input);
    const { art, deco } = input.edit!;
    const piece = art.createArt('stand', 2, 2, partSample(200, 200, 'table'))!;
    const kind = officeGuestArtKey(me, piece.id);
    assert.ok(deco.canRotate(kind));
    assert.ok(deco.canRotate(peerKind));
    assert.equal(decos.has(me), false, '서버에서 받은 원본은 그대로 둔다');
    deco.choose(kind);
    deco.rotate();
    assert.equal(deco.getState().edit.rot, 1);
    deco.pointerDown({ x: 6.5, z: 8 });
    const changed = new Map(decos);
    changed.set('another', decos.get('other')!);
    input.state = { ...input.state!, decos: changed };
    render(input);
    hook.attach(null);
    hook.attach(run.stage);
    assert.ok(deco.canRotate(kind));
    assert.ok(deco.canRotate(officeGuestArtKey('another', desk.id)));
    t.mock.timers.tick(3999);
    assert.equal(sent.length, 0);
    t.mock.timers.tick(1);
    await Promise.resolve();
    assert.equal(sent.length, 1);
    assert.equal(sent[0]?.items[0].rot, 1);
    assert.deepEqual(notes, ['저장 실패']);
    assert.equal(input.edit, null);
    render(input);
    assert.ok(!run.deco.canRotate(kind));
    assert.ok(run.deco.canRotate(peerKind));
  } finally { run.stage.dispose(); }
});
