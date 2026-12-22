import type {CSSProperties} from 'react';

/** 거지갱스터 장면의 도트 그림: 금고 세 곳의 밤 풍경 · 금고 문 셋 · 돈가방 · 경찰차 · 경찰. */
type Dots = readonly (readonly [string,string])[];
/** 'x y w h' 를 이어 적은 네모들. */
const boxes=(...list:string[])=>list.map(one=>{const [x,y,w,h]=one.split(' ');return 'M'+x+' '+y+'h'+w+'v'+h+'h-'+w+'z'}).join('');
const Draw=({dots}:{dots:Dots})=><>{dots.map(([fill,d],i)=><path key={i} fill={fill} d={d}/>)}</>;
/** 창문 줄: 켜진 창은 자리로 정한다(그릴 때마다 같다). */
const panes=(x:number,y:number,cols:number,rows:number,gapX:number,gapY:number,lit:number,w=2,h=2)=>{
  const on:string[]=[];
  for (let r=0;r<rows;r++) for (let c=0;c<cols;c++) if (lit<2||(r*7+c*5+r*c)%lit===0) on.push((x+c*gapX)+' '+(y+r*gapY)+' '+w+' '+h);
  return boxes(...on);
};
/** 같은 네모를 여러 자리에. */
const row=(xs:readonly number[],y:number,w:number,h:number)=>boxes(...xs.map(x=>x+' '+y+' '+w+' '+h));
const every=(from:number,to:number,step:number)=>{const at:number[]=[];for (let x=from;x<to;x+=step) at.push(x);return at};

