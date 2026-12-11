import fs from 'node:fs/promises';
import path from 'node:path';
import { officeArtFileName, officeSavedArtProblem, parseOfficeSavedArt } from '../src/shared/officeArt';
import type { OfficeSavedArt } from '../src/shared/officeArt';
import { officeLayoutFileName, officeSavedLayoutProblem, parseOfficeSavedLayout } from '../src/shared/officeLayout';
import type { OfficeSavedLayout } from '../src/shared/officeLayout';

// 사무실 배치(1단계): 계정마다 앱 폴더의 JSON 파일 하나(office-layout.<계정>.json). 읽고 쓰는 일은 여기서만, 한 번에 하나씩 한다.
// 화면은 계정을 말하지 않는다 — 채널이 메인의 세션에서 계정을 정한다. 이 PC 밖으로 나가지 않는다(서버에는 2단계 시작 전에 올린다).
// 내 캐릭터 그림과 직접 그린 그림도 같은 방식으로, 파일만 따로(office-art.<계정>.json) 둔다 — 그림은 크고, 가구를 옮길 때마다 다시 쓸 까닭이 없다.

export type OfficeLayoutFiles = Pick<typeof import('node:fs/promises'), 'readFile' | 'open' | 'rename' | 'mkdir'>;
type OfficeFileStore<T> = {
  /** 저장해 둔 것. 없으면 null — 화면이 코드에 든 처음 것으로 시작한다. */
  get(userId: string): Promise<T | null>;
  put(userId: string, value: unknown): Promise<void>;
  /** 아직 끝나지 않은 쓰기를 기다린다(기본 최대 2초). 던지지 않는다. */
  flush(maxMs?: number): Promise<void>;
};
export type OfficeLayoutStore = OfficeFileStore<OfficeSavedLayout>;
export type OfficeArtFileStore = OfficeFileStore<OfficeSavedArt>;

/** 파일 한 가지의 규칙: 계정의 파일 이름, 모르는 값을 읽는 법(틀리면 null), 저장해도 되는지(안 되면 까닭). */
type OfficeFileRules<T> = { fileName(userId: string): string; parse(value: unknown): T | null; problem(value: unknown): string | null };

/**
 * 덮어쓰기 전의 한 벌(v1.156.0~). 본 파일은 늘 통째로 다시 쓰이는데 버전마다 아는 칸이 다르다: 어느 버전이든 모르는 칸은 버리고 읽어,
 * 그 앱에서 꾸미기를 한 번만 저장해도 그 칸들이 빠진 글이 본 파일을 덮는다(알림 없음). 이미 나간 버전은 고칠 수 없어 여기서 남긴다. 규칙은 둘이다.
 *  A. 옛 버전이 이 버전의 글을 덮어쓴 경우 — 저장할 때마다 방금 쓴 글을 본 파일 옆의 사본(<본 파일>.last)에도 둔다(옛 버전은 사본을 모른다).
 *     저장하기 직전에 본 파일이 그 사본과 글자가 다르면(사본을 모르는 무언가가 그 사이에 본 파일을 고쳐 썼다) 사본을
 *     <본 파일>.kept-<시각>-<번호> 로 옮겨 둔다. 본 파일을 읽지 못했으면 다르다고 보고 옮기고, 본 파일이 없으면 덮어쓸 것이 없으니 옮기지 않는다.
 *  B. 이 버전이 모르는 것이 든 글을 이 버전이 덮어쓰는 경우(더 새 버전이 저장한 파일) — 저장하기 직전에 본 파일의 글을 이 버전의 읽기 → 쓰기로
 *     다시 만들어 보고(본 파일을 쓸 때와 같은 JSON.stringify), 글자가 다르면 = 이 버전이 그대로 되만들 수 없는 것이 들어 있으면 그 글을
 *     <본 파일>.kept-<시각>-<번호> 로 한 벌 복사해 둔다(본 파일은 건드리지 않는다). 본 파일이 없거나 이 버전이 읽지 못하는 글이면 하지 않는다
 *     (.broken 규칙의 몫이다). 바로 앞에 남긴 것과 글자가 같으면 또 남기지 않는다.
 *     이 규칙은 '이 버전이 쓴 글은 이 버전이 읽고 다시 써도 글자가 같다'에 기댄다 — tests/officeLayoutStore.test.ts 의 OL-8h 가 쥐고 있다.
 * 옮겨 둔 것은 A · B 를 함께 세어 가장 새 것 다섯 개만 남긴다. 되살리기는 손으로: 앱을 끄고 그 파일을 본 파일 이름으로 바꾼다.
 * **사본은 잃을 것이 없을 때만 새 글로 바꾼다**: 옮겨 두려다 실패했거나 · 사본을 읽지 못했거나 · 본 파일이 없거나 · 규칙 B 의 복사가 실패했는데
 * 그 글이 사본에 있으면, 이번 저장에서는 사본을 그대로 둔다(온전한 한 벌이 사본에 남아 다음 저장이 다시 옮겨 본다).
 * 사본 쪽은 전부 '되면 하고 안 되면 넘어간다': 제 파일 함수(keep)로 한 번씩만 해 보고(잠김을 기다리지 않는다) 실패는 본 저장에 닿지 않는다.
 * 읽기만 해서는 아무것도 만들지 않는다. 이름은 계정의 파일 이름 뒤에 붙으므로 다른 계정 · 다른 파일(.tmp · .broken-…)과 겹치지 않는다.
 * 사본 이름은 버전과 무관하다 — 저장 형식에 새 칸을 더하는 버전이 따로 할 일은 없다(더 새 버전의 글은 규칙 B 가 남긴다).
 */
