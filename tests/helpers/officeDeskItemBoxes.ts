import { officeDeskItemBuilder } from '../../src/features/office/render/officeDeskItemMesh.ts';

/** 미리 그려 둔 소품 하나를 그리는 상자의 수. 모양을 다듬으면 달라지므로 테스트에 수를 적지 않고 세어 쓴다. */
export function officeDeskItemBoxes(...kinds: string[]): number {
  let count = 0;
  for (const kind of kinds) officeDeskItemBuilder(kind)?.(() => { count += 1; });
  return count;
}
