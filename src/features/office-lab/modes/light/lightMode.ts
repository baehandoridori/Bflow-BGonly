/**
 * 빛 놀이 — 도트 사무실에 진짜 빛을 비춘다.
 *  - 시각: 아침 해가 창틀 무늬로 바닥에 비스듬히 들고, 노을에 길게 늘어지고, 밤에는 모니터 불빛만 남는다.
 *  - 손전등(F): 마우스 쪽을 비춘다. 휠로 좁고 센 빛 ↔ 넓고 약한 빛. 가구와 사람에 진짜 그림자가 진다.
 *  - 프로젝터 그림자 놀이(P): 보고 있는 쪽 벽에 그림판의 그림을 비춘다. 빛 앞을 지나가면 내 캐릭터 모양 그림자가 벽에 진다.
 *  - 무대 조명: 머리 위에서 돌며 색이 바뀌는 빛. 모두의 그림자가 빙글빙글 돈다.
 * 시각 · 형광등 · 도트 단계는 위쪽 줄(모든 놀이가 같이 쓴다)에 있다.
 */
import { LinearSRGBColorSpace } from 'three';
import type { CanvasTexture, SpotLight } from 'three';
import type { LabActor, LabApi, LabMode, LabPointer } from '../../stage/labTypes.ts';
import { LabAmbience } from '../labAmbience.ts';
import { canvasCookie, flashlightCookie } from '../labCookies.ts';
import { clamp, facingVec, lerp } from '../labUtil.ts';

export const LIGHT_PAD_W = 48;
export const LIGHT_PAD_H = 32;

export interface LightHudState {
  flashlight: boolean;
  beam: number;
  projector: boolean;
  stage: boolean;
  puppets: boolean;
  pad: HTMLCanvasElement;
}

const HOURS: Record<string, number> = { Digit1: 7, Digit2: 13, Digit3: 18.3, Digit4: 22.5 };

function paintDefaultPad(pad: HTMLCanvasElement): void {
  const g = pad.getContext('2d');
  if (!g) return;
  g.fillStyle = '#fff6dc'; g.fillRect(0, 0, LIGHT_PAD_W, LIGHT_PAD_H);
  // 달과 별 몇 개 — 처음 비추는 그림.
  g.fillStyle = '#ffd36a';
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
    const dx = x - 5.5, dy = y - 5.5;
    if (dx * dx + dy * dy < 30 && (dx - 2.5) ** 2 + (dy + 1.5) ** 2 > 20) g.fillRect(30 + x, 6 + y, 1, 1);
  }
  g.fillStyle = '#7fb4ff';
  for (const [x, y] of [[8, 6], [16, 12], [22, 4], [11, 20], [40, 24], [26, 22]]) { g.fillRect(x, y, 1, 1); g.fillRect(x - 1, y, 3, 1); g.fillRect(x, y - 1, 1, 3); }
  g.strokeStyle = '#000'; g.lineWidth = 2; g.strokeRect(1, 1, LIGHT_PAD_W - 2, LIGHT_PAD_H - 2);
}

