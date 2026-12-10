/**
 * 벽의 화이트보드를 열었을 때의 패널. 기존 공유 화이트보드의 부품(그림판·도구·레이어·같이 그리기 다리)을 그대로 쓴다 —
 * 기존 화이트보드(components/widgets/whiteboard)는 고치지 않는다.
 *
 * 두 가지로 열린다(shared/officeBoards.ts 의 officeWhiteboardMode):
 *  - live: 1번 보드. 기존 공유 화이트보드와 같은 방에서 같이 그린다. 닫을 때 방의 그림을 공유 폴더의 파일에 남긴다
 *    (벽의 판과 대시보드 위젯의 미리보기가 그 파일을 읽는다 — 기존 화이트보드가 닫힐 때 하는 일과 같다).
 *    방의 그림을 한 번이라도 받은 뒤에만 남긴다(shared/whiteboardLive.ts 의 canSaveWhiteboardCopy).
 *  - file: 2번부터의 보드(와 미리보기 실행의 모든 보드). 같이 그리기 없이 저장만 한다: 열 때 파일을 읽고, 그리면 잠시 뒤와 닫을 때 쓴다.
 *    두 사람이 같은 보드를 동시에 그리면 나중에 저장한 쪽이 남는다.
 *  - 같이 그리기 열쇠가 없는 실행에서 1번 보드는 보기만 한다(기존 화이트보드도 그때는 공유 탭을 열지 않는다). 거기서 파일에 쓰면
 *    팀이 같이 그린 그림의 미리보기를 혼자 그린 것으로 덮게 된다.
 *
 * '사진 찍기'는 지금 모습을 PNG 로 복사하거나 내 PC 에 저장하고, '보관함에 저장'은 그 순간을 공유 폴더의 보관함에 남긴다.
 * 보관함은 최근 것부터 목록으로 보여 준다(지우는 기능은 없다).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { LiveList, LiveMap, LiveObject } from '@liveblocks/client';
import { ClientSideSuspense, LiveblocksProvider, RoomProvider, useErrorListener, useStatus, useUpdateMyPresence } from '@liveblocks/react';
import { CursorsOverlay, useCursorUpdater } from '@/components/widgets/whiteboard/CursorsOverlay';
import { LiveWhiteboardSync } from '@/components/widgets/whiteboard/LiveWhiteboardSync';
import type { LiveWhiteboardPicture } from '@/components/widgets/whiteboard/LiveWhiteboardSync';
import { liveWhiteboardKeepAliveMs, liveWhiteboardRoomId, whiteboardLiveRun } from '@/components/widgets/whiteboard/liveRun';
import { WhiteboardCanvas } from '@/components/widgets/whiteboard/WhiteboardCanvas';
import { WhiteboardLayerPanel } from '@/components/widgets/whiteboard/WhiteboardLayerPanel';
import { WhiteboardToolbar } from '@/components/widgets/whiteboard/WhiteboardToolbar';
import { useWhiteboardEngine } from '@/components/widgets/whiteboard/useWhiteboardEngine';
import type { WhiteboardEngine } from '@/components/widgets/whiteboard/useWhiteboardEngine';
import { LIVEBLOCKS_PUBLIC_KEY } from '@/liveblocks.config';
import { createDefaultWhiteboardData } from '@/services/whiteboardService';
import { officeBoardTitle, officeSnapshotFileName, officeWhiteboardDataProblem, officeWhiteboardRoomId } from '@/shared/officeBoards';
import type { OfficeSnapshotInfo, OfficeWhiteboardMode } from '@/shared/officeBoards';
import { canSaveWhiteboardCopy, whiteboardRefusalText } from '@/shared/whiteboardLive';
import type { WhiteboardData } from '@/types/whiteboard';
import type { OfficeScreenRect } from '../render/OfficeStage';
import { renderOfficeWhiteboardPng } from '../render/officeBoardPaint';
import { OfficeBoardPanel } from './OfficeBoardPanel';

/**
 * 그린 뒤 이만큼 쉬면 저장한다(file 방식). 닫을 때는 기다리지 않고 바로 쓴다.
 * 쓸 때마다 공유 폴더의 파일을 통째로 다시 올리므로, 획을 잇달아 긋는 동안에는 쓰지 않을 만큼 길게 잡는다.
 */
const SAVE_DELAY_MS = 2500;

