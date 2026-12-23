/**
 * 내 캐릭터 → 표정 · 모자 탭. 표정(12개까지, 앞과 옆모습)과 쓰는 것(4개까지, 네 방향 · 벗었을 때 그림)을 그리고, 지금 지을 표정과 쓸 것을 고른다.
 *
 * 그린 점만 캐릭터 위를 덮는다: 그림판에는 몸이 밑에 비치고, 색 뽑기는 빈 점에서 몸의 색을 집는다. 고른 표정이 곧 지금 표정이라 사무실의 내 캐릭터가
 * 바로 바뀐다(쓰는 것은 '쓰기 · 벗기 · 빼 두기'로 따로 고른다). 그림 · 되돌리기 · 저장은 domain/officeWear.ts 가 맡고, 한 획마다 이 PC 에 적힌다.
 *
 * 놓이는 자리는 머리 상자를 따른다(domain/officeHead.ts). 상자는 그림에서 어림해 잡혀 있고 '머리 자리 맞추기'에서 끌어 고친다 — 상자를 옮기면 표정과 모자도
 * 함께 옮겨 간다. '기본 그림에서 떼어 오기'는 캐릭터에 그려 넣은 모자의 점을 골라 쓰는 것으로 옮긴다. 옮기기 전에 지금 모습을 옷장에 남긴다.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { OfficeFacing } from '@/shared/officeLayout';
import { eyeStore, previewEyes } from '../domain/eyeStore';
import type { OfficeArtStore } from '../domain/officeArtStore';
import { officeAnimation } from '../domain/officeAnimation';
import { officeHeadGuess } from '../domain/officeHead';
import type { OfficeHeadBox } from '../domain/officeHead';
import { officeGearSet, officeGearState, officeLayered, officeWearLayers, OFFICE_BARE } from '../domain/officeLook';
import { officeMotionDrawing } from '../domain/officeMotion';
import { cloneOfficePixels, officeCopyRect } from '../domain/officePixelEdit';
import type { OfficePixelRect } from '../domain/officePixelEdit';
import { OfficePixelEditor } from '../domain/officePixelEditor';
import type { OfficePixels } from '../domain/officePixels';
import { OFFICE_SPRITE_H, OFFICE_SPRITE_W, officeArtShown } from '../domain/officeSprite';
import type { OfficeArt } from '../domain/officeSprite';
import { officeWear } from '../domain/officeWear';
import type { OfficeWearPart, OfficeWearPlace } from '../domain/officeWear';
import { OFFICE_FACES_MAX, OFFICE_FACE_DIRS, OFFICE_GEARS_MAX, OFFICE_WEAR_NAME_MAX } from '../domain/officeWearDoc';
import type { OfficeWearDoc, OfficeWearPicture } from '../domain/officeWearDoc';
import { officeArtCopy, officeArtEqual, officeClosedEyes, officeHasEyes, officeHeadView, officeTearCount, officeTearMark, officeTearShown, officeTorn, officeWearKept, officeWearOpened, officeWearTwin } from '../domain/officeWearDraw';
import type { OfficeTearMarks } from '../domain/officeWearDraw';
import { OFFICE_BODY_X, OFFICE_BODY_Y, OFFICE_WIDE, officeWiden } from '../domain/officeWide';
import { DecoText } from './OfficeDecoKit';
import { useBoardRoom } from './OfficeAnimator';
import { OfficePixelPane, OfficePixelThumb } from './OfficePixelPane';
import { useOfficePanelFit } from './OfficePanelSize';
import { OfficeWearBoard } from './OfficeWearBoard';
import './office-acts.css';
import './office-wear.css';

const POSES = [['D', '앞'], ['U', '뒤'], ['L', '왼쪽'], ['R', '오른쪽']] as const;
const BODY = { x: OFFICE_BODY_X, y: OFFICE_BODY_Y, w: OFFICE_SPRITE_W, h: OFFICE_SPRITE_H }, WHOLE = { x: 0, y: 0, w: OFFICE_WIDE, h: OFFICE_WIDE };
const TEAR = [['box', '네모로 고르기'], ['brush', '붓으로 고르기'], ['rub', '붓으로 빼기']] as const;
const STATES = [['+', '쓰기', ''], ['-', '벗기', '벗었을 때 그림이 있으면 그것이 보여요.'], ['', '빼 두기', '이 캐릭터에 아무것도 보이지 않아요.']] as const;
type Kind = 'face' | 'gear';
type Mode = 'draw' | 'head' | 'tear';
/** 이 실행 동안 기억하는 것(탭을 오가도 남는다). */
const run: { kind: Kind; gear: string; close: boolean } = { kind: 'face', gear: '', close: true };

