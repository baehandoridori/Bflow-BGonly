/**
 * 꾸미기 패널의 공용 부품 — 도구(가구 · 바닥 깔기 · 걷어 내기 · 벽에 붙이기)와 '방' 묶음이 같은 결로 놓이게 하는 틀이다.
 * 새 옵션을 더할 때는 여기의 부품으로 놓는다(묶음 제목 · 옵션 줄 · 고르기 칸 · 단계 고르기 · 색 고르기 · 글자 칸 · 목록에서 고르기 ·
 * 접는 묶음 · 펼치는 줄 · 안내 글):
 *
 *   <DecoGroup id="office-deco-…" title="묶음 제목">        한 묶음. 안의 줄 간격은 묶음이 정한다(8px).
 *     <DecoChoices … />                                     여러 가지 중 하나 고르기(이름 + 한마디, 견본 그림도). 2칸 또는 3칸.
 *     <DecoDrawers><DecoDrawer title="사무" …>…</DecoDrawer></DecoDrawers>   고를 것이 많을 때: 줄을 누르면 그 줄만 펼쳐진다.
 *     <DecoPicked name="고른 것의 이름">                     고른 것 하나를 다듬는 상자.
 *       <DecoRow label="색"><DecoColor … /></DecoRow>        옵션 한 줄: 왼쪽에 이름(두 글자쯤), 오른쪽에 고르는 것.
 *       <DecoRow label="크기"><DecoSteps … /></DecoRow>      단계 고르기(작게 · 보통 · 크게 같은 것).
 *       <DecoRow label="이름"><DecoText … /></DecoRow>       글자 칸(Enter · 칸 밖을 누르면 적용, Esc 는 그만두기).
 *       <DecoRow label="주인"><DecoPick … /></DecoRow>       목록에서 하나 고르기(사람처럼 수가 늘어나는 것).
 *       <DecoActions>…단추들…</DecoActions>
 *     </DecoPicked>
 *     <DecoFold label="무늬" name="나무 널" …>…</DecoFold>   평소에는 한 줄로 접어 두는 묶음.
 *     <DecoHelp>안내 글은 묶음의 맨 끝에.</DecoHelp>
 *   </DecoGroup>
 *
 * 색은 모두 DecoColor 하나다: 견본 줄 + 아무 색이나 고르는 칸 + 최근에 쓴 색(가구 · 벽 · 바닥 · 무늬가 같이 쓴다 — OfficeDecoStore 의
 * recentTints). 직접 고르는 창의 닫힘 · 그만두기 · 저장 규칙은 ColorPick 과 OfficeDecoStore 가 쥔다(ui/OfficeDecoBits.tsx).
 * 포커스의 규칙도 그대로다: 마우스로 고르면 포커스를 무대에 돌려주고, 키보드로 고르는 동안에는 방향키로 옮겨 다닌다.
 * 색은 토큰만(office.css). 견본의 바탕만 그 색 그대로다.
 *
 * 옆 패널 넷(꾸미기 · 내 책상 · 시점 · 내 캐릭터)이 같은 결이게 하는 약속(3차 3-8a):
 *  - 맨 위 줄은 DecoHead(이름 + 닫기), 그 아래는 DecoGroup 들. 묶음 밖에 홀로 선 옵션 줄을 두지 않는다.
 *  - 놓인 것을 없애는 말은 '지우기' 하나다(벽에 붙인 것만 '떼기', 바닥은 '걷어 내기' — 붙이기 · 깔기의 짝이다). '치우기' · '삭제'는 쓰지 않는다.
 *  - 쓸 수 없는 단추는 disabled 가 아니라 aria-disabled 다(꺼진 단추는 포커스를 문서 바닥으로 떨어뜨린다) — 누르면 아무 일도 없다.
 *  - 닫으면 포커스는 그것을 연 단추로 돌아간다(OfficeView). Esc 는 useOfficePanelEsc.
 */
