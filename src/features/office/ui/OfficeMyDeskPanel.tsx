/**
 * 내 책상 패널 — 내 자리 앞의 책상에 소품을 올리고, 끌어서 옮기고, 직접 그린 소품을 만들고, 모니터 수를 고른다(3차 3-5).
 *
 * **꾸미기 권한과 따로다.** 배치(가구 · 방)를 고치는 꾸미기 패널과 달리, 이 패널은 사무실에 들어온 사람이면 누구나 연다 — 고치는 것은
 * 자기 책상 위뿐이다(domain/officeDeskStore.ts 에 권한 값이 없다). 내 자리가 없거나 그 앞에 책상이 없으면 그 까닭만 알린다.
 *
 * 위의 책상 그림은 장면과 같은 그리는 법으로 찍은 것이다(render/officeFurnitureSketch.ts 의 officeSketchShot — 책상은 가구의,
 * 소품은 render/officeDeskItemMesh.ts 의 그리는 법). 소품마다 단추 하나다: 끌면 1/16칸 눈금으로 따라오고(손을 놓을 때 저장),
 * 포커스를 두고 방향키로 한 눈금씩 옮기고, Delete 로 치운다. 사무실의 내 책상이 그 자리에서 함께 바뀐다(무대가 같은 store 를 듣는다).
 *
 * 직접 그린 소품은 16×16점 그림이다(domain/officeArtStore.ts 의 deskArts — 가구로 놓는 '직접 그린 그림'과 따로 센다). 그리는 동안에는
 * 패널이 도트 편집기로 바뀐다. 그림을 지우면 그 그림으로 올려 둔 소품부터 치운다.
 *
 * 키: 맨 바깥에 data-office-keys 를 단다 — 포커스가 이 안에 있으면 무대가 키를 쓰지 않는다. 패널이 열려 있는 동안에는 무대도 키와
 * 누르기를 받지 않는다(OfficeStage.setOpen('mydesk')). Esc 는 패널을 닫는다(그리는 동안에는 편집기의 것이다).
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { OFFICE_MAX_DESK_ARTS, officeDeskArtNumber } from '@/shared/officeArt';
import { OFFICE_MY_DESK_MAX_ITEMS, OFFICE_MY_DESK_STEP } from '@/shared/officeLayout';
import type { OfficeProp } from '@/shared/officeLayout';
import { OFFICE_ART_LOCKED_NOTE, OFFICE_DESK_ART_LIMIT_NOTE } from '../domain/officeArtStore';
import type { OfficeArtStore, OfficeDeskArtPiece } from '../domain/officeArtStore';
import type { OfficeDecoStore } from '../domain/officeDecoStore';
import type { OfficeDeskStore } from '../domain/officeDeskStore';
import { OFFICE_DESK_ART_CELLS, OFFICE_DESK_ITEMS, OFFICE_DESK_ITEM_KINDS, OFFICE_MY_DESK_KIND, officeDeskItemSteps, officeMyDeskView } from '../domain/officeDeskTop';
import { officeFurniture, officeFurnitureOption } from '../domain/officeFurniture';
import { officePixelsBlank } from '../domain/officePixelEdit';
import { OfficePixelEditor } from '../domain/officePixelEditor';
import type { OfficePixels } from '../domain/officePixels';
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

/** 직접 그린 소품의 이름. */
const drawnName = (id: string) => `그린 소품 ${officeDeskArtNumber(id) ?? ''}`.trim();
const itemName = (kind: string) => OFFICE_DESK_ITEMS[kind]?.name ?? drawnName(kind);

// ─── 직접 그린 소품 그리기 ───

