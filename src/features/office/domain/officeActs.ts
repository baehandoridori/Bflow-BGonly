/**
 * 내 캐릭터가 하는 행동의 목록 — 편집기 · 재생 · 저장이 함께 읽는 자료 한 곳(화면 · three · 저장소를 모른다).
 *
 * 칸 줄(clip)의 차례가 곧 OfficeAnimationStore 의 슬롯 번호다. **앞의 다섯(0~4)은 옛 앱의 저장 · 소식과 같은 차례**이므로 바꾸지 않는다.
 * 문서(domain/officeActsDoc.ts)에는 번호가 아니라 행동 이름(act)으로 적는다. 그래서 뒤에 더하는 것은 자유롭다. 적어 둔 이름은 바꾸지 않는다.
 * 앉아 있기 · 담배는 한 행동이 세 토막(시작 → 반복 → 끝)이고, 켜고 끄기는 셋이 함께다.
 * 무엇이 무엇을 이기는지(차례)는 domain/officeActsTurn.ts 하나가 정한다.
 */
export type OfficeActId = 'stand' | 'habit' | 'act1' | 'act2' | 'act3' | 'act4'
  | 'sit' | 'seatHabit' | 'seat1' | 'seat2' | 'seat3' | 'seat4'
  | 'walk' | 'run' | 'jump'
  | 'hi' | 'five' | 'hand' | 'carry' | 'carried' | 'throw' | 'flung'
  | 'fart' | 'lighter' | 'smoke' | 'treadmill' | 'bench'
  | 'wear';
/** loop: 그 상태인 동안 되풀이 · once: 한 번 · start/end: 그 상태로 들어가고 나올 때 한 번. */
export type OfficeClipPart = 'loop' | 'once' | 'start' | 'end';
/** 예시의 종류(domain/officeAnimation.ts 의 motion): 0 숨쉬기 · 1 점프 · 2 좌우 흔들기 · 3 인사 · 4 한 바퀴 돌기 · 5 걷기. */
export type OfficeSample = 0 | 1 | 2 | 3 | 4 | 5;

export interface OfficeClip {
  act: OfficeActId;
  part: OfficeClipPart;
  /** 앉아 있을 때의 행동인가(그림판에 의자 높이를 보인다). */
  seated: boolean;
  /** 처음 길이(칸). */
  length: number;
  sample: OfficeSample | null;
}

const clip = (act: OfficeActId, part: OfficeClipPart, seated: boolean, length: number, sample: OfficeSample | null = null): OfficeClip => ({ act, part, seated, length, sample });
export const OFFICE_CLIPS: readonly OfficeClip[] = [
  clip('stand', 'loop', false, 24, 0),
  clip('act1', 'once', false, 12, 1),
  clip('act2', 'once', false, 12, 2),
  clip('act3', 'once', false, 12, 3),
  clip('act4', 'once', false, 12, 4),
  clip('sit', 'loop', true, 24, 0),
  clip('sit', 'start', true, 6),
  clip('sit', 'end', true, 6),
  clip('seat1', 'once', true, 12, 3),
  clip('seat2', 'once', true, 12, 2),
  clip('seat3', 'once', true, 12),
  clip('seat4', 'once', true, 12),
  // ─── v1.189.0 부터. 문서에는 손댄 것만 적는다(OFFICE_KEPT_CLIPS). ───
  clip('habit', 'once', false, 12),
  clip('seatHabit', 'once', true, 12),
  clip('walk', 'loop', false, 8, 5),
  clip('run', 'loop', false, 6),
  clip('jump', 'once', false, 7),
  clip('hi', 'once', false, 12, 3),
  clip('five', 'once', false, 6),
  clip('hand', 'loop', false, 12),
  clip('carry', 'loop', false, 12),
  clip('carried', 'loop', false, 12),
  clip('throw', 'once', false, 8),
  clip('flung', 'loop', false, 12),
  clip('fart', 'once', false, 8),
  clip('lighter', 'once', false, 18),
  clip('smoke', 'loop', false, 24),
  clip('smoke', 'start', false, 8),
  clip('smoke', 'end', false, 8),
  clip('treadmill', 'loop', false, 8),
  clip('bench', 'loop', false, 12),
  // ─── v1.191.0 부터 ───
  clip('wear', 'once', false, 8),
];
/** 자주 부르는 칸 줄의 번호. 서서 하는 동작 n 은 n, 앉아서 하는 동작 n 은 SEAT + n. */
export const OFFICE_CLIP = {
  STAND: 0, SIT: 5, SIT_START: 6, SIT_END: 7, SEAT: 7, HABIT: 12, SEAT_HABIT: 13, WALK: 14, RUN: 15, JUMP: 16, HI: 17, FIVE: 18, HAND: 19,
  CARRY: 20, CARRIED: 21, THROW: 22, FLUNG: 23, FART: 24, LIGHTER: 25, SMOKE: 26, SMOKE_START: 27, SMOKE_END: 28, TREADMILL: 29, BENCH: 30, WEAR: 31,
} as const;
/** 옛 앱이 아는 칸 줄의 수(0~4). */
export const OFFICE_OLD_CLIPS = 5;
/** v1.187.0 이 아는 칸 줄의 수(0~11). 이것들은 문서에 늘 적고, 그 뒤의 것은 손댄 것만 적는다. */
export const OFFICE_KEPT_CLIPS = 12;

