import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import type { Camera } from 'three';
import { officeColor } from '../render/officeColor.ts';

type Point = [number, number, number];
type Block = { root: Group; shine: Mesh; since:number };

/** 면마다 불투명도를 정해 몸통은 투명하게 두고, 모서리와 얼음 조각만 선명하게 그린다. */
function crystalGeometry(glints = false) {
  const points:number[] = [], colors:number[] = [];
  function triangle(a:Point,b:Point,c:Point,hex:number,opacity:number) {
    const tint=officeColor(hex);
    points.push(...a,...b,...c);
    for(let i=0;i<3;i++)colors.push(tint.r,tint.g,tint.b,opacity);
  }
  function quad(a:Point,b:Point,c:Point,d:Point,hex:number,opacity:number) {
    triangle(a,b,c,hex,opacity); triangle(a,c,d,hex,opacity);
  }
  // 높이를 중심축 기준으로 잡아 들어 올리거나 던질 때 결정과 사람이 함께 구른다.
  const ring=(width:number,flat:number,y:number):Point[]=>[
    [-flat,y,-width],[flat,y,-width],[width,y,-flat],[width,y,flat],
    [flat,y,width],[-flat,y,width],[-width,y,flat],[-width,y,-flat],
  ];
  const foot=ring(.44,.31,-.79), base=ring(.56,.36,-.62);
  const top=ring(.56,.36,.58), cap=ring(.42,.29,.81);
  function turn(side:number,x:number,y:number,z:number):Point {
    return side===0?[x,y,z]:side===1?[z,y,-x]:side===2?[-x,y,-z]:[-z,y,x];
  }
  if(!glints) {
    for(let i=0;i<8;i++){
      const j=(i+1)%8, edge=i%2===1;
      quad(foot[i],base[i],base[j],foot[j],edge?0x86f6ff:0x2696e4,.88);
      triangle(base[i],top[i],base[j],edge?0x348edb:0x349cf5,edge?.7:.31);
      triangle(top[i],top[j],base[j],edge?0x98edff:0x7adfff,edge?.8:.23);
      triangle(top[i],cap[i],cap[j],edge?0xf3ffff:0x90faff,edge?.96:.62);
      triangle(top[i],cap[j],top[j],edge?0x509ce2:0xc7fbff,.8);
      triangle(cap[i],[-.09,.85,.07],cap[j],i%3===0?0xabfdff:0x73cdff,i%2?.57:.33);
    }
  }
  for(let side=0;side<4;side++){
    const p=(x:number,y:number,z=.565)=>turn(side,x,y,z);
    if(glints){
      // 픽셀 크기의 십자 섬광. 네 방향에 달아 카메라 회전 중에도 반짝인다.
      const x=side%2?.37:-.34,y=side%2?.36:.52;
      quad(p(x-.024,y-.134),p(x+.024,y-.134),p(x+.024,y+.134),p(x-.024,y+.134),0xffffff,1);
      quad(p(x-.094,y-.028),p(x+.094,y-.028),p(x+.094,y+.028),p(x-.094,y+.028),0xffffff,1);
      continue;
    }
    quad(p(-.36,-.62),p(-.3,-.62),p(-.3,.58),p(-.36,.58),0xb3f7ff,.85);
    quad(p(-.36,.54),p(.36,.54),p(.36,.59),p(-.36,.59),0xe5ffff,.89);
    quad(p(-.36,-.62),p(.36,-.62),p(.36,-.55),p(-.36,-.55),0x73edff,.88);
    quad(p(-.29,.17),p(-.22,.17),p(-.04,.43),p(-.11,.43),0xf0ffff,.79);
    quad(p(-.15,.19),p(-.11,.19),p(.04,.4),p(0,.4),0xc0ffff,.82);
    triangle(p(-.35,-.58),p(.35,-.58),p(.34,-.14),0x3fa7ed,.49);
    // 바닥에 삐죽 솟은 조각은 본체와 같은 지오메트리에 묶는다.
    for(const dir of [-1,1]){
      const x=.37*dir, y=dir===1?-.17:-.37;
      const tip=p(x+dir*.19,y,.64), low=p(x,-.73,.73);
      triangle(p(x-.16,-.72,.45),low,tip,0xb8ffff,.95);
      triangle(low,p(x+.16,-.72,.45),tip,0x508fe8,.94);
      triangle(p(x-.16,-.72,.45),tip,p(x+.16,-.72,.45),0x71eaff,.79);
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(points,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,4));
  return geometry;
}

/** 한 판 동안 같은 결정과 섬광을 공유하고 얼어붙는 순간에만 잠깐 커졌다가 가라앉는다. */
export class FreezeIce {
  private block=crystalGeometry();
  private glints=crystalGeometry(true);
  private surface=new MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false});
  private sparkle=new MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:DoubleSide,forceSinglePass:true});
  private blocks=new Map<number,Block>();
  private axis=new Vector3();
  show(parent:Group,index:number,frozen:boolean,x:number,z:number,lift:number,roll:number,reduced=false,camera?:Camera) {
    let item=this.blocks.get(index);
    if(!frozen){
      if(item)item.root.visible=false;
      return;
    }
    const now=performance.now()/1000;
    if(!item){
      const root=new Group(), shine=new Mesh(this.glints,this.sparkle);
      root.add(new Mesh(this.block,this.surface),shine);
      parent.add(root); item={root,shine,since:now}; this.blocks.set(index,item);
    }
    const {root,shine}=item;
    if(!root.visible)item.since=now;
    root.visible=true;
    const pop=reduced?0:Math.sin(Math.min(1,(now-item.since)/.26)*Math.PI);
    const scale=1+pop*.085;
    // 도트 인물은 항상 화면을 본다. 결정도 발을 축으로 기울여 머리와 몸을 감싸되 윗면은 보이게 한다.
    if(camera){
      this.axis.setFromMatrixColumn(camera.matrixWorld,0);
      const tilt=Math.asin(Math.min(1,Math.max(-1,camera.matrixWorld.elements[9])));
      root.quaternion.setFromAxisAngle(this.axis,Math.min(0,.30-tilt));
      root.position.set(0,.82*scale,0).applyQuaternion(root.quaternion);
      root.position.x+=x;root.position.y+=lift;root.position.z+=z;
      if(roll)root.rotateOnWorldAxis(this.axis.setFromMatrixColumn(camera.matrixWorld,2),roll);
    } else {
      root.position.set(x,lift+.82*scale,z);
      root.rotation.z=roll;
    }
    root.scale.setScalar(scale);
    shine.scale.y=reduced?1:1+Math.sin(now*3+index)*.13;
  }
  dispose(){
    for(const {root} of this.blocks.values())root.removeFromParent();
    this.blocks.clear();
    this.sparkle.dispose();this.surface.dispose();this.block.dispose();this.glints.dispose();
  }
}
