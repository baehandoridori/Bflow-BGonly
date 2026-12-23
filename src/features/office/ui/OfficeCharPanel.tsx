/**
 * 내 캐릭터 그리기 패널 — 서 있는 그림 네 장(앞·뒤·왼쪽·오른쪽)을 도트 편집기로 고친다. 걷는 그림은 그 네 장에서 계산으로
 * 만들어지고(domain/officeSprite.ts), 아래의 걷는 미리 보기가 그것을 보여 준다. 탭 넷: 그림 · 옷장 / 동작 애니메이션 / 표정 · 모자 / 시선.
 *
 * 그리는 그림판은 domain/officeArtStore.ts 가 쥔 내 캐릭터 바로 그것이다: 점을 찍으면 편집기가 store 에 알리고(touchAvatar),
 * 무대가 그것을 듣고 사무실의 내 캐릭터를 다시 그린다. 한 획이 끝날 때마다 이 PC 에 저장된다.
 *
 * 뼈대 뒷판: 기본 캐릭터의 같은 포즈를 그림판 뒤에 흐리게 비춘다(비우고 새로 그릴 때 몸의 자리를 잡는 용도).
 *
 * 빈 방향: 어떤 방향의 그림이 통째로 비어 있으면 사무실은 그 방향만 기본 캐릭터로 대신 그린다(domain/officeSprite.ts 의
 * officeArtShown — 저장된 그림은 빈 채로 둔다). 뼈대 뒷판 때문에 빈 그림판이 비어 보이지 않을 수 있어, 포즈 단추에 작은 빈 네모로
 * 표시하고 한 줄로 알린다. 그 한 줄은 그림판 아래의 알림 줄에 띄운다(편집기가 할 말이 없을 때) — 그림판 위에 두면 빈 방향에 첫 점을
 * 찍는 순간 줄이 사라지면서 그림판이 밀려 올라가, 긋던 획이 세 점 아래로 꺾였다. 걷는 미리 보기도 사무실과 같은 그림을 보여 준다.
 *
 * 패널의 폭은 네 탭이 같다(탭마다 바뀌면 옆의 사무실 화면까지 함께 줄었다 늘었다 했다). 보통 폭은 이 패널의 것(domain/officePanelSize.ts 의 OFFICE_CHAR_PANEL —
 * 시선 탭의 얼굴 칸이 줄지 않고 동작 탭의 단추도 줄이지 않는 500, 좁은 창에서는 380 — ui/office-animator.css)이다. 머리의 '크게 보기'나
 * 왼쪽 가장자리 끌기로 크게 볼 수 있고(ui/OfficePanelSize.tsx — 꾸미기 패널과 같은 부품), 그림판들은 그 크기를 따른다(동작 탭의 그림판은 사무실 화면이 낮으면 시간 줄이 함께
 * 보이게 더 작아진다 — domain/officeAnimation.ts 의 officeAnimationBoard). 크기는 size · onSize 를 받으면 그것(개인 설정의
 * officePanelSize.char — officePanelPrefs.ts), 아니면 이 실행 동안만 기억한다.
 *
 * 옷을 갈아입는 일(입기 · 기본 캐릭터로)은 그림판의 되돌리기에 이름표(OFFICE_OUTFIT_MARK)를 붙인다: 그 일을 되돌리거나 다시 하면
 * 액팅도 그 옷의 벌로 돌아간다(되돌리기 한 번으로 그림과 동작이 함께 돌아온다 — domain/officeActsBook.ts).
 *
 * 저장: 네 탭 모두 바꿀 때마다 저절로 저장되고, 그것을 '보관' 묶음의 같은 자리에 같은 꼴로 알린다. 쓰지 못했을 때만 '다시 저장'이 선다
 * (동작은 다음에 고칠 때까지, 시선은 다시 바꿀 때까지 다시 쓰지 않으므로 이 단추가 다시 쓰는 길이다). 읽지 못했을 때는 그 탭이 안내한다.
 * 칭호와 내 방구 색은 그림과 무관하므로 탭 밖의 공통 자리(맨 아래)에 둔다. 내 방구 색도 내 캐릭터와 같은 파일에 저장된다.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useAuthStore } from '@/stores/useAuthStore';
import { OFFICE_ACTS_WEAR } from '@/shared/officeActs';
import type { OfficeFacing } from '@/shared/officeLayout';
import type { OfficeTitle } from '@/shared/officeTogether';
import { eyeStore } from '../domain/eyeStore';
import { officeActs, OFFICE_ACTS_WRITE_ERROR } from '../domain/officeActsBook';
import { officeActsLine } from '../domain/officeActsSync';
import { officeAnimation } from '../domain/officeAnimation';
import type { OfficeArtStore } from '../domain/officeArtStore';
import { OFFICE_GAS_COLORS, OFFICE_GAS_DEFAULT_COLOR } from '../domain/officeGas';
import { OFFICE_CHAR_PANEL } from '../domain/officePanelSize';
import type { OfficePanelSize } from '../domain/officePanelSize';
import { OfficePixelEditor } from '../domain/officePixelEditor';
import { buildOfficeFrames, officeArtShown, officeDefaultArt, officeEmptyPoses } from '../domain/officeSprite';
import type { OfficeArt } from '../domain/officeSprite';
import { officeWear } from '../domain/officeWear';
import { OfficeHeadPins } from '../domain/officeWearDraw';
import { OfficeSettleContext } from './OfficeDecoBits';
import { OfficeKitAsk, useOfficeKitLine } from './OfficeKitNote';
import { DecoActions, DecoGroup, DecoHead, DecoHelp } from './OfficeDecoKit';
import { OfficePanelFitContext, OfficePanelGrip, OfficePanelSizeButton, useOfficePanelSizing } from './OfficePanelSize';
import { OfficeTitleEdit } from './OfficeTitle';
import { OfficePixelPane, OfficePixelThumb } from './OfficePixelPane';
import { OfficeWardrobe, OFFICE_OUTFIT_MARK, OFFICE_WARDROBE_FORCE_NOTE, officeWearOutfit } from './OfficeWardrobe';
import type { OfficeWardrobeHandle } from './OfficeWardrobe';
import { OfficeAnimator } from './OfficeAnimator';
import { OfficeEyes } from './OfficeEyes';
import { OfficeWearTab } from './OfficeWearTab';
import { useOfficeActsView } from './useOfficeActs';

const POSES: ReadonlyArray<{ key: OfficeFacing; name: string }> = [
  { key: 'D', name: '앞' }, { key: 'U', name: '뒤' }, { key: 'L', name: '왼쪽' }, { key: 'R', name: '오른쪽' },
];
/** 걷는 미리 보기의 장 순서(한 발, 서기, 다른 발, 서기)와 한 장의 시간. */
const WALK_ORDER = [1, 0, 2, 0] as const, WALK_STEP_MS = 160;
/** 패널의 네 탭(그림 · 옷장 / 동작 애니메이션 / 표정 · 모자 / 시선). */
export type OfficeCharTab = 'draw' | 'animate' | 'wear' | 'eyes';
type CharTab = OfficeCharTab;
/** 개인 설정을 받지 않을 때 이 실행 동안 기억하는 크기(패널을 닫았다 열어도 남는다). */
let runSize: OfficePanelSize = { wide: false, width: OFFICE_CHAR_PANEL.wideDefault };

