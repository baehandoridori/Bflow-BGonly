import {
  BufferGeometry, DataTexture, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial,
  NearestFilter, RepeatWrapping, Vector3,
} from 'three';
import { campus } from './terraceHongmun.ts';
import { officeColor } from './officeColor.ts';
import type { TerraceTone } from './terraceSky.js';

// 각 나무의 밑동과 크기. 경사로 뒤쪽은 양옆의 높이 2.335인 녹지 안에 심는다.
const trees = [
  [-18.5, 10, .92], [-16, 11.4, 1.16], [-13.9, 9.6, .97], [-8.8, 11.7, 1.02],
  [-16.4, -8.57, .86], [-13.85, -9.78, 1], [-10.5, -10, .81], [-8.2, -8.8, .77],
  [18.87, -8.84, 1.14], [19.2, -7.52, .99], [15.83, -7.95, .83], [18.6, 8.2, .92], [19.25, 11.45, 1.14],
] as const;
const bark = ['#463637', '#755041', '#956547'];
const evergreen = ['#193837', '#255342', '#39704a', '#638a49', '#93aa5b'];
const summer = ['#1d423a', '#335e40', '#558041', '#7ea34c', '#a5bb64'];
const autumn = ['#533535', '#8a4130', '#b85f33', '#d48d42', '#eeb04f'];
const spring = ['#335642', '#608447', '#81a552', '#cada8a', '#f5c3b7'];

/** 홍문관 진입부와 교내 언덕의 소나무. 바람에 굽은 가지 끝이 바로 잎 무리의 안쪽이다.
 * 면의 방향으로 명암을 나누고 잎의 잘게 갈라진 색은 작은 반복 무늬로 찍는다. */
