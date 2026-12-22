export type OfficeRenderSettings = Readonly<{ optimized: boolean; depth: boolean; street: boolean; focus: boolean }>;

const key = 'bflow:office:render-settings:1';
const listeners = new Set<() => void>();

function merge(base: OfficeRenderSettings, patch?: Partial<OfficeRenderSettings>): OfficeRenderSettings {
  const street = typeof patch?.street === 'boolean' ? patch.street : base.street;
  const depth = typeof patch?.depth === 'boolean' ? patch.depth : patch?.street === true || base.depth;
  return {
    optimized: typeof patch?.optimized === 'boolean' ? patch.optimized : base.optimized,
    depth, street: depth && street,
    focus: typeof patch?.focus === 'boolean' ? patch.focus : base.focus,
  };
}

function load(): OfficeRenderSettings {
  const defaults = { optimized: true, depth: true, street: true, focus: false };
  try { return merge(defaults, JSON.parse(localStorage.getItem(key) ?? '{}')); }
  catch { return defaults; }
}

// 비교 링크의 초기 장면은 개인 설정과 별개다. 사용자가 바꾼 항목만 저장한다.
let saved = load();
const params = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
let settings = merge(saved, {
  depth: params.has('terrace') ? params.get('terrace') === 'B' : undefined,
  street: params.has('street') ? params.get('street') === 'seogyo' : params.has('terrace') ? false : undefined,
  focus: params.has('focus') ? params.get('focus') === 'deck' : undefined,
});

// 사무실을 별도 창에서 연 사이 바꾼 값은 원래 창에도 반영한다.
// 비교 링크의 임시 선택은 다른 창에서 실제로 바뀐 필드만 갱신한다.
function readWindowRenderSettings(event?: StorageEvent) {
  if (event && event.key !== null && event.key !== key) return;
  const previous = saved;
  saved = load();
  const background = previous.depth !== saved.depth || previous.street !== saved.street;
  const next = merge(settings, {
    optimized: previous.optimized !== saved.optimized ? saved.optimized : undefined,
    focus: previous.focus !== saved.focus ? saved.focus : undefined,
    depth: background ? saved.depth : undefined,
    street: background ? saved.street : undefined,
  });
  if (same(next, settings)) return;
  settings = next;
  listeners.forEach(listener => listener());
}

function same(a: OfficeRenderSettings, b: OfficeRenderSettings): boolean {
  return a.optimized === b.optimized && a.depth === b.depth && a.street === b.street && a.focus === b.focus;
}

export function readOfficeRenderSettings(): OfficeRenderSettings { return settings; }
export function subscribeOfficeRenderSettings(listener: () => void) {
  if (!listeners.size && typeof window !== 'undefined') {
    window.addEventListener?.('storage', readWindowRenderSettings);
    readWindowRenderSettings();
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size && typeof window !== 'undefined') window.removeEventListener?.('storage', readWindowRenderSettings);
  };
}

export function setOfficeRenderSettings(patch: Partial<OfficeRenderSettings>): void {
  const next = merge(settings, patch);
  if (same(next, settings)) return;
  settings = next;
  saved = merge(saved, patch);
  try { localStorage.setItem(key, JSON.stringify(saved)); } catch { /* 이번 창에서만 유지 */ }
  listeners.forEach(listener => listener());
}
