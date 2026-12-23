/**
 * 사무실 화면의 '같이 있기' — 남의 움직임과 채팅. 잇는 일과 차례는 domain/officeLiveLink.ts 가 하고, 여기는 그것을 화면의 값에 맞추고 단추 · 채팅 칸 ·
 * 왼쪽 위의 채팅 내역(ui/OfficeChatLog.tsx) · 화면 밖의 말 · 옆 패널을 그린다. OfficeView 가 한 번 부른다.
 *
 * 켜져 있다(on)는 것은 출입의 답에서 live 가 참이고 이 실행 파일에 다리가 있다는 뜻이다. 아니면 아무 일도 하지 않는다: 단추도 칸도 없고 Enter 도
 * 예전 그대로다. 무대에 주는 설정(stageOptions)과 attach 는 늘 같은 참조라, 켜고 끄거나 글을 받는 일로 무대를 다시 세우지 않는다.
 *
 * 포커스: 아래 칸을 닫으면 바로 무대로. 옆 패널은 마우스로 열었으면 닫을 때 무대로, 키보드로 열었으면 '채팅' 단추로.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { OfficeAccess, OfficeChatPage } from '@/shared/officeTogether';
import { readBackgroundActivityState, subscribeBackgroundActivity } from '@/utils/backgroundActivity';
import { createUuid } from '@/utils/createUuid';
import { officeChatNote } from './domain/officeChat';
import type { OfficeAwayLine, OfficeChatState } from './domain/officeChat';
import { OfficeDummies } from './domain/officeDummies';
import { OfficeLiveLink } from './domain/officeLiveLink';
import type { OfficeLiveLinkStage } from './domain/officeLiveLink';
import type { OfficeSceneSync } from './domain/officeSceneSync';
import type { OfficeTitles } from './domain/officeTitles';
import type { OfficeStage, OfficeStageOptions } from './render/OfficeStage';
import { OfficeChatInput } from './ui/OfficeChatInput';
import { OfficeChatLog, useOfficeChatLogOn } from './ui/OfficeChatLog';
import { OfficeChatPanel } from './ui/OfficeChatPanel';
import './office-live.css';

export interface OfficeLiveOptions {
  /** officeGrant 의 답. live 가 참이고 다리(window.electronAPI.officeLiveWatch)가 있을 때만 돈다. */
  access: OfficeAccess | null;
  me: { id: string; name: string };
  /** 이름은 늘 여기서 온다. */
  users: readonly { id: string; name: string }[];
  /** 배치의 신호가 오면 signal() 을 부른다. */
  sync: OfficeSceneSync | null;
  /** 무대가 섰고 문제가 없다. */
  ready: boolean;
  /** 꾸미는 중이면 채팅 칸 · 단추를 감춘다. */
  editing: boolean;
  /** '채팅' 옆 패널을 열어 달라는 상태. 옆 패널은 한 번에 하나라 OfficeView 가 쥐고, 다른 패널을 닫는 일도 거기서 한다. */
  chatWanted: boolean;
  setChatWanted(next: boolean, byKeyboard: boolean): void;
  /** 포커스를 무대로. */
  focusStage(): void;
  /** 아래 안내 줄의 한 줄 알림. */
  say(text: string): void;
  /** 보드 · 내 자리 화면이 열려 있다. */
  covered: boolean;
  /** 장난을 받는다(인사만이 아니라 하이파이브 · 손잡기 · 들기까지). '장난 받지 않기'의 반대다. */
  plays: boolean;
  badge?: string;
  setPlays(next: boolean): void;
  /** 칭호 전부('오늘 채팅' 패널의 이름 앞에 붙는다. 왼쪽 위의 채팅 내역에는 붙이지 않는다). */
  titles?: OfficeTitles | null;
  activity?(id: string): string | undefined;
  onSending?(id: string): void;
  /** 통로에 붙었다(처음과 다시 붙은 때마다). */
  onJoined?(): void;
}

