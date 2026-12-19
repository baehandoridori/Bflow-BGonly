import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { CircleGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Raycaster, Vector3 } from 'three';
import { parseOfficeSavedArt } from '../src/shared/officeArt.ts';
import {
  OfficeArtStore,
  emptyOfficeArtLibrary,
  officeArtLibraryFromSaved,
  officeArtLibraryToSaved,
} from '../src/features/office/domain/officeArtStore.ts';
import {
  blockIndex,
  blockProjections,
  blockSample,
  officeBlocksToParts,
  readOfficeBlocks,
  type OfficeBlocks,
} from '../src/features/office/domain/officeBlocks.ts';
import { MAX_PARTS, readOfficeParts, validOfficeParts } from '../src/features/office/domain/officeParts.ts';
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

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('v1.170.0: the old block editor (쌓기 · 칠하기 · 깎기) is gone — the furniture made with it is still read, saved and drawn', () => {
  for (const gone of ['src/features/office/ui/OfficeBlockEditor.tsx', 'src/features/office/render/officeBlockView.ts', 'src/features/office/ui/office-blocks.css']) {
    assert.equal(existsSync(new URL(`../${gone}`, import.meta.url)), false, gone);
  }
  const section = read('src/features/office/ui/OfficeArtSection.tsx');
  assert.doesNotMatch(section, /OfficeBlockEditor|'이전 3D 가구'/);
  assert.doesNotMatch(read('src/features/office/OfficeView.tsx'), /office-blocks\.css/);
  const blocks = read('src/features/office/domain/officeBlocks.ts');
  assert.doesNotMatch(blocks, /export function changeBlock|BlockTool/, 'the editor\'s one-block change went with it');
  // what keeps the old furniture on the floor stays: reading it from its three faces, and its shape in the office
  assert.match(read('src/features/office/render/officeFurnitureMesh.ts'), /const blocks = model \? null : readOfficeBlocks\(projection\);/);
  assert.match(read('src/features/office/render/officeFurnitureMesh.ts'), /blocks \? blockGeometry\(blocks\) : null/);
  // its 고치기 moves it into the new 3D editor as a new piece (the old one stays), or says why it cannot
  assert.match(section, /const moved = art\.createArt\('stand', piece\.tw, piece\.th, parts\);/);
  assert.match(section, /onDraw\(moved\.id, true\);/);
  assert.match(section, /\{old\.get\(piece\.id\) !== null && <button type="button" className="office-deco-btn" onClick=\{\(\) => fix\(piece\)\}>고치기<\/button>\}/);
  assert.match(section, /export const OFFICE_ART_OLD_FIXED = '이전 방식 가구라 고칠 수 없어요 — 지우고 새로 만들어 주세요\.';/);
});

/** which box of the parts covers each block (in block steps of 12.5); -1 = none. Fails if two boxes cover one block. */
function covering(model: OfficeBlocks, parts: NonNullable<ReturnType<typeof officeBlocksToParts>>): Int32Array {
  const owner = new Int32Array(model.cells.length).fill(-1);
  parts.parts.forEach((p, n) => {
    for (let y = 0; y < model.height; y++) for (let z = 0; z < 8; z++) for (let x = 0; x < model.width; x++) {
      const cx = (x + 0.5) * 12.5, cy = (y + 0.5) * 12.5, cz = (z + 0.5) * 12.5;
      if (cx > p.x && cx < p.x + p.w && cy > p.y && cy < p.y + p.h && cz > p.z && cz < p.z + p.d) {
        const at = blockIndex(model, [x, y, z]);
        assert.equal(owner[at], -1, 'one block, one box');
        owner[at] = n;
      }
    }
  });
  return owner;
}

test('an old block piece moves into new 3D parts: the same blocks in the same colours, boxes of one colour, nothing changed in the original', () => {
  for (const kind of ['single', 'chair', 'table', 'shelf'] as const) for (const [width, height] of [[8, 8], [16, 8], [8, 16]] as const) {
    const model = blockSample(width, height, kind), before = model.cells.slice();
    const parts = officeBlocksToParts(model);
    if (!parts) { assert.equal(kind, 'shelf', `${kind} ${width}×${height} fits`); continue; }
    assert.equal(validOfficeParts(parts), true);
    assert.deepEqual([parts.width, parts.height], [width * 12.5, height * 12.5]);
    assert.ok(parts.parts.length <= MAX_PARTS);
    assert.ok(parts.parts.every((p) => p.shape === 'box' && !p.label && !p.finish && !p.rx && !p.ry && !p.rz));
    const owner = covering(model, parts);
    model.cells.forEach((ink, at) => {
      if (!ink) assert.equal(owner[at], -1, 'an empty block stays empty');
      else assert.equal(parts.parts[owner[at]]?.color, model.palette[ink - 1], 'a full block keeps its colour');
    });
    assert.deepEqual(model.cells, before);
  }
  // one block is one box; a block in the middle of nothing too
  assert.equal(officeBlocksToParts(blockSample(8, 8, 'single'))!.parts.length, 1);
  // more boxes than a piece can hold: not moved (the list says to make it again)
  assert.equal(officeBlocksToParts(blockSample(16, 16, 'shelf')), null);
  const checker = blockSample(8, 8, 'single');
  for (let y = 0; y < 8; y++) for (let z = 0; z < 8; z++) for (let x = 0; x < 8; x++) checker.cells[blockIndex(checker, [x, y, z])] = 1 + ((x + y + z) % 2);
  assert.equal(officeBlocksToParts(checker), null);
});

test('고치기 on an old piece makes a new 3D piece beside it (the new editor opens that one); the old piece is not written over', () => {
  const store = new OfficeArtStore({ initial: emptyOfficeArtLibrary() });
  const model = blockSample(8, 8, 'chair'), old = store.createArt('stand', 1, 1, model)!;
  const oldFaces = [old.pixels.data.slice(), old.side!.data.slice(), old.back!.data.slice()];
  const moved = store.createArt('stand', old.tw, old.th, officeBlocksToParts(readOfficeBlocks(old)!)!)!;
  assert.notEqual(moved.id, old.id);
  assert.ok(readOfficeParts(moved), 'the new one opens in the new 3D editor');
  assert.equal(readOfficeBlocks(moved), null);
  const kept = store.piece(old.id)!;
  assert.deepEqual([kept.pixels.data, kept.side!.data, kept.back!.data], oldFaces);
  assert.deepEqual(readOfficeBlocks(kept), model, 'the old one still reads (and is drawn) as before');
});

test('블록 표면만 만들며 윗면을 클릭할 수 있다. 2×2칸 최악의 배치에서도 정점 제한을 지킨다', () => {
  const single = blockSample(8, 8, 'single');
  const mesh = new Mesh(blockGeometry(single), blockMaterial());
  assert.equal(mesh.geometry.getAttribute('position').count, 24);
  const pick = new Raycaster(new Vector3(-1 / 16, 2, -1 / 16), new Vector3(0, -1, 0));
  const hit = pick.intersectObject(mesh, false)[0];
  assert.equal(hit.point.y, 1 / 8);
  assert.equal(hit.face?.normal.y, 1);
  const stacked = { ...single, cells: single.cells.slice() };
  stacked.cells[blockIndex(stacked, [3, 1, 3])] = 2;
  assert.equal(blockGeometry(stacked).getAttribute('position').count, 40);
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
