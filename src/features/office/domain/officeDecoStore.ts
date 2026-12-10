/**
 * 꾸미기 상태를 쥔 자리 — 지금의 배치, 되돌리기 기록, 꾸미기 모드(무엇을 놓는 중인지, 고른 가구, 끄는 중인 가구)를
 * 한곳에서 쥐고, 무대(render/OfficeStage.ts)와 패널(ui/OfficeDecoPanel.tsx)이 같이 본다. three 도 DOM 도 React 도 없다.
 *
 * 듣는 길이 둘이다.
 *  - subscribe: 패널이 그릴 값(getState)이 바뀌었을 때만. 값은 바뀔 때마다 새 객체다(React 의 useSyncExternalStore 용).
 *  - watch: 위에 더해, 마우스가 가리키는 자리처럼 화면에만 영향을 주는 것이 바뀌었을 때도. 무대가 듣고 한 장 다시 그린다.
 *
 * 배치가 한 번 바뀔 때마다(가구 놓기 한 번, 끌어 옮기기 한 번…) onCommit 을 부른다 — 저장은 그쪽이 한다.
 * 꾸미기를 켤 수 있는지는 만들 때 받은 canEdit 하나로 정한다(화면은 canEditOffice 의 값을 넘긴다).
 */
import { OFFICE_MAX_PROPS } from '../../../shared/officeLayout.ts';
import type { OfficeProp } from '../../../shared/officeLayout.ts';
import {
  OFFICE_SEAT_SET, emptyOfficeHistory, officeDecoAdd, officeDecoMySeat, officeDecoPatchProp, officeDecoRemove, officeDecoRoomColor,
  officeDefaultDeco, officeDragSpot, officeHistoryPush, officeHistoryRedo, officeHistoryUndo, officePickProp, officePlaceOrigin,
  officePlaceParts, officePlaceShape, officePropFits, officeRotatedProp,
} from './officeDeco.ts';
import type { OfficeDeco, OfficeDraftProp, OfficeFloorPoint, OfficeHistory, OfficePlaceShape } from './officeDeco.ts';
import { officeFurniture, officeFurnitureSolids, officePropRect } from './officeFurniture.ts';
import { buildOfficeGrid } from './officeGrid.ts';
import type { OfficeGrid, OfficeSolid } from './officeGrid.ts';

export interface OfficeEditState {
  /** 꾸미기 모드가 켜져 있는지. */
  on: boolean;
  /** 지금 놓으려는 것: 가구 종류 이름, OFFICE_SEAT_SET, 또는 ''(없음). */
  place: string;
  /** 놓으려는 것을 돌린 횟수. */
  rot: OfficeProp['rot'];
  /** 놓으려는 것의 색. 없으면 템플릿의 첫 색. */
  tint: string | undefined;
  /** 고른 가구의 id. */
  selectedId: string | null;
  /** 한 줄 안내(무엇이 됐는지, 왜 안 됐는지). */
  message: string;
}

export interface OfficeDecoState {
  deco: OfficeDeco;
  edit: OfficeEditState;
  canUndo: boolean;
  canRedo: boolean;
}

export interface OfficeDecoStoreOptions {
  initial: OfficeDeco;
  /** 꾸미기를 켤 수 있는 계정인지. */
  canEdit: boolean;
  /** 배치가 바뀌었다(편집 한 번이 끝날 때마다). */
  onCommit?: (deco: OfficeDeco) => void;
}

/** 놓으려는 것이 지금 가리킨 자리에 놓였을 때의 모습. */
export interface OfficePlacement {
  shape: OfficePlaceShape;
  origin: OfficeFloorPoint;
  parts: OfficeDraftProp[];
  box: OfficeSolid;
  ok: boolean;
}

/** 고른 가구(끄는 중이면 끌려간 자리의 모습). */
export interface OfficeSelection {
  prop: OfficeProp;
  box: OfficeSolid;
  ok: boolean;
  dragging: boolean;
}

interface Drag { id: string; offsetX: number; offsetZ: number; fromX: number; fromZ: number; x: number; z: number; ok: boolean }

const IDLE_EDIT: OfficeEditState = { on: false, place: '', rot: 0, tint: undefined, selectedId: null, message: '' };

function placeName(place: string): string {
  return place === OFFICE_SEAT_SET ? '자리 세트' : officeFurniture(place)?.name ?? '';
}