export type OfficeKeepFiles = Pick<typeof import('node:fs/promises'), 'readFile' | 'writeFile' | 'rename' | 'readdir' | 'unlink'>;
export const OFFICE_KEEP = { last: '.last', aside: '.kept-', max: 5 } as const;

export function createOfficeLayoutStore(folder: string, files: OfficeLayoutFiles = fs, now: () => number = Date.now, keep: OfficeKeepFiles = fs): OfficeLayoutStore {
  return createOfficeFileStore(folder, { fileName: officeLayoutFileName, parse: parseOfficeSavedLayout, problem: officeSavedLayoutProblem }, files, now, keep);
}

/** 내 캐릭터 그림과 직접 그린 그림(office-art.<계정>.json). 읽고 쓰는 방식은 배치와 같다. */
export function createOfficeArtFileStore(folder: string, files: OfficeLayoutFiles = fs, now: () => number = Date.now, keep: OfficeKeepFiles = fs): OfficeArtFileStore {
  return createOfficeFileStore(folder, { fileName: officeArtFileName, parse: parseOfficeSavedArt, problem: officeSavedArtProblem }, files, now, keep);
}

function createOfficeFileStore<T>(folder: string, rules: OfficeFileRules<T>, files: OfficeLayoutFiles, now: () => number, keep: OfficeKeepFiles): OfficeFileStore<T> {
  let tail: Promise<unknown> = Promise.resolve(), aside = 0, kept = 0;
  /** 모든 계정의 읽기와 쓰기를 한 줄로 세운다. 하나가 실패해도 다음 것은 이어진다. */
  function run<T>(work: () => Promise<T>): Promise<T> {
    const result = tail.then(work, work);
    tail = result.catch(() => undefined);
    return result;
  }
  function fileOf(userId: string): string {
    return path.join(folder, rules.fileName(userId));
  }
  /**
   * 파일이 없으면 null. 깨졌거나 모양이 틀린 파일(다른 버전 포함)은 버리되, 지우지 않고 제 이름을 붙여 옆으로 옮겨 둔 뒤 null.
   * 읽을 수 없는 파일(잠김이 풀리지 않음, 폴더가 그 자리에 있음)은 던진다 — 없는 것으로 읽어 새 파일로 덮어쓰지 않게.
   */
  async function read(file: string): Promise<T | null> {
    let text: string;
    try {
      text = await waitOutLock(() => files.readFile(file, 'utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return null;
      throw error;
    }
    let stored: unknown = null, saved: T | null = null;
    try {
      stored = JSON.parse(text);
      saved = rules.parse(stored);
    } catch { /* 깨진 글 */ }
    if (saved) return saved;
    await waitOutLock(() => files.rename(file, `${file}.broken-${now()}-${++aside}`));
    return null;
  }
  /** 통째로: 임시 이름으로 디스크까지 내린 뒤에야 제 이름으로 바꾼다(전원이 나가도 반쯤 쓴 파일이 남지 않는다). */
  async function write(file: string, saved: T): Promise<void> {
    await files.mkdir(folder, { recursive: true });
    const temp = `${file}.tmp`, text = JSON.stringify(saved);
    await waitOutLock(async () => { const handle = await files.open(temp, 'w'); try { await handle.writeFile(text, 'utf8'); await handle.sync(); } finally { await handle.close(); } });
    await waitOutLock(() => files.rename(temp, file));
  }
  /** 사본 쪽에서 읽은 글. 파일이 없으면 null, 있는데 읽지 못했으면 undefined(무엇이 들었는지 모른다). */
  async function keptText(file: string): Promise<string | null | undefined> {
    try { return await keep.readFile(file, 'utf8'); }
    catch (error) { return (error as NodeJS.ErrnoException)?.code === 'ENOENT' ? null : undefined; }
  }
  /** 이 버전이 읽고 다시 쓴 글(본 파일을 쓸 때와 같은 직렬화). 이 버전이 읽지 못하는 글이면 null. */
  function rewritten(text: string): string | null {
    try { const saved = rules.parse(JSON.parse(text)); return saved ? JSON.stringify(saved) : null; } catch { return null; }
  }
  /** 이 파일의 옮겨 둔 것들(<본 파일>.kept-<시각>-<번호>), 새것부터. 그 모양이 아닌 이름(손으로 만든 것)은 세지 않는다. */
  async function asides(file: string): Promise<string[]> {
    const head = `${path.basename(file)}${OFFICE_KEEP.aside}`, mine: Array<{ name: string; at: number; serial: number }> = [];
    for (const name of await keep.readdir(folder)) {
      const stamp = name.startsWith(head) ? /^(\d+)-(\d+)$/.exec(name.slice(head.length)) : null;
      if (stamp) mine.push({ name, at: Number(stamp[1]), serial: Number(stamp[2]) });
    }
    return mine.sort((a, b) => b.at - a.at || b.serial - a.serial).map((entry) => path.join(folder, entry.name));
  }
  /**
   * 저장 직전(규칙 A · B): 덮어쓰이면 사라질 글을 시각을 붙인 이름으로 남기고, 다섯 개를 넘는 옛것을 지운다. 던지지 않는다.
   * 돌려주는 값은 '저장 뒤에 사본을 새 글로 바꿔도 되는지'다 — 사본에만 남은 글이 있으면 false(사본을 그대로 둔다).
   */
  async function keepBeforeWrite(file: string): Promise<boolean> {
    const last = `${file}${OFFICE_KEEP.last}`, asideName = () => `${file}${OFFICE_KEEP.aside}${now()}-${++kept}`;
    let free = false, held = false, moved = '', added = false, text: string | null | undefined;
    // A: 사본이 없으면 잃을 것이 없다. 본 파일과 같으면 그대로 둔다. 다르면(본 파일을 읽지 못한 것도) 사본을 옮겨 둔다.
    //    사본을 읽지 못했거나 · 본 파일이 없거나 · 옮기지 못했으면 free 는 false 로 남는다.
    try {
      const copy = await keptText(last);
      text = await keptText(file);
      held = typeof copy === 'string' && copy === text;
      if (copy === null || held) free = true;
      else if (copy !== undefined && text !== null) {
        const to = asideName();
        await keep.rename(last, to);
        free = added = true;
        moved = to;
      }
    } catch { /* 옮기지 못했다: 사본이 그대로 남아 다음 저장이 다시 옮겨 본다 */ }
    // B: 본 파일에 이 버전이 그대로 되만들 수 없는 것이 들어 있으면 그 글을 한 벌 복사해 둔다.
    const mine = typeof text === 'string' ? rewritten(text) : null;
    if (typeof text === 'string' && mine !== null && mine !== text) {
      const temp = `${file}${OFFICE_KEEP.aside}new.tmp`;
      try {
        // 바로 앞에 남긴 것과 견준다(규칙 A 가 방금 옮긴 사본은 본 파일과 글자가 다른 것이라 건너뛴다). 견줄 수 없으면 남긴다.
        let newest: string | null | undefined;
        try { const before = (await asides(file)).filter((name) => name !== moved); newest = before.length ? await keptText(before[0]) : null; } catch { /* 목록을 읽지 못했다 */ }
        if (newest !== text) {
          await keep.writeFile(temp, text, 'utf8');
          await keep.rename(temp, asideName());
          added = true;
        }
      } catch {
        // 복사하지 못했다. 그 글이 사본에 있으면 사본을 그대로 둔다(다음 저장에서 규칙 A 가 옮긴다).
        if (held) free = false;
        try { await keep.unlink(temp); } catch { /* 없거나 못 지웠다 — 다음 복사가 덮어쓴다 */ }
      }
    }
    // 솎아 내기의 실패는 따로 삼킨다 — 남기기는 이미 끝났다.
    if (added) {
      try { for (const old of (await asides(file)).slice(OFFICE_KEEP.max)) { try { await keep.unlink(old); } catch { /* 다음에 다시 지운다 */ } } } catch { /* 다음에 다시 솎는다 */ }
    }
    return free;
  }
  /** 저장 직후(사본을 바꿔도 될 때만): 방금 본 파일에 쓴 글을 사본에도 둔다(임시 이름으로 쓴 뒤 바꾼다 — 쓰다 만 사본이 남지 않게). 던지지 않는다. */
  async function keepLast(file: string, text: string): Promise<void> {
    try {
      const last = `${file}${OFFICE_KEEP.last}`;
      await keep.writeFile(`${last}.tmp`, text, 'utf8');
      await keep.rename(`${last}.tmp`, last);
    } catch { /* 다음 저장이 다시 쓴다 */ }
  }
  return {
    get: (userId) => run(() => read(fileOf(userId))),
    put: (userId, value) => run(async () => {
      const problem = rules.problem(value);
      if (problem) throw new Error(problem);
      const file = fileOf(userId), saved = rules.parse(value) as T;
      const copyIsFree = await keepBeforeWrite(file);
      // 아는 칸만 옮겨 담은 값을 쓴다. 화면이 보낸 모르는 칸은 파일에 들어가지 않는다.
      await write(file, saved);
      if (copyIsFree) await keepLast(file, JSON.stringify(saved));
    }),
    flush: async (maxMs = 2000) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([tail, new Promise((done) => { timer = setTimeout(done, maxMs); })]);
      clearTimeout(timer);
    },
  };
}

/** 백신이 잠깐 쥔 파일은 기다린다: 80ms 간격으로 세 번. 그 밖의 오류나 풀리지 않는 잠김은 던진다. */
async function waitOutLock<T>(work: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try { return await work(); }
    catch (error) { if (tries >= 3 || !['EBUSY', 'EPERM', 'EACCES'].includes((error as NodeJS.ErrnoException)?.code ?? '')) throw error; }
    await new Promise((done) => setTimeout(done, 80));
  }
}

