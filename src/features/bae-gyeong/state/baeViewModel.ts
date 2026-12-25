/**
 * 상태(useBaeMake · useBaeJobs) → 화면 부품 props. 글자와 숫자는 여기서 HTML 과 같은 함수로 만든다 (부품은 보여 주기만).
 */
import {
  RATIOS, RATIO_ORDER, TIERS, PERSPECTIVES, TIMES_BUILTIN, PLACE_LABEL_KO, DIR_MARKER_KO,
  dirNotes, dirUnclosed, guideSummaryKo, sizeChoices, promptCountText, carryList,
} from '@/shared/bae/order';
import { BAE_LIBRARY_DEFAULT } from '@/shared/bae/library';
import { baeJobHasLock, baeJobVariant, baeNeedsInset, type BaeInsetShare, type BaeJob, type BaeJobSummary, type BaeLayersDone, type BaeVariant } from '@/shared/bae/jobs';
import type { BaeEditRecord } from '@/shared/bae/edit/marks';
import { BAE_STAMP_LABEL, type BaeStamp, type BaeStampEvent } from '@/shared/bae/review';
import { BAE_BASE_MAX, baeBaseFieldView, baeStyleForPlace, baePlaceMode } from '@/shared/bae/place';
import type { MaterialWindowProps } from '../make/ui';
import type { BaeOrderPaneView, BaeBenchView, BaeDrawOptsView, BaeFactView, BaeFixedView, BaeFixListView, BaeFixView, BaeGateView, BaeJobViewProps, BaeMaterialsView, BaePictureView, BaeRecordRowView, BaeResultToolsView, BaeReviewPaneView, BaeStampPanelView } from '../home/benchTypes';
import { benchStage, pictureAspect } from '../home/benchStage';
import type { BaeStyleEntryView } from '../make/ui';
import { BAE_STRIP_SRC, baeActiveLibrary, baeBoard, baeDraftFollows, baeLibSrc, baeBusyBlock, baeMisfit, baeOrderStale, baeRecordEditBlock, useBaeMake, type BaeActiveAngle, type BaeActiveJob } from './useBaeMake';
import { baeLockText, baeNoiseText, baeStyleRowForBases } from './baeBases';
import { baeLabelOf, baeTitleOf } from './drawRecord';
import { fixBrief, fixCarried, fixPlanOf, fixTargetOfActive, fixTargetOfRecord, useBaeFix, type BaeFixTarget } from './useBaeFix';
import { useBaeTools } from './useBaeTools';
import { useBaeAfter } from './useBaeAfter';
import { AWAY_NOTE, fixGate } from './fixGate';
import { screenWords } from './screenWords';
import { recordSaves } from '../make/exportPictures';
import type { ShapeOf } from '../make/saveShape';
import { NO_LOOKS, activeLooks, activeSaves, chainCards, recordLooks } from './lookViews';
import { matOwners } from './matSource';
import { matPaneView, roughShot, tintOf } from './matView';
import { BAE_UPSCALE_MODES, baeUpscaleButton, baeUpscaleEngineLabel, baeUpscalePlan } from '@/shared/bae/upscaleView';
import { BAE_IMAGE_QUALITIES, baeModelChoices, baeQualityLabel } from '@/shared/bae/imageChoice';
import type { TierId } from '@/shared/bae/order';
import { useBaeStore } from '../useBaeStore';
import { clockText, waitNow, waitWords, type WaitNow } from '../make/waitWords';
import { BAE_MEASURED, aboutText, baeUsual, bothCost, mendUsual, secText, wonText, type BaeUsual } from '../make/usual';
import { roughShown, stripCells } from '../make/strip';
import type { SheetItem } from '../make/sheet/sheetPlayer';
import type { BoardPerspLink } from '../make/board/boardWindow';
import { materialSentence } from '../pick/pickModel';
import { pickBases, pickRefs } from './pickFor';
import { placeAsk } from './placeName';
import { useBaeJobs, visibleBaeJobs } from './useBaeJobs';
import { reviewPane, useBaeReviews } from './useBaeReviews';

export const KIND_LABEL: Record<string, string> = { new: '새 배경', same: '같은 장소', edit: '고친 그림', angle: '다른 각도', layers: '레이어', import: '불러온 그림', upscale: '4K', denoise: '노이즈 제거' };
const pad = (n: number) => String(n).padStart(2, '0');
export function whenText(iso: string | null | undefined): string {
  const t = iso ? new Date(iso) : null; if (!t || Number.isNaN(t.getTime())) return '';
  return `${t.getMonth() + 1}월 ${t.getDate()}일 ${pad(t.getHours())}:${pad(t.getMinutes())}`;
}
export const tookText = (sec: number | null | undefined) => (sec == null ? '' : sec < 60 ? `${sec}초` : `${Math.floor(sec / 60)}분 ${sec % 60}초`);
export const wonOf = (usd: number | null | undefined, rate: number) => (usd == null ? '' : `${Math.round(usd * rate).toLocaleString('ko-KR')}원`);
const timeLabel = (id: string) => TIMES_BUILTIN.find((t) => t.id === id)?.label ?? id;
/** 레이어 작업 한 줄 ('PSD 레이어 12장 · 그림자 2'): 물건 레이어 + 빈 방 배경 한 장 (창의 'PSD로 저장했어요' 글과 같은 셈). */
export const baeLayersLine = (l: BaeLayersDone) => `PSD 레이어 ${l.count + 1}장${l.shadows ? ` · 그림자 ${l.shadows}` : ''}`;
type BaeAngleSummaryRecord = NonNullable<BaeJobSummary['angle']>;
/** 다른 각도로는 PD메모를 어떻게 했는지 (주문서는 메인이 카메라 문장으로 쓴다). */
function angleOrderText(memo: BaeAngleSummaryRecord['memo'] | BaeActiveAngle['memo'] | undefined): string {
  if (memo === 'reading') return 'PD가 메모를 읽고 그림 모델에게 할 말을 쓰는 중이에요.';
  if (memo === 'raw' || (memo && typeof memo === 'object' && memo.raw)) return 'PD를 부르지 못해서 메모 글을 그대로 넣어 그렸어요.';
  if (memo === 'done') return 'PD가 메모를 읽고 그림 모델에게 할 말을 썼어요.';
  if (memo && typeof memo === 'object') return `PD가 메모 ${memo.n}개를 읽고 그림 모델에게 할 말을 썼어요.`;
  return '메모 없이 카메라 문장과 입체 판 밑그림으로 그렸어요.';
}
const placeKo = (k: string | undefined) => (k === 'exterior' ? '실외' : k === 'interior' ? '실내' : k ?? '');
/** 다른 각도로의 재료: 입체 판 밑그림 · 원래 그림과 같은 공간 그림 · 카메라 줄. */
function angleMaterials(a: { rough: string | null; roughNotes?: string | null; refs: string[]; line: string; label: string; kind?: string; memoN?: number; unseen?: number | null; id: string }): BaeMaterialsView {
  const rough = a.roughNotes ?? a.rough;
  return {
    rough: rough ? { src: rough, alt: '입체 판 밑그림', name: a.roughNotes ? '입체 판 밑그림과 메모' : '입체 판 밑그림', sub: a.memoN ? `메모 ${a.memoN}개` : '' } : null,
    refs: a.refs.map((src, i) => ({ id: `${a.id}-a${i}`, src, alt: i === 0 ? '원래 그림' : '같은 공간 그림', note: i === 0 ? '원래 그림' : `같은 공간 그림 ${i}` })),
    refMax: 4, refsLabel: '원래 그림 · 같은 공간',
    bases: [], baseMax: BAE_BASE_MAX, sheet: null, stripSrc: BAE_STRIP_SRC, styleRow: '',
    descLabel: '카메라', desc: a.line,
    facts: [{ k: '각도', v: a.label }, a.kind ? { k: '장소', v: placeKo(a.kind) } : null, a.unseen != null ? { k: '새로 그릴 곳', v: `${Math.round(a.unseen * 100)}%` } : null].filter((x): x is BaeFactView => !!x),
  };
}
const perspLabel = (id: string) => PERSPECTIVES.find((p) => p.id === id)?.label ?? id;

