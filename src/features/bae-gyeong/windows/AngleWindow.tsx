// 다른 각도로 창 (설계 5.6, 계획 14d 3-3). 지금 그림을 같은 장소의 다른 카메라에서 다시 그린다.
// 이 PC 가 그림의 깊이를 재서 입체 판을 만들고(0원), 고른 카메라에서 본 입체 판과 원래 그림을 GPT 가 받아 다시 그린다.
// 움직임(그림 끌기 · 도면 · 붓 · 메모 · 같은 방 그림 · 보낼 것 만들기)은 angle/controller.ts 가 한다. 이 파일은 windows/angle/ 의 부품을 놓기만 한다.
// '이 각도로 그리기' → onDraw(call): 부르는 쪽이 창을 닫고 만드는 화면(그리는 중)을 연 뒤 메인에 'bae:angle-draw' 로 보낸다 (14d 6장).
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Info, Loader2, Rotate3d } from 'lucide-react';
import type { BaeAngleDrawCall } from '@/shared/bae/angle/calls';
import type { TierId } from '@/shared/bae/order/constants';
import { useMotionPref } from '@/hooks/useMotionPref';
import { AngleController, angleFileTarget, type AngleHost, type AngleTarget } from '../angle/controller';
import type { AngleDepthFn } from '../angle/depth';
import type { AngleDragMode } from '../angle/drag';
import { benchPrefs } from '../state/benchPrefs';
import { AngleHands } from './angle/AngleHands';
import { AngleMore, AngleMoreButton } from './angle/AngleMore';
import { AnglePaint } from './angle/AnglePaint';
import { AngleRoom } from './angle/AngleRoom';
import { AngleStage } from './angle/AngleStage';
import { BaeWindow } from './BaeWindow';
import './bae-angle.css';

export type { AngleTarget } from '../angle/controller';
export { angleFileTarget } from '../angle/controller';

export interface AngleWindowProps {
  /** 처음 열 그림 (결과 또는 파일 — 파일은 angleFileTarget(file) 로 만든다) */
  target: AngleTarget;
  /** '바꾸기': 어느 그림의 각도를 바꿀지 고르게 한다 (now = 지금 기준의 기록 번호). 그만두면 null */
  onPickBase(now: string | null): Promise<AngleTarget | null>;
  /** 같은 방의 다른 그림을 고르게 한다. base = 기준의 기록 번호, have = 이미 넣은 기록들, left = 더 넣을 수 있는 장수 */
  onPickRoom(o: { base: string | null; have: string[]; left: number }): Promise<AngleTarget[]>;
  /** 결과 그림 열기: '원래 그림 기준으로' · 다시 열 때 같은 방 그림 되살리기. 이 PC 에 없으면 null */
  resolveResult?: (jobId: string) => Promise<AngleTarget | null>;
  /** 불러온 그림의 크기 단계 (만드는 창이 이 PC 에 기억한 값, 기본 'm') */
  tier?: TierId;
  /** 금액 줄: 환율 · 설정의 PD 모델 가격 [입력, 출력] (백만 토큰당 달러) */
  krwPerUsd?: number;
  pdPrice?: [number, number] | null;
  /** 깊이 재기 (기본: 이 PC 의 모델 일꾼). 테스트 모드는 흉내를 넣는다 */
  depth?: AngleDepthFn;
  depthReady?: () => Promise<boolean>;
  /** 다른 그림을 그리는 중: 그리기 단추를 막는다 */
  busy?: boolean;
  /** 보내기 전에 실패한 글 (창에 남긴다) */
  error?: string;
  toast?: (msg: string) => void;
  /** base = 마지막에 기준이던 그림 ('각도 다시 맞추기'가 이것으로 다시 연다) */
  onDraw: (call: BaeAngleDrawCall, base: AngleTarget) => void;
  onClose: () => void;
}

/** 안내 줄을 토막으로 (가운뎃점 대신 세로줄). 괄호 안의 가운뎃점은 나누지 않는다. */
function splitFacts(s: string): string[] {
  const out: string[] = []; let depth = 0, cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]; if (ch === '(') depth++; else if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && s.startsWith(' · ', i)) { out.push(cur); cur = ''; i += 2; continue; }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
const FOOT_DEFAULT = '그림 1장에 약 80~100원이에요. 움직여 보는 것은 0원, 빨간 메모를 쓰면 약 20원 더 들어요.';
const said = (e: unknown) => (e instanceof Error ? e.message : '그림을 열 수 없어요');

