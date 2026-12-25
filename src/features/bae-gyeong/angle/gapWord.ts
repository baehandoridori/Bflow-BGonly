/** 새로 그려야 하는 곳이 이만큼이면 어떤 그림이 나오나 (설계 5.6). 아직 못 쟀으면 null */
export function gapWord(pct: number | null): { tone: 'ok' | 'mid' | 'far'; text: string } | null {
  if (pct === null) return null;
  if (pct < 14) return { tone: 'ok', text: '원래 그림과 거의 똑같이 나와요.' };
  return pct < 32 ? { tone: 'mid', text: '회색 자리만 새로 그려요.' } : { tone: 'far', text: '많이 지어내야 해요. 같은 방 그림을 넣거나 덜 돌려 보세요.' };
}
