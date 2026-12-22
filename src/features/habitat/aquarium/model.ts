import { Castle, Brush, Droplets, Eraser, Fan, Fish, Lamp, Lightbulb, ScanEye, Sprout, Waves, Wind, Sparkles, Mountain, Shell, Flame, Monitor, Leaf } from 'lucide-react';
import { cellContents, center, hasKelp, inCell, kelpColumns, originalKelp, ROWS, validCell, type FloorCell, type FloorRow } from './floor.ts';
import type { Action, Model, Stat } from '../types.ts';
import { cleanFishName, validPainting, type FishPainting } from './painting.ts';
import { ADULT_TICKS, DOLPHIN, JUVENILE_TICKS } from './growth.ts';

// Species numbers are part of the saved tank. Keep the original five first.
export const species = [
  '네온테트라', '구피', '엔젤피시', '디스커스', '코리도라스',
  '상어', '돌고래', '흰동가리', '블루탱', '나비고기',
  '복어', '비단잉어', '베타', '금붕어', '쏠배감펭',
  '가오리', '고래상어', '범고래', '해마', '아귀',
  '바다거북', '문어', '만다린피시', '청새치', '잎해룡', '갑오징어', '달해파리', '개복치',
] as const;
const speeds = [
  .061, .056, .031, .033, .044,
  .073, .092, .057, .066, .045,
  .037, .048, .034, .042, .028,
  .047, .038, .071, .022, .029,
  .035, .028, .052, .095, .024, .048, .018, .033,
];
export { ADULT_TICKS, DOLPHIN, JUVENILE_TICKS };
export const MAX_FISH = 40;
const AUTO_BIRTH_LIMIT = 24;
export interface Swimmer {
  id: number; kind: number; age: number;
  name?: string; art?: FishPainting; artist?: string; artistId?: string;
  x: number; y: number; vx: number; vy: number;
  targetX: number; targetY: number; until: number;
  full: number; face: number; bite: number;
}
interface Flake { x: number; y: number; born: number }
export const terrain = ['arch','terrace','coral','vent','study'] as const;
export type Terrain = typeof terrain[number];
export type Ornament = {x:number; kind:'lamp'|'plant'|'kelp'|Terrain; level?:number; row?:FloorRow};
export const isTerrain = (kind:unknown):kind is Terrain => terrain.some(tool=>tool===kind);
export const isLandscaping = (tool:string) => isTerrain(tool) || tool==='erase' || tool==='plant' || tool==='kelp' || tool==='lantern';
export function floorOrnament(tool:string,cell:FloorCell,level=2):Ornament | undefined {
  const kind=tool==='lantern'?'lamp':tool;
  if(!isTerrain(kind) && kind!=='plant' && kind!=='kelp' && kind!=='lamp') return;
  const o:Ornament={x:center(cell),row:cell.row,kind};
  if (kind==='terrace') o.level=[1,2,3].includes(level)?level:2;
  return o;
}
export const tier = (y:number)=>y<.52?3:y<.73?2:1;
interface Wave { x: number; y: number; born: number; kind: 'ring' | 'meal' | 'water' | 'birth'; grew?: number }
export interface Tank {
  seed: number; ticks: number; serial: number; fish: Swimmer[];
  food: Flake[]; decor: Ornament[]; waves: Wave[];
  clearedKelp?: number;
  pump: boolean; filter: boolean; lamp: boolean;
  water: number; oxygen: number; pearls: number; care: number;
  adopted: number;
}
export function displayName(f: Swimmer): string {
  return f.name ?? (f.art ? '그림 물고기' : species[f.kind]) + ' ' + f.id;
}
export function growthLabel(f: Swimmer): string {
  if (f.age >= ADULT_TICKS) return '';
  if (f.kind === DOLPHIN) return f.age < JUVENILE_TICKS ? '아기' : '어린';
  return f.kind === 17 ? '새끼' : '치어';
}
function validName(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && v.trim() === v && cleanFishName(v) === v;
}
// Keep the original artist on the fish, independent of the nickname or the
// last person to save the tank. Older drawings have no known artist.
function artistName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const clean = value.replace(/[\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu,'').trim();
  return Array.from(clean).slice(0,100).join('').trimEnd() || undefined;
}
// Office IDs are opaque. Never shorten or derive one from a possibly shared display name.
function validArtistId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.trim() === value
    && Array.from(value).length <= 200 && !/[\p{Cc}\p{Cs}\u2028-\u202e\u2066-\u2069]/u.test(value);
}
const HEALTHY_TICKS = 450;
const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));
function random(t: Tank) {
  t.seed = (Math.imul(t.seed, 1664525) + 1013904223) >>> 0;
  return t.seed / 4294967296;
}
const at = (x: number, y: number, p: {x: number; y: number}) => Math.hypot(x - p.x, (y - p.y) * .55);
function chooseRoute(t: Tank, f: Swimmer) {
  f.targetX = .08 + .84 * random(t);
  f.targetY = f.kind === 4 ? .76 + random(t) * .1 : .16 + .55 * random(t);
  f.until = t.ticks + Math.round(25 + 55 * random(t));
  if (cruiser(f.kind)) {
    // Long passes and slow, broad turns for the larger visitors.
    f.targetX = f.x > .5 ? .13 : .87;
    f.targetY = f.kind === DOLPHIN ? .18 + random(t) * .28 : .28 + random(t) * .36;
    f.until = t.ticks + 240;
  }
  if (f.kind === 15 || f.kind === 19 || f.kind===21) f.targetY = .59 + random(t) * .21;
  if (f.kind === 18 || f.kind===24 || f.kind===26) f.targetX = clamp(f.x + (random(t) - .5) * .28,.11,.89);
  if(f.kind===26) f.targetY=.16+random(t)*.27;
}
function cruiser(k: number) { return k === 5 || k === DOLPHIN || k === 16 || k === 17 || k === 23; }
function big(k: number) { return k === 2 || k === 3 || k === 14 || k === 15 || k === 18 || k===20 || k===24 || k===27; }
function surfaceLimit(kind: number) {
  return kind === 2 || kind === 18 ? .157 : big(kind) || cruiser(kind) ? .117 : .09;
}
function addFish(t: Tank, kind: number, x: number, y: number, juvenile: boolean) {
  const f: Swimmer = {
    kind, id: ++t.serial, x, y: Math.max(y,surfaceLimit(kind)), age: juvenile ? 0 : ADULT_TICKS,
    vx: x > .5 ? -.025 : .025, vy: 0, face: x > .5 ? -1 : 1, bite: 0,
    full: juvenile ? 85 : 42 + random(t) * 36, targetX: 0, targetY: 0, until: 0,
  };
  chooseRoute(t, f);
  t.fish.push(f);
  return f;
}
function create(seed: number, preset: string): Tank {
  const dirty = preset === 'rescue';
  const t: Tank = {
    seed: seed >>> 0, ticks: 0, serial: 0, fish: [], food: [], waves: [],
    decor: [{ kind: 'lamp', x: .71 }, { kind: 'plant', x: .226 }],
    pump: !dirty, filter: !dirty, lamp: true, water: dirty ? 28 : 95,
    oxygen: dirty ? 21 : 92, pearls: 0, care: 0, adopted: 0,
  };
  if (preset === 'lagoon') {
    t.decor.push({kind:'arch',x:.351},{kind:'coral',x:.814},{kind:'vent',x:.61});
    // Reserve open water between the shoal, reef dwellers and larger swimmers.
    [
      [0,.22,.32], [0,.28,.27], [0,.32,.34], [0,.27,.40], [0,.36,.29],
      [5,.73,.42], [DOLPHIN,.52,.22], [7,.36,.53], [7,.29,.60], [8,.55,.51],
      [9,.66,.67], [10,.48,.70], [12,.80,.23], [15,.42,.81], [18,.17,.64],
      [1,.81,.57], [2,.44,.38], [4,.58,.83], [20,.17,.215], [21,.74,.765], [22,.625,.296],
    ].forEach(([k,x,y]) => addFish(t,k,x,y,k === DOLPHIN));
    return t;
  }
  const school = preset === 'nursery';
  [
    [0,.24,.38], [0,.30,.33], [0,.34,.40], [0,.29,.46], [0,.38,.35],
    [1,.71,.23], [1,.78,.36], [1,.34,.66],
    [2,.51,.36], [2,.64,.55], [3,.49,.61], [3,.19,.57],
    [4,.41,.83], [4,.54,.80],
  ].forEach(([k,x,y],i) => addFish(t,k,x,dirty ? .105 + .025 * (i % 3) : y, school && i % 2 === 0));
  if (school) {
    t.care = HEALTHY_TICKS - 70;
    t.fish.forEach(f => { f.full = 93; });
  }
  return t;
}
function wave(t: Tank, kind: Wave['kind'], x: number, y: number, grew?: number) {
  if (t.waves.length >= 12) t.waves.shift();
  const ripple: Wave = {kind, x, y, born: t.ticks};
  if (grew !== undefined) ripple.grew = grew;
  t.waves.push(ripple);
}

