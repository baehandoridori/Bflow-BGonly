import { dot, snap, type Brush } from './bed.ts';
import { seeded } from './reef.ts';
import type { Terrain } from './model.ts';

type Palette = readonly string[];
const raspberry=['#3e194b','#8f2759','#e13667','#ff7968','#ffdb92'];
const mango=['#482550','#a34261','#ed632f','#ffac35','#ffff99'];
const jade=['#081e44','#084c61','#0d8b80','#42d69a','#cafa94'];
const amethyst=['#1e1846','#543178','#a649a7','#eb85c1','#ffdfbb'];
const blues=['#091936','#0f2e55','#265384','#3196ae','#65d7cd'];
const paint=[raspberry,mango,jade,amethyst,blues];

// Hand-stepped boulders. The veins on the cliff run vertically and the wet
// upper surfaces are deliberately flat where two shelves meet.
function ledge(c:Brush,x:number,y:number,w:number,h:number,n:number) {
  const rand=seeded(n);
  const cuts=Math.ceil(w/6);
  const veins=Array.from({length:cuts+2},()=>[snap(rand()*2),snap(rand()*6),rand()]);
  for(let j=0;j<w;j++){
    const v=veins[Math.floor(j/6)];
    const edge=Math.min(j,w-1-j);
    const down=Math.max(0,4-edge)+v[0]+Math.floor(j/14)%2;
    const xx=x+j, top=y+down, d=h-down;
    if(d<3) continue;
    const face=v[2];
    dot(c,'#081939',xx,top,1,d);
    dot(c,face>.52?'#192555':'#1b2150',xx,top+1,1,snap(d*.79));
    dot(c,face>.54?'#20446c':'#2e3874',xx,top+1,1,snap(d*.46));
    if(j%6===0)dot(c,'#121d47',xx,top+3,1,snap(d*.55));
    if(j%6===1)dot(c,'#456195',xx,top+4,1,snap(d*.31));
    dot(c,'#0a5365',xx,top,1,Math.min(d,4+v[1]+snap(rand()*4)));
    dot(c,'#17907d',xx,top,1,Math.min(d,3+snap(rand()*3)));
    dot(c,'#42d29d',xx,top,1,1+snap(rand()));
    if(rand()<.43)dot(c,'#c6f894',xx,top);
    if(rand()<.3)dot(c,'#87d9af',xx,top-1-snap(rand()*3),1,2);
    if(rand()<.22) {
      dot(c,'#1cb192',xx,top+3,1,Math.min(d-2,6+snap(rand()*9)));
      dot(c,'#5ad293',xx,top+6,2);
    }
  }
  for(let j=0;j<w/2;j++) {
    const xx=x+rand()*(w-3),yy=y+6+rand()*(h-7);
    dot(c,rand()<.4?'#080f2e':'#355180',xx,yy,1+snap(rand()*2));
  }
}

// Flat plate corals grow like little parasols along the cliff face.
function plates(c:Brush,x:number,y:number,p:Palette,n:number) {
  const rand=seeded(n);
  for(let i=0;i<6;i++){
    const a=x+Math.sin(i*2.3)*6;
    const k=y-i*3,r=3+snap(rand()*6);
    dot(c,p[0],a-2,k,4,6);
    dot(c,p[1],a-1,k,2,5);
    dot(c,p[0],a-r,k-1,2*r+1,4);
    dot(c,p[1],a-r,k,2*r+1,2);
    dot(c,p[2],a-r,k-1,2*r+1,2);
    dot(c,p[3],a-r+1,k-2,2*r-1,2);
    dot(c,p[4],a-r+1,k-2,r);
    for(let j=0;j<r;j++)dot(c,p[4],a-r+rand()*r*2,k);
  }
}

