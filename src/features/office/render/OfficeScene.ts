/**
 * 사무실의 그리는 물체 전부 — 이 클래스 하나가 쥐고, dispose() 한 번으로 전부 치운다.
 *
 * 장면이 둘이다.
 *  - world: 낮은 해상도 그림판에 그리는 도트 세계(바닥, 벽, 창문, 사람).
 *  - sharp: 화면 해상도 그대로 그리는 선명한 층(보드). world 는 보드 자리에 '구멍'(투명)을 내고, 화면에는 sharp 를 먼저
 *    그린 뒤 구멍 난 world 를 덮는다. 사람이 보드 앞에 서면 world 쪽이 가리므로 앞뒤가 자연스럽게 맞는다.
 *
 * 물체를 더하는 법: world 나 sharp(또는 사람·던진 물건을 담는 actors)에 add 하고, 새로 만든 geometry·material·texture 는
 * own() 에 맡긴다. 방과 함께 다시 지어야 하는 것은 setRoom 안에서 만든다.
 * DOM 을 쓰지 않아 node 테스트가 그대로 가져온다. 보드 그림(캔버스)은 밖에서 만들어 준다(paintBoard).
 */
import {
  BoxGeometry, BufferGeometry, CircleGeometry, DataTexture, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, NearestFilter,
  NoBlending, PlaneGeometry, RepeatWrapping, RingGeometry, Scene, ShaderMaterial, Vector2,
} from 'three';
import type { Material, Texture } from 'three';
import { OFFICE_WALL_HEIGHT } from '../../../shared/officeLayout.ts';
import type { OfficeLayout, OfficeWallItem } from '../../../shared/officeLayout.ts';
import { officeRoomAt } from '../domain/officeGrid.ts';
import type { OfficeGrid } from '../domain/officeGrid.ts';
import { officeWalkerFrame } from '../domain/officeMove.ts';
import type { OfficeWalker } from '../domain/officeMove.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import { OFFICE_FLOOR_TILE_CELLS, officeFloorPixels, officeVentPixels, officeWallPixels, officeWallTones } from '../domain/officeRoomArt.ts';
import { OFFICE_FRAME_KEYS, buildOfficeFrames } from '../domain/officeSprite.ts';
import type { OfficeArt, OfficeFrameKey } from '../domain/officeSprite.ts';
import { officeColor } from './officeColor.ts';

export interface OfficeDisposable { dispose(): void }

export type OfficeBoardKind = 'whiteboard' | 'notice' | 'calendar';
/** 보드 한 장의 그림을 만든다. width·height 는 칸 단위. 돌려준 그림은 장면이 맡아 치운다. */
export type OfficeBoardPainter = (kind: OfficeBoardKind, width: number, height: number) => Texture;

export interface OfficePerson {
  mesh: Mesh;
  shadow: Mesh;
  textures: Record<OfficeFrameKey, DataTexture>;
  /** 지금 걸려 있는 그림의 이름. */
  frame: string;
}

const WALL_THICKNESS = 0.3;
const BOARD_FRAME = '#8a8c9a';
const MARK_SECONDS = 0.6;

/** 도트 그림판(위에서 아래로 적힌 줄)을 텍스처로 바꾼다. 가장 가까운 점 방식으로만 읽는다. */
export function officePixelTexture(px: OfficePixels, repeat = false): DataTexture {
  const { w, h } = px, row = w * 4, rows = new Uint8Array(w * h * 4);
  // DataTexture 는 아래 줄부터 읽으므로 줄 순서를 뒤집어 담는다.
  for (let y = 0; y < h; y++) rows.set(px.data.subarray(y * row, (y + 1) * row), (h - 1 - y) * row);
  const texture = new DataTexture(rows, w, h);
  texture.magFilter = NearestFilter; texture.minFilter = NearestFilter; texture.generateMipmaps = false;
  if (repeat) { texture.wrapS = RepeatWrapping; texture.wrapT = RepeatWrapping; }
  texture.needsUpdate = true;
  return texture;
}

// 도트 스프라이트: 화면을 향해 세우되, 가려짐은 '발밑에 똑바로 선 판'처럼 계산한다(그냥 세우면 뒤에 있는 의자 등받이가
// 사람을 가린다). rot 은 눕히거나 굴릴 때 쓴다. 색 변환은 넣지 않는다(officeColor.ts).
const SPRITE_VERTEX = [
  'uniform vec2 size; uniform float stretch; uniform float rot; varying vec2 vUv;',
  'void main() {',
  '  vUv = uv;',
  '  vec2 q = vec2(position.x * size.x, (position.y - 0.5) * size.y);',
  '  float c = cos(rot), s = sin(rot);',
  '  q = vec2(q.x * c - q.y * s, q.x * s + q.y * c) + vec2(0.0, 0.5 * size.y);',
  '  vec4 a = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
  '  vec4 bb = projectionMatrix * (a + vec4(q, 0.0, 0.0));',
  '  vec4 up = projectionMatrix * viewMatrix * modelMatrix * vec4(q.x, q.y * stretch, 0.0, 1.0);',
  '  gl_Position = vec4(bb.xy, up.z / up.w * bb.w, bb.w);',
  '}',
].join('\n');
const SPRITE_FRAGMENT = 'uniform sampler2D map; varying vec2 vUv;\nvoid main() { vec4 c = texture2D(map, vUv); if (c.a < 0.5) discard; gl_FragColor = c; }';

