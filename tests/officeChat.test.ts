/**
 * 사무실 채팅의 부품(같이 있기 B3): 줄과 안 본 수를 쥔 책(domain/officeChat.ts), 아래 가운데의 칸, '오늘 채팅' 패널.
 * 서버는 흉내다(번호를 차례로 매기고, 같은 clientId 는 한 줄). 답은 손으로 놓아 준다 — 늦은 답 · 잃은 답 · 앞지른 신호를 만든다.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  OFFICE_AWAY_MS, OFFICE_CHAT_LINES, OFFICE_CHAT_SIGNAL_MS, OfficeAwaySpeech, OfficeChatBook, officeChatKey, officeChatNote, officeChatOneLine, officeChatTime,
} from '../src/features/office/domain/officeChat.ts';
import type { OfficeChatEntry, OfficeChatState } from '../src/features/office/domain/officeChat.ts';
import type { OfficeAnswer, OfficeChatLine, OfficeChatPage } from '../src/shared/officeTogether.ts';

const DAY = '2026-12-14', AT = `${DAY}T05:03:00.000Z`;
const settle = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let accounts = 0, lineSerial = 0;

/** 손으로 돌리는 시계. */
function fakeTimers() {
  let now = Date.parse(AT), serial = 0;
  const waiting = new Map<number, { run: () => void; at: number }>();
  return {
    set: (run: () => void, ms: number) => { waiting.set(++serial, { run, at: now + ms }); return serial; },
    clear: (timer: unknown) => { waiting.delete(timer as number); },
    now: () => now,
    waiting,
    /** ms 만큼 흐른다(그사이 새로 걸린 것도 때가 되면 돈다). */
    async pass(ms: number) {
      const end = now + ms;
      for (;;) {
        const next = [...waiting].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        now = next[1].at;
        waiting.delete(next[0]);
        next[1].run();
        await settle();
      }
      now = end;
      await settle();
    },
  };
}

/**
 * 책 하나와 그 서버. 계정은 시험마다 새것이다(본 데까지의 기억과 못 보낸 말은 실행 내내 남는다). manual 이면 답을 release 로 놓아 준다.
 * after: 그 책의 사무실을 나갔다가 같은 계정으로 다시 들어와 새로 세운 책(서버는 그대로다).
 */
function fixture(options: { activity?:(id:string)=>string|undefined; manual?: boolean; after?: { me: { id: string }; rows: OfficeChatLine[] } } = {}) {
  const me = { id: options.after?.me.id ?? `me-${++accounts}`, name: '한솔' }, timers = fakeTimers();
  const rows: OfficeChatLine[] = options.after?.rows ?? [], calls: string[] = [], said: string[] = [], held: (() => void)[] = [];
  let day = DAY, serial = rows.length;
  const world = { failSend: null as OfficeAnswer<OfficeChatLine> | 'throw' | 'lost' | null, failRead: false, brokenStage: false };
  const write = (user: { id: string; name: string }, clientId: string, body: string): OfficeChatLine => {
    const found = rows.find((row) => row.clientId === clientId);
    if (found) return found;
    serial = Math.max(serial, ...rows.map((line) => line.id)) + 1;
    const row = { id: serial, clientId, userId: user.id, name: user.name, body, at: AT };
    rows.push(row);
    return row;
  };
  const gate = () => (options.manual ? new Promise<void>((resolve) => { held.push(resolve); }) : Promise.resolve());
  const page = (after = 0): OfficeChatPage => ({ day, lines: rows.filter((row) => row.id > after) });
  const book = new OfficeChatBook({
    me, timers, newId: () => uuid(++lineSerial), activity: options.activity,
    onSay: (line) => {
      if (world.brokenStage) throw new Error('말풍선을 못 만듦');
      said.push(`${line.name}: ${line.body}`);
    },
    bridge: {
      async send(clientId, body) {
        calls.push(`send ${body}`);
        const fail = world.failSend;
        // 서버는 받은 때에 바로 쓴다. 늦는 것은 답이다.
        const row = fail === null || fail === 'lost' ? write(me, clientId, body) : null;
        await gate();
        if (fail === 'throw') throw new Error('IPC');
        if (fail === 'lost') return { ok: false, why: 'offline', message: '연결하지 못했어요.' };
        return row ? { ok: true, value: row } : fail as OfficeAnswer<OfficeChatLine>;
      },
      async read(after) {
        calls.push(`read ${after}`);
        const answer = page(after), fail = world.failRead;
        await gate();
        return fail ? { ok: false, why: 'offline', message: '연결하지 못했어요.' } : { ok: true, value: answer };
      },
    },
  });
  let notices = 0;
  book.subscribe(() => { notices += 1; });
  const bob = { id: 'bob', name: '밥' };
  return {
    book, me, timers, rows, calls, said, world, page,
    /** 남이 한 줄 썼다(신호는 따로 보낸다). */
    bob: (body: string, clientId = `bob-${serial + 1}`) => write(bob, clientId, body),
    other: (user: { id: string; name: string }, body: string) => write(user, `x-${serial + 1}`, body),
    turnDay: (next: string) => { day = next; rows.length = 0; },
    release: async () => { held.shift()?.(); await settle(); },
    texts: () => book.getState().lines.map((line) => `${line.state === 'sent' ? line.id : line.state} ${line.body}`),
    notices: () => notices,
    /** 들어올 때의 sync 처럼 첫 쪽을 받는다. */
    enter: () => book.receive(page(book.last()), true),
  };
}

test('실시간 게임 상태는 말할 때만 붙이고 지난 글과 저장 본문은 바꾸지 않는다',async()=>{
  let label:string|undefined='체스 대기 중';
  const f=fixture({activity:()=>label});
  f.bob('어제 한 판 했지');f.enter();
  f.book.send('새 방 열었어요');
  label='체스 플레이 중';
  await settle();
  f.bob('시작!');f.book.receive(f.page());
  label=undefined;
  f.book.receive(f.page());
  assert.deepEqual(f.book.getState().lines.map(l=>l.activity),[undefined,'체스 대기 중','체스 플레이 중']);
  assert.deepEqual(f.rows.map(l=>l.body),['어제 한 판 했지','새 방 열었어요','시작!']);
  assert.deepEqual(f.said,['한솔: 새 방 열었어요','밥: 시작!']);
  f.book.dispose();
});

