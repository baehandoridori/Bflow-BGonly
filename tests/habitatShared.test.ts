import test from 'node:test';
import assert from 'node:assert/strict';
import type { Model } from '../src/features/habitat/types.ts';
import type { HabitatRecord } from '../src/shared/habitat.ts';
import { SharedWorld, REST_TICKS, fresh, restore, step, type Repository } from '../src/features/habitat/world.ts';
import tank, { ADULT_TICKS, DOLPHIN, MAX_FISH } from '../src/features/habitat/aquarium/model.ts';
import { samples } from '../src/features/habitat/aquarium/painting.ts';
import { cellContents, inCell } from '../src/features/habitat/aquarium/floor.ts';

type State = { edits: string; time: number };
const model: Model<State> = {
  create: () => ({ edits:'', time:0 }), valid: (s): s is State => typeof (s as State)?.edits === 'string',
  tick(s) { s.time++; }, act(s,a) { s.edits += a.tool; return s.edits; },
  presets:[{id:'start', label:'', hint:''}], stats: () => [], status: () => '', describe: s => s, tools: () => [],
};
function testRoom(initial: object | null = null) {
  let clock = 0;
  let current: HabitatRecord = { kind:'aquarium', revision:initial ? 1 : 0, savedAt:0, now:0, snapshot:initial, editor:'', conflict:false };
  const repo: Repository = {
    watch: () => () => {},
    read: async () => ({ ...current, now:clock }),
    save: async (expected, snapshot) => {
      if (current.revision !== expected) return { ...current, now:clock, conflict:true };
      current = { ...current, revision:expected + 1, snapshot, savedAt:clock, now:clock };
      return current;
    },
  };
  const room = () => new SharedWorld(model, 'aquarium', repo, () => {}, () => clock, 0);
  return { repo, room, advance: (ms:number) => { clock += ms; } };
}

test('공동 공간의 첫 저장 경쟁과 동시 편집은 입력을 각각 한 번만 반영한다', async () => {
  const { room } = testRoom();
  const a = room(), b = room();
  await Promise.all([a.open(), b.open()]);
  a.change({tool:'A'}); b.change({tool:'B'});
  assert.equal(b.world?.state.edits, 'B');
  await a.flush(); await b.flush();
  assert.equal(b.dirty, false);
  assert.equal(b.world?.state.edits, 'AB');
  await b.flush(); await a.retry();
  assert.deepEqual(a.world, b.world);
  assert.equal(a.world?.state.edits, 'AB');
  a.stop(); b.stop();
});

async function sharedTank(size = 21) {
  const initial = fresh(tank, 'aquarium', 81723);
  for (let i = initial.state.fish.length; i < size; i++) tank.act(initial.state, {tool:'adopt', value:1});
  const { repo } = testRoom(initial);
  const open = () => new SharedWorld(tank, 'aquarium', repo, () => {}, () => 0, 0);
  const a = open(), b = open();
  await Promise.all([a.open(), b.open()]);
  return { a, b, repo };
}

test('같은 칸을 먼저 바꾼 사람의 장식은 남겨 두고 앞줄의 독립적인 꾸미기는 다시 반영한다', async () => {
  const { a, b } = await sharedTank();
  const rear={row:0,col:1} as const;
  const front={row:2,col:1} as const;
  try {
    const expected=cellContents(b.world!.state,rear);
    a.change({tool:'lantern',cell:rear,expected});
    b.change({tool:'erase',cell:rear,expected});
    b.change({tool:'kelp',cell:front,expected:'empty'});
    await a.flush(); await b.flush(); await a.retry();
    assert.match(b.notice,/다른 사람/);
    assert.deepEqual(a.world,b.world);
    const t=b.world!.state;
    assert.equal(t.decor[inCell(t,rear)].kind,'lamp');
    assert.equal(t.decor[inCell(t,front)].kind,'kelp');
    assert.equal(b.dirty,false);
  } finally { a.stop(); b.stop(); }
});

