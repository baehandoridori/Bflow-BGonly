// 사무실 v1.162.0 조각 ②: 책상 하나의 창의 셈(domain/officeSpot.ts) — 무대에 줄 지도, 누가 지우고 떼는지, 못 본 쪽지, 그리던 낙서, 때를 적는 글.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { OfficeSticky } from '../src/shared/officeTogether.ts';
import { officeDoodleBlank } from '../src/features/office/domain/officeDoodle.ts';
import type { OfficeDoodle } from '../src/features/office/domain/officeDoodle.ts';
import { fillOfficeRect } from '../src/features/office/domain/officePixels.ts';
import {
  officeCanErase, officeCanUnstick, officeDeskPaperPlace, officeSpotDraft, officeSpotDrawn, officeSpotMap, officeSpotTime, officeStickFull, officeStickiesFresh, officeStickiesLatest,
  officeStickyFit,
} from '../src/features/office/domain/officeSpot.ts';

const art = (hex = '#ff0000') => { const px = officeDoodleBlank(); fillOfficeRect(px, hex, 2, 2, 5, 5); return px; };
const doodle = (version: number, by = 'u2', pixels: OfficeDoodle['pixels'] = art()): OfficeDoodle => ({ version, by, at: '2026-12-15T05:20:00.000Z', pixels });
const paper = (id: string, by: string, at = '2026-12-15T05:20:00.000Z', color = 'pink'): OfficeSticky => ({ id, by, text: `글 ${id}`, color, at });

test('무대에 줄 지도: 걸린 것이 있는 책상만 들고, 그대로인 책상은 같은 객체 · 모두 그대로면 같은 지도다', () => {
  assert.equal(officeSpotMap(null, null, null), null, '이 서버에 그 기능이 없다');
  assert.equal(officeSpotMap(new Map(), new Map(), null)?.size, 0, '기능은 있고 아직 아무것도 없다');
  const one = doodle(3), doodles = new Map([['u1', one], ['u3', doodle(2, 'u2', null)]]), stickies = new Map([['u1', [paper('a', 'u2'), paper('b', 'u3', undefined, 'blue')]], ['u4', []]]);
  const first = officeSpotMap(doodles, stickies, null)!;
  assert.deepEqual([...first].map(([who, { doodle: hung, papers }]) => [who, hung?.key, papers]), [['u1', 'u1:3', [{ color: 'pink' }, { color: 'blue' }]]]);
  assert.equal(first.get('u1')!.doodle!.pixels, one.pixels, '그림은 그대로 넘긴다');
  assert.equal(officeSpotMap(new Map(doodles), new Map(stickies), first), first, '새 Map 이어도 든 것이 같으면 무대를 건드리지 않는다');
  const more = officeSpotMap(doodles, new Map([...stickies, ['u5', [paper('c', 'u1')]]]), first)!;
  assert.deepEqual([more === first, more.get('u1') === first.get('u1'), more.get('u5')?.papers], [false, true, [{ color: 'pink' }]]);
  // 아직 저장되지 않은 내 그림: 번호가 같아도 다른 열쇠라 다시 그려진다
  const mine = officeSpotMap(new Map([['u1', doodle(3, 'u1', art('#00ff00'))]]), stickies, first)!;
  assert.equal(mine.get('u1')!.doodle!.key, 'u1:3+');
  assert.equal(officeSpotMap(new Map([['u1', doodle(4, 'u1', null)]]), null, first)!.size, 0, '지웠고 쪽지도 없으면 빠진다');
});

test('쪽지의 자리(v1.163.0): 있으면 무대로 옮기고, 자리 · 크기가 바뀌면 그 책상만 새것이다 · 어긋난 자리는 차례대로 선다', () => {
  const placed = (x?: number, y?: number, size?: number): OfficeSticky => ({ ...paper('a', 'u2'), ...(x !== undefined ? { x } : {}), ...(y !== undefined ? { y } : {}), ...(size !== undefined ? { size } : {}) });
  const first = officeSpotMap(null, new Map([['u1', [placed(0.25, 0.5, 1.5)]], ['u2', [paper('b', 'u1')]]]), null)!;
  assert.deepEqual(first.get('u1')!.papers, [{ color: 'pink', x: 0.25, y: 0.5, size: 1.5 }]);
  assert.deepEqual(first.get('u2')!.papers, [{ color: 'pink' }], '옛 앱이 붙인 것에는 칸이 없다');
  const same = officeSpotMap(null, new Map([['u1', [placed(0.25, 0.5, 1.5)]], ['u2', [paper('b', 'u1')]]]), first)!;
  assert.equal(same, first, '같은 자리면 무대를 건드리지 않는다');
  const moved = officeSpotMap(null, new Map([['u1', [placed(0.3, 0.5, 1.5)]], ['u2', [paper('b', 'u1')]]]), first)!;
  assert.deepEqual([moved === first, moved.get('u1') === first.get('u1'), moved.get('u2') === first.get('u2')], [false, false, true]);
  // 무대가 읽는 자리: 둘 다 0~1 일 때만, 크기는 0.6~2 로 맞춘다(없으면 1). 그림 밖으로 나가지 않게 당기는 것은 책상 창 · 내 자리 화면과 같은 규칙(officeStickyFit)
  assert.deepEqual([
    officeDeskPaperPlace({ color: 'pink', x: 0, y: 1 }), officeDeskPaperPlace({ color: 'pink', x: 0.5, y: 0.5, size: 9 }), officeDeskPaperPlace({ color: 'pink', x: 0.5, y: 0.5, size: 0.1 }),
    officeDeskPaperPlace({ color: 'pink', x: 0.5 }), officeDeskPaperPlace({ color: 'pink', x: -0.1, y: 0.5 }), officeDeskPaperPlace({ color: 'pink', x: Number.NaN, y: 0.5 }),
  ], [officeStickyFit(0, 1, 1), { x: 0.5, y: 0.5, size: 2 }, { x: 0.5, y: 0.5, size: 0.6 }, null, null, null]);
  assert.deepEqual(officeDeskPaperPlace({ color: 'pink', x: 0, y: 1 }), { x: 0.08, y: 0.858, size: 1 });
});

