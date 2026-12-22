import type { Ornament, Tank } from './model.ts';

export const COLUMNS = 16;
export const ROWS = [0,1,2] as const;
export type FloorRow = typeof ROWS[number];
export type FloorCell = { row:FloorRow; col:number };
export const rowName = ['뒤','중간','앞'] as const;
export const edges = [.765,.821,.893,.986] as const;
const width = (y:number) => .832 + (y-edges[0])*.70;
export const floorX = (u:number,y:number) => .5+(u-.5)*width(y);
export const floorY = (row:FloorRow) => (edges[row]+edges[row+1])/2;
export const center = ({row,col}:FloorCell) => floorX((col+.5)/COLUMNS,floorY(row));
export const validCell = (cell:FloorCell) => !!cell && ROWS.includes(cell.row)
  && Number.isInteger(cell.col) && cell.col>=0 && cell.col<COLUMNS;

function column(x:number,y:number) {
  return Math.floor(((x-.5)/width(y)+.5)*COLUMNS);
}

// Intersect the pointer with the same trapezoid the renderer draws. A pinned
// row also accepts taps above the sand, where the touch target can be taller.
export function floorHit(x:number,y:number,pinned?:FloorRow): FloorCell | undefined {
  if (x<0 || x>1 || y<0 || y>1 || !Number.isFinite(x+y)) return;
  if (y<edges[0] || y>edges[3]) {
    if (pinned===undefined) return;
    y=floorY(pinned);
  }
  const row=y<edges[1]?0:y<edges[2]?1:2;
  const col=column(x,y);
  if (col>=0 && col<COLUMNS) return {row,col};
}

// Older tanks stored the actual horizontal coordinate with no row. Leave that
// coordinate untouched and find its enclosing middle cell on demand.
export function cellOf(o:Ornament):FloorCell {
  const row=o.row??1;
  return {row,col:Math.max(0,Math.min(COLUMNS-1,column(o.x,floorY(row))))};
}
export function inCell(t:Tank,cell:FloorCell) {
  return t.decor.findIndex(o=>(o.row??1)===cell.row && cellOf(o).col===cell.col);
}

// Three original clumps on each side. They do not consume the 12 saved slots.
export const kelpColumns = [0,1,3,15,14,12];
export const hasKelp = (t:Tank,i:number) => i>=0 && i<kelpColumns.length && !((t.clearedKelp??0) & (1<<i));
export const originalKelp = (cell:FloorCell) => cell.row===0 ? kelpColumns.indexOf(cell.col) : -1;
export function cellContents(t:Tank,cell:FloorCell) {
  const o=t.decor[inCell(t,cell)];
  return o ? [o.kind,o.x,o.level??''].join('/') : hasKelp(t,originalKelp(cell)) ? 'original' : 'empty';
}

// The same anchor drives sprites, bubbles, local lights and previews.
export function anchor(o:Ornament,w:number,h:number) {
  const row=o.row??1;
  return {
    x:Math.round(o.x*w),
    y:Math.round(floorY(row)*h),
    scale:row===0?.83:row===1?1:1.12,
  };
}

// These old clumps start behind the rocky banks rather than on the sand.
// Keep their original positions and connect them to the back row for editing.
export const edgePlants = [
  {x:.028,y:.61,size:.41,phase:0,shade:2},
  {x:.094,y:.715,size:.34,phase:1,shade:4},
  {x:.204,y:.81,size:.223,phase:4,shade:2},
  {x:.972,y:.61,size:.46,phase:2,shade:2},
  {x:.906,y:.715,size:.37,phase:6,shade:4},
  {x:.796,y:.81,size:.223,phase:7,shade:2},
];

// Above the grid an eraser may also tap the middle of a long plant.
// A floor cell always wins, including empty cells in front of that plant.
export function kelpHit(t:Tank,x:number,y:number,w:number,h:number):FloorCell | undefined {
  if(y>=edges[0])return;
  for(let row=2;row>=0;row--)for(const o of t.decor) {
    if (o.kind!=='kelp' || (o.row??1)!==row)continue;
    const at=anchor(o,w,h);
    if (y*h>=at.y-h*.45*at.scale && Math.abs(x*w-at.x)<=9) return cellOf(o);
  }
  let nearest=-1,best=12;
  for(let i=0;i<edgePlants.length;i++){
    if (!hasKelp(t,i))continue;
    const p=edgePlants[i],dx=Math.abs(p.x-x)*w;
    if(dx<best && y>=p.y-p.size*.92 && y<=p.y){
      best=dx;
      nearest=i;
    }
  }
  if(nearest>=0)return {row:0,col:kelpColumns[nearest]};
}
