/**
 * 벽의 화이트보드를 열었을 때의 패널.
 *
 * 그림의 자료와 같이 그리기는 기존 공유 화이트보드의 것을 그대로 쓴다(useWhiteboardEngine 의 획 · 레이어, LiveWhiteboardSync,
 * CursorsOverlay) — 팀 대시보드의 화이트보드 위젯과 같은 그림이기 때문이다. 그리는 화면은 사무실의 것이다:
 * 흰 종이 한 장을 화면에 맞춰 보여 주는 그림판(OfficeWhiteboardCanvas)과 그 위의 얇은 도구 막대(OfficeWhiteboardBar).
 * 규칙(종이와 잉크 · 도형 · 고르기 · 되돌리기 · 단축키)은 domain/officeWhiteboard.ts 에 있다.
 *
 * 세 가지로 열린다(정하는 곳은 shared/officeBoards.ts 의 officeWhiteboardMode 하나 — 여기는 받은 대로 연다):
 *  - live: 같이 그리기 열쇠가 있는 실행의 모든 보드(v1.164.0 부터 — 그 전에는 1번만). 보드마다 제 방(officeWhiteboardRoomId)에서 같이 그린다.
 *    1번은 기존 공유 화이트보드와 같은 방이다. 닫을 때 방의 그림을 그 보드의 파일에 남긴다
 *    (벽의 판과 — 1번은 대시보드 위젯의 미리보기도 — 그 파일을 읽는다. 기존 화이트보드가 닫힐 때 하는 일과 같다).
 *    방에 붙어 방의 그림을 받은 상태에서만 남긴다(shared/whiteboardLive.ts 의 사본 문과 canSaveWhiteboardCopy — 끊겼다가 다시 받기 전에는 남기지 않는다).
 *    2번부터는 방에 붙기 전에 그 보드의 파일을 읽어 방의 처음 저장소로 준다(whiteboardRoomSeed) — v1.163.0 까지 파일에만 그려 둔 그림으로
 *    방이 시작하게. SDK 는 그것을 방이 처음 만들어질 때만 쓰고, 방에 이미 그림이 있으면 덮지 않는다. 파일을 읽지 못하면(공유 드라이브가
 *    안 붙음 · 깨진 파일) 방에 붙지 않는다 — 빈 방으로 만들어 그 그림을 잃지 않게. 1번은 읽지 않는다(방이 오래전부터 있다).
 *  - view: 같이 그리는 보드인데 이 실행에 같이 그리기 열쇠가 없다. 파일의 그림을 보기만 한다(기존 화이트보드도 그때는 공유 탭을 열지 않는다).
 *    거기서 파일에 쓰면 팀이 같이 그린 그림의 미리보기를 혼자 그린 것으로 덮게 된다.
 *  - file: 미리보기 실행의 모든 보드. 같이 그리기 없이 저장만 한다: 열 때 파일을 읽고, 그리면 잠시 뒤와 닫을 때 쓴다.
 *    잠시를 기다리는 동안 앱이 꺼지거나(지금 업데이트 포함) 패널 밖을 누르면(로그아웃하러 갈 때) 기다리지 않고 바로 쓴다.
 *    두 사람이 같은 보드를 동시에 그리면 나중에 저장한 쪽이 남는다.
 * 한 번에 한 보드의 방에만 붙는다: 사무실은 패널을 하나만 열고(보드마다 key 가 달라 새로 올라온다), 패널을 닫으면 방을 떠난다.
 *
 * 보내는 양: 획은 손을 뗄 때 한 번, 다듬은 점으로 내놓는다(그리는 동안에는 아무것도 저장하지 않는다 — 기존과 같다).
 * 지우개는 자국을 더하는 대신 닿은 획을 잘라 바꾼다 — 다 지운 획은 보드에서 빠진다.
 * 되돌리기는 이 패널을 연 동안 내가 한 일을 거꾸로 한다(그리기 · 지우기 · 옮기기 · 모두 지우기).
 *
 * '사진 찍기'는 지금 모습을 PNG 로 복사하거나 내 PC 에 저장하고, '보관함에 저장'은 그 순간을 공유 폴더의 보관함에 남긴다.
 * 보관함은 최근 것부터 목록으로 보여 준다(지우는 기능은 없다).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { LiveList, LiveMap, LiveObject } from '@liveblocks/client';
import { ClientSideSuspense, LiveblocksProvider, RoomProvider, useErrorListener, useOthers, useStatus, useUpdateMyPresence } from '@liveblocks/react';
import { CursorsOverlay, useCursorUpdater } from '@/components/widgets/whiteboard/CursorsOverlay';
import { LiveWhiteboardSync } from '@/components/widgets/whiteboard/LiveWhiteboardSync';
import type { LiveWhiteboardPicture } from '@/components/widgets/whiteboard/LiveWhiteboardSync';
import { liveWhiteboardKeepAliveMs, liveWhiteboardRoomId, whiteboardLiveRun } from '@/components/widgets/whiteboard/liveRun';
import { useWhiteboardEngine } from '@/components/widgets/whiteboard/useWhiteboardEngine';
import type { WhiteboardEngine } from '@/components/widgets/whiteboard/useWhiteboardEngine';
import { LIVEBLOCKS_PUBLIC_KEY } from '@/liveblocks.config';
import type { LbLayer, LbStroke } from '@/liveblocks.config';
import { createDefaultWhiteboardData } from '@/services/whiteboardService';
import { officeBoardTitle, officeSnapshotFileName, officeWhiteboardDataProblem, officeWhiteboardRoomId } from '@/shared/officeBoards';
import type { OfficeSnapshotInfo, OfficeWhiteboardMode } from '@/shared/officeBoards';
import { canSaveWhiteboardCopy, whiteboardRefusalText, whiteboardRoomSeed } from '@/shared/whiteboardLive';
import type { WhiteboardData, WhiteboardStroke } from '@/types/whiteboard';
import { createUuid } from '@/utils/createUuid';
import { OFFICE_BOARD_TIME_EVERY_MS, noteOfficeBoardTime } from '../domain/officeBoardTime';
import { isOfficeTextEntry } from '../domain/officeInput';
import {
  EMPTY_OFFICE_WB_HISTORY, OFFICE_LEGACY_PEN, OFFICE_WB_PAGE, officeDefaultPen, officeWbApply, officeWbHistoryPush, officeWbHistoryRedo, officeWbHistorySwap,
  officeWbHistoryUndo, officeWbKey, officeWbLiftSwaps, officeWbPresent, officeWbSeats, officeWbSelectable, officeWbStepWidth,
} from '../domain/officeWhiteboard';
import type { OfficeWbHistory, OfficeWbOp, OfficeWbTool, OfficeWbView } from '../domain/officeWhiteboard';
import type { OfficeScreenRect } from '../render/OfficeStage';
import { renderOfficeWhiteboardPng } from '../render/officeBoardPaint';
import { OfficeBoardPanel } from './OfficeBoardPanel';
import { OfficeWhiteboardBar } from './OfficeWhiteboardBar';
import type { OfficeWbMenu } from './OfficeWhiteboardBar';
import { OfficeWhiteboardCanvas } from './OfficeWhiteboardCanvas';
import type { OfficeWhiteboardCanvasHandle, OfficeWhiteboardCanvasProps } from './OfficeWhiteboardCanvas';

/**
 * 그린 뒤 이만큼 쉬면 저장한다(file 방식). 닫을 때는 기다리지 않고 바로 쓴다.
 * 쓸 때마다 공유 폴더의 파일을 통째로 다시 올리므로, 획을 잇달아 긋는 동안에는 쓰지 않을 만큼 길게 잡는다.
 */