/** 기준 배경이 있으면 스타일 예시는 보내지 않는다. */
const PLACE_STYLE = '보내지 않았어요. 기준 배경이 이 장소의 그림체 기준이에요.';
/** 그림체 기준 줄: 재료 창은 '기준 배경 2장이 기준이에요', 작업판의 좁은 칸은 '기준 배경 2장' (시안 그대로). */
function styleRow(mode: 'auto' | 'manual', picks: string[], bases = 0, short = false): string {
  if (bases) return short ? `기준 배경 ${bases}장` : baeStyleRowForBases(bases);
  return mode === 'manual' ? `스타일 띠, 예시 ${picks.length ? picks.join(' · ') : '고르는 중'}` : '스타일 띠, PD가 골라요';
}
/** 그림체 기준 창에 보일 안내 (기준 배경이 있으면 예시를 보내지 않는다 — HTML syncStyleForPlace). 없으면 null. */
export function stylePlaceHint(): string | null {
  const s = useBaeMake.getState(); const m = baePlaceMode(s.bases);
  return m ? screenWords(baeStyleForPlace(m, s.styleMode).hint) : null;
}
/**
 * 결과 다듬기 줄 (HTML syncNoiseBtn · syncLockRow · upSync 의 글). size = 4K 버튼을 둘 그림의 크기와 비율 (없으면 4K 버튼 없음),
 * upBusy = 이 그림을 4K로 키우는 중.
 */
type BaeToolBusy = { what: string; step: string };
export function toolsView(q: {
  variant: BaeVariant; hasLock: boolean; moved: number; noiseSec: number | null | undefined; note: string; busy?: BaeToolBusy; away: boolean;
  size?: { w: number; h: number; ratio: string | null } | null; upBusy?: boolean;
}): BaeResultToolsView {
  const nt = baeNoiseText(q.variant.noise, q.noiseSec);
  const lt = q.hasLock ? baeLockText(!q.variant.alt, q.moved) : null;
  return {
    noise: { on: q.variant.noise, ...nt, busy: q.busy?.what === 'noise' ? q.busy.step || '지우는 중' : '' },
    lock: lt ? { on: !q.variant.alt, ...lt, busy: q.busy?.what === 'lock' ? q.busy.step || '바꾸는 중' : '' } : null,
    note: q.note, away: q.away,
    upscale: q.size && q.size.w > 0 && q.size.h > 0 ? { ...baeUpscaleButton(baeUpscalePlan(q.size)), busy: q.upBusy ? '4K로 키우는 중' : '' } : null,
  };
}

/** 넣은 그림의 이름: 고른 그림이면 그 기록의 제목, 파일이면 파일 이름 */
function calledOf(x: { jobId?: string | null; name?: string }, other: string): string {
  const j = x.jobId ? visibleBaeJobs(useBaeJobs.getState()).find((r) => r.id === x.jobId) : null; const name = (j ? recordTitle(j) : x.name) || other;
  return name.length > 24 ? `${name.slice(0, 24)}…` : name;
}
/** '투시 가이드' 묶음에 건네는 것 (재료 창 · 그림판 창) */
export function perspLink(): BoardPerspLink {
  const s = useBaeMake.getState();
  return {
    value: s.persp, options: PERSPECTIVES.map((p) => ({ id: p.id, label: p.label })), hint: PERSPECTIVES.find((p) => p.id === s.persp)?.hint ?? '',
    onPick: s.setPersp, onUse: s.setGuideUse, useText: s.persp === 'auto' ? '' : guideSummaryKo(s.persp, s.guide),
  };
}
/** 재료 창 */
export function materialProps(a: { onAddRefs(files: File[]): void; isAdmin: boolean; usual: BaeUsual }): Omit<MaterialWindowProps, 'board'> {
  const s = useBaeMake.getState(); const g = s.guide;
  const prev = s.job?.order ?? null;
  const carry = prev && s.job?.inputs ? carryList(prev, s.job.inputs.rough.key) : [];
  const fv = baeBaseFieldView(s.bases, BAE_BASE_MAX); const link = perspLink();
  return {
    kind: s.kind === 'same' || s.bases.length ? 'same' : 'new',
    request: s.request, onRequest: s.setRequest,
    dirNotes: dirNotes(s.request), dirUnclosed: dirUnclosed(s.request),
    placeName: s.placeName, placeAsk: placeAsk(s.bases), onPlaceName: s.setPlaceName, place: s.place, onPlace: s.setPlace,
    time: s.time, times: TIMES_BUILTIN.map((t) => ({ id: t.id, label: t.label })), onTime: s.setTime,
    persp: link.value, persps: link.options, onPersp: link.onPick, perspHint: link.hint,
    guideUse: s.persp === 'auto' ? null : g.placed, onGuideUse: link.onUse, guideUseText: link.useText,
    refs: s.refs.map((r) => ({ id: String(r.id), src: r.src, note: r.note })), refMax: 4,
    onAddRefs: a.onAddRefs, onPickRefs: () => { void pickRefs(); }, onRefNote: (id, note) => s.setRefNote(Number(id), note), onRemoveRef: (id) => s.removeRef(Number(id)),
    onEditRef: (id) => s.openImgEdit('ref', Number(id)), onEditBase: (id) => s.openImgEdit('base', Number(id)),
    bases: s.bases.map((b) => ({ id: String(b.id), src: b.src, note: b.note, parts: b.parts.length })), baseMax: BAE_BASE_MAX,
    onAddBases: (files) => { void s.addBases(files); }, onPickBases: () => { void pickBases(); }, onBaseNote: (id, note) => s.setBaseNote(Number(id), note), onRemoveBase: (id) => s.removeBase(Number(id)),
    baseHint: fv.hint, partsButton: fv.partsButton, onOpenParts: () => s.openParts(0), lockOn: s.lockOn, onLockOn: s.setLockOn,
    sentence: materialSentence(s.bases.map((b, i) => calledOf(b, `기준 배경 ${i + 1}`)), s.refs.map((r, i) => calledOf(r, `참고 그림 ${i + 1}`))),
    stripSrc: BAE_STRIP_SRC, styleRow: styleRow(s.styleMode, s.manualPicks, s.bases.length), onOpenStyle: s.openStyle,
    carry: carry.length ? { count: carry.length, on: s.carryOn, text: carry.join('\n') } : null, onCarry: (on) => s.set('carryOn', on),
    foot: s.autoDraw ? `주문서가 오면 바로 그림까지 그려요. 둘을 더해 ${bothCostText(a.usual)}` : `주문서 한 번에 ${orderCost(a.usual)}이에요. 그림은 PD가 쓴 요약을 읽어 본 다음에 만들어요.`,
    message: s.message, submitting: s.submitting, onSubmit: () => { void s.submitOrder(); }, onClose: s.closeWin,
  };
}

/** 보낼 이미지 순서 (HTML renderPrepared 의 그림 줄): 러프 · 참고 그림 · 예시 · 기본 스타일 띠 */
function sendList(j: BaeActiveJob): { src: string; label: string }[] {
  const inp = j.inputs; if (!inp) return [];
  const out: { src: string; label: string }[] = [{ src: inp.rough.small, label: '1번 ' + inp.rough.label }];
  (inp.place?.items ?? []).forEach((it) => out.push({ src: it.small, label: `${out.length + 1}번 ${it.label}${it.note ? ` (${it.note})` : ''}` }));
  inp.refs.forEach((r) => out.push({ src: r.small, label: `${out.length + 1}번 참고 그림` }));
  for (const id of j.order?.picks ?? []) { const e = BAE_LIBRARY_DEFAULT.find((x) => x.id === id); if (e) out.push({ src: baeLibSrc(e.file ?? ''), label: `${out.length + 1}번 예시 ${id}` }); }
  out.push({ src: BAE_STRIP_SRC, label: '마지막 그림체 기준' });
  return out;
}

