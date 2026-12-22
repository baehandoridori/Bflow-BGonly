/** 배포 팀이 따로 정한 이름은 빌드 때만 적용한다. */
declare const __BFLOW_CARD_CAST__: {targets:string[]; crew:string[]; jokers:string[]} | null;
const local = typeof __BFLOW_CARD_CAST__ === 'undefined' ? null : __BFLOW_CARD_CAST__;
/**
 * 금고 세 곳(한솔이 정한 차례 — v1.178.0). 뒤로 갈수록 문이 크고 여는 장면이 길다(GangShow). 주인의 이름은 코드에 적지 않는다:
 * 빌드 PC 의 파일이 '이름 · 장소' 로 준 것 가운데 장소가 맞는 줄에서 읽고, 없으면 오른쪽의 이름으로 부른다.
 */
const places = [['마포', '마포구 ', '의 금고', '강변 금고'], ['니엘', '그라니엘 ', '의 금고', '별빛 타워'], ['덕은', '덕은동 ', '씨의 금고', '언덕 저택']] as const;
export const nameVaults = (labels:readonly string[]|undefined) => places.map(([mark,before,after,plain])=>{
  const [owner,where]=labels?.find(label=>label.includes(mark))?.split('·')??[];
  return owner?.trim()&&where ? before+owner.trim()+after : plain;
});
export const vaultNames = nameVaults(local?.targets);
export const regicideJokers = local?.jokers ?? ['광대 루비', '광대 제이드'];
