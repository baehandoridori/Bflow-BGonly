import { claimCalendarReminders, dueCalendarReminders } from '../shared/calendarReminders';
import { calendarPatchFromRow, calendarPatchToRow, recurrenceFieldsFromRow, type CalendarRecurrenceFields, type CalendarRecurrenceRow } from '../shared/calendarRecurrenceContract';
import { mutateRecurringMaster } from '../shared/calendarRecurrenceMutation';
import { validateCalendarRecurrenceRule } from '../shared/calendarRecurrence';
import { normalizeCalendarTagIds } from '@/shared/calendarTagIds';
import { createCalendarSubscriptionPreview } from './calendarSubscriptionPreview';
/**
 * 브라우저 개발 환경용 electronAPI 목
 * Electron 없이 Vite dev server에서 앱을 테스트할 수 있게 함
 */

import type { ElectronAPI, AppUser, CanonicalSessionPayload, Episode, Scene, CompRevisionSet, SceneWorkLink } from '@/types';
import { version as appVersion } from '../../package.json';
import { RetakeNotificationService } from '../../electron/retakeNotificationService';
import { addCharacterCommentSummaryRows, createCharacterCommentSummaries, validateCharacterCommentIds } from '../shared/characterCommentSummary';
import { createThreadTodoPreviewStore, type ThreadTodoPreviewStore } from './threadTodoPreviewStore';
import { createCommentNotificationPreviewStore, type CommentNotificationPreviewStore } from './commentNotificationPreviewStore';
import { baePreviewCommentReadable } from '../features/bae-gyeong/comments/previewBaeComments';
import type { RecipientWorld } from '../shared/commentNotificationRecipients';
import type { CommentNotificationComment } from '../shared/commentNotification';
import { createBackgroundPreviewGateway, notifyBackgroundPreview, subscribeBackgroundPreview } from '../features/backgrounds/previewGateway';
import { KEPT_EDITS, KEPT_EDITS_REFUSAL, keptEntriesOf, keptEntryProblem } from '../shared/backgroundKeptEdits';
import type { KeptMapEdit } from '../shared/backgroundKeptEdits';
import {
  createOfficeNotesPreviewStore, listPreviewOfficeSnapshots, readPreviewOfficeActs, readPreviewOfficeArt, readPreviewOfficeBoard, readPreviewOfficeLayout, readPreviewOfficeSnapshot,
  savePreviewOfficeSnapshot, writePreviewOfficeActs, writePreviewOfficeArt, writePreviewOfficeBoard, writePreviewOfficeLayout,
} from './officePreviewStore';
import type { OfficeNotesPreviewStore } from './officePreviewStore';
import { createOfficeTogetherBridge, createOfficeTogetherPreview, stampPreviewOfficeSavedAt, type OfficeTogetherHandle } from './officeTogetherPreview';
import { OFFICE_NOTES_NOT_READY } from '../shared/officeNotes';
import { MOCK_EPISODES, MOCK_COMPOSITING_STATES, type MockCompositingRow } from './compositingMockSeed';
import {
  buildDevPreviewCommentReadStates,
  buildDevPreviewCommentRows,
  buildDevPreviewLocalCommentStore,
  buildDevPreviewRevisionRows,
  type DevPreviewCommentRow,
  type DevPreviewRevisionRow,
} from './devPreviewComments';
import { normalizeSceneIdKey } from '@/utils/sceneIdKey';
import { createUuid } from '@/utils/createUuid';
import { isWidgetPopupWindow } from '@/utils/popupWindow';
import { createPersonalTodoPreviewStore, PERSONAL_TODO_PREVIEW_SESSION_KEY, type PersonalTodoPreviewStore } from './personalTodoPreviewStore';
import { createPreviewGateway, listCalendarEvents as listGanttCalendarEvents, patchCalendarEvent as patchGanttCalendarEvent, deleteCalendarEvent as deleteGanttCalendarEvent, unlinkDeletedCalendar, subscribePreviewGantt, type PreviewOptions as GanttPreviewOptions } from '@/features/gantt/previewGateway';
import { createMarketLocalStorageGateway } from '@/features/playground/market/localStorageGateway';
import type { MarketPreviewGateway } from '@/features/playground/market/previewGateway';
import type { MarketRemoteState, MarketSnapshot } from '@/features/playground/market/types';
import { createArcadeLocalStorageGateway } from '@/features/playground/arcade/localStorageGateway';
import type { ArcadePreviewGateway } from '@/features/playground/arcade/previewGateway';
import { useArcadeStore } from '@/features/playground/arcade/useArcadeStore';
import { createDevCalendarSeed } from './devCalendarSeed';
import { createDevPreviewUpdater } from './devPreviewUpdater';
import type {
  IcsEventDto,
  IcsSubscription,
  IcsSubscriptionAddInput,
  IcsSubscriptionEvents,
  IcsSubscriptionUpdateInput,
} from '@/shared/icsApiContract';
import { createDevCalendarNotificationRealtimeListeners } from './devCalendarNotificationRealtime';
import {
  buildCalendarChangeDetail,
  computeCalendarNotificationRecipients,
  type CalendarNotificationPushRow,
} from '@/shared/calendarNotifications';
import {
  CALENDAR_NOTIFICATION_CATCHUP_LIMIT,
  normalizeCalendarNotificationCatchupInput,
} from '@/shared/calendarNotificationCatchup';
import {
  canCreateCalendar,
  canEditCalendarEvents,
  canManageCalendar,
  canViewCalendar,
} from '@/shared/calendarPermissions';
import type {
  CalendarPrivacyMigrationSourceDeleteInput,
  CalendarPrivacyMigrationSourceDeleteResult,
  CalendarPrivacyReplacementDisposition,
} from '@/shared/calendarApiContract';

type PreviewUser = AppUser & { password: string };

const MOCK_USERS: PreviewUser[] = [
  { id: '1', name: '배한솔', slackId: 'U05DFV9UAN5', password: '1234', isInitialPassword: false, createdAt: '2025-01-01T00:00:00Z', role: 'admin' },
  { id: '2', name: '장삐쭈', slackId: 'U03MM2C4F4Z', password: '1234', isInitialPassword: true, createdAt: '2025-01-01T00:00:00Z', role: 'user' },
  { id: '3', name: '허혜원', slackId: 'U03M1Q37LDU', password: '1234', isInitialPassword: true, createdAt: '2025-01-01T00:00:00Z', role: 'user' },
  { id: '4', name: '안류천', slackId: 'U03MAQH93BN', password: '1234', isInitialPassword: true, createdAt: '2025-01-01T00:00:00Z', role: 'user' },
  { id: '5', name: '강선영', slackId: 'U03M8AVUC1H', password: '1234', isInitialPassword: true, createdAt: '2025-01-01T00:00:00Z', role: 'user' },
  { id: '6', name: '박정인', slackId: 'U03M8AWB49Z', password: '1234', isInitialPassword: true, createdAt: '2025-01-01T00:00:00Z', role: 'user' },
  { id: '7', name: '원동우', slackId: 'U03MM2B1W73', password: '1234', isInitialPassword: true, createdAt: '2025-01-01T00:00:00Z', role: 'user' },
  { id: '8', name: '이혜민', slackId: 'U03PN339U4E', password: '1234', isInitialPassword: true, createdAt: '2025-01-01T00:00:00Z', role: 'user' },
  { id: '9', name: '이다은', slackId: 'U068C1BKPRT', password: '1234', isInitialPassword: true, createdAt: '2025-01-01T00:00:00Z', role: 'user' },
  { id: '10', name: '김어진', slackId: 'U090WLY7XLH', password: '1234', isInitialPassword: true, createdAt: '2025-01-01T00:00:00Z', role: 'user' },
  { id: '11', name: '류이레', slackId: 'U0978NUD5L7', password: '1234', isInitialPassword: true, createdAt: '2025-01-01T00:00:00Z', role: 'user' },
  { id: '12', name: '류성철', slackId: 'U0A7KTD4Z4G', password: '1234', isInitialPassword: true, createdAt: '2025-01-01T00:00:00Z', role: 'user' },
];

// 로컬 스토리지 기반 간이 저장소
const localStore: Record<string, unknown> = {};
const COMMENTS_FILE = 'comments.json';

/** 변경 가능한 mock 사용자 목록 — role 토글 등 update 를 반영하기 위해 MOCK_USERS 복제본 사용. */
function getMockUsers(): PreviewUser[] {
  return (localStore.__users as PreviewUser[] | undefined)
    ?? (localStore.__users = MOCK_USERS.map((u) => ({ ...u }))) as PreviewUser[];
}

let previewCanonicalUserId: string | null = null;
let previewCanonicalEpoch = 0;
let previewCanonicalSnapshot: CanonicalSessionPayload = { user: null, session: null, epoch: 0 };

// 팀 할 일 (피드백 58) — 실서버처럼 새로고침·다른 창에서도 같은 목록이 보이게 localStorage 저장소를 쓴다(코덱스 2차).
let previewThreadTodoStore: ThreadTodoPreviewStore | null = null;
function threadTodoPreviewStore(): ThreadTodoPreviewStore {
  previewThreadTodoStore ??= createThreadTodoPreviewStore();
  return previewThreadTodoStore;
}
// 사무실 공지 게시판 — 서버의 office_notes 를 localStorage 값 하나로 흉내 낸다(officePreviewStore.ts). 새로 고쳐도, 다른 창에서도 같은 게시판이다.
let previewOfficeNotesStore: OfficeNotesPreviewStore | null = null;
/** '서버 적용 전'의 화면을 미리보기에서 보려면 이 값을 '1' 로 둔다(진짜 앱에서 서버에 표가 없을 때와 같은 답을 낸다). */
const PREVIEW_OFFICE_NOTES_NOT_READY_KEY = 'bflow:preview:office-notes:not-ready';
function officeNotesPreviewStore(): OfficeNotesPreviewStore {
  let notReady = false;
  try { notReady = window.localStorage.getItem(PREVIEW_OFFICE_NOTES_NOT_READY_KEY) === '1'; } catch { /* 저장소에 닿을 수 없으면 적용된 것으로 본다 */ }
  if (notReady) throw new Error(OFFICE_NOTES_NOT_READY);
  previewOfficeNotesStore ??= createOfficeNotesPreviewStore();
  return previewOfficeNotesStore;
}
let previewRememberedUserId: string | null = null;
let previewTodoStore: PersonalTodoPreviewStore | null = null;
let previewMarketGateway: MarketPreviewGateway | null = null;
let previewMarketUserId: string | null = null;
let previewArcadeGateway: ArcadePreviewGateway | null = null;
let previewArcadeUserId: string | null = null;
const previewTodoCommitListeners = new Set<(payload: unknown) => void>();
let previewGanttCalendarSubscribed = false;

function ganttPreviewOptions(userId: string, epoch: number): GanttPreviewOptions {
  return {
    storage: window.localStorage,
    assertCurrent: () => {
      if (previewCanonicalUserId !== userId || previewCanonicalEpoch !== epoch) throw new Error('로그인 사용자가 변경되었습니다. 다시 시도해 주세요.');
    },
    calendars: () => mockCalendars.map((calendar) => ({
      ...calendar,
      visibility: sharedMockCalendarVisibility(calendar),
      members: mockMembersOf(calendar.id).map(({ user_id, can_edit }) => ({ user_id, can_edit })),
    })),
    calendarEvents: () => mockCalendarEvents,
    calendarTags: () => { synchronizeMockCalendarTagsWithAuthority(); return mockCalendarTags; },
    canViewCalendar: (calendarId, actorId) => {
      try { const calendar = requireMockCalendar(calendarId); sharedMockCalendarVisibility(calendar); return canViewMockCalendar(calendar, actorId); } catch { return false; }
    },
    canEditCalendar: (calendarId, actorId) => {
      try { sharedMockCalendarVisibility(requireMockCalendar(calendarId)); requireMockCalendarEventWrite(calendarId, actorId); return true; } catch { return false; }
    },
    canManageCalendar: (calendarId, actorId) => {
      try {
        const calendar = requireMockCalendar(calendarId), user = getMockUsers().find((candidate) => candidate.id === actorId);
        return Boolean(user && canManageCalendar(calendar, mockPermissionUser(user)));
      } catch { return false; }
    },
  };
}

function requireGanttPreviewSession() {
  const actor = requireMockCalendarUser();
  const epoch = previewCanonicalEpoch;
  const options = ganttPreviewOptions(actor.id, epoch);
  return { actor, options, gateway: createPreviewGateway(actor.id, options) };
}

function requireBackgroundPreviewSession() {
  const actor = requireMockCalendarUser(), epoch = previewCanonicalEpoch;
  const assertCurrent = () => {
    if (actor.id !== previewCanonicalUserId || epoch !== previewCanonicalEpoch) throw new Error('로그인 세션이 변경되었습니다. 다시 시도해 주세요.');
  };
  return { actor, assertCurrent, gateway: createBackgroundPreviewGateway({
    id: actor.id, canManage: previewCanEditBackground(actor), episodeNumbers: MOCK_EPISODES.map(ep => ep.episodeNumber),
  }, { storage: window.localStorage, assertCurrent }) };
}

/** The background editors an admin picked (2026-10-16), as the server's list: one localStorage value, ids of users that exist. */
const PREVIEW_BACKGROUND_EDITORS_KEY = 'bflow:preview:background-editors';
function readPreviewBackgroundEditors(): string[] {
  const known = new Set(getMockUsers().map(user => user.id));
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(PREVIEW_BACKGROUND_EDITORS_KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && known.has(item)).sort() : [];
  } catch { return []; }
}
/** The edit right of the server: an admin, or a user on the list. */
function previewCanEditBackground(user: PreviewUser): boolean {
  return user.role === 'admin' || readPreviewBackgroundEditors().includes(user.id);
}

/**
 * 사무실 배치의 미리보기 세션: 메인처럼 로그인한 계정을 정하고, 기다리는 사이 계정이 바뀌었으면 답을 버린다.
 * as 는 화면이 아는 계정 id 다(없어도 된다). 지금 계정과 다르면 쓰지 않고 실패로 답한다.
 */
function requireOfficePreviewSession(as?: string) {
  const actor = requireMockCalendarUser(), epoch = previewCanonicalEpoch;
  if (as !== undefined && as !== actor.id) throw new Error('로그인 계정이 바뀌어 저장하지 않았어요.');
  const assertCurrent = () => {
    if (actor.id !== previewCanonicalUserId || epoch !== previewCanonicalEpoch) throw new Error('로그인 세션이 변경되었습니다. 다시 시도해 주세요.');
  };
  return { actor, assertCurrent };
}
/** 사무실 '같이 있기'의 가짜 서버와 메인(officeTogetherPreview.ts). 만드는 것만으로는 저장소도 채널도 건드리지 않는다. ?officeOnline=3,4 는 앱만 켜 둔 사람. */
const officeTogether = createOfficeTogetherBridge({
  server: createOfficeTogetherPreview({ users: getMockUsers }), session: requireOfficePreviewSession,
  online: () => new URLSearchParams(window.location.search).get('officeOnline')?.split(',') ?? [],
});

/** The unsaved map edits the preview keeps (v1.140.0): main's file of one account, mirrored in one localStorage value per account. */
const PREVIEW_KEPT_KEY = 'bflow:preview:background-map-kept:';
function readPreviewKept(userId: string): Record<string, unknown> {
  const text = window.localStorage.getItem(PREVIEW_KEPT_KEY + encodeURIComponent(userId));
  if (text === null) return {};
  const stored = JSON.parse(text) as { version?: unknown; entries?: unknown } | null;
  if (!stored || stored.version !== KEPT_EDITS.version || !stored.entries || typeof stored.entries !== 'object' || Array.isArray(stored.entries)) throw new Error(KEPT_EDITS_REFUSAL.version);
  return stored.entries as Record<string, unknown>;
}
function writePreviewKept(userId: string, mapId: string, entry: KeptMapEdit | null): void {
  const problem = entry === null ? (typeof mapId === 'string' ? null : KEPT_EDITS_REFUSAL.shape) : keptEntryProblem(mapId, entry);
  if (problem) throw new Error(problem);
  const entries = { ...readPreviewKept(userId) }, has = Object.prototype.hasOwnProperty.call(entries, mapId);
  if (entry === null) { if (!has) return; delete entries[mapId]; }
  else { if (!has && Object.keys(entries).length >= KEPT_EDITS.maxEntries) throw new Error(KEPT_EDITS_REFUSAL.count); entries[mapId] = entry; }
  window.localStorage.setItem(PREVIEW_KEPT_KEY + encodeURIComponent(userId), JSON.stringify({ version: KEPT_EDITS.version, entries }));
}

type MockCalendarRow = Awaited<ReturnType<ElectronAPI['calendarCreate']>>;
type MockCalendarEventRow = Awaited<ReturnType<ElectronAPI['calendarEventCreate']>> & CalendarRecurrenceFields;
type MockCalendarTagRow = Awaited<ReturnType<ElectronAPI['calendarTagsList']>>[number];
type MockCalendarMemberRow = { calendar_id: string; user_id: string; can_edit: boolean };
type MockCalendarEventCreateInput = Parameters<ElectronAPI['calendarEventCreate']>[0];
type MockCalendarNotificationRow = Awaited<ReturnType<ElectronAPI['calendarNotificationsCatchup']>>[number];
type MockCalendarNotificationOverrides = Omit<Partial<CalendarNotificationPushRow>, 'id' | 'createdAt'>;
type MockCalendarSharedSnapshot = {
  calendars: MockCalendarRow[];
  events: MockCalendarEventRow[];
  members: MockCalendarMemberRow[];
  tags: MockCalendarTagRow[];
  notifications: MockCalendarNotificationRow[];
};
type MockCalendarChangeStamp = {
  timestamp: number;
  sourceId: string;
  sequence: number;
};
type MockCalendarChangeEnvelope = {
  kind: 'bflow-dev-calendar-change';
  sourceId: string;
  stamp: MockCalendarChangeStamp;
  detail: unknown;
  snapshot: MockCalendarSharedSnapshot;
};
type MockCalendarStampEntry = { key: string; stamp: MockCalendarChangeStamp };
/**
 * 운영에서 늦게 열린 창은 Supabase를 새로 조회해 그동안의 변경을 모두 받는다.
 * 프리뷰에는 서버가 없으므로, 새 구독자가 join 요청을 보내고 기존 창이 자기 정본
 * 상태(스냅샷 + 행별 stamp + tombstone)를 한 번 돌려주는 handshake로 같은 효과를 낸다.
 */
type MockCalendarSyncEnvelope = {
  kind: 'bflow-dev-calendar-sync';
  role: 'request' | 'state';
  sourceId: string;
  snapshot?: MockCalendarSharedSnapshot;
  stamps?: MockCalendarStampEntry[];
  tombstonedCalendarIds?: string[];
  tombstonedEventIds?: string[];
  latestTimestamp?: number;
};
type DevPreviewWindow = Window & typeof globalThis & {
  __bflowMockCalendarNotify?: (overrides?: MockCalendarNotificationOverrides) => void;
  __bflowMockSetLoginServerAvailable?: (available: boolean) => void;
  __bflowMockBackgroundAdd?: { filePath?: (file: File) => string; clipboardFile?: string; pick?: () => File[] };
  /** 가이드 작업 폴더 제안 — 탐색기에서 '파일 복사'한 그림 경로 흉내. 콘솔에서 넣는다. */
  __bflowMockGuideClipboardPath?: string;
  /** 사무실 '같이 있기'의 시험 손잡이: 답 잃기 · 끊김 · 서버 적용 전 · 명단 밖 · 로그인 끝 · 적힌 것 · 부른 횟수. */
  __bflowMockOffice?: OfficeTogetherHandle;
};
/** 가이드 작업 폴더 제안 미리보기용 공유 드라이브 폴더 구조(실제 241 싱크홀 대축제 이름 일부). */
const MOCK_GUIDE_ROOT = 'G:\\공유 드라이브\\사우스 코리안 파크\\241_싱크홀 대축제\\배경_싱크홀';
const MOCK_GUIDE_TREE: Record<string, { dirs: string[]; files: string[] }> = {
  [MOCK_GUIDE_ROOT]: { dirs: ['a파트', 'b파트', 'd파트', '프랍'], files: [] },
  [`${MOCK_GUIDE_ROOT}\\a파트`]: { dirs: ['a001', 'a002', 'a003.005', 'a004'], files: [] },
  [`${MOCK_GUIDE_ROOT}\\a파트\\a001`]: { dirs: [], files: ['a001.clip', 'a001.png', 'a001가이드.png'] },
  [`${MOCK_GUIDE_ROOT}\\a파트\\a003.005`]: { dirs: ['png'], files: ['a003.clip', 'a005.clip', 'a003_가이드.png'] },
  [`${MOCK_GUIDE_ROOT}\\d파트`]: { dirs: ['d028.043.046', 'd043.046', 'd050.052', 'd054', 'd055'], files: [] },
  [`${MOCK_GUIDE_ROOT}\\d파트\\d054`]: { dirs: [], files: ['d054.clip', 'd054.png', 'd054가이드.png'] },
  [`${MOCK_GUIDE_ROOT}\\d파트\\d050.052`]: { dirs: ['png'], files: ['d050.clip', 'd052.clip', 'd050_가이드.png'] },
  [`${MOCK_GUIDE_ROOT}\\d파트\\d043.046`]: { dirs: [], files: ['d043.clip', 'd046.clip'] },
};
function mockGuideListDir(dir: string, kind: 'dirs' | 'files'): string[] | null {
  const key = dir.trim().replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
  const found = Object.entries(MOCK_GUIDE_TREE).find(([path]) => path.toLowerCase() === key);
  return found ? found[1][kind] : null;
}
const CALENDAR_TAG_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MOCK_CALENDAR_CHANGE_CHANNEL = 'bflow-dev-calendar-change-v1';
const MOCK_CALENDAR_TAG_AUTHORITY_STORAGE_KEY = 'bflow-dev-calendar-tag-authority-v1';
const MOCK_CALENDAR_MEMBER_AUTHORITY_STORAGE_KEY = 'bflow-dev-calendar-member-authority-v1';
const MOCK_CALENDAR_VISIBILITY_AUTHORITY_STORAGE_KEY = 'bflow-dev-calendar-visibility-authority-v1';
const mockCalendarTagAuthorityStorage = (() => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
})();
const mockCalendarChangeListeners = new Set<(payload: unknown) => void>();
const mockCalendarChangeSourceId = createUuid();
let nextMockCalendarChangeSequence = 0;
let latestMockCalendarChangeTimestamp = 0;
const mockCalendarChangeStamps = new Map<string, MockCalendarChangeStamp>();
const tombstonedMockCalendarIds = new Set<string>();
const tombstonedMockCalendarEventIds = new Set<string>();
let mockCalendarChangeChannel: BroadcastChannel | null | undefined;

const devCalendarSeed = createDevCalendarSeed();
const mockCalendars: MockCalendarRow[] = devCalendarSeed.calendars;
const mockCalendarEvents: MockCalendarEventRow[] = devCalendarSeed.events;
const mockCalendarMembers: MockCalendarMemberRow[] = devCalendarSeed.members;
type MockCalendarEventNotification = {
  actor: PreviewUser;
  calendar: MockCalendarRow;
  event: MockCalendarEventRow;
};
type MockPrivacyReplacementTarget =
  | {
      storage: 'bflow';
      actualId: string;
      calendarId: string;
      notification: MockCalendarEventNotification;
    }
  | { storage: 'legacy-private'; actualId: string }
  | { storage: 'google'; actualId: string; calendarId: string };
type MockPrivacyReplacementOrigin = { userId: string; epoch: number };
type MockPrivacyReplacementState = 'created' | 'needsKeep' | 'needsDelete' | 'kept' | 'deleted';
type MockPrivacyReplacementEntry = {
  origin: MockPrivacyReplacementOrigin;
  source: CalendarPrivacyMigrationSourceDeleteInput;
  target: MockPrivacyReplacementTarget;
  state: MockPrivacyReplacementState;
  terminalDisposition: CalendarPrivacyReplacementDisposition | null;
  retiring: boolean;
};
const mockPrivacyReplacementEntries = new Set<MockPrivacyReplacementEntry>();
const mockCalendarTags: MockCalendarTagRow[] = devCalendarSeed.tags;
const supabaseBroadcastListeners = new Set<(event: unknown) => void>();
const previewCalendarNotificationRealtime = createDevCalendarNotificationRealtimeListeners();

function buildMockCalendarNotifications(): MockCalendarNotificationRow[] {
  const milestoneCalendar = mockCalendars.find((calendar) => calendar.name === 'EP 마일스톤');
  const uploadEvent = mockCalendarEvents.find((event) => (
    event.calendar_id === milestoneCalendar?.id && event.title === 'EP06 업로드'
  ));
  const editEvent = mockCalendarEvents.find((event) => (
    event.calendar_id === milestoneCalendar?.id && event.title === 'EP07 가편 작업'
  ));
  if (!milestoneCalendar || !uploadEvent || !editEvent) return [];

  const currentMonth = new Date().getMonth() + 1;
  return [
    {
      id: 'mock-calendar-notification-create',
      recipient_id: MOCK_USERS[0].id,
      actor_id: MOCK_USERS[1].id,
      actor_name: MOCK_USERS[1].name,
      calendar_id: milestoneCalendar.id,
      calendar_name: milestoneCalendar.name,
      event_id: uploadEvent.id,
      event_title: uploadEvent.title,
      event_date: uploadEvent.start_date,
      action: 'create',
      detail: null,
      created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      read_at: null,
    },
    {
      id: 'mock-calendar-notification-date-change',
      recipient_id: MOCK_USERS[0].id,
      actor_id: MOCK_USERS[2].id,
      actor_name: MOCK_USERS[2].name,
      calendar_id: milestoneCalendar.id,
      calendar_name: milestoneCalendar.name,
      event_id: editEvent.id,
      event_title: editEvent.title,
      event_date: editEvent.start_date,
      action: 'update',
      detail: `${currentMonth}/12 → ${currentMonth}/13`,
      created_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      read_at: null,
    },
  ];
}

/* ─── 외부 캘린더(ICS) 구독 mock ───────────────────────────── */

const mockIcsSubscriptions: IcsSubscription[] = [{
  id: 'mock-ics-subscription',
  name: '외부 팀 캘린더',
  url: 'https://example.com/team.ics',
  color: '#00B894',
  enabled: true,
  lastFetchedAt: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
  lastError: null,
}];

function buildMockIcsEvents(): IcsEventDto[] {
  const now = new Date();
  const day = (offset: number): string => {
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12);
    return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
  };
  return [
    // 시각 1건
    {
      uid: 'mock-ics-timed',
      title: '외부 정기 회의',
      startDate: day(1),
      endDate: day(1),
      allDay: false,
      startTime: '15:00',
      endTime: '16:00',
    },
    // 종일 1건
    {
      uid: 'mock-ics-allday',
      title: '외부 워크숍',
      startDate: day(3),
      endDate: day(4),
      allDay: true,
      startTime: null,
      endTime: null,
    },
    // 반복 전개분 1건
    {
      uid: `mock-ics-weekly:${day(8)}`,
      title: '외부 주간 점검',
      startDate: day(8),
      endDate: day(8),
      allDay: false,
      startTime: '10:00',
      endTime: '10:30',
    },
  ];
}

const mockIcsEvents = buildMockIcsEvents();
const mockIcsChangeListeners = new Set<(payload: unknown) => void>();

/**
 * 운영 normalizeIcsUrl(electron/icsSubscriptions.ts)과 같은 규칙.
 * 그 파일은 메인 프로세스 전용이라 프리뷰에서 가져올 수 없어 여기에 복제해 둔다 —
 * 규칙을 바꿀 때는 두 곳을 함께 고칠 것.
 */
function normalizeMockIcsUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (trimmed === '') return null;
  const withProtocol = /^webcal:\/\//i.test(trimmed)
    ? `https://${trimmed.slice('webcal://'.length)}`
    : trimmed;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (!parsed.hostname) return null;
  return parsed.toString();
}

function notifyMockIcsChanged(subId: string | null): void {
  for (const listener of mockIcsChangeListeners) {
    try {
      listener({ subId });
    } catch (error) {
      console.warn('[dev preview ics] 변경 listener 실패:', error);
    }
  }
}

const mockCalendarNotifications = buildMockCalendarNotifications();
let nextMockCalendarNotificationSequence = 0;

function cloneMockCalendarSharedSnapshot(): MockCalendarSharedSnapshot {
  return {
    calendars: mockCalendars.map((calendar) => ({ ...calendar })),
    events: mockCalendarEvents.map((event) => ({ ...event })),
    members: mockCalendarMembers.map((member) => ({ ...member })),
    tags: mockCalendarTags.map((tag) => ({ ...tag })),
    notifications: mockCalendarNotifications.map((notification) => ({ ...notification })),
  };
}

function isMockCalendarSharedSnapshot(value: unknown): value is MockCalendarSharedSnapshot {
  if (!value || typeof value !== 'object') return false;
  const snapshot = value as Record<string, unknown>;
  return Array.isArray(snapshot.calendars)
    && Array.isArray(snapshot.events)
    && Array.isArray(snapshot.members)
    && Array.isArray(snapshot.tags)
    && Array.isArray(snapshot.notifications);
}

function isMockCalendarChangeStamp(value: unknown): value is MockCalendarChangeStamp {
  if (!value || typeof value !== 'object') return false;
  const stamp = value as Record<string, unknown>;
  return typeof stamp.timestamp === 'number'
    && Number.isSafeInteger(stamp.timestamp)
    && typeof stamp.sourceId === 'string'
    && stamp.sourceId.length > 0
    && typeof stamp.sequence === 'number'
    && Number.isSafeInteger(stamp.sequence)
    && stamp.sequence > 0;
}

function isMockCalendarChangeEnvelope(value: unknown): value is MockCalendarChangeEnvelope {
  if (!value || typeof value !== 'object') return false;
  const envelope = value as Record<string, unknown>;
  return envelope.kind === 'bflow-dev-calendar-change'
    && typeof envelope.sourceId === 'string'
    && isMockCalendarChangeStamp(envelope.stamp)
    && envelope.stamp.sourceId === envelope.sourceId
    && isMockCalendarSharedSnapshot(envelope.snapshot);
}

