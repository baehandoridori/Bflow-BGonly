import { app, BrowserWindow, clipboard, ipcMain, protocol, net, desktopCapturer, screen, shell, Notification, Tray, Menu, nativeImage, dialog, safeStorage, powerMonitor } from 'electron';
import type { MenuItemConstructorOptions } from 'electron';
import * as gcal from './googleCalendar';
import { pathToFileURL } from 'url';
import path from 'path';
import { get as httpGet } from 'node:http';
import { get as httpsGet } from 'node:https';
import fs from 'fs';
import { randomUUID } from 'node:crypto';
import {
  initSheets,
  isConnected,
  readAllMetadata,
  readCommentsForPart,
  readRevisionsFromSheets,
  setRetryNotifyCallback,
  getPendingOpsCount,
  waitForAllPendingOps,
} from './sheets';
import { uploadImage as driveUploadImage, setImageUploadUrl } from './drive-image';
import { uploadImage as storageUploadImage, deleteImage as storageDeleteImage, uploadCharacterImage as storageUploadCharacterImage } from './storage';
// v1.20.0: 사용자 폰트 IPC + bflow-font:// custom protocol
import { registerFontProtocol, registerFontIpcHandlers } from './fontIpc';
import { registerCalendarIpc, type CalendarNotificationDrain } from './calendarIpc';
import { registerCalendarReminders } from './calendarReminders';
import { registerGanttIpc } from './ganttIpc';
import { registerBackgroundIpc } from './backgroundIpc';
import { registerWorkFolderSuggestIpc } from './workFolderSuggestIpc';
import { isSharedDrivePath } from '../src/shared/sharedDrivePath';
import { createKeptEditsStore, finishKeptEditsBeforeExit, registerKeptEditsIpc } from './backgroundKeptEdits';
import { createOfficeArtFileStore, createOfficeLayoutStore, createOfficeSyncFileStore, registerOfficeArtIpc, registerOfficeLayoutIpc, registerOfficeTogetherFilesIpc } from './officeLayoutStore';
import { createOfficeActsFiles, registerOfficeActsFilesIpc } from './officeActsFiles';
import { createOfficeActsSeen } from './officeActsSeen';
import { createOfficeBoardFiles, registerOfficeBoardIpc } from './officeBoardFiles';
import { registerOfficePhotoIpc } from './officePhoto';
import { registerOfficeNotesIpc } from './officeNotesIpc';
import { setOfficeNotesSessionTokenResolver } from './officeNotesStore';
import { createOfficeLiveChannel, leaveOfficeWithWindow, registerOfficeLiveIpc, type OfficeLiveChannel } from './officeLiveChannel';
import { createCrazyChannel, registerCrazyLiveIpc, type CrazyChannel } from './crazyChannel';
import { OFFICE_REQUESTS, officeMayWrite, registerOfficeServerIpc, type OfficeServerHandle } from './officeServerIpc';
import { setOfficeServerSessionTokenResolver } from './officeServerStore';
import { createOfficeUsageStore } from './officeUsageFile';
import { closeAfterFlush, createOfficeWindows } from './officeWindow';
import { OFFICE_WINDOW_CHANGED, OFFICE_WINDOW_GET, OFFICE_WINDOW_ID } from '../src/shared/officeWindow';
import { createBackgroundStore, startBackgroundRealtime } from './backgroundStore';
import { createBaeStore, startBaeRealtime } from './bae/baeStore';
import { createBaeKeyring } from './bae/baeKeyring';
import { registerBaeIpc } from './bae/baeIpc';
import { startBaeMain } from './bae/baeMain';
import { createBaeCommentsStore, registerBaeCommentsIpc, startBaeCommentsRealtime } from './bae/baeComments';
import { uploadBackgroundImage } from './backgroundStorage';
import { readBackgroundImageFile } from './backgroundImageFile';
import { registerCalendarSubscriptionIpc } from './calendarSubscriptionIpc';
import { createCalendarSubscriptionService } from './calendarSubscriptionService';
import { setGanttSessionTokenResolver } from './ganttStore';
import { registerThreadTodoIpc } from './threadTodoIpc';
import { setThreadTodoSessionTokenResolver } from './threadTodoStore';
import { registerCommentNotificationIpc } from './commentNotificationIpc';
import { setCommentNotificationSessionTokenResolver } from './commentNotificationStore';
import {
  createIcsSubscriptionStore,
  createIcsTextFetcher,
  type IcsHttpRequest,
  type IcsHttpResponse,
} from './icsSubscriptions';
import { registerIcsSubscriptionIpc } from './icsSubscriptionIpc';
import { chunkForInQuery } from '../src/shared/postgrestPaging';
import {
  broadcastCalendarNotificationToSessionWindows,
  broadcastCommittedCalendarDeleteToWindows,
  broadcastSharedCalendarSignalToWindows,
  broadcastTrustedSharedCalendarChangeToWindows,
  isCommittedCalendarDeleteMarker,
  isSharedCalendarBroadcastSignal,
  relayIncomingCommittedCalendarDeleteToWindows,
} from './calendarWindowFanout';
import { deleteGoogleEventWithCommittedMarker } from './googleCalendarDeleteBoundary';
import { registerUserAdminIpc } from './userAdminIpc';
import { registerLegacyPrivateEventIpc } from './legacyPrivateEventIpc';
import * as calendarStore from './calendarStore';
import { PersonalTodoService } from './personalTodoService';
import type { PersonalTodoCreateInput, PersonalTodoOrderMutation, PersonalTodoPatch, CalendarTodoPatch, PersonalTodoLabelColorKey } from './personalTodoService';
import { MarketAccountService } from './marketAccountService';
import type { MarketAdminEventInput, MarketCommand } from './marketAccountService';
import { ArcadeService, arcadeExecutePayload } from './arcadeService';
import { RetakeNotificationService } from './retakeNotificationService';
import { SlackWorkflowTransport } from './slackWorkflowTransport';
import { parseBflowDeepLink, type BflowDeepLink } from '../src/shared/bflowDeepLink';
import { parseNativeNotificationJump } from '../src/shared/nativeNotificationJump';
import { validateCharacterCommentIds } from '../src/shared/characterCommentSummary';
import type { RetakeNotificationActor } from '../src/shared/retakeNotifications';
import type { ArcadeExecuteCommand, ArcadeSlackRecord } from './arcadeService';
import { getCanonicalMarketQuoteWon } from '../shared/playgroundMarketPrice.mjs';
import { PersonalTodoRecoveryJournal } from './personalTodoRecoveryJournal';
import { PersonalTodoCalendarSync, PERSONAL_TODO_GOOGLE_LINK_KEY, PERSONAL_TODO_GOOGLE_USER_KEY } from './personalTodoCalendarSync';
import type { LinkedPersonalTodoCalendarEvent, PersonalTodoCalendarAdapter } from './personalTodoCalendarSync';
import { SessionManager } from './sessionManager';
import type { RememberedAuthSession, SessionUserRecord } from './sessionManager';
import { readRememberedAuthFile, writeRememberedAuthFile } from './rememberedAuthStorage';
// v1.21.0: 자동 업데이트 시스템 (G드라이브 → 로컬 PC 본체로 swap)
import {
  runFirstInstallIfNeeded,
  scheduleUpdateCheck,
  prepareUpdate,
  readPendingUpdateInfo,
  hasPendingInstallerUpdate,
  spawnInstallerUpdateHelper,
  checkLastStartAndRollback,
  markStartSucceeded,
  type UpdateInfo,
} from './autoUpdate';
import {
  localPendingDir,
  localReadyMarker,
  localInstallerAttemptedMarker,
  localInstallerManifestPath,
  localInstallerPendingDir,
  localInstallerReadyMarker,
  localRoot,
  localSwapAttemptedMarker,
  localSwapSuppressedMarker,
} from './autoUpdate/paths';
import { formatSuppressionMarker, isStaleSwapFailureForCurrentVersion } from './autoUpdate/failurePolicy';
import { compareVersions, readManifest } from './autoUpdate/manifest';
import { resolveChildFolderPath } from './pathCreateFolder';
import { parseFileNameWBuffer, imageMimeForPath, clipboardImageFilePath } from './clipboardFiles';
import { fitWidgetPopupBounds, fitWidgetPopupSize, WIDGET_POPUP_MIN_HEIGHT, WIDGET_POPUP_MIN_WIDTH } from './widgetPopupBounds';
import { QUIT_FLUSHED_CHANNEL, waitForRendererQuitFlush } from './rendererQuitFlush';
import {
  initVacation,
  isVacationConnected,
  readVacationStatus,
  readVacationLog,
  readAllVacationEvents,
  registerVacation,
  cancelVacation,
  grantDahyu,
  readAllEmployeeNames,
  readDahyuList,
  deleteDahyu,
  getVacPendingOpsCount,
  waitForVacPendingOps,
} from './vacation';

// 앱 이름 설정 — AppData 경로에 영향
app.name = 'Bflow-BGonly';

// Chromium 성능 스위치 (app.ready 전에 호출)
app.commandLine.appendSwitch('js-flags', '--nolazy');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

// ─── 이미지 + 폰트 커스텀 프로토콜 등록 (app.ready 전에 호출 필수) ──
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'bflow-img',
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
  {
    scheme: 'drive-img',
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
  // v1.20.0: 사용자 폰트
  {
    scheme: 'bflow-font',
    privileges: { secure: true, standard: true, supportFetchAPI: true, stream: true },
  },
]);

let mainWindow: BrowserWindow | null = null;
const widgetWindows = new Map<string, BrowserWindow>();
const widgetOriginalBounds = new Map<string, Electron.Rectangle>();
const animatingWidgets = new Set<string>();
let isQuitting = false;
// 사무실 새 창(v1.169.0): 사무실은 한 번에 한 창에서만 돈다 — 새 창이 열려 있으면 그 창이 '사무실 화면'이다(electron/officeWindow.ts).
const officeWindows = createOfficeWindows<BrowserWindow>({
  main: () => mainWindow,
  tell: (open) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(OFFICE_WINDOW_CHANGED, open); },
  gone: () => { officeLive?.gone(); crazyLive?.close(); },
  handOver: () => { officeLive?.watch(null); crazyLive?.close(); },
});
let tray: Tray | null = null;
let trayFailed = false;
let lastSupabaseStatus = '연결 중...';
// Codex 리뷰 #7 P2: 렌더러 Overview/SupabaseStatusCard 가 뒤늦게 마운트되는 경우
// onStatusChange 구독으론 과거 이벤트를 못 받음 → 원본 Realtime status 를 캐시해 IPC getter 로 노출.
let currentRealtimeStatus: string = 'CONNECTING';
// Chunk 2(스플래시 2단계 부팅)에서 사용 예정
let splashWin: BrowserWindow | null = null;
// Chunk 2(스플래시 2단계 부팅)에서 사용 예정
let mainLoadedOk = false;
let loadTimeoutId: ReturnType<typeof setTimeout> | null = null;
let showTrayHintInFlight = false;
// 최근 브로드캐스트된 세션 정보 캐시 → 새로 열리는 플로팅 위젯 창에 즉시 전달
// (메인 프로세스 재시작 시 null로 초기화됨 — 메인 창이 첫 로그인 broadcast를 쏘면 다시 캐싱)
let lastKnownSession: unknown = null;
let currentUpdateInfo: UpdateInfo | null = null;
let startupUpdateContinuation: Promise<UpdateInfo | null> | null = null;
let manualUpdateCheckInFlight: Promise<UpdateInfo | null> | null = null;
const STARTUP_UPDATE_TIMEOUT_MS = 10_000;
const INSTALLER_HELPER_START_TIMEOUT_MS = 5_000;
const RUNTIME_UPDATE_CHECK_INTERVAL_MS = 5 * 60_000;
let runtimeUpdateCheckTimer: ReturnType<typeof setInterval> | null = null;
let runtimeUpdateCheckInFlight = false;
let lastNotifiedReadyVersion: string | null = null;

/** 아이콘 경로 해석: dev(electron/)와 prod(dist-electron/) + app.getAppPath() 순회 */
function resolveTrayIconPath(): string {
  const candidates = [
    path.join(__dirname, '../public/splash/opening_image_cropped.png'),
    path.join(app.getAppPath(), 'public/splash/opening_image_cropped.png'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch { /* ignore */ }
  }
  return '';
}

/** Supabase 원시 상태 → 사용자에게 보여줄 한글 라벨 */
function humanizeStatus(raw: string): string {
  switch (raw) {
    case 'SUBSCRIBED': return '실시간 연결됨';
    case 'CHANNEL_ERROR': return '재연결 중';
    case 'TIMED_OUT': return '연결 타임아웃';
    case 'CLOSED': return '연결 끊김';
    default: return raw || '연결 중...';
  }
}

/** 메인 창을 보이고 포커스. 숨김 상태면 복원.
 *  렌더러 크래시 등으로 창이 파괴된 상태에서도 createWindow()로 복구. */
function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    console.warn('[창] 메인 창이 없음 — 재생성');
    mainLoadedOk = false; // 새 로드 사이클 시작
    createWindow();        // did-finish-load 핸들러에서 자동으로 show + focus
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

/** 트레이 위젯 서브메뉴 토글 핸들러 */
function toggleWidget(widgetId: string, title: string): void {
  const existing = widgetWindows.get(widgetId);
  if (existing && !existing.isDestroyed()) {
    existing.close(); // closed 이벤트가 widgetWindows에서 제거
  } else {
    openWidgetPopup(widgetId, title);
  }
  // 메뉴 체크박스 상태 갱신
  rebuildTrayMenu();
}

function rebuildTrayMenu(): void {
  if (!tray || tray.isDestroyed()) return;
  const widgetSubmenu: MenuItemConstructorOptions[] = Object.entries(WIDGET_TITLE_MAP).map(
    ([id, title]) => ({
      label: title,
      type: 'checkbox',
      checked: widgetWindows.has(id),
      click: () => toggleWidget(id, title),
    }),
  );
  const status = lastSupabaseStatus;
  const menu = Menu.buildFromTemplate([
    { label: '열기', click: showMainWindow },
    { type: 'separator' },
    { label: '위젯', submenu: widgetSubmenu },
    { type: 'separator' },
    { label: `상태: ${status}`, enabled: false },
    { type: 'separator' },
    { label: '종료', click: () => { app.quit(); } },
  ]);
  tray.setContextMenu(menu);
  tray.setToolTip(`B flow • ${status}`);
}

async function showTrayHintOnce(): Promise<void> {
  if (showTrayHintInFlight) return;
  showTrayHintInFlight = true;
  try {
    const state = await readAppState();
    if (state.trayFirstMinimizeSeen) return;

    let shown = false;
    if (Notification.isSupported()) {
      try {
        new Notification({
          title: 'B flow',
          body: '트레이로 숨겨졌습니다. 트레이 아이콘 우클릭 → 종료로 완전히 닫을 수 있습니다.',
        }).show();
        shown = true;
      } catch { /* ignore */ }
    }

    if (!shown && tray && !tray.isDestroyed() && process.platform === 'win32') {
      try {
        tray.displayBalloon({
          title: 'B flow',
          content: '트레이에 숨겨졌습니다. 트레이 메뉴 종료로 완전히 닫을 수 있습니다.',
        });
        shown = true;
      } catch (err) {
        console.warn('[트레이] displayBalloon 실패 — 조용히 폴백 없이 진행:', err);
      }
    }

    if (shown) {
      await writeAppState({ trayFirstMinimizeSeen: true });
    }
  } finally {
    showTrayHintInFlight = false;
  }
}

function resolveSplashHtmlPath(): string {
  const candidates = [
    path.join(__dirname, '../public/splash/splash.html'),
    path.join(app.getAppPath(), 'public/splash/splash.html'),
  ];
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return p; } catch {/* ignore */}
  }
  return '';
}

function createSplashWindow(): void {
  const htmlPath = resolveSplashHtmlPath();
  if (!htmlPath) {
    console.warn('[스플래시] HTML 파일을 찾지 못함 — 스플래시 생략');
    return;
  }
  splashWin = new BrowserWindow({
    width: 360,
    height: 360,
    frame: false,
    transparent: true,
    // v1.30.1 (한솔 보고 2026-05-23): AOT 해제 — 다른 앱 위에 항상 떠 있어서
    //   사용자가 거슬려했음. 그 외 안전장치(closable false, frame false 등)는 유지.
    alwaysOnTop: false,
    resizable: false,
    skipTaskbar: true,
    closable: false, // 사용자가 닫지 못하게 (좀비 방지)
    show: true,
    backgroundColor: '#00000000',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  splashWin.loadFile(htmlPath).catch((err) => {
    console.error('[스플래시] loadFile 실패:', err);
  });
}

function setSplashStatus(title: string, detail = ''): void {
  if (!splashWin || splashWin.isDestroyed()) return;
  const script = `window.__setBflowSplashStatus?.(${JSON.stringify(title)}, ${JSON.stringify(detail)});`;
  const send = () => {
    if (!splashWin || splashWin.isDestroyed()) return;
    splashWin.webContents.executeJavaScript(script).catch(() => { /* splash status is best effort */ });
  };
  if (splashWin.webContents.isLoading()) {
    splashWin.webContents.once('did-finish-load', send);
  } else {
    send();
  }
}

function closeSplash(): void {
  if (splashWin && !splashWin.isDestroyed()) {
    // closable:false 창은 close() 거부 → destroy() 사용
    // destroy()가 Windows 특정 엣지 케이스에서 throw 가능 → try/catch로 방어
    try {
      splashWin.destroy();
    } catch (err) {
      console.error('[스플래시] destroy 실패 — 무시하고 진행:', err);
    }
  }
  splashWin = null;
}

function publishUpdateInfo(info: UpdateInfo | null): void {
  // v1.23.1 (#4): up-to-date 상태에서도 release notes 보존 — 사용자가 모달에서 이전 버전 history 볼 수 있어야 함.
  //   기존: up-to-date → currentUpdateInfo=null → 모달 진입 시 createFallbackUpdateInfo() 의 빈 releaseNotes 사용 → 토글 버튼도 안 뜸.
  //   변경: up-to-date 도 그대로 보존. Sidebar/Modal 의 hasRemoteUpdate 등은 status 자체로 판단하므로 회귀 X.
  currentUpdateInfo = info;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update:state', currentUpdateInfo);
  }
}

function notifyUpdateReady(info: UpdateInfo): void {
  publishUpdateInfo(info);
  if (lastNotifiedReadyVersion === info.latestVersion) return;
  lastNotifiedReadyVersion = info.latestVersion;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update:ready', info.latestVersion, info);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForInstallerHelperStart(timeoutMs = INSTALLER_HELPER_START_TIMEOUT_MS): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(localInstallerAttemptedMarker())) return true;
    await sleep(120);
  }
  console.warn(`[autoUpdate] installer helper start marker timeout (${timeoutMs}ms)`);
  return false;
}

async function writeSwapAttemptedMarker(): Promise<void> {
  try {
    await fs.promises.mkdir(localRoot(), { recursive: true });
    await fs.promises.writeFile(localSwapAttemptedMarker(), new Date().toISOString() + '\n', 'utf-8');
  } catch (err) {
    console.warn('[autoUpdate] .swap-attempted 마커 작성 실패 (무시):', err);
  }
}

function splashTextForUpdate(info: UpdateInfo): { title: string; detail: string } {
  switch (info.status) {
    case 'available':
      return { title: `새 버전 v${info.latestVersion} 확인됨`, detail: '앱을 열기 전에 먼저 준비하고 있습니다.' };
    case 'downloading':
      return { title: `새 버전 v${info.latestVersion} 준비 중`, detail: '최대 10초까지만 기다린 뒤 오래 걸리면 현재 버전으로 엽니다.' };
    case 'ready':
      return { title: `새 버전 v${info.latestVersion} 준비 완료`, detail: '업데이트 설치 창을 열 준비가 끝났습니다.' };
    case 'applying':
      return { title: `새 버전 v${info.latestVersion} 적용 중`, detail: '앱이 잠시 닫히고 설치 진행 창이 표시됩니다.' };
    case 'failed':
      return { title: '현재 버전으로 여는 중', detail: info.message ?? '업데이트 준비가 끝나지 않아 현재 버전으로 먼저 엽니다.' };
    default:
      return { title: '현재 버전으로 여는 중', detail: '' };
  }
}

async function runStartupUpdateGate(): Promise<boolean> {
  setSplashStatus('업데이트 확인 중', '새 버전이 있으면 최대 10초 안에서 먼저 준비합니다.');
  let lastStartupUpdateInfo: UpdateInfo | null = null;
  const updatePromise = prepareUpdate((info) => {
    lastStartupUpdateInfo = info;
    const text = splashTextForUpdate(info);
    setSplashStatus(text.title, text.detail);
    publishUpdateInfo(info);
  }).catch((err) => {
    console.warn('[autoUpdate] startup update gate 실패 — 현재 버전으로 계속 실행:', err);
    if (lastStartupUpdateInfo && lastStartupUpdateInfo.status !== 'up-to-date') {
      const failedInfo: UpdateInfo = {
        ...lastStartupUpdateInfo,
        status: 'failed',
        ready: false,
        message: '업데이트 준비 중 문제가 있어 현재 버전으로 먼저 엽니다. 앱 안에서 다시 시도 상태를 확인할 수 있습니다.',
      };
      const text = splashTextForUpdate(failedInfo);
      setSplashStatus(text.title, text.detail);
      publishUpdateInfo(failedInfo);
      return failedInfo;
    }
    setSplashStatus('현재 버전으로 여는 중', '업데이트 확인 중 문제가 있어 현재 버전으로 먼저 엽니다.');
    publishUpdateInfo(null);
    return null;
  });
  startupUpdateContinuation = updatePromise;

  const timeout = new Promise<'timeout'>((resolve) => {
    setTimeout(() => resolve('timeout'), STARTUP_UPDATE_TIMEOUT_MS);
  });
  const result = await Promise.race([updatePromise, timeout]);

  if (result === 'timeout') {
    setSplashStatus('현재 버전으로 여는 중', '업데이트 준비가 계속 진행되면 앱 안에서 알려드립니다.');
    return false;
  }

  startupUpdateContinuation = null;
  if (result?.ready) {
    const applyingInfo: UpdateInfo = {
      ...result,
      status: 'applying',
      message: '업데이트 설치 창을 열고 있습니다. 설치가 끝나면 최신 버전으로 열립니다.',
    };
    publishUpdateInfo(applyingInfo);
    const text = splashTextForUpdate(applyingInfo);
    setSplashStatus(text.title, text.detail);
    spawnInstallerUpdateHelper({ relaunch: true });
    console.log(`[autoUpdate] startup installer helper spawned (relaunch=true, version=${result.latestVersion})`);
    if (!await waitForInstallerHelperStart()) {
      const failedInfo: UpdateInfo = {
        ...result,
        status: 'failed',
        ready: false,
        message: '업데이트 설치 helper가 시작 확인을 남기지 못해 현재 버전으로 먼저 엽니다. 버전 버튼에서 다시 확인할 수 있습니다.',
      };
      publishUpdateInfo(failedInfo);
      const failedText = splashTextForUpdate(failedInfo);
      setSplashStatus(failedText.title, failedText.detail);
      return false;
    }
    isQuitting = true;
    app.exit(0);
    return true;
  }

  // v1.23.1 (#4): up-to-date 도 보존 (release notes 사용자에게 보여야 함)
  publishUpdateInfo(result ?? null);
  return false;
}

function startRuntimeUpdateChecks(
  onReady: (info: UpdateInfo) => void,
  onState: (info: UpdateInfo) => void,
): void {
  if (runtimeUpdateCheckTimer) return;
  runtimeUpdateCheckTimer = setInterval(() => {
    if (runtimeUpdateCheckInFlight) return;
    runtimeUpdateCheckInFlight = true;
    scheduleUpdateCheck(onReady, onState)
      .catch((err) => console.warn('[autoUpdate] 주기 체크 실패:', err))
      .finally(() => {
        runtimeUpdateCheckInFlight = false;
      });
  }, RUNTIME_UPDATE_CHECK_INTERVAL_MS);
}

function createTray(): void {
  try {
    const iconPath = resolveTrayIconPath();
    // 아이콘 파일을 실제로 찾지 못했으면 → 보이지 않는 트레이로 이어져
    // "앱이 사라진 것처럼" 보일 위험. 트레이 실패로 간주해 창 X = 실제 종료로 폴백.
    if (!iconPath) {
      console.error('[트레이] 아이콘 파일을 찾지 못함 — 트레이 없이 실행 (창 X = 실제 종료)');
      tray = null;
      trayFailed = true;
      return;
    }
    let image = nativeImage.createFromPath(iconPath);
    if (image.isEmpty()) {
      // 파일은 존재하지만 디코딩 실패 → 역시 보이지 않는 트레이 위험
      console.error('[트레이] 아이콘 디코딩 실패 — 트레이 없이 실행 (창 X = 실제 종료):', iconPath);
      tray = null;
      trayFailed = true;
      return;
    }
    image = image.resize({ width: 16, height: 16 });
    tray = new Tray(image);
    tray.setToolTip('B flow');
    tray.on('click', showMainWindow);
    tray.on('double-click', showMainWindow);
    rebuildTrayMenu();
  } catch (err) {
    console.error('[트레이] 생성 실패 — 트레이 없이 실행 (창 X = 실제 종료):', err);
    tray = null;
    trayFailed = true;
  }
}

// ─── 위젯 위치 영속화 (Phase 0-6) ─────────────────────────────
const WIDGET_POS_FILE = 'widget-positions.json';

interface SavedWidgetState {
  x: number; y: number; width: number; height: number;
  opacity: number; alwaysOnTop: boolean;
  title?: string;
  // 위젯 query string용 부가 파라미터 (예: EP 위젯의 ?ep=1).
  // 재실행 시 유실 방지를 위해 함께 영속화. optional이라 구버전 파일과 호환.
  extra?: Record<string, string>;
  /**
   * 위젯이 "현재 열림" 상태인지. false/undefined 면 자동 복원 대상 아님.
   * - 사용자가 위젯 창의 X 를 누르면 false 로 갱신 (위치·크기는 유지해 다음에 다시 열 때 그 자리에 뜨도록)
   * - 위젯 팝업을 여는 IPC 호출 시 true 로 갱신
   */
  isOpen?: boolean;
}

// 위젯 ID → 제목 매핑 (자동 복원 시 title 미저장 파일 호환용)
const WIDGET_TITLE_MAP: Record<string, string> = {
  'overall-progress': '전체 진행률',
  'stage-bars': '단계별 진행률',
  'assignee-cards': '담당자별 현황',
  'episode-summary': '에피소드 요약',
  'dept-comparison': '부서별 비교',
};

const widgetPositionCache = new Map<string, SavedWidgetState>();
let positionSaveTimer: ReturnType<typeof setTimeout> | null = null;

function loadWidgetPositions(): void {
  try {
    const filePath = path.join(getDataPath(), WIDGET_POS_FILE);
    const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (data && typeof data === 'object') {
      for (const [id, state] of Object.entries(data)) {
        widgetPositionCache.set(id, state as SavedWidgetState);
      }
    }
  } catch { /* 파일 없음 — 무시 */ }
}

function saveWidgetPositionsDebounced(): void {
  if (positionSaveTimer) clearTimeout(positionSaveTimer);
  positionSaveTimer = setTimeout(() => {
    const obj: Record<string, SavedWidgetState> = {};
    for (const [id, state] of widgetPositionCache) obj[id] = state;
    try {
      const dirPath = getDataPath();
      ensureDir(dirPath);
      fs.writeFileSync(path.join(dirPath, WIDGET_POS_FILE), JSON.stringify(obj, null, 2), 'utf-8');
    } catch (err) {
      console.error('[위젯 위치] 저장 실패:', err);
    }
  }, 500);
}

function saveWidgetPositionsSync(): void {
  if (positionSaveTimer) {
    clearTimeout(positionSaveTimer);
    positionSaveTimer = null;
  }
  const obj: Record<string, SavedWidgetState> = {};
  for (const [id, state] of widgetPositionCache) obj[id] = state;
  try {
    const dirPath = getDataPath();
    ensureDir(dirPath);
    fs.writeFileSync(path.join(dirPath, WIDGET_POS_FILE), JSON.stringify(obj, null, 2), 'utf-8');
  } catch (err) {
    console.error('[위젯 위치] 동기 저장 실패:', err);
  }
}

// ─── 독 스태킹 관리 ─────────────────────────────────────────
const dockedWidgetIds: string[] = [];          // 독에 쌓인 순서
let expandedDockWidgetId: string | null = null; // 현재 호버 확장 중인 위젯

const DOCK_ITEM_W = 140;
const DOCK_ITEM_H = 36;
const DOCK_GAP = 6;
const DOCK_MARGIN = 20;

/** 독 스택에서 index 번째 위치 (아래→위로 쌓임) */
function getDockPosition(index: number): { x: number; y: number; width: number; height: number } {
  const display = screen.getPrimaryDisplay();
  const wa = display.workArea;
  return {
    x: wa.x + wa.width - DOCK_ITEM_W - DOCK_MARGIN,
    y: wa.y + wa.height - DOCK_ITEM_H - DOCK_MARGIN - index * (DOCK_ITEM_H + DOCK_GAP),
    width: DOCK_ITEM_W,
    height: DOCK_ITEM_H,
  };
}

/** 모든 독 위젯을 스택 위치로 재배치 (확장 중인 위젯 제외) */
function repositionAllDocked(excludeWidgetId?: string): void {
  for (let i = 0; i < dockedWidgetIds.length; i++) {
    const wid = dockedWidgetIds[i];
    if (wid === excludeWidgetId) continue;
    const win = widgetWindows.get(wid);
    if (!win || win.isDestroyed()) continue;
    const pos = getDockPosition(i);
    win.setBounds(pos);
  }
}

// ─── 위젯 윈도우 애니메이션 (CSS 기반 — setBounds 루프 대신 단일 스냅) ─────
// iOS 스타일: CSS가 시각 전환을 담당, 네이티브 setBounds는 1회만 호출
// → 프레임 드롭 완전 제거 (setBounds 루프가 Windows에서 스터터링 유발)

/** 딜레이 유틸 */
function delay(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

/**
 * 윈도우 바운드를 부드럽게 애니메이션 (easeInOut 커브)
 * CSS transition은 윈도우 크기/위치에 적용 불가 → 네이티브 setBounds 보간
 */
function animateBounds(
  win: BrowserWindow,
  from: Electron.Rectangle,
  to: Electron.Rectangle,
  duration: number,
  widgetId: string,
): Promise<void> {
  return new Promise((resolve) => {
    animatingWidgets.add(widgetId);
    const startTime = Date.now();
    const FPS = 60;
    const interval = Math.round(1000 / FPS);

    // easeInOutCubic
    const ease = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    const lerp = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);

    const timer = setInterval(() => {
      if (win.isDestroyed()) {
        clearInterval(timer);
        animatingWidgets.delete(widgetId);
        resolve();
        return;
      }

      const elapsed = Date.now() - startTime;
      const raw = Math.min(elapsed / duration, 1);
      const t = ease(raw);

      win.setBounds({
        x: lerp(from.x, to.x, t),
        y: lerp(from.y, to.y, t),
        width: lerp(from.width, to.width, t),
        height: lerp(from.height, to.height, t),
      });

      if (raw >= 1) {
        clearInterval(timer);
        animatingWidgets.delete(widgetId);
        resolve();
      }
    }, interval);
  });
}

/** 모든 윈도우(메인 + 위젯 팝업)에 sheet:changed 이벤트 브로드캐스트 (delta 페이로드 포함) */
function broadcastDataChanged(excludeWebContentsId?: number, delta?: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.webContents.id !== excludeWebContentsId) {
      mainWindow.webContents.send('data:changed', delta);
    }
  }
  for (const [, win] of widgetWindows) {
    if (!win.isDestroyed() && win.webContents.id !== excludeWebContentsId) {
      win.webContents.send('data:changed', delta);
    }
  }
}

/** 스냅샷 릴레이: 보낸 창 제외 모든 창에 전체 데이터 전달 */
function broadcastSnapshotRelay(excludeWebContentsId: number, data: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.webContents.id !== excludeWebContentsId) {
      mainWindow.webContents.send('sheet:snapshot-relay', data);
    }
  }
  for (const [, win] of widgetWindows) {
    if (!win.isDestroyed() && win.webContents.id !== excludeWebContentsId) {
      win.webContents.send('sheet:snapshot-relay', data);
    }
  }
}

/** 메인 창 + 모든 위젯 창에 동일 이벤트 push (optional: 송신자 제외) */
function broadcastToAllWindows(
  channel: string,
  payload?: unknown,
  excludeSenderId?: number,
): void {
  if (
    mainWindow &&
    !mainWindow.isDestroyed() &&
    mainWindow.webContents.id !== excludeSenderId
  ) {
    mainWindow.webContents.send(channel, payload);
  }
  for (const win of widgetWindows.values()) {
    if (!win.isDestroyed() && win.webContents.id !== excludeSenderId) {
      win.webContents.send(channel, payload);
    }
  }
}

// ─── 유틸리티 ─────────────────────────────────────────────────

function getDataPath(): string {
  return app.getPath('userData');
}

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function getAppRoot(): string {
  if (app.isPackaged) {
    return path.dirname(app.getPath('exe'));
  }
  // 개발 모드: 딥링크로 앱이 시작되면 cwd가 C:\WINDOWS\system32가 될 수 있으므로
  // __dirname 기준으로 프로젝트 루트를 찾는다 (electron/ → 상위)
  return path.resolve(__dirname, '..');
}

// ─── 윈도우 생성 ──────────────────────────────────────────────

// ─── 메인 창 bounds 저장/복원 ─────────────────────────
interface StoredMainWindowBounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
  isMaximized?: boolean;
  isFullScreen?: boolean;
}

let cachedMainWindowBounds: StoredMainWindowBounds | null = null;
let saveMainWindowBoundsTimer: ReturnType<typeof setTimeout> | null = null;