export function createPines(cx: number, farZ: number, ground: number) {
  const group = new Group();
  group.name = 'hongmun-pines';
  group.position.set(cx + campus.x, ground, farZ + campus.z);
  group.rotation.y = campus.yaw;
  const xyz: number[] = [], pigment: number[] = [], uv: number[] = [];
  let seed = 17401;
  function rnd() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function face(a: Vector3, b: Vector3, c: Vector3, index: number) {
    for (const v of [a, b, c]) {
      xyz.push(v.x, v.y, v.z);
      pigment.push(index);
      uv.push((v.x + .56 * v.z) * .68, (v.y - .72 * v.z) * .84);
    }
  }
  function offset(origin: Vector3, angle: number, length: number, rise: number) {
    return new Vector3(origin.x + Math.cos(angle) * length, origin.y + rise, origin.z + Math.sin(angle) * length);
  }
  // 두 끝을 잇고 위로 갈수록 가늘어지는 줄기. 마디에서 겹치도록 반지름의 일부만큼 늘린다.
  function shoot(a: Vector3, b: Vector3, r0: number, r1: number, n = 3) {
    const axis = b.clone().sub(a).normalize();
    const side = new Vector3(1, 0, 0);
    if (Math.abs(axis.x) > .91) side.set(0, 0, 1);
    side.cross(axis).normalize();
    const other = side.clone().cross(axis);
    const p = a.clone().addScaledVector(axis, -r0 * .52);
    const q = b.clone().addScaledVector(axis, r1 * .62);
    const lower: Vector3[] = [], upper: Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const t = i * 2 * Math.PI / n;
      const normal = side.clone().multiplyScalar(Math.cos(t)).addScaledVector(other, Math.sin(t));
      lower.push(p.clone().addScaledVector(normal, r0));
      upper.push(q.clone().addScaledVector(normal, r1));
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const k = i % 3;
      face(lower[i], upper[i], lower[j], k);
      face(upper[i], upper[j], lower[j], k);
    }
  }

  // 그늘진 밑면과 가장자리의 들쭉날쭉한 두 단. 잔가지와 관목은 더 작은 면으로 합친다.
  function tuft(at: Vector3, r: number, h: number, bush: boolean, small = false) {
    const n = small ? 6 : 9, base = bush ? 8 : 3, angle = rnd() * Math.PI;
    const foot = offset(at, angle, r * .08, -h * .37);
    const tip = offset(at, angle + .69, r * .19, h * .78);
    const edge: Vector3[] = [], upper: Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const t = angle + i * Math.PI * 2 / n, reach = r * (.77 + rnd() * .37);
      edge.push(offset(at, t, reach, h * (rnd() * .32 - .19)));
      upper.push(offset(at, t + .07, reach * (.52 + rnd() * .32), h * (.23 + rnd() * .32)));
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const light = edge[i].x < at.x ? 1 : 0;
      face(foot, edge[i], edge[j], base);
      if (small) {
        face(tip, edge[j], edge[i], base + 1 + light + (rnd() < .41 ? 2 : 0));
      } else {
        face(edge[i], upper[i], edge[j], base + 1 + light);
        face(upper[i], upper[j], edge[j], base + 1 + (rnd() < .42 ? 1 : 0) + light);
        face(tip, upper[j], upper[i], base + 3 + (rnd() < .42 ? 1 : 0));
      }
    }
  }

  for (const [i, [x, z, r]] of trees.entries()) {
    const groundY = x < 0 ? .036 : 2.335;
    const root = new Vector3(x, groundY, z);
    const wind = rnd() * 2 * Math.PI, span = r * (5.5 + rnd() * .85);
    const knee = offset(root, wind, (.16 + rnd() * .36) * r, span * .42);
    const fork = offset(knee, wind + 2.38, (.19 + rnd() * .41) * r, span * .32);
    const crown = offset(fork, wind - .63, .46 * r, span * .26);
    shoot(root, knee, .205 * r, .132 * r, 5);
    shoot(knee, fork, .14 * r, .088 * r, 4);
    shoot(fork, crown, .09 * r, .04 * r);
    // 줄기를 돌며 사방으로 뻗되 낮은 가지가 더 길다. 축 위의 점에서 가지가 시작한다.
    for (let j = 0; j < 5; j++) {
      const start = j < 3 ? knee.clone().lerp(fork, .18 + j * .34) : fork.clone().lerp(crown, .23 + (j - 3) * .36);
      const t = wind + j * 2.39 + rnd() * .44;
      const length = (1.52 - .16 * j + rnd() * .36) * r;
      const elbow = offset(start, t, length * .53, (.13 + rnd() * .38) * r);
      const end = offset(elbow, t + .21, length * .5, (.24 + rnd() * .42) * r);
      shoot(start, elbow, .088 * r, .059 * r);
      shoot(elbow, end, .064 * r, .032 * r);
      const radius = (.98 + rnd() * .37 - j * .054) * r;
      tuft(end, radius, (.64 + rnd() * .3) * r, false);
      tuft(offset(end, t + .94, radius * .57, .1 * r), radius * .61, .53 * r, false, true);
    }
    tuft(crown, 1.24 * r, 1.07 * r, false);
    tuft(offset(crown, wind + 1.9, .66 * r, .32 * r), .74 * r, .7 * r, false, true);
    for (let j = 0; j < 5; j++) {
      const h = (.73 + rnd() * .56) * r;
      const radius = x > 0 ? .35 : r;
      const p = offset(root, i + j * 1.256, (.4 + rnd() * .46) * radius, h * .27);
      tuft(p, (.59 + rnd() * .39) * radius, h, true, true);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  const colors = new Float32BufferAttribute(new Float32Array(xyz.length), 3);
  geometry.setAttribute('color', colors);
  geometry.computeVertexNormals();
  const dots = new Uint8Array(16 * 16 * 4);
  for (let j = 0; j < dots.length; j += 4) {
    const v = rnd() > .7 ? 193 : rnd() > .5 ? 225 : 255;
    dots.set([v, v, v, 255], j);
  }
  const map = new DataTexture(dots, 16, 16);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.minFilter = map.magFilter = NearestFilter;
  map.needsUpdate = true;
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, map }));
  group.add(mesh);
  function paint(tone: TerraceTone) {
    const seasonal = tone.fall === 2 ? autumn : tone.fall === 1 ? spring : summer;
    const palette = [...bark, ...evergreen, ...seasonal].map((hex, index) => {
      const snow = tone.snow && [6, 7, 11, 12].includes(index);
      return officeColor(tone.tint(snow ? '#d3e2e7' : hex, .68));
    });
    for (let i = 0; i < pigment.length; i++) {
      const { r, g, b } = palette[pigment[i]];
      colors.setXYZ(i, r, g, b);
    }
    colors.needsUpdate = true;
  }
  return { group, paint, dispose() {
    group.clear(); geometry.dispose(); map.dispose(); mesh.material.dispose();
  } };
}
