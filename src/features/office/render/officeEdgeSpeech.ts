/** 화면 중앙에서 얼굴을 향한 선과 화면 경계가 만나는 곳. 이름과 본문은 안쪽에 둔다. */
export type EdgeSide = 'left'|'right'|'top'|'bottom';
type Box = {x:number;y:number;w:number;h:number};
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));

export function officeEdgeSpeech(width:number,height:number,face:{x:number;y:number},
  w:number,h:number,placed:readonly Box[]) {
  const dx=face.x-width/2,dy=face.y-height/2;
  const horizontal=Math.abs(dx)*height>=Math.abs(dy)*width;
  const side:EdgeSide=horizontal?(dx<0?'left':'right'):(dy<0?'top':'bottom');
  const scale=Math.max(Math.abs(dx)/(width/2),Math.abs(dy)/(height/2),1);
  const minX=w/2+12,maxX=width-minX;
  const toolbar=Math.min(width<800?125:82,height*.3),footer=Math.min(width<800?110:74,height*.25);
  const minY=Math.min(toolbar+h,Math.max(h+8,height-footer)), maxY=height-footer;
  const x=horizontal?(dx<0?minX:maxX):clamp(width/2+dx/scale,minX,maxX);
  const y=horizontal?clamp(height/2+dy/scale+h/2,minY,maxY):(dy<0?minY:maxY);
  // 같은 쪽에 대화가 모이면 테두리를 따라 가까운 빈 곳부터 찾는다.
  const candidates=[horizontal?y:x,...placed.flatMap(b=>horizontal
    ?[b.y-b.h-6,b.y+h+6]:[b.x-(b.w+w)/2-8,b.x+(b.w+w)/2+8])];
  const target=candidates[0];
  for(const n of candidates.sort((a,b)=>Math.abs(a-target)-Math.abs(b-target))){
    const px=horizontal?x:n,py=horizontal?n:y;
    if(px<minX||px>maxX||py<minY||py>maxY)continue;
    if(placed.every(b=>Math.abs(px-b.x)>=(b.w+w)/2+4||py<=b.y-b.h-4||py-h>=b.y+4))
      return {x:px,y:py,w,h,side};
  }
  return {x,y,w,h,side};
}
