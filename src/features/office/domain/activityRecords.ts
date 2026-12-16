/** 사무실 안에서 내 행동이 확정된 뒤에만 알린다. 사용자 간 실시간 신호나 저장 요청이 아니다. */
export function recordActivity(userId: string, key: string, amount = 1): void {
  if (!userId || !key || !Number.isFinite(amount) || amount <= 0) return;
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function' || typeof CustomEvent === 'undefined') return;
  window.dispatchEvent(new CustomEvent('baeside:activity', { detail: { userId, key, amount } }));
}

/** 쪽지 내용이나 상대방 ID는 통계에 남기지 않는다. */
export function recordDeskActivity(userId: string, owner: string, key: 'graffiti' | 'note', failed: string): void {
  if (failed === '' && owner && owner !== userId) recordActivity(userId, key);
}
