/**
 * 치장을 여는 일을 센다(crazyWear.ts 의 도전과제). 판마다 하나를 만들어 그 판에서 일어난 일을 차례로 들려주면 내 자리의 것만 셈의 이름으로 알린다.
 * 규칙은 읽기만 한다. 셈은 crazyCloset.ts 가 사무실 기록에 더하고, 열렸는지는 그 셈을 볼 때마다 따진다.
 *
 * 연습 상대와 한 판도, 세부 규칙을 바꾼 판도 센다. 조절판의 단추로 아이템을 받거나 뿌리거나 방귀를 조여 오게 한 판만 그때부터 세지 않는다(spoil).
 */
import { CRAZY_TPS, GAS, ITEM } from './rules/types.ts';
import type { CrazyEvent, CrazyMatch } from './rules/types.ts';

/** 이만큼(틱) 안에 가둔 것은 한 번에 가둔 것이다. 줄기 하나가 남아 있는 시간보다 조금 길다. */
const AT_ONCE = 45;
/** '1분 안에' 와 '여러 번' 의 셋. */
const QUICK = 60 * CRAZY_TPS, MANY = 3;

export class CrazyFeats {
  spoiled = false;
  private readonly seat: number;
  private readonly count: (key: string, n: number) => void;
  /** 내가 상대를 가둔 틱 가운데 최근 것들. */
  private hits: number[] = [];
  private caught = 0;
  private saved = 0;
  /** 내가 갇힌 적이 있는지 · 끝을 이미 셌는지. */
  private fell = false;
  private done = false;

  constructor(seat: number, count: (key: string, n: number) => void) { this.seat = seat; this.count = count; }

  /** 조절판의 단추를 썼다. 이 판은 이제 세지 않는다. */
  spoil(): void { this.spoiled = true; }

  /** 틱을 돌린 뒤에, 그 틱에 일어난 일로 부른다. 판이 끝난 틱이면 끝도 센다 — 그 뒤에 터지는 풍선이나 누른 단추는 이 판의 것이 아니다. */
  hear(match: CrazyMatch, events: readonly CrazyEvent[]): void {
    if (this.spoiled || this.done) return;
    const { seat: me, count } = this, { tick, players } = match, mine = players[me];
    let booms = 0;
    for (const e of events) {
      if (e.t === 'boom') { if (e.seat === me) booms += 1; }
      else if (e.t === 'caught') {
        if (e.seat === me) { this.fell = true; if (e.by === me) count('crazySelf', 1); }
        else if (e.by === me && players[e.seat].team !== mine.team) this.hit(tick, e.gas, tick < mine.sandeUntil);
      } else if (e.t === 'saved') {
        if (e.by !== me) continue;
        count('crazySave', 1);
        if (++this.saved === MANY) count('crazySaveThree', 1);
      } else if (e.t === 'pick') { if (e.seat === me && e.item === ITEM.cola) count('crazyCola', 1); }
      else if (e.t === 'toss') { if (e.seat === me) count('crazyThrow', 1); }
      else if (e.t === 'flush') { if (e.seat === me) count('crazyFlush', 1); }
    }
    if (booms > 0) count('crazyBoom', booms);
    if (booms >= MANY) count('crazyChain', 1); // 이어 터지는 것은 모두 같은 틱이다
    if (events.some((e) => e.t === 'over')) this.over(match);
  }

  private hit(tick: number, gas: number, sande: boolean): void {
    const { count } = this;
    this.hits = [...this.hits.filter((at) => tick - at < AT_ONCE), tick];
    count('crazyCatch', 1);
    if (this.hits.length === 2) count('crazyDouble', 1);
    if (this.hits.length === MANY) count('crazyTriple', 1);
    if (++this.caught === MANY) count('crazyThree', 1);
    if (gas === GAS.poop) count('crazyPoop', 1);
    if (gas === GAS.puff) count('crazyPuff', 1);
    if (sande) count('crazySande', 1);
  }

  /** 판이 끝났으면 끝까지 한 것과 이긴 것을 센다. 몇 번을 불러도 한 번이다. */
  over(match: CrazyMatch): void {
    const { over, players, closing } = match, { count } = this;
    if (this.spoiled || this.done || !over) return;
    this.done = true;
    count('crazyDone', 1);
    if (over.winner !== players[this.seat].team) return;
    count('crazyWin', 1);
    if (over.at <= QUICK) count('crazyQuick', 1);
    if (closing && over.at >= closing.from) count('crazyRush', 1);
    if (!this.fell) count('crazyClean', 1);
    if (match.mode === 'boss') count('crazyLullaby', 1);
  }
}
