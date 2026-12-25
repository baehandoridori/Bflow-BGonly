/** 고칠 때 어느 길로 갈까 (설계 7.3): 지금 그림을 보고 그리나(picture), 주문서부터 다시 쓰나(order). 사람에게 묻지 않고 앱이 정한다. */
import type { BaeJob } from '../jobs';
import type { BaeEditMark, BaeEditRecord } from './marks.ts';
import type { BaeMatField } from './materials.ts';

/** order = 제 주문서가 있는 그림 · mended = 그림을 보고 이어 고친 그림 · other = 다른 각도 · 불러온 그림 · 4K 처럼 제 재료가 없는 그림 */
export type BaePicKind = 'order' | 'mended' | 'other';
/** 기록의 그림은 어느 것인가. 그림을 보고 고친 기록에도 메인이 그림 모델에 보낸 글을 pd.prompt 로 남기므로 edit.by 로 가른다. 목록의 줄에는 pd 가 아직 없을 수 있다. */
export function picKindOf(j: Pick<BaeJob, 'kind' | 'pd' | 'summary'>): BaePicKind {
  if (j.kind !== 'new' && j.kind !== 'same' && j.kind !== 'edit') return 'other';
  if (j.kind === 'edit' && j.summary?.edit?.by === 'picture') return 'mended';
  if (!j.pd || j.pd.prompt?.trim()) return 'order';
  return j.kind === 'edit' ? 'mended' : 'other';
}

/** carry: 앞서 적은 말을 어디에 이어 보내나 — orders = 새 주문서의 '이전 수정', request = 설명에 넣기(러프가 바뀌면 주문서가 이어 가지 않는다) */
export interface FixRoute { by: 'picture' | 'order'; carry: 'orders' | 'request' | null; note: string | null }
/** 주문서부터 다시 써야 하는 재료. 시간대와 참고 그림은 지금 그림을 보고도 바꿀 수 있다 (진짜 모델로 시험해 정했다, 설계 7.4). */
const REWRITE: readonly BaeMatField[] = ['rough', 'request', 'bases', 'place'];

export function fixRoute(pic: BaePicKind, ask: { scope: 'marks' | 'all'; ink: boolean; changed: readonly BaeMatField[] }): FixRoute {
  if (pic === 'other' || ask.scope === 'marks' || !ask.changed.some((f) => REWRITE.includes(f))) return { by: 'picture', carry: null, note: null };
  return { by: 'order', carry: pic === 'order' ? null : ask.changed.includes('rough') ? 'request' : 'orders', note: ask.ink ? '그린 것은 PD만 봐요' : null };
}

const COLS = ['왼쪽', '', '오른쪽'], ROWS = ['위', '', '아래'];
const third = (v: number) => (v < 1 / 3 ? 0 : v < 2 / 3 ? 1 : 2);
/** 표시한 자리를 말로 ('왼쪽 위'). 새 주문서를 쓰는 PD 는 표시한 그림을 받지 않아서 번호로는 알 수 없다. */
const whereText = (m: Pick<BaeEditMark, 'x' | 'y'>) => [COLS[third(m.x)], ROWS[third(m.y)]].filter(Boolean).join(' ') || '가운데';

/** 새 주문서에 이어 보낼 말 (order/finish.ts carryList 와 같은 크기): 고치기 한 번이 한 줄, 한 줄 300자, 마지막 여섯 줄. 지킬 자리만 적은 것은 이어 갈 것이 없다. */
export function baeEditCarry(edits: readonly BaeEditRecord[]): string[] {
  const line = (e: BaeEditRecord) => {
    const say = e.marks.filter((m) => !m.keep && m.say.trim()).map((m) => `${whereText(m)}: ${m.say.trim()}`);
    if (e.whole.trim()) say.push(`그림 전체: ${e.whole.trim()}`);
    if (e.scope === 'all') say.push(...(e.changed ?? []));
    const t = say.join(', ').replace(/\s+/g, ' ').trim();
    return t && (e.heard?.trim() ? `${t} (${e.heard.trim()})` : t);
  };
  return [...new Set(edits.map(line).filter(Boolean).map((t) => (t.length > 300 ? t.slice(0, 300) + '…' : t)))].slice(-6);
}
