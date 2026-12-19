/**
 * 내 캐릭터 보관의 '이 PC 에서 고친 때'(계정 맞추기 — domain/officeKitSync.ts 가 둘 다 고쳐졌을 때 늦은 쪽을 고르는 데 쓴다).
 * 보관(시선 · 동작)이 이 PC 의 저장소에 바꾼 것을 적을 때마다 그 열쇠 옆에 시각 하나를 둔다. 계정 맞추기가 서버의 것을 받아 적을 때는
 * 그 글을 고친 때(서버가 준 것)로 바꾼다. 아무것도 가져오지 않는다(보관들이 가져다 쓴다 — 돌고 돌지 않게).
 */

const EDITED = 'bflow:office-kit-edited:';
type EditStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** 방금 이 PC 에서 고쳤다(저장에 성공한 뒤 부른다). 적지 못해도 저장은 그대로다 — 고친 때를 모르는 것으로 남을 뿐이다. */
export function officeKitNoteEdit(storage: Pick<Storage, 'setItem'> | null | undefined, key: string, at = new Date().toISOString()): void {
  try { storage?.setItem(EDITED + key, at); } catch { /* 모르는 것으로 남는다 */ }
}

/** 이 PC 에서 마지막으로 고친 때(ISO). 모르면 null. */
export function officeKitEditedAt(storage: Pick<Storage, 'getItem'> | null | undefined, key: string): string | null {
  try {
    const at = storage?.getItem(EDITED + key) ?? null;
    return at !== null && Number.isFinite(Date.parse(at)) ? at : null;
  } catch {
    return null;
  }
}

/** 고친 때를 바꾼다(서버의 것을 받아 적었을 때 — 그 글을 고친 때로). null 이면 모르는 것으로. */
export function officeKitSetEdited(storage: EditStorage | null | undefined, key: string, at: string | null): void {
  try {
    if (at === null) storage?.removeItem(EDITED + key);
    else storage?.setItem(EDITED + key, at);
  } catch { /* 모르는 것으로 남는다 */ }
}
