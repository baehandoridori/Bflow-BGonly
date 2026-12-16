/** 발화 묶음 전체를 하나의 닫힌 곡선으로 그린다. 말과 이름은 항상 DOM 텍스트다. */
export type CloudTail = 'left'|'right'|'top'|'bottom'|'none';
type Row = {w:number;h:number};

export function speechCloud(rows:readonly Row[],tail:CloudTail,watching=false) {
  const w=Math.max(...rows.map(row=>row.w)),h=rows.reduce((s,row)=>s+row.h,0)+4*(rows.length-1);
  const top=10, bottom=h-1-(tail==='bottom'?8:0), mid=w/2;
  const limits=rows.map(row=>Math.max(row.w,w-26,w*.8)/2-1);
  // 곡선의 가장 넓은 지점을 각 문장의 중심에 맞춘다. 줄이 바뀌는 곳은 살짝 들어간다.
  let y=0;
  const lines=rows.map(({h},i)=>{
    const start=i===0?top:y, end=i===rows.length-1?bottom:y+h;
    y+=h+4;
    return {x:limits[i],y:(start+end)/2};
  });
  const r=21, first=limits[0],last=limits[limits.length-1];
  const side=(right:boolean)=>{
    const sign=right?1:-1;
    const sequence=right?lines:[...lines].reverse();
    const start=right?top:bottom,end=right?bottom:top;
    let d='';
    for(let i=0;i<sequence.length;i++){
      const current=sequence[i],x=mid+sign*current.x;
      const tip=tail===(right?'right':'left')&&i===Math.floor(sequence.length/2);
      const cy=current.y;
      const enter=cy-(tip?6*sign:0),leave=cy+(tip?6*sign:0);
      if(!i){
        const radius=Math.min(r,Math.abs(enter-start));
        d+=' C '+(x-sign*6)+' '+start+' '+x+' '+(start+sign*radius*.4)+' '+x+' '+enter;
      }else{
        const before=sequence[i-1],prev=mid+sign*before.x;
        const from=before.y+(tail===(right?'right':'left')&&i-1===Math.floor(sequence.length/2)?6*sign:0);
        const gap=enter-from,dy=gap*.365;
        const inset=Math.max(2.5,4.8-Math.abs(x-prev)*.14);
        const waist=mid+sign*(Math.min(before.x,current.x)-inset);
        const t=before.x>current.x ? .56 : before.x<current.x ? .44 : .5;
        const bend=from+gap*t;
        d+=' C '+prev+' '+(from+dy)+' '+waist+' '+(bend-gap*.2)+' '+waist+' '+bend;
        d+=' C '+waist+' '+(bend+gap*.2)+' '+x+' '+(enter-dy)+' '+x+' '+enter;
      }
      if(tip)d+=' Q '+x+' '+(cy-sign*3)+' '+(x+sign*9)+' '+(cy+sign*2)+' Q '+x+' '+(cy+sign*3)+' '+x+' '+leave;
      if(i===sequence.length-1){
        const radius=Math.min(r,Math.abs(end-leave));
        d+=' C '+x+' '+(end-sign*radius*.4)+' '+(x-sign*6)+' '+end+' '+(x-sign*r)+' '+end;
      }
    }
    return d;
  };
  const point=(at:number,sign:number)=>' H '+(mid+sign*8)+' Q '+(mid+sign*5)+' '+at+' '+(mid-sign*1)+' '+(at+sign*8)+' Q '+(mid-sign*5)+' '+at+' '+(mid-sign*8)+' '+at;
  const d='M '+(mid+first-r)+' '+top+side(true)+(tail==='bottom'?point(bottom,1):'')+
    ' H '+(mid-last+r)+side(false)+(tail==='top'?point(top,-1):'')+' Z';
  const ink=watching?'#51386e':'#322e43',paper=watching?'#f6f0ff':'#fffbef';
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+(w+20)+'" height="'+h+'" viewBox="-10 0 '+(w+20)+' '+h+'"><path d="'+d+'" fill="'+paper+'" stroke="'+ink+'" stroke-width="2" stroke-linejoin="round"/></svg>';
  return { w,h,d, label:Math.round(mid-first+8),image:'url("data:image/svg+xml,'+encodeURIComponent(svg)+'")' };
}

/** 대화가 추가·만료되거나 방향이 바뀔 때만 배경과 이름의 상대 위치를 계산한다. */
export function paintSpeechCloud(back:HTMLElement,name:HTMLElement,rows:readonly Row[],tail:CloudTail,watching=false){
  if(!rows.length||rows.some(row=>!row.w||!row.h))return;
  const cloud=speechCloud(rows,tail,watching);
  const offset=(back.parentElement?.offsetWidth??cloud.w)/2-cloud.w/2;
  Object.assign(back.style,{width:cloud.w+20+'px',height:cloud.h+'px',left:offset-10+'px',backgroundImage:cloud.image});
  name.style.left=offset+cloud.label+'px';
}