// ─── 보내기 ───

test('빈 글은 보내지 않는다: 빈칸 · 줄바꿈 · 조종 글자만 있어도', async () => {
  const f = fixture();
  for (const text of ['', '   ', '\n\r\n', '\u0000\u0007']) assert.equal(f.book.send(text), false, JSON.stringify(text));
  await settle();
  assert.deepEqual([f.calls, f.said, f.texts()], [[], [], []]);
});

test('200자에서 자르고, 여러 줄은 한 줄로 보낸다(이모지도 한 자)', async () => {
  const f = fixture();
  f.book.send('🙂'.repeat(250));
  f.book.send('첫 줄\n\n  둘째 줄');
  await settle();
  assert.deepEqual(f.rows.map((row) => row.body), ['🙂'.repeat(200), '첫 줄 둘째 줄']);
});

test('내 말은 답을 기다리지 않고 목록과 말풍선에 뜨고, 답이 오면 같은 자리에서 보내진 줄이 된다', async () => {
  const f = fixture({ manual: true });
  assert.equal(f.book.send(' 안녕 '), true);
  const [waiting] = f.book.getState().lines;
  assert.deepEqual([waiting.id, waiting.state, waiting.body, waiting.userId, waiting.name, waiting.at], [0, 'sending', '안녕', f.me.id, '한솔', AT]);
  assert.deepEqual(f.said, ['한솔: 안녕']);
  await settle();
  await f.release();
  const lines = f.book.getState().lines;
  assert.deepEqual([lines.length, lines[0].id, lines[0].state, lines[0].clientId], [1, 1, 'sent', waiting.clientId]);
  assert.deepEqual(f.said, ['한솔: 안녕'], '말풍선은 한 번');
});

test('답보다 신호가 먼저 와서 내 줄이 두 번 와도 한 줄이고 말풍선도 한 번이다', async () => {
  const f = fixture({ manual: true });
  f.enter();
  f.book.send('안녕');
  await settle();
  f.book.signal();
  await f.timers.pass(OFFICE_CHAT_SIGNAL_MS);
  assert.deepEqual(f.calls, ['send 안녕', 'read 0']);
  f.book.receive(f.page()); // 읽은 답이 보내기의 답을 앞질렀다
  assert.deepEqual(f.texts(), ['1 안녕']);
  await f.release();
  await f.release();
  assert.deepEqual([f.texts(), f.said], [['1 안녕'], ['한솔: 안녕']]);
});

test('내 말의 답에 든 번호로 앞의 남의 말을 건너뛰지 않는다: last 는 읽은 것만 센다', async () => {
  const f = fixture();
  f.enter();
  f.bob('내가 쓰기 직전의 말');
  f.book.send('내 말');
  await settle();
  assert.deepEqual([f.texts(), f.book.last()], [['2 내 말'], 0]);
  f.book.signal();
  await f.timers.pass(OFFICE_CHAT_SIGNAL_MS);
  assert.deepEqual([f.texts(), f.book.last()], [['1 내가 쓰기 직전의 말', '2 내 말'], 2]);
  assert.deepEqual(f.said, ['한솔: 내 말', '밥: 내가 쓰기 직전의 말']);
});

test('서버가 천천히 답하는 동안 잇달아 한 세 마디: 앞의 답이 온 뒤에 다음 것을 보내 차례가 지켜진다', async () => {
  const f = fixture({ manual: true });
  for (const text of ['하나', '둘', '셋']) f.book.send(text);
  await settle();
  assert.deepEqual(f.calls, ['send 하나'], '한꺼번에 보내지 않는다');
  assert.deepEqual(f.texts(), ['sending 하나', 'sending 둘', 'sending 셋'], '화면에는 모두 바로 뜬다');
  await f.release();
  assert.deepEqual([f.calls.length, f.texts()], [2, ['1 하나', 'sending 둘', 'sending 셋']]);
  await f.release();
  await f.release();
  assert.deepEqual(f.texts(), ['1 하나', '2 둘', '3 셋']);
});

test('못 보낸 말은 남고, 서버의 까닭은 글 그대로 보이고, 다시 보내면 같은 번호로 간다', async () => {
  const f = fixture();
  f.world.failSend = { ok: false, why: 'refused', message: '조금만 천천히 말해 주세요.' };
  f.book.send('빠른 말');
  f.world.failSend = { ok: false, why: 'refused', message: '조금만 천천히 말해 주세요.' };
  await settle();
  const [line] = f.book.getState().lines;
  assert.deepEqual([line.state, line.note], ['failed', '조금만 천천히 말해 주세요.']);
  assert.equal(officeChatNote(f.book.getState()), "조금만 천천히 말해 주세요. 못 보낸 채팅이 있어요. '채팅'을 열면 다시 보낼 수 있어요.");
  f.world.failSend = null;
  f.book.retry(line.clientId);
  assert.deepEqual([f.book.getState().lines[0].state, f.book.getState().lines[0].note], ['sending', undefined]);
  f.book.retry(line.clientId); // 보내는 중에는 또 보내지 않는다
  await settle();
  assert.deepEqual([f.texts(), f.calls, f.rows[0].clientId], [['1 빠른 말'], ['send 빠른 말', 'send 빠른 말'], line.clientId]);
  assert.deepEqual(f.said, ['한솔: 빠른 말'], '다시 보낼 때 내 말풍선을 또 띄우지 않는다');
  assert.equal(officeChatNote(f.book.getState()), '');
});

test('닿지 못한 실패(던져진 것 포함)에는 까닭을 붙이지 않고, 뒤의 말은 그대로 간다', async () => {
  const f = fixture({ manual: true });
  f.world.failSend = 'throw';
  f.book.send('끊긴 말');
  await settle();
  f.world.failSend = { ok: false, why: 'offline', message: '연결하지 못했어요.' };
  f.book.send('또 끊긴 말');
  await f.release();
  f.world.failSend = null;
  f.book.send('이어진 말');
  await f.release();
  await f.release();
  assert.deepEqual(f.texts(), ['1 이어진 말', 'failed 끊긴 말', 'failed 또 끊긴 말'], '보내진 것이 위, 못 보낸 것이 아래');
  assert.deepEqual(f.book.getState().lines.map((line) => line.note), [undefined, undefined, undefined]);
  assert.equal(officeChatNote(f.book.getState()), "못 보낸 채팅이 있어요. '채팅'을 열면 다시 보낼 수 있어요.");
});

