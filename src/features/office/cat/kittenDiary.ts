/**
 * 주니어 일기 — 그날 사무실에서 정말 있었던 일만으로 아기 고양이가 쓰는 짧은 글. 서버는 날마다 갈래의 수와 마지막 사람만 세어 두고(office_cat_days), 문장은 여기서
 * 날짜로 고른다: 그래서 모든 PC 에서 같은 글이고, 글은 어디에도 저장하지 않는다. 시계도 화면도 없다.
 *
 * 지키는 것: 없던 일은 쓰지 않는다(일이 적은 날에는 늘 참인 생각만 적는다). 방구의 주인은 적지 않는다. '장난 받지 않기'를 켠 사람의 이름은 서버가 애초에 보내지 않는다 —
 * 이름이 없으면 이름이 드는 문장을 고르지 않는다. 직급 이야기는 하지 않는다(한솔 2026-12-24).
 */
import { OFFICE_CAT_GIFTS } from '../../../shared/officeCat.ts';
import type { OfficeCatDiary } from '../../../shared/officeCat.ts';
import { officeDeskItem } from '../domain/officeDeskTop.ts';
import { catDraw } from './catDice.ts';

export interface KittenPage {
  /** 한국 날짜 'YYYY-MM-DD'. */
  day: string;
  title: string;
  lines: string[];
  /** 다 썼다: 발도장을 찍는다. 아니면 아직 쓰는 중이다. */
  done: boolean;
}

/** 이 시(한국 시각)부터 오늘의 일기를 맺는다. */
const EVENING = 18;
/** 한 쪽에 적는 일의 수. */
const ROOM = 3;

const ONES = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'], TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'];
/** 세는 말: 한 · 네 · 스무 · 스물한. 백부터는 '백 번도 넘게'처럼 뭉뚱그린다. */
export function kittenCounts(n: number, unit: string): string {
  if (n >= 100) return `백 ${unit}도 넘게`;
  return `${n === 20 ? '스무' : TENS[Math.floor(n / 10)] + ONES[n % 10]} ${unit}`;
}
/** 받침에 맞는 조사. 한글이 아니면 뒤의 것이다. */
const josa = (word: string, after: string, bare: string): string => { const at = word.charCodeAt(word.length - 1) - 0xac00; return word + (at >= 0 && at < 11172 && at % 28 ? after : bare); };

/** 하루의 한 갈래. who 는 '○○ 님'(모르면 null), what 은 물건의 이름, more 는 곁들인 수. */
interface Said { n: number; who: string | null; what: string | null; more: number }
type Line = (said: Said) => string | null;
/** 이름이 있을 때만 쓰는 문장 · 물건을 알 때만 쓰는 문장. */
const named = (line: (who: string, said: Said) => string): Line => (said) => said.who && line(said.who, said);
const thing = (line: (what: string, said: Said) => string): Line => (said) => said.what && line(said.what, said);

