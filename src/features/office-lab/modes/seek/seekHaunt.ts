/**
 * 숨바꼭질의 으스스한 것들 — 모니터와 귀신, 그리고 아주 작은 소리.
 *
 * 모니터: 책상 · 모니터 가구의 화면마다 빛나는 판을 하나씩 붙인다(빛 계산을 받지 않는 판 — 어둠 속에서도 화면 그대로 보인다).
 *  - 켜진 모니터는 앞쪽을 비추는 빛이다. 가까이 숨은 동료가 있으면 그 빛이 사람 모양 그림자를 만든다(그림자 점광원은 하나뿐이라
 *    가장 쓸모 있는 모니터 — 깜빡이는 것, 곁에 숨은 사람이 있는 것 — 에 준다).
 *  - '파파팍': 가끔 한 대가 0.5~1초 동안 화면을 마구 바꾸며 번쩍인다. 끝나면 꺼지거나 켜진 채로 남는다.
 *  - 누르거나(가까이서) 곁에서 F 로 켜고 끈다: 켤 때는 가로줄 → 로고 → 바탕 화면, 끌 때는 가로줄 → 점 → 꺼짐.
 *  - 움직임 줄이기면 번쩍이지 않고 색 막대 화면이 잠깐 가만히 떠 있다가 바뀐다.
 *
 * 귀신(백룸 느낌) 셋 — 키 큰 사람 · 기어 오는 것 · 동료를 닮은 것(SeekGhostKind). 빛 계산을 받는 그림이라 손전등 끝이나 번쩍이는
 * 모니터에 스칠 때만 희미하게 보이고, 그림자는 없다. 키 큰 사람은 멀리 어둠 속에 그냥 서 있고(비추면 고개를 기울이고 움찔한다), 빛이
 * 떠났다 돌아오면 사라졌거나 다른 먼 곳에 서 있다. 가까이 가면(5칸 안) 빛이 없는 사이에, 비추고 있어도 3.5칸 안이면 사라진다.
 * 기어 오는 것은 빛이 없을 때만 다가오고, 동료를 닮은 것은 오래 비추면 돌아본다. 한 판에 많아야 두 번(처음은 늘 키 큰 사람).
 * 손자국 · 발자국 · 깜빡임 같은 일은 seekScares.ts.
 */
