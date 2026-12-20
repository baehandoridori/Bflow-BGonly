import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { ChevronDown, Cloud, CloudFog, CloudLightning, CloudRain, Dices, Flower2, Leaf, Lightbulb, LightbulbOff, Moon, Pin, Snowflake, Sun, Sunrise, Sunset } from 'lucide-react';
import { changeWeather, readWeather, shareTerraceWeather, subscribeWeather, terraceLight } from '../render/terraceWeather';
import './office-weather.css';

const SKIES = {
  auto: { name: '자동', Icon: Dices },
  sun: { name: '맑음', Icon: Sun },
  cloud: { name: '흐림', Icon: Cloud },
  rain: { name: '비', Icon: CloudRain },
  snow: { name: '눈', Icon: Snowflake },
  fog: { name: '안개', Icon: CloudFog },
  storm: { name: '뇌우', Icon: CloudLightning },
  petal: { name: '꽃비', Icon: Flower2 },
  leaf: { name: '낙엽', Icon: Leaf },
};
/** 사무실 불(v1.172.0): 무대가 알려 온 지금과, 바꾸는 길. */
export interface OfficeLightControls {
  /** 실내 불이 꺼져 있다(같이 있는 모두의 것). */
  dark: boolean;
  /** 이 PC 에서 조명 효과(그림자 · 손전등 빛)를 본다. */
  fx: boolean;
  /** 내 손전등이 켜져 있다(불이 꺼지면 저절로 켜진다 — 켜고 끄는 단추는 아직 없다). */
  hand: boolean;
  setDark: (dark: boolean) => void;
  setFx: (on: boolean) => void;
}

