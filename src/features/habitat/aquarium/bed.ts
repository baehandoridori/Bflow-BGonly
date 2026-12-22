import { furniture, officeScreen, pot } from './officeDecor.ts';
import { drawTerrain, kelp, shelves } from './shoals.ts';
import { isTerrain, type Tank, type Ornament } from './model.ts';
import { anchor, edges, floorY, hasKelp, ROWS } from './floor.ts';

export type Brush = CanvasRenderingContext2D;
export const snap = Math.round;
export const ink = '#22233b';
export function dot(c:Brush, color:string, x:number, y:number, w=1, h=1) {
  c.fillStyle = color;
  c.fillRect(snap(x),snap(y),w,h);
}

// One character is one native texel, including outlines. No path edges or interpolation.
type Palette = Record<string,string>;
function sprite(c:Brush, x:number, y:number, rows:string[], pal:Palette, flip=false) {
  const left = snap(x) - Math.floor(rows[0].length/2);
  const top = snap(y) - rows.length;
  rows.forEach((row,j) => {
    for (let i=0; i<row.length; i++) {
      const color = row[i] === '#' ? ink : pal[row[i]];
      if (color) dot(c,color,left+(flip ? row.length-1-i : i),top+j);
    }
  });
}

const stone = [
  '.....######.....',
  '...##HHHHHM#....',
  '..#HHHLMMMMM#...',
  '.#HLLLMMMMSMS#..',
  '.#LLLMMMMSSSS#..',
  '#LLMMMMMSSSSSS#.',
  '#LMMMMSSSSSSSSD#',
  '#MSSSSSDDDDDDDD#',
  '.##############.',
];
const rock = {H:'#9cb8c4',L:'#7993a7',M:'#5f718e',S:'#455374',D:'#373956'};
const shard = ['..###..','.#HHM#.','#HHMMS#','#MSSSD#','.#####.'];
const leaves = [
  '..##....', '.#HH#...', '#HLLM#..', '#LLLMM#.', '.#LLMM#.', '..#LMS#.', '...#MS#.', '....##..',
];
const fernColors = [
  {H:'#b2dd79', L:'#61be6d', M:'#339466', S:'#1b6257'},
  {H:'#67ddba', L:'#42b19e', M:'#228881', S:'#20546b'},
  {H:'#ffb385', L:'#ef7b83', M:'#bb547d', S:'#6c416a'},
];
function fern(c:Brush,x:number,y:number,n:number,kind:number,time:number) {
  const p = fernColors[kind];
  let prev = 0;
  for (let k=0; k<n; k++) {
    const u=(k+1)/n;
    const bend=snap(Math.sin(x*.11+time*.94+k*.33)*3*u);
    const base = y-k*5;
    dot(c,ink,x+prev-1,base-6,4,7);
    dot(c,p.M,x+prev,base-6,2,6);
    sprite(c,x+bend+(k%2 ? 3 : -3),base-1,leaves,p,k%2===1);
    prev = bend;
  }
}

const shell = [
  '.....#####.....','...##HHHHH##...', '..#HLLHLHLLH#..', '.#HLMLHLHLMLH#.',
  '.#LLMLMLMLMLL#.', '..#MMMMMMMMM#..', '.#############.', '#HLLLHHHHHLLLH#',
  '.#MLLLLLLLLLM#.', '..##MMMMMMM##..', '....#######....',
];
const shellColors = { H:'#fff4d3', L:'#f3b09d', M:'#ae5e82' };
const lantern = [
  '....###....', '...#HHH#...', '...#M#M#...', '..#######..', '.#HHMMMMS#.', '###########',
  '.#LWWWWL#..', '.#LWWWWL#..', '.#LYYYYL#..', '.#LYYYYL#..', '..#######..', '.#HHMMMMS#.', '.#########.',
];
const metal = { H:'#ad8791', M:'#78576c', S:'#463955', L:'#ed983e', W:'#fffbd3', Y:'#ffdd6d' };
const chair = [
  '.##########.', '#HHHHHHHHHM#','#LLLLLLLLMM#','#LLLLLLLLMM#','#LLLLLLLLMM#',
  '#LLLLLLLLMM#','#LLLLLLLLMM#','#MMMMMMMMMS#','.##########.','..#HHHHHHHH#',
  '..#LLLLLLLM#','..##########','......##....','......##....','...######...',
  '..##....##..',
];
const purple = { H:'#b5a5ff', L:'#8174dd', M:'#6055a6', S:'#453f79' };

