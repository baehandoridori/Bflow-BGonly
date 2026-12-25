/** 다른 모양으로 저장하기 (설계 5.8): 크기 · 놓는 자리 · 파일 이름 · 할 수 있는 것. 셈만 한다 (그리기는 exportDraw.ts, 저장 창은 메인). */
import type { BaeJob } from '../../../shared/bae/jobs';
import { roughOwner } from '../home/looks/looks.ts';

/** 기울인 컷의 러프는 수평으로 돌려 보낸 것이다. 그린 자리로 되돌릴 때 쓰는 값 */
export interface BaeTurn { ratio: string; tier: string; tilt: number }
/**
 * fhd = 줄일 크기, side = 옆에 놓을 러프. null 이면 할 수 없다 (far = 러프가 있는 처음 그림이 받은 목록 밖이다).
 * side.jobId = 이 PC 의 러프 파일을 들고 있는 작업 (null 이면 src 를 그대로 쓴다)
 */
export interface BaeSavesView { fhd: [number, number] | null; side: { jobId: string | null; src: string; turn?: BaeTurn } | null; far?: true }
export type BaeSaveKind = 'fhd' | 'side';
interface Rect { x: number; y: number; w: number; h: number }
type Size = Pick<Rect, 'w' | 'h'>;
const GAP = 24;

/** 자르지도 키우지도 않고 줄여서 1920×1080 (세로 그림은 1080×1920)이 되는 크기. 아니면 null */
export function fhdSize(w: number, h: number): [number, number] | null {
  const to: [number, number] = w >= h ? [1920, 1080] : [1080, 1920];
  return w > to[0] && Math.abs(w / h / (to[0] / to[1]) - 1) < 0.005 ? to : null;
}
/** 러프를 왼쪽에, 그림을 오른쪽에. 높이는 그림에 맞춘다 */
export function sideBySide(rough: Size, pic: Size): Size & { rough: Rect; pic: Rect } {
  const w = Math.round((rough.w * pic.h) / rough.h);
  return { w: w + GAP + pic.w, h: pic.h, rough: { x: 0, y: 0, w, h: pic.h }, pic: { x: w + GAP, y: 0, w: pic.w, h: pic.h } };
}
/** 'BAE경_편의점 앞_1920x1080.png'. 파일 이름에 못 쓰는 글자와 불러온 파일의 확장자는 빼고 제목은 마흔 자까지 */
export function exportName(title: string, what?: [number, number] | 'side'): string {
  return ['BAE경', title.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim().replace(/\.(png|jpe?g|webp|gif|bmp)$/i, '').slice(0, 40), what === 'side' ? '러프와 나란히' : what?.join('x')].filter(Boolean).join('_') + '.png';
}
/** 이 그림을 그릴 때의 러프를 들고 있는 기록 (그림을 보고 고친 것은 처음 그린 그림의 러프). 다른 각도의 밑그림은 러프가 아니다 */
export function sideRough(j: BaeJob, rows: readonly BaeJob[]): Pick<BaeSavesView, 'side' | 'far'> {
  const r = roughOwner(j.id, new Map([...rows, j].map((x) => [x.id, x]))); if (r === 'far') return { side: null, far: true };
  if (!r || r.kind === 'angle' || !r.images.rough) return { side: null }; const { ratio = '16:9', tier = 'm', tilt } = r.summary;
  return { side: { jobId: r.id, src: r.images.rough, ...(tilt ? { turn: { ratio, tier, tilt } } : {}) } };
}
/** 이 PC 에 그림 원본(result.png)이 남는 기록인가. 레이어로 나눈 기록에는 PSD 만 있다 */
export const hasPng = (j: Pick<BaeJob, 'kind'>): boolean => j.kind !== 'layers';
export const recordSaves = (j: BaeJob, rows: readonly BaeJob[]): BaeSavesView => (hasPng(j) ? { fhd: fhdSize(j.result.w ?? 0, j.result.h ?? 0), ...sideRough(j, rows) } : { fhd: null, side: null });
