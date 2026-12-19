/** 실험실 — 놀이 하나의 등록 정보(탭 이름 · 설명 · 만드는 함수 · 화면 위 판). */
import type { ComponentType } from 'react';
import type { LabModeFactory, LabModeId } from '../stage/labTypes.ts';

export interface LabHudProps<S> {
  state: S | undefined;
  send(name: string, value?: unknown): void;
}

export interface LabModeEntry {
  id: LabModeId;
  /** 탭 이름. */
  label: string;
  /** 탭 아래 한 줄 설명. */
  blurb: string;
  create: LabModeFactory;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Hud?: ComponentType<LabHudProps<any>>;
}

/** 아직 만들지 않은 놀이의 자리표. */
export function labPendingEntry(id: LabModeId, label: string): LabModeEntry {
  return {
    id, label, blurb: '만드는 중이에요.',
    create: () => ({ id, enter(api) { api.notice(`${label} — 만드는 중이에요.`); }, update() {}, exit() {} }),
  };
}
