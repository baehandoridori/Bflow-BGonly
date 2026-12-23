/**
 * 내 캐릭터가 하는 행동의 목록 — 편집기 · 재생 · 저장이 함께 읽는 자료 한 곳(화면 · three · 저장소를 모른다).
 *
 * 칸 줄(clip)의 차례가 곧 OfficeAnimationStore 의 슬롯 번호다. **앞의 다섯(0~4)은 옛 앱의 저장 · 소식과 같은 차례**이므로 바꾸지 않는다.
 * 문서(domain/officeActsDoc.ts)에는 번호가 아니라 행동 이름(act)으로 적는다. 그래서 뒤에 더하는 것은 자유롭다.
 * 앉아 있기는 한 행동이 세 토막(앉을 때 → 앉아 있는 동안 → 일어설 때)이고, 켜고 끄기는 셋이 함께다.
 */
export type OfficeActId = 'stand' | 'act1' | 'act2' | 'act3' | 'act4' | 'sit' | 'seat1' | 'seat2' | 'seat3' | 'seat4';
/** loop: 그 상태인 동안 되풀이 · once: 눌러서 한 번 · start/end: 그 상태로 들어가고 나올 때 한 번. */
export type OfficeClipPart = 'loop' | 'once' | 'start' | 'end';
/** 예시의 종류(domain/officeAnimation.ts 의 motion): 0 숨쉬기 · 1 점프 · 2 좌우 흔들기 · 3 인사 · 4 한 바퀴 돌기. */
export type OfficeSample = 0 | 1 | 2 | 3 | 4;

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
];
/** 자주 부르는 칸 줄의 번호. 서서 하는 동작 n 은 n, 앉아서 하는 동작 n 은 SEAT + n. */
export const OFFICE_CLIP = { STAND: 0, SIT: 5, SIT_START: 6, SIT_END: 7, SEAT: 7 } as const;
/** 옛 앱이 아는 칸 줄의 수(0~4). */
export const OFFICE_OLD_CLIPS = 5;

/** 한 행동에 딸린 칸 줄의 번호들(앉아 있기는 셋, 나머지는 하나). */
export const officeClipsOf = (act: OfficeActId): number[] => OFFICE_CLIPS.flatMap((one, index) => (one.act === act ? [index] : []));
/** 그 상태인 동안 저절로 되풀이되는 칸 줄: 서 있으면 서 있기, 앉아 있으면 앉아 있기. */
export const officeRestClip = (seated: boolean): number => (seated ? OFFICE_CLIP.SIT : OFFICE_CLIP.STAND);
/** 동작 n(1~4)을 누르면 도는 칸 줄. */
export const officePlayClip = (n: number, seated: boolean): number => (seated ? OFFICE_CLIP.SEAT + n : n);

/** when: 언제 나오는지. key: 누르는 키(있으면 when 바로 뒤에 온다). */
export interface OfficeActInfo { act: OfficeActId; name: string; when: string; key?: string }
/** 편집기의 목록(묶음마다). */
export const OFFICE_ACT_GROUPS: ReadonlyArray<{ name: string; acts: readonly OfficeActInfo[] }> = [
  {
    name: '서 있을 때',
    acts: [
      { act: 'stand', name: '서 있기', when: '서 있을 때 저절로 나와요' },
      { act: 'act1', name: '동작 1', when: '사무실에서', key: 'Ctrl+1' },
      { act: 'act2', name: '동작 2', when: '사무실에서', key: 'Ctrl+2' },
      { act: 'act3', name: '동작 3', when: '사무실에서', key: 'Ctrl+3' },
      { act: 'act4', name: '동작 4', when: '사무실에서', key: 'Ctrl+4' },
    ],
  },
  {
    name: '앉아 있을 때',
    acts: [
      { act: 'sit', name: '앉아 있기', when: '앉아 있을 때 저절로 나와요' },
      { act: 'seat1', name: '앉아서 1', when: '사무실에서 앉은 채', key: 'Ctrl+1' },
      { act: 'seat2', name: '앉아서 2', when: '사무실에서 앉은 채', key: 'Ctrl+2' },
      { act: 'seat3', name: '앉아서 3', when: '사무실에서 앉은 채', key: 'Ctrl+3' },
      { act: 'seat4', name: '앉아서 4', when: '사무실에서 앉은 채', key: 'Ctrl+4' },
    ],
  },
];
export const OFFICE_ACTS: readonly OfficeActInfo[] = OFFICE_ACT_GROUPS.flatMap((group) => group.acts);
export const officeActInfo = (act: OfficeActId): OfficeActInfo => OFFICE_ACTS.find((one) => one.act === act)!;
/** 여러 토막인 행동(앉아 있기)의 토막 이름 — 일어나는 차례. */
export const OFFICE_CLIP_PARTS: ReadonlyArray<{ part: OfficeClipPart; name: string }> = [
  { part: 'start', name: '앉을 때' }, { part: 'loop', name: '앉아 있는 동안' }, { part: 'end', name: '일어설 때' },
];
/** 칸 줄의 이름: 토막이 여럿이면 토막까지. */
export function officeClipName(index: number): string {
  const { act, part } = OFFICE_CLIPS[index], { name } = officeActInfo(act);
  return officeClipsOf(act).length > 1 ? name + ' · ' + OFFICE_CLIP_PARTS.find((one) => one.part === part)!.name : name;
}
/** 첫 칸에서 무슨 일이 일어나는지(되풀이하는 것에는 없다). 일이 먼저이고 그림이 따라간다 — 첫 칸 앞에 준비하는 그림을 둘 수 없다. */
export const OFFICE_CLIP_BEGINS: Readonly<Record<OfficeClipPart, string>> = {
  loop: '', once: '첫 칸은 키를 누른 바로 그 순간이에요.',
  start: '첫 칸은 의자에 앉은 바로 그 순간이에요.', end: '첫 칸은 일어선 바로 그 순간이에요. 바로 걸으면 여기서 끊겨요.',
};
export const OFFICE_SAMPLE_NAMES: Readonly<Record<OfficeSample, string>> = { 0: '숨쉬기', 1: '점프', 2: '좌우 흔들기', 3: '인사', 4: '한 바퀴 돌기' };