/** 스타일 예시 한 줄 ('그림체 예시: L2 아파트 집 안 (현관에서 본 거실) · 까닭'). */
function styleLine(picks: string[], reason: string): string {
  const names = picks.map((id) => { const e = BAE_LIBRARY_DEFAULT.find((x) => x.id === id); return e ? `${id} ${e.name}` : id; });
  return names.length ? `그림체 예시: ${names.join(' · ')}${reason ? ' · ' + reason : ''}` : reason;
}
/** 설정 책장의 그림 모델 (관리자가 정한 것). */
export function teamImageModel(): { model: string; label: string } {
  const v = useBaeStore.getState().row('models')?.value as { imageModel?: unknown; imageLabel?: unknown } | undefined;
  return { model: typeof v?.imageModel === 'string' && v.imageModel ? v.imageModel : 'gpt-image-2.5-sunburst', label: typeof v?.imageLabel === 'string' ? v.imageLabel : '' };
}
/** 드는 돈과 시간 (단추에 적는다). 같은 크기 · 품질 · 모델로 그린 기록이 셋 모이기 전에는 '보통 · 높음'에서 재 본 값에 견줘 말한다. */
function costText(won: string, time: string, u: BaeUsual): string {
  const { tier, quality } = useBaeMake.getState(); const mine = u.draw.won !== BAE_MEASURED.draw.won;
  if (!mine && (quality === 'max' || quality === 'xhigh' || tier === 'l' || tier === 'x')) return `${won}보다 더 들어요`;
  if (!mine && quality !== 'high') return `${won}보다 덜 들어요`;
  return `${won} · ${time}`;
}
/** 그림 한 장 */
const drawCost = (u: BaeUsual) => costText(wonText(u.draw.won), `${secText(u.draw.sec)}쯤`, u);
/** 주문서와 그림을 이어서 */
function bothCostText(u: BaeUsual): string { const c = bothCost(u.order, u.draw); return costText(wonText(c.won), aboutText(c.sec), u); }
const orderCost = (u: BaeUsual) => wonText(u.order.won);
/** 주문서를 (다시) 만드는 값. 바로 그리기를 켰으면 그림까지 */
const makeCost = (u: BaeUsual) => (useBaeMake.getState().autoDraw ? `그림까지 ${bothCostText(u)}` : orderCost(u));

/** 크기 · 품질 · 그림 모델 고르기 */
function drawOpts(): BaeDrawOptsView {
  const s = useBaeMake.getState(); const team = teamImageModel();
  return {
    tier: s.tier, tiers: TIERS.map(([id, label, note]) => ({ id, label, size: RATIOS[s.ratio].sizes[id], note })), onTier: (id) => s.setTier(id as TierId),
    quality: s.quality, qualities: BAE_IMAGE_QUALITIES.map((q) => ({ id: q.id, label: q.label })), onQuality: s.setQuality,
    model: s.imageModel ?? team.model, models: baeModelChoices(team.model, team.label), onModel: s.setImageModel,
    hint: sizeChoices(s.ratio, s.tier, baeBoard().tilt()).hint,
  };
}
interface FixLook { rows: readonly BaeJob[]; rate: number; usual: BaeUsual; /** 지금 고칠 수 없는 까닭 ('' = 없음) */ busy: string }
/** 고치기 칸 (설계 5.3). 보이는 것과 단추가 하는 일이 같은 계획(fixPlanOf)에서 나온다. */
export function fixViewOf(t: BaeFixTarget, q: FixLook): BaeFixView {
  const p = fixPlanOf(t); const { review, reviewFirst, starting, pick, setReviewFirst, rewrite, carryIn } = useBaeFix.getState();
  const look = p.route.by === 'picture'; const bare = !look && !baeBoard().hasContent(); const opts = drawOpts();
  const lost = p.scope === 'all' && useBaeMake.getState().basesLost && baeDraftFollows(t.key);   // 되살리지 못한 기준 배경 없이 전체를 그리면 다른 곳이 된다
  const say = (tone: 'info' | 'warn', text: string) => ({ tone, text });
  const tell = [look && t.away ? AWAY_NOTE : p.route.note ?? '', useBaeAfter.getState().again === t.key ? '끝나면 이어서 4K로 키워요.' : ''].filter(Boolean).join(' ');
  return {
    scope: p.scope, why: p.why, warn: p.warn,
    note: q.busy ? say('info', q.busy) : bare ? say('warn', '러프가 비어 있어요. 러프를 다시 그리거나 넣어 주세요.') : lost ? say('warn', '재료 칸에서 기준 배경을 다시 골라 주세요. 없이 그리려면 빼면 돼요.') : tell ? say('info', tell) : null,
    go: { ...p.ready, ok: p.ready.ok && !q.busy && !starting && !bare && !lost },
    cost: look ? lookCost(t, q) : reviewFirst ? orderCost(q.usual) : bothCostText(q.usual),
    first: reviewFirst, inked: p.marks.some((m) => m.kind === 'ink'), brief: look && review === t.key ? fixBrief(t, p) : null, carried: p.route.carry === 'request' ? fixCarried(t) : [],
    opts: look ? { ...opts, tiers: [], hint: '' } : opts,
    onScope: (s) => pick(t.key, s), onFirst: setReviewFirst, onRewrite: rewrite, onCarryIn: () => carryIn(t),
  };
}
/** 지금 그림을 보고 고치는 값. 같은 크기 · 품질 · 모델로 고친 내 기록이 셋 모이기 전에는 '2048×1152 · 높음'에서 재 본 값에 견줘 말한다. */
function lookCost(t: BaeFixTarget, q: FixLook): string {
  const { quality, imageModel } = useBaeMake.getState(); const area = t.w * t.h; const big = area / (2048 * 1152);
  const mine = mendUsual(q.rows, { area, quality, model: imageModel ?? teamImageModel().model }, q.rate); const c = mine ?? BAE_MEASURED.mend; const won = wonText(c.won);
  if (!mine && (big > 1.1 || quality === 'xhigh' || quality === 'max')) return `${won}보다 더 들어요`;
  if (!mine && (big < 0.9 || quality !== 'high')) return `${won}보다 덜 들어요`;
  return `${won} · ${aboutText(c.sec)}`;
}
/** 고친 그림이 어떻게 됐나. 지금 작업이든 기록이든 같은 말이다. away = 이 PC 에 원본이 없다 */
function fixedView(o: { jobId: string; edit: BaeEditRecord | null; variant: BaeVariant; inset: BaeInsetShare | null; heard: string; away: boolean; record: boolean }): BaeFixedView | null {
  const { jobId, edit, variant: v, inset, heard, away } = o; if (!edit) return null;
  const { busy: doing, insetFail, insetNow, toggleInset } = useBaeTools.getState(); const busy = doing[jobId]?.what === 'inset';
  if (edit.by === 'picture' && edit.scope === 'marks' && !inset) {
    return { title: busy ? '표시한 곳만 이어 붙이는 중이에요' : '아직 이어 붙이지 않은 그림이에요', text: '새로 그린 그림 전체가 보여요. 표시 밖도 조금 달라요.', heard, swap: null,
      why: busy ? '' : away ? '이 PC 에 원본이 없어요. 만든 PC 에서 열면 표시한 곳만 이어 붙여요.' : insetFail[jobId] ?? '표시한 곳만 이어 붙이기 전에 멈췄어요.', inset: away ? null : { busy, onGo: () => { void insetNow(jobId, edit); } } };
  }
  const text = !inset ? '' : !v.alt ? '새로 그린 그림 전체예요. 표시 밖도 조금 달라요.' : v.noise ? '노이즈도 지워서 표시 밖도 조금 달라요.'
    : inset.inside < 1 ? '표시한 곳이 거의 달라지지 않았어요. 어떻게 바꿀지 더 또렷하게 적어 보세요.' : inset.apart ? "표시에서 떨어진 곳도 바뀌었어요. '달라진 곳'에서 확인해 주세요." : `표시 밖은 ${inset.outside}% 바뀌었어요`;
  return { title: o.record ? '고친 그림이에요' : '다 고쳤어요', text, heard, why: '', inset: null, swap: inset && !away ? { on: v.alt, busy, onSwap: () => { void toggleInset({ jobId, variant: v, hasLock: false }); } } : null };
}

