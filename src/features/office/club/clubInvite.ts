import type { ClubRoom } from './clubRules.ts';

/** 사무실에서 방장이 모집 중임을 알리는 데 필요한 정보만 유지한다. */
export type ClubInvite = {
  id:string; host:string; title:string; game:string; count:number; max:number; mine:boolean;
};

export function invitationError(invite: ClubInvite, room: ClubRoom): string {
  if (invite.id !== room.id || invite.host !== room.host || invite.title !== room.title || room.players[0]?.offline)
    return '방장을 찾을 수 없어요. 아래 방 목록을 확인해 주세요.';
  if (room.phase !== 'waiting') return '이미 시작한 게임이에요. 방 목록에서 관전할 수 있어요.';
  if (room.players.length >= room.max) return '방금 마지막 자리가 찼어요.';
  return '';
}
