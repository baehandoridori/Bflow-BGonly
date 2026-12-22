import { BoxGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial } from 'three';
import { calliopeEdges, streetSheets } from './terraceSeogyo.ts';
import { officeColor } from './officeColor.ts';
import type { TerraceTone } from './terraceSky.js';

// 정면의 도트 좌표. 상가별로 진열대와 그 옆 문이 들어가는 깊이가 다르다.
// 각 구간의 끝, 외벽에서 안쪽으로 들어가는 거리. 경계는 terraceSeogyo의 문틀에 맞춘다.
const bays = [
  [10, 0], [40, .104], [55, .245], [74, .126],
  [83, 0], [107, .358], [137, .178], [145, 0],
  [150, 0], [178, .105], [182, 0], [216, .238],
  [234, .148], [254, .23],
  [283, .284], [299, .18], [337, .076],
  [341, 0], [355, .245], [360, 0],
] as const;
const [W, H] = streetSheets.calliope;
const sill = 25;

/** 길 건너 건물의 -Z면 중 차양 아래만 뒤로 넣는다. 기존의 유리 마스크, 셔터, 위층 간판과
 * 같은 정면 재질과 UV를 쓰므로 텍스처를 새로 그리거나 면별로 그리기 요청을 늘리지 않는다. */
function recessedWall(depth: number) {
  const g = new BoxGeometry();
  const front = g.groups[5];
  const pos = Array.from(g.attributes.position.array);
  const uv = Array.from(g.attributes.uv.array);
  const normal = Array.from(g.attributes.normal.array);
  const indices = Array.from(g.index!.array).slice(0, front.start);
  const panel = (left: number, right: number, low: number, high: number, inset: number) => {
    const n = pos.length / 3;
    for (const y of [low / H, high / H]) for (const x of [left / W, right / W]) {
      pos.push(.5 - x, y - .5, -.5 + inset / depth);
      uv.push(x, y);
      normal.push(0, 0, -1);
    }
    indices.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
  };
  panel(0, W, sill, H, 0);
  let from = 0;
  for (const [to, inset] of bays) {
    panel(from, to, 0, sill, inset);
    from = to;
  }
  front.count = indices.length - front.start;
  g.setIndex(indices);
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return g;
}

