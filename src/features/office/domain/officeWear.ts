/**
 * 내 표정과 쓰는 것 — 그림(문서)과 지금 고른 것, 지금 옷의 머리 상자를 들고 고친다. 화면과 재생이 이것을 본다.
 *
 * 저장은 여기서 하지 않는다: 바뀔 때마다 keeper(domain/officeActsBook.ts)에 알리고, 그쪽이 그림은 조각 wear 에, 지금 고른 것은 look 에, 머리 상자는
 * 지금 옷의 벌에 적는다. 누르는 순간 바뀌고 저장을 기다리지 않는다.
 * 그림은 제자리에서 고치지 않고 갈아 끼운다(얹은 그림의 기억 — domain/officeLook.ts). 되돌리기는 50단계(그림과 머리 상자만 — 쓰고 벗은 것은 아니다)이고,
 * 옷을 갈아입으면(머리 상자가 바뀌면) 비운다.
 */
import { isOfficeWearId } from '../../../shared/officeActs.ts';
import type { OfficeWearNow } from '../../../shared/officeActs.ts';
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import { OFFICE_FACINGS } from './officeSprite.ts';
import type { OfficeArt } from './officeSprite.ts';
import type { OfficeHeadBox, OfficeHeads } from './officeHead.ts';
import { OFFICE_BARE, officeGearSet, officeGearState } from './officeLook.ts';
import type { OfficeWorn } from './officeLook.ts';
import { OFFICE_FACES_MAX, OFFICE_GEARS_MAX, OFFICE_NO_WEAR, OFFICE_WEAR_NAME_MAX } from './officeWearDoc.ts';
import type { OfficeWearArt, OfficeWearDoc, OfficeWearPicture } from './officeWearDoc.ts';

/** 그림이 있는 자리: 표정, 쓰는 것을 썼을 때, 벗었을 때. */
export type OfficeWearPart = 'face' | 'on' | 'off';
/** 고친 자리(되돌리면 화면이 그리로 간다). */
export interface OfficeWearPlace { kind: 'face' | 'gear' | 'head'; id: string; part?: OfficeWearPart; dir?: OfficeFacing; torn?: OfficeWearTorn }
/** 캐릭터 그림에서 떼어 온 일이면 떼기 앞 · 뒤의 캐릭터(사본). 되돌리면 화면이 캐릭터도 함께 돌려놓는다. */
export interface OfficeWearTorn { from: OfficeArt; to: OfficeArt }
/** ready: 저장해 둔 것을 읽었다(그 전에는 고칠 수 없다). locked: 더 새 앱이 만든 것이라 이 앱은 고치지 않는다. */
export interface OfficeWearState extends OfficeWorn { ready: boolean; locked: boolean }
export interface OfficeWearKeeper { wore(what: 'doc' | 'now' | 'heads'): void }
interface Step { doc: OfficeWearDoc; heads: OfficeHeads; place: OfficeWearPlace }
export const OFFICE_WEAR_UNDO_LIMIT = 50;

export class OfficeWearStore {
  private state: OfficeWearState = { doc: OFFICE_NO_WEAR, now: OFFICE_BARE, heads: {}, ready: false, locked: false };
  private readonly listeners = new Set<() => void>();
  private past: Step[] = [];
  private future: Step[] = [];
  keeper: OfficeWearKeeper | null = null;
  /** 새 이름표를 짓는 것(시험에서 바꾼다). */
  id = (head: string) => { let id = head; for (let i = 0; i < 7; i++) id += Math.floor(Math.random() * 36).toString(36); return id; };

  readonly getState = (): OfficeWearState => this.state;
  readonly subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  private set(next: Partial<OfficeWearState>) { this.state = { ...this.state, ...next }; for (const fn of [...this.listeners]) fn(); }
  private forget() { this.past = []; this.future = []; }

  // ─── 저장해 둔 것을 올린다(적지 않는다) ───

  /** 이 계정의 저장본(없으면 빈 것). null 이면 아직 읽지 못했다. */
  load(saved: { doc: OfficeWearDoc | null; now?: OfficeWearNow; locked?: boolean } | null) {
    this.forget();
    this.set(saved ? { doc: saved.doc ?? OFFICE_NO_WEAR, now: saved.now ?? OFFICE_BARE, ready: true, locked: !!saved.locked } : { doc: OFFICE_NO_WEAR, now: OFFICE_BARE, heads: {}, ready: false, locked: false });
  }
  /** 같은 계정의 저장본을 다시 읽는다: 모습은 그대로 두고, 다 읽을 때까지 고치지 않는다(앞에 읽은 것으로 다른 창에서 고친 것을 덮지 않게). */
  pause() { this.set({ ready: false }); }
  /** 다른 PC 에서 고른 것. */
  loadNow(now: OfficeWearNow) { this.set({ now }); }
  /** 갈아입은 옷의 머리 상자. */
  loadHeads(heads: OfficeHeads) {
    if (heads === this.state.heads || (!Object.keys(heads).length && !Object.keys(this.state.heads).length)) return;
    this.forget();
    this.set({ heads });
  }

