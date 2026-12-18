/**
 * 옆 패널의 크기 — '보통 ↔ 크게'와 손으로 끌어 맞춘 폭의 규칙(4차 4-3). 지금은 꾸미기 패널이 쓴다.
 * 여기는 수만 다룬다(DOM 을 모른다): 화면에 붙이는 일은 ui/OfficePanelSize.tsx 가, 이 PC 에 기억하는 일은 officePanelPrefs.ts 가 한다.
 *
 * 패널의 크기는 둘로 적는다: 크게 보는 중인지(wide)와 크게 볼 때의 폭(width — 손으로 끌어 맞춘 폭을 '크게'가 기억한다).
 * 보통일 때의 폭은 늘 그 패널의 보통 폭(base)이다. 크게 볼 때의 폭은 wideMin 부터 창이 주는 데까지다:
 *   - 가장 넓어도 사무실 화면 가로의 절반(무대가 절반은 남는다), 아무리 넓은 창에서도 OFFICE_PANEL_CAP.
 *   - 창이 좁아 절반이 wideMin 에 못 미치면 크게 볼 수 없다 — 그때는 보통 폭으로 보이고, 적어 둔 값은 건드리지 않는다
 *     (창을 다시 넓히면 크게 보던 대로 돌아온다).
 *   - 보통 폭과 wideMin 사이의 폭은 없다: 끌다가 그 사이에 놓으면 가까운 쪽에 붙는다. 그래서 '보통보다 넓다'와 '크게 본다'가
 *     늘 같은 말이고, 크게 볼 때는 칸 · 그림 · 글자가 함께 커진다(빈 곳만 늘어난 어중간한 모습이 없다).
 */

export interface OfficePanelSpec {
  /** 보통 폭(화면 점). office.css 에 적힌 그 패널의 폭과 같다. */
  base: number;
  /** 크게 볼 때의 가장 좁은 폭. */
  wideMin: number;
  /** '크게 보기'를 처음 눌렀을 때의 폭. */
  wideDefault: number;
}

export interface OfficePanelSize {
  /** 크게 보는 중인가. */
  wide: boolean;
  /** 크게 볼 때의 폭(화면 점). 보통으로 돌아가도 기억해 둔다. */
  width: number;
}

/** 패널이 크게 보는 동안 안의 것들이 어떻게 놓일지. */
export interface OfficePanelFit {
  /** 크게 보는 중: 글자 · 칸 · 견본 그림이 한 단계 커진다. */
  roomy: boolean;
  /** 네 개짜리 고르기 칸(도구 · 벽 재질)을 한 줄에 놓을 만큼 넓은가. */
  four: boolean;
  /** 도트 편집기의 그림판이 차지할 수 있는 가장 큰 크기(화면 점). */
  board: { w: number; h: number };
}

/** 아무리 넓은 창에서도 패널은 이보다 넓어지지 않는다. */
export const OFFICE_PANEL_CAP = 720;
/** 꾸미기 패널. 보통 300, 크게는 400 부터(처음에는 480 — 가구 견본이 한 줄에 셋, 바닥 무늬 견본이 한 줄에 셋 들어가는 폭). */
export const OFFICE_DECO_PANEL: OfficePanelSpec = { base: 300, wideMin: 400, wideDefault: 480 };
/** 꾸미기 패널이 도트 편집기로 바뀌어 있는 동안(그림을 그리는 중): 보통 폭이 380 이다(office.css 의 .office-deco--wide). 기억하는 값은 꾸미기 패널의 것 하나다. */
export const OFFICE_DECO_DRAW_PANEL: OfficePanelSpec = { base: 380, wideMin: 400, wideDefault: 480 };
/**
 * 내 캐릭터 패널(그림 · 옷장 / 동작 / 시선 — 세 탭이 한 폭). 보통 500 은 ui/office-animator.css 의 .office-char-panel 과 같다:
 * 시선 탭의 얼굴 칸이 14점으로 보이고(더 좁으면 11 · 9점 — ui/office-eyes.css) 동작 탭의 단추를 작게 줄이지 않는 폭이다.
 * 크게는 520 부터(처음에는 560). 기억하는 칸은 개인 설정의 officePanelSize.char 다(officePanelPrefs.ts).
 */
