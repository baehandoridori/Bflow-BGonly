/**
 * 개인 설정 서비스: AppData 기반 읽기/쓰기
 * Electron IPC를 통해 %APPDATA%/B flow/ 에 저장
 */

import type { WidgetLayoutItem } from '@/types';
import type { ThemeConfig } from '@/themes';
import type { BackgroundArt, BflowStarNestSettings, StarNestSettings } from '@/utils/starNestSettings';
import type { MotionLevel } from '@/utils/motionLevel';

const LAYOUT_FILE = 'layout.json';
const ALL_LAYOUT_FILE = 'layout-all.json';
const EPISODE_LAYOUT_FILE = 'layout-episode.json';
const PREFERENCES_FILE = 'preferences.json';
const THEME_FILE = 'theme.json';

// ─── 위젯 레이아웃 ───────────────────────────

/** 기존 4칸 그리드 레이아웃을 24칸 그리드로 마이그레이션 */
function migrateLayout(layout: WidgetLayoutItem[]): WidgetLayoutItem[] {
  // 감지: 모든 위젯의 x+w가 5 이하이면 구 4칸 형식
  const isOldFormat = layout.every((l) => (l.x + l.w) <= 5);
  if (!isOldFormat) return layout;
  console.log('[설정] 4칸→24칸 레이아웃 마이그레이션 수행');
  return layout.map((l) => ({
    ...l,
    x: l.x * 6,
    y: l.y * 5,
    w: l.w * 6,
    h: l.h * 5,
    minW: l.minW ? l.minW * 6 : undefined,
    minH: l.minH ? l.minH * 5 : undefined,
  }));
}

/** 저장된 레이아웃의 minW/minH를 현재 코드 기준으로 강제 갱신 */
const MIN_W = 2;
const MIN_H = 2;
function enforceMinConstraints(layout: WidgetLayoutItem[]): WidgetLayoutItem[] {
  return layout.map((l) => ({
    ...l,
    minW: MIN_W,
    minH: MIN_H,
  }));
}

export async function loadLayout(key?: 'all' | 'episode'): Promise<WidgetLayoutItem[] | null> {
  try {
    const file = key === 'all' ? ALL_LAYOUT_FILE : key === 'episode' ? EPISODE_LAYOUT_FILE : LAYOUT_FILE;
    const data = await window.electronAPI.readSettings(file);
    if (data && Array.isArray(data)) {
      const layout = data as WidgetLayoutItem[];
      return enforceMinConstraints(migrateLayout(layout));
    }
  } catch (err) {
    console.error('[설정] 레이아웃 로드 실패:', err);
  }
  return null;
}

export async function saveLayout(layout: WidgetLayoutItem[], key?: 'all' | 'episode'): Promise<void> {
  try {
    const file = key === 'all' ? ALL_LAYOUT_FILE : key === 'episode' ? EPISODE_LAYOUT_FILE : LAYOUT_FILE;
    await window.electronAPI.writeSettings(file, layout);
  } catch (err) {
    console.error('[설정] 레이아웃 저장 실패:', err);
  }
}

// ─── 사용자 환경설정 ─────────────────────────

export interface UserPreferences {
  lastEpisode?: number;
  lastPart?: string;
  lastView?: string;
  chartTypes?: Record<string, string>;

  // Phase 8-1: 글꼴 크기
  fontScale?: string;  // 'xs' | 's' | 'm' | 'l' | 'xl'
  fontCategoryScales?: {
    heading?: number;
    body?: number;
    caption?: number;
    micro?: number;
  };

  // 글자 카테고리별 색상
  fontCategoryColors?: {
    heading?: string;
    body?: string;
    caption?: string;
    micro?: string;
  };
  fontColorPreset?: 'theme' | 'high-contrast' | 'soft' | 'mono' | 'custom';

  // v1.20.0: 글꼴 시스템
  /** 'pretendard' | 'inter' | ... | 'system' | `custom:${uuid}` */
  fontFamily?: string;
  lineHeight?: number;
  letterSpacing?: number;
  customFonts?: Array<{
    id: string;
    name: string;
    filename: string;
    format: 'otf' | 'ttf' | 'woff' | 'woff2';
    hasKorean: boolean;
    addedAt: string;
  }>;

