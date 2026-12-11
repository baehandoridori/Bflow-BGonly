/**
 * 꾸미기 패널 — 도구 고르기(가구 · 바닥 깔기 · 걷어 내기 · 벽에 붙이기), 가구 고르기와 고른 가구(색·돌리기·하나 더·지우기·
 * 내 자리로 — 여럿을 골랐으면 '가구 N개'와 색·돌리기·복제·지우기), 직접 그린 그림(ui/OfficeArtSection.tsx — 그리는 동안에는 패널이 도트 편집기로 바뀐다), 바닥을 까는 방식(이어 붙이기 ·
 * 새 방으로), 벽에 붙일 것 고르기, 방(고른 방의 색과 바닥 무늬 — ui/OfficeFloorSection.tsx, 옆방과 합치기), 되돌리기·다시 하기·처음 배치로.
 * 색 견본과 색 고르는 칸은 ui/OfficeDecoBits.tsx(방향키로 옮겨 다니고, 마우스로 고르면 포커스를 무대에 돌려준다 — onSettle).
 * 방금 한 일을 알리는 한 줄은 무대 아래(OfficeView 의 office-hint)에 뜬다.
 * 상태는 domain/officeDecoStore.ts 의 OfficeDecoStore 가 쥐고, 이 패널은 보여 주고 단추를 그 함수로 넘기기만 한다.
 * 조절판의 색은 Bflow 토큰만 쓴다(office.css). 색 견본 단추의 바탕색만 가구·방의 색 그대로다.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { OFFICE_MAX_EXTENT, OFFICE_WALL_ITEM_KINDS } from '@/shared/officeLayout';
import { OFFICE_MAX_ARTS } from '@/shared/officeArt';
import type { OfficeArtStore } from '../domain/officeArtStore';
import { OFFICE_FLOOR_SWATCHES, OFFICE_SEAT_SET, OFFICE_WALL_SWATCHES } from '../domain/officeDeco';
import { OFFICE_ART_GROUP } from '../domain/officeDecoStore';
import type { OfficeDecoStore, OfficeEditTool } from '../domain/officeDecoStore';
import { OFFICE_FURNITURE, OFFICE_FURNITURE_GROUPS, OFFICE_FURNITURE_KINDS, officeFurniture, officePropOption, officePropTint } from '../domain/officeFurniture';
import { OFFICE_WALL_ITEM_SHAPES, OFFICE_WHITEBOARD_SIZES, OFFICE_WHITEBOARD_SIZE_KEYS, officeRoomNeighbors, officeWhiteboardSizeOf } from '../domain/officeRooms';
import { officeBoardNumber, officeBoardTitle } from '@/shared/officeBoards';
import { OfficeArtDraw, OfficeArtSection } from './OfficeArtSection';
import { officeFurnitureSketch } from '../render/officeFurnitureSketch';
import type { OfficeSketchPart } from '../render/officeFurnitureSketch';
import { ColorPick, OfficeSettleContext, Swatches, officeRoveKeys } from './OfficeDecoBits';
import { OfficePixelThumb } from './OfficePixelPane';
import { OfficeFloorSection } from './OfficeFloorSection';

const TOOLS: ReadonlyArray<{ tool: OfficeEditTool; name: string }> = [
  { tool: 'prop', name: '가구' },
  { tool: 'floor', name: '바닥 깔기' },
  { tool: 'erase', name: '걷어 내기' },
  { tool: 'wall', name: '벽에 붙이기' },
];

/** 벽에 붙이는 것: 어디에 붙는지 한마디씩. */
const WALL_WHERE: Readonly<Record<string, string>> = {
  door: '방 사이 벽', terrace: '바깥벽', window: '바깥벽', whiteboard: '북쪽 벽', notice: '북쪽 벽', calendar: '북쪽 벽',
};

/** 고를 수 있는 것 하나: 이름, 크기, 견본 그림에 담을 가구(자리 세트는 책상과 그 앞의 의자). */
interface Choice { place: string; name: string; size: string; parts: readonly OfficeSketchPart[] }

