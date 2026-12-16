import assert from 'node:assert/strict';
import test from 'node:test';
import { OfficeChairGame } from '../src/features/office/domain/officeChairGame.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { parseOfficeDeed, type OfficeLiveDeed } from '../src/shared/officeDeed.ts';
import { OfficePlay } from '../src/features/office/domain/officePlay.ts';
import type { OfficePlayPerson } from '../src/features/office/domain/officePlayTypes.ts';

function arena(power: number, chairs: number[] = [], walkers: number[] = [], empty: number[] = []) {
  const seats = [3.5, ...chairs, ...empty].map((x, i) => ({ id: 's' + i, x, z: 4.5 }));
  const riders = new Map(seats.slice(0, 1 + chairs.length).map((seat,i) => ['u' + i,seat.id]));
  const grid = buildOfficeGrid({ rooms: [{id:'room',name:'복도',rects:[{x:0,z:0,w:32,d:12}],floor:'#888888',wall:'#888888'}], wallItems:[] },
    seats.map(({x,z})=>({ x0:x-.3, x1:x+.3, z0:z-.3, z1:z+.3 })));
  const drivers: OfficePlayPerson[] = [4.5, ...walkers].map((x,i) => ({ u: 'd'+i, x, z:4.5, moving:false, walkT:0, dir:'R', seated:false, plays:true }));
  const messages: OfficeLiveDeed[] = [], counts: string[] = [], hits: string[] = [];
  const play = new OfficePlay({
    world: { me:()=> 'd0', grid:()=>grid, people:()=>drivers, free:()=>true },
    onActivity:key=>counts.push(key), send:d=>messages.push(d),
    say:()=>{}, tell:()=>{}, note:()=>{},
    place:(u,p)=>Object.assign(drivers.find(d=>d.u===u)!,p),
  });
  const game = new OfficeChairGame({
    me:()=> 'd0', drivers:()=>drivers, grid:()=>grid, riders:()=>riders, seats:()=>seats, ways:()=>[],
    strength:()=>power, draw:()=>{}, send:d=>messages.push(d),
    knock:(by,u,vx,vz)=>{
      if (!play.chairHit(by,u,vx,vz)) return false;
      hits.push(u);
      return true;
    },
  });
  function launch() {
    assert.equal(game.interact(game.nearest(drivers[0],1.25),drivers[0]),true);
    assert.equal(game.interact(null,drivers[0]),true);
  }
  function advance(seconds:number, fps = 60) {
    for (let i=0; i<Math.round(fps*seconds); i++) {
      play.step(1/fps,false);
      game.step(1/fps,false);
    }
  }
  return { game, play, drivers, messages, counts, hits, launch, advance, riders };
}

test('동료와 연달아 부딪힌 세 의자는 각자 움직이고 원래 자리로 복귀한다. 저속 화면에서도 같은 결과', () => {
  const a = arena(4,[7.5,9.5]), b = arena(0,[7.5,9.5]);
  a.launch();
  for (const d of a.messages) {
    const deed = parseOfficeDeed(JSON.parse(JSON.stringify(d)));
    assert.ok(deed?.k==='j');
    if (deed.a==='push') assert.equal(deed.power,4);
    assert.ok(b.game.apply('d0',deed));
  }
  a.advance(2,120); b.advance(2,12);
  const positions = (game:OfficeChairGame) => ['u0','u1','u2'].map(user=>game.pose(user)?.x ?? -1);
  const x = positions(a.game);
  assert.deepEqual(x,positions(b.game));
  assert.ok(x[0] > 4.5 && x[0] < 7.5 && x[1] > 7.5 && x[1] < 9.5 && x[2] > 11, String(x));
  a.advance(7); b.advance(7);
  assert.equal(a.game.active,false);
  assert.equal(b.game.active,false);
  assert.equal(a.messages.length,2);
  assert.equal(b.messages.length,0);
  for(const power of [-2,5,1.5,'1',Infinity]) {
    assert.equal('power' in parseOfficeDeed({...a.messages[1],power})!,false);
  }
});

