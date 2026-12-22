import { encodeHabitat, readHabitatRecord } from '../../shared/habitat.ts';
import type { HabitatRecord } from '../../shared/habitat';
import type { Kind } from './types';
import type { Repository } from './world';

export function practiceKey(kind: Kind, userId: string, officePreview = false) {
  const prefix = officePreview ? 'bflow.habitat.preview.practice.v1.' : 'bflow.habitat.practice.v1.';
  return prefix + kind + '.' + userId;
}

// 방금 닫은 수조의 마지막 저장이 유리 화면의 첫 읽기보다 늦게 끝날 수 있다.
// 같은 창의 storage 이벤트는 오지 않는다. 기록 자체 없이 다시 읽을 신호만 보낸다.
const saved = new EventTarget();
export function watchLocalHabitatSave(refresh: () => void) {
  saved.addEventListener('save', refresh);
  return () => saved.removeEventListener('save', refresh);
}

// Test rooms share the current browser's storage only. A missed storage event is harmless
// because every write checks the exact revision under a same-origin lock.
export function previewRepo(kind: Kind, name: string): Repository {
  const key = 'bflow.habitat.preview.v1.' + kind;
  function current() {
    const raw = localStorage.getItem(key);
    const now = Date.now();
    const record = raw ? JSON.parse(raw) : { kind, revision: 0, snapshot: null, savedAt: 0, editor: '' };
    const r = readHabitatRecord(kind, { ...record, now: Math.max(now, record.savedAt) });
    if (!r) throw new Error('저장된 공동 공간을 확인하지 못했어요.');
    return r;
  }
  return {
    read: async () => current(),
    async save(expected, state) {
      if (!navigator.locks) throw new Error('이 브라우저에서는 공동 공간을 열 수 없어요. Chrome이나 Edge에서 열어 주세요.');
      return navigator.locks.request(key, () => {
        const latest = current();
        if (latest.revision !== expected) return { ...latest, conflict: true };
        const snapshot = encodeHabitat(kind, JSON.parse(JSON.stringify(state)));
        if (!snapshot) throw new Error('보관할 수 없는 상태예요.');
        const row = { kind, revision: expected + 1, snapshot, savedAt: latest.now, editor: name };
        localStorage.setItem(key, JSON.stringify(row));
        saved.dispatchEvent(new Event('save'));
        return current();
      });
    },
    watch(callback) {
      const changed = (event: StorageEvent) => { if (event.key === key) callback(); };
      window.addEventListener('storage', changed);
      return () => window.removeEventListener('storage', changed);
    },
  };
}

export function officeRepo(kind: Kind, userId: string): Repository {
  const api = window.electronAPI;
  function unpack(answer?: { ok: true; value: HabitatRecord } | { ok: false; message: string }) {
    if (!answer) throw new Error('공동 공간에 연결할 수 없어요. 개인 연습장을 이용해 주세요.');
    if (!answer.ok) throw new Error(answer.message || '공동 공간에 연결하지 못했어요.');
    return answer.value;
  }
  return {
    async read() { return unpack(await api?.habitatRead?.(kind, userId)); },
    async save(revision, world) {
      const reply = unpack(await api?.habitatSave?.(kind, revision, JSON.parse(JSON.stringify(world)), userId));
      saved.dispatchEvent(new Event('save'));
      return reply;
    },
    watch: callback => api?.onHabitatChanged?.(callback) ?? (() => {}),
  };
}
