/**
 * 손님 그림 놓기(v1.164.0) — 사무실 명단의 사람이 직접 그린 그림(세워 두기 · 바닥에 깔기)을 그려 사무실에 놓는다. OfficeView 가 한 번 부른다.
 *
 *  - 손님: '꾸미기'를 누르면 그 사람만의 꾸미기 상자(OfficeDecoStore)와 그림판(OfficeArtStore)을 만든다. 상자의 배치는 사무실의 배치에 손님들이
 *    놓은 것을 더한 것이고 내 것만 고른다(domain/officeGuestDeco.ts). 손을 뗄 때 · 한 획이 끝날 때마다 모았다가(마지막 손길 뒤 4초, 길어도 20초 —
 *    내 캐릭터 · 책상의 저장과 같다) 내 묶음 전부를 맞추는 줄(saveDeco)로 보내고, 꾸미기를 끝내면 곧바로 보낸다.
 *    저장하지 못하면 꾸미기를 닫고(서버의 것으로 돌아간다) 알린다.
 *  - 사무실의 주인: 꾸미는 중에 손님이 놓은 것을 누르면 고르고, '지우기'(Del)만 한다(그림은 손님의 것으로 남는다).
 *  - 모두: 맞추기의 손님 묶음(state.decos)을 무대에 준다(OfficeStage.setGuests).
 * 같이 있기가 없거나 서버에 그 자리가 없으면(옛 서버) 아무것도 보이지 않는다.
 *
 * stageOptions 와 attach 는 늘 같은 참조라야 한다(달라지면 무대를 다시 세운다 — 본은 useOfficeLive.tsx).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { OFFICE_SAVED_ART } from '@/shared/officeArt';
import type { OfficeSavedArtPiece } from '@/shared/officeArt';
import { OFFICE_GUEST_ARTS_MAX, OFFICE_GUEST_ITEMS_MAX } from '@/shared/officeTogether';
import type { OfficeAccess, OfficeGuestItem } from '@/shared/officeTogether';
import { OfficeArtStore, officeArtLibraryFromSaved, officeArtLibraryToSaved } from './domain/officeArtStore';
import { OfficeDecoStore } from './domain/officeDecoStore';
import { officeGuestEditDeco, officeGuestFixed, officeGuestItemsOf } from './domain/officeGuestDeco';
import type { OfficeGuestDecoRead } from './domain/officeGuestDeco';
import type { OfficePanelSize } from './domain/officePanelSize';
import type { OfficeSceneSync, OfficeSceneSyncState } from './domain/officeSceneSync';
import type { OfficeStage, OfficeStageOptions } from './render/OfficeStage';
import { OfficeGuestDecoPanel } from './ui/OfficeGuestDecoPanel';

/** 손님이 꾸미는 동안의 상자 둘. send: 모아 둔 고침을 곧바로 보낸다(꾸미기를 끝낼 때). */
export interface OfficeGuestEdit { deco: OfficeDecoStore; art: OfficeArtStore; send(): void }

export interface OfficeGuestDecoInput {
  me: string;
  /** 사무실의 주인인가(주인은 손님의 것을 지우기만 한다). */
  owner: boolean;
  access: OfficeAccess | null;
  sync: OfficeSceneSync | null;
  state: OfficeSceneSyncState | null;
  /** 사무실의 꾸미기 상자와 내 그림판(색만 빌린다). 아직 없으면 null. */
  deco: OfficeDecoStore | null;
  art: OfficeArtStore | null;
  /** 무대를 그릴 수 있다(문제가 없다). */
  ready: boolean;
  /** 손님이 꾸미는 동안의 상자(OfficeView 가 쥔다 — 꾸미기 상태를 그 상자에서 읽는다). */
  edit: OfficeGuestEdit | null;
  setEdit(next: OfficeGuestEdit | null): void;
  users: readonly { id: string; name: string }[];
  say(text: string): void;
  focusStage(): void;
  size: OfficePanelSize;
  onSize(next: OfficePanelSize): void;
}

export interface OfficeGuestDecoHook {
  /** 늘 같은 참조. */
  stageOptions: Pick<OfficeStageOptions, 'onGuestPick' | 'onGuestRemove'>;
  /** 늘 같은 참조. 무대를 세운 바로 뒤와 치우기 바로 앞에 부른다. */
  attach(stage: OfficeStage | null): void;
  /** 손님의 '꾸미기' 단추(쓸 수 없으면 null). */
  button: ReactNode;
  /** 손님이 꾸미는 동안의 패널. */
  panel: ReactNode;
  /** 주인이 고른 손님의 것(꾸미기 패널의 '고른 가구' 줄). 없으면 null. */
  picked: { name: string; onRemove(): void } | null;
}

