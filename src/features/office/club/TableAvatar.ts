import * as T from 'three';
import { officeArtFromPalette, officeDefaultPaletteFor, OFFICE_SPRITE_H, OFFICE_SPRITE_W } from '../domain/officeSprite.ts';

type Portrait = { id:string; avatar?:string };
const HEIGHT = 2.28;
const WIDTH = HEIGHT * OFFICE_SPRITE_W / OFFICE_SPRITE_H;

/** 좌석은 게임판의 양 끝에 고정한다. 사무실의 정면 도트 그림을 그대로 쓴다. */
export class TableAvatar {
  readonly root = new T.Group();
  private readonly paper = document.createElement('canvas');
  private readonly map: T.CanvasTexture;
  private readonly sprite: T.Sprite;
  private readonly stand: T.Mesh<T.CylinderGeometry,T.MeshLambertMaterial>;
  private readonly ring: T.Mesh<T.CylinderGeometry,T.MeshLambertMaterial>;
  private image?: HTMLImageElement;
  private source = '';
  private raised = false;
  private since = -Infinity;

  constructor(readonly seat:number, white:boolean) {
    this.paper.width = OFFICE_SPRITE_W;
    this.paper.height = OFFICE_SPRITE_H;
    this.map = new T.CanvasTexture(this.paper);
    this.map.colorSpace = T.SRGBColorSpace;
    this.map.minFilter = this.map.magFilter = T.NearestFilter;
    this.map.generateMipmaps = false;
    this.sprite = new T.Sprite(new T.SpriteMaterial({map:this.map, transparent:true, depthWrite:false}));
    this.sprite.scale.set(WIDTH, HEIGHT, 1);
    this.sprite.center.set(.5,0);
    this.stand = new T.Mesh(new T.CylinderGeometry(.68,.72,.08,24),
      new T.MeshLambertMaterial({color:white?'#fff0cf':'#302d40'}));
    this.stand.position.y = -.045;
    this.ring = new T.Mesh(new T.CylinderGeometry(.73,.75,.055,24),
      new T.MeshLambertMaterial({color:'#c89a59'}));
    this.ring.position.y = -.11;
    this.root.position.set(0,-.33,seat===0 ? 5.9 : -5.9);
    this.root.add(this.sprite,this.stand,this.ring);
  }

  setPlayer(person:Portrait,redraw:()=>void) {
    const source = person.id+'|'+(person.avatar??'');
    if(this.source===source) return;
    this.source=source;
    if(this.image)this.image.onload=null;
    const ctx=this.paper.getContext('2d')!;
    const pixels=officeArtFromPalette(officeDefaultPaletteFor(person.id)).D;
    const data=ctx.createImageData(pixels.w,pixels.h);
    data.data.set(pixels.data);
    ctx.putImageData(data,0,0);
    this.map.needsUpdate=true;
    if(!person.avatar?.startsWith('data:image/png;base64,'))return;
    const img=new Image();
    this.image=img;
    img.onload=()=>{
      if(img!==this.image)return;
      ctx.imageSmoothingEnabled=false;
      ctx.clearRect(0,0,this.paper.width,this.paper.height);
      ctx.drawImage(img,0,0,this.paper.width,this.paper.height);
      this.map.needsUpdate=true;
      redraw();
    };
    img.src=person.avatar;
  }

  turn(active:boolean,animate:boolean) {
    if(active && !this.raised && animate)this.since=performance.now();
    this.raised=active;
    this.ring.material.color.set(active?'#65eac2':'#c89a59');
  }

  update(now:number,yaw:number) {
    const elapsed=Math.min(1,(now-this.since)/340);
    this.sprite.position.y=.16*Math.sin(Math.PI*elapsed);
    // 반대편으로 돌려 봐도 가까운 캐릭터가 기물을 가리지 않게 한다.
    const near=Math.cos(yaw)*(this.seat===0 ? 1 : -1);
    this.sprite.material.opacity=1-.84*T.MathUtils.smoothstep(near,.28,.75);
    return elapsed<1;
  }

  /** 말풍선이 기물을 덮지 않게 화면을 향하는 스프라이트 얼굴 양옆을 구한다. */
  face(camera:T.PerspectiveCamera, rect:DOMRect) {
    const eye = this.root.position.clone().applyMatrix4(camera.matrixWorldInverse);
    eye.y += HEIGHT * .7 + this.sprite.position.y;
    const half = WIDTH * .43 * rect.width * .5 * camera.projectionMatrix.elements[0] / -eye.z;
    eye.applyMatrix4(camera.projectionMatrix);
    return {x:rect.left + (1 + eye.x) * rect.width * .5, y:rect.top + (1 - eye.y) * rect.height * .5, half};
  }

  /** 카메라 맞춤에 필요한 화면 방향 사각형. */
  extent(camera:T.PerspectiveCamera, project:(x:number,y:number)=>void) {
    const p=this.root.position.clone().applyMatrix4(camera.matrixWorldInverse);
    const z=-p.z;
    if (z<=0) return;
    const xScale=camera.projectionMatrix.elements[0]/z, yScale=camera.projectionMatrix.elements[5]/z;
    project((p.x-WIDTH/2)*xScale,(p.y-.54)*yScale);
    project((p.x+WIDTH/2)*xScale,(p.y+HEIGHT+.08)*yScale);
  }

  dispose(){
    if(this.image)this.image.onload=null;
    this.sprite.material.dispose();
    this.map.dispose();
    for(const m of [this.stand,this.ring]){m.geometry.dispose();m.material.dispose()}
    this.root.removeFromParent();
  }
}
