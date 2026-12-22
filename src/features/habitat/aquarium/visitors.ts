import type { OfficePixels } from '../../office/domain/officePixels.ts';
import { deriveOfficeWalkFrame, officeDefaultArt, officePoseEmpty } from '../../office/domain/officeSprite.ts';
import type { OfficeArt, OfficeFrameKey } from '../../office/domain/officeSprite.ts';
import type { OfficeFacing } from '../../../shared/officeLayout.ts';

/** Ephemeral presence only. A drawing stores its own author, never a roster of visitors. */
export interface Visitor {
  userId?: string;
  art: OfficeArt;
  frame: OfficeFrameKey;
  u: number;        // pane coordinates, left to right
  distance: number; // distance from the pane in office cells
  lift: number;
  visibility?: number;
  /** A colleague standing at the pane is still there. The viewer's own reflection can fade out. */
  stayVisible?: boolean;
}
type Source = () => Visitor[];
let live: ((now:number) => Visitor[]) | undefined;
let previewStart = -Infinity;
let previewId = '';

/** Real time, independent of tank speed. Remember only the previous frame's passers-by.
 * Their art objects are stable for each appearance, including the local player. */
export function passingVisitors(source: Source) {
  type Seen = { frame:OfficeFrameKey; u:number; distance:number; lift:number; last:number };
  // 두 계정이 같은 기본 그림을 써도 한 사람의 걸음이 다른 사람의 반사를 되살리지 않도록 한다.
  let previous = new Map<string | OfficeArt,Seen>();
  return (now:number) => {
    const next = new Map<string | OfficeArt,Seen>();
    const visible: Visitor[] = [];
    for (const visitor of source()) {
      const {art,frame,u,distance,lift} = visitor;
      const key = visitor.userId || art;
      const seen = previous.get(key);
      const changed = !seen || frame !== seen.frame || Math.abs(u-seen.u) > .001
        || Math.abs(distance-seen.distance) > .002 || Math.abs(lift-seen.lift) > .002;
      const pose = changed ? {frame,u,distance,lift,last:now} : seen;
      next.set(key,pose);
      const remaining = Math.max(visitor.stayVisible ? .61 : 0, Math.min(1, (5 - (now-pose.last))/1.4));
      if (remaining > 0) visible.push({...visitor,visibility:remaining*remaining*(3-2*remaining)});
    }
    previous = next;
    return visible;
  };
}

/** Bound for the lifetime of a visible Habitat in the office renderer only. */
export function watchVisitors(source: Source) {
  const read = passingVisitors(source);
  live = read;
  previewStart = -Infinity;
  return () => { if (live === read) live = undefined; };
}

/** Standalone demo only. The real office never inserts synthetic passers-by. */
export function previewVisitor(userId:string) {
  if (live) return;
  previewId=userId;
  previewStart = performance.now() / 1000;
}

function demo(t: number): Visitor[] {
  if (t < 0 || t > 7) return [];
  const still = t >= 2.6 && t < 4.4;
  const walked = t < 2.6 ? t : Math.max(2.6, t - 1.8);
  const frame = still ? 'D0' : (['R0','R1','R0','R2'] as const)[Math.floor(walked * 7) % 4];
  return [{ userId:previewId, art: officeDefaultArt(), frame, u: -.32 + walked * 1.64 / 5.2,
    distance: .8 + .35 * Math.cos(t * Math.PI / 3.5), lift: 0 }];
}

const cache = new WeakMap<OfficePixels, Map<number, HTMLCanvasElement>>();
function sprite({art, frame}: Visitor) {
  const facing = frame[0] as OfficeFacing;
  const pixels = officePoseEmpty(art[facing]) ? officeDefaultArt()[facing] : art[facing];
  let poses = cache.get(pixels);
  if (!poses) { poses = new Map(); cache.set(pixels, poses); }
  const step = Number(frame[1]) as 0 | 1 | 2;
  let sheet = poses.get(step);
  if (!sheet) {
    const {w,h,data} = deriveOfficeWalkFrame(pixels, facing, step);
    sheet = document.createElement('canvas');
    sheet.width = w;
    sheet.height = h;
    const brush = sheet.getContext('2d')!;
    const image = brush.createImageData(w,h);
    image.data.set(data);
    brush.putImageData(image,0,0);
    poses.set(step, sheet);
  }
  return sheet;
}

export function visibleVisitors(now:number):Visitor[] {
  return live ? live(now) : demo(now - previewStart);
}

/** Paint before fish and plants. Pixel steps refract at the waterline, below the same lighting pass. */
export function drawVisitors(c: CanvasRenderingContext2D, now: number, people:Visitor[]) {
  if (!people.length) return;
  const { width, height } = c.canvas;
  c.save();
  c.imageSmoothingEnabled = false;
  for (const person of people.sort((a,b) => b.distance - a.distance)) {
    const { u, distance, lift, frame } = person;
    const depth = Math.min(1, distance / 3.7);
    const sheet = sprite(person);
    const h = Math.round(height * (2.16 - depth * .93));
    const w = Math.round(h * sheet.width / sheet.height);
    const x = Math.round(width * u - w / 2);
    const y = Math.round(height * .41 - h * (.35 + lift / 1.5) - (frame[1] !== '0' ? h / 64 : 0));
    c.globalAlpha = .58 * (person.visibility ?? 1) * (1 - depth * depth) * Math.min(1, (u + .32)*5, (1.32 - u)*5);
    for (let row = 0; row < sheet.height; row++) {
      const top = Math.round(h * row / sheet.height);
      const dy = Math.round(h * (row+1) / sheet.height) - top;
      if (top + y >= height || top + y + dy <= 0) continue;
      const ripple = Math.round(Math.sin(now * 2.6 + top * .09) * (top+y < height * .2 ? 1.6 : .55));
      c.drawImage(sheet,0,row,sheet.width,1,x+ripple,y+top,w,dy);
    }
  }
  c.restore();
}