import { useContext, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ColorPick, OfficeSettleContext, Swatches, officeGridCols, officeRoveKeys, useOfficeSettle } from './OfficeDecoBits';
import { useOfficePanelFit } from './OfficePanelSize';

/**
 * 옆 패널(내 책상 · 시점 · 내 캐릭터)의 맨 위 줄: 왼쪽에 이름, 오른쪽에 닫기. 묶음의 제목 옆에 한마디를 둘 때도 쓴다(children —
 * 그때는 onClose 를 주지 않는다). 꾸미기 패널의 이 줄에는 닫기가 없다(오른쪽 위의 '꾸미기 끝내기'가 닫는다) — 이름 옆에
 * '크게 보기' 단추가 선다(children — ui/OfficePanelSize.tsx 의 OfficePanelSizeButton. 다른 패널에 붙일 때도 여기에 넣는다).
 */
export function DecoHead({ id, title, onClose, children }: { id: string; title: ReactNode; onClose?: () => void; children?: ReactNode }) {
  return (
    <div className="office-px-head">
      <h2 id={id}>{title}</h2>
      {children}
      {onClose && <button type="button" className="office-deco-btn" onClick={onClose}>닫기</button>}
    </div>
  );
}

/**
 * 옆 패널의 Esc — 가장 안쪽 것이 먼저 쓴다: 안에서 Esc 를 쓴 것(글자 칸의 고치기 그만두기 등)이 preventDefault 로 알리면 닫지 않고,
 * 아무도 쓰지 않은 Esc 가 패널을 닫는다. 누르고 있어 되풀이된 것은 세지 않는다(한 번 누르면 하나만 닫힌다).
 * off: 듣지 않는다 — 그림판이 열려 있는 동안(Esc 는 고른 네모를 푸는 키다. 그리다 누른 Esc 에 패널이 사라지지 않게).
 * 같은 까닭으로 내 캐릭터 패널과 꾸미기는 Esc 로 닫히지 않는다(꾸미기의 Esc 는 끌던 것 → 쥔 것 → 고른 것을 차례로 그만둔다).
 */
export function useOfficePanelEsc(onClose: () => void, off = false): void {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (off) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.repeat) return;
      event.preventDefault();
      close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [off]);
}

