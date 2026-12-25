/** 작업대가 이 PC 에 기억하는 스위치 (설계 5.1 · 5.2). 못 읽거나 깨졌으면 처음 값. */
import type { BaeFixScope } from '../../../shared/bae/edit/scope.ts';
import type { AnglePlainMode } from '../angle/controller.ts';
import type { RecBy, RecSort } from '../records/model.ts';
import { REC, type RecView } from '../records/layout.ts';
import { BAE_AFTER_FIRST, type BaeAfterPick } from './afterSteps.ts';

export interface BenchPrefs {
  /** 재료 칸을 마지막에 어떻게 뒀나 (null = 아직 안 만졌다) */
  matOpen: boolean | null;
  /** 주문서가 오면 바로 그리기 */
  autoDraw: boolean;
  /** 끝나면 이어서 할 일 */
  after: BaeAfterPick;
  /** 종이를 손으로 들춰 봤다 (다시 저절로 들추지 않는다) */
  lifted: boolean;
  /** 고칠 때 어디까지 (설계 5.3). 마지막에 고른 것을 다음에도 쓴다 */
  scope: BaeFixScope;
  /** 고쳐 그리기 전에 무엇을 부탁하는지 먼저 본다 */
  reviewFirst: boolean;
  /** 그림판 도구의 이름을 보인다 (설계 5.4) */
  boardNames: boolean;
  /** 고르는 창의 그림 크기 104~300 (설계 5.5) */
  pickSize: number;
  /** 다른 각도 창에서 그림을 끌면 하는 일 (설계 5.6). '투시만'은 기억하지 않는다 */
  angleDrag: AnglePlainMode;
  /** 기록의 보기 · 모으기(액자와 목록 따로) · 정렬 · 그림 크기 96~280 (설계 5.7). 작업대 아래와 기록 탭, 팀 기록이 같이 쓴다 */
  recView: RecView;
  recBy: { frames: RecBy; list: RecBy };
  recSort: RecSort;
  recSize: number;
}
const FIRST: BenchPrefs = { matOpen: null, autoDraw: false, after: BAE_AFTER_FIRST, lifted: false, scope: 'marks', reviewFirst: false, boardNames: true, pickSize: 158, angleDrag: 'orbit', recView: 'frames', recBy: { frames: 'kin', list: 'none' }, recSort: 'new', recSize: 158 };

const flag = (v: unknown) => (typeof v === 'boolean' ? v : undefined);
const one = <T extends string>(...list: T[]) => (v: unknown): T | undefined => list.find((x) => x === v);
const by = one<RecBy>('kin', 'place', 'sky', 'when', 'none');
const READ: { [K in keyof BenchPrefs]: (v: unknown) => BenchPrefs[K] | undefined } = {
  matOpen: flag, autoDraw: flag, lifted: flag, reviewFirst: flag, boardNames: flag,
  pickSize: (v) => (typeof v === 'number' && v >= 104 && v <= 300 ? v : undefined),
  scope: (v) => (v === 'marks' || v === 'all' ? v : undefined),
  angleDrag: (v) => (v === 'orbit' || v === 'look' || v === 'move' ? v : undefined),
  recView: one<RecView>('frames', 'tree', 'list'), recSort: one<RecSort>('new', 'old', 'name', 'kin'),
  recSize: (v) => (typeof v === 'number' && v >= REC.MIN && v <= REC.MAX ? v : undefined),
  recBy: (v) => { const p = v as Record<string, unknown> | null; const frames = by(p?.frames), list = by(p?.list); return frames && list ? { frames, list } : undefined; },
  after: (v) => {
    const p = v as Partial<BaeAfterPick> | null;
    return p && [p.noise, p.upscale, p.save].every((x) => typeof x === 'boolean') ? { noise: p.noise!, upscale: p.upscale!, save: p.save! } : undefined;
  },
};
const key = (k: keyof BenchPrefs) => 'bae-gyeong.' + k;

export const benchPrefs = {
  get<K extends keyof BenchPrefs>(k: K): BenchPrefs[K] {
    try { const raw = localStorage.getItem(key(k)); return (raw === null ? undefined : READ[k](JSON.parse(raw))) ?? FIRST[k]; } catch { return FIRST[k]; }
  },
  set<K extends keyof BenchPrefs>(k: K, v: BenchPrefs[K]): void {
    try { localStorage.setItem(key(k), JSON.stringify(v)); } catch { /* 기억 못 해도 된다 */ }
  },
};
