/**
 * 꾸미기 패널의 '직접 그린 그림' — 가구처럼 놓는 도트 그림을 만들고, 고치고, 지운다.
 *  - OfficeArtSection: 그림 목록(누르면 놓을 것으로 고른다)과 새 그림 만들기(세워 두기·바닥에 깔기, 1×1~2×2칸).
 *  - OfficeArtDraw: 그림 하나를 도트 편집기로 그리는 화면. 고치면 놓아 둔 것도 함께 바뀐다(같은 그림을 쓰기 때문이다).
 *
 * 그림은 domain/officeArtStore.ts 가, 놓인 가구는 domain/officeDecoStore.ts 가 쥔다. 그림을 지울 때는 그 그림으로 놓은
 * 가구를 먼저 지우고(dropKind) 그림을 지운다 — 지우기는 두 번 눌러야 하고, 첫 번째에 놓아 둔 것도 사라진다고 알린다.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { OfficeArtKind } from '@/shared/officeArt';
import { OFFICE_ART_FACE_LAYERS, OFFICE_ART_LOCKED_NOTE, officeArtFacesShown, officeArtPieceBlank } from '../domain/officeArtStore';
import type { OfficeArtPiece, OfficeArtStore } from '../domain/officeArtStore';
import { officeDecoRoomIndex } from '../domain/officeDeco';
import { OFFICE_RECENT_TINTS } from '../domain/officeDecoStore';
import type { OfficeDecoStore } from '../domain/officeDecoStore';
import { officePanelBoardUnder, officePanelThumbScale } from '../domain/officePanelSize';
import { cloneOfficePixels } from '../domain/officePixelEdit';
import { Box } from 'lucide-react';
import { partSample, readOfficeParts } from '../domain/officeParts';
import type { OfficeParts } from '../domain/officeParts';
import { OfficePartsEditor } from './OfficePartsEditor';
import { officeBlocksToParts, readOfficeBlocks } from '../domain/officeBlocks';
import { OfficePixelEditor } from '../domain/officePixelEditor';
import { DecoHelp } from './OfficeDecoKit';
import { OfficeTilePreview, officeTilePreviewHeight } from './OfficeFloorSection';
import { useOfficePanelFit } from './OfficePanelSize';
import { OfficePixelPane, OfficePixelThumb } from './OfficePixelPane';

const KINDS: ReadonlyArray<{ kind: OfficeArtKind; name: string; what: string }> = [
  { kind: 'stand', name: '세워 두기', what: '화분처럼 서 있어요' },
  { kind: 'floor', name: '바닥에 깔기', what: '러그처럼 밟고 지나가요' },
];
const SIZES: ReadonlyArray<[1 | 2, 1 | 2]> = [[1, 1], [1, 2], [2, 1], [2, 2]];

/** 그림의 이름: 종류와 크기. 세워 두기의 세로는 높이, 바닥에 깔기의 세로는 깊이다. */
export function officeArtName(piece: Pick<OfficeArtPiece, 'kind' | 'tw' | 'th'>): string {
  return `${piece.kind === 'stand' ? '세운 그림' : '바닥 그림'} ${piece.tw}×${piece.th}칸`;
}

/** 그림 id 를 놓는 가구의 종류 이름으로. 사무실의 그림은 그대로, 손님이 그린 그림은 `<사람>/<그림 id>`(v1.164.0 — domain/officeGuestDeco.ts). */
const SAME = (id: string) => id;

/**
 * 이전 방식(블록 쌓기) 3D 가구에 붙는 글. 그 편집기는 v1.170.0 에 없앴다(한솔 결정 1) — 가구는 그대로 보이고, '고치기'는 새 3D 가구로
 * 옮겨 연다(새 그림으로 만든다 — 원본은 덮지 않는다). 부품 한도를 넘는 가구는 옮기지 못해 고치기 대신 OLD_FIXED 를 보인다.
 */
export const OFFICE_ART_OLD_MOVES = '이전 방식 가구예요. 고치기를 누르면 새 3D 가구로 옮겨 열고, 원래 가구는 그대로 둬요.';
export const OFFICE_ART_OLD_FIXED = '이전 방식 가구라 고칠 수 없어요 — 지우고 새로 만들어 주세요.';

