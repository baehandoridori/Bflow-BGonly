/**
 * 내 캐릭터 그림과 직접 그린 그림의 자료 모양 — 메인(저장)과 화면(그리기)이 같이 쓴다. three 도 DOM 도 모른다.
 *
 * - 캐릭터: 서 있는 그림 네 장(앞 D · 뒤 U · 왼쪽 L · 오른쪽 R), 장마다 32×48점. 걷는 그림은 저장하지 않는다(계산으로 만든다).
 * - 직접 그린 그림: 가구처럼 놓는 도트 그림. 세워 두기(stand)와 바닥에 깔기(floor), 크기는 1×1 · 1×2 · 2×1 · 2×2칸이고
 *   한 칸은 32점이다. **종류와 크기는 id 에 적혀 있다**(`art-s12-3` = 세워 두기, 가로 1칸 × 세로 2칸, 3번). 그래서 배치의
 *   가구(OfficeProp.kind = 이 id)만 보고도 차지하는 칸을 안다 — 그림 파일을 읽지 못한 날에도 배치의 계산은 달라지지 않는다.
 * - 점은 빨강·초록·파랑·투명도 4바이트, 위에서 아래로. 파일에는 base64 글로 적는다. 길이가 규격과 정확히 같을 때만 받는다.
 *
 * 이 PC 에 저장하는 파일(1단계): 계정마다 office-art.<계정>.json 하나에 OfficeSavedArt 를 담는다. 배치 파일과 따로 둔다 —
 * 그림은 크고(60장이면 백만 자를 넘는다) 가구를 옮길 때마다 다시 쓸 까닭이 없다. 서버로 가는 때도 다르다(설계 6.3).
 *
 * src/shared 끼리는 서로 가져오지 않는다(메인의 빌드와 테스트가 확장자를 다르게 읽는다). officeLayout.ts 와 겹치는 값
 * (한 칸의 점 수, 파일 이름 규칙)은 여기 따로 적고 tests/officeArt.test.ts 가 둘이 같은지 본다.
 */

export const OFFICE_ART_VERSION = 1;
/** 한 칸의 도트 수. officeLayout.ts 의 OFFICE_TEXEL 과 같다. */
export const OFFICE_ART_TEXEL = 32;
export const OFFICE_AVATAR_W = 32;
export const OFFICE_AVATAR_H = 48;
export const OFFICE_AVATAR_POSES = ['D', 'U', 'L', 'R'] as const;
export type OfficeAvatarPose = typeof OFFICE_AVATAR_POSES[number];
/** 직접 그린 그림은 이만큼까지(설계 6.3). */
export const OFFICE_MAX_ARTS = 60;
/** '내 색'은 이만큼까지 모인다. */
export const OFFICE_MAX_MY_COLORS = 12;

/** stand: 화분처럼 서 있다(돌릴 수 없고 지나갈 수 없다). floor: 러그처럼 납작하게 깔린다(돌릴 수 있고 밟고 지나간다). */
export type OfficeArtKind = 'stand' | 'floor';

export interface OfficeArtShape {
  kind: OfficeArtKind;
  /** 가로 칸 수. */
  tw: 1 | 2;
  /** 세로 칸 수. 세워 두기에서는 높이, 바닥에 깔기에서는 깊이다. */
  th: 1 | 2;
  /** 그림의 점 수(칸 수 × 32). */
  w: number;
  h: number;
  /** 같은 종류·크기 안에서의 번호. */
  n: number;
}

const ART_ID = /^art-([sf])([12])([12])-([1-9][0-9]{0,5})$/;

/** id 에서 종류와 크기를 읽는다. 직접 그린 그림의 id 가 아니면 null. */
export function officeArtShape(id: unknown): OfficeArtShape | null {
  const match = typeof id === 'string' ? ART_ID.exec(id) : null;
  if (!match) return null;
  const tw = Number(match[2]) as 1 | 2, th = Number(match[3]) as 1 | 2;
  return { kind: match[1] === 's' ? 'stand' : 'floor', tw, th, w: tw * OFFICE_ART_TEXEL, h: th * OFFICE_ART_TEXEL, n: Number(match[4]) };
}

/** 종류·크기·번호로 id 를 만든다. 받을 수 없는 값이면 null. */
export function officeArtId(kind: OfficeArtKind, tw: number, th: number, n: number): string | null {
  const id = `art-${kind === 'stand' ? 's' : kind === 'floor' ? 'f' : '?'}${tw}${th}-${n}`;
  return officeArtShape(id) ? id : null;
}

// ─── base64 (점 자료를 글로) ───

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_BODY = /^[A-Za-z0-9+/]*$/;

/** bytes 바이트를 base64 로 적었을 때의 글자 수. */
export function officeBase64Length(bytes: number): number {
  return Math.ceil(bytes / 3) * 4;
}

