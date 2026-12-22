/**
 * 키보드 → 한 틱의 입력. 키는 자리(event.code)로 읽어 한글 입력 상태에서도 먹는다. Shift · Ctrl 은 쓰지 않는다(Windows 의 고정 키 창이
 * 뜨거나 앱 단축키가 눌린다). 이벤트를 붙이는 일은 ui/CrazyPlay.tsx 가 한다.
 */
import { isOfficeTextEntry } from '../domain/officeInput.ts';
import type { CrazyPhase } from './crazyRunner.ts';
import type { CrazyDir, CrazyInput } from './rules/types.ts';

type Act = CrazyDir | 'drop' | 'toss' | 'use';
const LEFT: Readonly<Record<string, Act>> = { KeyW: 1, KeyS: 2, KeyA: 3, KeyD: 4, Space: 'drop', KeyE: 'toss', KeyQ: 'use' };
const ARROWS: Readonly<Record<string, Act>> = { ArrowUp: 1, ArrowDown: 2, ArrowLeft: 3, ArrowRight: 4 };
const RIGHT: Readonly<Record<string, Act>> = { ...ARROWS, Slash: 'drop', Period: 'toss', Comma: 'use' };

/** 화면에 적을 키의 이름. turn 은 창문을 옮기는 두 키다. */
export interface CrazyKeyNames { walk: string; turn: string; drop: string; toss: string; use: string }
const LEFT_NAMES: CrazyKeyNames = { walk: 'WASD', turn: 'A · D', drop: 'Space', toss: 'E', use: 'Q' };
export const crazyKeyNames = (people: number, pad: number): CrazyKeyNames => (people === 1
  ? { ...LEFT_NAMES, walk: 'WASD · 방향키' }
  : pad === 0 ? LEFT_NAMES : { walk: '방향키', turn: '← · →', drop: '/', toss: '.', use: ',' });

/** 가로와 세로 가운데 어느 쪽인지. */
const axis = (dir: number): number => (dir + 1) >> 1;

interface Pressed { code: string; pad: number; act: Act; seen: boolean; gone: boolean }

export class CrazyKeys {
  private readonly pads: readonly Readonly<Record<string, Act>>[];
  /** 누른 차례. 뒤의 것이 나중에 누른 것이다. */
  private pressed: Pressed[] = [];

  /** 사람이 하나면 왼손 · 오른손 자리의 방향키를 모두 쓰고, 둘이면 왼쪽과 오른쪽으로 갈린다. */
  constructor(people: 1 | 2) { this.pads = people === 1 ? [{ ...LEFT, ...ARROWS }] : [LEFT, RIGHT]; }

  /** 키를 눌렀다. 게임 키면 참(부른 쪽이 기본 동작을 막는다). 누르고 있어 되풀이된 것은 세지 않는다. */
  down(code: string): boolean {
    const pad = this.pads.findIndex((keys) => Object.prototype.hasOwnProperty.call(keys, code));
    if (pad < 0) return false;
    const held = this.pressed.find((key) => key.code === code);
    if (held && !held.gone) return true;
    if (held) this.pressed.splice(this.pressed.indexOf(held), 1);
    this.pressed.push({ code, pad, act: this.pads[pad][code], seen: false, gone: false });
    return true;
  }

  /** 키를 뗐다. 한 번도 읽히지 않은 키(두 틱 사이에 톡 친 것)는 한 번 읽힐 때까지 남긴다. */
  up(code: string): void {
    const held = this.pressed.find((key) => key.code === code);
    if (!held) return;
    if (held.seen) this.pressed.splice(this.pressed.indexOf(held), 1);
    else held.gone = true;
  }

  /** 모두 뗀 것으로 한다(멈출 때 · 창을 떠날 때). */
  clear(): void { this.pressed = []; }

  /** 준비가 끝날 때: 기다리는 동안 톡 친 것은 버리고, 누르고 있는 것만 남긴다. */
  settle(): void { this.pressed = this.pressed.filter((key) => !key.gone); }

  input(pad: 0 | 1): CrazyInput {
    const mine = this.pressed.filter((key) => key.pad === pad), dirs = mine.flatMap(({ act }) => (typeof act === 'number' ? [act] : []));
    const dir = dirs[dirs.length - 1] ?? 0, has = (act: Act) => mine.some((key) => key.act === act);
    const input: CrazyInput = { dir, alt: dirs.filter((d) => axis(d) !== axis(dir)).pop() ?? 0, drop: has('drop'), toss: has('toss'), use: has('use') };
    for (const key of mine) key.seen = true;
    this.pressed = this.pressed.filter((key) => !(key.pad === pad && key.gone));
    return input;
  }
}

/** 판 화면의 키가 하는 일: 방으로 · 멈추고 이어 하기 · 각도 · 빨리 감기 · 그 자리에 있기 · 판의 조작. */
export type CrazyPlayKey = 'room' | 'hold' | 'angle' | 'fast' | 'stay' | 'board';

/**
 * 판 화면에서 그 키가 할 일. null 이면 받지 않는다(단추와 브라우저의 것). 판이 도는 동안에는 Tab 으로 단추에 가지 않는다 — 스치기만 해도 '방으로'
 * 에 포커스가 가서 다음 풍선 키(Space)가 판을 없앤다. 단추는 멈춘 뒤에 고른다.
 */
export function crazyPlayKey(code: string, phase: CrazyPhase, watching: boolean): CrazyPlayKey | null {
  if (code === 'Escape') return phase === 'over' ? 'room' : 'hold';
  if (code === 'KeyV') return 'angle';
  if (code === 'KeyF' && watching) return 'fast';
  if (code === 'Tab') return phase === 'ready' || phase === 'play' ? 'stay' : null;
  if (phase === 'over' && (code === 'Enter' || code === 'NumpadEnter')) return 'room';
  return phase === 'paused' ? null : 'board';
}

type Focused = { tagName?: string; type?: string; closest?: (selector: string) => unknown } | null | undefined;

/**
 * 키가 판의 것인지. 글자를 치는 칸에 포커스가 있으면 아니다. 키보드로 고른(Tab — byKeyboard) 막대의 방향키와 단추의 Space · Enter 는 그것의
 * 것이다. 마우스로 만진 뒤 포커스가 남아 있을 뿐이면 판의 것이다 — 조절판을 만지고 바로 걸어도 막대가 움직이지 않는다.
 */
export function crazyOwnsKey(code: string, focused: Focused, byKeyboard: boolean): boolean {
  if (isOfficeTextEntry(focused)) return false;
  if (!byKeyboard || !focused) return true;
  const tag = focused.tagName?.toUpperCase();
  if (tag === 'INPUT') return !code.startsWith('Arrow') && code !== 'Space';
  return !((code === 'Space' || code === 'Enter') && (tag === 'BUTTON' || tag === 'SUMMARY'));
}
