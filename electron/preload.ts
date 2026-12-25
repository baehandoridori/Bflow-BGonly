import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  CalendarApiInputContract,
  CalendarPrivacyMigrationSourceDeleteResult,
  CalendarPrivacyReplacementCreateResult,
  CalendarPrivacyReplacementDisposition,
} from '../src/shared/calendarApiContract';
// 채널 이름은 렌더러·메인이 공유하는 계약이다. preload는 값 import가 가능하므로 여기서 쓴다.
import { ICS_IPC_CHANNELS } from '../src/shared/icsApiContract';
import { OFFICE_WINDOW_CHANGED, OFFICE_WINDOW_GET } from '../src/shared/officeWindow';
import { QUIT_FLUSH_CHANNEL, QUIT_FLUSHED_CHANNEL, createQuitFlushRegistry } from './rendererQuitFlush';
import type { BulkStageUpdate, BulkFieldUpdate, BulkUpdateResult } from './supabase';
import type { CalendarTodoPatch, PersonalTodoCreateInput, PersonalTodoLabelColorKey, PersonalTodoOrderMutation, PersonalTodoPatch } from './personalTodoService';
import type { SessionActionResult } from './sessionManager';
import type { MarketAdminEventInput, MarketCommand, MarketRemoteState } from './marketAccountService';
import type { ArcadeExecuteCommand, ArcadeExecuteResult, ArcadeWalletUpdate } from './arcadeService';
import type { RealtimeStatusMetadata } from './realtime';
import type { BflowDeepLink } from '../src/shared/bflowDeepLink';
import type { RevisionUpdateResult } from '../src/shared/revisionPersistence';

// ─── 딥링크 구독 준비 계약 ──────────────────────────────
type DeepLinkReceipt = { documentId: string; subscriptionId: number; deliveryId: number };
let deepLinkDocumentId: string | null = null;
let deepLinkSubscriptionSequence = 0;
let activeDeepLinkSubscription: { id: number; callback: (data: BflowDeepLink) => void } | null = null;

function announceDeepLinkReady(): void {
  if (!deepLinkDocumentId || !activeDeepLinkSubscription) return;
  ipcRenderer.send('deep-link:ready', {
    documentId: deepLinkDocumentId,
    subscriptionId: activeDeepLinkSubscription.id,
  });
}

// React보다 먼저 설치하여 DOM 준비 응답을 놓치지 않는다.
ipcRenderer.on('deep-link:document-ready', (_event, documentId: string) => {
  deepLinkDocumentId = documentId;
  announceDeepLinkReady();
});
ipcRenderer.on('deep-link', (_event, data: BflowDeepLink, receipt: DeepLinkReceipt) => {
  const subscription = activeDeepLinkSubscription;
  if (!subscription || receipt?.documentId !== deepLinkDocumentId || receipt.subscriptionId !== subscription.id) return;
  subscription.callback(data);
  // 구독 교체 중 무시한 전송은 확인하지 않아 새 구독에서 다시 받을 수 있다.
  ipcRenderer.send('deep-link:ack', receipt);
});

function subscribeDeepLink(callback: (data: BflowDeepLink) => void): () => void {
  const id = ++deepLinkSubscriptionSequence;
  activeDeepLinkSubscription = { id, callback };
  announceDeepLinkReady();
  return () => {
    if (activeDeepLinkSubscription?.id !== id) return;
    activeDeepLinkSubscription = null;
    if (deepLinkDocumentId) ipcRenderer.send('deep-link:not-ready', { documentId: deepLinkDocumentId, subscriptionId: id });
  };
}
// ─── 딥링크 구독 준비 계약 끝 ───────────────────────────

let canonicalSessionEpoch = 0;
function rememberSessionEpoch(result: SessionActionResult): SessionActionResult {
  if (result?.payload && typeof result.payload.epoch === 'number') canonicalSessionEpoch = result.payload.epoch;
  return result;
}

type RawPrivacyReplacementCreateResult =
  | {
      storage: 'bflow' | 'legacy-private' | 'google';
      actual_id: string;
      calendar_id?: string;
      receipt: string;
      continuation_secret: string;
    }
  | { transition_resolved: 'deleted' };

/**
 * contextIsolation 경계에서만 raw capability를 보관한다. renderer에는 secret/receipt를
 * 전혀 넘기지 않고, 이 closure가 가진 한 번의 capability만 노출한다.
 */
function opaquePrivacyReplacementContinuation(
  raw: RawPrivacyReplacementCreateResult,
): CalendarPrivacyReplacementCreateResult {
  if ('transition_resolved' in raw) return raw;
  const { storage, actual_id: actualId, calendar_id: calendarId, receipt, continuation_secret: secret } = raw;
  if (
    (storage !== 'bflow' && storage !== 'legacy-private' && storage !== 'google')
    || typeof actualId !== 'string'
    || actualId.length === 0
    || typeof receipt !== 'string'
    || receipt.length === 0
    || typeof secret !== 'string'
    || secret.length === 0
  ) {
    throw new Error('보상 가능한 일정 생성 결과가 올바르지 않습니다');
  }

  const settle = (disposition: CalendarPrivacyReplacementDisposition): Promise<void> =>
    ipcRenderer.invoke('calendar:privacy-migration:settle-replacement', receipt, secret, disposition);
  const deleteSource = (): Promise<CalendarPrivacyMigrationSourceDeleteResult> =>
    ipcRenderer.invoke('calendar:privacy-migration:delete-bound-source', receipt, secret);

  return {
    storage,
    actual_id: actualId,
    ...(typeof calendarId === 'string' ? { calendar_id: calendarId } : {}),
    settle,
    deleteSource,
  };
}

// ─── 앱 종료 직전 끝낼 일 ──────────────────────────────
// 메인이 종료 전에 모든 창에 신호를 보낸다(대기 작업과 상관없이). 화면이 맡긴 일을 모두 끝낸 뒤(실패해도) 같은 표로 답한다.
const quitFlushRegistry = createQuitFlushRegistry();
ipcRenderer.on(QUIT_FLUSH_CHANNEL, (_event: unknown, token: unknown) => {
  void quitFlushRegistry.run().then(() => ipcRenderer.send(QUIT_FLUSHED_CHANNEL, token));
});