test('그림 두 장이 마지막 한 자리를 다퉈도 40마리를 넘지 않고 거절된 그림은 뒤늦게 저장하지 않는다', async () => {
  const { a, b } = await sharedTank(MAX_FISH - 1);
  try {
    const paint = {tool:'paint', artist:'동명이인', name:'같은 이름'};
    a.change({...paint, artistId:'A', art:samples[0].art});
    b.change({...paint, artistId:'B', art:samples[1].art});
    assert.equal(b.world!.state.fish.at(-1)?.artistId, 'B');
    await Promise.all([a.flush(), b.flush()]);
    assert.equal(b.world!.state.fish.length, MAX_FISH);
    assert.equal(b.world!.state.fish.at(-1)?.artistId, 'A');
    assert.match(b.notice, /가득/);
    assert.equal(b.dirty, false);
    assert.equal(a.record!.revision, b.record!.revision);
    a.change({tool:'release', id:1}); await a.flush();
    await b.retry(); await b.flush();
    assert.equal(b.world!.state.fish.length, MAX_FISH - 1);
    assert.equal(b.world!.state.fish.some(f => f.artistId === 'B'), false);
  } finally { a.stop(); b.stop(); }
});

test('같은 번호로 새 물고기를 추가한 두 사람이 엇갈려도 확정 전 이름 변경·방생으로 다른 물고기를 건드리지 않는다', async () => {
  const { a, b } = await sharedTank();
  try {
    a.change({tool:'paint', art:samples[0].art, artistId:'A', name:'첫째'});
    b.change({tool:'adopt', value:1, name:'둘째'});
    const id = b.world!.state.serial;
    assert.equal(id, a.world!.state.serial);
    assert.match(b.change({tool:'rename', id, name:'엇갈림'}), /저장/);
    assert.match(b.change({tool:'release', id}), /저장/);
    await a.flush(); await b.flush();
    assert.deepEqual(b.world!.state.fish.slice(-2).map(f => [f.id, f.name]), [[id,'첫째'],[id+1,'둘째']]);
    b.change({tool:'rename', id:id+1, name:'새 이름'}); await b.flush();
    assert.equal(b.world!.state.fish.at(-1)?.name, '새 이름');
  } finally { a.stop(); b.stop(); }
});

function readyToHatch() {
  const world = fresh(tank, 'aquarium', 81723);
  world.state.care = 440;
  world.state.fish.forEach(f => { f.full = 100; });
  return world;
}

test('아직 저장되지 않은 치어의 이름 변경·방생을 같은 번호의 동료 그림에 다시 적용하지 않는다', async () => {
  for (const tool of ['rename','release']) {
    const { repo } = testRoom(readyToHatch());
    const open = () => new SharedWorld(tank, 'aquarium', repo, () => {}, () => 0, 0);
    const a = open(), b = open();
    try {
      await Promise.all([a.open(), b.open()]);
      a.change({tool:'paint', art:samples[0].art, artistId:'A', name:'동료 그림'});
      await a.flush();
      step(tank,b.world!,10);
      const fry = b.world!.state.fish.at(-1)!;
      assert.equal(fry.id, 22);
      assert.equal(fry.age, 0);
      b.change({tool,id:fry.id,name:'내 치어'});
      assert.ok(b.dirty);
      await b.flush(); await a.retry();
      for (const viewer of [a,b]) {
        const fish = viewer.world!.state.fish.find(f => f.id === fry.id);
        assert.equal(fish?.artistId, 'A');
        assert.equal(fish?.name, '동료 그림');
        assert.equal(viewer.record!.revision, 2);
      }
      assert.equal(b.dirty, false);
      assert.match(b.notice, /다시 선택/);
    } finally { a.stop(); b.stop(); }
  }
});

test('단독으로 먼저 저장한 치어의 이름은 확정되며 이후 편집도 정상적으로 저장한다', async () => {
  const { repo } = testRoom(readyToHatch());
  const a = new SharedWorld(tank, 'aquarium', repo, () => {}, () => 0, 0);
  try {
    await a.open();
    step(tank,a.world!,10);
    a.change({tool:'rename', id:22, name:'파랑'});
    await a.flush();
    assert.equal(a.world!.state.fish.at(-1)?.name, '파랑');
    a.change({tool:'release', id:22}); await a.flush();
    assert.equal(a.world!.state.fish.length, 21);
    assert.equal(a.record!.revision, 3);
    assert.equal(a.notice, '');
  } finally { a.stop(); }
});

