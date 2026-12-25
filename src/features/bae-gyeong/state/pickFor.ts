/**
 * 그림을 넣는 자리마다 고르는 창을 어떻게 여는지 (설계 5.5 의 표). 자리마다 제목 · 단추 · 장수만 다르고 같은 창이다.
 * 이미 넣은 그림은 빼고 보이고, 지금 재료의 장소가 맨 위로 온다. 그만두면 아무 일도 없다.
 */
import { toast } from 'sonner';
import { baePlaceNameOf } from '@/shared/bae/lineage';
import { BAE_BASE_MAX } from '@/shared/bae/place';
import { nearRatio } from '../make/board/guideMath';
import { openPick, type PickedPicture } from '../pick/usePick';
import { useBaeJobs, visibleBaeJobs } from './useBaeJobs';
import { baeBoard, baeResumeAsk, readBaeDraft, useBaeMake } from './useBaeMake';

const placeOf = (id: string | null | undefined) => (id ? baePlaceNameOf(id, new Map(visibleBaeJobs(useBaeJobs.getState()).map((j) => [j.id, j]))) : null);
/** 지금 재료의 장소: 적어 둔 이름, 없으면 기준 배경의 장소 */
const hereNow = (): string | null => { const { placeName, bases } = useBaeMake.getState(); return placeName.trim() || placeOf(bases.find((b) => b.jobId)?.jobId); };
const idsOf = (list: readonly { jobId?: string | null }[]) => list.flatMap((x) => (x.jobId ? [x.jobId] : []));

const BASE = { title: '어느 배경과 같은 장소인가요', go: '기준으로 넣기' };
export async function pickBases(): Promise<void> {
  const { bases } = useBaeMake.getState(); const got = await openPick({ ...BASE, max: BAE_BASE_MAX - bases.length, here: hereNow(), exclude: idsOf(bases) });
  if (got.length) await useBaeMake.getState().addBases(got);
}
export async function pickRefs(): Promise<void> {
  const { refs } = useBaeMake.getState(); const got = await openPick({ title: '무엇을 참고할까요', go: '참고로 넣기', max: 4 - refs.length, here: hereNow(), exclude: idsOf(refs) });
  if (got.length) await useBaeMake.getState().addRefs(got);
}
/**
 * 같은 장소 다른 컷: 어느 배경인지부터 고르고, 고르면 재료 창이 그 기준 배경이 든 채로 열린다. seen = 작업판에서 보고 있는 그림.
 * 앞의 재료가 이미 그림이 됐으면 새로 고른 것이 앞의 기준 배경을 대신한다 (두 장소가 섞이지 않게). 아직 그리지 않은 기준 배경이 있으면 재료 창에서 이어 한다.
 */
export async function pickSame(onOpen: () => void, seen?: string | null): Promise<void> {
  await readBaeDraft(); const s = useBaeMake.getState();   // 켜자마자 눌러도, 지난번에 고르던 것이 있는지부터 안다
  if (s.bases.length && baeResumeAsk()) { onOpen(); s.openMaterial(); toast('고르던 기준 배경이 있어요. 다른 장소를 그리려면 빼고 다시 골라 주세요'); return; }
  const got = await openPick({ ...BASE, max: BAE_BASE_MAX, here: placeOf(seen) ?? hereNow() }); if (!got.length) return;
  onOpen(); s.openMaterial('same'); const was = useBaeMake.getState().bases; const same = (b: { jobId?: string | null }, p: PickedPicture) => !!p.jobId && b.jobId === p.jobId;
  for (const b of was) if (!got.some((p) => same(b, p))) s.removeBase(b.id);
  await s.addBases(got.filter((p) => !was.some((b) => same(b, p))));
}
/** 불러온 그림 손보기: 내 그림이든 파일이든 한 장. 그만두면 null */
export const pickImport = (): Promise<PickedPicture | null> => openPick({ title: '어느 그림을 손볼까요', go: '이 그림 고르기', max: 1, own: true }).then(([p]) => p ?? null);
/** 다른 각도 창의 기준. 만든 그림이 그 그림에서 이어진 것으로 남으므로 내 그림이나 파일만. now = 지금 기준의 기록 번호 */
export const pickAngleBase = (now: string | null): Promise<PickedPicture | null> => openPick({ title: '어느 그림의 각도를 바꿀까요', go: '이 그림으로 하기', max: 1, own: true, here: placeOf(now), exclude: now ? [now] : [] }).then(([p]) => p ?? null);
/** 다른 각도 창의 같은 방 그림: 남은 자리만큼. have = 이미 넣은 기록들 */
export const pickAngleRoom = (base: string | null, have: string[], left: number): Promise<PickedPicture[]> => openPick({ title: '같은 방의 어느 그림을 더할까요', go: '같은 방으로 넣기', max: left, here: placeOf(base), exclude: base ? [base, ...have] : have });
/** 고른 그림을 파일로 (파일에서 골랐으면 그 파일 그대로) */
export const fileOfPick = (p: PickedPicture): File => (p.blob instanceof File ? p.blob : new File([p.blob], `${p.name || '그림'}.png`, { type: p.blob.type || 'image/png' }));

const askFloor = () => openPick({ title: '어느 그림을 깔까요', go: '그림판에 깔기', max: 1, here: hereNow() }).then(([p]) => p);
/** 그림판의 '그림 불러오기': 러프로 깐다 */
export async function pickRough(): Promise<void> { const p = await askFloor(); if (p) await baeBoard().loadFile(fileOfPick(p)); }
/** 만든 그림을 흐리게 깔고 따라 그린다. 아직 아무것도 안 그렸으면 종이도 그 그림의 비율로 */
export async function pickUnder(): Promise<void> {
  const p = await askFloor(); if (!p) return; const b = baeBoard(); const src = URL.createObjectURL(p.blob);
  try {
    if (b.hasBg()) b.clearBg();
    if (!b.hasContent()) useBaeMake.getState().setRatio(nearRatio(p.w / p.h));
    await b.setUnder(src);
  } catch { toast.error('이 그림을 열지 못했어요. 다른 그림을 골라 주세요.'); } finally { URL.revokeObjectURL(src); }
}
