import {
  createOfficePixels, fillOfficeRect, mirrorOfficePixels, outlineOfficePixels, type OfficePixels,
} from '../../office/domain/officePixels.ts';
import {
  OFFICE_CLEAR, officeDab, officeDabLine, officeFlood, officeRectBetween,
} from '../../office/domain/officePixelEdit.ts';

// Saved in shared tanks. Keep the color keys and dimensions stable.
export const COLS = 24, ROWS = 16;
export const PAINTS: Record<string,string> = {
  A:'#1d1b26', B:'#29386b', C:'#416aca', D:'#45bcff', E:'#95f8fc', F:'#3bd9be',
  G:'#148088', H:'#63be73', I:'#c9ef82', J:'#ba9eff', K:'#7256da', L:'#653876',
  M:'#ffffff', N:'#fff4db', O:'#ffe477', P:'#ffb44e', Q:'#ff7d43', R:'#eb5254',
  S:'#aa385c', T:'#f777aa', U:'#ffa7ab', V:'#ad705e', W:'#aad3e2', X:'#657895',
};
export interface FishPainting { pixels: string; parts: string }
export type Part = 'E' | 'T' | 'F' | '.';
export type PaintTool = 'pen' | 'erase' | 'fill' | Part;
export type Cell = { x: number; y: number };

const empty = '.'.repeat(COLS*ROWS);
export const blankFish: FishPainting = {pixels:empty, parts:empty};