export class OfficeDecoStore {
  private state: OfficeDecoState;
  private history: OfficeHistory<OfficeDeco> = emptyOfficeHistory();
  private grid: OfficeGrid;
  private hover: OfficeFloorPoint | null = null;
  private drag: Drag | null = null;
  private shape: OfficePlaceShape | null = null;
  /** 색 고르기 창에서 끄는 중: 화면에는 바로 보이지만 저장과 되돌리기 기록은 한 번만 남긴다. */
  private liveColor = false;
  private standers: () => readonly OfficeFloorPoint[] = () => [];
  private readonly canEdit: boolean;
  private readonly onCommit: ((deco: OfficeDeco) => void) | undefined;
  private readonly listeners = new Set<() => void>();
  private readonly watchers = new Set<() => void>();

  constructor(options: OfficeDecoStoreOptions) {
    this.canEdit = options.canEdit;
    this.onCommit = options.onCommit;
    this.state = { deco: options.initial, edit: IDLE_EDIT, canUndo: false, canRedo: false };
    this.grid = OfficeDecoStore.gridOf(options.initial);
  }

  private static gridOf(deco: OfficeDeco): OfficeGrid {
    return buildOfficeGrid(deco.layout, officeFurnitureSolids(deco.layout.props));
  }

  // ─── 읽기 ───

  readonly getState = (): OfficeDecoState => this.state;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  readonly watch = (listener: () => void): (() => void) => {
    this.watchers.add(listener);
    return () => { this.watchers.delete(listener); };
  };

  /** 지금 배치의 칸 지도(가구가 막는 자리까지). 배치가 바뀔 때만 새로 만든다. */
  getGrid(): OfficeGrid {
    return this.grid;
  }

  /** 서 있는 사람들의 자리를 알려 줄 곳. 그 위에는 가구를 놓지 않는다. */
  setStanders(read: () => readonly OfficeFloorPoint[]): void {
    this.standers = read;
  }

  /** 놓으려는 것의 모양(마우스가 어디에 있든). 놓는 중이 아니면 null. 고른 것·돌림·색이 같으면 같은 객체다. */
  getPlaceShape(): OfficePlaceShape | null {
    return this.state.edit.on ? this.shape : null;
  }

  /** 놓으려는 것이 지금 가리킨 자리에 놓였을 때의 모습. 놓는 중이 아니거나 마우스가 바닥 밖이면 null. */
  getPlacement(): OfficePlacement | null {
    const shape = this.getPlaceShape(), point = this.hover;
    if (!shape || !point) return null;
    const origin = officePlaceOrigin(this.grid, shape, point), parts = officePlaceParts(shape, origin);
    const props = this.state.deco.layout.props, standers = this.standers();
    return {
      shape, origin, parts,
      box: { x0: origin.x, z0: origin.z, x1: origin.x + shape.w, z1: origin.z + shape.d },
      ok: parts.every((part) => officePropFits(this.grid, props, part, { standers })),
    };
  }

  /** 고른 가구. 끄는 중이면 끌려간 자리와 거기 놓을 수 있는지를 담는다. */
  getSelection(): OfficeSelection | null {
    const { edit, deco } = this.state;
    if (!edit.on || edit.place || !edit.selectedId) return null;
    const found = deco.layout.props.find((prop) => prop.id === edit.selectedId);
    if (!found) return null;
    const drag = this.drag && this.drag.id === found.id ? this.drag : null;
    const prop = drag ? { ...found, x: drag.x, z: drag.z } : found, box = officePropRect(prop);
    return box ? { prop, box, ok: drag ? drag.ok : true, dragging: !!drag } : null;
  }

  // ─── 꾸미기 모드 ───

  /** 꾸미기를 켜고 끈다. 꾸밀 수 없는 계정이면 켜지지 않는다. */
  setOn(on: boolean): void {
    if (on && !this.canEdit) return;
    if (on === this.state.edit.on) return;
    this.endLiveColor();
    this.drag = null; this.hover = null; this.shape = null;
    this.put(this.state.deco, { ...IDLE_EDIT, on, message: on ? '가구를 고르고 바닥을 누르면 놓입니다.' : '' });
  }

