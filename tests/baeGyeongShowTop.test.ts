/** BAE경 그림 보이게 올리기: 창이 좁아 한 줄로 쌓인 화면에서 작업판을 위로 올린다. 굴리는 것은 스크롤 칸(main) 하나다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { showTop } from '../src/features/bae-gyeong/home/showTop.ts';

test('스크롤 칸만 굴린다: 바깥 틀까지 밀면 앱의 머리줄이 화면 밖으로 나간다', () => {
  const went: unknown[] = []; const main = { scrollTop: 120, getBoundingClientRect: () => ({ top: 56 }), scrollTo: (o: unknown) => { went.push(o); } };
  const el = { closest: (s: string) => (s === 'main' ? main : null), getBoundingClientRect: () => ({ top: 240 }), scrollIntoView: () => assert.fail('바깥 틀까지 밀린다') } as never;
  showTop(el, false); showTop(el, true); assert.deepEqual(went, [{ top: 304, behavior: 'smooth' }, { top: 304, behavior: 'auto' }]);
  showTop(null, false); showTop({ closest: () => null } as never, false); assert.equal(went.length, 2, '화면에 없으면 아무 일도 없다');
});
