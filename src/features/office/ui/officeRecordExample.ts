import type { OfficeRecords, Tally } from '../domain/officeRecords';
import { teamScores } from '../domain/officeRecordStats';

// 시안 전용. 계정별 저장소에 넣지 않고 비교 화면에서만 사용한다.
export const example: OfficeRecords = {
  since: 0,
  counts:{ playSec: 32580, fart: 68, smoke: 23, throw: 27, thrown: 12, out: 4, chair: 16,
    alarm: 2, runSec: 525, liftSec: 212, graffiti: 8, note: 7 },
  games: {},
};
const tally=(win:number,loss:number,draw=0):Tally=>({win,loss,draw});
const people=['수빈','준호','유진','하루','채원','동현'];
function game(key:string, real:Tally, practice:Tally, rows:number[][], cooperative=false) {
  example.games[key]={real,practice,cooperative, peers:Object.fromEntries(rows.map(([i,w,l,d])=>[String(i),{ name:people[i], ...tally(w,l,d) }]))};
}
game('chess',tally(7,4,1),tally(2,1),[[0,4,2,1],[1,2,1],[2,1,1]]);
game('gomoku',tally(6,3),tally(2,0),[[1,2,3],[3,3,0],[0,1,0]]);
game('othello',tally(3,4,1),tally(0,2),[[4,1,3,1],[2,2,1]]);
game('gang',tally(2,2),tally(1,1),[[0,2,2],[3,2,2],[5,1,1]],true);
game('regicide',tally(1,1),tally(0,1),[[1,1,0],[2,0,1]],true);
game('freeze',tally(2,1),tally(1,0),[[0,1,1],[5,2,0],[3,1,0]]);
// 한 명은 아직 기록이 없다. 0인 팀원도 포함해서 달성률과 동률을 검토한다.
const roster=Array.from({length:20},(_,i)=>String(i));
const samples=new Map<string,OfficeRecords>([['0',example]]);
for(let i=1;i<19;i++) {
  const counts=Object.fromEntries(Object.entries(example.counts).map(([key,n],j)=>
    [key,Math.floor(n*((i*7+j*11)%19+.38)/(j===1?17:9.45+j%7))]));
  const games=Object.fromEntries(Object.entries(example.games).map(([key,g],j)=>[key,{
    cooperative:g.cooperative, peers:{}, practice:tally((i+j)%3,i%2),
    real:tally((i*3+j*5)%8,(i+j)%5, g.cooperative?0:(i*j)%2),
  }]));
  samples.set(String(i),{counts,games,since:0});
}
export const exampleTeam=teamScores(roster,samples);
