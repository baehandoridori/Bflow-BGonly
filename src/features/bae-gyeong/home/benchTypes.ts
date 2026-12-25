// 작업대 · 기록 목록 · 한 건 보기 · 그림체 기준 창 부품의 약속 (props). 부품은 보여 주기만 하고,
// 글자와 숫자(언제 · 걸린 시간 · 비용 · 요약)는 상태 쪽이 만들어 넘긴다. 버튼 이름 같은 고정 글자만 부품이 쓴다.
import type { BaeSaveKind, BaeSavesView } from '../make/exportPictures';
import type { ReactNode } from 'react';
import type { BaeEditRecord, BaeMark } from '@/shared/bae/edit/marks';
import type { BaeLookFile } from './looks/looks';
import type { SheetItem } from '../make/sheet/sheetPlayer';
import type { BaeInk } from '../state/useBaeMarks';
import type { RecGraph } from '../records/model';
import type { StripCell } from '../make/strip';
import type { BenchStage } from './benchStage';

export type BaeStartKind = 'new' | 'same' | 'import';

/** 이름 · 값 한 쌍 ('비율' · '16:9', 'PD 비용' · '43원') */
export interface BaeFactView { k: string; v: string }
/** 레퍼런스 한 장 (작은 그림과 그 메모) */
export interface BaeMatPicView { id: string; src: string; alt: string; note: string }

/** 재료 칸과 한 건 보기의 재료 */
export interface BaeMaterialsView {
  rough: { src: string; alt: string; name: string; sub: string } | null; // name '러프와 빨간 메모', sub '빨간 메모 2개'
  refs: BaeMatPicView[];
  refMax: number;                // 4
  refsLabel?: string;            // 레퍼런스 묶음 이름을 바꿀 때 (다른 각도로: '원래 그림 · 같은 공간') — 있으면 최대 장수 없이 장수만
  bases: BaeMatPicView[];        // 기준 배경 (같은 장소). 없으면 []
  baseMax: number;               // 3
  sheet: string | null;          // 부품 시트로 보냈으면 그 그림 (기록)
  stripSrc: string;              // 그림체 기준 띠 그림
  styleRow: string;              // '스타일 띠, 예시 L2' ('' 이면 그림체 기준 줄을 숨긴다)
  descLabel: string;             // '설명'
  desc: string;
  facts: BaeFactView[];          // 비율 · 장소 · 시간대 · 투시
}

/** 재료 칸에서 바로 고치는 값과 동작 (재료 창과 같은 상태) */
export interface BaeMatEditView {
  rough: { src: string | null; sub: string; onOpen(): void };   // sub '빨간 메모 2개', 누르면 그림판
  refs: (BaeMatPicView & { fresh: boolean })[]; refMax: number;  // fresh = 그린 뒤에 새로 넣었거나 말을 고쳤다 ('이번에 보내요')
  onAddRefs(files: File[]): void; onPickRefs(): void; onRefNote(id: string, note: string): void; onRemoveRef(id: string): void; onEditRef(id: string): void;
  placeName: string; placeAsk: string; onPlaceName(t: string): void; onPlaceNameDone(): void;   // Done = 다 적었다 (그 그림의 기록에도 남긴다)
  place: string; places: readonly BaeChoiceView[]; onPlace(id: string): void;
  time: string; times: readonly (BaeChoiceView & { sky: string; flat: boolean })[]; onTime(id: string): void; timeSay: string;
  request: string; onRequest(t: string): void;
  bases: (BaeMatPicView & { parts: number })[]; baseMax: number; lost: boolean;   // lost = 되살리지 못해서 다시 고르거나 빼야 한다
  onAddBases(files: File[]): void; onPickBases(): void; onBaseNote(id: string, note: string): void; onRemoveBase(id: string): void; onDropLost(): void;
  facts: BaeFactView[];          // 창에서 고치는 것: 비율 · 투시 · 그림체 기준
  onAll(): void;                 // 재료 창 열기
}
/** 재료 칸: 바로 고치기(edit)이거나, 보기만 + 이어받기 */
export interface BaeMatPaneView {
  edit: BaeMatEditView | null;
  say: string;                   // 보기만 하는 까닭 ('' = 없음)
  resume: { ask: string; busy: boolean; onGo(): void } | null;   // 이 재료로 이어서. ask = 먼저 물을 말 ('' = 묻지 않는다)
  onUndo: (() => void) | null;   // 이어받기 전으로
}

