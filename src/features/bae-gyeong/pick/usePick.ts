/**
 * 그림 고르는 창의 상태 (설계 5.5). 어디서든 openPick(…) 을 부르면 고른 그림들이 고른 차례대로 돌아온다. 그만두면 빈 목록.
 * 창(PickWindow)은 BaeMakeLayer 가 한 번만 달고, 원본을 읽는 길(PickDeps)도 거기서 건넨다: 이 파일은 다른 상태를 읽지 않는다.
 */
import { create } from 'zustand';
import { pickToggle, pictureName } from './pickModel.ts';

export type PickTab = 'mine' | 'team' | 'file';
export interface PickOptions { title: string; go: string; max: number; here?: string | null; exclude?: string[]; tab?: PickTab; /** 내 그림과 파일만 (다른 사람의 그림에는 할 수 없는 일) */ own?: boolean }
/** jobId = 어느 기록의 그림인가 (파일이면 null), preview = 원본이 이 PC 에 없어 미리보기로 들어간다 */
export interface PickedPicture { jobId: string | null; name: string; blob: Blob; w: number; h: number; preview: boolean }
export interface PickDeps { read(id: string): Promise<{ blob: Blob; preview: boolean }>; measure(b: Blob): Promise<{ w: number; h: number }> }
/** 파일은 'file:1' 처럼 적는다. src = 창에 보이는 작은 그림 */
export interface PickItem { id: string; name: string; src: string }
interface PickFile extends PickItem { file: Blob }
interface PickState {
  open: PickOptions | null; tab: PickTab; sel: string[]; files: PickFile[]; busy: boolean; error: string;
  /** 고른 그림의 이름과 작은 그림 (목록에서 사라져도 아래 줄에 남는다) */
  known: Record<string, PickItem>;
  /** 원본이 이 PC 에 없어서 미리보기로 들어갈 그림들 */
  far: string[];
}
const SHUT: PickState = { open: null, tab: 'mine', sel: [], files: [], busy: false, error: '', known: {}, far: [] };
export const usePick = create<PickState>(() => SHUT);

let deps: PickDeps | null = null; let answer: ((v: PickedPicture[]) => void) | null = null; let turn = 0; let seq = 0;
/** 고를 때 미리 읽어 둔다: 넣을 때 기다리지 않고, 원본이 없는 그림이면 넣기 전에 그렇다고 적는다. 못 읽은 것은 잊고 다시 읽는다. */
const reads = new Map<string, ReturnType<PickDeps['read']>>();
function read(id: string): ReturnType<PickDeps['read']> {
  const f = usePick.getState().files.find((x) => x.id === id); if (f) return Promise.resolve({ blob: f.file, preview: false });
  let p = reads.get(id); const mine = turn;
  if (!p) { p = deps!.read(id); reads.set(id, p); p.then((r) => { if (r.preview && mine === turn) usePick.setState((s) => ({ far: [...s.far, id] })); }, () => { reads.delete(id); }); }
  return p;
}
/** 앱이 켜질 때 한 번: 원본을 읽고 크기를 재는 길 */
export const setPickDeps = (d: PickDeps) => { deps = d; };
export const pickTabs = (s: { canReview: boolean }, own = false): PickTab[] => (s.canReview && !own ? ['mine', 'team', 'file'] : ['mine', 'file']);

function end(v: PickedPicture[]): void {
  const done = answer; answer = null; turn++; reads.clear();
  for (const f of usePick.getState().files) URL.revokeObjectURL(f.src);
  usePick.setState(SHUT); done?.(v);
}
/** 이미 열려 있으면 앞의 것은 빈 목록으로 끝난다. */
export function openPick(o: PickOptions, d?: PickDeps): Promise<PickedPicture[]> {
  end([]); if (d) deps = d;
  return new Promise((res) => { answer = res; usePick.setState({ ...SHUT, open: o, tab: o.tab ?? 'mine' }); });
}
export const closePick = () => end([]);
export const setPickTab = (tab: PickTab) => usePick.setState({ tab });

const know = (s: PickState, it: PickItem) => ({ known: { ...s.known, [it.id]: it } });
export function choosePick(it: PickItem): void {
  const s = usePick.getState(); if (!s.open || s.busy) return;
  const sel = pickToggle(s.sel, it.id, s.open.max); const full = sel.length === s.sel.length && !sel.includes(it.id);
  usePick.setState({ sel, ...know(s, it), error: full ? `여기에는 ${s.open.max}장까지 넣을 수 있어요` : '' });
  if (sel.includes(it.id)) void read(it.id).catch(() => undefined);
}
/** 두 번 누르거나 Enter: 아직 고른 것이 없거나 한 장만 넣는 자리면 이 그림을 바로 넣고, 여러 장을 골라 두었으면 그것들을 넣는다. */
export function takePick(it: PickItem): Promise<void> {
  const s = usePick.getState(); if (!s.open || s.busy) return Promise.resolve();
  if (s.open.max <= 1 || !s.sel.length) usePick.setState({ sel: [it.id], ...know(s, it), error: '' });
  return goPick();
}
/** 끌어다 놓거나 붙여 넣거나 고른 파일: 목록에 더하고 자리가 있으면 바로 고른다. */
export function addPickFiles(list: readonly Blob[]): void {
  const s = usePick.getState(); if (!s.open || s.busy) return;
  const files: PickFile[] = list.filter((f) => /^image\/(png|jpeg|webp|gif|bmp)$/.test(f.type)).map((file) => ({ id: `file:${++seq}`, name: pictureName(file), src: URL.createObjectURL(file), file }));
  if (!files.length) { usePick.setState({ error: '그림 파일만 넣을 수 있어요 (PNG · JPG · WEBP)' }); return; }
  let sel = s.sel; for (const f of files) sel = pickToggle(sel, f.id, s.open.max);
  usePick.setState({ files: [...files, ...s.files], sel, tab: 'file', error: '', known: { ...s.known, ...Object.fromEntries(files.map((f) => [f.id, f])) } });
}

/** 고른 차례대로 읽어 돌려준다. 읽는 사이에 닫았으면 아무것도 들어가지 않는다. */
export async function goPick(): Promise<void> {
  const s = usePick.getState(); if (!s.open || s.busy || !s.sel.length || !deps) return;
  const mine = turn; const d = deps; usePick.setState({ busy: true, error: '' });
  try {
    const out: PickedPicture[] = [];
    for (const id of s.sel) {
      const got = await read(id); const size = await d.measure(got.blob); if (mine !== turn) return;
      out.push({ jobId: id.startsWith('file:') ? null : id, name: s.known[id]?.name ?? '', blob: got.blob, preview: got.preview, w: size.w, h: size.h });
    }
    end(out);
  } catch (e) { if (mine === turn) usePick.setState({ busy: false, error: e instanceof Error ? e.message : '그림을 읽지 못했어요.' }); }
}
