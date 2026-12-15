/**
 * 채팅 칸 — 걸어 다니다 Enter 를 누르면 화면 아래 가운데에 열리는 한 줄(OfficeChatInput)과, 그 안의 글자 칸(OfficeChatField —
 * 옆 패널 ui/OfficeChatPanel.tsx 의 맨 아래에도 같은 칸이 선다). 줄과 서버는 domain/officeChat.ts 의 OfficeChatBook 이 쥔다.
 *
 * - Enter 보내고 닫힘(빈 칸이면 그냥 닫힘), Esc 닫힘, 칸 밖을 누르거나 포커스가 밖으로 나가면(Tab) 닫힘. 쓰던 글은 닫혀도 draft 에 남는다
 *   (쓰는 쪽이 쥔다).
 * - **한글을 짜는 중의 Enter · Esc 는 글자를 맺거나 버리는 것이라 쓰지 않는다**(officeChatKey). 이 칸이 쓴 키는 여기서 끝난다 — 사무실의
 *   다른 것(옆 패널 · 무대)이 같은 Esc 에 함께 닫히지 않게.
 * - 200자에서 더 안 들어간다(이모지도 한 자). 막는 것은 브라우저의 maxlength 다: 가운데에 끼워 넣어도 뒤의 글이 잘리지 않고, 한글을 짜는
 *   중의 글자를 깨뜨리지 않는다. maxlength 는 이모지를 두 자로 세므로 지금 글에 든 만큼 늘려 준다(한꺼번에 이모지를 백 개 넘게 붙여
 *   넣으면 200자보다 일찍 멈추고 이어서 더 넣을 수 있다. 200번째 글자가 이모지면 들어가지 않는다).
 * - 닫은 뒤 포커스를 어디에 둘지는 쓰는 쪽이 정한다(onClose 안에서 바로 무대로 — 나중에 옮기면 Tab 으로 간 단추나 위에 뜬 창에서 포커스를
 *   빼앗는다).
 *
 * 겉모습(office-live.css): .office-deco-input · .office-deco-help 는 있는 것을 쓴다.
 *   .office-chat-input   아래 가운데에 뜨는 상자(absolute, bottom 84px — 안내 줄 · F 안내 · 방구 단추의 위). 폭은 min(440px, 화면). 카드 바탕 · 테두리.
 *                        안의 input:focus-visible 테두리는 .office-deco 밖이라 따로 준다(다른 칸과 같은 강조색, 밝은 화면은 진한 쪽).
 *   .office-chat-field   글자 칸과 남은 수의 한 줄(flex, 가운데 정렬).
 *   .office-chat-left    남은 글자 수(작게, 약한 글자색, 폭이 흔들리지 않는 숫자). 180자부터만 있다.
 *   .office-chat-note    칸 위의 한 줄(못 보낸 까닭). 없으면 자리를 차지하지 않는다.
 */
import { useEffect, useId, useRef } from 'react';
import type { FocusEvent as ReactFocusEvent, KeyboardEvent as ReactKeyboardEvent, Ref } from 'react';
import { OFFICE_CHAT_MAX, officeChatClean } from '@/shared/officeTogether';
import { officeChatKey, officeChatOneLine } from '../domain/officeChat';

/** 남은 글자 수를 보이기 시작하는 길이. */
const LEFT_FROM = 180;

interface OfficeChatFieldProps {
  draft: string;
  onDraft: (text: string) => void;
  /** Enter. 글은 칸에 적힌 그대로다(받는 쪽이 다듬는다). */
  onEnter: (text: string) => void;
  /** Esc. 주지 않으면 이 칸은 Esc 를 쓰지 않는다(패널을 닫는 규칙 useOfficePanelEsc 에 맡긴다). */
  onEsc?: () => void;
  inputRef?: Ref<HTMLInputElement>;
  placeholder: string;
  describedBy?: string;
  compact?: boolean;
}

