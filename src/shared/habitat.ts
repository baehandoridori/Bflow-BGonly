/** 사무실에 놓인 수조가 함께 쓰는 저장본. savedAt 과 now 는 모두 서버 시각(ms), revision 0 은 아직 한 번도 저장하지 않은 수조. */
export type HabitatKind = 'aquarium';
export interface HabitatRecord {
  kind: HabitatKind;
  revision: number;
  snapshot: object | null;
  savedAt: number;
  now: number;
  editor: string;
  /** PT409 뒤 새로 받은 정본. 이 경우에만 자기 조작을 최신 상태에 다시 적용할 수 있다. */
  conflict: boolean;
}

export const HABITAT_BYTES = 256 * 1024;
export function isHabitatKind(kind: unknown): kind is HabitatKind {
  return kind === 'aquarium';
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
function count(n: unknown): n is number {
  return Number.isSafeInteger(n) && (n as number) >= 0;
}

/** 전송 형식과 크기만 확인한다. state 내부는 수조의 model.valid 로 확인한 뒤 사용한다.
 * JSONB 로 숫자와 키 순서를 바꾸지 않도록 DB 에도 똑같은 UTF-8 문자열을 보낸다.
 */
export function encodeHabitat(kind: HabitatKind, value: unknown): string | null {
  if (!isHabitatKind(kind) || !isObject(value) || value.kind !== kind || value.version !== 1 || !count(value.tick) || value.tick > 1e12 || !isObject(value.state)) return null;

  // 순환 참조와 매우 큰 공유 참조 트리도 stringify 전에 멈춘다.
  let budget = HABITAT_BYTES;
  function fits(input: unknown, depth: number): boolean {
    if (--budget < 0 || depth > 32) return false;
    if (typeof input === 'string') return (budget -= input.length) >= 0;
    if (input === null || typeof input === 'boolean' || Number.isFinite(input)) return true;
    if (Array.isArray(input)) {
      if (input.length >= budget) return false;
      // every가 건너뛰는 빈 칸도 JSON에서는 null로 직렬화되므로 허용하지 않는다.
      for (const item of input) if (!fits(item, depth + 1)) return false;
      return true;
    }
    if (!isObject(input)) return false;
    for (const [key, item] of Object.entries(input)) {
      if ((budget -= key.length) < 0 || !fits(item, depth + 1)) return false;
    }
    return true;
  }
  if (!fits(value, 0)) return null;
  const text = JSON.stringify(value);
  return new TextEncoder().encode(text).byteLength < HABITAT_BYTES ? text : null;
}

/** 서버 응답에 실린 다른 필드는 버린다. 서버가 보낸 문자열을 풀어서 보이는 쪽에는 객체만 준다. */
export function readHabitatRecord(kind: HabitatKind, input: unknown, conflict = false): HabitatRecord | null {
  if (!isHabitatKind(kind) || !isObject(input) || input.kind !== kind) return null;
  const { revision, savedAt, now, editor } = input;
  if (!count(revision) || !count(savedAt) || !count(now) || now < savedAt || typeof editor !== 'string') return null;
  let snapshot: object | null = null;
  if (revision === 0) {
    if (savedAt !== 0 || editor !== '' || input.snapshot !== null) return null;
  } else {
    if (!savedAt || typeof input.snapshot !== 'string' || input.snapshot.length >= HABITAT_BYTES
        || new TextEncoder().encode(input.snapshot).byteLength >= HABITAT_BYTES) return null;
    try { snapshot = JSON.parse(input.snapshot); } catch { return null; }
    if (encodeHabitat(kind, snapshot) === null) return null;
  }
  return { kind, revision, savedAt, now, editor, snapshot, conflict };
}