/** 이전 방식 가구인가(블록으로 읽히고 새 3D 가구로는 읽히지 않는 세운 그림). 옮길 수 있으면 그 부품 목록, 못 옮기면 null, 아니면 undefined. */
export function officeArtOldModel(piece: OfficeArtPiece): OfficeParts | null | undefined {
  if (piece.kind !== 'stand' || readOfficeParts(piece)) return undefined;
  const blocks = readOfficeBlocks(piece);
  return blocks ? officeBlocksToParts(blocks) : undefined;
}

export function OfficeArtSection({ id, store, art, note, onDraw, kindOf = SAME }: {
  id: string; store: OfficeDecoStore; art: OfficeArtStore; note: string; onDraw: (id: string, fresh: boolean) => void; kindOf?: (id: string) => string;
}) {
  const { deco, edit } = useSyncExternalStore(store.subscribe, store.getState);
  const { arts, rev } = useSyncExternalStore(art.subscribe, art.getState);
  const [kind, setKind] = useState<OfficeArtKind>('stand');
  const [size, setSize] = useState(0);
  const [furnitureSize, setFurnitureSize] = useState(3);
  // 지우기를 한 번 누른 그림. 한 번 더 누르면 지운다. 다른 데로 가면 풀린다.
  const [doomed, setDoomed] = useState('');
  // 패널을 크게 볼 때는 그림이 한 단계 큰 정수 배로 보인다.
  const { roomy } = useOfficePanelFit();
  const placed = (id: string) => deco.layout.props.reduce((n, prop) => n + (prop.kind === kindOf(id) ? 1 : 0), 0);
  // 이 그림을 바닥 무늬로 이어 깐 방의 수.
  const tiled = (id: string) => deco.layout.rooms.reduce((n, room) => n + (room.pattern?.kind === 'art' && room.pattern.art === kindOf(id) ? 1 : 0), 0);

  // 3D 가구(새 것과 이전 방식)와, 그 가운데 이전 방식 가구가 옮겨 갈 부품 목록(못 옮기면 null).
  const { models, old } = useMemo(() => {
    const models = new Set<string>(), old = new Map<string, OfficeParts | null>();
    for (const piece of arts) {
      if (piece.kind !== 'stand') continue;
      const moved = officeArtOldModel(piece);
      if (moved !== undefined) old.set(piece.id, moved);
      if (moved !== undefined || readOfficeParts(piece)) models.add(piece.id);
    }
    return { models, old };
  }, [arts, rev]);

  /** 고치기. 이전 방식 가구는 새 3D 가구로 옮겨(새 그림을 만들어) 연다 — 원본은 그대로 남는다. 열어만 보고 닫으면 옮긴 것은 남지 않는다. */
  const fix = (piece: OfficeArtPiece) => {
    if (!old.has(piece.id)) { onDraw(piece.id, false); return; }
    const parts = old.get(piece.id);
    if (!parts) { store.note(OFFICE_ART_OLD_FIXED); return; }
    const moved = art.createArt('stand', piece.tw, piece.th, parts);
    if (!moved) { store.note(art.writable ? `그림은 ${art.maxArts}개까지 만들 수 있어요. 하나를 지우면 새 3D 가구로 옮길 수 있어요.` : OFFICE_ART_LOCKED_NOTE); return; }
    store.note('새 3D 가구로 옮겨 열었어요. 원래 가구는 그대로 있어요.');
    onDraw(moved.id, true);
  };

  const pick = (piece: OfficeArtPiece) => {
    if (officeArtPieceBlank(piece) && edit.place !== kindOf(piece.id)) { store.note('아직 아무것도 그리지 않은 그림이에요. 먼저 그려 주세요.'); return; }
    store.choose(kindOf(piece.id));
  };
  const make = (furniture = false) => {
    const [tw, th] = SIZES[furniture ? furnitureSize : size];
    const piece = furniture ? art.createArt('stand', tw, th, partSample(tw * 100, th * 100, 'desk')) : art.createArt(kind, tw, th);
    if (!piece) { store.note(art.writable ? `그림은 ${art.maxArts}개까지 만들 수 있어요.` : OFFICE_ART_LOCKED_NOTE); return; }
    onDraw(piece.id, true);
  };
  const remove = (piece: OfficeArtPiece) => {
    if (doomed !== piece.id) { setDoomed(piece.id); return; }
    setDoomed('');
    const floors = tiled(piece.id), count = store.dropKind(kindOf(piece.id));
    art.removeArt(piece.id);
    store.note(`그림을 지웠어요.${count > 0 ? ` 놓아 둔 ${count}개도 함께 지웠어요.` : ''}${floors > 0 ? ' 이 그림을 깐 방의 바닥은 나무 널로 돌아갔어요.' : ''}`);
  };

  // 가구 고르기의 묶음 하나로 들어간다(ui/OfficeDecoPanel.tsx 가 '직접 그린 그림' 줄을 펼쳤을 때) — 제목은 그 줄이 맡는다.
  return (
    <div id={id} className="office-pick-art" role="group" aria-label="직접 그린 그림">
      {/* 만드는 상자 둘(3D 가구 · 새 그림)은 같은 모양이다: 이름 → (종류) → 크기 단추 줄 → 강조 단추. 처음 크기만 따로 둔다 —
          3D 는 기본 책상이 넉넉하게 2×2, 그림은 1×1. 3D 가구는 세워 두기 그림이다(그림 파일의 종류 값을 늘리지 않는다). */}
      <div className="office-deco-box office-parts-create">
        <strong>3D 가구</strong>
        <div className="office-deco-row" role="group" aria-label="3D 가구 크기(가로×높이 칸)">
          {SIZES.map(([tw, th], index) => (
            <button key={`${tw}${th}`} type="button" className="office-deco-btn" aria-pressed={furnitureSize === index} onClick={() => setFurnitureSize(index)}>{tw}×{th}</button>
          ))}
        </div>
        <div className="office-deco-row">
          <button type="button" className="office-deco-btn office-deco-btn--main" aria-disabled={!art.writable || arts.length >= art.maxArts}
            onClick={() => make(true)}><Box size={15} />3D 가구 만들기</button>
        </div>
      </div>
      {arts.length > 0 && (
        <ul className="office-art-list">
          {arts.map((piece) => {
            const count = placed(piece.id), floors = tiled(piece.id), name = models.has(piece.id) ? `3D 가구 ${piece.tw}×${piece.th}칸` : officeArtName(piece);
            return (
              <li key={piece.id} className="office-art-card">
                <button type="button" className="office-art-thumb" aria-pressed={edit.place === kindOf(piece.id)} aria-label={`${name} 놓기`} onClick={() => pick(piece)}>
                  <OfficePixelThumb pixels={piece.pixels} rev={rev} scale={officePanelThumbScale(Math.max(piece.pixels.w, piece.pixels.h) > 32 ? 1 : 2, roomy)} />
                </button>
                <span className="office-art-name">{name}{count > 0 ? ` · ${count}개 놓임` : ''}{floors > 0 ? ' · 방 바닥 무늬' : ''}</span>
                <div className="office-deco-row">
                  {old.get(piece.id) !== null && <button type="button" className="office-deco-btn" onClick={() => fix(piece)}>고치기</button>}
                  <button type="button" className="office-deco-btn" aria-pressed={doomed === piece.id} onClick={() => remove(piece)} onBlur={() => setDoomed((id) => (id === piece.id ? '' : id))}>
                    {doomed === piece.id ? '한 번 더 누르면 지워요' : '지우기'}
                  </button>
                </div>
                {old.has(piece.id) && <p className="office-deco-help">{old.get(piece.id) ? OFFICE_ART_OLD_MOVES : OFFICE_ART_OLD_FIXED}</p>}
                {doomed === piece.id && (
                  <p className="office-deco-note" role="alert">
                    {count > 0 ? `사무실에 놓아 둔 ${count}개도 함께 사라져요. ` : ''}{floors > 0 ? '이 그림을 깐 방의 바닥은 나무 널로 돌아가요. ' : ''}{count > 0 || floors > 0 ? '되돌릴 수 없어요.' : '지우면 되돌릴 수 없어요.'}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="office-deco-box">
        <strong>새 그림</strong>
        <div className="office-deco-row" role="group" aria-label="그림 종류">
          {KINDS.map((item) => (
            <button key={item.kind} type="button" className="office-deco-btn" aria-pressed={kind === item.kind} title={item.what} onClick={() => setKind(item.kind)}>{item.name}</button>
          ))}
        </div>
        <div className="office-deco-row" role="group" aria-label={kind === 'stand' ? '크기(가로×높이 칸)' : '크기(가로×세로 칸)'}>
          {SIZES.map(([tw, th], index) => (
            <button key={`${tw}${th}`} type="button" className="office-deco-btn" aria-pressed={size === index} onClick={() => setSize(index)}>{tw}×{th}</button>
          ))}
        </div>
        <div className="office-deco-row">
          {/* 못 만들 때도 단추를 끄지 않고 흐리게만 한다(꺼진 단추는 포커스를 잃는다) — 누르면 까닭을 알린다. */}
          <button type="button" className="office-deco-btn office-deco-btn--main" aria-disabled={!art.writable || arts.length >= art.maxArts} onClick={() => make()}>그리기</button>
        </div>
      </div>
      {note && <p className="office-deco-note" role="alert">{note}</p>}
      <DecoHelp>
        세워 두기는 화분처럼 서 있고(크기는 가로×높이), 바닥에 깔기는 러그처럼 밟고 지나갑니다. 3D 가구는 상자 · 원기둥 같은 부품을 맞춰 만들고, 깊이는 늘 한 칸입니다. 그림을 누르면 가구처럼 놓을 수 있고, 고치면 놓아 둔 것도 함께 바뀝니다.
      </DecoHelp>
    </div>
  );
}

const FACES: ReadonlyArray<{ key: string; name: string }> = [
  { key: OFFICE_ART_FACE_LAYERS.front, name: '앞' },
  { key: OFFICE_ART_FACE_LAYERS.side, name: '옆' },
  { key: OFFICE_ART_FACE_LAYERS.back, name: '뒤' },
];

/**
 * 세운 그림의 면 고르기(앞 · 옆 · 뒤 — 캐릭터의 포즈 단추와 같은 모양). 비어 있는 면은 이름 옆에 빈 네모를 단다.
 * 옆 · 뒤를 보고 있으면 '앞면 가져오기'(앞면을 그대로 옮겨 놓고 고쳐 그린다 — 되돌리기 한 번으로 돌아온다)를 둔다.
 */
export function OfficeArtFaces({ editor, piece, rev }: { editor: OfficePixelEditor; piece: OfficeArtPiece; rev: number }) {
  const state = useSyncExternalStore(editor.subscribe, editor.getState);
  // 그림판은 같은 객체로 남으므로 점이 바뀔 때(rev)마다 다시 센다.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shown = useMemo(() => officeArtFacesShown(piece), [piece, rev]);
  const empty = (key: string) => (key === OFFICE_ART_FACE_LAYERS.side && !shown.side) || (key === OFFICE_ART_FACE_LAYERS.back && !shown.back);
  return (
    <>
      <div className="office-px-poses office-px-poses--faces" role="group" aria-label="그리는 면">
        {FACES.map((item) => {
          const blank = empty(item.key);
          return (
            <button
              key={item.key} type="button" className="office-px-tool" aria-pressed={state.cur === item.key}
              aria-label={blank ? `${item.name}, 빈 그림` : undefined} title={blank ? '빈 그림' : undefined} onClick={() => editor.setPose(item.key)}
            >
              {item.name}{blank && <i className="office-px-empty" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      {state.cur !== OFFICE_ART_FACE_LAYERS.front && (
        <div className="office-deco-row">
          <button type="button" className="office-deco-btn" onClick={() => officeArtCopyFront(editor)}>앞면 가져오기</button>
        </div>
      )}
    </>
  );
}

/** 지금 보고 있는 면(옆 · 뒤)에 앞면을 그대로 옮겨 놓는다. 되돌리기 한 번으로 돌아온다. 앞면을 보고 있으면 아무 일도 없다. */
export function officeArtCopyFront(editor: OfficePixelEditor): void {
  const { cur } = editor.getState(), front = editor.layerOf(OFFICE_ART_FACE_LAYERS.front);
  if (front && cur !== OFFICE_ART_FACE_LAYERS.front && editor.layerOf(cur)) editor.replaceAll({ [cur]: cloneOfficePixels(front) }, '앞면을 가져왔어요. 되돌리기로 취소할 수 있어요.');
}

/** 면마다 그림판 아래 알림 줄에 둘 짧은 안내(앞면은 없다). */
export function officeArtFaceHint(cur: string, piece: OfficeArtPiece): string {
  const shown = officeArtFacesShown(piece);
  if (cur === OFFICE_ART_FACE_LAYERS.side) return shown.side ? '오른쪽에서 본 모습이에요. 왼쪽에서는 좌우가 뒤집혀 보여요.' : '비워 두면 옆에서도 앞면이 보여요.';
  if (cur === OFFICE_ART_FACE_LAYERS.back) return shown.back ? '뒤에서 본 모습이에요.' : '비워 두면 뒤에서도 앞면이 보여요.';
  return '';
}

/**
 * fresh: 방금 '그리기'로 만든 그림이다(한 번도 놓인 적이 없다).
 * tileRoomId: 방 바닥에 이어 깔 타일을 그리는 중이면 그 방의 id. 이어 붙인 모습을 함께 보여 주고, 다 그리면 그 방의 바닥 무늬로 깐다.
 * 번호가 아니라 id 다 — 그리는 동안에도 무대는 꾸미기 입력을 받는다(걷어 내기 · Ctrl+Z): 앞의 방이 사라지면 번호는 다른 방이 된다.
 * tools: 맨 위 줄의 '목록으로' 앞에 둘 것(패널의 '크게 보기' 단추). 패널을 크게 보면 그림판도 그 폭에 맞춰 커진다(점 하나가 더 큰 정수 배).
 */
export function OfficeArtDraw({ store, art, id, fresh, tileRoomId, note, onDone, tools, kindOf = SAME }: {
  store: OfficeDecoStore; art: OfficeArtStore; id: string; fresh: boolean; tileRoomId?: string; note: string; onDone: () => void; tools?: ReactNode; kindOf?: (id: string) => string;
}) {
  const { board } = useOfficePanelFit();
  const editor = useMemo(() => new OfficePixelEditor({
    onChange: (_doc, save) => art.touchArt(id, save),
    onColorUsed: (hex) => art.noteColor(hex),
  }), [art, id]);
  useEffect(() => {
    const doc = art.artDoc(id);
    if (doc) editor.open(doc);
    return () => editor.close();
  }, [editor, art, id]);
  const { deco, edit } = useSyncExternalStore(store.subscribe, store.getState);
  const piece = useSyncExternalStore(art.subscribe, () => art.piece(id));
  const rev = useSyncExternalStore(art.subscribe, () => art.getState().rev);
  const cur = useSyncExternalStore(editor.subscribe, () => editor.getState().cur);
  // 최근에 쓴 색(그림 파일의 '내 색' — 꾸미기의 색 고르기와 같은 목록). 3D 가구 편집기의 부품 색이 쓴다.
  const colors = useSyncExternalStore(art.subscribe, () => art.getState().colors);
  // 그리던 그림이 사라졌으면(다른 데서 지웠으면) 목록으로 돌아간다.
  useEffect(() => { if (!piece) onDone(); }, [piece, onDone]);
  const parts = useMemo(() => piece?.kind === 'stand' ? readOfficeParts(piece) : null, [piece, rev]);
  // 이전 방식(블록) 가구는 여기서 고치지 않는다(그 편집기는 없앴다 — 도트로 덧그리면 입체가 풀린다). 목록의 '고치기'가 새 3D 가구로 옮겨 열므로
  // 여기 오는 일은 없지만, 오면 그림판 대신 까닭과 '목록으로'만 보인다.
  const old = useMemo(() => !parts && piece?.kind === 'stand' && !!readOfficeBlocks(piece), [piece, rev, parts]);
  if (!piece) return null;
  // 타일을 깔 방을 지금의 배치에서 id 로 찾는다. 그리는 동안 그 방이 사라졌으면(tileFor 없음) 다른 방에 깔지 않는다 — 그림은 목록에 남는다.
  const tile = tileRoomId !== undefined, tileIndex = officeDecoRoomIndex(deco, tileRoomId), tileFor = tileIndex < 0 ? null : deco.layout.rooms[tileIndex];
  // 세운 그림은 앞 · 옆 · 뒤를 고르며 그린다(바닥 그림 · 타일은 한 장).
  const faced = !tileFor && !!piece.side && !!piece.back;
  // 이 그림이 사무실에 놓여 있는가(3D 가구의 마침 단추가 '하나 더 놓기'가 된다).
  const placed = deco.layout.props.some((prop) => prop.kind === kindOf(id));

  // 끝낼 때: 아무것도 그리지 않았고 놓은 적도 깐 적도 없는 그림은 남기지 않는다. place 면 놓을 것으로 고른다(타일이면 그 방에 깐다).
  const finish = (place: boolean) => {
    // 세운 그림은 앞 · 옆 · 뒤 가운데 하나라도 그렸으면 남긴다.
    const blank = officeArtPieceBlank(piece);
    const kind = kindOf(id);
    const used = deco.layout.props.some((prop) => prop.kind === kind) || deco.layout.rooms.some((room) => room.pattern?.kind === 'art' && room.pattern.art === kind);
    // 방금 만든 3D 가구를 한 번도 바꾸지 않고 닫으면(목록으로 · 닫기 · Esc) 남기지 않는다 — 열어만 본 견본 책상이 목록에 쌓이지 않게.
    // 바꾼 적은 그림판의 되돌리기 기록으로 안다: close 가 기록을 비우므로 그 전에 본다. '놓으러 가기'를 누르면 견본 그대로도 놓는다.
    const untouched = !!parts && fresh && !place && !editor.getState().canUndo;
    editor.close();
    if ((blank || untouched) && !used) {
      // 놓았다가 치운 적이 있는 그림이면 되돌리기 기록에 남아 있을 수 있다: 그 기록까지 비운다.
      if (!fresh) store.dropKind(kind);
      art.removeArt(id);
      store.note(blank ? '아무것도 그리지 않아 그림을 만들지 않았어요.' : '아무것도 바꾸지 않아 3D 가구를 만들지 않았어요.');
    } else if (place && !blank && tileFor) {
      store.setRoomPattern(tileIndex, { kind: 'art', art: id });
      store.note('그린 타일을 방 바닥에 깔았어요. 고치면 바닥도 함께 바뀌어요.');
    } else if (place && !blank && tile) {
      // 타일을 깔 방이 그리는 동안 사라졌다: 놓을 것으로 고르지도 않는다(가구 도구가 아닐 수 있다). 그림은 목록에 남아 있다.
      store.note('타일을 깔 방이 없어졌어요. 그린 그림은 직접 그린 그림 목록에 남겨 두었어요.');
    } else if (place && !blank) {
      if (edit.place !== kind) store.choose(kind);
      store.note(parts ? '바닥을 클릭해 가구를 놓으세요. R로 돌릴 수 있어요.' : '바닥을 누르면 그림이 놓입니다. 고치면 놓아 둔 것도 함께 바뀌어요.');
    }
    onDone();
  };

  if (parts) {
    return (
      <OfficePartsEditor
        model={parts} editor={editor} note={note} onFinish={finish} fresh={fresh} placed={placed}
        recent={colors.slice(0, OFFICE_RECENT_TINTS)} onRememberColor={(hex) => art.rememberColor(hex)}
      />
    );
  }

  if (old) {
    return (
      <section aria-labelledby="office-art-draw">
        <div className="office-px-head">
          <h2 id="office-art-draw">이전 방식 3D 가구 · {piece.tw}×{piece.th}칸</h2>
          {tools}
          <button type="button" className="office-deco-btn" onClick={onDone}>목록으로</button>
        </div>
        <p className="office-deco-help">{OFFICE_ART_OLD_FIXED}</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="office-art-draw">
      <div className="office-px-head">
        <h2 id="office-art-draw">{tile ? '바닥 타일 그리기' : '그림 그리기'} · {tile ? `${piece.tw}×${piece.th}칸` : officeArtName(piece)}</h2>
        {tools}
        <button type="button" className="office-deco-btn" onClick={() => finish(false)}>{tile ? '돌아가기' : '목록으로'}</button>
      </div>
      <OfficePixelPane editor={editor} art={art} boardMax={officePanelBoardUnder(board, tileFor ? officeTilePreviewHeight(piece.pixels) : 0)} hint={faced ? officeArtFaceHint(cur, piece) : ''}
        above={tileFor ? <OfficeTilePreview piece={piece} floor={tileFor.floor} rev={rev} /> : faced ? <OfficeArtFaces editor={editor} piece={piece} rev={rev} /> : undefined}
      />
      <div className="office-deco-row office-px-done">
        <button type="button" className="office-deco-btn office-deco-btn--main" onClick={() => finish(true)}>{tileFor ? '다 그렸어요 · 이 방에 깔기' : tile ? '다 그렸어요' : '다 그렸어요 · 놓으러 가기'}</button>
      </div>
      {note && <p className="office-deco-note" role="alert">{note}</p>}
      <p className="office-deco-help">
        {tileFor ? '방 바닥에 이어 깔립니다. 빈 점은 방의 바닥색으로 채워집니다.'
          : tile ? '깔려던 방이 없어졌어요. 그림은 직접 그린 그림 목록에 남습니다.'
          : piece.kind === 'stand' ? '그림의 아래쪽 가운데가 바닥에 닿는 자리입니다. 옆과 뒤도 그리면 사무실을 돌려 볼 때 그 모습이 보여요.' : '위쪽이 북쪽을 보게 바닥에 깔립니다. 놓을 때 R로 돌릴 수 있어요.'} 한 획을 그릴 때마다 이 PC에 저장됩니다.
      </p>
    </section>
  );
}