export type OfficeLayoutIpcDependencies = {
  ipc: { handle(channel: string, handler: (_event: unknown, ...args: unknown[]) => Promise<unknown>): void };
  getSessionOriginOrThrow(): { userId: string; epoch: number };
  store: OfficeLayoutStore;
};

export type OfficeArtIpcDependencies = Omit<OfficeLayoutIpcDependencies, 'store'> & { store: OfficeArtFileStore };

export function registerOfficeLayoutIpc(deps: OfficeLayoutIpcDependencies): void {
  registerOfficeFileIpc('office-layout', '사무실 배치', deps);
}

/** 내 캐릭터 그림과 직접 그린 그림의 두 채널(office-art:get · office-art:put). 규칙은 배치의 채널과 같다. */
export function registerOfficeArtIpc(deps: OfficeArtIpcDependencies): void {
  registerOfficeFileIpc('office-art', '사무실 그림', deps);
}

function registerOfficeFileIpc(name: string, label: string, deps: Omit<OfficeLayoutIpcDependencies, 'store'> & { store: OfficeFileStore<unknown> }): void {
  function originFor(requestEpoch: unknown) {
    const origin = { ...deps.getSessionOriginOrThrow() };
    if (!Number.isSafeInteger(requestEpoch) || requestEpoch !== origin.epoch) throw new Error('로그인 세션이 변경되었습니다. 화면을 다시 열어 주세요.');
    return origin;
  }
  deps.ipc.handle(`${name}:get`, async (_event, requestEpoch) => {
    const origin = originFor(requestEpoch);
    const saved = await deps.store.get(origin.userId);
    const now = deps.getSessionOriginOrThrow();
    if (now.userId !== origin.userId || now.epoch !== origin.epoch) throw new Error(`로그인 세션이 변경되어 ${label} 응답을 폐기했습니다.`);
    return saved;
  });
  // 기다리기 전에 저장소를 먼저 부른다: 잇달아 보낸 저장이 보낸 순서대로 쓰인다(마지막에 보낸 것이 남는다).
  deps.ipc.handle(`${name}:put`, async (_event, value, requestEpoch) => { const origin = originFor(requestEpoch); await deps.store.put(origin.userId, value); });
}