async function loadMainWindowBounds(): Promise<StoredMainWindowBounds | null> {
  try {
    const state = await readAppState();
    const b = state.mainWindowBounds as StoredMainWindowBounds | undefined;
    if (!b) return null;
    // 크기 sanity
    if (b.width < 300 || b.height < 200 || b.width > 10000 || b.height > 10000) return null;
    // 위치가 있으면 off-screen 검증 — 중심점과 제목줄(창 위쪽 가운데)이 어느 display 작업영역 안에 있어야 함.
    // 제목줄이 화면 위로 나가 있으면 최소화 · 최대화 · 닫기 단추가 안 보인다 (모니터 배치가 바뀐 PC, 2026-11-27).
    if (typeof b.x === 'number' && typeof b.y === 'number') {
      const cx = b.x + b.width / 2;
      const cy = b.y + b.height / 2;
      const ty = b.y + 12;
      const pointIn = (px: number, py: number) => screen.getAllDisplays().some((d) => {
        const { x, y, width, height } = d.workArea;
        return px >= x && px <= x + width && py >= y && py <= y + height;
      });
      const inside = pointIn(cx, cy) && pointIn(cx, ty);
      if (!inside) {
        // 위치는 포기하고 크기와 최대화 상태만 유지
        return { width: b.width, height: b.height, isMaximized: b.isMaximized, isFullScreen: b.isFullScreen };
      }
    }
    return b;
  } catch {
    return null;
  }
}

async function preloadMainWindowBounds(): Promise<void> {
  cachedMainWindowBounds = await loadMainWindowBounds();
}

function scheduleSaveMainWindowBounds(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (saveMainWindowBoundsTimer) clearTimeout(saveMainWindowBoundsTimer);
  saveMainWindowBoundsTimer = setTimeout(() => {
    saveMainWindowBoundsTimer = null;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const isMaximized = mainWindow.isMaximized();
    const isFullScreen = mainWindow.isFullScreen();
    // maximize/fullscreen 상태의 "복원 크기" 저장 — 다음 실행 때 창을 원래 크기로 기억.
    // 전체 화면은 기억하지 않는다 (시작 때 되살리지 않음, createWindow). 전체 화면 동안은 최대화 여부를 앞서 기억한 대로 둔다.
    const raw = isMaximized || isFullScreen ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    const payload: StoredMainWindowBounds = {
      x: raw.x, y: raw.y, width: raw.width, height: raw.height,
      isMaximized: isFullScreen ? cachedMainWindowBounds?.isMaximized === true : isMaximized,
      isFullScreen: false,
    };
    if (!isFullScreen) cachedMainWindowBounds = payload;
    writeAppState({ mainWindowBounds: payload }).catch((err) =>
      console.warn('[window-bounds] 저장 실패:', err));
  }, 500);
}

function createWindow(): void {
  const b = cachedMainWindowBounds;
  mainWindow = new BrowserWindow({
    x: b?.x,
    y: b?.y,
    width: b?.width ?? 1400,
    height: b?.height ?? 900,
    minWidth: 800,
    minHeight: 600,
    title: 'B flow',
    backgroundColor: '#0F1117',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const windowForPlaygroundBack = mainWindow;
  const handlePlaygroundAppCommand = (_event: Electron.Event, command: string) => {
    if (command !== 'browser-backward') return;
    if (!windowForPlaygroundBack.isDestroyed()) {
      windowForPlaygroundBack.webContents.send('playground:native-back');
    }
  };
  windowForPlaygroundBack.on('app-command', handlePlaygroundAppCommand);
  windowForPlaygroundBack.once('closed', () => {
    windowForPlaygroundBack.removeListener('app-command', handlePlaygroundAppCommand);
  });

  // 저장된 최대화 상태 복원. 전체 화면은 되살리지 않는다 (창 단추가 없는 채로 켜져서 나갈 길을 모르게 된다 — 2026-11-27).
  // 예전 버전이 '전체 화면'으로 기억해 둔 PC 는 대신 최대화로 연다 (보던 크기와 가깝게).
  if (b?.isMaximized || b?.isFullScreen) mainWindow.maximize();

  // bounds 변경 시 디바운스(500ms) 저장 — 디스크 I/O 최소화
  mainWindow.on('resize', scheduleSaveMainWindowBounds);
  mainWindow.on('move', scheduleSaveMainWindowBounds);
  mainWindow.on('maximize', scheduleSaveMainWindowBounds);
  mainWindow.on('unmaximize', scheduleSaveMainWindowBounds);
  mainWindow.on('enter-full-screen', scheduleSaveMainWindowBounds);
  mainWindow.on('leave-full-screen', scheduleSaveMainWindowBounds);

  bindDeepLinkWindow(mainWindow);
  const officeWindow = mainWindow;
  // 본 창의 화면이 사라질 때 통로를 떼는 것은 본 창이 사무실 화면일 때만이다(사무실 새 창이 열려 있으면 그 창의 것이다).
  leaveOfficeWithWindow(officeWindow, () => mainWindow === officeWindow && officeWindows.mainIsScreen(officeWindow), () => { officeLive?.gone(); crazyLive?.close(); });
  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // 메인 로드 완료 → 스플래시 닫고 메인 창 show
  mainWindow.webContents.once('did-finish-load', () => {
    if (isQuitting) return; // 타임아웃으로 이미 종료 중
    mainLoadedOk = true;
    if (loadTimeoutId) {
      clearTimeout(loadTimeoutId); // Task 2.4에서 설정한 타임아웃 해제
      loadTimeoutId = null;
    }
    closeSplash();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
    try { console.timeEnd('splash-to-main'); } catch {/* 이미 종료됨 */}

    // ★ 자동 업데이트:
    //   1) 정상 시작 표시 (자가 검증 마커 삭제)
    //   2) v1.22.5: 5s → 즉시 (한솔: "토스트가 좀 늦게 떠"). manifest 비교는 G드라이브
    //      manifest.json (수백 byte) read 한 번이라 매우 가벼움. fetch는 어차피 비동기
    //      백그라운드 진행이라 메인 창 사용성에 영향 X.
    //   ★ v1.26.x dev 가드: dev 모드(app.isPackaged === false)에선 백그라운드 체크/
    //      installer spawn 모두 건너뜀 — G드라이브 prod manifest 와 어긋날 때 dev 앱이
    //      prod installer 로 교체되는 사고 방지.
    markStartSucceeded().catch(() => { /* noop */ });
    if (currentUpdateInfo && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update:state', currentUpdateInfo);
    }
    if (app.isPackaged) {
      const handleUpdateReady = (info: UpdateInfo) => {
        // installer 다운로드 + .ready 마커 작성 완료 → renderer에 토스트 띄우기 신호.
        // 사용자가 "지금 업데이트" 클릭 시 update:apply-now → installer helper → 최신 버전으로 열림.
        notifyUpdateReady(info);
      };
      const handleUpdateState = (info: UpdateInfo) => {
        publishUpdateInfo(info);
      };
      if (startupUpdateContinuation) {
        const pendingStartupCheck = startupUpdateContinuation;
        pendingStartupCheck
          .then((info) => {
            if (!info || isQuitting) return;
            if (info.ready) notifyUpdateReady(info);
            else publishUpdateInfo(info);
          })
          .catch((err) => console.warn('[autoUpdate] startup continuation 실패:', err))
          .finally(() => {
            if (startupUpdateContinuation === pendingStartupCheck) startupUpdateContinuation = null;
            startRuntimeUpdateChecks(handleUpdateReady, handleUpdateState);
          });
      } else {
        scheduleUpdateCheck(handleUpdateReady, handleUpdateState)
          .catch((err) => console.warn('[autoUpdate] 체크 실패:', err))
          .finally(() => {
            startRuntimeUpdateChecks(handleUpdateReady, handleUpdateState);
          });
      }
    }
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting && !trayFailed) {
      e.preventDefault();
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
      showTrayHintOnce().catch(() => {/* ignore */});
      return;
    }
    // isQuitting === true || trayFailed === true인 경우 기본 동작 허용
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ─── IPC 핸들러: 사용자 파일 (base64 인코딩 JSON) ────────────

function getUsersFilePath(): string {
  // userData 경로 사용 — portable 빌드는 app.getPath('exe')가 매 실행마다
  // 임시 압축해제 폴더를 반환해 users.dat 이 소실됨. userData 는 고정.
  return path.join(getDataPath(), 'users.dat');
}

function getAppStateFilePath(): string {
  return path.join(getDataPath(), 'app-state.json');
}

async function readAppState(): Promise<Record<string, unknown>> {
  try {
    const raw = await fs.promises.readFile(getAppStateFilePath(), 'utf-8');
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function writeAppState(patch: Record<string, unknown>): Promise<void> {
  const prev = await readAppState();
  const next = { ...prev, ...patch };
  ensureDir(path.dirname(getAppStateFilePath()));
  await fs.promises.writeFile(getAppStateFilePath(), JSON.stringify(next, null, 2), 'utf-8');
}

// Codex 리뷰 #3 P1: users.dat 경로를 getAppRoot() → userData 로 바꾸면서
// 기존 로컬 파일이 보이지 않게 됨. 업그레이드 사용자의 로컬 사용자 목록 보존 위해
// 최초 접근 시 한 번만 legacy(getAppRoot()/users.dat) → userData/users.dat 로 복사.
let usersFileMigrationChecked = false;
function migrateLegacyUsersFileIfNeeded(): void {
  if (usersFileMigrationChecked) return;
  usersFileMigrationChecked = true;
  const newPath = getUsersFilePath();
  if (fs.existsSync(newPath)) return; // 이미 userData 쪽에 있으면 migration 불필요
  const legacyPath = path.join(getAppRoot(), 'users.dat');
  if (!fs.existsSync(legacyPath)) return; // 레거시 파일도 없으면 생략
  try {
    ensureDir(path.dirname(newPath));
    fs.copyFileSync(legacyPath, newPath);
    console.log('[users] 레거시 users.dat 를 userData 로 마이그레이션 (롤백 대비 원본 유지)');
  } catch (err) {
    console.warn('[users] 레거시 users.dat 마이그레이션 실패:', err);
  }
}

// v1.22.1: 자동 업데이트 토스트 — 사용자가 "지금 재시작" 클릭 시 호출.
//
// v1.22.14: directory swap 대신 로컬에 받아둔 NSIS installer를 앱 종료 후 실행한다.
// renderer에는 먼저 applying 상태를 보내고, before-quit hook이 installer helper를 띄운다.
// 일반 종료는 설치 파일을 pending 상태로 남겨 다음 앱 실행 시 startup gate가 자동 적용한다.
//
// Codex 1차 P2 (v1.22.1): one-shot guard. relaunch 예약은 한 종료 사이클당 한 번만.
let updateRelaunchScheduled = false;
ipcMain.handle('update:get-state', () => currentUpdateInfo);

async function runManualUpdateCheck(): Promise<UpdateInfo | null> {
  if (manualUpdateCheckInFlight) return manualUpdateCheckInFlight;

  manualUpdateCheckInFlight = (async () => {
    const info = await prepareUpdate((state) => {
      publishUpdateInfo(state);
    });
    if (info?.ready) {
      notifyUpdateReady(info);
    } else {
      // v1.23.1 (#4): up-to-date 도 보존 (release notes 사용자에게 보여야 함)
      publishUpdateInfo(info ?? null);
    }
    return info;
  })();

  try {
    return await manualUpdateCheckInFlight;
  } catch (err) {
    console.warn('[autoUpdate] manual check 실패:', err);
    const failedInfo: UpdateInfo = {
      status: 'failed',
      currentVersion: app.getVersion(),
      latestVersion: app.getVersion(),
      buildAt: '',
      ready: false,
      releaseNotes: [],
      message: '업데이트 상태를 새로 확인하지 못했습니다. 잠시 후 다시 시도해주세요.',
    };
    publishUpdateInfo(failedInfo);
    return failedInfo;
  } finally {
    manualUpdateCheckInFlight = null;
  }
}

ipcMain.handle('update:check-now', () => runManualUpdateCheck());

/**
 * v1.44.2 — '자동 중단' 상태 수동 복구.
 *
 * 이전 업데이트 적용 실패로 `.swap-suppressed`(content=own version)가 남으면 checker가 같은
 * 버전에선 fetch를 skip한다(suppressed). 이 상태는 다른 버전을 직접 설치하기 전엔
 * 자동으로 풀리지 않아, 비개발자 사용자가 앱 안에서 빠져나올 길이 없었다. (v1.149.1부터는
 * 실패한 새 버전도 적어 두어 배포 쪽이 더 새 버전을 내놓으면 저절로 한 번 더 시도한다 — 예전
 * 형식 표시와 같은 새 버전은 그대로 멈춘다.) 이 핸들러는
 * 사용자가 '다시 시도'를 눌렀을 때 suppression/attempted 흔적을 지우고 즉시 재확인하여
 * 자동 업데이트를 재개시킨다. (installer-pending stale 잔여물은 prepareUpdate의 fresh
 * download 경로가 정리하므로 별도 처리 불필요.)
 */
ipcMain.handle('update:retry', async () => {
  // 실패했던 stale installer-pending을 먼저 비운다. 정리에 성공해야만 suppression을 풀고
  // 새 버전을 다시 받는다.
  // - 지우지 않으면 prepareUpdate가 readPendingUpdateInfo에서 기존 ready pending을 먼저
  //   반환해, 실패 원인이던 같은 installer를 그대로 재사용/재예약한다 (Codex 1·3차 P2).
  // - pending 정리가 실패하면(파일 잠김 등) suppression을 그대로 두고 사용자에게 안내한다.
  //   이때 .installer-attempted도 유지되어(헬퍼 가드) 다음 시작 시 stale을 다시 정리한다 (Codex 2차 P2).
  const pendingCleared = await cleanupInstallerPendingAndAttemptedMarker();
  if (!pendingCleared) {
    const own = app.getVersion();
    const info: UpdateInfo = {
      status: 'failed',
      currentVersion: own,
      latestVersion: own,
      buildAt: '',
      ready: false,
      releaseNotes: [],
      message: '받아둔 설치 파일을 정리하지 못했어요. 다른 프로그램이 잡고 있을 수 있으니, 잠시 후 다시 시도하거나 안내대로 설치 파일을 직접 실행해 주세요.',
    };
    publishUpdateInfo(info);
    return info;
  }
  try {
    await fs.promises.rm(localSwapSuppressedMarker(), { force: true });
  } catch (err) {
    console.warn('[autoUpdate] retry: suppression marker 정리 실패 (무시):', err);
  }
  return runManualUpdateCheck();
});

ipcMain.handle('update:apply-now', async () => {
  if (updateRelaunchScheduled) return;
  updateRelaunchScheduled = true;
  const readyInfo = await readPendingUpdateInfo().catch(() => null);
  if (readyInfo) {
    publishUpdateInfo({
      ...readyInfo,
      status: 'applying',
      message: '업데이트 설치 창을 여는 중입니다. 앱이 잠시 후 닫힙니다.',
    });
  }
  setTimeout(() => app.quit(), 650);
});

ipcMain.handle('users:read', () => {
  migrateLegacyUsersFileIfNeeded();
  const filePath = getUsersFilePath();
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, { encoding: 'utf-8' });
    const json = Buffer.from(raw, 'base64').toString('utf-8');
    const parsed = JSON.parse(json) as { users?: SessionUserRecord[] };
    return { users: (parsed.users ?? []).map(sanitizePublicUser) };
  } catch {
    return null;
  }
});

ipcMain.handle('users:create', (_event, input: { name: string; slackId: string; hireDate?: string; birthday?: string }) => {
  const users = readLocalUsersForSession();
  const created: SessionUserRecord = {
    id: randomUUID(), name: input.name.trim(), slackId: input.slackId.trim(), password: '1234',
    hireDate: input.hireDate || '', birthday: input.birthday || '', role: 'user',
    isInitialPassword: true, createdAt: new Date().toISOString(),
  };
  writeLocalUsersForSession([...users, created]);
  return sanitizePublicUser(created);
});

ipcMain.handle('users:delete', (_event, userId: string) => {
  writeLocalUsersForSession(readLocalUsersForSession().filter((user) => user.id !== userId));
});

// ─── IPC 핸들러: 설정 ────────────────────────────────────────

ipcMain.handle('settings:get-path', () => getDataPath());

// 외부 URL 을 기본 브라우저로 열기 (메모 링크)
ipcMain.handle('shell:open-external', async (_event, url: string) => {
  try {
    if (typeof url !== 'string' || !/^(https?:|mailto:|tel:)/i.test(url)) {
      return { ok: false, error: 'invalid url' };
    }
    await shell.openExternal(url);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
});

// 파일탐색기에서 경로 열기
ipcMain.handle('shell:show-item', async (_event, filePath: string) => {
  try {
    // 파일이면 해당 파일 선택 상태로 폴더 열기, 폴더면 폴더 열기
    if (fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    } else {
      // 존재하지 않으면 상위 폴더 열기 시도
      const dir = path.dirname(filePath);
      if (fs.existsSync(dir)) {
        shell.openPath(dir);
      }
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
});

ipcMain.handle('shell:open-path', async (_event, targetPath: string) => {
  try {
    if (typeof targetPath !== 'string' || !targetPath.trim()) {
      return { ok: false, error: 'empty path' };
    }
    const error = await shell.openPath(targetPath.trim());
    return error ? { ok: false, error } : { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
});

ipcMain.handle('path:choose-folder', async () => {
  const result = await dialog.showOpenDialog({ properties: ['openDirectory'] });
  if (result.canceled) return null;
  return result.filePaths[0] ?? null;
});

ipcMain.handle('path:choose-file', async () => {
  const result = await dialog.showOpenDialog({ properties: ['openFile'] });
  if (result.canceled) return null;
  return result.filePaths[0] ?? null;
});

ipcMain.handle('path:create-folder', async (_event, parentPath: string, folderName: string) => {
  try {
    if (typeof parentPath !== 'string' || !parentPath.trim()) {
      return { ok: false, code: 'parent-missing', error: 'parent path is empty' };
    }

    const resolved = resolveChildFolderPath(parentPath, folderName);
    if (!resolved) {
      return { ok: false, code: 'invalid-name', error: 'folder name is invalid' };
    }

    let parentStat: fs.Stats;
    try {
      parentStat = await fs.promises.stat(resolved.parentPath);
    } catch {
      return { ok: false, code: 'parent-missing', error: 'parent path does not exist' };
    }
    if (!parentStat.isDirectory()) {
      return { ok: false, code: 'parent-missing', error: 'parent path is not a directory' };
    }

    try {
      const existing = await fs.promises.stat(resolved.fullPath);
      if (existing.isDirectory()) {
        return { ok: true, path: resolved.fullPath, existed: true };
      }
      return { ok: false, code: 'unknown', error: 'target already exists and is not a directory' };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code && code !== 'ENOENT') {
        if (code === 'EPERM' || code === 'EACCES') {
          return { ok: false, code: 'permission', error: String(err) };
        }
        return { ok: false, code: 'unknown', error: String(err) };
      }
    }

    await fs.promises.mkdir(resolved.fullPath, { recursive: false });
    return { ok: true, path: resolved.fullPath, existed: false };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EPERM' || code === 'EACCES') {
      return { ok: false, code: 'permission', error: String(err) };
    }
    return { ok: false, code: 'unknown', error: String(err) };
  }
});

ipcMain.handle('path:dirname', async (_event, targetPath: string) => {
  if (typeof targetPath !== 'string' || !targetPath.trim()) return '';
  return path.dirname(targetPath.trim());
});

const PATH_EXISTS_TIMEOUT_MS = 1500;

function pathExistsAsyncWithTimeout(targetPath: string): Promise<boolean> {
  const trimmed = targetPath.trim();
  if (!trimmed) return Promise.resolve(false);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (exists: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(exists);
    };
    const timer = setTimeout(() => finish(false), PATH_EXISTS_TIMEOUT_MS);

    fs.promises.access(trimmed, fs.constants.F_OK)
      .then(() => finish(true))
      .catch(() => finish(false));
  });
}

ipcMain.handle('path:exists', async (_event, targetPath: string) => {
  if (typeof targetPath !== 'string') return false;
  return pathExistsAsyncWithTimeout(targetPath);
});

ipcMain.handle('settings:read', async (_event, fileName: string) => {
  const filePath = path.join(getDataPath(), fileName);
  try {
    const data = fs.readFileSync(filePath, { encoding: 'utf-8' });
    return JSON.parse(data);
  } catch {
    return null;
  }
});

ipcMain.handle('settings:write', async (_event, fileName: string, data: unknown) => {
  const dirPath = getDataPath();
  ensureDir(dirPath);
  const filePath = path.join(dirPath, fileName);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), { encoding: 'utf-8' });
  return true;
});

// ─── IPC 핸들러: 화이트보드 (공유 드라이브 파일) ─────────────

const SHARED_DRIVE_BASE = 'G:\\공유 드라이브\\JBBJ 자료실\\한솔이의 두근두근 실험실\\Bflow-BGonly';
const SHARED_WHITEBOARD_FILE = 'whiteboard-public.json';

function getSharedWhiteboardDir(): string {
  if (fs.existsSync(SHARED_DRIVE_BASE)) return SHARED_DRIVE_BASE;
  return path.join(getDataPath(), 'shared-whiteboard');
}

ipcMain.handle('whiteboard:read-shared', async () => {
  try {
    const dir = getSharedWhiteboardDir();
    const filePath = path.join(dir, SHARED_WHITEBOARD_FILE);
    if (!fs.existsSync(filePath)) {
      return { ok: true, data: null };
    }
    const raw = fs.readFileSync(filePath, { encoding: 'utf-8' });
    return { ok: true, data: JSON.parse(raw) };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, data: null, error: msg };
  }
});

ipcMain.handle('whiteboard:write-shared', async (_event, data: unknown) => {
  try {
    const dir = getSharedWhiteboardDir();
    ensureDir(dir);
    const filePath = path.join(dir, SHARED_WHITEBOARD_FILE);
    const tmpPath = filePath + '.tmp';
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf-8' });
    fs.renameSync(tmpPath, filePath);
    return { ok: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg };
  }
});

// ─── IPC 핸들러: Supabase ────────────────────────────────────

import { setupBroadcast, broadcastSceneUpdate, broadcastSceneFieldUpdate, broadcastDataChange, broadcastActingFeedbackRequest, broadcastSceneAssignmentNotification, broadcastRetakeAssigneeCompletion, broadcastRetakeReminder, broadcastCalendarCommittedDelete, setCalendarChangedLocalListener } from './broadcast';
import type { FeedbackBroadcastPayload, RetakeAssigneeCompletionBroadcastPayload } from './broadcast';
import {
  testConnection as supabaseTestConnection,
  readAllEpisodes as sbReadAllEpisodes,
  addEpisode as sbAddEpisode,
  softDeleteEpisode as sbSoftDeleteEpisode,
  archiveEpisode as sbArchiveEpisode,
  unarchiveEpisode as sbUnarchiveEpisode,
  updateEpisodeReelPath as sbUpdateEpisodeReelPath,
  readArchivedEpisodes as sbReadArchived,
  readArchivedEpisodeDetail as sbReadArchivedEpisodeDetail,
  addPart as sbAddPart,
  softDeletePart as sbSoftDeletePart,
  addScene as sbAddScene,
  addScenes as sbAddScenes,
  deleteScene as sbDeleteScene,
  updateSceneStage as sbUpdateSceneStage,
  updateScenePhase as sbUpdateScenePhase,
  insertActingFeedbackNotifications as sbInsertFeedbackNotifications,
  fetchMissedActingFeedbackNotifications as sbFetchMissedFeedbackNotifications,
  markActingFeedbackNotificationRead as sbMarkFeedbackNotificationRead,
  insertSceneAssignmentNotifications as sbInsertAssignmentNotifications,
  fetchMissedSceneAssignmentNotifications as sbFetchMissedAssignmentNotifications,
  markSceneAssignmentNotificationRead as sbMarkAssignmentNotificationRead,
  bulkUpdateSceneStages as sbBulkUpdateSceneStages,
  bulkDeleteScenes as sbBulkDeleteScenes,
  bulkUpdateSceneFields as sbBulkUpdateSceneFields,
  updateSceneField as sbUpdateSceneField,
  readUsers as sbReadUsers,
  loginSession as sbLoginSession,
  logoutSession as sbLogoutSession,
  changeOwnPasswordWithSession as sbChangeOwnPasswordWithSession,
  updateUser as sbUpdateUser,
  addUserAuthorized as sbAddUserAuthorized,
  updateUserAuthorized as sbUpdateUserAuthorized,
  deleteUserAuthorized as sbDeleteUserAuthorized,
  readCommentsForPart as sbReadComments,
  readCommentsForCharacter as sbReadCommentsForCharacter,
  readCharacterCommentSummaries as sbReadCharacterCommentSummaries,
  readCommentReadStates as sbReadCommentReadStates,
  upsertCommentReadState as sbUpsertCommentReadState,
  fetchMissedMentions as sbFetchMissedMentions,
  addComment as sbAddComment,
  editComment as sbEditComment,
  deleteComment as sbDeleteComment,
  readAllRevisions as sbReadRevisions,
  readRevisionById as sbReadRevisionById,
  addRevision as sbAddRevision,
  updateRevision as sbUpdateRevision,
  deleteRevision as sbDeleteRevision,
  readAllRevisionSets as sbReadRevisionSets,
  addRevisionSet as sbAddRevisionSet,
  updateRevisionSet as sbUpdateRevisionSet,
  deleteRevisionSet as sbDeleteRevisionSet,
  type AddRevisionSetInput,
  type UpdateRevisionSetInput,
  readSceneWorkLinks as sbReadSceneWorkLinks,
  readCostumeWorkFiles as sbReadCostumeWorkFiles,
  upsertSceneWorkLink as sbUpsertSceneWorkLink,
  deleteSceneWorkLink as sbDeleteSceneWorkLink,
  type SceneWorkLinkInput,
  type SupabaseSceneWorkLink,
  readAllMetadata as sbReadAllMetadata,
  readMetadata as sbReadMetadata,
  writeMetadata as sbWriteMetadata,
  readTodos as sbReadTodos,
  readTodo as sbReadTodo,
  readTodoLabels as sbReadTodoLabels,
  patchPersonalTodo as sbPatchPersonalTodo,
  mutatePersonalTodoOrder as sbMutatePersonalTodoOrder,
  createOrReusePersonalTodoLabelAndAttach as sbCreateOrReusePersonalTodoLabelAndAttach,
  updatePersonalTodoLabel as sbUpdatePersonalTodoLabel,
  compensatePersonalTodoCalendarPatch as sbCompensatePersonalTodoCalendarPatch,
  readTaskViews as sbReadTaskViews,
  upsertTaskViews as sbUpsertTaskViews,
  readPlaygroundMarketState as sbReadPlaygroundMarketState,
  executePlaygroundMarketCommand as sbExecutePlaygroundMarketCommand,
  createPlaygroundMarketEvent as sbCreatePlaygroundMarketEvent,
  deletePlaygroundMarketEvent as sbDeletePlaygroundMarketEvent,
  readPlaygroundArcadeState as sbReadPlaygroundArcadeState,
  executePlaygroundArcade as sbExecutePlaygroundArcade,
  readMemo as sbReadMemo,
  upsertMemo as sbUpsertMemo,
  readAllMemos as sbReadAllMemos,
  readPrivateEvents as sbReadPrivateEvents,
  addPrivateEvent as sbAddPrivateEvent,
  updatePrivateEvent as sbUpdatePrivateEvent,
  deletePrivateEvent as sbDeletePrivateEvent,
  deletePrivateEventForOwner as sbDeletePrivateEventForOwner,
  deletePrivateEventForOwnerIfPresent as sbDeletePrivateEventForOwnerIfPresent,
  getPrivateEventOwner as sbGetPrivateEventOwner,
  listActivities as sbListActivities,
  getActivityStats as sbGetActivityStats,
  getActivityStatsV2 as sbGetActivityStatsV2,
  getActivityInsights as sbGetActivityInsights,
  backfillActivities as sbBackfillActivities,
  getActivityStorageInfo as sbGetActivityStorageInfo,
  // v1.26.0
  addCommentReaction as sbAddCommentReaction,
  removeCommentReaction as sbRemoveCommentReaction,
  fetchCommentReactionNotifications as sbFetchCommentReactionNotifications,
  markCommentReactionRead as sbMarkCommentReactionRead,
  markAllCommentReactionsRead as sbMarkAllCommentReactionsRead,
  getCommentReactionsBulk as sbGetCommentReactionsBulk,
  listImageVersions as sbListImageVersions,
  addImageVersion as sbAddImageVersion,
  deleteImageVersion as sbDeleteImageVersion,
  // v1.30.0: 컴포지팅 단계 상태
  loadCompositingStates as sbLoadCompositingStates,
  setCompositingState as sbSetCompositingState,
  startCompositingStatesRealtime as sbStartCompositingStatesRealtime,
  // 캐릭터 현황판
  loadCharacters as sbLoadCharacters,
  loadCharacterCostumes as sbLoadCharacterCostumes,
  loadEpisodeCharacterMap as sbLoadEpisodeCharacterMap,
  addCharacter as sbAddCharacter,
  updateCharacter as sbUpdateCharacter,
  deleteCharacter as sbDeleteCharacter,
  addCharacterCostume as sbAddCharacterCostume,
  updateCharacterCostume as sbUpdateCharacterCostume,
  deleteCharacterCostume as sbDeleteCharacterCostume,
  loadCharacterCostumeImages as sbLoadCharacterCostumeImages,
  addCostumeImage as sbAddCostumeImage,
  updateCostumeImage as sbUpdateCostumeImage,
  deleteCostumeImage as sbDeleteCostumeImage,
  setPrimaryCostumeImage as sbSetPrimaryCostumeImage,
  linkCharacterEpisode as sbLinkCharacterEpisode,
  unlinkCharacterEpisode as sbUnlinkCharacterEpisode,
  updateEpisodeCharacterMapping as sbUpdateEpisodeCharacterMapping,
  startCharacterBoardRealtime as sbStartCharacterBoardRealtime,
  loadCharacterBoardTabs as sbLoadCharacterBoardTabs,
  addCharacterBoardTab as sbAddCharacterBoardTab,
  updateCharacterBoardTab as sbUpdateCharacterBoardTab,
  deleteCharacterBoardTab as sbDeleteCharacterBoardTab,
} from './supabase';
import type { BulkStageUpdate, BulkFieldUpdate } from './supabase';
import { reconnectRealtimeIfDisconnected, setupRealtimeSubscription, teardownRealtime, trackPresence } from './realtime';
import { mapCalendarNotificationRow } from '../src/shared/calendarNotifications';
import { recordActivity, getActivity, channelToTable, channelToAction } from './activityLogger';
import { startEditingPresenceService, receivePresence } from './presence/editingPresenceService';
import { sceneWorkFileEntries } from './presence/sceneLinkIndex';
import { createTrailingDebounce } from './presence/trailingDebounce';
import type { EditingPresenceHandle } from './presence/editingPresenceService';
import type { PresenceSnapshotBundle, EditingPresencePayload } from './presence/types';

// Realtime 구독 cleanup 핸들 — 앱 종료(teardownRealtime) 시 해제해 채널 누수 방지.
let characterBoardRealtimeCleanup: (() => void) | null = null;
let compositingStatesRealtimeCleanup: (() => void) | null = null;
// 실시간 편집 프레즌스 서비스 핸들 + 전체 씬 작업링크 캐시.
let editingPresence: EditingPresenceHandle | null = null;
// 사무실 '같이 있기'(2단계): 출입의 기억을 쥔 손잡이. 아래(공지 게시판 등록 뒤)에서 채운다.
let officeServer: OfficeServerHandle | null = null;
// 그 실시간 채널(사무실을 보고 있을 때만 붙는다).
let officeLive: OfficeLiveChannel | null = null;
// '미친놈들 아케이드'의 인터넷 방 채널(그 게임의 방에 있을 때만 붙는다).
let crazyLive: CrazyChannel | null = null;
let sceneWorkLinkCache: SupabaseSceneWorkLink[] = [];
// 마지막 병합 프레즌스 스냅샷 — 새 렌더러/창이 마운트 시 replay로 현재 편집자를 즉시 반영.
let lastPresenceSnapshot: PresenceSnapshotBundle = {};

// ─── Supabase IPC 에러 래퍼 ───
function wrapIpc<T extends unknown[], R>(
  fn: (...args: T) => Promise<R>,
): (...args: T) => Promise<R> {
  return async (...args: T) => {
    try {
      return await fn(...args);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Supabase IPC]', msg);
      throw new Error(msg);
    }
  };
}

// ─── Supabase IPC 활동 자동 기록 래퍼 ───
// ipcMain.handle('supabase:*', ...) 에만 가로채기 적용. 다른 채널은 그대로.
// 'supabase:get-activity' 자신은 기록에서 제외 (자가 호출로 활동 왜곡 방지).
{
  const origHandle = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = ((channel: string, listener: (...args: unknown[]) => unknown) => {
    if (!channel.startsWith('supabase:') || channel === 'supabase:get-activity') {
      return origHandle(channel, listener as Parameters<typeof origHandle>[1]);
    }
    const table = channelToTable(channel);
    const action = channelToAction(channel);
    return origHandle(channel, (async (...args: unknown[]) => {
      recordActivity(table, action);
      return listener(...args);
    }) as Parameters<typeof origHandle>[1]);
  }) as typeof ipcMain.handle;
}

// ─── 활동 기록 헬퍼 ───
// main-verified canonical session과 활동 기록 identity를 함께 갱신한다.
let currentActivityUser: { id: string; name: string } | null = null;

function setCanonicalActivityUser(user: { id: string; name: string } | null): void {
  const prev = currentActivityUser;
  currentActivityUser = user;
  const identityChanged = (prev?.id ?? null) !== (user?.id ?? null);
  // 로그아웃(사용자 → null): 내가 편집 중이라는 표시를 즉시 비운다(빈 씬 목록 track).
  if (prev && !user) {
    try {
      trackPresence({ userId: prev.id, username: prev.name, editingSceneUuids: [], editing: {}, updatedAt: new Date().toISOString() });
    } catch { /* ignore */ }
  }
  // 신원 변경(로그아웃/로그인/계정 전환): dedup 기억 리셋 → 같은 Moho 파일이 열린 채여도
  // 다음 폴에서 새 신원으로 재track(공유 로그인 PC에서 "재로그인했는데 편집중 표시 안 됨" 방지).
  if (identityChanged) {
    try { editingPresence?.reset(); } catch { /* ignore */ }
    // 사무실의 출입은 계정마다 다르다 — 앞 사람의 답이 다음 사람에게 남지 않게 버린다(사무실 채널도 이 자리에서 바로 떨어진다).
    officeServer?.forget();
  }
  // 로그인 전환: 오늘 출석 포인트 적립을 시도한다(비-canonical·중복은 서비스가 조용히 무시).
  // 원래 세션 확립 흐름을 막지 않도록 fire-and-forget, 비throw.
  if (user && identityChanged) {
    try { void arcadeService?.grantDailyLogin(); } catch { /* fire-and-forget */ }
  }
}

function readLocalUsersForSession(): SessionUserRecord[] {
  migrateLegacyUsersFileIfNeeded();
  try {
    const raw = fs.readFileSync(getUsersFilePath(), { encoding: 'utf-8' });
    const parsed = JSON.parse(Buffer.from(raw, 'base64').toString('utf-8')) as { users?: SessionUserRecord[] };
    return Array.isArray(parsed.users) ? parsed.users : [];
  } catch {
    return [];
  }
}

function writeLocalUsersForSession(users: SessionUserRecord[]): void {
  migrateLegacyUsersFileIfNeeded();
  ensureDir(path.dirname(getUsersFilePath()));
  const encoded = Buffer.from(JSON.stringify({ users }, null, 2), 'utf-8').toString('base64');
  fs.writeFileSync(getUsersFilePath(), encoded, { encoding: 'utf-8' });
}

function sanitizePublicUser<T extends { password?: unknown }>(user: T): Omit<T, 'password'> {
  const { password: _password, ...publicUser } = user;
  return publicUser;
}

async function writeRememberedAuthSession(session: RememberedAuthSession | null): Promise<void> {
  await writeRememberedAuthFile(path.join(getDataPath(), 'auth.json'), session, safeStorage);
}

function addCalendarDay(date: string): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
}

