/**
 * 고양이 수첩 — 사무실 위쪽의 단추나 고양이의 이름표로 여는 작은 창(설계 5.5 · 5.8 · 8). 틀과 닫기(Esc · 닫기 단추 · 바깥 누르기), 포커스는
 * 옆 창들의 것(ui/OfficeBoardPanel.tsx)을 그대로 쓴다. 갈피는 셋이다: 지금 · 우편(CatPost.tsx) · 일기(CatDiary.tsx — 아기 고양이를 만난 뒤에만).
 * 그림은 부르는 쪽이 그린다(CatDots.tsx).
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { OFFICE_CAT_GIFTS, OFFICE_CAT_LEVELS, OFFICE_CAT_NAME, OFFICE_CAT_STAGES, OFFICE_CAT_TIPS, OFFICE_KITTEN_NAME } from '@/shared/officeCat';
import type { OfficeCatTune } from '@/shared/officeCat';
import { useMotionPref } from '@/hooks/useMotionPref';
import { OfficeBoardPanel } from '../../ui/OfficeBoardPanel';
import type { CatFeeling } from '../catDoing';
import { CatDiary } from './CatDiary';
import type { CatDiaryProps, CatDiaryView } from './CatDiary';
import { CatDots } from './CatDots';
import { CatPost } from './CatPost';
import type { CatPostProps, CatPostView } from './CatPost';
import './office-cat.css';

const MOODS: Readonly<Record<CatFeeling, string>> = { sleepy: '졸림', excited: '신남', bored: '심심함', aloof: '새침함', relaxed: '느긋함' };

export interface CatBookView {
  mood: CatFeeling;
  /** 지금 하는 일 한 줄. 예: "소파에서 자고 있어요" */
  doing: string;
  /** 기억: 읽는 중 · 읽었음 · 불러올 수 없음(그때는 그렇다고 알리고, 기억에서 오지 않는 것은 그대로 보인다). */
  memory: 'loading' | 'ready' | 'off';
  /** 요즘 제일 좋아하는 사람 셋까지(앞이 1등). me 는 나. */
  top: readonly { id: string; name: string; me?: boolean }[];
  /** 나와의 사이(하트 1~5)와 지금 점수 · 다음 사이까지 남은 점수(다섯이면 null). 점수는 숫자로 보이지 않고, 다음 하트가 아래에서부터 차오른다. */
  stage: 1 | 2 | 3 | 4 | 5; points: number; next: number | null;
  /** 오늘 떨어뜨린 물건의 수와, 지금 바닥에 있어서 제자리로 돌릴 수 있는 수(0 이면 단추를 못 누른다). */
  spilled: number; fallen: number;
  /** 선물 여덟 가지마다 받은 수(0 이면 윤곽만). */
  gifts: readonly number[];
  /** 들고 있는 낚싯대의 끝(OFFICE_CAT_TIPS 의 번호). 안 들었으면 null. */
  rod: number | null;
  /** 주인에게만: 조절판의 네 숫자. 주인이 아니면 null. */
  tune: OfficeCatTune | null;
  /** 고양이의 소리를 켜 두었나(이 PC 에서만). */
  loud: boolean;
  /** 아기 고양이가 하는 일의 한마디. 아직 만나지 않았으면 null 이고, 그림도 일기도 없다. */
  kitten: string | null;
  post: CatPostView;
  diary: CatDiaryView;
}

export interface CatBookProps extends Pick<CatPostProps, 'paintWait' | 'paintPost' | 'onDraft' | 'onSend' | 'onTake'>, Pick<CatDiaryProps, 'paintWriter'> {
  view: CatBookView;
  /** 움직이는 고양이를 이 캔버스에 그린다. 1초에 11장 부르고, 창이 가려져 있으면 쉬고, 움직임 '최소'면 한 장만 부른다(seconds 는 0). 뒤의 벽과 바닥은 깔려 있다. */
  paintCat(canvas: HTMLCanvasElement, seconds: number): void;
  /** 아기 고양이도 같다. */
  paintKitten(canvas: HTMLCanvasElement, seconds: number): void;
  /** 그 사람이 그린 캐릭터의 얼굴을 이 캔버스(작은 정사각형)에 그린다. */
  paintFace(canvas: HTMLCanvasElement, userId: string): void;
  /** 선물 그림. owned 가 거짓이면 윤곽만. */
  paintGift(canvas: HTMLCanvasElement, index: number, owned: boolean): void;
  /** 낚싯대의 끝에 다는 것(OFFICE_CAT_TIPS 의 번호). */
  paintLure(canvas: HTMLCanvasElement, tip: number): void;
  /** 고양이(0) · 아기 고양이(1)를 눌렀다: 창을 닫고 그 곁으로 걸어간다(닫기는 부르는 쪽이 한다). */
  onVisit(who: 0 | 1): void;
  /** 일기를 펼쳤다: 그때 읽어 온다. */
  onDiary(): void;
  /** 낚싯대를 골랐다: 그것을 달고 들고 창을 닫는다. 들고 있던 것을 다시 누르면 null(넣는다). */
  onRod(tip: number | null): void;
  onTidy(): void;
  onLoud(on: boolean): void;
  /** 막대를 놓았을 때 한 번. 놓은 뒤의 막대는 view.tune 을 그대로 보이므로, 부르는 쪽은 먼저 바꾸고 못 적었으면 되돌린다. */
  onTune(next: OfficeCatTune): void;
  onClose(): void;
}

