/**
 * 그림의 재료를 견준다 (설계 5.3): 그릴 때의 것(BaeMatSnap)과 지금 재료를 견주어 '무엇을 바꿨나'를 말로 적는다.
 * 그림 · 러프는 지문과 번호로만 견주되 그림마다 적은 말은 함께 견준다. 장소 이름만 바꾼 것은 다시 그릴 까닭이 아니므로 세지 않는다.
 */
// @ts-ignore TS5097 — node --test 가 이 파일을 그대로 읽으므로 .ts 확장자가 있어야 한다(officeLive.ts 와 같다).
import { euroRo, eulReul, gwaWa } from '../hangulKeys.ts';
// @ts-ignore TS5097
import { TIMES_BUILTIN } from '../order/constants.ts';

/** 그림의 재료를 견주는 모양: 무엇을 바꿨는지 말하려고 그릴 때의 것을 남겨 둔다 (그림 · 러프는 지문과 번호로만). */
export interface BaeMatSnap {
  place: 'auto' | 'interior' | 'exterior'; placeName: string; time: string; request: string;
  /** 참고 그림 · 기준 배경의 번호 (순서대로) */
  refs: string[]; bases: string[];
  /** 그 그림마다 적은 말 (같은 순서). 기준 배경은 자른 자리와 더한 색까지. 예전 초안에는 없다 */
  refSays?: string[]; baseSays?: string[];
  /** 투시(PD 에게 가는 카메라 문장)와 그림체 기준(고른 예시). 예전 초안에는 없다 */
  persp?: string; style?: string;
}
export type BaeMatField = 'rough' | 'time' | 'place' | 'persp' | 'request' | 'bases' | 'refs' | 'style';
/** 바꾼 것 하나. text = '시간대: 낮 → 밤', name = '시간대', from · to 는 고른 값이 있는 것(시간대 · 장소)에만. */
export interface BaeMatChange { field: BaeMatField; text: string; name: string; from?: string; to?: string }

const PLACES = { auto: '자동', interior: '실내', exterior: '실외' } as const;
const builtinTime = (id: string): string => TIMES_BUILTIN.find((t) => t.id === id)?.label ?? id;
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
/** 예전 초안에 없는 칸은 둘 다 적혀 있을 때만 견준다 */
const turned = (a?: string | string[], b?: string | string[]) => a !== undefined && b !== undefined && !same([a].flat(), [b].flat());

/** roughMoved = 그린 뒤로 러프나 빨간 메모를 고쳤는지 (그림판이 센다). timeLabel 은 팀이 더한 시간대의 이름을 준다. */
export function baeMatChanges(then: BaeMatSnap, now: BaeMatSnap, roughMoved: boolean, timeLabel: (id: string) => string = builtinTime): BaeMatChange[] {
  const out: BaeMatChange[] = [];
  const add = (field: BaeMatField, name: string, from?: string, to?: string) => out.push({ field, name, text: from == null ? name : `${name}: ${from} → ${to}`, ...(from == null ? {} : { from, to }) });
  const label = (id: string) => { const l = timeLabel(id); return l === id ? builtinTime(id) : l; };
  if (roughMoved) add('rough', '러프');
  if (then.time !== now.time) add('time', '시간대', label(then.time), label(now.time));
  if (then.place !== now.place) add('place', '장소', PLACES[then.place] ?? then.place, PLACES[now.place] ?? now.place);
  if (turned(then.persp, now.persp)) add('persp', '투시');
  if (flat(then.request) !== flat(now.request)) add('request', '설명');
  if (!same(then.bases, now.bases) || turned(then.baseSays, now.baseSays)) add('bases', '기준 배경');
  if (!same(then.refs, now.refs) || turned(then.refSays, now.refSays)) add('refs', '참고 그림');
  if (!now.bases.length && turned(then.style, now.style)) add('style', '그림체 기준');   // 기준 배경이 있으면 그림체 예시는 보내지 않는다
  return out;
}

/** '러프' · '러프와 설명' · '러프 · 설명 · 기준 배경' */
export const baeMatNames = (names: readonly string[]): string => (names.length === 2 ? `${names[0]}${gwaWa(names[0])} ${names[1]}` : names.join(' · '));

/** 바꾼 재료를 부탁하는 말로. 고른 값이 있는 것은 무엇에서 무엇으로 바꿀지 적고, 참고 그림은 그림이 따로 가므로 적지 않는다. */
export function baeMatSentence(c: readonly BaeMatChange[]): string {
  const plain = c.filter((x) => x.to == null && x.field !== 'refs').map((x) => x.name);
  const time = c.find((x) => x.field === 'time'), place = c.find((x) => x.field === 'place');
  const told = plain.length ? [`${baeMatNames(plain)}${eulReul(plain[plain.length - 1])} 바꿨어요`] : [];
  if (time) told.push(`시간대를 ${time.from}에서 ${time.to}${euroRo(time.to!)} 바꿔 줘`);
  if (place) told.push(`장소를 ${place.to}${euroRo(place.to!)} 바꿔 줘`);
  return told.join('. ');
}
