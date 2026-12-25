/** 고른 그림의 오른쪽 칸 (설계 5.7): 무엇에서 나왔고 무엇이 나왔나, 거기서 할 수 있는 일. 화면은 RecordSide.tsx. */
import { baeNeedsInset, type BaeJob } from '../../../shared/bae/jobs.ts';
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
/** bench = 작업대에 올린다. add = 내 목록에 아직 없는 예전 그림이라 먼저 넣어야 한다 (안 넣으면 작업대가 가장 최근 그림을 대신 보이고, 고친 것이 그 그림에 간다). fix = 고치기까지 연다 */
export type RecWay = { to: 'bench'; add: boolean; fix: boolean } | { to: Exclude<RecAct, 'fix' | 'compare'> };
/** 고른 일이 가는 곳. active = 지금 작업, me = 나, listed = 내 목록에 있나. 남이 그리는 그림은 내 작업대에 없으므로 자세히 보기로 간다. */
export function recWay(act: Exclude<RecAct, 'compare'>, j: Pick<BaeJob, 'id' | 'userId' | 'status'>, s: { active: string | null; me: string | null; listed: (id: string) => boolean }): RecWay {
  const now = j.id === s.active; const live = (now || j.userId === s.me) && (j.status === 'drawing' || j.status === 'ordering' || j.status === 'ordered');   // 지금 작업에는 아직 만든 사람이 안 적혀 있다
  if (act === 'fix' || (act === 'open' && live)) return { to: 'bench', add: !now && !s.listed(j.id), fix: act === 'fix' };
  return { to: act };
}
/** mine = 내가 만든 그림, busy = 다른 그림을 그리는 중, local = 이 PC 에 원본이 있다 */
export function recActions(j: BaeJob, s: { mine: boolean; busy: boolean; local: boolean }): RecActView[] {
  const done = j.status === 'done'; const picture = done && j.kind !== 'layers'; const gone = s.local || j.images.result ? null : '이 그림의 원본도 미리보기도 없어요'; const out: RecActView[] = [];
  const from = baeNeedsInset(j) ? '아직 이어 붙이지 않은 그림이에요. 만든 PC 에서 열면 표시한 곳만 이어 붙여요.' : gone;   // 표시 밖까지 달라진 그림에서 다음 그림이 나오지 않게
  const add = (on: boolean, id: RecAct, label: string, off: string | null = null) => { if (on) out.push({ id, label, off }); };
  add(picture && s.mine, 'fix', '고치기', gone ?? (s.busy ? '그리는 중인 그림이 끝나면 고칠 수 있어요' : null));
  add(picture && s.mine, 'angle', '다른 각도로', from);
  add(picture, 'same', '같은 장소 새 컷', from);
  add(picture && s.mine && !!baeBaseIdOf(j), 'compare', '기준과 견주기', from);
  add(true, 'kin', '이어진 것 모아 보기');
  add(done && s.mine, 'setBase', '기준 정하기');
  add(true, 'open', '자세히 보기');
  return out;
}
