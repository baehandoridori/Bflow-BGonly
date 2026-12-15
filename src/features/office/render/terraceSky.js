// 이전 시안에서 그린 하늘과 원경만 사용. 캐릭터와 조작, 가스는 사무실이 전담한다.
const {round:R,floor:F,abs:A,min:mn,max:mx,sin,cos,PI}=Math,cl=(a,b=0,d=1)=>mn(d,mx(b,a)),mod=(n,k)=>((n%k)+k)%k
function seeded(seed){return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)}
function mix(a,b,t){
 t=cl(t);const x=parseInt(a.slice(1),16),y=parseInt(b.slice(1),16)
 const lerp=n=>R(((x>>n)&255)*(1-t)+((y>>n)&255)*t)
 return '#'+(0x1000000+lerp(16)*65536+lerp(8)*256+lerp(0)).toString(16).slice(1)
}
const palette=[
 // 상공, 하늘 중간, 지평선, 구름, 그늘, 원경, 햇빛
 ['#151937','#323766','#686391','#7379ab','#393f6a','#424a78','#fff1c0'],
 ['#51487f','#c788aa','#ffd2a0','#f7adc0','#8e6793','#947897','#ffe9af'],
 ['#60a5cf','#99d1e8','#f6edd1','#fff9e8','#bbcee0','#9cbccb','#fff6ce'],
 ['#5f68ac','#ed8c8a','#ffda88','#ffbb98','#ad6680','#b47982','#ffba68'],
 ['#363764','#70558d','#f69d8d','#ad7ca0','#574c78','#705879','#ffb885']
]
export function districtLight(minutes,w,month){
 const m=F(minutes)
 const rise=[463,438,402,355,322,312,326,350,376,404,434,458][month]
 const set=[1055,1092,1123,1153,1181,1196,1192,1164,1121,1076,1044,1036][month]
 const stops=[[0,0,1],[rise-55,0,1],[rise,1,.36],[rise+92,2,0],[set-100,2,0],[set-12,3,.18],[set+30,4,.62],[set+80,0,1],[1440,0,1]]
 let i=1;while(stops[i][0]<m&&i<stops.length-1)i++
 const a=stops[i-1],b=stops[i],q=cl((m-a[0])/(b[0]-a[0])),f=q*q*(3-2*q)
 const n=a[2]+(b[2]-a[2])*f,wet=w==='rain',snow=w==='snow',cloud=w==='cloud',over=wet?.88:snow?.73:cloud?.67:0
 const tone=palette[a[1]].map((v,k)=>mix(v,palette[b[1]][k],f))
 const storm=['#6a829f','#a0b4c7','#c9d0d8','#d4dce4','#889bae','#8899ab','#dde0db']
 const sky=tone.map((v,k)=>mix(v,mix(storm[k],['#171c35','#353d5a','#525e7e','#77819b','#384060','#47516c','#ffd192'][k],n),over))
 const dusk=mx(0,1-A(m-set+12)/93,1-A(m-rise)/75)*(1-over)
 const phase=m<rise-50?'밤':m<rise+65?'새벽':m<690?'아침':m<set-70?'낮':m<set+42?'노을':'밤'
 const l=cl(n*1.6+dusk*.42+over*.3)
 function tint(base,amb=.62){
  const day=mix(mix(base,'#f38656',dusk*.32),'#646e91',over*.38)
  return mix(day,'#21254c',n*amb)
 }
 return {rise,set,m,n,wet,snow,cloud,over,dusk,phase,sky,l,tint}
}

