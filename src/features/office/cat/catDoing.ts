/**
 * 수첩의 '지금' — 고양이가 하는 일을 한 문장으로, 기분을 다섯 가운데 하나로 읽는다. 계획의 한 줄에서 바로 나오는 순수한 값이라 모든 PC 의 수첩에 같은
 * 말이 뜬다(이름만 보는 사람에 맞춘다: 내 무릎이면 '내 무릎').
 */
import type { CatPlay } from './catAnchor.ts';
import type { CatLand } from './catLand.ts';
import { catAsleep } from './catPlan.ts';
import type { CatSeen } from './catPlan.ts';
import { kittenRides } from './kittenPlay.ts';
import type { KittenPlay } from './kittenPlay.ts';

/** 졸림 · 신남 · 심심함 · 새침함 · 느긋함. */
export type CatFeeling = 'sleepy' | 'excited' | 'bored' | 'aloof' | 'relaxed';

export interface CatNow {
  /** 지금(ms). */
  at: number;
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
  if (tie?.kind === 'cling') return say('excited', who(tie.u, '내 얼굴에 달라붙어 있어요', ' 얼굴에 달라붙어 있어요'));
  if (tie) return say('excited', who(tie.u, '나를 졸졸 따라다니고 있어요', '을 졸졸 따라다니고 있어요'));
  const anchor = play?.anchor;
  if (anchor?.a === 'lap' && seen.y > 0 && !step.to) return say(asleep ? 'sleepy' : 'relaxed', `${who(anchor.u, '내', '')} 무릎에서 ${asleep ? '자고' : '쉬고'} 있어요`);
  if (anchor?.a === 'gift') return say('excited', step.gift?.at ? who(anchor.u, '나에게 줄 선물을 내려놓고 기다려요', '에게 줄 선물을 내려놓고 기다려요') : who(anchor.u, '선물을 물고 나에게 오고 있어요', '에게 줄 선물을 물고 가요'));
  if (anchor?.a === 'crash' && (step.tap?.stare || step.tap?.books)) return say('excited', step.tap.books ? '책장 위에서 책을 밀어내고 있어요' : `${who(anchor.u, '나', '')}${anchor.u === me ? '를' : '을'} 빤히 보면서 물건을 밀고 있어요`);
  if (anchor?.a === 'crash' && RUNNING.has(move)) return say('excited', '우당탕탕 사고를 치고 있어요');
  if (anchor?.a === 'pet' && !asleep) return say(step.way === 'shy' ? 'aloof' : 'relaxed', step.way === 'shy' ? '낯을 가리며 살피고 있어요' : who(anchor.u, '내 손길을 받고 있어요', '의 손길을 받고 있어요'));
  if (anchor?.a === 'swing' && !asleep) return say('excited', who(anchor.u, '내가 흔드는 낚싯대에 덤비고 있어요', '이 흔드는 낚싯대에 덤비고 있어요'));
  if (anchor?.a === 'mail') {
    if (!anchor.w) return say('aloof', who(anchor.u, '맡았던 쪽지를 나에게 돌려주고 있어요', '에게 맡았던 쪽지를 돌려주고 있어요'));
    if (!play?.paper || now.at < play.paper.at) return say('excited', who(anchor.u, '내 쪽지를 받으러 오고 있어요', '의 쪽지를 받으러 가고 있어요'));
    return say('aloof', '쪽지를 물고 딴청을 피우고 있어요');
  }
  if (anchor?.a === 'post') { const to = land.homes.find((one) => one.desk === anchor.p)?.owner; return say('excited', to ? who(to, '내 책상에 쪽지를 가져왔어요', ' 책상에 쪽지를 가져다주고 있어요') : '쪽지를 가져다주고 있어요'); }
  if (anchor?.a === 'meet') return say('excited', who(anchor.u, '수상한 상자를 지켜보고 있어요', '에게 온 상자를 지켜보고 있어요'));
  if (anchor?.a === 'bury' && step.way === 'sniff') return say('aloof', '이상한 냄새를 킁킁 맡고 있어요');
  if (move === 'stink') return say('aloof', '방구 냄새에 그대로 굳어 버렸어요');
  if (move === 'dig') return say('aloof', `${anchor ? who(anchor.u, '내', '의') : '누군가의'} 방구를 열심히 묻고 있어요`);
  if (anchor?.a === 'seat' && !step.spot) return say('excited', `${who(anchor.u, '내', '')} 의자를 노리고 있어요`);
  if (anchor?.a === 'seat' && anchor.m && (step.to || move === 'gaze')) return say('aloof', who(anchor.u, '나에게 의자를 비켜 주고 빤히 보고 있어요', '에게 의자를 비켜 주고 빤히 보고 있어요'));

