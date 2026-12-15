/**
 * 내 자리 화면 위의 내 모니터(v1.163.0) — 내 책상의 모니터에 걸린 낙서와 붙은 쪽지를 대시보드 위에 보인다(ui/OfficeDeskFrame.tsx 가 부른다).
 *
 * - 낙서가 있으면 화면을 열 때 먼저 그 낙서가 화면을 덮는다('○○ 님이 그림 · 언제'). '접기'를 누르면 오른쪽 아래의 작은 그림이 되고, 그것을 누르면
 *   다시 크게 본다. 지우기는 책상 창과 같은 규칙이다(officeCanErase).
 * - 쪽지는 크게 볼 때는 그림 위의 제자리에, 접었을 때는 대시보드 위의 같은 비의 자리에 작게 붙는다. 누르면 크게 읽고 뗄 수 있다.
 *   위 줄의 '낙서 · 쪽지 접기'(있는 것만 이름에)로 작은 그림과 쪽지를 잠깐 모두 치운다 — 대시보드가 하나도 가려지지 않는다. 다시 누르면 둘 다
 *   돌아온다(다시 열어도 돌아온다. 그사이 새 낙서가 걸려도).
 * - 글자 · 숫자 · F 키는 대시보드의 것이다: 여기의 것은 눌렀을 때만 포커스를 받고, 키를 듣지 않는다. Esc 만 틀(OfficeDeskFrame)이 먼저 여기에 묻는다.
 * - 낙서도 쪽지도 없으면 아무것도 그리지 않는다(화면이 예전과 같다).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { OFFICE_DOODLE_FINE_H, OFFICE_DOODLE_FINE_W } from '@/shared/officeArt';
import type { OfficeSticky } from '@/shared/officeTogether';
import { officeDoodlePaper } from '../domain/officeDoodle';
import type { OfficeDoodle } from '../domain/officeDoodle';
import { officeCanErase, officeCanUnstick, officeSpotTime, officeStickyPlaces } from '../domain/officeSpot';
import { StickyFace, StickyReader, stickyRect } from './OfficeStickyLayer';
import { OfficeDoodleFace } from './OfficeSpotPanel';
import './office-sticky.css';

/** 대시보드 위에서 크기 1 인 쪽지 한 변(px) — 위젯을 가리지 않을 만큼. */
const SIDE_ON_DASHBOARD = 72;
/** 접었을 때 오른쪽 아래 그림의 배율(256 × 144 의 0.75배 = 192 × 108 — 오른쪽 아래 위젯을 덜 가린다. 그래도 가리면 위 줄의 접기로 치운다). */
const THUMB_SCALE = 0.75;
/** 크게 볼 때 그림 둘레에 남기는 자리(아래 줄 · 여백). */
const COVER_AROUND_W = 64, COVER_AROUND_H = 136;

export interface OfficeDeskMineInput {
  me: string;
  nameOf(id: string): string;
  host: boolean;
  canSave: boolean;
  /** 내 모니터의 낙서와 쪽지. */
  doodle: OfficeDoodle | null;
  papers: readonly OfficeSticky[];
  /** 됐으면 '' · 안 됐으면 까닭 한 줄. */
  onErase(): Promise<string>;
  onUnstick(id: string): Promise<string>;
}

export interface OfficeDeskMine {
  /** 대시보드 위에 얹는 층. 보일 것이 없으면 null. */
  layer: ReactNode;
  /** 위 줄에 넣는 단추('낙서 · 쪽지 접기' — 있는 것만 이름에). 낙서도 쪽지도 없으면 null. */
  tools: ReactNode;
  /** 크게 읽던 쪽지 · 지우기 확인 · 크게 보던 낙서가 있으면 닫고 참. */
  escape(): boolean;
}

