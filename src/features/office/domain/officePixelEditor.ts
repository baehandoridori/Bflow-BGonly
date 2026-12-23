/**
 * 도트 편집기의 상태 — 무엇을 그리는 중인지, 쥔 도구·굵기·색, 고른 네모, 되돌리기 기록, 복사해 둔 그림. three·DOM·React 가 없다.
 * 내 캐릭터(포즈 네 장)와 직접 그린 그림(한 장)이 이 편집기 하나를 같이 쓴다. 화면(ui/OfficePixelEditor.tsx)은 getState 를
 * 그리고 마우스·키를 이 함수들로 넘기기만 한다.
 *
 * 그림판의 점은 그 자리에서 바꾼다(열 때 받은 OfficePixels 가 곧 사무실에 걸린 그림이다). 바뀔 때마다 onChange 를 부른다:
 * 끄는 중에는 save=false(화면만 따라온다), 한 획·한 번의 편집이 끝나면 save=true(저장할 때).
 *
 * 고른 네모(선택 도구): 끌거나 방향키로 옮기기 시작하면 그 안의 점들을 '떠서' 들고 다닌다(float). 뜬 조각은 선택을 풀 때까지
 * 아래 그림과 섞이지 않는다 — 몇 번을 옮겨도 지나간 자리의 그림이 딸려 오지 않는다. 그림판에는 늘 '아래 그림 + 뜬 조각'이
 * 그려져 있으므로, 선택을 풀 때 따로 할 일이 없다.
 *
 * 되돌리기는 그림 전체(캐릭터는 네 포즈 모두)를 통째로 기억한다. 되돌리면 선택은 풀린다.
 */
import { mirrorOfficePixels } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';
import {
  OFFICE_CLEAR, cloneOfficePixels, officeClearRect, officeCopyRect, officeDab, officeDabLine, officeFlipInPlace, officeFlood, officeGetPixel,
  officeHexToRgba, officeHsvToRgb, officePasteWhole, officeRectBetween, officeRgbToHex, officeRgbToHsv, officeStamp,
} from './officePixelEdit.ts';
import type { OfficePixelRect } from './officePixelEdit.ts';

export type OfficePixelTool = 'pen' | 'erase' | 'fill' | 'pick' | 'select';
/** 붓 굵기(점). 판마다 보이는 것이 다르다: 1·2·3, 또렷한 소품의 64점 판은 1·2·4·8(ui/OfficePixelPane.tsx 의 sizes). */
export type OfficeBrushSize = 1 | 2 | 3 | 4 | 8;

/** 기본 색 24개(맛보기와 같다). 여기에 없는 색으로 그리면 '내 색'에 모인다. */
export const OFFICE_BASE_COLORS: readonly string[] = [
  '#1d1b26', '#2f2a35', '#55586b', '#8b8da3', '#e9e4d8', '#ffffff',
  '#6b4a3a', '#b9684a', '#e0a340', '#fdcb6e', '#f1c9a5', '#e9bd96',
  '#e0675a', '#d77a9b', '#a8656a', '#6c5ce7', '#a29bfe', '#3a3d52',
  '#3d5f9e', '#4a6fb5', '#86cfe6', '#2aa198', '#4f8a5b', '#63a56e',
];

export const OFFICE_PIXEL_UNDO_LIMIT = 50;

/** 그리는 대상. 캐릭터는 D·U·L·R 네 장, 직접 그린 그림은 A 한 장(세운 그림은 앞 A · 옆 S · 뒤 B 세 장). 모든 장의 크기가 같다. */
export interface OfficePixelDoc {
  kind: 'char' | 'art';
  layers: Readonly<Record<string, OfficePixels>>;
  /** 처음 보여 줄 장. */
  cur: string;
  /**
   * 이 그림이 캐릭터의 옆모습이다(한 장뿐인 그림 — 동작 탭의 왼쪽 · 오른쪽 칸). 캐릭터(kind 'char')의 L · R 처럼 좌우 대칭으로 그리지 않고
   * '반대쪽에도 같이'를 보인다. 반대쪽 그림은 이 문서에 없으므로 부른 쪽이 onChange 에서 그린다(ui/OfficeAnimator.tsx). 주지 않으면 예전 그대로다.
   */
  side?: boolean;
}

