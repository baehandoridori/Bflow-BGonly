/** 표시한 곳만 끼우기의 화면 쪽 입구 (설계 7.2). 계산은 mendWorker.ts 가 화면 밖에서 한다. 받은 그림은 바꾸지 않고 늘 새 그림을 돌려준다. */
import type { BaeEditMark } from '@/shared/bae/edit/marks';
import { baeShareOf, type BaeInsetShare } from '@/shared/bae/jobs';
import type { MendJob, MendReply } from './mendWorker';
import { engine } from './workerCall';

const MendEngine = engine<MendJob, MendReply>(() => new Worker(new URL('./mendWorker.ts', import.meta.url), { type: 'module' }), '이어 붙이기가 멈췄어요');

/** areas 는 표시마다 새 그림이 들어갈 수 있던 자리의 테두리 그림. */
export interface BaeMendOutcome extends BaeInsetShare { blob: Blob; areas: { n: number; url: string }[] }

/** 새로 그린 그림(next)에서 표시한 곳만 지금 그림(cur)에 넣는다. 크기는 늘 지금 그림과 같다. */
export async function baeMend(cur: Blob, next: Blob, marks: readonly BaeEditMark[]): Promise<BaeMendOutcome> {
  const { blob, areas, ...r } = await MendEngine.call({ type: 'mend', cur, next, marks: [...marks] }); return { blob, areas, ...baeShareOf(r) };
}
/** b 에서 a 와 다른 자리에만 색이 남은 그림과, 표시 안 · 밖에서 달라진 몫(%). 끼운 그림의 몫은 끼울 때 잰 것(finish.inset)이 맞다: 번호는 물건 끝까지 넓혀 끼우기 때문이다. */
export async function baeDiffPicture(a: Blob, b: Blob, marks: readonly BaeEditMark[] = []): Promise<{ blob: Blob; inside: number; outside: number }> {
  const { blob, inside, outside } = await MendEngine.call({ type: 'diff', a, b, marks: [...marks] }); return { blob, inside, outside };
}
