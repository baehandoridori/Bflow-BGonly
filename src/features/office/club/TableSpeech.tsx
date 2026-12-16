import {paintSpeechCloud} from '../render/speechCloud';
import {useLayoutEffect,useRef,type RefObject} from 'react';
import type {TableLine} from './lastTableSpeech';
import type {ClubRoom} from './rooms';
import type {createTable} from './TableView';
import {speechPlacement,type TableFace} from './speechPlacement';
import './table-speech.css';

type Props = {
  room:ClubRoom;
  speech:TableLine;
  view?:RefObject<ReturnType<typeof createTable>|null>;
  seats?:RefObject<HTMLDivElement|null>;
};

export function TableSpeech({room,speech,view,seats}:Props){
  const ref=useRef<HTMLDivElement>(null);
  const seat=room.players.findIndex(p=>p.id===speech.userId);
  const player=room.players[seat]??room.spectators.find(p=>p.id===speech.userId);

  useLayoutEffect(()=>{
    const bubble=ref.current, stage=bubble?.parentElement;
    if(!stage||!bubble)return;
    const paint=()=>{
      const rows=Array.from(bubble.querySelectorAll('div'),row=>({w:row.offsetWidth,h:row.offsetHeight}));
      const tail=seat<0?'none':bubble.dataset.tail==='right'?'right':'left';
      paintSpeechCloud(bubble.querySelector('i')!,bubble.querySelector('strong')!,rows,tail,seat<0);
    };
    const size=new ResizeObserver(paint);
    size.observe(bubble);paint();
    if(seat<0)return ()=>size.disconnect();
    const place=(face:TableFace)=>{
      const box=stage.getBoundingClientRect();
      const bar=stage.querySelector('.bt-tools')?.getBoundingClientRect();
      const horizontal=bar&&bar.width>bar.height;
      const top=horizontal?bar.bottom-box.top+8:8;
      const right=bar&&!horizontal&&face.y<bar.bottom-box.top+bubble.offsetHeight/2?box.right-bar.left+8:8;
      const {x,y,tail}=speechPlacement(box,{width:bubble.offsetWidth,height:bubble.offsetHeight},
        {...face,x:face.x-box.left,y:face.y-box.top},top,right);
      if(bubble.dataset.tail!==tail){bubble.dataset.tail=tail;paint()}
      bubble.style.transform='translate('+x+'px,'+y+'px)';
    };
    let frame=0, stop:(()=>void)|undefined;
    if(view){
      // 같은 프레임에 판을 처음 연 경우에도 Three.js 초기화 후 연결한다.
      frame=requestAnimationFrame(()=>{stop=view.current?.watchFace(seat,place)});
    }else{
      const portrait=seats?.current?.children[seat]?.querySelector('canvas');
      if(!portrait)return ()=>size.disconnect();
      const update=()=>{
        const box=portrait.getBoundingClientRect();
        place({x:box.left+box.width/2,y:box.top+box.height*.35,half:box.width*.43});
      };
      const observer=new ResizeObserver(update);
      observer.observe(stage);observer.observe(portrait);
      update();
      stop=()=>observer.disconnect();
    }
    return ()=>{size.disconnect();cancelAnimationFrame(frame);stop?.()};
  },[seat,view,seats,speech.clientId,speech.stack?.length,room.id]);

  if(!player)return null;
  return <div key={speech.clientId} ref={ref} className={'bt-speech'+(seat<0?' is-watching':'')}>
    <i aria-hidden="true"/>
    <strong>{seat<0?'관전 · ':''}{player.name}</strong>
    {[...(speech.stack??[]),speech].map(line=><div key={line.clientId}>{line.body}</div>)}
  </div>;
}
