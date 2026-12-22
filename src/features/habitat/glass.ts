import aquarium, { ADULT_TICKS, DOLPHIN, JUVENILE_TICKS, type Swimmer } from './aquarium/model.ts';
import { officeRepo, practiceKey, previewRepo, watchLocalHabitatSave } from './repository.ts';
import { fresh, REST_TICKS, restore, SHARED_SEED } from './world.ts';

export function tankPreference(userId: string, preview: boolean) {
  const key = 'bflow.habitat.glass.v1.' + (preview ? 'preview.' : 'office.') + userId;
  return {
    key,
    read(): boolean {
      try { return localStorage.getItem(key) !== 'practice'; } catch { return true; }
    },
    write(team: boolean) {
      try { localStorage.setItem(key, team ? 'team' : 'practice'); } catch { /* 현재 창의 선택은 유지한다. */ }
    },
  };
}

// 저장된 식구와 그림을 그대로 사용한다. 수조 밖에서는 물고기 이동·먹이·수질·번식을
// 다시 계산하지 않는다. 공동 수조는 서버 시각으로 다음 성장 단계에 도달할 때만 갱신한다.
export function schoolAt(fish: readonly Swimmer[], elapsedMs: number) {
  const ticks = Math.min(REST_TICKS, Math.floor(Math.max(0, elapsedMs) / 100));
  let next = Infinity;
  const school = fish.map(f => {
    if (f.age >= ADULT_TICKS || f.art) return f;
    const age = Math.min(ADULT_TICKS, f.age + ticks);
    if (age < ADULT_TICKS) {
      const threshold = f.kind === DOLPHIN && age < JUVENILE_TICKS ? JUVENILE_TICKS : ADULT_TICKS;
      next = Math.min(next, threshold - f.age);
    }
    return { ...f, age };
  });
  return { school, nextMs: next * 100 - elapsedMs };
}

type Display = (fish: readonly Swimmer[]) => void;

/** 계정·모드별로 하나. 가구가 보일 때만 구독한다. 카메라를 여러 번 돌려도 서버를 연달아 읽지 않는다. */
export function officeTankFeed(userId: string, preview: boolean, team: boolean) {
  const key = practiceKey('aquarium', userId, preview);
  let nextRead = 0;
  return (display: Display) => {
    const repo = team ? (preview ? previewRepo('aquarium', '') : officeRepo('aquarium', userId)) : undefined;
    let active = true, reading = false, pending = false;
    let wake: ReturnType<typeof setTimeout> | undefined;
    let growth: ReturnType<typeof setTimeout> | undefined;

    function refresh() {
      if (!active || wake) return;
      if (reading) { pending = true; return; }
      const wait = nextRead - performance.now();
      if (wait > 0) wake = setTimeout(() => { wake = undefined; refresh(); }, wait);
      else void read();
    }

    async function read() {
      reading = true;
      nextRead = performance.now() + (repo && !preview ? 2500 : 150);
      try {
        if (!repo) {
          const snapshot = JSON.parse(localStorage.getItem(key) ?? 'null');
          display(restore(aquarium, 'aquarium', snapshot).state.fish);
          return;
        }
        const row = await repo.read();
        if (!active) return;
        clearTimeout(growth);
        if (row.revision === 0) {
          display(fresh(aquarium, 'aquarium', SHARED_SEED).state.fish);
          return;
        }
        const fish = restore(aquarium, 'aquarium', row.snapshot).state.fish;
        const anchor = performance.now() - (row.now - row.savedAt);
        const grow = () => {
          if (!active) return;
          const { school, nextMs } = schoolAt(fish, performance.now() - anchor);
          display(school);
          if (Number.isFinite(nextMs)) growth = setTimeout(grow, Math.max(1, nextMs));
        };
        grow();
      } catch {
        // 권한 오류나 손상된 저장본을 초기 물고기 또는 다른 모드의 그림으로 대체하지 않는다.
        if (active) { clearTimeout(growth); display([]); }
      } finally {
        reading = false;
        if (pending) { pending = false; refresh(); }
      }
    }

    function stored(event: StorageEvent) { if (event.key === key || event.key === null) refresh(); }
    const unwatch = repo?.watch(refresh);
    const unwatchLocal = repo && watchLocalHabitatSave(refresh);
    if (!repo) window.addEventListener('storage', stored);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    refresh();
    return () => {
      active = false;
      clearTimeout(wake);
      clearTimeout(growth);
      unwatch?.();
      unwatchLocal?.();
      window.removeEventListener('storage', stored);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    };
  };
}
