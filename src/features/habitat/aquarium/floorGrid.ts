import { dot, ornament, snap, type Brush } from './bed.ts';
import { COLUMNS, ROWS, center, edgePlants, edges, floorX, floorY, hasKelp, kelpColumns, cellOf, inCell, originalKelp, type FloorCell, type FloorRow } from './floor.ts';
import { floorOrnament, type Tank } from './model.ts';
import type { Frame } from '../types.ts';

function tile(c:Brush,w:number,h:number,row:FloorRow,left:number,right:number) {
  const a=edges[row],b=edges[row+1];
  c.beginPath();
  c.moveTo(w*floorX(left,a),h*a);
  c.lineTo(w*floorX(right,a),h*a);
  c.lineTo(w*floorX(right,b),h*b);
  c.lineTo(w*floorX(left,b),h*b);
  c.closePath();
  c.fill();
}

// Draw in tank coordinates, on the same high-resolution canvas as the fish.
// The camera is applied once to this layer. Highlights never follow refraction.
export function floorGrid(c:Brush,t:Tank,w:number,h:number,time:number,frame:Frame,cell?:FloorCell) {
  c.save();
  const selected=cell?.row ?? frame.floorRow;
  for (const row of ROWS) {
    c.fillStyle=selected===row?'#20878c80':['#0a345d94','#07496384','#0878837a'][row];
    tile(c,w,h,row,0,1);
    c.fillStyle='#8df7ff1e';
    for(let col=row%2;col<COLUMNS;col+=2)tile(c,w,h,row,col/COLUMNS,(col+1)/COLUMNS);
  }
  c.beginPath();
  for(const y of edges) {
    c.moveTo(w*floorX(0,y),h*y);
    c.lineTo(w*floorX(1,y),h*y);
  }
  for(let i=0;i<=COLUMNS;i++) {
    c.moveTo(w*floorX(i/COLUMNS,edges[0]),h*edges[0]);
    c.lineTo(w*floorX(i/COLUMNS,edges[3]),h*edges[3]);
  }
  c.lineWidth=1.25;
  c.strokeStyle='#03263780';
  c.stroke();
  c.lineWidth=.55;
  c.strokeStyle='#bdffffcf';
  c.stroke();

  function mark(at:FloorCell,color:string) {
    const x=snap(w*center(at)),y=snap(h*floorY(at.row));
    dot(c,'#102944',x-2,y-1,5,3);
    dot(c,color,x-1,y,3);
    dot(c,color,x,y-1,1,3);
  }
  for (let i=0;i<kelpColumns.length;i++) if(hasKelp(t,i)) mark({row:0,col:kelpColumns[i]},'#94ffa5');
  for(const o of t.decor) mark(cellOf(o),o.kind==='kelp'?'#94ffa5':'#ffe3a0');
  if(cell) {
    const {row,col}=cell;
    const erase=frame.tool==='erase';
    const old=t.decor[inCell(t,cell)];
    const full=t.decor.length>=12 && !old;
    const tint=erase || full?'#ff727f':'#fff5a2';
    c.fillStyle=erase || full?'#d5254555':'#fada5166';
    tile(c,w,h,row,col/COLUMNS,(col+1)/COLUMNS);
    c.strokeStyle=tint;
    c.lineWidth=1.1;
    c.stroke();
    const o=erase?old:floorOrnament(frame.tool,cell,frame.floorLevel);
    if(o && !full) {
      c.globalAlpha=erase?.82:.74;
      ornament(c,o,w,time,h);
      c.globalAlpha=1;
    }
    const x=snap(w*center(cell)),y=snap(h*floorY(row));
    if(erase){
      const index=originalKelp(cell);
      if(!old && hasKelp(t,index)){
        const p=edgePlants[index];
        const a=snap(p.x*w),b=snap(h*(p.y-p.size*.6));
        c.beginPath();
        c.moveTo(x,y);
        c.lineTo(a,b);
        c.lineWidth=.8;
        c.strokeStyle='#ff9d9e';
        c.stroke();
        dot(c,'#e0264d',a-3,b-2,7,5);
        dot(c,'#fff4df',a-2,b,5);
      }
      for(let j=-2;j<=2;j++){
        dot(c,'#ff3b57',x+j-1,y+j-1,3,3);
        dot(c,'#ff3b57',x+j-1,y-j-1,3,3);
      }
      for(let j=-2;j<=2;j++){
        dot(c,'#fff2e9',x+j,y+j);
        dot(c,'#fff2e9',x+j,y-j);
      }
    }else{
      dot(c,'#201e36',x-5,y+1,11,2);
      dot(c,tint,x-4,y+1,9);
    }
  }
  c.restore();
}