export interface OfficePixelEditorState {
  open: boolean;
  kind: 'char' | 'art';
  /** 지금 그리는 장(캐릭터의 포즈). */
  cur: string;
  w: number;
  h: number;
  tool: OfficePixelTool;
  size: OfficeBrushSize;
  /** 지금 색(#rrggbb)과, 색 판에서의 자리(색상 0~360, 채도 0~1, 밝기 0~1). */
  color: string;
  hsv: readonly [number, number, number];
  /** 좌우 대칭으로 그리기(캐릭터는 켜진 채로, 직접 그린 그림은 꺼진 채로 시작한다). 옆모습에서는 쓰지 않는다. */
  mirror: boolean;
  /** 옆모습: 한쪽을 고치면 반대쪽이 뒤집힌 그림으로 바뀐다. */
  link: boolean;
  /** 지금 장이 캐릭터의 옆모습(왼쪽·오른쪽)인지. */
  side: boolean;
  /** 고른 네모. 끄는 중인 네모도 여기에 담긴다. */
  selection: OfficePixelRect | null;
  canUndo: boolean;
  canRedo: boolean;
  canPaste: boolean;
  message: string;
  /** 그림이 바뀔 때마다 하나씩 는다(그림판을 다시 그릴 때를 안다). */
  rev: number;
}

export interface OfficePixelEditorOptions {
  /**
   * 그림이 바뀌었다. save 가 false 면 끄는 중이라 화면만 따라오면 된다.
   * mark: 이름표를 붙인 일(replaceAll 의 mark)을 되돌리기 · 다시 하기로 무르거나 다시 했을 때만 그 이름표가 온다 — 그 일과 함께 바뀐
   * 그림 밖의 것(옷을 갈아입을 때 다시 만든 동작)도 함께 무르게. 그 일을 처음 할 때는 오지 않는다(부른 쪽이 이미 안다).
   */
  onChange?: (doc: OfficePixelDoc, save: boolean, mark?: string) => void;
  /** 기본 색에 없는 색으로 그렸다. */
  onColorUsed?: (hex: string) => void;
  /**
   * 한 장짜리 그림(kind 'art')의 좌우 대칭을 켠 채로 시작한다. 주지 않으면 꺼진 채다(직접 그린 그림). 동작 탭은 캐릭터를 그리므로 켠다 —
   * 그림 탭과 같게(한솔 결정 11). 이 편집기 안에서 바꾼 것은 다른 그림을 열어도 그대로 간다.
   */
  mirror?: boolean;
}

type Snapshot = Record<string, Uint8ClampedArray>;
/** 되돌리기 · 다시 하기의 한 칸: 그 일의 앞(되돌리기) 또는 뒤(다시 하기)의 그림과, 그 일에 붙인 이름표(없으면 ''). */
interface UndoStep { layers: Snapshot; mark: string }
type Gesture =
  | { type: 'stroke'; lastX: number; lastY: number }
  | { type: 'marquee'; ax: number; ay: number; moved: boolean }
  | { type: 'move'; startX: number; startY: number; fromX: number; fromY: number; moved: boolean };
type Clip = { type: 'layer'; pixels: OfficePixels } | { type: 'piece'; pixels: OfficePixels; x: number; y: number };
/** 떠서 들고 다니는 조각과, 그 조각을 뺀 아래 그림. */
interface Float { piece: OfficePixels; base: Uint8ClampedArray }

export interface OfficePixelKey { code: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean }

const CLOSED: OfficePixelEditorState = {
  open: false, kind: 'char', cur: '', w: 0, h: 0, tool: 'pen', size: 1, color: '#6c5ce7', hsv: [248, 0.6, 0.91], mirror: true, link: true, side: false,
  selection: null, canUndo: false, canRedo: false, canPaste: false, message: '', rev: 0,
};

