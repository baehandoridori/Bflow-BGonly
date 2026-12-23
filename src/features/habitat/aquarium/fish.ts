import type { Swimmer } from './model.ts';
import { ADULT_TICKS, DOLPHIN, JUVENILE_TICKS } from './growth.ts';
import type { Brush } from './bed.ts';
import { paintedFrame, type FishPainting } from './painting.ts';
import { finishingPass } from './scales.ts';
import { youngDolphin, reefArt, reefFry, type Sprite } from './reefArt.ts';

import {
  createOfficePixels, fillOfficeRect, mirrorOfficePixels, outlineOfficePixels, type OfficePixels,
} from '../../office/domain/officePixels.ts';

// Hand-painted on the same integer grid as the standing office avatars. The tail
// and pectoral fins have three poses. The body never rotates or interpolates.
type Colors = Record<string,string>;
const snap = Math.round;
const ink = '#1d1b26';
const paper = '#fff8e6';
const colors: Colors = {
  X:ink, W:paper, i:'#ffffff', p:'#ff9a92', a:'#e35d69', s:'#abd5df',
};
const palettes: Colors[] = [
  {d:'#263873', m:'#207cd1', l:'#51f9fa', t:'#ef3159', h:'#ff9356'},
  {d:'#b33653', m:'#f16346', l:'#ffbb52', t:'#f18140', h:'#ffd16d'},
  {d:'#524369', m:'#f2ac3c', l:'#ffe679', t:'#f1bb57', h:'#ffe79b'},
  {d:'#b63c59', m:'#f57547', l:'#ffb85e', t:'#fc7661', h:'#ffab66'},
  {d:'#553b50', m:'#ad705e', l:'#efb980', t:'#bc8260', h:'#e3b885'},
  ...reefArt.map(art => art.colors),
];
const blue: Colors = {d:'#3e398f',m:'#6c5ce7',l:'#9bc0fc',t:'#7187f7',h:'#afddfc'};
const jade: Colors = {d:'#33579b',m:'#199f99',l:'#6cdcb9',t:'#34b5c2',h:'#80ece4'};