  // Phase 8-3: 플렉서스 애니메이션
  plexus?: {
    backgroundArt?: BackgroundArt;
    loginBackgroundArt?: BackgroundArt;
    dashboardBackgroundArt?: BackgroundArt;
    shareBackgroundEffectPresets?: boolean;
    loginEnabled?: boolean;
    loginGradientEnabled?: boolean;
    loginParticleCount?: number;
    dashboardEnabled?: boolean;
    dashboardGradientEnabled?: boolean;
    dashboardParticleCount?: number;
    globalGradientEnabled?: boolean;
    speed?: number;
    mouseRadius?: number;
    mouseForce?: number;
    glowIntensity?: number;
    connectionDist?: number;
    starNest?: Partial<StarNestSettings>;
    loginStarNest?: Partial<StarNestSettings>;
    dashboardStarNest?: Partial<StarNestSettings>;
    dashboardStarNestOpacity?: number;
    dashboardStarNestBlurPx?: number;
    bflowStarNest?: Partial<BflowStarNestSettings>;
    loginBflowStarNest?: Partial<BflowStarNestSettings>;
    dashboardBflowStarNest?: Partial<BflowStarNestSettings>;
  };

  // 움직임 폴리싱(2026-10): 앱 안 '움직임' 설정. 'full'(기본) | 'lite'(가볍게) | 'minimal'(최소=동작 줄이기와 같게)
  motionLevel?: MotionLevel;

  // Phase 8-4: 스플래시 건너뛰기
  skipLoadingSplash?: boolean;
  skipLandingSplash?: boolean;

  // Phase 8-5: 로그인 유지
  rememberMe?: boolean;

  // Phase 8-2: 키보드 단축키 커스텀 바인딩
  shortcuts?: Record<string, string>;

  // 기본 시작 뷰
  defaultView?: string;

  // 알림 설정
  notifications?: {
    /** v1.146.0: 내 씬 자동 알림 — 담당 씬 댓글·단계 변경(조용함). 기본 true. */
    sceneAuto?: boolean;
    /** v1.146.0: 리테이크 알림 — 등록·진행·해결·리테이크 댓글. 기본 true. */
    retake?: boolean;
    /** v1.146.0: 반응 알림. 기본 false. */
    reaction?: boolean;
    /** @deprecated v1.146.0 — 읽을 때 sceneAuto 로 옮긴다(resolveNotificationSettings). */
    sceneChange?: boolean;
    /** @deprecated v1.146.0 — 읽을 때 sceneAuto 로 옮긴다(resolveNotificationSettings). */
    commentNotify?: boolean;
    osNotification?: boolean;   // OS 네이티브 알림 (기본 true)
    toastPosition?: 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right';
    slackWebhookUrl?: string;   // Slack 웹훅 URL (추후 연동)
  };

  // 사이드바
  sidebarExpanded?: boolean;

  // v1.30.0: 컴포지팅 현황 대시보드 — 마지막으로 본 EP (재진입 시 자동 복원)
  lastCompositingEpisode?: number;

  // 씬 뷰 UI 상태
  sceneUi?: {
    controlsCollapsedByContext?: Record<string, boolean>;
    completionTintEnabled?: boolean;
  };

  // 시트 뷰 작업 링크 배지 표시 여부 (기본 true)
  sheetWorkLinkBadgesVisible?: boolean;

  // v1.150.0: 가이드 그림을 넣을 때 작업 폴더 제안. 없으면 켜짐(설계 2026-11-10 4.8)
  guideFolderSuggestEnabled?: boolean;

