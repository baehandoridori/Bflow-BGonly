/**
 * 갇힌 사람을 감싼 방귀 방울의 도트. 누가 무슨 색으로 가뒀든 속에서 도는 것은 누런 방귀색이다 — 방귀 줄기의 초록보다 누레서 풀밭에서도 갈라져 보인다.
 * 사람 뒤에 까는 짙은 가스와 사람 앞을 가리는 옅은 가스를 따로 두어, 어느 바닥에서도 또렷하면서 누가 갇혔는지 보인다. 셈은 순수하고 그리기는 CrazyBoard 가 한다.
 */

/** 방울의 반지름과 출렁이는 폭, 그림의 한 변(도트). */
const BUBBLE = 25, SWAY = 1.1, HALF = 28;
export const BUBBLE_SIZE = HALF * 2 + 1;
/** 가스가 한 바퀴 도는 그림의 수. */
export const BUBBLE_FRAMES = 36;

type Tone = readonly [number, number, number];
/** 방귀색 네 단(밝은 것부터)과 테두리. */
const FART: readonly [Tone, Tone, Tone, Tone] = [[240, 242, 170], [206, 214, 100], [161, 173, 66], [108, 120, 44]], EDGE: Tone = [54, 60, 22];
const css = (tone: Tone): string => `rgb(${tone.join(',')})`;
/** 둘레 줄의 남은 시간 · 지나간 시간의 색과, 새어 나오는 김의 색. */
export const BUBBLE_LEFT = '#fffbe0', BUBBLE_SPENT = css(FART[3]), BUBBLE_REEK = [css(FART[1]), css(FART[2])] as const;

export interface BubbleFrame {
  /** 사람 뒤 · 앞에 그릴 점(RGBA). */ back: Uint8ClampedArray; front: Uint8ClampedArray;
  /** 남은 시간 줄의 점: 그림 안의 자리와, 위에서 시계 방향으로 몇 바퀴째인지(0~1). */ rim: readonly { x: number; y: number; at: number }[];
}

/** 방울 한 장. frame 은 0 부터 BUBBLE_FRAMES 까지이고 끝과 처음이 이어진다. */
export function bubbleFrame(frame: number): BubbleFrame {
  const turn = (frame / BUBBLE_FRAMES) * Math.PI * 2, back = new Uint8ClampedArray(BUBBLE_SIZE * BUBBLE_SIZE * 4), front = new Uint8ClampedArray(back.length), rim: { x: number; y: number; at: number }[] = [];
  for (let y = -HALF; y <= HALF; y++) for (let x = -HALF; x <= HALF; x++) {
    const far = Math.hypot(x, y), angle = Math.atan2(y, x), edge = BUBBLE + Math.cos(angle * 2) * Math.sin(turn * 2) * SWAY, i = ((y + HALF) * BUBBLE_SIZE + x + HALF) * 4;
    if (far >= edge + 1) continue;
    if (far > edge) { back.set([...EDGE, 255], i); continue; }
    // 바깥으로 갈수록 뒤처져 도는 소용돌이. 왼쪽 위에서 빛이 든다.
    const e = far / edge, spin = turn + far / 9, a = (x * Math.cos(spin) - y * Math.sin(spin)) / 5, b = (x * Math.sin(spin) + y * Math.cos(spin)) / 5, light = (-x - y * 1.4) / 50;
    const thick = (Math.sin(a + 1.4 * Math.sin(b * 0.9 + 1)) + 0.8 * Math.sin(b * 1.3 + 1.2 * Math.sin(a * 1.1))) * 0.75 + light, tone = thick > 0.85 ? 0 : thick > -0.1 ? 1 : thick > -0.85 ? 2 : 3;
    back.set([...FART[e > 0.88 && light < 0.1 ? Math.min(3, tone + 1) : tone], 240], i);
    // 얼굴이 있는 가운데는 옅고, 둘레와 소용돌이 · 발치는 짙다.
    front.set([...FART[tone], Math.round(255 * Math.min(0.95, 0.22 + e * e * 0.5 + (thick > 0.4 ? 0.3 : 0) + Math.max(0, y / BUBBLE) * 0.3))], i);
    if (far > edge - 2.2) rim.push({ x: x + HALF, y: y + HALF, at: (angle / (Math.PI * 2) + 1.25) % 1 });
  }
  return { back, front, rim };
}

/** 사람 앞을 가리는 가스의 짙기(0~1): 막 갇혔을 때는 얼굴이 훤히 보이고, 갈수록 짙어지다가 터진다. left 는 남은 시간의 몫이다. */
export const bubbleVeil = (left: number): number => 1 - 0.4 * left;