/** 지금 작업의 주문서 (작업대, 2026-11-18). 주문서가 없으면 null. */
export function activeOrderPane(j: BaeActiveJob, seconds: number, usual: BaeUsual): BaeOrderPaneView | null {
  const s = useBaeMake.getState(); const o = j.order;
  if (!o || j.angle) return null;
  const drawn = j.phase === 'done' || j.phase === 'drawing';
  const why = baeMisfit(); const stale = baeOrderStale();
  const state: BaeOrderPaneView['state'] = j.phase === 'revising' ? 'revising' : j.reviseError ? 'error' : drawn ? 'done' : why ? 'misfit' : stale ? 'stale' : 'ready';
  const statusText = state === 'misfit' ? why : state === 'stale' ? '재료가 바뀌었어요. 주문서를 다시 만들거나, 지금 주문서 그대로 그려도 돼요.' : state === 'error' ? (j.reviseError ?? '') : state === 'ready' ? (o.doneMsg ?? '') : '';
  const lib = baeActiveLibrary();
  const canOrderAgain = j.phase !== 'drawing' && j.phase !== 'ordering';
  return {
    state, statusText, sendList: sendList(j),
    summary: o.summary, style: o.place ? PLACE_STYLE : styleLine(o.picks.filter((id) => lib.some((e) => e.id === id) || BAE_LIBRARY_DEFAULT.some((e) => e.id === id)), o.reason),
    notes: o.notes.map(screenWords),
    director: o.director ? { ko: o.director.ko, en: o.director.en, replacedKo: o.director.replaced.map((k) => DIR_MARKER_KO[k] ?? k) } : null,
    revisions: o.revisions, prompt: j.promptText, promptCount: promptCountText(j.promptText).text,
    revise: canOrderAgain ? {
      text: s.reviseText, onText: (t) => s.set('reviseText', t), onRevise: () => { void s.revise(); },
      busySec: j.phase === 'revising' ? seconds : null, onStop: () => { void s.stop(); },
      again: j.phase === 'done', cost: orderCost(usual),
      onRemake: () => { void s.submitOrder(); }, remakeCost: makeCost(usual),
    } : null,
    draw: drawn ? null : {
      ...drawOpts(), go: j.edit ? '고쳐 그리기' : '그림 만들기', cost: drawCost(usual),
      canDraw: !why && ((j.phase === 'ordered' && !j.going) || j.phase === 'failed' || j.phase === 'stopped'), onDraw: () => { void s.draw(); },
    },
    readyAt: s.orderDoneAt,
  };
}

/** 작업대에서 보는 내 기록의 주문서 고치기 (2026-11-23). onStarted = 고치기를 시작하면 작업대가 새 작업을 보이게. */
export interface BaeRecordEdit { onStarted(): void; usual: BaeUsual }

/** 기록 한 건의 주문서 (요약 · 스타일 예시 · PD 메모 · 지문 · 고친 기록 · 영어 주문서). edit 가 있으면 한국어로 고치기도. */
export function recordOrderPane(j: BaeJob, edit?: BaeRecordEdit): BaeOrderPaneView | null {
  const pd = j.pd;
  if (!pd?.summaryKo || j.kind === 'angle') return null;
  return {
    state: 'done', statusText: '', sendList: [],
    summary: pd.summaryKo, style: j.summary.base ? PLACE_STYLE : styleLine(j.summary.picks ?? [], pd.reason ?? ''),
    notes: (pd.notesKo ?? []).map(screenWords),
    director: pd.director && pd.director.ko.length ? { ko: pd.director.ko, en: pd.director.en, replacedKo: (pd.director.replaced ?? []).map((k) => DIR_MARKER_KO[k] ?? k) } : null,
    revisions: pd.revisions ?? [], prompt: pd.prompt ?? '', promptCount: pd.prompt ? promptCountText(pd.prompt).text : '',
    revise: edit && !baeRecordEditBlock(j) ? recordRevise(j, edit) : null, draw: null, readyAt: 0,
  };
}
/** 지금 재료가 이 그림의 것일 때만 누를 수 있다 (다른 그림의 러프로 그리는 데 돈을 쓰지 않게). */
function recordRevise(j: BaeJob, edit: BaeRecordEdit): NonNullable<BaeOrderPaneView['revise']> {
  const s = useBaeMake.getState(); const ours = baeDraftFollows(j.id);
  return {
    text: s.reviseText, onText: (t) => s.set('reviseText', t), onRevise: () => { void s.reviseRecord(j, undefined, edit.onStarted); },
    busySec: null, onStop: () => undefined, again: true, cost: orderCost(edit.usual),
    note: ours ? null : { tone: 'info', text: "재료 칸에서 '이 재료로 이어서'를 누르면 고칠 수 있어요." },
    blocked: !ours,
  };
}

/** 기다리는 동안의 걸음 (문구 · 시계). */
export function activeWait(j: BaeActiveJob, seconds: number, rate: number): WaitNow {
  return waitNow(j, seconds, useBaeMake.getState().styleMode === 'auto' && baeActiveLibrary().length > 0, rate);
}

/** 작화지에 쌓을 장들 (아래부터): 러프(다른 각도는 보낸 밑그림, 찍어 둔 곳을 고치면 고치기 전 그림) → 중간 그림 → 완성. 그리기 전의 러프에는 빨간 메모가 있다. */
export function activeSheets(j: BaeActiveJob): SheetItem[] {
  const first = j.fix ? j.fix.src : j.angle ? j.angle.rough : j.inputs ? roughShown(j.inputs.rough, j.phase !== 'drawing' && j.phase !== 'done') : null;
  const list: SheetItem[] = first ? [{ id: 'first', src: first, kind: j.fix || j.angle ? 'picture' : 'rough' }] : [];
  j.partials.forEach((src, i) => list.push({ id: `p${i + 1}`, src, kind: 'picture' }));
  if (j.phase === 'done' && j.result) list.push({ id: 'done', src: j.result.url, kind: 'picture' });
  return list;
}


/** 그림체 기준 창 */
export function styleEntries(): BaeStyleEntryView[] {
  const s = useBaeMake.getState(); const active = new Set(baeActiveLibrary().map((e) => e.id));
  return BAE_LIBRARY_DEFAULT.map((e) => ({ id: e.id, name: e.name, src: baeLibSrc(e.file ?? ''), place: PLACE_LABEL_KO[e.place] ?? e.place, tod: e.tod, off: !active.has(e.id), picked: s.manualPicks.includes(e.id) }));
}

/** 보통 걸리는 시간과 돈: 지금 고른 크기 · 품질 · 모델로 그린 내 기록에서. */
export function benchUsual(rows: readonly BaeJob[], rate: number): BaeUsual {
  const s = useBaeMake.getState();
  return baeUsual(rows, { tier: s.tier, quality: s.quality, model: s.imageModel ?? teamImageModel().model }, rate);
}

