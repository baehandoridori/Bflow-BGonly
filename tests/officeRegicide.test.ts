import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chooseRegicide, createRegicide, playRegicide, regicideCounter, regicideHp, regicideImmune,
  regicideName, regicidePlan, regicideValue,
} from '../src/features/office/cards/regicide.ts';

// Smaller hands, piles and castles let each rule run under an explicit, reproducible setup.
const table = (hand: number[], extra = {}) => ({
  ...createRegicide(2, 51), hands: [hand, []], castle: [10, 11], inn: [], ...extra,
});
function go(s, mask, turn = s.turn) {
  const snapshot = structuredClone(s);
  const t = playRegicide(s, turn, mask);
  assert.notEqual(t, s);
  assert.deepEqual(s, snapshot);
  assert.deepEqual(t, JSON.parse(JSON.stringify(t)));
  assert.equal(t.ply, s.ply + 1);
  return t;
}

test('Regicide deals by player count, keeps ranks in order and varies each rank by seed', () => {
  for (const n of [2, 3, 4]) {
    const s = createRegicide(n, 42);
    assert.deepEqual(s, createRegicide(n, 42));
    assert.notDeepEqual(s.hands, createRegicide(n, 43).hands);
    assert.equal(s.hands.length, n);
    assert.ok(s.hands.every(h => h.length === 9 - n));
    assert.deepEqual(s.castle.map(c => c % 13), [10,10,10,10,11,11,11,11,12,12,12,12]);
    assert.deepEqual([...s.inn, ...s.hands.flat(), ...s.castle].sort((a,b)=>a-b), Array.from({length: 50+n},(_,i)=>i));
  }
  assert.throws(() => createRegicide(1, 1));
  assert.throws(() => createRegicide(5, 1));
  assert.deepEqual([0, 23, 24, 25, 52, 53].map(regicideValue), [1, 10, 15, 20, 0, 0]);
  assert.deepEqual([0, 23, 37, 51, 52, 53].map(regicideName), ['♥A','♦J','♣Q','♠K','광대 루비','광대 제이드']);
});

test('Regicide refuses invalid combinations, non-integer and stale/out-of-turn input', () => {
  const s = table([0, 13, 26, 4, 17, 30, 52]);
  for (const mask of [-1, 1.5, 128, Infinity, NaN, 7, 56, 65, 68, 13]) assert.equal(playRegicide(s, 0, mask), s);
  assert.equal(playRegicide(s, 1, 1), s);
  assert.equal(chooseRegicide(s, 1), null);
  for (const mask of [0, 1, 3, 24, 33, 64]) assert.ok(regicidePlan(s, mask).legal);
  assert.equal(regicidePlan(table([1, 14, 27, 40]),15).damage,16);
  assert.equal(regicidePlan(table([2, 15, 28, 41]),15).legal,false);
});

test('Regicide three-card combo resolves total power on each suit, then only the remaining counter', () => {
  const s = table([15,28,41,9], {inn: [4,17,24,3,14,1,25,18,0,13,2]});
  const t = go(s, 7);
  assert.equal(t.phase, 'defend');
  assert.equal(t.damage,18);
  assert.equal(t.guard,9);
  assert.equal(regicideCounter(t),1);
  assert.equal(regicideHp(t),2);
  assert.deepEqual(t.hands, [[9,4,24,14,25,0], [17,3,1,18]]);
  assert.equal(playRegicide(t, 0, 0), t);
  const u = go(t, 32);
  assert.deepEqual(u.discard,[0]);
  assert.equal(u.turn,1);
  const v = go(u, 4);
  assert.equal(v.turn,1);
  assert.equal(v.guard,0);
  assert.equal(v.damage,0);
  assert.equal(v.inn[0],10);
  assert.deepEqual(v.discard,[0,15,28,41,1]);
});