export class OfficePixelEditor {
  private readonly options: OfficePixelEditorOptions;
  /** 그림 밑에 비치는 그림(표정 · 모자를 그릴 때의 몸). 색 뽑기가 빈 점에서는 여기의 색을 집는다. 같은 크기여야 한다. */
  under: OfficePixels | null = null;
  private doc: OfficePixelDoc | null = null;
  private cur = '';
  private tool: OfficePixelTool = 'pen';
  private size: OfficeBrushSize = 1;
  private color = CLOSED.color;
  private hsv: [number, number, number] = [248, 0.6, 0.91];
  private mirrorChar = true;
  private mirrorArt = false;
  private link = true;
  private sel: OfficePixelRect | null = null;
  private float: Float | null = null;
  private gesture: Gesture | null = null;
  private undoStack: UndoStep[] = [];
  private redoStack: UndoStep[] = [];
  private clip: Clip | null = null;
  private message = '';
  private rev = 0;
  private state: OfficePixelEditorState = CLOSED;
  private readonly listeners = new Set<() => void>();

  constructor(options: OfficePixelEditorOptions = {}) {
    this.options = options;
    this.mirrorArt = options.mirror === true;
  }

  readonly getState = (): OfficePixelEditorState => this.state;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  /** 지금 그리는 장. 닫혀 있으면 null. */
  layer(): OfficePixels | null {
    return this.doc ? this.doc.layers[this.cur] ?? null : null;
  }

  /** 열려 있는 그림의 한 장(뒷판에 다른 포즈를 비출 때처럼 읽기만 한다). */
  layerOf(key: string): OfficePixels | null {
    return this.doc && Object.prototype.hasOwnProperty.call(this.doc.layers, key) ? this.doc.layers[key] : null;
  }

  // ─── 열고 닫기 ───

  /** 그릴 그림을 연다. 되돌리기 기록과 선택은 비운다(복사해 둔 그림과 색·도구는 그대로 간다). */
  open(doc: OfficePixelDoc): void {
    // 다른 그림을 끌던 중이었으면 그 그림에 그린 데까지 저장하고 넘어간다.
    this.pointerUp();
    this.doc = doc;
    this.cur = Object.prototype.hasOwnProperty.call(doc.layers, doc.cur) ? doc.cur : Object.keys(doc.layers)[0] ?? '';
    this.undoStack = []; this.redoStack = []; this.sel = null; this.float = null; this.gesture = null; this.message = '';
    this.rev += 1;
    this.emit();
  }

  close(): void {
    if (!this.doc) return;
    // 끌던 획이 있으면 그린 데까지 저장하고 닫는다.
    this.pointerUp();
    this.doc = null; this.cur = '';
    this.undoStack = []; this.redoStack = []; this.sel = null; this.float = null; this.gesture = null; this.message = '';
    this.emit();
  }

  // ─── 도구·색 ───

  setTool(tool: OfficePixelTool): void {
    if (tool === this.tool) return;
    // 끌던 중에 도구 키를 눌렀으면 거기까지를 한 획으로 끝낸다(그린 데까지 남기고 저장한다).
    this.pointerUp();
    // 선택 도구를 내려놓으면 고른 네모도 푼다(붓이 고른 네모 안에만 찍히는 것은 아니다).
    if (this.tool === 'select') this.dropSelection();
    this.tool = tool;
    this.emit();
  }

  setSize(size: OfficeBrushSize): void {
    if (size !== 1 && size !== 2 && size !== 3 && size !== 4 && size !== 8) return;
    this.size = size;
    this.emit();
  }

