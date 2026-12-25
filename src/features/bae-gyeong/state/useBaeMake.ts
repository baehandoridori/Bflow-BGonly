/**
 * BAE경 만들기 흐름의 상태 (계획 14e 4장 · 8장): 재료 창 → 만드는 화면(주문서 쓰는 중) → 만드는 창 → 만드는 화면(그리는 중) → 작업판 결과.
 * - 그림판 엔진과 보낼 그림 캐시는 이 모듈이 붙잡는다: 창을 닫았다 열어도, 다른 메뉴에 다녀와도 그대로.
 * - PD · 그림 모델은 통로(메인 / 테스트 모드)가 부른다. 화면을 떠나도 작업은 계속되고, 끝나면 알림.
 * - 주문서가 재료와 맞는지(misfit) · 재료가 바뀌었는지(stale)는 HTML v0.4.11 의 규칙 그대로.
 * - 모델 이름 · 품질은 여기서 정하지 않는다 (메인이 설정 책장에서). 화면에는 이름표 글자만.
 * - 3단계 '같은 장소': 기준 배경(최대 3장 · 메모 · 부품 · 색 견본)과 '그린 뒤 색 맞춤'. 기울기나 색 맞춤이 있으면 그림이 온 뒤
 *   이 화면이 HTML finishPicture 대로 마무리해서(engines) 메인에 보낸다 (bae:draw-finish).
 * - 7단계 '다른 각도로': 각도 창이 만든 재료(drawAngle)로 같은 만드는 화면(그리는 중 · PD메모 읽는 중)을 띄우고, 결과는 작업판에 (kind 'angle').
 */
import { create } from 'zustand';
import { toast } from 'sonner';
import {
  RATIOS, TIERS, PERSPECTIVES, TIMES_BUILTIN, GUIDE_INITIAL, cameraSentence, currentPickIds, dirNotes, shownLibrary, carryList, effRatio, drawSizes,
  type BaeOrder, type GuideState, type PerspectiveId, type RatioId, type TierId, type StyleMode, type PlaceId, type LibEntry,
} from '@/shared/bae/order';
import { BAE_BASE_MAX, BAE_PLACE_MISFIT, baePlaceKey, baePlaceMisfits, baePlaceMode, baePlaceRecord, type BaePlaceBase, type BaePlacePart, type BaePlaceSwatches } from '@/shared/bae/place';
import { baeShareOf, type BaeInsetShare, type BaeJobSummary, type BaeVariant } from '@/shared/bae/jobs';
import { baeAutoSwatches, baeFinishPicture, baePlaceColors, type BaeFinished } from '../engines';
import { normalizeSrc } from '../make/board/image';
import { baeBaseSays, baeBasesFromDraft, baeBasesToDraft, baeBytesDataUrl, baeEmptySwatches, baePartsKey } from './baeBases';
import { baeCallKind, baeDrawKind, baeEditOf, baeFromOf, baeLabelOf, baeTitleOf, shouldAutoDraw } from './drawRecord';
import { benchPrefs } from './benchPrefs';
import { useBaeAfter } from './useBaeAfter';
import { markedFrom, peekMarks } from '../make/markImage';
import { useBaeMarks, type BaeInk, type BaeMarksSent } from './useBaeMarks';
import { useBaeReviews } from './useBaeReviews';
import { editRecord, marksText, type BaeEditRecord, type BaeMark } from '@/shared/bae/edit/marks';
import { baeMatChanges, baeMatSentence, type BaeMatChange, type BaeMatSnap } from '@/shared/bae/edit/materials';
import type { BaeEditDrawCall } from '@/shared/bae/edit/calls';
import { pictureName } from '../pick/pickModel';
import type { PickedPicture } from '../pick/usePick';
import { matJobOf, type FixJob } from './fixPlan';
import { draftNeedsAsk, matOwners, recordBox } from './matSource';
import { insetHere } from './insetHere';
import { useBaeLocal, useBaeTools } from './useBaeTools';
import { BAE_LIBRARY_DEFAULT } from '@/shared/bae/library';
import { BAE_DEFAULT_QUALITY, BAE_IMAGE_QUALITIES } from '@/shared/bae/imageChoice';
import type { BaeJob } from '@/shared/bae/jobs';
import { baeBaseIdOf, baePlaceNameOf } from '@/shared/bae/lineage';
import { BAE_ROUGH_SAME_MAX, baeGrayDiff, baeOrderFromRecord, baeRecordReviseBlock } from '@/shared/bae/order/fromRecord';
import type { BaeProgress } from '@/shared/bae/makeCalls';
import type { BaeAngleDrawCall } from '@/shared/bae/angle/calls';
import { baeAngleGw } from '../angleAccess';
import { createBoard, type Board } from '../make/board';
import { createInputsCache, prepareInputs, currentList, libThumbs, orderInputsOf, listPngBytes, type BaeInputs, type InputsSources } from '../make/inputs';
import { baeGw, useBaeStore } from '../useBaeStore';
import { withPlace } from './patchSummary';
import { useBaeJobs, visibleBaeJobs } from './useBaeJobs';
import { useAppStore } from '@/stores/useAppStore';

