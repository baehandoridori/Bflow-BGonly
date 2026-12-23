/**
 * 고양이 수첩 — 사무실 위쪽의 단추나 고양이의 이름표로 여는 작은 창(설계 5.5 · 5.8). 틀과 닫기(Esc · 닫기 단추 · 바깥 누르기), 포커스는
 * 옆 창들의 것(ui/OfficeBoardPanel.tsx)을 그대로 쓴다.
 *
 * 그림은 부르는 쪽이 그린다. 여기서는 캔버스의 점을 화면의 점에 하나씩 맞추고 비워서 건넨다 — 받은 쪽은 canvas.width · height 안에
 * 도트를 정수 배로 찍기만 하면 뭉개지지 않는다.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { OFFICE_CAT_GIFTS, OFFICE_CAT_LEVELS, OFFICE_CAT_NAME, OFFICE_CAT_STAGES } from '@/shared/officeCat';
import type { OfficeCatTune } from '@/shared/officeCat';
import { useMotionPref } from '@/hooks/useMotionPref';
import { OfficeBoardPanel } from '../../ui/OfficeBoardPanel';
import type { CatFeeling } from '../catDoing';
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
  /** 주인에게만: 조절판의 네 숫자. 주인이 아니면 null. */
  tune: OfficeCatTune | null;
  /** 고양이의 소리를 켜 두었나(이 PC 에서만). */
  loud: boolean;
}

export interface CatBookProps {
  view: CatBookView;
  /** 움직이는 고양이를 이 캔버스에 그린다. 1초에 11장 부르고, 창이 가려져 있으면 쉬고, 움직임 '최소'면 한 장만 부른다(seconds 는 0). 뒤의 벽과 바닥은 깔려 있다. */
  paintCat(canvas: HTMLCanvasElement, seconds: number): void;
  /** 그 사람이 그린 캐릭터의 얼굴을 이 캔버스(작은 정사각형)에 그린다. */
  paintFace(canvas: HTMLCanvasElement, userId: string): void;
  /** 선물 그림. owned 가 거짓이면 윤곽만. */
  paintGift(canvas: HTMLCanvasElement, index: number, owned: boolean): void;
  /** 고양이를 눌렀다: 창을 닫고 그 곁으로 걸어간다(닫기는 부르는 쪽이 한다). */
  onVisit(): void;
  onTidy(): void;
  onLoud(on: boolean): void;
  /** 막대를 놓았을 때 한 번. 놓은 뒤의 막대는 view.tune 을 그대로 보이므로, 부르는 쪽은 먼저 바꾸고 못 적었으면 되돌린다. */
  onTune(next: OfficeCatTune): void;
  onClose(): void;
}

export function CatBook({ view, paintCat, paintFace, paintGift, onVisit, onTidy, onLoud, onTune, onClose }: CatBookProps) {
  const { reduce } = useMotionPref();
  const known = view.memory === 'ready', got = known ? view.gifts.filter((count) => count > 0).length : 0;
  return (
    <OfficeBoardPanel
      title="고양이 수첩" size="small" from={null} reduce={reduce} onClose={onClose}
      actions={<button type="button" className="office-deco-btn office-cat-loud" title="이 PC에서만 바뀌어요" onClick={() => onLoud(!view.loud)}>{view.loud ? <Volume2 size={14} aria-hidden="true" /> : <VolumeX size={14} aria-hidden="true" />}{view.loud ? '소리 끄기' : '소리 켜기'}</button>}
    >
      <div className="office-cat">
        <div className="office-cat-page">
          <div className="office-cat-who">
            <button type="button" aria-label={`${OFFICE_CAT_NAME} 곁으로 가기`} onClick={onVisit}>
              <CatDots paint={paintCat} moving={!reduce} />
              <span>곁으로 가기</span>
            </button>
            <b>{OFFICE_CAT_NAME}</b>
            <p>{MOODS[view.mood]}</p>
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
      </div>
    </OfficeBoardPanel>
  );
}

// ─── 그림 ───

/** 고양이는 1초에 11장 움직인다. */
const FRAME = 1000 / 11;

/** 도트 그림 하나. 크기가 정해졌을 때와 다시 그려질 때 한 장씩, moving 이면 그 사이에도 움직인다(창이 가려지면 멈춘다). */
function CatDots({ paint, moving = false }: { paint(canvas: HTMLCanvasElement, seconds: number): void; moving?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null), size = useRef<ResizeObserverSize | null>(null), now = useRef({ paint, moving, born: 0 });
  now.current.paint = paint; now.current.moving = moving;
  const draw = useCallback(() => {
    const canvas = ref.current, box = size.current, { born } = now.current;
    if (!canvas || !box) return;
    // 크기를 다시 적으면 앞 장이 지워진다.
    canvas.width = box.inlineSize; canvas.height = box.blockSize;
    now.current.paint(canvas, now.current.moving ? (performance.now() - born) / 1000 : 0);
  }, []);
  useEffect(() => {
    now.current.born = performance.now();
    // 화면의 점으로 잰다: 배율(125% · 150%)이 바뀌어도 캔버스의 한 점이 화면의 한 점이다.
    const watch = new ResizeObserver(([entry]) => { [size.current] = entry.devicePixelContentBoxSize; draw(); });
    if (ref.current) watch.observe(ref.current, { box: 'device-pixel-content-box' });
    return () => watch.disconnect();
  }, [draw]);
  useEffect(draw);
  useEffect(() => {
    if (!moving) return undefined;
    let timer = 0;
    const turn = () => { window.clearInterval(timer); if (!document.hidden) timer = window.setInterval(draw, FRAME); };
    turn();
    document.addEventListener('visibilitychange', turn);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', turn); };
  }, [moving, draw]);
  // 크기는 여기서 못 박는다: 칸이 캔버스의 점 수를 따라가면 재서 적을 때마다 커진다.
  return <canvas ref={ref} style={{ width: '100%', aspectRatio: 1 }} aria-hidden="true" />;
}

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
