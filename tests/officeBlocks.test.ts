import test from 'node:test';
import assert from 'node:assert/strict';
import { CircleGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Raycaster, Vector3 } from 'three';
import { parseOfficeSavedArt } from '../src/shared/officeArt.ts';
import {
  OfficeArtStore,
  emptyOfficeArtLibrary,
  officeArtLibraryFromSaved,
  officeArtLibraryToSaved,
} from '../src/features/office/domain/officeArtStore.ts';
import { OfficePixelEditor } from '../src/features/office/domain/officePixelEditor.ts';
import {
  blockIndex,
  blockProjections,
  blockSample,
  changeBlock,
  readOfficeBlocks,
} from '../src/features/office/domain/officeBlocks.ts';
import { blockGeometry, blockMaterial } from '../src/features/office/render/officeBlockMesh.ts';
import { OfficeFurnitureKit } from '../src/features/office/render/officeFurnitureMesh.ts';

test('네 크기의 블록 가구는 그림 파일을 통해 내부의 색을 포함한 격자를 그대로 보존한다', () => {
  for (const width of [8, 16])
    for (const height of [8, 16]) {
      const store = new OfficeArtStore({ initial: emptyOfficeArtLibrary() });
      const model = blockSample(width, height, 'table');
      model.cells.forEach((_, i) => (model.cells[i] = 1 + (i % 16)));
      model.palette[15] = '#11aafa';
      const piece = store.createArt('stand', width / 8, height / 8, model)!;
      const written = officeArtLibraryToSaved(store.library());
      const read = parseOfficeSavedArt(JSON.parse(JSON.stringify(written)))!;
      assert.deepEqual(read.arts, written.arts);
      assert.deepEqual(readOfficeBlocks(officeArtLibraryFromSaved(read).arts[0]), model);
      assert.deepEqual(readOfficeBlocks(piece), model);
      assert.equal(store.createArt('floor', width / 8, height / 8, model), null);
      assert.equal(store.createArt('stand', 3 - width / 8, height / 8, model), null);
      // 구버전에서 보이는 세 면도 일반 그림이다. 옆면 여백은 전부 투명하다.
      assert.equal(piece.pixels.data[3], 255);
      assert.equal(piece.back!.data[3], 255);
      assert.equal(piece.side!.data[width * 8 + 3], 255);
      for (let i = 0; i < height * 4; i++) assert.equal(piece.side!.data[i * width * 16 + 3], 0);
    }
});

test('일반 그림 또는 다시 그린 가구는 일반 그림으로 유지하고, 크기와 인덱스가 잘못된 모델은 받지 않는다', () => {
  const store = new OfficeArtStore({ initial: emptyOfficeArtLibrary() });
  const ordinary = store.createArt('stand', 1, 1)!;
  assert.equal(readOfficeBlocks(ordinary), null);
  const model = blockSample(8, 8, 'chair');
  for (const key of ['pixels', 'side', 'back'] as const) {
    const projection = blockProjections(model);
    projection[key].data[156] ^= 1;
    const original = projection[key].data.slice();
    assert.equal(readOfficeBlocks(projection), null);
    assert.deepEqual(projection[key].data, original);
  }
  const corrupt = blockProjections(model);
  corrupt.side.data[12] ^= 1;
  assert.equal(readOfficeBlocks(corrupt), null);
  const invalid = blockProjections(model);
  invalid.pixels.w = 2 ** 30;
  assert.equal(readOfficeBlocks(invalid), null);
  assert.throws(() => blockSample(64, 16, 'shelf'));
  assert.throws(() => blockGeometry({ ...model, width: 2048 }));
  model.cells[2] = 255;
  assert.throws(() => blockProjections(model));
  assert.throws(() => blockGeometry(model));
});

