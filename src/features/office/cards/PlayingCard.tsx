import './playing-card.css';
import { regicideJokers } from './cardCast';
import type {CardId} from './cardTypes';

const suits=['♥','♦','♣','♠'];
const labels=['하트','다이아','클럽','스페이드'];
const marks=[
  'M1 2h3v1h1V2h3v1h1v3H8v1H7v1H6v1H5v1H4V9H3V8H2V7H1V6H0V3h1z',
  'M4 0h1v1h1v1h1v2h1v1h1v1H8v1H7v2H6v1H5v1H4v-1H3V9H2V7H1V6H0V5h1V4h1V2h1V1h1z',
  'M3 1h3v1h1v2H6v1h2v1h1v2H8v1H6V8H5v2h1v1H3v-1h1V8H3v1H1V8H0V6h1V5h2V4H2V2h1z',
  'M4 0h1v1h1v1h1v1h1v1h1v3H8v1H6V7H5v3h1v1H3v-1h1V7H3v1H1V7H0V4h1V3h1V2h1V1h1z',
];
const ranks=['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
interface Props {
  card:number|null;
  theme:CardId;
  small?:boolean;
  title?:string;
  className?:string;
  selected?:boolean;
  disabled?:boolean;
  onClick?:()=>void;
}
function PixelMark({face,gang,suit,back}:{face:number;gang:boolean;suit:number;back:boolean}) {
  if(!back&&face<10)return <svg viewBox="0 0 9 11" fill="currentColor" shapeRendering="crispEdges"><path d={marks[suit]}/></svg>;
  return <svg viewBox="0 0 18 20" fill="currentColor" shapeRendering="crispEdges" aria-hidden>
    {back ? gang ? <>
      <path fill="none" stroke="currentColor" strokeWidth="2" d="M2 3h14v14H2z"/>
      <path d="M8 5h2v3h1V7h2v2h-2v2h2v2h-2v-1h-1v3H8v-3H7v1H5v-2h2V9H5V7h2v1h1z"/>
    </> : <path d="M1 5h2v2h2v2h1V7h1V5h1V2h2v3h1v2h1v2h1V7h2V5h2v4h-1v3h-1v2H3v-2H2V9H1zM3 16h12v2H3z"/> :
    <>
      <path d="M4 6h10v2h2v7h-2v2h-2v2H6v-2H4v-2H2V8h2z"/>
      <path fill="#f5cc98" d="M4 9h10v6h-2v2H6v-2H4z"/>
      <path fill="#312535" d={gang?'M3 9h12v5H3z':'M5 10h2v3H5zm6 0h2v3h-2z'}/>
      {gang&&<path fill="#fff6df" d="M5 10h2v2H5zm6 0h2v2h-2z"/>}
      <path fill="#ae6047" d="M8 14h2v1H8z"/>
      <path fill={face===13?'#9772d2':gang?'#b7814c':'#dda439'} d={face===10?'M2 8V5h2V3h8v1h2v2h3v2z':face===11?'M3 8V5h2V3h2v2h1V1h2v4h1V3h2v2h2v3z':'M2 2h2v2h2v2h1V4h1V1h2v3h1v2h1V4h2V2h2v6H2z'}/>
    </>}
  </svg>;
}
export function PlayingCard({card,theme,small,title,className='',selected,disabled,onClick}:Props){
  const back=card===null, value=card??0, joker=value===52||value===53;
  const face=joker?13:value===54?10:value%13, suit=Math.floor(value/13);
  const label=back?'뒷면':joker?regicideJokers[value-52]:value===54?'잭슨':labels[suit]+' '+ranks[face];
  const cls=['bs-pc', 'pc-'+theme,back?'pc-back':'pc-face',small?'pc-sm':'',suit<2?'pc-red':'',selected?'pc-chosen':'',joker?'pc-joker':'',className].join(' ');
  const symbol=<>{joker?'★':ranks[face]}<span>{joker?'광대':suits[suit]}</span></>;
  const body=<span className="pc-turn" key={value+'-'+back} aria-hidden="true">
    {!back&&<b>{symbol}</b>}
    <PixelMark face={face} gang={theme==='gang'} suit={suit} back={back}/>
    {!back&&<b>{symbol}</b>}
  </span>;
  // 누를 수 없는 카드도 끄지 않는다(aria-disabled) — 꺼진 단추는 포커스를 문서 바닥으로 떨어뜨린다. 누르면 아무 일도 없다.
  return onClick?<button type="button" className={cls} title={title||label} aria-label={title||label} aria-pressed={selected} aria-disabled={disabled||undefined}
    onClick={()=>{if(disabled)return;onClick()}}>{body}</button>:
    <span role="img" aria-label={title||label} className={cls} title={title||label}>{body}</span>;
}
