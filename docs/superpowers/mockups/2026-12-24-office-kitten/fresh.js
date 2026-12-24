// 시안 — 새 제안 가운데 고른 둘: 주니어 일기 · 포개져 자기.
import { FONT, baby, lerp, look } from './stage.js';
import { mover, goTot, dust, snooze, seg, on, soft, hop } from './scenes.js';
const { sin, abs, floor, max, min, round } = Math;

const PAW = ['.x.x.', 'x.x.x', '.xxx.', 'xxxxx', '.xxx.'];
/** 발도장 하나. */
const print = (g, x, y, u, color, a = 1) => { g.globalAlpha = a; g.fillStyle = color; PAW.forEach((row, j) => [...row].forEach((c, i) => { if (c === 'x') g.fillRect(round(x + (i - 2.5) * u), round(y + (j - 2.5) * u), u, u); })); g.globalAlpha = 1; };
let photo = null, photoOf = '';
/** 이름표에 붙일 사진. */
export const portrait = () => { if (photo && photoOf === look.kit) return photo; const c = document.createElement('canvas'); c.width = c.height = 186; if (!baby(c, look.kit, 3)) return null; photoOf = look.kit; return (photo = c); };
const PAGE = ['12월 24일 주니어 일기', '정대준이 컵을 네 개 떨어뜨렸다.', '나는 아니다.', '방구 냄새가 나서 묻었다.', '머리 위에 올라갔다. 높았다.', '물고기는 오늘도 나를 모른다.'], SPEED = 13, GAP = 0.45;
/** 줄마다 쓰기 시작하는 때. */
const STARTS = PAGE.reduce((list, line, i) => [...list, i ? list[i - 1] + PAGE[i - 1].length / SPEED + GAP : 0.5], []), DONE = STARTS[PAGE.length - 1] + PAGE[PAGE.length - 1].length / SPEED;

export const FRESH = {
  diary: {
    T: DONE + 6, cam: { x: 7.6, z: 8.7, y: 0.62, w: 118 },
    play(s, t) {
      const { css: c, W, H } = s, hit = DONE + 1.1, down = t > hit;
      s.add(-5, () => {
        const { g } = s, x = round(20 * c), y = round(16 * c), w = W - 2 * x, h = H, u = round(2 * c), gap = min(34 * c, (H - 74 * c) / 6); g.fillStyle = 'rgba(12,8,14,.46)'; g.fillRect(0, 0, W, H); g.fillStyle = '#2b2130'; g.fillRect(x - u, y - u, w + 2 * u, h); g.fillStyle = '#f8f4e7'; g.fillRect(x, y, w, h); g.fillStyle = '#e9e2cf'; g.fillRect(x + w - 3 * u, y, 3 * u, h);
        g.fillStyle = '#c9d7ea'; for (let i = 0; i < 9; i++) g.fillRect(x, round(y + 48 * c + i * gap), w, max(1, round(c))); g.fillStyle = '#e9a3a0'; g.fillRect(x + round(26 * c), y, max(1, round(c)), h);
        PAGE.forEach((line, i) => { const many = floor((t - STARTS[i]) * SPEED); if (many <= 0) return; const size = (i ? 17 : 18.5) * c; g.font = `${i ? 600 : 750} ${size}px ${FONT}`; g.textBaseline = 'middle'; g.fillStyle = i ? '#3b3446' : '#5a48d8'; let px = x + 38 * c; [...line].slice(0, many).forEach((ch, j) => { const q = i * 31 + j * 13, wide = g.measureText(ch).width; g.save(); g.translate(px + wide / 2, y + 31 * c + i * gap + sin(q * 1.7) * 1.7 * c); g.rotate(sin(q * 2.9) * 0.075); g.fillText(ch, -wide / 2, 0); g.restore(); px += wide + 0.6 * c; }); });
        if (down) print(g, W * 0.6, H - 34 * c, round(5 * c), '#c4485a', 0.86);
      });
      const at = { x: 8.62, z: 9.2 }, writing = PAGE.some((line, i) => on(t, STARTS[i], STARTS[i] + line.length / SPEED)), k = seg(t, hit - 0.5, hit);
      if (on(t, hit - 0.5, hit)) s.tot({ x: lerp(at.x, 8.06, k), z: at.z, y: hop(k) * 0.55, ground: 0, m: 'jump', o: { k } }); else if (t < hit) s.tot({ ...at, m: 'idle', t: 0.2, h: -0.62, nod: writing ? 0.24 + abs(sin(t * 11)) * 0.12 : 0.02, dx: writing ? round(sin(t * 23)) * 0.5 : 0 }); else if (t < hit + 0.8) s.tot({ x: 8.06, z: at.z, m: 'idle', t: 0.2 }); else goTot(s, t, mover(t, [[hit + 0.8, 8.06, at.z], [hit + 1.6, at.x, at.z]]), { m: 'pet', t: t * 0.6, h: -0.2 }); dust(s, 8.06, 0, at.z, t, hit, '#e8dcc6', 7); s.emote('heart', at.x, 0.95, at.z, (t - hit - 2) / 1.4);
    },
  },
  // 정대준은 늘 앞에 있다. 주니어는 등 너머에 엎혀 머리 뒤로만 보이고, 눕고 나면 눈이 감긴다.
  pile: {
    T: 15, cam: { x: 7.62, z: 8.66, y: 0.72, w: 88 },
    play(s, t) {
      const X = 7.6, Z = 8.66, breath = sin(t * 1.35) * 0.014, B = { x: X + 0.15, y: 0.55 + breath, z: Z - 0.16 }, peep = on(t, 10.2, 11.7), m = mover(t, [[0.4, 5.7, 8.44], [1.9, 6.78, 8.44]]);
      if (t < 3.1) goTot(s, t, m, { m: 'idle', t: 0.2, h: 0.7, tilt: on(t, 2.2, 2.9) ? 0.36 : 0 }); else if (t < 3.6) { const k = seg(t, 3.1, 3.6); s.tot({ x: lerp(6.78, B.x, k), z: lerp(8.44, B.z, k), y: lerp(0, B.y, k) + hop(k) * 0.42, m: 'jump', o: { k }, shadow: false }); }
      else if (t < 5.2) s.tot({ ...B, m: 'spin', t: t * 0.5, h: (t - 3.6) * 7.8, shadow: false }); else s.tot({ ...B, m: 'flop', t: t - 5.2, tilt: -soft(seg(t, 5.35, 6)), o: { hold: 30, side: -1, sound: t > 6.2 }, shut: t > 6.2, shadow: false });
      s.cat({ x: X, z: Z, d: 1, m: 'curl', t, o: peep ? { eyes: { style: 'open', open: 0.34, pupil: 0.8 } } : {} });
      if (t > 1) snooze(s, X + 0.62, 0.36, Z, t, 0.2, 10); if (t > 6.6) snooze(s, X - 0.56, 0.98, Z, t, 6.6, 14.6); if (t > 12) snooze(s, X + 0.62, 0.36, Z, t, 12, 14.6); s.emote('dots', X + 0.62, 0.62, Z, (t - 10.4) / 1.3);
    },
  },
};