import { LinearSRGBColorSpace, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import type { DataTexture, PointLight } from 'three';
import { officePropOption, officePropPoint } from '../../../office/domain/officeFurniture.ts';
import { createOfficePixels, officeHexToRgb } from '../../../office/domain/officePixels.ts';
import type { OfficePixels } from '../../../office/domain/officePixels.ts';
import { officeSpaceAt, officeSpaces } from '../../../office/domain/officeSpaces.ts';
import type { OfficeSpaces } from '../../../office/domain/officeSpaces.ts';
import { OFFICE_DEFAULT_PALETTES, buildOfficeFrames, officeArtFromPalette } from '../../../office/domain/officeSprite.ts';
import { officePixelTexture, writeOfficePixelTexture } from '../../../office/render/officeTexture.ts';
import { CRAWL_H, CRAWL_W, crawlerPixels, hollowFace } from './seekScares.ts';
import type { LabSprite } from '../../stage/labLit.ts';
import type { LabApi } from '../../stage/labTypes.ts';

type RGB = readonly [number, number, number];
const rgb = (n: number): RGB => [(n >> 16) & 255, (n >> 8) & 255, n & 255];

function paint(px: OfficePixels, x: number, y: number, w: number, h: number, c: RGB): void {
  for (let j = Math.max(0, y); j < Math.min(px.h, y + h); j++) {
    for (let i = Math.max(0, x); i < Math.min(px.w, x + w); i++) {
      const k = (j * px.w + i) * 4;
      px.data[k] = c[0]; px.data[k + 1] = c[1]; px.data[k + 2] = c[2]; px.data[k + 3] = 255;
    }
  }
}

// ─── 소리(아주 작게) ─────────────────────────────────────────────────────────────────────────────

/** 숨바꼭질의 작은 소리: 모니터의 지직 · 딸깍, 귀신을 봤을 때의 낮은 웅웅. 처음 누르거나 키를 누른 뒤에만 난다. */
export class SeekSound {
  on = true;
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;

  /** 사람의 누르기 · 키 안에서 부른다(브라우저는 그때만 소리를 허락한다). */
  wake(): void {
    if (!this.on) return;
    try {
      if (!this.ctx) this.ctx = new AudioContext();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch { this.ctx = null; }
  }

  private ready(): AudioContext | null {
    return this.on && this.ctx && this.ctx.state === 'running' ? this.ctx : null;
  }

  private noiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noise) {
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.noise = buffer;
    }
    return this.noise;
  }

  /** 지직(모니터가 번쩍일 때 한 번). vol 0~1. */
  crackle(vol: number): void {
    const ctx = this.ready();
    if (!ctx || vol < 0.03) return;
    const src = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), gain = ctx.createGain(), t = ctx.currentTime;
    src.buffer = this.noiseBuffer(ctx);
    hp.type = 'highpass'; hp.frequency.value = 1600 + Math.random() * 2400;
    gain.gain.setValueAtTime(0.022 * vol, t); gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    src.connect(hp).connect(gain).connect(ctx.destination);
    src.start(t, Math.random() * 0.4, 0.04);
  }

  /** 딸깍(전원). */
  click(vol: number): void {
    const ctx = this.ready();
    if (!ctx || vol < 0.03) return;
    const osc = ctx.createOscillator(), gain = ctx.createGain(), t = ctx.currentTime;
    osc.frequency.setValueAtTime(140, t); osc.frequency.exponentialRampToValueAtTime(45, t + 0.07);
    gain.gain.setValueAtTime(0.03 * vol, t); gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t); osc.stop(t + 0.1);
  }

  /** 낮게 웅웅(귀신을 봤을 때 한 번, 2초쯤). */
  hum(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime, gain = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 320;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.03, t + 0.7);
    gain.gain.linearRampToValueAtTime(0.0001, t + 2.2);
    gain.connect(ctx.destination);
    for (const f of [46, 49.5, 92.6]) {
      const osc = ctx.createOscillator();
      osc.type = f > 90 ? 'triangle' : 'sine';
      osc.frequency.value = f;
      osc.connect(lp);
      osc.start(t); osc.stop(t + 2.3);
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx);
    src.loop = true;
    const hiss = ctx.createGain();
    hiss.gain.value = 0.25;
    src.connect(hiss).connect(lp);
    src.start(t); src.stop(t + 2.3);
    lp.connect(gain);
  }

  /** 퍽(손바닥이 유리 · 화면에 부딪는 소리). */
  thud(vol: number): void {
    const ctx = this.ready();
    if (!ctx || vol < 0.03) return;
    const t = ctx.currentTime, osc = ctx.createOscillator(), g = ctx.createGain();
    osc.frequency.setValueAtTime(120, t); osc.frequency.exponentialRampToValueAtTime(38, t + 0.12);
    g.gain.setValueAtTime(0.09 * vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(g).connect(ctx.destination);
    osc.start(t); osc.stop(t + 0.17);
    const src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), ng = ctx.createGain();
    src.buffer = this.noiseBuffer(ctx);
    lp.type = 'lowpass'; lp.frequency.value = 900;
    ng.gain.setValueAtTime(0.05 * vol, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    src.connect(lp).connect(ng).connect(ctx.destination);
    src.start(t, Math.random() * 0.3, 0.08);
  }

  /** 치지지직(모니터가 한꺼번에 잡음 화면이 될 때). */
  staticBurst(seconds: number, vol: number): void {
    const ctx = this.ready();
    if (!ctx || vol < 0.03) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noiseBuffer(ctx); src.loop = true;
    bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.7;
    g.gain.setValueAtTime(0.0001, t);
    // 지직거림: 잘게 끊기는 세기.
    for (let s = 0; s < seconds; s += 0.035) g.gain.setValueAtTime((Math.random() < 0.7 ? 0.03 : 0.006) * vol, t + s);
    g.gain.setValueAtTime(0.0001, t + seconds);
    src.connect(bp).connect(g).connect(ctx.destination);
    src.start(t); src.stop(t + seconds + 0.05);
  }

  /** 형광등이 켜질 듯 말 듯 웅(누런 깜빡임). */
  buzz(seconds: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime, osc = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    osc.type = 'sawtooth'; osc.frequency.value = 120;
    lp.type = 'lowpass'; lp.frequency.value = 1400;
    g.gain.setValueAtTime(0.025, t); g.gain.setValueAtTime(0.0001, t + seconds);
    osc.connect(lp).connect(g).connect(ctx.destination);
    osc.start(t); osc.stop(t + seconds + 0.02);
  }

  /** 맨발 한 걸음(아주 작게, 질척). */
  step(vol: number): void {
    const ctx = this.ready();
    if (!ctx || vol < 0.03) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noiseBuffer(ctx);
    lp.type = 'lowpass'; lp.frequency.value = 500;
    g.gain.setValueAtTime(0.035 * vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    src.connect(lp).connect(g).connect(ctx.destination);
    src.start(t, Math.random() * 0.3, 0.1);
  }

  /** 끽(바로 앞에 나타났을 때 — 날카롭지만 크지 않게). */
  sting(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime, g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    g.connect(ctx.destination);
    for (const f of [1046, 1108, 1568, 92]) {
      const osc = ctx.createOscillator();
      osc.type = f < 200 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(f, t); osc.frequency.linearRampToValueAtTime(f * 0.94, t + 0.9);
      osc.connect(g);
      osc.start(t); osc.stop(t + 0.92);
    }
  }

  dispose(): void {
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }
}

// ─── 모니터 ────────────────────────────────────────────────────────────────────────────────────

const SW = 16, SH = 10;
const DESK_BG = [0x1b3d73, 0x2a2147, 0x143b36, 0x3b2a1a];
export type ScreenKind = 'desk' | 'white' | 'red' | 'green' | 'magenta' | 'bars' | 'noise' | 'line' | 'blue' | 'logo' | 'dot' | 'black';
const STROBE_KINDS: ScreenKind[] = ['white', 'red', 'green', 'magenta', 'bars', 'noise', 'blue', 'black', 'white', 'noise', 'line'];
const BARS = [0xf2f2f2, 0xf2e23a, 0x3ae6f2, 0x3af25a, 0xe63af2, 0xf23a3a, 0x3a5af2];

/** 화면 한 장을 그리고, 그 화면이 내는 빛(색 · 세기 배율)을 돌려준다. */
function drawScreen(px: OfficePixels, kind: ScreenKind, seed: number): { color: number; power: number } {
  const black = rgb(0x05060a);
  switch (kind) {
    case 'desk': {
      paint(px, 0, 0, SW, SH, rgb(DESK_BG[seed % DESK_BG.length]));
      paint(px, 0, SH - 1, SW, 1, rgb(0x0c1424));
      const wx = 1 + (seed % 4), wy = 1 + ((seed >> 2) % 2);
      paint(px, wx, wy, 9, 6, rgb(0xcfd8e6));
      paint(px, wx, wy, 9, 1, rgb(0x6c8cd5));
      for (let r = 0; r < 3; r++) paint(px, wx + 1, wy + 2 + r, 3 + ((seed >> r) & 3), 1, rgb(0x8a94a6));
      if (seed % 2) paint(px, 12, 2, 3, 4, rgb(0xe6c86a));
      return { color: 0x9fbcff, power: 1 };
    }
    case 'white': paint(px, 0, 0, SW, SH, rgb(0xffffff)); return { color: 0xffffff, power: 2.3 };
    case 'red': paint(px, 0, 0, SW, SH, rgb(0xff2b3b)); return { color: 0xff3a46, power: 1.7 };
    case 'green': paint(px, 0, 0, SW, SH, rgb(0x2bff7a)); return { color: 0x3aff86, power: 1.7 };
    case 'magenta': paint(px, 0, 0, SW, SH, rgb(0xff3bd8)); return { color: 0xff4ade, power: 1.7 };
    case 'bars':
      for (let i = 0; i < BARS.length; i++) paint(px, Math.round(i * SW / BARS.length), 0, Math.ceil(SW / BARS.length), SH, rgb(BARS[i]));
      return { color: 0xd8dcff, power: 1.7 };
    case 'noise':
      for (let j = 0; j < SH; j++) for (let i = 0; i < SW; i++) { const g = Math.floor(Math.random() * 230); paint(px, i, j, 1, 1, [g, g, g + 15]); }
      return { color: 0xc8ccd8, power: 1.3 };
    case 'line': paint(px, 0, 0, SW, SH, black); paint(px, 0, 4, SW, 2, rgb(0xf4f8ff)); return { color: 0xdfe8ff, power: 0.55 };
    case 'blue':
      paint(px, 0, 0, SW, SH, rgb(0x1f4fd6));
      for (let r = 0; r < 4; r++) paint(px, 2, 2 + r * 2, 4 + ((seed + r * 5) % 9), 1, rgb(0xe8eeff));
      return { color: 0x4f7bff, power: 1.4 };
    case 'logo': paint(px, 0, 0, SW, SH, black); paint(px, 7, 4, 2, 2, rgb(0xe8eeff)); return { color: 0x8899bb, power: 0.22 };
    case 'dot': paint(px, 0, 0, SW, SH, black); paint(px, 7, 4, 2, 1, rgb(0xffffff)); return { color: 0xffffff, power: 0.08 };
    case 'black': paint(px, 0, 0, SW, SH, black); return { color: 0x000000, power: 0 };
  }
}

interface Screen { mesh: Mesh; material: MeshBasicMaterial; texture: DataTexture; px: OfficePixels }

export interface SeekMonitor {
  /** 화면 가운데(바닥 좌표 · 높이). */
  x: number; y: number; z: number;
  /** 화면이 보는 쪽(바닥에서). */
  nx: number; nz: number;
  /** 화면들의 가로 반폭(누르기 판정). */
  half: number;
  space: number;
  screens: Screen[];
  seed: number;
  on: boolean;
  mode: 'idle' | 'strobe' | 'boot' | 'off' | 'static' | 'hold';
  /** hold 동안 띄울 화면. */
  holdKind: ScreenKind;
  t: number;
  dur: number;
  tick: number;
  after: boolean;
  kind: ScreenKind;
  /** 지금 내는 빛의 세기 배율과 색. */
  power: number;
  color: number;
}

/** 모니터 빛: 그림자 점광원 하나 + 그림자 없는 점광원 몇 개를 쓸모 있는 모니터에 나눠 준다. */
const MONITOR_PLAIN_LIGHTS = 5;

export class SeekMonitors {
  readonly list: SeekMonitor[] = [];
  private readonly geometry = new PlaneGeometry(1, 1);
  private readonly lights: PointLight[] = [];
  private shadowLight: PointLight | null = null;
  private readonly spaces: OfficeSpaces;

  constructor(private readonly api: LabApi, private readonly sound: SeekSound) {
    this.spaces = officeSpaces(api.grid);
    let seed = 1;
    for (const prop of api.layout.props) {
      let rows: Array<{ lx: number; w: number; h: number }> = [];
      let bottom = 0.95, front = -0.275;
      if (prop.kind === 'desk') {
        const count = officePropOption(prop, 'screens');
        if (count === 1) rows = [{ lx: 0, w: 0.86, h: 0.52 }];
        else if (count === 2) rows = [-0.45, 0.45].map((lx) => ({ lx, w: 0.86, h: 0.52 }));
        else if (count >= 3) rows = [-0.62, 0, 0.62].map((lx) => ({ lx, w: 0.6, h: 0.44 }));
      } else if (prop.kind === 'monitor') {
        rows = [{ lx: 0, w: 0.91, h: 0.55 }]; bottom = 0.955; front = 0.087;
      }
      if (!rows.length) continue;
      const o = officePropPoint(prop, 0, 0), f = officePropPoint(prop, 0, 1);
      if (!o || !f) continue;
      const nx = f.x - o.x, nz = f.z - o.z, angle = Math.atan2(nx, nz);
      const screens: Screen[] = rows.map((row) => {
        const px = createOfficePixels(SW, SH);
        drawScreen(px, 'black', 0);
        const texture = officePixelTexture(px);
        const material = new MeshBasicMaterial({ map: texture });
        material.color.setRGB(1, 1, 1, LinearSRGBColorSpace);
        const mesh = new Mesh(this.geometry, material);
        mesh.userData.labSkip = true;
        mesh.castShadow = false;
        mesh.scale.set(row.w * 0.94, row.h * 0.9, 1);
        const at = officePropPoint(prop, row.lx, front + 0.012)!;
        mesh.position.set(at.x, bottom + row.h / 2, at.z);
        mesh.rotation.y = angle;
        mesh.visible = false;
        api.fx.add(mesh);
        return { mesh, material, texture, px };
      });
      const center = officePropPoint(prop, 0, front + 0.012)!;
      const half = Math.max(...rows.map((row) => Math.abs(row.lx) + row.w / 2));
      this.list.push({
        x: center.x, y: bottom + rows[0].h / 2, z: center.z, nx, nz, half,
        space: officeSpaceAt(api.grid, this.spaces, center.x, center.z),
        screens, seed: seed++ * 7 + Math.floor(Math.random() * 5), on: false, mode: 'idle', t: 0, dur: 0, tick: 0, after: false,
        kind: 'black', holdKind: 'white', power: 0, color: 0,
      });
    }
    for (let i = 0; i < Math.min(MONITOR_PLAIN_LIGHTS, this.list.length); i++) {
      const light = api.lights.point({ intensity: 0 });
      if (light) this.lights.push(light);
    }
    if (this.list.length) this.shadowLight = api.lights.point({ shadow: true, intensity: 0 });
  }

  /** 새 판: 누가 켜 두고 간 모니터 몇 대(4대 중 1대쯤). */
  reset(): void {
    for (const m of this.list) {
      m.on = Math.random() < 0.25;
      m.mode = 'idle'; m.t = 0;
      this.show(m, m.on ? 'desk' : 'black');
    }
  }

  private show(m: SeekMonitor, kind: ScreenKind): void {
    if (m.kind === kind && kind !== 'noise') return;
    m.kind = kind;
    let light = { color: 0, power: 0 };
    m.screens.forEach((screen, i) => {
      light = drawScreen(screen.px, kind, m.seed + i * 3);
      writeOfficePixelTexture(screen.texture, screen.px);
      screen.texture.needsUpdate = true;
    });
    m.color = light.color;
    m.power = light.power;
  }

  private sameSpace(m: SeekMonitor): boolean {
    if (this.api.world.showAll || m.space < 0) return true;
    const me = this.api.me.walker;
    return officeSpaceAt(this.api.grid, this.spaces, me.x, me.z) === m.space;
  }

  /** 켜기 · 끄기(켜는 중이면 끈다). byMe 면 딸깍 소리. */
  toggle(m: SeekMonitor, byMe = false): boolean {
    const turningOn = !(m.on || m.mode === 'boot') || m.mode === 'off';
    if (turningOn) { m.mode = 'boot'; m.t = 0; m.on = true; }
    else { m.mode = 'off'; m.t = 0; m.on = false; }
    if (this.api.reduce) { m.mode = 'idle'; this.show(m, m.on ? 'desk' : 'black'); }
    if (byMe) this.sound.click(1);
    else this.sound.click(this.volumeAt(m));
    return m.on;
  }

  /** 파파팍. after 가 없으면 반쯤은 전원이 바뀐 채로 끝난다. */
  strobe(m: SeekMonitor, seconds = 0.5 + Math.random() * 0.5, after?: boolean): void {
    m.mode = 'strobe'; m.t = 0; m.dur = seconds; m.tick = 0;
    m.after = after ?? (Math.random() < 0.45 ? !m.on : m.on);
    if (this.api.reduce) this.show(m, 'bars');
  }

  /** 치지직: seconds 동안 잡음 화면이었다가 원래 전원대로 돌아간다. */
  noise(m: SeekMonitor, seconds: number): void {
    m.mode = 'static'; m.t = 0; m.dur = seconds; m.tick = 0; m.after = m.on;
    if (this.api.reduce) this.show(m, 'bars');
  }

  /** 한 화면을 seconds 동안 그대로 띄운다(손바닥이 찍힐 때의 흰 화면). */
  hold(m: SeekMonitor, kind: ScreenKind, seconds: number): void {
    m.mode = 'hold'; m.t = 0; m.dur = seconds; m.after = m.on; m.holdKind = kind;
    this.show(m, kind);
  }

  /** 화면 위 자리(CSS 픽셀)에 있는 모니터(화면 판 위를 눌렀을 때만). */
  pickAt(sx: number, sy: number): SeekMonitor | null {
    let best: SeekMonitor | null = null, bestD = Infinity;
    for (const m of this.list) {
      if (!this.sameSpace(m)) continue;
      const c = this.api.project(m.x, m.y, m.z);
      if (!c) continue;
      const rx = -m.nz, rz = m.nx;
      const edge = this.api.project(m.x + rx * m.half, m.y, m.z + rz * m.half), top = this.api.project(m.x, m.y + 0.3, m.z);
      const reach = Math.max(10, edge ? Math.hypot(edge.sx - c.sx, edge.sy - c.sy) : 0, top ? Math.hypot(top.sx - c.sx, top.sy - c.sy) : 0) + 4;
      const d = Math.hypot(sx - c.sx, sy - c.sy);
      if (d <= reach && d < bestD) { best = m; bestD = d; }
    }
    return best;
  }

  /** (x, z) 에서 가장 가까운 모니터(max 칸 안). */
  nearest(x: number, z: number, max: number): SeekMonitor | null {
    let best: SeekMonitor | null = null, bestD = max;
    for (const m of this.list) {
      const d = Math.hypot(m.x + m.nx * 0.4 - x, m.z + m.nz * 0.4 - z);
      if (d <= bestD && this.sameSpace(m)) { best = m; bestD = d; }
    }
    return best;
  }

  /** (x, z) 가 지금 모니터 빛을 받는지(귀신 보기). */
  litAt(x: number, z: number): boolean {
    return this.list.some((m) => m.power > 0.45 && this.sameSpace(m) && Math.hypot(m.x + m.nx * 0.3 - x, m.z + m.nz * 0.3 - z) < 1.2 + m.power * 1.6);
  }

  private volumeAt(m: SeekMonitor): number {
    const me = this.api.me.walker;
    return 1 / (1 + Math.hypot(m.x - me.x, m.z - me.z) / 3);
  }

  update(dt: number, hiders: ReadonlyArray<{ x: number; z: number }>): void {
    const reduce = this.api.reduce;
    for (const m of this.list) {
      m.t += dt;
      if (m.mode === 'strobe') {
        if (!reduce) {
          m.tick -= dt;
          if (m.tick <= 0) {
            m.tick = 0.045 + Math.random() * 0.065;
            let next = STROBE_KINDS[Math.floor(Math.random() * STROBE_KINDS.length)];
            if (next === m.kind && next !== 'noise') next = next === 'white' ? 'black' : 'white';
            this.show(m, next);
            this.sound.crackle(this.volumeAt(m));
          }
        }
        if (m.t >= m.dur) {
          if (m.after !== m.on) this.sound.click(this.volumeAt(m));
          m.on = m.after; m.mode = 'idle';
        }
      } else if (m.mode === 'boot') {
        this.show(m, m.t < 0.12 ? 'line' : m.t < 0.45 ? 'logo' : 'desk');
        if (m.t >= 0.7) m.mode = 'idle';
      } else if (m.mode === 'off') {
        this.show(m, m.t < 0.12 ? 'line' : m.t < 0.25 ? 'dot' : 'black');
        if (m.t >= 0.25) m.mode = 'idle';
      } else if (m.mode === 'static') {
        if (!reduce) {
          m.tick -= dt;
          if (m.tick <= 0) { m.tick = 0.035 + Math.random() * 0.04; this.show(m, Math.random() < 0.86 ? 'noise' : Math.random() < 0.5 ? 'line' : 'black'); }
        }
        if (m.t >= m.dur) { m.on = m.after; m.mode = 'idle'; }
      } else if (m.mode === 'hold') {
        this.show(m, m.holdKind);
        if (m.t >= m.dur) { m.on = m.after; m.mode = 'idle'; }
      }
      if (m.mode === 'idle') this.show(m, m.on ? 'desk' : 'black');
      // 켜는 중의 바탕 화면은 서서히 밝아진다.
      const ramp = m.mode === 'boot' && m.kind === 'desk' ? Math.min(1, (m.t - 0.45) / 0.25) : 1;
      const visible = m.kind !== 'black' && this.sameSpace(m);
      const shade = m.kind === 'desk' ? 0.85 * ramp : 1;
      for (const screen of m.screens) {
        screen.mesh.visible = visible;
        screen.material.color.setRGB(shade, shade, shade, LinearSRGBColorSpace);
      }
    }
    this.assignLights(hiders);
  }

  private assignLights(hiders: ReadonlyArray<{ x: number; z: number }>): void {
    const me = this.api.me.walker;
    // 형광등이 켜진 방에서는 모니터 빛이 티 나지 않는다(화면 자체는 그대로 켜지고 번쩍인다).
    const dim = 1 - (this.api.world.lightsOn ? Math.min(1, this.api.world.lightLevel) : 0);
    const hiderNear = (m: SeekMonitor) => hiders.some((h) => Math.hypot(h.x - (m.x + m.nx), h.z - (m.z + m.nz)) < 3.2);
    const active = this.list
      .filter((m) => m.power > 0.05 && this.sameSpace(m))
      .map((m) => ({ m, score: (m.mode === 'strobe' || m.mode === 'hold' ? 100 : m.mode === 'static' ? 60 : 0) + (hiderNear(m) ? 20 : 0) - Math.hypot(m.x - me.x, m.z - me.z) }))
      .sort((a, b) => b.score - a.score);
    const place = (light: PointLight, m: SeekMonitor) => {
      const ramp = m.mode === 'boot' && m.kind === 'desk' ? Math.min(1, (m.t - 0.45) / 0.25) : 1;
      // 화면 조금 앞 · 위에서, 거리에 따라 천천히 약해지게(가까운 책상 위만 하얗게 타지 않게).
      light.position.set(m.x + m.nx * 0.6, m.y + 0.35, m.z + m.nz * 0.6);
      light.color.setHex(m.color, LinearSRGBColorSpace);
      const loud = m.mode === 'strobe' || m.mode === 'hold' || m.mode === 'static';
      light.distance = loud ? 6.5 : 5;
      light.decay = 1;
      light.intensity = (loud ? 0.75 : 0.55) * m.power * ramp * dim;
    };
    let next = 0;
    if (this.shadowLight) {
      const first = active[0];
      if (first) { place(this.shadowLight, first.m); next = 1; } else this.shadowLight.intensity = 0;
    }
    this.lights.forEach((light, i) => {
      const item = active[next + i];
      if (item) place(light, item.m); else light.intensity = 0;
    });
  }

  dispose(): void {
    for (const m of this.list) for (const screen of m.screens) {
      this.api.fx.remove(screen.mesh);
      screen.material.dispose();
      screen.texture.dispose();
    }
    this.list.length = 0;
    for (const light of this.lights) this.api.lights.release(light);
    this.lights.length = 0;
    this.api.lights.release(this.shadowLight);
    this.shadowLight = null;
    this.geometry.dispose();
  }
}

// ─── 귀신 ──────────────────────────────────────────────────────────────────────────────────────

const GHOST_PX_W = 18, GHOST_PX_H = 68;
const GHOST_W = GHOST_PX_W / 32, GHOST_H = GHOST_PX_H / 32;
const CRAWL_SIZE: readonly [number, number] = [CRAWL_W / 32, CRAWL_H / 32];

/** 얼굴 없는 키 크고 마른 사람(18×68 점, 발이 아래). 팔이 무릎까지 내려오고 손가락이 길다. */
export function ghostPixels(): OfficePixels {
  const px = createOfficePixels(GHOST_PX_W, GHOST_PX_H);
  const body = new Uint8Array(GHOST_PX_W * GHOST_PX_H);
  const fill = (x0: number, x1: number, y0: number, y1: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) body[y * GHOST_PX_W + x] = 1;
  };
  // 머리(조금 긴 달걀꼴, 얼굴 없음).
  fill(7, 10, 1, 1); fill(6, 11, 2, 8); fill(7, 10, 9, 9); fill(8, 9, 10, 10);
  // 긴 목, 좁고 처진 어깨.
  fill(8, 9, 11, 15); fill(6, 11, 16, 16); fill(5, 12, 17, 18);
  // 몸통(아래로 좁아진다), 엉덩이.
  fill(6, 11, 19, 31); fill(7, 10, 32, 40);
  // 팔: 어깨에서 무릎까지 한 점 굵기로, 손가락은 길게 셋.
  fill(4, 4, 18, 48); fill(13, 13, 18, 48);
  fill(3, 3, 49, 53); fill(4, 4, 49, 55); fill(5, 5, 49, 52);
  fill(14, 14, 49, 53); fill(13, 13, 49, 55); fill(12, 12, 49, 52);
  // 다리(가늘고 길다), 발.
  fill(6, 7, 41, 65); fill(10, 11, 41, 65); fill(5, 7, 66, 66); fill(10, 12, 66, 66);
  const base: RGB = [186, 182, 170], shade: RGB = [146, 142, 132], light: RGB = [212, 208, 196], line: RGB = [54, 51, 47];
  const set = (x: number, y: number, c: RGB) => { const k = (y * GHOST_PX_W + x) * 4; px.data[k] = c[0]; px.data[k + 1] = c[1]; px.data[k + 2] = c[2]; px.data[k + 3] = 255; };
  for (let y = 0; y < GHOST_PX_H; y++) for (let x = 0; x < GHOST_PX_W; x++) {
    if (body[y * GHOST_PX_W + x]) {
      const c = y <= 4 && x <= 8 ? light : x >= 10 && y > 10 ? shade : base;
      set(x, y, c);
    } else {
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
        const nx = x + dx, ny = y + dy;
        return nx >= 0 && ny >= 0 && nx < GHOST_PX_W && ny < GHOST_PX_H && body[ny * GHOST_PX_W + nx] === 1;
      });
      if (near) set(x, y, line);
    }
  }
  return px;
}