const tetra: Sprite = {
  body:[
    '.....ll.........',
    '.....dml........',
    '...ddddmlmm.....',
    '..mmmlilllllm...',
    '.llllllliillllm.',
    'llmmmmlllllXXWlm',
    'ddmmmmmmlWWiXWll',
    'ttthhttWWWWXXWWW',
    '.tttttWWWWpppWW.',
    '...httsssssss...',
    '.....t..........',
  ],
  tailX:5,tailY:5,
  tail:[
    ['l.....','lm....','.lmd..','..mddm','..dtht','.tht..','tt....'],
    ['......','..l...','..lm..','...ddm','...tht','..tt..','......'],
    ['......','ll....','.lmd..','..mddm','..dtht','.tht..','ht....'],
  ],
};
const guppy: Sprite = {
  body:[
    '.ttthh........',
    '..htmmth......',
    '...dmlmml.....',
    '..llWiWlhlml..',
    '.mmhhlhWWlllm.',
    'mmldmdllWWXXlm',
    'dldtdmWWWWiXWW',
    '.mdmmWWWWWXXWW',
    '..dsmmWWWppWW.',
    '...dssWWWWss..',
    '....dmssss....',
    '....d.........',
  ],
  tailX:7,tailY:6,paddle:[4,7],
  tail:[
    ['hhh.....','hlmhh...','hddtth..','ttmhmdm.','ldddmmm.','thmmlmmm','htddmdm.','tdthmm..','htmdm...','hdd.....','hh......'],
    ['........','..hh....','...lh...','..httmd.','..ddmmm.','..thmmmm','..hddmm.','...thm..','..htm...','...d....','........'],
    ['........','.hhh....','hhmdhh..','htdmtdm.','htmmlmm.','hddhmmmm','ttmmddm.','ldhtmm..','hddmt...','hthm....','hh......'],
  ],
};
const angel: Sprite = {
  body:[
    '..d...........',
    '..dd..........',
    '..dmm.........',
    '...dmmm.......',
    '...mdWlll.....',
    '..lmddWWlll...',
    '.mWWddWWdWll..',
    '.WWWddWWdWWll.',
    'WWWWddWWdWXXWl',
    'sWWWddWWdWiXWW',
    '.sWWddWWWWXXWW',
    '..ssddWWWppWW.',
    '...mdssWWsss..',
    '...dmss..s....',
    '..dmm...s.....',
    '..dd...s......',
    '.d............',
  ],
  tailX:4,tailY:8,paddle:[3,9],
  tail:[
    ['hh...','hht..','tllt.','tdtth','tllt.','htt..','t....'],
    ['.....','..h..','.htl.','.ttth','.htt.','..t..','.....'],
    ['.h...','hht..','tllh.','tdtth','tllt.','htt..','tt...'],
  ],
};
const discus: Sprite = {
  body:[
    '....mmmmmm.....',
    '...mllllllmm...',
    '..mllWWWllllm..',
    '.mlllmmmlmlll..',
    '.mlmmmmlmmmlml.',
    '.mmlmmlmmmlmllm',
    'mmlmmlmmmlmXXlm',
    'mmlmmlmmmlmiXll',
    '.mmlmmlmmlmXXll',
    '.dmlmmlmmmpppW.',
    '..dmmmmlmWWWW..',
    '..ddmmmmlWWs...',
    '...ddddddss....',
  ],
  tailX:4,tailY:6,paddle:[4,7],
  tail:[
    ['hh...','htt..','hhtt.','tdttm','thtt.','ttt..','dd...'],
    ['.....','..h..','.htt.','.tttm','.ttt.','..d..','.....'],
    ['.h...','htt..','hhtt.','tdttm','thtt.','ttt..','ddd..'],
  ],
};
const cory: Sprite = {
  body:[
    '....d.........',
    '....dm........',
    '...ldmml......',
    '..llWWlllll...',
    'lldlmmmmdllm..',
    'tdmmdddmmdXWl.',
    'hhllmmlWWdXXll',
    '..WWWWWWWpWWWW',
    '...ssssssss.ss',
  ],
  tailX:4,tailY:5,paddle:[4,6],
  tail:[
    ['h....','hd...','.thtt','.tttt','td...'],
    ['.....','.h...','.thtt','.ttt.','.d...'],
    ['h....','.d...','.thtt','.tttt','tt...'],
  ],
};
// Fry have their own, deliberately larger head and shorter fins.
const fry: Sprite = {
  body:['..llm..','.lmWWl.','mmmlXWl','mmmlXXW','.sWppW.','..sss..'],
  tailX:3,tailY:3,
  tail:[['h...','hh..','tttt','d...'],['....','.h..','.ttt','.d..'],['h...','.h..','tttt','dd..']],
};
const speciesArt: Sprite[] = [tetra,guppy,angel,discus,cory,...reefArt];
const juvenileArt: Sprite[] = [fry,fry,fry,fry,fry,...reefFry];
const fins = [['.hl','mmt','mm.'],['...','hmt','.t.'],['...','hmt','mm.']];

// Read each dot into B flow's own drawing buffer, including the office outline.
export function fishFrame(kind: number, alt: boolean, juvenile: boolean, pose: number, left: boolean, age=0): OfficePixels {
  const art = !juvenile ? speciesArt[kind]
    : kind === DOLPHIN && age >= JUVENILE_TICKS ? youngDolphin : juvenileArt[kind];
  const variant = alt && kind === 1 ? blue : alt && kind === 3 ? jade : palettes[kind];
  const palette = {...colors,...variant};
  const tail = art.tail[pose];
  const tx = 1+art.tailX, ty = Math.max(1,1+Math.floor(tail.length/2)-art.tailY);
  const tailTop = ty + art.tailY - Math.floor(tail.length / 2);
  const px = createOfficePixels(tx + Math.max(...art.body.map(row => row.length)) + 1,
    Math.max(ty + art.body.length, tailTop + tail.length) + 1);
  function put(rows: string[], x0: number,y0: number) {
    rows.forEach((row,y) => [...row].forEach((code,x) => {
      if (code!=='.') fillOfficeRect(px,palette[code],x0+x,y0+y,1,1);
    }));
  }
  put(tail,1,tailTop);
  put(art.body,tx,ty);
  if(art.paddle) put(fins[pose],tx+art.paddle[0],ty+art.paddle[1]);
  if(art.flipper) put(art.flipper[2][pose],tx+art.flipper[0],ty+art.flipper[1]);
  outlineOfficePixels(px);
  return left ? mirrorOfficePixels(px) : px;
}

