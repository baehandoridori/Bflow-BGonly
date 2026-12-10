/**
 * 사무실 화면 — 도트 캐릭터로 걸어 다니는 2.5D 사무실(1단계).
 * 아직 한솔 계정에만 보인다(featureFlag.ts 의 canAccessOffice). 그리기와 입력은 render/OfficeStage.ts 가 맡고,
 * 배치와 꾸미기 상태는 domain/officeDecoStore.ts 가, 내 캐릭터 그림과 직접 그린 그림은 domain/officeArtStore.ts 가 쥔다.
 * 이 파일은 저장해 둔 배치와 그림을 읽어 그것들을 세우고 치우는 일, 바뀐 것을 이 PC 에 저장하는 일, 안내 글과 단추만 한다.
 *
 * 꾸미기(가구 놓기·방 만들기·벽에 붙이기·방 색·직접 그린 그림)는 canEditOffice 를 거친다: 단추가 그 계정에만 보이고, store 도
 * 그 값으로만 켜진다. 내 캐릭터 그리기는 사무실에 들어온 사람이면 누구나 한다(자기 캐릭터다). 두 패널은 한 번에 하나만 열린다.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { canEditOffice } from '@/features/playground/featureFlag';
import { useMotionPref } from '@/hooks/useMotionPref';
import { useAuthStore } from '@/stores/useAuthStore';
import { OfficeArtStore } from './domain/officeArtStore';
import type { OfficeArtLibrary } from './domain/officeArtStore';
import { OFFICE_TOOL_HINTS, OfficeDecoStore } from './domain/officeDecoStore';
import { OFFICE_ART_NOTES, loadOfficeArt, officeDecoWithArt, saveOfficeArt } from './officeArtFile';
import { OFFICE_DECO_NOTES, loadOfficeDeco, saveOfficeDeco } from './officeDecoFile';
import { OfficeStage } from './render/OfficeStage';
import { OfficeCharPanel } from './ui/OfficeCharPanel';
import { OfficeDecoPanel } from './ui/OfficeDecoPanel';
import './office.css';

type OfficeProblem = 'none' | 'unsupported' | 'lost';

const noStore = () => () => undefined;
const WALK_HINT = 'WASD · 방향키로 걷기 · 바닥을 누르면 그 자리로 갑니다';
const CHAR_HINT = '그림판에 그리면 사무실의 내 캐릭터가 바로 바뀝니다';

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
  const [art, setArt] = useState<OfficeArtStore | null>(null);
  const [note, setNote] = useState('');
  const [artNote, setArtNote] = useState('');
  const [charWanted, setCharWanted] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [problem, setProblem] = useState<OfficeProblem>('none');
  const [attempt, setAttempt] = useState(0);
  // 꾸미기 모드인지와, 방금 한 일을 알리는 한 줄(놓았어요, 여기에는 놓을 수 없어요…).
  const edit = useSyncExternalStore(store ? store.subscribe : noStore, () => (store ? store.getState().edit : null));
  const editing = !!edit?.on;
  // 내 캐릭터 패널은 꾸미는 동안에는 닫힌다(패널은 한 번에 하나).
  const charOpen = charWanted && !editing && !!art && problem === 'none';
  useEffect(() => { if (editing) setCharWanted(false); }, [editing]);

  // 저장해 둔 배치와 그림을 먼저 읽는다(없거나 모양이 틀리면 코드에 든 처음 배치와 기본 캐릭터). 계정이 바뀌면 다시 읽는다.
  useEffect(() => {
    let alive = true;
    setStore(null);
    setArt(null);
    setCharWanted(false);
    const bridge = window.electronAPI;
    void Promise.all([loadOfficeDeco(bridge), loadOfficeArt(bridge)]).then(([decoLoaded, artLoaded]) => {
      if (!alive) return;
      // 없는 그림으로 놓은 가구는 뺀다. 그림을 읽지 못한 날에는 감추기만 하고 배치 저장을 끈다.
      const loaded = { ...officeDecoWithArt(decoLoaded, artLoaded), art: artLoaded };
      setNote(loaded.note);
      setArtNote(loaded.art.note);
      // 바꿀 때마다 바로 저장한다(화면 먼저, 저장은 뒤따라). 실패하면 알리고, 다음에 바꿀 때 통째로 다시 저장한다.
      const onCommit = loaded.writable
        ? (deco: Parameters<typeof saveOfficeDeco>[1]) => {
          saveOfficeDeco(bridge, deco).then(() => { if (alive) setNote(''); }, () => { if (alive) setNote(OFFICE_DECO_NOTES.saveFailed); });
        }
        : undefined;
      // 그림도 한 획이 끝날 때마다 저장한다. 읽지 못한 파일은 덮어쓰지 않는다.
      const onArtCommit = loaded.art.writable
        ? (library: OfficeArtLibrary) => {
          saveOfficeArt(bridge, library).then(() => { if (alive) setArtNote(''); }, () => { if (alive) setArtNote(OFFICE_ART_NOTES.saveFailed); });
        }
        : undefined;
      setArt(new OfficeArtStore({ initial: loaded.art.library, writable: loaded.art.writable, onCommit: onArtCommit }));
      setStore(new OfficeDecoStore({ initial: loaded.deco, canEdit, onCommit }));
    });
    return () => { alive = false; };
  }, [userId, canEdit]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !store || !art) return undefined;
    let stage: OfficeStage | null = null;
    try {
      stage = new OfficeStage(host, { deco: store, art, reduceMotion: reduceRef.current, onContextLost: () => setProblem('lost'), onPrompt: setPrompt });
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
  }, [attempt, store, art]);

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
        <div className="office-actions">
          {art && store && problem === 'none' && !editing && (
            <button type="button" className="office-char-toggle" aria-pressed={charOpen} onClick={() => setCharWanted(!charOpen)}>
              {charOpen ? '캐릭터 그리기 끝내기' : '내 캐릭터'}
            </button>
          )}
          {canEdit && store && problem === 'none' && (
            <button type="button" className="office-deco-toggle" aria-pressed={editing} onClick={() => store.setOn(!editing)}>
              {editing ? '꾸미기 끝내기' : '꾸미기'}
            </button>
          )}
        </div>
        {problem === 'none' && <p className="office-prompt" role="status">{prompt}</p>}
        {/* 꾸미는 동안에는 방금 한 일을 여기서 알린다(무대 바로 아래라 눈이 가는 자리다). */}
        {problem === 'none' && (editing
          ? <p className="office-hint" role="status">{edit?.message || OFFICE_TOOL_HINTS[edit?.tool ?? 'prop']}</p>
          : <p className="office-hint">{charOpen ? CHAR_HINT : WALK_HINT}</p>)}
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
      {canEdit && store && editing && <OfficeDecoPanel store={store} art={art as OfficeArtStore} note={note} artNote={artNote} />}
      {charOpen && art && <OfficeCharPanel art={art} reduce={reduce} note={artNote} onClose={() => setCharWanted(false)} />}
    </section>
  );
}