  // ─── 지금 고른 것 ───

  private wear(now: OfficeWearNow): boolean {
    if (!this.state.ready || now === this.state.now) return false;
    this.set({ now });
    this.keeper?.wore('now');
    return true;
  }
  /** 표정을 짓는다('' 이면 기본). 바뀌었으면 참. */
  setFace(id: string): boolean {
    const { doc, now } = this.state;
    return now.face !== id && (!id || doc.faces.some((one) => one.id === id)) && this.wear({ ...now, face: id });
  }
  /** n 번째 표정(1부터, 0 이면 기본). 없는 번호면 null, 그 표정의 이름(기본이면 '기본')을 돌려준다. */
  pickFace(n: number): string | null {
    const face = n ? this.state.doc.faces[n - 1] : null;
    if (n && !face) return null;
    this.setFace(face?.id ?? '');
    return face ? face.name || '표정 ' + n : '기본';
  }
  setGear(id: string, state: '+' | '-' | ''): boolean {
    const { doc, now } = this.state;
    return doc.gears.some((one) => one.id === id) && this.wear(officeGearSet(now, id, state));
  }
  /** 첫째 것을 쓰고 벗는다(H). 만든 것이 없으면 null. */
  toggle(): { name: string; on: boolean } | null {
    const [first] = this.state.doc.gears;
    if (!first) return null;
    const on = officeGearState(this.state.now, first.id) !== '+';
    this.setGear(first.id, on ? '+' : '-');
    return { name: first.name, on };
  }

  // ─── 그림 ───

