import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { BoxGeometry, CylinderGeometry, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { parseOfficeSavedArt } from '../src/shared/officeArt.ts';
import {
  OfficeArtStore, emptyOfficeArtLibrary, officeArtLibraryFromSaved, officeArtLibraryToSaved,
} from '../src/features/office/domain/officeArtStore.ts';
import { OfficePixelEditor } from '../src/features/office/domain/officePixelEditor.ts';
import {
  fitPart, MAX_PARTS, partProjections, partSample, readOfficeParts, validOfficeParts,
  type FurniturePart, type OfficeParts,
} from '../src/features/office/domain/officeParts.ts';

const store = () => new OfficeArtStore({ initial: emptyOfficeArtLibrary() });

test('모든 크기와 본보기의 부품이 그림 저장·재접속을 거쳐 복원된다', () => {
  for (const width of [100, 200]) for (const height of [100, 200]) {
    for (const kind of ['desk', 'chair', 'table', 'single'] as const) {
      const model = partSample(width, height, kind);
      assert.ok(validOfficeParts(model));
      const art = store();
      const piece = art.createArt('stand', width / 100, height / 100, model)!;
      assert.deepEqual(readOfficeParts(piece), model);
      const saved = officeArtLibraryToSaved(art.library());
      const read = parseOfficeSavedArt(JSON.parse(JSON.stringify(saved)))!;
      assert.deepEqual(readOfficeParts(officeArtLibraryFromSaved(read).arts[0]), model);
      const peer = store();
      peer.receive({ arts: read.arts });
      assert.deepEqual(readOfficeParts(peer.piece(piece.id)!), model);
      const { side } = piece;
      assert.ok(side);
      for (let row = 0; row < side.h; row++) for (let x = 0; x < side.w / 8; x++) {
        for (const col of [x, side.w - x - 1]) assert.equal(side.data[(row * side.w + col) * 4 + 3], 0);
      }
    }
  }
});

test('그림판과 도형의 크기가 다르거나 바닥용이면 저장 전 거절한다', () => {
  const art = store();
  const model = partSample(200, 100, 'desk');
  assert.equal(art.createArt('stand', 1, 1, model), null);
  assert.equal(art.createArt('stand', 2, 2, model), null);
  assert.equal(art.createArt('floor', 2, 1, model), null);
  assert.equal(art.createArt('stand', 2, 1, { ...model, parts: [] }), null);
  assert.equal(art.library().arts.length, 0);
  assert.deepEqual(readOfficeParts(art.createArt('stand', 2, 1, model)!), model);
});

test('기본 책상의 다리·상판·화면·키보드는 독립된 부품이고 편집 직후와 되돌린 뒤에도 분리된다', () => {
  const original = partSample(200, 200, 'desk');
  assert.equal(original.parts.length, 8);
  const [top, leg] = original.parts;
  assert.deepEqual([top.w, top.h, top.d, top.y, leg.h], [192, 7, 94, 70, 70]);
  assert.ok(original.parts.find(p => p.finish === 'screen' && p.w === 86 && p.h === 52));
  assert.ok(original.parts.find(p => p.finish === 'keys'));
  const art = store();
  const piece = art.createArt('stand', 2, 2, original)!;
  const editor = new OfficePixelEditor({ onChange: (_doc, save) => art.touchArt(piece.id, save) });
  editor.open(art.artDoc(piece.id)!);
  const next = { ...original, parts: original.parts.map(p => p === leg ? { ...p, w: 11, x: 20, rx: 12, ry: -14, rz: 23 } : p) };
  const { pixels, side, back } = partProjections(next);
  editor.replaceAll({ A: pixels, S: side, B: back }, '');
  assert.deepEqual(readOfficeParts(piece), next);
  editor.undo();
  assert.deepEqual(readOfficeParts(piece), original);
  editor.redo();
  assert.deepEqual(readOfficeParts(piece), next);
  editor.close();
});

test('가로·높이·깊이를 따로 조절하며 원기둥의 지름과 각 부품의 경계만 제한한다', () => {
  const model = partSample(200, 100, 'single');
  const part: FurniturePart = { ...model.parts[0], x: -5, y: 90.6, z: 500, w: 105.8, h: 8.6, d: 50, shape: 'oval' };
  const fitted = fitPart(model, part);
  assert.deepEqual(fitted, { ...part, x: 0, y: 91, z: 50, w: 106, h: 9 });
  assert.equal(part.w, 105.8);
  const round = fitPart(model, { ...part, shape: 'cylinder' });
  assert.deepEqual([round.w, round.d, round.z], [100, 100, 0]);
  const tiny = fitPart(model, { ...part, shape: 'cylinder', w: 32.5, h: -7, x: NaN, z: Infinity });
  assert.deepEqual([tiny.w, tiny.d, tiny.h, tiny.x, tiny.z], [33, 33, 1, 0, 0]);
  assert.ok(validOfficeParts({ ...model, parts: [fitted, round, tiny] }));
});

test('가장 작은 판에서도 최대 개수와 완전히 가려진 부품을 잃지 않으며 1단위 부품을 세 면에 남긴다', () => {
  const model = partSample(100, 100, 'single');
  const part = model.parts[0];
  model.parts = Array.from({ length: MAX_PARTS }, (_, i) => ({ ...part, color: '#' + (0xaba000 + i).toString(16) }));
  assert.deepEqual(readOfficeParts(partProjections(model)), model);
  for (const at of [0, 49, 99]) {
    model.parts = [{ ...part, shape: 'cylinder', x: at, y: at, z: at, w: 1, h: 1, d: 1 }];
    const faces = partProjections(model);
    for (const face of Object.values(faces)) assert.equal(face.data.filter((v, i) => i % 4 === 3 && v === 255).length, 1);
    assert.deepEqual(readOfficeParts(faces), model);
  }
});

test('겹친 부품의 앞뒤 순서는 추가한 순서와 무관하고 화면은 앞에만 보인다', () => {
  const model = partSample(100, 100, 'single');
  const part = model.parts[0];
  const front = { ...part, z: 50, color: '#ff0000' };
  const back = { ...part, z: 0, color: '#0000ff' };
  const a = partProjections({ ...model, parts: [front, back] });
  const b = partProjections({ ...model, parts: [back, front] });
  assert.deepEqual(a.pixels, b.pixels);
  assert.deepEqual(a.back, b.back);
  const i = (29 * 32 + 16) * 4;
  assert.ok(a.pixels.data[i] > 0 && a.pixels.data[i + 2] === 0);
  assert.ok(a.back.data[i] === 0 && a.back.data[i + 2] > 0);
  const screen = partProjections({ ...model, parts: [{ ...front, finish: 'screen' }, back] });
  assert.notDeepEqual(screen.pixels, a.pixels);
  assert.deepEqual(screen.back, a.back);
});

test('변조한 여백·덧칠한 면·일반 그림은 도형으로 읽지 않는다. 잘못된 부품은 저장하지 않는다', () => {
  const ordinary = store().createArt('stand', 1, 1)!;
  assert.equal(readOfficeParts(ordinary), null);
  const model = partSample(100, 100, 'desk');
  for (const face of ['pixels', 'side', 'back'] as const) {
    for (const index of [0, 6, 12, 168]) {
      const projection = partProjections(model);
      projection[face].data[index] ^= 1;
      const copy = projection[face].data.slice();
      assert.equal(readOfficeParts(projection), null);
      assert.deepEqual(projection[face].data, copy);
    }
  }
  assert.equal(readOfficeParts({ ...partProjections(model), side: null }), null);
  const original = model.parts[0];
  const invalid: OfficeParts[] = [
    { ...model, width: 1e9 }, { ...model, parts: [] },
    { ...model, parts: Array(MAX_PARTS + 1).fill(original) }, { ...model, parts: Array(2) },
  ];
  const changes: Partial<FurniturePart>[] = [
    { x: -1 }, { y: 0.5 }, { z: NaN }, { d: 200 }, { h: 0 }, { w: Infinity },
    { rx: 181 }, { ry: -181 }, { rz: Infinity }, { rx: .5 }, { ry: NaN },
    { color: '#fff' }, { label: '임의의 문자열' }, { shape: 'cylinder', w: 7, d: 9 }, { finish: 'screen', shape: 'oval' },
  ];
  for (const p of changes) invalid.push({ ...model, parts: [{ ...original, ...p }] });
  for (const bad of invalid) {
    assert.equal(validOfficeParts(bad), false);
    assert.throws(() => partProjections(bad));
  }
  assert.throws(() => partSample(300, 100, 'desk'));
});

test('회전을 생략하거나 0도로 되돌리면 기존 형식 2의 그림과 부품 정보가 바이트 단위로 일치한다', () => {
  // 회전 편집이 생기기 전 버전으로 만든 1칸 도안(앞·옆·뒤 순서)의 해시.
  const hashes = {
    single: '290a89439fed214b4f0ae6c4f53b681da894bdb28b58c06a066bca65ebda700e',
    desk: 'bd6ef44a61069578a9d553e230c0d5f5e5c0258b343b60556ed5c3d8685501f6',
    table: 'ffbe578c5e1f11f49d13aff4adc04db63ae40e4754da865cfcb1fa2905faa85e',
    chair: '085229265e1b75ac86d4a80625eb0363db1bcd80f34bfe120ae402ef72e89732',
  };
  for (const kind of ['single', 'desk', 'table', 'chair'] as const) {
    const model = partSample(100, 100, kind);
    const faces = partProjections(model);
    const hash = createHash('sha256');
    for (const image of [faces.pixels, faces.side, faces.back]) hash.update(image.data);
    assert.equal(hash.digest('hex'), hashes[kind]);
    const reset = model.parts.map(p => ({ ...p, rx: 0, ry: 0, rz: 0 }));
    assert.deepEqual(partProjections({ ...model, parts: reset }), faces);
    assert.deepEqual(readOfficeParts(faces), model);
  }
});

test('각도는 정수 도 단위로 한 바퀴씩 감고 기울어진 부품 자체의 크기와 좌표는 유지한다', () => {
  const model = partSample(100, 100, 'single');
  const p = { ...model.parts[0], x: 0, y: 0, z: 0, w: 100, h: 100, d: 100 };
  assert.deepEqual(fitPart(model, { ...p, rx: -181.1, ry: 270, rz: -360 }), { ...p, rx: 179, ry: -90 });
  assert.deepEqual(fitPart(model, { ...p, rx: NaN, ry: Infinity, rz: -Infinity }), p);
  for (const shape of ['box', 'cylinder', 'oval'] as const) {
    const part = { ...p, shape, rx: -180, ry: 45, rz: 180 };
    assert.deepEqual(fitPart(model, part), part);
    const tiny = { ...part, x: 99, y: 99, z: 99, w: 1, h: 1, d: 1 };
    const images = partProjections({ ...model, parts: [tiny] });
    for (const face of Object.values(images)) assert.equal(face.data.filter((v, i) => i % 4 === 3 && v === 255).length, 1);
    assert.deepEqual(readOfficeParts(images)?.parts, [tiny]);
  }
});

test('가장 작은 판에 최대 개수의 회전 부품과 이름을 저장하고 다른 사용자가 복원할 수 있다', () => {
  const model = partSample(100, 100, 'desk');
  model.parts = Array.from({ length: MAX_PARTS }, (_, i) => ({
    ...model.parts[i % model.parts.length],
    ...(i ? { rx: 180, ry: -180, rz: i - 16 } : {}),
  }));
  const art = store();
  const piece = art.createArt('stand', 1, 1, model)!;
  const saved = officeArtLibraryToSaved(art.library());
  const read = parseOfficeSavedArt(JSON.parse(JSON.stringify(saved)))!;
  const peer = store();
  peer.receive({ arts: read.arts });
  assert.deepEqual(readOfficeParts(peer.piece(piece.id)!), model);
  const faces = partProjections(model);
  const { side } = faces;
  assert.equal(side.data[5], 3);
  for (let row = 0; row < side.h; row++) for (let x = 0; x < 4; x++) {
    for (const col of [x, side.w - x - 1]) assert.equal(side.data[(row * side.w + col) * 4 + 3], 0);
  }
  for (const index of [5, 129, 132]) {
    side.data[index] ^= 1;
    assert.equal(readOfficeParts(faces), null);
    side.data[index] ^= 1;
  }
  faces.back.data[16] ^= 1;
  assert.equal(readOfficeParts(faces), null);
});

test('기울인 직육면체·타원기둥의 세 면 그림이 Three.js XYZ 회전 결과와 일치한다', () => {
  const model = partSample(100, 100, 'single');
  for (const shape of ['box', 'oval'] as const) {
    const p = { ...model.parts[0], shape, x: 20, y: 30, z: 0, w: 60, h: 40, d: 20, rx: 17, ry: -39, rz: 51 };
    const geometry = shape === 'box' ? new BoxGeometry(1, 1, 1) : new CylinderGeometry(.5, .5, 1, 512);
    const mesh = new Mesh(geometry, new MeshBasicMaterial());
    mesh.scale.set(p.w, p.h, p.d);
    mesh.position.set(p.x + p.w / 2, p.y + p.h / 2, p.z + p.d / 2);
    const rad = Math.PI / 180;
    mesh.rotation.set(rad * p.rx, rad * p.ry, rad * p.rz, 'XYZ');
    mesh.updateMatrixWorld();
    const ray = new Raycaster();
    for (const [view, image] of Object.entries(partProjections({ ...model, parts: [p] }))) {
      const side = view === 'side', back = view === 'back';
      const margin = side ? 4 : 0;
      for (let row = 0; row < 32; row++) for (let col = margin; col < 32 - margin; col++) {
        const x = (col + .5) * 100 / 32, y = 100 - (row + .5) * 100 / 32, z = 100 - (col - 4 + .5) * 100 / 24;
        if (side) ray.set(new Vector3(500, y, z), new Vector3(-1, 0, 0));
        else if (back) ray.set(new Vector3(100 - x, y, -500), new Vector3(0, 0, 1));
        else ray.set(new Vector3(x, y, 500), new Vector3(0, 0, -1));
        const covered = image.data[(row * 32 + col) * 4 + 3] > 0;
        assert.equal(covered, ray.intersectObject(mesh).length > 0, [shape, view, col, row].join(' '));
      }
    }
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});