export class OfficeScene {
  /** 낮은 해상도로 그리는 도트 세계. */
  readonly world = new Scene();
  /** 화면 해상도 그대로 그리는 선명한 층(보드). */
  readonly sharp = new Scene();
  /** 사람처럼 움직이는 것들. world 안에 있다. */
  readonly actors = new Group();
  /** 세워 둔 도트 그림의 가려짐 계산에 쓰는 값. 카메라 기울기가 바뀌면 고친다(모든 스프라이트가 같이 쓴다). */
  readonly stretch = { value: 1.5 };

  private readonly paintBoard: OfficeBoardPainter;
  private readonly owned = new Set<OfficeDisposable>();
  private readonly roomWorld = new Group();
  private readonly roomSharp = new Group();
  private roomOwned: OfficeDisposable[] = [];
  private readonly spriteGeometry: PlaneGeometry;
  private readonly shadowGeometry: CircleGeometry;
  private readonly shadowMaterial: MeshBasicMaterial;
  private readonly punchMaterial: ShaderMaterial;
  private readonly mark: Mesh;
  private readonly markMaterial: MeshBasicMaterial;
  private markLeft = 0;
  private disposed = false;

  constructor(paintBoard: OfficeBoardPainter) {
    this.paintBoard = paintBoard;
    this.world.add(this.roomWorld, this.actors);
    this.sharp.add(this.roomSharp);
    this.spriteGeometry = this.own(new PlaneGeometry(1, 1));
    this.spriteGeometry.translate(0, 0.5, 0);
    this.shadowGeometry = this.own(new CircleGeometry(1, 16));
    this.shadowMaterial = this.own(new MeshBasicMaterial({ color: officeColor(0x000000), transparent: true, opacity: 0.22, depthWrite: false }));
    // 보드 자리를 투명하게 뚫는다. 섞지 않고 덮어써야 구멍이 된다.
    this.punchMaterial = this.own(new ShaderMaterial({
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
      blending: NoBlending,
    }));
    // 바닥을 눌러 정한 갈 곳 표시.
    this.markMaterial = this.own(new MeshBasicMaterial({ color: officeColor('#a29bfe'), transparent: true, opacity: 0, depthWrite: false }));
    this.mark = new Mesh(this.own(new RingGeometry(0.26, 0.4, 4, 1, Math.PI / 4)), this.markMaterial);
    this.mark.rotation.x = -Math.PI / 2; this.mark.visible = false;
    this.world.add(this.mark);
  }

  /** 새로 만든 geometry·material·texture 를 맡긴다. dispose() 때 함께 치운다. */
  own<T extends OfficeDisposable>(thing: T): T {
    this.owned.add(thing);
    return thing;
  }

  /** 방(바닥·벽·벽에 붙인 것)을 통째로 다시 짓는다. 앞서 지은 것은 치운다. */
  setRoom(grid: OfficeGrid, layout: Pick<OfficeLayout, 'wallItems'>): void {
    this.clearRoom();
    if (this.disposed) return;
    const own = <T extends OfficeDisposable>(thing: T): T => { this.roomOwned.push(thing); return thing; };
    const flat = new Map<string, MeshBasicMaterial>();
    const paint = (hex: string) => {
      let material = flat.get(hex);
      if (!material) { material = own(new MeshBasicMaterial({ color: officeColor(hex) })); flat.set(hex, material); }
      return material;
    };
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, faces: Material[]) => {
      const mesh = new Mesh(own(new BoxGeometry(w, h, d)), faces);
      mesh.position.set(x, y + h / 2, z);
      this.roomWorld.add(mesh);
      return mesh;
    };
    const x1 = grid.x0 + grid.w, z1 = grid.z0 + grid.d;

    // 바닥 아래의 어두운 받침. 남쪽 가장자리에서 앞면이 보인다.
    const baseSide = paint('#1c1822');
    box(grid.w + 0.6, 0.5, grid.d + 0.3, (grid.x0 + x1) / 2, -0.52, (grid.z0 + z1 - 0.3) / 2,
      [baseSide, baseSide, paint('#2a2430'), baseSide, paint('#221d28'), baseSide]);

