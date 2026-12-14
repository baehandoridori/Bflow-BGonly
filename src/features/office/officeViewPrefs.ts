/**
 * 시점(기울기와 원근, 보는 방향, 거리)을 이 PC 의 설정에서 읽고 적는다. 방의 것이 아니라 보는 사람의 것이라 배치 파일(office-layout)이 아니라
 * 개인 설정(preferences.json 의 officeView)에 둔다 — 미리보기에서도 같은 길이다(설정을 읽고 쓰는 다리가 같다).
 *
 * 설정을 읽고 쓰는 함수는 밖에서 받는다(화면은 services/settingsService 의 loadPreferences · savePreferences 를 넘긴다).
 * 설정 파일은 통째로 쓰므로, 적을 때는 지금 적힌 것을 읽어 시점만 바꿔 쓴다 — 다른 설정을 지우지 않는다.
 *
 * 보는 방향(officeView.turn)은 **없어도 되는 칸이다**: 1 · 2 · 3(오른쪽으로 90도씩 돌린 횟수)만 적고, 돌리지 않은 방향(0)은 적지
 * 않는다 — 돌린 적이 없는 사람의 설정은 예전과 한 글자도 다르지 않다. 틀린 값은 그 칸만 버린다(기울기 · 원근은 그대로 읽는다).
 * 이 칸을 모르는 옛 버전(v1.155.0)은 기울기 · 원근만 읽고, 시점을 저장할 때 이 칸 없이 적는다: 방향만 처음으로 돌아간다.
 * 거리(officeView.near)도 같은 규칙이다: 기본 거리(0)는 적지 않고, 틀린 값은 그 칸만 버린다. 이 칸을 모르는 v1.157.0 까지는 기본 거리로 본다.
 */
import { parseOfficeNear, parseOfficeViewAngle } from './domain/officeCamera.ts';
import type { OfficeViewAngle } from './domain/officeCamera.ts';
import { parseOfficeTurn } from './domain/officeTurn.ts';
import type { OfficeTurn } from './domain/officeTurn.ts';
import { writeOfficePrefs } from './officePrefsWrite.ts';

export interface OfficePrefsBridge<P extends object> {
  load(): Promise<P | null>;
  save(prefs: P): Promise<boolean>;
}

/** 읽어 온 설정에서 시점을 고른다. 없거나 모양이 틀렸으면 기본 시점, 범위 밖의 수는 끝값. */
export function officeViewFromPrefs(prefs: { officeView?: unknown } | null | undefined): OfficeViewAngle {
  return parseOfficeViewAngle(prefs?.officeView);
}

/** 읽어 온 설정에서 보는 방향을 고른다. 없거나 1 · 2 · 3 이 아니면 돌리지 않은 방향(0). */
export function officeTurnFromPrefs(prefs: { officeView?: unknown } | null | undefined): OfficeTurn {
  const view = prefs?.officeView;
  if (typeof view !== 'object' || view === null || Array.isArray(view)) return 0;
  return parseOfficeTurn((view as { turn?: unknown }).turn);
}

/** 읽어 온 설정에서 거리를 고른다. 없거나 한도 안의 정수가 아니면 기본 거리(0). */
export function officeNearFromPrefs(prefs: { officeView?: unknown } | null | undefined): number {
  const view = prefs?.officeView;
  if (typeof view !== 'object' || view === null || Array.isArray(view)) return 0;
  return parseOfficeNear((view as { near?: unknown }).near);
}

/**
 * 시점을 적는다. 썼으면 true. 다른 설정은 그대로 둔다. angle.turn 은 보는 방향, angle.near 는 거리 — 없거나 0 이면 그 칸을 적지 않는다.
 * existed: 사무실에 들어올 때 설정 파일이 읽혔는가. 읽혔던 파일이 이번에 읽히지 않으면(잠깐의 읽기 실패) 적지 않고 false 를
 * 돌려준다 — 시점은 막대를 움직일 때마다 적는 값이라, 그때 시점만 든 설정으로 덮어쓰면 다른 개인 설정이 모두 사라진다.
 * 파일이 처음부터 없던 PC 에서는 시점만 든 설정을 새로 쓴다. 읽기 · 쓰기가 던져도 false 다. 다른 저장과 겹치면 차례로 한다(officePrefsWrite.ts).
 */
export function saveOfficeView<P extends object>(bridge: OfficePrefsBridge<P>, angle: OfficeViewAngle & { turn?: OfficeTurn; near?: number }, existed = false): Promise<boolean> {
  return writeOfficePrefs(bridge, existed, (existing) => {
    const view: { tilt: number; fov: number; turn?: OfficeTurn; near?: number } = { tilt: angle.tilt, fov: angle.fov };
    const turn = parseOfficeTurn(angle.turn), near = parseOfficeNear(angle.near);
    if (turn !== 0) view.turn = turn;
    if (near !== 0) view.near = near;
    return { ...(existing ?? {}), officeView: view } as P;
  });
}
