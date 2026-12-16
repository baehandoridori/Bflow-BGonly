import type { OfficeChatEntry } from '../domain/officeChat.ts';

export const TABLE_SPEECH_MS = 5000;
export type TableLine = OfficeChatEntry & {stack?:OfficeChatEntry[]};

/** 사무실 채팅은 서버 번호순이며 전송 중이거나 실패한 내 글은 끝에 따로 붙는다.
 * 최근 5초 안의 확정된 글만 발신자를 확인한다. 시안에서는 이때 탭별 전송 번호도 조회한다. */
export function lastTableSpeech(
  lines: readonly OfficeChatEntry[], started: number, now: number,
  speaker: (userId: string, clientId: string) => string | undefined,
  group = false,
): TableLine | undefined {
  if (!started) return;
  let latest:TableLine|undefined;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (line.state !== 'sent') continue;
    const at = Date.parse(line.at);
    if (!Number.isFinite(at)) continue;
    if (at < started || now - at >= TABLE_SPEECH_MS) break;
    const sender = speaker(line.userId, line.clientId);
    if (!sender) continue;
    if (!latest) {
      latest={ ...line, userId: sender };
      if(!group)return latest;
    } else {
      if(sender!==latest.userId)break;
      (latest.stack??=[]).unshift(line);
      if(latest.stack.length===2)break;
    }
  }
  return latest;
}