/** 갈래마다: 얼마나 적고 싶은 일인가(fun)와 쓸 수 있는 문장들. */
const TOLD: Readonly<Record<string, { fun: number; lines: readonly Line[] }>> = {
  met: { fun: 9, lines: [
    named((who, { n }) => (n > 1 ? `오늘은 상자에서 ${kittenCounts(n, '번')} 나왔다. 이제 잘 나온다.` : `새 사람을 만났다. ${who}이라고 했다.`)),
    named((who, { n }) => (n > 1 ? `새 사람을 ${kittenCounts(n, '명')} 만났다. 다 외우지는 못했다.` : `${who}이 상자를 열었다. 내가 있었다.`)),
  ] },
  riot: { fun: 8, lines: [
    ({ n, more }) => (more > 0 ? `정대준이 우당탕탕을 ${kittenCounts(n, '번')} 했다. 물건이 ${kittenCounts(more, '개')} 떨어졌다.` : `정대준이 우당탕탕을 ${kittenCounts(n, '번')} 했다. 아무것도 떨어지지 않았다. 이상한 날이다.`),
    ({ n }) => `우당탕탕 소리가 ${kittenCounts(n, '번')} 났다. 정대준은 자기가 아니라고 했다.`,
    ({ n }) => `정대준이 사무실을 ${kittenCounts(n, '번')} 뒤집었다. 그러고는 세수를 했다.`,
  ] },
  heli: { fun: 8, lines: [
    ({ n }) => (n > 1 ? `${kittenCounts(n, '명')}이 한꺼번에 쓰다듬어서 날았다.` : '빨리 쓰다듬으면 몸이 뜬다. 오늘도 떴다.'),
    ({ n }) => (n > 1 ? `하늘을 날았다. ${kittenCounts(n, '명')}이 밀어 줬다. 내려올 때가 문제다.` : '꼬리가 저절로 돌았다. 몸이 조금 떴다.'),
  ] },
  cling: { fun: 7, lines: [
    named((who) => `${who}이 정대준을 던지려고 했다. 정대준은 얼굴에 붙었다.`),
    () => '정대준은 던져지지 않는다. 오늘 또 한 사람이 알게 됐다.',
    () => '정대준을 던지려면 먼저 얼굴에서 떼어야 한다.',
  ] },
  mail: { fun: 7, lines: [
    named((who) => `정대준이 ${who} 책상에 쪽지를 가져다줬다. 뭐라고 썼는지 나는 모른다.`),
    ({ n }) => `정대준이 쪽지를 ${kittenCounts(n, '장')} 배달했다. 가는 길에 세수도 했다.`,
  ] },
  gift: { fun: 6, lines: [
    thing((what, { who }) => (who ? `정대준이 ${who}에게 ${josa(what, '을', '를')} 줬다. 나한테는 안 줬다.` : `정대준이 누구에게 ${josa(what, '을', '를')} 줬다. 나한테는 안 줬다.`)),
    thing((what) => `정대준이 ${josa(what, '을', '를')} 물고 갔다. 자랑하는 얼굴이었다.`),
  ] },
  ride: { fun: 6, lines: [
    named((who) => `${who} 머리 위에 올라갔다. 높았다.`),
    ({ n }) => `머리 위에 ${kittenCounts(n, '번')} 올라갔다. 거기서는 정대준도 작다.`,
    () => '사람 머리는 따뜻하고 미끄럽다. 내려올 때 알았다.',
  ] },
  photo: { fun: 6, lines: [
    named((who) => `${who}이 사진을 찍었다. 우리도 나왔다.`),
    () => '사진을 찍을 때는 앞으로 가야 한다. 정대준이 알려 줬다.',
    ({ n }) => `사진을 ${kittenCounts(n, '번')} 찍혔다. 눈은 감지 않았다.`,
  ] },
  dig: { fun: 6, lines: [
    () => '방구 냄새가 나서 묻었다. 누구 것인지는 적지 않겠다.',
    ({ n }) => `정대준이 방구를 ${kittenCounts(n, '번')} 묻었다. 깊이 묻었다.`,
    () => '방구는 묻어도 냄새가 난다. 오늘 배웠다.',
  ] },
  drop: { fun: 5, lines: [
    thing((what, { n }) => (n > 1 ? `정대준이 책상 위의 것을 ${kittenCounts(n, '개')} 떨어뜨렸다. 마지막은 ${josa(what, '이었다', '였다')}.` : `정대준이 ${josa(what, '을', '를')} 떨어뜨렸다. 천천히 밀었다.`)),
    ({ n }) => `정대준이 책상 위의 것을 ${kittenCounts(n, '개')} 떨어뜨렸다. 보면서 떨어뜨렸다.`,
    thing((what) => `${josa(what, '이', '가')} 책상에서 떨어졌다. 그 옆에 정대준이 있었다.`),
  ] },
  rod: { fun: 5, lines: [
    named((who) => `${who}이 낚싯대를 흔들었다. 잡을 뻔했다.`),
    ({ n }) => `낚싯대와 ${kittenCounts(n, '번')} 싸웠다. 비겼다.`,
    () => '낚싯대 끝을 쫓다가 어지러웠다. 정대준이 대신 잡았다.',
  ] },
  lap: { fun: 4, lines: [
    named((who) => `정대준이 ${who} 무릎에 앉았다. 내 자리는 없었다.`),
    () => '정대준이 무릎에서 잤다. 안 잤다고 한다.',
  ] },
  kid: { fun: 4, lines: [
    named((who) => `${who}이 나를 쓰다듬었다. 눈이 저절로 감겼다.`),
    ({ n }) => `오늘 ${kittenCounts(n, '번')} 쓰다듬어졌다. 나 말이다.`,
    ({ n }) => `손은 따뜻하다. 오늘 ${kittenCounts(n, '번')} 확인했다.`,
  ] },
  fix: { fun: 4, lines: [
    named((who) => `떨어진 것은 ${who}이 치웠다. 고맙다.`),
    named((who) => `${who}이 물건을 제자리에 올려놓았다. 정대준이 그걸 보고 있었다.`),
  ] },
  call: { fun: 3, lines: [
    ({ n }) => `이름이 ${kittenCounts(n, '번')} 불렸다. 정대준은 듣기만 했다.`,
    named((who) => `${who}이 이름을 불렀다. 왜 불렀는지는 가는 길에 잊었다.`),
  ] },
  pet: { fun: 2, lines: [
    ({ n }) => `사람들이 우리를 ${kittenCounts(n, '번')} 쓰다듬었다. 정대준은 모르는 척했다.`,
    named((who) => `${who}이 정대준을 쓰다듬었다. 골골 소리가 났다. 정대준은 아니라고 했다.`),
  ] },
};
/** 무엇이 떨어진 날에 덧붙이는 한 줄. */
const ALIBI = ['나는 아니다.', '나는 구경만 했다.', '나는 그때 자고 있었다.'] as const;
/** 늘 참인 생각: 쪽의 끝에 하나씩. 날의 번호로 골라 열사흘 동안 되풀이되지 않는다. */
const THOUGHTS = [
  '물고기는 오늘도 나를 모른다.', '정대준은 오늘도 까맣다.', '내 발은 하얗다. 네 개 다 하얗다.', '꼬리를 또 봤다. 아직 못 잡았다.', '크면 까매지는지 물어봤다. 대답이 없었다.',
  '넘어지는 것은 이제 잘한다.', '정대준의 등은 따뜻하다.', '일기를 쓰면 손이 아프다. 발이다.', '내일은 더 높은 데 올라가 보겠다.', '상자는 아직도 정대준 것이다.',
  '사람들은 밤이 되면 집에 간다. 여기가 집인데.', '모르는 글자는 발로 찍었다.', '의자는 돈다. 나도 돈다.',
] as const;
/** 적을 것이 없는 날 · 주말. */
const QUIET: readonly (readonly string[])[] = [['오늘은 아무 일도 없었다.', '그래서 정대준 옆에 있었다.'], ['조용했다.', '내 발소리가 제일 컸다.'], ['적을 것이 없다.', '그래도 적는다.'], ['한 일을 세어 봤다. 없다.', '내일 하겠다.']];
const WEEKEND: readonly (readonly string[])[] = [['주말이라 조용했다.', '의자가 많이 비었다. 하나도 고르지 못했다.'], ['주말이다.', '정대준은 요일을 모른다. 나도 방금 알았다.']];