/** 한 건 보기의 PD 글 */
export interface BaeOrderTextView {
  summary: string;               // PD 요약 (한국어)
  ask: string;                   // 고쳐 달라고 한 말 ('' = 없음)
  notes: string[];               // PD 메모 (노란 줄)
  style: string;                 // 스타일 예시와 고른 까닭 ('' = 줄 없음)
  pdNote: string;                // 덧붙임 ('처음 요청이 멈춰서 한 번 다시 보냈어요.', '' = 없음)
  head: BaeFactView[];           // 칸 머리의 숫자: 주문서 1번 · PD 18초 · 비용 43원
}
/** 한 건 보기에서만 더 보이는 PD 글 */
export interface BaeJobPdView extends BaeOrderTextView {
  prompt: string;                // 영어 주문서
  revisions: string[];           // 고친 기록
  director: { ko: string[]; en: string[] } | null; // { } 지문
}

export interface BaeResultView {
  src: string;
  alt: string;
  aspect: number;                // 너비 / 높이 (칸보다 넓으면 너비에 맞춘다)
  facts: BaeFactView[];          // 크기 · 그림 · 비용
  tools?: BaeResultToolsView | null;  // 다듬기 (없으면 버튼 없음)
}
/** 결과 다듬기 (14b 10-2 '다듬기', HTML btnDenoise · lockSw). busy = 지금 하는 일의 글 ('' 이면 아님). */
export interface BaeResultToolsView {
  noise: { on: boolean; label: string; title: string; busy: string };
  lock: { on: boolean; label: string; title: string; busy: string } | null; // 기준 배경 색 맞춤을 한 그림만
  note: string;                  // 색 맞춤을 못 했을 때 안내 (HTML finishPicture note)
  /** 이 PC 에 원본이 없다 (다른 PC 에서 만듦): 노이즈 제거는 창으로 열고, 색 맞춤은 못 바꾼다 */
  away: boolean;
  /** 4K로 키우기 (HTML upSync): 이미 그 크기 이상이면 꺼짐. busy = 이 그림을 키우는 중 ('' 이면 아님). 없으면 버튼 없음 */
  upscale?: { disabled: boolean; title: string; busy: string } | null;
}
export type BaeReviewRate = '좋음' | '보통' | '다시';
export interface BaeReviewView { rate: BaeReviewRate | ''; good: string; bad: string; marks: BaeMark[] }
/** 내 검수: 남긴 것과 적던 것 (없으면 null). 적던 것이 있고 상태가 'reviewing' 이면 검수하는 중이다 */
export interface BaeReviewPaneView { saved: BaeReviewView | null; draft: BaeReviewView | null }
export interface BaeReviewActions {
  onOpen(): void; onEdit(p: Partial<BaeReviewView>): void; onSave(): void; onStop(): void;
  onFix?(): void;                // 이 표시로 고치기 (바로 고칠 수 있는 그림에서만)
}

/** 작업대의 그림 칸 한 벌. 지금 작업이든 기록 한 건이든 같은 모양이라, 완성 앞뒤에 그림 자리가 움직이지 않는다. */
export interface BaePictureView {
  id: string;                    // 그림의 작업 번호 (찍어 둔 번호의 열쇠)
  aspect: number;                // 너비 / 높이
  alt: string;
  sheets: SheetItem[];           // 아래부터: 러프(고치기 전 · 보낸 밑그림) · 중간 그림 · 완성
  under: string;                 // 맨 아래 장의 이름 ('러프' · '밑그림')
  strip: StripCell[];            // '여기까지 온 그림' (한 장뿐이면 [])
  waiting: boolean;              // 기다리는 중: 끌면 종이를 들추고, 누르면 번호만 찍힌다
  still: boolean;                // 종이가 내려올 일이 없는 그림 (기록): 평평하게 놓는다
  canMark: boolean;              // 고칠 곳을 찍을 수 있나. 못 찍는 그림은 누르면 크게 보기
  tint: 'sunset' | 'night' | null;   // 바꾼 시간대의 색만 얹어 보기 (0원)
  ink?: BaeInk;                  // 고치는 동안: 그려서 알려 준 것 (첫 중간 그림이 올 때까지)
  words: string[];               // 오려 붙인 글자로 말하는 것 ([] = 없음)
  clock: string;                 // '그림 18초째 · 보통 29~42초'
  facts: BaeFactView[];          // 크기 · 걸린 시간 · 비용
}