export function cleanFishName(value:string): string {
  return Array.from(value.replace(/[\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu,'')).slice(0,12).join('');
}

export function validPainting(input: unknown): input is FishPainting {
  if (!input || typeof input !== 'object' || Object.keys(input).length !== 2) return false;
  const {pixels, parts} = input as FishPainting;
  if (typeof pixels !== 'string' || typeof parts !== 'string'
    || pixels.length !== empty.length || parts.length !== empty.length
    || /[^.A-X]/.test(pixels) || /[^.ETF]/.test(parts) || pixels === empty) return false;
  for (let i=0; i<pixels.length; i++) if (pixels[i] === '.' && parts[i] !== '.') return false;
  return true;
}

// A = eye, * = eye glint. Lowercase dots are the near fin.
function sample(tailWidth: number, rows: string[]): FishPainting {
  const pixels = [...empty], parts = [...empty];
  const left = Math.floor((COLS-Math.max(...rows.map(row => row.length)))/2);
  const top = Math.floor((ROWS-rows.length)/2);
  rows.forEach((row,y) => [...row].forEach((c,x) => {
    if (c === '.') return;
    const i = (top+y)*COLS+left+x;
    pixels[i] = c === '*' ? 'M' : c.toUpperCase();
    if (x < tailWidth) parts[i] = 'T';
    else if (c === 'A' || c === '*') parts[i] = 'E';
    else if (c === c.toLowerCase()) parts[i] = 'F';
  }));
  return {pixels:pixels.join(''), parts:parts.join('')};
}
export const samples = [
  {name:'귤꼬리', art:sample(6, [
    '..........QPP',
    '.OO.......PONOP',
    '.PPO....PPQQQQQP',
    '.QOQP..QOOMMNNPOPP',
    '..QQPPQOPQQQPPPPQPP',
    '...RPQQPQQQQPPPAAQO',
    '..RQPQQQQqppQQQ*AQP',
    '.RQORQRQqooQQNNAANN',
    'QQPRR..RrqNNNNNUUNN',
    'QPQR....RNNNNNNNNW',
    'RR.......WWWWWWW',
    '..........RR...',
  ])},
  {name:'별빛', art:sample(6, [
    '..........EE',
    'DD.......CDDD',
    '.EDC.....DDDDDEE',
    '..CDD..DEEEEEMMEDD',
    '...DCCDDCCCCDDDDDAAD',
    '....BCCDCMMMCCCCD*ADD',
    '...CBCCCCCdedCCCCAANE',
    '..CDD..CCddcNNNNNUUN',
    '.DE......BWWWWWWW',
    'EC.........BC',
  ])},
  {name:'딸기콩', art:sample(4, [
    '........JJ',
    '......JTUTTJ',
    '.....JUUMMUTT',
    '....JUTTUUUUTT',
    '..TTTTJTJJTAAUT',
    '.UUJTJTTujT*AUN',
    '..TJJKJtjJNAANN',
    '.TT..JJtNNUUUN',
    '......WWNNNNW',
    '........WWWW',
  ])},
];

/** Use the office editor's stroke and flood rules on palette indices. Recoloring
 * keeps existing joints, erasing removes them, and regions ignore blank cells. */
export function stroke(art: FishPainting, from: Cell, to: Cell, tool: PaintTool, color: string, box=false): FishPainting {
  const region = tool.length === 1;
  const layer = createOfficePixels(COLS,ROWS);
  const source = region ? art.parts : art.pixels;
  for (let i=0;i<source.length;i++) if(source[i]!=='.') {
    layer.data[i*4] = source.charCodeAt(i);
    layer.data[i*4+3] = 255;
  }
  const code = region ? tool : tool === 'erase' ? '.' : color;
  const ink = code === '.' ? OFFICE_CLEAR : [code.charCodeAt(0),0,0,255] as const;
  if (region && box) {
    const rect = officeRectBetween(from.x,from.y,to.x,to.y,COLS,ROWS);
    if (rect) for (let y=rect.y;y<rect.y+rect.h;y++) for (let x=rect.x;x<rect.x+rect.w;x++) {
      officeDab(layer,x,y,1,ink);
    }
  } else if (tool === 'fill') {
    officeFlood(layer,to.x,to.y,ink);
  } else {
    officeDab(layer,from.x,from.y,1,ink);
    officeDabLine(layer,from.x,from.y,to.x,to.y,1,ink);
  }
  const cells = Array.from(source,(_,i) => layer.data[i*4] ? String.fromCharCode(layer.data[i*4]) : '.').join('');
  const pixels = region ? art.pixels : cells;
  const marks = region ? cells : art.parts;
  const parts = Array.from(marks,(p,i) => pixels[i] === '.' ? '.' : p).join('');
  return parts === art.parts && pixels === art.pixels ? art : {pixels, parts};
}

/** Keep a fixed crop across the three poses. Each moving region is animated
 * on the original dot grid, then the same outline as office sprites is added. */
export function paintedFrame(art: FishPainting, pose: number, left: boolean, blink=false): OfficePixels {
  const {pixels,parts} = art;
  let x0=COLS, y0=ROWS, x1=-1, y1=-1, tailTip=COLS, tailRoot=-1;
  for (let i=0;i<pixels.length;i++) if (pixels[i] !== '.') {
    const x = i%COLS, y = Math.floor(i/COLS);
    x0=Math.min(x,x0); x1=Math.max(x,x1); y0=Math.min(y,y0); y1=Math.max(y,y1);
    if (parts[i] === 'T') { tailTip=Math.min(tailTip,x); tailRoot=Math.max(tailRoot,x); }
  }
  if (x1 < 0) return createOfficePixels(1,1);
  const frame = createOfficePixels(x1-x0+3,y1-y0+5);
  const beat = pose - 1;
  const dot = (x:number,y:number,color:string) => fillOfficeRect(frame,PAINTS[color],x-x0+1,y-y0+2,1,1);
  // Continue the cheek underneath a moving fin or eyelid. For an exposed fin,
  // keep the surrounding water transparent.
  const under = (x:number,y:number) => {
    const i = y*COLS+x;
    if (parts[i] === 'F' && (x===x0 || x===x1 || y===y0 || y===y1
      || [i-1,i+1,i-COLS,i+COLS].some(j => pixels[j]==='.'))) return;
    for (let d=1; d<COLS; d++) for (const column of [x+d,x-d]) {
      const j = y*COLS+column;
      if (column>=x0 && column<=x1 && pixels[j]!=='.' && parts[j]==='.') return dot(x,y,pixels[j]);
    }
    dot(x,y,'N');
  };
  for (let y=y0;y<=y1;y++) for (let x=x0;x<=x1;x++) {
    const i=y*COLS+x;
    if (pixels[i]==='.') continue;
    switch (parts[i]) {
      case 'T': {
        const reach = tailTip===tailRoot ? 1 : (tailRoot-x)/(tailRoot-tailTip);
        dot(x, y+(reach>=.5 ? beat : 0), pixels[i]);
        break;
      }
      case 'F': if (beat) under(x,y); break;
      case 'E':
        if (!blink) dot(x,y,pixels[i]);
        else if (parts[i-COLS]==='E' && parts[i+COLS]!=='E') dot(x,y,'A');
        else under(x,y);
        break;
      default: dot(x,y,pixels[i]);
    }
  }
  for (let y=y0;y<=y1;y++) for (let x=x0;x<=x1;x++) {
    const i=y*COLS+x;
    if (parts[i]==='F' && parts[i-beat*COLS]!=='E') dot(x,y-beat,pixels[i]);
  }
  outlineOfficePixels(frame);
  return left ? mirrorOfficePixels(frame) : frame;
}
