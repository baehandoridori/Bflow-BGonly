/** BAE경 다른 각도 창 (설계 5.6): 새로 그려야 하는 곳의 말, 같은 방 그림, 그리고 앞 버전 창에 있던 손잡이와 단추가 하나도 빠지지 않기. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { M, openAngle } from './helpers/baeAngleRig.ts';
import { clearWorld, doneRecord, startApp, until, world } from './helpers/baeMakeRig.ts';
import { benchPrefs } from '../src/features/bae-gyeong/state/benchPrefs.ts';
import { gapWord } from '../src/features/bae-gyeong/angle/gapWord.ts';

beforeEach(() => { clearWorld(); localStorage.clear(); });
const say = (n: number | null) => gapWord(n)!;
test('새로 그려야 하는 곳의 말', () => {
  assert.deepEqual([13, 14, 31, 32].map((v) => say(v).tone), ['ok', 'mid', 'mid', 'far']); assert.equal(gapWord(null), null);
  assert.equal(say(5).text, '원래 그림과 거의 똑같이 나와요.'); assert.equal(say(20).text, '회색 자리만 새로 그려요.'); assert.equal(say(60).text, '많이 지어내야 해요. 같은 방 그림을 넣거나 덜 돌려 보세요.');
});
test('끌기 방식은 이 PC 에 기억한다. 처음은 돌아가며 보기, 투시만은 기억하지 않는다', () => {
  assert.equal(benchPrefs.get('angleDrag'), 'orbit'); benchPrefs.set('angleDrag', 'look'); assert.equal(benchPrefs.get('angleDrag'), 'look');
  localStorage.setItem('bae-gyeong.angleDrag', '"vp"'); assert.equal(benchPrefs.get('angleDrag'), 'orbit');
});

/* ── 고르는 창 ── */
const row = (id: string, place: string) => doneRecord(id, { name: `${place} ${id}`, summary: { placeName: place, ratio: '16:9' } });
test('기준은 내 그림이나 파일 한 장, 같은 방 그림은 남은 자리만큼. 기준의 장소가 맨 위로 오고 이미 쓴 그림은 빠진다', async () => {
  world.rows = [row('a', '거실'), row('b', '거실')]; const app = await startApp(); const o = () => app.usePick.getState().open;
  void app.pickAngleBase('a'); assert.deepEqual([o().title, o().go, o().max, o().own, o().here, o().exclude], ['어느 그림의 각도를 바꿀까요', '이 그림으로 하기', 1, true, '거실', ['a']]); app.closePick();
  void app.pickAngleRoom('a', ['b'], 7); assert.deepEqual([o().title, o().go, o().max, o().own, o().here, o().exclude], ['같은 방의 어느 그림을 더할까요', '같은 방으로 넣기', 7, undefined, '거실', ['a', 'b']]); app.closePick();
  void app.pickAngleBase(null); assert.deepEqual([o().here, o().exclude], [null, []], '파일이 기준이면 장소를 모른다'); app.closePick();
});
test('그만두면 아무것도 돌아오지 않는다', async () => {
  const app = await startApp(); const p = app.pickAngleBase(null); await until(() => !!app.usePick.getState().open, '고르는 창'); app.closePick(); assert.equal(await p, null);
});

test('고른 기록은 그 기록의 그림으로 열린다: 깊이를 다시 재지 않고, 다른 사람의 그림이면 받아 온 그림 그대로', async () => {
  world.rows = [row('a', '거실')]; const app = await startApp(); const { baeAngleOfPick, baeAngleRecordTarget } = app; const blob = new Blob([new Uint8Array([1])], { type: 'image/png' });
  const t = await baeAngleOfPick({ jobId: 'a', name: '거실 창가', blob, w: 2048, h: 1152, preview: false }); const same = await baeAngleRecordTarget(world.rows[0], 'x');
  assert.deepEqual([t.kind, t.id, t.name, t.key, t.src], ['result', 'a', '거실 창가', same.key, same.src]);
  const team = await baeAngleOfPick({ jobId: 'z', name: '팀 거실', blob, w: 1600, h: 900, preview: true }); assert.deepEqual([team.kind, team.id, team.name], ['result', 'z', '팀 거실']);
  const file = await baeAngleOfPick({ jobId: null, name: '사진', blob: new File([new Uint8Array([9])], '사진.png', { type: 'image/png' }), w: 10, h: 10, preview: false }); assert.deepEqual([file.kind, file.id, file.name], ['file', undefined, '사진.png']);
});
test('팀 기록의 그림도 원래 자리로 다시 찾는다', async () => {
  const app = await startApp(); app.useBaeTeam.setState({ rows: [{ ...row('z', '교실'), userName: '동료' }] }); const t = await app.baeAngleResolve('z'); assert.deepEqual([t.id, t.name], ['z', '교실 z']); assert.equal(await app.baeAngleResolve('없음'), null);
});
test("기준을 바꿔 그렸으면 '각도 다시 맞추기'는 바꾼 그림으로 열린다", async () => {
  world.rows = [row('a', '거실'), row('b', '거실')]; const app = await startApp(); const g = () => app.useBaeAngle.getState(); const pick = (id: string) => app.baeAngleOfPick({ jobId: id, name: id, blob: new Blob([new Uint8Array([1])]), w: 1, h: 1, preview: false });
  g().openAngle(await pick('a')); const other = await pick('b'); assert.equal(app.useBaeMake.getState().win, 'angle'); g().drawAngle({ jobId: 'n', parentJobId: 'b', createdAt: '', label: '왼쪽 20°', line: '', size: [2048, 1152], order: { n: 0 }, memo: null, previews: { rough: '', roughNotes: null, refs: [] } }, other); assert.equal(app.useBaeMake.getState().win, null); await until(() => app.useBaeMake.getState().job.phase === 'stopped', '그리기');
  assert.equal(g().reopenAngle(), true); assert.equal(g().target.id, 'b');
});

