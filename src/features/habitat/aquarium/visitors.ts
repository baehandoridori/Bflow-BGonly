import type { OfficePixels } from '../../office/domain/officePixels.ts';
import { OFFICE_SPRITE_H, deriveOfficeWalkFrame, officeDefaultArt, officePoseEmpty } from '../../office/domain/officeSprite.ts';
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
  /**
   * 지금 하는 동작과 시선이 담긴 그림(어항에서 보이는 방향). 없으면 art 로 그린다. face 는 비친 얼굴이 있는 창의 자리다(내 눈이 마우스를 따라간다).
   * stir 이 바뀌는 동안에는 가만히 서 있어도 내 모습이 사라지지 않는다. 그림은 같은 모습이면 같은 객체다.
   */
  look?(face: {x:number; y:number} | null): { pixels: OfficePixels; stir?: string } | null;
  /** look 의 그림(passingVisitors 가 채운다). */
  pixels?: OfficePixels;
}
type Source = () => Visitor[];
/** 유리의 자리(왼쪽 위 0,0 ~ 오른쪽 아래 1,1) → 창의 자리. */
export type PanePlace = (u:number, v:number) => {x:number; y:number};
let live: ((now:number, place?:PanePlace) => Visitor[]) | undefined;
let previewStart = -Infinity;
let previewId = '';

/** Real time, independent of tank speed. Remember only the previous frame's passers-by.
 * Their art objects are stable for each appearance, including the local player. */
export function passingVisitors(source: Source) {
  type Seen = { frame:OfficeFrameKey; u:number; distance:number; lift:number; last:number; stir:string; at:number; shown:number };
  // 두 계정이 같은 기본 그림을 써도 한 사람의 걸음이 다른 사람의 반사를 되살리지 않도록 한다.
  let previous = new Map<string | OfficeArt,Seen>();
  return (now:number, place?:PanePlace) => {
    const next = new Map<string | OfficeArt,Seen>();
    const visible: Visitor[] = [];
    for (const visitor of source()) {
      const {art,frame,u,distance,lift} = visitor;
      const key = visitor.userId || art;
      const seen = previous.get(key);
      const changed = !seen || frame !== seen.frame || Math.abs(u-seen.u) > .001
        || Math.abs(distance-seen.distance) > .002 || Math.abs(lift-seen.lift) > .002;
      const face = visitorFace(visitor);
      const look = visitor.look?.(!visitor.stayVisible && place ? place(face.u,face.v) : null);
      const stir = visitor.stayVisible ? '' : look?.stir ?? '';
      const last = changed || stir !== seen.stir ? now : seen.last;
      const remaining = Math.max(visitor.stayVisible ? .61 : 0, Math.min(1, (5 - (now-last))/1.4));
      const full = remaining > 0 ? remaining*remaining*(3-2*remaining) : 0;
      // 가만히 선 채 눈이나 손만 움직여 다시 나타날 때는 튀지 않게 0.3초에 걸쳐 짙어진다.
      const visibility = changed ? full : Math.min(full, seen.shown + (now-seen.at)/.3);
      next.set(key, changed ? {frame,u,distance,lift,last,stir,at:now,shown:visibility} : {...seen,last,stir,at:now,shown:visibility});
      if (visibility > 0) visible.push({...visitor,visibility,...(look ? {pixels:look.pixels} : {})});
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
function sprite({art, frame, pixels:acting}: Visitor) {
  const facing = frame[0] as OfficeFacing;
  const pixels = acting ?? (officePoseEmpty(art[facing]) ? officeDefaultArt()[facing] : art[facing]);
  let poses = cache.get(pixels);
  if (!poses) { poses = new Map(); cache.set(pixels, poses); }
  // 동작의 그림에는 걷는 다리까지 이미 그려져 있다.
  const step = acting ? 0 : Number(frame[1]) as 0 | 1 | 2;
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

export function visibleVisitors(now:number, place?:PanePlace):Visitor[] {
  return live ? live(now,place) : demo(now - previewStart);
}

/** 비친 사람의 키(수조 높이의 몇 배). 유리에서 멀수록 작다. */
const tall = (distance:number) => 2.16 - Math.min(1,distance/3.7)*.93;
/** 비친 얼굴의 자리. 아래 drawVisitors 가 그리는 몸의 위에서 3분의 1쯤이다. */
export function visitorFace({u,distance,lift}: Pick<Visitor,'u'|'distance'|'lift'>) {
  return { u, v: .41 - tall(distance)*(.03 + lift/1.5) };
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
    // 넓은 동작 그림(64×64 — 몸은 가운데 아래)은 몸의 크기와 발의 자리를 그대로 두고 양옆과 위로만 커진다.
    const body = Math.round(height * tall(distance)), h = Math.round(body * sheet.height / OFFICE_SPRITE_H);
    const w = Math.round(h * sheet.width / sheet.height);
    const x = Math.round(width * u - w / 2);
    const y = Math.round(height * .41 - body * (.35 + lift / 1.5) - (frame[1] !== '0' ? body / 64 : 0)) - (h - body);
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
