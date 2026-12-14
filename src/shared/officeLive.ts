/**
 * 사무실의 실시간 통로(걷기 방송과 프레즌스)의 규격 — 메인(채널)과 화면(그리기)이 같이 쓴다. 다른 파일을 가져오지 않는다.
 * 지금은 모양과 상수만 있다. 검사 · 예산 · 사람 목록 만들기는 실시간 통로를 만드는 조각이 여기에 채운다.
 *
 * - 채널은 `bflow-office-<방 이름>` 이고 사무실을 보고 있는 앱만 붙는다. 누가 보고 있나는 프레즌스, 움직임은 방송 `m` 이다.
 * - 계정 id 는 프레즌스(hello)에만 싣고, 움직임에는 이번 접속의 이름 s 만 싣는다. 이름 · 글 · 편집 중인 씬은 어디에도 싣지 않는다.
 * - 남의 상태를 대신 말하는 묶음 메시지는 두지 않는다(거짓 메시지 하나로 모두를 멈춰 세울 수 없게).
 */

/** 메시지의 버전. 다르면 서로 안 보일 뿐이다 — 종류를 더할 때는 올리지 않고 새 k 를 쓴다. */
export const OFFICE_LIVE_V = 1;

/** 보는 쪽. D 앞(남) · U 뒤(북) · L 왼쪽(서) · R 오른쪽(동) — officeLayout.ts 의 OfficeFacing 과 같다. */
export type OfficeDir = 'D' | 'U' | 'L' | 'R';

/** 프레즌스에 한 번 올리는 것: 누구이고(u = 계정 id) 지금 어디에 있나. c 는 앉은 자리 id. */
export interface OfficeLiveHello { v: 1; u: string; x: number; z: number; d: OfficeDir; c?: string }

/** 한 사람의 '지금 전부'. 앞의 것을 놓쳐도 이것 하나로 맞는다. 좌표는 소수 둘째 자리까지. 방송에는 { ...move, s } 로 나간다. */
export type OfficeLiveMove = { v: 1; x: number; z: number } & (
  | { k: 'g'; i: [number, number] }            // 이 방향으로 가는 중(세계 방향, 각 축 -1·0·1)
  | { k: 'p'; t: [number, number] }            // 누른 곳으로 가는 중
  | { k: 's'; d: OfficeDir }                   // 섰다
  | { k: 'c'; d: OfficeDir; p: string });      // 앉았다(p = 앉는 자리 id)

/** 지금 사무실을 보고 있는 사람 하나. s 는 이번 접속의 이름(영문 · 숫자 8자), u 는 계정 id. 같은 사람이 두 PC 로 들어오면 둘이다. */
export interface OfficeLivePerson { s: string; u: string; at: OfficeLiveMove }

/** 메인 → 사무실을 보고 있는 화면 하나. */
export type OfficeLiveEvent =
  | { t: 'status'; on: boolean; pace: 'normal' | 'slow' | 'spent' }
  | { t: 'here'; people: OfficeLivePerson[] }                  // 나를 뺀 전부. 프레즌스나 명단이 바뀔 때마다
  | { t: 'move'; s: string; move: OfficeLiveMove }
  | { t: 'signal'; what: 'scene' | 'chat' }                    // 내용 없는 서버 신호 — 받은 쪽이 다시 읽는다
  | { t: 'online'; ids: string[] };                            // 앱을 켜 둔 사람(명단과 겹치는 계정 id)

/** 한솔만 보는 시험 계기. 이 PC 가 세어 본 값이다(전체의 정확한 값은 Supabase 사용량 화면에 있다). */
export interface OfficeLiveMeter {
  on: boolean; pace: 'normal' | 'slow' | 'spent';
  /** 지금 보고 있는 사람(계정 id, 나 포함). */
  here: string[];
  /** 세는 날(한국 날짜). billed 는 과금 환산(보낸 1건 = 1 + 다른 사람 수), budget 은 그 하루 몫. */
  day: string; sent: number; received: number; billed: number; budget: number;
  /** 오늘 이 PC 가 사무실 때문에 서버에 부른 횟수와 그 하루 몫. */
  requests: number; requestBudget: number;
}