/** 작업대에 올린 한 건 */
/** 보는 법에 쓸 앞 그림: 이 PC 의 파일부터 읽고, 없으면 src (미리보기). name = 고치기 전 그림이 아닐 때의 이름 */
export interface BaeLookPic { src: string | null; file: BaeLookFile | null; name?: '밑그림' | '기준' }
/** 다 그린 그림의 보는 법 넷 (설계 5.3) */
export interface BaeLooksView {
  before: BaeLookPic | null;     // 앞뒤 비교 · 달라진 곳의 앞 그림 (null = 견줄 것이 없다)
  under: { src: string; name: '러프' | '밑그림'; lines: boolean } | null;   // 겹쳐 볼 것. lines = 선만 보기가 되는 러프
  far?: true;                    // 겹쳐 볼 러프가 있는 처음 그림이 받은 목록 밖이다
  edit: BaeEditRecord | null;    // 이번에 고친 것 (표시 안 · 밖을 가른다)
  share: { inside: number; outside: number } | null;   // 표시한 곳만 끼운 그림이면 끼울 때 잰 몫
}
/** 고친 순서의 카드 한 장 */
export interface BaeChainCard { id: string; name: string; text: string; from: string; thumb: string | null; on: boolean }
/** 바로 고칠 수 없는 내 그림: 어디서 고치는지와 거기로 가는 단추 */
export interface BaeGateView { text: string; act: string; id: string; again: boolean }
export interface BaeBenchView {
  id: string;
  title: string;                 // 붙인 이름, 없으면 설명
  kindLabel: string;             // '새 배경'
  when: string;                  // '11월 5일 21:03'
  stage: BenchStage;             // 지금 할 일 칸에 무엇을 보일지 (benchStage.ts)
  by: 'button' | 'picture' | 'auto';  // 고치기로 들어온 길
  mat: BaeMaterialsView;         // 보기만 할 때의 재료
  matPane: BaeMatPaneView;
  matAct: string;                // '재료 바꿔 다시 그리기' ('' = 버튼 없음)
  pic: BaePictureView;
  looks: BaeLooksView;
  chain: BaeChainCard[];         // 고친 순서 (고친 적이 없으면 [])
  gate: BaeGateView | null;
  saves: BaeSavesView | null;    // 다른 모양으로 저장할 수 있는 것 (null = 아직 그림이 없다)
  tools: BaeResultToolsView | null;   // 결과 다듬기 (null = 아직 그림이 없다)
  /** PD 가 이해한 내용. 주문서가 없으면(다른 각도 · 주문서 쓰는 중) orderPane 대신 이것을 보인다 (null = 보일 것 없음) */
  read: { summary: string; notes: string[] } | null;
  orderPane: BaeOrderPaneView | null;
  edit: BaeEditRecord | null;    // 고쳐 그리는 중이거나 그러다 멈췄으면 이번에 고치는 것 (보기만)
  mend: BaeFixView | null;       // 찍고 적은 것으로 고쳐 그리기 (null = 고칠 길이 없는 그림)
  fixed: BaeFixedView | null;    // 고친 그림이면 어떻게 고쳐졌나 (null = 고친 그림이 아니다)
  rewind: boolean;               // 고치다가 그리기 전에 주문서에서 멈췄다: '다시 적기'로 앞 그림에 돌아갈 수 있다
  auto: { on: boolean; cost: string; onTurn(on: boolean): void } | null;   // 주문서가 오면 바로 그리기 (주문서를 쓰는 동안과 온 뒤에만)
  review: BaeReviewPaneView | null;  // 내 검수 (null = 남길 수 없음)
  /** 그리지 못함 · 그만둠. act = 다시 해 볼 단추 이름 ('' = 아래의 '그림 만들기'로), hint = 그 단추가 드는 돈 */
  failed: { title: string; text: string; act: string; hint: string } | null;
}

