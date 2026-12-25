/**
 * 그림이 끝나면 저절로 저장할 폴더. 계정마다 하나를 이 PC 에 적어 둔다 (<보관함 뿌리>/save-folders.json).
 * 화면에는 폴더 이름만 간다. 어디에 있는 폴더인지는 메인만 안다. electron 을 import 하지 않는다.
 */
import { open, readFile, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { writeFileAtomic } from './atomicFile';

const LOST = '저장할 폴더를 찾지 못했어요. 폴더를 다시 골라 주세요.';

export function createBaeSaveFolders(d: { file: string; pick: () => Promise<string | null> }) {
  async function read(): Promise<Record<string, string>> {
    try {
      const v = JSON.parse(await readFile(d.file, 'utf8')) as { folders?: unknown };
      return v.folders && typeof v.folders === 'object' ? (v.folders as Record<string, string>) : {};
    } catch { return {}; }   // 처음이거나 깨졌으면 다시 고르면 된다
  }
  const dirOf = async (owner: string) => { const v = (await read())[owner]; return typeof v === 'string' && v ? v : null; };
  const nameOf = (dir: string) => basename(dir) || dir;

  return {
    async get(owner: string): Promise<string | null> { const dir = await dirOf(owner); return dir && nameOf(dir); },
    /** 폴더를 고른다. 그만두면 null 이고 앞서 고른 폴더가 남는다. */
    async pick(owner: string): Promise<string | null> {
      const dir = await d.pick();
      if (!dir) return null;
      await writeFileAtomic(d.file, JSON.stringify({ v: 1, folders: { ...(await read()), [owner]: dir } }));
      return nameOf(dir);
    },
    /** 고른 폴더에 쓴다. 같은 이름이 있으면 번호를 붙이고, 있던 파일은 건드리지 않는다. 적은 파일 이름을 돌려준다. */
    async save(owner: string, name: string, bytes: Uint8Array): Promise<string> {
      const dir = await dirOf(owner);
      if (!dir) throw new Error(LOST);
      const stem = name.replace(/\.png$/i, '');
      for (let n = 1; ; n++) {
        const file = n === 1 ? `${stem}.png` : `${stem} (${n}).png`;
        try {
          const fh = await open(join(dir, file), 'wx');
          try { await fh.writeFile(bytes); } catch (error) {
            await fh.close(); await rm(join(dir, file), { force: true }).catch(() => undefined);   // 방금 만든 반쪽 파일만 치운다
            throw error;
          }
          await fh.close();
          return file;
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (code === 'EEXIST' && n < 1000) continue;
          throw new Error(code === 'ENOENT' || code === 'ENOTDIR' ? LOST : `고른 폴더에 저장하지 못했어요. (${code ?? '알 수 없음'})`);
        }
      }
    },
  };
}
export type BaeSaveFolders = ReturnType<typeof createBaeSaveFolders>;
