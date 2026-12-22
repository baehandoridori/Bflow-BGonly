import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Blocks, Gauge, Grid2X2, MapPin, Monitor, ScanEye, Settings } from 'lucide-react';
import { readOfficeRenderSettings, setOfficeRenderSettings, subscribeOfficeRenderSettings } from '../render/officeRenderSettings';
import { readTerraceQuality, setTerraceQuality, subscribeTerraceQuality, type TerraceMode } from '../render/terraceQualitySetting';
import { terraceRates } from '../render/terracePerformance';
import { DecoHead } from './OfficeDecoKit';
import type { OfficeLightControls } from './OfficeWeatherPanel';
import './office-options.css';

type PanelProps = { onLookout?: () => void; lights?: OfficeLightControls };

function OptionSwitch({ title, hint, checked, onChange }: {
  title: string; hint: string; checked: boolean; onChange: (on: boolean) => void;
}) {
  const hintId = useId();
  return (
    <section>
      <label>{title}
        <input type="checkbox" role="switch" checked={checked} aria-describedby={hintId}
          onChange={event => onChange(event.currentTarget.checked)}/>
      </label>
      <p id={hintId}>{hint}</p>
    </section>
  );
}

function GraphicsOptions({ onLookout }: PanelProps) {
  const { depth, street, focus } = useSyncExternalStore(subscribeOfficeRenderSettings, readOfficeRenderSettings);
  return (
    <>
      <section>
        <h3>테라스 배경</h3>
        <div className="office-deco-steps" role="group" aria-label="테라스 배경">
          <button type="button" className="office-deco-step" aria-pressed={!depth} onClick={() => setOfficeRenderSettings({ depth: false })}>
            <Grid2X2 size={15} aria-hidden/>기본 도트
          </button>
          <button type="button" className="office-deco-step" aria-pressed={depth && !street} onClick={() => setOfficeRenderSettings({ depth: true, street: false })}>
            <Blocks size={15} aria-hidden/>입체 배경
          </button>
          <button type="button" className="office-deco-step" aria-pressed={street} onClick={() => setOfficeRenderSettings({ depth: true, street: true })}>
            <MapPin size={15} aria-hidden/>서교동
          </button>
        </div>
        {street ? <>
          <p>{onLookout ? '난간 정면에서 골목까지 둘러보세요. 실제 테라스 사진 두 장의 구도로도 볼 수 있어요.' : '와우산로23길의 상가와 골목을 도트로 재구성했어요. 테라스에서 난간 너머를 바라보세요.'}</p>
          {onLookout && <button type="button" className="office-lookout-enter" onClick={onLookout}>
            <ScanEye size={16} aria-hidden/>난간에서 보기
          </button>}
        </> : <p>{depth ? '시점을 돌리면 주변 건물의 옆면과 옥상이 입체적으로 보여요.' : '멀리 있는 건물과 하늘을 도트 그림으로 표현해요.'}</p>}
      </section>
      <OptionSwitch title="데크 초점" checked={focus} onChange={focus => setOfficeRenderSettings({ focus })}
        hint="가까이서 볼 때는 배경을 부드럽게 처리해 캐릭터와 테라스가 돋보여요. 멀리서 보면 풍경도 선명해져요."/>
    </>
  );
}

const RATE_NAMES = { auto: '자동', high: '최대', balanced: '균형', eco: '절약' } as const;
const RATE_HINTS: Record<TerraceMode, string> = {
  auto: 'PC가 바쁘면 프레임을 낮추고 여유가 생기면 다시 높여요.',
  high: '걷거나 시점을 바꿀 때 모니터가 지원하는 속도에 맞춰요.',
  balanced: `걷는 동안에도 초당 ${terraceRates.balanced.action}장까지 그려 PC 부담을 줄여요.`,
  eco: '테라스를 오래 켜 둘 때 화면을 덜 자주 그려 PC 부담을 줄여요.',
};