  get canEdit(): boolean { return this.state.ready && !this.state.locked; }
  private change(next: Partial<Pick<Step, 'doc' | 'heads'>>, place: OfficeWearPlace): boolean {
    if (!this.canEdit) return false;
    const { doc, heads } = this.state;
    this.past = [...this.past, { doc, heads, place }].slice(-OFFICE_WEAR_UNDO_LIMIT);
    this.future = [];
    this.apply(next);
    return true;
  }
  private apply({ doc = this.state.doc, heads = this.state.heads }: Partial<Pick<Step, 'doc' | 'heads'>>) {
    const was = this.state;
    this.set({ doc, heads });
    if (doc !== was.doc) this.keeper?.wore('doc');
    if (heads !== was.heads) this.keeper?.wore('heads');
  }
  canUndo() { return this.canEdit && this.past.length > 0; }
  canRedo() { return this.canEdit && this.future.length > 0; }
  undo(): OfficeWearPlace | null { return this.travel(this.past, this.future); }
  redo(): OfficeWearPlace | null { return this.travel(this.future, this.past); }
  private travel(from: Step[], to: Step[]): OfficeWearPlace | null {
    const step = this.canEdit ? from.pop() : undefined;
    if (!step) return null;
    to.push({ doc: this.state.doc, heads: this.state.heads, place: step.place });
    this.apply(step);
    this.tidy();
    return step.place;
  }
  /** 되돌려서 없어진 것은 내려놓는다: 없는 이름표를 계정에 적거나 동료에게 알리지 않게. */
  private tidy(): void {
    const { doc, now } = this.state, gear = now.gear.filter((one) => doc.gears.some((item) => item.id === one.slice(1)));
    const face = doc.faces.some((one) => one.id === now.face) ? now.face : '';
    if (face !== now.face || gear.length !== now.gear.length) this.wear({ face, gear });
  }
  /** 새 표정 · 새 쓰는 것. 자리가 없거나 고칠 수 없으면 null. art: 처음부터 들어 있을 그림. */
  addFace(name: string, art: OfficeWearArt = {}): string | null {
    const { doc } = this.state, id = this.id('f');
    if (doc.faces.length >= OFFICE_FACES_MAX) return null;
    return this.change({ doc: { ...doc, faces: [...doc.faces, { id, name: name.slice(0, OFFICE_WEAR_NAME_MAX), art, rest: {} }] } }, { kind: 'face', id }) ? id : null;
  }
  addGear(name: string, on: OfficeWearArt = {}, off: OfficeWearArt = {}): string | null {
    const { doc } = this.state, id = this.id('g');
    if (doc.gears.length >= OFFICE_GEARS_MAX) return null;
    return this.change({ doc: { ...doc, gears: [...doc.gears, { id, name: name.slice(0, OFFICE_WEAR_NAME_MAX), on, off, rest: {} }] } }, { kind: 'gear', id }) ? id : null;
  }
  rename(kind: 'face' | 'gear', id: string, name: string): boolean {
    const { doc } = this.state, short = name.slice(0, OFFICE_WEAR_NAME_MAX), named = <T extends { id: string; name: string }>(list: readonly T[]) => list.map((one) => (one.id === id ? { ...one, name: short } : one));
    const list: readonly { id: string; name: string }[] = kind === 'face' ? doc.faces : doc.gears;
    if (!list.some((one) => one.id === id && one.name !== short)) return false;
    return this.change({ doc: kind === 'face' ? { ...doc, faces: named(doc.faces) } : { ...doc, gears: named(doc.gears) } }, { kind, id });
  }
  /** 지운다. 짓고 쓰고 있던 것이면 내려놓는다(되돌리면 그림이 돌아온다). */
  remove(kind: 'face' | 'gear', id: string): boolean {
    const { doc, now } = this.state, less = <T extends { id: string }>(list: readonly T[]) => list.filter((one) => one.id !== id);
    if (!this.change({ doc: kind === 'face' ? { ...doc, faces: less(doc.faces), blink: doc.blink.face === id ? OFFICE_NO_WEAR.blink : doc.blink } : { ...doc, gears: less(doc.gears) } }, { kind, id })) return false;
    if (kind === 'face' ? now.face === id : officeGearState(now, id)) this.wear(kind === 'face' ? { ...now, face: '' } : officeGearSet(now, id, ''));
    return true;
  }
  /** 차례를 한 칸 옮긴다(표정은 Alt+숫자의 번호, 쓰는 것은 첫째가 H 다). */
  move(kind: 'face' | 'gear', id: string, by: -1 | 1): boolean {
    const { doc } = this.state, moved = <T extends { id: string }>(list: readonly T[]): readonly T[] => {
      const from = list.findIndex((one) => one.id === id), to = from + by;
      if (from < 0 || to < 0 || to >= list.length) return list;
      const next = list.slice();
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    };
    const faces = kind === 'face' ? moved(doc.faces) : doc.faces, gears = kind === 'gear' ? moved(doc.gears) : doc.gears;
    return (faces !== doc.faces || gears !== doc.gears) && this.change({ doc: { ...doc, faces, gears } }, { kind, id });
  }
  /** 그 방향들의 그림을 갈아 끼운다(null 이면 비운다). 한 번이 되돌리기 한 번이다. */
  draw(part: OfficeWearPart, id: string, pictures: Partial<Record<OfficeFacing, OfficeWearPicture | null>>, torn?: OfficeWearTorn): boolean {
    const { doc } = this.state, dir = (Object.keys(pictures) as OfficeFacing[])[0];
    const put = (art: OfficeWearArt): OfficeWearArt => { const next = { ...art }; for (const [key, one] of Object.entries(pictures) as [OfficeFacing, OfficeWearPicture | null][]) if (one) next[key] = one; else delete next[key]; return next; };
    if (part === 'face') return doc.faces.some((one) => one.id === id) && this.change({ doc: { ...doc, faces: doc.faces.map((one) => (one.id === id ? { ...one, art: put(one.art) } : one)) } }, { kind: 'face', id, part, dir });
    return doc.gears.some((one) => one.id === id) && this.change({ doc: { ...doc, gears: doc.gears.map((one) => (one.id === id ? { ...one, [part]: put(one[part]) } : one)) } }, { kind: 'gear', id, part, dir, torn });
  }
  /** 가끔 저절로 깜빡이기. face 는 눈 감은 표정이다. */
  setBlink(face: string, on: boolean): boolean {
    const { doc } = this.state;
    if ((face && !isOfficeWearId(face)) || (doc.blink.face === face && doc.blink.on === on)) return false;
    return this.change({ doc: { ...doc, blink: { face, on } } }, { kind: 'face', id: face });
  }
  /** 지금 옷의 머리 상자를 고친다. null 이면 다시 그림에서 어림한다. */
  setHead(dir: OfficeFacing, box: OfficeHeadBox | null): boolean {
    const { heads } = this.state, next = { ...heads };
    if (box) next[dir] = box; else delete next[dir];
    return (!!box || !!heads[dir]) && this.change({ heads: next }, { kind: 'head', id: '', dir });
  }
  /**
   * 고치지 않은 방향의 머리 상자를 이것으로 못 박는다(domain/officeWearDraw.ts 의 OfficeHeadPins — 캐릭터를 고쳐도 표정과 모자가 그 자리에 있게).
   * 만든 것이 없으면 하지 않고, 되돌리기에 남기지 않는다(되돌려도 못 박은 채다).
   */
  pin(guess: OfficeHeads): void {
    const { doc, heads } = this.state, pinned = (own: OfficeHeads): OfficeHeads => ({ ...guess, ...own });
    if (!this.canEdit || !(doc.faces.length || doc.gears.length) || OFFICE_FACINGS.every((dir) => heads[dir] || !guess[dir])) return;
    for (const step of [...this.past, ...this.future]) step.heads = pinned(step.heads);
    this.apply({ heads: pinned(heads) });
  }
}

/** 내 캐릭터의 표정과 쓰는 것(domain/officeActsBook.ts 가 채우고 적는다). */
export const officeWear = new OfficeWearStore();
