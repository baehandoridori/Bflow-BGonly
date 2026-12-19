/**
 * 사무실을 여는 길 — 저장해 둔 배치와 그림을 읽어 store 셋(배치 · 그림 · 내 책상)을 세우고, 함께 보는 사무실과 맞추는 줄(OfficeSceneSync)을
 * 거기에 잇는다. React · three · DOM 이 없다. 화면(OfficeView)은 여기서 받은 것을 그리고, 떠날 때 dispose() 를 부르기만 한다.
 *
 *  - **주인**(한솔)은 이 PC 의 두 파일을 읽어 바로 연다. 서버가 늦든 실패하든 기다리지 않는다. 출입의 답이 늦게 오면 join 으로 그때 잇는다.
 *    이을 것이 없으면(개발 실행 · 예전 실행 파일 · 서버에 아직 없음) sync 는 null 이고 지금까지의 혼자 쓰는 사무실 그대로다.
 *  - **손님**은 자기 그림 파일(내 캐릭터 · 내 색 · 직접 그린 소품)만 읽고, 배치는 서버의 것을 받은 뒤에 연다. 이 PC 의 배치 파일은 읽지도
 *    쓰지도 않는다. 나갔다 다시 들어오면 마지막에 본 사무실로 먼저 열고 바뀐 것만 받는다(앱이 켜져 있는 동안만 쥔다).
 *  - 바꾼 것은 **누른 그 자리에서 바로** 이 PC 의 파일에 쓰고, 다 쓴 뒤에 맞추는 줄에 알린다. 파일에는 늘 지금의 값을 통째로 쓴다.
 *  - 받은 것을 파일에 쓰는 짧은 사이에는 꾸미기가 켜지지 않고, 그사이의 손질(내 책상 · 내 캐릭터)은 받은 것을 다 쓴 뒤에 쓴다 — 옛 배치가 새
 *    배치를 덮지 않게.
 *  - 출입의 답을 모르는 채로 주인이 고친 것은 맞춤 표에 '이 앱이 고친 것'이라고만 적어 둔다. 적지 않으면 다음에 열 때 모르는 파일로 보고 묻는다.
 *  - 사무실을 떠날 때 배치나 그림 파일을 쓰는 코드는 없다.
 */
import { OFFICE_SAVED_ART } from '../../shared/officeArt.ts';
import type { OfficeSavedArt, OfficeSavedArtPiece, OfficeSavedAvatar } from '../../shared/officeArt.ts';
import type { OfficeThingKey } from '../../shared/officeDeed.ts';
import type { OfficeLayout, OfficeMyDesk, OfficeSavedLayout } from '../../shared/officeLayout.ts';
import { readOfficeSyncFile } from '../../shared/officeTogether.ts';
import type {
  OfficeAccess, OfficeAnswer, OfficeChatPage, OfficeGuestDeco, OfficePersonDesk, OfficeSceneSave, OfficeSceneSaved, OfficeSticky, OfficeStickyPlace, OfficeSyncAnswer, OfficeSyncFile, OfficeSyncHave, OfficeTitle,
} from '../../shared/officeTogether.ts';
import { OfficeArtStore, officeArtLibraryFromSaved, officeArtLibraryToSaved } from './domain/officeArtStore.ts';
import type { OfficeArtLibrary } from './domain/officeArtStore.ts';
import { officeDefaultDeco, officeSeatOf } from './domain/officeDeco.ts';
import { OfficeDecoStore } from './domain/officeDecoStore.ts';
import { OfficeDeskStore } from './domain/officeDeskStore.ts';
import type { OfficeTitles } from './domain/officeTitles.ts';
import { OfficeSceneSync, officeSceneMarkOf } from './domain/officeSceneSync.ts';
import type { OfficeSceneBridge, OfficeSceneCopy, OfficeSceneHost, OfficeScenePerson } from './domain/officeSceneSync.ts';
import { OFFICE_ART_NOTES, loadOfficeArt, officeDecoWithArt, saveOfficeArt } from './officeArtFile.ts';
import type { OfficeArtBridge } from './officeArtFile.ts';
import { OFFICE_DECO_NOTES, loadOfficeDeco, officeDecoToSaved, saveOfficeDeco } from './officeDecoFile.ts';
import type { OfficeLayoutBridge } from './officeDecoFile.ts';

