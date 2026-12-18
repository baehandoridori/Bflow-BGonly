import { useEffect, useId } from 'react';
import './bae-alarm.css';

// 글꼴이나 기기 배율에 따라 모양이 변하지 않도록 18칸짜리 한글 도트를 직접 그린다.
const path = (...cells: [number,number,number,number][]) =>
  cells.map(([x,y,w,h]) => `M${x} ${y}h${w}v${h}h-${w}z`).join('');
const ring = path([5,10,10,2],[3,12,3,4],[14,12,3,4],[5,16,10,2]);
const bang = path([0,0,5,8],[1,8,3,4],[0,14,5,4]);
const letters = [
  { x: 0, d: path([2,0,14,2],[13,2,3,4],[7,4,3,3],[0,7,18,2]) + ring },
  { x:22, d: path([7,0,4,2],[5,2,8,1],[3,3,5,2],[10,3,5,2],[1,4,5,2],[12,4,5,2],
    [0,7,18,2],[2,10,3,8],[13,10,3,8],[5,12,8,2],[5,16,8,2]) },
  { x:44, d: path([0,0,10,2],[7,2,3,4],[5,5,4,2],[1,7,6,2],[15,0,3,10],[11,2,4,2],[11,6,4,2]) + ring },
  { x:66, d: path([2,0,3,10],[13,0,3,10],[5,3,8,2],[5,8,8,2],[7,11,4,4],[0,15,18,3]) },
  { x:89, d: bang }, { x:97, d: bang },
];

/**
 * 공습경보 그림. Esc 는 보통 무대가 창에서 먼저 받아 끈다(render/OfficeStage.ts 의 onPreviewCapture — domain/officeInput.ts 머리말의
 * '의도한 예외'). 무대가 Esc 를 넘기는 때(글자를 치는 칸에 포커스가 있을 때 등)에는 아래의 듣기가 끈다 — 그래서 둘 다 둔다(지우면 채팅 칸의
 * Esc 가 경보 대신 채팅 칸으로 간다).
 * by: 경보를 울린 동료의 이름(남이 울린 경보만 — 내가 울렸으면 비어 있다). 누가 울렸는지 알려야 사무실 사람들이 덮개에 어리둥절하지 않다.
 */
export function BaeAlarm({ onStop, by = '' }: { onStop: () => void; by?: string }) {
  const id = useId();
  useEffect(() => {
    const stop = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      onStop();
    };
    window.addEventListener('keydown', stop, true);
    return () => window.removeEventListener('keydown', stop, true);
  }, [onStop]);

  return (
    <div className="bae-alarm">
      <div className="bae-alarm-edge" aria-hidden="true" />
      <div className="bae-alarm-center">
        <svg viewBox="0 0 150 56" role="img" aria-label="공습경보!!" shapeRendering="crispEdges">
          <defs>
            <linearGradient id={id+'-type'} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#fffdf0" />
              <stop offset=".67" stopColor="#fff2cc" />
              <stop offset=".67" stopColor="#ffd39c" />
              <stop offset="1" stopColor="#ffb678" />
            </linearGradient>
            <linearGradient id={id+'-beam'}>
              <stop offset="0" stopColor="#ff4448" stopOpacity="0" />
              <stop offset=".5" stopColor="#ff6157" stopOpacity=".7" />
              <stop offset=".55" stopColor="#ffbd80" stopOpacity=".68" />
              <stop offset="1" stopColor="#ff404b" stopOpacity="0" />
            </linearGradient>
          </defs>
          <g className="bae-alarm-beam" fill={`url(#${id}-beam)`}>
            <path d="M0 1 75 13 150 1V27L75 15 0 27Z" />
            <path d="M0 10 75 13 150 10V18L75 15 0 18Z" />
          </g>
          <g className="bae-alarm-siren">
            {/* 경광등의 점멸 대신 반사판과 렌즈의 하이라이트를 회전시킨다. */}
            <path fill="#35182b" d="M69 3h12v2h3v3h2v11h2v6H62v-6h2V8h2V5h3Z" />
            <path fill="#ba1739" d="M70 5h10v2h3v3h1v9H66v-9h1V7h3Z" />
            <path fill="#f33848" d="M70 5h10v2h2v9H67V9h1V7h2Z" />
            <path fill="#ff7960" d="M70 6h9v1h-9zM68 8h2v7h-2zM82 10h1v6h-1Z" />
            <path fill="#82223a" d="M72 17h6v2h-6zM70 14h10v3H70Z" />
            <g className="bae-alarm-lens">
              <path fill="#ff9244" d="M72 9h6v7h-6Z" />
              <path fill="#ffe28c" d="M72 10h6v5h-6zM73 9h4v7h-4Z" />
              <path fill="#fffbdc" d="M73 10h3v4h-3Z" />
            </g>
            <path fill="#fff1bc" d="M70 7h5v1h-5zM68 9h2v4h-2Z" />
            <path fill="#574057" d="M64 20h22v3H64Z" />
            <path fill="#b5969b" d="M65 20h20v1H65Z" />
            <path fill="#ffdf94" d="M66 21h2v1h-2zM82 21h2v1h-2Z" />
          </g>
          {[false,true].map(right => (
            <g key={String(right)} transform={right ? 'translate(150 0) scale(-1 1)' : undefined}>
              <g className="bae-alarm-rays">
                <path fill="#ffdb7a" d="M52 13h8v2h-8zM55 5h4v2h3v2h-4V7h-3zM58 19h4v2h-3v2h-4v-2h3Z" />
              </g>
              <g className="bae-alarm-arrows">
                <path fill="#6b1d33" stroke="#381729" strokeWidth="2" d="M6 33h4v2h2v2h2v3h-2v2h-2v2H6v-3h2v-2h2v-1H8v-2H6Z" />
                <path fill="#ff965c" d="M6 33h4v2h2v2h2v3h-2v2h-2v2H6v-3h2v-2h2v-1H8v-2H6Z" />
                <path fill="#ffe484" d="M14 33h3v2h2v2h2v3h-2v2h-2v2h-3v-3h2v-2h2v-1h-2v-2h-2Z" />
              </g>
            </g>
          ))}
          {letters.map(({x,d},i) => (
            <g key={x} transform={`translate(${24+x} 29)`}>
              <g className="bae-alarm-glyph" style={{ animationDelay: `${i*44}ms` }}>
                <path d={d} fill="#39182b" stroke="#39182b" strokeWidth="4" transform="translate(0 2)" />
                <path d={d} fill="#a4253a" stroke="#3d1828" strokeWidth="3.5" />
                <path d={d} fill="#e5473e" stroke="#e5473e" strokeWidth="1.5" transform="translate(0 1)" />
                <path d={d} fill={i<4 ? `url(#${id}-type)` : '#ffdf6c'} />
              </g>
            </g>
          ))}
        </svg>
        {by && <p className="bae-alarm-by">{by} 님이 울렸어요</p>}
        <button className="bae-alarm-stop" type="button" onClick={onStop} aria-keyshortcuts="Escape">
          경보 끄기 <kbd>Esc</kbd>
        </button>
      </div>
    </div>
  );
}