test('서버에는 적혔는데 답만 잃은 말: 다시 읽으면 보내진 줄이 되고, 다시 보내도 두 번 적히지 않는다', async () => {
  const f = fixture();
  f.enter();
  f.world.failSend = 'lost';
  f.book.send('하나'); f.book.send('둘');
  await settle();
  assert.deepEqual(f.texts(), ['failed 하나', 'failed 둘']);
  f.world.failSend = null;
  f.book.retry(f.book.getState().lines[1].clientId);
  await settle();
  assert.equal(f.rows.length, 2);
  f.book.signal();
  await f.timers.pass(OFFICE_CHAT_SIGNAL_MS);
  assert.deepEqual([f.texts(), f.rows.length], [['1 하나', '2 둘'], 2]);
});

test('답은 잃었어도 벌써 읽어 온 내 말은 못 보냄으로 되돌아가지 않는다', async () => {
  const f = fixture({ manual: true });
  f.enter();
  f.world.failSend = 'lost';
  f.book.send('안녕');
  await settle();
  f.book.receive(f.page());
  await f.release();
  assert.deepEqual([f.texts(), officeChatNote(f.book.getState())], [['1 안녕'], '']);
});

// ─── 받기 ───

test('줄은 번호대로 서고 같은 줄은 하나다(늦게 온 쪽이 섞여도)', () => {
  const f = fixture();
  for (const text of ['가', '나', '다']) f.bob(text);
  f.book.receive({ day: DAY, lines: [f.rows[2], f.rows[0]] }, true);
  f.book.receive({ day: DAY, lines: [f.rows[1], f.rows[2]] });
  f.book.receive({ day: DAY, lines: [f.rows[0]] });
  assert.deepEqual([f.texts(), f.book.last()], [['1 가', '2 나', '3 다'], 3]);
  assert.deepEqual(f.said, [], '번호가 이미 읽은 것보다 앞이면 새 말이 아니다');
});

test('처음 받은 예전 글로는 말풍선을 띄우지 않고, 그 뒤의 남의 새 줄마다 한 번씩 띄운다', () => {
  const f = fixture();
  f.bob('아까 한 말');
  f.book.receive(f.page()); // first 를 주지 않아도 처음 것은 조용하다(붙자마자 온 신호로 읽은 것)
  assert.deepEqual([f.said, f.texts()], [[], ['1 아까 한 말']]);
  f.bob('새 말'); f.bob('새 말 둘');
  f.other(f.me, '내 다른 PC 에서 한 말');
  f.book.receive(f.page(1));
  assert.deepEqual(f.said, ['밥: 새 말', '밥: 새 말 둘'], '내 말은 남의 새 줄이 아니다');
  f.bob('끊긴 동안 밀린 말');
  f.book.receive(f.page(4), true);
  assert.deepEqual([f.said.length, f.texts().length], [2, 5], 'first 면 목록에만');
});

test('화면의 목록은 200줄까지고, 못 보낸 내 말은 밀려나지 않는다', async () => {
  const f = fixture();
  for (let i = 1; i <= OFFICE_CHAT_LINES + 30; i += 1) f.bob(`글 ${i}`);
  f.enter();
  assert.deepEqual([f.texts().length, f.texts()[0], f.book.last()], [200, '31 글 31', 230]);
  f.world.failSend = 'throw';
  f.book.send('못 보낸 말');
  await settle();
  assert.deepEqual([f.texts().length, f.texts()[0], f.texts()[199]], [200, '32 글 32', 'failed 못 보낸 말']);
});

test('신호 열 번에 읽기 한 번, 마지막으로 본 번호 뒤의 것만 읽는다', async () => {
  const f = fixture();
  f.bob('예전'); f.enter(); f.bob('새 글');
  for (let i = 0; i < 10; i += 1) { f.book.signal(); await f.timers.pass(20); }
  assert.deepEqual(f.calls, [], '아직 모으는 중');
  await f.timers.pass(OFFICE_CHAT_SIGNAL_MS);
  assert.deepEqual([f.calls, f.texts()], [['read 1'], ['1 예전', '2 새 글']]);
});

test('말이 쉬지 않고 오가도 읽기가 밀리지 않는다: 먼저 온 신호부터 0.3초', async () => {
  const f = fixture();
  f.enter();
  for (let i = 0; i < 30; i += 1) { f.bob(`말 ${i}`); f.book.signal(); await f.timers.pass(100); }
  assert.ok(f.calls.length >= 7 && f.calls.length <= 10, `3초에 ${f.calls.length}번`);
});

test('읽는 중에 또 신호가 오면 끝난 뒤 한 번 더 읽고, 그 뒤로는 부르지 않는다', async () => {
  const f = fixture({ manual: true });
  f.enter();
  f.bob('하나'); f.book.signal();
  await f.timers.pass(OFFICE_CHAT_SIGNAL_MS);
  f.bob('둘'); f.book.signal(); f.book.signal();
  await f.timers.pass(5000);
  assert.deepEqual(f.calls, ['read 0'], '읽는 중에는 겹쳐 읽지 않는다');
  await f.release();
  await f.timers.pass(OFFICE_CHAT_SIGNAL_MS);
  await f.release();
  assert.deepEqual([f.calls, f.texts()], [['read 0', 'read 1'], ['1 하나', '2 둘']]);
  await f.timers.pass(3600_000);
  assert.deepEqual([f.calls.length, f.timers.waiting.size], [2, 0], '되풀이 타이머가 없다');
});

test('읽지 못했으면 혼자 되풀이하지 않고, 다음 신호나 패널을 열 때 다시 읽는다', async () => {
  const f = fixture();
  f.enter();
  f.bob('놓친 말'); f.world.failRead = true; f.book.signal();
  await f.timers.pass(3600_000);
  assert.deepEqual([f.calls, f.texts()], [['read 0'], []]);
  f.world.failRead = false;
  f.book.setOpen(true);
  await f.timers.pass(OFFICE_CHAT_SIGNAL_MS);
  assert.deepEqual([f.calls.length, f.texts()], [2, ['1 놓친 말']]);
  f.book.setOpen(false); f.book.setOpen(true);
  await f.timers.pass(3600_000);
  assert.equal(f.calls.length, 2, '다 읽었으면 여는 것만으로는 읽지 않는다');
});