const NO_STORE = () => () => {};
/** 고친 뒤 보내기까지 기다리는 때와, 계속 고쳐도 이만큼 지나면 보내는 때(ms). */
export const OFFICE_GUEST_WAIT_MS = 4_000;
export const OFFICE_GUEST_WAIT_MAX_MS = 20_000;
const LIMIT = `그림은 ${OFFICE_GUEST_ITEMS_MAX}개까지 놓을 수 있어요.`;

const guestArts = (edit: OfficeGuestEdit): OfficeSavedArtPiece[] =>
  officeArtLibraryToSaved({ avatar: null, arts: [...edit.art.getState().arts], colors: [] }).arts;

/** 손님의 배치는 이미 setEditDeco에서 즉시 그린다. 그림도 저장을 기다리지 않고, 내 것만 바꾼 사본을 무대에 준다. */
function guestsForStage({ me, edit, state }: OfficeGuestDecoInput) {
  const decos = state?.decos ?? null;
  if (!edit || !decos) return decos;
  return new Map(decos).set(me, { arts: guestArts(edit), items: decos.get(me)?.items ?? [] });
}

/** 보낼 내 묶음: 그림은 그림판의 것 그대로(놓지 않은 것도), 놓은 것은 꾸미기 상자의 배치에서. 아무것도 없으면 null. */
function guestValue(edit: OfficeGuestEdit, me: string, fixed: (id: string) => boolean): OfficeGuestDecoRead | null {
  const arts = guestArts(edit);
  const ids = new Set(arts.map((piece) => piece.id));
  const items: OfficeGuestItem[] = officeGuestItemsOf(edit.deco.getState().deco.layout, me, fixed).filter((item) => ids.has(item.art));
  return arts.length === 0 && items.length === 0 ? null : { arts, items };
}

