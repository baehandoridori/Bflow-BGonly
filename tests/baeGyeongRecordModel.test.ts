/** BAE경 기록의 이어짐 (설계 5.7): 무엇에서 나왔고 무엇을 참고했나를 표로 만들고, 모으고 정렬한다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { baeAncestors, baeCanSetBase } from '../src/shared/bae/lineage.ts';
import { recChain, recGraph, recGroups, recSentence, slotText, type RecBy, type RecSort } from '../src/features/bae-gyeong/records/model.ts';
import { recActions, recSide } from '../src/features/bae-gyeong/records/side.ts';

type More = { parent?: string; at?: number; refs?: string[]; name?: string; place?: string; time?: string; kind?: string; marks?: number; rough?: string; scope?: string; by?: string; angle?: object };
const T0 = +new Date(2026, 10, 5, 9);
/** at 은 시간 (0 = 11월 5일 9시) */
const rec = (id: string, o: More = {}): any => ({
  id, kind: o.kind ?? 'new', status: 'done', parentJobId: o.parent ?? null, name: o.name ?? null, createdAt: new Date(T0 + (o.at ?? 0) * 3600e3).toISOString(), userName: '그린이', images: {}, result: { w: 2048, h: 1152 },
  summary: {
    ...(o.refs || o.rough ? { from: { bases: [], refs: o.refs ?? [], ...(o.rough ? { rough: o.rough } : {}) } } : {}), ...(o.place ? { placeName: o.place } : {}), ...(o.time ? { time: o.time } : {}), ...(o.angle ? { angle: o.angle } : {}),
    ...(o.kind === 'edit' ? { edit: { v: 1, scope: o.scope ?? (o.marks ? 'marks' : 'all'), by: o.by ?? 'picture', marks: Array.from({ length: o.marks ?? 0 }, (_, i) => ({ n: i + 1, kind: 'pin', x: 0.5, y: 0.5, say: '더 작게' })), whole: '' } } : {}),
  },
});
const name = (j: any): string => j.name ?? j.id; const all = () => true;
const G = () => recGraph([rec('a', { at: 1 }), rec('b', { parent: 'a', at: 2 }), rec('c', { parent: 'b', at: 3 }), rec('d', { parent: 'a', at: 4, refs: ['r'] }), rec('r', { at: 0 }), rec('z', { at: 9 })], name);

test('가족: 첫 그림에서 나온 것끼리, 참고로만 쓰인 그림은 가장 많이 쓴 가족에', () => {
  const [kin, lone] = recGroups(G(), { by: 'kin', sort: 'new', hit: all }); assert.equal(kin.id, 'a'); assert.deepEqual(kin.units, [['a'], ['d'], ['b', 'c'], ['r']]);
  assert.deepEqual([lone.title, lone.lone, lone.units], ['아직 이어지지 않은 그림', true, [['z']]]); assert.deepEqual([kin.kin, kin.count, kin.title], [true, 5, 'a']);
});
test('여러 가족이 참고한 그림은 많이 쓴 쪽에 간다. 참고로만 이어진 그림끼리도 한 가족이다', () => {
  const g = recGraph([rec('a', {}), rec('b', { parent: 'a', refs: ['r'] }), rec('p', {}), rec('q', { parent: 'p', refs: ['r'] }), rec('s', { parent: 'p', refs: ['r'] }), rec('r', {}), rec('x', { refs: ['y'] }), rec('y', {})], name);
  assert.equal(g.family.get('r'), 'p'); assert.equal(g.family.get('x'), g.family.get('y')); const got = recGroups(g, { by: 'kin', sort: 'new', hit: all }); assert.ok(!got.some((k) => k.lone));
});
test('정렬이 바뀌어도 첫 그림은 앞에 있고 갈래는 흩어지지 않는다', () => { for (const s of ['new', 'old', 'name', 'kin'] as RecSort[]) { const u = recGroups(G(), { by: 'kin', sort: s, hit: all })[0].units; assert.deepEqual(u[0], ['a'], s); assert.ok(u.some((x) => x.join() === 'b,c'), s); } });