/** 캐릭터의 점을 다른 그림으로 바꾼다(ui/OfficeCharPanel.tsx — 옷장에 남긴 뒤 그림 탭의 그림판으로). 하지 못했으면 그 까닭을 돌려준다. */
export type OfficeWearTear = (next: OfficeArt, force: boolean, back?: boolean) => string;

const artOf = (doc: OfficeWearDoc, part: OfficeWearPart, id: string): Partial<Record<OfficeFacing, OfficeWearPicture>> =>
  (part === 'face' ? doc.faces.find((one) => one.id === id)?.art : doc.gears.find((one) => one.id === id)?.[part]) ?? {};
const between = (ax: number, ay: number, bx: number, by: number): OfficePixelRect => ({ x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(ax - bx) + 1, h: Math.abs(ay - by) + 1 });

export function OfficeWearTab({ art, tear }: { art: OfficeArtStore; tear: OfficeWearTear }) {
  const wear = useSyncExternalStore(officeWear.subscribe, officeWear.getState);
  const drawn = useSyncExternalStore(art.subscribe, art.getState);
  const eyes = useSyncExternalStore(eyeStore.subscribe, eyeStore.getState);
  const { doc, now } = wear;
  const host = useRef<HTMLElement>(null), { roomy } = useOfficePanelFit();
  const side = Math.max(256, Math.min(460, useBoardRoom(host, roomy)));
  const [kind, setKind] = useState<Kind>(run.kind);
  const [gearId, setGearId] = useState(run.gear);
  const [way, setDir] = useState<OfficeFacing>('D');
  const [off, setOff] = useState(false);
  const [close, setClose] = useState(run.close);
  const [mode, setMode] = useState<Mode>('draw');
  const [notice, setNotice] = useState('');
  run.kind = kind; run.gear = gearId; run.close = close;

  const face = doc.faces.find((one) => one.id === now.face), gear = doc.gears.find((one) => one.id === gearId) ?? doc.gears[0];
  const item = kind === 'face' ? face : gear, id = item?.id ?? '';
  const dir = kind === 'face' && way === 'U' ? 'D' : way, part: OfficeWearPart = kind === 'face' ? 'face' : off ? 'off' : 'on';

  // ─── 몸과 머리 ───
  // 캐릭터 그림은 제자리에서 고쳐지므로 사본으로 본다(얹은 그림을 기억하는 쪽이 옛 그림을 돌려주지 않게).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const base = useMemo(() => { const shown = officeArtShown(drawn.avatar); return Object.fromEntries(POSES.map(([key]) => [key, cloneOfficePixels(shown[key])])) as OfficeArt; }, [drawn.avatar, drawn.rev]);
  const heads = useMemo(() => ({ ...officeHeadGuess(base), ...wear.heads }), [base, wear.heads]);
  const bodies = useMemo(() => Object.fromEntries(POSES.map(([key]) => [key, eyes.enabled ? previewEyes(base[key], eyes.poses[key], 0, 0) : base[key]])) as OfficeArt, [base, eyes.enabled, eyes.poses]);
  const box: OfficeHeadBox = heads[dir] ?? { x: 0, y: 0, w: OFFICE_SPRITE_W, h: OFFICE_SPRITE_H / 2 };
  const dressed = useMemo(() => (facing: OfficeFacing, state: typeof now) => officeWiden(officeLayered(bodies[facing], officeWearLayers({ doc, now: state, heads }, state, { dir: facing, x: 0, y: 0 }, heads))), [bodies, doc, heads]);
  // 모자를 그릴 때는 지금 표정까지 얹은 몸이 밑에 비친다.
  const body = useMemo(() => dressed(dir, kind === 'gear' ? { face: now.face, gear: [] } : OFFICE_BARE), [dressed, dir, kind, now.face]);
  const view = close ? officeHeadView(box, kind === 'face' ? 4 : 10) : null;
  /** 목록의 작은 그림: 머리 둘레만. 앞을 그리지 않았으면 그린 방향으로 보인다. */
  const thumbs = useMemo(() => {
    const thumb = (pictures: Partial<Record<OfficeFacing, OfficeWearPicture>>, state: typeof now, margin: number) => {
      const facing = POSES.map(([key]) => key).find((key) => pictures[key]) ?? 'D';
      return officeCopyRect(dressed(facing, state), officeHeadView(heads[facing] ?? { x: 0, y: 0, w: 16, h: 16 }, margin));
    };
    return {
      bare: thumb({}, OFFICE_BARE, 2),
      face: new Map(doc.faces.map((one) => [one.id, thumb(one.art, { face: one.id, gear: [] }, 2)])),
      gear: new Map(doc.gears.map((one) => [one.id, thumb(one.on, officeGearSet(OFFICE_BARE, one.id, '+'), 7)])),
    };
  }, [doc, dressed, heads]);

  // ─── 그림판 ───
  const target = useRef<{ key: string; part: OfficeWearPart; id: string; dir: OfficeFacing; box: OfficeHeadBox; twin?: OfficeHeadBox } | null>(null);
  /** 그림판에 열려 있는(또는 방금 여기서 그려 보관한) 그림. 밖에서 바뀌면 다시 연다. */
  const open = useRef<OfficeWearPicture | undefined>(undefined);
  const editor: OfficePixelEditor = useMemo(() => new OfficePixelEditor({
    mirror: true,
    onChange: ({ layers }, save) => {
      const at = target.current;
      if (!save || !at) return;
      const twin = at.dir === 'L' ? 'R' : 'L', both = !!at.twin && editor.getState().link;
      const put: Partial<Record<OfficeFacing, OfficeWearPicture | null>> = { [at.dir]: officeWearKept(layers.A, at.box), ...(both ? { [twin]: officeWearTwin(layers.A, at.twin!) } : {}) };
      const had = artOf(officeWear.getState().doc, at.part, at.id);
      if (!put[at.dir] && !had[at.dir] && !(both && had[twin])) return;
      open.current = put[at.dir] ?? undefined;
      officeWear.draw(at.part, at.id, put);
      setNotice('');
    },
    onColorUsed: (hex) => art.noteColor(hex),
  }), [art]);
  const picture = item && artOf(doc, part, id)[dir], key = [part, id, dir, box.x, box.y, box.w].join(':'), drawing = !!item && mode === 'draw' && officeWear.canEdit;
  useLayoutEffect(() => {
    if (!drawing) { editor.pointerUp(); target.current = null; editor.close(); return; }
    if (target.current?.key === key && open.current === picture) return;
    editor.pointerUp();
    target.current = { key, part, id, dir, box, twin: dir === 'L' ? heads.R : dir === 'R' ? heads.L : undefined };
    open.current = picture;
    editor.open({ kind: 'art', cur: 'A', layers: { A: officeWearOpened(picture, box) }, side: dir === 'L' || dir === 'R' });
  }, [editor, drawing, key, picture, part, id, dir, box, heads]);
  useLayoutEffect(() => { editor.under = body; }, [editor, body]);
  useLayoutEffect(() => () => { editor.pointerUp(); target.current = null; editor.close(); }, [editor]);
  // 이 탭이 열려 있는 동안은 바뀐 그림을 같이 있는 사람에게 보내지 않고 모아 둔다(닫으면 한 번 — domain/officeMotion.ts).
  useEffect(() => {
    officeMotionDrawing(true);
    return () => officeMotionDrawing(false);
  }, []);

  // ─── 하는 일 ───
  const say = (text: string) => { setNotice(text); setMode('draw'); };
  /** 머리 자리 맞추기 · 떼어 오기를 열고, 한 번 더 누르면 닫는다. 떼어 온 것은 '썼을 때' 그림이다. */
  const turn = (to: Mode) => { editor.pointerUp(); setNotice(''); setMode(mode === to ? 'draw' : to); if (to === 'tear') setOff(false); };
  /** 되돌린 일이 있던 표정 · 모자와 방향으로 간다. */
  const show = ({ kind: what, id: at, part: where, dir: facing }: OfficeWearPlace) => {
    if (what === 'face') { setKind('face'); if (officeWear.getState().doc.faces.some((one) => one.id === at)) officeWear.setFace(at); }
    if (what === 'gear') { setKind('gear'); setGearId(at); if (where) setOff(where === 'off'); }
    if (facing) setDir(facing);
  };
  const travel = (redo: boolean) => {
    editor.pointerUp();
    const at = redo ? officeWear.redo() : officeWear.undo();
    if (!at) return;
    show(at);
    // 떼어 온 일이면 캐릭터 그림도 함께 간다. 그 뒤에 캐릭터를 고쳤으면 고친 그림을 덮지 않는다.
    const { torn } = at, moved = !!torn && officeArtEqual(art.getState().avatar, redo ? torn.from : torn.to);
    if (moved) tear(redo ? torn.to : torn.from, true, !redo);
    setMode(at.kind === 'head' ? 'head' : 'draw');
    setNotice(torn && !moved ? '모자만 되돌렸어요. 캐릭터는 그 뒤에 고친 그대로예요 — 떼기 전 모습은 옷장의 ‘모자 떼기 전’에 있어요.' : redo ? '한 단계 다시 했어요.' : '한 단계 되돌렸어요.');
  };
  const full = kind === 'face' ? doc.faces.length >= OFFICE_FACES_MAX : doc.gears.length >= OFFICE_GEARS_MAX;
  const add = () => {
    if (full) return;
    editor.pointerUp();
    const made = kind === 'face' ? officeWear.addFace('표정 ' + (doc.faces.length + 1)) : officeWear.addGear(doc.gears.length ? '쓰는 것 ' + (doc.gears.length + 1) : '모자');
    if (!made) return;
    if (kind === 'face') officeWear.setFace(made); else { setGearId(made); setOff(false); officeWear.setGear(made, '+'); }
    say(kind === 'face' ? '얼굴 위에 그려 보세요. 그린 점만 얼굴을 덮어요.' : '머리 위에 그려 보세요. 캐릭터에 이미 그려 넣은 모자는 ‘기본 그림에서 떼어 오기’로 옮겨요.');
  };
  const closeEyes = () => {
    if (full) return;
    editor.pointerUp();
    const made = officeWear.addFace('눈 감기', officeClosedEyes(base, eyes.poses, heads));
    if (made) { officeWear.setFace(made); say('시선 탭에서 잡아 둔 눈 자리로 만들었어요. 마음에 들게 고쳐 보세요.'); }
  };
  const remove = () => {
    if (!item) return;
    editor.pointerUp();
    const name = item.name;
    officeWear.remove(kind, item.id);
    // 누른 단추가 사라진다: 포커스를 이 탭에 남긴다(문서 바닥으로 떨어지면 다음 키가 사무실 무대로 간다).
    host.current?.focus({ preventScroll: true });
    say(`‘${name}’ 지웠어요. 되돌리기로 되살릴 수 있어요.`);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing || (event.target as HTMLElement).closest('input:not([type=range]):not([type=checkbox]), textarea, select')) return;
    const { code, altKey, shiftKey } = event, ctrl = event.ctrlKey || event.metaKey, digit = /^Digit(\d)$/.exec(code);
    if (ctrl && !altKey && (code === 'KeyZ' || (code === 'KeyY' && !shiftKey))) travel(code === 'KeyY' || shiftKey);
    else if (altKey && !ctrl && !shiftKey && digit) { if (kind === 'face') { editor.pointerUp(); officeWear.pickFace(Number(digit[1])); } } else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const unread = useSyncExternalStore(officeAnimation.subscribe, () => !!officeAnimation.getState().error);
  const canUndo = officeWear.canUndo(), canRedo = officeWear.canRedo();
  const history = { canUndo, canRedo, undo: () => travel(false), redo: () => travel(true) };

  if (!wear.ready || wear.locked) {
    return (
      <section ref={host} className="office-wear" aria-label="표정과 모자" data-office-keys="" tabIndex={-1}>
        <p className="office-deco-help" role="status">{wear.locked ? '더 새로운 버전에서 만든 표정과 모자예요. 앱을 업데이트하면 여기서도 고칠 수 있어요.' : unread ? '저장해 둔 표정과 모자를 읽지 못해 지금은 고칠 수 없어요. 사무실을 다시 열어 주세요.' : '표정과 모자를 여는 중이에요.'}</p>
      </section>
    );
  }
  const list = kind === 'face' ? doc.faces : doc.gears, pictures = item ? artOf(doc, part, id) : {};
  return (
    <section ref={host} className="office-wear" aria-label="표정과 모자" data-office-keys="" tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="office-deco-steps" role="group" aria-label="그릴 것">
        {([['face', '표정', doc.faces.length, OFFICE_FACES_MAX], ['gear', '모자 · 쓰는 것', doc.gears.length, OFFICE_GEARS_MAX]] as const).map(([value, name, count, max]) => (
          <button key={value} type="button" className="office-deco-step" aria-pressed={kind === value} onClick={() => { editor.pointerUp(); setKind(value); say(''); }}>{name} <small>{count}/{max}</small></button>
        ))}
      </div>
      <div className="office-wear-cards" role="group" aria-label={kind === 'face' ? '지금 표정' : '쓰는 것'}>
        {kind === 'face' && <WearCard name="기본" hint="Alt+0" pixels={thumbs.bare} pressed={!face} onPick={() => { editor.pointerUp(); officeWear.setFace(''); say(''); }} />}
        {list.map((one, n) => (
          <WearCard key={one.id} name={one.name || '이름 없음'} hint={kind === 'face' ? (n < 9 ? 'Alt+' + (n + 1) : '') : n ? '' : 'H'} pixels={thumbs[kind].get(one.id)!}
            pressed={one.id === id} worn={kind === 'gear' ? officeGearState(now, one.id) : undefined}
            onPick={() => { editor.pointerUp(); if (kind === 'face') officeWear.setFace(one.id); else setGearId(one.id); say(''); }} />
        ))}
        <button type="button" className="office-wear-card office-wear-new" aria-disabled={full} title={full ? '더 만들 자리가 없어요. 안 쓰는 것을 지우면 만들 수 있어요.' : undefined} onClick={add}>
          <span><Plus size={18} aria-hidden /></span><b>새로 만들기</b>
        </button>
      </div>

      {item && (
        <div className="office-wear-item">
          <DecoText key={id} label={kind === 'face' ? '표정 이름' : '쓰는 것 이름'} value={item.name} max={OFFICE_WEAR_NAME_MAX} placeholder="이름" onCommit={(name) => { officeWear.rename(kind, id, name.trim() || item.name); }} />
          <button type="button" className="office-deco-btn" aria-label="앞으로 옮기기" title="앞으로 옮기기" aria-disabled={list[0].id === id} onClick={() => { officeWear.move(kind, id, -1); }}><ChevronLeft size={13} aria-hidden /></button>
          <button type="button" className="office-deco-btn" aria-label="뒤로 옮기기" title="뒤로 옮기기" aria-disabled={list[list.length - 1].id === id} onClick={() => { officeWear.move(kind, id, 1); }}><ChevronRight size={13} aria-hidden /></button>
          <button type="button" className="office-deco-btn" onClick={remove}>지우기</button>
        </div>
      )}
      {kind === 'gear' && gear && (
        <div className="office-deco-steps" role="group" aria-label="지금 어떻게 할까요">
          {STATES.map(([state, name, title]) => (
            <button key={name} type="button" className="office-deco-step" title={title || undefined} aria-pressed={officeGearState(now, gear.id) === state} onClick={() => { officeWear.setGear(gear.id, state); }}>{name}</button>
          ))}
        </div>
      )}

      {kind === 'face' && face && (
        <label className="office-px-check"><input type="checkbox" checked={doc.blink.on && doc.blink.face === id} onChange={(event) => { officeWear.setBlink(id, event.currentTarget.checked); }} />기본 얼굴로 가만히 있을 때 가끔 이 표정으로 깜빡이기</label>
      )}

      {item && (
        <div className="office-wear-aim">
          <div className="office-deco-steps" role="group" aria-label="그리는 방향">
            {POSES.filter(([value]) => kind === 'gear' || OFFICE_FACE_DIRS.includes(value)).map(([value, name]) => (
              <button key={value} type="button" className="office-deco-step" data-dot={pictures[value] ? 'on' : undefined} aria-pressed={dir === value} onClick={() => { editor.pointerUp(); setDir(value); setNotice(''); }}>{name}</button>
            ))}
          </div>
          {kind === 'gear' && (
            <div className="office-deco-steps" role="group" aria-label="그릴 때">
              {([[false, '썼을 때'], [true, '벗었을 때']] as const).map(([value, name]) => (
                <button key={name} type="button" className="office-deco-step" data-dot={Object.keys(value ? gear!.off : gear!.on).length ? 'on' : undefined} aria-pressed={off === value}
                  onClick={() => { editor.pointerUp(); setOff(value); setNotice(''); if (value && mode === 'tear') setMode('draw'); }}>{name}</button>
              ))}
            </div>
          )}
        </div>
      )}

      {(item || kind === 'face') && (
        <div className="office-wear-more">
          {kind === 'face' && officeHasEyes(eyes.poses) && <button type="button" className="office-deco-btn" aria-disabled={full} onClick={closeEyes}>눈 감은 표정 만들기</button>}
          {kind === 'gear' && gear && <button type="button" className="office-deco-btn" aria-pressed={mode === 'tear'} onClick={() => turn('tear')}>기본 그림에서 떼어 오기</button>}
          {item && <button type="button" className="office-deco-btn" aria-pressed={mode === 'head'} onClick={() => turn('head')}>머리 자리 맞추기</button>}
          {item && (
            <div className="office-deco-steps" role="group" aria-label="그림판에 보이는 데">
              {([[true, '머리 크게'], [false, '전체']] as const).map(([value, name]) => (
                <button key={name} type="button" className="office-deco-step" aria-pressed={close === value} onClick={() => { editor.pointerUp(); setClose(value); }}>{name}</button>
              ))}
            </div>
          )}
          {kind === 'face' && !face && !officeHasEyes(eyes.poses) && <p className="office-deco-help">시선 탭에서 눈 자리를 잡아 두면 눈 감은 표정을 저절로 만들어 드려요.</p>}
        </div>
      )}

      {item && mode === 'head' && (
        <HeadBox key={dir} pixels={dressed(dir, kind === 'gear' ? officeGearSet({ face: now.face, gear: [] }, id, off ? '-' : '+') : { face: id, gear: [] })} view={close ? officeHeadView(box, 10) : WHOLE} side={side} box={box} history={history}
          onBox={(next) => { officeWear.setHead(dir, next); }} onDone={() => say('')} onGuess={() => { const guess = officeHeadGuess(base)[dir]; if (guess) officeWear.setHead(dir, guess); }} />
      )}
      {item && kind === 'gear' && mode === 'tear' && (
        <Tear art={drawn.avatar} dir={dir} view={close ? officeHeadView(box, 6) : BODY} side={side}
          onDone={() => say('')}
          onTake={(marks, force) => {
            const from = officeArtCopy(art.getState().avatar), torn = officeTorn(from, marks, gear!.on, heads), why = tear(torn.art, force);
            if (why) return why;
            officeWear.draw('on', id, torn.on, { from, to: officeArtCopy(torn.art) });
            officeWear.setGear(id, '+');
            setOff(false);
            say('모자로 옮겼어요. 벗은 머리는 ‘그림 · 옷장’에서 그려 주세요. 옮기기 전 모습은 옷장에 있어요.');
            return '';
          }} />
      )}
      {drawing && (
        <OfficePixelPane editor={editor} art={art} boardMax={{ w: side, h: side }} body={body} guide={{ body: BODY, seat: null, view }} history={history}
          hint={notice || (picture ? '그린 점만 캐릭터 위를 덮어요. 지우개로 지우면 원래 모습이 보여요.' : part === 'off' ? '비워 두면 벗었을 때 아무것도 보이지 않아요. 등 뒤로 젖혀진 후드 같은 것을 그려요.' : '이 방향은 비어 있어요. 비워 두면 이쪽을 볼 때 나오지 않아요.')} />
      )}
      {!item && (
        <>
          <p className="office-deco-help" role="status">{notice || (kind === 'face' ? '표정을 만들면 사무실에서 Alt+숫자로 바로 지어요. 원래 얼굴은 그대로 두고 그 위에 그려요.' : '모자나 후드, 안경을 만들면 사무실에서 H로 쓰고 벗어요. 옷을 갈아입어도 쓴 채예요.')}</p>
          {(canUndo || canRedo) && (
            <div className="office-deco-row">
              <button type="button" className="office-deco-btn" aria-disabled={!canUndo} onClick={() => travel(false)}>되돌리기</button>
              <button type="button" className="office-deco-btn" aria-disabled={!canRedo} onClick={() => travel(true)}>다시 하기</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** 목록의 한 칸. worn: 쓰는 것의 지금 상태(쓰고 있으면 점). */
function WearCard({ name, hint, pixels, pressed, worn, onPick }: { name: string; hint: string; pixels: OfficePixels; pressed: boolean; worn?: '+' | '-' | ''; onPick: () => void }) {
  return (
    <button type="button" className="office-wear-card" aria-pressed={pressed} title={name} onClick={onPick}>
      <OfficePixelThumb pixels={pixels} rev={0} scale={Math.max(1, Math.floor(48 / pixels.w))} />
      <b data-dot={worn === '+' ? 'on' : worn === '-' ? 'off' : undefined}>{name}</b>
      {hint && <kbd>{hint}</kbd>}
    </button>
  );
}

/** 머리 자리: 상자 안을 끌면 옮기고, 밖에서 끌면 새로 그린다. */
function HeadBox({ pixels, view, side, box, history, onBox, onGuess, onDone }: {
  pixels: OfficePixels; view: OfficePixelRect; side: number; box: OfficeHeadBox; history: { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void };
  onBox: (box: OfficeHeadBox) => void; onGuess: () => void; onDone: () => void;
}) {
  const [draft, setDraft] = useState<OfficeHeadBox | null>(null), held = useRef<{ x: number; y: number; from: OfficeHeadBox | null } | null>(null), last = useRef<OfficeHeadBox | null>(null);
  const shown = draft ?? box;
  // 끄는 동안 상자가 옮겨져도 보이는 데가 따라 움직이면 손과 어긋난다: 연 때의 데를 쓴다.
  const [fixed] = useState(view), shownView = fixed.w === view.w ? fixed : view;
  const inX = (x: number) => Math.max(0, Math.min(OFFICE_SPRITE_W - 1, x - OFFICE_BODY_X)), inY = (y: number) => Math.max(0, Math.min(OFFICE_SPRITE_H - 1, y - OFFICE_BODY_Y));
  const moved = (from: OfficeHeadBox, dx: number, dy: number): OfficeHeadBox => ({ ...from, x: Math.max(0, Math.min(OFFICE_SPRITE_W - from.w, from.x + dx)), y: Math.max(0, Math.min(OFFICE_SPRITE_H - from.h, from.y + dy)) });
  const put = (next: OfficeHeadBox | null) => { last.current = next; setDraft(next); };
  return (
    <>
      <OfficeWearBoard pixels={pixels} view={shownView} side={side} label="머리 자리. 상자를 끌거나 방향키로 옮깁니다." boxes={[{ ...shown, x: shown.x + OFFICE_BODY_X, y: shown.y + OFFICE_BODY_Y }]}
        onPress={(x, y) => { const bx = x - OFFICE_BODY_X, by = y - OFFICE_BODY_Y; held.current = { x, y, from: bx >= box.x && by >= box.y && bx < box.x + box.w && by < box.y + box.h ? box : null }; }}
        onDrag={(x, y) => { const at = held.current; if (at) put(at.from ? moved(at.from, x - at.x, y - at.y) : between(inX(at.x), inY(at.y), inX(x), inY(y))); }}
        onDrop={(kept) => {
          const next = last.current;
          held.current = null;
          put(null);
          // 너무 작은 상자(그냥 누른 것)는 없던 일이다.
          if (kept && next && next.w >= 4 && next.h >= 4 && (next.x !== box.x || next.y !== box.y || next.w !== box.w || next.h !== box.h)) onBox(next);
        }}
        onArrow={(dx, dy) => { const next = moved(box, dx, dy); if (next.x !== box.x || next.y !== box.y) onBox(next); }} onEsc={onDone} />
      <p className="office-deco-help">머리를 상자로 감싸 주세요. 상자 안을 끌면 옮겨지고, 밖에서 끌면 새로 그려져요. 상자를 옮기면 표정과 모자도 함께 가요. 이 옷에만 적혀요.</p>
      <div className="office-deco-row">
        <button type="button" className="office-deco-btn office-deco-btn--main" onClick={onDone}>다 했어요</button>
        <button type="button" className="office-deco-btn" onClick={onGuess}>그림에서 다시 잡기</button>
        <button type="button" className="office-deco-btn" aria-disabled={!history.canUndo} onClick={history.undo}>되돌리기</button>
        <button type="button" className="office-deco-btn" aria-disabled={!history.canRedo} onClick={history.redo}>다시 하기</button>
      </div>
    </>
  );
}

/** 기본 그림에서 떼어 오기: 모자의 점을 고른다. 방향을 바꿔 가며 고르고 한 번에 옮긴다. */
function Tear({ art, dir, view, side, onTake, onDone }: {
  art: OfficeArt; dir: OfficeFacing; view: OfficePixelRect; side: number; onTake: (marks: OfficeTearMarks, force: boolean) => string; onDone: () => void;
}) {
  const [tool, setTool] = useState<typeof TEAR[number][0]>('box'), [marks, setMarks] = useState<OfficeTearMarks>({}), [draft, setDraft] = useState<OfficePixelRect | null>(null), [why, setWhy] = useState('');
  const held = useRef<{ x: number; y: number; at: OfficePixelRect | null } | null>(null);
  const pixels = useMemo(() => officeWiden(cloneOfficePixels(art[dir])), [art, dir]), tint = useMemo(() => officeTearShown(marks[dir], '#ff5c8a'), [marks, dir]);
  const mark = (rect: OfficePixelRect, on: boolean) => { setWhy(''); setMarks((was) => ({ ...was, [dir]: officeTearMark(was[dir], art[dir], { ...rect, x: rect.x - OFFICE_BODY_X, y: rect.y - OFFICE_BODY_Y }, on) })); };
  const brush = (x: number, y: number) => {
    const from = held.current!, steps = Math.max(1, Math.abs(x - from.x), Math.abs(y - from.y));
    for (let i = 0; i <= steps; i++) mark({ x: Math.round(from.x + (x - from.x) * i / steps), y: Math.round(from.y + (y - from.y) * i / steps), w: 1, h: 1 }, tool === 'brush');
    held.current = { x, y, at: null };
  };
  const chosen = POSES.flatMap(([key, name]) => (officeTearCount(marks[key]) ? [name] : []));
  const take = (force: boolean) => { if (chosen.length) setWhy(onTake(marks, force)); };
  return (
    <>
      <div className="office-deco-steps" role="group" aria-label="고르는 방법">
        {TEAR.map(([value, name]) => <button key={value} type="button" className="office-deco-step" aria-pressed={tool === value} onClick={() => setTool(value)}>{name}</button>)}
      </div>
      <OfficeWearBoard key={dir} pixels={pixels} tint={tint} view={view} side={side} label="모자로 옮길 점을 끌어서 고릅니다." boxes={draft ? [draft] : []}
        onPress={(x, y) => { held.current = { x, y, at: { x, y, w: 1, h: 1 } }; if (tool === 'box') setDraft(held.current.at); else brush(x, y); }}
        onDrag={(x, y) => { const at = held.current; if (!at) return; if (tool !== 'box') brush(x, y); else { at.at = between(at.x, at.y, x, y); setDraft(at.at); } }}
        onDrop={(kept) => { const at = held.current?.at; held.current = null; setDraft(null); if (kept && at && tool === 'box') mark(at, true); }} onEsc={onDone} />
      <p className="office-deco-help">캐릭터에 그려 둔 모자의 점을 골라 주세요. 네 방향을 오가며 고른 뒤 한 번에 옮겨요.</p>
      {why && <p className="office-deco-note" role="alert">{why} 그래도 옮기면 지금 그림은 패널을 닫기 전까지만 되돌리기로 되살릴 수 있어요.</p>}
      <div className="office-deco-row">
        <button type="button" className="office-deco-btn office-deco-btn--main" aria-disabled={!chosen.length} onClick={() => take(false)}>{chosen.length ? `옮기기 (${chosen.join(' · ')})` : '옮기기'}</button>
        {why && <button type="button" className="office-deco-btn" onClick={() => take(true)}>그래도 옮기기</button>}
        <button type="button" className="office-deco-btn" onClick={onDone}>그만두기</button>
      </div>
    </>
  );
}
