/**
 * 그림판 창 (설계 5.4): 러프를 누르면 바로 열린다. 재료 창의 왼쪽 그림판과 같은 부품, 같은 초안이라 여기서 그린 것이 그대로 러프다.
 * 머리에서 바닥을 고른다: 빈 종이 · 러프(불러온 그림) · 만든 그림 위에(흐리게 깔고 따라 그린다. 깔아 둔 그림은 보내지 않는다).
 * 종이를 크게 두려고 발 줄이 없다: 끝내는 단추도 머리에 있고, 도구 줄은 창을 다 쓴다.
 */
import { useMemo, useState, useSyncExternalStore } from 'react';
import { Pencil } from 'lucide-react';
import { BaeWindow } from '../../windows/BaeWindow';
import type { Board } from './Board';
import { BoardPreviews } from './BoardPreviews';
import { BoardView } from './BoardView';
import { BoardWindowContext, type BoardPerspLink } from './boardWindow';

export interface BoardWindowProps {
  board: Board; persp: BoardPerspLink | null;
  /** 그림을 고르게 하고 바닥에 놓는다 (그만두면 아무 일도 없다) */
  onRough(): void; onUnder(): void;
  /** 어디로 돌아가나 (재료 창에서 열었으면 그 창으로) */
  closeLabel: string; onClose(): void;
}
export function BoardWindow({ board, persp, onRough, onUnder, closeLabel, onClose }: BoardWindowProps) {
  const u = useSyncExternalStore(board.subscribe, board.ui, board.ui); const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const link = useMemo(() => ({ guideSlot: slot, persp }), [slot, persp]);
  const floor = u.under ? 'over' : u.hasBg ? 'rough' : 'blank';
  const pick = (to: typeof floor) => {
    if (to === floor) return;
    if (to === 'over') { onUnder(); return; }
    void board.setUnder(null); if (to === 'rough') { if (!u.hasBg) onRough(); } else if (u.hasBg) board.clearBg();
  };
  return (
    <BaeWindow
      className="bae-pop-board" tool="new" icon={<Pencil size={18} aria-hidden="true" />} title="그림판" onClose={onClose}
      sub={u.under ? '깔아 둔 그림은 보내지 않아요. 내가 그린 선만 러프가 돼요' : '여기서 그린 것이 러프예요'}
      headActions={(
        <>
          <div className="bb-floor" role="group" aria-label="바닥">
            <span className="bae-label" aria-hidden="true">바닥</span>
            <div className="bae-seg">{([['blank', '빈 종이'], ['rough', '러프'], ['over', '만든 그림 위에']] as const).map(([k, name]) => <button key={k} type="button" className="bae-btn bae-btn-s" aria-pressed={floor === k} onClick={() => pick(k)}>{name}</button>)}</div>
          </div>
          <button type="button" className="bae-btn bae-btn-primary bae-btn-s" onClick={onClose}>{closeLabel}</button>
        </>
      )}
    >
      <div className="bb-win">
        <BoardWindowContext.Provider value={link}>
          <BoardView board={board} onPick={onRough} side={<><BoardPreviews board={board} /><div ref={setSlot} className="bae-mt-guideslot" /></>} />
        </BoardWindowContext.Provider>
      </div>
    </BaeWindow>
  );
}