export function createLightMode(): LabMode {
  let api: LabApi;
  let ambience: LabAmbience;
  let flash: SpotLight | null = null;
  let projector: SpotLight | null = null;
  let stage: SpotLight | null = null;
  let flashCookie: ReturnType<typeof flashlightCookie>;
  let padTexture: CanvasTexture;
  const pad = document.createElement('canvas');
  pad.width = LIGHT_PAD_W; pad.height = LIGHT_PAD_H;
  const state: LightHudState = { flashlight: true, beam: 0.35, projector: false, stage: false, puppets: false, pad };
  let aim = { x: 0, z: 0 };
  let puppets: LabActor[] = [];
  let puppetClock = 0;
  /** 마지막으로 본 형광등 상태 — 바뀌면 손전등을 그 반대로(불을 끄면 켜고, 켜면 끈다). */
  let lightsSeen = true;

  const publish = () => api.hud.set({ ...state });

  function setFlash(on: boolean) {
    state.flashlight = on;
    if (on && !flash) flash = api.lights.spot({ shadow: true, color: 0xfff1d0, intensity: 0, distance: 18, decay: 1.3, penumbra: 0.35, map: flashCookie });
    if (!on && flash) { api.lights.release(flash); flash = null; }
  }

  function setProjector(on: boolean) {
    state.projector = on;
    if (on && !projector) {
      projector = api.lights.spot({ shadow: true, color: 0xffffff, intensity: 0, distance: 0, decay: 0, angle: 0.36, penumbra: 0.04, map: padTexture });
      if (projector) {
        const me = api.me.walker, [fx, fz] = facingVec(me.dir);
        projector.position.set(me.x - fx * 0.2, 1.05, me.z - fz * 0.2);
        projector.target.position.set(me.x + fx * 8, 1.25, me.z + fz * 8);
        // 그림의 색이 보이게 너무 세지 않게(세면 하얗게 날아간다).
        projector.intensity = Math.PI * 0.95;
        if (projector.shadow) projector.shadow.needsUpdate = true;
        api.notice(me.dir === 'D' ? '프로젝터를 켰어요. 아래쪽 벽은 잘 안 보여요 — 위쪽 벽을 보고 다시 P 를 눌러 보세요.' : '프로젝터를 켰어요. 빛 앞을 지나가면 벽에 그림자가 져요.');
      }
    }
    if (!on && projector) { api.lights.release(projector); projector = null; }
  }

  function setStage(on: boolean) {
    state.stage = on;
    if (on && !stage) stage = api.lights.spot({ shadow: true, color: 0xff66cc, intensity: 0, distance: 20, decay: 0.9, angle: 0.5, penumbra: 0.5 });
    if (!on && stage) { api.lights.release(stage); stage = null; }
  }

  function setPuppets(on: boolean) {
    state.puppets = on;
    for (const actor of puppets) api.despawn(actor);
    puppets = [];
    if (!on) return;
    const me = api.me.walker;
    puppets = ['그림자 배우 1', '그림자 배우 2'].map((name, i) => api.spawn(name, { x: me.x + (i ? 1.5 : -1.5), z: me.z + 1 }));
    puppets[0]?.say('불 끄고 놀아요!');
  }

  return {
    id: 'light',
    enter(next) {
      api = next;
      flashCookie = flashlightCookie();
      paintDefaultPad(pad);
      padTexture = canvasCookie(pad);
      ambience = new LabAmbience(api);
      // 밤 사무실에서 시작하되 형광등은 켜 둔다 — 위쪽 줄에서 끄면 손전등이 켜진다(불이 켜진 방에서는 손전등을 꺼 둔다).
      ambience.setHour(22.5);
      const me = api.me.walker;
      aim = { x: me.x, z: me.z - 3 };
      lightsSeen = api.world.lightsOn;
      setFlash(!lightsSeen);
      publish();
      api.notice('F 손전등 · 마우스로 비추기 · 휠로 빛 폭 · P 프로젝터 · 1~4 시각');
    },
    update(dt) {
      ambience.update(dt, api.time);
      if (api.world.lightsOn !== lightsSeen) {
        lightsSeen = api.world.lightsOn;
        setFlash(!lightsSeen);
        publish();
      }
      const me = api.me.walker;
      const pointer = api.pointer;
      if (pointer.inside && pointer.floor) aim = { x: pointer.floor.x, z: pointer.floor.z };
      if (flash) {
        const dx = aim.x - me.x, dz = aim.z - me.z, len = Math.hypot(dx, dz) || 1;
        // 손전등은 몸보다 조금 앞에서 나온다 — 내 그림이 내 빛을 가리지 않게.
        const ox = dx / len * 0.45, oz = dz / len * 0.45;
        flash.position.set(me.x + ox, 1.2, me.z + oz);
        flash.target.position.set(aim.x, 0.25, aim.z);
        flash.angle = lerp(0.2, 0.72, state.beam);
        flash.intensity = lerp(40, 13, state.beam) * (0.97 + 0.03 * Math.sin(api.time * 31));
      }
      if (stage) {
        const t = api.time * 0.8;
        stage.position.set(me.x + Math.cos(t) * 2.5, 6, me.z + Math.sin(t) * 2.5);
        stage.target.position.set(me.x + Math.cos(t * 1.7) * 2.2, 0, me.z + Math.sin(t * 1.3) * 2.2);
        const hue = (api.time * 0.12) % 1;
        stage.color.setHSL(hue, 0.85, 0.55, LinearSRGBColorSpace);
        stage.intensity = 14;
      }
      if (puppets.length) {
        puppetClock -= dt;
        if (puppetClock <= 0) {
          puppetClock = 2.5 + Math.random() * 2;
          const actor = puppets[Math.floor(Math.random() * puppets.length)];
          const spot = projector
            ? { x: lerp(projector.position.x, projector.target.position.x, 0.25 + Math.random() * 0.2) + (Math.random() - 0.5), z: lerp(projector.position.z, projector.target.position.z, 0.25 + Math.random() * 0.2) + (Math.random() - 0.5) }
            : { x: me.x + (Math.random() - 0.5) * 6, z: me.z + (Math.random() - 0.5) * 6 };
          if (actor) actor.walkTo(spot.x, spot.z);
          if (actor && Math.random() < 0.3) actor.say(['토끼!', '여우!', '공룡!', '짠'][Math.floor(Math.random() * 4)], 1.6);
        }
        // 그림자 배우는 가끔 폴짝 뛰고 몸을 기울인다.
        puppets.forEach((actor, i) => {
          const t = api.time * 2 + i * 1.7;
          actor.lift = Math.max(0, Math.sin(t * 1.3)) ** 6 * 0.5;
          actor.roll = Math.sin(t * 0.7) * 0.12;
        });
      }
    },
    exit() {
      setFlash(false); setProjector(false); setStage(false); setPuppets(false);
      ambience?.dispose();
      flashCookie?.dispose();
      padTexture?.dispose();
    },
    key(code, down) {
      if (!down) return false;
      if (code === 'KeyF') { setFlash(!state.flashlight); publish(); return true; }
      if (code === 'KeyP') { const was = state.projector; setProjector(false); if (!was) setProjector(true); publish(); return true; }
      if (HOURS[code] !== undefined && !api.world.hourLock) { ambience.setHour(HOURS[code]); return true; }
      return false;
    },
    pointer(kind, pointer: LabPointer, event) {
      if (kind === 'wheel') {
        const wheel = event as WheelEvent;
        state.beam = clamp(state.beam + Math.sign(wheel.deltaY) * 0.08, 0, 1);
        publish();
        return true;
      }
      // 오른쪽 누르기는 손전등만 돌리고 걷지 않는다.
      if (kind === 'down' && (event as PointerEvent).button === 2 && pointer.floor) { aim = { ...pointer.floor }; return true; }
      return false;
    },
    command(name, value) {
      if (name === 'flashlight') setFlash(!!value);
      else if (name === 'beam') state.beam = clamp(Number(value), 0, 1);
      else if (name === 'projector') { setProjector(false); if (value) setProjector(true); }
      else if (name === 'stage') setStage(!!value);
      else if (name === 'puppets') setPuppets(!!value);
      else if (name === 'pad') padTexture.needsUpdate = true;
      else if (name === 'pad-clear') { const g = pad.getContext('2d'); if (g) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, LIGHT_PAD_W, LIGHT_PAD_H); } padTexture.needsUpdate = true; }
      publish();
    },
  };
}