/** 한 묶음: 제목과 그 아래의 줄들. */
export function DecoGroup({ id, title, children }: { id: string; title: ReactNode; children: ReactNode }) {
  return (
    <section className="office-deco-group" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

/** 안내 글. 묶음의 맨 끝에 둔다. */
export function DecoHelp({ children }: { children: ReactNode }) {
  return <p className="office-deco-help">{children}</p>;
}

/**
 * 옵션 한 줄: 왼쪽에 이름, 오른쪽에 고르는 것. labelId 를 주면 오른쪽의 묶음이 그 이름을 제 이름으로 쓸 수 있다(aria-labelledby).
 * 이름 칸은 두 글자 너비다. 이름이 더 길면(모니터) 그 줄만 이름만큼 넓어진다.
 */
export function DecoRow({ label, labelId, children }: { label: string; labelId?: string; children: ReactNode }) {
  return (
    <div className={label.length > 2 ? 'office-deco-opt office-deco-opt--wide' : 'office-deco-opt'}>
      <span id={labelId}>{label}</span>
      <div className="office-deco-opt-body">{children}</div>
    </div>
  );
}

/** 단추 한 줄(돌리기 · 지우기 같은 것). */
export function DecoActions({ label, children }: { label?: string; children: ReactNode }) {
  return <div className="office-deco-row" role={label ? 'group' : undefined} aria-label={label}>{children}</div>;
}

/** 고른 것 하나를 다듬는 상자: 맨 위에 그 이름, 아래에 옵션 줄과 단추. */
export function DecoPicked({ name, children }: { name: string; children?: ReactNode }) {
  return (
    <div className="office-deco-box">
      <strong>{name}</strong>
      {children}
    </div>
  );
}

export interface DecoChoice<T extends string> {
  value: T;
  name: string;
  /** 이름 아래의 한마디(크기, 어디에 붙는지). */
  hint?: string;
  /** 이름 위의 견본 그림(가구 고르기). 하나라도 있으면 칸의 글이 가운데로 모인다. */
  thumb?: ReactNode;
}

/**
 * 여러 가지 중 하나 고르기(이름 + 한마디가 든 칸들, 견본 그림이 있으면 그 위에). 방향키로 옮겨 다닌다.
 * 패널을 크게 볼 때(ui/OfficePanelSize.tsx): 3칸짜리는 칸이 커지고 폭이 되는 만큼 한 줄에 더 놓이며(office.css), 2칸짜리 가운데
 * 네 개짜리(도구 · 벽 재질)는 폭이 되면 한 줄에 넷이 놓인다. 위 · 아래 방향키는 그때 놓인 열 수만큼 옮긴다.
 */
export function DecoChoices<T extends string>({ id, label, cols = 3, items, value, onPick }: {
  id?: string; label: string; cols?: 2 | 3; items: ReadonlyArray<DecoChoice<T>>; value: T | ''; onPick: (value: T) => void;
}) {
  const settle = useOfficeSettle();
  const fit = useOfficePanelFit();
  const thumbs = items.some((item) => item.thumb !== undefined);
  const four = cols === 2 && items.length === 4 && fit.four;
  return (
    <div
      id={id} className={`office-deco-grid${cols === 2 ? ' office-deco-tools' : ''}${four ? ' office-deco-tools--four' : ''}${thumbs ? ' office-deco-grid--thumb' : ''}`}
      role="group" aria-label={label} onKeyDown={(event) => officeRoveKeys(event, officeGridCols(event.currentTarget, cols))}
    >
      {items.map((item) => (
        <button key={item.value} type="button" className="office-deco-item" aria-pressed={value === item.value} onClick={(event) => { onPick(item.value); settle(event); }}>
          {item.thumb}
          <b>{item.name}</b>
          {item.hint && <span>{item.hint}</span>}
        </button>
      ))}
    </div>
  );
}

/** 단계 고르기: 이어 붙은 단추 한 줄에서 하나(작게 · 보통 · 크게). 방향키로 옮겨 다닌다. */
export function DecoSteps<T extends string | number>({ label, labelledBy, options, value, onPick }: {
  label?: string; labelledBy?: string; options: ReadonlyArray<{ value: T; name: string }>; value: T; onPick: (value: T) => void;
}) {
  const settle = useOfficeSettle();
  return (
    <div className="office-deco-steps" role="group" aria-label={label} aria-labelledby={labelledBy} onKeyDown={(event) => officeRoveKeys(event)}>
      {options.map((option) => (
        <button key={String(option.value)} type="button" className="office-deco-step" aria-pressed={option.value === value} onClick={(event) => { onPick(option.value); settle(event); }}>
          {option.name}
        </button>
      ))}
    </div>
  );
}

/**
 * 색 고르기 하나 — 가구 색 · 벽 색 · 바닥 색 · 무늬의 둘째 색이 모두 이것이다.
 * 첫 줄: 견본(있으면) + 아무 색이나 고르는 칸 + 덧붙일 단추(extra). 둘째 줄: 최근에 쓴 색(직접 고른 적이 있을 때만).
 * onPick 은 견본 · 최근 색을 누른 것(바로 한 번), onLive 는 창에서 끄는 동안, onDone 은 창이 닫혔을 때다.
 * mark 는 견본에 '눌린 것'으로 보일 색이다. 주지 않으면 value 다. 여럿을 고른 가구의 색이 서로 다르면 null 을 준다 — 눌린 견본이
 * 없고, 색 칸만 value(견본의 첫 색)를 보여 준다.
 */
export function DecoColor({ label, swatches, value, mark = value, recent, onPick, onLive, onDone, extra }: {
  label: string; swatches: readonly string[]; value: string; mark?: string | null; recent: readonly string[];
  onPick: (hex: string) => void; onLive: (hex: string) => void; onDone: (hex: string) => void; extra?: ReactNode;
}) {
  return (
    <div className="office-deco-color">
      <div className="office-deco-color-main">
        {swatches.length > 0 && <Swatches label={label} colors={swatches} value={mark} onPick={onPick} wrap />}
        <ColorPick label={`${label} 직접 고르기`} value={value} onLive={onLive} onDone={onDone} />
        {extra}
      </div>
      {recent.length > 0 && (
        <div className="office-deco-color-recent">
          <span className="office-deco-dim">최근</span>
          <Swatches label={`${label} · 최근에 쓴 색`} colors={recent} value={mark} onPick={onPick} />
        </div>
      )}
    </div>
  );
}

/**
 * 글자 칸(방 이름 · 자리 이름). Enter 를 누르거나 칸 밖을 누르거나 포커스가 떠나면 적용하고, Esc 는 고치던 것을 버린다. 한글을
 * 짜는 중의 Enter 는 글자를 맺는 것이라 받지 않는다. 칸은 data-office-keys 안에 있다 — 글자를 치는 동안 사무실 무대가 키를 받지 않는다.
 * 적용은 한 번이다(onCommit): 받는 쪽이 다듬고(빈 이름이면 예전 이름), 칸은 그 결과를 다시 보여 준다.
 * 칸 밖의 누름은 **그 누름이 다른 곳에 닿기 전에** 적용한다(문서의 붙잡는 단계) — 무대의 다른 의자를 누르면 고른 가구가 먼저 바뀌어
 * 칸이 사라지는데, 그 전에 적어 둔 이름을 제 의자에 적는다. 대상마다 key 를 달아 쓴다.
 * **칸이 사라질 때(화면을 떠나거나 계정이 바뀔 때)는 적용하지 않는다** — 배치는 사람이 한 일에만 저장한다(AGENTS.md '사무실 경계').
 */
export function DecoText({ label, value, max, placeholder, onCommit }: {
  label: string; value: string; max: number; placeholder?: string; onCommit: (text: string) => void;
}) {
  // 고치는 중인 글자. null 이면 고치고 있지 않다(받은 값 그대로 보여 준다).
  const [draft, setDraft] = useState<string | null>(null);
  const settle = useContext(OfficeSettleContext);
  const pending = useRef<string | null>(null);
  pending.current = draft;
  const commit = useRef(onCommit);
  commit.current = onCommit;
  const apply = () => {
    const text = pending.current;
    pending.current = null;
    setDraft(null);
    if (text !== null && text !== value) commit.current(text);
  };
  const applyNow = useRef(apply);
  applyNow.current = apply;
  const root = useRef<HTMLSpanElement>(null);
  const editing = draft !== null;
  // 고치는 동안에만: 칸 밖을 누르면 그 누름이 닿기 전에 적용한다.
  useEffect(() => {
    if (!editing) return undefined;
    const onDown = (event: PointerEvent) => {
      if (event.target instanceof Node && root.current?.contains(event.target)) return;
      applyNow.current();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [editing]);
  return (
    <span ref={root} className="office-deco-text" data-office-keys="">
      <input
        type="text" className="office-deco-input" aria-label={label} value={draft ?? value} maxLength={max} placeholder={placeholder}
        autoComplete="off" spellCheck={false}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={apply}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === 'Enter') { event.preventDefault(); apply(); settle(); }
          else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); pending.current = null; setDraft(null); settle(); }
        }}
      />
    </span>
  );
}

