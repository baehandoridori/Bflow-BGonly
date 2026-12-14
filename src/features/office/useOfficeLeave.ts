/** 사무실의 휴가 표시 — 오늘 휴가인 사람을 읽어 무대에 줄 모음으로 만든다. OfficeView 가 한 번 부르고, 무대에는 OfficeStage.setLeave 로 간다. */

const NOBODY: ReadonlyMap<string, string> = new Map();

/** 오늘 휴가인 사람(계정 → 팻말의 글). 달라진 것이 없으면 같은 객체다. on 이 거짓이면 읽지 않는다. */
export function useOfficeLeave(_input: { on: boolean; users: readonly { id: string; name: string }[] }): ReadonlyMap<string, string> {
  return NOBODY;   // 조각 ①
}
