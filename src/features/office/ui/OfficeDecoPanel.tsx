/**
 * 꾸미기 패널 — 가구 고르기, 고른 가구(색·돌리기·하나 더·지우기·내 자리로), 방 색, 되돌리기·다시 하기·처음 배치로.
 * 상태는 domain/officeDecoStore.ts 의 OfficeDecoStore 가 쥐고, 이 패널은 보여 주고 단추를 그 함수로 넘기기만 한다.
 * 조절판의 색은 Bflow 토큰만 쓴다(office.css). 색 견본 단추의 바탕색만 가구·방의 색 그대로다.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { OFFICE_FLOOR_SWATCHES, OFFICE_SEAT_SET, OFFICE_WALL_SWATCHES } from '../domain/officeDeco';
import type { OfficeDecoStore } from '../domain/officeDecoStore';
import { OFFICE_FURNITURE, OFFICE_FURNITURE_KINDS, officeFurniture, officePropTint } from '../domain/officeFurniture';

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

export function OfficeDecoPanel({ store, note }: { store: OfficeDecoStore; note: string }) {
  const { deco, edit, canUndo, canRedo } = useSyncExternalStore(store.subscribe, store.getState);
  const [roomPick, setRoomPick] = useState(0);
  const rooms = deco.layout.rooms, roomIndex = Math.min(roomPick, rooms.length - 1), room = rooms[roomIndex];
  const selected = edit.selectedId ? deco.layout.props.find((prop) => prop.id === edit.selectedId) ?? null : null;
  const isSet = edit.place === OFFICE_SEAT_SET;
  // 색을 고를 대상: 놓으려는 것(자리 세트면 그 책상) 또는 고른 가구.
  const template = edit.place ? officeFurniture(isSet ? 'desk' : edit.place) : selected ? officeFurniture(selected.kind) : null;
  const tint = !template ? null : edit.place ? edit.tint ?? template.colors[0] : selected ? officePropTint(selected) : null;
  const name = edit.place
    ? `${isSet ? '자리 세트' : template?.name ?? ''} (놓는 중)`
    : selected && template ? `${template.name}${deco.mySeat === selected.id ? ' · 내 자리' : ''}` : '없음';

  return (
    <aside className="office-deco" aria-label="꾸미기">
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
        <p className="office-deco-help">가구를 고르고 바닥을 누르면 놓입니다. 놓인 가구는 끌어서 옮깁니다. 자리 세트는 책상과 의자가 마주 보게 한 번에 놓입니다.</p>
      </section>

      <section aria-labelledby="office-deco-selected">
        <h2 id="office-deco-selected">고른 가구</h2>
        <div className="office-deco-box">
          <strong>{name}</strong>
          {template && <Swatches label="가구 색" colors={template.colors} value={tint} onPick={(hex) => store.pickTint(hex)} />}
          <div className="office-deco-row">
            <button type="button" className="office-deco-btn" disabled={!template || !!template.upright} onClick={() => store.rotate()}>돌리기 <kbd>R</kbd></button>
            <button type="button" className="office-deco-btn" disabled={!selected} onClick={() => store.duplicateSelected()}>하나 더</button>
            <button type="button" className="office-deco-btn" disabled={!selected} onClick={() => store.removeSelected()}>지우기 <kbd>Del</kbd></button>
            <button type="button" className="office-deco-btn" disabled={!selected || !template?.seat || deco.mySeat === selected.id} onClick={() => store.makeMine()}>내 자리로</button>
          </div>
        </div>
      </section>

      <section aria-labelledby="office-deco-room">
        <h2 id="office-deco-room">방 색</h2>
        {rooms.length > 1 && (
          <select className="office-deco-select" aria-label="색을 바꿀 방" value={roomIndex} onChange={(event) => setRoomPick(Number(event.currentTarget.value))}>
            {rooms.map((item, index) => <option key={item.id} value={index}>{item.name || `방 ${index + 1}`}</option>)}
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
      </section>

      <section aria-labelledby="office-deco-layout">
        <h2 id="office-deco-layout">배치</h2>
        <div className="office-deco-row">
          <button type="button" className="office-deco-btn" disabled={!canUndo} onClick={() => store.undo()}>되돌리기</button>
          <button type="button" className="office-deco-btn" disabled={!canRedo} onClick={() => store.redo()}>다시 하기</button>
          <button type="button" className="office-deco-btn" onClick={() => store.reset()}>처음 배치로</button>
        </div>
        <p className="office-deco-msg" role="status">{edit.message}</p>
        {note && <p className="office-deco-note" role="alert">{note}</p>}
        <p className="office-deco-help">배치와 방 색은 바꿀 때마다 이 PC에 저장됩니다.</p>
      </section>

      <section aria-labelledby="office-deco-keys">
        <h2 id="office-deco-keys">조작</h2>
        <dl className="office-deco-keys">
          <dt>놓기</dt><dd>가구를 고른 뒤 바닥 누르기</dd>
          <dt>옮기기</dt><dd>놓인 가구를 끌기. 반 칸씩 맞춰집니다</dd>
          <dt>돌리기</dt><dd><kbd>R</kbd></dd>
          <dt>지우기</dt><dd><kbd>Delete</kbd></dd>
          <dt>그만두기</dt><dd><kbd>Esc</kbd></dd>
          <dt>되돌리기</dt><dd><kbd>Ctrl</kbd>+<kbd>Z</kbd> · 다시 하기 <kbd>Ctrl</kbd>+<kbd>Y</kbd></dd>
        </dl>
      </section>
    </aside>
  );
}
