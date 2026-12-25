/**
 * 고치기 (설계 5.3 · 7장): 그림에 찍고 적은 것과 바꾼 재료를 모아 단추 한 번으로 다시 그린다.
 * 어디까지 · 어느 길로 그릴지는 fixPlan 하나가 정하고, 화면(fixViewOf)과 단추(go)가 같은 것을 쓴다.
 * 그림을 붙잡아 두지 않는다: 부를 때마다 고칠 그림(BaeFixTarget)을 받는다. 돈은 go 를 부를 때만 든다.
 */
import { create } from 'zustand';
import { toast } from 'sonner';
import { angleOutSize } from '@/shared/bae/angle/order';
import type { BaeEditDrawCall } from '@/shared/bae/edit/calls';
import { editRecord, marksText, type BaeMark } from '@/shared/bae/edit/marks';
import { baeMatSentence, type BaeMatChange } from '@/shared/bae/edit/materials';
import { baeEditCarry, picKindOf, type BaePicKind } from '@/shared/bae/edit/route';
import type { BaeFixScope } from '@/shared/bae/edit/scope';
import { baeJobVariant, type BaeJob, type BaeJobSummary } from '@/shared/bae/jobs';
import { makeItem, scaled } from '../make/inputs';
import { drawMarked, inkBitmap, paintedPng, pngBytes } from '../make/markImage';
import { baeGw, useBaeStore } from '../useBaeStore';
import { benchPrefs } from './benchPrefs';
import { baeLabelOf } from './drawRecord';
import { editsBefore, fixPlan, fixSummary, nearTier, type FixPlan } from './fixPlan';
import { baeBusyBlock, baeDraftChanges, baeDraftFollows, baeLineOf, baeNewRefs, useBaeMake, type BaeActiveJob } from './useBaeMake';
import { marksOf, useBaeMarks, type BaeInk } from './useBaeMarks';

/** 고칠 그림 한 장 */
export interface BaeFixTarget {
  /** 찍은 것 · 고른 범위의 열쇠: 그 그림의 작업 번호, 불러온 그림이면 'file:…' */
  key: string;
  /** 그 그림의 작업이자 새 그림의 부모 (불러온 그림이면 null) */
  jobId: string | null;
  label: string; w: number; h: number; src: string; pic: BaePicKind;
  /** 노이즈를 뺀 판이 보인다: 끼울 조각에서도 뺀다 */
  clean: boolean;
  /** 이 PC 에 원본이 없다: 미리보기로 고친다 */
  away: boolean;
  summary: BaeJobSummary;
  /** 기록에서 고르면 그 줄 (지금 작업이면 null) */
  rec: BaeJob | null;
}
/** 고치기를 시작할 때(새 작업이 작업대에 오른다)와, 못 해서 돌아갈 때 */
export interface BaeFixHook { onStarted?(): void; onBack?(): void }
interface FixState {
  /** 이번에 사람이 고른 범위 (그림마다). 그 고치기가 끝나면 풀린다 */
  picked: Record<string, BaeFixScope>;
  /** 그리기 전에 보낼 말을 보여 주는 그림 */
  review: string | null;
  reviewFirst: boolean;
  /** 단추를 누른 뒤 새 작업이 끝날 때까지 */
  starting: boolean;
  /** 작업판에 올린 '불러온 그림' (기록에는 없다). 다른 그림을 보거나 다른 메뉴에 다녀와도 남고, 고친 그림이 나오거나 다른 그림을 불러오면 내려간다 */
  file: BaeFixTarget | null;
  /** 지금 그 그림을 보고 있다 */
  fileOn: boolean;
  openFile(t: BaeFixTarget): void;
  lookFile(on: boolean): void;
  pick(key: string, scope: BaeFixScope): void;
  setReviewFirst(on: boolean): void;
  /** 보여 준 말을 접고 다시 적기 */
  rewrite(): void;
  /** 앞서 고칠 때 적은 말을 설명에 넣기 */
  carryIn(t: BaeFixTarget): void;
  go(t: BaeFixTarget, hook?: BaeFixHook): Promise<void>;
}

