/** 운영 연결 없이 새 설치 순서와 기존 쪽지가 있는 경우를 함께 확인한다. */
import test from 'node:test';
import { togetherLayout } from './fixtures/office/together-cases.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { OFFICE_OWNER_USER_ID, readOfficeStickies } from '../src/shared/officeTogether.ts';

const runtime = process.env.BFLOW_PGLITE_MODULE;
const sql = (name: string) => readFileSync(new URL(`../DEVLOG/migrations/${name}.sql`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const migration = sql('2026-12-19-office-sticky-retention');
const desk = sql('2026-12-16-office-desk-fun'), place = sql('2026-12-17-office-sticky-place');
const names = ['office_stickies_page', 'office_session_sticky_add', 'office_session_sticky_add_at', 'office_session_sticky_move'];
const definition = (text: string, name: string) => text.split('CREATE OR REPLACE FUNCTION public.' + name + '(')[1].split('$$;')[0];

test('쪽지 보관은 붙이기 두 경로와 읽기·이동만 바꾼다. 기한 청소를 없애고 각종 제한과 권한은 유지한다', () => {
  const code = migration.replace(/--[^\n]*/g, '');
  assert.deepEqual(Array.from(code.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)/g), m=>m[1]), names);
  assert.doesNotMatch(code, /\b(?:DELETE|DROP|TRUNCATE|ALTER|GRANT|REVOKE|INTERVAL)\b/i);
  for(const [name, before] of [[names[1],desk],[names[2],place]]) {
    const old = definition(before,name).replace(/    -- 지난 것이 있을 때만 치운다:[\s\S]*?    END IF;\n/,'');
    assert.equal(definition(migration,name),old);
  }
  assert.equal(definition(migration,names[3]),definition(place,names[3]).replace(" AND x.created_at > now() - interval '14 days'",''));
  assert.match(definition(migration,names[0]),/WHERE p_people \? s.desk_user/);
  assert.match(definition(migration,names[0]),/WHERE s.position <= 6/);
});