export const OFFICE_CHAR_PANEL: OfficePanelSpec = { base: 500, wideMin: 520, wideDefault: 560 };
/** 한 번도 바꾼 적이 없을 때의 크기. */
export const OFFICE_PANEL_SIZE_DEFAULT: OfficePanelSize = { wide: false, width: OFFICE_DECO_PANEL.wideDefault };

/** 네 개짜리 고르기 칸을 한 줄에 놓는 폭(한 칸에 '윤곽만 비쳐요'가 한 줄로 들어간다). */
export const OFFICE_PANEL_FOUR_MIN = 470;
/** 보통 크기일 때의 그림판(ui/OfficePixelPane.tsx 의 기본값과 같다). */
export const OFFICE_PANEL_BOARD = { w: 256, h: 384 } as const;
/** 크게 볼 때 그림판 옆으로 빠지는 폭: 패널의 안쪽 여백 · 스크롤 막대 · 그림판 테두리 · 색 견본 두 묶음. */
const BOARD_SIDE = 136;
const BOARD_MAX_W = 560, BOARD_MAX_H = 528;
/** 그림판의 위(머리 줄 · 도구 · 굵기 줄)와 아래 테두리가 차지하는 높이. 크게 볼 때 그림판은 사무실 화면의 세로에서 이만큼을 뺀 데까지 커진다. */
const BOARD_ABOVE = 170;

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/**
 * 읽어 온 값을 크기로. 모양이 틀리면 보통 크기(크게 볼 때의 폭은 처음 값), 폭이 수가 아니면 처음 값, 범위 밖의 폭은 끝값으로 읽는다.
 * wide 는 꼭 true 일 때만 크게다.
 */
export function parseOfficePanelSize(value: unknown, spec: OfficePanelSpec = OFFICE_DECO_PANEL): OfficePanelSize {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { wide: false, width: spec.wideDefault };
  const { wide, width } = value as { wide?: unknown; width?: unknown };
  return { wide: wide === true, width: finite(width) ? Math.min(OFFICE_PANEL_CAP, Math.max(spec.wideMin, Math.round(width))) : spec.wideDefault };
}

/** 사무실 화면의 가로(화면 점)에서 패널이 가질 수 있는 가장 큰 폭: 그 절반, 넓어도 OFFICE_PANEL_CAP. 가로를 아직 모르면(0 · 틀린 값) 상한만 본다. */
export function officePanelMaxWidth(viewWidth: number): number {
  if (!finite(viewWidth) || viewWidth <= 0) return OFFICE_PANEL_CAP;
  return Math.min(OFFICE_PANEL_CAP, Math.floor(viewWidth / 2));
}

/** 이 창에서 크게 볼 수 있는가. */
export function officePanelCanWiden(viewWidth: number, spec: OfficePanelSpec = OFFICE_DECO_PANEL): boolean {
  return officePanelMaxWidth(viewWidth) >= spec.wideMin;
}

/** 지금 보일 폭. 보통이거나 창이 좁아 크게 볼 수 없으면 보통 폭, 아니면 기억해 둔 폭을 창이 주는 데까지. */
export function officePanelWidth(size: OfficePanelSize, viewWidth: number, spec: OfficePanelSpec = OFFICE_DECO_PANEL): number {
  const max = officePanelMaxWidth(viewWidth);
  if (!size.wide || max < spec.wideMin) return spec.base;
  const width = finite(size.width) ? Math.round(size.width) : spec.wideDefault;
  return Math.max(spec.base, Math.min(max, Math.max(spec.wideMin, width)));
}

/** 손잡이를 누른 자리에서 이 거리(화면 점) 안의 움직임은 끌기로 치지 않는다 — 두 번 누르다 손이 흔들려도 기억한 폭이 그대로다. */
export const OFFICE_PANEL_GRIP_SLOP = 3;

