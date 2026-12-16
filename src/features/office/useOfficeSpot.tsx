/**
 * 책상 하나의 창(모니터 낙서 · 쪽지 · 책상 위 물건)을 화면의 값에 맞춘다 — 맞추기의 낙서와 쪽지를 무대에 주고(OfficeStage.setSpots), 창과
 * '내 책상' 단추의 수, 내 책상 패널의 한 줄을 그린다. OfficeView 가 한 번 부른다.
 *
 * stageOptions 와 attach 는 늘 같은 참조라야 한다(달라지면 무대를 다시 세운다 — 본은 useOfficeLive.tsx).
 *
 * 그리던 낙서는 이 훅의 메모리에 책상마다 한 장 남는다: 그만두거나 창을 닫아도 다시 열면 이어 그린다. 거는 데 성공하거나 '버리기'를 누르면 없어진다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { OfficeAccess, OfficeSticky } from '@/shared/officeTogether';
import { loadPreferences, savePreferences } from '@/services/settingsService';
import { recordDeskActivity } from './domain/activityRecords';
import { officeDoodleCopy } from './domain/officeDoodle';
import type { OfficeDoodle } from './domain/officeDoodle';
import type { OfficeSceneSync, OfficeSceneSyncState } from './domain/officeSceneSync';
import { officeSpotDraft, officeSpotDrawn, officeSpotMap, officeStickiesFresh, officeStickiesLatest } from './domain/officeSpot';
import type { OfficeDeskSpot, OfficeSpotDraft } from './domain/officeSpot';
import { saveOfficeSpotSeen } from './officePrefsWrite';
import type { OfficeStage, OfficeStageOptions } from './render/OfficeStage';
import type { OfficeDeskMineInput } from './ui/OfficeDeskMine';
import { OfficeSpotPanel } from './ui/OfficeSpotPanel';
import type { OfficeThingsHook } from './useOfficeThings';

export interface OfficeSpotHook {
  /** 늘 같은 참조. */
  stageOptions: Pick<OfficeStageOptions, 'onOpenSpot'>;
  /** 늘 같은 참조. 무대를 세운 바로 뒤와 치우기 바로 앞에 부른다. */
  attach(stage: OfficeStage | null): void;
  /** 책상 하나의 창(ui/OfficeBoardPanel.tsx 의 OfficeBoardPanel 로 짓는다). person 이 null 이면 null. */
  panel: ReactNode;
  /** '내 책상' 단추에 붙는 못 본 쪽지의 수. 없으면 null. */
  badge: ReactNode;
  /** 내 책상 패널 맨 위의 한 줄('낙서 · 쪽지 2장 [보기]'). 아무것도 없으면 null. */
  deskLine: ReactNode;
  /** 내 자리 화면(ui/OfficeDeskFrame.tsx)에 얹을 내 모니터의 낙서와 쪽지. 볼 수 없으면 null. */
  desk: OfficeDeskMineInput | null;
}

export interface OfficeSpotInput {
  access: OfficeAccess | null;
  me: { id: string; name: string };
  users: readonly { id: string; name: string }[];
  sync: OfficeSceneSync | null;
  /** 맞추기의 지금 상태. 아직 없으면 null. */
  state: OfficeSceneSyncState | null;
  things: OfficeThingsHook;
  /** 열려 있는 창의 주인. 닫혀 있으면 null. */
  person: string | null;
  /** 그 사람의 책상 창을 연다(열려 있던 옆 패널은 닫힌다) · 닫는다 · 닫고 내 책상 패널을 연다. 셋 다 늘 같은 참조다. */
  open(person: string): void;
  close(): void;
  openMyDesk(): void;
  /** 움직임 '최소'. */
  reduce: boolean;
  /** 아래 안내 줄의 한 줄 알림. */
  say(text: string): void;
  /** 개인 설정이 읽혔는지 · 그때 파일이 있었는지(officePrefsWrite 의 existed. 처음 쓴 뒤에는 참으로 바꿔 둔다) · 마지막으로 본 쪽지의 때. */
  prefsReady: boolean;
  prefsExisted: { current: boolean };
  seen: string | null;
}

const NO_PAPERS: readonly OfficeSticky[] = [];
const NOT_YET = '지금은 할 수 없어요. 잠시 뒤에 다시 해 주세요.';
const KEPT = '그리던 낙서는 아직 안 걸렸어요. 다시 열면 이어 그려요.';

