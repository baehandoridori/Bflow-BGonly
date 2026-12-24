// 시안 — 셋째 차례의 장면들: 밧줄 기둥과 도넛 방석. 고른 색은 장면이 그때그때 읽는다.
import { clamp, lerp, look } from './stage.js';
import { stamp, tone } from './solid.js';
import { TOWERS, BEDS } from './tower.js';
import { mover, goTot, beats, snooze, dust, seg, on, soft, hop, step } from './scenes.js';
const { sin, cos, abs, PI, floor, max, min, round } = Math;

const held = new Map();
/** 지은 가구 한 벌. 같은 색 · 같은 자리면 한 번만 짓는다. */
export function built(def, tint, x, z, ...more) { const key = `${def.name}|${tint}|${x}|${z}|${more}`; if (!held.has(key)) held.set(key, stamp(def.build(def.tints[tint] ?? def.tints[0], ...more), x, z)); return held.get(key); }
/** 뛰는 길. */
const arc = (a, b, k, up = 0.34) => ({ x: lerp(a.x, b.x, k), z: lerp(a.z, b.z, k), y: lerp(a.y, b.y, k) + hop(k) * up });
const put = (X, Z, q) => ({ x: X + q.x, y: q.y, z: Z + q.z });
/** 가구 하나를 세운다. */
export function stand(s, def, tint, x, z, ...more) { s.solid(built(def, tint, x, z, ...more)); }
/** 눈을 감고 자는 식빵. */
const DOZE = { d: 0, m: 'loaf', o: { awake: 1, eyes: { open: 0, style: 'sleep' } } };
/** [시작, 끝, 어디서, 어디로] 의 뛰기들과 [시작, 자리, 자세] 의 쉬기들로 까만 고양이를 움직인다. */
function climb(s, t, stops, leaps) {
  const jump = leaps.find(([a, b]) => t >= a && t < b);
  if (jump) { const [a, b, from, to, up] = jump, k = seg(t, a, b), p = arc(from, to, k, up); s.cat({ ...p, shadow: false, d: to.x > from.x ? 2 : 6, m: 'leap', o: { k }, lead: 0.3 }); return p; }
  const now = stops.filter(([a]) => t >= a).pop() ?? stops[0], [a, at, pose] = now, p = typeof pose === 'function' ? pose(t - a) : pose; s.cat({ ...at, ground: at.y, t: t - a, lead: at.y > 0 ? 0.12 : 0, ...p }); return at;
}

// ─── 캣타워 ───────────────────────────────────────────────────────────────────────────────────────
const X = 7.6, Z = 8.2, CAM = { x: 7.54, z: 8.44, y: 1.3, w: 118 };
/** 구멍 속의 아기 고양이: 아래에서 스르르 올라와 내다본다. */
const peeking = (s, t, def, from, to, o = {}) => { const k = soft(seg(t, from, from + 0.35)) * (1 - soft(seg(t, to - 0.3, to))); if (k > 0) s.tot({ x: X + def.low.x + (o.sway ?? 0), z: Z + def.low.z, y: def.low.y - (1 - k) * 0.9, inside: 1, m: 'idle', t: t - from, shadow: false, ...o }); };