function timeLabel(minutes: number) {
  return [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

/**
 * 날씨 창 맨 아래의 한 줄. 고정한 시간과 날씨는 한솔(사무실 주인)이 사무실에 있는 동안만 모두에게 간다 — 한솔이 나가면 다른 사람의 화면은
 * 서울 현재 시각 · 자동 날씨로 돌아간다(render/terraceWeather.ts 의 shareTerraceWeather). live 가 거짓이면 시각을 고정한 것이다.
 */
export function officeWeatherNote(mode: string, live: boolean, canEdit: boolean): string {
  const auto = mode === 'auto';
  if (canEdit) {
    if (auto && live) return '날씨는 서울 시각 기준 30분마다 바뀌어요.';
    return auto
      ? '날씨는 서울 시각 기준 30분마다 바뀌어요. 고정한 시각은 한솔이 접속해 있는 동안 모두에게 적용돼요.'
      : '설정한 시간과 날씨는 한솔이 접속해 있는 동안 모두에게 적용돼요.';
  }
  if (auto) return live ? '날씨는 서울 시각 기준 30분마다 바뀌어요.' : '한솔이 시각을 고정했어요. 날씨는 서울 시각 기준 30분마다 바뀌어요.';
  return live ? '한솔이 날씨를 고정했어요.' : '한솔이 시각과 날씨를 고정했어요.';
}

/**
 * 왼쪽 위의 테라스 시간 · 날씨. hidden 이면 단추와 창을 그리지 않는다(꾸미는 동안 — 테라스 바깥이 그려지지 않아 바꿔도 보이지 않는다). 그래도
 * 패널은 남아 한솔의 날씨를 계속 듣는다(내리면 손님의 화면이 자동 날씨로 돌아간다). ask 가 늘면(꾸미기 패널의 '꾸미기를 끝내고 테라스 시간·날씨
 * 조절' — OfficeView) 보이게 된 다음 창을 연다.
 */
export function OfficeWeatherPanel({canEdit, onSettle, hidden = false, ask = 0, lights}:{canEdit:boolean; onSettle:()=>void; hidden?:boolean; ask?:number; lights?:OfficeLightControls}) {
  const { minutes, live, mode, weather } = useSyncExternalStore(subscribeWeather, readWeather);
  const [open, setOpen] = useState(false);
  // 감추면 열려 있던 창도 닫는다(꾸미기를 시작할 때).
  if (hidden && open) setOpen(false);
  const [typing, setTyping] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => shareTerraceWeather(canEdit, window.electronAPI), [canEdit]);
  const toggle = useRef<HTMLButtonElement>(null);
  const now = timeLabel(minutes);
  // 하늘 · 창가 햇빛과 같은 한 함수(서울의 달도 거기서 센다).
  const { rise, set, n } = terraceLight(minutes, weather);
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

  // 열어 달라는 요청은 보일 때 받는다: 꾸미기가 끝나 단추가 다시 보이는 그림에서 연다.
  const asked = useRef(ask);
  useEffect(() => {
    if (hidden || ask === asked.current) return;
    asked.current = ask;
    setOpen(true);
  }, [ask, hidden]);

  useEffect(() => {
    if (!open || !canEdit) setTyping(null);
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // 이 Esc 는 날씨 창을 닫는 데 썼다고 알린다 — 무대가 같은 Esc 로 든 물건을 내려놓거나 손을 놓지 않게(무대는 막힌 Esc 를 건너뛴다).
      event.preventDefault();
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

  if (hidden) return null;
  return (
    <div ref={root} className="office-weather">
      <div className="office-weather-bar">
        <button type="button" ref={toggle} className="office-weather-toggle" aria-expanded={open}
          aria-label={`테라스 날씨, ${now} ${SKIES[weather].name}${live?'':', 시각 고정'}`}
          title={canEdit ? '테라스 시간과 날씨 조절' : '테라스 시간과 날씨'}
          onClick={event=>{setOpen(!open);if(event.detail)onSettle()}}>
          <Sky size={15} aria-hidden/><b>{now}</b>{!live && <Pin size={12} aria-hidden/>}{SKIES[weather].name}<ChevronDown size={14}/>
        </button>
        {/* 사무실 불(v1.172.0): 한 번 누르면 실내 불을 끄거나 켠다(같이 있는 모두에게). 자세한 것(조명 효과)은 날씨 창 맨 아래. */}
        {lights && <button type="button" className="office-light-toggle" data-dark={lights.dark || undefined}
          aria-label={lights.dark ? '사무실 불 켜기' : '사무실 불 끄기'}
          title={lights.dark ? '사무실 불 켜기 — 같이 있는 모두에게 켜져요' : '사무실 불 끄기 — 같이 있는 모두에게 꺼져요'}
          onClick={event=>{lights.setDark(!lights.dark);if(event.detail)onSettle()}}>
          {lights.dark ? <LightbulbOff size={15} aria-hidden/> : <Lightbulb size={15} aria-hidden/>}
        </button>}
      </div>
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
        <p className="office-weather-keys">{officeWeatherNote(mode, live, canEdit)}</p>
        {lights && <div className="office-weather-light" role="group" aria-label="사무실 불">
          <div className="office-weather-row">
            <strong>사무실 불</strong>
            <div className="office-deco-steps">
              <button type="button" className="office-deco-step" aria-pressed={!lights.dark}
                onClick={event => { if (lights.dark) lights.setDark(false); if (event.detail) onSettle(); }}>켜기</button>
              <button type="button" className="office-deco-step" aria-pressed={lights.dark}
                onClick={event => { if (!lights.dark) lights.setDark(true); if (event.detail) onSettle(); }}>끄기</button>
            </div>
          </div>
          <label className="office-weather-check">
            <input type="checkbox" checked={lights.fx} onChange={event => lights.setFx(event.currentTarget.checked)}/>
            조명 효과 보기(그림자 · 손전등 빛)
          </label>
          <p>
            불은 같이 있는 모두의 실내에서 꺼져요(테라스는 그대로). 조명 효과는 이 PC 에서만 정해요 — 끄면 어둡게만 보여 가벼워요.
            {lights.dark && ' 불이 꺼진 동안에는 손전등이 저절로 켜져요.'}
          </p>
        </div>}
      </section>}
    </div>
  );
}