export interface OfficeLive {
  /** 같이 있기가 켜져 있다(걷기 안내 줄 뒤에 ' · Enter로 말하기'). */
  on: boolean;
  /** 늘 같은 참조. */
  stageOptions: Pick<OfficeStageOptions, 'onMove' | 'onDeed' | 'onMotion' | 'onChatKey' | 'onSpeechAway'>;
  /** 늘 같은 참조. 무대를 세운 바로 뒤와 치우기 바로 앞에 부른다. */
  attach(stage: OfficeStage | null): void;
  /** 붙을 때까지 최대 1.5초 기다렸다가 채팅 번호를 준다(OfficeSceneSync.start 에 싣는다). 꺼져 있으면 곧바로 undefined. */
  joined(): Promise<number | undefined>;
  /** 맞추기의 답에 실려 온 채팅 첫 쪽(OfficeSceneSync.onChat). */
  receiveChat(page: OfficeChatPage): void;
  /** 오른쪽 위 단추 줄의 '채팅'. 꺼져 있거나 꾸미는 중이면 null. */
  button: ReactNode;
  quickChat?: { lines: OfficeChatState['lines']; draft: string; onDraft: (text:string)=>void; send: (text:string)=>boolean; panelOpen: boolean };
  /** .office-main 안 맨 끝: 채팅 내역 · 채팅 칸 · 화면 밖의 말. */
  overlay: ReactNode;
  /** 옆 패널 자리. 열려 있을 때만. */
  panel: ReactNode;
  /** 이 PC 의 화면에만 있는 시험용 인물들(늘 같은 참조 — 주인의 '같이 있기' 패널이 부른다). 같이 있기가 꺼져 있어도 된다. */
  dummies: OfficeDummies;
}

const noStore = () => () => undefined;
const NO_CHAT: OfficeChatState = { day: '', lines: [], unread: 0, on: false };
const NO_AWAY: readonly OfficeAwayLine[] = [];
const noChat = () => NO_CHAT;
const noAway = () => NO_AWAY;

/** 옛 실행 파일에는 다리가 없다. */
function bridgeOf() {
  const api = typeof window === 'undefined' ? undefined : window.electronAPI;
  const { officeLiveWatch, officeLiveMove, officeLiveDeed, onOfficeLive, officeChatSend, officeChatRead } = api ?? {};
  return officeLiveWatch && officeLiveMove && onOfficeLive && officeChatSend && officeChatRead
    ? { officeLiveWatch, officeLiveMove, officeLiveDeed, onOfficeLive, officeChatSend, officeChatRead } : null;
}

/**
 * 채팅 칸을 닫고 무대로. 키보드로 온 포커스라 브라우저는 무대 둘레에 테두리를 그리는데, 말할 때마다 화면 전체에 테두리가 뜨는 셈이라 이때만
 * 감춘다(office-live.css 의 data-talked). 다른 데로 갔다가 Tab 으로 돌아오면 예전처럼 보인다 — 창이 뒤로 간 것은 떠난 것이 아니다.
 */
function backToStage(focusStage: () => void): void {
  focusStage();
  const stage = document.activeElement;
  if (!(stage instanceof HTMLElement) || !stage.classList.contains('office-stage') || 'talked' in stage.dataset) return;
  stage.dataset.talked = '';
  const onBlur = () => {
    if (!document.hasFocus()) return;
    delete stage.dataset.talked;
    stage.removeEventListener('blur', onBlur);
  };
  stage.addEventListener('blur', onBlur);
}

