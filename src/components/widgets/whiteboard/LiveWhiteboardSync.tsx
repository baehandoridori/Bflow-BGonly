import { useCallback, useEffect, useRef, useState } from 'react';
import { LiveObject } from '@liveblocks/client';
import type { LiveList } from '@liveblocks/client';
import { useMutation, useRoom, useStorage, useUpdateMyPresence } from '@liveblocks/react';
import type { WhiteboardEngine } from './useWhiteboardEngine';
import type { LbStroke } from '@/liveblocks.config';
import {
  planWhiteboardLayerPush, planWhiteboardStrokePush, startWhiteboardCopyGate, stepWhiteboardCopyGate, thinWhiteboardPoints, whiteboardCopyPicture,
} from '@/shared/whiteboardLive';
import type { WhiteboardCopyEvent, WhiteboardCopyGate, WhiteboardLayerShape } from '@/shared/whiteboardLive';
import type { WhiteboardStroke, StrokePoint, WhiteboardLayer } from '@/types/whiteboard';

// ─── 변환 유틸 ──────────────────────────────────────────────

/** 방에 쌓는 모양으로. 점은 여기서만 줄인다(shared/whiteboardLive.ts 의 thinWhiteboardPoints) — 그리는 동안과 개인 보드·파일은 그대로다. */
function strokeToLb(s: WhiteboardStroke): LbStroke {
  const points: number[] = [];
  for (const p of thinWhiteboardPoints(s.points)) points.push(p.x, p.y);
  return {
    id: s.id, points, color: s.color, width: s.width,
    layerId: s.layerId, tool: s.tool,
    userId: s.userId, userName: s.userName, timestamp: s.timestamp,
  };
}

/** 방의 순서 목록을 target 과 같게 만든다 — 다른 자리만 옮기거나 끼우거나 뺀다(통째로 지우고 다시 쓰지 않는다). */
function writeLayerOrder(list: LiveList<string>, target: readonly string[]): void {
  for (let i = 0; i < target.length; i++) {
    if (list.get(i) === target[i]) continue;
    let from = -1;
    for (let j = i + 1; j < list.length; j++) if (list.get(j) === target[i]) { from = j; break; }
    if (from >= 0) list.move(from, i);
    else list.insert(target[i], i);
  }
  while (list.length > target.length) list.delete(list.length - 1);
}

function idsOf(strokes: readonly WhiteboardStroke[]): Set<string> {
  const ids = new Set<string>();
  for (const s of strokes) ids.add(s.id);
  return ids;
}

function layersOf(layers: readonly WhiteboardLayer[]): Map<string, WhiteboardLayer> {
  const map = new Map<string, WhiteboardLayer>();
  for (const l of layers) if (!map.has(l.id)) map.set(l.id, l);
  return map;
}

// ─── Props ──────────────────────────────────────────────────

/** 방에서 읽은 그림. */
export interface LiveWhiteboardPicture {
  strokes: WhiteboardStroke[];
  layers: WhiteboardLayer[];
}

interface LiveWhiteboardSyncProps {
  engine: WhiteboardEngine;
  userId: string;
  userName: string;
  /**
   * 지금 사본으로 써도 되는 방의 그림을 알린다: 방에 붙어 있고, 이번에 붙은 뒤로 방의 그림을 받은 동안에만 그림이고 그 밖에는 null 이다
   * (붙기 전 · 끊김 · 다시 붙는 중 · 다시 붙었지만 아직 못 받음 · 거절당함 · 방을 떠남 — 규칙은 shared/whiteboardLive.ts 의 사본 문).
   * 닫을 때 공유 폴더에 남기는 사본은 이것으로 쓴다(그림판이 아니라 — 방의 그림이 오기 전의 그림판에는 개인 탭의 그림이 올라와 있다).
   */
  onRoomPicture?: (picture: LiveWhiteboardPicture | null) => void;
}