function subtractCalendarDay(date: string): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() - 1);
  return value.toISOString().slice(0, 10);
}

function mainCalendarEvent(event: any, calendarId: string): LinkedPersonalTodoCalendarEvent | null {
  if (!event?.id || event.status === 'cancelled') return null;
  const startDate = event.start?.date ?? event.start?.dateTime?.slice(0, 10);
  const rawEnd = event.end?.date ?? event.end?.dateTime?.slice(0, 10);
  if (!startDate || !rawEnd) return null;
  return {
    id: event.id,
    calendarId,
    title: event.summary ?? '',
    memo: event.description ?? '',
    startDate,
    endDate: event.end?.date ? subtractCalendarDay(rawEnd) : rawEnd,
  };
}

const personalTodoCalendarAdapter: PersonalTodoCalendarAdapter = {
  resolveTargetCalendarId: async () => {
    try {
      const settings = JSON.parse(await fs.promises.readFile(path.join(getDataPath(), 'gcal-local-settings.json'), 'utf8')) as { personalCalendarId?: string };
      if (settings.personalCalendarId) return settings.personalCalendarId;
    } catch { /* use Google primary calendar */ }
    const calendars = await gcal.listCalendars();
    return calendars.find((calendar) => calendar.primary)?.id ?? calendars[0]?.id ?? null;
  },
  resolveCandidateCalendarIds: async () => {
    const calendars = await gcal.listCalendars();
    const ids = calendars.map((calendar) => calendar.id).filter((id): id is string => Boolean(id));
    try {
      const settings = JSON.parse(await fs.promises.readFile(path.join(getDataPath(), 'gcal-local-settings.json'), 'utf8')) as { personalCalendarId?: string };
      if (settings.personalCalendarId) ids.push(settings.personalCalendarId);
    } catch { /* calendar list remains authoritative */ }
    return [...new Set(ids)];
  },
  findLinkedEvents: async (userId, todoId, candidateCalendarIds) => {
    const found: LinkedPersonalTodoCalendarEvent[] = [];
    for (const calendarId of [...new Set(candidateCalendarIds.filter(Boolean))]) {
      const events = await gcal.fullSync(calendarId);
      for (const event of events) {
        const meta = event.extendedProperties?.private ?? {};
        if (meta[PERSONAL_TODO_GOOGLE_LINK_KEY] !== todoId) continue;
        const eventUserId = meta[PERSONAL_TODO_GOOGLE_USER_KEY];
        if (eventUserId && eventUserId !== userId) continue;
        const mapped = mainCalendarEvent(event, calendarId);
        if (mapped) found.push(mapped);
      }
    }
    return found;
  },
  insertLinkedEvent: async ({ calendarId, eventId, userId, todo }) => {
    const startDate = todo.startDate ?? todo.endDate!;
    const endDate = todo.endDate ?? todo.startDate!;
    const id = await gcal.insertEvent(calendarId, {
      id: eventId,
      summary: todo.title,
      description: todo.memo,
      startDate,
      endDate: addCalendarDay(endDate),
      extendedProperties: {
        // CalendarService uses bflow_type to keep B flow-created events editable.
        bflow_type: 'custom',
        [PERSONAL_TODO_GOOGLE_LINK_KEY]: todo.id,
        [PERSONAL_TODO_GOOGLE_USER_KEY]: userId,
      },
      visibility: 'private',
    });
    return { id, calendarId, title: todo.title, memo: todo.memo, startDate, endDate };
  },
  updateLinkedEvent: async (event, todo, userId) => {
    const startDate = todo.startDate ?? todo.endDate!;
    const endDate = todo.endDate ?? todo.startDate!;
    await gcal.updateEvent(event.calendarId, event.id, {
      summary: todo.title,
      description: todo.memo,
      startDate,
      endDate: addCalendarDay(endDate),
      extendedProperties: {
        bflow_type: 'custom',
        [PERSONAL_TODO_GOOGLE_LINK_KEY]: todo.id,
        [PERSONAL_TODO_GOOGLE_USER_KEY]: userId,
      },
      visibility: 'private',
    });
    return { ...event, title: todo.title, memo: todo.memo, startDate, endDate };
  },
  deleteLinkedEvent: (event) => gcal.deleteEvent(event.calendarId, event.id),
};

const personalTodoRecoveryJournal = new PersonalTodoRecoveryJournal(
  path.join(getDataPath(), 'personal-calendar-recovery.json'),
);

let sessionManager: SessionManager;
let personalTodoService: PersonalTodoService;
let marketAccountService: MarketAccountService;
let arcadeService: ArcadeService;
let calendarNotificationDrain: CalendarNotificationDrain;

// 아케이드 신기록 슬랙 웹훅 — Task 13(신기록 알림)에서 실제 URL 을 채운다.
// 빈 문자열이면 발송을 건너뛴다(기존 웹훅 패턴과 동일).
const ARCADE_RECORD_WEBHOOK_URL = '';

async function sendArcadeRecordWebhook(record: ArcadeSlackRecord): Promise<void> {
  if (!ARCADE_RECORD_WEBHOOK_URL) return;
  try {
    await fetch(ARCADE_RECORD_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: `🏆 ${record.player} · ${record.title}\n${record.detail}`,
      }),
    });
  } catch (error) {
    console.error('[arcade] record webhook failed', error);
  }
}
const personalTodoCalendarSync = new PersonalTodoCalendarSync({
  journal: personalTodoRecoveryJournal,
  adapter: personalTodoCalendarAdapter,
  readTodo: sbReadTodo,
  compensateTodo: async (userId, todoId, previous, expectedUpdatedAt) => {
    const compensated = await sbCompensatePersonalTodoCalendarPatch(userId, todoId, previous, expectedUpdatedAt);
    if (compensated) broadcastToAllWindows('personal-todo:commit', { userId, kind: 'todo', todo: compensated });
    return compensated;
  },
  trackPending: (promise) => personalTodoService.pending.track(promise),
  onCalendarCommit: (payload) => broadcastToAllWindows('calendar:changed', payload),
});

personalTodoService = new PersonalTodoService({
  persistence: {
    readTodos: sbReadTodos,
    readTodo: sbReadTodo,
    readLabels: sbReadTodoLabels,
    patchTodo: sbPatchPersonalTodo,
    mutateOrder: sbMutatePersonalTodoOrder,
    createOrReuseLabelAndAttach: sbCreateOrReusePersonalTodoLabelAndAttach,
    updateLabel: sbUpdatePersonalTodoLabel,
    readTaskViews: sbReadTaskViews,
    upsertTaskViews: sbUpsertTaskViews,
  },
  getCanonicalSession: () => ({
    userId: sessionManager?.getCanonicalUserId() ?? null,
    epoch: sessionManager?.getEpoch() ?? 0,
  }),
  calendar: personalTodoCalendarSync,
  onCommit: (payload) => broadcastToAllWindows('personal-todo:commit', payload),
});

marketAccountService = new MarketAccountService({
  getNowMs: Date.now,
  resolveCanonicalQuote: getCanonicalMarketQuoteWon,
  persistence: {
    read: sbReadPlaygroundMarketState,
    execute: sbExecutePlaygroundMarketCommand,
    createAdminEvent: sbCreatePlaygroundMarketEvent,
    deleteAdminEvent: sbDeletePlaygroundMarketEvent,
  },
  getCanonicalSession: () => {
    const user = sessionManager?.getCurrentPayload().user;
    return {
      userId: sessionManager?.getCanonicalUserId() ?? null,
      epoch: sessionManager?.getEpoch() ?? 0,
      name: user?.name ?? null,
      slackId: typeof user?.slackId === 'string' ? user.slackId : null,
    };
  },
});

arcadeService = new ArcadeService({
  getNowMs: Date.now,
  getSessionEpoch: () => sessionManager?.getEpoch() ?? 0,
  read: sbReadPlaygroundArcadeState,
  execute: (userId, command) =>
    sbExecutePlaygroundArcade(userId, command.requestId, command.kind, arcadeExecutePayload(command)),
  resolveActor: () => {
    const user = sessionManager?.getCurrentPayload().user;
    return {
      userId: sessionManager?.getCanonicalUserId() ?? null,
      name: user?.name ?? null,
      slackId: typeof user?.slackId === 'string' ? user.slackId : null,
    };
  },
  broadcastWalletUpdate: (update) => broadcastToAllWindows('arcade:wallet-updated', update),
  sendSlackRecord: (record) => {
    void sendArcadeRecordWebhook(record);
  },
});

sessionManager = new SessionManager({
  readUsers: async () => {
    try {
      const users = await sbReadUsers();
      return { users: users as unknown as SessionUserRecord[], status: 'authoritative' as const };
    } catch (error) {
      console.warn('[auth] Supabase 사용자 검증 실패 — 로컬 사용자 저장소 확인:', error);
    }
    const fallbackUsers = readLocalUsersForSession();
    return {
      users: fallbackUsers,
      status: fallbackUsers.length > 0 ? 'fallback' as const : 'remote-unavailable' as const,
    };
  },
  // 새 로그인과 토큰 발급은 서버(app_login)만 담당한다. 서버에 닿지 못하면 'unavailable' 로
  // 돌려 로그인을 보류하며, 로컬 사용자 저장소는 인증 우회에 사용하지 않는다.
  remoteLogin: async (name, password) => {
    try {
      const result = await sbLoginSession(name, password);
      if (result.status === 'ok') {
        return { status: 'ok' as const, token: result.token, user: result.user as unknown as SessionUserRecord };
      }
      return result;
    } catch (error) {
      console.warn('[auth] 서버 로그인 확인 실패 — 새 로그인 보류:', error);
      return { status: 'unavailable' as const, error: error instanceof Error ? error.message : String(error) };
    }
  },
  remoteLogout: (token) => sbLogoutSession(token),
  readRememberedSession: () => readRememberedAuthFile(path.join(getDataPath(), 'auth.json'), safeStorage),
  writeRememberedSession: writeRememberedAuthSession,
  beginPersonalDataTransition: (userId, epoch) => {
    personalTodoService.beginSessionTransition(userId, epoch);
    marketAccountService.beginSessionTransition(userId, epoch);
    arcadeService.beginSessionTransition(userId, epoch);
  },
  endPersonalDataTransition: (userId, epoch) => {
    personalTodoService.endSessionTransition(userId, epoch);
    marketAccountService.endSessionTransition(userId, epoch);
    arcadeService.endSessionTransition(userId, epoch);
  },
  beginPrivacyReplacementTransition: (userId, epoch) => {
    calendarNotificationDrain.beginPrivacyReplacementTransition({ userId, epoch });
  },
  drainPrivacyReplacementTransition: (userId, epoch) => (
    calendarNotificationDrain.drainPrivacyReplacementTransition({ userId, epoch })
  ),
  completePrivacyReplacementTransition: (userId, epoch) => {
    calendarNotificationDrain.completePrivacyReplacementTransition({ userId, epoch });
  },
  abortPrivacyReplacementTransition: (userId, epoch) => {
    calendarNotificationDrain.abortPrivacyReplacementTransition({ userId, epoch });
  },
  drainPersonalDataQueue: async (userId) => {
    await Promise.all([
      personalTodoService.drainUser(userId),
      marketAccountService.drainUser(userId),
      arcadeService.drainUser(userId),
    ]);
  },
  flushCalendarJournal: () => personalTodoCalendarSync.flushJournal(),
  setActivityUser: setCanonicalActivityUser,
  broadcast: (payload) => {
    lastKnownSession = payload;
    broadcastToAllWindows('session:changed', payload);
    if (payload.user) {
      void personalTodoCalendarSync.recover(payload.user.id).catch((error) => {
        console.warn('[personal-todo] calendar recovery deferred:', error);
      });
      void calendarStore.ensurePersonalCalendar(payload.user.id).catch((error) => {
        console.warn('[calendar] 개인 캘린더 보장 실패 (다음 로그인에 재시도):', error);
      });
    }
  },
});

import { supabase as supabaseClient, recordActivityLog as sbRecordActivityLog } from './supabase';
import type { ActionGroup, ActionType } from './supabase';

/** revision sceneKey ('EP02:A:35' 또는 'raw-...') 에서 scene_number 추출. addRevision 의 sceneIdForResolve 와 동일 로직. */
function parseRevisionSceneKey(sceneKey: string): string {
  const rawSegment = sceneKey.includes(':') ? sceneKey.split(':').pop() || sceneKey : sceneKey;
  const lowerSegment = rawSegment.trim().toLowerCase();
  if (lowerSegment.startsWith('raw-')) {
    try { return decodeURIComponent(lowerSegment.slice(4)); }
    catch { return lowerSegment.slice(4); }
  }
  return rawSegment;
}

/** scene_id 로 표시 라벨/에피소드/부서 자동 조회 (활동 기록 메타). */
async function fetchSceneMeta(sceneUuid: string): Promise<{
  sceneLabel: string | null;
  episodeNumber: number | null;
  department: 'bg' | 'acting' | null;
}> {
  try {
    const { data } = await supabaseClient
      .from('scenes')
      .select('scene_number, parts(part_id, department, episodes(episode_number))')
      .eq('id', sceneUuid)
      .single();
    if (!data) return { sceneLabel: null, episodeNumber: null, department: null };
    const part = (data as { parts?: { part_id?: string; department?: string; episodes?: { episode_number?: number } } }).parts;
    const epNum = part?.episodes?.episode_number ?? null;
    const dept = (part?.department === 'bg' || part?.department === 'acting') ? part.department : null;
    const sceneNumber = (data as { scene_number?: string }).scene_number;
    const sceneLabel = epNum && part?.part_id
      ? `EP${String(epNum).padStart(2, '0')} ${part.part_id} #${sceneNumber}`
      : sceneNumber ? `씬 #${sceneNumber}` : null;
    return { sceneLabel, episodeNumber: epNum, department: dept };
  } catch {
    return { sceneLabel: null, episodeNumber: null, department: null };
  }
}

/** 씬 관련 활동 자동 기록 (try/catch 흡수, 본 mutation 흐름 영향 없음) */
async function logSceneActivity(input: {
  sceneUuid: string;
  actionType: ActionType;
  actionGroup: ActionGroup;
  detail?: Record<string, unknown>;
}): Promise<void> {
  if (!currentActivityUser) return;
  try {
    const meta = await fetchSceneMeta(input.sceneUuid);
    await sbRecordActivityLog({
      userId: currentActivityUser.id,
      userName: currentActivityUser.name,
      actionType: input.actionType,
      actionGroup: input.actionGroup,
      sceneId: input.sceneUuid,
      sceneLabel: meta.sceneLabel,
      episodeNumber: meta.episodeNumber,
      department: meta.department,
      detail: input.detail ?? {},
    });
  } catch {
    // 무시
  }
}

/** 렌더러가 단계 변경 시 넘기는 표시용 컨텍스트 (신원은 제외 — 메인 세션 사용자 사용). */
interface CostumeActivityLogContext {
  characterId: string;
  characterName: string;
  costumeName: string;
  kind: 'design' | 'rigging';
  stage: string;       // 변경 후 단계 값 (예: 'rigging', 'done')
  stageLabel: string;  // 사람이 읽는 단계 이름 (예: '리깅', '완성')
}

/**
 * 캐릭터 복장 단계 변경 활동 자동 기록 (try/catch 흡수, 본 mutation 흐름 영향 없음).
 * - 씬 단계 토글과 동일하게 메인 IPC 레이어에서 기록. action_group='progress'.
 * - scene_id=null / scene_label="캐릭터명 · 복장명" (씬이 아니므로 클릭 네비게이션 없음).
 * - 리깅이 '완성'(done)으로 전이되면 별도 action_type(character_rigging_done)로 남겨 피드에서 강조.
 */
async function logCostumeStageActivity(ctx?: CostumeActivityLogContext | null): Promise<void> {
  if (!ctx || !currentActivityUser) return;
  if (ctx.kind !== 'design' && ctx.kind !== 'rigging') return;
  try {
    const isRiggingDone = ctx.kind === 'rigging' && ctx.stage === 'done';
    const actionType: ActionType = isRiggingDone
      ? 'character_rigging_done'
      : ctx.kind === 'design'
        ? 'character_design_stage'
        : 'character_rigging_stage';
    const sceneLabel = `${ctx.characterName} · ${ctx.costumeName}`;
    await sbRecordActivityLog({
      userId: currentActivityUser.id,
      userName: currentActivityUser.name,
      actionType,
      actionGroup: 'progress',
      sceneId: null,
      sceneLabel,
      episodeNumber: null,
      department: null,
      detail: {
        characterId: ctx.characterId,
        characterName: ctx.characterName,
        costumeName: ctx.costumeName,
        kind: ctx.kind,
        stage: ctx.stage,
        stageLabel: ctx.stageLabel,
        ...(isRiggingDone ? { completed: true } : {}),
      },
    });

    if (isRiggingDone) {
      // ── 완성(리깅 done) 활동 기록만 남긴다 ───────────────────────────────────────
      // 슬랙 작업공지는 자동 전송하지 않는다 (한솔 결정 B11): 리깅 담당자가 캐릭터 상세의
      //   '리깅 완성 공지' 버튼 → 모달에서 비고/이미지를 확인해 수동으로 보낸다
      //   (renderer → slack:send-rigging-webhook, SLACK_RIGGING_WEBHOOK_URL). 여기서는 피드 기록만.
      //
      // TODO(공지위젯): 추후 '공지사항' 위젯에 완성 공지 push.
      //   완성 공지 위젯이 생기면 이 지점에서 위젯 피드로도 push 한다 (현재는 placeholder).
      //   예: pushAnnouncement({ kind: 'costume_rigging_done', characterId: ctx.characterId,
      //   characterName: ctx.characterName, costumeName: ctx.costumeName, by: currentActivityUser.name });
    }
  } catch {
    // 무시 — 활동 기록 실패가 단계 변경 자체를 막지 않는다.
  }
}

// 연결 테스트
ipcMain.handle('supabase:test-connection', wrapIpc(async () => {
  return supabaseTestConnection();
}));

// ─── Episodes ───
// options.force: 직접 새로고침 — '바뀐 것만 받기' 캐시를 건너뛰고 전부 다시 받는다(v1.144.0).
const readForceOption = (options: unknown): boolean =>
  typeof options === 'object' && options !== null && (options as { force?: unknown }).force === true;
ipcMain.handle('supabase:read-all', wrapIpc(async (_e: unknown, options?: unknown) => {
  return sbReadAllEpisodes({ force: readForceOption(options) });
}));
ipcMain.handle('supabase:add-episode', wrapIpc(async (_e: unknown, episodeNumber: number, department?: string) => {
  await sbAddEpisode(episodeNumber, department);
}));
ipcMain.handle('supabase:soft-delete-episode', wrapIpc(async (_e: unknown, episodeNumber: number) => {
  await sbSoftDeleteEpisode(episodeNumber);
}));
ipcMain.handle('supabase:archive-episode', wrapIpc(async (_e: unknown, episodeNumber: number, archivedBy: string, archiveMemo: string) => {
  await sbArchiveEpisode(episodeNumber, archivedBy, archiveMemo);
}));
ipcMain.handle('supabase:unarchive-episode', wrapIpc(async (_e: unknown, episodeNumber: number) => {
  await sbUnarchiveEpisode(episodeNumber);
}));
ipcMain.handle('supabase:update-episode-reel-path', wrapIpc(async (_e: unknown, episodeNumber: number, reelFilePath: string | null) => {
  await sbUpdateEpisodeReelPath(episodeNumber, reelFilePath);
}));
ipcMain.handle('supabase:read-archived', wrapIpc(async () => {
  return sbReadArchived();
}));
// 보관함에서 고른 에피소드 한 편만 씬까지 읽는다(보기 전용).
ipcMain.handle('supabase:read-archived-episode', wrapIpc(async (_e: unknown, episodeNumber: unknown) => {
  if (typeof episodeNumber !== 'number' || !Number.isInteger(episodeNumber) || episodeNumber < 0) {
    throw new Error('에피소드 번호가 올바르지 않습니다.');
  }
  return sbReadArchivedEpisodeDetail(episodeNumber);
}));

// ─── Parts ───
ipcMain.handle('supabase:add-part', wrapIpc(async (_e: unknown, episodeNumber: number, partId: string, department?: string) => {
  await sbAddPart(episodeNumber, partId, department);
}));
ipcMain.handle('supabase:soft-delete-part', wrapIpc(async (_e: unknown, sheetName: string) => {
  await sbSoftDeletePart(sheetName);
}));

// ─── Scenes ───
ipcMain.handle('supabase:add-scene', wrapIpc(async (_e: unknown, sheetName: string, sceneId: string, assignee: string, memo: string) => {
  const result = await sbAddScene(sheetName, sceneId, assignee, memo);
  // 활동 기록 — sbAddScene 이 새 row UUID 를 반환하므로 그걸 sceneId 로 채운다 (한솔 결정 2026-05-02).
  // 씬 모달의 useSceneActivities 가 sceneIds 필터로 정확히 매칭됨.
  if (currentActivityUser) {
    try {
      const sceneLabel = `${sheetName} #${sceneId}`;
      const dept = sheetName.endsWith('_BG') ? 'bg' : sheetName.endsWith('_ACT') ? 'acting' : null;
      await sbRecordActivityLog({
        userId: currentActivityUser.id, userName: currentActivityUser.name,
        actionType: 'scene_add', actionGroup: 'scene',
        sceneId: result?.sceneUuid ?? null,
        sceneLabel, episodeNumber: null, department: dept,
        detail: { sceneId },
      });
    } catch { /* 무시 */ }
  }
  return result;
}));
ipcMain.handle('supabase:add-scenes', wrapIpc(async (_e: unknown, sheetName: string, scenes: { sceneId: string; assignee: string; memo: string }[]) => {
  await sbAddScenes(sheetName, scenes);
  // 다중 추가는 첫 항목만 대표로 기록 (자잘한 다중 추가 노이즈 방지)
  if (currentActivityUser && scenes.length > 0) {
    try {
      const dept = sheetName.endsWith('_BG') ? 'bg' : sheetName.endsWith('_ACT') ? 'acting' : null;
      const label = scenes.length === 1
        ? `${sheetName} #${scenes[0].sceneId}`
        : `${sheetName} #${scenes[0].sceneId} 외 ${scenes.length - 1}건`;
      await sbRecordActivityLog({
        userId: currentActivityUser.id, userName: currentActivityUser.name,
        actionType: 'scene_add', actionGroup: 'scene',
        sceneId: null, sceneLabel: label, episodeNumber: null, department: dept,
        detail: { count: scenes.length },
      });
    } catch { /* 무시 */ }
  }
}));
ipcMain.handle('supabase:delete-scene', wrapIpc(async (_e: unknown, sceneUuid: string) => {
  // 삭제 전에 메타 조회 (DELETE 후엔 못 가져옴)
  const meta = currentActivityUser ? await fetchSceneMeta(sceneUuid) : null;
  await sbDeleteScene(sceneUuid);
  if (currentActivityUser && meta) {
    try {
      await sbRecordActivityLog({
        userId: currentActivityUser.id, userName: currentActivityUser.name,
        actionType: 'scene_delete', actionGroup: 'scene',
        sceneId: sceneUuid,
        sceneLabel: meta.sceneLabel, episodeNumber: meta.episodeNumber, department: meta.department,
        detail: {},
      });
    } catch { /* 무시 */ }
  }
}));
ipcMain.handle('supabase:update-scene-stage', wrapIpc(async (_e: unknown, sceneUuid: string, stage: string, value: boolean, updatedBy?: string) => {
  const { affected, department } = await sbUpdateSceneStage(sceneUuid, stage, value, updatedBy);
  if (stage === 'lo' || stage === 'done' || stage === 'review' || stage === 'png') {
    await logSceneActivity({
      sceneUuid,
      actionType: `stage_${stage}` as ActionType,
      actionGroup: 'progress',
      detail: { value },
    });
  }
  // 실제 BG 씬 행이 바뀐 경우에만 단계 적립. 없는/삭제된 씬(affected=false)은 제외하고,
  // ACT 씬의 레거시 단계 토글은 phase(scene-phase-done)로만 적립해 시트/단계 경로 간 점수를 일치시킨다.
  if (value === true && affected && department === 'bg') {
    void arcadeService.awardActivity({ activity: 'scene-stage', refId: sceneUuid, stage });
  }
}));
// v1.25.0~ 액팅 단계 토글 (sceneState + workRound + feedbackRound 한 번에)
ipcMain.handle('supabase:update-scene-phase', wrapIpc(async (
  _e: unknown,
  sceneUuid: string,
  sceneState: 'wait' | 'work' | 'feedback' | 'done',
  workRound: number,
  feedbackRound: number,
  updatedBy?: string,
) => {
  const { previousState, existed } = await sbUpdateScenePhase(sceneUuid, sceneState, workRound, feedbackRound, updatedBy);
  await logSceneActivity({
    sceneUuid,
    actionType: `phase_${sceneState}` as ActionType,
    actionGroup: 'progress',
    detail: { sceneState, workRound, feedbackRound },
  });
  // 실제 존재하는 씬이 실제 완료 전이(이전 상태 ≠ done, 이제 done)일 때만 적립. 없는/삭제된 씬,
  // 이미 done 이던 씬의 라운드 변경은 제외한다(오적립 방지).
  if (existed && sceneState === 'done' && previousState !== 'done') {
    void arcadeService.awardActivity({ activity: 'scene-phase-done', refId: sceneUuid });
  }
}));
ipcMain.handle('supabase:read-scene-work-links', wrapIpc(async (_e: unknown, sceneUuids?: string[]) => {
  return sbReadSceneWorkLinks(sceneUuids);
}));
ipcMain.handle('supabase:upsert-scene-work-link', wrapIpc(async (_e: unknown, input: SceneWorkLinkInput) => {
  return sbUpsertSceneWorkLink(input);
}));
ipcMain.handle('supabase:delete-scene-work-link', wrapIpc(async (
  _e: unknown,
  sceneUuid: string,
  department: 'bg' | 'acting',
  linkKind: 'folder' | 'primary_file',
) => {
  await sbDeleteSceneWorkLink(sceneUuid, department, linkKind);
}));
ipcMain.handle('supabase:bulk-update-scene-stages', wrapIpc(async (_e: unknown, updates: BulkStageUpdate[], updatedBy: string) => {
  const results = await sbBulkUpdateSceneStages(updates, updatedBy, currentActivityUser?.name ?? null);
  for (const u of updates) {
    const r = results.find((x) => x.sceneUuid === u.sceneUuid);
    if (!r?.success) continue;
    // stage boolean broadcast
    broadcastSceneUpdate(u.sceneUuid, u.stage, u.value, updatedBy);
    // 완료 메타(scene-completion metadata) 변경 broadcast — Codex 리뷰 #11.
    // metadata 테이블은 Realtime 구독 대상이 아니므로, 피어 UI가 completedBy/At을
    // 즉시 반영할 수 있도록 scene-field-update 이벤트로 별도 전파한다.
    // undefined = 변경 없음(미전송), null = clear(빈 문자열 전송), string = set.
    if (u.completedBy !== undefined) {
      broadcastSceneFieldUpdate(u.sceneUuid, 'completedBy', u.completedBy ?? '', updatedBy);
    }
    if (u.completedAt !== undefined) {
      broadcastSceneFieldUpdate(u.sceneUuid, 'completedAt', u.completedAt ?? '', updatedBy);
    }
  }
  return results;
}));
ipcMain.handle('supabase:bulk-delete-scenes', wrapIpc(async (_e: unknown, sceneUuids: string[], deletedBy: string) => {
  const results = await sbBulkDeleteScenes(sceneUuids, deletedBy, currentActivityUser?.name ?? null);
  // 단일 deleteScene과 parity 유지를 위해 성공 시 data-change broadcast — Codex 리뷰 #12.
  // Realtime 끊긴 상태의 피어가 broadcast-triggered reload로 동기화할 수 있도록 한다.
  if (results.some((r) => r.success)) {
    broadcastDataChange('scenes', 'DELETE', deletedBy);
  }
  return results;
}));
/** v1.25.8 코덱스 2차 P1 fix: 담당자 변경 알림 (INSERT + meta 조회 + broadcast) 헬퍼.
 *  단일 필드 핸들러와 bulk 핸들러에서 동일 로직을 공유. 실패 시 throw 없이 로그만 — 본 mutation 흐름은 영향 없음. */
async function notifyAssigneeChange(
  sceneUuid: string,
  prevAssignee: string,
  newAssignee: string,
  senderId: string,
  senderName: string,
): Promise<void> {
  try {
    const inserted = await sbInsertAssignmentNotifications({
      sceneUuid, prevAssignee, newAssignee, senderId, senderName,
    });
    if (inserted.length === 0) return;
    const { data: sceneRow } = await supabaseClient
      .from('scenes')
      .select('scene_number, parts(part_id, department, episodes(episode_number))')
      .eq('id', sceneUuid)
      .maybeSingle();
    type PartRel = { part_id?: string; department?: string; episodes?: { episode_number?: number } | { episode_number?: number }[] | null };
    const s = sceneRow as unknown as {
      scene_number: string;
      parts?: PartRel | PartRel[] | null;
    } | null;
    if (!s) return;
    const firstPart: PartRel | null = Array.isArray(s.parts) ? (s.parts[0] ?? null) : (s.parts ?? null);
    const epRel = firstPart?.episodes;
    const firstEp: { episode_number?: number } | null = Array.isArray(epRel) ? (epRel[0] ?? null) : (epRel ?? null);
    const epNum = firstEp?.episode_number ?? 0;
    const partId = firstPart?.part_id ?? 'A';
    const dept = firstPart?.department ?? 'bg';
    const deptSuffix = dept === 'acting' ? '_ACT' : '_BG';
    const sheetName = `EP${String(epNum).padStart(2, '0')}_${partId}${deptSuffix}`;
    for (const r of inserted) {
      broadcastSceneAssignmentNotification({
        notificationId: r.notificationId,
        createdAt: r.createdAt,
        sceneUuid,
        sceneId: s.scene_number,
        sheetName,
        episodeNumber: epNum,
        recipientId: r.recipientId,
        senderId,
        senderName,
        prevAssignee,
        newAssignee,
      });
    }
  } catch (err) {
    console.error('[assignee-change-notify] 실패:', err);
  }
}

