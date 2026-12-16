import { useEffect, useMemo, useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import type { OfficeLive } from '../useOfficeLive';
import { OfficeChatField } from '../ui/OfficeChatInput';
import type { ClubRoom } from './clubRules';
import { tableSpeaker } from './rooms';
import { lastTableSpeech, TABLE_SPEECH_MS, type TableLine } from './lastTableSpeech';
import './clubChat.css';

export type QuickChat = NonNullable<OfficeLive['quickChat']>;

/** 경기 중에 들어온 말만 잠시 테이블에 띄운다. 관전자도 발신자로 구분한다. */
export function useTableSpeech(room:ClubRoom|undefined, lines:QuickChat['lines']|undefined, userId:string) {
  const [revision,expire]=useState(0);
  const line=useMemo(()=>room&&lines ? lastTableSpeech(lines,room.started,Date.now(),
    (id,message)=>tableSpeaker(room,id,message,userId),true) : undefined,[room,lines,userId,revision]);
  const first:TableLine|undefined=line?.stack?.[0]??line;
  useEffect(()=>{
    if(!first)return;
    const left=Math.min(TABLE_SPEECH_MS,Date.parse(first.at)+TABLE_SPEECH_MS-Date.now());
    const t=window.setTimeout(()=>expire(n=>n+1),Math.max(0,left)+1);
    return ()=>window.clearTimeout(t);
  },[first?.clientId,first?.at,revision]);
  return line;
}

export function ClubChat({chat,userId}:{chat:QuickChat;userId:string}) {
  const {lines,draft,onDraft,send}=chat;
  const recent=lines.slice(-3);
  const leave=()=>document.querySelector<HTMLInputElement>('.club-chat input')?.blur();
  return <section className="club-chat" aria-label="최근 사무실 채팅">
    <div className="club-recent" role="log" aria-live="polite" aria-label="최근 대화">
      {recent.map(line=><div key={line.clientId} className={line.userId===userId?'is-me':''} title={line.name+' · '+line.body}>
        <b>{line.name}</b>
        <span>{line.state==='failed'?'전송 실패 · ':''}{line.body}</span>
      </div>)}
    </div>
    <div className="club-compose">
      <MessageSquareText size={14} aria-hidden="true"/>
      <OfficeChatField compact draft={draft} onDraft={onDraft} onEsc={leave}
        onEnter={text=>{if(!text.trim())leave();else if(send(text))onDraft('')}}
        placeholder="Enter로 사무실 채팅"/>
    </div>
  </section>;
}