const P = () => recGraph([rec('1', { at: 1, place: '거실', time: 'day' }), rec('2', { at: 2, parent: '1' }), rec('3', { at: 30, place: '골목', time: 'nightflat' }), rec('4', { at: 40, time: 'sunset' }), rec('5', { at: 26, place: '거실' }), rec('6', { at: 50 })], name);
const groups = (by: RecBy, sort: RecSort) => recGroups(P(), { by, sort, hit: all }); const titles = (by: RecBy, sort: RecSort) => groups(by, sort).map((g) => g.title);
test('묶음의 차례도 같이 바뀐다', () => {
  assert.deepEqual(titles('place', 'new'), ['골목', '거실', '장소를 안 적은 그림']); assert.deepEqual(titles('place', 'old'), ['거실', '골목', '장소를 안 적은 그림']); assert.deepEqual(titles('place', 'name'), ['거실', '골목', '장소를 안 적은 그림']);
  assert.deepEqual(titles('sky', 'new'), ['낮', '노을', '밤', '적히지 않은 그림']); assert.deepEqual(titles('sky', 'old'), ['낮', '노을', '밤', '적히지 않은 그림']);
  assert.deepEqual(groups('place', 'new')[1].units, [['5'], ['2'], ['1']]); assert.deepEqual(groups('none', 'old').map((g) => [g.title, g.units.flat().join('')]), [['', '125346']]);
});
test('장소와 시간대는 나온 그림에서 물려받는다', () => { const g = P(); assert.deepEqual([g.byId.get('2')!.place, g.byId.get('2')!.sky, g.byId.get('3')!.sky, g.byId.get('5')!.sky], ['거실', 'day', 'night', null]); });
test('만든 때: 하루를 넷으로', () => {
  assert.equal(slotText(+new Date(2026, 10, 5, 19)), '11월 5일 저녁'); assert.equal(slotText(+new Date(2026, 10, 5, 5, 59)), '11월 5일 새벽'); assert.equal(slotText(+new Date(2026, 10, 5, 6)), '11월 5일 오전'); assert.equal(slotText(+new Date(2026, 10, 5, 12)), '11월 5일 오후');
  assert.deepEqual(titles('when', 'old').slice(0, 2), ['11월 5일 오전', '11월 6일 오전']); assert.deepEqual(titles('when', 'new').at(-1), '11월 5일 오전');
});
test('묶음에 언제부터 언제까지인지 적는다. 만든 때로 모으면 어느 장소인지', () => {
  assert.equal(recGroups(G(), { by: 'kin', sort: 'new', hit: all })[0].span, '11월 5일'); assert.equal(groups('place', 'new')[1].span, '11월 5일~11월 6일'); assert.equal(groups('when', 'old')[0].span, '거실');
});

test('기준이 목록 밖이거나 돌고 돌아도 멈추지 않는다', () => {
  const g = recGraph([rec('x', { parent: 'gone' }), rec('p', { parent: 'q', at: 1 }), rec('q', { parent: 'p', at: 2 })], name); assert.deepEqual([g.byId.get('x')!.base, g.byId.get('x')!.far], [null, 'gone']);
  assert.deepEqual([g.byId.get('p')!.base, g.byId.get('q')!.base], [null, 'p'], '먼저 만든 것에서 끊는다'); assert.equal(g.family.get('q'), 'p'); assert.ok(recGroups(g, { by: 'kin', sort: 'new', hit: all }).length);
});
test('돌고 도는 잇기를 막는다', () => {
  const by = new Map([rec('a'), rec('b', { parent: 'a' }), rec('c', { parent: 'b' }), rec('z')].map((j) => [j.id, j])); assert.deepEqual(baeAncestors('c', by), ['b', 'a']);
  assert.equal(baeCanSetBase('a', 'c', by), false); assert.equal(baeCanSetBase('a', 'a', by), false); assert.equal(baeCanSetBase('z', 'c', by), true);
});
test('한 장도 없거나 한 장뿐이거나, 이름도 때도 같거나', () => {
  const g = (jobs: any[]) => recGroups(recGraph(jobs, name), { by: 'kin', sort: 'name', hit: all }); assert.deepEqual(g([]), []); assert.equal(g([rec('a', {})]).length, 1);
  assert.deepEqual(g(['n3', 'n1', 'n2'].map((id) => rec(id, { at: 5, name: '같은 이름' })))[0].units.flat(), ['n1', 'n2', 'n3']);
});
test('찾는 말에 맞는 그림이 있는 가족은 통째로, 다른 모으기는 맞는 것만', () => {
  const hit = (id: string) => id === 'c'; assert.deepEqual(recGroups(G(), { by: 'kin', sort: 'new', hit }).map((g) => [g.id, g.count]), [['a', 5]]); assert.deepEqual(recGroups(G(), { by: 'none', sort: 'new', hit })[0].units, [['c']]);
});
test('같은 러프에서 나온 그림은 한 가족이고, 그 러프가 묶음 머리에 선다', () => {
  const g = recGraph([rec('a', { rough: 'R', at: 1 }), rec('b', { rough: 'R', at: 2 }), rec('c', { parent: 'b', kind: 'edit', at: 3 }), rec('z', { rough: 'Q' })], name); const [kin, lone] = recGroups(g, { by: 'kin', sort: 'new', hit: all });
  assert.deepEqual([kin.rough, kin.units, lone.rough, lone.units], ['R', [['a'], ['b', 'c']], null, [['z']]]); assert.equal(recGroups(g, { by: 'none', sort: 'new', hit: all })[0].rough, null);
});

test('러프는 처음부터 그 러프로 그린 그림이 있을 때만 묶음 머리에 선다', () => {
  const rough = (jobs: any[]) => recGroups(recGraph(jobs, name), { by: 'kin', sort: 'new', hit: all })[0].rough;
  assert.equal(rough([rec('a', { rough: 'R' }), rec('b', { parent: 'a', kind: 'edit', rough: 'R' })]), 'R'); assert.equal(rough([rec('a', {}), rec('b', { parent: 'a', rough: 'R' }), rec('c', { parent: 'a', rough: 'R' })]), null, '모두 기준이 있는 그림이면 러프에서 나왔다고 하지 않는다');
});
test('고른 그림에서 위아래로 이어진 그림들', () => { assert.deepEqual(recChain(G(), 'b').sort(), ['a', 'b', 'c']); assert.deepEqual(recChain(G(), 'a').sort(), ['a', 'b', 'c', 'd']); assert.deepEqual(recChain(G(), 'z'), ['z']); });