export function useOfficeGuestDeco(input: OfficeGuestDecoInput): OfficeGuestDecoHook {
  const now = useRef(input), stage = useRef<OfficeStage | null>(null);
  now.current = input;
  const { me, owner, access, sync, state, deco, art, ready, edit, setEdit, users, focusStage, size, onSize } = input;
  const decos = state?.decos ?? null;
  // 손님이 쓸 수 있는가: 명단에 있고, 서버에 손님 그림의 자리가 있고, 적을 수 있다.
  const able = !owner && !!me && !!access && !!deco && !!art && ready && decos !== null && !!sync?.canSaveDeco();
  const [pick, setPick] = useState<{ person: string; item: string } | null>(null);

  const parts = useRef<Pick<OfficeGuestDecoHook, 'stageOptions' | 'attach'> | null>(null);
  parts.current ??= {
    stageOptions: {
      onGuestPick: (next) => setPick(next),
      onGuestRemove: (target) => {
        const { sync: line, say: tell, owner: isOwner } = now.current;
        if (!isOwner || !line) return;
        void line.saveDeco(target.person, (cur) => cur && { arts: cur.arts, items: cur.items.filter((item) => item.id !== target.item) })
          .then((failed) => tell(failed || '지웠어요.'));
      },
    },
    attach: (next) => {
      stage.current = next;
      next?.setGuests(guestsForStage(now.current));
      next?.setEditDeco(now.current.edit?.deco ?? null);
    },
  };
  // 주인만 손님의 것을 누른다: 주인이 아니면 무대에 고르는 길을 주지 않는다.
  const stageOptions = owner ? parts.current.stageOptions : NO_PICK;

  // 닫을 때는 사무실의 상자로 먼저 복귀해야 실패하거나 지운 그림도 무대에서 함께 치워진다.
  useEffect(() => { stage.current?.setEditDeco(edit?.deco ?? null); }, [edit]);
  useEffect(() => { stage.current?.setGuests(guestsForStage(now.current)); }, [decos, edit, me]);
  // 꾸미기가 끝나면 모아 둔 고침을 곧바로 보낸다. 사무실을 떠날 때도 — 그래서 레이아웃 효과다: 맞추는 줄을 닫는 효과(OfficeView)보다 먼저 돈다.
  useLayoutEffect(() => () => edit?.send(), [edit]);
  // 쓸 수 없게 됐으면(명단에서 빠졌다 · 같이 있기가 꺼졌다) 꾸미기를 닫는다.
  useEffect(() => { if (edit && !able) setEdit(null); }, [edit, able, setEdit]);
  // 꾸미기 상자가 스스로 꺼졌다(Esc 등): 닫는다.
  const editOn = useSyncExternalStore(edit ? edit.deco.subscribe : NO_STORE, () => (edit ? edit.deco.getState().edit.on : false));
  useEffect(() => { if (edit && !editOn) setEdit(null); }, [edit, editOn, setEdit]);

  const start = useCallback(() => {
    const { decos: told } = now.current.state ?? { decos: null };
    if (!deco || !art || !sync || !told) return;
    const base = deco.getState().deco, mine = told.get(me) ?? null;
    const fixed = officeGuestFixed(me, new Set(base.layout.props.map((prop) => prop.id)));
    const library = officeArtLibraryFromSaved({ version: OFFICE_SAVED_ART.version, avatar: null, arts: mine?.arts ?? [], colors: [...art.getState().colors] });
    let sent = JSON.stringify(mine ?? null), timer: ReturnType<typeof setTimeout> | null = null, since = 0, failed = false;
    const made: { edit: OfficeGuestEdit | null } = { edit: null };
    const send = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null; since = 0;
      const current = made.edit;
      if (!current || failed) return;
      const value = guestValue(current, me, fixed), text = JSON.stringify(value);
      if (text === sent) return;
      sent = text;
      void sync.saveDeco(me, () => value).then((why) => {
        if (!why) return;
        // 서버의 것으로 돌아간다: 꾸미기를 닫고 알린다(다시 열면 서버의 것에서 시작한다). 모아 둔 것도 보내지 않는다.
        failed = true;
        if (now.current.edit === current) now.current.setEdit(null);
        now.current.say(why);
      });
    };
    const save = () => {
      const current = made.edit;
      if (!current || failed) return;
      if (officeGuestItemsOf(current.deco.getState().deco.layout, me, fixed).length > OFFICE_GUEST_ITEMS_MAX) { current.deco.undo(); current.deco.note(LIMIT); return; }
      const at = Date.now();
      since ||= at;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(send, Math.max(0, Math.min(OFFICE_GUEST_WAIT_MS, since + OFFICE_GUEST_WAIT_MAX_MS - at)));
    };
    const artStore = new OfficeArtStore({
      initial: library, maxArts: OFFICE_GUEST_ARTS_MAX,
      onCommit: () => {
        if (!failed && made.edit && now.current.edit === made.edit) stage.current?.setGuests(guestsForStage(now.current));
        save();
      },
    });
    const decoStore = new OfficeDecoStore({
      initial: officeGuestEditDeco(base, told), canEdit: true, me, fixed, onCommit: save,
      recent: { list: () => artStore.getState().colors, remember: (hex) => artStore.rememberColor(hex) },
    });
    made.edit = { deco: decoStore, art: artStore, send };
    decoStore.setOn(true);
    setEdit(made.edit);
  }, [deco, art, sync, me, setEdit]);

  const button = able ? (
    <button type="button" className="office-deco-toggle" aria-pressed={!!edit} onClick={() => { if (edit) { edit.deco.setOn(false); setEdit(null); focusStage(); } else start(); }}>
      {edit ? '꾸미기 끝내기' : '꾸미기'}
    </button>
  ) : null;
  const panel = able && edit ? (
    <OfficeGuestDecoPanel store={edit.deco} art={edit.art} me={me} onSettle={focusStage} size={size} onSize={onSize} />
  ) : null;

  // 주인이 고른 손님의 것: 꾸미기를 끝내면 무대가 풀어 준다.
  const pickedName = pick ? users.find((user) => user.id === pick.person)?.name ?? '다른 사람' : '';
  const picked = owner && pick ? {
    name: pickedName,
    onRemove: () => parts.current?.stageOptions.onGuestRemove?.(pick),
  } : null;
  useEffect(() => { if (!owner) setPick(null); }, [owner]);

  return { stageOptions, attach: parts.current.attach, button, panel, picked };
}

const NO_PICK: Pick<OfficeStageOptions, 'onGuestPick' | 'onGuestRemove'> = {};
