// 시안 — 낚싯대 놀이판. 줄은 마디마다 제 무게로 흔들리고, 정대준은 그 끝을 눈으로 좇다가 엉덩이를 씰룩이고 뛰어오른다. 짜 둔 동작이 아니라 그때그때 정한다.
import { BITS, onFloor, frameOf, clamp, lerp } from './stage.js';
import { dust, hop, dir8, snooze, step } from './scenes.js';
import { stand } from './play3.js';
const { sin, cos, atan2, hypot, abs, min, max, round, ceil, PI } = Math;

Object.assign(BITS, {
  plume: { c: { o: '#23456b', a: '#5fa5e6', b: '#cfe8ff', s: '#8a6b4c' }, d: ['....s....', '....s....', '...osoo..', '..oabbao.', '.oaabbaao', '.oabbsaao', 'oaabbsaao', 'oaabsbaao', 'oaabsbaao', '.oaabbaao', '.oaabbao.', '..oaabao.', '..oaaao..', '...oao...', '....o....'] },
  doll: { c: { o: '#7a3210', a: '#ff9a3d', b: '#ffd08a', k: '#2b1410', w: '#ffffff' }, d: ['....o....', '...oao...', '..oaaao..', '.oawkaao.', '.oakkaao.', 'oabbaaaao', 'oabbbaaao', 'oaabbaaao', 'oaaabaaao', '.oaaaaao.', '..oaaao..', '...oao...', '..oaaao..', '.oaaoaao.', '.oao.oao.', '..o...o..'] },
  mouse: { c: { o: '#3a3f55', w: '#eceef4', b: '#b9bdcc', k: '#6c5ce7' }, d: ['...ooooo...', '..owwowwo..', '.owwwkwwwo.', 'owwwwkwwwwo', 'owwwwowwwwo', 'ooooooooooo', 'owwwwwwwwwo', 'owwwwwwwwwo', 'obwwwwwwwbo', '.obbbbbbbo.', '..ooooooo..'] },
});
/** 줄 끝에 매다는 것: 줄 길이 · 무게 · 공기에 걸리는 정도 · 줄에 끌려오는 정도. */
export const TIPS = {
  feather: { name: '깃털', bit: 'plume', long: 1.2, g: 3.6, drag: 3.1, give: 0.8, flutter: 1, line: '#f2ead8' },
  fish: { name: '물고기 인형', bit: 'doll', long: 1.26, g: 9.5, drag: 0.5, give: 0.4, flutter: 0, line: '#f2ead8' },
  mouse: { name: '컴퓨터 마우스', bit: 'mouse', long: 1.7, g: 15, drag: 0.3, give: 0.16, flutter: 0, line: '#4a4f68', word: '딸깍' },
};
const N = 9, TIP_Y = 1.62, wrap = (a) => atan2(sin(a), cos(a)), near = (a, s) => round(a / s) * s;