export function behavior(t: Tank, f: Swimmer, greeting=false) {
  if (greeting) return '그려 준 사람을 반기는 중';
  if (t.oxygen < 30) return '수면에서 숨 고르는 중';
  if (f.bite > 0) return '오물오물';
  if (f.full < 92 && t.food.length) return '먹이 따라가는 중';
  if (f.full < 28) return '배고파요';
  if (t.water < 40) return '탁한 물에 지쳤어요';
  if (f.kind === 4) return '모래 탐색 중';
  if (f.kind === 0) return '무리 지어 수영 중';
  if (f.kind === DOLPHIN) return f.vy < 0 ? '수면으로 솟아오르는 중' : '물살을 타고 잠수 중';
  if (cruiser(f.kind)) return '수조를 가로지르는 중';
  if (f.kind === 15) return '바닥 위를 날아가는 중';
  if (f.kind === 18) return '물결에 몸을 맡기는 중';
  if (f.kind === 19) return '등불을 흔드는 중';
  if (f.kind === 20) return '앞발로 물살을 젓는 중';
  if (f.kind === 21) return '바위틈을 탐색 중';
  if (f.kind === 26) return '물결을 따라 떠오르는 중';
  return '느긋하게 헤엄치는 중';
}

function swim(t: Tank, f: Swimmer) {
  const large = cruiser(f.kind);
  if (f.kind === DOLPHIN && (f.age + 1 === JUVENILE_TICKS || f.age + 1 === ADULT_TICKS)) {
    wave(t,'birth',f.x,f.y,f.id);
  }
  f.age = Math.min(f.age + 1, ADULT_TICKS);
  f.bite = Math.max(0, f.bite - 1);
  f.full = clamp(f.full - .022);
  if (t.ticks >= f.until || (large ? Math.abs(f.targetX - f.x) : at(f.targetX, f.targetY, f)) < .045) chooseRoute(t,f);

  let x = f.targetX, y = f.targetY, nearest = Infinity;
  if (f.kind === DOLPHIN) y += .135 * Math.sin(t.ticks * .079 + f.id);
  else if (large) y += .05 * Math.sin(t.ticks * .04 + f.id);
  else if (f.kind===26 || f.kind===24) y += .075*Math.sin(t.ticks*.128+f.id);
  const gasping = t.oxygen < 30;
  if (gasping) {
    y = surfaceLimit(f.kind) + .012 * (f.id % 3);
    x = f.x + (f.face > 0 ? .04 : -.04);
  } else if (f.full < 92 && !f.bite) {
    let index = -1;
    for (let i = 0; i < t.food.length; i++) {
      const d = at(f.x, f.y, t.food[i]);
      if (d < nearest) { index = i; nearest = d; }
    }
    if (index >= 0) {
      const flake = t.food[index];
      x = flake.x;
      y = flake.y;
      if (nearest < (large ? .048 : .027) || (f.y <= surfaceLimit(f.kind) && Math.abs(f.x - flake.x) < .022 && flake.y < f.y)) {
        t.food.splice(index, 1);
        f.full = clamp(f.full + 33);
        f.bite = 9;
        wave(t,'meal', x, y);
      }
    }
  }
  const feeding = Number.isFinite(nearest);
  const targetSpeed = (gasping ? .065 : feeding ? .17 : speeds[f.kind])
    * (t.water < 35 ? .72 : 1) * (f.bite ? .2 : 1);
  const d = Math.max(.05, Math.hypot(x - f.x, (y - f.y) * .62));
  let sx = (x - f.x) * targetSpeed / d;
  let sy = (y - f.y) * targetSpeed / d + .006 * Math.sin(t.ticks * .22 + f.id * 4);
  if (large && !gasping && !feeding) {
    sy = clamp((y - f.y) * .78,-.15,.15);
  }
  let cx = 0, cy = 0, n = 0;
  for (const g of t.fish) {
    if (g.id === f.id) continue;
    const dx = f.x - g.x, dy = f.y - g.y;
    if (f.kind === 0 && g.kind === 0 && !feeding && !gasping) {
      cx += g.x - f.x + g.vx * 1.5;
      cy += g.y - f.y + g.vy * 1.5;
      n++;
    }
    // A full tank may catch up 6,000 ticks when someone joins the room.
    // Only nearby neighbours need a distance calculation for separation.
    const gap = large || cruiser(g.kind) ? .125 : big(f.kind) || big(g.kind) ? .105 : .069;
    if (Math.abs(dx) >= gap || Math.abs(.55 * dy) >= gap) continue;
    const dist = Math.max(.0001, Math.hypot(dx, .55 * dy));
    if (dist < gap) {
      const repel = (gap - dist) * (feeding ? .55 : large && !cruiser(g.kind) ? .72 : 2.1) / dist;
      sx += dx * repel;
      sy += dy * repel;
    }
  }
  if (n) {
    sx = sx * .55 + clamp(cx / n * .62,-.075,.075);
    sy = sy * .55 + clamp(cy / n * .62,-.075,.075);
  }
  // A finger tap produces a local, fading startle response.
  for (const w of t.waves) if (w.kind === 'ring') {
    const force = clamp(1 - at(w.x,w.y,f) / .22, 0, 1) * Math.max(0, 1 - (t.ticks - w.born) / 12);
    sx += Math.sign(f.x - w.x) * force * .30;
    sy += Math.sign(f.y - w.y) * force * .32;
  }
  const turn = large && !feeding ? .135 : .22;
  const margin = large ? .088 : .058;
  f.vx = clamp(f.vx + (sx - f.vx) * turn, -.20,.20);
  f.vy = clamp(f.vy + (sy - f.vy) * turn, -.29,.29);
  f.x = clamp(f.x + f.vx * .1, margin, 1 - margin);
  f.y = clamp(f.y + f.vy * .1, surfaceLimit(f.kind), f.kind === 2 || f.kind === 18 ? .79 : .865);
  if ((f.x === margin && f.vx < 0) || (f.x === 1 - margin && f.vx > 0)) f.vx *= -1;
  const direction = Math.abs(f.vx) > .006 ? Math.sign(f.vx) : f.face >= 0 ? 1 : -1;
  f.face = clamp(f.face + direction * .5, -1, 1);
}