const TABS = ['지금', '우편', '일기'] as const;

export function CatBook({ view, onLoud, onClose, onDiary, ...hands }: CatBookProps) {
  const { reduce } = useMotionPref(), [picked, setTab] = useState(0), box = useRef<HTMLDivElement>(null), [low, setLow] = useState(0), reads = useRef(0), id = useId();
  const tabs = view.kitten === null ? TABS.slice(0, 2) : TABS, tab = Math.min(picked, tabs.length - 1), reading = tab === 2;
  useEffect(() => { if (reading) onDiary(); }, [reading]); // eslint-disable-line react-hooks/exhaustive-deps -- 펼친 순간에 한 번
  // 갈피를 넘겨도 창의 키가 줄지 않는다: 줄면 가운데에 놓인 창이 통째로 움직인다. 낮은 창이라 다 보이지 않던 만큼은 치지 않는다(쪽지와 일기가 한눈에 들어오게).
  const tall = () => { const leaf = box.current, body = leaf?.closest('.office-panel-body'), bar = leaf?.previousElementSibling as HTMLElement | null | undefined; return leaf ? Math.min(leaf.offsetHeight, body && bar ? body.clientHeight - bar.offsetHeight : Infinity) : 0; };
  const turn = (next: number) => { setLow(Math.max(low, tall())); setTab(next); if (next === 2 && !reading) reads.current++; };
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = tabs.length - 1, next = event.key === 'ArrowRight' ? (tab === last ? 0 : tab + 1) : event.key === 'ArrowLeft' ? (tab === 0 ? last : tab - 1) : event.key === 'Home' ? 0 : event.key === 'End' ? last : null;
    if (next === null) return;
    event.preventDefault();
    turn(next);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus();
  };
  return (
    <OfficeBoardPanel
      title="고양이 수첩" size="small" from={null} reduce={reduce} onClose={onClose}
      actions={<button type="button" className="office-deco-btn office-cat-loud" title="이 PC에서만 바뀌어요" onClick={() => onLoud(!view.loud)}>{view.loud ? <Volume2 size={14} aria-hidden="true" /> : <VolumeX size={14} aria-hidden="true" />}{view.loud ? '소리 끄기' : '소리 켜기'}</button>}
    >
      <div className="office-cat">
        <div className="office-cat-tabs" role="tablist" aria-label="고양이 수첩의 갈피" onKeyDown={onKey}>
          {tabs.map((name, at) => <button key={name} type="button" role="tab" id={`${id}-tab-${at}`} aria-controls={`${id}-page`} aria-selected={tab === at} tabIndex={tab === at ? 0 : -1} onClick={() => turn(at)}>{name}</button>)}
        </div>
        <div ref={box} key={tab} className="office-cat-leaf" role="tabpanel" id={`${id}-page`} aria-labelledby={`${id}-tab-${tab}`} style={{ minHeight: low || undefined }}>
          {tab === 0 ? <CatToday view={view} reduce={reduce} {...hands} />
            : tab === 1 ? <CatPost view={view.post} moving={!reduce} paintFace={hands.paintFace} paintWait={hands.paintWait} paintPost={hands.paintPost} onDraft={hands.onDraft} onSend={hands.onSend} onTake={hands.onTake} />
              : <CatDiary view={view.diary} moving={!reduce} first={reads.current < 2} paintWriter={hands.paintWriter} />}
        </div>
      </div>
    </OfficeBoardPanel>
  );
}