export interface BenchLook {
  rate: number; usual: BaeUsual; seconds: number; rows: readonly BaeJob[];
  toolBusy?: BaeToolBusy; upBusy?: boolean;
  /** 다 그린 그림에서 고치기를 연 길 (null = 안 열었다) */
  fix: 'button' | 'picture' | null;
}
/** 작업대 — 지금 작업 (이 PC 에서 진행 중이거나 방금 끝난 것) */
export function activeBench(q: BenchLook): BaeBenchView {
  const s = useBaeMake.getState(); const j = s.job!; const a = j.angle ?? null; const r = j.phase === 'done' ? j.result : null;
  // 이어서 그리는 동안에는 주문서와 그림이 한 걸음이다 (사이에 주문서 칸이 비치지 않게)
  const going = !!j.going && (j.phase === 'ordering' || j.phase === 'revising' || j.phase === 'ordered');
  const mine = myReview(r ? q.rows.find((x) => x.id === j.id) : undefined, true);
  const stage = benchStage({ job: { phase: going ? 'drawing' : j.phase, edit: j.edit, revising: true }, fixing: !!q.fix, record: false, reviewing: mine.reviewing });
  const waiting = stage === 'ordering' || stage === 'revising' || stage === 'drawing' || stage === 'mending';
  const wait = waiting || r ? activeWait(j, q.seconds, q.rate) : null;
  const fixed = r ? fixedView({ jobId: j.id, edit: j.edit, variant: r.variant, inset: r.inset, heard: r.heard, away: false, record: false }) : null;
  const sheets = activeSheets(j); const first = sheets[0]?.id === 'first' ? sheets[0].src : null;
  const pic: BaePictureView = {
    id: j.id, aspect: r?.w && r.h ? pictureAspect(r.w, r.h) : pictureAspect(j.size[0], j.size[1]),
    alt: r ? (a ? '다른 각도로 그린 그림' : '만든 배경 그림') : j.partials.length ? '그리는 중인 그림' : j.fix ? '고치기 전 그림' : a ? '보낸 밑그림' : '러프',
    sheets, under: j.fix ? '고치기 전' : a ? '밑그림' : '러프',
    strip: first ? stripCells({ first, firstLabel: j.fix ? '고치기 전' : a ? '보낸 밑그림' : '러프', partials: j.partials, result: r?.url ?? null }) : [],
    waiting, still: !!r, canMark: true, tint: r && !mine.reviewing ? tintOf(fixTargetOfActive(j)) : null, ink: r || j.partials.length ? undefined : j.fix?.sent.ink,
    words: wait && (waiting || (stage === 'done' && !fixed?.why)) ? waitWords(wait) : [],
    clock: wait ? clockText(wait, q.usual) : j.orderSec != null ? `주문서 ${tookText(j.orderSec)}` : '',
    facts: r ? [{ k: '크기', v: `${r.w}×${r.h}` }] : [],
  };
  return {
    id: j.id, title: a ? '다른 각도 ' + a.label : j.summary ? baeLabelOf(j.summary) : baeTitleOf(s.request), kindLabel: a ? '다른 각도 ' + a.label : KIND_LABEL[j.kind], when: whenText(j.createdAt), stage, by: q.fix ?? 'auto',
    mat: a ? angleMaterials({ id: j.id, rough: a.rough, refs: a.refs, line: a.line, label: a.label }) : activeLook(j, q.rows),
    matPane: matPaneView({ id: j.id, at: waiting || a ? 'busy' : r ? 'done' : 'before', target: r ? fixTargetOfActive(j) : null, rec: q.rows.find((x) => x.id === j.id) ?? null, rows: q.rows, mine: true, facts: winFacts() }),
    matAct: a ? '각도 다시 맞추기' : '재료 바꿔 다시 그리기', pic,
    tools: r ? toolsView({ variant: r.variant, hasLock: !a && r.hasLock, moved: a ? 0 : r.moved, noiseSec: r.noiseSec, note: r.note, busy: q.toolBusy, away: false,
      size: { w: r.w, h: r.h, ratio: a ? null : s.ratio }, upBusy: q.upBusy }) : null,
    read: a ? { summary: angleOrderText(a.memo), notes: [] } : null, orderPane: activeOrderPane(j, q.seconds, q.usual),
    saves: r ? activeSaves(j, q.rows) : null, looks: r ? activeLooks(j, q.rows) : NO_LOOKS, chain: chainCards(r ? j.id : j.fix?.from ?? '', q.rows), gate: null,
    edit: stage === 'mending' || (j.fix && !r) ? j.edit : null, mend: r ? fixViewOf(fixTargetOfActive(j), { ...q, busy: '' }) : null, fixed, rewind: stage === 'ordered' && j.fix?.back !== undefined,
    auto: !j.fix && (stage === 'ordering' || stage === 'ordered') ? autoView(q.usual) : null,
    review: mine.review, failed: mendFail(j.id) ?? activeFail(j, q.usual),
  };
}
/** '주문서가 오면 바로 그리기' 스위치 */
function autoView(u: BaeUsual): NonNullable<BaeBenchView['auto']> { const s = useBaeMake.getState(); return { on: s.autoDraw, cost: drawCost(u), onTurn: s.setAutoDraw }; }
/** 재료 칸에서 고치지 않고 창에서 고치는 것 */
function winFacts(): BaeFactView[] {
  const s = useBaeMake.getState();
  return [{ k: '비율', v: s.ratio }, { k: '투시', v: perspLabel(s.persp) }, { k: '그림체', v: styleRow(s.styleMode, s.manualPicks, s.bases.length, true) }];
}
/** 재료를 보기만 할 때: 지금 재료가 이 작업의 것이면 그것, 다른 그림을 만들기 시작했으면 기록에 남은 것. 고치는 중이면 고치던 그림의 재료. */
function activeLook(j: BaeActiveJob, rows: readonly BaeJob[]): BaeMaterialsView {
  const id = j.phase === 'done' ? j.id : j.fix?.from; const rec = id && !baeDraftFollows(id) ? rows.find((r) => r.id === id) : undefined;
  return rec ? recordLook(rec, rows) : activeMaterials(j);
}
/** 기록의 재료. 그림을 보고 고친 그림이면 주문서로 그린 그림의 것. */
function recordLook(j: BaeJob, rows: readonly BaeJob[]): BaeMaterialsView { return recordMaterials(matOwners(j, new Map(rows.map((r) => [r.id, r]))).pop() ?? j); }
function activeMaterials(j: BaeActiveJob): BaeMaterialsView {
  const s = useBaeMake.getState(); const now = j.inputs ? null : roughShot();
  return {
    rough: j.inputs ? { src: j.inputs.rough.annotated ?? j.inputs.rough.small, alt: '러프', name: j.inputs.rough.noteCount ? '러프와 빨간 메모' : '러프', sub: j.inputs.rough.noteCount ? `빨간 메모 ${j.inputs.rough.noteCount}개` : '' }
      : now ? { src: now, alt: '러프', name: '러프', sub: '' } : null,
    refs: s.refs.map((r) => ({ id: String(r.id), src: r.src, alt: '참고 그림', note: r.note })), refMax: 4,
    bases: s.bases.map((b, i) => ({ id: String(b.id), src: b.src, alt: `기준 배경 ${i + 1}`, note: b.note })), baseMax: BAE_BASE_MAX, sheet: null,
    stripSrc: BAE_STRIP_SRC, styleRow: styleRow(s.styleMode, s.manualPicks, s.bases.length, true),
    descLabel: '설명', desc: s.request,
    facts: [{ k: '비율', v: s.ratio }, { k: '장소', v: PLACE_LABEL_KO[s.place] }, { k: '시간대', v: timeLabel(s.time) }, { k: '투시', v: perspLabel(s.persp) }],
  };
}
/** 찍어 둔 곳을 고치지 못했으면 그 까닭 (찍은 것은 그대로 있다). */
function mendFail(jobId: string): BaeBenchView['failed'] {
  const f = useBaeMake.getState().fixFail; return f?.id === jobId ? { title: '고쳐 그리지 못했어요', text: f.text, act: '', hint: '' } : null;
}
/** 그리지 못했거나 그만뒀을 때의 까닭과 단추. 주문서가 있으면 단추 없이 바로 아래의 '그림 만들기'로 (다시 시도라는 이름으로 돈을 쓰지 않는다). */
function activeFail(j: BaeActiveJob, usual: BaeUsual): BaeBenchView['failed'] {
  if (j.phase === 'order-failed') return { title: '주문서를 만들지 못했어요', text: j.error ?? '', act: '주문서 만들기', hint: makeCost(usual) };
  if (j.phase !== 'failed' && j.phase !== 'stopped') return null;
  return { title: j.phase === 'stopped' ? '그만뒀어요' : j.angle ? '다른 각도로 그리지 못했어요' : j.edit ? '고쳐 그리지 못했어요' : '그림을 만들지 못했어요', text: stopWhy(j.error), act: j.angle ? '각도 다시 맞추기' : j.order ? '' : '재료 다시 보기', hint: '' };
}
/** 제목이 이미 '그만뒀어요'이므로 까닭에서는 뺀다. */
const stopWhy = (t: string | null | undefined) => (t ?? '').replace(/^그만뒀어요\.?\s*/, '');

