/**
 * 쪽지의 자리 · 메모의 크기(v1.163.0): 공용 규격의 읽기, 배포된 v1.162.0 이 새 모양을 읽는지, 창이 쪽지를 놓는 셈, 서버 글의 글자 모양.
 * 서버의 규칙은 tests/officeStickyPlaceDatabase.test.ts(진짜 SQL)와 officeTogetherPreview.test.ts(가짜 서버)가 같은 표로 본다.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  OFFICE_STICKY_SIDE, officeStickyFit, officeStickyFree, officeStickyHalf, officeStickyPlaces, officeStickySame,
} from '../src/features/office/domain/officeSpot.ts';
import { OFFICE_NOTE_SIZE, isOfficeNoteRow, officeNoteSize, officeNoteSizeOf } from '../src/shared/officeNotes.ts';
import type { OfficeNoteRow } from '../src/shared/officeNotes.ts';
import { OFFICE_STICKY_SIZE, readOfficeSticky, readOfficeStickyPlace } from '../src/shared/officeTogether.ts';
import type { OfficeSticky } from '../src/shared/officeTogether.ts';
import { isOfficeNoteRow as releasedNoteRow } from './fixtures/office/released/officeNotes.v1162.ts';
import { readOfficeSticky as releasedSticky, readOfficeSync as releasedSync } from './fixtures/office/released/officeTogether.v1162.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ID = '11111111-2222-4333-8444-555555555555', AT = '2026-12-17T03:00:00+00:00';
const paper = (over: Record<string, unknown> = {}) => ({ id: ID, by: 'alice', text: '여기', color: 'pink', at: AT, ...over });

test('쪽지 한 장: 자리는 셋이 다 맞을 때만 읽고(자리수는 서버와 같게), 어긋나면 자리 없이 읽는다 · 쪽지 자체는 잃지 않는다', () => {
  assert.deepEqual(OFFICE_STICKY_SIZE, { min: 0.6, max: 2 });
  assert.deepEqual(readOfficeSticky(paper({ x: 0.1234, y: 0.9, size: 1.234, extra: 1 })), paper({ x: 0.123, y: 0.9, size: 1.23 }));
  assert.deepEqual(readOfficeStickyPlace({ x: 0, y: 1, size: 2 }), { x: 0, y: 1, size: 2 });
  for (const place of [{}, { x: 0.5, y: 0.5 }, { x: 1.01, y: 0.5, size: 1 }, { x: 0.5, y: -0.01, size: 1 }, { x: 0.5, y: 0.5, size: 0.59 }, { x: 0.5, y: 0.5, size: 2.01 }, { x: '0.5', y: 0.5, size: 1 }, { x: Number.NaN, y: 0.5, size: 1 }, { x: 0.5, y: 0.5, size: Infinity }]) {
    assert.equal(readOfficeStickyPlace(place), null, JSON.stringify(place));
    assert.deepEqual(readOfficeSticky(paper(place)), paper(), JSON.stringify(place));
  }
  assert.equal(readOfficeStickyPlace(null), null);
});

test('배포된 v1.162.0: 자리가 있는 쪽지와 맞추기의 답, 크기가 있는 메모를 버리지 않고 모르는 칸만 버린다', () => {
  assert.deepEqual(releasedSticky(paper({ x: 0.25, y: 0.5, size: 1.5 })), paper());
  const answer = {
    access: { allowed: true, owner: false, live: true, version: 3, savedAt: AT, people: ['1', 'alice'] },
    scene: { version: 3, format: 1, savedAt: AT, mine: false, layout: null }, arts: { now: {}, changed: [] }, people: { now: {}, desks: {}, avatars: {} }, chat: null,
    stickies: { now: { alice: 'abcdef012345' }, changed: { alice: [paper({ x: 0.25, y: 0.5, size: 1.5 }), paper({ id: '22222222-2222-4333-8444-555555555555' })] } },
  };
  const old = releasedSync(answer);
  assert.ok(old);
  assert.deepEqual(old.stickies?.changed.alice, [paper(), paper({ id: '22222222-2222-4333-8444-555555555555' })]);
  const row: OfficeNoteRow = {
    id: ID, title: '회식', body: '', color: 'pink', pos_x: 0.5, pos_y: 0.5, pinned: false, created_by: 'alice', created_by_name: '앨리스', created_at: AT, updated_at: AT, version: 1, size: 1.5,
  };
  assert.equal(releasedNoteRow(row), true);
  assert.equal(releasedNoteRow({ ...row, size: null }), true);
  assert.equal(isOfficeNoteRow(row), true);
});

test('메모의 크기: 없거나 어긋나면 1 로 본다 · 보낼 때는 한도로 당기고 소수 둘째 자리까지', () => {
  assert.deepEqual(OFFICE_NOTE_SIZE, { min: 0.6, max: 2 });
  const row = (size: unknown) => ({ size } as unknown as OfficeNoteRow);
  assert.deepEqual([row(1.5), row(undefined), row(null), row(3), row(0.2), row(Number.NaN), row('1.5')].map(officeNoteSize), [1.5, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual([1.456, 9, 0.1, 1].map(officeNoteSizeOf), [1.46, 2, 0.6, 1]);
  for (const bad of ['1', null, undefined, Number.NaN, Infinity]) assert.equal(officeNoteSizeOf(bad), null, String(bad));
});

test('창의 쪽지 자리: 그림 밖으로 나가지 않고 · 자리 없는 옛 쪽지는 위 가장자리에 차례대로 · 키보드의 붙이기는 겹치지 않는 빈칸', () => {
  assert.equal(OFFICE_STICKY_SIDE, 0.16);
  const half = officeStickyHalf(1);
  assert.deepEqual([half.x, Math.round(half.y * 1000) / 1000], [0.08, 0.142], '정사각: 세로의 비는 16:9 만큼 크다');
  assert.deepEqual(officeStickyFit(0, 1, 1), { x: 0.08, y: 0.858, size: 1 }, '가장자리에 놓으면 안으로 당긴다');
  assert.deepEqual(officeStickyFit(0.5, 0.5, 5), { x: 0.5, y: 0.5, size: 2 });
  assert.deepEqual(officeStickyFit(Number.NaN, 0.5, Number.NaN), { x: 0.5, y: 0.5, size: 1 });
  const at = (n: number, place?: { x: number; y: number; size: number }): OfficeSticky => ({ id: `p${n}`, by: 'alice', text: `${n}`, color: 'pink', at: AT, ...place });
  const places = officeStickyPlaces([at(1), at(2, { x: 0.3, y: 0.6, size: 1.5 }), at(3)]);
  assert.deepEqual(places.map(({ x, y, size, placed }) => [x, y, size, placed]), [[0.325, 0.162, 1, false], [0.3, 0.6, 1.5, true], [0.675, 0.162, 1, false]]);
  assert.equal(places[1].paper.text, '2');
  // 빈칸: 붙은 것과 겹치지 않는다. 다 찼으면 가장 먼 칸.
  const first = officeStickyFree([]);
  assert.deepEqual(first, { x: 0.12, y: 0.22, size: 1 });
  const second = officeStickyFree([first]);
  assert.ok(Math.abs(second.x - first.x) >= half.x * 2 || Math.abs(second.y - first.y) >= half.y * 2, JSON.stringify(second));
  const crowd = Array.from({ length: 15 }, (_, n) => officeStickyFit(0.12 + (n % 5) * 0.19, 0.22 + Math.floor(n / 5) * 0.28, 1));
  const last = officeStickyFree(crowd);
  assert.deepEqual(officeStickyFit(last.x, last.y, last.size), last, '빈칸이 없어도 그림 안이다');
  assert.equal(officeStickySame({ x: 0.1, y: 0.2, size: 1 }, { x: 0.1, y: 0.2, size: 1 }), true);
  assert.equal(officeStickySame({ x: 0.1, y: 0.2, size: 1 }, { x: 0.1, y: 0.2, size: 1.1 }), false);
});

test('서버 글: 더하기만 하고 · 충돌은 PT409 · 거절은 22023 뿐 · 묶음 명령 · publication · 맞추기 함수를 다시 만들지 않는다 · 확인 글은 일부러 실패하고 되돌리기는 책상에서 놀기의 것 그대로다', () => {
  const sql = read('DEVLOG/migrations/2026-12-17-office-sticky-place.sql'), code = sql.replace(/--[^\n]*/g, '');
  const smoke = read('DEVLOG/verification/2026-12-17-office-sticky-place-smoke.sql'), rollback = read('DEVLOG/verification/2026-12-17-office-sticky-place-rollback.sql');
  assert.match(code.trimStart(), /^SET LOCAL lock_timeout/);
  assert.doesNotMatch(code, /\b(BEGIN|COMMIT|ROLLBACK)\s*;/i);
  assert.doesNotMatch(code, /\bDROP\b|\bTRUNCATE\b|PUBLICATION/i);
  assert.doesNotMatch(code, /40001|40P01/);
  assert.deepEqual([...new Set([...code.matchAll(/ERRCODE = '(\w+)'/g)].map((match) => match[1]))].sort(), ['22023', '42501', 'P0002', 'PT409']);
  // 42501 은 메모의 '로그인 세션이 만료' 하나뿐이다(쪽지의 거절은 22023 — 42501 이면 앱이 사무실을 닫는다).
  for (const line of code.split('\n').filter((one) => one.includes("'42501'"))) assert.match(line, /로그인 세션이 만료/, line);
  assert.deepEqual([...code.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)/g)].map((match) => match[1]),
    ['office_stickies_page', 'office_session_sticky_add_at', 'office_session_sticky_move', 'office_notes_session_resize']);
  // 지우고 고치는 문장은 모두 WHERE 가 있다(지난 쪽지 치우기는 옛 붙이기와 같은 한 줄이다).
  for (const change of code.matchAll(/\b(?:UPDATE|DELETE FROM)\s+public\.\w+[\s\S]*?;/g)) assert.match(change[0], /\bWHERE\b/, change[0]);
  assert.equal([...code.matchAll(/\bDELETE FROM\s+public\.(\w+)/g)].map((match) => match[1]).join(), 'office_stickies');
  assert.match(smoke, /RAISE EXCEPTION 'OFFICE STICKY PLACE SMOKE OK/);
  assert.doesNotMatch(smoke.replace(/--[^\n]*/g, ''), /\bCOMMIT\b/i);
  // 되돌리기의 쪽지 한 쪽 읽기는 책상에서 놀기의 글에 있는 것과 글자 하나 다르지 않다.
  const page = (text: string) => /CREATE OR REPLACE FUNCTION public\.office_stickies_page[\s\S]*?\$\$;/.exec(text)?.[0];
  assert.ok(page(rollback));
  assert.equal(page(rollback), page(read('DEVLOG/migrations/2026-12-16-office-desk-fun.sql')));
  for (const name of ['office_session_sticky_add_at', 'office_session_sticky_move', 'office_notes_session_resize']) assert.match(rollback, new RegExp(`DROP FUNCTION IF EXISTS public\\.${name}\\(`), name);
});

