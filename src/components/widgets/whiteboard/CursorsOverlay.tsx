import { useOthersMapped, useRoom, useUpdateMyPresence } from '@liveblocks/react';
import { useCallback, useEffect, useMemo, useRef, memo } from 'react';
import { WHITEBOARD_CURSOR_GREET_MS, createWhiteboardCursorSender } from '@/shared/whiteboardLive';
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
 * 무엇을 보낼지는 shared/whiteboardLive.ts 의 규칙이 정한다(createWhiteboardCursorSender → whiteboardCursorUpdate):
 * 방에 나뿐이면 보내지 않고, 정수로 반올림하며, 2px 미만의 움직임은 건너뛴다.
 * 누가 들어오면 그림판 위에 멈춰 있는 내 커서도(움직이지 않아도) 알린다.
 */
export function useCursorUpdater() {
  const room = useRoom();
  const updateMyPresence = useUpdateMyPresence();
  const lastSentRef = useRef(0);
  const updateMyPresenceRef = useRef(updateMyPresence);
  updateMyPresenceRef.current = updateMyPresence;
  /** 내 마우스 자리와 방이 마지막으로 들은 자리를 들고 있다(방이 바뀌면 새로 만든다). */
  const sender = useMemo(() => createWhiteboardCursorSender((cursor: WhiteboardCursor | null) => updateMyPresenceRef.current({ cursor })), [room]);

  // 방의 사람이 바뀌면(들어옴 · 나감 · 다시 붙음) 조금 뒤에 다시 묻는다 — 들어온 사람에게 멈춰 있는 내 커서를 알리고, 혼자가 되면 거둔다.
  // 조금 기다리는 까닭은 WHITEBOARD_CURSOR_GREET_MS 의 주석에 있다. 남의 커서가 움직인 것(update)은 사람이 바뀐 것이 아니다.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = room.subscribe('others', (_others, event) => {
      if (event.type === 'update') return;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        sender.tell(room.getOthers().length);
      }, WHITEBOARD_CURSOR_GREET_MS);
    });
    return () => {
      unsubscribe();
      if (timer !== null) clearTimeout(timer);
    };
  }, [room, sender]);

  const updateCursor = useCallback(
    (canvasX: number, canvasY: number) => {
      // 자리는 늘 적어 둔다(아래 문턱에 걸린 움직임도 — 멈춘 자리가 한 걸음 전의 것이 되지 않게).
      sender.at({ x: canvasX, y: canvasY });
      const now = performance.now();
      // 16ms 안에 다시 온 움직임은 건너뛴다. 이것은 계산을 아끼는 문턱일 뿐이다 —
      // 방으로 실제로 나가는 것은 SDK 가 0.1초 단위로 묶어 보낸다(그 사이의 자리는 마지막 것만 나간다).
      if (now - lastSentRef.current < 16) return;
      lastSentRef.current = now;
      sender.tell(room.getOthers().length);
    },
    [room, sender],
  );

  const clearCursor = useCallback(() => {
    sender.at(null);
    sender.tell(room.getOthers().length);
  }, [room, sender]);

  return { updateCursor, clearCursor };
}
