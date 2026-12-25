// 만들기 창들 (재료 창 · 그림체 기준 창 · 부품 자르기 창 · 그림 고치기 창 · 노이즈 제거 창 · 4K로 키우기 창 · 다른 각도로 창 · 레이어로 나누기 창).
// 창은 한 번에 하나 (14d 1장). 그림 고르는 창(pick/)만 그 위에 겹쳐 뜬다. 상태는 useBaeMake · useBaeTools · useBaeUpscale · useBaeAngle, 글자는 baeViewModel.
import { useEffect, useMemo, useState } from 'react';
import { BAE_STRIP_SRC, baeBoard, baeReswatch, baeWorking, useBaeMake } from './useBaeMake';
import { useBaeJobs } from './useBaeJobs';
import { useBaeTools } from './useBaeTools';
import { benchUsual, materialProps, perspLink, styleEntries, stylePlaceHint } from './baeViewModel';
import { pickAngleBase, pickAngleRoom, pickRough, pickUnder } from './pickFor';
import { useBaeStore } from '../useBaeStore';
import { MaterialWindow } from '../windows/MaterialWindow';
import { StyleWindow } from '../windows/StyleWindow';
import { PartsWindow } from '../windows/PartsWindow';
import { ImageEditWindow } from '../windows/ImageEditWindow';
import { DenoiseWindow } from '../windows/DenoiseWindow';
import { UpscaleWindow } from '../windows/UpscaleWindow';
import { useBaeUpscale } from './useBaeUpscale';
import { BoardView } from '../make/board';
import { BoardWindow } from '../make/board/BoardPopup';
import { PickLayer } from '../pick/PickLayer';
import { Maximize2 } from 'lucide-react';
import { toast } from 'sonner';
import { AngleWindow } from '../windows/AngleWindow';
import { LayersWindow } from '../windows/LayersWindow';
import { previewAngleDepth } from '../angle/previewAngle';
import { unavailableLayersGateway } from '../layers/layersApi';
import { baeModels } from '../modelAccess';
import { BAE_LAYERS_PREVIEW_TEXT, baeToolsPreview } from '../angleAccess';
import { useBaeAngle, baeAngleOfPick, baeAngleResolve } from './useBaeAngle';
import type { BaeJob } from '@/shared/bae/jobs';
import type { BaeUsual } from '../make/usual';

/** 테스트 모드의 레이어 통로: 흉내가 없어서 일을 시키면 안내 글로 실패한다 (창은 뜬다). 창이 다시 그려져도 같은 것. */
let layersPreviewGw: ReturnType<typeof unavailableLayersGateway> | null = null;
const previewLayers = () => (layersPreviewGw ??= unavailableLayersGateway(BAE_LAYERS_PREVIEW_TEXT));

/** startedAt 부터 흐른 초 (켜 둔 동안만 1초마다). */
export function useSeconds(startedAt: number | null, on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on || startedAt == null) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [on, startedAt]);
  return startedAt == null ? 0 : Math.max(0, Math.round((now - startedAt) / 1000));
}

