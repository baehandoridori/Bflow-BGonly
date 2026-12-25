/** 보는 법에 쓸 앞 그림의 주소: 이 PC 의 원본부터 묻고, 묻는 동안과 없을 때는 미리보기. sure = 더 바뀌지 않는다 (셈은 그때 한다). */
import { useEffect } from 'react';
import { baeLocalKey, useBaeLocal } from '../../state/useBaeTools';
import type { BaeLookPic } from '../benchTypes';

export function useLookSrc(p: BaeLookPic | null): { src: string | null; sure: boolean } {
  const f = p?.file ?? null; const key = f ? baeLocalKey(f) : ''; const own = useBaeLocal((s) => s.urls[key]);
  useEffect(() => { if (f) useBaeLocal.getState().ensure(f.jobId, f.name); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { src: own ?? p?.src ?? null, sure: !f || own !== undefined };
}