function readMockCalendarChangeId(
  detail: Record<string, unknown>,
  key: 'calendarId' | 'eventId',
): string | null {
  const value = detail[key];
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function readMockCalendarChangeIds(detail: Record<string, unknown>, key: string): string[] {
  const values = detail[key];
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter((value): value is string => (
    typeof value === 'string' && value.trim() !== ''
  )))];
}

function mockCalendarChangeKey(scope: string, id: string): string {
  return `${scope}:${id}`;
}

/**
 * 운영 RPC는 캘린더 patch를 직렬화해 병합한다. 프리뷰도 두 창이 같은 캘린더의 서로 다른
 * 필드를 동시에 바꿨을 때 늦게 온 행 전체가 상대 필드를 되돌리지 않도록, 실제로 바뀐
 * 필드만 필드별 stamp 순서로 채택한다.
 */
const MERGEABLE_MOCK_CALENDAR_FIELDS = new Set(['name', 'color', 'visibility']);

function mockCalendarFieldChangeKey(calendarId: string, field: string): string {
  return mockCalendarChangeKey('calendar-field', `${calendarId}|${field}`);
}

/**
 * 일정도 같은 이유로 행 전체가 아니라 patch에 담긴 키만 채택한다. 운영 RPC는 행을 잠그고
 * 보내온 키만 적용하므로, 두 창이 서로 다른 필드를 고쳤다면 둘 다 살아남아야 한다.
 * id·created_by·created_at은 불변이라 병합 대상에서 제외한다.
 */
const IMMUTABLE_MOCK_CALENDAR_EVENT_FIELDS = new Set(['id', 'created_by', 'created_at']);

function mockCalendarEventFieldChangeKey(eventId: string, field: string): string {
  return mockCalendarChangeKey('event-field', `${eventId}|${field}`);
}

function compareMockCalendarChangeStamp(
  left: MockCalendarChangeStamp,
  right: MockCalendarChangeStamp,
): number {
  if (left.timestamp !== right.timestamp) return left.timestamp - right.timestamp;
  if (left.sourceId !== right.sourceId) return left.sourceId > right.sourceId ? 1 : -1;
  return left.sequence - right.sequence;
}

function rememberMockCalendarChangeStamp(key: string, stamp: MockCalendarChangeStamp): boolean {
  const current = mockCalendarChangeStamps.get(key);
  if (current && compareMockCalendarChangeStamp(stamp, current) <= 0) return false;
  mockCalendarChangeStamps.set(key, { ...stamp });
  return true;
}

function createMockCalendarChangeStamp(): MockCalendarChangeStamp {
  const latestTimestamp = Math.max(Date.now(), latestMockCalendarChangeTimestamp + 1);
  latestMockCalendarChangeTimestamp = latestTimestamp;
  return {
    timestamp: latestTimestamp,
    sourceId: mockCalendarChangeSourceId,
    sequence: ++nextMockCalendarChangeSequence,
  };
}

function tombstoneMockCalendarEvent(id: string, stamp: MockCalendarChangeStamp): void {
  tombstonedMockCalendarEventIds.add(id);
  rememberMockCalendarChangeStamp(mockCalendarChangeKey('event', id), stamp);
}

function tombstoneMockCalendar(id: string, stamp: MockCalendarChangeStamp): void {
  tombstonedMockCalendarIds.add(id);
  rememberMockCalendarChangeStamp(mockCalendarChangeKey('calendar', id), stamp);
}

function upsertMockCalendar(calendar: MockCalendarRow): void {
  if (tombstonedMockCalendarIds.has(calendar.id)) return;
  const index = mockCalendars.findIndex((candidate) => candidate.id === calendar.id);
  if (index >= 0) mockCalendars.splice(index, 1, { ...calendar });
  else mockCalendars.push({ ...calendar });
  commitMockCalendarVisibility(calendar.id, calendar.visibility);
}

function upsertMockCalendarEvent(event: MockCalendarEventRow): void {
  if (tombstonedMockCalendarEventIds.has(event.id) || tombstonedMockCalendarIds.has(event.calendar_id)) return;
  const index = mockCalendarEvents.findIndex((candidate) => candidate.id === event.id);
  if (index >= 0) mockCalendarEvents.splice(index, 1, { ...event });
  else mockCalendarEvents.push({ ...event });
}

function replaceMockCalendarTags(tags: MockCalendarTagRow[]): void {
  mockCalendarTags.splice(0, mockCalendarTags.length, ...tags.map((tag) => ({ ...tag })));
  const tagIds = new Set(mockCalendarTags.map((tag) => tag.id));
  for (const event of mockCalendarEvents) {
    const current = normalizeCalendarTagIds(event.tag_ids, event.tag_id);
    const retained = current.filter((id) => tagIds.has(id));
    if (retained.length !== current.length) {
      event.tag_ids = retained;
      event.tag_id = retained[0] ?? null;
    }
  }
}

function isMockCalendarTagRow(value: unknown): value is MockCalendarTagRow {
  if (!value || typeof value !== 'object') return false;
  const tag = value as Record<string, unknown>;
  return typeof tag.id === 'string'
    && typeof tag.name === 'string'
    && typeof tag.color === 'string'
    && typeof tag.sort_order === 'number';
}

function readMockCalendarTagAuthority(): MockCalendarTagRow[] | null {
  if (!mockCalendarTagAuthorityStorage) return null;
  try {
    const raw = mockCalendarTagAuthorityStorage.getItem(MOCK_CALENDAR_TAG_AUTHORITY_STORAGE_KEY);
    if (raw === null) return null;
    const tags = JSON.parse(raw) as unknown;
    if (!Array.isArray(tags) || !tags.every(isMockCalendarTagRow)) return null;
    return tags.map((tag) => ({ ...tag }));
  } catch {
    return null;
  }
}

function writeMockCalendarTagAuthority(tags: MockCalendarTagRow[]): void {
  if (!mockCalendarTagAuthorityStorage) return;
  try {
    mockCalendarTagAuthorityStorage.setItem(
      MOCK_CALENDAR_TAG_AUTHORITY_STORAGE_KEY,
      JSON.stringify(tags),
    );
  } catch {
    // localStorage를 쓸 수 없는 프리뷰에서는 기존 BroadcastChannel 동기화로 계속 동작한다.
  }
}

function synchronizeMockCalendarTagsWithAuthority(): void {
  const authoritativeTags = readMockCalendarTagAuthority();
  if (authoritativeTags !== null) {
    replaceMockCalendarTags(authoritativeTags);
    return;
  }
  writeMockCalendarTagAuthority(mockCalendarTags);
}

function isMockCalendarMemberRow(value: unknown): value is MockCalendarMemberRow {
  if (!value || typeof value !== 'object') return false;
  const member = value as Record<string, unknown>;
  return typeof member.calendar_id === 'string'
    && typeof member.user_id === 'string'
    && typeof member.can_edit === 'boolean';
}

function readMockCalendarMemberAuthority(): MockCalendarMemberRow[] | null {
  if (!mockCalendarTagAuthorityStorage) return null;
  try {
    const raw = mockCalendarTagAuthorityStorage.getItem(MOCK_CALENDAR_MEMBER_AUTHORITY_STORAGE_KEY);
    if (raw === null) return null;
    const members = JSON.parse(raw) as unknown;
    if (!Array.isArray(members) || !members.every(isMockCalendarMemberRow)) return null;
    return members.map((member) => ({ ...member }));
  } catch {
    return null;
  }
}

function writeMockCalendarMemberAuthority(members: MockCalendarMemberRow[]): void {
  if (!mockCalendarTagAuthorityStorage) return;
  try {
    mockCalendarTagAuthorityStorage.setItem(
      MOCK_CALENDAR_MEMBER_AUTHORITY_STORAGE_KEY,
      JSON.stringify(members.filter((member) => !tombstonedMockCalendarIds.has(member.calendar_id))),
    );
  } catch {
    // localStorage를 쓸 수 없는 프리뷰에서는 기존 BroadcastChannel 동기화로 계속 동작한다.
  }
}

/**
 * 운영의 authorized write는 DB의 현재 membership을 다시 읽어 판정한다. 프리뷰의 각 창은
 * 독립된 module 배열을 갖기 때문에, 권한 회수 envelope가 도착하기 전이라도 공유 authority를
 * 먼저 읽어야 회수된 멤버의 쓰기를 같은 시점에 거절할 수 있다.
 */
function synchronizeMockCalendarMembersWithAuthority(): void {
  const authoritativeMembers = readMockCalendarMemberAuthority();
  if (authoritativeMembers === null) {
    writeMockCalendarMemberAuthority(mockCalendarMembers);
    return;
  }
  const adopted = authoritativeMembers.filter(
    (member) => !tombstonedMockCalendarIds.has(member.calendar_id),
  );
  mockCalendarMembers.splice(0, mockCalendarMembers.length, ...adopted);
}

/**
 * 캘린더 행 전체가 아니라 공개 범위 하나만 공유한다. 행을 통째로 공유하면 두 창이
 * 서로 다른 필드를 고쳤을 때 마지막 기록이 상대 필드를 지워, 필드별 병합과 충돌한다.
 */
function readMockCalendarVisibilityAuthority(): Record<string, MockCalendarRow['visibility']> {
  if (!mockCalendarTagAuthorityStorage) return {};
  try {
    const raw = mockCalendarTagAuthorityStorage.getItem(MOCK_CALENDAR_VISIBILITY_AUTHORITY_STORAGE_KEY);
    if (raw === null) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, MockCalendarRow['visibility']>;
  } catch {
    return {};
  }
}

function commitMockCalendarVisibility(calendarId: string, visibility: MockCalendarRow['visibility'] | null): void {
  if (!mockCalendarTagAuthorityStorage) return;
  const current = readMockCalendarVisibilityAuthority();
  if (visibility === null) delete current[calendarId];
  else current[calendarId] = visibility;
  try {
    mockCalendarTagAuthorityStorage.setItem(
      MOCK_CALENDAR_VISIBILITY_AUTHORITY_STORAGE_KEY,
      JSON.stringify(current),
    );
  } catch {
    // localStorage를 쓸 수 없는 프리뷰에서는 기존 BroadcastChannel 동기화로 계속 동작한다.
  }
}

/** 멤버 쓰기 판정처럼 공개 범위가 게이트인 곳에서는 공유 값을 먼저 본다. */
function sharedMockCalendarVisibility(calendar: MockCalendarRow): MockCalendarRow['visibility'] {
  const shared = readMockCalendarVisibilityAuthority()[calendar.id];
  if (shared === 'private' || shared === 'members' || shared === 'team') {
    if (shared !== calendar.visibility) calendar.visibility = shared;
    return shared;
  }
  return calendar.visibility;
}

/** 바뀐 캘린더의 멤버 목록만 공유 authority에 반영해, 다른 캘린더 항목을 덮지 않는다. */
function commitMockCalendarMembersToAuthority(calendarId: string): void {
  const base = readMockCalendarMemberAuthority();
  const others = (base ?? mockCalendarMembers).filter((member) => member.calendar_id !== calendarId);
  const current = mockCalendarMembers.filter((member) => member.calendar_id === calendarId);
  writeMockCalendarMemberAuthority([...others, ...current]);
}

function removeMockCalendarEvent(id: string): void {
  const index = mockCalendarEvents.findIndex((event) => event.id === id);
  if (index >= 0) mockCalendarEvents.splice(index, 1);
}

function removeMockCalendar(calendarId: string, stamp: MockCalendarChangeStamp, deletedEventIds: string[]): void {
  const calendarIndex = mockCalendars.findIndex((calendar) => calendar.id === calendarId);
  if (calendarIndex >= 0) mockCalendars.splice(calendarIndex, 1);
  for (let index = mockCalendarMembers.length - 1; index >= 0; index -= 1) {
    if (mockCalendarMembers[index].calendar_id === calendarId) mockCalendarMembers.splice(index, 1);
  }
  commitMockCalendarMembersToAuthority(calendarId);
  const eventIds = new Set([
    ...deletedEventIds,
    ...mockCalendarEvents
      .filter((event) => event.calendar_id === calendarId)
      .map((event) => event.id),
  ]);
  for (const eventId of eventIds) tombstoneMockCalendarEvent(eventId, stamp);
  for (let index = mockCalendarEvents.length - 1; index >= 0; index -= 1) {
    if (mockCalendarEvents[index].calendar_id === calendarId) mockCalendarEvents.splice(index, 1);
  }
}

function mergeMockCalendarNotifications(notifications: MockCalendarNotificationRow[]): MockCalendarNotificationRow[] {
  const merged = new Map(mockCalendarNotifications.map((notification) => [notification.id, notification]));
  const inserted: MockCalendarNotificationRow[] = [];
  for (const notification of notifications) {
    const current = merged.get(notification.id);
    if (!current) inserted.push({ ...notification });
    const readAt = current?.read_at === null || current?.read_at === undefined
      ? notification.read_at
      : notification.read_at === null
        ? current.read_at
        : current.read_at > notification.read_at
          ? current.read_at
          : notification.read_at;
    merged.set(notification.id, { ...notification, read_at: readAt });
  }
  mockCalendarNotifications.splice(
    0,
    mockCalendarNotifications.length,
    ...[...merged.values()].map((notification) => ({ ...notification })),
  );
  return inserted;
}

function emitReceivedMockCalendarNotifications(rows: MockCalendarNotificationRow[]): void {
  for (const row of rows) {
    if (row.recipient_id !== previewCanonicalUserId) continue;
    previewCalendarNotificationRealtime.emitCalendarNotification(
      toMockCalendarNotificationPushRow(row),
    );
  }
}

function applyMockCalendarSharedSnapshot(
  snapshot: MockCalendarSharedSnapshot,
  detail: Record<string, unknown>,
  stamp: MockCalendarChangeStamp,
): void {
  // 각 프리뷰 창은 독립된 mock module을 가진다. 행별 stamp로 동시 UPDATE의 winner를
  // 고정하고 DELETE tombstone은 이후 도착한 stale snapshot이 행을 되살리지 못하게 한다.
  latestMockCalendarChangeTimestamp = Math.max(latestMockCalendarChangeTimestamp, stamp.timestamp);
  const table = detail.table;
  const action = detail.action;
  const insertedNotifications = mergeMockCalendarNotifications(snapshot.notifications);
  // 운영 renderer는 calendar_notifications의 INSERT만 toast/inbox realtime으로 구독한다.
  // read UPDATE snapshot에서 처음 본 행은 저장만 하고 새 알림처럼 다시 띄우지 않는다.
  if (table !== 'calendar_notifications' || action === 'INSERT') {
    emitReceivedMockCalendarNotifications(insertedNotifications);
  }
  if (table === 'calendar_events') {
    const eventId = readMockCalendarChangeId(detail, 'eventId');
    if (!eventId) return;
    if (action === 'DELETE') {
      tombstoneMockCalendarEvent(eventId, stamp);
      removeMockCalendarEvent(eventId);
      return;
    }
    if (tombstonedMockCalendarEventIds.has(eventId)) return;
    const event = snapshot.events.find((candidate) => candidate.id === eventId);
    if (!event) return;
    const changedFields = readMockCalendarChangeIds(detail, 'changedFields')
      .filter((field) => !IMMUTABLE_MOCK_CALENDAR_EVENT_FIELDS.has(field));
    const localEvent = mockCalendarEvents.find((candidate) => candidate.id === eventId);
    if (action === 'UPDATE' && changedFields.length > 0 && localEvent) {
      for (const field of changedFields) {
        if (!rememberMockCalendarChangeStamp(mockCalendarEventFieldChangeKey(eventId, field), stamp)) continue;
        (localEvent as unknown as Record<string, unknown>)[field] =
          (event as unknown as Record<string, unknown>)[field];
        if (event.updated_at > localEvent.updated_at) localEvent.updated_at = event.updated_at;
      }
      rememberMockCalendarChangeStamp(mockCalendarChangeKey('event', eventId), stamp);
      return;
    }
    if (rememberMockCalendarChangeStamp(mockCalendarChangeKey('event', eventId), stamp)) {
      upsertMockCalendarEvent(event);
    }
    return;
  }

  if (table === 'calendars') {
    const calendarId = readMockCalendarChangeId(detail, 'calendarId');
    if (!calendarId) return;
    if (action === 'DELETE') {
      tombstoneMockCalendar(calendarId, stamp);
      removeMockCalendar(calendarId, stamp, readMockCalendarChangeIds(detail, 'deletedEventIds'));
      return;
    }
    if (tombstonedMockCalendarIds.has(calendarId)) return;
    const calendar = snapshot.calendars.find((candidate) => candidate.id === calendarId);
    if (!calendar) return;
    const changedFields = readMockCalendarChangeIds(detail, 'changedFields')
      .filter((field) => MERGEABLE_MOCK_CALENDAR_FIELDS.has(field));
    const localCalendar = mockCalendars.find((candidate) => candidate.id === calendarId);
    if (action === 'UPDATE' && localCalendar) {
      // 이미 있는 행은 '바뀐 필드'만 얹는다. 멤버만 바꾼 봉투(changedFields 빈 배열)를
      // 행 전체 upsert로 처리하면, 동시에 진행된 상대 창의 이름·색·공개범위 수정을
      // 송신자의 낡은 스냅샷으로 되돌린다. 필드가 없으면 아래 멤버 처리만 남는다.
      for (const field of changedFields) {
        if (!rememberMockCalendarChangeStamp(mockCalendarFieldChangeKey(calendarId, field), stamp)) continue;
        (localCalendar as unknown as Record<string, unknown>)[field] =
          (calendar as unknown as Record<string, unknown>)[field];
        if (calendar.updated_at > localCalendar.updated_at) localCalendar.updated_at = calendar.updated_at;
      }
      rememberMockCalendarChangeStamp(mockCalendarChangeKey('calendar', calendarId), stamp);
    } else if (rememberMockCalendarChangeStamp(mockCalendarChangeKey('calendar', calendarId), stamp)) {
      upsertMockCalendar(calendar);
    }
    if ((action === 'INSERT' || detail.membersChanged === true)
      && rememberMockCalendarChangeStamp(mockCalendarChangeKey('members', calendarId), stamp)) {
      applyNormalizedMockCalendarMembers(
        calendarId,
        snapshot.members
          .filter((member) => member.calendar_id === calendarId)
          .map((member) => ({ ...member })),
      );
    }
    return;
  }

  if (table === 'calendar_members') {
    const calendarId = readMockCalendarChangeId(detail, 'calendarId');
    if (!calendarId || tombstonedMockCalendarIds.has(calendarId)) return;
    if (!rememberMockCalendarChangeStamp(mockCalendarChangeKey('members', calendarId), stamp)) return;
    applyNormalizedMockCalendarMembers(
      calendarId,
      snapshot.members
        .filter((member) => member.calendar_id === calendarId)
        .map((member) => ({ ...member })),
    );
    return;
  }

  if (table === 'calendar_tags') {
    // 운영 RPC는 태그 배열 전체를 원자적으로 교체하므로, 프리뷰도 한 목록만 stamp 순서로 채택한다.
    if (rememberMockCalendarChangeStamp(mockCalendarChangeKey('tag-list', 'all'), stamp)) {
      replaceMockCalendarTags(readMockCalendarTagAuthority() ?? snapshot.tags);
    }
  }
}

function notifyMockCalendarChanged(payload: unknown): void {
  for (const callback of mockCalendarChangeListeners) {
    try {
      callback(payload);
    } catch (error) {
      console.warn('[dev preview calendar] 변경 listener 실패:', error);
    }
  }
}

function normalizeMockCalendarChangeDetail(detail: unknown): Record<string, unknown> {
  const raw = detail && typeof detail === 'object'
    ? detail as Record<string, unknown>
    : {};
  const table = raw.table === 'calendars'
    || raw.table === 'calendar_members'
    || raw.table === 'calendar_events'
    || raw.table === 'calendar_tags'
    || raw.table === 'calendar_notifications'
    ? raw.table
    : 'calendar_events';
  const action = raw.action === 'INSERT' || raw.action === 'DELETE' || raw.action === 'UPDATE'
    ? raw.action
    : raw.action === 'add'
      ? 'INSERT'
      : raw.action === 'delete'
        ? 'DELETE'
        : 'UPDATE';
  return { ...raw, table, action };
}

function isMockCalendarSyncEnvelope(value: unknown): value is MockCalendarSyncEnvelope {
  if (!value || typeof value !== 'object') return false;
  const envelope = value as Record<string, unknown>;
  return envelope.kind === 'bflow-dev-calendar-sync'
    && (envelope.role === 'request' || envelope.role === 'state')
    && typeof envelope.sourceId === 'string'
    && envelope.sourceId.length > 0;
}

function collectMockCalendarChangeStamps(): MockCalendarStampEntry[] {
  return [...mockCalendarChangeStamps].map(([key, stamp]) => ({ key, stamp: { ...stamp } }));
}

function buildMockCalendarSyncState(): MockCalendarSyncEnvelope {
  return {
    kind: 'bflow-dev-calendar-sync',
    role: 'state',
    sourceId: mockCalendarChangeSourceId,
    snapshot: cloneMockCalendarSharedSnapshot(),
    stamps: collectMockCalendarChangeStamps(),
    tombstonedCalendarIds: [...tombstonedMockCalendarIds],
    tombstonedEventIds: [...tombstonedMockCalendarEventIds],
    latestTimestamp: latestMockCalendarChangeTimestamp,
  };
}

function splitMockCalendarChangeKey(key: string): { scope: string; id: string } | null {
  const separator = key.indexOf(':');
  if (separator <= 0 || separator === key.length - 1) return null;
  return { scope: key.slice(0, separator), id: key.slice(separator + 1) };
}

/**
 * 늦게 연 창은 join 응답의 행별 stamp를 기존 규칙 그대로 비교해, 자기 stamp보다 새 행만
 * 받아들인다. 이미 지난 알림은 inbox에만 병합하고 toast로 다시 띄우지 않는다.
 */
function applyMockCalendarSyncState(envelope: MockCalendarSyncEnvelope): boolean {
  const snapshot = envelope.snapshot;
  const stamps = envelope.stamps;
  if (!isMockCalendarSharedSnapshot(snapshot) || !Array.isArray(stamps)) return false;
  latestMockCalendarChangeTimestamp = Math.max(
    latestMockCalendarChangeTimestamp,
    typeof envelope.latestTimestamp === 'number' && Number.isSafeInteger(envelope.latestTimestamp)
      ? envelope.latestTimestamp
      : 0,
  );

  const peerTombstonedCalendarIds = new Set(
    (envelope.tombstonedCalendarIds ?? []).filter((id): id is string => typeof id === 'string'),
  );
  const peerTombstonedEventIds = new Set(
    (envelope.tombstonedEventIds ?? []).filter((id): id is string => typeof id === 'string'),
  );

  let changed = false;
  const parsedEntries = stamps
    .map((entry) => {
      if (!entry || typeof entry.key !== 'string' || !isMockCalendarChangeStamp(entry.stamp)) return null;
      const parsed = splitMockCalendarChangeKey(entry.key);
      return parsed ? { key: entry.key, stamp: entry.stamp, ...parsed } : null;
    })
    .filter((entry): entry is { key: string; stamp: MockCalendarChangeStamp; scope: string; id: string } => entry !== null);

  // 행 항목을 먼저, 필드 항목을 나중에 처리한다. 행을 통째로 덮으면 더 새로운 필드
  // stamp가 가리키는 값까지 되돌아가므로, 이미 있는 행은 필드 항목이 채우게 둔다.
  const rowEntries = parsedEntries.filter((entry) => !entry.scope.endsWith('-field'));
  const fieldEntries = parsedEntries.filter((entry) => entry.scope.endsWith('-field'));

  for (const entry of rowEntries) {
    if (!rememberMockCalendarChangeStamp(entry.key, entry.stamp)) continue;
    const { scope, id } = entry;

    if (scope === 'event') {
      if (peerTombstonedEventIds.has(id)) {
        tombstonedMockCalendarEventIds.add(id);
        removeMockCalendarEvent(id);
        changed = true;
        continue;
      }
      if (tombstonedMockCalendarEventIds.has(id)) continue;
      // 이미 있는 행은 필드 항목이 stamp 순서대로 채운다. 여기서는 처음 보는 행만 넣는다.
      if (mockCalendarEvents.some((candidate) => candidate.id === id)) continue;
      const event = snapshot.events.find((candidate) => candidate.id === id);
      if (event) {
        upsertMockCalendarEvent(event);
        changed = true;
      }
      continue;
    }

    if (scope === 'calendar') {
      if (peerTombstonedCalendarIds.has(id)) {
        tombstonedMockCalendarIds.add(id);
        removeMockCalendar(id, entry.stamp, []);
        changed = true;
        continue;
      }
      if (tombstonedMockCalendarIds.has(id)) continue;
      if (mockCalendars.some((candidate) => candidate.id === id)) continue;
      const calendar = snapshot.calendars.find((candidate) => candidate.id === id);
      if (calendar) {
        upsertMockCalendar(calendar);
        changed = true;
      }
      continue;
    }

    if (scope === 'members') {
      if (tombstonedMockCalendarIds.has(id)) continue;
      applyNormalizedMockCalendarMembers(
        id,
        snapshot.members
          .filter((member) => member.calendar_id === id)
          .map((member) => ({ ...member })),
      );
      changed = true;
      continue;
    }

    if (scope === 'tag-list') {
      replaceMockCalendarTags(readMockCalendarTagAuthority() ?? snapshot.tags);
      changed = true;
    }
  }

  for (const entry of fieldEntries) {
    if (!rememberMockCalendarChangeStamp(entry.key, entry.stamp)) continue;
    const separator = entry.id.indexOf('|');
    if (separator <= 0) continue;
    const rowId = entry.id.slice(0, separator);
    const field = entry.id.slice(separator + 1);

    if (entry.scope === 'event-field') {
      if (tombstonedMockCalendarEventIds.has(rowId)) continue;
      const localEvent = mockCalendarEvents.find((candidate) => candidate.id === rowId);
      const snapshotEvent = snapshot.events.find((candidate) => candidate.id === rowId);
      if (!localEvent || !snapshotEvent || IMMUTABLE_MOCK_CALENDAR_EVENT_FIELDS.has(field)) continue;
      (localEvent as unknown as Record<string, unknown>)[field] =
        (snapshotEvent as unknown as Record<string, unknown>)[field];
      if (snapshotEvent.updated_at > localEvent.updated_at) localEvent.updated_at = snapshotEvent.updated_at;
      changed = true;
      continue;
    }

    if (entry.scope === 'calendar-field') {
      if (tombstonedMockCalendarIds.has(rowId)) continue;
      const localCalendar = mockCalendars.find((candidate) => candidate.id === rowId);
      const snapshotCalendar = snapshot.calendars.find((candidate) => candidate.id === rowId);
      if (!localCalendar || !snapshotCalendar || !MERGEABLE_MOCK_CALENDAR_FIELDS.has(field)) continue;
      (localCalendar as unknown as Record<string, unknown>)[field] =
        (snapshotCalendar as unknown as Record<string, unknown>)[field];
      if (snapshotCalendar.updated_at > localCalendar.updated_at) localCalendar.updated_at = snapshotCalendar.updated_at;
      if (field === 'visibility') commitMockCalendarVisibility(rowId, localCalendar.visibility);
      changed = true;
    }
  }

  if (mergeMockCalendarNotifications(snapshot.notifications).length > 0) changed = true;
  return changed;
}

function receiveMockCalendarMessage(event: MessageEvent<unknown>): void {
  const envelope = event.data;
  if (isMockCalendarSyncEnvelope(envelope)) {
    if (envelope.sourceId === mockCalendarChangeSourceId) return;
    if (envelope.role === 'request') {
      // 알림 읽음처럼 stamp를 남기지 않는 변경도 늦게 연 창이 받아야 하므로 항상 응답한다.
      // 바뀐 게 없으면 수신 쪽 병합이 no-op이라 안전하다.
      mockCalendarChangeChannel?.postMessage(buildMockCalendarSyncState());
      return;
    }
    if (applyMockCalendarSyncState(envelope)) {
      notifyMockCalendarChanged({ table: 'calendars', action: 'UPDATE', hydrated: true });
    }
    return;
  }
  if (!isMockCalendarChangeEnvelope(envelope) || envelope.sourceId === mockCalendarChangeSourceId) return;
  applyMockCalendarSharedSnapshot(
    envelope.snapshot,
    normalizeMockCalendarChangeDetail(envelope.detail),
    envelope.stamp,
  );
  notifyMockCalendarChanged(envelope.detail);
}

/* ─── 미리보기: 새 창이 본 창의 로그인 상태를 따라가게 한다 ───
   Electron 에서는 main 프로세스 하나가 로그인 상태를 쥐고, 바뀔 때마다 모든 창에 session:changed 를 보낸다.
   새 창은 뜨자마자 지금 상태를 다시 달라고 한다(session:request-current). 미리보기는 창마다 mock 이 따로 돌아서
   그 길이 없었다 — '로그인 유지'를 끄고 로그인하면 새 창(캐릭터 현황판·캘린더)에는 로그인 안내만 뜨고,
   본 창에서 로그아웃해도 열려 있던 새 창에는 개인 일정이 그대로 남았다(코덱스 지적).
   그래서 새 창(#widget-popup/…)이 **자기를 연 본 창**의 로그인 상태를 BroadcastChannel 로 받아 따라간다.
   본 창은 다른 창의 상태를 받지 않는다 — 탭 두 개에 서로 다른 사람으로 로그인해 보는 미리보기 쓰임을 건드리지 않게. */
const MOCK_SESSION_MESSAGE_KIND = 'bflow-dev-session';
/** 이 창의 미리보기 id — 새 창이 `window.opener.__bflowPreviewWindowId` 로 자기를 연 본 창을 알아본다 */
const mockPreviewWindowId = createUuid();
let mockWindowIsPopup = false;
/** 이 mock 이 설치된 창 — 새 창이 자기를 연 본 창(opener)을 쓸 때마다 다시 읽으려고 잡아 둔다 */
let mockSelfWindow: Window | null = null;
let mockSessionChannel: BroadcastChannel | null | undefined;
const mockSessionListeners = new Set<(payload: unknown) => void>();