    grid.rooms.forEach((room, index) => {
      // 바닥: 이 방의 칸을 줄마다 이어 붙인 네모들. 무늬는 사무실 전체 좌표에 맞춰 깔아서 네모가 나뉘어도 이어진다.
      const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
      const tile = OFFICE_FLOOR_TILE_CELLS;
      for (let cz = grid.z0; cz < z1; cz++) {
        for (let cx = grid.x0; cx < x1; cx++) {
          if (officeRoomAt(grid, cx, cz) !== index) continue;
          let end = cx + 1;
          while (end < x1 && officeRoomAt(grid, end, cz) === index) end++;
          const base = positions.length / 3;
          positions.push(cx, 0, cz, end, 0, cz, cx, 0, cz + 1, end, 0, cz + 1);
          // 무늬의 세로 기준은 맛보기의 방(깊이 11칸)과 같은 자리에 맞췄다.
          const north = (1 - cz) / tile, south = -cz / tile;
          uvs.push(cx / tile, north, end / tile, north, cx / tile, south, end / tile, south);
          indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
          cx = end - 1;
        }
      }
      if (positions.length) {
        const geometry = own(new BufferGeometry());
        geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
        geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
        geometry.setIndex(indices);
        const texture = own(officePixelTexture(officeFloorPixels(room.floor), true));
        this.roomWorld.add(new Mesh(geometry, own(new MeshBasicMaterial({ map: texture }))));
      }
    });

    // 벽: 계산된 벽 구간마다 상자 하나. 남쪽 바깥벽은 세우지 않는다(안이 가려진다 — 낮은 턱은 공간 편집 PR 에서).
    const wallFront = new Map<number, MeshBasicMaterial>();
    const frontOf = (room: number) => {
      let material = wallFront.get(room);
      if (!material) {
        material = own(new MeshBasicMaterial({ map: own(officePixelTexture(officeWallPixels(grid.rooms[room].wall))) }));
        wallFront.set(room, material);
      }
      return material;
    };
    for (const run of grid.walls) {
      const tones = officeWallTones(grid.rooms[run.room].wall), top = paint(tones.top), side = paint(tones.side), inner = paint(tones.inner);
      const length = run.to - run.from, middle = (run.from + run.to) / 2, outer = run.other < 0, h = OFFICE_WALL_HEIGHT, t = WALL_THICKNESS;
      if (run.side === 'N') {
        // 바깥벽은 바닥 밖에 서고 양 끝을 옆벽 두께만큼 늘려 모서리를 메운다. 방 사이 벽은 경계선 위에 선다.
        box(length + (outer ? 2 * t : 0), h, t, middle, 0, run.line - (outer ? t / 2 : 0), [side, side, top, side, frontOf(run.room), side]);
      } else if (run.side === 'W') {
        box(t, h, length, run.line - (outer ? t / 2 : 0), 0, middle, [inner, side, top, side, side, side]);
      } else if (run.side === 'E' && outer) {
        box(t, h, length, run.line + t / 2, 0, middle, [side, inner, top, side, side, side]);
      }
    }

