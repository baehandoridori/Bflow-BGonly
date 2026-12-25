/**
 * BAE경 (Bflow 사이드바의 별도 메뉴, 景). 위쪽 탭: 작업대 · 기록 · 비용(검수자) · 설정 (14e 1장: '만들기' 탭은 뺐다).
 * 이 화면에 들어오는 길은 `canAccessBaeGyeong`(featureFlag.ts)을 거치고, 실제로 막는 것은 서버 함수다.
 * 만들기 상태(useBaeMake)는 이 화면 밖에 있어서, 다른 메뉴에 다녀와도 작업이 이어진다.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AlertTriangle, MonitorCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/useAuthStore';
import { baeJobHasLock, baeJobVariant, baeNeedsInset, type BaeJob, type BaeUsageSummary } from '@/shared/bae/jobs';
import { BAE_MARK } from '@/shared/bae/edit/marks';
import { useBaeStore, baeGw, type BaeTab } from './useBaeStore';
import { ImportPick, type ImportTool } from './home/ImportPick';
import { InkBoard } from './home/InkBoard';
import { Workbench, type BaeStartKind } from './home/Workbench';
import type { BaeDropView, BaeDropZone, BaeJobViewProps, BaeNowView, BaeRecordListProps, BaeReviewActions } from './home/benchTypes';
import { hasPng } from './make/exportPictures';
import { savePng, saveShape } from './state/savePicture';
import { bookMarks } from './state/bookMarks';
import { recGraph } from './records/model';
import { RecordList } from './records/RecordList';
import type { RecordSideProps } from './records/RecordSide';
import { RecordAside } from './records/RecordSideParts';
import { recWay } from './records/side';
import { showKin } from './records/useRecLook';
import { JobView } from './records/JobView';
import { closePick, usePick, type PickedPicture } from './pick/usePick';
import { readPicture } from './pick/PickLayer';
import { fileOfPick, pickImport, pickSame } from './state/pickFor';
import { useImageViewer } from './view/ImageViewer';
import { BaeSettingsTab } from './settings/BaeSettingsTab';
import { baeAdoptDraft, baeBoard, baeRecordEditBlock, baeWorking, readBaeDraft, useBaeMake } from './state/useBaeMake';
import { useBaeAfter } from './state/useBaeAfter';
import { fileWaits, fixTargetOfActive, fixTargetOfFile, fixTargetOfRecord, useBaeFix, type BaeFixTarget } from './state/useBaeFix';
import { marksOf, useBaeMarks } from './state/useBaeMarks';
import { isBlankReview, readReview, reviewFixes, reviewTouched, useBaeReviews } from './state/useBaeReviews';
import { keepReview } from './state/keepReview';
import { useBaeLocal, useBaeTools, type BaeToolTarget } from './state/useBaeTools';
import { baeUpParent, baeUpRunning, useBaeUpscale } from './state/useBaeUpscale';
import { useBaePcCheck } from './state/useBaePcCheck';
import { baeJobsMore, useBaeJobs, visibleBaeJobs } from './state/useBaeJobs';
import { askBase } from './state/useBaeLine';
import { BaeMakeLayer, useBenchUsual, useSeconds } from './state/BaeMakeLayer';
import { KIND_LABEL, activeBench, activeRecord, activeRow, baeRecordTitle, fileBench, jobViewProps, myReview, nowText, recordBench, recordRow, saveOfRecord, stampPanelView, upscaleChild, upscaleChildFact, wonOf } from './state/baeViewModel';
import { useBaeAngle, baeAngleActiveTarget, baeAngleRecordTarget, baeLayersFromActive, baeLayersFromRecord } from './state/useBaeAngle';
import type { AngleTarget } from './angle/controller';
import { TeamRecords } from './records/TeamRecords';
import { CostTab } from './costs/CostTab';
import { useBaeTeam } from './state/useBaeTeam';
import { useBaeStamps } from './state/useBaeStamps';
import { BAE_STAMP_LABEL, type BaeStamp } from '@/shared/bae/review';
import { useBaeJobJumpStore, usePendingBaeJobJump } from './comments/baeJobJump';
import { notifyBaeStampSlack } from './comments/baeCommentSlack';
import './bae-gyeong.css';

/** 기록 목록을 받은 계정 — 다른 계정으로 바뀌면 목록을 비운다 (화면을 다시 열 때마다 비우지는 않는다). */
let jobsActor: string | null = null;
/** 이 PC 원본 그림 주소 (없으면 null → 서버 미리보기). 판을 바꾸면(결과 도구) 새 주소로. */
function useLocalResult(jobId: string | null, updatedAt: string | null = null): string | null {
  const url = useBaeLocal((s) => (jobId ? s.urls[jobId] ?? null : null));
  useEffect(() => { if (jobId) useBaeLocal.getState().ensure(jobId); }, [jobId, updatedAt]);
  return url;
}
/** 이 PC 에 원본이 없는 것을 확인했다 (물어본 뒤에야 안다) */
const useAway = (jobId: string | null | undefined): boolean => useBaeLocal((s) => !!jobId && s.urls[jobId] === null);
/** 표시한 곳만 끼우기 전에 앱이 꺼졌던 그림을 만든 PC 에서 열면, 저절로 한 번 이어 붙인다 (0원). */
function useInsetOnOpen(rec: BaeJob | null, local: string | null, me: string | undefined) {
  const id = rec && local && rec.userId === me && baeNeedsInset(rec) ? rec.id : null; const tried = useRef(new Set<string>());
  useEffect(() => {
    const edit = rec?.summary.edit; if (!id || !edit || tried.current.has(id)) return;
    tried.current.add(id); void useBaeTools.getState().insetNow(id, edit);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** 그림 주소 → Blob (이 PC 원본 · 미리보기). */
async function blobOf(src: string | Blob): Promise<Blob> { if (typeof src !== 'string') return src; const r = await fetch(src); if (!r.ok) throw new Error('그림을 불러오지 못했어요.'); return r.blob(); }
const mainOf = () => document.querySelector('.bae-root')?.closest('main') ?? null;   // 스크롤되는 칸
const toTop = () => mainOf()?.scrollTo({ top: 0 });   // 작업판은 목록 위에 있다
const imageOf = (list: Iterable<File> | null | undefined) => Array.from(list ?? []).find((f) => f.type.startsWith('image/')) ?? null;

export default function BaeGyeongView() {
  const currentUser = useAuthStore((s) => s.currentUser);
  const { access, loading, error, tab, setTab, start, keyStatus, row } = useBaeStore();
  const make = useBaeMake();
  const jobs = useBaeJobs();
  const tools = useBaeTools();
  const upscale = useBaeUpscale();
  const fixer = useBaeFix();
  /** 4K로 키우는 중인 그림이 나온 기록 (그 기록의 4K 버튼이 '키우는 중') */
  const upParent = baeUpParent(upscale);
  const [drop, setDrop] = useState<{ mode: 'drag' | 'paste'; file: File | null } | null>(null);
  const [imported, setImported] = useState<PickedPicture | null>(null);   // '불러온 그림 손보기'로 고른 그림
  const picking = usePick((s) => !!s.open);
  const [inkOn, setInkOn] = useState<BaeFixTarget | null>(null);   // 그려서 알려 주는 중인 그림
  const [selId, setSel] = useState<string | null>(null); const selNow = useRef(selId); selNow.current = selId;
  const filePic = fixer.fileOn ? fixer.file : null;   // 작업판에 올린 '불러온 그림' (기록에는 없다). 다른 그림을 고르면 잠시 내려가고, 적어 둔 것이 있으면 위쪽 줄에서 돌아온다
  const setSelId = useCallback((v: typeof selId | ((was: typeof selId) => typeof selId)) => { useBaeFix.getState().lookFile(false); setSel(v); }, []);
  // 기록 탭: 고른 그림(오른쪽 칸)과 연 그림(한 건 보기)은 다르다
  const [recAt, setRecAt] = useState<string | null>(null);
  const [recSel, setRecSel] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [usage, setUsage] = useState<BaeUsageSummary | null>(null);
  const rate = Number((row('prices')?.value as { krwPerUsd?: unknown } | undefined)?.krwPerUsd) || 1400;
  // ── 8단계: 내 기록 | 팀 기록 (검수자), 확인 도장, 새 도장 표시 ──
  const [recScope, setRecScope] = useState<'mine' | 'team'>('mine');
  const [teamAt, setTeamAt] = useState<string | null>(null);
  const [teamSel, setTeamSel] = useState<string | null>(null);
  /** 한 건 보기를 열고 닫기. 돌아오면 보던 자리에 그대로 있다 */
  const opened = recScope === 'team' ? teamSel : recSel; const spot = useRef(0); const wasOpen = useRef<string | null>(null);
  const openRec = (id: string) => { spot.current = mainOf()?.scrollTop ?? 0; if (recScope === 'team') { setTeamAt(id); setTeamSel(id); } else { setRecAt(id); setRecSel(id); } };
  useLayoutEffect(() => {
    const was = wasOpen.current; wasOpen.current = opened; if (!!was === !!opened) return;
    if (opened) { toTop(); return; } const f = requestAnimationFrame(() => mainOf()?.scrollTo({ top: spot.current })); return () => cancelAnimationFrame(f);   // 판이 제 높이가 된 뒤에
  }, [opened]);
  // 목록의 높이가 창과 비슷하면 스크롤바가 생겼다 없어졌다 하며 판의 너비가 끝없이 흔들린다: 이 화면이 있는 동안 그 자리를 비워 둔다
  useLayoutEffect(() => {
    const main = mainOf(); if (!main) return; const was = main.style.getPropertyValue('scrollbar-gutter'); main.style.setProperty('scrollbar-gutter', 'stable'); return () => { main.style.setProperty('scrollbar-gutter', was); };
  }, []);
  const team = useBaeTeam();
  const users = useAuthStore((s) => s.users);
  const stampIds = useBaeStamps((s) => s.ids);
  const stampFresh = useBaeStamps((s) => s.fresh);
  const stampCount = useBaeStamps((s) => s.count);
  const marked = useMemo(() => new Set([...stampIds, ...stampFresh]), [stampIds, stampFresh]);
  const nameOf = (id: string) => users.find((u) => u.id === id)?.name ?? '검수자';
  // ── 9단계 코멘트: 종 · Windows 알림 · 슬랙 바로가기(bflow://bae/…) · 댓글 링크로 온 '이 기록 열기' ──
  //   요청(comments/baeJobJump)은 이 화면이 권리를 다 읽은 뒤 한 번만 꺼낸다. 내 기록이면 '내 기록', 남의 기록은 검수자만 '팀 기록'으로.
  //   볼 수 있는지는 서버가 다시 정한다(한 건 읽기가 거절되면 알리고 열지 않는다). 가리킨 코멘트는 그 기록의 코멘트 칸이 강조한다.
  const jump = usePendingBaeJobJump();
  const [focusComment, setFocusComment] = useState<{ jobId: string; commentId: string | null } | null>(null);

  useEffect(() => {
    const id = currentUser?.id ?? null;
    if (jobsActor !== id) { useBaeJobs.getState().reset(); useBaeTeam.getState().reset(); useBaePcCheck.getState().reset(); jobsActor = id; }
    void start(id);
  }, [currentUser?.id, start]);
  // 이 화면이 보이는 동안: 만드는 창이 저절로 뜰 수 있고, 기록은 신호가 올 때만 '바뀐 것만' 다시 받는다.
  useEffect(() => {
    useBaeMake.setState({ viewVisible: true });
    return () => { useBaeMake.setState({ viewVisible: false }); closePick(); };
  }, []);
  useEffect(() => {
    if (!access.canUse) return;
    const g = baeGw();
    const loadUsage = () => {
      const d = new Date(); const from = new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
      void g.usageSummary(from, null).then(setUsage).catch(() => undefined);
    };
    void jobs.load(); loadUsage(); void g.online().catch(() => undefined);
    void readBaeDraft();   // 그림에 찍어 둔 번호와 지난 재료 (이 PC)
    const off = g.onChanged((what) => {
      if (what !== 'jobs') return;
      void useBaeJobs.getState().load(); loadUsage();
      if (useBaeTeam.getState().loaded) void useBaeTeam.getState().refresh();   // 팀 기록도 '바뀐 것만'
    });
    const onOnline = () => { void g.online().catch(() => undefined); };
    window.addEventListener('online', onOnline);
    return () => { off(); window.removeEventListener('online', onOnline); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access.canUse]);

  const active = make.job;
  const working = !!active && baeWorking(active);
  const sec = useSeconds(active?.startedAt ?? null, working);
  const zoom = useImageViewer();
  const rows = useMemo(() => visibleBaeJobs({ rows: jobs.rows, local: jobs.local }), [jobs.rows, jobs.local]);
  const withPd = (j: BaeJob | null): BaeJob | null => { if (!j) return null; const d = jobs.details[j.id]; return d && (d.updatedAt >= j.updatedAt || !j.pd) ? { ...j, pd: d.pd, stampBy: d.stampBy, stampNote: d.stampNote } : j; };
  const picked: BaeJob | null = rows.find((r) => r.id === (selId ?? '')) ?? null;
  const showActive = !filePic && !!active && (!selId || selId === active.id);
  // 다 그린 그림에서 고치기를 연 길 (단추 · 그림을 눌러서), 그림마다 찍어 둔 것, 보통 걸리는 시간과 돈
  const [fix, setFix] = useState<{ id: string; by: 'button' | 'picture' } | null>(null);
  const books = useBaeMarks((s) => s.books);
  const reviews = useBaeReviews();   // 적던 검수
  const usual = useBenchUsual(rows, rate);
  // 작게 접었거나 다른 그림을 보는 동안 끝난 작업은, 한 번 볼 때까지 위에 한 줄로 알린다
  const folded = showActive && !make.makingBig;
  const nowKey = active ? `${active.id}:${active.phase}` : '';
  const [seen, setSeen] = useState('');
  useEffect(() => { if (showActive && !folded) setSeen(nowKey); }, [showActive, folded, nowKey]);
  const benchRecord = withPd(filePic || showActive ? null : picked ?? (active ? null : rows[0] ?? null));
  const localBench = useLocalResult(benchRecord?.id ?? null, benchRecord?.updatedAt ?? null);
  const awayBench = useAway(benchRecord?.id);
  useInsetOnOpen(benchRecord, localBench, currentUser?.id);
  const recordPicked = withPd(rows.find((r) => r.id === recSel) ?? null);
  // 한 건의 PD 글: 처음 열 때와 그 줄이 바뀌었을 때만 받는다 (결과 판만 바꾼 줄도 PD 글은 그대로 보여 준다)
  useEffect(() => { if (benchRecord) void jobs.loadDetail(benchRecord.id, benchRecord.updatedAt); }, [benchRecord?.id, benchRecord?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  // 작업대에서 보는 내 기록의 주문서 고치기 (2026-11-23). 어느 그림의 재료인지 적히지 않은 예전 초안이면, 이 기록의 것인지 한 번 견준다
  const recEditable = !!benchRecord && !!currentUser && benchRecord.userId === currentUser.id && !baeRecordEditBlock(benchRecord);
  useEffect(() => { if (recEditable && benchRecord) void baeAdoptDraft(benchRecord).catch(() => undefined); }, [recEditable, benchRecord?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (recordPicked) void jobs.loadDetail(recordPicked.id, recordPicked.updatedAt); }, [recordPicked?.id, recordPicked?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const localRec = useLocalResult(recordPicked?.id ?? null, recordPicked?.updatedAt ?? null);
  useInsetOnOpen(recordPicked, localRec, currentUser?.id); const awayRec = useAway(recordPicked?.id);
  // 팀 기록 한 건: 목록에서 빠져도(예: '도장 없음'에서 도장을 찍음) 연 채로 둔다
  const teamBase: BaeJob | null = recScope === 'team' && teamSel ? (team.rows.find((r) => r.id === teamSel) ?? team.details[teamSel] ?? null) : null;
  const teamDetail = teamBase ? team.details[teamBase.id] : undefined;
  const teamPicked: BaeJob | null = teamBase
    ? (teamDetail && teamDetail.updatedAt >= teamBase.updatedAt ? teamDetail : { ...teamBase, pd: teamBase.pd ?? teamDetail?.pd, stampBy: teamBase.stampBy ?? teamDetail?.stampBy, stampNote: teamBase.stampNote ?? teamDetail?.stampNote })
    : null;
  const localTeam = useLocalResult(teamPicked && teamPicked.userId === currentUser?.id ? teamPicked.id : null, teamPicked?.updatedAt ?? null);
  useInsetOnOpen(teamPicked, localTeam, currentUser?.id); const awayTeam = useAway(teamPicked?.id);
  useEffect(() => { if (teamPicked) { void useBaeTeam.getState().loadDetail(teamPicked.id, teamPicked.updatedAt); void useBaeTeam.getState().loadHistory(teamPicked.id); } }, [teamPicked?.id, teamPicked?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (recordPicked) void useBaeTeam.getState().loadHistory(recordPicked.id); }, [recordPicked?.id, recordPicked?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  // 검수자에서 빠지면 곧바로 팀 기록을 닫는다 ('members' 신호 → 권리 다시 읽기)
  useEffect(() => { if (!access.canReview) { setRecScope('mine'); setTeamSel(null); useBaeTeam.getState().reset(); } }, [access.canReview]);
  // 내 기록을 보면 새 도장(좋아요 · 다시)을 본 것으로 적는다 — 景 숫자가 사라지고, 줄의 '새 도장' 표시는 이 화면을 떠날 때까지 남는다
  useEffect(() => { if (tab === 'records' && recScope === 'mine' && access.canUse && stampCount > 0) void useBaeStamps.getState().markSeen(); }, [tab, recScope, access.canUse, stampCount]);
  useEffect(() => () => useBaeStamps.getState().clearFresh(), []);
  useEffect(() => {
    if (!jump || loading || !currentUser || !access.canUse) return;
    const req = useBaeJobJumpStore.getState().consume(jump.seq);
    if (!req) return;
    const me = currentUser.id;
    setTab('records');
    setFocusComment({ jobId: req.jobId, commentId: req.commentId });
    const openMine = () => { setRecScope('mine'); setTeamSel(null); setRecAt(req.jobId); setRecSel(req.jobId); };
    if (rows.some((r) => r.id === req.jobId && r.userId === me)) { openMine(); return; }
    void baeGw().jobGet(req.jobId).then((j) => {
      if (useAuthStore.getState().currentUser?.id !== me) return;
      if (j.userId === me) { openMine(); return; }
      if (useBaeStore.getState().access.canReview) {
        useBaeTeam.getState().put(j);
        setRecScope('team'); setRecSel(null); setTeamSel(j.id); setTeamAt(j.id);
        return;
      }
      setFocusComment(null);
      toast.error('이 기록은 만든 사람과 검수자만 볼 수 있어요');
    }).catch((e) => {
      setFocusComment(null);
      toast.error(`이 기록을 열 수 없어요: ${e instanceof Error ? e.message : String(e)}`);
    });
  }, [jump, loading, currentUser?.id, access.canUse]); // eslint-disable-line react-hooks/exhaustive-deps
  /** 한 건 보기의 코멘트 칸(9단계). 서버에 있는 기록만 — 이 PC 에서 방금 만들어 아직 안 올라간 작업은 서버가 모르니 칸을 그리지 않는다. */
  const commentsFor = (j: BaeJob, onServer: boolean) => (onServer
    ? { jobId: j.id, jobName: baeRecordTitle(j), focusCommentId: focusComment?.jobId === j.id ? focusComment.commentId : null }
    : null);
  const doStamp = async (j: BaeJob, s: BaeStamp | null, note: string) => {
    if (!currentUser) return;
    const before = { stamp: j.stamp, note: j.stampNote ?? null, by: j.stampBy ?? null };
    try {
      const saved = await useBaeTeam.getState().stamp(j, s, s === null ? null : note.trim() || null, currentUser.id);
      if (saved.userId === currentUser.id) useBaeJobs.getState().putLocal(saved);
      toast.success(s === null ? '도장을 뺐어요' : `${BAE_STAMP_LABEL[s]} 도장을 찍었어요`);
      // 9단계: 좋아요 · 다시는 만든 사람에게 슬랙으로도(종 알림은 서버가 도장 → 코멘트 한 줄로 만든다). 같은 도장을 다시 누른 것은 보내지 않는다.
      const changed = before.stamp !== s || before.note !== (saved.stampNote ?? null) || before.by !== currentUser.id;
      if ((s === 'good' || s === 'again') && changed) {
        void notifyBaeStampSlack({ job: { id: saved.id, userId: saved.userId, name: baeRecordTitle(saved) }, stamp: s, note: saved.stampNote ?? null, me: currentUser, users })
          .then((r) => { if (r && r.failed > 0) toast.error('만든 사람에게 슬랙으로 알리지 못했어요'); })
          .catch(() => undefined);
      }
    } catch (e) { toast.error(`도장을 찍지 못했어요: ${e instanceof Error ? e.message : String(e)}`); }
  };
  const stampFor = (j: BaeJob) => stampPanelView(j, team.history[j.id], {
    nameOf, fresh: marked.has(j.id) && j.userId === currentUser?.id, canStamp: access.canReview, saving: !!team.stamping[j.id],
    onStamp: (s, note) => { void doStamp(j, s, note); },
  });
  const scopeSeg = access.canReview ? (
    <div className="bae-seg bae-scope" role="group" aria-label="누구의 기록">
      <button type="button" className="bae-btn bae-btn-s" aria-pressed={recScope === 'mine'} onClick={() => { setRecScope('mine'); setTeamSel(null); }}>내 기록</button>
      <button type="button" className="bae-btn bae-btn-s" aria-pressed={recScope === 'team'} onClick={() => { setRecScope('team'); setRecSel(null); }}>팀 기록</button>
    </div>
  ) : undefined;

  const tabs: Array<{ id: BaeTab; label: string; show: boolean }> = [
    { id: 'bench', label: '작업대', show: true },
    { id: 'records', label: '기록', show: true },
    { id: 'costs', label: '비용', show: access.canReview },
    { id: 'settings', label: '설정', show: true },
  ];
  const activeTab = tabs.find((t) => t.id === tab && t.show)?.id ?? 'bench';
  const onStart = (kind: BaeStartKind) => {
    if (kind === 'new') { setSelId(null); make.openMaterial('new'); }
    else if (kind === 'same') void pickSame(() => setSelId(null), bench?.id);
    else void pickImport().then(setImported);   // 먼저 그림을 고르고, 고르면 무엇을 할지 묻는 창 (14d 8장 6번)
  };
  // 그림 파일을 끌고 오거나(Ctrl+V 로 붙여 넣으면) 작업판이 '놓는 자리' 여섯 칸으로 (14b 10-2). 창이 떠 있으면 그 창이 받는다.
  const benchFree = tab === 'bench' && !make.win && !imported && !inkOn && !picking;
  useEffect(() => {
    if (!benchFree || !access.canUse) { setDrop(null); return; }
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const onEnter = (e: DragEvent) => { if (hasFiles(e)) { e.preventDefault(); setDrop((d) => d ?? { mode: 'drag', file: null }); } };
    const onOver = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const onLeave = (e: DragEvent) => { if (!e.relatedTarget && (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight)) setDrop((d) => (d?.mode === 'drag' ? null : d)); };
    const onDrop = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); setDrop((d) => (d?.mode === 'drag' ? null : d)); };
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null; if (t && (t.closest('input, textarea, [contenteditable="true"]'))) return;
      const f = imageOf(Array.from(e.clipboardData?.files ?? [])); if (!f) return;
      e.preventDefault(); setDrop({ mode: 'paste', file: f });
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrop(null); };
    window.addEventListener('dragenter', onEnter); window.addEventListener('dragover', onOver); window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop); window.addEventListener('paste', onPaste); window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('dragenter', onEnter); window.removeEventListener('dragover', onOver); window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop); window.removeEventListener('paste', onPaste); window.removeEventListener('keydown', onKey);
    };
  }, [benchFree, access.canUse]);
  const onZone = (zone: BaeDropZone, dropped: File | null) => {
    const file = dropped ?? drop?.file ?? null; setDrop(null);
    if (!file) { toast('그림 파일만 놓을 수 있어요'); return; }
    if (zone === 'rough') { setSelId(null); make.openMaterial('new'); void baeBoard().loadFile(file); }
    else if (zone === 'base') { setSelId(null); void make.openSame([file]); }
    else if (zone === 'denoise') void tools.openDenoise({ blob: file, label: file.name });
    else if (zone === 'upscale') void upscale.open({ blob: file, label: file.name });
    else if (zone === 'layers') void useBaeAngle.getState().openLayersFile(file);
    else void useBaeAngle.getState().openAngleFile(file);
  };
  /** 불러온 그림을 작업판에 올려 고친다 */
  const fixFile = (file: File) => {
    void fixTargetOfFile(file).then((t) => { setSelId(null); fixer.openFile(t); toTop(); }).catch(() => toast.error('이 파일은 그림으로 열 수 없어요. 다른 파일을 골라 주세요.'));
  };
  const dropView: BaeDropView | null = drop && benchFree ? { mode: drop.mode, onZone, onCancel: () => setDrop(null) } : null;
  // 결과 도구 (다듬기 · 기준 배경으로 새 컷): 지금 작업이거나 기록 한 건
  const targetOf = (j: BaeJob | null): BaeToolTarget | null => (j ? { jobId: j.id, variant: baeJobVariant(j), hasLock: baeJobHasLock(j) } : null);
  const noiseFor = (t: BaeToolTarget | null, local: string | null, j: BaeJob | null, title: string) => {
    if (!t) return;
    if (local || !j) { void tools.toggleNoise(t); return; }
    // 다른 PC 에서 만든 그림: 미리보기로 노이즈 제거 창을 연다 (새 도구 작업)
    const src = j.images.result; if (!src) { toast('이 그림의 원본도 미리보기도 없어요'); return; }
    void blobOf(src).then((b) => tools.openDenoise({ blob: b, label: title, parentJobId: j.id })).catch((e) => toast.error(e instanceof Error ? e.message : String(e)));
  };
  /** 4K로 키우는 중이면 그 창을 다시 띄운다 (같은 기록이면 알림 없이). 띄웠으면 true. */
  const upscaleBusyShown = (jobId: string | null) => {
    const s = useBaeUpscale.getState(); if (!s.quiet && !baeUpRunning(s.up?.phase)) return false;
    if (!s.quiet) s.show();   // 이어서 하는 4K 는 창 없이 돈다
    if (!jobId || baeUpParent(s) !== jobId) toast('지금 키우는 그림이 끝나면 다른 그림을 키울 수 있어요'); else if (s.quiet) toast('이 그림을 4K로 키우는 중이에요. 끝나면 기록에 남아요');
    return true;
  };
  /** 결과 도구의 4K로 키우기: 이 PC 원본(없으면 서버 미리보기)으로 4K 창 (14d 2장 '결과 크게 보기의 4K로 키우기'). */
  const upscaleFrom = (src: string | Blob | null, a: { jobId: string; label: string; ratio: string | null; fromPreview: boolean }) => {
    if (upscaleBusyShown(a.jobId)) return;
    if (!src) { toast('이 그림의 원본도 미리보기도 없어요'); return; }
    void blobOf(src).then((b) => upscale.open({ blob: b, label: a.label, parentJobId: a.jobId, ratio: a.ratio, fromPreview: a.fromPreview }))
      .catch((e) => toast.error(e instanceof Error ? e.message : String(e)));
  };
  const upscaleRecord = (j: BaeJob, local: string | Blob | null, title: string) => {
    const desc = (j.summary.request ?? '').replace(/[{｛][^}｝]*[}｝]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
    upscaleFrom(local ?? j.images.result ?? null, { jobId: j.id, label: title || j.name || desc || j.summary.source || KIND_LABEL[j.kind] || '그림', ratio: j.summary.ratio ?? null, fromPreview: !local });
  };
  /** 한 건 보기의 숫자에 '뒤에 한 일: 4K' 를 붙인다 (이 기록에서 나온 4K 기록이 있으면). */
  const withUpscaleFact = <T extends { facts: { k: string; v: string }[] }>(p: T, j: BaeJob): T => {
    const f = upscaleChildFact(j, rows); return f ? { ...p, facts: [...p.facts, f] } : p;
  };
  /** 이 그림을 기준 배경으로 새 컷. jobId = 그 그림의 기록 (새 컷이 어느 그림에서 나왔는지 적는다). src 가 함수면 그때 읽는다 */
  const useBaseFrom = (src: string | null | (() => Promise<Blob>), jobId: string | null, name = '') => {
    if (!src) { toast('기준 배경으로 쓸 그림이 없어요'); return; }
    void (typeof src === 'function' ? src() : blobOf(src)).then((blob) => { setSelId(null); return make.openSame([{ jobId, name, blob, w: 0, h: 0, preview: false }]); })
      .catch(() => toast.error('이 그림을 불러오지 못했어요. 인터넷이 되는지 보고 다시 눌러 주세요.'));
  };
  // ── 이어서 만들기: 다른 각도로 (7단계) · 레이어로 나누기 (5단계) ──
  const angleOpen = (p: Promise<AngleTarget | null>) => {
    void p.then((t) => { if (t) useBaeAngle.getState().openAngle(t); else toast('이 그림의 원본도 미리보기도 없어요'); })
      .catch((e) => toast.error(e instanceof Error ? e.message : String(e)));
  };
  const angleRecord = (j: BaeJob, title: string) => angleOpen(baeAngleRecordTarget(j, title || baeRecordTitle(j)));
  const layersRecord = (j: BaeJob, title: string) => { void baeLayersFromRecord(j, title || baeRecordTitle(j)); };
  /** 지금 작업의 결과: 기록 줄이 이미 왔으면 그것으로 (다른 각도 기록 · 영어 주문서가 같이 간다), 아니면 이 화면의 그림으로. */
  const angleActive = (title: string) => {
    const a = useBaeMake.getState().job; if (!a?.result) return;
    const rec = rows.find((r) => r.id === a.id && r.status === 'done');
    if (rec) { angleRecord(rec, title); return; }
    angleOpen(baeAngleActiveTarget({ jobId: a.id, url: a.result.url, name: title || '지금 그림', variant: a.result.variant, place: a.kind === 'angle' ? null : make.place, prompt: a.promptText || null }));
  };
  const layersActive = (title: string) => {
    const a = useBaeMake.getState().job; if (!a?.result) return;
    void baeLayersFromActive({ jobId: a.id, url: a.result.url, label: title || '지금 그림', notes: a.kind === 'angle' ? '' : make.request });
  };
  /** 레이어 작업의 PSD 가 있는 폴더 (이 PC). 메인은 이번에 앱을 켠 뒤 나눈 작업만 안다. */
  const showPsd = async (jobId: string) => {
    const gw = window.baeLayersAPI;
    if (!gw) { toast.message('테스트 모드에서는 폴더를 열지 않아요.'); return; }
    const ok = await gw.showPsd(jobId).catch(() => false);
    if (!ok) toast('PSD 폴더를 열지 못했어요. 이 PC에서 이번에 앱을 켠 뒤 나눈 그림만 열 수 있어요.');
  };
  const psdFor = (j: BaeJob) => (j.kind === 'layers' && j.status === 'done' && j.result.layers && j.userId === currentUser?.id ? () => { void showPsd(j.id); } : undefined);
  /** 각도 작업이 실패했거나 각도를 다시 맞출 때: 마지막에 연 그림으로 각도 창 */
  const reopenAngle = () => { if (!useBaeAngle.getState().reopenAngle()) toast('다시 열 그림이 없어요. 결과나 그림 파일로 다른 각도로를 열어 주세요.'); };

  // 지금 작업이 아직 목록에 없으면 함께 놓는다 (기준이 된 그림 곁에). 초마다 바뀌는 것은 그 줄 하나뿐이다
  const ghost = active && !rows.some((r) => r.id === active.id) && (working || active.phase === 'ordered') ? active : null;
  const ghostJob = useMemo(() => ghost && activeRecord(ghost), [ghost?.id, ghost?.parentJobId, ghost?.summary]); // eslint-disable-line react-hooks/exhaustive-deps
  const rowViews = useMemo(() => rows.map((j) => ({ ...recordRow(j, rate, null), fresh: marked.has(j.id) })), [rows, rate, marked]);
  const liveRow = ghost && activeRow(ghost, rate, working ? sec : null); const liveKey = liveRow && JSON.stringify(liveRow);
  const allRows = useMemo(() => (liveRow ? [liveRow, ...rowViews] : rowViews), [liveKey, rowViews]); // eslint-disable-line react-hooks/exhaustive-deps
  const graph = useMemo(() => recGraph(ghostJob ? [ghostJob, ...rows] : rows, (j) => (j === ghostJob ? '지금 그리는 그림' : baeRecordTitle(j))), [rows, ghostJob]);
  const recJob = (id: string) => (ghostJob?.id === id ? ghostJob : rows.find((r) => r.id === id));
  const onRename = async (id: string, name: string) => {
    const j = rows.find((r) => r.id === id); if (!j) return;
    useBaeJobs.getState().putLocal({ ...j, name: name.trim() || null, updatedAt: new Date().toISOString() });
    try { await baeGw().jobPatch(id, j.status, { name }); } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
  };
  const bigger = (src: string, title: string) => zoom.open({ src, alt: title, title });
  const log = (own: Pick<BaeRecordListProps, 'picked' | 'pickLabel' | 'onPick'> & Partial<BaeRecordListProps>): BaeRecordListProps => ({
    rows: allRows, graph, query, onQuery: setQuery, onRename: (id, n) => { void onRename(id, n); }, onRough: (src) => bigger(src, '러프'),
    loading: jobs.loading && !jobs.loaded, error: jobs.error, onRetry: () => { void jobs.load(true); }, emptyText: '위의 새 배경 만들기로 시작하면 여기에 쌓여요.',
    more: baeJobsMore(jobs) ? { onMore: () => { void jobs.loadMore(); }, loading: jobs.loadingMore, label: '더 오래된 그림 불러오기' } : null, recent: jobs.total > jobs.rows.length, ...own,
  });
  /** 기록 한 건을 파일로: 원래 크기 그대로, 또는 다른 모양으로 */
  const savesFor = (j: BaeJob): Pick<BaeJobViewProps, 'saves' | 'onSave' | 'onSaveAs'> => {
    if (!hasPng(j)) return {}; const t = saveOfRecord(j, rows);
    return { saves: t.saves, onSave: () => { void savePng(t.id, t.title); }, onSaveAs: (kind) => { void saveShape(kind, t); } };
  };
  /** 팀 기록 한 건 (검수자): 도장 칸이 오른쪽에. 다른 사람의 원본은 이 PC 에 없어서 PNG 저장 · 다듬기는 내 작업일 때만. */
  const teamJobView = (j: BaeJob) => {
    const mine = j.userId === currentUser?.id;
    const p = jobViewProps(j, rate, mine ? localTeam : null, {
      backLabel: '팀 기록으로', onBack: () => { setTeamSel(null); setFocusComment(null); }, away: !mine || awayTeam,
      ...(mine ? savesFor(j) : {}), review: null,
      onNoise: mine ? () => noiseFor(targetOf(j), localTeam, j, j.name ?? '') : undefined,
      onLock: mine ? () => { const t = targetOf(j); if (t) void tools.toggleLock(t); } : undefined,
      onUpscale: mine ? () => upscaleRecord(j, localTeam, j.name ?? '') : undefined,
      onUseBase: () => useBaseFrom((mine ? localTeam : null) ?? j.images.result ?? null, j.id, baeRecordTitle(j)),
      onLayers: mine ? () => layersRecord(j, j.name ?? '') : undefined,
      onAngle: mine ? () => angleRecord(j, j.name ?? '') : undefined,
      onShowPsd: psdFor(j),
    }, tools.busy[j.id], upParent === j.id);
    return { ...withUpscaleFact(p, j), result: p.result && !mine ? { ...p.result, tools: null } : p.result, stamp: stampFor(j), comments: commentsFor(j, true) };
  };

  if (error) {
    return (
      <div className="bae-root bae-page">
        <div className="bae-msg" role="alert">
          <p className="bae-msg-title">BAE경을 불러오지 못했어요</p>
          <p className="bae-msg-text">{error}</p>
          <button type="button" className="bae-btn bae-btn-s" onClick={() => void useBaeStore.getState().refresh()}>다시 시도</button>
        </div>
      </div>
    );
  }
  if (!loading && !access.canUse) {
    return (
      <div className="bae-root bae-page">
        <div className="bae-msg">
          <p className="bae-msg-title">BAE경을 쓸 권한이 없어요</p>
          <p className="bae-msg-text">관리자에게 'BAE경 사용자'로 지정해 달라고 요청해 주세요.</p>
        </div>
      </div>
    );
  }

  const activeRec = active ? rows.find((r) => r.id === active.id && r.status === 'done') : undefined;
  const mine = !!benchRecord && benchRecord.userId === currentUser?.id;
  const bench = filePic ? fileBench(filePic, { rate, usual, rows }) : showActive && active
    ? activeBench({ rate, usual, seconds: sec, rows, toolBusy: tools.busy[active.id], upBusy: upParent === active.id, fix: fix?.id === active.id ? fix.by : null })
    : benchRecord ? recordBench(benchRecord, rate, localBench, { mine, usual, rows, away: awayBench, toolBusy: tools.busy[benchRecord.id], upBusy: upParent === benchRecord.id,
      edit: recEditable ? { onStarted: () => setSelId(null), usual } : undefined }) : null;
  const reviewing = bench?.stage === 'reviewing';
  const activeTarget: BaeToolTarget | null = showActive && active?.result ? { jobId: active.id, variant: active.result.variant, hasLock: active.result.hasLock } : null;
  const reviewed = showActive ? activeRec : mine ? benchRecord : null;
  const now: BaeNowView | null = active && (!showActive || folded) && (working || active.phase === 'ordered' || seen !== nowKey)
    ? { text: nowText(active), sec: working ? `${sec}초째` : '', busy: working, onBack: () => { setSelId(null); make.unfold(); }, onStop: working ? () => { void make.stop(); } : undefined }
    : fileWaits() ? { text: '불러온 그림에 적어 둔 것이 있어요', sec: '', busy: false, onBack: () => { fixer.lookFile(true); toTop(); } } : null;
  const big = bench && upscaleChild(bench.id, rows);
  /** 작업판에 보이는, 고칠 그림 */
  const rec = showActive ? null : benchRecord; const toFix = (): BaeFixTarget | null => filePic ?? (rec ? fixTargetOfRecord(rec, localBench) : active?.result ? fixTargetOfActive(active) : null);
  /** 그려서 알려 주기. 이미 그렸으면 이어 그린다 */
  const ink = () => {
    const t = toFix(); if (!t) return; const has = marksOf(books, t.key);
    if (has.length >= BAE_MARK.MAX && !has.some((m) => m.kind === 'ink')) toast(`한 번에 ${BAE_MARK.MAX}곳까지 찍을 수 있어요`); else setInkOn(t);
  };
  /** 찍고 적은 것으로 고쳐 그리기 (단추 한 번) */
  const mend = () => {
    const t = toFix(); if (!t) return;
    // 지금 작업으로 돌아갔다가 넘어오는 것이 비치지 않게 먼저 그린다
    const back = () => { if (!filePic) { if (rec) setSelId((now) => now ?? rec.id); } else if (!selNow.current) fixer.lookFile(true); };
    void fixer.go(t, { onStarted: () => setSelId(null), onBack: () => flushSync(back) });
  };
  /** 바로 고칠 수 없는 그림에서 고칠 수 있는 그림으로. 4K 그림에서 왔으면 이번 한 번만, 고친 뒤 다시 키운다 */
  const passGate = () => {
    const g = bench?.gate; if (!g) return;
    if (g.again) useBaeAfter.getState().askAgain(g.id);
    pickRecord(g.id); if (g.id === active?.id) setFix({ id: g.id, by: 'button' });
  };
  /** 주문서에서 멈춘 고치기를 접고 고치던 그림으로 */
  const rewind = () => { const id = make.rewindFix(); if (id && id !== useBaeMake.getState().job?.id) setSelId(id); };
  const pickRecord = (id: string) => {
    if (id === active?.id) { setSelId(null); make.unfold(); } else setSelId(id);
    toTop();
  };

  // ── 그 자리에서 검수하기 (만든 사람만, 다 그린 그림에서) ──
  const openReview = (j: BaeJob) => reviews.open(j.id, readReview(j.selfReview));
  const reviewOn = (j: BaeJob): BaeReviewActions => ({
    onOpen: () => openReview(j),
    onEdit: (p) => reviews.put(j.id, p),
    onSave: () => { const d = reviews.drafts[j.id]; if (d && (!isBlankReview(d) || bench?.review?.saved)) void keepReview(j.id, (showActive ? active?.result?.url : localBench) ?? j.images.result ?? null); },
    onStop: () => {
      const d = reviews.drafts[j.id]; reviews.drop(j.id);
      if (d && reviewTouched(j.selfReview, d)) toast('적던 검수를 비웠어요', { action: { label: '되돌리기', onClick: () => useBaeReviews.getState().open(j.id, d) } });
    },
    // 바로 고칠 수 있는 그림에서만. 고칠 곳에 이미 찍은 것 뒤에 붙이고, 적던 검수는 그대로 둔다
    onFix: bench?.mend ? () => {
      const { marks, left } = reviewFixes(marksOf(books, j.id), reviews.drafts[j.id]?.marks ?? []);
      useBaeMarks.getState().put(j.id, { marks }); reviews.close(j.id); if (j.id === active?.id) setFix({ id: j.id, by: 'button' });
      if (left) toast(`고칠 곳은 한 번에 ${BAE_MARK.MAX}곳까지라 ${left}곳은 옮기지 못했어요`);
    } : undefined,
  });

  /** 기록에서 고른 그림으로 시작하는 다음 일 (오른쪽 칸) */
  const recAct: RecordSideProps['onAct'] = (act, j) => {
    const way = recWay(act, j, { active: active?.id ?? null, me: currentUser?.id ?? null, listed: (id) => rows.some((r) => r.id === id) });
    if (way.to === 'bench') { if (way.add) useBaeJobs.getState().putLocal(j); setTab('bench'); pickRecord(j.id); if (way.fix && j.id === active?.id) setFix({ id: j.id, by: 'button' }); }
    else if (way.to === 'open') openRec(j.id);
    else if (way.to === 'angle') angleRecord(j, baeRecordTitle(j));
    else if (way.to === 'same') useBaseFrom(() => readPicture(j.id).then((p) => p.blob), j.id, baeRecordTitle(j));
    else if (way.to === 'setBase') void askBase(j.id);
    else if (recScope === 'team') showKin(j.id, recGraph(team.rows, baeRecordTitle).family.get(j.id) ?? j.id, 'team');
    else showKin(j.id, graph.family.get(j.id) ?? j.id, 'mine');
  };

  /** 불러온 그림 손보기: 내 그림이면 작업판에 올리고 그 기록에서 잇는다 (고친 그림 · 다른 각도가 그 그림에서 나온 것으로 남는다). 파일이면 새 그림처럼 */
  const onImport = (t: ImportTool, p: PickedPicture) => {
    const j = p.jobId ? rows.find((r) => r.id === p.jobId) : null;
    if (!j) { const file = fileOfPick(p); if (t === 'fix') fixFile(file); else onZone(t, file); return; }
    pickRecord(j.id); const title = baeRecordTitle(j);
    if (t === 'fix') { if (j.id === active?.id) setFix({ id: j.id, by: 'button' }); }
    else if (t === 'upscale') upscaleRecord(j, p.preview ? null : p.blob, title);
    else if (t === 'layers') layersRecord(j, title);
    else if (t === 'angle') angleRecord(j, title);
    else if (baeJobVariant(j).noise) toast('노이즈를 이미 지운 그림이에요');
    else if (p.preview) void tools.openDenoise({ blob: p.blob, label: title, parentJobId: j.id });
    else void tools.toggleNoise(targetOf(j)!);
  };

  const recReview = recordPicked && myReview(recordPicked, recordPicked.userId === currentUser?.id).review;
  return (
    <div className="bae-root bae-page" data-bae-tab={activeTab}>
      <nav className="bae-tabs" aria-label="BAE경 안의 화면">
        <div className="bae-tablist">
          {tabs.filter((t) => t.show).map((t) => (
            <button key={t.id} type="button" className="bae-tab" aria-current={activeTab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>
        <div className="bae-usage">
          <dl className="bae-month"><dt>이번 달 내 사용</dt><dd className="bae-num">{usage?.images ?? 0}장</dd><dd className="bae-num">{wonOf(usage?.usd ?? 0, rate)}</dd></dl>
          <button type="button" className={`bae-btn bae-btn-ghost bae-btn-s bae-pc${keyStatus?.hasKey ? '' : ' is-not-ready'}`} onClick={() => setTab('settings')}>
            {keyStatus?.hasKey ? <MonitorCheck size={16} aria-hidden="true" /> : <AlertTriangle size={16} aria-hidden="true" />}
            {keyStatus?.hasKey ? '이 PC 준비됨' : '키가 아직 없어요'}
          </button>
        </div>
      </nav>
      {activeTab === 'bench' && (
        <Workbench
          onStart={onStart}
          bench={bench}
          loading={jobs.loading && !jobs.loaded}
          now={now}
          folded={folded}
          book={reviewing ? { marks: reviews.drafts[bench.id]?.marks ?? [], whole: '' } : { marks: marksOf(books, bench?.id), whole: (bench && books[bench.id]?.whole) || '', ink: bench ? books[bench.id]?.ink : undefined }}
          drop={dropView}
          actions={{
            onEditMat: () => { if (active?.kind === 'angle') reopenAngle(); else make.openMaterial(); },
            onOpenStyle: () => make.openStyle(),
            onFold: showActive && working ? make.fold : undefined,
            onStop: showActive && working ? () => { void make.stop(); } : undefined,
            onRetry: () => { if (showActive && active?.kind === 'angle') reopenAngle(); else if (showActive && active?.phase === 'order-failed') void make.submitOrder(); else make.openMaterial(); },
            onFix: () => { if (active) setFix({ id: active.id, by: 'button' }); },
            onBook: (next, added) => {
              if (!bench) return;
              if (reviewing) { if (next.marks) reviews.put(bench.id, { marks: next.marks }); return; }
              bookMarks(bench.id, next);
              if (added && bench.stage === 'done') setFix({ id: bench.id, by: 'picture' });
            },
            onMend: mend,
            onInk: ink,
            onRewind: rewind,
            onSave: !showActive && benchRecord && !hasPng(benchRecord) ? undefined : () => { if (bench) void savePng(bench.id, bench.title); },
            onSaveAs: (kind) => { if (bench?.saves) void saveShape(kind, { id: bench.id, title: bench.title, saves: bench.saves, src: showActive ? null : benchRecord?.images.result ?? null }); },
            // 크게 보기: 작업판 그대로 두고 확대 보기 (휠 · 끌기 · 작은 지도 · 원본 크기)
            onZoom: (src) => { if (bench) zoom.open({ src, alt: bench.pic.alt, title: bench.title }); },
            review: reviewed ? reviewOn(reviewed) : undefined,
            onNoise: () => { if (activeTarget) void tools.toggleNoise(activeTarget); else noiseFor(targetOf(benchRecord), localBench, benchRecord, bench?.title ?? ''); },
            onLock: () => { const t = activeTarget ?? targetOf(benchRecord); if (t) void tools.toggleLock(t); },
            onUpscale: () => {
              if (showActive && active) upscaleFrom(active.result?.url ?? null, { jobId: active.id, label: bench?.title ?? '', ratio: make.ratio, fromPreview: false });
              else if (benchRecord) upscaleRecord(benchRecord, localBench, bench?.title ?? '');
            },
            onBig: big ? () => pickRecord(big.id) : undefined,
            onPick: pickRecord,
            onGate: passGate,
            onUseBase: () => (showActive ? useBaseFrom(active?.result?.url ?? null, active?.id ?? null, bench?.title) : useBaseFrom(localBench ?? benchRecord?.images.result ?? null, benchRecord?.id ?? null, bench?.title)),
            onLayers: () => { if (showActive) layersActive(bench?.title ?? ''); else if (benchRecord) layersRecord(benchRecord, bench?.title ?? ''); },
            onAngle: () => { if (showActive) angleActive(bench?.title ?? ''); else if (benchRecord) angleRecord(benchRecord, bench?.title ?? ''); },
          }}
          log={log({ picked: selId ?? active?.id ?? rows[0]?.id ?? null, pickLabel: '작업판에 올리기', onPick: pickRecord, quiet: true, onAll: () => setTab('records') })}
        />
      )}
      {activeTab === 'records' && recScope === 'team' && access.canReview && currentUser && (teamPicked
        ? <JobView {...teamJobView(teamPicked)} />
        : <TeamRecords scope={scopeSeg} rate={rate} actorId={currentUser.id} busy={working} picked={teamAt} onPick={setTeamAt} onOpen={openRec} onZoom={bigger} onAct={recAct} />)}
      {activeTab === 'records' && !(recScope === 'team' && access.canReview) && (recordPicked
        ? <JobView {...withUpscaleFact(jobViewProps(recordPicked, rate, localRec, {
          backLabel: '기록으로', onBack: () => { setRecSel(null); setFocusComment(null); }, away: awayRec, ...savesFor(recordPicked),
          review: recReview ? { v: recReview, onEdit: () => { setTab('bench'); pickRecord(recordPicked.id); openReview(recordPicked); } } : null,
          onNoise: () => noiseFor(targetOf(recordPicked), localRec, recordPicked, recordPicked.name ?? ''),
          onLock: () => { const t = targetOf(recordPicked); if (t) void tools.toggleLock(t); },
          onUpscale: () => upscaleRecord(recordPicked, localRec, recordPicked.name ?? ''),
          onUseBase: () => useBaseFrom(localRec ?? recordPicked.images.result ?? null, recordPicked.id, baeRecordTitle(recordPicked)),
          onLayers: () => layersRecord(recordPicked, recordPicked.name ?? ''),
          onAngle: () => angleRecord(recordPicked, recordPicked.name ?? ''),
          onShowPsd: psdFor(recordPicked),
        }, tools.busy[recordPicked.id], upParent === recordPicked.id), recordPicked)} stamp={stampFor(recordPicked)}
          comments={commentsFor(recordPicked, jobs.rows.some((r) => r.id === recordPicked.id) || !!jobs.details[recordPicked.id])} />
        : <RecordList
            {...log({ picked: recAt, pickLabel: '고르기', onPick: setRecAt })} title="내 기록" scope={scopeSeg} onOpen={(id) => { const j = recJob(id); if (j) recAct('open', j); }} onClear={() => setRecAt(null)}
            side={<RecordAside graph={graph} job={(recAt && recJob(recAt)) || null} jobOf={recJob} rowOf={(id) => allRows.find((r) => r.id === id)} mine busy={working} onPick={setRecAt} onClear={() => setRecAt(null)} onZoom={bigger} onAct={recAct} />}
          />)}
      {activeTab === 'costs' && access.canReview && <CostTab rate={rate} />}
      {activeTab === 'settings' && <BaeSettingsTab />}
      {imported ? <ImportPick pic={imported} onTool={(t) => { setImported(null); onImport(t, imported); }} onClose={() => setImported(null)} /> : null}
      <BaeMakeLayer />
      {inkOn ? <InkBoard pic={inkOn} start={books[inkOn.key]?.ink ?? null} onDone={(r) => { useBaeMarks.getState().putInk(inkOn.key, r); setInkOn(null); }} onClose={() => setInkOn(null)} /> : null}
      {zoom.viewer}
    </div>
  );
}
