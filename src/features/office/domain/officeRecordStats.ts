import type { OfficeRecords, Tally } from './officeRecords.ts';

/** 통계와 보상 조건이 같은 단위를 사용한다. 누적 시간이면 초 단위다. */
export const activities = {
  playSec: '사무실 플레이 시간', fart: '방구 뀐 횟수', smoke: '담배 피운 횟수',
  throw: '동료를 던진 횟수', thrown: '내가 던져진 횟수', out: '장외로 던진 횟수',
  chair: '일하는 동료 의자 밀기', alarm: '공습경보 울리기', runSec: '러닝머신', liftSec: '벤치프레스',
  graffiti: '동료 PC에 낙서', note: '동료 PC에 포스트잇',
};
export type Activity = keyof typeof activities;
export const activityKeys = Object.keys(activities) as Activity[];
export function quantity(key: string, n: number) {
  if (!key.endsWith('Sec')) return Math.floor(n).toLocaleString('ko-KR') + (['win','games','practice','coop','chess'].includes(key) ? '판' : '회');
  const h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60, s = Math.floor(n % 60);
  if (h) return h + '시간' + (m ? ' ' + m + '분' : '');
  if (m) return m + '분' + (s ? ' ' + s + '초' : '');
  return s + '초';
}
export function total(t: Tally) { return t.win + t.loss + t.draw; }
export const pct = (n: number, all: number) => all > 0 ? Math.round(1000 * n / all) / 10 + '%' : '—';
export const emptyTally = (): Tally => ({ win: 0, loss: 0, draw: 0 });
function add(to: Tally, from: Tally) {
  to.win += from.win; to.loss += from.loss; to.draw += from.draw;
}

/** 선수가 둘 이상이어도 경기 수는 종목 집계에서 한 번만 더한다. */
export function matches(data: OfficeRecords, game = '', peer = '') {
  const real = emptyTally(), practice = emptyTally(), people = new Map<string,Tally & { name:string }>();
  for (const [id, entry] of Object.entries(data.games)) {
    if (game && id !== game) continue;
    if (!peer) { add(real, entry.real); add(practice, entry.practice); }
    for (const [pid, p] of Object.entries(entry.peers)) {
      if (peer && pid !== peer) continue;
      const row = people.get(pid) ?? { ...emptyTally(), name: p.name };
      add(row, p);
      people.set(pid, row);
      if (peer) add(real, p);
    }
  }
  return { real, practice, people: [...people.entries()].sort((a,b)=>total(b[1])-total(a[1])) };
}

export function scorecard(data: OfficeRecords):Record<string,number> {
  const {real, practice} = matches(data);
  const coop = Object.values(data.games).reduce((n,g)=> n + (g.cooperative ? g.real.win : 0), 0);
  return { ...data.counts, games: total(real), win: real.win, practice: total(practice), coop,
    ...Object.fromEntries(Object.entries(data.games).map(([key,g])=>[key,g.real.win])), gymSec: (data.counts.runSec ?? 0) + (data.counts.liftSec ?? 0) };
}
/** 출입 가능한 현재 팀원 전원을 분모로 삼는다. 미참여자도 0으로 집계하고 탈퇴한 계정은 제외한다. */
export function teamScores(roster:readonly string[], snapshots:ReadonlyMap<string,OfficeRecords>) {
  return [...new Set(roster)].map(id=>{
    const data=snapshots.get(id);
    return scorecard(data ?? {counts:{},games:{},since:0});
  });
}
export function comparison(mine:number, all:readonly number[]) {
  if (!all.length) return null;
  const rank = 1 + all.filter(n => n > mine).length;
  const tied = all.filter(n => n === mine).length > 1;
  const sum = all.reduce((a,b)=>a+b,0);
  return { rank, tied, top: pct(rank,all.length), share:pct(mine,sum), mean:sum/all.length };
}

export const challenges = [
  ['fart',50,'방구 50회','장 운동이 활발한'],
  ['chair',10,'동료 의자 10회 밀기','오피스 컬링 선수'],
  ['throw',30,'동료 30회 던지기','어깨가 남다른'],
  ['thrown',10,'10회 던져지기','비행에 익숙한'],
  ['out',5,'장외로 5회 던지기','담장을 넘긴'],
  ['alarm',3,'공습경보 3회 울리기','고요를 깨는'],
  ['gymSec',600,'운동 시간 합계 10분','운동에 진심인'],
  ['note',10,'동료 PC에 포스트잇 10회','한 줄 남기는'],
  ['graffiti',5,'동료 PC에 낙서 5회','모니터 벽화가'],
  ['playSec',3600,'플레이 시간 1시간','사무실 지박령'],
  ['games',10,'동료와 10판 완료','한 판 더 외치는'],
  ['win',10,'동료와 게임 10승','승부사'],
  ['chess',3,'체스 3승','세 수 앞을 보는'],
  ['coop',3,'협동 게임 3승','합이 잘 맞는'],
  ['practice',5,'연습 게임 5판 완료','몰래 연습한'],
] as const;
export function achievements(scores: Record<string,number>) {
  return challenges.map(([key, goal, condition, title])=>{
    const value=scores[key]??0;
    return {key,goal,condition,title,value,earned:value>=goal};
  });
}
