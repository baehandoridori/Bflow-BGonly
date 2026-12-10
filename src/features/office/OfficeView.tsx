/**
 * 사무실 화면 — 도트 캐릭터로 걸어 다니는 2.5D 사무실(1단계 PR 1-1: 무대 뼈대).
 * 아직 한솔 계정에만 보인다(featureFlag.ts 의 canAccessOffice). 그리기와 입력은 render/OfficeStage.ts 가 맡고,
 * 이 파일은 무대를 세우고 치우는 일과 안내 글만 한다.
 */
import { useEffect, useRef, useState } from 'react';
import { useMotionPref } from '@/hooks/useMotionPref';
import { DEFAULT_OFFICE_LAYOUT } from '@/shared/officeLayout';
import { OfficeStage } from './render/OfficeStage';
import './office.css';

type OfficeProblem = 'none' | 'unsupported' | 'lost';

export default function OfficeView() {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<OfficeStage | null>(null);
  const { reduce } = useMotionPref();
  const reduceRef = useRef(reduce);
  reduceRef.current = reduce;
  const [problem, setProblem] = useState<OfficeProblem>('none');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let stage: OfficeStage | null = null;
    try {
      stage = new OfficeStage(host, { layout: DEFAULT_OFFICE_LAYOUT, reduceMotion: reduceRef.current, onContextLost: () => setProblem('lost') });
      setProblem('none');
    } catch {
      setProblem('unsupported');
    }
    stageRef.current = stage;
    return () => {
      stageRef.current = null;
      stage?.dispose();
    };
  }, [attempt]);

  useEffect(() => {
    stageRef.current?.setReduceMotion(reduce);
  }, [reduce]);

  return (
    <section className="office-view" aria-label="사무실">
      <div
        ref={hostRef}
        className="office-stage"
        role="application"
        tabIndex={0}
        aria-label="사무실 화면. WASD나 방향키로 걷고, 바닥을 누르면 그 자리로 갑니다."
      />
      <p className="office-chip">임시 그림</p>
      {problem === 'none' && <p className="office-hint">WASD · 방향키로 걷기 · 바닥을 누르면 그 자리로 갑니다</p>}
      {problem !== 'none' && (
        <div className="office-problem" role="alert">
          <p>
            {problem === 'unsupported'
              ? '이 PC에서는 사무실 화면을 그릴 수 없어요. 그래픽 기능이 꺼져 있는지 확인해 주세요.'
              : '그래픽 연결이 끊겨 사무실 화면이 멈췄어요.'}
          </p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>다시 열기</button>
        </div>
      )}
    </section>
  );
}
