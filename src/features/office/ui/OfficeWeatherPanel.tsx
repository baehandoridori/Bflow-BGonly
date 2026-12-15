import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronDown, Cloud, CloudRain, Dices, Moon, Snowflake, Sun } from 'lucide-react';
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
  const { minutes, mode, weather } = useSyncExternalStore(subscribeWeather, readWeather);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => shareTerraceWeather(canEdit, window.electronAPI), [canEdit]);
  const toggle = useRef<HTMLButtonElement>(null);
  const now = timeLabel(minutes);
  const Sky = weather === 'sun' && (minutes < 420 || minutes >= 1080) ? Moon : SKIES[weather].Icon;

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener('office:open-weather', show);
    return () => window.removeEventListener('office:open-weather', show);
  }, []);

  useEffect(() => {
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
  }, [open]);

  return (
    <div ref={root} className="office-weather">
      <button type="button" ref={toggle} className="office-weather-toggle" aria-expanded={open}
        aria-label={`테라스 날씨, ${now} ${SKIES[weather].name}`}
        onClick={()=>{setOpen(!open);onSettle()}}>
        <Sky size={15} aria-hidden/><b>{now}</b>{SKIES[weather].name}<ChevronDown size={14}/>
      </button>
      {open && <section className="office-weather-panel" aria-label="테라스 날씨">
        <div className="office-weather-row"><strong>홍대 테라스</strong><span>서울 시간 · {now}</span></div>
        {canEdit&&<div className="office-weather-skies" role="group" aria-label="날씨 선택">
          {(Object.keys(SKIES) as (keyof typeof SKIES)[]).map(key=>{
            const {name,Icon}=SKIES[key];
            return <button type="button" key={key} aria-pressed={mode===key} onClick={()=>{changeWeather({mode:key});onSettle()}}>
              <Icon size={17}/>{name}
            </button>;
          })}
        </div>}
        <p className="office-weather-keys">{mode==='auto'?'서울 시간 기준으로 30분마다 날씨를 정해요.':'사무실 주인이 날씨를 고정했어요.'}</p>
      </section>}
    </div>
  );
}
