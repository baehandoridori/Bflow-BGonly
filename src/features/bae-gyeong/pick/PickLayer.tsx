/** 고르는 창을 다는 곳 (BaeMakeLayer 가 한 번만). 줄은 받아 둔 기록에서 만들고 찾기는 그 안에서만 한다. 새로 묻는 것은 팀 목록을 아직 안 받았을 때 한 번과, 사람이 '더 보기' · '모두 보기'를 누를 때뿐이다. */
import { useEffect, useMemo } from 'react';
import { baeNeedsInset, type BaeJob } from '@/shared/bae/jobs';
import { baePlaceNameOf } from '@/shared/bae/lineage';
import { KIND_LABEL, baeRecordTitle, baeSaidOf } from '../state/baeViewModel';
import { baeJobsMore, useBaeJobs, visibleBaeJobs } from '../state/useBaeJobs';
import { BAE_TEAM_FILTER_START, useBaeTeam } from '../state/useBaeTeam';
import { baeGw, useBaeStore } from '../useBaeStore';
import type { PickRow } from './pickModel';
import { PickWindow } from './PickWindow';
import { pickTabs, setPickDeps, usePick } from './usePick';

const find = (id: string): BaeJob | undefined => visibleBaeJobs(useBaeJobs.getState()).find((j) => j.id === id) ?? useBaeTeam.getState().rows.find((j) => j.id === id);
/** 기록 한 건의 그림: 이 PC 의 원본, 없으면 미리보기 */
export async function readPicture(id: string): Promise<{ blob: Blob; preview: boolean }> {
  const own = await baeGw().localFile(id, 'result.png').catch(() => null); if (own) return { blob: new Blob([own as BlobPart], { type: 'image/png' }), preview: false };
  const url = find(id)?.images.result; const r = url ? await fetch(url).catch(() => null) : null; if (!r?.ok) throw new Error('이 그림을 불러오지 못했어요. 인터넷이 되는지 보고 다시 눌러 주세요.');
  return { blob: await r.blob(), preview: true };
}
setPickDeps({
  read: readPicture,
  measure: async (b) => { const bmp = await createImageBitmap(b).catch(() => null); if (!bmp) throw new Error('이 파일은 그림으로 열 수 없어요. 다른 그림을 골라 주세요.'); const s = { w: bmp.width, h: bmp.height }; bmp.close(); return s; },
});

/** 다 그린 그림만. 레이어로 나눈 기록에는 새 그림이 없고, 고친 자리를 아직 끼우지 못한 그림은 다 된 그림이 아니다. */
function rowsOf(jobs: readonly BaeJob[], team: boolean): PickRow[] {
  const byId = new Map(jobs.map((j) => [j.id, j]));
  return jobs.filter((j) => j.status === 'done' && j.kind !== 'layers' && !baeNeedsInset(j) && (j.images.thumb || j.images.result)).map((j) => ({
    id: j.id, name: baeRecordTitle(j), place: baePlaceNameOf(j.id, byId), kind: KIND_LABEL[j.kind], by: team ? j.userName || '(지운 사용자)' : '', said: baeSaidOf(j.summary), at: Date.parse(j.createdAt) || 0, thumb: j.images.thumb ?? j.images.result!,
  }));
}

export function PickLayer() { return usePick((s) => !!s.open) ? <Open /> : null; }
function Open() {
  const canReview = useBaeStore((s) => s.access.canReview); const tab = usePick((s) => s.tab); const own = usePick((s) => s.open?.own); const ids = usePick((s) => s.open?.ids);
  const jobs = useBaeJobs(); const { rows, local, loading, loaded, error } = jobs; const t = useBaeTeam();
  const mine = useMemo(() => rowsOf(visibleBaeJobs({ rows, local }), false), [rows, local]); const team = useMemo(() => rowsOf(t.rows, true), [t.rows]);
  useEffect(() => { const s = useBaeTeam.getState(); if (tab === 'team' && !s.loaded && !s.loading) void s.load(); }, [tab]);
  const f = t.filter; const cut = !!(f.userId || f.kind || f.unstamped || f.period !== 'all' || f.q.trim());
  return (
    <PickWindow
      tabs={pickTabs({ canReview }, { own, ids })}
      mine={{ rows: mine, loading: (loading && !loaded) || jobs.loadingMore, onMore: baeJobsMore(jobs) ? () => { void jobs.loadMore(); } : null, error: error && !loaded ? { text: error, onRetry: () => { void jobs.load(true); } } : null }}
      team={{ rows: team, loading: t.loading || t.loadingMore, error: t.error ? { text: t.error, onRetry: () => { void t.load(); } } : null, onMore: t.more ? () => { void t.loadMore(); } : null, note: cut ? { text: '팀 기록에서 거른 그림만 보여요.', act: '모두 보기', onAct: () => t.setFilter(BAE_TEAM_FILTER_START) } : null }}
    />
  );
}
