/**
 * 내 책상에 내가 해 둔 것(소품과 모니터 수)을 쥔 자리 — 패널(ui/OfficeMyDeskPanel.tsx)이 고치고 무대(render/OfficeStage.ts)가 그린다.
 * three·DOM·React 가 없다. 규칙은 domain/officeDeskTop.ts 의 순수 함수가 정한다.
 *
 * **꾸미기 권한과 따로다**: 배치(OfficeDecoStore — canEdit 인 계정만 고친다)와 달리 여기에는 권한 값이 없다. 사무실에 들어온 사람이면
 * 누구나 자기 책상에 한 일을 고친다. 배치의 되돌리기 기록에도 들어가지 않는다(가구를 되돌려도 내 소품은 그대로다).
 *
 * 저장: 고칠 때마다 onCommit 을 부른다 — 받는 쪽(OfficeView)이 배치 파일의 myDesk 칸에 적는다. 끄는 동안과 방향키를 눌러 둔
 * 동안(save 가 false)에는 화면만 따라가고, 손을 놓을 때(commit) 한 번 저장한다.
 *
 * 받기(같이 있기): 다른 곳에서 저장한 내 책상이 오면 receive 로 바꾼다 — 화면은 똑같이 따라가지만 onCommit 은 부르지 않는다.
 */
import type { OfficeMyDesk, OfficeProp } from '../../../shared/officeLayout.ts';
import {
  emptyOfficeMyDesk, officeMyDeskAdd, officeMyDeskDropKind, officeMyDeskMove, officeMyDeskNudge, officeMyDeskRemove, officeMyDeskWithScreens,
  officeMyDeskWithoutLook,
} from './officeDeskTop.ts';

export interface OfficeDeskStoreOptions {
  /** 저장해 둔 것(없으면 빈 책상). */
  initial?: OfficeMyDesk | null;
  /** 내 책상에 한 일이 바뀌었다. 저장할 수 없는 날에는 주지 않는다(바꾼 것은 화면을 떠나면 사라진다). */
  onCommit?: (mine: OfficeMyDesk) => void;
}

export class OfficeDeskStore {
  /** 모니터를 직접 놓으면 개인 설정도 새 배치를 따르게 한다. */
  usePlacedMonitor(){ this.dropLook('screens'); }
  private state: OfficeMyDesk;
  /** 마지막으로 저장하라고 넘긴 값. 끄는 동안 바뀐 것이 있는지 commit 이 이것과 견준다. */
  private kept: OfficeMyDesk;
  private readonly onCommit: ((mine: OfficeMyDesk) => void) | undefined;
  private readonly listeners = new Set<() => void>();

  constructor(options: OfficeDeskStoreOptions = {}) {
    this.state = options.initial ?? emptyOfficeMyDesk();
    this.kept = this.state;
    this.onCommit = options.onCommit;
  }

  readonly getState = (): OfficeMyDesk => this.state;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  /** 소품을 하나 올린다. 올린 소품의 순서를 돌려준다. 한도에 닿았거나 모르는 종류면 -1. */
  add(kind: string, screens: number): number {
    const next = officeMyDeskAdd(this.state, kind, screens);
    if (!next) return -1;
    this.put(next, true);
    return next.items.length - 1;
  }

  /** 소품을 옮긴다(눈금의 자리). save 가 false 면 끄는 중이다 — 화면만 따라가고 저장은 commit 이 한다. */
  move(index: number, x: number, z: number, screens: number, save = true): void {
    this.put(officeMyDeskMove(this.state, index, x, z, screens), save);
  }

  /**
   * 소품을 눈금 몇 칸만큼 민다(방향키). save 가 false 면 눌러 둔 키가 되풀이되는 중이다 — 끄는 것처럼 화면만 따라가고,
   * 키를 뗄 때(commit) 한 번 저장한다(누르고 있는 동안 배치 파일을 되풀이해 쓰지 않는다).
   */
  nudge(index: number, dx: number, dz: number, screens: number, save = true): void {
    this.put(officeMyDeskNudge(this.state, index, dx, dz, screens), save);
  }

  remove(index: number): void {
    this.put(officeMyDeskRemove(this.state, index), true);
  }

  /** 그 종류의 소품을 모두 치운다(직접 그린 소품의 그림을 지울 때). 치운 개수를 돌려준다. */
  dropKind(kind: string): number {
    const before = this.state.items.length, next = officeMyDeskDropKind(this.state, kind);
    this.put(next, true);
    return before - next.items.length;
  }

  /** 내 책상의 모니터 수를 고른다. desk 는 지금의 내 책상(배치의 가구) — 배치의 값과 같은 것을 고르면 덮어쓴 것을 지운다. */
  setScreens(desk: Pick<OfficeProp, 'kind' | 'look'>, value: number): void {
    this.put(officeMyDeskWithScreens(this.state, desk, value), true);
  }

  /**
   * 내가 덮어 둔 모양 옵션 하나를 지운다(꾸미기에서 내 책상의 그 옵션을 다시 골랐다 — 그 뒤로는 배치의 값이 보인다).
   * 덮어 둔 것이 없으면 아무 일도 없다(저장도 하지 않는다).
   */
  dropLook(key: string): void {
    this.put(officeMyDeskWithoutLook(this.state, key), true);
  }

  /** 끌던 것을 놓았다: 저장하지 않은 것이 있으면 저장한다. */
  commit(): void {
    if (this.state === this.kept) return;
    this.kept = this.state;
    this.onCommit?.(this.state);
  }

  /** 받은 것으로 바꾼다: 듣는 쪽에는 알리고 저장하라고는 하지 않는다(받은 것을 파일에 적는 일은 부르는 쪽이 한다). 끄던 것은 받은 것이 이긴다. */
  receive(mine: OfficeMyDesk): void {
    this.kept = mine;
    this.put(mine, false);
  }

  private put(next: OfficeMyDesk, save: boolean): void {
    if (next !== this.state) {
      this.state = next;
      for (const listener of [...this.listeners]) listener();
    }
    if (save) this.commit();
  }
}
