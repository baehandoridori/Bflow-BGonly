// 맨 위의 마당. 바닥을 누르면 두 마리가 그리로 오고, 고양이를 누르면 좋아한다. 가만히 두면 알아서 논다.
import { at2, onFloor, frameOf, clamp } from './stage.js';

const { sin, cos, atan2, hypot, abs, PI, round, random, min, max } = Math;
const dir8 = (yaw) => ((round(yaw / (PI / 4)) % 8) + 8) % 8;
/** 가만히 있을 때 하는 것: [자세, 몇 초, 얼마나 자주]. */
const IDLE = [['sit', 4, 3], ['groom', 4.2, 3], ['loaf', 6, 2], ['yawn', 1.7, 2], ['belly', 5, 2], ['chase', 2.6, 1], ['stroll', 0, 4]];

export function makeYard(canvas) {
  const cat = { x: 8.1, z: 8.6, yaw: 0, m: 'sit', at: 0, end: 2.4, to: null, run: false, dist: 0, love: -9 }, tot = { x: 9.1, z: 8.95, yaw: 0, m: 'idle', at: 0, end: 5, to: null, dist: 0, love: -9 };
  let now = 0, eye = null, ring = null;
  const cam = () => { const wide = canvas.clientWidth > 760; return { x: wide ? 9.6 : 7.7, y: 0.4, z: wide ? 8.2 : 8.1, w: clamp(canvas.clientWidth / 3.2, 172, 480) }; };
  /** 지금 보이는 바닥 안에서, 가구를 피한 자리. */
  const inside = (p) => {
    const c = cam(), { S } = frameOf(canvas, c), half = canvas.width / S / 2 / 34.4 - 0.55, x = clamp(p.x, max(0.9, c.x - half), min(15.2, c.x + half));
    return { x, z: clamp(p.z, x > 12.4 && x < 14.6 ? 9.05 : 7.35, 10.1) };
  };
  const set = (who, m, secs) => { who.m = m; who.at = now; who.end = now + secs; };
  const go = (who, p, run) => { who.to = inside(p); who.run = run; who.m = 'go'; };
  const nextIdle = () => {
    const total = IDLE.reduce((n, x) => n + x[2], 0); let r = random() * total, pick = IDLE[0];
    for (const x of IDLE) { r -= x[2]; if (r <= 0) { pick = x; break; } }
    if (pick[0] === 'stroll') go(cat, { x: cat.x + (random() - 0.5) * 5, z: 7.6 + random() * 2.3 }, false); else { cat.yaw = (random() - 0.5) * 1.7; set(cat, pick[0], pick[1]); }
  };
  const move = (who, dt, speed) => {
    const dx = who.to.x - who.x, dz = who.to.z - who.z, l = hypot(dx, dz), s = speed * dt;
    if (l > 0.02) who.yaw = atan2(dx, dz);
    if (l <= s) { who.x = who.to.x; who.z = who.to.z; who.to = null; return true; }
    who.x += dx / l * s; who.z += dz / l * s; who.dist += s; return false;
  };
  const scene = {
    cam,
    play(s, t) {
      const dt = clamp(t - now, 0, 0.2); now = t;
      if (cat.m === 'go') { if (move(cat, dt, cat.run ? 3.4 : 1.25)) { cat.yaw = 0; set(cat, 'gaze', cat.run ? 3 : 1.6); } }
      else if (now > cat.end) { if (cat.m === 'chase') { set(cat, 'dizzy', 1.6); cat.yaw = 0.5; } else nextIdle(); }
      const gap = hypot(cat.x - tot.x, cat.z - tot.z);
      if (tot.m === 'go') { if (move(tot, dt, 1.5)) { tot.yaw = 0; set(tot, random() < 0.3 ? 'spin' : 'idle', 2.2 + random() * 3); } }
      else if (gap > 1.7) go(tot, { x: cat.x + (tot.x > cat.x ? 0.95 : -0.95), z: cat.z + 0.35 });
      else if (now > tot.end) { if (tot.m === 'spin') set(tot, 'flop', 2.9); else if (random() < 0.4) set(tot, 'spin', 2.2); else set(tot, 'idle', 3 + random() * 4); }

      // 사람 둘: 하나는 일하고, 하나는 소파에 있다.
      s.person({ x: 5, z: 3.5, d: 'D', p: 3, shadow: false, dy: 2 }); s.desk();
      s.person({ x: 13.5, z: 6.86, d: 'D', p: 4, shadow: false, dy: 8, cut: 41 });

      const calm = ['sit', 'gaze', 'loaf'].includes(cat.m), seen = calm && eye && now - eye.at < 4 ? eye : null, happy = now - cat.love < 2;
      let d = dir8(cat.yaw), o = {};
      if (seen && !happy) { d = dir8(atan2(seen.x - cat.x, seen.z - cat.z)); o = cat.m === 'gaze' ? { up: 0.2 } : {}; if (d > 2 && d < 6) d = d < 4 ? 2 : d > 4 ? 6 : 0; }
      if (happy) s.cat({ x: cat.x, z: cat.z, d: 0, m: 'sit', t, o: { eyes: { style: 'happy' } } });
      else if (cat.m === 'go') s.cat({ x: cat.x, z: cat.z, d, ...(cat.run ? { m: 'run', t: cat.dist * 0.62 } : { m: 'walk', t: cat.dist * 2.7 }) });
      else s.cat({ x: cat.x, z: cat.z, d: cat.m === 'chase' ? 0 : d, m: cat.m, t: t - cat.at, o, ...(cat.m === 'chase' ? { free: true, pitch: 0.7 } : {}) });
      const petted = now - tot.love < 1.8;
      s.tot({ x: tot.x, z: tot.z, ...(petted ? { m: 'pet', t, h: 0 } : tot.m === 'go' ? { m: 'walk', t: tot.dist * 1.5, h: clamp(sin(tot.yaw), -0.95, 0.95) } : { m: tot.m, t: t - tot.at, h: tot.m === 'spin' ? (t - tot.at) * 9 : 0 }) });
      for (const [who, y] of [[cat, 0.98], [tot, 0.86]]) for (let i = 0; i < 3; i++) s.emote('heart', who.x, y, who.z, (now - who.love - i * 0.36) / 1.2, [0, 0.5, -0.45][i]);
      if (ring && now - ring.at < 0.55) { const k = (now - ring.at) / 0.55; s.add(ring.z - 3, () => { s.g.globalAlpha = (1 - k) * 0.85; s.g.fillStyle = '#fff4dd'; for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2, [px, py] = s.put(ring.x + cos(a) * k * 0.5, 0, ring.z + sin(a) * k * 0.5); s.g.fillRect(px - s.D, py - s.D, 2 * s.D, 2 * s.D); } s.g.globalAlpha = 1; }); }
    },
  };
  /** 화면의 점(CSS) → 바닥. */
  const spot = (e) => { const r = canvas.getBoundingClientRect(), k = canvas.width / r.width, { S, ox, oy } = frameOf(canvas, cam()); return { px: (e.clientX - r.left) * k, py: (e.clientY - r.top) * k, S, ox, oy, floor: onFloor(((e.clientX - r.left) * k + ox) / S, ((e.clientY - r.top) * k + oy) / S) }; };
  const near = (who, q) => { const [u, v] = at2(who.x, 0.35, who.z); return hypot(u * q.S - q.ox - q.px, v * q.S - q.oy - q.py) < 20 * q.S; };
  return {
    scene,
    tap(e) {
      const q = spot(e);
      if (near(tot, q) && !(near(cat, q) && hypot(cat.x - q.floor.x, cat.z - q.floor.z) < hypot(tot.x - q.floor.x, tot.z - q.floor.z))) { tot.love = now; tot.to = null; set(tot, 'idle', 3); return; }
      if (near(cat, q)) { cat.love = now; cat.to = null; set(cat, 'gaze', 3); return; }
      const p = inside(q.floor); ring = { ...p, at: now }; go(cat, p, true); go(tot, { x: p.x + (tot.x > p.x ? 0.95 : -0.95), z: p.z + 0.35 });
    },
    look(e) { const f = spot(e).floor; eye = abs(f.x) < 60 ? { x: f.x, z: f.z, at: now } : null; },
  };
}
