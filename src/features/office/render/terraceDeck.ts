import { officeRoomAt, type OfficeGrid } from '../domain/officeGrid.ts';
import { officeSpaceBounds, officeSpaceOfRoom, type OfficeSpaces } from '../domain/officeSpaces.ts';

// 난간은 바닥 바깥으로도 조금 튀어나온다. 각 칸을 4등분해 빈 곳으로 1/4칸만 더 채운다.
export const DECK_SCALE = 4;

/** 현재 위치에서 맞닿은 바닥의 서·북·동·남 끝을 기록한다.
 * 오목한 곳, 빈 곳, 같은 공간에 붙여 놓은 별도의 방도 한 네모로 처리하지 않는다.
 * 지도 한 변이 최대 64칸이라 가장자리의 상대 좌표를 색상 한 채널에 담을 수 있다. */
export function buildTerraceDeck(grid: OfficeGrid, spaces: OfficeSpaces, view: number | null) {
  if (!view) return null;
  const bounds = officeSpaceBounds(grid, spaces, view);
  if (!bounds) return null;
  const { x0, z0, x1, z1 } = bounds;
  const w = x1 - x0, d = z1 - z0;
  const width = DECK_SCALE * w + 2, height = DECK_SCALE * d + 2;
  const data = new Uint8Array(width * height * 4);
  const present = new Uint8Array(w * d);
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
    const room = officeRoomAt(grid, x + x0, z + z0);
    if (officeSpaceOfRoom(spaces, room) === view) present[z * w + x] = 1;
  }
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
    if (!present[z * w + x]) continue;
    let west = x, north = z, east = x + 1, south = z + 1;
    while (west > 0 && present[z * w + west - 1]) west--;
    while (east < w && present[z * w + east]) east++;
    while (north > 0 && present[(north - 1) * w + x]) north--;
    while (south < d && present[south * w + x]) south++;
    // 모서리의 여백이 겹치면 실제 바닥이 우선한다.
    for (let v = 0; v <= DECK_SCALE + 1; v++) for (let u = 0; u <= DECK_SCALE + 1; u++) {
      const i = ((z * DECK_SCALE + v) * width + x * DECK_SCALE + u) * 4;
      if (data[i + 2] && (!u || !v || u > DECK_SCALE || v > DECK_SCALE)) continue;
      data[i] = west;
      data[i + 1] = north;
      data[i + 2] = east;
      data[i + 3] = south;
    }
  }
  return { x0, z0, w, d, width, height, data };
}
export type TerraceDeck = NonNullable<ReturnType<typeof buildTerraceDeck>>;