  const { spot } = step, at = placeOf(now);
  // 러닝머신: 뛰고, 실려 나가고, 굴러떨어지고, 원래 내리려던 척한다. 누가 쓰고 있으면 뒤에서 구경한다.
  if (spot?.kind === 'belt' && move !== 'wiggle' && move !== 'leap') {
    if (seen.y === 0 && move === 'gaze') return say('bored', '러닝머신 하는 사람을 구경하고 있어요');
    return say('excited', move === 'belly' || move === 'dizzy' ? '러닝머신에서 굴러떨어졌어요' : step.to ? '러닝머신에 실려 뒤로 밀려나고 있어요' : '러닝머신에서 뛰고 있어요');
  }
  if (step.way === 'proud') return say('aloof', spot?.kind === 'mill' ? '원래 내리려던 참이었던 척하고 있어요' : spot?.kind === 'cold' ? '배고프지 않은 척하고 있어요' : '새침하게 돌아앉아 있어요');

  if (step.tap && step.tap.desk) return say('excited', '책상 위에서 물건을 툭툭 치고 있어요');
  if (step.bird) return say('excited', '테라스에서 새를 노리고 있어요');
  if (step.type !== undefined) return say('excited', `${at}에 드러누워 뭔가 치고 있어요`);
  if (spot?.kind === 'box' && step.path) return say('excited', '상자를 뒤집어쓰고 살금살금 걷고 있어요');
  if (step.tuck) return say('excited', step.tuck === 'lid' ? '상자 안에 숨어서 없는 척하고 있어요' : '상자에서 눈만 내놓고 있어요');
  if (asleep) return say('sleepy', `${at}에서 자고 있어요`);
  if (spot?.kind === 'sun' && step.path) return say('sleepy', '볕을 따라 자리를 옮기고 있어요');
  if (spot?.kind === 'cold' && move === 'gaze') return say('bored', '냉장고 앞에서 밥 달라고 울고 있어요');
  if (spot?.kind === 'chair' && move === 'gaze') return say('aloof', `${at}를 차지하고 앉아 있어요`);
  if (spot?.kind === 'mill' && move === 'gaze') return say('bored', '러닝머신을 빤히 보고 있어요');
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

export interface KittenNow {
  seen: CatSeen;
  /** 아직 끝나지 않은 반응. 까만 고양이를 따라 지내는 중이면 null. */
  play: KittenPlay | null;
  /** 까만 고양이가 사람에게 붙어 있어 그 뒤를 따라다니는 중인가. */
  heels: boolean;
  me: string;
  nameOf(u: string): string;
}
/** 수첩의 아기 고양이: 이름 밑에 붙는 한마디(까만 고양이의 기분이 적히는 자리와 같다). */
export function kittenDoing({ seen: { step, move, y }, play, heels, me, nameOf }: KittenNow): string {
  const { kid } = step, { tie, anchor } = play ?? {};
  if (tie && anchor) return `${tie.u === me ? '내' : `${nameOf(tie.u)} 님`} ${kittenRides(anchor) ? '머리 위' : '품 안'}`;
  if (anchor?.a === 'heli' && move !== 'belly') return y > 0.08 ? '날고 있음' : '날려는 중';
  if (heels) return '졸졸 따라가는 중';
  if (move === 'curl') return kid?.on ? '정대준 등에서 낮잠' : kid?.lean ? '머리만 얹고 낮잠' : '낮잠';
  if (move === 'belly') return '넘어짐';
  if (kid?.on) return '정대준 등에 올라가는 중';
  if (move === 'chase') return '제자리에서 도는 중';
  if (kid?.den) return '구멍에 숨음';
  if (kid?.bat) return '공이랑 싸우는 중';
  if (step.way === 'rub') return '얼굴 비비는 중';
  if (step.watch === 'tank') return '물고기 구경';
  if (move === 'walk' || move === 'run') return '뒤뚱뒤뚱 걷는 중';
  return '갸웃거리는 중';
}

/** 받침이 있으면 '을', 없으면 '를'. 한글이 아니면 '를'. */
const josa = (word: string): string => { const at = word.charCodeAt(word.length - 1) - 0xac00; return at >= 0 && at < 11172 && at % 28 ? '을' : '를'; };

/** 있는 곳: '내 책상 위' · '휴게실 소파' · '테라스 벤치' · '로비'. */
function placeOf({ seen, land, me, nameOf, roomOf }: CatNow): string {
  const { spot } = seen.step, room = roomOf(seen.x, seen.z);
  if (!spot || spot.kind === 'floor') return room || '바닥';
  const chair = spot.kind === 'chair', owner = chair || spot.kind === 'desk' || spot.kind === 'keys' ? land.desks.find((desk) => (chair ? desk.chair === spot.seat : desk.id === spot.prop))?.owner : null;
  if (owner) return `${owner === me ? '내' : `${nameOf(owner)} 님`} ${chair ? '의자' : spot.say}`;
  if (chair) return '의자';
  return room && !spot.say.includes(room) && !spot.say.startsWith('테라스') && spot.kind !== 'tank' ? `${room} ${spot.say}` : spot.say;
}
