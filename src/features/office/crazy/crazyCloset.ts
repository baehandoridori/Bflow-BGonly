/**
 * 옷장: 이 계정이 지금까지 한 일의 셈. 셈은 사무실 기록에서 읽고(domain/officeRecords.ts — 이 PC 에 적히고 다른
 * 기록과 함께 계정에 맞춰진다), 게임에서 는 것은 기록에 알리면서 여기에도 더해 바로 쓴다. 계정이 없으면 켜 둔 동안만 센다.
 */
import { recordActivity } from '../domain/activityRecords.ts';
import { readOfficeRecords } from '../domain/officeRecords.ts';
import { crazyNewPieces } from './crazyWear.ts';
import type { CrazyCounts, CrazyPieceAt } from './crazyWear.ts';

export class CrazyCloset {
  counts: CrazyCounts;
  private readonly user: string | undefined;

  constructor(user: string | undefined) { this.user = user; this.counts = user ? readOfficeRecords(user).counts : {}; }

  /** 한 일을 더한다. 그것으로 새로 열린 조각을 준다. */
  add(key: string, n: number): readonly CrazyPieceAt[] {
    const before = this.counts;
    this.counts = { ...before, [key]: (before[key] ?? 0) + n };
    if (this.user) recordActivity(this.user, key, n);
    return crazyNewPieces(before, this.counts);
  }
}