/** window.electronAPI 가운데 여기서 쓰는 것. 예전 실행 파일에는 뒤의 것들이 없다 — 하나라도 없으면 잇지 않는다. */
export interface OfficeBridge extends OfficeLayoutBridge, OfficeArtBridge {
  officeSceneSync?: (have: OfficeSyncHave, as: string) => Promise<OfficeAnswer<OfficeSyncAnswer>>;
  officeSceneSave?: (save: OfficeSceneSave, as: string) => Promise<OfficeAnswer<OfficeSceneSaved>>;
  officeMeSave?: (part: 'desk' | 'avatar', value: unknown, as: string) => Promise<OfficeAnswer<{ version: number }>>;
  officeSyncFileGet?: (as: string) => Promise<unknown>;
  officeSyncFilePut?: (file: OfficeSyncFile, as: string) => Promise<void>;
  officeLayoutKeep?: (saved: OfficeSavedLayout | null, as: string) => Promise<boolean>;
  officeArtKeep?: (saved: OfficeSavedArt | null, as: string) => Promise<boolean>;
  officeLayoutSavedAt?: (as: string) => Promise<string | null>;
  /** 칭호 하나를 정한다. 이것만 없는 실행 파일에서도 나머지는 그대로 잇는다. */
  officeTitleSet?: (userId: string, title: OfficeTitle | null, as: string) => Promise<OfficeAnswer<Record<string, OfficeTitle>>>;
  // 낙서 · 쪽지 · 나가 있는 물건(v1.162.0). 칭호와 같다: 없으면 그 일만 못 한다.
  officeDoodleSave?: (owner: string, expected: number, data: string | null, as: string) => Promise<OfficeAnswer<{ version: number; at: string | null }>>;
  /** 또렷한 판과 함께 건다(v1.163.0). 없는 실행 파일에서는 위의 것으로 data 만 건다(서버가 또렷한 판을 비운다). */
  officeDoodleSaveFine?: (owner: string, expected: number, data: string, fine: string, as: string) => Promise<OfficeAnswer<{ version: number; at: string | null; fine?: false }>>;
  officeStickyAdd?: (owner: string, id: string, text: string, color: string, as: string) => Promise<OfficeAnswer<OfficeSticky>>;
  officeStickyRemove?: (id: string, as: string) => Promise<OfficeAnswer<{ id: string }>>;
  officeLooseSet?: (of: OfficeThingKey, at: { x: number; z: number } | null, as: string) => Promise<OfficeAnswer<{ ok: true }>>;
  // 쪽지의 자리와 크기(v1.163.0). 없으면 자리 없이 붙이고, 옮기기 · 크기만 못 한다.
  officeStickyAddAt?: (owner: string, id: string, text: string, color: string, place: OfficeStickyPlace, as: string) => Promise<OfficeAnswer<OfficeSticky>>;
  officeStickyMove?: (id: string, place: OfficeStickyPlace, as: string) => Promise<OfficeAnswer<OfficeSticky>>;
  /** 손님 그림 묶음(v1.164.0). 없으면 손님의 꾸미기를 보이지 않는다. */
  officeDecoSave?: (userId: string, expected: number, value: OfficeGuestDeco | null, as: string) => Promise<OfficeAnswer<{ version: number }>>;
  /** 내 '장난 받지 않기'를 계정에도 적는다(v1.170.0). 없으면 이 PC 의 설정과 실시간 표시만 쓴다(앞 버전과 같다). */
  officeNoPrankSet?: (on: boolean, as: string) => Promise<OfficeAnswer<{ on: boolean }>>;
}
/** 같이 있기의 다리 가운데 없어도 되는 것(뒤의 버전에서 더했다). */
type OfficeBridgeLater = 'officeTitleSet' | 'officeDoodleSave' | 'officeDoodleSaveFine' | 'officeStickyAdd' | 'officeStickyRemove' | 'officeLooseSet' | 'officeStickyAddAt' | 'officeStickyMove'
  | 'officeDecoSave' | 'officeNoPrankSet';

