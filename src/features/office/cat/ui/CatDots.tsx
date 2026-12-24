/** 수첩의 도트 그림 하나. 캔버스의 점을 화면의 점에 하나씩 맞추고 비워서 건넨다 — 받은 쪽은 canvas.width · height 안에 도트를 정수 배로 찍기만 하면 뭉개지지 않는다. */
import { useCallback, useEffect, useRef } from 'react';

/** 움직이는 그림은 1초에 11장이다. */
const FRAME = 1000 / 11;

/** 크기가 정해졌을 때와 다시 그려질 때 한 장씩, moving 이면 그 사이에도 움직인다(창이 가려지면 멈춘다). seconds 는 나타난 뒤로 흐른 시간이고, 움직이지 않으면 0 이다. wide 는 세로에 견준 가로다. */
export function CatDots({ paint, moving = false, wide = 1 }: { paint(canvas: HTMLCanvasElement, seconds: number): void; moving?: boolean; wide?: number }) {
  const ref = useRef<HTMLCanvasElement>(null), size = useRef<ResizeObserverSize | null>(null), now = useRef({ paint, moving, born: 0 });
  now.current.paint = paint; now.current.moving = moving;
  const draw = useCallback(() => {
    const canvas = ref.current, box = size.current, { born } = now.current;
    if (!canvas || !box) return;
    // 크기를 다시 적으면 앞 장이 지워진다.
    canvas.width = box.inlineSize; canvas.height = box.blockSize;
    now.current.paint(canvas, now.current.moving ? (performance.now() - born) / 1000 : 0);
  }, []);
  useEffect(() => {
    now.current.born = performance.now();
    // 화면의 점으로 잰다: 배율(125% · 150%)이 바뀌어도 캔버스의 한 점이 화면의 한 점이다.
    const watch = new ResizeObserver(([entry]) => { [size.current] = entry.devicePixelContentBoxSize; draw(); });
    if (ref.current) watch.observe(ref.current, { box: 'device-pixel-content-box' });
    return () => watch.disconnect();
  }, [draw]);
  useEffect(draw);
  useEffect(() => {
    if (!moving) return undefined;
    let timer = 0;
    const turn = () => { window.clearInterval(timer); if (!document.hidden) timer = window.setInterval(draw, FRAME); };
    turn();
    document.addEventListener('visibilitychange', turn);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', turn); };
  }, [moving, draw]);
  // 크기는 여기서 못 박는다: 칸이 캔버스의 점 수를 따라가면 재서 적을 때마다 커진다.
  return <canvas ref={ref} style={{ width: '100%', aspectRatio: wide }} aria-hidden="true" />;
}
