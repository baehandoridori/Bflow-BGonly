/**
 * 내 자리 화면 — 기존 위젯 대시보드(views/Dashboard)를 사무실 위에 화면 가득 띄우는 틀.
 * 대시보드와 위젯, 배치 파일은 고치지 않는다. 여기서는 감싸기만 한다: 위의 한 줄(돌아가기 단추, 이름, '사무실을 열면 이 화면부터')과
 * 그 아래의 대시보드.
 *
 * - 돌아가기: Esc 또는 단추. 글자를 치는 칸에 포커스가 있거나 대시보드가 띄운 창·메뉴가 열려 있으면 Esc 는 그쪽의 것이다
 *   (그것부터 닫히고, 한 번 더 누르면 사무실로 돌아간다).
 * - 대시보드 안에는 화면에 고정된 배경 그림이 있어서, 이 틀에는 transform 을 걸지 않는다(걸면 그 그림의 기준이 틀 안으로 바뀐다).
 *   틀은 투명도로만 나타나고, '내 자리에서 커지는' 움직임은 따로 둔 테두리(OfficeGrow)가 한다.
 * - F 는 여기서 아무 일도 하지 않는다(위젯이 글자 키를 쓴다). 무대가 이 화면이 열려 있는 동안 키를 받지 않는다.
 * - 내 모니터의 낙서와 쪽지(v1.163.0, ui/OfficeDeskMine.tsx)가 대시보드 위에 얹힌다. Esc 는 그쪽에 먼저 묻는다(크게 읽던 쪽지 · 크게 보던 낙서부터 닫힌다).
 *   낙서도 쪽지도 없으면 아무것도 얹지 않는다.
 */
import { Suspense, lazy, useEffect, useRef } from 'react';
import { loadDashboardView } from '@/views/viewLoaders';
import { isOfficeTextEntry } from '../domain/officeInput';
import type { OfficeScreenRect } from '../render/OfficeStage';
import { OfficeGrow, useOfficeFocusHold } from './OfficeBoardPanel';
import { useOfficeDeskMine } from './OfficeDeskMine';
import type { OfficeDeskMineInput } from './OfficeDeskMine';

// App.tsx 와 같은 길로 받는다 — 이미 받아 둔 묶음이면 바로 뜬다.
const Dashboard = lazy(() => loadDashboardView().then((module) => ({ default: module.Dashboard })));

/** 이 화면 위에 다른 창이나 메뉴가 떠 있는지(대시보드의 위젯이 띄운 것). 있으면 Esc 는 그쪽의 것이다. */
function somethingOpenAbove(frame: HTMLElement | null): boolean {
  if (document.querySelector('[role="dialog"], [aria-modal="true"], [role="menu"]')) return true;
  // 본문 밖(document.body 바로 아래)에 띄운 화면 가득 덮개 — 위젯의 큰 창들이 이렇게 뜬다.
  for (const child of Array.from(document.body.children)) {
    if (child.id === 'root' || !(child instanceof HTMLElement)) continue;
    if (child.matches('.fixed.inset-0') || child.querySelector('.fixed.inset-0')) return true;
  }
  // 틀 안의 덮개(펼친 목록 뒤에 까는 것). 배경 그림처럼 누를 수 없는 것은 세지 않는다.
  return !!frame?.querySelector('.fixed.inset-0:not(.pointer-events-none)');
}

export interface OfficeDeskFrameProps {
  /** 내 캐릭터가 화면에 보이던 자리. 없으면 가운데에서 바로 뜬다. */
  from: OfficeScreenRect | null;
  reduce: boolean;
  /** '사무실을 열면 이 화면부터' 설정. */
  startAtDesk: boolean;
  onStartAtDesk: (next: boolean) => void;
  onClose: () => void;
  /** 내 모니터의 낙서와 쪽지. 없으면(함께 쓰는 사무실이 아니다) null. */
  mine?: OfficeDeskMineInput | null;
}

export function OfficeDeskFrame({ from, reduce, startAtDesk, onStartAtDesk, onClose, mine = null }: OfficeDeskFrameProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const monitor = useOfficeDeskMine(mine);
  const escapeRef = useRef(monitor.escape);
  escapeRef.current = monitor.escape;
  useOfficeFocusHold(frameRef);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.repeat) return;
      if (isOfficeTextEntry(document.activeElement as HTMLElement | null) || somethingOpenAbove(frameRef.current)) return;
      event.preventDefault();
      if (escapeRef.current()) return;
      closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="office-desk-wrap">
      <OfficeGrow from={from} targetRef={frameRef} reduce={reduce} />
      <div ref={frameRef} className="office-desk" role="region" aria-label="내 자리 화면" tabIndex={-1}>
        <header className="office-desk-head">
          <button type="button" className="office-deco-btn office-deco-btn--main" onClick={onClose}>사무실로 돌아가기 <kbd>Esc</kbd></button>
          <h2 title="내 자리에 앉아서 보는 업무 대시보드">내 자리 화면</h2>
          {monitor.tools}
          <label className="office-px-check">
            <input type="checkbox" checked={startAtDesk} onChange={(event) => onStartAtDesk(event.target.checked)} />
            사무실을 열면 이 화면부터
          </label>
        </header>
        <div className="office-desk-body">
          <Suspense fallback={<p className="office-desk-wait" role="status">대시보드를 여는 중…</p>}>
            <Dashboard />
          </Suspense>
          {monitor.layer}
        </div>
      </div>
    </div>
  );
}