  /** 놓을 것을 고른다. 같은 것을 다시 고르거나 '' 를 주면 그만둔다. */
  choose(place: string): void {
    if (!this.state.edit.on) return;
    const next = place === this.state.edit.place ? '' : place;
    if (next && !officePlaceShape(next, 0)) return;
    this.drag = null;
    this.setPlace(next, 0, undefined, next ? `놓을 자리를 누르세요: ${placeName(next)}` : '');
  }

  private setPlace(place: string, rot: OfficeProp['rot'], tint: string | undefined, message: string): void {
    this.shape = place ? officePlaceShape(place, rot, tint) : null;
    this.put(this.state.deco, { ...this.state.edit, place, rot, tint, selectedId: null, message });
  }

  /** R: 놓으려는 것 또는 고른 가구를 90도 돌린다. */
  rotate(): void {
    const { edit, deco } = this.state;
    if (!edit.on) return;
    if (edit.place) {
      if (officeFurniture(edit.place)?.upright) return;
      this.setPlace(edit.place, ((edit.rot + 1) % 4) as OfficeProp['rot'], edit.tint, edit.message);
      return;
    }
    const prop = deco.layout.props.find((item) => item.id === edit.selectedId);
    if (!prop) return;
    const turned = officeRotatedProp(this.grid, prop);
    if (!turned) { this.say('이 가구는 돌릴 수 없어요.'); return; }
    if (!officePropFits(this.grid, deco.layout.props, turned, { skipId: prop.id, standers: this.standers() })) {
      this.say('돌리면 다른 가구와 겹쳐요. 자리를 옮긴 뒤 돌려 주세요.');
      return;
    }
    this.commit(officeDecoPatchProp(deco, prop.id, { rot: turned.rot, x: turned.x, z: turned.z }), { message: `돌렸어요: ${placeName(prop.kind)}` });
  }

  /** Delete: 고른 가구를 지운다. */
  removeSelected(): void {
    const { edit, deco } = this.state, prop = deco.layout.props.find((item) => item.id === edit.selectedId);
    if (!edit.on || !prop) return;
    this.drag = null;
    this.commit(officeDecoRemove(deco, prop.id), { selectedId: null, message: `지웠어요: ${placeName(prop.kind)}. 되돌리기로 취소할 수 있어요.` });
  }

  /** 하나 더: 고른 가구와 같은 것을 놓을 준비를 한다. */
  duplicateSelected(): void {
    const { edit, deco } = this.state, prop = deco.layout.props.find((item) => item.id === edit.selectedId);
    if (!edit.on || !prop) return;
    this.drag = null;
    const rot: OfficeProp['rot'] = officeFurniture(prop.kind)?.upright ? 0 : prop.rot;
    this.setPlace(prop.kind, rot, prop.tint, `같은 것을 놓을 자리를 누르세요: ${placeName(prop.kind)}`);
  }

  /** 색 바꾸기: 놓으려는 것의 색, 또는 고른 가구의 색. */
  pickTint(hex: string): void {
    const { edit, deco } = this.state;
    if (!edit.on) return;
    if (edit.place) { this.setPlace(edit.place, edit.rot, hex, edit.message); return; }
    const prop = deco.layout.props.find((item) => item.id === edit.selectedId);
    if (!prop || (prop.tint ?? officeFurniture(prop.kind)?.colors[0]) === hex) return;
    this.commit(officeDecoPatchProp(deco, prop.id, { tint: hex }), { message: `색을 바꿨어요: ${placeName(prop.kind)}` });
  }

  /** 고른 의자를 내 자리로 정한다. */
  makeMine(): void {
    const { edit, deco } = this.state;
    if (!edit.on || !edit.selectedId) return;
    const next = officeDecoMySeat(deco, edit.selectedId);
    if (next !== deco) this.commit(next, { message: '이 의자를 내 자리로 정했어요.' });
  }