test('Regicide hearts recover from the discard before diamonds draw; full hands are skipped', () => {
  const s = table([], {hands:[[2,15,4,5,6,7,8], [0,13,26,39,1,14,27]], castle:[36], discard:[3,16,9,22,12,51,43]});
  const t = go(s, 3);
  assert.equal(t.hands[0].length,7);
  assert.deepEqual(t.hands[1],s.hands[1]);
  assert.deepEqual(t,go(s,3));
  assert.equal(t.inn.length,4);
  assert.equal(t.discard.length,1);
  assert.ok(t.hands[0].slice(-2).every(c=>s.discard.includes(c)));
  assert.equal(go(table([0,15,7], {inn:[3,2,1],discard:[26]}),3).discard[0],26);
});

test('Regicide Jesters break immunity, reinstate prior spades, keep prior club damage and select a teammate', () => {
  const a = go(table([47,9], {castle:[49],hands:[[47,9],[52,32]]}), 1);
  assert.equal(a.guard,9);
  assert.equal(regicideCounter(a),10);
  const b = go(a,1);
  const c = go(b,1);
  assert.equal(c.phase,'choose');
  assert.equal(regicideImmune(c),-1);
  assert.equal(regicideCounter(c),1);
  assert.equal(c.damage,9);
  for (const code of [0,2,3,1.5]) assert.equal(playRegicide(c,1,code),c);
  assert.equal(go(c,1).turn,0);
  const d = go(table([52], {castle:[36],damage:6,table:[31]}),1);
  assert.equal(d.damage,6);
  assert.equal(regicidePlan(go(d,2),0).counter,10);
});

test('Regicide exact damage recruits a boss, overkill discards it, the same player goes again', () => {
  const exact = go(table([35]), 1);
  assert.equal(exact.inn[0], 10);
  assert.deepEqual(exact.discard,[35]);
  assert.equal(exact.turn, 0);
  assert.equal(exact.winners, null);
  const over = go(table([35], {damage:1}), 1);
  assert.deepEqual(over.discard,[10,35]);
  assert.equal(over.inn.length,0);
  const win = go(table([38], {castle:[12]}),1);
  assert.deepEqual(win.winners,[0,1]);
  assert.equal(regicideHp(win),0);
  assert.equal(chooseRegicide(win,0),null);
  assert.equal(playRegicide(win,0,0),win);
});

test('Regicide yields face counter damage, cannot chain around the table, impossible defence loses immediately', () => {
  const a = go(table([], {hands:[[9,52],[15,19]]}),0);
  assert.equal(a.phase,'defend');
  assert.equal(playRegicide(a,0,2),a);
  const b = go(a,1);
  assert.equal(b.turn,1);
  assert.equal(playRegicide(b,1,0),b);
  assert.equal(go(b,1).yields,0);
  assert.ok(regicidePlan(table([0,52]),1).fatal);
  assert.ok(!regicidePlan(table([13],{inn:[9]}),1).fatal);
  assert.deepEqual(go(table([0,52]),1).winners,[]);
  assert.deepEqual(go(table([9]),0).winners,null);
  assert.deepEqual(go(go(table([9]),0),1).winners,[]);
});

test('Regicide bots finish seeded sessions while preserving every card and hand limit', () => {
  for (const n of [2,3,4]) {
    const deck = Array.from({length: 50+n},(_,i)=>i);
    for(let seed=0;seed<16;seed++){
      let s = createRegicide(n,seed);
      while (s.winners === null) {
        assert.ok(s.ply < 220);
        const code = chooseRegicide(s,s.turn);
        assert.notEqual(code,null);
        const t = playRegicide(s,s.turn,code);
        assert.notEqual(s,t);
        assert.deepEqual([...t.hands.flat(),...t.inn,...t.discard,...t.table,...t.castle].sort((a,b)=>a-b), deck);
        assert.ok(t.hands.every(h=>h.length<=9-n));
        s=t;
      }
    }
  }
});
