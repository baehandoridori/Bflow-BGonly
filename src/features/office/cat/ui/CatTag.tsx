/**
 * 고양이 머리 위에 뜨는 이름표. 고양이에 마우스를 올리면 부르는 쪽이 띄우고, 누르면 수첩이 열린다.
 *
 * 자리는 부르는 쪽이 ref 의 style.transform 을 translate(x, y) 로 적어 옮긴다: 그 점에 이름표의 가운데 아래가 온다(절반만큼 당기는 것은
 * office-cat.css 의 몫이라 translate(-50%, -100%) 를 또 붙이지 않는다). 숨길 때는 ref 의 hidden 을 켜거나 그리지 않는다.
 */
import { forwardRef, useEffect, useRef } from 'react';
import './office-cat.css';

export interface CatTagProps {
  name: string;
  /** 짧은 도움말 한 줄(예: "누르면 쓰다듬기 · 꾹 누르면 안기"). 없으면 이름만. */
  hint?: string;
  onOpen(): void;
  /** 마우스가 이름표 위에 있는지. 고양이에서 이름표로 옮겨 가는 동안 사라지지 않게 하는 데 쓴다. */
  onHover(over: boolean): void;
}

export const CatTag = forwardRef<HTMLButtonElement, CatTagProps>(function CatTag({ name, hint, onOpen, onHover }, ref) {
  const over = useRef(false), tell = useRef(onHover);
  tell.current = onHover;
  const hover = (next: boolean) => { over.current = next; onHover(next); };
  // 마우스가 위에 있는 채로 사라지면 떠났다는 신호가 오지 않는다(눌러서 수첩이 열릴 때 등): 대신 알린다.
  useEffect(() => () => { if (over.current) tell.current(false); }, []);
  return (
    // 누르는 순간 포커스가 이름표로 옮겨 가지 않게 한다(키는 계속 무대가 받고, 수첩을 닫으면 포커스가 무대로 돌아간다).
    <button ref={ref} type="button" className="office-cat-tag" aria-label={`${name} 수첩 열기`} onMouseDown={(event) => event.preventDefault()}
      onPointerEnter={() => hover(true)} onPointerLeave={() => hover(false)} onClick={onOpen}>
      <span><b>{name}</b>{hint && <small>{hint}</small>}</span>
    </button>
  );
});
