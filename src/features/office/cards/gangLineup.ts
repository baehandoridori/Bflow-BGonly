import type {GangState} from './gang.ts';

/** 칩을 빼앗긴 사람 하나: 누가(seat) 누구에게(by) 몇 번 칩을 뺏겼나. wait 는 뺏은 사람이 뛰어와 닿기까지(ms). */
export type Shove = {seat:number; by:number; chip:number; wait:number};

/** 앞뒤 두 판을 견줘 이번에 자리에서 밀려난 사람들. 라운드가 넘어가 모두 내려온 것은 밀린 것이 아니다. */
export function gangShoves(before:GangState,after:GangState):Shove[] {
  if (before.seed!==after.seed||before.phase!=='chips'||after.phase!=='chips'||before.round!==after.round||
      before.vaults+before.alarms!==after.vaults+after.alarms) return [];
  const was=before.chips[before.round], now=after.chips[after.round];
  return was.flatMap((chip,seat)=>{
    const by=chip&&now[seat]!==chip ? now.indexOf(chip) : -1;
    return by>=0 ? [{seat,by,chip,wait:Math.round(castMs(castX(before,by,was[by]),castX(after,by,chip))*.7)}] : [];
  });
}

/** 아바타가 설 가로 자리(0~1). 칩을 든 사람은 칩 앞, 아니면 대기줄의 자기 자리다. */
export const castX = (s:GangState,seat:number,chip:number) => ((chip||seat+1)-.5)/s.players;
/** 뛰어가는 시간. 멀수록 길지만 한 판이 늘어지지 않게 묶어 둔다. */
export const castMs = (from:number,to:number) => Math.round(Math.min(620,280+Math.abs(to-from)*420));
/** 바라보는 쪽: 노리는 칩(aim)이 내 왼쪽이면 L, 오른쪽이면 R, 대기줄에서 바로 앞의 칩이면 뒷모습(U). */
export function castFacing(at:number,aim:number,onChip:boolean):'D'|'L'|'R'|'U' {
  if (Math.abs(aim-at)<.01) return onChip?'D':'U';
  return aim<at?'L':'R';
}

/**
 * 방향키로 옮길 다음 칩. 잠긴 칩은 건너뛰고 끝에서는 멈춘다. 칩이 없으면 대기줄의 내 자리에서 가까운 칩부터 고른다.
 * 움직일 곳이 없으면 0.
 */
export function stepChip(count:number,from:number,seat:number,step:1|-1,locked:(chip:number)=>boolean):number {
  if (!from) {
    const home=seat+1;
    for (let away=0;away<count;away++) for (const chip of [home+away*step,home-away*step]) {
      if (chip>=1&&chip<=count&&!locked(chip)) return chip;
    }
    return 0;
  }
  for (let chip=from+step;chip>=1&&chip<=count;chip+=step) if (!locked(chip)) return chip;
  return from;
}
