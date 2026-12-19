/**
 * 내 캐릭터 보관 하나(옷장 · 동작 · 시선 · 기록)가 어디에 저장되는지의 한 줄과, 계정과 맞추다 생긴 물음 · 남긴 한 벌의 알림
 * (v1.170.0 — domain/officeKitSync.ts). 단추는 둘뿐이다: 다를 때 어느 쪽을 쓸지 고르기, 바뀐 뒤 남긴 것으로 되돌리기.
 */
import type { OfficeKitPart } from '@/shared/officeKit';
import { officeKitBoard, officeKitLine, officeKitWhat } from '../domain/officeKitSync';
import { useOfficeKitView } from './useOfficeKit';

/** 그 갈래의 저장 위치 한 줄(문장 하나 — 다른 안내 글 뒤에 이어 붙인다). */
export function useOfficeKitLine(part: OfficeKitPart): string {
  return officeKitLine(useOfficeKitView(), part);
}

/** 계정과 맞추다 생긴 물음 · 남긴 한 벌. 없으면 아무것도 그리지 않는다. */
export function OfficeKitAsk({ part }: { part: OfficeKitPart }) {
  const view = useOfficeKitView();
  const sync = officeKitBoard.sync();
  const what = officeKitWhat(part), kept = view.kept.find((item) => item.part === part);
  if (!sync) return null;
  if (view.ask.includes(part)) {
    return (
      <div className="office-deco-note office-char-fail" role="status">
        <span>{`계정의 ${what}과 이 PC의 ${what}이 달라요. 고르지 않은 쪽은 이 PC에 한 벌 남겨 둬요.`}</span>
        <button type="button" className="office-deco-btn" onClick={() => { void sync.choose(part, 'account'); }}>계정의 것 쓰기</button>
        <button type="button" className="office-deco-btn" onClick={() => { void sync.choose(part, 'pc'); }}>이 PC의 것 올리기</button>
      </div>
    );
  }
  if (!kept) return null;
  return (
    <div className="office-deco-note office-char-fail" role="status">
      <span>{kept.from === 'pc'
        ? `다른 PC에서 고친 ${what}으로 바뀌었어요. 이 PC에 있던 것은 한 벌 남겨 두었어요.`
        : `이 PC의 ${what}을 계정에 올렸어요. 계정에 있던 것은 이 PC에 한 벌 남겨 두었어요.`}</span>
      <button type="button" className="office-deco-btn" onClick={() => { void sync.restore(part); }}>남긴 것으로 되돌리기</button>
      <button type="button" className="office-deco-btn" onClick={() => sync.dismiss(part)}>알겠어요</button>
    </div>
  );
}
