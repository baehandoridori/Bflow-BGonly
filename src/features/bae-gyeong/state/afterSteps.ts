/** 끝나면 이어서 (설계 5.2): 그림이 다 되면 이 PC 에서 이어 하는 일. 셋 다 0원이다. */
export interface BaeAfterPick { noise: boolean; upscale: boolean; save: boolean }
/** 처음에는 노이즈 제거만. 그다음부터는 마지막에 고른 대로. */
export const BAE_AFTER_FIRST: BaeAfterPick = { noise: true, upscale: false, save: false };
