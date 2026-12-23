/** 네트워크 없이 임시 PGlite에 사무실 출입과 공동 수조 SQL을 적용한다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { build } from 'esbuild';
import tank, { type Tank } from '../src/features/habitat/aquarium/model.ts';
import { samples } from '../src/features/habitat/aquarium/painting.ts';
import { isHabitatKind, encodeHabitat, HABITAT_BYTES, readHabitatRecord } from '../src/shared/habitat.ts';

const read = (name: string) => readFileSync(name, 'utf8').replace(/\r\n/g, '\n');
const sql = read('DEVLOG/migrations/2026-12-21-office-aquarium.sql');
const smoke = read('DEVLOG/verification/2026-12-21-office-aquarium-smoke.sql');
const snap = { version: 1, kind: 'aquarium', tick: 0, state: tank.create(81723, 'reef') };
const row = { kind: 'aquarium', revision: 1, snapshot: JSON.stringify(snap), savedAt: 123, now: 124, editor: '한솔' };

test('수조 직렬화 — UTF-8 256KiB 미만, 유한수, 다른 종류 거부와 서버 응답 검사', () => {
  const sized = (n: number) => ({ ...snap, padding: '물고기🐠' + '1'.repeat(n) });
  const extra = HABITAT_BYTES - Buffer.byteLength(JSON.stringify(sized(0)));
  assert.ok(encodeHabitat('aquarium', sized(extra - 1)));
  assert.equal(encodeHabitat('aquarium', sized(extra)), null);
  const boundary = ' '.repeat(10) + JSON.stringify(sized(extra - 10));
  assert.ok(boundary.length < HABITAT_BYTES);
  assert.equal(readHabitatRecord('aquarium', {...row, snapshot:boundary}), null);
  assert.equal(isHabitatKind('island'), false);
  assert.equal(encodeHabitat('aquarium', { ...snap, kind: 'island' }), null);
  const loop: Record<string, unknown> = {};
  loop.next = loop;
  for (const state of [loop, { fish:new Array(300) }, { bad: NaN }, { bad: Infinity }, new Date(), [], 1, null]) {
    assert.equal(encodeHabitat('aquarium', { ...snap, state }), null);
  }
  for (const tick of [-1, 1.2, 1e12 + 1]) assert.equal(encodeHabitat('aquarium', { ...snap, tick }), null);
  for (const broken of [{ kind: 'island' }, { snapshot: null }, { snapshot: '{}' }, { now: 122 }, { editor: 0 }, { revision: -1 }]) {
    assert.equal(readHabitatRecord('aquarium', { ...row, ...broken }), null);
  }
  const empty = { ...row, revision: 0, editor: '', snapshot: null, savedAt: 0 };
  assert.deepEqual(readHabitatRecord('aquarium', empty), { ...empty, conflict: false });
  assert.deepEqual(readHabitatRecord('aquarium', { ...row, secret: 'token' }), { ...row, snapshot: snap, conflict: false });
});

async function ipc() {
  const compiled = await build({
    entryPoints: ['electron/officeServerIpc.ts'], bundle: true, write: false, platform: 'node', format: 'esm',
    plugins: [{ name: 'isolated', setup(builder) {
      builder.onResolve({ filter: /^(electron|\.\/supabase)$/ }, () => ({ path: 'io', namespace: 'stub' }));
      builder.onLoad({ filter: /./, namespace: 'stub' }, () => ({ contents: 'export const supabase = {}, ipcMain = {};' }));
    } }],
  });
  return import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].contents).toString('base64'));
}

test('사무실 메인 — epoch · 계정 · 개발 실행 검사, PT409 만 최신 상태를 다시 읽고 실패 후 중복 저장하지 않는다', async () => {
  const { registerOfficeServerIpc } = await ipc();
  const calls: [string, Record<string, unknown>][] = [];
  const handlers = new Map<string, (...args: any[]) => Promise<any>>();
  let epoch = 2, failure = '', move = false;
  const register = (packaged: boolean) => registerOfficeServerIpc({
    getSessionOriginOrThrow: () => ({ userId: 'me', epoch }),
    packaged, env: {}, ipc: { handle: (name: string, fn: any) => handlers.set(name, fn) }, send() {},
    session: { tokenFor: (id: string) => 'token-' + id },
    client: { rpc: (name: string, args: Record<string, unknown>) => ({ abortSignal: async () => {
      calls.push([name, args]);
      if (move) epoch++;
      if (name.endsWith('_save') && failure) return { data: null, error: { code: failure } };
      return { data: row, error: null };
    } }) },
  });
  const save = () => handlers.get('habitat:save')!({}, 'aquarium', 0, snap, 'me', 2);
  const fetch = (...args: unknown[]) => handlers.get('habitat:read')!({}, ...args);
  register(false);
  assert.equal((await save()).why, 'held');
  register(true);
  assert.equal((await fetch('aquarium', 'me', 1)).why, 'held');
  assert.equal((await fetch('aquarium', 'other', 2)).why, 'held');
  assert.equal((await fetch('ocean', 'me', 2)).why, 'refused');
  assert.equal((await handlers.get('habitat:save')!({}, 'island', 0, snap, 'me', 2)).why, 'refused');
  for (const revision of [-1, 1.2, Number.MAX_SAFE_INTEGER]) {
    assert.equal((await handlers.get('habitat:save')!({}, 'aquarium', revision, snap, 'me', 2)).why, 'refused');
  }
  assert.equal(calls.length, 0);
  assert.deepEqual(await save(), { ok: true, value: { ...row, snapshot: snap, conflict: false } });
  assert.deepEqual(calls.pop(), ['office_session_habitat_save', {
    p_session_token: 'token-me', p_kind: 'aquarium', p_expected: 0, p_snapshot: JSON.stringify(snap),
  }]);
  failure = 'PT409';
  assert.deepEqual(await save(), { ok: true, value: { ...row, snapshot: snap, conflict: true } });
  assert.deepEqual(calls.splice(0).map(([name]) => name), ['office_session_habitat_save', 'office_session_habitat_read']);
  failure = '503';
  assert.equal((await save()).why, 'offline');
  assert.equal(calls.length, 1);
  move = true;
  assert.equal((await fetch('aquarium', 'me', 2)).why, 'held');
});

test('두 래퍼만 열고 기존 신호와 재접속에서만 재조회 요청을 전달한다', () => {
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE ALL ON TABLE public.office_habitats FROM PUBLIC, anon, authenticated/);
  assert.equal(sql.match(/public.office_person\(p_session_token, false\)/g)?.length, 2);
  assert.match(sql, /ERRCODE = 'PT409'/);
  assert.match(sql, /office_notify_change\('office-habitat-changed', 'all'\)/);
  assert.doesNotMatch(sql, /publication|40001/i);
  const realtime = read('electron/realtime.ts');
  assert.ok(realtime.includes("built.on('broadcast', { event: 'office-habitat-changed' }, () => callbacks.onHabitatChange?.());"));
  assert.ok(realtime.includes('if (reconnected) callbacks.onHabitatChange?.();'));
  assert.ok(read('electron/main.ts').includes("onHabitatChange: () => officeWindows.screen()?.webContents.send('habitat:changed')"));
  const preload = read('electron/preload.ts');
  assert.ok(preload.includes("ipcRenderer.invoke('habitat:read', kind, as, canonicalSessionEpoch)"));
  assert.ok(preload.includes("ipcRenderer.invoke('habitat:save', kind, expected, snapshot, as, canonicalSessionEpoch)"));
  assert.ok(preload.includes("ipcRenderer.removeListener('habitat:changed', listener)"));
});

test('로컬 PGlite에서 세션 · 사무실 출입과 회수 · 두 계정 저장과 충돌 · SQL 재적용과 롤백', async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon,authenticated;
      CREATE TABLE public.users(id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT DEFAULT 'user', password TEXT);
      CREATE SCHEMA realtime; CREATE TABLE realtime.messages(payload JSONB,event TEXT,topic TEXT,private BOOLEAN);
      CREATE FUNCTION realtime.send(payload JSONB,event TEXT,topic TEXT,private BOOLEAN) RETURNS VOID LANGUAGE SQL AS
        'INSERT INTO realtime.messages VALUES(payload,event,topic,private)';`);
    const auth = read('DEVLOG/migrations/2026-09-05-app-sessions-gantt-auth.sql');
    await db.exec(auth.slice(0, auth.indexOf('-- ── 3)')));
    await db.exec(read('DEVLOG/migrations/2026-12-14-office-together.sql'));
    await db.exec("INSERT INTO public.users(id, name) VALUES(public.office_owner_id(), '한솔')");
    await db.exec(sql);
    await db.exec(smoke);
    assert.deepEqual((await db.query('SELECT * FROM office_habitats')).rows, []);
    await db.exec(`INSERT INTO app_sessions(token_hash,user_id,expires_at)
      VALUES(encode(sha256(convert_to(repeat('f',64),'UTF8')),'hex'),public.office_owner_id(),now()+interval '1 day')`);
    // 기존 체험용 테이블을 가정한 격리된 트랜잭션. 원래 다른 종류의 행은 읽거나 수정할 수 없다.
    await db.exec(`BEGIN;
      ALTER TABLE office_habitats DROP CONSTRAINT office_habitats_kind_check;
      INSERT INTO office_habitats VALUES('island', 47, '{"kept":true}', 123, '기존 계정');`);
    await db.exec(sql);
    await db.query("SELECT office_session_habitat_save(repeat('f',64),'aquarium',0,$1)", [row.snapshot]);
    assert.deepEqual((await db.query("SELECT * FROM office_habitats WHERE kind = 'island'")).rows,
      [{kind:'island', revision:47, snapshot:'{"kept":true}', saved_at:123, editor:'기존 계정'}]);
    await db.exec("ROLLBACK");
    const call = (version: number) => db.query("SELECT public.office_session_habitat_save(repeat('f',64),'aquarium',$1,$2) AS saved", [version, JSON.stringify(snap)]);
    const first = (await call(0)).rows[0].saved;
    assert.deepEqual(readHabitatRecord('aquarium', first)?.snapshot, snap);
    await db.exec(sql);
    await db.exec(smoke);
    await assert.rejects(call(0), { code: 'PT409' });
    assert.equal((await call(1)).rows[0].saved.revision, 2);
    const signals = (await db.query("SELECT * FROM realtime.messages WHERE event = 'office-habitat-changed'")).rows;
    assert.deepEqual(signals.map((r: any) => r.payload), ['INSERT', 'UPDATE'].map((op) => ({ table: 'office_habitats', op })));
    assert.ok(signals.every((r: any) => r.topic === 'bflow-realtime' && !r.private));

    // 실제 게임을 조작해 만든 상태가 서버를 한 바퀴 돌아도 다음 장면의 계산이 같아야 한다.
    let rev = 2;
    for (const preset of tank.presets) {
      const state = tank.create(81723, preset.id);
      if (preset.id === 'lagoon') {
        state.clearedKelp = 63;
        for (const row of [0,1,2] as const) state.decor.push({kind:'kelp',x:.5,row});
      }
      tank.act(state, { tool: 'feed', x: .5, y: .2 });
      for (let i = 0; i < 30; i++) tank.tick(state);
      const payload = encodeHabitat('aquarium', { version: 1, kind: 'aquarium', tick: 30, state });
      assert.ok(payload);
      const result = (await db.query("SELECT public.office_session_habitat_save(repeat('f',64),'aquarium',$1,$2) AS saved",
        [rev++, payload])).rows[0].saved;
      const restored = readHabitatRecord('aquarium', result)?.snapshot as { state: Tank };
      assert.ok(tank.valid(restored.state));
      tank.tick(state);
      tank.tick(restored.state);
      assert.deepEqual(restored.state, state);
    }

    // 모델에서 거절하는 상태가 실제 저장을 통과해 동료들의 재접속을 막지 않아야 한다.
    const invalid: Array<(t: Tank) => void> = [
      t => { t.fish[0].kind = 28; },
      t => { t.fish[0].id = t.fish[1].id; },
      t => { t.fish[0].x = -1; },
      t => { t.fish[0].targetY = 1.5; },
      t => { t.fish[0].name = '이름\n'; },
      t => { t.fish.length = 0; },
      t => { t.fish[0].art = samples[0].art; },
      t => { t.fish.push({...t.fish[1], kind:1, id:++t.serial, art:{pixels:'A', parts:'.'}}); },
      t => { t.fish.push({...t.fish[1], kind:1, id:++t.serial, art:{pixels:'A'+'.'.repeat(383), parts:'.'.repeat(383)+'T'}}); },
      t => { t.food.push({x:.2, y:.5, born:t.ticks + 1}); },
      t => { t.decor.push({kind:'terrace', x:.3, level:4}); },
      t => { t.clearedKelp = 64; },
      t => { t.clearedKelp = -1; },
      t => { t.clearedKelp = 1.5; },
      t => { Object.assign(t.decor[0],{row:3}); },
      t => { Object.assign(t.decor[0],{row:.5}); },
      t => { Object.assign(t.decor[0],{row:null}); },
      t => { t.waves.push({kind:'ring', x:2, y:.4, born:0}); },
      t => { t.oxygen = 101; },
      t => { t.care = 450; },
    ];
    for (const corrupt of invalid) {
      const damaged = structuredClone(snap);
      corrupt(damaged.state);
      assert.equal(tank.valid(damaged.state), false, String(corrupt));
      await assert.rejects(db.query("SELECT office_session_habitat_save(repeat('f',64),'aquarium',$1,$2)",
        [rev, JSON.stringify(damaged)]), {code:'22023'}, String(corrupt));
    }

    // 이미 있던 무서명 그림과 신규 서명이 공존한다. 새 그림에만 현재 세션 사용자의 이름을 쓴다.
    const state = tank.create(81723, 'reef');
    const serialize = () => JSON.stringify({ version: 1, kind: 'aquarium', tick: 0, state }, null, 1);
    const saveTank = async (revision: number, body = serialize()) =>
      (await db.query("SELECT public.office_session_habitat_save(repeat('f',64),'aquarium',$1,$2) AS saved", [revision, body])).rows[0].saved;
    const artistId = (await db.query('SELECT public.office_owner_id() AS id')).rows[0].id as string;
    tank.act(state, { tool: 'paint', art: samples[1].art, artist: '이름 변경' });
    const named = state.fish[state.fish.length - 1];
    tank.act(state, { tool: 'paint', art: samples[0].art });
    const legacy = state.fish[state.fish.length - 1];
    await db.query("UPDATE office_habitats SET snapshot=$1 WHERE kind='aquarium'", [serialize()]);
    const name = '\u3000' + '빛'.repeat(96) + '\u2069"🐠"\u00a0넘침\n';
    await db.query('UPDATE users SET name=$1 WHERE id=public.office_owner_id()', [name]);
    tank.act(state, { tool: 'paint', art: samples[1].art, artist: name, artistId, name: '별빛' });
    const signed = state.fish[state.fish.length - 1];
    assert.equal(signed.artist, '빛'.repeat(96) + '"🐠"');
    assert.equal(signed.artistId, artistId);
    const wrongId = serialize().replace(JSON.stringify(artistId), '"another-account"');
    await assert.rejects(saveTank(rev, wrongId), { code: '22023' });
    const forged = serialize().replace(JSON.stringify(signed.artist), '"타인"');
    await assert.rejects(saveTank(rev, forged), { code: '22023' });
    assert.equal((await saveTank(rev++)).snapshot, serialize(), '올바른 서명은 공백과 숫자 표기까지 그대로 보존');
    await assert.rejects(saveTank(rev - 1, forged), { code: 'PT409' });
    await db.query("UPDATE users SET name='이름 변경' WHERE id=public.office_owner_id()");
    tank.act(state, { tool: 'rename', id: signed.id, name: '파도' });
    state.fish.reverse();
    for (const [index, edit] of [
      [0, { ...signed, art: samples[2].art }], [0, { ...signed, artist: '이름 변경' }],
      [0, { ...signed, artist: undefined }], [0, { ...signed, artist: undefined, artistId: undefined, art: undefined }],
      [0, { ...signed, artistId: 'another-account' }], [0, { ...signed, artistId: undefined }],
      [1, { ...legacy, artist: '이름 변경' }], [2, { ...named, artistId }],
      [3, { ...state.fish[3], artist: '이름 변경' }], [3, { ...state.fish[3], artistId }],
      [0, { ...signed, id: legacy.id }],
    ] as const) {
      const changed = JSON.parse(serialize());
      changed.state.fish[index] = edit;
      await assert.rejects(saveTank(rev, JSON.stringify(changed)), { code: '22023' });
    }
    assert.equal((await saveTank(rev++)).snapshot, serialize());
    tank.act(state, { tool: 'release', id: signed.id });
    assert.equal((await saveTank(rev++)).snapshot, serialize());
    tank.act(state, { tool: 'paint', art: samples[1].art, artistId });
    tank.act(state, { tool: 'paint', art: samples[2].art, artist: '이름 변경' });
    const unsigned = serialize();
    const tight = JSON.stringify({ ...JSON.parse(unsigned), padding:'' });
    const full = tight.slice(0,-2) + 'x'.repeat(HABITAT_BYTES - Buffer.byteLength(tight) - 1) + '"}';
    await assert.rejects(saveTank(rev, full), { code: '22023' });
    const stamped = JSON.parse((await saveTank(rev++, unsigned)).snapshot).state;
    assert.ok(tank.valid(stamped));
    assert.equal(stamped.fish[0].artist, undefined);
    assert.equal(stamped.fish[0].artistId, undefined);
    assert.equal(stamped.fish[1].artist, '이름 변경');
    assert.equal(stamped.fish[1].artistId, undefined, '같은 이름의 옛 그림을 지금 접속한 계정에 연결하지 않는다');
    assert.deepEqual(stamped.fish.slice(-2).map(f => f.artistId), [artistId, artistId]);
    assert.deepEqual(stamped.fish.slice(-2).map(f => f.artist), ['이름 변경', '이름 변경']);

    // PGlite의 한 연결에서 두 세션이 같은 39마리 판을 읽었다고 가정해 저장 순서를 재현한다.
    await db.exec(`INSERT INTO users(id,name) VALUES('guest','이름 변경');
      INSERT INTO app_sessions(token_hash,user_id,expires_at)
        VALUES(encode(sha256(convert_to(repeat('e',64),'UTF8')),'hex'),'guest',now()+interval '1 day');
      SELECT office_session_scene_save(repeat('f',64), 0, gen_random_uuid(), NULL, 1,
        '{"version":1,"rooms":[{"id":"r1"}],"props":[],"wallItems":[],"spawn":{"x":1,"z":1,"dir":"D"}}'::JSONB, NULL, NULL);
      SELECT office_session_viewer_set(repeat('f',64),'guest',true);`);
    for (let i = stamped.fish.length; i < 39; i++) tank.act(stamped, {tool:'adopt', value:i % 28});
    const serializeTank = (state: Tank) => JSON.stringify({...snap, state});
    await saveTank(rev++, serializeTank(stamped));
    const lastSeat = structuredClone(stamped);
    tank.act(lastSeat, {tool:'paint', art:samples[0].art, name:'별빛'});
    const winner = (await db.query("SELECT office_session_habitat_save(repeat('e',64),'aquarium',$1,$2) AS saved",
      [rev, serializeTank(lastSeat)])).rows[0].saved;
    const final = JSON.parse(winner.snapshot).state;
    assert.ok(tank.valid(final));
    assert.equal(final.fish.length, 40);
    assert.equal(final.fish.at(-1)?.artistId, 'guest', '이름이 같아도 서버가 접속 계정으로 서명한다');
    tank.act(stamped, {tool:'paint', art:samples[1].art, name:'별빛'});
    await assert.rejects(saveTank(rev, serializeTank(stamped)), {code:'PT409'});
    final.fish.push({...final.fish[3], id:++final.serial});
    await assert.rejects(saveTank(rev+1, serializeTank(final)), {code:'22023'});
    const observed = (await db.query("SELECT office_session_habitat_read(repeat('f',64),'aquarium') AS seen")).rows[0].seen;
    assert.equal(observed.snapshot, winner.snapshot);
    assert.equal(observed.revision, rev + 1);
    await db.exec(smoke);
  } finally { await db.close(); }
});
