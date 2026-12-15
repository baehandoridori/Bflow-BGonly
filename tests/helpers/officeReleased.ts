/**
 * 이미 배포된 버전의 읽기 규칙. 그때의 src/shared 파일을 그대로 떠 둔 것이다(tests/fixtures/office/released — 고치지 않는다).
 *
 * 왜 두는가: 옛 버전은 모양이 어긋난 저장 파일을 `.broken-…` 으로 옮기고 처음 배치로 시작한다(electron/officeLayoutStore.ts).
 * 새 버전이 저장한 파일을 옛 버전의 앱(되돌린 설치본, 옛 가지의 개발용 실행)이 만나도 그렇게 되면 안 된다.
 * 옛 버전은 모르는 칸을 버릴 뿐이므로 새 정보는 '없어도 되는 새 칸'에만 담는다:
 *   - 벽붙이의 종류(OFFICE_WALL_ITEM_KINDS)에 새 이름을 더하지 않는다 — 옛 버전이 배치 전체를 거절한다.
 *   - 이미 있는 칸의 값 범위를 넓히지 않는다(높이 0~3, 색은 소문자 #rrggbb, id · 방 이름 48자, 그림 id 의 모양 …).
 *   - 가구의 kind 는 아무 id 나 된다(옛 버전은 모르는 가구를 건너뛸 뿐 파일에는 남긴다).
 *   - 직접 그린 그림 목록(arts)에 새 모양의 id 를 넣지 않는다 — 옛 버전이 그림 파일 전체를 거절한다.
 * 저장 형식을 건드리는 PR 은 새 모양으로 저장한 값을 아래 두 함수에 넣는 테스트를 둔다(tests/officeReleasedRead.test.ts).
 * 새 버전을 배포하면 그 버전의 파일을 한 벌 더 떠서 아래 목록에 더한다.
 * v1.158.0 · v1.159.0 · v1.160.0 의 읽기 코드는 v1157 과 같다(두 파일 모두 글자 하나 다르지 않다 — 새로 뜨지 않는다).
 * v1.161.0 은 그림 파일만 달라져 officeArt 만 떴다(배치 파일은 v1157 과 글자 하나 다르지 않다).
 * v1.162.0 도 그림 파일만 달라져(모니터 낙서를 적고 푸는 함수가 더해졌다) officeArt 만 떴다.
 * v1.163.0 도 그림 파일만 달라져(모니터 낙서의 또렷한 판을 적고 푸는 함수가 더해졌다) officeArt 만 떴다.
 * v1.164.0 도 그림 파일만 달라져(세운 그림의 옆면 · 뒷면 칸 side · back 을 읽고, 서버에 보낼 모양을 만드는 함수가 더해졌다) officeArt 만 떴다.
 */
import assert from 'node:assert/strict';
import { parseOfficeSavedLayout as layout1154 } from '../fixtures/office/released/officeLayout.v1154.ts';
import { parseOfficeSavedLayout as layout1155 } from '../fixtures/office/released/officeLayout.v1155.ts';
import { parseOfficeSavedLayout as layout1156 } from '../fixtures/office/released/officeLayout.v1156.ts';
import { parseOfficeSavedLayout as layout1157 } from '../fixtures/office/released/officeLayout.v1157.ts';
import { parseOfficeSavedArt as art1155 } from '../fixtures/office/released/officeArt.v1155.ts';
import { parseOfficeSavedArt as art1157 } from '../fixtures/office/released/officeArt.v1157.ts';
import { parseOfficeSavedArt as art1161 } from '../fixtures/office/released/officeArt.v1161.ts';
import { parseOfficeSavedArt as art1162 } from '../fixtures/office/released/officeArt.v1162.ts';
import { parseOfficeSavedArt as art1163 } from '../fixtures/office/released/officeArt.v1163.ts';
import { parseOfficeSavedArt as art1164 } from '../fixtures/office/released/officeArt.v1164.ts';

/**
 * 배치 파일(office-layout.<계정>.json)을 읽는 배포된 버전들. 1.156.0(사무실 3차)부터 벽 재질 · 문짝 · 창 모양 · 블라인드 ·
 * 가구의 모양 옵션 · 자리 이름표를 안다 — 그 앞의 두 버전은 그 칸들을 버리고 읽는다.
 * 1.157.0(3차 둘째 묶음)부터는 방의 종류(`kind: 'terrace'`) · 바깥 바닥 무늬(`deck` · `paver`) · 내 책상(`myDesk`)도 안다 —
 * 그 앞의 세 버전은 그 칸들을 버리고 읽는다(아래의 officeReleasedBefore1157).
 */
export const OFFICE_RELEASED_LAYOUT: ReadonlyArray<{ version: string; parse: (value: unknown) => unknown }> = [
  { version: '1.154.0', parse: layout1154 },
  { version: '1.155.0', parse: layout1155 },
  { version: '1.156.0', parse: layout1156 },
  { version: '1.157.0', parse: layout1157 },
];