/** 걷는 미리 보기. 움직임을 줄였으면 지금 포즈의 세 장(서기, 한 발, 다른 발)을 나란히 세워 보여 준다. */
function WalkPreview({ art, pose, reduce }: { art: OfficeArtStore; pose: OfficeFacing; reduce: boolean }) {
  const { avatar, rev } = useSyncExternalStore(art.subscribe, art.getState);
  // 그림판은 같은 객체로 남으므로 rev 가 바뀔 때 다시 만든다.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const frames = useMemo(() => buildOfficeFrames(officeArtShown(avatar)), [avatar, rev]);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (reduce) return undefined;
    const timer = window.setInterval(() => { if (!document.hidden) setStep((n) => (n + 1) % WALK_ORDER.length); }, WALK_STEP_MS);
    return () => window.clearInterval(timer);
  }, [reduce]);
  return (
    <div className="office-px-walks" role="img" aria-label={reduce ? '걷는 그림 세 장' : '네 방향으로 걷는 미리 보기'}>
      {reduce
        ? ([0, 1, 2] as const).map((frame) => <OfficePixelThumb key={frame} pixels={frames[`${pose}${frame}`]} rev={rev} scale={2} className="office-px-walk" />)
        : POSES.map(({ key }) => <OfficePixelThumb key={key} pixels={frames[`${key}${WALK_ORDER[step]}`]} rev={rev} scale={2} className="office-px-walk" />)}
    </div>
  );
}

