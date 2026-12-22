import type { OfficeProp, OfficeRoom, OfficeWallItem } from '../../../shared/officeLayout.ts';
import { officeAquaria, officeThroughGlass } from './officeAquarium.ts';
import { officeFurnitureSolids } from './officeFurniture.ts';
import { buildOfficeGrid } from './officeGrid.ts';
import { createOfficeWalker, officeWalkerFrame, type OfficeWalker } from './officeMove.ts';
import { mirrorOfficePixels, officeScaledBrush } from './officePixels.ts';
import { officeArtFromPalette, officeDefaultArt, officePalette } from './officeSprite.ts';

/** 나루만의 안경, 머리핀과 줄무늬 셔츠. 기본 캐릭터의 공유 그림은 건드리지 않는다. */
function naruArt() {
  const art = officeArtFromPalette(officePalette('#d58440','#209d96','#323d5f','#facba2'));
  const frame = '#2d2132';
  for (const [face,x] of [[art.D,8],[art.D,17],[art.R,19]] as const) {
    const ink = officeScaledBrush(face,1);
    ink(frame,x,15,7,1);
    ink(frame,x,20,7,1);
    ink(frame,x,16,1,4);
    ink(frame,x+6,16,1,4);
    ink('#fffbea',x+1,16,2,1);
  }
  const front = officeScaledBrush(art.D,1), side = officeScaledBrush(art.R,1);
  front(frame,15,16,2,1);
  side(frame,14,16,5,1);
  for (const [face,x] of [[art.D,8],[art.U,23],[art.R,15]] as const) {
    const ink = officeScaledBrush(face,1);
    ink('#ffd85a',x-2,9,5,2);
    ink('#ffd85a',x,8,1,4);
    ink('#fffce2',x,9,1,1);
    ink('#b4f3dc',10,28,face===art.R?4:12,2);
  }
  art.L = mirrorOfficePixels(art.R);
  return art;
}

export const WALKERS = [
  {id:'demo',name:'하루',art:officeDefaultArt()},
  {id:'demo-guest',name:'나루',art:naruArt()},
] as const;
export type WalkCharacter = typeof WALKERS[number];

/** 단독 체험판에서만 짓는 휴게실. 실제 사무실의 배치·저장소·접속자 없이 같은 가구, 충돌 지도, 걸음과 유리 투영을 사용한다. */
export function aquariumWalkRoom() {
  const rooms: OfficeRoom[] = [{
    id:'lounge', name:'창가 휴게실', rects:[{x:0, z:0, w:8, d:9}],
    floor:'#be936e', wall:'#d2cabe', pattern:{kind:'wood',size:2},
  }];
  const wallItems: OfficeWallItem[] = [
    {id:'sky',kind:'window',side:'N',line:0,from:2,to:6,y0:1.18,y1:2.76,form:'wide'},
    {id:'light',kind:'window',side:'W',line:0,from:1,to:5,y0:.62,y1:2.76,form:'full'},
  ];
  // 반대쪽 유리를 향하게 놓아 두 화면에서 좌우가 일치한다.
  const props: OfficeProp[] = [
    {id:'tank',kind:'aquarium',x:3,z:0,rot:2,tint:'#434560'},
    {id:'books',kind:'shelf',x:0,z:0,rot:0,tint:'#80604f'},
    {id:'coffee',kind:'coffee',x:6,z:0,rot:0,tint:'#a77d61'},
    {id:'drinks',kind:'showcase',x:7,z:0,rot:0,tint:'#404763'},
    {id:'pot',kind:'plant',x:2,z:0,rot:0,tint:'#f5e0bc'},
    {id:'tree',kind:'tree',x:5,z:0,rot:0,tint:'#b86642'},
    {id:'carpet',kind:'rug',x:2,z:1,rot:0,tint:'#3e7878'},
    {id:'couch',kind:'sofa',x:7,z:2,rot:3,tint:'#cf7955'},
    {id:'table',kind:'table',x:6,z:4,rot:0,tint:'#e1ba89'},
    {id:'desk',kind:'desk',x:0,z:4,rot:0,tint:'#d3b389',look:{screens:2}},
    {id:'seat',kind:'chair',x:1,z:5,rot:0,tint:'#575b78'},
    {id:'fern',kind:'tree',x:0,z:3,rot:0,tint:'#d5a04b'},
    {id:'divider',kind:'partition',x:1,z:7,rot:0,tint:'#546180'},
    {id:'cactus',kind:'plant',x:3,z:7,rot:0,tint:'#e8be83'},
    {id:'corner',kind:'tree',x:7,z:6,rot:0,tint:'#f5e0bc'},
    {id:'desk2',kind:'desk',x:5,z:7,rot:0,tint:'#d3b389'},
    {id:'seat2',kind:'chair',x:5,z:8,rot:0,tint:'#575b78'},
  ];
  const grid = buildOfficeGrid({rooms,wallItems},officeFurnitureSolids(props));
  const [tank] = officeAquaria(grid,props);
  const start = () => createOfficeWalker({x:tank.x,z:tank.z+1.6,dir:'U'});
  const through = (me: OfficeWalker, character:WalkCharacter = WALKERS[0]) => officeThroughGlass(grid,tank,{
    x:me.x, z:me.z, art:character.art, userId:character.id, frame:officeWalkerFrame(me), lift:0,
  },0);
  return {grid,wallItems,props,tank,start,through};
}
