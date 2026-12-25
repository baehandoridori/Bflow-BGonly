/** 어디까지 다시 그릴까 (설계 5.3): 표시한 곳만 · 그림 전체. 재료를 바꾸거나 전체에 할 말을 적으면 저절로 그림 전체가 되고, 까닭을 적는다. */
// @ts-ignore TS5097 — node --test 가 이 파일을 그대로 읽으므로 .ts 확장자가 있어야 한다(officeLive.ts 와 같다).
import { eunNeun, euroRo, eulReul, gwaWa } from '../hangulKeys.ts';
// @ts-ignore TS5097
import { fixCount, type BaeMark } from './marks.ts';
// @ts-ignore TS5097
import { baeMatNames, type BaeMatChange, type BaeMatField } from './materials.ts';

export type BaeFixScope = 'marks' | 'all';
/** first = 늘 쓰는 처음 값, picked = 이번 고치기에서 사람이 고른 것 (고른 뒤로는 저절로 바꾸지 않는다). 참고 그림을 더한 것은 범위를 바꾸지 않는다. */
export function autoScope(s: { first: BaeFixScope; picked: BaeFixScope | null; changed: readonly BaeMatChange[]; whole: string }): { scope: BaeFixScope; why: string | null; warn: string | null } {
  const c = s.changed.filter((x) => x.field !== 'refs'); const whole = !!s.whole.trim(); const names = baeMatNames(c.map((x) => x.name)); const last = c[c.length - 1]?.name ?? '';
  if (s.picked === 'marks' && (c.length || whole)) {
    const what = !c.length ? '전체에 할 말' : whole ? `바꾼 ${names}${gwaWa(last)} 전체에 할 말` : `바꾼 ${names}`;
    return { scope: 'marks', why: null, warn: `${what}${eunNeun(whole ? '말' : last)} 이번에 쓰지 않아요` };
  }
  if (s.picked || s.first === 'all' || (!c.length && !whole)) return { scope: s.picked ?? s.first, why: null, warn: null };
  const did = !c.length ? '전체에 할 말이 있어서' : c.length === 1 && c[0].to ? `${last}${eulReul(last)} ${c[0].to}${euroRo(c[0].to)} 바꿔서` : `${names}${eulReul(last)} 바꿔서`;
  return { scope: 'all', why: `${did} 그림 전체를 다시 그려요`, warn: null };
}

/** 고치기 단추. 눌리지 않으면 무엇을 하면 되는지 hint 에 적는다. 지킬 자리만으로는 고칠 것이 없다. */
export function fixReady(s: { scope: BaeFixScope; marks: readonly BaeMark[]; whole: string; changed: readonly BaeMatField[] }): { ok: boolean; label: string; hint: string | null } {
  const n = fixCount(s.marks);
  if (s.scope === 'marks') return { ok: n > 0, label: n ? `${n}곳 고쳐 그리기` : '고쳐 그리기', hint: n ? null : '그림에서 고칠 곳을 누르고, 어떻게 고칠지 적어 주세요' };
  const ok = n > 0 || !!s.whole.trim() || s.changed.some((f) => f !== 'refs');
  return { ok, label: '전체 다시 그리기', hint: ok ? null : s.changed.length ? '참고 그림에서 무엇을 따를지 적어 주세요' : '고칠 곳을 찍거나, 전체에 할 말을 적거나, 재료를 바꿔 주세요' };
}
