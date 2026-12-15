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
  /** 점 자료(가로 × 세로 × 4바이트)의 base64. 앞면이다. */
  data: string;
  /**
   * 세워 두기(art-s…)만: 그림의 오른쪽에서 본 모습(왼쪽에서 보면 좌우를 뒤집어 그린다). 글의 모양과 길이는 data 와 정확히 같다(v1.164.0).
   * 없으면 그쪽에서도 앞면이 보인다. 옛 버전은 이 칸을 모르고 버리고 읽는다.
   */
  side?: string;
  /** 세워 두기만: 뒤에서 본 모습. 모양 · 없을 때는 side 와 같다. */
  back?: string;
}

/** 세운 그림의 옆면 · 뒷면 칸의 이름(그림 한 장에 적는 차례 그대로). */
export const OFFICE_ART_FACES = ['side', 'back'] as const;
export type OfficeArtFaceName = typeof OFFICE_ART_FACES[number];

/**
 * 그림 한 장(arts 의 원소)에서 옆면 · 뒷면 칸을 읽는다. 세워 두기이고 글이 data 와 같은 길이 · 모양일 때만 그 칸을 둔다 — 틀린 칸은 그것만 버리고,
 * 바닥에 깔기 그림에 붙은 칸도 버린다(그림은 그대로 산다). 이 PC 의 그림 파일 · 서버의 답 · 서버로 보내는 저장이 모두 이것으로 읽는다.
 */
export function officeArtFaces(item: unknown): Partial<Record<OfficeArtFaceName, string>> {
  const shape = isRecord(item) ? officeArtShape(item.id) : null;
  if (!shape || shape.kind !== 'stand') return {};
  const bytes = shape.w * shape.h * 4, from = item as Record<string, unknown>, out: Partial<Record<OfficeArtFaceName, string>> = {};
  for (const face of OFFICE_ART_FACES) if (isOfficeBase64Of(from[face], bytes)) out[face] = from[face] as string;
  return out;
}

/** 서버에 보내는 그림 한 장(배치 저장 · 손님 묶음). 세워 두기는 side · back 칸이 늘 있고 없는 면은 null, 바닥 그림에는 그 칸이 없다. */
export type OfficeArtOut = { id: string; data: string } | { id: string; data: string; side: string | null; back: string | null };

/**
 * 그림 한 장을 서버에 보낼 모양으로(v1.164.0 — 메인이 보내기 바로 앞에 쓴다). 옆면 · 뒷면은 officeArtFaces 로 보고, 글로 왔는데 그것이 버린 칸
 * (다른 길이 · 바닥 그림의 칸 · 글이 아닌 값)이 있으면 null 이다 — 틀린 칸을 말없이 빼고 보내면 이 PC 와 서버의 그림이 말없이 달라진다.
 * null 로 온 칸은 없는 면이다. 세워 두기는 side · back 칸을 늘 싣는다(없는 면은 null): 칸이 없으면 서버는 옛 앱(v1.163.0)의 저장으로 보고
 * 앞면이 그대로일 때 면을 남긴다(DEVLOG/migrations/2026-12-18-office-guest-art.sql) — 새 앱이 지운 면이 남으면 안 된다. 바닥 그림에는 싣지 않는다.
 */
export function officeArtOut(value: unknown): OfficeArtOut | null {
  const shape = isRecord(value) ? officeArtShape(value.id) : null;
  if (!shape || !isOfficeBase64Of((value as { data?: unknown }).data, shape.w * shape.h * 4)) return null;
  const { id, data } = value as { id: string; data: string }, from = value as Record<string, unknown>, faces = officeArtFaces(value);
  if (OFFICE_ART_FACES.some((face) => from[face] !== undefined && from[face] !== null && faces[face] === undefined)) return null;
  return shape.kind === 'stand' ? { id, data, side: faces.side ?? null, back: faces.back ?? null } : { id, data };
}

// 책상 위에 올리는 직접 그린 소품(3차 3-5): 16×16점의 작은 그림. 가구처럼 놓는 그림(arts)과 따로 둔다 — arts 에 새 모양의
// id 를 넣으면 옛 버전(v1.156.0 까지)이 그림 파일을 통째로 거절한다. 이 칸은 옛 버전이 읽을 때 버릴 뿐이다.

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
  /** 점 자료(16 × 16 × 4바이트)의 base64. 또렷한 그림(fine)이 있으면 그것을 줄인 것이다 — 옛 버전은 이것만 읽고 이것을 그린다. */
  data: string;
  /** 또렷한 그림(64 × 64 또는 128 × 128점, 아래의 officeDeskFinePack). 16점으로 그린 소품에는 없다. */
  fine?: string;
}