export function useOfficeDeskMine(input: OfficeDeskMineInput | null): OfficeDeskMine {
  const me = input?.me ?? '', doodle = input?.doodle?.pixels ? input.doodle : null, papers = input?.papers ?? [];
  const live = useRef(input);
  live.current = input;
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  // 낙서는 처음에 크게 덮는다. 그사이 새 낙서가 걸리면 다시 크게.
  const [cover, setCover] = useState(true);
  const version = doodle?.version ?? 0;
  const seenVersion = useRef(version);
  const [folded, setFolded] = useState(false);
  useEffect(() => { if (version !== seenVersion.current) { seenVersion.current = version; setCover(true); setFolded(false); } }, [version]);
  const [reading, setReading] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  useEffect(() => setSure(false), [doodle]);
  const read = reading ? papers.find((paper) => paper.id === reading) ?? null : null;
  useEffect(() => { if (reading && !read) setReading(null); }, [reading, read]);

  // 크게 볼 때의 배율: 대시보드 칸에 들어가는 가장 큰 정수(낙서는 256 × 144 — 4배면 1024점 폭).
  const coverRef = useRef<HTMLDivElement>(null);
  const [cell, setCell] = useState(2);
  const showCover = !!doodle && cover;
  useLayoutEffect(() => {
    const host = coverRef.current;
    if (!showCover || !host) return undefined;
    const fit = () => setCell(Math.max(1, Math.min(4, Math.floor(Math.min((host.clientWidth - COVER_AROUND_W) / OFFICE_DOODLE_FINE_W, (host.clientHeight - COVER_AROUND_H) / OFFICE_DOODLE_FINE_H)))));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(host);
    return () => watch.disconnect();
  }, [showCover]);

  if (!input || (!doodle && papers.length === 0)) return { layer: null, tools: null, escape: () => false };
  const { nameOf, host, canSave } = input;
  const spots = officeStickyPlaces(papers);
  const canTake = (paper: OfficeSticky) => canSave && officeCanUnstick(me, host, me, paper);
  const label = (paper: OfficeSticky) => `${paper.by === me ? '나' : nameOf(paper.by)}의 쪽지: ${paper.text}`;
  const open = (id: string) => { setProblem(''); setReading(id); };
  const take = async (id: string) => {
    setBusy(true);
    setProblem('');
    const failed = await live.current!.onUnstick(id);
    if (!alive.current) return;
    setBusy(false);
    if (failed) setProblem(failed); else setReading(null);
  };
  const erase = async () => {
    setSure(false);
    setBusy(true);
    setProblem('');
    const failed = await live.current!.onErase();
    if (!alive.current) return;
    setBusy(false);
    setProblem(failed);
  };

  const by = doodle ? (doodle.by === me ? '내가 그림' : `${nameOf(doodle.by)} 님이 그림`) : '';
  const caption = doodle ? [by, officeSpotTime(doodle.at, Date.now())].filter(Boolean).join(' · ') : '';
  const picW = OFFICE_DOODLE_FINE_W * cell, picH = OFFICE_DOODLE_FINE_H * cell;
  const layer = (
    <div className="office-mine">
      {/* 접었을 때: 쪽지는 대시보드 위의 같은 비의 자리에 작게. */}
      {!showCover && !folded && spots.map((spot) => {
        const side = Math.round(SIDE_ON_DASHBOARD * spot.size), edge = 4;
        const style: CSSProperties = {
          left: `clamp(${edge}px, calc(${spot.x * 100}% - ${side / 2}px), calc(100% - ${side + edge}px))`,
          top: `clamp(${edge}px, calc(${spot.y * 100}% - ${side / 2}px), calc(100% - ${side + edge}px))`,
        };
        return <StickyFace key={spot.paper.id} paper={spot.paper} side={side} style={style} className={reading === spot.paper.id ? 'is-open' : ''} label={label(spot.paper)} onClick={() => open(spot.paper.id)} />;
      })}
      {doodle && !cover && !folded && (
        <button type="button" className="office-mine-thumb" style={{ background: officeDoodlePaper(doodle) }} aria-label={`내 모니터의 낙서 크게 보기 (${caption})`} title="크게 보기" onClick={() => setCover(true)}>
          <OfficeDoodleFace pixels={doodle.pixels} scale={THUMB_SCALE} dark={doodle.dark} />
        </button>
      )}
      {showCover && (
        <div ref={coverRef} className="office-mine-cover" role="group" aria-label="내 모니터의 낙서">
          {/* 책상 창의 모니터와 같은 흰 화면 하나(OfficeDoodleFace) 위에, 같은 자리 비율의 쪽지(stickyRect)를 얹는다. */}
          <div className="office-mine-face" style={{ background: officeDoodlePaper(doodle) }}>
            <OfficeDoodleFace pixels={doodle.pixels} scale={cell} dark={doodle.dark} label={caption}>
              {!folded && spots.map((spot) => {
                const { left, top, side } = stickyRect(spot, picW, picH);
                return <StickyFace key={spot.paper.id} paper={spot.paper} side={side} style={{ left, top }} className={reading === spot.paper.id ? 'is-open' : ''} label={label(spot.paper)} onClick={() => open(spot.paper.id)} />;
              })}
            </OfficeDoodleFace>
          </div>
          {sure ? (
            <div className="office-mine-under" role="alert">
              <p>정말 지울까요? 되돌릴 수 없어요</p>
              <div className="office-notes-acts">
                <button type="button" className="office-deco-btn office-deco-btn--danger" onClick={() => void erase()}>지우기</button>
                <button type="button" className="office-deco-btn" onClick={() => setSure(false)}>그만두기</button>
              </div>
            </div>
          ) : (
            <div className="office-mine-under">
              <p>{caption}</p>
              <div className="office-notes-acts">
                {canSave && officeCanErase(me, host, me, doodle.by) && (
                  <button type="button" className="office-deco-btn office-deco-btn--danger" aria-disabled={busy} onClick={() => { if (!busy) setSure(true); }}>낙서 지우기</button>
                )}
                <button type="button" className="office-deco-btn office-deco-btn--main" onClick={() => { setSure(false); setCover(false); }}>접기</button>
              </div>
            </div>
          )}
          {problem && !read && <p className="office-notes-problem" role="alert">{problem}</p>}
        </div>
      )}
      {read && (
        <>
          <div className="office-sticky-veil" onPointerDown={() => setReading(null)} />
          <StickyReader paper={read} me={me} nameOf={nameOf} canTake={canTake(read)} busy={busy} problem={problem} onTake={() => void take(read.id)} onClose={() => setReading(null)} />
        </>
      )}
    </div>
  );
  // 접으면 크게 보던 낙서도 접히고(작은 그림도 치운다) 쪽지도 치운다. 다시 누르면 작은 그림과 쪽지가 돌아온다.
  const what = doodle && papers.length > 0 ? '낙서 · 쪽지' : doodle ? '낙서' : '쪽지';
  const tools = (
    <button type="button" className="office-deco-btn" title={folded ? '모니터에 남긴 내용을 다시 보여 줘요' : '잠시 가려요. 다시 누르면 그대로 보여요.'} aria-pressed={folded} onClick={() => { if (!folded) { setCover(false); setSure(false); } setFolded(!folded); setReading(null); }}>
      {folded ? (doodle ? `${what} 보기` : `쪽지 ${papers.length}장 보기`) : `${what} 접기`}
    </button>
  );
  const escape = () => {
    if (reading) { setReading(null); return true; }
    if (sure) { setSure(false); return true; }
    if (showCover) { setCover(false); return true; }
    return false;
  };
  return { layer, tools, escape };
}
