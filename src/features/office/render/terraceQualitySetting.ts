export type TerraceLevel = 'high' | 'balanced' | 'eco';
export type TerraceMode = 'auto' | TerraceLevel;
type Quality = Readonly<{ mode: TerraceMode; level: TerraceLevel }>;

const key = 'bflow:office:terrace-quality:1';
const listeners = new Set<() => void>();

function isLevel(value: unknown): value is TerraceLevel {
  return value === 'high' || value === 'balanced' || value === 'eco';
}

function initialQuality(): Quality {
  try {
    const mode = localStorage.getItem(key);
    if (isLevel(mode)) return { mode, level: mode };
  } catch { /* 저장소에 접근할 수 없으면 이번 실행에서만 사용한다. */ }
  return { mode: 'auto', level: 'high' };
}

let quality = initialQuality();

export function readTerraceQuality(): Quality {
  return quality;
}

export function subscribeTerraceQuality(listener: () => void): () => void {
  if (!listeners.size && typeof window !== 'undefined') {
    window.addEventListener?.('storage', readWindowQuality);
    readWindowQuality();
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size && typeof window !== 'undefined') window.removeEventListener?.('storage', readWindowQuality);
  };
}

function publish(next: Quality) {
  quality = next;
  listeners.forEach(listener => listener());
}

// 새 창에서 고른 모드는 공유하되 자동 조절 단계는 이 창의 값을 유지한다.
function readWindowQuality(event?: StorageEvent) {
  if (event && event.key !== null && event.key !== key) return;
  const next = initialQuality();
  if (quality.mode !== next.mode) publish(next);
}

/** 이 PC에서 고른 모드만 저장한다. 자동으로 조절한 단계는 창마다 따로 둔다. */
export function setTerraceQuality(mode: TerraceMode): void {
  if (mode === quality.mode || (mode !== 'auto' && !isLevel(mode))) return;
  try {
    localStorage.setItem(key, mode);
  } catch { /* 저장 실패 시에도 바로 적용한다. */ }
  publish({ mode, level: mode === 'auto' ? 'high' : mode });
}

export function reportTerraceLevel(level: TerraceLevel): void {
  if (quality.mode !== 'auto' || quality.level === level || !isLevel(level)) return;
  publish({ mode: 'auto', level });
}