/**
 * 그림 파일(office-art.<계정>.json)을 읽는 배포된 버전들. 1.154.0 · 1.155.0 · 1.156.0 은 이 파일이 글자 하나 다르지 않다.
 * 1.157.0 부터는 책상 위에 올리는 직접 그린 소품(`deskArts`)을 안다 — 그 앞의 버전들은 그 칸을 버리고 읽는다.
 * 1.161.0 부터는 그 소품의 또렷한 그림(`fine`)을 안다 — 그 앞의 버전들은 그것만 버리고 16점 그림을 읽는다.
 * 1.162.0 · 1.163.0 은 그림 파일을 읽는 규칙이 1.161.0 과 같다(낙서는 이 파일에 적지 않는다).
 * 1.164.0 부터는 세운 그림의 옆면 · 뒷면(`side` · `back`)을 안다 — 그 앞의 버전들은 그 칸만 버리고 앞면을 읽는다.
 */
export const OFFICE_RELEASED_ART: ReadonlyArray<{ version: string; parse: (value: unknown) => unknown }> = [
  { version: '1.154.0 · 1.155.0 · 1.156.0', parse: art1155 },
  { version: '1.157.0', parse: art1157 },
  { version: '1.161.0', parse: art1161 },
  { version: '1.162.0', parse: art1162 },
  { version: '1.163.0', parse: art1163 },
  { version: '1.164.0', parse: art1164 },
];

const BEFORE_1157 = ['1.154.0', '1.155.0', '1.156.0'];
/**
 * 그 버전이 1.157.0 의 새 칸 — 배치 파일의 방의 종류 · 바깥 바닥 무늬 · 내 책상, 그림 파일의 deskArts — 을 모르는지.
 * 위 두 목록의 version 글자를 그대로 넣는다(그림 파일의 '1.154.0 · 1.155.0 · 1.156.0' 도 된다).
 */
export const officeReleasedBefore1157 = (version: string): boolean => BEFORE_1157.some((old) => version.includes(old));

/** 파일에 적혔다가 다시 읽힌 값(undefined 인 칸은 사라진다). */
const throughFile = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

function assertRead(readers: ReadonlyArray<{ version: string; parse: (value: unknown) => unknown }>, saved: unknown, what: string, label: string): unknown[] {
  return readers.map(({ version, parse }) => {
    const read = parse(throughFile(saved));
    assert.notEqual(read, null, `v${version} 이 이 ${what}을 읽지 못한다(그 버전은 파일을 .broken 으로 옮긴다)${label ? ` — ${label}` : ''}`);
    return read;
  });
}

/** 새 버전이 저장한 배치 파일을 배포된 버전이 모두 읽는지. 읽은 값을(버전 순서대로) 돌려준다 — 남아야 할 것을 더 견줄 때 쓴다. */
export function assertReleasedReadLayout(saved: unknown, label = ''): unknown[] {
  return assertRead(OFFICE_RELEASED_LAYOUT, saved, '배치 파일', label);
}

/**
 * 위와 같되 버전마다 읽은 값에 '그 버전이 사무실 3차(1.156.0)의 새 칸을 모르는지'(old)를 붙여 돌려준다 — 1.154.0 · 1.155.0 은
 * 그 칸들(wallSkins · leaf · form · blind · look · seat)을 버리고, 1.156.0 부터는 그대로 둔다.
 * before1157 은 '1.157.0 의 새 칸(방의 종류 · deck · paver · myDesk)을 모르는지'다 — 1.154.0 · 1.155.0 · 1.156.0 이 그렇다.
 */
export function assertReleasedReadLayoutByVersion(saved: unknown, label = ''): Array<{ version: string; read: any; old: boolean; before1157: boolean }> {
  const reads = assertReleasedReadLayout(saved, label);
  return OFFICE_RELEASED_LAYOUT.map(({ version }, index) => ({
    version, read: reads[index], old: version === '1.154.0' || version === '1.155.0', before1157: officeReleasedBefore1157(version),
  }));
}

/** 새 버전이 저장한 그림 파일을 배포된 버전이 모두 읽는지. */
export function assertReleasedReadArt(saved: unknown, label = ''): unknown[] {
  return assertRead(OFFICE_RELEASED_ART, saved, '그림 파일', label);
}

/** 위와 같되 버전마다 읽은 값에 '그 버전이 1.157.0 의 새 칸(deskArts)을 모르는지'(before1157)를 붙여 돌려준다. */
export function assertReleasedReadArtByVersion(saved: unknown, label = ''): Array<{ version: string; read: any; before1157: boolean }> {
  const reads = assertReleasedReadArt(saved, label);
  return OFFICE_RELEASED_ART.map(({ version }, index) => ({ version, read: reads[index], before1157: officeReleasedBefore1157(version) }));
}
