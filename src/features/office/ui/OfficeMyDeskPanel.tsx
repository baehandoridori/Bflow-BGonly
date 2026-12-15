/**
 * 내 책상 패널 — 내 자리 앞의 책상에 소품을 올리고, 끌어서 옮기고, 내 소품을 만들고(그리기 · 그림 넣기), 모니터 수를 고른다(3차 3-5).
 *
 * **꾸미기 권한과 따로다.** 배치(가구 · 방)를 고치는 꾸미기 패널과 달리, 이 패널은 사무실에 들어온 사람이면 누구나 연다 — 고치는 것은
 * 자기 책상 위뿐이다(domain/officeDeskStore.ts 에 권한 값이 없다). 내 자리가 없거나 그 앞에 책상이 없으면 그 까닭만 알린다.
 *
 * 위의 책상 그림은 장면과 같은 그리는 법으로 찍은 것이다(render/officeFurnitureSketch.ts 의 officeSketchShot — 책상은 가구의,
 * 소품은 render/officeDeskItemMesh.ts 의 그리는 법). 소품마다 단추 하나다: 끌면 1/16칸 눈금으로 따라오고(손을 놓을 때 저장),
 * 포커스를 두고 방향키로 한 눈금씩 옮기고, Delete 로 치운다. 사무실의 내 책상이 그 자리에서 함께 바뀐다(무대가 같은 store 를 듣는다).
 *
 * 내가 만든 소품(domain/officeArtStore.ts 의 deskArts — 가구로 놓는 '직접 그린 그림'과 따로 센다)은 셋이다: 손으로 그린 64점, 넣은 그림
 * 128점(파일 · 끌어 놓기 · 붙여넣기 — officeDeskPictureFile.ts. 점으로 고치지 않고 다른 그림으로 바꾼다), 예전에 그린 16점. 그리는 동안에는
 * 패널이 도트 편집기로 바뀌고 서버로 보내는 것은 마칠 때까지 모은다(onDrawing). 그림을 지우면 그 그림으로 올려 둔 소품부터 치운다.
 *
 * 키: 맨 바깥에 data-office-keys 를 단다 — 포커스가 이 안에 있으면 무대가 키를 쓰지 않는다. 패널이 열려 있는 동안에는 무대도 키와
 * 누르기를 받지 않는다(OfficeStage.setOpen('mydesk')). Esc 는 패널을 닫는다(그리는 동안에는 편집기의 것이다).
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { DragEvent as ReactDragEvent, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { OFFICE_DESK_ART_SIZE, OFFICE_DESK_FINE_DRAW, OFFICE_DESK_FINE_PHOTO, OFFICE_MAX_DESK_ARTS, officeDeskArtNumber } from '@/shared/officeArt';
import { OFFICE_MY_DESK_MAX_ITEMS, OFFICE_MY_DESK_STEP } from '@/shared/officeLayout';
import type { OfficeProp } from '@/shared/officeLayout';
import { OFFICE_ART_LOCKED_NOTE, OFFICE_DESK_ART_LIMIT_NOTE } from '../domain/officeArtStore';
import type { OfficeArtStore, OfficeDeskArtPiece } from '../domain/officeArtStore';
import type { OfficeDecoStore } from '../domain/officeDecoStore';
import { officeDeskDenser, officeDeskPicturesSay } from '../domain/officeDeskPicture';
import type { OfficeDeskStore } from '../domain/officeDeskStore';
import { OFFICE_DESK_ART_CELLS, OFFICE_DESK_ITEMS, OFFICE_DESK_ITEM_KINDS, OFFICE_MY_DESK_KIND, officeDeskItemSteps, officeMyDeskView } from '../domain/officeDeskTop';
import { officeFurniture, officeFurnitureOption } from '../domain/officeFurniture';
import { officePixelsBlank } from '../domain/officePixelEdit';
import { OfficePixelEditor } from '../domain/officePixelEditor';
import type { OfficePixels } from '../domain/officePixels';
import type { OfficeDeskThing } from '../domain/officeSpot';
import { OFFICE_DESK_PICTURE_TYPES, readOfficeDeskPicture } from '../officeDeskPictureFile';
import { officeDeskBrush, officeDeskItemBuilder } from '../render/officeDeskItemMesh';
import { OFFICE_SKETCH_H, OFFICE_SKETCH_W, officeSketchParts, officeSketchShot, officeSketchSpot, officeSketchSpotBack } from '../render/officeFurnitureSketch';
import type { OfficeSketchShot } from '../render/officeFurnitureSketch';
import { DecoActions, DecoChoices, DecoGroup, DecoHead, DecoHelp, DecoRow, DecoSteps, useOfficePanelEsc } from './OfficeDecoKit';
import type { DecoChoice } from './OfficeDecoKit';
import { OfficePixelPane, OfficePixelThumb } from './OfficePixelPane';

/** 책상 그림의 한 칸(점)과, 화면에서 한 점의 크기(px). 사무실의 도트 한 점(1/32칸)이 여기서는 2×2점이다. */
const CELL = 64, SCALE = 2;
/** 미리 그려 둔 소품은 두 배 촘촘하게 찍어 반으로 줄여 그린다(한 칸 128점 — 소품의 그림 한 점이 화면의 한 점): 크기는 그대로고 또렷하다. */
const ITEM_FINE = 2;
/** Shift 를 누른 방향키는 이만큼씩 민다(눈금). */
const BIG_NUDGE = 4;
/** 목록의 작은 그림 한 변(px). */
const THUMB = 48;
const LIMIT_NOTE = `소품은 ${OFFICE_MY_DESK_MAX_ITEMS}개까지 올릴 수 있어요.`;

