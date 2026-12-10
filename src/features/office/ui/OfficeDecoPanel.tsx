/**
 * 꾸미기 패널 — 도구 고르기(가구 · 바닥 깔기 · 걷어 내기 · 벽에 붙이기), 가구 고르기와 고른 가구(색·돌리기·하나 더·지우기·
 * 내 자리로), 직접 그린 그림(ui/OfficeArtSection.tsx — 그리는 동안에는 패널이 도트 편집기로 바뀐다), 바닥을 까는 방식(이어 붙이기 ·
 * 새 방으로), 벽에 붙일 것 고르기, 방(고른 방의 색, 옆방과 합치기), 되돌리기·다시 하기·처음 배치로.
 * 방금 한 일을 알리는 한 줄은 무대 아래(OfficeView 의 office-hint)에 뜬다.
 * 상태는 domain/officeDecoStore.ts 의 OfficeDecoStore 가 쥐고, 이 패널은 보여 주고 단추를 그 함수로 넘기기만 한다.
 * 조절판의 색은 Bflow 토큰만 쓴다(office.css). 색 견본 단추의 바탕색만 가구·방의 색 그대로다.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { OFFICE_MAX_EXTENT, OFFICE_WALL_ITEM_KINDS } from '@/shared/officeLayout';
import type { OfficeArtStore } from '../domain/officeArtStore';
import { OFFICE_FLOOR_SWATCHES, OFFICE_SEAT_SET, OFFICE_WALL_SWATCHES } from '../domain/officeDeco';
import type { OfficeDecoStore, OfficeEditTool } from '../domain/officeDecoStore';
import { OFFICE_FURNITURE, OFFICE_FURNITURE_KINDS, officeFurniture, officePropTint } from '../domain/officeFurniture';
import { OFFICE_WALL_ITEM_SHAPES, OFFICE_WHITEBOARD_SIZES, OFFICE_WHITEBOARD_SIZE_KEYS, officeRoomNeighbors, officeWhiteboardSizeOf } from '../domain/officeRooms';
import { officeBoardNumber, officeBoardTitle } from '@/shared/officeBoards';
import { OfficeArtDraw, OfficeArtSection } from './OfficeArtSection';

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

/** 가구 목록: 자리 세트가 먼저, 그 뒤로 템플릿 아홉 가지. */
const CHOICES: ReadonlyArray<{ place: string; name: string; size: string }> = [
  { place: OFFICE_SEAT_SET, name: '자리 세트', size: '책상+의자' },
  ...OFFICE_FURNITURE_KINDS.map((kind) => ({ place: kind, name: OFFICE_FURNITURE[kind].name, size: `${OFFICE_FURNITURE[kind].w}×${OFFICE_FURNITURE[kind].d}칸` })),
];

/**
 * 아무 색이나 고르는 칸. 색 고르기 창에서 끄는 동안(input)은 바로바로 보여 주고, 창을 닫았을 때(change) 한 번 저장한다.
 * React 의 onChange 는 끄는 동안에도 불리므로, 닫힘은 브라우저의 change 사건을 직접 듣는다.
 */
function ColorPick({ label, value, onLive, onDone }: { label: string; value: string; onLive: (hex: string) => void; onDone: (hex: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const input = ref.current;
    if (!input) return undefined;
    const onChange = () => done.current(input.value);
    input.addEventListener('change', onChange);
    return () => input.removeEventListener('change', onChange);
  }, []);
  return <input ref={ref} type="color" className="office-deco-pick" value={value} aria-label={label} onChange={(event) => onLive(event.currentTarget.value)} />;
}

function Swatches({ label, colors, value, onPick }: { label: string; colors: readonly string[]; value: string | null; onPick: (hex: string) => void }) {
  return (
    <div className="office-deco-row" role="group" aria-label={label}>
      {colors.map((hex, index) => (
        <button key={hex} type="button" className="office-deco-sw" style={{ background: hex }} aria-label={`${label} ${index + 1}`} aria-pressed={value === hex} onClick={() => onPick(hex)} />
      ))}
    </div>
  );
}

export function OfficeDecoPanel({ store, art, note, artNote }: { store: OfficeDecoStore; art: OfficeArtStore; note: string; artNote: string }) {
  const { deco, edit, canUndo, canRedo } = useSyncExternalStore(store.subscribe, store.getState);
  // 그리고 있는 그림. 있는 동안에는 패널이 도트 편집기로 바뀐다.
  const [drawing, setDrawing] = useState<{ id: string; fresh: boolean } | null>(null);
  const endDrawing = useCallback(() => setDrawing(null), []);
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
  const name = edit.place
    ? `${isSet ? '자리 세트' : template?.name ?? ''} (놓는 중)`
    : selected && template ? `${template.name}${deco.mySeat === selected.id ? ' · 내 자리' : ''}` : '없음';

  if (drawing) {
    return (
      <aside className="office-deco office-deco--wide" aria-label="꾸미기">
        <OfficeArtDraw store={store} art={art} id={drawing.id} fresh={drawing.fresh} note={artNote} onDone={endDrawing} />
      </aside>
    );
  }

  return (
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
          <section aria-labelledby="office-deco-pick">
            <h2 id="office-deco-pick">가구 고르기</h2>
            <div className="office-deco-grid">
              {CHOICES.map((choice) => (
                <button key={choice.place} type="button" className="office-deco-item" aria-pressed={edit.place === choice.place} onClick={() => store.choose(choice.place)}>
                  <b>{choice.name}</b>
                  <span>{choice.size}</span>
                </button>
              ))}
            </div>
            <p className="office-deco-help">자리 세트는 책상과 의자가 마주 보게 한 번에 놓입니다.</p>
          </section>

          <OfficeArtSection store={store} art={art} note={artNote} onDraw={(id, fresh) => setDrawing({ id, fresh })} />

          <section aria-labelledby="office-deco-selected">
            <h2 id="office-deco-selected">고른 가구</h2>
            <div className="office-deco-box">
              <strong>{name}</strong>
              {template && template.colors.length > 0 && <Swatches label="가구 색" colors={template.colors} value={tint} onPick={(hex) => store.pickTint(hex)} />}
              <div className="office-deco-row">
                <button type="button" className="office-deco-btn" disabled={!template || !!template.upright} onClick={() => store.rotate()}>돌리기 <kbd>R</kbd></button>
                <button type="button" className="office-deco-btn" disabled={!selected} onClick={() => store.duplicateSelected()}>하나 더</button>
                <button type="button" className="office-deco-btn" disabled={!selected} onClick={() => store.removeSelected()}>지우기 <kbd>Del</kbd></button>
                <button type="button" className="office-deco-btn" disabled={!selected || !template?.seat || deco.mySeat === selected.id} onClick={() => store.makeMine()}>내 자리로</button>
              </div>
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
        <p className="office-deco-help">방 모양, 배치, 방 색은 바꿀 때마다 이 PC에 저장됩니다.</p>
      </section>

      <section aria-labelledby="office-deco-keys">
        <h2 id="office-deco-keys">조작</h2>
        <dl className="office-deco-keys">
          {tool === 'prop' && (
            <>
              <dt>놓기</dt><dd>가구를 고른 뒤 바닥 누르기</dd>
              <dt>옮기기</dt><dd>놓인 가구를 끌기. 반 칸씩 맞춰집니다</dd>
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
  );
}
