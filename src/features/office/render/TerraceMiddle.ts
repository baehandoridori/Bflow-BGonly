/**
 * 길 건너 두 번째 거리. 기존 필지와 건물 위치는 유지하면서 옥탑과 안테나를 입체로 쌓고,
 * 면마다 다른 창틀과 집집마다 다른 불빛을 벽을 그리는 한 번의 호출 안에서 칠한다.
 */
export type CarpetPiece = { x: number; y: number; z: number; w: number; h: number; d: number; hex: string; house?: number };

/** 앞 골목의 양 끝에 횡단보도를 놓고, 옆 골목은 소방차 통행선과 낡은 중앙선으로 잇는다. */
export const MIDDLE_STREET = `
uniform float cpRoad;
void cpStreet(inout vec3 c){
 vec2 p=(floor(tlW.xz*6.)+.5)/6.;
 float side=min(p.x-cpRect.x,cpRect.z-p.x), line=min(p.y-cpRect.y,cpRect.w-p.y);
 float z=abs(p.y-cpRoad);
 float edge=abs(side);
 float track=abs(line);
 float tile=tlHash(floor(p*vec2(.36,.5)));
 c*=.93+.035*step(.67,tile);
 // 길마다 같은 장식이 반복되지 않도록 앞 · 옆 · 뒷길의 선을 달리한다.
 if(z<2.46)c=mix(c,vec3(.41,.30,.33)*(1.-cpLook.x*.34),.42);
 float white=0.;
 if(side<9.&&z<2.35){
   if(edge>4.&&edge<5.65&&mod(z,.76)<.42)white=.76;
   if(edge>6.3&&edge<6.6)white=.54;
   if(z>2.13)white=.42;
 } else if(z>3.5&&edge<.15&&mod(p.y,3.1)<1.62)white=.48;
 else if(side>4.&&track<.15&&mod(p.x,4.5)<2.4)white=.41;
 if((abs(side+2.22)<.12&&z>3.7)||(side>3.&&abs(line+2.15)<.15))
    c=mix(c,vec3(.76,.60,.33)*(1.-cpLook.x*.54),.5);
 c=mix(c,vec3(.88,.84,.76)*(1.-cpLook.x*.58),white*(.7+.3*tile));
}
`;

/** 중거리에서만 보일 만큼 굵은 것만 만든다. 필지를 나누는 난수의 순서에는 관여하지 않는다. */
export function middleRoof(parts: CarpetPiece[], building: CarpetPiece, firstProp: number): void {
  const { x, z, w, d } = building, top = building.y + building.h / 2;
  const sign = z > 0 ? -1 : 1;
  const front = z + sign * (d / 2 - 0.1);
  const seed = Math.floor(Math.abs(x * 31 + z * 43));
  const rim = ['#858692', '#686878', '#867871', '#667386'][seed % 4];
  const last = parts.length;
  // 방수 도장 위로 솟은 난간턱, 측면에 비치는 안쪽 그늘.
  parts.push({ x, y: top + .13, z: front, w, h: .26, d: .2, hex: rim });
  parts.push({ x: x - w / 2 + .09, y: top + .105, z: z - sign * .1, w: .18, h: .21, d: d - .2, hex: rim });
  if (seed % 4 === 1 && w > 3 && d > 3) {
    // 나란히 놓인 남색 집열판 두 장과 밝은 지지대.
    const px = x + w * .23, pz = z + d * .21;
    parts.push({ x: px, y: top + .18, z: pz, w: 1.48, h: .24, d: .74, hex: '#8a8d99' });
    for (const sx of [-.36, .36]) parts.push({ x: px + sx, y: top + .32, z: pz, w: .66, h: .09, d: .68, hex: '#334771' });
  }
  for (let i = firstProp; i < last; i++) {
    const p = parts[i];
    if (p.w >= 1.5) {
      // 계단실의 처마와 철문.
      parts.push({ x: p.x, y: top + p.h + .06, z: p.z, w: p.w + .24, h: .12, d: p.d + .24, hex: rim });
      parts.push({ x: p.x - .2, y: top + .55, z: p.z + p.d * sign * .5, w: .59, h: 1.1, d: .09, hex: '#495162' });
    } else if (p.w > .7) {
      // 급수 탱크의 이음매.
      parts.push({ x: p.x, y: p.y + .1, z: p.z, w: p.w + .08, h: .13, d: p.d + .08, hex: '#818996' });
    }
  }
  if (seed % 3 === 0 && w > 3 && d > 3) {
    const ax = x - w * .32, az = z - d * sign * .24;
    const h = 2.18 + (seed % 7) * .21, hex = '#36394f';
    parts.push({ x: ax, y: top + h / 2, z: az, w: .14, h, d: .14, hex });
    parts.push({ x: ax, y: top + h - .27, z: az, w: 1.32, h: .13, d: .13, hex });
    parts.push({ x: ax, y: top + h - .62, z: az, w: .74, h: .12, d: .12, hex });
  }
}