// ─── 찍어 둔 그림들(같은 것을 다시 찍지 않는다) ───

const itemShots = new Map<string, OfficeSketchShot | null>();
/** 책상 위에 겹쳐 놓을 소품의 그림(발밑 가운데가 원점). 그리는 법이 없는 종류면 null. */
function itemShot(kind: string): OfficeSketchShot | null {
  let shot = itemShots.get(kind);
  if (shot === undefined) {
    const build = officeDeskItemBuilder(kind);
    shot = build ? officeSketchShot((pen) => build(officeDeskBrush(pen, { x: 0, z: 0 }, 0, 0, 0)), { cell: CELL * ITEM_FINE }) : null;
    // 원점은 책상 그림의 점으로 적는다: 놓을 자리는 책상 그림에서 잰다.
    if (shot) shot = { ...shot, ox: shot.ox / ITEM_FINE, oy: shot.oy / ITEM_FINE };
    itemShots.set(kind, shot);
  }
  return shot;
}

const itemThumbs = new Map<string, OfficePixels | null>();
/** 고르기 칸의 견본(화면에서는 가구 고르기의 견본과 같은 크기다). */
function itemThumb(kind: string): OfficePixels | null {
  let thumb = itemThumbs.get(kind);
  if (thumb === undefined) {
    const build = officeDeskItemBuilder(kind);
    thumb = build ? officeSketchShot((pen) => build(officeDeskBrush(pen, { x: 0, z: 0 }, 0, 0, 0)), { w: OFFICE_SKETCH_W * ITEM_FINE, h: OFFICE_SKETCH_H * ITEM_FINE, maxCell: CELL * ITEM_FINE })?.pixels ?? null : null;
    itemThumbs.set(kind, thumb);
  }
  return thumb;
}

let deskFrame: OfficeSketchShot['frame'] | null = null;
const deskShots = new Map<string, OfficeSketchShot | null>();
/** 내 책상의 그림. 모니터 수가 달라도 크기가 같게, 가장 키 큰 모습(모니터 둘)의 범위로 찍는다. */
function deskShot(tint: string | undefined, look: OfficeProp['look']): OfficeSketchShot | null {
  deskFrame ??= officeSketchShot((pen) => officeSketchParts(pen, [{ kind: OFFICE_MY_DESK_KIND, look: { screens: 2 } }]), { cell: CELL })?.frame ?? null;
  const name = `${tint ?? ''}|${look ? JSON.stringify(look) : ''}`;
  let shot = deskShots.get(name);
  if (shot === undefined) {
    // 색 고르기 창에서 지나간 색들이 쌓이지 않게, 많아지면 비운다.
    if (deskShots.size > 24) deskShots.clear();
    shot = officeSketchShot((pen) => officeSketchParts(pen, [{ kind: OFFICE_MY_DESK_KIND, tint, look }]), deskFrame ? { cell: CELL, frame: deskFrame } : { cell: CELL });
    deskShots.set(name, shot);
  }
  return shot;
}

function ItemThumb({ kind }: { kind: string }) {
  const pixels = itemThumb(kind);
  return pixels ? <OfficePixelThumb pixels={pixels} rev={0} scale={2 / ITEM_FINE} className="office-pick-thumb" /> : null;
}

let presetChoices: ReadonlyArray<DecoChoice<string>> | null = null;
const presets = () => (presetChoices ??= OFFICE_DESK_ITEM_KINDS.map((kind) => ({ value: kind, name: OFFICE_DESK_ITEMS[kind].name, thumb: <ItemThumb kind={kind} /> })));