export interface DecoPickOption { value: string; name: string }

/** 닫힌 목록의 값을 그 자리에서 바꾸는 키(글자 하나를 치는 것도 그렇다 — 그 글자로 시작하는 줄로 간다). */
const LIST_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'Enter', ' '];

/**
 * 목록에서 하나 고르기(자리의 주인). 바깥의 DecoRow 가 이름을 보이고, 이름표(label)는 화면 읽기용이다.
 * 닫힌 목록에서 방향키나 글자를 누르면 본디 값이 한 줄씩 바로 바뀐다 — 지나가는 사람마다 자리의 주인이 바뀌고 그 사람이 앉던 자리가
 * 비워진다. 그래서 그 키들은 목록을 펼치기만 하고, 펼친 목록에서 고른 하나만 적용한다(onPick 은 한 번).
 */
export function DecoPick({ label, value, options, onPick }: {
  label: string; value: string; options: readonly DecoPickOption[]; onPick: (value: string) => void;
}) {
  const settle = useContext(OfficeSettleContext), keyed = useRef(false);
  return (
    <select
      className="office-deco-select" aria-label={label} value={value}
      onPointerDown={() => { keyed.current = false; }}
      onKeyDown={(event) => {
        keyed.current = true;
        if (event.ctrlKey || event.metaKey || event.altKey || (event.key.length > 1 && !LIST_KEYS.includes(event.key))) return;
        event.preventDefault();
        try { event.currentTarget.showPicker(); } catch { /* 펼칠 수 없으면 값을 그대로 둔다(마우스 · Alt+↓ 로 펼친다) */ }
      }}
      onChange={(event) => { onPick(event.currentTarget.value); if (!keyed.current) settle(); }}
    >
      {options.map((option) => <option key={option.value} value={option.value}>{option.name}</option>)}
    </select>
  );
}

