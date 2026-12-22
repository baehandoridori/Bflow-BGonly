import { DoubleSide, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import type { BoxGeometry, Color } from 'three';
import type { TerraceTone } from './terraceSky.js';
import { officeColor } from './officeColor.ts';

/** 난간 앞에서 양옆을 볼 때 이어지는 판재 데크와 유리창.
 * 난간 중심을 z=0으로 두고, 카메라는 몸이 서 있는 쪽에서 유리 너머를 바라본다. */
export function createVeranda(unit: BoxGeometry) {
  const matrices: Matrix4[] = [], colors: string[] = [];
  const scale = new Vector3();
  const trim = '#2c3036', cap = '#bbc7b9', post = '#89948d', glass = '#67817c', lit = '#f9e7bf';
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:string,angle=0){
    matrices.push(new Matrix4().makeRotationZ(angle).scale(scale.set(w,h,d)).setPosition(x,y,z));
    colors.push(color);
  }
  box(0,-.127,-.86,34,.248,1.79,'#564842');
  box(0,-.095,.039,34,.08,.046,'#a99984');
  const plank=['#806f5d','#736559','#897663','#94816e','#897764','#75675c'];
  for (let i=0;i<14;i++) {
    const z=-1.641+i*.12;
    box(0,0,z,34,.015,.11,plank[(i*7+Math.floor(i/4))%6]);
    for(let j=0;j<6;j++)box(-16+j*5.5+(i%3)*1.94,.009,z,.014,.007,.112,'#4d4541');
  }
  // 창 앞 레일과 데크 배수홈, 미끄럼 방지 줄눈은 뒤쪽 창에 평행하다.
  for(const z of [-1.12,-.72,-.32])box(4.36,.011,z,2.13,.005,.024,'#cdc6b3');
  box(0,.009,-.065,34,.005,.043,'#554c40');
  // 창 한 칸마다 손잡이, 세로 반사와 실내 하부의 어두운 띠가 다르게 보인다.
  box(0,.93,-1.59,34,2,.12,trim);
  for(let i=0;i<34;i++){
    const x=i-16.5;
    box(x,.88,-1.51,.959,1.72,.048,i%2?'#25363d':'#303e45');
    box(x,.24,-1.472,.94,.32,.04,i%3?'#303638':'#3b4344');
    box(x,.39,-1.446,.937,.027,.014,'#637172');
    box(x-.17,.95,-1.474,i%3?.027:.102,1.02,.036,'#556769');
    // 유리 뒤에 비치는 창·간판을 서로 다른 깊이에 둬 창살을 지나갈 때 조금씩 어긋나게 한다.
    if(x > -4 && x < 7) {
      const h=.82+(i%3)*.053;
      box(x,h,-1.467,.91,.34,.009,i%2?'#445459':'#354b50');
      box(x,h+.181,-1.449,.93,.025,.011,'#657777');
      box(x,h-.216,-1.454,.93,.051,.009,'#202d32');
      for(const s of [-.288,0,.288]){
        box(x+s,h-.04,-1.455,.212,.161,.011,'#2b393f');
        box(x+s-.032,h+.014,-1.447,.137,.038,.009,i%2?'#687873':'#53676c');
      }
      box(x+.243,.94,-1.439,.045,1.39,.007,'#606e6c');
      box(x+.162,.94,-1.439,.019,1.39,.007,'#4b5d5d');
      box(x-.445,.876,-1.409,.012,1.629,.034,'#75837e');
    }
    box(x-.479,.876,-1.429,.051,1.752,.137,'#111a21');
    if(i%3===1){
      box(x+.32,.602,-1.419,.03,.276,.096,'#9b9e97');
      box(x+.31,.603,-1.426,.087,.055,.04,'#77726a');
    }
  }
  for(const z of [-1.371,-1.327])box(0,.033,z,34,.062,.023,'#9d9689');
  box(0,1.852,-.832,34,.27,1.79,'#352e2d');
  box(0,2.19,-.11,34,.961,.36,'#524946');
  box(0,1.77,.066,34,.094,.03,'#463931');
  box(0,1.726,-.078,34,.086,.158,'#483e38');
  box(0,1.694,-.149,34,.041,.043,'#2a2626');
  box(0,1.711,-1.406,34,.103,.195,'#252323');
  for(let i=0;i<16;i++){
    const x=i*2.12-15.9;
    box(x-1.06,1.71,-.753,.022,.02,1.2,'#252325');
    box(x,1.709,-.66,.175,.021,.173,trim);
    box(x,1.69,-.66,.12,.018,.118,lit);
  }
  // 사진에서 보이는 복도의 끝. 타설 단차·폼타이와 양 옆의 돌아가는 두께도 실제 면으로 둔다.
  // 도로 쪽 경계는 열린 채로 두고, 양쪽 모두 창틀과 데크에 맞물린다.
  for(const x of [-4.13,6.62]){
    const sign=x<0?1:-1, face=x+sign*.16;
    const detail=(y:number,z:number,h:number,d:number,color:string,out=.004)=>{
      box(face+out*sign,y,z,.011,h,d,color);
    };
    box(x,.86,-.771,.32,1.72,1.486,'#867f74');
    detail(.849,-.767,1.679,1.461,'#aca697');
    detail(.872,-1.289,1.496,.41,'#948f82',.012);
    detail(1.566,-.767,.168,1.46,'#8c8377',.014);
    detail(1.669,-.767,.114,1.46,'#665e56',.019);
    detail(.092,-.767,.163,1.46,'#716b60',.017);
    detail(.188,-.767,.032,1.46,'#bdb7a6',.017);
    detail(.851,-.05,1.31,.024,'#c1bba8',.022);
    detail(.851,-.835,1.31,.013,'#817b70',.022);
    for(const y of [.435,.892,1.35]){
      detail(y,-.769,.012,1.452,'#807868',.023);
      detail(y+.013,-.769,.009,1.452,'#c0bcab',.023);
    }
    for(const y of [.307,.654,1.12,1.441])for(const z of [-.222,-.66,-1.02,-1.286]){
      detail(y-.006,z,.043,.043,'#c8c1ae',.025);
      detail(y+.002,z,.035,.039,'#645f55',.032);
      detail(y,z,.018,.023,'#8c8477',.039);
    }
    // 창가로 떨어지는 짧은 접지 그림자.
    box(face+sign*.082,.012,-.77,.164,.004,1.475,'#605749');
    if(x>0){
      detail(.784,-.615,.313,.483,'#6a645e',.059);
      detail(.802,-.615,.313,.462,'#c7c3b5',.073);
      detail(.83,-.615,.183,.366,'#626769',.083);
      for(let i=0;i<4;i++)detail(.816,-.741+i*.085,.048+i*.014,.061,'#333940',.094);
      detail(.697,-.615,.025,.26,'#6e685b',.084);
    }
  }
  // 회녹색 유리에 얇은 스테인리스 상부 캡. 난간 아래의 길은 투명 패널 너머로 보인다.
  box(0,.047,0,34,.094,.065,post);
  box(0,.634,0,34,.035,.036,glass);
  box(0,.659,0,34,.019,.048,cap);
  box(0,.674,0,34,.012,.054,'#dbe0d5');
  for(let i=0;i<=20;i++){
    const x=-17+i*1.7;
    box(x,.331,0,.027,.601,.048,'#617a77');
    box(x,.092,0,.056,.18,.076,post);
    box(x-.014,.344,-.023,.011,.58,.014,cap);
  }
  // 창가의 접이식 의자. 교차한 다리와 캔버스의 앞단, 등받이, 팔걸이에 빛이 따로 걸린다.
  for(const x of [-2.61,-3.29]){
    box(x,.014,-.982,.535,.006,.648,'#594f47');
    for(const z of [-1.215,-.732]){
      for(const a of [-.831,.831])box(x,.171,z,.023,.467,.023,trim,a);
      box(x,.298,z,.452,.043,.042,'#37353b');
      for(const dx of [-.217,.217])box(x+dx,.364,z,.019,.193,.021,'#303239');
    }
    box(x,.286,-.972,.411,.039,.46,'#8d8790');
    box(x,.492,-1.215,.442,.393,.036,'#797480');
    box(x,.567,-1.191,.346,.152,.007,'#918d96');
    box(x,.694,-1.215,.461,.031,.041,'#49464d');
    for(const dx of [-.217,.217]){
      box(x+dx,.508,-1.204,.034,.377,.052,'#2b2d34');
      box(x+dx,.446,-.959,.049,.023,.541,'#474149');
    }
  }
  const mesh = new InstancedMesh(unit,new MeshBasicMaterial(),matrices.length);
  matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
  const panel = new Mesh(new PlaneGeometry(34,.55),new MeshBasicMaterial({
    color:officeColor('#7a9b90'),side:DoubleSide,transparent:true,depthWrite:false,opacity:.25,
  }));
  panel.material.forceSinglePass=true;
  panel.position.y=.355;
  mesh.add(panel);
  mesh.visible=false;
  return {mesh,paint(t:TerraceTone){
    panel.material.color.copy(officeColor(t.tint('#7a9b90',.73)));
    const cache = new Map<string,Color>();
    colors.forEach((c,i)=>{
      if(!cache.has(c))cache.set(c,officeColor(t.tint(c,c===lit ? .055 : .68)));
      mesh.setColorAt(i,cache.get(c)!);
    });
    mesh.instanceColor!.needsUpdate=true;
  },dispose(){
    panel.geometry.dispose();panel.material.dispose();mesh.material.dispose();mesh.dispose();
  }};
}
