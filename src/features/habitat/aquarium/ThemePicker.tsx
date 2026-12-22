import { useLayoutEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import { paintBackdrop, deepDrifters } from './backdrops';
import { tankThemes, type TankTheme } from './themes';

// Draw small native-pixel samples of the same scenes. No extra WebGL renderers.
function Preview({theme}:{theme:TankTheme}) {
  const ref=useRef<HTMLCanvasElement>(null);
  useLayoutEffect(()=>{
    const c=ref.current?.getContext('2d',{alpha:false});
    if(!c) return;
    paintBackdrop(c,theme);
    if(theme==='abyss') deepDrifters(c,0);
  },[theme]);
  return <canvas ref={ref} width={220} height={102} aria-hidden="true" />;
}

interface Props {
  current:TankTheme;
  choose:(theme:TankTheme)=>void;
  close:()=>void;
}

export function ThemePicker({current,choose,close}:Props) {
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
    return ()=>dialog.close();
  },[]);
  return <dialog ref={ref} className="hab-theme-picker" aria-label="풍경 바꾸기"
    onCancel={ev=>{ev.preventDefault();close();}}
    onClick={ev=>{if(ev.target===ev.currentTarget) close();}}>
    <div>
      <header><strong>풍경 바꾸기</strong><button onClick={close}>닫기</button></header>
      <div className="hab-theme-options">
        {tankThemes.map(({id,label})=>
          <button key={id} data-theme-id={id} aria-pressed={current===id} onClick={()=>choose(id)}>
            <Preview theme={id}/>
            <span>{label}{current===id && <Check/>}</span>
          </button>)}
      </div>
      <p>내 화면에만 적용돼요. 동료가 보는 풍경은 그대로예요.</p>
    </div>
  </dialog>;
}