// ─── 소품의 또렷한 그림(v1.161.0) ───
//
// 색 표 255칸(빨강 · 초록 · 파랑 3바이트씩, 안 쓰는 칸은 0) 다음에 점마다 1바이트(0 은 빈 점, n 은 색 표의 n 번째), 위에서 아래로.
// 그 바이트들의 base64 다. 글자 수가 크기마다 하나로 정해져 있어(6,484 · 22,868자) 크기를 따로 적지 않는다 — 서버도 길이만 본다.
// 반투명은 없다: 투명도가 절반을 넘는 점만 칠한 점이다(장면의 세운 그림이 그렇게 그린다).

/** 또렷한 소품의 한 변(점): 손으로 그리는 판과, 넣은 그림(사진 · 파일). */
export const OFFICE_DESK_FINE_DRAW = 64;
export const OFFICE_DESK_FINE_PHOTO = 128;
/** 한 장이 쓸 수 있는 색의 수. */
export const OFFICE_DESK_FINE_COLORS = 255;

const FINE_SIZES = [OFFICE_DESK_FINE_DRAW, OFFICE_DESK_FINE_PHOTO] as const;
const indexedBytes = (w: number, h: number) => OFFICE_DESK_FINE_COLORS * 3 + w * h;

/** w × h 점의 자료를 '색 표 + 점마다 1바이트'의 글로 적는다(또렷한 소품과 모니터 낙서가 같이 쓴다). 크기가 다르거나 색이 255가지를 넘으면 null. */
function packIndexed(w: number, h: number, data: ArrayLike<number>): string | null {
  if (data.length !== w * h * 4) return null;
  const out = new Uint8Array(indexedBytes(w, h)), colors = new Map<number, number>(), body = OFFICE_DESK_FINE_COLORS * 3;
  for (let i = 0; i < w * h; i++) {
    if (data[i * 4 + 3] < 128) continue;
    const rgb = (data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2];
    let n = colors.get(rgb);
    if (n === undefined) {
      n = colors.size + 1;
      if (n > OFFICE_DESK_FINE_COLORS) return null;
      colors.set(rgb, n);
      out[(n - 1) * 3] = rgb >> 16; out[(n - 1) * 3 + 1] = (rgb >> 8) & 255; out[(n - 1) * 3 + 2] = rgb & 255;
    }
    out[body + i] = n;
  }
  return officeBytesToBase64(out);
}

/** 그 글을 점 자료로 푼다(빈 점은 넷 다 0). 길이나 글자가 어긋나면 null. */
function unpackIndexed(text: unknown, w: number, h: number): Uint8ClampedArray | null {
  const bytes = officeBase64ToBytes(text, indexedBytes(w, h));
  if (!bytes) return null;
  const data = new Uint8ClampedArray(w * h * 4), body = OFFICE_DESK_FINE_COLORS * 3;
  for (let i = 0; i < w * h; i++) {
    const n = bytes[body + i];
    if (n === 0) continue;
    data[i * 4] = bytes[(n - 1) * 3]; data[i * 4 + 1] = bytes[(n - 1) * 3 + 1]; data[i * 4 + 2] = bytes[(n - 1) * 3 + 2]; data[i * 4 + 3] = 255;
  }
  return data;
}

/** 또렷한 그림을 적은 글의 한 변(64 · 128). 그 모양이 아니면 null. */
export function officeDeskFineSize(text: unknown): 64 | 128 | null {
  return FINE_SIZES.find((size) => isOfficeBase64Of(text, indexedBytes(size, size))) ?? null;
}

/** 점 자료(한 변 64 또는 128, 4바이트씩)를 글로 적는다. 크기가 다르거나 색이 255가지를 넘으면 null(부르는 쪽이 먼저 색을 줄인다). */
export function officeDeskFinePack(px: { w: number; h: number; data: ArrayLike<number> }): string | null {
  return px.w === px.h && FINE_SIZES.some((size) => size === px.w) ? packIndexed(px.w, px.h, px.data) : null;
}

/** 또렷한 그림의 글을 점 자료로 푼다(빈 점은 넷 다 0). 모양이 어긋나면 null. */
export function officeDeskFineUnpack(text: unknown): { w: number; h: number; data: Uint8ClampedArray } | null {
  const size = officeDeskFineSize(text), data = size && unpackIndexed(text, size, size);
  return size && data ? { w: size, h: size, data } : null;
}

