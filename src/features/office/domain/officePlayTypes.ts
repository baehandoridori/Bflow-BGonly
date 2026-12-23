/**
 * 사람끼리 하는 일(인사 · 하이파이브 · 손잡기 · 들기 · 던지기)의 모양 — 계산(domain/officePlay.ts)과 무대(render/OfficeStage.ts)가 같이 쓴다.
 * 걷기 계산 위에 얹는다: 놀이 중인 사람은 poseOf 의 모습으로, 나머지는 걷기 계산 그대로 그린다.
 */
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import type { OfficeDeedAsk, OfficeLiveDeed } from '../../../shared/officeDeed.ts';
import type { OfficeGrid } from './officeGrid.ts';
import type { OfficeSink } from './officeFlush.ts';

/** 사무실에 걸어 들어와 있는 한 사람(나 포함). 앱만 켜 둔 사람은 넣지 않는다. 자리는 걷기 계산의 것이다(놀이의 모습이 아니라). */
export interface OfficePlayPerson {
  u: string;
  x: number; z: number; dir: OfficeFacing; moving: boolean; walkT: number;
  seated: boolean;
  /** 이미 이동 신호에 실린 동료의 러닝머신 단계. 화면 효과에만 사용. */
  boost?: number;
  /** 장난을 받는다: 새 버전이고 '장난 받지 않기'를 켜지 않았다. 아니면 인사만 되고, 던져진 사람에게는 가구와 같다. */
  plays: boolean;
  /**
   * 이 PC 의 화면에만 있는 시험용 인물(domain/officeDummies.ts)이다. 진짜 사람을 던질 때 둘레(near)에 넣지 않고, 시험용 인물을 던질 때는
   * 진짜 사람(나 말고)을 넣지 않는다 — 남의 화면에는 시험용 인물이 없어 계산이 어긋난다.
   */
  dummy?: true;
}

/** 무대의 지금. 부를 때마다 새로 묻는다. */
export interface OfficePlayWorld {
  me(): string;
  grid(): OfficeGrid;
  people(): readonly OfficePlayPerson[];
  /** 내가 지금 놀이에 들어가도 되는가: 서 있고, 열어 둔 패널이 없고, 꾸미는 중이 아니다. */
  free(): boolean;
}

/** 안내 줄에 한 줄로 알릴 일. no 지금은 안 된다(답이 없다) · hi 나에게 인사했다 · lifted 나를 들었다 · led 내 손을 잡았다. */
export interface OfficePlayNote { kind: 'no' | 'hi' | 'lifted' | 'led'; u: string }

export interface OfficePlayOptions {
  throwPower?:(by:string)=>number;
  flyOut?:(by:string,to:string,x:number,z:number,ix:number,iz:number,power:number)=>boolean;
  /** 던져진 사람이 빠지는 자리(변기)들과, 빠졌을 때 그 뒤를 맡는 곳(render/BaePlay.ts). at 은 닿은 자리와 그때의 각이다. domain/officeFlush.ts */
  sinks?:()=>readonly OfficeSink[];
  flush?:(u:string,at:{x:number;z:number;roll:number},sink:string)=>void;
  world: OfficePlayWorld;
  /** 모두에게 알린다(통로로). */
  send(deed: OfficeLiveDeed): void;
  /** 머리 위의 짧은 말('으아아' · '쿵' · '짝!' · '안녕하세요'). */
  say(u: string, text: string): void;
  note(note: OfficePlayNote): void;
  /** 그 사람이 방금 이 일을 했다(그린 동작의 첫 칸 — 일은 이미 일어났고 그림을 기다리지 않는다). */
  did?(u: string, act: 'hi' | 'five' | 'throw'): void;
  /**
   * 그 사람이 놀이에서 풀려나 여기에 섰다. 나면 걷기 계산의 나를 세우고 모두에게 알린다(다음 장의 움직임 소식). 남이면 걷기 계산의 그 사람을
   * 그 자리로 옮기기만 한다 — 그 사람의 PC 가 보내는 다음 소식이 올 때까지 옛 자리로 튀지 않게.
   */
  place(u: string, spot: { x: number; z: number; dir: OfficeFacing }): void;
  /** 걷던 것은 그대로 두고 내 지금 자리를 모두에게 한 번 알린다(날아온 사람을 나는 비켜 갔는데 남의 화면에서는 맞았을 수 있다). */
  tell(): void;
}