test('서 있는 동료에게 한 번만 충격을 주며, 강할수록 더 멀리 구른다. 던진 전적에는 포함하지 않는다', () => {
  const hit = (level:number) => {
    const a = arena(level,[],[7.5]);
    a.launch(); a.advance(.6);
    assert.ok(a.play.poseOf('d1')!.roll !== 0);
    a.advance(7);
    assert.deepEqual(a.hits,['d1']);
    assert.deepEqual(a.counts,[]);
    assert.equal(a.play.poseOf('d1'),null);
    assert.equal(a.drivers[0].x,4.5);
    return a.drivers[1].x;
  };
  const soft = hit(0), hard = hit(4);
  assert.ok(soft>8 && hard>soft+1, [soft,hard].join(','));
});

test('한 화면에만 있는 시험용 인물은 의자 경로와 뒤쪽 동료의 충돌을 바꾸지 않는다', () => {
  const host = arena(4, [], [9.5, 6.5]), peer = arena(0, [], [9.5]);
  Object.assign(host.drivers[2], { u: 'office-dummy-1', dummy: true });
  host.launch();
  for (const deed of host.messages) {
    assert.ok(deed.k === 'j' && peer.game.apply('d0', deed));
  }
  for (let i = 0; i < 120; i++) {
    host.advance(1/60);
    peer.advance(1/60);
    assert.deepEqual(host.game.pose('u0'), peer.game.pose('u0'));
  }
  assert.deepEqual(host.hits, ['d1']);
  assert.deepEqual(host.hits, peer.hits);
  assert.equal(host.drivers[1].x, peer.drivers[1].x);
  assert.equal(host.drivers[2].x, 6.5);
});

test('살짝 비껴 맞은 동료는 옆으로 밀리고, 느려진 의자는 원래 가던 방향을 일부 유지한다', () => {
  const a = arena(1,[],[7.5]);
  a.drivers[1].z += .46;
  a.launch(); a.advance(1.5);
  const sliding = a.game.pose('u0')!;
  assert.ok(sliding.x > 8 && sliding.z < 4.3);
  a.advance(3);
  assert.deepEqual(a.hits,['d1']);
  assert.ok(a.drivers[1].z > 5.3 && a.drivers[1].x > 7.9);
});

test('빈 의자에서는 튕기고, 장난을 껐거나 앉은 팀원에게는 충격을 주지 않는다', () => {
  const a = arena(4,[],[5.5,6.5,10.5],[8.5]);
  a.drivers[1].plays = false;
  a.drivers[2].seated = true;
  a.launch(); a.advance(1.8);
  assert.ok(a.game.pose('u0')!.x < 8);
  assert.deepEqual(a.hits,[]);
});

test('다른 팀원도 굴러가던 의자를 잡고 밀 수 있고, 원래 주도자가 보낸 늦은 취소는 무시한다', () => {
  const a = arena(0,[],[8.5]);
  a.drivers[1].z = 5.4;
  a.launch(); a.advance(.6);
  const caught = a.game.pose('u0')!;
  assert.ok(caught.x > 7);
  assert.equal(a.game.nearest(a.drivers[0],1.25),null,'빈 원래 자리에서는 못 잡는다');
  assert.ok(a.game.apply('d1',{v:1,k:'j',a:'tow',to:'u0'}));
  assert.deepEqual(a.game.pose('u0')!.x,caught.x);
  assert.equal(a.game.apply('d0',{v:1,k:'j',a:'drop',to:'u0'}),false);
  a.advance(5);
  assert.ok(Math.abs(a.game.pose('u0')!.z-5.4)<.1);
  assert.ok(a.game.apply('d1',{v:1,k:'j',a:'push',to:'u0',x:8.5,z:5.4,d:'R'}));
  a.advance(2);
  assert.ok(a.game.pose('u0')!.x > 14);
  a.advance(7);
  assert.equal(a.game.active,false);
});
