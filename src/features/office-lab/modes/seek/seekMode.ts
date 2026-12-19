/**
 * 불 끄고 숨바꼭질 — 동료들이 사무실 물건(화분 · 쓰레기통 · 의자 …)으로 변해 숨는다. 불이 다 꺼진 밤, 손전등 하나로 찾는다.
 *
 * 들키는 단서는 그림자다: 손전등을 비추면 진짜 물건은 물건 모양 그림자를, 물건으로 변한 동료는 **사람 모양 그림자**(그 동료의
 * 캐릭터 그림)를 드리운다. 변장한 물건 자체는 그림자를 드리우지 않고, 보이지 않는 사람 판이 그림자만 드리운다(labLit 의 shadowOnly).
 * 숨은 사람은 가끔 몸을 들썩여 그림자가 살짝 흔들리고, 빛을 오래 받으면 더 들썩인다.
 *
 * 손전등 배터리가 제한이다: 좁고 센 빛일수록 빨리 닳고, 20% 아래면 깜빡인다. 바닥의 여분 배터리를 주우면 찬다.
 * 수상한 물건을 가까이(2.5칸 안)서 누르면 찾기 — 틀리면 배터리가 조금 준다. 시간 안에 모두 찾으면 이긴다.
 *
 * 어둠 속의 다른 것들(seekHaunt.ts): 모니터는 가끔 '파파팍' 번쩍이고 저절로 켜지거나 꺼진다(숨은 동료가 엉뚱한 곳의 모니터를 켜 두기도
 * 한다). 누르거나 곁에서 F 로 켜고 끄고, 켜진 모니터의 빛도 사람 모양 그림자를 만든다. 그리고 멀리 어둠 속에 누군가 서 있다(셋 중 하나).
 * 가끔 무서운 일(seekScares.ts — 치지직 · 모니터 손바닥 · 유리벽 손바닥 · 피 발자국 · 형광등 깜빡임)이 벌어진다.
 */
