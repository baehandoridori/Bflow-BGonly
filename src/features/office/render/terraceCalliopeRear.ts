import { BufferGeometry, CanvasTexture, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, NearestFilter, Vector3 } from 'three';
import type { BoxGeometry, Color } from 'three';
import { officeColor } from './officeColor.ts';
import { calliopeEast, calliopeWest } from './terraceSite.ts';
import type { TerraceTone } from './terraceSky.js';

// 칼리오페 후면. 23길에 닿은 정면을 기준으로 삼거리 쪽의 긴 날개와 안쪽으로 들어간 중정을 구분한다.
// 항공사진과 OSM 299770504(© OpenStreetMap contributors)의 꺾임을 압축했다. 창과 설비의 개수는 추정.
// x는 테라스 중앙이 원점, z는 전면 유리가 원점. 이 좌표에는 아직 마을 전체의 깊이 축소가 들어가지 않는다.
type Point = readonly [number, number];
const wall = 6.7;
const a: Point = [calliopeWest, wall], b: Point = [-6.12, 10.48], c: Point = [-2.75, 10.1];
const d: Point = [-2.75, 8.57], e: Point = [calliopeEast, 8.18], f: Point = [calliopeEast, wall];
const split: Point = [-2.75, wall];
const width = 320, height = 140;
const silver = '#b5bdc3', bone = '#e0e1de', slate = '#5c6474';
const olive = '#476847', jade = '#657f4f', lime = '#88a358';

/** 같은 그림의 일부를 잘라 사선 벽과 두 지붕에 나눠 쓴다. 차광막과 식재대는 입체로 올린다. */
function envelope(h: number) {
  const vertices: number[] = [], uv: number[] = [], index: number[] = [];
  const vertex = ([x,z]: Point, y: number, u: number, v: number) => {
    vertices.push(x,y,z); uv.push(u / width, 1 - v / height);
  };
  const quad = (k: number) => index.push(k,k+1,k+2, k,k+2,k+3);
  const facade = (p: Point, q: Point, start: number, span: number) => {
    const k = vertices.length / 3;
    vertex(p,0,start,97); vertex(q,0,start+span,97);
    vertex(q,h,start+span,1); vertex(p,h,start,1);
    quad(k);
  };
  facade(a,b,1,63); facade(b,c,66,56); facade(c,d,124,24);
  facade(d,e,150,132); facade(e,f,284,33);
  const roof = (p: Point,q: Point,r: Point,s: Point) => {
    const k = vertices.length / 3;
    for (const point of [p,q,r,s])
      vertex(point,h,(point[0]-calliopeWest)*12+1,100+(point[1]-wall)*10);
    quad(k);
  };
  roof(a,b,c,split); roof(split,d,e,f);
  // 23길 북서쪽 코너. 계단 위의 밝은 상가와 그 아래 움푹 들어간 주차장 입구.
  // 벽 바깥의 표지판과 가게 유리만 이 그림에 넣고 문 아래는 실제로 터 둔다.
  function sign(x: number,y: number,z: number,w: number,h: number,v: number,pixels: number) {
    const k = vertices.length/3;
    vertex([x,z],y,160,v+pixels); vertex([x-w,z],y,316,v+pixels);
    vertex([x-w,z],y+h,316,v); vertex([x,z],y+h,160,v);
    quad(k);
  }
  sign(-8.32,1.04,.85,2.47,.34,100,17);
  sign(-8.32,1.43,1.46,2.47,1.05,118,20);
  const shell = new BufferGeometry();
  shell.setAttribute('position',new Float32BufferAttribute(vertices,3));
  shell.setAttribute('uv',new Float32BufferAttribute(uv,2));
  shell.setIndex(index);
  shell.computeVertexNormals();
  return shell;
}

