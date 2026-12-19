/**
 * 실험실 — 모드가 화면 위 표시(React)에 넘기는 값. 모드는 장마다 set 을 불러도 되고, 표시는 1초에 최대 열 번만 다시 그린다.
 */
import { useSyncExternalStore } from 'react';
import type { LabModeId } from './labTypes.ts';

export class LabHudStore {
  private states = new Map<LabModeId, unknown>();
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;

  set(mode: LabModeId, state: unknown): void {
    this.states.set(mode, state);
    this.dirty = true;
    if (this.timer) return;
    this.emit();
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.dirty) this.emit();
    }, 100);
  }

  get(mode: LabModeId): unknown {
    return this.states.get(mode);
  }

  clear(mode: LabModeId): void {
    this.states.delete(mode);
    this.dirty = true;
    this.emit();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private emit(): void {
    this.dirty = false;
    for (const listener of [...this.listeners]) listener();
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.listeners.clear();
  }
}

export function useLabHud<T>(store: LabHudStore, mode: LabModeId): T | undefined {
  return useSyncExternalStore(store.subscribe, () => store.get(mode) as T | undefined, () => undefined);
}
