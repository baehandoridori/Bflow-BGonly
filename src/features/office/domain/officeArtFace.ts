/**
 * 세운 그림(직접 그린 그림의 '세워 두기')을 어느 면으로 보여 줄지 — 숫자만 다룬다(three 없음).
 *
 * 세운 그림은 늘 화면을 보는 판이다. 앞면(data) 하나만 있으면 어느 방향에서 봐도 앞면이 보인다(v1.163.0 까지 그대로).
 * v1.164.0 부터 옆면(side)과 뒷면(back)을 더 그릴 수 있다:
 *  - 앞면은 그림이 놓인 방향(rot — 0 이면 남쪽, 1 동쪽, 2 북쪽, 3 서쪽을 본다)에서 볼 때다. 세운 그림은 돌려 놓을 수 없어(upright) 늘 0 이다.
 *  - 옆면은 '그림의 오른쪽'(앞에서 그림을 마주 봤을 때 오른쪽 — rot 0 이면 동쪽)에서 본 모습이다. 왼쪽에서 보면 좌우를 뒤집어 그린다.
 *  - 뒷면은 그림의 뒤에서 본 모습이다.
 *  - 그 면을 그리지 않았으면 그쪽에서도 앞면이 보인다.
 * 보는 방향(OfficeTurn — domain/officeTurn.ts)은 카메라가 남쪽(0) · 동쪽(1) · 북쪽(2) · 서쪽(3)에 있다는 뜻이다.
 * 무대는 보는 방향이 바뀔 때만 이것을 다시 고른다(돌리는 동안 매 장면 고르지 않는다 — 무대 쉼 규칙).
 */

/** 보여 줄 면: 앞 · 옆(그대로) · 옆(좌우를 뒤집어) · 뒤. */
export type OfficeArtFaceShown = 'front' | 'side' | 'sideFlip' | 'back';

/**
 * turn: 보는 방향(0~3), rot: 그림이 놓인 방향(0~3), has: 그린 면. 정수가 아닌 값은 받지 않는다고 보고 앞면을 돌려준다.
 */
export function officeArtFaceFor(turn: number, rot: number, has: { side: boolean; back: boolean }): OfficeArtFaceShown {
  if (!Number.isInteger(turn) || !Number.isInteger(rot)) return 'front';
  // 그림이 보는 쪽에서 카메라가 시계 방향으로 몇 번 돌아 있는지: 0 앞 · 1 오른쪽 · 2 뒤 · 3 왼쪽.
  const from = (((turn - rot) % 4) + 4) % 4;
  if (from === 1) return has.side ? 'side' : 'front';
  if (from === 3) return has.side ? 'sideFlip' : 'front';
  if (from === 2) return has.back ? 'back' : 'front';
  return 'front';
}