/** 색을 직접 고르는 칸. 고르는 창을 닫을 때 한 번만 넘긴다(끄는 동안의 색마다 저장하지 않게). */
function GasColorPick({ value, onDone }: { value: string; onDone: (hex: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const input = ref.current;
    if (!input) return undefined;
    const onChange = () => { setDraft(null); done.current(input.value); };
    input.addEventListener('change', onChange);
    return () => input.removeEventListener('change', onChange);
  }, []);
  return <input ref={ref} type="color" className="office-deco-pick" value={draft ?? value} aria-label="방구 색 직접 고르기" onChange={(event) => setDraft(event.currentTarget.value)} />;
}

function GasColorSection({ art }: { art: OfficeArtStore }) {
  const gas = useSyncExternalStore(art.subscribe, () => art.getState().gas) ?? OFFICE_GAS_DEFAULT_COLOR;
  return (
    <DecoGroup id="office-char-gas" title="내 방구 색">
      <DecoActions label="내 방구 색">
        {OFFICE_GAS_COLORS.map((hex, index) => (
          <button key={hex} type="button" className="office-deco-sw" style={{ background: hex }} aria-label={`방구 색 ${index + 1}`} aria-pressed={gas === hex} onClick={() => art.setGasColor(hex)} />
        ))}
        <GasColorPick value={gas} onDone={(hex) => art.setGasColor(hex)} />
      </DecoActions>
      <DecoHelp>G를 누르면 이 색 가스가 나옵니다. 색을 바꿔 가며 뀌면 섞입니다. 이 PC에 저장되고, 아직 다른 사람 화면에는 보이지 않습니다.</DecoHelp>
    </DecoGroup>
  );
}

/**
 * 탭마다의 자동 저장 안내 — 같은 꼴의 한 줄이다. kit: 계정에도 저장되는지의 문장(시선은 domain/officeKitSync.ts 의 officeKitLine, 동작은
 * domain/officeActsSync.ts 의 officeActsLine).
 * 이 PC 에 바로 적는 것은 그대로이므로 앞 문장은 늘 '이 PC에 저장'이다.
 */
export function officeCharSaveLine(tab: CharTab, shared: boolean, kit = ''): string {
  if (tab === 'draw') return `내 캐릭터는 한 획을 그릴 때마다 이 PC에 저장됩니다. ${shared ? '함께 보는 사람들 화면에도 이 모습으로 보입니다.' : '아직 다른 사람 화면에는 보이지 않습니다.'}`;
  const what = tab === 'animate' ? '동작은' : tab === 'wear' ? '표정과 모자는' : '시선은';
  return `${what} 고칠 때마다 이 PC에 저장됩니다.${kit ? ' ' + kit : ''}${shared ? ` 함께 보는 사람들 화면에는 ${tab === 'eyes' ? '이 탭에서 나올 때' : '이 창을 닫을 때'} 한 번에 바뀌어요.` : ''}`;
}

/**
 * 저장 상태: 탭마다의 안내 한 줄과, 저장하지 못한 것. 쓰지 못한 것(동작 · 시선)은 어느 탭에서든 강조색 '다시 저장'과 함께 보인다.
 * 읽지 못한 것은 그 탭에서만 보인다(시선은 그 탭의 '처음으로'가 푼다).
 */
