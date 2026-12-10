/**
 * 사무실 화면 — 도트 캐릭터로 걸어 다니는 2.5D 사무실(1단계).
 * 아직 한솔 계정에만 보인다(featureFlag.ts 의 canAccessOffice). 그리기와 입력은 render/OfficeStage.ts 가 맡고,
 * 배치와 꾸미기 상태는 domain/officeDecoStore.ts 가 쥔다. 이 파일은 저장해 둔 배치를 읽어 그 둘을 세우고 치우는 일,
 * 바뀐 배치를 이 PC 에 저장하는 일, 안내 글과 꾸미기 단추만 한다.
 *
 * 꾸미기(가구 놓기·방 만들기·벽에 붙이기·방 색)는 canEditOffice 를 거친다: 단추가 그 계정에만 보이고, store 도 그 값으로만 켜진다.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { canEditOffice } from '@/features/playground/featureFlag';
import { useMotionPref } from '@/hooks/useMotionPref';
import { useAuthStore } from '@/stores/useAuthStore';
import { OFFICE_TOOL_HINTS, OfficeDecoStore } from './domain/officeDecoStore';
import { OFFICE_DECO_NOTES, loadOfficeDeco, saveOfficeDeco } from './officeDecoFile';
import { OfficeStage } from './render/OfficeStage';
import { OfficeDecoPanel } from './ui/OfficeDecoPanel';
import './office.css';

type OfficeProblem = 'none' | 'unsupported' | 'lost';

const noStore = () => () => undefined;
const WALK_HINT = 'WASD · 방향키로 걷기 · 바닥을 누르면 그 자리로 갑니다';

export default function OfficeView() {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<OfficeStage | null>(null);
  const { reduce } = useMotionPref();
  const reduceRef = useRef(reduce);
  reduceRef.current = reduce;
  const currentUser = useAuthStore((state) => state.currentUser);
  const userId = currentUser?.id ?? '';
  const canEdit = canEditOffice(currentUser);
  const [store, setStore] = useState<OfficeDecoStore | null>(null);
  const [note, setNote] = useState('');
  const [prompt, setPrompt] = useState('');
  const [problem, setProblem] = useState<OfficeProblem>('none');
  const [attempt, setAttempt] = useState(0);
  // 꾸미기 모드인지와, 방금 한 일을 알리는 한 줄(놓았어요, 여기에는 놓을 수 없어요…).
  const edit = useSyncExternalStore(store ? store.subscribe : noStore, () => (store ? store.getState().edit : null));
  const editing = !!edit?.on;

  // 저장해 둔 배치를 먼저 읽는다(없거나 모양이 틀리면 코드에 든 처음 배치). 계정이 바뀌면 다시 읽는다.
  useEffect(() => {
    let alive = true;
    setStore(null);
    const bridge = window.electronAPI;
    void loadOfficeDeco(bridge).then((loaded) => {
      if (!alive) return;
      setNote(loaded.note);
      // 바꿀 때마다 바로 저장한다(화면 먼저, 저장은 뒤따라). 실패하면 알리고, 다음에 바꿀 때 통째로 다시 저장한다.
      const onCommit = loaded.writable
        ? (deco: Parameters<typeof saveOfficeDeco>[1]) => {
          saveOfficeDeco(bridge, deco).then(() => { if (alive) setNote(''); }, () => { if (alive) setNote(OFFICE_DECO_NOTES.saveFailed); });
        }
        : undefined;
      setStore(new OfficeDecoStore({ initial: loaded.deco, canEdit, onCommit }));
    });
    return () => { alive = false; };
  }, [userId, canEdit]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !store) return undefined;
    let stage: OfficeStage | null = null;
    try {
      stage = new OfficeStage(host, { deco: store, reduceMotion: reduceRef.current, onContextLost: () => setProblem('lost'), onPrompt: setPrompt });
      setProblem('none');
    } catch {
      setProblem('unsupported');
    }
    stageRef.current = stage;
    return () => {
      stageRef.current = null;
      stage?.dispose();
      setPrompt('');
    };
  }, [attempt, store]);

  useEffect(() => {
    stageRef.current?.setReduceMotion(reduce);
  }, [reduce]);

  return (
    <section className="office-view" aria-label="사무실">
      <div className="office-main">
        <div
          ref={hostRef}
          className="office-stage"
          role="application"
          tabIndex={0}
          aria-label="사무실 화면. WASD나 방향키로 걷고, 바닥을 누르면 그 자리로 갑니다. 내 자리 가까이에서 F를 누르면 앉습니다."
        />
        <p className="office-chip">임시 그림</p>
        {canEdit && store && problem === 'none' && (
          <button type="button" className="office-deco-toggle" aria-pressed={editing} onClick={() => store.setOn(!editing)}>
            {editing ? '꾸미기 끝내기' : '꾸미기'}
          </button>
        )}
        {problem === 'none' && <p className="office-prompt" role="status">{prompt}</p>}
        {/* 꾸미는 동안에는 방금 한 일을 여기서 알린다(무대 바로 아래라 눈이 가는 자리다). */}
        {problem === 'none' && (editing
          ? <p className="office-hint" role="status">{edit?.message || OFFICE_TOOL_HINTS[edit?.tool ?? 'prop']}</p>
          : <p className="office-hint">{WALK_HINT}</p>)}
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
      </div>
      {canEdit && store && editing && <OfficeDecoPanel store={store} note={note} />}
    </section>
  );
}