ipcMain.handle('supabase:bulk-update-scene-fields', wrapIpc(async (_e: unknown, updates: BulkFieldUpdate[], updatedBy: string) => {
  // v1.25.8 코덱스 2차 P1 fix: bulk-edit 으로 담당자 변경 시에도 알림 분기.
  //   prev assignee 를 UPDATE 전에 일괄 조회 (이후 차집합 계산).
  // v1.25.8 코덱스 3차 P2 fix: currentActivityUser 가 비어 있으면 (auth IPC 가 아직 set 안 됨)
  //   renderer 에서 받은 updatedBy 를 fallback senderId 로 사용. updatedBy 가 빈 문자면 skip.
  let senderId: string | undefined;
  let senderName = '동료';
  if (currentActivityUser?.id) {
    senderId = currentActivityUser.id;
    senderName = currentActivityUser.name;
  } else if (updatedBy && updatedBy.trim()) {
    senderId = updatedBy.trim();
    try {
      const { data } = await supabaseClient
        .from('users').select('name').eq('id', senderId).maybeSingle();
      senderName = (data as { name?: string } | null)?.name ?? '동료';
    } catch (err) {
      console.warn('[bulk-assignee-sender-name] 조회 실패 — default 사용:', err);
    }
  }
  // 이전 담당자를 UPDATE 전에 캡처해 두고, 새로 *추가된* 사람에게만 알림을 보낸다.
  // 이 조회가 비면 prevAssignee 가 빈 문자열이 되어 차집합이 전체가 되고,
  // 이미 그 씬을 맡고 있던 사람들에게까지 "새로 배정됐다" 알림이 다시 날아간다.
  // 그래서 (1) URL 길이·응답 행수 한계에 걸리지 않게 100개씩 끊어 읽고,
  //        (2) 값을 못 받은 씬은 '모름'으로 남겨 알림을 아예 보내지 않는다 (잘못 보내는 것보다 낫다).
  const prevAssigneeByUuid = new Map<string, string>();
  if (senderId) {
    const sceneUuidsWithAssigneeChange = updates
      .filter((u) => typeof u.fields.assignee === 'string')
      .map((u) => u.sceneUuid);
    for (const chunk of chunkForInQuery(Array.from(new Set(sceneUuidsWithAssigneeChange)))) {
      try {
        const { data: prevRows, error } = await supabaseClient
          .from('scenes')
          .select('id, assignee')
          .in('id', chunk);
        if (error) throw new Error(error.message);
        for (const r of ((prevRows ?? []) as Array<{ id: string; assignee?: string | null }>)) {
          prevAssigneeByUuid.set(r.id, (r.assignee ?? '').toString().trim());
        }
      } catch (err) {
        console.warn('[bulk-assignee-prev-fetch] 실패 — 해당 묶음은 알림을 건너뜁니다:', err);
      }
    }
  }

  const results = await sbBulkUpdateSceneFields(updates, updatedBy, currentActivityUser?.name ?? null);
  for (const u of updates) {
    const r = results.find((x) => x.sceneUuid === u.sceneUuid);
    if (!r?.success) continue;
    for (const [key, value] of Object.entries(u.fields)) {
      if (value !== undefined) {
        broadcastSceneFieldUpdate(u.sceneUuid, key, value, updatedBy);
      }
    }
    // 담당자 변경 시 알림 분기 (단일 핸들러와 동일 로직)
    if (senderId && typeof u.fields.assignee === 'string' && u.fields.assignee.trim()) {
      const prevAssignee = prevAssigneeByUuid.get(u.sceneUuid);
      if (prevAssignee === undefined) {
        // 이전 담당자를 못 읽은 씬. 빈 문자열로 진행하면 기존 담당자 전원에게 재배정 알림이 간다.
        console.warn('[bulk-assignee-prev-fetch] 이전 담당자 미확인 — 알림 생략:', u.sceneUuid);
        continue;
      }
      await notifyAssigneeChange(u.sceneUuid, prevAssignee, u.fields.assignee.trim(), senderId, senderName);
    }
  }
  return results;
}));
ipcMain.handle('supabase:update-scene-field', wrapIpc(async (_e: unknown, sceneUuid: string, field: string, value: string, senderId?: string) => {
  // v1.25.8 코덱스 1차 P2 fix: 담당자 변경이면 UPDATE 전에 prev 값을 캡처.
  //  AssigneeMultiSelect 가 comma-separated 로 multi-value 저장하므로, 차집합으로 *추가된* 사람만 알림.
  //  prev 캡처를 UPDATE 후에 하면 이미 새 값이 들어있어 차집합이 빈 배열이 됨.
  let prevAssignee = '';
  if (field === 'assignee' && senderId) {
    try {
      const { data: prevRow } = await supabaseClient
        .from('scenes')
        .select('assignee')
        .eq('id', sceneUuid)
        .maybeSingle();
      prevAssignee = ((prevRow as { assignee?: string | null } | null)?.assignee ?? '').toString().trim();
    } catch (err) {
      console.warn('[assignee-prev-fetch] 실패 — prevAssignee 빈 값으로 진행:', err);
    }
  }

  await sbUpdateSceneField(sceneUuid, field, value, senderId);
  // 필드별 활동 기록
  let actionType: ActionType | null = null;
  let actionGroup: ActionGroup | null = null;
  if (field === 'memo')                                     { actionType = 'memo_update'; actionGroup = 'memo'; }
  else if (field === 'assignee')                            { actionType = 'assignee_change'; actionGroup = 'etc'; }
  else if (field === 'layout' || field === 'layoutId')      { actionType = 'layout_change'; actionGroup = 'etc'; }
  else if (field === 'storyboardUrl')                       { actionType = 'image_upload_storyboard'; actionGroup = 'etc'; }
  else if (field === 'guideUrl')                            { actionType = 'image_upload_guide'; actionGroup = 'etc'; }
  if (actionType && actionGroup) {
    await logSceneActivity({
      sceneUuid, actionType, actionGroup,
      detail: actionType.startsWith('image_upload') ? {} : { to: value },
    });
  }
  // v1.25.8: 담당자 변경 시 *추가된* 담당자(들)에게 알림 (DB INSERT + broadcast).
  //  코덱스 1차 P2 fix: AssigneeMultiSelect 가 comma-separated multi-value 를 쓰므로,
  //   prev → new 차집합으로 새로 추가된 사람만 알림. 한 번에 여러 명 추가도 지원.
  //  코덱스 2차 P1 fix: bulk handler 와 공통 헬퍼 notifyAssigneeChange 로 추출 — 중복 제거.
  //  자기 자신 자기에게 배정은 INSERT 단계에서 skip.
  if (field === 'assignee' && value && value.trim() && senderId) {
    const { data: senderUser } = await supabaseClient
      .from('users')
      .select('name')
      .eq('id', senderId)
      .maybeSingle();
    const senderName = (senderUser as { name?: string } | null)?.name ?? '동료';
    await notifyAssigneeChange(sceneUuid, prevAssignee, value.trim(), senderId, senderName);
  }
}));

// v1.25.8 로그인 catch-up — 미읽음 씬 배정 알림 일괄 조회
ipcMain.handle('supabase:fetch-missed-assignment-notifications', wrapIpc(async (
  _e: unknown, userId: string, since: string, limit?: number, before?: string,
) => {
  return await sbFetchMissedAssignmentNotifications(userId, since, limit ?? 100, before);
}));

// v1.25.8 알림 읽음 처리
ipcMain.handle('supabase:mark-assignment-notification-read', wrapIpc(async (
  _e: unknown, notificationId: string,
) => {
  await sbMarkAssignmentNotificationRead(notificationId);
}));

// ─── Users ───
ipcMain.handle('supabase:read-users', wrapIpc(async () => {
  return {
    status: 'authoritative',
    users: (await sbReadUsers()).map(sanitizePublicUser),
  };
}));

function getCanonicalUserIdOrThrow(): string {
  const userId = sessionManager?.getCanonicalUserId();
  if (!userId) throw new Error('로그인된 사용자 세션이 필요합니다 (사용자 관리)');
  return userId;
}

registerUserAdminIpc(ipcMain, {
  getCanonicalUserIdOrThrow,
  addUser: sbAddUserAuthorized,
  updateUser: sbUpdateUserAuthorized,
  deleteUser: sbDeleteUserAuthorized,
  refreshCurrentUser: () => sessionManager.refreshCurrentUser(),
});

// ─── Comments ───
ipcMain.handle('supabase:read-comments', wrapIpc(async (_e: unknown, partUuid: string) => {
  return sbReadComments(partUuid);
}));

// 캐릭터 현황판 상세 스레드 — 캐릭터별 댓글 읽기.
ipcMain.handle('supabase:read-comments-for-character', wrapIpc(async (_e: unknown, characterId: string) => {
  return sbReadCommentsForCharacter(characterId);
}));

ipcMain.handle('supabase:character-comment-summaries', wrapIpc(async (_e: unknown, characterIds: unknown) => {
  const ids = validateCharacterCommentIds(characterIds);
  const ensured = await sessionManager.ensure();
  const userId = sessionManager.getCanonicalUserId();
  const epoch = sessionManager.getEpoch();
  if (!ensured.ok || !userId || ensured.payload.user?.id !== userId || ensured.payload.epoch !== epoch) {
    throw new Error('로그인이 필요합니다.');
  }
  const isCurrent = () => sessionManager.getCanonicalUserId() === userId && sessionManager.getEpoch() === epoch;
  const summaries = await sbReadCharacterCommentSummaries(ids, userId, isCurrent);
  if (!isCurrent()) throw new Error('로그인이 변경됐어요. 다시 조회해주세요.');
  return summaries;
}));

ipcMain.handle('supabase:read-comment-read-states', wrapIpc(async (_e: unknown, userId: string) => {
  const ensured = await sessionManager.ensure();
  const actorId = sessionManager.getCanonicalUserId();
  const epoch = sessionManager.getEpoch();
  if (!ensured.ok || !actorId || ensured.payload.user?.id !== actorId || ensured.payload.epoch !== epoch) {
    throw new Error('로그인이 필요합니다.');
  }
  if (typeof userId !== 'string' || userId.trim() !== actorId) throw new Error('현재 로그인한 사용자의 읽음 기록만 조회할 수 있어요.');
  const isCurrent = () => sessionManager.getCanonicalUserId() === actorId && sessionManager.getEpoch() === epoch;
  const states = await sbReadCommentReadStates(actorId, isCurrent);
  if (!isCurrent()) throw new Error('로그인이 변경됐어요. 다시 조회해주세요.');
  return states;
}));

ipcMain.handle('supabase:upsert-comment-read-state', wrapIpc(async (
  _e: unknown,
  userId: string,
  sceneThreadKey: string,
  lastReadAt: string,
) => {
  await sbUpsertCommentReadState(userId, sceneThreadKey, lastReadAt);
}));

// 한솔 결정 (v1.15.5): 로그인 catch-up — last seen 이후 받은 멘션 댓글 일괄 조회
ipcMain.handle('supabase:fetch-missed-mentions', wrapIpc(async (
  _e: unknown,
  userId: string,
  userName: string,
  since: string,
  limit?: number,
) => {
  return sbFetchMissedMentions(userId, userName, since, limit ?? 50);
}));
ipcMain.handle('supabase:add-comment', wrapIpc(async (_e: unknown, commentId: string, partUuid: string, sceneId: string,
  userId: string, userName: string, text: string, mentions: string[], createdAt: string, images: string[] = [],
  revisionId: string | null = null, parentCommentId: string | null = null,
  characterId: string | null = null, costumeId: string | null = null) => {
  await sbAddComment(commentId, partUuid, sceneId, userId, userName, text, mentions, createdAt, images, revisionId, parentCommentId, characterId, costumeId);
  // 댓글(일반·리테이크·캐릭터 보드 전부)을 남기면 업무 활동 포인트 적립(spec §: comment:<commentId>).
  // 캐릭터 댓글도 적립 대상이므로 아래 캐릭터 early-return 보다 앞에서 호출한다.
  void arcadeService.awardActivity({ activity: 'comment', refId: commentId });
  // 캐릭터 댓글은 씬 기반 활동 기록 경로를 타지 않는다(part/scene 이 없음).
  if (characterId) return;
  // 활동 기록 — partUuid 로 부서/에피소드 + scene UUID 자동 조회
  // (sceneId 가 TEXT 형식이라 scenes 테이블 조회로 UUID 변환 — 그룹화 정확성 + 부서 필터 통과)
  if (currentActivityUser) {
    try {
      const { data: partRow } = await supabaseClient
        .from('parts')
        .select('part_id, department, episodes(episode_number)')
        .eq('id', partUuid)
        .single();
      const part = partRow as { part_id?: string; department?: string; episodes?: { episode_number?: number } } | null;
      const epNum = part?.episodes?.episode_number ?? null;
      const dept = (part?.department === 'bg' || part?.department === 'acting') ? part.department : null;

      // scene UUID 조회 — comment.scene_id (TEXT scene_number) + partUuid 로 scenes 테이블 매칭
      let sceneUuid: string | null = null;
      const { data: sceneRow } = await supabaseClient
        .from('scenes')
        .select('id')
        .eq('part_id', partUuid)
        .eq('scene_number', sceneId)
        .maybeSingle();
      sceneUuid = (sceneRow as { id?: string } | null)?.id ?? null;

      const sceneLabel = epNum && part?.part_id
        ? `EP${String(epNum).padStart(2, '0')} ${part.part_id} #${sceneId}`
        : `씬 ${sceneId}`;
      // v1.18.0: 리비전 맥락 댓글이면 revision_comment 로 기록 (일반 댓글은 comment_add 그대로).
      // detail.revisionId 보존 — 활동 피드에서 클릭 시 라우팅에 활용 가능.
      const isRevisionComment = !!revisionId;
      await sbRecordActivityLog({
        userId: currentActivityUser.id, userName: currentActivityUser.name,
        actionType: isRevisionComment ? 'revision_comment' : 'comment_add',
        actionGroup: 'memo',
        sceneId: sceneUuid, sceneLabel,
        episodeNumber: epNum, department: dept,
        detail: isRevisionComment
          ? { commentId, revisionId, textPreview: text.slice(0, 60) }
          : { commentId, textPreview: text.slice(0, 60) },
      });
    } catch { /* 무시 */ }
  }
}));
ipcMain.handle('supabase:edit-comment', wrapIpc(async (_e: unknown, commentId: string, text: string, mentions: string[], images?: string[]) => {
  await sbEditComment(commentId, text, mentions, images);
}));
ipcMain.handle('supabase:delete-comment', wrapIpc(async (_e: unknown, commentId: string) => {
  await sbDeleteComment(commentId);
}));

// ─── v1.26.0: 댓글 이모지 리액션 ───
ipcMain.handle('supabase:add-comment-reaction', wrapIpc(async (_e: unknown, commentId: string, emoji: string, userId: string, userName: string) => {
  await sbAddCommentReaction(commentId, emoji, userId, userName);
}));
ipcMain.handle('supabase:remove-comment-reaction', wrapIpc(async (_e: unknown, commentId: string, emoji: string, userId: string) => {
  await sbRemoveCommentReaction(commentId, emoji, userId);
}));
ipcMain.handle('supabase:get-comment-reactions-bulk', wrapIpc(async (_e: unknown, commentIds: string[]) => {
  return sbGetCommentReactionsBulk(commentIds);
}));

// ─── v1.26.0: 이미지 버전 관리 ───
ipcMain.handle('supabase:list-image-versions', wrapIpc(async (_e: unknown, sceneId: string, imageType: 'storyboard' | 'guide') => {
  return sbListImageVersions(sceneId, imageType);
}));
ipcMain.handle('supabase:add-image-version', wrapIpc(async (_e: unknown, params: {
  sceneId: string;
  imageType: 'storyboard' | 'guide';
  kind: 'replace' | 'annotate';
  url: string;
  baseVersionNo?: number;
  createdBy: string;
  description?: string | null;
}) => {
  const version = await sbAddImageVersion(params);

  if (params.kind === 'annotate') {
    const actionType: ActionType = params.imageType === 'storyboard'
      ? 'image_annotate_storyboard'
      : 'image_annotate_guide';
    const description = params.description?.trim();
    await logSceneActivity({
      sceneUuid: params.sceneId,
      actionType,
      actionGroup: 'memo',
      detail: {
        imageType: params.imageType,
        kind: params.kind,
        versionNo: version.versionNo,
        baseVersionNo: version.baseVersionNo,
        ...(description ? { descriptionPreview: description.slice(0, 60) } : {}),
      },
    });
  }

  return version;
}));
ipcMain.handle('supabase:delete-image-version', wrapIpc(async (_e: unknown, versionId: string) => {
  await sbDeleteImageVersion(versionId);
}));

// ─── Supabase: 비공개 캘린더 이벤트 ───
// 권한: 렌더러가 보낸 userId/input.user_id 를 그대로 믿지 않고, 메인 세션에 저장된
// 현재 로그인 사용자 ID 로 강제(또는 검증) 한다. 악성/오작동 렌더러가 다른 사용자의
// 비공개 일정을 읽거나 수정하는 경로 차단.
function getSessionUserIdOrThrow(): string {
  const s = lastKnownSession as { user?: { id?: string } } | null;
  const id = s?.user?.id;
  if (!id) throw new Error('세션에 로그인 사용자 정보가 없습니다 (비공개 일정)');
  return id;
}

/** replacement 생성의 actor/epoch는 첫 persistence await 전에 고정한다. */
function getSessionOriginOrThrow(): { userId: string; epoch: number; role: 'admin' | 'user' } {
  const session = lastKnownSession as {
    user?: { id?: string; role?: unknown };
    epoch?: unknown;
  } | null;
  const userId = session?.user?.id;
  const epoch = session?.epoch;
  if (!userId || typeof epoch !== 'number' || !Number.isSafeInteger(epoch) || epoch < 0) {
    throw new Error('세션에 로그인 사용자 정보가 없습니다 (비공개 일정)');
  }
  return {
    userId,
    epoch,
    // 알 수 없는 role을 admin으로 넓히지 않는다. 정상 세션에는 Supabase role이 들어온다.
    role: session.user?.role === 'admin' ? 'admin' : 'user',
  };
}

// 간트 RPC 는 actor id 대신 서버 세션 토큰을 받는다. canonical 사용자와 일치할 때만 토큰이 나간다.
setGanttSessionTokenResolver({ tokenFor: (actorId) => sessionManager.getSessionTokenFor(actorId) });
registerBackgroundIpc({
  ipc: ipcMain,
  store: createBackgroundStore(supabaseClient, { tokenFor: actorId => sessionManager.getSessionTokenFor(actorId) }),
  getSessionOriginOrThrow,
  onChanged: () => broadcastToAllWindows('background:changed', {}),
  uploadImage: uploadBackgroundImage,
  readImageFile: filePath => readBackgroundImageFile(filePath, { decode: buffer => nativeImage.createFromBuffer(buffer) }),
  readClipboardFilePath: () => clipboardImageFilePath(format => clipboard.readBuffer(format)),
});
// The unsaved map edits this PC keeps, one file per account in the app's folder. Nothing of it goes to Supabase.
const backgroundKeptEdits = createKeptEditsStore(getDataPath());
registerKeptEditsIpc({ ipc: ipcMain, getSessionOriginOrThrow, store: backgroundKeptEdits });
// 사무실 배치(1단계): 계정마다 앱 폴더의 파일 하나. Supabase 로 보내지 않는다.
const officeLayouts = createOfficeLayoutStore(getDataPath());
registerOfficeLayoutIpc({ ipc: ipcMain, getSessionOriginOrThrow, store: officeLayouts });
const officeArts = createOfficeArtFileStore(getDataPath());
registerOfficeArtIpc({ ipc: ipcMain, getSessionOriginOrThrow, store: officeArts });
// '같이 있기'(2단계)의 맞춤 표(office-sync.<계정>.json)와, 고르지 않은 쪽을 이 PC 에 남기는 길.
const officeSyncs = createOfficeSyncFileStore(getDataPath());
registerOfficeTogetherFilesIpc({ ipc: ipcMain, getSessionOriginOrThrow, layouts: officeLayouts, arts: officeArts, syncs: officeSyncs, canWrite: officeMayWrite(app.isPackaged) });
// 내 캐릭터의 액팅: 옷 한 벌마다 파일 하나(office-acts.<계정>.<조각>.json).
const officeActsFiles = createOfficeActsFiles(getDataPath());
registerOfficeActsFilesIpc({ ipc: ipcMain, getSessionOriginOrThrow, store: officeActsFiles });
// 사무실 벽의 화이트보드: 기존 공유 화이트보드 파일과 같은 폴더(보드 번호마다 파일 하나)와 그 안의 보관함(PNG).
// 넷째 인자: 그 폴더가 공유 드라이브 쪽인지 — getSharedWhiteboardDir 가 공유 드라이브를 고를 때 돌려주는 바로 그 값과 견준다.
// 드라이브가 안 붙어 이 PC 의 shared-whiteboard 폴더를 고른 동안에는 2번부터의 보드를 읽지도 쓰지도 않는다(electron/officeBoardFiles.ts).
registerOfficeBoardIpc({
  ipc: ipcMain,
  getSessionOriginOrThrow,
  files: createOfficeBoardFiles(getSharedWhiteboardDir, undefined, undefined, (folder) => folder === SHARED_DRIVE_BASE),
});
// BAE경: 세션 토큰 래퍼만 부른다. OpenAI 키는 이 프로세스의 메모리에만 있다 (계획 14의 4장).
const baeStore = createBaeStore(supabaseClient, { tokenFor: actorId => sessionManager.getSessionTokenFor(actorId) });
const baeKeyring = createBaeKeyring(actorId => baeStore.getKey(actorId));
registerBaeIpc({
  ipc: ipcMain,
  store: baeStore,
  keyring: baeKeyring,
  getSessionOriginOrThrow,
  onChanged: what => broadcastToAllWindows('bae:changed', { what }),
  // 팀 비용 CSV (8단계): 글은 메인이 서버 표로 만들고, 자리는 사용자가 저장 창에서 고른다.
  saveText: async (defaultName, text) => {
    const opts = { defaultPath: path.join(app.getPath('downloads'), defaultName), filters: [{ name: 'CSV', extensions: ['csv'] }] };
    const r = mainWindow && !mainWindow.isDestroyed() ? await dialog.showSaveDialog(mainWindow, opts) : await dialog.showSaveDialog(opts);
    if (r.canceled || !r.filePath) return null;
    await fs.promises.writeFile(r.filePath, text, 'utf8');
    return r.filePath;
  },
});
// BAE경 9단계 코멘트: 기록 한 건 = 댓글 스레드 하나. bae_gyeong_session_comment_* 래퍼만 부른다(씬 댓글의 방송 · 행 캐시를 타지 않는다).
const baeComments = createBaeCommentsStore(supabaseClient, { tokenFor: actorId => sessionManager.getSessionTokenFor(actorId) });
registerBaeCommentsIpc({
  ipc: ipcMain,
  store: baeComments,
  getSessionOriginOrThrow,
  onChanged: () => broadcastToAllWindows('bae-comments:changed', {}),
  deleteImage: url => storageDeleteImage(url),
});
// BAE경 만들기: 이 PC 보관함(%LOCALAPPDATA%) · 못 보낸 것 줄 · 작업 흐름 (계획 14의 5장).
const baeMain = startBaeMain({
  ipc: ipcMain,
  store: baeStore,
  rpc: supabaseClient,
  keyring: baeKeyring,
  storage: () => supabaseClient.storage.from('scene-images'),
  getSessionOriginOrThrow,
  tokenFor: actorId => sessionManager.getSessionTokenFor(actorId),
  broadcast: (channel, payload) => broadcastToAllWindows(channel, payload),
  saveAs: async (defaultName, bytes) => {
    const opts = { defaultPath: path.join(app.getPath('downloads'), defaultName), filters: [{ name: 'PNG', extensions: ['png'] }] };
    const r = mainWindow && !mainWindow.isDestroyed() ? await dialog.showSaveDialog(mainWindow, opts) : await dialog.showSaveDialog(opts);
    if (r.canceled || !r.filePath) return null;
    await fs.promises.writeFile(r.filePath, bytes);
    return r.filePath;
  },
  appVersion: app.getVersion(),
  localAppData: process.env.LOCALAPPDATA || app.getPath('userData'),
});
// 가이드 그림 작업 폴더 제안 — 공유 드라이브 폴더의 한 단계 목록과 탐색기 복사 그림 경로만(설계 2026-11-10 6절).
registerWorkFolderSuggestIpc({
  ipc: ipcMain,
  readClipboardFilePath: () => clipboardImageFilePath(format => clipboard.readBuffer(format)),
  readDir: dir => fs.promises.readdir(dir, { withFileTypes: true }),
  isAllowedPath: isSharedDrivePath,
});
calendarStore.setCalendarSessionTokenResolver({ tokenFor: (actorId) => sessionManager.getSessionTokenFor(actorId) });
registerCalendarSubscriptionIpc({
  getSessionOriginOrThrow,
  service: createCalendarSubscriptionService({
    rpc: (name, args) => supabaseClient.rpc(name, args),
    tokenFor: actorId => sessionManager.getSessionTokenFor(actorId),
    baseUrl: 'https://mpqifkpxalwxgcrddchv.supabase.co',
  }),
});
registerGanttIpc({
  getSessionOriginOrThrow,
  onChanged: () => {
    broadcastToAllWindows('gantt:changed', {});
    broadcastToAllWindows('calendar:changed', { action: 'UPDATE' });
  },
});

// 팀 할 일(피드백 58)도 간트와 같은 세션 토큰 경계. 토큰은 store 안에서만 소비되고 응답에 실리지 않는다.
setThreadTodoSessionTokenResolver({ tokenFor: (actorId) => sessionManager.getSessionTokenFor(actorId) });
registerThreadTodoIpc({ getSessionOriginOrThrow, onChanged: () => broadcastToAllWindows('thread-todos:changed', {}) });

// 사무실 공지 게시판(사무실 PR 1-6)도 같은 세션 토큰 경계 — 화면은 메모지의 내용·자리만 보내고, 바뀌면 내용 없는 신호만 받는다.
setOfficeNotesSessionTokenResolver({ tokenFor: (actorId) => sessionManager.getSessionTokenFor(actorId) });
registerOfficeNotesIpc({ getSessionOriginOrThrow, onChanged: () => broadcastToAllWindows('office-notes:changed', {}) });

// 이 PC 가 오늘 사무실 때문에 쓴 수(office-usage.<계정>.json). 아래의 요청 문과 실시간 채널이 같은 수를 고친다.
const officeUsage = createOfficeUsageStore(getDataPath());
// 사무실 '같이 있기'(2단계)도 같은 세션 토큰 경계 — 토큰과 방 이름은 메인 밖으로 나가지 않고, 개발 실행은 서버에 쓰지 않는다.
setOfficeServerSessionTokenResolver({ tokenFor: (actorId) => sessionManager.getSessionTokenFor(actorId) });
officeServer = registerOfficeServerIpc({
  getSessionOriginOrThrow,
  packaged: app.isPackaged,
  ...officeUsage.gate(() => getSessionOriginOrThrow().userId),
  actsSeen: createOfficeActsSeen(getDataPath()),
  // 본 창(메뉴 · 화면의 문)과, 열려 있으면 사무실 새 창(그 창의 사무실)이 함께 받는다.
  send: (access) => {
    for (const win of new Set([mainWindow, officeWindows.screen()])) if (win && !win.isDestroyed()) win.webContents.send('office-access:changed', access);
  },
  onRoomChange: (now) => { officeLive?.room(now); crazyLive?.room(now); },
});
registerOfficePhotoIpc({
  ipc: ipcMain, getSessionOriginOrThrow,
  access: () => officeServer?.access() ?? null,
  // 사무실 화면(새 창이 열려 있으면 그 창, 아니면 본 창)의 맨 위 프레임에서 온 것만.
  fromScreen: (event) => officeWindows.isScreen(event),
  desktop: () => app.getPath('desktop'),
  decode: (bytes) => nativeImage.createFromBuffer(bytes),
  copy: (image) => {
    clipboard.writeImage(image);
    const original = image.getSize(), copied = clipboard.readImage().getSize();
    return original.width === copied.width && original.height === copied.height;
  },
});
// 그 실시간 채널: 사무실을 보고 있고 같이 있기가 켜져 있을 때만 붙고, 본 채널이 흔들리면 먼저 빠진다(electron/officeLiveChannel.ts).
officeLive = createOfficeLiveChannel({
  client: supabaseClient,
  access: () => officeServer?.access() ?? null,
  refresh: async () => officeServer?.refresh() ?? false,
  usage: officeUsage,
  requestBudget: OFFICE_REQUESTS.day,
  // 사무실 화면으로만(새 창이 열려 있으면 그 창).
  event: (event) => { const win = officeWindows.screen(); if (win) win.webContents.send('office-live:event', event); },
  dev: !app.isPackaged,
});
registerOfficeLiveIpc({
  ipc: ipcMain, live: officeLive, getSessionOriginOrThrow,
  fromScreen: (event) => officeWindows.isScreen(event),
});
// '미친놈들 아케이드'의 인터넷 방(electron/crazyChannel.ts). 채널도 하루 몫도 사무실 통로와 따로다.
crazyLive = createCrazyChannel({
  client: supabaseClient,
  access: () => officeServer?.access() ?? null,
  usage: officeUsage,
  event: (event) => { const win = officeWindows.screen(); if (win) win.webContents.send('crazy-live:event', event); },
  dev: !app.isPackaged,
});
registerCrazyLiveIpc({
  ipc: ipcMain, live: crazyLive, getSessionOriginOrThrow,
  fromScreen: (event) => officeWindows.isScreen(event),
});

// 씬 댓글 서버 알림(씬 댓글 B안 PR 6)도 같은 세션 토큰 경계 — 렌더러는 커서·댓글 id 만 보내고 '내 줄'만 받는다.
setCommentNotificationSessionTokenResolver({ tokenFor: (actorId) => sessionManager.getSessionTokenFor(actorId) });
registerCommentNotificationIpc({ getSessionOriginOrThrow });

registerLegacyPrivateEventIpc(ipcMain, {
  getSessionUserIdOrThrow,
  assertLiveUser: async (userId) => {
    await calendarStore.getUserRole(userId);
  },
  readEvents: (userId) => sbReadPrivateEvents(userId),
  addEvent: (input) => sbAddPrivateEvent(
    input as Parameters<typeof sbAddPrivateEvent>[0],
  ),
  getEventOwner: (eventId) => sbGetPrivateEventOwner(eventId),
  updateEvent: (eventId, ownerId, updates) => sbUpdatePrivateEvent(
    eventId,
    ownerId,
    updates as Parameters<typeof sbUpdatePrivateEvent>[2],
  ),
  deleteEvent: (eventId) => sbDeletePrivateEvent(eventId),
});

setCalendarChangedLocalListener((payload) => {
  broadcastTrustedSharedCalendarChangeToWindows(
    mainWindow,
    widgetWindows.values(),
    payload,
  );
  // 이 PC 에서 고친 일정은 실시간이 끊겨 있어도 알림용 목록에 바로 반영한다(v1.149.1 리뷰).
  calendarReminders.invalidate();
});

// 알림용 일정 목록은 바뀜 신호(실시간 캘린더·간트 변경, 재연결, 이 PC 의 일정 저장)가 올 때나 29분마다만 다시 읽는다.
// 실시간이 끊겨 신호를 못 받는 동안은 5분마다(놓친 신호 때문에 알림이 따라잡기 구간을 벗어나지 않게).
const calendarReminders = registerCalendarReminders(
  getSessionOriginOrThrow,
  () => { mainWindow?.show(); mainWindow?.focus(); },
  undefined,
  () => currentRealtimeStatus === 'SUBSCRIBED',
);
calendarNotificationDrain = registerCalendarIpc({
  getSessionUserIdOrThrow,
  getSessionOriginOrThrow,
  createLegacyPrivateEvent: (input, actorId) => sbAddPrivateEvent({
    ...input,
    user_id: actorId,
  }),
  deleteLegacyPrivateEvent: (eventId, actorId) => (
    sbDeletePrivateEventForOwner(eventId, actorId)
  ),
  deleteLegacyPrivateSourceEvent: (eventId, actorId) => (
    sbDeletePrivateEventForOwnerIfPresent(eventId, actorId)
  ),
  getLegacyPrivateEventOwner: (eventId) => sbGetPrivateEventOwner(eventId),
  createGoogleEvent: (calendarId, input) => (
    gcal.insertEvent(calendarId, input as gcal.GCalEventInput)
  ),
  deleteGoogleEvent: (calendarId, eventId) => gcal.deleteEvent(calendarId, eventId),
  getGoogleEvent: (calendarId, eventId) => gcal.getEvent(calendarId, eventId),
  onCommittedReplacementDelete: (payload) => {
    broadcastCommittedCalendarDeleteToWindows(mainWindow, widgetWindows.values(), payload);
  },
});

// ─── 외부 캘린더(ICS) 구독 ───
// 저장 경로는 portable 빌드에서 exe 기준 경로가 임시 폴더라 userData로 고정한다.
const ICS_SUBSCRIPTIONS_FILE = 'ics-subscriptions.json';

const icsSubscriptionStore = createIcsSubscriptionStore({
  readSubscriptionsFile: async () => {
    try {
      return await fs.promises.readFile(path.join(getDataPath(), ICS_SUBSCRIPTIONS_FILE), 'utf8');
    } catch (error) {
      // 파일이 없을 때만 '빈 목록'이다. 백신 잠금(EBUSY/EPERM) 같은 일시적 실패를 null로
      // 접으면 store가 빈 목록을 확정하고 다음 저장이 멀쩡한 구독을 통째로 지운다.
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return null;
      throw error;
    }
  },
  writeSubscriptionsFile: async (contents) => {
    const dir = getDataPath();
    ensureDir(dir);
    // 임시 파일에 먼저 쓰고 원자 교체 — 쓰는 도중 앱이 죽어도 원본이 반쯤 남지 않는다.
    const target = path.join(dir, ICS_SUBSCRIPTIONS_FILE);
    const temp = `${target}.tmp`;
    await fs.promises.writeFile(temp, contents, 'utf8');
    await fs.promises.rename(temp, target);
  },
  backupSubscriptionsFile: async () => {
    const target = path.join(getDataPath(), ICS_SUBSCRIPTIONS_FILE);
    try {
      await fs.promises.rename(target, `${target}.bak`);
    } catch {
      // 백업할 원본이 없거나 옮기지 못해도 저장 자체는 이어 간다.
    }
  },
  fetchText: createIcsTextFetcher({
    get: (url, onResponse) => {
      const transport = url.startsWith('http://') ? httpGet : httpsGet;
      const request = transport(url, {
        headers: { accept: 'text/calendar, text/plain;q=0.9, */*;q=0.8' },
        timeout: 20_000,
      }, (response) => onResponse(response as unknown as IcsHttpResponse));
      return request as unknown as IcsHttpRequest;
    },
  }),
  createId: () => randomUUID(),
  now: () => new Date(),
  publishChanged: (payload) => broadcastToAllWindows('ics:changed', payload),
});

const icsSubscriptionIpc = registerIcsSubscriptionIpc({
  store: icsSubscriptionStore,
  handle: (channel, handler) => {
    ipcMain.handle(channel, wrapIpc(async (_event: unknown, ...args: unknown[]) => handler(...args)));
  },
  setInterval: (handler, intervalMs) => setInterval(handler, intervalMs),
  clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
  logWarning: (message, error) => console.warn(message, error),
});
void icsSubscriptionIpc.primeOnStartup();

// ─── Revisions ───
const retakeNotificationService = new RetakeNotificationService({
  getActor: async (): Promise<RetakeNotificationActor> => {
    const ensured = await sessionManager.ensure();
    const userId = sessionManager.getCanonicalUserId();
    const epoch = sessionManager.getEpoch();
    if (!ensured.ok || !userId || ensured.payload.user?.id !== userId || ensured.payload.epoch !== epoch) {
      throw new Error('로그인이 필요합니다.');
    }
    // Capture the authenticated session before persistence; Slack directory availability is not a save precondition.
    const user = ensured.payload.user;
    return {
      id: user.id, name: user.name, epoch,
      role: typeof user.role === 'string' ? user.role : 'user',
      isCompositor: user.isCompositor === true,
      slackId: typeof user.slackId === 'string' ? user.slackId : undefined,
    };
  },
  isActorCurrent: (actor) => sessionManager.getCanonicalUserId() === actor.id && sessionManager.getEpoch() === actor.epoch,
  readRevision: sbReadRevisionById,
  readUsers: sbReadUsers,
  sendSlack: (payload, isCurrent) => postSlackWebhook(SLACK_WEBHOOK_URL, payload, 'Retake Slack', 8_000, isCurrent),
  broadcast: broadcastRetakeReminder,
  onDeliveryResult: (payload) => {
    if (sessionManager.getCanonicalUserId() !== payload.userId || sessionManager.getEpoch() !== payload.epoch) return;
    broadcastToAllWindows('supabase:broadcast-event', { event: 'retake-delivery-result', payload });
  },
  createEventId: randomUUID,
});
ipcMain.handle('supabase:remind-retake', wrapIpc(async (_e: unknown, revisionId: string) => {
  return retakeNotificationService.remind(revisionId);
}));
ipcMain.handle('supabase:read-revisions', wrapIpc(async () => {
  const actor = await retakeNotificationService.captureActor();
  const isCurrent = () => sessionManager.getCanonicalUserId() === actor.id && sessionManager.getEpoch() === actor.epoch;
  const revisions = await sbReadRevisions(isCurrent);
  if (!isCurrent()) throw new Error('로그인이 변경됐어요. 다시 시도해주세요.');
  return revisions;
}));