/** 다른 그림을 보거나 작게 접어 둔 동안 위에 남는 한 줄의 말. */
export function nowText(j: BaeActiveJob): string {
  if (j.phase === 'ordered' && j.going) return j.edit ? '고쳐 그리는 중' : '그리는 중';
  switch (j.phase) {
    case 'ordering': return '주문서 쓰는 중';
    case 'revising': return '주문서 고치는 중';
    case 'ordered': return '주문서가 다 됐어요';
    case 'drawing': return j.finishing ?? (j.angle?.memo === 'reading' ? 'PD가 메모 읽는 중' : j.edit ? '고쳐 그리는 중' : '그리는 중');
    case 'done': return j.edit?.by === 'picture' && j.edit.scope === 'marks' && !j.result?.inset ? '이어 붙이지 못했어요' : j.edit ? '다 고쳤어요' : '그림이 다 됐어요';
    case 'stopped': return '그만뒀어요';
    case 'order-failed': return '주문서를 만들지 못했어요';
    default: return '그림을 만들지 못했어요';
  }
}

/** 기록 한 건 (서버 줄) → 작업대 · 한 건 보기. localResult = 이 PC 원본 (있으면 미리보기보다 먼저). */
const byPicture = (j: BaeJob) => j.summary.edit?.by === 'picture';
export function recordMaterials(j: BaeJob): BaeMaterialsView {
  const sm = j.summary;
  if (j.kind === 'angle' && sm.angle) {
    const a = sm.angle;
    return angleMaterials({ id: j.id, rough: j.images.rough ?? null, roughNotes: j.images.roughNotes ?? null, refs: j.images.refs ?? [], line: a.line, label: a.label, kind: a.kind,
      memoN: a.memo?.n, unseen: a.unseen?.all ?? null });
  }
  // 그림을 보고 고친 기록이 보낸 첫 그림은 고치기 전 그림이다 (표시한 것이 있으면 표시한 그림도)
  const [was, noted] = byPicture(j) ? ['고치기 전 그림', '고치기 전 그림과 표시'] : ['러프', '러프와 빨간 메모'];
  return {
    rough: j.images.rough || j.images.roughNotes ? { src: (j.images.roughNotes ?? j.images.rough)!, alt: was, name: j.images.roughNotes ? noted : was, sub: '' } : null,
    refs: (j.images.refs ?? []).map((src, i) => ({ id: `${j.id}-${i}`, src, alt: '참고 그림', note: sm.refNotes?.[i] ?? '' })),
    ...(byPicture(j) ? { refsLabel: '참고', refMax: j.images.refs?.length ? 4 : 0 } : { refMax: 4 }),
    bases: (j.images.bases ?? []).map((src, i) => ({ id: `${j.id}-b${i}`, src, alt: `기준 배경 ${i + 1}`, note: sm.base?.notes?.[i] ?? '' })),
    baseMax: BAE_BASE_MAX, sheet: j.images.sheet ?? null,
    stripSrc: BAE_STRIP_SRC, styleRow: sm.base ? styleRow('auto', [], sm.base.notes?.length || sm.base.n, true) : sm.styleMode ? styleRow(sm.styleMode, sm.picks ?? []) : '',
    descLabel: '설명', desc: sm.request ?? '',
    facts: [sm.ratio ? { k: '비율', v: sm.ratio } : null, sm.place ? { k: '장소', v: PLACE_LABEL_KO[sm.place as 'auto'] ?? sm.place } : null,
      sm.timeLabel ? { k: '시간대', v: sm.timeLabel } : null, sm.perspLabel ? { k: '투시', v: sm.perspLabel } : null].filter((x): x is BaeFactView => !!x),
  };
}
export function recordResultFacts(j: BaeJob, rate: number): BaeFactView[] {
  const lay = j.result.layers;
  if (lay) {
    // 레이어 작업: 크기 · 나눈 시간 · PSD 레이어 · 비용
    return [j.result.w ? { k: '크기', v: `${j.result.w}×${j.result.h}` } : null, j.result.sec != null ? { k: '나누기', v: tookText(j.result.sec) } : null,
      { k: '레이어', v: baeLayersLine(lay) }, { k: '비용', v: wonOf(j.costUsd, rate) }].filter((x): x is BaeFactView => !!x);
  }
  const up = j.result.finish?.upscale;
  if (up) {
    // 4K 도구 작업: 크기 · 키운 시간 · 방식 · 계산한 곳 · 비용 (0원)
    return [j.result.w ? { k: '크기', v: `${j.result.w}×${j.result.h}` } : null, j.result.sec != null ? { k: '키우기', v: tookText(j.result.sec) } : null,
      { k: '방식', v: BAE_UPSCALE_MODES[up.mode]?.name ?? up.mode }, { k: '계산', v: baeUpscaleEngineLabel(up.ep, up.fellBack) }, { k: '비용', v: wonOf(j.costUsd, rate) }]
      .filter((x): x is BaeFactView => !!x);
  }
  return [j.result.w ? { k: '크기', v: `${j.result.w}×${j.result.h}` } : null, j.result.sec != null ? { k: '그림', v: tookText(j.result.sec) } : null, { k: '비용', v: wonOf(j.costUsd, rate) }]
    .filter((x): x is BaeFactView => !!x);
}
/** 기록 한 건의 다듬기 줄. 이 PC 원본이 없으면 away (색 맞춤은 못 바꾸고, 노이즈 제거 · 4K 는 미리보기로 창을 연다). 실패 · 진행 중이면 null. */
export function recordTools(j: BaeJob, localResult: string | null, busy?: BaeToolBusy, upBusy = false): BaeResultToolsView | null {
  if (j.status !== 'done' || j.kind === 'layers') return null;   // 레이어 작업의 그림은 나눈 원래 그림이라 다듬지 않는다
  const f = j.result.finish;
  return toolsView({ variant: baeJobVariant(j), hasLock: baeJobHasLock(j) && !!localResult, moved: f?.lock?.moved ?? 0, noiseSec: f?.noise?.sec, note: f?.note ?? '', busy, away: !localResult,
    size: j.result.w && j.result.h ? { w: j.result.w, h: j.result.h, ratio: j.summary.ratio ?? null } : null, upBusy });
}
/** 이 그림에서 나온 4K 그림 중 가장 최근 것. 없으면 null. */
export const upscaleChild = (jobId: string, rows: readonly BaeJob[]): BaeJob | null =>
  rows.filter((r) => r.parentJobId === jobId && r.kind === 'upscale' && r.status === 'done').sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0] ?? null;
/** 그 4K 그림의 한 줄 ('뒤에 한 일: 4K', 계획 14 5-2). 없으면 null. */
export function upscaleChildFact(j: BaeJob, rows: BaeJob[]): BaeFactView | null {
  const kid = upscaleChild(j.id, rows);
  const up = kid?.result.finish?.upscale;
  return kid && kid.result.w ? { k: '4K', v: `${kid.result.w}×${kid.result.h}${up ? ` · ${BAE_UPSCALE_MODES[up.mode]?.name ?? up.mode}` : ''}` } : null;
}
/** 기록의 설명 한 줄: 설명이 없으면 (도구 작업) '노이즈 제거: 파일 이름', 그것도 없으면 종류. baeTitleOf 는 빈 설명에 '새 배경'을 주므로 먼저 거른다. */
const recordDesc = (j: BaeJob) => ((j.summary.request ?? '').trim() ? baeTitleOf(j.summary.request!) : '')
  || (j.kind === 'angle' && j.summary.angle?.label ? `다른 각도 ${j.summary.angle.label}` : '')
  || (j.summary.source ? `${KIND_LABEL[j.kind]}: ${j.summary.source}` : '') || KIND_LABEL[j.kind];
