/**
 * 얼음땡 기믹의 그림(v1.177.0): 바닥에 남은 방구 구름 · 유령의 구름 · 막힌 변기의 김, 그리고 정전 때 술래가 든 라이터의 불꽃.
 * 판에 있는 사람의 화면에만 있다 — 사무실의 진짜 방구(OfficeGas)와 섞지 않는다. 섞으면 판이 길어질수록 방 공기가 차서 모두 쓰러진다.
 * 어디에 언제부터 있는지는 방장의 판(freezeGame.ts 의 Mark)이 정하고, 여기서는 그 자리를 나이에 맞춰 그리기만 한다.
 * 알갱이는 방구 점화의 묶음(officeFireLayer.ts)을 그대로 쓴다 — 단으로 끊고 점으로 섞는 그 도트 모양이다.
 */
import type { Object3D } from 'three';
import { CLOG, GHOST_SMOG, TRICK, type Mark } from '../club/freezeGame.ts';
import { OfficeFireLayer } from './officeFireLayer.ts';

/** 알갱이 하나의 자리: 가운데에서의 쪽 · 거리 · 높이 · 크기. 구름마다 같은 배열을 돌려 쓴다. */
const PUFFS = Array.from({ length: 22 }, (_, i) => {
  const turn = i * 2.39996, far = Math.sqrt((i + .5) / 22);
  return { x: Math.cos(turn) * far, z: Math.sin(turn) * far, y: .22 + .62 * ((i * .618) % 1) * (1 - far * .5), size: .62 + .34 * ((i * .37) % 1), seed: (i * .271) % 1 };
});

export class FreezeFx {
  private readonly soft = new OfficeFireLayer(400, 'soft', 2);
  private readonly flame = new OfficeFireLayer(8, 'flame', 3);

  constructor(world: Object3D) {
    world.add(this.soft.mesh, this.flame.mesh);
  }

  /** now 는 판의 시각(ms). torch 는 술래의 불꽃 자리(정전일 때만). 그린 것이 있으면 true. */
  draw(marks: readonly Mark[], now: number, torch: { x: number; z: number } | null, shows: (x: number, z: number) => boolean, reduce: boolean): boolean {
    const { soft, flame } = this;
    let drawn = false;
    soft.begin(); flame.begin();
    for (const mark of marks) {
      if (!shows(mark.x, mark.z)) continue;
      const age = Math.max(0, now - mark.at);
      drawn = true;
      if (mark.kind === CLOG) {
        // 막힌 변기: 구멍 위로 옅은 김이 오른다. 뛰어드는 장면이 끝난 뒤부터.
        if (age < TRICK.dunk || age > TRICK.clog) continue;
        for (let i = 0; i < 3; i++) {
          const k = reduce ? .3 + i * .2 : (age / 2600 + i / 3) % 1;
          soft.push(mark.x + Math.sin(k * 5 + i) * .1, .5 + k * .8, mark.z + .15, .34 + k * .3, .52, .5, .36, .5 * (1 - k), i * .3);
        }
        continue;
      }
      if (age > TRICK.stink) continue;
      const ghost = mark.kind === GHOST_SMOG;
      // 뿡 하고 한 번에 부풀었다가, 끝날 무렵 흩어지며 옅어진다.
      const grow = 1 - Math.pow(1 - Math.min(1, age / 260), 3), fade = Math.min(1, (TRICK.stink - age) / 1500), wide = TRICK.radius * grow * (1.12 - .12 * fade);
      const drift = reduce ? 0 : age / 1000;
      for (const p of PUFFS) {
        const sway = drift * .5 + p.seed * 6.28;
        soft.push(mark.x + p.x * wide + Math.sin(sway) * .07, p.y * grow + (1 - fade) * .35, mark.z + p.z * wide * .92 + Math.cos(sway) * .05,
          p.size * (.5 + .5 * grow), ghost ? .72 + p.seed * .1 : .66 + p.seed * .12, ghost ? .84 : .7 + p.seed * .06, ghost ? .9 : .26, (ghost ? .5 : .62) * fade, p.seed);
      }
    }
    if (torch && shows(torch.x, torch.z)) {
      const wob = reduce ? 0 : Math.sin(now / 32) * .02;
      flame.setGlow(true);
      flame.push(torch.x + wob, .95, torch.z, .24, 1, .82, .42, .95, .3);
      flame.push(torch.x - wob, 1.06, torch.z, .17, 1, .55, .15, .8, .7);
      drawn = true;
    }
    soft.end(); flame.end();
    return drawn;
  }

  dispose(): void { this.soft.dispose(); this.flame.dispose(); }
}