function tick(t: Tank) {
  t.ticks++;
  t.waves = t.waves.filter(w => t.ticks - w.born < 22);
  const load = t.fish.length <= 14 ? t.fish.length / 14 : 1 + (t.fish.length - 14) / 36;
  const plants = t.decor.filter(o => o.kind === 'plant' || o.kind === 'kelp').length;
  // Extra pellets and crowding raise the load on the filter and the aerator.
  t.water = clamp(t.water + (t.filter ? .16 * (1 - t.water / 120) : 0) - .036 * load - t.food.length * .003);
  t.oxygen = clamp(t.oxygen + (t.pump ? .22 * (1 - t.oxygen / 145) : 0)
    + Math.min(.04, plants * .008) - .056 * load - .0006 * (100 - t.water));
  for (const p of t.food) {
    p.y = Math.min(.866, p.y + .0035 + .001 * Math.sin(p.x * 32));
    p.x = clamp(p.x + .0006 * Math.sin(t.ticks * .18 + p.y * 5), .06,.94);
  }
  t.food = t.food.filter(p => {
    if (t.ticks - p.born < 270) return true;
    t.water = clamp(t.water - 1.8);
    return false;
  });
  for (const f of t.fish) swim(t,f);

  if (t.ticks % 10 === 0 && t.water > 64 && t.oxygen > 59 && fullness(t) >= 62) {
    t.care += 10;
    if (t.care >= HEALTHY_TICKS) {
      t.care = 0;
      t.pearls++;
      const spawn = t.fish.length < AUTO_BIRTH_LIMIT;
      if (spawn) addFish(t, (t.pearls - 1) % species.length, .49, .77, true);
      wave(t, spawn ? 'birth' : 'meal', .49,.81);
    }
  }
}
const fullness = (t: Tank) => Math.round(t.fish.reduce((sum,f) => sum + f.full,0) / t.fish.length);
const nextSpecies = (t: Tank) => (t.adopted + 5) % species.length;
export function nearestDecoration(t:Tank,x:number,distance:number) {
  let nearest=-1;
  t.decor.forEach((o,i)=>{
    const d=Math.abs(o.x-x);
    if(d<distance) { nearest=i;distance=d; }
  });
  return nearest;
}
function act(t: Tank, action: Action) {
  const {tool,cell} = action;
  if (cell!==undefined && !validCell(cell)) return '바닥 칸을 다시 골라 주세요';
  if (cell && action.expected!==undefined && action.expected!==cellContents(t,cell))
    return '다른 사람이 이 칸을 바꿨어요. 다시 골라 주세요';
  const switchTo = (current: boolean) => action.value === undefined ? !current : action.value === 1;
  const x = Number.isFinite(action.x) ? clamp(action.x!, .06,.94) : .5;
  const y = Number.isFinite(action.y) ? clamp(action.y!, .08,.87) : .45;
  switch (tool) {
    case 'feed':
      if (t.food.length > 24) return '먹이가 충분해요. 남은 먹이는 물을 탁하게 만들어요';
      for (let i = 0; i < 6; i++) {
        t.food.push({x: clamp(x + (random(t) - .5) * .14,.06,.94), y:.045 + random(t) * .05, born: t.ticks});
      }
      if (t.oxygen < 30) return '숨을 고르느라 먹이를 먹지 못해요. 산소를 공급해 주세요';
      return fullness(t) > 85 ? '배가 불러서 먹이가 남을 수 있어요' : '먹이를 뿌렸어요. 물고기들이 찾아올 거예요';
    case 'tap':
      wave(t,'ring',x,y);
      return '톡! 기포를 따라 물결이 퍼져요';
    case 'pump': t.pump = switchTo(t.pump); return t.pump ? '산소를 공급해요' : '산소 공급을 멈췄어요';
    case 'filter': t.filter = switchTo(t.filter); return t.filter ? '여과기를 켰어요' : '여과기를 껐어요';
    case 'lamp': t.lamp = switchTo(t.lamp); return t.lamp ? '수조등을 켰어요' : '수조등을 껐어요';
    case 'replace':
      t.water = clamp(t.water + (100 - t.water) * .5);
      t.oxygen = clamp(t.oxygen + (100 - t.oxygen) * .32);
      wave(t,'water',.5,.04);
      return '물을 절반 갈았어요. 물이 맑아지고 산소도 올라가요';
    case 'clean': {
      const n = t.food.length;
      t.food = [];
      t.water = clamp(t.water + 14);
      wave(t,'water',.5,.82);
      return n ? '남은 먹이를 걷어내고 이끼를 닦았어요' : '유리벽의 이끼를 닦았어요';
    }
    case 'edgeKelp': {
      if (!action.value) {
        t.clearedKelp=63;
        return '양쪽에 처음부터 있던 긴 해초를 정리했어요';
      }
      t.clearedKelp=kelpColumns.reduce((bits,col,i)=>inCell(t,{row:0,col})<0 ? bits : bits|(1<<i),0);
      return '빈칸에 원래 해초를 다시 심었어요';
    }
    case 'plant': case 'kelp': case 'lantern': case 'vent': case 'coral': case 'arch': case 'terrace': case 'study': {
      const kind = tool === 'lantern' ? 'lamp' : tool;
      const index = cell ? inCell(t,cell) : nearestDecoration(t,x,.044);
      if (index < 0 && t.decor.length >= 12) return '장식을 하나 치운 뒤 다시 놓아 주세요';
      const o: Ornament = cell ? floorOrnament(tool,cell,action.value)! : {x,kind};
      if (kind==='terrace' && !cell) o.level=tier(y);
      const original=cell ? originalKelp(cell) : -1;
      if (hasKelp(t,original)) t.clearedKelp=(t.clearedKelp??0)|(1<<original);
      if (index < 0) t.decor.push(o); else t.decor[index] = o;
      if (kind==='kelp') return '긴 해초를 심었어요. 산소가 조금씩 늘어나요';
      if (kind==='terrace') return o.level+'층 바위를 쌓았어요';
      if (kind==='arch') return '조개가 붙은 바위문을 놓았어요';
      if (kind==='vent') return '열수구에서 보글보글 기포가 올라와요';
      if (kind==='study') return '작은 사무실을 옮겨 놓았어요. 책상 사이로 물고기들이 지나다녀요';
      if (kind==='coral') return '부채산호를 옮겨 심었어요';
      return kind === 'plant' ? '수초를 심었어요. 산소가 조금씩 늘어나요' : '물속에 등불을 놓았어요. 밤에 더 환해져요';
    }
    case 'erase': {
      const best = cell ? inCell(t,cell) : nearestDecoration(t,x,.057);
      const original=cell ? originalKelp(cell) : -1;
      if (best<0 && hasKelp(t,original)) {
        t.clearedKelp=(t.clearedKelp??0)|(1<<original);
        return '가장자리의 긴 해초를 치웠어요';
      }
      if (best < 0) return '빈칸이에요. 장식이 있는 칸을 눌러 주세요';
      t.decor.splice(best, 1);
      return '장식을 치웠어요';
    }
    case 'rename': {
      const fish = t.fish.find(f => f.id === action.id);
      if (!fish) return '이 물고기를 찾을 수 없어요';
      if (typeof action.name !== 'string') return '이름을 적어 주세요';
      const name = action.name.trim();
      if (!name) {
        delete fish.name;
        return '기본 이름으로 돌아왔어요';
      }
      if (!validName(name)) return '이름은 한 줄로 12자까지 적을 수 있어요';
      fish.name = name;
      return '새 이름은 ' + name + '!';
    }
    case 'release': {
      if (t.fish.length <= 1) return '수조에 한 마리는 남겨 주세요';
      const index = t.fish.findIndex(f => f.id === action.id);
      if (index < 0) return '이 물고기를 찾을 수 없어요';
      const [fish] = t.fish.splice(index,1);
      wave(t,'ring',fish.x,fish.y);
      return displayName(fish) + ' · 바다로 보내 줬어요';
    }
    case 'paint':
    case 'adopt': {
      if (t.fish.length >= MAX_FISH) return '수조가 가득 찼어요';
      const name = typeof action.name === 'string' ? action.name.trim() : '';
      if (name && !validName(name)) return '이름은 한 줄로 12자까지 적을 수 있어요';
      const painted = tool === 'paint';
      const k = painted ? 1 : action.value ?? nextSpecies(t);
      if (!count(k) || k >= species.length) return '입양할 물고기를 골라 주세요';
      if (painted && !validPainting(action.art)) return '그림을 확인해 주세요';
      if (painted && action.artistId !== undefined && !validArtistId(action.artistId)) return '그린 사람의 계정을 확인해 주세요';
      const fish = addFish(t,k,x,y,!painted);
      if (name) fish.name = name;
      if (painted && action.art) {
        fish.art = { pixels: action.art.pixels, parts: action.art.parts };
        const artist = artistName(action.artist);
        if (artist) fish.artist = artist;
        if (action.artistId !== undefined) fish.artistId = action.artistId;
      }
      wave(t,'birth',x,y);
      t.adopted++;
      if (painted) return displayName(fish) + ' · 직접 그린 물고기가 헤엄쳐요!';
      return (name || species[k]) + ' · 새 식구가 왔어요. 2분 뒤에 다 자라요';
    }
    default: return '';
  }
}
const meter = (label: string, n: number): Stat => ({
  label, value: Math.round(n) + '%', tone: n < 30 ? 'bad' : n < 60 ? 'warn' : 'good',
});
const finite = (a: number, b: number) => (n: number) => Number.isFinite(n) && n >= a && n <= b;
const unit = finite(0,1), percent = finite(0,100);
const count = (x: number) => Number.isSafeInteger(x) && x >= 0;
const pos = (p: Flake | Wave | Swimmer) => p && unit(p.x) && unit(p.y);
export function valid(input: unknown): input is Tank {
  const t = input as Tank;
  return !!t && [t.ticks,t.seed,t.pearls,t.adopted,t.care,t.serial].every(count)
    && t.seed <= 0xffffffff && t.care < HEALTHY_TICKS
    && [t.oxygen,t.water].every(percent) && [t.pump,t.filter,t.lamp].every(v => typeof v === 'boolean')
    && Array.isArray(t.fish) && t.fish.length > 0 && t.fish.length <= MAX_FISH
    && t.fish.every(f => pos(f) && count(f.id) && f.id > 0 && f.id <= t.serial && count(f.kind) && f.kind < species.length && count(f.age) && f.age <= ADULT_TICKS
      && (f.name === undefined || validName(f.name))
      && (f.art === undefined || (f.kind === 1 && validPainting(f.art)))
      && (f.artist === undefined || (f.art && artistName(f.artist) === f.artist))
      && (f.artistId === undefined || (f.art && validArtistId(f.artistId)))
      && count(f.bite) && f.bite <= 9 && count(f.until) && percent(f.full) && unit(f.targetX) && unit(f.targetY)
      && [f.vx,f.vy,f.face].every(finite(-1,1)))
    && t.serial >= t.fish.length && new Set(t.fish.map(f => f.id)).size === t.fish.length
    && Array.isArray(t.food) && t.food.length <= 30 && t.food.every(f => pos(f) && count(f.born) && f.born <= t.ticks)
    && Array.isArray(t.waves) && t.waves.length <= 12
    && t.waves.every(w => pos(w) && count(w.born) && w.born <= t.ticks && ['ring','meal','water','birth'].includes(w.kind)
      && (w.grew === undefined || (count(w.grew) && w.grew <= t.serial)))
    && Array.isArray(t.decor) && t.decor.length <= 12
    && (t.clearedKelp===undefined || (count(t.clearedKelp) && t.clearedKelp<=63))
    && t.decor.every(o => o && unit(o.x) && (o.kind === 'lamp' || o.kind === 'plant' || o.kind === 'kelp' || isTerrain(o.kind))
      && (o.row===undefined || ROWS.includes(o.row))
      && (o.level===undefined || (o.kind==='terrace' && [1,2,3].includes(o.level))));
}
/**
 * 지금 수조에 필요한 일 한 가지. fix 가 있으면 화면이 그 일을 바로 하는 단추를 함께 띄운다 — 무엇을 눌러야 할지 찾지 않게.
 * 급한 것부터 본다: 산소 → 물 → 남은 먹이 → 배고픔.
 */
