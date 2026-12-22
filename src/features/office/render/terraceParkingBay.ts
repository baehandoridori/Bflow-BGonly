import { Group, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3 } from 'three';
import type { BoxGeometry, Color } from 'three';
import { officeColor } from './officeColor.ts';
import type { TerraceTone } from './terraceSky.js';

/** 미술학원 맞은편의 계단과 차고. 붉은 길에서 보면 왼쪽이 계단, 오른쪽이 주차 칸이다. */
export function createParkingBay(unit: BoxGeometry, cx: number, farZ: number, ground: number) {
  const group = new Group();
  group.name = 'seogyo-parking-bay';
  group.position.set(cx, ground, farZ);
  const parts: Matrix4[] = [];
  const colors: string[] = [];
  const size = new Vector3();
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, pitch = 0) => {
    parts.push(new Matrix4().makeRotationX(pitch).scale(size.set(w, h, d)).setPosition(x, y, z));
    colors.push(color);
  };
  const steel = '#8d949b', edge = '#d2d3ca', charcoal = '#30313c', iron = '#555867';
  const stone = '#afa9a5', pale = '#e5dfd1', pavers = '#989598', trim = '#c7bfb0';
  const light = '#ffdfa1', signal = '#ff593d';

  // 진입부의 블록 줄눈, 맨홀, 빗물받이. 차고 쪽으로 갈수록 건물 그늘에 들어간다.
  box(18.5, .03, -8.17, 3, .05, 3.9, pavers);
  box(19, .03, -10.85, 2, .05, 1.46, pavers);
  box(18.5, .055, -6.31, 3, .025, .18, trim);
  for (let i = 0; i < 6; i++) box(18.99, .059, -6.73 - i * .49, 1.99, .01, .034, stone);
  for (const x of [18.07, 18.91, 19.94]) box(x, .064, -8.25, .045, .011, 3.48, trim);
  for (const z of [-6.84, -8.15]) {
    box(18.27, .07, z, .21, .015, .26, '#80685d');
    box(18.27, .071, z, .27, .016, .15, '#896e5e');
  }
  box(19.44, .072, -6.31, .5, .024, .16, charcoal);
  for (let i = 0; i < 6; i++) box(19.24 + i * .08, .09, -6.31, .026, .018, .16, steel);

  // 데크 옆의 외부 계단. 실제 층고와 계단 길이로 경사를 정해 금속 손잡이를 한 줄로 잇는다.
  const count = 16, rise = 1.64 / count, run = .168, top = 1.7;
  for (let i = 0; i < count; i++) {
    const z = -6.77 - i * run, y = .06 + (i + 1) * rise;
    box(17.5, y / 2, z, .96, y, run, i % 3 ? trim : stone);
    box(17.5, y - .013, z + .066, .97, .032, .045, pale);
    if (i % 4 === 1) box(17.5, y - .07, z + .09, .17, .031, .012, '#854f4b');
    if (i % 3 === 0) for (const x of [17.06, 17.94]) box(x, y + .225, z, .033, .47, .033, steel);
  }
  const length = (count - 1) * Math.hypot(run, rise);
  for (const x of [17.06, 17.94]) {
    box(x, top + .46 - (count - 1) * rise / 2, -6.77 - (count - 1) * run / 2,
      .044, .044, length + .05, steel, Math.atan2(rise, run));
    for (const z of [-9.4, -9.98]) box(x, top + .58, z, .035, 1.16, .035, iron);
  }
  box(17.5, top / 2, -9.74, .96, top, .74, stone);
  box(17.5, top + 1.17, -9.69, .99, .055, .77, '#95b9bb');
  box(17.5, top + 1.177, -9.305, .99, .081, .038, iron);
  // 계단참은 유리문 앞까지, 문 옆 벽은 승강기 뒤 건물까지 잇는다.
  box(17.51, 1.605, -10.105, .993, 3.21, .098, pale);
  box(17.77, 1.605, -10.327, .49, 3.21, .39, stone);
  box(17.52, top + .571, -10.045, .766, 1.16, .048, iron);
  box(17.52, top + .584, -10.02, .665, 1.049, .032, '#456675');
  box(17.52, top + .996, -9.995, .66, .041, .032, edge);
  box(17.733, top + .53, -9.98, .043, .24, .05, pale);
  box(17.5, top + .019, -9.984, .788, .044, .167, edge);
  // 보도 쪽 끝에 서 있는 원뿔형 등갓.
  box(17.91, 1.06, -6.75, .062, 1.83, .062, steel);
  box(17.91, 1.985, -6.75, .135, .12, .135, steel);
  box(17.91, 2.085, -6.75, .23, .1, .23, light);
  box(17.91, 2.16, -6.75, .325, .058, .325, iron);

  // 주차 리프트의 미닫이 문, 검은 확인창과 상단 표시등. 우측 벽은 뒤로 물려 차 머리가 보이게 한다.
  box(18.95, 2.34, -11.04, 2.85, 4.68, 1.08, pale);
  box(18.57, .724, -10.465, 1.06, 1.35, .09, iron);
  for (const x of [18.335, 18.805]) box(x, .68, -10.4, .451, 1.18, .06, steel);
  box(18.35, .96, -10.362, .154, .105, .023, charcoal);
  box(18.57, 1.352, -10.388, .96, .093, .092, '#efa945');
  box(18.57, 1.357, -10.333, .52, .077, .022, charcoal);
  box(18.57, 1.357, -10.316, .085, .038, .017, signal);
  box(19.42, .914, -10.45, .49, 1.71, .11, charcoal);
  box(19.42, .795, -10.386, .397, 1.38, .04, '#546475');
  box(19.42, 1.89, -10.422, .49, .212, .085, '#a1c3cc');
  box(19.94, .959, -8.87, .115, 1.82, 3.26, trim);
  box(19.94, 1.555, -7.22, .115, .15, .05, iron);
  for (const x of [18.14, 19.02]) {
    box(x, .081, -10.04, .17, .058, .17, charcoal);
    box(x, .177, -10.04, .126, .135, .126, '#e95431');
    box(x, .264, -10.04, .09, .056, .09, pale);
    box(x, .339, -10.04, .065, .095, .065, '#ec632e');
  }

  // 101번 건물. 자동차 앞쪽은 처마 밖에 남긴다. 난간 시점에서는 계단 쪽 긴 유리창이 먼저 보인다.
  const cladding = '#ded9cd', sky = '#8ab4c2', pane = '#60899c', warm = '#f7cf90';
  box(19.19, 3.22, -8.85, 2.37, 2.92, 3.38, cladding);
  box(19.18, 1.78, -8.84, 2.41, .12, 3.41, stone);
  box(20.18, .888, -8.879, .39, 1.776, 3.31, pale);
  box(17.766, 3.942, -10.322, .49, 1.474, .397, cladding);
  box(17.52, 3.305, -9.779, .981, .191, .727, pale);
  box(17.519, 3.96, -10.08, .971, 1.44, .119, iron);
  for (const x of [17.308, 17.732]) box(x, 3.952, -10.011, .39, 1.15, .044, pane);
  box(17.521, 3.625, -9.455, .965, .458, .045, sky);
  box(17.521, 3.87, -9.455, .972, .046, .051, edge);
  for (const side of [-1, 1]) {
    const left = side < 0;
    const face = left ? 18.004 : 20.376;
    for (const floor of left ? [1, 2] : [0, 1, 2]) {
      const y = .852 + floor * 1.532;
      // 창틀 사이로 하늘색과 점등한 실내의 색이 섞인다.
      box(face, y, -8.828, .047, 1.077, 2.973, iron);
      for (let i = 0; i < 5; i++) {
        const z = -9.994 + i * .58;
        box(face + side * .027, y, z, .029, .962, .534, (i + floor) % 3 ? pane : '#799caf');
        box(face + side * .048, y + .295, z, .018, .299, .533, sky);
        if (i % 2 === floor % 2) box(face + side * .05, y + .054, z, .016, .079, .374, warm);
      }
      box(face + side * .035, y - .55, -8.828, .074, .062, 3.047, edge);
    }
  }
  for (const y of [2.384, 3.916]) {
    box(19.706, y, -7.142, 1.137, 1.1, .048, iron);
    for (const x of [19.446, 19.966]) {
      box(x, y, -7.117, .485, 1.02, .034, pane);
      box(x, y + .301, -7.092, .483, .334, .026, sky);
    }
    for (const dx of [.334, .714]) box(18 + dx, y, -7.149, .023, 1.48, .04, trim);
    box(18.588, y - .715, -7.148, 1.078, .023, .048, trim);
    // 뒤쪽에서 봐도 차고 벽 위로 창틀이 이어진다.
    for (const x of [18.174, 19.189, 19.913]) {
      box(x, y, -11.591, .589, .769, .046, iron);
      box(x, y, -11.62, .51, .685, .024, pane);
    }
  }
  // 난간 쪽의 C&C 표식과 도로 쪽의 건물 번호는 같은 묶음 안에서 픽셀 획으로 찍는다.
  const label = (side: boolean, y: number, rows: string[]) => {
    const dot = .066;
    const put = (u: number, v: number, width: number, height: number, color: string, depth: number) => {
      if (side) box(17.974 - depth, y + v, -8.525 + u, depth ? .041 : .076, height, width, color);
      else box(18.573 + u, y + v, -7.119 + depth, width, height, depth ? .042 : .086, color);
    };
    put(0, 0, (rows[0].length + 3) * dot, .473, side ? edge : iron, 0);
    rows.forEach((row, n) => {
      for (const stroke of row.matchAll(/1+/g)) {
        put((stroke.index + (stroke[0].length - row.length) / 2) * dot, (2 - n) * dot,
          stroke[0].length * dot, dot, side ? charcoal : pale, .05);
      }
    });
  };
  label(true, 3.157, ['1110011000111', '1000100100100', '1000011000100', '1000101010100', '1110011010111']);
  label(false, 2.682, ['01001110010', '11001010110', '01001010010', '01001010010', '11101110111']);
  box(19.18, 4.736, -9.387, 2.45, .122, 4.526, pale);
  box(19.184, 4.81, -9.384, 2.267, .046, 4.347, '#839397');
  box(17.77, 4.736, -10.85, .498, .122, 1.455, pale);
  box(17.488, 4.736, -9.773, .971, .122, .748, pale);

  // 도로를 향해 세운 흰 승용차. 낮은 보닛, 기울어진 앞뒤 유리와 하늘빛 지붕이 위에서도 구별된다.
  const body = '#e8e8e3', glass = '#344356', x = 19.385, z = -7.91;
  box(x, .088, z, .96, .028, 2.24, iron);
  box(x, .296, z, .874, .22, 2.15, '#b5c0ce');
  box(x, .43, z, .92, .215, 2.18, body);
  box(x, .624, z - .1, .787, .21, 1.035, glass);
  box(x, .627, z + .458, .79, .057, .42, '#5b768d', .568);
  box(x, .622, z - .65, .768, .06, .425, glass, -.55);
  box(x, .764, z - .095, .793, .089, .869, body);
  box(x, .81, z - .083, .62, .018, .63, '#a3bace');
  box(x, .52, z + .818, .82, .09, .475, '#d6e2eb', .12);
  box(x, .357, z + 1.096, .712, .102, .027, charcoal);
  box(x, .368, z + 1.118, .256, .068, .025, pale);
  for (const sign of [-1, 1]) {
    for (const dz of [-.693, .692]) {
      box(x + sign * .42, .229, z + dz, .108, .289, .31, charcoal);
      box(x + sign * .475, .23, z + dz, .018, .168, .171, steel);
    }
    box(x + sign * .398, .625, z - .07, .028, .225, .055, iron);
    box(x + sign * .464, .568, z + .356, .104, .071, .124, body);
    box(x + sign * .322, .485, z + 1.096, .191, .076, .034, '#edfbff');
    box(x + sign * .308, .46, z - 1.096, .229, .093, .032, '#c24847');
  }

  // 공용 상자 하나와 재질 하나로 그린다. 하늘빛이 바뀌어도 배치와 그림자 형상은 유지한다.
  const mesh = new InstancedMesh(unit, new MeshBasicMaterial(), parts.length);
  parts.forEach((part, i) => mesh.setMatrixAt(i, part));
  parts.length = 0;
  group.add(mesh);
  function paint(tone?: TerraceTone) {
    const palette = new Map<string, Color>();
    colors.forEach((base, i) => {
      let color = palette.get(base);
      if (!color) {
        const floor = base === pavers || base === stone;
        const pigment = tone?.snow && floor ? '#d8e0e4' : base;
        const lit = base === signal || (base === light || base === warm) && tone && tone.n > .3;
        color = officeColor(tone ? tone.tint(base === warm && !lit ? '#b4cbce' : pigment, lit ? .08 : .66) : pigment);
        if (tone?.wet && floor) color.multiplyScalar(.8);
        palette.set(base, color);
      }
      mesh.setColorAt(i, color);
    });
    mesh.instanceColor!.needsUpdate = true;
  }
  paint();
  return { group, paint, dispose() { mesh.dispose(); mesh.material.dispose(); group.clear(); } };
}
