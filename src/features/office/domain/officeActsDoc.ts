/**
 * 옷 한 벌의 액팅 문서 — 이 PC 의 파일 · 계정 · 동료에게 가는 글이 모두 이 모양이다.
 *
 *   { v: 1, at, name?, base: { D, U, L, R }, marks: [...], drawn: [...],
 *     acts: { "<행동>": { on, length, auto?, tracks: { D, U, L, R }, face?, gear?, place?, start?, end? } },
 *     heads?: { D, U, L, R }, images: [...] }
 *
 * - tracks 의 한 방향은 { 칸: 그림 번호 | null }(null 은 빈 키, 없는 칸은 앞 그림을 유지). start · end 는 { length, tracks } 토막이다(앉아 있기 · 담배).
 * - v1.191.0 부터(없어도 되는 칸): face · gear 는 { 칸: 글자 }(표정 줄 · 쓰는 것 줄), place 는 방향마다 { 칸: [x, y] | null }(손으로 맞춘 머리의 자리 —
 *   그 칸의 키 그림에 붙는다), heads 는 이 옷에서 고친 머리 상자 { x, y, w, h }다(domain/officeHead.ts). 토막에도 face · gear · place 가 있을 수 있다.
 * - images 는 64×64 그림의 묶은 글(domain/officeAnimationCodec.ts)이고 같은 그림은 한 번만 적는다. base 는 32×48 — 이 벌의 색이 맞춰진 서 있는 그림.
 * - marks 는 이 벌을 쓰는 옷(그림 네 장)의 표식들. at 은 이 PC 에서 마지막으로 고친 때.
 * - acts 에는 앞의 열두 칸 줄(v1.187.0 이 알던 것)의 행동을 늘 적고, 그 뒤에 더한 행동은 손댄 것만 적는다 — 아무것도 더 그리지 않았으면
 *   v1.187.0 이 적은 글과 글자까지 같아, 새 앱으로 바꿨다고 모두가 벌을 다시 올리지 않는다.
 * - drawn 은 직접 그린 행동의 이름들(손대지 않은 예시 · 숨쉬기는 빼고). 그림을 풀지 않고도 '그린 것이 있는 벌인지' 알게 적을 때마다 센다.
 *
 * **모르는 것은 버리지 않는다**: 모르는 행동 · 칸은 읽은 그대로 들고 있다가 다시 적는다(새 버전이 더한 것을 옛 버전이 지우지 않게).
 * 그림 번호는 적을 때마다 새로 매기므로 **그림 번호를 적는 자리는 tracks 와 start · end 의 tracks 뿐이다** — 다른 자리에 적으려면 v 를 올린다.
 * v 가 더 큰 글은 더 새 앱의 것이라 건드리지 않는다. v 를 올리면 OFFICE_ACTS_READS 도 올린다 — 전에 읽지 못해 넘긴 글을 계정에서 다시 받는다.
 */
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import { OFFICE_CLIPS, OFFICE_KEPT_CLIPS, officeClipsOf } from './officeActs.ts';
import { decodeOfficeAnimation, officeFreshSlots, officeHandDrawn, OFFICE_ANIMATION_MAX, OFFICE_ROWS } from './officeAnimation.ts';
import type { OfficeAnimationRow, OfficeAnimationSlot, OfficeAnimationTrack, OfficeHeadPlace } from './officeAnimation.ts';
import type { OfficeHeadBox, OfficeHeads } from './officeHead.ts';
import { packOfficePixels, unpackOfficePixels } from './officeAnimationCodec.ts';
import type { OfficePixels } from './officePixels.ts';
import { OFFICE_FACINGS, OFFICE_SPRITE_H, OFFICE_SPRITE_W } from './officeSprite.ts';
import type { OfficeArt } from './officeSprite.ts';
import { OFFICE_WIDE } from './officeWide.ts';
import { isOfficeGearState, isOfficeWearId } from '../../../shared/officeActs.ts';

/** 이 앱이 읽는 문서의 형식(v). */
export const OFFICE_ACTS_READS = 1;
type Bag = Record<string, unknown>;
type Tracks = Record<OfficeFacing, OfficeAnimationTrack>;
/** 행동 하나의 한 토막. rest: 이 버전이 모르는 칸. */
interface Part { length: number; tracks: Tracks; rest: Bag }
interface Act extends Part { on: boolean; auto: boolean; start: Part | null; end: Part | null }

