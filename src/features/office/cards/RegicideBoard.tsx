import { useState } from 'react';
import { ChevronRight, RotateCcw, Shield, Swords } from 'lucide-react';
import type { CardProps } from './cardTypes';
import { PlayingCard } from './PlayingCard';
import { SpectatorHands } from './SpectatorHands';
import type { RegicideArm, RegicideState } from './regicide';
import {
  regicideArmed, regicideCounter, regicideGuard, regicideHp, regicideImmune, regicideName, regicidePlan,
  regicideSuits, regicideValue,
} from './regicide';
import './regicide.css';

const suitPowers = ['더미 회복', '카드 뽑기', '피해 2배', '반격 감소'];
const suitNames = ['하트', '다이아', '클럽', '스페이드'];
const court = ['잭', '퀸', '킹'];
const palettes = [
  ['#8b2b45', '#e45562', '#ffd7ce'],
  ['#934124', '#e37e35', '#ffe0a1'],
  ['#135750', '#34a782', '#a4f4d1'],
  ['#48347f', '#9475da', '#dbc4ff'],
];

/** 직접 그린 도트 문장. 문양에 따라 갑옷의 색, 계급에 따라 투구와 왕관이 달라진다. */
function Guardian({card}: {card:number}) {
  const level = card % 13 - 10;
  const [shade, main, light] = palettes[Math.floor(card / 13)];
  return <svg aria-hidden viewBox="0 0 32 32" shapeRendering="crispEdges" className="rg-portrait">
    <path fill={shade} d="M9 7h14v2h3v3h2v8h-2v4h3v3h2v4H1v-4h2v-3h3v-4H4v-8h2V9h3z"/>
    <path fill={main} d="M9 9h14v2h2v2h1v6h-2v3h-3v3h-2v2h-6v-2h-2v-3H8v-3H6v-6h2v-2h1zM3 30v-3h3v-2h3v2h3v3zM20 30v-3h3v-2h3v2h3v3z"/>
    <path fill={light} d="M8 12h3v2H8zM7 14h2v3H7zM5 26h3v1H5zM24 26h3v1h-3z"/>
    <path fill="#30273f" d="M10 14h12v1h2v5h-2v2h-3v2h-6v-2h-3v-2H8v-5h2z"/>
    <path fill="#ffdd8b" d="M10 16h4v3h-3v-1h-1zM18 16h4v2h-1v1h-3z"/>
    <path fill="#fff4c9" d="M11 16h2v2h-2zM19 16h2v2h-2z"/>
    <path fill={light} d="M10 24h3v2h6v-2h3v2h-2v2h-2v2h-4v-2h-2v-2h-2z"/>
    <path fill="#e69a4a" d="M14 26h4v4h-4z"/>
    <path fill="#ffedac" d="M15 26h2v2h-2z"/>
    {level === 0 ? <>
      <path fill={shade} d="M14 10V4h2V2h6v2h3v2h-6v3h-1v3z"/>
      <path fill={main} d="M16 8V4h5v1h-3v3z"/>
      <path fill="#dfc6a3" d="M14 8h4v4h6v2h-7v6h-2v-6H8v-2h6z"/>
      <path fill="#fff4d4" d="M15 9h2v4h-2z"/>
    </> : level === 1 ? <>
      <path fill={light} d="M5 5h2v2h2v1h4V6h2V3h2v3h2v2h4V7h2V5h2v6h-2v2H7v-2H5z"/>
      <path fill={main} d="M14 9h1V7h2v2h1v2h-1v1h-2v-1h-1z"/>
      <path fill="#f4d39a" d="M5 19h2v3H5zM25 19h2v3h-2z"/>
    </> : <>
      <path fill="#9c5933" d="M6 5h3v2h4V5h1V2h4v3h1v2h4V5h3v7h-2v2H8v-2H6z"/>
      <path fill="#ffd773" d="M7 5h2v2h2v2h2V6h2V3h2v3h2v3h2V7h2V5h2v6H7zM9 12h14v1H9z"/>
      <path fill={main} d="M15 8h2v3h-2z"/>
      <path fill="#f8e6bc" d="M11 21h3v-1h4v1h3v2h-2v2h-2v2h-2v-2h-2v-2h-2z"/>
    </>}
  </svg>;
}