export function OfficeChatField({ draft, onDraft, onEnter, onEsc, inputRef, placeholder, describedBy, compact }: OfficeChatFieldProps) {
  const id = useId(), length = [...draft].length, showLeft = length >= LEFT_FROM;
  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    const key = officeChatKey({ key: event.key, keyCode: event.keyCode, isComposing: event.nativeEvent.isComposing, repeat: event.repeat });
    if (key === null || (key === 'leave' && !onEsc)) return;
    event.stopPropagation();
    // 글자를 짜는 중의 키는 그대로 입력기에 간다.
    if (key === 'compose') return;
    event.preventDefault();
    if (key === 'send') onEnter(event.currentTarget.value);
    else if (key === 'leave') onEsc?.();
  };
  return (
    <div className="office-chat-field">
      <input
        ref={inputRef} type="text" className="office-deco-input" aria-label="채팅" aria-describedby={[describedBy, showLeft && id].filter(Boolean).join(' ') || undefined}
        title={compact ? undefined : `Enter로 보내기 · Esc로 닫기 · 최대 ${OFFICE_CHAT_MAX}자`}
        value={draft} maxLength={OFFICE_CHAT_MAX + draft.length - length} placeholder={placeholder} autoComplete="off" spellCheck={false} enterKeyHint="send"
        onChange={(event) => {
          const field = event.currentTarget, over = [...field.value].length - OFFICE_CHAT_MAX;
          // 이모지를 골라 다른 글로 바꾸면 늘려 둔 maxlength 만큼 더 들어온다: 넘친 만큼 방금 넣은 글의 끝(커서 앞)에서 뺀다.
          if (over > 0 && !(event.nativeEvent as InputEvent).isComposing) {
            const at = field.selectionStart ?? field.value.length, kept = [...field.value.slice(0, at)].slice(0, -over).join('');
            field.setRangeText('', kept.length, at, 'end');
          }
          onDraft(field.value);
        }}
        onKeyDown={onKeyDown}
        onPaste={(event) => {
          const text = event.clipboardData.getData('text');
          if (!/[\r\n]/.test(text)) return;
          // 브라우저는 줄바꿈마다 한 칸씩 넣는다. 끼워 넣는 일은 브라우저에 맡긴다 — 글자 수의 한도와 되돌리기(Ctrl+Z)가 그대로 먹는다.
          event.preventDefault();
          document.execCommand('insertText', false, officeChatOneLine(text));
        }}
      />
      {showLeft && <span id={id} className="office-chat-left">{Math.max(0, OFFICE_CHAT_MAX - length)}자 남음</span>}
    </div>
  );
}

export interface OfficeChatInputProps {
  draft: string;
  onDraft: (text: string) => void;
  /** 보낸다. 보내지 못하는 때(같이 있기가 꺼짐)면 거짓 — 그때는 칸도 글도 그대로 둔다. */
  onSend: (text: string) => boolean;
  onClose: () => void;
  /** 칸 위의 한 줄(domain/officeChat.ts 의 officeChatNote). 없으면 빈 글. */
  note: string;
}

export function OfficeChatInput({ draft, onDraft, onSend, onClose, note }: OfficeChatInputProps) {
  const root = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), noteId = useId();
  /** 닫는 중: 이때 떠나는 포커스는 쓰는 쪽이 무대로 옮긴 것이다. */
  const closing = useRef(false);
  const close = useRef(onClose);
  close.current = () => { closing.current = true; onClose(); closing.current = false; };
  // 열리면 바로 칠 수 있게 한다. 남아 있던 글이 있으면 그 끝에서 잇는다.
  useEffect(() => {
    const field = input.current;
    field?.focus({ preventScroll: true });
    field?.setSelectionRange(field.value.length, field.value.length);
  }, []);
  // 칸 밖을 누르면 그 누름이 닿기 전에 닫는다(누른 것은 제 할 일을 그대로 한다 — 바닥을 눌렀으면 걸어간다).
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      if (event.target instanceof Node && root.current?.contains(event.target)) return;
      close.current();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, []);
  // 포커스가 상자 밖으로 나가면(Tab, 위에 뜬 검색 창) 칸 밖을 누른 것과 같이 닫는다 — 열어 두면 치던 글자는 걷기 키가 되고 Esc 로도 닫히지
  // 않는다. 쓰는 쪽은 닫으며 포커스를 무대로 돌리므로, 벌써 간 자리에 다시 둔다. 창 자체가 포커스를 잃은 때는 간 자리가 없다: 그대로 둔다.
  const onBlur = (event: ReactFocusEvent<HTMLDivElement>) => {
    const to = event.relatedTarget as HTMLElement | null;
    if (closing.current || !to || event.currentTarget.contains(to)) return;
    close.current();
    to.focus({ preventScroll: true });
  };
  const enter = (text: string) => {
    if (officeChatClean(text) && !onSend(text)) return;
    onDraft('');
    close.current();
  };
  return (
    // 상자의 다른 자리(안내 글)를 눌러도 글자 칸의 포커스가 떠나지 않는다 — 떠나면 칸이 닫힌다.
    <div ref={root} className="office-chat-input" onBlur={onBlur} onMouseDown={(event) => { if (event.target !== input.current) event.preventDefault(); }}>
      {note && <p id={noteId} className="office-chat-note">{note}</p>}
      <OfficeChatField
        inputRef={input} draft={draft} onDraft={onDraft} onEnter={enter} onEsc={() => close.current()}
        placeholder="할 말을 쓰고 Enter · 닫기는 Esc" describedBy={note ? noteId : undefined}
      />
    </div>
  );
}