/** 누른 자리에서 dx 만큼 움직였을 때 끌고 있는 것인가. 한 번 끌기가 됐으면(already) 누른 자리로 되돌아와도 끌기다. */
export function officePanelGripMoved(dx: number, already = false): boolean {
  return already || Math.abs(dx) > OFFICE_PANEL_GRIP_SLOP;
}

/**
 * 손잡이를 끌어 닿은 폭(끌기 시작한 폭 + 왼쪽으로 끈 거리)을 패널이 가질 폭으로. 보통 폭과 wideMin 의 한가운데보다 좁으면 보통 폭,
 * 넓으면 wideMin 부터 창이 주는 데까지다. 크게 볼 수 없는 창에서는 늘 보통 폭이다.
 */
export function officePanelDragWidth(reached: number, viewWidth: number, spec: OfficePanelSpec = OFFICE_DECO_PANEL): number {
  const max = officePanelMaxWidth(viewWidth);
  if (!finite(reached) || max < spec.wideMin || reached < (spec.base + spec.wideMin) / 2) return spec.base;
  return Math.max(spec.base, Math.min(max, Math.max(spec.wideMin, Math.round(reached))));
}

/** 끌어서 그 폭에 놓은 뒤의 크기: 보통 폭에 놓았으면 보통(크게 볼 때의 폭은 그대로 기억한다), 아니면 그 폭으로 크게. */
export function officePanelSizeDragged(size: OfficePanelSize, width: number, spec: OfficePanelSpec = OFFICE_DECO_PANEL): OfficePanelSize {
  return width > spec.base ? { wide: true, width } : { wide: false, width: size.width };
}

/** '크게 보기' 단추를 누른 뒤의 크기. 폭은 그대로 두고 켬 · 끔만 바꾼다. */
export function officePanelSizeToggled(size: OfficePanelSize): OfficePanelSize {
  return { wide: !size.wide, width: size.width };
}

/** 그 폭으로 보일 때 안의 것들이 어떻게 놓일지. viewHeight 는 사무실 화면의 세로(모르면 0 — 그림판의 상한만 본다). */
export function officePanelFit(width: number, spec: OfficePanelSpec = OFFICE_DECO_PANEL, viewHeight = 0): OfficePanelFit {
  const roomy = finite(width) && width > spec.base;
  if (!roomy) return { roomy: false, four: false, board: OFFICE_PANEL_BOARD };
  const w = Math.max(OFFICE_PANEL_BOARD.w, Math.min(BOARD_MAX_W, Math.round(width) - BOARD_SIDE));
  // 그림판의 세로는 가로와 같은 비율로 늘되, 패널을 내리지 않고 그림판이 다 보이는 데까지다(보통일 때보다 작아지지는 않는다).
  const tall = finite(viewHeight) && viewHeight > 0 ? Math.min(BOARD_MAX_H, Math.floor(viewHeight) - BOARD_ABOVE) : BOARD_MAX_H;
  return { roomy: true, four: width >= OFFICE_PANEL_FOUR_MIN, board: { w, h: Math.max(OFFICE_PANEL_BOARD.h, Math.min(tall, Math.round(w * 1.5))) } };
}

/** 그림판 위에 무엇이 더 놓일 때(타일을 그리는 동안의 '이어 붙인 모습') 그 높이만큼 줄인 그림판의 크기. 보통일 때의 세로보다 낮아지지는 않는다. */
export function officePanelBoardUnder(board: { w: number; h: number }, above: number): { w: number; h: number } {
  return above > 0 ? { w: board.w, h: Math.max(OFFICE_PANEL_BOARD.h, board.h - Math.ceil(above)) } : board;
}

/**
 * 견본 그림의 배율: 보통일 때의 배율에서 크게 볼 때는 한 단계 위의 정수 배로(2배 → 3배, 1배 → 2배, 절반으로 줄여 보이던 큰 그림은 1배).
 * 도트 그림은 정수 배로만 키운다 — 어중간한 배율은 점이 고르지 않게 보인다.
 */
export function officePanelThumbScale(normal: number, roomy: boolean): number {
  if (!roomy) return normal;
  return normal < 1 ? 1 : Math.floor(normal) + 1;
}