ipcMain.handle('supabase:read-revision-by-id', wrapIpc(async (_event, revisionId: string) => {
  const actor = await retakeNotificationService.captureActor();
  const isCurrent = () => sessionManager.getCanonicalUserId() === actor.id && sessionManager.getEpoch() === actor.epoch;
  const revision = await sbReadRevisionById(revisionId, isCurrent);
  if (!isCurrent()) throw new Error('로그인이 변경됐어요. 다시 시도해주세요.');
  return revision;
}));
ipcMain.handle('supabase:add-revision', wrapIpc(async (_e: unknown, id: string, partUuid: string, sceneId: string,
    revisionNo: number, status: string, priority: string, description: string, frameNo: string,
    imageUrl: string, department: string, lookupDepartment: string, requesterId: string, requesterName: string, assignee: string, createdAt: string,
    notifyUserIdsJson?: string, assigneeIdsJson?: string, setId?: string) => {
    const notificationActor = await retakeNotificationService.captureActor();
    await sbAddRevision(id, partUuid, sceneId, revisionNo, status, priority, description, frameNo, imageUrl, department, lookupDepartment, requesterId, requesterName, assignee, createdAt, notifyUserIdsJson, assigneeIdsJson, setId);
    retakeNotificationService.startAssignmentDelivery(id, notificationActor);
    if (currentActivityUser) {
      try {
        // sceneId 가 sceneKey 형식 (예: 'EP02:A:35') 일 수 있으므로 파싱 + raw- prefix 디코드 (Codex P2)
        const sceneNumber = parseRevisionSceneKey(sceneId);

        // 저장된 row 에서 정확한 part_id (UUID) 조회 — partUuid 가 빈 문자열일 수 있어 직접 사용 못 함
        const { data: revRow } = await supabaseClient
          .from('comp_revisions')
          .select('part_id, parts(part_id, episodes(episode_number))')
          .eq('id', id)
          .single();
        const rev = revRow as {
          part_id?: string;
          parts?: { part_id?: string; episodes?: { episode_number?: number } };
        } | null;
        const resolvedPartUuid = rev?.part_id ?? null;
        const epNum = rev?.parts?.episodes?.episode_number ?? null;
        const partLabel = rev?.parts?.part_id ?? null;

        // sceneNumber 매칭 — scene_number 컬럼 형식이 'a001' / '1' / '001' 중 하나일 수 있어
        // 여러 후보를 순서대로 시도. 마지막 fallback 으로 part 의 모든 scenes fetch + 끝자리 정수 비교.
        let sceneUuid: string | null = null;
        if (resolvedPartUuid && sceneNumber) {
          const numeric = sceneNumber.replace(/\D/g, '');   // 'a035' → '035', '35' → '35'
          const candidates = Array.from(new Set([
            sceneNumber,
            numeric,
            numeric.replace(/^0+/, '') || numeric,           // '35'
            numeric.padStart(3, '0'),                        // '035'
            `a${numeric.padStart(3, '0')}`,                  // 'a035'
            `ac${numeric.padStart(3, '0')}`,                 // 'ac035'
          ]));
          for (const candidate of candidates) {
            const { data: sceneRow } = await supabaseClient
              .from('scenes')
              .select('id')
              .eq('part_id', resolvedPartUuid)
              .eq('scene_number', candidate)
              .maybeSingle();
            if (sceneRow) {
              sceneUuid = (sceneRow as { id?: string }).id ?? null;
              if (sceneUuid) break;
            }
          }
          // 마지막 fallback — part 의 모든 scenes fetch 후 끝자리 정수 비교
          if (!sceneUuid && numeric) {
            const target = parseInt(numeric, 10);
            if (Number.isFinite(target)) {
              const { data: allScenes } = await supabaseClient
                .from('scenes')
                .select('id, scene_number')
                .eq('part_id', resolvedPartUuid);
              // 끝자리 정수가 같은 모든 후보 — 1개일 때만 안전하게 매칭, 충돌 시 null (false positive 방지)
              const matches = (allScenes as { id: string; scene_number: string }[] | null ?? [])
                .filter((s) => parseInt(s.scene_number.replace(/\D/g, ''), 10) === target);
              sceneUuid = matches.length === 1 ? matches[0].id : null;
            }
          }
        }

        const dept = department === 'bg' || department === 'acting' ? department : null;
        const sceneLabel = epNum && partLabel
          ? `EP${String(epNum).padStart(2, '0')} ${partLabel} #${sceneNumber} 리비전 #${revisionNo}`
          : `씬 ${sceneNumber} 리비전 #${revisionNo}`;
        await sbRecordActivityLog({
          userId: currentActivityUser.id, userName: currentActivityUser.name,
          actionType: 'revision_add', actionGroup: 'memo',
          sceneId: sceneUuid, sceneLabel,
          episodeNumber: epNum, department: dept,
          // v1.24.0: revisionNumber 도 detail 에 저장 → activityLabels 가 "re#N" 표기.
          detail: { revisionId: id, revisionNumber: revisionNo, descriptionPreview: description.slice(0, 60) },
        });
      } catch { /* 무시 */ }
    }
  }));
ipcMain.handle('supabase:update-revision', wrapIpc(async (_e: unknown, id: string, updates: Record<string, string>) => {
  // 권한 검증은 클라이언트 가드(revisionWorkflow canActAsAssignee/canReassignRevision/canFinalResolveRevision)에
  // 위임한다 — spec §5: DB RLS allow-all, 클라이언트 단 가드 기준(의도된 설계). delete-revision 만 신뢰 세션을
  // 별도 확인하는 비대칭은 삭제의 감사 귀속(Codex #8) 목적이며 실수가 아니다.
  // 리테이크 허브 2단계: __op 는 활동기록 분기 전용 신호 — DB 로는 보내지 않는다(fieldMap 미등록이라 분리).
  const { __op, ...dbUpdates } = updates;
  const reassignmentNotification = typeof dbUpdates.assigneeIds === 'string'
    ? await retakeNotificationService.captureReassignment(id, dbUpdates.assigneeIds)
    : null;
  const { affected: revisionAffected } = await sbUpdateRevision(id, dbUpdates);
  if (!revisionAffected) return { affected: false };
  if (reassignmentNotification) {
    retakeNotificationService.startReassignmentDelivery(id, reassignmentNotification);
  }
  // status 전이/담당 워크플로우 활동 기록. 한솔 결정 (2026-05-02): 진행중도 audit.
  // 우선순위: 최종완료 > 재배정(동반 status 전이보다 우선, 한솔 §7.3 '재배정 포함') > 담당완료 > 진행중 > 해결.
  // 주의: finalResolvedAt 이 빈 문자열('')이면(최종완료 되돌리기) truthy 아님 → 분기 제외(의도된 조용한 스킵).
  let statusActionType: ActionType | null = null;
  if (__op === 'revert_final') {
    // 최종완료 되돌리기는 활동기록 스킵 — finalResolvedAt='' 가 falsy 라 아래 status 분기로 fall-through 하면
    // 'revision_assignee_done'('담당 완료')로 오기록되던 문제 방지 (Codex P2).
    statusActionType = null;
  } else if (dbUpdates.finalResolvedAt) statusActionType = 'revision_final_resolve';
  else if (__op === 'reassign') statusActionType = 'revision_reassign';
  else if (dbUpdates.status === 'assignee_done') statusActionType = 'revision_assignee_done';
  else if (dbUpdates.status === 'in_progress') statusActionType = 'revision_in_progress';
  else if (dbUpdates.status === 'resolved') statusActionType = 'revision_resolve';
  else if (dbUpdates.assigneeIds) statusActionType = 'revision_reassign';
  // 실제 리비전 행이 '담당 완료'로 전이될 때만 업무 활동 포인트 적립(삭제된/없는 리비전·재배정·해결·진행중 제외).
  if (revisionAffected && statusActionType === 'revision_assignee_done') {
    void arcadeService.awardActivity({ activity: 'retake-done', refId: id });
  }
  if (currentActivityUser && statusActionType) {
    try {
      const { data: revRow } = await supabaseClient
        .from('comp_revisions')
        .select('scene_id, revision_no, department, part_id, parts(part_id, episodes(episode_number))')
        .eq('id', id)
        .single();
      const rev = revRow as {
        scene_id?: string;
        revision_no?: number;
        department?: string;
        part_id?: string;        // comp_revisions.part_id (UUID)
        parts?: { part_id?: string; episodes?: { episode_number?: number } };  // parts.part_id (TEXT 라벨)
      } | null;
      const dept = (rev?.department === 'bg' || rev?.department === 'acting') ? rev.department : null;
      const epNum = rev?.parts?.episodes?.episode_number ?? null;

      // scene UUID 조회 — rev.scene_id 는 sceneKey 형식 (예: 'EP02:A:35') 이므로 파싱 + raw- 디코드 (Codex P2)
      // sceneNumber 매칭은 revision_add 와 동일하게 다중 후보 시도 (한솔 피드백 2026-05-02).
      let sceneUuid: string | null = null;
      const sceneNumber = rev?.scene_id ? parseRevisionSceneKey(rev.scene_id) : null;
      if (rev?.part_id && sceneNumber) {
        const numeric = sceneNumber.replace(/\D/g, '');
        const candidates = Array.from(new Set([
          sceneNumber,
          numeric,
          numeric.replace(/^0+/, '') || numeric,
          numeric.padStart(3, '0'),
          `a${numeric.padStart(3, '0')}`,
          `ac${numeric.padStart(3, '0')}`,
        ]));
        for (const candidate of candidates) {
          const { data: sceneRow } = await supabaseClient
            .from('scenes')
            .select('id')
            .eq('part_id', rev.part_id)
            .eq('scene_number', candidate)
            .maybeSingle();
          if (sceneRow) {
            sceneUuid = (sceneRow as { id?: string }).id ?? null;
            if (sceneUuid) break;
          }
        }
        if (!sceneUuid && numeric) {
          const target = parseInt(numeric, 10);
          if (Number.isFinite(target)) {
            const { data: allScenes } = await supabaseClient
              .from('scenes')
              .select('id, scene_number')
              .eq('part_id', rev.part_id);
            const matches = (allScenes as { id: string; scene_number: string }[] | null ?? [])
              .filter((s) => parseInt(s.scene_number.replace(/\D/g, ''), 10) === target);
            sceneUuid = matches.length === 1 ? matches[0].id : null;
          }
        }
      }

      const sceneLabel = epNum && rev?.parts?.part_id && sceneNumber
        ? `EP${String(epNum).padStart(2, '0')} ${rev.parts.part_id} #${sceneNumber} 리비전 #${rev.revision_no ?? '?'}`
        : `리비전 #${rev?.revision_no ?? '?'}`;
      await sbRecordActivityLog({
        userId: currentActivityUser.id, userName: currentActivityUser.name,
        actionType: statusActionType, actionGroup: 'memo',
        sceneId: sceneUuid, sceneLabel,
        episodeNumber: epNum, department: dept,
        detail: {
          revisionId: id,
          // v1.24.0: 차수 + description 도 같이 보존 → activityLabels 가 "re#N · 메모" 표기 가능.
          ...(typeof rev?.revision_no === 'number' ? { revisionNumber: rev.revision_no } : {}),
          newStatus: updates.status,
          // 해결 멘트(resolvedNote)가 같이 update 되면 detail 에 보존 — 댓글창/히스토리 인라인 표시용 (한솔 2026-05-02)
          ...(updates.resolvedNote ? { resolvedNote: updates.resolvedNote.slice(0, 80) } : {}),
        },
      });
    } catch { /* 무시 */ }
  }
  return { affected: true };
}));
// Codex 리뷰 #8 P1: 리비전 삭제는 renderer-provided userId 를 신뢰하면 안 됨.
// 신뢰된 출처(메모리 session + auth.json 파일)에서 직접 해석.
function resolveTrustedCurrentUserId(): string | null {
  const memId = (lastKnownSession as { user?: { id?: string } } | null)?.user?.id ?? null;
  let fileId: string | null = null;
  try {
    const authPath = path.join(getDataPath(), 'auth.json');
    if (fs.existsSync(authPath)) {
      const raw = fs.readFileSync(authPath, { encoding: 'utf-8' });
      const session = JSON.parse(raw) as { userId?: string } | null;
      fileId = session?.userId ?? null;
    }
  } catch { /* ignore */ }
  // 둘 다 있으면 반드시 일치해야 신뢰 (세션 위변조 방어)
  if (memId && fileId) return memId === fileId ? memId : null;
  return memId ?? fileId;
}

ipcMain.handle('supabase:delete-revision', wrapIpc(async (_e: unknown, id: string) => {
  const userId = resolveTrustedCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');

  // 삭제 전에 메타 조회 — 활동 기록용 (한솔 요청 2026-05-02).
  let auditMeta: {
    sceneUuid: string | null;
    sceneLabel: string;
    epNum: number | null;
    dept: 'bg' | 'acting' | null;
    revisionNo: number | null;
  } | null = null;
  if (currentActivityUser) {
    try {
      const { data: revRow } = await supabaseClient
        .from('comp_revisions')
        .select('scene_id, revision_no, department, part_id, parts(part_id, episodes(episode_number))')
        .eq('id', id)
        .single();
      const rev = revRow as {
        scene_id?: string;
        revision_no?: number;
        department?: string;
        part_id?: string;
        parts?: { part_id?: string; episodes?: { episode_number?: number } };
      } | null;
      const sceneNumber = rev?.scene_id ? parseRevisionSceneKey(rev.scene_id) : null;
      const dept = (rev?.department === 'bg' || rev?.department === 'acting') ? rev.department : null;
      const epNum = rev?.parts?.episodes?.episode_number ?? null;
      const partLabel = rev?.parts?.part_id ?? null;

      // sceneUuid 매칭 — revision_add 와 동일한 다중 후보 패턴
      let sceneUuid: string | null = null;
      if (rev?.part_id && sceneNumber) {
        const numeric = sceneNumber.replace(/\D/g, '');
        const candidates = Array.from(new Set([
          sceneNumber, numeric,
          numeric.replace(/^0+/, '') || numeric,
          numeric.padStart(3, '0'),
          `a${numeric.padStart(3, '0')}`,
          `ac${numeric.padStart(3, '0')}`,
        ]));
        for (const c of candidates) {
          const { data: sceneRow } = await supabaseClient
            .from('scenes').select('id')
            .eq('part_id', rev.part_id).eq('scene_number', c).maybeSingle();
          if (sceneRow) { sceneUuid = (sceneRow as { id?: string }).id ?? null; if (sceneUuid) break; }
        }
        if (!sceneUuid && numeric) {
          const target = parseInt(numeric, 10);
          if (Number.isFinite(target)) {
            const { data: allScenes } = await supabaseClient
              .from('scenes').select('id, scene_number').eq('part_id', rev.part_id);
            const matches = (allScenes as { id: string; scene_number: string }[] | null ?? [])
              .filter((s) => parseInt(s.scene_number.replace(/\D/g, ''), 10) === target);
            sceneUuid = matches.length === 1 ? matches[0].id : null;
          }
        }
      }

      const sceneLabel = epNum && partLabel && sceneNumber
        ? `EP${String(epNum).padStart(2, '0')} ${partLabel} #${sceneNumber} 리비전 #${rev?.revision_no ?? '?'}`
        : `리비전 #${rev?.revision_no ?? '?'}`;
      auditMeta = {
        sceneUuid, sceneLabel, epNum, dept,
        revisionNo: rev?.revision_no ?? null,
      };
    } catch { /* 무시 — 메타 조회 실패해도 삭제는 진행 */ }
  }

  await sbDeleteRevision(id, userId);

  if (currentActivityUser && auditMeta) {
    try {
      await sbRecordActivityLog({
        userId: currentActivityUser.id, userName: currentActivityUser.name,
        actionType: 'revision_delete', actionGroup: 'memo',
        sceneId: auditMeta.sceneUuid, sceneLabel: auditMeta.sceneLabel,
        episodeNumber: auditMeta.epNum, department: auditMeta.dept,
        // v1.24.0: revisionNumber 키로 통일 (activityLabels.ts 와 동일).
        detail: { revisionId: id, revisionNumber: auditMeta.revisionNo },
      });
    } catch { /* 무시 */ }
  }
}));

// ─── Comp Revision Sets (리테이크 세트) ───
ipcMain.handle('supabase:read-revision-sets', wrapIpc(async () => {
  const actor = await retakeNotificationService.captureActor();
  const isCurrent = () => sessionManager.getCanonicalUserId() === actor.id && sessionManager.getEpoch() === actor.epoch;
  const sets = await sbReadRevisionSets(isCurrent);
  if (!isCurrent()) throw new Error('로그인이 변경됐어요. 다시 시도해주세요.');
  return sets;
}));
ipcMain.handle('supabase:add-revision-set', wrapIpc(async (_e: unknown, input: AddRevisionSetInput) => {
  return sbAddRevisionSet(input);
}));
ipcMain.handle('supabase:update-revision-set', wrapIpc(async (_e: unknown, id: string, fields: UpdateRevisionSetInput) => {
  return sbUpdateRevisionSet(id, fields);
}));
ipcMain.handle('supabase:delete-revision-set', wrapIpc(async (_e: unknown, id: string) => {
  await sbDeleteRevisionSet(id);
}));

// ─── Metadata ───
ipcMain.handle('supabase:read-all-metadata', wrapIpc(async (_e: unknown, options?: unknown) => {
  return sbReadAllMetadata({ force: readForceOption(options) });
}));
ipcMain.handle('supabase:read-metadata', wrapIpc(async (_e: unknown, type: string, key: string) => {
  return sbReadMetadata(type, key);
}));
ipcMain.handle('supabase:write-metadata', wrapIpc(async (_e: unknown, type: string, key: string, value: string) => {
  await sbWriteMetadata(type, key, value);
}));

// ─── Activity (클라이언트 IPC 트래픽 메모리 집계) ───
// 이 핸들러는 자기 자신 호출을 기록하지 않도록 위쪽 래퍼에서 제외되어 있다.
ipcMain.handle('supabase:get-activity', async (
  _e: unknown,
  opts: { table?: string; action?: 'read' | 'write'; rangeMs: number; buckets: number },
) => {
  return getActivity(opts);
});

// Realtime 현재 상태 getter — Codex 리뷰 #7 P2: 늦게 마운트된 렌더러가
// 과거 onStatusChange 이벤트를 놓치지 않도록 최신 상태를 조회.
ipcMain.handle('supabase:get-realtime-status', () => currentRealtimeStatus);

// ─── Playground market IPC (renderer never supplies ownership) ───

async function ensureCanonicalMarketAccess(): Promise<{ userId: string; epoch: number }> {
  const ensured = await sessionManager.ensure();
  const userId = sessionManager.getCanonicalUserId();
  const epoch = sessionManager.getEpoch();
  const user = ensured.payload.user;
  const slackId = typeof user?.slackId === 'string' ? user.slackId : null;
  if (
    !ensured.ok
    || !user
    || !userId
    || user.id !== userId
    || ensured.payload.epoch !== epoch
    || user.name !== '배한솔'
    || slackId !== 'U05DFV9UAN5'
  ) {
    throw new Error('배한솔 계정에서만 모의투자를 이용할 수 있어요.');
  }
  return { userId, epoch };
}

ipcMain.handle('market:read', async () => {
  await ensureCanonicalMarketAccess();
  return marketAccountService.read();
});
ipcMain.handle('market:execute', async (_event, command: MarketCommand) => {
  await ensureCanonicalMarketAccess();
  return marketAccountService.execute(command);
});
ipcMain.handle('market:create-admin-event', async (_event, input: MarketAdminEventInput) => {
  await ensureCanonicalMarketAccess();
  return marketAccountService.createAdminEvent(input);
});
ipcMain.handle('market:delete-admin-event', async (_event, eventId: string) => {
  await ensureCanonicalMarketAccess();
  return marketAccountService.deleteAdminEvent(eventId);
});

// ─── Playground arcade IPC (renderer never supplies ownership) ───

async function ensureCanonicalArcadeAccess(): Promise<{ userId: string; epoch: number }> {
  const ensured = await sessionManager.ensure();
  const userId = sessionManager.getCanonicalUserId();
  const epoch = sessionManager.getEpoch();
  const user = ensured.payload.user;
  const slackId = typeof user?.slackId === 'string' ? user.slackId : null;
  if (
    !ensured.ok
    || !user
    || !userId
    || user.id !== userId
    || ensured.payload.epoch !== epoch
    || user.name !== '배한솔'
    || slackId !== 'U05DFV9UAN5'
  ) {
    throw new Error('배한솔 계정에서만 배플레이그라운드를 이용할 수 있어요.');
  }
  return { userId, epoch };
}

ipcMain.handle('arcade:read', async () => {
  const { userId } = await ensureCanonicalArcadeAccess();
  return arcadeService.read(userId);
});
ipcMain.handle('arcade:execute', async (_event, command: ArcadeExecuteCommand) => {
  const { userId } = await ensureCanonicalArcadeAccess();
  return arcadeService.execute(userId, command);
});

// ─── Personal Todos IPC (main canonical session owns userId) ───

ipcMain.handle('personal-todo:read', (_e, epoch?: number) => personalTodoService.readTodos(epoch));
ipcMain.handle('personal-todo:read-labels', (_e, epoch?: number) => personalTodoService.readLabels(epoch));
ipcMain.handle('personal-todo:create', (_e, input: PersonalTodoCreateInput, epoch?: number) =>
  personalTodoService.createTodo(input, epoch));
ipcMain.handle('personal-todo:patch', (_e, todoId: string, patch: PersonalTodoPatch, epoch?: number) =>
  personalTodoService.patchTodo(todoId, patch, epoch));
ipcMain.handle('personal-todo:calendar-patch', (_e, todoId: string, patch: CalendarTodoPatch, epoch?: number) =>
  personalTodoService.applyCalendarPatch(todoId, patch, epoch));
ipcMain.handle('personal-todo:mutate-order', (_e, mutation: PersonalTodoOrderMutation, orderedIds: string[], epoch?: number) =>
  personalTodoService.mutateOrder(mutation, orderedIds, epoch));
ipcMain.handle('personal-todo:delete', (_e, todoId: string, epoch?: number) =>
  personalTodoService.deleteTodo(todoId, epoch));
ipcMain.handle('personal-todo:create-label-attach', (_e, input: { todoId: string; name: string; colorKey: PersonalTodoLabelColorKey }, epoch?: number) =>
  personalTodoService.createOrReuseLabelAndAttach(input, epoch));
ipcMain.handle('personal-todo:update-label', (_e, labelId: string, patch: { name?: string; colorKey?: PersonalTodoLabelColorKey }, epoch?: number) =>
  personalTodoService.updateLabel(labelId, patch, epoch));
ipcMain.handle('personal-todo:read-task-views', (_e, epoch?: number) => personalTodoService.readTaskViews(epoch));
ipcMain.handle('personal-todo:upsert-task-views', (_e, views: unknown[], sceneKeys: unknown[], epoch?: number) =>
  personalTodoService.upsertTaskViews(views, sceneKeys, epoch));
ipcMain.handle('personal-todo:retry-calendar', async () => {
  const userId = sessionManager?.getCanonicalUserId();
  if (!userId) {
    return { ok: false as const, kind: 'stale' as const, code: 'NO_SESSION', message: '로그인이 필요합니다.', retryable: true as const };
  }
  try {
    const resolved = await personalTodoCalendarSync.recover(userId);
    if (!resolved) {
      return { ok: false as const, kind: 'unknown' as const, code: 'CALENDAR_SYNC_NEEDED', message: '캘린더 동기화가 아직 완료되지 않았습니다.', retryable: true as const };
    }
    return { ok: true as const, data: undefined };
  } catch (error) {
    return {
      ok: false as const,
      kind: 'unknown' as const,
      code: (error as { code?: string })?.code ?? 'CALENDAR_RECOVERY_FAILED',
      message: String((error as { message?: string })?.message ?? error),
      retryable: true as const,
    };
  }
});

// ─── Memos IPC ──────────────────────────────

ipcMain.handle('supabase:read-memo', wrapIpc(async (_e: unknown, userId: string, widgetId: string) => {
  return sbReadMemo(userId, widgetId);
}));

ipcMain.handle('supabase:upsert-memo', wrapIpc(async (_e: unknown, userId: string, widgetId: string, memoData: unknown) => {
  return sbUpsertMemo(userId, widgetId, memoData as Parameters<typeof sbUpsertMemo>[2]);
}));

ipcMain.handle('supabase:read-all-memos', wrapIpc(async (_e: unknown, userId: string) => {
  return sbReadAllMemos(userId);
}));

// ─── 활동 기록 (activity_log) ──────────────────────────────
// 주의: recordActivity 는 IPC 노출 안 함. 활동 기록은 mutation 함수 내부 헬퍼로만 호출.
ipcMain.handle('activity:list', wrapIpc(async (_e: unknown, opts: {
  before?: string;
  limit?: number;
  groups?: ('progress' | 'memo' | 'scene' | 'etc')[];
  department?: 'bg' | 'acting' | null;
  sceneIds?: string[];
  rangeStart?: string;
  rangeEnd?: string;
}) => {
  return sbListActivities(opts ?? {});
}));

ipcMain.handle('activity:stats', wrapIpc(async (_e: unknown, opts: {
  days?: number;
  groups?: ('progress' | 'memo' | 'scene' | 'etc')[];
  department?: 'bg' | 'acting' | null;
}) => {
  return sbGetActivityStats(opts ?? {});
}));

// v1.23.0: 시간 단위 + 기간 기반 통계
ipcMain.handle('activity:stats-v2', wrapIpc(async (_e: unknown, opts: {
  rangeStart: string;
  rangeEnd: string;
  granularity: 'hour-of-day-x-dow' | 'month-x-dow' | 'month-totals';
  department?: 'bg' | 'acting' | null;
  groups?: ('progress' | 'memo' | 'scene' | 'etc')[];
}) => {
  return sbGetActivityStatsV2(opts);
}));

// v1.23.0: 분석 모달 7카드 raw data
ipcMain.handle('activity:insights', wrapIpc(async (_e: unknown, opts: {
  rangeStart: string;
  rangeEnd: string;
  department?: 'bg' | 'acting' | null;
}) => {
  return sbGetActivityInsights(opts);
}));

ipcMain.handle('activity:backfill', wrapIpc(async (_e: unknown, since: string) => {
  return sbBackfillActivities(since);
}));

ipcMain.handle('activity:storage-info', wrapIpc(async () => {
  return sbGetActivityStorageInfo();
}));

// ─── Google Calendar IPC ──────────────────────────────

ipcMain.handle('gcal:is-authenticated', wrapIpc(async () => {
  return gcal.isAuthenticated();
}));

ipcMain.handle('gcal:start-auth', wrapIpc(async () => {
  await gcal.startAuth();
  const userId = sessionManager?.getCanonicalUserId();
  if (userId) await personalTodoCalendarSync.recover(userId);
}));

ipcMain.handle('gcal:save-credentials', wrapIpc(async (_e: unknown, clientId: string, clientSecret: string) => {
  gcal.saveCredentials(clientId, clientSecret);
}));

ipcMain.handle('gcal:has-credentials', wrapIpc(async () => {
  return gcal.hasCredentialsSet();
}));

ipcMain.handle('gcal:save-local-settings', async (_event, settings: { personalCalendarId?: string | null; lastSyncAt?: string | null }) => {
  const payload = {
    personalCalendarId: settings?.personalCalendarId ?? null,
    lastSyncAt: settings?.lastSyncAt ?? null,
  };
  await fs.promises.writeFile(
    path.join(getDataPath(), 'gcal-local-settings.json'),
    JSON.stringify(payload),
    'utf8',
  );
});

ipcMain.handle('gcal:sign-out', wrapIpc(async () => {
  await gcal.signOut();
}));

ipcMain.handle('gcal:list-calendars', wrapIpc(async () => {
  return gcal.listCalendars();
}));

ipcMain.handle('gcal:full-sync', wrapIpc(async (_e: unknown, calendarId: string) => {
  return gcal.fullSync(calendarId);
}));

ipcMain.handle('gcal:incremental-sync', wrapIpc(async (_e: unknown, calendarId: string) => {
  return gcal.incrementalSync(calendarId);
}));

ipcMain.handle('gcal:insert-event', wrapIpc(async (_e: unknown, calendarId: string, input: unknown) => {
  return gcal.insertEvent(calendarId, input as gcal.GCalEventInput);
}));

ipcMain.handle('gcal:update-event', wrapIpc(async (_e: unknown, calendarId: string, eventId: string, input: unknown) => {
  return gcal.updateEvent(calendarId, eventId, input as Partial<gcal.GCalEventInput>);
}));

ipcMain.handle('gcal:delete-event', wrapIpc(async (_e: unknown, calendarId: string, eventId: string) => {
  return deleteGoogleEventWithCommittedMarker(calendarId, eventId, {
    deleteEvent: gcal.deleteEvent,
    getEvent: gcal.getEvent,
    emitLocal: (marker) => {
      broadcastCommittedCalendarDeleteToWindows(mainWindow, widgetWindows.values(), marker);
    },
    emitCrossClient: broadcastCalendarCommittedDelete,
  });
}));

ipcMain.handle('gcal:ensure-watch', wrapIpc(async (_e: unknown, calendarId: string, userId: string) => {
  return gcal.ensureWatch(calendarId, userId);
}));

// ─── Slack Webhook ───
const SLACK_WEBHOOK_URL = 'https://hooks.slack.com/triggers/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';
// 리깅 완성 작업공지용 워크플로 트리거(멘션용과 별개 워크플로). 변수: CH_name / Path / bigo / image.
const SLACK_RIGGING_WEBHOOK_URL = 'https://hooks.slack.com/triggers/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';

const slackWorkflowTransport = new SlackWorkflowTransport();

async function postSlackWebhook(url: string, payload: Record<string, string>, tag: string, timeoutMs?: number, isCurrent?: () => boolean): Promise<{ ok: boolean }> {
  const userId = sessionManager.getCanonicalUserId();
  const epoch = sessionManager.getEpoch();
  return slackWorkflowTransport.send(url, payload, {
    tag, timeoutMs,
    isCurrent: isCurrent ?? (() => sessionManager.getCanonicalUserId() === userId && sessionManager.getEpoch() === epoch),
  });
}

ipcMain.handle('slack:send-webhook', wrapIpc(async (_e: unknown, payload: Record<string, string>) => {
  return postSlackWebhook(SLACK_WEBHOOK_URL, payload, 'Slack Webhook');
}));

// 리깅 완성 공지 전송(캐릭터 상세 → 완성 공지 모달). 워크플로가 CH_name/Path/bigo/image 변수를 메시지로 조립.
ipcMain.handle('slack:send-rigging-webhook', wrapIpc(async (_e: unknown, payload: Record<string, string>) => {
  return postSlackWebhook(SLACK_RIGGING_WEBHOOK_URL, payload, 'Slack Rigging Webhook');
}));

