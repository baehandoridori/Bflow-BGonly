import { InstancedMesh, Matrix4, MeshBasicMaterial, Vector3 } from 'three';
import type { BoxGeometry, Color } from 'three';
import { officeColor } from './officeColor.ts';
import { hongik, lane23, roadGrade } from './terraceJunction.ts';
import { campus } from './terraceHongmun.ts';
import type { TerraceTone } from './terraceSky.js';

/** 좌표와 크기는 도로와 같은 칸 단위. 보도와 뒷마당 소품은 한 번만 배치하고 색만 바꾼다. */
export function streetProps(unit: BoxGeometry, cx: number, farZ: number, ground: number) {
  const matrices: Matrix4[] = [], colors: string[] = [];
  const iron = '#434958', charcoal = '#292f3a', steel = '#94989b', stone = '#aca8a4';
  const yellow = '#ecb444', chalk = '#efe9d8', red = '#ef5d54', lamp = '#90dfbe';
  const shade = '#365954', leaves = '#4e8061', sunlit = '#83a864', tip = '#a8be69';
  const scale = new Vector3();
  // 같은 물체의 부품은 하나의 바닥 높이와 방향을 공유한다. +x가 자동차의 앞쪽이다.
  const at = (x: number, z: number, yaw = 0) => {
    const y = ground + .012 + roadGrade(x, z), c = Math.cos(yaw), s = Math.sin(yaw);
    return (dx: number, dy: number, dz: number, w: number, h: number, d: number, color: string) => {
      matrices.push(new Matrix4().makeRotationY(yaw).scale(scale.set(w, h, d))
        .setPosition(cx + x + c * dx + s * dz, y + dy, farZ + z + c * dz - s * dx));
      colors.push(color);
    };
  };
  // 와우산로의 수목 보호틀과 가로수. 줄기를 드러내고 키와 잎 덩어리의 좌우 비중을 다르게 둔다.
  const tree = (x: number, z: number, i: number) => {
    const put = at(x, z), side = i % 2 ? 1 : -1;
    const h = 2.02 + (i * 7 % 5) * .13, r = .44 + (i * 5 % 3) * .064;
    put(0, .024, 0, .65, .048, .74, '#71675f');
    put(0, h / 2, 0, .138, h, .15, '#66544c');
    put(-.11 * side, h - .45, 0, .29, .13, .13, '#66544c');
    put(-.08 * side, h - .25, 0, r * 1.62, .61, r * 1.65, shade);
    put(.07 * side, h + .12, .035, r * 1.82, .89, r * 1.55, leaves);
    put(-.33 * side, h + .21, -.18, r * .96, .62, r * 1.25, sunlit);
    put(.29 * side, h + .41, -.17, r * .99, .58, r * 1.14, i % 3 ? leaves : sunlit);
    put(.045 * side, h + .68, .075, r * 1.19, .58, r * 1.24, sunlit);
    put(-.11 * side, h + .98, .08, r * .71, .24, r * .78, tip);
  };
  [3.65, 8.75, 13.25].forEach((z, i) => tree(21.1, z, i));
  [-2.95, 2.85, 7.3, 11.6, 15.12].forEach((z, i) => tree(28.26, z, i + 3));
  [-3.55, 1.74, 7.43, 13.52, 18.94].forEach((x, i) => tree(x, hongik(x) + 3.1, i + 7));

  // 횡단보도 양쪽에 서로 마주보는 신호 지주, 차양과 반사띠가 있는 볼라드.
  for (const [x, z, dir] of [[21.1, 2, 1], [28.24, -1.14, -1], [21.1, 15.55, 1], [28.26, 17.31, -1]]) {
    const put = at(x, z);
    put(0, .16, 0, .22, .32, .22, iron);
    put(0, .99, 0, .108, 1.98, .108, steel);
    put(.12 * dir, 1.53, 0, .21, .55, .32, charcoal);
    put(.22 * dir, 1.82, 0, .34, .056, .37, iron);
    put(.233 * dir, 1.66, 0, .035, .136, .135, z < 2 ? red : '#743d49');
    put(.233 * dir, 1.42, 0, .035, .136, .135, z < 2 ? '#385856' : lamp);
    for (const dz of [-.42, .42]) {
      put(0, .213, dz, .095, .43, .095, iron);
      put(0, .345, dz, .104, .069, .104, yellow);
    }
  }

  // 정문 앞 은회색 긴 신호등과 분홍색 기둥 하단. 두 대의 신호함은 차량 쪽을 향한다.
  const c = Math.cos(campus.yaw), s = Math.sin(campus.yaw);
  const traffic = (x: number, z: number, yaw: number) => {
    const put = at(x, z, yaw);
    const facing = yaw === Math.PI ? 1 : -1;
    put(0, 1.65, 0, .103, 3.3, .103, steel);
    put(0, .37, 0, .15, .74, .15, '#cd6488');
    put(1.78, 3.05, 0, 3.66, .075, .08, steel);
    put(3, 2.83, 0, 1.16, .34, .22, charcoal);
    put(3, 3.01, facing * .05, 1.18, .04, .36, stone);
    for (let i = 0; i < 4; i++) put(2.57 + i * .28, 2.83, facing * .122, .151, .147, .033, i ? '#484f54' : red);
    put(0, 3.78, 0, .069, 1.15, .072, steel);
    put(.54, 4.34, 0, 1.14, .073, .074, steel);
    put(1.09, 4.29, 0, .41, .071, .178, chalk);
  };
  traffic(28.26, 17.31, Math.PI);
  traffic(campus.x - 22.85 * c + 5.45 * s, campus.z + 22.85 * s + 5.45 * c, campus.yaw + Math.PI / 2);

  // 내리막은 한 단씩 지면을 따라간다. 돌담 위의 철책과 반대쪽 낮은 벽돌 턱은 차도 밖에 둔다.
  const slope = Math.atan(.33);
  for (let i = 0; i < 7; i++) {
    const x = -26.6 - i;
    const wall = at(x, lane23(x) + 3, slope);
    wall(0, .29, 0, 1.055, .81, .18, i % 3 ? '#888483' : '#77777b');
    wall(0, .708, 0, 1.056, .068, .21, stone);
    wall(0, .92, 0, 1.057, .043, .046, iron);
    for (const dx of [-.39, 0, .39]) wall(dx, .84, 0, .046, .29, .05, charcoal);
    if (i === 1 || i === 5) {
      wall(.05, .24, -.16, .52, .43, .32, shade);
      wall(-.02, .44, -.17, .44, .28, .29, leaves);
    }
    const curb = at(x, lane23(x) - 2.97, slope);
    curb(0, .075, 0, 1.055, .34, .18, '#874f4a');
    curb(0, .264, 0, 1.056, .055, .21, '#ac7870');
  }
  // 어린이 보호구역의 검은 머리띠, 파란 삼각형과 태양광 패널.
  const school = at(-25.26, lane23(-25.26) + 2.87, slope + Math.PI / 2);
  school(0, 1.46, 0, .1, 2.92, .1, steel);
  school(0, 2.43, 0, .085, .73, 1.08, yellow);
  school(.046, 2.676, 0, .025, .205, 1.04, charcoal);
  for (let i = 0; i < 5; i++) school(.063, 2.68, -.38 + i * .19, .018, .062, .114, yellow);
  for (let i = 0; i < 4; i++) school(.051, 2.16 + i * .079, -.25, .028, .083, .39 - i * .091, '#344e91');
  school(0, 2.93, .14, .38, .07, .48, '#586983');
  const speed = at(-36.1, lane23(-36.1) + 2.8, slope);
  speed(0, .94, 0, .095, 1.88, .1, iron);
  speed(0, 1.75, 0, .12, .46, .45, red);
  speed(.07, 1.75, 0, .035, .345, .335, chalk);
  speed(0, 1.16, 0, .105, .56, .45, yellow);

  // 주차선 간격이 골목 안은 18픽셀, 건물 뒤는 17픽셀이다. 빈 면을 남겨 입구와 전주를 피한다.
  const car = (x: number, z: number, yaw: number, body: string, tall: boolean) => {
    const put = at(x, z, yaw), h = tall ? .42 : .32;
    put(0, .035, 0, 1.96, .041, .91, '#494955');
    put(0, .32, 0, 2.04, .34, .92, body);
    put(tall ? -.22 : -.13, .48 + h / 2, 0, tall ? 1.4 : 1.13, h, .82, '#3b495e');
    put(tall ? -.23 : -.16, .49 + h, 0, tall ? 1.26 : .96, .08, .8, body);
    put(-.24, .48 + h / 2, 0, .081, h, .839, body);
    for (const side of [-1, 1]) {
      for (const dx of [-.654, .645]) put(dx, .16, side * .42, .28, .29, .128, charcoal);
      put(1.023, .4, side * .32, .043, .096, .211, chalk);
      put(-1.023, .386, side * .32, .043, .12, .175, '#b84945');
    }
  };
  car(-12.23, 8.28, 0, '#d3d4d5', true);
  car(-12.23, 11.27, 0, '#424c61', false);
  car(-12.23, 14.25, 0, '#7291af', false);
  // 칼리오페의 사선 뒤채를 피해 한 줄 뒤로 주차한다. 뒤편 중앙 통로에는 차와 화단을 놓지 않는다.
  car(-3.5 * 17 / 12, 14.62, -Math.PI / 2, '#564b5a', false);
  car(-.5 * 17 / 12, 14.62, -Math.PI / 2, '#e5e2d6', true);
  car(2.5 * 17 / 12, 14.62, -Math.PI / 2, '#899199', false);
  for (const x of [-4.5,-3.5,-2.5,-1.5,-.5,.5,1.5,2.5]) {
    at(x * 17/12,15.58)(0,.075,0,.74,.13,.12,stone);
  }
  // 항공사진에서 보이는 동강과 야구장 통로 뒤의 수관 군집.
  for(const [x,z,h,r] of [[-11.9,4.46,3.84,1.33],[-10.8,6.26,4.25,1.44],
    [6.43,8.94,3.25,1.27],[7.75,11.16,4.08,1.67],[8.29,14.34,3.31,1.22],[5.98,16.77,2.92,1.28]]) {
    const put=at(x,z);
    put(0,h*.48,0,.19,h,.19,'#594a46');
    put(0,h-.55,0,r*1.65,.94,r*1.54,shade);
    put(-.16,h,0,r*1.83,.85,r*1.27,leaves);
    put(-.28,h+.31,-.21,r*1.09,.69,r*1.29,sunlit);
    put(.4,h+.32,.32,r*.89,.51,r*.87,leaves);
    put(-.08,h+.78,-.03,r*.86,.5,r*.91,sunlit);
    put(-.34,h+1.04,-.09,r*.52,.14,r*.59,tip);
  }
  const fence = at(-13.38, 11.31);
  for (const h of [.22, .47]) fence(0, h, 0, .058, .055, 7.08, steel);
  for (let i = -3; i <= 3; i++) fence(0, .273, i * 1.17, .088, .55, .091, iron);

  // 주차장 입구 턱, 낮은 정산기, 반사 도색한 기둥.
  const entry = at(-11.42, 1.55);
  entry(0, .375, 0, .3, .71, .34, '#d9d4c9');
  entry(0, .68, -.18, .25, .25, .035, charcoal);
  entry(0, .55, .02, .36, .12, .4, '#df814c');
  for (const k of [0, 1, 2]) entry(.105, 1.014 + k * .55, 0, .105, .555, .092, k === 1 ? chalk : '#e56a43');
  const island = at(-11.29, 1.55);
  island(0, .09, 0, .67, .16, .68, stone);
  // 학원 입구의 검은 볼라드.
  for (let j = 0; j < 9; j++) {
    const post = at(9.36 + j * 1.25, -.12);
    post(0, .295, 0, .08, .59, .08, charcoal);
    post(0, .53, 0, .089, .055, .089, steel);
  }
  // 코너 가게의 단상과 난간, 옆면 지하 출입구로 이어지는 계단과 점포 앞 메뉴판.
  const landing = at(-7.82, 3.05);
  landing(0, .19, 0, .93, .4, 3.45, '#8e8581');
  landing(0, .42, 0, .97, .09, 3.48, '#d5cab3');
  for (let j = 0; j < 8; j++) landing(-.46, .73, -1.38 + j * .43, .04, .58, .038, steel);
  for (const h of [.64, .82, 1.02]) landing(-.46, h, .1, .055, .038, 3.17, steel);
  for (let j = 0; j < 3; j++) landing(.02, .066 + j * .13, -2.27 + j * .219, .92, .136, .23, stone);
  const menu = at(-8.20, .36, -.24);
  menu(0, .467, 0, .39, .83, .12, charcoal);
  for (let j = 0; j < 4; j++) menu(0, .72 - j * .143, -.072, .29, .074, .03, j ? chalk : red);
  for (const x of [-12.81, -12.18, -11.62]) {
    const p = at(x, 2.04);
    p(0, .25, 0, .11, .51, .11, '#cc7446');
    p(0, .35, 0, .12, .078, .12, chalk);
    p(0, .05, 0, .26, .06, .26, iron);
  }
  // 동강과 주차장 사이의 철문과 화단. 주차장 안쪽은 출입이 가능해야 한다.
  const gate = at(-12.16,2.78);
  for(const x of [-1.24,0,1.24])gate(x,.48,0,.06,.94,.058,iron);
  for(const y of [.06,.49,.93])gate(0,y,0,2.49,.045,.046,steel);
  for(let j=0;j<19;j++)gate(-1.17+j*.13,.47,0,.018,.89,.018,steel);
  gate(0,.06,.85,2.55,.08,1.57,shade);
  // 골목 안 저층부의 벽돌 담장, 배수구와 수풀. 주차 진입로 한가운데는 비워 둔다.
  for (let j = 0; j < 7; j++) {
    const p = at(-7.04, 8.18 + j * .92);
    p(0, .31, 0, .23, .61, .93, '#995e52');
    p(0, .63, 0, .28, .092, .93, stone);
    p(.28, .79, 0, .73, .43 + .18 * (j % 2), .86, j % 2 ? shade : leaves);
    p(.13, .97 + .09 * (j % 2), -.11, .36, .21, .59, j % 2 ? leaves : sunlit);
  }
  const mesh = new InstancedMesh(unit, new MeshBasicMaterial(), matrices.length);
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  matrices.length = 0;
  const foliage = new Map([[shade, '#6e5142'], [leaves, '#a4633c'], [sunlit, '#cd883c'], [tip, '#eab35a']]);
  function paint(tone?: TerraceTone) {
    const palette = new Map<string, Color>();
    colors.forEach((base, i) => {
      let color = palette.get(base);
      if (!color) {
        const pigment = tone?.snow && (base === sunlit || base === tip) ? '#d4e3e8'
          : tone?.fall === 2 ? foliage.get(base) ?? base : base;
        color = officeColor(tone ? tone.tint(pigment, base === red || base === lamp ? .18 : .67) : pigment);
        palette.set(base, color);
      }
      mesh.setColorAt(i, color);
    });
    mesh.instanceColor!.needsUpdate = true;
  }
  paint();
  return { mesh, paint, dispose() { mesh.dispose(); mesh.material.dispose(); } };
}
