/**
 * 벽에 가려진 내 캐릭터를 벽 너머로 비춰 보일지 정하는 자(DOM · three 없음).
 *
 * 화면에서 세로로 선 벽은 어느 방향에서도 내려가지 않는다(가로 벽만 나를 가리면 낮은 턱으로 내려간다 — officeCamera.ts 의
 * officeWallHides). 카메라가 사무실 끝에 붙들려 내가 화면 가운데에서 벗어나 있을 때, 그런 벽 바로 뒤에 서면 몸이 벽에 묻힌다.
 * 옆에서 본 방향에서 가장 잦다. 벽의 그림은 바꾸지 않고, 몸이 절반 넘게 가려졌을 때만 가려진 부분을 벽 위에 옅게 비춘다
 * (render/OfficeScene.ts 의 stepSeeThrough). 얼마나 가려졌는지를 여기서 잰다.
 *
 * 재는 법은 그리는 쪽(render/officeTexture.ts 의 스프라이트)과 같다: 몸은 화면을 향해 세운 그림이고, 가려짐은 '발밑에 똑바로 서서
 * 카메라 쪽을 보는 판'의 깊이로 정한다. 몸의 점 몇 개에서 카메라로 시선을 긋고, 그 시선이 판에 닿기 전에 벽 상자를 지나면 그 점은
 * 가려진 것이다. 뒤가 그대로 보이는 것(난간 · 맑은 유리)과 가구는 상자에 넣지 않는다 — 가구에 가린 다리는 그대로 둔다. 뒤가
 * 그대로 보이지 않는 유리(젖빛 · 짙은 투명 · 블라인드)는 넣는다: 짙은 젖빛 유리나 내린 블라인드는 몸을 통째로 묻는다.
 */

/** 축에 나란한 상자(세계의 칸). 벽 한 조각. */
export interface OfficeWallBox { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }

export interface OfficeSightVec { x: number; y: number; z: number }
/** 카메라: 자리와, 화면의 오른쪽 · 위쪽 · 카메라의 뒤쪽을 가리키는 단위 방향(세계의 값 — three 의 camera.matrixWorld 의 네 열). */
export interface OfficeSight { eye: OfficeSightVec; right: OfficeSightVec; up: OfficeSightVec; back: OfficeSightVec }

/** 이만큼 넘게 가려지면 비춰 보이고(절반), 이 아래로 내려가야 다시 끈다 — 경계에 서서 한 걸음마다 깜빡이지 않게. */
export const OFFICE_SEE_THROUGH_ON = 0.5;
export const OFFICE_SEE_THROUGH_OFF = 0.4;
/** 비춰 보이는 몸의 짙기(0~1). 옅은 실루엣이다 — 벽의 그림이 그대로 읽힌다. */
export const OFFICE_SEE_THROUGH_ALPHA = 0.42;

/** 몸에서 재는 점들: 화면의 오른쪽 · 위쪽으로 발에서 떨어진 칸 수(그림 32×48 점에서 몸이 차지하는 폭 ±7점, 키 44점 안쪽). */
const SAMPLE_X = [-0.15, 0, 0.15], SAMPLE_Y = [0.12, 0.36, 0.6, 0.84, 1.08, 1.3];
export const OFFICE_SEE_THROUGH_SAMPLES = SAMPLE_X.length * SAMPLE_Y.length;

/** 카메라(e)에서 d 방향으로 그은 시선이 상자에 들어서는 자리(시선의 매개변수). 지나지 않으면 Infinity. */
function enters(e: OfficeSightVec, dx: number, dy: number, dz: number, box: OfficeWallBox): number {
  // (한 장마다 점의 수 × 벽 조각의 수만큼 부른다: 배열을 만들지 않고 축마다 풀어 쓴다.)
  let near = -Infinity, far = Infinity, a: number, b: number;
  if (Math.abs(dx) < 1e-12) { if (e.x < box.x0 || e.x > box.x1) return Infinity; }
  else { a = (box.x0 - e.x) / dx; b = (box.x1 - e.x) / dx; near = a < b ? a : b; far = a < b ? b : a; }
  if (Math.abs(dy) < 1e-12) { if (e.y < box.y0 || e.y > box.y1) return Infinity; }
  else { a = (box.y0 - e.y) / dy; b = (box.y1 - e.y) / dy; if (a > b) { const s = a; a = b; b = s; } if (a > near) near = a; if (b < far) far = b; if (near > far) return Infinity; }
  if (Math.abs(dz) < 1e-12) { if (e.z < box.z0 || e.z > box.z1) return Infinity; }
  else { a = (box.z0 - e.z) / dz; b = (box.z1 - e.z) / dz; if (a > b) { const s = a; a = b; b = s; } if (a > near) near = a; if (b < far) far = b; if (near > far) return Infinity; }
  return far > 0 ? Math.max(near, 0) : Infinity;
}

/**
 * 발이 feet 에 놓인 몸이 벽 상자들에 가려진 비율(0~1). feet.y 는 몸을 올리거나 낮춘 높이(앉으면 조금 낮다).
 * 카메라가 판의 뒤에 있으면(판이 어떤 시선과도 만나지 않는다) 몸은 맨 앞에 그려진다: 0.
 */
export function officeBodyCover(feet: OfficeSightVec, sight: OfficeSight, solids: readonly OfficeWallBox[]): number {
  const { eye, right, up, back } = sight, flat = Math.hypot(back.x, back.z);
  if (!(flat > 1e-9) || !solids.length) return 0;
  // 판은 카메라 쪽(수평)을 본다. reach: 카메라에서 판까지(판이 카메라 앞이면 음수).
  const nx = back.x / flat, nz = back.z / flat, reach = nx * (feet.x - eye.x) + nz * (feet.z - eye.z);
  if (!(reach < -1e-4)) return 0;
  let hidden = 0;
  for (const qy of SAMPLE_Y) for (const qx of SAMPLE_X) {
    // 화면을 향해 세운 그림의 그 점(세계의 자리)으로 가는 시선.
    const dx = feet.x + right.x * qx + up.x * qy - eye.x, dy = feet.y + right.y * qx + up.y * qy - eye.y, dz = feet.z + right.z * qx + up.z * qy - eye.z;
    const along = nx * dx + nz * dz;
    if (!(along < -1e-9)) continue;
    // 그 시선이 판에 닿는 자리. 그보다 앞에서 벽에 들어서면 가려진 점이다.
    const plate = reach / along * (1 - 1e-6);
    for (const box of solids) if (enters(eye, dx, dy, dz, box) < plate) { hidden++; break; }
  }
  return hidden / OFFICE_SEE_THROUGH_SAMPLES;
}

/** 지금 비춰 보이는 중(on)인지와 새로 잰 가려진 비율에서, 이번 장에 비춰 보일지. */
export function officeSeeThroughShown(on: boolean, cover: number): boolean {
  return on ? cover >= OFFICE_SEE_THROUGH_OFF : cover > OFFICE_SEE_THROUGH_ON;
}