  /**
   * 방의 바닥색·벽색을 바꾼다. live 는 색 고르기 창에서 끄는 동안: 바로 보여 주되 되돌리기에는 처음 한 번만 남기고
   * 저장은 끝났을 때(live 가 아닌 호출 또는 endLiveColor) 한 번 한다.
   */
  setRoomColor(roomIndex: number, part: 'floor' | 'wall', hex: string, live = false): void {
    if (!this.state.edit.on) return;
    const before = this.state.deco, next = officeDecoRoomColor(before, roomIndex, part, hex), changed = next !== before;
    if (live) {
      if (!changed) return;
      if (!this.liveColor) { this.history = officeHistoryPush(this.history, before); this.liveColor = true; }
      this.put(next, this.state.edit);
      return;
    }
    if (this.liveColor) {
      // 색 고르기 창이 닫혔다: 끄는 동안 보여 준 마지막 색 그대로면 저장만 한다(되돌리기에는 이미 한 단계로 남아 있다).
      this.liveColor = false;
      if (!changed) { this.onCommit?.(this.state.deco); return; }
    }
    // 다른 색이면(견본을 눌렀거나, 창을 연 채 다른 칸을 바꿨거나) 따로 한 단계다.
    if (changed) this.commit(next, {});
  }

  /** 색 고르기 창이 닫혔다: 끄는 동안 바뀐 색을 저장한다. */
  endLiveColor(): void {
    if (!this.liveColor) return;
    this.liveColor = false;
    this.onCommit?.(this.state.deco);
  }

  undo(): void {
    if (!this.state.edit.on) return;
    this.endLiveColor();
    const back = officeHistoryUndo(this.history, this.state.deco);
    if (!back) return;
    this.history = back.history; this.drag = null;
    this.put(back.state, { ...this.state.edit, selectedId: null, message: '한 단계 되돌렸어요.' });
    this.onCommit?.(back.state);
  }

  redo(): void {
    if (!this.state.edit.on) return;
    this.endLiveColor();
    const again = officeHistoryRedo(this.history, this.state.deco);
    if (!again) return;
    this.history = again.history; this.drag = null;
    this.put(again.state, { ...this.state.edit, selectedId: null, message: '다시 적용했어요.' });
    this.onCommit?.(again.state);
  }

  /** 처음 배치로: 코드에 든 처음 배치와 처음 색으로 돌린다(되돌릴 수 있다). */
  reset(): void {
    if (!this.state.edit.on) return;
    this.drag = null;
    this.commit(officeDefaultDeco(), { selectedId: null, message: '처음 배치와 처음 색으로 돌렸어요. 되돌리기로 취소할 수 있어요.' });
  }

  /** Esc: 놓던 것을 그만두거나, 고른 것을 놓는다. 한 일이 있으면 true. */
  cancel(): boolean {
    const { edit } = this.state;
    if (!edit.on) return false;
    if (edit.place) { this.drag = null; this.setPlace('', 0, undefined, ''); return true; }
    if (edit.selectedId || this.drag) { this.drag = null; this.put(this.state.deco, { ...edit, selectedId: null }); return true; }
    return false;
  }

  /** 읽어 온 배치로 통째로 바꾼다. 되돌리기 기록은 비운다. 저장하지 않는다. */
  replace(deco: OfficeDeco): void {
    this.history = emptyOfficeHistory(); this.drag = null; this.liveColor = false;
    this.put(deco, { ...this.state.edit, selectedId: null });
  }

  // ─── 마우스 (바닥의 자리로 받는다) ───

  /** 바닥을 눌렀다. 가구를 끌기 시작했으면 true(무대가 포인터를 붙잡는다). */
  pointerDown(point: OfficeFloorPoint): boolean {
    const { edit, deco } = this.state;
    if (!edit.on) return false;
    this.hover = point;
    if (edit.place) {
      const placement = this.getPlacement();
      if (!placement) return false;
      if (!placement.ok) { this.say('여기에는 놓을 수 없어요. 방 밖이거나, 다른 가구나 서 있는 사람과 겹쳐요.'); return false; }
      // 저장 파일이 받는 개수를 넘기지 않는다(넘으면 그 뒤로 아무것도 저장되지 않는다).
      if (deco.layout.props.length + placement.parts.length > OFFICE_MAX_PROPS) { this.say(`가구는 ${OFFICE_MAX_PROPS}개까지 놓을 수 있어요.`); return false; }
      this.commit(officeDecoAdd(deco, placement.parts).deco, { message: `놓았어요: ${placeName(edit.place)}. 계속 놓거나 Esc로 그만둡니다.` });
      return false;
    }
    const hit = officePickProp(deco.layout.props, point.x, point.z);
    if (!hit) {
      if (edit.selectedId) this.put(deco, { ...edit, selectedId: null }); else this.emitWatch();
      return false;
    }
    this.drag = { id: hit.id, offsetX: point.x - hit.x, offsetZ: point.z - hit.z, fromX: hit.x, fromZ: hit.z, x: hit.x, z: hit.z, ok: true };
    if (edit.selectedId !== hit.id) this.put(deco, { ...edit, selectedId: hit.id }); else this.emitWatch();
    return true;
  }

