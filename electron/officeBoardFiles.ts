import fs from 'node:fs/promises';
import path from 'node:path';
import {
  OFFICE_SNAPSHOT_FOLDER, OFFICE_SNAPSHOT_LIST_LIMIT, OFFICE_SNAPSHOT_MAX_BYTES, isOfficeBoardNumber, officeSnapshotFileName, officeSnapshotOrder,
  officeSnapshotProblem, officeWhiteboardDataProblem, officeWhiteboardFileName, parseOfficeSnapshotName,
} from '../src/shared/officeBoards';
import type { OfficeSnapshotInfo } from '../src/shared/officeBoards';

// 사무실 벽의 화이트보드 파일. 기존 공유 화이트보드 파일(whiteboard-public.json)이 있는 바로 그 폴더를 쓴다:
//  - 보드 번호마다 파일 하나(1번 = whiteboard-public.json 그대로, 2번부터 whiteboard-public-<번호>.json).
//  - '저장'을 누른 순간의 PNG 는 그 폴더 안 whiteboard-snapshots 에 쌓는다(지우는 기능은 없다).
// 폴더는 부를 때마다 다시 묻는다 — 공유 드라이브가 늦게 붙어도 그때부터 그쪽을 쓴다(기존 화이트보드와 같다).
// 2번부터의 보드는 공유 폴더의 파일이 유일한 원본이다. 공유 드라이브가 안 붙어 폴더가 이 PC 의 임시 자리로 바뀐 동안에는
// 읽지도 쓰지도 않는다 — 거기서 '파일 없음'으로 읽은 빈 판을, 드라이브가 다시 붙은 뒤 공유 파일 위에 저장하게 되기 때문이다.
// 1번 보드는 기존 화이트보드와 같은 파일이라 지금까지처럼 둔다.
// 이름은 src/shared/officeBoards.ts 의 규칙으로만 만든다. 화면이 보낸 글자를 경로에 그대로 넣지 않는다.

export type OfficeBoardFs = Pick<typeof import('node:fs/promises'), 'readFile' | 'writeFile' | 'rename' | 'mkdir' | 'readdir' | 'unlink'>;

export type OfficeBoardFiles = {
  /** 그 번호의 보드에 저장해 둔 것. 파일이 없으면 null. 읽을 수 없거나 깨진 파일이면 던진다(빈 보드로 덮어쓰지 않게). */
  read(board: unknown): Promise<unknown | null>;
  write(board: unknown, data: unknown): Promise<void>;
  /** PNG 한 장을 보관함에 넣는다. 이미 있는 이름은 덮어쓰지 않는다. */
  saveSnapshot(board: unknown, png: unknown): Promise<OfficeSnapshotInfo>;
  /** 보관함: 최근 것부터. 폴더가 없으면 빈 목록. */
  listSnapshots(): Promise<OfficeSnapshotInfo[]>;
  readSnapshot(name: unknown): Promise<Uint8Array>;
};

const BOARD_REFUSAL = '보드 번호가 올바르지 않아요.';
const SNAPSHOT_REFUSAL = '보관함에 없는 그림이에요.';
const UNSHARED_REFUSAL = '공유 폴더에 닿지 않아요. 구글 드라이브가 켜졌는지 확인한 뒤 보드를 다시 열어 주세요.';

/**
 * isSharedFolder: getFolder 가 돌려준 폴더가 팀이 같이 쓰는 공유 폴더인지(공유 드라이브가 안 붙어 고른 이 PC 의 임시 자리면 거짓).
 * 기본값은 늘 참이다 — 폴더가 하나뿐인 실행(테스트)에서는 가릴 것이 없다.
 */