test('지우기는 자리 주인 · 그린 사람 · 사무실 주인, 떼기는 받은 사람 · 붙인 사람 · 사무실 주인만', () => {
  const tries = [['자리 주인', 'desk', false], ['한 사람', 'by', false], ['사무실 주인', 'else', true], ['남', 'else', false]] as const;
  for (const [who, me, host] of tries) {
    assert.equal(officeCanErase(me, host, 'desk', 'by'), who !== '남', who);
    assert.equal(officeCanUnstick(me, host, 'desk', { by: 'by' }), who !== '남', who);
  }
});

test('붙일 수 있는 장수: 한 책상 여섯 장, 남의 책상에는 한 사람이 두 장(내 책상은 여섯 장까지)', () => {
  const by = (...ids: string[]) => ids.map((id, n) => paper(`${n}`, id));
  assert.equal(officeStickFull('me', 'you', by('me', 'x', 'x', 'x')), '');
  assert.match(officeStickFull('me', 'you', by('me', 'me')), /^한 책상에는 2장까지/);
  assert.equal(officeStickFull('me', 'me', by('me', 'me', 'me', 'me', 'me')), '');
  assert.match(officeStickFull('me', 'me', by('x', 'x', 'y', 'y', 'z', 'z')), /^이 책상에는 쪽지를 6장까지/);
});

test('못 본 쪽지: 내가 붙인 것은 세지 않고, 본 때와 같은 것은 본 것이고, 본 적이 없으면 모두 새것이다', () => {
  const papers = [paper('a', 'u2', '2026-12-14T01:00:00.000Z'), paper('b', 'me', '2026-12-15T09:00:00.000Z'), paper('c', 'u3', '2026-12-15T01:00:00.000+00:00')];
  assert.equal(officeStickiesLatest(papers, 'me'), '2026-12-15T01:00:00.000+00:00');
  assert.deepEqual([null, '2026-12-14T01:00:00.000Z', officeStickiesLatest(papers, 'me'), '어긋난 글'].map((seen) => officeStickiesFresh(papers, seen, 'me')), [2, 1, 0, 2]);
  assert.deepEqual([officeStickiesLatest([papers[1]], 'me'), officeStickiesLatest([], 'me')], [null, null]);
});

test('그리던 낙서: 걸린 것의 사본 위에 그리고, 바꾼 점이 없으면 이어 그릴 것도 없다', () => {
  const hung = doodle(7), before = hung.pixels!.data.slice(), draft = officeSpotDraft(hung);
  assert.deepEqual([draft.base.version, draft.base.pixels === hung.pixels, officeSpotDrawn(draft)], [7, true, false]);
  fillOfficeRect(draft.pixels, '#0000ff', 0, 0, 1, 1);
  assert.equal(officeSpotDrawn(draft), true);
  assert.deepEqual(hung.pixels!.data, before, '걸린 그림은 그대로다');
  const blank = officeSpotDraft(null);
  assert.deepEqual([blank.base, blank.pixels.w, blank.pixels.h, officeSpotDrawn(blank)], [{ version: 0, pixels: null }, 256, 144, false], '새 판은 또렷한 판(v1.163.0)');
  assert.equal(officeSpotDraft(doodle(8, 'u2', null)).base.version, 8, '지운 자리에 그려도 번호는 이어진다');
});

test('때를 적는 글은 한국 시각이다', () => {
  const now = Date.parse('2026-12-15T15:30:00.000Z');   // 한국 12월 16일 0시 30분
  assert.deepEqual(['2026-12-15T15:05:00.000Z', '2026-12-15T14:59:00.000Z', '2026-12-14T14:00:00.000Z', '2026-01-02T03:00:00.000Z', '어긋난 글'].map((at) => officeSpotTime(at, now)),
    ['오늘 00:05', '어제 23:59', '12월 14일', '1월 2일', '']);
});