test('날짜가 바뀌면 목록을 비우고 새 것만 둔다: 못 보낸 말은 남고, 늦게 온 어제의 답은 버린다', async () => {
  const f = fixture();
  f.bob('어제 말'); f.enter();
  f.book.send('어제의 내 말');
  await settle();
  f.world.failSend = 'throw'; f.book.send('못 보낸 말');
  await settle();
  const yesterday = f.page();
  f.turnDay('2026-12-15');
  f.bob('오늘 말');
  f.book.receive(f.page(f.book.last()));
  assert.deepEqual([f.texts(), f.book.getState().day], [['3 오늘 말', 'failed 못 보낸 말'], '2026-12-15']);
  assert.ok(f.said.includes('밥: 오늘 말'), '자정 뒤의 첫 말도 말풍선으로 뜬다');
  f.book.receive(yesterday);
  assert.deepEqual([f.texts(), f.book.getState().day], [['3 오늘 말', 'failed 못 보낸 말'], '2026-12-15']);
});

test('자정 직전에 한 내 말의 답이 새날의 첫 쪽보다 늦게 오면 어제 글이라 목록에 남기지 않는다', async () => {
  const f = fixture({ manual: true });
  f.enter();
  f.book.send('자정 직전의 말');
  await settle();
  f.rows[0].at = `${DAY}T14:59:59.900Z`; // 한국 시각 23:59:59
  f.turnDay('2026-12-15');
  f.bob('새날의 첫 말');
  f.book.receive(f.page(f.book.last()));
  assert.deepEqual(f.texts(), ['2 새날의 첫 말', 'sending 자정 직전의 말']);
  await f.release();
  assert.deepEqual([f.texts(), f.book.getState().day], [['2 새날의 첫 말'], '2026-12-15']);
  assert.deepEqual(fixture({ after: f }).texts(), [], '못 보낸 말로 되살아나지도 않는다');

  const late = fixture({ manual: true });
  late.enter();
  late.turnDay('2026-12-15');
  late.bob('새날의 첫 말');
  late.rows[0].at = `${DAY}T15:00:00.000Z`; // 한국 시각 00:00:00
  late.book.receive(late.page());
  late.book.send('자정 뒤의 말');
  await settle();
  late.rows[1].at = `${DAY}T15:00:01.000Z`;
  await late.release();
  late.book.send('때를 읽을 수 없는 말');
  await settle();
  late.rows[2].at = '';
  await late.release();
  assert.deepEqual(late.texts(), ['1 새날의 첫 말', '2 자정 뒤의 말', '3 때를 읽을 수 없는 말']);
});

test('첫 쪽이 오기 전에 한 말은 첫 쪽을 받아도 사라지지 않는다', async () => {
  const f = fixture();
  const before = f.page(); // 내 말이 적히기 전에 읽은 답
  f.book.send('들어오자마자');
  await settle();
  f.book.receive(before, true);
  assert.deepEqual(f.texts(), ['1 들어오자마자']);
});

// ─── 안 본 수 ───

test('안 본 수는 패널이 닫혀 있을 때 남이 쓴 줄만 세고, 열면 0 이다', async () => {
  const f = fixture();
  f.bob('자리를 비운 사이의 말');
  f.enter();
  assert.equal(f.book.getState().unread, 1, '들어와서 처음 받은 글도 점으로 안다');
  f.book.send('내 말'); f.other(f.me, '내 다른 PC');
  await settle();
  f.bob('새 말');
  f.book.receive(f.page(1));
  assert.equal(f.book.getState().unread, 2);
  f.book.setOpen(true);
  assert.equal(f.book.getState().unread, 0);
  f.bob('보고 있는 동안의 말');
  f.book.receive(f.page(4));
  assert.equal(f.book.getState().unread, 0);
  f.book.setOpen(false);
  assert.equal(f.book.getState().unread, 0, '보고 있던 글은 닫아도 본 것이다');
  f.bob('닫은 뒤의 말');
  f.book.receive(f.page(5));
  assert.equal(f.book.getState().unread, 1);
});

test('사무실을 나갔다 와도 이미 본 글에는 점이 다시 찍히지 않는다(계정마다 따로)', () => {
  const first = fixture();
  first.bob('본 말'); first.enter();
  first.book.setOpen(true); first.book.dispose();
  const again = fixture({ after: first });
  again.bob('나간 사이의 말'); again.enter();
  assert.equal(again.book.getState().unread, 1);
  const someone = fixture();
  someone.bob('본 말'); someone.bob('나간 사이의 말'); someone.enter();
  assert.equal(someone.book.getState().unread, 2);
});

// ─── 켜고 끄기 · 치우기 ───

test('같이 있기가 꺼지면 보내기는 거짓이고 목록이 비며, 떠난 물음의 답은 버린다', async () => {
  const f = fixture({ manual: true });
  f.bob('있던 말'); f.enter();
  f.book.send('가는 중'); f.book.send('아직 안 간 말');
  await settle();
  f.bob('새 말'); f.book.signal();
  await f.timers.pass(OFFICE_CHAT_SIGNAL_MS);
  f.book.signal();
  f.book.setOn(false);
  assert.deepEqual(f.book.getState(), { day: '', lines: [], unread: 0, on: false });
  assert.equal(f.book.send('꺼진 뒤의 말'), false);
  f.book.receive(f.page());
  await f.release(); await f.release(); await f.release();
  f.book.signal();
  await f.timers.pass(5000);
  assert.deepEqual([f.book.getState().lines, f.book.last()], [[], 0]);
  assert.deepEqual(f.calls, ['send 가는 중', 'read 1'], '꺼진 뒤에는 아무것도 부르지 않는다');
});

