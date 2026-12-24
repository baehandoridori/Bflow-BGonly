/**
 * 고양이가 무엇을 얼마나 자주 하는지 — 빈도의 숫자는 모두 여기에 있다(한솔 2026-12-23: "빈도 수는 나중에 고칠게").
 * 툭툭 · 우당탕탕 · 수족관 앞 · 테라스는 수첩의 조절판(OfficeCatTune)이 곱하고, 나머지는 여기 숫자를 고쳐 배포한다.
 *
 * 시간표의 셈에 드는 숫자(아래 '시간표' 묶음)를 바꾸면 옛 앱과 새 앱이 이틀쯤 다른 고양이를 본다. CAT_RULES 를 하나 올려 씨앗을 바꾼다 —
 * 어정쩡하게 비슷한 두 고양이보다 낫다. 만지는 순간에는 어느 쪽이든 같은 자리로 모인다.
 */
export const CAT_RULES = 2;

export const CAT_MINUTE = 60_000;
/** 하루를 나누는 칸: 10분씩 144칸. */
export const CAT_SLOT = 10 * CAT_MINUTE;
export const CAT_SLOTS = 144;

/** 조절판의 다섯 단계(안 함 · 가끔 · 보통 · 자주 · 아주 자주)가 곱하는 수. */
export const CAT_MUCH = [0, 0.5, 1, 1.7, 2.6] as const;

// ─── 시간표 ───

/** 그날의 기분: 툭툭이 보통 날의 몇 배인지, 우당탕탕을 칠 마음이 몇 번에서 몇 번 드는지, 한 칸에 걷는 시간(초)의 한도. odds 는 앞에서부터 더한 몫. */
export const CAT_TEMPERS = [
  { name: '얌전한 날', odds: 0.2, tap: 0.4, big: [0, 1], walk: 60 },
  { name: '보통 날', odds: 0.62, tap: 1, big: [2, 3], walk: 60 },
  { name: '사고 치는 날', odds: 0.88, tap: 1.6, big: [3, 5], walk: 60 },
  { name: '정신없는 날', odds: 1, tap: 2.4, big: [6, 8], walk: 90 },
] as const;

/** 툭툭: 보통 날 한 시간에 몇 번(h 는 시각, 소수). */
export const catTapRate = (h: number): number => (h < 7 ? 0.3 : h < 10 ? 4 : h < 12 ? 9 : h < 13 ? 3 : h < 15 ? 1.4 : h < 17 ? 9 : h < 20 ? 5 : 1.2);
/** 한 번에 몇 개를 떨어뜨리나: 하나 58% · 둘 24% · 셋 13% · 넷 5%. */
export const catTapSize = (u: number): number => (u < 0.58 ? 1 : u < 0.82 ? 2 : u < 0.95 ? 3 : 4);
/** 한 칸에 이보다 많은 툭툭은 담지 않는다(정신없는 날에 '아주 자주'여도 한 번이 20초 남짓이다). */
export const CAT_TAP_MOST = 9;

/** 그 시각의 한 칸에 수족관 앞 · 테라스에 가 있을 몫. 낮잠 때는 거의 안 가고, 아침과 해 질 무렵에는 테라스에 더 간다. */
export const catNearby = (h: number): readonly [tank: number, deck: number] =>
  (h < 7 ? [0.05, 0] : h >= 13 && h < 15 ? [0.03, 0.02] : [0.21, h < 11 ? 0.17 : h >= 17 && h < 18 ? 0.34 : 0.09]);
/** 둘을 합쳐 한 칸의 이 몫을 넘지 않는다(조절판을 끝까지 올려도 다른 일을 할 틈이 남게). */
export const CAT_NEARBY_MOST = 0.8;