// ─── Realtime 구독 (앱 시작 시 자동 설정) ───
let backgroundRealtimeCleanup: (() => void) | null = null;
let baeRealtimeCleanup: (() => void) | null = null;
let baeCommentsRealtimeCleanup: (() => void) | null = null;
function startSupabaseRealtime() {
  backgroundRealtimeCleanup?.();
  backgroundRealtimeCleanup = startBackgroundRealtime(supabaseClient, () => broadcastToAllWindows('background:changed', {}));
  baeRealtimeCleanup?.();
  baeRealtimeCleanup = startBaeRealtime(supabaseClient, (what) => {
    if (what === 'settings') { baeKeyring.forget(); baeMain.settingsChanged(); } // 키 · 매뉴얼 · 모델이 바뀌었을 수 있다: 다음 호출 때 다시 받는다
    broadcastToAllWindows('bae:changed', { what });
  });
  // BAE경 코멘트: 내용 없는 신호 → 열린 코멘트 칸이 자기 세션으로 다시 읽는다.
  baeCommentsRealtimeCleanup?.();
  baeCommentsRealtimeCleanup = startBaeCommentsRealtime(supabaseClient, () => broadcastToAllWindows('bae-comments:changed', {}));
  // 1) postgres_changes 기반 (기존)
  setupRealtimeSubscription({
    onSceneChange: (payload) => broadcastSupabaseEvent('scenes', payload),
    onCommentChange: (payload) => broadcastSupabaseEvent('comments', payload),
    onRevisionChange: (payload) => broadcastSupabaseEvent('comp_revisions', payload),
    onRevisionSetChange: (payload) => broadcastSupabaseEvent('comp_revision_sets', payload),
    onEpisodeChange: (payload) => broadcastSupabaseEvent('episodes', payload),
    onPartChange: (payload) => broadcastSupabaseEvent('parts', payload),
    onCalendarChange: (table, payload) => broadcastSupabaseCalendarEvent(table, payload),
    // 알림용 일정 목록은 캘린더·간트가 바뀌었거나 재연결됐을 때만 다시 읽는다(나머지는 29분, 끊긴 동안 5분마다).
    onCalendarDataMaybeChanged: () => calendarReminders.invalidate(),
    onGanttChange: () => {
      broadcastToAllWindows('gantt:changed', {});
      broadcastToAllWindows('calendar:changed', { action: 'UPDATE' });
    },
    onThreadTodosChange: () => broadcastToAllWindows('thread-todos:changed', {}),
    onOfficeNotesChange: () => broadcastToAllWindows('office-notes:changed', {}),
    onHabitatChange: () => officeWindows.screen()?.webContents.send('habitat:changed'),
    // 누가 사무실을 볼 수 있는지 · 같이 있기를 켰는지가 바뀌었을 수 있다 → 1~3초 모아 내 출입을 한 번 다시 묻는다.
    onOfficeAccessChange: () => officeServer?.signal(),
    // 알림은 본 창만 만든다(위젯 창은 댓글 캐시만 고친다) — 본 창에만 '내 줄을 다시 읽어라'.
    onCommentNotificationsChange: () => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('comment-notifications:changed');
    },
    onVacationChange: () => broadcastToAllWindows('vacation:changed', {}),
    onCalendarNotificationInsert: (payload) => broadcastSupabaseCalendarNotification(payload),
    onSceneWorkLinkChange: (payload) => {
      broadcastSupabaseEvent('scene_work_links', payload);
      sceneWorkLinkRefresh.schedule();
    },
    onPresenceSync: (state) => {
      receivePresence(
        state as Record<string, EditingPresencePayload[]>,
        broadcastSupabasePresence,
      );
      officeLive?.mainPresence(state);
    },
    onActivityInsert: (payload) => {
      // 활동 기록은 INSERT 만 추적, 모든 윈도우에 전파
      const row = payload.new;
      if (!row) return;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('activity:realtime-insert', row);
      }
      for (const win of widgetWindows.values()) {
        if (!win.isDestroyed()) win.webContents.send('activity:realtime-insert', row);
      }
    },
    onStatusChange: (status, metadata) => {
      currentRealtimeStatus = status;
      lastSupabaseStatus = humanizeStatus(status);
      // Re-read linked calendars and their audience after any missed broadcasts.
      if (status === 'SUBSCRIBED' && metadata.reconnected) {
        broadcastToAllWindows('gantt:changed', {});
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('supabase:status', status, metadata);
      }
      for (const win of widgetWindows.values()) {
        if (!win.isDestroyed()) win.webContents.send('supabase:status', status, metadata);
      }
      officeLive?.mainStatus(status); // 본 채널이 끊기면 사무실 채널이 먼저 빠진다
      crazyLive?.mainStatus(status);
      rebuildTrayMenu();
    },
  });

  // 2) Broadcast 기반 즉시 동기화 (Publication 설정 불필요)
  setupBroadcast((event, payload) => {
    if (relayIncomingCommittedCalendarDeleteToWindows(
      event,
      payload,
      mainWindow,
      widgetWindows.values(),
    )) return;
    const broadcastEvent = { event, payload };
    if (isSharedCalendarBroadcastSignal(event, payload)) {
      broadcastSharedCalendarSignalToWindows(
        'supabase:broadcast-event',
        mainWindow,
        widgetWindows.values(),
        broadcastEvent,
      );
      return;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('supabase:broadcast-event', broadcastEvent);
    }
    for (const win of widgetWindows.values()) {
      if (!win.isDestroyed()) win.webContents.send('supabase:broadcast-event', broadcastEvent);
    }
  });

  // 3) v1.30.0: 컴포지팅 단계 상태 Realtime 구독
  // spec: docs/superpowers/specs/2026-05-21-compositing-dashboard-design.md
  compositingStatesRealtimeCleanup = sbStartCompositingStatesRealtime((payload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('compositing-states:realtime', payload);
    }
    for (const win of widgetWindows.values()) {
      if (!win.isDestroyed()) win.webContents.send('compositing-states:realtime', payload);
    }
  });

  // 4) 캐릭터 현황판 Realtime 구독 (characters / character_costumes / character_costume_images / episode_character_mapping)
  characterBoardRealtimeCleanup = sbStartCharacterBoardRealtime((payload) => {
    // 피드백 54: 복장 작업 파일 경로가 "실제로 바뀐" 변경에만 프레즌스 캐시를 최신화하고
    // dedup 을 비워 재평가한다 — 이미 열린 Moho 창 집합이 그대로면 폴러 onChange 가 안 뜨기 때문.
    // (scene_work_links 의 onSceneWorkLinkChange 와 동일 패턴 — refresh 완료 후 reset.
    //  단 이 테이블은 스테이지 토글 등 고빈도 UPDATE 가 흔해 costumeFileCacheAffected 로 실변경만 골라낸다.)
    if (payload.table === 'character_costumes' && costumeFileCacheAffected(payload)) {
      void refreshCostumeFileCache().then(() => {
        try { editingPresence?.reset(); } catch { /* ignore */ }
      });
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('character-board:realtime', payload);
    }
    for (const win of widgetWindows.values()) {
      if (!win.isDestroyed()) win.webContents.send('character-board:realtime', payload);
    }
  }, (status) => {
    // 채널 자체 상태 — 렌더러가 SUBSCRIBED(재합류) 시 catch-up 로드를 트리거한다.
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('character-board:realtime-status', status);
    }
    for (const win of widgetWindows.values()) {
      if (!win.isDestroyed()) win.webContents.send('character-board:realtime-status', status);
    }
  });

  // 5) 실시간 편집 프레즌스 — Moho 창 제목 폴링 → track / presence 수신 → broadcast.
  void startEditingPresence();
}

// 전체 씬 작업링크를 다시 읽어 프레즌스 캐시를 최신화. 실패 시 기존 캐시 유지.
async function refreshSceneWorkLinkCache(): Promise<void> {
  try {
    sceneWorkLinkCache = await sbReadSceneWorkLinks();
  } catch (err) {
    console.warn('[presence] scene_work_links 캐시 갱신 실패:', err);
  }
}

// 링크 행이 한꺼번에 여러 개 바뀌어도(한꺼번에 연결·되돌리기) 표 다시 읽기와 감지기 초기화는 한 번만 한다.
// 행마다 하면 PC마다 N번 표를 읽고 PowerShell을 N개 띄운다.
// 프레즌스 basename→씬 매칭에 쓰는 캐시를 최신화(전체 재로드) 후 재평가.
// 이미 Moho 파일이 열린 상태에서 primary_file 링크가 추가/이름변경/삭제되면
// 창 집합(basename)은 그대로라 poller가 onChange를 안 띄운다 → reset()으로 dedup을
// 비우고 즉시 재폴링해, 신선한 캐시로 인덱스를 재구성하고 새 sceneUuids를 재track한다.
// (신선한 캐시를 쓰도록 refresh 완료 후 reset — 그 전 reset은 stale 캐시로 재평가됨)
const SCENE_WORK_LINK_REFRESH_WAIT_MS = 400;
const SCENE_WORK_LINK_REFRESH_MAX_WAIT_MS = 2000;
const sceneWorkLinkRefresh = createTrailingDebounce(() => {
  void refreshSceneWorkLinkCache().then(() => {
    try { editingPresence?.reset(); } catch { /* ignore */ }
  });
}, { waitMs: SCENE_WORK_LINK_REFRESH_WAIT_MS, maxWaitMs: SCENE_WORK_LINK_REFRESH_MAX_WAIT_MS });

// 복장 작업 파일 경로 캐시 — 프레즌스 basename→복장 매칭용 (피드백 54).
let costumeFileCache: Array<{ id: string; path: string | null }> = [];

// 전체 복장 파일 경로를 다시 읽어 프레즌스 캐시를 최신화. 실패 시 기존 캐시 유지.
async function refreshCostumeFileCache(): Promise<void> {
  try {
    costumeFileCache = await sbReadCostumeWorkFiles();
  } catch (err) {
    console.warn('[presence] character_costumes 파일 경로 캐시 갱신 실패:', err);
  }
}

// 이 realtime payload 가 복장 "작업 파일 경로" 캐시에 영향을 주는 변경인지 판정 (피드백 54).
// character_costumes 는 스테이지 토글 등 변경 빈도가 높은 테이블 — 모든 변경에 캐시 재로드+reset 을 걸면
// 토글 1회마다 전 클라이언트가 전량 재조회 + 재track 하는 증폭이 생긴다. path 실변경만 골라낸다.
// 판정이 불가능한 형태(row/old 필드 부재)면 안전 측으로 true(fail-open — 놓치는 것보다 한 번 더 읽는 쪽).
function costumeFileCacheAffected(payload: {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  row: Record<string, unknown> | null;
  old: Record<string, unknown> | null;
}): boolean {
  if (payload.eventType === 'DELETE') {
    // REPLICA IDENTITY 기본값이면 old 에는 id 만 온다 — 캐시에 path 가 있던 행의 삭제만 영향.
    const oldId = payload.old?.id;
    if (typeof oldId !== 'string') return true;
    return costumeFileCache.some((c) => c.id === oldId && !!c.path);
  }
  const row = payload.row;
  if (!row || typeof row.id !== 'string' || !('work_file_path' in row)) return true;
  const nextPath = (row.work_file_path as string | null) ?? null;
  const cached = costumeFileCache.find((c) => c.id === row.id)?.path ?? null;
  return nextPath !== cached;
}

// 프레즌스 서비스 기동: 캐시 최초 로드 후 폴러 시작. 중복 기동 방지.
async function startEditingPresence(): Promise<void> {
  if (editingPresence) return;
  await Promise.all([refreshSceneWorkLinkCache(), refreshCostumeFileCache()]);
  editingPresence = startEditingPresenceService({
    getCurrentUser: () => currentActivityUser
      ? { userId: currentActivityUser.id, username: currentActivityUser.name }
      : null,
    // kind별 감지 소스 — 새 파일 종류는 여기에 소스 1줄 + PresenceKind 유니온 + UI 부착으로 확장 (피드백 54).
    sources: [
      { kind: 'scene', getEntries: () => sceneWorkFileEntries(sceneWorkLinkCache) },
      { kind: 'costume', getEntries: () => costumeFileCache },
    ],
    track: (p) => trackPresence(p),
    broadcast: broadcastSupabasePresence,
    now: () => new Date().toISOString(),
    logCollision: (b) => console.warn('[presence] 파일명 충돌(동명 다른 폴더):', b),
  });
}

// 프레즌스 서비스 중단(앱 종료 시).
function stopEditingPresenceService(): void {
  sceneWorkLinkRefresh.cancel();
  try { editingPresence?.stop(); } catch { /* ignore */ }
  editingPresence = null;
}

function broadcastSupabaseEvent(table: string, payload: unknown) {
  const event = { table, payload };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('supabase:realtime-event', event);
  }
  for (const win of widgetWindows.values()) {
    if (!win.isDestroyed()) win.webContents.send('supabase:realtime-event', event);
  }
}

function broadcastSupabaseCalendarEvent(table: string, payload: unknown) {
  const event = { table, payload };
  broadcastSharedCalendarSignalToWindows(
    'supabase:realtime-event',
    mainWindow,
    widgetWindows.values(),
    event,
  );
}

/** calendar_notifications 는 canonical main 세션 수신자에게만 최소 형태로 전달한다. */
function broadcastSupabaseCalendarNotification(payload: unknown) {
  const row = payload && typeof payload === 'object'
    ? (payload as { new?: unknown }).new
    : null;
  if (!row || typeof row !== 'object') return;
  const notification = mapCalendarNotificationRow(row as Record<string, unknown>);
  if (!notification) return;
  broadcastCalendarNotificationToSessionWindows(
    notification,
    getSessionUserIdOrThrow,
    mainWindow,
    widgetWindows.values(),
  );
}

// 실시간 편집 프레즌스 스냅샷을 모든 윈도우에 전달.
function broadcastSupabasePresence(snapshot: PresenceSnapshotBundle) {
  // 마지막 스냅샷 캐시 — 나중에 마운트하는 렌더러/창이 replay로 즉시 현재 편집자를 본다.
  lastPresenceSnapshot = snapshot;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('supabase:presence-event', snapshot);
  }
  for (const win of widgetWindows.values()) {
    if (!win.isDestroyed()) win.webContents.send('supabase:presence-event', snapshot);
  }
}

// 렌더러 마운트 시 현재 프레즌스 스냅샷 replay(리로드/새 창이 마지막 sync 이후 구독해도 빈 상태로 시작하지 않게).
ipcMain.handle('presence:get-snapshot', () => lastPresenceSnapshot);

// ─── IPC 핸들러: Google Sheets 연동 (Apps Script 웹 앱) ─────

ipcMain.handle('sheets:connect', async (_event, webAppUrl: string) => {
  try {
    const ok = await initSheets(webAppUrl);
    if (ok) setImageUploadUrl(webAppUrl); // 이미지 업로드용 URL도 동일하게 설정
    return { ok, error: ok ? null : '연결 실패 — URL을 확인해주세요' };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg };
  }
});

ipcMain.handle('sheets:is-connected', () => {
  return isConnected();
});

ipcMain.handle(
  'sheets:upload-image',
  async (_event, sheetName: string, sceneId: string, imageType: string, base64Data: string) => {
    try {
      const result = await driveUploadImage(sheetName, sceneId, imageType, base64Data);

      // Drive 업로드 성공 시 manifest 갱신 (파일명 키는 GAS 네이밍 규칙과 일치)
      const typeSuffix = imageType === 'storyboard' ? 'sb' : 'guide';
      const mimeMatch = base64Data.match(/^data:(image\/(\w+));base64,/);
      const ext = mimeMatch?.[2] === 'png' ? '.png' : '.jpg';
      const manifestKey = `${sheetName}_${sceneId}_${typeSuffix}${ext}`;
      const manifest = loadImageManifest();
      manifest[manifestKey] = {
        ...(manifest[manifestKey] ?? { size: 0 }),
        driveUrl: result.url,
        uploadedAt: new Date().toISOString(),
      };
      saveImageManifest(manifest);

      return { ok: true, url: result.url };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, error: msg };
    }
  }
);

// ─── Supabase Storage IPC ──────────────────────────────

ipcMain.handle(
  'storage:upload-image',
  async (_event, sheetName: string, sceneId: string, imageType: 'storyboard' | 'guide', base64Data: string) => {
    return storageUploadImage(sheetName, sceneId, imageType, base64Data);
  },
);

ipcMain.handle(
  'storage:delete-image',
  async (_event, url: string) => {
    await storageDeleteImage(url);
  },
);

ipcMain.handle(
  'storage:upload-character-image',
  async (_event, characterId: string, costumeId: string, base64Data: string, originalDataUrl?: string | null) => {
    return storageUploadCharacterImage(characterId, costumeId, base64Data, originalDataUrl);
  },
);

// ─── IPC 핸들러: 창 전체 화면 (2026-11-27 한솔 '가끔 전체 화면이 되고 최소화/전체/X 가 안 보여') ─────────
// F11 은 화면 속 요소 전체 화면(requestFullscreen)이 아니라 창 자체의 전체 화면만 켜고 끈다. 예전에는 요소 전체 화면으로 들어간 뒤
// 앱을 끄면 '전체 화면'이 기억되어 다음 실행 때 창 전체 화면으로 되살아났고, 그때 F11 은 요소 전체 화면만 켰다 껐다 해서
// 창 단추가 없는 전체 화면에서 빠져나올 길이 없었다. 이제 한 가지 전체 화면만 쓰고, 시작 때 되살리지 않는다(createWindow).
ipcMain.handle('window:set-fullscreen', (e, want: unknown) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || win.isDestroyed()) return false;
  const next = want === 'toggle' ? !win.isFullScreen() : want === true;
  if (win.isFullScreen() !== next) win.setFullScreen(next);
  return next;
});
ipcMain.handle('window:is-fullscreen', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  return !!win && !win.isDestroyed() && win.isFullScreen();
});
// 전체 화면이 켜지고 꺼지면 그 창의 화면에 알린다 (위쪽 끝 '전체 화면 끝내기' 띠)
app.on('browser-window-created', (_e, win) => {
  const send = () => { if (!win.isDestroyed()) win.webContents.send('window:fullscreen-changed', win.isFullScreen()); };
  win.on('enter-full-screen', send);
  win.on('leave-full-screen', send);
});

// ─── IPC 핸들러: 네이티브 알림 ─────────────────────────────
// v1.148.0(씬 댓글 B안 §9): 띄운 알림을 잡아 둔다 — 참조가 없으면 눌러도 click 이 안 올 수 있다(가비지 수거). 최근 20개만.
const retainedNativeNotifications: Notification[] = [];

ipcMain.handle('notification:show-native', (_e: unknown, title: string, body: string, rawJump?: unknown) => {
  // 앱 포커스 상태면 스킵 (인앱 토스트만 표시)
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused()) {
    return;
  }
  if (Notification.isSupported()) {
    const jump = parseNativeNotificationJump(rawJump);
    const noti = new Notification({ title, body });
    retainedNativeNotifications.push(noti);
    if (retainedNativeNotifications.length > 20) retainedNativeNotifications.shift();
    noti.on('click', () => {
      const index = retainedNativeNotifications.indexOf(noti);
      if (index >= 0) retainedNativeNotifications.splice(index, 1);
      // 창이 살아 있고 화면이 다 떴을 때만 이동 신호 — 창을 새로 만드는 중이면 창만 올린다.
      const ready = !!mainWindow && !mainWindow.isDestroyed() && mainLoadedOk;
      showMainWindow(); // 최소화·트레이 숨김도 되살린다
      if (jump && ready && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('notification:native-click', jump);
      }
    });
    noti.show();
  }
});

// v1.25.0~ 액팅 피드백 Windows 토스트 + 클릭 시 씬 점프
//
// renderer 가 broadcast 'acting-feedback-request' 수신 → 자기 ID 가 recipients 에 있으면 호출.
// title/body 외에 sceneJump payload (sheetName, sceneId, sceneUuid) 를 받아 클릭 시 렌더러로 점프 신호 전달.
ipcMain.handle('notify:feedback-toast', (_e: unknown, payload: {
  title: string;
  body: string;
  // v1.25.8 코덱스 3차 P2 fix: sceneJump 에 notificationId/kind 옵션 추가 — OS 토스트 클릭 후
  //   렌더러가 DB row 에 read_at 을 채우게 해서 catch-up 중복 출현 차단.
  sceneJump: {
    sheetName: string; sceneId: string; sceneUuid: string;
    notificationId?: string;
    kind?: 'feedback' | 'assignment';
  };
}) => {
  if (!Notification.isSupported()) return;
  // 앱이 포커스 상태이고 ScenesView 가 활성일 가능성이 높으면 native toast 생략(인앱 sonner 만)
  // 일단 항상 띄움 — 운영하면서 정책 조정
  const noti = new Notification({ title: payload.title, body: payload.body });
  noti.on('click', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
      mainWindow.webContents.send('feedback:jump-to-scene', payload.sceneJump);
    }
  });
  noti.show();
});

// v1.25.0~ 액팅 피드백 알림 디스패치 — 작업자가 "알림 보내기" 클릭 시 호출.
// v1.25.4 진단 로그 추가 — 한솔 보고 "알림이 실제로 잘 오는지" 검증용.
// v1.25.5 catch-up — DB INSERT 먼저 (영구 저장, 로그아웃 catch-up 가능) + broadcast (실시간).
ipcMain.handle('supabase:dispatch-feedback-notification', wrapIpc(async (
  _e: unknown,
  payload: Omit<FeedbackBroadcastPayload, 'ts'>,
) => {
  console.log('[Feedback Dispatch]', {
    sceneId: payload.sceneId,
    sender: payload.senderName,
    recipients: payload.recipients.length,
    from: payload.fromState,
    to: payload.toState,
  });
  // 1) DB 영구 저장 — broadcast 가 끊겨도 catch-up 으로 복원 가능
  //   sender 자기 자신은 recipients 에서 자동 제외 (UI 단에서 이미 제외하지만 백업 가드)
  const filteredRecipients = payload.recipients.filter((rid) => rid !== payload.senderId);
  let notificationIdsByRecipient: Record<string, string> = {};
  let notificationCreatedAtByRecipient: Record<string, string> = {};
  if (filteredRecipients.length > 0) {
    try {
      const insertedByRecipient = await sbInsertFeedbackNotifications({
        senderId: payload.senderId,
        senderName: payload.senderName,
        sceneUuid: payload.sceneUuid,
        sceneId: payload.sceneId,
        sheetName: payload.sheetName,
        episodeNumber: payload.episodeNumber,
        fromState: payload.fromState,
        toState: payload.toState,
        workRound: payload.workRound,
        feedbackRound: payload.feedbackRound,
        message: payload.message,
      }, filteredRecipients);
      notificationIdsByRecipient = Object.fromEntries(
        Object.entries(insertedByRecipient).map(([recipientId, row]) => [recipientId, row.id]),
      );
      notificationCreatedAtByRecipient = Object.fromEntries(
        Object.entries(insertedByRecipient).map(([recipientId, row]) => [recipientId, row.createdAt]),
      );
    } catch (err) {
      console.error('[Feedback Dispatch] DB INSERT 실패:', err);
      // INSERT 실패해도 broadcast 는 시도 — 즉시 받는 사용자는 토스트라도 받음.
    }
  }
  // 2) 즉시 broadcast — 켜져있는 클라이언트는 실시간 수신.
  //    INSERT 결과의 (recipient_id → notification_id) 매핑 포함 → 수신자가 자기 row ID 로 markRead 가능.
  broadcastActingFeedbackRequest({ ...payload, notificationIdsByRecipient, notificationCreatedAtByRecipient });
}));

// 리테이크 담당 완료 알림 디스패치 — 완료멘트 입력 UI에서 선택한 수신자에게 실시간 알림.
ipcMain.handle('supabase:dispatch-retake-assignee-completion-notification', wrapIpc(async (
  _e: unknown,
  payload: Omit<RetakeAssigneeCompletionBroadcastPayload, 'ts'>,
) => {
  const recipients = Array.isArray(payload.recipients)
    ? Array.from(new Set(payload.recipients.filter((rid) => typeof rid === 'string' && rid.trim() && rid !== payload.senderId)))
    : [];
  if (recipients.length === 0) return;
  broadcastRetakeAssigneeCompletion({ ...payload, recipients });
}));

// v1.25.5 로그인 catch-up — last_seen_at 이후 미읽음 알림 일괄 조회 (페이지네이션 before 지원)
ipcMain.handle('supabase:fetch-missed-feedback-notifications', wrapIpc(async (
  _e: unknown,
  userId: string,
  since: string,
  limit?: number,
  before?: string,
) => {
  return await sbFetchMissedFeedbackNotifications(userId, since, limit ?? 100, before);
}));

// v1.25.5 알림 읽음 처리
ipcMain.handle('supabase:mark-feedback-notification-read', wrapIpc(async (
  _e: unknown,
  notificationId: string,
) => {
  await sbMarkFeedbackNotificationRead(notificationId);
}));

// v1.29.0: 댓글 이모지 반응 알림 — catch-up / refetch.
ipcMain.handle('supabase:fetch-comment-reaction-notifications', wrapIpc(async (
  _e: unknown,
  args: {
    recipientId: string;
    since?: string;
    before?: string;
    limit?: number;
    ids?: string[];
  },
) => {
  return await sbFetchCommentReactionNotifications(args);
}));

ipcMain.handle('supabase:mark-comment-reaction-read', wrapIpc(async (
  _e: unknown,
  notificationId: string,
) => {
  await sbMarkCommentReactionRead(notificationId);
}));

ipcMain.handle('supabase:mark-all-comment-reactions-read', wrapIpc(async (
  _e: unknown,
  recipientId: string,
) => {
  await sbMarkAllCommentReactionsRead(recipientId);
}));

// ─── v1.30.0: Compositing States ──────────────
// spec: docs/superpowers/specs/2026-05-21-compositing-dashboard-design.md

ipcMain.handle('supabase:load-compositing-states', wrapIpc(async (
  _e: unknown,
  episodeNumber: number,
) => {
  return sbLoadCompositingStates(episodeNumber);
}));

ipcMain.handle('supabase:set-compositing-state', wrapIpc(async (
  _e: unknown,
  input: {
    episodeNumber: number;
    sceneId: string;
    partId: string;
    status: 'batch' | 'combine' | 'aggregated' | 'adjust' | 'error' | 'done';
    errorKind?: 'missing_file' | 'fix_blemish' | 'retake' | 'canceled_scene' | 'other' | null;
    errorNote?: string | null;
    progressPercent?: number;
    updatedBy: string;
  },
) => {
  return sbSetCompositingState(input);
}));

// ─── IPC 핸들러: 캐릭터 현황판 ──────────────

ipcMain.handle('supabase:load-characters', wrapIpc(async () => {
  return sbLoadCharacters();
}));

ipcMain.handle('supabase:load-character-costumes', wrapIpc(async () => {
  return sbLoadCharacterCostumes();
}));

ipcMain.handle('supabase:load-episode-character-map', wrapIpc(async () => {
  return sbLoadEpisodeCharacterMap();
}));

ipcMain.handle('supabase:add-character', wrapIpc(async (
  _e: unknown,
  input: { name: string; memo?: string | null; createdBy?: string | null },
) => {
  return sbAddCharacter(input);
}));

ipcMain.handle('supabase:update-character', wrapIpc(async (
  _e: unknown,
  id: string,
  updates: Record<string, unknown>,
) => {
  return sbUpdateCharacter(id, updates);
}));

ipcMain.handle('supabase:delete-character', wrapIpc(async (
  _e: unknown,
  id: string,
) => {
  return sbDeleteCharacter(id);
}));

ipcMain.handle('supabase:add-character-costume', wrapIpc(async (
  _e: unknown,
  input: { characterId: string; name: string; createdBy?: string | null },
) => {
  return sbAddCharacterCostume(input);
}));

ipcMain.handle('supabase:update-character-costume', wrapIpc(async (
  _e: unknown,
  id: string,
  updates: Record<string, unknown>,
  logContext?: CostumeActivityLogContext | null,
) => {
  const row = await sbUpdateCharacterCostume(id, updates);
  // 캐릭터 복장 단계 변경(디자인/리깅)을 씬 단계 토글과 동일 레이어(메인 IPC)에서 활동 피드에 기록.
  //   logContext 가 있을 때만 = 렌더러가 "단계 변경"으로 표시한 경우만. 신원("누가")은
  //   렌더러가 보낸 값을 믿지 않고 메인 세션 사용자(currentActivityUser)를 쓴다 (씬과 동일).
  await logCostumeStageActivity(logContext);
  return row;
}));

ipcMain.handle('supabase:delete-character-costume', wrapIpc(async (
  _e: unknown,
  id: string,
) => {
  return sbDeleteCharacterCostume(id);
}));

// ─── 복장 다중 이미지 (character_costume_images) ───

ipcMain.handle('supabase:load-costume-images', wrapIpc(async () => {
  return sbLoadCharacterCostumeImages();
}));

ipcMain.handle('supabase:add-costume-image', wrapIpc(async (
  _e: unknown,
  input: {
    costumeId: string;
    url: string;
    role?: 'design' | 'final' | 'variant';
    imageBackground?: 'transparent' | 'black' | 'white' | 'checker';
    imageFit?: unknown;
    isPrimary?: boolean;
    sortOrder?: number;
    createdBy?: string | null;
  },
) => {
  return sbAddCostumeImage(input);
}));

ipcMain.handle('supabase:update-costume-image', wrapIpc(async (
  _e: unknown,
  id: string,
  updates: Record<string, unknown>,
) => {
  return sbUpdateCostumeImage(id, updates);
}));

ipcMain.handle('supabase:delete-costume-image', wrapIpc(async (
  _e: unknown,
  id: string,
) => {
  return sbDeleteCostumeImage(id);
}));

ipcMain.handle('supabase:set-primary-costume-image', wrapIpc(async (
  _e: unknown,
  costumeId: string,
  imageId: string,
) => {
  return sbSetPrimaryCostumeImage(costumeId, imageId);
}));

// ─── IPC 핸들러: 캐릭터 현황판 탭·그룹 (피드백 41) ──────────────

ipcMain.handle('supabase:load-character-board-tabs', wrapIpc(async () => {
  return sbLoadCharacterBoardTabs();
}));

ipcMain.handle('supabase:add-character-board-tab', wrapIpc(async (
  _e: unknown,
  input: { name: string; sortOrder: number; createdBy?: string | null },
) => {
  return sbAddCharacterBoardTab(input);
}));

ipcMain.handle('supabase:update-character-board-tab', wrapIpc(async (
  _e: unknown,
  id: string,
  updates: Record<string, unknown>,
) => {
  return sbUpdateCharacterBoardTab(id, updates);
}));

ipcMain.handle('supabase:delete-character-board-tab', wrapIpc(async (
  _e: unknown,
  id: string,
) => {
  return sbDeleteCharacterBoardTab(id);
}));

ipcMain.handle('supabase:link-character-episode', wrapIpc(async (
  _e: unknown,
  episodeNumber: number,
  characterId: string,
  createdBy?: string | null,
) => {
  return sbLinkCharacterEpisode(episodeNumber, characterId, createdBy);
}));

ipcMain.handle('supabase:unlink-character-episode', wrapIpc(async (
  _e: unknown,
  episodeNumber: number,
  characterId: string,
) => {
  return sbUnlinkCharacterEpisode(episodeNumber, characterId);
}));

ipcMain.handle('supabase:update-episode-character-map', wrapIpc(async (
  _e: unknown,
  episodeNumber: number,
  characterId: string,
  updates: { memo?: string | null; costumeIds?: string[] },
) => {
  return sbUpdateEpisodeCharacterMapping(episodeNumber, characterId, updates);
}));

// ─── IPC 핸들러: METADATA ───────────────────────────────────

ipcMain.handle('sheets:read-all-metadata', async () => {
  try {
    const data = await readAllMetadata();
    return { ok: true, data };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, data: [], error: msg };
  }
});

// ─── IPC 핸들러: _COMMENTS fallback (Supabase 장애 시) ──────

ipcMain.handle('sheets:read-comments', async (_event, sheetName: string) => {
  try {
    const data = await readCommentsForPart(sheetName);
    return { ok: true, data };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg, data: [] };
  }
});

// ─── IPC 핸들러: _COMP_REVISIONS fallback (Supabase 장애 시) ──

ipcMain.handle('sheets:read-revisions', async () => {
  try {
    const data = await readRevisionsFromSheets();
    return { ok: true, data };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg, data: [] };
  }
});

// ─── IPC 핸들러: 데이터 변경 브로드캐스트 (라이브 모드) ──────

// 호환성: 기존 채널도 유지
ipcMain.handle('sheets:notify-change', (event, delta?: unknown) => {
  broadcastDataChanged(event.sender.id, delta);
  return { ok: true };
});
ipcMain.handle('data:notify-change', (event, delta?: unknown) => {
  broadcastDataChanged(event.sender.id, delta);
  return { ok: true };
});

// 스냅샷 릴레이: 구조적 변경 후 최신 데이터를 다른 창에 직접 전달
ipcMain.handle('sheets:relay-snapshot', (event, data: unknown) => {
  broadcastSnapshotRelay(event.sender.id, data);
  return { ok: true };
});

// 렌더러 → 메인: "지금 설정 바꿨으니 다른 창에도 알려줘"
ipcMain.handle('preferences:broadcast-change', (_event, payload: unknown) => {
  broadcastToAllWindows('preferences:changed', payload);
  return { ok: true };
});

ipcMain.handle('auth:login-session', (_event, input: { name: string; password: string; rememberMe?: boolean }) =>
  sessionManager.login(input));
ipcMain.handle('auth:restore-session', () => sessionManager.restore());
ipcMain.handle('auth:ensure-canonical-session', () => sessionManager.ensure());
ipcMain.handle('auth:logout-session', () => sessionManager.logout());
ipcMain.handle('auth:refresh-canonical-user', () => sessionManager.refreshCurrentUser());
ipcMain.handle('auth:change-own-password', async (_event, input: { currentPassword: string; newPassword: string }) => {
  try {
    const userId = sessionManager.getCanonicalUserId();
    if (!userId) return { ok: false, error: '로그인이 필요합니다.' };
    if (!input.newPassword) return { ok: false, error: '새 비밀번호를 입력해주세요.' };

    const mirrorLocalUsers = () => {
      const locals = readLocalUsersForSession();
      if (!locals.some((candidate) => candidate.id === userId)) return;
      writeLocalUsersForSession(locals.map((candidate) => candidate.id === userId
        ? { ...candidate, password: input.newPassword, isInitialPassword: false }
        : candidate));
    };

    // 서버 로그인 세션이 있으면 서버가 현재 비밀번호를 대조하고 바꾼다(main 은 비밀번호를 읽지 않는다).
    const token = sessionManager.getSessionToken();
    if (token) {
      const result = await sbChangeOwnPasswordWithSession(token, input.currentPassword, input.newPassword);
      if (!result.ok) return { ok: false, error: result.error ?? '비밀번호를 변경하지 못했습니다.' };
      mirrorLocalUsers();
      await sessionManager.refreshCurrentUser();
      return { ok: true };
    }

    // 서버 세션 없이(오프라인 로컬 대조) 로그인한 경우: 로컬 사용자 저장소만 갱신한다.
    const users = readLocalUsersForSession();
    const user = users.find((candidate) => candidate.id === userId);
    if (!user) return { ok: false, error: '서버 로그인 세션이 없어 비밀번호를 바꿀 수 없습니다. 다시 로그인해 주세요.' };
    if (user.password !== input.currentPassword) return { ok: false, error: '현재 비밀번호가 일치하지 않습니다.' };
    mirrorLocalUsers();
    await sessionManager.refreshCurrentUser();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

// Legacy notification channel no longer accepts renderer session data.
ipcMain.handle('session:broadcast-change', () => {
  const payload = sessionManager.getCurrentPayload();
  broadcastToAllWindows('session:changed', payload);
  return { ok: true };
});

// 팝업이 onSessionChanged 구독 등록 후 명시적으로 재전송을 요청 — ready-to-show 타이밍 miss 방어.
// event.sender.send로 요청한 창에만 전송 (broadcast 아님). lastKnownSession이 null이면 무응답.
ipcMain.handle('session:request-current', (event) => {
  event.sender.send('session:changed', sessionManager.getCurrentPayload());
  return { ok: true };
});

ipcMain.handle('theme:broadcast-change', (_event, payload: unknown) => {
  broadcastToAllWindows('theme:changed', payload);
  return { ok: true };
});

// 캘린더 변경 브로드캐스트 — 송신자 제외(자기 프로세스 window event 중복 방지)
ipcMain.handle('calendar:broadcast-change', (event, payload: unknown) => {
  if (isCommittedCalendarDeleteMarker(payload)) return { ok: false };
  broadcastToAllWindows('calendar:changed', payload, event.sender.id);
  return { ok: true };
});

// ─── IPC 핸들러: 휴가 pending 상태 파일 I/O + 브로드캐스트 ─────

const PENDING_VACATIONS_FILE = 'pendingVacations.json';
let pendingSaveChain: Promise<{ ok: boolean }> = Promise.resolve({ ok: true });

function getPendingVacationsPath(): string {
  return path.join(app.getPath('userData'), PENDING_VACATIONS_FILE);
}

ipcMain.handle('vacation:pending:load', () => {
  try {
    const file = getPendingVacationsPath();
    if (!fs.existsSync(file)) return [];
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
    // 파일이 유효 JSON이지만 배열이 아닌 경우(파손 후 수동 편집 등) downstream crash 방어
    if (!Array.isArray(parsed)) {
      console.warn('[vacation] pending 파일이 배열 형태가 아님 — 빈 배열로 fallback');
      return [];
    }
    return parsed;
  } catch (err) {
    console.warn('[vacation] pending 로드 실패:', err);
    return [];
  }
});

ipcMain.handle('vacation:pending:save', (_e, list: unknown) => {
  // 저장은 체인으로 직렬화 — 동시 호출 경합 방지
  pendingSaveChain = pendingSaveChain.then(async () => {
    try {
      const file = getPendingVacationsPath();
      await fs.promises.writeFile(file, JSON.stringify(list ?? []), 'utf-8');
      return { ok: true };
    } catch (err) {
      console.error('[vacation] pending 저장 실패:', err);
      return { ok: false };
    }
  });
  return pendingSaveChain;
});

// 송신자 제외(excludeSenderId): 현재 창은 VacationRegisterModal에서 로컬 setToast로
// 즉시 피드백하므로, 자기 자신이 broadcast를 받아 Sonner 토스트를 중복 표시하는 것을 방지.
// dev/test 모드에서도 로컬 setToast가 동작하여 사용자 피드백 보장.
ipcMain.handle('vacation:broadcast-registered', (event, payload: unknown) => {
  broadcastToAllWindows('vacation:registered', payload, event.sender.id);
  return { ok: true };
});

ipcMain.handle('vacation:broadcast-failed', (event, payload: unknown) => {
  broadcastToAllWindows('vacation:failed', payload, event.sender.id);
  return { ok: true };
});

// pending 상태 변경(add/remove/clearStale) 브로드캐스트 — 다른 창이 hydrate하여 노란색 동기화
// 송신자 제외(excludeSenderId): 자기 상태를 덮어쓰지 않도록 (이미 set으로 최신)
ipcMain.handle('vacation:broadcast-pending-changed', (event, payload: unknown) => {
  broadcastToAllWindows('vacation:pending-changed', payload, event.sender.id);
  return { ok: true };
});

// ─── IPC 핸들러: 휴가 관리 (vacation-repo WebApi) ────────────

ipcMain.handle('vacation:connect', async (_event, webAppUrl: string, apiToken?: string) => {
  try {
    const r = await initVacation(webAppUrl, apiToken);
    return { ok: r.ok, error: r.ok ? null : (r.error ?? '연결 실패 — URL·토큰을 확인해주세요') };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg };
  }
});

ipcMain.handle('vacation:is-connected', () => {
  return isVacationConnected();
});

ipcMain.handle('vacation:read-status', async (_event, name: string) => {
  try {
    const data = await readVacationStatus(name);
    return { ok: true, data };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg };
  }
});

ipcMain.handle('vacation:read-log', async (_event, name: string, year?: number, limit?: number) => {
  try {
    const data = await readVacationLog(name, year, limit);
    return { ok: true, data };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg, data: [] };
  }
});