export function useOfficeLive(options: OfficeLiveOptions): OfficeLive {
  const { access, me, users, ready, editing, chatWanted, covered, plays, badge } = options;
  const now = useRef(options);
  now.current = options;
  const on = !!me.id && access?.allowed === true && access.live && bridgeOf() !== null;
  const owner = access?.owner === true, lost = access?.offline === true;

  const stage = useRef<OfficeLiveLinkStage | null>(null);
  // 시험용 인물: 통로와 무대 사이에 끼어 있다. 부른 사람이 없으면 모든 소식이 그대로 지나간다.
  const [dummies] = useState(() => new OfficeDummies());
  useEffect(() => {
    const look = () => dummies.setVisible(readBackgroundActivityState().visible);
    look();
    return subscribeBackgroundActivity(look);
  }, [dummies]);
  useEffect(() => () => dummies.reset(), [dummies, me.id]);
  const linkRef = useRef<OfficeLiveLink | null>(null);
  const [link, setLink] = useState<OfficeLiveLink | null>(null);
  const liveNow = useRef({ live: on, lost, ready, owner, plays, badge });
  liveNow.current = { live: on, lost, ready, owner, plays, badge };
  // 계정마다 하나. 다리가 없으면 세우지 않는다.
  useEffect(() => {
    const bridge = bridgeOf(), id = me.id;
    if (!id || !bridge) return undefined;
    const made = new OfficeLiveLink({
      bridge: {
        // 알리지 못해도(메인이 거절) 화면에 할 일은 없다: 남이 안 보일 뿐이고, 그 안내는 link 가 한다.
        watch: (watching, at, plays, badge) => { bridge.officeLiveWatch(watching, at, plays, badge).catch(() => undefined); },
        move: (move) => bridge.officeLiveMove(move),
        motion: (frame) => bridge.officeLiveDeed?.(frame),
        deed: (deed) => bridge.officeLiveDeed?.(deed),
        send: (clientId, body) => {
          now.current.onSending?.(clientId);
          return bridge.officeChatSend(clientId, body, id);
        },
        read: (after) => bridge.officeChatRead(after, id),
      },
      me: { id, get name() { return now.current.me.name; } },
      activity: (userId) => now.current.activity?.(userId),
      nameOf: (userId) => now.current.users.find((one) => one.id === userId)?.name ?? '',
      say: (text) => now.current.say(text),
      sceneSignal: () => now.current.sync?.signal(),
      arrived: () => now.current.onJoined?.(),
      newId: createUuid,
    });
    const look = () => made.settle({ ...liveNow.current, visible: readBackgroundActivityState().visible });
    const offEvent = bridge.onOfficeLive((event) => made.hear(event)), offLook = subscribeBackgroundActivity(look);
    linkRef.current = made;
    made.attach(stage.current);
    look();
    setLink(made);
    return () => {
      offEvent();
      offLook();
      made.dispose();
      if (linkRef.current === made) linkRef.current = null;
      setLink((before) => (before === made ? null : before));
    };
  }, [me.id]);
  useEffect(() => { link?.settle({ live: on, lost, ready, owner, plays, badge }); }, [link, on, lost, ready, owner, plays, badge]);

  const chat = useSyncExternalStore(link ? link.book.subscribe : noStore, link ? link.book.getState : noChat, noChat);
  const away = useSyncExternalStore(link ? link.away.subscribe : noStore, link ? link.away.getState : noAway, noAway);
  // 줄의 이름은 말한 때 서버가 적은 것이다: 지금 이름이 있으면 그것으로 보인다.
  const state = useMemo<OfficeChatState>(() => {
    const names = new Map(users.map(({ id, name }) => [id, name]));
    return { ...chat, lines: chat.lines.map((line) => { const name = names.get(line.userId); return name && name !== line.name ? { ...line, name } : line; }) };
  }, [chat, users]);

  // ── 채팅 칸과 옆 패널 ──
  const [draft, setDraft] = useState('');
  useEffect(() => setDraft(''), [me.id]);
  const [inputWanted, setInputWanted] = useState(false);
  const inputOpen = inputWanted && on && ready && !editing && !covered && !!link;
  // 열린 채로 꺼지거나 덮였다: 나중에 저절로 다시 뜨지 않게 닫고, 칸과 함께 사라진 포커스를 무대로 돌린다.
  useEffect(() => {
    if (!inputWanted || inputOpen) return;
    setInputWanted(false);
    if (document.activeElement === document.body && !now.current.covered) now.current.focusStage();
  }, [inputWanted, inputOpen]);
  const chatOpen = chatWanted && on && !editing && !!link;
  useEffect(() => { link?.book.setOpen(chatOpen); }, [link, chatOpen]);
  const toggle = useRef<HTMLButtonElement>(null);
  const byKeyboard = useRef(false);
  const press = (keyboard: boolean) => {
    if (!chatOpen) byKeyboard.current = keyboard;
    now.current.setChatWanted(!chatOpen, keyboard);
    // 마우스로 누른 단추에 포커스가 남으면 다음 Enter 가 그 단추를 또 누른다.
    if (!keyboard) now.current.focusStage();
  };
  const closePanel = () => {
    now.current.setChatWanted(false, byKeyboard.current);
    if (byKeyboard.current && toggle.current) toggle.current.focus({ preventScroll: true }); else backToStage(now.current.focusStage);
  };
  const send = (text: string) => link?.book.send(text) ?? false;

  // 왼쪽 위의 내역: 같은 말이 목록에 다 보이는 옆 패널 · 꾸미는 중 · 보드와 내 자리 화면 아래에서는 감춘다.
  const [logOn, setLogOn] = useOfficeChatLogOn(me.id, on, options.say);
  const logShown = logOn === true && !chatOpen && !editing && !covered && state.lines.length > 0;

  const note = officeChatNote(state), fresh = !chatOpen && (note ? ', 못 보낸 채팅 있음' : state.unread > 0 ? ', 새 채팅 있음' : '');

  const stageOptions = useRef<OfficeLive['stageOptions'] | null>(null);
  stageOptions.current ??= {
    onMove: (move) => { dummies.moved(move); linkRef.current?.moved(move); },
    onMotion: (frame) => linkRef.current?.motion(frame),
    onDeed: (deed) => { if (!dummies.deed(deed)) linkRef.current?.deed(deed); },
    onChatKey: () => {
      if (!linkRef.current || !liveNow.current.live) return false;
      setInputWanted(true);
      return true;
    },
    onSpeechAway: (userId, text) => { if (!dummies.spokeAway(userId)) linkRef.current?.spokeAway(userId, text); },
  };
  // 세울 때는 시험용 인물의 층이 먼저 쥐고, 치울 때는 통로가 먼저 놓는다(선 자리를 물은 뒤에).
  const attach = useCallback((next: OfficeStage | null) => {
    stage.current = next ? dummies.attach(next) : null;
    linkRef.current?.attach(stage.current);
    if (!next) dummies.attach(null);
  }, [dummies]);
  const joined = useCallback(() => linkRef.current?.joined() ?? Promise.resolve(undefined), []);
  const receiveChat = useCallback((page: OfficeChatPage) => linkRef.current?.receiveChat(page), []);

  return {
    on, stageOptions: stageOptions.current, attach, joined, receiveChat, dummies,
    quickChat: on && ready && !editing && link ? { lines: state.lines, draft, onDraft: setDraft, send, panelOpen: chatOpen } : undefined,
    button: on && ready && !editing ? (
      <button
        ref={toggle} type="button" className="office-chat-toggle" aria-pressed={chatOpen} aria-label={fresh ? `채팅${fresh}` : undefined}
        onClick={(event) => press(event.detail === 0)}
      >
        채팅{fresh && <i className="office-chat-dot" aria-hidden="true" />}
      </button>
    ) : null,
    overlay: on && ready ? (
      <>
        <OfficeChatLog lines={state.lines} me={me} shown={logShown} />
        {/* 말풍선과 같은 것이라 읽어 주지 않는다(말은 채팅 목록이 읽어 준다). 왼쪽 위의 내역이 보이는 동안에는 같은 말이 거기 있다. */}
        {!logShown && away.length > 0 && <ul className="office-chat-away" aria-hidden="true">{away.map((line) => <li key={line.key}><b>{line.name}</b>: {line.body}</li>)}</ul>}
        {inputOpen && <OfficeChatInput draft={draft} onDraft={setDraft} onSend={send} onClose={() => { setInputWanted(false); backToStage(now.current.focusStage); }} note={note} />}
      </>
    ) : null,
    panel: chatOpen && link ? (
      <OfficeChatPanel
        state={state} me={me} draft={draft} onDraft={setDraft} onSend={send} covered={covered} onClose={closePanel}
        noPlay={!options.plays} onNoPlay={(off, byMouse) => { now.current.setPlays(!off); if (byMouse) now.current.focusStage(); }}
        onRetry={(clientId) => link.book.retry(clientId)} onDrop={(clientId) => link.book.drop(clientId)} logOn={logOn !== false} onLogOn={setLogOn}
        titles={options.titles}
      />
    ) : null,
  };
}