/** 고르기 칸 한 줄 */
export interface BaeChoiceView { id: string; label: string }
/** 크기 · 품질 · 그림 모델 고르기 */
export interface BaeDrawOptsView {
  tier: string; tiers: { id: string; label: string; size: [number, number]; note: string }[]; onTier(id: string): void;
  quality: string; qualities: BaeChoiceView[]; onQuality(id: string): void;
  model: string; models: BaeChoiceView[]; onModel(id: string): void;
  hint: string;                             // 크기 안내 한 줄
}
/** 고쳐 그리기 (설계 5.3): 어디까지 다시 그릴지와 그 까닭, 단추 하나와 드는 돈. 단추가 하는 일과 같은 계획에서 나온다. */
export interface BaeFixView {
  scope: 'marks' | 'all'; onScope(s: 'marks' | 'all'): void;
  why: string | null;            // 저절로 '그림 전체'가 된 까닭
  warn: string | null;           // 이번에 쓰지 않는 것 ('바꾼 시간대는 이번에 쓰지 않아요')
  note: { tone: 'info' | 'warn'; text: string } | null;   // 지금 못 하는 까닭, 미리보기로 고친다는 알림
  go: { ok: boolean; label: string; hint: string | null };
  cost: string;
  first: boolean; onFirst(on: boolean): void;             // 그리기 전에 주문서 보기
  inked: boolean;                                         // 그려서 알려 준 것이 있다
  brief: string[] | null; onRewrite(): void;              // 보낼 말을 먼저 보여 주는 중이면 그 말들
  carried: string[]; onCarryIn(): void;                   // 새 주문서가 이어 가지 않는, 앞서 고칠 때 적은 말 → 설명에 넣기
  opts: BaeDrawOptsView;         // 크기는 주문서부터 다시 쓸 때만 고른다 (tiers 가 비면 지금 그림의 크기)
}
/** 고친 그림이 어떻게 됐나: 표시 밖이 얼마나 바뀌었나, PD 가 알아들은 말, 0원으로 할 수 있는 것 둘 */
export interface BaeFixedView {
  title: string; text: string;
  heard: string;                 // PD 가 알아들은 말 ('' = 없음)
  why: string;                   // 표시한 곳만 이어 붙이지 못한 까닭 ('' = 붙였거나 붙일 것이 없다)
  inset: { busy: boolean; onGo(): void } | null;                  // 이어 붙이기 (만든 PC 에서)
  swap: { on: boolean; busy: boolean; onSwap(): void } | null;    // 표시한 곳만(on) ↔ 새로 그린 그림 전체
}
/** 한 건 보기: 무엇을 고쳐 달라고 했나 */
export interface BaeFixListView { title: string; marks: BaeMark[]; whole: string; changed: string[]; heard: string }
/**
 * 주문서 (2026-11-18 한솔: 만드는 창 대신 작업대에서, HTML '2 주문서 확인'처럼). 작업대의 지금 할 일 칸과 한 건 보기가 같이 쓴다.
 * revise = null 이면 고칠 수 없음(기록), draw = null 이면 그리기 칸 없음(다 그림 · 기록).
 */
