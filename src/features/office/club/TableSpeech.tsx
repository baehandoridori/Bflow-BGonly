import {useEffect,useRef,type RefObject} from 'react';
import type {OfficeChatEntry} from '../domain/officeChat';
import type {ClubRoom} from './rooms';
import type {createTable} from './TableView';
import {speechPlacement,type TableFace} from './speechPlacement';
import './table-speech.css';

type Props = {
  room:ClubRoom;
  speech:OfficeChatEntry;
  view?:RefObject<ReturnType<typeof createTable>|null>;
  seats?:RefObject<HTMLDivElement|null>;
};

export function TableSpeech({room,speech,view,seats}:Props){
  const ref=useRef<HTMLDivElement>(null);
  const seat=room.players.findIndex(p=>p.id===speech.userId);
  const player=room.players[seat]??room.spectators.find(p=>p.id===speech.userId);

  useEffect(()=>{
    const bubble=ref.current, stage=bubble?.parentElement;
    if(!stage||!bubble||seat<0)return;
    const place=(face:TableFace)=>{
      const box=stage.getBoundingClientRect();
      const bar=stage.querySelector('.bt-tools')?.getBoundingClientRect();
      const horizontal=bar&&bar.width>bar.height;
      const top=horizontal?bar.bottom-box.top+8:8;
      const right=bar&&!horizontal&&face.y<bar.bottom-box.top+bubble.offsetHeight/2?box.right-bar.left+8:8;
      const {x,y,tail}=speechPlacement(box,{width:bubble.offsetWidth,height:bubble.offsetHeight},
        {...face,x:face.x-box.left,y:face.y-box.top},top,right);
      bubble.dataset.tail=tail;
      bubble.style.transform='translate('+x+'px,'+y+'px)';
    };
    let frame=0, stop:(()=>void)|undefined;
    if(view){
      // 같은 프레임에 판을 처음 연 경우에도 Three.js 초기화 후 연결한다.
      frame=requestAnimationFrame(()=>{stop=view.current?.watchFace(seat,place)});
    }else{
      const portrait=seats?.current?.children[seat]?.querySelector('canvas');
      if(!portrait)return;
      const update=()=>{
        const box=portrait.getBoundingClientRect();
        place({x:box.left+box.width/2,y:box.top+box.height*.35,half:box.width*.43});
      };
      const observer=new ResizeObserver(update);
      observer.observe(stage);observer.observe(portrait);
      update();
      stop=()=>observer.disconnect();
    }
    return ()=>{cancelAnimationFrame(frame);stop?.()};
  },[seat,view,seats,speech.clientId,room.id]);

  if(!player)return null;
  return <div key={speech.clientId} ref={ref} className={'bt-speech'+(seat<0?' is-watching':'')}>
    <div><strong>{seat<0?'관전 · ':''}{player.name}</strong>{speech.body}</div>
  </div>;
}