/** 보통 걸리는 시간과 돈. 크기 · 품질 · 모델을 바꾸거나 기록이 늘 때만 다시 셈한다. */
export function useBenchUsual(rows: readonly BaeJob[], rate: number): BaeUsual {
  const pick = useBaeMake((s) => `${s.tier} ${s.quality} ${s.imageModel ?? ''}`);
  return useMemo(() => benchUsual(rows, rate), [rows, rate, pick]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function BaeMakeLayer() { return <><MakeWindows /><PickLayer /></>; }

function MakeWindows() {
  const s = useBaeMake();   // 창 · 재료 · 작업이 바뀌면 다시 그린다
  const tools = useBaeTools();
  const upscale = useBaeUpscale();
  const ag = useBaeAngle();
  const settings = useBaeStore();
  const rate = Number((settings.row('prices')?.value as { krwPerUsd?: unknown } | undefined)?.krwPerUsd) || 1400;

  if (s.win === 'imgedit' && s.imgEdit) {
    const at = s.imgEdit;
    const i = at.kind === 'ref' ? s.refs.findIndex((r) => r.id === at.id) : s.bases.findIndex((b) => b.id === at.id);
    const pic = i < 0 ? null : at.kind === 'ref' ? { src: s.refs[i].src, note: s.refs[i].note, parts: 0 } : { src: s.bases[i].src, note: s.bases[i].note, parts: s.bases[i].parts.length };
    if (pic) {
      const name = `${at.kind === 'ref' ? '참고 그림' : '기준 배경'} ${i + 1}${pic.note.trim() ? ` (${pic.note.trim().slice(0, 24)})` : ''}`;
      return <ImageEditWindow key={`${at.kind}:${at.id}`} kind={at.kind} label={name} src={pic.src} parts={pic.parts} onApply={s.applyImgEdit} onClose={s.backFromImgEdit} />;
    }
  }
  // 그림 고치기 창에서 고치던 그림이 빠졌으면 재료 창으로 (빈 화면이 되지 않게)
  if (s.win === 'material' || s.win === 'imgedit') {
    return <MaterialWindow {...materialProps({ onAddRefs: (files) => { void s.addRefs(files); }, isAdmin: settings.access.isAdmin, usual: benchUsual(useBaeJobs.getState().rows, rate) })}
      board={<BoardView board={baeBoard()} onPick={() => { void pickRough(); }} end={<button type="button" className="bae-btn bae-btn-ghost bae-btn-s" title="러프만 크게 그려요. 닫으면 재료 창으로 돌아와요" onClick={s.openBoard}><Maximize2 size={14} aria-hidden="true" />크게 열기</button>} />} />;
  }
  if (s.win === 'board') {
    return (
      <BoardWindow
        board={baeBoard()} persp={perspLink()} onRough={() => { void pickRough(); }} onUnder={() => { void pickUnder(); }}
        closeLabel={s.boardBack ? '재료로 돌아가기' : '다 그렸어요'} onClose={s.closeBoard}
      />
    );
  }
  if (s.win === 'parts' && s.bases.length) {
    return (
      <PartsWindow
        bases={s.bases} at={s.partsAt} onTab={(i) => s.set('partsAt', i)}
        onParts={s.setParts} onSwatches={s.setSwatches} onSwatchReset={s.resetSwatches} onPartsSettled={baeReswatch} onDone={s.backFromParts}
      />
    );
  }
  if (s.win === 'denoise' && tools.dn) {
    const d = tools.dn;
    return (
      <DenoiseWindow
        label={d.label} w={d.w} h={d.h} sourceSrc={d.sourceUrl} cleanSrc={d.cleanUrl} on={d.on} busy={d.busy ? d.step || '지우는 중' : ''} sec={d.sec}
        onToggle={() => { void tools.toggleDenoise(); }} onReplace={(f) => { void tools.openDenoise({ blob: f, label: f.name }); }} onClose={tools.closeDenoise}
      />
    );
  }
  if (s.win === 'upscale' && upscale.up) {
    return (
      <UpscaleWindow
        up={upscale.up} onMode={upscale.setMode} onRun={() => { void upscale.run(); }} onAgain={upscale.again} onSave={() => { void upscale.save(); }}
        onReplace={(f) => { void upscale.open({ blob: f, label: f.name }); }} onClose={upscale.close}
      />
    );
  }
  if (s.win === 'angle' && ag.target) {
    const preview = baeToolsPreview();
    const models = settings.row('models')?.value as { pdModel?: unknown } | undefined;
    const pd = (settings.row('prices')?.value as { pd?: Record<string, unknown> } | undefined)?.pd;
    const price = pd && typeof models?.pdModel === 'string' ? pd[models.pdModel] : null;
    const busy = !!s.job && baeWorking(s.job);
    return (
      <AngleWindow
        target={ag.target} resolveResult={baeAngleResolve} tier={s.tier} krwPerUsd={rate}
        onPickBase={(now) => pickAngleBase(now).then((p) => p && baeAngleOfPick(p))}
        onPickRoom={(o) => pickAngleRoom(o.base, o.have, o.left).then((l) => Promise.all(l.map(baeAngleOfPick)))}
        pdPrice={Array.isArray(price) && price.length === 2 ? [Number(price[0]), Number(price[1])] : null}
        {...(preview ? { depth: previewAngleDepth, depthReady: async () => true } : {})}
        busy={busy} error={ag.error || undefined} toast={(m) => toast(m)}
        onDraw={ag.drawAngle} onClose={ag.closeAngle}
      />
    );
  }
  if (s.win === 'layers' && ag.layers) {
    const preview = baeToolsPreview();
    const { seq, ...picture } = ag.layers;
    return (
      <LayersWindow
        key={seq} picture={picture} krwPerUsd={rate} onClose={ag.closeLayers}
        {...(preview ? { gateway: previewLayers(), modelGateway: baeModels() } : {})}
      />
    );
  }
  if (s.win === 'style') {
    return (
      <StyleWindow
        stripSrc={BAE_STRIP_SRC}
        mode={s.styleMode}
        onMode={s.setStyleMode}
        entries={styleEntries()}
        onPick={s.togglePick}
        backTo={s.styleBack === 'material' ? (s.kind === 'same' || s.bases.length ? '같은 장소 다른 컷' : '새 배경 만들기') : null}
        placeHint={stylePlaceHint()}
        onBack={s.backFromStyle}
        onClose={s.closeWin}
      />
    );
  }
  return null;
}
