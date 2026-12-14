/**
 * 책상 위 물건 들기 · 던지기를 화면의 값에 맞춘다 — 맞추기의 목록(state.loose)을 무대에 주고, 내가 놓은 자리를 서버에 적는다.
 * 셈은 domain/officeThings.ts, 무대의 일은 render/OfficeStage.ts 의 '책상 위 물건' 묶음이 한다. OfficeView 가 한 번 부른다.
 *
 * stageOptions 와 attach 는 늘 같은 참조라야 한다(달라지면 무대를 다시 세운다 — 본은 useOfficeLive.tsx).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { OfficeAccess } from '@/shared/officeTogether';
import type { OfficeSceneSync, OfficeSceneSyncState } from './domain/officeSceneSync';
import type { OfficeDeskThing } from './domain/officeSpot';
import type { OfficeStage, OfficeStageOptions } from './render/OfficeStage';

export interface OfficeThingsHook {
  /** 늘 같은 참조. */
  stageOptions: Pick<OfficeStageOptions, 'onLoose' | 'onThings'>;
  /** 늘 같은 참조. 무대를 세운 바로 뒤와 치우기 바로 앞에 부른다. */
  attach(stage: OfficeStage | null): void;
  /** 들고 던질 수 있다(서버에 자리가 있고, 저장해도 되는 앱이다). */
  on: boolean;
  /** 그 사람 책상의 물건들(나가 있는 것도 든다). */
  onDesk(person: string): readonly OfficeDeskThing[];
  /** 열린 창을 닫고 그 물건을 집는다. 주인 칸을 비운 이름('|종류|x|z')은 내 것이다(내 책상 패널). */
  grab(id: string): void;
  /** 밖에 나가 있는 내 물건을 제자리로 부른다. */
  callBack(id: string): void;
}

export interface OfficeThingsInput {
  access: OfficeAccess | null;
  sync: OfficeSceneSync | null;
  /** 맞추기의 지금 상태. 아직 없으면 null. */
  state: OfficeSceneSyncState | null;
  /** 열려 있는 창이나 패널을 닫고 포커스를 무대로. */
  close(): void;
  /** 아래 안내 줄의 한 줄 알림. */
  say(text: string): void;
}

const DAY_MS = 86_400_000, KOREA_MS = 9 * 3_600_000;
const UNSAVED = '저장하지 못했어요. 다시 들어오면 제자리에 있을 수 있어요.';

export function useOfficeThings(input: OfficeThingsInput): OfficeThingsHook {
  const now = useRef(input), stage = useRef<OfficeStage | null>(null);
  now.current = input;
  // 나가 있는 것이나 내가 든 것이 달라졌다: 열려 있는 창과 내 책상 패널이 다시 읽는다(onDesk).
  const [rev, setRev] = useState(0);
  const loose = input.state?.loose ?? null, may = input.access?.canSave === true, on = loose !== null && may;
  const parts = useRef<Omit<OfficeThingsHook, 'on'> | null>(null);
  parts.current ??= {
    stageOptions: {
      onLoose: (of, at) => {
        const { sync, say } = now.current;
        void sync?.setLoose(of, at).then((failed) => { if (failed) say(UNSAVED); });
      },
      onThings: () => setRev((before) => before + 1),
    },
    attach: (next) => {
      const { state, access } = now.current;
      stage.current = next;
      next?.setLoose(state?.loose ?? null, access?.canSave === true);
    },
    onDesk: (person) => stage.current?.thingsOn(person) ?? [],
    grab: (id) => { now.current.close(); stage.current?.grabThing(id); },
    callBack: (id) => stage.current?.callThing(id),
  };
  // 목록은 서버의 답을 읽은 때에만 준다(내용이 그대로여도). 내가 하나를 적은 뒤의 목록은 남이 그사이 옮긴 것을 모르므로, 그것을 주면 남의 물건이
  // 사라지거나 옛 자리로 간다. may 와 기능의 유무가 달라진 것은 바로 알린다.
  const reads = input.state?.reads ?? 0, there = loose !== null;
  useEffect(() => { stage.current?.setLoose(now.current.state?.loose ?? null, may); }, [reads, there, may]);
  // 다음 날(한국)이면 바닥의 물건은 모두 제자리다. 바닥에 있는 동안에만 다음 자정까지 한 번짜리 시계를 둔다.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => { timer = stage.current?.checkThingDay() ? setTimeout(look, DAY_MS - (Date.now() + KOREA_MS) % DAY_MS + 200) : undefined; };
    look();
    return () => clearTimeout(timer);
  }, [rev, loose]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- rev: 내용(onDesk 의 답)이 달라지면 새 값이다
  return useMemo(() => ({ ...parts.current!, on }), [on, rev]);
}