test('꺼지는 사이 못 보낸 말은 잃지 않는다: 다시 켜지면 못 보냄으로 남아 있고, 처음부터 다시 받는다', async () => {
  const f = fixture();
  f.bob('있던 말'); f.enter();
  f.world.failSend = 'lost'; f.book.send('적혔는데 답을 잃은 말');
  await settle();
  f.world.failSend = 'throw'; f.book.send('못 간 말');
  await settle();
  f.book.setOn(false); f.book.setOn(true);
  assert.deepEqual([f.texts(), f.book.last()], [['failed 적혔는데 답을 잃은 말', 'failed 못 간 말'], 0]);
  f.said.length = 0;
  f.book.receive(f.page(f.book.last()));
  assert.deepEqual([f.texts(), f.said], [['1 있던 말', '2 적혔는데 답을 잃은 말', 'failed 못 간 말'], []], '다시 받은 첫 쪽도 조용하다');
  f.world.failSend = null;
  f.book.retry(f.book.getState().lines[2].clientId);
  await settle();
  assert.deepEqual(f.texts(), ['1 있던 말', '2 적혔는데 답을 잃은 말', '3 못 간 말']);
});

test('보내는 사이에 꺼졌다 켜지면 그 말은 보내는 중으로 굳지 않고 못 보냄이 된다: 다시 보내면 간다', async () => {
  const f = fixture({ manual: true });
  f.enter();
  f.world.failSend = 'throw'; f.book.send('가는 중');
  await settle();
  f.book.setOn(false); f.book.setOn(true);
  await f.release();
  assert.deepEqual(f.texts(), ['failed 가는 중']);
  f.world.failSend = null;
  f.book.retry(f.book.getState().lines[0].clientId);
  await settle();
  await f.release();
  assert.deepEqual(f.texts(), ['1 가는 중']);
});

test('치운 뒤에는 알리지도 읽지도 않지만, 이미 한 말은 마저 보낸다', async () => {
  const f = fixture({ manual: true });
  f.enter();
  f.book.send('하나'); f.book.send('둘'); f.book.signal();
  const notices = f.notices();
  f.book.dispose();
  f.bob('치운 뒤의 말'); f.book.receive(f.page()); f.book.signal();
  assert.equal(f.book.send('치운 뒤의 내 말'), false);
  await f.timers.pass(5000);
  await f.release(); await f.release();
  assert.deepEqual([f.calls, f.notices(), f.timers.waiting.size, f.said], [['send 하나', 'send 둘'], notices, 0, ['한솔: 하나', '한솔: 둘']]);
});

test('못 보낸 말이 있는 채 사무실을 나갔다 와도 그 말은 까닭과 함께 남아 있고, 같은 번호로 다시 간다(계정마다 따로)', async () => {
  const first = fixture();
  first.enter();
  first.world.failSend = { ok: false, why: 'refused', message: '조금만 천천히 말해 주세요.' };
  first.book.send('빠른 말');
  await settle();
  first.world.failSend = 'throw'; first.book.send('끊긴 말');
  await settle();
  const [line] = first.book.getState().lines;
  first.book.dispose();

  const again = fixture({ after: first });
  assert.deepEqual(again.texts(), ['failed 빠른 말', 'failed 끊긴 말'], '첫 쪽을 받기 전부터');
  assert.equal(again.book.getState().lines[0].note, '조금만 천천히 말해 주세요.');
  assert.match(officeChatNote(again.book.getState()), /^못 보낸 채팅이 있어요/);
  again.bob('나간 사이의 말'); again.enter();
  assert.deepEqual(again.texts(), ['1 나간 사이의 말', 'failed 빠른 말', 'failed 끊긴 말']);
  again.book.retry(line.clientId);
  await settle();
  assert.deepEqual([again.texts(), again.rows[1].clientId], [['1 나간 사이의 말', '2 빠른 말', 'failed 끊긴 말'], line.clientId]);
  assert.deepEqual([again.said, again.calls], [[], ['send 빠른 말']], '새로 들어와서 옛말의 말풍선을 띄우거나 저절로 다시 보내지 않는다');
  again.book.dispose();

  assert.deepEqual(fixture({ after: first }).texts(), ['failed 끊긴 말'], '보내진 말은 빠진다');
  assert.deepEqual(fixture().texts(), [], '다른 계정에는 보이지 않는다');
});

test('말하고 바로 나간 말: 닿지 못했으면 다시 들어왔을 때 못 보냄이고, 갔으면 남지 않는다', async () => {
  const lost = fixture({ manual: true });
  lost.world.failSend = 'throw'; lost.book.send('나가면서 한 말');
  await settle();
  lost.book.dispose();
  await lost.release();
  assert.deepEqual(fixture({ after: lost }).texts(), ['failed 나가면서 한 말']);

  const sent = fixture({ manual: true });
  sent.book.send('나가면서 한 말');
  await settle();
  sent.book.dispose();
  await sent.release();
  const again = fixture({ after: sent });
  assert.deepEqual(again.texts(), []);
  again.enter();
  assert.deepEqual(again.texts(), ['1 나가면서 한 말']);
});

test('나가면서 한 말의 답이 다시 들어온 뒤에 와도: 벌써 읽어 온 말은 못 보냄으로 되살아나지 않고, 새 책의 못 보낸 말도 그대로다', async () => {
  const first = fixture({ manual: true });
  first.world.failSend = 'lost'; first.book.send('서버에는 적힌 말');
  await settle();
  first.book.dispose();
  const again = fixture({ after: first });
  assert.deepEqual(again.texts(), ['failed 서버에는 적힌 말'], '답을 들을 책이 떠났으니 다시 보낼 수 있게 둔다');
  again.enter();
  assert.deepEqual(again.texts(), ['1 서버에는 적힌 말']);
  again.world.failSend = 'throw'; again.book.send('새 책에서 못 보낸 말');
  await settle();
  await first.release(); // 옛 책의 늦은 실패
  again.book.dispose();
  assert.deepEqual(fixture({ after: first }).texts(), ['failed 새 책에서 못 보낸 말']);
});

test('나가면서 한 말을 새 책에서 다시 보내도 한 줄이고, 옛 책의 답이 먼저 와도 보내는 중으로 굳지 않는다', async () => {
  const first = fixture({ manual: true });
  first.book.send('한 말');
  await settle();
  first.book.dispose();
  const again = fixture({ manual: true, after: first });
  again.book.retry(again.book.getState().lines[0].clientId);
  await settle();
  await first.release();
  assert.deepEqual(again.texts(), ['sending 한 말']);
  await again.release();
  assert.deepEqual([again.texts(), again.rows.length], [['1 한 말'], 1]);
});

