/**
 * 화면의 공기 한 장(render/crazyAir.ts). 게임이 열려 있는 동안 방과 판에 걸쳐 그대로 이어지고, 두 화면은 onAir 로 받은 것에 말을 건다.
 * 마우스가 지나간 자리에는 옅은 방귀가 남고, 누르면 뿡 샌다. 움직임을 줄였거나 못 쓰는 PC 면 없다(null) — 공기로 알리는 것은 모두 글로도 있다.
 */
import { useEffect, useRef } from 'react';
import { CrazyAir } from '../render/crazyAir';

export function CrazyAirLayer({ reduce, onAir }: { reduce: boolean; onAir(air: CrazyAir | null): void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = box.current!.parentElement!, canvas = document.createElement('canvas');
    if (reduce) return undefined;
    box.current!.append(canvas);
    const air = CrazyAir.open(canvas);
    if (!air) { canvas.remove(); return undefined; }
    let handle = 0, before: { x: number; y: number } | null = null;
    const spot = (e: PointerEvent) => { const { left, top } = host.getBoundingClientRect(); return { x: e.clientX - left, y: e.clientY - top }; };
    const move = (e: PointerEvent) => { const at = spot(e); if (before) air.stir(at.x, at.y, at.x - before.x, at.y - before.y); before = at; };
    const press = (e: PointerEvent) => { const { x, y } = spot(e); air.puff(x, y, 20, undefined, 1.1); };
    const leave = () => { before = null; };
    const fit = () => air.resize(host.clientWidth, host.clientHeight), watch = new ResizeObserver(fit);
    const loop = (now: number) => { handle = requestAnimationFrame(loop); air.frame(now); };
    fit(); watch.observe(host, { box: 'device-pixel-content-box' }); // 창의 크기가 그대로여도 배율이 다른 모니터로 가면 다시 맞춘다
    host.addEventListener('pointermove', move); host.addEventListener('pointerdown', press); host.addEventListener('pointerleave', leave);
    handle = requestAnimationFrame(loop);
    onAir(air);
    return () => {
      cancelAnimationFrame(handle); watch.disconnect();
      host.removeEventListener('pointermove', move); host.removeEventListener('pointerdown', press); host.removeEventListener('pointerleave', leave);
      onAir(null); air.dispose(); canvas.remove();
    };
  }, [reduce, onAir]);
  return <div className="cz-air" ref={box} aria-hidden="true" />;
}