/**
 * 귀신의 종류.
 *  - tall 키 큰 사람: 먼 어둠에 그냥 서 있다. 비추면 고개를 조금씩 기울이고 가끔 움찔한다.
 *  - crawler 기어 오는 것: 빛이 없을 때만 네 발로 다가오고(바닥에 피 손자국을 남긴다) 비추면 그 자리에 멈춘다. 바로 곁까지 오면 덮친다.
 *  - double 동료를 닮은 것: 숨은 동료 하나와 똑같은 옷으로 구석에서 벽을 보고 서 있다. 오래 비추면 돌아보는데 얼굴이 없다.
 *    가까이서 누르면 '찾았어요' — 숨은 사람은 그 수보다 하나 적다.
 */
export type SeekGhostKind = 'tall' | 'crawler' | 'double';
export const SEEK_GHOST_KINDS: readonly SeekGhostKind[] = ['tall', 'crawler', 'double'];
export const SEEK_GHOST_NAMES: Readonly<Record<SeekGhostKind, string>> = { tall: '키 큰 사람', crawler: '기어 오는 것', double: '동료를 닮은 것' };
/** 동료를 닮은 것이 입은 색(숨은 동료 둘째와 같은 벌). */
const DOUBLE_PALETTE = 4;

export interface GhostContext {
  /** 찾는 중인지(귀신은 찾는 동안에만 나온다). */
  seeking: boolean;
  /** 찾기 시작한 뒤 흐른 초. */
  clock: number;
  /** (x, z) 가 지금 손전등이나 모니터 빛을 받는지. */
  lit(x: number, z: number): boolean;
  /** 손전등 원뿔 안인지(나타날 자리를 고를 때 — 바로 눈앞에서 튀어나오지 않게). */
  inBeam(x: number, z: number): boolean;
  /** 지금 비추는 쪽(나에게서). */
  aim: { x: number; z: number };
  /** 피할 자리(숨은 동료 · 배터리). */
  avoid: ReadonlyArray<{ x: number; z: number }>;
}