export interface OfficeWhiteboardProps {
  /** 보드 번호(1 = 기존 공유 화이트보드). */
  number: number;
  title: string;
  mode: OfficeWhiteboardMode;
  /** 화이트보드의 바탕색(기존 화이트보드의 설정). 사진에도 이 색이 깔린다. */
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
  return { version: 1, layers: s.layers, strokes: s.strokes, canvasWidth: 1920, canvasHeight: 1080, lastModified: Date.now() };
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
  const live = mode === 'live' && !!LIVEBLOCKS_PUBLIC_KEY;
  // 같이 그리는 보드인데 열쇠가 없는 실행: 파일의 그림을 보여 주기만 한다(쓰지 않는다).
  const viewOnly = mode === 'live' && !live;
  const [save, setSave] = useState<SaveState>(live ? 'saved' : 'loading');
  const saveRef = useRef(save);
  saveRef.current = save;
  const [say, setSay] = useState('');
  const [shotOpen, setShotOpen] = useState(false);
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
  /** live 방식: 방에서 마지막으로 읽은 그림. 방의 그림을 한 번이라도 받은 뒤에만 있다. */
  const roomPictureRef = useRef<LiveWhiteboardPicture | null>(null);
  const onRoomPicture = useCallback((picture: LiveWhiteboardPicture | null) => { if (picture) roomPictureRef.current = picture; }, []);

  // ── file 방식: 열 때 읽는다. 읽지 못하거나 깨진 파일이면 그리지 못하게 막는다(빈 보드로 덮어쓰지 않게). ──
  useEffect(() => {
    if (live) return undefined;
    let alive = true;
    bridge.officeBoardRead(number).then((raw) => {
      if (!alive) return;
      const data = raw === null ? createDefaultWhiteboardData() : officeWhiteboardDataProblem(raw) === null ? raw as WhiteboardData : null;
      if (!data) { setSave('broken'); return; }
      loadedRef.current = data.strokes;
      engineRef.current.loadData(data);
      setSave('saved');
    }, () => { if (alive) setSave('broken'); });
    return () => { alive = false; };
  }, [bridge, live, number]);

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
    const timer = window.setTimeout(() => { write().then(() => setSave('saved'), () => setSave('error')); }, SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [strokes, layers, ready, write]);

  // ── 닫힐 때: 아직 쓰지 않은 것을 쓴다. live 는 방의 그림을 공유 폴더의 파일에 남긴다. ──
  // 그림판이 아니라 방에서 읽은 그림을 쓴다: 방에 붙지 못한 채(자리가 다 참 · 인터넷 끊김 · 연결 중에 닫기) 닫으면 아무것도 쓰지 않는다.
  useEffect(() => () => {
    if (live) {
      const room = roomPictureRef.current;
      if (room && canSaveWhiteboardCopy(room, whiteboardLiveRun())) {
        const data: WhiteboardData = { version: 1, layers: room.layers, strokes: room.strokes, canvasWidth: 1920, canvasHeight: 1080, lastModified: Date.now() };
        bridge.officeBoardWrite(number, data).then(() => { savedRef.current(number, data); }, () => undefined);
      }
      roomPictureRef.current = null;
    } else if (dirtyRef.current && saveRef.current !== 'loading' && saveRef.current !== 'broken') {
      write().catch(() => undefined);
    }
  }, [bridge, live, number, write]);

  // ── 키: 기존 화이트보드와 같다(되돌리기·붓·지우개·굵기). 키의 위치로 읽어 한글 입력 상태에서도 먹는다. ──
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null, tag = target?.tagName;
      if (event.defaultPrevented || event.altKey || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      const eng = engineRef.current;
      if (event.ctrlKey || event.metaKey) {
        if (event.code === 'KeyZ') { event.preventDefault(); if (event.shiftKey) eng.redo(userId); else eng.undo(userId); }
        else if (event.code === 'KeyY' && !event.shiftKey) { event.preventDefault(); eng.redo(userId); }
        return;
      }
      if (event.shiftKey) return;
      if (event.code === 'KeyB') eng.setTool('brush');
      else if (event.code === 'KeyE') eng.setTool('eraser');
      else if (event.code === 'BracketLeft') eng.setBrushWidth(eng.state.brushWidth - 2);
      else if (event.code === 'BracketRight') eng.setBrushWidth(eng.state.brushWidth + 2);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [userId]);