const recordTitle = (j: BaeJob) => j.name || recordDesc(j);
/** 기록의 제목 (붙인 이름, 없으면 설명 · '다른 각도 오른쪽 45°' · '레이어: 파일 이름'). */
export const baeRecordTitle = recordTitle;
/** 기록 한 건을 파일로 저장할 때 넘기는 것. 파일 이름은 화면의 제목을 따른다 */
export const saveOfRecord = (j: BaeJob, rows: readonly BaeJob[]): ShapeOf => ({ id: j.id, title: recordTitle(j), src: j.images.result ?? null, saves: recordSaves(j, rows) });
/** 작업대 — 기록에서 고른 그림. mine = 내가 만든 것 (고칠 곳 찍기 · 검수는 만든 사람만). */
export function recordBench(j: BaeJob, rate: number, localResult: string | null, q: { mine: boolean; usual: BaeUsual; rows: readonly BaeJob[]; /** 이 PC 에 원본이 없는 것을 확인했다 */ away: boolean; toolBusy?: BaeToolBusy; upBusy?: boolean; edit?: BaeRecordEdit }): BaeBenchView {
  const sm = j.summary; const angle = j.kind === 'angle' && sm.angle ? sm.angle : null; const done = j.status === 'done';
  const src = done ? localResult ?? j.images.result ?? null : null; const { review, reviewing } = myReview(src ? j : undefined, q.mine);
  const gate = src ? gateOf(j, q) : null; const canFix = !!src && !gate && fixGate(j, { mine: q.mine, local: true }).go !== 'zoom';
  // 기울인 컷의 저장된 러프는 수평으로 돌린 것이라 완성 그림과 틀이 다르다: 겹치지 않는다
  const mended = byPicture(j); const seen = mended || !!angle;   // 밑에 있는 것이 러프가 아니라 그림이다
  const first = sm.tilt && !mended ? null : j.images.rough ?? null; const size = sm.size;
  const pic: BaePictureView = {
    id: j.id, aspect: j.result.w && j.result.h ? pictureAspect(j.result.w, j.result.h) : size?.[0] && size[1] ? pictureAspect(size[0], size[1]) : 16 / 9, alt: src ? '만든 배경 그림' : angle ? '보낸 밑그림' : '러프',
    sheets: [...(first ? [{ id: 'first', src: first, kind: seen ? 'picture' as const : 'rough' as const }] : []), ...(src ? [{ id: 'done', src, kind: 'picture' as const }] : [])],
    under: mended ? '고치기 전' : angle ? '밑그림' : '러프', strip: first && src ? stripCells({ first, firstLabel: mended ? '고치기 전' : angle ? '보낸 밑그림' : '러프', partials: [], result: src }) : [],
    waiting: false, still: true, canMark: canFix || reviewing, tint: null, words: [], clock: '', facts: src ? recordResultFacts(j, rate) : [],
  };
  const act = mended ? '' : '재료 창 열기';   // 고치기는 고치던 그림에서 다시 누른다
  const target = src ? { ...fixTargetOfRecord(j, localResult), away: q.away } : null; if (target && canFix && !reviewing) pic.tint = tintOf(target);
  return {
    id: j.id, title: recordTitle(j), kindLabel: angle?.label ? `다른 각도 ${angle.label}` : KIND_LABEL[j.kind], when: whenText(j.createdAt), stage: benchStage({ job: null, fixing: false, record: true, reviewing }), by: 'auto',
    mat: recordLook(j, q.rows), matPane: matPaneView({ id: j.id, at: 'done', target: canFix ? target : null, rec: j, rows: q.rows, mine: q.mine, facts: winFacts() }), matAct: '', pic, tools: src ? recordTools(j, localResult, q.toolBusy, q.upBusy) : null,
    read: angle ? { summary: angleOrderText(angle.memo), notes: j.pd?.notesKo ?? [] } : null, orderPane: recordOrderPane(j, q.edit), edit: null,
    saves: src && q.mine ? recordSaves(j, q.rows) : null, looks: src ? recordLooks(j, q.rows) : NO_LOOKS, chain: chainCards(j.id, q.rows), gate,
    mend: canFix && target ? fixViewOf(target, { rows: q.rows, rate, usual: q.usual, busy: baeBusyBlock() && '지금 그리는 그림이 끝나면 고칠 수 있어요.' }) : null,
    fixed: src ? fixedView({ jobId: j.id, edit: sm.edit ?? null, variant: baeJobVariant(j), inset: j.result.finish?.inset ?? null, heard: sm.edit?.heard ?? '', away: q.away || !q.mine, record: true }) : null, rewind: false, auto: null,
    review,
    failed: mendFail(j.id) ?? (j.status === 'failed' ? { title: mended ? '고쳐 그리지 못했어요' : '그림을 만들지 못했어요', text: j.result.error ?? '', act, hint: '' }
      : j.status === 'stopped' ? { title: '그만뒀어요', text: stopWhy(j.result.error), act, hint: '' } : null),
  };
}
/** 바로 고치지 않는 내 그림: 4K 는 키우기 전 그림에서, 레이어로 나눈 기록은 원래 그림에서 고친다. 그 그림이 목록에 없으면 null (4K 는 그대로 고친다). */
function gateOf(j: BaeJob, q: { mine: boolean; rows: readonly BaeJob[] }): BaeGateView | null {
  if (!q.mine || !q.rows.some((r) => r.id === j.parentJobId && r.status === 'done')) return null;
  const g = fixGate(j, { mine: true, local: true });
  if (g.go === 'ask') return { text: g.text, act: '키우기 전 그림 고치기', id: g.parentId, again: true };
  return j.kind === 'layers' ? { text: '레이어로 나눈 기록이에요. 고치기는 원래 그림에서 해요.', act: '원래 그림 열기', id: j.parentJobId!, again: false } : null;
}
/** 작업대 — 불러온 그림 고치기 (기록에 없는 그림) */
export function fileBench(t: BaeFixTarget, q: Omit<FixLook, 'busy'>): BaeBenchView {
  return {
    id: t.key, title: t.label, kindLabel: KIND_LABEL.import, when: '', stage: 'record', by: 'auto', matAct: '', matPane: { edit: null, say: '', resume: null, onUndo: null }, tools: null, saves: null, looks: NO_LOOKS, chain: [], gate: null,
    mat: { rough: { src: t.src, alt: '불러온 그림', name: '불러온 그림', sub: '' }, refs: [], refMax: 0, bases: [], baseMax: BAE_BASE_MAX, sheet: null, stripSrc: BAE_STRIP_SRC, styleRow: '', descLabel: '파일', desc: t.label, facts: [] },
    pic: { id: t.key, aspect: pictureAspect(t.w, t.h), alt: '불러온 그림', sheets: [{ id: 'done', src: t.src, kind: 'picture' }], under: '', strip: [], waiting: false, still: true, canMark: true, tint: null, words: [], clock: '', facts: [{ k: '크기', v: `${t.w}×${t.h}` }] },
    read: null, orderPane: null, edit: null, mend: fixViewOf(t, { ...q, busy: baeBusyBlock() && '지금 그리는 그림이 끝나면 고칠 수 있어요.' }), fixed: null, rewind: false, auto: null, review: null, failed: mendFail(t.key),
  };
}
/** 내 검수와, 지금 그 자리에서 적는 중인지. 다 그린 내 그림에만 남긴다 */
export function myReview(j: BaeJob | undefined, mine: boolean): { review: BaeReviewPaneView | null; reviewing: boolean } {
  const { drafts, on } = useBaeReviews.getState(); if (!j || !mine || j.status !== 'done') return { review: null, reviewing: false };
  return { review: reviewPane(j.selfReview, drafts[j.id], !!on[j.id]), reviewing: !!on[j.id] };
}
/** 이 그림에 적은 말 모두: 설명과, 고칠 때 적은 것 (찾을 때 쓴다) */
export const baeSaidOf = ({ request, edit }: BaeJobSummary): string => [request, edit?.whole, ...(edit?.marks ?? []).map((m) => m.say)].filter(Boolean).join(' ');
/** 지금 작업이 아직 기록 목록에 없을 때 목록에 함께 놓을 것: 이어짐을 읽을 만큼만 담은 기록과 그 줄 */
export const activeRecord = (a: BaeActiveJob): BaeJob => ({
  id: a.id, kind: a.kind, status: 'drawing', parentJobId: a.parentJobId, createdAt: a.createdAt, updatedAt: a.createdAt, name: null, userId: '', userName: '', images: {}, result: { w: a.size[0], h: a.size[1] }, summary: a.summary ?? {}, costUsd: 0,
} as unknown as BaeJob);
export function activeRow(a: BaeActiveJob, rate: number, seconds: number | null): BaeRecordRowView {
  return {
    id: a.id, thumb: a.angle?.rough ?? a.inputs?.rough.small ?? null, large: null, thumbAlt: null, title: a.angle ? `다른 각도 ${a.angle.label}` : a.order?.summary?.slice(0, 40) || '새 배경', name: '', sub: '',
    kindLabel: KIND_LABEL[a.kind], when: '', took: seconds === null ? '' : `${seconds}초째`, cost: wonOf(a.orderCostUsd ?? 0, rate), state: 'live',
    stateLabel: a.phase === 'drawing' ? '그리는 중' : a.phase === 'ordering' ? '주문서 쓰는 중' : seconds === null ? '주문서 확인 대기' : '주문서 고치는 중', stamp: null,
  };
}
export function recordRow(j: BaeJob, rate: number, liveSeconds: number | null): BaeRecordRowView {
  const live = j.status === 'drawing' || j.status === 'ordering' || j.status === 'ordered';
  return {
    id: j.id, thumb: j.images.thumb ?? j.images.result ?? j.images.rough ?? null, large: j.images.result ?? null, thumbAlt: j.images.rough ?? null, said: baeSaidOf(j.summary),
    title: recordDesc(j), name: j.name ?? '',
    sub: j.status === 'failed' ? `실패: ${j.result.error ?? ''}` : j.result.layers ? baeLayersLine(j.result.layers) : j.summary.roughNotes ? `메모 ${j.summary.roughNotes.split('\n').filter(Boolean).length}개` : '',
    kindLabel: KIND_LABEL[j.kind], when: whenText(j.createdAt),
    took: live && liveSeconds != null ? `${liveSeconds}초째` : tookText(j.result.sec), cost: wonOf(j.costUsd, rate),
    state: live ? 'live' : j.status === 'failed' ? 'failed' : j.status === 'stopped' ? 'stopped' : 'done',
    stateLabel: live ? (j.status === 'drawing' ? '그리는 중' : '주문서 쓰는 중') : j.status === 'failed' ? '실패' : j.status === 'stopped' ? '그만둠' : '',
    stamp: j.stamp ? { label: BAE_STAMP_LABEL[j.stamp], tone: j.stamp } : null,
  };
}
/** 팀 기록 한 줄: 내 기록 줄 + 만든 사람, 여러 건 '확인함'으로 고를 수 있는지. */
export function teamRow(j: BaeJob, rate: number): BaeRecordRowView {
  const finished = j.status === 'done' || j.status === 'failed' || j.status === 'stopped';
  return { ...recordRow(j, rate, null), maker: j.userName || '(지운 사용자)', pickable: finished && !j.stamp };
}
/**
 * 한 건 보기의 확인 도장 칸. 지금 도장은 작업 줄에서, 누가는 이름으로 (차례에 이름이 있으면 그것, 아니면 사람 목록).
 * 검수자에게만 찍는 곳이 있고, 아직 만드는 중이면 까닭을 적는다.
 */
