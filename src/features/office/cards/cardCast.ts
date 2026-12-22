/** 배포 팀이 따로 정한 이름은 빌드 때만 적용한다. */
declare const __BFLOW_CARD_CAST__: {targets:string[]; crew:string[]; jokers:string[]} | null;
const local = typeof __BFLOW_CARD_CAST__ === 'undefined' ? null : __BFLOW_CARD_CAST__;
export const targets = local?.targets ?? ['별빛 타워', '강변 금고', '언덕 저택'];
export const regicideJokers = local?.jokers ?? ['광대 루비', '광대 제이드'];
