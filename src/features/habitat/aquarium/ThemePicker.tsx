import { useLayoutEffect, useRef } from 'react';
import { Check, X } from 'lucide-react';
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
  return <dialog ref={ref} className="hab-theme-picker" aria-label="수조 배경"
    onCancel={ev=>{ev.preventDefault();close();}}
    onClick={ev=>{if(ev.target===ev.currentTarget) close();}}>
    <div>
      <header><strong>수조 배경</strong><button aria-label="배경 닫기" onClick={close}><X/></button></header>
      <div className="hab-theme-options">
        {tankThemes.map(({id,label})=>
          <button key={id} data-theme-id={id} aria-pressed={current===id} onClick={()=>choose(id)}>
            <Preview theme={id}/>
            <span>{label}{current===id && <Check/>}</span>
          </button>)}
      </div>
      <p>이 기기에서 내 화면에만 적용돼요.</p>
    </div>
  </dialog>;
}