  // 화이트보드 배경색
  whiteboardBgColor?: string;  // 기본값 '#FFFFFF'
  /** 사무실: 켜면 사무실 화면을 열 때 내 자리 화면(대시보드)부터 띄운다. */
  officeStartAtDesk?: boolean;
  /**
   * 사무실: 내가 고른 시점 — 위에서 내려다보는 기울기(도)와 원근(0 = 없음). 방의 배치가 아니라 보는 사람의 것이라 여기에 적는다.
   * 읽을 때는 parseOfficeViewAngle 을 거친다(모양이 틀리면 기본 시점, 범위 밖의 수는 끝값).
   * turn 은 보는 방향(오른쪽으로 90도씩 돌린 횟수 1 · 2 · 3). 없어도 되는 칸이고, 돌리지 않았으면 적지 않는다.
   * near 는 거리(기본에서 가까이 + · 멀리 - 간 단계). 같은 규칙이다 — 기본 거리면 적지 않는다.
   */
  officeView?: { tilt: number; fov: number; turn?: 1 | 2 | 3; near?: number };
  /** 사무실 공지 게시판: 계정 id → 마지막으로 게시판을 열어 본 때의 가장 새 메모 시각. 그 뒤에 남이 붙인 메모를 '새 메모'로 센다. */
  officeNotesSeen?: Record<string, string>;
  /** 사무실: 계정 id → 마지막으로 내 책상의 쪽지를 본 때(그때 가장 새 쪽지의 시각). 그 뒤에 붙은 쪽지를 '내 책상' 단추에서 센다. */
  officeSpotSeen?: Record<string, string>;
  /** 사무실: 걸어 다니는 동안에도 자리(의자) 위에 이름표를 보일지. 없으면 끔. 보는 사람의 것이라 여기에 적는다(시점 패널의 '자리 이름 보기'). */
  officeSeatNames?: boolean;
  /** 사무실: '장난 받지 않기'를 켠 계정(계정 id → true). 없으면 받는다(officePlayPrefs.ts). */
  officeNoPlay?: Record<string, boolean>;
  /** 사무실: 최근 채팅을 왼쪽 위에도 보일지(계정 id → 켬). 이 계정의 칸이 없으면 켬. '채팅' 패널의 '화면에도 보이기'. */
  officeChatLog?: Record<string, boolean>;
  /**
   * 사무실: 옆 패널을 크게 보는 중인지와 그때의 폭(화면 점). 패널 이름마다 한 칸이다(꾸미기 `deco` · 내 캐릭터 `char`). 없어도 되는 칸이고,
   * 크기를 바꾼 적이 없으면 적지 않는다. 읽을 때는 parseOfficePanelSize 를 거친다(모양이 틀리면 보통 크기, 범위 밖의 폭은 끝값).
   */
  officePanelSize?: { deco?: { wide: boolean; width: number }; char?: { wide: boolean; width: number } };

  // 설정 사이드바: 접힌 그룹 ID 목록
  settingsCollapsedGroups?: string[];

  // 연동 탭: 접힌 IntegrationCard ID 목록
  settingsIntegrationCollapsed?: string[];

  // v1.27.0: 업데이트 직후 첫 실행 토스트용 — 이 PC에서 마지막으로 본 앱 버전
  lastSeenVersion?: string;

  // v1.27.0: 사용자가 드래그로 직접 조정한 댓글 패널 너비. null 이면 자동 모드.
  commentPanelWidthPx?: number;

  // v1.47.1: 사용자가 드래그로 직접 조정한 댓글 스레드 칸 너비. null 이면 기본값.
  commentThreadPanelWidthPx?: number;

  // v1.27.0: 알림 패널 사용자 조정 크기. null 이면 기본값(w=340, h=440).
  notificationPanelWidthPx?: number;
  notificationPanelHeightPx?: number;
}

export async function loadPreferences(): Promise<UserPreferences | null> {
  try {
    const data = await window.electronAPI.readSettings(PREFERENCES_FILE);
    if (data && typeof data === 'object') {
      return data as UserPreferences;
    }
  } catch (err) {
    console.error('[설정] 환경설정 로드 실패:', err);
  }
  return null;
}

/**
 * 파일에 저장했으면 true. 실패는 예전처럼 기록만 하고 넘어간다 — 결과를 보지 않는 기존 호출처는 그대로다.
 * 결과가 필요한 곳(움직임 설정: 실패하면 다른 창에 알리지 않고 되돌린다)만 false 를 본다.
 */
export async function savePreferences(prefs: UserPreferences): Promise<boolean> {
  try {
    const written = await window.electronAPI.writeSettings(PREFERENCES_FILE, prefs);
    if (written === false) {
      console.error('[설정] 환경설정 저장 실패: 파일에 쓰지 못함');
      return false;
    }
    return true;
  } catch (err) {
    console.error('[설정] 환경설정 저장 실패:', err);
    return false;
  }
}

/** 가이드 그림을 넣을 때 작업 폴더를 제안하는가. 값이 없거나 읽지 못하면 켜짐. 제안할 때마다 새로 읽는다. */
export async function isGuideFolderSuggestEnabled(): Promise<boolean> {
  const prefs = await loadPreferences();
  return prefs?.guideFolderSuggestEnabled ?? true;
}

// ─── 테마 설정 ───────────────────────────────

export async function loadTheme(): Promise<ThemeConfig | null> {
  try {
    const data = await window.electronAPI.readSettings(THEME_FILE);
    if (data && typeof data === 'object' && 'themeId' in (data as Record<string, unknown>)) {
      return data as ThemeConfig;
    }
  } catch (err) {
    console.error('[설정] 테마 로드 실패:', err);
  }
  return null;
}

export async function saveTheme(config: ThemeConfig): Promise<void> {
  try {
    await window.electronAPI.writeSettings(THEME_FILE, config);
  } catch (err) {
    console.error('[설정] 테마 저장 실패:', err);
  }
}