// ── 그림체 기준 그림 (앱 안 파일) ──
const LIB_URLS = import.meta.glob('../assets/library/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
export const baeLibSrc = (file: string) => LIB_URLS[`../assets/library/${file}`] ?? '';
export const BAE_STRIP_SRC = baeLibSrc('strip.jpg');

export type BaeMakePhase = 'ordering' | 'order-failed' | 'ordered' | 'revising' | 'drawing' | 'done' | 'failed' | 'stopped';
export interface BaeRef { id: number; src: string; note: string; img: HTMLImageElement; /** 만든 그림에서 고른 것이면 그 기록의 번호 */ jobId?: string | null; /** 파일이나 고른 그림의 이름 */ name?: string }
/** 결과 한 장 (지금 작업): 판(색 맞춤 · 노이즈 제거)을 바꾸면 url · variant 가 바뀐다. */
export interface BaeActiveResult {
  url: string; w: number; h: number; sec: number; costUsd: number | null; model: string;
  /** 색 맞춤으로 옮긴 면이 있어 켜고 끌 수 있음 (HTML altBlob) */
  hasLock: boolean; moved: number; variant: BaeVariant; noiseSec: number | null;
  /** 색 맞춤을 못 했을 때의 안내 (HTML finishPicture note) */
  note: string; tilt: number;
  /** 표시한 곳만 끼운 그림이 있으면 끼울 때 잰 몫 (%). 그 그림이 보이면 variant.alt 가 켜져 있다 */
  inset: BaeInsetShare | null;
  /** 고친 그림이면 PD 가 알아들은 말 */
  heard: string;
}
/** 다른 각도로 그리는 작업 (주문서 대신): 밑그림 · 결과 줄 이름 · 요약 줄 · 그림 크기 · 같은 공간 그림 수 · PD메모 상태. */
export interface BaeActiveAngle {
  rough: string; label: string; line: string; size: [number, number]; extra: number; parentJobId: string | null;
  /** 원래 그림과 보낸 같은 공간 그림 (1024 JPEG, 작업판 1 재료) */
  refs: string[];
  /** PD메모: null = 메모 없음, 'reading' = PD가 읽는 중, 'done' = 읽음, 'raw' = PD를 못 불러 메모를 그대로 넣음 */
  memo: 'reading' | 'done' | 'raw' | null;
}
export interface BaeActiveJob {
  id: string;
  kind: 'new' | 'same' | 'edit' | 'angle';
  /** 이 그림이 나온 그림 (고친 그림 · 다른 각도). 같은 장소는 그릴 때 첫 기준 배경으로 정한다 */
  parentJobId: string | null;
  /** 고친 그림이면 무엇을 고쳤는지 */
  edit: BaeEditRecord | null;
  createdAt: string;
  phase: BaeMakePhase;
  startedAt: number;
  order: BaeOrder | null;
  promptText: string;
  orderCostUsd: number | null;
  orderSec: number | null;
  inputs: BaeInputs | null;
  /** 만들 그림의 크기 (재료 창에서 비율을 바꿔도 지금 그리는 그림의 자리는 그대로) */
  size: [number, number];
  /** 지금까지 온 중간 그림 (온 차례대로, 다 그린 뒤에도 남는다). 안 오는 날도 있다 */
  partials: string[];
  /** 그림이 온 뒤 이 화면이 마무리하는 중이면 그 문구 ('기준 배경 색 맞추는 중') */
  finishing: string | null;
  result: BaeActiveResult | null;
  error: string | null;
  reviseError: string | null;
  revisions: string[];
  /** kind 'angle' 일 때만 */
  angle?: BaeActiveAngle | null;
  /** 그림이 다 된 때 (만드는 화면의 마무리 효과 · 작업판 결과가 처음 나타날 때) */
  doneAt?: number;
  /** 고치는 작업이면 고치기 전 그림과 이번에 보낸 것 */
  fix?: BaeFixRun | null;
  /** 지금 그림을 보고 고칠 때 PD 가 어디까지 했나 */
  memo?: BaeActiveAngle['memo'];
  /** 이 그림의 기록에 적은 요약 (이어서 고치면 무엇을 그린 그림인지 여기서 잇는다) */
  summary?: BaeJobSummary;
  /** 주문서가 오면 멈추지 않고 그림까지 이어서 가는 중 (찍어 둔 곳 고치기 · 바로 그리기) */
  going?: boolean;

}
/** 고치기 한 번: 고치기 전 그림(from · src)과 보낸 것. back = 그리기 전에 주문서에서 멈췄을 때 '다시 적기'로 돌아갈 작업 (null = 기록에서 고치던 것) */
export interface BaeFixRun { from: string; src: string; sent: BaeMarksSent; back?: BaeActiveJob | null }
/** 지금 PD 나 그림 모델을 기다리는 작업인지. 이어서 그리는 작업은 주문서가 온 뒤 그리기 시작할 때까지도 하는 중이다. */
export const baeWorking = (j: BaeActiveJob): boolean => j.phase === 'ordering' || j.phase === 'revising' || j.phase === 'drawing' || (j.phase === 'ordered' && !!j.going);
/** 찍어 둔 곳을 고칠 때 함께 가는 것: 새 작업의 번호, PD 에게 보여 줄 표시한 그림, 기록에 적을 고치기, 고치기 전 그림과 보낸 표시 */
interface FixWith { id: string; from: string; reviewImage: string | null; edit: BaeEditRecord; src: string; sent: BaeMarksSent }
/** 고치면서 주문서를 새로 쓸 때: 앞서 고친 것을 말로 이어 보낸다 */
interface FixFresh extends FixWith { carry: string[]; onStarted?(): void }
/** 지금 그림을 보고 고치기: cur = 보낸 지금 그림(원래 크기), follow = 지금 재료가 이 그림의 것이라 새 그림이 이어받는다 */
export interface BaeEditRun extends Omit<BaeFixRun, 'back'> { cur: Blob; size: [number, number]; follow: boolean; onStarted?(): void; onBack?(): void }
type Win = null | 'material' | 'board' | 'style' | 'parts' | 'imgedit' | 'denoise' | 'upscale' | 'angle' | 'layers';

interface MakeState {
  kind: 'new' | 'same';
  ratio: RatioId; tier: TierId; place: PlaceId; time: string; persp: PerspectiveId; request: string;
  /** 어디인가 (편의점 앞, 거실). 기록에서 모아 볼 때만 쓰고 PD 에게는 보내지 않는다 */
  placeName: string;
  refs: BaeRef[]; styleMode: StyleMode; manualPicks: string[]; carryOn: boolean;
  /** 기준 배경 (HTML state.bases, 최대 3장) */
  bases: BaePlaceBase[];
  /** 이어받은 재료에서 기준 배경을 되살리지 못했다: 다시 고르거나 빼기 전에는 전체를 다시 그리지 않는다 */
  basesLost: boolean;
  /** 그린 뒤 기준 배경 색으로 맞추기 (HTML settings.lockOn, 이 PC 에 기억) */
  lockOn: boolean;
  /** 부품 자르기 창에서 보고 있는 기준 배경 */
  partsAt: number;
  /** 그림 고치기 창에서 고치는 재료 그림 (재료 창의 레퍼런스 · 기준 배경을 누르면, 2026-11-27) */
  imgEdit: { kind: 'ref' | 'base'; id: number } | null;
  guide: GuideState; tilt: number; boardRev: number;
  /** 지금 재료(초안)가 어느 그림의 것인지: 그릴 때의 재료 모양과 그때의 그림판 판 (판이 그대로면 러프를 고치지 않은 것) */
  of: { job: string; snap: BaeMatSnap; rev: number } | null;
  /** 지난 그림의 재료를 이어받는 중 · 이어받아서 바꾸기 전으로 되돌릴 수 있다 */
  resuming: boolean; resumed: boolean;
  win: Win; winAuto: boolean; styleBack: Win;
  /** 그림판 창을 재료 창에서 열었다 (닫으면 그리로 돌아간다) */
  boardBack: boolean;
  job: BaeActiveJob | null;
  makingBig: boolean;
  showNotes: boolean;
  reviseText: string;
  message: { tone: 'error' | 'warn' | 'info'; text: string } | null;
  /** 찍어 둔 곳을 고치지 못한 까닭 (id = 고치려던 그림) */
  fixFail: { id: string; text: string } | null;
  /** 주문서가 오면 바로 그리기 (이 PC 가 기억한다) */
  autoDraw: boolean;
  submitting: boolean;
  viewVisible: boolean;
  /** 주문서가 다 됐는데 창이 저절로 뜨지 않은 것 (景 표시 · 작업판 버튼) */
  waitingCheck: boolean;
  /** 이 그림의 품질 · 그림 모델 (작업대 2 주문서 칸에서 고름, 이 PC 에 기억). imageModel null = 설정 책장의 모델 */
  quality: string;
  imageModel: string | null;
  /** 주문서가 막 다 된 때 (작업대 2 주문서 칸을 잠깐 빛나게) */
  orderDoneAt: number;
  // 동작
  openMaterial(kind?: 'new' | 'same'): void;
  closeWin(): void;
  /** 그림판 창 (설계 5.4): 지금 재료의 러프를 크게 그린다 */
  openBoard(): void;
  closeBoard(): void;
  openStyle(): void;
  backFromStyle(): void;
  set<K extends keyof MakeState>(k: K, v: MakeState[K]): void;
  setAutoDraw(on: boolean): void;
  setRequest(t: string): void;
  setPlace(p: PlaceId): void;
  setPlaceName(t: string): void;
  setTime(t: string): void;
  setPersp(p: PerspectiveId): void;
  setGuideUse(on: boolean): void;
  setRatio(r: RatioId): void;
  setTier(t: TierId): void;
  setQuality(q: string): void;
  setImageModel(m: string): void;
  setStyleMode(m: StyleMode): void;
  togglePick(id: string): void;
  addRefs(list: readonly (File | PickedPicture)[]): Promise<void>;
  setRefNote(id: number, note: string): void;
  removeRef(id: number): void;
  addBases(list: readonly (File | Blob | PickedPicture)[]): Promise<void>;
  setBaseNote(id: number, note: string): void;
  removeBase(id: number): void;
  /** 되살리지 못한 기준 배경 없이 하기 */
  dropLostBases(): void;
  /**
   * 이 그림의 재료로 이어서 (설계 5.3): 그릴 때 남긴 한 벌을 그대로 되살리고, 없으면 기록에 남은 그림과 글로. 지금 재료는 되돌릴 수 있게 들고 있는다.
   * 묻는 것은 화면이 한다 (baeResumeAsk). 열지 못하면 지금 재료를 건드리지 않는다.
   */
  resumeFrom(jobId: string): Promise<void>;
  undoResume(): Promise<void>;
  setLockOn(on: boolean): void;
  openParts(i?: number): void;
  backFromParts(): void;
  setParts(id: number, parts: BaePlacePart[]): void;
  setSwatches(id: number, sw: BaePlaceSwatches): void;
  resetSwatches(id: number): void;
  /** 그림 고치기 창 열기 · 재료 창으로 돌아가기 · 고친 그림 쓰기 (바꿨으면 참 — 새 번호를 받아 만들어 둔 재료 · 주문서가 다시 만들어진다) */
  openImgEdit(kind: 'ref' | 'base', id: number): void;
  backFromImgEdit(): void;
  applyImgEdit(blob: Blob, shapeChanged: boolean): Promise<boolean>;
  /** 같은 장소: 재료 창을 열고 이 그림들을 기준 배경으로. 앞의 기준 배경이 이미 그림이 됐으면 새것이 대신하고(두 장소가 섞이지 않게), 아직 그리지 않았으면 더하고 그렇다고 말한다. */
  openSame(list: readonly (Blob | PickedPicture)[]): Promise<void>;
  submitOrder(fix?: FixFresh): Promise<boolean>;
  revise(text?: string, fix?: FixWith): Promise<boolean>;
  /**
   * 작업대에서 보던 내 기록의 주문서를 이어받아 한국어로 고치기 (앱을 다시 켜서 작업이 기록이 된 뒤에도, 2026-11-23).
   * 새 작업으로 고쳐서 그 기록은 그대로 남는다. 재료는 지금 재료 창의 것. onStarted = 작업대가 새 작업을 보이게 (고치기를 기다리기 전에).
   */
  reviseRecord(rec: BaeJob, text?: string, onStarted?: () => void, fix?: FixWith): Promise<boolean>;
  /**
   * 찍어 둔 곳과 적은 말, 바꾼 재료로 주문서를 고치고 이어서 그린다 (단추 한 번). src = 고칠 그림, rec = 작업대에서 보는 기록이면 그 기록.
   * carry = 제 주문서가 없는 그림이라 새 주문서를 쓴다 (앞서 고친 말을 이어 보낸다). hold = 주문서에서 멈춰 보여 준다.
   * 주문서를 못 고치면 앞 그림으로 돌아가고(onBack) 까닭은 fixFail 에. 어느 쪽이 실패해도 찍은 것은 남고, 저절로 다시 부르지 않는다.
   */
  fixByOrder(p: { marks: readonly BaeMark[]; whole: string; ink?: BaeInk; src: string; rec?: BaeJob | null; changed?: readonly BaeMatChange[]; carry?: string[] | null; hold?: boolean; onStarted?(): void; onBack?(): void }): Promise<void>;
  /** 주문서에서 멈춘 고치기를 접고 앞 그림으로. 고치던 그림의 번호를 돌려준다 (멈춘 고치기가 아니면 null) */
  rewindFix(): string | null;
  /**
   * 지금 그림을 보고 고쳐 그린다 (설계 7.1). 표시한 곳만이면 이 PC 에서 끼운 뒤에 다 된 것으로 한다.
   * 못 그렸거나 그만뒀으면 앞 그림으로 돌아가고(onBack) 까닭은 fixFail 에. 끼우기만 못 했으면 새 그림은 남고, 다시 붙이는 데는 돈이 들지 않는다.
   */
  drawEdit(call: BaeEditDrawCall, run: BaeEditRun): Promise<void>;
  /** auto = 주문서에서 저절로 이어진 그리기 (열어 둔 창과 접어 둔 작업을 그대로 둔다) */
  draw(auto?: boolean): Promise<void>;
  /** 다른 각도로: 각도 창의 '이 각도로 그리기' (창은 부르는 쪽이 닫는다) */
  drawAngle(call: BaeAngleDrawCall): Promise<void>;
  stop(): Promise<void>;
  fold(): void;
  unfold(): void;
  backToMaterials(): void;
  setPrompt(t: string): void;
  dismissResult(): void;
}

const TIER_KEY = 'bae-gyeong.tier';
const readTier = (): TierId => { try { const v = localStorage.getItem(TIER_KEY); return v === 's' || v === 'm' || v === 'l' || v === 'x' ? v : 'm'; } catch { return 'm'; } };
const QUALITY_KEY = 'bae-gyeong.quality';
const readQuality = (): string => { try { const v = localStorage.getItem(QUALITY_KEY); return v && BAE_IMAGE_QUALITIES.some((q) => q.id === v) ? v : BAE_DEFAULT_QUALITY; } catch { return BAE_DEFAULT_QUALITY; } };
const MODEL_KEY = 'bae-gyeong.imageModel';
const readModel = (): string | null => { try { const v = localStorage.getItem(MODEL_KEY); return v && v.length <= 120 ? v : null; } catch { return null; } };
const LOCK_KEY = 'bae-gyeong.lockOn';
const readLock = (): boolean => { try { return localStorage.getItem(LOCK_KEY) !== 'false'; } catch { return true; } };

// ── 붙잡아 두는 것들 ──
let board: Board | null = null;
const cache = createInputsCache();
let refSeq = 0;
let baseSeq = 0;
let progressOff: (() => void) | null = null;
/** 기준 배경마다 엔진이 색 견본을 고른 부품 네모 (HTML b._pk) */
const swKeys = new Map<number, string>();
let placeSeq = 0;
let draftLoading: Promise<void> | null = null;
/** 재료 창을 '새 배경' · '같은 장소'로 열었다: 다음 주문서는 앞 작업과 상관없는 새 그림이다 */
let startedNew = false;
/** 그림이 나오지 않은 채 사라진 작업. 거기 찍어 둔 것은 다음 주문서가 이어받는다 (앱을 껐다 켜도 초안에 남는다) */
let lostPic: string | null = null;
/** 다음 주문서가 찍어 둔 것을 이어받을 작업: 아직 그림이 없는 지금 작업이거나, 그림 없이 사라진 작업 */
function openPic(): string | null {
  const j = useBaeMake.getState().job; if (j) return j.angle || j.phase === 'done' ? null : j.id;
  return useBaeJobs.getState().rows.some((r) => r.id === lostPic && r.status === 'done') ? null : lostPic;
}

export function baeBoard(): Board {
  if (board) return board;
  board = createBoard({
    onChange: () => { useBaeMake.setState({ boardRev: board!.rev() }); markStale(); scheduleDraftSave(); },
    onGuide: () => { const g = board!.guide(); useBaeMake.setState({ guide: { ...g } }); markStale(); scheduleDraftSave(); },
    onTilt: (t) => { useBaeMake.setState({ tilt: t }); markStale(); },
    onRatio: (r) => { if (useBaeMake.getState().ratio !== r) useBaeMake.setState({ ratio: r }); },
    onToast: (text) => toast(text),
  });
  board.setRatio(useBaeMake.getState().ratio);
  return board;
}

/** 지금 켜 둔 예시 (설정 책장 library.off 를 뺀 것) + 그림 주소 */
export function baeActiveLibrary(): Array<LibEntry & { src: string }> {
  const row = useBaeStore.getState().row('library');
  const off = Array.isArray((row?.value as { off?: unknown } | undefined)?.off) ? ((row!.value as { off: unknown[] }).off.filter((x) => typeof x === 'string') as string[]) : [];
  return BAE_LIBRARY_DEFAULT.filter((e) => !off.includes(e.id)).map((e) => ({ id: e.id, name: e.name, place: e.place, tod: e.tod, src: baeLibSrc(e.file ?? '') }));
}
function sources(): InputsSources {
  const s = useBaeMake.getState();
  return { board: baeBoard(), ratio: s.ratio, tier: s.tier, refs: s.refs.map((r) => ({ id: r.id, img: r.img, note: r.note })), styleSrc: BAE_STRIP_SRC, styleKey: 'default', photoLike: baeBoard().ui().photoLike,
    bases: s.bases };
}

/* ── 기준 배경 (HTML pushBase · autoSwatches · baseChanged · updatePlaceColors) ── */
function patchBase(id: number, fn: (b: BaePlaceBase) => BaePlaceBase) {
  useBaeMake.setState((s) => ({ bases: s.bases.map((b) => (b.id === id ? fn(b) : b)) }));
}
/** HTML updatePlaceColors: 그림판 '기준 배경 색'. 늦게 온 답은 버린다 (기준 배경이 그사이 바뀌었으면). */
function updatePlaceColors() {
  const seq = ++placeSeq; const bases = useBaeMake.getState().bases;
  if (!bases.length) { baeBoard().setPlaceColors([]); return; }
  void baePlaceColors(bases).then((list) => { if (seq === placeSeq) baeBoard().setPlaceColors(list); }).catch(() => undefined);
}
/** HTML baseChanged: 그림판 색 · 주문서 '재료가 바뀜' · 초안. quiet = 엔진이 견본만 골랐을 때 (기준 배경이 있으면 그래도 바뀐 것). */
function baseChanged() {
  updatePlaceColors();
  markStale();
  scheduleDraftSave();
}
/** HTML autoSwatches: 엔진이 고른 색 견본 (부품 안은 뺌). 실패하면 전에 고른 것을 두고, 없었으면 빈 목록. 그사이 부품이 바뀌었으면 버린다. */
function autoSwatches(id: number) {
  const b = useBaeMake.getState().bases.find((x) => x.id === id); if (!b) return;
  const key = baePartsKey(b.parts); swKeys.set(id, key);
  const apply = (auto: string[] | null) => {
    const now = useBaeMake.getState().bases.find((x) => x.id === id);
    if (!now || now.src !== b.src || swKeys.get(id) !== key) return;
    patchBase(id, (x) => ({ ...x, sw: { ...x.sw, auto: auto ?? x.sw.auto ?? [] } }));
    baseChanged();
  };
  void baeAutoSwatches(b).then((auto) => apply(auto), () => apply(null));
}
/** 파일이든 고르는 창에서 온 그림이든 같은 모양으로 */
const pictureOf = (v: Blob | PickedPicture) => ('blob' in v ? { blob: v.blob, from: { ...(v.jobId ? { jobId: v.jobId } : {}), ...(v.name ? { name: v.name } : {}) } } : { blob: v, from: { name: pictureName(v) } });
function pushBase(src: string, img: HTMLImageElement, from: { jobId?: string; name?: string }): BaePlaceBase {
  const b: BaePlaceBase = { id: ++baseSeq + Date.now(), src, w: img.naturalWidth || img.width, h: img.naturalHeight || img.height, note: '', parts: [], sw: baeEmptySwatches(), ...from };
  useBaeMake.setState((s) => ({ bases: [...s.bases, b], basesLost: false }));
  autoSwatches(b.id);
  return b;
}
const asFile = (b: File | Blob, name = 'base.png') => (b instanceof File ? b : new File([b], name, { type: b.type || 'image/png' }));
/** HTML misfit(): 주문서 속 그림 번호가 지금 재료와 맞지 않는 까닭 (없으면 ''). 기준 배경은 3단계. */
export function baeMisfit(): string {
  const s = useBaeMake.getState(); const o = s.job?.order; if (!o) return '';
  if (!baeBoard().hasContent()) return '러프가 비어 있어요. 러프를 다시 넣어주세요.';
  if (baePlaceMisfits(o.place, s.bases)) return BAE_PLACE_MISFIT;
  if (o.refIds.join(',') !== s.refs.map((r) => r.id).join(',')) return '참고 그림이 바뀌어서, 주문서 속 그림 번호가 지금 참고 그림과 맞지 않아요.\n\'주문서 만들기\'를 다시 눌러주세요. (설명 글만 고친 건 괜찮아요)';
  if (o.picks.length !== (pickIds() || []).length) return '그림체 예시 개수가 바뀌어서, 주문서 속 그림 번호가 지금 순서와 맞지 않아요.\n\'주문서 만들기\'를 다시 눌러주세요. (개수가 같으면 다른 예시로 바꿔 끼워도 돼요)';
  return '';
}
function pickIds(): string[] | null {
  const s = useBaeMake.getState();
  return currentPickIds(baePlaceMode(s.bases), s.styleMode, s.manualPicks, s.job?.order ?? null, baeActiveLibrary());
}
/** HTML orderStale(): 재료가 바뀌었는지 */
export function baeOrderStale(): boolean {
  const o = useBaeMake.getState().job?.order; if (!o) return false;
  return o.dirty || (pickIds() || []).join(',') !== o.picks.join(',');
}
function markStale() {
  scheduleDraftSave();
  const s = useBaeMake.getState(); const j = s.job;
  if (j?.order && !j.order.dirty && (j.phase === 'ordered' || j.phase === 'revising')) useBaeMake.setState({ job: { ...j, order: { ...j.order, dirty: true } } });
}
/* ── 초안 (HTML scheduleDraftSave): 재료 창의 러프 · 설명 · 고른 값을 이 PC 보관함에. 앱을 다시 켜도 이어서. ── */
let draftTimer = 0; let draftLoaded = false; let draftSaving = false; let draftAgain = false;
export function scheduleDraftSave(delay = 1500) {
  window.clearTimeout(draftTimer);
  draftTimer = window.setTimeout(() => { void saveDraftNow(); }, delay);
}
/** 지금 재료의 모양 (무엇을 바꿨는지 견줄 때: 그림은 번호와 그 그림에 적은 말로). */
function matSnap(): BaeMatSnap {
  const s = useBaeMake.getState();
  return { place: s.place, placeName: s.placeName.trim(), time: s.time, request: s.request, refs: s.refs.map((r) => String(r.id)), bases: s.bases.map((b) => String(b.id)),
    refSays: s.refs.map((r) => r.note.trim()), baseSays: s.bases.map(baeBaseSays),
    persp: cameraSentence({ persp: s.persp, guide: baeBoard().guide(), calib: 0, place: 'auto' }), style: s.styleMode === 'manual' ? s.manualPicks.join(' ') : 'auto' };
}
/** 지금 재료 한 벌: 초안으로도, 그림마다 남기는 재료 한 벌(kitSave)로도 이 모양 그대로 적는다. */
export async function draftBox(): Promise<{ data: unknown; images: Record<string, Uint8Array> }> {
  const b = baeBoard(); const s = useBaeMake.getState(); const rev = b.rev(); const d = await b.serialize();
  const images: Record<string, Uint8Array> = {};
  if (d.paint) images['board_paint.png'] = new Uint8Array(await d.paint.arrayBuffer());
  const bd = baeBasesToDraft(s.bases); Object.assign(images, bd.images);
  const data = { v: 1, board: { ...d, paint: d.paint ? 'board_paint.png' : null }, kind: s.kind, ratio: s.ratio, place: s.place, placeName: s.placeName, time: s.time, persp: s.persp, request: s.request,
    refs: s.refs.map((r) => ({ id: r.id, src: r.src, note: r.note, ...(r.jobId ? { jobId: r.jobId } : {}), ...(r.name ? { name: r.name } : {}) })), styleMode: s.styleMode, manualPicks: s.manualPicks, bases: bd.list, ...(s.basesLost ? { basesLost: true } : {}),
    of: s.of && { job: s.of.job, snap: s.of.snap, moved: rev !== s.of.rev } };
  return { data, images };
}
async function saveDraftNow() {
  if (!board) return; if (draftSaving) { draftAgain = true; return; }   // 저장하는 사이 바뀐 것은 끝난 뒤 한 번 더
  draftSaving = true;
  try {
    const { data, images } = await draftBox();
    await baeGw().draftSave({ data: { ...(data as object), marks: useBaeMarks.getState().books, marksOf: openPic(), reviews: useBaeReviews.getState().drafts }, images });
  } catch { /* 초안을 못 남겨도 그리는 일은 계속 */ } finally { draftSaving = false; if (draftAgain) { draftAgain = false; scheduleDraftSave(0); } }
}
/** 그림에 찍어 둔 번호와 적던 검수는 초안에 함께 담는다. 초안을 읽기 전에 적으면 앞의 초안을 덮으므로 다 읽은 뒤에. */
let marksReading = false;
const keepWords = () => { if (!marksReading) void readBaeDraft().then(() => scheduleDraftSave()); };
useBaeMarks.subscribe(keepWords); useBaeReviews.subscribe((now, was) => { if (now.drafts !== was.drafts) keepWords(); });
/** 이 PC 의 초안(재료 · 찍어 둔 번호 · 적던 검수)을 한 번 읽는다. 화면에 들어올 때 부른다. */
export function readBaeDraft(): Promise<void> { baeBoard(); return loadDraftOnce(); }
/** 이 그림의 재료 한 벌을 이 PC 의 그 작업 폴더에. 기다리지 않고, 못 남겨도 그리기는 계속한다. */
function keepKit(jobId: string, createdAt: string) {
  draftIs(jobId);
  scheduleDraftSave(); saveKit(jobId, createdAt);
}
function saveKit(jobId: string, createdAt: string) { void draftBox().then((kit) => baeGw().kitSave(jobId, createdAt, kit)).catch(() => undefined); }
/** 지금 재료는 이 그림의 것이다. 이어받기 전으로 돌아갈 일은 없다 (resumeFrom 은 이 뒤에 다시 적는다). */
function draftIs(jobId: string) { oldDraft = false; held = []; useBaeMake.setState({ of: { job: jobId, snap: matSnap(), rev: baeBoard().rev() }, resumed: false }); }
/** 어느 그림의 재료인지 적히지 않은 예전 초안 (v1.193 까지 저장한 것) */
let oldDraft = false; const looked = new Set<string>();
/** 이어받기 전의 재료들, 마지막 것이 맨 뒤. 잇달아 이어받아도 그리지 않은 러프로 거슬러 올라갈 수 있다 */
let held: Awaited<ReturnType<typeof draftBox>>[] = []; const HELD_MAX = 3;
const hasDraft = () => { const s = useBaeMake.getState(); return baeBoard().hasContent() || !!s.request.trim() || !!s.refs.length || !!s.bases.length; };
/** 이어받기 전에 물어야 하나: 아직 그리지 않은 것이 있다. */
export function baeResumeAsk(): boolean { return draftNeedsAsk({ hasContent: hasDraft(), of: useBaeMake.getState().of, rev: baeBoard().rev(), now: matSnap() }); }

/** 재료 한 벌을 그림판과 재료 칸에 얹는다 (초안 읽기 · 지난 그림의 재료 · 되돌리기가 같이 쓴다). 어느 그림의 것인지(of)는 부르는 쪽이 적는다. */
async function putBox(data: Record<string, any>, images: Record<string, Uint8Array>): Promise<void> {
  const b = baeBoard(); const paint = images['board_paint.png'];
  await b.restore({ ...data.board, paint: paint ? new Blob([paint as BlobPart], { type: 'image/png' }) : null });
  const refs: BaeRef[] = [];
  for (const r of (Array.isArray(data.refs) ? data.refs : []).slice(0, 4)) {
    if (typeof r?.src !== 'string') continue; const img = new Image(); img.src = r.src; await img.decode().catch(() => undefined);
    refs.push({ id: Number.isSafeInteger(r.id) ? r.id : ++refSeq + Date.now(), src: r.src, note: typeof r.note === 'string' ? r.note : '', img, ...(typeof r.jobId === 'string' ? { jobId: r.jobId } : {}), ...(typeof r.name === 'string' ? { name: r.name } : {}) });
  }
  const bases = baeBasesFromDraft(data.bases, images);
  useBaeMake.setState({ kind: data.kind === 'same' ? 'same' : 'new', ratio: RATIOS[data.ratio as RatioId] ? data.ratio : useBaeMake.getState().ratio,
    place: data.place ?? 'auto', placeName: typeof data.placeName === 'string' ? data.placeName : '', time: data.time ?? 'day', persp: data.persp ?? 'auto', request: typeof data.request === 'string' ? data.request : '',
    refs, bases, basesLost: data.basesLost === true, partsAt: 0, styleMode: data.styleMode === 'manual' ? 'manual' : 'auto', manualPicks: Array.isArray(data.manualPicks) ? data.manualPicks.slice(0, 2) : [],
    guide: b.guide(), tilt: b.tilt(), boardRev: b.rev() });
  for (const x of bases) { if (x.sw.auto) swKeys.set(x.id, baePartsKey(x.parts)); else autoSwatches(x.id); }
  updatePlaceColors(); markStale();
}
/** 한 벌에 적힌 '어느 그림의 재료인가' (얹은 뒤에 부른다). */
const ofBox = (data: Record<string, any>): MakeState['of'] => (data.of && typeof data.of.job === 'string' && data.of.snap ? { job: data.of.job, snap: data.of.snap as BaeMatSnap, rev: data.of.moved ? -1 : baeBoard().rev() } : null);

/** 기록에 남은 재료 그림 한 장: 이 PC 의 파일부터, 없으면 서버의 미리보기. */
async function pieceOf(jobId: string, name: string, url: string): Promise<Uint8Array | null> {
  const own = await baeGw().localFile(jobId, name).catch(() => null); if (own) return own;
  try { const r = await fetch(url); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; } catch { return null; }
}
/** 한 벌이 없는 그림: 기록에 남은 그림과 글로 되살린다. 러프를 열지 못하면 null. */
async function openRecord(j: BaeJob): Promise<{ data: Record<string, any>; images: Record<string, Uint8Array> } | null> {
  const { data, imageUrls, lost } = recordBox(j); const box = data as Record<string, any>; const images: Record<string, Uint8Array> = {};
  await Promise.all(Object.entries(imageUrls).map(async ([name, url]) => { const b = await pieceOf(j.id, name, url); if (b) images[name] = b; }));
  if (box.board.bg) {
    const rough = images['rough.jpg']; if (!rough) return null; let src = baeBytesDataUrl(rough, 'jpg');
    if (box.board.tilt) {   // 기록의 러프는 수평으로 돌려 보낸 것이다: 그림판의 자리로 되돌린다
      const flat = await baeFinishPicture(new Blob([rough as BlobPart], { type: 'image/jpeg' }), drawSizes(box.ratio, (j.summary.tier as TierId | undefined) ?? 'm', box.board.tilt), null, false);
      src = baeBytesDataUrl(new Uint8Array(await flat.blob.arrayBuffer()), 'png');
    }
    box.board.bg = { ...box.board.bg, src };
  }
  box.refs = box.refs.flatMap((r: { src: string }) => (images[r.src] ? [{ ...r, src: baeBytesDataUrl(images[r.src], 'jpg') }] : []));
  box.bases = await Promise.all(box.bases.filter((b: { file: string }) => images[b.file]).map(async (b: { file: string }) => {
    const bmp = await createImageBitmap(new Blob([images[b.file] as BlobPart], { type: 'image/jpeg' })); const { width: w, height: h } = bmp; bmp.close(); return { ...b, id: ++baseSeq + Date.now(), w, h };
  }));
  return { data: { ...box, basesLost: !!lost }, images };
}
/** 예전 초안을 처음 쓸 때 한 번: 보는 기록의 재료와 같으면 그 그림의 것으로 적는다. */
export async function baeAdoptDraft(rec: BaeJob): Promise<void> {
  baeBoard(); await loadDraftOnce(); if (!oldDraft || useBaeMake.getState().of || looked.has(rec.id)) return;
  looked.add(rec.id); const rev = baeBoard().rev();
  if (await baeDraftVsRecord(rec) === 'same' && oldDraft && !useBaeMake.getState().of && baeBoard().rev() === rev) { draftIs(rec.id); scheduleDraftSave(); }
}
function loadDraftOnce(): Promise<void> {
  if (!draftLoading) draftLoading = loadDraft();
  return draftLoading;
}
async function loadDraft() {
  if (draftLoaded) return; draftLoaded = true;
  try {
    const d = await baeGw().draftLoad(); const data = d?.data as Record<string, any> | null | undefined;
    marksReading = true; try { useBaeMarks.getState().restore(data?.marks); useBaeReviews.getState().restore(data?.reviews); } finally { marksReading = false; }
    if (typeof data?.marksOf === 'string') lostPic = data.marksOf;
    if (!data || data.v !== 1 || !board || board.hasContent() || useBaeMake.getState().bases.length) return;
    await putBox(data, d!.images); useBaeMake.setState({ of: ofBox(data) }); oldDraft = data.of === undefined;
  } catch { /* 초안이 깨졌으면 빈 재료로 */ }
}

let fixBusy = false;   // 고치기 시작했다 (fixByOrder · drawEdit 는 한 번에 하나)
let fixBack: BaeActiveJob | null = null;   // 고치지 못하면 돌아갈 작업
const runOf = (f: Omit<BaeFixRun, 'back'>): BaeFixRun => ({ from: f.from, src: f.src, sent: f.sent });
/** 막 그려진 그림: 판을 바꾼 적도, 끼운 것도 없다 */
const FRESH: BaeActiveResult = { url: '', w: 0, h: 0, sec: 0, costUsd: null, model: '', hasLock: false, moved: 0, variant: { alt: false, noise: false }, noiseSec: null, note: '', tilt: 0, inset: null, heard: '' };
/** 기다리는 사이 그대로인가: 그만뒀거나(going 이 꺼짐) 다른 걸음 · 다른 작업으로 넘어갔으면 거짓. await 뒤에는 이것부터 본다. */
function onIt(j: BaeActiveJob): boolean { const now = useBaeMake.getState().job; return !!now && now.id === j.id && now.phase === j.phase && !now.going === !j.going; }
/** 주문서에서 멈추지 않고 이어서 그린다. 그리기 시작하지 못했으면(재료가 어긋남 · 그만둠) 거짓이고, 작업은 주문서 칸에서 기다린다. */
async function drawOn(): Promise<boolean> {
  const id = useBaeMake.getState().job?.id;
  const mark = (going: boolean) => { const j = useBaeMake.getState().job; if (j && j.id === id && !!j.going !== going) useBaeMake.setState({ job: { ...j, going } }); };
  mark(true); try { await useBaeMake.getState().draw(true); } finally { mark(false); }
  return useBaeMake.getState().job?.id !== id || useBaeMake.getState().job?.phase !== 'ordered';
}
/** HTML snapAll: PD 를 기다리는 동안 재료가 바뀌었는지 보는 사진 */
function snapAll(): string {
  const s = useBaeMake.getState(); const b = baeBoard();
  return JSON.stringify([b.rev(), b.guide(), s.ratio, s.refs.map((r) => [r.id, r.note]), s.styleMode, s.manualPicks, s.request, s.place, s.time, s.persp, 0, baePlaceKey(s.bases), s.bases.map((x) => x.note), b.tilt()]);
}
/** 지금 PD 나 그림 모델을 기다리는 작업이 있으면 그 까닭 ('' = 없음). */
export function baeBusyBlock(): string {
  const j = useBaeMake.getState().job;
  return j && baeWorking(j) ? '지금 하던 작업이 끝나면 다시 눌러 주세요.' : '';
}
/** 작업대에서 보는 내 기록의 주문서를 지금 고칠 수 없는 까닭 ('' = 고칠 수 있음). */
export function baeRecordEditBlock(rec: BaeJob): string { return baeRecordReviseBlock(rec) || baeBusyBlock(); }

export type BaeDraftMatch = 'same' | 'differs' | 'empty';

/**
 * 기록의 주문서를 고치기 전에: 재료 창(이 PC 초안)이 그 그림 때 재료와 같은지. 설명 · 비율 · 레퍼런스 수 · 기준 배경 수를 보고,
 * 러프는 기록의 러프 미리보기와 작게 줄여 견준다. 그림을 못 읽으면 글로 본 것만 믿는다 (주의 글을 틀리게 띄우지 않게).
 */
export async function baeDraftVsRecord(rec: BaeJob): Promise<BaeDraftMatch> {
  baeBoard(); await loadDraftOnce();
  const s = useBaeMake.getState(); const sm = rec.summary ?? {};
  if (!board || !board.hasContent()) return 'empty';
  if ((sm.request ?? '').trim() !== s.request.trim()) return 'differs';
  if (sm.ratio && sm.ratio !== s.ratio) return 'differs';
  if ((Array.isArray(sm.refNotes) ? sm.refNotes.length : 0) !== s.refs.length) return 'differs';
  if ((sm.base ? (Array.isArray(sm.base.notes) ? sm.base.notes.length : Number(sm.base.n) || 0) : 0) !== s.bases.length) return 'differs';
  const recRough = rec.images?.rough; if (!recRough) return 'same';
  try {
    const inp = await prepareInputs(sources(), cache); if (!inp) return 'empty';
    const [a, b] = await Promise.all([tinyGray(inp.rough.small), tinyGray(recRough)]);
    return baeGrayDiff(a, b) <= BAE_ROUGH_SAME_MAX ? 'same' : 'differs';
  } catch { return 'same'; }
}
/** 그림을 96×54 회색으로 (0~1). */
async function tinyGray(src: string): Promise<Float32Array> {
  const bmp = await createImageBitmap(await (await fetch(src)).blob());
  const W = 96; const H = 54; const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); if (!g) { bmp.close(); throw new Error('그림판을 못 만들었어요'); }
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(bmp, 0, 0, W, H); bmp.close();
  const d = g.getImageData(0, 0, W, H).data; const out = new Float32Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
  return out;
}
/* ── 지금 재료(초안)가 어느 그림의 것인지 (설계 5.3): 그 그림을 고칠 때만 '바꾼 재료'를 센다 ── */
/** 부모를 따라 올라갈 때 보는 한 줄: 지금 작업이면 그것, 아니면 내 기록. */
export function baeLineOf(id: string): FixJob | null {
  const j = useBaeMake.getState().job; if (j?.id === id) return { id, parentJobId: j.parentJobId, summary: j.edit ? { edit: j.edit } : {} };
  const { rows, details } = useBaeJobs.getState(); return rows.find((r) => r.id === id) ?? details[id] ?? null;
}
/** 지금 재료가 이 그림의 것인가 (그림을 보고 고친 그림은 부모의 재료를 쓴다). */
export function baeDraftFollows(jobId: string): boolean { const { of } = useBaeMake.getState(); return !!of && matJobOf(jobId, of.job, baeLineOf) === of.job; }
/** 이 그림을 그린 뒤로 바꾼 재료. */
export function baeDraftChanges(jobId: string): BaeMatChange[] {
  const { of } = useBaeMake.getState(); return of && baeDraftFollows(jobId) ? baeMatChanges(of.snap, matSnap(), baeBoard().rev() !== of.rev) : [];
}
/** 이 그림을 그린 뒤로 새로 넣었거나 적은 말을 고친 참고 그림. 말을 지우기만 한 것은 다시 보낼 까닭이 없다. */
export function baeNewRefs(jobId: string): BaeRef[] {
  const { of, refs } = useBaeMake.getState(); if (!of || !baeDraftFollows(jobId)) return []; const { refs: had, refSays } = of.snap;
  return refs.filter((r) => { const i = had.indexOf(String(r.id)); const say = r.note.trim(); return i < 0 || (!!say && !!refSays && refSays[i] !== say); });
}
const uuid = () => crypto.randomUUID();
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** 보낸 그림의 지문 (SHA-256 앞 16자): 같은 러프로 그린 그림끼리 알아본다. */
async function printOf(png: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', png as BufferSource));
  return Array.from(h.subarray(0, 8), (v) => v.toString(16).padStart(2, '0')).join('');
}