const nm = (id: string): string | null => ({ a: '거실 낮', r: '소파', s: '창가', t: '문' } as Record<string, string>)[id] ?? null;
test('한 문장', () => {
  const say = (id: string, o: More) => recSentence(rec(id, o), nm);
  assert.equal(say('b', { kind: 'same', parent: 'a', refs: ['r'] }), '“거실 낮”을 기준으로, “소파”를 참고해서 그렸어요.'); assert.equal(say('b', { kind: 'same', parent: 'a' }), '“거실 낮”을 기준으로 그렸어요.');
  assert.equal(say('e', { kind: 'edit', parent: 'a', marks: 2 }), '“거실 낮”에서 2곳을 고쳤어요.'); assert.equal(say('e', { kind: 'edit', parent: 'a' }), '“거실 낮”을 전체 다시 그렸어요.');
  assert.equal(say('u', { kind: 'upscale', parent: 'a' }), '“거실 낮”을 4K로 키웠어요.'); assert.equal(say('n', { kind: 'denoise', parent: 'a' }), '“거실 낮”에서 노이즈를 뺐어요.'); assert.equal(say('l', { kind: 'layers', parent: 'a' }), '“거실 낮”을 레이어로 나눴어요.');
  assert.equal(say('g', { kind: 'angle', parent: 'a' }), '“거실 낮”을 다른 각도에서 그렸어요.'); assert.equal(say('g', { kind: 'angle', parent: 'a', angle: { fromId: 'a', sources: [{ id: 'r' }] } }), '“거실 낮”을 기준으로, “소파”를 참고해서 다른 각도에서 그렸어요.');
  assert.equal(say('n', {}), '새로 그린 배경이에요.'); assert.equal(say('n', { refs: ['r', 's', 't'] }), '“소파”, “창가” 외 1장을 참고해서 새로 그렸어요.'); assert.equal(say('i', { kind: 'import' }), '파일에서 불러온 그림이에요.');
  assert.equal(say('b', { kind: 'same', parent: 'gone' }), '목록 밖의 그림을 기준으로 그렸어요.'); assert.equal(say('u', { kind: 'upscale' }), '파일에서 불러온 그림을 4K로 키웠어요.', '기준이 적히지 않은 도구 작업은 불러온 그림이다'); assert.equal(say('e', { kind: 'edit', marks: 1 }), '파일에서 불러온 그림에서 1곳을 고쳤어요.');
});

const ME = { mine: true, busy: false, local: true };
test('고른 그림의 둘레', () => {
  assert.deepEqual(recSide(G(), 'd'), { base: 'a', far: null, refs: ['r'], kids: [], users: [] }); assert.deepEqual(recSide(G(), 'r').users, ['d']); assert.deepEqual(recSide(G(), 'a').kids, ['b', 'd']);
  assert.deepEqual(recSide(recGraph([rec('b', { parent: 'gone' })], name), 'b'), { base: null, far: 'gone', refs: [], kids: [], users: [] }); assert.deepEqual(recSide(G(), 'nope').kids, []);
});
test('할 수 있는 일', () => {
  const ids = (j: any, s = ME) => recActions(j, s).map((x) => x.id);
  assert.deepEqual(recActions(rec('b', { parent: 'a' }), ME).map((x) => x.label), ['고치기', '다른 각도로', '같은 장소 새 컷', '기준과 견주기', '이어진 것 모아 보기', '기준 정하기', '자세히 보기']);
  assert.deepEqual(ids(rec('t', {}), { ...ME, mine: false }), ['same', 'kin', 'open']); assert.ok(!ids(rec('n', {})).includes('compare')); assert.ok(!ids(rec('l', { kind: 'layers', parent: 'a' })).includes('fix'));
  assert.match(recActions(rec('n', {}), { ...ME, busy: true }).find((x) => x.id === 'fix')!.off!, /그리는 중/); assert.ok(recActions(rec('n', {}), ME).every((x) => x.off === null));
});
test('다 그리지 못한 그림이나 그림이 어디에도 없는 기록에서는 그릴 수 없다', () => {
  const failed = { ...rec('f', { parent: 'a' }), status: 'failed' }; assert.deepEqual(recActions(failed, ME).map((x) => x.id), ['kin', 'open']);
  const lost = recActions(rec('n', {}), { ...ME, local: false }); assert.match(lost.find((x) => x.id === 'angle')!.off!, /원본도 미리보기도/); assert.equal(lost.find((x) => x.id === 'open')!.off, null);
  assert.equal(recActions({ ...rec('n', {}), images: { result: 'https://x/a.jpg' } }, { ...ME, local: false }).find((x) => x.id === 'angle')!.off, null, '미리보기가 있으면 된다');
});
