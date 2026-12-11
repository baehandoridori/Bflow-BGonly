/**
 * 꾸미기 패널의 작은 부품 — 색 견본 줄, 아무 색이나 고르는 칸, 그리고 견본 묶음 안에서 방향키로 옮겨 다니는 규칙.
 * 가구 색(OfficeDecoPanel) · 방의 색과 바닥 무늬(OfficeFloorSection)가 같이 쓴다. 색은 토큰만(office.css), 견본의 바탕만 그 색 그대로다.
 *
 * 포커스의 규칙(시점 패널과 같다 — OfficeViewPanel): 마우스로 고르면 포커스를 사무실 무대에 돌려준다. 고른 뒤 바로 방향키로 걷고
 * R · Delete · Ctrl+Z 를 쓸 수 있게(색 고르는 칸은 input 이라, 포커스가 남아 있으면 무대가 키를 하나도 받지 않는다).
 * 키보드로 고르는 동안에는 포커스를 그대로 둔다 — 견본 사이를 방향키로 옮겨 다닌다.
 */
import { createContext, useContext, useEffect, useRef } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from 'react';

/** 마우스로 고른 뒤 포커스를 돌려줄 곳(사무실 무대). 꾸미기 패널이 받아서 내려 준다. */
export const OfficeSettleContext = createContext<() => void>(() => {});

/** 마우스로 누른 것이면(키보드의 Enter · Space 는 detail 이 0 이다) 포커스를 무대에 돌려준다. */
export function useOfficeSettle(): (event: Pick<ReactMouseEvent, 'detail'>) => void {
  const settle = useContext(OfficeSettleContext);
  return (event) => { if (event.detail > 0) settle(); };
}

/**
 * 견본 묶음의 키: 방향키 · Home · End 로 묶음 안의 단추 사이를 옮겨 다닌다(cols 가 있으면 위 · 아래는 한 줄씩). 고르기는 단추가
 * 스스로 한다(Enter · Space). 옮긴 키는 여기서 끝낸다 — 사무실 무대가 같은 방향키로 캐릭터를 걷게 하지 않게.
 * 그 밖의 키(R · Delete · Ctrl+Z · Esc)는 건드리지 않아 무대의 꾸미기 키가 그대로 먹는다.
 */
export function officeRoveKeys(event: ReactKeyboardEvent<HTMLElement>, cols = 0): void {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowDown' ? cols || 1 : event.key === 'ArrowUp' ? -(cols || 1) : 0;
  if (!step && event.key !== 'Home' && event.key !== 'End') return;
  const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button'));
  const at = items.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : at + step;
  event.preventDefault();
  event.stopPropagation();
  if (next >= 0 && next < items.length) items[next].focus();
}

/**
 * 아무 색이나 고르는 칸. 색 고르기 창에서 끄는 동안(input)은 바로바로 보여 주고, 창을 닫았을 때(change) 한 번 저장한다.
 * React 의 onChange 는 끄는 동안에도 불리므로, 닫힘은 브라우저의 change 사건을 직접 듣는다.
 * 마우스로 연 창이 닫히면 포커스를 무대에 돌려준다(위의 규칙).
 *
 * change 를 믿고 끝내지 않는다(앱의 엔진에서 진짜 창으로 잰 것): 창을 연 채 무대를 누르면 그 누름이 먼저 닿고 change 는 10ms 쯤
 * 뒤에 온다 — 그사이 고른 가구가 바뀌면 이 칸은 다른 가구의 색으로 채워져 있거나 사라졌다. 창에서 Esc 를 누르면 처음 색이 input 으로
 * 한 번 더 올 뿐 change 는 없다. 두 경우 모두 OfficeDecoStore 가 스스로 끝낸다(끄던 것이 패널에서 사라질 때 · 처음 색이 다시 올 때).
 */
export function ColorPick({ label, value, onLive, onDone }: { label: string; value: string; onLive: (hex: string) => void; onDone: (hex: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const settleNow = useContext(OfficeSettleContext);
  const settle = useRef(settleNow);
  settle.current = settleNow;
  const byMouse = useRef(false);
  useEffect(() => {
    const input = ref.current;
    if (!input) return undefined;
    const onChange = () => {
      done.current(input.value);
      if (byMouse.current) { byMouse.current = false; settle.current(); }
    };
    input.addEventListener('change', onChange);
    return () => input.removeEventListener('change', onChange);
  }, []);
  return (
    <input
      ref={ref} type="color" className="office-deco-pick" value={value} aria-label={label} title={label}
      onPointerDown={() => { byMouse.current = true; }} onKeyDown={() => { byMouse.current = false; }}
      onChange={(event) => onLive(event.currentTarget.value)}
    />
  );
}

/**
 * 몇 가지 가운데 하나를 고르는 한 줄(이름표 + 단추들 — 비침 · 블라인드 · 문짝 · 창의 모양). 방향키로 옮겨 다니고,
 * 마우스로 고르면 포커스를 무대에 돌려준다(위의 규칙). hint 는 묶음의 읽어 주는 이름(없으면 label).
 */
export function Choices<T extends string | number>({ label, hint, items, value, name, onPick }: {
  label: string; hint?: string; items: readonly T[]; value: T; name: (item: T) => string; onPick: (item: T) => void;
}) {
  const settle = useOfficeSettle();
  return (
    <div className="office-deco-opt">
      <span>{label}</span>
      <div className="office-deco-row" role="group" aria-label={hint ?? label} onKeyDown={(event) => officeRoveKeys(event)}>
        {items.map((item) => (
          <button key={String(item)} type="button" className="office-deco-btn" aria-pressed={value === item} onClick={(event) => { onPick(item); settle(event); }}>{name(item)}</button>
        ))}
      </div>
    </div>
  );
}

/** 색 견본 한 줄(wrap 이면 여러 줄로 접힌다). 누르면 그 색. 방향키로 옮겨 다닌다. */
export function Swatches({ label, colors, value, onPick, wrap = false }: { label: string; colors: readonly string[]; value: string | null; onPick: (hex: string) => void; wrap?: boolean }) {
  const settle = useOfficeSettle();
  return (
    <div className={wrap ? 'office-deco-row office-deco-swatches' : 'office-deco-row'} role="group" aria-label={label} onKeyDown={(event) => officeRoveKeys(event)}>
      {colors.map((hex, index) => (
        <button
          key={hex} type="button" className="office-deco-sw" style={{ background: hex }} aria-label={`${label} ${index + 1}`} title={hex} aria-pressed={value === hex}
          onClick={(event) => { onPick(hex); settle(event); }}
        />
      ))}
    </div>
  );
}
