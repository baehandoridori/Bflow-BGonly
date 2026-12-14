/**
 * 담배 — 누가 피우는 중인지와 그 박자. three 도 DOM 도 없다. 연기는 domain/officeGas.ts 의 puff, 그림은 render/officeCigarette.ts 가 맡는다.
 *
 * 서로 알리는 것은 '지금부터 몇 초 동안 피운다'({ k: 'k', t }) 하나다: 불을 붙인 때를 알면 모금과 연기는 저마다 같은 박자로 스스로 만든다.
 * 시간은 흐른 장(dt)이 아니라 시계(now, ms)로 잰다 — 창이 가려져 그리지 못한 동안에도 담배는 타고, 돌아왔을 때 밀린 연기를 쏟지 않는다.
 */
import { OFFICE_DEED } from '../../../shared/officeDeed.ts';

/**
 * every 초마다 한 모금: 그 맨 앞의 draw 초 동안 빨고(불씨가 밝아진다), blow 초에 연기를 내뿜는다. 한 대(40초)에 열한 모금이다.
 * ash 는 꺼진 불씨가 재로 남아 있는 시간(초), again 은 불을 붙이고 다시 붙일 수 있을 때까지(ms — C 를 연달아 눌러도 소식이 쏟아지지 않게).
 */
export const OFFICE_SMOKE = { every: 3.75, draw: 0.9, blow: 1.2, ash: 0.35, again: 800 } as const;
/** 나. 계정 id 는 빈 글이 될 수 없다 — 혼자 보는 사무실(아직 내 id 가 없다)에서도, 뒤늦게 id 를 받아도 그대로다. */
export const OFFICE_SMOKE_ME = '';

/** 불씨의 밝기: 물고만 있을 때, 움직임 '최소'일 때(깜빡이지 않는다), 꺼진 재. */
const REST = 0.25, STILL = 0.5, ASH = -1;

/** 불을 붙이고 age 초가 지나는 동안 내뿜은 모금의 수. */
export function officeSmokePuffs(age: number): number {
  return age < OFFICE_SMOKE.blow ? 0 : Math.floor((age - OFFICE_SMOKE.blow) / OFFICE_SMOKE.every) + 1;
}

interface Smoker { lit: number; until: number; puffs: number }

export class OfficeSmokers {
  private readonly list = new Map<string, Smoker>();

  /**
   * seconds 초 동안 피운다. 이미 피우는 중이면 남은 시간만 고치고 처음부터 다시 피우지 않는다(false). 한 대보다 적게 남았으면 피우던 중에 알게 된
   * 것이다 — 그만큼 탄 담배로 시작해 박자를 맞춘다.
   */
  light(u: string, seconds: number, now: number): boolean {
    const known = this.list.get(u), until = now + seconds * 1000;
    if (known && now < known.until) { known.until = until; return false; }
    const age = Math.max(0, OFFICE_DEED.smoke - seconds);
    this.list.set(u, { lit: now - age * 1000, until, puffs: officeSmokePuffs(age) });
    return true;
  }

  /** 끈다. 피우는 중이 아니었으면 false. */
  out(u: string, now: number): boolean {
    const one = this.list.get(u);
    if (!one || now >= one.until) return false;
    one.until = now;
    return true;
  }

  /** 여기 없는 사람의 것을 치운다(떠났다 · 통로가 끊겼다). 나는 남는다. */
  keep(here: (u: string) => boolean): void {
    for (const u of [...this.list.keys()]) if (u !== OFFICE_SMOKE_ME && !here(u)) this.list.delete(u);
  }

  burning(u: string, now: number): boolean {
    const one = this.list.get(u);
    return !!one && now < one.until;
  }

  /** 남은 시간(초, 정수). 0.5초도 남지 않았거나 피우지 않으면 0. */
  left(u: string, now: number): number {
    const one = this.list.get(u);
    return one && now < one.until ? Math.round((one.until - now) / 1000) : 0;
  }

  /** 지금 피우는 남들. */
  others(now: number): string[] {
    return [...this.list].filter(([u, one]) => u !== OFFICE_SMOKE_ME && now < one.until).map(([u]) => u);
  }

  /** 그 사람의 불씨: 0~1, 막 껐으면 음수(재), 물고 있지 않으면 null. still 은 움직임 '최소'. */
  ember(u: string, now: number, still: boolean): number | null {
    const one = this.list.get(u);
    if (!one || now >= one.until + OFFICE_SMOKE.ash * 1000) return null;
    if (now >= one.until) return ASH;
    if (still) return STILL;
    const phase = ((now - one.lit) / 1000) % OFFICE_SMOKE.every, draw = phase < OFFICE_SMOKE.draw ? Math.sin(Math.PI * phase / OFFICE_SMOKE.draw) : 0;
    // 여덟 단으로 끊는다: 눈에 같아 보이는 밝기로 같은 그림을 거듭 그리지 않게.
    return Math.round((REST + (1 - REST) * draw) * 8) / 8;
  }

  /**
   * 한 장. 내뿜을 때가 된 사람마다 puff 를 한 번 부른다(first 는 그 담배의 첫 모금) — 그리지 못한 동안 밀린 모금은 한 번으로 친다.
   * 물고 있는 사람이 있으면(막 끈 재도) true: 시간이 흘러야 한다.
   */
  step(now: number, puff: (u: string, first: boolean) => void): boolean {
    for (const [u, one] of [...this.list]) {
      if (now < one.until) {
        const due = officeSmokePuffs((now - one.lit) / 1000);
        if (due <= one.puffs) continue;
        one.puffs = due;
        puff(u, due === 1);
      } else if (now >= one.until + OFFICE_SMOKE.ash * 1000) this.list.delete(u);
    }
    return this.list.size > 0;
  }
}
