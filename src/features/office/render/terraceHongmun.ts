import {
  BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, InstancedMesh, Matrix4,
  Mesh, MeshBasicMaterial, NearestFilter, Vector3,
} from 'three';
import type { BoxGeometry, Color } from 'three';
import type { TerraceTone } from './terraceSky.js';
import { officeColor } from './officeColor.ts';

// 23길에서 보이는 긴 유리 띠와 홍익로에서 보이는 관통문은 같은 건물이다.
// 와우산로 축에 대해 비스듬한 홍문관 앞면을 기준으로, +x는 교내, +z는 정문의 오른쪽.
export const campus = { x: 49, z: 14.9, yaw: .39 };
type Point = [number, number, number];
const stone = '#cdc8be', shade = '#aaa6a3', steel = '#afb9ba', ink = '#383c48', red = '#c73341';
const gold = '#f4bb3c', lamp = '#fff0c0', white = '#efeadb';

/** 건물과 도로·수목은 상자 한 묶음, 곡면 유리와 글자는 점 그림 한 장. */
export function createHongmun(unit: BoxGeometry, cx: number, farZ: number, ground: number) {
  const group = new Group();
  group.name = 'hongmun';
  group.position.set(cx + campus.x, ground, farZ + campus.z);
  group.rotation.y = campus.yaw;
  const matrices: Matrix4[] = [], colors: string[] = [], size = new Vector3();
  function box(x: number,y: number,z: number,w: number,h: number,d: number,color: string,pitch = 0) {
    matrices.push(new Matrix4().makeRotationZ(pitch).scale(size.set(w,h,d)).setPosition(x,y,z));
    colors.push(color);
  }
  const vertices: number[] = [], uv: number[] = [];
  // -X를 향한 면. t는 아틀라스 윗변 기준.
  function face(x1: number,z1: number,x2: number,z2: number,y: number,h: number,
    s: number,t: number,w: number,d: number) {
    const a: Point = [x1,y,z1], b: Point = [x2,y,z2], c: Point = [x2,y+h,z2], e: Point = [x1,y+h,z1];
    vertices.push(...a,...b,...c,...a,...c,...e);
    const l = s/1024, r = (s+w)/1024, top = 1-t/256, bottom = 1-(t+d)/256;
    uv.push(l,bottom,r,bottom,r,top,l,bottom,r,top,l,top);
  }
  // 비어 있는 통로(폭 16칸) 위에 놓인 두꺼운 보와 뒤로 물러난 옥탑.
  box(4.7,5,-18.5,9.4,10,21,stone);
  box(4.7,5,13,9.4,10,10,stone);
  box(4.7,10.85,-5.5,9.4,1.74,47,stone);
  box(5.15,16.13,-5.5,8.5,8.92,47,'#8caaa9');
  box(5.1,20.63,-5.5,8.6,.19,47,'#d0d2cd');
  box(5.3,21.32,-12,5.7,1.29,7.6,shade);
  box(5.3,22.01,-12,5.88,.13,7.86,stone);
  for (let i=0;i<7;i++) box(2.41,21.36,-15+i,.09,.83,.67,'#485d66');
  box(4.37,10.8,17,9.28,21.6,2.13,'#c2bdbb');
  for (const x of [.25,4.45,9.1]) box(x,9.84,0,.53,.33,16,shade);
  for (const z of [-7.65,7.65]) box(4.72,9.88,z,9.42,.26,.7,'#bcb9b6');
  for (const z of [-7.87,7.87]) for (const x of [2,6.1]) {
    box(x,4.95,z,.9,9.9,.34,'#b8b7b2');
    box(x,7.36,z,.34,.23,.43,lamp);
  }
  for (const z of [-8.7,-10.85,9,11,13,15,16.8])
    box(-.017,5.69,z,.04,11.38,.038,shade);
  for(let y=.69;y<11.5;y+=.84) {
    box(-.02,y,12.99,.047,.022,9.96,shade);
    box(-.02,y,-9.47,.047,.022,2.9,shade);
  }
  face(-.066,-10.47,-.066,-9.17,3,5.6,896,165,38,89);
  // 5개 띠의 유리 외피가 완만하게 휘도록 열마다 앞뒤 폭이 다른 입면.
  const curve = (i: number) => -.49 + 1.28 * Math.pow((i-12)/12,2);
  for(let i=0;i<24;i++){
    const z = -29+i*1.875, x = curve(i), next = curve(i+1);
    face(x,z,next,z+1.875,11.33,9.31,i*42,0,42,160);
    box(x-.012,15.98,z,.085,9.35,.064,steel);
    box((x+1)/2,20.58,z+.9375,1-x,.19,1.88,'#cbd1d1');
    box((x+1)/2,11.34,z+.9375,1-x,.15,1.88,'#7c9394');
  }
  for(const z of [-29,16]) box(.85,15.98,z,.24,9.32,.14,shade);

  // 23길에서 먼저 보이는 북쪽 끝 면과 유리 뒤쪽의 창호 모듈.
  for(let i=0;i<5;i++) {
    const y=12.16+i*1.79;
    for(const z of [-29.02,16.09]){
      box(5.02,y,z,8.4,1.42,.072,'#64868b');
      box(5.02,y+.58,z,8.4,.16,.155,'#95b4b4');
      box(5.02,y-.66,z,8.4,.16,.2,steel);
    }
    box(9.418,y,-6,.073,1.28,45,'#789497');
  }
  for(let i=0;i<9;i++) box(1.01+i,15.93,-29.09,.092,9.21,.13,steel);
  for(let i=0;i<6;i++){
    box(1.18+i*1.49,4.36,-29.04,.89,7.41,.09,'#92a6a4');
    for(let j=0;j<4;j++) box(1.18+i*1.49,1.37+2*j,-29.11,.76,1.03,.076,'#4b6872');
  }
  for(let i=0;i<6;i++){
    const x=1.29+i*1.39;
    box(x,9.961,0,.056,.057,15.72,'#85828a');
    for(const z of [-5.78,5.78]) box(x,9.912,z,.32,.041,.28,lamp);
  }
  for(const z of [-7.991,7.991]){
    for(let j=0;j<5;j++) box(4.1,1.73+j*1.68,z,8.2,.04,.023,shade);
    box(5.71,1.07,z,1.45,2.02,.055,ink);
    box(5.71,1.16,z*.996,1.19,1.61,.045,'#617986');
  }
  // 적갈색 띠창의 저층부와 붉은 사선 봉에 매단 검은 입구 지붕.
  box(-.36,4.72,-19.98,.84,9.38,17.9,'#c49389');
  face(-.798,-28.92,-.798,-11.03,.1,9.24,0,164,352,92);
  for(let i=0;i<4;i++) box(-.84,2.47+i*2.21,-19.96,.17,.13,18,'#ae766c');
  box(-1.86,2.09,-14.01,2.64,.18,5.79,ink);
  box(-3.15,2.14,-14.01,.067,.24,5.9,'#783b43');
  for (const z of [-16.45,-14.1,-11.57]) {
    box(-1.99,2.88,z,2.82,.062,.062,red,-.54);
    box(-1.93,2,z,1.27,.055,.14,lamp);
  }

  // 교차로의 회전부에서 교문까지. 양옆 광장의 벽돌 포장과 차도 사이를 분리한다.
  const brick = '#b48777', gray = '#62676c', butter = '#ffd974';
  for(const side of [-1,1]){
    const width = side<0 ? 6.3 : 8.8;
    box(side<0 ? -5.755 : -7.73,.003,side*(4.87+width/2),side<0 ? 24.89 : 28.84,.066,width,brick);
    for(let i=0;i<4;i++) box(side<0 ? -7.11 : -8.55,.041,side*(5.78+i*1.45),side<0 ? 22.06 : 24.94,.009,.23,'#d39979');
    for(let i=0;i<11;i++){
      const x = -20.38+i*1.59;
      box(x,.21,side*5.01,.23,.39,.23,'#77736a');
      box(x,.374,side*5.01,.25,.075,.25,gold);
    }
    box(-4.99,.192,side*4.89,14.12,.347,.19,shade);
    for(let i=0;i<16;i++) box(-11.94+i*.92,.57,side*4.89,.056,.83,.06,ink);
    for(const y of [.64,.97]) box(-5.01,y,side*4.89,13.95,.058,.062,'#525966');
  }
  box(-14.27,.009,0,20.94,.069,9.74,gray);
  for(let i=-8;i<=8;i++) box(-21.43,.049,i*.558,1.34,.01,.31,'#dedbd2');
  for(const x of [-19.98,-13.1,-4.51]) box(x,.052,0,.125,.012,9.44,white);
  for(const side of [-1,1]){
    const s=side;
    for(let i=0;i<7;i++) box(-19.43+i*2.93,.054,s*2.39,1.53,.016,.091,white);
    for(const z of [s*1.25,s*3.66]){
      const x = -16.6;
      box(x,.055,z,1.44,.02,.16,white);
      for(let i=0;i<4;i++) box(x+s*(.38+i*.17),.055,z,.18,.02,.91-i*.215,white);
    }
    for(let i=0;i<7;i++){
      const x = -10.11+i*1.79;
      box(x,.25,s*2.39,.09,.48,.085,'#e56a36');
      box(x,.411,s*2.39,.098,.086,.096,white);
    }
    box(-10.93,.32,s*.62,.61,.61,.51,gold);
    box(-10.99,.41,s*.62,.62,.085,.53,butter);
  }
  // 주차 통제실과 진입 차단기.
  box(-7.37,.153,0,7.89,.23,1.28,'#b48b39');
  for(let i=0;i<10;i++) for(const z of [-.635,.635]) box(-10.8+i*.77,.17,z,.38,.19,.05,ink);
  box(-7.8,.62,0,2.75,.96,1.01,steel);
  box(-7.8,1.28,0,2.78,.63,1.038,'#416274');
  for(const x of [-9.17,-8.23,-7.35,-6.44]) box(x,1.25,0,.069,.72,1.09,steel);
  box(-7.82,1.68,0,3.07,.21,1.29,'#e3dfcf');
  box(-8.94,2.06,0,.6,.76,1.14,'#274971');
  face(-9.25,-.57,-9.25,.57,1.68,.76,946,169,75,50);
  for(const x of [-10.11,-5.2]) {
    box(x,.58,0,.38,.92,.46,'#f3ebc8');
    box(x,.98,0,.39,.43,.47,'#272a31');
    box(x-.2,1.04,0,.035,.12,.24,'#94e1d9');
  }

  // 지상 가운데 차도와 양쪽 주차 램프를 서로 다른 경사로 분리한다.
  const slope = (from:number,to:number,h0:number,h1:number,z:number,width:number,depth:number,hex:string) =>
    box((from+to)/2,(h0+h1-depth)/2,z,Math.hypot(to-from,h1-h0),depth,width,hex,Math.atan2(h1-h0,to-from));
  slope(-3.82,6,.047,1.29,0,9.67,.15,gray);
  slope(-3.82,6,.061,1.304,0,.1,.018,gold);
  slope(6,22,1.29,2.75,0,4.82,.19,gray);
  slope(6,22,1.31,2.77,0,.11,.026,gold);
  for(const s of [-1,1]){
    slope(6,16,1.29,.12,s*3.61,2.38,.15,'#504e52');
    box(16,1.14,s*3.61,.32,2.07,2.42,'#1a1a28');
    box(16,2.29,s*3.6,.54,.32,2.49,shade);
    box(16.23,1.18,s*3.6,.78,2.38,2.54,shade);
    box(15.80,1.06,s*3.6,.097,1.88,2.19,'#191d2c');
    box(15.72,1.77,s*3.6,.091,.049,1.17,'#847a68');
    for (const k of [2.46,4.75]) box(15.74,1.03,s*k,.285,2.05,.121,'#797272');
    for(const k of [2.38,4.85]){
      const z=s*k;
      slope(-3.72,6,.24,1.47,z,.15,.25,stone);
      slope(6,16,1.49,2.32,z,.18,2.14,shade);
      for(const [y,c] of [[.33,white],[.52,red],[.7,red]] as const){
        slope(-3.71,6,.073+y,1.29+y,z,.063,.061,c);
        slope(6,16,1.29+y,2.2+y,z,.063,.061,c);
      }
      for(let i=0;i<=13;i++){
        const x=-3.63+1.5*i;
        box(x,.52+(x+3.63)*.124-Math.max(x-6,0)*.033,z,.063,.68,.07,steel);
      }
      for(let i=0;i<15;i++){
        const x=6.34+i*.64;
        box(x,1.35-(x-6)*.117,z-s*(k===4.85?.16:-.16),.655,.13,.17,i%2 ? gold : ink,-.117);
      }
    }
    slope(-3.6,6,.08,1.32,s*5.57,1.19,1.35,'#a5998d');
    box(10.4,1.19,s*5.57,8.8,2.32,1.19,'#a5998d');
    for(const x of [6.5,11.6,15.4]) {
      box(x,3.98,5.53*s,.088,3.33,.09,steel);
      box(x,5.54,5.53*s,.36,.29,.47,lamp);
      box(x,5.74,5.53*s,.39,.15,.5,ink);
    }
    box(14,1.16,s*12,12,2.35,13,'#9a9181');
  }
  // 지상 차로의 감속 표시와 지하 출입구의 정지선·기기·차단봉.
  for(let k=0;k<10;k++){
    const x=1.85+.06*(k%2);
    slope(x-.56,x+.56,.72,.862,-2.019+k*.448,.449,.086,k%2 ? gold : white);
  }
  for(const s of [-1,1]){
    const z=s*3.61;
    box(3.37,1.02,z,.84,.081,1.93,ink,.126);
    for(let k=0;k<4;k++)box(3.37,1.068,z-.816+k*.48,.84,.044,.21,white,.126);
    box(4.07,1.92,s*4.47,.86,1.66,.51,steel);
    box(3.625,2.13,s*4.47,.054,.58,.41,ink);
    box(3.569,2.33,s*4.47,.08,.09,.26,s>0?'#86cf98':red);
    box(3.95,2.82,s*4.47,1.19,.135,.73,shade);
    for(let j=0;j<7;j++) box(4.17,1.77+j*.21,s*(4.15-j*.052),.081,.224,.07,j%2 ? red : white,-.1);
    slope(6.11,15.56,1.308,.194,z,.102,.027,'#d7cba5');
    for(const x of [8.45,11.55,14.65]) box(x,1.72,s*4.764,.68,.119,.07,lamp);
    for(const z0 of [6.73,9.05]) {
      box(12.88,1.68,z0*s,7.84,2.12,1.3,'#998e86');
      box(12.88,2.81,z0*s,7.9,.26,1.38,stone);
    }
  }
  // 누락된 지면 너머로 빈틈이 보이지 않게 교내 언덕을 이어 준다.
  box(23,1.26,0,4,2.54,24, '#818476');
  // 통로 안쪽 언덕에서 길이 꺾이고, 뒤편 강의동이 수관 사이로 드러난다.
  box(25.3,1.312,1,7,2.57,31,'#737975');
  box(24.08,2.76,-3.13,4.54,.16,11,gray);
  box(24.07,2.853,-4.29,.11,.041,8.7,gold);
  // 나무 너머로 사라지는 옆길과 층진 관목. 바닥을 끊는 벽처럼 보이지 않게 높이를 낮춘다.
  for(let i=0;i<17;i++){
    const z=-8+i*1.04, h=.39+(i*5%8)*.067;
    box(27.13,2.47+h*.58,z,.95,h+.36,1.18,'#355446');
    box(27.24,2.66+h,z,.86,.29,.92,i%2 ? '#5e8155' : '#54775a');
  }
  box(30.81,5.07,-3,5.6,10.15,10.9,'#b9b6ac');
  for(let i=0;i<5;i++){
    box(27.973,4.18+i*1.23,-3,.124,.72,10,'#72858e');
    box(27.913,3.77+i*1.23,-3,.29,.13,10.82,'#cdc8bc');
  }
  for(let j=0;j<12;j++)box(27.862,6.67,-8+j*.91,.23,6.64,.106,stone);
  box(30.8,10.17,-3,5.75,.26,11.12,stone);
  box(29.81,10.93,-.4,2.81,1.4,3.19,shade);
  for(let i=0;i<7;i++){
    const x=28.14+i*.44;
    box(x,11.14,-.45,.27,.66,3.41,ink);
  }
  box(10,-.23,1,34,.46,42,'#9c928a');
  box(14,3.51,15,9,3.03,11,'#dfdbce');
  box(9.39,4.18,14.7,.29,.62,7.76,'#69848e');
  for(let i=0;i<8;i++) box(9.27,4.16,11.4+i*.96,.42,.69,.09,steel);
  const blocks = new InstancedMesh(unit,new MeshBasicMaterial(),matrices.length);
  matrices.forEach((m,i)=>blocks.setMatrixAt(i,m));
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.computeVertexNormals();
  const sheet = document.createElement('canvas');
  sheet.width=1024; sheet.height=256;
  const ctx=sheet.getContext('2d')!;
  const map = new CanvasTexture(sheet);
  map.minFilter=map.magFilter=NearestFilter;
  map.generateMipmaps=false;
  const fronts = new Mesh(geometry, new MeshBasicMaterial({map}));
  group.add(blocks,fronts);

  function paint(t:TerraceTone) {
    const swatches = new Map<string,Color>();
    colors.forEach((base,i)=>{
      let color = swatches.get(base);
      if(!color){
        color=officeColor(t.tint(base,base===lamp ? .08 : .71));
        swatches.set(base,color);
      }
      blocks.setColorAt(i,color);
    });
    blocks.instanceColor!.needsUpdate=true;
    const rect=(x:number,y:number,w:number,h:number,c:string)=>{
      ctx.fillStyle=c;ctx.fillRect(x,y,w,h);
    };
    rect(0,0,1024,256,t.tint(stone));
    const glass=['#5f9095','#72a7ad','#81b6b6','#65959f','#5d8e98','#7cabaa'].map(s=>t.tint(s,.94));
    const dark=t.tint('#3e646c'), light=t.tint('#b4d2cd'), frame=t.tint('#719392');
    for(let i=0;i<5;i++) {
      const y=i*32;
      for(let j=0;j<96;j++){
        const x=Math.floor(j*10.5);
        const id=(i*7+Math.floor(j/6)+Math.floor(j/21)+j%2)%glass.length;
        rect(x,y,10,31,glass[id]);
        if((j*19+7*i)%31<7 && t.n>.35) rect(x+1,y+10,8,15,(j+i)%3 ? '#d0c7a4' : '#adccd1');
        if(j%7===0) rect(x+2,y+9,1,17,light);
        rect(x,y,1,31,frame);
      }
      for(const [dy,h,c] of [[0,3,dark],[3,2,light],[7,2,frame],[24,2,dark],[27,2,light],[29,3,frame]] as const)
        rect(0,y+dy,1008,h,c);
      for(let j=0;j<48;j++){
        rect(j*21,y,1,31,dark);
        rect(j*21+1,y,1,31,light);
      }
    }
    rect(0,164,352,92,t.tint('#bc857c'));
    for(let i=0;i<4;i++) for(let j=0;j<11;j++){
      const x=j*32,y=166+i*22;
      rect(x,y,32,16,t.tint('#d2b3a2'));
      rect(x+4,y,19,16,dark);rect(x+5,y+1,17,14,glass[(i+j)%6]);
      rect(x+13,y,1,16,frame); rect(x+4,y+5,19,1,dark);
    }
    rect(211,234,141,22,t.tint(ink));
    for(let i=0;i<7;i++) rect(216+19*i,236,16,20,t.n>.43?'#dbb48a':glass[i%5]);
    ctx.fillStyle=t.tint('#4b4443',.54);
    ctx.font='bold 16px serif';ctx.textAlign='center';
    [...'弘益大學校'].forEach((ch,i)=>ctx.fillText(ch,915,180+i*17));
    rect(946,169,75,50,t.tint('#244773',.43));
    ctx.fillStyle='#fff2b6';ctx.font='bold 42px sans-serif';ctx.fillText('P',983,210);
    map.needsUpdate=true;
  }
  return {group,paint,dispose(){
    blocks.dispose();blocks.material.dispose();fronts.material.dispose();geometry.dispose();map.dispose();
  }};
}
