/** 웹 워커에 일을 맡기는 공통 틀 (HTML ColorEngine · NoiseEngine): 처음 부를 때 만들고, 멈추면 걸린 일을 모두 실패로 돌린 뒤 다음에 새로 만든다. */
type Ok<R> = Extract<R, { ok: true }>;
type JobOf<J> = J extends unknown ? Omit<J, 'id'> : never;   // 묶음(union)마다 id 빼기
export function engine<J extends { id: number }, R extends { id: number }>(make: () => Worker, crashed: string) {
  let w: Worker | null = null, seq = 0;
  const pending = new Map<number, { res: (r: Ok<R>) => void; rej: (e: Error) => void; step?: (s: string) => void }>();
  function worker(): Worker {
    if (w) return w;
    const nw = make();
    nw.onmessage = (e: MessageEvent) => {
      const d = e.data as R & { step?: string; ok?: boolean; error?: string }; const p = pending.get(d.id); if (!p) return;
      if (d.step) { if (p.step) p.step(d.step); return; }
      pending.delete(d.id); if (d.ok) p.res(d as Ok<R>); else p.rej(new Error(d.error));
    };
    nw.onerror = (e: ErrorEvent) => { for (const p of pending.values()) p.rej(new Error(e.message || crashed)); pending.clear(); try { nw.terminate(); } catch { /* ignore */ } if (w === nw) w = null; };
    w = nw; return nw;
  }
  const call = (msg: JobOf<J>, transfer: Transferable[] = [], step?: (s: string) => void) => new Promise<Ok<R>>((res, rej) => {
    const id = ++seq; pending.set(id, { res, rej, step });
    try { worker().postMessage(Object.assign({ id }, msg), transfer); } catch (e) { pending.delete(id); rej(e instanceof Error ? e : new Error(String(e))); }
  });
  return { call };
}