test('말풍선이나 화면이 고장 나도 채팅은 멈추지 않는다: 말은 서버로 가고, 뒤의 말도 이어지고, 읽기도 이어진다', async (t) => {
  const told = t.mock.method(console, 'error', () => undefined);
  const f = fixture();
  f.enter();
  f.world.brokenStage = true;
  assert.equal(f.book.send('하나'), true, '칸은 보낸 것으로 알고 닫힌다');
  await settle();
  assert.deepEqual([f.texts(), f.calls], [['1 하나'], ['send 하나']]);
  // 남의 말 둘의 말풍선이 모두 고장 나도 다음 신호에 또 읽는다.
  f.bob('가'); f.bob('나'); f.book.signal();
  await f.timers.pass(OFFICE_CHAT_SIGNAL_MS);
  assert.equal(told.mock.callCount(), 3, '조용히 묻지 않는다: 고장마다 기록이 남는다');
  f.world.brokenStage = false;
  let broken = true;
  const heard: string[] = [];
  f.book.subscribe(() => { if (broken) throw new Error('화면'); });
  f.book.subscribe(() => heard.push(f.texts().at(-1) ?? ''));
  f.book.send('둘');
  await settle();
  f.world.failSend = 'throw'; f.book.send('셋');
  await settle();
  f.world.failSend = null;
  f.book.retry(f.book.getState().lines.at(-1)!.clientId);
  await settle();
  broken = false;
  f.book.send('넷');
  await settle();
  assert.deepEqual(f.texts(), ['1 하나', '2 가', '3 나', '4 둘', '5 셋', '6 넷']);
  assert.deepEqual([heard[0], heard.at(-1)], ['sending 둘', '6 넷'], '고장 난 하나 때문에 다른 화면이 못 듣지 않는다');
  f.bob('다'); f.book.signal();
  await f.timers.pass(OFFICE_CHAT_SIGNAL_MS);
  assert.deepEqual([f.texts().at(-1), f.said.at(-1), f.calls.filter((call) => call.startsWith('read'))], ['7 다', '밥: 다', ['read 0', 'read 3']]);
});

test('달라진 것이 있을 때만 새 상태다(화면이 같은 값을 다시 그리지 않게)', () => {
  const f = fixture();
  f.bob('말'); f.enter();
  const before = f.book.getState();
  f.book.setOpen(false); f.book.setOn(true); f.book.retry('없는 번호');
  assert.equal(f.book.getState(), before);
});

// ─── 화면 밖의 말 ───

test('화면 밖의 말은 여섯 초 떠 있고, 마지막 세 줄까지다', async () => {
  const timers = fakeTimers(), away = new OfficeAwaySpeech(timers);
  const shown = () => away.getState().map((line) => `${line.name}: ${line.body}`);
  away.say('밥', '하나'); await timers.pass(1000);
  away.say('밥', '둘'); away.say('지연', '셋'); away.say('지연', '넷');
  assert.deepEqual(shown(), ['밥: 둘', '지연: 셋', '지연: 넷']);
  assert.equal(timers.waiting.size, 3, '밀려난 줄의 타이머는 거둔다');
  await timers.pass(OFFICE_AWAY_MS - 1);
  assert.equal(shown().length, 3);
  away.say('밥', '다섯'); await timers.pass(1);
  assert.deepEqual(shown(), ['밥: 다섯']);
  away.clear();
  assert.deepEqual([shown(), timers.waiting.size], [[], 0]);
});

// ─── 작은 규칙 ───

test('채팅 칸의 키: 한글을 짜는 중의 Enter 와 Esc 는 쓰지 않고, 누르고 있어 되풀이된 것은 삼킨다', () => {
  assert.equal(officeChatKey({ key: 'Enter', keyCode: 13 }), 'send');
  assert.equal(officeChatKey({ key: 'Escape', keyCode: 27 }), 'leave');
  assert.equal(officeChatKey({ key: 'Enter', keyCode: 13, isComposing: true }), 'compose');
  assert.equal(officeChatKey({ key: 'Enter', keyCode: 229 }), 'compose');
  assert.equal(officeChatKey({ key: 'Escape', keyCode: 229, isComposing: true }), 'compose');
  assert.equal(officeChatKey({ key: 'Enter', keyCode: 13, repeat: true }), 'held');
  assert.equal(officeChatKey({ key: 'Escape', keyCode: 27, repeat: true }), 'held');
  assert.equal(officeChatKey({ key: 'w', keyCode: 87 }), null);
  assert.equal(officeChatKey({ key: 'w', keyCode: 87, repeat: true }), null);
});

test('붙여 넣은 여러 줄은 한 칸으로, 말한 때는 한국 시각의 HH:MM 으로', () => {
  assert.equal(officeChatOneLine('\r\n첫 줄  \r\n\r\n   둘째  줄\n셋째\n'), '첫 줄 둘째  줄 셋째');
  assert.equal(officeChatTime('2026-12-14T15:07:59.000Z'), '00:07');
  assert.equal(officeChatTime('2026-12-14T05:03:00+00:00'), '14:03');
  assert.equal(officeChatTime('어제'), '');
});

// ─── 화면 ───

