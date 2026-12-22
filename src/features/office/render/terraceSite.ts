// 와우산로23길. 난간에서 맞은편까지 기존 7.162칸을 6.09칸으로 줄인다.
// 23길의 포장과 차·보행자, 옆길이 같은 비율로 물러나도록 지면 좌표 변환을 공유한다.
export const streetDepth = .85;
export const calliopeWest = -7.35;
export const calliopeEast = 5.35;
export const academyEast = 7.68;

/** 탑뷰에서 오른쪽은 -X, 사무실 뒤로 이어지는 29가길은 -Z다.
 * 플레이용 사무실이 실제 필지보다 넓어도 골목은 외벽 바깥에 두고, 점포 폭은 그대로 유지한다. */
export const sideJunction = -22.4;
export function officeSide(edge: number) {
  const branchX = Math.min(sideJunction, edge - 3.4);
  const cuRight = branchX - 3.68;
  return { branchX, cuRight, cuLeft: cuRight - 9.6, cuFront: -5.56, cuDepth: 9.2 };
}
