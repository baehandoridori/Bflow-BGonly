import {GANG_WAIT,waitKey,type GangState} from './gang.ts';

/**
 * 거지갱스터의 '칩을 바꿀 시간'이 끝나는 때. 칩이 다 찬 것을 이 화면이 처음 본 때부터 센다 — 방장의 화면은 이것으로 넘기고,
 * 나머지 화면은 이것으로 남은 초를 보여 준다. 칩이 그대로면('이대로 좋아요'를 눌러도) 처음부터 다시 세지 않는다.
 */
let now = {key:'', end:0};
export function gangWaitLeft(s:GangState) {
  const key=s.seed+waitKey(s);
  if (now.key!==key) now={key,end:Date.now()+GANG_WAIT};
  return Math.max(0,now.end-Date.now());
}