/** 중간 그림을 보이기 전에: 기울인 컷은 다 그린 그림과 같은 자리로 돌려 자르고, 표시한 곳만 고칠 때는 그 자리에만 비춘다. 온 차례대로 하나씩, 못 한 장은 버린다. */
let partialCut: { jobId: string; make(b: Blob): Promise<Blob> } | null = null; let cutting: Promise<unknown> = Promise.resolve();
function addPartial(jobId: string, src: string) {
  const put = (url: string) => {
    const j = useBaeMake.getState().job;
    if (j && j.id === jobId && j.phase === 'drawing') useBaeMake.setState({ job: { ...j, partials: [...j.partials, url] } });
  };
  const cut = partialCut?.jobId === jobId ? partialCut.make : null;
  if (!cut) { put(src); return; }
  cutting = cutting.then(async () => put(URL.createObjectURL(await cut(await (await fetch(src)).blob())))).catch(() => undefined);
}

function ensureProgress() {
  if (progressOff) return;
  try {
    progressOff = baeGw().onProgress((p: BaeProgress) => {
      const j = useBaeMake.getState().job;
      if (!j || j.id !== p.jobId || j.phase !== 'drawing') return;
      // PD 가 메모(다른 각도) · 고칠 곳(고쳐 그리기)을 읽는 중 → 읽음 · 그대로 넣음
      const { memo } = p;
      if (memo) useBaeMake.setState({ job: j.angle ? { ...j, angle: { ...j.angle, memo } } : { ...j, memo } });
      if (p.partial) addPartial(p.jobId, p.partial.dataUrl);
    });
  } catch { /* 통로가 아직 없으면 다음에 */ }
}