export const PLAY = {
  rope: {
    T: 14, cam: CAM,
    play(s, t, n, { tint = 0 } = {}) {
      const def = TOWERS.rope, F = { x: X - 0.6, y: 0, z: Z + 1 }, M = put(X, Z, def.mid), H = put(X, Z, def.top); stand(s, def, tint, X, Z, false);
      climb(s, t, [[0, F, { d: 2, m: 'wiggle' }], [1.45, M, { d: 7, m: 'gaze', o: { up: 0.34 } }], [2.75, H, { d: 0, m: 'sit' }], [4.4, H, { d: 0, m: 'loaf', o: { awake: 1 } }], [5.8, H, DOZE], [11.9, H, { d: 0, m: 'loaf', o: { awake: 1 } }], [12.9, F, { d: 1, m: 'sit' }]], [[1, 1.45, F, M], [2.3, 2.75, M, H], [12.3, 12.9, H, F, 0.1]]);
      if (t > 6 && t < 12) snooze(s, H.x + 0.48, H.y + 0.5, H.z, t, 6, 12);
      // 매달린 공: 톡 치면 흔들리고, 한 번은 돌아와 맞힌다.
      const hits = [3.3, 4, 4.7], swing = hits.reduce((q, h) => q + (t > h ? sin((t - h) * 7.4) * 0.34 * Math.exp(-(t - h) * 0.75) : 0), 0) * (t < 5.2 ? 1 : 0.8), a = put(X, Z, { x: -0.82, y: 2.05, z: 0.3 }), L = 0.68, bx = a.x + sin(swing) * L, by = a.y - cos(swing) * L;
      s.add(a.z + 0.05, () => { const p = s.put(a.x, a.y, a.z), q = s.put(bx, by, a.z), D = s.D, r = 5; s.bar(p, q, 1, '#efe6d6'); for (let j = -r; j <= r; j++) { const half = round(Math.sqrt(max(0, r * r + 3 - j * j))); s.g.fillStyle = j > 2 ? '#933f34' : '#c4584a'; s.g.fillRect(q[0] - half * D, q[1] + j * D, half * 2 * D, D); } s.g.fillStyle = '#e39080'; s.g.fillRect(q[0] - 3 * D, q[1] - 3 * D, 3 * D, 2 * D); });
      const G = { x: X - 1.12, z: Z + 0.72 }, home = [X - 1.9, Z + 1.1], m = mover(t, [[1.9, ...home], [2.9, G.x, G.z], [7.1, G.x, G.z], [8.5, X + 0.42, Z + 1.05], [13, X + 0.42, Z + 1.05], [14, ...home]]), bat = hits.find((h) => t > h - 0.3 && t < h + 0.25);
      if (on(t, 8.5, 8.8)) { const k = seg(t, 8.5, 8.8); s.tot({ x: X + 0.42, z: Z + 1.05 - k * 0.6, y: hop(k) * 0.2 - k * 0.1, m: 'jump', o: { k }, shadow: false }); }
      else if (on(t, 8.8, 13)) peeking(s, t, def, 8.8, 13);
      else if (bat !== undefined) { const k = seg(t, bat - 0.3, bat + 0.25); s.tot({ ...G, y: hop(k) * 0.3, ground: 0, m: 'jump', o: { k }, h: 0.5 }); }
      else goTot(s, t, m, t > 5.15 && t < 7.1 ? { m: 'flop', t: t - 5.15, o: { hold: 1.5 } } : { m: 'idle', t: t * 0.6, h: 0.6 });
      dust(s, G.x - 0.1, 0, G.z, t, 5.35); s.emote('dots', G.x, 0.95, G.z, (t - 5.7) / 1.3);
    },
  },
  // ─── 방석 ───────────────────────────────────────────────────────────────────────────────────────
  donut: {
    T: 9, cam: { x: 7.62, z: 8.66, y: 0.36, w: 88 },
    play(s, t, n, { tint = 0 } = {}) {
      const def = BEDS.donut, at = { x: 7.6, y: def.seat.y, z: 8.62 }; stand(s, def, tint, 7.6, 8.6);
      const walk = mover(t, [[0, 9.3, 8.9], [1.4, 8.15, 8.72]]);
      if (t < 1.4) s.cat({ x: walk.x, z: walk.z, d: 6, ...step(walk) }); else if (t < 1.75) s.cat({ ...arc({ x: 8.15, y: 0, z: 8.72 }, at, seg(t, 1.4, 1.75), 0.14), d: 6, m: 'leap', o: { k: seg(t, 1.4, 1.75) }, shadow: false, lead: 0.3 }); else s.cat({ ...at, ground: at.y, d: 1, m: t < 2.7 ? 'yawn' : 'curl', t: t < 2.7 ? t - 1.6 : t });
      if (t > 3.4) snooze(s, 7.95, 0.66, 8.6, t, 3.4, 8.6);
      // 아기 고양이는 자리가 없다. 머리만 고리에 얹고 눕는다.
      const x = 6.86, z = 8.86; if (t < 4.7) goTot(s, t, mover(t, [[2.6, 5.7, 9], [3.6, x, z]]), { m: 'idle', t: 0.2, h: 0.6, nod: 0.2 }); else s.tot({ x, z, m: 'flop', t: t - 4.7, o: { hold: 20, sound: t > 5.8 }, shut: t > 5.8, lead: 0.6 }); s.emote('dots', x, 0.95, z, (t - 3.7) / 1);
    },
  },
};
export { TOWERS, BEDS, look, tone, floor, PI, min, clamp, beats };
