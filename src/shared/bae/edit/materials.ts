/** 그림의 재료를 견주는 모양: 무엇을 바꿨는지 말하려고 그릴 때의 것을 남겨 둔다 (그림 · 러프는 지문과 번호로만). */
export interface BaeMatSnap {
  place: 'auto' | 'interior' | 'exterior'; placeName: string; time: string; request: string;
  /** 참고 그림 · 기준 배경의 번호 (순서대로) */
  refs: string[]; bases: string[];
}