/** 첫 갈피: 두 마리가 지금 하는 일과 나와의 사이, 낚싯대, 받은 선물. */
function CatToday({ view, reduce, paintCat, paintKitten, paintFace, paintGift, paintLure, onVisit, onRod, onTidy, onTune }: Pick<CatBookProps, 'view' | 'paintCat' | 'paintKitten' | 'paintFace' | 'paintGift' | 'paintLure' | 'onVisit' | 'onRod' | 'onTidy' | 'onTune'> & { reduce: boolean }) {
  const known = view.memory === 'ready', got = known ? view.gifts.filter((count) => count > 0).length : 0;
  return (
    <>
      <div className="office-cat-page">
        <div className="office-cat-who">
          <button type="button" aria-label={`${OFFICE_CAT_NAME} 곁으로 가기`} onClick={() => onVisit(0)}>
            <CatDots paint={paintCat} moving={!reduce} />
            <span>곁으로 가기</span>
          </button>
          <b>{OFFICE_CAT_NAME}</b>
          <p>{MOODS[view.mood]}</p>
          {view.kitten !== null && <>
            <button type="button" className="is-kid" aria-label={`${OFFICE_KITTEN_NAME} 곁으로 가기`} onClick={() => onVisit(1)}>
              <CatDots paint={paintKitten} moving={!reduce} />
              <span>곁으로 가기</span>
            </button>
            <b>{OFFICE_KITTEN_NAME}</b>
            <p>{view.kitten}</p>
          </>}
        </div>
        <dl className="office-cat-facts">
          <div>
            <dt>지금</dt>
            <dd>{view.doing}</dd>
          </div>
          {view.memory === 'off' ? <div><dt>기억</dt><dd className="is-soft"><span role="status">지금은 기억을 불러올 수 없어요</span></dd></div> : <>
            <div>
              <dt>요즘 제일 좋아하는 사람</dt>
              {known && view.top.length === 0 ? <dd className="is-soft">아직 아무하고도 친하지 않아요</dd> : (
                <dd>
                  <ol className="office-cat-top" aria-busy={!known}>
                    {known ? view.top.slice(0, 3).map(({ id, name, me }, at) => (
                      <li key={id}><CatDots paint={(canvas) => paintFace(canvas, id)} /><span><b>{at + 1}</b> {me ? '나' : name}</span></li>
                    )) : [0, 1, 2].map((at) => <li key={at}><i /></li>)}
                  </ol>
                </dd>
              )}
            </div>
            <div>
              <dt>나와는</dt>
              <dd>{known ? <CatBond stage={view.stage} points={view.points} next={view.next} /> : <><CatHearts full={0} /><span className="is-soft" role="status">기억을 읽는 중이에요…</span></>}</dd>
            </div>
          </>}
          <div>
            <dt>오늘 떨어뜨린 물건</dt>
            <dd className="office-cat-spilled">
              <span>{view.spilled}개</span>
              <button type="button" className="office-deco-btn" aria-disabled={view.fallen === 0} title={view.fallen === 0 ? '지금 바닥에 있는 물건이 없어요' : undefined}
                onClick={() => { if (view.fallen > 0) onTidy(); }}>모두 제자리로</button>
            </dd>
          </div>
        </dl>
      </div>
      <section className="office-cat-rods">
        <h3>낚싯대</h3>
        <p>{view.rod === null ? '끝에 달 것을 고르면 바로 들어요' : '다시 누르면 넣어요'}</p>
        <div>
          {OFFICE_CAT_TIPS.map(({ key, name }, at) => (
            <button key={key} type="button" aria-pressed={view.rod === at} onClick={() => onRod(view.rod === at ? null : at)}>
              <CatDots paint={(canvas) => paintLure(canvas, at)} />
              {name}
            </button>
          ))}
        </div>
      </section>
      {/* 선물의 이름은 칸 위의 한 자리에 뜬다(칸 밑에 적으면 '지우개 조각'이 옆 칸을 덮는다). 마우스를 올린 것만 보이고, 읽어 주는 프로그램에는 모두 읽힌다. */}
      <section className="office-cat-gifts">
        <h3>받은 선물</h3>
        {known && <p>{got} / {OFFICE_CAT_GIFTS.length}</p>}
        <ul>
          {OFFICE_CAT_GIFTS.map(({ key, name }, at) => {
            const count = known ? view.gifts[at] ?? 0 : 0;
            return (
              <li key={key} data-got={count > 0 || undefined}>
                <CatDots paint={(canvas) => paintGift(canvas, at, count > 0)} />
                {known && <span>{count > 0 ? `${name} ${count}개` : '아직 못 받았어요'}</span>}
              </li>
            );
          })}
        </ul>
      </section>
      {view.tune && <CatOften tune={view.tune} onTune={onTune} />}
    </>
  );
}