/** 또렷한 그림을 16 × 16점으로 줄인다(옛 버전이 그릴 것). 네모마다 칠한 점이 절반은 되어야 칠하고, 색은 칠한 점들의 평균이다. */
export function officeDeskFineSmall(px: { w: number; h: number; data: ArrayLike<number> }): Uint8ClampedArray {
  const n = OFFICE_DESK_ART_SIZE, step = px.w / n, out = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let r = 0, g = 0, b = 0, on = 0;
    for (let dy = 0; dy < step; dy++) for (let dx = 0; dx < step; dx++) {
      const i = ((y * step + dy) * px.w + x * step + dx) * 4;
      if (px.data[i + 3] < 128) continue;
      r += px.data[i]; g += px.data[i + 1]; b += px.data[i + 2]; on++;
    }
    if (on * 2 < step * step) continue;
    const o = (y * n + x) * 4;
    out[o] = Math.round(r / on); out[o + 1] = Math.round(g / on); out[o + 2] = Math.round(b / on); out[o + 3] = 255;
  }
  return out;
}

// ─── 모니터 낙서(v1.162.0) ───

/** 남의 모니터에 그리는 낙서의 점 수(한솔: '64점의 두 배'). 글의 모양은 소품의 또렷한 그림과 같다: 색 표 255칸 + 점마다 1바이트. v1.163.0 부터는 옛 앱이 읽을 판이다(아래의 또렷한 판을 줄인 것). */
export const OFFICE_DOODLE_W = 128, OFFICE_DOODLE_H = 72;
/** 그 글의 길이. (765 + 128×72) 바이트 = 13,308자, 채움 글자 없음. 서버도 이 수만 본다. */
export const OFFICE_DOODLE_CHARS = 13_308;

export const isOfficeDoodle = (text: unknown): text is string => isOfficeBase64Of(text, indexedBytes(OFFICE_DOODLE_W, OFFICE_DOODLE_H));

/** 점 자료 → 글. 크기가 다르거나 색이 255가지를 넘으면 null(부르는 쪽이 domain/officeDeskPicture.ts 의 officeDeskFewColors 로 먼저 줄인다). */
export function officeDoodlePack(px: { w: number; h: number; data: ArrayLike<number> }): string | null {
  return px.w === OFFICE_DOODLE_W && px.h === OFFICE_DOODLE_H ? packIndexed(px.w, px.h, px.data) : null;
}

/** 글 → 점 자료(빈 점은 넷 다 0). 어긋나면 null. */
export function officeDoodleUnpack(text: unknown): { w: number; h: number; data: Uint8ClampedArray } | null {
  const data = unpackIndexed(text, OFFICE_DOODLE_W, OFFICE_DOODLE_H);
  return data && { w: OFFICE_DOODLE_W, h: OFFICE_DOODLE_H, data };
}

// ─── 모니터 낙서의 또렷한 판(v1.163.0) ───
//
// 그리는 판은 256 × 144점이다(한솔: '낙서장도 지금 크기의 두 배'). 글의 모양은 같다(색 표 255칸 + 점마다 1바이트, 50,172자, 채움 글자 없음).
// 서버와 파일에는 옛 앱(v1.162.0)이 읽는 128 × 72 의 `data` 를 그대로 두고 옆에 `fine` 을 함께 적는다(또렷한 소품 v1.161.0 과 같은 방식).
// `data` 는 `fine` 을 줄인 것이다(officeDoodleSmall). 옛 앱이 그린 낙서(fine 없음)는 128 × 72 를 두 배로 키워 보인다(officeDoodleLarge).

export const OFFICE_DOODLE_FINE_W = 256, OFFICE_DOODLE_FINE_H = 144;
/** 또렷한 판의 글의 길이. (765 + 256×144) 바이트 = 37,629바이트 = 50,172자, 채움 글자 없음. 서버도 이 수만 본다. */
export const OFFICE_DOODLE_FINE_CHARS = 50_172;

export const isOfficeDoodleFine = (text: unknown): text is string => isOfficeBase64Of(text, indexedBytes(OFFICE_DOODLE_FINE_W, OFFICE_DOODLE_FINE_H));

/** 또렷한 판의 점 자료 → 글. 크기가 다르거나 색이 255가지를 넘으면 null. */
export function officeDoodleFinePack(px: { w: number; h: number; data: ArrayLike<number> }): string | null {
  return px.w === OFFICE_DOODLE_FINE_W && px.h === OFFICE_DOODLE_FINE_H ? packIndexed(px.w, px.h, px.data) : null;
}

/** 또렷한 판의 글 → 점 자료(빈 점은 넷 다 0). 어긋나면 null. */
export function officeDoodleFineUnpack(text: unknown): { w: number; h: number; data: Uint8ClampedArray } | null {
  const data = unpackIndexed(text, OFFICE_DOODLE_FINE_W, OFFICE_DOODLE_FINE_H);
  return data && { w: OFFICE_DOODLE_FINE_W, h: OFFICE_DOODLE_FINE_H, data };
}

