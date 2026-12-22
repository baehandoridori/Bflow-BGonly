/** 기록과 이름표의 공용 목록. 접속 정보에는 과제 키와 모양 번호만 담고 글자는 이 목록에서 찾는다. */
export const challenges = [
  ['fart',50,'방구 50회','장 운동이 활발한'],
  ['chair',10,'동료 의자 10회 밀기','오피스 컬링 선수'],
  ['throw',30,'동료 30회 던지기','어깨가 남다른'],
  ['thrown',10,'10회 던져지기','비행에 익숙한'],
  ['out',5,'장외로 5회 던지기','담장을 넘긴'],
  ['alarm',3,'공습경보 3회 울리기','고요를 깨는'],
  ['sunk',5,'변기에 5회 빠지기','하수도 단골'],
  ['plumb',10,'변기에 10명 던져 넣기','배관공'],
  ['gymSec',600,'운동 시간 합계 10분','운동에 진심인'],
  ['note',10,'동료 PC에 포스트잇 10회','한 줄 남기는'],
  ['graffiti',5,'동료 PC에 낙서 5회','모니터 벽화가'],
  ['playSec',3600,'플레이 시간 1시간','사무실 지박령'],
  ['games',10,'동료와 10판 완료','한 판 더 외치는'],
  ['win',10,'동료와 게임 10승','승부사'],
  ['chess',3,'체스 3승','세 수 앞을 보는'],
  ['coop',3,'협동 게임 3승','합이 잘 맞는'],
  ['practice',5,'연습 게임 5판 완료','몰래 연습한'],
] as const;

const keys = new Set<string>(challenges.map(([key]) => key));
export function officeBadgeCode(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 32 || !/\.[012]$/.test(value)) return undefined;
  return keys.has(value.slice(0, -2)) ? value : undefined;
}