function getMockSessionChannel(): BroadcastChannel | null {
  if (mockSessionChannel !== undefined) return mockSessionChannel;
  if (typeof BroadcastChannel === 'undefined') {
    mockSessionChannel = null;
    return null;
  }
  const channel = new BroadcastChannel('bflow-dev-session');
  channel.addEventListener('message', (event: MessageEvent) => receiveMockSessionMessage(event.data));
  (channel as BroadcastChannel & { unref?: () => void }).unref?.();
  mockSessionChannel = channel;
  return channel;
}

/**
 * 자기를 연 본 창의 **지금** id — 새 창이 로그인 상태를 물을 곳이자 화면 이동을 부탁할 곳.
 * 쓸 때마다 읽는다: 본 창을 새로 고치면 그 창의 mock 이 처음부터 다시 돌아 id 가 바뀐다. 한 번 적어 두기만 하면
 * 새로 고친 본 창을 못 알아봐 화면 이동 부탁이 허공에 가고, 본 창이 로그아웃 상태로 떠도 새 창에 내용이 남는다.
 * 주소를 직접 쳐서 열었거나 연 창을 읽을 수 없으면 null(로그인돼 있는 아무 본 창의 답을 받고, 화면 이동 부탁은 모든 본 창이 받는다)
 */
function readMockOwnerWindowId(): string | null {
  try {
    const id = (mockSelfWindow?.opener as { __bflowPreviewWindowId?: unknown } | null | undefined)?.__bflowPreviewWindowId;
    return typeof id === 'string' ? id : null;
  } catch {
    return null; // 다른 출처의 창이 열었으면 opener 를 읽을 수 없다 — 지목 없이 묻는다
  }
}

/**
 * 이 창의 로그인 상태를 다른 창에 알린다(본 창의 로그인·로그아웃, 새 창의 물음에 대한 답).
 * restored: 막 뜬(새로 고친) 본 창이 알리는 '지금 상태' — 그 창이 열어 둔 새 창만 받는다.
 */
function postMockSessionState(restored = false): void {
  getMockSessionChannel()?.postMessage({
    kind: MOCK_SESSION_MESSAGE_KIND, type: 'state', from: mockPreviewWindowId, userId: previewCanonicalUserId, restored,
  });
}

/** 새 창: 자기를 연 본 창에 지금 로그인 상태를 묻는다 */
function requestMockSessionState(): void {
  if (!mockWindowIsPopup) return;
  getMockSessionChannel()?.postMessage({
    kind: MOCK_SESSION_MESSAGE_KIND, type: 'request', from: mockPreviewWindowId, to: readMockOwnerWindowId(),
  });
}

function receiveMockSessionMessage(data: unknown): void {
  if (!data || typeof data !== 'object') return;
  const message = data as { kind?: unknown; type?: unknown; from?: unknown; to?: unknown; userId?: unknown; restored?: unknown };
  if (message.kind !== MOCK_SESSION_MESSAGE_KIND || message.from === mockPreviewWindowId) return;

  if (message.type === 'request') {
    // 새 창의 물음에는 본 창만 답한다. 나를 지목했으면 로그아웃 상태여도 답하고(그래야 새 창이 내용을 내린다),
    // 누구에게든 묻는 것이면 로그인돼 있을 때만 답한다.
    if (mockWindowIsPopup) return;
    if (message.to === mockPreviewWindowId || (message.to == null && previewCanonicalUserId)) postMockSessionState();
    return;
  }

  if (message.type !== 'state' || !mockWindowIsPopup) return;
  // 자기를 연 본 창만 따라간다(다른 본 창의 로그인은 따라가지 않는다). 연 창을 모르는 새 창은 아무 본 창의 로그인·로그아웃을
  // 받되, 막 뜬 본 창이 알리는 '지금 상태'는 받지 않는다 — 관계없는 탭 하나가 새로 떴다고 내용을 내리지 않게.
  const ownerId = readMockOwnerWindowId();
  if (ownerId ? message.from !== ownerId : message.restored === true) return;
  const userId = typeof message.userId === 'string' && getMockUsers().some((user) => user.id === message.userId)
    ? message.userId
    : null;
  if (previewCanonicalUserId === userId) return;
  // 로그인·로그아웃과 같은 전환을 이 창의 mock 에도 적용한다
  if (previewCanonicalUserId) {
    transitionMockPrivacyReplacementOrigin({ userId: previewCanonicalUserId, epoch: previewCanonicalEpoch });
  }
  previewCanonicalEpoch++;
  previewCanonicalUserId = userId;
  const payload = previewCanonicalPayload();
  for (const listener of [...mockSessionListeners]) listener(payload);
}

/* ─── 미리보기: 새 창의 위치·크기 기억 ───
   Electron 에서는 main 프로세스가 새 창의 위치·크기를 저장해 다음에 같은 자리·크기로 연다. 미리보기에서도 같은 흐름을
   확인할 수 있게, 새 창이 자기 위치·크기를 localStorage 에 적어 두고(크기가 바뀔 때·닫힐 때) 다음에 열 때 그 값을 쓴다(코덱스 지적).
   옮기기만 할 때는 브라우저가 알려 주지 않으므로 닫힐 때(pagehide) 마지막 자리를 적는다.
   **창마다 다른 칸에 적는다.** Electron 은 main 한 곳이 모아 적지만, 미리보기는 창이 저마다 적는다 — 한 칸에 모두 모아 두면
   (읽고-고치고-쓰기) 두 창이 거의 동시에 적을 때 늦게 쓴 창이 먼저 쓴 창의 기억을 지운다(코덱스 지적). */
const MOCK_POPUP_BOUNDS_KEY_PREFIX = 'bflow:preview:widget-popup-bounds:';
interface MockPopupBounds { left: number; top: number; width: number; height: number }
type MockPopupBoundsStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * 기억해 둔 위치·크기. 없거나 숫자가 아니면 null. 크기는 Electron 창과 같은 최소(280×200)를 지킨다.
 * 값이 깨졌거나 저장소를 읽을 수 없으면 던진다 — 부르는 두 곳(여는 쪽·새 창)이 '기억한 것이 없다'로 친다.
 */