export interface OfficeOpening {
  bridge: OfficeBridge | null | undefined;
  me: string;
  /** 배치의 주인(꾸밀 수 있는 사람과 같은 사람이다). */
  owner: boolean;
  canEdit: boolean;
  /** 출입의 답. 아직 오지 않았으면 null — 주인은 그대로 열고, 답이 오면 join 을 부른다. */
  access: OfficeAccess | null;
  /** 배치 · 그림을 이 PC 에 저장하지 못했다는 글(저장되면 빈 글). 떠난 뒤에는 부르지 않는다. */
  onNote(text: string): void;
  onArtNote(text: string): void;
  /** 서버와 처음 맞추기 전에 기다릴 것(다른 사람들과 이어지기). 준 수는 그다음의 채팅만 받게 한다. 주인은 이것도 기다리지 않고 연다. */
  beforeSync?: () => Promise<number | undefined>;
  /** 맞추는 답에 채팅의 첫 쪽이 함께 왔다. */
  onChat?: (page: OfficeChatPage) => void;
}

export interface OfficeOpened {
  deco: OfficeDecoStore;
  art: OfficeArtStore;
  desk: OfficeDeskStore;
  /** 함께 보는 사무실과 맞추는 줄. 혼자 쓰는 사무실이면 null. */
  sync: OfficeSceneSync | null;
  note: string;
  artNote: string;
  /** 손님이 사무실을 받지 못했다. store 들은 빈 자리를 채운 것이라 그리지 않는다 — 치우고 다시 연다. */
  failed: boolean;
  /** 늦게 온 출입의 답으로 잇는다(주인만). 이미 이었거나 이을 것이 없으면 지금의 것을 그대로 준다. */
  join(access: OfficeAccess | null): OfficeSceneSync | null;
  dispose(): void;
}

/** 다시 열 때 이어 쓰는 사본 한 벌(앱이 켜져 있는 동안만). 계정이 다르면 쓰지 않고 버린다. turn 은 몇 번째로 연 사무실의 것인지다. */
let kept: { copy: OfficeSceneCopy; turn: number } | null = null;
let turns = 0;
/** 앞서 연 사무실이 받은 것을 두 파일에 쓰는 중이면 그것이 끝나는 때. 그 가운데에서 읽으면 새 그림과 옛 배치를 함께 보게 된다. */
let settling: Promise<unknown> = Promise.resolve();
/** 출입의 답 없이 고친 것을 맞춤 표에 적는 줄. 맞추는 줄은 이것이 끝난 뒤에 맞춤 표를 읽는다(여는 일은 기다리지 않는다). */
let marking: Promise<unknown> = Promise.resolve();

type Part = 'layout' | 'art';