test('서버 글 · 확인 글에 보이지 않는 글자를 그대로 넣지 않는다(쪽지 다듬기의 정규식은 책상에서 놀기의 것과 같은 표기)', () => {
  // 범위는 숫자로 적는다: 글을 쓰는 도구가 \u 표기를 실제 글자로 바꿔 넣은 적이 있다(v1.163.0 확인에서 찾음 — 줄 바꿈 U+2028 · BOM U+FEFF 등).
  const hidden: readonly (readonly [number, number])[] = [[0x00, 0x08], [0x0b, 0x0c], [0x0e, 0x1f], [0x7f, 0xa0], [0xad, 0xad], [0x1680, 0x1680], [0x180e, 0x180e],
    [0x2000, 0x200f], [0x2028, 0x202f], [0x205f, 0x206f], [0x3000, 0x3000], [0xfeff, 0xfeff]];
  const files = ['DEVLOG/migrations/2026-12-17-office-doodle-fine.sql', 'DEVLOG/migrations/2026-12-17-office-sticky-place.sql', 'DEVLOG/migrations/2026-12-16-office-desk-fun.sql',
    ...['doodle-fine', 'sticky-place'].flatMap((name) => ['smoke', 'rollback'].map((kind) => `DEVLOG/verification/2026-12-17-office-${name}-${kind}.sql`))];
  for (const file of files) {
    const found = [...read(file)].map((ch) => ch.codePointAt(0)!).filter((code) => hidden.some(([a, b]) => code >= a && code <= b));
    assert.deepEqual(found.map((code) => code.toString(16)), [], file);
  }
  const clean = (text: string) => /v_body := btrim\(regexp_replace\(COALESCE\(p_body, ''\), '(\[[^\]]*\]\+)'/.exec(text)?.[1];
  assert.ok(clean(read('DEVLOG/migrations/2026-12-16-office-desk-fun.sql')));
  assert.equal(clean(read('DEVLOG/migrations/2026-12-17-office-sticky-place.sql')), clean(read('DEVLOG/migrations/2026-12-16-office-desk-fun.sql')));
});
