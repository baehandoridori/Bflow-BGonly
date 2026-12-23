/**
 * 치장(한솔 2026-12-24): 일곱 벌, 한 벌에 네 조각(샤샤샥 · 풍선 · 방귀 줄기 · 몸). 저마다 따로 골라 섞어 입고, 조각마다 도전과제를 하나씩 풀면 열린다.
 * 화면만의 것이라 규칙(rules/)은 모른다 — 무엇을 입어도 풍선의 크기와 터지는 때, 위험한 칸은 똑같다. 그림은 render/wear/, 방귀의 색은 render/gasHues.ts.
 *
 * 입은 것은 조각마다 번호 하나다: 0 은 기본, n 은 CRAZY_SETS 의 n 번째. 방에서는 이 번호 넷만 오간다(crazyStyles.ts 의 wear). 순서를 바꾸면 이미 고른
 * 것이 다른 것이 되고 다른 버전과 어긋나므로, 새 벌은 늘 뒤에 붙인다.
 */

export const CRAZY_PARTS = [
  { id: 'trail', name: '샤샤샥' },
  { id: 'ball', name: '풍선' },
  { id: 'jet', name: '방귀 줄기' },
  { id: 'aura', name: '몸' },
] as const;
/** 네 조각의 차례. */
export const TRAIL = 0, BALLOON = 1, JET = 2, AURA = 3;
export type CrazyPart = 0 | 1 | 2 | 3;
export type CrazyWear = readonly [number, number, number, number];
export const CRAZY_BARE: CrazyWear = [0, 0, 0, 0];

/**
 * 여는 일 하나: 이 셈(사무실 기록의 key)이 need 에 닿으면 열린다. goal 은 무엇을 하면 되는지, unit 은 need 가 1 보다 클 때 어디까지 왔는지 적는 말이다.
 * 세는 곳은 crazyFeats.ts 하나다.
 */
export interface CrazyFeat { key: string; need: number; goal: string; unit?: string }
interface Piece { name: string; feat: CrazyFeat }
const piece = (name: string, key: string, need: number, goal: string, unit?: string): Piece => ({ name, feat: { key, need, goal, unit } });

/** dark · light · ink 는 방귀 줄기를 입었을 때 방과 판에서 눈에 띄게 쓰는 색이다(CRAZY_HUES 와 같은 쓰임). */
export const CRAZY_SETS = [
  {
    id: 'shalala', name: '샤랄라', line: '소리는 뿡인데 눈에는 샤랄라예요.', dark: '#ffb3dd', light: '#d8679f', ink: '#a93372',
    pieces: [
      piece('별가루 꼬리', 'crazyDone', 1, '한 판을 끝까지 해요'),
      piece('리본 하트', 'crazyDone', 5, '판을 다섯 번 끝까지 해요', '판'),
      piece('샤랄라 줄기', 'crazyWin', 3, '세 판을 이겨요', '승'),
      piece('요술 원', 'crazyWin', 10, '열 판을 이겨요', '승'),
    ],
  },
  {
    id: 'rough', name: '작화 러프', line: '아직 선 정리를 안 한 방귀예요. 두 콤마로 끊겨 움직여요.', dark: '#9fbcff', light: '#2f63dc', ink: '#2450b4',
    pieces: [
      piece('어니언 스킨', 'crazyBoom', 100, '풍선을 백 개 터뜨려요', '개'),
      piece('러프 풍선', 'crazyBoom', 300, '풍선을 삼백 개 터뜨려요', '개'),
      piece('이펙트 작화', 'crazyChain', 1, '내 풍선 셋을 한꺼번에 터뜨려요'),
      piece('뼈대 선', 'crazyBoom', 1000, '풍선을 천 개 터뜨려요', '개'),
    ],
  },
  {
    id: 'papers', name: '마감 전날', line: '책상 위의 것이 통째로 딸려 와요.', dark: '#ecdcb4', light: '#a88a4a', ink: '#7d6128',
    pieces: [
      piece('날리는 서류', 'crazyRush', 1, '방귀가 조여 오는 동안 이겨요'),
      piece('마감 시계', 'crazyQuick', 1, '1분 안에 이겨요'),
      piece('서류 폭탄', 'crazyThree', 1, '한 판에 셋을 가둬요'),
      piece('카페인 수혈', 'crazyCola', 20, '콜라를 스무 개 마셔요', '개'),
    ],
  },
  {
    id: 'ink', name: '먹물', line: '붓 한 번에 그은 방귀예요. 가운데에 낙관이 찍혀요.', dark: '#c3c0cc', light: '#4a4756', ink: '#37343f',
    pieces: [
      piece('붓질', 'crazyCatch', 10, '상대를 열 번 가둬요', '번'),
      piece('낙관 먹방울', 'crazyDouble', 1, '한 번에 둘을 가둬요'),
      piece('먹 번짐', 'crazyTriple', 1, '한 번에 셋을 가둬요'),
      piece('먹 기운', 'crazyCatch', 50, '상대를 쉰 번 가둬요', '번'),
    ],
  },
  {
    id: 'holy', name: '거룩한 방귀', line: '깃털이 내리고 빛이 서요. 냄새는 그대로예요.', dark: '#ffe08a', light: '#c08c24', ink: '#8c6412',
    pieces: [
      piece('깃털', 'crazySave', 1, '갇힌 우리 편을 구해요'),
      piece('천사 풍선', 'crazySave', 5, '우리 편을 다섯 번 구해요', '번'),
      piece('빛기둥', 'crazySaveThree', 1, '한 판에 우리 편을 세 번 구해요'),
      piece('후광', 'crazyClean', 1, '한 번도 갇히지 않고 이겨요'),
    ],
  },
  {
    id: 'stink', name: '악취 경보', line: '사흘째 퇴근을 못 했어요. 파리가 먼저 알아요.', dark: '#c4ea45', light: '#7aa51f', ink: '#5a7c10',
    pieces: [
      piece('따라오는 파리', 'crazyPoop', 1, '응가 냄새로 상대를 가둬요'),
      piece('쓰레기봉투', 'crazyThrow', 20, '응가를 스무 번 던져요', '번'),
      piece('해골 가스', 'crazyPuff', 1, '창문 방구로 상대를 가둬요'),
      piece('구린내', 'crazyPoop', 10, '응가 냄새로 상대를 열 번 가둬요', '번'),
    ],
  },
  {
    id: 'error', name: '파란 화면', line: '응답 없음. 저장 안 한 것은 잊어 주세요.', dark: '#7fb6ff', light: '#1f6fe0', ink: '#1457b8',
    pieces: [
      piece('렉', 'crazySelf', 5, '내 방귀에 내가 다섯 번 갇혀요', '번'),
      piece('오류 창', 'crazyFlush', 10, '변기로 열 번 내려가요', '번'),
      piece('깨진 화면', 'crazySande', 1, '산데비스탄을 켠 동안 상대를 가둬요'),
      piece('응답 없음', 'crazyLullaby', 1, '거대 명훈카와를 재워요'),
    ],
  },
] as const satisfies readonly { id: string; name: string; line: string; dark: string; light: string; ink: string; pieces: readonly [Piece, Piece, Piece, Piece] }[];