/** 벽에 파인 현관의 옆면과 바닥, 조리대와 계단을 단위 상자 한 묶음으로 그린다. */
export function shopDepth(unit: BoxGeometry, width: number, height: number, depth: number) {
  const wall = recessedWall(depth);
  const scale = width / W, top = height * sill / H;
  const matrices: Matrix4[] = [];
  const colors: [string, number][] = [];
  // x·폭은 도트, 높이와 거리는 거리의 칸. 양의 z는 상점 안쪽이다.
  const box = (x: number, y: number, z: number, span: number, h: number, d: number, color: string, lamp = -1) => {
    matrices.push(new Matrix4().makeScale(span * scale, h, d).setPosition((W / 2 - x) * scale, y + h / 2, z));
    colors.push([color, lamp]);
  };
  const trim = '#34323a', metal = '#a8a5a0', edge = '#625b59';
  const frames = ['#c4c1b7', '#4e4948', '#942c3a', '#a13839', '#a9938e', '#b73b31'];
  const lights = ['#fff1c2', '#ffc278', '#ff9875', '#fff0a3', '#ffebd9', '#ffac5d'];
  let left = 0, prev = 0, shop = 0;
  for (const [right, inset] of bays) {
    if (left === calliopeEdges[shop + 1]) shop++;
    const w = right - left, x = left + w / 2;
    if (left > 0) {
      const reach = Math.max(prev, inset);
      const pier = left === calliopeEdges[shop];
      const span = pier ? 2.7 : 1.25;
      // 서로 깊이가 다른 유리 사이의 어두운 문설주와 바깥쪽 금속 덮개.
      box(left, 0, (reach - .042) / 2, span, top, reach + .046, trim);
      box(left, .059, -.059, span, top - .075, .036, pier ? frames[shop] : metal);
      box(left, .059, -.081, .39, top - .075, .012, pier ? metal : edge);
    }
    if (inset > 0) {
      box(x, top - .07, inset / 2, w, .07, inset + .008, trim);
      box(x, 0, (inset - .071) / 2, w, .066, inset + .076, edge);
      box(x, .065, (inset - .071) / 2, w, .017, inset + .076, '#817872');
      // 현관 위의 작은 등, 진열창 윗틀과 바닥 레일.
      box(x, .689, inset - .026, w - 1, .046, .056, trim);
      box(x, .653, inset - .034, w * .68, .035, .031, lights[shop], shop);
      box(x, .083, inset - .031, w - 1, .023, .048, metal);
      if (inset >= .22) {
        box(x, 0, -.142, w, .049, .159, '#625c59');
        box(x, .048, -.142, w, .012, .159, '#a49b8d');
        box(x, .081, .032, w * .73, .009, .136, '#303137');
        box(right - 2.6, .26, inset - .038, .76, .189, .045, '#ddc8a8');
      }
    }
    prev = inset;
    left = right;
  }
  // 창구 앞 돌 받침, 나무 벤치와 매대. 돌출 폭은 차양 안쪽으로 제한한다.
  box(5, 0, -.072, 10, top, .148, '#b9b6ae');
  box(24, 0, -.019, 25, .26, .201, '#787476');
  box(24, .256, -.049, 26, .037, .289, '#cdc4ad');
  box(24, .556, .065, 26, .033, .052, '#ffda8a', 0);
  for (const foot of [111, 123]) box(foot, 0, -.133, 1.7, .16, .147, trim);
  box(117, .158, -.13, 18, .044, .188, '#97633f');
  box(117, .192, -.207, 18, .018, .035, '#ce965c');
  box(164, .038, .005, 25, .15, .19, '#642d3a');
  box(164, .184, -.036, 26, .059, .264, '#bd3a51');
  box(164, .242, -.129, 23, .022, .065, '#ffab84', 2);
  // 분홍 차양 아래 음식 사진이 붙은 간판을 감싼 은색 테두리.
  for (const y of [.088, .779]) box(319, y, .033, 33, .029, .098, metal);
  for (const x of [302.5, 335.5]) box(x, .088, .033, .85, .691, .098, metal);

  // 낮은 유리 쇼케이스. 안쪽 나무 선반, 상품과 가격표, 유리에 맺힌 흰 반사선 순서.
  box(24, .295, .061, 24, .243, .052, '#a5724e', 0);
  for (const x of [12, 36]) box(x, .292, -.16, .83, .287, .022, metal);
  box(24, .546, -.093, 25, .034, .18, '#b4c5c3');
  box(24, .501, -.14, 22, .016, .064, '#fff2b7', 0);
  for (const [index, fill] of ['#dc7851', '#efc678', '#96ae6a', '#ea9a55'].entries()) {
    const x = 15 + index * 6;
    box(x, .294, -.024, 4.65, .056 + index % 2 * .044, .108, fill, 0);
    box(x, .29, -.112, 5, .033, .07, '#ffe3ca', 0);
    box(x, .399, -.003, 4.2, .059, .083, index % 2 ? '#bb6650' : '#eaca90', 0);
  }
  box(24, .38, -.038, 23, .021, .152, '#704438');
  box(24, .376, -.132, 23, .016, .031, '#c6d3d4');
  // 어두운 차양 아래로 보이는 점포별 따뜻한 조리대와 한쪽 벽의 포스터.
  box(63, .097, .098, 12, .328, .026, '#c88d50', 0);
  box(63, .381, .072, 12, .043, .033, '#ffebae', 0);
  box(89, .14, .319, 8, .406, .026, '#cc8443', 1);
  box(89, .19, .29, 6, .093, .045, '#ffe1a6', 1);
  box(116, .227, .124, 16, .28, .029, '#9c562f', 1);
  box(116, .325, .095, 16, .04, .048, '#ffcb78', 1);
  for (const x of [109, 115, 123]) box(x, .282, .058, 2.5, .13, .04, '#553e33');
  box(164, .265, .072, 23, .302, .028, '#e87e41', 2);
  box(164, .41, .044, 22, .046, .046, '#ffdb8e', 2);
  for (let i = 0; i < 3; i++) {
    box(157 + i * 6, .319, .013, 4, .054, .048, '#ffe2b1', 2);
    box(220 + i * 5, .167, .071, 4, .18, .09, i === 1 ? '#b3333c' : '#f2b944', 3);
  }
  // 붉은 출입구의 긴 띠배너와 분홍 차양 아래 인쇄 메뉴판.
  box(184, 0, -.164, 9, .042, .126, trim);
  box(184, .041, -.137, 7.6, .654, .043, '#bb213e', 2);
  box(184, .474, -.171, 6.7, .116, .03, '#ffcb6c', 2);
  for (const y of [.13, .19, .269, .346]) box(184, y, -.171, 5, .027, .03, '#fff0d9', 2);
  box(238, .083, .157, 4, .433, .04, '#f7c942', 3);
  box(271, .156, .239, 15, .375, .044, '#c57668', 4);
  box(271, .302, .191, 13, .055, .064, '#ffe5ab', 4);
  box(302, 0, -.122, 13, .041, .198, edge);
  box(302, .04, -.152, 13, .47, .051, '#dbc3a9');
  box(302, .418, -.193, 12, .08, .04, '#cf4350', 4);
  for (let i = 0; i < 6; i++) {
    box(299.5 + i % 2 * 5, .09 + Math.floor(i / 2) * .111, -.195, 4, .072, .042, i % 3 ? '#ad6640' : '#80413a', 4);
  }
  box(348, .134, .211, 10, .405, .029, '#df752e', 5);
  box(348, .239, .186, 9, .059, .03, '#ffdf8d', 5);

  const mesh = new InstancedMesh(unit, new MeshBasicMaterial(), matrices.length);
  mesh.name = 'calliope-doorways';
  mesh.material.defines = { TL_SHOPFRONT: 1 };
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  return { wall, mesh,
    paint(tone: TerraceTone, open: (i: number) => boolean) {
      colors.forEach(([hex, lamp], i) => {
        const tint = lamp < 0 ? tone.tint(hex, .69) : open(lamp) ? tone.tint(hex, .08) : tone.tint(edge, .72);
        mesh.setColorAt(i, officeColor(tint));
      });
      mesh.instanceColor!.needsUpdate = true;
    },
    dispose() {
      wall.dispose();
      mesh.material.dispose();
      mesh.dispose();
    },
  };
}