export function makeRod(canvas, heard = {}, { tip = 'feather', rnd = Math.random, demo = false, wide = null, props = null } = {}) {
  let kind = tip, now = 0, last = null, touched = -99, ever = false, lift = 0, pace = 0, tug = 0, swing = 0, word = null, next = 1.6, tower = null, bed = null;
  const aim = { x: 7.3, z: 8.9, fast: 3, still: 0 }, goal = { x: 7.5, z: 8.95 }, top = { x: 7.5, y: TIP_Y, z: 8.95, vx: 0, vy: 0, vz: 0 }, man = { x: 9.2, z: 7.95, dist: 0, go: false, yaw: -PI / 2 }, vel = { x: 0, y: 0, z: 0 }, score = { cat: 0, tot: 0 };
  const line = Array.from({ length: N }, (_, i) => ({ x: 7.5, y: TIP_Y - i * 0.14, z: 8.95, a: 7.5, b: TIP_Y - i * 0.14, c: 8.95 })), end = line[N - 1];
  const cat = { x: 6, z: 9, y: 0, yaw: PI / 2, m: 'watch', at: 0, heat: 0, need: 1.1, dist: 0, love: -9, from: null, to: null, high: 0, long: 0.5, slip: 0, side: 1, hit: false }, tot = { x: 8.5, z: 9.4, y: 0, m: 'idle', at: 0, end: 2, h: 0.7, to: null, dist: 0, love: -9, rest: 0, hurt: -9, side: 1 };
  /** 넓은 화면이면 옆을 더 보여 주고, 고른 캣타워 꼭대기까지 들어오게 위를 본다. */
  const cam = () => { const W = canvas.width, H = canvas.height, w = wide ? card(W, H) : max(clamp((canvas.clientWidth || W) / 4.1, 140, 250), W / H * 130), raw = max(2, 2 * round(W / w / 2)), S = wide && H / raw < 96 ? max(2, raw - 2) : raw; return { x: 7.45, z: 8.62, y: wide ? S === raw ? 0.95 : 1.4 : props && W / S / 34.4 > 6 ? 1.5 : 1.15, w: S === raw ? w : W / S }; };
  /** 카드 안에서: 옆으로 넓은 카드면 도트를 키우지 않고 옆을 더 보여 준다. */
  const card = (W, H) => wide * (W / H > 1.4 ? W / H * 0.94 : 1);
  /** 지금 보이는 바닥 안. */
  const room = () => { const { S } = frameOf(canvas, cam()), half = canvas.width / S / 2 / 34.4 - 0.5; return { a: max(2.3, 7.45 - half), b: min(11.6, 7.45 + half) }; };
  let span = { a: 5.6, b: 9.4 };
  /** 흔들던 사람이 손을 놓았다: 고양이들은 저마다 쉬러 간다. */
  const quiet = () => ever && !demo && now - touched > 5.5;
  const jump = (who, to, long, up, then) => { who.from = { x: who.x, y: who.y, z: who.z }; who.to = to; who.long = long; who.high = up; who.then = then; set(who, 'hop'); };
  const flying = (who) => { const k = min(1, (now - who.at) / who.long); who.x = lerp(who.from.x, who.to.x, k); who.z = lerp(who.from.z, who.to.z, k); who.y = lerp(who.from.y, who.to.y, k) + hop(k) * who.high; if (k >= 1) { who.y = who.to.y; who.then(); } };
  const at = (home, q) => ({ x: home.x + q.x, y: q.y, z: home.z + q.z });
  const keep = (p) => { p.x = clamp(p.x, span.a, span.b); p.z = clamp(p.z, 8.2, 9.55); };
  const set = (who, m) => { who.m = m; who.at = now; };
  /** 등을 보이면 표정이 안 보인다. 위쪽을 볼 때도 옆을 보고 고개만 돌린다. */
  const faced = (a) => clamp(a, -1.9, 1.9);
  const held = () => (cat.m === 'hold' ? cat : tot.m === 'hug' ? tot : null);
  const push = (x, y, z) => { const dt = 1 / 120; end.a = end.x - x * dt; end.b = end.y - y * dt; end.c = end.z - z * dt; };

  function string(dt) {
    const tie = TIPS[kind], who = held(), seg = tie.long / (N - 1), k = 190, c = 25;
    lift *= Math.exp(-dt * 4.2); const T = { x: goal.x, y: TIP_Y + lift, z: goal.z };
    for (const [p, v] of [['x', 'vx'], ['y', 'vy'], ['z', 'vz']]) { top[v] += ((T[p] - top[p]) * k - top[v] * c) * dt; top[p] += top[v] * dt; }
    // 물고 있으면 줄이 팽팽해지고 낚싯대가 휜다. 센 만큼 조금 끌려온다.
    tug = 0; if (who) { const hx = who.x + who.side * 0.1, hy = who.y + (who === cat ? 0.3 : 0.42), hz = who.z + 0.06, dx = top.x - hx, dy = top.y - hy, dz = top.z - hz, l = hypot(dx, dy, dz), over = l - tie.long; Object.assign(end, { x: hx, y: hy, z: hz, a: hx, b: hy, c: hz }); if (over > 0) { const q = tie.long / l; tug = over; top.x = hx + dx * q; top.y = hy + dy * q; top.z = hz + dz * q; top.vx *= 0.9; top.vy *= 0.9; top.vz *= 0.9; const slide = min(1.1, hypot(goal.x - hx, goal.z - hz) - tie.long * 0.7); if (slide > 0 && who === cat) { const h = hypot(dx, dz) || 1; who.x += dx / h * slide * dt * 0.9; who.z += dz / h * slide * dt * 0.9; keep(who); } } }
    Object.assign(line[0], { x: top.x, y: top.y, z: top.z });
    for (let i = 1; i < N; i++) {
      const p = line[i], last = i === N - 1; if (last && who) continue; const f = 1 - (last ? tie.drag : 0.9) * dt, x = p.x, y = p.y, z = p.z, blow = last && tie.flutter ? sin(now * 5.1) * 1.5 * min(1, abs(vel.y) + pace * 0.3 + 0.25) : 0;
      p.x += (x - p.a) * f + blow * dt * dt; p.y += (y - p.b) * f - (last ? tie.g : 7) * dt * dt; p.z += (z - p.c) * f; p.a = x; p.b = y; p.c = z;
    }
    for (let n = 0; n < 12; n++) for (let i = 0; i < N - 1; i++) {
      const p = line[i], q = line[i + 1], dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, l = hypot(dx, dy, dz); if (l <= seg) continue;
      const wp = i ? 1 : 0, wq = i + 1 === N - 1 ? (who ? 0 : tie.give) : 1, sum = wp + wq; if (!sum) continue; const m = (l - seg) / l / sum;
      p.x += dx * m * wp; p.y += dy * m * wp; p.z += dz * m * wp; q.x -= dx * m * wq; q.y -= dy * m * wq; q.z -= dz * m * wq;
    }
    for (let i = 1; i < N; i++) { const p = line[i]; if (p.y < 0.04) { p.y = 0.04; p.a = lerp(p.a, p.x, 0.16); p.c = lerp(p.c, p.z, 0.16); p.b = p.y; } }
    const s = 1 - Math.exp(-dt * 14); vel.x = lerp(vel.x, (end.x - end.a) / dt, s); vel.y = lerp(vel.y, (end.y - end.b) / dt, s); vel.z = lerp(vel.z, (end.z - end.c) / dt, s); pace = who ? 0 : hypot(vel.x, vel.y, vel.z);
  }

  function caught() { set(cat, 'hold'); cat.high = cat.y; cat.side = sin(cat.yaw) >= 0 ? 1 : -1; cat.love = now + 0.5; score.cat++; if (TIPS[kind].word) word = { text: TIPS[kind].word, at: now + 0.25, who: cat }; heard.caught?.(score); }
  function hunt(dt) {
    const dx = end.x - cat.x, dz = end.z - cat.z, r = hypot(dx, dz), want = atan2(dx, dz), u = now - cat.at, calm = (need) => { set(cat, 'watch'); cat.heat = 0; cat.need = need ?? 0.8 + rnd() * 1.1; };
    if (cat.m === 'hop') return flying(cat);
    if ((cat.m === 'mid' || cat.m === 'high') && !tower) { cat.y = 0; cat.z = 8.9; keep(cat); set(cat, 'nap'); }
    if (['home', 'mid', 'high', 'nap'].includes(cat.m)) {
      const up = cat.m === 'mid' || cat.m === 'high';
      if (!quiet()) { if (up) { if (now - touched > 0.45) return; const x = clamp(goal.x, cat.x + 0.9, cat.x + 1.9); cat.yaw = 1.2; jump(cat, { x: clamp(x, span.a, span.b), y: 0, z: 8.9 }, 0.62, 0.18, () => { cat.high = 0; set(cat, 'skid'); }); } else calm(0.5); return; }
      if (cat.m === 'home') { if (!tower) return calm(1); const wx = tower.foot.x - cat.x, wz = tower.foot.z - cat.z, l = hypot(wx, wz), v = 1.5 * dt; cat.yaw = atan2(wx, wz); if (l <= v) { cat.x = tower.foot.x; cat.z = tower.foot.z; cat.yaw = tower.mid.x > cat.x ? 1.5 : -1.5; jump(cat, tower.mid, 0.46, 0.36, () => set(cat, 'mid')); } else { cat.x += wx / l * v; cat.z += wz / l * v; cat.dist += v; } }
      else if (cat.m === 'mid' && u > 0.9) { cat.yaw = tower.top.x > cat.x ? 1.5 : -1.5; jump(cat, tower.top, 0.46, 0.34, () => set(cat, 'high')); }
      return;
    }
    if (cat.m === 'watch' && quiet()) { if (tower) set(cat, 'home'); else set(cat, 'nap'); return; }
    if (cat.m === 'watch') {
      const eye = faced(want); if (abs(eye - cat.yaw) > 0.9) cat.slip = 1; if (cat.slip) { cat.yaw += clamp(eye - cat.yaw, -8 * dt, 8 * dt); if (abs(eye - cat.yaw) < 0.12) cat.slip = 0; }
      cat.heat += tot.m === 'hug' ? 0 : dt * (r < 3 ? 0.42 + min(1.5, pace * 0.4) : 0.2); if (tot.m === 'hug') return;
      if (end.y < 0.55 && pace > 2.3 && r > 1.2 && r < 4.6 && cat.heat > 0.35) set(cat, 'run');
      else if (cat.heat > cat.need) { if (r < 0.92 && end.y < 1.1) { set(cat, 'swat'); cat.hit = false; } else if (r < 2.6) { set(cat, 'wiggle'); cat.long = 0.5 + rnd() * 0.65; } else set(cat, 'go'); }
    } else if (cat.m === 'wiggle') { cat.yaw += clamp(faced(want) - cat.yaw, -6 * dt, 6 * dt); if (r > 3.2) return calm(0.5); if (u > cat.long) leap(r, end.y); }
    else if (cat.m === 'leap') {
      const k = min(1, u / cat.long); cat.x = lerp(cat.from.x, cat.to.x, k); cat.z = lerp(cat.from.z, cat.to.z, k); cat.y = hop(k) * cat.high; const px = cat.x + sin(cat.yaw) * 0.3, pz = cat.z + cos(cat.yaw) * 0.24;
      if (k > 0.22 && !held() && hypot(end.x - px, (end.y - cat.y - 0.36) * 0.85, end.z - pz) < 0.27) return caught(); if (k >= 1) { cat.y = 0; set(cat, 'skid'); }
    } else if (cat.m === 'skid') { const v = 2.4 * max(0, 1 - u / 0.34); cat.x += sin(cat.yaw) * v * dt; cat.z += cos(cat.yaw) * v * dt * 0.7; keep(cat); if (u > 0.42) { if (rnd() < 0.68) { set(cat, 'groom'); cat.long = 1.5 + rnd() * 0.7; } else calm(0.5); } }
    else if (cat.m === 'groom') { if (u > cat.long || (pace > 3.4 && r < 2 && u > 0.7)) calm(0.7); }
    else if (cat.m === 'swat') { cat.yaw += clamp(faced(want) - cat.yaw, -9 * dt, 9 * dt); if (!cat.hit && u > 0.38) { cat.hit = true; if (r < 1.02 && !held()) { if (rnd() < 0.14) return caught(); push(sin(want) * 3.4 + (rnd() - 0.5), 2.6 + rnd() * 1.6, cos(want) * 2); heard.tap?.(); } } if (u > 0.76) calm(0.35 + rnd() * 0.5); }
    else if (cat.m === 'run') { cat.yaw = want; const v = 3.7 * min(1, u * 6 + 0.3) * dt; if (r > 0.1) { cat.x += dx / r * min(v, r); cat.z += dz / r * min(v, r); cat.dist += v; } keep(cat); if (r < 1 && u > 0.12) leap(r, min(end.y, 0.4), true); else if (u > 2.4 || (pace < 0.4 && r < 1.7)) { if (r < 2.4) { set(cat, 'wiggle'); cat.long = 0.4; } else calm(0.4); } }
    else if (cat.m === 'go') { cat.yaw = want; const v = 1.7 * dt; cat.x += dx / r * v; cat.z += dz / r * v; cat.dist += v; keep(cat); if (r < 2 || u > 3) calm(0.5); }
    else if (cat.m === 'hold') { cat.y = cat.high * max(0, 1 - (u / 0.17) ** 2); if (tug > 0.75) cat.slip += dt; if (u > 2.9 || cat.slip > 0.65) { cat.slip = 0; cat.love = -9; lift = 0.75; calm(1.2); push(sign(goal.x - cat.x) * 2.6, 4, -0.4); } }
  }
  const sign = (v) => (v < 0 ? -1 : 1);
  function leap(r, h, small = false) {
    const lead = small ? 0.16 : 0.32, wild = small ? 0.12 : 0.34, tx = end.x + vel.x * lead + (rnd() - 0.5) * 2 * wild, tz = end.z + vel.z * lead + (rnd() - 0.5) * wild, d = hypot(tx - cat.x, tz - cat.z) || 0.01, go = clamp(d - 0.22, 0.12, 2.5); cat.yaw = atan2(tx - cat.x, tz - cat.z); cat.from = { x: cat.x, z: cat.z }; cat.to = { x: cat.x + (tx - cat.x) / d * go, z: cat.z + (tz - cat.z) / d * go }; keep(cat.to);
    cat.high = small ? 0.3 : clamp(h + 0.16, 0.34, 1.2); cat.long = small ? 0.34 : 0.42 + go * 0.05; set(cat, 'leap');
    // 정대준이 뛰면 아기는 제자리에서 돈다.
    if (!small && ['idle', 'walk'].includes(tot.m)) { set(tot, 'spin'); tot.end = now + 0.9 + rnd() * 0.5; }
  }

  function baby(dt) {
    const u = now - tot.at, dx = end.x - tot.x, dz = end.z - tot.z, r = hypot(dx, dz), gap = hypot(cat.x - tot.x, cat.z - tot.z);
    if (tot.m === 'hop') return flying(tot);
    if (tot.m === 'sleep') { if (!quiet() && u > 0.8) { if (tot.y > 0.02) jump(tot, { x: clamp(tot.x - 0.9, span.a, span.b), y: 0, z: 9.2 }, 0.45, 0.24, () => { set(tot, 'idle'); tot.end = now + 1.4; tot.h = 0; }); else { set(tot, 'idle'); tot.end = now + 1.4; tot.h = 0; } } return; }
    if (quiet() && (tot.m === 'idle' || (tot.m === 'walk' && !tot.bed)) && now - touched > 8) { if (bed) { tot.to = { x: bed.x - 0.62, z: bed.z + 0.62 }; tot.bed = true; set(tot, 'walk'); } else set(tot, 'sleep'); return; }
    if (tot.m === 'walk' && tot.bed) { const wx = tot.to.x - tot.x, wz = tot.to.z - tot.z, l = hypot(wx, wz), v = 1.2 * dt; if (!quiet() || !bed) { tot.bed = false; set(tot, 'idle'); tot.end = now + 1; tot.h = 0; } else if (l <= v) { tot.bed = false; jump(tot, bed.seat, 0.4, 0.26, () => set(tot, 'sleep')); } else { tot.x += wx / l * v; tot.z += wz / l * v; tot.dist += v; tot.h = clamp(wx / l, -0.9, 0.9); } return; }
    if (tot.m === 'hug') { if (u > 3 || tug > 1.1) { set(tot, 'flop'); push(0, 2.2, -0.6); tot.long = 1; } return; }
    if (tot.m === 'flop') { if (u > (tot.long ?? 1.5) + 0.4) { set(tot, 'idle'); tot.end = now + 1.6 + rnd() * 2; tot.h = 0; } return; }
    if (tot.m === 'bonk') { tot.y = hop(min(1, u / 0.3)) * 0.24; if (u > 0.3) { tot.y = 0; set(tot, 'flop'); tot.long = 1.3; } return; }
    if (tot.m === 'spin') { if (now > tot.end) { set(tot, 'flop'); tot.long = 1.2 + rnd() * 0.8; } return; }
    // 지나가던 장난감에 맞기도 하고, 가만히 있다가 얼결에 잡기도 한다.
    if (!held() && r < 0.4 && abs(end.y - 0.42) < 0.42 && pace > 1.5 && now - tot.hurt > 3.5) { tot.hurt = now; set(tot, 'bonk'); push(-vel.x * 0.5, 2.4, -vel.z * 0.4); heard.bonk?.(); return; }
    tot.rest = !held() && r < 0.55 && pace < 1.5 && end.y < 0.8 ? tot.rest + dt : max(0, tot.rest - dt);
    if (tot.rest > 0.8) { tot.rest = 0; tot.side = dx < 0 ? -1 : 1; set(tot, 'hug'); tot.love = now + 0.3; score.tot++; if (TIPS[kind].word) word = { text: TIPS[kind].word, at: now + 0.2, who: tot }; heard.caught?.(score); return; }
    if (tot.m === 'walk') { const wx = tot.to.x - tot.x, wz = tot.to.z - tot.z, l = hypot(wx, wz), v = 1.35 * dt; if (l <= v) { set(tot, 'idle'); tot.end = now + 1.5 + rnd() * 2.6; tot.h = (rnd() < 0.5 ? 0 : -sign(dx) * 0.8); } else { tot.x += wx / l * v; tot.z += wz / l * v; tot.dist += v; tot.h = clamp(wx / l, -0.9, 0.9); } return; }
    if (now > tot.end) { const q = rnd(); if (gap > 2 || gap < 0.75 || q < 0.4) { const side = tot.x > cat.x ? 1 : -1; tot.to = { x: cat.x + side * (0.9 + rnd() * 0.5), z: 9.1 + rnd() * 0.45 }; keep(tot.to); set(tot, 'walk'); } else if (q < 0.7) { set(tot, 'spin'); tot.end = now + 1; } else { tot.end = now + 2 + rnd() * 2; tot.h = rnd() < 0.55 ? 0 : -sign(dx) * 0.8; tot.at = now; } }
  }

  function advance(dt) {
    now += dt; const auto = demo || !ever;
    if (auto) { const c = (span.a + span.b) / 2, w = min(2.1, (span.b - span.a) / 2 - 0.35); if (now > next) { // 저절로 흔들 때: 잠깐 살랑이다가 휙 옮기거나 톡 띄운다.
        const q = rnd(); if (q < 0.62) { aim.x = c + (rnd() * 2 - 1) * w; aim.z = 8.5 + rnd() * 0.9; } if (q > 0.45) lift = 0.45 + rnd() * 0.4; aim.fast = q < 0.3 ? 7 : 2.6; aim.still = 0; next = now + 1.1 + rnd() * 1.9; if (tot.m === 'idle' && rnd() < 0.13) { Object.assign(aim, { x: tot.x + 0.1, z: tot.z - 0.05, fast: 4, still: 1 }); lift = 0; next = now + 2.6; } }
      const e = 1 - Math.exp(-dt * aim.fast); goal.x = lerp(goal.x, clamp(aim.x + (aim.still ? 0 : sin(now * 3.1) * 0.26), span.a, span.b), e); goal.z = lerp(goal.z, aim.z + (aim.still ? 0 : sin(now * 2.3) * 0.08), e); }
    // 닿지 않으면 사람이 따라 걷는다.
    if (quiet()) { goal.x = lerp(goal.x, man.x - 0.75, 1 - Math.exp(-dt * 1.4)); goal.z = lerp(goal.z, 8.35, 1 - Math.exp(-dt * 1.4)); }
    const far = goal.x - man.x; man.go = abs(far) > (man.go ? 1.35 : 1.9); if (man.go) { const v = min(2.9 * dt, abs(far)); const to = clamp(man.x + sign(far) * v, tower ? tower.x + 1.5 : 0, bed ? bed.x - 1.1 : 99); if (abs(to - man.x) < 1e-6) man.go = false; man.x = to; man.dist += v; }
    string(dt); hunt(dt); baby(dt); swing = lerp(swing, clamp((end.x - line[N - 3].x) / 0.3, -0.9, 0.9), 1 - Math.exp(-dt * 16));
  }

  const scene = {
    cam,
    play(s, t) {
      span = room(); const put = span.b - span.a > 5 ? props?.() : null; tower = null; bed = null;
      if (put?.tower) { const { def, tint, foot } = put.tower, home = { x: round((span.a + 0.85) * 4) / 4, z: 7.7 }; tower = { ...home, foot: { x: home.x + foot, z: home.z + 1.22 }, mid: at(home, def.mid), top: at(home, def.top) }; stand(s, def, tint, home.x, home.z); }
      if (put?.bed) { const { def, tint } = put.bed, home = { x: round((span.b - 0.3) * 4) / 4, z: 7.85 }; bed = { ...home, seat: at(home, { x: 0, y: def.seat.y, z: 0.02 }) }; stand(s, def, tint, home.x, home.z); }
      // 고른 것이 바뀌면 그 위에 있던 고양이도 새 자리로 옮긴다.
      if (tower && (cat.m === 'mid' || cat.m === 'high')) Object.assign(cat, cat.m === 'mid' ? tower.mid : tower.top); if (tot.m === 'sleep' && tot.y > 0.02) { if (bed) Object.assign(tot, bed.seat); else tot.y = 0; }
      if (last === null) man.x = min(man.x, span.b + (span.b - span.a < 3.6 ? -0.1 : 0.2)); let dt = last === null ? 0 : t - last; last = t; if (dt > 0.4 || dt < 0) dt = 0.016; const n = ceil(dt * 120); for (let i = 0; i < n; i++) advance(dt / n);
      const tie = TIPS[kind], who = held(), dirX = goal.x - man.x, face = man.go ? (dirX > 0 ? 'R' : 'L') : abs(dirX) < 0.55 || quiet() ? 'D' : dirX > 0 ? 'R' : 'L', hand = { x: man.x + { L: -0.3, R: 0.3, D: 0.24 }[face], y: 0.86, z: man.z + 0.06 };
      s.person({ x: man.x, z: man.z, d: face, walk: man.go, t: man.dist * 0.62, p: 0 });
      drawCat(s, t); drawTot(s, t);
      const z = who ? who.z + 0.12 : max(end.z, man.z + 0.1);
      s.add(end.z - 0.6, () => { if (!who) s.shade(end.x, end.z, 5, 5, 0, 0, max(0, end.y - 0.1)); });
      s.add(z, () => {
        // 낚싯대: 손에서 끝까지 휜다. 당기면 더 휜다.
        const D = s.D, bend = 0.16 + min(0.7, tug * 0.5), pts = Array.from({ length: 15 }, (_, i) => { const k = i / 14, q = 2 * k * (1 - k); return s.put(lerp(hand.x, top.x, k), lerp(hand.y, top.y, k) + q * bend * 1.9, lerp(hand.z, top.z, k)); });
        for (let i = 0; i < 14; i++) s.bar([pts[i][0], pts[i][1] + D], [pts[i + 1][0], pts[i + 1][1] + D], i < 6 ? 3 : 2, '#4d2f1a'); for (let i = 0; i < 14; i++) s.bar(pts[i], pts[i + 1], i < 6 ? 2 : 1, i < 3 ? '#c4584a' : '#ecc887');
        for (let i = 0; i < N - 1; i++) s.bar(s.put(line[i].x, line[i].y, line[i].z), s.put(line[i + 1].x, line[i + 1].y, line[i + 1].z), 1, tie.line);
        const b = BITS[tie.bit], w = b.d[0].length, [px, py] = s.put(end.x, end.y, end.z), lean = who ? who.side * 0.5 : swing, up = kind === 'mouse' ? round(b.d.length * 0.75) : who ? 5 : 0;
        b.d.forEach((row, j) => { const off = round((j - (who ? b.d.length / 2 : 0)) * lean * 0.8); [...row].forEach((ch, i) => { if (ch === '.') return; s.g.fillStyle = b.c[ch]; s.g.fillRect(px + (i - (w >> 1) + off) * D, py + (j - up) * D, D, D); }); });
      });
      if (word && now > word.at && now < word.at + 1.1) s.say(word.who.x, word.who === cat ? 0.95 : 1.15, word.who.z, word.text);
    },
  };
  function drawCat(s, t) {
    const dx = end.x - cat.x, dz = end.z - cat.z, r = hypot(dx, dz), want = atan2(dx, dz), u = now - cat.at, d = dir8(cat.yaw), slant = d === 0 ? (dx >= 0 ? 1 : 7) : d === 4 ? (dx >= 0 ? 3 : 5) : d, at = { x: cat.x, z: cat.z }, perch = { ...at, y: cat.y, ground: cat.y, lead: 0.12 };
    if (cat.m === 'hop') s.cat({ ...at, y: cat.y, shadow: false, d: cat.to.x >= cat.from.x ? 2 : 6, m: 'leap', o: { k: round(min(1, u / cat.long) * 10) / 10 }, lead: 0.3 });
    else if (cat.m === 'home') s.cat({ ...at, d: slant, ...step({ dist: cat.dist }) });
    else if (cat.m === 'mid') s.cat({ ...perch, d: 1, m: 'gaze', t: u, o: { up: 0.3 } });
    else if (cat.m === 'high' || cat.m === 'nap') { const doze = u > 5.5; s.cat({ ...(cat.m === 'high' ? perch : at), d: 0, m: u < 1.6 ? 'sit' : 'loaf', t: u, o: u < 1.6 ? {} : doze ? { awake: 1, eyes: { open: 0, style: 'sleep' } } : { awake: 1 } }); if (doze) snooze(s, cat.x + 0.3, cat.y + 0.75, cat.z, now, cat.at + 5.5, 1e9); }
    else if (cat.m === 'watch') { const off = near(clamp(wrap(want - d * PI / 4), -0.9, 0.9), 0.15), up = near(clamp(0.06 + atan2(end.y - 0.62, max(0.35, r)) * 0.62, -0.24, 0.46), 0.08); s.cat({ ...at, d, m: 'gaze', t: t * 0.5, o: { up, side: off, eyes: { open: 1, pupil: near(lerp(0.8, 1.06, clamp(cat.heat, 0, 1)), 0.06) } } }); }
    else if (cat.m === 'wiggle') s.cat({ ...at, d: slant, m: 'wiggle', t: u });
    else if (cat.m === 'leap') s.cat({ ...at, y: cat.y, ground: 0, d: slant, m: 'leap', o: { k: round(min(1, u / cat.long) * 10) / 10 } });
    else if (cat.m === 'skid') s.cat({ ...at, d: slant, m: u < 0.36 ? 'skid' : 'stand', t: u });
    else if (cat.m === 'groom') s.cat({ ...at, d: sin(cat.yaw) >= 0 ? 1 : 7, m: 'groom', t: u });
    else if (cat.m === 'swat') s.cat({ ...at, d: slant, m: 'swat', t: 0.2 + u * 1.6 });
    else if (cat.m === 'run' || cat.m === 'go') s.cat({ ...at, d: slant, ...step({ dist: cat.dist }, cat.m === 'run') });
    else s.cat({ ...at, y: cat.y, ground: 0, d: cat.side > 0 ? 2 : 6, m: 'belly', t, o: { k: -cat.side, ...(tug > 0.3 ? { awake: 1, eyes: { open: 1, pupil: 1.06 } } : {}) } });
    if (cat.m === 'groom') s.emote('dots', cat.x, 1.12, cat.z, (u - 0.1) / 1.2); for (let i = 0; i < 2; i++) s.emote('heart', cat.x, 0.85, cat.z, (now - cat.love - i * 0.45) / 1.3, i ? 0.5 : -0.1); if (cat.m === 'skid') dust(s, cat.x, 0, cat.z, u, 0.02, '#d8c3a0', 5);
    if (cat.m === 'watch' && tot.m === 'hug') s.emote('dots', cat.x, 1.12, cat.z, (now - tot.at - 0.7) / 1.5);
  }
  function drawTot(s, t) {
    const u = now - tot.at, at = { x: tot.x, z: tot.z, y: tot.y, ground: 0 };
    if (tot.m === 'hop') { s.tot({ ...at, m: 'jump', o: { k: min(1, u / tot.long) }, shadow: false, lead: 0.4 }); return; }
    if (tot.m === 'sleep') { s.tot({ ...at, ground: tot.y, m: 'flop', t: u, o: { hold: 1e9, sound: u > 1.3 }, shut: u > 1.3, shadow: tot.y < 0.02, lead: 0.3 }); if (u > 1.5) snooze(s, tot.x - 0.3, tot.y + 0.6, tot.z, now, tot.at + 1.5, 1e9); return; }
    if (tot.m === 'walk') s.tot({ ...at, m: 'walk', t: tot.dist * 1.5, h: tot.h }); else if (tot.m === 'spin') s.tot({ ...at, m: 'spin', t: u, h: u * 9 }); else if (tot.m === 'flop') s.tot({ ...at, m: 'flop', t: u, o: { hold: tot.long ?? 1.5 } }); else if (tot.m === 'bonk') s.tot({ ...at, m: 'jump', o: { k: min(1, u / 0.3) } }); else if (tot.m === 'hug') s.tot({ ...at, m: 'pet', t: u * 0.8, h: tot.side * 0.3 }); else s.tot({ ...at, m: 'idle', t: u, h: tot.h });
    if (tot.m === 'flop') dust(s, tot.x, 0, tot.z, u, 0.24, '#d8c3a0', 5); s.emote('bang', tot.x, 1.1, tot.z, (now - tot.hurt) / 0.9); for (let i = 0; i < 2; i++) s.emote('heart', tot.x, 1, tot.z, (now - tot.love - i * 0.45) / 1.3, i ? 0.5 : -0.1);
  }
  const spot = (e) => { const r = canvas.getBoundingClientRect(), k = canvas.width / r.width, { S, ox, oy } = frameOf(canvas, cam()), lifted = e.pointerType === 'touch' ? 44 : 0; return onFloor(((e.clientX - r.left) * k + ox) / S, ((e.clientY - r.top - lifted) * k + oy) / S, 0.3); };
  const mine = () => { if (!ever) { score.cat = 0; score.tot = 0; } ever = true; touched = now; };
  const follow = (e) => { const p = spot(e); if (!Number.isFinite(p.x) || abs(p.x) > 60) return; goal.x = clamp(p.x, span.a - 0.1, span.b + 0.1); goal.z = clamp(p.z, 7.9, 10); mine(); };
  return {
    scene, score, move: follow, get kind() { return kind; },
    /** 캣타워와 방석이 함께 서 있나. */
    get roomy() { return !!tower || !!bed; },
    /** 화살표 키로 옮긴다. */
    nudge(x, z) { goal.x = clamp(goal.x + x, span.a - 0.1, span.b + 0.1); goal.z = clamp(goal.z + z, 7.9, 10); mine(); },
    /** 휙: 끝이 솟는다. */
    flick(e) { if (e) follow(e); lift = 0.85; mine(); },
    /** 사람이 흔들고 있나(저절로 흔들리는 동안은 아니다). */
    get mine() { return ever; },
    tip(name) { if (!TIPS[name] || kind === name) return; if (cat.m === 'hold') { set(cat, 'watch'); cat.heat = 0; cat.slip = 0; cat.love = -9; } if (tot.m === 'hug') { set(tot, 'idle'); tot.end = now + 1; } kind = name; lift = 0.4; if (ever) touched = now; },
    /** 확인용. */
    peek: () => ({ cat: { ...cat }, tot: { ...tot }, end: { ...end }, top: { ...top }, pace, tug, now, goal: { ...goal }, man: { ...man } }),
  };
}