export async function openOffice(options: OfficeOpening): Promise<OfficeOpened> {
  const { bridge, me, owner } = options, turn = ++turns, as = me || undefined;
  if (kept && kept.copy.me !== me) kept = null;
  const copy = kept?.copy ?? null;
  await settling;
  const [loaded, artLoaded] = await Promise.all([owner ? loadOfficeDeco(bridge) : null, loadOfficeArt(bridge)]);
  // 없는 그림으로 놓은 가구는 뺀다. 그림을 읽지 못한 날에는 감추기만 하고 배치 저장을 끈다.
  const mine = loaded && officeDecoWithArt(loaded, artLoaded);

  let sync: OfficeSceneSync | null = null, disposed = false;
  let deco!: OfficeDecoStore, desk!: OfficeDeskStore;
  const art = new OfficeArtStore({ initial: artLoaded.library, writable: artLoaded.writable, onCommit: () => commit('art') });

  // ─── 이 PC 의 파일에 쓰기 ───

  /** 이 PC 의 파일에 써도 되는가. 읽지 못한 파일은 덮어쓰지 않고, 손님은 배치 파일에 쓰지 않는다. */
  const writable: Record<Part, boolean> = { layout: !!mine?.writable, art: artLoaded.writable };
  const failed: Record<Part, boolean> = { layout: false, art: false };
  /** 나가 있는 저장의 수와, 그것이 모두 끝나(알리기까지) 는 때. */
  let flying = 0, line: Promise<unknown> = Promise.resolve();
  /** 받은 것을 파일에 쓰는 중이다 / 그사이에 바뀌어 나중에 쓸 파일. */
  let receiving = 0;
  const owed = new Set<Part>();

  /** 파일에 적을 그림. 손님의 파일에는 사무실의 그림을 적지 않는다(함께 보는 것이지 내 것이 아니다). 알리는 동안에는 한 번만 옮긴다. */
  let told: OfficeSavedArt | null = null;
  const savedArt = (): OfficeSavedArt => told ?? officeArtLibraryToSaved(art.library());
  const putArt = (saved: OfficeSavedArt): Promise<void> => {
    if (!bridge?.officeArtPut) return Promise.reject(new Error(OFFICE_ART_NOTES.unavailable));
    return bridge.officeArtPut(owner ? saved : { ...saved, arts: [] }, as);
  };
  const put = (part: Part): Promise<void> => {
    if (part === 'layout') return saveOfficeDeco(bridge, deco.getState().deco, desk.getState(), as);
    return owner ? saveOfficeArt(bridge, art.library(), as) : putArt(savedArt());
  };
  const say = (part: Part, text: string) => { if (disposed) return; if (part === 'layout') options.onNote(text); else options.onArtNote(text); };
  /** 맞추는 줄에 '바뀌었고, 파일에도 썼다'고 알린다. 아직 나가 있는 저장이 있거나 쓰지 못한 것이 있으면 다음 저장이 알린다. */
  const tell = (leaving = false) => {
    if (disposed || (flying > 0 && !leaving) || failed.layout || failed.art) return;
    if (!sync) { markOwn(); return; }
    told = officeArtLibraryToSaved(art.library());
    try { sync.sceneChanged(); sync.deskChanged(); sync.avatarChanged(); } finally { told = null; }
  };
  const commit = (part: Part): void => {
    if (receiving > 0 && writable[part]) { owed.add(part); return; }
    if (!writable[part]) { tell(); return; }
    flying++;
    const done = put(part).then(() => { failed[part] = false; say(part, ''); }, () => {
      failed[part] = true;
      say(part, part === 'layout' ? OFFICE_DECO_NOTES.saveFailed : OFFICE_ART_NOTES.saveFailed);
    }).then(() => { flying--; tell(); });
    line = Promise.all([line, done]);
  };
  /** 받은 것을 넣는다: 나가 있던 저장이 끝난 뒤에 시작하고, 그동안의 손질은 끝난 뒤에 쓴다. */
  const receive = (run: () => Promise<void>): Promise<void> => {
    receiving++;
    const done = line.then(run).finally(() => {
      receiving--;
      const late = [...owed];
      owed.clear();
      for (const part of late) commit(part);
    });
    line = done.catch(() => undefined);
    settling = Promise.all([settling, line]);
    return done;
  };

  // ─── 맞추는 줄이 보는 화면 ───

  /** 손님: store 를 세우기 전에 받은 것. 다시 연 것이면 지난번에 본 사무실. */
  let given = owner ? null : copy?.scene ?? null, givenDesk: OfficeMyDesk | null = owner ? null : copy?.desk ?? null;
  /** 주인: 출입의 답이 늦게 올 때를 위해 적어 둔 '열었을 때의 것'. 그사이 바꾼 것과 가리는 데만 쓴다. */
  let answered = !!options.access, first: { scene: ReturnType<OfficeSceneHost['scene']>; me: ReturnType<OfficeSceneHost['me']> } | null = null, showFirst = false;
  const deskWithArts = (): OfficePersonDesk => {
    const on: OfficePersonDesk | OfficeMyDesk = desk?.getState() ?? givenDesk ?? { items: [] }, { deskArts } = savedArt();
    return { items: on.items.map((item) => ({ ...item })), ...(on.look ? { look: { ...on.look } as Record<string, number> } : {}), ...(deskArts ? { arts: deskArts } : {}) };
  };
  /**
   * 출입의 답을 아직 모르는 주인이 고쳐 이 PC 에 썼다: 맞춤 표가 열었을 때의 파일을 '이 앱이 쓴 것'으로 알고 있을 때만, 지금 것도 그렇다고 적는다.
   * 다른 것(옛 버전 · 개발용 앱 · 되살린 파일)이 고쳐 쓴 파일은 적지 않는다 — 그때는 묻는 것이 맞다. 파일을 읽지 못한 날도 적지 않는다. 서버에는 묻지 않는다.
   */
  const markOwn = (): void => {
    if (!first || answered || !writable.layout || !artLoaded.known || !hasSync(bridge)) return;
    const scene = sceneNow();
    marking = marking.then(async () => {
      const file = readOfficeSyncFile(await bridge.officeSyncFileGet(me)), mark = officeSceneMarkOf(scene);
      if (!first || !file || file.local === mark || file.local !== officeSceneMarkOf(first.scene)) return;
      await bridge.officeSyncFilePut({ ...file, local: mark }, me);
      first = { ...first, scene };
    }).catch(() => undefined);
  };
  const sceneNow = () => ({ layout: deco.getState().deco.layout, arts: savedArt().arts });
  const meNow = () => ({ desk: deskWithArts(), avatar: savedArt().avatar });
  const host: OfficeSceneHost = {
    scene: () => (showFirst && first ? first.scene : sceneNow()),
    me: () => (showFirst && first ? first.me : meNow()),
    applyScene: (layout: OfficeLayout, arts: readonly OfficeSavedArtPiece[]) => receive(async () => {
      if (!owner && !deco) { given = { layout, arts }; return; }
      const next = { layout, mySeat: officeSeatOf(layout, me) };
      if (writable.layout && writable.art) {
        await putArt({ ...savedArt(), arts: [...arts] });
        try { await saveOfficeDeco(bridge, next, desk.getState(), as); }
        // 그림만 새것이 되면 다음에 열 때 옛 배치의 그림이 없다: 화면의 것으로 되돌려 두고 실패를 알린다.
        catch (error) { await putArt(savedArt()).catch(() => undefined); throw error; }
      }
      art.receive({ arts });
      deco.replace(next);
    }),
    applyMe: (part, value) => receive(async () => {
      const next = savedArt(), avatar = part === 'avatar' ? value as OfficeSavedAvatar | null : next.avatar;
      const got = part === 'desk' ? value as OfficePersonDesk | null : null;
      const { deskArts, ...rest } = next, arts = part === 'desk' ? got?.arts : deskArts;
      if (writable.art && (!owner || writable.layout)) await putArt({ ...rest, avatar, ...(arts ? { deskArts: arts } : {}) });
      if (part === 'avatar') { art.receive({ avatar }); return; }
      const on: OfficeMyDesk = { items: got?.items ?? [], ...(got?.look ? { look: got.look as OfficeMyDesk['look'] } : {}) };
      if (owner && writable.layout && writable.art) await saveOfficeDeco(bridge, deco.getState().deco, on, as);
      art.receive({ deskArts: got?.arts ?? [] });
      if (desk) desk.receive(on); else givenDesk = on;
    }),
    editing: () => !!deco?.getState().edit.on,
  };

  const makeSync = (): OfficeSceneSync | null => {
    const made = syncBridge(bridge, me, (what) => failed[what] ? (what === 'layout' ? officeDecoToSaved(deco.getState().deco, desk.getState()) : savedArt()) : null);
    if (!made) return null;
    sync = new OfficeSceneSync({
      bridge: made, host, me, owner, canSave: owner || !!options.access?.canSave, copy,
      opened: { stored: !!mine?.stored, writable: owner ? writable.layout : true, known: artLoaded.known },
    });
    sync.onChat = options.onChat;
    return sync;
  };
  /** 서버와 맞추기 시작한다. 기다릴 것이 있으면(beforeSync) 그것이 끝난 뒤에. */
  const start = async (run: OfficeSceneSync): Promise<void> => {
    if (!options.beforeSync) return run.start();
    run.seen();
    const after = await options.beforeSync().catch(() => undefined);
    return disposed ? undefined : run.start(after);
  };

  const join = (access: OfficeAccess | null): OfficeSceneSync | null => {
    if (access) answered = true;
    if (sync || disposed || !owner || !access?.canSave) return sync;
    const made = makeSync();
    if (!made) return null;
    // 맞춤 표에 적던 것이 끝난 뒤에 시작한다: first 는 맞춤 표가 아는 마지막 것이다.
    void marking.then(() => {
      if (disposed) return undefined;
      showFirst = true;
      try { made.seen(); } finally { showFirst = false; first = null; }
      return start(made);
    });
    return made;
  };
  const opened = (bad = false): OfficeOpened => ({
    deco, art, desk, sync, note: mine?.note ?? '', artNote: artLoaded.note, failed: bad, join,
    dispose: () => {
      if (disposed) return;
      // 방금 바꾸고 바로 떠난다: 이미 메인으로 보낸 저장이니 기다리지 않고 알린다. 알리지 않으면 다음에 열 때 내가 쓴 파일을 모르는 파일로 안다.
      if (flying > 0) tell(true);
      disposed = true;
      if (!sync) return;
      sync.dispose();
      // 먼저 연 사무실이 늦게 치워져도 나중 것의 사본을 덮지 않는다.
      if (!kept || kept.turn < turn) kept = { copy: sync.copy(), turn };
    },
  });

  if (owner && mine) {
    deco = new OfficeDecoStore({ initial: mine.deco, canEdit: options.canEdit, me: as, onCommit: () => commit('layout'), held: () => receiving > 0 });
    desk = new OfficeDeskStore({ initial: mine.myDesk, onCommit: () => commit('layout') });
    if (options.access?.canSave) { const made = makeSync(); if (made) void start(made); }
    else if (hasSync(bridge)) first = { scene: sceneNow(), me: meNow() };
    return opened();
  }

  // 손님
  const enter = (scene: { layout: OfficeLayout; arts: readonly OfficeSavedArtPiece[] }) => {
    art.receive({ arts: scene.arts });
    deco = new OfficeDecoStore({ initial: { layout: scene.layout, mySeat: null }, canEdit: false, me: as });
    desk = new OfficeDeskStore({ initial: givenDesk, onCommit: () => { if (!disposed) sync?.deskChanged(); } });
  };
  const made = makeSync();
  if (made && given) { enter(given); void start(made); return opened(); }
  if (made) await start(made);
  const ready = given as { layout: OfficeLayout; arts: readonly OfficeSavedArtPiece[] } | null;
  if (ready) { enter(ready); return opened(); }
  deco = new OfficeDecoStore({ initial: officeDefaultDeco(), canEdit: false });
  desk = new OfficeDeskStore({ initial: null });
  return opened(true);
}

