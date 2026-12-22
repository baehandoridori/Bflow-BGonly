import test from 'node:test';
import assert from 'node:assert/strict';
import { readOfficeRecordBadge, setOfficeRecordBadge, subscribeOfficeRecordBadge } from '../src/features/office/domain/officeRecordBadge.ts';
import { addOfficeCount, officeRecordsReplace, officeRecordsText, readOfficeRecords } from '../src/features/office/domain/officeRecords.ts';
import { decideOfficeKit, mergeOfficeRecords, officeKitMark } from '../src/features/office/domain/officeKitMerge.ts';
import { officeKitLocal } from '../src/features/office/domain/officeKitLocal.ts';
import { challenges } from '../src/shared/officeChallenges.ts';
import { readOfficeKitPage, readOfficeKitSaved } from '../src/shared/officeKit.ts';
import { createOfficeTogetherPreview } from '../src/mocks/officeTogetherPreview.ts';
import { OfficeKitSync } from '../src/features/office/domain/officeKitSync.ts';

const gained = { title: challenges[0][3], look: 1 };
const selected = { key:'fart', look: 1, at: 20 };
const removed = { key:null, look: 0, at: 21 };
const text = (fart: number, badge?: unknown) => JSON.stringify({ v: 1, since: 1, counts: { fart }, games: {}, recent: [], applied: [], badge });

function memory() {
  const values = new Map<string, string>();
  return {
    full: false,
    get length() { return values.size; },
    key: (i: number) => [...values.keys()][i] ?? null,
    getItem: (name: string) => values.get(name) ?? null,
    setItem(name: string, value: string) { if (this.full) throw Error('full'); values.set(name, value); },
    removeItem: (name: string) => { values.delete(name); },
  };
}

function session(t: test.TestContext) {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const localStorage = memory();
  const host = Object.assign(new EventTarget(), { localStorage, navigator: {} });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: host });
  t.after(() => {
    if (before) Object.defineProperty(globalThis,'window',before);
    else Reflect.deleteProperty(globalThis,'window');
  });
  return host;
}

test('달성 직후 저장 전의 기록으로 칭호를 달고 같은 계정에서만 벗는다', t => {
  const host = session(t);
  let notified = 0;
  const off = subscribeOfficeRecordBadge(() => notified++);
  t.after(off);
  assert.equal(setOfficeRecordBadge('me', gained), false);
  addOfficeCount('me','fart',50);
  assert.equal(setOfficeRecordBadge('me',{title:'없는 과제',look:0}), false);
  for (const look of [-1, .5, 3, NaN]) assert.equal(setOfficeRecordBadge('me',{...gained,look}), false);
  assert.equal(setOfficeRecordBadge('me',gained), true);
  const worn = readOfficeRecordBadge('me');
  assert.deepEqual(worn,gained);
  assert.equal(readOfficeRecordBadge('me'),worn);
  assert.equal(readOfficeRecordBadge('other'),null);
  assert.equal(readOfficeRecords('me').counts.fart,50);
  const saved = officeRecordsText('me')!;
  assert.equal(JSON.parse(saved).badge.key,'fart');
  assert.equal(saved.includes(gained.title),false);
  host.localStorage.full = true;
  assert.equal(setOfficeRecordBadge('me',null),false);
  assert.equal(readOfficeRecordBadge('me'),worn);
  host.localStorage.full = false;
  assert.equal(setOfficeRecordBadge('me',null),true);
  assert.equal(readOfficeRecordBadge('me'),null);
  assert.equal(JSON.parse(officeRecordsText('me')!).badge.key,null);
  assert.equal(notified,2);
});