test('이름 변경과 방생이 엇갈리면 마지막 이름을 보존하고 사라진 물고기를 되살리지 않는다', async () => {
  const { a, b } = await sharedTank();
  try {
    a.change({tool:'rename', id:1, name:'민트'});
    b.change({tool:'rename', id:1, name:'라임'});
    await a.flush(); await b.flush(); await a.retry();
    assert.equal(a.world!.state.fish[0].name, '라임');
    a.change({tool:'release', id:1});
    b.change({tool:'rename', id:1, name:'레몬'});
    await a.flush(); await b.flush();
    assert.match(b.notice, /찾을 수 없어요/);
    assert.equal(b.dirty, false);
    assert.equal(b.world!.state.fish.some(f => f.id === 1), false);
    assert.equal(b.record!.revision, a.record!.revision);
  } finally { a.stop(); b.stop(); }
});

test('두 번 연속 저장 번호가 엇갈리면 최신본을 보존하고 무한 재시도하지 않는다', async () => {
  const { a, b, repo } = await sharedTank();
  let attempts = 0;
  try {
    repo.save = async expected => {
      attempts++;
      const current = fresh(tank, 'aquarium', 81723);
      tank.act(current.state, {tool:'rename', id:1, name:'다른 편집 '+attempts});
      return {...a.record!, revision:expected + 1, snapshot:current, conflict:true};
    };
    a.change({tool:'adopt', value:3});
    await a.flush(); await a.flush();
    assert.equal(attempts, 2);
    assert.equal(a.dirty, false);
    assert.match(a.notice, /저장하지 못/);
    assert.equal(a.world!.state.fish[0].name, '다른 편집 2');
    assert.equal(a.world!.state.fish.length, b.world!.state.fish.length);
  } finally { a.stop(); b.stop(); }
});

test('저장 도중 수조를 닫아도 추가 입력을 한 번만 반영하고 재접속 때 불러온다', async () => {
  const { a, b } = await sharedTank();
  try {
    a.change({tool:'feed', x:.4});
    const saving = a.flush();
    a.change({tool:'feed', x:.6});
    a.stop();
    await saving;
    await b.retry();
    assert.equal(b.world!.state.food.length, 12);
    assert.equal(b.record!.revision, 3);
  } finally { b.stop(); }
});

test('앱 종료 신호는 저장 중에 추가된 입력도 대기 시간을 건너뛰어 한 번만 보낸 뒤 끝난다', {timeout: 2000}, async () => {
  const { repo } = testRoom(fresh(model, 'aquarium', 81723));
  const a = new SharedWorld(model, 'aquarium', repo, () => {}, () => 0, 60000);
  let release!: () => void;
  const blocker = new Promise<void>(resolve => { release = resolve; });
  const save = repo.save;
  const seen: number[] = [];
  repo.save = async (rev, snapshot) => {
    seen.push(rev);
    if (seen.length === 1) await blocker;
    return save(rev, snapshot);
  };
  try {
    await a.open();
    a.change({tool:'A'});
    const first = a.flush();
    a.change({tool:'B'});
    let flushed = false;
    const closing = a.flushNow().then(() => { flushed = true; });
    await Promise.resolve();
    assert.equal(flushed, false);
    assert.deepEqual(seen, [1]);
    release();
    await Promise.all([first, closing, a.flushNow()]);
    assert.equal(a.dirty, false);
    assert.deepEqual(seen, [1,2]);
    assert.equal(a.world!.state.edits, 'AB');
  } finally { release(); a.stop(); }
});

test('깨진 공동 저장본을 빈 수조로 덮어쓰지 않고 읽을 수 있을 때까지 기다린다', async () => {
  const intact = fresh(tank, 'aquarium', 81723);
  const { repo } = testRoom({...intact, state:{...intact.state, fish:[]}});
  let writes = 0;
  repo.save = async () => { writes++; throw Error('손상된 저장본 덮어쓰기'); };
  const a = new SharedWorld(tank, 'aquarium', repo, () => {}, () => 0, 0);
  try {
    await a.open();
    assert.ok(a.error);
    assert.equal(a.world, undefined);
    a.change({tool:'feed'}); await a.flush();
    assert.equal(writes, 0);
    const record = await repo.read();
    repo.read = async () => ({...record, snapshot:intact});
    await a.retry();
    assert.deepEqual(a.world, intact);
    assert.equal(a.error, '');
  } finally { a.stop(); }
});

