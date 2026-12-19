/**
 * 시험 계기 — '같이 있기' 패널의 맨 아래(한솔만 본다). 같이 있기가 오늘 얼마나 쓰고 있는지 쉬운 말로 보인다.
 *
 * 열려 있는 동안 1초마다 메인에 묻는다(officeLiveMeter). 이 앱이 스스로 세어 둔 수를 건네받을 뿐 서버에는 아무것도 묻지 않는다.
 * 이름은 여기서 붙인다 — 메인은 계정 id 만 안다. 겉모습은 office-meter.css, 묶음과 안내 글은 다른 패널과 같은 부품이다.
 */
import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import type { OfficeLiveMeter } from '@/shared/officeLive';
import { officeBoardTimeText, readOfficeBoardTime } from '../domain/officeBoardTime';
import { DecoGroup, DecoHelp } from './OfficeDecoKit';
import './office-meter.css';

const ASK_MS = 1000;
const count = (n: number) => n.toLocaleString('ko-KR');

/** '3명 · 배한솔, 허혜원, 장삐쭈'. 팀원 목록에 없는 사람은 수로만 센다. */
function hereText(ids: readonly string[], users: readonly { id: string; name: string }[]): string {
  const names = ids.map((id) => users.find((user) => user.id === id)?.name).filter((name): name is string => !!name);
  const unnamed = ids.length - names.length;
  return `${ids.length}명 · ${[...names, ...(unnamed > 0 ? [`이름을 모르는 사람 ${unnamed}명`] : [])].join(', ')}`;
}

export function OfficeMeter({ users }: { users: readonly { id: string; name: string }[] }) {
  const id = useId();
  // undefined: 아직 묻는 중. null: 이 앱에서는 셀 수 없다.
  const [meter, setMeter] = useState<OfficeLiveMeter | null | undefined>(undefined);
  const [together, setTogether] = useState(() => readOfficeBoardTime(window.localStorage, Date.now()).seconds);
  useEffect(() => {
    let timer = 0, gone = false;
    // 답을 받은 뒤에 다음 1초를 센다: 답이 늦어도 물음이 쌓이지 않는다.
    const ask = async () => {
      const next = (await window.electronAPI?.officeLiveMeter?.().catch(() => null)) ?? null;
      if (gone) return;
      setMeter(next);
      setTogether(readOfficeBoardTime(window.localStorage, Date.now()).seconds);
      timer = window.setTimeout(ask, ASK_MS);
    };
    void ask();
    return () => { gone = true; window.clearTimeout(timer); };
  }, []);

  return (
    <>
      <DecoGroup id={`${id}-live`} title="오늘 쓴 양 · 걷기와 채팅 · 게임">
        {meter === null && <p>지금은 셀 수 없어요.</p>}
        {meter && (
          <>
            <dl className="office-meter">
              <Line name="지금 같이 있는 사람" wide>{meter.on ? hereText(meter.here, users) : '지금은 이어져 있지 않아요'}</Line>
              <Line name="보낸 신호">{count(meter.sent)}번</Line>
              <Line name="받은 신호">{count(meter.received)}번</Line>
              <Line
                name="움직임으로 쓴 하루 몫" of={[meter.billed, meter.budget]}
                note="요금이 나가는 선이 아니에요. 앱이 고장 나도 너무 많이 쓰지 않게 스스로 정해 둔 안전선이에요. 다 쓰면 오늘은 내 움직임이 다른 사람에게 안 보이고, 내일 다시 보여요."
              />
              {/* 게임 소식은 따로 센다(v1.170.0) — 게임을 많이 해도 걷는 모습은 남는다. 옛 메인이 답하면 game 이 없어 줄을 그리지 않는다. */}
              {typeof meter.game === 'number' && (
                <Line
                  name="게임으로 쓴 하루 몫" of={[meter.game, meter.gameBudget]}
                  note="움직임과 따로 세요. 다 쓰면 오늘은 다른 사람과 하는 게임만 쉬고, 걷는 모습은 그대로 보여요."
                />
              )}
              <Line name="서버에 부른 횟수" of={[meter.requests, meter.requestBudget]} />
            </dl>
            {meter.pace === 'slow' && <p>움직임 몫이 얼마 안 남아서, 내 움직임을 조금 드문드문 보내고 있어요.</p>}
            {meter.pace === 'spent' && <p className="office-deco-note">움직임 몫을 다 써서 내 움직임은 내일부터 다시 보여요. 다른 사람 보기와 채팅, 게임은 그대로예요.</p>}
            {meter.gamePace === 'slow' && <p>게임 몫이 얼마 안 남아서, 얼음땡 소식을 조금 드문드문 보내고 있어요.</p>}
            {meter.gamePace === 'spent' && <p className="office-deco-note">게임 몫을 다 써서 다른 사람과 하는 게임은 내일 다시 할 수 있어요. 걷기와 채팅, 연습 상대와 하는 게임은 그대로예요.</p>}
          </>
        )}
        <DecoHelp>이 PC 것만 센 값이에요. 팀 전체의 정확한 숫자는 Supabase 사용량 화면에 있어요.</DecoHelp>
      </DecoGroup>
      <DecoGroup id={`${id}-board`} title="오늘 쓴 양 · 화이트보드(Liveblocks)">
        <dl className="office-meter">
          <Line name="화이트보드를 함께 연 시간">{officeBoardTimeText(together)}</Line>
        </dl>
        <DecoHelp>걷기와 채팅은 Liveblocks를 쓰지 않아요. 이 PC의 사무실에서 화이트보드(몇 번이든)를 다른 사람과 함께 연 동안만 세고, 팀 전체의 정확한 숫자는 Liveblocks 사용량 화면에 있어요.</DecoHelp>
      </DecoGroup>
    </>
  );
}

/** 한 줄: 왼쪽에 이름, 오른쪽에 값. of 를 주면 [쓴 것, 하루 몫]을 글과 얇은 막대로 보인다(막대는 그림일 뿐이고 읽는 것은 글이다). note 는 그 아래의 설명이다. */
function Line({ name, children, of, note, wide = false }: { name: string; children?: ReactNode; of?: readonly [number, number]; note?: string; wide?: boolean }) {
  const part = of && of[1] > 0 ? Math.min(1, of[0] / of[1]) : 0;
  return (
    <div className={wide ? 'office-meter-line office-meter-line--wide' : 'office-meter-line'}>
      <dt>{name}</dt>
      <dd>{of ? <>{count(of[0])} / {count(of[1])} <b>{Math.round(part * 100)}%</b></> : children}</dd>
      {of && <dd className="office-meter-bar" aria-hidden="true"><i data-full={part >= 0.8 || undefined} style={{ transform: `scaleX(${part})` }} /></dd>}
      {note && <dd className="office-meter-note">{note}</dd>}
    </div>
  );
}