/** 때마다의 살아 있는 정도: 자기(sleep) · 돌아다니기(roam) · 우다다(zoom)의 몫. 나머지는 앉아서 하는 일이다. */
export const catPace = (h: number): { sleep: number; roam: number; zoom: number } =>
  (h < 7 ? { sleep: 0.86, roam: 0.05, zoom: 0.04 } : h < 10 ? { sleep: 0.05, roam: 0.5, zoom: 0.08 } : h < 12 ? { sleep: 0.06, roam: 0.4, zoom: 0.05 }
    : h < 13 ? { sleep: 0.1, roam: 0.35, zoom: 0.03 } : h < 15 ? { sleep: 0.84, roam: 0.05, zoom: 0.01 } : h < 17 ? { sleep: 0.05, roam: 0.35, zoom: 0.2 }
      : h < 20 ? { sleep: 0.12, roam: 0.3, zoom: 0.05 } : h < 22 ? { sleep: 0.4, roam: 0.2, zoom: 0.03 } : { sleep: 0.66, roam: 0.1, zoom: 0.02 });

/** 상자: 사무실에 상자가 있는 날의 몫(사흘에 하루쯤)과, 그날 한 칸을 상자에서 보낼 몫(깨어 있을 때 · 낮잠 때). 밤에는 들어가지 않는다. */
export const CAT_BOX_DAYS = 1 / 3;
export const catBoxShare = (h: number): number => (h < 8 || h >= 20 ? 0 : h >= 13 && h < 15 ? 0.5 : 0.3);
/** 상자에 든 칸에서 상자째 걸어 다닐 몫. */
export const CAT_BOX_CREEP = 0.5;

/** 볕을 고를 때 창가의 소파에 얹는 값(0~1 의 뽑기에 더한다): 소파가 있으면 거기를 더 자주 고른다. */
export const CAT_SUN_SOFA = 0.3;
/** 햇볕: 맑은 낮 한 칸을 창가의 볕에서 보낼 몫(낮잠 때 · 그 밖). 볕이 드는 때와 자리는 catSun.ts 가 안다. */
export const catSunShare = (h: number): number => (h >= 13 && h < 15 ? 0.65 : 0.15);
/** 러닝머신: 깨어 있는 때 한 칸을 러닝머신에서 보낼 몫. */
export const catGymShare = (h: number): number => ((h >= 9 && h < 12) || (h >= 15 && h < 20) ? 0.12 : 0);
/** 키보드에 눕기: 일하는 때, 딴 데 가 있지 않은 칸마다의 몫(딴 데 가 있는 칸까지 치면 한 시간에 한 번쯤이다). */
export const catKeysShare = (h: number): number => ((h >= 10 && h < 12) || (h >= 15 && h < 19) ? 0.36 : 0);
/** 냉장고 앞에서 밥을 달라고 우는 칸: 12시와 18시 무렵. */
export const CAT_HUNGRY: readonly number[] = [72, 108];

/** 우당탕탕을 칠 마음이 드는 때(시): 이 사이에서 뽑는다. */
export const CAT_BIG_FROM = 10, CAT_BIG_SPAN = 9.4;
/** 하루에 드는 마음의 한도(조절판을 끝까지 올린 정신없는 날에도). */
export const CAT_BIG_MOST = 24;

// ─── 우당탕탕(돌아다니는 사람의 PC 가 정한다) ───

/** 한 번 치면 이만큼은 다시 치지 않는다. 서버(office_session_cat_mess)도 같은 값으로 막는다. */
export const CAT_BIG_GAP = 25 * CAT_MINUTE;
/** 직접 무엇을 한 지 이만큼 안이면 '돌아다니는 사람'이다. */
export const CAT_ACTIVE = 30_000;
/** 마음이 들고 돌아다니는 사람이 생긴 뒤 터지기까지(ms). */
export const CAT_BIG_WAIT = [4_000, 25_000] as const;
/** 그 사람에게서 이 칸 수 안의 책상 줄이나 책장에서 친다. */
export const CAT_BIG_REACH = 10;
/** 셋의 몫(앞에서부터 더한 값): 책상을 가로질러 뛰기 · 책장의 책 밀기 · 빤히 보며 하나씩. */
export const CAT_BIG_KINDS = [0.5, 0.78, 1] as const;

