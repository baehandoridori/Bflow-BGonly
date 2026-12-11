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
 * 옛 버전이 덮어쓰기 전의 한 벌(v1.156.0~). 이미 배포된 v1.154.0 · v1.155.0 은 모르는 칸(벽 재질 · 문짝 · 창 모양 · 블라인드 · 모니터 수 ·
 * 자리 이름표)을 버리고 읽고, 그 앱에서 꾸미기를 한 번만 저장해도 그 칸들이 빠진 채로 본 파일을 통째로 다시 쓴다. 그 버전들은 고칠 수 없어 여기서 남긴다.
 *  - 저장할 때마다 방금 쓴 글을 본 파일 옆의 사본(<본 파일>.last-v1156)에도 둔다. 옛 버전은 이 사본을 모른다.
 *  - 저장하기 직전에 본 파일이 그 사본과 글자가 다르면(이 규칙을 모르는 무언가가 그 사이에 본 파일을 고쳐 썼거나 치웠다) 사본을
 *    <본 파일>.kept-<시각>-<번호> 로 옮겨 둔다. 가장 새 것 다섯 개만 남긴다. 되살리기는 손으로: 앱을 끄고 그 파일을 본 파일 이름으로 바꾼다.
 * 사본 쪽은 전부 '되면 하고 안 되면 넘어간다': 제 파일 함수(keep)로 한 번씩만 해 보고(잠김을 기다리지 않는다) 실패는 본 저장에 닿지 않는다.
 * 읽기만 해서는 아무것도 만들지 않는다. 이름은 계정의 파일 이름 뒤에 붙으므로 다른 계정 · 다른 파일(.tmp · .broken-…)과 겹치지 않는다.
 * 저장 형식에 없어도 되는 새 칸을 더하는 버전은 사본 이름의 끝(v1156)을 제 버전으로 바꾼다 — 그래야 이 버전이 그 칸을 버리고 쓴 것을 알아챈다.
 */
export type OfficeKeepFiles = Pick<typeof import('node:fs/promises'), 'readFile' | 'writeFile' | 'rename' | 'readdir' | 'unlink'>;
export const OFFICE_KEEP = { last: '.last-v1156', aside: '.kept-', max: 5 } as const;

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
  /** 사본 쪽에서 읽은 글. 없거나 읽지 못하면 null. */
  async function keptText(file: string): Promise<string | null> {
    try { return await keep.readFile(file, 'utf8'); } catch { return null; }
  }
  /** 저장 직전: 본 파일이 이 버전이 마지막으로 쓴 사본과 다르면 그 사본을 시각을 붙인 이름으로 옮겨 두고, 다섯 개를 넘는 옛것을 지운다. 던지지 않는다. */
  async function setAsideIfChanged(file: string): Promise<void> {
    try {
      const last = `${file}${OFFICE_KEEP.last}`, copy = await keptText(last);
      if (copy === null || copy === await keptText(file)) return;
      await keep.rename(last, `${file}${OFFICE_KEEP.aside}${now()}-${++kept}`);
      const head = `${path.basename(file)}${OFFICE_KEEP.aside}`, mine: Array<{ name: string; at: number; serial: number }> = [];
      for (const name of await keep.readdir(folder)) {
        const stamp = name.startsWith(head) ? /^(\d+)-(\d+)$/.exec(name.slice(head.length)) : null;
        if (stamp) mine.push({ name, at: Number(stamp[1]), serial: Number(stamp[2]) });
      }
      mine.sort((a, b) => b.at - a.at || b.serial - a.serial);
      for (const old of mine.slice(OFFICE_KEEP.max)) { try { await keep.unlink(path.join(folder, old.name)); } catch { /* 다음에 다시 지운다 */ } }
    } catch { /* 사본은 되면 하고 안 되면 넘어간다 */ }
  }
  /** 저장 직후: 방금 본 파일에 쓴 글을 사본에도 둔다(임시 이름으로 쓴 뒤 바꾼다 — 쓰다 만 사본이 남지 않게). 던지지 않는다. */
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
      await setAsideIfChanged(file);
      // 아는 칸만 옮겨 담은 값을 쓴다. 화면이 보낸 모르는 칸은 파일에 들어가지 않는다.
      await write(file, saved);
      await keepLast(file, JSON.stringify(saved));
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