    // 벽에 붙인 것. 지금은 카메라를 마주 보는 북쪽 벽의 것만 그린다.
    const sun = own(new MeshBasicMaterial({ color: officeColor(0xfff1c4), transparent: true, opacity: 0.1, depthWrite: false }));
    for (const item of layout.wallItems) {
      if (item.side !== 'N') continue;
      const room = officeRoomAt(grid, Math.floor((item.from + item.to) / 2), item.line);
      if (room < 0) continue;
      if (item.kind === 'window' || item.kind === 'terrace') this.addVent(item, grid.rooms[room].wall, sun, own);
      else if (item.kind !== 'door') this.addBoard(item, item.kind, paint, own);
    }
  }

  private addVent(item: OfficeWallItem, wall: string, sun: MeshBasicMaterial, own: <T extends OfficeDisposable>(thing: T) => T): void {
    const w = item.to - item.from, h = item.y1 - item.y0, cx = (item.from + item.to) / 2, kind = item.kind === 'window' ? 'window' : 'terrace';
    const material = own(new MeshBasicMaterial({ map: own(officePixelTexture(officeVentPixels(kind, wall, w, h))) }));
    const mesh = new Mesh(own(new PlaneGeometry(w, h)), material);
    mesh.position.set(cx, (item.y0 + item.y1) / 2, item.line + 0.02);
    this.roomWorld.add(mesh);
    // 창과 문 앞 바닥에 드는 옅은 햇빛.
    const patch = new Mesh(own(new PlaneGeometry(kind === 'window' ? w : 2, 2.4)), sun);
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(kind === 'window' ? cx : cx + 0.3, 0.008, item.line + (kind === 'window' ? 2.3 : 1.5));
    this.roomWorld.add(patch);
  }

  private addBoard(item: OfficeWallItem, kind: OfficeBoardKind, paint: (hex: string) => MeshBasicMaterial, own: <T extends OfficeDisposable>(thing: T) => T): void {
    const w = item.to - item.from, h = item.y1 - item.y0, cx = (item.from + item.to) / 2, cy = (item.y0 + item.y1) / 2, z = item.line;
    // 도트 세계: 테두리 상자와, 그림 자리의 구멍.
    const frameSide = paint('#6f7180'), frameFront = paint(BOARD_FRAME);
    const frame = new Mesh(own(new BoxGeometry(w + 0.2, h + 0.2, 0.05)), [frameSide, frameSide, paint('#9a9cab'), frameSide, frameFront, frameSide]);
    frame.position.set(cx, cy, z + 0.025);
    const inner = own(new PlaneGeometry(w, h));
    const hole = new Mesh(inner, this.punchMaterial);
    hole.position.set(cx, cy, z + 0.06);
    this.roomWorld.add(frame, hole);
    // 선명한 층: 구멍 가장자리의 어긋남을 가리는 한 가지 색의 두꺼운 테두리와, 그 위의 그림.
    const rim = new Mesh(own(new PlaneGeometry(w + 0.2, h + 0.2)), own(new MeshBasicMaterial({ color: officeColor(BOARD_FRAME), depthTest: false })));
    rim.position.set(cx, cy, z + 0.05);
    const picture = new Mesh(inner, own(new MeshBasicMaterial({ map: own(this.paintBoard(kind, w, h)), depthTest: false })));
    picture.position.set(cx, cy, z + 0.06); picture.renderOrder = 1;
    this.roomSharp.add(rim, picture);
  }

  private clearRoom(): void {
    this.roomWorld.clear();
    this.roomSharp.clear();
    for (const thing of this.roomOwned) thing.dispose();
    this.roomOwned = [];
  }

  /** 사람 한 명을 세운다. 서 있는 그림 네 장에서 걷는 그림까지 열두 장을 만들어 둔다. */
  addPerson(art: OfficeArt): OfficePerson {
    const frames = buildOfficeFrames(art), textures = {} as Record<OfficeFrameKey, DataTexture>;
    for (const key of OFFICE_FRAME_KEYS) textures[key] = this.own(officePixelTexture(frames[key]));
    const material = this.own(new ShaderMaterial({
      uniforms: { map: { value: textures.D0 }, size: { value: new Vector2(1, 1.5) }, stretch: this.stretch, rot: { value: 0 } },
      vertexShader: SPRITE_VERTEX, fragmentShader: SPRITE_FRAGMENT,
    }));
    const mesh = new Mesh(this.spriteGeometry, material);
    mesh.frustumCulled = false;
    const shadow = new Mesh(this.shadowGeometry, this.shadowMaterial);
    shadow.rotation.x = -Math.PI / 2; shadow.scale.set(0.3, 0.3 * 0.75, 1);
    this.actors.add(shadow, mesh);
    return { mesh, shadow, textures, frame: 'D0' };
  }

  /** 사람을 계산된 자리에 놓고, 보는 쪽과 걷는 장면에 맞는 그림으로 바꾼다. */
  placePerson(person: OfficePerson, walker: Pick<OfficeWalker, 'x' | 'z' | 'dir' | 'moving' | 'walkT'>): void {
    const frame = officeWalkerFrame(walker) as OfficeFrameKey;
    if (frame !== person.frame) {
      (person.mesh.material as ShaderMaterial).uniforms.map.value = person.textures[frame];
      person.frame = frame;
    }
    person.mesh.position.set(walker.x, 0, walker.z);
    person.shadow.position.set(walker.x, 0.02, walker.z);
  }

  /** 갈 곳 표시를 띄운다. */
  showMark(x: number, z: number): void {
    this.mark.position.set(x, 0.03, z);
    this.mark.visible = true;
    this.markLeft = MARK_SECONDS;
    this.markMaterial.opacity = 1;
  }

  /** 갈 곳 표시를 dt 초만큼 옅게 한다. still 이면 옅어지지 않고 있다가 사라진다. 아직 보이는 중이면 true. */
  stepMark(dt: number, still: boolean): boolean {
    if (this.markLeft <= 0) return false;
    this.markLeft -= dt;
    this.mark.visible = this.markLeft > 0;
    this.markMaterial.opacity = still ? 1 : Math.max(0, this.markLeft / MARK_SECONDS);
    return this.markLeft > 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearRoom();
    this.world.clear();
    this.sharp.clear();
    this.actors.clear();
    for (const thing of this.owned) thing.dispose();
    this.owned.clear();
  }
}