function Enemy({state:s, hit}: {state:RegicideState; hit:number}) {
  const enemy = s.castle[0];
  if (!s.castle.length) return <div className="rg-victory">그라니엘 성 탈환</div>;
  const symbol = Math.floor(enemy / 13);
  const hp = regicideHp(s);
  const max = regicideValue(enemy) * 2;
  const guard = regicideGuard(s);
  const immune = regicideImmune(s);
  return <div className="rg-enemy">
    <div key={enemy} className={'rg-boss rg-symbol-' + symbol} aria-label={regicideName(enemy)}>
      <b>{regicideName(enemy).slice(1)}<i>{regicideSuits[symbol]}</i></b>
      <div key={s.damage} className={s.damage ? 'rg-hurt' : ''}><Guardian card={enemy}/></div>
      <strong>{regicideSuits[symbol]}</strong>
    </div>
    <div className="rg-boss-info">
      <div><b>{suitNames[symbol]} {court[enemy % 13 - 10]}</b>
        <span className={'rg-immunity' + (immune < 0 ? ' broken' : '')}>
          {immune < 0 ? '면역 해제' : regicideSuits[symbol] + ' 면역'}
        </span>
      </div>
      <div className="rg-health"><span>체력</span><b>{hp} <small>/ {max}</small></b></div>
      <div role="meter" className="rg-hp" aria-label="적 체력" aria-valuenow={hp} aria-valuemin={0} aria-valuemax={max}>
        <span style={{width: 100 * hp / max + '%'}}/>
        <b style={{width: 100 * Math.max(0, hp - hit) / max + '%'}}/>
      </div>
      <div className="rg-enemy-stats">
        <span><Swords size={15}/> 반격 <b>{regicideCounter(s)}</b></span>
        <span><Shield size={15}/> 보호 <b>{guard}</b></span>
      </div>
    </div>
  </div>;
}

function CardPiles({state:s}: {state: RegicideState}) {
  return <div className="rg-piles">
    <div><div className={'rg-stack' + (s.inn.length ? ' full' : '')}>
      {s.inn.length > 0 && <PlayingCard card={null} small theme="regicide" title="와우산로 여관"/>}
    </div><span>와우산로 여관 <b>{s.inn.length}</b></span></div>
    <div><div className={'rg-stack' + (s.discard.length ? ' full' : '')}>
      {s.discard.length > 0 && <PlayingCard key={s.discard.length} card={s.discard[s.discard.length - 1]} small theme="regicide"/>}
    </div><span>버린 카드 <b>{s.discard.length}</b></span></div>
  </div>;
}

function Castle({state:s}: {state:RegicideState}) {
  const cleared = 12 - s.castle.length;
  return <div className="rg-castle">
    <span>그라니엘 성 <b>{cleared} / 12</b></span>
    <div className="rg-steps">{Array.from({length:12},(_,i)=>
      <i key={i} className={i < cleared ? 'done' : i === cleared ? 'current' : ''}/>)}</div>
    <div className="rg-used" aria-label="낸 카드">
      {!s.table.length ? <span>낸 카드</span> : s.table.slice(-4).map(card=>
        <PlayingCard key={card} card={card} small theme="regicide" title={regicideName(card)}/>)}
      {s.table.length > 4 && <small>+{s.table.length - 4}</small>}
    </div>
  </div>;
}

function cardHint(card: number) {
  const v = regicideValue(card);
  return card >= 52 ? regicideName(card) + ' · 면역을 풀고 동료 선택' :
    regicideName(card) + ' · ' + (v === 1 ? '동물 동료' : '수치 ' + v) + ' · ' + suitPowers[Math.floor(card / 13)];
}

