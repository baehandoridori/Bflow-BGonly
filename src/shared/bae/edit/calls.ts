/**
 * 고쳐 그리기 통로의 모양 (화면 → 메인 'bae:edit-draw', 테스트 모드도 같은 모양). DOM · Electron · '@/' 없이.
 * 화면은 지금 그림과 표시한 그림을 만들고, 메인은 PD 에게 말을 옮기게 한 뒤 새 그림을 받는다. 표시한 곳만 끼우는 것은 화면 쪽 일꾼이 한다.
 */
import type { BaeJobSummary } from '../jobs';
// @ts-ignore TS5097 — node --test 가 이 파일을 그대로 읽으므로 .ts 확장자가 있어야 한다(officeLive.ts 와 같다).
import { BAE_MARK, type BaeEditRecord } from './marks.ts';
import type { BaeEditNote } from './order.ts';

export interface BaeEditDrawCall {
  jobId: string;
  /** 고치는 그림의 기록 (불러온 그림이면 null) */
  parentJobId: string | null;
  createdAt: string;
  /** 알림에 쓸 이름 */
  label: string;
  /** 그림 모델에 보낼 PNG: [지금 그림 (칠한 것이 있으면 칠한 채), 참고 그림 …] */
  images: Uint8Array[];
  /** 칠하지 않은 지금 그림. 이 PC 에 source.png 로 남아 끼우기와 앞뒤 비교가 쓴다 */
  source: Uint8Array;
  /** 부탁할 크기 (angleOutSize 의 규칙) */
  size: [number, number];
  note: BaeEditNote;
  edit: BaeEditRecord;
  /** 기록의 요약 (edit 은 메인이 얹는다) */
  summary: BaeJobSummary;
  /** 기록에 남길 미리보기 (JPEG 데이터 주소): 고치기 전 그림 · 표시한 그림 · 참고 */
  previews: { rough: string; roughNotes: string | null; refs: string[] };
  quality?: string;
  imageModel?: string;
}
export interface BaeEditDrawOutcome {
  ok: true; jobId: string; png: Uint8Array; w: number; h: number; sec: number; costUsd: number | null; model: string;
  /** PD 가 알아들은 말 (한국어 한 줄). 못 불렀으면 '' */
  heard: string;
  /** PD 를 못 불러서 적은 말을 그대로 보냈다 */
  raw: boolean;
}

/** 지금 그림 하나와 참고 넷 */
export const BAE_EDIT_MAX_IMAGES = 5;
const JPEG_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
const isPng = (b: unknown): b is Uint8Array => b instanceof Uint8Array && b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;

/** 메인이 받기 전에 보는 모양 (문제면 한국어 글, 없으면 null). */
export function baeEditCallProblem(q: unknown): string | null {
  const c = q as BaeEditDrawCall | null;
  if (!c || typeof c !== 'object') return '보낼 재료가 올바르지 않아요.';
  if (!Array.isArray(c.images) || !c.images.length || !c.images.every(isPng) || !isPng(c.source)) return '보낼 그림을 준비하지 못했어요. 다시 해 주세요.';
  if (c.images.length > BAE_EDIT_MAX_IMAGES) return `참고 그림은 ${BAE_EDIT_MAX_IMAGES - 1}장까지 보낼 수 있어요.`;
  if (!Array.isArray(c.size) || c.size.length !== 2 || !c.size.every((v) => Number.isSafeInteger(v) && v >= 256 && v <= 4096 && v % 16 === 0)) return '그림 크기가 올바르지 않아요.';
  const e = c.edit;
  if (!e || e.v !== 1 || (e.scope !== 'marks' && e.scope !== 'all') || e.by !== 'picture' || !Array.isArray(e.marks) || e.marks.length > BAE_MARK.MAX || typeof e.whole !== 'string') return '고칠 곳이 올바르지 않아요.';
  const n = c.note;
  if (!n || !JPEG_URL.test(String(n.clean)) || (n.marked !== null && !JPEG_URL.test(String(n.marked))) || typeof n.whole !== 'string' || n.whole.length > 1000
    || !Array.isArray(n.lines) || n.lines.length > BAE_MARK.MAX || !n.lines.every((l) => l && Number.isSafeInteger(l.n) && typeof l.say === 'string' && l.say.length <= BAE_MARK.SAY)) return '고칠 말이 올바르지 않아요.';
  if (!n.whole.trim() && !n.lines.some((l) => !l.keep && l.say.trim())) return '고칠 말을 적어 주세요.';
  if (!c.summary || typeof c.summary !== 'object' || JSON.stringify(c.summary).length > 60_000 || typeof c.label !== 'string' || c.label.length > 200) return '기록 칸이 올바르지 않아요.';
  const p = c.previews;
  if (!p || !JPEG_URL.test(String(p.rough)) || (p.roughNotes !== null && !JPEG_URL.test(String(p.roughNotes))) || !Array.isArray(p.refs) || !p.refs.every((r) => JPEG_URL.test(String(r)))) return '미리보기가 올바르지 않아요.';
  return null;
}
