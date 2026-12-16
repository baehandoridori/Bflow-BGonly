import {
  BoxGeometry,
  EdgesGeometry,
  GridHelper,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  Vector2,
  WebGLRenderer,
} from 'three';
import { blockIndex, type BlockPoint, type BlockTool, type OfficeBlocks } from '../domain/officeBlocks.ts';
import { blockGeometry, blockMaterial } from './officeBlockMesh.ts';
import { officeColor, OFFICE_OUTPUT_COLOR_SPACE } from './officeColor.ts';

/** 편집 중에만 쓰는 별도 시점. 사무실과 같은 메시를 쓰고 입력이나 크기 변경 때만 그린다. */
export function createBlockView(host: HTMLElement, initial: OfficeBlocks) {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.outputColorSpace = OFFICE_OUTPUT_COLOR_SPACE;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '블록 편집판 · 클릭으로 편집, 드래그로 회전, 휠로 확대와 축소');
  host.append(canvas);

  const scene = new Scene(),
    camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  const ray = new Raycaster();
  const mesh = new Mesh(blockGeometry(initial), blockMaterial());
  const tiles = initial.width / 8;
  const floor = new Mesh(new PlaneGeometry(tiles, 1), new MeshBasicMaterial({ color: officeColor('#333849') }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.004;
  const grid = Array.from({ length: tiles }, (_, i) => {
    const lines = new GridHelper(1, 8, officeColor('#80879d'), officeColor('#585e74'));
    lines.position.x = i - (tiles - 1) / 2;
    lines.position.y = -0.002;
    return lines;
  });
  const cube = new BoxGeometry(0.126, 0.126, 0.126);
  const cursor = new Mesh(cube, new MeshBasicMaterial({ transparent: true, opacity: 0.65, depthWrite: false }));
  const outline = new LineSegments(new EdgesGeometry(cube), new LineBasicMaterial({ color: officeColor('#fff7df') }));
  cursor.add(outline);
  cursor.visible = false;
  scene.add(mesh, floor, ...grid, cursor);

  let model = initial,
    tool: BlockTool = 'add',
    ink = 1;
  let change = (_point: BlockPoint, _tool: BlockTool) => {};
  let yaw = 0.56,
    pitch = 0.49,
    zoom = 1;
  let drag: { id: number; x: number; y: number; yaw: number; pitch: number; moved: boolean } | null = null;
  const draw = () => renderer.render(scene, camera);
  function syncCamera() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    const ratio = w / h,
      height = model.height / 8,
      diagonal = Math.hypot(tiles, 1);
    const half = (Math.max(diagonal / ratio, diagonal * Math.sin(pitch) + height * Math.cos(pitch)) * 0.56) / zoom;
    camera.left = -half * ratio;
    camera.right = half * ratio;
    camera.bottom = -half;
    camera.top = half;
    camera.position.set(
      8 * Math.sin(yaw) * Math.cos(pitch),
      height / 2 + 8 * Math.sin(pitch),
      8 * Math.cos(yaw) * Math.cos(pitch),
    );
    camera.lookAt(0, height / 2, 0);
    camera.updateProjectionMatrix();
    cursor.visible = false;
    draw();
  }
  function reset() {
    yaw = 0.56;
    pitch = 0.49;
    zoom = 1;
    syncCamera();
  }
  function resize() {
    if (!host.clientWidth || !host.clientHeight) return;
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    syncCamera();
  }
  function pick(event: PointerEvent): BlockPoint | null {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width,
      y = (event.clientY - rect.top) / rect.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return null;
    ray.setFromCamera(new Vector2(x * 2 - 1, 1 - y * 2), camera);
    const hit = ray.intersectObject(mesh, false)[0];
    const spot = hit?.face
      ? hit.point.addScaledVector(hit.face.normal, tool === 'add' ? 0.002 : -0.002)
      : tool === 'add'
        ? ray.intersectObject(floor, false)[0]?.point
        : null;
    if (!spot) return null;
    const point: BlockPoint = [
      Math.floor(spot.x * 8 + model.width / 2),
      hit ? Math.floor(spot.y * 8) : 0,
      Math.floor(spot.z * 8 + 4),
    ];
    return blockIndex(model, point) >= 0 ? point : null;
  }
  function hide() {
    if (cursor.visible) {
      cursor.visible = false;
      draw();
    }
  }
  canvas.onpointerdown = (event) => {
    if (event.button === 1) {
      event.preventDefault();
      reset();
      return;
    }
    if (drag || event.button !== 0) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch, moved: false };
  };
  canvas.onpointermove = (event) => {
    if (drag) {
      if (event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x,
        dy = event.clientY - drag.y;
      if (!drag.moved && dx * dx + dy * dy < 16) return;
      drag.moved = true;
      yaw = drag.yaw - dx * 0.014;
      pitch = Math.min(1.52, Math.max(0.05, drag.pitch + dy * 0.012));
      syncCamera();
      return;
    }
    const point = pick(event);
    if (!point) {
      hide();
      return;
    }
    cursor.visible = true;
    cursor.position.set((point[0] + 0.5 - model.width / 2) / 8, (point[1] + 0.5) / 8, (point[2] - 3.5) / 8);
    cursor.material.color.copy(officeColor(tool === 'erase' ? '#ff7373' : model.palette[ink - 1]));
    draw();
  };
  canvas.onpointerup = (event) => {
    if (event.pointerId !== drag?.id) return;
    const hit = !drag.moved ? pick(event) : null;
    drag = null;
    if (hit) change(hit, tool);
  };
  canvas.onlostpointercapture = (event) => {
    if (event.pointerId === drag?.id) drag = null;
  };
  canvas.onpointerleave = hide;
  canvas.onwheel = (event) => {
    event.preventDefault();
    zoom = Math.max(0.6, Math.min(2.2, zoom * (event.deltaY > 0 ? 0.9 : 1 / 0.9)));
    syncCamera();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  return {
    reset,
    update(next: OfficeBlocks, mode: BlockTool, index: number, onChange: typeof change) {
      if (model !== next) {
        mesh.geometry.dispose();
        mesh.geometry = blockGeometry(next);
        model = next;
      }
      tool = mode;
      ink = index;
      change = onChange;
      cursor.visible = false;
      draw();
    },
    dispose() {
      observer.disconnect();
      for (const item of [mesh, floor, ...grid, cursor, outline]) {
        item.geometry.dispose();
        item.material.dispose();
      }
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