/** 펼치는 줄들의 묶음(가구 고르기의 사무 · 휴게 · 탕비 …). */
export function DecoDrawers({ children }: { children: ReactNode }) {
  return <div className="office-deco-drawers">{children}</div>;
}

/**
 * 펼치는 줄 하나: 왼쪽에 이름, 오른쪽에 한마디(개수, 또는 강조할 말 — noteOn). 누르면 아래로 펼쳐진다. 열고 닫는 것은 쓰는 쪽이 쥔다
 * (한 번에 하나만 펼칠지도). id 는 펼쳐지는 것의 id 다(aria-controls) — 안에 넣는 것에 같은 id 를 단다.
 */
export function DecoDrawer({ id, title, note, noteOn = false, open, onToggle, children }: {
  id: string; title: string; note: ReactNode; noteOn?: boolean; open: boolean; onToggle: () => void; children: ReactNode;
}) {
  return (
    <div className="office-deco-drawer">
      <button type="button" className="office-deco-drawer-head" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <b>{title}</b>
        <span className={noteOn ? 'office-deco-drawer-on' : undefined}>{note}</span>
      </button>
      {open && children}
    </div>
  );
}

/**
 * 접는 묶음: 평소에는 한 줄(왼쪽에 이름, 오른쪽에 지금 고른 것의 견본과 이름), 누르면 아래로 펼쳐진다 — 옵션이 늘어도 패널이
 * 길어지지 않게. 열고 닫는 것은 쓰는 쪽이 쥔다(open · onToggle).
 */
export function DecoFold({ label, name, lead, open, onToggle, children }: {
  label: string; name: string; lead?: ReactNode; open: boolean; onToggle: (open: boolean) => void; children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="office-deco-fold">
      <div className="office-deco-opt">
        <span id={`${id}-label`}>{label}</span>
        <button type="button" className="office-deco-fold-toggle office-floor-toggle" aria-expanded={open} aria-controls={`${id}-body`} aria-labelledby={`${id}-label ${id}-name`} onClick={() => onToggle(!open)}>
          {lead}
          <b id={`${id}-name`}>{name}</b>
          <span>{open ? '접기' : '바꾸기'}</span>
        </button>
      </div>
      {open && <div id={`${id}-body`} className="office-deco-fold-body">{children}</div>}
    </div>
  );
}