export function officeBytesToBase64(bytes: ArrayLike<number>): string {
  const n = bytes.length, parts: string[] = [];
  let out = '';
  for (let i = 0; i < n; i += 3) {
    const a = bytes[i], b = i + 1 < n ? bytes[i + 1] : 0, c = i + 2 < n ? bytes[i + 2] : 0;
    out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)] + (i + 1 < n ? B64[((b & 15) << 2) | (c >> 6)] : '=') + (i + 2 < n ? B64[c & 63] : '=');
    if (out.length >= 8192) { parts.push(out); out = ''; }
  }
  parts.push(out);
  return parts.join('');
}

/** 글이 정확히 bytes 바이트를 적은 base64 인지(글자 수, 쓰는 글자, 끝의 채움 글자 수). */
export function isOfficeBase64Of(text: unknown, bytes: number): text is string {
  if (typeof text !== 'string' || text.length !== officeBase64Length(bytes)) return false;
  const pad = (3 - (bytes % 3)) % 3, body = text.length - pad;
  for (let i = body; i < text.length; i++) if (text[i] !== '=') return false;
  return B64_BODY.test(pad ? text.slice(0, body) : text);
}

/** base64 글을 정확히 bytes 바이트로 푼다. 길이나 글자가 어긋나면 null. */
export function officeBase64ToBytes(text: unknown, bytes: number): Uint8ClampedArray | null {
  if (!isOfficeBase64Of(text, bytes)) return null;
  const out = new Uint8ClampedArray(bytes), code = (i: number) => { const v = B64.indexOf(text[i]); return v < 0 ? 0 : v; };
  for (let i = 0, o = 0; i < text.length; i += 4) {
    const a = code(i), b = code(i + 1), c = code(i + 2), d = code(i + 3);
    if (o < bytes) out[o++] = (a << 2) | (b >> 4);
    if (o < bytes) out[o++] = ((b & 15) << 4) | (c >> 2);
    if (o < bytes) out[o++] = ((c & 3) << 6) | d;
  }
  return out;
}

// ─── 이 PC 에 저장하는 파일 ───

export type OfficeSavedAvatar = Record<OfficeAvatarPose, string>;

export interface OfficeSavedArtPiece {
  /** 종류·크기·번호가 적힌 id(officeArtShape). 배치의 가구가 이 이름을 kind 로 쓴다. */
  id: string;
  /** 점 자료(가로 × 세로 × 4바이트)의 base64. */
  data: string;
}

// 책상 위에 올리는 직접 그린 소품(3차 3-5): 16×16점의 작은 그림. 가구처럼 놓는 그림(arts)과 따로 둔다 — arts 에 새 모양의
// id 를 넣으면 옛 버전(v1.154.0 · v1.155.0)이 그림 파일을 통째로 거절한다. 이 칸은 옛 버전이 읽을 때 버릴 뿐이다.

/** 직접 그린 소품 한 장의 가로 · 세로 점 수(책상 위에서 반 칸 × 반 칸으로 선다). */
export const OFFICE_DESK_ART_SIZE = 16;
/** 직접 그린 소품은 이만큼까지. */
export const OFFICE_MAX_DESK_ARTS = 12;
const DESK_ART_ID = /^drawn-([1-9][0-9]{0,3})$/;

/** 직접 그린 소품의 id(`drawn-3`)에서 번호를 읽는다. 그 모양이 아니면 null. 내 책상의 소품(kind)이 이 id 를 쓴다. */
export function officeDeskArtNumber(id: unknown): number | null {
  const match = typeof id === 'string' ? DESK_ART_ID.exec(id) : null;
  return match ? Number(match[1]) : null;
}

/** 번호로 직접 그린 소품의 id 를 만든다. 받을 수 없는 번호면 null. */
export function officeDeskArtId(n: number): string | null {
  const id = `drawn-${n}`;
  return officeDeskArtNumber(id) === n ? id : null;
}

export interface OfficeSavedDeskArt {
  /** `drawn-번호`. 내 책상의 소품이 이 이름을 kind 로 쓴다. */
  id: string;
  /** 점 자료(16 × 16 × 4바이트)의 base64. */
  data: string;
}

/**
 * 모르는 값을 직접 그린 소품 목록으로 읽는다. **틀려도 파일을 버리지 않는다**: 모양이 틀린 것(id · 글자 수 · 겹친 id)은 그것만 빼고,
 * 한도를 넘는 것은 앞에서부터 한도까지만. 남는 것이 없으면 undefined(칸 자체를 두지 않는다).
 */
export function parseOfficeDeskArts(value: unknown): OfficeSavedDeskArt[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: OfficeSavedDeskArt[] = [], seen = new Set<string>(), bytes = OFFICE_DESK_ART_SIZE * OFFICE_DESK_ART_SIZE * 4;
  for (const item of value) {
    if (out.length >= OFFICE_MAX_DESK_ARTS) break;
    if (!isRecord(item) || officeDeskArtNumber(item.id) === null || seen.has(item.id as string) || !isOfficeBase64Of(item.data, bytes)) continue;
    seen.add(item.id as string);
    out.push({ id: item.id as string, data: item.data });
  }
  return out.length > 0 ? out : undefined;
}