/** 같이 있기의 다리가 다 있는가. */
function hasSync(bridge: OfficeBridge | null | undefined): bridge is Required<Omit<OfficeBridge, OfficeBridgeLater>> & Pick<OfficeBridge, OfficeBridgeLater> {
  return !!(bridge?.officeSceneSync && bridge.officeSceneSave && bridge.officeMeSave && bridge.officeSyncFileGet && bridge.officeSyncFilePut
    && bridge.officeLayoutKeep && bridge.officeArtKeep && bridge.officeLayoutSavedAt);
}

/** 맞추는 줄의 다리. screen 은 마지막 저장이 실패해 파일이 화면보다 옛것일 때 남길 화면의 값(아니면 null — 파일을 그대로 남긴다). */
function syncBridge(bridge: OfficeBridge | null | undefined, me: string, screen: (what: Part) => OfficeSavedLayout | OfficeSavedArt | null): OfficeSceneBridge | null {
  if (!hasSync(bridge)) return null;
  const { officeTitleSet, officeDoodleSave, officeDoodleSaveFine, officeStickyAdd, officeStickyRemove, officeLooseSet, officeStickyAddAt, officeStickyMove, officeDecoSave } = bridge;
  const { officeNoPrankSet } = bridge;
  return {
    ...(officeNoPrankSet ? { saveNoPrank: (on: boolean) => officeNoPrankSet(on, me) } : {}),
    ...(officeDecoSave ? { saveDeco: (userId, expected, value) => officeDecoSave(userId, expected, value, me) } : {}),
    ...(officeStickyAddAt ? { addStickyAt: (owner, id, text, color, place) => officeStickyAddAt(owner, id, text, color, place, me) } : {}),
    ...(officeStickyMove ? { moveSticky: (id, place) => officeStickyMove(id, place, me) } : {}),
    ...(officeTitleSet ? { saveTitle: (userId, title) => officeTitleSet(userId, title, me) } : {}),
    // 또렷한 판(fine)은 그 길이 있을 때만 싣는다 — 예전 실행 파일에는 그 길이 없다(그러면 서버에는 data 만 가고 또렷한 판은 비워진다 —
    // 답에 fine: false 를 실어 화면도 data 만 쥐게 한다. 메인이 옛 서버에서 넷 인자로 다시 부른 때와 같다).
    ...(officeDoodleSave ? {
      saveDoodle: (owner: string, expected: number, data: string | null, fine?: string | null) => (typeof fine === 'string' && data !== null && officeDoodleSaveFine
        ? officeDoodleSaveFine(owner, expected, data, fine, me)
        : officeDoodleSave(owner, expected, data, me).then((answer) => (answer.ok && typeof fine === 'string' ? { ok: true as const, value: { ...answer.value, fine: false as const } } : answer))),
    } : {}),
    ...(officeStickyAdd ? { addSticky: (owner, id, text, color) => officeStickyAdd(owner, id, text, color, me) } : {}),
    ...(officeStickyRemove ? { removeSticky: (id) => officeStickyRemove(id, me) } : {}),
    ...(officeLooseSet ? { setLoose: (of, at) => officeLooseSet(of, at, me) } : {}),
    sync: (have) => bridge.officeSceneSync(have, me),
    saveScene: (save) => bridge.officeSceneSave(save, me),
    saveMe: (part, value) => bridge.officeMeSave(part, value, me),
    readFile: async () => { await marking; return readOfficeSyncFile(await bridge.officeSyncFileGet(me)); },
    writeFile: (file) => bridge.officeSyncFilePut(file, me),
    keepOther: async (what, saved) => {
      const value = saved ?? screen(what);
      try { return await (what === 'layout' ? bridge.officeLayoutKeep(value as OfficeSavedLayout | null, me) : bridge.officeArtKeep(value as OfficeSavedArt | null, me)); } catch { return false; }
    },
    localSavedAt: async () => { try { return await bridge.officeLayoutSavedAt(me); } catch { return null; } },
  };
}