/** 놀이 중인 사람의 모습. */
export interface OfficePose {
  x: number; z: number; dir: OfficeFacing; moving: boolean; walkT: number;
  /** 바닥에서 뜬 높이(칸). 누우면 조금 음수다. */
  lift: number;
  /** 그림을 화면에서 돌리는 각(라디안). 0 이면 서 있다. */
  roll: number;
}

/**
 * 내가 지금 무엇을 하는 중인지. ask 답을 기다린다 · carry 들고 있다 · hand 손을 이끈다 · carried 들렸다 · led 손에 이끌려 간다 ·
 * tumble 날아가거나 구르거나 누워 있다. carried · led · tumble 이면 무대는 걷기 계산을 멈추고 나를 poseOf(me) 의 자리에 둔다.
 */
export type OfficeMyPlay = 'none' | 'ask' | 'carry' | 'hand' | 'carried' | 'led' | 'tumble';

/** 놀이에서 그 사람의 자리: 들려 있다 · 던져져 날아간다(일어설 때까지) · 맞아서 구른다 · 들고 있다 · 손을 잡고 있다(둘 다). */
export type OfficePlayRole = 'carried' | 'flung' | 'fallen' | 'carry' | 'hand';

export interface OfficePlayApi {
  /** 남의 일 하나(a · y · l · t 만 본다). from 은 보낸 사람의 계정 id. */
  hear(from: string, deed: OfficeLiveDeed): void;
  /** 남의 움직임 소식이 왔다. going 은 걷는 중(g · p)인지. 들려 있다고 알던 사람이 걷고 있으면 이미 빠져나온 것이다. */
  moved(u: string, spot: { x: number; z: number; dir: OfficeFacing }, going: boolean): void;
  /**
   * F 로 닿는 사람: 가까이 있고(1.25칸) 놀이 중이 아닌 사람 가운데 가장 가까운 하나. 앉은 사람도 된다(인사). 내가 앉았거나 놀이 중이면 null.
   * skip 이 참인 사람은 세지 않는다(그다음으로 가까운 사람을 본다) — 무대가 장외로 날아간 사람을 뺀다(그 사람의 자리는 던져진 곳에 남아 있다).
   */
  target(skip?: (u: string) => boolean): string | null;
  /** 그 사람에게 지금 할 수 있는 것(메뉴의 차례 그대로). */
  acts(u: string): readonly OfficeDeedAsk[];
  /** 메뉴에서 골랐다. 할 수 없으면 false. */
  ask(a: OfficeDeedAsk, to: string): boolean;
  /** 들고 있는 사람을 그쪽(세계의 방향)으로 던진다. 들고 있지 않거나 아직 쉬는 중이면 false. */
  throwTo(dx: number, dz: number): boolean;
  /** 놓는다 · 빠져나온다(carry · hand · carried · led · ask). 그럴 것이 없으면 false. */
  letGo(): boolean;
  /** 한 장. reduce 는 움직임 '최소'. busy 는 시간이 흘러야 한다, changed 는 그려야 한다. */
  step(dt: number, reduce: boolean): { busy: boolean; changed: boolean };
  mine(): { state: OfficeMyPlay; who: string | null };
  poseOf(u: string): OfficePose | null;
  roleOf(u: string): OfficePlayRole | null;
  /** 새로 들어온 사람이 있다: 내가 들려 있거나 이끌려 가는 중이면 그 사실을 한 번 더 알린다. */
  greet(): void;
  /** 통로가 끊겼거나 창이 가려졌거나 사무실을 떠난다: 모두 제자리에 내려놓는다(보낼 수 있으면 놓았다고 알린다). */
  clear(): void;
}