function paintRear(ctx: CanvasRenderingContext2D, tone: TerraceTone) {
  const tint = (hex: string) => tone.tint(hex,.68);
  const light = tint(tone.wet?'#babcb9':'#e1dfd6'), grout = tint('#b1aca7'), sill = tint('#93949c');
  const ink = tint('#31384b'), glass = tint('#486177'), shadow = tint('#636978');
  const box = (x: number,y: number,w: number,h: number,c: string) => {
    ctx.fillStyle=c; ctx.fillRect(x,y,w,h);
  };
  box(0,0,width,height,light);
  for (const [from,to,panes] of [[1,64,3],[66,122,3],[124,148,1],[150,282,7],[284,317,2]]) {
    const w = to-from;
    box(from,1,w,96,grout);
    for (let floor=0; floor<4; floor++) {
      const y=2+floor*24;
      box(from,y,w,20,light);
      box(from,y+20,w,2,sill);
      box(from,y+22,w,1,shadow);
      for (let i=0;i<panes;i++) {
        const key = 19*i+floor*11+from;
        const x=from+Math.floor(w*i/panes), end=from+Math.floor(w*(i+1)/panes);
        box(x,y,1,20,grout);
        if (i===0 && from===66 || key%13===0) {
          // 압출 루버와 뒤쪽 계단실의 좁은 채광창
          box(x+5,y+5,7,9,shadow);
          for(let j=0;j<4;j++) box(x+5,y+5+2*j,7,1,sill);
          continue;
        }
        const ww=end-x-6;
        const lit = (key*17%23)/23 < tone.n*.42 && floor!==3;
        box(x+3,y+3,ww,14,ink);
        box(x+4,y+4,ww-2,11,lit?(key%3?'#e6c795':'#adc3d7'):glass);
        box(x+3,y+16,ww,2,sill);
        box(x+4,y+5,ww-2,1,lit?'#fff2ce':shadow);
        box(x+Math.floor(ww/2)+3,y+4,1,12,ink);
        if (key%3===0) box(x+4,y+4,ww-2,2+(key%4),sill);
      }
    }
    for(const x of [from+1,to-3]) {
      box(x,2,2,94,shadow); box(x,2,1,94,sill);
      for(let j=6;j<96;j+=19) box(x-1,j,4,1,ink);
    }
  }
  box(185,75,22,22,shadow);
  box(186,76,19,21,ink);
  for (const x of [187,196]) { box(x,77,8,9,glass); box(x,87,8,9,sill); }
  box(194,74,6,2,tone.n>.3?'#ffedbc':light);
  const tile=tint(tone.snow?'#f6f9ff':tone.wet?'#999da3':'#cccbc5');
  box(0,99,157,41,tile);
  for(let i=6;i<157;i+=11) box(i,99,1,41,grout);
  for(let i=104;i<140;i+=9) box(0,i,157,1,grout);
  box(160,100,156,17,tint('#223776'));
  box(160,118,156,20,glass);
  box(160,118,62,20,tint('#b82534'));
  box(167,120,46,18,ink);
  for(let i=0;i<5;i++)box(167+i*10,120,1,18,sill);
  box(224,119,92,5,tone.n>.3?'#ffd976':tint('#e8bb53'));
  for(let i=0;i<4;i++) box(229+i*27,124,2,14,sill);
  const letter: Record<string, string> = {
    N:'1000111001101011001110001', I:'1111100100001000010011111', C:'0111110000100001000001111',
    E:'1111110000111101000011111', P:'1111010001111101000010000', A:'0111010001111111000110001',
    R:'1111010001111101001010001', K:'1000110010111001001010001',
  };
  for (const [i,key] of Array.from('NICEPARK').entries()) {
    for(let j=0;j<25;j++)if(letter[key][j]==='1')box(165+13*i+j%5*2,104+Math.floor(j/5)*2,2,2,i===4?'#ffdb54':'#eef1e9');
  }
  box(277,102,35,13,tint('#a73437'));
  box(281,107,26,2,'#faf6e2'); box(302,105,4,6,'#faf6e2');
  box(70,101,57,2,shadow);
  for(let k=74;k<126;k+=7)box(k,101,1,2,sill);
}

