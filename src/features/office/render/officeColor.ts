/**
 * 사무실의 색 규칙 — 적은 색이 그대로 화면에 나간다 (three 0.186.1 에서 확인, 2026-12-10).
 *
 * 맛보기는 three r128 로 만들었고, 그때는 색 변환이 없었다: #8a6f5a 라고 적으면 화면의 점도 #8a6f5a 였다.
 * 0.186.1 은 색 관리가 기본으로 켜져 있다(three/src/math/ColorManagement.js):
 *  - Color.setHex·setStyle 은 적은 색을 sRGB 로 보고 계산용(linear) 값으로 바꿔 담는다(math/Color.js).
 *  - 화면에 그릴 때는 기본 재질의 셰이더 끝에서 다시 sRGB 로 바꾼다. 그림판(render target)에 그릴 때는 이 변환이
 *    붙지 않는다(renderers/webgl/WebGLPrograms.js 의 outputColorSpace — 그림판이면 계산용 색 공간).
 *  - 직접 쓴 셰이더(ShaderMaterial)에는 어느 쪽 변환도 저절로 붙지 않는다.
 * 그래서 맛보기의 구조(그림판에 그리고 → 직접 쓴 셰이더로 화면에 옮김)를 그대로 옮기면, 기본 재질의 색은 linear 값으로
 * 그림판에 들어간 뒤 변환 없이 화면에 나와 전부 어둡게 나온다. 앱 엔진(Electron 33)에서 재 보니 바닥색 #8a6f5a 가
 * #41291a 로 나왔고, 아래 규칙대로 하면 #8a6f5a 그대로 나왔다.
 *
 * 사무실은 조명 계산이 없는 도트 그림이라 색을 섞을 일이 거의 없다. 그래서 '변환을 아예 하지 않는다'로 통일한다.
 *  1. 색은 officeColor() 로만 만든다 — "이미 화면에 나갈 값"이라고 알려서 바꾸지 않고 담는다.
 *  2. 그림(텍스처)은 colorSpace 를 건드리지 않는다(기본 NoColorSpace = 읽을 때 변환 없음).
 *  3. 렌더러의 outputColorSpace 를 OFFICE_OUTPUT_COLOR_SPACE 로 둔다 — 화면에 그릴 때도 변환 없음.
 * 반투명(그림자, 햇빛)도 맛보기와 같은 방식(보이는 값 그대로)으로 섞여서 맛보기에서 고른 느낌이 그대로 난다.
 * 이 규칙은 이 렌더러 하나에만 걸린다. 전역 설정(ColorManagement.enabled)은 바꾸지 않는다 — 배경 도면 3D 가 같이 쓴다.
 */
import { Color, LinearSRGBColorSpace } from 'three';

export const OFFICE_OUTPUT_COLOR_SPACE = LinearSRGBColorSpace;

/** '#rrggbb'·'rgb(r, g, b)'·0xrrggbb 를 변환 없이 담은 색. 사무실 안의 모든 재질과 지우는 색은 이것으로 만든다. */
export function officeColor(value: string | number): Color {
  const color = new Color();
  return typeof value === 'number' ? color.setHex(value, LinearSRGBColorSpace) : color.setStyle(value, LinearSRGBColorSpace);
}
