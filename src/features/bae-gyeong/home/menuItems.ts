/** 그림 아래 '더 하기'에 들어가는 일 (설계 5.3). 보이는 말과 누르면 할 일만 정한다. */
import type { BaeBenchActions, BaeResultToolsView } from './benchTypes';

export interface PicMenuItem {
  id: 'upscale' | 'big' | 'noise' | 'lock' | 'layers' | 'angle' | 'same';
  name: string; text: string;
  /** 켜고 끄는 일이면 지금 켜졌나 */
  on?: boolean;
  /** 하는 중이면 그 말 */
  busy: string; off: boolean;
  go(): void;
}
/** whole = 노이즈 제거가 표시 밖까지 바꾸는 그림 (표시한 곳만 이어 붙인 그림) */
export function moreItems(t: BaeResultToolsView, a: BaeBenchActions, whole: boolean): PicMenuItem[] {
  const { noise: n, lock: l, upscale: u } = t; const out: PicMenuItem[] = [];
  const add = (go: (() => void) | undefined, i: Omit<PicMenuItem, 'go' | 'busy' | 'off'> & Partial<Pick<PicMenuItem, 'busy' | 'off'>>) => { if (go) out.push({ busy: '', off: false, ...i, go }); };
  if (u) add(a.onUpscale, { id: 'upscale', name: '4K로 키우기', text: u.disabled ? u.title : t.away ? '이 PC에 원본이 없어서 미리보기를 키워요 · 0원' : '크기만 키워 따로 남겨요 · 0원', busy: u.busy, off: u.disabled });
  add(a.onBig, { id: 'big', name: '4K 그림 열기', text: '이미 키워 둔 그림을 올려요' });
  add(a.onNoise, { id: 'noise', name: '노이즈 제거', text: t.away ? '이 PC에 원본이 없어서 미리보기로 창을 열어요 · 0원' : `얼룩과 붓 자국을 정리해요 · 0원${whole && !n.on ? '. 표시 밖도 함께 바뀌어요' : ''}`, on: n.on, busy: n.busy, off: !!n.busy });
  if (l) add(a.onLock, { id: 'lock', name: '색 맞춤', text: '넓은 면을 기준 배경 색에 맞춰요 · 0원', on: l.on, busy: l.busy, off: !!l.busy });
  add(a.onLayers, { id: 'layers', name: '레이어로 나누기', text: '물건을 찾아 세 층으로 나누고 PSD로 저장해요' });
  add(a.onAngle, { id: 'angle', name: '다른 각도로', text: '같은 곳을 다른 카메라에서 다시 그려요' });
  add(a.onUseBase, { id: 'same', name: '같은 장소 새 컷', text: '이 그림을 기준 배경으로 넣어요' });
  return out;
}
