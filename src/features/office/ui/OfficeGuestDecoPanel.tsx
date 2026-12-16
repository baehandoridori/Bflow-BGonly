/**
 * 손님의 꾸미기 패널(v1.164.0) — '직접 그린 그림'만 있다: 새 그림(세워 두기 · 바닥에 깔기, 1×1~2×2) 그리기 · 고치기 · 지우기, 그림을 눌러 놓기,
 * 고른 것 돌리기(R) · 지우기(Del). 사무실의 꾸미기 패널(ui/OfficeDecoPanel.tsx)과 같은 모양 · 같은 부품이고, 새 장식은 없다.
 * 놓은 것 · 그린 것은 모두에게 보인다(useOfficeGuestDeco.tsx 가 저장한다).
 */
import { useCallback, useState, useSyncExternalStore } from 'react';
import type { OfficeArtStore } from '../domain/officeArtStore';
import type { OfficeDecoStore } from '../domain/officeDecoStore';
import { officeArtOfKey, officeFurniture } from '../domain/officeFurniture';
import { officeGuestArtKey } from '../domain/officeGuestDeco';
import { OFFICE_DECO_DRAW_PANEL, OFFICE_DECO_PANEL } from '../domain/officePanelSize';
import type { OfficePanelSize } from '../domain/officePanelSize';
import { OfficeArtDraw, OfficeArtSection } from './OfficeArtSection';
import { OfficeSettleContext } from './OfficeDecoBits';
import { DecoActions, DecoGroup, DecoHead, DecoHelp, DecoPicked } from './OfficeDecoKit';
import { OfficePanelFitContext, OfficePanelGrip, OfficePanelSizeButton, useOfficePanelSizing } from './OfficePanelSize';

export function OfficeGuestDecoPanel({ store, art, me, onSettle, size, onSize }: {
  store: OfficeDecoStore; art: OfficeArtStore; me: string; onSettle: () => void; size: OfficePanelSize; onSize: (next: OfficePanelSize) => void;
}) {
  const { deco, edit } = useSyncExternalStore(store.subscribe, store.getState);
  const arts = useSyncExternalStore(art.subscribe, () => art.getState().arts);
  const [drawing, setDrawing] = useState<{ id: string; fresh: boolean } | null>(null);
  const endDrawing = useCallback(() => { setDrawing(null); onSettle(); }, [onSettle]);
  const kindOf = useCallback((id: string) => officeGuestArtKey(me, id), [me]);
  const sizing = useOfficePanelSizing({ size, onSize, spec: drawing ? OFFICE_DECO_DRAW_PANEL : OFFICE_DECO_PANEL });
  const selected = edit.selectedId ? deco.layout.props.find((prop) => prop.id === edit.selectedId) ?? null : null;
  // 이름: 놓는 중이면 놓을 그림, 아니면 고른 것.
  const kind = edit.place || selected?.kind || '', piece = kind ? arts.find((one) => one.id === officeArtOfKey(kind)) ?? null : null;
  const template = kind ? officeFurniture(kind) : null;
  const canRotate = !!template && store.canRotate(kind);
  const name = piece ? `${store.placeName(kind)} ${piece.tw}×${piece.th}칸${edit.place ? ' (놓는 중)' : ''}` : '없음';

  if (drawing) {
    return (
      <OfficePanelFitContext.Provider value={sizing.fit}>
        <OfficePanelGrip sizing={sizing} />
        <aside className={sizing.className('office-deco office-deco--wide')} style={sizing.style} aria-label="꾸미기">
          <OfficeArtDraw store={store} art={art} id={drawing.id} fresh={drawing.fresh} note="" onDone={endDrawing} kindOf={kindOf} tools={<OfficePanelSizeButton sizing={sizing} />} />
        </aside>
      </OfficePanelFitContext.Provider>
    );
  }

  return (
    <OfficeSettleContext.Provider value={onSettle}>
      <OfficePanelFitContext.Provider value={sizing.fit}>
        <OfficePanelGrip sizing={sizing} />
        <aside className={sizing.className('office-deco')} style={sizing.style} aria-label="꾸미기">
          <DecoHead id="office-deco-title" title="꾸미기"><OfficePanelSizeButton sizing={sizing} /></DecoHead>
          <DecoGroup id="office-guest-art-title" title={`직접 그린 그림 · 3D 가구 ${arts.length}/${art.maxArts}`}>
            <OfficeArtSection id="office-guest-art" store={store} art={art} note="" onDraw={(id, fresh) => setDrawing({ id, fresh })} kindOf={kindOf} />
          </DecoGroup>
          <DecoGroup id="office-deco-selected" title="고른 그림">
            <DecoPicked name={name}>
              <DecoActions>
                <button type="button" className="office-deco-btn" aria-disabled={!canRotate} onClick={() => { if (canRotate) store.rotate(); }}>돌리기 <kbd>R</kbd></button>
                <button type="button" className="office-deco-btn" aria-disabled={!selected} onClick={() => { if (selected) store.removeSelected(); }}>지우기 <kbd>Del</kbd></button>
              </DecoActions>
            </DecoPicked>
            <DecoHelp>내가 그린 그림만 놓고 옮길 수 있어요. 놓은 그림은 사무실의 모두에게 보여요.</DecoHelp>
          </DecoGroup>
        </aside>
      </OfficePanelFitContext.Provider>
    </OfficeSettleContext.Provider>
  );
}