// 옥상 턱 안쪽의 그늘과 방수 도장 이음새, 계단실 벽의 홈. 공원 가로수의 네모난 모서리는 잎 덩이로 깎는다.
export const MIDDLE_PROP_VERTEX = `
  vec3 size=vec3(instanceMatrix[0].x,instanceMatrix[1].y,instanceMatrix[2].z);
  midUV=uv;
  midWall=vec4(uv*vec2(abs(normal.x)>.5?size.z:size.x,abs(normal.y)>.5?size.z:size.y),
    cpHome.w>0.?(size.y<.07?1.:2.):(size.y>1.25&&abs(size.x-size.y)<.01?3.:0.),0.);
`;

export const MIDDLE_PROPS = `
varying vec4 midWall;
varying vec2 midUV;
void cpFinish(inout vec3 c){
 float kind=midWall.z;
 if(kind<.5)return;
 vec2 edge=abs(midUV-.5);
 float border=max(edge.x,edge.y);
 vec2 pos=floor(midWall.xy*7.);
 if(kind>2.5){
   float leaf=tlHash(pos);
   if(length(edge)>.49+leaf*.12)discard;
   float clump=tlHash(floor(pos/3.));
   c*=.7+.26*step(.43,clump)+.15*step(.64,leaf);
 } else if(kind<1.5){
   vec2 tile=mod(pos,vec2(10.,14.));
   c*=border>.44?.67:tile.x<1.||tile.y<1.?.78:.86;
   if(tlHash(floor(pos/vec2(4.,2.)))>.95)c*=.86;
 } else {
   c*=tlN.y>.5?.94:.78;
   if(tlN.y<.5&&mod(pos.y,6.)<1.)c*=.83;
 }
}
`;

// 각 벽의 실제 너비에 정수 개의 창을 배치한다. 회전해도 모서리에서 반쪽 창으로 잘리지 않는다.
export const MIDDLE_VERTEX = `
  float sizeX = abs(normal.x) > .5 ? instanceMatrix[2].z : instanceMatrix[0].x;
  midWall = vec4(uv.x * max(1., floor(sizeX * .88 + .5)), uv.y * instanceMatrix[1].y,
    instanceMatrix[3].x, instanceMatrix[3].z);
`;

/** 옥상 소품까지 한 건물의 중심과 높이를 공유한다. 지평선이 단면을 자르지 않도록 건물 단위로 가린다. */
export function middleAnchors(parts: CarpetPiece[], buildings: CarpetPiece[]): Float32Array {
  const anchors = new Float32Array(parts.length * 4);
  parts.forEach((p, i) => {
    if (p.house === undefined) return;
    const b = buildings[p.house];
    anchors.set([b.x, b.z, b.y + b.h / 2 + .8, Math.min(b.w, b.d) * .46], i * 4);
  });
  return anchors;
}

