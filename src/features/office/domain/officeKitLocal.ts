/**
 * 내 캐릭터 보관 넷(옷장 · 동작 · 시선 · 기록)의 '이 PC 의 것'을 계정 맞추기(domain/officeKitSync.ts)가 읽고 바꾸는 길.
 * 저장소의 열쇠와 읽기는 각 보관의 것을 그대로 쓰고(열쇠를 옮기지 않는다 — 지금 있는 것이 사라진다), 바꿀 때는 그 보관을 거쳐 화면도 따라온다.
 *
 * replace 는 '지금 글을 보고 바꾸기'다: change 가 지금 글을 받아 새 글(또는 false — 그사이 바뀌었으니 그만둔다)을 돌려준다. 시선 · 동작 · 옷장은
 * 읽고 쓰는 사이에 다른 일이 끼지 않고(한 번에 도는 코드), 기록은 묶음을 합치는 일과 같은 잠금 안에서 한다.
 */
import type { OfficeKitPart } from '../../../shared/officeKit.ts';
import { decodeOfficeEyes, eyeStore, officeEyesKey } from './eyeStore.ts';
import type { EyeStore } from './eyeStore.ts';
import { decodeOfficeAnimation, officeAnimation, officeAnimationKey } from './officeAnimation.ts';
import type { OfficeAnimationStore } from './officeAnimation.ts';
import { officeKitEditedAt, officeKitSetEdited } from './officeKitEdits.ts';
import { officeClosetRead } from './officeKitMerge.ts';
import { officeRecordsReplace, officeRecordsText } from './officeRecords.ts';
import type { OfficeRecordLocks } from './officeRecords.ts';

/** 옷장의 열쇠(ui/OfficeWardrobe.tsx 와 같다). */
export const officeClosetKey = (account: string) => 'bflow:baeside:wardrobe:v1:' + account;
/** 계정 맞추기가 이 PC 의 것을 바꿨다는 알림(창 안의 이벤트 — detail: { part, account }). 옷장처럼 스스로 다시 읽는 화면이 듣는다. */
export const OFFICE_KIT_LOCAL_EVENT = 'bflow:office-kit-local';

/** 계정 맞추기가 그 계정의 옷장을 바꿀 때마다 부른다(ui/OfficeWardrobe.tsx — 새 목록을 읽는다). 돌려준 함수로 그만 듣는다. */
export function closetFromAccount(account: string, changed: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const hear = (event: Event) => {
    const detail = (event as CustomEvent<{ part?: unknown; account?: unknown }>).detail;
    if (detail?.part === 'closet' && detail.account === account) changed();
  };
  window.addEventListener(OFFICE_KIT_LOCAL_EVENT, hear);
  return () => window.removeEventListener(OFFICE_KIT_LOCAL_EVENT, hear);
}

export interface OfficeKitLocalPart {
  /** 지금 이 PC 의 글. 없으면 null, 읽지 못했거나 아직 적지 못한 바꿈이 있으면 undefined. */
  read(): Promise<string | null | undefined>;
  /** 지금 글을 보고 바꾼다. 바꿨으면 true. written 은 적은 바로 뒤에(그사이 다른 일이 끼지 않게) 부른다. */
  replace(change: (local: string | null) => string | false, written?: () => void): Promise<boolean>;
  /** 이 PC 에서 마지막으로 고친 때(모르면 null — 옷장 · 기록은 늘 null 이다: 합치므로 쓰지 않는다). */
  editedAt(): string | null;
  /** 서버의 것을 받아 적은 뒤 그 글을 고친 때로. */
  setEditedAt(at: string | null): void;
}

type LocalStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
export interface OfficeKitLocalOptions {
  storage?: LocalStorage;
  eyes?: Pick<EyeStore, 'unsaved' | 'adopt'>;
  motion?: Pick<OfficeAnimationStore, 'unsaved' | 'adopt'>;
  /** 기록의 잠금(null 이면 잠그지 않고 바로). 주지 않으면 창의 것. */
  locks?: OfficeRecordLocks | null;
  /** 바꿨다는 알림. 주지 않으면 창의 이벤트. */
  tell?: (part: OfficeKitPart) => void;
}

export function officeKitLocal(account: string, options: OfficeKitLocalOptions = {}): Record<OfficeKitPart, OfficeKitLocalPart> {
  const storage = options.storage ?? window.localStorage, eyes = options.eyes ?? eyeStore, motion = options.motion ?? officeAnimation;
  const tell = options.tell ?? ((part: OfficeKitPart) => {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(OFFICE_KIT_LOCAL_EVENT, { detail: { part, account } }));
  });
  /** 저장소의 글 하나. 읽기(check)가 던지면 undefined. */
  const raw = (key: string, check: (text: string) => unknown): string | null | undefined => {
    try {
      const text = storage.getItem(key);
      if (text !== null) check(text);
      return text;
    } catch {
      return undefined;
    }
  };
  /** 한 번에 도는 바꾸기: 지금 글 → change → write. */
  const swap = (read: () => string | null | undefined, write: (text: string) => boolean, part: OfficeKitPart) =>
    async (change: (local: string | null) => string | false, written?: () => void) => {
      const now = read();
      if (now === undefined) return false;
      const next = change(now);
      if (next === false || !write(next)) return false;
      written?.();
      tell(part);
      return true;
    };
  const times = (key: string) => ({ editedAt: () => officeKitEditedAt(storage, key), setEditedAt: (at: string | null) => officeKitSetEdited(storage, key, at) });
  const never = { editedAt: () => null, setEditedAt: () => undefined };

  const eyesRead = () => (eyes.unsaved(account) ? undefined : raw(officeEyesKey(account), (text) => decodeOfficeEyes(text)));
  const motionRead = () => (motion.unsaved(account) ? undefined : raw(officeAnimationKey(account), (text) => decodeOfficeAnimation(text)));
  const closetRead = () => raw(officeClosetKey(account), officeClosetRead);
  return {
    eyes: { read: async () => eyesRead(), replace: swap(eyesRead, (text) => eyes.adopt(account, text), 'eyes'), ...times(officeEyesKey(account)) },
    motion: { read: async () => motionRead(), replace: swap(motionRead, (text) => motion.adopt(account, text), 'motion'), ...times(officeAnimationKey(account)) },
    closet: {
      read: async () => closetRead(),
      replace: swap(closetRead, (text) => {
        try { officeClosetRead(text); storage.setItem(officeClosetKey(account), text); return true; } catch { return false; }
      }, 'closet'),
      ...never,
    },
    records: {
      read: async () => officeRecordsText(account, storage),
      replace: async (change, written) => {
        const done = await officeRecordsReplace(account, change, { storage, locks: options.locks, written });
        if (done) tell('records');
        return done;
      },
      ...never,
    },
  };
}