export interface OfficeActsDoc {
  at: string | null;
  /** 옷장의 이름(사람이 알아보게 적어 둔다 — 벌을 찾는 데는 쓰지 않는다). */
  name: string;
  base: OfficeArt | null;
  marks: string[];
  /** 아는 행동들(OFFICE_CLIPS 의 차례). */
  slots: OfficeAnimationSlot[];
  /** 이 옷에서 고친 머리 상자(고치지 않은 방향은 없다 — 그림에서 어림한다). */
  heads: OfficeHeads;
  /** 이 버전이 모르는 행동과, 아는 행동의 모르는 칸, 문서의 모르는 칸 — 그대로 다시 적는다. */
  others: Record<string, Act>;
  rests: Record<string, Bag>;
  /** 아는 행동에 붙은, 이 버전이 모르는 토막(앉아 있기 · 담배 말고 다른 행동의 시작 · 끝). */
  parts: Record<string, { start: Part | null; end: Part | null }>;
  rest: Bag;
}
export const officeActsDoc = (base: OfficeArt | null, slots = officeFreshSlots(), marks: string[] = [], name = ''): OfficeActsDoc =>
  ({ at: null, name, base, marks, slots, heads: {}, others: {}, rests: {}, parts: {}, rest: {} });

const isRecord = (value: unknown): value is Bag => typeof value === 'object' && value !== null && !Array.isArray(value);
const bad = () => new Error('액팅 문서의 형식이 맞지 않아요.');
const without = (bag: Bag, known: readonly string[]): Bag => Object.fromEntries(Object.entries(bag).filter(([key]) => !known.includes(key)));
const MARKS_MAX = 60, NAME_MAX = 60;