// ─── 나와의 사이 ───

/** 도트 하트(7×7): o 테두리 · a 속 · b 빛. */
const HEART = ['.oo.oo.', 'obaoaao', 'oaaaaao', 'oaaaaao', '.oaaao.', '..oao..', '...o...'];
const COUNTS = ['하나', '둘', '셋', '넷', '다섯'];

/** 하트 다섯 칸. full 칸은 다 찼고, 그다음 칸은 아래에서부터 rows 줄만 찼다. 아직 모르면(full 0) 빈 칸만 보이고 읽어 주지 않는다. */
function CatHearts({ full, rows = 0 }: { full: number; rows?: number }) {
  return (
    <svg className="office-cat-hearts" viewBox="0 0 43 7" width={86} height={14} shapeRendering="crispEdges" {...(full ? { role: 'img', 'aria-label': `하트 다섯 칸 가운데 ${COUNTS[full - 1]}` } : { 'aria-hidden': true })}>
      {[0, 1, 2, 3, 4].map((at) => {
        const lit = at < full ? 7 : at === full ? rows : 0;
        return (
          <g key={at} transform={`translate(${at * 9})`}>
            {HEART.map((row, y) => [...row].map((dot, x) => dot !== '.' && <rect key={`${x}${y}`} x={x} y={y} width={1} height={1} className={`is-${dot}`} opacity={y >= 7 - lit ? undefined : 0.2} />))}
          </g>
        );
      })}
    </svg>
  );
}

/** 나와의 사이: 하트와 이름. 다음 사이의 이름은 알려 주지 않는다. */
function CatBond({ stage, points, next }: Pick<CatBookView, 'stage' | 'points' | 'next'>) {
  const { name, points: from } = OFFICE_CAT_STAGES[stage - 1], came = points - from;
  return (
    <>
      <CatHearts full={stage} rows={next === null ? 0 : Math.min(6, Math.floor((7 * came) / (came + next)))} />
      {name}
      {next !== null && <small>조금 더 놀아 주면 달라져요</small>}
    </>
  );
}

// ─── 얼마나 자주 ───

const OFTEN = ['툭툭', '우당탕탕', '수족관 앞', '테라스'] as const;

/** 주인에게만 보이는 네 막대. 끄는 동안에는 이 안에서만 움직이고, 놓았을 때(마우스를 떼거나 키를 떼거나 칸을 떠날 때) 달라진 것이 있으면 한 번 알린다. */
function CatOften({ tune, onTune }: { tune: OfficeCatTune; onTune(next: OfficeCatTune): void }) {
  const [open, setOpen] = useState(false), [held, setHeld] = useState<OfficeCatTune | null>(null), box = useRef<HTMLDivElement>(null), id = useId();
  // 낮은 창에서는 펼친 것이 창 아래로 넘친다: 펼치자마자 보이게 내린다.
  useEffect(() => { if (open) box.current?.scrollIntoView({ block: 'nearest' }); }, [open]);
  const shown = held ?? tune;
  const move = (at: number, level: number) => { const next: [number, number, number, number] = [...shown]; next[at] = level; setHeld(next); };
  const settle = () => {
    if (!held) return;
    setHeld(null);
    if (held.some((level, at) => level !== tune[at])) onTune(held);
  };
  return (
    <section className="office-cat-often">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>얼마나 자주<i aria-hidden="true" /></button>
      {open && (
        <div ref={box} id={id} onPointerUp={settle} onKeyUp={settle} onBlur={settle}>
          {OFTEN.map((name, at) => (
            <label key={name} data-off={shown[at] === 0 || undefined}>
              <span>{name}</span>
              <input type="range" min={0} max={4} step={1} value={shown[at]} aria-label={name} aria-valuetext={OFFICE_CAT_LEVELS[shown[at]]} style={{ '--at': shown[at] / 4 } as CSSProperties}
                onChange={(event) => move(at, Number(event.currentTarget.value))} />
              <output>{OFFICE_CAT_LEVELS[shown[at]]}</output>
            </label>
          ))}
          <p>바꾸면 다음 10분부터 모두에게 똑같이 바뀌어요.</p>
        </div>
      )}
    </section>
  );
}
