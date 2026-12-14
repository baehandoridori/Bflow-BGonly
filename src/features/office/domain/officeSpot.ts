/** 책상 하나에 걸린 것과 올려 둔 것의 모양 — 무대 · 장면 · 책상 하나의 창 · 내 책상 패널이 같이 본다. */
import type { OfficePixels } from './officePixels.ts';

/** 책상 하나에 걸린 것: 낙서(열쇠가 같으면 같은 그림이다)와, 붙은 쪽지들의 색(차례대로). 무대와 장면이 함께 본다. */
export interface OfficeDeskSpot { doodle: { key: string; pixels: OfficePixels } | null; papers: readonly string[] }

/**
 * 책상 위의 물건 하나(창의 '책상 위 물건'과 내 책상 패널이 보인다). id 는 물건의 이름(shared/officeDeed.ts 의 OfficeThingKey)을 '|' 로
 * 이은 것, index 는 책상의 소품 목록에서의 차례, out 은 밖에 나가 있을 때의 한마디(책상에 있으면 '').
 */
export interface OfficeDeskThing { id: string; index: number; kind: string; name: string; out: string }