/**
 * 또렷한 판(256 × 144)을 옛 앱이 그릴 128 × 72 로 줄인다. 네 점마다 칠한 점이 절반(둘)은 되어야 칠하고(officeDeskFineSmall 과 같은 문턱),
 * 색은 평균이 아니라 칠한 점들 가운데 가장 많은 색이다 — 새 색을 만들지 않아야 줄인 그림도 색 표 255칸에 든다(같은 수면 먼저 나온 색).
 */
export function officeDoodleSmall(px: { w: number; h: number; data: ArrayLike<number> }): { w: number; h: number; data: Uint8ClampedArray } {
  const w = OFFICE_DOODLE_W, h = OFFICE_DOODLE_H, out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const seen: number[] = [], counts: number[] = [];
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const i = ((y * 2 + dy) * px.w + x * 2 + dx) * 4;
      if (px.data[i + 3] < 128) continue;
      const rgb = (px.data[i] << 16) | (px.data[i + 1] << 8) | px.data[i + 2], at = seen.indexOf(rgb);
      if (at < 0) { seen.push(rgb); counts.push(1); } else counts[at]++;
    }
    if (counts.reduce((sum, n) => sum + n, 0) < 2) continue;
    let best = 0;
    for (let k = 1; k < seen.length; k++) if (counts[k] > counts[best]) best = k;
    const o = (y * w + x) * 4;
    out[o] = seen[best] >> 16; out[o + 1] = (seen[best] >> 8) & 255; out[o + 2] = seen[best] & 255; out[o + 3] = 255;
  }
  return { w, h, data: out };
}

/** 옛 판(128 × 72)을 또렷한 판(256 × 144)으로 키운다(점 하나가 네 점). 옛 앱이 그린 낙서를 새 판에서 보고 이어 그릴 때 쓴다. */
export function officeDoodleLarge(px: { w: number; h: number; data: ArrayLike<number> }): { w: number; h: number; data: Uint8ClampedArray } {
  const w = OFFICE_DOODLE_FINE_W, h = OFFICE_DOODLE_FINE_H, out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const from = ((y >> 1) * px.w + (x >> 1)) * 4, to = (y * w + x) * 4;
    for (let k = 0; k < 4; k++) out[to + k] = px.data[from + k];
  }
  return { w, h, data: out };
}

/**
 * 모르는 값을 직접 그린 소품 목록으로 읽는다. **틀려도 파일을 버리지 않는다**: 모양이 틀린 것(id · 글자 수 · 겹친 id)은 그것만 빼고,
 * 한도를 넘는 것은 앞에서부터 한도까지만. 남는 것이 없으면 undefined(칸 자체를 두지 않는다). 또렷한 그림만 틀렸으면 그것만 뺀다
 * (16점 그림으로 남는다).
 */
export function parseOfficeDeskArts(value: unknown): OfficeSavedDeskArt[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: OfficeSavedDeskArt[] = [], seen = new Set<string>(), bytes = OFFICE_DESK_ART_SIZE * OFFICE_DESK_ART_SIZE * 4;
  for (const item of value) {
    if (out.length >= OFFICE_MAX_DESK_ARTS) break;
    if (!isRecord(item) || officeDeskArtNumber(item.id) === null || seen.has(item.id as string) || !isOfficeBase64Of(item.data, bytes)) continue;
    seen.add(item.id as string);
    out.push({ id: item.id as string, data: item.data, ...(officeDeskFineSize(item.fine) ? { fine: item.fine as string } : {}) });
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

/**
 * maxChars: 저장할 때 보는 파일 한 개의 글자 수 상한(읽을 때는 보지 않는다 — 옛 버전도 그렇다). 2×2칸 그림 60장과 캐릭터를 꽉 채우면 135만 자쯤이고,
 * v1.164.0 부터 세운 그림마다 옆면 · 뒷면이 붙으면 그 세 배(약 400만 자)에 책상 소품까지 더해 430만 자쯤이다. 옛 버전(200만 자)이 이 파일을
 * 다시 쓸 때는 옆면 · 뒷면을 버리고 쓰므로 그 상한 안에 든다.
 */
export const OFFICE_SAVED_ART = { version: OFFICE_ART_VERSION, maxChars: 5_000_000 } as const;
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
    // 옆면 · 뒷면(v1.164.0)은 없어도 되는 칸이다: 틀린 칸만 버린다(그림과 파일은 그대로 산다). 칸의 차례는 id · data · side · back.
    arts.push({ id, data: item.data, ...officeArtFaces(item) });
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
