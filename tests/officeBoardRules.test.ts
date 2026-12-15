// node --experimental-strip-types --test tests/officeBoardRules.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, legalActions, chooseAction, applyAction, gameRules, gameStatus } from '../src/features/office/board/index.ts';
import { chessActions, playChess } from '../src/features/office/board/chess.ts';

const copy = s => JSON.parse(JSON.stringify(s));
const at = x => 'abcdefgh'.indexOf(x[0]) + 8 * (8 - Number(x[1]));
function play(s, action) {
  const before = copy(s), next = applyAction(s, action);
  assert.notEqual(next, s, JSON.stringify(action)); assert.deepEqual(s, before);
  assert.deepEqual(copy(next), next);
  return next;
}
const chessMove = (s, text) => play(s, {type:'move',from:at(text.slice(0,2)),to:at(text.slice(2,4)),promotion:text[4]});
const placing = (s, to) => play(s, { type: 'place', to });
function position(fen, turn=0, castling=0) {
  const s = createGame('chess');
  const board = [];
  for (const c of fen.replaceAll('/','')) {
    if (/\d/.test(c)) board.push(...Array(Number(c)).fill(0));
    else board.push(('pnbrqk'.indexOf(c.toLowerCase())+1) * (c===c.toUpperCase()?1:-1));
  }
  assert.equal(board.length,64);
  return { ...s, board, turn, castling, history:[] };
}
const can = (s, move) => legalActions(s).some(a=>a.from===at(move.slice(0,2))&&a.to===at(move.slice(2)));
function perft(s, depth) {
  const opts=chessActions(s);
  return depth===1?opts.length:opts.reduce((n,a)=>n+perft(playChess(s,a),depth-1),0);
}

test('Chess legal nodes, opening and castling-heavy position',()=>{
  const opening=createGame('chess'), kiwipete=position('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R',0,15);
  assert.deepEqual([1,2,3].map(d=>perft(opening,d)),[20,400,8902]);
  assert.deepEqual([1,2,3].map(d=>perft(kiwipete,d)),[48,2039,97862]);
});
test('Castling moves both pieces, disallows crossing check and loses rights permanently',()=>{
  const s=position('r3k2r/8/8/8/8/8/8/R3K2R',0,15);
  assert.ok(can(s,'e1g1')&&can(s,'e1c1'));
  const short=chessMove(s,'e1g1');
  assert.equal(short.board[at('f1')],4);assert.equal(short.board[at('g1')],6);assert.equal(short.castling,12);
  const long=chessMove(short,'e8c8');
  assert.equal(long.board[at('c8')],-6);assert.equal(long.board[at('d8')],-4);assert.equal(long.castling,0);
  const attacked=position('r3kr2/8/8/8/8/8/8/R3K2R',0,15);
  assert.equal(can(attacked,'e1g1'),false);
  const returned=['h1h2','h8h7','h2h1','h7h8'].reduce(chessMove,s);
  assert.equal(can(returned,'e1g1'),false);
});
test('En passant has a one-turn window, removes the pawn and cannot expose the king',()=>{
  const s=['e2e4','a7a5','e4e5','d7d5'].reduce(chessMove,createGame('chess'));
  assert.equal(s.enPassant,at('d6'));assert.ok(can(s,'e5d6'));
  const after=chessMove(s,'e5d6');assert.equal(after.board[at('d5')],0);assert.equal(after.scores[0],1);
  assert.equal(can(['a2a3','a5a4'].reduce(chessMove,s),'e5d6'),false);
  const pinned=position('k3r3/8/8/3pP3/8/8/8/4K3');pinned.enPassant=at('d6');
  assert.equal(can(pinned,'e5d6'),false);
});
test('Four promotion choices, mate, stalemate, repetition, fifty moves and insufficient material',()=>{
  const promotion=position('4k3/P7/8/8/8/8/8/4K3');
  assert.deepEqual(['q','r','b','n',''].map(v=>chessMove(promotion,'a7a8'+v).board[0]),[5,4,3,2,5]);
  const mate=['f2f3','e7e5','g2g4','d8h4'].reduce(chessMove,createGame('chess'));
  assert.deepEqual(mate.winners,[1]);assert.ok(mate.check);assert.match(mate.message,/체크메이트/);
  const stale=chessMove(position('k7/8/2K5/2Q5/8/8/8/8'),'c5b6');
  assert.deepEqual(stale.winners,[]);assert.equal(stale.check,false);assert.match(stale.message,/스테일/);
  const repeated=['g1f3','g8f6','f3g1','f6g8'];
  assert.match([...repeated,...repeated].reduce(chessMove,createGame('chess')).message,/3회/);
  assert.match(chessMove({...createGame('chess'),halfmove:99},'g1f3').message,/50수/);
  assert.deepEqual(chessMove(promotion,'a7a8n').winners,[]);
});
test('Gomoku edges, crossing rows, winning cells, NPC blocks immediate loss',()=>{
  for(const delta of [1,14,15,16]) {
    const first=delta===14?4:0;
    const almost=[first,117,first+delta,121,first+2*delta,140,first+3*delta,161].reduce(placing,createGame('gomoku'));
    const win=placing(almost,first+4*delta);
    assert.deepEqual(win.winners,[0]);assert.equal(win.line.length,5);
  }
  const wrap=[12,180,13,182,14,186,15,188,16].reduce(placing,createGame('gomoku'));
  assert.equal(wrap.winners,null);
  const defend=[0,180,1,182,2,186,3].reduce(placing,createGame('gomoku'));
  assert.equal(chooseAction(defend).to,4);
});
test('Othello flip, forced pass, end when neither side can place',()=>{
  const s=createGame('othello');
  assert.deepEqual(legalActions(s).map(a=>a.to),[19,26,37,44]);
  const n=placing(s,19);assert.deepEqual(n.scores,[4,1]);assert.deepEqual(n.flipped,[27]);
  const board=Array(64).fill(1);board[0]=board[63]=0;board[1]=board[62]=2;
  const forced=placing({...s,board},0);assert.equal(forced.passed,1);assert.equal(forced.turn,0);
  assert.deepEqual(placing(forced,63).winners,[0]);
});
test('Deterministic replay with legal NPC moves across all three games, terminal states reject moves',()=>{
  for(const id of ['gomoku','othello','chess']){
    const num=2;
    let s=createGame(id,num,525);
    assert.deepEqual(s,createGame(id,num,525));assert.ok(gameRules(id).length);
    assert.equal(applyAction(s,{type:'place',to:-1}),s);
    for(let i=0;i<320&&s.winners===null;i++){
      const a=chooseAction(s);assert.ok(a);assert.deepEqual(a,chooseAction(copy(s)));
      assert.ok(legalActions(s).some(m=>JSON.stringify(m)===JSON.stringify(a)));
      s=play(s,a);
    }
    assert.notEqual(s.winners,null,id);
    assert.ok(gameStatus(s));assert.deepEqual(legalActions(s),[]);assert.equal(chooseAction(s),null);
    assert.equal(applyAction(s,s.last),s);
  }
});