/**
 * Liveblocks Storage ↔ useWhiteboardEngine 양방향 동기화 브릿지.
 *
 * 핵심 설계:
 * - useStorage 셀렉터는 반드시 **원시 문자열**만 반환 (새 객체/배열 생성 금지 → 무한 리렌더 방지)
 * - 실제 데이터 읽기는 useMutation 내에서 동기적으로 수행 (storage 직접 접근)
 * - 방 → 그림판: 방이 바뀌면 통째로 읽어 그림판에 올린다. 올릴 때마다 번호(applied)를 하나 올린다.
 * - 그림판 → 방: '내가 한 일'만 보낸다 = 바탕과 지금 그림판의 차이(shared/whiteboardLive.ts).
 *   바탕은, 이번에 그려진 그림판에 방의 새 그림이 들어 있으면(applied 가 올랐으면) 그 그림이고, 아니면 지난번에 본 그림판이다.
 *   방의 그림을 올리는 것과 번호를 올리는 것은 같은 자리에서 함께 부르므로 React 가 늘 한 번에 그린다 —
 *   내 붓질이 방의 그림보다 먼저 그려지는 순간에도 '방의 그림이 아직 안 올라왔다'는 것을 번호로 안다.
 */
export function LiveWhiteboardSync({ engine, userId, userName, onRoomPicture }: LiveWhiteboardSyncProps) {
  const engineRef = useRef(engine);
  engineRef.current = engine;
  const onRoomPictureRef = useRef(onRoomPicture);
  onRoomPictureRef.current = onRoomPicture;

  const room = useRoom();
  const updateMyPresence = useUpdateMyPresence();

  /** 그림판에 올라온 방의 그림의 번호(0 = 아직 한 번도 올라오지 않았다 — 그때는 아무것도 보내지 않는다). */
  const [applied, setApplied] = useState(0);
  /** 방에서 읽었으나 그림판에 올라온 것을 아직 확인하지 못한 그림들(번호 → 그림). */
  const readsRef = useRef(new Map<number, LiveWhiteboardPicture>());
  const readCountRef = useRef(0);
  /** 지난번에 본 그림판과 그때의 번호. */
  const seenRef = useRef<{ applied: number; strokes: Set<string>; layers: Map<string, WhiteboardLayer> }>({ applied: 0, strokes: new Set(), layers: new Map() });
  /** 사본으로 써도 되는 방의 그림을 가리는 문(shared/whiteboardLive.ts). 내주는 그림이 달라질 때만 알린다. */
  const copyGateRef = useRef<WhiteboardCopyGate<LiveWhiteboardPicture>>(startWhiteboardCopyGate());
  const tellCopy = useCallback((event: WhiteboardCopyEvent<LiveWhiteboardPicture>) => {
    const held = whiteboardCopyPicture(copyGateRef.current);
    copyGateRef.current = stepWhiteboardCopyGate(copyGateRef.current, event);
    const now = whiteboardCopyPicture(copyGateRef.current);
    if (now !== held) onRoomPictureRef.current?.(now);
  }, []);

  // 개발 실행: 실제로 붙은 방의 이름을 한 번 적는다(팀의 진짜 방이 아닌지 눈으로 확인할 수 있게).
  useEffect(() => {
    if (import.meta.env.DEV) console.info('[whiteboard] room', room.id);
  }, [room]);

  // ── Presence ──
  useEffect(() => {
    updateMyPresence({
      activeTool: engine.state.tool,
      activeColor: engine.state.color,
      userName,
    });
  }, [engine.state.tool, engine.state.color, userName, updateMyPresence]);

  // ── 안정적 키 셀렉터 (원시 문자열만 반환!) ──
  // useStorage가 Object.is로 비교하므로, 같은 문자열이면 리렌더 안 됨

  const remoteStrokeKey = useStorage((root) => {
    const ids: string[] = [];
    root.strokes.forEach((_val, key) => ids.push(key));
    return ids.sort().join(',');
  });

  const remoteLayerKey = useStorage((root) => {
    const parts: string[] = [];
    root.layers.forEach((l, key) => parts.push(`${key}:${l.name}:${l.visible}:${l.order}`));
    const order = Array.from(root.layerOrder).join(',');
    return parts.sort().join('|') + ';' + order;
  });

  // ── 동기적 Storage 읽기 (useMutation으로 storage 직접 접근) ──

  const readRemoteData = useMutation(({ storage }): LiveWhiteboardPicture => {
    const strokes: WhiteboardStroke[] = [];
    storage.get('strokes').forEach((s) => {
      const flat = s.get('points');
      const points: StrokePoint[] = [];
      for (let i = 0; i < flat.length; i += 2) {
        points.push({ x: flat[i], y: flat[i + 1] });
      }
      strokes.push({
        id: s.get('id'), points, color: s.get('color'), width: s.get('width'),
        layerId: s.get('layerId'), tool: s.get('tool'),
        userId: s.get('userId'), userName: s.get('userName'), timestamp: s.get('timestamp'),
      });
    });

    const orderList = Array.from(storage.get('layerOrder')) as string[];
    const orderMap = new Map(orderList.map((id, idx) => [id, idx]));
    const layers: WhiteboardLayer[] = [];
    storage.get('layers').forEach((l) => {
      layers.push({
        id: l.get('id'), name: l.get('name'),
        visible: l.get('visible'), order: l.get('order'),
      });
    });
    layers.sort((a, b) => (orderMap.get(a.id) ?? a.order) - (orderMap.get(b.id) ?? b.order));

    return { strokes, layers };
  }, []);

  // ── Liveblocks → 엔진: 원격 키가 변경될 때만 데이터 읽고 적용 ──

  useEffect(() => {
    if (remoteStrokeKey === null || remoteLayerKey === null) return;

    const data = readRemoteData();
    const count = ++readCountRef.current;
    readsRef.current.set(count, data);

    // 그림판에 올리는 것과 번호를 올리는 것을 함께 부른다(React 가 한 번에 그린다 — 위의 설명).
    engineRef.current.setStrokes(data.strokes);
    if (data.layers.length > 0) engineRef.current.setLayers(data.layers);
    setApplied(count);

    tellCopy({ type: 'read', picture: data });
  }, [remoteStrokeKey, remoteLayerKey, readRemoteData, tellCopy]);

  // ── 사본으로 써도 되는 방의 그림: 방에 붙어 있고, 이번에 붙은 뒤로 방의 그림을 받은 동안에만 ──
  // SDK 는 처음 붙었을 때와 다시 붙을 때마다 방의 그림을 통째로 다시 받고 storageDidLoad 로 알린다(끊긴 사이 방이 그대로였어도 알린다).
  // 그 자리에서 바로 방을 읽는다 — 방이 바뀌었더라도 위의 읽기가 다시 돌기 전에 닫는 창이 끊기기 전의 그림을 쓰지 않게.
  // 여기서 방으로 보내는 것은 없다(읽기만 한다). SDK 가 알리는 도중에 불리므로 오류를 밖으로 내지 않는다.
  useEffect(() => {
    const quietly = (event: () => WhiteboardCopyEvent<LiveWhiteboardPicture>) => {
      try { tellCopy(event()); } catch { /* 문은 닫힌 채로 둔다 — 다음에 방의 그림을 받을 때 다시 연다 */ }
    };
    quietly(() => ({ type: 'status', status: room.getStatus() }));
    const offStatus = room.events.status.subscribe((status) => quietly(() => ({ type: 'status', status })));
    const offReceived = room.events.storageDidLoad.subscribe(() => quietly(() => ({ type: 'received', picture: readRemoteData() })));
    return () => {
      offStatus();
      offReceived();
      // 방을 떠나면 그 방의 그림을 거둔다.
      copyGateRef.current = startWhiteboardCopyGate();
      onRoomPictureRef.current?.(null);
    };
  }, [room, readRemoteData, tellCopy]);

  // ── 엔진 → Liveblocks: 내가 한 일(바탕과 지금의 차이)만 보낸다 ──

  const pushToLb = useMutation((
    { storage },
    baseStrokes: ReadonlySet<string>, strokes: readonly WhiteboardStroke[],
    baseLayers: ReadonlyMap<string, WhiteboardLayer>, layers: readonly WhiteboardLayer[],
  ) => {
    const strokeMap = storage.get('strokes');
    const layerMap = storage.get('layers');

    const layerPlan = (() => {
      const roomLayers = new Map<string, WhiteboardLayerShape>();
      layerMap.forEach((l, key) => roomLayers.set(key, { id: key, name: l.get('name'), visible: l.get('visible'), order: l.get('order') }));
      return planWhiteboardLayerPush({ base: baseLayers, current: layers, room: roomLayers, roomOrder: storage.get('layerOrder').toArray() });
    })();
    for (const id of layerPlan.remove) {
      layerMap.delete(id);
      // 지운 레이어의 획도 함께 지운다.
      const toDelete: string[] = [];
      strokeMap.forEach((s, key) => { if (s.get('layerId') === id) toDelete.push(key); });
      for (const key of toDelete) strokeMap.delete(key);
    }
    for (const l of layerPlan.add) layerMap.set(l.id, new LiveObject({ id: l.id, name: l.name, visible: l.visible, order: l.order }));
    for (const patch of layerPlan.update) {
      const existing = layerMap.get(patch.id);
      if (!existing) continue;
      if (patch.name !== undefined) existing.set('name', patch.name);
      if (patch.visible !== undefined) existing.set('visible', patch.visible);
      if (patch.order !== undefined) existing.set('order', patch.order);
    }
    if (layerPlan.order) writeLayerOrder(storage.get('layerOrder'), layerPlan.order);

    const strokePlan = planWhiteboardStrokePush({ base: baseStrokes, current: strokes, inRoom: (id) => strokeMap.has(id) });
    for (const id of strokePlan.remove) strokeMap.delete(id);
    for (const s of strokePlan.add) {
      const sent = strokeToLb(s);
      strokeMap.set(s.id, new LiveObject(sent));
      // 개발 실행: 점을 얼마나 줄였는지 적고, 앱 엔진에서 전과 후를 겹쳐 그려 볼 수 있게 줄이기 전의 점을 몇 개 남겨 둔다.
      if (import.meta.env.DEV) {
        const kept = ((window as unknown as { __bflowWhiteboardSent?: unknown[] }).__bflowWhiteboardSent ??= []);
        kept.push({ raw: s.points, sent: sent.points, width: s.width });
        if (kept.length > 40) kept.shift();
        console.info('[whiteboard] sent', JSON.stringify({ rawPoints: s.points.length, sentPoints: sent.points.length / 2, rawBytes: JSON.stringify(s.points.flatMap((p) => [p.x, p.y])).length, sentBytes: JSON.stringify(sent.points).length }));
      }
    }
  }, []);

  const { strokes, layers } = engine.state;
  useEffect(() => {
    const seen = seenRef.current;
    // 이번에 그려진 그림판에 방의 새 그림이 들어 있으면 그 그림이 바탕이다. 아니면 지난번에 본 그림판이 바탕이다.
    const read = applied !== seen.applied ? readsRef.current.get(applied) : undefined;
    for (const count of [...readsRef.current.keys()]) if (count <= applied) readsRef.current.delete(count);
    const baseStrokes = read ? idsOf(read.strokes) : seen.strokes;
    // 방에 레이어가 하나도 없으면 그림판의 레이어를 그대로 두므로(위), 그때의 바탕은 지난번 그림판이다.
    const baseLayers = read && read.layers.length > 0 ? layersOf(read.layers) : seen.layers;
    seenRef.current = { applied, strokes: idsOf(strokes), layers: layersOf(layers) };

    // 방의 그림이 그림판에 한 번도 올라오지 않았으면 아무것도 보내지 않는다(그때의 그림판은 개인 탭의 그림이다).
    if (applied === 0) return;
    pushToLb(baseStrokes, strokes, baseLayers, layers);
  }, [strokes, layers, applied, pushToLb]);

  return null;
}