/** 한 행동에 딸린 칸 줄의 번호들(앉아 있기 · 담배는 셋, 나머지는 하나). */
export const officeClipsOf = (act: OfficeActId): number[] => OFFICE_CLIPS.flatMap((one, index) => (one.act === act ? [index] : []));
/** 그 행동에서 되풀이되거나 한 번 하는 칸 줄(토막이 여럿이면 가운데). */
export const officeMainClip = (act: OfficeActId): number => OFFICE_CLIPS.findIndex((one) => one.act === act && (one.part === 'loop' || one.part === 'once'));

/** 방금 한 일: 동작 1~4 를 눌렀다 · 인사했다 · 하이파이브했다 · 던졌다 · 방구를 뀌었다 · 라이터를 켰다 · 모자를 쓰거나 벗었다. */
export type OfficeOnce = 1 | 2 | 3 | 4 | 'hi' | 'five' | 'throw' | 'fart' | 'lighter' | 'wear';
const ONCE = { hi: OFFICE_CLIP.HI, five: OFFICE_CLIP.FIVE, throw: OFFICE_CLIP.THROW, fart: OFFICE_CLIP.FART, lighter: OFFICE_CLIP.LIGHTER, wear: OFFICE_CLIP.WEAR } as const;
/** 방금 한 일의 칸 줄. 동작 1~4 는 앉아 있으면 앉아서 하는 동작이다. */
export const officeOnceClip = (once: OfficeOnce, seated: boolean): number => (typeof once === 'number' ? (seated ? OFFICE_CLIP.SEAT + once : once) : ONCE[once]);
/** 동작 n(1~4)을 누르면 도는 칸 줄. */
export const officePlayClip = (n: number, seated: boolean): number => officeOnceClip(n as OfficeOnce, seated);

