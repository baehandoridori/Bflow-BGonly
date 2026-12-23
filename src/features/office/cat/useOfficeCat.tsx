/**
 * 사무실의 고양이를 화면에 잇는다 — 무대에 줄 것(cat/catHome.ts), 머리 위의 이름표와 말풍선, 고양이 수첩. OfficeView 가 한 번 부른다.
 * 고양이의 셈은 cat/catBrain.ts, 무대의 일은 cat/render/OfficeCat.ts 가 한다.
 *
 * stageOptions 와 attach 는 계정이 같은 동안 늘 같은 참조라야 한다(달라지면 무대를 다시 세운다 — 본은 useOfficeLive.tsx).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { OFFICE_CAT_NAME, OFFICE_CAT_STAGES } from '@/shared/officeCat';
import type { OfficeCatTune } from '@/shared/officeCat';
import type { OfficeArt } from '../domain/officeSprite';
import type { OfficeStage, OfficeStageOptions } from '../render/OfficeStage';
import { CatHome } from './catHome';
import type { CatHomeBridge } from './catHome';
import { CatBook } from './ui/CatBook';
import { CatTag } from './ui/CatTag';
import { paintCatFace, paintCatGift, paintCatMood } from './ui/catPaint';

export interface OfficeCatOptions {
  /** 계정 id. */
  me: string;
  /** 조절판을 보일 사람(주인). */
  owner: boolean;
  /** 창이 보이는가. */
  shown: boolean;
  /** 수첩이 열려 있는가. */
  open: boolean;
  onOpen(): void;
  onClose(): void;
  /** 지금 이름. 팀원 목록에 없으면 빈 글. */
  nameOf(id: string): string;
  /** 그 사람이 그린 캐릭터. 안 그렸으면 null. */
  artOf(id: string): OfficeArt | null;
  /** 아래 안내 줄의 한 줄 알림. */
  say(text: string): void;
}

export interface OfficeCatHook {
  /** 계정이 같으면 늘 같은 참조. */
  stageOptions: Pick<OfficeStageOptions, 'cat'>;
  /** 계정이 같으면 늘 같은 참조. 무대를 세운 바로 뒤와 치우기 바로 앞에 부른다. */
  attach(stage: OfficeStage | null): void;
  /** 통로가 이어졌다. */
  joined(): void;
  /** .office-main 안, 무대 바로 위: 이름표와 말풍선. */
  marks: ReactNode;
  /** 수첩. 열려 있을 때만. */
  panel: ReactNode;
}

/** 옛 실행 파일에는 다리가 없다: 고양이는 기억 없이 산다. */
function bridgeFor(me: string): CatHomeBridge | null {
  const { officeCatRead, officeCatAdd, officeCatMess, officeCatTune } = window.electronAPI ?? {};
  return officeCatRead && officeCatAdd && officeCatMess && officeCatTune ? {
    read: () => officeCatRead(me), add: (done) => officeCatAdd(done, me), mess: (rows, index, count) => officeCatMess(rows, index, count, me), tune: (tune) => officeCatTune(tune, me),
  } : null;
}

export function useOfficeCat(options: OfficeCatOptions): OfficeCatHook {
  const { me, shown, open } = options, now = useRef(options), stage = useRef<OfficeStage | null>(null);
  now.current = options;
  const { home, ...parts } = useMemo(() => {
    const home = new CatHome(me, bridgeFor(me), window.localStorage);
    return {
      home, stageOptions: { cat: home }, joined: () => home.catchUp(),
      attach: (next: OfficeStage | null) => { stage.current = next; home.attach(next); },
    };
  }, [me]);
  // 모아 둔 것(쓰다듬은 수 · 받은 선물)을 바로 보내는 때: 창이 가려졌을 때, 사무실을 떠나거나 계정이 바뀔 때, 앱을 끌 때.
  useEffect(() => { if (!shown) void home.flush(); }, [home, shown]);
  useEffect(() => {
    const off = window.electronAPI?.onBeforeQuitFlush?.(() => home.flush());
    // 점검용 손잡이(개발 실행에서만): 고양이의 시계를 옮겨 하루의 다른 때를 본다.
    if (import.meta.env.DEV) Object.assign(window, { __officeCat: home });
    return () => { off?.(); void home.flush(); };
  }, [home]);

  const ask = useRef({ open: () => now.current.onOpen(), over: (on: boolean) => stage.current?.holdCatTag(on) }).current;
  return {
    ...parts,
    marks: <CatMarks key={me} home={home} onOpen={ask.open} onHover={ask.over} />,
    panel: open && <CatNotebook key={me} home={home} stage={stage.current} {...options} />,
  };
}