export function stampPanelView(j: BaeJob, history: BaeStampEvent[] | undefined, a: {
  nameOf(id: string): string; fresh: boolean; canStamp: boolean; saving: boolean; onStamp(stamp: BaeStamp | null, note: string): void;
}): BaeStampPanelView {
  const finished = j.status === 'done' || j.status === 'failed' || j.status === 'stopped';
  const latest = history?.find((h) => h.stamp === j.stamp && (!j.stampBy || h.by === j.stampBy));
  return {
    current: j.stamp ? { id: latest?.id ?? 0, tone: j.stamp, label: BAE_STAMP_LABEL[j.stamp], by: latest?.byName || (j.stampBy ? a.nameOf(j.stampBy) : ''), when: whenText(j.stampAt), note: j.stampNote ?? latest?.note ?? '' } : null,
    history: (history ?? []).map((h) => ({ id: h.id, tone: h.stamp, label: h.stamp ? BAE_STAMP_LABEL[h.stamp] : '도장 뺌', by: h.byName || a.nameOf(h.by), when: whenText(h.at), note: h.note ?? '' })),
    fresh: a.fresh,
    edit: a.canStamp ? { saving: a.saving, blocked: finished ? '' : '아직 만드는 중이라 도장을 찍을 수 없어요. 다 그린 뒤에 찍어 주세요.', onStamp: a.onStamp } : null,
  };
}
/** 한 건 보기의 고친 곳. 번호는 그림의 표시와 같은 것이고, 제목은 지금 보이는 그림이 무엇인지 말한다. */
function fixList(j: BaeJob): BaeFixListView | null {
  const { edit } = j.summary; const title = edit?.scope !== 'marks' ? '그림 전체를 다시 그렸어요' : baeNeedsInset(j) ? '아직 이어 붙이지 않았어요' : j.result.finish?.inset?.on === false ? '새로 그린 그림 전체를 보고 있어요' : '표시한 곳만 고쳤어요';
  return edit ? { title, marks: edit.marks.map(({ n, ...m }) => ({ ...m, id: `e${n}` })), whole: edit.whole, changed: edit.changed ?? [], heard: edit.heard ?? '' } : null;
}
export function jobViewProps(j: BaeJob, rate: number, localResult: string | null, extra: Pick<BaeJobViewProps, 'backLabel' | 'onBack' | 'review' | 'saves' | 'onSave' | 'onSaveAs' | 'onNoise' | 'onLock' | 'onUpscale' | 'onUseBase' | 'onLayers' | 'onAngle' | 'onShowPsd'> & { /** 이 PC 에 원본이 없다 */ away?: boolean },
  busy?: BaeToolBusy, upBusy = false): BaeJobViewProps {
  const pd = j.pd; const look = byPicture(j);   // 그림을 보고 고친 그림에는 새 주문서가 없다
  const src = localResult ?? j.images.result ?? null; const { away = false, ...can } = extra; const { backLabel, onBack, review } = can;
  const half = src && baeNeedsInset(j) ? fixedView({ jobId: j.id, edit: j.summary.edit!, variant: baeJobVariant(j), inset: null, heard: '', away, record: true }) : null;
  return {
    ...(half ? { backLabel, onBack, review } : can), half, title: recordTitle(j), kindLabel: KIND_LABEL[j.kind], when: whenText(j.createdAt),
    live: j.status === 'drawing' ? { main: '그리는 중', sub: '이 PC 나 다른 PC 에서 아직 그리는 중이에요' } : null,
    result: src && j.status === 'done' ? { src, alt: '만든 배경 그림', aspect: j.result.w && j.result.h ? j.result.w / j.result.h : 16 / 9, facts: recordResultFacts(j, rate), tools: half ? null : recordTools(j, localResult, busy, upBusy) } : null,
    failed: j.status === 'failed' ? { title: '그림을 만들지 못했어요', text: j.result.error ?? '' } : j.status === 'stopped' ? { title: '그만뒀어요', text: j.result.error ?? '' } : null,
    facts: [...recordResultFacts(j, rate), { k: '만든 때', v: whenText(j.createdAt) }, { k: '만든 사람', v: j.userName },
      ...(j.result.model ? [{ k: j.result.finish?.upscale ? '4K 모델' : '그림 모델', v: j.result.model }] : [])],
    mat: recordMaterials(j), fix: fixList(j),
    orderPane: recordOrderPane(j),
    pd: pd ? { summary: j.kind === 'angle' && j.summary.angle ? angleOrderText(j.summary.angle.memo) : pd.summaryKo ?? '', ask: pd.revisions?.at(-1) ?? '', notes: look ? [] : (pd.notesKo ?? []).map(screenWords), style: j.summary.base ? PLACE_STYLE : pd.reason ?? '', pdNote: '', head: [],
      prompt: pd.prompt ?? '', revisions: pd.revisions ?? [], director: pd.director ? { ko: pd.director.ko, en: pd.director.en } : null } : null,
  };
}