/** when: 언제 나오는지(꺼 두었으면 앞에 '켜면 '이 붙는다 — '~하면'으로 쓰지 않는다). key: 누르는 키(있으면 when 바로 뒤에 온다). lying: 그림은 서 있는 채로 그리고 사무실이 눕혀 보여 준다. */
export interface OfficeActInfo { act: OfficeActId; name: string; when: string; key?: string; lying?: true }
/** 편집기의 목록(묶음마다). */
export const OFFICE_ACT_GROUPS: ReadonlyArray<{ name: string; acts: readonly OfficeActInfo[] }> = [
  {
    name: '서 있기',
    acts: [
      { act: 'stand', name: '서 있기', when: '가만히 서 있을 때 저절로 나와요' },
      { act: 'habit', name: '가끔 하는 버릇', when: '서 있을 때 20~60초마다 한 번 저절로 나와요' },
      { act: 'act1', name: '동작 1', when: '사무실에서', key: 'Ctrl+1' },
      { act: 'act2', name: '동작 2', when: '사무실에서', key: 'Ctrl+2' },
      { act: 'act3', name: '동작 3', when: '사무실에서', key: 'Ctrl+3' },
      { act: 'act4', name: '동작 4', when: '사무실에서', key: 'Ctrl+4' },
    ],
  },
  {
    name: '앉기',
    acts: [
      { act: 'sit', name: '앉아 있기', when: '앉아 있을 때 저절로 나와요' },
      { act: 'seatHabit', name: '앉아서 하는 버릇', when: '앉아 있을 때 20~60초마다 한 번 저절로 나와요' },
      { act: 'seat1', name: '앉아서 1', when: '사무실에서 앉은 채', key: 'Ctrl+1' },
      { act: 'seat2', name: '앉아서 2', when: '사무실에서 앉은 채', key: 'Ctrl+2' },
      { act: 'seat3', name: '앉아서 3', when: '사무실에서 앉은 채', key: 'Ctrl+3' },
      { act: 'seat4', name: '앉아서 4', when: '사무실에서 앉은 채', key: 'Ctrl+4' },
    ],
  },
  {
    name: '이동',
    acts: [
      { act: 'walk', name: '걷기', when: '걸을 때 나와요' },
      { act: 'run', name: '달리기', when: '달릴 때 나와요. 없으면 걷기를 빠르게 해요' },
      { act: 'jump', name: '점프', when: '사무실에서', key: 'Space' },
    ],
  },
  {
    name: '사람과',
    acts: [
      { act: 'hi', name: '인사', when: '동료에게 인사할 때 나와요' },
      { act: 'five', name: '하이파이브', when: '하이파이브할 때 나와요. 받을 때도 나와요' },
      { act: 'hand', name: '손잡기', when: '손을 잡고 서 있을 때 나와요' },
      { act: 'carry', name: '들기', when: '동료를 들고 있을 때 나와요. 든 채 걸어도 나와요' },
      { act: 'carried', name: '들려 있기', when: '동료가 나를 들고 있을 때 나와요', lying: true },
      { act: 'throw', name: '던지기', when: '들고 있던 동료를 던질 때 나와요' },
      { act: 'flung', name: '날아가기', when: '던져져서 일어설 때까지 나와요', lying: true },
    ],
  },
  {
    name: '혼자',
    acts: [
      { act: 'fart', name: '방구', when: '사무실에서', key: 'G' },
      { act: 'lighter', name: '라이터', when: '사무실에서', key: 'L' },
      { act: 'wear', name: '쓰고 벗기', when: '사무실에서', key: 'H' },
      { act: 'smoke', name: '담배', when: '서서 피우는 동안 나와요', key: 'C' },
      { act: 'treadmill', name: '러닝머신', when: '러닝머신 위에서 나와요. 없으면 달리기 · 걷기로 해요' },
      { act: 'bench', name: '벤치프레스', when: '벤치프레스에 누워 있을 때 나와요', lying: true },
    ],
  },
];
export const OFFICE_ACTS: readonly OfficeActInfo[] = OFFICE_ACT_GROUPS.flatMap((group) => group.acts);
export const officeActInfo = (act: OfficeActId): OfficeActInfo => OFFICE_ACTS.find((one) => one.act === act)!;

/** 여러 토막인 행동의 토막 이름과, 첫 칸이 어떤 순간인지. */
const PARTS: Partial<Record<OfficeActId, Record<'start' | 'loop' | 'end', string>>> = {
  sit: { start: '앉을 때', loop: '앉아 있는 동안', end: '일어설 때' },
  smoke: { start: '불붙일 때', loop: '피우는 동안', end: '끌 때' },
};
/** 여러 토막인 행동의 칸 줄들을 일어나는 차례로(하나뿐이면 빈 목록). */
export function officePartsOf(act: OfficeActId): Array<{ index: number; name: string }> {
  const names = PARTS[act];
  return names ? (['start', 'loop', 'end'] as const).map((part) => ({ index: OFFICE_CLIPS.findIndex((one) => one.act === act && one.part === part), name: names[part] })) : [];
}
/** 칸 줄의 이름: 토막이 여럿이면 토막까지. */
export function officeClipName(index: number): string {
  const { act } = OFFICE_CLIPS[index], { name } = officeActInfo(act), part = officePartsOf(act).find((one) => one.index === index);
  return part ? name + ' · ' + part.name : name;
}
/** 첫 칸에서 무슨 일이 일어나는지('' 이면 되풀이하는 것이라 없다). 일이 먼저이고 그림이 따라간다 — 첫 칸 앞에 준비하는 그림을 둘 수 없다. */
export function officeClipBegins(index: number): string {
  const { act, part } = OFFICE_CLIPS[index];
  if (part === 'loop') return '';
  const at = (when: string) => `첫 칸은 ${when} 바로 그 순간이에요.`;
  if (act === 'habit' || act === 'seatHabit') return '';
  if (act === 'sit') return part === 'start' ? at('의자에 앉은') : at('일어선') + ' 바로 걸으면 여기서 끊겨요.';
  if (act === 'smoke') return part === 'start' ? at('불을 붙인') : at('담배를 끈');
  if (act === 'hi') return at('인사한');
  if (act === 'five') return at('손뼉이 마주친');
  if (act === 'throw') return at('손에서 놓은');
  if (act === 'wear') return at('쓰거나 벗은');
  return at('키를 누른');
}
export const OFFICE_SAMPLE_NAMES: Readonly<Record<OfficeSample, string>> = { 0: '숨쉬기', 1: '점프', 2: '좌우 흔들기', 3: '인사', 4: '한 바퀴 돌기', 5: '걷기' };
