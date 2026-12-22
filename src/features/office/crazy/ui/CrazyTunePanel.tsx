/** 규칙 조절판(설계 §7.4). 판 옆에 서고, 바꾼 값은 그 자리에서 먹는다. 맨 아래는 '이 판을 인터넷으로 했다면' 의 숫자다. */
import { useEffect, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import type { CrazySkill } from '../bots/brain';
import { CRAZY_NET_LIMITS } from '../crazyNet';
import type { CrazyNetReport } from '../crazyNet';
import type { CrazyArtKey } from '../render/crazyArt';
import { CRAZY_FIXED, CRAZY_TUNE, CRAZY_TUNE_RANGES } from '../rules/tune';
import type { CrazyTuneKey } from '../rules/tune';
import { ITEM } from '../rules/types';
import type { CrazyTune } from '../rules/types';
import { CrazyIcon } from './CrazyPixels';

export const CRAZY_SKILL_NAMES = ['순한 맛', '보통 맛', '매운맛'] as const;
export const CRAZY_ITEM_NAMES: readonly (readonly [item: number, name: string, art: CrazyArtKey])[] = [
  [ITEM.beaker, '비커', 'beaker'], [ITEM.potato, '고구마', 'potato'], [ITEM.poop, '응가', 'poopItem'],
  [ITEM.slipper, '슬리퍼', 'slipper'], [ITEM.mh, '명훈카와', 'mh'], [ITEM.pirate, '해적', 'pirate'],
];
const KNOBS = Object.keys(CRAZY_TUNE_RANGES) as Exclude<CrazyTuneKey, 'puffs'>[];
const MOST = Math.max(CRAZY_FIXED.maxReach, CRAZY_FIXED.maxCap, CRAZY_FIXED.maxSlippers, CRAZY_FIXED.maxPoops);

const shown = (key: Exclude<CrazyTuneKey, 'puffs'>, value: number): string => {
  const { unit } = CRAZY_TUNE_RANGES[key];
  return unit === '%' ? `${Math.round(value * 100)}%` : `${Number(value.toFixed(2))}${unit}`;
};

export interface CrazyTunePanelProps {
  tune: CrazyTune;
  onTune(tune: CrazyTune): void;
  skill: CrazySkill;
  onSkill(skill: CrazySkill): void;
  onGive(items: readonly number[], times: number): void;
  onCloseIn(): void;
  report(): CrazyNetReport;
  onClose(): void;
  /** 마우스로 만지고 손을 떼면 키를 판으로 돌려준다 — 바로 걸어도 막대가 움직이지 않는다. */
  onRelease(): void;
}

export function CrazyTunePanel({ tune, onTune, skill, onSkill, onGive, onCloseIn, report, onClose, onRelease }: CrazyTunePanelProps) {
  const changed = (Object.keys(CRAZY_TUNE) as CrazyTuneKey[]).some((key) => tune[key] !== CRAZY_TUNE[key]);
  const reset = () => { if (changed) onTune({ ...CRAZY_TUNE }); };
  return (
    <aside className="cz-tuner" aria-label="규칙 조절판" onPointerUp={onRelease}>
      <header>
        <h2>규칙 조절판</h2>
        <button type="button" className="cz-close" onClick={onClose} aria-label="조절판 닫기" title="조절판 닫기"><X size={16} /></button>
      </header>
      <div className="cz-tuner-body">
        <section aria-label="바로 해 보기">
          <h3>바로 해 보기</h3>
          <div className="cz-gifts">
            {CRAZY_ITEM_NAMES.map(([item, name, art]) => (
              <button key={item} type="button" onClick={() => onGive([item], 1)} title={`${name} 받기`}><CrazyIcon name={art} />{name}</button>
            ))}
          </div>
          <div className="cz-pair">
            <button type="button" onClick={() => onGive([ITEM.beaker, ITEM.potato, ITEM.poop, ITEM.slipper], MOST)} title="비커 · 고구마 · 응가 · 슬리퍼를 한도까지 받아요">아이템 모두 받기</button>
            <button type="button" onClick={onCloseIn} title="2초 뒤에 바깥 칸부터 방귀가 차올라요">지금부터 조여 오기</button>
          </div>
        </section>
        <section aria-label="연습 상대의 실력">
          <h3>연습 상대</h3>
          <div className="cz-seg" role="group" aria-label="연습 상대의 실력">
            {CRAZY_SKILL_NAMES.map((name, i) => <button key={name} type="button" aria-pressed={skill === i} onClick={() => onSkill(i as CrazySkill)}>{name}</button>)}
          </div>
        </section>
        <section aria-label="규칙">
          <div className="cz-line">
            <h3>규칙</h3>
            <button type="button" className="cz-text-button" aria-disabled={!changed || undefined} onClick={reset}><RotateCcw size={13} aria-hidden="true" />처음 값으로</button>
          </div>
          <p className="cz-hint">바로 먹어요. 이미 놓인 풍선과 이미 갇힌 사람은 처음 정한 시각 그대로예요.</p>
          {KNOBS.map((key) => {
            const { label, min, max, step } = CRAZY_TUNE_RANGES[key], value = tune[key], moved = value !== CRAZY_TUNE[key];
            return (
              <div key={key} className="cz-knob" data-moved={moved || undefined}>
                {key === 'puffGap' && <label className="cz-switch"><input type="checkbox" checked={tune.puffs} onChange={(e) => onTune({ ...tune, puffs: e.target.checked })} />진 사람의 창문 방구</label>}
                <label>
                  <span>{label}</span>
                  <output title={moved ? `처음 값 ${shown(key, CRAZY_TUNE[key])}` : undefined}>{shown(key, value)}</output>
                  <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={shown(key, value)} onChange={(e) => onTune({ ...tune, [key]: Number(e.target.value) })} />
                </label>
              </div>
            );
          })}
        </section>
        <NetReport report={report} />
      </div>
    </aside>
  );
}

const verdict = (n: number, tight: number, limit: number) => (n > limit ? '넘쳐요' : n > tight ? '빠듯해요' : '괜찮아요');

function NetReport({ report }: { report(): CrazyNetReport }) {
  const [now, setNow] = useState(report);
  useEffect(() => { const timer = setInterval(() => setNow(report()), 1000); return () => clearInterval(timer); }, [report]);
  const { second, minute, minutesPerDay: day } = now, { second: a, burst, minute: b } = CRAZY_NET_LIMITS;
  const time = day === null ? '아직 몰라요' : day >= 60 ? `${Math.floor(day / 60)}시간 ${Math.round(day % 60)}분` : `${Math.round(day)}분`;
  return (
    <section aria-label="이 판을 인터넷으로 했다면" className="cz-net">
      <h3>이 판을 인터넷으로 했다면</h3>
      <dl>
        <dt>1초에 가장 많이</dt><dd><b>{second}번</b><small>한도 {a}번, 몰아서 {burst}번 · {verdict(second, a, burst)}</small></dd>
        <dt>1분에 가장 많이</dt><dd><b>{minute}번</b><small>한도 {b}번 · {verdict(minute, b * 0.8, b)}</small></dd>
        <dt>여덟이 하면 하루에</dt><dd><b>{time}</b><small>{day === null ? '10초쯤 움직여 보면 나와요' : '이 빠르기로 할 수 있는 시간'}</small></dd>
      </dl>
      <p className="cz-hint">세기만 하고 아무것도 보내지 않아요. 키를 누르거나 뗄 때마다 한 번으로 세고, 가장 바쁜 사람의 숫자예요.</p>
    </section>
  );
}
