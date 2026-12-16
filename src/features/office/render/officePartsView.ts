import {
  CircleGeometry, GridHelper, Mesh, MeshBasicMaterial, OrthographicCamera, PlaneGeometry,
  Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import type { FurniturePart, OfficeParts } from '../domain/officeParts.ts';
import { DEFAULT_PART_SNAP, dragSpeed, previewPartDrag, sizeKey, type PartAxis as Axis, type PartPreview, type PartSnap } from '../domain/officePartsSnap.ts';
import { partsGeometry } from './officePartsMesh.ts';
import { officeColor, OFFICE_OUTPUT_COLOR_SPACE } from './officeColor.ts';

type Mode = 'move' | 'resize';
const axes = ['x', 'y', 'z'] as const;
const tint = { x: '#ff897b', y: '#6ff2bb', z: '#87b9ff' };
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
type Drag = {
  id: number; start: Vector2; last: Vector2; delta: Vector2; yaw: number; pitch: number; moved: boolean;
  axis: Axis | 'floor' | 'orbit'; index: number; preview?: FurniturePart;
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

/** 입력·리사이즈 때만 그린다. 드래그 중에는 부품 메시의 변환만 바꾸고 놓을 때 기록 한 번을 만든다. */
export function createPartsView(host: HTMLElement, initial: OfficeParts) {
  const overlay = document.createElement('canvas');
  const layer = overlay.getContext('2d');
  if (!layer) throw new Error('가구의 조절점을 표시할 수 없어요.');
  const ctx = layer;
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.outputColorSpace = OFFICE_OUTPUT_COLOR_SPACE;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '3D 가구 편집판 · 부품 드래그로 이동, 빈 곳 드래그로 회전, 휠로 확대와 축소');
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

  let model = initial, selected = -1, mode: Mode = 'move';
  let select = (_index: number) => {}, commit = (_next: OfficeParts) => {};
  let report = (_value: PartPreview | null) => {};
  let numeric: FurniturePart | null = null;
  let drag: Drag | null = null;
  let yaw = 0.54, pitch = 0.43, zoom = 1, width = 0, height = 0;
  let top = 1;
  const center = new Vector2();
  // 1 단위(바닥 1칸의 1/100)가 화면에서 몇 픽셀인지. 그릴 때와 끌 때 같은 축을 쓴다.
  const axis = { x: new Vector2(), y: new Vector2(), z: new Vector2() };
  const ends = { x: new Vector2(), y: new Vector2(), z: new Vector2() };

  function project(v: Vector3) {
    v.project(camera);
    return new Vector2((v.x + 1) * width / 2, (1 - v.y) * height / 2);
  }

  function mark(part: FurniturePart) {
    const mid = new Vector3((part.x + part.w / 2 - model.width / 2) / 100,
      (part.y + part.h / 2) / 100, (part.z + part.d / 2 - 50) / 100);
    center.copy(project(mid));
    const corners: Vector2[] = [];
    for (const y of [-1, 1]) {
      const dot = (x: number, z: number) => corners.push(center.clone()
        .addScaledVector(axis.x, part.w / 2 * x).addScaledVector(axis.y, part.h / 2 * y).addScaledVector(axis.z, part.d / 2 * z));
      if (part.shape === 'box') {
        for (const x of [-1, 1]) for (const z of [-1, 1]) dot(x, z);
      } else {
        for (let i = 0; i < 32; i++) dot(Math.sin(Math.PI * i / 16), Math.cos(Math.PI * i / 16));
      }
    }
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const p of outline(corners)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.strokeStyle = '#0d172899'; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.strokeStyle = '#a4ffe1'; ctx.lineWidth = 1.6; ctx.stroke();

    if (locked) {
      const line = axis[locked].clone().setLength(width + height);
      ctx.save();
      ctx.setLineDash([5, 6]); ctx.globalAlpha = .7;
      ctx.beginPath();
      ctx.moveTo(center.x - line.x, center.y - line.y);
      ctx.lineTo(center.x + line.x, center.y + line.y);
      ctx.strokeStyle = tint[locked]; ctx.lineWidth = 1; ctx.stroke();
      ctx.restore();
    }

    // 확대하거나 가장자리까지 옮겨도 손잡이를 화면 안에 유지한다.
    const reach = clamp(Math.min(width, height) * 0.145, 32, 54);
    const border = reach + 14;
    center.set(clamp(center.x, border, width - border), clamp(center.y, border, height - border));
    ctx.font = 'bold 11px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const key of axes) {
      if (locked && key !== locked) continue;
      const dir = axis[key].clone().normalize();
      // 뒤쪽에서 축이 위쪽 Y축과 겹치면 더 짧게 표시한다.
      const span = key === 'y' ? reach : dir.y < -0.90 ? reach * 0.5 : reach;
      const end = ends[key].copy(center).addScaledVector(dir, span);
      const tip = end.clone().addScaledVector(dir, -9);
      const color = drag?.axis === key ? '#ffffff' : tint[key];
      ctx.beginPath();
      ctx.moveTo(center.x, center.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.lineWidth = 4; ctx.strokeStyle = '#0d1022bb'; ctx.stroke();
      ctx.lineWidth = 2; ctx.strokeStyle = color; ctx.stroke();
      ctx.beginPath();
      if (mode === 'move') {
        ctx.moveTo(tip.x, tip.y);
        ctx.lineTo(tip.x - dir.x * 8 + dir.y * 4, tip.y - dir.y * 8 - dir.x * 4);
        ctx.lineTo(tip.x - dir.x * 8 - dir.y * 4, tip.y - dir.y * 8 + dir.x * 4);
        ctx.closePath();
      } else ctx.rect(tip.x - 3.5, tip.y - 3.5, 7, 7);
      ctx.fillStyle = color; ctx.fill();
      ctx.strokeStyle = '#0d1022'; ctx.lineWidth = 3; ctx.strokeText(key.toUpperCase(), end.x, end.y);
      ctx.fillText(key.toUpperCase(), end.x, end.y);
    }
    ctx.beginPath();
    ctx.arc(center.x, center.y, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#fcfaf2'; ctx.fill();

    if (drag?.preview) {
      const text = mode === 'resize'
        ? `가로 ${part.w}   높이 ${part.h}   깊이 ${part.d}`
        : `X ${part.x}   Y ${part.y}   Z ${part.z}`;
      ctx.font = '600 12px system-ui';
      const length = Math.ceil(ctx.measureText(text).width) + 22;
      const left = clamp(center.x - length / 2, 5, width - length - 5);
      const y = center.y < height / 2 ? center.y + reach + 23 : center.y - reach - 23;
      ctx.beginPath();
      ctx.roundRect(left, y - 12, length, 24, 6);
      ctx.fillStyle = '#101422ee'; ctx.fill();
      ctx.fillStyle = '#e4fffa'; ctx.fillText(text, left + length / 2, y + 0.5);
    }
  }

  function draw() {
    if (!width || !height) return;
    renderer.render(scene, camera);
    ctx.clearRect(0, 0, width, height);
    const part = numeric ?? drag?.preview ?? model.parts[selected];
    if (part) mark(part);
  }

  function syncCamera() {
    if (!width || !height) return;
    const ratio = width / height;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const across = Math.abs(cos) * model.width / 100 + Math.abs(sin);
    const deep = Math.abs(sin) * model.width / 100 + Math.abs(cos);
    const half = Math.max(across / ratio, deep * Math.sin(pitch) + top * Math.cos(pitch)) * 0.58 / zoom;
    camera.left = -half * ratio; camera.right = half * ratio;
    camera.bottom = -half; camera.top = half;
    camera.position.set(8 * sin * Math.cos(pitch), top / 2 + 8 * Math.sin(pitch), 8 * cos * Math.cos(pitch));
    camera.lookAt(0, top / 2, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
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
    const src = model.parts[i], mesh = meshes[i], contact = contacts[i];
    // 바닥의 왼쪽·뒤·아래를 기준점으로 잡는다. 크기 조절 시 반대쪽이 따라 움직이지 않는다.
    mesh.scale.set(part.w / src.w, part.h / src.h, part.d / src.d);
    mesh.position.set(
      (part.x - model.width / 2 - (src.x - model.width / 2) * mesh.scale.x) / 100,
      (part.y - src.y * mesh.scale.y) / 100,
      (part.z - 50 - (src.z - 50) * mesh.scale.z) / 100,
    );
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
      meshes.push(mesh);
      contacts.push(shadows.clone());
      scene.add(mesh, contacts[i]);
      transform(i, part);
    });
    top = Math.max(0.35, ...model.parts.map(p => (p.y + p.h) / 100));
  }

  function at(event: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    return new Vector2((event.clientX - box.left) * width / box.width, (event.clientY - box.top) * height / box.height);
  }

  function handle(p: Vector2): Axis | undefined {
    if (!model.parts[selected] || p.distanceTo(center) < 10) return;
    const offset = p.clone().sub(center);
    let nearest: Axis | undefined;
    for (const key of axes) {
      if (locked && key !== locked) continue;
      const line = ends[key].clone().sub(center);
      const t = clamp(offset.dot(line) / line.lengthSq(), 0.4, 1);
      if (line.multiplyScalar(t).distanceTo(offset) > 9) continue;
      if (!nearest || ends[key].distanceTo(p) < ends[nearest].distanceTo(p)) nearest = key;
    }
    return nearest;
  }

  function pick(p: Vector2): number {
    ray.setFromCamera(new Vector2(2 * p.x / width - 1, 1 - 2 * p.y / height), camera);
    return ray.intersectObjects(meshes, false)[0]?.object.userData.index ?? -1;
  }

  function cancel() {
    if (!drag) return false;
    const before = drag;
    drag = null;
    if (before.axis === 'orbit') {
      yaw = before.yaw;
      pitch = before.pitch;
      syncCamera();
    }
    if (before.preview) transform(before.index, model.parts[before.index]);
    if (before.preview) report(null);
    if (canvas.hasPointerCapture(before.id)) canvas.releasePointerCapture(before.id);
    canvas.style.cursor = 'grab';
    draw();
    return true;
  }

  function reset() {
    cancel();
    yaw = 0.54; pitch = 0.43; zoom = 1;
    syncCamera();
  }

  canvas.oncontextmenu = event => event.preventDefault();
  canvas.onpointerdown = event => {
    if (drag) return;
    if (event.button === 1) { event.preventDefault(); reset(); return; }
    if (event.button !== 0 && event.button !== 2) return;
    event.preventDefault();
    const start = at(event);
    const key = event.button === 0 ? handle(start) : undefined;
    const index = key ? selected : event.button === 0 ? pick(start) : -1;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, start, last: start.clone(), delta: new Vector2(), yaw, pitch, moved: false, index,
      axis: key ?? (index < 0 ? 'orbit' : 'floor') };
    canvas.style.cursor = 'grabbing';
    if (index >= 0 && selected !== index) { selected = index; select(index); }
    draw();
  };
  canvas.onpointermove = event => {
    const p = at(event);
    if (!drag) {
      canvas.style.cursor = handle(p) || pick(p) >= 0 ? 'move' : 'grab';
      return;
    }
    if (drag.id !== event.pointerId) return;
    if (!drag.moved && p.distanceToSquared(drag.start) < 9) return;
    const delta = drag.delta.addScaledVector(p.clone().sub(drag.last), dragSpeed(event));
    drag.last.copy(p);
    drag.moved = true;
    const key = drag.axis === 'orbit' ? 'orbit' : locked ?? drag.axis;
    if (key === 'orbit') {
      yaw = drag.yaw - delta.x * 0.012;
      pitch = clamp(drag.pitch + delta.y * 0.011, 0.14, 1.42);
      syncCamera();
      return;
    }
    const part = model.parts[drag.index];
    const keys = { shiftKey: event.shiftKey, ctrlKey: event.ctrlKey || event.metaKey, pin: true };
    let result: PartPreview;
    if (key === 'floor' && mode === 'resize') {
      const largest = part.w >= part.h && part.w >= part.d ? 'w' : part.h >= part.d ? 'h' : 'd';
      const pixelsPerUnit = height / (camera.top - camera.bottom) / 100;
      result = previewPartDrag(model, drag.index, { [largest]: part[largest] + delta.x / pixelsPerUnit }, snap, { ...keys, uniform: true });
    } else if (key === 'floor') {
      // 화면에서 움직인 거리를 현재 카메라의 바닥 X, Z 두 축으로 분해한다.
      const det = axis.x.cross(axis.z);
      result = previewPartDrag(model, drag.index, {
        x: part.x + delta.cross(axis.z) / det,
        z: part.z + axis.x.cross(delta) / det,
      }, snap, keys);
    } else {
      const n = delta.dot(axis[key]) / axis[key].lengthSq();
      const field = mode === 'move' ? key : sizeKey[key];
      result = previewPartDrag(model, drag.index, { [field]: part[field] + n }, snap, keys);
    }
    drag.preview = result.part;
    report(result);
    transform(drag.index, drag.preview);
    draw();
  };
  canvas.onpointerup = event => {
    if (drag?.id !== event.pointerId) return;
    const { index, preview, moved, axis: key } = drag;
    drag = null;
    canvas.style.cursor = 'grab';
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    // 손잡이에 가린 작은 부품도 가볍게 누르면 고를 수 있다. 끌었을 때만 축을 조작한다.
    if (!moved && key !== 'orbit' && key !== 'floor') {
      const hit = pick(at(event));
      if (hit >= 0 && hit !== selected) { selected = hit; select(hit); }
    }
    if (preview) {
      report(null);
      const prev = model.parts[index];
      if (axes.some(k => preview[k] !== prev[k] || preview[sizeKey[k]] !== prev[sizeKey[k]])) {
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
    zoom = clamp(zoom * (event.deltaY > 0 ? 0.91 : 1 / 0.91), 0.55, 4);
    syncCamera();
  };

  const observer = new ResizeObserver(resize);
  rebuild();
  observer.observe(host);
  resize();

  return {
    reset, cancel,
    configure(settings: PartSnap, lock: Axis | null, preview: typeof report) {
      const gridChanged = settings.enabled !== snap.enabled || settings.step !== snap.step;
      report = preview;
      snap = settings;
      locked = lock;
      if (gridChanged) refreshGrid();
      draw();
    },
    preview(part: FurniturePart | null) {
      numeric = part;
      if (model.parts[selected]) transform(selected, part ?? model.parts[selected]);
      draw();
    },
    update(next: OfficeParts, index: number, tool: Mode, onSelect: typeof select, onCommit: typeof commit) {
      if (model !== next || mode !== tool || selected !== index) {
        cancel();
        if (numeric && model.parts[selected]) transform(selected, model.parts[selected]);
        numeric = null;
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
