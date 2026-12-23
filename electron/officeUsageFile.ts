/**
 * 이 PC 가 오늘 사무실 때문에 쓴 수(office-usage.<계정>.json). 계정마다 값 하나를 기억에 두고 실시간 통로와 요청 문이 그것을 함께 고치며,
 * 파일에는 1분에 한 번과 채널을 뗄 때만 적는다 — 앱을 껐다 켜도 하루 몫이 0으로 돌아가지 않게 하는 것이 전부다.
 * 잃어도 되는 파일이다: 없거나 깨졌으면 0부터 세고, 못 적었으면 다음에 다시 적는다. 던지지 않는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { officeUsageToday, type OfficeLiveUsage } from '../src/shared/officeLive';

const WRITE_AFTER_MS = 60_000;

/** 이름의 규칙은 배치 파일(officeLayoutFileName)과 같다. */
export function officeUsageFileName(userId: string): string {
  return `office-usage.${/^[a-z0-9_-]{1,64}$/.test(userId) ? userId : `=${Buffer.from(userId, 'utf8').toString('hex')}`}.json`;
}

/** 셀 수 있는 값(0 이상의 정수)인지. */
const isCount = (count: unknown): count is number => Number.isSafeInteger(count) && (count as number) >= 0;

/**
 * game(게임 소식의 하루 몫, v1.170.0)은 없어도 되는 칸이다: 옛 파일 · 옛 버전이 다시 쓴 파일에는 없고, 없거나 어긋나면 0 으로 읽는다(파일 전체를
 * 버리지 않는다 — 버리면 걷기 몫까지 0 으로 돌아간다). 옛 버전은 이 칸을 모르고 읽어 그대로 걷기 몫만 센다. 형식 번호(version)는 1 그대로다.
 * crazy('미친놈들 아케이드' 인터넷 방, v1.182.0)도 같다.
 */
function readUsage(text: string): OfficeLiveUsage {
  const { version, day, sent, received, billed, requests, game, crazy } = JSON.parse(text) as Record<string, unknown>;
  const counts = [sent, received, billed, requests];
  if (version !== 1 || typeof day !== 'string' || !counts.every(isCount)) throw new Error('모르는 모양');
  return { day, sent, received, billed, requests, game: isCount(game) ? game : 0, crazy: isCount(crazy) ? crazy : 0 } as OfficeLiveUsage;
}

export type OfficeUsageFiles = Pick<typeof import('node:fs'), 'readFileSync' | 'mkdirSync' | 'writeFileSync' | 'renameSync'>;

export function createOfficeUsageStore(folder: string, files: OfficeUsageFiles = fs, now: () => number = Date.now) {
  const held = new Map<string, OfficeLiveUsage>(), dirty = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;

  /** 이 계정의 오늘. 파일은 계정마다 처음 한 번만 읽는다. 늘 같은 객체다 — 받은 쪽이 그대로 고친 뒤 touch 를 부른다. */
  function of(userId: string): OfficeLiveUsage {
    let usage = held.get(userId);
    if (!usage) {
      try { usage = readUsage(files.readFileSync(path.join(folder, officeUsageFileName(userId)), 'utf8')); }
      catch { usage = { day: '', sent: 0, received: 0, billed: 0, requests: 0, game: 0, crazy: 0 }; }
      held.set(userId, usage);
    }
    return officeUsageToday(usage, now());
  }
  /** 고쳤다. 1분 안에 한 번 적는다. */
  function touch(userId: string): void {
    dirty.add(userId);
    timer ??= setTimeout(flush, WRITE_AFTER_MS);
  }
  /** 고친 것을 지금 적는다(채널을 뗄 때 · 앱을 끌 때). */
  function flush(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    for (const userId of [...dirty]) {
      const file = path.join(folder, officeUsageFileName(userId));
      try {
        files.mkdirSync(folder, { recursive: true });
        files.writeFileSync(`${file}.tmp`, JSON.stringify({ version: 1, ...of(userId) }), 'utf8');
        files.renameSync(`${file}.tmp`, file);
        dirty.delete(userId);
      } catch { /* 다음에 고칠 때 함께 다시 적는다 */ }
    }
  }
  return {
    of, touch, flush,
    /** 요청 문(officeServerIpc.ts)에 잇는 두 칸. 요청 하나마다 불리므로 기억 위에서 답한다. who 는 지금 로그인한 계정. */
    gate: (who: () => string) => ({
      load: () => { const { day, requests } = of(who()); return { day, requests }; },
      save: ({ requests }: { requests: number }) => { const userId = who(); of(userId).requests = requests; touch(userId); },
    }),
  };
}
export type OfficeUsageStore = ReturnType<typeof createOfficeUsageStore>;