export function createOfficeBoardFiles(
  getFolder: () => string, files: OfficeBoardFs = fs, now: () => Date = () => new Date(), isSharedFolder: (folder: string) => boolean = () => true,
): OfficeBoardFiles {
  let tail: Promise<unknown> = Promise.resolve();
  let serial = 0;
  /**
   * 쓰기는 한 줄로 세운다(같은 파일을 두 번 잇달아 저장해도 뒤의 것이 남는다). 하나가 실패해도 다음 것은 이어진다.
   * 보드를 읽는 것도 이 줄에 선다 — 닫으면서 저장한 것이 끝나기 전에 다시 열면, 줄 밖에서 읽은 옛 그림을 '지금 모습'으로 알고
   * 다음 획을 그 위에 저장해 방금 저장한 그림을 덮는다(느린 공유 드라이브에서).
   */
  function inLine<T>(work: () => Promise<T>): Promise<T> {
    const result = tail.then(work, work);
    tail = result.catch(() => undefined);
    return result;
  }
  /** 이 보드가 지금 쓸 폴더. 2번부터의 보드는 공유 폴더일 때만 내준다(폴더는 한 번만 물어, 확인한 그 폴더를 쓴다). */
  const folderFor = (board: number) => {
    const folder = getFolder();
    if (board > 1 && !isSharedFolder(folder)) throw new Error(UNSHARED_REFUSAL);
    return folder;
  };
  const boardFile = (board: unknown) => {
    if (!isOfficeBoardNumber(board)) throw new Error(BOARD_REFUSAL);
    return path.join(folderFor(board), officeWhiteboardFileName(board));
  };
  const snapshotFolder = () => path.join(getFolder(), OFFICE_SNAPSHOT_FOLDER);
  return {
    read: (board) => inLine(async () => {
      const file = boardFile(board);
      let text: string;
      try {
        text = await files.readFile(file, 'utf8');
      } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return null;
        throw error;
      }
      return JSON.parse(text) as unknown;
    }),
    write: (board, data) => inLine(async () => {
      const file = boardFile(board), problem = officeWhiteboardDataProblem(data);
      if (problem) throw new Error(problem);
      await files.mkdir(path.dirname(file), { recursive: true });
      // 기존 화이트보드와 같은 방식: 임시 이름으로 쓴 뒤 제 이름으로 바꾼다(반쯤 쓴 파일이 남지 않는다).
      // 임시 이름은 쓸 때마다 다르게 짓는다 — 1번 보드는 기존 화이트보드의 저장(whiteboard-public.json.tmp)과 같은 파일을 쓰고,
      // 다른 PC 도 같은 공유 폴더에 쓴다. 이름이 같으면 서로의 임시 파일을 덮거나 옮겨 버려 깨진 파일이 남을 수 있다.
      serial += 1;
      const temp = `${file}.office-${process.pid}-${now().getTime().toString(36)}-${serial}.tmp`;
      try {
        // 들여쓰기 없이 쓴다 — 획이 많은 보드는 들여쓰기만으로 파일이 두 배가 넘고, 그만큼 공유 드라이브가 올리고 내린다.
        // 읽기는 JSON.parse 라 들여 쓴 예전 파일도 그대로 읽힌다.
        await files.writeFile(temp, JSON.stringify(data), { encoding: 'utf8', flag: 'wx' });
        await files.rename(temp, file);
      } catch (error) {
        // 쓰다 만 임시 파일은 치운다(없으면 그만).
        await files.unlink(temp).catch(() => undefined);
        throw error;
      }
    }),
    saveSnapshot: (board, png) => inLine(async () => {
      if (!isOfficeBoardNumber(board)) throw new Error(BOARD_REFUSAL);
      const problem = officeSnapshotProblem(png);
      if (problem) throw new Error(problem);
      // 2번부터의 보드는 보관함도 공유 폴더일 때만 받는다: 덮어쓰지는 않지만(wx), 이 PC 의 임시 자리에 남긴 그림은
      // '남겼어요'라고 나온 뒤 드라이브가 다시 붙으면 목록에서 사라지고 팀에게도 보이지 않는다.
      const folder = path.join(folderFor(board), OFFICE_SNAPSHOT_FOLDER), when = now();
      await files.mkdir(folder, { recursive: true });
      for (let serial = 1; serial <= 99; serial++) {
        const name = officeSnapshotFileName(board, when, serial);
        try {
          // wx: 이미 있으면 실패한다 — 같은 초에 두 PC 가 저장해도 서로 덮어쓰지 않는다.
          await files.writeFile(path.join(folder, name), png as Uint8Array, { flag: 'wx' });
        } catch (error) {
          if ((error as NodeJS.ErrnoException)?.code === 'EEXIST') continue;
          throw error;
        }
        const info = parseOfficeSnapshotName(name);
        if (!info) throw new Error(SNAPSHOT_REFUSAL);
        return info;
      }
      throw new Error('같은 시각에 저장한 그림이 너무 많아요. 잠시 뒤에 다시 눌러 주세요.');
    }),
    listSnapshots: async () => {
      let names: string[];
      try {
        names = await files.readdir(snapshotFolder());
      } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return [];
        throw error;
      }
      const found: OfficeSnapshotInfo[] = [];
      for (const name of names) { const info = parseOfficeSnapshotName(name); if (info) found.push(info); }
      return found.sort(officeSnapshotOrder).slice(0, OFFICE_SNAPSHOT_LIST_LIMIT);
    },
    readSnapshot: async (name) => {
      // 규칙에 맞는 이름만 받는다 — 폴더 밖을 가리키는 글자가 들어올 수 없다.
      const info = parseOfficeSnapshotName(name);
      if (!info) throw new Error(SNAPSHOT_REFUSAL);
      const bytes = await files.readFile(path.join(snapshotFolder(), info.name));
      if (bytes.length > OFFICE_SNAPSHOT_MAX_BYTES) throw new Error('그림이 너무 커서 열 수 없어요.');
      return new Uint8Array(bytes);
    },
  };
}

export type OfficeBoardIpcDependencies = {
  ipc: { handle(channel: string, handler: (_event: unknown, ...args: unknown[]) => Promise<unknown>): void };
  getSessionOriginOrThrow(): { userId: string; epoch: number };
  files: OfficeBoardFiles;
};

/**
 * 다섯 채널: office-board:read · office-board:write · office-board:snapshot-save · office-board:snapshot-list · office-board:snapshot-read.
 * 모두 로그인한 세션에서만 받고, 화면이 아는 세션 번호가 지금과 다르면 받지 않는다(계정이 바뀐 뒤 늦게 온 요청).
 */
export function registerOfficeBoardIpc(deps: OfficeBoardIpcDependencies): void {
  function check(requestEpoch: unknown): void {
    const origin = deps.getSessionOriginOrThrow();
    if (!Number.isSafeInteger(requestEpoch) || requestEpoch !== origin.epoch) throw new Error('로그인 세션이 변경되었습니다. 화면을 다시 열어 주세요.');
  }
  deps.ipc.handle('office-board:read', async (_event, board, requestEpoch) => { check(requestEpoch); return deps.files.read(board); });
  deps.ipc.handle('office-board:write', async (_event, board, data, requestEpoch) => { check(requestEpoch); await deps.files.write(board, data); });
  deps.ipc.handle('office-board:snapshot-save', async (_event, board, png, requestEpoch) => { check(requestEpoch); return deps.files.saveSnapshot(board, png); });
  deps.ipc.handle('office-board:snapshot-list', async (_event, requestEpoch) => { check(requestEpoch); return deps.files.listSnapshots(); });
  deps.ipc.handle('office-board:snapshot-read', async (_event, name, requestEpoch) => { check(requestEpoch); return deps.files.readSnapshot(name); });
}