/** 그림 네 장의 사본(그림판의 그림은 제자리에서 고쳐지므로 문서에는 늘 사본을 둔다). */
export const officeArtCopy = (art: OfficeArt): OfficeArt => {
  const out = {} as OfficeArt;
  for (const dir of OFFICE_FACINGS) out[dir] = { w: art[dir].w, h: art[dir].h, data: art[dir].data.slice() };
  return out;
};
/** 캐릭터 그림 네 장의 표식(점의 색만 본다 — 완전히 비친 점의 색은 보지 않는다). 옷장의 옷 · 지금 모습 · 동료의 그림을 견준다. */
export function officeArtMark(art: OfficeArt): string {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (const dir of OFFICE_FACINGS) {
    const { data } = art[dir];
    for (let i = 0; i < data.length; i += 4) {
      const rgba = data[i + 3] ? (data[i] << 24 | data[i + 1] << 16 | data[i + 2] << 8 | data[i + 3]) : 0;
      a = Math.imul(a ^ rgba, 0x01000193) >>> 0;
      a ^= a >>> 15;
      b = Math.imul(b ^ rgba, 0x85ebca6b) >>> 0;
      b ^= b >>> 13;
    }
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

// ─── 표정 줄 · 쓰는 것 줄 · 머리의 자리 ───

const ROW_KEYS = ['face', 'gear', 'place'];
const rowOK = { face: (value: unknown) => value === '' || value === '*' || isOfficeWearId(value), gear: (value: unknown) => value === '*' || isOfficeGearState(value) };
const frameOf = (key: string): number | null => { const at = Number(key); return String(at) === key && Number.isInteger(at) && at >= 0 && at < OFFICE_ANIMATION_MAX ? at : null; };
/** 모양이 맞는 키만 읽는다(그림이 아니라 꾸밈이라 어긋난 칸 때문에 문서를 버리지 않는다). */
function readRows(from: Bag): Pick<OfficeAnimationSlot, 'face' | 'gear'> {
  const out: Pick<OfficeAnimationSlot, 'face' | 'gear'> = {};
  for (const kind of OFFICE_ROWS) {
    const row: OfficeAnimationRow = {}, value = from[kind];
    if (isRecord(value)) for (const [key, one] of Object.entries(value)) { const at = frameOf(key); if (at !== null && rowOK[kind](one)) row[at] = one as string; }
    if (Object.keys(row).length) out[kind] = row;
  }
  return out;
}
function readPlaces(tracks: Tracks, value: unknown): Tracks {
  if (!isRecord(value)) return tracks;
  const out = {} as Tracks, near = (one: unknown): one is number => Number.isInteger(one) && Math.abs(one as number) <= OFFICE_WIDE;
  for (const dir of OFFICE_FACINGS) {
    out[dir] = { ...tracks[dir] };
    if (isRecord(value[dir])) for (const [key, one] of Object.entries(value[dir])) {
      const at = frameOf(key), picture = at === null ? null : out[dir][at];
      if (picture && (one === null || (Array.isArray(one) && near(one[0]) && near(one[1])))) out[dir][at!] = { ...picture, head: one && { x: one[0], y: one[1] } };
    }
  }
  return out;
}
function writeRows({ face, gear, tracks }: OfficeAnimationSlot): Bag {
  const place: Bag = {};
  for (const dir of OFFICE_FACINGS) {
    const set = Object.entries(tracks[dir]).flatMap(([at, pixels]) => (pixels?.head === undefined ? [] : [[at, placeOf(pixels.head)]]));
    if (set.length) place[dir] = Object.fromEntries(set);
  }
  return { ...(face ? { face } : {}), ...(gear ? { gear } : {}), ...(Object.keys(place).length ? { place } : {}) };
}
const placeOf = (head: OfficeHeadPlace | null) => head && [head.x, head.y];
function readHeads(value: unknown): OfficeHeads {
  const heads: OfficeHeads = {};
  if (isRecord(value)) for (const dir of OFFICE_FACINGS) {
    const box = value[dir];
    if (!isRecord(box)) continue;
    const { x, y, w, h } = box as unknown as OfficeHeadBox;
    if ([x, y, w, h].every(Number.isInteger) && x >= 0 && y >= 0 && w >= 1 && h >= 1 && x + w <= OFFICE_SPRITE_W && y + h <= OFFICE_SPRITE_H) heads[dir] = { x, y, w, h };
  }
  return heads;
}

// ─── 쓰기 ───

export function writeOfficeActsDoc(doc: OfficeActsDoc): string {
  const images = new Map<string, number>();
  const number = (pixels: OfficePixels) => {
    const data = packOfficePixels(pixels);
    if (!images.has(data)) images.set(data, images.size);
    return images.get(data)!;
  };
  const tracks = (from: Tracks) => Object.fromEntries(OFFICE_FACINGS.map((dir) => [dir, Object.fromEntries(Object.entries(from[dir]).map(([at, pixels]) => [at, pixels && number(pixels)]))]));
  const part = ({ length, tracks: from, rest }: Part) => ({ ...rest, length, tracks: tracks(from) });
  const acts: Bag = {};
  const act = (one: Act) => ({
    ...one.rest, on: one.on, length: one.length, ...(one.auto ? { auto: true } : {}), tracks: tracks(one.tracks),
    ...(one.start ? { start: part(one.start) } : {}), ...(one.end ? { end: part(one.end) } : {}),
  });
  const fresh = officeFreshSlots();
  for (const [index, { act: id, part: which }] of OFFICE_CLIPS.entries()) {
    const slot = doc.slots[index];
    if (index >= OFFICE_KEPT_CLIPS && !acts[id] && !slot.enabled && slot.length === fresh[index].length && !doc.rests[id] && !doc.parts[id]
      && officeClipsOf(id).every((one) => !touched(doc.slots[one]))) continue;
    if (which === 'start' || which === 'end') {
      if (touched(slot)) (acts[id] as Bag)[which] = part({ length: slot.length, tracks: slot.tracks, rest: { ...(doc.rests[id]?.[which] as Bag), ...writeRows(slot) } });
    } else {
      const rest = { ...without(doc.rests[id] ?? {}, ['start', 'end']), ...writeRows(slot) };
      acts[id] = act({ on: slot.enabled, auto: !!slot.automatic, length: slot.length, tracks: slot.tracks, start: doc.parts[id]?.start ?? null, end: doc.parts[id]?.end ?? null, rest });
    }
  }
  for (const [id, other] of Object.entries(doc.others)) acts[id] = act(other);
  const drawn = officeActsDrawn(doc);
  const base = doc.base && Object.fromEntries(OFFICE_FACINGS.map((dir) => [dir, packOfficePixels(doc.base![dir])]));
  return JSON.stringify({ ...doc.rest, v: 1, at: doc.at, ...(doc.name ? { name: doc.name } : {}), base, marks: doc.marks, drawn, ...(officeHasHeads(doc.heads) ? { heads: doc.heads } : {}), acts, images: [...images.keys()] });
}
export const officeHasHeads = (heads: OfficeHeads): boolean => OFFICE_FACINGS.some((dir) => heads[dir]);
const touched = (slot: OfficeAnimationSlot) => hasKeys(slot.tracks) || OFFICE_ROWS.some((row) => slot[row]);
/** 직접 그린 행동의 이름들. 이 버전이 모르는 행동은 키가 있으면 그린 것으로 센다. */
export function officeActsDrawn(doc: Pick<OfficeActsDoc, 'slots' | 'others'>): string[] {
  return [...new Set([...officeHandDrawn(doc.slots).map((index) => OFFICE_CLIPS[index].act as string),
    ...Object.entries(doc.others).filter(([, act]) => [act, act.start, act.end].some((part) => part && hasKeys(part.tracks))).map(([id]) => id)])];
}
const hasKeys = (tracks: Tracks) => OFFICE_FACINGS.some((dir) => Object.keys(tracks[dir]).length > 0);

// ─── 읽기 ───

function readTracks(value: unknown, pictures: readonly OfficePixels[]): Tracks {
  if (!isRecord(value)) throw bad();
  const out = {} as Tracks;
  for (const dir of OFFICE_FACINGS) {
    const from = value[dir] ?? {}, track: OfficeAnimationTrack = {};
    if (!isRecord(from)) throw bad();
    for (const [key, image] of Object.entries(from)) {
      const at = Number(key);
      if (String(at) !== key || !Number.isInteger(at) || at < 0 || at >= OFFICE_ANIMATION_MAX) throw bad();
      if (image !== null && !(typeof image === 'number' && pictures[image])) throw bad();
      track[at] = image === null ? null : pictures[image as number];
    }
    out[dir] = track;
  }
  return out;
}
function readPart(value: unknown, pictures: readonly OfficePixels[]): Part {
  if (!isRecord(value) || !Number.isInteger(value.length) || (value.length as number) < 1 || (value.length as number) > OFFICE_ANIMATION_MAX) throw bad();
  return { length: value.length as number, tracks: readTracks(value.tracks, pictures), rest: without(value, ['length', 'tracks']) };
}
function readAct(value: unknown, pictures: readonly OfficePixels[]): Act {
  const part = readPart(value, pictures), from = value as Bag;
  if (typeof from.on !== 'boolean') throw bad();
  return {
    ...part, rest: without(part.rest, ['on', 'auto', 'start', 'end']), on: from.on, auto: from.auto === true,
    start: from.start === undefined ? null : readPart(from.start, pictures), end: from.end === undefined ? null : readPart(from.end, pictures),
  };
}

/** 한 번에 이만큼만 풀고 화면에 차례를 넘긴다(밀리초). */
const SLICE_MS = 8;
const breathe = () => new Promise<void>((done) => { setTimeout(done, 0); });

/**
 * 글을 읽는다. 모양이 틀리면 던진다(그 문서만 쓰지 않는다). 그림이 많으면 나누어 풀어 화면이 멈칫하지 않는다.
 * 모르는 행동은 아는 행동과 같은 모양으로 읽어 그대로 들고 있는다.
 */
export async function readOfficeActsDoc(text: string): Promise<OfficeActsDoc> {
  const data: unknown = JSON.parse(text);
  if (!isRecord(data) || data.v !== 1 || !isRecord(data.acts) || !Array.isArray(data.images)) throw bad();
  const pictures: OfficePixels[] = [];
  let since = performance.now();
  for (const image of data.images) {
    pictures.push(unpackOfficePixels(image, OFFICE_WIDE, OFFICE_WIDE));
    if (performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
  }
  const base = isRecord(data.base) ? {} as OfficeArt : null;
  if (base) for (const dir of OFFICE_FACINGS) base[dir] = unpackOfficePixels((data.base as Bag)[dir], OFFICE_SPRITE_W, OFFICE_SPRITE_H);
  const doc: OfficeActsDoc = {
    at: typeof data.at === 'string' && Number.isFinite(Date.parse(data.at)) ? data.at : null,
    name: typeof data.name === 'string' ? data.name.slice(0, NAME_MAX) : '',
    base,
    marks: Array.isArray(data.marks) ? data.marks.filter((mark): mark is string => typeof mark === 'string' && mark.length <= 64).slice(-MARKS_MAX) : [],
    slots: officeFreshSlots().map((slot) => ({ ...slot, automatic: false })), heads: readHeads(data.heads),
    others: {}, rests: {}, parts: {}, rest: without(data, ['v', 'at', 'name', 'base', 'marks', 'drawn', 'heads', 'acts', 'images']),
  };
  for (const [id, value] of Object.entries(data.acts)) {
    const act = readAct(value, pictures);
    const index = OFFICE_CLIPS.findIndex((one) => one.act === id && (one.part === 'loop' || one.part === 'once'));
    if (index < 0) { doc.others[id] = act; continue; }
    // 저절로 만드는 숨쉬기는 서 있기에만 있다.
    doc.slots[index] = { enabled: act.on, length: act.length, tracks: readPlaces(act.tracks, act.rest.place), automatic: act.auto && index === 0, ...readRows(act.rest) };
    const rest: Bag = without(act.rest, ROW_KEYS);
    for (const which of ['start', 'end'] as const) {
      const part = act[which], at = OFFICE_CLIPS.findIndex((one) => one.act === id && one.part === which);
      if (at >= 0) {
        doc.slots[at] = { ...doc.slots[at], enabled: act.on, ...(part ? { length: part.length, tracks: readPlaces(part.tracks, part.rest.place), ...readRows(part.rest) } : {}) };
        const more = without(part?.rest ?? {}, ROW_KEYS);
        if (Object.keys(more).length) rest[which] = more;
      } else if (part) doc.parts[id] = { ...(doc.parts[id] ?? { start: null, end: null }), [which]: part };
    }
    if (Object.keys(rest).length) doc.rests[id] = rest;
  }
  // 문서에 없는 서 있기는 처음 상태(저절로 만드는 숨쉬기, 꺼짐)다.
  if (!isRecord(data.acts.stand)) doc.slots[0] = officeFreshSlots()[0];
  return doc;
}

/** 그림을 풀지 않고 아는 것(목록 · 벌 찾기). 이 버전이 읽을 수 없는 글이면 null — 건드리지 않는다. */
/** heads: 이 옷에서 머리 상자를 고쳤다(그린 것이 없어도 이 옷만의 벌이다). */
export interface OfficeActsHead { at: string | null; name: string; marks: string[]; drawn: string[]; heads: boolean }
export function readOfficeActsHead(text: string): OfficeActsHead | null {
  try {
    const data: unknown = JSON.parse(text);
    if (!isRecord(data) || data.v !== 1 || !isRecord(data.acts) || !Array.isArray(data.images)) return null;
    const strings = (value: unknown) => (Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string' && one.length <= 64) : null);
    return {
      at: typeof data.at === 'string' && Number.isFinite(Date.parse(data.at)) ? data.at : null,
      name: typeof data.name === 'string' ? data.name.slice(0, NAME_MAX) : '',
      marks: strings(data.marks) ?? [],
      drawn: strings(data.drawn) ?? Object.entries(data.acts).filter(([, act]) => isRecord(act) && !act.auto && /\d":/.test(JSON.stringify(act.tracks ?? ''))).map(([id]) => id),
      heads: officeHasHeads(readHeads(data.heads)),
    };
  } catch {
    return null;
  }
}
/** 더 새 앱이 적은 글인가(읽지 못하는 글이 깨진 것인지, 이 앱이 모르는 것인지 가린다). */
export function officeActsNewer(text: string): boolean {
  try { const { v } = JSON.parse(text) as { v?: unknown }; return typeof v === 'number' && v > OFFICE_ACTS_READS; } catch { return false; }
}
/** 그린 것이 같은 두 글인가(고친 때 · 이름 · 표식은 보지 않는다). */
export function officeActsSameDrawing(a: string, b: string): boolean {
  const drawing = (text: string) => { const { acts, images, heads } = JSON.parse(text) as { acts: unknown; images: unknown; heads?: unknown }; return JSON.stringify([acts, images, heads]); };
  try { return drawing(a) === drawing(b); } catch { return false; }
}

/** 옛 앱의 저장본(bflow:office-animation:1:<계정>)을 첫 벌로 옮긴다. 읽지 못하면 던진다(옛 저장본은 그대로 남아 있다). */
export function officeActsFromOld(raw: string, avatar: OfficeArt, at: string | null): OfficeActsDoc {
  const base = officeArtCopy(avatar);
  return { ...officeActsDoc(base, decodeOfficeAnimation(raw), [officeArtMark(base)]), at };
}
