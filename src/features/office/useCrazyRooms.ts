/**
 * 사무실에 열려 있는 '미친놈들 아케이드' 방들을 듣는다(게임방 로비의 목록 · 사람들 머리 위의 표시). 사무실의 무대가 서 있는 동안만이고, 방장들이 사무실
 * 통로로 알리는 것을 모을 뿐이다(crazy/online/crazyRooms.ts). 통로에 이미 붙어 있던 뒤에 듣기 시작했으면 한 번 묻는다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { CrazyRooms } from './crazy/online/crazyRooms';
import type { CrazyAd } from './crazy/online/crazyRooms';

const NONE: readonly CrazyAd[] = [];

/** ask 는 열린 방이 있는지 묻는다(로비를 열 때). 대답은 list 로 온다. */
export function useCrazyRooms(on: boolean): { list: readonly CrazyAd[]; ask(): void } {
  const [list, setList] = useState(NONE), rooms = useRef<CrazyRooms | null>(null);
  useEffect(() => {
    const api = window.electronAPI;
    // 이 게임의 통로가 없는 실행이면 방도 없다.
    if (!on || !api?.crazyLiveOpen || !api.onOfficeLive) return undefined;
    const made = rooms.current = new CrazyRooms((deed) => api.officeLiveDeed?.(deed), () => setList(made.list));
    const off = api.onOfficeLive((event) => made.hear(event));
    void api.officeLiveMeter?.().then((meter) => { if (rooms.current === made && meter?.on && meter.here.length > 0) { made.meet(meter.here); made.ask(performance.now()); } }, () => undefined);
    return () => { off(); rooms.current = null; setList(NONE); };
  }, [on]);
  return { list, ask: useCallback(() => rooms.current?.ask(performance.now()), []) };
}