function swimPose(f: Swimmer, seconds: number) {
  const slow = [5,DOLPHIN,15,16,17,20,24,26,27].includes(f.kind);
  const phase = (Math.floor(seconds * (slow ? 4 : 7)) + f.id) % 4;
  return phase === 3 ? 1 : phase;
}
function blinking(f: Swimmer, seconds: number) {
  return !!f.art && (Math.floor(seconds * 7) + f.id * 7) % 29 === 0;
}
export function swimmerFrame(f: Swimmer, seconds: number): OfficePixels {
  const pose = swimPose(f,seconds);
  return f.art ? paintedFrame(f.art,pose,f.face < 0,blinking(f,seconds))
    : fishFrame(f.kind,!(f.id % 2),f.age < ADULT_TICKS,pose,f.face < 0,f.age);
}

const strips = new Map<string,HTMLCanvasElement>();
const paintings = new WeakMap<FishPainting,Map<string,HTMLCanvasElement>>();
function frameCanvas(f: Swimmer, seconds: number) {
  const stage = f.age >= ADULT_TICKS ? 2 : f.kind === DOLPHIN && f.age >= JUVENILE_TICKS ? 1 : 0;
  const key = [f.kind,f.id % 2,stage,swimPose(f,seconds),f.face < 0,blinking(f,seconds)].join('/');
  let frames = strips;
  if (f.art) {
    frames = paintings.get(f.art) ?? new Map();
    paintings.set(f.art,frames);
  }
  let canvas = frames.get(key);
  if(!canvas) {
    const base = swimmerFrame(f,seconds);
    const {w,h,data} = f.art ? base : finishingPass(base,f.kind,f.face<0);
    canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext('2d')!;
    const pixels = context.createImageData(w,h);
    pixels.data.set(data);
    context.putImageData(pixels,0,0);
    frames.set(key,canvas);
  }
  return canvas;
}

/** Match the actual frame on pointer down. Transparent corners must not hide a fish behind it. */
export function fishHit(f:Swimmer, seconds:number, x:number, y:number, cx:number, cy:number) {
  const {w,h,data} = swimmerFrame(f,seconds);
  const col = Math.floor(x) - snap(cx-w/2), row = Math.floor(y) - snap(cy-h/2);
  return col>=0 && col<w && row>=0 && row<h && data[(row*w+col)*4+3] > 0;
}

export function fishArt(c: Brush, f: Swimmer, x: number, y: number, seconds: number, focus: boolean) {
  const sprite = frameCanvas(f,seconds);
  const scale = f.art ? 1 : 2;
  const w=sprite.width/scale, h=sprite.height/scale;
  const tx = snap(x - w/2), ty = snap(y - h/2);
  c.drawImage(sprite,tx,ty,w,h);
  if (f.bite > 0) {
    const left = tx + (f.face >= 0 ? w-4 : 0);
    const top = ty - 5 - Math.floor((9-f.bite)/2);
    c.fillStyle = '#ff6b86';
    c.fillRect(left+1,top,1,1);
    c.fillRect(left+3,top,1,1);
    c.fillRect(left,top+1,5,1);
    c.fillRect(left+1,top+2,3,1);
    c.fillRect(left+2,top+3,1,1);
  }
  if (focus) {
    const xx = snap(x);
    c.fillStyle = ink;
    c.fillRect(xx-3,ty-6,7,3);
    c.fillRect(xx-2,ty-3,5,1);
    c.fillRect(xx-1,ty-2,3,1);
    c.fillStyle = '#ffe679';
    c.fillRect(xx-2,ty-5,5,1);
    c.fillRect(xx-1,ty-4,3,1);
    c.fillRect(xx,ty-3,1,1);
  }
}
