/**
 * 시점(기울기와 원근)을 이 PC 의 설정에서 읽고 적는다. 방의 것이 아니라 보는 사람의 것이라 배치 파일(office-layout)이 아니라
 * 개인 설정(preferences.json 의 officeView)에 둔다 — 미리보기에서도 같은 길이다(설정을 읽고 쓰는 다리가 같다).
 *
 * 설정을 읽고 쓰는 함수는 밖에서 받는다(화면은 services/settingsService 의 loadPreferences · savePreferences 를 넘긴다).
 * 설정 파일은 통째로 쓰므로, 적을 때는 지금 적힌 것을 읽어 시점만 바꿔 쓴다 — 다른 설정을 지우지 않는다.
 */
import { parseOfficeViewAngle } from './domain/officeCamera.ts';
import type { OfficeViewAngle } from './domain/officeCamera.ts';

export interface OfficePrefsBridge<P extends object> {
  load(): Promise<P | null>;
  save(prefs: P): Promise<boolean>;
}

/** 읽어 온 설정에서 시점을 고른다. 없거나 모양이 틀렸으면 기본 시점, 범위 밖의 수는 끝값. */
export function officeViewFromPrefs(prefs: { officeView?: unknown } | null | undefined): OfficeViewAngle {
  return parseOfficeViewAngle(prefs?.officeView);
}

/** 시점을 적는다. 썼으면 true. 다른 설정은 그대로 둔다(읽지 못했으면 시점만 든 설정을 쓴다 — 다른 개인 설정을 적는 길과 같다). */
export async function saveOfficeView<P extends object>(bridge: OfficePrefsBridge<P>, angle: OfficeViewAngle): Promise<boolean> {
  const existing = await bridge.load();
  return bridge.save({ ...(existing ?? {}), officeView: { tilt: angle.tilt, fov: angle.fov } } as P);
}