export function makeDistrict(){
const W=640,H=300,ctx=null
function layer(w=W,h=H){
 const a=document.createElement('canvas')
 a.width=w;a.height=h
 const b=a.getContext('2d');b.imageSmoothingEnabled=false
 return b
}

let c=ctx

function rect(x,y,w,h,col){c.fillStyle=col;c.fillRect(R(x),R(y),R(w),R(h))}
function alpha(a,fn){const v=c.globalAlpha;c.globalAlpha=v*cl(a);fn();c.globalAlpha=v}
function line(x1,y1,x2,y2,col,d=1){
 const n=mx(1,R(mx(A(x1-x2),A(y1-y2))))
 for(let i=0;i<=n;i++)rect(x1+(x2-x1)*i/n,y1+(y2-y1)*i/n,d,d,col)
}
function oval(x,y,rx,ry,col){
 ry=mx(1,R(ry));for(let i=-ry;i<=ry;i++){const r=R(rx*Math.sqrt(1-i*i/((ry+.35)**2)));rect(x-r,y+i,r*2+1,1,col)}
}
function crop(x,y,w,h,fn){c.save();c.beginPath();c.rect(R(x),R(y),R(w),R(h));c.clip();fn();c.restore()}
function draw(img,x,y,w=img.width,h=img.height){c.drawImage(img,R(x),R(y),R(w),R(h))}
function glow(x,y,r,col,a){
 const grad=c.createRadialGradient(x,y,0,x,y,r)
 grad.addColorStop(0,col);grad.addColorStop(1,col+'00')
 alpha(a,()=>rect(x-r,y-r,r*2,r*2,grad))
}

let section=0, rise=458,set=1036;


const skyLayer=layer(), blocks=layer(930,H),highlights=[]

function makeSky(L){
 const {sky:[up,mid,low,white,shade,far],m,n,over,dusk,l}=L
 c=skyLayer;c.clearRect(0,0,W,H)
 let random=seeded(59511+section*87)
 for(let y=0;y<150;y+=2){
  let t=y/104
  rect(0,y,W,2,t<.56?mix(up,mid,t/.56):mix(mid,low,(t-.56)/.44))
 }
 if(n>0)alpha((1-over)*n,()=>{
  for(let i=0;i<135;i++){
   const x=random()*640,y=random()*95,s=i%17?0:1
   rect(x-s,y,1+2*s,1,i%4?'#fff4cd':'#cee0ff')
   if(s)rect(x,y-1,1,3,'#d0dff4')
  }
 })
 random=seeded(7443+section*83)
 const night=m>set+34||m<rise-32
 const f=night?mod(m-set-34,1440)/(1440-set+rise-66):cl((m-rise)/(set-rise))
 const x=R(138+f*340),y=R(84-(night?55:62)*sin(f*PI))
 alpha((section===0?1:0)*(1-over*.99)*(night?cl(m>set?(m-set-34)/35:(rise-32-m)/20):cl(m<rise?(m-rise+32)/32:(set+34-m)/34)),()=>{
   const sun=night?'#fff7dc':mix('#ffffeb','#fff1ac',dusk),size=night?10:14
   glow(x,y,night?50:90,night?'#fff7ee':'#ffdb80',.43)
   alpha(.13,()=>oval(x,y,size+5,size+5,sun))
   oval(x,y,size,size,sun)
   if(night)oval(x-4,y-3,8,8,mix(up,mid,y/61))
 })
 for(let i=0;i<100;i++){
   const x=random()*W,y=F(random()*83+5)
   alpha(.12+random()*.16,()=>rect(x,y,3+random()*32,1,white))
 }
 function cloud(x,y,w,h){
  const a=R(w/22)
  const puffs=[]
  for(let j=0;j<22;j++){
   const u=j/22
   puffs.push(R((.24+.65*sin(PI*u)**2+.14*sin(u*26))*h*(.85+random()*.35)/2)*2)
  }
  for(let j=0;j<22;j++){
   const left=x+a*j,top=y-puffs[j]
   rect(left,top,a,puffs[j],mix(white,shade,.35+.46*n))
   rect(left,top,a,2+R(random()),mix(white,low,dusk*.38))
   rect(left,y-R(puffs[j]*.3),a,R(puffs[j]*.3),mix(white,shade,.67))
   if(j%3===0)rect(left-a,y+2+F(random()*3),a*3,1,white)
  }
  rect(x-8,y,w+20,1,white)
 }
 const skies=[[-35,35,112,24],[82,50,76,14],[182,19,65,8],[225,63,100,12],[355,42,83,12],[515,34,161,33],[468,65,74,9],[20,69,63,11]]
 for(let i=0;i<skies.length;i++)alpha(i%2?.8:.96,()=>cloud(...skies[i]))
 if(over)for(let i=0;i<12;i++)alpha(.43+random()*.44,()=>cloud(random()*750-140,random()*61+14,130+random()*89,15+random()*17))
 random=seeded(911+section*77)
 // 작은 구릉, 멀리 보이는 오피스텔
 for(let k=0;k<2;k++)for(let x=0;x<W;x+=2){
  const y=R(86+9*k+6*sin(x/36+4*k)+6*cos(x/71)+1.3*sin(x/5)+random()*1.8)
  rect(x,y,2,145-y,mix(low,far,.47+.36*k))
 }
 for(let i=-5;i<655;){
   const w=F(4+random()*15),h=F(7+random()*24),y=106-h+F(6*sin(i/30)),body=mix(far,low,random()*.4)
   rect(i,y,w,h+16,body);rect(i,y,w,1,mix(body,low,.5));rect(i+2,y-random()*4,w/3,5,body)
   for(let a=i+2;a<i+w-1;a+=3)for(let j=y+3;j<y+h;j+=4)if(random()<.31)rect(a,j,1,1,random()<l*.56?'#ffd48a':mix(body,mid,.5))
   i+=w+F(random()*3)
 }
 // 캠퍼스 정문을 연상시키는 쌍둥이 동과 상부 연결층
 function arch(x,y){
  const dark=mix(far,'#343753',.42),face=mix(far,low,.16)
  for(const j of [x,x+35]){
   rect(j,y,19,77,face);rect(j+14,y,5,76,dark);rect(j+2,y-2,16,2,dark)
   for(let row=4;row<62;row+=4){
    rect(j+1,y+row,12,2,mix(dark,far,.28))
    if(random()>.5&&l>.32)rect(j+R(random()*8)+1,y+row,4,1,'#fcd697')
   }
   for(let a=2;a<14;a+=4)rect(j+a,y+4,1,51,face)
  }
  rect(x+14,y+3,21,10,face);rect(x+14,y+6,21,4,dark)
  for(let i=0;i<4;i++)rect(x+16+i*5,y+7,2,2,mix(far,'#ffe299',l))
  rect(x+14,y+13,21,2,dark)
 }
 if(!section)arch(153,53)
 c=ctx
}
function wires(x,y,x2,y2,sag,col,width=1){
 for(let q=0;q<x2-x;q++){
  const u=q/(x2-x)
  rect(x+q,y+(y2-y)*u+sag*4*u*(1-u),1,width,col)
 }
}
function foliage(x,y,r,seed,L){
 const rng=seeded(seed),{tint}=L
 const pal=['#264652','#336159','#4c815e','#7c9f63','#a5b675'].map(v=>tint(v,.72))
 for(let i=0;i<r*2;i++){
  const u=rng()*2-1,v=(rng()*2-1)*Math.sqrt(1-u*u),a=R(x+u*r),b=R(y+v*r*.72),s=R(2+rng()*r*.29)
  const k=cl(1-F(v*2+rng()-.6),0,3)
  rect(a-s,b-s*.5,s*2,s,pal[k]);rect(a-s*.6,b-s*.8,s*1.1,s*1.5,pal[k])
  for(let j=0;j<5;j++)rect(a+rng()*s*2-s,b-rng()*s,1+F(rng()*4),2,pal[k+1])
  if(k>1&&rng()>.5&&L.snow)rect(a-s*.5,b-s*.8,s,1,'#e5f2fa')
 }
}
const glyphs={
 '홍':['0011100','1111111','0111110','0100010','0111110','0001000','1111111','0011100','0100010','0011100'],
 '대':['0000101','1110101','1000101','1000101','1000111','1000101','1000101','1110101','0000101','0000101'],
 '노':['1000000','1000000','1000000','1000000','1111110','0000000','0001000','0001000','1111111','0000000'],
 '래':['1110101','0010101','0010101','1110101','1000111','1000101','1110101','0000101','0000101','0000101'],
 '방':['0000010','1010010','1110011','1010010','1110010','0000000','0111100','1000010','1000010','0111100'],
 '만':['1110010','1010010','1010011','1010010','1110010','0000010','0100000','0100000','0111110','0000000'],
 '화':['0100010','1111010','0110010','1001010','1001011','0110010','0100010','0100010','1111010','0000010']
}
function neonText(text,x,y,col,vertical=false){
 Array.from(text).forEach((ch,i)=>glyphs[ch].forEach((row,k)=>[...row].forEach((p,j)=>{
  if(p==='1')rect(x+j+(vertical?0:i*9),y+k+(vertical?i*12:0),1,1,col)
 })))
}
function makeBlocks(L){
 const {sky:[,,low,,,far],tint,l,n,dusk,snow}=L
 c=blocks;c.clearRect(0,0,930,H);highlights.length=0
 const rng=seeded(80417+section*455)
 const dark=tint('#373850',.65),edge=tint('#56556a'),lit=mix('#f6cf96','#ffdea1',l)
 function ac(x,y){
   rect(x,y,13,7,edge);rect(x,y,12,6,tint('#cec7bd'));rect(x+2,y+1,4,4,tint('#7e8188'))
   rect(x+3,y+2,2,2,tint('#aaabab'));rect(x+8,y+1,3,1,edge);rect(x+8,y+3,3,1,edge)
 }
 function building(x,y,w,i,back){
  const base=['#c58773','#9a8991','#d1bfad','#af6757','#d89e7e','#758699','#bea897'][i%7]
  const wall=mix(tint(base),far,back?.52:.13),deep=mix(wall,dark,.44),rim=mix(wall,low,.52),glass=mix(dark,far,back?.62:.36)
  rect(x,y,w,300-y,wall);rect(x+w-6,y,6,300-y,deep)
  if(!back){
   for(let j=0;j<80;j++)rect(x+1+rng()*(w-12),y+3+rng()*106,6,1,mix(wall,rng()>.5?rim:deep,.36))
  }
  for(let j=y+6;j<300;j+=back?11:18) {
   if(!back)rect(x,j-2,w,1,deep)
   for(let a=x+4;a<x+w-12;a+=back?7:12){
    const warm=rng()<l*.62+.035,W=back?5:9,H=back?6:10
    rect(a-1,j,W+1,H+1,deep)
    rect(a,j,W,H,warm?mix(lit,wall,back?.42:.14):glass)
    rect(a,j,W,2,warm?lit:mix(glass,far,.5))
    if(!back){
     rect(a+4,j,1,H,deep);rect(a-1,j+H,W+2,1,rim)
     if(!warm)rect(a+1,j+1,2,3,mix(far,low,.21))
     if(rng()<.09)ac(a-1,j+3)
    }
   }
  }
  if(i%3!==2){
   rect(x+w*.29,y-7,w*.46,7,deep)
   rect(x+w*.29,y-8,w*.46,1,rim)
   rect(x+w*.62,y-6,3,6,glass)
  }
  if(i%3===1){rect(x+7,y-13,1,13,dark);rect(x+3,y-12,8,1,dark);rect(x+4,y-10,8,1,dark)}
  if(!back&&i%2===0)ac(x+6,y-7)
  rect(x-1,y,w+2,2,deep);rect(x-1,y-1,w+2,1,snow?'#e0eff8':rim)
  if(!back&&i%3===0)foliage(x+w-6,y+2,9,i*6+77,L)
 }
 for(let x=-8,i=0;x<930;i++){
  const w=F(16+rng()*22)
  building(x,F(90+22*rng()+5*sin(x/52)),w,i,true);x+=w
 }
 for(let x=-17,i=0;x<930;i++){
  const w=F(31+rng()*43)
  const y=F(113+21*rng()-mx(0,1-A(x-164)/116,1-A(x-755)/96)*30)
  building(x,y,w,i,false);x+=w
 }
 function sign(x,y,text,col,v=true){
   const w=v?13:text.length*9+4,h=v?text.length*12+4:16
   rect(x+1,y+1,w+1,h+1,dark);rect(x,y,w,h,mix(col,dark,.32));rect(x+1,y+1,w-2,h-2,mix(col,dark,.86))
   neonText(text,x+3,y+3,mix(col,'#ffffff',l*.39),v)
   glow(x+w/2,y+h/2,19,col,l*.35)
 }
 sign(181,93,section%2?'만화':'노래방','#ff86aa');sign(686,102,section===2?'만화':'홍대','#ffd181',false);sign(747,84,'만화','#8ae8d8')
 // 옥상 간판과 간판을 받치는 앵글
 function roofSign(x,y){
  rect(x+3,y+10,2,20,dark);rect(x+39,y+10,2,20,dark)
  rect(x,y,45,15,dark);rect(x+1,y+1,43,13,tint('#924b5f',.4));rect(x+2,y+2,41,11,dark)
  const color=mix('#f7bbb6','#ff97a4',l)
  for(const [i,ch] of [...'VINYL'].entries()){
   let pat={V:'101101101101010',I:'111010010010111',N:'101111111111101',Y:'101101010010010',L:'100100100100111'}[ch]
   for(let k=0;k<15;k++)if(pat[k]==='1')rect(x+14+5*i+k%3,y+5+F(k/3),1,1,color)
  }
  oval(x+8,y+7,4,4,color);oval(x+8,y+7,2,2,dark);rect(x+8,y+7,1,1,color)
  glow(x+20,y+7,30,'#ff728e',.2*l)
 }
 if(section!==1)roofSign(254+section*70,94)
 for(const x of [109,221,370,605,728,802]){
  const y=x===221?69:x===728?54:94+R(rng()*21)
  if(x===221||x===728){
   rect(x,y,3,178,edge);rect(x+2,y,1,178,dark)
   for(let i=5;i<22;i+=10){
    rect(x-8,y+i,19,2,dark)
    for(let k=-7;k<=9;k+=5){rect(x+k,y+i-4,2,4,dark);rect(x+k,y+i-4,2,1,tint('#bec3c6'))}
   }
   rect(x-5,y+25,5,10,edge);rect(x-4,y+26,1,9,tint('#acacb6'))
  }else{
   rect(x,y,1,22,dark);rect(x-2,y+3,5,1,dark)
   rect(x,y,1,1,'#e77465');highlights.push([x,y])
  }
 }
 for(const [x,y,u,v,d] of [[0,59,221,71,19],[0,69,221,81,21],[221,76,385,111,12],[587,118,728,58,11],[728,58,929,76,22],[728,67,929,78,23]]){
  wires(x,y,u,v,d,dark);wires(x,y+3,u,v+2,d+2,dark)
 }
 // 고도차가 있는 골목
 rect(0,237,930,63,tint('#88818a'));rect(0,232,930,4,tint('#bbb2ae'));rect(0,236,930,1,dark)
 rect(0,244,930,1,tint('#e0bd79'));rect(0,294,930,1,tint('#e0bd79'))
 for(let x=0;x<930;x+=39)rect(x,269,20,1,tint('#e2d8c7'))
 for(const x of [163,735])for(let y=249;y<292;y+=6)rect(x,y,15,3,tint('#d1cfc9'))
 for(const x of [65,135,196,363,673,751,835]){
  rect(x,183,3,53,dark);foliage(x,186,18,x,L);foliage(x+7,197,10,x+32,L)
 }
 c=ctx
}

const pano=layer(W*4,H)
return {draw(minutes,weather,month){
 const tone=districtLight(minutes,weather,month)
 rise=tone.rise;set=tone.set
 for(section=0;section<4;section++){
  makeSky(tone);makeBlocks(tone);
  const x=section*W
  pano.drawImage(skyLayer.canvas,x,0)
  pano.drawImage(blocks.canvas,145,0,W,H,x,0,W,H)
 }
 return {canvas:pano.canvas,tone}
}}
}