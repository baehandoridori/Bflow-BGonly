/** '여기까지 온 그림' 띠 (설계 5.2): 처음 그림 · 중간 1 · 중간 2 · 완성. 화면에만 있고 저장하지 않는다. */
export interface StripCell { id: 'first' | 'p1' | 'p2' | 'done'; label: string; src: string | null; note: '아직' | '완성 전' | null }

/**
 * 작화지 맨 아래에 놓는 러프. 기울인 컷은 그린 그대로의 것이라야 완성 그림과 같은 틀이다
 * (PD 와 그림 모델에 가는 러프는 수평으로 돌려 흰 여백이 붙어 있어서, 거기 찍은 자리는 완성 그림과 맞지 않는다). notes = 빨간 메모까지.
 */
export function roughShown(r: { small: string; orig: string | null; annotated: string | null; tilt: number }, notes: boolean): string {
  return r.tilt ? r.orig ?? r.small : (notes ? r.annotated : null) ?? r.small;
}

export function stripCells(s: { first: string | null; firstLabel: '러프' | '고치기 전' | '보낸 밑그림'; partials: readonly string[]; result: string | null }): StripCell[] {
  const mid = (id: 'p1' | 'p2', label: string, src: string | undefined): StripCell => ({ id, label, src: src ?? null, note: src ? null : '아직' });
  // 셋째 중간 그림이 오면 둘째 칸이 마지막 것을 보인다
  const mids = [mid('p1', '중간 1', s.partials[0]), mid('p2', '중간 2', s.partials.length > 1 ? s.partials[s.partials.length - 1] : undefined)];
  return [
    { id: 'first', label: s.firstLabel, src: s.first, note: null },
    ...(s.result ? mids.filter((c) => c.src) : mids),
    { id: 'done', label: '완성', src: s.result, note: s.result ? null : '완성 전' },
  ];
}