// ─── 다른 사람들 ───

export interface OfficeOpeningMember {
  id: string; name: string; desk: OfficePersonDesk | null; avatar: OfficeArtLibrary['avatar']; title: OfficeTitle | null;
  /** 계정에 '장난 받지 않기'를 켜 둔 사람(v1.170.0). 사무실을 안 보고 앱만 켠 동안에도 남이 의자를 끌지 못하게 한다. 끈 사람 · 모르는 사람에게는 칸이 없다. */
  noPrank?: true;
}
const avatars = new WeakMap<OfficeSavedAvatar, OfficeArtLibrary['avatar']>();
/** 저장된 캐릭터 → 그릴 수 있는 그림. 같은 값이면 늘 같은 객체다(무대가 바뀐 사람만 다시 굽는다). */
function avatarOf(saved: OfficeSavedAvatar | null): OfficeArtLibrary['avatar'] {
  if (!saved) return null;
  if (!avatars.has(saved)) avatars.set(saved, officeArtLibraryFromSaved({ version: OFFICE_SAVED_ART.version, avatar: saved, arts: [], colors: [] }).avatar);
  return avatars.get(saved) ?? null;
}

/** 무대에 세울 사람들: 들어올 수 있는 사람 가운데 지금 팀원인 사람(나를 뺀다). 이름은 늘 팀원 목록의 것이다. */
export function officeMembersFrom(
  allowed: readonly string[], users: readonly { id: string; name: string }[], people: ReadonlyMap<string, OfficeScenePerson>, me: string,
  titles: OfficeTitles | null = null, noPrank: ReadonlySet<string> | null = null,
): OfficeOpeningMember[] {
  return allowed.filter((id) => id !== me).flatMap((id) => {
    const user = users.find((one) => one.id === id), person = people.get(id);
    return user ? [{ id, name: user.name, desk: person?.desk ?? null, avatar: avatarOf(person?.avatar ?? null), title: titles?.get(id) ?? null, ...(noPrank?.has(id) ? { noPrank: true as const } : {}) }] : [];
  });
}