// Fan with interleaved branches and pearly polyps at the growing tips.
function fan(c:Brush,x:number,y:number,p:Palette,n:number,scale=1) {
  const rand=seeded(n);
  const segments:number[][]=[];
  function limb(a:number,b:number,angle:number,len:number,depth:number) {
    const turn=(rand()-.5)*.083;
    for(let j=0;j<len;j++) {
      angle+=turn;
      a+=Math.sin(angle);
      b-=Math.cos(angle);
      segments.push([snap(a),snap(b),depth===2?2:depth===1?1:0,j===len-1?4:depth===0?3:2]);
      if(depth && (j===snap(len*.4)||j===snap(len*.78))){
        limb(a,b,angle+(j<len*.5?-1:1)*(.51+rand()*.48),snap(len*(.55+.34*rand())),depth-1);
      }
    }
  }
  for(let i=-2;i<=2;i++)limb(x,y,i*.52,snap(scale*(13+rand()*7)),2);
  for(let pass=0;pass<2;pass++)for(const [a,b,r,color] of segments){
    if(!pass)dot(c,p[0],a-r-1,b-1,3+2*r,3);
    else {
      dot(c,p[color],a-r,b,1+2*r);
      if(r>0)dot(c,p[1],a+r,b);
      if(color===4)dot(c,p[4],a-1,b-1,2,2);
    }
  }
}

function sponges(c:Brush,x:number,y:number,p:Palette,n:number,tall=false){
  const rand=seeded(n);
  for(let i=-2;i<=2;i++){
    const h=6+snap((tall?12:6)*rand())+(2-Math.abs(i))*(tall?5:2);
    const a=x+i*5,b=y-h;
    for(let j=0;j<h;j++){
      const xx=a+snap(i*1.6*j/h);
      dot(c,p[0],xx-3,y-j,7);
      dot(c,p[1],xx-2,y-j,5);dot(c,p[2],xx-2,y-j,3);
      if(j%4!==1)dot(c,p[3],xx-2,y-j);
    }
    const xx=a+snap(i*1.6);
    dot(c,p[0],xx-4,b-2,9,4);dot(c,p[3],xx-3,b-2,7,4);
    dot(c,p[4],xx-3,b-2,6);dot(c,p[0],xx-2,b-1,5,2);dot(c,p[1],xx-2,b,4);
  }
}

function polyps(c:Brush,x:number,y:number,p:Palette,n:number) {
  const r=seeded(n);
  for(let i=0;i<16;i++){
    const u=r()*2-1, a=snap(x+u*11), b=snap(y-(1-u*u)*r()*11);
    const radius=3+snap(4*r());
    for(let j=-radius;j<radius;j++){
      const h=snap(Math.sqrt(radius*radius-j*j));
      dot(c,p[0],a+j,b-h,1,2*h+1);
      dot(c,p[j>=1?1:2],a+j,b-h+1,1,Math.max(1,h+1));
      dot(c,p[j>0?2:3],a+j,b-h+1,1,2);
      if(j===-2)dot(c,p[4],a+j,b-h+1,2,2);
    }
  }
}

function anemone(c:Brush,x:number,y:number,p:Palette,n:number) {
  const r=seeded(n);
  for(let i=0;i<17;i++){
    const angle=r()*2.8-1.4,len=9+snap(r()*10);
    let a=x,b=y;
    for(let j=0;j<len;j++){
      a+=Math.sin(angle+j*.35*Math.cos(i))*.88;
      b-=.8+.25*Math.sin(angle);
      dot(c,p[0],a-2,b-1,4,3);
      dot(c,p[j>len*.36?2:1],a-1,b,2,2);
      if(j>len*.69)dot(c,p[3],a-1,b,1,2);
    }
    dot(c,p[4],a-1,b-1,2,2);
  }
}

// Flexible blades pivot at the base. The phase propagates up the plant so
// adjacent leaves travel with the same current while their tips lag behind.
export function kelp(c:Brush,x:number,y:number,height:number,t:number,n:number,shade=2){
  const p=paint[shade];
  for(let i=-2;i<=2;i++){
    const h=height*(.5+.5*Math.abs(Math.cos(i*1.15+n*.7)));
    for(let j=0;j<h;j+=2){
      const u=j/h;
      const curl=Math.sin(5*u+t*1.23+n)*u*5 + Math.cos(11*u+n+i*.69+t*.73)*2;
      const xx=x+curl+i*(2+6*u);
      const w=1+snap(1.8*Math.sin(u*Math.PI));
      dot(c,p[0],xx-w-1,y-j-2,w*2+2,3);
      dot(c,p[u>.51?2:1],xx-w,y-j-2,w*2,3);
      dot(c,p[u>.77?4:3],xx-w+1,y-j-2,1,2);
    }
  }
}

