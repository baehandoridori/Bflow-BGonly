import { dot, snap, type Brush } from './bed.ts';
import { paintRuins, seeded } from './reef.ts';
import type { TankTheme } from './themes.ts';

type Rand = () => number;
type Ramp = readonly string[];

function water(c:Brush, palette:Ramp, r:Rand) {
  const {width:w,height:h}=c.canvas;
  for (let y=0; y<h; y++) {
    const d=Math.min(palette.length-1.001,(palette.length-1)*y/(h*.82));
    const band=Math.floor(d);
    c.globalAlpha=1;
    dot(c,palette[band],0,y,w);
    c.globalAlpha=snap((d-band)*13)/13;
    dot(c,palette[band+1],0,y,w);
  }
  c.globalAlpha=1;
  for (let i=0; i<w*.36; i++) {
    dot(c,i%3?'#d4fff230':'#2f538a35',r()*w,h*.15*r()**2,2+snap(r()*12));
  }
}

// Wide, shallow corals. Each crown has a pale rim, a notched silhouette and
// a branching underside. Shrink the ridges into the blue haze across the pass.
function tableCoral(c:Brush,x:number,y:number,radius:number,p:Ramp,r:Rand) {
  const stem=snap(radius*.78);
  for(let i=0;i<stem;i++){
    const half=1+snap(radius*.52*(i/stem)**3);
    dot(c,p[0],x-half,y-i,half*2+1);
    if (i>1) dot(c,p[1],x-half,y-i,half);
  }
  for(let i=-radius;i<=radius;i++) {
    const u=i/radius, arc=Math.sqrt(1-u*u);
    const top=y-stem-snap(radius*.19*arc+1.1*r());
    dot(c,p[0],x+i,top,1,2+snap(arc*radius*.28));
    dot(c,p[1],x+i,top,1,1+snap(arc*radius*.19));
    if(r()>.2) dot(c,p[2],x+i,top,1,1+snap(r()*arc));
    if(r()<.18) dot(c,p[2],x+i,top-1);
  }
}

function antlers(c:Brush,x:number,y:number,size:number,p:Ramp,r:Rand) {
  for(let j=-3;j<=3;j++) {
    let a=x,b=y;
    const len=snap(size*(.75+.39*r()));
    for(let i=0;i<len;i++) {
      a+=Math.sin(j*.44*(1-i/len)+.25*Math.cos(i*.9+j));
      b-=.98-.1*Math.abs(j);
      dot(c,p[0],a-1,b,3,2);
      dot(c,p[1],a,b,1,2);
      if(i===snap(len*.56)||i===snap(len*.78)) {
        const dir=r()>.5?1:-1;
        for(let k=1;k<=5;k++) dot(c,k===5?p[2]:p[1],a+dir*Math.min(3,k),b-k,2,2);
      }
    }
    dot(c,p[2],a-1,b-1,3,2);
  }
}