function OptimizationOptions({ lights }: PanelProps) {
  const hintId = useId();
  const { optimized } = useSyncExternalStore(subscribeOfficeRenderSettings, readOfficeRenderSettings);
  const { mode, level } = useSyncExternalStore(subscribeTerraceQuality, readTerraceQuality);
  const { sky, action } = terraceRates[level];
  return (
    <>
      <OptionSwitch title="렌더링 최적화" checked={optimized} onChange={optimized => setOfficeRenderSettings({ optimized })}
        hint="실내와 테라스에서 보이지 않는 면과 반복되는 조명 계산을 줄여요. 해상도와 프레임 설정은 그대로 유지해요."/>
      {lights && <OptionSwitch title="실내 동적 조명" checked={lights.fx} onChange={lights.setFx}
        hint="사무실 불이 꺼졌을 때 빛과 그림자를 그려요. 효과를 끄면 내 화면은 어두워지기만 해요."/>}
      <section>
        <h3>테라스 프레임<span aria-live="polite">{mode === 'auto' && `현재 ${RATE_NAMES[level]}`}</span></h3>
        <div className="office-deco-steps" role="group" aria-label="테라스 프레임" aria-describedby={hintId}>
          {(Object.keys(RATE_NAMES) as TerraceMode[]).map(key =>
            <button type="button" key={key} className="office-deco-step" aria-pressed={mode === key} onClick={() => setTerraceQuality(key)}>
              {RATE_NAMES[key]}
            </button>
          )}
        </div>
        <p id={hintId}>{RATE_HINTS[mode]}</p>
        <dl>
          <div><dt>풍경만 볼 때</dt><dd>초당 최대 {sky}장</dd></div>
          <div><dt>조작할 때</dt><dd>{Number.isFinite(action) ? `초당 최대 ${action}장` : '화면 주사율에 맞춤'}</dd></div>
        </dl>
      </section>
    </>
  );
}

const TABS = [
  { title: '최적화', Icon: Gauge, Content: OptimizationOptions },
  { title: '그래픽', Icon: Monitor, Content: GraphicsOptions },
] as const;

/** 창을 열어도 무대의 크기와 구도는 그대로 둔다. 추가 설정은 위 탭 목록에 등록한다. */
export function OfficeOptions({ onClose, onLookout, lights }: { onClose: () => void } & PanelProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState(0);
  useLayoutEffect(() => {
    const box = dialog.current!;
    box.showModal();
    box.querySelector<HTMLButtonElement>('[aria-selected=true]')?.focus({ preventScroll: true });
    return () => box.close();
  }, []);
  return (
    <dialog ref={dialog} className="office-options" aria-labelledby={id} data-office-keys=""
      onCancel={event => { event.preventDefault(); onClose(); }}
      onKeyDown={event => event.stopPropagation()} onKeyUp={event => event.stopPropagation()}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="office-options-body">
        <DecoHead id={id} title={<><Settings size={17} aria-hidden/>사무실 옵션</>} onClose={onClose}/>
        <div className="office-options-tabs" role="tablist" aria-label="설정 분류" onKeyDown={event => {
          const count = TABS.length;
          const next = event.key === 'ArrowRight' ? (tab + 1) % count : event.key === 'ArrowLeft' ? (tab + count - 1) % count
            : event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : null;
          if (next === null) return;
          event.preventDefault();
          setTab(next);
          event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus();
        }}>
          {TABS.map(({ title, Icon }, index) => (
            <button type="button" role="tab" key={title} id={`${id}-tab-${index}`} aria-controls={`${id}-panel-${index}`}
              aria-selected={tab === index} tabIndex={tab === index ? 0 : -1} onClick={() => setTab(index)}>
              <Icon size={15} aria-hidden/>{title}
            </button>
          ))}
        </div>
        {TABS.map(({ title, Content }, index) =>
          <div role="tabpanel" key={title} id={`${id}-panel-${index}`} aria-labelledby={`${id}-tab-${index}`} hidden={tab !== index}>
            {tab === index && <Content onLookout={onLookout} lights={lights}/>}
          </div>
        )}
        <footer>이 PC에만 적용하고 자동으로 저장해요.</footer>
      </div>
    </dialog>
  );
}
