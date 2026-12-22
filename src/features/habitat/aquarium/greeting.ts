import type { Swimmer } from './model.ts';
import type { Visitor } from './visitors.ts';

export interface GreetingPose {
  x:number;
  y:number;
  face:number;
  greeting:boolean;
  /** 0 means hidden. Each pulse rises from 0 to 1. */
  heart:number;
}

type Motion = {
  artistId:string;
  x:number; y:number; vx:number; vy:number; face:number;
  lastSeen:number;
  pulseAt?:number;
};
const clamp = (n:number, a:number, b:number) => Math.max(a,Math.min(b,n));
const rows = [0,-1,1,-2,2];
const returnTime = 1.4;

// Start at either cheek, then fan out above and below. Reserve space for fish
// greeting other visitors too. Five rows give even a full tank room to gather.
function place(occupied:number[][], person:Visitor, id:number, gap:number, aspect:number, now:number):{x:number;y:number} {
  const center=clamp(person.u,.06,.94);
  let x=center, row=0, score=Infinity;
  const first=id%2 ? 1 : -1;
  for (let i=0;i<rows.length;i++) {
    const vertical=Math.abs(rows[i])*.15;
    if (vertical>=score) break;
    for (const side of [first,-first]) {
      let slot=clamp(center+side*gap*.57,.06,.94);
      const line=occupied[i];
      // Check neighbours in the direction of travel. Never collapse a whole
      // row onto the same point when the visitor reaches the edge of the pane.
      for (let j=0;j<line.length;j++) {
        const other=line[side>0 ? j : line.length-1-j];
        if (Math.abs(slot-other)<gap) slot=other+side*gap;
      }
      if (slot<.06 || slot>.94) continue;
      const cost=Math.abs(slot-center)*aspect+vertical;
      // Avoid flipping sides on rounding differences between equal distances.
      if (cost<score-.001) { score=cost; x=slot; row=i; }
    }
  }
  // Multiple visitors can fragment the remaining space into small gaps.
  // Only the last arrivals need to tuck in closer in this case.
  if (score===Infinity && gap>.015) return place(occupied,person,id,gap*.85,aspect,now);
  occupied[row].push(x);
  occupied[row].sort((a,b)=>a-b);
  return {
    x:x+Math.sin(now*2.2+id*3.3)*gap*.04,
    y:.44+rows[row]*.145-clamp(person.lift*.2,0,.025)+Math.sin(now*3.1+id*1.8)*.011,
  };
}

// Critically damped follow with a limited chase speed. Retain velocity when the
// visitor turns or leaves, so the fish curves around rather than teleporting.
function glide(m:Motion, x:number, y:number, dt:number) {
  const rate=14;
  const steps=Math.max(1,Math.ceil(dt*30));
  const h=dt/steps, decay=Math.exp(-rate*h);
  for (let i=0;i<steps;i++) {
    const dx=m.x-x, dy=m.y-y;
    const reach=Math.min(1,.145/Math.max(.001,Math.hypot(dx,dy*.75)));
    const ax=dx*reach, ay=dy*reach;
    const ux=(m.vx+rate*ax)*h, uy=(m.vy+rate*ay)*h;
    m.x+=ax*(decay-1)+ux*decay;
    m.y+=ay*(decay-1)+uy*decay;
    m.vx=(m.vx-rate*ux)*decay;
    m.vy=(m.vy-rate*uy)*decay;
  }
}

/** A local overlay in tank coordinates. The shared fish continue their normal
 * simulation underneath, including when the camera or simulation speed changes. */
export class GreetingSchool {
  private motions = new Map<number,Motion>();
  private lastFrame?:number;

  update(fish:readonly Swimmer[], visitors:readonly Visitor[], now:number, aspect:number):Map<number,GreetingPose> {
    const poses = new Map<number,GreetingPose>();
    const previous=this.lastFrame;
    const dt=clamp(now-(previous ?? now),0,1.6);
    this.lastFrame=now;
    if (!this.motions.size && !visitors.length) return poses;

    const people=new Map<string,Visitor>();
    for (const v of visitors) {
      if (!v.userId?.trim() || !(v.distance>=0 && v.distance<=2.55)
        || !(v.u>=-.24 && v.u<=1.24) || (v.visibility ?? 1)<.1) continue;
      const other=people.get(v.userId);
      if (!other || v.distance<other.distance) people.set(v.userId,v);
    }
    const count=fish.reduce((n,f)=>n+(f.art && f.artistId && people.has(f.artistId) ? 1 : 0),0);
    if (!count && !this.motions.size) return poses;
    const occupied=rows.map(()=>[] as number[]);
    const gap=Math.min(.18/aspect,.82/Math.max(2,Math.ceil(count/rows.length)));
    for (const f of fish) {
      if (!f.art || !f.artistId) continue;
      let m=this.motions.get(f.id);
      if (m && m.artistId!==f.artistId) m=undefined;
      const person=people.get(f.artistId);
      // A small hysteresis band keeps a visitor hovering near the boundary
      // from constantly restarting the welcome.
      const greeting=!!person && ((m!==undefined && m.lastSeen===previous) ||
        (person.distance<=2.2 && person.u>=-.14 && person.u<=1.14));
      if (!m && !greeting) continue;
      const fresh=!m;
      if (!m) {
        m={artistId:f.artistId,x:f.x,y:f.y,vx:f.vx,vy:f.vy,face:f.face,lastSeen:now};
        this.motions.set(f.id,m);
      }
      if (greeting) m.lastSeen=now;
      const away=now-m.lastSeen;
      if (away>=returnTime) continue;

      const goal=greeting ? place(occupied,person,f.id,gap,aspect,now) : f;
      const elapsed=fresh ? 0 : dt;
      glide(m,goal.x,goal.y,elapsed);
      const turn=Math.abs(m.vx)>.055 ? m.vx : greeting ? person.u-m.x : f.face;
      if (Math.abs(turn)>.004) m.face+=clamp(Math.sign(turn)-m.face,-elapsed*11,elapsed*11);
      let heart=0;
      if (greeting) {
        const distance=Math.hypot((goal.x-m.x)*aspect,goal.y-m.y);
        if (distance<.085) m.pulseAt ??= now+.05+(f.id%5)*.055;
        if (m.pulseAt!==undefined && now>m.pulseAt) {
          const progress=(now-m.pulseAt)%(4.4+(f.id%9)*.16);
          if (progress<1) heart=progress;
        }
      } else {
        m.pulseAt=undefined;
        // Match even a rapidly moving simulation exactly before dropping the overlay.
        const t=clamp((away-.6)/(returnTime-.6),0,1);
        const blend=1-Math.pow(1-t*t*(3-2*t),elapsed*8);
        m.x+=(f.x-m.x)*blend;
        m.y+=(f.y-m.y)*blend;
        m.face+=(f.face-m.face)*blend;
      }
      poses.set(f.id,{x:m.x,y:m.y,face:m.face,greeting,heart});
    }
    for (const id of this.motions.keys()) if (!poses.has(id)) this.motions.delete(id);
    return poses;
  }
}
