/**
 * 그림을 넣는 자리마다 고르는 창을 어떻게 여는지 (설계 5.5 의 표). 자리마다 제목 · 단추 · 장수만 다르고 같은 창이다.
 * 이미 넣은 그림은 빼고 보이고, 지금 재료의 장소가 맨 위로 온다. 그만두면 아무 일도 없다.
 */
import { baePlaceNameOf } from '@/shared/bae/lineage';
import { openPick, type PickedPicture } from '../pick/usePick';
import { useBaeJobs, visibleBaeJobs } from './useBaeJobs';
import { baeBoard, useBaeMake } from './useBaeMake';

/** 지금 재료의 장소: 적어 둔 이름, 없으면 기준 배경의 장소 */
function hereNow(): string | null {
  const { placeName, bases } = useBaeMake.getState(); const from = bases.find((b) => b.jobId)?.jobId;
  return placeName.trim() || (from ? baePlaceNameOf(from, new Map(visibleBaeJobs(useBaeJobs.getState()).map((j) => [j.id, j]))) : null);
}
/** 고른 그림을 파일로 (파일에서 골랐으면 그 파일 그대로) */
export const fileOfPick = (p: PickedPicture): File => (p.blob instanceof File ? p.blob : new File([p.blob], `${p.name || '그림'}.png`, { type: p.blob.type || 'image/png' }));

const askFloor = () => openPick({ title: '어느 그림을 깔까요', go: '그림판에 깔기', max: 1, here: hereNow() }).then(([p]) => p);
/** 그림판의 '그림 불러오기': 러프로 깐다 */
export async function pickRough(): Promise<void> { const p = await askFloor(); if (p) await baeBoard().loadFile(fileOfPick(p)); }
