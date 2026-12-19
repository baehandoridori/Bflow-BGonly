import type { ClubRoom } from './clubRules.ts';

type Outcome = 'win' | 'loss' | 'draw';
export type MatchRecord = {
  id: string;
  game: string;
  practice: boolean;
  outcome: Outcome;
  cooperative: boolean;
  /** 대전은 상대별, 협동은 동료별로 남긴다. 결과는 모두 내 관점이다. */
  peers: { id: string; name: string; outcome: Outcome }[];
};

/** 판정이 끝난 방에서만 기록을 만든다. 나가기·연결 해제로 끝난 방(3)은 승패가 없다. */
export function matchRecord(room: ClubRoom, clientId: string): MatchRecord | null {
  const { game, players, started, resultCode, host } = room;
  if (room.phase !== 'result' || !started || resultCode === 3 || players.length < 2) return null;
  const seat = players.findIndex(p => !p.bot && p.id === clientId);
  if (seat < 0) return null;

  const cooperative = game === 'gang' || game === 'regicide';
  let outcome: Outcome;
  // 얼음땡의 술래(v1.170.0 — 방장이 고른다. 없으면 방장).
  const hunter = room.hunter ?? host;
  if (game === 'freeze') {
    if (resultCode !== 1 && resultCode !== 2) return null;
    outcome = (resultCode === 1) === (hunter === clientId) ? 'win' : 'loss';
  } else {
    const state = cooperative ? room.cards : room.state;
    if (resultCode !== 0 || !state || state.id !== game || !state.winners) return null;
    // 빈 승자 목록은 돌·체스에서 무승부, 협동 카드에서 전원 패배다.
    outcome = state.winners.includes(seat) ? 'win' : cooperative || state.winners.length ? 'loss' : 'draw';
  }

  // 미리보기의 같은 계정 여러 탭은 첫 좌석의 결과만 연습으로 센다.
  const ids = players.map(p => p.officeId ?? p.id);
  if (ids.indexOf(ids[seat]) !== seat) return null;
  const practice = players.some(p => p.bot) || new Set(ids).size !== ids.length;
  const peers = practice ? [] : players.flatMap((p, i) => {
    if (i === seat || (game === 'freeze' && hunter !== clientId && p.id !== hunter)) return [];
    return [{ id: ids[i], name: p.name, outcome }];
  });
  // 같은 방에서 재경기하면 started만 바뀐다. 관전자 퇴장으로 바뀌는 revision은 제외한다.
  return { id: `${host}:${room.id}:${started}`, game, practice, outcome, cooperative, peers };
}