function lagoon(c:Brush,r:Rand) {
  const {width:w,height:h}=c.canvas;
  water(c,['#81ddd1','#37b8c6','#168ba6','#13739b','#2f5680'],r);
  const rock=[
    ['#2b879d','#35959e','#55b3b6'], ['#206186','#2d7991','#469fa7'],
    ['#1d426c','#275975','#38869a'], ['#162f56','#164865','#276974'],
  ];
  const coral=[
    ['#2b6382','#467a99','#73aec4'], ['#39426f','#9b6089','#e6959a'],
    ['#25496b','#279890','#81cfa6'], ['#49406c','#b77375','#f4c689'],
  ];
  const extent=Math.min(h,w*.6);
  for(let layer=0;layer<4;layer++){
    const p=rock[layer];
    let next=1;
    for(let x=0;x<w;x++) {
      const u=x/w, edge=Math.abs(u-.51)*2;
      // The two banks recede at different rates, leaving open water between them.
      const height=.56+.10*layer-(.29+.013*layer)*edge**1.6;
      const y=snap(h*(height+.032*Math.sin(16*u+layer*1.7)+.018*Math.cos(37*u+layer))+
        1.3*Math.sin(x*.36)+1.1*Math.sin(x*.12+layer)+r()*1.8);
      dot(c,p[0],x,y,1,h-y);
      dot(c,p[1],x,y,1,2+snap(3*r()+Math.abs(Math.sin(x*.15))*4));
      if(r()<.74) dot(c,p[2],x,y,1,1+snap(1.5*r()));
      if(r()<.24) dot(c,p[1],x,y+10+snap(r()*8),1+snap(r()*3));
      if(x===next){
        const span=3+snap((.012+.041*edge+.01*layer)*extent*(.5+.65*r()));
        const hue=layer<2?p:coral[Math.floor(r()*coral.length)];
        const offset=x-snap(span*.67);
        if (r()>.48) antlers(c,offset,y+1,span*1.05,hue,r);
        else {
          tableCoral(c,offset,y+1,span,hue,r);
          if(span>8) tableCoral(c,offset+span*.62,y+2,snap(span*.53),hue,r);
        }
        next+=span+snap(4+span*r()*1.6);
      }
    }
  }
  // A pair of near shelves frames the sand and leaves the shoal in open water.
  const rose=['#593864','#bf617e','#ffa58a'];
  const lemon=['#78468a','#da7b76','#ffd990'];
  const mint=['#215976','#20a291','#bcf2bc'];
  const size=Math.max(6,snap(extent*.114));
  const shelf=(u:number)=>snap(h*(.60+.22*(u/.359)**4));
  tableCoral(c,w*.255,shelf(.255)+2,size,rose,r);
  tableCoral(c,w*.285,shelf(.285)+2,snap(size*.67),lemon,r);
  tableCoral(c,w*.232,shelf(.232)+3,snap(size*.82),rose,r);
  antlers(c,w*.317,shelf(.317)+2,size*.72,mint,r);
  tableCoral(c,w*.72,shelf(.28)+2,snap(size*.68),mint,r);
  antlers(c,w*.759,shelf(.241)+2,size*1.22,rose,r);
  antlers(c,w*.787,shelf(.213)+2,size*.72,lemon,r);
  for(const side of [0,1]){
    const p=rock[3];
    for(let i=0;i<w*.367;i++) {
      const x=side?w-i-1:i;
      const y=shelf(i/w)+snap(1.2*Math.sin(i*.26)+r()*2);
      dot(c,p[0],x,y,1,h-y);
      dot(c,p[1],x,y,1,5+snap(6*r()+Math.sin(i*.23)*4));
      if(r()>.29)dot(c,p[2],x,y-1,1,1+snap(2*r()));
      if(r()>.6)dot(c,p[1],x,y+9+r()*14,1+snap(r()*3),1+snap(r()*2));
    }
  }
}

