import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import * as three from 'three';
import { DEFAULT_OFFICE_LAYOUT } from '../../src/shared/officeLayout.ts';
import type { OfficeLayout } from '../../src/shared/officeLayout.ts';
import { OfficeArtStore, emptyOfficeArtLibrary } from '../../src/features/office/domain/officeArtStore.ts';
import { OfficeDecoStore } from '../../src/features/office/domain/officeDecoStore.ts';
import type { OfficeAnimationStore } from '../../src/features/office/domain/officeAnimation.ts';
import type { OfficeWearStore } from '../../src/features/office/domain/officeWear.ts';
import type { OfficeDevHandle, OfficeStage, OfficeStageOptions } from '../../src/features/office/render/OfficeStage.ts';

/**
 * The real stage (render/OfficeStage.ts) without a screen: the file itself, bundled, with a renderer that draws nothing, a page made of
 * plain objects and a clock the test moves by hand. What is checked is what the stage does — events in, values and calls out — so a line
 * that ties two parts together cannot go missing unnoticed. Pictures are not checked here (that is done in the app's own engine).
 */

type Listener = (event: never) => void;
interface FakeElement {
  tagName: string; style: Record<string, string>; hidden: boolean; className: string; textContent: string; kids: FakeElement[]; gone: boolean; clientWidth: number; clientHeight: number; captured: number | null;
  addEventListener(type: string, listener: Listener, options?: unknown): void; removeEventListener(type: string, listener: Listener): void;
  fire(type: string, event?: object): { defaultPrevented: boolean };
  /** What is still listened to here. */
  heard(): string[];
  [name: string]: unknown;
}
export interface OfficePress { x: number; y: number; button?: number; buttons?: number }

const WIDTH = 1280, HEIGHT = 720;
/** A drawing context on which every call is allowed and nothing happens. */
const paper = (): unknown => new Proxy({}, { get: (own: Record<string, unknown>, name: string) => name in own ? own[name] : name === 'measureText' ? (text: string) => ({ width: text.length * 8 })
  : name === 'getImageData' || name === 'createImageData' ? (x: number, y: number, w = x, h = y) => ({ data: new Uint8ClampedArray((w || 1) * (h || 1) * 4) })
  : name === 'createLinearGradient' || name === 'createRadialGradient' || name === 'createPattern' ? () => ({ addColorStop() {} }) : () => undefined, set: (own: Record<string, unknown>, name: string, value) => { own[name] = value; return true; } });

function element(tag: string): FakeElement {
  const listeners = new Map<string, Listener[]>();
  let words = '';
  return {
    // As in a page: writing the text takes out what stood inside.
    get textContent() { return words; }, set textContent(text: string) { words = text; this.kids = []; },
    tagName: tag.toUpperCase(), style: {}, hidden: false, className: '', kids: [], gone: false, clientWidth: WIDTH, clientHeight: HEIGHT, width: 1, height: 1, captured: null,
    addEventListener(type, listener) { const list = listeners.get(type) ?? []; if (!list.includes(listener)) list.push(listener); listeners.set(type, list); },
    removeEventListener(type, listener) { listeners.set(type, (listeners.get(type) ?? []).filter((one) => one !== listener)); },
    fire(type, event = {}) {
      const sent = { type, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...event };
      for (const listener of [...(listeners.get(type) ?? [])]) listener(sent as never);
      return sent;
    },
    dispatchEvent(this: FakeElement, event: Event) { return !this.fire(event.type, { detail: (event as CustomEvent).detail }).defaultPrevented; },
    heard: () => [...listeners].filter(([, list]) => list.length > 0).map(([type]) => type),
    append(this: FakeElement, ...children: FakeElement[]) { this.kids.push(...children); },
    setAttribute() {}, appendChild(this: FakeElement, child: FakeElement) { this.kids.push(child); }, remove(this: FakeElement) { this.gone = true; }, classList: { add() {}, remove() {}, toggle() {} }, getContext: () => paper(),
    getBoundingClientRect: () => ({ left: 0, top: 0, right: WIDTH, bottom: HEIGHT, width: WIDTH, height: HEIGHT }),
    setPointerCapture(this: FakeElement, id: number) { this.captured = id; }, hasPointerCapture(this: FakeElement, id: number) { return this.captured === id; },
    releasePointerCapture(this: FakeElement) { this.captured = null; },
  };
}

let bundled: Promise<string> | null = null;
/** The stage's own file as one script (three stays outside, so that only its renderer is stood in for). Built once. */
const stageScript = () => bundled ??= build({
  // With my motions beside it: the stage plays the one store of the bundle, and a test draws into that one.
  stdin: { contents: "export { OfficeStage } from './render/OfficeStage.ts'; export { officeAnimation } from './domain/officeAnimation.ts'; export { officeWear } from './domain/officeWear.ts';", resolveDir: fileURLToPath(new URL('../../src/features/office/', import.meta.url)) },
  bundle: true, format: 'cjs', platform: 'neutral', write: false, external: ['three'], define: { 'import.meta.env.DEV': 'true' },
}).then((result) => result.outputFiles[0].text);

