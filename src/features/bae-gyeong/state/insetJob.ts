/**
 * 표시한 곳만 끼우기 (설계 7.1 의 5번). 이 PC 에 남은 고치기 전 그림(source.png)과 받은 그림(gpt.png)으로 끼운 그림을 만들어 판(alt.png)으로 저장한다.
 * 막 고쳤을 때도, 끼우기 전에 앱이 꺼졌던 그림을 다시 열었을 때도 이 길 하나다. 돈이 들지 않는다.
 */
import type { BaeEditMark } from '../../../shared/bae/edit/marks';
// 값은 확장자까지 적는다 (node --test 가 이 파일을 그대로 읽는다)
import { baeShareOf, type BaeInsetShare, type BaeJob } from '../../../shared/bae/jobs.ts';
import type { BaeResultSetCall } from '../../../shared/bae/makeCalls';

/** areas = 표시마다 새 그림이 들어간 자리의 테두리 그림 */
export interface Inset extends BaeInsetShare { blob: Blob; areas: { n: number; url: string }[] }
export interface InsetDeps {
  read(jobId: string, name: string): Promise<Uint8Array | null>;
  mend(cur: Blob, next: Blob, marks: readonly BaeEditMark[]): Promise<Inset>;
  /** 노이즈 제거. 고치기 전 그림이 노이즈를 뺀 그림이었을 때만 받은 그림에도 한다 (조각만 거칠어 보이지 않게) */
  clean?(b: Blob): Promise<Blob>;
  set(c: BaeResultSetCall): Promise<unknown>;
}
const png = (b: Uint8Array) => new Blob([b as BlobPart], { type: 'image/png' });

export async function insetJob(d: InsetDeps, job: { id: string; summary: Pick<BaeJob['summary'], 'edit'> }): Promise<Inset> {
  const edit = job.summary.edit; if (!edit) throw new Error('고친 그림이 아니에요.');
  const [source, gpt] = await Promise.all([d.read(job.id, 'source.png'), d.read(job.id, 'gpt.png')]);
  if (!source || !gpt) throw new Error('이 PC 에 원본이 없어요. 만든 PC 에서 열면 표시한 곳만 이어 붙여요.');
  const got = png(gpt);
  const { blob, areas, ...r } = await d.mend(png(source), edit.clean && d.clean ? await d.clean(got) : got, edit.marks); const share = baeShareOf(r);
  const kept = await d.set({ jobId: job.id, variant: { alt: true, noise: false }, png: new Uint8Array(await blob.arrayBuffer()), inset: { on: true, ...share } }) as { ok?: boolean; message?: string } | undefined;
  if (kept?.ok === false) throw new Error(kept.message || '이어 붙인 그림을 저장하지 못했어요.');
  return { blob, areas, ...share };
}