/**
 * 고양이 머리 위의 이름표와 말풍선. 자리는 장마다 바뀌므로 state 에 담지 않고 transform 만 바꾼다 — 다시 그리는 것은 뜨고 질 때와 글이 바뀔 때다.
 * 자리는 브라우저 좌표로 온다: 무대 칸의 왼쪽 위를 빼서 놓는다.
 */
function CatMarks({ home, onOpen, onHover }: { home: CatHome; onOpen(): void; onHover(over: boolean): void }) {
  const box = useRef<HTMLDivElement>(null), tag = useRef<HTMLButtonElement>(null), bubble = useRef<HTMLDivElement>(null);
  const [named, setNamed] = useState(false), [words, setWords] = useState('');
  const place = () => {
    const spots = [[tag.current, home.label], [bubble.current, home.words?.at ?? null]] as const;
    if (!spots.some(([el]) => el) || !box.current) return;
    const { left, top } = box.current.getBoundingClientRect();
    for (const [el, at] of spots) {
      if (!el) continue;
      el.hidden = !at;
      if (at) el.style.transform = `translate(${Math.round(at.x - left)}px, ${Math.round(at.y - top)}px)`;
    }
  };
  useLayoutEffect(() => {
    home.onMark = () => { setNamed(home.label !== null); setWords(home.words?.text ?? ''); place(); };
    return () => { home.onMark = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- place 는 ref 만 읽는다
  }, [home]);
  // 방금 뜬 것도 첫 장부터 제자리에.
  useLayoutEffect(place);
  return (
    <div ref={box} className="office-cat-marks">
      {/* 안아 본 적이 없는 PC 에서만 하는 법을 함께 알려 준다(안았을 때 무대가 적는다). */}
      {named && <CatTag ref={tag} name={OFFICE_CAT_NAME} hint={home.recall('held') ? undefined : '누르면 쓰다듬기 · 꾹 누르면 안기'} onOpen={onOpen} onHover={onHover} />}
      {words && <div ref={bubble} className="office-bubble office-person-say office-cat-say" aria-hidden="true"><span>{words}</span></div>}
    </div>
  );
}

/** 무대에 고양이가 없을 때(그림판을 못 만들었다 · 오류로 쉰다)의 수첩. */
const AWAY = { feeling: 'aloof', doing: '어디 있는지 보이지 않아요', spilled: 0, fallen: 0, tune: null } as const;
/** 수첩의 '지금'을 다시 읽는 간격(ms). 무대 안의 값이라 서버에 묻지 않는다. */
const GLANCE = 1_000;

function CatNotebook({ home, stage, me, owner, nameOf, artOf, say, onClose }: { home: CatHome; stage: OfficeStage | null } & OfficeCatOptions) {
  const [, look] = useState(0), [wanted, setWanted] = useState<OfficeCatTune | null>(null);
  useEffect(() => {
    const again = () => look((n) => n + 1), timer = window.setInterval(again, GLANCE);
    home.memory.onChange = again;
    void home.read();
    return () => { window.clearInterval(timer); home.memory.onChange = null; };
  }, [home]);
  const { memory } = home, { points, stage: bond } = memory, seen = stage?.catBook() ?? AWAY;
  const retune = (next: OfficeCatTune) => {
    setWanted(next);
    void home.retune(next).then((ok) => { setWanted(null); if (!ok) say('얼마나 자주 할지 저장하지 못했어요. 잠시 뒤에 다시 해 주세요.'); });
  };
  return (
    <CatBook
      view={{
        mood: seen.feeling, doing: seen.doing, memory: memory.state,
        top: memory.top.map(({ id }) => ({ id, name: nameOf(id) || '동료', me: id === me })),
        stage: bond, points, next: bond === 5 ? null : OFFICE_CAT_STAGES[bond].points - points,
        spilled: seen.spilled, fallen: seen.fallen, gifts: memory.gifts, tune: owner ? wanted ?? seen.tune : null, loud: home.loud,
      }}
      paintCat={(canvas, seconds) => paintCatMood(canvas, seconds, seen.feeling)}
      paintFace={(canvas, id) => paintCatFace(canvas, id, artOf(id))}
      paintGift={paintCatGift}
      onVisit={() => {
        // 무대는 열린 창이 있으면 걷지 않는다: 먼저 닫은 것으로 알린다.
        stage?.setOpen(null);
        stage?.visitCat();
        onClose();
      }}
      onTidy={() => { stage?.tidyCat(); look((n) => n + 1); }}
      onLoud={(on) => { home.setLoud(on); if (on) stage?.chirpCat(); look((n) => n + 1); }}
      onTune={retune}
      onClose={onClose}
    />
  );
}