function CharSaveLine({ tab, note, shared }: { tab: CharTab; note: string; shared: boolean }) {
  const motion = useSyncExternalStore(officeAnimation.subscribe, () => officeAnimation.getState().error);
  const eyes = useSyncExternalStore(eyeStore.subscribe, eyeStore.getState);
  const motionWrite = motion === OFFICE_ACTS_WRITE_ERROR, eyesWrite = eyes.failed === 'write' && !!eyes.error;
  const outfit = useSyncExternalStore(officeActs.subscribe, () => officeActs.getState().outfit);
  const eyesLine = useOfficeKitLine('eyes'), actsLine = officeActsLine(useOfficeActsView(), tab === 'wear' ? OFFICE_ACTS_WEAR : outfit);
  return (
    <>
      {note && <p className="office-deco-note" role="alert">{note}</p>}
      {motion && (motionWrite || tab === 'animate' || tab === 'wear') && (
        <div className="office-deco-note office-char-fail" role="alert">
          <span>{motion}</span>
          {motionWrite && <button type="button" className="office-deco-btn office-deco-btn--main" onClick={() => officeAnimation.flush()}>다시 저장</button>}
        </div>
      )}
      {eyes.error && (eyesWrite || tab === 'eyes') && (
        <div className="office-deco-note office-char-fail" role="alert">
          <span>{eyes.error}</span>
          {eyesWrite && <button type="button" className="office-deco-btn office-deco-btn--main" onClick={() => eyeStore.save()}>다시 저장</button>}
        </div>
      )}
      {tab === 'eyes' && <OfficeKitAsk part="eyes" />}
      <DecoHelp>{officeCharSaveLine(tab, shared, tab === 'eyes' ? eyesLine : tab === 'draw' ? '' : actsLine)}</DecoHelp>
    </>
  );
}

/** 내 칭호를 정하는 데 필요한 것: 내 이름 · 지금의 칭호 · 정하기 · 무대로 돌아가기. */
export interface OfficeCharTitle { name: string; value: OfficeTitle | null; onSet(title: OfficeTitle | null): void; onSettle(): void }

/**
 * shared: 내 캐릭터가 함께 보는 사람들에게도 보인다(손님이거나, 사무실을 올린 뒤의 주인) — 저장 안내 글만 바뀐다.
 * title: 칭호를 정할 수 있을 때만 준다(같이 있기가 없거나 서버에 칭호가 없으면 '칭호' 묶음이 통째로 없다).
 * size · onSize: 패널의 크기(크게 보기)를 기억하는 개인 설정. 주지 않으면 이 실행 동안만 기억한다.
 * onTab: 탭을 바꿀 때마다(무대 아래 안내 줄을 탭에 맞출 때). 패널이 열릴 때는 늘 '그림 · 옷장'이다.
 */
