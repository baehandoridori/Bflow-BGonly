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
 *
 * 가구: setProps 가 목록을 통째로 다시 짓는다(모양·재질은 OfficeFurnitureKit 이 기억해 두고 돌려 쓴다). 길을 막는 가구는
 * world 에, 세워 둔 그림(화분)은 사람과 같은 actors 에 들어간다. 꾸미기 모드의 격자·놓일 자리 미리 보기(ghost)·표시 네모
 * (highlight)도 여기서 쥔다.
 */
import {
  BoxGeometry, BufferGeometry, CircleGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, NoBlending, PlaneGeometry,
  RingGeometry, Scene, ShaderMaterial,
} from 'three';
import type { DataTexture, Material, Texture } from 'three';
import { OFFICE_WALL_HEIGHT } from '../../../shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp, OfficeWallItem } from '../../../shared/officeLayout.ts';
import { officeFurniture } from '../domain/officeFurniture.ts';
import { officeGridPixels } from '../domain/officeFurnitureArt.ts';
import { officeRoomAt } from '../domain/officeGrid.ts';
import type { OfficeGrid, OfficeSolid } from '../domain/officeGrid.ts';
import { officeWalkerFrame } from '../domain/officeMove.ts';
import type { OfficeWalker } from '../domain/officeMove.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import { OFFICE_FLOOR_TILE_CELLS, officeFloorPixels, officeVentPixels, officeWallPixels, officeWallTones } from '../domain/officeRoomArt.ts';
import { OFFICE_FRAME_KEYS, buildOfficeFrames } from '../domain/officeSprite.ts';
import type { OfficeArt, OfficeFrameKey } from '../domain/officeSprite.ts';
import { officeColor } from './officeColor.ts';
import { OfficeFurnitureKit, buildOfficeProp } from './officeFurnitureMesh.ts';
import { officePixelTexture, officeSpriteMaterial } from './officeTexture.ts';

export { officePixelTexture };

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
/** 꾸미기 격자의 높이. 햇빛 조각(0.008)과 러그(0.011~)보다 위다. */
const GRID_Y = 0.026;
/** 앉은 사람을 낮추는 높이(칸). */
const SEATED_DROP = -0.2;
const BOARD_FRAME = '#8a8c9a';
const MARK_SECONDS = 0.6;