function DeskArtDraw({ desk, art, id, screens, note, onDone }: {
  desk: OfficeDeskStore; art: OfficeArtStore; id: string; screens: number; note: string; onDone: (say: string, placed: number) => void;
}) {
  const editor = useMemo(() => new OfficePixelEditor({
    onChange: (_doc, save) => art.touchDeskArt(id, save),
    onColorUsed: (hex) => art.noteColor(hex),
  }), [art, id]);
  useEffect(() => {
    const doc = art.deskArtDoc(id);
    if (doc) editor.open(doc);
    return () => editor.close();
  }, [editor, art, id]);
  const piece = useSyncExternalStore(art.subscribe, () => art.deskArt(id));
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

  return (
    <section aria-labelledby="office-mydesk-draw">
      <DecoHead id="office-mydesk-draw" title={<>소품 그리기 · {drawnName(id)}</>}>
        <button type="button" className="office-deco-btn" onClick={() => finish(false)}>돌아가기</button>
      </DecoHead>
      <OfficePixelPane editor={editor} art={art} />
      <div className="office-deco-row office-px-done">
        <button type="button" className="office-deco-btn office-deco-btn--main" onClick={() => finish(true)}>{used ? '다 그렸어요' : '다 그렸어요 · 책상에 올리기'}</button>
      </div>
      {note && <p className="office-deco-note" role="alert">{note}</p>}
      <p className="office-deco-help">그림의 아래쪽 가운데가 책상에 닿는 자리입니다. 고치면 올려 둔 것도 함께 바뀝니다. 한 획을 그릴 때마다 이 PC에 저장됩니다.</p>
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
  onClose: () => void;
}

export function OfficeMyDeskPanel({ deco, desk, art, note, artNote, canDecorate, shared = false, onClose }: OfficeMyDeskPanelProps) {
  const { layout, mySeat } = useSyncExternalStore(deco.subscribe, () => deco.getState().deco);
  const mine = useSyncExternalStore(desk.subscribe, desk.getState);
  const { deskArts, rev } = useSyncExternalStore(art.subscribe, art.getState);
  const view = useMemo(() => officeMyDeskView(layout.props, mySeat, mine, deco.getGrid()), [layout, mySeat, mine, deco]);
  const [picked, setPicked] = useState(-1);
  const [say, setSay] = useState('');
  const [drawing, setDrawing] = useState('');
  // 지우기를 한 번 누른 그림. 한 번 더 누르면 지운다. 다른 데로 가면 풀린다.
  const [doomed, setDoomed] = useState('');
  const rootRef = useRef<HTMLElement>(null), boardRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; index: number; px: number; py: number; x: number; z: number } | null>(null);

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
    if (index >= 0) setPicked(index);
  };
  const removeAt = (index: number) => {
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
    if (!piece) { setSay(art.writable ? OFFICE_DESK_ART_LIMIT_NOTE : OFFICE_ART_LOCKED_NOTE); return; }
    // 같은 번호의 옛 그림으로 올려 둔 것이 남아 있었다면 새 그림이 그 자리에 나타나지 않게 치운다.
    desk.dropKind(piece.id);
    setSay('');
    setDrawing(piece.id);
  };
  const removeDrawn = (piece: OfficeDeskArtPiece) => {
    if (doomed !== piece.id) { setDoomed(piece.id); return; }
    setDoomed('');
    const gone = desk.dropKind(piece.id);
    art.removeDeskArt(piece.id);
    setPicked(-1);
    setSay(`그린 소품을 지웠어요.${gone > 0 ? ` 책상에 올려 둔 ${gone}개도 함께 지웠어요.` : ''}`);
  };
  const clearLost = () => {
    const have = new Set(deskArts.map((piece) => piece.id));
    for (const kind of new Set(mine.items.map((item) => item.kind))) if (officeDeskArtNumber(kind) !== null && !have.has(kind)) desk.dropKind(kind);
    setPicked(-1);
  };
  const doneDrawing = useCallback((text: string, placed: number) => {
    setDrawing('');
    setSay(text);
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
        <DeskArtDraw desk={desk} art={art} id={drawing} screens={screens} note={artNote} onDone={doneDrawing} />
      </aside>
    );
  }

  const artDots = (CELL * OFFICE_DESK_ART_CELLS);
  return (
    <aside ref={rootRef} className="office-deco office-deco--wide office-mydesk" data-office-keys="" tabIndex={-1} aria-label="내 책상" onKeyUp={onPanelKeyUp}>
      <section aria-labelledby="office-mydesk-title">
        {head}
        <div ref={boardRef} className="office-mydesk-board" role="group" aria-label="책상 위" tabIndex={-1}>
          <div className="office-mydesk-top" style={{ width: shot.pixels.w * SCALE, height: shot.pixels.h * SCALE }}>
            <OfficePixelThumb pixels={shot.pixels} rev={0} scale={SCALE} className="office-mydesk-desk" />
            {view.items.map((item) => {
              // 책상 그림 안에서 이 소품의 발밑 가운데가 놓이는 점.
              const spot = officeSketchSpot(item.x, topY, item.z), fx = shot.ox + spot.x * CELL, fy = shot.oy + spot.y * CELL;
              const own = itemShot(item.kind), piece = own ? null : deskArts.find((entry) => entry.id === item.kind) ?? null;
              if (!own && !piece) return null;
              // 직접 그린 소품은 칠한 데만 잡힌다: 빈 데까지 단추면 옆의 작은 소품을 가려 고르지 못한다.
              const dot = piece ? SCALE * artDots / piece.pixels.w : 0, ink = piece ? inkBox(piece.pixels) : null;
              const left = Math.round(own ? fx - own.ox : fx - artDots / 2) * SCALE + (ink ? ink.x * dot : 0), top = Math.round(own ? fy - own.oy : fy - artDots) * SCALE + (ink ? ink.y * dot : 0);
              return (
                <button
                  key={`${item.index}:${item.kind}`} type="button" className="office-mydesk-item"
                  style={{ left, top, zIndex: 100 + Math.round(item.z / OFFICE_MY_DESK_STEP), ...(ink ? { width: ink.w * dot, height: ink.h * dot } : null) }}
                  aria-label={itemName(item.kind)} aria-pressed={picked === item.index} aria-describedby="office-mydesk-keys"
                  onPointerDown={(event) => onItemDown(event, item.index)} onPointerMove={onItemMove} onPointerUp={onItemUp} onPointerCancel={onItemUp} onLostPointerCapture={onItemUp}
                  onFocus={() => setPicked(item.index)} onKeyDown={(event) => onItemKey(event, item.index)}
                >
                  {own
                    ? <OfficePixelThumb pixels={own.pixels} rev={0} scale={SCALE / ITEM_FINE} />
                    : <span className="office-mydesk-ink" style={{ marginLeft: -(ink?.x ?? 0) * dot, marginTop: -(ink?.y ?? 0) * dot }}><OfficePixelThumb pixels={(piece as OfficeDeskArtPiece).pixels} rev={rev} scale={dot} /></span>}
                </button>
              );
            })}
          </div>
        </div>
        <div className="office-mydesk-picked">
          <span>{pickedItem ? itemName(pickedItem.kind) : count > 0 ? '소품을 눌러 고르세요' : '아래에서 소품을 골라 올리세요'}</span>
          <button type="button" className="office-deco-btn" aria-disabled={!pickedItem} onClick={() => { if (pickedItem) removeAt(pickedItem.index); }}>지우기 <kbd>Del</kbd></button>
        </div>
        <p id="office-mydesk-keys" className="office-deco-help">끌어서 옮깁니다. 고른 소품은 방향키로 한 눈금씩 옮기고 Delete로 지웁니다.</p>
      </section>

      {/* 책상의 모양 옵션도 다른 패널처럼 제목이 있는 묶음 안에 둔다(묶음 밖에 홀로 선 줄을 두지 않는다 — ui/OfficeDecoKit.tsx). */}
      <DecoGroup id="office-mydesk-desk" title="책상">
        <DecoRow label="모니터" labelId="office-mydesk-screens">
          <DecoSteps labelledBy="office-mydesk-screens" options={screenChoices} value={screens} onPick={(value) => desk.setScreens(view.desk, value)} />
        </DecoRow>
      </DecoGroup>

      <DecoGroup id="office-mydesk-items" title={`소품 · ${count}/${OFFICE_MY_DESK_MAX_ITEMS}`}>
        <DecoChoices label="소품 올리기" cols={3} items={presets()} value="" onPick={add} />
        {say && <p className="office-deco-note" role="alert">{say}</p>}
      </DecoGroup>

      <DecoGroup id="office-mydesk-drawn" title={`직접 그린 소품 · ${deskArts.length}/${OFFICE_MAX_DESK_ARTS}`}>
        {deskArts.length > 0 && (
          <ul className="office-art-list">
            {deskArts.map((piece) => {
              const on = mine.items.reduce((n, item) => n + (item.kind === piece.id ? 1 : 0), 0), name = drawnName(piece.id);
              return (
                <li key={piece.id} className="office-art-card">
                  <button type="button" className="office-art-thumb office-mydesk-art" aria-label={`${name} 올리기`} onClick={() => pickDrawn(piece)}>
                    <OfficePixelThumb pixels={piece.pixels} rev={rev} scale={3} />
                  </button>
                  <span className="office-art-name">{name}{on > 0 ? ` · ${on}개 올림` : ''}</span>
                  <div className="office-deco-row">
                    <button type="button" className="office-deco-btn" onClick={() => { setSay(''); setDrawing(piece.id); }}>고치기</button>
                    <button type="button" className="office-deco-btn" aria-pressed={doomed === piece.id} onClick={() => removeDrawn(piece)} onBlur={() => setDoomed((id) => (id === piece.id ? '' : id))}>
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
          {lost > 0 && <button type="button" className="office-deco-btn" onClick={clearLost}>그림이 없어진 소품 {lost}개 지우기</button>}
        </DecoActions>
        {note && <p className="office-deco-note" role="alert">{note}</p>}
        {artNote && <p className="office-deco-note" role="alert">{artNote}</p>}
        <DecoHelp>16×16점으로 그려 책상에 세워 둡니다. {shared ? '내 책상은 같이 보는 사람들에게도 보입니다.' : '내 책상은 이 PC에 저장되고, 아직 다른 사람 화면에는 보이지 않습니다.'}</DecoHelp>
      </DecoGroup>
    </aside>
  );
}
