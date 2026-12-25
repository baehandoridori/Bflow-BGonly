/** 한글 끝소리로 조사 고르기. 한글이 아니면 받침이 없는 쪽이다 ('4K를'). */
const tail = (word: string): number => { const c = word.trim().charCodeAt(word.trim().length - 1) - 0xac00; return c >= 0 && c < 11172 ? c % 28 : 0; };
export const eulReul = (word: string): '을' | '를' => (tail(word) ? '을' : '를');
export const eunNeun = (word: string): '은' | '는' => (tail(word) ? '은' : '는');
export const gwaWa = (word: string): '과' | '와' => (tail(word) ? '과' : '와');
/** 'ㄹ' 받침은 '로'다 ('노을로'). */
export const euroRo = (word: string): '으로' | '로' => (tail(word) && tail(word) !== 8 ? '으로' : '로');

/** 두벌식 자판에서 한 번에 못 치는 낱글자 (치는 차례대로 둘로 나눈다) */
const TWO: Record<string, string> = { ㅘ: 'ㅗㅏ', ㅙ: 'ㅗㅐ', ㅚ: 'ㅗㅣ', ㅝ: 'ㅜㅓ', ㅞ: 'ㅜㅔ', ㅟ: 'ㅜㅣ', ㅢ: 'ㅡㅣ', ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' };
const FIRST = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ']; const MID = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ']; const LAST = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
/** 두벌식으로 친 낱글자 차례 ('편의점' → 'ㅍㅕㄴㅇㅡㅣㅈㅓㅁ'). 빈칸은 뺀다. 조합하는 중의 글자('편읮', '편의ㅈ')도 다 친 말의 앞부분이 된다. */
export function hangulKeys(s: string): string {
  let out = '';
  for (const ch of s.normalize('NFC').toLowerCase()) {
    if (!ch.trim()) continue;
    const c = ch.charCodeAt(0) - 0xac00; const parts = c >= 0 && c < 11172 ? [FIRST[Math.floor(c / 588)], MID[Math.floor((c % 588) / 28)], LAST[c % 28]] : [ch];
    for (const p of parts) out += TWO[p] ?? p;
  }
  return out;
}