export function shelves(c:Brush,w:number,bottom:number) {
  const h=c.canvas.height;
  for(const side of [0,1]){
    const xx=(u:number)=>snap(side?w-u:u);
    const span=Math.min(w*.215,h*.42);
    const r=seeded(649+side*861);
    const top=bottom-snap(h*(side?.39:.285));
    const height=bottom-top;
    for(let i=0;i<6;i++){
      const x=xx(span*i*.176);
      const y=top+snap(height*(i/5)**1.19)+snap(r()*5);
      const width=Math.max(15,snap(span*(.45-i*.02)));
      if(i===0||i===3)fan(c,x,y+3,side?amethyst:raspberry,439+i+side,.78);
      if(i===1)sponges(c,x,y+4,side?mango:amethyst,942+i);
      if(i===4)polyps(c,x,y+3,side?raspberry:jade,870+side);
      ledge(c,x-snap(width/2),y,width,bottom+12-y,1634+i*26+side);
      if(i===0||i===2||i===4)plates(c,x,y+19,i===2?raspberry:side?amethyst:mango,97+i+side);
    }
    for(let i=0;i<3;i++) {
      const x=xx(span*(.15+.25*i));
      const y=bottom-13+5*i;
      if(i===1)fan(c,x,y+5,side?mango:raspberry,432+side,.82);
      else if(i===0)sponges(c,x,y,side?raspberry:jade,742+i*9);
      else anemone(c,x,y,side?amethyst:mango,371+side);
      ledge(c,x-14,y,29,27-i*5,769+i+side);
    }
    plates(c,xx(.91*span),bottom+3,side?jade:amethyst,127+side);
  }
}

type ReefFeature=Exclude<Terrain,'study'>;
const rendered = new Map<string,HTMLCanvasElement>();
function terrainArt(kind:ReefFeature,level:number) {
  const key=kind+'/'+level;
  const cached=rendered.get(key);
  if(cached)return cached;
  const canvas=document.createElement('canvas');
  canvas.width=84;canvas.height=76;
  const c=canvas.getContext('2d')!,x=42,y=71;
  if(kind==='arch') {
    ledge(c,x-24,y-26,14,28,521);
    ledge(c,x+10,y-26,15,28,62);
    ledge(c,x-26,y-34,52,13,912);
    ledge(c,x-14,y-40,25,10,412);
    anemone(c,x-1,y-39,amethyst,267);
    plates(c,x-16,y-7,mango,802);
    polyps(c,x+17,y-4,raspberry,105);
  } else if(kind==='terrace') {
    const top=y-level*13;
    fan(c,x,top+2,amethyst,85,.56);
    for(let i=level-1;i>=0;i--){
      const width=43-9*i;
      ledge(c,x-snap(width/2),y-13*(i+1),width,15,5381+i);
    }
    plates(c,x+12,y-4,mango,546);
  } else if(kind==='coral'){
    fan(c,x,y-3,raspberry,631,1.12);
    ledge(c,x-14,y-7,29,9,244);
    polyps(c,x-10,y-2,amethyst,556);
  } else {
    sponges(c,x,y-4,['#091637','#3e2b50','#8a465c','#fe6542','#ffde7b'],732,true);
    ledge(c,x-16,y-7,33,9,744);
  }
  rendered.set(key,canvas);
  return canvas;
}
export function drawTerrain(c:Brush,x:number,y:number,kind:ReefFeature,level=2){
  dot(c,'#64346e59',x-19,y,38,3);
  c.drawImage(terrainArt(kind,level),snap(x)-42,snap(y)-71);
}

export function thicket(c:Brush,w:number,h:number){
  for(const side of [0,1]){
    const ax=(x:number)=>side?w-x:x;
    const width=Math.min(93,snap(w*.27));
    for (let i=0; i<5;i++) {
      const x=ax(i*width/5), y=h+1+snap(i*1.2);
      if(i===1)fan(c,x,y,side?amethyst:mango,961+side,.68);
      else if(i===3)plates(c,x,y,side?raspberry:jade,432+side);
      ledge(c,x-15,y-11,31,18,51+i+side);
    }
  }
}