function notifyDone(title: string, body: string) {
  const s = useBaeMake.getState();
  const away = !s.viewVisible || document.hidden;
  if (!away) return;
  toast(title, { description: body, action: { label: 'BAE경 보기', onClick: () => useAppStore.getState().setView('bae-gyeong') } });
  try { (window as unknown as { electronAPI?: { showNativeNotification?: (t: string, b: string) => unknown } }).electronAPI?.showNativeNotification?.(title, body); } catch { /* 알림이 안 돼도 작업은 끝났다 */ }
}

/** 그림이 다 됐다: 알리고, 고른 대로 이어서 한다. '끝나면 이어서'가 시작하는 곳은 여기 하나다. */
function drawn(jobId: string, title: string, say: string, ratio: RatioId | null, edit: BaeEditRecord | null, r: BaeActiveResult) {
  notifyDone(say, 'BAE경에서 결과를 확인해 주세요.');
  scheduleDraftSave();   // 그림이 나왔으니 찍어 둔 것을 넘겨줄 작업이 아니다 (marksOf)
  void useBaeJobs.getState().load();
  const { job } = useBaeMake.getState(); const from = job?.id === jobId ? job.fix?.from ?? null : null;
  void useBaeAfter.getState().start({ jobId, title, w: r.w, h: r.h, ratio, variant: r.variant, hasLock: r.hasLock, scope: edit?.scope ?? null, from });
}