/** 지금 작업의 다 그린 그림 */
export function fixTargetOfActive(j: BaeActiveJob): BaeFixTarget {
  const r = j.result!;
  return { key: j.id, jobId: j.id, label: baeLabelOf(j.summary), w: r.w, h: r.h, src: r.url, pic: j.angle ? 'other' : j.edit?.by === 'picture' ? 'mended' : 'order', clean: r.variant.noise, away: false, summary: j.summary ?? {}, rec: null };
}
/** 기록의 그림. local = 이 PC 원본의 주소 (없으면 서버의 미리보기로) */
export function fixTargetOfRecord(rec: BaeJob, local: string | null): BaeFixTarget {
  const { summary, result: r } = rec;
  return { key: rec.id, jobId: rec.id, label: rec.name || baeLabelOf(summary), w: r?.w ?? summary?.size?.[0] ?? 2048, h: r?.h ?? summary?.size?.[1] ?? 1152, src: local ?? rec.images?.result ?? '', pic: picKindOf(rec), clean: baeJobVariant(rec).noise, away: !local, summary: summary ?? {}, rec };
}

/** 불러온 그림의 긴 변은 여기까지 (그림 모델이 받는 가장 큰 크기) */
const FILE_MAX = 3840;
/** 불러온 그림. 기록에는 없고 이 화면에만 있다: 고친 그림부터 기록에 남는다. 열쇠는 파일에서 오므로 같은 파일을 다시 불러오면 적어 둔 것이 그대로 붙는다. */
export async function fixTargetOfFile(file: File): Promise<BaeFixTarget> {
  const bmp = await createImageBitmap(file); const k = Math.min(1, FILE_MAX / Math.max(bmp.width, bmp.height)); const w = Math.round(bmp.width * k); const h = Math.round(bmp.height * k); bmp.close();
  const label = file.name.replace(/\.[^.]+$/, '') || '불러온 그림';
  return { key: `file:${file.name}:${file.size}:${file.lastModified}`, jobId: null, label, w, h, src: URL.createObjectURL(file), pic: 'other', clean: false, away: false, summary: { source: label }, rec: null };
}

/** 이 그림에 찍고 적은 것과 바꾼 재료로 세운 계획, 그리고 보낼 것. 표시한 곳만이면 전체에 할 말과 바꾼 재료는 보내지 않는다. */
export interface BaeFixAsk extends FixPlan { marks: BaeMark[]; whole: string; ink?: BaeInk; changed: BaeMatChange[] }
export function fixPlanOf(t: BaeFixTarget): BaeFixAsk {
  const { books } = useBaeMarks.getState(); const marks = marksOf(books, t.key); const whole = books[t.key]?.whole ?? ''; const changed = baeDraftChanges(t.key);
  const plan = fixPlan({ pic: t.pic, marks, whole, changed, first: benchPrefs.get('scope'), picked: useBaeFix.getState().picked[t.key] ?? null }); const all = plan.scope === 'all';
  return { ...plan, marks: [...marks], whole: all ? whole : '', ink: books[t.key]?.ink, changed: all ? changed : [] };
}
/** 새 주문서가 이어 가지 않는, 앞서 고칠 때 적은 말 (설명에 이미 있는 것은 빼고) */
export function fixCarried(t: BaeFixTarget): string[] {
  const { request } = useBaeMake.getState(); return baeEditCarry(editsBefore(t.key, baeLineOf)).filter((line) => !request.includes(line));
}

/** 찍고 적은 것 말고 함께 부탁하는 것: 바꾼 재료, 새로 넣은 참고 그림에 적은 말 */
const alsoAsk = (t: BaeFixTarget, p: BaeFixAsk): string[] => [baeMatSentence(p.changed), ...newRefs(t).map((r, i) => (r.note.trim() ? `참고 그림 ${i + 1}: ${r.note.trim()}` : ''))].filter(Boolean);
const newRefs = (t: BaeFixTarget) => baeNewRefs(t.key).slice(0, 4);
/** 그림을 보고 고칠 때 보낼 말 그대로 (그리기 전에 보여 준다) */
export const fixBrief = (t: BaeFixTarget, p: BaeFixAsk): string[] => [...marksText(p.marks, p.whole).split('\n'), ...alsoAsk(t, p)].filter(Boolean);