export interface OfficeStageRun {
  /** My motions, as the stage plays them. */
  animation: OfficeAnimationStore;
  /** The faces and hats of the stage under test. */
  wear: OfficeWearStore;
  stage: OfficeStage; deco: OfficeDecoStore; dev: OfficeDevHandle; canvas: FakeElement;
  /** The window itself: what the stage hears there rather than on its canvas (the keys, the right-click menu) is fired here. */
  glass: FakeElement;
  /** What the stage told the screen, in order: [name, ...values]. */
  told: unknown[][];
  /** The page: who holds the focus. Pressing the stage moves it there unless `keepsFocus` is set. */
  page: { focused: { tagName: string; type?: string; isContentEditable?: boolean; closest?(selector: string): unknown; matches?(selector: string): boolean } | null; keepsFocus: boolean; width: number; height: number;
    /** How wide one letter of page text is and how tall its line (null: text takes no room). */
    letters: { w: number; h: number } | null;
    /** A modal dialog (showModal — the 3D furniture editor, the records) stands over the page: `dialog:modal` finds it. */
    modal?: boolean };
  /** Lets this many frames pass (a sixtieth of a second each). A frame the stage did not ask for does not come. */
  frames(count: number): void;
  /** Is another frame asked for? (false: the stage rests) */
  asks(): boolean;
  /** The stage's clock (performance.now). */
  clock(): number;
  /** Lets this much time (ms) go by whether or not a frame is asked for, and gives the frames that are. With `cat` in the options the stage's timers ring on this clock too. */
  pass(ms: number): void;
  /** The window got another size. */
  resize(width: number, height: number): void;
  press(at: OfficePress): void; move(at: OfficePress): void; release(at: OfficePress): void;
  /** The right button, held from a to b in steps and not let go. */
  sweep(from: OfficePress, to: OfficePress, steps?: number): void;
  /** A turn of the wheel, with the buttons that are down meanwhile (4: the wheel itself is pressed). True: the page was kept from scrolling. */
  wheel(deltaY: number, buttons?: number): boolean;
  /** A key goes down or up anywhere in the window, as the browser tells it. */
  key(type: 'keydown' | 'keyup', event: { code: string; [more: string]: unknown }): { defaultPrevented: boolean };
  /** The focus goes there (null: nowhere), as the browser tells it. Before its events, so that `matches` answers for the moment it came. */
  focus(to: OfficeStageRun['page']['focused']): void;
  /** The window is hidden (minimised, covered) or seen again. Resolves once the stage has been told. */
  hide(hidden: boolean): Promise<void>;
  /** What stands over the stage as page text with this class: what it says (its children's words too), whether it shows, and where. */
  texts(className: string): Array<{ text: string; shown: boolean; at: string }>;
}