const W=300, H=200;
const star=(n:number,step:number)=>boxes(...Array.from({length:n},(_,i)=>((i*step*37+step*11)%W)+' '+((i*i*7+i*step*5)%92)+' 1 1'));
const sky:Dots=[
  ['#12173a','M0 0h300v46H0z'],['#181d47','M0 46h300v32H0z'],['#20244f','M0 78h300v26H0z'],['#2c2b5a','M0 104h300v22H0z'],['#3d3467','M0 126h300v74H0z'],
  ['#181d47',row(every(0,300,6),44,3,2)],['#20244f',row(every(3,300,6),76,3,2)],['#2c2b5a',row(every(0,300,6),102,3,2)],['#3d3467',row(every(3,300,6),124,3,2)],
  ['#7d85bd',star(34,3)],['#e9e7ff',star(13,8)],['#e9e7ff',boxes('61 27 3 1','62 26 1 3','214 44 3 1','215 43 1 3')],
  ['#f5e9b8','M252 20h9v1h3v2h2v2h1v9h-1v2h-2v2h-3v1h-9v-1h-3v-2h4v-1h3v-2h2v-3h1v-5h-1v-3h-2v-2h-3v-1h-4v-2h3z'],
];
/** 멀리 보이는 건물들(왼쪽 위 x · 윗변 y · 너비). */
const town=(list:readonly (readonly [number,number,number])[],ground:number):Dots=>[
  ['#23264c',boxes(...list.map(([x,y,w])=>x+' '+y+' '+w+' '+(ground-y)))],['#2f3361',boxes(...list.map(([x,y,w])=>x+' '+y+' '+w+' 1'),...list.map(([x,y])=>x+' '+y+' 1 '+(ground-y)))],
  ['#e8b862',list.map(([x,y,w],i)=>panes(x+3,y+5,Math.floor((w-4)/5),Math.max(1,Math.floor((ground-y-8)/6)),5,6,4+i%3)).join('')],
];
const trees=(xs:readonly number[],y:number):Dots=>[
  ['#1c3a3e',boxes(...xs.flatMap(x=>[(x+2)+' '+(y-14)+' 6 2',(x+1)+' '+(y-12)+' 8 3',x+' '+(y-9)+' 10 6']))],['#2f6157',boxes(...xs.flatMap(x=>[(x+2)+' '+(y-13)+' 3 2',(x+1)+' '+(y-10)+' 3 3',x+' '+(y-7)+' 2 2']))],['#3a2a33',row(xs.map(x=>x+4),y-3,2,3)],
];
const places:readonly Dots[]=[
  // 마포구: 강과 다리, 깃발 단 관공서
  [...town([[0,116,22],[20,104,18],[40,122,24],[62,110,16],[222,112,20],[240,98,18],[260,118,22],[280,106,20]],168),
    ['#6b678f',boxes('88 118 124 50')],['#8f8bb2',boxes('88 118 124 3','84 115 132 3')],['#524e78',boxes('88 166 124 2','92 140 116 1')],
    ['#7f7ba4',boxes('128 100 44 18')],['#a19dc4',boxes('126 98 48 3')],['#3b3760',boxes('144 104 12 10')],['#f3efff',boxes('145 105 10 8')],['#3b3760',boxes('149 106 1 4','149 109 4 1')],
    ['#393560',panes(95,125,3,1,10,1,1,7,10)+panes(176,125,3,1,10,1,1,7,10)+panes(95,146,3,1,10,1,1,7,10)+panes(176,146,3,1,10,1,1,7,10)],
    ['#ffd889',panes(96,126,3,1,10,1,1,5,8)+boxes('177 126 5 8','197 126 5 8','96 147 5 8','187 147 5 8')],['#fff0c2',panes(96,126,3,1,10,1,1,5,2)+boxes('177 126 5 2','197 126 5 2','96 147 5 2','187 147 5 2')],
    ['#8f8bb2',row([128,136,144,154,162,170],122,3,44)],['#b9b5d8',row([128,136,144,154,162,170],122,1,44)],['#241f40',boxes('147 142 7 24')],['#ffe9b0',boxes('150 144 1 22')],
    ['#b9b5d8',boxes('149 74 1 24')],['#e2565c',boxes('150 75 16 9')],['#ff8a80',boxes('150 75 16 2','150 77 6 2')],['#b53a48',boxes('162 80 4 4')],
    ...trees([66,74,216,226],168),
    ['#4a486f',boxes('0 168 300 6')],['#6a6892',boxes('0 168 300 1')],['#33325a',boxes('0 174 300 2')],['#3f3d66',row(every(14,300,46),174,8,16)],['#55537f',row(every(14,300,46),174,2,16)],
    ['#ffe9b0',row(every(36,300,46),158,2,2)],['#5a5885',row(every(36,300,46),160,1,8)],
    ['#1a2a55','M0 184h300v16H0z'],['#2f4a8a',boxes(...every(4,300,33).map((x,i)=>x+' '+(186+i%4*3)+' '+(9+i%3*6)+' 1'))],['#c9a45e',boxes(...every(20,300,46).map((x,i)=>x+' '+(188+i%3*3)+' 7 1'))]],
  // 그라니엘: 혼자 우뚝한 탑
  [...town([[0,142,20],[18,130,18],[38,148,22],[58,136,18],[78,150,22],[100,140,18],[184,146,18],[202,132,20],[222,150,20],[242,138,18],[260,146,20],[280,130,20]],186),
    ['#53659a','M134 186V96h1V70h2V50h2V36h3V26h2V18h2v-6h2v6h4v-6h2v6h2v8h2v10h3v14h2v20h2v26h1v90z'],['#7f95cb','M134 186V96h1V70h2V50h2V36h3V26h2V18h2v8h-1v10h-2v14h-2v20h-1v26h-1v90z'],['#3b4a7c','M158 36h2v14h2v20h2v26h1v90h-7z'],
    ['#6c80b8',row([143,149,155],52,1,134)],
    ['#ffd889',panes(145,40,3,3,4,5,2)+panes(141,56,5,3,4,5,3)+panes(140,72,6,5,4,5,3)+panes(138,98,6,16,4,5,4)],['#fff0c2',panes(145,45,3,2,4,10,3)+panes(142,102,5,7,4,10,5)],
    ['#ff6b63',boxes('146 10 2 2','154 10 2 2')],['#26305a',boxes('128 178 44 8')],['#ffe9b0',boxes('132 180 36 4')],['#26305a',row(every(136,168,6),180,1,4)],
    ...trees([112,120,174,182],186),
    ['#2a2950','M0 186h300v14H0z'],['#45437a',boxes('0 186 300 1')],['#5d5b92',row(every(6,300,24),193,12,1)],
    ['#ffe9b0',row([30,72,232,274],174,2,2)],['#5a5885',row([31,73,233,275],176,1,10)]],
  // 덕은동: 언덕 위의 큰 집과 긴 담
  [['#232650','M0 158h20v-5h22v-5h26v-6h30v-4h104v4h30v6h26v5h22v5h20v42H0z'],['#2f3668','M0 168h34v-5h36v-6h160v6h36v5h34v32H0z'],['#3a4478',boxes('0 168 34 1','34 163 36 1','70 157 160 1','230 163 36 1','266 168 34 1')],
    ['#5a486f',boxes('92 108 116 49')],['#4a3a60',boxes('92 150 116 7','92 128 116 2')],
    ['#7d6793','M84 108v-4h8v-3h8v-3h100v3h8v3h8v4z'],['#977fae',boxes('100 98 100 1','92 101 8 1','200 101 8 1')],['#6c5782',row(every(88,212,6),105,3,2)],
    ['#6c5782',boxes('130 84 40 14')],['#977fae',boxes('126 82 48 2','134 79 32 3')],['#ffe9b0',boxes('138 87 6 9','147 87 6 9','156 87 6 9')],['#5a486f',boxes('141 87 1 9','150 87 1 9','159 87 1 9')],
    ['#362a4c',panes(97,112,3,2,11,20,1,8,13)+panes(173,112,3,2,11,20,1,8,13)],['#ffd889',boxes('98 113 6 11','109 113 6 11','174 113 6 11','196 113 6 11','98 133 6 11','185 133 6 11','196 133 6 11')],['#fff0c2',boxes('98 113 6 3','109 113 6 3','174 113 6 3','196 113 6 3','98 133 6 3','185 133 6 3','196 133 6 3')],
    ['#a08cb8',row([130,138,146,152,160,168],108,3,49)],['#cbb6d8',row([130,138,146,152,160,168],108,1,49)],['#2b2142',boxes('144 134 13 23')],['#8f5527',boxes('145 135 11 22')],['#b77a3d',boxes('145 135 5 22')],['#ffd27a',boxes('149 146 1 2','151 146 1 2')],
    ...trees([70,80,212,222],158),
    ['#6a5a86',boxes('0 176 128 12','172 176 128 12')],['#8b79a8',boxes('0 174 128 2','172 174 128 2')],['#574873',row(every(6,126,14).concat(every(178,300,14)),178,1,10)],
    ['#a08cb8',boxes('126 166 9 22','165 166 9 22')],['#cbb6d8',boxes('125 164 11 2','164 164 11 2','126 166 2 22','165 166 2 22')],['#ffe9b0',boxes('129 159 3 5','168 159 3 5')],
    ['#17132a',row(every(137,165,3),170,1,18)],['#17132a',boxes('135 172 30 1','135 182 30 1')],['#ffd27a',boxes('148 176 4 3')],
    ['#2a2545','M0 188h300v12H0z'],['#494072',boxes('0 188 300 1')],['#5d5388',row(every(10,300,30),194,14,1)]],
];
export function PlaceArt({site}:{site:number}) {
  return <svg className="ga-place" viewBox={'0 0 '+W+' '+H} preserveAspectRatio="xMidYMax slice" aria-hidden shapeRendering="crispEdges"><Draw dots={sky}/><Draw dots={places[site]}/></svg>;
}