export function middleProjection(streetY: number): string {
  return `
    midFade=-1.;
    if(cpHome.w>0. && cpHeight>0.){
      // 첫 블록은 그대로 둔다. 겹치는 먼 동은 출입구 쪽을 축으로 낮춰 원경의 하단 7%에 잇는다.
      vec2 front=cpHome.xy+normalize(vec2(viewMatrix[0].z,viewMatrix[2].z))*cpHome.w;
      vec4 foot=projectionMatrix*modelViewMatrix*vec4(front.x,${streetY.toFixed(3)},front.y,1.);
      vec4 roof=projectionMatrix*modelViewMatrix*vec4(cpHome.x,cpHome.z,cpHome.y,1.);
      float baseY=(foot.y/max(.001,foot.w)+1.)*.5*cpHeight;
      float topY=(roof.y/max(.001,roof.w)+1.)*.5*cpHeight;
      float strip=cpHeight*.07;
      float frontY=min(cpLook.y,baseY);
      float weight=1.-smoothstep(cpLook.y-strip*.13,cpLook.y+strip,baseY);
      float available=cpLook.y+strip-frontY;
      float scale=min(1.,available/max(topY-baseY,1.))*weight;
      // 카메라 뒤를 가로지르는 건물이 투영 나눗셈에서 뒤집혀 하늘을 덮지 않도록
      // 클립 좌표에서 같은 변환을 하고, 시야 아래 동네는 원래 형태로 둔다.
      if (baseY > 0. && foot.w > .01 && roof.w > .01) {
        float bias = 2.*(frontY-baseY*scale)/cpHeight + scale-1.;
        gl_Position.y = gl_Position.y*scale + gl_Position.w*bias;
        midFade=smoothstep(.05,.42,scale);
      }
    }
  `;
}

export function middleWindows(floor: number): string {
  return `
varying vec4 midWall;
uniform float cpHomes;
void cpWindows(inout vec3 c){
 if(abs(tlN.y)>.5)return;
 vec2 at=vec2(midWall.x,midWall.y/${floor.toFixed(3)});
 vec2 cell=floor(at);
 vec2 p=(floor(fract(at)*vec2(12.,16.))+.5)/vec2(12.,16.);
 float house=tlHash(floor(midWall.zw*4.+.1));
 float room=tlHash(cell+vec2(house*31.,tlN.x*7.+tlN.z*5.));
 bool shop=cell.y<.5, office=house>.68;
 // 출입구, 유리 사무실, 벽돌 다세대의 창 너비와 하단을 다르게 둔다.
 vec2 size=shop?vec2(.45,.32):office?vec2(.436,.31):vec2(.32,.25);
 vec2 edge=abs(p-vec2(.5,shop?.43:.54));
 c*=mix(.78,.94,.5+.5*tlN.z);
 if(house<.32&&mod(floor(p.y*16.),4.)<1.)c*=.90;
 if(p.y<.08||p.y>.95)c*=.86;
 if(shop&&p.y>.78)c=mix(c,house>.56?vec3(.38,.29,.3):vec3(.19,.26,.34),.7);
 if(edge.x>size.x||edge.y>size.y){
   if(edge.x<=size.x+.05&&p.y<.4&&edge.y<size.y+.07)c*=.73;
   return;
 }
 vec3 glass=mix(c,vec3(.25,.33,.46)*(1.-cpLook.x*.43),.72);
 float frame=edge.y>size.y-.06||edge.x>size.x-.06?.7:1.;
 c=glass*frame;
 float occupancy=(shop?.65:office?.48:.35)*cpHomes;
 float on=1.-smoothstep(occupancy,occupancy+.08,room);
 float shade=p.y>.6?1.:p.y>.4?.86:.66;
 if(p.x<.14+fract(room*17.)*.18)shade*=.55;
 vec3 light=fract(room*6.8)<.22?vec3(.53,.69,.87):vec3(1.,.74,.42);
 cpGlow=light*(.64*on*cpLook.x*shade*frame);
}
`;
}
