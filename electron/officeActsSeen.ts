import fs from 'node:fs/promises';
import path from 'node:path';
import { officeActsFileName } from '../src/shared/officeActs';
import type { OfficeActsFileSystem } from './officeActsFiles';
import { readOfficeActsPackedPage } from './officeActsPacked';
import type { OfficeActsPackedPage } from './officeActsPacked';

// 동료들의 액팅 가운데 지금 입은 것을 번호와 함께 이 PC 에 남긴다(v1.187.0): 사무실을 열 때마다 다시 받지 않게.
// 파일은 계정마다 하나(office-acts-seen.<계정>.json)이고 서버에서 온 줄인 글을 그대로 담는다. 잃어도 되는 사본이라 실패는 모두 삼킨다 — 다시 받을 뿐이다.
// 한 번에 하나씩, 온 차례대로 한다.

type People = Record<string, OfficeActsPackedPage>;
export interface OfficeActsSeenStore {
  /** 남긴 것 가운데 이 사람들(keep)의 것. 명단에서 빠진 사람의 것은 이때 치운다. */
  all(userId: string, keep: readonly string[]): Promise<People>;
  /** 받은 답을 더한다. 물었는데 답에 없는 사람은 이제 들어올 수 없는 사람이다 — 치운다. */
  learn(userId: string, asked: readonly string[], others: Readonly<People>): Promise<void>;
}
const fileName = (userId: string) => officeActsFileName(userId, 'x').replace('office-acts.', 'office-acts-seen.').replace(/\.x\.json$/, '.json');

export function createOfficeActsSeen(folder: string, files: Pick<OfficeActsFileSystem, 'readFile' | 'open' | 'rename' | 'mkdir'> = fs): OfficeActsSeenStore {
  let tail: Promise<unknown> = Promise.resolve(), known: { userId: string; people: People } | null = null;
  function run<T>(work: () => Promise<T>): Promise<T> {
    const result = tail.then(work, work);
    tail = result.catch(() => undefined);
    return result;
  }
  async function load(userId: string): Promise<People> {
    if (known?.userId === userId) return known.people;
    const people: People = {};
    try {
      const data = JSON.parse(await files.readFile(path.join(folder, fileName(userId)), 'utf8')) as { v?: unknown; people?: Record<string, unknown> };
      if (data?.v === 1 && typeof data.people === 'object' && data.people) {
        for (const [id, value] of Object.entries(data.people)) { const page = readOfficeActsPackedPage(value); if (page) people[id] = page; }
      }
    } catch { /* 처음이거나 깨졌다: 다시 받는다 */ }
    known = { userId, people };
    return people;
  }
  async function save(userId: string, people: People): Promise<void> {
    const file = path.join(folder, fileName(userId));
    try {
      await files.mkdir(folder, { recursive: true });
      const handle = await files.open(`${file}.tmp`, 'w');
      try { await handle.writeFile(JSON.stringify({ v: 1, people }), 'utf8'); } finally { await handle.close(); }
      await files.rename(`${file}.tmp`, file);
    } catch { /* 다음에 다시 받는다 */ }
  }
  return {
    all: (userId, keep) => run(async () => {
      const people = await load(userId), gone = Object.keys(people).filter((id) => !keep.includes(id));
      for (const id of gone) delete people[id];
      if (gone.length) await save(userId, people);
      return { ...people };
    }),
    learn: (userId, asked, others) => run(async () => {
      const people = await load(userId);
      let changed = false;
      for (const id of asked) if (!others[id] && people[id]) { delete people[id]; changed = true; }
      for (const [id, page] of Object.entries(others)) {
        const before = people[id], rows: OfficeActsPackedPage = { now: {}, changed: {} };
        // 본문을 받은 것과 전에 받아 둔 것만 적는다: 번호만 온 것(다음에 받을 것)을 가진 것으로 적지 않는다.
        for (const [piece, version] of Object.entries(page.now)) {
          const row = page.changed[piece] ?? (before?.now[piece] === version ? before.changed[piece] : undefined);
          if (row) { rows.now[piece] = version; rows.changed[piece] = row; }
        }
        if (Object.keys(page.changed).length || Object.keys(before?.now ?? {}).some((piece) => rows.now[piece] === undefined)) { people[id] = rows; changed = true; }
      }
      if (changed) await save(userId, people);
    }),
  };
}