/** 보이는 판의 원래 크기 PNG. 이 PC 에 없으면 미리보기를 그 크기로 키운다. */
async function bytesOf(t: BaeFixTarget): Promise<Uint8Array> {
  const own = t.jobId && await baeGw().localFile(t.jobId, 'result.png').catch(() => null);
  return own || pngBytes(await (await fetch(t.src)).blob(), t.w, t.h);
}
/** 지금 그림을 보고 고치는 데 보낼 것 한 벌. 그려서 알려 준 것은: 칠한 것은 그림 모델이 받는 그림에, 빨간 것은 PD 가 보는 그림에만. 끼울 때 견주는 그림(source)은 칠하지 않은 그림이다. */
async function pictureCall(t: BaeFixTarget, p: BaeFixAsk): Promise<{ call: BaeEditDrawCall; cur: Blob }> {
  const s = useBaeMake.getState(); const source = await bytesOf(t); const cur = new Blob([source as BlobPart], { type: 'image/png' });
  const edit = editRecord({ scope: p.scope, by: 'picture', marks: p.marks, whole: p.whole, changed: p.changed.map((c) => c.text), clean: p.scope === 'marks' && t.clean });
  const [bmp, paint, notes] = await Promise.all([createImageBitmap(cur), p.ink?.paint ? inkBitmap(p.ink.paint) : null, p.ink?.notes ? inkBitmap(p.ink.notes) : null]);
  let w: number; let h: number; let clean: string; let marked: string | null; let seen = source;
  try {
    w = bmp.width; h = bmp.height; clean = drawMarked(bmp, w, h, []); marked = edit.marks.length ? drawMarked(bmp, w, h, edit.marks, [paint, notes].filter((v) => v !== null)) : null;
    if (paint) seen = await paintedPng(bmp, paint);
  } finally { for (const b of [bmp, paint, notes]) b?.close(); }
  const refs = newRefs(t);
  const items = await Promise.all(refs.map((r) => makeItem('ref', '참고 그림', scaled(r.img, 1536), r.note)));
  const time = p.changed.find((c) => c.field === 'time'); const tier = nearTier(w, h); const size = angleOutSize({ kind: 'result', w, h }, tier);
  const whole = [p.whole.trim(), ...alsoAsk(t, p)].filter(Boolean).join('. ').slice(0, 1000);
  return { cur, call: {
    jobId: crypto.randomUUID(), parentJobId: t.jobId, createdAt: new Date().toISOString(), label: t.label, source, images: [seen, ...await Promise.all(items.map(async (i) => new Uint8Array(await i.blob.arrayBuffer())))], size, edit,
    note: { clean, marked, whole, lines: edit.marks.map((m) => ({ n: m.n, say: m.say, ...(m.keep ? { keep: true as const } : {}), ...(m.kind === 'ink' && paint ? { ink: true as const } : {}) })) },
    summary: fixSummary(t.summary, { label: t.label, size: [w, h], tier, ...(time ? { time: { id: s.time, label: time.to! } } : {}), refs }),
    previews: { rough: clean, roughNotes: marked, refs: items.map((i) => i.small) }, quality: s.quality, ...(s.imageModel ? { imageModel: s.imageModel } : {}),
  } };
}
async function byPicture(t: BaeFixTarget, p: BaeFixAsk, hook: BaeFixHook): Promise<void> {
  const got = await pictureCall(t, p).catch(() => null);
  if (!got) { useBaeMake.setState({ fixFail: { id: t.key, text: '이 그림을 열지 못해서 고치지 못했어요. 비용은 들지 않았어요.' } }); return; }
  const { summary } = got.call;
  await useBaeMake.getState().drawEdit(got.call, { from: t.key, src: t.src, cur: got.cur, size: summary.size!, sent: { marks: p.marks, whole: p.whole, ink: p.ink }, follow: baeDraftFollows(t.key), ...hook });
}
function byOrder(t: BaeFixTarget, p: BaeFixAsk, hook: BaeFixHook): Promise<void> {
  const now = editRecord({ scope: 'all', by: 'order', marks: p.marks, whole: p.whole, changed: p.changed.map((c) => c.text) });
  const carry = p.route.carry && baeEditCarry([...(p.route.carry === 'orders' ? editsBefore(t.key, baeLineOf) : []), now]);
  return useBaeMake.getState().fixByOrder({ marks: p.marks, whole: p.whole, ink: p.ink, changed: p.changed, src: t.src, rec: t.rec, carry, hold: useBaeFix.getState().reviewFirst, ...hook });
}