type Node = React.ReactElement<Record<string, unknown>>;
type Ui = Record<'OfficeChatInput' | 'OfficeChatPanel' | 'OfficeChatField', (props: Record<string, unknown>) => Node>;
const require = createRequire(import.meta.url);
let bundle: Promise<string> | null = null;
/** 화면 파일을 묶어 온다. stub 이면 훅이 첫 값만 주는 흉내다 — 부품을 함수로 불러 그 안의 키 처리를 그대로 눌러 본다. */
async function loadUi(stub: boolean): Promise<Ui> {
  bundle ??= build({
    stdin: { contents: "export * from './src/features/office/ui/OfficeChatInput'; export * from './src/features/office/ui/OfficeChatPanel';", resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic', external: ['react', 'react/jsx-runtime'], logLevel: 'silent',
  }).then((result) => result.outputFiles[0].text);
  const still = { useEffect: () => undefined, useLayoutEffect: () => undefined };
  const react = stub ? { ...React, ...still, useState: (first: unknown) => [first, () => undefined], useRef: (first: unknown) => ({ current: first }), useId: () => 'id' } : { ...React, ...still };
  const module = { exports: {} as Ui };
  new Function('require', 'module', 'exports', await bundle)((id: string) => (id === 'react' ? react : require(id)), module, module.exports);
  return module.exports;
}
/** 그려진 것에서 이 칸을 찾는다(함수로 된 부품은 불러서 안까지 본다). className 을 주면 그 이름이 붙은 것만. */
function find(node: unknown, tag: string, className?: string): Node | null {
  if (Array.isArray(node)) { for (const child of node) { const found = find(child, tag, className); if (found) return found; } return null; }
  if (!React.isValidElement(node)) return null;
  const element = node as Node;
  if (element.type === tag && (!className || element.props.className === className)) return element;
  return find(typeof element.type === 'function' ? (element.type as (props: unknown) => unknown)(element.props) : element.props.children, tag, className);
}
/** 칸에서 키를 누른다. 돌려주는 것: 그 사건이 막혔는지. */
function press(input: Node, key: string, value: string, over: { keyCode?: number; isComposing?: boolean; repeat?: boolean } = {}) {
  const event = { key, keyCode: over.keyCode ?? (key === 'Enter' ? 13 : 27), repeat: !!over.repeat, nativeEvent: { isComposing: !!over.isComposing }, currentTarget: { value }, stopped: false, prevented: false,
    stopPropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; } };
  (input.props.onKeyDown as (event: unknown) => void)(event);
  return { stopped: event.stopped, prevented: event.prevented };
}

const entry = (id: number, userId: string, body: string, over: Partial<OfficeChatEntry> = {}): OfficeChatEntry =>
  ({ id, clientId: uuid(id + 500), userId, name: userId === 'me' ? '한솔' : '밥', body, at: `${DAY}T0${5 + Math.floor(id / 10)}:0${id % 10}:00.000Z`, state: 'sent', ...over });
const stateOf = (lines: OfficeChatEntry[]): OfficeChatState => ({ day: DAY, lines, unread: 0, on: true });
const nothing = () => undefined;

test('아래 칸의 Enter: 보내고 비우고 닫는다 · 빈 칸은 닫기만 · 한글을 짜는 중이면 아무 일도 없다', async () => {
  const { OfficeChatInput } = await loadUi(true);
  const log: string[] = [];
  const input = find(OfficeChatInput({
    draft: '안녕', note: '', onDraft: (text: string) => log.push(`draft(${text})`), onClose: () => log.push('close'),
    onSend: (text: string) => { log.push(`send(${text})`); return text !== '꺼진 뒤의 말'; },
  }), 'input') as Node;
  assert.deepEqual(press(input, 'Enter', '안녕', { isComposing: true }), { stopped: true, prevented: false });
  assert.deepEqual(press(input, 'Enter', '안녕', { keyCode: 229 }), { stopped: true, prevented: false });
  press(input, 'Escape', '안녕', { isComposing: true });
  press(input, 'Enter', '', { repeat: true });
  assert.deepEqual(log, [], '짜는 중의 키와 되풀이된 키는 보내지도 닫지도 않는다');
  assert.deepEqual(press(input, 'Enter', '안녕'), { stopped: true, prevented: true });
  assert.deepEqual(log.splice(0), ['send(안녕)', 'draft()', 'close']);
  press(input, 'Enter', '  ');
  assert.deepEqual(log.splice(0), ['draft()', 'close'], '빈 칸은 보내지 않고 닫는다');
  press(input, 'Enter', '꺼진 뒤의 말');
  assert.deepEqual(log.splice(0), ['send(꺼진 뒤의 말)'], '못 보내는 때에는 글을 지우지 않는다');
  assert.deepEqual(press(input, 'Escape', '안녕'), { stopped: true, prevented: true }, 'Esc 가 다른 것까지 닫지 않는다');
  assert.deepEqual(log.splice(0), ['close'], 'Esc 는 글을 남긴다');
});

test('이모지를 골라 다른 글로 바꿔도 200자까지다: 넘친 만큼 방금 넣은 글의 끝에서 빼고 뒤의 글은 그대로 둔다', async () => {
  const { OfficeChatField } = await loadUi(true);
  const drafts: string[] = [];
  const input = find(OfficeChatField({ draft: `${'🙂'.repeat(100)}뒤`, onDraft: (text: string) => drafts.push(text), onEnter: nothing, placeholder: '' }), 'input') as Node;
  /** 칸의 글이 이렇게 바뀌었다. at 은 글자를 넣은 뒤의 커서(브라우저의 셈). */
  const change = (value: string, at: number, isComposing = false) => {
    const field = { value, selectionStart: at, setRangeText(text: string, from: number, to: number) { this.value = this.value.slice(0, from) + text + this.value.slice(to); } };
    (input.props.onChange as (event: unknown) => void)({ currentTarget: field, nativeEvent: { isComposing } });
    return drafts.at(-1);
  };
  assert.equal(change(`${'가'.repeat(250)}뒤`, 250), `${'가'.repeat(199)}뒤`);
  assert.equal(change(`앞${'🙂'.repeat(210)}뒤`, 421), `앞${'🙂'.repeat(198)}뒤`, '이모지를 반으로 가르지 않는다');
  assert.equal(change('가'.repeat(200), 200), '가'.repeat(200));
  assert.equal(change('가'.repeat(201), 201, true), '가'.repeat(201), '한글을 짜는 중에는 건드리지 않는다(맺을 때 브라우저가 자른다)');
});

test('포커스가 아래 칸의 밖으로 나가면(Tab · 위에 뜬 창) 닫고, 벌써 간 자리에서 포커스를 빼앗지 않는다', async () => {
  const { OfficeChatInput } = await loadUi(true);
  const log: string[] = [];
  let blur: (to: unknown) => void = () => undefined;
  const field = { name: '칸' }, stage = { name: '무대' };
  const box = OfficeChatInput({
    draft: '쓰던 글', note: '', onDraft: (text: string) => log.push(`draft(${text})`), onSend: () => true,
    // 쓰는 쪽은 닫으면서 포커스를 무대로 돌린다: 그때도 칸은 포커스를 잃는다.
    onClose: () => { log.push('close'); blur(stage); },
  });
  blur = (to) => (box.props.onBlur as (event: unknown) => void)({ relatedTarget: to, currentTarget: { contains: (other: unknown) => other === field } });
  blur(null);
  blur(field);
  assert.deepEqual(log, [], '창 자체가 포커스를 잃은 때(갈 곳이 없다)와 상자 안에서 옮긴 때는 그대로');
  press(find(box, 'input') as Node, 'Escape', '쓰던 글');
  assert.deepEqual(log.splice(0), ['close'], 'Esc 로 닫으며 무대로 옮긴 포커스에 또 닫지 않는다');
  blur({ focus: () => log.push('간 자리에 포커스') });
  assert.deepEqual(log, ['close', '간 자리에 포커스'], '한 번만 닫고, 글은 남긴다');
});