export interface OfficeSavedArt {
  version: typeof OFFICE_ART_VERSION;
  /** 내 캐릭터의 서 있는 그림 네 장. 한 번도 고치지 않았으면 null(기본 캐릭터). */
  avatar: OfficeSavedAvatar | null;
  arts: OfficeSavedArtPiece[];
  /** 내 색(#rrggbb, 가장 최근에 쓴 색이 앞). */
  colors: string[];
  /** 내 방구 색(#rrggbb). 고른 적이 없으면 이 칸이 없다(기본 색). */
  gas?: string;
  /** 책상 위에 올리는 직접 그린 소품. 하나도 없으면 이 칸이 없다. */
  deskArts?: OfficeSavedDeskArt[];
}

/** maxChars: 파일 한 개의 글자 수 상한. 2×2칸 그림 60장과 캐릭터를 꽉 채우면 135만 자쯤이다. */
export const OFFICE_SAVED_ART = { version: OFFICE_ART_VERSION, maxChars: 2_000_000 } as const;
export const OFFICE_SAVED_ART_REFUSAL = {
  shape: '저장할 그림의 모양이 올바르지 않아요.',
  size: '저장할 그림이 너무 커요.',
} as const;

const HEX = /^#[0-9a-f]{6}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 모르는 값을 그림 파일로 읽는다. 모양이 조금이라도 어긋나면 null(호출하는 쪽이 기본 캐릭터와 빈 목록으로 시작한다).
 * 아는 칸만 새 객체로 옮겨 담는다. 그림마다 글자 수가 그 id 의 크기와 정확히 같아야 한다.
 */
export function parseOfficeSavedArt(value: unknown): OfficeSavedArt | null {
  if (!isRecord(value) || value.version !== OFFICE_SAVED_ART.version) return null;
  let avatar: OfficeSavedAvatar | null = null;
  if (value.avatar !== null) {
    const from = value.avatar;
    if (!isRecord(from)) return null;
    const bytes = OFFICE_AVATAR_W * OFFICE_AVATAR_H * 4, { D, U, L, R } = from;
    if (!isOfficeBase64Of(D, bytes) || !isOfficeBase64Of(U, bytes) || !isOfficeBase64Of(L, bytes) || !isOfficeBase64Of(R, bytes)) return null;
    avatar = { D, U, L, R };
  }
  if (!Array.isArray(value.arts) || value.arts.length > OFFICE_MAX_ARTS) return null;
  const arts: OfficeSavedArtPiece[] = [], seen = new Set<string>();
  for (const item of value.arts) {
    if (!isRecord(item)) return null;
    const shape = officeArtShape(item.id), id = item.id as string;
    if (!shape || seen.has(id) || !isOfficeBase64Of(item.data, shape.w * shape.h * 4)) return null;
    seen.add(id);
    arts.push({ id, data: item.data });
  }
  if (!Array.isArray(value.colors) || value.colors.length > OFFICE_MAX_MY_COLORS) return null;
  const colors: string[] = [];
  for (const hex of value.colors) {
    if (typeof hex !== 'string' || !HEX.test(hex) || colors.includes(hex)) return null;
    colors.push(hex);
  }
  // 칸의 순서는 늘 같다(version · avatar · arts · colors · gas · deskArts). 없어도 되는 칸은 없으면 두지 않는다 — 예전 파일을
  // 읽고 다시 쓴 글이 글자 하나 다르지 않게.
  const saved: OfficeSavedArt = { version: OFFICE_SAVED_ART.version, avatar, arts, colors };
  if (value.gas !== undefined) {
    if (typeof value.gas !== 'string' || !HEX.test(value.gas)) return null;
    saved.gas = value.gas;
  }
  const deskArts = parseOfficeDeskArts(value.deskArts);
  if (deskArts) saved.deskArts = deskArts;
  return saved;
}

/** 저장해도 되는 값인지. 되면 null, 안 되면 까닭. */
export function officeSavedArtProblem(value: unknown): string | null {
  const parsed = parseOfficeSavedArt(value);
  if (!parsed) return OFFICE_SAVED_ART_REFUSAL.shape;
  return JSON.stringify(parsed).length > OFFICE_SAVED_ART.maxChars ? OFFICE_SAVED_ART_REFUSAL.size : null;
}

/** 한 계정의 파일 이름. 규칙은 배치 파일(officeLayoutFileName)과 같다: 소문자·숫자·-·_ 밖의 글자가 든 id 는 UTF-8 16진수로. */
export function officeArtFileName(userId: string): string {
  const name = /^[a-z0-9_-]{1,64}$/.test(userId) ? userId : '=' + Array.from(new TextEncoder().encode(userId), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `office-art.${name}.json`;
}
