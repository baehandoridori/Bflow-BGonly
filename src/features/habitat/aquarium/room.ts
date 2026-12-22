import { dot, snap, type Brush } from './bed.ts';
import { furniture, officeScreen } from './officeDecor.ts';

// The transparent openings are windows. The live terrace fills them in water.ts.
// All furniture here is stable until the canvas dimensions change.
export function paintRoom(c:Brush,w:number,h:number,padX:number,padY:number) {
  c.save();
  c.clearRect(0,0,c.canvas.width,c.canvas.height);
  c.translate(padX,padY);
  c.imageSmoothingEnabled=false;
  const rect=(color:string,x:number,y:number,width:number,height=1)=>
    dot(c,color,x,y,Math.max(1,snap(width)),Math.max(1,snap(height)));
  const u=Math.max(1,h/208),left=-padX,span=w+2*padX, frame='#4d5366', ink='#292837';
  const sill=snap(.294*h),floor=snap(.692*h);
  // Blue-gray aluminium partitions and a pale office wall around the long window.
  rect('#d8d0bd',left,sill,span,h+padY);
  for(let i=-2;i<=2;i++) {
    const x=w*(.5+i*.30);
    rect(frame,x-2*u,-padY,5*u,sill+padY);
    rect('#969da1',x-2*u,-padY,u,sill+padY);
    rect('#353c51',x+2*u,-padY,u,sill+padY);
  }
  rect('#7b818a',left,sill-5*u,span,5*u);
  rect('#eff2e5',left,sill-u,span,2*u);
  rect('#908e89',left,sill+u,span,2*u);
  rect('#b8b4a8',left,sill+3*u,span,3*u);
  rect('#877d74',left,floor-6*u,span,6*u);
  rect('#665954',left,floor-u,span,u);
  // Staggered oak boards like the office floor.
  for(let j=0;j<12;j++){
    const y=floor+j*12*u;
    rect('#725a4a',left,y,span,12*u);
    for(let i=-1;i<=span/(56*u);i++) {
      const x=left+56*i*u+(j%2)*28*u;
      rect(['#977960','#8b705b','#826957','#947660'][(i+j*3+8)%4],x+u,y+u,55*u,11*u);
      rect('#aa8c71',x+u,y+u,55*u,u);
    }
  }
  const sx=-padX*.62;
  const shelfW=Math.min(padX*.78,h*.48);
  rect('#644f47',sx-shelfW*.5,floor+.039*h,shelfW+5*u,4*u);
  rect('#6c5546',sx-shelfW*.5,floor+.046*h-shelfW*1.18,shelfW+4*u,shelfW*1.18);
  rect('#a88e71',sx-shelfW*.5,floor+.046*h-shelfW*1.18,shelfW+4*u,3*u);
  furniture(c,'shelf',sx,floor+.045*h,shelfW);
  const deskY=.615*h, deskX=w+.52*padX,deskW=padX*1.1;
  rect('#6d5547',w+.28*padX,deskY,5*u,.17*h);
  rect('#6d5547',w+.91*padX,deskY,5*u,.17*h);
  rect('#d8b98f',w,deskY-8*u,deskW,10*u);
  rect('#e8cca3',w,deskY-8*u,deskW,2*u);
  rect('#ad906d',w,deskY+2*u,deskW,4*u);
  officeScreen(c,deskX,deskY-6*u,Math.min(padX*.54,h*.31));
  // The short side cabinet and the small office plant in front frame the glass.
  const top=h*1.042;
  rect('#e0c39a',left,top-13*u,span,16*u);
  rect('#b59874',left,top+u,span,10*u);
  rect('#765c50',left,top+9*u,span,3*u);
  const door=span/4;
  for(let i=0;i<4;i++) furniture(c,'cabinet',left+(i+.5)*door,top+11*u+door*.45,door,door*.45);
  const plant=Math.min(padX*.79,h*.39);
  for(const [x,d] of [[-padX*.43,1],[w+padX*.53,.76]]) {
    rect('#997a60',x-d*plant*.38,top-5*u,d*plant*.72,3*u);
    furniture(c,'plant',x,top-6*u,d*plant);
  }
  // Cabinet, top and bottom rails match the glass box on the office floor.
  rect('#8d7461',-5*u,h+6*u,w+14*u,6*u);
  rect(ink,-4*u,-7*u,w+8*u,h+15*u);
  rect('#736475',-4*u,-8*u,w+8*u,3*u);
  rect('#a2a9ac',-3*u,-8*u,w+6*u,u);
  rect('#453955',-4*u,-5*u,w+8*u,4*u);
  rect('#83d8d7',-u,-u,w+2*u,u);
  rect('#647a84',-3*u,0,2*u,h);
  rect('#4f6170',w+u,0,2*u,h);
  rect('#443957',-3*u,h+u,w+6*u,5*u);
  rect('#70677d',-3*u,h+u,w+6*u,u);
  rect('#95ffd2',w-16*u,h+3*u,8*u,2*u);
  c.restore();
}