const SAVE_DELAY_MS = 2500;
/** 방금 한 일을 알리는 글이 머무는 시간. */
const SAY_MS = 5000;
const NO_SELECTION: ReadonlySet<string> = new Set();

export interface OfficeWhiteboardProps {
  /** 보드 번호(1 = 기존 공유 화이트보드). */
  number: number;
  title: string;
  mode: OfficeWhiteboardMode;
  /** 종이의 색(흰 종이가 기본, 설정에서 고른 색이 있으면 그 색). 사진에도 이 색이 깔린다. */
  bg: string;
  userId: string;
  userName: string;
  from: OfficeScreenRect | null;
  reduce: boolean;
  onClose: () => void;
  /** 이 보드의 그림을 파일에 썼다 — 벽의 판을 다시 그리라고 알린다. */
  onSaved: (number: number, data: WhiteboardData) => void;
}

type SaveState = 'loading' | 'saved' | 'saving' | 'error' | 'broken';

function dataOf(engine: WhiteboardEngine): WhiteboardData {
  const s = engine.state;
  return { version: 1, layers: s.layers, strokes: s.strokes, canvasWidth: OFFICE_WB_PAGE.w, canvasHeight: OFFICE_WB_PAGE.h, lastModified: Date.now() };
}

/** PNG 바이트를 화면에서 쓸 수 있는 주소로 바꾼다. 다 쓰면 URL.revokeObjectURL 로 치운다. */
function pngUrl(png: Uint8Array): string {
  return URL.createObjectURL(new Blob([new Uint8Array(png)], { type: 'image/png' }));
}