function desk(c:Brush,x:number,y:number) {
  dot(c,'#6f5574',x-21,y,44,2);
  sprite(c,x+15,y,chair,purple);
  for (const dx of [-17,6]) {
    dot(c,ink,x+dx,y-11,4,12);
    dot(c,'#b87f5a',x+dx+1,y-9,2,9);
  }
  dot(c,ink,x-19,y-13,31,5);
  dot(c,'#f3d28f',x-18,y-12,29,1);
  dot(c,'#bd906c',x-18,y-11,29,2);
  officeScreen(c,x-6,y-13,16);
  sprite(c,x+7,y-13,['#####.','#WWW##','#WPW.#','#WWW##','.###..'],{W:'#eee5cd',P:'#8d6fe9'});
}

function bookcase(c:Brush,x:number,y:number) {
  dot(c,'#354257',x-13,y-1,29,2);
  dot(c,'#514239',x-12,y-32,27,32);
  dot(c,'#c09f77',x-12,y-32,27,2);
  furniture(c,'shelf',x,y,26);
  furniture(c,'plant',x+4,y-31,10);
}

function stream(n:number) {
  return () => {
    n = (Math.imul(1664525,n) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

export function paintBed(c:Brush, w:number) {
  const h=c.canvas.height, r=stream(8306);
  const floor=snap(edges[0]*h);
  for(let x=0;x<w;x++) {
    const y=floor+snap(2*Math.sin(x*.063)+Math.sin(x*.27));
    const bank=2+snap(3*Math.cos(x*.064));
    dot(c,'#255585',x,y,1,h-y);
    dot(c,'#4094a2',x,y+3,1,h-y);
    dot(c,'#98b79a',x,y+6,1,h-y);
    dot(c,'#edbd80',x,y+9+bank,1,h-y);
    dot(c,'#ffe2aa',x,y+14+bank,1,h-y);
    dot(c,'#ca8b78',x,y+17+bank,1,h-y);
    dot(c,'#f6ce8e',x,y+19+bank,1,h-y);
  }
  for(let i=0;i<w*1.38;i++) {
    const x=r()*w, y=floor+6+r()*(h-floor-5);
    dot(c,i%4===0?'#fff1b3':i%4===1?'#c48e79':'#dcac82',x,y,1+snap(r()*2));
  }
  for(let j=0;j<w/13;j++) sprite(c,r()*w,floor+snap(r()*7)+3,shard,rock);
  shelves(c,w,floor);
  // Hide the pump plumbing behind the reef so only the diffuser is exposed.
  const tube=snap(w*.16);
  dot(c,ink,tube-5,floor+4,13,5);
  dot(c,'#69608a',tube-4,floor+5,11,3);
  for(let i=-3;i<=3;i+=2) dot(c,'#a297ba',tube+i,floor+5);
}

// Draw at native resolution first. Resampling a completed sprite keeps the
// pixels hard when shrinking a distant object or enlarging one near the glass.
let spriteBuffer:Brush | undefined;
export function ornament(c:Brush,o:Ornament,w:number,time:number,height=c.canvas.height) {
  const {x,y,scale}=anchor(o,w,height);
  if(o.kind==='kelp'){
    const phase=o.x*17;
    kelp(c,x,y,height*.51*scale,time,phase);
    sprite(c,x,y+2,shard,rock);
    return;
  }
  const away=scale!==1;
  if (away && !spriteBuffer) {
    const image=document.createElement('canvas');
    image.width=88; image.height=80;
    spriteBuffer=image.getContext('2d')!;
  }
  const b=away?spriteBuffer!:c;
  const a=away?44:x, base=away?74:y;
  if(away)b.clearRect(0,0,88,80);
  if(o.kind==='study'){
    desk(b,a-11,base);bookcase(b,a+22,base);
  } else if(isTerrain(o.kind)){
    drawTerrain(b,a,base,o.kind,o.level);
  } else {
    dot(b,'#be886f',a-8,base,16,2);
    if(o.kind==='lamp')sprite(b,a,base,lantern,metal);
    else {fern(b,a,base-6,5,0,time);pot(b,a,base);}
  }
  if(away)c.drawImage(b.canvas,x-snap(44*scale),y-snap(74*scale),snap(88*scale),snap(80*scale));
}

export function paintGarden(c:Brush,t:Tank,w:number,time:number) {
  const h=c.canvas.height, y=snap(h*floorY(1));
  for(const side of [0,1]) {
    const x=(d:number) => side?w-d:d;
    if(hasKelp(t,side*3))kelp(c,x(5),y-3,h*.37,time,side,4);
    if(hasKelp(t,side*3+1))kelp(c,x(21),y-3,h*.235,time,side*3);
    fern(c,x(31),y,side?4:6,2,time);
    fern(c,x(41),y,3,1,time);
    sprite(c,x(4),y+3,stone,rock);
    sprite(c,x(21),y+1,stone,rock);
    sprite(c,x(35),y+2,shard,rock);
  }
  const x=snap(w*.49);
  sprite(c,x,y+2,shell,shellColors);
  if(t.care>90) sprite(c,x,y-3,['..###..','.#HHH#.','#HHWWL#','#HWWLL#','#WLLLM#','.#MMM#.','..###..'],{H:'#fffde7',W:'#ffeed1',L:'#efd3f4',M:'#bf9cd4'});
  for (const row of ROWS) for(const o of t.decor) if((o.row??1)===row) ornament(c,o,w,time);
}
export function paintFront(c:Brush,w:number,time:number,y:number) {
  for(let i=0;i<8;i++) {
    const x=snap(w*[.03,.09,.22,.38,.6,.68,.89,.982][i]);
    if(i===0||i===2||i===6||i===7) fern(c,x,y+3,i%2?4:2,i%3,time);
    sprite(c,x+4,y+1,i%2?shard:stone,rock);
  }
}

// A sand crab pauses to dig, then scuttles along the tide line.
const crab = [
  '.R.R........R.R.', '.RRR.#....#.RRR.', '..D..#....#..D..',
  '...RRHHHHHHRR...', '..DRRRRRRRRRRD..', '.D..ROOOOOOR..D.', '...D.D....D.D...',
];
const star = ['....Y....','....Y....','...YO....','YYYOHOOYY','.YOHOORY.','..YOOOR..','..OO.RR..','.YR...RR.'];
const shellRed={H:'#fff099',Y:'#ffca69',O:'#ff9456',R:'#eb4d52',D:'#792d50'};
export function paintSandLife(c:Brush,t:Tank,time:number,poses?:ReadonlyMap<number,{x:number;y:number}>,direction=0) {
  const {width:w,height:h}=c.canvas;
  sprite(c,w*.802,h*.96,star,shellRed);
  const x=w*(.52+.115*Math.sin(time*.54)), y=snap(.965*h);
  const digging=Math.abs(Math.cos(time*.54))<.36;
  dot(c,'#ba7761',x-7,y,15,1);
  sprite(c,x,y+(digging?1:0),crab,shellRed);
  const leg=Math.round(Math.sin(time*14));
  for(const side of [-1,1]){
    dot(c,'#91304b',x+side*5+leg,y,2);
    if (digging) dot(c,'#ffffba',x+side*9+leg,y-2+leg,2);
  }
  // Broad shadows stay on the back of the sand bank. Higher fish cast
  // fainter, displaced shadows, giving the bottom dwellers more weight.
  for(const f of t.fish) {
    const {x,y}=poses?.get(f.id) ?? f;
    if (y < .35) continue;
    const sx=snap(x*w-(.87-y)*h*(.075+direction*.33));
    const sy=snap(h*(.798+y*.054));
    const radius=([5,6,16,17].includes(f.kind)?15:8);
    c.globalAlpha=.19*(y-.35)/.52;
    dot(c,'#4e1c51',sx-radius,sy,radius*2,1);
    dot(c,'#4e1c51',sx-radius+2,sy+1,radius*2-4,1);
  }
  c.globalAlpha=1;
}
