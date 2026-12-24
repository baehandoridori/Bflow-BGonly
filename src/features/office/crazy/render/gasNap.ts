/**
 * 방의 무대에서 흘리는 방귀 유체. 방은 오래 켜 두는 화면이라 누가 뀌어 줄기가 난 때부터 다 사라질 때까지만 흐르고, 그 밖에는 아무 계산도 하지 않는다.
 * 잠깐이고 한 칸짜리 줄기라 그래픽카드를 따로 깨우지 않고 CPU 계산을 그대로 쓴다. 흐름과 색은 판의 것과 같다.
 */
import type { CrazyMapId, CrazyMatch } from '../rules/types.ts';
import { CpuGas } from './gasCpu.ts';

/** 줄기가 걷힌 뒤로 남은 방귀까지 다 사라지는 시간(초). */
const LINGER = 1.2;

export class NapGas extends CpuGas {
  private left = 0;
  private map: CrazyMapId | null = null;

  get awake(): boolean { return this.left > 0; }

  step(dt: number, match: CrazyMatch, hues?: readonly number[]): void {
    const moved = match.map !== this.map, left = match.jets.length > 0 ? LINGER : moved ? 0 : Math.max(0, this.left - dt);
    // 다 사라졌거나 다른 맵으로 옮겨 갔으면 비운다. 칸의 자리가 맵마다 다르다.
    if (moved || (left === 0 && this.awake)) this.reset();
    this.left = left; this.map = match.map;
    if (left > 0) super.step(dt, match, hues);
  }

  draw(g: CanvasRenderingContext2D, x: number, y: number, cellH: number): void { if (this.awake) super.draw(g, x, y, cellH); }
}
