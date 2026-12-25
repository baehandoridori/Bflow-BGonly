/** 누가 무엇을 받나 (설계 5.4): 그림 모델이 받는 그림과 PD 가 읽는 그림을 작게. 마지막으로 바뀐 뒤 0.4초에 한 번만 다시 그린다. */
import { useEffect, useRef } from 'react';
import type { Board } from './Board';

const WIDE = 560;   // 화면 두 배까지 또렷하게
const SAYS = [['그림 모델이 받는 그림', '빨간 메모는 빼고 보내요. 그래서 완성 그림에 빨간 글씨가 안 나와요.'], ['PD가 읽는 그림', '빨간 메모까지 보고 주문서를 써요.']] as const;
const INK_SAYS = [['그림 모델이 받는 그림', '칠한 모양을 보고 진짜처럼 그려 넣어요. 빨간 것은 안 보여요.'], ['PD가 읽는 그림', '빨간 것까지 보고 무엇을 바꿀지 전해요.']] as const;

/** ink = 깔아 둔 그림 위에 칠하는 종이라, 깔아 둔 그림도 함께 간다 */
export function BoardPreviews({ board, ink = false }: { board: Board; ink?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let timer = 0; let rev = -1; let under: string | null = null; let img: HTMLImageElement | null = null;
    const paint = () => {
      const list = box.current?.querySelectorAll('canvas'); if (!list?.length) return;
      [board.exportLayer('paint'), board.exportLayer('notes')].reduce<HTMLCanvasElement[]>((all, layer) => {
        all.push(layer); const c = list[all.length - 1]; const w = Math.min(WIDE, layer.width); const h = Math.round((layer.height * w) / layer.width);
        if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
        const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = 'high';
        if (ink) { if (img) x.drawImage(img, 0, 0, w, h); for (const l of all) x.drawImage(l, 0, 0, w, h); }
        else x.drawImage(all.length > 1 ? board.exportAnnotated() : board.exportClean(), 0, 0, w, h);
        return all;
      }, []);
    };
    const look = () => {
      const now = board.rev(); const src = ink ? board.under() : null; if (now === rev && src === under) return; rev = now;
      if (src !== under) { under = src; img = null; if (src) { const el = new Image(); el.onload = () => { img = el; paint(); }; el.src = src; } }
      window.clearTimeout(timer); timer = window.setTimeout(paint, 400);
    };
    rev = board.rev(); paint(); const off = board.subscribe(look); look();
    return () => { off(); window.clearTimeout(timer); };
  }, [board, ink]);
  return (
    <div ref={box} className="bb-previews">
      {(ink ? INK_SAYS : SAYS).map(([t, say]) => <figure key={t} className="bb-preview"><canvas role="img" aria-label={t} /><figcaption><b>{t}</b><span>{say}</span></figcaption></figure>)}
    </div>
  );
}