import { AdditiveBlending, LinearSRGBColorSpace, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import type { DataTexture, PointLight, SpotLight } from 'three';
import type { OfficeProp } from '../../../../shared/officeLayout.ts';
import { OFFICE_FURNITURE } from '../../../office/domain/officeFurniture.ts';
import { OFFICE_DEFAULT_PALETTES, buildOfficeFrames, officeArtFromPalette } from '../../../office/domain/officeSprite.ts';
import type { OfficeArt } from '../../../office/domain/officeSprite.ts';
import { officePixelTexture } from '../../../office/render/officeTexture.ts';
import type { LabSprite } from '../../stage/labLit.ts';
import type { LabActor, LabApi, LabMode, LabPointer } from '../../stage/labTypes.ts';
import { LabAmbience } from '../labAmbience.ts';
import { flashlightCookie } from '../labCookies.ts';
import { clamp, lerp } from '../labUtil.ts';
import { SEEK_GHOST_KINDS, SeekGhost, SeekMonitors, SeekSound } from './seekHaunt.ts';
import type { GhostContext, SeekGhostKind, SeekMonitor } from './seekHaunt.ts';
import { SEEK_SCARES, SeekDecals, SeekScares } from './seekScares.ts';
import type { SeekScareId } from './seekScares.ts';

export type SeekPhase = 'hiding' | 'seeking' | 'won' | 'lost';

export interface SeekHudState {
  phase: SeekPhase;
  battery: number;
  timeLeft: number;
  found: number;
  total: number;
  beam: number;
  count: number;
  /** 숨는 중 남은 초. */
  countdown: number;
  /** 끝났을 때 한 줄. */
  result: string;
  wrong: number;
  /** 작은 소리(모니터 지직 · 귀신). */
  sound: boolean;
  /** 무서운 일이 저절로 벌어지는지(끄면 시험 단추로만). */
  scares: boolean;
}

const HIDER_NAMES = ['김도트', '이픽셀', '박타일', '최스프라이트', '정셰이더', '한레이어'];
const DISGUISE_KINDS = ['plant', 'tree', 'bin', 'chair', 'stool', 'water', 'armchair', 'drawer', 'printer', 'coffee', 'meetingchair', 'ashtray', 'siren', 'showcase', 'fridge'];
const ROUND_SECONDS = 150;
const HIDE_SECONDS = 3;
const REACH = 2.5;

interface Hider {
  name: string;
  art: OfficeArt;
  prop: OfficeProp;
  x: number;
  z: number;
  shadow: LabSprite;
  texture: DataTexture;
  found: boolean;
  /** 빛을 받은 시간(초) — 오래 받으면 들썩인다. */
  heat: number;
  fidget: number;
  nextFidget: number;
  actor: LabActor | null;
}

interface Battery { x: number; z: number; mesh: Mesh; light: PointLight | null; taken: boolean }

export function createSeekMode(): LabMode {
  let api: LabApi;
  let ambience: LabAmbience;
  let flash: SpotLight | null = null;
  /** 손전등을 든 나를 은은하게 비추는 빛(바닥에 튄 빛) — 어둠 속에서 내 캐릭터가 통째로 보이게. */
  let spill: PointLight | null = null;
  let cookie: DataTexture;
  const glintGeometry = new PlaneGeometry(0.22, 0.22);
  const glintMaterial = new MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false });
  glintMaterial.color.setHex(0xffe27a, LinearSRGBColorSpace);
  let hiders: Hider[] = [];
  let batteries: Battery[] = [];
  let aim = { x: 0, z: 0 };
  let dark = 0;
  let sinceWarn = 0;
  const sound = new SeekSound();
  let monitors: SeekMonitors;
  let ghost: SeekGhost;
  let decals: SeekDecals;
  let scares: SeekScares;
  let nextScare = 16;
  /** 이번 판에 벌어진 무서운 일(같은 것을 거듭하지 않게). */
  let scareLog: SeekScareId[] = [];
  /** 찾기 시작한 뒤 흐른 초 · 다음 '파파팍' · 다음 '누가 모니터를 켬' · 귀신 곁 모니터를 번쩍일 때. */
  let seekClock = 0;
  let nextFlicker = 8;
  let nextDecoy = 26;
  let ghostFlicker: { at: number; monitor: SeekMonitor } | null = null;
  let decoyNoticed = false;
  const state: SeekHudState = { phase: 'hiding', battery: 100, timeLeft: ROUND_SECONDS, found: 0, total: 4, beam: 0.35, count: 4, countdown: HIDE_SECONDS, result: '', wrong: 0, sound: true, scares: true };

  const publish = () => api.hud.set({ ...state });

  function clearRound() {
    for (const hider of hiders) {
      api.fx.remove(hider.shadow.mesh);
      hider.shadow.dispose();
      hider.texture.dispose();
      if (hider.actor) api.despawn(hider.actor);
    }
    hiders = [];
    for (const battery of batteries) { api.fx.remove(battery.mesh); api.lights.release(battery.light); }
    batteries = [];
    api.setExtraProps([]);
  }

  /** 숨을 자리: 걸을 수 있는 칸, 나와 4칸 넘게 떨어진 곳. 벽이나 가구 곁이면 더 자주 고른다. */
  function pickSpots(count: number): Array<{ cx: number; cz: number }> {
    const grid = api.grid, me = api.me.walker;
    const open = (cx: number, cz: number) => cx >= grid.x0 && cz >= grid.z0 && cx < grid.x0 + grid.w && cz < grid.z0 + grid.d && !!grid.walkable[(cz - grid.z0) * grid.w + (cx - grid.x0)];
    const spots: Array<{ cx: number; cz: number; weight: number }> = [];
    for (let cz = grid.z0; cz < grid.z0 + grid.d; cz++) for (let cx = grid.x0; cx < grid.x0 + grid.w; cx++) {
      if (!open(cx, cz)) continue;
      if (Math.hypot(cx + 0.5 - me.x, cz + 0.5 - me.z) < 4) continue;
      let walls = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!open(cx + dx, cz + dz)) walls++;
      if (walls >= 3) continue;
      spots.push({ cx, cz, weight: walls ? 3 : 1 });
    }
    const chosen: Array<{ cx: number; cz: number }> = [];
    for (let i = 0; i < count && spots.length; i++) {
      const total = spots.reduce((sum, spot) => sum + spot.weight, 0);
      let r = Math.random() * total, pick = 0;
      while (pick < spots.length - 1 && (r -= spots[pick].weight) > 0) pick++;
      const spot = spots[pick];
      chosen.push({ cx: spot.cx, cz: spot.cz });
      // 서로 붙어 숨지 않는다.
      for (let j = spots.length - 1; j >= 0; j--) if (Math.abs(spots[j].cx - spot.cx) <= 1 && Math.abs(spots[j].cz - spot.cz) <= 1) spots.splice(j, 1);
    }
    return chosen;
  }

  function disguiseOf(): Pick<OfficeProp, 'kind' | 'tint'> {
    // 사무실에 실제로 있는 한 칸짜리 물건으로 변장한다(같은 색으로) — 없으면 화분 · 쓰레기통 · 의자.
    const present = api.layout.props.filter((prop) => DISGUISE_KINDS.includes(prop.kind) && OFFICE_FURNITURE[prop.kind]?.w === 1 && OFFICE_FURNITURE[prop.kind]?.d === 1);
    if (present.length) {
      const sample = present[Math.floor(Math.random() * present.length)];
      return sample.tint ? { kind: sample.kind, tint: sample.tint } : { kind: sample.kind };
    }
    return { kind: ['plant', 'bin', 'chair'][Math.floor(Math.random() * 3)] };
  }

  function startRound() {
    clearRound();
    state.phase = 'hiding'; state.battery = 100; state.timeLeft = ROUND_SECONDS; state.found = 0; state.countdown = HIDE_SECONDS; state.result = ''; state.wrong = 0;
    state.total = state.count;
    dark = 0;
    const spots = pickSpots(state.count);
    state.total = spots.length;
    const props: OfficeProp[] = [];
    hiders = spots.map((spot, i) => {
      const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTES[(i * 3 + 1) % OFFICE_DEFAULT_PALETTES.length]);
      const frames = buildOfficeFrames(art);
      const texture = officePixelTexture(frames.D0);
      const shadow = api.sprite(texture, 1, 1.5, { shadowOnly: true });
      shadow.mesh.position.set(spot.cx + 0.5, 0, spot.cz + 0.5);
      api.fx.add(shadow.mesh);
      const prop: OfficeProp = { id: `lab-hide-${i}`, x: spot.cx, z: spot.cz, rot: (Math.floor(Math.random() * 4) as 0 | 1 | 2 | 3), ...disguiseOf() };
      props.push(prop);
      return { name: HIDER_NAMES[i % HIDER_NAMES.length], art, prop, x: spot.cx + 0.5, z: spot.cz + 0.5, shadow, texture, found: false, heat: 0, fidget: 0, nextFidget: 3 + Math.random() * 6, actor: null };
    });
    api.setExtraProps(props);
    muteDisguises();
    // 여분 배터리 둘.
    for (const spot of pickSpots(2)) {
      const mesh = new Mesh(glintGeometry, glintMaterial);
      mesh.userData.labSkip = true;
      mesh.position.set(spot.cx + 0.5, 0.15, spot.cz + 0.5);
      api.fx.add(mesh);
      const light = api.lights.point({ color: 0xffd35a, intensity: 0.5, distance: 1.6, decay: 1.6 });
      light?.position.set(spot.cx + 0.5, 0.35, spot.cz + 0.5);
      batteries.push({ x: spot.cx + 0.5, z: spot.cz + 0.5, mesh, light, taken: false });
    }
    monitors.reset();
    ghost.reset();
    scares.reset();
    scareLog = []; nextScare = 14 + Math.random() * 10;
    seekClock = 0; nextFlicker = 6 + Math.random() * 6; nextDecoy = 22 + Math.random() * 12; ghostFlicker = null; decoyNoticed = false;
    api.notice('불을 끕니다… 동료들이 숨는 동안 잠깐 기다려요.');
    publish();
  }

  /** 손전등 원뿔 안인지(range 칸까지). */
  function inBeam(x: number, z: number, range = 12): boolean {
    if (!flash || state.phase === 'hiding' || state.battery <= 0 || flash.intensity <= 0.5) return false;
    const fx = x - flash.position.x, fz = z - flash.position.z;
    const tx = flash.target.position.x - flash.position.x, tz = flash.target.position.z - flash.position.z;
    const d = Math.hypot(fx, fz);
    if (d > range) return false;
    const cos = (fx * tx + fz * tz) / ((d || 1) * (Math.hypot(tx, tz) || 1));
    return cos > Math.cos(flash.angle * 0.95);
  }

  function ghostContext(): GhostContext {
    const me = api.me.walker;
    return {
      seeking: state.phase === 'seeking',
      clock: seekClock,
      lit: (x, z) => inBeam(x, z, 14) || monitors.litAt(x, z),
      inBeam: (x, z) => inBeam(x, z, 16),
      aim: { x: aim.x - me.x, z: aim.z - me.z },
      avoid: [...hiders.filter((h) => !h.found), ...batteries.filter((b) => !b.taken)],
    };
  }

  /** 가끔 한 대가 파파팍 — 나와 2~10칸 사이의 것을 더 자주. */
  function randomFlicker(): void {
    const me = api.me.walker;
    const pool = monitors.list.map((m) => {
      const d = Math.hypot(m.x - me.x, m.z - me.z);
      return { m, weight: m.mode !== 'idle' ? 0 : d >= 2 && d <= 10 ? 3 : 1 };
    }).filter((one) => one.weight > 0);
    const total = pool.reduce((sum, one) => sum + one.weight, 0);
    if (!total) return;
    let r = Math.random() * total;
    for (const one of pool) { if ((r -= one.weight) <= 0) { monitors.strobe(one.m); return; } }
  }

  /** 숨은 동료가 엉뚱한 곳의 꺼진 모니터를 켜 둔다(아무도 없는 쪽으로 눈을 돌리게). */
  function decoy(): void {
    const me = api.me.walker, hidden = hiders.filter((h) => !h.found);
    const pool = monitors.list.filter((m) => !m.on && m.mode === 'idle'
      && hidden.every((h) => Math.hypot(h.x - m.x, h.z - m.z) >= 5)
      && Math.hypot(m.x - me.x, m.z - me.z) > 3);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (!pick) return;
    monitors.toggle(pick);
    if (!decoyNoticed) { decoyNoticed = true; api.notice('어딘가에서 모니터가 켜졌어요… 누가 켰을까요?'); }
  }

  /** 무서운 일 하나(이번 판에 아직 안 한 것부터). 처음은 늘 치지직 — 점점 세진다. */
  function randomScare(): void {
    const order: SeekScareId[] = scareLog.length === 0 ? ['static'] : SEEK_SCARES.filter((id) => !scareLog.includes(id));
    const pool = order.length ? order : [...SEEK_SCARES];
    for (let tries = 0; tries < pool.length; tries++) {
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (scares.run(pick)) { scareLog.push(pick); return; }
    }
  }

  /** 변장한 물건은 그림자를 드리우지 않는다(그림자는 보이지 않는 사람 판이 대신 드리운다). */
  function muteDisguises() {
    for (const hider of hiders) {
      if (hider.found) continue;
      api.propGroup(hider.prop.id)?.traverse((object) => { object.userData.labNoCast = true; });
    }
  }

  function reveal(hider: Hider, caught: boolean) {
    hider.found = true;
    api.fx.remove(hider.shadow.mesh);
    const actor = api.spawn(hider.name, { x: hider.x, z: hider.z }, hider.art);
    hider.actor = actor;
    actor.say(caught ? ['들켰다!', '헉 어떻게 알았어', '그림자가 문제였나…', '쉿… 아 늦었다'][Math.floor(Math.random() * 4)] : '여기 있었지롱', 3);
    api.setExtraProps(hiders.filter((one) => !one.found).map((one) => one.prop));
    muteDisguises();
  }

  function tryCatch(floor: { x: number; z: number }): void {
    const me = api.me.walker;
    if (Math.hypot(floor.x - me.x, floor.z - me.z) > REACH) { api.notice('너무 멀어요 — 가까이 가서 눌러 보세요.'); return; }
    // 동료를 닮은 것을 잡으면: 찾았다고 뜨지만 수는 그대로다(숨은 사람보다 하나 많다).
    if (ghost.catchAt(floor.x, floor.z)) {
      api.notice(`??? 님을 찾았어요! (${state.found + 1}/${state.total})`);
      sound.staticBurst(0.5, 0.8);
      api.me.say('…방금 누구였지?', 2.4);
      publish();
      return;
    }
    const hit = hiders.find((hider) => !hider.found && Math.hypot(hider.x - floor.x, hider.z - floor.z) < 0.85);
    if (hit) {
      reveal(hit, true);
      state.found += 1;
      api.notice(`${hit.name} 님을 찾았어요! (${state.found}/${state.total})`);
      if (state.found >= state.total) finish(true);
    } else {
      state.wrong += 1;
      state.battery = Math.max(0, state.battery - 6);
      api.me.say(['아무도 없네…', '그냥 물건이었다', '헛짚었다'][state.wrong % 3], 1.6);
      api.notice('아무도 없어요. 배터리가 조금 줄었어요.');
    }
    publish();
  }

  function finish(won: boolean) {
    state.phase = won ? 'won' : 'lost';
    const used = Math.round(ROUND_SECONDS - state.timeLeft);
    if (won) state.result = `다 찾았어요! ${used}초 걸렸고, 배터리가 ${Math.round(state.battery)}% 남았어요.`;
    else {
      state.result = `${state.found}/${state.total} 명을 찾았어요. 남은 동료들이 나왔어요.`;
      for (const hider of hiders) if (!hider.found) reveal(hider, false);
    }
    api.notice(state.result);
    publish();
  }

  function setFlash(on: boolean) {
    if (on && !flash) flash = api.lights.spot({ shadow: true, color: 0xfff0cc, intensity: 0, distance: 16, decay: 1.25, penumbra: 0.3, map: cookie });
    if (!on && flash) { api.lights.release(flash); flash = null; }
  }

  return {
    id: 'seek',
    enter(next) {
      api = next;
      cookie = flashlightCookie();
      // 불 끄고 하는 놀이: 형광등을 끄고(위쪽 줄에서 다시 켤 수는 있다 — 그러면 쉬워질 뿐) 시각은 밤에 묶는다.
      api.setLights(false);
      // 모니터 불빛은 이 놀이가 직접 다룬다(켜고 끄고 번쩍이므로) — 공통 빛의 모니터 불빛은 쓰지 않는다.
      ambience = new LabAmbience(api, { glows: 0 });
      ambience.setHour(21);
      api.lockHour('숨바꼭질은 늘 밤이에요');
      ambience.sunScale = 0.25;
      sound.on = state.sound;
      monitors = new SeekMonitors(api, sound);
      ghost = new SeekGhost(api, sound);
      decals = new SeekDecals(api);
      scares = new SeekScares({ api, sound, monitors, ghost, decals, aim: () => aim });
      ghost.onTrail = (x, z, dx, dz, right) => decals.floorHand(x, z, dx, dz, right, Math.floor(Math.random() * 9999));
      ghost.onJump = () => scares.jump();
      if (import.meta.env.DEV) (window as unknown as { __seekHaunt?: unknown }).__seekHaunt = { monitors, ghost, state, scares, decals, aim: () => aim, setAim: (x: number, z: number) => { aim = { x, z }; }, hiders: () => hiders.filter((h) => !h.found).map((h) => ({ name: h.name, x: h.x, z: h.z })) };
      ghost.onAppear = (gx, gz) => {
        // 나타나고 몇 초 뒤, 곁의 모니터가 번쩍여 잠깐 비춘다.
        const near = monitors.nearest(gx, gz, 3.6);
        ghostFlicker = near ? { at: seekClock + 2.5 + Math.random() * 2.5, monitor: near } : null;
      };
      const me = api.me.walker;
      aim = { x: me.x, z: me.z - 3 };
      setFlash(true);
      // 카메라 쪽에서 나를 비추던 튄 빛은 두지 않는다(한솔 2026-12-19 — 내 둘레만 밝아진다).
      startRound();
    },
    update(dt) {
      ambience.update(dt, api.time);
      // 불이 서서히 꺼진다(위쪽 줄에서 형광등을 다시 켜면 공통 빛을 그대로 둔다).
      dark = api.world.lightsOn ? 0 : Math.min(1, dark + dt / 1.5);
      if (!api.world.lightsOn) {
        api.lights.setAmbient(0x3a4a8a, lerp(0.16, 0.022, dark));
        api.lights.setSky(0x3a4a8a, 0x1a1612, lerp(0.05, 0.008, dark));
        api.post.lift = [0.006, 0.008, 0.02];
        // 어두운 방의 빛무리와 화면 가장자리 어둡게. 형광등을 켜면 공통 빛(원래 사무실처럼 둘 다 없음)을 그대로 둔다.
        api.post.bloom = 1;
        api.post.threshold = 0.5;
        api.post.vignette = 1.7;
        // 형광등 깜빡임(무서운 일): 누런빛이 한순간 방을 채운다.
        if (scares.room > 0) {
          api.lights.setAmbient(scares.roomColor, 0.72 * scares.room);
          api.lights.setSky(scares.roomColor, 0x2a2414, 0.25 * scares.room);
          api.post.vignette = 1.1;
        }
      }
      const me = api.me.walker, pointer = api.pointer;

      if (state.phase === 'hiding') {
        state.countdown = Math.max(0, state.countdown - dt);
        if (state.countdown === 0) { state.phase = 'seeking'; api.notice('찾기 시작! 그림자를 잘 보세요 — 사람 모양 그림자가 있는 물건이 수상해요.'); }
        publish();
      } else if (state.phase === 'seeking') {
        state.timeLeft = Math.max(0, state.timeLeft - dt);
        seekClock += dt;
        if (seekClock >= nextFlicker) { nextFlicker = seekClock + 7 + Math.random() * 8; randomFlicker(); }
        if (seekClock >= nextDecoy) { nextDecoy = seekClock + 22 + Math.random() * 14; decoy(); }
        if (state.scares && seekClock >= nextScare && !scares.busy && !ghost.standing && !api.world.lightsOn) {
          nextScare = seekClock + 16 + Math.random() * 14;
          randomScare();
        }
        if (ghostFlicker && seekClock >= ghostFlicker.at) {
          if (ghost.standing && ghostFlicker.monitor.mode === 'idle') monitors.strobe(ghostFlicker.monitor, 0.8 + Math.random() * 0.4, ghostFlicker.monitor.on);
          ghostFlicker = null;
        }
        const drain = (0.55 + 0.75 * (1 - state.beam)) * dt;
        state.battery = Math.max(0, state.battery - (flash ? drain : 0));
        if (state.battery <= 0 || state.timeLeft <= 0) finish(false);
        sinceWarn += dt;
        if (state.battery < 20 && state.battery > 0 && sinceWarn > 8) { sinceWarn = 0; api.notice('배터리가 얼마 안 남았어요! 반짝이는 여분 배터리를 찾아 보세요.'); }
        publish();
      }

      // 여분 배터리 줍기.
      for (const battery of batteries) {
        if (battery.taken) continue;
        battery.mesh.position.y = 0.15 + Math.sin(api.time * 3 + battery.x) * 0.04;
        battery.mesh.quaternion.copy(api.camera.quaternion);
        if (Math.hypot(battery.x - me.x, battery.z - me.z) < 0.6 && state.phase === 'seeking') {
          battery.taken = true;
          api.fx.remove(battery.mesh);
          api.lights.release(battery.light); battery.light = null;
          state.battery = Math.min(100, state.battery + 35);
          api.me.say('배터리 득템!', 1.5);
          publish();
        }
      }

      // 숨은 사람에게 부딪히지 않는다(변장한 물건은 칸 지도에 없어서 따로 밀어낸다).
      for (const hider of hiders) {
        if (hider.found) continue;
        const dx = me.x - hider.x, dz = me.z - hider.z, d = Math.hypot(dx, dz);
        if (d < 0.6 && d > 1e-4) { me.x = hider.x + dx / d * 0.6; me.z = hider.z + dz / d * 0.6; }
      }

      // 손전등.
      if (pointer.inside && pointer.floor) aim = { x: pointer.floor.x, z: pointer.floor.z };
      const lit = state.phase !== 'hiding' && state.battery > 0;
      // 형광등을 켜면(쉬운 판) 손전등 · 배터리 빛이 빠진다 — 불이 켜진 사무실은 어디나 고르게 밝다(내 둘레만 밝아지지 않게).
      const room = api.world.lightsOn ? Math.min(1, api.world.lightLevel) : 0;
      for (const battery of batteries) if (battery.light) battery.light.intensity = 0.5 * (1 - room);
      if (flash) {
        const dx = aim.x - me.x, dz = aim.z - me.z, len = Math.hypot(dx, dz) || 1;
        flash.position.set(me.x + dx / len * 0.45, 1.2, me.z + dz / len * 0.45);
        flash.target.position.set(aim.x, 0.3, aim.z);
        flash.angle = lerp(0.2, 0.7, state.beam);
        const weak = state.battery < 20 ? (Math.random() < 0.08 ? 0.15 : 0.75 + 0.25 * Math.sin(api.time * 23)) : 1;
        flash.intensity = lit && !scares.blackout ? lerp(42, 15, state.beam) * weak * (0.6 + 0.4 * Math.min(1, state.battery / 30)) * (1 - room) : 0;
        // 튄 빛: 카메라 쪽에서 나를 비춘다(돌린 화면에서도).
        if (spill) {
          const cx = api.camera.position.x - me.x, cz = api.camera.position.z - me.z, cl = Math.hypot(cx, cz) || 1;
          spill.position.set(me.x + cx / cl * 0.45, 0.95, me.z + cz / cl * 0.45);
          spill.intensity = (lit ? 0.16 * weak : 0.07) * (api.world.lightsOn ? 0 : 1);
        }
      }

      monitors.update(dt, hiders.filter((h) => !h.found));
      ghost.update(dt, ghostContext());
      scares.update(dt);

      // 숨은 사람의 숨소리(그림자가 살짝 들썩인다). 빛을 오래 받으면 더 크게.
      for (const hider of hiders) {
        if (hider.found) continue;
        let inBeam = false;
        if (flash && lit) {
          const fx = hider.x - flash.position.x, fz = hider.z - flash.position.z;
          const tx = flash.target.position.x - flash.position.x, tz = flash.target.position.z - flash.position.z;
          const cos = (fx * tx + fz * tz) / ((Math.hypot(fx, fz) || 1) * (Math.hypot(tx, tz) || 1));
          inBeam = cos > Math.cos(flash.angle) && Math.hypot(fx, fz) < 9;
        }
        hider.heat = inBeam ? hider.heat + dt : Math.max(0, hider.heat - dt * 0.5);
        hider.nextFidget -= dt * (inBeam && hider.heat > 1.2 ? 3 : 1);
        if (hider.nextFidget <= 0) { hider.fidget = 1; hider.nextFidget = 4 + Math.random() * 7; }
        hider.fidget = Math.max(0, hider.fidget - dt * 1.6);
        const sway = Math.sin(api.time * 1.7 + hider.x * 3) * 0.025 + Math.sin(api.time * 14) * 0.09 * hider.fidget;
        hider.shadow.setRoll(sway);
        hider.shadow.mesh.position.y = Math.max(0, Math.sin(api.time * 9) * 0.05 * hider.fidget);
      }
    },
    exit() {
      clearRound();
      monitors?.dispose();
      ghost?.dispose();
      decals?.dispose();
      sound.dispose();
      api.lights.release(spill); spill = null;
      setFlash(false);
      ambience?.dispose();
      cookie?.dispose();
      glintGeometry.dispose(); glintMaterial.dispose();
    },
    key(code, down) {
      if (!down) return false;
      sound.wake();
      if (code === 'KeyN' && (state.phase === 'won' || state.phase === 'lost')) { startRound(); return true; }
      if (code === 'KeyF') {
        // 곁의 모니터를 켜고 끈다.
        const me = api.me.walker, near = monitors.nearest(me.x, me.z, 1.9);
        if (near) monitors.toggle(near, true);
        else api.notice('가까이에 모니터가 없어요 — 책상 곁에서 F 를 눌러 보세요.');
        return true;
      }
      return false;
    },
    pointer(kind, pointer: LabPointer, event) {
      if (kind === 'wheel') {
        state.beam = clamp(state.beam + Math.sign((event as WheelEvent).deltaY) * 0.08, 0, 1);
        publish();
        return true;
      }
      if (kind === 'down') sound.wake();
      // 모니터 화면을 누르면 켜고 끈다(가까이서만 — 멀면 그쪽으로 걸어간다).
      if (kind === 'down' && (event as PointerEvent).button === 0) {
        const hit = monitors.pickAt(pointer.sx, pointer.sy);
        if (hit) {
          const me = api.me.walker;
          if (Math.hypot(hit.x - me.x, hit.z - me.z) <= REACH + 0.6) { monitors.toggle(hit, true); return true; }
          api.notice('모니터가 멀어요 — 가까이 가서 누르거나, 곁에서 F 를 눌러요.');
        }
      }
      if (kind === 'down' && pointer.floor) {
        const button = (event as PointerEvent).button;
        if (button === 2) { aim = { ...pointer.floor }; return true; }
        if (button === 0 && state.phase === 'seeking') {
          const me = api.me.walker;
          // 가까운 곳을 누르면 찾기, 먼 곳을 누르면 그쪽으로 걷기.
          if (Math.hypot(pointer.floor.x - me.x, pointer.floor.z - me.z) <= REACH) { tryCatch(pointer.floor); return true; }
        }
      }
      return false;
    },
    command(name, value) {
      if (name === 'restart') startRound();
      else if (name === 'count') { state.count = clamp(Math.round(Number(value)), 3, 6); startRound(); }
      else if (name === 'beam') { state.beam = clamp(Number(value), 0, 1); publish(); }
      else if (name === 'sound') { state.sound = !!value; sound.on = state.sound; if (state.sound) sound.wake(); else sound.dispose(); publish(); }
      // 시험용: 귀신을 지금 세우기 · 모니터 번쩍이기(value 가 있으면 그 번호의 모니터) · 켜고 끄기.
      else if (name === 'ghost') ghost.force(ghostContext(), SEEK_GHOST_KINDS.includes(value as SeekGhostKind) ? value as SeekGhostKind : undefined);
      else if (name === 'scare') {
        const v = (typeof value === 'object' && value ? value : { id: value }) as { id: SeekScareId; monitor?: number };
        if (SEEK_SCARES.includes(v.id)) scares.run(v.id, v.monitor);
      }
      else if (name === 'scares') { state.scares = !!value; ghost.auto = state.scares; publish(); }
      // 영상용: 귀신을 그 자리에 세우기({ kind, x, z }) · 돌아보기 · 풀기 · 자국 지우기 · 바로 찾기 시작.
      else if (name === 'stage') { const v = value as { kind?: SeekGhostKind; x: number; z: number }; ghost.stage(v.kind ?? 'tall', v.x, v.z); }
      else if (name === 'turn') ghost.turn();
      else if (name === 'release') ghost.release();
      else if (name === 'clean') decals.clear();
      else if (name === 'seek') { state.phase = 'seeking'; state.countdown = 0; publish(); }
      else if (name === 'catch') { const at = value as { x: number; z: number }; if (state.phase === 'seeking' && at) tryCatch(at); }
      else if (name === 'flicker') { const m = typeof value === 'number' ? monitors.list[value] : monitors.nearest(api.me.walker.x, api.me.walker.z, 99); if (m) monitors.strobe(m, 1); }
      else if (name === 'monitor') { const m = monitors.list[Number(value)]; if (m) monitors.toggle(m, true); }
    },
  };
}