ipcMain.handle('vacation:read-all-events', async (_event, year?: number) => {
  try {
    const data = await readAllVacationEvents(year);
    return { ok: true, data };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg, data: [] };
  }
});

ipcMain.handle('vacation:register', async (
  _event, name: string, type: string, startDate: string, endDate: string, reason: string
) => {
  try {
    const result = await registerVacation({ name, type, startDate, endDate, reason });
    return result;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, success: false, state: '', error: msg };
  }
});

ipcMain.handle('vacation:cancel', async (_event, name: string, rowIndex: number) => {
  try {
    const result = await cancelVacation(name, rowIndex);
    return result;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, success: false, state: '', error: msg };
  }
});

ipcMain.handle('vacation:grant-dahyu', async (_event, targets: string[], reason: string, grantDate: string) => {
  try {
    const result = await grantDahyu({ targets, reason, grantDate });
    return result;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, success: false, granted: [], failed: targets, state: msg };
  }
});

ipcMain.handle('vacation:read-all-names', async () => {
  try {
    const names = await readAllEmployeeNames();
    return { ok: true, data: names };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, data: [], error: msg };
  }
});

ipcMain.handle('vacation:read-dahyu-list', async () => {
  try {
    const list = await readDahyuList();
    return { ok: true, data: list };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, data: [], error: msg };
  }
});

ipcMain.handle('vacation:delete-dahyu', async (_event, rowIndices: number[]) => {
  try {
    const result = await deleteDahyu(rowIndices);
    return result;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, success: false, deleted: [], failed: rowIndices, state: msg };
  }
});

// ─── 이미지 캐시 manifest ────────────────────────────

const IMAGES_DIR = path.join(getDataPath(), 'images');

interface ImageManifest {
  [filename: string]: {
    driveUrl?: string;
    uploadedAt?: string;
    size: number;
  };
}

function loadImageManifest(): ImageManifest {
  try {
    const manifestPath = path.join(IMAGES_DIR, 'manifest.json');
    return JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  } catch {
    return {};
  }
}

function saveImageManifest(manifest: ImageManifest): void {
  ensureDir(IMAGES_DIR);
  const manifestPath = path.join(IMAGES_DIR, 'manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8');
}

/** 앱 시작 시 캐시 크기 확인 + Drive 백업된 오래된 파일 자동 정리 */
function cleanupImageCache(maxSizeMB: number = 500): void {
  if (!fs.existsSync(IMAGES_DIR)) return;

  const manifest = loadImageManifest();

  const files = fs.readdirSync(IMAGES_DIR)
    .filter((f) => f !== 'manifest.json')
    .map((f) => {
      const filePath = path.join(IMAGES_DIR, f);
      try {
        const stat = fs.statSync(filePath);
        return { name: f, path: filePath, stat };
      } catch {
        return null;
      }
    })
    .filter((f): f is NonNullable<typeof f> => f !== null)
    .sort((a, b) => a.stat.mtimeMs - b.stat.mtimeMs); // 오래된 것 먼저

  let totalSize = files.reduce((sum, f) => sum + f.stat.size, 0);
  const maxSize = maxSizeMB * 1024 * 1024;

  if (totalSize <= maxSize) return;

  console.log(`[ImageCache] 캐시 크기 ${(totalSize / 1024 / 1024).toFixed(1)}MB > ${maxSizeMB}MB, 정리 시작`);

  for (const file of files) {
    if (totalSize <= maxSize) break;

    const meta = manifest[file.name];
    if (meta?.driveUrl) {
      // Drive에 원본이 있으면 삭제 가능
      fs.unlinkSync(file.path);
      delete manifest[file.name];
      totalSize -= file.stat.size;
      console.log(`[ImageCache] 삭제: ${file.name} (Drive 백업 있음)`);
    }
  }

  saveImageManifest(manifest);
  console.log(`[ImageCache] 정리 완료, 현재 크기: ${(totalSize / 1024 / 1024).toFixed(1)}MB`);
}

// ─── IPC 핸들러: 이미지 파일 저장 ────────────────────────────

ipcMain.handle(
  'image:save',
  async (_event, fileName: string, base64Data: string) => {
    const imagesDir = path.join(getDataPath(), 'images');
    ensureDir(imagesDir);

    // "data:image/jpeg;base64,/9j/..." → raw base64 추출
    const match = base64Data.match(/^data:image\/\w+;base64,(.+)$/);
    if (!match) throw new Error('Invalid base64 image data');

    const buffer = Buffer.from(match[1], 'base64');
    const filePath = path.join(imagesDir, fileName);
    fs.writeFileSync(filePath, buffer);

    // manifest에 기록
    const manifest = loadImageManifest();
    manifest[fileName] = {
      size: buffer.length,
    };
    saveImageManifest(manifest);

    return `bflow-img://local/${encodeURIComponent(fileName)}`;
  }
);

ipcMain.handle('image:delete', async (_event, fileName: string) => {
  const filePath = path.join(getDataPath(), 'images', fileName);
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('image:get-dir', () => {
  return path.join(getDataPath(), 'images');
});

// ─── IPC 핸들러: 클립보드 이미지 읽기 ────────────────────────

ipcMain.handle('clipboard:read-image', () => {
  const image = clipboard.readImage();
  if (image.isEmpty()) return null;
  // 메인 프로세스에서 리사이즈 완료 → 렌더러에서 재인코딩 불필요
  const size = image.getSize();
  const maxSize = 800;
  let target = image;
  if (size.width > maxSize || size.height > maxSize) {
    const ratio = Math.min(maxSize / size.width, maxSize / size.height);
    target = image.resize({ width: Math.round(size.width * ratio), height: Math.round(size.height * ratio) });
  }
  const buffer = target.toJPEG(80);
  return `data:image/jpeg;base64,${buffer.toString('base64')}`;
});

// 탐색기에서 '파일 복사'(Ctrl+C)한 이미지 파일 읽기 — 'FileNameW'(CFSTR_FILENAMEW) 파싱 후 원본 바이트를 data URL 로.
// ('CF_HDROP' 은 Electron readBuffer 로 못 읽는다 — §5.1 주의 박스 참조.)
// clipboard.readImage() 경로는 JPEG 재인코딩으로 PNG 투명도가 소실되므로 반드시 파일 원본을 읽는다.
const CLIPBOARD_IMAGE_FILE_MAX_BYTES = 30 * 1024 * 1024;
ipcMain.handle('clipboard:read-image-file', async () => {
  try {
    const target = parseFileNameWBuffer(clipboard.readBuffer('FileNameW'));
    if (!target) return null;
    const mime = imageMimeForPath(target);
    if (!mime) return null; // 첫 파일이 이미지가 아니면 무시 (psd/moho/txt 등)
    const stat = await fs.promises.stat(target);
    if (!stat.isFile() || stat.size > CLIPBOARD_IMAGE_FILE_MAX_BYTES) return null;
    const data = await fs.promises.readFile(target);
    return {
      fileName: path.basename(target),
      dataUrl: `data:${mime};base64,${data.toString('base64')}`,
    };
  } catch (err) {
    console.warn('[clipboard] read-image-file 실패:', err);
    return null;
  }
});

// 그림(PNG 바이트)을 클립보드에 쓴다. 화면 쪽 클립보드 API 는 창이 앞에 있을 때만 쓸 수 있어서,
// 복사를 누르고 곧바로 다른 프로그램(Moho)으로 넘어가면 그림을 받는 사이 창이 바뀌어 실패한다 — main 은 그 조건이 없다.
ipcMain.handle('clipboard:write-image', (_event, png: Uint8Array) => {
  try {
    const image = nativeImage.createFromBuffer(Buffer.from(png));
    if (image.isEmpty()) return false;
    clipboard.writeImage(image);
    return true;
  } catch (err) {
    console.warn('[clipboard] write-image 실패:', err);
    return false;
  }
});

// ─── IPC 핸들러: 위젯 팝업 윈도우 ──────────────────────────────

// 위젯별 첫 오픈 기본값 — 캐릭터 현황판처럼 화면형 팝업은 위젯 기본(420×360·AOT)이 맞지 않는다 (피드백 36).
// 'schedule' 은 캘린더 화면 전체를 띄우는 새 창이다(대시보드 캘린더 위젯 'calendar'·'calendar-<시각>' 과 다르다).
const WIDGET_POPUP_DEFAULTS: Record<string, { width: number; height: number; alwaysOnTop?: boolean }> = {
  'character-board': { width: 1160, height: 780, alwaysOnTop: false },
  'schedule': { width: 1280, height: 820, alwaysOnTop: false },
  // 사무실 새 창(v1.169.0) — 사무실 화면 전체. 걷는 화면이라 다른 창 위에 붙여 두지 않는다(핀으로 켤 수 있다).
  [OFFICE_WINDOW_ID]: { width: 1280, height: 800, alwaysOnTop: false },
};

function openWidgetPopup(widgetId: string, widgetTitle: string, extra?: Record<string, string>): { ok: boolean } {
  // 이미 열린 팝업이면 포커스
  const existing = widgetWindows.get(widgetId);
  if (existing && !existing.isDestroyed()) {
    existing.focus();
    return { ok: true };
  }

  // 저장된 위치/크기 복원 (Phase 0-6)
  const savedPos = widgetPositionCache.get(widgetId);
  const preset = WIDGET_POPUP_DEFAULTS[widgetId];
  // 창이 뜰 화면 — 기억한 자리가 있으면 그 자리의 화면, 처음이면 주 화면(Electron 이 가운데에 띄우는 곳).
  // 크기를 이 화면의 작업 영역 안으로 줄인다: 큰 모니터에서 쓰던 크기를 작은 화면(노트북·원격 접속)에서 되살리면
  // 아래·오른쪽이 화면 밖으로 나가 내용과 크기 조절 모서리에 손이 닿지 않는다 (코덱스 지적).
  const targetWorkArea = (savedPos
    ? screen.getDisplayNearestPoint({ x: savedPos.x, y: savedPos.y })
    : screen.getPrimaryDisplay()).workArea;
  const { width: initWidth, height: initHeight } = fitWidgetPopupSize(
    savedPos ?? { width: preset?.width ?? 420, height: preset?.height ?? 360 },
    targetWorkArea,
  );
  const initAOT = savedPos ? savedPos.alwaysOnTop : preset?.alwaysOnTop ?? true;

  // 호출 시점 extra가 우선. 없으면 이전에 저장된 extra 복원.
  // (EP 위젯 `?ep=1` 등의 query string 파라미터 영속화 — 이슈 ⑨)
  const effectiveExtra = extra ?? savedPos?.extra;

  const popupWin = new BrowserWindow({
    width: initWidth,
    height: initHeight,
    minWidth: WIDGET_POPUP_MIN_WIDTH,
    minHeight: WIDGET_POPUP_MIN_HEIGHT,
    frame: false,
    transparent: false,
    alwaysOnTop: initAOT,
    resizable: true,
    skipTaskbar: false,
    title: widgetTitle,
    backgroundColor: '#00000000',
    hasShadow: true,
    backgroundMaterial: 'acrylic',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // 저장된 위치 적용 + 스크린 범위 검증 (크기까지 그 화면 안으로 맞춘 값)
  if (savedPos) {
    const restored = fitWidgetPopupBounds(savedPos, targetWorkArea);
    popupWin.setBounds(restored);
    // 창은 주 화면에서 만들어진다. 배율(확대 비율)이 다른 모니터로 옮겨 갈 때는 한 번으로는 크기가 '배율 비율'만큼
    // 어긋난다(실측: 주 화면 150%·대상 100% 에서 600×500 → 400×333). 창이 그 화면에 놓인 뒤 한 번 더 주면 맞는다.
    popupWin.setBounds(restored);
  }

  // 저장된 opacity 적용
  if (savedPos && savedPos.opacity !== undefined) {
    popupWin.setOpacity(Math.max(0.15, Math.min(1, savedPos.opacity)));
  }

  // 같은 앱을 로드하되, 해시로 팝업 모드 + 위젯 ID 전달
  let hash = `#widget-popup/${encodeURIComponent(widgetId)}`;
  if (effectiveExtra && Object.keys(effectiveExtra).length > 0) {
    const qs = new URLSearchParams(effectiveExtra).toString();
    hash += `?${qs}`;
  }
  if (process.env.VITE_DEV_SERVER_URL) {
    popupWin.loadURL(`${process.env.VITE_DEV_SERVER_URL}${hash}`);
  } else {
    popupWin.loadFile(path.join(__dirname, '../dist/index.html'), { hash });
  }

  // Acrylic DWM 버그 우회: 생성자의 alwaysOnTop:true는 기본 레벨이라 Acrylic에서 무효.
  // 윈도우 준비 후 'normal' 레벨로 명시적 재설정 (Acrylic에서 'normal'이 실제 topmost)
  popupWin.once('ready-to-show', () => {
    if (popupWin.isDestroyed()) return;
    if (initAOT) {
      popupWin.setAlwaysOnTop(true, 'normal');
    }
    // 마지막으로 알려진 세션을 즉시 전달 → 위젯 초기 "사용자 정보 로딩 중..." 상태 해결
    if (lastKnownSession) {
      popupWin.webContents.send('session:changed', lastKnownSession);
    }
  });

  widgetWindows.set(widgetId, popupWin);
  rebuildTrayMenu(); // 트레이 체크박스 갱신

  // 캐시에 title + 열림 플래그 저장 (자동 재오픈은 isOpen=true 일 때만 수행)
  const existingCache = widgetPositionCache.get(widgetId);
  if (existingCache) {
    existingCache.title = widgetTitle;
    existingCache.isOpen = true;
    // 명시적 extra가 새로 들어온 경우만 덮어씀 (복원 경로에서는 savedPos?.extra를 유지)
    if (extra) existingCache.extra = extra;
  } else {
    const b = popupWin.getBounds();
    widgetPositionCache.set(widgetId, {
      x: b.x, y: b.y, width: b.width, height: b.height,
      opacity: 1.0, alwaysOnTop: initAOT, title: widgetTitle,
      extra: effectiveExtra,
      isOpen: true,
    });
  }
  saveWidgetPositionsDebounced();

  popupWin.on('closed', () => {
    widgetWindows.delete(widgetId);
    widgetOriginalBounds.delete(widgetId);
    rebuildTrayMenu(); // 트레이 체크박스 갱신
    // 위치/크기 캐시는 유지하되 isOpen=false 로 마킹 → 다음 실행 시 자동 복원에서 제외.
    // (사용자가 다시 열면 이전 위치에 그대로 복원됨)
    // 단, 앱 종료(isQuitting) 중 발생한 closed 이벤트는 "사용자가 명시적으로 닫은" 것이 아니라
    // 종료 절차에 의한 자동 파괴이므로 isOpen 을 건드리지 않는다 — 열려있던 위젯들이 다음 실행
    // 시 그대로 복원되도록.
    if (!isQuitting) {
      const cached = widgetPositionCache.get(widgetId);
      if (cached) {
        cached.isOpen = false;
        saveWidgetPositionsDebounced();
      }
    }
    // 독 스택에서 제거 + 나머지 재배치
    const dockIdx = dockedWidgetIds.indexOf(widgetId);
    if (dockIdx >= 0) {
      dockedWidgetIds.splice(dockIdx, 1);
      if (expandedDockWidgetId === widgetId) expandedDockWidgetId = null;
      repositionAllDocked();
    }
  });

  // 포커스 변경 시 렌더러에 알림
  popupWin.on('blur', () => {
    if (!popupWin.isDestroyed()) {
      popupWin.webContents.send('widget:focus-change', false);
    }
  });
  popupWin.on('focus', () => {
    if (!popupWin.isDestroyed()) {
      popupWin.webContents.send('widget:focus-change', true);
    }
  });

  // 화면 모서리 자석 스냅
  let snapFlag = false;
  popupWin.on('moved', () => {
    if (popupWin.isDestroyed() || snapFlag) return;
    if (animatingWidgets.has(widgetId)) return;
    // 독 모드에서는 스냅 안 함
    if (widgetOriginalBounds.has(widgetId)) return;

    const bounds = popupWin.getBounds();
    const display = screen.getDisplayNearestPoint({
      x: bounds.x + bounds.width / 2,
      y: bounds.y + bounds.height / 2,
    });
    const wa = display.workArea;
    const threshold = 15;

    let newX = bounds.x;
    let newY = bounds.y;
    let snapped = false;

    if (Math.abs(bounds.x - wa.x) < threshold) { newX = wa.x; snapped = true; }
    if (Math.abs((bounds.x + bounds.width) - (wa.x + wa.width)) < threshold) { newX = wa.x + wa.width - bounds.width; snapped = true; }
    if (Math.abs(bounds.y - wa.y) < threshold) { newY = wa.y; snapped = true; }
    if (Math.abs((bounds.y + bounds.height) - (wa.y + wa.height)) < threshold) { newY = wa.y + wa.height - bounds.height; snapped = true; }

    if (snapped && (newX !== bounds.x || newY !== bounds.y)) {
      snapFlag = true;
      popupWin.setBounds({ x: newX, y: newY, width: bounds.width, height: bounds.height });
      setTimeout(() => { snapFlag = false; }, 50);
    }
  });

  // 위치/크기 변경 시 캐시 업데이트 (Phase 0-6)
  const updatePositionCache = () => {
    if (popupWin.isDestroyed() || animatingWidgets.has(widgetId)) return;
    if (dockedWidgetIds.includes(widgetId)) return; // 독 상태면 저장 안 함
    const b = popupWin.getBounds();
    const prev = widgetPositionCache.get(widgetId);
    widgetPositionCache.set(widgetId, {
      x: b.x, y: b.y, width: b.width, height: b.height,
      opacity: prev?.opacity ?? 0.92,
      alwaysOnTop: prev?.alwaysOnTop ?? true,
      title: prev?.title ?? widgetTitle,
      extra: prev?.extra ?? effectiveExtra,
    });
    saveWidgetPositionsDebounced();
  };
  popupWin.on('move', updatePositionCache);
  popupWin.on('resize', updatePositionCache);

  if (widgetId === OFFICE_WINDOW_ID) watchOfficeWindow(popupWin);

  return { ok: true };
}

/**
 * 사무실 새 창을 사무실 화면으로 삼고 지켜본다(electron/officeWindow.ts). 처음 읽는 것은 떠나는 것이 아니라, 다 읽은 뒤부터 새로 읽기를 센다.
 * 닫을 때는 그 창이 미뤄 둔 저장(같이 있기로 보낼 것)을 앱을 끌 때와 같은 길로 먼저 끝내게 한다.
 */
function watchOfficeWindow(win: BrowserWindow): void {
  const left = () => officeWindows.left(win);
  win.webContents.once('did-finish-load', () => {
    win.webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => { if (isMainFrame && !isInPlace) left(); });
  });
  win.webContents.on('render-process-gone', left);
  win.on('close', closeAfterFlush(win, { quitting: () => isQuitting, flush: () => flushWindowBeforeClose(win) }));
  win.on('closed', () => officeWindows.closed(win));
  officeWindows.adopt(win);
}

/** 창 하나에 '미뤄 둔 저장을 끝내 달라'고 하고 답(또는 시간이 다 됨)을 기다린다 — 앱을 끌 때 모든 창에 하는 것과 같은 신호다. */
function flushWindowBeforeClose(win: BrowserWindow): Promise<unknown> {
  if (win.isDestroyed()) return Promise.resolve();
  const contents = win.webContents;
  return waitForRendererQuitFlush({
    targets: [{ id: contents.id, send: (channel: string, token: string) => contents.send(channel, token) }],
    token: `close-${contents.id}-${Date.now()}`,
    subscribeAck: (listener) => {
      const handler = (event: Electron.IpcMainEvent, token: unknown) => listener(event.sender.id, token);
      ipcMain.on(QUIT_FLUSHED_CHANNEL, handler);
      return () => { ipcMain.removeListener(QUIT_FLUSHED_CHANNEL, handler); };
    },
  }).catch(() => 'timeout' as const);
}

ipcMain.handle(OFFICE_WINDOW_GET, () => officeWindows.open());

ipcMain.handle('widget:open-popup', (_event, widgetId: string, widgetTitle: string, extra?: Record<string, string>) => {
  return openWidgetPopup(widgetId, widgetTitle, extra);
});

ipcMain.handle('widget:set-opacity', (_event, widgetId: string, opacity: number) => {
  const win = widgetWindows.get(widgetId);
  if (win && !win.isDestroyed()) {
    const clamped = Math.max(0.15, Math.min(1, opacity));
    win.setOpacity(clamped);
    let cached = widgetPositionCache.get(widgetId);
    if (!cached) {
      const b = win.getBounds();
      cached = { x: b.x, y: b.y, width: b.width, height: b.height, opacity: clamped, alwaysOnTop: win.isAlwaysOnTop(), title: '' };
      widgetPositionCache.set(widgetId, cached);
    } else {
      cached.opacity = clamped;
      // extra는 기존 값 유지 (별도 변경 없음)
    }
    saveWidgetPositionsDebounced();
  }
});

ipcMain.handle('widget:resize', (_event, widgetId: string, width: number, height: number, x?: number, y?: number) => {
  const win = widgetWindows.get(widgetId);
  if (win && !win.isDestroyed()) {
    const bounds = win.getBounds();
    const w = Math.round(width);
    const h = Math.round(height);
    // x/y가 함께 주어지면 "정확한 위치+크기 복원" 경로다(모달 닫힘 시 모달 전 bounds 그대로 되돌리기).
    // 이 좌표는 원래 화면 안에 있던 값이므로 클램프하지 않고 그대로 적용한다.
    if (typeof x === 'number' && typeof y === 'number') {
      win.setBounds({ x: Math.round(x), y: Math.round(y), width: w, height: h }, true);
      return;
    }
    // 새 크기로 키운 뒤 창이 디스플레이 작업영역을 벗어나면 안쪽으로 밀어 넣는다.
    // (오른쪽/아래 모서리 근처에서 모달 크기로 커지면 모달 하단/우측 컨트롤이 화면 밖으로 나가는 문제 방지)
    const { workArea } = screen.getDisplayMatching({ x: bounds.x, y: bounds.y, width: w, height: h });
    let cx = bounds.x;
    let cy = bounds.y;
    // 오른쪽/아래로 넘칠 때만 왼쪽/위로 이동 (작업영역보다 큰 창은 좌상단에 맞춘다).
    if (cx + w > workArea.x + workArea.width) cx = workArea.x + workArea.width - w;
    if (cy + h > workArea.y + workArea.height) cy = workArea.y + workArea.height - h;
    // 좌상단이 작업영역 밖으로 밀려나지 않게 클램프.
    if (cx < workArea.x) cx = workArea.x;
    if (cy < workArea.y) cy = workArea.y;
    win.setBounds({ x: cx, y: cy, width: w, height: h }, true);
  }
});

// 위젯 팝업의 씬 행 → 본체 윈도우 포커스 + 해당 씬 상세 열기 (feedback:jump-to-scene 패턴 미러링)
ipcMain.handle('widget:navigate-main', (_e, payload: {
  sheetName: string; sceneId: string; sceneUuid: string;
  episodeNumber?: number; partId?: string; revisionId?: string;
}) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send('widget:navigate-main', payload);
  }
});

// 위젯 팝업의 개인 할일 → 본체 윈도우 포커스 + 캘린더(일정)의 해당 날짜로 이동 (widget:navigate-main 패턴 미러링)
ipcMain.handle('widget:navigate-to-date', (_e, payload: { date: string; todoId: string }) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send('widget:navigate-to-date', payload);
  }
});

// 새 창으로 띄운 화면(캘린더 등)의 '다른 화면으로 가는' 버튼 → 본체 윈도우를 앞으로 + 그 화면으로 이동.
// 새 창에는 그 화면 하나뿐이라 자기 창에서는 갈 곳이 없다. 받은 값은 그대로 넘기고,
// 아는 화면인지는 본체 렌더러가 확인한다(src/utils/widgetViewNavigation.ts 의 parseWidgetViewNavigation).
ipcMain.handle('widget:navigate-view', (_e, payload: unknown) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send('widget:navigate-view', payload);
  }
});

ipcMain.handle('widget:get-size', (_event, widgetId: string) => {
  const win = widgetWindows.get(widgetId);
  if (win && !win.isDestroyed()) {
    // 크기뿐 아니라 위치(x/y)도 함께 반환 → 모달 닫힘 시 위치까지 정확히 복원할 수 있게.
    const b = win.getBounds();
    return { x: b.x, y: b.y, width: b.width, height: b.height };
  }
  return null;
});

ipcMain.handle('widget:close-popup', (_event, widgetId: string) => {
  const win = widgetWindows.get(widgetId);
  if (win && !win.isDestroyed()) {
    win.close();
  }
});

ipcMain.handle('widget:set-aot', (_event, widgetId: string, aot: boolean) => {
  const win = widgetWindows.get(widgetId);
  if (win && !win.isDestroyed()) {
    // Acrylic + Windows DWM 우회:
    // OFF: setAlwaysOnTop(false) — 일반 윈도우로 전환
    // ON: setAlwaysOnTop(true, 'normal') — Acrylic에서 'normal' 레벨이 실제 topmost
    if (aot) {
      win.setAlwaysOnTop(true, 'normal');
    } else {
      win.setAlwaysOnTop(false);
    }
    let cached = widgetPositionCache.get(widgetId);
    if (!cached) {
      const b = win.getBounds();
      cached = { x: b.x, y: b.y, width: b.width, height: b.height, opacity: 0.92, alwaysOnTop: aot, title: '' };
      widgetPositionCache.set(widgetId, cached);
    } else {
      cached.alwaysOnTop = aot;
    }
    saveWidgetPositionsDebounced();
  }
});

ipcMain.handle('widget:minimize-to-dock', async (_event, widgetId: string) => {
  const win = widgetWindows.get(widgetId);
  if (!win || win.isDestroyed()) return;

  const currentBounds = win.getBounds();
  if (!widgetOriginalBounds.has(widgetId)) {
    widgetOriginalBounds.set(widgetId, currentBounds);
  }

  // 독 스택에 추가
  if (!dockedWidgetIds.includes(widgetId)) {
    dockedWidgetIds.push(widgetId);
  }
  const stackIndex = dockedWidgetIds.indexOf(widgetId);
  const target = getDockPosition(stackIndex);

  // 1) 렌더러에 독 모드 전환 알림 → CSS 콘텐츠 축소 시작
  win.webContents.send('widget:dock-change', true);

  // 2) 최소 크기 제한 해제 후, 윈도우를 부드럽게 축소
  win.setMinimumSize(DOCK_ITEM_W, DOCK_ITEM_H);
  win.setResizable(false);
  win.setSkipTaskbar(true);

  await animateBounds(win, currentBounds, target, 350, widgetId);

  // 기존 독 위젯들 재배치
  repositionAllDocked(widgetId);
});

ipcMain.handle('widget:dock-expand', async (_event, widgetId: string) => {
  const win = widgetWindows.get(widgetId);
  if (!win || win.isDestroyed()) return;

  expandedDockWidgetId = widgetId;

  const display = screen.getPrimaryDisplay();
  const wa = display.workArea;
  const expandW = 380;
  const expandH = 320;

  const currentBounds = win.getBounds();
  const target = {
    x: wa.x + wa.width - expandW - DOCK_MARGIN,
    y: wa.y + wa.height - expandH - DOCK_MARGIN,
    width: expandW,
    height: expandH,
  };

  // 부드럽게 확장 (pill → 프리뷰)
  await animateBounds(win, currentBounds, target, 200, widgetId);
});

ipcMain.handle('widget:dock-collapse', async (_event, widgetId: string) => {
  const win = widgetWindows.get(widgetId);
  if (!win || win.isDestroyed()) return;

  expandedDockWidgetId = null;

  const currentBounds = win.getBounds();
  const stackIndex = dockedWidgetIds.indexOf(widgetId);
  const target = stackIndex >= 0 ? getDockPosition(stackIndex) : getDockPosition(0);

  // 부드럽게 축소 (프리뷰 → pill)
  await animateBounds(win, currentBounds, target, 180, widgetId);
});

ipcMain.handle('widget:restore-from-dock', async (_event, widgetId: string) => {
  const win = widgetWindows.get(widgetId);
  if (!win || win.isDestroyed()) return;

  // 독 스택에서 제거
  const idx = dockedWidgetIds.indexOf(widgetId);
  if (idx >= 0) dockedWidgetIds.splice(idx, 1);
  if (expandedDockWidgetId === widgetId) expandedDockWidgetId = null;

  const currentBounds = win.getBounds();
  const original = widgetOriginalBounds.get(widgetId);
  const target = original ?? { x: currentBounds.x - 140, y: currentBounds.y - 160, width: 420, height: 360 };

  // 1) 윈도우 속성 복원 + 독 모드 해제 → CSS 복원 애니메이션 시작
  win.setMinimumSize(40, 36);   // 일시적으로 최소크기 낮춤 (애니메이션 중 클리핑 방지)
  win.setResizable(true);
  win.setSkipTaskbar(false);
  win.webContents.send('widget:dock-change', false);

  // 2) 부드럽게 확장 애니메이션
  await animateBounds(win, currentBounds, target, 350, widgetId);

  // 3) 최소 크기 복원
  win.setMinimumSize(280, 200);
  if (original) widgetOriginalBounds.delete(widgetId);

  // 나머지 독 위젯들 재배치
  repositionAllDocked();
});

// ─── IPC 핸들러: 위젯 뒤 데스크톱 캡처 (글래스 블러용) ──────

ipcMain.handle('widget:capture-behind', async (_event, widgetId: string) => {
  const win = widgetWindows.get(widgetId);
  if (!win || win.isDestroyed()) return null;

  try {
    const bounds = win.getBounds();
    const display = screen.getDisplayNearestPoint({ x: bounds.x, y: bounds.y });

    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: display.size,
    });

    // 해당 디스플레이의 소스 찾기
    const source = sources.find(s => s.display_id === String(display.id)) || sources[0];
    if (!source) return null;

    const thumbnail = source.thumbnail;

    // 위젯 위치 기준으로 크롭
    const x = Math.max(0, bounds.x - display.bounds.x);
    const y = Math.max(0, bounds.y - display.bounds.y);
    const w = Math.min(bounds.width, display.size.width - x);
    const h = Math.min(bounds.height, display.size.height - y);

    if (w <= 0 || h <= 0) return null;

    const cropped = thumbnail.crop({ x, y, width: w, height: h });
    return `data:image/png;base64,${cropped.toPNG().toString('base64')}`;
  } catch (err) {
    console.error('[widget:capture-behind]', err);
    return null;
  }
});

// ─── 위젯 저장 상태 조회 (WidgetPopup에서 초기 opacity/AOT 복원용) ─
ipcMain.handle('widget:get-saved-state', (_event, widgetId: string) => {
  return widgetPositionCache.get(widgetId) ?? null;
});

// ─── 딥링크 (bflow:// 커스텀 프로토콜) ──────────────────────
// URL 형식: bflow://scene/<sheetName>/<sceneId>
// 예: bflow://scene/EP01_A_BG/a003  또는  bflow://scene/EP01_A_BG/12
//
// 동작 방식 (빌드 모드):
//   1) 앱이 실행 중 → second-instance 이벤트로 URL 수신 → 기존 창 포커스 + 씬 모달 오픈
//   2) 앱이 꺼져 있음 → OS가 앱 실행 + argv로 URL 전달 → 로드 완료 후 씬 모달 오픈
//
// 동작 방식 (개발 모드):
//   second-instance가 불안정할 수 있으므로, 파일 기반 폴백 추가:
//   - 두 번째 인스턴스가 deeplink.txt 파일에 URL 기록 후 종료
//   - 첫 번째 인스턴스가 파일 감시(fs.watch)로 URL 읽어서 처리
//
// 테스트: cmd에서 start bflow://scene/EP01_A_BG/a003
//   ※ 빌드 후에는 설치된 exe가 자동 등록됨

