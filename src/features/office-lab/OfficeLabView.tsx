/**
 * 밤 사무실 실험실(시험 구현) — 사이드바에서 여는 화면. 이 PC 의 사무실 배치와 내 캐릭터를 **읽기만** 해서 무대를 짓고, 진짜 빛으로 비춘다.
 * 서버에 아무것도 보내지 않고, 배치 · 그림 파일에 쓰지 않는다. 놀이(모드)는 위의 탭으로 고른다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuthStore } from '@/stores/useAuthStore';
import { useMotionPref } from '@/hooks/useMotionPref';
import { loadOfficeDeco } from '../office/officeDecoFile';
import { loadOfficeArt, officeDecoWithArt } from '../office/officeArtFile';
import { LabStage } from './stage/LabStage';
import { LAB_WORLD_DEFAULT } from './stage/LabStage';
import type { LabModeId, LabWorld } from './stage/labTypes';
import { LabWorldBar } from './LabWorldBar';
import { loadLabLook } from './labLook';
import { LabHudStore, useLabHud } from './stage/labHud';
import { LAB_MODES, LAB_MODE_FACTORIES } from './modes/labModes';
import { LabRecorder } from './recorder/labRecorder';
import { ReplayDialog } from './recorder/ReplayDialog';
import './officeLab.css';

type Phase = { kind: 'loading' } | { kind: 'ready' } | { kind: 'failed'; message: string };

export default function OfficeLabView() {
  const host = useRef<HTMLDivElement>(null);
  const stageRef = useRef<LabStage | null>(null);
  const hud = useMemo(() => new LabHudStore(), []);
  const recorder = useMemo(() => new LabRecorder(), []);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [mode, setMode] = useState<LabModeId>('light');
  const [notice, setNotice] = useState('');
  const [replay, setReplay] = useState(false);
  const [world, setWorld] = useState<LabWorld>(() => ({ ...LAB_WORLD_DEFAULT, ...loadLabLook() }));
  const { reduce } = useMotionPref();
  const myName = useAuthStore((state) => state.currentUser?.name ?? '나');
  const reduceRef = useRef(reduce);
  const nameRef = useRef(myName);

  // 다시보기 창이 열린 동안 무대를 멈춘다.
  useEffect(() => {
    if (stageRef.current) stageRef.current.paused = replay;
  }, [replay, phase]);

  useEffect(() => {
    let alive = true;
    const bridge = window.electronAPI;
    (async () => {
      const [loaded, art] = await Promise.all([loadOfficeDeco(bridge), loadOfficeArt(bridge)]);
      if (!alive || !host.current) return;
      // 직접 그린 그림으로 놓은 가구는 실험실에서 그리지 않는다(그림을 따로 싣지 않으므로).
      const deco = officeDecoWithArt(loaded, { library: { ...art.library, arts: [] }, known: true }).deco;
      const stage = new LabStage(host.current, {
        layout: deco.layout,
        myArt: art.library.avatar,
        myName: nameRef.current,
        modes: LAB_MODE_FACTORIES,
        reduce: reduceRef.current,
        onHud: (id, state) => hud.set(id, state),
        onNotice: (text) => setNotice(text),
        onFrame: (canvas, now) => recorder.capture(canvas, now),
        onWorld: (next) => setWorld(next),
        world: loadLabLook(),
      });
      stageRef.current = stage;
      stage.setMode('light');
      setWorld({ ...stage.world });
      setPhase({ kind: 'ready' });
      if (import.meta.env.DEV) (window as unknown as { __officeLab?: LabStage }).__officeLab = stage;
    })().catch((error: unknown) => {
      console.error('[office-lab] open failed', error);
      if (alive) setPhase({ kind: 'failed', message: '실험실을 열지 못했어요. 그래픽 기능(WebGL)을 쓸 수 없는 환경일 수 있어요.' });
    });
    return () => {
      alive = false;
      stageRef.current?.dispose();
      stageRef.current = null;
      recorder.dispose();
      hud.dispose();
    };
  }, [hud, recorder]);

  const pick = useCallback((id: LabModeId) => {
    setMode(id);
    setNotice('');
    stageRef.current?.setMode(id);
    stageRef.current?.canvas.focus({ preventScroll: true });
  }, []);

  const send = useCallback((name: string, value?: unknown) => stageRef.current?.command(name, value), []);

  // R: 지난 30초 다시보기(입력 칸에 쓰는 중이 아닐 때).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (event.code === 'KeyR' && !event.ctrlKey && !event.metaKey && !event.altKey && phase.kind === 'ready') setReplay((open) => !open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase.kind]);

  const entry = LAB_MODES.find((one) => one.id === mode) ?? LAB_MODES[0];
  const Hud = entry.Hud;
  const hudState = useLabHud<unknown>(hud, entry.id);

  return (
    <div className="lab-view">
      <div className="lab-stage" ref={host} />
      {phase.kind === 'loading' && <p className="lab-center">사무실을 불러오는 중…</p>}
      {phase.kind === 'failed' && <p className="lab-center">{phase.message}</p>}
      {phase.kind === 'ready' && (
        <>
          <div className="lab-top">
            <span className="lab-badge">시험 구현 · 저장 안 함</span>
            <div className="lab-tabs" role="tablist" aria-label="놀이 고르기">
              {LAB_MODES.map((one) => (
                <button key={one.id} type="button" role="tab" aria-selected={one.id === mode} className="lab-tab" onClick={() => pick(one.id)}>{one.label}</button>
              ))}
            </div>
            <LabWorldBar world={world} stage={stageRef.current} />
            <p className="lab-blurb">{entry.blurb}</p>
          </div>
          {Hud && <div className="lab-side"><Hud state={hudState} send={send} /></div>}
          <div className="lab-foot">
            <p className="lab-notice">{notice || 'WASD · 방향키로 걷기, Shift 달리기, 바닥을 누르면 그 자리로 가요.'}</p>
            <button type="button" className="lab-replay" onClick={() => setReplay(true)}>지난 30초 다시보기 <kbd>R</kbd></button>
          </div>
          {replay && <ReplayDialog recorder={recorder} onClose={() => { setReplay(false); stageRef.current?.canvas.focus({ preventScroll: true }); }} />}
        </>
      )}
    </div>
  );
}