export async function runOfficeStage(options: Partial<OfficeStageOptions> = {}, layout: OfficeLayout = DEFAULT_OFFICE_LAYOUT): Promise<OfficeStageRun> {
  const require = createRequire(import.meta.url);
  const page: OfficeStageRun['page'] = { focused: null, keepsFocus: false, width: WIDTH, height: HEIGHT, letters: null };
  const told: OfficeStageRun['told'] = [], made: FakeElement[] = [];
  const host = element('div'), glass = element('window'), root = element('html'), doc = element('document');
  Object.assign(host, { focus: () => { if (!page.keepsFocus) page.focused = host; } });
  const fit = (to: FakeElement) => { to.clientWidth = page.width; to.clientHeight = page.height; to.getBoundingClientRect = () => ({ left: 0, top: 0, right: page.width, bottom: page.height, width: page.width, height: page.height }); };
  const words = (one: FakeElement): string => one.textContent + one.kids.map(words).join('');
  const fakeDocument = {
    createElement: (tag: string) => {
      const one = element(tag);
      Object.defineProperties(one, { offsetWidth: { get: () => words(one).length * (page.letters?.w ?? 0) }, offsetHeight: { get: () => page.letters?.h ?? 0 } });
      made.push(one);
      return one;
    }, documentElement: root, body: element('body'),
    querySelector: (selector: string) => (selector === 'dialog:modal' && page.modal ? element('dialog') : null),
    get activeElement() { return page.focused; }, visibilityState: 'visible', hidden: false, hasFocus: () => true, addEventListener: doc.addEventListener, removeEventListener: doc.removeEventListener,
  };
  let now = 1000, handle = 0, onResize: (() => void) | null = null;
  let asked: { id: number; call: (at: number) => void } | null = null;
  const timers = new Map<number, { at: number; call: () => void }>();
  class FakeRenderer {
    autoClear = true; outputColorSpace = ''; capabilities = { getMaxAnisotropy: () => 1 }; info = { memory: { geometries: 0, textures: 0 }, render: { calls: 1 } };
    state = { buffers: { stencil: { setTest() {}, setMask() {}, setFunc() {}, setOp() {}, setLocked() {} } } };
    getContext() { return { isContextLost: () => false, getFramebufferAttachmentParameter: () => 24, getContextAttributes: () => ({ antialias: true, stencil: true }) }; }
    setPixelRatio() {} setSize() {} setViewport() {} setRenderTarget() {} getRenderTarget() { return null; } setClearColor() {} getClearColor() {} getClearAlpha() { return 0; } clear() {} clearDepth() {} render() {} dispose() {} forceContextLoss() {}
  }
  Object.assign(glass, { devicePixelRatio: 1 });
  const module = { exports: {} as { OfficeStage: typeof OfficeStage; officeAnimation: OfficeAnimationStore; officeWear: OfficeWearStore } };
  const scope: Record<string, unknown> = {
    module, exports: module.exports, require: (name: string) => name === 'three' ? { ...three, WebGLRenderer: FakeRenderer } : require(name), window: glass, document: fakeDocument,
    ResizeObserver: class { constructor(call: (entries: unknown[]) => void) { onResize = () => call([]); } observe() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    getComputedStyle: () => ({ backgroundColor: 'rgb(15, 17, 23)', fontFamily: 'sans-serif' }), performance: { now: () => now },
    requestAnimationFrame: (call: (at: number) => void) => { asked = { id: ++handle, call }; return handle; }, cancelAnimationFrame: (id: number) => { if (asked?.id === id) asked = null; },
    ...(options.cat ? { setTimeout: (call: () => void, ms = 0) => { timers.set(++handle, { at: now + ms, call }); return handle; }, clearTimeout: (id: number) => { timers.delete(id); } } : {}),
  };
  new Function(...Object.keys(scope), await stageScript())(...Object.values(scope));
  const deco = new OfficeDecoStore({ initial: { layout, mySeat: null }, canEdit: true }), tell = (name: string) => (...values: unknown[]) => { told.push([name, ...values]); };
  const stage = new module.exports.OfficeStage(host as unknown as HTMLElement, {
    deco, art: new OfficeArtStore({ initial: emptyOfficeArtLibrary() }), reduceMotion: false, onContextLost: () => {},
    onViewMouse: tell('mouse'), onViewReset: tell('reset'), onViewNear: tell('near'), onViewTurn: tell('turn'), ...options,
  });
  const canvas = made.find((one) => one.tagName === 'CANVAS') as FakeElement;
  const pointer = (at: OfficePress) => ({ pointerId: 1, clientX: at.x, clientY: at.y, button: at.button ?? -1, buttons: at.buttons ?? 0 });
  const run: OfficeStageRun = {
    animation: module.exports.officeAnimation, wear: module.exports.officeWear, stage, deco, dev: (glass as unknown as { __bflowOffice: OfficeDevHandle }).__bflowOffice, canvas, glass, told, page,
    frames(count) { for (let i = 0; i < count && asked; i++) { const { call } = asked; asked = null; now += 1000 / 60; call(now); } },
    asks: () => asked !== null,
    clock: () => now,
    pass(ms) {
      for (const until = now + ms; now < until;) {
        now += 1000 / 60;
        for (const [id, { at, call }] of [...timers]) if (at <= now && timers.delete(id)) call();
        if (asked) { const { call } = asked; asked = null; call(now); }
      }
    },
    resize(width, height) { page.width = width; page.height = height; fit(host); fit(canvas); onResize?.(); },
    // as the browser does it: pointerdown, then mousedown, then (unless that was prevented) the focus goes to what was pressed
    press(at) { canvas.fire('pointerdown', pointer(at)); if (!canvas.fire('mousedown', pointer(at)).defaultPrevented) (host.focus as () => void)(); },
    move(at) { canvas.fire('pointermove', pointer(at)); },
    release(at) { canvas.fire('pointerup', pointer(at)); },
    sweep(from, to, steps = 10) {
      run.press({ ...from, button: 2, buttons: 2 });
      for (let i = 1; i <= steps; i++) { run.move({ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps, buttons: 2 }); run.frames(1); }
    },
    wheel: (deltaY, buttons = 0) => canvas.fire('wheel', { deltaY, buttons, ctrlKey: false, metaKey: false }).defaultPrevented,
    key(type, event) { return glass.fire(type, { key: '', repeat: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...event }); },
    focus(to) { if (page.focused) glass.fire('focusout', { target: page.focused }); page.focused = to; if (to) glass.fire('focusin', { target: to }); },
    async hide(hidden) { fakeDocument.visibilityState = hidden ? 'hidden' : 'visible'; fakeDocument.hidden = hidden; doc.fire('visibilitychange'); await new Promise((done) => setTimeout(done, 5)); },
    texts(className) {
      return made.filter((one) => !one.gone && one.className.split(' ').includes(className)).map((one) => ({ text: words(one), shown: !one.hidden, at: one.style.transform ?? '' }));
    },
  };
  run.frames(120);
  return run;
}