test('실제 SQL에서 묵은 쪽지와 낙서는 살아 있고 구버전·현재 버전 모두 새 쪽지를 붙여도 지워지지 않는다',
  {skip:!runtime, timeout:90000}, async () => {
  const {PGlite} = await import(pathToFileURL(runtime!).href);
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon,authenticated,service_role;
      CREATE TABLE public.users(id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT DEFAULT 'user', password TEXT, slack_id TEXT, hire_date TEXT, birthday TEXT,
        is_initial_password BOOLEAN, created_at TIMESTAMPTZ DEFAULT now(), is_compositor BOOLEAN, is_acting_supervisor BOOLEAN);
      CREATE SCHEMA realtime;
      CREATE TABLE realtime.messages(seq SERIAL, payload JSONB,event TEXT,topic TEXT,private BOOLEAN);
      CREATE FUNCTION realtime.send(payload JSONB,event TEXT,topic TEXT,private BOOLEAN) RETURNS VOID LANGUAGE SQL AS 'INSERT INTO realtime.messages(payload,event,topic,private) VALUES(payload,event,topic,private)';`);
    const auth = sql('2026-09-05-app-sessions-gantt-auth');
    await db.exec(auth.slice(0, auth.indexOf('-- ── 4)')));
    await db.exec('REVOKE ALL ON FUNCTION public.app_session_user_id(text) FROM PUBLIC,anon,authenticated');
    const users = [OFFICE_OWNER_USER_ID,'alice','bob','carol'], tokens = ['a','b','c','d'].map(s=>s.repeat(64));
    for(const [index,id] of users.entries()) {
      await db.query('INSERT INTO users(id,name,role) VALUES ($1,$1,$2)',[id,index===0?'admin':'user']);
      await db.query("INSERT INTO app_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",
        [createHash('sha256').update(tokens[index]).digest('hex'),id]);
    }
    for(const name of ['11-office-notes','14-office-together','15-office-titles','15-office-desk-fine','16-office-desk-fun',
      '17-office-doodle-fine','17-office-sticky-place','18-office-guest-art']) await db.exec(sql('2026-12-'+name));

    const call = async (name:string, user:number, ...args:unknown[]) => {
      const params = [tokens[user],...args];
      const query = `SELECT public.office_session_${name}(${params.map((_,i)=>'$'+(i+1)).join(',')}) AS value`;
      return (await db.query(query,params)).rows[0].value;
    };
    const sync = async (have={})=>call('sync',0,{stickies:have,doodles:{}});
    const page = async ()=>readOfficeStickies((await sync()).stickies)!.changed.alice??[];
    const placed = randomUUID(), old = randomUUID(), data = 'A'.repeat(13308);
    await db.exec('SET ROLE anon');
    await call('scene_save',0,0,randomUUID(),null,1,togetherLayout(1),'[]',null);
    for(const id of users.slice(1)) await call('viewer_set',0,id,true);
    await call('sticky_add',2,'alice',old,'오래 둔 쪽지','pink');
    await call('sticky_add_at',1,'alice',placed,'자리 있는 쪽지','yellow',.3,.5,1.2);
    await call('doodle_save',2,'alice',0,data);
    await db.exec(`RESET ROLE;
      UPDATE office_stickies SET created_at = now() - CASE WHEN pos_x IS NULL THEN interval '401 days' ELSE interval '400 days' END;
      UPDATE office_doodles SET drawn_at = drawn_at - interval '400 days';
      SET ROLE anon`);
    assert.deepEqual(await page(),[]);
    await db.exec('RESET ROLE');
    const acl = async ()=>(await db.query(`SELECT oid,proname,proacl::text,prosecdef,proconfig FROM pg_proc
      WHERE pronamespace = 'public'::regnamespace AND proname=ANY($1) ORDER BY oid`,[names])).rows;
    const grants = await acl();
    assert.equal(grants.length,4);
    const contents = async ()=>(await db.query('SELECT * FROM office_stickies ORDER BY id')).rows;
    const original = await contents();
    await db.exec(migration);
    await db.exec(migration);
    assert.deepEqual(await contents(),original);
    assert.deepEqual(await acl(),grants);
    await db.exec('SET ROLE anon');
    await assert.rejects(db.query('SELECT * FROM office_stickies'),{code:'42501'});
    await assert.rejects(db.query("SELECT office_stickies_page('[]','{}')"),{code:'42501'});
    const first = await sync();
    assert.deepEqual((await page()).map(s=>s.id),[old,placed]);
    assert.equal(first.doodles.changed.alice.data,data);
    assert.deepEqual((await sync(first.stickies.now)).stickies.changed,{});
    await assert.rejects(call('sticky_move',3,old,.2,.3,1),{code:'22023'});
    await assert.rejects(call('sticky_remove',3,old),{code:'22023'});
    await call('sticky_move',2,old,.5,.3,1.5);
    assert.equal((await sync(first.stickies.now)).stickies.changed.alice[0].size,1.5);
    await call('sticky_add',2,'bob',randomUUID(),'다른 책상','green');
    const third = randomUUID();
    await call('sticky_add_at',2,'alice',third,' 세 번째\n쪽지 ','green',.4,.4,1);
    await call('sticky_add_at',2,'alice',third,'세 번째 쪽지','green',.4,.4,1);
    assert.deepEqual((await page()).map(s=>s.text),['오래 둔 쪽지','자리 있는 쪽지','세 번째 쪽지']);
    await assert.rejects(call('sticky_add',2,'alice',randomUUID(),'세 번째 손님 글','blue'),{code:'22023'});
    for(let n=0;n<3;n++)await call('sticky_add',1,'alice',randomUUID(),'책상 주인 '+n,'yellow');
    assert.equal((await page()).length,6);
    await assert.rejects(call('sticky_add_at',1,'alice',randomUUID(),'일곱째','pink',.2,.3,1),{code:'22023'});

    // 직접 복구한 데이터가 여섯 장을 넘더라도 기존 쪽지를 지우거나 앱의 표시 한도를 넘지 않는다.
    const restored = randomUUID();
    await db.exec('RESET ROLE');
    await db.query(`INSERT INTO office_stickies(id,desk_user,body,color,created_by,created_at)
      VALUES ($1,'alice','복구한 쪽지','pink','alice',now()-interval '600 days')`,[restored]);
    await db.exec('SET ROLE anon');
    const crowded = await sync();
    assert.equal(crowded.stickies.changed.alice.length,6);
    assert.equal((await page()).some(s=>s.id===restored),false);
    await call('sticky_remove',1,placed);
    const after = await sync(crowded.stickies.now);
    assert.equal(after.stickies.changed.alice[0].id,restored);
    assert.equal(after.stickies.changed.alice.length,6);
    await assert.rejects(call('sticky_move',1,placed,.2,.3,1),{code:'PT409'});
    await call('viewer_set',0,'alice',false);
    assert.equal((await sync()).stickies.now.alice,undefined);
    await call('viewer_set',0,'alice',true);
    assert.equal((await page()).length,6);
  } finally { await db.close(); }
});