export class SeekGhost {
  readonly sprite: LabSprite;
  private readonly textures: Record<'tall' | 'crawler' | 'back' | 'face', DataTexture>;
  private readonly spaces: OfficeSpaces;
  kind: SeekGhostKind = 'tall';
  standing = false;
  /** 연출로 세운 것(규칙 없이 서 있기만 한다 — 형광등 깜빡임 · 영상). release 로 푼다. */
  scripted = false;
  /** 저절로 나오는지(영상을 찍을 때는 끈다 — 시험 명령으로만 나온다). */
  auto = true;
  x = 0;
  z = 0;
  /** 이번 판에 나온 횟수(많아야 둘). */
  appearances = 0;
  private nextAt = 25;
  private seenFor = 0;
  private unseenFor = 0;
  private seenOnce = false;
  private everSeen = false;
  private relocated = false;
  private life = 0;
  private glitch = 0;
  private clock = 0;
  /** 연기: 움찔(남은 초) · 다음 움찔 · 기울기 · 돌아봤는지 · 기어가는 박자 · 손자국 간격. */
  private twitch = 0;
  private nextTwitch = 0.8;
  private lean = 0.035;
  private turned = false;
  private crawlBeat = 0;
  private trail = 0;
  private trailRight = false;
  /** 마지막에 한 일(확인용). */
  last = '';
  /** 나타났을 때(곁의 모니터를 번쩍이게 할 때 쓴다). */
  onAppear: ((x: number, z: number) => void) | null = null;
  /** 기어 오는 것이 바닥에 손을 짚을 때. */
  onTrail: ((x: number, z: number, dx: number, dz: number, right: boolean) => void) | null = null;
  /** 기어 오는 것이 바로 곁에 닿았을 때(덮침). */
  onJump: (() => void) | null = null;

