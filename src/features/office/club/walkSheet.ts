import {buildOfficeFrames,officeArtFromPalette,officeArtShown,officeDefaultPaletteFor,OFFICE_SPRITE_H,OFFICE_SPRITE_W,type OfficeArt,type OfficeFrameKey} from '../domain/officeSprite.ts';

/** 게임판 위에서 뛰어다니는 아바타의 그림 한 줄. 앞 · 왼쪽 · 오른쪽은 서 있는 것과 걷는 것 둘, 뒤는 서 있는 것만 쓴다. */
export const WALK_FRAMES:readonly OfficeFrameKey[] = ['D0','D1','D2','L0','L1','L2','R0','R1','R2','U0'];
export const WALK_AT = {D:0,L:3,R:6,U:9} as const;

/** 캐릭터 그림(네 방향)을 한 줄로 이어 그린 그림 주소. 브라우저에서만 부른다. */
export function walkSheet(art:OfficeArt):string {
  const paper=document.createElement('canvas');
  paper.width=OFFICE_SPRITE_W*WALK_FRAMES.length;paper.height=OFFICE_SPRITE_H;
  const ctx=paper.getContext('2d')!, frames=buildOfficeFrames(officeArtShown(art));
  WALK_FRAMES.forEach((key,i)=>{
    const {w,h,data}=frames[key], img=ctx.createImageData(w,h);
    img.data.set(data);ctx.putImageData(img,i*OFFICE_SPRITE_W,0);
  });
  return paper.toDataURL('image/png');
}
const drawn=new Map<string,string>();
/** 그림을 모르는 사람(연습 상대 · 한 번도 그리지 않은 사람)의 기본 모습. */
export function plainSheet(id:string):string {
  let sheet=drawn.get(id);
  if (!sheet) drawn.set(id,sheet=walkSheet(officeArtFromPalette(officeDefaultPaletteFor(id))));
  return sheet;
}
