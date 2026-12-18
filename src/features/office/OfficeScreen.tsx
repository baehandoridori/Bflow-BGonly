/**
 * 본 창의 사무실 자리(v1.169.0). 사무실 새 창이 열려 있으면 사무실 대신 안내를 띄운다 — 사무실은 한 번에 한 창에서만 돈다
 * (electron/officeWindow.ts: 둘이 함께 돌면 같은 계정의 배치 · 그림 파일을 번갈아 덮어쓰고, 실시간 통로에 내가 둘로 걷는다).
 * 새 창이 닫히면 여기서 사무실이 다시 열린다. 새 창의 본문은 views/WidgetPopup.tsx 가 OfficeView 를 바로 그린다.
 */
import OfficeView from './OfficeView';
import { closeOfficeWindow, openOfficeWindow, useOfficeWindowOpen } from './officeWindowState';
import './office.css';

export default function OfficeScreen() {
  const elsewhere = useOfficeWindowOpen();
  // 묻는 동안(아주 잠깐)은 빈 자리 — 사무실을 그렸다가 바로 치우지 않게.
  if (elsewhere === null) return <section className="office-view" aria-label="사무실" />;
  if (!elsewhere) return <OfficeView />;
  return (
    <section className="office-view office-elsewhere" aria-label="사무실">
      <div className="office-elsewhere-card" role="status">
        <p className="office-elsewhere-title">사무실이 새 창에 열려 있어요</p>
        <p className="office-elsewhere-text">사무실은 한 번에 한 창에서만 열려요.<br />이 창에서 보려면 &lsquo;여기서 보기&rsquo;를 눌러 주세요. 새 창은 닫혀요.</p>
        <div className="office-elsewhere-actions">
          <button type="button" className="office-deco-btn office-deco-btn--main" onClick={openOfficeWindow}>새 창으로 가기</button>
          <button type="button" className="office-deco-btn" onClick={closeOfficeWindow}>여기서 보기</button>
        </div>
      </div>
    </section>
  );
}