test('쌓기·색칠·깎기와 세 방향 동시 되돌리기, 다시 실행', () => {
  const store = new OfficeArtStore({ initial: emptyOfficeArtLibrary() });
  const original = blockSample(8, 8, 'single'),
    piece = store.createArt('stand', 1, 1, original)!;
  const editor = new OfficePixelEditor({ onChange: (_doc, save) => store.touchArt(piece.id, save) });
  editor.open(store.artDoc(piece.id)!);
  const point: [number, number, number] = [3, 1, 3];
  assert.equal(changeBlock(original, point, 'paint', 10), original);
  assert.equal(changeBlock(original, [0, 8, 0], 'add', 5), original);
  const next = changeBlock(original, point, 'add', 10);
  assert.equal(next.cells[blockIndex(next, point)], 10);
  assert.equal(changeBlock(next, point, 'add', 1), next);
  const painted = changeBlock(next, point, 'paint', 8);
  assert.equal(painted.cells[blockIndex(next, point)], 8);
  assert.deepEqual(changeBlock(painted, point, 'erase', 1), original);
  const { pixels, side, back } = blockProjections(painted);
  editor.replaceAll({ A: pixels, S: side, B: back }, '');
  assert.deepEqual(readOfficeBlocks(piece), painted);
  editor.undo();
  assert.deepEqual(readOfficeBlocks(piece), original);
  editor.redo();
  assert.deepEqual(readOfficeBlocks(piece), painted);
  editor.close();
});

test('블록 표면만 만들며 윗면을 클릭할 수 있다. 2×2칸 최악의 배치에서도 정점 제한을 지킨다', () => {
  const single = blockSample(8, 8, 'single');
  const mesh = new Mesh(blockGeometry(single), blockMaterial());
  assert.equal(mesh.geometry.getAttribute('position').count, 24);
  const pick = new Raycaster(new Vector3(-1 / 16, 2, -1 / 16), new Vector3(0, -1, 0));
  const hit = pick.intersectObject(mesh, false)[0];
  assert.equal(hit.point.y, 1 / 8);
  assert.equal(hit.face?.normal.y, 1);
  assert.equal(blockGeometry(changeBlock(single, [3, 1, 3], 'add', 2)).getAttribute('position').count, 40);
  const large = blockSample(16, 16, 'shelf');
  for (let y = 0; y < 16; y++)
    for (let z = 0; z < 8; z++) for (let x = 0; x < 16; x++) large.cells[blockIndex(large, [x, y, z])] = (x + y + z) % 2;
  const geometry = blockGeometry(large);
  geometry.computeBoundingBox();
  assert.equal(geometry.getAttribute('position').count, 24576);
  assert.deepEqual(geometry.boundingBox?.min.toArray(), [-1, 0, -0.5]);
  assert.deepEqual(geometry.boundingBox?.max.toArray(), [1, 2, 0.5]);
});

test('배치한 가구들은 같은 입체를 공유하고 수정·회전·구버전 편집·삭제에 맞춰 갱신한다', () => {
  const released: unknown[] = [];
  const spriteGeometry = new PlaneGeometry(1, 1);
  const kit = new OfficeFurnitureKit({
    own: (thing) => thing,
    release: (thing) => {
      released.push(thing);
    },
    spriteGeometry,
    shadowGeometry: new CircleGeometry(1, 8),
    shadowMaterial: new MeshBasicMaterial(),
    fine: {},
  });
  const id = 'alice/art-s11-1';
  const apply = (kind: 'chair' | 'table') => {
    const projection = blockProjections(blockSample(8, 8, kind));
    assert.equal(kit.setArt(id, projection.pixels, projection), true);
  };
  apply('chair');
  const stamp = kit.artFaceSet(id),
    scene = new Group();
  kit.art(scene, id, 0);
  kit.art(scene, id, 0, 1);
  const first = scene.children[1] as Mesh,
    second = scene.children[3] as Mesh;
  const geometry = first.geometry,
    material = first.material;
  assert.notEqual(geometry, spriteGeometry);
  assert.equal(geometry, second.geometry);
  kit.setTurn(2);
  kit.relayArt(scene);
  assert.equal(first.geometry, geometry);
  apply('table');
  assert.notEqual(kit.artFaceSet(id), stamp);
  kit.relayArt(scene, id);
  assert.notEqual(first.geometry, geometry);
  assert.ok(released.includes(geometry));
  assert.equal(first.geometry, second.geometry);
  assert.equal(first.material, material);
  kit.setArt(id, blockProjections(blockSample(8, 8, 'chair')).pixels);
  kit.relayArt(scene, id);
  assert.equal(first.geometry, spriteGeometry);
  assert.ok(released.includes(material));
  kit.dropArt(id);
  assert.equal(kit.hasArt(id), false);
});