const PROTOCOL = 'bflow';
const DEEPLINK_FILE = path.join(app.getPath('userData'), 'deeplink.txt');

// ─── 딥링크 전달 준비 계약 ──────────────────────────────
type DeepLinkSubscription = { documentId: string; subscriptionId: number };
type DeepLinkReceipt = DeepLinkSubscription & { deliveryId: number };
let pendingDeepLink: { data: BflowDeepLink; deliveryId: number } | null = null;
let deepLinkSequence = 0;
let deepLinkDocumentId: string | null = null;
let deepLinkSubscription: DeepLinkSubscription | null = null;
let deepLinkInFlight: DeepLinkReceipt | null = null;
// One Windows launch can arrive through both second-instance and the file fallback.
// Keep transport identities through ACK/reload; a deliberate re-click gets a new launch ID.
const seenDeepLinkLaunchIds = new Set<string>();
const MAX_SEEN_DEEP_LINK_LAUNCHES = 256;

function normalizeDeepLinkLaunchId(value: unknown): string | undefined {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : undefined;
}

function parseDeepLinkFile(content: string): { url: string; launchId?: string } | null {
  const text = content.trim();
  if (parseBflowDeepLink(text)) return { url: text }; // Legacy URL-only fallback.
  try {
    const value = JSON.parse(text) as { url?: unknown; launchId?: unknown } | null;
    if (!value || typeof value.url !== 'string' || !parseBflowDeepLink(value.url)) return null;
    return { url: value.url, launchId: normalizeDeepLinkLaunchId(value.launchId) };
  } catch { return null; }
}

function resetDeepLinkRenderer(): void {
  deepLinkDocumentId = null;
  deepLinkSubscription = null;
  deepLinkInFlight = null;
}

function flushPendingDeepLink(): void {
  if (!pendingDeepLink || !deepLinkSubscription || !mainWindow || mainWindow.isDestroyed()) return;
  const receipt = { ...deepLinkSubscription, deliveryId: pendingDeepLink.deliveryId };
  if (deepLinkInFlight?.deliveryId === receipt.deliveryId
    && deepLinkInFlight.subscriptionId === receipt.subscriptionId) return;
  deepLinkInFlight = receipt;
  try {
    mainWindow.webContents.send('deep-link', pendingDeepLink.data, receipt);
  } catch {
    // 파괴/재로드 중이면 다음 document-ready + 구독 응답까지 요청을 보관한다.
    resetDeepLinkRenderer();
  }
}

function bindDeepLinkWindow(win: BrowserWindow): void {
  resetDeepLinkRenderer();
  const contents = win.webContents;
  contents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
    if (mainWindow === win && isMainFrame && !isInPlace) resetDeepLinkRenderer();
  });
  contents.on('dom-ready', () => {
    if (mainWindow !== win || win.isDestroyed()) return;
    resetDeepLinkRenderer();
    deepLinkDocumentId = randomUUID();
    // preload는 DOM 로드 전부터 이 메시지를 받는다. React 구독 준비는 별도 응답이다.
    contents.send('deep-link:document-ready', deepLinkDocumentId);
  });
  contents.on('render-process-gone', () => {
    if (mainWindow === win) resetDeepLinkRenderer();
  });
  win.on('closed', () => {
    if (mainWindow === win) resetDeepLinkRenderer();
  });
}

function isCurrentDeepLinkSubscription(
  event: Electron.IpcMainEvent,
  value: unknown,
): value is DeepLinkSubscription {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return false;
  const frame = event.senderFrame;
  const mainFrame = mainWindow.webContents.mainFrame;
  if (!frame || frame.processId !== mainFrame.processId || frame.routingId !== mainFrame.routingId) return false;
  const subscription = value as DeepLinkSubscription | null;
  return !!subscription && !!deepLinkDocumentId && subscription.documentId === deepLinkDocumentId
    && Number.isSafeInteger(subscription.subscriptionId) && subscription.subscriptionId > 0;
}

ipcMain.on('deep-link:ready', (event, subscription: unknown) => {
  if (!isCurrentDeepLinkSubscription(event, subscription)) return;
  deepLinkSubscription = subscription;
  flushPendingDeepLink();
});
ipcMain.on('deep-link:not-ready', (event, subscription: unknown) => {
  if (!isCurrentDeepLinkSubscription(event, subscription)
    || subscription.subscriptionId !== deepLinkSubscription?.subscriptionId) return;
  deepLinkSubscription = null;
  deepLinkInFlight = null;
});
ipcMain.on('deep-link:ack', (event, receipt: DeepLinkReceipt) => {
  if (!isCurrentDeepLinkSubscription(event, receipt)
    || receipt.subscriptionId !== deepLinkSubscription?.subscriptionId
    || receipt.deliveryId !== deepLinkInFlight?.deliveryId
    || receipt.deliveryId !== pendingDeepLink?.deliveryId) return;
  pendingDeepLink = null;
  deepLinkInFlight = null;
});

function queueDeepLink(url: string, launchId?: string): boolean {
  const data = parseBflowDeepLink(url);
  if (!data) return false;
  const identity = normalizeDeepLinkLaunchId(launchId);
  if (identity) {
    if (seenDeepLinkLaunchIds.has(identity)) return false;
    seenDeepLinkLaunchIds.add(identity);
    if (seenDeepLinkLaunchIds.size > MAX_SEEN_DEEP_LINK_LAUNCHES) {
      seenDeepLinkLaunchIds.delete(seenDeepLinkLaunchIds.values().next().value!);
    }
  }
  // 화면 준비를 기다리는 동안 여러 요청이 오면 마지막 유효한 링크를 연다.
  pendingDeepLink = { data, deliveryId: ++deepLinkSequence };
  flushPendingDeepLink();
  return true;
}

function sendDeepLinkToRenderer(url: string, launchId?: string): void {
  if (!queueDeepLink(url, launchId)) return;
  if (app.isReady()) showMainWindow();
}
// ─── 딥링크 전달 준비 계약 끝 ───────────────────────────

/** 딥링크 파일에 URL 기록 (두 번째 인스턴스 → 첫 번째 인스턴스 전달용) */
function writeDeepLinkFile(url: string, launchId: string): void {
  try {
    const dir = path.dirname(DEEPLINK_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DEEPLINK_FILE, JSON.stringify({ url, launchId }), 'utf-8');
  } catch (err) {
    console.error('[DeepLink] 파일 쓰기 실패:', err);
  }
}

/** 딥링크 파일 감시 시작 (첫 번째 인스턴스에서 호출) */
/** 딥링크 파일 폴링 감시 시작 (500ms 주기) */
function watchDeepLinkFile(): void {
  // 기존 파일 정리
  try { fs.unlinkSync(DEEPLINK_FILE); } catch { /* 없으면 무시 */ }

  setInterval(() => {
    try {
      if (!fs.existsSync(DEEPLINK_FILE)) return;
      const request = parseDeepLinkFile(fs.readFileSync(DEEPLINK_FILE, 'utf-8'));
      fs.unlinkSync(DEEPLINK_FILE);
      if (request) {
        console.log('[DeepLink] 파일에서 URL 감지:', request.url);
        sendDeepLinkToRenderer(request.url, request.launchId);
      }
    } catch { /* 파일 경합 무시 */ }
  }, 500);
}

// 싱글 인스턴스 + 딥링크 전달
const deepLinkLaunchId = randomUUID();
const gotTheLock = app.requestSingleInstanceLock({ bflowDeepLinkLaunchId: deepLinkLaunchId });
if (!gotTheLock) {
  // 두 번째 인스턴스: 딥링크 파일만 기록하고 조용히 종료
  // requestSingleInstanceLock()이 false를 반환하면 argv는 이미 첫 번째 인스턴스로 전달됨
  // 파일 기록은 second-instance IPC가 유실될 경우의 폴백
  const deepLinkUrl = process.argv.find((arg) => arg.startsWith(`${PROTOCOL}://`));
  if (deepLinkUrl) writeDeepLinkFile(deepLinkUrl, deepLinkLaunchId);
  // ★ ready 이전에 quit/exit하면 Windows가 "프로그램 실패"로 인식 → 비프음 재생
  // ready까지 기다린 후 조용히 종료해야 비프음 방지
  app.on('ready', () => setTimeout(() => app.exit(0), 50));
} else {
  // 최초 argv는 한 번만 보관한다. 로드 완료 때 다시 읽으면 이후 요청을 덮어쓴다.
  const initialDeepLink = process.argv.find((arg) => arg.startsWith(`${PROTOCOL}://`));
  if (initialDeepLink) queueDeepLink(initialDeepLink, deepLinkLaunchId);

  // ★ 프로토콜 등록은 첫 번째 인스턴스에서만!
  // 두 번째 인스턴스에서 호출하면 cwd가 system32일 때 레지스트리가 깨짐
  if (process.env.VITE_DEV_SERVER_URL) {
    const success = app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [
      path.resolve(__dirname, '..'),
    ]);
    console.log(`[DeepLink] 개발 모드 프로토콜 등록: ${success ? '성공' : '실패'}`);
  } else {
    app.setAsDefaultProtocolClient(PROTOCOL);
  }

  // 첫 번째 인스턴스: second-instance 이벤트 + 파일 감시
  app.on('second-instance', (_event, argv, _workingDirectory, additionalData) => {
    console.log('[DeepLink] second-instance argv:', argv);
    const deepLinkUrl = argv.find((arg) => arg.startsWith(`${PROTOCOL}://`));
    console.log('[DeepLink] 추출된 URL:', deepLinkUrl ?? '(없음)');
    if (deepLinkUrl) {
      const launchId = additionalData && typeof additionalData === 'object'
        ? normalizeDeepLinkLaunchId((additionalData as { bflowDeepLinkLaunchId?: unknown }).bflowDeepLinkLaunchId)
        : undefined;
      sendDeepLinkToRenderer(deepLinkUrl, launchId);
    } else {
      // URL 없는 경우에도 창 활성화 (showMainWindow가 필요 시 재생성까지 책임짐)
      showMainWindow();
    }
  });

  // 파일 기반 폴백: second-instance가 안 먹힐 경우 대비
  watchDeepLinkFile();
}

/**
 * v1.22.3 — 시작 시 swap 실패 흔적이 남았는지 검사 → 1회 안내 dialog + 자동 재시도 중단.
 *
 * Codex 1차 P2 fix:
 * 1) .ready만으론 swap 실제 시도 여부 판별 불가(crash·kill로 종료 시점에도 .ready가 남음
 *    → false positive로 정상 pending payload 삭제). swapper가 진입 시 `.swap-attempted`를
 *    함께 작성/정상 종료 시 정리하므로, 둘 다 있어야 진짜 swap 실패로 간주.
 * 2) pending 정리만으론 자동 재시도 못 막음(다음 세션에 checker가 또 fetch → .ready 다시
 *    작성 → 종료 시 또 swap 시도). `.swap-suppressed` (content = own version) 마커로
 *    영구 suppression. 사용자가 NSIS Setup 등으로 다른 version 설치 시 own 갱신 → marker
 *    version과 다르면 자동 정리되어 자동업데이트 재개.
 */
/**
 * v1.22.9 swap.log rotation — 진단 로그가 무한히 누적되지 않도록 1MB 초과 시 archive.
 * swap.log → swap.log.old로 rename (1세대만 유지). best effort, 실패해도 startup 안 막음.
 */
async function rotateSwapLogIfNeeded(): Promise<void> {
  try {
    const logPath = path.join(localRoot(), 'swap.log');
    if (!fs.existsSync(logPath)) return;
    const size = fs.statSync(logPath).size;
    const MAX = 1024 * 1024;  // 1MB
    if (size <= MAX) return;
    const archivePath = path.join(localRoot(), 'swap.log.old');
    if (fs.existsSync(archivePath)) await fs.promises.unlink(archivePath);
    await fs.promises.rename(logPath, archivePath);
    console.log(`[main] swap.log rotated (${size} bytes → swap.log.old)`);
  } catch (err) {
    console.warn('[main] swap.log rotation 실패 (무시):', err);
  }
}

async function notifyAndCleanupOnSwapFailure(): Promise<void> {
  try {
    // P2 #1: .ready + .swap-attempted 둘 다 있어야 진짜 swap 실패. 둘 중 하나만 있으면
    // crash/kill 등으로 unclean exit한 케이스 — 자동업데이트 cycle이 알아서 처리.
    if (!fs.existsSync(localReadyMarker()) || !fs.existsSync(localSwapAttemptedMarker())) return;
    const pendingVersion = await readPendingPackageVersionForFailureCleanup();
    const currentVersion = app.getVersion();

    if (isStaleSwapFailureForCurrentVersion(currentVersion, pendingVersion)) {
      console.log(
        `[autoUpdate] stale swap failure cleanup (pending=${pendingVersion}, current=${currentVersion})`,
      );
      await cleanupPendingAndSwapAttemptedMarker();
      return;
    }

    await dialog.showMessageBox({
      type: 'warning',
      title: 'B flow — 자동 업데이트 적용 실패',
      message: '이전에 받은 새 버전을 적용하지 못했습니다',
      detail:
        '백그라운드에서 받아둔 새 버전을 종료 시 적용하려 했지만 실패했습니다.\n\n'
        + 'G드라이브 dist 폴더의 BFLOW-Setup.exe를 다시 실행하면 최신 버전으로 갱신됩니다.\n\n'
        + '문제 진단 로그:\n' + path.join(localRoot(), 'swap.log'),
      buttons: ['확인'],
    });

    // P2 #2: suppression marker 작성 — checker가 own version과 같으면 fetch skip → 같은 새 버전
    // 자동 재시도 중단. 사용자가 NSIS Setup으로 다른 version 설치하면 own 갱신 → marker
    // version과 다르면 marker 자동 정리하여 자동업데이트 재개.
    // v1.149.1: 실패한 새 버전도 적는다 — 배포 쪽이 그보다 더 새 버전을 내놓으면 한 번 더 시도한다.
    try {
      await fs.promises.writeFile(localSwapSuppressedMarker(), formatSuppressionMarker(currentVersion, pendingVersion), 'utf-8');
    } catch (err) {
      console.warn('[main] suppression marker 작성 실패 (무시):', err);
    }

    await cleanupPendingAndSwapAttemptedMarker();
  } catch (err) {
    // 안내 자체에 문제가 있어도 부팅 막지 않음
    console.warn('[main] swap 실패 안내 처리 실패 (무시):', err);
  }
}

async function notifyAndCleanupOnInstallerFailure(): Promise<void> {
  try {
    if (!fs.existsSync(localInstallerReadyMarker()) || !fs.existsSync(localInstallerAttemptedMarker())) return;
    const pendingVersion = await readPendingInstallerVersionForFailureCleanup();
    const currentVersion = app.getVersion();

    if (pendingVersion && compareVersions(pendingVersion, currentVersion) <= 0) {
      console.log(
        `[autoUpdate] stale installer failure cleanup (pending=${pendingVersion}, current=${currentVersion})`,
      );
      await cleanupInstallerPendingAndAttemptedMarker();
      return;
    }

    await dialog.showMessageBox({
      type: 'warning',
      title: 'B flow — 자동 업데이트 설치 실패',
      message: '이전에 받은 새 버전 설치가 끝나지 않았습니다',
      detail:
        '자동 업데이트 설치 파일을 실행했지만, Windows 파일 잠금이나 설치 실패로 새 버전 적용이 완료되지 않았습니다.\n\n'
        + 'G드라이브 dist 폴더의 BFLOW-Setup.exe를 다시 실행하면 최신 버전으로 갱신됩니다.\n\n'
        + '문제 진단 로그:\n' + path.join(localRoot(), 'swap.log'),
      buttons: ['확인'],
    });

    // 실패한 새 버전을 함께 적는다(v1.149.1) — 같은 버전은 계속 멈추고, 더 새 버전이 나오면 한 번 더 시도한다.
    try {
      await fs.promises.writeFile(localSwapSuppressedMarker(), formatSuppressionMarker(currentVersion, pendingVersion), 'utf-8');
    } catch (err) {
      console.warn('[main] installer suppression marker 작성 실패 (무시):', err);
    }

    await cleanupInstallerPendingAndAttemptedMarker();
  } catch (err) {
    console.warn('[main] installer 실패 안내 처리 실패 (무시):', err);
  }
}

async function readPendingPackageVersionForFailureCleanup(): Promise<string | null> {
  try {
    const pkgPath = path.join(localPendingDir(), 'resources', 'app', 'package.json');
    const content = await fs.promises.readFile(pkgPath, 'utf-8');
    const parsed = JSON.parse(content);
    return typeof parsed?.version === 'string' ? parsed.version : null;
  } catch {
    return null;
  }
}

async function readPendingInstallerVersionForFailureCleanup(): Promise<string | null> {
  try {
    const manifest = await readManifest(localInstallerManifestPath());
    return manifest?.version ?? null;
  } catch {
    return null;
  }
}

async function cleanupPendingAndSwapAttemptedMarker(): Promise<void> {
  // pending + .swap-attempted 정리. .ready는 pending 안에 있어서 같이 사라짐.
  //
  // Codex 2차 P2: pending 정리 실패(EBUSY/EPERM 등)에도 .swap-attempted를 정리하면 다음
  // 시작 시 .ready만 남아 dialog 트리거 조건(.ready + .swap-attempted) 안 맞아 silent
  // 무한 retry. pending 정리 성공 시에만 .swap-attempted 정리하여 다음에도 dialog 표시.
  let pendingCleaned = false;
  try {
    await fs.promises.rm(localPendingDir(), { recursive: true, force: true });
    pendingCleaned = !fs.existsSync(localPendingDir());
  } catch (err) {
    console.warn('[main] pending 정리 실패 (무시 — .swap-attempted 유지하여 다음 시작 시 또 알림):', err);
  }
  if (pendingCleaned) {
    try {
      await fs.promises.unlink(localSwapAttemptedMarker());
    } catch { /* 무시 */ }
  }
}

async function cleanupInstallerPendingAndAttemptedMarker(): Promise<boolean> {
  let pendingCleaned = false;
  try {
    await fs.promises.rm(localInstallerPendingDir(), { recursive: true, force: true });
    pendingCleaned = !fs.existsSync(localInstallerPendingDir());
  } catch (err) {
    console.warn('[main] installer pending 정리 실패 (무시 — .installer-attempted 유지하여 다음 시작 시 또 알림):', err);
  }
  if (pendingCleaned) {
    try {
      await fs.promises.unlink(localInstallerAttemptedMarker());
    } catch { /* 무시 */ }
  }
  return pendingCleaned;
}

// macOS: open-url 이벤트
app.on('open-url', (event, url) => {
  event.preventDefault();
  sendDeepLinkToRenderer(url);
});

// ─── 앱 라이프사이클 ─────────────────────────────────────────

app.whenReady().then(async () => {
  // 두 번째 인스턴스면 초기화하지 않고 종료
  if (!gotTheLock) return;

  // ★ 자동 업데이트 첫 실행 처리:
  //   정식 첫 설치는 NSIS(BFLOW-Setup.exe)가 담당한다. 이 함수는 G드라이브 win-unpacked를
  //   직접 누른 경우 안내하거나 v1.21.x self-installer 설치본을 로컬 실행으로 넘긴다.
  const installResult = await runFirstInstallIfNeeded();
  if (installResult.exited) return;

  // ★ 레거시 self-installer 자가 검증:
  //   이전 시작이 메인 창까지 못 갔으면(.start-attempt 마커 잔존) backup → app 롤백.
  //   여기서 작성한 새 마커는 mainWindow did-finish-load 시점에 markStartSucceeded()가 삭제.
  await checkLastStartAndRollback();

  // ★ v1.22.3 레거시 swap 실패 감지:
  //   pending\.ready 마커가 시작 시점에 그대로 남아있으면 = 직전 종료 시 swap 시도가
  //   실패했고 사용자는 옛 버전에 갇힌 상태. 매 시작마다 자동 재시도하기보다 한 번만
  //   사용자에게 명시 안내(BFLOW-Setup.exe 권장 + swap.log 경로) + pending 정리.
  //   사용자가 NSIS Setup으로 해결하면 자연스럽게 끝, 그 전엔 자동 시도 중단.
  await notifyAndCleanupOnSwapFailure();
  await notifyAndCleanupOnInstallerFailure();

  // ★ v1.22.9 swap.log rotation:
  //   진단 로그가 swap 사이클마다 누적 — 1MB 초과 시 swap.log.old로 archive하고
  //   새 swap.log 시작. 옛 archive는 1세대만 유지 (다음 rotation 시 덮어씀).
  await rotateSwapLogIfNeeded();

  // ★ v1.22.10 startup update gate:
  //   스플래시를 먼저 띄운 뒤 원격 최신 버전을 최대 10초까지만 준비한다.
  //   준비 완료 시 installer helper로 최신 버전을 먼저 적용하고, 시간 초과/실패 시 현재 버전으로 진입.
  // ★ v1.26.x dev 가드: dev 모드(app.isPackaged === false)에선 G드라이브 manifest 가
  //   더 최신이면 installer 가 spawn되어 dev 앱이 prod 빌드로 교체되는 사고가 난다.
  //   dev 에선 update gate 자체를 건너뛴다.
  createSplashWindow();
  console.time('splash-to-main'); // 스플래시 노출 시점부터 메인 did-finish-load까지 측정
  if (app.isPackaged) {
    const relaunchingForStartupUpdate = await runStartupUpdateGate();
    if (relaunchingForStartupUpdate) return;
  } else {
    console.log('[autoUpdate] dev 모드 감지 — startup update gate 건너뜀.');
  }

  // 메인 창 bounds 미리 로드 — createWindow 전에 캐시 완료되어 있어야 첫 창부터 저장 크기로 뜸
  await preloadMainWindowBounds();

  // 위젯 위치 캐시 로드 (Phase 0-6)
  loadWidgetPositions();

  // ※ cleanupImageCache()는 시작 시점이 아니라 메인 창 로드 후 백그라운드로 미룸 (아래 setTimeout)

  // bflow-img:// 프로토콜 핸들러: userData/images/ 폴더에서 이미지 서빙
  // standard URL이므로 hostname은 소문자로 변환됨 → pathname에 파일명 보관
  protocol.handle('bflow-img', (request) => {
    const url = new URL(request.url);
    const fileName = decodeURIComponent(url.pathname.replace(/^\//, ''));
    const fullPath = path.join(getDataPath(), 'images', fileName);
    return net.fetch(pathToFileURL(fullPath).toString());
  });

  // v1.20.0: bflow-font:// 프로토콜 + IPC 핸들러 (사용자 폰트 추가/삭제/로드)
  registerFontProtocol();
  registerFontIpcHandlers();

  // drive-img:// 프로토콜 핸들러: Google Drive 이미지 프록시
  // uc?export=view URL은 Electron 렌더러에서 403 차단됨 → 메인 프로세스에서 대신 fetch
  protocol.handle('drive-img', async (request) => {
    const url = new URL(request.url);
    const fileId = url.pathname.replace(/^\/+/, '');

    // 1차: thumbnail 엔드포인트 (가장 안정적)
    const endpoints = [
      `https://drive.google.com/thumbnail?id=${fileId}&sz=w800`,
      `https://lh3.googleusercontent.com/d/${fileId}=s800`,
      `https://drive.google.com/uc?export=view&id=${fileId}`,
    ];

    for (const endpoint of endpoints) {
      try {
        const resp = await net.fetch(endpoint, { redirect: 'follow' });
        const ct = resp.headers.get('content-type') || '';
        if (resp.ok && ct.startsWith('image/')) {
          return resp;
        }
      } catch {
        // 다음 엔드포인트 시도
      }
    }

    return new Response('Drive image not found', { status: 404 });
  });

  // (스플래시·console.time은 위 gotTheLock 체크 직후로 이동했음 — 시작 직후 즉시 노출 위해)
  createTray();        // 트레이 준비 (실패해도 앱은 계속)
  createWindow();

  // ★ v1.20.x perf (gifted-darwin-99908d 964241d 포트):
  //   이미지 캐시 정리는 백그라운드로 — 시작 지연의 가장 큰 원인이었음.
  //   `fs.readdirSync` + N×`fs.statSync` 가 동기로 돌아 사용자 데이터 디렉토리에
  //   이미지가 많을수록 비례해서 느려짐. 메인 창 로드 후 5초 뒤 한 번 정리해도
  //   캐시 한도(500MB)는 충분히 지킬 수 있다.
  setTimeout(() => {
    try { cleanupImageCache(); } catch (err) { console.warn('[ImageCache] cleanup 실패:', err); }
  }, 5_000);

  // 메인 로드 30초 타임아웃 (좀비 방지).
  // Task 2.3의 did-finish-load 핸들러에서 clearTimeout + 해제 처리.
  // 공유 드라이브 최초 로드/캐시 워밍 감안한 여유 타임아웃
  const MAIN_LOAD_TIMEOUT_MS = 30_000;
  loadTimeoutId = setTimeout(() => {
    if (mainLoadedOk) {
      loadTimeoutId = null;
      return;
    }
    console.error('[메인 로드] 30초 타임아웃 — 에러 다이얼로그 후 종료');
    closeSplash();
    try {
      dialog.showErrorBox('B flow', '앱 로드에 실패했습니다. 다시 실행해주세요.');
    } catch {/* ignore */}
    try { console.timeEnd('splash-to-main'); } catch {/* ignore */}
    isQuitting = true;
    app.quit();
  }, MAIN_LOAD_TIMEOUT_MS);

  // Google Calendar 토큰 복원
  gcal.restoreTokens();

  // Supabase Realtime 구독 시작
  startSupabaseRealtime();
  // 절전에서 깨어나면 끊긴 실시간 연결을 재시도 간격(최대 5분)까지 기다리지 않고 바로 다시 붙인다(v1.149.1).
  powerMonitor.on('resume', () => {
    if (reconnectRealtimeIfDisconnected()) console.log('[Realtime] 절전 복귀 — 끊긴 연결 바로 다시 시도');
  });

  // 저장된 위젯 자동 복원 (Phase 0-6)
  // .once: 렌더러 재로드(Ctrl+Shift+R, 크래시 복구) 시 사용자가 닫은 위젯 재등장 방지
  if (mainWindow) {
    mainWindow.webContents.once('did-finish-load', () => {
      if (widgetPositionCache.size > 0) {
        for (const [widgetId, state] of widgetPositionCache) {
          // 사용자가 명시적으로 닫은 위젯(isOpen=false) 은 복원하지 않음.
          // isOpen 필드가 없는 레거시 데이터는 호환을 위해 "열린 상태" 로 간주 → 기존 UX 유지.
          if (state.isOpen === false) continue;
          try {
            const title = state.title || WIDGET_TITLE_MAP[widgetId] || widgetId;
            // state.extra를 명시적으로 넘기지 않아도 openWidgetPopup 내부에서
            // savedPos.extra를 자동 복원(effectiveExtra)하지만, 명시 전달로 의도를 분명히 한다.
            openWidgetPopup(widgetId, title, state.extra);
          } catch (err) {
            console.error(`[위젯 자동복원] ${widgetId} 실패:`, err);
          }
        }
      }
    });
  }

  // 재시도 알림 콜백: sheets.ts → 모든 윈도우에 브로드캐스트
  setRetryNotifyCallback((message: string) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('sheets:retry-notify', message);
    }
    for (const [, win] of widgetWindows) {
      if (!win.isDestroyed()) {
        win.webContents.send('sheets:retry-notify', message);
      }
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// ─── 종료 시 미완료 작업 대기 (Phase 0-5) ─────────────────────

app.on('before-quit', (e) => {
  backgroundRealtimeCleanup?.();
  backgroundRealtimeCleanup = null;
  baeRealtimeCleanup?.();
  baeRealtimeCleanup = null;
  baeCommentsRealtimeCleanup?.();
  baeCommentsRealtimeCleanup = null;
  baeKeyring.forget();
  baeMain.stop();
  icsSubscriptionIpc.dispose();
  if (isQuitting) return;
  isQuitting = true;
  personalTodoService.beginQuitting();
  marketAccountService.beginQuitting();
  // pending snapshot 전에 캘린더 알림 mutation intake를 닫는다. 이미 시작된 저장은
  // producer fence에 남아 알림 enqueue까지 기다리고, 이후 새 쓰기는 persistence에 닿지 않는다.
  calendarNotificationDrain.beginQuitting();

  // GCal Watch 채널 중지 (5초 타임아웃)
  const watchCleanup = gcal.stopAllWatches().catch(() => {});

  // Supabase Realtime 정리
  try { characterBoardRealtimeCleanup?.(); characterBoardRealtimeCleanup = null; } catch { /* ignore */ }
  try { compositingStatesRealtimeCleanup?.(); compositingStatesRealtimeCleanup = null; } catch { /* ignore */ }
  stopEditingPresenceService();
  officeLive?.dispose();
  crazyLive?.dispose();
  teardownRealtime();

  // 위젯 위치 즉시 저장 (closed 이벤트보다 먼저 실행)
  saveWidgetPositionsSync();

  if (tray && !tray.isDestroyed()) {
    tray.destroy();
    tray = null;
  }
  if (runtimeUpdateCheckTimer) {
    clearInterval(runtimeUpdateCheckTimer);
    runtimeUpdateCheckTimer = null;
  }

  const sheetsPending = getPendingOpsCount();
  const vacPending = getVacPendingOpsCount();
  const personalPending = personalTodoService.getPendingCount();
  const marketPending = marketAccountService.getPendingCount();
  const calendarNotificationPending = calendarNotificationDrain.getPendingNotificationCount();
  const totalPending = sheetsPending
    + vacPending
    + personalPending
    + marketPending
    + calendarNotificationPending;
  // 자동 업데이트 installer 적용이 있으면 어떤 분기든 e.preventDefault + 비동기 chain 끝에 적용.
  // 기존 fire-and-forget 분기도 installer helper spawn 시점까지 대기 — race 위험 제거.
  e.preventDefault();

  // 메인 윈도우에 "저장 중" 알림 (pending 작업이 있는 경우만 의미 있음)
  if (totalPending > 0) {
    console.log(`[종료] ${totalPending}개 작업 대기 중 (시트: ${sheetsPending}, 휴가: ${vacPending}, 개인: ${personalPending}, 모의투자: ${marketPending}, 캘린더 알림: ${calendarNotificationPending})... 완료 후 종료합니다.`);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('app:saving-before-quit', totalPending);
    }
  }

  // 창이 미뤄 둔 저장(5초 되돌리기를 기다리는 댓글 삭제 등)을 끝낼 시간 — 위 대기 작업과 상관없이 모든 창에 알린다.
  // 창은 기다릴 일이 없으면 곧바로 답한다. 답이 없어도 최대 QUIT_FLUSH_TIMEOUT_MS 만 미룬다.
  const rendererFlush = waitForRendererQuitFlush({
    targets: [mainWindow, ...widgetWindows.values()]
      .filter((win): win is BrowserWindow => !!win && !win.isDestroyed())
      .map((win) => ({ id: win.webContents.id, send: (channel: string, token: string) => win.webContents.send(channel, token) })),
    token: `quit-${Date.now()}`,
    subscribeAck: (listener) => {
      const handler = (event: Electron.IpcMainEvent, token: unknown) => listener(event.sender.id, token);
      ipcMain.on(QUIT_FLUSHED_CHANNEL, handler);
      return () => { ipcMain.removeListener(QUIT_FLUSHED_CHANNEL, handler); };
    },
  }).catch(() => 'timeout' as const);

  const watchWithTimeout = Promise.race([
    watchCleanup,
    new Promise<void>((r) => setTimeout(r, totalPending > 0 ? 5000 : 2000)),
  ]);

  (async () => {
    try {
      if (totalPending > 0) {
        const [, sheetsDone, vacDone, personalDone, marketDone, calendarNotificationDone] = await Promise.all([
          watchWithTimeout,
          waitForAllPendingOps(15000),
          waitForVacPendingOps(60000),
          personalTodoService.waitForIdle(15000),
          marketAccountService.waitForIdle(15000),
          calendarNotificationDrain.waitForNotificationIdle(15000),
          rendererFlush,
        ]);
        if (!sheetsDone || !vacDone || !personalDone || !marketDone || !calendarNotificationDone) {
          console.warn('[종료] 타임아웃 — 일부 작업이 완료되지 않았을 수 있습니다');
        } else {
          console.log('[종료] 저장 완료, 앱을 종료합니다');
        }
      } else {
        await Promise.all([
          watchWithTimeout.catch(() => { /* noop */ }),
          personalTodoService.waitForIdle(15000),
          marketAccountService.waitForIdle(15000),
          calendarNotificationDrain.waitForNotificationIdle(15000),
          rendererFlush,
        ]);
      }

      // 배경 도면의 보관 파일: 창이 마저 보낸 쓰기까지 끝난 뒤에 끈다(최대 2초).
      await finishKeptEditsBeforeExit({ rendererFlush, store: backgroundKeptEdits });
      // 사무실 배치 파일과 그림 파일, 맞춤 표, 액팅의 조각들도 마저 쓴 뒤에 끈다(함께 기다려 합쳐서 최대 2초 — flush 는 던지지 않는다).
      await Promise.all([officeLayouts.flush(), officeArts.flush(), officeSyncs.flush(), officeActsFiles.flush()]);

      // ★ 자동 업데이트 적용 (마지막 step)
      // "지금 업데이트"는 즉시 installer helper를 띄워 최신 버전으로 연다.
      // 일반 종료는 installer-pending을 그대로 두고, 다음 앱 실행의 startup gate가 자동 적용한다.
      if (updateRelaunchScheduled && await hasPendingInstallerUpdate()) {
        spawnInstallerUpdateHelper({ relaunch: true });
        console.log('[autoUpdate] installer helper spawned (relaunch=true)');
      } else if (await hasPendingInstallerUpdate()) {
        console.log('[autoUpdate] pending installer kept for next launch auto apply');
      }
    } catch (err) {
      console.warn('[종료] 정리/installer 적용 예외:', err);
    } finally {
      app.exit(0);
    }
  })();
});

process.on('exit', () => {
  try { saveWidgetPositionsSync(); } catch {/* ignore */}
});

app.on('window-all-closed', () => {
  // 트레이가 살아있고 사용자가 종료 의사를 표시하지 않은 경우: 백그라운드 유지
  if (!isQuitting && tray && !tray.isDestroyed()) {
    return;
  }
  // 트레이 실패 or isQuitting: 정상 종료 흐름
  app.quit();
});