export function calliopeRear(unit: BoxGeometry, h: number) {
  const canvas=document.createElement('canvas');
  canvas.width=width; canvas.height=height;
  const ctx=canvas.getContext('2d')!;
  const map=new CanvasTexture(canvas);
  map.minFilter=map.magFilter=NearestFilter; map.generateMipmaps=false;
  const shell=new Mesh(envelope(h),new MeshBasicMaterial({map}));
  shell.name='calliope-rear';
  const transforms: Matrix4[]=[], colors: string[]=[];
  const size=new Vector3();
  const box=(x:number,y:number,z:number,w:number,v:number,l:number,pigment:string,angle=0)=>{
    transforms.push(new Matrix4().makeRotationY(angle).scale(size.set(w,v,l)).setPosition(x,h+y,z));
    colors.push(pigment);
  };
  // 실제 날개 끝선을 따라가는 옥상 턱과 얇은 금속 난간
  for(const [p,q] of [[a,b],[b,c],[c,d],[d,e],[e,f]]) {
    const x=(p[0]+q[0])/2,z=(p[1]+q[1])/2,dx=q[0]-p[0],dz=q[1]-p[1];
    const length=Math.hypot(dx,dz), yaw=-Math.atan2(dz,dx);
    box(x,.105,z,length+.06,.21,.15,silver,yaw);
    box(x,.22,z,length+.06,.06,.18,bone,yaw);
    box(x,.54,z,length,.052,.045,slate,yaw);
    const n=Math.ceil(length/.96);
    for(let k=0;k<n;k++)box(p[0]+dx*k/n,.38,p[1]+dz*k/n,.05,.31,.05,slate);
  }
  // 입구 안쪽의 옹벽, 내려가는 길의 음영, 황색 처마와 난간
  box(-9.55,.034-h,2.88,2.48,.04,4.1,'#353849');
  box(-9.55,.67-h,4.86,2.5,1.33,.15,'#202435');
  for(const x of [-10.69,-8.40]) {
    box(x,.71-h,2.95,.18,1.41,3.96,'#77737a');
    box(x,1.95-h,3.09,.17,1.11,3.17,bone);
  }
  // 간판(z=.85)보다 안쪽에서 슬래브가 시작되어 입구를 가리지 않는다.
  box(-9.55,1.25-h,3.02,2.47,.33,4.09,slate);
  box(-9.55,1.95-h,3.13,2.46,1.08,3.27,'#b2aca5');
  box(-9.55,2.52-h,3.09,2.53,.14,3.45,'#8a8884');
  box(-9.55,2.44-h,1.29,2.57,.15,.62,bone);
  box(-9.98,2.34-h,1.06,1.52,.08,.09,'#edbf5f');
  box(-8.81,2.34-h,1.06,.81,.08,.09,'#bc3842');
  for(let i=0;i<6;i++)box(-8.42-i*.45,1.65-h,.97,.033,.55,.034,silver);
  for(const y of [1.55,1.73,1.92])box(-9.55,y-h,.97,2.41,.037,.04,bone);
  // 낮은 옥상 중앙에 길게 놓인 식재대와 환기 배관. 끝을 비워 뒤쪽 출입문까지 통로를 남긴다.
  box(.24,.15,7.15,4.92,.3,.72,slate);
  for(let i=0;i<9;i++) {
    const x=-1.91+i*.54, top=.67+.08*((i*17)%5);
    box(x,.4,7.13,.59,.23,.65,olive);
    box(x,top-.24,7.15,.49,.4,.55,jade);
    box(x-.04,top,7.08,.41,.14,.35,i%3?lime:jade);
  }
  // 삼거리 끝 흰 옥탑과 후면 방화문, 옆의 실외기 덕트
  box(-4.69,.8,8.12,2.53,1.6,1.97,'#cfccc4');
  box(-4.69,1.64,8.12,2.74,.1,2.14,bone);
  box(-4.14,.69,9.12,.74,1.38,.054,slate);
  box(-4.14,.92,9.156,.55,.54,.03,'#36445e');
  for(let j=0;j<5;j++) box(-5.35,.83+j*.075,9.12,.77,.04,.04,slate);
  for(let i=0;i<3;i++) {
    const x=2.97+i*.77;
    box(x,.27,7.34,.69,.54,.54,bone);
    box(x,.54,7.34,.48,.024,.42,slate);
    for(let j=0;j<3;j++)box(x-.1+j*.1,.552,7.34,.035,.021,.42,silver);
    box(x,.26,7.62,.54,.33,.033,slate);
  }
  // 배수관은 벽에서 떨어져 보이지 않도록 발코니 결구에 맞춘다.
  for(const x of [-2.5,2.38,5.13]) {
    const z=d[1]+(x-d[0])/(e[0]-d[0])*(e[1]-d[1]);
    box(x,-h/2,z+.05,.085,h,.08,silver);
    for(let i=0;i<4;i++)box(x,-.43-i*h/4,z+.06,.11,.065,.094,slate);
  }
  const trim=new InstancedMesh(unit,new MeshBasicMaterial(),transforms.length);
  transforms.forEach((m,i)=>trim.setMatrixAt(i,m));
  transforms.length=0;
  trim.name='calliope-roof-garden';
  const fall = new Map([[olive,'#774e39'],[jade,'#b1683e'],[lime,'#dca24c']]);
  function paint(tone:TerraceTone) {
    paintRear(ctx,tone); map.needsUpdate=true;
    const palette=new Map<string,Color>();
    colors.forEach((base,i)=>{
      let color=palette.get(base);
      if (!color) {
        const hue=tone.snow&&(base===bone||base===lime)?'#edf4fb':tone.fall===2?fall.get(base)??base:base;
        color=officeColor(tone.tint(hue,.68)); palette.set(base,color);
      }
      trim.setColorAt(i,color);
    });
    trim.instanceColor!.needsUpdate=true;
  }
  return {shell,trim,paint,dispose() {
    map.dispose();shell.geometry.dispose();shell.material.dispose();
    trim.dispose();trim.material.dispose();
  }};
}
