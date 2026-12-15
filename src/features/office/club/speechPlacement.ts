type Size = {width:number; height:number};
export type TableFace = {x:number; y:number; half:number};

/** 회전·확대로 아바타가 화면을 벗어나도 대화는 화면 안에 남겨 둔다. */
export function speechPlacement(table:Size,bubble:Size,face:TableFace,top:number,right:number){
  const left = face.x-face.half-bubble.width-10, after = face.x+face.half+10;
  const max = table.width-bubble.width-right;
  // 판 양옆에 앉았을 때는 바깥쪽의 빈 공간을 먼저 사용한다.
  const useLeft = left>=8 && (after>max || face.x<table.width/2-35);
  const x = Math.max(8,Math.min(max,useLeft ? left : after));
  const y = Math.max(top,Math.min(table.height-bubble.height-8,face.y-bubble.height/2));
  return {x:Math.round(x),y:Math.round(y),tail:useLeft?'right':'left'};
}
