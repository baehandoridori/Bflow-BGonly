import { challenges } from '../../../shared/officeChallenges.ts';
import type { OfficeRecords, Tally } from './officeRecords.ts';

/** 통계와 보상 조건이 같은 단위를 사용한다. 누적 시간이면 초 단위다. */
export const activities = {
  playSec: '사무실 플레이 시간', fart: '방구 뀐 횟수', smoke: '담배 피운 횟수',
  throw: '동료를 던진 횟수', thrown: '내가 던져진 횟수', out: '장외로 던진 횟수',
  sunk: '변기에 빠진 횟수', plumb: '변기에 던져 넣은 횟수',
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

export { challenges } from '../../../shared/officeChallenges.ts';
export function achievements(scores: Record<string,number>) {
  return challenges.map(([key, goal, condition, title])=>{
    const value=scores[key]??0;
    return {key,goal,condition,title,value,earned:value>=goal};
  });
}