export type Advice = { text: string; fix?: { tool: string; label: string; value?: number } };
export function advice(t: Tank): Advice {
  if (!t.pump && t.oxygen < 60) return {text:'산소가 부족해요',fix:{tool:'pump',label:'산소 켜기',value:1}};
  if (t.oxygen < 35) return {text:'물고기가 숨차해요. 물을 갈면 산소가 빨리 올라가요',fix:{tool:'replace',label:'물 갈기'}};
  if (!t.filter && t.water < 65) return {text:'여과기가 꺼져서 물이 탁해지고 있어요',fix:{tool:'filter',label:'여과기 켜기',value:1}};
  if (t.water < 50) return {text:'물이 탁해요',fix:{tool:'clean',label:'청소하기'}};
  if (t.food.length > 12) return {text:'먹고 남은 먹이가 물을 탁하게 해요',fix:{tool:'clean',label:'청소하기'}};
  const dolphin = t.fish.find(f => t.waves.some(w => w.grew === f.id));
  if (dolphin) return {text:displayName(dolphin) + (dolphin.age === ADULT_TICKS ? ' · 어른 돌고래로 자랐어요!' : ' · 한 뼘 더 자랐어요!')};
  if (t.waves.some(w => w.kind === 'birth')) return {text:'새 식구가 들어왔어요!'};
  if (fullness(t) < 62) return t.food.length ? {text:'물고기들이 먹이를 찾아가고 있어요'}
    : {text:'물고기들이 배고파요',fix:{tool:'feed',label:'먹이 주기'}};
  if (t.water <= 64 || t.oxygen <= 59) return {text:'물 맑기 65%, 산소 60%를 넘기면 진주가 다시 자라요'};
  return {text:(t.fish.length < AUTO_BIRTH_LIMIT ? '모두 건강해요 · 새 식구와 진주까지 ' : '모두 건강해요 · 다음 진주까지 ') + Math.ceil((HEALTHY_TICKS-t.care)/10) + '초'};
}
const aquarium: Model<Tank> = {
  presets: [
    {id:'lagoon',label:'산호 만',hint:'아기 돌고래가 자라고 상어와 가오리가 물살을 타요. 마음에 드는 친구에게 이름을 지어 주세요.'},
    {id:'reef',label:'열대 정원',hint:'다섯 어종이 사는 수조예요. 먹이를 뿌리고 헤엄치는 모습을 관찰해요.'},
    {id:'rescue',label:'산소 부족',hint:'산소와 여과기를 켜고 물을 갈아 물 위로 모인 물고기를 구해요.'},
    {id:'nursery',label:'치어 탄생',hint:'7초 뒤 첫 진주가 열려요. 바닥의 조개를 지켜보세요.'},
  ],
  create, valid, tick, act,
  // 화면의 서랍에 놓이는 차례다. 맨 앞이 처음 쥐는 도구 — 들어오자마자 아무 데나 눌러도 먹이가 쏟아지지 않게 둘러보기가 먼저다.
  tools: t => [
    {id:'inspect',label:'둘러보기',hint:'물고기를 누르면 가까이 따라가요. 빈 곳을 누르면 전체 수조로 돌아와요',icon:ScanEye},
    {id:'tap',label:'유리 톡톡',hint:'유리를 톡 두드려 보세요. 물결이 퍼지고 물고기들이 놀라 흩어져요',icon:Waves},
    {id:'feed',label:'먹이 주기',hint:'먹이를 뿌릴 곳을 물 위에서 눌러 주세요. 한 번에 여섯 알씩 떨어져요',icon:Fish},
    {id:'clean',label:'청소하기',hint:'누르면 바로 남은 먹이와 이끼를 치워요. 물이 맑아져요',icon:Brush,immediate:true},
    {id:'replace',label:'물 갈기',hint:'누르면 바로 물을 절반 갈아요. 물 맑기와 산소가 함께 올라가요',icon:Droplets,immediate:true},
    {id:'pump',label:'산소',hint:'산소 공급기를 켜고 꺼요. 켜 두면 산소가 천천히 차올라요',icon:Wind,immediate:true,active:t.pump},
    {id:'filter',label:'여과기',hint:'여과기를 켜고 꺼요. 켜 두면 물이 천천히 맑아져요',icon:Fan,immediate:true,active:t.filter},
    {id:'lamp',label:'수조등',hint:'수조 위쪽 불을 켜고 꺼요. 밤에는 물속 등불이 남아요',icon:Lightbulb,immediate:true,active:t.lamp},
    {id:'adopt',label:'데려오기',hint:species.length + '종 가운데 골라 새 식구로 데려와요. 모두 ' + MAX_FISH + '마리까지 살 수 있어요',icon:Sparkles,disabled:t.fish.length >= MAX_FISH},
    {id:'plant',label:'수초 화분',hint:'놓을 바닥 칸을 눌러 주세요. 산소가 조금씩 늘어나요',icon:Sprout},
    {id:'kelp',label:'긴 해초',hint:'심을 바닥 칸을 눌러 주세요. 산소가 조금씩 늘어나요',icon:Leaf},
    {id:'coral',label:'부채산호',hint:'놓을 바닥 칸을 눌러 주세요. 장식이 있던 칸이면 바뀌어요',icon:Shell},
    {id:'arch',label:'바위문',hint:'놓을 바닥 칸을 눌러 주세요. 물고기들이 사이로 지나다녀요',icon:Castle},
    {id:'terrace',label:'층층 바위',hint:'위에서 높이를 고르고 놓을 바닥 칸을 눌러 주세요',icon:Mountain},
    {id:'vent',label:'열수구',hint:'놓을 바닥 칸을 눌러 주세요. 빛과 잔기포가 솟아올라요',icon:Flame},
    {id:'lantern',label:'등불',hint:'놓을 바닥 칸을 눌러 주세요. 밤에 더 환해요',icon:Lamp},
    {id:'study',label:'작은 사무실',hint:'책상과 책장을 놓을 바닥 칸을 눌러 주세요',icon:Monitor},
    {id:'erase',label:'치우기',hint:'치울 장식이 있는 칸을 눌러 주세요. 가장자리의 긴 해초도 치울 수 있어요',icon:Eraser},
  ],
  stats: t => [
    {label:'물고기',value:t.fish.length+'마리'},
    meter('산소', t.oxygen), meter('물 맑기', t.water), meter('배부름', fullness(t)),
    {label:'진주',value:t.pearls+'개'},
  ],
  status: t => advice(t).text,
  describe: t => ({coordinates:'top left (0,0), bottom right (1,1)', ...t, fullness: fullness(t),
    fish: t.fish.map(f => ({...f, name:f.name ?? (f.art ? '그림 물고기' : species[f.kind]), growth:growthLabel(f),behavior:behavior(t,f)}))}),
};
export default aquarium;
