/**
 * 오늘 채팅 — 오른쪽 옆 패널. 오늘 나눈 말을 시각 · 이름 · 글로 늘어놓고, 맨 아래에 같은 채팅 칸을 둔다(ui/OfficeChatInput.tsx).
 * 줄과 서버는 domain/officeChat.ts 의 OfficeChatBook 이 쥔다: 이 패널은 그 상태를 그리고, 보내기 · '다시' · '지우기'를 넘길 뿐이다.
 *
 * - 글은 글자로만 그린다(주소를 눌러지게 하거나 꾸밈 글을 풀지 않는다).
 * - 맨 아래를 보고 있을 때만 새 글을 따라 내려간다. 위를 읽는 중이면 그대로 두고 '새 글 ↓' 을 띄운다. 이 패널에서 내가 말하면 내려간다.
 * - 열려도 포커스를 가져오지 않는다(열어 둔 채 걸을 수 있게 — 시점 패널과 같다). Esc 는 useOfficePanelEsc: 칸의 글을 짜는 중이 아니면 닫는다.
 * - 목록에 포커스를 두면 PageUp · PageDown · Home · End 로 훑는다(방향키는 무대의 걷기다 — domain/officeInput.ts 의 officeKeyOwner).
 *
 * 겉모습(office-live.css): 틀은 .office-deco(옆 패널), 머리 줄 · 단추 · 안내 글은 ui/OfficeDecoKit.tsx 의 것.
 *   .office-chat-panel   패널이 스크롤되지 않고(overflow:hidden) 목록만 스크롤된다.
 *   .office-chat-list    목록의 자리(relative, 남는 높이를 다 쓴다 — flex:1 1 auto, min-height:0).
 *   .office-chat-log     스크롤되는 목록(height:100%, overflow-y:auto). 글자를 긁어 복사할 수 있게 하는 것은 전역의 .select-text 가 한다.
 *   .office-chat-empty   빈 모습의 글(약한 글자색).
 *   .office-chat-line    한 줄: 두 칸(왼쪽 시각 34px, 오른쪽 이름과 글). --named 는 말하는 사람이 바뀐 줄(위를 띄운다),
 *                        --mine 은 내 말(이름을 강조색으로), --sending 은 보내는 중(흐리게). 긴 낱말은 줄을 바꾼다(overflow-wrap:anywhere).
 *   .office-chat-name    이름(한 줄을 혼자 쓴다). .office-chat-text 글. .office-chat-line time 은 작은 숫자.
 *   .office-chat-fail    '못 보냄 · 다시 · 지우기'와 까닭(경고색). .office-chat-retry 는 그 안의 글자 단추 둘(밑줄).
 *   .office-play-off     맨 아래의 '장난 받지 않기' 줄(office-play.css) — 사람마다 · 이 PC 에 적는다(officePlayPrefs.ts).
 *   .office-chat-new     '새 글 ↓' 단추(absolute, 목록의 아래 가운데).
 * 움직임은 없다(스크롤은 바로 옮긴다).
 */
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { officeChatClean } from '@/shared/officeTogether';
import { officeChatTime } from '../domain/officeChat';
import type { OfficeChatState } from '../domain/officeChat';
import type { OfficeTitles } from '../domain/officeTitles';
import { OfficeChatField } from './OfficeChatInput';
import { DecoHead, DecoHelp, useOfficePanelEsc } from './OfficeDecoKit';
import { officeTitled } from './OfficeTitle';

/** 맨 아래에서 이만큼 안이면 '아래에 붙어 있다'(px — 한 줄 남짓). */
const NEAR_BOTTOM = 24;

export interface OfficeChatPanelProps {
  state: OfficeChatState;
  me: { id: string };
  /** 보낸다. 보내지 못하는 때면 거짓 — 그때는 글을 칸에 그대로 둔다. */
  onSend: (text: string) => boolean;
  onRetry: (clientId: string) => void;
  /** 못 보낸 말을 목록에서 지운다(이 PC 에서만). */
  onDrop: (clientId: string) => void;
  onClose: () => void;
  /** 쓰던 글을 밖에서 쥐고 싶을 때(아래 가운데의 칸과 한 글을 나눠 쓰고, 패널을 닫아도 남는다). 주지 않으면 패널이 열려 있는 동안만 쥔다. */
  draft?: string;
  onDraft?: (text: string) => void;
  /** 보드 · 내 자리 화면이 위에 열려 있다 — 그동안의 Esc 는 그것의 것이다(시점 패널과 같다). */
  covered?: boolean;
  /** '장난 받지 않기'가 켜져 있는지와 바꾸기. 주지 않으면 그 줄이 없다. */
  noPlay?: boolean;
  onNoPlay?: (on: boolean, byMouse: boolean) => void;
  /** 왼쪽 위의 내역(ui/OfficeChatLog.tsx)도 켜 두었나 — 머리 줄의 '화면에도 보이기'. onLogOn 을 주지 않으면 그 칸이 없다. */
  logOn?: boolean;
  onLogOn?: (next: boolean) => void;
  /** 이름 앞에 붙는 칭호(지금의 것). */
  titles?: OfficeTitles | null;
}

