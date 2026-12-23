/** 규칙 조절판(설계 §7.4). 판 옆에 서고, 바꾼 값은 그 자리에서 먹는다. 맨 아래는 '이 판을 인터넷으로 했다면' 의 숫자다. */
import { Fragment, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { RotateCcw, X } from 'lucide-react';
import type { CrazySkill } from '../bots/brain';
import { CRAZY_ITEMS } from '../crazyItems';
import { CRAZY_NET_LIMITS } from '../crazyNet';
import type { CrazyNetReport } from '../crazyNet';
import { CRAZY_FIXED, CRAZY_TUNE, CRAZY_TUNE_RANGES, CRAZY_WEIGHT_MAX, itemShare } from '../rules/tune';
import type { CrazyKnob, CrazyTuneKey } from '../rules/tune';
import { ITEM } from '../rules/types';
import type { CrazyTune } from '../rules/types';
import { Choice } from './CrazyParts';
import { CrazyIcon } from './CrazyPixels';

export const CRAZY_SKILL_NAMES = ['순한 맛', '보통 맛', '매운맛'] as const;
const SKILLS = CRAZY_SKILL_NAMES.map((name, i) => ({ id: i as CrazySkill, name }));
/** 묶음마다의 값: '처음 값으로' 는 그 묶음만 되돌린다. */
const ODDS: readonly CrazyTuneKey[] = ['itemChance', 'weights'], RAIN: readonly CrazyTuneKey[] = ['gifts', 'giftGap', 'giftFrom'];
const RULES = (Object.keys(CRAZY_TUNE) as CrazyTuneKey[]).filter((key) => !ODDS.includes(key) && !RAIN.includes(key));
const KNOBS = (Object.keys(CRAZY_TUNE_RANGES) as CrazyKnob[]).filter((key) => RULES.includes(key));
/** '모두 받기' 로 한도까지 받는 것. 탈것과 골탕은 빼 둔다. */
const ALL = [ITEM.beaker, ITEM.potato, ITEM.slipper, ITEM.boot, ITEM.glove, ITEM.poop];
const MOST = Math.max(CRAZY_FIXED.maxReach, CRAZY_FIXED.maxCap, CRAZY_FIXED.maxSlippers, CRAZY_FIXED.maxHand);

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const percent = (share: number): string => `${share > 0 && share < 0.01 ? (share * 100).toFixed(1) : Math.round(share * 100)}%`;
const shown = (key: CrazyKnob, value: number): string => {
  const { unit } = CRAZY_TUNE_RANGES[key];
  return unit === '%' ? percent(value) : `${Number(value.toFixed(2))}${unit}`;
};

export interface CrazyTunePanelProps {
  tune: CrazyTune;
  onTune(tune: CrazyTune): void;
  /** 재우기인지. 그러면 맛은 연습 상대의 실력이 아니라 거대 명훈카와의 성깔이다. */
  boss: boolean;
  skill: CrazySkill;
  onSkill(skill: CrazySkill): void;
  onGive(items: readonly number[], times: number): void;
  onRain(): void;
  /** 지금부터 조여 오게 한다. 점수전에서는 조여 오지 않으므로 null 이다. */
  onCloseIn: (() => void) | null;
  report(): CrazyNetReport;
  onClose(): void;
  /** 마우스로 만지고 손을 떼면 키를 판으로 돌려준다 — 바로 걸어도 막대가 움직이지 않는다. */
  onRelease(): void;
}

type Tuning = Pick<CrazyTunePanelProps, 'tune' | 'onTune'>;

/** 제목과 '처음 값으로' 가 있는 묶음. */
function Group({ title, keys, note, tune, onTune, children }: Tuning & { title: string; keys: readonly CrazyTuneKey[]; note: string; children: ReactNode }) {
  const moved = keys.filter((key) => !same(tune[key], CRAZY_TUNE[key]));
  const reset = () => { if (moved.length > 0) onTune({ ...tune, ...Object.fromEntries(moved.map((key) => [key, CRAZY_TUNE[key]])) }); };
  return (
    <section aria-label={title}>
      <header>
        <h3>{title}</h3>
        <button type="button" className="cz-quiet" aria-disabled={moved.length === 0 || undefined} onClick={reset}><RotateCcw size={13} aria-hidden="true" />처음 값으로</button>
      </header>
      <p className="cz-note">{note}</p>
      {children}
    </section>
  );
}

/** 막대 하나. off 면 듣지 않는 동안이다. */
function Knob({ id, off, tune, onTune }: Tuning & { id: CrazyKnob; off?: boolean }) {
  const { label, min, max, step } = CRAZY_TUNE_RANGES[id], value = tune[id], moved = value !== CRAZY_TUNE[id];
  return (
    <label className="cz-knob" data-moved={moved || undefined} data-off={off || undefined}>
      <span>{label}</span>
      <output title={moved ? `처음 값 ${shown(id, CRAZY_TUNE[id])}` : undefined}>{shown(id, value)}</output>
      <input type="range" disabled={off} min={min} max={max} step={step} value={value} aria-valuetext={shown(id, value)} onChange={(e) => onTune({ ...tune, [id]: Number(e.target.value) })} />
    </label>
  );
}

function Switch({ id, label, tune, onTune }: Tuning & { id: 'puffs' | 'gifts'; label: string }) {
  return <label className="cz-switch"><input type="checkbox" checked={tune[id]} onChange={(e) => onTune({ ...tune, [id]: e.target.checked })} />{label}</label>;
}

/** 아이템마다의 막대와 지금의 확률. 몫을 바꾸면 모두의 확률이 그 자리에서 달라진다. */
function Odds({ tune, onTune }: Tuning) {
  return (
    <ul className="cz-odds">
      {[...CRAZY_ITEMS].map(([item, { art, name, short = name }]) => {
        const w = tune.weights[item], share = itemShare(tune.weights, item);
        return (
          <li key={item} data-moved={w !== CRAZY_TUNE.weights[item] || undefined} data-off={w === 0 || undefined} title={`${name}: 상자 하나를 터뜨렸을 때 ${percent(tune.itemChance * share)}`}>
            <label>
              <CrazyIcon name={art} /><span>{short}</span>
              <input type="range" min={0} max={CRAZY_WEIGHT_MAX} step={1} value={w} aria-valuetext={percent(share)} onChange={(e) => onTune({ ...tune, weights: tune.weights.map((one, at) => (at === item ? Number(e.target.value) : one)) })} />
              <output>{percent(share)}</output>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

export function CrazyTunePanel({ tune, onTune, boss, skill, onSkill, onGive, onRain, onCloseIn, report, onClose, onRelease }: CrazyTunePanelProps) {
  const tuning = { tune, onTune };
  return (
    <aside className="cz-tuner" aria-label="규칙 조절판" onPointerUp={onRelease}>
      <header>
        <h2>규칙 조절판</h2>
        <button type="button" className="cz-quiet" onClick={onClose} aria-label="조절판 닫기" title="조절판 닫기"><X size={16} /></button>
      </header>
      <div className="cz-tuner-body">
        <section aria-label="바로 해 보기">
          <h3>눌러서 받기</h3>
          <div className="cz-gifts">
            {[...CRAZY_ITEMS].map(([item, { art, name }]) => <button key={item} type="button" onClick={() => onGive([item], 1)} aria-label={`${name} 받기`} title={name}><CrazyIcon name={art} /></button>)}
          </div>
          <div className="cz-trio">
            <button type="button" onClick={() => onGive(ALL, MOST)} title="비커 · 고구마 · 슬리퍼 · 안전화 · 장갑 · 응가를 한도까지 받아요">모두 받기</button>
            <button type="button" onClick={onRain} title="남은 사람마다 하나씩 빈 곳에 아이템이 떨어져요">지금 뿌리기</button>
            <button type="button" aria-disabled={!onCloseIn || undefined} onClick={() => onCloseIn?.()} title={onCloseIn ? '2초 뒤에 바깥 칸부터 방귀가 차올라요' : '점수전에서는 조여 오지 않아요'}>조여 오기</button>
          </div>
        </section>
        <Choice label={boss ? '명훈카와 성깔' : '연습 상대'} options={SKILLS} value={skill} onPick={onSkill} />
        <Group title="빈 곳에 뿌리기" keys={RAIN} note="남은 사람마다 하나씩, 가까운 빈 곳에 떨어져요." {...tuning}>
          <Switch id="gifts" label="상자가 얼마 남지 않으면 뿌리기" {...tuning} />
          <Knob id="giftGap" off={!tune.gifts} {...tuning} />
          <Knob id="giftFrom" off={!tune.gifts} {...tuning} />
        </Group>
        <Group title="아이템이 나올 확률" keys={ODDS} note="하나를 올리면 나머지가 그만큼 줄어요. 뿌려지는 아이템도 같은 확률이에요." {...tuning}>
          <Knob id="itemChance" {...tuning} />
          <Odds {...tuning} />
        </Group>
        <Group title="규칙" keys={RULES} note="바로 먹어요. 이미 놓인 풍선과 이미 갇힌 사람은 처음 정한 시각 그대로예요." {...tuning}>
          {KNOBS.map((key) => (
            <Fragment key={key}>
              {key === 'puffGap' && <Switch id="puffs" label="진 사람의 창문 방구" {...tuning} />}
              <Knob id={key} off={key === 'puffGap' && !tune.puffs} {...tuning} />
            </Fragment>
          ))}
        </Group>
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
        <dt>1초에 가장 많이</dt><dd><b>{second}번</b><small>한도 {a}번, 몰아서 {burst}번. {verdict(second, a, burst)}</small></dd>
        <dt>1분에 가장 많이</dt><dd><b>{minute}번</b><small>한도 {b}번. {verdict(minute, b * 0.8, b)}</small></dd>
        <dt>여덟이 하면 하루에</dt><dd><b>{time}</b><small>{day === null ? '10초쯤 움직여 보면 나와요' : '이 빠르기로 할 수 있는 시간'}</small></dd>
      </dl>
      <p className="cz-note">세기만 하고 아무것도 보내지 않아요. 키를 누르거나 뗄 때마다 한 번으로 세고, 가장 바쁜 사람의 숫자예요.</p>
    </section>
  );
}
