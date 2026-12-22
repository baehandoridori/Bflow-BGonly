// 서교동은 기본 배경이다. 비교 URL은 이 창의 선택에만 적용한다.
import { readOfficeRenderSettings } from './officeRenderSettings.ts';
const params = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const terraceDepthEnabled = (): boolean => readOfficeRenderSettings().depth;
// 배경에만 적용하는 비교용 초점. 원래의 도트 윤곽이 기본이다.
export const terraceDeckFocus = (): boolean => readOfficeRenderSettings().focus;
export const terraceStreetStudy = (): boolean => readOfficeRenderSettings().street;
export const terraceLightEnabled = (): boolean => params.get('glazing') !== 'off';