export interface BaeOrderPaneView {
  state: 'ready' | 'revising' | 'stale' | 'misfit' | 'error' | 'done';
  statusText: string;                       // 상태 한 줄 ('주문서 완료 · 해석 비용 약 41원 …', 재료가 바뀜 · 맞지 않음 · 오류)
  sendList: { src: string; label: string }[]; // 보낼 이미지 순서 (없으면 [])
  summary: string;                          // PD가 이렇게 이해했어요
  style: string;                            // 스타일 예시와 고른 까닭 (한 줄)
  notes: string[];                          // PD 메모 (노란 줄)
  director: { ko: string[]; en: string[]; replacedKo: string[] } | null;
  revisions: string[];                      // 고친 기록
  prompt: string;                           // 영어 주문서 (보기만)
  promptCount: string;
  revise: {
    text: string; onText(t: string): void; onRevise(): void;
    busySec: number | null; onStop(): void;  // 고치는 중이면 초
    again: boolean;                          // 다 그린 뒤: 고치면 새 그림
    cost: string;                            // PD 를 한 번 부르는 값 ('약 40원')
    onRemake?: () => void;                   // 재료가 맞지 않을 때 '주문서 다시 만들기'
    remakeCost?: string;                     // 그 값 (바로 그리기를 켰으면 그림까지)
    note?: { tone: 'info' | 'warn'; text: string } | null;  // 기록에서 고칠 때: 재료 창이 그 그림 때와 다르면
    blocked?: boolean;                       // 고치기 단추를 막는다 (재료 창이 비었을 때)
  } | null;
  draw: (BaeDrawOptsView & {
    go: string;                               // 단추 이름: '그림 만들기', 고치던 중이면 '고쳐 그리기'
    cost: string;                             // 한 장에 드는 돈과 시간
    canDraw: boolean; onDraw(): void;
  }) | null;
  readyAt: number;                          // 주문서가 막 다 된 때 (읽을 글로 눈길을 옮긴다, 0 = 아님)
}

/** 위에 남는 한 줄: 다른 그림을 보거나 작게 접어 둔 동안의 지금 작업. text '그리는 중', sec '18초째' ('' = 끝났거나 세지 않는다) */
export interface BaeNowView { text: string; sec: string; busy: boolean; onBack(): void; onStop?(): void }
/** 그림에 찍어 둔 것과 그림 전체에 할 말 */
export interface BaeBookView { marks: readonly BaeMark[]; whole: string; ink?: BaeInk }

export interface BaeBenchActions {
  onInk?(): void;                // 그려서 알려 주기 (이미 그렸으면 이어 그리기)
  onEditMat?(): void;            // 재료 바꿔 다시 그리기
  onOpenStyle?(): void;          // 그림체 기준 '설정'
  onZoom?(src: string): void;    // 지금 보이는 장 크게 보기
  review?: BaeReviewActions;     // 그 자리에서 검수하기
  onSave?(): void;               // PNG 저장
  onSaveAs?(kind: BaeSaveKind): void;   // 다른 모양으로 저장
  onRetry?(): void;              // 실패 글의 단추
  onFold?(): void;               // 작게 보기
  onStop?(): void;               // 그만두기
  onFix?(): void;                // 다 그린 그림에서 고치기 열기
  onMend?(): void;               // 고쳐 그리기 (돈이 든다)
  onRewind?(): void;             // 고치다 주문서에서 멈췄을 때 '다시 적기'
  /** 그림에 찍은 것 · 그림 전체에 할 말이 바뀜. added = 그림을 눌러 하나 더 찍었다 */
  onBook?(next: { marks?: BaeMark[]; whole?: string }, added: boolean): void;
  onNoise?(): void;              // 다듬기: 노이즈 제거 켜고 끄기
  onLock?(): void;               // 다듬기: 색 맞춤 켜고 끄기
  onUpscale?(): void;            // 다듬기: 4K로 키우기 (창)
  onBig?(): void;                // 이 그림을 키운 4K 그림 열기 (있을 때만)
  onPick?(id: string): void;     // 고친 순서에서 다른 그림 열기
  onGate?(): void;               // 바로 고칠 수 없는 그림에서 고칠 수 있는 그림으로
  onUseBase?(): void;            // 기준 배경으로 새 컷
  onLayers?(): void;             // 이어서 만들기: 레이어로 나누기 (창)
  onAngle?(): void;              // 이어서 만들기: 다른 각도로 (창)
}

