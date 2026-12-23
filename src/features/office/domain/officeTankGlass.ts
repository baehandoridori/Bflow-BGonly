import { officeAquariumPixels } from './officeFurnitureArt.ts';
import { createOfficePixels, type OfficePixels } from './officePixels.ts';
import type { Swimmer } from '../../habitat/aquarium/model.ts';
import { ADULT_TICKS, DOLPHIN, JUVENILE_TICKS } from '../../habitat/aquarium/growth.ts';
import { fishFrame } from '../../habitat/aquarium/fish.ts';
import { paintedFrame } from '../../habitat/aquarium/painting.ts';

interface Pass {
  id: number;
  frames: OfficePixels[];
  phase: number;
  speed: number;
  lane: number;
  focus: boolean;
  x: number;
  z: number;
  y: number;
  facing: number;
  image: OfficePixels;
}

// A single strip per appearance. Hand drawings belong only to the current roster.
// Mirror on the way into the small texture, without building a second set of poses.
function strip(f: Swimmer) {
  const frames: OfficePixels[] = [];
  for (let pose = 0; pose < 3; pose++) {
    frames.push(f.art ? paintedFrame(f.art, pose, false)
      : fishFrame(f.kind, f.id % 2 === 0, f.age < ADULT_TICKS, pose, false, f.age));
  }
  if (f.art) frames.push(paintedFrame(f.art, 1, false, true));
  return frames;
}

function stamp(pane: OfficePixels, p: Pass, side: boolean, density: number) {
  const { image } = p;
  const depth = side ? p.x : p.z;
  const front = (depth + 1) * .5;
  const heading = side ? -p.x : p.z;
  const portrait = p.focus && !side;
  const scale = portrait ? 1 : (.46 + .54 * front) * density * (side ? .77 : 1);
  // Faces narrow as the swimmer turns. Use nearest texels so the painted eye stays sharp.
  const w = Math.max(1, Math.round(image.w * scale * (.65 + .35 * Math.min(1, Math.abs(heading)*3))));
  const h = Math.max(1, Math.round(image.h * scale));
  const u = side ? p.z : p.x;
  const left = Math.max(0, Math.min(pane.w-w, Math.round((pane.w-w)*.5 + u*(pane.w*.45-w*.36))));
  const top = Math.round(p.y - h * .5 - (1 - front)*2);
  const flip = heading * p.facing < 0;
  const alpha = portrait ? 1 : .39 + .61 * front;
  const src = image.data, dest = pane.data;
  for (let y = 0; y < h; y++) {
    if (y+top < 2 || y+top >= pane.h-3) continue;
    const row = Math.floor((y+.5) * image.h / h) * image.w;
    for (let x = 0; x < w; x++) {
      const col = Math.floor((x+.5) * image.w / w);
      const a = (row + (flip ? image.w-1-col : col)) * 4;
      if (!src[a+3]) continue;
      const b = ((top + y) * pane.w + left + x) * 4;
      dest[b] += (src[a] - dest[b])*alpha;
      dest[b+1] += (src[a+1] - dest[b+1])*alpha;
      dest[b+2] += (src[a+2] - dest[b+2])*alpha;
    }
  }
}

// One pair of reusable images per office, independent of the number of stands.
// These short, visually spaced paths have no effect on growth, care or the saved tank.
export class OfficeTankGlass {
  private readonly base = { front: officeAquariumPixels(), side: officeAquariumPixels(true) };
  private readonly result = {
    front: createOfficePixels(this.base.front.w, this.base.front.h),
    side: createOfficePixels(this.base.side.w, this.base.side.h),
  };
  private school: Pass[] = [];
  private density = 1;

  setFish(fish: readonly Swimmer[]) {
    const shared = new Map<number, OfficePixels[]>();
    const featured = fish.filter(f => f.art).slice(-3);
    const rest = fish.filter(f => !featured.includes(f));
    const n = rest.length;
    this.density = Math.min(1, Math.sqrt(14/Math.max(1,n)));
    this.school = [...rest,...featured].map((f, i) => {
      const stage = f.age >= ADULT_TICKS ? 2 : f.kind === DOLPHIN && f.age >= JUVENILE_TICKS ? 1 : 0;
      const key = f.kind * 6 + stage * 2 + (f.id % 2);
      const frames = f.art ? strip(f) : shared.get(key) ?? strip(f);
      if (!f.art) shared.set(key, frames);
      const focus = i >= n;
      const lane = (focus ? i-n+1 : i) % 3;
      const count = Math.max(1, Math.ceil((n-lane)/3));
      const phase = focus ? (i-n)*2.08 : Math.PI*2*(Math.floor(i/3)+.24+lane*.29)/count;
      return { id:f.id, frames, phase, focus, lane, speed:focus ? .39 : .24+.047*lane,
        x:0, z:0, y:0, facing:lane === 1 && !focus ? -1 : 1, image:frames[0] };
    });
  }

  /** n 번째로 고른 물고기가 지금 유리 너머 어디에 있나(고양이가 눈으로 좇는다): 가로 · 앞으로 -1~1, 높이는 0(바닥)~1(수면). 빈 수조면 null. */
  swimmer(n: number): { x: number; z: number; up: number } | null {
    const p = this.school[n % Math.max(1, this.school.length)];
    return p ? { x: p.x, z: p.z, up: 1 - p.y / this.base.front.h } : null;
  }

  paint(nowMs: number) {
    const {front, side} = this.result;
    front.data.set(this.base.front.data);
    side.data.set(this.base.side.data);
    const time = nowMs / 1000;
    for (const p of this.school) {
      const t = p.phase + time*p.speed*p.facing + .055*Math.sin(time*1.62+p.id);
      p.x = Math.sin(t);
      p.z = Math.cos(t);
      p.y = 12 + p.lane*11 + Math.sin(time*1.21+p.id)*1.7 + Math.cos(t*2+p.id)*1.3;
      const beat = Math.floor(time*6) + p.id;
      const pose = beat % 4;
      p.image = p.frames.length > 3 && beat % 31 === 0 ? p.frames[3] : p.frames[pose === 3 ? 1 : pose];
    }
    // Paint the back school first, then the front school, then the most recent drawings.
    for (let layer = 0; layer < 3; layer++) for (const p of this.school) {
      if ((p.focus ? 2 : p.z < 0 ? 0 : 1) === layer) stamp(front,p,false,this.density);
      if ((p.focus ? 2 : p.x < 0 ? 0 : 1) === layer) stamp(side,p,true,this.density);
    }
    return this.result;
  }
}