/** PNG 를 내 PC 에 받는다(내려받기 폴더). */
function savePngToPc(png: Uint8Array, fileName: string): void {
  const url = pngUrl(png);
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function OfficeWhiteboard({ number, title, mode, bg, userId, userName, from, reduce, onClose, onSaved }: OfficeWhiteboardProps) {
  const bridge = window.electronAPI;
  const engine = useWhiteboardEngine();
  const engineRef = useRef(engine);
  engineRef.current = engine;
  const live = mode === 'live';
  // 같이 그리는 보드인데 열쇠가 없는 실행: 파일의 그림을 보여 주기만 한다(쓰지 않는다).
  const viewOnly = mode === 'view';
  // 같이 그리는 2번부터의 보드: 방에 붙기 전에 그 보드의 파일을 읽어 방의 처음 저장소로 준다(1번은 읽지 않는다).
  const seeded = live && number > 1;
  /** 방이 처음 만들어질 때 쓸 그 보드의 파일 그림(seeded 일 때만 — 읽기 전과 읽지 못한 동안은 null 이고 방에 붙지 않는다). */
  const [seed, setSeed] = useState<WhiteboardData | null>(null);
  const joining = seeded && seed === null;
  const [save, setSave] = useState<SaveState>(live && !seeded ? 'saved' : 'loading');
  const saveRef = useRef(save);
  saveRef.current = save;
  const [say, setSay] = useState('');
  const [menu, setMenu] = useState<OfficeWbMenu>(null);
  const [archive, setArchive] = useState<OfficeSnapshotInfo[] | null>(null);
  const [archiveNote, setArchiveNote] = useState('');
  const [picked, setPicked] = useState<{ info: OfficeSnapshotInfo; url: string; png: Uint8Array } | null>(null);
  const savedRef = useRef(onSaved);
  savedRef.current = onSaved;
  /** 파일에서 읽어 온 획(이 배열이 그림판에 올라온 뒤부터 '바뀌었는지'를 센다). */
  const loadedRef = useRef<unknown>(null);
  /** 마지막으로 읽거나 쓴 모습. 지금과 다르면 저장할 것이 있다. */
  const cleanRef = useRef<{ strokes: unknown; layers: unknown } | null>(null);
  const dirtyRef = useRef(false);
  /**
   * live 방식: 지금 사본으로 써도 되는 방의 그림. 방에 붙어 있고 이번에 붙은 뒤로 방의 그림을 받은 동안에만 있다
   * (끊기면 다리가 null 로 거둔다 — 숨었다 돌아온 창이 다시 받기 전에 닫혀도 숨기 전의 그림을 쓰지 않는다).
   */
  const roomPictureRef = useRef<LiveWhiteboardPicture | null>(null);
  const onRoomPicture = useCallback((picture: LiveWhiteboardPicture | null) => { roomPictureRef.current = picture; }, []);

  // ── file · view 방식과 같이 그리는 2번부터의 보드: 열 때 읽는다. 읽지 못하거나 깨진 파일이면 그리지 못하게 막는다(빈 보드로 덮어쓰지 않게 —
  //    같이 그리는 보드는 빈 방으로 만들지 않게). ──
  useEffect(() => {
    if (live && !seeded) return undefined;
    let alive = true;
    bridge.officeBoardRead(number).then((raw) => {
      if (!alive) return;
      const data = raw === null ? createDefaultWhiteboardData() : officeWhiteboardDataProblem(raw) === null ? raw as WhiteboardData : null;
      if (!data) { setSave('broken'); return; }
      // 같이 그리는 보드: 그림판에는 올리지 않는다(방의 그림이 올라온다) — 방의 처음 저장소로만 쓴다.
      if (live) { setSeed(data); setSave('saved'); return; }
      loadedRef.current = data.strokes;
      engineRef.current.loadData(data);
      setSave('saved');
    }, () => { if (alive) setSave('broken'); });
    return () => { alive = false; };
  }, [bridge, live, seeded, number]);

  /** 같이 그리는 방의 처음 저장소. SDK 는 방에 그 칸이 없을 때(방이 처음 만들어질 때)만 쓴다 — 1번은 기존 화이트보드의 방과 같은 빈 판이다. */
  const roomStart = useMemo(() => {
    if (!live) return null;
    const start = whiteboardRoomSeed(seed);
    return {
      strokes: new LiveMap(start.strokes.map((stroke) => [stroke.id, new LiveObject<LbStroke>(stroke)] as const)),
      layers: new LiveMap(start.layers.map((layer) => [layer.id, new LiveObject<LbLayer>(layer)] as const)),
      layerOrder: new LiveList(start.layerOrder),
      canvasWidth: 1920,
      canvasHeight: 1080,
    };
  }, [live, seed]);

  /** 지금 모습을 이 보드의 파일에 쓴다. */
  const write = useCallback((): Promise<void> => {
    const data = dataOf(engineRef.current);
    cleanRef.current = { strokes: data.strokes, layers: data.layers };
    dirtyRef.current = false;
    return bridge.officeBoardWrite(number, data).then(() => { savedRef.current(number, data); }, (error) => {
      // 쓰지 못했다: 다음에 바꿀 때나 닫을 때 다시 쓴다.
      dirtyRef.current = true; cleanRef.current = { strokes: null, layers: null };
      throw error;
    });
  }, [bridge, number]);
  /** file 방식: 아직 쓰지 않은 것이 있으면 지금 쓴다(없으면 아무 일도 하지 않는다). 그린 뒤 잠시 뒤 · 앱 종료 전 · 패널 밖을 누를 때 부른다. */
  const flush = useCallback((): Promise<void> => {
    if (live || !dirtyRef.current || saveRef.current === 'loading' || saveRef.current === 'broken') return Promise.resolve();
    return write().then(() => setSave('saved'), () => setSave('error'));
  }, [live, write]);

  // ── file 방식: 그리면 잠시 뒤에 저장한다. ──
  const loaded = !live && save !== 'loading' && save !== 'broken';
  const ready = loaded && !viewOnly;
  const { strokes, layers } = engine.state;
  useEffect(() => {
    if (!ready) return undefined;
    if (!cleanRef.current) {
      // 읽어 온 획이 그림판에 올라온 순간을 기준으로 삼는다(그 전의 빈 판을 '바뀐 것'으로 세지 않는다).
      if (strokes === loadedRef.current) cleanRef.current = { strokes, layers };
      return undefined;
    }
    if (cleanRef.current.strokes === strokes && cleanRef.current.layers === layers) return undefined;
    dirtyRef.current = true;
    setSave('saving');
    const timer = window.setTimeout(() => { void flush(); }, SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [strokes, layers, ready, flush]);

  // ── file 방식: 2.5초를 기다리는 동안 앱이 꺼지거나 로그아웃하면 방금 그린 것이 파일에 가지 못한다 — 그 전에 쓴다. ──
  // 앱 종료(트레이 '종료' · '지금 업데이트'): 메인이 종료를 잠시(최대 3초) 미루고 화면들이 저장을 마치기를 기다려 주는 길에 건다.
  // 로그아웃: 패널은 로그아웃이 끝난 뒤에 닫히는데, 그때는 메인의 로그인 세션이 이미 끝나 닫힐 때의 쓰기를 받아 주지 않는다.
  // 그래서 패널 밖을 누르는 순간 쓴다 — 사용자 메뉴는 패널 밖에 있고(키보드의 Tab 은 패널 안에서만 돈다), 이 쓰기는 로그아웃보다
  // 먼저 메인에 닿는다(메인은 받을 때 세션을 확인하고, 받은 쓰기는 끝까지 쓴다).
  useEffect(() => {
    if (live) return undefined;
    const offQuit = bridge.onBeforeQuitFlush?.(() => flush());
    const onDown = (event: PointerEvent) => {
      if (!(event.target as HTMLElement | null)?.closest?.('.office-panel')) void flush();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      offQuit?.();
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [bridge, live, flush]);

  // ── 닫힐 때: 아직 쓰지 않은 것을 쓴다. live 는 방의 그림을 공유 폴더의 파일에 남긴다. ──
  // 그림판이 아니라 방에서 읽은 그림을 쓴다: 방에 붙지 못한 채(자리가 다 참 · 인터넷 끊김 · 연결 중에 닫기) 닫거나,
  // 끊겼다가 방의 그림을 다시 받기 전에 닫으면 아무것도 쓰지 않는다.
  // 화면을 치우는 단계(useLayoutEffect 의 정리)에서 돈다: 다리는 방을 떠나며 그림을 거두는데(useEffect 의 정리 — 그보다 늘 나중이다),
  // 그 전에 집어야 한다.
  useLayoutEffect(() => () => {
    if (live) {
      const room = roomPictureRef.current;
      if (room && canSaveWhiteboardCopy(room, whiteboardLiveRun())) {
        const data: WhiteboardData = { version: 1, layers: room.layers, strokes: room.strokes, canvasWidth: OFFICE_WB_PAGE.w, canvasHeight: OFFICE_WB_PAGE.h, lastModified: Date.now() };
        bridge.officeBoardWrite(number, data).then(() => { savedRef.current(number, data); }, () => undefined);
      }
      roomPictureRef.current = null;
    } else if (dirtyRef.current && saveRef.current !== 'loading' && saveRef.current !== 'broken') {
      write().catch(() => undefined);
    }
  }, [bridge, live, number, write]);

  // ── 도구: 펜과 지우개는 굵기를 따로 기억한다. 펜의 색은 기존 화이트보드의 자리(engine.state.color)에 둔다 — 같이 그리는
  //    사람에게 보이는 '지금 쓰는 색'이 거기서 나간다. ──
  const [tool, setToolState] = useState<OfficeWbTool>('pen');
  const [penWidth, setPenWidth] = useState(4);
  const [eraserWidth, setEraserWidth] = useState(28);
  const [selection, setSelection] = useState<ReadonlySet<string>>(NO_SELECTION);
  const [view, setView] = useState<OfficeWbView | null>(null);
  const canvasRef = useRef<OfficeWhiteboardCanvasHandle>(null);
  const locked = live ? joining : !ready;
  const color = engine.state.color;
  const width = tool === 'eraser' ? eraserWidth : penWidth;

  // 처음 잡히는 펜: 이 종이에서 또렷한 색(흰 종이에서는 기존 기본 펜 값 그대로 — 어두운 잉크로 보인다).
  useEffect(() => {
    const pen = officeDefaultPen(bg);
    if (pen !== OFFICE_LEGACY_PEN) engineRef.current.setColor(pen);
    // 열 때 한 번만 정한다(그 뒤에는 고른 색을 지킨다).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setTool = useCallback((next: OfficeWbTool) => {
    canvasRef.current?.cancel();
    setToolState(next);
    // 같이 그리는 사람에게 보내는 '지금 쓰는 도구'는 기존의 두 가지뿐이다.
    engineRef.current.setTool(next === 'eraser' ? 'eraser' : 'brush');
    if (next !== 'select') setSelection(NO_SELECTION);
  }, []);
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const setColor = useCallback((next: string) => {
    engineRef.current.setColor(next);
    // 색을 고르면 그릴 생각이다: 지우개나 고르기 중이었다면 펜으로.
    if (toolRef.current === 'eraser' || toolRef.current === 'select') setTool('pen');
  }, [setTool]);
  const setWidth = useCallback((next: number) => {
    if (tool === 'eraser') setEraserWidth(next); else setPenWidth(next);
  }, [tool]);

  // ── 한 일과 되돌리기 ──
  const historyRef = useRef<OfficeWbHistory>(EMPTY_OFFICE_WB_HISTORY);
  const [, setHistoryRev] = useState(0);
  // 파일에 쓰는 보드는 목록의 순서가 곧 겹친 순서다: 자른 토막 · 옮긴 획 · 되살린 획을 원래 획의 자리에 넣는다.
  // 같이 그리는 보드는 순서를 같이 그리기 쪽이 정한다(새로 온 획이 맨 위) — 거기서는 끝에 붙인다.
  const inPlace = !live;
  const commit = useCallback((op: OfficeWbOp, select?: string[], restore?: WhiteboardStroke[]) => {
    // 그사이 다른 사람이 지운 획은 '내가 뺀 것'에 넣지 않는다 — 넣으면 되돌릴 때 내가 지우지 않은 그림이 되살아난다.
    const now = engineRef.current.state.strokes;
    const gone = officeWbPresent(now, op.removed);
    const done: OfficeWbOp = gone === op.removed ? op : { ...op, removed: gone };
    if (done.removed.length === 0 && done.added.length === 0) return;
    // 되돌릴 때 되살릴 것은 '지금 보이는 모양'이다(옛 지우개 자국에 파인 곳은 빼고 — domain 의 officeWbLift).
    let restored = restore;
    let seats: Map<string, string> | undefined;
    if (!restored) {
      const { lifted, swaps } = officeWbLiftSwaps(now, done.removed, createUuid);
      restored = lifted;
      // 토막(새 id)으로 되살아날 획을 앞선 기록이 옛 id 로 기억하고 있으면, 그 자리도 토막들로 바꿔 적는다.
      historyRef.current = officeWbHistorySwap(historyRef.current, swaps);
      // 되살릴 때 돌아갈 자리(그 획 바로 뒤에 남는 획, 없으면 '끝')를 적어 둔다 — 통째로 지운 것은 순서 그대로 되살리므로 적지 않는다.
      if (inPlace) seats = officeWbSeats(now, done.removed, swaps);
    }
    const back: OfficeWbOp = seats && seats.size > 0 ? { removed: done.added, added: restored, before: seats } : { removed: done.added, added: restored };
    engineRef.current.mutateStrokes((list) => officeWbApply(list, done, inPlace));
    historyRef.current = officeWbHistoryPush(historyRef.current, done, back);
    if (select) setSelection(new Set(select));
    setHistoryRev((n) => n + 1);
  }, [inPlace]);
  const stepHistory = useCallback((back: boolean) => {
    canvasRef.current?.cancel();
    const { history, apply } = back ? officeWbHistoryUndo(historyRef.current) : officeWbHistoryRedo(historyRef.current);
    if (!apply) return;
    historyRef.current = history;
    engineRef.current.mutateStrokes((list) => officeWbApply(list, apply, inPlace));
    setSelection(NO_SELECTION);
    setHistoryRev((n) => n + 1);
  }, [inPlace]);
  const undo = useCallback(() => stepHistory(true), [stepHistory]);
  // 레이어를 지우면 그 레이어의 획도 함께 사라진다(기존 화이트보드와 같다 — 되돌릴 수 없다). 그 획을 되살리는 기록이 남지 않게 기록을 비운다.
  const removeLayer = useCallback((id: string) => {
    canvasRef.current?.cancel();
    historyRef.current = EMPTY_OFFICE_WB_HISTORY;
    setSelection(NO_SELECTION);
    engineRef.current.removeLayer(id);
    setHistoryRev((n) => n + 1);
  }, []);
  const redo = useCallback(() => stepHistory(false), [stepHistory]);

  // 고른 획 가운데 지금도 보드에 있는 것만(다른 사람이 지웠거나 되돌린 것은 빠진다).
  const chosen = useMemo<ReadonlySet<string>>(() => {
    if (selection.size === 0) return NO_SELECTION;
    const ids = strokes.filter((stroke) => selection.has(stroke.id)).map((stroke) => stroke.id);
    return ids.length === selection.size ? selection : new Set(ids);
  }, [selection, strokes]);
  const removeSelected = useCallback(() => {
    const list = engineRef.current.state.strokes.filter((stroke) => chosen.has(stroke.id));
    setSelection(NO_SELECTION);
    commit({ removed: list, added: [] });
  }, [chosen, commit]);
  const clearAll = useCallback(() => {
    setSelection(NO_SELECTION);
    // 통째로 지운 것은 통째로 되살린다(순서도 옛 지우개 자국도 그대로).
    const all = engineRef.current.state.strokes;
    commit({ removed: all, added: [] }, undefined, all);
    setSay('모두 지웠어요. 되돌리기(Ctrl+Z)로 되살릴 수 있어요.');
  }, [commit]);
  const selectAll = useCallback(() => {
    const s = engineRef.current.state;
    setToolState('select');
    engineRef.current.setTool('brush');
    setSelection(new Set(officeWbSelectable(s.strokes, s.layers).map((stroke) => stroke.id)));
  }, []);

  // ── 키: 글자를 치는 칸에서는 받지 않는다. 보기만 하는 중에는 화면 키만. ──
  const keyRef = useRef<(event: KeyboardEvent) => void>(() => undefined);
  keyRef.current = (event) => {
    if (event.defaultPrevented || isOfficeTextEntry(event.target as HTMLElement | null)) return;
    const key = officeWbKey(event);
    if (!key) return;
    if (key.type === 'zoom') { event.preventDefault(); canvasRef.current?.zoomBy(key.step); return; }
    if (key.type === 'fit') { event.preventDefault(); canvasRef.current?.fit(); return; }
    if (locked) return;
    // 고른 것이 없을 때의 Delete · Backspace 는 아무 일도 하지 않는다(기본 동작도 그대로 둔다).
    if (key.type === 'remove' && chosen.size === 0) return;
    event.preventDefault();
    if (key.type === 'tool') setTool(key.tool);
    else if (key.type === 'undo') undo();
    else if (key.type === 'redo') redo();
    else if (key.type === 'remove') removeSelected();
    else if (key.type === 'select-all') selectAll();
    else if (key.type === 'width') setWidth(officeWbStepWidth(width, key.step, tool === 'eraser' ? 'eraser' : 'brush'));
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => keyRef.current(event);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ── 열어 둔 작은 창(사진 찍기 · 모두 지우기 · 레이어)은 바깥을 누르면 닫힌다. ──
  useEffect(() => {
    if (!menu) return undefined;
    const onDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest?.('[data-wb-menu]')) setMenu(null);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [menu]);
  // Esc 는 안쪽 것부터: 작은 창 → 하던 것(그리던 도형 · 옮기기) → 고른 것 → 패널.
  const onEscape = useCallback((): boolean => {
    if (menu) { setMenu(null); return true; }
    if (canvasRef.current?.cancel()) return true;
    if (chosen.size > 0) { setSelection(NO_SELECTION); return true; }
    return false;
  }, [chosen, menu]);

  // 방금 한 일을 알리는 글은 잠시 뒤에 지금 상태로 돌아간다.
  useEffect(() => {
    if (!say) return undefined;
    const timer = window.setTimeout(() => setSay(''), SAY_MS);
    return () => window.clearTimeout(timer);
  }, [say]);

  // ── 사진 찍기와 보관함 ──
  const png = useCallback(() => renderOfficeWhiteboardPng(dataOf(engineRef.current), bg), [bg]);
  const refreshArchive = useCallback(() => {
    bridge.officeBoardSnapshotList().then((list) => { setArchive(list); setArchiveNote(''); }, () => { setArchive([]); setArchiveNote('보관함을 읽지 못했어요. 공유 폴더에 닿는지 확인해 주세요.'); });
  }, [bridge]);
  const copyPng = useCallback((bytes: Uint8Array) => {
    bridge.clipboardWriteImage(bytes).then((ok) => setSay(ok ? '사진을 복사했어요. 붙여 넣을 수 있어요.' : '복사하지 못했어요.'), () => setSay('복사하지 못했어요.'));
  }, [bridge]);
  const shotCopy = () => { setMenu(null); try { copyPng(png()); } catch { setSay('사진을 만들지 못했어요.'); } };
  const shotSave = () => {
    setMenu(null);
    try { const name = officeSnapshotFileName(number, new Date()); savePngToPc(png(), name); setSay(`내 PC에 저장했어요: ${name}`); } catch { setSay('사진을 만들지 못했어요.'); }
  };
  const keep = () => {
    setMenu(null);
    let bytes: Uint8Array;
    try { bytes = png(); } catch { setSay('사진을 만들지 못했어요.'); return; }
    bridge.officeBoardSnapshotSave(number, bytes).then((info) => {
      setSay(`보관함에 남겼어요 (${info.at.slice(11, 16)})`);
      if (archive) refreshArchive();
    }, () => setSay('보관함에 남기지 못했어요. 공유 폴더에 닿는지 확인해 주세요.'));
  };
  const toggleArchive = () => {
    setMenu(null);
    if (archive) { setArchive(null); setPicked(null); return; }
    setArchive([]);
    refreshArchive();
  };
  const pick = (info: OfficeSnapshotInfo) => {
    bridge.officeBoardSnapshotRead(info.name).then((bytes) => {
      setPicked({ info, png: bytes, url: pngUrl(bytes) });
      setArchiveNote('');
    }, () => setArchiveNote('그 그림을 열지 못했어요.'));
  };
  // 보관함에서 연 그림의 주소는 다른 그림을 열거나 닫을 때 치운다.
  const pickedUrl = picked?.url;
  useEffect(() => () => { if (pickedUrl) URL.revokeObjectURL(pickedUrl); }, [pickedUrl]);

  const stateText = live ? (!joining ? '같이 그리는 중' : save === 'broken' ? '이 보드의 파일을 읽지 못해 열 수 없어요' : '여는 중…')
    : viewOnly && loaded ? '이 실행에서는 같이 그리기를 쓸 수 없어 보기만 해요'
    : save === 'loading' ? '여는 중…' : save === 'broken' ? '이 보드의 파일을 읽지 못해 그릴 수 없어요' : save === 'saving' ? '저장 중…' : save === 'error' ? '저장하지 못했어요' : '저장됨';
  const canShoot = (live && !joining) || loaded;
  const shotOpen = menu === 'shot';
  const strokeCount = useCallback((layerId: string) => engineRef.current.state.strokes.reduce((n, stroke) => n + (stroke.layerId === layerId ? 1 : 0), 0), []);

  const canvas: OfficeWhiteboardCanvasProps = {
    strokes, layers, activeLayerId: engine.state.activeLayerId, bg, tool, color, width, eraserWidth, userId, userName,
    selection: chosen, onSelect: (ids) => setSelection(ids.length ? new Set(ids) : NO_SELECTION), onCommit: commit, onView: setView, onNotice: setSay,
  };

  return (
    <OfficeBoardPanel
      title={title}
      from={from}
      reduce={reduce}
      onClose={onClose}
      onEscape={onEscape}
      size="wide"
      status={<>{say || stateText}{!say && mode === 'file' && number > 1 && save !== 'broken' ? ' · 이 보드는 같이 그리기 없이 저장만 돼요' : ''}</>}
      actions={(
        <>
          <span className="office-wb-shot" data-wb-menu>
            <button type="button" className="office-deco-btn" aria-expanded={shotOpen} aria-disabled={!canShoot} onClick={() => { if (canShoot) setMenu(shotOpen ? null : 'shot'); }}>사진 찍기</button>
            {shotOpen && (
              <span className="office-wb-menu" role="group" aria-label="사진 찍기">
                <button type="button" className="office-deco-btn" onClick={shotCopy}>복사</button>
                <button type="button" className="office-deco-btn" onClick={shotSave}>내 PC에 저장</button>
              </span>
            )}
          </span>
          <button type="button" className="office-deco-btn" aria-disabled={!canShoot} onClick={() => { if (canShoot) keep(); }}>보관함에 저장</button>
          <button type="button" className="office-deco-btn" aria-pressed={!!archive} onClick={toggleArchive}>보관함</button>
        </>
      )}
    >
      <div className="office-wb" data-office-keys>
        <div className="office-wb-main">
          <OfficeWhiteboardBar
            tool={tool}
            onTool={setTool}
            color={color}
            bg={bg}
            onColor={setColor}
            width={width}
            onWidth={setWidth}
            canUndo={historyRef.current.undo.length > 0}
            canRedo={historyRef.current.redo.length > 0}
            onUndo={undo}
            onRedo={redo}
            selected={chosen.size}
            onRemoveSelected={removeSelected}
            hasStrokes={strokes.length > 0}
            live={live}
            onClear={clearAll}
            zoom={view ? view.zoom : null}
            onZoom={(step) => canvasRef.current?.zoomBy(step)}
            onFit={() => canvasRef.current?.fit()}
            locked={locked}
            menu={menu}
            onMenu={setMenu}
            layers={layers}
            activeLayerId={engine.state.activeLayerId}
            strokeCount={strokeCount}
            onLayerSelect={engine.setActiveLayer}
            onLayerToggle={engine.toggleLayerVisibility}
            onLayerAdd={engine.addLayer}
            onLayerRemove={removeLayer}
            onLayerRename={engine.renameLayer}
            onLayerUp={engine.moveLayerUp}
            onLayerDown={engine.moveLayerDown}
          />
          <div className="office-wb-canvas">
            {live && roomStart && !joining ? (
              <LiveblocksProvider publicApiKey={LIVEBLOCKS_PUBLIC_KEY} backgroundKeepAliveTimeout={liveWhiteboardKeepAliveMs()}>
                <RoomProvider
                  id={liveWhiteboardRoomId(officeWhiteboardRoomId(number))}
                  initialPresence={{ cursor: null, activeTool: 'brush', activeColor: '#FFFFFF', userName }}
                  initialStorage={roomStart}
                >
                  <ClientSideSuspense fallback={<p className="office-wb-wait">같이 그리는 화이트보드에 연결하는 중…</p>}>
                    <LiveArea engine={engine} userId={userId} userName={userName} view={view} canvas={canvas} canvasRef={canvasRef} onRoomPicture={onRoomPicture} />
                  </ClientSideSuspense>
                </RoomProvider>
              </LiveblocksProvider>
            ) : (
              <OfficeWhiteboardCanvas ref={canvasRef} {...canvas} readOnly={!ready} />
            )}
          </div>
        </div>
        {archive && (
          <aside className="office-wb-archive" aria-label="보관함">
            <h3>보관함 <span>최근 것부터</span></h3>
            {archiveNote && <p className="office-deco-note" role="alert">{archiveNote}</p>}
            {picked && (
              <div className="office-wb-picked">
                <img src={picked.url} alt={`${officeBoardTitle('whiteboard', picked.info.board)} ${picked.info.at}`} />
                <div className="office-deco-row">
                  <button type="button" className="office-deco-btn" onClick={() => copyPng(picked.png)}>복사</button>
                  <button type="button" className="office-deco-btn" onClick={() => { savePngToPc(picked.png, picked.info.name); setSay(`내 PC에 저장했어요: ${picked.info.name}`); }}>내 PC에 저장</button>
                </div>
              </div>
            )}
            {archive.length === 0 && !archiveNote && <p className="office-deco-help">아직 남긴 그림이 없어요. '보관함에 저장'을 누르면 지금 모습이 여기에 쌓여요.</p>}
            <ul className="office-wb-list">
              {archive.map((info) => (
                <li key={info.name}>
                  <button type="button" className="office-deco-item" aria-pressed={picked?.info.name === info.name} onClick={() => pick(info)}>
                    <b>{officeBoardTitle('whiteboard', info.board)}</b>
                    <span>{info.at.slice(0, 16)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>
    </OfficeBoardPanel>
  );
}

/**
 * 이 보드에 다른 사람이 함께 있는 동안의 시간을 이 PC 에 적는다(시험 계기 ui/OfficeMeter.tsx 가 보인다). 이미 붙은 방의 사람 수만 본다 —
 * 새 연결도, 보내는 것도 없다. 따로 둔 까닭: 사람이 들고 날 때 그림판까지 다시 그리지 않게.
 */
function TogetherTime(): null {
  const together = useOthers((others) => others.length) > 0;
  useEffect(() => {
    if (!together) return undefined;
    let from = Date.now();
    const note = () => { const now = Date.now(); noteOfficeBoardTime(window.localStorage, from, now); from = now; };
    const timer = window.setInterval(note, OFFICE_BOARD_TIME_EVERY_MS);
    return () => { window.clearInterval(timer); note(); };
  }, [together]);
  return null;
}

/** 같이 그리는 방 안의 그림판(기존 화이트보드의 공유 탭과 같은 다리와 커서를 쓴다). */
function LiveArea({ engine, userId, userName, view, canvas, canvasRef, onRoomPicture }: {
  engine: WhiteboardEngine; userId: string; userName: string; view: OfficeWbView | null; canvas: OfficeWhiteboardCanvasProps; canvasRef: RefObject<OfficeWhiteboardCanvasHandle>;
  onRoomPicture: (picture: LiveWhiteboardPicture | null) => void;
}) {
  const status = useStatus();
  // 서버가 연결을 거절한 까닭(자리가 다 참 등). 다시 붙으면 지운다.
  const [refusal, setRefusal] = useState<string | null>(null);
  useErrorListener((error) => {
    if (error.context.type === 'ROOM_CONNECTION_ERROR') setRefusal(whiteboardRefusalText(error.context.code));
  });
  useEffect(() => {
    if (status === 'connected') setRefusal(null);
  }, [status]);
  const { updateCursor, clearCursor } = useCursorUpdater();
  const updateMyPresence = useUpdateMyPresence();
  // 이름이 늦게 온 경우 다른 사람에게 보이는 내 이름을 고친다.
  useEffect(() => {
    if (userName && userName !== '익명') updateMyPresence({ userName });
  }, [userName, updateMyPresence]);
  return (
    <>
      {status !== 'connected' && (
        <p className="office-wb-banner" role="status">
          {status === 'connecting' ? '연결 중…' : status === 'reconnecting' ? '다시 연결하는 중…' : refusal ?? '연결이 끊겼어요. 닫았다가 다시 열어 주세요.'}
        </p>
      )}
      <TogetherTime />
      <LiveWhiteboardSync engine={engine} userId={userId} userName={userName} onRoomPicture={onRoomPicture} />
      <OfficeWhiteboardCanvas
        ref={canvasRef}
        {...canvas}
        onCursorMove={updateCursor}
        onCursorLeave={clearCursor}
        overlay={view ? <CursorsOverlay zoom={view.zoom} panX={view.panX} panY={view.panY} /> : null}
      />
    </>
  );
}
