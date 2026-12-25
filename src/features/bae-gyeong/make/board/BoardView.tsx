/**
 * 그림판 한 벌: 비율 · 바닥 그림 줄, 도구 줄(BoardTools), 종이. 남는 높이는 모두 종이가 쓴다.
 * 재료 창의 왼쪽 칸 · 그림판 창(BoardWindow) · 그려서 알려 주기(InkBoard)가 같은 부품을 쓴다. ink 면 지금 그림 위의 종이라 비율 · 불러오기 · 투시가 없다.
 * '투시 가이드' 묶음(BoardGuidePanel)은 창이 BoardWindowContext 로 자리를 주면 거기(오른쪽 칸)에, 아니면 그림판 아래에 그린다.
 * 엔진은 Board.ts. 투시 종류는 재료 창이 가게(setPersp → board.setGuideType)로 정하고, board.guide() · onGuide 로 읽는다.
 */
import { useContext, useEffect, useId, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Image as ImageIcon, Pencil, Upload } from 'lucide-react';
import { RATIOS, RATIO_ORDER } from '@/shared/bae/order/constants';
import { createBoard, type Board, type BoardMode, type BoardOptions } from './Board';
import { BoardGuidePanel } from './BoardGuidePanel';
import { BoardTools } from './BoardTools';
import { BoardWindowContext } from './boardWindow';
import { MODE_TEXT, PHOTO_HINT, PHOTO_SWITCH, PHOTO_TOAST } from './boardText';
import './board.css';

const MODE_ICON: Record<BoardMode, ReactNode> = { rough: <Pencil size={14} aria-hidden="true" />, guide: <ImageIcon size={14} aria-hidden="true" /> };

/** 엔진 하나를 부품 수명 동안 붙잡는다. 콜백은 매번 새것으로 바꾼다 (memory · size 는 처음 것만) */
export function useBoard(options: BoardOptions = {}): Board {
  const ref = useRef<Board | null>(null);
  if (!ref.current) ref.current = createBoard(options);
  const board = ref.current;
  useEffect(() => { board.setCallbacks(options); });
  return board;
}

export interface BoardViewProps {
  /** useBoard() 나 createBoard() 로 만든 엔진. 재료 창을 닫았다 열어도 그림을 지키려면 바깥에서 붙잡는다 */
  board: Board;
  className?: string;
  /** 지금 그림 위에 그려서 알려 주는 종이 */
  ink?: boolean;
  /** '그림 불러오기': 고르는 창(내 그림 · 팀 그림 · 파일)을 연다. 없으면 단추도 없다 */
  onPick?(): void;
  /** 비율 줄 오른쪽 끝에 놓을 것 ('크게 열기') */
  end?: ReactNode;
  /** 종이 오른쪽에 놓을 것 (그림판 창). 비율 줄과 도구 줄은 이 칸 위까지 넓게 쓴다 */
  side?: ReactNode;
}

export function BoardView({ board, className, ink = false, onPick, end, side }: BoardViewProps) {
  const u = useSyncExternalStore(board.subscribe, board.ui, board.ui);
  const link = useContext(BoardWindowContext);
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null), stageRef = useRef<HTMLDivElement>(null), frameRef = useRef<HTMLDivElement>(null);
  const guideRef = useRef<HTMLCanvasElement>(null), textRef = useRef<HTMLTextAreaElement>(null), selRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    board.attach({ root: rootRef.current!, stage: stageRef.current!, frame: frameRef.current!, guide: guideRef.current!, text: textRef.current!, selBar: selRef.current! });
    return () => board.detach();
  }, [board]);

  const guidePanel = ink ? null : <BoardGuidePanel board={board} u={u} persp={link?.persp ?? null} />;

  return (
    <div ref={rootRef} className={'bb-root' + (className ? ' ' + className : '')}>
      {ink ? null : (
        <div className="bb-bar">
          <span className="bae-label" id={id + 'ratio'}>비율</span>
          <div className="bb-chips" role="group" aria-labelledby={id + 'ratio'}>
            {RATIO_ORDER.map((r) => (
              <button key={r} type="button" className="bae-btn bae-btn-s bb-chip" aria-pressed={u.ratio === r} title={(RATIOS[r].hint ? RATIOS[r].hint + ' · ' : '') + '그림판과 결과 그림이 이 비율로 맞춰져요.'} onClick={() => board.setRatio(r)}>{r}</button>
            ))}
          </div>
          <div className="bb-bar-end">
            <div className="bae-seg" role="group" aria-label="불러온 그림을 어떻게 쓰나">
              {(['rough', 'guide'] as const).map((m) => <button key={m} type="button" className="bae-btn bae-btn-s" aria-pressed={u.mode === m} title={MODE_TEXT[m].hint} onClick={() => board.setMode(m)}>{MODE_ICON[m]}{MODE_TEXT[m].name}</button>)}
            </div>
            {u.hasBg && !u.bgSame && (
              <div className="bae-seg" role="group" aria-label="불러온 이미지를 비율에 맞추는 방법">
                <button type="button" className="bae-btn bae-btn-s" aria-pressed={u.fit === 'contain'} onClick={() => board.setFit('contain')}>전체 보이기</button>
                <button type="button" className="bae-btn bae-btn-s" aria-pressed={u.fit === 'cover'} onClick={() => board.setFit('cover')}>꽉 채우기</button>
              </div>
            )}
            {u.hasBg && <button type="button" className="bae-btn bae-btn-ghost bae-btn-s" onClick={() => board.clearBg()}>불러온 이미지 빼기</button>}
            {onPick ? <button type="button" className="bae-btn bae-btn-ghost bae-btn-s" onClick={onPick}><Upload size={14} aria-hidden="true" />그림 불러오기</button> : null}
            {end}
          </div>
        </div>
      )}

      <BoardTools board={board} u={u} ink={ink} />

      <div className="bb-room">
        <div ref={stageRef} className="bb-stage" data-tool={u.tool} tabIndex={0} role="group" aria-label="그림판">
          <div ref={frameRef} className="bb-frame" />
          <canvas ref={guideRef} className="bb-guide" aria-hidden="true" />
          <textarea ref={textRef} className="bb-text" spellCheck={false} aria-label="빨간 글씨" />
          <div ref={selRef} className="bb-selbar"><button type="button" onClick={() => board.deleteSelected()}>메모 지우기</button></div>
        </div>
        {side ? <div className="bb-side">{side}</div> : null}
      </div>
      {u.photoLike && u.hasBg && u.mode === 'rough' && (
        <p className="bae-hint bb-photo">{PHOTO_HINT} <button type="button" className="bae-btn bae-btn-s" onClick={() => { board.setMode('guide'); board.toast(PHOTO_TOAST); }}>{PHOTO_SWITCH}</button></p>
      )}

      {/* 투시 가이드 묶음: 창이 준 자리에, 연결이 없으면 여기 */}
      {link ? (link.guideSlot ? createPortal(guidePanel, link.guideSlot) : null) : guidePanel}
    </div>
  );
}
