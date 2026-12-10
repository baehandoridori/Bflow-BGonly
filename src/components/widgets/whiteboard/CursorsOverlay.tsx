import { useOthersMapped, useRoom, useUpdateMyPresence } from '@liveblocks/react';
import { useCallback, useRef, memo } from 'react';
import { whiteboardCursorUpdate } from '@/shared/whiteboardLive';
import type { WhiteboardCursor } from '@/shared/whiteboardLive';

// ─── 사용자별 커서 색상 ─────────────────────────────────────

const CURSOR_COLORS = [
  '#FF6B6B', '#FDCB6E', '#00B894', '#74B9FF',
  '#A29BFE', '#FD79A8', '#00CEC9', '#E17055',
];

function getCursorColor(connectionId: number): string {
  return CURSOR_COLORS[connectionId % CURSOR_COLORS.length];
}

// ─── 커서 SVG ───────────────────────────────────────────────

function CursorIcon({ color }: { color: string }) {
  return (
    <svg width="16" height="20" viewBox="0 0 16 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M1 1L5.5 18L8 10.5L15 8L1 1Z"
        fill={color}
        stroke="#000"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// ─── Props ──────────────────────────────────────────────────

interface CursorsOverlayProps {
  /** 캔버스 논리 좌표 → 화면 좌표 변환에 필요한 zoom */
  zoom: number;
  /** 캔버스 panX */
  panX: number;
  /** 캔버스 panY */
  panY: number;
}

/** 개별 커서 — memo로 동일 props일 때 리렌더링 방지 */
const RemoteCursor = memo(function RemoteCursor({
  connectionId,
  x,
  y,
  userName,
  zoom,
  panX,
  panY,
}: {
  connectionId: number;
  x: number;
  y: number;
  userName: string;
  zoom: number;
  panX: number;
  panY: number;
}) {
  const screenX = x * zoom + panX;
  const screenY = y * zoom + panY;
  const color = getCursorColor(connectionId);

  return (
    <div
      className="absolute transition-transform duration-75"
      style={{
        transform: `translate(${screenX}px, ${screenY}px)`,
        willChange: 'transform',
      }}
    >
      <CursorIcon color={color} />
      <span
        className="absolute left-4 top-3 px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap"
        style={{ backgroundColor: color, color: '#000' }}
      >
        {userName || '익명'}
      </span>
    </div>
  );
});

/**
 * 다른 사용자의 실시간 커서를 표시하는 오버레이.
 * RoomProvider 안에서만 렌더링됨 (공유 탭).
 */
export function CursorsOverlay({ zoom, panX, panY }: CursorsOverlayProps) {
  const others = useOthersMapped((other) => ({
    cursor: other.presence.cursor,
    userName: other.presence.userName,
    activeTool: other.presence.activeTool,
    activeColor: other.presence.activeColor,
  }));

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden" style={{ zIndex: 50 }}>
      {others.map(([connectionId, presence]) => {
        if (!presence.cursor) return null;
        return (
          <RemoteCursor
            key={connectionId}
            connectionId={connectionId}
            x={presence.cursor.x}
            y={presence.cursor.y}
            userName={presence.userName as string}
            zoom={zoom}
            panX={panX}
            panY={panY}
          />
        );
      })}
    </div>
  );
}

// ─── 커서 위치 업데이트 훅 ──────────────────────────────────

/**
 * 캔버스에서 호출하여 마우스 위치를 Liveblocks Presence에 반영.
 * 마우스가 캔버스를 벗어나면 cursor: null.
 * 무엇을 보낼지는 shared/whiteboardLive.ts 의 whiteboardCursorUpdate 가 정한다:
 * 방에 나뿐이면 보내지 않고, 정수로 반올림하며, 2px 미만의 움직임은 건너뛴다.
 */
export function useCursorUpdater() {
  const room = useRoom();
  const updateMyPresence = useUpdateMyPresence();
  const lastSentRef = useRef(0);
  /** 방이 마지막으로 들은 내 커서(없으면 null). */
  const sentRef = useRef<WhiteboardCursor | null>(null);

  const send = useCallback((next: WhiteboardCursor | null) => {
    const cursor = whiteboardCursorUpdate(sentRef.current, room.getOthers().length, next);
    if (cursor === undefined) return;
    sentRef.current = cursor;
    updateMyPresence({ cursor });
  }, [room, updateMyPresence]);

  const updateCursor = useCallback(
    (canvasX: number, canvasY: number) => {
      const now = performance.now();
      // 16ms 안에 다시 온 움직임은 건너뛴다. 이것은 계산을 아끼는 문턱일 뿐이다 —
      // 방으로 실제로 나가는 것은 SDK 가 0.1초 단위로 묶어 보낸다(그 사이의 자리는 마지막 것만 나간다).
      if (now - lastSentRef.current < 16) return;
      lastSentRef.current = now;
      send({ x: canvasX, y: canvasY });
    },
    [send],
  );

  const clearCursor = useCallback(() => {
    send(null);
  }, [send]);

  return { updateCursor, clearCursor };
}