  constructor(private readonly api: LabApi, private readonly sound: SeekSound) {
    this.spaces = officeSpaces(api.grid);
    const palette = OFFICE_DEFAULT_PALETTES[DOUBLE_PALETTE % OFFICE_DEFAULT_PALETTES.length];
    const frames = buildOfficeFrames(officeArtFromPalette(palette));
    this.textures = {
      tall: officePixelTexture(ghostPixels()),
      crawler: officePixelTexture(crawlerPixels()),
      back: officePixelTexture(frames.U0),
      face: officePixelTexture(hollowFace(frames.D0, officeHexToRgb(palette.skin), officeHexToRgb(palette.blush))),
    };
    this.sprite = api.sprite(this.textures.tall, GHOST_W, GHOST_H, { castShadow: false });
    this.sprite.mesh.userData.labNoCast = true;
    this.sprite.mesh.visible = false;
    this.sprite.setRoll(0.035);
    api.fx.add(this.sprite.mesh);
  }

  private size(): readonly [number, number] {
    return this.kind === 'crawler' ? CRAWL_SIZE : this.kind === 'double' ? [1, 1.5] : [GHOST_W, GHOST_H];
  }

  private setKind(kind: SeekGhostKind): void {
    this.kind = kind;
    this.turned = false;
    this.sprite.setMap(kind === 'crawler' ? this.textures.crawler : kind === 'double' ? this.textures.back : this.textures.tall);
    const [w, h] = this.size();
    this.sprite.setSize(w, h);
    this.lean = kind === 'tall' ? 0.035 : 0;
    this.sprite.setRoll(this.lean);
  }