export function AngleWindow(p: AngleWindowProps) {
  const props = useRef(p); props.current = p; const [more, setMore] = useState(false); const moreId = useId(); const calm = useRef(false); calm.current = useMotionPref().reduce;
  const ctl = useMemo(() => {
    const host: AngleHost = {
      depth: p.depth, depthReady: p.depthReady, tier: p.tier, krwPerUsd: p.krwPerUsd, pdPrice: p.pdPrice, mode: benchPrefs.get('angleDrag'), still: () => calm.current,
      resolveResult: (id) => (props.current.resolveResult ? props.current.resolveResult(id) : Promise.resolve(null)),
      toast: (m) => props.current.toast?.(m),
    };
    return new AngleController(host);
    // 창 하나에 하나 (그림을 바꿔도 같은 것)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const u = useSyncExternalStore((fn) => ctl.subscribe(fn), ctl.getUi);
  useEffect(() => { void ctl.open(p.target); }, [ctl, p.target.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (p.error !== undefined) ctl.setError(p.error); }, [ctl, p.error]);

  const go = async () => {
    if (p.busy) { p.toast?.('다른 그림을 그리는 중이에요. 끝난 뒤에 해 주세요.'); return; }
    const call = await ctl.prepare(); if (call) props.current.onDraw(call, ctl.t!);
  };
  const baseId = () => (ctl.t?.kind === 'result' ? ctl.t.id ?? null : null);
  const change = async () => { try { const t = await props.current.onPickBase(baseId()); if (t) await ctl.open(t); } catch (e) { p.toast?.(said(e)); } };
  /** 여러 장을 한꺼번에: 칸이 먼저 다 보이고 깊이는 하나씩 잰다 */
  const add = (list: AngleTarget[]) => Promise.all(list.map((t) => ctl.exAdd(t)));
  const addPicked = async () => { try { await add(await props.current.onPickRoom({ base: baseId(), have: ctl.ex.flatMap((e) => (e.t.kind === 'result' && e.t.id ? [e.t.id] : [])), left: u.exLeft })); } catch (e) { p.toast?.(said(e)); } };
  const addFiles = async (files: File[]) => { const got = await Promise.all(files.map((f) => angleFileTarget(f).catch((e) => { p.toast?.(said(e)); return null; }))); await add(got.filter((t) => t !== null)); };
  const mode = (m: AngleDragMode) => { ctl.setDragMode(m); if (m !== 'vp') benchPrefs.set('angleDrag', m); };

  return (
    <BaeWindow
      className="bae-pop-angle" tool="angle" icon={<Rotate3d size={18} aria-hidden="true" />} title="다른 각도로" sub="그림을 잡고 끌면 카메라가 움직여요"
      headActions={(
        <button type="button" className="bae-btn bae-btn-s bae-ag-base" title="다른 그림의 각도를 바꿔요" disabled={u.drawing} onClick={() => { void change(); }}>
          {u.base.thumb ? <img src={u.base.thumb} alt="" /> : null}<span className="bae-ag-basen">기준 <b>{u.base.name || p.target.name}</b></span><span className="bae-ag-basec">바꾸기</span>
        </button>
      )}
      footNote={<span className="bae-num">{u.est || FOOT_DEFAULT}</span>}
      footActions={(
        <button type="button" className="bae-btn bae-btn-primary" disabled={!u.go || !!p.busy} aria-busy={u.drawing || undefined} onClick={() => { void go(); }}>
          {u.drawing ? <Loader2 size={16} className="bae-spin" aria-hidden="true" /> : <Rotate3d size={16} aria-hidden="true" />}{u.drawing ? '준비 중' : '이 각도로 그리기'}
        </button>
      )}
      onClose={() => { if (ctl.editingNote) { ctl.noteCommit(true); return; } props.current.onClose(); }}
    >
      <div className="bw-cols bae-ag">
        <div className="bw-main">
          <AngleStage c={ctl} u={u} onMode={mode} />
          <div className="bae-ag-tools">{u.tool ? <AnglePaint c={ctl} u={u} /> : <AngleHands c={ctl} u={u} more={<AngleMoreButton id={moreId} open={more} onOpen={setMore} />} />}</div>
          {more && !u.tool ? <AngleMore c={ctl} u={u} id={moreId} /> : null}
        </div>
        <div className="bw-side">
          <AngleRoom
            c={ctl} u={u} onPick={() => { void addPicked(); }} onFiles={(f) => { void addFiles(f); }}
            facts={u.info ? <div className={`bw-info${u.infoKind ? ' is-' + u.infoKind : ''}`} role="status"><Info size={14} aria-hidden="true" /><ul className="bw-facts">{splitFacts(u.info).map((t, i) => <li key={i}>{t}</li>)}</ul></div> : null}
          />
        </div>
      </div>
    </BaeWindow>
  );
}