/** 놓을 수 있는 자리의 표시색과 놓을 수 없는 자리의 표시색. */
const HIGHLIGHT_OK = '#a29bfe', HIGHLIGHT_BAD = '#e0675a';
/** 놓으려는 것(미리 보기)을 바닥에서 살짝 띄우는 높이. */
const GHOST_LIFT = 0.02;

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
  private readonly kit: OfficeFurnitureKit;
  /** 길을 막는 가구와 러그. */
  private readonly propWorld = new Group();
  /** 세워 둔 그림인 가구(화분). 사람과 같은 방식으로 가려진다. */
  private readonly propActors = new Group();
  private readonly propGroups = new Map<string, Group>();
  /** 놓으려는 것의 미리 보기. */
  private readonly ghost = new Group();
  private readonly highlight: Mesh;
  private readonly highlightMaterial: MeshBasicMaterial;
  private gridMesh: Mesh | null = null;
  private gridOn = false;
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
    this.kit = new OfficeFurnitureKit({
      own: (thing) => this.own(thing), spriteGeometry: this.spriteGeometry, shadowGeometry: this.shadowGeometry,
      shadowMaterial: this.shadowMaterial, stretch: this.stretch,
    });
    this.ghost.visible = false;
    this.world.add(this.propWorld, this.ghost);
    this.actors.add(this.propActors);
    // 꾸미기 모드에서 고른 가구·놓일 자리를 덮는 반투명한 네모. 늘 맨 위에 보인다.
    this.highlightMaterial = this.own(new MeshBasicMaterial({ color: officeColor(HIGHLIGHT_OK), transparent: true, opacity: 0.38, depthWrite: false, depthTest: false }));
    this.highlight = new Mesh(this.own(new PlaneGeometry(1, 1)), this.highlightMaterial);
    this.highlight.rotation.x = -Math.PI / 2; this.highlight.visible = false; this.highlight.renderOrder = 5;
    this.world.add(this.highlight);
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
    const gridPositions: number[] = [], gridUvs: number[] = [];

    // 바닥 아래의 어두운 받침. 남쪽 가장자리에서 앞면이 보인다.
    const baseSide = paint('#1c1822');
    box(grid.w + 0.6, 0.5, grid.d + 0.3, (grid.x0 + x1) / 2, -0.52, (grid.z0 + z1 - 0.3) / 2,
      [baseSide, baseSide, paint('#2a2430'), baseSide, paint('#221d28'), baseSide]);

    grid.rooms.forEach((room, index) => {
      // 바닥: 이 방의 칸을 줄마다 이어 붙인 네모들. 무늬는 사무실 전체 좌표에 맞춰 깔아서 네모가 나뉘어도 이어진다.
      const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
      const lines: number[] = [], lineUvs: number[] = [];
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
          // 꾸미기 격자: 같은 네모를 바닥 바로 위에. 무늬 한 장이 한 칸이다.
          lines.push(cx, GRID_Y, cz, end, GRID_Y, cz, cx, GRID_Y, cz + 1, end, GRID_Y, cz + 1);
          lineUvs.push(cx, 1 - cz, end, 1 - cz, cx, -cz, end, -cz);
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
        gridPositions.push(...lines); gridUvs.push(...lineUvs);
      }
    });
    if (gridPositions.length) {
      const geometry = own(new BufferGeometry()), indices: number[] = [];
      geometry.setAttribute('position', new Float32BufferAttribute(gridPositions, 3));
      geometry.setAttribute('uv', new Float32BufferAttribute(gridUvs, 2));
      for (let base = 0; base < gridPositions.length / 3; base += 4) indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      geometry.setIndex(indices);
      const material = own(new MeshBasicMaterial({ map: own(officePixelTexture(officeGridPixels(), true)), transparent: true, depthWrite: false }));
      this.gridMesh = new Mesh(geometry, material);
      this.gridMesh.visible = this.gridOn;
      this.roomWorld.add(this.gridMesh);
    }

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
    this.gridMesh = null;
    for (const thing of this.roomOwned) thing.dispose();
    this.roomOwned = [];
  }

  /** 사람 한 명을 세운다. 서 있는 그림 네 장에서 걷는 그림까지 열두 장을 만들어 둔다. */
  addPerson(art: OfficeArt): OfficePerson {
    const frames = buildOfficeFrames(art), textures = {} as Record<OfficeFrameKey, DataTexture>;
    for (const key of OFFICE_FRAME_KEYS) textures[key] = this.own(officePixelTexture(frames[key]));
    const material = this.own(officeSpriteMaterial(textures.D0, 1, 1.5, this.stretch));
    const mesh = new Mesh(this.spriteGeometry, material);
    mesh.frustumCulled = false;
    const shadow = new Mesh(this.shadowGeometry, this.shadowMaterial);
    shadow.rotation.x = -Math.PI / 2; shadow.scale.set(0.3, 0.3 * 0.75, 1);
    this.actors.add(shadow, mesh);
    return { mesh, shadow, textures, frame: 'D0' };
  }

  /**
   * 사람을 계산된 자리에 놓고, 보는 쪽과 걷는 장면에 맞는 그림으로 바꾼다.
   * seated 면 의자에 앉은 모습: 몸을 조금 낮추고 발밑 그림자를 감춘다(앉은 그림은 캐릭터 PR 에서 따로 그린다).
   */
  placePerson(person: OfficePerson, walker: Pick<OfficeWalker, 'x' | 'z' | 'dir' | 'moving' | 'walkT'>, seated = false): void {
    const frame = officeWalkerFrame(walker) as OfficeFrameKey;
    if (frame !== person.frame) {
      (person.mesh.material as ShaderMaterial).uniforms.map.value = person.textures[frame];
      person.frame = frame;
    }
    person.mesh.position.set(walker.x, seated ? SEATED_DROP : 0, walker.z);
    person.shadow.position.set(walker.x, 0.02, walker.z);
    person.shadow.visible = !seated;
  }

  /** 가구를 통째로 다시 짓는다. 모르는 종류는 건너뛴다. 바닥 장식(러그)은 나중에 놓은 것이 위로 오게 조금씩 띄운다. */
  setProps(props: readonly OfficeProp[]): void {
    this.propWorld.clear();
    this.propActors.clear();
    this.propGroups.clear();
    if (this.disposed) return;
    let flats = 0;
    for (const prop of props) {
      const template = officeFurniture(prop.kind);
      if (!template) continue;
      // 띄우는 높이는 격자(GRID_Y)보다 낮게 묶는다: 러그가 아주 많아도 바닥에서 떠 보이지 않는다.
      const group = buildOfficeProp(this.kit, prop, template.upright ? this.propActors : this.propWorld, template.solid === null ? Math.min(flats++, 20) * 0.0006 : 0);
      if (group) this.propGroups.set(prop.id, group);
    }
  }

  /** 끄는 동안: 가구 하나만 (차지한 네모의 가운데가) 이 자리에 오게 옮긴다. 다시 짓지 않는다. */
  movePropTo(id: string, centerX: number, centerZ: number): void {
    this.propGroups.get(id)?.position.set(centerX, 0, centerZ);
  }

  /** 놓으려는 것의 미리 보기를 짓는다. parts 의 자리는 묶음의 북서쪽 모서리가 (0, 0) 이다. null 이면 치운다. */
  setGhost(parts: ReadonlyArray<Pick<OfficeProp, 'kind' | 'x' | 'z' | 'rot' | 'tint'>> | null): void {
    this.ghost.clear();
    this.ghost.visible = false;
    if (this.disposed || !parts) return;
    for (const part of parts) buildOfficeProp(this.kit, part, this.ghost, GHOST_LIFT);
  }

  /** 미리 보기를 묶음의 북서쪽 모서리가 이 자리에 오게 놓는다. null 이면 감춘다. */
  placeGhost(origin: { x: number; z: number } | null): void {
    this.ghost.visible = !!origin && this.ghost.children.length > 0;
    if (origin) this.ghost.position.set(origin.x, 0, origin.z);
  }

  /** 고른 가구나 놓일 자리를 덮는 네모. ok 가 아니면 빨갛게(놓을 수 없는 자리). null 이면 감춘다. */
  setHighlight(box: OfficeSolid | null, ok = true): void {
    this.highlight.visible = !!box && !this.disposed;
    if (!box) return;
    this.highlight.scale.set(box.x1 - box.x0, box.z1 - box.z0, 1);
    this.highlight.position.set((box.x0 + box.x1) / 2, 0.04, (box.z0 + box.z1) / 2);
    this.highlightMaterial.color.copy(officeColor(ok ? HIGHLIGHT_OK : HIGHLIGHT_BAD));
  }

  /** 꾸미기 격자를 보이거나 감춘다. 방을 다시 지어도 그대로 간다. */
  setGridVisible(on: boolean): void {
    this.gridOn = on;
    if (this.gridMesh) this.gridMesh.visible = on;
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
    this.propWorld.clear();
    this.propActors.clear();
    this.propGroups.clear();
    this.ghost.clear();
    this.world.clear();
    this.sharp.clear();
    this.actors.clear();
    for (const thing of this.owned) thing.dispose();
    this.owned.clear();
  }
}