export const useBaeMake = create<MakeState>((set, get) => ({
  kind: 'new', ratio: '16:9', tier: readTier(), place: 'auto', placeName: '', time: 'day', persp: 'auto', request: '',
  refs: [], styleMode: 'auto', manualPicks: [], carryOn: true, bases: [], basesLost: false, lockOn: readLock(), partsAt: 0, imgEdit: null,
  guide: { ...GUIDE_INITIAL }, tilt: 0, boardRev: 0, of: null, resuming: false, resumed: false,
  win: null, winAuto: false, styleBack: null, boardBack: false,
  job: null, makingBig: true, showNotes: true, reviseText: '', message: null, fixFail: null, autoDraw: benchPrefs.get('autoDraw'), submitting: false, viewVisible: false, waitingCheck: false,
  quality: readQuality(), imageModel: readModel(), orderDoneAt: 0,

  set: (k, v) => set({ [k]: v } as Partial<MakeState>),
  setAutoDraw: (on) => { benchPrefs.set('autoDraw', on); set({ autoDraw: on }); },
  openMaterial: (kind) => {
    ensureProgress(); baeBoard();
    // '새 배경 만들기'로 열면 지금 재료는 어느 그림의 것도 아니다 (초안을 처음 읽는 중이면 다 읽은 뒤에)
    void loadDraftOnce().then(() => { if (kind) { oldDraft = false; held = []; set({ of: null, resumed: false, basesLost: false, placeName: '' }); } });
    if (kind) startedNew = true;
    set({ win: 'material', winAuto: false, kind: kind ?? get().kind, message: null });
  },
  openBoard: () => { baeBoard(); void loadDraftOnce(); set((s) => ({ boardBack: s.win === 'material', win: 'board', winAuto: false })); },
  closeBoard: () => { scheduleDraftSave(0); set((s) => ({ win: s.boardBack ? 'material' : null })); },
  closeWin: () => { const w = get().win; if (w === 'material' || w === 'parts' || w === 'imgedit') scheduleDraftSave(0); startedNew = false; set({ win: null, winAuto: false, imgEdit: null }); },
  openStyle: () => set((s) => ({ styleBack: s.win === 'material' ? 'material' : null, win: 'style', winAuto: false })),
  backFromStyle: () => set((s) => ({ win: s.styleBack, styleBack: null })),
  setRequest: (t) => { set({ request: t }); markStale(); },
  setPlace: (p) => { set({ place: p }); markStale(); },
  setPlaceName: (t) => { set({ placeName: t }); scheduleDraftSave(); },
  setTime: (t) => { set({ time: t }); markStale(); },
  setPersp: (p) => { if (get().persp === p) return; set({ persp: p }); baeBoard().setGuideType(p); markStale(); },
  setGuideUse: (on) => { baeBoard().setGuideParam('use', on); },
  setRatio: (r) => {
    if (!RATIOS[r]) return;
    set({ ratio: r }); baeBoard().setRatio(r);
    // HTML syncRatioInPrompt: 영어 주문서의 비율 글자를 새 비율로
    const j = get().job;
    if (j?.order) { const p = j.promptText.replace(/Aspect ratio\s*\d+(?:\.\d+)?\s*:\s*\d+(?:\.\d+)?/gi, () => 'Aspect ratio ' + effRatio(r, get().tier, baeBoard().tilt())); set({ job: { ...j, promptText: p } }); }
    markStale();
  },
  setTier: (t) => {
    set({ tier: t }); try { localStorage.setItem(TIER_KEY, t); } catch { /* 기억 못 해도 된다 */ }
    const j = get().job;   // 크기는 주문서를 다시 쓰지 않는다 (0원). 비율 글자만 (기울기일 때 달라짐).
    if (j?.order) { const p = j.promptText.replace(/Aspect ratio\s*\d+(?:\.\d+)?\s*:\s*\d+(?:\.\d+)?/gi, () => 'Aspect ratio ' + effRatio(get().ratio, t, baeBoard().tilt())); set({ job: { ...j, promptText: p } }); }
  },
  setQuality: (q) => { if (!BAE_IMAGE_QUALITIES.some((x) => x.id === q)) return; set({ quality: q }); try { localStorage.setItem(QUALITY_KEY, q); } catch { /* 기억 못 해도 된다 */ } },
  setImageModel: (m) => { set({ imageModel: m }); try { localStorage.setItem(MODEL_KEY, m); } catch { /* 기억 못 해도 된다 */ } },
  setStyleMode: (m) => { set({ styleMode: m }); markStale(); },
  togglePick: (id) => {
    const cur = get().manualPicks;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].slice(-2);   // 세 번째를 고르면 먼저 고른 것이 빠짐
    set({ manualPicks: next, styleMode: 'manual' }); markStale();
  },
  addRefs: async (list) => {
    await loadDraftOnce(); const room = 4 - get().refs.length;
    const picked = list.map(pictureOf).filter((p) => /^image\/(png|jpeg|webp|gif|bmp)$/.test(p.blob.type)).slice(0, Math.max(0, room));
    if (!picked.length) { if (room <= 0) toast('참고 그림은 4장까지 넣을 수 있어요'); return; }
    const added: BaeRef[] = [];
    for (const p of picked) {
      try { const { src, img } = await normalizeSrc(asFile(p.blob)); added.push({ id: ++refSeq + Date.now(), src, note: '', img, ...p.from }); } catch (e) { toast(msg(e)); }
    }
    set((s) => ({ refs: [...s.refs, ...added].slice(0, 4) })); markStale();
  },
  setRefNote: (id, note) => { set((s) => ({ refs: s.refs.map((r) => (r.id === id ? { ...r, note } : r)) })); markStale(); },
  removeRef: (id) => { set((s) => ({ refs: s.refs.filter((r) => r.id !== id) })); markStale(); },

  addBases: async (list) => {
    await loadDraftOnce();
    for (const { blob: f, from } of list.map(pictureOf)) {
      if (get().bases.length >= BAE_BASE_MAX) { toast(`기준 배경은 ${BAE_BASE_MAX}장까지 넣을 수 있어요`); break; }
      if (f.type && !/^image\//.test(f.type)) continue;
      try { const { src, img } = await normalizeSrc(asFile(f)); pushBase(src, img, from); } catch (e) { toast(msg(e)); }
    }
    baseChanged();
  },
  setBaseNote: (id, note) => { patchBase(id, (b) => ({ ...b, note })); markStale(); },
  removeBase: (id) => { swKeys.delete(id); set((s) => ({ bases: s.bases.filter((b) => b.id !== id), partsAt: 0 })); baseChanged(); },
  dropLostBases: () => { set({ basesLost: false }); scheduleDraftSave(); },
  resumeFrom: async (jobId) => {
    const stop = () => { const why = baeBusyBlock(); if (why) toast(why); return !!why; };
    if (get().resuming || stop()) return;
    set({ resuming: true });
    try {
      baeBoard(); await loadDraftOnce(); const byId = new Map(visibleBaeJobs(useBaeJobs.getState()).map((r) => [r.id, r])); const shown = byId.get(jobId); if (!shown) return;
      const list = matOwners(shown, byId); let from = list[list.length - 1]; let got: Awaited<ReturnType<typeof openRecord>> = null;
      for (const j of list) { const kit = await baeGw().kitLoad(j.id).catch(() => null); if (kit?.data) { got = { data: kit.data as Record<string, any>, images: kit.images }; from = j; break; } }
      got ??= await openRecord(from);
      if (!got) { toast.error('이 그림의 러프를 열지 못했어요. 인터넷이 되는지 보고 다시 눌러 주세요.'); return; }
      // 이어받은 채 손대지 않은 재료는 그 그림에 그대로 있다: 들고 있던 것을 두고 이것까지 들지는 않는다
      const was = held; const before = hasDraft() && (!was.length || baeResumeAsk()) ? await draftBox() : null; if (stop()) return;   // 여는 사이 그리기 시작했다
      const { time } = shown.summary ?? {};   // 고치면서 바꾼 시간대와 이름은 보고 있는 그림의 것이다 (이름은 기준에서 물려받은 것까지)
      await putBox({ ...got.data, ...(time ? { time } : {}), placeName: baePlaceNameOf(jobId, byId) ?? '' }, got.images);
      draftIs(from.id); held = (before ? [...was, before] : was).slice(-HELD_MAX); set({ resumed: !!held.length }); scheduleDraftSave();
    } catch (e) { toast.error(msg(e)); } finally { set({ resuming: false }); }
  },
  undoResume: async () => {
    const was = held[held.length - 1]; const why = baeBusyBlock(); if (why) { toast(why); return; }
    if (!was || get().resuming) return;
    set({ resuming: true });
    try { const data = was.data as Record<string, any>; await putBox(data, was.images); held = held.slice(0, -1); set({ of: ofBox(data), resumed: !!held.length }); scheduleDraftSave(); } finally { set({ resuming: false }); }
  },
  setLockOn: (on) => {
    set({ lockOn: on }); try { localStorage.setItem(LOCK_KEY, on ? 'true' : 'false'); } catch { /* 기억 못 해도 된다 */ }
    toast(on ? '그린 뒤 기준 배경 색으로 맞춰요' : '색 맞춤을 껐어요. GPT가 그린 색 그대로 둬요');
  },
  openParts: (i = 0) => { const n = get().bases.length; if (!n) return; set({ win: 'parts', winAuto: false, partsAt: Math.max(0, Math.min(n - 1, i)) }); },
  backFromParts: () => {
    // HTML Parts.done: 부품이 바뀐 기준 배경은 색 견본을 다시 고른다 (견본은 부품 안을 빼고 고르므로)
    for (const b of get().bases) if (swKeys.get(b.id) !== baePartsKey(b.parts)) autoSwatches(b.id);
    set({ win: 'material', winAuto: false }); baseChanged();
  },
  setParts: (id, parts) => { patchBase(id, (b) => ({ ...b, parts })); markStale(); },
  setSwatches: (id, sw) => { patchBase(id, (b) => ({ ...b, sw })); baseChanged(); },
  resetSwatches: (id) => { swKeys.delete(id); patchBase(id, (b) => ({ ...b, sw: baeEmptySwatches() })); autoSwatches(id); },
  openImgEdit: (kind, id) => {
    const s = get();
    if (kind === 'ref' ? !s.refs.some((r) => r.id === id) : !s.bases.some((b) => b.id === id)) return;
    set({ win: 'imgedit', winAuto: false, imgEdit: { kind, id } });
  },
  backFromImgEdit: () => set({ win: 'material', winAuto: false, imgEdit: null }),
  applyImgEdit: async (blob, shapeChanged) => {
    const at = get().imgEdit; if (!at) return false;
    const gone = () => { toast('고치던 그림이 재료 창에서 빠졌어요'); get().backFromImgEdit(); return false; };
    try {
      const { src, img } = await normalizeSrc(asFile(blob, 'edit.png'));
      const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      let dropped = 0;
      // 새 번호를 준다: 만들어 둔 재료(작은 그림)와 주문서 속 그림 번호가 옛 그림을 가리키지 않게 (inputsKey · baePlaceKey 가 번호로 본다)
      if (at.kind === 'ref') {
        if (!get().refs.some((r) => r.id === at.id)) return gone();
        const id = ++refSeq + Date.now();
        set((s) => ({ refs: s.refs.map((r) => (r.id === at.id ? { ...r, id, src, img } : r)) }));
        markStale();
      } else {
        const old = get().bases.find((b) => b.id === at.id); if (!old) return gone();
        dropped = shapeChanged ? old.parts.length : 0;
        const nb: BaePlaceBase = { ...old, id: ++baseSeq + Date.now(), src, w, h, parts: shapeChanged ? [] : old.parts, sw: { auto: null, off: old.sw.off, add: old.sw.add } };
        swKeys.delete(old.id);
        set((s) => ({ bases: s.bases.map((b) => (b.id === old.id ? nb : b)) }));
        autoSwatches(nb.id); baseChanged();
      }
      set({ win: 'material', winAuto: false, imgEdit: null });
      toast(dropped ? `고친 그림으로 바꿨어요. 부품 ${dropped}개는 지웠으니 다시 잘라 주세요` : '고친 그림으로 바꿨어요');
      return true;
    } catch (e) { toast(msg(e) || '고친 그림을 넣지 못했어요'); return false; }
  },
  openSame: async (list) => {
    await loadDraftOnce(); const keep = baeResumeAsk();   // 창을 열면 지금 재료는 어느 그림의 것도 아니게 되므로 먼저 묻는다
    get().openMaterial('same'); const was = get().bases; const at = (x: Blob | PickedPicture) => ('blob' in x ? x.jobId : null);
    if (!keep) for (const b of was) if (!list.some((x) => at(x) && at(x) === b.jobId)) get().removeBase(b.id);
    await get().addBases(list.filter((x) => !at(x) || !was.some((b) => b.jobId === at(x))));
    if (keep && was.length && get().bases.length > was.length) toast('고르던 기준 배경에 더했어요. 다른 장소를 그리려면 앞의 것을 빼 주세요');
  },

  submitOrder: async (fix) => {
    const s = get(); const b = baeBoard();
    const no = (tone: 'error' | 'warn', text: string) => { set({ submitting: false, ...(fix ? { fixFail: { id: fix.from, text } } : { message: { tone, text } }) }); return false; };
    if (s.submitting || (s.job && baeWorking(s.job))) { toast('지금 하던 작업이 끝나면 다시 눌러 주세요'); return false; }
    if (!b.hasContent()) return no('warn', '러프를 먼저 그리거나 넣어주세요');
    const key = useBaeStore.getState().keyStatus;
    if (!key?.hasKey) return no('error', 'OpenAI 키가 아직 없어요. 관리자에게 키를 넣어 달라고 요청해 주세요.');
    ensureProgress();
    set({ submitting: true, message: null });
    let inp: BaeInputs | null;
    try { inp = await prepareInputs(sources(), cache); } catch (e) { return no('error', msg(e)); }
    if (!inp) return no('warn', '러프를 먼저 그리거나 넣어주세요');
    const lib = baeActiveLibrary(); const oi = orderInputsOf(inp);
    const shown = shownLibrary(oi, s.styleMode, lib, s.manualPicks) as Array<LibEntry & { src: string }>;
    const thumbs = await libThumbs(shown, cache).catch(() => ({}));
    const prev = s.job?.order ?? null;
    const carry = fix ? fix.carry : s.carryOn && prev ? carryList(prev, inp.rough.key) : [];
    const kind = baeCallKind(s.bases);
    const job: BaeActiveJob = { id: fix?.id ?? uuid(), kind: fix ? 'edit' : kind, parentJobId: fix?.from ?? null, edit: fix?.edit ?? null, createdAt: new Date().toISOString(), phase: 'ordering', startedAt: Date.now(), order: null, promptText: '',
      orderCostUsd: null, orderSec: null, inputs: inp, size: RATIOS[s.ratio].sizes[s.tier], partials: [], finishing: null, result: null, error: null, reviseError: null, revisions: [], ...(fix ? { fix: runOf(fix), going: true } : {}) };
    if (!fix) {   // 아직 그림이 나오지 않은 작업의 주문서를 다시 만드는 것이면, 러프에 찍어 둔 자리가 새 작업으로 따라간다
      const from = startedNew ? null : openPic(); if (from) useBaeMarks.getState().move(from, job.id);
      startedNew = false; lostPic = null;
    }
    const before = snapAll();
    set({ job, win: null, winAuto: false, makingBig: true, submitting: false, ...(fix ? {} : { reviseText: '' }), waitingCheck: false });
    fix?.onStarted?.();
    const r = await baeGw().order({
      jobId: job.id, kind, materials: { ratio: s.ratio, tier: s.tier, tilt: b.tilt(), time: s.time, place: s.place, persp: s.persp, guide: { ...b.guide() }, request: s.request },
      inputs: oi, styleMode: s.styleMode, manualIds: s.manualPicks, manualPicks: s.manualPicks, library: lib.map(({ src: _src, ...e }) => e), libThumbs: thumbs,
      revise: null, prevOrder: null, prevPrompt: '', carry, carryExtra: [],
    }).catch((e) => ({ ok: false as const, aborted: false, message: msg(e), code: null }));
    const cur = get().job; if (!cur || cur.id !== job.id) return false;   // 그사이 그만뒀거나 새 작업
    if (!r.ok && fix) { if (r.aborted) toast('그만뒀어요.'); else set({ job: { ...cur, reviseError: r.message } }); return false; }   // 앞 그림으로 돌아가는 것은 fixByOrder
    if (!r.ok) {
      if (r.aborted) { lostPic = cur.id; set({ job: null, message: { tone: 'info', text: '그만뒀어요.' } }); toast('그만뒀어요.'); return false; }
      set({ job: { ...cur, phase: 'order-failed', error: r.message } }); return false;
    }
    const order = { ...r.order, dirty: r.order.dirty || snapAll() !== before };
    set({ job: { ...cur, phase: 'ordered', order, promptText: r.promptText, orderCostUsd: r.costUsd, orderSec: r.sec, startedAt: Date.now() }, manualPicks: r.manualPicks });
    if (fix || (shouldAutoDraw({ on: get().autoDraw, stale: order.dirty, misfit: !!baeMisfit(), revising: false }) && await drawOn())) return true;
    const now = get();
    // 2026-11-18 한솔: 주문서가 다 되면 창 없이 작업대로 — 2 주문서 칸에서 읽고 크기 · 품질 · 모델을 골라 그린다
    if (now.viewVisible && !document.hidden) set({ waitingCheck: false, orderDoneAt: Date.now() });
    else { set({ waitingCheck: true, orderDoneAt: Date.now() }); notifyDone('주문서가 다 됐어요', '요약을 읽고 그림을 만들어 주세요.'); }
    return true;
  },

  revise: async (text, fix) => {
    const s = get(); let j = s.job; const t = (text ?? s.reviseText).trim();
    if (!j?.order || !t) { toast('고칠 내용을 한국어로 써주세요'); return false; }
    if (j.phase === 'revising' || j.phase === 'drawing' || j.phase === 'ordering' || j.kind === 'angle') return false;
    const b = baeBoard(); let inp: BaeInputs | null;
    try { inp = await prepareInputs(sources(), cache); } catch (e) { set({ job: { ...j, reviseError: msg(e) } }); return false; }
    if (!onIt(j)) return false;
    if (!inp) { set({ job: { ...j, reviseError: '러프가 비어 있어요. 러프를 다시 넣어주세요.' } }); return false; }
    // 다 그린 뒤(또는 그리다 멈춘 뒤) 고치기는 새 작업으로: 앞 그림은 기록에 그대로 두고, 고친 주문서로 새 그림을 그린다 (HTML 처럼)
    // 고친 말은 주문서가 온 다음에 적는다 (실패한 말이 남지 않게)
    const rel = fix ? { parentJobId: j.phase === 'done' ? j.id : j.parentJobId, edit: fix.edit } : baeEditOf({ id: j.id, done: j.phase === 'done', edit: j.edit, parentJobId: j.parentJobId }, '');
    if (j.phase === 'done' || j.phase === 'failed' || j.phase === 'stopped') {
      const old = j; const id = fix?.id ?? uuid();
      j = { ...j, id, createdAt: new Date().toISOString(), phase: 'ordered', orderCostUsd: null, orderSec: null, result: null, error: null, partials: [], finishing: null, ...(j.phase === 'done' ? { fix: null } : {}) };
      if (old.phase !== 'done') useBaeMarks.getState().move(old.id, id);   // 그림이 안 나온 작업에 찍어 둔 것은 새 작업의 것이다
    }
    j = { ...j, ...rel, kind: rel.edit ? 'edit' : baeCallKind(s.bases), ...(fix ? { fix: runOf(fix), going: true } : {}) };
    set({ job: j });
    const lib = baeActiveLibrary(); const oi = orderInputsOf(inp);
    const shown = shownLibrary(oi, s.styleMode, lib, s.manualPicks) as Array<LibEntry & { src: string }>;
    const thumbs = await libThumbs(shown, cache).catch(() => ({}));
    if (!onIt(j)) return false;
    const before = snapAll();
    set({ job: { ...j, phase: 'revising', startedAt: Date.now(), reviseError: null, inputs: inp, size: RATIOS[s.ratio].sizes[s.tier] }, ...(fix ? {} : { reviseText: '' }), makingBig: true });
    const r = await baeGw().order({
      jobId: j.id, kind: baeCallKind(s.bases), materials: { ratio: s.ratio, tier: s.tier, tilt: b.tilt(), time: s.time, place: s.place, persp: s.persp, guide: { ...b.guide() }, request: s.request },
      inputs: oi, styleMode: s.styleMode, manualIds: s.manualPicks, manualPicks: s.manualPicks, library: lib.map(({ src: _src, ...e }) => e), libThumbs: thumbs,
      revise: { text: t, ...(fix ? { reviewImage: fix.reviewImage } : {}) }, prevOrder: j.order, prevPrompt: j.promptText, carry: [], carryExtra: [],
    }).catch((e) => ({ ok: false as const, aborted: false, message: msg(e), code: null }));
    const cur = get().job; if (!cur || cur.id !== j.id) return false;
    if (!r.ok) { set({ job: { ...cur, phase: 'ordered', reviseError: r.aborted ? null : r.message }, ...(fix ? {} : { reviseText: r.aborted ? t : '' }) }); if (r.aborted) toast('그만뒀어요.'); return false; }
    const order = { ...r.order, dirty: r.order.dirty || snapAll() !== before };
    set({ job: { ...cur, phase: 'ordered', order, promptText: r.promptText, orderCostUsd: r.costUsd != null ? (cur.orderCostUsd ?? 0) + r.costUsd : cur.orderCostUsd, orderSec: (cur.orderSec ?? 0) + r.sec,
      edit: fix ? cur.edit : baeEditOf({ ...cur, done: false }, t).edit, startedAt: Date.now(), revisions: order.revisions }, manualPicks: r.manualPicks });
    return true;
  },

  reviseRecord: async (rec, text, onStarted, fix) => {
    const t = (text ?? get().reviseText).trim();
    if (!t) { toast('고칠 내용을 한국어로 써주세요'); return false; }
    const why = baeRecordEditBlock(rec); if (why) { toast(why); return false; }
    baeBoard(); await loadDraftOnce();
    if (baeBusyBlock()) return false;
    const order = baeOrderFromRecord(rec, get().refs.map((r) => r.id));
    const rel = baeEditOf({ id: rec.id, done: rec.status === 'done', edit: rec.summary?.edit ?? null, parentJobId: rec.parentJobId }, '');
    const job: BaeActiveJob = { id: fix?.id ?? uuid(), ...rel, kind: rel.edit ? 'edit' : baeCallKind(get().bases), createdAt: new Date().toISOString(), phase: 'ordered', startedAt: Date.now(), order,
      promptText: rec.pd?.prompt ?? '', orderCostUsd: null, orderSec: null, inputs: null, size: RATIOS[get().ratio].sizes[get().tier], partials: [], finishing: null, result: null, error: null,
      reviseError: null, revisions: order.revisions.slice(), fix: fix ? runOf(fix) : null, going: !!fix };
    set({ job, win: null, winAuto: false, waitingCheck: false });
    onStarted?.();
    return get().revise(t, fix);
  },

  fixByOrder: async ({ marks, whole, ink, src, rec, changed = [], carry = null, hold = false, onStarted, onBack }) => {
    const from = rec?.id ?? get().job?.id; const mats = changed.map((c) => c.text);
    const text = marksText(marks, whole) ? marksText(marks, whole, mats) : baeMatSentence(changed);
    if (!text) { toast('고칠 곳을 그림에 찍거나, 그림 전체에 할 말을 적어 주세요'); return; }
    if (fixBusy) return;   // 두 번 눌렀다
    const why = baeBusyBlock(); if (why || !from) { if (why) toast(why); return; }
    const was = get().job; fixBusy = true; fixBack = was && { ...was, reviseError: null };
    try {
      const edit = editRecord({ scope: 'all', by: 'order', marks, whole, changed: mats });
      set({ job: fixBack, fixFail: null });
      let reviewImage: string | null = null;
      try { if (edit.marks.length && !carry) reviewImage = await markedFrom(src, edit.marks, [ink?.paint, ink?.notes].filter((v) => typeof v === 'string')); }   // 새 주문서를 쓸 때는 말만 이어 보낸다
      catch { set({ fixFail: { id: from, text: '이 그림을 열지 못해서, 찍어 둔 자리를 PD에게 보여 줄 수 없어요.' } }); return; }
      if (get().job?.id !== fixBack?.id || baeBusyBlock()) return;   // 표시한 그림을 만드는 사이 다른 일을 시작했다
      const fix: FixWith = { id: uuid(), from, reviewImage, edit, src, sent: { marks: [...marks], whole, ink } };
      const ok = carry ? await get().submitOrder({ ...fix, carry, onStarted }) : rec ? await get().reviseRecord(rec, text, onStarted, fix) : await get().revise(text, fix); const cur = get().job;
      if (!ok) {
        // 주문서를 고치지 못했거나 그만뒀다: 찍은 것과 적은 말이 남아 있는 앞 그림으로
        if (cur?.id !== fix.id && cur?.id !== fixBack?.id) return;   // 그사이 다른 작업
        onBack?.();
        set({ job: fixBack, ...(cur?.reviseError ? { fixFail: { id: from, text: cur.reviseError } } : {}) });
        const fail = get().fixFail; if (fail) notifyDone('주문서를 고치지 못했어요', fail.text);
        return;
      }
      if (cur?.id === fix.id && (cur.order?.dirty || hold)) {   // 고치는 사이 재료가 바뀌었거나, 주문서를 먼저 보겠다고 했다: 그릴지는 사람이 정한다
        const away = !get().viewVisible || document.hidden;
        set({ job: { ...cur, going: false, fix: { ...runOf(fix), back: fixBack } }, waitingCheck: away, orderDoneAt: Date.now() });
        if (!cur.order?.dirty) { if (away) notifyDone('주문서가 다 됐어요', '요약을 읽고 그림을 만들어 주세요.'); }
        else if (away) notifyDone('재료가 바뀌었어요', '고치는 사이 재료가 바뀌어서 그리기 전에 멈췄어요. 주문서를 읽어 보고 그려 주세요.'); else toast('고치는 사이 재료가 바뀌었어요. 주문서를 읽어 보고 그려 주세요');
        return;
      }
      await drawOn();
    } finally { fixBusy = false; fixBack = null; }
  },
  rewindFix: () => {
    const j = get().job; if (j?.phase !== 'ordered' || j.going || j.fix?.back === undefined) return null;
    set({ job: j.fix.back, waitingCheck: false }); return j.fix.from;
  },

  drawEdit: async (call, run) => {
    if (fixBusy) return; const why = baeBusyBlock(); if (why) { toast(why); return; }
    fixBusy = true; fixBack = get().job; ensureProgress();
    const { jobId, edit } = call; const part = edit.scope === 'marks'; const { of } = get(); const then = run.follow && of ? { snap: matSnap(), rev: baeBoard().rev() } : null;
    const mine = () => { const j = get().job; return j?.id === jobId ? j : null; };
    const put = (p: Partial<BaeActiveJob>) => { const j = mine(); if (j) set({ job: { ...j, ...p } }); };
    try {
      partialCut = part ? { jobId, make: (b) => peekMarks(run.cur, b, edit.marks) } : null;
      set({ job: { id: jobId, kind: 'edit', parentJobId: call.parentJobId, edit, createdAt: call.createdAt, phase: 'drawing', startedAt: Date.now(), order: null, promptText: '', orderCostUsd: null, orderSec: null,
        inputs: fixBack?.id === run.from ? fixBack.inputs : null, size: run.size, partials: [], finishing: null, result: null, error: null, reviseError: null, revisions: [],
        fix: { from: run.from, src: run.src, sent: run.sent }, memo: 'reading', summary: call.summary }, win: null, winAuto: false, makingBig: true, waitingCheck: false, fixFail: null });
      run.onStarted?.();
      if (then && !part) saveKit(jobId, call.createdAt);   // 표시한 곳만 고친 그림의 재료는 부모의 것이다
      const r = await baeGw().editDraw(call).catch((e) => ({ ok: false as const, aborted: false, message: msg(e), code: null }));
      if (!mine()) return;
      if (!r.ok) {
        // 그리지 못했거나 그만뒀다: 찍은 것과 적은 말이 남아 있는 앞 그림으로
        run.onBack?.();
        set({ job: fixBack, fixFail: r.aborted ? null : { id: run.from, text: r.message } });
        if (r.aborted) toast(r.message || '그만뒀어요.'); else notifyDone('고쳐 그리지 못했어요', r.message);
        void useBaeJobs.getState().load();
        return;
      }
      const did: BaeEditRecord = r.raw || !r.heard ? edit : { ...edit, heard: r.heard };
      let result: BaeActiveResult = { ...FRESH, w: r.w, h: r.h, sec: r.sec, costUsd: r.costUsd, model: r.model, heard: r.raw ? 'PD를 부르지 못해서 적은 말을 그대로 보냈어요.' : r.heard };
      let shown = new Blob([r.png as BlobPart], { type: 'image/png' }); let miss = '';
      if (part) {
        put({ edit: did, finishing: '이어 붙이는 중' });
        try {
          const m = await insetHere(jobId, edit); shown = m.blob;
          result = { ...result, w: run.size[0], h: run.size[1], variant: { alt: true, noise: false }, inset: baeShareOf(m) };
        } catch (e) { miss = msg(e); useBaeTools.setState((t) => ({ insetFail: { ...t.insetFail, [jobId]: miss } })); }
      }
      if (!mine()) return;
      result.url = URL.createObjectURL(shown); useBaeLocal.getState().put(jobId, result.url);
      put({ phase: 'done', finishing: null, edit: did, result, doneAt: Date.now() });
      // 지금 재료는 이제 이 그림의 것이다. 표시한 곳만이면 쓰지 않은 것(시간대 · 러프 …)은 여전히 '바꾼 재료'다
      if (then && get().of?.job === of!.job) set({ of: part ? { job: jobId, snap: { ...of!.snap, refs: then.snap.refs, refSays: then.snap.refSays }, rev: of!.rev } : { job: jobId, ...then } });
      useBaeMarks.getState().spend(run.from, run.sent);
      if (miss) { notifyDone('이어 붙이지 못했어요', miss); scheduleDraftSave(); void useBaeJobs.getState().load(); }
      else drawn(jobId, call.label, '다 고쳤어요', (call.summary.ratio as RatioId | undefined) ?? null, did, result);
    } finally { fixBusy = false; fixBack = null; }
  },

  draw: async (auto) => {
    ensureProgress();
    const s = get(); const j = s.job; const b = baeBoard();
    if (!j?.order || j.phase === 'drawing' || j.phase === 'revising') return;
    const why = baeMisfit(); if (why) { toast('주문서를 다시 만들어 주세요'); return; }
    if (!j.promptText.trim()) { toast('주문서가 비어 있어요'); return; }
    const list = await currentList(sources(), cache, { styleMode: s.styleMode, manualPicks: s.manualPicks, order: j.order, library: baeActiveLibrary() }).catch(() => null);
    const images = list && await listPngBytes(list).catch(() => null);
    if (!images) { toast('보낼 이미지를 준비하지 못했어요. 주문서를 다시 만들어 주세요.'); return; }
    const inp = (await prepareInputs(sources(), cache).catch(() => null)) ?? j.inputs;
    const time = [...TIMES_BUILTIN].find((t) => t.id === s.time);
    const persp = PERSPECTIVES.find((p) => p.id === s.persp);
    const size = RATIOS[s.ratio].sizes[s.tier];
    // HTML finishPicture 의 조건: 기울인 컷이거나, 기준 배경이 들어갔고 색 맞춤이 켜져 있으면 그림이 온 뒤 이 화면이 마무리한다.
    const z = drawSizes(s.ratio, s.tier, b.tilt()); const place = inp?.place ?? null;
    const lockBases = place && s.lockOn ? s.bases.slice() : null;
    const needFinish = !!z.tilt || !!lockBases;
    const as = baeDrawKind({ edit: j.edit, parentJobId: j.parentJobId, bases: s.bases });
    const from = baeFromOf(s.bases, s.refs, await printOf(images[0]).catch(() => ''));
    if (!onIt(j)) return;   // 보낼 그림을 준비하는 사이 이미 시작했거나(두 번 누름) 그만뒀다
    partialCut = z.tilt ? { jobId: j.id, make: async (p) => (await baeFinishPicture(p, z, null, false)).blob } : null;
    const up = baeBaseIdOf({ id: j.id, parentJobId: as.parentJobId, summary: { from } }); const above = up && baePlaceNameOf(up, new Map(visibleBaeJobs(useBaeJobs.getState()).map((r) => [r.id, r])));
    const summary: BaeJobSummary = { request: s.request, ratio: s.ratio, tier: s.tier, size, time: s.time, timeLabel: time?.label ?? s.time, place: s.place, ...withPlace({}, s.placeName, above), persp: s.persp, perspLabel: persp?.label ?? s.persp,
      tilt: b.tilt(), refNotes: s.refs.map((x) => x.note), roughNotes: inp?.rough.notesText ?? '', styleMode: s.styleMode, picks: j.order.picks, manualVer: j.order.manualVer, fixedVer: j.order.blocksVer,
      ...(place ? { base: baePlaceRecord(place, s.bases), lockOn: s.lockOn } : {}),
      from, ...(j.orderSec != null ? { orderSec: j.orderSec } : {}), ...(j.edit ? { edit: j.edit } : {}) };
    set({ ...(auto ? {} : { win: null, winAuto: false, makingBig: true }), waitingCheck: false, job: { ...get().job!, ...as, phase: 'drawing', startedAt: Date.now(), inputs: inp, size: z.out, partials: [], finishing: null, error: null, summary } });
    keepKit(j.id, j.createdAt);
    const r = await baeGw().draw({
      jobId: j.id, ...as, promptText: j.promptText, ratio: s.ratio, tier: s.tier, tilt: b.tilt(), images,
      quality: s.quality, ...(s.imageModel ? { imageModel: s.imageModel } : {}),
      previews: { rough: inp?.rough.small ?? null, roughNotes: inp?.rough.annotated ?? null, refs: (inp?.refs ?? []).map((x) => x.small),
        bases: place?.mode === 'base' ? place.items.map((x) => x.small) : [], sheet: place?.mode === 'sheet' ? place.items[0]?.small ?? null : null },
      summary,
      pd: { summaryKo: j.order.summary, notesKo: j.order.notes, reason: j.order.reason, prompt: j.promptText, raw: j.order.raw, revisions: j.order.revisions, revTexts: j.order.revTexts,
        director: j.order.director ? { ko: j.order.director.ko, en: j.order.director.en, replaced: j.order.director.replaced } : null },
      orderCostUsd: j.orderCostUsd, name: null, createdAt: j.createdAt, finish: needFinish,
    }).catch((e) => ({ ok: false as const, aborted: false, message: msg(e), code: null }));
    let cur = get().job; if (!cur || cur.id !== j.id) return;
    if (!r.ok) {
      set({ job: { ...cur, phase: r.aborted ? 'stopped' : 'failed', error: r.message } });
      if (!r.aborted) notifyDone('그림을 만들지 못했어요', r.message);
      void useBaeJobs.getState().load();
      return;
    }
    const gpt = new Blob([r.png as BlobPart], { type: 'image/png' });
    let result: BaeActiveResult = { ...FRESH, w: r.w, h: r.h, sec: r.sec, costUsd: r.costUsd, model: r.model };
    let shown: Blob = gpt;
    if (r.finish) {
      // HTML finishPicture: 기울기만큼 돌려 자르고 → 기준 배경 색 맞춤. 엔진이 멈추면 GPT 그림 그대로 + 안내.
      const phrase = (t: string) => { const c = get().job; if (c && c.id === j.id) set({ job: { ...c, finishing: t } }); };
      phrase(z.tilt ? '기울기만큼 돌리는 중' : '기준 배경 색 맞추는 중');
      let fin: BaeFinished;
      try { fin = await baeFinishPicture(gpt, z, lockBases, true, phrase); }
      catch (e) { fin = { blob: gpt, alt: null, info: null, note: '그린 뒤 마무리를 하지 못해서 GPT가 그린 그대로 뒀어요. (' + msg(e) + ')' }; }
      const png = new Uint8Array(await fin.blob.arrayBuffer());
      const alt = fin.alt && z.tilt ? new Uint8Array(await fin.alt.arrayBuffer()) : null;
      const moved = fin.alt && fin.info ? fin.info.moved.length : 0;
      const f = await baeGw().drawFinish({ jobId: j.id, png, alt, moved, tilt: z.tilt, note: fin.note })
        .catch((e) => ({ ok: false as const, aborted: false, message: msg(e), code: null }));
      cur = get().job; if (!cur || cur.id !== j.id) return;
      if (!f.ok) {
        set({ job: { ...cur, phase: 'failed', finishing: null, error: '그림을 마무리하지 못했어요. ' + f.message } });
        notifyDone('그림을 마무리하지 못했어요', f.message);
        void useBaeJobs.getState().load();
        return;
      }
      shown = fin.blob;
      result = { ...result, w: f.w, h: f.h, sec: f.sec, costUsd: f.costUsd, hasLock: moved > 0, moved, note: fin.note, tilt: z.tilt };
      if (fin.note) toast.warning(fin.note);
    }
    result.url = URL.createObjectURL(shown);
    set({ job: { ...cur, phase: 'done', finishing: null, result, doneAt: Date.now() } });
    if (j.fix && j.parentJobId) useBaeMarks.getState().spend(j.parentJobId, j.fix.sent);   // 찍어 둔 곳을 고쳤다
    drawn(j.id, baeTitleOf(s.request), '그림이 다 됐어요', s.ratio, j.edit, result);
  },

  drawAngle: async (call) => {
    const s = get(); const j = s.job;
    if (j && baeWorking(j)) { toast('지금 하던 작업이 끝나면 다시 눌러 주세요'); return; }
    ensureProgress();
    const angle: BaeActiveAngle = { rough: call.previews.rough, label: call.label, line: call.line, size: [call.size[0], call.size[1]], extra: call.order.n, parentJobId: call.parentJobId,
      refs: call.previews.refs.slice(0, 4),
      memo: call.memo ? 'reading' : null };
    const job: BaeActiveJob = { id: call.jobId, kind: 'angle', parentJobId: call.parentJobId, edit: null, createdAt: call.createdAt, phase: 'drawing', startedAt: Date.now(), order: null, promptText: '',
      orderCostUsd: null, orderSec: null, inputs: null, size: angle.size, partials: [], finishing: null, result: null, error: null, reviseError: null, revisions: [], angle, summary: { source: '다른 각도 ' + angle.label } };
    set({ job, win: null, winAuto: false, makingBig: true, waitingCheck: false });
    const r = await (async () => baeAngleGw().draw(call))().catch((e) => ({ ok: false as const, aborted: false, message: msg(e), code: null }));
    const cur = get().job; if (!cur || cur.id !== call.jobId) return;
    if (!r.ok) {
      set({ job: { ...cur, phase: r.aborted ? 'stopped' : 'failed', error: r.message } });
      if (!r.aborted) notifyDone('다른 각도로 그리지 못했어요', r.message);
      void useBaeJobs.getState().load();
      return;
    }
    const url = URL.createObjectURL(new Blob([r.png as BlobPart], { type: 'image/png' }));
    const result: BaeActiveResult = { ...FRESH, url, w: r.w, h: r.h, sec: r.sec, costUsd: r.costUsd, model: r.model };
    const memo = cur.angle?.memo === 'reading' ? (r.memo ? (r.memo.raw ? 'raw' : 'done') : null) : cur.angle?.memo ?? null;
    set({ job: { ...cur, phase: 'done', result, angle: cur.angle ? { ...cur.angle, memo } : cur.angle, doneAt: Date.now() } });
    if (r.memo?.raw) toast.warning('PD를 부르지 못해서 메모 글을 그대로 넣어 그렸어요.');
    drawn(call.jobId, '다른 각도 ' + angle.label, '다른 각도로 다 그렸어요', null, null, result);
  },

  stop: async () => {
    const j = get().job; if (!j) return;
    if (j.kind === 'angle') { if (j.phase === 'drawing') await baeAngleGw().abort(j.id).catch(() => false); return; }
    if (j.edit?.by === 'picture') { if (j.phase === 'drawing') await baeGw().editAbort(j.id).catch(() => false); return; }
    // PD 를 부르기 전이면 앞 그림으로 돌아가고(fixByOrder), 주문서가 온 뒤면 주문서 칸에 남는다
    if (j.phase === 'ordered' && j.going) { set({ job: { ...j, going: false } }); toast(j.fix && j.orderSec == null ? '그만뒀어요.' : '그만뒀어요. 주문서는 남아 있어요.'); return; }
    if (j.phase === 'ordering' || j.phase === 'revising' || j.phase === 'drawing') await baeGw().abort(j.id).catch(() => false);
  },
  fold: () => set({ makingBig: false }),
  unfold: () => set({ makingBig: true }),
  backToMaterials: () => set({ win: 'material', winAuto: false }),
  setPrompt: (t) => { const j = get().job; if (j) set({ job: { ...j, promptText: t } }); },
  dismissResult: () => set({ job: null }),
}));

