import { dot, snap, type Brush } from './bed.ts';

export function seeded(seed:number) {
  return () => {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}

// A submerged stone arcade. Draw once at the tank's native resolution, behind
// both the whale and the walkers. The open channel in the centre stays clear.
export function paintRuins(c:Brush) {
  const {width:w,height:h}=c.canvas, r=seeded(115);
  const palette=['#68c7bf','#409eb4','#2c7fa2','#296188','#264570'];
  for(let y=0;y<h;y++){
    const d=Math.min(3.99,4.5*y/h), band=Math.floor(d);
    c.globalAlpha=1;
    dot(c,palette[band],0,y,w);
    c.globalAlpha=snap((d-band)*11)/11;
    dot(c,palette[band+1],0,y,w);
  }
  c.globalAlpha=1;
  for(let j=0;j<130;j++){
    const x=r()*w,y=h*.13*r()**2;
    dot(c,j%3?'#d4fff237':'#33648138',x,y,2+snap(r()*12));
  }

  // Limestone ridges and coral in the far haze.
  for(let i=0;i<2;i++) {
    for(let x=0;x<w;x+=2) {
      const u=x/w, edge=Math.abs(2*u-1);
      const top=h*(.54+.092*i-.24*edge+.05*Math.sin(u*25+3*i)+.023*Math.sin(x*.18))+r()*3;
      dot(c,i?'#27547f':'#36789a',x,top,2,h);
      if(r()<.2) dot(c,i?'#27547f':'#36789a',x,top-1-r()*6,1,8);
    }
  }
  // Work inward from both edges. The broken cornice and each shaded return
  // are single strokes. Keep the top and inner arch distinct even at night.
  for(const side of [0,1]){
    const x0=(x:number)=>snap(side?w-x:x);
    const span=snap(Math.min(w*.215,h*.415));
    for(let k=0;k<2;k++){
      const start=snap(w*(.045+.168*k)), foot=snap(h*.78);
      const y0=snap(h*(.26+.145*k+.074*side));
      const base=k?'#284976':'#256083',lit=k?'#43789a':'#4494a6';
      const shadow=k?'#1d3f68':'#235377';
      for(let j=0;j<span;j++){
        const u=2*j/span-1;
        const top=y0+snap(1.4*Math.sin(j*.19))+Math.floor(j/11)%3;
        const bottom=Math.abs(u)>.68 ? foot : top+snap(h*(.182-.128*Math.sqrt(1-(u/.68)**2)));
        const x=x0(start+j);
        const end=bottom===foot, depth=bottom-top;
        dot(c,end&&u>0?shadow:base,x,top,1,depth);
        dot(c,lit,x,top,1,2);
        dot(c,shadow,x,top+3,1,1);
        if(j%9===1) dot(c,shadow,x,top+1,1,4);
        if(!end){
          dot(c,shadow,x,bottom-3,1,3);
          dot(c,lit,x,bottom-4);
        } else if(j%7===0) dot(c,lit,x,top+5,1,Math.min(depth-5,7+snap(r()*19)));
        if(end) {
          const edge=Math.min(j,span-1-j);
          for(let d=8;d<depth;d+=9){
            if(edge<2 || (edge+d)%9===0) dot(c,shadow,x,y0+d,1,8);
            dot(c,shadow,x,y0+d+1,1,1);
            if(edge>1&&edge<6) dot(c,lit,x,y0+d+2,1,1);
          }
        }
        if(r()<.55)dot(c,lit,x,top-1,1,1+snap(r()*3));
        if(r()<.18)dot(c,shadow,x,bottom-1,1,1+snap(r()*8));
        if(r()<.1) {
          const size=snap(2+r()*6);
          dot(c,base,x,top-size,1,size);
          dot(c,lit,x-2,top-size,6);
          dot(c,base,x-1,top-size+1,4);
        }
      }
    }
  }
  // Three ledges carry fine branching fans. Their top edge faces the light
  // and the shadow at the foot merges with the next shelf.
  for(let i=0;i<3;i++){
    const dark=['#23496d','#18365a','#142748'][i];
    const topColor=['#35718a','#275473','#23415d'][i];
    function branch(x:number,y:number,dx:number,n:number,depth:number){
      for(let j=0;j<n;j++){
        x+=dx+Math.sin(j*.7)*.4; y-=1;
        dot(c,dark,x,y,1+depth,2);
        if(depth>0 && (j===snap(n*.42)||j===snap(n*.8))){
          const dir=r()>.5?1:-1;
          branch(x,y,dir*(.5+r()*.7),snap(n*(.34+.25*r())),depth-1);
        }
      }
      dot(c,topColor,x-1,y,3);
    }
    for(let x=0;x<w;x+=2){
      const u=x/w,edge=Math.abs(u-.5)*2;
      const y=snap(h*(.645+.074*i-(.16+.018*i)*edge**2+.037*Math.sin(u*19+i*4)+.013*Math.sin(x*.19)+r()*.017));
      dot(c,dark,x,y,2,h);
      if(r()<.68)dot(c,topColor,x,y,2,1+snap(r()*2));
      if(r()<.064) {
        const n=4+snap((6+edge**2*16)*r());
        for(let k=-1;k<=1;k++)branch(x,y+1,k*.48,n,2);
      }
      if(r()<.25) dot(c,topColor,x,y+3+r()*7,1+snap(r()*2),1);
    }
  }
}

// A distant whale crosses the shaft of light. The flukes and belly move
// independently of the pectoral fin. The background layer remains unpickable.
function migration(c:Brush,seconds:number) {
  const {width:w,height:h}=c.canvas;
  const progress=((seconds+2)%69)/27;
  if(progress>1)return;
  const x=snap((w+164)*progress-84);
  const y=snap(h*(.235+.039*Math.cos(progress*7.2)));
  const beat=Math.sin(seconds*1.31);
  const shade='#03295c';
  c.save();
  c.globalAlpha=.43;
  for(let j=-51;j<45;j++){
    const u=(j+51)/96;
    const taper=Math.min(1,.1+u*1.5);
    const bend=beat*8*Math.max(0,1-u*2)**2;
    const radius=taper*(.36+.64*Math.sqrt(1-(2*u-1)**2))*12*Math.min(1,(1-u)*31);
    const a=x+j,b=y+snap(bend-u*2.5);
    const top=snap(b-radius),end=snap(b+radius*.86);
    dot(c,shade,a,top,1,end-top);
    if(j>0)dot(c,'#75c0db',a,end-1);
    if(j>24&&j<40&&j%3===0)dot(c,'#246393',a,end-4,1,3);
  }
  for(let j=0;j<14;j++){
    const a=x-51-j,b=y+beat*8;
    dot(c,shade,a,b-j*(.4+beat*.31)-1,2,2+snap(j*.18));
    if(j<11)dot(c,shade,a,b+j*(.44-beat*.25),2,3);
  }
  for(let j=0;j<17;j++){
    const yy=y+5+j*(.45+beat*.26);
    dot(c,shade,x+12-j,yy,2,6-snap(j*.29));
    dot(c,'#4c9dbb',x+12-j,yy+5-snap(j*.29));
  }
  for(let j=0;j<6;j++)dot(c,shade,x-17+j,y-10,1,3+j);
  dot(c,'#8cfbfb',x+27,y,1,1);
  c.restore();
}

export function drift(c:Brush, seconds:number) {
  const {width:w,height:h}=c.canvas;
  migration(c,seconds);
  // Tiny distant schools occasionally cross the light shafts.
  for(let j=0;j<3;j++){
    const u=(seconds*(.009+j*.003)+j*.325+.16)%1;
    const center=(j%2 ? u : 1-u)*(w+100)-50;
    for(let i=0;i<11;i++){
      const x=center+Math.sin(i*41.56)*24+Math.sin(seconds*1.7+i)*1.5;
      const y=h*(.18+.176*j)+Math.cos(i*81.8)*9+Math.cos(seconds*.52+j+i*.13)*6;
      c.globalAlpha=.24;
      dot(c,'#0a3866',x,y,4,2);
      dot(c,'#0a3866',x+(j%2?-1:4),y-1,1,3);
      dot(c,'#c5ffff',x+1,y,2,1);
    }
  }
  c.globalAlpha=1;
}

export function jelly(c:Brush,x:number,y:number,phase:number) {
  const hood=['....HHHHH....','..HHhiiihHH..','.HhihhhhhhhH.','.HihhhlhhhlH.','HhhlllhlllhhH','HhllllhllllhH','HllsslllssllH','sHHssHHHssHHs'];
  const colors:Record<string,string>={H:'#f8dbff',h:'#dc9ef8',i:'#fffaf6',l:'#995ecd',s:'#7056c2'};
  const short=Math.sin(phase)>.25;
  c.globalAlpha=.78;
  for(let i=-2;i<=2;i++) for(let j=0;j<11-(Math.abs(i)*2);j++){
    dot(c,j%3?'#e2a6ff':'#ffdcf1',x+i*2+Math.sin(i*2+j*.52+phase)*(j*.19),y+3+j);
  }
  for(let j=0;j<hood.length;j++) for(let i=0;i<13;i++){
    const color=colors[hood[j][i]];
    if(color)dot(c,color,x+i-6,y-5+j+(short&&j<5?1:0));
  }
  c.globalAlpha=1;
}
