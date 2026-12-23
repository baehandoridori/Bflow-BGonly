import fs from 'node:fs/promises';
import path from 'node:path';
import { isOfficeActsPiece, officeActsFileHead, officeActsFileName, officeActsFileProblem } from '../src/shared/officeActs';
import type { OfficeActsPiece } from '../src/shared/officeActs';

// 사무실 '내 캐릭터' 액팅의 이 PC 보관(v1.186.0): 옷 한 벌이 파일 하나(office-acts.<계정>.<조각>.json), 그림 파일(office-art)과 같은 폴더.
// 글은 화면이 만든 그대로 적는다 — 모르는 칸을 지키는 일은 화면의 몫이다(src/features/office/domain/officeActsDoc.ts). 그래서 그림 파일의 .last 사본은 두지 않는다.
// 지우는 것만은 되돌릴 수 있게 <파일>.kept-<시각>-<번호> 로 옮겨 두고, 한 계정에 다섯 개까지만 남긴다(되살리기는 손으로: 앱을 끄고 본 이름으로 바꾼다).
// 계정은 메인의 세션이 정한다. 한 번에 하나씩, 온 차례대로 한다.

export type OfficeActsFileSystem = Pick<typeof import('node:fs/promises'), 'readFile' | 'readdir' | 'open' | 'rename' | 'mkdir' | 'unlink'>;
export interface OfficeActsFileStore {
  /** 이 계정의 조각들. 하나라도 읽지 못하면 던진다(빠진 것으로 알고 덮지 않게). */
  all(userId: string): Promise<Record<string, string>>;
  /** 조각 하나를 적는다. null 이면 지운다(한 벌은 남긴다). */
  put(userId: string, piece: OfficeActsPiece, text: string | null): Promise<void>;
  /** 아직 끝나지 않은 쓰기를 기다린다(기본 최대 2초). 던지지 않는다. */
  flush(maxMs?: number): Promise<void>;
}
const KEPT = '.kept-', KEPT_MAX = 5;

export function createOfficeActsFiles(folder: string, files: OfficeActsFileSystem = fs, now: () => number = Date.now): OfficeActsFileStore {
  let tail: Promise<unknown> = Promise.resolve(), serial = 0;
  function run<T>(work: () => Promise<T>): Promise<T> {
    const result = tail.then(work, work);
    tail = result.catch(() => undefined);
    return result;
  }
  const names = async (userId: string) => {
    const head = officeActsFileHead(userId);
    try { return (await files.readdir(folder)).filter((name) => name.startsWith(head)); } catch (error) { if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return []; throw error; }
  };
  return {
    all: (userId) => run(async () => {
      const head = officeActsFileHead(userId), texts: Record<string, string> = {};
      for (const name of await names(userId)) {
        const piece = name.endsWith('.json') ? name.slice(head.length, -5) : '';
        if (isOfficeActsPiece(piece)) texts[piece] = await waitOutLock(() => files.readFile(path.join(folder, name), 'utf8'));
      }
      return texts;
    }),
    put: (userId, piece, text) => run(async () => {
      const file = path.join(folder, officeActsFileName(userId, piece));
      if (text !== null) {
        await files.mkdir(folder, { recursive: true });
        await waitOutLock(async () => { const handle = await files.open(`${file}.tmp`, 'w'); try { await handle.writeFile(text, 'utf8'); await handle.sync(); } finally { await handle.close(); } });
        await waitOutLock(() => files.rename(`${file}.tmp`, file));
        return;
      }
      try { await waitOutLock(() => files.rename(file, `${file}${KEPT}${now()}-${++serial}`)); } catch (error) { if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return; throw error; }
      try {
        const kept = (await names(userId)).flatMap((name) => { const at = /\.json\.kept-(\d+)-(\d+)$/.exec(name); return at ? [{ name, at: Number(at[1]), n: Number(at[2]) }] : []; });
        for (const { name } of kept.sort((a, b) => b.at - a.at || b.n - a.n).slice(KEPT_MAX)) await files.unlink(path.join(folder, name));
      } catch { /* 다음에 다시 솎는다 */ }
    }),
    flush: async (maxMs = 2000) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([tail, new Promise((done) => { timer = setTimeout(done, maxMs); })]);
      clearTimeout(timer);
    },
  };
}

/** 백신이 잠깐 쥔 파일은 기다린다(officeLayoutStore.ts 와 같다): 80ms 간격으로 세 번. */
async function waitOutLock<T>(work: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try { return await work(); }
    catch (error) { if (tries >= 3 || !['EBUSY', 'EPERM', 'EACCES'].includes((error as NodeJS.ErrnoException)?.code ?? '')) throw error; }
    await new Promise((done) => setTimeout(done, 80));
  }
}

export interface OfficeActsFilesIpcDependencies {
  ipc: { handle(channel: string, handler: (_event: unknown, ...args: unknown[]) => Promise<unknown>): void };
  getSessionOriginOrThrow(): { userId: string; epoch: number };
  store: OfficeActsFileStore;
}
/** 채널 둘(office-acts:all · office-acts:put). as 는 화면이 말하는 '누구의 것'으로, 메인의 세션과 다르면 버리는 표다. */
export function registerOfficeActsFilesIpc({ ipc, getSessionOriginOrThrow, store }: OfficeActsFilesIpcDependencies): void {
  const mine = (as: unknown, epoch: unknown) => {
    const origin = getSessionOriginOrThrow();
    if (epoch !== origin.epoch || as !== origin.userId) throw new Error('로그인 세션이 변경되었습니다. 화면을 다시 열어 주세요.');
    return origin.userId;
  };
  ipc.handle('office-acts:all', async (_event, as, epoch) => {
    const userId = mine(as, epoch), texts = await store.all(userId);
    if (getSessionOriginOrThrow().userId !== userId) throw new Error('로그인 세션이 변경되어 동작 응답을 폐기했습니다.');
    return texts;
  });
  ipc.handle('office-acts:put', async (_event, piece, text, as, epoch) => {
    const userId = mine(as, epoch), problem = text === null && isOfficeActsPiece(piece) ? null : officeActsFileProblem(piece, text);
    if (problem) throw new Error(problem);
    await store.put(userId, piece as OfficeActsPiece, text as string | null);
  });
}