  // ── 사진 찍기와 보관함 ──
  const png = useCallback(() => renderOfficeWhiteboardPng(dataOf(engineRef.current), bg), [bg]);
  const refreshArchive = useCallback(() => {
    bridge.officeBoardSnapshotList().then((list) => { setArchive(list); setArchiveNote(''); }, () => { setArchive([]); setArchiveNote('보관함을 읽지 못했어요. 공유 폴더에 닿는지 확인해 주세요.'); });
  }, [bridge]);
  const copyPng = useCallback((bytes: Uint8Array) => {
    bridge.clipboardWriteImage(bytes).then((ok) => setSay(ok ? '사진을 복사했어요. 붙여 넣을 수 있어요.' : '복사하지 못했어요.'), () => setSay('복사하지 못했어요.'));
  }, [bridge]);
  const shotCopy = () => { setShotOpen(false); try { copyPng(png()); } catch { setSay('사진을 만들지 못했어요.'); } };
  const shotSave = () => {
    setShotOpen(false);
    try { const name = officeSnapshotFileName(number, new Date()); savePngToPc(png(), name); setSay(`내 PC에 저장했어요: ${name}`); } catch { setSay('사진을 만들지 못했어요.'); }
  };
  const keep = () => {
    setShotOpen(false);
    let bytes: Uint8Array;
    try { bytes = png(); } catch { setSay('사진을 만들지 못했어요.'); return; }
    bridge.officeBoardSnapshotSave(number, bytes).then((info) => {
      setSay(`보관함에 남겼어요 (${info.at.slice(11, 16)})`);
      if (archive) refreshArchive();
    }, () => setSay('보관함에 남기지 못했어요. 공유 폴더에 닿는지 확인해 주세요.'));
  };
  const toggleArchive = () => {
    setShotOpen(false);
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

  const stateText = live ? '같이 그리는 중'
    : viewOnly && loaded ? '이 실행에서는 같이 그리기를 쓸 수 없어 보기만 해요'
    : save === 'loading' ? '여는 중…' : save === 'broken' ? '이 보드의 파일을 읽지 못해 그릴 수 없어요' : save === 'saving' ? '저장 중…' : save === 'error' ? '저장하지 못했어요' : '저장됨';
  const canShoot = live || loaded;

  return (
    <OfficeBoardPanel
      title={title}
      from={from}
      reduce={reduce}
      onClose={onClose}
      size="wide"
      status={<>{say || stateText}{!say && !live && number > 1 && save !== 'broken' ? ' · 이 보드는 같이 그리기 없이 저장만 돼요' : ''}{` · ${Math.round(engine.state.zoom * 100)}%`}</>}
      actions={(
        <>
          <span className="office-wb-shot">
            <button type="button" className="office-deco-btn" aria-expanded={shotOpen} aria-disabled={!canShoot} onClick={() => { if (canShoot) setShotOpen(!shotOpen); }}>사진 찍기</button>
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
      <div className="office-wb">
        <div className="office-wb-canvas">
          {live ? (
            <LiveblocksProvider publicApiKey={LIVEBLOCKS_PUBLIC_KEY} backgroundKeepAliveTimeout={liveWhiteboardKeepAliveMs()}>
              <RoomProvider
                id={liveWhiteboardRoomId(officeWhiteboardRoomId(number))}
                initialPresence={{ cursor: null, activeTool: 'brush', activeColor: '#FFFFFF', userName }}
                initialStorage={{
                  strokes: new LiveMap(),
                  layers: new LiveMap([['layer-1', new LiveObject({ id: 'layer-1', name: '레이어 1', visible: true, order: 0 })]]),
                  layerOrder: new LiveList(['layer-1']),
                  canvasWidth: 1920,
                  canvasHeight: 1080,
                }}
              >
                <ClientSideSuspense fallback={<p className="office-wb-wait">같이 그리는 화이트보드에 연결하는 중…</p>}>
                  <LiveArea engine={engine} userId={userId} userName={userName} onRoomPicture={onRoomPicture} />
                </ClientSideSuspense>
              </RoomProvider>
            </LiveblocksProvider>
          ) : (
            <WhiteboardCanvas engine={engine} userId={userId} userName={userName} readOnly={!ready} />
          )}
          <WhiteboardToolbar
            tool={engine.state.tool}
            color={engine.state.color}
            brushWidth={engine.state.brushWidth}
            canUndo={engine.canUndo(userId)}
            canRedo={engine.canRedo(userId)}
            onToolChange={engine.setTool}
            onColorChange={engine.setColor}
            onBrushWidthChange={engine.setBrushWidth}
            onUndo={() => engine.undo(userId)}
            onRedo={() => engine.redo(userId)}
            onClearAll={engine.clearAll}
          />
          <WhiteboardLayerPanel
            layers={engine.state.layers}
            activeLayerId={engine.state.activeLayerId}
            onSelectLayer={engine.setActiveLayer}
            onToggleVisibility={engine.toggleLayerVisibility}
            onAddLayer={engine.addLayer}
            onRemoveLayer={engine.removeLayer}
            onRenameLayer={engine.renameLayer}
            onMoveUp={engine.moveLayerUp}
            onMoveDown={engine.moveLayerDown}
          />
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

/** 같이 그리는 방 안의 그림판(기존 화이트보드의 공유 탭과 같은 조합이다). */
function LiveArea({ engine, userId, userName, onRoomPicture }: {
  engine: WhiteboardEngine;
  userId: string;
  userName: string;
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
      <LiveWhiteboardSync engine={engine} userId={userId} userName={userName} onRoomPicture={onRoomPicture} />
      <WhiteboardCanvas
        engine={engine}
        userId={userId}
        userName={userName}
        onCursorMove={updateCursor}
        onCursorLeave={clearCursor}
        overlay={<CursorsOverlay zoom={engine.state.zoom} panX={engine.state.panX} panY={engine.state.panY} />}
      />
    </>
  );
}