/** 그림을 끌어다 놓는 여섯 칸 (14b 10-2, 시안 Dropping): 왼쪽 둘은 재료, 오른쪽 넷은 도구. */
export type BaeDropZone = 'rough' | 'base' | 'layers' | 'angle' | 'upscale' | 'denoise';
export interface BaeDropView {
  /** 'drag' = 끌고 오는 중 (놓으면 그 칸), 'paste' = 붙여 넣은 그림 (칸을 눌러 고름) */
  mode: 'drag' | 'paste';
  onZone(zone: BaeDropZone, file: File | null): void;
  onCancel(): void;
}

/** 작업대 전체. bench 가 없으면 빈 작업대. */
export interface BaeWorkbenchProps {
  onStart(kind: BaeStartKind): void;
  bench: BaeBenchView | null;
  /** 기록을 처음 받는 중 (빈 작업대를 잠깐 보였다 바꾸지 않게) */
  loading: boolean;
  /** 있으면 위에 한 줄. folded = 작게 접어 둬서 작업판은 감춘다 */
  now: BaeNowView | null;
  folded: boolean;
  actions: BaeBenchActions;
  book: BaeBookView;             // 지금 그림에 찍어 둔 것
  log: BaeRecordListProps;
  /** 그림을 끌어 오거나 붙여 넣었을 때 작업판 자리에 놓는 칸 여섯 */
  drop?: BaeDropView | null;
}

/** 기록 한 줄 */
export interface BaeRecordRowView {
  id: string;
  thumb: string | null;          // 결과 작은 그림 (없으면 러프)
  large: string | null;          // 큰 미리보기 (긴 변 1600). 카드를 크게 볼 때만 받는다
  thumbAlt: string | null;       // 마우스를 올리면 보이는 러프 (null = 없음)
  title: string;                 // 설명 (또는 요약)
  name: string;                  // 붙인 이름 ('' = 없음)
  sub: string;                   // 줄 보기 둘째 줄 ('메모 2개', '실패: …')
  kindLabel: string;
  when: string;
  took: string;                  // '53초', 진행 중이면 '12초째'
  cost: string;                  // '169원'
  state: 'done' | 'live' | 'failed' | 'stopped';
  stateLabel: string;            // '그리는 중' · '주문서 쓰는 중' · '실패' · '그만둠' (done 이면 '')
  stamp: { label: string; tone: 'seen' | 'good' | 'again' } | null; // 관리자 확인 도장
  maker?: string;                // 만든 사람 (팀 기록)
  fresh?: boolean;               // 내 기록: 이번에 새로 온 도장 (좋아요 · 다시)
  pickable?: boolean;            // 팀 기록: 여러 건 '확인함'으로 고를 수 있음 (끝났고 도장이 없음)
  said?: string;                 // 찾을 때만 쓰는 글: 적은 설명과 고칠 때 적은 말
}

export interface BaeRecordListProps {
  title?: string;                // '내 기록' (기본)
  rows: readonly BaeRecordRowView[];
  graph: RecGraph;               // 같은 기록의 이어짐 (records/model.ts). 줄과 짝이 맞아야 한다
  /** 고른 그림. 이 그림의 선이 진해진다 */
  picked?: string | null;
  quiet?: boolean;               // 고른 그림과 상관없는 그림을 흐리지 않는다 (작업대 아래)
  pickLabel: string;             // 누르면 하는 일 (읽어 주는 이름 뒤에 붙음): '작업판에 올리기' · '고르기'
  onPick(id: string): void;
  onOpen?(id: string): void;     // 두 번 누르기 · Shift+Enter: 한 건 보기
  onClear?(): void;              // 빈 곳을 누르거나 Esc: 고른 것을 놓는다
  onRough?(src: string): void;   // 러프 카드를 누르면 크게 보기
  query: string;
  onQuery(q: string): void;
  onRename?(id: string, name: string): void; // 없으면 이름 붙이기 버튼이 없다
  onAll?(): void;                // '전체 기록' (작업대 아래에서만)
  loading?: boolean;
  error?: string | null;
  onRetry?(): void;
  emptyText?: string;            // '위의 새 배경 만들기로 시작하면 여기에 쌓여요.'
  emptyTitle?: string;           // '아직 만든 그림이 없어요'
  side?: ReactNode;              // 고른 그림의 오른쪽 칸 (기록 탭)
  // ── 팀 기록 (8단계) ──
  scope?: ReactNode;             // 제목 자리의 '내 기록 | 팀 기록' (있으면 제목은 읽어 주기만)
  toolbar?: ReactNode;           // 머리 아래 거르기 줄
  maker?: boolean;               // 만든 사람 칸. 찾기는 서버가 한다
  select?: { picked: ReadonlySet<string>; onToggle(id: string): void } | null; // 여러 건 고르기 (pickable 줄만)
  searchLabel?: string;          // 찾기 칸 안내
  more?: { onMore(): void; loading: boolean; label?: string } | null; // 다음 쪽
  recent?: boolean;              // 서버에 더 오래된 것이 있다 ('최근 100장')
}