/* ── 창의 부품 ── */
const draw = (name: string, c: any, more: object = {}) => renderToStaticMarkup(createElement(M[name], { c, u: c.getUi(), ...more }));
const noop = () => undefined;
const room = (c: any) => draw('AngleRoom', c, { onPick: noop, onFiles: noop });
test('방 그림의 네 벽은 실내에서만 나온다. 실외는 도면에서 자리를 잡는다', () => {
  const c = openAngle(); c.exWall(0, 'right'); const html = room(c);
  assert.equal((html.match(/data-w="/g) ?? []).length, 8, '두 장에 네 변씩'); assert.match(html, /data-w="right"[^>]*aria-pressed="true"/); assert.match(html, /방 그림에서, 그 그림이 바라보는 벽을 눌러 주세요/);
  const out = room(openAngle({}, 'parking')); assert.doesNotMatch(out, /data-w="/); assert.match(out, /도면에서 번호를 끌어 자리를 잡아 주세요/);
});
test('단추 둘은 늘 보이고, 여덟 장이 차면 못 누른다', () => {
  const c = openAngle(); assert.match(room(c), /내 그림에서 고르기/); assert.match(room(c), /파일에서 넣기/); assert.match(room(c), />2\/8</);
  c.ex = [...c.ex, ...c.ex, ...c.ex, ...c.ex].map((e: any) => ({ ...e })); const full = room(Object.assign(c, { snap: null })); assert.match(full, />8\/8</); assert.equal((full.match(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*(고르기|넣기)/g) ?? []).length, 2);
});
test('끈 그림은 다시 켤 수 있다고 말한다', () => { const c = openAngle(); assert.match(room(c), /끄고 견주기/); c.exToggle(0); assert.match(room(c), /다시 켜기/); });
test('앞 버전 창의 손잡이와 단추가 하나도 빠지지 않았다', () => {
  const c = openAngle(); c.exPick(0); c.back = { name: '원래 그림' }; c.snap = null;
  const all = ['AngleStage', 'AngleHands', 'AngleMore', 'AnglePaint'].map((n) => draw(n, c, { onMode: noop })).join('') + room(c);
  for (const name of [
    '정면', '왼쪽 20°', '오른쪽 20°', '왼쪽 45°', '오른쪽 45°', '높이서', '낮게', '투시만', '원래 그림', '원래 그림 기준으로', '소실점', '도면', '돌기', '거리', '카메라 높이', '고개', '원래 그림 화각', '실내', '실외',
    '1번 그림 크기', '1번 그림 눈높이', '빼기', '펜', '지우개', '색 집기', '색 직접 고르기', '굵기', '빨간 글씨', '빨간 화살표', '빨간 펜', '되돌리기', '모두 지우기',
  ]) assert.ok(all.includes(name), `'${name}'이(가) 없다`);
});
test("'투시만'에서는 손잡이 넷이 흐려지고 빨간 점이 나온다", () => {
  const c = openAngle({ still: () => true }); assert.doesNotMatch(draw('AngleHands', c), /is-vp/); c.setDragMode('vp'); assert.match(draw('AngleHands', c), /is-vp/); assert.doesNotMatch(draw('AngleStage', c, { onMode: noop }), /class="bae-ag-vp" hidden/);
});
test('그리는 동안에도 끌기 넷의 자리는 그대로다: 켜진 것이 없고, 누르면 그리기가 끝난다', () => {
  const c = openAngle({ still: () => true }); c.setTool('brush'); const html = draw('AngleStage', c, { onMode() {} });
  for (const name of ['돌아가며 보기', '고개 돌리기', '옆으로 옮기기', '투시만']) assert.match(html, new RegExp(`aria-pressed="false"[^>]*>${name}<`)); assert.match(html, /aria-pressed="true"[^>]*title="회색 자리/); c.close();
});
