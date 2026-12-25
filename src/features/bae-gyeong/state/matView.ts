/**
 * 재료 칸에 보일 것 (설계 5.3 '재료'). 지금 재료가 이 그림의 것이면 창 없이 바로 고치고(재료 창과 같은 상태), 아니면 그때의 재료를 보기만 하고 '이 재료로 이어서'.
 * 재료 창에서 하던 것 가운데 가끔 쓰는 것(비율 · 투시 · 부품 자르기 · 그림체 기준)은 '모두 보기'로 창을 연다.
 */
import { SKY, TIMES_BUILTIN, type PlaceId } from '@/shared/bae/order';
import { BAE_BASE_MAX } from '@/shared/bae/place';
import type { BaeJob } from '@/shared/bae/jobs';
import type { BaeFactView, BaeMatEditView, BaeMatPaneView } from '../home/benchTypes';
import { matSource } from './matSource';
import { pickBases, pickRefs } from './pickFor';
import { namePlace, placeAsk } from './placeName';
import { fixPlanOf, type BaeFixTarget } from './useBaeFix';
import { baeBoard, baeDraftFollows, baeNewRefs, baeResumeAsk, useBaeMake } from './useBaeMake';

const PLACES: readonly { id: PlaceId; label: string }[] = [{ id: 'auto', label: '자동' }, { id: 'interior', label: '실내' }, { id: 'exterior', label: '실외' }];
const TIMES = TIMES_BUILTIN.map((t) => ({ id: t.id, label: t.label, sky: SKY[t.id.replace(/flat$/, '')] ?? SKY.day, flat: t.id.endsWith('flat') }));
const LOOK_WHY = { angle: '다른 각도로 그린 그림이라 재료는 보기만 해요.', import: '', tool: '원래 그림의 재료예요. 여기서는 보기만 해요.' } as const;
const NONE: BaeMatPaneView = { edit: null, say: '', resume: null, onUndo: null };

/** 그림판에 지금 있는 러프. 판이 바뀔 때만 다시 찍고, 재료 창에서 그리는 동안에는 찍지 않는다. */
let shot = { rev: -1, url: '' };
export function roughShot(): string | null {
  const b = baeBoard(); if (!b.hasContent()) return null;
  if (shot.rev !== b.rev() && !(useBaeMake.getState().win && shot.url)) shot = { rev: b.rev(), url: b.previewDataUrl(480) };
  return shot.url;
}

/** 시간대를 바꿨을 때 그림에 얹어 볼 색 (0원). 낮에 그린 그림에만 얹는다: 밤 그림을 낮으로 바꾸는 것은 색만으로 보여 줄 수 없다. */
export function tintOf(t: BaeFixTarget): 'sunset' | 'night' | null {
  const { of, time } = useBaeMake.getState(); const was = of?.snap.time;
  if ((was !== 'day' && was !== 'dayflat') || !timeTurned(t)) return null;
  return time === 'sunset' ? 'sunset' : time === 'night' || time === 'nightflat' ? 'night' : null;
}
/** 시간대를 바꿨고, 이번에 그것까지 다시 그린다 (표시한 곳만이면 쓰지 않는다) */
const timeTurned = (t: BaeFixTarget) => fixPlanOf(t).changed.some((c) => c.field === 'time');

/** 재료 창과 같은 값과 동작. t = 이 재료로 그린 그림 (아직 그리지 않았으면 null) */
function editOf(jobId: string | null, t: BaeFixTarget | null, facts: BaeFactView[]): BaeMatEditView {
  const s = useBaeMake.getState(); const b = baeBoard(); const n = b.noteCount(); const fresh = new Set(jobId ? baeNewRefs(jobId).map((r) => r.id) : []);
  return {
    rough: { src: roughShot(), sub: n ? `빨간 메모 ${n}개` : '', onOpen: s.openBoard },
    refs: s.refs.map((r, i) => ({ id: String(r.id), src: r.src, alt: `참고 그림 ${i + 1}`, note: r.note, fresh: fresh.has(r.id) })), refMax: 4,
    onAddRefs: (files) => { void s.addRefs(files); }, onPickRefs: () => { void pickRefs(); }, onRefNote: (id, note) => s.setRefNote(Number(id), note), onRemoveRef: (id) => s.removeRef(Number(id)), onEditRef: (id) => s.openImgEdit('ref', Number(id)),
    placeName: s.placeName, placeAsk: placeAsk(s.bases), onPlaceName: s.setPlaceName, onPlaceNameDone: () => { if (jobId) void namePlace(jobId, useBaeMake.getState().placeName); },
    place: s.place, places: PLACES, onPlace: (id) => s.setPlace(id as PlaceId),
    time: s.time, times: TIMES, onTime: s.setTime, timeSay: !t || !timeTurned(t) ? '' : tintOf(t) ? '그림에는 색만 얹어 봤어요 (0원). 그리면 빛과 그림자까지 바뀌어요.' : '그리면 빛과 그림자까지 바뀌어요.',
    request: s.request, onRequest: s.setRequest,
    bases: s.bases.map((x, i) => ({ id: String(x.id), src: x.src, alt: `기준 배경 ${i + 1}`, note: x.note, parts: x.parts.length })), baseMax: BAE_BASE_MAX, lost: s.basesLost,
    onAddBases: (files) => { void s.addBases(files); }, onPickBases: () => { void pickBases(); }, onBaseNote: (id, note) => s.setBaseNote(Number(id), note), onRemoveBase: (id) => s.removeBase(Number(id)), onDropLost: s.dropLostBases,
    facts, onAll: () => s.openMaterial(),
  };
}

/** at: 'before' = 아직 그리지 않은 지금 작업 (지금 재료가 곧 이 그림의 것), 'busy' = PD 나 그림 모델이 하는 중, 'done' = 그림이 있거나 끝난 작업. */
export function matPaneView(q: { id: string; at: 'before' | 'busy' | 'done'; target: BaeFixTarget | null; rec: BaeJob | null; rows: readonly BaeJob[]; mine: boolean; facts: BaeFactView[] }): BaeMatPaneView {
  if (q.at === 'busy' || !q.mine) return NONE;
  if (q.at === 'before') return { ...NONE, edit: editOf(null, null, q.facts) };
  const s = useBaeMake.getState();
  if (baeDraftFollows(q.id)) return { ...NONE, edit: editOf(q.id, q.target, q.facts), onUndo: s.resumed ? () => { void s.undoResume(); } : null };
  if (!q.rec) return NONE;
  const src = matSource(q.rec, { of: s.of?.job ?? null, hasKit: true, byId: new Map(q.rows.map((r) => [r.id, r])) });
  if (src.kind === 'look') return { ...NONE, say: LOOK_WHY[src.why] };
  return { ...NONE, say: '이 그림을 그릴 때의 재료예요.', resume: { ask: baeResumeAsk() ? '재료 창에 아직 그리지 않은 것이 있어요. 이 그림의 재료로 바꿀까요? 바꾼 뒤에 되돌릴 수 있어요.' : '', busy: s.resuming, onGo: () => { void s.resumeFrom(q.id); } } };
}
