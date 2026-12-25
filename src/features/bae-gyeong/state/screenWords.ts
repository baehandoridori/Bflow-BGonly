/**
 * 화면의 말은 한 가지로 (설계 5.4). PD 의 글과 견주는 시험이 지키는 공용 글(order/finish.ts · place/items.ts)과 이미 적힌 기록의 글은
 * 고치지 않는다. 그런 글을 화면에 낼 때만 여기를 거쳐 새 말로 바꾼다. 받침이 달라지므로 바로 뒤의 조사도 함께 바꾼다.
 */
const PARTICLE: Record<string, string> = { 는: '은', 를: '을', 가: '이', 와: '과', 로: '으로', 라: '이라', 나: '이나', 예요: '이에요', 였: '이었' };
/** '페인트통으로' → '면 채우기로': 받침이 없어지는 말 뒤 */
const OPEN: Record<string, string> = { 으로: '로', 은: '는', 을: '를', 이: '가', 과: '와' };
const WORDS: [RegExp, (particle: string) => string][] = [
  [/레퍼런스 이미지 예시/g, () => '그림체 예시'],
  [/레퍼런스(예요|는|를|가|와|로|라|나|였)?/g, (p) => '참고 그림' + (PARTICLE[p] ?? '')],
  [/개발자 지문(으로)?/g, (p) => '꼭 지킬 말' + (p ? '로' : '')],
  [/스포이드/g, () => '색 집기'], [/페인트통(으로|은|을|이|과)?/g, (p) => '면 채우기' + (OPEN[p] ?? '')], [/메모 펜/g, () => '빨간 펜'],
];
export const screenWords = (text: string): string => WORDS.reduce((t, [was, now]) => t.replace(was, (_m, p) => now(typeof p === 'string' ? p : '')), text);
