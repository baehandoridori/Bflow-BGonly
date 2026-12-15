import { useEffect, useMemo, useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import type { OfficeLive } from '../useOfficeLive';
import type { OfficeChatEntry } from '../domain/officeChat';
import { OfficeChatField } from '../ui/OfficeChatInput';
import type { ClubRoom } from './clubRules';
import { tableSpeaker } from './rooms';
import { lastTableSpeech, TABLE_SPEECH_MS } from './lastTableSpeech';
import './clubChat.css';

export type QuickChat = NonNullable<OfficeLive['quickChat']>;

/** 경기 중에 들어온 말만 잠시 테이블에 띄운다. 관전자도 발신자로 구분한다. */
export function useTableSpeech(room:ClubRoom|undefined, lines:QuickChat['lines']|undefined, userId:string) {
  const [speech,show]=useState<OfficeChatEntry>();
  const line=useMemo(()=>room&&lines ? lastTableSpeech(lines,room.started,Date.now(),
    (id,message)=>tableSpeaker(room,id,message,userId)) : undefined,[room,lines,userId]);
  useEffect(()=>{
    if(!line)return;
    const left=Math.min(TABLE_SPEECH_MS,Date.parse(line.at)+TABLE_SPEECH_MS-Date.now());
    if(left<=0)return;
    show(line);
    const t=window.setTimeout(()=>show(undefined),left);
    return ()=>{window.clearTimeout(t);show(undefined)};
  },[room?.id,room?.started,line?.clientId,line?.userId,line?.at]);
  return line&&speech?.clientId===line.clientId?speech:undefined;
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