// ─── 먼저 다가오기(그 사람의 PC 가 정한다) ───

/** 10분에 '누구한테 갈까' 하는 때가 두 번이고, 그 가운데 정말 가는 몫. 저녁(17~20시)에는 더 간다. */
export const CAT_VISITS = 2;
export const catVisitOdds = (h: number): number => (h >= 17 && h < 20 ? 0.85 : 0.6);
/** 찾아와서 곁에 머무는 시간(초): 이만큼에서 이만큼. 저녁에는 두 배. */
export const CAT_VISIT_STAY = [45, 150] as const;
/** 하트 넷부터, 제 책상 곁에 있는 사람을 찾아왔을 때 그 책상에 올라가 자는 몫. 찾아올 때 선물을 물고 오는 몫. */
export const CAT_DESK_NAP = 0.35, CAT_GIFT_ODDS = 0.5;
/** 마중: 이만큼 만에 한 번. */
export const CAT_GREET_GAP = 6 * 60 * CAT_MINUTE;
/** 무릎: 이만큼 앉아 있으면 올라오고, 길어야 이만큼, 내려온 뒤 이만큼은 쉰다. */
export const CAT_LAP = { after: 20_000, most: 30 * CAT_MINUTE, rest: 20 * CAT_MINUTE } as const;
/** 선물을 이만큼 안 받으면 도로 물고 간다(초). 마중에서 따라가는 가장 긴 시간(초). */
export const CAT_GIFT_WAIT = 300, CAT_FOLLOW = 40;
/** 30초에 이만큼 넘게 쓰다듬으면 싫어한다. */
export const CAT_PET_MOST = 6, CAT_PET_WINDOW = 30_000;

// ─── 사람에게 반응하는 버릇(그 사람의 PC 가 정한다) ───

/** 방구 묻기: 같은 방에서 이 칸 수 안에 있는 고양이가 다가온다. 한 번 묻고 나면 이만큼(ms)은 못 들은 척한다. */
export const CAT_BURY = { reach: 6, gap: 25_000 } as const;
/** 자리 뺏기: 제 의자에서 일어나 이만큼(칸) 멀어질 때마다 이만큼의 몫으로, 이만큼(ms) 만에 한 번, 이만큼(칸) 안에 있던 고양이가 그 의자를 차지한다. stay 는 초. */
export const CAT_STEAL = { far: 4, odds: 0.4, gap: 20 * CAT_MINUTE, reach: 18, stay: [120, 300] } as const;

// ─── 낚싯대(catBait.ts · 휘두르는 사람의 PC 가 정한다) ───

/**
 * 휘두르는 간격(ms) · 고양이가 알아보는 거리(칸) · 자다가 깨어 덤빌 몫 · 이만큼(ms) 안에 또 휘두르면 이어진 것이다 · 이어서 이만큼 휘두르면 싫증을 내기
 * 시작한다 · 끝을 떨어뜨리는 거리(칸) · 고양이가 놓친 끝이 아기 고양이의 품에 들어갈 몫. grab 과 air 는 끝마다(마우스 · 깃털 · 물고기 인형) 한 번에 잡을 몫과,
 * 뛰는 순간 높이 채어 올려 공중에서 잡게 할 몫이다. 깃털이 제일 잘 잡히고, 마우스는 무거워 거의 뜨지 않는다.
 */
export const CAT_ROD = { every: 1_200, reach: 9, wake: 0.34, again: 9_000, bored: 7, near: 0.9, far: 2.3, kid: 0.13, grab: [0.44, 0.64, 0.4], air: [0.08, 0.5, 0.34] } as const;

// ─── 고양이 우편(catMail.ts · 맡긴 사람의 PC 와, 가져다줄 때가 됐을 때 순서가 앞선 PC 가 정한다) ───

