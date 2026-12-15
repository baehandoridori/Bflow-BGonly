import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { ChevronDown, Cloud, CloudRain, Dices, Moon, Pin, Snowflake, Sun, Sunrise, Sunset } from 'lucide-react';
import { districtLight } from '../render/terraceSky.js';
import { changeWeather, readWeather, shareTerraceWeather, subscribeWeather } from '../render/terraceWeather';
import './office-weather.css';

const SKIES = {
  auto: { name: '자동', Icon: Dices },
  sun: { name: '맑음', Icon: Sun },
  cloud: { name: '흐림', Icon: Cloud },
  rain: { name: '비', Icon: CloudRain },
  snow: { name: '눈', Icon: Snowflake },
};
function timeLabel(minutes: number) {
  return [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

export function OfficeWeatherPanel({canEdit, onSettle}:{canEdit:boolean; onSettle:()=>void}) {
  const { minutes, live, mode, weather } = useSyncExternalStore(subscribeWeather, readWeather);
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => shareTerraceWeather(canEdit, window.electronAPI), [canEdit]);
  const toggle = useRef<HTMLButtonElement>(null);
  const now = timeLabel(minutes);
  const month = new Date(Date.now() + 9 * 3_600_000).getUTCMonth();
  const { rise, set, n } = districtLight(minutes, weather, month);
  const Sky = weather === 'sun' && n > .5 ? Moon : SKIES[weather].Icon;
  // 일출·노을이 가장 선명한 시각은 렌더러와 같은 월별 기준으로 잡는다.
  const presets = [
    { name: '새벽', Icon: Sunrise, at: Math.floor(rise / 5) * 5 },
    { name: '낮', Icon: Sun, at: 12 * 60 },
    { name: '노을', Icon: Sunset, at: Math.round((set - 12) / 5) * 5 },
    { name: '밤', Icon: Moon, at: 21 * 60 },
  ];
  function fixTime(at: number) {
    if (canEdit && Number.isInteger(at) && at >= 0 && at < 1440 && (live || at !== minutes)) {
      changeWeather({ live: false, minutes: at });
    }
  }

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener('office:open-weather', show);
    return () => window.removeEventListener('office:open-weather', show);
  }, []);

  useEffect(() => {
    if (!open || !canEdit) setTyping(null);
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (root.current?.contains(document.activeElement)) toggle.current?.focus({ preventScroll: true });
      setOpen(false);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape);
    };
  }, [open, canEdit]);

  return (
    <div ref={root} className="office-weather">
      <button type="button" ref={toggle} className="office-weather-toggle" aria-expanded={open}
        aria-label={`테라스 날씨, ${now} ${SKIES[weather].name}${live?'':', 시각 고정'}`}
        title={canEdit ? '테라스 시간과 날씨 조절' : '테라스 시간과 날씨'}
        onClick={event=>{setOpen(!open);if(event.detail)onSettle()}}>
        <Sky size={15} aria-hidden/><b>{now}</b>{!live && <Pin size={12} aria-hidden/>}{SKIES[weather].name}<ChevronDown size={14}/>
      </button>
      {open && <section className="office-weather-panel" aria-label="테라스 날씨"
        onKeyDown={event => {
          if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
          // 포커스를 무대로 되돌린 같은 Enter가 채팅창까지 열지 않게 한다.
          event.preventDefault();
          event.stopPropagation();
          onSettle();
        }}>
        <div className="office-weather-row">
          <strong>홍대 테라스</strong>
          {canEdit ? <input type="time" className="office-weather-time" aria-label="테라스 시각" value={typing ?? now}
            onChange={event => {
              const input = event.currentTarget;
              setTyping(input.value);
              fixTime(input.valueAsNumber / 60_000);
            }}
            onBlur={() => setTyping(null)}/>
          : <span>{live ? '서울 현재 시각' : '시각 고정'} · {now}</span>}
        </div>
        {canEdit && <div className="office-weather-clock" role="group" aria-label="테라스 시간 설정">
          <div className="office-deco-steps">
            <button type="button" className="office-deco-step" aria-pressed={live}
              onClick={event => { if (!live) changeWeather({ live: true }); if (event.detail) onSettle(); }}>서울 현재 시각</button>
            <button type="button" className="office-deco-step" aria-pressed={!live}
              onClick={event => { fixTime(minutes); if (event.detail) onSettle(); }}>시각 고정</button>
          </div>
          <input className="office-weather-range" type="range" min={0} max={1439} step={1} value={minutes}
            aria-label="테라스 시간 슬라이더" aria-valuetext={now}
            style={{'--rise': `${rise / 14.4}%`, '--dusk': `${(set - 12) / 14.4}%`} as CSSProperties}
            onChange={event => fixTime(event.currentTarget.valueAsNumber)}
            onPointerUp={onSettle}/>
          <div className="office-weather-presets">
            {presets.map(({ name, Icon, at }) =>
              <button type="button" key={name} className="office-deco-btn" title={timeLabel(at)} aria-pressed={!live && minutes === at}
                onClick={event => { fixTime(at); if (event.detail) onSettle(); }}>
                <Icon size={14} aria-hidden/>{name}
              </button>
            )}
          </div>
        </div>}
        {canEdit&&<div className="office-weather-skies" role="group" aria-label="날씨 선택">
          {(Object.keys(SKIES) as (keyof typeof SKIES)[]).map(key=>{
            const {name,Icon}=SKIES[key];
            return <button type="button" key={key} className="office-deco-btn" aria-pressed={mode===key}
              onClick={event=>{changeWeather({mode:key});if(event.detail)onSettle()}}>
              <Icon size={17} aria-hidden/>{name}
            </button>;
          })}
        </div>}
        <p className="office-weather-keys">{mode==='auto'?'날씨는 서울 시각 기준 30분마다 바뀌어요.':canEdit?'설정한 시간과 날씨는 모두에게 적용돼요.':'관리자가 날씨를 고정했어요.'}</p>
      </section>}
    </div>
  );
}