  /** 마우스가 바닥의 이 자리를 가리킨다. 바닥 밖이면 null. */
  pointerMove(point: OfficeFloorPoint | null): void {
    if (!this.state.edit.on) return;
    const before = this.visualKey();
    this.hover = point;
    const drag = this.drag;
    if (drag && point) {
      const prop = this.state.deco.layout.props.find((item) => item.id === drag.id);
      const spot = prop ? officeDragSpot(this.grid, prop, point.x - drag.offsetX, point.z - drag.offsetZ) : null;
      if (prop && spot && (spot.x !== drag.x || spot.z !== drag.z)) {
        drag.x = spot.x; drag.z = spot.z;
        drag.ok = officePropFits(this.grid, this.state.deco.layout.props, { ...prop, x: spot.x, z: spot.z }, { skipId: prop.id, standers: this.standers() });
      }
    }
    if (this.visualKey() !== before) this.emitWatch();
  }

  /** 마우스를 뗐다: 끌던 가구를 그 자리에 놓거나, 놓을 수 없으면 원래 자리로 돌린다. */
  pointerUp(): void {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    const { deco, edit } = this.state, prop = deco.layout.props.find((item) => item.id === drag.id);
    if (!prop || (drag.x === drag.fromX && drag.z === drag.fromZ)) { this.emitWatch(); return; }
    if (!officePropFits(this.grid, deco.layout.props, { ...prop, x: drag.x, z: drag.z }, { skipId: prop.id, standers: this.standers() })) {
      this.put(deco, { ...edit, message: '놓을 수 없는 자리라 원래 자리로 돌렸어요.' });
      return;
    }
    this.commit(officeDecoPatchProp(deco, prop.id, { x: drag.x, z: drag.z }), { message: `옮겼어요: ${placeName(prop.kind)}` });
  }

  /** 끌기가 중간에 끊겼다(창이 바뀌었거나 입력이 취소됨): 옮기지 않고 원래 자리에 둔다. */
  pointerCancel(): void {
    if (!this.drag) return;
    this.drag = null;
    this.emitWatch();
  }

  /** 지금 끄는 중인 가구와 끌려간 자리. */
  getDrag(): { id: string; x: number; z: number } | null {
    return this.drag ? { id: this.drag.id, x: this.drag.x, z: this.drag.z } : null;
  }

  // ─── 안쪽 ───

  /** 화면에 보이는 '놓일 자리'가 달라졌는지 가리는 이름표. */
  private visualKey(): string {
    const drag = this.drag;
    if (drag) return `d:${drag.x}:${drag.z}:${drag.ok}`;
    const placement = this.getPlacement();
    return placement ? `p:${placement.origin.x}:${placement.origin.z}:${placement.ok}` : '';
  }

  private say(message: string): void {
    this.put(this.state.deco, { ...this.state.edit, message });
  }

  /** 배치를 바꾸는 편집 한 번: 앞의 값을 되돌리기에 남기고, 바꾸고, 저장을 알린다. */
  private commit(next: OfficeDeco, edit: Partial<OfficeEditState>): void {
    this.endLiveColor();
    const before = this.state.deco;
    // 달라진 것이 없으면(이미 처음 배치인데 '처음 배치로') 되돌리기에 남기지 않고 저장도 하지 않는다.
    if (next.layout === before.layout && next.mySeat === before.mySeat) { this.put(before, { ...this.state.edit, ...edit }); return; }
    this.history = officeHistoryPush(this.history, before);
    this.put(next, { ...this.state.edit, ...edit });
    this.onCommit?.(next);
  }

  private put(deco: OfficeDeco, edit: OfficeEditState): void {
    if (deco.layout !== this.state.deco.layout) this.grid = OfficeDecoStore.gridOf(deco);
    this.state = { deco, edit, canUndo: this.history.past.length > 0, canRedo: this.history.future.length > 0 };
    for (const listener of [...this.listeners]) listener();
    this.emitWatch();
  }

  private emitWatch(): void {
    for (const watcher of [...this.watchers]) watcher();
  }
}
