import {
  CircleGeometry, GridHelper, Mesh, MeshBasicMaterial, OrthographicCamera, PlaneGeometry,
  Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import type { FurniturePart, OfficeParts } from '../domain/officeParts.ts';
import { DEFAULT_PART_SNAP, dragSpeed, previewPartDrag, sizeKey, type PartAxis as Axis, type PartPreview, type PartSnap } from '../domain/officePartsSnap.ts';
import { partRotation, partsGeometry } from './officePartsMesh.ts';
import { officeColor, OFFICE_OUTPUT_COLOR_SPACE } from './officeColor.ts';

import { angleField, axes, axisDelta, partCenter, PartGizmo, ringDelta, rotationSnap, tint, turnPart, type Grip, type PartTool } from './officePartGizmo.ts';
import { extrudeFace, previewFaceDrag } from './officePartFace.ts';

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
type Picked = { index: number; grip: Grip };
type Drag = Picked & {
  id: number; start: Vector2; last: Vector2; delta: Vector2; yaw: number; pitch: number; moved: boolean;
  preview?: FurniturePart; degrees: number; keys: { shiftKey?: boolean; ctrlKey?: boolean };
  origin: Vector2; direction: Vector2; ring: boolean; pan: Vector2; panning: boolean;
};

/** 선택한 부품의 외곽만 그린다. 모니터 화면이나 키보드의 세부 그림은 선택 선에 가리지 않는다. */
function outline(points: Vector2[]) {
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  function half() {
    const path: Vector2[] = [];
    for (const p of points) {
      while (path.length >= 2) {
        const a = path[path.length - 2], b = path[path.length - 1];
        if ((b.x - a.x) * (p.y - a.y) > (b.y - a.y) * (p.x - a.x)) break;
        path.pop();
      }
      path.push(p);
    }
    path.pop();
    return path;
  }
  const lower = half();
  points.reverse();
  return lower.concat(half());
}

/** 입력·리사이즈 때만 그린다. 드래그 중에는 선택 부품만 갱신하고 놓을 때 기록 한 번을 만든다. */
export function createPartsView(host: HTMLElement, initial: OfficeParts) {
  const overlay = document.createElement('canvas');
  const layer = overlay.getContext('2d');
  if (!layer) throw new Error('가구의 조절점을 표시할 수 없어요.');
  const ctx = layer;
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.outputColorSpace = OFFICE_OUTPUT_COLOR_SPACE;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '3D 가구 편집판 · 화살표 이동, 고리 회전, 사각형 크기, Alt로 면 편집, 빈 곳 드래그로 시점 회전, 휠로 확대와 축소');
  overlay.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { width: '100%', height: '100%', display: 'block', touchAction: 'none' });
  Object.assign(overlay.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
  host.append(canvas, overlay);

  const scene = new Scene(), camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 30);
  const ray = new Raycaster();
  const floor = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: officeColor('#303649') }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.006;
  // 격자 하나는 바닥 한 칸이다. 넓은 가구에서는 두 개를 나란히 놓는다.
  let snap = DEFAULT_PART_SNAP, locked: Axis | null = null;
  const grids: GridHelper[] = [];
  function refreshGrid() {
    for (const grid of grids) {
      scene.remove(grid);
      grid.geometry.dispose();
      grid.material.dispose();
    }
    grids.length = 0;
    for (let i = 0; i < model.width / 100; i++) {
      const grid = new GridHelper(1, 100 / snap.step, officeColor('#58627b'), officeColor(snap.enabled ? '#434c63' : '#383f54'));
      grid.position.set(i + (1 - model.width / 100) / 2, -0.003, 0);
      scene.add(grid);
      grids.push(grid);
    }
  }
  const shadows = new Mesh(new CircleGeometry(0.5, 24), new MeshBasicMaterial({
    color: officeColor('#090c1a'), transparent: true, opacity: 0.36, depthWrite: false,
  }));
  shadows.rotation.x = -Math.PI / 2;
  const material = new MeshBasicMaterial({ vertexColors: true });
  const meshes: Mesh[] = [], contacts: Mesh[] = [];
  scene.add(floor);

  let model = initial, selected = -1, mode: PartTool = 'all';
  let select = (_index: number) => {}, commit = (_next: OfficeParts) => {};
  let report = (_value: PartPreview | null) => {};
  let numeric: FurniturePart | null = null;
  // 미리 보는 부품의 번호. 판에서 다른 부품을 누르면 고른 번호(selected)가 먼저 바뀐다 — 미리 보기를 거둘 때는 이 번호의 것을 되돌린다.
  let numericAt = -1;
  let extrusion: Mesh | null = null;
  function showExtrusion(part?: FurniturePart) {
    if (extrusion) {
      scene.remove(extrusion);
      extrusion.geometry.dispose();
      extrusion = null;
    }
    if (part) {
      const geometry = partsGeometry({ ...model, parts: [...model.parts, part] }, model.parts.length);
      extrusion = new Mesh(geometry, material);
      scene.add(extrusion);
    }
  }
  let drag: Drag | null = null;
  let yaw = 0.54, pitch = 0.43, zoom = 1, width = 0, height = 0;
  let top = 1;
  const center = new Vector2(), pan = new Vector2();
  // 1 단위(바닥 1칸의 1/100)가 화면에서 몇 픽셀인지. 그릴 때와 끌 때 같은 축을 쓴다.
  const axis = { x: new Vector2(), y: new Vector2(), z: new Vector2() };
  const local = { x: new Vector2(), y: new Vector2(), z: new Vector2() };
  const eye = new Vector3();
  const pixels = () => height / (camera.top - camera.bottom) / 100;
  let gizmo: PartGizmo | null = null;
  let hovered: Picked | null = null;
  let inform = (_text:string) => {};

  function project(v: Vector3) {
    v.project(camera);
    return new Vector2((v.x + 1) * width / 2, (1 - v.y) * height / 2);
  }

  /** 선택선과 면은 회전된 실제 부품을 카메라 방향으로 투영한다. */
  function outlinePart(part: FurniturePart, active: boolean, face?: Grip) {
    const rotation = partRotation(part), middle = partCenter(model,part);
    const point = (x:number, y:number, z:number) =>
      project(new Vector3(x * part.w, y * part.h, z * part.d).multiplyScalar(.005).applyQuaternion(rotation).add(middle));
    const corners: Vector2[] = [], sheet: Vector2[] = [];
    for (const y of [-1,1]) {
      if (part.shape === 'box') {
        for (const x of [-1,1]) for (const z of [-1,1]) {
          const q = point(x,y,z);
          corners.push(q);
          if (face?.axis && {x,y,z}[face.axis] === face.sign) sheet.push(q);
        }
      } else for (let i=0; i<16; i++) {
        const x = Math.sin(Math.PI*i/8), z = Math.cos(Math.PI*i/8);
        const q = point(x,y,z);
        corners.push(q);
        if (face?.axis && face.sign && {x,y,z}[face.axis] * face.sign > .7) sheet.push(q);
      }
    }
    const trace = (list:Vector2[]) => {
      ctx.beginPath();
      for (const p of outline(list)) ctx.lineTo(p.x,p.y);
      ctx.closePath();
    };
    ctx.lineJoin = 'round';
    trace(corners);
    ctx.strokeStyle = '#0d172899';ctx.lineWidth=3.5;ctx.stroke();
    ctx.strokeStyle = active ? '#90f6db' : '#ffda86';ctx.lineWidth=active ? 1.7 : 1.3;ctx.stroke();
    if (sheet.length && face?.axis) {
      trace(sheet);
      const editing = face.kind === 'face';
      ctx.fillStyle = editing ? '#ffcf6055' : '#ffdf941f'; ctx.fill();
      ctx.strokeStyle = editing ? '#ffde91' : '#f7e7bfb0'; ctx.lineWidth = editing ? 2 : 1; ctx.stroke();
      if (editing) {
        const here = new Vector3();
        here[face.axis] = (face.sign ?? 1) * part[sizeKey[face.axis]] / 200;
        const tip = project(here.applyQuaternion(rotation).add(middle));
        ctx.beginPath(); ctx.arc(tip.x,tip.y,4,0,Math.PI*2);
        ctx.fillStyle = '#fff2bd';ctx.fill();ctx.strokeStyle='#665021';ctx.stroke();
      }
    }
  }

  function mark(part: FurniturePart) {
    const mid = partCenter(model,part);
    center.copy(project(mid.clone()));
    const rotation = partRotation(part);
    for (const k of axes) {
      const unit = new Vector3();
      unit[k] = .01;
      local[k].copy(project(unit.applyQuaternion(rotation).add(mid))).sub(center);
    }
    const hover = drag ?? hovered;
    outlinePart(part, true, hover?.index === selected ? hover.grip : undefined);
    const hot = hover?.grip;
    const guide = locked ?? (drag?.moved && hot?.kind !== 'rotate' ? hot?.axis : null);
    if (guide) {
      const line = (hot?.kind === 'face' || hot?.kind === 'resize' ? local : axis)[guide].clone().setLength(width+height);
      ctx.save();ctx.setLineDash([6,5]);ctx.globalAlpha=.7;ctx.beginPath();
      ctx.moveTo(center.x-line.x,center.y-line.y);ctx.lineTo(center.x+line.x,center.y+line.y);
      ctx.strokeStyle=tint[guide];ctx.lineWidth=1;ctx.stroke();ctx.restore();
    }
    const radius = clamp(Math.min(width,height) * .135, 31, 63);
    const border = Math.min(radius + 43, width/2, height/2);
    // 도구 막대가 캔버스와 겹치는 넓은 창에서도 위쪽 화살표를 가리지 않는다.
    const fromTop = Math.min(height - border, border + Math.max(0, 58 - host.offsetTop));
    const origin = new Vector2(clamp(center.x,border,width-border),clamp(center.y,fromTop,height-border));
    if (origin.distanceTo(center) > 1 && mode !== 'face' && mode !== 'extrude') {
      ctx.save(); ctx.setLineDash([3,3]); ctx.beginPath(); ctx.moveTo(center.x,center.y);ctx.lineTo(origin.x,origin.y);
      ctx.strokeStyle='#ced2e5';ctx.stroke();ctx.restore();
    }
    gizmo = new PartGizmo(origin,axis,local,eye,pixels(),radius,mode,locked);
    if (hot?.kind !== 'face') gizmo.draw(ctx,hot);
    if (drag?.preview) {
      const kind = drag.grip.kind;
      const text = kind === 'rotate' ? '회전   ' + rotationSnap(drag.degrees,snap,drag.keys) + '°'
        : kind === 'move' ? 'X ' + part.x + '   Y ' + part.y + '   Z ' + part.z
        : '가로 ' + part.w + '   높이 ' + part.h + '   깊이 ' + part.d;
      ctx.font = '600 12px system-ui';ctx.textAlign = 'center';ctx.textBaseline='middle';
      const length = Math.ceil(ctx.measureText(text).width) + 22;
      const left = clamp(origin.x - length / 2, 5, width - length - 5);
      const y = clamp(origin.y + (origin.y < height / 2 ? 1 : -1) * (radius + 58),16,height-16);
      ctx.beginPath();ctx.roundRect(left, y-12, length, 24, 6);ctx.fillStyle='#101422ee';ctx.fill();
      ctx.fillStyle='#e4fffa';ctx.fillText(text,left + length/2,y+0.5);
    }
  }

  function overlayOnly() {
    ctx.clearRect(0, 0, width, height);
    const part = numeric ?? drag?.preview ?? model.parts[selected];
    if (part) mark(part);
    if (!drag && hovered && hovered.index !== selected && model.parts[hovered.index]) {
      outlinePart(model.parts[hovered.index],false,hovered.grip);
    }
  }
  function draw() {
    if (!width || !height) return;
    renderer.render(scene,camera);
    overlayOnly();
  }

  function syncCamera() {
    if (!width || !height) return;
    const ratio = width / height;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const across = Math.abs(cos) * model.width / 100 + Math.abs(sin);
    const deep = Math.abs(sin) * model.width / 100 + Math.abs(cos);
    const half = Math.max(across / ratio, deep * Math.abs(Math.sin(pitch)) + top * Math.cos(pitch)) * 0.58 / zoom;
    const dx = pan.x * 2 * half / height, dy = pan.y * 2 * half / height;
    camera.left = -half * ratio - dx; camera.right = half * ratio - dx;
    camera.bottom = -half + dy; camera.top = half + dy;
    // 밑면에서 다리나 받침을 직접 뽑을 수 있도록 아래에서 볼 때는 격자를 숨긴다.
    for (const grid of grids) grid.visible = pitch > 0;
    camera.position.set(8 * sin * Math.cos(pitch), top / 2 + 8 * Math.sin(pitch), 8 * cos * Math.cos(pitch));
    camera.lookAt(0, top / 2, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    camera.getWorldDirection(eye).negate();
    const origin = project(new Vector3());
    for (const key of axes) {
      const point = new Vector3();
      point[key] = 0.01;
      axis[key].copy(project(point)).sub(origin);
    }
    draw();
  }

  function resize() {
    width = host.clientWidth; height = host.clientHeight;
    if (!width || !height) return;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    renderer.setPixelRatio(scale);
    renderer.setSize(width, height, false);
    overlay.width = Math.round(width * scale);
    overlay.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    syncCamera();
  }

  function transform(i: number, part: FurniturePart) {
    const mesh = meshes[i], contact = contacts[i];
    const src: FurniturePart = mesh.userData.source;
    if (src.color !== part.color || axes.some(k => src[sizeKey[k]] !== part[sizeKey[k]] || src[angleField[k]] !== part[angleField[k]])) {
      // 표면 그림과 음영도 실제 배치와 같게, 크기나 각도나 색이 바뀐 한 부품만 다시 만든다(색은 꼭짓점에 구워져 있다 — 색 고르는 창을 끄는 동안의 미리 보기).
      const parts = model.parts.slice();
      parts[i] = part;
      mesh.geometry.dispose();
      mesh.geometry = partsGeometry({ ...model, parts }, i);
      mesh.userData.source = part;
    }
    mesh.position.copy(partCenter(model,part)).sub(partCenter(model,mesh.userData.source));
    contact.visible = part.y < 5;
    contact.position.set((part.x + part.w / 2 - model.width / 2) / 100, -0.001, (part.z + part.d / 2 - 50) / 100);
    contact.scale.set(part.w / 100 + 0.09, part.d / 100 + 0.09, 1);
  }

  function rebuild() {
    for (const mesh of meshes) mesh.geometry.dispose();
    scene.remove(...meshes, ...contacts);
    meshes.length = contacts.length = 0;
    floor.scale.x = model.width / 100;
    if (grids.length !== floor.scale.x) refreshGrid();
    model.parts.forEach((part, i) => {
      const mesh = new Mesh(partsGeometry(model, i), material);
      mesh.userData.index = i;
      mesh.userData.source = part;
      meshes.push(mesh);
      contacts.push(shadows.clone());
      scene.add(mesh, contacts[i]);
      transform(i, part);
    });
    top = Math.max(0.35, ...model.parts.map(p => (p.y + p.h) / 100));
  }

  function at(event: MouseEvent) {
    const box = canvas.getBoundingClientRect();
    return new Vector2((event.clientX - box.left) * width / box.width, (event.clientY - box.top) * height / box.height);
  }

  function pick(p: Vector2, face: boolean): Picked {
    ray.setFromCamera(new Vector2(2 * p.x / width - 1, 1 - 2 * p.y / height), camera);
    const hit = ray.intersectObjects(meshes, false)[0];
    if (!hit?.face) return { index: -1, grip: { kind: 'orbit' } };
    const index: number = hit.object.userData.index;
    const n = hit.face.normal.clone().applyQuaternion(partRotation(model.parts[index]).invert());
    const key = axes.reduce((a,b) => Math.abs(n[a]) >= Math.abs(n[b]) ? a : b);
    return { index, grip: { kind: face ? 'face' : 'part', axis: key, sign: n[key] < 0 ? -1 : 1 } };
  }

  function target(p: Vector2, alt: boolean): Picked {
    const handle = !alt && gizmo?.hit(p);
    return handle ? { index: selected, grip: handle } : pick(p, mode === 'face' || mode === 'extrude' || alt);
  }

  function hint({index, grip}: Picked) {
    const key = grip.axis, name = key?.toUpperCase() + '축';
    const part = model.parts[index];
    switch (grip.kind) {
      case 'orbit': return '시점 회전 · Shift + 우클릭으로 화면 이동 · 휠 클릭으로 시점을 처음으로';
      case 'uniform': return '비율 유지 · 좌우로 끌어 전체 크기 조절';
      case 'rotate': return name + ' 회전 · 고리를 따라 드래그';
      case 'move': return name + ' 이동 · 화살표 방향으로 드래그';
      case 'resize': return name + ' 크기 · 반대쪽 면은 고정';
      case 'face':
        if (mode === 'extrude') return part.shape !== 'box' && key !== 'y'
          ? '곡면에서는 뽑을 수 없어요. 윗면이나 아랫면을 선택하세요.'
          : name + ' 방향으로 끌어 새 부품 만들기';
        return name + ' 면 밀기·당기기 · 반대쪽 면은 고정';
      case 'part': {
        const label = part.label || { box: '직육면체', cylinder: '원기둥', oval: '타원기둥' }[part.shape];
        return label + ' · ' + (mode === 'rotate' ? '좌우로 끌어 회전' : mode === 'resize' ? '끌어서 비율 조절'
          : '끌어서 이동') + ' · Alt로 면 편집';
      }
    }
  }

  function hover(next: Picked | null) {
    const a = next?.grip, b = hovered?.grip;
    if (hovered?.index === next?.index && a?.kind === b?.kind && a?.axis === b?.axis && a?.sign === b?.sign) return;
    hovered = next;
    inform(next ? hint(next) : '');
    canvas.dataset.handle = a ? a.kind + (a.axis && a.kind !== 'part' ? '-' + a.axis : '') : '';
    canvas.style.cursor = !a || a.kind === 'orbit' ? 'grab' : a.kind === 'rotate' ? 'crosshair'
      : a.kind === 'uniform' ? 'ew-resize' : a.kind === 'face' || a.kind === 'resize' ? 'pointer' : 'move';
    overlayOnly();
  }

  function cancel() {
    if (!drag) return false;
    const before = drag;
    drag = null;
    if (before.grip.kind === 'orbit') {
      yaw = before.yaw;
      pitch = before.pitch;
      pan.copy(before.pan);
      syncCamera();
    }
    showExtrusion();
    inform('');
    if (before.preview) {
      transform(before.index, model.parts[before.index]);
      report(null);
    }
    if (canvas.hasPointerCapture(before.id)) canvas.releasePointerCapture(before.id);
    canvas.style.cursor = 'grab';
    draw();
    return true;
  }

  function reset() {
    cancel();
    hover(null);
    yaw = 0.54; pitch = 0.43; zoom = 1; pan.set(0,0);
    syncCamera();
  }

  canvas.oncontextmenu = event => event.preventDefault();
  canvas.onpointerleave = () => { if (!drag) hover(null); };
  canvas.onpointerdown = event => {
    if (drag) return;
    if (event.button === 1) { event.preventDefault(); reset(); return; }
    if (event.button !== 0 && event.button !== 2) return;
    event.preventDefault();
    const start = at(event);
    const found: Picked = event.button === 0 ? target(start,event.altKey) : {index:-1,grip:{kind:'orbit'}};
    const {index} = found;
    hover(null);
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    if (index >= 0 && selected !== index) { selected = index; select(index); overlayOnly(); }
    const grip: Grip = found.grip.kind !== 'part' ? found.grip
      : mode === 'rotate' ? {kind:'rotate',axis:locked ?? 'y'}
      : mode === 'resize' ? locked ? {kind:'resize',axis:locked} : {kind:'uniform'}
      : {kind:'move',axis:locked ?? undefined};
    const key = grip.axis;
    drag = {
      id: event.pointerId, start, last: start.clone(), delta: new Vector2(), yaw, pitch, moved: false, index, grip,
      pan: pan.clone(), panning: event.button === 2 && event.shiftKey,
      degrees: 0, ring: found.grip.kind === 'rotate', keys: {}, origin: gizmo?.center.clone() ?? center.clone(),
      direction: key ? (grip.kind === 'move' ? axis : local)[key].clone() : new Vector2(),
    };
    canvas.style.cursor = 'grabbing';
    overlayOnly();
  };
  canvas.onpointermove = event => {
    const p = at(event);
    if (!drag) { hover(target(p, event.altKey)); return; }
    if (drag.id !== event.pointerId) return;
    if (!drag.moved && p.distanceToSquared(drag.start) < 9) return;
    const {kind,axis:key,sign} = drag.grip;
    const step = p.clone().sub(drag.last);
    const delta = drag.delta.addScaledVector(step, drag.panning ? 1 : dragSpeed(event));
    if (kind === 'rotate' && key) {
      drag.degrees += (drag.ring ? ringDelta(drag.last,p,drag.origin,key,axis,pixels()) : step.x) * dragSpeed(event);
    }
    drag.last.copy(p);
    drag.moved = true;
    if (kind === 'orbit') {
      if (drag.panning) pan.copy(drag.pan).add(delta);
      else {
        yaw = drag.yaw - delta.x * 0.012;
        pitch = clamp(drag.pitch + delta.y * 0.011, -1.48, 1.48);
      }
      syncCamera();
      return;
    }
    const part = model.parts[drag.index];
    const keys = drag.keys = { shiftKey: event.shiftKey, ctrlKey: event.ctrlKey || event.metaKey };
    let result: PartPreview;
    if (kind === 'rotate' && key) {
      result = turnPart(model,part,key,drag.degrees,snap,keys);
    } else if ((kind === 'face' || kind === 'resize') && key) {
      const outward = sign ?? 1;
      const n = axisDelta(delta,drag.direction,pixels()) * outward;
      if (mode === 'extrude') {
        const next = extrudeFace(model, drag.index, key, outward, n, snap, keys);
        drag.preview = next?.part;
        showExtrusion(next?.part);
        report(next);
        inform(next ? '' : part.shape !== 'box' && key !== 'y' ? '기둥은 윗면이나 아랫면에서 뽑아 주세요.'
          : n <= 0 ? '바깥쪽으로 끌어 주세요.' : '이 방향으로 뽑을 공간이 부족해요.');
        draw();
        return;
      }
      result = previewFaceDrag(model,drag.index,key,outward,n,snap,keys);
    } else if (kind === 'uniform') {
      const largest = part.w >= part.h && part.w >= part.d ? 'w' : part.h >= part.d ? 'h' : 'd';
      result = previewPartDrag(model, drag.index, { [largest]: part[largest] + delta.x / pixels() }, snap, { ...keys, uniform: true });
    } else if (key) {
      const n = axisDelta(delta,drag.direction,pixels());
      result = previewPartDrag(model, drag.index, { [key]: part[key] + n }, snap, keys);
    } else {
      // 수평에 가까운 시점은 바닥이 선처럼 보이므로 화면 좌우로만 이동한다.
      const depth = Math.abs(Math.sin(pitch)) < .12 ? 0 : delta.y / Math.sin(pitch);
      result = previewPartDrag(model, drag.index, {
        x: part.x + (delta.x * Math.cos(yaw) + depth * Math.sin(yaw)) / pixels(),
        z: part.z + (depth * Math.cos(yaw) - delta.x * Math.sin(yaw)) / pixels(),
      }, snap, keys);
    }
    drag.preview = result.part;
    report(result);
    transform(drag.index, drag.preview);
    draw();
  };
  canvas.onpointerup = event => {
    if (drag?.id !== event.pointerId) return;
    const { index, preview, moved, grip } = drag;
    drag = null;
    inform('');
    showExtrusion();
    canvas.style.cursor = 'grab';
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    // 손잡이에 가린 작은 부품도 가볍게 누르면 고를 수 있다.
    if (!moved && grip.kind !== 'orbit') {
      const hit = pick(at(event),false).index;
      if (hit >= 0 && hit !== selected) { selected = hit; select(hit); }
    }
    if (preview) {
      report(null);
      if (mode === 'extrude') {
        select(model.parts.length);
        commit({ ...model, parts: [...model.parts, preview] });
        return;
      }
      const prev = model.parts[index];
      if (axes.some(k => preview[k] !== prev[k] || preview[sizeKey[k]] !== prev[sizeKey[k]]
        || preview[angleField[k]] !== prev[angleField[k]])) {
        const parts = model.parts.slice();
        parts[index] = preview;
        commit({ ...model, parts });
        return;
      }
    }
    draw();
  };
  canvas.onpointercancel = canvas.onlostpointercapture = event => {
    if (drag?.id === event.pointerId) cancel();
  };
  canvas.onblur = cancel;
  canvas.onwheel = event => {
    event.preventDefault();
    event.stopPropagation();
    if (drag) return;
    hover(null);
    const previous = zoom;
    zoom = clamp(zoom * (event.deltaY > 0 ? 0.91 : 1 / 0.91), 0.55, 4);
    // 휠을 굴린 곳의 부품이 커서 아래 남도록 화면 원점을 함께 움직인다.
    const focus = at(event).sub(new Vector2(width/2, height/2));
    pan.sub(focus).multiplyScalar(zoom / previous).add(focus);
    syncCamera();
  };

  const observer = new ResizeObserver(resize);
  rebuild();
  observer.observe(host);
  resize();

  return {
    reset, cancel,
    highlight(index: number) {
      if (!drag) hover(index < 0 ? null : { index, grip: { kind: 'part' } });
    },
    configure(settings: PartSnap, lock: Axis | null, preview: typeof report, onHint: typeof inform) {
      inform = onHint;
      hover(null);
      const gridChanged = settings.enabled !== snap.enabled || settings.step !== snap.step;
      report = preview;
      snap = settings;
      locked = lock;
      if (gridChanged) { refreshGrid(); syncCamera(); }
      else draw();
    },
    preview(part: FurniturePart | null) {
      // 미리 보던 부품이 지금 고른 것이 아니면(색 고르는 창을 연 채 판에서 다른 부품을 눌렀다) 그것부터 제 모습으로 되돌린다.
      if (numeric && numericAt !== selected && model.parts[numericAt]) transform(numericAt, model.parts[numericAt]);
      numeric = part;
      numericAt = part ? selected : -1;
      if (model.parts[selected]) transform(selected, part ?? model.parts[selected]);
      draw();
    },
    update(next: OfficeParts, index: number, tool: PartTool, onSelect: typeof select, onCommit: typeof commit) {
      if (model !== next || mode !== tool || selected !== index) {
        cancel();
        hover(null);
        if (numeric && model.parts[numericAt]) transform(numericAt, model.parts[numericAt]);
        numeric = null;
        numericAt = -1;
      }
      select = onSelect;
      commit = onCommit;
      selected = index;
      mode = tool;
      if (model !== next) {
        model = next;
        rebuild();
        syncCamera();
      } else draw();
    },
    dispose() {
      observer.disconnect();
      cancel();
      for (const mesh of meshes) mesh.geometry.dispose();
      material.dispose();
      for (const item of [floor, shadows, ...grids]) {
        item.geometry.dispose();
        item.material.dispose();
      }
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      overlay.remove();
    },
  };
}