export function OfficeCharPanel({ art, reduce, note, shared = false, title, onClose, size, onSize, onTab }: {
  art: OfficeArtStore; reduce: boolean; note: string; shared?: boolean; title?: OfficeCharTitle | null; onClose: () => void;
  size?: OfficePanelSize; onSize?: (next: OfficePanelSize) => void; onTab?: (tab: OfficeCharTab) => void;
}) {
  const userId = useAuthStore((store) => store.currentUser?.id ?? 'anonymous');
  const [tab, setTab] = useState<CharTab>('draw');
  const [kept, setKept] = useState<OfficePanelSize>(runSize);
  const sizing = useOfficePanelSizing({
    size: size ?? kept,
    onSize: (next) => { if (onSize) onSize(next); else { runSize = next; setKept(next); } },
    spec: OFFICE_CHAR_PANEL,
  });
  const wardrobe = useRef<OfficeWardrobeHandle>(null);
  // '기본 캐릭터로'를 눌렀지만 지금 모습을 옷장에 보관하지 못한 까닭(곁에 '그래도 바꾸기'가 선다).
  const [stuck, setStuck] = useState<string | null>(null);
  // 방금 갈아입은 옷에 그린 동작이 없다(앞 옷에는 있었다): 색 맞춰 가져오는 단추를 보인다. 저절로 가져오지는 않는다.
  // 갈아입은 것을 되돌리거나 그 옷에 그리기 시작하면 사라진다(plain — 지금 옷에 그린 것이 없나).
  const [bare, setBare] = useState(false), [bring, setBring] = useState(false);
  const plain = useSyncExternalStore(officeActs.subscribe, () => { const { outfit, outfits } = officeActs.getState(); return !outfits.find((one) => one.id === outfit)?.drawn.length; });
  const { editor, pins } = useMemo(() => {
    const pins = new OfficeHeadPins(officeWear, () => officeActs.getState().outfit, art.getState().avatar);
    const editor = new OfficePixelEditor({
      onChange: (_doc, save, mark) => {
        pins.drawing(() => art.touchAvatar(save));
        // 옷을 갈아입은 일을 되돌리거나 다시 했다: 액팅도 지금 그림의 옷의 벌로 돌아간다(한마디는 띄우지 않는다).
        if (mark === OFFICE_OUTFIT_MARK) officeActs.wear(art.getState().avatar);
        if (save) pins.edited(art.getState().avatar);
      },
      onColorUsed: (hex) => art.noteColor(hex),
    });
    return { editor, pins };
  }, [art]);
  useEffect(() => art.watch((change) => { if (change.type === 'avatar') pins.received(art.getState().avatar); }), [art, pins]);
  useEffect(() => {
    editor.open(art.avatarDoc('D'));
    return () => editor.close();
  }, [editor, art]);
  const state = useSyncExternalStore(editor.subscribe, editor.getState);
  const base = officeDefaultArt();
  const pose = (POSES.find((item) => item.key === state.cur)?.key ?? 'D') as OfficeFacing;
  // 그림판은 같은 객체로 남으므로 점이 바뀔 때(rev)마다 다시 센다.
  const drawn = useSyncExternalStore(art.subscribe, art.getState);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const empty = useMemo(() => officeEmptyPoses(drawn.avatar), [drawn.avatar, drawn.rev]);
  const emptyNames = POSES.filter((item) => empty.includes(item.key)).map((item) => item.name).join(' · ');
  const pick = (next: CharTab, bringing = false) => { setTab(next); setStuck(null); setBare(false); setBring(bringing); onTab?.(next); };
  /** force: 옷장에 보관하지 못했어도 바꾼다('그래도 바꾸기'). 갈아입은 뒤 예시 그대로인 동작은 새 옷으로 다시 만든다. */
  const toBase = (force = false) => {
    if (!force && !(wardrobe.current?.protect('기본으로 바꾸기 전') ?? false)) {
      setStuck(wardrobe.current?.why?.() || '옷장에 보관하지 못했어요.');
      return;
    }
    setStuck(null);
    const without = officeWearOutfit(base, art.getState().avatar, '기본 캐릭터');
    editor.replaceAll(base, (force
      ? '기본 캐릭터로 바꿨어요. 지금 모습은 옷장에 없어요 — 패널을 닫기 전까지만 되돌리기로 되살릴 수 있어요.'
      : '기본 캐릭터로 바꿨어요. 되돌리기로 취소할 수 있어요.'), OFFICE_OUTFIT_MARK);
    setBare(without);
  };

  /** 표정 · 모자 탭의 '기본 그림에서 떼어 오기'(ui/OfficeWearTab.tsx): 지금 모습을 옷장에 남긴 뒤 그림을 바꾼다(force 면 남기지 않는다 — back 은 떼어 온 일을 되돌릴 때). 하지 못했으면 그 까닭. */
  const tear = (next: OfficeArt, force: boolean, back = false): string => {
    if (!force && !(wardrobe.current?.protect('모자 떼기 전') ?? false)) return wardrobe.current?.why?.() || '옷장에 보관하지 못했어요.';
    editor.replaceAll(next, back ? '떼어 낸 모자를 되돌렸어요.' : '모자를 떼어 냈어요. 벗은 머리를 그려 주세요.');
    return '';
  };

  return (
    <OfficePanelFitContext.Provider value={sizing.fit}>
      <OfficePanelGrip sizing={sizing} />
      <aside className={sizing.className('office-deco office-char-panel')} style={sizing.style} aria-label="내 캐릭터 그리기">
        <DecoHead id="office-char-title" title="내 캐릭터" onClose={onClose}><OfficePanelSizeButton sizing={sizing} /></DecoHead>
        <DecoGroup id="office-char-part" title="고칠 것">
          <div className="office-deco-steps" role="group" aria-label="캐릭터 편집">
            <button type="button" className="office-deco-step" aria-pressed={tab === 'draw'} onClick={() => pick('draw')}>그림 · 옷장</button>
            <button type="button" className="office-deco-step" data-bae-animate="" aria-pressed={tab === 'animate'} onClick={() => pick('animate')}>동작 애니메이션</button>
            <button type="button" className="office-deco-step" data-bae-wear="" aria-pressed={tab === 'wear'} onClick={() => pick('wear')}>표정 · 모자</button>
            <button type="button" className="office-deco-step" data-bae-eyes="" aria-pressed={tab === 'eyes'} onClick={() => pick('eyes')}>시선</button>
          </div>
        </DecoGroup>
        {tab === 'animate' && <OfficeAnimator key={userId} art={art} viewHeight={sizing.viewHeight} bring={bring} />}
        {tab === 'wear' && <OfficeWearTab key={userId} art={art} tear={tear} />}
        {tab === 'eyes' && <OfficeEyes key={userId} art={art} />}
        {/* 동작 탭을 오갈 때도 그리던 밑그림과 옷 이름 입력값을 지키기 위해 화면만 감춘다. */}
        <div className="office-char-drawing" hidden={tab !== 'draw'}>
        <section aria-labelledby="office-char-title">
          <OfficeWardrobe key={userId} ref={wardrobe} userId={userId} art={art} editor={editor} onWorn={setBare} />
          {bare && plain && (
            <div className="office-acts-note office-char-bare" role="status">
              <span>이 옷에는 그린 동작이 없어요.</span>
              <button type="button" className="office-deco-btn" onClick={() => pick('animate', true)}>색 맞춰 가져오기</button>
            </div>
          )}
          {/* 계정이 바뀌면 새 그림판(밑그림은 계정마다 따로다). 옆의 옷장과 key 가 겹치지 않게 앞에 이름을 붙인다 — 형제끼리 key 가 같으면
              React 가 둘 중 하나를 다시 만들어 되돌리기 기록 · 고른 옷이 날아갈 수 있다. */}
          <OfficePixelPane
            key={`pane:${userId}`}
            editor={editor}
            art={art}
            backdrop={base[pose]}
            poses={POSES}
            boardMax={sizing.fit.board}
            onTrace={() => wardrobe.current?.protect('밑그림 원본') ?? false}
            traceWhy={() => wardrobe.current?.why?.() ?? ''}
            traceKey={userId}
            hint={emptyNames ? `빈 방향(${emptyNames})은 사무실에서 기본 캐릭터로 보입니다.` : ''}
            above={(
              <div className="office-px-poses" role="group" aria-label="포즈">
                {POSES.map((item) => {
                  const blank = empty.includes(item.key);
                  return (
                    <button
                      key={item.key} type="button" className="office-px-tool" aria-pressed={state.cur === item.key}
                      aria-label={blank ? `${item.name}, 빈 그림` : undefined} title={blank ? '빈 그림' : undefined} onClick={() => editor.setPose(item.key)}
                    >
                      {item.name}{blank && <i className="office-px-empty" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
          />
        </section>

        <DecoGroup id="office-char-walk" title="걷는 미리 보기">
          <WalkPreview art={art} pose={pose} reduce={reduce} />
          <DecoHelp>걷는 그림은 서 있는 그림 네 장에서 저절로 만들어집니다. 그리는 즉시 사무실의 내 캐릭터가 바뀝니다.</DecoHelp>
        </DecoGroup>
        </div>

        {/* 네 탭이 같은 자리: 저장 안내와 저장하지 못한 것. '기본 캐릭터로'는 그림 탭에서만. */}
        <DecoGroup id="office-char-keep" title="보관">
          {tab === 'draw' && (
            <DecoActions>
              <button type="button" className="office-deco-btn" onClick={() => toBase()}>기본 캐릭터로</button>
              {stuck !== null && <button type="button" className="office-deco-btn" onClick={() => toBase(true)}>그래도 바꾸기</button>}
            </DecoActions>
          )}
          {tab === 'draw' && stuck !== null && <p className="office-deco-note" role="alert">{stuck} {OFFICE_WARDROBE_FORCE_NOTE}</p>}
          <CharSaveLine tab={tab} note={note} shared={shared} />
        </DecoGroup>

        {title && (
          <DecoGroup id="office-char-nametag" title="접두사">
            <OfficeSettleContext.Provider value={title.onSettle}>
              <OfficeTitleEdit label="내 접두사" name={title.name} value={title.value} onSet={title.onSet} />
            </OfficeSettleContext.Provider>
            <DecoHelp>접두사는 이름 앞에 표시돼요. 이름표 위의 칭호는 기록 → 도전과제에서 달 수 있어요.</DecoHelp>
          </DecoGroup>
        )}

        <GasColorSection art={art} />
      </aside>
    </OfficePanelFitContext.Provider>
  );
}
