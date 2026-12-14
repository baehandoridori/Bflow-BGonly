/**
 * 옆 패널의 크기('크게 보기'와 그때의 폭)를 이 PC 의 설정에서 읽고 적는다(4차 4-3). 방의 것이 아니라 보는 사람의 것이라 배치 파일이
 * 아니라 개인 설정(preferences.json 의 officePanelSize)에 둔다 — 시점(officeViewPrefs.ts) · 자리 이름(officeSeatPrefs.ts)과 같은 길이다.
 *
 * officePanelSize 는 **없어도 되는 칸이다**: 패널 이름마다 한 칸이고(지금은 꾸미기 `deco` 하나), 한 번도 크기를 바꾸지 않은 사람의
 * 설정에는 적지 않는다. 처음 크기로 돌아가면 그 칸을 다시 지운다 — 바꾼 적이 없는 설정과 한 글자도 다르지 않다.
 * 값이 없거나 모양이 틀리면 보통 크기로 읽는다(domain/officePanelSize.ts 의 parseOfficePanelSize).
 * 이 칸을 모르는 옛 버전은 읽지 않을 뿐이다(패널이 보통 크기로 보인다).
 *
 * 설정 파일은 통째로 쓰므로, 적을 때는 지금 적힌 것을 읽어 이 칸만 바꿔 쓴다 — 다른 설정을 지우지 않는다.
 */
import { OFFICE_DECO_PANEL, parseOfficePanelSize } from './domain/officePanelSize.ts';
import type { OfficePanelSize, OfficePanelSpec } from './domain/officePanelSize.ts';
import type { OfficePrefsBridge } from './officeViewPrefs.ts';

/** 크기를 기억하는 패널의 이름(설정의 칸 이름). 다른 옆 패널에 붙일 때 여기에 더한다. */
export type OfficePanelName = 'deco';

const SPECS: Readonly<Record<OfficePanelName, OfficePanelSpec>> = { deco: OFFICE_DECO_PANEL };

const record = (value: unknown): Record<string, unknown> | null => (
  typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null
);

/** 읽어 온 설정에서 그 패널의 크기를 고른다. 없거나 모양이 틀렸으면 보통 크기. */
export function officePanelSizeFromPrefs(prefs: { officePanelSize?: unknown } | null | undefined, panel: OfficePanelName = 'deco'): OfficePanelSize {
  return parseOfficePanelSize(record(prefs?.officePanelSize)?.[panel], SPECS[panel]);
}

/** 지금 쓰고 있는 것(없으면 끝난 약속). writeOfficePanelSize 는 던지지 않으므로 줄이 막히지 않는다. */
let saving: Promise<unknown> = Promise.resolve();

/**
 * 그 패널의 크기를 적는다. 썼으면(또는 적을 것이 없었으면) true. 다른 설정과 다른 패널의 칸은 그대로 둔다.
 * 처음 크기(보통, 크게 볼 때의 폭도 처음 값)면 그 칸을 지운다. 지울 칸이 처음부터 없었으면 파일을 쓰지 않는다.
 * existed: 사무실에 들어올 때 설정 파일이 읽혔는가. 읽혔던 파일이 이번에 읽히지 않으면(잠깐의 읽기 실패) 적지 않고 false 를 돌려준다 —
 * 이 값만 든 설정으로 덮어쓰면 다른 개인 설정이 모두 사라진다. 읽기 · 쓰기가 던져도 false 다.
 *
 * 잇달아 부르면 차례로 한다: 앞의 것을 다 쓴 뒤에 읽고 쓴다. 단추를 빠르게 두 번 누르면 뒤의 것이 아직 안 쓰인 설정을 읽어
 * '적을 것이 없다'고 넘어가고, 앞의 것(크게)이 나중에 적힌다 — 보통으로 두고 껐는데 다음에 크게 열린다.
 */
export function saveOfficePanelSize<P extends object>(
  bridge: OfficePrefsBridge<P>, panel: OfficePanelName, size: OfficePanelSize, existed = false,
): Promise<boolean> {
  const turn = saving.then(() => writeOfficePanelSize(bridge, panel, size, existed));
  saving = turn;
  return turn;
}

async function writeOfficePanelSize<P extends object>(
  bridge: OfficePrefsBridge<P>, panel: OfficePanelName, size: OfficePanelSize, existed: boolean,
): Promise<boolean> {
  try {
    const existing = await bridge.load();
    if (!existing && existed) return false;
    const spec = SPECS[panel], clean = parseOfficePanelSize(size, spec);
    const before = record((existing as { officePanelSize?: unknown } | null)?.officePanelSize);
    const panels: Record<string, unknown> = { ...(before ?? {}) };
    const plain = !clean.wide && clean.width === spec.wideDefault;
    if (plain) delete panels[panel]; else panels[panel] = { wide: clean.wide, width: clean.width };
    // 처음 크기이고 지울 칸도 없었다: 적을 것이 없다(설정 파일이 없던 PC 에 빈 파일을 만들지 않는다).
    if (plain && !(before && panel in before)) return true;
    const next: Record<string, unknown> = { ...(existing ?? {}) };
    if (Object.keys(panels).length > 0) next.officePanelSize = panels; else delete next.officePanelSize;
    return await bridge.save(next as P);
  } catch {
    return false;
  }
}