  reset(): void {
    this.release();
    this.appearances = 0;
    this.nextAt = 18 + Math.random() * 27;
  }

  private hide(): void {
    this.standing = false;
    this.sprite.mesh.visible = false;
    const [w, h] = this.size();
    this.sprite.setSize(w, h);
    this.glitch = 0;
  }

  /** 연출: 그 자리에 세운다(규칙 없이 — 사라지거나 옮기지 않는다). */
  stage(kind: SeekGhostKind, x: number, z: number): void {
    if (this.kind !== kind || !this.sprite.mesh.visible) this.setKind(kind);
    this.x = x; this.z = z;
    this.sprite.mesh.position.set(x, 0, z);
    this.sprite.mesh.visible = true;
    this.standing = true;
    this.scripted = true;
    this.glitch = 0;
  }

  /** 연출을 푼다(숨긴다). */
  release(): void {
    this.scripted = false;
    this.hide();
  }

  /** 동료를 닮은 것을 돌아보게 한다(연출). */
  turn(): void {
    if (this.kind !== 'double') return;
    this.turned = true;
    this.sprite.setMap(this.textures.face);
  }

  private pickKind(): SeekGhostKind {
    // 한 판의 처음은 늘 키 큰 사람. 그다음은 섞는다.
    if (this.appearances === 0) return 'tall';
    const r = Math.random();
    return r < 0.4 ? 'tall' : r < 0.72 ? 'crawler' : 'double';
  }