const gold:Dots=[
  ['#ffbe50','M14 32h12v8H14zM28 28h12v12H28zM42 34h9v6h-9zM18 26h8v5h-8zM42 28h7v5h-7z'],
  ['#fff3a6','M14 32h12v2H14zM28 28h12v2H28zM42 34h9v2h-9zM18 26h8v2h-8zM42 28h7v2h-7z'],
  ['#7ce8c4','M31 22h2v-2h3v2h2v3h-2v2h-3v-2h-2z'],['#fff','M33 21h2v2h-2z'],
];
const lamps=(count:number,x:number,y:number)=>Array.from({length:count},(_,i)=><rect key={i} className="gs-lamp" x={x+i*5} y={y} width={3} height={2} style={{'--i':i+1} as CSSProperties}/>);
/** 첫 금고: 다이얼 하나. 둘째: 두 짝 문과 손잡이, 자물쇠 둘. 셋째: 둥근 문과 큰 핸들, 자물쇠 셋. */
export function Vault({site}:{site:number}) {
  if (site===0) return <svg className="gs-vault" viewBox="0 0 64 56" aria-hidden shapeRendering="crispEdges">
    <path fill="#141327" d="M4 2h56v2h2v44h-2v2H50v4H40v-4H24v4H14v-4H4v-2H2V4h2z"/>
    <path fill="#6d6b88" d="M4 4h56v44H4z"/><path fill="#a9abb8" d="M4 4h56v2H6v42H4z"/>
    <path fill="#1b1528" d="M10 10h44v32H10z"/>
    <g className="gs-gold"><Draw dots={gold}/></g>
    <g className="gs-door">
      <path fill="#30304a" d="M9 9h46v34H9z"/><path fill="#565877" d="M10 10h44v32H10z"/><path fill="#74779a" d="M10 10h44v2H12v30h-2z"/>
      <path fill="#30304a" d="M48 16h3v6h-3zM48 30h3v6h-3z"/>
      <g className="gs-dial">
        <path fill="#17162a" d="M26 17h12v2h3v3h2v8h-2v3h-3v2H26v-2h-3v-3h-2v-8h2v-3h3z"/>
        <path fill="#f4b75e" d="M27 19h10v2h3v3h1v4h-1v3h-3v2H27v-2h-3v-3h-1v-4h1v-3h3z"/>
        <path fill="#fff8ce" d="M27 19h10v2H27zM31 21h2v5h-2z"/><path fill="#8f5527" d="M30 25h4v3h-4z"/>
      </g>
    </g>
  </svg>;
  if (site===1) return <svg className="gs-vault" viewBox="0 0 84 66" aria-hidden shapeRendering="crispEdges">
    <path fill="#10142c" d="M3 1h78v2h2v58h-2v3H3v-3H1V3h2z"/><path fill="#56679b" d="M3 3h78v58H3z"/><path fill="#8ea2d6" d="M3 3h78v2H5v56H3z"/>
    <path fill="#c3cff0" d={boxes('9 5 3 2','25 5 3 2','56 5 3 2','72 5 3 2','9 57 3 2','25 57 3 2','56 57 3 2','72 57 3 2')}/>
    <path fill="#161226" d="M8 9h68v46H8z"/>
    <g className="gs-gold"><g transform="translate(-1 14)"><Draw dots={gold}/></g><g transform="translate(20 14)"><Draw dots={gold}/></g></g>
    <g className="gs-door"><path fill="#232c50" d="M7 8h35v48H7z"/><path fill="#4c5b8f" d="M8 9h34v46H8z"/><path fill="#6f82bb" d="M8 9h34v2H10v44H8z"/>
      <path fill="#33406d" d={boxes('13 15 14 14','13 35 14 14')}/><path fill="#5d6fa8" d={boxes('15 17 10 10','15 37 10 10')}/></g>
    <g className="gs-door gs-door-r"><path fill="#232c50" d="M42 8h35v48H42z"/><path fill="#4c5b8f" d="M42 9h34v46H42z"/><path fill="#6f82bb" d="M42 9h34v2H42z"/>
      <path fill="#33406d" d={boxes('57 15 14 14','57 35 14 14')}/><path fill="#5d6fa8" d={boxes('59 17 10 10','59 37 10 10')}/></g>
    <g className="gs-hub"><g className="gs-dial">
      <path fill="#0f1228" d="M37 20h10v2h4v3h3v4h2v6h-2v4h-3v3h-4v2H37v-2h-4v-3h-3v-4h-2v-6h2v-4h3v-3h4z"/>
      <path fill="#dfe6fb" d="M38 22h8v2h4v3h3v3h1v4h-1v3h-3v3h-4v2h-8v-2h-4v-3h-3v-3h-1v-4h1v-3h3v-3h4z"/>
      <path fill="#33406d" d={boxes('35 25 6 6','43 25 6 6','35 33 6 6','43 33 6 6')}/><path fill="#ffcf70" d="M39 29h6v6h-6z"/>
    </g>{lamps(2,38,50)}</g>
  </svg>;
  return <svg className="gs-vault" viewBox="0 0 104 84" aria-hidden shapeRendering="crispEdges">
    <path fill="#150f22" d="M2 2h100v80H2z"/><path fill="#5b4a6b" d="M4 4h96v76H4z"/><path fill="#7d6a8f" d="M4 4h96v2H6v74H4z"/>
    <path fill="#43354f" d={boxes('4 22 14 2','4 42 12 2','4 62 14 2','86 22 14 2','88 42 12 2','86 62 14 2')}/>
    <path fill="#0f0a18" d="M36 8h32v3h9v5h6v6h5v9h3v22h-3v9h-5v6h-6v5h-9v3H36v-3h-9v-5h-6v-6h-5v-9h-3V31h3v-9h5v-6h6v-5h9z"/>
    <g className="gs-gold"><g transform="translate(10 20)"><Draw dots={gold}/></g><g transform="translate(20 8)"><Draw dots={gold}/></g><g transform="translate(30 22)"><Draw dots={gold}/></g></g>
    <g className="gs-door">
      <path fill="#2c2440" d="M37 9h30v3h9v5h6v6h5v9h3v20h-3v9h-5v6h-6v5h-9v3H37v-3h-9v-5h-6v-6h-5v-9h-3V32h3v-9h5v-6h6v-5h9z"/>
      <path fill="#a89bb8" d="M38 12h28v3h8v5h6v6h5v8h2v16h-2v8h-5v6h-6v5h-8v3H38v-3h-8v-5h-6v-6h-5v-8h-2V34h2v-8h5v-6h6v-5h8z"/>
      <path fill="#d9cfe4" d="M38 12h28v2H38zM30 15h8v2h-8zM24 20h6v2h-6zM19 26h5v2h-5zM17 34h2v14h-2z"/>
      <path fill="#6f6183" d="M40 20h24v3h7v7h4v24h-4v7h-7v3H40v-3h-7v-7h-4V30h4v-7h7z"/>
      <path fill="#f4b75e" d={boxes('50 14 4 4','50 66 4 4','21 40 4 4','79 40 4 4','31 21 4 4','69 21 4 4','31 59 4 4','69 59 4 4')}/>
      <g className="gs-dial">
        <path fill="#1c1528" d="M49 22h6v13h13v6H55v14h-6V41H36v-6h13z" transform="translate(0 3.5)"/>
        <path fill="#ffd27a" d="M50 24h4v13h13v4H54v13h-4V41H37v-4h13z" transform="translate(0 2.5)"/>
        <path fill="#e2565c" d={boxes('49 24 6 4','49 55 6 4','35 38 4 6','65 38 4 6')}/>
        <path fill="#1c1528" d="M46 36h12v12H46z"/><path fill="#fff1c0" d="M48 38h8v8h-8z"/><path fill="#c98a3d" d="M50 40h4v4h-4z"/>
      </g>
    </g>
    <g className="gs-hub">{lamps(3,46,75)}</g>
  </svg>;
}

