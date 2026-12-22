import { createOfficePixels, mirrorOfficePixels, type OfficePixels } from '../../office/domain/officePixels.ts';

// Two display dots per drawing cell, the same resolution as the water pass.
// The logical mask stays exact for picking. Only the built-in wildlife gets
// these marks. A colleague's painting never goes through this palette.
const INK=0x1d1b26, GLINT=0xffffff, BLUSH=0xff9a92;
const silver=new Set([0,4,5,6,11,15,16,17,23,27]);
const scales=new Set([1,2,3,7,8,9,11,12,13,22]);
const lace=new Set([1,2,7,9,12,13,14]);
export function finishingPass(src:OfficePixels, kind:number, left=false):OfficePixels {
  if (left) return mirrorOfficePixels(finishingPass(mirrorOfficePixels(src),kind));
  const {data,w,h}=src;
  const out=createOfficePixels(2*w,2*h);
  const sample=(x:number,y:number)=>{
    if(x<0||x>=w||y<0||y>=h) return -1;
    const i=(y*w+x)*4;
    return data[i+3] ? (data[i]<<16)|(data[i+1]<<8)|data[i+2] : -1;
  };
  const pixel=(x:number,y:number,rgb:number)=>{
    const i=(y*out.w+x)*4;
    out.data[i]=rgb>>16;
    out.data[i+1]=(rgb>>8)&255;
    out.data[i+2]=rgb&255;
    out.data[i+3]=255;
  };
  const mix=(a:number,b:number,t:number)=>{
    const channel=(n:number)=>Math.round(((a>>n)&255)*(1-t)+((b>>n)&255)*t);
    return (channel(16)<<16)|(channel(8)<<8)|channel(0);
  };
  const rim=silver.has(kind)?0xb3faff:kind===12||kind===26?0xf9c5ff:0xffe9ab;
  const shade=silver.has(kind)?0x343870:0x672b61;
  const edge=kind===12?0xffa6cc:rim;
  const full=w>=17;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const color=sample(x,y);
    if(color<0) continue;
    const u=x*2,v=y*2, above=sample(x,y-1), below=sample(x,y+1);
    const a=sample(x-1,y),b=sample(x+1,y);
    const outside=above<0||below<0||a<0||b<0;
    const dorsal=above===INK && sample(x,y-2)<0;
    const belly=below===INK && sample(x,y+2)<0;
    // The contour facing the surface is inked in the local colour. Keep
    // the lower rim dark against white sand, including one-dot-long fins.
    if(color===INK && outside) {
      const reflected=above<0 && below>0 && y<h*.57;
      const top=reflected?mix(0x303057,below,.46):0x28203d;
      const side=reflected?mix(top,rim,.28):0x231e38;
      pixel(u,v,top); pixel(u+1,v,top);
      pixel(u,v+1,side); pixel(u+1,v+1,side);
      continue;
    }
    const depth=y/h;
    const body=depth>.68?.30:depth>.54?.15:0;
    let base=mix(color,shade,body);
    if(color===INK) base=0x221b37;
    if(color===BLUSH) base=0xfa7c89;
    const faceLight=color===GLINT||color===0xfff8e6;
    let high=dorsal ? mix(color,rim,.68) : base;
    let low=belly ? mix(base,shade,.42) : base;
    if (color===GLINT && (a===INK || b===INK)) {
      high=GLINT; low=0xb4dcff;
    }
    if(color===INK && below===BLUSH) low=0x603656;
    if(color===BLUSH) high=0xffb399;
    pixel(u,v,high); pixel(u+1,v,high);
    pixel(u,v+1,low); pixel(u+1,v+1,low);
    if(color===INK || color===BLUSH || faceLight) continue;
    // Short, broken lines sit inside the turning tail. The rows of scales
    // stop at the gill plate and run with the three hand-drawn poses.
    if(full && lace.has(kind) && x<=w*.27 && !belly) {
      if ((y+(x>>1))%3===0) {
        pixel(u,v+1,mix(base,edge,.5));
        pixel(u+1,v,mix(base,edge,.34));
      }
    } else if(full && scales.has(kind) && x>w*.29 && x<w*.65 && y>h*.28 && y<h*.57 && x%3===y%2 && !dorsal) {
      pixel(u,v,mix(base,rim,.46));
      pixel(u+1,v+1,mix(base,rim,.28));
    }
    if(full && silver.has(kind) && !dorsal && y<h*.46 && a===color && above!==color && above!==INK)
      pixel(u,v,mix(base,rim,.42));
    if(dorsal && depth<.4 && (x+kind)%5<2) pixel(u+1,v,0xfffee4);
  }
  return out;
}
