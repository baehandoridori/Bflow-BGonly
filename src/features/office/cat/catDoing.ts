/**
 * 수첩의 '지금' — 고양이가 하는 일을 한 문장으로, 기분을 다섯 가운데 하나로 읽는다. 계획의 한 줄에서 바로 나오는 순수한 값이라 모든 PC 의 수첩에 같은
 * 말이 뜬다(이름만 보는 사람에 맞춘다: 내 무릎이면 '내 무릎').
 */
import type { CatPlay } from './catAnchor.ts';
import type { CatLand } from './catLand.ts';
import { catAsleep } from './catPlan.ts';
import type { CatSeen } from './catPlan.ts';

/** 졸림 · 신남 · 심심함 · 새침함 · 느긋함. */
export type CatFeeling = 'sleepy' | 'excited' | 'bored' | 'aloof' | 'relaxed';

export interface CatNow {
  seen: CatSeen;
  /** 아직 끝나지 않은 반응(사람이 한 일 · 우당탕탕). 시간표대로 지내는 중이면 null. */
  play: CatPlay | null;
  /** 지금 붙어 있는 사람(들려 있거나 따라간다). */
  tie: CatPlay['tie'];
  land: CatLand;
  me: string;
  nameOf(u: string): string;
  /** 그 자리의 방 이름. 없으면 ''. */
  roomOf(x: number, z: number): string;
}

const RUNNING = new Set(['run', 'skid', 'chase', 'spot', 'wiggle', 'leap']);

export function catDoing(now: CatNow): { feeling: CatFeeling; doing: string } {
  const { seen, play, tie, land, me, nameOf, roomOf } = now, { step, move } = seen, asleep = catAsleep(step);
  const say = (feeling: CatFeeling, doing: string) => ({ feeling, doing });
  /** '○○ 님' · '나'. 뒤에 붙는 말이 달라지는 것은 부르는 쪽이 둘로 적는다. */
  const who = (u: string, mine: string, other: string): string => (u === me ? mine : `${nameOf(u)} 님${other}`);

  if (tie?.kind === 'lift') return say('relaxed', who(tie.u, '내 품에 안겨 있어요', '에게 안겨 있어요'));
  if (tie) return say('excited', who(tie.u, '나를 졸졸 따라다니고 있어요', '을 졸졸 따라다니고 있어요'));
  const anchor = play?.anchor;
  if (anchor?.a === 'lap' && seen.y > 0 && !step.to) return say(asleep ? 'sleepy' : 'relaxed', `${who(anchor.u, '내', '')} 무릎에서 ${asleep ? '자고' : '쉬고'} 있어요`);
  if (anchor?.a === 'gift') return say('excited', step.gift?.at ? who(anchor.u, '나에게 줄 선물을 내려놓고 기다려요', '에게 줄 선물을 내려놓고 기다려요') : who(anchor.u, '선물을 물고 나에게 오고 있어요', '에게 줄 선물을 물고 가요'));
  if (anchor?.a === 'crash' && (step.tap?.stare || step.tap?.books)) return say('excited', step.tap.books ? '책장 위에서 책을 밀어내고 있어요' : `${who(anchor.u, '나', '')}${anchor.u === me ? '를' : '을'} 빤히 보면서 물건을 밀고 있어요`);
  if (anchor?.a === 'crash' && RUNNING.has(move)) return say('excited', '우당탕탕 사고를 치고 있어요');
  if (anchor?.a === 'pet' && !asleep) return say(step.way === 'shy' ? 'aloof' : 'relaxed', step.way === 'shy' ? '낯을 가리며 살피고 있어요' : who(anchor.u, '내 손길을 받고 있어요', '의 손길을 받고 있어요'));
  if (step.way === 'proud') return say('aloof', '새침하게 돌아앉아 있어요');

  if (step.tap && step.tap.desk) return say('excited', '책상 위에서 물건을 툭툭 치고 있어요');
  if (step.bird) return say('excited', '테라스에서 새를 노리고 있어요');
  const { spot } = step, at = placeOf(now);
  if (asleep) return say('sleepy', `${at}에서 자고 있어요`);
  if (spot?.kind === 'tank' && move === 'swat') return say('excited', '수족관 유리를 툭 쳤어요');
  if (step.watch === 'tank') return say('relaxed', '수족관 앞에서 물고기를 보고 있어요');
  if (step.watch === 'deck') return say('relaxed', '테라스에서 구경하고 있어요');
  if (step.watch === 'window') return say('bored', '창가에서 빗방울을 세고 있어요');
  switch (move) {
    case 'walk': { const room = roomOf(seen.x, seen.z); return say('bored', room ? `${room}${josa(room)} 어슬렁거리고 있어요` : '사무실을 어슬렁거리고 있어요'); }
    case 'run': case 'skid': return say('excited', '우다다 뛰어다니고 있어요');
    case 'spot': case 'chase': return say('excited', '제 꼬리를 쫓고 있어요');
    case 'dizzy': return say('bored', '어지러워서 주저앉았어요');
    case 'wiggle': return say('excited', '엉덩이를 씰룩이고 있어요');
    case 'leap': return say('excited', '폴짝 뛰고 있어요');
    case 'puff': return say('aloof', '깜짝 놀라 털을 세웠어요');
    case 'swat': return say('aloof', '앞발을 휘둘렀어요');
    case 'groom': return say('relaxed', `${at}에서 세수하고 있어요`);
    case 'loaf': return say('relaxed', `${at}에서 식빵을 굽고 있어요`);
    case 'belly': return say('relaxed', `${at}에서 배를 보이고 누워 있어요`);
    case 'stretch': return say('sleepy', `${at}에서 기지개를 켜고 있어요`);
    case 'yawn': return say('sleepy', `${at}에서 하품하고 있어요`);
    case 'peek': return say('bored', `${at}에서 아래를 내려다보고 있어요`);
    case 'gaze': return say('bored', step.look === undefined ? `${at}에 앉아 있어요` : `${at}에서 두리번거리고 있어요`);
    default: return say('bored', `${at}에 앉아 있어요`);
  }
}

/** 받침이 있으면 '을', 없으면 '를'. 한글이 아니면 '를'. */
const josa = (word: string): string => { const at = word.charCodeAt(word.length - 1) - 0xac00; return at >= 0 && at < 11172 && at % 28 ? '을' : '를'; };

/** 있는 곳: '내 책상 위' · '휴게실 소파' · '테라스 벤치' · '로비'. */
function placeOf({ seen, land, me, nameOf, roomOf }: CatNow): string {
  const { spot } = seen.step, room = roomOf(seen.x, seen.z);
  if (!spot || spot.kind === 'floor') return room || '바닥';
  const owner = spot.kind === 'desk' ? land.desks.find((desk) => desk.id === spot.prop)?.owner : null;
  if (owner) return owner === me ? '내 책상 위' : `${nameOf(owner)} 님 책상 위`;
  return room && !spot.say.includes(room) && !spot.say.startsWith('테라스') && spot.kind !== 'tank' ? `${room} ${spot.say}` : spot.say;
}
