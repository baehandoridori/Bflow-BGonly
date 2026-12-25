/** 그림 고르는 창의 셈 (설계 5.5): 찾기 · 장소로 묶기 · 고른 차례. 화면은 PickWindow.tsx. */
import { eulReul, hangulKeys } from '../../../shared/bae/hangulKeys.ts';

export interface PickRow { id: string; name: string; place: string | null; kind: string; by: string; /** 설명과 고칠 때 적은 말 */ said: string; at: number; thumb: string }
export interface PickGroup { title: string; here: boolean; rows: PickRow[] }

const keysOf = new WeakMap<PickRow, string>();
/** 이름 · 장소 · 종류 · 만든 사람 · 적은 말에서 찾는다. 띄어 쓴 낱말은 저마다 들어 있어야 한다. 칸 사이에는 칠 수 없는 글자를 둔다. */
export function pickMatch(r: PickRow, q: string): boolean {
  let all = keysOf.get(r); if (all === undefined) keysOf.set(r, (all = [r.name, r.place ?? '', r.kind, r.by, r.said].map(hangulKeys).join('\u0001')));
  return q.trim().split(/\s+/).every((w) => all!.includes(hangulKeys(w)));
}

/** 지금 장소가 맨 위, 그다음은 최근에 만든 장소부터, 장소를 안 적은 것은 끝. 묶음 안은 최근 것부터. */
export function pickGroups(rows: readonly PickRow[], o: { q: string; here: string | null; exclude?: readonly string[] }): PickGroup[] {
  const by = new Map<string | null, PickRow[]>();
  for (const r of [...rows].sort((a, b) => b.at - a.at)) if (!o.exclude?.includes(r.id) && pickMatch(r, o.q)) { const k = r.place || null; by.set(k, [...(by.get(k) ?? []), r]); }
  const here = o.here && by.has(o.here) ? o.here : null; const rest = [...by.keys()].filter((k) => k !== null && k !== here) as string[];
  return [
    ...(here ? [{ title: '지금 장소', here: true, rows: by.get(here)! }] : []),
    ...rest.map((k) => ({ title: k, here: false, rows: by.get(k)! })),
    ...(by.has(null) ? [{ title: '장소를 안 적은 그림', here: false, rows: by.get(null)! }] : []),
  ];
}

/** 누른 그림을 넣거나 뺀 차례. 한 장 자리는 바뀌고, 여러 장 자리는 차면 그대로다. */
export function pickToggle(sel: readonly string[], id: string, max: number): string[] {
  if (sel.includes(id)) return sel.filter((x) => x !== id);
  return max <= 1 ? [id] : sel.length >= max ? [...sel] : [...sel, id];
}

/** 파일에서 온 그림의 이름. 화면을 찍어 붙여 넣은 그림의 파일 이름은 늘 image.png 다. */
export function pictureName(f: Blob): string { const n = 'name' in f ? String(f.name).replace(/\.[^.]+$/, '').slice(0, 80) : ''; return n && n !== 'image' ? n : '붙여 넣은 그림'; }

const quote = (v: readonly string[]) => v.map((s) => `“${s}”`).join(', ');
/** 넣은 그림을 한 문장으로: “편의점 앞 저녁”을 기준으로, “골목”을 참고해서 그려요 */
export function materialSentence(bases: readonly string[], refs: readonly string[]): string {
  const on = (v: readonly string[]) => quote(v) + eulReul(v[v.length - 1]);
  const parts = [bases.length ? `${on(bases)} 기준으로` : '', refs.length ? `${on(refs)} 참고해서` : ''].filter(Boolean);
  return parts.length ? `${parts.join(', ')} 그려요` : '';
}