export function RegicideBoard({state:s,seat,names,play}:CardProps<RegicideState>) {
  const [pick, setPick] = useState({ply:-1,seat:-1,mask:0});
  const [arm, setArm] = useState<RegicideArm | null>(null);
  const active = seat >= 0 && s.winners === null && s.turn === seat;
  const choosing = s.phase === 'choose';
  const defending = s.phase === 'defend';
  const mask = active && pick.ply === s.ply && pick.seat === seat ? pick.mask : 0;
  const plan = regicidePlan(s, mask);
  const counter = regicideCounter(s);
  const immune = regicideImmune(s);
  const isJoker = plan.joker && !defending;
  const attack = !defending && !choosing && !!mask && plan.legal;
  const canYield = s.yields < s.players - 1;
  const riskyYield = canYield && regicidePlan(s, 0).fatal;
  const fatal = active && !choosing && !defending && plan.fatal;
  const yieldIdle = !canYield, attackIdle = !mask || !plan.legal;
  const armed = regicideArmed(arm, s, mask);
  const submit = (code:number) => {
    if (!active) return;
    play(code);
    setPick({ply:s.ply, seat, mask:0});
    setArm(null);
  };
  // 한 번 누르면 팀이 지는 수는 첫 누름에 표만 남기고(단추 글이 '한 번 더 누르면 …'으로 바뀐다), 같은 단추를 한 번 더 눌러야 보낸다.
  const press = (act:RegicideArm['act'], risky:boolean, code:number) => {
    if (risky && armed !== act) { setArm({ply:s.ply, phase:s.phase, mask, act}); return; }
    submit(code);
  };
  const pickCard = (i:number) => { setArm(null); setPick({ply:s.ply,seat,mask:mask ^ (1<<i)}); };
  const summary = () => {
    if (!active) return names[s.turn] + (choosing ? ' 님이 다음 동료를 골라요.' : defending ? ' 님이 반격을 막아요.' : ' 님이 공격할 차례예요.');
    if (choosing) return '면역 해제! 다음으로 공격할 동료를 고르세요.';
    if (defending) return '반격 ' + counter + ' · ' + (plan.power < counter ? (counter-plan.power) + '만큼 더 골라요' : '방어 가능');
    if (!mask && riskyYield) return '양보하면 반격을 막을 수 없어 패배해요.';
    if (!mask) return canYield ? '공격할 카드를 고르세요.' : '더는 양보할 수 없어요. 카드를 고르세요.';
    if (!plan.legal) return '한 장, A와 한 장, 또는 같은 숫자끼리 합계 10까지 낼 수 있어요.';
    if (isJoker) return regicideName(plan.cards[0]) + ' · 면역 해제 후 다음 동료 선택';
    if (fatal) return '반격 ' + plan.counter + ' · 이대로 공격하면 패배해요.';
    return ['피해 ' + plan.damage, plan.heal && '회복 ' + plan.heal + '장', plan.draw && '뽑기 ' + plan.draw + '장',
      plan.defeat ? (plan.damage === regicideHp(s) ? '정확히 격파! 아군 합류' : '격파! 한 번 더') : '반격 ' + plan.counter].filter(Boolean).join(' · ');
  };
  return <section className="rg-board" aria-label="그라니엘 성">
    <div className="rg-field">
      <Castle state={s}/>
      <Enemy state={s} hit={attack ? plan.damage : 0}/>
      <CardPiles state={s}/>
    </div>
    <div className="rg-legend" aria-label="문양 효과">
      {suitPowers.map((label,i) => <span key={i} className={'rg-symbol-'+i+(immune===i?' muted':'')}>
        <b>{regicideSuits[i]}</b><span>{label}</span>{immune === i && <em>면역</em>}
      </span>)}
    </div>
    {seat < 0 ? <SpectatorHands state={s} names={names}/> : !choosing ? <div className="rg-hand" aria-label="내 손패">
      {s.hands[seat].map((card,i)=>
        <PlayingCard key={card} card={card} theme="regicide" title={cardHint(card)}
          disabled={!active} selected={!!(mask & (1<<i))}
          onClick={()=>pickCard(i)}/>)}
      {!s.hands[seat].length && <span>손패가 비었어요.</span>}
    </div> : <div className="rg-companions">
      {names.map((name,i) => {
        const details = <><b>{name}</b><span>손패 {s.hands[i].length}장</span></>;
        if (active && choosing) return i === seat ? null :
          <button className="rg-friend" key={i} onClick={()=>submit(i+1)}>{details}<ChevronRight size={14}/></button>;
        return <div key={i} className={'rg-friend' + (i===s.turn?' current':'')}>{details}</div>;
      })}
    </div>}
    <div className={'rg-command' + (defending && active ? ' defense' : fatal ? ' warning' : '')}>
      <span aria-live="polite">{s.winners !== null ? '격파한 적 ' + (12-s.castle.length) + '명 · ' + s.ply + '수 진행' : summary()}</span>
      {active && !choosing && <div className="rg-actions">
        {mask !== 0 && <button title="선택 해제" aria-label="선택 해제" className="rg-clear"
          onClick={()=>{setArm(null);setPick({ply:s.ply,seat,mask:0})}}><RotateCcw size={14}/></button>}
        {!defending && <button aria-disabled={yieldIdle||undefined} aria-pressed={riskyYield ? armed === 'yield' : undefined}
          title={riskyYield?'양보하면 패배해요.':canYield?'공격을 건너뛰고 반격을 받아요.':'모두가 연달아 양보할 수 없어요.'}
          onBlur={()=>{if(armed==='yield')setArm(null)}}
          onClick={()=>{if(yieldIdle)return;press('yield',riskyYield,0)}}>{armed==='yield'?'한 번 더 누르면 양보해요':'양보'}</button>}
        <button className="rg-act" aria-disabled={attackIdle||undefined} aria-pressed={fatal ? armed === 'attack' : undefined}
          onBlur={()=>{if(armed==='attack')setArm(null)}}
          onClick={()=>{if(attackIdle)return;press('attack',fatal,mask)}}>
          {armed==='attack' ? '한 번 더 누르면 공격해요' : defending ? '버리기 '+plan.power+'/'+counter : isJoker ? '광대 내기' : '공격'}<ChevronRight size={15}/>
        </button>
      </div>}
    </div>
  </section>;
}