  /** 색을 고른다(견본, 색 뽑기). 지우개나 색 뽑기를 쥐고 있었으면 연필로 돌아간다. */
  setColor(hex: string): void {
    if (!/^#[0-9a-f]{6}$/.test(hex)) return;
    const [r, g, b] = officeHexToRgba(hex), hsv = officeRgbToHsv(r, g, b);
    // 무채색이면 색상 띠의 자리를 그대로 둔다(회색을 골랐다고 띠가 빨강으로 튀지 않게).
    if (hsv[1] === 0 || hsv[2] === 0) hsv[0] = this.hsv[0];
    this.color = hex; this.hsv = hsv;
    if (this.tool === 'erase' || this.tool === 'pick') this.tool = 'pen';
    this.emit();
  }

  /** 색 판·색상 띠에서 직접 고른다. 판 위의 자리는 받은 값 그대로 둔다. */
  setHsv(h: number, s: number, v: number): void {
    const clamp = (value: number, max: number) => (Number.isFinite(value) ? Math.max(0, Math.min(max, value)) : 0);
    this.hsv = [clamp(h, 359.999), clamp(s, 1), clamp(v, 1)];
    const [r, g, b] = officeHsvToRgb(this.hsv[0], this.hsv[1], this.hsv[2]);
    this.color = officeRgbToHex(r, g, b);
    if (this.tool === 'erase' || this.tool === 'pick') this.tool = 'pen';
    this.emit();
  }

  toggleMirror(): void {
    if (!this.doc) return;
    if (this.doc.kind === 'char') this.mirrorChar = !this.mirrorChar; else this.mirrorArt = !this.mirrorArt;
    this.emit();
  }

  toggleLink(): void {
    this.link = !this.link;
    this.say(this.link ? '이제 한쪽을 고치면 반대쪽이 뒤집힌 그림으로 덮어써집니다.' : '이제 왼쪽과 오른쪽을 따로 그립니다.');
  }

  /** 캐릭터의 다른 포즈(세운 그림이면 다른 면)로 간다. */
  setPose(key: string): void {
    const doc = this.doc;
    if (!doc || key === this.cur || !Object.prototype.hasOwnProperty.call(doc.layers, key)) return;
    this.pointerUp();
    this.dropSelection();
    this.cur = key; this.rev += 1; this.message = '';
    this.emit();
  }

  // ─── 마우스 (그림판의 점 자리로 받는다. 끄는 동안에는 그림판 밖의 자리도 온다) ───

  /** 눌렀다. 끌기가 시작됐으면 true(화면이 포인터를 붙잡는다). */
  pointerDown(x: number, y: number): boolean {
    const layer = this.layer();
    if (!layer || x < 0 || y < 0 || x >= layer.w || y >= layer.h) return false;
    // 앞의 끌기가 끝났다는 소식을 못 받았으면(두 번째 손가락, 놓친 뗌) 여기서 끝낸다.
    this.pointerUp();
    if (this.tool === 'pick') {
      const own = officeGetPixel(layer, x, y), c = own?.[3] || !this.under ? own : officeGetPixel(this.under, x, y);
      if (!c || c[3] === 0) this.setTool('erase'); else this.setColor(officeRgbToHex(c[0], c[1], c[2]));
      return false;
    }
    if (this.tool === 'select') {
      const sel = this.sel;
      if (sel && x >= sel.x && y >= sel.y && x < sel.x + sel.w && y < sel.y + sel.h) {
        this.gesture = { type: 'move', startX: x, startY: y, fromX: sel.x, fromY: sel.y, moved: false };
      } else {
        this.dropSelection();
        this.gesture = { type: 'marquee', ax: x, ay: y, moved: false };
        this.emit();
      }
      return true;
    }
    this.dropSelection();
    this.pushUndo();
    if (this.tool !== 'erase' && !OFFICE_BASE_COLORS.includes(this.color)) this.options.onColorUsed?.(this.color);
    if (this.tool === 'fill') {
      // 이미 그 색이면 바뀐 것이 없다: 되돌리기에 남기지 않는다.
      if (officeFlood(layer, x, y, officeHexToRgba(this.color))) this.commit(true); else { this.undoStack.pop(); this.emit(); }
      return false;
    }
    this.gesture = { type: 'stroke', lastX: x, lastY: y };
    officeDab(layer, x, y, this.size, this.ink(), this.strokeMirror());
    this.commit(false);
    return true;
  }

  /** jump: 보이는 데(그림판의 '몸 크게')의 밖을 지나 돌아왔다 — 그 사이를 선으로 잇지 않는다. */
  pointerMove(x: number, y: number, jump = false): void {
    const layer = this.layer(), gesture = this.gesture;
    if (!layer || !gesture) return;
    if (gesture.type === 'stroke') {
      if (x === gesture.lastX && y === gesture.lastY) return;
      officeDabLine(layer, jump ? x : gesture.lastX, jump ? y : gesture.lastY, x, y, this.size, this.ink(), this.strokeMirror());
      gesture.lastX = x; gesture.lastY = y;
      this.commit(false);
    } else if (gesture.type === 'marquee') {
      if (x !== gesture.ax || y !== gesture.ay) gesture.moved = true;
      this.sel = gesture.moved ? officeRectBetween(gesture.ax, gesture.ay, x, y, layer.w, layer.h) : null;
      this.emit();
    } else {
      const dx = x - gesture.startX, dy = y - gesture.startY;
      if (!gesture.moved) {
        if (!dx && !dy) return;
        this.pushUndo(); this.lift(); gesture.moved = true;
      }
      this.placeFloat(gesture.fromX + dx, gesture.fromY + dy);
      this.commit(false);
    }
  }

  pointerUp(): void {
    const gesture = this.gesture;
    this.gesture = null;
    if (!gesture || !this.doc) return;
    if (gesture.type === 'stroke') this.commit(true);
    else if (gesture.type === 'move') { if (gesture.moved) this.commit(true); }
    else {
      if (!gesture.moved) this.sel = null;
      this.message = this.sel ? '끌거나 방향키로 옮기세요. Esc로 선택을 풉니다.' : '';
      this.emit();
    }
  }

  /**
   * 끌기가 중간에 끊겼다: 그린 데까지는 남긴다(되돌리기로 취소할 수 있다).
   * 끌던 것을 버리는 자리는 모두 pointerUp 을 거친다(Esc·도구 키·포즈 바꾸기·전체 고르기·다른 그림 열기·닫기) — 그냥 잊으면
   * 화면에는 그려져 있는데 저장은 안 된 점이 남는다. 바로 뒤에 통째로 저장하는 일(붙여넣기·뒤집기·비우기·되돌리기)은 그 저장에 함께 실린다.
   */
  pointerCancel(): void {
    this.pointerUp();
  }

  // ─── 되돌리기 ───

  // 이름표는 그 일에 붙어 다닌다: 되돌리면 다시 하기 쪽으로, 다시 하면 되돌리기 쪽으로 함께 옮겨 간다.
  undo(): void {
    if (!this.doc || !this.undoStack.length) return;
    const step = this.undoStack.pop() as UndoStep;
    this.redoStack.push({ layers: this.snap(), mark: step.mark });
    this.restore(step.layers, '한 단계 되돌렸어요.', step.mark);
  }

  redo(): void {
    if (!this.doc || !this.redoStack.length) return;
    const step = this.redoStack.pop() as UndoStep;
    this.undoStack.push({ layers: this.snap(), mark: step.mark });
    this.restore(step.layers, '다시 적용했어요.', step.mark);
  }

  // ─── 복사·붙여넣기·뒤집기·비우기 (고른 네모가 있으면 그 부분만, 없으면 지금 장 전체) ───

  copy(): void {
    const layer = this.layer();
    if (!layer) return;
    if (this.sel) {
      this.clip = { type: 'piece', pixels: this.float ? cloneOfficePixels(this.float.piece) : officeCopyRect(layer, this.sel), x: this.sel.x, y: this.sel.y };
      this.say('고른 부분을 복사했어요.');
    } else {
      this.clip = { type: 'layer', pixels: cloneOfficePixels(layer) };
      this.say(this.doc?.kind === 'char' ? '복사했어요. 다른 포즈로 가서 붙여넣으세요.' : '복사했어요.');
    }
  }

  /** 고른 부분을 잘라 낸다. 고른 것이 없으면 아무 일도 없고 false. */
  cut(): boolean {
    if (!this.sel || !this.layer()) return false;
    this.copy();
    this.removeSelection('잘라냈어요. 붙여넣기로 다시 놓을 수 있어요.');
    return true;
  }

  /** note: 붙여넣은 뒤의 알림 줄에 덧붙일 말(옆모습에 붙이며 '반대쪽에도 같이'를 껐을 때 — ui/OfficePixelPane.tsx). */
  paste(note = ''): void {
    const layer = this.layer(), clip = this.clip;
    if (!layer) return;
    if (!clip) { this.say('먼저 가져올 그림을 복사해 주세요.'); return; }
    this.gesture = null;
    this.pushUndo();
    this.dropSelection();
    if (clip.type === 'layer') {
      officePasteWhole(layer, clip.pixels);
      this.message = '붙여넣었어요. 되돌리기로 취소할 수 있어요.';
    } else {
      // 조각은 떠 있는 채로 놓인다: 바로 끌거나 방향키로 옮길 수 있다.
      const piece = cloneOfficePixels(clip.pixels);
      const x = Math.max(0, Math.min(clip.x, layer.w - piece.w)), y = Math.max(0, Math.min(clip.y, layer.h - piece.h));
      this.float = { piece, base: new Uint8ClampedArray(layer.data) };
      this.sel = { x, y, w: piece.w, h: piece.h };
      this.placeFloat(x, y);
      this.tool = 'select';
      this.message = '붙여넣었어요. 끌거나 방향키로 옮기세요.';
    }
    if (note) this.message += ' ' + note;
    this.commit(true);
  }

  flip(): void {
    const layer = this.layer();
    if (!layer) return;
    this.gesture = null;
    this.pushUndo();
    if (this.sel) {
      this.lift();
      if (this.float) officeFlipInPlace(this.float.piece);
      this.placeFloat(this.sel.x, this.sel.y);
    } else officeFlipInPlace(layer);
    this.message = '좌우를 뒤집었어요.';
    this.commit(true);
  }

  clear(): void {
    const layer = this.layer();
    if (!layer) return;
    // 고른 네모가 있으면 그 부분만 비운다(복사 · 뒤집기와 같은 규칙). 예전에는 네모를 무시하고 장 전체를 비웠다 —
    // 머리만 골라 '비우기'를 누르면 그 방향의 그림이 통째로 사라졌다.
    if (this.sel) { this.removeSelection('고른 부분을 비웠어요. 되돌리기로 취소할 수 있어요.'); return; }
    this.gesture = null;
    this.pushUndo();
    layer.data.fill(0);
    this.message = '비웠어요. 되돌리기로 취소할 수 있어요.';
    this.commit(true);
  }

  /**
   * 모든 장을 받은 그림으로 바꾼다(기본 캐릭터로 돌아갈 때). 이름과 크기가 같은 장만 바꾼다. 되돌리기 한 번으로 돌아온다.
   * mark: 이 일의 이름표(없어도 된다). 이 일을 되돌리기 · 다시 하기로 무르거나 다시 할 때 onChange 의 셋째 값으로 온다
   * (옷 갈아입기 — 그때 다시 만든 동작도 함께 무른다, ui/OfficeCharPanel.tsx).
   */
  replaceAll(layers: Readonly<Record<string, OfficePixels>>, message: string, mark = ''): void {
    const doc = this.doc;
    if (!doc) return;
    this.gesture = null;
    this.pushUndo(mark);
    this.dropSelection();
    for (const key of Object.keys(doc.layers)) {
      const to = doc.layers[key], from = Object.prototype.hasOwnProperty.call(layers, key) ? layers[key] : null;
      if (from && from.w === to.w && from.h === to.h) to.data.set(from.data);
    }
    this.message = message;
    this.commit(true, true);
  }

  // ─── 고른 네모 ───

  /** 지금 장 전체를 고른다. */
  selectAll(): void {
    const layer = this.layer();
    if (!layer) return;
    this.pointerUp();
    this.dropSelection();
    this.tool = 'select';
    this.sel = { x: 0, y: 0, w: layer.w, h: layer.h };
    this.say('전체를 골랐어요. 끌거나 방향키로 옮기세요.');
  }

  /** 고른 부분을 한 점씩 옮긴다. 고른 것이 없으면 false. */
  nudge(dx: number, dy: number): boolean {
    if (!this.sel || !this.layer() || this.gesture) return false;
    this.pushUndo();
    this.lift();
    this.placeFloat(this.sel.x + dx, this.sel.y + dy);
    this.commit(true);
    return true;
  }

  /** 고른 부분을 지운다. 고른 것이 없으면 false. */
  removeSelection(message = '고른 부분을 지웠어요.'): boolean {
    const layer = this.layer();
    if (!this.sel || !layer) return false;
    this.gesture = null;
    this.pushUndo();
    if (this.float) layer.data.set(this.float.base); else officeClearRect(layer, this.sel);
    this.sel = null; this.float = null;
    this.message = message;
    this.commit(true);
    return true;
  }

  /** 선택을 푼다(Esc). 끌던 중이면 그린 데까지·옮긴 데까지 남기고 끝낸다. 풀 것이 없으면 false. */
  deselect(): boolean {
    if (!this.sel && !this.gesture) return false;
    this.pointerUp();
    this.dropSelection();
    this.say('');
    return true;
  }

  /**
   * 편집기의 키: Ctrl+Z 되돌리기, Ctrl+Y·Ctrl+Shift+Z 다시 하기, Ctrl+C·X·V 복사·잘라내기·붙여넣기, Ctrl+A 전체 고르기,
   * 고른 네모가 있을 때의 방향키(한 점씩 옮기기)·Delete(지우기)·Esc(풀기). 받은 키면 true. 키의 위치(code)로 읽는다.
   */
  key(event: OfficePixelKey): boolean {
    if (!this.doc || event.altKey) return false;
    if (event.ctrlKey || event.metaKey) {
      if (event.code === 'KeyZ') { if (event.shiftKey) this.redo(); else this.undo(); return true; }
      if (event.shiftKey) return false;
      if (event.code === 'KeyY') { this.redo(); return true; }
      if (event.code === 'KeyC') { this.copy(); return true; }
      if (event.code === 'KeyX') return this.cut();
      if (event.code === 'KeyV') { this.paste(); return true; }
      if (event.code === 'KeyA') { this.selectAll(); return true; }
      return false;
    }
    if (event.code === 'ArrowLeft') return this.nudge(-1, 0);
    if (event.code === 'ArrowRight') return this.nudge(1, 0);
    if (event.code === 'ArrowUp') return this.nudge(0, -1);
    if (event.code === 'ArrowDown') return this.nudge(0, 1);
    if (event.code === 'Delete' || event.code === 'Backspace') return this.removeSelection();
    if (event.code === 'Escape') return this.deselect();
    return false;
  }

  // ─── 안쪽 ───

  private side(): boolean {
    return this.doc?.side === true || (this.doc?.kind === 'char' && (this.cur === 'L' || this.cur === 'R'));
  }

  private mirrorOn(): boolean {
    return this.doc?.kind === 'art' ? this.mirrorArt : this.mirrorChar;
  }

  private strokeMirror(): boolean {
    return this.mirrorOn() && !this.side();
  }

  private ink() {
    return this.tool === 'erase' ? OFFICE_CLEAR : officeHexToRgba(this.color);
  }

  private snap(): Snapshot {
    const out: Snapshot = {}, layers = this.doc?.layers ?? {};
    for (const key of Object.keys(layers)) out[key] = new Uint8ClampedArray(layers[key].data);
    return out;
  }

  private pushUndo(mark = ''): void {
    this.undoStack.push({ layers: this.snap(), mark });
    if (this.undoStack.length > OFFICE_PIXEL_UNDO_LIMIT) this.undoStack.shift();
    this.redoStack = [];
  }

  private restore(snapshot: Snapshot, message: string, mark = ''): void {
    const doc = this.doc;
    if (!doc) return;
    this.dropSelection(); this.gesture = null;
    // 직접 그린 그림(세운 그림의 앞 · 옆 · 뒤)은 되돌린 것이 다른 면에 있으면 그 면을 보여 준다 — 보이지 않는 면이 말없이 바뀌지 않게.
    // 캐릭터는 예전 그대로(지금 포즈에 머문다).
    const moved = Object.keys(snapshot).filter((key) => {
      const now = doc.layers[key]?.data, then = snapshot[key];
      if (!now || now.length !== then.length) return false;
      for (let i = 0; i < now.length; i += 1) if (now[i] !== then[i]) return true;
      return false;
    });
    for (const key of Object.keys(snapshot)) doc.layers[key]?.data.set(snapshot[key]);
    if (doc.kind === 'art' && moved.length > 0 && !moved.includes(this.cur)) this.cur = moved[0];
    this.message = message;
    // 통째로 되돌린 그림이다: 옆모습을 반대쪽에 다시 뒤집어 덮지 않는다.
    this.commit(true, true, mark);
  }

  private dropSelection(): void {
    this.sel = null; this.float = null;
  }

  /** 고른 네모 안의 점들을 떠서 든다. 그림판의 모습은 달라지지 않는다. */
  private lift(): void {
    const layer = this.layer(), sel = this.sel;
    if (!layer || !sel || this.float) return;
    const piece = officeCopyRect(layer, sel), below = cloneOfficePixels(layer);
    officeClearRect(below, sel);
    this.float = { piece, base: below.data };
  }

  /** 뜬 조각을 이 자리에 놓은 모습으로 그림판을 다시 그린다. 조각이 그림판 밖으로 통째로 나가지는 않는다. */
  private placeFloat(x: number, y: number): void {
    const layer = this.layer(), sel = this.sel, float = this.float;
    if (!layer || !sel || !float) return;
    sel.x = Math.max(1 - sel.w, Math.min(layer.w - 1, x));
    sel.y = Math.max(1 - sel.h, Math.min(layer.h - 1, y));
    this.sel = { ...sel };
    layer.data.set(float.base);
    officeStamp(layer, float.piece, sel.x, sel.y);
  }

  /** 그림이 바뀌었다. plain 은 되돌리기처럼 모든 장을 통째로 바꿨을 때다. mark 는 되돌리기 · 다시 하기로 무른 일의 이름표다. */
  private commit(save: boolean, plain = false, mark = ''): void {
    const doc = this.doc;
    if (!doc) return;
    if (!plain && this.link && this.side()) {
      const other = doc.layers[this.cur === 'L' ? 'R' : 'L'], mine = doc.layers[this.cur];
      if (other && mine) other.data.set(mirrorOfficePixels(mine).data);
    }
    this.rev += 1;
    if (mark) this.options.onChange?.(doc, save, mark);
    else this.options.onChange?.(doc, save);
    this.emit();
  }

  private say(message: string): void {
    this.message = message;
    this.emit();
  }

  private emit(): void {
    const doc = this.doc, layer = this.layer();
    this.state = doc && layer ? {
      open: true, kind: doc.kind, cur: this.cur, w: layer.w, h: layer.h, tool: this.tool, size: this.size, color: this.color, hsv: this.hsv,
      mirror: this.mirrorOn(), link: this.link, side: this.side(), selection: this.sel,
      canUndo: this.undoStack.length > 0, canRedo: this.redoStack.length > 0, canPaste: this.clip !== null, message: this.message, rev: this.rev,
    } : { ...CLOSED, tool: this.tool, size: this.size, color: this.color, hsv: this.hsv, link: this.link, canPaste: this.clip !== null, rev: this.rev };
    for (const listener of [...this.listeners]) listener();
  }
}

// ─── 밑그림 기억 (내 캐릭터의 '현재 그림을 밑그림으로' — ui/OfficePixelPane.tsx) ───

/** 밑그림: 방향마다 고정해 둔 원본, 그리고 지금 그것을 비춰 보고 있는지. */
export interface OfficeTraceKeep { traces: Readonly<Record<string, OfficePixels>>; show: boolean }
/**
 * 계정마다 하나. 그림 창고(domain/officeArtStore.ts)는 사무실에 들어올 때마다 새로 만들어지므로 창고가 아니라 계정으로 기억한다 —
 * 패널을 닫았다 열어도, 사무실 화면을 나갔다 와도 이 창을 닫기 전까지(앱을 끄거나 사무실 새 창을 닫으면 사라진다) 남는다. 파일에는 적지 않는다.
 */
const keptTraces = new Map<string, OfficeTraceKeep>();

/** 그 계정의 밑그림(없으면 빈 것). */
export function officeTraceRestore(account: string): OfficeTraceKeep {
  return keptTraces.get(account) ?? { traces: {}, show: false };
}

/** 그 계정의 밑그림을 적어 둔다(밑그림이 바뀔 때마다). 다른 계정의 것은 건드리지 않는다. */
export function officeTraceSave(account: string, keep: OfficeTraceKeep): void {
  keptTraces.set(account, keep);
}
