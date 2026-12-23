/**
 * 색 맞춰 가져오기 — 다른 옷에 그린 동작을 이 옷의 색으로 바꿔 가져온다(bring). 같은 화면으로 '지금 그림 색에 맞추기'(match — 이 옷의 그림 색을
 * 고친 뒤 이미 그린 동작의 색을 따라가게)도 한다. 색의 짝은 domain/officeActsColors.ts 가 찾고, 사람이 눌러 고친 짝이 먼저다.
 *
 * 바꾸는 것은 색뿐이다. 모양이 다른 곳(목도리 · 긴 자락)은 만들어 주지 않으므로, 서 있는 그림끼리 겹쳐 보아 다른 자리를 깜빡여 보인다.
 * 셈은 이 화면이 열려 있는 동안만 한다. 가져온 뒤에는 서로 따로다.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowRight } from 'lucide-react';
import { OFFICE_ACTS, OFFICE_CLIPS, officeClipsOf } from '../domain/officeActs';
import type { OfficeActId } from '../domain/officeActs';
import { officeActs } from '../domain/officeActsBook';
import { officeOtherOutfits, officeOutfitName } from '../domain/officeActsCloset';
import type { OfficeClosetMark } from '../domain/officeActsCloset';
import { officeColorFit, officeColorPlan, officeColorsOf, officeSlotPictures, recolorOfficeSlots } from '../domain/officeActsColors';
import type { OfficeActsDoc } from '../domain/officeActsDoc';
import { officeAnimation as anim, officeHandDrawn } from '../domain/officeAnimation';
import type { OfficeAnimationSlot } from '../domain/officeAnimation';
import type { OfficePixels } from '../domain/officePixels';
import { OFFICE_FACINGS } from '../domain/officeSprite';
import type { OfficeArt } from '../domain/officeSprite';
import { DecoActions, DecoGroup } from './OfficeDecoKit';
import { OfficeColorPalette, OfficePixelThumb, paintOfficeCanvas } from './OfficePixelPane';
import './office-acts.css';

/** 가져온 일: 알릴 말, 한 번에 되돌리기, 아직 그대로인가(그 뒤에 고쳤으면 되돌리기는 동작마다의 기록이 맡는다). */
export interface OfficeActsTaken { says: string; undo: () => void; kept: () => boolean }

const FACES = { D: '앞', U: '뒤', L: '왼쪽', R: '오른쪽' } as const;
const handActs = (slots: readonly OfficeAnimationSlot[]): Set<OfficeActId> => new Set(officeHandDrawn(slots).map((index) => OFFICE_CLIPS[index].act));

/** 다른 자리만 칠한 그림을 강조색으로 깜빡인다. */
function DiffMark({ pixels }: { pixels: OfficePixels }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current, ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    paintOfficeCanvas(canvas, pixels);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = getComputedStyle(canvas).color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'source-over';
  }, [pixels]);
  return <canvas ref={ref} className="office-acts-diff" width={pixels.w} height={pixels.h} aria-hidden="true" />;
}