/**
 * 막 들어온 사람은 이만큼(ms) 기다린다(아무도 없는 사이에 때가 지났으면, 들어온 사람이 보는 앞에서 가져다준다) · 하던 일이 끝난 뒤 나서기까지(ms) · 쪽지가 손에서
 * 입으로, 입에서 책상으로 가는 시간(ms).
 */
export const CAT_MAIL = { settle: 20_000, pause: 1_500, fly: 500 } as const;

// ─── 책상 물건 ───

/** 고양이가 떨어뜨려 바닥에 있는 책상 물건은 이만큼까지, 한 번에는 이만큼까지. 잡동사니는 화면에 이만큼까지, 이만큼(ms) 지나면 사라진다. */
export const CAT_MESS = { cat: 12, once: 8, clutter: 24, clutterFor: 3 * CAT_MINUTE } as const;
/** 툭툭을 시작하기 이만큼(ms) 전에 떨어뜨릴 물건을 골라 알린다. */
export const CAT_TAP_AHEAD = 3_000;

// ─── 걸음 ───

/** 초당 칸: 걷기 · 달리기. 한 번에 뛰어오르는 높이(칸)와, 뛰는 동안 바닥에서 갈 수 있는 거리. */
export const CAT_GAIT = { walk: 1.6, run: 5.5, up: 2.3, across: 1.9 } as const;

/**
 * 안 던져지는 고양이(ms): 사람이 몸을 젖히고 · 내밀고 · 고양이가 얼굴에 달라붙어 있고 · 뛰어내린다. 그동안 사람은 앞이 안 보여 이만큼(칸)까지 좌우로
 * 허둥댄다. 뛰어내리기 시작하는 높이와, 내려서는 자리(그 사람의 옆으로 · 앞으로 몇 칸).
 */
export const CAT_CLING = { wind: 400, push: 200, stuck: 4_300, off: 420, sway: 0.5, up: 0.6, aside: 0.7, front: 0.3 } as const;

/** 단체 사진: 사진 모드를 켠 사람에게 다시 오기까지(ms)와, 와서 머무는 시간(초). */
export const CAT_POSE = { gap: 20_000, stay: 45 } as const;

// ─── 아기 고양이(kittenDay.ts · kittenPlay.ts) ───

/** 아기 고양이의 하루를 바꾸는 숫자(이 묶음과 kittenDay.ts)를 고치면 하나 올린다. 까만 고양이의 시간표는 그대로다. */
export const KITTEN_RULES = 1;
/** 초당 칸: 뒤뚱뒤뚱 · 허둥지둥. */
export const KITTEN_GAIT = { walk: 1.35, run: 3.2 } as const;
/**
 * 곁에 있다가 한 번 움직일 때마다의 몫: 딴 데로 새기 · 제자리에서 돌다 쓰러지기 · 까만 고양이에게 비비기 · 그냥 쓰러지기 · 폴짝 뛰기. 그리고 책상에서
 * 떨어지는 것에 놀라 넘어질 몫 · 불렀을 때 엉뚱한 데로 먼저 달려갈 몫.
 */
export const KITTEN_ODDS = { stray: 0.15, spin: 0.075, rub: 0.06, flop: 0.05, hop: 0.09, startle: 0.6, lost: 0.35 } as const;
/** 까만 고양이가 이만큼(ms) 넘게 더 몸을 말고 있을 때 이 높이(칸)까지의 자리에서만 등에 올라가 잔다. */
export const KITTEN_NEST = { least: 26_000, high: 0.6 } as const;
/** 헬리콥터: 이만큼(ms) 안에 누른 사람을 함께 세고, 사람 수마다 이 높이(칸)까지 떠오른다. 혼자 세 번 누르면 첫 높이다. */
export const KITTEN_HELI = { window: 3_000, high: [0.32, 1, 1.5, 1.9, 2.3] } as const;
/** 머리 위에 올라타는 하트의 수와, 타고 다닐 수 있는 가장 긴 시간(ms). */
export const KITTEN_RIDE = { stage: 4, most: 30 * CAT_MINUTE } as const;
