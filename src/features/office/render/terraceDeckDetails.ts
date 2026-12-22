import {
  BoxGeometry, BufferGeometry, DataTexture, DoubleSide, Float32BufferAttribute, Group,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, NearestFilter, NearestMipmapLinearFilter,
  RepeatWrapping, Vector3,
} from 'three';
import type { Object3D } from 'three';
import { OFFICE_TEXEL, type OfficeRoom, type OfficeWallItem, type OfficeWallSkin } from '../../../shared/officeLayout.ts';
import type { OfficeGrid } from '../domain/officeGrid.ts';
import { officeSpaceOfRoom, officeSpaceOutdoor, type OfficeSpaces } from '../domain/officeSpaces.ts';
import { OFFICE_RAIL_HEIGHT } from '../domain/officeWallSkins.ts';
import { officeWallPlan } from '../domain/officeWalls.ts';
import { officeColor } from './officeColor.ts';
import { OFFICE_OVER_LAYER } from './officeDeskFine.ts';

// 판재 하나는 1/4칸. 길이 이음은 줄마다 엇갈리고 홈과 나뭇결은 멀어지면 밉맵으로 잦아든다.
function boards(room: OfficeRoom, map: DataTexture) {
  const w = 256, h = 128, pixels = new Uint8ClampedArray(w * h * 4);
  const base = officeColor(room.floor).lerp(officeColor('#b29d87'), .36);
  let seed = 471;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let row = 0; row < h; row += 8) {
    const seam = Math.floor(random() * w), tone = random() * 13 - 6;
    for (let j = 0; j < 8; j++) {
      const grain = random() * 6 - 3;
      let streak = 0;
      for (let x = 0; x < w; x++) {
        const dx = (x + seam) % w, off = ((row + j) * w + x) * 4;
        if (random() < .077) streak = random() * 8 - 4;
        const fastener = (dx === 3 || dx === w - 3) && (j === 2 || j === 6);
        const d = tone + grain + streak + random() * 6 - 3 + (!j ? -39 : !dx ? -24 : fastener ? -29 : j === 1 ? 9 : 0);
        pixels[off] = base.r * 255 + d;
        pixels[off + 1] = base.g * 255 + d;
        pixels[off + 2] = base.b * 255 + d;
        pixels[off + 3] = 255;
      }
    }
  }
  const texture = new DataTexture(new Uint8Array(pixels.buffer), w, h);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestMipmapLinearFilter;
  texture.generateMipmaps = true;
  // 원본의 UV는 월드 좌표를 무늬의 칸 수로 나눠 둔 값이다. 방향을 돌려도 널이 돌아가지 않는다.
  texture.repeat.set(map.image.width / w, map.image.height / h);
  if (!room.pattern || room.pattern.kind === 'wood') texture.offset.y = -OFFICE_TEXEL / h;
  texture.needsUpdate = true;
  return texture;
}

/** 기본 사무실의 난간·바닥 자리를 그대로 사용한다. 내려가는 벽에는 턱 높이 이내의 창틀만 붙인다.
 * view=null 이면 일반 난간과 바닥으로 돌아간다. 방을 다시 짓거나 다른 공간을 볼 때만 작업한다. */
export class TerraceDeckDetails {
  private readonly group = new Group();
  private readonly undo: (() => void)[] = [];
  private revision = -1;
  private view: number | null = null;
  private rooms?: readonly OfficeRoom[];