  /** 먼 어둠 속 한 칸을 고른다. 벽 곁 · 복도 끝, 지금 비추는 쪽(원뿔 밖 — 빛을 조금만 돌리면 스치는 곳)을 더 자주. */
  place(ctx: GhostContext, minDistance = 7, kind: SeekGhostKind = this.kind): boolean {
    const grid = this.api.grid, me = this.api.me.walker;
    const mySpace = officeSpaceAt(grid, this.spaces, me.x, me.z);
    const open = (cx: number, cz: number) => cx >= grid.x0 && cz >= grid.z0 && cx < grid.x0 + grid.w && cz < grid.z0 + grid.d && !!grid.walkable[(cz - grid.z0) * grid.w + (cx - grid.x0)];
    const aimLen = Math.hypot(ctx.aim.x, ctx.aim.z) || 1;
    const spots: Array<{ x: number; z: number; weight: number }> = [];
    for (let cz = grid.z0; cz < grid.z0 + grid.d; cz++) for (let cx = grid.x0; cx < grid.x0 + grid.w; cx++) {
      if (!open(cx, cz)) continue;
      const x = cx + 0.5, z = cz + 0.5, d = Math.hypot(x - me.x, z - me.z);
      if (d < minDistance || d > 14) continue;
      if (officeSpaceAt(grid, this.spaces, x, z) !== mySpace) continue;
      if (ctx.avoid.some((a) => Math.hypot(a.x - x, a.z - z) < 2.2)) continue;
      if (ctx.inBeam(x, z) || ctx.lit(x, z)) continue;
      let walls = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!open(cx + dx, cz + dz)) walls++;
      let weight = 1 + walls * 2 + (walls >= 2 ? 3 : 0);
      // 동료를 닮은 것은 구석(벽 둘)을 아주 좋아한다.
      if (kind === 'double') weight *= walls >= 2 ? 4 : walls ? 1 : 0.2;
      const cos = ((x - me.x) * ctx.aim.x + (z - me.z) * ctx.aim.z) / (d * aimLen);
      if (cos > 0.45) weight *= 3;
      if (d > 9) weight *= 1.5;
      spots.push({ x, z, weight });
    }
    if (!spots.length) return minDistance > 5.5 ? this.place(ctx, 5.5, kind) : false;
    const total = spots.reduce((sum, spot) => sum + spot.weight, 0);
    let r = Math.random() * total, pick = 0;
    while (pick < spots.length - 1 && (r -= spots[pick].weight) > 0) pick++;
    const spot = spots[pick];
    this.setKind(kind);
    this.x = spot.x; this.z = spot.z;
    this.sprite.mesh.position.set(this.x, 0, this.z);
    this.sprite.mesh.visible = true;
    this.standing = true;
    this.scripted = false;
    this.seenFor = 0; this.unseenFor = 0; this.seenOnce = false; this.glitch = 0;
    this.life = kind === 'crawler' ? 28 + Math.random() * 10 : 30 + Math.random() * 15;
    return true;
  }

  /** 지금 바로 나오게(시험용). kind 를 주지 않으면 섞어 고른다. */
  force(ctx: GhostContext, kind?: SeekGhostKind): boolean {
    this.release();
    this.relocated = false; this.everSeen = false;
    const ok = this.place(ctx, 7, kind ?? this.pickKind());
    if (ok) { this.appearances += 1; this.onAppear?.(this.x, this.z); this.last = 'appear'; }
    this.nextAt = ctx.clock + 40 + Math.random() * 30;
    return ok;
  }

  /** (x, z) 를 눌렀을 때 동료를 닮은 것이 거기 서 있으면 사라지고 true(숨바꼭질이 '찾았어요'를 띄운다). */
  catchAt(x: number, z: number): boolean {
    if (!this.standing || this.kind !== 'double' || Math.hypot(this.x - x, this.z - z) > 0.9) return false;
    this.scripted = false;
    this.vanish(true);
    return true;
  }

  /** 서 있는 모습의 연기: 움찔 · 기울기(비추면 키 큰 사람이 고개를 기울인다). */
  private act(dt: number, lit: boolean): void {
    if (!this.sprite.mesh.visible || this.glitch > 0) return;
    const [w, h] = this.size();
    if (this.api.reduce) { this.sprite.setRoll(this.kind === 'tall' ? 0.035 : 0); return; }
    this.nextTwitch -= dt * (lit ? 1.6 : 1);
    if (this.nextTwitch <= 0) { this.twitch = 0.07 + Math.random() * 0.05; this.nextTwitch = 0.5 + Math.random() * 1.2; }
    const target = this.kind === 'tall' ? (lit ? 0.2 : 0.035) : 0;
    this.lean += (target - this.lean) * Math.min(1, dt * (lit ? 0.9 : 3));
    if (this.twitch > 0) {
      this.twitch -= dt;
      this.sprite.setRoll(this.lean + (Math.random() - 0.5) * 0.28);
      this.sprite.setSize(w * (0.94 + Math.random() * 0.06), h * (1 + Math.random() * 0.05));
    } else {
      this.sprite.setRoll(this.lean);
      this.sprite.setSize(w, h);
    }
  }

  update(dt: number, ctx: GhostContext): void {
    this.clock = ctx.clock;
    if (this.glitch > 0) {
      this.glitch -= dt;
      if (this.glitch <= 0) this.hide();
      return;
    }
    if (this.scripted) { this.act(dt, true); return; }
    // 형광등이 켜져 있으면 나오지 않는다(켜는 순간 서 있던 것도 없다).
    if (this.api.world.lightsOn) { if (this.standing) this.hide(); return; }
    if (!this.standing) {
      if (ctx.seeking && this.auto && this.appearances < 2 && ctx.clock >= this.nextAt) {
        this.relocated = false; this.everSeen = false;
        if (this.place(ctx, 7, this.pickKind())) { this.appearances += 1; this.onAppear?.(this.x, this.z); this.last = 'appear'; }
        this.nextAt = ctx.clock + 40 + Math.random() * 30;
      }
      return;
    }
    const me = this.api.me.walker, d = Math.hypot(this.x - me.x, this.z - me.z), lit = ctx.lit(this.x, this.z);
    this.life -= dt;
    this.act(dt, lit);
    if (this.kind === 'crawler') { this.crawl(dt, ctx, d, lit); return; }
    if (lit) {
      this.seenFor += dt; this.unseenFor = 0;
      if (this.seenFor > 0.25 && !this.seenOnce) {
        this.seenOnce = true;
        if (!this.everSeen) this.sound.hum();
        this.everSeen = true;
      }
      if (this.kind === 'double') {
        // 오래 비추면 돌아본다 — 얼굴이 없다. 그리고 곧 사라진다.
        if (this.seenFor > 1.3 && !this.turned) { this.turn(); this.sound.hum(); }
        if ((this.turned && this.seenFor > 2.6) || d < 2.2) { this.vanish(true); return; }
        return;
      }
      // 비추고 있어도 너무 가까우면 사라진다(움직임 줄이기면 그냥 사라진다).
      if (d < 3.5) { this.vanish(true); return; }
    } else {
      this.unseenFor += dt;
      if (!ctx.seeking) { this.hide(); return; }
      if (d < (this.kind === 'double' ? 2.5 : 5)) { this.vanish(false); return; }
      if (this.seenOnce && this.unseenFor > 0.7) {
        // 빛이 떠났다: 반쯤은 다른 먼 곳으로, 아니면 사라진다(한 번 나올 때 옮기는 것은 한 번뿐).
        if (!this.relocated && Math.random() < 0.5) {
          this.relocated = true;
          if (this.place(ctx, 7, this.kind)) this.last = 'moved';
          else this.vanish(false);
        } else this.vanish(false);
        return;
      }
      if (this.life <= 0) this.vanish(false);
    }
  }

  /** 기어 오는 것: 빛이 없을 때만 끊어 끊어 다가오고, 비추면 멈춰 움찔거린다. 바로 곁에 닿으면 덮친다. */
  private crawl(dt: number, ctx: GhostContext, d: number, lit: boolean): void {
    if (lit) {
      this.seenFor += dt; this.unseenFor = 0;
      if (this.seenFor > 0.25 && !this.seenOnce) { this.seenOnce = true; if (!this.everSeen) this.sound.hum(); this.everSeen = true; }
      return;
    }
    this.unseenFor += dt;
    if (!ctx.seeking) { this.hide(); return; }
    if (this.life <= 0) { this.vanish(false); return; }
    if (d < 1.15) {
      this.last = 'jump';
      this.onJump?.();
      this.vanish(false);
      return;
    }
    this.crawlBeat += dt;
    // 0.3초 기고 0.2초 멈춘다(끊어 끊어).
    if (this.crawlBeat % 0.5 > 0.3) return;
    const me = this.api.me.walker, dx = me.x - this.x, dz = me.z - this.z, len = Math.hypot(dx, dz) || 1;
    const step = Math.min(2.1 * dt, d - 1.05);
    if (step <= 0) return;
    let nx = this.x + dx / len * step, nz = this.z + dz / len * step;
    if (!this.api.walkable(nx, nz)) {
      // 막히면 한 축으로 미끄러진다.
      if (this.api.walkable(nx, this.z)) nz = this.z;
      else if (this.api.walkable(this.x, nz)) nx = this.x;
      else return;
    }
    this.x = nx; this.z = nz;
    this.sprite.mesh.position.set(this.x, 0, this.z);
    this.trail += step;
    if (this.trail > 0.5) {
      this.trail = 0;
      this.trailRight = !this.trailRight;
      const side = this.trailRight ? 0.32 : -0.32;
      this.onTrail?.(this.x - dz / len * side, this.z + dx / len * side, dx, dz, this.trailRight);
    }
  }

  private vanish(lit: boolean): void {
    const seen = this.everSeen;
    this.last = this.last === 'jump' ? 'jump' : lit ? 'vanish-lit' : 'vanish';
    // 사라진 뒤 바로 다시 나오지 않는다.
    this.nextAt = Math.max(this.nextAt, this.clock + 35 + Math.random() * 25);
    if (lit && !this.api.reduce) {
      // 한 순간 길게 늘어났다가 없어진다(기어 오는 것은 납작하게).
      const [w, h] = this.size();
      if (this.kind === 'crawler') this.sprite.setSize(w * 1.6, h * 0.4); else this.sprite.setSize(w * 0.7, h * 1.5);
      this.glitch = 0.07;
      this.standing = false;
    } else this.hide();
    if (seen && Math.random() < 0.6) {
      this.api.me.say(['…방금 저기 누가 있었는데?', '…?', '잘못 봤나…', '저기… 누구세요?'][Math.floor(Math.random() * 4)], 2.2);
    }
  }

  dispose(): void {
    this.api.fx.remove(this.sprite.mesh);
    this.sprite.dispose();
    for (const texture of Object.values(this.textures)) texture.dispose();
  }
}
