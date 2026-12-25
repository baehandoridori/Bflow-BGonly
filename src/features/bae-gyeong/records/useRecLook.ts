/** 기록을 보는 모양(이 PC 에 기억)과 포갠 묶음(앱을 켜 둔 동안). 작업대 아래 · 기록 탭 · 팀 기록이 같이 쓴다. */
import { create } from 'zustand';
import { benchPrefs, type BenchPrefs } from '../state/benchPrefs';
import { foldFlip, foldOpen, type RecFold } from './boardMath';

export type RecLook = Pick<BenchPrefs, 'recView' | 'recBy' | 'recSort' | 'recSize'>;
interface RecLookState extends RecLook {
  /** 모으기마다 따로 ('mine:kin', 'team:place') */
  folds: Record<string, RecFold>;
  /** 이 그림이 보이게 굴린다 (판이 한 번 하고 지운다) */
  seek: string | null;
  put<K extends keyof RecLook>(k: K, v: BenchPrefs[K]): void;
  refold(mode: string, f: RecFold): void;
}
export const useRecLook = create<RecLookState>((set) => ({
  recView: benchPrefs.get('recView'), recBy: benchPrefs.get('recBy'), recSort: benchPrefs.get('recSort'), recSize: benchPrefs.get('recSize'), folds: {}, seek: null,
  put: (k, v) => { benchPrefs.set(k, v); set({ [k]: v } as Partial<RecLook>); },
  refold: (mode, f) => set((s) => ({ folds: { ...s.folds, [mode]: f } })),
}));
/** 이어진 것 모아 보기: 액자를 이어진 것끼리 모으고, 그 가족을 펴서 그 그림으로 간다 */
export function showKin(id: string, family: string, whose: 'mine' | 'team'): void {
  const s = useRecLook.getState(); const mode = `${whose}:kin`; if (!foldOpen(s.folds[mode], family)) s.refold(mode, foldFlip(s.folds[mode], family));
  s.put('recView', 'frames'); s.put('recBy', { ...s.recBy, frames: 'kin' }); useRecLook.setState({ seek: id });
}
