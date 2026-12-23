import {
  officeCabinetPixels, officePlantPixels, officeScreenPixels, officeShelfPixels,
} from '../../office/domain/officeFurnitureArt.ts';
import type { OfficePixels } from '../../office/domain/officePixels.ts';
import type { Brush } from './bed.ts';

// Read the office's own pixel artwork. The small vignette in the tank and the
// furniture outside the glass use the same wood, screen and plant as OfficeScene.
type Item = 'shelf' | 'plant' | 'screen' | 'cabinet';
const art: Record<Item,()=>OfficePixels> = {
  shelf:()=>officeShelfPixels('#7d6858'),
  plant:()=>officePlantPixels('#b9684a'),
  screen:()=>officeScreenPixels(.86,.52,0),
  cabinet:()=>officeCabinetPixels('#d8b98f'),
};
const tiles = new Map<Item,HTMLCanvasElement>();

function tile(item: Item) {
  const existing=tiles.get(item);
  if(existing) return existing;
  const source=art[item]();
  const sheet=document.createElement('canvas');
  sheet.width=source.w;sheet.height=source.h;
  const ctx=sheet.getContext('2d')!;
  const image=ctx.createImageData(source.w,source.h);
  image.data.set(source.data);
  ctx.putImageData(image,0,0);
  tiles.set(item,sheet);
  return sheet;
}

export function furniture(c: Brush,item:Item,x:number,bottom:number,width:number,height?:number) {
  const im=tile(item);
  const w=Math.round(width),h=Math.round(height??width*im.height/im.width);
  c.imageSmoothingEnabled=false;
  c.drawImage(im,Math.round(x-w*.5),Math.round(bottom-h),w,h);
}

export function pot(c:Brush,x:number,y:number) {
  const im=tile('plant');
  c.imageSmoothingEnabled=false;
  c.drawImage(im,6,31,20,17,x-6,y-9,12,10);
}

export function officeScreen(c:Brush,x:number,y:number,width:number) {
  const w=Math.max(9,Math.round(width)), h=Math.round(w*.61);
  const a=Math.round(x-w*.5), b=Math.round(y-h-w*.19);
  const edge=Math.max(1,Math.round(w*.053));
  c.fillStyle='#373749';
  c.fillRect(Math.round(x-w*.18),y-edge,Math.round(w*.36),edge);
  c.fillRect(Math.round(x-edge),b+h,2*edge,y-b-h);
  c.fillStyle='#55597a';c.fillRect(a-edge,b-edge,w+edge*2,h+edge*2);
  c.fillStyle='#282a3e';c.fillRect(a-edge,b+h+edge,w+edge*2,edge);
  furniture(c,'screen',x,b+h,w,h);
}