export function OfficeChatPanel({
  state, me, onSend, onRetry, onDrop, onClose, draft, onDraft, covered = false, noPlay = false, onNoPlay, logOn = true, onLogOn, titles,
}: OfficeChatPanelProps) {
  const { lines } = state, id = useId();
  const [ownDraft, setOwnDraft] = useState('');
  const text = draft ?? ownDraft, setText = onDraft ?? setOwnDraft;
  const log = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  /** 맨 아래를 보고 있나. seen: 맨 아래를 보고 있던 동안의 마지막 남의 글 번호. */
  const stuck = useRef(true), seen = useRef(0);
  const [behind, setBehind] = useState(false);
  /** '장난 받지 않기'를 마우스로 누르는 중인지. */
  const byMouse = useRef(false);
  const newest = lines.reduce((top, line) => (line.userId === me.id ? top : Math.max(top, line.id)), 0);
  useOfficePanelEsc(onClose, covered);

  const reachBottom = () => { stuck.current = true; seen.current = newest; setBehind(false); };
  const toBottom = () => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
    reachBottom();
  };
  useLayoutEffect(() => {
    const el = log.current;
    if (!el) return;
    if (stuck.current || el.scrollHeight <= el.clientHeight) toBottom();
    else if (newest > seen.current) setBehind(true);
    // 줄이 바뀌었을 때만 본다(toBottom 은 그때의 newest 를 쥔 것이면 된다).
  }, [lines]);

  const enter = (value: string) => {
    if (!officeChatClean(value) || !onSend(value)) return;
    stuck.current = true;
    setText('');
  };
  return (
    <aside className="office-deco office-chat-panel" aria-label="오늘 채팅">
      <DecoHead id={`${id}-head`} title="오늘 채팅" onClose={onClose}>
        {/* 마우스로 눌러도 포커스를 가져오지 않는다: 쓰던 글도, 걷기도 그대로 이어진다. */}
        {onLogOn && <button type="button" className="office-deco-btn office-chat-onscreen" title="사무실 왼쪽 위에 최근 채팅 여섯 줄을 표시해요. 꺼도 채팅 기록은 남아요." aria-pressed={logOn} onMouseDown={(event) => event.preventDefault()} onClick={() => onLogOn(!logOn)}>화면에도 보이기</button>}
      </DecoHead>
      <div className="office-chat-list">
        <div
          ref={log} className="office-chat-log select-text" role="log" aria-labelledby={`${id}-head`} tabIndex={0}
          onScroll={({ currentTarget: el }) => {
            if (el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM) reachBottom(); else stuck.current = false;
          }}
        >
          {lines.length === 0 && <div className="office-chat-empty">오늘 나눈 말이 없어요. 걸어 다니다 Enter 를 누르면 말할 수 있어요.</div>}
          {lines.map((line, index) => {
            const named = lines[index - 1]?.userId !== line.userId || lines[index - 1]?.activity !== line.activity;
            return (
              <div
                key={line.clientId}
                className={`office-chat-line${named ? ' office-chat-line--named' : ''}${line.userId === me.id ? ' office-chat-line--mine' : ''}${line.state === 'sending' ? ' office-chat-line--sending' : ''}`}
              >
                <time dateTime={line.at}>{officeChatTime(line.at)}</time>
                <div>
                  {named && <b className="office-chat-name">{officeTitled(titles?.get(line.userId), line.name)}{line.activity && <small className="office-chat-activity"> ({line.activity})</small>}</b>}
                  <span className="office-chat-text">{line.body}</span>
                  {line.state === 'failed' && (
                    <span className="office-chat-fail">
                      못 보냄 · <button type="button" className="office-chat-retry" aria-label="다시 보내기" onClick={() => { onRetry(line.clientId); input.current?.focus({ preventScroll: true }); }}>다시</button>
                      {' · '}<button type="button" className="office-chat-retry" aria-label="못 보낸 말 지우기" onClick={() => { onDrop(line.clientId); input.current?.focus({ preventScroll: true }); }}>지우기</button>
                      {line.note && ` · ${line.note}`}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {behind && <button type="button" className="office-deco-btn office-chat-new" onClick={() => { toBottom(); log.current?.focus({ preventScroll: true }); }}>새 글 ↓</button>}
      </div>
      <OfficeChatField inputRef={input} draft={text} onDraft={setText} onEnter={enter} placeholder="할 말을 쓰고 Enter" />
      <DecoHelp>오늘이 지나면 사라져요.<br/><kbd>Esc</kbd>로 채팅을 닫고 다시 걸을 수 있어요.</DecoHelp>
      {/* 마우스로 바꿨는지도 알린다: 그러면 포커스를 무대로 돌려 이어서 걸을 수 있게 한다(다른 옆 패널의 단추와 같다). */}
      {onNoPlay && (
        <label className="office-play-off" title="손잡기나 들어 던지기를 거절해요. 인사와 채팅은 그대로 받아요." onPointerDown={() => { byMouse.current = true; }} onKeyDown={() => { byMouse.current = false; }}>
          <input type="checkbox" checked={noPlay} onChange={(event) => onNoPlay(event.target.checked, byMouse.current)} />
          장난 받지 않기 <span>켜면 인사만 받아요</span>
        </label>
      )}
    </aside>
  );
}