  sync(world: Object3D, grid: OfficeGrid, spaces: OfficeSpaces, view: number | null,
    items: readonly OfficeWallItem[], skins: readonly OfficeWallSkin[] | undefined, revision: number) {
    if (view === null || !officeSpaceOutdoor(view)) {
      if (this.view !== null) this.dispose();
      return;
    }
    if (this.group.parent === world && this.revision === revision && this.view === view && this.rooms === grid.rooms) return;
    this.dispose();
    this.revision = revision;
    this.rooms = grid.rooms;
    this.view = view;
    const transforms: Matrix4[] = [], tints: string[] = [];
    const positions: number[] = [], colors: number[] = [];
    const line = (flat: boolean, from: number, to: number, across: number, y: number, h: number, depth: number, hex: string) => {
      if (to - from < .001) return;
      const length = to - from, mid = (from + to) / 2;
      transforms.push(new Matrix4().makeScale(flat ? length : depth, h, flat ? depth : length)
        .setPosition(flat ? mid : across, y + h / 2, flat ? across : mid));
      tints.push(hex);
    };
    const pane = (flat: boolean, x: number, end: number, z: number, index: number) => {
      const point = (t: number, y: number, shine: boolean) => {
        positions.push(flat ? t : z, y, flat ? z : t);
        if (shine) colors.push(.88, .95, .93, .19);
        else if (y > .5) colors.push(.71, .87, .86, index % 3 ? .16 : .2);
        else colors.push(.27, .46, .47, .32);
      };
      const band = (a: number, b: number, shift: number, shine: boolean) => {
        const y = OFFICE_RAIL_HEIGHT - .061;
        point(a, .081, shine); point(b, .081, shine); point(b + shift, y, shine);
        point(a, .081, shine); point(b + shift, y, shine); point(a + shift, y, shine);
      };
      band(x, end, 0, false);
      if (index % 3 !== 1 && end - x > .86) {
        const p = x + (index % 2 === 1 ? .14 : .32);
        band(p, p + .081, .26, true);
        band(p + .14, p + .167, .26, true);
      }
    };
    // 모서리는 보는 방향에 따라 두 벽 중 하나가 전부 차지한다. 유리의 중심선을 꼭짓점에서 맞춘다.
    const rails: { flat: boolean; start: number; end: number; across: number }[] = [];
    const joints = new Map<string, number>();
    const joint = (flat: boolean, at: number, across: number) =>
      [flat, Math.round(at), Math.round(across)].join('/');
    const rail = (mesh: Mesh<BoxGeometry>) => {
      // OfficeScene은 90도씩 돌린 좌표로 방을 다시 짓는다. 회전된 실제 끝점을 읽어 모서리까지 맞춘다.
      mesh.updateWorldMatrix(true, false);
      const { width, depth } = mesh.geometry.parameters;
      const alongX = Array.isArray(mesh.material) ? mesh.material[4].alphaTest > 0 : width >= depth;
      const a = new Vector3(alongX ? width / 2 : 0, 0, alongX ? 0 : depth / 2);
      const b = a.clone().negate().applyMatrix4(mesh.matrixWorld);
      a.applyMatrix4(mesh.matrixWorld);
      const flat = Math.abs(a.x - b.x) > Math.abs(a.z - b.z);
      const start = flat ? Math.min(a.x, b.x) : Math.min(a.z, b.z);
      const end = flat ? Math.max(a.x, b.x) : Math.max(a.z, b.z);
      const across = flat ? a.z : a.x;
      rails.push({ flat, start, end, across });
      joints.set(joint(flat, start, across), across);
      joints.set(joint(flat, end, across), across);
      mesh.visible = false;
      this.undo.push(() => { mesh.visible = true; });
    };
    const frameRail = (flat: boolean, a: number, b: number, across: number) => {
      const start = joints.get(joint(!flat, across, a)) ?? a;
      const end = joints.get(joint(!flat, across, b)) ?? b;
      const top = OFFICE_RAIL_HEIGHT;
      line(flat, start, end, across, 0, .089, .29, '#475559');
      line(flat, start, end, across, .089, .028, .18, '#8c9b93');
      line(flat, start, end, across, top - .069, .033, .071, '#556c69');
      line(flat, start, end, across, top - .036, .022, .097, '#b0bbae');
      line(flat, start, end, across, top - .014, .014, .103, '#dfe4d9');
      let prev = start, i = 0;
      const post = (x: number) => {
        line(flat, Math.max(start, x - .027), Math.min(end, x + .027), across, .085, top - .15, .073, '#445359');
        line(flat, Math.max(start, x - .064), Math.min(end, x + .064), across, .115, .068, .105, '#839392');
      };
      post(start + .027);
      for (let p = 2 * Math.ceil((start + .35) / 2); p < end - .35; p += 2) {
        pane(flat, prev, p, across, i++);
        post(p);
        prev = p;
      }
      pane(flat, prev, end, across, i);
      post(end - .027);
      // 긴 난간 끝에서만 콘크리트 모서리가 보인다. 상부는 시야를 위해 잘라내고
      // 기존 외벽 두께와 높이 안에 폼타이, 타설 줄눈, 금속 덮개를 배치한다.
      if (!flat || end - start < 4) return;
      for (const [corner, dir] of [[start, 1], [end, -1]]) {
        if (!joints.has(joint(false, across, corner))) continue;
        const x = corner + dir * .225;
        const pier = (y: number, h: number, w: number, depth: number, color: string) =>
          line(flat, x - w / 2, x + w / 2, across, y, h, depth, color);
        pier(.103,.707,.374,.257,'#b4ab9a');
        pier(.064,.093,.39,.275,'#756e65');
        pier(.16,.032,.381,.263,'#958d7e');
        pier(.47,.018,.379,.268,'#7b736a');
        pier(.49,.011,.378,.262,'#d9d3c1');
        pier(.795,.038,.395,.269,'#6c706b');
        pier(.833,.037,.407,.283,'#c7c3b6');
        for (const dx of [-.099,.099]) for (const y of [.31,.617]) {
          line(flat, x + dx - .018, x + dx + .018, across, y, .036, .268, '#69645b');
        }
        line(flat, x - .174, x - .143, across, .199, .588, .26, '#d5ccba');
      }
    };

    world.traverseVisible(node => {
      if (!(node instanceof Mesh)) return;
      if (node.userData.terraceRail && node.geometry instanceof BoxGeometry) rail(node);
      const index = node.userData.terraceFloor;
      if (typeof index !== 'number' || officeSpaceOfRoom(spaces, index) !== view) return;
      const room = grid.rooms[index], material = node.material;
      // 기본 사무실은 deck 무늬를 명시한다. 사용자가 따로 고른 색·규격이나 다른 무늬는 덮지 않는다.
      const pattern = room.pattern;
      if (pattern && ((pattern.kind !== 'deck' && pattern.kind !== 'wood') ||
        pattern.second !== undefined || pattern.size !== undefined)) return;
      if (!(material instanceof MeshBasicMaterial) || !(material.map instanceof DataTexture)) return;
      const old = material.map, next = boards(room, old);
      material.map = next;
      this.undo.push(() => {
        if (material.map === next) material.map = old;
        next.dispose();
      });
    });
    for (const { flat, start, end, across } of rails) frameRail(flat, start, end, across);
    // 문·창문·난간을 피하고 실내를 향한 유리 또는 외벽의 테라스 면에만 하부 레일을 넣는다.
    for (const p of officeWallPlan(grid, items, skins).pieces) {
      const facing = officeSpaceOfRoom(spaces, p.run.room) === view;
      const back = !p.outer && officeSpaceOfRoom(spaces, p.run.other) === view;
      if (facing === back) continue;
      const flat = p.alongX;
      const sign = (p.run.side === 'N' || p.run.side === 'W' ? 1 : -1) * (facing ? 1 : -1);
      const surface = p.across + sign * p.thick / 2;
      const omit = [...p.skins.filter(s => s.kind === 'rail'), ...items.filter(item => item.line === p.run.line &&
        (item.side === 'N' || item.side === 'S') === flat)].sort((a, b) => a.from - b.from);
      const sill = (a: number, b: number) => {
        if (b - a < .35) return;
        line(flat, a, b, p.across, .338, .026, .29, '#343e43');
        line(flat, a, b, p.across + sign * .087, .364, .017, .051, '#869391');
        line(flat, a, b, p.across - sign * .069, .364, .015, .026, '#667575');
        line(flat, a, b, surface + sign * .009, .014, .317, .021, '#435057');
        for (let t = a + .045; t < b - .045; t += 1.38) {
          line(flat, t - .041, t + .041, surface + sign * .018, 0, .357, .049, '#252c34');
          line(flat, t + .065, Math.min(t + .139, b), surface + sign * .024, .07, .233, .012, '#7a898b');
          if (b - t > .77) {
            line(flat, t + .18, Math.min(t + 1.289, b), surface + sign * .019, .184, .061, .024, '#576b6f');
            line(flat, t + .202, t + .445, surface + sign * .027, .251, .027, .015, '#849794');
          }
        }
      };
      let at = p.a;
      for (const gap of omit) {
        if (gap.to <= at || gap.from >= p.b) continue;
        sill(at, gap.from);
        at = gap.to;
      }
      sill(at, p.b);
    }

    if (transforms.length) {
      const unit = new BoxGeometry(), material = new MeshBasicMaterial();
      const frame = new InstancedMesh(unit, material, transforms.length);
      transforms.forEach((t, i) => {
        frame.setMatrixAt(i, t);
        frame.setColorAt(i, officeColor(tints[i]));
      });
      this.group.add(frame);
      this.undo.push(() => { frame.dispose(); unit.dispose(); material.dispose(); });
    }
    if (positions.length) {
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
      geo.setAttribute('color', new Float32BufferAttribute(colors, 4));
      const glass = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, transparent: true, depthWrite: false });
      glass.forceSinglePass = true;
      const panels = new Mesh(geo, glass);
      panels.layers.enable(OFFICE_OVER_LAYER);
      panels.renderOrder = 2;
      this.group.add(panels);
      this.undo.push(() => { geo.dispose(); glass.dispose(); });
    }
    this.group.name = 'seogyo-terrace-details';
    world.add(this.group);
  }

  dispose() {
    this.group.removeFromParent();
    this.group.clear();
    for (const undo of this.undo) undo();
    this.undo.length = 0;
    this.view = null;
    this.rooms = undefined;
  }
}
