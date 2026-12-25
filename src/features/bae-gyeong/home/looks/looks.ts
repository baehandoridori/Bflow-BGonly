/** 보는 법 넷 (설계 5.3): 무엇과 견주고 무엇을 겹쳐 보나. 셈만 한다 (화면 · '@/' 없음). */
import type { BaeJob } from '../../../../shared/bae/jobs';

/** 고치기(찍기) · 앞뒤 비교 · 러프 겹치기 · 달라진 곳 */
export type BaeLook = 'fix' | 'compare' | 'rough' | 'diff';
/** 이 PC 의 작업 폴더에 있는 그림: source = 그 작업에 넣은 그림, rough = 보낸 밑그림, result = 보이는 판 */
export interface BaeLookFile { jobId: string; name: 'source' | 'rough' | 'result' }
type Job = Pick<BaeJob, 'id' | 'kind' | 'parentJobId' | 'summary'>;
const byPicture = (j: Job) => j.summary?.edit?.by === 'picture';

/** before = 한 일 앞의 그림 (null = 고친 적이 없다), under = 밑에 깔려 있던 것 (null = 없는 그림) */
export function lookSources(j: Job): { before: BaeLookFile | null; under: 'rough' | 'underlay' | null } {
  const own: BaeLookFile = { jobId: j.id, name: 'source' }; const parent: BaeLookFile | null = j.parentJobId ? { jobId: j.parentJobId, name: 'result' } : null;
  switch (j.kind) {
    // 주문서부터 다시 쓴 그림은 앞 그림을 폴더에 담지 않는다: 앞 그림의 작업에서 읽는다
    case 'edit': return { before: byPicture(j) ? own : parent, under: 'rough' };
    case 'upscale': return { before: parent ?? own, under: 'rough' };
    case 'denoise': return { before: own, under: 'rough' };
    case 'angle': return { before: { jobId: j.id, name: 'rough' }, under: 'underlay' };
    case 'new': case 'same': return { before: null, under: 'rough' };
    default: return { before: null, under: null };
  }
}

const LATER = '한 번 고친 뒤에 볼 수 있어요';
/** 앞뒤를 부르는 말. 다른 각도로 그린 그림의 앞 그림은 고치기 전이 아니라 보낸 밑그림이고, 온통 새로 그린 그림이라 달라진 곳은 셈하지 않는다. 기록에서는 기준이 된 그림과 견준다. */
export function lookWords(before: { name?: '밑그림' | '기준' } | null): { was: string; now: string; compare: string; canDiff: boolean; diff: string } {
  if (before?.name === '기준') return { was: '기준', now: '이 그림', compare: '왼쪽이 기준이 된 그림이에요. 좌우로 끌어요', canDiff: false, diff: LATER };
  const under = !!before?.name; const canDiff = !!before && !under;
  return {
    was: under ? '밑그림' : '앞', now: under ? '그린 그림' : '뒤', compare: before ? `왼쪽이 ${under ? '보낸 밑그림' : '앞 그림'}이에요. 좌우로 끌어요` : LATER,
    canDiff, diff: canDiff ? '바뀐 자리에만 색이 남아요' : LATER,
  };
}

/** 밑에 깔 러프(다른 각도면 밑그림)를 들고 있는 작업: 그림을 보고 고친 것 · 키운 것 · 노이즈를 뺀 것은 부모를 따라 올라간다. 올라가다 받은 목록 밖으로 나가면 'far' */
export function roughOwner<T extends Job>(id: string, byId: ReadonlyMap<string, T>): T | 'far' | null {
  const seen = new Set<string>();
  for (let j = byId.get(id); j && !seen.has(j.id);) {
    seen.add(j.id); if (!lookSources(j).under) return null;
    if (j.kind !== 'upscale' && j.kind !== 'denoise' && !byPicture(j)) return j;
    const up: string | null = j.parentJobId; j = up ? byId.get(up) : undefined; if (up && !j) return 'far';
  }
  return null;
}
/** 러프가 없는 까닭. far = 있는데 받은 목록 밖이다 */
export const noRough = (far: boolean | undefined, none: string): string => (far ? '러프가 있는 처음 그림이 목록 밖에 있어요' : none);

/** 앞뒤를 가르는 자리(0~100)를 키로 옮긴다. 모르는 키면 null */
export function compareKey(at: number, key: string): number | null {
  const to = { ArrowLeft: at - 5, ArrowDown: at - 5, ArrowRight: at + 5, ArrowUp: at + 5, Home: 0, End: 100 }[key];
  return to === undefined ? null : Math.min(100, Math.max(0, to));
}

const pct = (v: number) => (v >= 1 ? String(Math.round(v)) : String(Number(v.toFixed(1))));
/** '달라진 곳' 아래의 말. 표시가 있으면 안과 밖을 갈라 말한다. */
export function diffSay(r: { inside: number; outside: number }, marks: number): string {
  return marks ? `표시 안은 ${pct(r.inside)}%, 표시 밖은 ${pct(r.outside)}% 달라졌어요.` : `그림의 ${pct(r.outside)}%가 달라졌어요.`;
}