/** 가구 목록을 묶음으로 나눈 것(사무 · 휴게 · 탕비 · 화장실 · 야외). 자리 세트는 사무의 맨 앞이다. */
const PICK_GROUPS: ReadonlyArray<{ key: string; name: string; choices: readonly Choice[] }> = OFFICE_FURNITURE_GROUPS.map((group) => ({
  key: group.key, name: group.name,
  choices: [
    ...(group.key === 'work' ? [{ place: OFFICE_SEAT_SET, name: '자리 세트', size: '책상+의자', parts: [{ kind: 'desk' }, { kind: 'chair', z: 1 }] }] : []),
    ...OFFICE_FURNITURE_KINDS.filter((kind) => OFFICE_FURNITURE[kind].group === group.key)
      .map((kind) => ({ place: kind, name: OFFICE_FURNITURE[kind].name, size: `${OFFICE_FURNITURE[kind].w}×${OFFICE_FURNITURE[kind].d}칸`, parts: [{ kind }] })),
  ],
}));

/** 가구의 견본 그림(작은 도트 그림). 장면과 같은 그리는 법으로 그린다(render/officeFurnitureSketch.ts) — 색은 그 가구의 기본 색이다. */
function PickThumb({ parts }: { parts: readonly OfficeSketchPart[] }) {
  const pixels = officeFurnitureSketch(parts);
  return pixels ? <OfficePixelThumb pixels={pixels} rev={0} scale={2} className="office-pick-thumb" /> : null;
}

/** 놓으려는 것이 든 묶음. 직접 그린 그림이면 'art'. */
function groupOfPlace(place: string): string {
  if (!place) return '';
  if (place === OFFICE_SEAT_SET) return 'work';
  return OFFICE_FURNITURE[place]?.group ?? OFFICE_ART_GROUP;
}

const NO_SETTLE = () => {};