// Giant kelp grows toward the surface in a shared current. Each stem has
// staggered floating leaves, a dark underside and a narrow, sunlit spine.
function frond(c:Brush,x:number,y:number,h:number,phase:number,p:Ramp,r:Rand) {
  const gap=Math.max(4,snap(h*.057));
  for(let i=0;i<h;i++) {
    const t=i/h;
    const a=x+Math.sin(phase+5*t)*h*.058+Math.sin(phase*2+14*t)*2;
    const b=y-i;
    dot(c,p[0],a-1,b,3,2);
    dot(c,p[1],a,b);
    if(i%gap!==0)continue;
    const dir=(i/gap)%2 ? 1 : -1;
    const len=snap(gap*(1.7+.7*r())*(1-.5*t**4));
    for(let j=0;j<len;j++) {
      const v=j/len;
      const ax=a+dir*(j*.65+Math.sin(v*5)*len*.085);
      const by=b-j*(.74-.31*Math.sin(v*3));
      const size=snap(len*.14*Math.sin(v*Math.PI));
      dot(c,p[0],ax-size,by,2*size+2,2);
      dot(c,p[1],ax-size,by,2*size+1);
      if(j>len*.24) dot(c,p[2],ax-dir*size,by);
    }
    if(r()<.55)dot(c,p[2],a+dir*2,b-1,2,2);
  }
}
function forest(c:Brush,r:Rand) {
  const {width:w,height:h}=c.canvas;
  water(c,['#b8dd99','#60b48d','#299a91','#17637a','#133659'],r);
  const tones=[
    ['#348b86','#469d8b','#5cad92'], ['#176c69','#278174','#43977f'],
    ['#11455b','#1a6862','#349975'], ['#10364c','#19575a','#35946e'],
  ];
  for(let i=0;i<4;i++){
    const p=tones[i],count=Math.max(4,snap(w/(17+5*i)));
    for(let n=0;n<count;n++){
      const u=(n+r())/count, edge=Math.abs(u-.5)*2;
      const length=Math.min(.815,.20+edge*.7+.2*r()-.035*i);
      if(edge<.23+.045*i)continue;
      frond(c,u*w,h*.82,h*length,i+n*3.7,p,r);
    }
    for(let x=0;x<w;x+=2){
      const u=x/w;
      const top=snap(h*(.70+.04*i-.21*(2*u-1)**2+.033*Math.sin(u*19+i*2)+.017*r()));
      dot(c,p[0],x,top,2,h-top);
      if(r()<.73)dot(c,p[1],x,top-1-r()*6,2,8);
    }
  }
  for(const [u,len] of [[.157,.79],[.257,.48],[.697,.37],[.783,.72],[.93,.805]]) {
    frond(c,w*u,h*.81,h*len,4+u*31,['#0b3746','#1b745f','#84b665'],r);
  }
  for(let i=0;i<w*.29;i++) {
    const x=w*r(),y=h*(.12+r()*.69);
    dot(c,i%4?'#ffe9a46b':'#d2eca493',x,y,1+snap(r()));
  }
}

function abyss(c:Brush,r:Rand) {
  const {width:w,height:h}=c.canvas;
  water(c,['#355494','#183379','#172353','#251f54','#341e58'],r);
  for(let i=0;i<w*.47;i++) {
    const x=w*r(),y=h*(.08+.7*r());
    dot(c,i%2?'#82bbde68':'#da96ee8a',x,y);
    if(i%31===0){
      dot(c,'#7292f899',x,y-2,1,5);
      dot(c,'#72a3fb99',x-1,y,3);
      dot(c,'#bbf9ff',x,y);
    }
  }
  const ramps=[
    ['#1a2558','#303570','#51508c'],['#131942','#292150','#654b8f'],['#101430','#191c48','#3b3377'],
  ];
  for(let layer=0; layer<3; layer++){
    const p=ramps[layer];
    for(let x=0;x<w;x++){
      const u=x/w, edge=Math.abs(u-.52)*2;
      const y=snap(h*(.66+layer*.085-.38*edge**2+.038*Math.sin(u*23+layer*3)+.02*Math.sin(u*49+layer))+
        2.7*Math.sin(x*.41)+r()*1.4);
      dot(c,p[0],x,y,1,h-y);
      dot(c,p[1],x,y,1,3+snap(5*Math.abs(Math.cos(x*.1))+r()*6));
      if(r()>.3) dot(c,p[2],x,y,1,1+snap(r()*2));
      if(layer && r()<.083) {
        // The ends of thin, curved crinoid stems catch the blue light.
        const blue=r()>.5, tint=blue?'#508ec4':'#a25ccb',glint=blue?'#7bfffa':'#ff98e5';
        for(let j=-2;j<=2;j++){
          let a=x, b=y+1;
          const length=5+snap(10*r()+edge*8);
          for(let k=0;k<length;k++){
            a+=j*.28+.23*Math.cos(k*.35+j);
            b-=1;
            dot(c,k>length*.8?tint:p[2],a,b);
          }
          dot(c,tint,a-1,b-1,3,2);
          dot(c,glint,a,b-1,1,2);
        }
      }
    }
  }
}

// The opaque backdrop is repainted only on a resize or a theme switch.
export function paintBackdrop(c:Brush,theme:TankTheme) {
  const r=seeded(4217);
  if (theme==='ruins') paintRuins(c);
  else if (theme==='forest') forest(c,r);
  else if (theme==='abyss') abyss(c,r);
  else lagoon(c,r);
}