const DAY = 86_400_000, KOREA = 9 * 3_600_000;
/** 날의 번호(1970-01-01 이 0). 목요일이었다. */
const dayNumber = (day: string): number => Math.round(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / DAY);
const dayName = (number: number): string => new Date(number * DAY).toISOString().slice(0, 10);
const titleOf = (day: string): string => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일 주니어 일기`;
const pick = <T>(list: readonly T[], at: number): T => list[((at % list.length) + list.length) % list.length];

type Rows = ReadonlyMap<string, Omit<Said, 'more'>>;
/** 그날 있었던 일에서 가장 적고 싶은 것 셋. 우당탕탕이나 떨어뜨린 이야기가 있으면 치운 이야기는 그 뒤에 온다. */
function written(rows: Rows, number: number): string[] {
  const told = [...rows].flatMap(([kind, said]) => {
    const { fun, lines } = TOLD[kind] ?? { fun: 0, lines: [] }, full = { ...said, more: rows.get('spill')?.n ?? 0 };
    // 날마다 다른 문장이 나오게 날의 번호로 돌리고, 이름이나 물건을 몰라 쓸 수 없는 문장은 건너뛴다.
    for (let i = 0; i < lines.length; i++) { const line = pick(lines, number + i)(full); if (line !== null) return [{ kind, line, want: fun + catDraw('diary', number, kind) * 4 }]; }
    return [];
  }).sort((a, b) => b.want - a.want).slice(0, ROOM);
  const fell = told.findIndex(({ kind }) => kind === 'riot' || kind === 'drop'), fixed = told.findIndex(({ kind }) => kind === 'fix');
  if (fell >= 0 && fixed >= 0 && fixed < fell) [told[fell], told[fixed]] = [told[fixed], told[fell]];
  const lines = told.map(({ line }) => line);
  if (fell >= 0) lines.splice(told.findIndex(({ kind }) => kind === 'riot' || kind === 'drop') + 1, 0, pick(ALIBI, number));
  return lines;
}

/**
 * 볼 수 있는 쪽들(오래된 것이 앞). 첫 쪽은 상자에서 나온 날이고(met — 만난 때, ms), 그다음은 지난 열나흘 가운데 그 뒤의 날들이다. 오늘은 저녁이 되기 전까지 쓰는 중이다.
 * nameOf 는 지금 이름(모르면 빈 글), me 는 나다.
 */
export function kittenPages({ now, since, days }: OfficeCatDiary, met: number | null, nameOf: (id: string) => string, me: string): KittenPage[] {
  const today = Math.floor((now + KOREA) / DAY), evening = (now + KOREA) % DAY >= EVENING * 3_600_000, first = met === null ? today : Math.min(today, Math.floor((met + KOREA) / DAY));
  const called = (id: string | null) => { const name = id ? nameOf(id).trim() : ''; return name ? `${name} 님` : null; };
  const pages: KittenPage[] = [{
    day: dayName(first), title: titleOf(dayName(first)), done: true,
    lines: ['상자가 열렸다. 밝았다.', `사람이 있었다. ${called(me) ? `${called(me)}이라고 했다.` : '나를 보고 있었다.'}`, '까만 것도 나를 보고 있었다. 정대준이라고 했다.', '뛰어나가다 넘어졌다. 아무도 못 봤을 것이다.', '상자는 정대준이 가졌다.'],
  }];
  const from = Math.max(first + 1, today - 13, since === null ? today : dayNumber(since));
  for (let number = from; number <= today; number++) {
    const day = dayName(number), rows = new Map(days.filter((row) => row[0] === day && row[2] > 0).map(([, kind, n, who, what]) => [kind, {
      n, who: called(who), what: what === null ? null : kind === 'gift' ? OFFICE_CAT_GIFTS[Number(what)]?.name ?? null : officeDeskItem(what)?.name ?? null,
    }])), done = number < today || evening, lines = written(rows, number), weekday = (number + 4) % 7;
    if (!done && lines.length === 0) lines.push('아직 적을 것이 없다.', '조금 더 기다려 보겠다.');
    else if (lines.length === 0) lines.push(...pick(weekday === 0 || weekday === 6 ? WEEKEND : QUIET, Math.floor(number * 5 / 3)));
    // 5 와 13 은 서로 나누어지지 않아 열사흘 동안 같은 생각이 나오지 않는다.
    if (done) lines.push(pick(THOUGHTS, number * 5));
    pages.push({ day, title: titleOf(day), lines, done });
  }
  return pages;
}