export function OfficeDecoPanel({ store, art, note, artNote, onSettle = NO_SETTLE }: {
  store: OfficeDecoStore; art: OfficeArtStore; note: string; artNote: string;
  /** 마우스로 색 · 무늬를 고른 뒤 포커스를 돌려줄 곳(사무실 무대). */
  onSettle?: () => void;
}) {
  const { deco, edit, canUndo, canRedo, recentTints, picked, group } = useSyncExternalStore(store.subscribe, store.getState);
  const artCount = useSyncExternalStore(art.subscribe, () => art.getState().arts.length);
  // 그리고 있는 그림. 있는 동안에는 패널이 도트 편집기로 바뀐다. tileRoomId 는 방 바닥에 깔 타일을 그리는 중일 때 그 방의 id.
  const [drawing, setDrawing] = useState<{ id: string; fresh: boolean; tileRoomId?: string } | null>(null);
  // 그리기를 끝내면 누른 단추가 사라진다: 포커스가 갈 데를 잃지 않게 무대에 돌려준다(바로 걷거나 R · Ctrl+Z 를 쓸 수 있다).
  const endDrawing = useCallback(() => { setDrawing(null); onSettle(); }, [onSettle]);
  const rooms = deco.layout.rooms, roomIndex = Math.min(edit.roomIndex, rooms.length - 1), room = rooms[roomIndex];
  const roomLabel = (index: number) => rooms[index]?.name || `방 ${index + 1}`;
  // 고른 방과 벽을 사이에 두고 맞닿은 방들(합칠 수 있는 방).
  const neighbors = useMemo(() => officeRoomNeighbors(rooms, roomIndex), [rooms, roomIndex]);
  const tool = edit.tool, wallItem = edit.wallId ? deco.layout.wallItems.find((item) => item.id === edit.wallId) ?? null : null;
  const selected = edit.selectedId ? deco.layout.props.find((prop) => prop.id === edit.selectedId) ?? null : null;
  const isSet = edit.place === OFFICE_SEAT_SET;
  // 색을 고를 대상: 놓으려는 것(자리 세트면 그 책상) 또는 고른 가구.
  const template = edit.place ? officeFurniture(isSet ? 'desk' : edit.place) : selected ? officeFurniture(selected.kind) : null;
  const tint = !template ? null : edit.place ? edit.tint ?? template.colors[0] : selected ? officePropTint(selected) : null;
  // 여럿을 고른 것(둘 이상): 개수, 색을 받는 가구들의 견본(종류마다의 견본을 겹치지 않게 모은 것), 모두 같은 색이면 그 색.
  const many = useMemo(() => {
    if (edit.place || picked.length < 2) return null;
    const ids = new Set(picked), colors: string[] = [], tints = new Set<string>();
    let count = 0;
    for (const prop of deco.layout.props) {
      const kind = ids.has(prop.id) ? officeFurniture(prop.kind) : null;
      if (!kind) continue;
      count += 1;
      if (!kind.colors.length) continue;
      tints.add(officePropTint(prop));
      for (const hex of kind.colors) if (!colors.includes(hex)) colors.push(hex);
    }
    return count > 1 ? { count, colors, tint: tints.size === 1 ? [...tints][0] : null } : null;
  }, [deco.layout.props, picked, edit.place]);
  // 여럿을 고르면 '고른 가구' 칸(개수 · 색 · 돌리기 · 복제 · 지우기)이 보이는 데까지만 패널을 내린다. 움직임 없이 바로.
  const selectedBox = useRef<HTMLElement>(null), isMany = !!many;
  useEffect(() => { if (isMany) selectedBox.current?.scrollIntoView({ block: 'nearest' }); }, [isMany]);
  const name = edit.place
    ? `${isSet ? '자리 세트' : template?.name ?? ''} (놓는 중)`
    : many ? `가구 ${many.count}개`
    : selected && template ? `${template.name}${deco.mySeat === selected.id ? ' · 내 자리' : ''}` : '없음';
  // 놓으려는 것이 든 묶음(접혀 있어도 그 줄에 '놓는 중'이라고 보인다).
  const placing = groupOfPlace(edit.place);
  const optionValue = (key: string) => (edit.place ? officePropOption({ kind: isSet ? 'desk' : edit.place, look: edit.look }, key) : selected ? officePropOption(selected, key) : 0);

  if (drawing) {
    return (
      <aside className="office-deco office-deco--wide" aria-label="꾸미기">
        <OfficeArtDraw store={store} art={art} id={drawing.id} fresh={drawing.fresh} tileRoomId={drawing.tileRoomId} note={artNote} onDone={endDrawing} />
      </aside>
    );
  }

  return (
    <OfficeSettleContext.Provider value={onSettle}>
    <aside className="office-deco" aria-label="꾸미기">
      <section aria-labelledby="office-deco-tool">
        <h2 id="office-deco-tool">도구</h2>
        <div className="office-deco-grid office-deco-tools">
          {TOOLS.map((item) => (
            <button key={item.tool} type="button" className="office-deco-item" aria-pressed={tool === item.tool} onClick={() => store.setTool(item.tool)}>
              <b>{item.name}</b>
            </button>
          ))}
        </div>
      </section>

      {tool === 'prop' && (
        <>
          <section aria-labelledby="office-deco-pick-title">
            <h2 id="office-deco-pick-title">가구 고르기</h2>
            {/* 묶음은 한 번에 하나만 펼친다(펼친 줄을 다시 누르면 접힌다). 마지막에 펼친 묶음은 이 화면에 있는 동안 기억한다. */}
            <div className="office-pick">
              {PICK_GROUPS.map((item) => {
                const open = group === item.key, bodyId = `office-pick-${item.key}`;
                return (
                  <div key={item.key} className="office-pick-group">
                    <button type="button" className="office-pick-head" aria-expanded={open} aria-controls={bodyId} onClick={() => store.openGroup(item.key)}>
                      <b>{item.name}</b>
                      {placing === item.key && !open ? <span className="office-pick-on">놓는 중</span> : <span>{item.choices.length}</span>}
                    </button>
                    {open && (
                      <div id={bodyId} className="office-deco-grid office-pick-body" role="group" aria-label={`${item.name} 가구`} onKeyDown={(event) => officeRoveKeys(event, 3)}>
                        {item.choices.map((choice) => (
                          <button key={choice.place} type="button" className="office-deco-item" aria-pressed={edit.place === choice.place} onClick={() => store.choose(choice.place)}>
                            <PickThumb parts={choice.parts} />
                            <b>{choice.name}</b>
                            <span>{choice.size}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              <div className="office-pick-group">
                <button type="button" className="office-pick-head" aria-expanded={group === OFFICE_ART_GROUP} aria-controls="office-pick-art" onClick={() => store.openGroup(OFFICE_ART_GROUP)}>
                  <b>직접 그린 그림</b>
                  {placing === OFFICE_ART_GROUP && group !== OFFICE_ART_GROUP ? <span className="office-pick-on">놓는 중</span> : <span>{artCount}/{OFFICE_MAX_ARTS}</span>}
                </button>
                {group === OFFICE_ART_GROUP && <OfficeArtSection id="office-pick-art" store={store} art={art} note={artNote} onDraw={(id, fresh) => setDrawing({ id, fresh })} />}
              </div>
            </div>
            {group === 'work' && <p className="office-deco-help">자리 세트는 책상과 의자가 마주 보게 한 번에 놓입니다.</p>}
          </section>

          <section ref={selectedBox} aria-labelledby="office-deco-selected">
            <h2 id="office-deco-selected">고른 가구</h2>
            <div className="office-deco-box">
              <strong>{name}</strong>
              {/* 모양 옵션: 책상의 모니터 수. 놓는 중이면 놓을 것의, 놓인 가구를 골랐으면 그 가구의 것이다. */}
              {template?.options?.map((option) => (
                <div key={option.key} className="office-deco-option">
                  <span id={`office-deco-option-${option.key}`}>{option.name}</span>
                  <div className="office-deco-row" role="group" aria-labelledby={`office-deco-option-${option.key}`}>
                    {option.choices.map((choice) => (
                      <button key={choice.value} type="button" className="office-deco-btn" aria-pressed={optionValue(option.key) === choice.value} onClick={() => store.setOption(option.key, choice.value)}>
                        {choice.name}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {/* 색: 그 가구에 어울리는 견본, 아무 색이나 고르는 칸, 직접 고른 적이 있으면 최근에 쓴 색. 직접 그린 그림에는 없다. */}
              {template && template.colors.length > 0 && tint && (
                <div className="office-deco-tint">
                  <Swatches label="가구 색" colors={template.colors} value={tint} onPick={(hex) => store.pickTint(hex)} wrap />
                  <div className="office-deco-row">
                    <ColorPick label="가구 색 직접 고르기" value={tint} onLive={(hex) => store.pickTint(hex, { live: true })} onDone={(hex) => store.pickTint(hex, { custom: true })} />
                    {recentTints.length > 0
                      ? <><span className="office-deco-dim">최근</span><Swatches label="최근에 쓴 색" colors={recentTints} value={tint} onPick={(hex) => store.pickTint(hex)} /></>
                      : <span className="office-deco-dim">직접 고르기</span>}
                  </div>
                </div>
              )}
              {/* 여럿을 골랐을 때의 색: 색을 받는 가구에만 간다. 견본은 고른 종류들의 것을 모았다. 색이 섞여 있으면 색 칸은 견본의 첫 색을
                  보여 준다 — 창에서 Esc 를 누르면 그 색이 다시 오므로, 칸이 보여 주던 색(from)을 함께 넘겨 섞인 색 그대로 돌아가게 한다. */}
              {many && many.colors.length > 0 && (
                <div className="office-deco-tint">
                  <Swatches label="가구 색" colors={many.colors} value={many.tint} onPick={(hex) => store.pickTint(hex)} wrap />
                  <div className="office-deco-row">
                    <ColorPick label="가구 색 직접 고르기" value={many.tint ?? many.colors[0]} onLive={(hex) => store.pickTint(hex, { live: true, from: many.tint ?? many.colors[0] })} onDone={(hex) => store.pickTint(hex, { custom: true })} />
                    {recentTints.length > 0
                      ? <><span className="office-deco-dim">최근</span><Swatches label="최근에 쓴 색" colors={recentTints} value={many.tint} onPick={(hex) => store.pickTint(hex)} /></>
                      : <span className="office-deco-dim">직접 고르기</span>}
                  </div>
                </div>
              )}
              {many ? (
                <div className="office-deco-row">
                  <button type="button" className="office-deco-btn" onClick={() => store.rotate()}>돌리기 <kbd>R</kbd></button>
                  <button type="button" className="office-deco-btn" onClick={() => store.duplicateSelected()}>복제 <kbd>Ctrl</kbd>+<kbd>D</kbd></button>
                  <button type="button" className="office-deco-btn" onClick={() => store.removeSelected()}>지우기 <kbd>Del</kbd></button>
                </div>
              ) : (
                <div className="office-deco-row">
                  <button type="button" className="office-deco-btn" disabled={!template || !!template.upright} onClick={() => store.rotate()}>돌리기 <kbd>R</kbd></button>
                  <button type="button" className="office-deco-btn" disabled={!selected} onClick={() => store.duplicateSelected()}>하나 더</button>
                  <button type="button" className="office-deco-btn" disabled={!selected} onClick={() => store.removeSelected()}>지우기 <kbd>Del</kbd></button>
                  <button type="button" className="office-deco-btn" disabled={!selected || !template?.seat || deco.mySeat === selected.id} onClick={() => store.makeMine()}>내 자리로</button>
                </div>
              )}
              {/* 앉는 가구를 골랐을 때만: 어떻게 앉는지 한 줄. */}
              {selected && template?.rest && <span className="office-deco-dim">가까이 가서 <kbd>F</kbd>를 누르면 앉아요.</span>}
            </div>
          </section>
        </>
      )}

      {(tool === 'floor' || tool === 'erase') && (
        <section aria-labelledby="office-deco-floor">
          <h2 id="office-deco-floor">{tool === 'floor' ? '바닥 깔기' : '바닥 걷어 내기'}</h2>
          {tool === 'floor' ? (
            <>
              <div className="office-deco-grid office-deco-tools" role="group" aria-label="바닥을 까는 방식">
                <button type="button" className="office-deco-item" aria-pressed={edit.floorMode === 'join'} onClick={() => store.setFloorMode('join')}>
                  <b>이어 붙이기</b>
                  <span>닿은 방에 벽 없이</span>
                </button>
                <button type="button" className="office-deco-item" aria-pressed={edit.floorMode === 'new'} onClick={() => store.setFloorMode('new')}>
                  <b>새 방으로</b>
                  <span>벽으로 나뉜 방</span>
                </button>
              </div>
              {edit.floorMode === 'join' ? (
                <ul className="office-deco-list office-deco-list--after">
                  <li>깔린 바닥에 닿게(겹쳐도 됩니다) 네모를 끌면 <b>그 방이 넓어집니다</b>. 사이에 벽이 생기지 않습니다.</li>
                  <li>어느 바닥에도 닿지 않으면 <b>새 방</b>이 됩니다.</li>
                  <li>두 방에 함께 닿으면 끌기 시작한 쪽 방에 붙고, 다른 방과는 벽이 남습니다.</li>
                  <li>깔린 바닥 바로 옆의 빈칸은 한 번만 눌러도 이어 붙습니다.</li>
                </ul>
              ) : (
                <ul className="office-deco-list office-deco-list--after">
                  <li>끌어 잡은 네모가 <b>벽으로 나뉜 새 방</b>이 됩니다. 깔린 바닥에 닿아 있어도 그렇습니다.</li>
                  <li>지나다니려면 &lsquo;벽에 붙이기&rsquo;에서 문을 붙이세요.</li>
                  <li>나뉜 방은 아래 &lsquo;방&rsquo;에서 다시 합칠 수 있습니다.</li>
                </ul>
              )}
              <p className="office-deco-help">방을 한 번 누르면 그 방이 골라집니다. 꾸미는 동안 바닥 위의 보라색 띠는 방과 방 사이의 벽입니다(낮춰 둔 것).</p>
            </>
          ) : (
            <ul className="office-deco-list">
              <li>네모를 끌어 잡은 만큼 바닥을 걷어 냅니다.</li>
              <li>그 위의 가구와, 벽이 없어진 자리의 문·창문·보드도 함께 지워집니다.</li>
              <li>사람이 서 있는 자리는 걷어 낼 수 없습니다.</li>
            </ul>
          )}
          <p className="office-deco-help">사무실은 가로세로 {OFFICE_MAX_EXTENT}칸까지 넓힐 수 있습니다. 지금 방 {rooms.length}개.</p>
        </section>
      )}

      {tool === 'wall' && (
        <>
          <section aria-labelledby="office-deco-wall">
            <h2 id="office-deco-wall">벽에 붙일 것</h2>
            <div className="office-deco-grid">
              {OFFICE_WALL_ITEM_KINDS.map((kind) => (
                <button key={kind} type="button" className="office-deco-item" aria-pressed={edit.wallKind === kind} onClick={() => store.chooseWall(kind)}>
                  <b>{OFFICE_WALL_ITEM_SHAPES[kind].name}</b>
                  <span>{WALL_WHERE[kind]}</span>
                </button>
              ))}
            </div>
            <p className="office-deco-help">문은 한 칸씩, 나머지는 반 칸씩 벽을 따라 맞춰집니다.</p>
          </section>

          <section aria-labelledby="office-deco-wall-selected">
            <h2 id="office-deco-wall-selected">고른 것</h2>
            <div className="office-deco-box">
              <strong>
                {edit.wallKind ? `${OFFICE_WALL_ITEM_SHAPES[edit.wallKind].name} (붙이는 중)`
                  : wallItem ? (wallItem.kind === 'whiteboard' ? officeBoardTitle('whiteboard', officeBoardNumber(wallItem.id)) : OFFICE_WALL_ITEM_SHAPES[wallItem.kind].name) : '없음'}
              </strong>
              {/* 화이트보드의 크기: 붙이는 중이면 다음에 붙일 크기, 붙여 둔 것을 골랐으면 그 보드의 크기. */}
              {(edit.wallKind === 'whiteboard' || (!edit.wallKind && wallItem?.kind === 'whiteboard')) && (
                <div className="office-deco-row" role="group" aria-label="화이트보드 크기">
                  {OFFICE_WHITEBOARD_SIZE_KEYS.map((size) => (
                    <button key={size} type="button" className="office-deco-btn"
                      aria-pressed={(edit.wallKind ? edit.wallSize : wallItem ? officeWhiteboardSizeOf(wallItem) : edit.wallSize) === size}
                      onClick={() => store.chooseWallSize(size)}>
                      {OFFICE_WHITEBOARD_SIZES[size].name}
                    </button>
                  ))}
                </div>
              )}
              <div className="office-deco-row">
                <button type="button" className="office-deco-btn" disabled={!wallItem} onClick={() => store.removeSelected()}>떼기 <kbd>Del</kbd></button>
              </div>
            </div>
            {(edit.wallKind === 'whiteboard' || wallItem?.kind === 'whiteboard') && (
              <p className="office-deco-help">1번 화이트보드는 기존 공유 화이트보드입니다. 더 붙인 보드는 번호마다 따로 저장되고, 떼어도 그림은 남습니다.</p>
            )}
          </section>
        </>
      )}

      <section aria-labelledby="office-deco-room">
        <h2 id="office-deco-room">방</h2>
        {rooms.length > 1 && (
          <select className="office-deco-select" aria-label="고른 방" value={roomIndex} onChange={(event) => store.pickRoom(Number(event.currentTarget.value))}>
            {rooms.map((item, index) => <option key={item.id} value={index}>{roomLabel(index)}</option>)}
          </select>
        )}
        <div className="office-deco-colors">
          <span>바닥</span>
          <Swatches label="바닥 색" colors={OFFICE_FLOOR_SWATCHES} value={room.floor} onPick={(hex) => store.setRoomColor(roomIndex, 'floor', hex)} />
          <ColorPick label="바닥 색 직접 고르기" value={room.floor} onLive={(hex) => store.setRoomColor(roomIndex, 'floor', hex, true)} onDone={(hex) => store.setRoomColor(roomIndex, 'floor', hex)} />
        </div>
        <div className="office-deco-colors">
          <span>벽</span>
          <Swatches label="벽 색" colors={OFFICE_WALL_SWATCHES} value={room.wall} onPick={(hex) => store.setRoomColor(roomIndex, 'wall', hex)} />
          <ColorPick label="벽 색 직접 고르기" value={room.wall} onLive={(hex) => store.setRoomColor(roomIndex, 'wall', hex, true)} onDone={(hex) => store.setRoomColor(roomIndex, 'wall', hex)} />
        </div>
        <OfficeFloorSection store={store} art={art} roomIndex={roomIndex} onDraw={(id, fresh, tileRoomId) => setDrawing({ id, fresh, tileRoomId })} />
        {/* 벽으로 나뉜 옆방을 이 방에 합쳐 넣는다. 맞닿은 방이 있을 때만 보인다. */}
        {neighbors.length > 0 && (
          <div className="office-deco-merge">
            <span id="office-deco-merge">옆방과 합치기</span>
            <div className="office-deco-row" role="group" aria-labelledby="office-deco-merge">
              {neighbors.map((index) => (
                <button key={rooms[index].id} type="button" className="office-deco-btn" onClick={() => store.mergeRoom(index)}>{roomLabel(index)} 합치기</button>
              ))}
            </div>
            <p className="office-deco-help">사이 벽이 없어지고 &lsquo;{roomLabel(roomIndex)}&rsquo;의 이름과 색을 따릅니다. 그 벽에 붙인 문과 보드는 함께 떼어집니다.</p>
          </div>
        )}
      </section>

      <section aria-labelledby="office-deco-layout">
        <h2 id="office-deco-layout">배치</h2>
        <div className="office-deco-row">
          <button type="button" className="office-deco-btn" disabled={!canUndo} onClick={() => store.undo()}>되돌리기</button>
          <button type="button" className="office-deco-btn" disabled={!canRedo} onClick={() => store.redo()}>다시 하기</button>
          <button type="button" className="office-deco-btn" onClick={() => store.reset()}>처음 배치로</button>
        </div>
        {note && <p className="office-deco-note" role="alert">{note}</p>}
        <p className="office-deco-help">방 모양, 배치, 방 색과 바닥 무늬는 바꿀 때마다 이 PC에 저장됩니다.</p>
      </section>

      <section aria-labelledby="office-deco-keys">
        <h2 id="office-deco-keys">조작</h2>
        <dl className="office-deco-keys">
          {tool === 'prop' && (
            <>
              <dt>놓기</dt><dd>가구를 고른 뒤 바닥 누르기</dd>
              <dt>옮기기</dt><dd>놓인 가구를 끌기. 반 칸씩 맞춰집니다</dd>
              <dt>여러 개</dt><dd>빈 바닥 끌기 · <kbd>Shift</kbd>+누르기 · <kbd>Ctrl</kbd>+<kbd>A</kbd></dd>
              <dt>함께 옮기기</dt><dd>고른 것 끌기 · 방향키</dd>
              <dt>복제</dt><dd><kbd>Ctrl</kbd>+<kbd>D</kbd></dd>
              <dt>돌리기</dt><dd><kbd>R</kbd></dd>
              <dt>지우기</dt><dd><kbd>Delete</kbd></dd>
            </>
          )}
          {tool === 'floor' && (
            <>
              <dt>깔기</dt><dd>네모 끌기</dd>
              <dt>한 칸만</dt><dd>깔린 바닥 옆 빈칸 누르기</dd>
              <dt>방 고르기</dt><dd>방을 한 번 누르기</dd>
            </>
          )}
          {tool === 'erase' && (
            <>
              <dt>걷어 내기</dt><dd>네모를 끌어 잡기</dd>
            </>
          )}
          {tool === 'wall' && (
            <>
              <dt>붙이기</dt><dd>고른 뒤 벽 누르기</dd>
              <dt>옮기기</dt><dd>붙인 것을 끌기</dd>
              <dt>떼기</dt><dd><kbd>Delete</kbd></dd>
            </>
          )}
          <dt>그만두기</dt><dd><kbd>Esc</kbd></dd>
          <dt>전체 보기</dt><dd>마우스 휠로 물러나기</dd>
          <dt>되돌리기</dt><dd><kbd>Ctrl</kbd>+<kbd>Z</kbd> · 다시 하기 <kbd>Ctrl</kbd>+<kbd>Y</kbd></dd>
        </dl>
      </section>
    </aside>
    </OfficeSettleContext.Provider>
  );
}