/** 부품 자르기 창: 부품이 바뀐 지 잠시 뒤 색 견본을 다시 고른다 (HTML changedParts, 바뀐 것만). */
export function baeReswatch(id: number) {
  const b = useBaeMake.getState().bases.find((x) => x.id === id);
  if (b && swKeys.get(id) !== baePartsKey(b.parts)) autoSwatches(id);
}

/** 지금 작업의 결과 판이 바뀌었을 때 (결과 도구). 고치는 중이거나 주문서에서 멈췄으면, 돌아갈 앞 그림도 함께. */
export function baeSetActiveResult(jobId: string, patch: Partial<BaeActiveResult>) {
  const put = (j: BaeActiveJob | null): BaeActiveJob | null => {
    if (j?.id === jobId && j.result) return { ...j, result: { ...j.result, ...patch } };
    const back = j?.fix?.back; const next = back ? put(back) : back; return next !== back ? { ...j!, fix: { ...j!.fix!, back: next } } : j;
  };
  fixBack = put(fixBack); const { job } = useBaeMake.getState(); const next = put(job); if (next !== job) useBaeMake.setState({ job: next });
}
/** 이어 붙이지 못했던 그림을 이제 붙였다: 지금 작업이면 다 고친 것으로 알리고, 고른 대로 이어서 한다. */
export function baeAfterInset(jobId: string) {
  const j = useBaeMake.getState().job; if (j?.id !== jobId || j.phase !== 'done' || !j.result) return;
  drawn(jobId, baeLabelOf(j.summary), '다 고쳤어요', (j.summary?.ratio as RatioId | undefined) ?? null, j.edit, j.result);
}

/** 작업판 · 만드는 화면에 쓸 '지금 작업' 한 건을 기록 모양으로 (기록 목록 맨 위에 끼울 때). */
export function baeActiveAsRecord(j: BaeActiveJob, me: { id: string; name: string }): BaeJob {
  return {
    id: j.id, userId: me.id, userName: me.name, kind: j.kind, status: j.phase === 'done' ? 'done' : j.phase === 'failed' ? 'failed' : j.phase === 'stopped' ? 'stopped' : j.phase === 'drawing' ? 'drawing' : 'ordered',
    name: null, parentJobId: j.parentJobId, summary: {}, result: j.result ? { w: j.result.w, h: j.result.h, sec: j.result.sec } : {}, images: j.result ? { result: j.result.url, thumb: j.result.url } : {},
    selfReview: null, stamp: null, stampAt: null, costUsd: j.result?.costUsd ?? j.orderCostUsd ?? 0, origin: '', appVersion: '', hidden: false,
    createdAt: j.createdAt, finishedAt: null, updatedAt: new Date(j.startedAt).toISOString(),
  };
}

export const BAE_TIERS = TIERS;
export const BAE_DIR_NOTES = dirNotes;