export function useOfficeSpot(input: OfficeSpotInput): OfficeSpotHook {
  const { access, me, users, sync, state, things, person, prefsReady, prefsExisted, seen } = input;
  const now = useRef(input);
  now.current = input;
  const doodles = state?.doodles ?? null, stickies = state?.stickies ?? null;

  // ── 무대 ──
  const stage = useRef<OfficeStage | null>(null), spots = useRef<ReadonlyMap<string, OfficeDeskSpot> | null>(null);
  const stageOptions = useRef<OfficeSpotHook['stageOptions'] | null>(null);
  stageOptions.current ??= { onOpenSpot: (who) => now.current.open(who) };
  const attach = useCallback((next: OfficeStage | null) => {
    stage.current = next;
    next?.setSpots(spots.current);
  }, []);
  useEffect(() => {
    spots.current = officeSpotMap(doodles, stickies, spots.current);
    stage.current?.setSpots(spots.current);
  }, [doodles, stickies]);

  const nameOf = useCallback((id: string) => users.find((one) => one.id === id)?.name || '동료', [users]);
  const names = useRef(nameOf);
  names.current = nameOf;
  // 창이 열려 있으면 그 창의 한 줄로, 아니면 아래 안내 줄로 알린다(창이 열린 동안 안내 줄은 덮여 있다).
  const [note, setNote] = useState('');
  const shown = useRef(person);
  shown.current = person;
  const tell = useCallback((text: string) => { if (shown.current !== null) setNote(text); else now.current.say(text); }, []);
  useEffect(() => setNote(''), [person]);
  // 열려 있는데 보여 줄 것이 없어졌다(서버에 그 기능이 없다 · 명단에서 빠졌다): 창이 열린 것으로 남지 않게 닫는다.
  const able = !!access?.allowed && !!sync && (doodles !== null || stickies !== null);
  useEffect(() => { if (person !== null && !able) now.current.close(); }, [person, able]);

  // ── 그리던 낙서 ──
  const drafts = useRef(new Map<string, OfficeSpotDraft>());
  const [drawing, setDrawing] = useState<{ person: string; draft: OfficeSpotDraft } | null>(null);
  const [busy, setBusy] = useState(false), sending = useRef<OfficeSpotDraft | null>(null);
  const drawn = useRef(drawing);
  drawn.current = drawing;
  useEffect(() => { drafts.current.clear(); setDrawing(null); }, [me.id]);
  /** 그리기를 멈춘다. 바꾼 점이 있으면 남겨 두고 그렇다고 알린다. */
  const stopDrawing = useCallback(() => {
    const one = drawn.current;
    if (!one) return;
    setDrawing(null);
    if (sending.current === one.draft) return;
    if (officeSpotDrawn(one.draft)) tell(KEPT); else drafts.current.delete(one.person);
  }, [tell]);
  // 창이 닫혔다(또는 다른 책상으로 바뀌었다).
  useEffect(() => { if (drawn.current && drawn.current.person !== person) stopDrawing(); }, [person, stopDrawing]);
  // 그 창에서 그리려고 남의 의자에 앉았으면(startDrawing 의 sitAt) 창이 닫힐 때 일어나 서 있던 곳으로 — 주인의 의자를 차지한 채 남지 않는다.
  useEffect(() => (person === null ? undefined : () => stage.current?.leaveSpot()), [person]);

  const doodleOf = (who: string): OfficeDoodle | null => doodles?.get(who) ?? null;
  const startDrawing = () => {
    if (person === null) return;
    stage.current?.sitAt(person);
    const draft = drafts.current.get(person) ?? officeSpotDraft(doodleOf(person));
    drafts.current.set(person, draft);
    setNote('');
    setDrawing({ person, draft });
  };
  const hang = async () => {
    const one = drawn.current;
    if (!one || !sync || sending.current) return;
    const changed = officeSpotDrawn(one.draft);
    sending.current = one.draft;
    setBusy(true);
    const { failed, over } = await sync.drawDoodle(one.person, officeDoodleCopy(one.draft.pixels), one.draft.base).catch(() => ({ failed: NOT_YET, over: null }));
    sending.current = null;
    setBusy(false);
    // 되지 않았으면 그리던 것이 그대로 남는다(창을 닫았으면 다시 열 때 이어 그린다).
    if (changed) recordDeskActivity(me.id, one.person, 'graffiti', failed);
    if (failed) { tell(failed); return; }
    if (drafts.current.get(one.person) === one.draft) drafts.current.delete(one.person);
    setDrawing((before) => (before === one ? null : before));
    tell(over ? `그사이 ${names.current(over)} 님이 그린 것 위에 얹었어요` : '낙서를 걸었어요');
  };
  const erase = async () => {
    if (person === null || !sync || busy) return;
    setBusy(true);
    const failed = await sync.eraseDoodle(person).catch(() => NOT_YET);
    setBusy(false);
    tell(failed || '낙서를 지웠어요');
  };

  // ── 못 본 쪽지와 새로 걸린 낙서 ──
  const papers = stickies?.get(me.id) ?? NO_PAPERS, mineOpen = person !== null && person === me.id;
  const [seenNow, setSeenNow] = useState<{ me: string; at: string } | null>(null);
  const seenAt = seenNow?.me === me.id && !(Date.parse(seen ?? '') > Date.parse(seenNow.at)) ? seenNow.at : seen;
  const latest = officeStickiesLatest(papers, me.id);
  const fresh = useMemo(() => (prefsReady && !mineOpen ? officeStickiesFresh(papers, seenAt, me.id) : 0), [prefsReady, mineOpen, papers, seenAt, me.id]);
  // 내 책상의 창을 열면(열어 둔 사이 온 것도) 본 것으로 친다.
  useEffect(() => {
    if (!mineOpen || !prefsReady || !latest || Date.parse(seenAt ?? '') >= Date.parse(latest)) return;
    setSeenNow({ me: me.id, at: latest });
    void saveOfficeSpotSeen({ load: loadPreferences, save: savePreferences }, me.id, latest, prefsExisted.current)
      .then((saved) => { if (saved) prefsExisted.current = true; });
  }, [mineOpen, prefsReady, latest, seenAt, me.id, prefsExisted]);

  // 들어와서 서버의 답을 처음 읽었을 때 한 번: 그사이 붙은 쪽지가 있으면 알린다. 그 뒤로는 새로 걸린 낙서만 알린다(쪽지는 단추의 수로 보인다).
  // 다시 들어왔으면 지난번의 사본으로 곧바로 열린다(phase 는 벌써 ready 다): 그것은 아직 들은 것이 아니다.
  const ready = state?.phase === 'ready' && state.reads > 0 && prefsReady, mine = doodles?.get(me.id) ?? null;
  const heard = useRef<{ sync: OfficeSceneSync; version: number } | null>(null);
  useEffect(() => {
    if (!ready || !sync || (!doodles && !stickies)) return;
    const version = mine?.version ?? 0, before = heard.current;
    heard.current = { sync, version };
    if (before?.sync !== sync) { if (fresh > 0) tell(`내 책상에 쪽지가 ${fresh}장 있어요. 모니터를 눌러 보세요.`); return; }
    if (mine?.pixels && version > before.version && mine.by !== me.id) tell(`${names.current(mine.by)} 님이 내 모니터에 낙서했어요`);
  }, [ready, sync, doodles, stickies, mine, fresh, me.id, tell]);

  const panel = person === null || !able || !access ? null : (
    <OfficeSpotPanel
      key={person} me={me.id} person={person} nameOf={nameOf} host={access.owner} canSave={access.canSave} reduce={input.reduce}
      doodle={doodleOf(person)} papers={stickies?.get(person) ?? NO_PAPERS} things={things.on ? things.onDesk(person) : null} palette={stage.current?.palette() ?? null}
      drawing={drawing?.person === person ? drawing.draft : null} kept={!!drafts.current.get(person) && drawing?.person !== person} busy={busy} note={note}
      onDraw={startDrawing} onDropDraft={() => { drafts.current.delete(person); setNote('그리던 낙서를 버렸어요'); }} onStopDrawing={stopDrawing} onHang={() => void hang()} onErase={() => void erase()}
      onStick={async (text, color, place) => {
        const failed = await sync.stick(person, text, color, place).catch(() => NOT_YET);
        recordDeskActivity(me.id, person, 'note', failed);
        return failed;
      }} onUnstick={(id) => sync.unstick(id).catch(() => NOT_YET)}
      onMoveSticky={(id, place) => sync.moveSticky(id, place).catch(() => NOT_YET)}
      onGrab={things.grab} onDecorate={input.openMyDesk} onClose={input.close}
    />
  );
  const left = [mine?.pixels ? '낙서' : '', papers.length > 0 ? `쪽지 ${papers.length}장` : ''].filter(Boolean).join(' · ');
  const desk: OfficeDeskMineInput | null = able && access && sync ? {
    me: me.id, nameOf, host: access.owner, canSave: access.canSave, doodle: mine, papers,
    onErase: () => sync.eraseDoodle(me.id).catch(() => NOT_YET), onUnstick: (id) => sync.unstick(id).catch(() => NOT_YET),
  } : null;
  return {
    stageOptions: stageOptions.current, attach, panel,
    badge: fresh > 0 ? <><span className="office-spot-badge" aria-hidden="true">{fresh}</span><span className="office-notes-sr">, 못 본 쪽지 {fresh}장</span></> : null,
    deskLine: left && able ? (
      <div className="office-spot-line">
        <span>{left}</span>
        <button type="button" className="office-deco-btn" onClick={() => input.open(me.id)}>보기</button>
      </div>
    ) : null,
    desk,
  };
}
