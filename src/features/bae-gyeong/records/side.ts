/** 고른 그림의 오른쪽 칸 (설계 5.7): 무엇에서 나왔고 무엇이 나왔나, 거기서 할 수 있는 일. 화면은 RecordSide.tsx. */
import type { BaeJob } from '../../../shared/bae/jobs';
import { baeBaseIdOf } from '../../../shared/bae/lineage.ts';
import type { RecGraph } from './model';

/** base = 기준 (받은 목록 안), far = 목록 밖에 있는 기준, kids = 여기서 나온 그림, users = 이 그림을 참고한 그림 */
export interface RecAround { base: string | null; far: string | null; refs: string[]; kids: string[]; users: string[] }
export function recSide(g: RecGraph, id: string): RecAround {
  const n = g.byId.get(id); return { base: n?.base ?? null, far: n?.far ?? null, refs: n?.refs ?? [], kids: [...(g.kids.get(id) ?? [])], users: [...(g.users.get(id) ?? [])] };
}

export type RecAct = 'fix' | 'angle' | 'same' | 'compare' | 'kin' | 'setBase' | 'open';
/** off = 지금 누를 수 없는 까닭 */
export interface RecActView { id: RecAct; label: string; off: string | null }
/** mine = 내가 만든 그림, busy = 다른 그림을 그리는 중, local = 이 PC 에 원본이 있다 */
export function recActions(j: BaeJob, s: { mine: boolean; busy: boolean; local: boolean }): RecActView[] {
  const done = j.status === 'done'; const picture = done && j.kind !== 'layers'; const gone = s.local || j.images.result ? null : '이 그림의 원본도 미리보기도 없어요'; const out: RecActView[] = [];
  const add = (on: boolean, id: RecAct, label: string, off: string | null = null) => { if (on) out.push({ id, label, off }); };
  add(picture && s.mine, 'fix', '고치기', gone ?? (s.busy ? '그리는 중인 그림이 끝나면 고칠 수 있어요' : null));
  add(picture && s.mine, 'angle', '다른 각도로', gone);
  add(picture, 'same', '같은 장소 새 컷', gone);
  add(picture && s.mine && !!baeBaseIdOf(j), 'compare', '기준과 견주기', gone);
  add(true, 'kin', '이어진 것 모아 보기');
  add(done && s.mine, 'setBase', '기준 정하기');
  add(true, 'open', '자세히 보기');
  return out;
}
