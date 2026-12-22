import { Crown, Eye, Ghost, Skull, Snowflake, Wind } from 'lucide-react';
import { CARRIED, FLYING, ICE, OUT, SLIDE, type Event as IceEvent } from './freezeGame';
import './freeze-signs.css';

/** 화면의 상태에만 있는 번호: 탈락한 뒤 유령으로 일어난 사람(판에는 OUT 으로 적힌다). */
export const GHOST = 7;
/** 화면 가운데에 잠깐 크게 뜨는 내 소식 하나. key 가 바뀌면 다시 뜬다. */
export type FreezeCall = { key: number; tone: 'hunter' | 'runner' | 'ice' | 'out'; title: string; sub: string };
/** 위쪽에 쌓이는 남의 소식 하나. */
export type FreezeNews = { key: number; name: string; kind: IceEvent['kind'] };
type Seat = { id: string; name: string; me: boolean; status: number };

/** 나에게 일어난 일(또는 술래인 내가 한 일)을 큰 글로. 크게 띄울 일이 아니면 null. */
export function freezeCall(kind: IceEvent['kind'] | 'role' | 'go' | 'dark', mine: boolean, hunting: boolean, key: number, tricks = false): FreezeCall | null {
  if (kind === 'role') return hunting ? { key, tone:'hunter', title:'당신이 술래!', sub:'다 세면 도망자를 잡으러 가요' } : { key, tone:'runner', title:'도망치세요!', sub:'술래가 세는 동안 흩어져요' };
  if (kind === 'go') return hunting ? { key, tone:'hunter', title:'잡으러 가자!', sub:'도망자에게 닿으면 잡아요' } : { key, tone:'runner', title:'시작!', sub:'술래가 움직여요' };
  if (kind === 'dark') return { key, tone:hunting ? 'hunter' : 'runner', title:'정전!', sub:hunting ? '마지막 10초, 라이터 불빛으로 찾아요' : '마지막 10초, 다가오는 불빛을 피해요' };
  if (kind === '퐁당!') return mine ? { key, tone:'out', title:'변기에 퐁당!', sub:'탈락! 곧 방구 유령으로 일어나요' } : hunting ? { key, tone:'hunter', title:'퐁당!', sub:'변기에 가뒀어요' } : null;
  if (kind === '놓침!' && hunting) return { key, tone:'hunter', title:'놓쳤다!', sub:'도망자가 건드려서 떨어뜨렸어요' };
  if (kind === '잡힘!') return mine ? { key, tone:'out', title:'탈락!', sub:tricks ? '곧 방구 유령으로 일어나요' : '술래에게 잡혔어요' } : hunting ? { key, tone:'hunter', title:'잡았다!', sub:'' } : null;
  if (!mine) return null;
  if (kind === '얼음!') return { key, tone:'ice', title:'얼음!', sub:'동료가 닿으면 풀려요' };
  if (kind === '땡!') return { key, tone:'runner', title:'땡!', sub:'다시 뛰어요' };
  if (kind === '들기') return { key, tone:'ice', title:'술래에게 들렸어요!', sub:'' };
  if (kind === '뿡!') return { key, tone:'runner', title:'뿡!', sub:'' };
  if (kind === '콜록!') return { key, tone:'hunter', title:'콜록콜록!', sub:'방구 냄새에 2초 동안 달릴 수 없어요' };
  if (kind === '밀기') return { key, tone:'ice', title:'쭈욱 미끄러져요!', sub:'같은 편에 닿으면 풀려요' };
  if (kind === '놓침!') return { key, tone:'ice', title:'떨어졌어요!', sub:'동료가 닿으면 풀려요' };
  if (kind === '푸하!') return { key, tone:'runner', title:'푸하!', sub:'다시 뛰어요' };
  return null;
}

const newsText: Record<IceEvent['kind'], string> = { '잡힘!':'탈락!', '얼음!':'얼음!', '땡!':'땡! 풀려났어요', '들기':'술래에게 들렸어요', '던지기':'던져졌어요',
  '뿡!':'뿡! 튀어 나갔어요', '콜록!':'방구 냄새에 콜록콜록', '밀기':'쭈욱 미끄러져요', '놓침!':'술래가 떨어뜨렸어요', '변기로!':'변기로 뛰어들었어요', '푸하!':'푸하! 솟아났어요', '퐁당!':'변기에 빠져 탈락!' };
const newsTone = (kind: IceEvent['kind']) => kind === '잡힘!' || kind === '퐁당!' ? 'out' : kind === '땡!' || kind === '뿡!' || kind === '콜록!' || kind === '변기로!' || kind === '푸하!' ? 'runner' : 'ice';
const looks = (status: number) => status === OUT ? 'out' : status === GHOST ? 'ghost' : status === ICE || status === CARRIED || status === FLYING || status === SLIDE ? 'ice' : 'runner';
const words = { hunter:'술래', runner:'도망자', ice:'얼음', out:'탈락', ghost:'방구 유령' } as const;
const icons = { hunter:Crown, runner:Wind, ice:Snowflake, out:Skull, ghost:Ghost } as const;

/** 얼음땡에서 '지금 나는 무엇인가'를 한눈에: 가장자리 색, 위쪽의 큰 상태표와 모두의 상태, 가운데의 큰 글, 시작 전 세기(v1.175.0). */
export function FreezeSigns({ hunting, out, ghost, iced, time, count, active, players, call, news }: {
  hunting: boolean; out: boolean; ghost: boolean; iced: boolean; time: number; count: number; active: number;
  players: Seat[]; call: FreezeCall | null; news: FreezeNews[];
}) {
  const me = hunting ? 'hunter' : ghost ? 'ghost' : out ? 'out' : iced ? 'ice' : 'runner';
  const Icon = icons[me];
  return <>
    <div className="freeze-veil" data-me={me} aria-hidden/>
    {hunting && count > 0 && <div className="freeze-blind" aria-hidden><Eye size={30}/><b key={count}>{count}</b><small>눈을 감고 세는 중</small></div>}
    <div className="freeze-hud" data-me={me}>
      <strong className="freeze-role"><Icon size={18} aria-hidden/>{words[me]}</strong>
      <b role="timer" data-last={(count === 0 && time <= 10) || undefined}>{count > 0 ? count + '초 뒤' : time === 60 ? '1:00' : '0:' + String(time).padStart(2, '0')}</b>
      <ul className="freeze-crew" aria-label={'도망 중 ' + active + '명'}>
        {players.map((p, i) => {
          const look = i === 0 ? 'hunter' : looks(p.status), Mark = icons[look];
          return <li key={p.id} data-look={look} data-mine={p.me || undefined} title={p.name + ' · ' + words[look]}>
            <Mark size={11} aria-hidden/><span>{p.name}</span>
          </li>;
        })}
      </ul>
    </div>
    {!hunting && count > 0 && <div className="freeze-count" key={'count' + count} aria-hidden>{count}</div>}
    <div className="freeze-news" role="log" aria-live="polite">
      {news.map(({ key, name, kind }) => <p key={key} data-kind={newsTone(kind)}><b>{name}</b> {newsText[kind]}</p>)}
    </div>
    {call && <div className="freeze-call" key={'call' + call.key} data-tone={call.tone} role="status">
      <strong>{call.title}</strong>{call.sub && <span>{call.sub}</span>}
    </div>}
  </>;
}