// ─── 끊긴 동안 다시 묻기 ───

/** 서버에 닿지 못한 뒤 다시 물어볼 때까지 기다리는 시간(차례대로 한 번씩). 세 번 물어도 안 되면 그친다 — 되풀이가 아니다. */
export const OFFICE_REASK_MS = [30_000, 120_000, 600_000] as const;
interface ReaskClock { setTimeout(run: () => void, ms: number): unknown; clearTimeout(timer: unknown): void }
const CLOCK: ReaskClock = { setTimeout: (run, ms) => globalThis.setTimeout(run, ms), clearTimeout: (timer) => { globalThis.clearTimeout(timer as ReturnType<typeof setTimeout>); } };

/** 다시 묻기를 건다. ask 는 서버에 닿았으면 참을 준다 — 그러면 끝난다. 돌려준 함수를 부르면 멈춘다(떠남 · 창이 가려짐). */
export function reaskOffice(ask: () => Promise<boolean>, clock: ReaskClock = CLOCK): () => void {
  let timer: unknown = null, stopped = false, tries = 0;
  const arm = () => {
    if (stopped || tries >= OFFICE_REASK_MS.length) return;
    timer = clock.setTimeout(() => { tries++; void ask().catch(() => false).then((reached) => { if (!reached) arm(); }); }, OFFICE_REASK_MS[tries]);
  };
  arm();
  return () => { stopped = true; if (timer !== null) clock.clearTimeout(timer); };
}
