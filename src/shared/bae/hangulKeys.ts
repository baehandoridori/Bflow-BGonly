/** 한글 끝소리로 조사 고르기. 한글이 아니면 받침이 없는 쪽이다 ('4K를'). */
const tail = (word: string): number => { const c = word.trim().charCodeAt(word.trim().length - 1) - 0xac00; return c >= 0 && c < 11172 ? c % 28 : 0; };
export const eulReul = (word: string): '을' | '를' => (tail(word) ? '을' : '를');
export const eunNeun = (word: string): '은' | '는' => (tail(word) ? '은' : '는');
export const gwaWa = (word: string): '과' | '와' => (tail(word) ? '과' : '와');
/** 'ㄹ' 받침은 '로'다 ('노을로'). */
export const euroRo = (word: string): '으로' | '로' => (tail(word) && tail(word) !== 8 ? '으로' : '로');