const bell=[
  '..........aaaHHHHaaa..........',
  '.......aHHHHHHHHHHHHHHa.......',
  '.....aHHHHbbHHHHHHHHHHHHa.....',
  '....aHHbbbaHHHHbbHHHHHHHHa....',
  '...aHbHbbHaHHHbbbbHHHHbaHHa...',
  '..aHbHbbHaHHHHbbbbHHHHabbHHa..',
  '..aHbbbaHHHHHbbbbbbHHHHabbHa..',
  '.aHbbHHabbHHHbaaaabHHHbbabbHa.',
  '.aHbbHabbHbbbbbbbbbbHbbbaHbHa.',
  'aHbHbaHbbHbvvbbbbvvbHbbHabHbHa',
  'aHbbbaHbbvmmvvbbvvmmvbbHabbHHa',
  'aHbbbaHvvmmmmvvvvmmmmvvHabbHHa',
  'aHbvvvmmmaammmmmmmmaammmvvvbHa',
  'aHvmmaaaaamaavmmvaamaaaaammvHa',
  'aHaaaaHHHHaHHaaaaHHaaaHHaaaaHa',
  '.aaaHHbbbaaaHHaaHHaaabbbHHaaa.',
  '..aHbbvvmmbbaHHHHabbmmvvbbHa..',
  '...aaavvmmabbbvvbbbammvvaaa...',
  '......aaavvvaaaavvvaaa........',
];
const tones:Record<string,string> = {H:'#a4d9ff',b:'#536bca',a:'#bdfff5',v:'#8454c8',m:'#f998e4'};

// Three bell poses share one 90×19 sprite sheet. Only the filaments need
// individual movement every frame.
let poses:HTMLCanvasElement | undefined;
function bells() {
  if (poses) return poses;
  const canvas=document.createElement('canvas');
  canvas.width=90;
  canvas.height=bell.length;
  const c=canvas.getContext('2d');
  if (!c) return;
  for(let squeeze=0;squeeze<3;squeeze++) {
    bell.forEach((line,j)=>{
      const row=j+snap(squeeze*(1-j/bell.length));
      for(let i=0;i<line.length;i++) if(line[i]!=='.') dot(c,tones[line[i]],squeeze*30+i,row);
    });
  }
  poses=canvas;
  return poses;
}

const group=[[.239,.306,0],[.779,.217,3.7],[.663,.542,2.4]];

// This school is behind the glass visitors and is never part of the fish list.
export function deepDrifters(c:Brush,time:number,lights?:{set(x:number,y:number):unknown}[]) {
  const {width:w,height:h}=c.canvas;
  const sheet=bells();
  c.globalAlpha=.42;
  for(let i=0;i<8;i++){
    const a=time*.23+i*1.813;
    const x=w*(.13+.103*i+.024*Math.sin(a));
    const y=h*(.13+.46*((i*.37+.21)%1)+.046*Math.cos(a));
    dot(c,'#91d2f9',x-2,y-1,5,2);
    dot(c,'#7b89e8',x-3,y+1,7,2);
    dot(c,'#c6fffa',x-1,y-2,3);
    for(let k=-1;k<=1;k++) dot(c,'#b8acf8',x+k*2,y+3,1,4-Math.abs(k));
  }
  for(let i=0;i<group.length;i++) {
    const [u,v,phase]=group[i];
    const beat=time*1.7+phase;
    const x=snap(w*(u+.037*Math.sin(beat*.19))),y=snap(h*(v+.034*Math.cos(beat*.31)))-9;
    lights?.[i].set(x/w,(y+9)/h);
    c.globalAlpha=.49;
    for(let k=-4;k<=4;k++){
      const len=17+snap(13*(1+Math.cos(k*1.4))*.5+2*Math.cos(beat));
      for(let j=0;j<len;j++) {
        const a=x+k*2+(1.1+j*.14)*Math.sin(j*.36+beat+k*1.8);
        dot(c,k%2?'#8aceff':'#dc9dfc',a,y+14+j,k%2?1:2);
      }
    }
    c.globalAlpha=.81;
    const squeeze=snap(1+Math.cos(beat));
    if(sheet) c.drawImage(sheet,squeeze*30,0,30,bell.length,x-15,y,30,bell.length);
    c.globalAlpha=1;
  }
}