export type CrazySetId = (typeof CRAZY_SETS)[number]['id'];

const fits = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= CRAZY_SETS.length;
/** 저장해 둔 것이나 다른 PC 에서 온 것을 읽는다. 모르는 번호(더 새 버전의 벌)는 그 조각만 기본으로 둔다. */
export const readCrazyWear = (saved: unknown): CrazyWear => CRAZY_BARE.map((_, part) => { const value: unknown = Array.isArray(saved) ? saved[part] : 0; return fits(value) ? value : 0; }) as unknown as CrazyWear;
/** 그 조각에 입은 벌. 기본이면 null. */
export const crazySetOf = (wear: CrazyWear | undefined, part: CrazyPart): (typeof CRAZY_SETS)[number] | null => CRAZY_SETS[(wear?.[part] ?? 0) - 1] ?? null;
/** 그 조각만 바꿔 입은 것. */
export const wearPiece = (wear: CrazyWear, { set, part }: CrazyPieceAt): CrazyWear => wear.map((old, i) => (i === part ? set : old)) as unknown as CrazyWear;
export const sameWear = (a: CrazyWear | undefined, b: CrazyWear | undefined): boolean => CRAZY_BARE.every((_, part) => (a?.[part] ?? 0) === (b?.[part] ?? 0));

/** 사무실 기록의 셈. */
export type CrazyCounts = Readonly<Record<string, number>>;
export const crazyFeatOf = (set: number, part: CrazyPart): CrazyFeat => CRAZY_SETS[set - 1].pieces[part].feat;
/** 그 조각을 입을 수 있는지. 기본은 늘 입는다. */
export const crazyOpened = (counts: CrazyCounts, set: number, part: CrazyPart): boolean => { if (set === 0) return true; const { key, need } = crazyFeatOf(set, part); return (counts[key] ?? 0) >= need; };
/** 아직 열지 못한 조각은 벗긴 것. */
export const openedWear = (counts: CrazyCounts, wear: CrazyWear): CrazyWear => wear.map((set, part) => (crazyOpened(counts, set, part as CrazyPart) ? set : 0)) as unknown as CrazyWear;
/** 한 벌로 맞춰 입은 것. 그 벌에서 아직 열지 못한 조각은 입던 것을 그대로 둔다(0 이면 모두 벗는다). */
export const crazySetWear = (counts: CrazyCounts, wear: CrazyWear, set: number): CrazyWear => wear.map((old, part) => (crazyOpened(counts, set, part as CrazyPart) ? set : old)) as unknown as CrazyWear;

/** 조각 하나: 몇 번째 벌의 몇 번째 조각인지. */
export interface CrazyPieceAt { set: number; part: CrazyPart }
const EVERY: readonly CrazyPieceAt[] = CRAZY_SETS.flatMap((_, i) => CRAZY_PARTS.map((_one, part) => ({ set: i + 1, part: part as CrazyPart })));
/** 지금 열려 있는 조각들. */
export const crazyOpenPieces = (counts: CrazyCounts): CrazyPieceAt[] => EVERY.filter(({ set, part }) => crazyOpened(counts, set, part));
/** 그사이 새로 열린 조각들. */
export const crazyNewPieces = (before: CrazyCounts, after: CrazyCounts): CrazyPieceAt[] => EVERY.filter(({ set, part }) => !crazyOpened(before, set, part) && crazyOpened(after, set, part));
/** 조각의 번호: 벌과 조각의 번호를 이은 것. */
export const crazyPieceId = ({ set, part }: CrazyPieceAt): number => set * 10 + part;
/** 열려 있지만 치장 창에서 아직 보지 못한 조각들. seen 은 본 조각의 번호다. */
export const crazyUnseen = (counts: CrazyCounts, seen: readonly number[]): CrazyPieceAt[] => crazyOpenPieces(counts).filter((at) => !seen.includes(crazyPieceId(at)));
export const crazyPieceName = ({ set, part }: CrazyPieceAt): string => CRAZY_SETS[set - 1].pieces[part].name;