contextBridge.exposeInMainWorld('electronAPI', {
  // 앱 설정
  getDataPath: () => ipcRenderer.invoke('settings:get-path'),

  // 파일탐색기에서 경로 열기
  shellShowItem: (filePath: string) =>
    ipcRenderer.invoke('shell:show-item', filePath) as Promise<{ ok: boolean; error?: string }>,
  shellOpenPath: (targetPath: string) =>
    ipcRenderer.invoke('shell:open-path', targetPath) as Promise<{ ok: boolean; error?: string }>,
  chooseFolderPath: () =>
    ipcRenderer.invoke('path:choose-folder') as Promise<string | null>,
  chooseFilePath: () =>
    ipcRenderer.invoke('path:choose-file') as Promise<string | null>,
  pathCreateFolder: (parentPath: string, folderName: string) =>
    ipcRenderer.invoke('path:create-folder', parentPath, folderName) as Promise<{
      ok: boolean;
      path?: string;
      existed?: boolean;
      error?: string;
      code?: 'parent-missing' | 'invalid-name' | 'permission' | 'unknown';
    }>,
  pathDirname: (targetPath: string) =>
    ipcRenderer.invoke('path:dirname', targetPath) as Promise<string>,
  pathExists: (targetPath: string) =>
    ipcRenderer.invoke('path:exists', targetPath) as Promise<boolean>,

  // 외부 URL 을 기본 브라우저로 열기 (메모 링크)
  openExternal: (url: string) =>
    ipcRenderer.invoke('shell:open-external', url) as Promise<{ ok: boolean; error?: string }>,

  // 사용자 파일 (base64 인코딩 JSON — exe 옆 또는 test-data/)
  usersRead: () => ipcRenderer.invoke('users:read'),
  createLocalUser: (input: { name: string; slackId: string; hireDate?: string; birthday?: string }) =>
    ipcRenderer.invoke('users:create', input),
  deleteLocalUser: (userId: string) => ipcRenderer.invoke('users:delete', userId),

  // 개인 설정 (AppData)
  readSettings: (fileName: string) => ipcRenderer.invoke('settings:read', fileName),
  writeSettings: (fileName: string, data: unknown) =>
    ipcRenderer.invoke('settings:write', fileName, data),

  // v1.20.0: 사용자 폰트 (OTF/TTF/WOFF/WOFF2 추가/삭제)
  fontAdd: () => ipcRenderer.invoke('font:add'),
  fontAddByPath: (filePaths: string[]) => ipcRenderer.invoke('font:add-by-path', filePaths),
  fontDelete: (font: { id: string; filename: string }) => ipcRenderer.invoke('font:delete', font),
  // v1.20.0: 드래그앤드롭에서 File → 절대 경로 (Electron 32+에선 File.path 제거 → webUtils 사용 필수)
  fontGetPathForFile: (file: File) => webUtils.getPathForFile(file),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),

  // 실시간 동기화: 다른 창이 데이터를 변경했을 때 델타 알림
  onDataChanged: (callback: (delta?: unknown) => void) => {
    const handler = (_event: unknown, delta?: unknown) => callback(delta);
    ipcRenderer.on('data:changed', handler);
    return () => ipcRenderer.removeListener('data:changed', handler);
  },
  // 호환성 alias (레거시)
  onSheetChanged: (callback: (delta?: unknown) => void) => {
    const handler = (_event: unknown, delta?: unknown) => callback(delta);
    ipcRenderer.on('data:changed', handler);
    return () => ipcRenderer.removeListener('data:changed', handler);
  },

  // 재시도 알림: 동기화 재시도 시 토스트 표시용
  onRetryNotify: (callback: (message: string) => void) => {
    const handler = (_event: unknown, message: string) => callback(message);
    ipcRenderer.on('sheets:retry-notify', handler);
    return () => { ipcRenderer.removeListener('sheets:retry-notify', handler); };
  },

  // 종료 대기 알림: 미완료 작업 저장 중 표시용
  onSavingBeforeQuit: (callback: (pendingCount: number) => void) => {
    const handler = (_event: unknown, count: number) => callback(count);
    ipcRenderer.on('app:saving-before-quit', handler);
    return () => { ipcRenderer.removeListener('app:saving-before-quit', handler); };
  },

  // 앱 종료 직전에 끝낼 일(되돌리기를 기다리는 댓글 삭제 등) — 메인은 모든 창이 끝냈다고 답할 때까지(최대 몇 초) 종료를 미룬다.
  // 맡긴 일이 끝나면(돌려준 Promise) 답한다. 맡긴 일이 없으면 곧바로 답한다.
  onBeforeQuitFlush: (callback: () => Promise<void> | void) => quitFlushRegistry.add(callback),

  // v1.22.1: 자동 업데이트 알림 — 백그라운드 fetch 완료 시 토스트 띄우기
  getUpdateState: () => ipcRenderer.invoke('update:get-state'),
  checkForUpdates: () => ipcRenderer.invoke('update:check-now'),
  // v1.44.2: '자동 중단' 상태에서 사용자가 직접 빠져나오기 — 차단 표식 정리 후 재확인
  retryUpdate: () => ipcRenderer.invoke('update:retry'),
  onUpdateState: (callback: (state: unknown | null) => void) => {
    const handler = (_event: unknown, state: unknown | null) => callback(state);
    ipcRenderer.on('update:state', handler);
    return () => { ipcRenderer.removeListener('update:state', handler); };
  },
  onUpdateReady: (callback: (version: string, state?: unknown) => void) => {
    const handler = (_event: unknown, version: string, state?: unknown) => callback(version, state);
    ipcRenderer.on('update:ready', handler);
    return () => { ipcRenderer.removeListener('update:ready', handler); };
  },
  // 사용자가 토스트의 "지금 업데이트" 클릭 시 — main이 installer 적용 후 최신 버전으로 열기
  applyUpdateNow: () => ipcRenderer.invoke('update:apply-now') as Promise<void>,

  // 창 전체 화면 (F11 · 위쪽 끝 '전체 화면 끝내기' 띠, 2026-11-27): 화면 속 요소가 아니라 창 자체를 켜고 끈다
  setWindowFullscreen: (want: boolean | 'toggle') => ipcRenderer.invoke('window:set-fullscreen', want) as Promise<boolean>,
  isWindowFullscreen: () => ipcRenderer.invoke('window:is-fullscreen') as Promise<boolean>,
  onWindowFullscreen: (callback: (on: boolean) => void) => {
    const handler = (_event: unknown, on: unknown) => callback(on === true);
    ipcRenderer.on('window:fullscreen-changed', handler);
    return () => { ipcRenderer.removeListener('window:fullscreen-changed', handler); };
  },

  // 네이티브 알림 (OS 데스크톱 알림)
  showNativeNotification: (title: string, body: string, jump?: unknown) =>
    ipcRenderer.invoke('notification:show-native', title, body, jump),
  // v1.148.0: Windows 알림을 누름 → 띄울 때 보낸 이동 묶음이 돌아온다(메인이 창을 올린 뒤).
  onNativeNotificationClick: (callback: (jump: unknown) => void) => {
    const handler = (_event: unknown, data: unknown) => callback(data);
    ipcRenderer.on('notification:native-click', handler);
    return () => ipcRenderer.removeListener('notification:native-click', handler);
  },

  // 이미지 파일 저장/삭제 (하이브리드 이미지 스토리지)
  imageSave: (fileName: string, base64Data: string) =>
    ipcRenderer.invoke('image:save', fileName, base64Data) as Promise<string>,
  imageDelete: (fileName: string) =>
    ipcRenderer.invoke('image:delete', fileName) as Promise<boolean>,
  imageGetDir: () => ipcRenderer.invoke('image:get-dir') as Promise<string>,
  clipboardReadImage: () =>
    ipcRenderer.invoke('clipboard:read-image') as Promise<string | null>,
  clipboardReadImageFile: () => ipcRenderer.invoke('clipboard:read-image-file'),
  // 가이드 그림 작업 폴더 제안 — 탐색기 복사 그림 경로, 공유 드라이브 폴더의 한 단계 목록.
  workFolderClipboardImagePath: () =>
    ipcRenderer.invoke('work-folder:clipboard-image-path') as Promise<string | null>,
  workFolderListDir: (dir: string, kind: 'dirs' | 'files') =>
    ipcRenderer.invoke('work-folder:list-dir', dir, kind) as Promise<string[] | null>,
  clipboardWriteImage: (png: Uint8Array) =>
    ipcRenderer.invoke('clipboard:write-image', png) as Promise<boolean>,

  // ─── Supabase ──────────────────────────────────
  supabaseTestConnection: () =>
    ipcRenderer.invoke('supabase:test-connection') as Promise<{ ok: boolean; error?: string }>,
  supabaseReadAll: (options?: { force?: boolean }) =>
    ipcRenderer.invoke('supabase:read-all', options),
  supabaseAddEpisode: (episodeNumber: number, department?: string) =>
    ipcRenderer.invoke('supabase:add-episode', episodeNumber, department),
  supabaseSoftDeleteEpisode: (episodeNumber: number) =>
    ipcRenderer.invoke('supabase:soft-delete-episode', episodeNumber),
  supabaseArchiveEpisode: (episodeNumber: number, archivedBy: string, archiveMemo: string) =>
    ipcRenderer.invoke('supabase:archive-episode', episodeNumber, archivedBy, archiveMemo),
  supabaseUnarchiveEpisode: (episodeNumber: number) =>
    ipcRenderer.invoke('supabase:unarchive-episode', episodeNumber),
  supabaseUpdateEpisodeReelPath: (episodeNumber: number, reelFilePath: string | null) =>
    ipcRenderer.invoke('supabase:update-episode-reel-path', episodeNumber, reelFilePath),
  supabaseReadArchived: () =>
    ipcRenderer.invoke('supabase:read-archived'),
  supabaseReadArchivedEpisode: (episodeNumber: number) =>
    ipcRenderer.invoke('supabase:read-archived-episode', episodeNumber),
  supabaseAddPart: (episodeNumber: number, partId: string, department?: string) =>
    ipcRenderer.invoke('supabase:add-part', episodeNumber, partId, department),
  supabaseSoftDeletePart: (sheetName: string) =>
    ipcRenderer.invoke('supabase:soft-delete-part', sheetName),
  supabaseAddScene: (sheetName: string, sceneId: string, assignee: string, memo: string) =>
    ipcRenderer.invoke('supabase:add-scene', sheetName, sceneId, assignee, memo),
  supabaseAddScenes: (sheetName: string, scenes: { sceneId: string; assignee: string; memo: string }[]) =>
    ipcRenderer.invoke('supabase:add-scenes', sheetName, scenes),
  supabaseDeleteScene: (sceneUuid: string) =>
    ipcRenderer.invoke('supabase:delete-scene', sceneUuid),
  supabaseUpdateSceneStage: (sceneUuid: string, stage: string, value: boolean, updatedBy?: string) =>
    ipcRenderer.invoke('supabase:update-scene-stage', sceneUuid, stage, value, updatedBy),
  // v1.25.0~ 액팅 단계 토글 (sceneState + workRound + feedbackRound 한 번에)
  supabaseUpdateScenePhase: (
    sceneUuid: string,
    sceneState: 'wait' | 'work' | 'feedback' | 'done',
    workRound: number,
    feedbackRound: number,
    updatedBy?: string,
  ) =>
    ipcRenderer.invoke('supabase:update-scene-phase', sceneUuid, sceneState, workRound, feedbackRound, updatedBy),
  supabaseReadSceneWorkLinks: (sceneUuids?: string[]) =>
    ipcRenderer.invoke('supabase:read-scene-work-links', sceneUuids),
  supabaseUpsertSceneWorkLink: (input: unknown) =>
    ipcRenderer.invoke('supabase:upsert-scene-work-link', input),
  supabaseDeleteSceneWorkLink: (sceneUuid: string, department: 'bg' | 'acting', linkKind: 'folder' | 'primary_file') =>
    ipcRenderer.invoke('supabase:delete-scene-work-link', sceneUuid, department, linkKind),
  // v1.25.0~ 액팅 피드백 알림 디스패치
  supabaseDispatchFeedbackNotification: (payload: unknown) =>
    ipcRenderer.invoke('supabase:dispatch-feedback-notification', payload),
  // 리테이크 담당 완료 알림 디스패치
  supabaseDispatchRetakeAssigneeCompletionNotification: (payload: unknown) =>
    ipcRenderer.invoke('supabase:dispatch-retake-assignee-completion-notification', payload),
  // v1.25.5 로그인 catch-up — last_seen_at 이후 미읽음 액팅 피드백 알림 일괄 조회.
  //  before 옵션: 페이지네이션용 (created_at < before).
  supabaseFetchMissedFeedbackNotifications: (userId: string, since: string, limit?: number, before?: string) =>
    ipcRenderer.invoke('supabase:fetch-missed-feedback-notifications', userId, since, limit, before),
  // v1.25.5 알림 읽음 처리
  supabaseMarkFeedbackNotificationRead: (notificationId: string) =>
    ipcRenderer.invoke('supabase:mark-feedback-notification-read', notificationId),
  // v1.25.8 씬 담당자 배정 알림 catch-up — 한솔 보고: 미접속 시 알림이 사라짐.
  //  acting_feedback 과 동일 패턴 (DB row INSERT + broadcast + 로그인 catch-up).
  supabaseFetchMissedAssignmentNotifications: (userId: string, since: string, limit?: number, before?: string) =>
    ipcRenderer.invoke('supabase:fetch-missed-assignment-notifications', userId, since, limit, before),
  supabaseMarkAssignmentNotificationRead: (notificationId: string) =>
    ipcRenderer.invoke('supabase:mark-assignment-notification-read', notificationId),
  // v1.29.0 댓글 이모지 반응 알림 — catch-up / refetch / 읽음 처리.
  supabaseFetchCommentReactionNotifications: (args: {
    recipientId: string;
    since?: string;
    before?: string;
    limit?: number;
    ids?: string[];
  }) =>
    ipcRenderer.invoke('supabase:fetch-comment-reaction-notifications', args),
  supabaseMarkCommentReactionRead: (notificationId: string) =>
    ipcRenderer.invoke('supabase:mark-comment-reaction-read', notificationId),
  supabaseMarkAllCommentReactionsRead: (recipientId: string) =>
    ipcRenderer.invoke('supabase:mark-all-comment-reactions-read', recipientId),
  // v1.25.0~ Windows 네이티브 토스트 + 클릭 시 씬으로 점프
  notifyFeedbackToast: (payload: unknown) =>
    ipcRenderer.invoke('notify:feedback-toast', payload),
  supabaseBulkUpdateSceneStages: (updates: BulkStageUpdate[], updatedBy: string) =>
    ipcRenderer.invoke('supabase:bulk-update-scene-stages', updates, updatedBy) as Promise<BulkUpdateResult[]>,
  supabaseBulkDeleteScenes: (sceneUuids: string[], deletedBy: string) =>
    ipcRenderer.invoke('supabase:bulk-delete-scenes', sceneUuids, deletedBy) as Promise<BulkUpdateResult[]>,
  supabaseBulkUpdateSceneFields: (updates: BulkFieldUpdate[], updatedBy: string) =>
    ipcRenderer.invoke('supabase:bulk-update-scene-fields', updates, updatedBy) as Promise<BulkUpdateResult[]>,
  supabaseUpdateSceneField: (sceneUuid: string, field: string, value: string, senderId?: string) =>
    ipcRenderer.invoke('supabase:update-scene-field', sceneUuid, field, value, senderId),
  supabaseReadUsers: () =>
    ipcRenderer.invoke('supabase:read-users'),
  supabaseAddUser: (user: unknown) =>
    ipcRenderer.invoke('supabase:add-user', user),
  supabaseUpdateUser: (userId: string, updates: Record<string, string | boolean | null>) =>
    ipcRenderer.invoke('supabase:update-user', userId, updates),
  supabaseDeleteUser: (userId: string) =>
    ipcRenderer.invoke('supabase:delete-user', userId),
  supabaseReadComments: (partUuid: string) =>
    ipcRenderer.invoke('supabase:read-comments', partUuid),
  supabaseReadCommentsForCharacter: (characterId: string) =>
    ipcRenderer.invoke('supabase:read-comments-for-character', characterId),
  getCharacterCommentSummaries: (characterIds: string[]) =>
    ipcRenderer.invoke('supabase:character-comment-summaries', characterIds),
  supabaseReadCommentReadStates: (userId: string) =>
    ipcRenderer.invoke('supabase:read-comment-read-states', userId),
  supabaseUpsertCommentReadState: (userId: string, sceneThreadKey: string, lastReadAt: string) =>
    ipcRenderer.invoke('supabase:upsert-comment-read-state', userId, sceneThreadKey, lastReadAt),
  // 한솔 결정 (v1.15.5): 로그인 catch-up
  supabaseFetchMissedMentions: (userId: string, userName: string, since: string, limit?: number) =>
    ipcRenderer.invoke('supabase:fetch-missed-mentions', userId, userName, since, limit),
  supabaseAddComment: (commentId: string, partUuid: string, sceneId: string,
    userId: string, userName: string, text: string, mentions: string[], createdAt: string, images: string[] = [],
    revisionId: string | null = null, parentCommentId: string | null = null,
    characterId: string | null = null, costumeId: string | null = null) =>
    ipcRenderer.invoke('supabase:add-comment', commentId, partUuid, sceneId, userId, userName, text, mentions, createdAt, images, revisionId, parentCommentId, characterId, costumeId),
  supabaseEditComment: (commentId: string, text: string, mentions: string[], images?: string[]) =>
    ipcRenderer.invoke('supabase:edit-comment', commentId, text, mentions, images),
  supabaseDeleteComment: (commentId: string) =>
    ipcRenderer.invoke('supabase:delete-comment', commentId),
  // v1.26.0: 댓글 이모지 리액션
  supabaseAddCommentReaction: (commentId: string, emoji: string, userId: string, userName: string) =>
    ipcRenderer.invoke('supabase:add-comment-reaction', commentId, emoji, userId, userName),
  supabaseRemoveCommentReaction: (commentId: string, emoji: string, userId: string) =>
    ipcRenderer.invoke('supabase:remove-comment-reaction', commentId, emoji, userId),
  supabaseGetCommentReactionsBulk: (commentIds: string[]) =>
    ipcRenderer.invoke('supabase:get-comment-reactions-bulk', commentIds),
  // v1.26.0: 이미지 버전 관리
  supabaseListImageVersions: (sceneId: string, imageType: 'storyboard' | 'guide') =>
    ipcRenderer.invoke('supabase:list-image-versions', sceneId, imageType),
  supabaseAddImageVersion: (params: {
    sceneId: string;
    imageType: 'storyboard' | 'guide';
    kind: 'replace' | 'annotate';
    url: string;
    baseVersionNo?: number;
    createdBy: string;
    description?: string | null;
  }) => ipcRenderer.invoke('supabase:add-image-version', params),
  supabaseDeleteImageVersion: (versionId: string) =>
    ipcRenderer.invoke('supabase:delete-image-version', versionId),
  // 비공개 캘린더 이벤트 (Supabase 전용, Google Calendar 비연동)
  supabaseReadPrivateEvents: (userId: string) =>
    ipcRenderer.invoke('supabase:read-private-events', userId),
  supabaseAddPrivateEvent: (input: unknown) =>
    ipcRenderer.invoke('supabase:add-private-event', input),
  supabaseUpdatePrivateEvent: (id: string, updates: unknown) =>
    ipcRenderer.invoke('supabase:update-private-event', id, updates),
  supabaseDeletePrivateEvent: (id: string) =>
    ipcRenderer.invoke('supabase:delete-private-event', id),
  // ─── B flow 공유 캘린더 ───
  calendarFeedStatus: (calendarId: string) => ipcRenderer.invoke('calendar-feed:status', calendarId, canonicalSessionEpoch),
  calendarFeedManage: (request: import('../src/shared/calendarSubscription').CalendarFeedRequest) => ipcRenderer.invoke('calendar-feed:manage', request, canonicalSessionEpoch),
  calendarList: () => ipcRenderer.invoke('calendar:list'),
  calendarCreate: (input: Parameters<CalendarApiInputContract['calendarCreate']>[0]) =>
    ipcRenderer.invoke('calendar:create', input),
  calendarUpdate: (
    id: Parameters<CalendarApiInputContract['calendarUpdate']>[0],
    updates: Parameters<CalendarApiInputContract['calendarUpdate']>[1],
  ) => ipcRenderer.invoke('calendar:update', id, updates),
  calendarDelete: (id: string) => ipcRenderer.invoke('calendar:delete', id),
  calendarSetMembers: (
    calendarId: Parameters<CalendarApiInputContract['calendarSetMembers']>[0],
    members: Parameters<CalendarApiInputContract['calendarSetMembers']>[1],
  ) =>
    ipcRenderer.invoke('calendar:set-members', calendarId, members),
  calendarRecurrenceList: () => ipcRenderer.invoke('calendar:recurrence:list'),
  calendarRemindersPoll: (muted: string[]) => ipcRenderer.invoke('calendar:reminders:poll', muted),
  calendarRecurrenceExecute: (request: import('../src/shared/calendarRecurrenceContract').CalendarRecurrenceRequest) => ipcRenderer.invoke('calendar:recurrence:execute', request),
  calendarEventsList: (params?: Parameters<CalendarApiInputContract['calendarEventsList']>[0]) =>
    ipcRenderer.invoke('calendar:events:list', params),
  calendarEventCreate: (input: Parameters<CalendarApiInputContract['calendarEventCreate']>[0]) =>
    ipcRenderer.invoke('calendar:events:create', input),
  calendarPrivacyReplacementCreate: (
    input: Parameters<CalendarApiInputContract['calendarPrivacyReplacementCreate']>[0],
  ) => ipcRenderer.invoke('calendar:privacy-migration:create-replacement', input)
    .then((raw: RawPrivacyReplacementCreateResult) => opaquePrivacyReplacementContinuation(raw)),
  calendarEventUpdate: (
    id: Parameters<CalendarApiInputContract['calendarEventUpdate']>[0],
    updates: Parameters<CalendarApiInputContract['calendarEventUpdate']>[1],
  ) =>
    ipcRenderer.invoke('calendar:events:update', id, updates),
  calendarEventDelete: (id: string) => ipcRenderer.invoke('calendar:events:delete', id),
  calendarTagsList: () => ipcRenderer.invoke('calendar:tags:list'),
  calendarTagsSave: (tags: Parameters<CalendarApiInputContract['calendarTagsSave']>[0]) =>
    ipcRenderer.invoke('calendar:tags:save', tags),
  calendarNotificationsCatchup: (
    input?: Parameters<CalendarApiInputContract['calendarNotificationsCatchup']>[0],
  ) => ipcRenderer.invoke('calendar:notifications:catchup', input),
  calendarNotificationsMarkRead: (ids: Parameters<CalendarApiInputContract['calendarNotificationsMarkRead']>[0]) =>
    ipcRenderer.invoke('calendar:notifications:mark-read', ids),
  supabaseReadRevisions: () =>
    ipcRenderer.invoke('supabase:read-revisions'),
  supabaseReadRevisionById: (revisionId: string) =>
    ipcRenderer.invoke('supabase:read-revision-by-id', revisionId),
  remindRetake: (revisionId: string) => ipcRenderer.invoke('supabase:remind-retake', revisionId),
    supabaseAddRevision: (
      id: string, partUuid: string, sceneId: string, revisionNo: number, status: string,
      priority: string, description: string, frameNo: string, imageUrl: string,
      department: string, lookupDepartment: string, requesterId: string, requesterName: string, assignee: string, createdAt: string,
      notifyUserIdsJson: string, assigneeIdsJson?: string, setId?: string,
    ) =>
      ipcRenderer.invoke('supabase:add-revision', id, partUuid, sceneId, revisionNo, status,
        priority, description, frameNo, imageUrl, department, lookupDepartment, requesterId, requesterName, assignee, createdAt,
        notifyUserIdsJson, assigneeIdsJson, setId),
  supabaseUpdateRevision: (id: string, updates: Record<string, string>): Promise<RevisionUpdateResult> =>
    ipcRenderer.invoke('supabase:update-revision', id, updates),
  supabaseDeleteRevision: (id: string) =>
    ipcRenderer.invoke('supabase:delete-revision', id),
  // 리테이크 세트 (comp_revision_sets)
  supabaseReadRevisionSets: () =>
    ipcRenderer.invoke('supabase:read-revision-sets'),
  supabaseAddRevisionSet: (input: unknown) =>
    ipcRenderer.invoke('supabase:add-revision-set', input),
  supabaseUpdateRevisionSet: (id: string, fields: unknown) =>
    ipcRenderer.invoke('supabase:update-revision-set', id, fields),
  supabaseDeleteRevisionSet: (id: string) =>
    ipcRenderer.invoke('supabase:delete-revision-set', id),
  supabaseReadAllMetadata: (options?: { force?: boolean }) =>
    ipcRenderer.invoke('supabase:read-all-metadata', options),
  supabaseReadMetadata: (type: string, key: string) =>
    ipcRenderer.invoke('supabase:read-metadata', type, key),
  supabaseWriteMetadata: (type: string, key: string, value: string) =>
    ipcRenderer.invoke('supabase:write-metadata', type, key, value),
  supabaseGetActivity: (opts: { table?: string; action?: 'read' | 'write'; rangeMs: number; buckets: number }) =>
    ipcRenderer.invoke('supabase:get-activity', opts) as Promise<Array<{ startTs: number; count: number }>>,
  supabaseGetRealtimeStatus: () =>
    ipcRenderer.invoke('supabase:get-realtime-status') as Promise<string>,
  // ─── Playground market (canonical ownership stays in main) ──
  marketRead: () =>
    ipcRenderer.invoke('market:read') as Promise<MarketRemoteState>,
  marketExecute: (command: MarketCommand) =>
    ipcRenderer.invoke('market:execute', command) as Promise<MarketRemoteState>,
  marketCreateAdminEvent: (input: MarketAdminEventInput) =>
    ipcRenderer.invoke('market:create-admin-event', input) as Promise<MarketRemoteState>,
  marketDeleteAdminEvent: (eventId: string) =>
    ipcRenderer.invoke('market:delete-admin-event', eventId) as Promise<MarketRemoteState>,
  // ─── Playground arcade (canonical ownership stays in main) ──
  arcadeRead: () =>
    ipcRenderer.invoke('arcade:read') as Promise<unknown>,
  arcadeExecute: (command: ArcadeExecuteCommand) =>
    ipcRenderer.invoke('arcade:execute', command) as Promise<ArcadeExecuteResult>,
  onArcadeWalletUpdated: (callback: (update: ArcadeWalletUpdate) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: ArcadeWalletUpdate) => callback(payload);
    ipcRenderer.on('arcade:wallet-updated', listener);
    return () => ipcRenderer.removeListener('arcade:wallet-updated', listener);
  },
  onPlaygroundNativeBack: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on('playground:native-back', handler);
    return () => ipcRenderer.removeListener('playground:native-back', handler);
  },
  // ─── Personal Todos / Task Views (ownership stays in main) ──
  ensureCanonicalSession: () =>
    ipcRenderer.invoke('auth:ensure-canonical-session').then(rememberSessionEpoch),
  loginCanonicalSession: (input: { name: string; password: string; rememberMe?: boolean }) =>
    ipcRenderer.invoke('auth:login-session', input).then(rememberSessionEpoch),
  restoreCanonicalSession: () =>
    ipcRenderer.invoke('auth:restore-session').then(rememberSessionEpoch),
  logoutCanonicalSession: () =>
    ipcRenderer.invoke('auth:logout-session').then(rememberSessionEpoch),
  refreshCanonicalUser: () =>
    ipcRenderer.invoke('auth:refresh-canonical-user').then(rememberSessionEpoch),
  changeOwnPassword: (input: { currentPassword: string; newPassword: string }) =>
    ipcRenderer.invoke('auth:change-own-password', input),
  readPersonalTodos: () => ipcRenderer.invoke('personal-todo:read', canonicalSessionEpoch),
  ganttRead: () => ipcRenderer.invoke('gantt:read', canonicalSessionEpoch),
  backgroundRead: () => ipcRenderer.invoke('background:read', canonicalSessionEpoch),
  backgroundExecute: (request: import('../src/features/backgrounds/types').BackgroundRequest) => ipcRenderer.invoke('background:execute', request, canonicalSessionEpoch),
  backgroundUploadImage: (base64Data: string) => ipcRenderer.invoke('background:upload-image', base64Data, canonicalSessionEpoch),
  backgroundReadImageFile: (filePath: string) => ipcRenderer.invoke('background:read-image-file', filePath, canonicalSessionEpoch),
  backgroundReadClipboardFile: () => ipcRenderer.invoke('background:read-clipboard-file', canonicalSessionEpoch),
  backgroundEditorsList: () => ipcRenderer.invoke('background-editors:list', canonicalSessionEpoch),
  backgroundEditorsSet: (userId: string, editor: boolean) => ipcRenderer.invoke('background-editors:set', userId, editor, canonicalSessionEpoch),
  backgroundKeptList: () => ipcRenderer.invoke('background-kept:list', canonicalSessionEpoch),
  backgroundKeptPut: (mapId: string, entry: unknown) => ipcRenderer.invoke('background-kept:put', mapId, entry, canonicalSessionEpoch),
  // 사무실 배치(이 PC 의 계정별 파일). 계정은 메인의 세션이 정한다.
  officeLayoutGet: () => ipcRenderer.invoke('office-layout:get', canonicalSessionEpoch),
  // as 는 '누구의 것'인지 어긋나면 버리는 표다(2단계부터 — 없으면 예전 그대로).
  officeLayoutPut: (saved: unknown, as?: string) => ipcRenderer.invoke('office-layout:put', saved, canonicalSessionEpoch, as),
  officeArtGet: () => ipcRenderer.invoke('office-art:get', canonicalSessionEpoch),
  officePhotoSave: (png: Uint8Array) => ipcRenderer.invoke('office-photo:save', png, canonicalSessionEpoch),
  officeArtPut: (saved: unknown, as?: string) => ipcRenderer.invoke('office-art:put', saved, canonicalSessionEpoch, as),
  // 사무실 벽의 화이트보드(공유 폴더의 번호별 파일)와 보관함(PNG).
  officeBoardRead: (board: number) => ipcRenderer.invoke('office-board:read', board, canonicalSessionEpoch),
  officeBoardWrite: (board: number, data: unknown) => ipcRenderer.invoke('office-board:write', board, data, canonicalSessionEpoch),
  officeBoardSnapshotSave: (board: number, png: Uint8Array) => ipcRenderer.invoke('office-board:snapshot-save', board, png, canonicalSessionEpoch),
  officeBoardSnapshotList: () => ipcRenderer.invoke('office-board:snapshot-list', canonicalSessionEpoch),
  officeBoardSnapshotRead: (name: string) => ipcRenderer.invoke('office-board:snapshot-read', name, canonicalSessionEpoch),
  // 사무실 공지 게시판의 메모지(서버). 누구인지는 메인의 세션이 정한다 — 신원 인자를 받지 않는다.
  officeNotesList: () => ipcRenderer.invoke('office-notes:list', canonicalSessionEpoch),
  officeNotesAdd: (id: string, draft: unknown, x: number, y: number) => ipcRenderer.invoke('office-notes:add', id, draft, x, y, canonicalSessionEpoch),
  officeNotesUpdate: (id: string, expectedVersion: number, draft: unknown) => ipcRenderer.invoke('office-notes:update', id, expectedVersion, draft, canonicalSessionEpoch),
  officeNotesMove: (id: string, x: number, y: number) => ipcRenderer.invoke('office-notes:move', id, x, y, canonicalSessionEpoch),
  officeNotesSetPinned: (id: string, pinned: boolean) => ipcRenderer.invoke('office-notes:set-pinned', id, pinned, canonicalSessionEpoch),
  officeNotesResize: (id: string, size: number) => ipcRenderer.invoke('office-notes:resize', id, size, canonicalSessionEpoch),
  officeNotesDelete: (id: string) => ipcRenderer.invoke('office-notes:delete', id, canonicalSessionEpoch),
  onOfficeNotesChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('office-notes:changed', listener);
    return () => ipcRenderer.removeListener('office-notes:changed', listener);
  },
  // 사무실 '같이 있기'(2단계). 메인은 던지지 않고 안 된 까닭을 값으로 답한다. 누구인지는 메인의 세션이 정하고, as 는 어긋나면 버리는 표다.
  habitatRead: (kind: string, as: string) => ipcRenderer.invoke('habitat:read', kind, as, canonicalSessionEpoch),
  habitatSave: (kind: string, expected: number, snapshot: unknown, as: string) => ipcRenderer.invoke('habitat:save', kind, expected, snapshot, as, canonicalSessionEpoch),
  onHabitatChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('habitat:changed', listener);
    return () => ipcRenderer.removeListener('habitat:changed', listener);
  },
  officeAccessGet: (refresh?: boolean) => ipcRenderer.invoke('office-access:get', refresh === true, canonicalSessionEpoch),
  officeAccessSetViewer: (userId: string, on: boolean) => ipcRenderer.invoke('office-access:set-viewer', userId, on, canonicalSessionEpoch),
  officeAccessSetLive: (on: boolean) => ipcRenderer.invoke('office-access:set-live', on, canonicalSessionEpoch),
  onOfficeAccessChanged: (callback: (access: import('../src/shared/officeTogether').OfficeAccess) => void) => {
    const listener = (_event: unknown, access: import('../src/shared/officeTogether').OfficeAccess) => callback(access);
    ipcRenderer.on('office-access:changed', listener);
    return () => ipcRenderer.removeListener('office-access:changed', listener);
  },
  officeSceneSync: (have: unknown, as: string) => ipcRenderer.invoke('office-scene:sync', have, as, canonicalSessionEpoch),
  officeSceneSave: (save: unknown, as: string) => ipcRenderer.invoke('office-scene:save', save, as, canonicalSessionEpoch),
  officeMeSave: (part: 'desk' | 'avatar', value: unknown, as: string) => ipcRenderer.invoke('office-me:save', part, value, as, canonicalSessionEpoch),
  officeTitleSet: (userId: string, title: unknown, as: string) => ipcRenderer.invoke('office-title:set', userId, title, as, canonicalSessionEpoch),
  // 내 '장난 받지 않기'를 계정에도 적는다(v1.170.0). 자기 것만이다.
  officeNoPrankSet: (on: boolean, as: string) => ipcRenderer.invoke('office-noprank:set', on, as, canonicalSessionEpoch),
  officeDoodleSave: (owner: string, expected: number, data: string | null, as: string) => ipcRenderer.invoke('office-doodle:save', owner, expected, data, as, canonicalSessionEpoch),
  // 같은 길에 또렷한 판(fine)을 epoch 뒤에 더 싣는다(v1.163.0). 위의 것은 그 칸이 없다.
  officeDoodleSaveFine: (owner: string, expected: number, data: string, fine: string, as: string) => ipcRenderer.invoke('office-doodle:save', owner, expected, data, as, canonicalSessionEpoch, fine),
  officeStickyAdd: (owner: string, id: string, text: string, color: string, as: string) => ipcRenderer.invoke('office-sticky:add', owner, id, text, color, as, canonicalSessionEpoch),
  officeStickyRemove: (id: string, as: string) => ipcRenderer.invoke('office-sticky:remove', id, as, canonicalSessionEpoch),
  officeStickyAddAt: (owner: string, id: string, text: string, color: string, place: unknown, as: string) => ipcRenderer.invoke('office-sticky:add-at', owner, id, text, color, place, as, canonicalSessionEpoch),
  officeStickyMove: (id: string, place: unknown, as: string) => ipcRenderer.invoke('office-sticky:move', id, place, as, canonicalSessionEpoch),
  officeLooseSet: (of: unknown, at: unknown, as: string) => ipcRenderer.invoke('office-loose:set', of, at, as, canonicalSessionEpoch),
  officeDecoSave: (userId: string, expected: number, value: unknown, as: string) => ipcRenderer.invoke('office-deco:save', userId, expected, value, as, canonicalSessionEpoch),
  officeChatSend: (clientId: string, body: string, as: string) => ipcRenderer.invoke('office-chat:send', clientId, body, as, canonicalSessionEpoch),
  officeChatRead: (after: number, as: string) => ipcRenderer.invoke('office-chat:read', after, as, canonicalSessionEpoch),
  // 내 캐릭터 보관(v1.170.0 — 옷장 · 동작 · 시선 · 기록을 계정에). 글은 앱 저장소의 것 그대로이고 메인이 줄여 보낸다.
  officeKitRead: (have: unknown, as: string) => ipcRenderer.invoke('office-kit:read', have, as, canonicalSessionEpoch),
  officeKitSave: (part: string, expected: number, text: string, at: string | null, as: string) => ipcRenderer.invoke('office-kit:save', part, expected, text, at, as, canonicalSessionEpoch),
  // 사무실 고양이의 기억(v1.186.0). 우당탕탕이 아니면 index · count 는 null 이다.
  officeCatRead: (as: string) => ipcRenderer.invoke('office-cat:read', as, canonicalSessionEpoch),
  officeCatAdd: (done: unknown, as: string) => ipcRenderer.invoke('office-cat:add', done, as, canonicalSessionEpoch),
  officeCatMess: (rows: unknown, index: number | null, count: number | null, as: string) => ipcRenderer.invoke('office-cat:mess', rows, index, count, as, canonicalSessionEpoch),
  officeCatTune: (tune: unknown, as: string) => ipcRenderer.invoke('office-cat:tune', tune, as, canonicalSessionEpoch),
  // 고양이 우편과 아기 고양이의 일기(v1.193.0). to 가 null 이면 내가 맡긴 쪽지를 되돌려 받는다.
  officeCatMail: (to: string | null, text: string | null, color: string | null, as: string) => ipcRenderer.invoke('office-cat:mail', to, text, color, as, canonicalSessionEpoch),
  officeCatPost: (to: string, as: string) => ipcRenderer.invoke('office-cat:post', to, as, canonicalSessionEpoch),
  officeCatDiary: (as: string) => ipcRenderer.invoke('office-cat:diary', as, canonicalSessionEpoch),
  // 내 캐릭터의 액팅(v1.187.0): 이 PC 의 조각 파일들(옷 한 벌마다 하나). 글은 화면이 만든 그대로다.
  officeActsAll: (as: string) => ipcRenderer.invoke('office-acts:all', as, canonicalSessionEpoch),
  officeActsPut: (piece: string, text: string | null, as: string) => ipcRenderer.invoke('office-acts:put', piece, text, as, canonicalSessionEpoch),
  // 그것을 계정과 맞추고 동료들의 지금 입은 액팅을 받는 길. seen 은 앞서 받아 이 PC 에 남긴 것이다(서버에 가지 않는다).
  officeActsRead: (ask: unknown, as: string) => ipcRenderer.invoke('office-acts:read', ask, as, canonicalSessionEpoch),
  officeActsSave: (piece: string, expected: number, text: string | null, at: string | null, as: string) => ipcRenderer.invoke('office-acts:save', piece, expected, text, at, as, canonicalSessionEpoch),
  officeActsSeen: (ids: string[], as: string) => ipcRenderer.invoke('office-acts:seen', ids, as, canonicalSessionEpoch),
  officeSyncFileGet: (as: string) => ipcRenderer.invoke('office-sync-file:get', as, canonicalSessionEpoch),
  officeSyncFilePut: (file: unknown, as: string) => ipcRenderer.invoke('office-sync-file:put', file, as, canonicalSessionEpoch),
  officeLayoutKeep: (saved: unknown, as: string) => ipcRenderer.invoke('office-layout:keep', saved, as, canonicalSessionEpoch),
  officeArtKeep: (saved: unknown, as: string) => ipcRenderer.invoke('office-art:keep', saved, as, canonicalSessionEpoch),
  officeLayoutSavedAt: (as: string) => ipcRenderer.invoke('office-layout:saved-at', as, canonicalSessionEpoch),
  // 실시간의 다리는 이름만 먼저 놓는다 — 받는 채널은 B1 이 등록한다(그전에 부르면 invoke 는 거절된다. 화면은 그때까지 부르지 않는다).
  officeLiveWatch: (on: boolean, at: unknown, plays = false, badge?: string) => ipcRenderer.invoke('office-live:watch', on, at, plays, canonicalSessionEpoch, ...(badge ? [badge] : [])),
  officeLiveMove: (move: unknown) => ipcRenderer.send('office-live:move', move, canonicalSessionEpoch),
  officeLiveDeed: (deed: unknown) => ipcRenderer.send('office-live:deed', deed, canonicalSessionEpoch),
  officeLiveMeter: () => ipcRenderer.invoke('office-live:meter', canonicalSessionEpoch),
  onOfficeLive: (callback: (event: import('../src/shared/officeLive').OfficeLiveEvent) => void) => {
    const listener = (_event: unknown, live: import('../src/shared/officeLive').OfficeLiveEvent) => callback(live);
    ipcRenderer.on('office-live:event', listener);
    return () => ipcRenderer.removeListener('office-live:event', listener);
  },
  // '미친놈들 아케이드'의 인터넷 방(v1.182.0). 방 번호만 보낸다 — 채널의 이름은 메인이 짓는다(electron/crazyChannel.ts).
  crazyLiveOpen: (room: number) => ipcRenderer.invoke('crazy-live:open', room, canonicalSessionEpoch),
  crazyLiveSend: (note: unknown) => ipcRenderer.send('crazy-live:send', note, canonicalSessionEpoch),
  crazyLiveClose: () => ipcRenderer.send('crazy-live:close'),
  crazyLiveShare: () => ipcRenderer.invoke('crazy-live:share', canonicalSessionEpoch),
  onCrazyLive: (callback: (event: import('../src/shared/crazyLive').CrazyLiveEvent) => void) => {
    const listener = (_event: unknown, live: import('../src/shared/crazyLive').CrazyLiveEvent) => callback(live);
    ipcRenderer.on('crazy-live:event', listener);
    return () => ipcRenderer.removeListener('crazy-live:event', listener);
  },
  // 사무실 새 창(v1.169.0): 지금 열려 있는지와, 열리고 닫힐 때(본 창이 사무실 자리에 안내를 띄운다).
  officeWindowOpen: () => ipcRenderer.invoke(OFFICE_WINDOW_GET) as Promise<boolean>,
  onOfficeWindowChanged: (callback: (open: boolean) => void) => {
    const listener = (_event: unknown, open: unknown) => callback(open === true);
    ipcRenderer.on(OFFICE_WINDOW_CHANGED, listener);
    return () => ipcRenderer.removeListener(OFFICE_WINDOW_CHANGED, listener);
  },
  onBackgroundChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('background:changed', listener);
    return () => ipcRenderer.removeListener('background:changed', listener);
  },
  ganttExecute: (request: import('../src/features/gantt/types').GanttRequest) => ipcRenderer.invoke('gantt:execute', request, canonicalSessionEpoch),
  onGanttChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('gantt:changed', listener);
    return () => ipcRenderer.removeListener('gantt:changed', listener);
  },
  // 팀 할 일 (피드백 58) — 간트처럼 요청 epoch 를 붙이고, 호출자 신원은 main 이 세션에서 확정한다.
  threadTodoList: (threadKey: string) => ipcRenderer.invoke('thread-todo:list', threadKey, canonicalSessionEpoch),
  threadTodoAdd: (threadKey: string, text: string) => ipcRenderer.invoke('thread-todo:add', threadKey, text, canonicalSessionEpoch),
  threadTodoSetDone: (id: string, done: boolean) => ipcRenderer.invoke('thread-todo:set-done', id, done, canonicalSessionEpoch),
  threadTodoDelete: (id: string) => ipcRenderer.invoke('thread-todo:delete', id, canonicalSessionEpoch),
  onThreadTodosChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('thread-todos:changed', listener);
    return () => ipcRenderer.removeListener('thread-todos:changed', listener);
  },
  // 씬 댓글 서버 알림(씬 댓글 B안 PR 6) — 호출자는 main 세션이 정한다. 렌더러는 커서·댓글 id 만.
  commentNotificationsList: (cursor: import('../src/shared/commentNotification').CommentNotificationCursor | null, limit?: number) =>
    ipcRenderer.invoke('comment-notifications:list', cursor, limit, canonicalSessionEpoch),
  commentNotificationsMarkRead: (target: import('../src/shared/commentNotification').CommentNotificationReadTarget) =>
    ipcRenderer.invoke('comment-notifications:mark-read', target, canonicalSessionEpoch),
  onCommentNotificationsChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('comment-notifications:changed', listener);
    return () => ipcRenderer.removeListener('comment-notifications:changed', listener);
  },
  readPersonalTodoLabels: () => ipcRenderer.invoke('personal-todo:read-labels', canonicalSessionEpoch),
  createPersonalTodo: (input: PersonalTodoCreateInput) => ipcRenderer.invoke('personal-todo:create', input, canonicalSessionEpoch),
  patchPersonalTodo: (todoId: string, patch: PersonalTodoPatch) => ipcRenderer.invoke('personal-todo:patch', todoId, patch, canonicalSessionEpoch),
  applyCalendarToTodoPatch: (todoId: string, patch: CalendarTodoPatch) => ipcRenderer.invoke('personal-todo:calendar-patch', todoId, patch, canonicalSessionEpoch),
  mutatePersonalTodoOrder: (mutation: PersonalTodoOrderMutation, orderedIds: string[]) =>
    ipcRenderer.invoke('personal-todo:mutate-order', mutation, orderedIds, canonicalSessionEpoch),
  deletePersonalTodo: (todoId: string) => ipcRenderer.invoke('personal-todo:delete', todoId, canonicalSessionEpoch),
  createOrReusePersonalTodoLabelAndAttach: (input: { todoId: string; name: string; colorKey: PersonalTodoLabelColorKey }) =>
    ipcRenderer.invoke('personal-todo:create-label-attach', input, canonicalSessionEpoch),
  updatePersonalTodoLabel: (labelId: string, patch: { name?: string; colorKey?: PersonalTodoLabelColorKey }) =>
    ipcRenderer.invoke('personal-todo:update-label', labelId, patch, canonicalSessionEpoch),
  readLegacyTaskViews: () => ipcRenderer.invoke('personal-todo:read-task-views', canonicalSessionEpoch),
  upsertLegacyTaskViews: (views: unknown[], sceneKeys: unknown[]) =>
    ipcRenderer.invoke('personal-todo:upsert-task-views', views, sceneKeys, canonicalSessionEpoch),
  retryPersonalTodoCalendar: () =>
    ipcRenderer.invoke('personal-todo:retry-calendar'),
  onPersonalTodoCommit: (callback: (payload: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on('personal-todo:commit', listener);
    return () => ipcRenderer.removeListener('personal-todo:commit', listener);
  },
  supabaseReadMemo: (userId: string, widgetId: string) =>
    ipcRenderer.invoke('supabase:read-memo', userId, widgetId),
  supabaseUpsertMemo: (userId: string, widgetId: string, data: unknown) =>
    ipcRenderer.invoke('supabase:upsert-memo', userId, widgetId, data),
  supabaseReadAllMemos: (userId: string) =>
    ipcRenderer.invoke('supabase:read-all-memos', userId),

  // 활동 기록 (activity_log)
  activityList: (opts: {
    before?: string;
    limit?: number;
    groups?: ('progress' | 'memo' | 'scene' | 'etc')[];
    department?: 'bg' | 'acting' | null;
    sceneIds?: string[];
    rangeStart?: string;
    rangeEnd?: string;
  }) => ipcRenderer.invoke('activity:list', opts),
  activityStats: (opts: {
    days?: number;
    groups?: ('progress' | 'memo' | 'scene' | 'etc')[];
    department?: 'bg' | 'acting' | null;
  }) => ipcRenderer.invoke('activity:stats', opts),
  // v1.23.0
  activityStatsV2: (opts: {
    rangeStart: string;
    rangeEnd: string;
    granularity: 'hour-of-day-x-dow' | 'month-x-dow' | 'month-totals';
    department?: 'bg' | 'acting' | null;
    groups?: ('progress' | 'memo' | 'scene' | 'etc')[];
  }) => ipcRenderer.invoke('activity:stats-v2', opts),
  activityInsights: (opts: {
    rangeStart: string;
    rangeEnd: string;
    department?: 'bg' | 'acting' | null;
  }) => ipcRenderer.invoke('activity:insights', opts),
  activityBackfill: (since: string) => ipcRenderer.invoke('activity:backfill', since),
  activityStorageInfo: () => ipcRenderer.invoke('activity:storage-info'),
  onActivityRealtimeInsert: (callback: (row: unknown) => void) => {
    const handler = (_event: unknown, row: unknown) => callback(row);
    ipcRenderer.on('activity:realtime-insert', handler);
    return () => ipcRenderer.removeListener('activity:realtime-insert', handler);
  },

  // 슬랙 웹훅
  sendSlackWebhook: (payload: Record<string, string>) =>
    ipcRenderer.invoke('slack:send-webhook', payload),
  // 리깅 완성 공지 웹훅
  sendRiggingWebhook: (payload: Record<string, string>) =>
    ipcRenderer.invoke('slack:send-rigging-webhook', payload),

  // 씬/리테이크 딥링크: 실제 구독 설치 후 준비를 알린다.
  onDeepLink: subscribeDeepLink,

  // Realtime 이벤트 수신 (메인 프로세스 → 렌더러)
  onSupabaseRealtime: (callback: (event: unknown) => void) => {
    const handler = (_event: unknown, data: unknown) => callback(data);
    ipcRenderer.on('supabase:realtime-event', handler);
    return () => ipcRenderer.removeListener('supabase:realtime-event', handler);
  },
  // 실시간 편집 프레즌스 스냅샷 수신 (메인 프로세스 → 렌더러)
  onSupabasePresence: (callback: (snapshot: unknown) => void) => {
    const handler = (_event: unknown, data: unknown) => callback(data);
    ipcRenderer.on('supabase:presence-event', handler);
    return () => ipcRenderer.removeListener('supabase:presence-event', handler);
  },
  // 마운트 시 현재 프레즌스 스냅샷 replay 조회 (리로드/새 창 대응)
  getPresenceSnapshot: () => ipcRenderer.invoke('presence:get-snapshot'),
  onSupabaseStatus: (callback: (status: string, metadata: RealtimeStatusMetadata) => void) => {
    const handler = (_event: unknown, status: string, metadata: RealtimeStatusMetadata) => callback(status, metadata);
    ipcRenderer.on('supabase:status', handler);
    return () => ipcRenderer.removeListener('supabase:status', handler);
  },
  // Broadcast 이벤트 수신 (즉시 동기화용)
  onSupabaseBroadcast: (callback: (event: unknown) => void) => {
    const handler = (_event: unknown, data: unknown) => {
      const event = data as { event?: string; payload?: { epoch?: unknown } } | null;
      if (event?.event === 'retake-delivery-result' && event.payload?.epoch !== canonicalSessionEpoch) return;
      callback(data);
    };
    ipcRenderer.on('supabase:broadcast-event', handler);
    return () => ipcRenderer.removeListener('supabase:broadcast-event', handler);
  },

  // v1.25.0~ 액팅 피드백 토스트 클릭 → 씬 점프 신호 수신
  // v1.25.8 코덱스 3차 P2: notificationId/kind 도 함께 전달 — 클릭 후 read_at 처리.
  onFeedbackJumpToScene: (
    callback: (payload: {
      sheetName: string; sceneId: string; sceneUuid: string;
      notificationId?: string;
      kind?: 'feedback' | 'assignment';
    }) => void,
  ) => {
    const handler = (
      _event: unknown,
      data: {
        sheetName: string; sceneId: string; sceneUuid: string;
        notificationId?: string;
        kind?: 'feedback' | 'assignment';
      },
    ) => callback(data);
    ipcRenderer.on('feedback:jump-to-scene', handler);
    return () => ipcRenderer.removeListener('feedback:jump-to-scene', handler);
  },

  // GAS 연결 (이미지 업로드용 Apps Script 웹 앱)
  sheetsConnect: (webAppUrl: string) =>
    ipcRenderer.invoke('sheets:connect', webAppUrl),
  sheetsIsConnected: () => ipcRenderer.invoke('sheets:is-connected'),

  // 이미지 업로드 (GAS → Google Drive)
  sheetsUploadImage: (sheetName: string, sceneId: string, imageType: string, base64Data: string) =>
    ipcRenderer.invoke('sheets:upload-image', sheetName, sceneId, imageType, base64Data),

  // ─── Supabase Storage ──────────────────────────────
  storageUploadImage: (sheetName: string, sceneId: string, imageType: string, base64Data: string) =>
    ipcRenderer.invoke('storage:upload-image', sheetName, sceneId, imageType, base64Data),
  storageDeleteImage: (url: string) => ipcRenderer.invoke('storage:delete-image', url),

  // Sheets fallback (Supabase 장애 시)
  sheetsReadComments: (sheetName: string) =>
    ipcRenderer.invoke('sheets:read-comments', sheetName),
  sheetsReadRevisions: () =>
    ipcRenderer.invoke('sheets:read-revisions'),
  sheetsReadAllMetadata: () =>
    ipcRenderer.invoke('sheets:read-all-metadata'),

  // 데이터 변경 알림 (다른 윈도우에 data:changed 브로드캐스트)
  dataNotifyChange: (delta?: unknown) => ipcRenderer.invoke('data:notify-change', delta),
  // 호환성 alias (레거시)
  sheetsNotifyChange: (delta?: unknown) => ipcRenderer.invoke('data:notify-change', delta),

  // 스냅샷 릴레이 (같은 PC 내 다른 창에 전체 데이터 전달)
  onSnapshotRelay: (callback: (data: unknown) => void) => {
    const handler = (_event: unknown, data: unknown) => callback(data);
    ipcRenderer.on('sheet:snapshot-relay', handler);
    return () => ipcRenderer.removeListener('sheet:snapshot-relay', handler);
  },
  sheetsRelaySnapshot: (data: unknown) =>
    ipcRenderer.invoke('sheets:relay-snapshot', data),

  // 휴가 관리 (vacation-repo WebApi)
  vacationConnect: (webAppUrl: string, apiToken?: string) =>
    ipcRenderer.invoke('vacation:connect', webAppUrl, apiToken),
  // 휴가 데이터가 어디선가 바뀌었다는 신호(내용 없음) — 받은 화면이 휴가 API 로 다시 읽는다
  onVacationChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('vacation:changed', listener);
    return () => ipcRenderer.removeListener('vacation:changed', listener);
  },
  vacationIsConnected: () =>
    ipcRenderer.invoke('vacation:is-connected'),
  vacationReadStatus: (name: string) =>
    ipcRenderer.invoke('vacation:read-status', name),
  vacationReadLog: (name: string, year?: number, limit?: number) =>
    ipcRenderer.invoke('vacation:read-log', name, year, limit),
  vacationReadAllEvents: (year?: number) =>
    ipcRenderer.invoke('vacation:read-all-events', year),
  vacationRegister: (name: string, type: string, startDate: string, endDate: string, reason: string) =>
    ipcRenderer.invoke('vacation:register', name, type, startDate, endDate, reason),
  vacationCancel: (name: string, rowIndex: number) =>
    ipcRenderer.invoke('vacation:cancel', name, rowIndex),
  vacationGrantDahyu: (targets: string[], reason: string, grantDate: string) =>
    ipcRenderer.invoke('vacation:grant-dahyu', targets, reason, grantDate),
  vacationReadAllNames: () =>
    ipcRenderer.invoke('vacation:read-all-names'),
  vacationReadDahyuList: () =>
    ipcRenderer.invoke('vacation:read-dahyu-list'),
  vacationDeleteDahyu: (rowIndices: number[]) =>
    ipcRenderer.invoke('vacation:delete-dahyu', rowIndices),

  // ─── Google Calendar ──────────────────────────────
  gcalIsAuthenticated: () => ipcRenderer.invoke('gcal:is-authenticated'),
  gcalStartAuth: () => ipcRenderer.invoke('gcal:start-auth'),
  gcalSaveCredentials: (clientId: string, clientSecret: string) =>
    ipcRenderer.invoke('gcal:save-credentials', clientId, clientSecret),
  gcalHasCredentials: () => ipcRenderer.invoke('gcal:has-credentials') as Promise<boolean>,
  gcalSaveLocalSettings: (settings: { personalCalendarId?: string | null; lastSyncAt?: string | null }) =>
    ipcRenderer.invoke('gcal:save-local-settings', settings),
  gcalSignOut: () => ipcRenderer.invoke('gcal:sign-out'),
  gcalListCalendars: () => ipcRenderer.invoke('gcal:list-calendars'),
  gcalFullSync: (calendarId: string) => ipcRenderer.invoke('gcal:full-sync', calendarId),
  gcalIncrementalSync: (calendarId: string) => ipcRenderer.invoke('gcal:incremental-sync', calendarId),
  gcalInsertEvent: (calendarId: string, input: unknown) => ipcRenderer.invoke('gcal:insert-event', calendarId, input),
  gcalUpdateEvent: (calendarId: string, eventId: string, input: unknown) => ipcRenderer.invoke('gcal:update-event', calendarId, eventId, input),
  gcalDeleteEvent: (calendarId: string, eventId: string) => ipcRenderer.invoke('gcal:delete-event', calendarId, eventId),
  gcalEnsureWatch: (calendarId: string, userId: string) => ipcRenderer.invoke('gcal:ensure-watch', calendarId, userId),

  // 화이트보드 (공유 드라이브 파일)
  whiteboardReadShared: () =>
    ipcRenderer.invoke('whiteboard:read-shared') as Promise<{ ok: boolean; data: unknown; error?: string }>,
  whiteboardWriteShared: (data: unknown) =>
    ipcRenderer.invoke('whiteboard:write-shared', data) as Promise<{ ok: boolean; error?: string }>,

  // 위젯 팝업 윈도우
  widgetOpenPopup: (widgetId: string, title: string, extra?: Record<string, string>) =>
    ipcRenderer.invoke('widget:open-popup', widgetId, title, extra),
  widgetGetSavedState: (widgetId: string) =>
    ipcRenderer.invoke('widget:get-saved-state', widgetId) as Promise<{
      x: number; y: number; width: number; height: number;
      opacity: number; alwaysOnTop: boolean;
    } | null>,
  widgetSetOpacity: (widgetId: string, opacity: number) =>
    ipcRenderer.invoke('widget:set-opacity', widgetId, opacity),
  widgetClosePopup: (widgetId: string) =>
    ipcRenderer.invoke('widget:close-popup', widgetId),
  widgetResize: (widgetId: string, width: number, height: number, x?: number, y?: number) =>
    ipcRenderer.invoke('widget:resize', widgetId, width, height, x, y),
  // 위젯 팝업 → 본체 씬 상세 이동 (feedback:jump-to-scene 패턴 미러링)
  widgetNavigateMain: (payload: unknown) =>
    ipcRenderer.invoke('widget:navigate-main', payload),
  onWidgetNavigateMain: (callback: (payload: {
    sheetName: string; sceneId: string; sceneUuid: string;
    episodeNumber?: number; partId?: string; revisionId?: string;
  }) => void) => {
    const handler = (_event: unknown, data: {
      sheetName: string; sceneId: string; sceneUuid: string;
      episodeNumber?: number; partId?: string; revisionId?: string;
    }) => callback(data);
    ipcRenderer.on('widget:navigate-main', handler);
    return () => ipcRenderer.removeListener('widget:navigate-main', handler);
  },
  // 위젯 팝업 → 본체 캘린더(일정) 날짜 이동 (widget:navigate-main 패턴 미러링)
  widgetNavigateToDate: (payload: { date: string; todoId: string }) =>
    ipcRenderer.invoke('widget:navigate-to-date', payload),
  onWidgetNavigateToDate: (callback: (payload: { date: string; todoId: string }) => void) => {
    const handler = (_event: unknown, data: { date: string; todoId: string }) => callback(data);
    ipcRenderer.on('widget:navigate-to-date', handler);
    return () => ipcRenderer.removeListener('widget:navigate-to-date', handler);
  },
  // 새 창으로 띄운 화면(캘린더 등) → 본체 화면 이동 (widget:navigate-main 패턴 미러링)
  widgetNavigateView: (payload: unknown) =>
    ipcRenderer.invoke('widget:navigate-view', payload),
  onWidgetNavigateView: (callback: (payload: unknown) => void) => {
    const handler = (_event: unknown, data: unknown) => callback(data);
    ipcRenderer.on('widget:navigate-view', handler);
    return () => ipcRenderer.removeListener('widget:navigate-view', handler);
  },
  widgetGetSize: (widgetId: string) =>
    ipcRenderer.invoke('widget:get-size', widgetId) as Promise<{ x: number; y: number; width: number; height: number } | null>,
  widgetCaptureBehind: (widgetId: string) =>
    ipcRenderer.invoke('widget:capture-behind', widgetId) as Promise<string | null>,
  onWidgetFocusChange: (callback: (focused: boolean) => void) => {
    const handler = (_event: unknown, focused: boolean) => callback(focused);
    ipcRenderer.on('widget:focus-change', handler);
    return () => { ipcRenderer.removeListener('widget:focus-change', handler); };
  },

  // 위젯 AOT 토글
  widgetSetAlwaysOnTop: (widgetId: string, aot: boolean) =>
    ipcRenderer.invoke('widget:set-aot', widgetId, aot),

  // 위젯 독 모드 (최소화 → 플로팅 아이콘)
  widgetMinimizeToDock: (widgetId: string) =>
    ipcRenderer.invoke('widget:minimize-to-dock', widgetId),
  widgetRestoreFromDock: (widgetId: string) =>
    ipcRenderer.invoke('widget:restore-from-dock', widgetId),
  widgetDockExpand: (widgetId: string) =>
    ipcRenderer.invoke('widget:dock-expand', widgetId),
  widgetDockCollapse: (widgetId: string) =>
    ipcRenderer.invoke('widget:dock-collapse', widgetId),
  onWidgetDockChange: (callback: (isDocked: boolean) => void) => {
    const handler = (_event: unknown, isDocked: boolean) => callback(isDocked);
    ipcRenderer.on('widget:dock-change', handler);
    return () => { ipcRenderer.removeListener('widget:dock-change', handler); };
  },

  // ─── 설정/세션 변경 브로드캐스트 ─────────────────
  preferencesBroadcastChange: (payload?: unknown) =>
    ipcRenderer.invoke('preferences:broadcast-change', payload),

  onPreferencesChanged: (callback: (payload: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on('preferences:changed', listener);
    return () => ipcRenderer.removeListener('preferences:changed', listener);
  },

  sessionBroadcastChange: (payload?: unknown) =>
    ipcRenderer.invoke('session:broadcast-change', payload),

  // 구독 등록 후 메인에 현재 세션 재전송 요청 (ready-to-show 타이밍 miss 방어)
  sessionRequestCurrent: () =>
    ipcRenderer.invoke('session:request-current'),

  onSessionChanged: (callback: (payload: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => {
      const epoch = (payload as { epoch?: unknown } | null)?.epoch;
      if (typeof epoch === 'number') canonicalSessionEpoch = epoch;
      callback(payload);
    };
    ipcRenderer.on('session:changed', listener);
    return () => ipcRenderer.removeListener('session:changed', listener);
  },

  themeBroadcastChange: (payload?: unknown) =>
    ipcRenderer.invoke('theme:broadcast-change', payload),

  onThemeChanged: (callback: (payload: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on('theme:changed', listener);
    return () => ipcRenderer.removeListener('theme:changed', listener);
  },

  // ─── 캘린더 변경 브로드캐스트 ─────────────────────
  calendarBroadcastChange: (payload?: unknown) =>
    ipcRenderer.invoke('calendar:broadcast-change', payload),

  onCalendarChanged: (callback: (payload: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on('calendar:changed', listener);
    return () => ipcRenderer.removeListener('calendar:changed', listener);
  },

  // ─── 외부 캘린더(ICS) 구독 ─────────────────────
  icsList: () => ipcRenderer.invoke(ICS_IPC_CHANNELS.list),
  icsAdd: (input: { name: string; url: string; color: string }) =>
    ipcRenderer.invoke(ICS_IPC_CHANNELS.add, input),
  icsUpdate: (id: string, patch: { name?: string; color?: string; enabled?: boolean }) =>
    ipcRenderer.invoke(ICS_IPC_CHANNELS.update, id, patch),
  icsRemove: (id: string) => ipcRenderer.invoke(ICS_IPC_CHANNELS.remove, id),
  icsRefresh: (id: string | null) => ipcRenderer.invoke(ICS_IPC_CHANNELS.refresh, id),
  icsEvents: () => ipcRenderer.invoke(ICS_IPC_CHANNELS.events),
  onIcsChanged: (callback: (payload: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on(ICS_IPC_CHANNELS.changed, listener);
    return () => ipcRenderer.removeListener(ICS_IPC_CHANNELS.changed, listener);
  },

  // ─── 휴가 pending 상태 + 브로드캐스트 ─────────────
  vacationPendingLoad: () =>
    ipcRenderer.invoke('vacation:pending:load'),
  vacationPendingSave: (list: unknown) =>
    ipcRenderer.invoke('vacation:pending:save', list),
  vacationBroadcastRegistered: (payload?: unknown) =>
    ipcRenderer.invoke('vacation:broadcast-registered', payload),
  vacationBroadcastFailed: (payload?: unknown) =>
    ipcRenderer.invoke('vacation:broadcast-failed', payload),
  vacationBroadcastPendingChanged: (payload?: unknown) =>
    ipcRenderer.invoke('vacation:broadcast-pending-changed', payload),

  onVacationRegistered: (callback: (payload: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on('vacation:registered', listener);
    return () => ipcRenderer.removeListener('vacation:registered', listener);
  },
  onVacationFailed: (callback: (payload: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on('vacation:failed', listener);
    return () => ipcRenderer.removeListener('vacation:failed', listener);
  },
  onVacationPendingChanged: (callback: (payload: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on('vacation:pending-changed', listener);
    return () => ipcRenderer.removeListener('vacation:pending-changed', listener);
  },

  // ─── v1.30.0: 컴포지팅 단계 상태 ───
  // spec: docs/superpowers/specs/2026-05-21-compositing-dashboard-design.md
  supabaseLoadCompositingStates: (episodeNumber: number) =>
    ipcRenderer.invoke('supabase:load-compositing-states', episodeNumber),
  supabaseSetCompositingState: (input: {
    episodeNumber: number;
    sceneId: string;
    partId: string;
    status: 'batch' | 'combine' | 'aggregated' | 'adjust' | 'error' | 'done';
    errorKind?: 'missing_file' | 'fix_blemish' | 'retake' | 'canceled_scene' | 'other' | null;
    errorNote?: string | null;
    progressPercent?: number;
    updatedBy: string;
  }) => ipcRenderer.invoke('supabase:set-compositing-state', input),
  onCompositingStatesRealtime: (callback: (payload: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on('compositing-states:realtime', listener);
    return () => ipcRenderer.removeListener('compositing-states:realtime', listener);
  },

  // ─── 캐릭터 현황판 ───
  supabaseLoadCharacters: () => ipcRenderer.invoke('supabase:load-characters'),
  supabaseLoadCharacterCostumes: () => ipcRenderer.invoke('supabase:load-character-costumes'),
  supabaseLoadEpisodeCharacterMap: () => ipcRenderer.invoke('supabase:load-episode-character-map'),
  supabaseAddCharacter: (input: { name: string; memo?: string | null; createdBy?: string | null }) =>
    ipcRenderer.invoke('supabase:add-character', input),
  supabaseUpdateCharacter: (id: string, updates: Record<string, unknown>) =>
    ipcRenderer.invoke('supabase:update-character', id, updates),
  supabaseDeleteCharacter: (id: string) =>
    ipcRenderer.invoke('supabase:delete-character', id),
  supabaseAddCostume: (input: { characterId: string; name: string; createdBy?: string | null }) =>
    ipcRenderer.invoke('supabase:add-character-costume', input),
  supabaseUpdateCostume: (id: string, updates: Record<string, unknown>, logContext?: unknown) =>
    ipcRenderer.invoke('supabase:update-character-costume', id, updates, logContext),
  supabaseDeleteCostume: (id: string) =>
    ipcRenderer.invoke('supabase:delete-character-costume', id),
  supabaseLinkCharacterEpisode: (episodeNumber: number, characterId: string, createdBy?: string | null) =>
    ipcRenderer.invoke('supabase:link-character-episode', episodeNumber, characterId, createdBy),
  supabaseUnlinkCharacterEpisode: (episodeNumber: number, characterId: string) =>
    ipcRenderer.invoke('supabase:unlink-character-episode', episodeNumber, characterId),
  supabaseUpdateEpisodeCharacterMap: (
    episodeNumber: number,
    characterId: string,
    updates: { memo?: string | null; costumeIds?: string[] },
  ) => ipcRenderer.invoke('supabase:update-episode-character-map', episodeNumber, characterId, updates),
  storageUploadCharacterImage: (characterId: string, costumeId: string, base64Data: string, originalDataUrl?: string | null) =>
    ipcRenderer.invoke('storage:upload-character-image', characterId, costumeId, base64Data, originalDataUrl),
  // ─── 복장 다중 이미지 ───
  supabaseLoadCostumeImages: () => ipcRenderer.invoke('supabase:load-costume-images'),
  supabaseAddCostumeImage: (input: {
    costumeId: string;
    url: string;
    role?: 'design' | 'final' | 'variant';
    imageBackground?: 'transparent' | 'black' | 'white' | 'checker';
    imageFit?: unknown;
    naturalWidth?: number | null;
    naturalHeight?: number | null;
    isPrimary?: boolean;
    sortOrder?: number;
    createdBy?: string | null;
  }) => ipcRenderer.invoke('supabase:add-costume-image', input),
  supabaseUpdateCostumeImage: (id: string, updates: Record<string, unknown>) =>
    ipcRenderer.invoke('supabase:update-costume-image', id, updates),
  supabaseDeleteCostumeImage: (id: string) =>
    ipcRenderer.invoke('supabase:delete-costume-image', id),
  supabaseSetPrimaryCostumeImage: (costumeId: string, imageId: string) =>
    ipcRenderer.invoke('supabase:set-primary-costume-image', costumeId, imageId),
  // ─── 캐릭터 현황판 탭·그룹 (피드백 41) ───
  supabaseLoadCharacterBoardTabs: () => ipcRenderer.invoke('supabase:load-character-board-tabs'),
  supabaseAddCharacterBoardTab: (input: { name: string; sortOrder: number; createdBy?: string | null }) =>
    ipcRenderer.invoke('supabase:add-character-board-tab', input),
  supabaseUpdateCharacterBoardTab: (id: string, updates: Record<string, unknown>) =>
    ipcRenderer.invoke('supabase:update-character-board-tab', id, updates),
  supabaseDeleteCharacterBoardTab: (id: string) =>
    ipcRenderer.invoke('supabase:delete-character-board-tab', id),
  onCharacterBoardRealtime: (callback: (payload: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on('character-board:realtime', listener);
    return () => ipcRenderer.removeListener('character-board:realtime', listener);
  },
  onCharacterBoardRealtimeStatus: (callback: (status: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: string) => callback(status);
    ipcRenderer.on('character-board:realtime-status', listener);
    return () => ipcRenderer.removeListener('character-board:realtime-status', listener);
  },
});

// BAE경 (AI 배경 작업실). 화면 → 메인 → 세션 래퍼. 키를 돌려받는 통로는 없다 (넣기와 '있음/없음'만).
contextBridge.exposeInMainWorld('baeGyeongAPI', {
  access: () => ipcRenderer.invoke('bae:access', canonicalSessionEpoch),
  settings: () => ipcRenderer.invoke('bae:settings', canonicalSessionEpoch),
  settingsSave: (key: string, value: unknown, expectedRevision: number) => ipcRenderer.invoke('bae:settings-save', key, value, expectedRevision, canonicalSessionEpoch),
  settingsSeed: (key: 'manual' | 'fixed', expectedRevision: number) => ipcRenderer.invoke('bae:settings-seed', key, expectedRevision, canonicalSessionEpoch),
  settingsHistory: (key: string) => ipcRenderer.invoke('bae:settings-history', key, canonicalSessionEpoch),
  keyStatus: () => ipcRenderer.invoke('bae:key-status', canonicalSessionEpoch),
  keySet: (key: string) => ipcRenderer.invoke('bae:key-set', key, canonicalSessionEpoch),
  membersList: () => ipcRenderer.invoke('bae:members-list', canonicalSessionEpoch),
  membersSet: (userId: string, role: 'user' | 'reviewer' | null) => ipcRenderer.invoke('bae:members-set', userId, role, canonicalSessionEpoch),
  jobsMine: (since: string | null, limit?: number) => ipcRenderer.invoke('bae:jobs-mine', since, limit, canonicalSessionEpoch),
  jobGet: (jobId: string) => ipcRenderer.invoke('bae:job-get', jobId, canonicalSessionEpoch),
  jobHide: (jobId: string, hidden: boolean) => ipcRenderer.invoke('bae:job-hide', jobId, hidden, canonicalSessionEpoch),
  usageSummary: (from: string | null, to: string | null) => ipcRenderer.invoke('bae:usage-summary', from, to, canonicalSessionEpoch),
  jobsTeam: (since: string | null, limit?: number) => ipcRenderer.invoke('bae:jobs-team', since, limit, canonicalSessionEpoch),
  jobsTeamFind: (filter: unknown, before: unknown, limit?: number) => ipcRenderer.invoke('bae:jobs-team-find', filter, before, limit, canonicalSessionEpoch),
  jobStamp: (jobId: string, stamp: string | null, note: string | null) => ipcRenderer.invoke('bae:job-stamp', jobId, stamp, note, canonicalSessionEpoch),
  jobStampBulk: (jobIds: string[]) => ipcRenderer.invoke('bae:job-stamp-bulk', jobIds, canonicalSessionEpoch),
  jobStamps: (jobId: string) => ipcRenderer.invoke('bae:job-stamps', jobId, canonicalSessionEpoch),
  stampUnseen: () => ipcRenderer.invoke('bae:stamp-unseen', canonicalSessionEpoch),
  stampSeen: (upto: number | null) => ipcRenderer.invoke('bae:stamp-seen', upto, canonicalSessionEpoch),
  usageTeam: (from: string | null, to: string | null, bucket: string) => ipcRenderer.invoke('bae:usage-team', from, to, bucket, canonicalSessionEpoch),
  usageExport: (from: string | null, to: string | null, bucket: string) => ipcRenderer.invoke('bae:usage-export', from, to, bucket, canonicalSessionEpoch),
  // 피드백 내보내기: 고른 방식과 기록 id 만 간다. 글 · 그림은 메인이 다시 읽고, 자리는 저장 창에서 고른다.
  feedbackExport: (request: unknown) => ipcRenderer.invoke('bae:feedback-export', request, canonicalSessionEpoch),
  order: (call: unknown) => ipcRenderer.invoke('bae:order', call, canonicalSessionEpoch),
  draw: (call: unknown) => ipcRenderer.invoke('bae:draw', call, canonicalSessionEpoch),
  drawFinish: (call: unknown) => ipcRenderer.invoke('bae:draw-finish', call, canonicalSessionEpoch),
  resultSet: (call: unknown) => ipcRenderer.invoke('bae:result-set', call, canonicalSessionEpoch),
  toolJob: (call: unknown) => ipcRenderer.invoke('bae:tool-job', call, canonicalSessionEpoch),
  abort: (jobId: string) => ipcRenderer.invoke('bae:abort', jobId, canonicalSessionEpoch),
  editDraw: (call: unknown) => ipcRenderer.invoke('bae:edit-draw', call, canonicalSessionEpoch),
  editAbort: (jobId: string) => ipcRenderer.invoke('bae:edit-abort', jobId, canonicalSessionEpoch),
  jobPatch: (jobId: string, status: string, patch: unknown) => ipcRenderer.invoke('bae:job-patch', jobId, status, patch, canonicalSessionEpoch),
  active: () => ipcRenderer.invoke('bae:active', canonicalSessionEpoch),
  localFile: (jobId: string, name: string) => ipcRenderer.invoke('bae:local-file', jobId, name, canonicalSessionEpoch),
  saveAs: (jobId: string, defaultName: string) => ipcRenderer.invoke('bae:save-as', jobId, defaultName, canonicalSessionEpoch),
  savePicture: (defaultName: string, png: Uint8Array) => ipcRenderer.invoke('bae:save-picture', defaultName, png, canonicalSessionEpoch),
  saveFolder: (action: 'get' | 'pick') => ipcRenderer.invoke('bae:save-folder', action, canonicalSessionEpoch),
  saveAuto: (jobId: string, defaultName: string) => ipcRenderer.invoke('bae:save-auto', jobId, defaultName, canonicalSessionEpoch),
  kitSave: (jobId: string, createdAt: string, kit: unknown) => ipcRenderer.invoke('bae:kit-save', jobId, createdAt, kit, canonicalSessionEpoch),
  kitLoad: (jobId: string) => ipcRenderer.invoke('bae:kit-load', jobId, canonicalSessionEpoch),
  reviewImage: (jobId: string, jpeg: Uint8Array | null) => ipcRenderer.invoke('bae:review-image', jobId, jpeg, canonicalSessionEpoch),
  draftSave: (draft: unknown) => ipcRenderer.invoke('bae:draft-save', draft, canonicalSessionEpoch),
  draftLoad: () => ipcRenderer.invoke('bae:draft-load', canonicalSessionEpoch),
  draftClear: () => ipcRenderer.invoke('bae:draft-clear', canonicalSessionEpoch),
  online: () => ipcRenderer.invoke('bae:online', canonicalSessionEpoch),
  onProgress: (callback: (p: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on('bae:progress', listener);
    return () => ipcRenderer.removeListener('bae:progress', listener);
  },
  onChanged: (callback: (what: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: { what?: unknown } | undefined) => callback(typeof payload?.what === 'string' ? payload.what : 'settings');
    ipcRenderer.on('bae:changed', listener);
    return () => ipcRenderer.removeListener('bae:changed', listener);
  },
});

// BAE경 모델 일꾼 (4단계): 모델 받기 · 4K A · 이 PC 점검 · 화면 쪽 일꾼과의 전용 통로(MessagePort).
const baeModelListen = (channel: string) => (callback: (payload: any) => void) => {
  const listener = (_event: Electron.IpcRendererEvent, payload: any) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};
contextBridge.exposeInMainWorld('baeModelAPI', {
  status: () => ipcRenderer.invoke('bae:model-status', canonicalSessionEpoch),
  ensure: (id: string) => ipcRenderer.invoke('bae:model-ensure', id, canonicalSessionEpoch),
  files: (id: string) => ipcRenderer.invoke('bae:model-files', id, canonicalSessionEpoch),
  upscaleA: (rgba: Uint8Array | Uint8ClampedArray, w: number, h: number, ticket: string) => ipcRenderer.invoke('bae:upscale-a', rgba, w, h, ticket, canonicalSessionEpoch),
  pcCheck: (webgpu: unknown) => ipcRenderer.invoke('bae:pc-check', webgpu, canonicalSessionEpoch),
  pcCheckPut: () => ipcRenderer.invoke('bae:pc-check-put', canonicalSessionEpoch),
  pcCheckList: () => ipcRenderer.invoke('bae:pc-check-list', canonicalSessionEpoch),
  portRequest: () => ipcRenderer.invoke('bae:model-port', canonicalSessionEpoch),
  onProgress: baeModelListen('bae:model-progress'),
  onUpscaleProgress: baeModelListen('bae:upscale-progress'),
  onWorker: baeModelListen('bae:model-worker'),
});
// 전용 통로: 메인이 보낸 MessagePort 를 화면으로 넘긴다 (contextBridge 로는 포트를 못 넘김).
ipcRenderer.on('bae:model-port', (event, data: { nonce?: unknown } | undefined) => {
  window.postMessage({ type: 'bae-model-port', nonce: data?.nonce }, '*', event.ports);
});
// BAE경 '다른 각도로' (7단계): 그리기 · 그만두기. PD메모 · 그림 요청 · 기록 · 장부는 메인이 한다 (키는 메인만). 진행 알림은 'bae:progress'.
contextBridge.exposeInMainWorld('baeAngleAPI', {
  draw: (call: unknown) => ipcRenderer.invoke('bae:angle-draw', call, canonicalSessionEpoch),
  abort: (jobId: string) => ipcRenderer.invoke('bae:angle-abort', jobId, canonicalSessionEpoch),
});
// BAE경 '레이어로 나누기' (5단계): 작업 시작 · PD · 그림 요청 · 다 나눔 · 끝 · 그만두기 · 그림별 저장 · PSD 폴더 열기.
contextBridge.exposeInMainWorld('baeLayersAPI', {
  begin: (call: unknown) => ipcRenderer.invoke('bae:layers-begin', call, canonicalSessionEpoch),
  pd: (call: unknown) => ipcRenderer.invoke('bae:layers-pd', call, canonicalSessionEpoch),
  edit: (call: unknown) => ipcRenderer.invoke('bae:layers-edit', call, canonicalSessionEpoch),
  done: (call: unknown) => ipcRenderer.invoke('bae:layers-done', call, canonicalSessionEpoch),
  end: (jobId: string, how: string, message: string) => ipcRenderer.invoke('bae:layers-end', jobId, how, message, canonicalSessionEpoch),
  abort: (jobId: string) => ipcRenderer.invoke('bae:layers-abort', jobId, canonicalSessionEpoch),
  storeGet: (pic: string, key: string) => ipcRenderer.invoke('bae:layers-store-get', pic, key, canonicalSessionEpoch),
  storeSet: (pic: string, key: string, value: unknown) => ipcRenderer.invoke('bae:layers-store-set', pic, key, value, canonicalSessionEpoch),
  storeForget: (pic: string) => ipcRenderer.invoke('bae:layers-store-forget', pic, canonicalSessionEpoch),
  showPsd: (jobId: string) => ipcRenderer.invoke('bae:layers-show-psd', jobId, canonicalSessionEpoch),
});
// BAE경 9단계 코멘트: 기록 한 건 = 댓글 스레드 하나. 화면 → 메인 → bae_gyeong_session_comment_* (세션 토큰은 메인 밖으로 나가지 않는다).
contextBridge.exposeInMainWorld('baeCommentsAPI', {
  list: (jobId: string) => ipcRenderer.invoke('bae-comments:list', jobId, canonicalSessionEpoch),
  add: (jobId: string, draft: unknown) => ipcRenderer.invoke('bae-comments:add', jobId, draft, canonicalSessionEpoch),
  edit: (commentId: string, text: string, mentions: string[], images: string[] | null) => ipcRenderer.invoke('bae-comments:edit', commentId, text, mentions, images, canonicalSessionEpoch),
  remove: (commentId: string) => ipcRenderer.invoke('bae-comments:delete', commentId, canonicalSessionEpoch),
  react: (commentId: string, emoji: string, on: boolean) => ipcRenderer.invoke('bae-comments:react', commentId, emoji, on, canonicalSessionEpoch),
  reactions: (commentIds: string[]) => ipcRenderer.invoke('bae-comments:reactions', commentIds, canonicalSessionEpoch),
  onChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('bae-comments:changed', listener);
    return () => ipcRenderer.removeListener('bae-comments:changed', listener);
  },
});