test('연속해서 동시에 그려도 다음 저장 주기 전까지 두 사람의 동작을 함께 보관한다', async () => {
  const { repo, advance } = testRoom();
  let time = 0;
  const open = () => new SharedWorld(model, 'aquarium', repo, () => {}, () => time);
  const a = open(), b = open();
  await Promise.all([a.open(), b.open()]);
  for(let n=1; n<=10; n++) {
    a.change({tool:'A'}); b.change({tool:'B'});
    await a.flush(); await b.flush();
    assert.equal(b.dirty, false);
    assert.equal(b.world?.state.edits.length, 2*n);
    advance(5300); time+=5300;
  }
  a.stop(); b.stop();
});

test('저장 도중 추가한 명령 보존, 실패 시 확정 상태로 복구', async () => {
  const { repo, room } = testRoom();
  const a = room(); await a.open();
  a.change({tool:'A'});
  const writing = a.flush();
  a.change({tool:'B'}); await writing;
  assert.equal(a.world?.state.edits, 'AB');
  repo.save = async () => { throw Error('network'); };
  await a.flush();
  assert.equal(a.world?.state.edits, 'A');
  assert.ok(a.error); assert.equal(a.dirty, false);
  await a.retry(); assert.equal(a.error, '');
  a.stop();
});

test('먹이 저장 실패와 같은 저장 번호 재접속 뒤에도 다 자란 돌고래의 시간이 되감기지 않는다', async () => {
  const { repo, advance } = testRoom(fresh(tank,'aquarium',81723));
  let clock = 0;
  const open = () => new SharedWorld(tank,'aquarium',repo,()=>{},()=>clock,0);
  const a = open(), b = open();
  try {
    await Promise.all([a.open(),b.open()]);
    clock += 125000;
    advance(125000);
    a.advance(); b.advance();
    const dolphin = () => a.world!.state.fish.find(f => f.kind === DOLPHIN)!;
    assert.equal(dolphin().age,ADULT_TICKS);
    a.change({tool:'feed'});
    const save = repo.save;
    repo.save = async () => { throw Error('network'); };
    await a.flush();
    assert.ok(a.error);
    assert.equal(dolphin().age,ADULT_TICKS);
    assert.deepEqual(a.world,b.world);
    repo.save = save;
    // The server continued running while this client's clock was suspended.
    advance(4000);
    await a.retry(); await b.retry();
    assert.equal(a.error,'');
    assert.equal(a.record!.revision,1);
    assert.equal(a.world!.tick,1290);
    assert.equal(dolphin().age,ADULT_TICKS);
    a.change({tool:'feed'}); await a.flush(); await b.retry();
    assert.equal(a.world!.state.food.length,6);
    assert.deepEqual(a.world,b.world);
    assert.equal(dolphin().age,ADULT_TICKS);
  } finally { a.stop(); b.stop(); }
});

test('늦게 들어온 사람과 같은 시각까지 진행하고 방치된 공간은 휴식한다', async () => {
  const { room, advance } = testRoom();
  const a = room(); await a.open();
  advance(5590); a.advance(); assert.equal(a.world?.tick, 55);
  assert.equal(a.renderFraction,.09);
  const b = room(); await b.open(); assert.deepEqual(b.world, a.world);
  advance(8e8); a.advance(); b.advance();
  assert.equal(a.world?.tick, REST_TICKS);
  assert.equal(a.renderFraction,0);
  assert.deepEqual(b.world, a.world);
  a.change({tool:'wake'}); await a.flush(); advance(120); a.advance();
  assert.equal(a.world?.tick, REST_TICKS + 1);
  a.stop(); b.stop();
});

test('다른 세계, 미래 버전, 깨진 저장본은 거절한다', () => {
  const w = fresh(model,'aquarium',11);
  assert.throws(() => restore(model,'aquarium',{...w, kind:'island'}));
  for (const wrong of [{version:2}, {tick:1.25}, {state:null}]) {
    assert.throws(() => restore(model,'aquarium',{...w,...wrong}));
  }
});