test("패널의 '다시'를 누르면 그 말만 다시 보낸다", async () => {
  const { OfficeChatPanel } = await loadUi(true);
  const log: string[] = [], failed = entry(0, 'me', '못 간 말', { state: 'failed' });
  const panel = OfficeChatPanel({ state: stateOf([entry(1, 'bob', '말'), failed]), me: { id: 'me' }, onSend: () => true, onRetry: (id: string) => log.push(id), onDrop: (id: string) => log.push(`drop ${id}`), onClose: () => log.push('close') });
  (find(panel, 'button', 'office-chat-retry')?.props.onClick as () => void)();
  assert.deepEqual(log, [failed.clientId]);
});

test('패널의 칸: Enter 는 보내고 열린 채로, Esc 는 패널의 규칙에 맡기되 한글을 짜는 중의 Esc 는 넘기지 않는다', async () => {
  const { OfficeChatPanel } = await loadUi(true);
  const log: string[] = [];
  const input = find(OfficeChatPanel({
    state: stateOf([]), me: { id: 'me' }, draft: '안녕', onDraft: (text: string) => log.push(`draft(${text})`),
    onSend: (text: string) => { log.push(`send(${text})`); return true; }, onRetry: nothing, onClose: () => log.push('close'),
  }), 'input') as Node;
  press(input, 'Enter', '안녕');
  press(input, 'Enter', '  ');
  assert.deepEqual(log, ['send(안녕)', 'draft()']);
  assert.deepEqual(press(input, 'Escape', '안녕'), { stopped: false, prevented: false });
  assert.deepEqual(press(input, 'Escape', '안녕', { isComposing: true }), { stopped: true, prevented: false });
});

test('칸의 모습: 이름표 · 200자 · 180자부터의 남은 수 · 위의 한 줄', async () => {
  const { OfficeChatInput } = await loadUi(false);
  const html = (draft: string, note = '') => renderToStaticMarkup(React.createElement(OfficeChatInput as unknown as React.FC<Record<string, unknown>>, { draft, note, onDraft: nothing, onSend: () => true, onClose: nothing }));
  const empty = html('');
  assert.match(empty, /<input type="text"[^>]*aria-label="채팅"/);
  assert.match(empty, /maxLength="200"/i);
  assert.doesNotMatch(empty, /office-chat-left|office-chat-note/);
  assert.doesNotMatch(html('가'.repeat(179)), /office-chat-left/);
  assert.match(html('가'.repeat(180)), /office-chat-left">20자 남음</);
  // 이모지는 화면의 셈으로 한 자, 브라우저의 셈으로 두 자다.
  const faces = html('🙂'.repeat(185));
  assert.match(faces, /15자 남음/);
  assert.match(faces, /maxLength="385"/i);
  assert.match(html('', '못 보낸 채팅이 있어요.'), /office-chat-note">못 보낸 채팅이 있어요\.</);
});

test('패널의 모습: 빈 모습 · 이어 말하면 이름 한 번 · 못 보냄과 다시 · 글은 글자로만', async () => {
  const { OfficeChatPanel } = await loadUi(false);
  const html = (lines: OfficeChatEntry[]) => renderToStaticMarkup(React.createElement(OfficeChatPanel as unknown as React.FC<Record<string, unknown>>, { state: stateOf(lines), me: { id: 'me' }, onSend: () => true, onRetry: nothing, onClose: nothing }));
  const empty = html([]);
  assert.match(empty, /오늘 나눈 말이 없어요\. 걸어 다니다 Enter 를 누르면 말할 수 있어요\./);
  assert.match(empty, /오늘이 지나면 사라져요\.</);
  assert.doesNotMatch(empty, /내 화면에만/, '방구와 창문 여닫기도 모두에게 보인다(v1.160.0)');
  assert.match(empty, /role="log"/);

  const talk = html([
    entry(1, 'bob', '<b>굵게</b> https://example.com'), entry(2, 'bob', '이어서'), entry(3, 'me', '내 말'), entry(4, 'bob', '다시 밥'),
    entry(0, 'me', '느린 말', { state: 'sending', clientId: uuid(901) }), entry(0, 'me', '빠른 말', { state: 'failed', note: '조금만 천천히 말해 주세요.', clientId: uuid(902) }),
  ]);
  assert.doesNotMatch(talk, /오늘 나눈 말이 없어요/);
  assert.equal(talk.match(/office-chat-name">밥</g)?.length, 2, '이어 말하면 이름은 한 번');
  assert.equal(talk.match(/office-chat-name">한솔</g)?.length, 2);
  assert.match(talk, /<time dateTime="2026-12-14T05:01:00\.000Z">14:01<\/time><div><b class="office-chat-name">밥<\/b><span class="office-chat-text">&lt;b&gt;굵게&lt;\/b&gt; https:\/\/example\.com<\/span>/i, '시각 · 이름 · 글, 꾸밈 글도 글자 그대로');
  assert.doesNotMatch(talk, /<a /);
  assert.equal(talk.match(/office-chat-line--sending/g)?.length, 1);
  assert.match(talk, /못 보냄 · <button[^>]*>다시<\/button> · <button[^>]*>지우기<\/button> · 조금만 천천히 말해 주세요\./);
  assert.equal(talk.match(/office-chat-retry/g)?.length, 2, '다시와 지우기는 못 보낸 줄에만');
});

test('화면의 말은 채팅이다, 되풀이 타이머로 읽지 않는다', () => {
  for (const file of ['domain/officeChat.ts', 'ui/OfficeChatInput.tsx', 'ui/OfficeChatPanel.tsx']) {
    const code = readFileSync(new URL(`../src/features/office/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(code, /setInterval/, file);
    assert.doesNotMatch(code, /메시지|이야기/, file);
  }
});