export function OfficeActsImport({ mode, art, closet, onClose, onTaken }: {
  mode: 'bring' | 'match'; /** 지금 캐릭터(이 옷)의 서 있는 그림. */ art: OfficeArt; closet: readonly OfficeClosetMark[];
  onClose: () => void; onTaken: (taken: OfficeActsTaken) => void;
}) {
  const book = useSyncExternalStore(officeActs.subscribe, officeActs.getState);
  const others = useMemo(() => officeOtherOutfits(book.outfits, book.outfit), [book.outfits, book.outfit]);
  const match = mode === 'match';
  const [chosenId, setChosenId] = useState('');
  const from = match ? book.outfit : others.some((one) => one.id === chosenId) ? chosenId : others[0]?.id ?? '';
  const [found, setFound] = useState<{ id: string; doc: OfficeActsDoc | null } | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<OfficeActId> | null>(null);
  const [chosen, setChosen] = useState<ReadonlyMap<string, string>>(new Map());
  const [pair, setPair] = useState('');
  const [all, setAll] = useState(false);
  // 열면 포커스를 여기에 둔다: 누른 단추가 사라져도 키가 무대로 새지 않고, Esc 로 닫힌다. 닫으면 그림판이 스스로 가져간다.
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => { host.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    let gone = false;
    setPicked(null);
    setChosen(new Map());
    setPair('');
    void officeActs.peek(from).then((doc) => { if (!gone) setFound({ id: from, doc }); });
    return () => { gone = true; };
  }, [from]);

  const doc = found?.id === from ? found.doc : null;
  const mine = useMemo(() => handActs(anim.getState().slots), []);
  const acts = useMemo(() => { const hand = doc ? handActs(doc.slots) : new Set<OfficeActId>(); return OFFICE_ACTS.filter((one) => hand.has(one.act)); }, [doc]);
  // 이미 그린 행동은 처음에 꺼 둔다(켜면 덮는다). 색 맞추기는 이 옷의 것 전부다.
  const on = (act: OfficeActId) => (match ? true : picked ? picked.has(act) : !mine.has(act));
  const clips = acts.filter((one) => on(one.act)).flatMap((one) => officeClipsOf(one.act));
  const key = clips.join();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const source = useMemo(() => (doc ? clips.map((index) => doc.slots[index]) : []), [doc, key]);
  const base = doc?.base ?? art;
  const colors = useMemo(() => officeColorsOf([...officeSlotPictures(source), ...OFFICE_FACINGS.map((dir) => base[dir])]), [source, base]);
  const plan = useMemo(() => officeColorPlan(colors, base, art, chosen), [colors, base, art, chosen]);
  const fit = useMemo(() => officeColorFit(base, art, plan), [base, art, plan]);
  const palette = useMemo(() => officeColorsOf(OFFICE_FACINGS.map((dir) => art[dir])), [art]);
  const moved = colors.filter((hex) => plan.get(hex) !== hex), still = colors.filter((hex) => plan.get(hex) === hex);
  const nothing = !clips.length || (match && !moved.length);

  const toggle = (act: OfficeActId) => setPicked(new Set(acts.filter((one) => (one.act === act ? !on(act) : on(one.act))).map((one) => one.act)));
  const choose = (to: string | null) => {
    const next = new Map(chosen);
    if (to === null) next.delete(pair); else next.set(pair, to);
    setChosen(next);
  };
  const take = () => {
    if (!doc || nothing) return;
    const before = anim.getState().slots, made = recolorOfficeSlots(source, plan), was = officeActs.base();
    const next = new Map(clips.flatMap((index, i) => (before[index] === made[i] ? [] : [[index, made[i]] as const])));
    anim.assign(next);
    if (match) officeActs.rebase(art);
    const kept = () => [...next].every(([index, slot]) => anim.getState().slots[index] === slot);
    const count = acts.filter((one) => on(one.act)).length;
    onTaken({
      says: match ? '그려 둔 동작의 색을 지금 그림에 맞췄어요.' : `동작 ${count}가지를 이 옷의 색으로 가져왔어요.`,
      kept,
      undo: () => {
        if (!kept()) return;
        for (const index of next.keys()) { anim.undo(index); anim.setEnabled(index, before[index].enabled); }
        if (match && was) officeActs.rebase(was);
      },
    });
  };

  const pairs = (list: readonly string[]) => (
    <div className="office-acts-pairs">
      {list.map((hex) => (
        <button key={hex} type="button" className="office-acts-pair" aria-pressed={pair === hex} data-chosen={chosen.has(hex) || undefined}
          aria-label={plan.get(hex) === hex ? `${hex} 그대로` : `${hex} 을(를) ${plan.get(hex)} 로`} onClick={() => setPair(pair === hex ? '' : hex)}>
          <i style={{ background: hex }} />{plan.get(hex) !== hex && <><ArrowRight size={11} aria-hidden /><i style={{ background: plan.get(hex) }} /></>}
        </button>
      ))}
    </div>
  );
  return (
    <div ref={host} className="office-acts-import" tabIndex={-1} onKeyDown={(event) => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); onClose(); } }}>
      {!match && (
        <DecoGroup id="office-acts-from" title="어느 옷에서">
          <div className="office-acts-outfits" role="group" aria-labelledby="office-acts-from">
            {others.map((one) => (
              <button key={one.id} type="button" className="office-deco-btn" aria-pressed={one.id === from} onClick={() => setChosenId(one.id)}>
                {officeOutfitName(one, closet)} <span>{one.drawn.length}가지</span>
              </button>
            ))}
          </div>
        </DecoGroup>
      )}
      {found?.id === from && !doc && <p className="office-deco-note" role="alert">이 옷의 동작을 읽지 못했어요.</p>}
      {doc && (
        <>
          {!match && (
            <DecoGroup id="office-acts-which" title="가져올 동작">
              <div className="office-acts-which" role="group" aria-labelledby="office-acts-which">
                {acts.map((one) => (
                  <label key={one.act} className="office-px-check">
                    <input type="checkbox" checked={on(one.act)} onChange={() => toggle(one.act)} />{one.name}
                    {mine.has(one.act) && <span>{on(one.act) ? '이 옷의 것을 덮어요' : '이미 그렸어요'}</span>}
                  </label>
                ))}
              </div>
            </DecoGroup>
          )}
          <DecoGroup id="office-acts-colors" title={match ? '지금 그림 색에 맞추기' : '색 맞추기'}>
            <p className="office-deco-help">{moved.length ? '왼쪽 색을 오른쪽 색으로 바꿔요. 누르면 다른 색을 고를 수 있어요.' : match ? '바꿀 색이 없어요. 그려 둔 동작이 지금 그림의 색과 같아요.' : '바꿀 색이 없어요. 그대로 가져와요.'}</p>
            {moved.length > 0 && pairs(moved)}
            {still.length > 0 && <button type="button" className="office-acts-more" aria-expanded={all} onClick={() => setAll(!all)}>그대로 두는 색 {still.length}가지 {all ? '접기' : '보기'}</button>}
            {all && pairs(still)}
            {pair && plan.has(pair) && (
              <div className="office-acts-choose">
                <span>이 색을 무엇으로 바꿀까요?</span>
                <OfficeColorPalette label="이 옷의 색" colors={palette} value={plan.get(pair)!} onPick={(hex) => choose(hex)} />
                <div className="office-deco-row">
                  <button type="button" className="office-deco-btn" onClick={() => choose(pair)}>그대로 두기</button>
                  <button type="button" className="office-deco-btn" aria-disabled={!chosen.has(pair)} onClick={() => { if (chosen.has(pair)) choose(null); }}>처음 짝으로</button>
                </div>
              </div>
            )}
          </DecoGroup>
          <DecoGroup id="office-acts-fit" title="서 있는 그림에 맞춰 본 모습">
            <div className="office-acts-fit">
              {OFFICE_FACINGS.map((dir) => (
                <figure key={dir}>
                  <div><OfficePixelThumb pixels={fit.shown[dir]} rev={0} scale={2} className="office-px-walk" /><DiffMark pixels={fit.differs[dir]} /></div>
                  <figcaption>{FACES[dir]}</figcaption>
                </figure>
              ))}
            </div>
            <p className="office-deco-help">
              {fit.same === 1 ? '지금 모습과 똑같아요.' : `지금 모습과 ${Math.min(99, Math.round(fit.same * 100))}% 같아요. 깜빡이는 곳은 모양이 달라요 — 가져온 뒤 동작마다 손보면 돼요.`}
            </p>
          </DecoGroup>
        </>
      )}
      <DecoActions>
        <button type="button" className="office-deco-btn office-deco-btn--main" aria-disabled={!doc || nothing} onClick={take}>{match ? '색 맞추기' : `동작 ${acts.filter((one) => on(one.act)).length}가지 가져오기`}</button>
        <button type="button" className="office-deco-btn" onClick={onClose}>그만두기</button>
      </DecoActions>
    </div>
  );
}
