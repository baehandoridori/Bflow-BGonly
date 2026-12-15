import * as T from 'three';
import type { GameState } from '../board/types.ts';
const SIDE=960;
const rim='#c79658';
const pos=(n:number,count:number)=>((n+.5)/count-.5)*8;
type Ctx=CanvasRenderingContext2D;
function rect(c:Ctx,x:number,y:number,w:number,h:number,col:string){c.fillStyle=col;c.fillRect(x,y,w,h)}
function disc(c:Ctx,x:number,y:number,r:number,col:string){
 c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();
}
/** 실제 큐브와 원기둥은 재사용하고, 판 위의 글자와 무늬만 평면에 그린다. */
export class TableArt {
 private scene:T.Scene;
 private layout=new T.Group();
 private men=new T.Group();
 private boxGeo=new T.BoxGeometry();
 private coinGeo=new T.CylinderGeometry(.5,.5,1,16);
 private materials=new Map<string,T.MeshLambertMaterial>();
 private textures:T.Texture[]=[];
 private custom:T.Material[]=[];
 private border=new T.Group();
 private current:GameState|null=null;
 private hovering=-1;
 private candidates:number[]=[];
 private enabled=false;
 private drop:T.Group|null=null;
 private dropAt=0;
 private landing=0;
 private c:Ctx;
 private skin:T.CanvasTexture;
 wide=4.7;
 targets:T.Mesh[]=[];
 constructor(scene:T.Scene){
  this.scene=scene;scene.background=new T.Color('#24212b');
  scene.add(this.layout,this.men,this.border);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=SIDE;this.c=canvas.getContext('2d')!;
  this.skin=this.texture(canvas);
  this.panel(this.layout,this.skin,8,8,0,0,0);
  this.furnish();
  for(const sign of [-1,1]){
    this.box(this.border,0,0,.46*sign,.92,.036,.052,'#fff2b0');
    this.box(this.border,.46*sign,0,0,.052,.036,.92,'#fff2b0');
  }
  this.border.visible=false;
 }
 private texture(canvas:HTMLCanvasElement){
  const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;t.magFilter=T.NearestFilter;
  t.minFilter=T.LinearMipMapLinearFilter;t.anisotropy=4;this.textures.push(t);return t;
 }
 private panel(group:T.Group,tex:T.Texture,w:number,d:number,x:number,y:number,z:number){
  const mat=new T.MeshBasicMaterial({map:tex});this.custom.push(mat);
  const m=new T.Mesh(this.boxGeo,mat);m.position.set(x,y-.006,z);m.scale.set(w,.012,d);group.add(m);return m;
 }
 private box(parent:T.Group,x:number,y:number,z:number,w:number,h:number,d:number,color:string,round=false){
  let mat=this.materials.get(color);if(!mat){mat=new T.MeshLambertMaterial({color,flatShading:true});this.materials.set(color,mat)}
  const m=new T.Mesh(round?this.coinGeo:this.boxGeo,mat);m.position.set(x,y,z);m.scale.set(w,h,d);parent.add(m);return m;
 }
 private furnish(){
  const g=this.layout;
  const map=document.createElement('canvas');map.width=map.height=1024;
  const c=map.getContext('2d')!;
  let seed=129;
  const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let r=0;r<20;r++){
    const top=r*52;
    rect(c,0,top,1024,52,['#533632','#624037','#593a34','#69453a'][r%4]);
    for(let k=0;k<210;k++)rect(c,Math.floor(rng()*1024),top+Math.floor(rng()*51),3+Math.floor(rng()*75),1,rng()>.5?'#eeb28311':'#2e192018');
    rect(c,0,top,1024,2,'#34262a');rect(c,0,top+2,1024,1,'#9c7258');
  }
  rect(c,251,293,522,438,'#251a21');rect(c,251,288,522,438,'#4f3230');
  rect(c,256,293,512,428,'#947156');rect(c,260,297,504,420,'#193a3d');
  rect(c,267,304,490,406,'#245451');rect(c,269,306,486,402,'#1c4745');
  for(let i=0;i<21000;i++)rect(c,270+Math.floor(rng()*482),306+Math.floor(rng()*401),1,1,rng()>.5?'#5e888524':'#092e3629');
  for(const x of [279,745])for(const y of [316,696]){
    rect(c,x-6,y-1,13,3,'#bf9765');rect(c,x-1,y-6,3,13,'#bf9765');rect(c,x-3,y-3,7,7,'#e8c887');
  }
  this.panel(g,this.texture(map),29,29,0,-.47,0);
  // 두꺼운 모서리와 황동 선을 넣은 게임판 받침.
  const frame=new T.Group();g.add(frame);frame.name='frame';
  for(const [w,h,y,col] of [[9.48,.12,-.39,'#37252c'],[9.34,.22,-.25,'#865238'],[9.25,.04,-.115,rim],[9.20,.09,-.06,'#573632'],[8.25,.035,-.023,'#e4b66e'],[8.09,.022,-.022,'#292630']] as const)this.box(frame,0,y,0,w,h,w,col);
  for(const sign of [-1,1]){
    for(const t of [-1,1]){
      this.box(frame,4.28*sign,.005,4.28*t,.20,.028,.20,'#cfa564').rotation.y=Math.PI/4;
      this.box(frame,4.28*sign,.023,4.28*t,.072,.012,.072,'#603934');
    }
    for(let n=0;n<3;n++){
      const x=sign*(5.64+(n%2)*.81),z=sign*(2.2+Math.floor(n/2)*.8);
      for(let j=0;j<=n;j++){
        this.box(g,x,-.39+j*.11,z,.7,.12,.7,sign>0?'#202638':'#e4d2aa',true);
        this.box(g,x,-.32+j*.11,z,.51,.02,.51,sign>0?'#414e63':'#fbebcc',true);
      }
    }
  }
  const cup=new T.Group();g.add(cup);cup.position.set(6.18,-.47,-1.88);
  this.box(cup,0,.05,0,1.42,.1,1.42,'#86624b',true);
  this.box(cup,0,.49,0,1.04,.86,1.04,'#e6c9a2',true);
  this.box(cup,0,.95,0,1.08,.13,1.08,'#fff0d6',true);
  this.box(cup,0,1.021,0,.88,.025,.88,'#50322c',true);
  this.box(cup,-.14,1.04,-.23,.29,.013,.07,'#9f7254');
  for(const y of [.26,.78])this.box(cup,.62,y,0,.44,.11,.17,'#d1aa85');
  this.box(cup,.84,.52,0,.13,.60,.17,'#d1aa85');
  const book=new T.Group();g.add(book);book.position.set(-6.22,-.45,1.08);book.rotation.y=-.25;
  this.box(book,0,.06,0,1.5,.12,2.13,'#301d2e');
  this.box(book,0,.17,0,1.44,.15,2.06,'#dfcba9');
  this.box(book,0,.27,0,1.51,.07,2.15,'#523d64');
  this.box(book,-.52,.32,0,.07,.015,2.15,'#c9946b');
  this.box(book,.12,.32,-.15,.55,.02,.55,'#e4bc75').rotation.y=.785;
  this.box(book,.12,.34,-.15,.32,.02,.32,'#56405f').rotation.y=.785;
  this.box(book,.26,.35,1.17,.14,.025,.5,'#e56e57');
 }
 private cellGroup(cell:number,x:number,z:number){
   const g=new T.Group();g.position.set(x,0,z);this.men.add(g);
   g.userData.cell=cell;return g;
 }
 private piece(n:number,x:number,z:number,v:number,chess:boolean,cell:number){
   const g=this.cellGroup(n,x,z);
   const ivory=chess?v>0:v===2;
   const col=ivory?'#f3e4c8':'#303344',side=ivory?'#b59471':'#141627',hi=ivory?'#fff6db':'#494c60';
   const layer=(y:number,w:number,h:number,color:string,dx=0,dz=0,dep=w,round=false)=>this.box(g,dx,y,dz,w,h,dep,color,round);
   if(!chess){
     g.scale.setScalar(cell);
     layer(.065,.86,.12,side,0,0,.86,true);layer(.15,.87,.10,col,0,0,.87,true);
     layer(.21,.75,.045,hi,0,0,.75,true);
     layer(.242,.23,.016,ivory?'#fff7dc':'#788499',-.13,-.18,.075);
     return g;
   }
   const kind=Math.abs(v),k=kind===1?.84:1;
   g.scale.setScalar(k);
   layer(.06,.72,.12,side);layer(.16,.68,.1,col);layer(.26,.53,.1,hi);
   layer(.38,.38,.21,col);
   if(kind===1){layer(.56,.30,.21,side);layer(.72,.43,.28,col);layer(.89,.29,.08,hi)}
   if(kind===2){
     layer(.54,.46,.19,col);layer(.75,.32,.44,hi,.10,0,.39);layer(.98,.56,.31,col,-.035,0,.39);
     layer(.86,.23,.25,col,-.296,0,.29);layer(1.18,.13,.18,col,.134,0,.32);
     for(const s of [-1,1])layer(1.014,.092,.08,side,-.133,s*.202,.04);
   }
   if(kind===3){
     layer(.56,.49,.13,hi);layer(.76,.32,.34,col);layer(.90,.5,.13,side);layer(1.07,.36,.22,col);layer(1.22,.22,.10,hi);layer(1.32,.105,.11,rim);
   }
   if(kind===4){
     layer(.66,.45,.45,col);layer(.89,.64,.12,side);layer(.99,.68,.1,col);
     for(const a of [-1,1])for(const b of [-1,1])layer(1.11,.185,.17,hi,a*.227,b*.227);
   }
   if(kind>=5){
     layer(.73,.32,.58,col);layer(.96,.56,.12,hi);layer(1.05,.48,.10,rim);
     if(kind===5){
       layer(1.19,.48,.19,col);
       for(const a of [-1,1])for(const b of [-1,1])layer(1.32,.13,.23,hi,a*.217,b*.217);
       layer(1.39,.16,.2,'#dc974d');
     }else{
       layer(1.2,.39,.23,col);layer(1.51,.124,.47,'#d49957');layer(1.56,.394,.115,'#f8c567',0,0,.13);
     }
   }
   return g;
 }
 private classic(s:GameState,selected:number,allowed:number[]){
   const c=this.c,count=s.size,cell=8/count,a=SIDE/count;
   const g=s.id==='gomoku',chess=s.id==='chess';
   rect(c,0,0,SIDE,SIDE,g?'#e4b76d':chess?'#57494a':'#133734');
   if(g){
     for(let i=0;i<250;i++)rect(c,(i*47)%945,(i*i*117)%960,90+(i*63)%372,1+(i%4),'#7646180a');
     for(let i=0;i<count;i++){
       rect(c,a*(i+.5)-1,a/2,2,SIDE-a,'#72472c');
       rect(c,a/2,a*(i+.5)-1,SIDE-a,2,'#72472c');
     }
     for(const i of [3,7,11])for(const j of [3,7,11])disc(c,a*(i+.5),a*(j+.5),6,'#563623');
   }
   for(let i=0;i<s.board.length;i++){
     const r=Math.floor(i/count),k=i%count,x=(k+.5)*a,y=(r+.5)*a,v=s.board[i];
     const last=s.last?.to===i;
     if(!g)rect(c,k*a+(chess?0:2),r*a+(chess?0:2),a-(chess?0:4),a-(chess?0:4),chess?((k+r)%2?'#88604e':'#efd4ab'):((k+r)%2?'#33735d':'#36795f'));
     if((!g&&last)||s.last?.from===i)rect(c,k*a,r*a,a,a,'#ffc7429e');
     if(selected===i)rect(c,k*a,r*a,a,a,'#b591ff');
     if(s.id==='chess'&&s.check&&Math.abs(v)===6&&(v>0?0:1)===s.turn)rect(c,k*a,r*a,a,a,'#f65853');
     if(!g&&allowed.includes(i)){
       if(chess){
         // 이동 가능한 칸을 채우고, 잡을 수 있는 기물은 따뜻한 테두리로 구별한다.
         const capture = !!v || (s.id==='chess'&&s.enPassant===i&&Math.abs(s.board[selected])===1);
         const left=k*a, top=r*a;
         rect(c,left,top,a,a,capture?'#bf4946':'#277664');
         rect(c,left+5,top+5,a-10,a-10,capture?'#ffbf8b':'#bdfbd8');
         rect(c,left+11,top+11,a-22,a-22,capture?'#e0795c':'#69c9ad');
       }else{
         disc(c,x,y,a*.145,'#e2ed9b');
         disc(c,x,y,a*.102,'#77a06b');
       }
     }
     if(!v)continue;
     c.fillStyle='#170f234b';c.beginPath();c.ellipse(x+a*.03,y+a*.065,a*(chess?.43:.47),a*(chess?.36:.43),0,0,Math.PI*2);c.fill();
     const group=this.piece(i,pos(k,count),pos(r,count),v,chess,cell);
     if(g&&(last||s.id==='gomoku'&&s.line.includes(i)))this.box(group,0,.26,0,.27,.04,.27,last?'#ef4f39':'#60dcd2',true);
     if(last)this.drop=group;
   }
 }
 pick(x:number,z:number){
   if(!this.current||Math.abs(x)>=4||Math.abs(z)>=4)return -1;
   const size=this.current.size;
   return Math.floor((x+4)*size/8)+Math.floor((z+4)*size/8)*size;
 }
 hover(n:number){
   const s=this.current;
   if(n===this.hovering)return false;
   this.hovering=n;this.border.visible=false;
   if(!s||n<0||!this.enabled)return true;
   if(s.id==='gomoku'&&s.board[n]||s.id==='othello'&&!this.candidates.includes(n))return true;
   const size=s.size;
   this.border.position.set(pos(n%size,size),.046,pos(Math.floor(n/size),size));
   this.border.scale.set(8/size,1,8/size);this.border.visible=true;
   return true;
 }
 tick(now:number){
   if(!this.drop)return false;
   const t=Math.max(0,Math.min(1,(now-this.dropAt)/310));
   this.drop.position.y=this.landing+.66*(1-t)**2+.13*Math.abs(Math.sin(t*2*Math.PI))*(1-t);
   if(t>=1){this.drop=null;return false}return true;
 }
 rebuild(s:GameState,selected:number,mine:boolean,moves:number[]){
   const changed=this.current?.ply!==s.ply;
   this.current=s;this.candidates=moves;this.enabled=mine;
   this.border.visible=false;this.hovering=-1;
   this.targets=[];this.men.clear();this.drop=null;
   this.wide=4.72;
   this.classic(s,selected,moves);
   for(const g of this.men.children){
      for(const m of g.children){m.userData.cell=g.userData.cell;this.targets.push(m as T.Mesh)}
   }
   if(changed&&this.drop){this.dropAt=performance.now();this.landing=0}else this.drop=null;
   this.skin.needsUpdate=true;
 }
 dispose(){
   this.scene.clear();this.textures.forEach(t=>t.dispose());this.materials.forEach(m=>m.dispose());
   this.custom.forEach(m=>m.dispose());this.boxGeo.dispose();this.coinGeo.dispose();
 }
}
