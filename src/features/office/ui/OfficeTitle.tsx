/**
 * 칭호 — 이름 앞에 붙는 작은 색 표와, 그것을 정하는 칸. 무대 위의 이름표는 HTML 을 직접 만들고(render/officePeople.ts), 패널과 메뉴는
 * 여기의 것을 쓴다. 겉모습은 모두 office-live.css(useOfficeLive.tsx 가 가져온다)의 .office-title 하나다.
 *
 * 정하는 칸(OfficeTitleEdit)은 두 곳이 함께 쓴다: `내 캐릭터` 패널(미리보기와 눌러서 채우는 보기까지)과, `같이 있기` 패널의 사람 줄(글과 색만).
 * 칸은 글과 색을 쥐고 있을 뿐이고, 저장과 되돌리기는 domain/officeSceneSync.ts 의 setTitle 이 한다. Enter 는 '달기'다(한글을 짜는 중의 Enter 는
 * 글자를 맺는 것이라 받지 않는다). 칸은 data-office-keys 안에 있다 — 글자를 치는 동안 사무실 무대가 키를 받지 않는다.
 */
import { useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { OFFICE_TITLE_MAX, officeTitleClean } from '@/shared/officeTogether';
import type { OfficeTitle } from '@/shared/officeTogether';
import { OFFICE_TITLE_IDEAS, OFFICE_TITLE_TONE_NAMES, officeTitleSame } from '../domain/officeTitles';
import { OfficeSettleContext, officeRoveKeys, useOfficeSettle } from './OfficeDecoBits';
import { DecoActions, DecoRow } from './OfficeDecoKit';

export function OfficeTitleTag({ title }: { title: OfficeTitle }) {
  return <span className="office-title" data-tone={title.tone}>{title.text}</span>;
}

/** 이름 앞에 칭호를 붙인다. 칭호가 없으면 이름 그대로다(아무것도 더하지 않는다). 좁으면 칭호가 먼저 줄어든다. */
export function officeTitled(title: OfficeTitle | null | undefined, name: ReactNode): ReactNode {
  return title ? <span className="office-titled"><OfficeTitleTag title={title} /><span>{name}</span></span> : name;
}

export interface OfficeTitleEditProps {
  /** 화면 읽기용: 누구의 칭호인지('내 칭호' · '허혜원의 칭호'). */
  label: string;
  /** 지금 달려 있는 칭호(없으면 null). */
  value: OfficeTitle | null;
  onSet(title: OfficeTitle | null): void;
  /** 미리보기에 쓸 이름. 주면 미리보기와 눌러서 채우는 보기가 함께 나온다. */
  name?: string;
  /** 달았거나 뗐거나 Esc 로 그만뒀다(사람 줄의 칸은 그때 닫힌다). */
  onDone?(): void;
}

export function OfficeTitleEdit({ label, value, onSet, name, onDone }: OfficeTitleEditProps) {
  // 고치는 중인 것. null 이면 고치고 있지 않다(받은 값을 그대로 보인다).
  const [draft, setDraft] = useState<OfficeTitle | null>(null);
  const toStage = useContext(OfficeSettleContext), settle = useOfficeSettle();
  const input = useRef<HTMLInputElement>(null), opens = !!onDone;
  // 사람 줄의 칸은 눌러서 여는 것이라 바로 쓸 수 있게 한다.
  useEffect(() => { if (opens) input.current?.focus({ preventScroll: true }); }, [opens]);

  const now = draft ?? value ?? { text: '', tone: 0 }, text = officeTitleClean(now.text), next = text ? { text, tone: now.tone } : null;
  const canPut = next !== null && !officeTitleSame(next, value);
  const set = (title: OfficeTitle | null) => { setDraft(null); onSet(title); onDone?.(); };
  return (
    <>
      {name !== undefined && (
        <DecoRow label="모습"><span className="office-title-look">{officeTitled(next, name)}</span></DecoRow>
      )}
      <DecoRow label="글">
        <span className="office-deco-text" data-office-keys="">
          <input
            ref={input} type="text" className="office-deco-input" aria-label={label} value={now.text} maxLength={OFFICE_TITLE_MAX} placeholder={`${OFFICE_TITLE_MAX}자까지`}
            autoComplete="off" spellCheck={false}
            onChange={(event) => setDraft({ text: event.currentTarget.value, tone: now.tone })}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              // 무대로 돌아간 뒤의 창이 같은 Enter 로 채팅 칸을 열지 않게 여기서 끝낸다.
              if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); if (canPut) { set(next); toStage(); } }
              else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setDraft(null); onDone?.(); toStage(); }
            }}
          />
        </span>
      </DecoRow>
      <DecoRow label="색">
        {/* 마우스로 골라도 포커스는 글 칸에 남는다: 색을 고르고 이어서 쓰거나 Enter 를 누를 수 있게. */}
        <div className="office-title-tones" role="group" aria-label={`${label}의 색`} onMouseDown={(event) => event.preventDefault()} onKeyDown={(event) => officeRoveKeys(event)}>
          {OFFICE_TITLE_TONE_NAMES.map((tone, index) => (
            <button key={tone} type="button" className="office-deco-sw office-title-sw" data-tone={index} aria-label={tone} aria-pressed={now.tone === index} onClick={() => setDraft({ text: now.text, tone: index })}>가</button>
          ))}
        </div>
      </DecoRow>
      {name !== undefined && (
        <div className="office-title-ideas" role="group" aria-label="눌러서 채우기" onMouseDown={(event) => event.preventDefault()} onKeyDown={(event) => officeRoveKeys(event)}>
          {OFFICE_TITLE_IDEAS.map((idea) => <button key={idea.text} type="button" onClick={() => setDraft(idea)}><OfficeTitleTag title={idea} /></button>)}
        </div>
      )}
      <DecoActions label={label}>
        <button type="button" className="office-deco-btn office-deco-btn--main" aria-disabled={!canPut} onClick={(event) => { if (canPut) { set(next); settle(event); } }}>달기</button>
        <button type="button" className="office-deco-btn" aria-disabled={!value} onClick={(event) => { if (value) { set(null); settle(event); } }}>떼기</button>
      </DecoActions>
    </>
  );
}