/** 다른 그림을 보는 동안, 불러온 그림에 적어 둔 것이 있나 */
export function fileWaits(): boolean {
  const { file, fileOn } = useBaeFix.getState(); const book = file && useBaeMarks.getState().books[file.key]; return !fileOn && !!book && (!!book.marks.length || !!book.whole.trim());
}
/** 보낼 말을 보여 준 때. 두 번 누른 둘째 누름이 '이대로 그리기'에 떨어지면 읽기 전에 돈이 나간다 */
let shownAt = 0; const READ_MS = 450;

export const useBaeFix = create<FixState>((set, get) => ({
  picked: {}, review: null, reviewFirst: benchPrefs.get('reviewFirst'), starting: false, file: null, fileOn: false,
  openFile: (file) => set({ file, fileOn: true }),
  lookFile: (on) => set((s) => ({ fileOn: on && !!s.file })),
  pick: (key, scope) => { benchPrefs.set('scope', scope); set((s) => ({ picked: { ...s.picked, [key]: scope }, review: null })); },
  setReviewFirst: (on) => { benchPrefs.set('reviewFirst', on); set({ reviewFirst: on, review: null }); },
  rewrite: () => set({ review: null }),
  carryIn: (t) => { const s = useBaeMake.getState(); const lines = fixCarried(t); if (lines.length) s.setRequest([s.request.trimEnd(), ...lines].filter(Boolean).join('\n')); },
  go: async (t, hook = {}) => {
    if (get().starting) return;   // 두 번 눌렀다
    const busy = baeBusyBlock(); if (busy) { toast(busy); return; }
    const plan = fixPlanOf(t); if (!plan.ready.ok) { toast(plan.ready.hint ?? '고칠 곳을 적어 주세요'); return; }
    // 그림을 보고 고칠 때의 '그리기 전에 보기'는 이 PC 에서 바로 만든 목록이다 (0원). 주문서부터면 PD 가 고친 주문서에서 멈춘다
    if (plan.route.by === 'picture' && get().reviewFirst && get().review !== t.key) { shownAt = Date.now(); set({ review: t.key }); return; }
    if (get().review === t.key && Date.now() - shownAt < READ_MS) return;
    if (!useBaeStore.getState().keyStatus?.hasKey) { toast('OpenAI 키가 아직 없어요. 관리자에게 키를 넣어 달라고 요청해 주세요.'); return; }
    set({ starting: true, review: null });
    try { await (plan.route.by === 'order' ? byOrder : byPicture)(t, plan, hook); } finally { set({ starting: false }); }
  },
}));

/** 고친 그림이 나왔다: 이번에 고른 범위를 풀고, 불러온 그림이었으면 내린다. */
useBaeMake.subscribe(({ job: j }, { job: was }) => {
  if (!j?.fix || j.phase !== 'done' || (was?.id === j.id && was.phase === 'done')) return;
  const { [j.fix.from]: gone, ...picked } = useBaeFix.getState().picked; if (gone) useBaeFix.setState({ picked });
  if (useBaeFix.getState().file?.key === j.fix.from) useBaeFix.setState({ file: null, fileOn: false });
});
/** 찍은 것이나 적은 말을 고치면, 보여 주던 말은 접는다. */
useBaeMarks.subscribe((s, was) => { const { review } = useBaeFix.getState(); if (review && s.books[review] !== was.books[review]) useBaeFix.setState({ review: null }); });