/** 도장 한 번 (지금 도장 · 차례 한 줄). tone 이 null 이면 도장을 뺀 줄. */
export interface BaeStampMarkView { id: number; tone: 'seen' | 'good' | 'again' | null; label: string; by: string; when: string; note: string }
/** 한 건 보기의 확인 도장 칸: 지금 도장과 누가 · 언제, 차례, 그리고 검수자에게만 찍는 곳. */
export interface BaeStampPanelView {
  current: BaeStampMarkView | null;
  history: BaeStampMarkView[];
  fresh: boolean;                // 만든 사람: 이번에 새로 온 도장
  edit: { saving: boolean; blocked: string; onStamp(stamp: 'seen' | 'good' | 'again' | null, note: string): void } | null; // blocked: 찍을 수 없는 까닭 ('' = 찍을 수 있음)
}

/** 한 건 보기 (시안 Zoom 바탕) */
export interface BaeJobViewProps {
  backLabel: string;             // '작업대로' · '기록으로'
  onBack(): void;
  title: string;
  kindLabel: string;
  when: string;
  live: { main: string; sub: string } | null;   // 아직 만드는 중
  result: BaeResultView | null;
  failed: { title: string; text: string } | null;
  facts: BaeFactView[];          // 크기 · 그림 · 비용 · 만든 때 · 만든 사람
  mat: BaeMaterialsView;
  fix: BaeFixListView | null;    // 고친 그림이 아니면 null
  half: BaeFixedView | null;     // 표시한 곳만 이어 붙이기 전이면 그 사정: 다 된 그림이 아니라서 저장과 다음 일이 없다
  pd: BaeJobPdView | null;
  /** 있으면 PD 글을 이 모양으로 (PD가 이렇게 이해했어요 · 노란 칸 · 영어 주문서 보기) */
  orderPane?: BaeOrderPaneView | null;
  review?: { v: BaeReviewPaneView; onEdit(): void } | null;   // 내 검수: 그림 위 표시와 적은 말. 고치는 곳은 작업대다
  onSave?(): void;               // PNG 저장
  saves?: BaeSavesView | null; onSaveAs?(kind: BaeSaveKind): void;   // 다른 모양으로 저장
  onNoise?(): void;              // 다듬기: 노이즈 제거
  onLock?(): void;               // 다듬기: 색 맞춤 켜고 끄기
  onUpscale?(): void;            // 다듬기: 4K로 키우기 (창)
  onUseBase?(): void;            // 이어서 만들기: 기준 배경으로 새 컷
  onLayers?(): void;             // 이어서 만들기: 레이어로 나누기 (창)
  onAngle?(): void;              // 이어서 만들기: 다른 각도로 (창)
  onShowPsd?(): void;            // 레이어 작업: PSD가 있는 폴더 열기
  stamp?: BaeStampPanelView | null; // 확인 도장 (8단계)
  /** 코멘트 (9단계): 이 기록의 스레드 — 만든 사람 · 검수자만(서버가 정한다). 서버에 아직 없는 작업이면 null(칸을 그리지 않는다). */
  comments?: { jobId: string; jobName: string | null; focusCommentId?: string | null } | null;
}
