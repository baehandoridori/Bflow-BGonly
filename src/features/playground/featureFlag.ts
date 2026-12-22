import type { ViewMode } from '@/stores/useAppStore';
import { officeTrialUserIds } from '../office/officeGrant.ts';

const PLAYGROUND_HANSOL_USER_ID = 'fcc4b438-2696-4e88-a03f-d6f34e73e08f';
const PLAYGROUND_PREVIEW_HANSOL_USER_ID = '1';
const PLAYGROUND_HANSOL_USER_NAME = '배한솔';

export type PlaygroundIdentity = {
  id?: unknown;
  name?: unknown;
} | null | undefined;

export function isExplicitPlaygroundPreviewMode(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  return document.documentElement.dataset.devElectronApi === 'installed'
    && new URLSearchParams(window.location.search).get('preview') === '1';
}

export function canAccessPlayground(
  user: PlaygroundIdentity,
  previewMode = isExplicitPlaygroundPreviewMode(),
): boolean {
  if (typeof user?.id !== 'string' || typeof user.name !== 'string') return false;
  if (user.name.normalize('NFC') !== PLAYGROUND_HANSOL_USER_NAME) return false;
  return user.id === PLAYGROUND_HANSOL_USER_ID
    || (previewMode && user.id === PLAYGROUND_PREVIEW_HANSOL_USER_ID);
}

/**
 * 배경 라이브러리는 v1.142.0부터 팀 전체에 열려 있다: 로그인한 사람이면 누구나 메뉴와 화면을 본다. 고칠 수 있는 사람은
 * 서버가 정한다(관리자와, 관리자가 설정에서 지정한 배경 편집자 — 나머지는 보기와 에피소드별 배경만).
 * 메뉴 노출과 화면 진입이 모두 이 함수를 거치므로, 공개 범위를 바꿀 때는 여기만 바꾼다.
 */
export function canAccessBackgroundLibrary(
  user: PlaygroundIdentity,
  _previewMode = isExplicitPlaygroundPreviewMode(),
): boolean {
  return typeof user?.id === 'string' && user.id.length > 0 && typeof user.name === 'string';
}

/**
 * BAE경 (AI 배경 작업실, 계획 14의 7장). 옮기는 동안은 배플레이그라운드처럼 시험 계정(배한솔)에게만 메뉴와 화면을 연다.
 * 실제로 쓸 수 있는지는 서버가 정한다(관리자 · 'BAE경 사용자' · '모두에게 열기' — bae_gyeong_can_use). 이 장치는 화면 노출용이다.
 * 메뉴 노출과 화면 진입이 모두 이 함수를 거치므로, 공개 범위를 넓힐 때(시험 인원 → 팀)는 여기만 바꾼다.
 */
export function canAccessBaeGyeong(
  user: PlaygroundIdentity,
  previewMode = isExplicitPlaygroundPreviewMode(),
): boolean {
  return canAccessPlayground(user, previewMode);
}

/**
 * 사무실 대시보드(2.5D 도트 사무실). 만드는 동안(1~3단계)은 한솔 계정과 시험 계정에게만 메뉴와 화면을 연다.
 * 시험 계정은 서버의 명단이 정한다: 로그인한 계정이 들어올 수 있다는 답이 왔을 때만 그 계정 하나가 목록에 든다
 * (features/office/officeGrant.ts — 답이 없거나 실패하면 빈 목록, 그때는 한솔 계정만 본다). 한솔 계정은 서버에 묻지 않고 늘 열린다.
 * 메뉴 노출과 화면 진입이 모두 이 함수를 거치므로, 공개 범위를 넓힐 때(시험 인원 → 팀)는 여기만 바꾼다.
 * 기존 '대시보드' 메뉴와 화면은 이 장치와 무관하다 — 공개 전에는 다른 팀원의 화면이 바뀌지 않는다.
 */
export function canAccessOffice(
  user: PlaygroundIdentity,
  previewMode = isExplicitPlaygroundPreviewMode(),
  trialUserIds: readonly string[] = officeTrialUserIds(),
): boolean {
  if (canAccessPlayground(user, previewMode)) return true;
  return typeof user?.id === 'string' && user.id.length > 0 && typeof user.name === 'string' && trialUserIds.includes(user.id);
}

/**
 * 미친놈들 아케이드(사무실 게임방의 시험판 — docs/superpowers/specs/2026-12-22-crazy-arcade-design.md). 미리보기(?preview=1)에서만 게임방에
 * 칸이 보인다: 서버 없이 이 PC 안에서만 도는 판이라 배포한 앱에서는 아무에게도(한솔에게도) 보이지 않는다. 공개할 때는 여기만 바꾼다.
 */
export function canPlayCrazyArcade(previewMode = isExplicitPlaygroundPreviewMode()): boolean {
  return previewMode;
}

/**
 * 사무실 꾸미기(가구 놓기, 방 색 바꾸기). 3단계에 관리자와 '꾸미기 담당' 명단으로 넓히기 전까지는 한솔 계정만 참이다.
 * 2단계의 시험 계정은 사무실에 들어오지만 꾸미지는 못한다. 꾸미기를 여는 조건은 이 함수 하나로 모은다.
 */
export function canEditOffice(
  user: PlaygroundIdentity,
  previewMode = isExplicitPlaygroundPreviewMode(),
): boolean {
  return canAccessPlayground(user, previewMode);
}

/**
 * 밤 사무실 실험실(시험 구현 — 실시간 조명 · 숨바꼭질 · 방구 점화 · 고양이 · 종이비행기 · 녹화). 한솔 계정에게만 메뉴와 화면을 연다.
 * 이 PC 의 사무실 배치와 내 캐릭터를 읽기만 하고, 서버에 아무것도 보내지 않는다.
 */
export function canAccessOfficeLab(
  user: PlaygroundIdentity,
  previewMode = isExplicitPlaygroundPreviewMode(),
): boolean {
  return canAccessPlayground(user, previewMode);
}

const KNOWN_VIEWS = new Set<ViewMode>([
  'dashboard', 'episode', 'scenes', 'assignee', 'team', 'calendar', 'schedule', 'vacation',
  'compositing', 'compositing-revisions', 'retake-hub', 'character-board', 'background-library', 'bae-gyeong', 'office', 'office-lab', 'playground', 'settings',
]);

export function resolveAllowedView(
  value: unknown,
  user: PlaygroundIdentity,
  previewMode = isExplicitPlaygroundPreviewMode(),
): ViewMode {
  if (typeof value !== 'string' || !KNOWN_VIEWS.has(value as ViewMode)) return 'dashboard';
  if (value === 'playground' && !canAccessPlayground(user, previewMode)) return 'dashboard';
  if (value === 'background-library' && !canAccessBackgroundLibrary(user, previewMode)) return 'dashboard';
  if (value === 'bae-gyeong' && !canAccessBaeGyeong(user, previewMode)) return 'dashboard';
  if (value === 'office' && !canAccessOffice(user, previewMode)) return 'dashboard';
  if (value === 'office-lab' && !canAccessOfficeLab(user, previewMode)) return 'dashboard';
  return value as ViewMode;
}