test('다른 PC의 칭호 변경과 해제, 다른 창의 변경을 즉시 반영하고 외부의 잠긴 칭호는 무시한다', async t => {
  const host = session(t);
  const local = officeKitLocal('me', { storage:host.localStorage,locks:null });
  let changes = 0;
  const off = subscribeOfficeRecordBadge(()=>changes++);
  t.after(off);
  assert.equal(readOfficeRecordBadge('me'),null);
  assert.equal(await local.records.replace(()=>text(50,selected)), true);
  assert.deepEqual(readOfficeRecordBadge('me'),gained);
  assert.equal(await local.records.replace(()=>text(50,removed)), true);
  assert.equal(readOfficeRecordBadge('me'),null);
  assert.equal(await officeRecordsReplace('me',()=>text(49,selected)),true);
  assert.equal(readOfficeRecordBadge('me'),null);
  assert.equal(await officeRecordsReplace('me',()=>text(54,{ ...selected, look:7 })),true);
  assert.equal(readOfficeRecordBadge('me'),null);
  assert.equal(readOfficeRecords('me').counts.fart,54);
  const key = host.localStorage.key(0)!;
  host.localStorage.setItem(key,text(55,selected));
  host.dispatchEvent(Object.assign(new Event('storage'),{key}));
  assert.deepEqual(readOfficeRecordBadge('me'),gained);
  assert.equal(changes,5);
});

test('테스트 서버에서 계정 기록으로 칭호를 주고받아도 직접 쓴 접두사는 보존한다', async t => {
  const host = session(t);
  const cloud = memory(), other = memory();
  const server = createOfficeTogetherPreview({
    users: () => [{ id:'me', name:'나' }], owner:'me', storage:()=>cloud, locks:null, openChannel:()=>null,
  });
  const connect = (storage: ReturnType<typeof memory>) => new OfficeKitSync('me', officeKitLocal('me',{storage,locks:null}), {
    async read(have) {
      const result = await server.kitRead('me','me',have);
      return result.ok ? {ok:true,value:readOfficeKitPage(result.value)!} : result;
    },
    async save(part,expected,body,at) {
      const result = await server.kitSave('me','me',part,expected,body,at);
      return result.ok ? {ok:true,value:readOfficeKitSaved(result.value)!} : result;
    },
  },storage);
  const first = connect(host.localStorage), second = connect(other);
  assert.equal((await server.titleSet('me','me','직접 쓴 접두사',3)).ok,true);
  await first.pull(['records']);
  addOfficeCount('me','fart',50);
  assert.equal(setOfficeRecordBadge('me',gained),true);
  await first.push(['records']);
  await second.pull(['records']);
  assert.equal(JSON.parse(officeRecordsText('me',other)!).badge.key,'fart');
  assert.equal(setOfficeRecordBadge('me',null),true);
  await first.push(['records']);
  await second.pull(['records']);
  assert.equal(JSON.parse(officeRecordsText('me',other)!).badge.key,null);
  const scene = await server.sync('me',{});
  assert.ok(scene.ok);
  assert.deepEqual((scene.value as {titles:unknown}).titles,{me:{text:'직접 쓴 접두사',tone:3}});
});

test('두 PC가 기록을 합쳐도 나중에 떼거나 바꾼 칭호가 남고, 옛 버전의 통계만으로 칭호가 사라지지 않는다', () => {
  const base = text(50,selected);
  for (const [a,b] of [[text(51,selected),text(52,removed)],[text(52,removed),text(51,selected)]]) {
    const merged = JSON.parse(mergeOfficeRecords(base,a,b)!);
    assert.equal(merged.counts.fart,53);
    assert.deepEqual(merged.badge,removed);
  }
  assert.deepEqual(JSON.parse(mergeOfficeRecords(base,text(53,removed),text(52,{ ...selected, at:22,look:2 }))!).badge,{...selected,at:22,look:2});
  assert.deepEqual(JSON.parse(mergeOfficeRecords(base,text(50,removed),text(52,{ ...selected, at:21 }))!).badge,removed);
  const verdict = decideOfficeKit({part:'records',local:base,localAt:null,base:{version:1,text:base,mark:officeKitMark(base)},
    serverVersion:2,server:{version:2,text:text(51),at:null}});
  assert.equal(verdict.do,'merge');
  assert.deepEqual(JSON.parse(verdict.text), JSON.parse(text(51,selected)));
});