/** 그림에서 칠한 점들을 둘러싼 네모(점 단위). 아무것도 칠하지 않았으면 그림 전체. */
function inkBox(pixels: OfficePixels): { x: number; y: number; w: number; h: number } {
  let x0 = pixels.w, y0 = pixels.h, x1 = -1, y1 = -1;
  for (let y = 0; y < pixels.h; y++) for (let x = 0; x < pixels.w; x++) {
    if (pixels.data[(y * pixels.w + x) * 4 + 3] === 0) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return x1 < 0 ? { x: 0, y: 0, w: pixels.w, h: pixels.h } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

const isPicture = (piece: OfficeDeskArtPiece | null | undefined) => piece?.pixels.w === OFFICE_DESK_FINE_PHOTO;
/** 내가 만든 소품의 이름. 번호는 둘이 같이 센다. */
const drawnName = (id: string, piece?: OfficeDeskArtPiece | null) => `${isPicture(piece) ? '넣은 그림' : '그린 소품'} ${officeDeskArtNumber(id) ?? ''}`.trim();
/** 내가 만든 소품의 작은 그림. 또렷한 그림은 매끄럽게 줄이고, 16점 그림은 점이 또렷하게. size 는 그림 한 변이 화면에서 차지하는 px. */
function MadeThumb({ pixels, rev, size }: { pixels: OfficePixels; rev: number; size: number }) {
  return <OfficePixelThumb pixels={pixels} rev={rev} scale={size / pixels.w} className={pixels.w > OFFICE_DESK_ART_SIZE ? 'office-px-smooth' : undefined} />;
}

// ─── 직접 그린 소품 그리기 ───

function DeskArtDraw({ desk, art, id, screens, note, shared, onDone }: {
  desk: OfficeDeskStore; art: OfficeArtStore; id: string; screens: number; note: string; shared: boolean; onDone: (say: string, placed: number) => void;
}) {
  const editor = useMemo(() => new OfficePixelEditor({
    onChange: (_doc, save) => art.touchDeskArt(id, save),
    onColorUsed: (hex) => art.noteColor(hex),
  }), [art, id]);
  const piece = useSyncExternalStore(art.subscribe, () => art.deskArt(id)), board = piece?.pixels;
  // 그림판이 통째로 바뀌었으면(64점으로 늘렸다) 새 그림판으로 다시 연다.
  useEffect(() => {
    const doc = board ? art.deskArtDoc(id) : null;
    if (doc) editor.open(doc);
    return () => editor.close();
  }, [editor, art, id, board]);
  // '더 촘촘하게'를 한 번 눌렀다. 한 번 더 누르면 바꾼다.
  const [sure, setSure] = useState(false);
  const used = useSyncExternalStore(desk.subscribe, () => desk.getState().items.some((item) => item.kind === id));
  // 그리던 그림이 사라졌으면 목록으로 돌아간다.
  useEffect(() => { if (!piece) onDone('', -1); }, [piece, onDone]);
  if (!piece) return null;

  // 끝낼 때: 아무것도 그리지 않았고 올린 적도 없는 그림은 남기지 않는다. place 면 책상에 하나 올린다(이미 올려 둔 그림이면 그대로 둔다).
  const finish = (place: boolean) => {
    const blank = officePixelsBlank(piece.pixels);
    editor.close();
    if (blank && !used) { art.removeDeskArt(id); onDone('아무것도 그리지 않아 소품을 만들지 않았어요.', -1); return; }
    if (place && !blank && !used) { const index = desk.add(id, screens); onDone(index < 0 ? LIMIT_NOTE : '', index); return; }
    onDone('', -1);
  };

  const denser = () => {
    if (!sure) { setSure(true); return; }
    setSure(false);
    editor.close();
    // 붓 3은 64점 판에 없다: 예전 한 점만큼 굵은 것으로.
    if (editor.getState().size === 3) editor.setSize(4);
    art.replaceDeskArt(id, officeDeskDenser(piece.pixels));
  };

  return (
    <section aria-labelledby="office-mydesk-draw">
      <DecoHead id="office-mydesk-draw" title={<>소품 그리기 · {drawnName(id)}</>}>
        <button type="button" className="office-deco-btn" onClick={() => finish(false)}>돌아가기</button>
      </DecoHead>
      {/* 그림을 저장할 수 없는 날에는 그림판을 바꿀 수 없다(replaceDeskArt): 누르면 닫힌 채 남으니 내놓지 않는다. */}
      {art.writable && piece.pixels.w === OFFICE_DESK_ART_SIZE && (
        <div className="office-mydesk-denser">
          <button type="button" className="office-deco-btn" aria-pressed={sure} onClick={denser} onBlur={() => setSure(false)}>{sure ? '한 번 더 누르면 바꿔요' : '더 촘촘하게(64점)'}</button>
          {sure && <p className="office-deco-note" role="alert">지금 그림을 네 배로 늘려 64점 판에서 이어 그려요. 16점으로 되돌릴 수 없어요.</p>}
        </div>
      )}
      <OfficePixelPane editor={editor} art={art} fine={piece.pixels.w === OFFICE_DESK_FINE_DRAW} />
      <div className="office-deco-row office-px-done">
        <button type="button" className="office-deco-btn office-deco-btn--main" onClick={() => finish(true)}>{used ? '다 그렸어요' : '다 그렸어요 · 책상에 올리기'}</button>
      </div>
      {note && <p className="office-deco-note" role="alert">{note}</p>}
      <p className="office-deco-help">그림의 아래쪽 가운데가 책상에 닿는 자리입니다. 고치면 올려 둔 것도 함께 바뀝니다. 한 획을 그릴 때마다 이 PC에 저장됩니다.{shared ? ' 같이 보는 사람들에게는 그리기를 마치면 보입니다.' : ''}</p>
    </section>
  );
}

// ─── 패널 ───

export interface OfficeMyDeskPanelProps {
  /** 배치와 내 자리(읽기만 한다 — 어느 책상이 내 책상인지). */
  deco: OfficeDecoStore;
  /** 내 책상에 해 둔 것. */
  desk: OfficeDeskStore;
  /** 직접 그린 소품의 그림. */
  art: OfficeArtStore;
  /** 저장에 대해 알릴 말(배치 파일 · 그림 파일). 없으면 ''. */
  note: string;
  artNote: string;
  /**
   * 이 계정이 배치를 꾸밀 수 있는지. 패널을 여는 데에는 쓰지 않는다 — 내 자리나 책상이 없을 때의 안내 글만 달라진다
   * (꾸밀 수 있으면 '꾸미기에서 내 자리를 정하세요', 아니면 '내 자리가 정해지면').
   */
  canDecorate: boolean;
  /** 내 책상이 같이 보는 사람들에게도 보이는지 — 맨 아래의 안내 글만 달라진다(손님이면 늘 참, 주인이면 사무실을 올린 뒤). */
  shared?: boolean;
  /** 소품을 그리기 시작했다(참) · 그리기를 마쳤거나 패널이 사라졌다(거짓). 그동안 서버로 보내는 것을 모은다(OfficeSceneSync.holdDesk). */
  onDrawing?: (on: boolean) => void;
  /** 내 책상에 걸린 낙서와 쪽지를 알리는 한 줄(useOfficeSpot 의 deskLine). 아무것도 없으면 null — 예전과 똑같은 패널이다. */
  spotLine?: ReactNode;
  /** 내 책상의 물건들(나가 있는 것도 든다 — OfficeStage.thingsOn). 없으면 들고 나가는 기능이 없다. */
  things?: readonly OfficeDeskThing[];
  /** 그 물건을 들고 나간다(패널이 닫힌다) · 밖에 나가 있는 것을 제자리로 부른다. id 는 OfficeDeskThing 의 것. */
  onGrab?: (id: string) => void;
  onCallBack?: (id: string) => void;
  onClose: () => void;
}

export function OfficeMyDeskPanel({ deco, desk, art, note, artNote, canDecorate, shared = false, onDrawing, spotLine, things, onGrab, onCallBack, onClose }: OfficeMyDeskPanelProps) {
  const { layout, mySeat } = useSyncExternalStore(deco.subscribe, () => deco.getState().deco);
  const mine = useSyncExternalStore(desk.subscribe, desk.getState);
  const { deskArts, rev } = useSyncExternalStore(art.subscribe, art.getState);
  const view = useMemo(() => officeMyDeskView(layout.props, mySeat, mine, deco.getGrid()), [layout, mySeat, mine, deco]);
  const [picked, setPicked] = useState(-1);
  const [say, setSay] = useState('');
  // 만들기 · 넣기에 대한 한 줄. 그 단추 바로 아래에 보인다(목록이 길면 위의 say 는 화면 밖이다).
  const [madeSay, setMadeSay] = useState('');
  const [dropping, setDropping] = useState(false);
  const [drawing, setDrawing] = useState('');
  // 지우기를 한 번 누른 그림. 한 번 더 누르면 지운다. 다른 데로 가면 풀린다.
  const [doomed, setDoomed] = useState('');
  const rootRef = useRef<HTMLElement>(null), boardRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; index: number; px: number; py: number; x: number; z: number } | null>(null);
  /** 그림 파일 고르기 창과, 그 그림으로 바꿀 소품(새로 넣는 것이면 빈 글). */
  const fileRef = useRef<HTMLInputElement>(null), swap = useRef('');

  // 열리면 포커스를 패널로 옮긴다(무대에 남아 있으면 Tab 의 첫 자리가 멀다). 닫히면 부르는 쪽이 무대로 돌려준다.
  useEffect(() => { rootRef.current?.focus({ preventScroll: true }); }, []);
  // 포커스를 쥐고 있던 것이 사라지면(그리기에서 돌아옴 · 지운 그림의 단추 · '그림이 없어진 소품 지우기') 포커스가 문서 바닥으로 떨어진다.
  // 패널로 되가져온다 — 키보드로 쓰는 사람이 Tab 을 문서의 처음부터 다시 돌지 않게(보드 패널과 같은 방식).
  useEffect(() => {
    if (document.activeElement === document.body) rootRef.current?.focus({ preventScroll: true });
  });
  // 닫기(닫기 단추 · Esc): 끌던 것이 있으면 이 누름에서 저장하고 닫는다. **패널이 사라질 때(언마운트)에는 저장하지 않는다** —
  // 계정이 바뀌는 순간이면 앞 계정의 배치가 새 계정의 파일에 쓰일 수 있다(AGENTS.md '화면을 떠날 때 배치를 저장하는 코드를 넣지 않는다').
  // 끌기는 손을 떼거나 놓쳤을 때 저장하므로, 누름 없이 화면이 바뀌는 길에서 잃는 것은 떼기 전의 끌기 하나뿐이다.
  const close = useCallback(() => {
    drag.current = null;
    desk.commit();
    onClose();
  }, [desk, onClose]);
  // Esc: 패널을 닫는다. 그리는 동안에는 편집기의 키다(고른 네모 풀기) — 닫지 않는다. 시점 패널과 같은 규칙이다(ui/OfficeDecoKit.tsx).
  useOfficePanelEsc(close, !!drawing);
  const isDrawing = drawing !== '';
  useEffect(() => {
    if (!isDrawing) return;
    onDrawing?.(true);
    return () => onDrawing?.(false);
  }, [isDrawing, onDrawing]);
  // 그리기로 들어가거나 돌아올 때는 맨 위부터 보인다(같은 패널이라 내려 둔 자리가 남는다 — 그림판이나 책상 그림이 가려진다).
  useEffect(() => { if (rootRef.current) rootRef.current.scrollTop = 0; }, [drawing]);

  const screens = view?.screens ?? 0;
  const shot = view ? deskShot(view.desk.tint, view.look) : null;
  const topY = officeFurniture(OFFICE_MY_DESK_KIND)?.top?.y ?? 0;
  const screenChoices = officeFurnitureOption(OFFICE_MY_DESK_KIND, 'screens')?.choices ?? [];
  const pickedItem = view?.items.find((item) => item.index === picked) ?? null;
  const count = mine.items.length;
  // 그림이 없어져 그릴 수 없는 소품(예전 버전이 그림 파일을 다시 쓴 뒤 등). 그림 파일을 읽은 날에만 센다.
  const lost = art.writable ? mine.items.filter((item) => officeDeskArtNumber(item.kind) !== null && !deskArts.some((piece) => piece.id === item.kind)).length : 0;

  const add = (kind: string) => {
    const index = desk.add(kind, screens);
    setSay(index < 0 ? LIMIT_NOTE : '');
    setMadeSay('');
    if (index >= 0) setPicked(index);
  };
  // 책상 위 물건의 이름에서 주인 칸을 비운 것(내 것이라는 뜻 — OfficeStage.grabThing). 지금 적힌 자리로 만들어, 막 올리거나 옮긴 것도 맞는다.
  const thingId = (index: number) => { const item = mine.items[index]; return item ? `|${item.kind}|${item.x}|${item.z}` : ''; };
  /** 그 소품이 밖에 나가 있으면 그 한마디, 책상에 있으면 ''. */
  const outOf = (index: number) => { const id = thingId(index); return things?.find((one) => one.index === index && one.id.endsWith(id))?.out ?? ''; };
  const pickedOut = pickedItem ? outOf(pickedItem.index) : '';
  /** 지우기 앞에서: 밖에 나가 있는 것은 먼저 제자리로 부른다(남의 화면에 주인 없는 물건이 남지 않게). */
  const callKind = (kind: string) => { mine.items.forEach((item, index) => { if (item.kind === kind && outOf(index)) onCallBack?.(thingId(index)); }); };
  const removeAt = (index: number) => {
    if (outOf(index)) onCallBack?.(thingId(index));
    desk.remove(index);
    setPicked(-1);
    setSay('');
    // 치운 단추에 있던 포커스가 문서로 떨어지지 않게 책상 그림으로 옮긴다.
    boardRef.current?.focus({ preventScroll: true });
  };

  const onItemDown = (event: ReactPointerEvent<HTMLButtonElement>, index: number) => {
    if (event.button !== 0) return;
    const at = mine.items[index] ? officeDeskItemSteps(mine.items[index], screens) : null;
    if (!at) return;
    // 밖에 나가 있는 동안에는 고르기만 된다: 자리를 옮기면 나가 있는 것과 짝이 맞지 않는다.
    if (outOf(index)) { setPicked(index); return; }
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: event.pointerId, index, px: event.clientX, py: event.clientY, x: at.x, z: at.z };
    setPicked(index);
  };
  const onItemMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const held = drag.current;
    if (!held || held.pointer !== event.pointerId) return;
    // 화면에서 끈 만큼을 윗면의 눈금으로: 가로는 그대로, 세로는 내려다보는 기울기만큼 늘려 앞뒤로 읽는다.
    const moved = officeSketchSpotBack((event.clientX - held.px) / (CELL * SCALE), (event.clientY - held.py) / (CELL * SCALE), 0);
    desk.move(held.index, held.x + Math.round(moved.x / OFFICE_MY_DESK_STEP), held.z + Math.round(moved.z / OFFICE_MY_DESK_STEP), screens, false);
  };
  const onItemUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (drag.current?.pointer !== event.pointerId) return;
    drag.current = null;
    desk.commit();
  };
  const onItemKey = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const step = event.shiftKey ? BIG_NUDGE : 1;
    const by = event.key === 'ArrowLeft' ? [-step, 0] : event.key === 'ArrowRight' ? [step, 0] : event.key === 'ArrowUp' ? [0, -step] : event.key === 'ArrowDown' ? [0, step] : null;
    // 눌러 둔 방향키: 소품은 계속 밀리지만 저장은 키를 뗄 때 한 번 한다(끄는 것과 같다 — 누르는 동안 배치 파일을 되풀이해 쓰지 않는다).
    if (by && outOf(index)) { event.preventDefault(); return; }
    if (by) { desk.nudge(index, by[0], by[1], screens, !event.repeat); event.preventDefault(); return; }
    if (event.key === 'Delete' || event.key === 'Backspace') { removeAt(index); event.preventDefault(); }
  };
  // 방향키를 뗐다: 눌러 둔 동안 밀린 것을 저장한다. 패널에서 받는다 — 누른 채 Tab 으로 다른 칸에 가서 떼어도 여기로 온다.
  // (떼는 것도 누름이다. 누름 없이 패널이 사라질 때에는 저장하지 않는다 — 위 close 의 설명.)
  const onPanelKeyUp = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key.startsWith('Arrow')) desk.commit();
  };

  const pickDrawn = (piece: OfficeDeskArtPiece) => {
    if (officePixelsBlank(piece.pixels)) { setSay('아직 아무것도 그리지 않은 소품이에요. 먼저 그려 주세요.'); return; }
    add(piece.id);
  };
  const makeDrawn = () => {
    const piece = art.createDeskArt();
    if (!piece) { setMadeSay(art.writable ? OFFICE_DESK_ART_LIMIT_NOTE : OFFICE_ART_LOCKED_NOTE); return; }
    // 같은 번호의 옛 그림으로 올려 둔 것이 남아 있었다면 새 그림이 그 자리에 나타나지 않게 치운다.
    desk.dropKind(piece.id);
    setSay(''); setMadeSay('');
    setDrawing(piece.id);
  };
  /** 그림 파일들을 넣는다(into 를 주면 그 소품을 이 그림으로 바꾼다). 넣은 것은 책상에 하나씩 올린다. 넣을 수 없는 파일은 건너뛰고 끝에 알린다. */
  const putPictures = async (files: readonly File[], into = '') => {
    const list = into ? files.slice(0, 1) : files, bad: { name: string; why: string }[] = [];
    let said = '';
    for (const file of list) {
      if (!art.writable) { said = OFFICE_ART_LOCKED_NOTE; break; }
      if (!into && art.getState().deskArts.length >= OFFICE_MAX_DESK_ARTS) { said = OFFICE_DESK_ART_LIMIT_NOTE; break; }
      setSay(''); setMadeSay('그림을 읽고 있어요.');
      const made = await readOfficeDeskPicture(file);
      // 읽는 사이 패널을 닫았다: 넣지 않는다.
      if (!rootRef.current) return;
      if (typeof made === 'string') { bad.push({ name: file.name, why: made }); continue; }
      if (into) { said = art.replaceDeskArt(into, made) ? `${drawnName(into, art.deskArt(into))}의 그림을 바꿨어요.` : ''; break; }
      const piece = art.createDeskArt(made);
      if (!piece) { said = OFFICE_DESK_ART_LIMIT_NOTE; break; }
      desk.dropKind(piece.id);
      const index = desk.add(piece.id, screens), name = drawnName(piece.id, piece);
      if (index >= 0) setPicked(index);
      said = index >= 0 ? `${name} — 책상에 올렸어요.` : `${name} — 목록에만 두었어요. ${LIMIT_NOTE}`;
    }
    setMadeSay(officeDeskPicturesSay(said, bad, list.length));
  };
  const choosePicture = (into: string) => { swap.current = into; fileRef.current?.click(); };
  // 붙여넣기(Ctrl+V): 포커스가 이 패널 안에 있을 때만. 글 칸의 붙여넣기는 막지 않고, 그리는 동안에는 편집기의 것이다.
  const paste = useRef(putPictures);
  paste.current = putPictures;
  useEffect(() => {
    if (isDrawing) return;
    const onPaste = (event: ClipboardEvent) => {
      const on = document.activeElement, files = [...(event.clipboardData?.files ?? [])];
      if (files.length === 0 || !on || !rootRef.current?.contains(on) || on.closest('input,textarea,[contenteditable="true"]')) return;
      event.preventDefault();
      void paste.current(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [isDrawing]);
  // 끌어 놓기: 파일을 끌고 있을 때만 받는다.
  const dropZone = {
    'data-drop': dropping || undefined,
    onDragOver: (event: ReactDragEvent) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; setDropping(true); } },
    onDragLeave: (event: ReactDragEvent) => { if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDropping(false); },
    onDrop: (event: ReactDragEvent) => {
      setDropping(false);
      const files = [...event.dataTransfer.files];
      if (files.length === 0) return;
      event.preventDefault();
      void putPictures(files);
    },
  };
  const removeButton = <button type="button" className="office-deco-btn" title="선택한 한 개만 책상에서 내려요. 만든 소품은 목록에 남아요." aria-disabled={!pickedItem} onClick={() => { if (pickedItem) removeAt(pickedItem.index); }}>지우기 <kbd>Del</kbd></button>;
  const removeDrawn = (piece: OfficeDeskArtPiece) => {
    if (doomed !== piece.id) { setDoomed(piece.id); return; }
    setDoomed('');
    callKind(piece.id);
    const gone = desk.dropKind(piece.id);
    art.removeDeskArt(piece.id);
    setPicked(-1);
    setMadeSay('');
    setSay(`${isPicture(piece) ? '넣은 그림을' : '그린 소품을'} 지웠어요.${gone > 0 ? ` 책상에 올려 둔 ${gone}개도 함께 지웠어요.` : ''}`);
  };
  const clearLost = () => {
    const have = new Set(deskArts.map((piece) => piece.id));
    for (const kind of new Set(mine.items.map((item) => item.kind))) if (officeDeskArtNumber(kind) !== null && !have.has(kind)) { callKind(kind); desk.dropKind(kind); }
    setPicked(-1);
  };
  const doneDrawing = useCallback((text: string, placed: number) => {
    setDrawing('');
    setSay(text); setMadeSay('');
    if (placed >= 0) setPicked(placed);
  }, []);

  const head = <DecoHead id="office-mydesk-title" title="내 책상" onClose={close} />;

  if (!view || !shot) {
    return (
      <aside ref={rootRef} className="office-deco office-deco--wide office-mydesk" data-office-keys="" tabIndex={-1} aria-label="내 책상">
        <section aria-labelledby="office-mydesk-title">
          {head}
          <p className="office-mydesk-none">
            {!mySeat
              ? (canDecorate ? '내 자리가 아직 없어요. 꾸미기에서 의자를 고르고 ‘내 자리로’를 누르면 그 앞의 책상이 내 책상이 됩니다.' : '내 자리가 정해지면 책상을 꾸밀 수 있어요. 자리는 한솔이 정해 줘요.')
              : (canDecorate ? '내 자리 앞에 책상이 없어요. 꾸미기에서 의자가 책상을 바라보게 놓으면 그 책상이 내 책상이 됩니다.' : '내 자리 앞에 책상이 없어요. 책상이 놓이면 여기서 꾸밀 수 있어요.')}
          </p>
          {count > 0 && <DecoHelp>올려 둔 소품 {count}개는 그대로 있어요. 내 책상이 생기면 다시 보입니다.</DecoHelp>}
        </section>
      </aside>
    );
  }

  if (drawing) {
    return (
      <aside ref={rootRef} className="office-deco office-deco--wide office-mydesk" data-office-keys="" tabIndex={-1} aria-label="내 책상 소품 그리기">
        <DeskArtDraw desk={desk} art={art} id={drawing} screens={screens} note={artNote} shared={shared} onDone={doneDrawing} />
      </aside>
    );
  }

  const artDots = (CELL * OFFICE_DESK_ART_CELLS), nameOf = (kind: string) => OFFICE_DESK_ITEMS[kind]?.name ?? drawnName(kind, deskArts.find((piece) => piece.id === kind));
  return (
    <aside ref={rootRef} className="office-deco office-deco--wide office-mydesk" data-office-keys="" tabIndex={-1} aria-label="내 책상" onKeyUp={onPanelKeyUp} {...dropZone}>
      <section aria-labelledby="office-mydesk-title">
        {head}
        {spotLine}
        <div ref={boardRef} className="office-mydesk-board" role="group" aria-label="책상 위" tabIndex={-1}>
          <div className="office-mydesk-top" style={{ width: shot.pixels.w * SCALE, height: shot.pixels.h * SCALE }}>
            <OfficePixelThumb pixels={shot.pixels} rev={0} scale={SCALE} className="office-mydesk-desk" />
            {view.items.map((item) => {
              // 책상 그림 안에서 이 소품의 발밑 가운데가 놓이는 점.
              const spot = officeSketchSpot(item.x, topY, item.z), fx = shot.ox + spot.x * CELL, fy = shot.oy + spot.y * CELL;
              const own = itemShot(item.kind), piece = own ? null : deskArts.find((entry) => entry.id === item.kind) ?? null;
              if (!own && !piece) return null;
              // 직접 그린 소품은 칠한 데만 잡힌다: 빈 데까지 단추면 옆의 작은 소품을 가려 고르지 못한다.
              const out = outOf(item.index);
              const dot = piece ? SCALE * artDots / piece.pixels.w : 0, ink = piece ? inkBox(piece.pixels) : null;
              const left = Math.round(own ? fx - own.ox : fx - artDots / 2) * SCALE + (ink ? ink.x * dot : 0), top = Math.round(own ? fy - own.oy : fy - artDots) * SCALE + (ink ? ink.y * dot : 0);
              return (
                <button
                  key={`${item.index}:${item.kind}`} type="button" className="office-mydesk-item"
                  style={{ left, top, zIndex: 100 + Math.round(item.z / OFFICE_MY_DESK_STEP), ...(ink ? { width: ink.w * dot, height: ink.h * dot } : null), ...(out ? { opacity: 0.3, cursor: 'pointer' } : null) }}
                  aria-label={out ? `${nameOf(item.kind)}, 밖에 나가 있음` : nameOf(item.kind)} aria-pressed={picked === item.index} aria-describedby="office-mydesk-keys"
                  onPointerDown={(event) => onItemDown(event, item.index)} onPointerMove={onItemMove} onPointerUp={onItemUp} onPointerCancel={onItemUp} onLostPointerCapture={onItemUp}
                  onFocus={() => setPicked(item.index)} onKeyDown={(event) => onItemKey(event, item.index)}
                >
                  {own
                    ? <OfficePixelThumb pixels={own.pixels} rev={0} scale={SCALE / ITEM_FINE} />
                    : <span className="office-mydesk-ink" style={{ marginLeft: -(ink?.x ?? 0) * dot, marginTop: -(ink?.y ?? 0) * dot }}><MadeThumb pixels={(piece as OfficeDeskArtPiece).pixels} rev={rev} size={artDots * SCALE} /></span>}
                </button>
              );
            })}
          </div>
        </div>
        <div className="office-mydesk-picked">
          <span>{pickedItem ? `${nameOf(pickedItem.kind)}${pickedOut ? ` — 밖에 나가 있음 · ${pickedOut}` : ''}` : count > 0 ? '소품을 눌러 고르세요' : '아래에서 소품을 골라 올리세요'}</span>
          {things && pickedItem && onGrab && onCallBack ? (
            <div className="office-deco-row" style={{ flex: 'none' }}>
              {pickedOut
                ? <button type="button" className="office-deco-btn" title="밖에 있는 소품을 내 책상으로 가져와요" onClick={() => onCallBack(thingId(pickedItem.index))}>제자리로 부르기</button>
                : <button type="button" className="office-deco-btn" title="이 소품을 캐릭터가 들고 사무실로 나가요" onClick={() => { drag.current = null; desk.commit(); onGrab(thingId(pickedItem.index)); }}>들고 나가기</button>}
              {removeButton}
            </div>
          ) : removeButton}
        </div>
        <p id="office-mydesk-keys" className="office-deco-help">소품을 끌어서 옮기거나 방향키로 한 눈금씩 맞추세요. <kbd>Del</kbd>을 누르면 선택한 소품만 책상에서 내려요.</p>
      </section>

      {/* 책상의 모양 옵션도 다른 패널처럼 제목이 있는 묶음 안에 둔다(묶음 밖에 홀로 선 줄을 두지 않는다 — ui/OfficeDecoKit.tsx). */}
      <DecoGroup id="office-mydesk-desk" title="책상">
        <DecoRow label="모니터" labelId="office-mydesk-screens">
          <DecoSteps labelledBy="office-mydesk-screens" options={screenChoices} value={screens} onPick={(value) => desk.setScreens(view.desk, value)} />
        </DecoRow>
        <DecoHelp>모니터 대수를 고르세요. ‘없음’을 고르면 책상 뒤쪽에도 소품을 놓을 수 있어요.</DecoHelp>
      </DecoGroup>

      <DecoGroup id="office-mydesk-items" title={`소품 · ${count}/${OFFICE_MY_DESK_MAX_ITEMS}`}>
        <DecoChoices label="소품 올리기" cols={3} items={presets()} value="" onPick={add} />
        {say && <p className="office-deco-note" role="alert">{say}</p>}
      </DecoGroup>

      <DecoGroup id="office-mydesk-drawn" title={`내가 만든 소품 · ${deskArts.length}/${OFFICE_MAX_DESK_ARTS}`}>
        {deskArts.length > 0 && (
          <ul className="office-art-list">
            {deskArts.map((piece) => {
              const on = mine.items.reduce((n, item) => n + (item.kind === piece.id ? 1 : 0), 0), name = drawnName(piece.id, piece);
              return (
                <li key={piece.id} className="office-art-card">
                  <button type="button" className="office-art-thumb office-mydesk-art" title="누르면 책상에 한 개 더 올려요" aria-label={`${name} 올리기`} onClick={() => pickDrawn(piece)}>
                    <MadeThumb pixels={piece.pixels} rev={rev} size={THUMB} />
                  </button>
                  <span className="office-art-name">{name}{on > 0 ? ` · ${on}개 올림` : ''}</span>
                  <div className="office-deco-row">
                    {isPicture(piece)
                      ? <button type="button" className="office-deco-btn" aria-label={`${name} 바꾸기`} onClick={() => choosePicture(piece.id)}>바꾸기</button>
                      : <button type="button" className="office-deco-btn" aria-label={`${name} 고치기`} onClick={() => { setSay(''); setDrawing(piece.id); }}>고치기</button>}
                    <button type="button" className="office-deco-btn" title="목록 원본과 책상에 올려 둔 같은 소품을 모두 지워요" aria-pressed={doomed === piece.id} onClick={() => removeDrawn(piece)} onBlur={() => setDoomed((id) => (id === piece.id ? '' : id))}>
                      {doomed === piece.id ? '한 번 더 누르면 지워요' : '지우기'}
                    </button>
                  </div>
                  {doomed === piece.id && (
                    <p className="office-deco-note" role="alert">{on > 0 ? `책상에 올려 둔 ${on}개도 함께 사라져요. 되돌릴 수 없어요.` : '지우면 되돌릴 수 없어요.'}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <DecoActions>
          {/* 못 만들 때도 단추를 끄지 않고 흐리게만 한다(꺼진 단추는 포커스를 잃는다) — 누르면 까닭을 알린다. */}
          <button type="button" className="office-deco-btn" aria-disabled={!art.writable || deskArts.length >= OFFICE_MAX_DESK_ARTS} onClick={makeDrawn}>새로 그리기</button>
          <button type="button" className="office-deco-btn" title="PNG, JPG, WebP, GIF 파일을 골라 책상에 세워요" aria-disabled={!art.writable || deskArts.length >= OFFICE_MAX_DESK_ARTS} onClick={() => choosePicture('')}>그림 넣기</button>
          <input ref={fileRef} type="file" hidden accept={OFFICE_DESK_PICTURE_TYPES} aria-label="소품으로 넣을 그림 파일"
            onChange={(event) => { const files = [...(event.currentTarget.files ?? [])]; event.currentTarget.value = ''; if (files.length > 0) void putPictures(files, swap.current); }} />
          {lost > 0 && <button type="button" className="office-deco-btn" onClick={clearLost}>그림이 없어진 소품 {lost}개 지우기</button>}
        </DecoActions>
        {madeSay && <p className="office-deco-note" role="alert">{madeSay}</p>}
        {note && <p className="office-deco-note" role="alert">{note}</p>}
        {artNote && <p className="office-deco-note" role="alert">{artNote}</p>}
        <DecoHelp>64×64점으로 그리거나 그림 파일을 넣어 책상에 세워 둡니다. 그림은 여기에 끌어다 놓거나 <kbd>Ctrl</kbd>+<kbd>V</kbd>로 붙여 넣어도 됩니다. {shared ? '내 책상은 같이 보는 사람들에게도 보입니다. 바꾼 것은 이 창을 닫으면 보입니다.' : '내 책상은 이 PC에 저장되고, 아직 다른 사람 화면에는 보이지 않습니다.'}</DecoHelp>
      </DecoGroup>
    </aside>
  );
}