export const MoneyBag=()=><svg className="ga-bag" viewBox="0 0 14 15" aria-hidden shapeRendering="crispEdges">
  <path fill="#3b2a1c" d="M4 0h6v3h2v2h1v2h1v6h-1v2H1v-2H0V7h1V5h1V3h2z"/><path fill="#c08a4c" d="M5 1h4v2H5zM3 4h8v1h1v2h1v5h-1v2H2v-2H1V7h1V5h1z"/>
  <path fill="#e3b571" d="M3 5h3v2H4v4H2V7h1z"/><path fill="#5a3d22" d="M4 3h6v1H4z"/><path fill="#fff0a0" d="M7 6h1v1h2v1H7v1h2v1h1v1H8v1H7v-1H5v-1h3v-1H6V9H5V8h1V7h1z"/>
</svg>;

/** 불빛 둘은 번갈아 켜진다(gang-finale.css). */
export const PoliceCar=()=><svg className="ga-car" viewBox="0 0 64 34" aria-hidden shapeRendering="crispEdges">
  <path fill="#e8413f" className="ga-red" d="M24 1h8v4h-8z"/><path fill="#3f7bff" className="ga-blue" d="M32 1h8v4h-8z"/>
  <path fill="#11162c" d="M16 5h28v2h4v3h4v4h9v3h2v11h-2v2H2v-2H1V17h2v-3h7v-4h3V7h3z"/>
  <path fill="#f1f4fb" d="M3 17h58v5H3z"/><path fill="#27417f" d="M3 22h58v6H3z"/><path fill="#3a5aa8" d="M3 22h58v2H3z"/>
  <path fill="#f1f4fb" d="M16 7h28v1h4v3h3v3H12v-3h3V8h1z"/><path fill="#8fd0ee" d="M17 8h12v6H14v-3h2V9h1zM32 8h11v1h3v2h3v3H32z"/><path fill="#d8f3ff" d="M18 9h5v1h-5zM33 9h5v1h-5z"/>
  <path fill="#ffe9a0" d="M59 18h3v3h-3z"/><path fill="#ff6b63" d="M2 18h3v3H2z"/>
  <path fill="#0b0e1c" d="M10 24h10v2h1v6h-1v2H10v-2H9v-6h1zM44 24h10v2h1v6h-1v2H44v-2h-1v-6h1z"/><path fill="#9aa3b8" d="M13 27h4v4h-4zM47 27h4v4h-4z"/>
</svg>;

export const Officer=()=><svg className="ga-officer" viewBox="0 0 16 24" aria-hidden shapeRendering="crispEdges">
  <path fill="#141a30" d="M4 0h8v1h2v4h1v2h-1v4h-1v1h1v6h-1v5H3v-5H2v-6h1v-1H2V7H1V5h1V1h2z"/>
  <path fill="#2f4d97" d="M4 1h8v2h1v2H3V3h1zM3 13h10v5H3z"/><path fill="#ffd25e" d="M7 2h2v2H7zM5 14h2v2H5z"/><path fill="#0d1224" d="M2 5h12v1H2z"/>
  <path fill="#f3c9a0" d="M3 7h10v4H3z"/><path fill="#231a24" d="M5 7h1v2H5zM10 7h1v2h-1z"/><path fill="#1c2446" d="M4 18h3v5H4zM9 18h3v5H9z"/>
</svg>;