function readMockPopupBounds(storage: MockPopupBoundsStorage, widgetId: string): MockPopupBounds | null {
  const { left, top, width, height } = JSON.parse(storage.getItem(MOCK_POPUP_BOUNDS_KEY_PREFIX + widgetId) ?? '{}') as Partial<MockPopupBounds>;
  if (![left, top, width, height].every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
  return {
    left: Math.round(left as number),
    top: Math.round(top as number),
    width: Math.max(280, Math.round(width as number)),
    height: Math.max(200, Math.round(height as number)),
  };
}

/** 이 창의 칸에만 적는다(다른 창의 칸은 읽지도 고치지도 않는다). 저장소를 못 쓰면 던진다 — 부르는 쪽이 기억하지 않고 넘어간다 */
function writeMockPopupBounds(storage: MockPopupBoundsStorage, widgetId: string, bounds: MockPopupBounds): void {
  storage.setItem(MOCK_POPUP_BOUNDS_KEY_PREFIX + widgetId, JSON.stringify(bounds));
}

/**
 * 미리보기의 사무실 새 창(v1.169.0) — 본 창이 연 창 하나를 쥐고, 닫히면 알린다. Electron 에서는 main 이 'office-window:changed' 로
 * 알린다(electron/officeWindow.ts). 브라우저는 창이 닫히는 것을 알려 주지 않아 0.5초마다 본다.
 */
let mockOfficeWindow: Window | null = null;
const mockOfficeWindowListeners = new Set<(open: boolean) => void>();
function tellMockOfficeWindow(open: boolean): void {
  for (const listener of [...mockOfficeWindowListeners]) listener(open);
}
function mockOfficeWindowAlive(): Window | null {
  return mockOfficeWindow && !mockOfficeWindow.closed ? mockOfficeWindow : null;
}
function watchMockOfficeWindow(win: Window): void {
  if (mockOfficeWindow === win) return;
  mockOfficeWindow = win;
  tellMockOfficeWindow(true);
  const timer = setInterval(() => {
    if (mockOfficeWindow === win && !win.closed) return;
    clearInterval(timer);
    if (mockOfficeWindow !== win) return;
    mockOfficeWindow = null;
    tellMockOfficeWindow(false);
  }, 500);
}

/** 미리보기의 '새 창 → 본 창 화면 이동' 신호 채널 (widgetNavigateView / onWidgetNavigateView) */
const MOCK_WIDGET_VIEW_MESSAGE_KIND = 'bflow-dev-widget-navigate-view';
let mockWidgetViewChannel: BroadcastChannel | null | undefined;
function getMockWidgetViewChannel(): BroadcastChannel | null {
  if (mockWidgetViewChannel !== undefined) return mockWidgetViewChannel;
  if (typeof BroadcastChannel === 'undefined') {
    mockWidgetViewChannel = null;
    return null;
  }
  const channel = new BroadcastChannel('bflow-dev-widget-navigate-view');
  (channel as BroadcastChannel & { unref?: () => void }).unref?.();
  mockWidgetViewChannel = channel;
  return channel;
}

function getMockCalendarChangeChannel(): BroadcastChannel | null {
  if (mockCalendarChangeChannel !== undefined) return mockCalendarChangeChannel;
  if (typeof BroadcastChannel === 'undefined') {
    mockCalendarChangeChannel = null;
    return null;
  }
  const channel = new BroadcastChannel(MOCK_CALENDAR_CHANGE_CHANNEL);
  channel.addEventListener('message', receiveMockCalendarMessage);
  (channel as BroadcastChannel & { unref?: () => void }).unref?.();
  mockCalendarChangeChannel = channel;
  // 먼저 열려 있던 창의 정본 상태를 한 번 받아, 늦게 연 창도 그동안의 변경을 놓치지 않는다.
  channel.postMessage({
    kind: 'bflow-dev-calendar-sync',
    role: 'request',
    sourceId: mockCalendarChangeSourceId,
  } satisfies MockCalendarSyncEnvelope);
  return channel;
}

function recordMockCalendarChange(
  detail: Record<string, unknown>,
  stamp: MockCalendarChangeStamp,
): void {
  const table = detail.table;
  const action = detail.action;
  if (table === 'calendar_events') {
    const eventId = readMockCalendarChangeId(detail, 'eventId');
    if (!eventId) return;
    if (action === 'DELETE') tombstoneMockCalendarEvent(eventId, stamp);
    else if (!tombstonedMockCalendarEventIds.has(eventId)) {
      rememberMockCalendarChangeStamp(mockCalendarChangeKey('event', eventId), stamp);
      for (const field of readMockCalendarChangeIds(detail, 'changedFields')) {
        if (IMMUTABLE_MOCK_CALENDAR_EVENT_FIELDS.has(field)) continue;
        rememberMockCalendarChangeStamp(mockCalendarEventFieldChangeKey(eventId, field), stamp);
      }
    }
    return;
  }

  if (table === 'calendars') {
    const calendarId = readMockCalendarChangeId(detail, 'calendarId');
    if (!calendarId) return;
    if (action === 'DELETE') {
      tombstoneMockCalendar(calendarId, stamp);
      for (const eventId of readMockCalendarChangeIds(detail, 'deletedEventIds')) {
        tombstoneMockCalendarEvent(eventId, stamp);
      }
      return;
    }
    if (!tombstonedMockCalendarIds.has(calendarId)) {
      rememberMockCalendarChangeStamp(mockCalendarChangeKey('calendar', calendarId), stamp);
      for (const field of readMockCalendarChangeIds(detail, 'changedFields')) {
        if (!MERGEABLE_MOCK_CALENDAR_FIELDS.has(field)) continue;
        rememberMockCalendarChangeStamp(mockCalendarFieldChangeKey(calendarId, field), stamp);
      }
      if (action === 'INSERT' || detail.membersChanged === true) {
        rememberMockCalendarChangeStamp(mockCalendarChangeKey('members', calendarId), stamp);
      }
    }
    return;
  }

  if (table === 'calendar_members') {
    const calendarId = readMockCalendarChangeId(detail, 'calendarId');
    if (calendarId && !tombstonedMockCalendarIds.has(calendarId)) {
      rememberMockCalendarChangeStamp(mockCalendarChangeKey('members', calendarId), stamp);
    }
    return;
  }

  if (table === 'calendar_tags') {
    rememberMockCalendarChangeStamp(mockCalendarChangeKey('tag-list', 'all'), stamp);
  }
}

function publishMockCalendarChange(detail?: unknown): void {
  const normalizedDetail = normalizeMockCalendarChangeDetail(detail);
  const stamp = createMockCalendarChangeStamp();
  recordMockCalendarChange(normalizedDetail, stamp);
  const channel = getMockCalendarChangeChannel();
  if (!channel) return;
  const envelope: MockCalendarChangeEnvelope = {
    kind: 'bflow-dev-calendar-change',
    sourceId: mockCalendarChangeSourceId,
    stamp,
    detail: normalizedDetail,
    snapshot: cloneMockCalendarSharedSnapshot(),
  };
  channel.postMessage(envelope);
}

function listMockCalendarNotifications(
  userId: string,
  input: unknown,
): MockCalendarNotificationRow[] {
  const { excludedCalendarIds } = normalizeCalendarNotificationCatchupInput(input);
  const excluded = new Set(excludedCalendarIds);
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  return mockCalendarNotifications
    .filter((row) => row.recipient_id === userId)
    .filter((row) => row.read_at === null)
    .filter((row) => row.created_at >= since)
    .filter((row) => row.calendar_id === null || !excluded.has(row.calendar_id.toLowerCase()))
    .sort((left, right) => {
      if (left.created_at !== right.created_at) return left.created_at > right.created_at ? -1 : 1;
      if (left.id === right.id) return 0;
      return left.id > right.id ? -1 : 1;
    })
    .slice(0, CALENDAR_NOTIFICATION_CATCHUP_LIMIT)
    .map((row) => ({ ...row }));
}

function mockCalendarNotificationRowFromPush(
  notification: CalendarNotificationPushRow,
  template: MockCalendarNotificationRow,
): MockCalendarNotificationRow {
  return {
    id: notification.id,
    recipient_id: notification.recipientId,
    actor_id: notification.actorId,
    actor_name: notification.actorName,
    calendar_id: notification.calendarId,
    calendar_name: notification.calendarName,
    event_id: template.event_id,
    event_title: notification.eventTitle,
    event_date: notification.eventDate,
    action: notification.action,
    detail: notification.detail,
    created_at: notification.createdAt,
    read_at: null,
  };
}

function toMockCalendarNotificationPushRow(row: MockCalendarNotificationRow): CalendarNotificationPushRow {
  return {
    id: row.id,
    recipientId: row.recipient_id,
    actorId: row.actor_id,
    actorName: row.actor_name,
    calendarId: row.calendar_id,
    calendarName: row.calendar_name,
    eventTitle: row.event_title,
    eventDate: row.event_date,
    action: row.action,
    detail: row.detail,
    createdAt: row.created_at,
  };
}

function nextMockCalendarNotificationId(): string {
  return `mock-calendar-notification-${mockCalendarChangeSourceId}-${Date.now()}-${String(++nextMockCalendarNotificationSequence).padStart(6, '0')}`;
}

/**
 * mock에서도 메인 IPC와 같은 수신자 계산으로 DB 행을 먼저 저장한 뒤, 현재 canonical
 * preview 세션이 그 수신자일 때만 최소 realtime envelope을 전달한다.
 */
function persistMockCalendarEventNotifications(input: {
  actor: PreviewUser;
  action: CalendarNotificationPushRow['action'];
  calendar: MockCalendarRow;
  event: MockCalendarEventRow | null;
  previous: MockCalendarEventRow | null;
}): void {
  try {
    const event = input.event ?? input.previous;
    if (!event) return;
    const recipientIds = computeCalendarNotificationRecipients(
      input.calendar,
      mockMembersOf(input.calendar.id).map((member) => member.user_id),
      getMockUsers().map((user) => user.id),
      input.actor.id,
    );
    if (recipientIds.length === 0) return;

    const detail = input.action === 'update' && input.previous && input.event
      ? buildCalendarChangeDetail(
        { startDate: input.previous.start_date, endDate: input.previous.end_date },
        { startDate: input.event.start_date, endDate: input.event.end_date },
      )
      : null;
    const createdAt = new Date().toISOString();
    const rows = recipientIds.map((recipientId): MockCalendarNotificationRow => ({
      id: nextMockCalendarNotificationId(),
      recipient_id: recipientId,
      actor_id: input.actor.id,
      actor_name: input.actor.name,
      calendar_id: input.calendar.id,
      calendar_name: input.calendar.name,
      event_id: event.id,
      event_title: event.title,
      event_date: event.start_date,
      action: input.action,
      detail,
      created_at: createdAt,
      read_at: null,
    }));
    mockCalendarNotifications.push(...rows);
    for (const row of rows) {
      if (row.recipient_id !== previewCanonicalUserId) continue;
      previewCalendarNotificationRealtime.emitCalendarNotification(
        toMockCalendarNotificationPushRow(row),
      );
    }
  } catch (error) {
    console.warn('[dev preview calendar] 알림 저장 실패 (best-effort):', error);
  }
}

function safeMockCalendarNotificationPushRow(
  base: CalendarNotificationPushRow,
  overrides: unknown,
): CalendarNotificationPushRow {
  const values = overrides && typeof overrides === 'object'
    ? overrides as Record<string, unknown>
    : {};
  const optionalString = (key: keyof CalendarNotificationPushRow, fallback: string | null): string | null => {
    const value = values[key];
    return value === null || typeof value === 'string' ? value : fallback;
  };
  const requiredString = (key: keyof CalendarNotificationPushRow, fallback: string): string => {
    const value = values[key];
    return typeof value === 'string' && value.trim() ? value : fallback;
  };
  const action = values.action;

  return {
    id: requiredString('id', base.id),
    recipientId: requiredString('recipientId', base.recipientId),
    actorId: optionalString('actorId', base.actorId),
    actorName: optionalString('actorName', base.actorName),
    calendarId: optionalString('calendarId', base.calendarId),
    calendarName: optionalString('calendarName', base.calendarName),
    eventTitle: optionalString('eventTitle', base.eventTitle),
    eventDate: optionalString('eventDate', base.eventDate),
    action: action === 'create' || action === 'update' || action === 'delete' ? action : base.action,
    detail: optionalString('detail', base.detail),
    createdAt: requiredString('createdAt', base.createdAt),
  };
}

function emitMockSupabaseBroadcast(event: unknown): void {
  for (const callback of supabaseBroadcastListeners) {
    try {
      callback(event);
    } catch (err) {
      console.warn('[dev preview broadcast] listener failed:', err);
    }
  }
}

// Same delivery selection, permission, and cooldown contract; preview never calls a remote webhook.
const previewRetakeNotifications = new RetakeNotificationService({
  getActor: async () => ({ ...requireMockCalendarUser(), epoch: previewCanonicalEpoch }),
  isActorCurrent: (actor) => previewCanonicalUserId === actor.id && previewCanonicalEpoch === actor.epoch,
  readRevision: async (id) => getMockRevisionRows().find((revision) => revision.id === id) ?? null,
  readUsers: async () => getMockUsers(),
  sendSlack: async (_payload, isCurrent) => {
    if (isCurrent && !isCurrent()) throw new Error('로그인이 변경됐어요.');
  },
  broadcast: (payload) => { emitMockSupabaseBroadcast({ event: 'retake-reminder', payload }); return true; },
  onDeliveryResult: (payload) => {
    if (previewCanonicalUserId !== payload.userId || previewCanonicalEpoch !== payload.epoch) return;
    emitMockSupabaseBroadcast({ event: 'retake-delivery-result', payload: { ...payload, delivery: { ...payload.delivery, simulated: true } } });
  },
  createEventId: createUuid,
});

function normalizeMockCalendarEventTagId(tagId: unknown): string | null {
  if (tagId === undefined || tagId === null) return null;
  if (typeof tagId !== 'string' || !CALENDAR_TAG_UUID_PATTERN.test(tagId)) {
    throw new Error('태그 ID는 UUID여야 합니다');
  }
  // 다른 창이 방금 지운 태그를 module-local 목록만 보고 통과시키면, 운영의 외래키가
  // 거절할 참조를 정본으로 퍼뜨리게 된다. 검증 직전에 공유 목록과 맞춘다.
  synchronizeMockCalendarTagsWithAuthority();
  if (!mockCalendarTags.some(({ id }) => id === tagId)) {
    throw new Error('존재하지 않는 태그입니다');
  }
  return tagId;
}

const previewCalendarFeeds = createCalendarSubscriptionPreview({
  owner: calendarId => requireMockCalendar(calendarId).owner_id,
  canRead: (calendarId, actorId) => {
    const calendar = requireMockCalendar(calendarId);
    sharedMockCalendarVisibility(calendar);
    return canViewCalendar(calendar, mockMembersOf(calendarId).map(member => member.user_id), actorId);
  },
  actor: () => ({ id: requireMockCalendarUser().id, epoch: previewCanonicalEpoch }),
  storage: {
    getItem: key => window.localStorage.getItem(key),
    setItem: (key, value) => window.localStorage.setItem(key, value),
  },
  lock: async run => await navigator.locks.request('bflow-preview-calendar-feeds-v1', run),
});

function requireMockCalendarUser(): PreviewUser {
  const user = previewCanonicalUserId
    ? getMockUsers().find((candidate) => candidate.id === previewCanonicalUserId)
    : null;
  if (!user) throw new Error('로그인이 필요합니다');
  return user;
}

function mockPermissionUser(user: PreviewUser): { id: string; role: 'admin' | 'user' } {
  return { id: user.id, role: user.role === 'admin' ? 'admin' : 'user' };
}

function requireMockCalendar(calendarId: string): MockCalendarRow {
  const calendar = mockCalendars.find((candidate) => candidate.id === calendarId);
  if (!calendar) throw new Error('캘린더를 찾을 수 없습니다');
  return calendar;
}

function mockMembersOf(calendarId: string): MockCalendarMemberRow[] {
  synchronizeMockCalendarMembersWithAuthority();
  return mockCalendarMembers.filter((member) => member.calendar_id === calendarId);
}

function normalizeMockCalendarMembers(
  calendar: MockCalendarRow,
  members: unknown,
): MockCalendarMemberRow[] {
  if (!Array.isArray(members)) throw new Error('캘린더 멤버 입력이 올바르지 않습니다');
  const knownUserIds = new Set(getMockUsers().map(({ id }) => id));
  const seen = new Set<string>();
  const normalized: MockCalendarMemberRow[] = [];
  for (const member of members) {
    if (!member || typeof member !== 'object') {
      throw new Error('캘린더 멤버 입력이 올바르지 않습니다');
    }
    const candidate = member as Record<string, unknown>;
    if (
      typeof candidate.user_id !== 'string'
      || candidate.user_id.trim().length === 0
      || typeof candidate.can_edit !== 'boolean'
    ) {
      throw new Error('캘린더 멤버 입력이 올바르지 않습니다');
    }
    const safeMember = { user_id: candidate.user_id, can_edit: candidate.can_edit };
    if (safeMember.user_id === calendar.owner_id) continue;
    if (!knownUserIds.has(safeMember.user_id)) throw new Error('존재하지 않는 캘린더 멤버입니다');
    if (seen.has(safeMember.user_id)) throw new Error('중복된 캘린더 멤버입니다');
    seen.add(safeMember.user_id);
    normalized.push({
      calendar_id: calendar.id,
      user_id: safeMember.user_id,
      can_edit: safeMember.can_edit,
    });
  }
  return normalized;
}

function applyNormalizedMockCalendarMembers(
  calendarId: string,
  members: MockCalendarMemberRow[],
): void {
  for (let index = mockCalendarMembers.length - 1; index >= 0; index--) {
    if (mockCalendarMembers[index].calendar_id === calendarId) mockCalendarMembers.splice(index, 1);
  }
  mockCalendarMembers.push(...members);
  commitMockCalendarMembersToAuthority(calendarId);
}

function replaceMockCalendarMembers(
  calendar: MockCalendarRow,
  members: Array<{ user_id: string; can_edit: boolean }>,
): void {
  const normalized = normalizeMockCalendarMembers(calendar, members);
  applyNormalizedMockCalendarMembers(calendar.id, normalized);
}

function canViewMockCalendar(calendar: MockCalendarRow, userId: string): boolean {
  const user = getMockUsers().find((candidate) => candidate.id === userId);
  return (user?.id === '1' && user.name === '배한솔' && user.role === 'admin') || canViewCalendar(
    calendar,
    mockMembersOf(calendar.id).map(({ user_id }) => user_id),
    userId,
  );
}

function requireMockCalendarEventWrite(calendarId: string, userId: string): MockCalendarRow {
  const calendar = requireMockCalendar(calendarId);
  const members = mockMembersOf(calendarId);
  if (!canViewMockCalendar(calendar, userId) || !canEditCalendarEvents(calendar, members, userId)) {
    throw new Error('이 캘린더의 일정을 변경할 권한이 없습니다');
  }
  return calendar;
}

function createMockCalendarEvent(input: MockCalendarEventCreateInput, userId: string): MockCalendarEventRow {
  requireMockCalendarEventWrite(input.calendar_id, userId);
  const tagIds = normalizeCalendarTagIds(input.tag_ids, input.tag_id).map((id) => normalizeMockCalendarEventTagId(id)!);
  const now = new Date().toISOString();
  const created: MockCalendarEventRow = {
    ...input,
    tag_id: tagIds[0] ?? null,
    tag_ids: tagIds,
    id: createUuid(),
    created_by: userId,
    created_at: now,
    updated_at: now,
  };
  mockCalendarEvents.push(created);
  return created;
}

/** Recurrence commands validate the complete candidate before touching preview authority. */
function validateMockRecurrenceCandidate(row: Record<string, any>): void {
  const date=(value:unknown)=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&value>='0001-01-01'&&value<='9999-12-31'&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
  const time=(value:unknown)=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  if(typeof row.calendar_id!=='string'||!row.calendar_id||typeof row.title!=='string'||!row.title.trim()||typeof row.all_day!=='boolean'
    ||!date(row.start_date)||!date(row.end_date)||row.end_date<row.start_date
    ||(!row.all_day&&(!time(row.start_time)||!time(row.end_time)||(row.start_date===row.end_date&&row.end_time<row.start_time))))throw new Error('일정 제목과 날짜·시간을 확인해 주세요.');
  if(row.meeting_url){let url:URL;try{url=new URL(row.meeting_url);}catch{throw new Error('회의 주소를 확인해 주세요.');}if(!['http:','https:'].includes(url.protocol)||!url.hostname||/\s/.test(row.meeting_url))throw new Error('회의 주소를 확인해 주세요.');}
  if(row.reminder_minutes!=null&&(!Number.isInteger(row.reminder_minutes)||row.reminder_minutes<0||row.reminder_minutes>10080))throw new Error('알림 시간을 확인해 주세요.');
  if(row.recurrence_rule)row.recurrence_rule=validateCalendarRecurrenceRule(row.recurrence_rule,row.start_date);
  row.tag_ids=normalizeCalendarTagIds(row.tag_ids,row.tag_id).map(id=>normalizeMockCalendarEventTagId(id)!);row.tag_id=row.tag_ids[0]??null;
}

function validateMockRecurrenceCommand(request:any):void {
  const allowed=['expected_calendar_id','calendar_id','title','memo','tag_id','tag_ids','all_day','start_date','end_date','start_time','end_time','linked_episode','linked_part','linked_sheet_name','linked_scene_id','linked_department','linked_todo_id','recurrence_rule','location','meeting_url','reminder_minutes'];
  if(!request||!['create','update','delete'].includes(request.action)||!['this','following','all'].includes(request.scope)||!Number.isInteger(request.expectedRevision)||request.expectedRevision<0||!request.patch||typeof request.patch!=='object'||Array.isArray(request.patch))throw new Error('일정 변경 요청이 올바르지 않습니다.');
  for(const [key,value] of Object.entries(request.patch)) {
    if(!allowed.includes(key))throw new Error('변경할 수 없는 일정 항목입니다.');
    if(key==='all_day'&&typeof value!=='boolean')throw new Error('종일 설정을 확인해 주세요.');
    if(key==='tag_ids'&&(!Array.isArray(value)||value.some(id=>typeof id!=='string')))throw new Error('태그 목록을 확인해 주세요.');
    if(['linked_episode','reminder_minutes'].includes(key)&&value!=null&&!Number.isInteger(value))throw new Error('숫자 입력을 확인해 주세요.');
    if(!['recurrence_rule','all_day','tag_ids','linked_episode','reminder_minutes'].includes(key)&&value!=null&&typeof value!=='string')throw new Error('일정 입력 형식을 확인해 주세요.');
  }
  if(request.action==='create'&&(request.scope!=='all'||request.expectedRevision!==0||request.eventId!=null||request.occurrenceDate!=null))throw new Error('새 일정 요청이 올바르지 않습니다.');
  if(request.action==='delete'&&Object.keys(request.patch).some(key=>key!=='expected_calendar_id'))throw new Error('일정 삭제에 변경 내용이 포함되어 있습니다.');
}

/**
 * preview도 renderer에 raw source-delete IPC를 열어 두지 않는다. replacement creation 때
 * 고정한 source를 closure가 보관해, 이후 호출자는 다른 원본을 골라 삭제할 수 없다.
 */
function deleteMockBoundPrivacyMigrationSource(
  source: CalendarPrivacyMigrationSourceDeleteInput,
  actorId: string,
): CalendarPrivacyMigrationSourceDeleteResult {
  if (source.storage === 'legacy-private') return 'missing';
  if (source.storage === 'google') return 'deleted';
  if (source.event_id.startsWith('gantt:')) throw new Error('간트 일정의 공유 캘린더는 간트 상세에서 변경해 주세요.');
  const index = mockCalendarEvents.findIndex((event) => event.id === source.event_id);
  if (index < 0) return 'missing';
  requireMockCalendarEventWrite(mockCalendarEvents[index].calendar_id, actorId);
  mockCalendarEvents.splice(index, 1);
  return 'deleted';
}

function deleteMockPrivacyReplacementTarget(target: MockPrivacyReplacementTarget): void {
  if (target.storage !== 'bflow') return;
  const index = mockCalendarEvents.findIndex((event) => (
    event.id === target.actualId && event.calendar_id === target.calendarId
  ));
  if (index >= 0) mockCalendarEvents.splice(index, 1);
}

function isMockPrivacyReplacementTerminal(entry: MockPrivacyReplacementEntry): boolean {
  return entry.state === 'kept' || entry.state === 'deleted';
}

function sameMockPrivacyReplacementOrigin(
  left: MockPrivacyReplacementOrigin,
  right: MockPrivacyReplacementOrigin,
): boolean {
  return left.userId === right.userId && left.epoch === right.epoch;
}

function markMockPrivacyReplacementTerminal(
  entry: MockPrivacyReplacementEntry,
  disposition: CalendarPrivacyReplacementDisposition,
): void {
  entry.state = disposition === 'keep' ? 'kept' : 'deleted';
  entry.terminalDisposition = disposition;
}

function settleMockPrivacyReplacement(
  entry: MockPrivacyReplacementEntry,
  disposition: CalendarPrivacyReplacementDisposition,
  options: { transitionOwned?: boolean } = {},
): void {
  if (disposition !== 'keep' && disposition !== 'delete') {
    throw new Error('보상 continuation 처리 방식이 올바르지 않습니다');
  }
  if (isMockPrivacyReplacementTerminal(entry)) {
    if (entry.retiring && entry.terminalDisposition === disposition) return;
    throw new Error('보상 continuation은 이미 반대 방식으로 확정되었습니다');
  }
  if (entry.retiring && !options.transitionOwned) {
    throw new Error('보상 continuation은 세션 전환 정리 중입니다');
  }
  if (entry.state === 'created' && disposition !== 'delete') {
    throw new Error('원본 일정 삭제 결과를 확인하기 전에는 replacement를 유지할 수 없습니다');
  }
  if (entry.state === 'needsKeep' && disposition !== 'keep') {
    throw new Error('원본 삭제 결과가 불확실하여 replacement를 유지해야 합니다');
  }
  if (entry.state === 'needsDelete' && disposition !== 'delete') {
    throw new Error('원본 일정이 남아 있어 replacement를 삭제해야 합니다');
  }

  if (disposition === 'delete') {
    deleteMockPrivacyReplacementTarget(entry.target);
    if (entry.target.storage === 'bflow') {
      publishMockCalendarChange({
        table: 'calendar_events',
        action: 'DELETE',
        eventId: entry.target.actualId,
        committedPrivacyReplacementDelete: true,
      });
    }
  }
  if (disposition === 'keep' && entry.target.storage === 'bflow') {
    const { notification } = entry.target;
    persistMockCalendarEventNotifications({
      ...notification,
      action: 'create',
      previous: null,
    });
    publishMockCalendarChange({ table: 'calendar_notifications', action: 'INSERT' });
  }
  markMockPrivacyReplacementTerminal(entry, disposition);
}

function deleteMockPrivacyReplacementSource(
  entry: MockPrivacyReplacementEntry,
): CalendarPrivacyMigrationSourceDeleteResult {
  const currentOrigin: MockPrivacyReplacementOrigin | null = previewCanonicalUserId
    ? { userId: previewCanonicalUserId, epoch: previewCanonicalEpoch }
    : null;
  if (entry.retiring || !currentOrigin || !sameMockPrivacyReplacementOrigin(entry.origin, currentOrigin)) {
    throw new Error('세션 전환 뒤 이전 사용자의 이관 원본은 더 이상 삭제할 수 없습니다');
  }
  if (entry.state !== 'created') {
    throw new Error('이관 원본을 삭제할 수 있는 replacement 상태가 아닙니다');
  }

  try {
    const sourceNotification = entry.source.storage === 'bflow'
      ? (() => {
        const sourceEvent = mockCalendarEvents.find((event) => event.id === entry.source.event_id);
        if (!sourceEvent) return null;
        return {
          actor: requireMockCalendarUser(),
          calendar: { ...requireMockCalendar(sourceEvent.calendar_id) },
          event: { ...sourceEvent },
        } satisfies MockCalendarEventNotification;
      })()
      : null;
    const result = deleteMockBoundPrivacyMigrationSource(entry.source, entry.origin.userId);
    if ((result === 'deleted' || result === 'ambiguous') && sourceNotification) {
      persistMockCalendarEventNotifications({
        ...sourceNotification,
        action: 'delete',
        previous: sourceNotification.event,
        event: null,
      });
    }
    if ((result === 'deleted' || result === 'ambiguous') && entry.source.storage === 'bflow') {
      publishMockCalendarChange({
        table: 'calendar_events',
        action: 'DELETE',
        eventId: entry.source.event_id,
        committedPrivacyReplacementDelete: true,
      });
    }
    entry.state = result === 'deleted' || result === 'ambiguous' ? 'needsKeep' : 'needsDelete';
    return result;
  } catch (error) {
    entry.state = 'needsDelete';
    throw error;
  }
}

function resolveMockRetiringPrivacyReplacement(entry: MockPrivacyReplacementEntry): void {
  entry.retiring = true;
  while (!isMockPrivacyReplacementTerminal(entry)) {
    if (entry.state === 'created') entry.state = 'needsDelete';
    if (entry.state === 'needsKeep') {
      settleMockPrivacyReplacement(entry, 'keep', { transitionOwned: true });
      continue;
    }
    if (entry.state === 'needsDelete') {
      settleMockPrivacyReplacement(entry, 'delete', { transitionOwned: true });
      continue;
    }
    throw new Error('replacement continuation 정리 상태가 올바르지 않습니다');
  }
}

/**
 * mock의 create/source-delete는 동기 메모리 작업이므로, 실제 main의 begin + drain을
 * 새 세션을 publish하기 전에 한 번에 수행한다. 전환 뒤 남은 closure는 확정된 같은
 * outcome만 idempotent하게 읽을 수 있고 다른 target/source를 바꾸지 못한다.
 */
function transitionMockPrivacyReplacementOrigin(origin: MockPrivacyReplacementOrigin): void {
  for (const entry of mockPrivacyReplacementEntries) {
    if (!sameMockPrivacyReplacementOrigin(entry.origin, origin)) continue;
    resolveMockRetiringPrivacyReplacement(entry);
  }
}

/**
 * 프리뷰 창마다 mock module이 따로 있으므로, 같은 사용자의 개인 캘린더는 어느 창에서
 * 만들어도 같은 ID여야 한다. 창마다 다른 UUID면 다른 창이 받은 일정의 calendar_id가
 * 자기 목록에 없어 통째로 걸러지고, 늦게 연 창의 하이드레이션으로도 복구되지 않는다.
 * 개인 캘린더는 비공개라 fanout으로 알릴 대상이 없으므로 ID 자체를 결정적으로 만든다.
 */
function mockPersonalCalendarId(userId: string): string {
  let hash = 0x811c9dc5;
  for (const character of userId) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `30000000-0000-4000-8000-${hash.toString(16).padStart(8, '0')}0000`;
}

function ensureMockPersonalCalendar(): MockCalendarRow | null {
  const userId = previewCanonicalUserId;
  if (!userId) return null;

  const existing = mockCalendars.find(
    (calendar) => calendar.owner_id === userId && calendar.is_personal,
  );
  if (existing) return existing;

  const now = new Date().toISOString();
  const created: MockCalendarRow = {
    id: mockPersonalCalendarId(userId),
    name: '개인',
    color: '#6C5CE7',
    visibility: 'private',
    owner_id: userId,
    is_personal: true,
    created_at: now,
    updated_at: now,
  };
  mockCalendars.push(created);
  return created;
}

function visibleMockCalendarIds(): Set<string> {
  ensureMockPersonalCalendar();
  const userId = previewCanonicalUserId;
  if (!userId) return new Set();
  return new Set(
    mockCalendars
      .filter((calendar) => canViewMockCalendar(calendar, userId))
      .map((calendar) => calendar.id),
  );
}

function getPreviewTodoStore(): PersonalTodoPreviewStore | null {
  if (!previewCanonicalUserId) return null;
  if (!previewTodoStore || previewTodoStore.userId !== previewCanonicalUserId) {
    previewTodoStore = createPersonalTodoPreviewStore(undefined, previewCanonicalUserId);
    previewTodoStore.subscribe(() => {
      const payload = { userId: previewCanonicalUserId, epoch: previewCanonicalEpoch };
      previewTodoCommitListeners.forEach((listener) => listener(payload));
    });
  }
  return previewTodoStore;
}

function toMarketRemoteState(snapshot: MarketSnapshot): MarketRemoteState {
  return {
    revision: snapshot.revision,
    account: structuredClone(snapshot.account),
    favoriteStockIds: [...snapshot.favoriteStockIds],
    beginnerMission: snapshot.beginnerMission,
    adminEvents: structuredClone(snapshot.adminEvents),
  };
}

function getPreviewMarketGateway(): MarketPreviewGateway {
  const user = previewCanonicalUserId
    ? getMockUsers().find((candidate) => candidate.id === previewCanonicalUserId)
    : null;
  if (user?.name !== '배한솔' || user.slackId !== 'U05DFV9UAN5') {
    throw new Error('배한솔 프리뷰 계정에서만 모의투자를 이용할 수 있어요.');
  }
  if (!previewMarketGateway || previewMarketUserId !== user.id) {
    previewMarketUserId = user.id;
    previewMarketGateway = createMarketLocalStorageGateway({
      userId: user.id,
      storage: window.localStorage,
      now: () => Date.now(),
    });
  }
  return previewMarketGateway;
}

function getPreviewArcadeGateway(): ArcadePreviewGateway {
  const user = previewCanonicalUserId
    ? getMockUsers().find((candidate) => candidate.id === previewCanonicalUserId)
    : null;
  if (user?.name !== '배한솔' || user.slackId !== 'U05DFV9UAN5') {
    throw new Error('배한솔 프리뷰 계정에서만 아케이드를 이용할 수 있어요.');
  }
  if (!previewArcadeGateway || previewArcadeUserId !== user.id) {
    previewArcadeUserId = user.id;
    previewArcadeGateway = createArcadeLocalStorageGateway({
      userId: user.id,
      storage: window.localStorage,
      now: () => Date.now(),
    });
  }
  return previewArcadeGateway;
}

const previewDailyLoginAttempts = new Set<string>();
// 프리뷰 세션 내 액팅 씬 phase 를 기억해, 실제 완료 전이일 때만 적립한다(프로덕션과 동일 게이팅).
const previewScenePhaseByUuid = new Map<string, string>();

// 프리뷰에는 main 프로세스가 없어 production 의 setCanonicalActivityUser → grantDailyLogin
// 흐름이 없다. 배한솔 프리뷰 세션이 확립되면 여기서 출석 적립을 미러링해, 자동 출석이
// 프리뷰/테스트 모드에서도 재현되게 한다(하루 1회, fire-and-forget, 서버 멱등에 의존).
function maybeGrantPreviewDailyLogin(): void {
  const user = previewCanonicalUserId
    ? getMockUsers().find((candidate) => candidate.id === previewCanonicalUserId)
    : null;
  if (user?.name !== '배한솔' || user.slackId !== 'U05DFV9UAN5') return;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
  const key = `${user.id}|${today}`;
  if (previewDailyLoginAttempts.has(key)) return;
  void getPreviewArcadeGateway()
    .execute({ kind: 'daily-login', requestId: `daily-login:${today}` })
    .then(() => {
      previewDailyLoginAttempts.add(key);
    })
    .catch(() => {
      /* fire-and-forget — 다음 세션 트리거에서 재시도 */
    });
}

type PreviewActivityKind = 'scene-stage' | 'scene-phase-done' | 'comment' | 'retake-done';

// 프로덕션 arcadeService.activityRequestId 와 동일한 규칙(프리뷰/테스트 모드 패리티).
function previewActivityRequestId(activity: PreviewActivityKind, refId: string, stage?: string): string | null {
  switch (activity) {
    case 'scene-stage':
      return stage ? `scene-stage:${refId}:${stage}` : null;
    case 'scene-phase-done':
      return `scene-phase-done:${refId}`;
    case 'comment':
      return `comment:${refId}`;
    case 'retake-done':
      return `retake-done:${refId}`;
    default:
      return null;
  }
}

// 프리뷰에는 main 프로세스가 없어 production 의 활동 훅(awardActivity)이 없다. 씬 체크·완료·댓글·
// 리테이크 담당 완료 시 여기서 적립을 미러링하고, 성공하면 지갑 push 로 헤더 배지 획득 연출까지
// 재현한다(canonical 배한솔 한정, fire-and-forget, 서버 규칙과 같은 일일 상한은 게이트웨이가 처리).
function maybeAwardPreviewActivity(activity: PreviewActivityKind, refId: string, stage?: string): void {
  const user = previewCanonicalUserId
    ? getMockUsers().find((candidate) => candidate.id === previewCanonicalUserId)
    : null;
  if (user?.name !== '배한솔' || user.slackId !== 'U05DFV9UAN5') return;
  const requestId = previewActivityRequestId(activity, refId, stage);
  if (!requestId) return;
  void getPreviewArcadeGateway()
    .execute({ kind: 'activity', activity, requestId })
    .then((result) => {
      // 'awarded' 키는 activity 결과에만 있어 union 을 ArcadeActivityResult 로 좁힌다.
      // replayed(같은 requestId 재생)는 지갑 절대값이 그대로이므로 push/연출을 생략한다
      // — production ArcadeService.shouldApplyWallet 과 동일(프리뷰는 재시도 개념이 없음).
      if ('awarded' in result && result.awarded && result.points > 0 && !result.replayed) {
        useArcadeStore.getState().applyWalletPush({ wallet: result.wallet, delta: result.points, reason: activity });
      }
    })
    .catch(() => {
      /* fire-and-forget — 프리뷰 적립 실패는 무시 */
    });
}

// 프리뷰 씬 UUID → 소속 부서. 없으면 null(존재하지 않는 씬). scene-stage 는 BG 만 적립(프로덕션과 동일).
function findMockSceneDepartment(sceneUuid: string): string | null {
  for (const episode of getMockEpisodes()) {
    for (const part of episode.parts) {
      if (part.scenes.some((scene) => scene.id === sceneUuid)) return part.department;
    }
  }
  return null;
}

// 프리뷰 씬 UUID → 현재 액팅 phase(scene_state). phase Map 초기 시드에 쓴다 —
// 이미 done 인 씬의 첫 라운드 변경이 완료 적립을 오발하지 않도록(프로덕션은 DB 의 scene_state 로 판정).
function findMockSceneState(sceneUuid: string): string | null {
  for (const episode of getMockEpisodes()) {
    for (const part of episode.parts) {
      const scene = part.scenes.find((candidate) => candidate.id === sceneUuid);
      if (scene) return scene.sceneState ?? null;
    }
  }
  return null;
}

// 프리뷰 씬 UUID + 단계 → 현재 레거시 단계 값(true/false). 없는 씬은 null.
// 실제 false→true 전이만 적립하도록(이미 true 인 단계의 재체크·중복저장 오적립 방지, 프로덕션과 동일).
function findMockSceneStageValue(sceneUuid: string, stage: string): boolean | null {
  for (const episode of getMockEpisodes()) {
    for (const part of episode.parts) {
      const scene = part.scenes.find((candidate) => candidate.id === sceneUuid);
      if (scene) return (scene as unknown as Record<string, unknown>)[stage] === true;
    }
  }
  return null;
}

function previewNoSession<T>(data: T): { ok: false; kind: 'rejected'; code: string; message: string; retryable: false } {
  void data;
  return { ok: false, kind: 'rejected', code: 'AUTH_REQUIRED', message: '로그인이 필요합니다.', retryable: false };
}

function previewCanonicalPayload(refreshFromDirectory = true): CanonicalSessionPayload {
  if (refreshFromDirectory) {
    const source = previewCanonicalUserId ? getMockUsers().find((user) => user.id === previewCanonicalUserId) : null;
    if (source) {
      const { password: _password, ...user } = source;
      previewCanonicalSnapshot = {
        user,
        session: { userId: user.id, userName: user.name, loggedInAt: new Date().toISOString() },
        epoch: previewCanonicalEpoch,
      };
    } else {
      previewCanonicalSnapshot = { user: null, session: null, epoch: previewCanonicalEpoch };
    }
  }
  // 인증 실패는 마지막 확정 상태만 복사한다. 반환 객체를 수정해도 세션에는 영향이 없다.
  return {
    ...previewCanonicalSnapshot,
    user: previewCanonicalSnapshot.user ? { ...previewCanonicalSnapshot.user } : null,
    session: previewCanonicalSnapshot.session ? { ...previewCanonicalSnapshot.session } : null,
  };
}

function readRememberedPreviewUser(): string | null {
  try {
    if (typeof window !== 'undefined') return window.localStorage.getItem(PERSONAL_TODO_PREVIEW_SESSION_KEY) ?? null;
  } catch { /* private browsing/localStorage disabled — in-memory fallback remains valid */ }
  return previewRememberedUserId;
}

function writeRememberedPreviewUser(userId: string | null): void {
  previewRememberedUserId = userId;
  try {
    if (typeof window === 'undefined') return;
    if (userId) window.localStorage.setItem(PERSONAL_TODO_PREVIEW_SESSION_KEY, userId);
    else window.localStorage.removeItem(PERSONAL_TODO_PREVIEW_SESSION_KEY);
  } catch { /* private browsing/localStorage disabled */ }
}

const noop = () => () => {};

function cloneMockEpisodes(): Episode[] {
  return JSON.parse(JSON.stringify(MOCK_EPISODES)) as Episode[];
}

function getMockEpisodes(): Episode[] {
  return (localStore.__mockEpisodes as Episode[] | undefined)
    ?? (localStore.__mockEpisodes = cloneMockEpisodes()) as Episode[];
}

interface MockArchivedEpisode { episode: Episode; archivedBy: string; archivedAt: string; archiveMemo: string }
function getMockArchivedEpisodes(): MockArchivedEpisode[] {
  return (localStore.__mockArchivedEpisodes as MockArchivedEpisode[] | undefined) ?? [];
}

function createMockScene(sheetName: string, sceneId: string, assignee: string, memo: string, no: number): Scene {
  const safeSheet = sheetName.replace(/[^a-z0-9_-]+/gi, '-');
  const safeScene = sceneId.replace(/[^a-z0-9_-]+/gi, '-');
  return {
    id: `mock-scene-${safeSheet}-${safeScene}`,
    no,
    sceneId,
    memo: memo || '',
    storyboardUrl: '',
    guideUrl: '',
    assignee: assignee || '',
    layoutId: '',
    lo: false,
    done: false,
    review: false,
    png: false,
  };
}

function addMockScene(sheetName: string, sceneId: string, assignee: string, memo: string): { sceneUuid: string | null } {
  const episodes = getMockEpisodes();
  for (const episode of episodes) {
    const part = episode.parts.find((item) => item.sheetName === sheetName);
    if (!part) continue;
    const existing = part.scenes.find((scene) => scene.sceneId.trim().toLowerCase() === sceneId.trim().toLowerCase());
    if (existing) return { sceneUuid: existing.id ?? null };
    const nextNo = part.scenes.length > 0
      ? Math.max(...part.scenes.map((scene) => scene.no)) + 1
      : 1;
    const nextScene = createMockScene(sheetName, sceneId, assignee, memo, nextNo);
    part.scenes.push(nextScene);
    localStore.__mockEpisodes = episodes;
    return { sceneUuid: nextScene.id ?? null };
  }
  return { sceneUuid: null };
}

interface MockMetadataRow {
  type: string;
  key: string;
  value: string;
  updatedAt: string;
}

function getMockMetadataRows(): MockMetadataRow[] {
  return (localStore.__metadataRows as MockMetadataRow[] | undefined)
    ?? (localStore.__metadataRows = [
      {
        type: 'episode-title',
        key: '5',
        value: '쾅 뉴럴링크',
        updatedAt: '2026-06-05T00:00:00.000Z',
      },
      {
        type: 'episode-memo',
        key: '5',
        value: '컴포지팅 목업',
        updatedAt: '2026-06-05T00:00:00.000Z',
      },
      { type: 'part-reel-worker', key: 'EP05_A_BG', value: '배한솔', updatedAt: '2026-06-05T00:00:00.000Z' },
      { type: 'part-reel-worker', key: 'EP05_A_ACT', value: '배한솔', updatedAt: '2026-06-05T00:00:00.000Z' },
      { type: 'part-reel-worker', key: 'EP05_B_BG', value: '장삐쭈', updatedAt: '2026-06-05T00:00:00.000Z' },
      { type: 'part-reel-worker', key: 'EP05_B_ACT', value: '장삐쭈', updatedAt: '2026-06-05T00:00:00.000Z' },
      { type: 'part-reel-worker', key: 'EP05_C_BG', value: '강선영', updatedAt: '2026-06-05T00:00:00.000Z' },
      { type: 'part-reel-worker', key: 'EP05_C_ACT', value: '강선영', updatedAt: '2026-06-05T00:00:00.000Z' },
      { type: 'part-reel-worker', key: 'EP05_D_BG', value: '박정인', updatedAt: '2026-06-05T00:00:00.000Z' },
      { type: 'part-reel-worker', key: 'EP05_D_ACT', value: '박정인', updatedAt: '2026-06-05T00:00:00.000Z' },
      { type: 'part-label', key: 'EP05_A_BG', value: 'sc_000~099', updatedAt: '2026-06-05T00:00:00.000Z' },
      { type: 'part-label', key: 'EP05_A_ACT', value: 'sc_000~099', updatedAt: '2026-06-05T00:00:00.000Z' },
      { type: 'part-label', key: 'EP05_B_BG', value: '오프닝', updatedAt: '2026-06-05T00:00:00.000Z' },
      { type: 'part-label', key: 'EP05_B_ACT', value: '오프닝', updatedAt: '2026-06-05T00:00:00.000Z' },
      {
        type: 'character-board',
        key: 'work-folder-root',
        value: 'G:\\공유 드라이브\\사우스 코리안 파크\\[]사코팍 캐릭터 세팅',
        updatedAt: '2026-06-05T00:00:00.000Z',
      },
    ]) as MockMetadataRow[];
}

function upsertMockMetadata(type: string, key: string, value: string): void {
  const rows = getMockMetadataRows();
  const existing = rows.find((row) => row.type === type && row.key === key);
  if (existing) {
    existing.value = value;
    existing.updatedAt = new Date().toISOString();
    return;
  }
  rows.push({ type, key, value, updatedAt: new Date().toISOString() });
}

interface MockActivityRow {
  id: string;
  user_id: string;
  user_name: string;
  action_type: string;
  action_group: 'progress' | 'memo' | 'scene' | 'etc';
  scene_id: string | null;
  scene_label: string | null;
  episode_number: number | null;
  department: 'bg' | 'acting' | null;
  detail: Record<string, unknown> | null;
  created_at: string;
}

const activityRealtimeCallbacks = new Set<(row: MockActivityRow) => void>();

export function hasUsableElectronAPI(api: Partial<ElectronAPI> | undefined): boolean {
  return typeof api?.usersRead === 'function'
    && typeof api?.createLocalUser === 'function'
    && typeof api?.readSettings === 'function'
    && typeof api?.writeSettings === 'function'
    && typeof api?.supabaseTestConnection === 'function'
    && typeof api?.supabaseReadAll === 'function'
    && typeof api?.calendarList === 'function'
    && typeof api?.calendarCreate === 'function'
    && typeof api?.calendarUpdate === 'function'
    && typeof api?.calendarDelete === 'function'
    && typeof api?.calendarSetMembers === 'function'
    && typeof api?.calendarEventsList === 'function'
    && typeof api?.calendarEventCreate === 'function'
    && typeof api?.calendarPrivacyReplacementCreate === 'function'
    && typeof api?.calendarEventUpdate === 'function'
    && typeof api?.calendarEventDelete === 'function'
    && typeof api?.calendarTagsList === 'function'
    && typeof api?.calendarTagsSave === 'function'
    && typeof api?.calendarNotificationsCatchup === 'function'
    && typeof api?.calendarNotificationsMarkRead === 'function';
}

function getMockActivityRows(): MockActivityRow[] {
  return (localStore.__activityRows as MockActivityRow[] | undefined)
    ?? (localStore.__activityRows = buildInitialMockActivityRows()) as MockActivityRow[];
}

/**
 * v1.145.0(씬 댓글 B안 §7·§13 동등성): 실제 앱은 자기가 쓴 댓글도 실시간 comments 이벤트(postgres_changes)로
 * 다시 받는다. 미리보기도 저장 뒤 같은 모양의 메아리를 같은 창에 보내 수신 경로(캐시 끼워 넣기)가 돌게 한다.
 * 다른 PC 로 가는 댓글 방송(comment-added/updated/deleted)은 보낸 창에는 오지 않으므로 여기서 내보내지 않는다.
 */
function emitMockCommentRealtime(eventType: 'INSERT' | 'UPDATE' | 'DELETE', row: DevPreviewCommentRow): void {
  const record: Record<string, unknown> = {
    id: row.id,
    part_id: row.partId || null,
    scene_id: row.sceneId || null,
    character_id: row.characterId ?? null,
    user_id: row.userId,
    user_name: row.userName,
    text: row.text,
    mentions: row.mentions ?? [],
    images: row.images ?? [],
    created_at: row.createdAt,
    edited_at: row.editedAt ?? null,
    revision_id: row.revisionId ?? null,
    parent_comment_id: row.parentCommentId ?? null,
  };
  setTimeout(() => {
    previewCalendarNotificationRealtime.emitCommentChange({
      table: 'comments',
      // 실제 DELETE 메아리는 기본 키만 싣는다(replica identity 기본값).
      payload: eventType === 'DELETE'
        ? { eventType, new: {}, old: { id: row.id } }
        : { eventType, new: record, old: eventType === 'UPDATE' ? { id: row.id } : {} },
    });
  }, 40);
}

/**
 * v1.146.1(씬 댓글 B안 §8): 미리보기의 '다른 PC' — 같은 주소의 다른 탭.
 * 실제 앱이 다른 PC 에 보내는 댓글 방송(comment-added/updated/deleted)과 반응 신호를 같은 모양으로 다른 탭에 보낸다.
 * 받은 탭은 자기 댓글 행도 고친 뒤 그 탭의 방송·실시간 수신 경로로 넘긴다 — 알림·캐시 끼워 넣기가 미리보기에서도 돈다.
 * 보낸 탭에는 방송이 가지 않는다(실제 Supabase 방송도 보낸 쪽에는 안 온다). 팀 할 일 미리보기 저장소와 같은 방식.
 */
type MockCommentChannelMessage =
  | { kind: 'comment'; event: 'comment-added' | 'comment-updated' | 'comment-deleted'; payload: Record<string, unknown>; row?: DevPreviewCommentRow }
  | { kind: 'reaction'; payload: Record<string, unknown> };
let mockCommentChannel: BroadcastChannel | null | undefined;
function getMockCommentChannel(): BroadcastChannel | null {
  if (mockCommentChannel !== undefined) return mockCommentChannel;
  if (typeof BroadcastChannel === 'undefined') {
    mockCommentChannel = null;
    return null;
  }
  const channel = new BroadcastChannel('bflow-dev-comment-broadcast');
  (channel as BroadcastChannel & { unref?: () => void }).unref?.();
  channel.onmessage = (message: MessageEvent<MockCommentChannelMessage>) => {
    const data = message.data;
    if (!data || typeof data !== 'object') return;
    if (data.kind === 'reaction') {
      emitMockSupabaseBroadcast({ event: 'comment-reaction-changed', payload: data.payload });
      return;
    }
    // 이 탭의 '서버' 행도 같게 — 다시 불러와도 받은 댓글이 사라지지 않게.
    const rows = getMockCommentRows();
    const id = String(data.payload.commentId ?? '');
    if (data.event === 'comment-added' && data.row && !rows.some((row) => row.id === data.row!.id)) {
      rows.push({ ...data.row });
      emitMockCommentRealtime('INSERT', data.row);
    } else if (data.event === 'comment-updated') {
      const target = rows.find((row) => row.id === id);
      if (target && data.row) {
        Object.assign(target, data.row);
        emitMockCommentRealtime('UPDATE', target);
      }
    } else if (data.event === 'comment-deleted') {
      const removed = rows.find((row) => row.id === id);
      localStore.__commentRows = rows
        .filter((row) => row.id !== id)
        .map((row) => (row.parentCommentId === id ? { ...row, parentCommentId: null } : row));
      if (removed) emitMockCommentRealtime('DELETE', removed);
    }
    emitMockSupabaseBroadcast({ event: data.event, payload: data.payload });
  };
  mockCommentChannel = channel;
  return channel;
}

function postMockCommentChannel(message: MockCommentChannelMessage): void {
  try {
    getMockCommentChannel()?.postMessage(message);
  } catch (err) {
    console.warn('[dev preview comments] 다른 탭으로 보내지 못했어요:', err);
  }
}

/** 미리보기 반응 — 탭끼리 나눠 쓰도록 localStorage 에(쓸 수 없으면 이 탭 메모리). */
type MockCommentReaction = { id: string; commentId: string; userId: string; userName: string; emoji: string; createdAt: string };
const MOCK_REACTIONS_KEY = 'bflow-dev-comment-reactions';
function readMockReactions(): MockCommentReaction[] {
  try {
    const raw = window.localStorage?.getItem(MOCK_REACTIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as MockCommentReaction[];
    }
  } catch { /* 저장소를 못 쓰면 메모리 */ }
  return (localStore.__commentReactions as MockCommentReaction[] | undefined) ?? [];
}
function writeMockReactions(rows: MockCommentReaction[]): void {
  localStore.__commentReactions = rows;
  try {
    window.localStorage?.setItem(MOCK_REACTIONS_KEY, JSON.stringify(rows));
  } catch { /* 메모리만 */ }
}

function getMockCommentRows(): DevPreviewCommentRow[] {
  return (localStore.__commentRows as DevPreviewCommentRow[] | undefined)
    ?? (localStore.__commentRows = buildDevPreviewCommentRows(MOCK_EPISODES)) as DevPreviewCommentRow[];
}

function getMockCommentReadStates(userId: string) {
  const stateRows = (localStore.__commentReadStateRows as ReturnType<typeof buildDevPreviewCommentReadStates> | undefined)
    ?? (localStore.__commentReadStateRows = buildDevPreviewCommentReadStates(userId, MOCK_EPISODES)) as ReturnType<typeof buildDevPreviewCommentReadStates>;
  return stateRows.filter((row) => row.userId === userId);
}

// 씬 댓글 서버 알림(씬 댓글 B안 PR 6) — 실서버 트리거처럼 댓글을 쓴 창이 받는 사람별 줄을 만든다(같은 규칙의 짝 파일).
let previewCommentNotificationStore: CommentNotificationPreviewStore | null = null;
function commentNotificationPreviewStore(): CommentNotificationPreviewStore {
  previewCommentNotificationStore ??= createCommentNotificationPreviewStore();
  return previewCommentNotificationStore;
}

/** 미리보기 데이터를 서버 받는 사람 계산의 모양으로 — 보관한 에피소드는 활성 아님. 파트 글자는 시트 이름에서(앱의 상대 부서 규칙과 같게). */
function mockRecipientWorld(): RecipientWorld {
  const episodes: RecipientWorld['episodes'][number][] = [];
  const parts: RecipientWorld['parts'][number][] = [];
  const scenes: RecipientWorld['scenes'][number][] = [];
  const addEpisode = (episode: Episode, id: string, active: boolean) => {
    episodes.push({ id, active });
    for (const part of episode.parts) {
      if (!part.id) continue;
      const letter = (part.sheetName.split('_')[1] ?? part.partId).toUpperCase();
      parts.push({ id: part.id, episodeId: id, partLetter: letter, department: part.department, active: true });
      for (const scene of part.scenes) {
        if (!scene.id) continue;
        scenes.push({ id: scene.id, partId: part.id, sceneNumber: scene.sceneId, sortOrder: scene.no, assignee: scene.assignee || null });
      }
    }
  };
  for (const episode of getMockEpisodes()) addEpisode(episode, `ep-${episode.episodeNumber}`, true);
  for (const archived of getMockArchivedEpisodes()) addEpisode(archived.episode, `ep-archived-${archived.episode.episodeNumber}`, false);
  return {
    users: getMockUsers().map((user) => ({ id: user.id, name: user.name })),
    episodes,
    parts,
    scenes,
    comments: getMockCommentRows().map((row) => ({
      id: row.id, userId: row.userId, partId: row.partId || null, sceneId: row.sceneId || null, sceneUuid: null,
      mentions: row.mentions, parentCommentId: row.parentCommentId ?? null, revisionId: row.revisionId ?? null, characterId: row.characterId ?? null,
    })),
    revisions: getMockRevisionRows().map((revision) => ({
      id: revision.id, requesterId: revision.requesterId || null,
      assigneeIds: revision.assigneeIds ?? [], notifyUserIds: revision.notifyUserIds ?? [],
    })),
  };
}

function mockNotificationComment(row: DevPreviewCommentRow): CommentNotificationComment {
  return {
    partId: row.partId || null, sceneId: row.sceneId || null, sceneUuid: null, userId: row.userId, userName: row.userName,
    text: row.text, mentions: [...(row.mentions ?? [])], imageCount: row.images?.length ?? 0,
    parentCommentId: row.parentCommentId ?? null, revisionId: row.revisionId ?? null, characterId: row.characterId ?? null,
    createdAt: row.createdAt, editedAt: row.editedAt,
  };
}

function getMockRevisionRows(): DevPreviewRevisionRow[] {
  return (localStore.__revisionRows as DevPreviewRevisionRow[] | undefined)
    ?? (localStore.__revisionRows = buildDevPreviewRevisionRows(MOCK_EPISODES)) as DevPreviewRevisionRow[];
}

function getMockRevisionSets(): CompRevisionSet[] {
  return (localStore.__revisionSets as CompRevisionSet[] | undefined)
    ?? (localStore.__revisionSets = []) as CompRevisionSet[];
}

function getMockSceneWorkLinks(): SceneWorkLink[] {
  return (localStore.__sceneWorkLinks as SceneWorkLink[] | undefined)
    ?? (localStore.__sceneWorkLinks = []) as SceneWorkLink[];
}

function parseJsonStringArray(value?: string): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function emitMockActivityRealtime(row: MockActivityRow): void {
  activityRealtimeCallbacks.forEach((callback) => callback(row));
}

// ─── 캐릭터 현황판 mock 시드 ──────────────────────────────
// preview 에서 보드/검색/에피소드탭이 비지 않도록 샘플 2~3 캐릭터 + 복장 + 태그 + 에피소드 연결.
const MOCK_CHARACTER_EP = 5; // MOCK_EPISODES 에 존재하는 유일 에피소드(EP05).
const MOCK_CHARACTER_IMAGE_URL = '/splash/opening_image_cropped.png';

function seedMockCharacterData(): void {
  if (localStore.__characters !== undefined) return; // 이미 시드/조작됨

  const now = '2026-06-10T00:00:00.000Z';
  // 정렬(추가한 순서 / 최근 수정순) 미리보기용 — 직접 정한 순서(한솔·삐쭈·혜원)와 다르게 보이도록 시각을 엇갈리게 둔다.
  //   추가한 순서 = 한솔(06-01)·혜원(06-03)·삐쭈(06-05) / 최근 수정순 = 삐쭈(06-09)·혜원(06-06)·한솔(06-04).
  const charCreatedAt = ['2026-06-01T00:00:00.000Z', '2026-06-05T00:00:00.000Z', '2026-06-03T00:00:00.000Z'];
  const costumeUpdatedAt = ['2026-06-02T00:00:00.000Z', '2026-06-04T00:00:00.000Z', '2026-06-09T00:00:00.000Z', '2026-06-06T00:00:00.000Z'];
  const chars = [
    { id: 'mock-char-1', name: '한솔', memo: '주인공' },
    { id: 'mock-char-2', name: '삐쭈', memo: null },
    { id: 'mock-char-3', name: '혜원', memo: null },
  ].map((c, i) => ({
    id: c.id, name: c.name, status: 'active', memo: c.memo,
    work_folder_path: 'G:\\공유 드라이브\\사우스 코리안 파크\\[]사코팍 캐릭터 세팅\\한솔',
    reference_height_px: [500, 600, 650][i] ?? null, // T2-3: 키 비교 보기 샘플
    sort_order: i, created_at: charCreatedAt[i] ?? now, updated_at: charCreatedAt[i] ?? now, created_by: '1',
  }));
  const createdAtOfChar = (characterId: string) => chars.find((c) => c.id === characterId)?.created_at ?? now;

  const costumes = [
    // 한솔: 교복(핸드폰 보유), 사복
    {
      id: 'mock-cos-1a', character_id: 'mock-char-1', name: '교복', version_no: 2,
      design_stage: 'done', rigging_stage: 'rigging',
      structure_tags: ['얼굴각도 컨트롤러'], asset_tags: ['핸드폰', '안경'],
    },
    {
      id: 'mock-cos-1b', character_id: 'mock-char-1', name: '사복', version_no: 1,
      design_stage: 'in_progress', rigging_stage: 'waiting',
      structure_tags: [], asset_tags: ['가방'],
    },
    // 삐쭈: 사복(핸드폰 보유)
    {
      id: 'mock-cos-2a', character_id: 'mock-char-2', name: '사복', version_no: 1,
      design_stage: 'feedback', rigging_stage: 'vectorized',
      structure_tags: ['입 모양 컨트롤러'], asset_tags: ['핸드폰'],
    },
    // 혜원: 체육복 (핸드폰 없음)
    {
      id: 'mock-cos-3a', character_id: 'mock-char-3', name: '체육복', version_no: 3,
      design_stage: 'done', rigging_stage: 'done',
      structure_tags: ['얼굴각도 컨트롤러'], asset_tags: ['물병'],
    },
  ].map((c, i) => ({
    ...c,
    featured_image_url: MOCK_CHARACTER_IMAGE_URL,
    work_file_path: 'G:\\공유 드라이브\\사우스 코리안 파크\\[]사코팍 캐릭터 세팅\\한솔\\[드라마 퀄리티] 한솔 SWver12.moho',
    image_background: 'transparent',
    image_fit: { scale: 1, scaleX: 1, scaleY: 1, x: 0, y: 0, lockAspect: true },
    design_assignee: '허혜원',
    rigging_assignee: '배한솔',
    assignee: null,
    memo: null,
    due_date: [null, '2026-07-10', null, '2026-07-06'][i] ?? null, // T2-4: 마감 배지 샘플
    height_px: i === 1 ? 700 : null, // 피드백 47: 복장 키 오버라이드 샘플(나머지는 대표 키를 따름)
    sort_order: i, created_at: createdAtOfChar(c.character_id), updated_at: costumeUpdatedAt[i] ?? now, created_by: '1',
  }));

  // 한솔·삐쭈를 EP05 에 연결 (혜원은 미연결 → '등장 캐릭터 추가' 후보로 남김).
  const charEpMap = [
    {
      id: 'mock-map-1', episode_id: `mock-ep-${MOCK_CHARACTER_EP}`, character_id: 'mock-char-1',
      episode_number: MOCK_CHARACTER_EP, memo: '이 화에서는 교복에 안경 착용', costume_id: 'mock-cos-1a', costume_ids: ['mock-cos-1a'], created_at: now,
    },
    {
      id: 'mock-map-2', episode_id: `mock-ep-${MOCK_CHARACTER_EP}`, character_id: 'mock-char-2',
      episode_number: MOCK_CHARACTER_EP, memo: null, costume_id: null, costume_ids: [], created_at: now,
    },
  ];

  // 복장 다중 이미지 시드 — 각 mock 복장의 featured_image_url 을 대표(primary) 이미지 1장으로.
  const costumeImages = costumes.map((c) => ({
    id: `mock-cimg-${c.id}`,
    costume_id: c.id,
    url: c.featured_image_url,
    role: 'design',
    label: null,
    image_background: c.image_background,
    image_fit: c.image_fit,
    is_primary: true,
    sort_order: 0,
    created_at: c.created_at,
    updated_at: c.created_at,
    created_by: '1',
  }));

  localStore.__characters = chars;
  localStore.__costumes = costumes;
  localStore.__costumeImages = costumeImages;
  localStore.__charEpMap = charEpMap;
}

/**
 * 프리뷰/mock: 라이브 DB 의 sync_costume_featured_image 트리거를 흉내 —
 * primary 이미지 값을 __costumes 의 featured_* 에 반영(없으면 null)해, 리로드 후에도 카드가 최신 대표를 보이게 한다(코덱스 P2).
 */
function mockSyncCostumeFeatured(costumeId: string): void {
  const images = ((localStore.__costumeImages as Record<string, unknown>[] | undefined) ?? [])
    .filter((r) => r.costume_id === costumeId);
  const costume = ((localStore.__costumes as Record<string, unknown>[] | undefined) ?? [])
    .find((c) => c.id === costumeId);
  if (!costume) return;
  // 대표가 없는데 남은 이미지가 있으면 최소 순서를 자동 승격(라이브 트리거와 동일 — 대표 삭제 후 featured 유실 방지, 코덱스 P2).
  let primary = images.find((r) => r.is_primary) ?? null;
  if (!primary && images.length > 0) {
    const promote = [...images].sort(
      (a, b) => ((a.sort_order as number) ?? 0) - ((b.sort_order as number) ?? 0),
    )[0];
    promote.is_primary = true;
    primary = promote;
  }
  costume.featured_image_url = primary ? primary.url : null;
  if (primary) {
    costume.image_background = primary.image_background;
    costume.image_fit = primary.image_fit;
  }
  costume.updated_at = new Date().toISOString();
}

function decodeRawRevisionSceneId(sceneId: string): string {
  const normalized = sceneId.trim().toLowerCase();
  if (!normalized.startsWith('raw-')) return normalized;
  try {
    return decodeURIComponent(normalized.slice(4));
  } catch {
    return normalized.slice(4);
  }
}

function findMockSceneContext(sceneKey: string, preferredDepartment?: string) {
  const [episodeToken = '', partToken = '', sceneToken = ''] = sceneKey.split(':');
  const episodeNumber = Number(episodeToken.replace(/\D/g, ''));
  const partKey = partToken.trim().toUpperCase();
  const hasRawSceneToken = sceneToken.trim().toLowerCase().startsWith('raw-');
  const sceneId = decodeRawRevisionSceneId(sceneToken);
  const normalizedSceneId = normalizeSceneIdKey(sceneId, partKey);
  let fallback: {
    episode: (typeof MOCK_EPISODES)[number];
    part: (typeof MOCK_EPISODES)[number]['parts'][number];
    scene: (typeof MOCK_EPISODES)[number]['parts'][number]['scenes'][number];
  } | null = null;

  for (const episode of getMockEpisodes()) {
    if (episodeNumber && episode.episodeNumber !== episodeNumber) continue;
    for (const part of episode.parts) {
      if (part.partId.trim().toUpperCase() !== partKey) continue;
      for (const scene of part.scenes) {
        const rawSceneId = scene.sceneId.trim().toLowerCase();
        const canonicalSceneId = normalizeSceneIdKey(scene.sceneId, part.partId);
        if (hasRawSceneToken) {
          if (rawSceneId !== sceneId) continue;
        } else if (rawSceneId !== sceneId && canonicalSceneId !== normalizedSceneId) {
          continue;
        }
        const match = { episode, part, scene };
        if (!fallback) fallback = match;
        if (!preferredDepartment || part.department === preferredDepartment) return match;
      }
    }
  }

  return fallback;
}

function createMockRevisionActivityRow(params: {
  id: string;
  sceneKey: string;
  revisionNo: number;
  description: string;
  department: string;
  requesterId: string;
  requesterName: string;
  createdAt: string;
}): MockActivityRow {
  const { id, sceneKey, revisionNo, description, requesterId, requesterName, createdAt } = params;
  const context = findMockSceneContext(sceneKey, params.department);
  const department = params.department === 'bg' || params.department === 'acting'
    ? params.department
    : context?.part.department ?? null;
  const sceneLabel = context
    ? `${context.episode.title} ${context.part.partId.toUpperCase()} ${context.scene.sceneId} 리테이크 #${revisionNo}`
    : `씬 ${sceneKey} 리테이크 #${revisionNo}`;

  return {
    id: `mock-activity-revision_add-${id}`,
    user_id: requesterId,
    user_name: requesterName,
    action_type: 'revision_add',
    action_group: 'memo',
    scene_id: context?.scene.id ?? null,
    scene_label: sceneLabel,
    episode_number: context?.episode.episodeNumber ?? null,
    department,
    detail: {
      revisionId: id,
      revisionNumber: revisionNo,
      descriptionPreview: description.slice(0, 60),
    },
    created_at: createdAt,
  };
}

function createMockRevisionStatusActivityRow(params: {
  revision: DevPreviewRevisionRow;
  actionType: 'revision_in_progress' | 'revision_resolve';
  userId: string;
  userName: string;
  createdAt: string;
  resolvedNote?: string;
}): MockActivityRow {
  const { revision, actionType, userId, userName, createdAt, resolvedNote } = params;
  const context = findMockSceneContext(revision.sceneKey, revision.department);
  const department = revision.department === 'bg' || revision.department === 'acting'
    ? revision.department
    : context?.part.department ?? null;
  const sceneLabel = context
    ? `${context.episode.title} ${context.part.partId.toUpperCase()} ${context.scene.sceneId} 리테이크 #${revision.revisionNo}`
    : `씬 ${revision.sceneKey} 리테이크 #${revision.revisionNo}`;

  return {
    id: `mock-activity-${actionType}-${revision.id}`,
    user_id: userId,
    user_name: userName,
    action_type: actionType,
    action_group: 'memo',
    scene_id: context?.scene.id ?? null,
    scene_label: sceneLabel,
    episode_number: context?.episode.episodeNumber ?? null,
    department,
    detail: {
      revisionId: revision.id,
      revisionNumber: revision.revisionNo,
      descriptionPreview: revision.description.slice(0, 60),
      ...(resolvedNote ? { resolvedNote } : {}),
    },
    created_at: createdAt,
  };
}

function buildInitialMockActivityRows(): MockActivityRow[] {
  const rows: MockActivityRow[] = [];
  for (const revision of getMockRevisionRows()) {
    rows.push(createMockRevisionActivityRow({
      id: revision.id,
      sceneKey: revision.sceneKey,
      revisionNo: revision.revisionNo,
      description: revision.description,
      department: revision.department,
      requesterId: revision.requesterId,
      requesterName: revision.requesterName,
      createdAt: revision.createdAt,
    }));
    if (revision.status === 'in_progress') {
      rows.push(createMockRevisionStatusActivityRow({
        revision,
        actionType: 'revision_in_progress',
        userId: '1',
        userName: '배한솔',
        createdAt: revision.updatedAt || revision.createdAt,
      }));
    }
    if (revision.status === 'resolved') {
      rows.push(createMockRevisionStatusActivityRow({
        revision,
        actionType: 'revision_resolve',
        userId: '1',
        userName: revision.resolvedBy || '배한솔',
        createdAt: revision.resolvedAt || revision.updatedAt || revision.createdAt,
        resolvedNote: revision.resolvedNote,
      }));
    }
  }
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function filterMockActivities(opts: {
  before?: string;
  limit?: number;
  groups?: ('progress' | 'memo' | 'scene' | 'etc')[];
  department?: 'bg' | 'acting' | null;
  sceneIds?: string[];
  rangeStart?: string;
  rangeEnd?: string;
} = {}): MockActivityRow[] {
  let rows = [...getMockActivityRows()];
  if (opts.sceneIds && opts.sceneIds.length > 0) {
    const sceneSet = new Set(opts.sceneIds);
    rows = rows.filter((row) => row.scene_id && sceneSet.has(row.scene_id));
  }
  if (opts.department) {
    rows = rows.filter((row) => row.department === opts.department);
  }
  if (opts.groups && opts.groups.length > 0) {
    const groupSet = new Set(opts.groups);
    rows = rows.filter((row) => groupSet.has(row.action_group));
  }
  if (opts.before) {
    rows = rows.filter((row) => row.created_at < opts.before!);
  }
  if (opts.rangeStart) {
    rows = rows.filter((row) => row.created_at >= opts.rangeStart!);
  }
  if (opts.rangeEnd) {
    rows = rows.filter((row) => row.created_at <= opts.rangeEnd!);
  }
  rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return rows.slice(0, opts.limit ?? rows.length);
}

/** The preview store keeps every picture twice in one localStorage value (the snapshot and the receipt of the request): an upload hands back a WebP of 480px on its long side at most. What cannot be drawn (the stand-in document of a test) is handed back as it came. */
async function shrinkPreviewImage(dataUrl: string): Promise<string> {
  try {
    const image = new Image();
    await new Promise<void>((done, fail) => { image.onload = () => done(); image.onerror = () => fail(new Error('decode')); image.src = dataUrl; });
    const scale = Math.min(1, 480 / Math.max(image.naturalWidth, image.naturalHeight, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) return dataUrl;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', 0.8);
  } catch { return dataUrl; }
}

export function installDevElectronAPI(): void {
  if (window.location?.protocol === 'file:') return; // 설치 앱의 IPC 실패를 mock 로그인으로 우회하지 않음
  if (hasUsableElectronAPI(window.electronAPI)) return; // 이미 Electron 환경이면 무시

  // 창 사이 로그인 상태 맞추기 — 이 창이 새 창인지는 창이 사는 동안 바뀌지 않으므로 여기서 한 번 정한다.
  // 누가 열었는지(자기를 연 본 창의 id)는 적어 두지 않고 쓸 때마다 읽는다 — readMockOwnerWindowId 참고.
  mockWindowIsPopup = isWidgetPopupWindow();
  // 다른 탭(미리보기의 '다른 PC')이 보내는 댓글 방송을 받을 수 있게 처음부터 연다.
  getMockCommentChannel();
  mockSelfWindow = window;
  (window as unknown as { __bflowPreviewWindowId?: string }).__bflowPreviewWindowId = mockPreviewWindowId;
  getMockSessionChannel(); // 본 창은 새 창의 물음에 답하려고, 새 창은 답을 받으려고 미리 연다

  // 새 창은 자기 위치·크기를 적어 둔다 — 다음에 같은 자리·크기로 열린다(Electron 에서는 main 이 하는 일)
  if (mockWindowIsPopup && typeof window.addEventListener === 'function') {
    const self = window;
    let popupWidgetId: string | null = null;
    try {
      const encoded = /^#widget-popup\/([^?]+)/.exec(self.location?.hash ?? '')?.[1];
      popupWidgetId = encoded ? decodeURIComponent(encoded) : null;
    } catch {
      popupWidgetId = null; // 주소가 깨졌으면 기억하지 않는다
    }
    if (popupWidgetId) {
      const widgetId = popupWidgetId;
      // 여는 쪽이 준 width/height 를 브라우저는 안쪽 크기로, Electron 은 창틀까지 포함한 크기로 읽는다. 그대로 두면
      // Electron 미리보기에서는 열 때마다 창틀만큼 줄어든다 — 기억한 안쪽 크기와 다르면 새 창이 스스로 맞춘다.
      try {
        const remembered = readMockPopupBounds(self.localStorage, widgetId);
        if (remembered && typeof self.resizeBy === 'function') {
          const dx = remembered.width - self.innerWidth;
          const dy = remembered.height - self.innerHeight;
          if (dx !== 0 || dy !== 0) self.resizeBy(dx, dy);
        }
      } catch {
        // 기억한 값이 깨졌거나 저장소를 읽을 수 없거나 크기를 못 맞춰도, 창은 열려 있다
      }
      const save = () => {
        try {
          writeMockPopupBounds(self.localStorage, widgetId, {
            left: self.screenX, top: self.screenY, width: self.innerWidth, height: self.innerHeight,
          });
        } catch {
          // 저장소를 쓸 수 없는 미리보기(사생활 보호 창 등)
        }
      };
      self.addEventListener('resize', save);
      self.addEventListener('pagehide', save);
    }
  }

  let previewLoginServerAvailable = true;
  const previewUpdater = createDevPreviewUpdater(appVersion);
  localStore[COMMENTS_FILE] ??= buildDevPreviewLocalCommentStore(MOCK_EPISODES);
  console.log('[DEV] 브라우저 mock electronAPI 설치됨');
  if (!previewGanttCalendarSubscribed) {
    previewGanttCalendarSubscribed = true;
    // Projection changes only invalidate the calendar. Never copy the Gantt authority
    // into the legacy calendar snapshot or publish optimistic renderer snapshots.
    subscribePreviewGantt(() => notifyMockCalendarChanged({ table: 'gantt_projects', action: 'UPDATE' }));
  }

  const mockAPI: ElectronAPI = {
    getDataPath: async () => '/dev/mock-data',
    shellOpenPath: async (targetPath: string) => (
      targetPath.includes('missing')
        ? { ok: false, error: 'not found' }
        : { ok: true }
    ),
    chooseFolderPath: async () => 'G:\\공유 드라이브\\JBBJ\\A_014',
    chooseFilePath: async () => 'G:\\공유 드라이브\\JBBJ\\A_014\\main.psd',
    pathCreateFolder: async (parentPath: string, folderName: string) => ({
      ok: true,
      path: `${parentPath.replace(/[\\/]+$/, '')}\\${folderName.replace(/[\\/:*?"<>|]/g, '').trim() || '새 캐릭터'}`,
      existed: false,
    }),
    pathDirname: async (targetPath: string) => {
      const normalized = targetPath.trim().replace(/[\\/]+$/, '');
      const index = Math.max(normalized.lastIndexOf('\\'), normalized.lastIndexOf('/'));
      return index > 0 ? normalized.slice(0, index) : '';
    },
    pathExists: async (targetPath: string) => !targetPath.includes('missing'),

    // v1.20.0: 사용자 폰트 — 개발 환경에선 stub (Electron dialog/fs 사용 불가)
    fontAdd: async () => {
      console.warn('[devMock] fontAdd: Electron 환경에서만 작동');
      return [];
    },
    fontAddByPath: async () => {
      console.warn('[devMock] fontAddByPath: Electron 환경에서만 작동');
      return [];
    },
    fontDelete: async () => ({ ok: true }),
    fontGetPathForFile: () => '',
    getPathForFile: (file: File) => (window as DevPreviewWindow).__bflowMockBackgroundAdd?.filePath?.(file) ?? '',

    usersRead: async () => ({
      users: getMockUsers().map(u => ({
        id: u.id, name: u.name, slackId: u.slackId,
        isInitialPassword: u.isInitialPassword,
        createdAt: u.createdAt, role: u.role,
      })),
    }),
    ...({ usersWrite: async () => true } as Partial<ElectronAPI>),
    createLocalUser: async (input) => {
      const user: PreviewUser = {
        id: createUuid(), ...input, password: '1234', isInitialPassword: true,
        createdAt: new Date().toISOString(), role: 'user',
      };
      getMockUsers().push(user);
      const { password: _password, ...publicUser } = user;
      return publicUser;
    },
    deleteLocalUser: async (userId) => {
      localStore.__users = getMockUsers().filter((user) => user.id !== userId);
    },

    readSettings: async (fileName: string) => localStore[fileName] ?? null,
    writeSettings: async (fileName: string, data: unknown) => { localStore[fileName] = data; return true; },

    onDataChanged: noop,
    onSheetChanged: noop,
    onRetryNotify: noop,
    onSavingBeforeQuit: noop,
    onBeforeQuitFlush: noop,
    ...previewUpdater,

    showNativeNotification: async (title: string, body: string, jump?: unknown) => {
      console.log(`[DEV 알림] ${title}: ${body}`, jump ?? '');
    },
    // 미리보기에는 Windows 알림이 없어 누를 수 없다.
    onNativeNotificationClick: noop,

    // v1.25.0~ 액팅 단계 토글 + 리테이크 알림 (mock — 로그만)
    supabaseUpdateScenePhase: async (sceneUuid, sceneState, workRound, feedbackRound) => {
      console.log('[DEV] supabaseUpdateScenePhase:', { sceneUuid, sceneState, workRound, feedbackRound });
      // 실제 완료 전이(이전 상태 ≠ done)일 때만 적립 — 이미 done 인 씬의 라운드 변경은 제외.
      // Map 이 비었으면 mock 씬의 현재 phase 로 시드해, 이미 done 인 씬의 첫 호출이 오적립되지 않게 한다.
      const previousState = previewScenePhaseByUuid.get(sceneUuid) ?? findMockSceneState(sceneUuid) ?? null;
      previewScenePhaseByUuid.set(sceneUuid, sceneState);
      if (sceneState === 'done' && previousState !== 'done') {
        maybeAwardPreviewActivity('scene-phase-done', sceneUuid);
      }
    },
    supabaseDispatchFeedbackNotification: async (payload) => {
      console.log('[DEV] supabaseDispatchFeedbackNotification:', payload);
    },
    supabaseDispatchRetakeAssigneeCompletionNotification: async (payload) => {
      console.log('[DEV] supabaseDispatchRetakeAssigneeCompletionNotification:', payload);
    },
    supabaseFetchMissedFeedbackNotifications: async (userId, since, limit, before) => {
      console.log('[DEV] supabaseFetchMissedFeedbackNotifications:', { userId, since, limit, before });
      return [];
    },
    supabaseMarkFeedbackNotificationRead: async (notificationId) => {
      console.log('[DEV] supabaseMarkFeedbackNotificationRead:', notificationId);
    },
    supabaseFetchMissedAssignmentNotifications: async (userId, since, limit, before) => {
      console.log('[DEV] supabaseFetchMissedAssignmentNotifications:', { userId, since, limit, before });
      return [];
    },
    supabaseMarkAssignmentNotificationRead: async (notificationId) => {
      console.log('[DEV] supabaseMarkAssignmentNotificationRead:', notificationId);
    },
    // v1.29.0 mocks
    supabaseFetchCommentReactionNotifications: async (args: {
      recipientId: string; since?: string; before?: string; limit?: number; ids?: string[];
    }) => {
      console.log('[DEV] supabaseFetchCommentReactionNotifications:', args);
      return { data: [] };
    },
    supabaseMarkCommentReactionRead: async (id) => {
      console.log('[DEV] supabaseMarkCommentReactionRead:', id);
    },
    supabaseMarkAllCommentReactionsRead: async (recipientId) => {
      console.log('[DEV] supabaseMarkAllCommentReactionsRead:', recipientId);
    },
    notifyFeedbackToast: async (payload) => {
      console.log('[DEV] notifyFeedbackToast:', payload);
    },
    onFeedbackJumpToScene: noop,
    widgetNavigateMain: async () => {},
    onWidgetNavigateMain: noop,
    widgetNavigateToDate: async () => {},
    onWidgetNavigateToDate: noop,
    // 새 창(캘린더 등) → 본 창 화면 이동. Electron 에서는 main 프로세스가 하나뿐인 본 창을 앞으로 가져와 전달한다.
    //   미리보기에서는 같은 주소의 창끼리 BroadcastChannel 로 신호를 주고받아 같은 흐름을 눈으로 확인할 수 있다.
    //   본 창 탭이 여러 개여도 **새 창을 연 그 탭만** 움직이도록, 부탁에 자기를 연 창의 id 를 싣는다(코덱스 지적).
    //   id 는 부탁하는 순간에 읽는다 — 본 창을 새로 고친 뒤에도 그 창이 받는다.
    //   주소를 직접 쳐서 연 새 창은 연 창을 모르므로(to: null) 열려 있는 본 창이 모두 받는다.
    widgetNavigateView: async (payload) => {
      getMockWidgetViewChannel()?.postMessage({
        kind: MOCK_WIDGET_VIEW_MESSAGE_KIND, from: mockPreviewWindowId, to: readMockOwnerWindowId(), payload,
      });
      try {
        (window.opener as Window | null)?.focus?.();
      } catch {
        // 본 창을 앞으로 못 가져와도 신호는 이미 갔다
      }
    },
    onWidgetNavigateView: (callback) => {
      const channel = getMockWidgetViewChannel();
      if (!channel) return () => {};
      const handler = (event: MessageEvent) => {
        const message = event.data as { kind?: unknown; to?: unknown; payload?: unknown } | null;
        if (!message || typeof message !== 'object' || message.kind !== MOCK_WIDGET_VIEW_MESSAGE_KIND) return;
        if (mockWindowIsPopup) return; // 화면 이동 부탁은 본 창만 받는다
        if (typeof message.to === 'string' && message.to !== mockPreviewWindowId) return; // 다른 탭이 연 새 창의 부탁
        callback(message.payload);
      };
      channel.addEventListener('message', handler);
      return () => channel.removeEventListener('message', handler);
    },

    imageSave: async () => '/dev/mock-image.png',
    imageDelete: async () => true,
    imageGetDir: async () => '/dev/images',
    clipboardReadImage: async () => null,
    clipboardReadImageFile: async () => null,
    workFolderClipboardImagePath: async () => (window as DevPreviewWindow).__bflowMockGuideClipboardPath ?? null,
    workFolderListDir: async (dir: string, kind: 'dirs' | 'files') => mockGuideListDir(dir, kind),
    // 미리보기에는 main 이 없어 브라우저 클립보드로 쓴다(창이 앞에 있을 때만 된다 — 앱과 다른 점).
    clipboardWriteImage: async (png: Uint8Array) => {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([png.slice()], { type: 'image/png' }) })]);
      return true;
    },

    sheetsConnect: async () => ({ ok: false, error: 'DEV mock' }),
    sheetsIsConnected: async () => false,
    sheetsUploadImage: async () => ({ ok: false, error: 'DEV mock' }),
    storageUploadImage: async () => ({ ok: true, url: 'mock://image' }),
    storageDeleteImage: async () => {},
    sheetsReadComments: async () => ({ ok: true, data: [] }),
    sheetsReadRevisions: async () => ({ ok: true, data: getMockRevisionRows() }),

    dataNotifyChange: async () => ({ ok: true }),
    sheetsNotifyChange: async () => ({ ok: true }),
    onSnapshotRelay: noop,
    sheetsRelaySnapshot: async () => ({ ok: true }),
    sheetsReadAllMetadata: async () => ({ ok: true, data: getMockMetadataRows() }),

    vacationConnect: async () => ({ ok: false, error: 'DEV mock' }),
    // 미리보기에는 휴가 시스템이 없으므로 신호도 오지 않는다 — 구독만 받고 해제 함수를 돌려준다.
    onVacationChanged: () => () => {},
    vacationIsConnected: async () => false,
    vacationReadStatus: async () => ({ ok: false, data: {} as never, error: 'DEV mock' }),
    vacationReadLog: async () => ({ ok: false, data: [], error: 'DEV mock' }),
    vacationReadAllEvents: async () => ({ ok: false, data: [], error: 'DEV mock' }),
    vacationRegister: async () => ({ ok: false, success: false, state: '', error: 'DEV mock' }),
    vacationCancel: async () => ({ ok: false, success: false, state: '', error: 'DEV mock' }),
    vacationGrantDahyu: async () => ({ ok: false, success: false, granted: [], failed: [], state: '' }),
    vacationReadAllNames: async () => ({ ok: false, data: [], error: 'DEV mock' }),
    vacationReadDahyuList: async () => ({ ok: false, data: [], error: 'DEV mock' }),
    vacationDeleteDahyu: async () => ({ ok: false, success: false, deleted: [], failed: [], state: '' }),

    whiteboardReadShared: async () => ({ ok: true, data: null }),
    whiteboardWriteShared: async () => ({ ok: true }),

    // ─── Supabase mock ───
    supabaseTestConnection: async () => ({ ok: true }),
    // v1.30.0: 컴포지팅 대시보드 시각 검증용 — MOCK_EPISODES 시드.
    // 운영(.exe)에는 영향 없음 (devElectronAPI 자체가 install skip).
    supabaseReadAll: async () => getMockEpisodes() as unknown as Record<string, unknown>[],
    supabaseUpdateEpisodeReelPath: async (episodeNumber, reelFilePath) => {
      const episodes = getMockEpisodes();
      const episode = episodes.find((item) => item.episodeNumber === episodeNumber);
      if (episode) {
        (episode as Episode & { reelFilePath?: string | null }).reelFilePath = reelFilePath;
        localStore.__mockEpisodes = episodes;
      }
    },
    supabaseAddEpisode: async () => {},
    supabaseSoftDeleteEpisode: async () => {},
    // 보관도 실제처럼 목록에서 빼 두었다가 보관함에서 한 편씩 꺼내 보게 한다(미리보기에서 보관함 확인용).
    supabaseArchiveEpisode: async (episodeNumber, archivedBy, archiveMemo) => {
      const episodes = getMockEpisodes();
      const index = episodes.findIndex((item) => item.episodeNumber === episodeNumber);
      if (index < 0) return;
      const [episode] = episodes.splice(index, 1);
      localStore.__mockEpisodes = episodes;
      const archived = getMockArchivedEpisodes();
      archived.push({ episode, archivedBy: archivedBy || '', archivedAt: new Date().toISOString().slice(0, 10), archiveMemo: archiveMemo || '' });
      localStore.__mockArchivedEpisodes = archived;
    },
    supabaseUnarchiveEpisode: async (episodeNumber) => {
      const archived = getMockArchivedEpisodes();
      const index = archived.findIndex((item) => item.episode.episodeNumber === episodeNumber);
      if (index < 0) return;
      const [{ episode }] = archived.splice(index, 1);
      localStore.__mockArchivedEpisodes = archived;
      const episodes = getMockEpisodes();
      episodes.push(episode);
      episodes.sort((a, b) => a.episodeNumber - b.episodeNumber);
      localStore.__mockEpisodes = episodes;
    },
    supabaseReadArchived: async () => getMockArchivedEpisodes().map((item) => ({
      episodeNumber: item.episode.episodeNumber,
      title: item.episode.title,
      partCount: item.episode.parts.length,
      archivedBy: item.archivedBy,
      archivedAt: item.archivedAt,
      archiveMemo: item.archiveMemo,
    })),
    supabaseReadArchivedEpisode: async (episodeNumber) => {
      const found = getMockArchivedEpisodes().find((item) => item.episode.episodeNumber === episodeNumber);
      return found ? JSON.parse(JSON.stringify(found.episode)) : null;
    },
    supabaseAddPart: async () => {},
    supabaseSoftDeletePart: async () => {},
    supabaseAddScene: async (sheetName, sceneId, assignee, memo) => addMockScene(sheetName, sceneId, assignee, memo),
    supabaseAddScenes: async (sheetName, scenes) => {
      scenes.forEach((scene) => addMockScene(sheetName, scene.sceneId, scene.assignee, scene.memo));
    },
    supabaseDeleteScene: async () => {},
    supabaseUpdateSceneStage: async (sceneUuid, stage, value) => {
      // 실제 BG 씬의 false→true 전이일 때만 단계 적립 — 없는 씬/ACT 씬/이미 true 인 단계는 제외(프로덕션과 동일).
      if (
        value === true
        && findMockSceneDepartment(sceneUuid) === 'bg'
        && findMockSceneStageValue(sceneUuid, stage) === false
      ) {
        maybeAwardPreviewActivity('scene-stage', sceneUuid, stage);
      }
    },
    supabaseReadSceneWorkLinks: async (sceneUuids?: string[]) => {
      const links = getMockSceneWorkLinks();
      if (!sceneUuids?.length) return links;
      return links.filter((link) => sceneUuids.includes(link.sceneUuid));
    },
    supabaseUpsertSceneWorkLink: async (input) => {
      const links = getMockSceneWorkLinks();
      const now = new Date().toISOString();
      const existing = links.find((link) =>
        link.sceneUuid === input.sceneUuid
        && link.department === input.department
        && link.linkKind === input.linkKind
      );
      if (existing) {
        existing.path = input.path.trim();
        existing.label = input.label ?? null;
        existing.sortOrder = input.sortOrder ?? 0;
        existing.updatedBy = input.userId ?? null;
        existing.updatedAt = now;
        localStore.__sceneWorkLinks = links;
        return existing;
      }
      const created: SceneWorkLink = {
        id: createUuid(),
        sceneUuid: input.sceneUuid,
        department: input.department,
        linkKind: input.linkKind,
        path: input.path.trim(),
        label: input.label ?? null,
        sortOrder: input.sortOrder ?? 0,
        createdBy: input.userId ?? null,
        createdAt: now,
        updatedBy: input.userId ?? null,
        updatedAt: now,
      };
      links.push(created);
      localStore.__sceneWorkLinks = links;
      return created;
    },
    supabaseDeleteSceneWorkLink: async (sceneUuid, department, linkKind) => {
      localStore.__sceneWorkLinks = getMockSceneWorkLinks().filter((link) =>
        !(link.sceneUuid === sceneUuid && link.department === department && link.linkKind === linkKind)
      );
    },
    supabaseBulkUpdateSceneStages: async (updates) => updates.map((u) => ({ sceneUuid: u.sceneUuid, success: true })),
    supabaseBulkDeleteScenes: async (sceneUuids) => sceneUuids.map((id) => ({ sceneUuid: id, success: true })),
    supabaseBulkUpdateSceneFields: async (updates) => updates.map((u) => ({ sceneUuid: u.sceneUuid, success: true })),
    supabaseUpdateSceneField: async () => {},
    supabaseReadUsers: async () => ({
      status: 'authoritative',
      users: getMockUsers().map(u => ({
        id: u.id, name: u.name, slackId: u.slackId,
        isInitialPassword: u.isInitialPassword,
        createdAt: u.createdAt, role: u.role,
        isCompositor: u.isCompositor ?? false,
        isActingSupervisor: u.isActingSupervisor ?? false,
      })),
    }),
    supabaseAddUser: async () => {},
    supabaseUpdateUser: async (userId, updates) => {
      // role / boolean 토글 등을 mock 사용자 목록에 반영 (preview 검증용).
      const user = getMockUsers().find((u) => u.id === userId);
      if (!user) return;
      if (updates.role !== undefined) user.role = updates.role as string;
      if (updates.isCompositor !== undefined) user.isCompositor = updates.isCompositor as boolean;
      if (updates.isActingSupervisor !== undefined) user.isActingSupervisor = updates.isActingSupervisor as boolean;
    },
    supabaseDeleteUser: async () => {},
    supabaseReadComments: async (partUuid) => getMockCommentRows().filter((comment) => comment.partId === partUuid && !comment.characterId),
    supabaseReadCommentsForCharacter: async (characterId) => getMockCommentRows().filter((comment) => comment.characterId === characterId),
    getCharacterCommentSummaries: async (characterIds) => {
      const ids = validateCharacterCommentIds(characterIds);
      const actor = requireMockCalendarUser();
      const epoch = previewCanonicalEpoch;
      const summaries = createCharacterCommentSummaries(ids);
      addCharacterCommentSummaryRows(summaries, getMockCommentRows(), actor.id);
      if (previewCanonicalUserId !== actor.id || previewCanonicalEpoch !== epoch) throw new Error('로그인이 변경됐어요. 다시 조회해주세요.');
      return summaries;
    },
    supabaseReadCommentReadStates: async (userId) => {
      const actor = requireMockCalendarUser();
      if (typeof userId !== 'string' || userId.trim() !== actor.id) throw new Error('현재 로그인한 사용자의 읽음 기록만 조회할 수 있어요.');
      return getMockCommentReadStates(actor.id);
    },
    supabaseUpsertCommentReadState: async (userId, sceneThreadKey, lastReadAt) => {
      const stateRows = getMockCommentReadStates(userId);
      const existing = stateRows.find((row) => row.sceneThreadKey === sceneThreadKey);
      const updatedAt = new Date().toISOString();
      if (existing) {
        existing.lastReadAt = lastReadAt;
        existing.updatedAt = updatedAt;
      } else {
        stateRows.push({ userId, sceneThreadKey, lastReadAt, updatedAt });
      }
      localStore.__commentReadStateRows = stateRows;
    },
    // v1.146.1(§8): 시드·다른 탭이 쓴 댓글 중 나를 부른 것 — 놓친 알림 모으기가 미리보기에서도 돈다.
    supabaseFetchMissedMentions: async (userId, userName, since, limit = 50) => {
      const rows = getMockCommentRows();
      const authorById = new Map(rows.map((row) => [row.id, row.userId]));
      return rows
        .filter((row) => !row.characterId && row.userId !== userId && row.createdAt > since)
        .map((row) => {
          const mentioned = Array.isArray(row.mentions) && row.mentions.includes(userName);
          const replyToMe = !mentioned && !row.revisionId && !!row.parentCommentId && authorById.get(row.parentCommentId) === userId;
          return { row, keep: mentioned || replyToMe, parentAuthorId: replyToMe ? userId : null };
        })
        .filter((item) => item.keep)
        .sort((a, b) => b.row.createdAt.localeCompare(a.row.createdAt) || b.row.id.localeCompare(a.row.id))
        .slice(0, limit)
        .map(({ row, parentAuthorId }) => ({
          id: row.id, partId: row.partId, sceneId: row.sceneId, sceneUuid: null,
          userId: row.userId, userName: row.userName, text: row.text, mentions: row.mentions,
          images: row.images ?? [], createdAt: row.createdAt, editedAt: row.editedAt,
          revisionId: row.revisionId ?? null, parentCommentId: row.parentCommentId ?? null,
          parentAuthorId,
        }));
    },
    supabaseAddComment: async (commentId, partUuid, sceneId, userId, userName, text, mentions, createdAt, images, revisionId, parentCommentId, characterId, costumeId) => {
      const comments = getMockCommentRows();
      // 라이브 DB 처럼 id 는 기본 키 — 같은 id 를 다시 넣으면 거절한다('다시 보내기'가 저장된 댓글을 알아보는 길).
      if (comments.some((comment) => comment.id === commentId)) {
        throw new Error('duplicate key value violates unique constraint "comments_pkey"');
      }
      comments.push({
        id: commentId,
        // 캐릭터 댓글이면 part/scene 비우고 character_id 채움 (라이브 DB 동작 미러).
        partId: characterId ? '' : partUuid,
        sceneId: characterId ? '' : sceneId,
        characterId: characterId ?? null,
        costumeId: costumeId ?? null,
        userId,
        userName,
        text,
        mentions,
        images,
        createdAt,
        editedAt: null,
        revisionId: revisionId ?? null,
        parentCommentId: parentCommentId ?? null,
      });
      localStore.__commentRows = comments;
      const added = comments[comments.length - 1];
      // 실서버 트리거처럼 받는 사람별 알림 줄(씬 댓글 B안 PR 6) — 다른 탭·이 창이 신호를 받아 '내 줄'을 다시 읽는다.
      void commentNotificationPreviewStore().fanoutAdd(
        mockRecipientWorld(), commentId, mockNotificationComment(added),
        revisionId ? getMockRevisionRows().find((revision) => revision.id === revisionId)?.revisionNo ?? null : null,
      ).catch((error) => console.warn('[preview] 댓글 알림 줄 만들기 실패:', error));
      emitMockCommentRealtime('INSERT', added);
      postMockCommentChannel({
        kind: 'comment',
        event: 'comment-added',
        row: added,
        payload: {
          sceneId: characterId ? `char:${characterId}` : sceneId, userName, userId, text, mentions: mentions ?? [],
          commentId, parentCommentId: parentCommentId ?? null, partId: characterId ? null : partUuid,
          parentAuthorId: parentCommentId ? comments.find((row) => row.id === parentCommentId)?.userId ?? null : null,
          revisionId: revisionId ?? null, images: images ?? [], createdAt, sceneUuid: null, characterId: characterId ?? null,
          ts: Date.now(),
        },
      });
      // 댓글(일반·리테이크·캐릭터 보드 전부) 적립(spec §, 프로덕션 main.ts 와 동일).
      maybeAwardPreviewActivity('comment', commentId);
    },
    supabaseEditComment: async (commentId, text, mentions, images) => {
      const comments = getMockCommentRows();
      const target = comments.find((comment) => comment.id === commentId);
      if (!target) return;
      const previousMentions = [...(target.mentions ?? [])];
      target.text = text;
      target.mentions = mentions;
      if (images !== undefined) target.images = images;
      target.editedAt = new Date().toISOString();
      localStore.__commentRows = comments;
      void commentNotificationPreviewStore().fanoutEdit(mockRecipientWorld(), commentId, previousMentions, mockNotificationComment(target))
        .catch((error) => console.warn('[preview] 수정 멘션 알림 줄 만들기 실패:', error));
      emitMockCommentRealtime('UPDATE', target);
      postMockCommentChannel({
        kind: 'comment',
        event: 'comment-updated',
        row: { ...target },
        payload: {
          commentId, partId: target.partId || null, sceneId: target.sceneId || null, characterId: target.characterId ?? null,
          text, mentions, ...(images !== undefined ? { images } : {}), editedAt: target.editedAt,
          addedMentions: mentions.filter((name) => !previousMentions.includes(name)),
          userId: target.userId, userName: target.userName, ts: Date.now(),
        },
      });
    },
    supabaseDeleteComment: async (commentId) => {
      const removed = getMockCommentRows().find((comment) => comment.id === commentId);
      const comments = getMockCommentRows()
        .filter((comment) => comment.id !== commentId)
        .map((comment) => comment.parentCommentId === commentId ? { ...comment, parentCommentId: null } : comment);
      localStore.__commentRows = comments;
      void commentNotificationPreviewStore().removeComment(commentId).catch(() => undefined);
      if (removed) {
        emitMockCommentRealtime('DELETE', removed);
        postMockCommentChannel({
          kind: 'comment',
          event: 'comment-deleted',
          payload: {
            commentId, partId: removed.partId || null, sceneId: removed.sceneId || null,
            characterId: removed.characterId ?? null, ts: Date.now(),
          },
        });
      }
    },
    // v1.26.0 mocks
    // v1.146.1(§8): 반응도 실제처럼 저장·조회한다(예전엔 아무것도 안 해서 미리보기에서 반응이 남지 않았다).
    supabaseAddCommentReaction: async (commentId, emoji, userId, userName) => {
      const rows = readMockReactions();
      if (rows.some((row) => row.commentId === commentId && row.emoji === emoji && row.userId === userId)) return;
      rows.push({ id: createUuid(), commentId, emoji, userId, userName, createdAt: new Date().toISOString() });
      writeMockReactions(rows);
      postMockCommentChannel({ kind: 'reaction', payload: { commentId, action: 'add', emoji, senderId: userId, ts: Date.now() } });
    },
    supabaseRemoveCommentReaction: async (commentId, emoji, userId) => {
      writeMockReactions(readMockReactions().filter((row) => !(row.commentId === commentId && row.emoji === emoji && row.userId === userId)));
      postMockCommentChannel({ kind: 'reaction', payload: { commentId, action: 'remove', emoji, senderId: userId, ts: Date.now() } });
    },
    supabaseGetCommentReactionsBulk: async (commentIds) => {
      const wanted = new Set(commentIds);
      const out: Record<string, MockCommentReaction[]> = {};
      for (const row of readMockReactions()) {
        if (!wanted.has(row.commentId)) continue;
        (out[row.commentId] ??= []).push(row);
      }
      return out;
    },
    supabaseListImageVersions: async () => [],
    supabaseAddImageVersion: async (params: {
      sceneId: string;
      imageType: 'storyboard' | 'guide';
      kind: 'replace' | 'annotate';
      url: string;
      baseVersionNo?: number;
      createdBy: string;
      description?: string | null;
    }) => ({
      id: 'mock-iv-' + Date.now(),
      sceneId: params.sceneId,
      imageType: params.imageType,
      versionNo: 1,
      url: params.url,
      kind: params.kind,
      baseVersionNo: params.baseVersionNo ?? null,
      createdBy: params.createdBy,
      createdByName: 'mock',
      createdAt: new Date().toISOString(),
      description: params.description ?? null,
    }),
    supabaseDeleteImageVersion: async () => {},
    supabaseReadPrivateEvents: async () => [],
    supabaseAddPrivateEvent: async () => ({ id: createUuid() }),
    supabaseUpdatePrivateEvent: async () => {},
    supabaseDeletePrivateEvent: async () => {},
    // ─── B flow 공유 캘린더 (프리뷰 in-memory) ───
    calendarFeedStatus: calendarId => previewCalendarFeeds.status(calendarId),
    calendarFeedManage: request => previewCalendarFeeds.manage(request),
    calendarList: async () => {
      const visibleIds = visibleMockCalendarIds();
      const user = requireMockCalendarUser();
      return mockCalendars
        .filter((calendar) => visibleIds.has(calendar.id))
        .map((calendar) => {
          const members = mockMembersOf(calendar.id);
          return {
            ...calendar,
            members: members.map(({ user_id, can_edit }) => ({ user_id, can_edit })),
            can_edit: canEditCalendarEvents(calendar, members, user.id),
            can_manage: canManageCalendar(calendar, mockPermissionUser(user)),
            is_admin_overview: !canViewCalendar(calendar, members.map((member) => member.user_id), user.id),
          };
        });
    },
    calendarCreate: async (input) => {
      const user = requireMockCalendarUser();
      if (!canCreateCalendar(mockPermissionUser(user), input.visibility)) {
        throw new Error('팀 전체 캘린더는 관리자만 만들 수 있습니다');
      }
      const now = new Date().toISOString();
      const created: MockCalendarRow = {
        id: createUuid(),
        name: input.name,
        color: input.color,
        visibility: input.visibility,
        owner_id: user.id,
        is_personal: false,
        created_at: now,
        updated_at: now,
      };
      const members = input.visibility === 'private'
        ? []
        : normalizeMockCalendarMembers(created, input.members ?? []);
      mockCalendars.push(created);
      commitMockCalendarVisibility(created.id, created.visibility);
      applyNormalizedMockCalendarMembers(created.id, members);
      publishMockCalendarChange({ table: 'calendars', action: 'INSERT', calendarId: created.id });
      return { ...created };
    },
    calendarUpdate: async (id, updates) => {
      const user = requireMockCalendarUser();
      const calendar = requireMockCalendar(id);
      if (!canManageCalendar(calendar, mockPermissionUser(user))) {
        throw new Error('이 캘린더를 수정할 권한이 없습니다');
      }
      if (
        !calendar.is_personal
        && updates.visibility === 'team'
        && !canCreateCalendar(mockPermissionUser(user), 'team')
      ) {
        throw new Error('팀 전체 캘린더는 관리자만 만들 수 있습니다');
      }
      if (updates.name !== undefined && (typeof updates.name !== 'string' || updates.name.trim() === '')) {
        throw new Error('캘린더 이름이 올바르지 않습니다');
      }
      if (updates.color !== undefined && (typeof updates.color !== 'string' || updates.color.trim() === '')) {
        throw new Error('캘린더 색상이 올바르지 않습니다');
      }

      const currentVisibility = sharedMockCalendarVisibility(calendar);
      const nextVisibility = calendar.is_personal
        ? currentVisibility
        : updates.visibility ?? currentVisibility;
      let nextMembers: MockCalendarMemberRow[] | undefined;
      if (updates.members !== undefined) {
        if (calendar.is_personal) throw new Error('개인 캘린더에는 멤버를 추가할 수 없습니다');
        const normalizedMembers = normalizeMockCalendarMembers(calendar, updates.members);
        if (nextVisibility === 'private' && normalizedMembers.length > 0) {
          throw new Error('비공개 캘린더에는 멤버를 추가할 수 없습니다');
        }
        nextMembers = normalizedMembers;
      } else if (!calendar.is_personal && updates.visibility === 'private') {
        nextMembers = [];
      }

      const changedFields: string[] = [];
      if (updates.name !== undefined && calendar.name !== updates.name) {
        calendar.name = updates.name;
        changedFields.push('name');
      }
      if (updates.color !== undefined && calendar.color !== updates.color) {
        calendar.color = updates.color;
        changedFields.push('color');
      }
      if (calendar.visibility !== nextVisibility) {
        calendar.visibility = nextVisibility;
        changedFields.push('visibility');
      }
      commitMockCalendarVisibility(calendar.id, calendar.visibility);
      calendar.updated_at = new Date().toISOString();
      if (nextMembers !== undefined) applyNormalizedMockCalendarMembers(calendar.id, nextMembers);
      publishMockCalendarChange({
        table: 'calendars',
        action: 'UPDATE',
        calendarId: calendar.id,
        changedFields,
        membersChanged: nextMembers !== undefined,
      });
    },
    calendarDelete: async (id) => {
      const { actor, options } = requireGanttPreviewSession();
      await unlinkDeletedCalendar(id, () => {
        // Recheck authority after entering the same lock used by Gantt writes.
        const calendar = requireMockCalendar(id);
        sharedMockCalendarVisibility(calendar);
        if (calendar.is_personal) throw new Error('개인 캘린더는 삭제할 수 없습니다');
        if (!canManageCalendar(calendar, mockPermissionUser(actor))) {
          throw new Error('이 캘린더를 삭제할 권한이 없습니다');
        }
        const deletedEventIds = mockCalendarEvents.filter((event) => event.calendar_id === id).map((event) => event.id);
        const index = mockCalendars.findIndex((item) => item.id === id);
        if (index >= 0) mockCalendars.splice(index, 1);
        commitMockCalendarVisibility(id, null);
        applyNormalizedMockCalendarMembers(id, []);
        for (let eventIndex = mockCalendarEvents.length - 1; eventIndex >= 0; eventIndex--) {
          if (mockCalendarEvents[eventIndex].calendar_id === id) mockCalendarEvents.splice(eventIndex, 1);
        }
        try {
          publishMockCalendarChange({ table: 'calendars', action: 'DELETE', calendarId: id, deletedEventIds });
        } catch (error) {
          // A failed broadcast cannot roll back only the already-committed Gantt half.
          console.warn('[DEV] 캘린더 삭제 알림을 보내지 못했습니다:', error);
        }
      }, options);
      await previewCalendarFeeds.invalidate(id);
    },
    calendarSetMembers: async (calendarId, members) => {
      const user = requireMockCalendarUser();
      const calendar = requireMockCalendar(calendarId);
      if (calendar.is_personal) throw new Error('개인 캘린더에는 멤버를 추가할 수 없습니다');
      if (!canManageCalendar(calendar, mockPermissionUser(user))) {
        throw new Error('이 캘린더의 멤버를 수정할 권한이 없습니다');
      }
      if (sharedMockCalendarVisibility(calendar) === 'private' && members.length > 0) {
        throw new Error('비공개 캘린더에는 멤버를 추가할 수 없습니다');
      }
      replaceMockCalendarMembers(calendar, members);
      publishMockCalendarChange({ table: 'calendar_members', action: 'UPDATE', calendarId });
    },
    calendarRemindersPoll: async (muted) => {
      const actor = requireMockCalendarUser();
      const visible = new Set(mockCalendars.filter(calendar => canViewCalendar(calendar, mockCalendarMembers.filter(member => member.calendar_id === calendar.id).map(member => member.user_id), actor.id)).map(calendar => calendar.id));
      const events = mockCalendarEvents.filter(row => visible.has(row.calendar_id)).map(row => ({...calendarPatchFromRow(row),...recurrenceFieldsFromRow(row),id:row.id,color:'#6C5CE7',type:'custom',createdBy:row.created_by ?? '',createdAt:row.created_at} as import('../types/calendar').CalendarEvent));
      const key = `bflow-preview-reminders:${actor.id}`;
      let ledger: Record<string,number> = {};
      try { ledger = JSON.parse(localStorage.getItem(key) ?? '{}'); } catch {}
      const claimed = claimCalendarReminders(dueCalendarReminders(events, Date.now(), muted),ledger,Date.now());
      localStorage.setItem(key,JSON.stringify(ledger));
      for (const reminder of claimed) window.dispatchEvent(new CustomEvent('bflow:calendar-reminder', { detail: reminder }));
      return claimed;
    },
    calendarRecurrenceList: async () => {
      const visible = visibleMockCalendarIds();
      const actor = requireMockCalendarUser();
      const options=ganttPreviewOptions(actor.id,previewCanonicalEpoch);
      const linked = await listGanttCalendarEvents(actor.id, options);
      options.assertCurrent?.();
      return [...mockCalendarEvents.filter(row => visible.has(row.calendar_id)), ...linked].map(row => structuredClone(row));
    },
    calendarRecurrenceExecute: async (request) => {
      const actor = requireMockCalendarUser();
      validateMockRecurrenceCommand(request);
      const normalizedPatch={...request.patch};
      if('tag_ids' in normalizedPatch || 'tag_id' in normalizedPatch){const tags=normalizeCalendarTagIds(normalizedPatch.tag_ids,normalizedPatch.tag_id).map(id=>normalizeMockCalendarEventTagId(id)!);normalizedPatch.tag_ids=tags;normalizedPatch.tag_id=tags[0]??null;}
      if (request.action === 'create') {
        const input={memo:'',all_day:true,tag_ids:[],...normalizedPatch};validateMockRecurrenceCandidate(input);
        const created = createMockCalendarEvent(input as MockCalendarEventCreateInput, actor.id);
        created.recurrence_revision = 0;
        publishMockCalendarChange({table:'calendar_events',action:'INSERT',eventId:created.id});
        return {event: structuredClone(created), split_event: null, deleted: false};
      }
      const row = mockCalendarEvents.find(row => row.id === request.eventId);
      if (!row) throw new Error('일정을 찾을 수 없습니다.');
      requireMockCalendarEventWrite(row.calendar_id, actor.id);
      if(request.scope!=='all'&&!row.recurrence_rule)throw new Error('반복 일정 원본이 아닙니다.');
      if (request.patch.expected_calendar_id !== row.calendar_id || (row.recurrence_revision ?? 0) !== request.expectedRevision) throw new Error('다른 변경이 있습니다. 새로고침 후 다시 시도해 주세요.');
      if (request.patch.calendar_id) requireMockCalendarEventWrite(request.patch.calendar_id, actor.id);
      const master = { ...calendarPatchFromRow(row), ...recurrenceFieldsFromRow(row), id:row.id, color:'#6C5CE7',type:'custom',createdBy:row.created_by ?? '',createdAt:row.created_at } as import('../types/calendar').CalendarEvent;
      const changed = mutateRecurringMaster(master,request.action,request.scope,request.occurrenceDate,calendarPatchFromRow(normalizedPatch),createUuid());
      const rows = changed.map(event => ({...row,...calendarPatchToRow(event),id:event.id,recurrence_revision:event.recurrenceRevision ?? 0,
        recurrence_exceptions:event.recurrenceExceptions?.map(ex=>({occurrence_date:ex.occurrenceDate,cancelled:ex.cancelled,patch:calendarPatchToRow(ex.patch ?? {})})),updated_at:new Date().toISOString() } as CalendarRecurrenceRow));
      for(const candidate of rows){validateMockRecurrenceCandidate(candidate);for(const exception of candidate.recurrence_exceptions??[]){if(exception.cancelled)continue;const duration=(Date.parse(candidate.end_date)-Date.parse(candidate.start_date))/86400000;validateMockRecurrenceCandidate({...candidate,start_date:exception.occurrence_date,end_date:new Date(Date.parse(exception.occurrence_date+'T00:00:00Z')+duration*86400000).toISOString().slice(0,10),...exception.patch,recurrence_rule:null});}}
      mockCalendarEvents.splice(mockCalendarEvents.indexOf(row),1,...rows);
      publishMockCalendarChange({table:'calendar_events',action:request.action === 'delete' ? 'DELETE':'UPDATE',eventId:row.id});
      return { event: rows.find(event=>event.id===row.id) ?? null,split_event:rows.find(event=>event.id!==row.id) ?? null,deleted:rows.length===0 };
    },
    calendarEventsList: async (params) => {
      const visibleIds = visibleMockCalendarIds();
      const actorId = previewCanonicalUserId;
      const epoch = previewCanonicalEpoch;
      const options = actorId ? ganttPreviewOptions(actorId, epoch) : null;
      const linked = actorId && options ? await listGanttCalendarEvents(actorId, options) : [];
      options?.assertCurrent?.();
      return [...mockCalendarEvents, ...linked]
        .filter((event) => visibleIds.has(event.calendar_id))
        .filter((event) => !params?.from || event.end_date >= params.from)
        .filter((event) => !params?.to || event.start_date <= params.to)
        .map((event) => ({ ...event }));
    },
    calendarEventCreate: async (input) => {
      const actor = requireMockCalendarUser();
      const created = createMockCalendarEvent(input, actor.id);
      persistMockCalendarEventNotifications({
        actor,
        action: 'create',
        calendar: requireMockCalendar(created.calendar_id),
        event: created,
        previous: null,
      });
      publishMockCalendarChange({ table: 'calendar_events', action: 'INSERT', eventId: created.id });
      return { ...created };
    },
    calendarPrivacyReplacementCreate: async (request) => {
      const actor = requireMockCalendarUser();
      if (request.source.storage === 'bflow' && request.source.event_id.startsWith('gantt:')) throw new Error('간트 일정의 공유 캘린더는 간트 상세에서 변경해 주세요.');
      let target: MockPrivacyReplacementTarget;
      if (request.storage === 'bflow') {
        const created = createMockCalendarEvent(request.event, actor.id);
        const calendar = requireMockCalendar(created.calendar_id);
        target = {
          storage: 'bflow',
          actualId: created.id,
          calendarId: created.calendar_id,
          notification: {
            actor: { ...actor },
            calendar: { ...calendar },
            event: { ...created },
          },
        };
      } else if (request.storage === 'legacy-private') {
        target = { storage: 'legacy-private', actualId: createUuid() };
      } else {
        throw new Error('Google Calendar 연결 후 공개 일정으로 전환할 수 있습니다.');
      }
      const entry: MockPrivacyReplacementEntry = {
        origin: { userId: actor.id, epoch: previewCanonicalEpoch },
        source: { ...request.source } as CalendarPrivacyMigrationSourceDeleteInput,
        target,
        state: 'created',
        terminalDisposition: null,
        retiring: false,
      };
      mockPrivacyReplacementEntries.add(entry);
      if (target.storage === 'bflow') {
        publishMockCalendarChange({
          table: 'calendar_events',
          action: 'INSERT',
          eventId: target.actualId,
        });
      }
      return {
        storage: target.storage,
        actual_id: target.actualId,
        calendar_id: 'calendarId' in target ? target.calendarId : undefined,
        settle: async (disposition) => {
          settleMockPrivacyReplacement(entry, disposition);
        },
        deleteSource: async () => deleteMockPrivacyReplacementSource(entry),
      };
    },
    calendarEventUpdate: async (id, updates) => {
      const actor = requireMockCalendarUser();
      if (id.startsWith('gantt:')) {
        const options = ganttPreviewOptions(actor.id, previewCanonicalEpoch);
        const row = await patchGanttCalendarEvent(actor.id, id, updates, options);
        options.assertCurrent?.();
        return row;
      }
      const event = mockCalendarEvents.find((candidate) => candidate.id === id);
      if (!event) throw new Error('일정을 찾을 수 없습니다');
      const previous = { ...event };
      const sourceCalendar = requireMockCalendarEventWrite(event.calendar_id, actor.id);
      let targetCalendar = sourceCalendar;
      if (updates.calendar_id !== undefined && updates.calendar_id !== event.calendar_id) {
        targetCalendar = requireMockCalendarEventWrite(updates.calendar_id, actor.id);
      }
      const tagIds = updates.tag_ids === undefined && updates.tag_id === undefined ? undefined
        : normalizeCalendarTagIds(updates.tag_ids, updates.tag_id).map((id) => normalizeMockCalendarEventTagId(id)!);
      const normalizedUpdates = tagIds === undefined ? updates
        : { ...updates, tag_ids: tagIds, tag_id: tagIds[0] ?? null };
      const immutableFields = {
        id: event.id,
        created_by: event.created_by,
        created_at: event.created_at,
      };
      const changedFields = Object.keys(normalizedUpdates)
        .filter((field) => !IMMUTABLE_MOCK_CALENDAR_EVENT_FIELDS.has(field));
      Object.assign(event, normalizedUpdates, immutableFields, { updated_at: new Date().toISOString() });
      if (previous.calendar_id !== event.calendar_id) {
        persistMockCalendarEventNotifications({
          actor,
          action: 'delete',
          calendar: sourceCalendar,
          event: null,
          previous,
        });
        persistMockCalendarEventNotifications({
          actor,
          action: 'create',
          calendar: targetCalendar,
          event,
          previous: null,
        });
      } else {
        persistMockCalendarEventNotifications({
          actor,
          action: 'update',
          calendar: sourceCalendar,
          event,
          previous,
        });
      }
      publishMockCalendarChange({
        table: 'calendar_events',
        action: 'UPDATE',
        eventId: event.id,
        changedFields,
      });
      return { ...event };
    },
    calendarEventDelete: async (id) => {
      if (id.startsWith('gantt:')) {
        const { actor, options } = requireGanttPreviewSession();
        await deleteGanttCalendarEvent(actor.id, id, options);
        options.assertCurrent?.();
        return;
      }
      const index = mockCalendarEvents.findIndex((event) => event.id === id);
      if (index < 0) return;
      const actor = requireMockCalendarUser();
      const previous = { ...mockCalendarEvents[index] };
      const calendar = requireMockCalendarEventWrite(previous.calendar_id, actor.id);
      mockCalendarEvents.splice(index, 1);
      persistMockCalendarEventNotifications({
        actor,
        action: 'delete',
        calendar,
        event: null,
        previous,
      });
      publishMockCalendarChange({ table: 'calendar_events', action: 'DELETE', eventId: previous.id });
    },
    calendarTagsList: async () => {
      requireMockCalendarUser();
      synchronizeMockCalendarTagsWithAuthority();
      return mockCalendarTags.map((tag) => ({ ...tag }));
    },
    calendarTagsSave: async (tags) => {
      const user = requireMockCalendarUser();
      if (user.role !== 'admin') throw new Error('태그는 관리자만 수정할 수 있습니다');
      if (tags.some((tag) => (
        typeof tag.name !== 'string'
        || tag.name.trim() === ''
        || typeof tag.color !== 'string'
        || tag.color.trim() === ''
        || !Number.isInteger(tag.sort_order)
        || (
          tag.id !== undefined
          && (typeof tag.id !== 'string' || !CALENDAR_TAG_UUID_PATTERN.test(tag.id))
        )
      ))) {
        throw new Error(
          'Each calendar tag requires name, color, and sort_order; id must be a UUID when provided',
        );
      }

      const submittedIds = new Set<string>();
      for (const tag of tags) {
        if (tag.id === undefined) continue;
        if (submittedIds.has(tag.id)) throw new Error('Duplicate calendar tag id');
        submittedIds.add(tag.id);
      }

      const submittedNames = new Set<string>();
      for (const tag of tags) {
        if (submittedNames.has(tag.name)) throw new Error('Duplicate calendar tag name');
        submittedNames.add(tag.name);
      }

      // 실제 RPC는 calendar_tags table lock 뒤 현재 DB 목록으로 ID를 검증한다.
      // 같은 브라우저 탭은 localStorage를 공용 정본으로 삼아 늦은 stale 목록도 똑같이 거절한다.
      synchronizeMockCalendarTagsWithAuthority();
      const currentIds = new Set(mockCalendarTags.map((tag) => tag.id));
      if (tags.some((tag) => tag.id !== undefined && !currentIds.has(tag.id))) {
        throw new Error('Unknown calendar tag id');
      }

      const saved = tags.map((tag) => ({
        id: tag.id ?? createUuid(),
        name: tag.name,
        color: tag.color,
        sort_order: tag.sort_order,
      }));
      writeMockCalendarTagAuthority(saved);
      replaceMockCalendarTags(saved);
      publishMockCalendarChange({ table: 'calendar_tags', action: 'UPDATE' });
      return saved.map((tag) => ({ ...tag }));
    },
    calendarNotificationsCatchup: async (input) => {
      const user = requireMockCalendarUser();
      return listMockCalendarNotifications(user.id, input);
    },
    calendarNotificationsMarkRead: async (ids) => {
      const user = requireMockCalendarUser();
      const requestedIds = new Set(ids.filter((id): id is string => typeof id === 'string'));
      if (requestedIds.size === 0) return;
      const readAt = new Date().toISOString();
      const notificationIds: string[] = [];
      for (const row of mockCalendarNotifications) {
        if (row.recipient_id !== user.id || row.read_at !== null || !requestedIds.has(row.id)) continue;
        row.read_at = readAt;
        notificationIds.push(row.id);
      }
      if (notificationIds.length > 0) {
        publishMockCalendarChange({
          table: 'calendar_notifications',
          action: 'UPDATE',
          notificationIds,
        });
      }
    },
    supabaseReadRevisions: async () => {
      requireMockCalendarUser();
      return getMockRevisionRows();
    },
    supabaseReadRevisionById: async (revisionId: string) => {
      requireMockCalendarUser();
      if (typeof revisionId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(revisionId)) throw new Error('리테이크 ID가 올바르지 않아요.');
      return getMockRevisionRows().find((revision) => revision.id === revisionId) ?? null;
    },
    remindRetake: async (revisionId) => ({ ...await previewRetakeNotifications.remind(revisionId), simulated: true }),
    supabaseAddRevision: async (
      id: string,
      _partUuid: string,
      sceneKey: string,
      revisionNo: number,
      status: string,
      priority: string,
      description: string,
      frameNo: string,
      imageUrl: string,
      department: string,
      lookupDepartment: string,
      requesterId: string,
      requesterName: string,
      assignee: string,
      createdAt: string,
      notifyUserIdsJson?: string,
      assigneeIdsJson?: string,
      setId?: string,
    ) => {
      const notificationActor = await previewRetakeNotifications.captureActor();
      const revisions = getMockRevisionRows();
      const mockAssigneeIds = parseJsonStringArray(assigneeIdsJson);
      revisions.push({
        id,
        sceneKey,
        revisionNo,
        status: status || 'open',
        priority: priority || 'normal',
        description,
        frameNo,
        imageUrl,
        department: department || lookupDepartment,
        requesterId,
        requesterName,
        assignee,
        resolvedBy: '',
        resolvedNote: '',
        createdAt,
        updatedAt: createdAt,
        resolvedAt: '',
        notifyUserIds: parseJsonStringArray(notifyUserIdsJson),
        assigneeIds: mockAssigneeIds,
        assigneeStates: Object.fromEntries(mockAssigneeIds.map((aid) => [aid, { state: 'pending' }])),
        setId: setId ?? null,
        finalResolvedBy: '',
        finalResolvedAt: '',
      });
      localStore.__revisionRows = revisions;
      window.dispatchEvent(new CustomEvent('bflow:revisions-invalidated'));

      const activity = createMockRevisionActivityRow({
        id,
        sceneKey,
        revisionNo,
        description,
        department: department || lookupDepartment,
        requesterId,
        requesterName,
        createdAt,
      });
      getMockActivityRows().unshift(activity);
      emitMockActivityRealtime(activity);
      previewRetakeNotifications.startAssignmentDelivery(id, notificationActor);
    },
    supabaseUpdateRevision: async (id: string, updates: Record<string, string>) => {
      const reassignmentNotification = typeof updates.assigneeIds === 'string'
        ? await previewRetakeNotifications.captureReassignment(id, updates.assigneeIds)
        : null;
      const revisions = getMockRevisionRows();
      const target = revisions.find((revision) => revision.id === id);
      if (!target) return { affected: false };
      const previousStatus = target.status;
      // 프로덕션 main.ts 와 동일: __op 는 활동기록 분기 전용 신호라 행에 저장하지 않는다.
      const { __op: _op, ...rest } = updates;
      void _op;
      // JSONB 필드는 JSON 문자열로 들어오므로 파싱해 객체/배열로 저장(재로드 시 타입가드 폴백 소실 방지).
      const normalized: Record<string, unknown> = { ...rest };
      if (typeof rest.assigneeIds === 'string') {
        try { normalized.assigneeIds = JSON.parse(rest.assigneeIds); } catch { normalized.assigneeIds = []; }
      }
      if (typeof rest.assigneeStates === 'string') {
        try { normalized.assigneeStates = JSON.parse(rest.assigneeStates); } catch { normalized.assigneeStates = {}; }
      }
      Object.assign(target, {
        ...normalized,
        updatedAt: rest.updatedAt ?? rest.updated_at ?? new Date().toISOString(),
      });
      localStore.__revisionRows = revisions;
      window.dispatchEvent(new CustomEvent('bflow:revisions-invalidated'));

      // 리테이크 담당 완료 전이에서만 적립(프로덕션 main.ts 의 statusActionType 우선순위와 동일 조건).
      if (
        updates.__op !== 'revert_final'
        && !updates.finalResolvedAt
        && updates.__op !== 'reassign'
        && updates.status === 'assignee_done'
      ) {
        maybeAwardPreviewActivity('retake-done', id);
      }

      if (updates.status && updates.status !== previousStatus) {
        const actionType = updates.status === 'resolved'
          ? 'revision_resolve'
          : updates.status === 'in_progress'
            ? 'revision_in_progress'
            : null;
        if (actionType) {
          const activity = createMockRevisionStatusActivityRow({
            revision: target,
            actionType,
            userId: '1',
            userName: updates.resolvedBy || '배한솔',
            createdAt: target.resolvedAt || target.updatedAt || new Date().toISOString(),
            resolvedNote: updates.resolvedNote,
          });
          getMockActivityRows().unshift(activity);
          emitMockActivityRealtime(activity);
        }
      }
      if (reassignmentNotification) {
        previewRetakeNotifications.startReassignmentDelivery(id, reassignmentNotification);
      }
      return { affected: true };
    },
    supabaseDeleteRevision: async (id: string) => {
      localStore.__revisionRows = getMockRevisionRows().filter((revision) => revision.id !== id);
      window.dispatchEvent(new CustomEvent('bflow:revisions-invalidated'));
    },
    supabaseReadRevisionSets: async () => {
      requireMockCalendarUser();
      return [...getMockRevisionSets()].sort((a, b) => {
        const time = Date.parse(a.createdAt) - Date.parse(b.createdAt);
        return (Number.isFinite(time) && time !== 0) ? time : a.id.localeCompare(b.id);
      });
    },
    supabaseAddRevisionSet: async (input) => {
      const now = new Date().toISOString();
      const set = {
        id: `mock-set-${Date.now()}`,
        title: input.title,
        episodeNumber: input.episodeNumber ?? null,
        department: input.department ?? null,
        aggregatorId: input.aggregatorId ?? null,
        status: 'open' as const,
        createdBy: input.createdBy,
        createdAt: now,
        updatedAt: now,
      };
      localStore.__revisionSets = [...getMockRevisionSets(), set];
      window.dispatchEvent(new CustomEvent('bflow:revision-sets-invalidated'));
      return set;
    },
    supabaseUpdateRevisionSet: async (id, fields) => {
      const sets = getMockRevisionSets();
      let updated = sets.find((s) => s.id === id);
      localStore.__revisionSets = sets.map((s) => {
        if (s.id !== id) return s;
        updated = { ...s, ...fields, updatedAt: new Date().toISOString() };
        return updated;
      });
      if (!updated) throw new Error(`mock revision set not found: ${id}`);
      window.dispatchEvent(new CustomEvent('bflow:revision-sets-invalidated'));
      return updated;
    },
    supabaseDeleteRevisionSet: async (id) => {
      localStore.__revisionSets = getMockRevisionSets().filter((s) => s.id !== id);
      // 실 DB FK ON DELETE SET NULL 패리티(코덱스 P2) — 삭제된 세트를 가리키던 mock 리비전의 setId 를 해제.
      //   안 하면 preview 에서 유령 세트 소속·stale setId 동작이 남는다(UI 안내도 '항목 소속만 해제').
      const revisions = getMockRevisionRows();
      let touched = false;
      for (const rev of revisions) {
        if (rev.setId === id) { rev.setId = null; touched = true; }
      }
      if (touched) {
        localStore.__revisionRows = revisions;
        window.dispatchEvent(new CustomEvent('bflow:revisions-invalidated'));
      }
      window.dispatchEvent(new CustomEvent('bflow:revision-sets-invalidated'));
    },
    supabaseReadAllMetadata: async () => getMockMetadataRows(),
    supabaseReadMetadata: async (type, key) =>
      getMockMetadataRows().find((row) => row.type === type && row.key === key) ?? null,
    supabaseWriteMetadata: async (type, key, value) => upsertMockMetadata(type, key, value),
    supabaseGetActivity: async () => [],
    supabaseGetRealtimeStatus: async () => 'CONNECTING',
    onSupabaseRealtime: (callback) => previewCalendarNotificationRealtime.subscribe(callback),
    onSupabasePresence: noop,
    getPresenceSnapshot: async () => ({}),
    onSupabaseStatus: noop,
    onSupabaseBroadcast: (callback) => {
      supabaseBroadcastListeners.add(callback);
      return () => supabaseBroadcastListeners.delete(callback);
    },

    // ─── Playground market mock (same user-scoped localStorage adapter) ───
    marketRead: async () => toMarketRemoteState(await getPreviewMarketGateway().read()),
    marketExecute: async (command) => toMarketRemoteState(
      await getPreviewMarketGateway().execute(command),
    ),
    marketCreateAdminEvent: async (input) => toMarketRemoteState(
      await getPreviewMarketGateway().createAdminEvent(input),
    ),
    marketDeleteAdminEvent: async (eventId) => toMarketRemoteState(
      await getPreviewMarketGateway().deleteAdminEvent(eventId),
    ),

    // ─── Playground arcade mock (same user-scoped localStorage adapter) ───
    arcadeRead: async () => getPreviewArcadeGateway().read(),
    arcadeExecute: async (command) => getPreviewArcadeGateway().execute(command),
    onArcadeWalletUpdated: noop,
    onPlaygroundNativeBack: noop,

    // ─── Personal Todos / Task Views mock ───
    ensureCanonicalSession: async () => {
      if (!previewCanonicalUserId) previewCanonicalUserId = readRememberedPreviewUser();
      maybeGrantPreviewDailyLogin();
      return { ok: true, payload: previewCanonicalPayload() };
    },
    loginCanonicalSession: async (input) => {
      if (!previewLoginServerAvailable) {
        // 새 사용자 조회·인증 전에 실패하며 현재 세션과 기억된 로그인은 변경하지 않는다.
        return {
          ok: false,
          payload: previewCanonicalPayload(false),
          error: '[프리뷰 모의 오류] 로그인 서버에 연결하지 못했습니다. 연결을 복구한 뒤 다시 로그인해 주세요. 운영 앱에서는 인터넷 연결과 왼쪽 아래 업데이트 내역을 확인해 주세요.',
        };
      }
      const user = getMockUsers().find((candidate) => candidate.name === input.name);
      if (!user || user.password !== input.password) {
        return { ok: false, payload: previewCanonicalPayload(), error: '이름 또는 비밀번호가 일치하지 않습니다.' };
      }
      if (previewCanonicalUserId !== user.id) {
        if (previewCanonicalUserId) {
          transitionMockPrivacyReplacementOrigin({
            userId: previewCanonicalUserId,
            epoch: previewCanonicalEpoch,
          });
        }
        previewCanonicalEpoch++;
      }
      previewCanonicalUserId = user.id;
      writeRememberedPreviewUser(input.rememberMe === false ? null : user.id);
      maybeGrantPreviewDailyLogin();
      postMockSessionState(); // 열려 있는 새 창이 이 로그인을 따라온다
      return { ok: true, payload: previewCanonicalPayload() };
    },
    restoreCanonicalSession: async () => {
      if (!previewCanonicalUserId && readRememberedPreviewUser()) {
        previewCanonicalUserId = readRememberedPreviewUser();
        previewCanonicalEpoch++;
      }
      maybeGrantPreviewDailyLogin();
      // 본 창을 새로 고치면 이 mock 이 처음부터 다시 돈다 — 이 창이 열어 둔 새 창이 지금 상태를 따라오게 알린다.
      // ('로그인 유지' 없이 로그인했었다면 본 창은 로그아웃 상태로 뜬다. 열려 있던 새 창에 개인 일정이 남으면 안 된다.)
      if (!mockWindowIsPopup) postMockSessionState(true);
      return { ok: true, payload: previewCanonicalPayload() };
    },
    logoutCanonicalSession: async () => {
      if (previewCanonicalUserId) {
        transitionMockPrivacyReplacementOrigin({
          userId: previewCanonicalUserId,
          epoch: previewCanonicalEpoch,
        });
        previewCanonicalEpoch++;
      }
      previewCanonicalUserId = null;
      writeRememberedPreviewUser(null);
      postMockSessionState(); // 열려 있는 새 창도 내용을 내린다
      return { ok: true, payload: previewCanonicalPayload() };
    },
    refreshCanonicalUser: async () => ({ ok: true, payload: previewCanonicalPayload() }),
    changeOwnPassword: async (input) => {
      const user = getMockUsers().find((candidate) => candidate.id === previewCanonicalUserId);
      if (!user) return { ok: false, error: '로그인이 필요합니다.' };
      if (user.password !== input.currentPassword) return { ok: false, error: '현재 비밀번호가 일치하지 않습니다.' };
      user.password = input.newPassword;
      user.isInitialPassword = false;
      return { ok: true };
    },
    readPersonalTodos: async () => {
      const store = getPreviewTodoStore();
      return store ? { ok: true as const, data: store.readTodos().map((todo, sortOrder) => ({ ...todo, userId: store.userId, startDate: todo.startDate ?? null, endDate: todo.endDate ?? null, addToCalendar: todo.addToCalendar ?? false, sortOrder, updatedAt: todo.createdAt })) } : previewNoSession([]);
    },
    ganttRead: async () => {
      const { gateway, options } = requireGanttPreviewSession();
      const result = await gateway.read(); options.assertCurrent?.(); return result;
    },
    backgroundRead: async () => {
      const { gateway, assertCurrent } = requireBackgroundPreviewSession();
      const result = await gateway.read(); assertCurrent(); return result;
    },
    backgroundExecute: async (request) => {
      const { gateway, assertCurrent } = requireBackgroundPreviewSession();
      const result = await gateway.execute(request); assertCurrent(); return result;
    },
    onBackgroundChanged: (callback) => subscribeBackgroundPreview(callback),
    backgroundUploadImage: async (base64Data) => {
      const { actor, assertCurrent } = requireBackgroundPreviewSession();
      if (!previewCanEditBackground(actor)) throw new Error('배경 이미지를 올릴 권한이 없습니다. 관리자에게 배경 편집자로 지정해 달라고 요청해 주세요.');
      if (typeof base64Data !== 'string' || base64Data.length > 2_000_000 || !/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(base64Data)) return {ok:false,error:'2MB 이하의 PNG, JPEG, WebP 미리보기를 선택해 주세요.'};
      const url = await shrinkPreviewImage(base64Data); assertCurrent(); return {ok:true,url};
    },
    backgroundReadImageFile: async (filePath) => {
      const { actor, assertCurrent } = requireBackgroundPreviewSession();
      if (!previewCanEditBackground(actor)) throw new Error('배경 이미지 파일을 연결할 권한이 없습니다. 관리자에게 배경 편집자로 지정해 달라고 요청해 주세요.');
      const samplePath = 'G:\\공유 드라이브\\JBBJ\\배경\\교실\\교실_낮.png';
      if (typeof filePath !== 'string' || filePath.trim() !== samplePath) {
        throw new Error(`브라우저 프리뷰에서는 PC 파일 경로를 직접 읽을 수 없습니다. 이미지 파일을 선택하거나 예제 경로를 사용해 주세요: ${samplePath}`);
      }
      const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 400;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('예제 이미지 미리보기를 만들 수 없습니다.');
      context.fillStyle = '#e9e4d8'; context.fillRect(0, 0, 640, 400);
      context.fillStyle = '#c0b397'; context.fillRect(0, 270, 640, 130);
      context.fillStyle = '#385e58'; context.fillRect(170, 60, 300, 130);
      context.fillStyle = '#b7d9e9'; context.fillRect(30, 50, 100, 180); context.fillRect(510, 50, 100, 180);
      for (const y of [260, 330]) for (const x of [145, 285, 425]) {
        context.fillStyle = '#a58160'; context.fillRect(x, y, 90, 38);
        context.fillStyle = '#676b6b'; context.fillRect(x + 8, y + 38, 5, 24); context.fillRect(x + 77, y + 38, 5, 24);
      }
      context.fillStyle = '#f3f1e6'; context.font = '18px sans-serif'; context.fillText('프리뷰 예제 · 교실 낮', 226, 133);
      const dataUrl = canvas.toDataURL('image/png');
      assertCurrent(); return { dataUrl, filePath: samplePath };
    },
    backgroundEditorsList: async () => {
      const { actor, assertCurrent } = requireBackgroundPreviewSession();
      if (actor.role !== 'admin') throw new Error('배경 편집자 명단은 관리자만 볼 수 있습니다.');
      const list = readPreviewBackgroundEditors(); assertCurrent(); return list;
    },
    backgroundEditorsSet: async (userId, editor) => {
      const { actor, assertCurrent } = requireBackgroundPreviewSession();
      if (actor.role !== 'admin') throw new Error('배경 편집자는 관리자만 정할 수 있습니다.');
      if (typeof userId !== 'string' || typeof editor !== 'boolean' || !getMockUsers().some(user => user.id === userId)) throw new Error('배경 편집자로 정할 사용자를 찾을 수 없습니다.');
      const next = new Set(readPreviewBackgroundEditors());
      if (editor) next.add(userId); else next.delete(userId);
      window.localStorage.setItem(PREVIEW_BACKGROUND_EDITORS_KEY, JSON.stringify([...next].sort()));
      // As the server's signal: every open background screen reads again and shows its right as it is now.
      notifyBackgroundPreview(); assertCurrent();
      return readPreviewBackgroundEditors();
    },
    backgroundReadClipboardFile: async () => { requireBackgroundPreviewSession(); const filePath = (window as DevPreviewWindow).__bflowMockBackgroundAdd?.clipboardFile; return filePath ? { filePath } : null; },
    backgroundKeptList: async () => { const { actor, assertCurrent } = requireBackgroundPreviewSession(); const entries = keptEntriesOf(readPreviewKept(actor.id)); assertCurrent(); return entries; },
    backgroundKeptPut: async (mapId, entry) => { const { actor, assertCurrent } = requireBackgroundPreviewSession(); assertCurrent(); writePreviewKept(actor.id, mapId, entry); },
    // 사무실 배치: 메인의 계정별 파일을 계정별 localStorage 값 하나로 흉내 낸다(officePreviewStore.ts).
    officeLayoutGet: async () => { const { actor, assertCurrent } = requireOfficePreviewSession(); const saved = readPreviewOfficeLayout(window.localStorage, actor.id); assertCurrent(); return saved; },
    officeLayoutPut: async (saved, as) => { const { actor, assertCurrent } = requireOfficePreviewSession(as); assertCurrent(); writePreviewOfficeLayout(window.localStorage, actor.id, saved); stampPreviewOfficeSavedAt(window.localStorage, actor.id, new Date()); },
    // 내 캐릭터 그림과 직접 그린 그림: 같은 방식으로 값 하나 더.
    officeArtGet: async () => { const { actor, assertCurrent } = requireOfficePreviewSession(); const saved = readPreviewOfficeArt(window.localStorage, actor.id); assertCurrent(); return saved; },
    officeArtPut: async (saved, as) => { const { actor, assertCurrent } = requireOfficePreviewSession(as); assertCurrent(); writePreviewOfficeArt(window.localStorage, actor.id, saved); },
    officeActsAll: async (as) => { const { actor, assertCurrent } = requireOfficePreviewSession(as); assertCurrent(); return readPreviewOfficeActs(window.localStorage, actor.id); },
    officeActsPut: async (piece, text, as) => { const { actor, assertCurrent } = requireOfficePreviewSession(as); assertCurrent(); writePreviewOfficeActs(window.localStorage, actor.id, piece, text); },
    // 사무실 벽의 화이트보드: 공유 폴더의 번호별 파일을 번호마다 localStorage 값 하나로, 보관함은 이 탭의 기억에만 둔다(새로 고치면 비워진다).
    officeBoardRead: async (board) => { requireOfficePreviewSession(); return readPreviewOfficeBoard(window.localStorage, board); },
    officeBoardWrite: async (board, data) => { const { assertCurrent } = requireOfficePreviewSession(); assertCurrent(); writePreviewOfficeBoard(window.localStorage, board, data); },
    officeBoardSnapshotSave: async (board, png) => { const { assertCurrent } = requireOfficePreviewSession(); assertCurrent(); return savePreviewOfficeSnapshot(board, png, new Date()); },
    officeBoardSnapshotList: async () => { requireOfficePreviewSession(); return listPreviewOfficeSnapshots(); },
    officeBoardSnapshotRead: async (name) => { requireOfficePreviewSession(); return readPreviewOfficeSnapshot(name); },
    // 사무실 공지 게시판: 누구인지는 미리보기의 로그인 계정이 정한다(메인처럼). 기다리는 사이 계정이 바뀌었으면 답을 버린다.
    officeNotesList: async () => { const { assertCurrent } = requireOfficePreviewSession(); const rows = await officeNotesPreviewStore().list(); assertCurrent(); return rows; },
    officeNotesAdd: async (id, draft, x, y) => { const { actor, assertCurrent } = requireOfficePreviewSession(); const row = await officeNotesPreviewStore().add(actor, id, draft, x, y); assertCurrent(); return row; },
    officeNotesUpdate: async (id, expectedVersion, draft) => { const { actor, assertCurrent } = requireOfficePreviewSession(); const row = await officeNotesPreviewStore().update(actor, id, expectedVersion, draft); assertCurrent(); return row; },
    officeNotesMove: async (id, x, y) => { const { actor, assertCurrent } = requireOfficePreviewSession(); const row = await officeNotesPreviewStore().move(actor, id, x, y); assertCurrent(); return row; },
    officeNotesSetPinned: async (id, pinned) => { const { actor, assertCurrent } = requireOfficePreviewSession(); const row = await officeNotesPreviewStore().setPinned(actor, id, pinned); assertCurrent(); return row; },
    officeNotesResize: async (id, size) => { const { actor, assertCurrent } = requireOfficePreviewSession(); const row = await officeNotesPreviewStore().resize(actor, id, size); assertCurrent(); return row; },
    officeNotesDelete: async (id) => { const { actor, assertCurrent } = requireOfficePreviewSession(); const result = await officeNotesPreviewStore().remove(actor, id); assertCurrent(); return result; },
    onOfficeNotesChanged: (callback) => { try { return officeNotesPreviewStore().subscribe(callback); } catch { return () => undefined; } },
    // 사무실 '같이 있기': officeAccess* · officeScene* · officeMeSave · officeChat* · officeSyncFile* · officeLayoutKeep · officeArtKeep · officeLayoutSavedAt · officeLive*.
    ...officeTogether.api,
    backgroundPickImages: async () => { const hook = (window as DevPreviewWindow).__bflowMockBackgroundAdd; return hook?.pick ? hook.pick() : /\bElectron\//.test(navigator.userAgent) ? [] : undefined; },
    ganttExecute: async (request) => {
      const { gateway, options } = requireGanttPreviewSession();
      const result = await gateway.execute(request); options.assertCurrent?.(); return result;
    },
    onGanttChanged: (callback) => subscribePreviewGantt(() => callback()),
    // ─── 팀 할 일 (mock, 피드백 58) — 서버 래퍼와 같은 규칙·문구. 호출자는 로그인 사용자. ───
    threadTodoList: async (threadKey) => {
      requireMockCalendarUser();
      return threadTodoPreviewStore().list(threadKey);
    },
    threadTodoAdd: async (threadKey, text) => threadTodoPreviewStore().add(requireMockCalendarUser(), threadKey, text),
    threadTodoSetDone: async (id, done) => threadTodoPreviewStore().setDone(requireMockCalendarUser(), id, done),
    threadTodoDelete: async (id) => threadTodoPreviewStore().remove(requireMockCalendarUser(), id),
    onThreadTodosChanged: (callback) => threadTodoPreviewStore().subscribe(callback),
    // 씬 댓글 서버 알림(씬 댓글 B안 PR 6) — 실서버 래퍼처럼 로그인한 사람의 줄만.
    commentNotificationsList: async (cursor, limit) => {
      const user = requireMockCalendarUser();
      const existing = new Set(getMockCommentRows().map((row) => row.id));
      // BAE경 기록 코멘트(9단계) 줄도 — 실서버 래퍼처럼 댓글이 아직 있고 내가 그 스레드를 읽을 수 있을 때만.
      return commentNotificationPreviewStore().list(user.id, cursor, limit, (commentId) => existing.has(commentId)
        || baePreviewCommentReadable(window.localStorage, getMockUsers().map((u) => ({ id: u.id, name: u.name, role: u.role ?? 'user' })), commentId, user.id));
    },
    commentNotificationsMarkRead: async (target) => commentNotificationPreviewStore().markRead(requireMockCalendarUser().id, target),
    onCommentNotificationsChanged: (callback) => commentNotificationPreviewStore().subscribe(callback),
    // 미리보기 새 창 — Electron main 과 같은 #widget-popup/{widgetId} 해시로 같은 앱을 브라우저 창에 연다(코덱스 4차).
    //   팝업 창도 main.tsx 가 mock 을 설치하고 저장된 로그인 세션을 복원한다. 창을 못 열면(차단) ok:false.
    widgetOpenPopup: async (widgetId, title, extra) => {
      let hash = `#widget-popup/${encodeURIComponent(widgetId)}`;
      if (extra && Object.keys(extra).length > 0) hash += `?${new URLSearchParams(extra).toString()}`;
      if (typeof window === 'undefined' || typeof window.open !== 'function' || !window.location) {
        console.info('[preview] widgetOpenPopup', widgetId, title, 'no window');
        return { ok: false };
      }
      // 전에 열었던 창이면 그때의 위치·크기로, 처음이면 기본 크기로 연다(Electron main 의 savedPos ?? WIDGET_POPUP_DEFAULTS).
      // 화면형 새 창의 기본 크기는 main 과 같다.
      // 사무실 새 창은 하나 — 이미 열려 있으면 다시 불러오지 않고 앞으로만(Electron main 과 같다).
      const officeAlready = widgetId === 'office' ? mockOfficeWindowAlive() : null;
      if (officeAlready) {
        officeAlready.focus();
        return { ok: true };
      }
      let saved: MockPopupBounds | null = null;
      try {
        saved = readMockPopupBounds(window.localStorage, widgetId);
      } catch {
        saved = null; // 기억한 값이 깨졌거나 저장소를 읽을 수 없는 미리보기 — 기억한 것이 없는 것으로 친다
      }
      const size = saved ? `width=${saved.width},height=${saved.height},left=${saved.left},top=${saved.top}`
        : widgetId === 'character-board' ? 'width=1160,height=780'
        : widgetId === 'schedule' ? 'width=1280,height=820'
        : widgetId === 'office' ? 'width=1280,height=800'
        : 'width=480,height=600';
      const url = `${window.location.origin}${window.location.pathname}${window.location.search}${hash}`;
      const opened = window.open(url, `bflow-widget-${widgetId}`, `popup,${size}`);
      console.info('[preview] widgetOpenPopup', widgetId, title, opened ? 'opened' : 'blocked');
      if (opened && widgetId === 'office') watchMockOfficeWindow(opened);
      return { ok: Boolean(opened) };
    },
    // 새 창 닫기 — 본 창이 사무실 새 창을 닫거나('여기서 보기'), 새 창이 자기를 닫는다.
    widgetClosePopup: async (widgetId) => {
      const office = widgetId === 'office' ? mockOfficeWindowAlive() : null;
      if (office) { office.close(); return; }
      const own = /^#widget-popup\/([^?]+)/.exec(window.location?.hash ?? '')?.[1];
      if (own && decodeURIComponent(own) === widgetId) window.close();
    },
    officeWindowOpen: async () => mockOfficeWindowAlive() !== null,
    onOfficeWindowChanged: (callback) => {
      mockOfficeWindowListeners.add(callback);
      return () => { mockOfficeWindowListeners.delete(callback); };
    },
    readPersonalTodoLabels: async () => {
      const store = getPreviewTodoStore();
      return store ? { ok: true as const, data: store.readLabels().map((label) => ({ ...label, updatedAt: label.createdAt })) } : previewNoSession([]);
    },
    createPersonalTodo: async (input) => {
      const store = getPreviewTodoStore();
      return store ? { ok: true as const, data: store.createTodo(input) } : previewNoSession([]);
    },
    patchPersonalTodo: async (todoId, patch) => {
      const store = getPreviewTodoStore();
      try { return store ? { ok: true as const, data: store.patchTodo(todoId, patch) } : previewNoSession(null); }
      catch { return { ok: false as const, kind: 'rejected' as const, code: 'NOT_FOUND', message: 'not found', retryable: false as const }; }
    },
    applyCalendarToTodoPatch: async (todoId, patch) => {
      const store = getPreviewTodoStore();
      try { return store ? { ok: true as const, data: store.applyCalendarToTodoPatch(todoId, patch) } : previewNoSession(null); }
      catch { return { ok: false as const, kind: 'rejected' as const, code: 'NOT_FOUND', message: 'not found', retryable: false as const }; }
    },
    mutatePersonalTodoOrder: async (mutation, orderedIds) => {
      const store = getPreviewTodoStore();
      try { return store ? { ok: true as const, data: store.mutateOrder(mutation, orderedIds) } : previewNoSession([]); }
      catch { return { ok: false as const, kind: 'rejected' as const, code: 'NOT_FOUND', message: 'not found', retryable: false as const }; }
    },
    deletePersonalTodo: async (todoId) => {
      const store = getPreviewTodoStore();
      return store ? { ok: true as const, data: store.deleteTodo(todoId) } : previewNoSession([]);
    },
    createOrReusePersonalTodoLabelAndAttach: async (input) => {
      const store = getPreviewTodoStore();
      try { return store ? { ok: true as const, data: store.createOrReuseLabelAndAttach(input) } : previewNoSession(null); }
      catch { return { ok: false as const, kind: 'rejected' as const, code: 'NOT_FOUND', message: 'not found', retryable: false as const }; }
    },
    updatePersonalTodoLabel: async (labelId, patch) => {
      const store = getPreviewTodoStore();
      try { return store ? { ok: true as const, data: store.updateLabel(labelId, patch) } : previewNoSession(null); }
      catch { return { ok: false as const, kind: 'rejected' as const, code: 'NOT_FOUND', message: 'not found', retryable: false as const }; }
    },
    readLegacyTaskViews: async () => ({ ok: true, data: null }),
    upsertLegacyTaskViews: async () => ({ ok: true, data: undefined }),
    retryPersonalTodoCalendar: async () => ({ ok: true as const, data: undefined }),
    onPersonalTodoCommit: (callback) => {
      previewTodoCommitListeners.add(callback);
      return () => previewTodoCommitListeners.delete(callback);
    },

    // ─── Memos mock ───
    supabaseReadMemo: async () => null,
    supabaseUpsertMemo: async () => {},
    supabaseReadAllMemos: async () => [],

    // ─── 슬랙 웹훅 (콘솔 로그) ───
    sendSlackWebhook: async (payload: Record<string, string>) => {
      console.log('[DEV 슬랙 웹훅] 페이로드:', JSON.stringify(payload, null, 2));
      return { ok: true };
    },
    sendRiggingWebhook: async (payload: Record<string, string>) => {
      console.log('[DEV 리깅 공지 웹훅] 페이로드:', JSON.stringify(payload, null, 2));
      return { ok: true };
    },
    onDeepLink: noop,

    // ─── Google Calendar mock ───
    gcalIsAuthenticated: async () => false,
    gcalStartAuth: async () => {},
    gcalSaveCredentials: async () => {},
    gcalHasCredentials: async () => false,
    gcalSaveLocalSettings: async () => {},
    gcalSignOut: async () => {},
    gcalListCalendars: async () => [],
    gcalFullSync: async () => [],
    gcalIncrementalSync: async () => ({ updated: [], deleted: [], isFullSync: false }),
    gcalInsertEvent: async () => `mock_${createUuid()}`,
    gcalUpdateEvent: async () => {},
    gcalDeleteEvent: async () => {},
    gcalEnsureWatch: async () => {},

    // 설정/세션 변경 브로드캐스트 (mock은 no-op)
    preferencesBroadcastChange: async () => ({ ok: true }),
    onPreferencesChanged: noop,
    // 창 사이 로그인 상태 — 위 '새 창이 본 창의 로그인 상태를 따라가게 한다' 참고
    sessionBroadcastChange: async () => {
      postMockSessionState();
      return { ok: true };
    },
    sessionRequestCurrent: async () => {
      requestMockSessionState();
      return { ok: true };
    },
    onSessionChanged: (callback) => {
      mockSessionListeners.add(callback);
      return () => { mockSessionListeners.delete(callback); };
    },
    themeBroadcastChange: async () => ({ ok: true }),
    onThemeChanged: noop,
    calendarBroadcastChange: async () => {
      // calendarService가 같은 renderer의 window event를 이미 즉시 갱신한다.
      // 여기까지는 낙관적 변경/rollback도 지나가므로, 성공한 mock 저장소만 정본 snapshot을 공유한다.
      return { ok: true };
    },
    onCalendarChanged: (callback) => {
      getMockCalendarChangeChannel();
      mockCalendarChangeListeners.add(callback);
      return () => mockCalendarChangeListeners.delete(callback);
    },

    // ─── 외부 캘린더(ICS) 구독 mock ───
    icsList: async () => mockIcsSubscriptions.map((row) => ({ ...row })),
    icsAdd: async (input: IcsSubscriptionAddInput) => {
      const normalized = normalizeMockIcsUrl(input?.url);
      if (!normalized) {
        throw new Error('캘린더 주소는 http 또는 https로 시작해야 합니다');
      }
      const created: IcsSubscription = {
        id: createUuid(),
        name: input.name?.trim() || normalized,
        url: normalized,
        color: input.color || '#8B8DA3',
        enabled: true,
        lastFetchedAt: new Date().toISOString(),
        lastError: null,
      };
      mockIcsSubscriptions.push(created);
      notifyMockIcsChanged(created.id);
      return { ...created };
    },
    icsUpdate: async (id: string, patch: IcsSubscriptionUpdateInput) => {
      const target = mockIcsSubscriptions.find((row) => row.id === id);
      if (!target) return null;
      if (typeof patch?.name === 'string' && patch.name.trim() !== '') target.name = patch.name.trim();
      if (typeof patch?.color === 'string' && patch.color.trim() !== '') target.color = patch.color;
      if (typeof patch?.enabled === 'boolean') target.enabled = patch.enabled;
      notifyMockIcsChanged(target.id);
      return { ...target };
    },
    icsRemove: async (id: string) => {
      const index = mockIcsSubscriptions.findIndex((row) => row.id === id);
      if (index >= 0) mockIcsSubscriptions.splice(index, 1);
      notifyMockIcsChanged(id);
    },
    icsRefresh: async (id: string | null) => {
      for (const row of mockIcsSubscriptions) {
        if (!row.enabled || (id !== null && row.id !== id)) continue;
        row.lastFetchedAt = new Date().toISOString();
        row.lastError = null;
      }
      notifyMockIcsChanged(id);
    },
    icsEvents: async (): Promise<IcsSubscriptionEvents[]> => mockIcsSubscriptions
      .filter((row) => row.enabled)
      .map((row) => ({
        subId: row.id,
        // seed 구독만 예시 일정을 갖는다. 프리뷰에서 추가한 주소는 받아 올 곳이 없다.
        events: row.id === 'mock-ics-subscription' ? mockIcsEvents.map((event) => ({ ...event })) : [],
        truncated: false,
      })),
    onIcsChanged: (callback) => {
      mockIcsChangeListeners.add(callback);
      return () => mockIcsChangeListeners.delete(callback);
    },

    // ─── 휴가 pending 상태 + 브로드캐스트 (mock은 no-op) ───
    vacationPendingLoad: async () => [],
    vacationPendingSave: async () => ({ ok: true }),
    vacationBroadcastRegistered: async () => ({ ok: true }),
    vacationBroadcastFailed: async () => ({ ok: true }),
    vacationBroadcastPendingChanged: async () => ({ ok: true }),
    onVacationRegistered: noop,
    onVacationFailed: noop,
    onVacationPendingChanged: noop,

    // ─── 활동 기록 (mock 은 빈 결과) ─────────────
    activityList: async (opts) => filterMockActivities(opts),
    activityStats: async () => [],
    activityStatsV2: async () => [],
    activityInsights: async () => ({
      monthDowGrid: [],
      userBreakdown: [],
      userBreakdownTotal: 0,
      stageBreakdown: { lo: 0, done: 0, review: 0, png: 0 },
      topScenes: [],
      weeklyCompleted: [],
      sceneFlow: {},
      episodeProgress: [],
    }),
    activityBackfill: async () => [],
    activityStorageInfo: async () => ({ count: 0, sizeMB: 0 }),
    onActivityRealtimeInsert: (callback) => {
      activityRealtimeCallbacks.add(callback);
      return () => activityRealtimeCallbacks.delete(callback);
    },

    // v1.30.0: 컴포지팅 단계 상태 — preview 모드에서 시각 검증용으로 in-memory 시드 + 변경 추적.
    supabaseLoadCompositingStates: async (episodeNumber: number) => {
      const compStore: MockCompositingRow[] = (localStore.__compositingStates as MockCompositingRow[] | undefined)
        ?? (localStore.__compositingStates = [...MOCK_COMPOSITING_STATES]) as MockCompositingRow[];
      return compStore.filter((r) => r.episode_number === episodeNumber);
    },
    supabaseSetCompositingState: async (input) => {
      const compStore: MockCompositingRow[] = (localStore.__compositingStates as MockCompositingRow[] | undefined)
        ?? (localStore.__compositingStates = [...MOCK_COMPOSITING_STATES]) as MockCompositingRow[];
      const idx = compStore.findIndex(
        (r) => r.episode_number === input.episodeNumber && r.scene_id === input.sceneId,
      );
      const row: MockCompositingRow = {
        id: idx >= 0 ? compStore[idx].id : createUuid(),
        episode_number: input.episodeNumber,
        scene_id: input.sceneId,
        part_id: input.partId,
        status: input.status,
        error_kind: input.errorKind ?? null,
        error_note: input.errorNote ?? null,
        progress_percent: input.progressPercent ?? 0,
        updated_at: new Date().toISOString(),
        updated_by: input.updatedBy,
      };
      if (idx >= 0) compStore[idx] = row;
      else compStore.push(row);
      return row;
    },
    onCompositingStatesRealtime: noop,

    // ─── 캐릭터 현황판 탭·그룹 (mock, 피드백 41) ───
    supabaseLoadCharacterBoardTabs: async () => {
      const store = (localStore.__characterTabs as Record<string, unknown>[] | undefined)
        ?? (localStore.__characterTabs = [] as Record<string, unknown>[]);
      return store as unknown[];
    },
    supabaseAddCharacterBoardTab: async (input: { name: string; sortOrder: number; createdBy?: string | null }) => {
      const store = (localStore.__characterTabs as Record<string, unknown>[] | undefined)
        ?? (localStore.__characterTabs = [] as Record<string, unknown>[]);
      const now = new Date().toISOString();
      const row = {
        id: createUuid(), name: input.name, sort_order: input.sortOrder, groups: [],
        created_by: input.createdBy ?? null, created_at: now, updated_at: now,
      };
      store.push(row);
      return row;
    },
    supabaseUpdateCharacterBoardTab: async (id: string, updates: Record<string, unknown>) => {
      const store = (localStore.__characterTabs as Record<string, unknown>[] | undefined) ?? [];
      const row = store.find((r) => r.id === id) ?? null;
      if (row) Object.assign(row, updates, { updated_at: new Date().toISOString() });
      return row;
    },
    supabaseDeleteCharacterBoardTab: async (id: string) => {
      const store = (localStore.__characterTabs as Record<string, unknown>[] | undefined) ?? [];
      const idx = store.findIndex((r) => r.id === id);
      if (idx >= 0) store.splice(idx, 1);
      return { ok: true };
    },

    // ─── 캐릭터 현황판 (mock) ───
    supabaseLoadCharacters: async () => {
      seedMockCharacterData();
      return localStore.__characters as unknown[];
    },
    supabaseLoadCharacterCostumes: async () => {
      seedMockCharacterData();
      return localStore.__costumes as unknown[];
    },
    supabaseLoadEpisodeCharacterMap: async () => {
      seedMockCharacterData();
      return localStore.__charEpMap as unknown[];
    },
    supabaseAddCharacter: async (input) => {
      const store = (localStore.__characters as Record<string, unknown>[] | undefined)
        ?? (localStore.__characters = [] as Record<string, unknown>[]);
      const now = new Date().toISOString();
      const row = {
        id: createUuid(), name: input.name, status: 'active', memo: input.memo ?? null,
        work_folder_path: null,
        sort_order: store.length, created_at: now, updated_at: now, created_by: input.createdBy ?? null,
      };
      store.push(row);
      return row;
    },
    supabaseUpdateCharacter: async (id, updates) => {
      const store = (localStore.__characters as Record<string, unknown>[] | undefined) ?? [];
      const row = store.find((r) => r.id === id);
      if (row) {
        // 운영 DB 트리거(set_characters_updated_at)와 같게 — 카드 순서만 바뀌면 수정 시각을 그대로 둔다('최근 수정순' 정렬).
        const patch = updates as Record<string, unknown>;
        const sortOnly = patch.sort_order !== undefined && patch.sort_order !== row.sort_order
          && Object.entries(patch).every(([key, value]) => key === 'sort_order' || key === 'updated_at' || row[key] === value);
        Object.assign(row, updates, { updated_at: sortOnly ? row.updated_at : new Date().toISOString() });
      }
      return row ?? { id };
    },
    supabaseDeleteCharacter: async (id) => {
      const removedCostumeIds = new Set(
        ((localStore.__costumes as Record<string, unknown>[] | undefined) ?? [])
          .filter((r) => r.character_id === id).map((r) => r.id),
      );
      localStore.__characters = ((localStore.__characters as Record<string, unknown>[] | undefined) ?? [])
        .filter((r) => r.id !== id);
      localStore.__costumes = ((localStore.__costumes as Record<string, unknown>[] | undefined) ?? [])
        .filter((r) => r.character_id !== id);
      localStore.__costumeImages = ((localStore.__costumeImages as Record<string, unknown>[] | undefined) ?? [])
        .filter((r) => !removedCostumeIds.has(r.costume_id));
    },
    supabaseAddCostume: async (input) => {
      const store = (localStore.__costumes as Record<string, unknown>[] | undefined)
        ?? (localStore.__costumes = [] as Record<string, unknown>[]);
      const now = new Date().toISOString();
      const row = {
        id: createUuid(), character_id: input.characterId, name: input.name, version_no: 1,
        design_stage: 'waiting', rigging_stage: 'waiting', featured_image_url: null,
        work_file_path: null,
        image_background: 'transparent',
        image_fit: { scale: 1, scaleX: 1, scaleY: 1, x: 0, y: 0, lockAspect: true },
        structure_tags: [], asset_tags: [], design_assignee: null, rigging_assignee: null, assignee: null, memo: null,
        sort_order: store.filter((r) => r.character_id === input.characterId).length,
        created_at: now, updated_at: now, created_by: input.createdBy ?? null,
      };
      store.push(row);
      return row;
    },
    supabaseUpdateCostume: async (id, updates) => {
      const store = (localStore.__costumes as Record<string, unknown>[] | undefined) ?? [];
      const row = store.find((r) => r.id === id);
      if (row) Object.assign(row, updates, { updated_at: new Date().toISOString() });
      return row ?? { id };
    },
    supabaseDeleteCostume: async (id) => {
      localStore.__costumes = ((localStore.__costumes as Record<string, unknown>[] | undefined) ?? [])
        .filter((r) => r.id !== id);
      localStore.__costumeImages = ((localStore.__costumeImages as Record<string, unknown>[] | undefined) ?? [])
        .filter((r) => r.costume_id !== id);
    },
    supabaseLinkCharacterEpisode: async (episodeNumber, characterId) => {
      seedMockCharacterData();
      const store = localStore.__charEpMap as Record<string, unknown>[];
      // UPSERT 패리티 — 이미 있으면 중복 추가하지 않음.
      const existing = store.find((r) => r.episode_number === episodeNumber && r.character_id === characterId);
      if (existing) return existing;
      const row = {
        id: createUuid(), episode_id: `mock-ep-${episodeNumber}`, character_id: characterId,
        episode_number: episodeNumber, memo: null, costume_id: null, costume_ids: [], created_at: new Date().toISOString(),
      };
      store.push(row);
      return row;
    },
    supabaseUnlinkCharacterEpisode: async (episodeNumber, characterId) => {
      seedMockCharacterData();
      localStore.__charEpMap = (localStore.__charEpMap as Record<string, unknown>[])
        .filter((r) => !(r.episode_number === episodeNumber && r.character_id === characterId));
    },
    supabaseUpdateEpisodeCharacterMap: async (episodeNumber, characterId, updates) => {
      seedMockCharacterData();
      const store = localStore.__charEpMap as Record<string, unknown>[];
      const row = store.find((r) => r.episode_number === episodeNumber && r.character_id === characterId);
      if (!row) return;
      if (updates.memo !== undefined) row.memo = updates.memo;
      if (updates.costumeIds !== undefined) {
        row.costume_ids = updates.costumeIds;
        row.costume_id = updates.costumeIds[0] ?? null;
      }
    },
    // 프리뷰에서 업로드/붙여넣기 이미지가 실제로 렌더되도록 로드 가능한 경로를 돌려준다 (피드백 31b·33 검증용).
    storageUploadCharacterImage: async (_characterId: string, _costumeId: string, _base64Data: string, originalDataUrl?: string | null) => ({ ok: true, url: MOCK_CHARACTER_IMAGE_URL, originalSaved: !!originalDataUrl }),
    // ─── 복장 다중 이미지 (mock) ───
    supabaseLoadCostumeImages: async () => {
      seedMockCharacterData();
      return localStore.__costumeImages as unknown[];
    },
    supabaseAddCostumeImage: async (input) => {
      const store = (localStore.__costumeImages as Record<string, unknown>[] | undefined)
        ?? (localStore.__costumeImages = [] as Record<string, unknown>[]);
      const now = new Date().toISOString();
      const siblings = store.filter((r) => r.costume_id === input.costumeId);
      const row = {
        id: createUuid(), costume_id: input.costumeId, url: input.url,
        role: input.role ?? 'design', label: null,
        image_background: input.imageBackground ?? 'transparent',
        image_fit: input.imageFit ?? { scale: 1, scaleX: 1, scaleY: 1, x: 0, y: 0, lockAspect: true },
        natural_width: input.naturalWidth ?? null,
        natural_height: input.naturalHeight ?? null,
        is_primary: input.isPrimary ?? false,
        sort_order: input.sortOrder ?? siblings.length,
        created_at: now, updated_at: now, created_by: input.createdBy ?? null,
      };
      store.push(row);
      mockSyncCostumeFeatured(input.costumeId);
      return row;
    },
    supabaseUpdateCostumeImage: async (id, updates) => {
      const store = (localStore.__costumeImages as Record<string, unknown>[] | undefined) ?? [];
      const row = store.find((r) => r.id === id);
      if (row) {
        Object.assign(row, updates, { updated_at: new Date().toISOString() });
        mockSyncCostumeFeatured(row.costume_id as string);
      }
      return row ?? { id };
    },
    supabaseDeleteCostumeImage: async (id) => {
      const all = (localStore.__costumeImages as Record<string, unknown>[] | undefined) ?? [];
      const removed = all.find((r) => r.id === id);
      localStore.__costumeImages = all.filter((r) => r.id !== id);
      if (removed) mockSyncCostumeFeatured(removed.costume_id as string);
    },
    supabaseSetPrimaryCostumeImage: async (costumeId, imageId) => {
      const store = (localStore.__costumeImages as Record<string, unknown>[] | undefined) ?? [];
      for (const r of store) {
        if (r.costume_id === costumeId) r.is_primary = r.id === imageId;
      }
      mockSyncCostumeFeatured(costumeId);
    },
    onCharacterBoardRealtime: noop,
  };

  (window as Window & typeof globalThis).electronAPI = mockAPI;
  const previewWindow = window as DevPreviewWindow;
  // 브라우저에서 명시적으로 서버 장애/복구를 확인하는 훅. 운영 API와 저장 데이터에는 영향 없음.
  previewWindow.__bflowMockSetLoginServerAvailable = (available) => {
    previewLoginServerAvailable = available;
  };
  previewWindow.__bflowMockCalendarNotify = (overrides = {}) => {
    const template = mockCalendarNotifications[0];
    if (!template) return;

    const row = {
      ...safeMockCalendarNotificationPushRow(toMockCalendarNotificationPushRow(template), overrides),
      id: nextMockCalendarNotificationId(),
      createdAt: new Date().toISOString(),
    };
    mockCalendarNotifications.push(mockCalendarNotificationRowFromPush(row, template));
    if (row.recipientId === previewCanonicalUserId) {
      previewCalendarNotificationRealtime.emitCalendarNotification(row);
    }
  };
  previewWindow.__bflowMockOffice = officeTogether.handle;
  document.documentElement.dataset.devElectronApi = 'installed';
}
