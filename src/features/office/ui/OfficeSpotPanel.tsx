/**
 * 책상 하나의 창 — 왼쪽은 그 자리의 모니터(걸린 낙서를 크게 보고, 그리고, 걸고, 지운다), 오른쪽은 책상에 붙은 쪽지와 책상 위의 물건.
 * 틀은 벽의 보드와 같다(ui/OfficeBoardPanel.tsx). 서버에 닿는 일 · 그리던 그림을 쥐는 일은 useOfficeSpot.tsx 가 하고, 여기는 그리기와 누르기만 한다.
 *
 * - 그리는 동안에는 오른쪽이 도구로 바뀐다. 그림판의 자리와 크기는 볼 때와 같다(점 하나가 화면 점의 정수 배 — 창이 작으면 그만큼 준다).
 * - 쓰는 단추(낙서하기 · 붙이기 · 떼기 · 지우기)는 저장해도 되는 앱에서, 할 수 있는 사람에게만 보인다. 마지막 판정은 서버가 한다.
 * - Esc: 글 칸에서는 그 칸에서 나오고, 그리는 중이면 그리기를 멈추고(그리던 것은 남는다), 그다음에 창이 닫힌다.
 * - 종이의 색과 모니터의 색은 그림의 색 그대로다(인라인). 그 밖의 색은 토큰만 쓴다(office-spot.css).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, FormEvent, KeyboardEvent as ReactKeyboardEvent, ReactNode, RefObject } from 'react';
import { OFFICE_DOODLE_FINE_H, OFFICE_DOODLE_FINE_W } from '@/shared/officeArt';
import { OFFICE_NOTE_COLORS, OFFICE_NOTE_COLOR_NAMES, OFFICE_NOTE_INK, officeNoteCharCount, officeNotePaper } from '@/shared/officeNotes';
import type { OfficeNoteColor } from '@/shared/officeNotes';
import { OFFICE_STICKY, officeStickyClean } from '@/shared/officeTogether';
import type { OfficeSticky } from '@/shared/officeTogether';
import type { OfficeArtStore } from '../domain/officeArtStore';
import { OFFICE_DOODLE_PAPER, officeDoodleEmpty } from '../domain/officeDoodle';
import type { OfficeDoodle } from '../domain/officeDoodle';
import { OfficePixelEditor } from '../domain/officePixelEditor';
import type { OfficePixels } from '../domain/officePixels';
import { officeCanErase, officeCanUnstick, officeSpotTime, officeStickFull } from '../domain/officeSpot';
import type { OfficeDeskThing, OfficeSpotDraft } from '../domain/officeSpot';
import { OfficeBoardPanel } from './OfficeBoardPanel';
import { OfficePixelPane, OfficePixelThumb } from './OfficePixelPane';
import './office-spot.css';

/** 흰 화면의 색(낙서의 빈 점과 같다)을 CSS 가 읽는 이름으로. */
const PAPER = { '--office-spot-paper': OFFICE_DOODLE_PAPER } as CSSProperties;
/** 낙서의 점 하나가 화면에서 가장 클 때의 크기. 낙서는 256 × 144 라 3이면 768점 폭이다(v1.162.0 의 128 × 72 · 6 과 같은 크기). */
const CELL_MAX = 3;
/** 그림판 말고 창이 쓰는 폭과 높이(덮개의 여백 · 제목 줄 · 오른쪽 칸 · 그림판 아래의 색 견본). */
const AROUND_W = 344, AROUND_H = 212;

/** 창이 놓인 자리에 들어가는 가장 큰 점의 크기(정수, 작은 창에서는 1). */
function useCell(ref: RefObject<HTMLElement | null>): number {
  const [cell, setCell] = useState(CELL_MAX);
  useLayoutEffect(() => {
    const over = ref.current?.closest<HTMLElement>('.office-over');
    if (!over) return undefined;
    const fit = () => setCell(Math.max(1, Math.min(CELL_MAX, Math.floor(Math.min((over.clientWidth - AROUND_W) / OFFICE_DOODLE_FINE_W, (over.clientHeight - AROUND_H) / OFFICE_DOODLE_FINE_H)))));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(over);
    return () => watch.disconnect();
  }, [ref]);
  return cell;
}

export interface OfficeSpotPanelProps {
  /** 보는 사람과 책상의 주인. */
  me: string;
  person: string;
  nameOf(id: string): string;
  /** 사무실의 주인인지(누구의 것이든 지우고 뗀다). */
  host: boolean;
  /** 저장해도 되는 앱인지. 아니면 보기만 한다. */
  canSave: boolean;
  reduce: boolean;
  doodle: OfficeDoodle | null;
  papers: readonly OfficeSticky[];
  /** 책상 위의 물건들. 들고 나가는 기능이 없으면 null(묶음째 보이지 않는다). */
  things: readonly OfficeDeskThing[] | null;
  /** 그림판의 '내 색'을 쥔 곳. 없으면(무대가 쉬는 중) 그릴 수 없다. */
  palette: OfficeArtStore | null;
  /** 지금 그리고 있는 것 / 그리다 만 것. */
  drawing: OfficeSpotDraft | null;
  kept: boolean;
  /** 낙서를 거는 중 · 지우는 중. */
  busy: boolean;
  /** 제목 아래의 한 줄(방금 한 일이나 되지 않은 까닭). */
  note: string;
  onDraw(): void;
  onDropDraft(): void;
  onStopDrawing(): void;
  onHang(): void;
  onErase(): void;
  /** 둘 다 됐으면 '' · 안 됐으면 까닭 한 줄. */
  onStick(text: string, color: string): Promise<string>;
  onUnstick(id: string): Promise<string>;
  onGrab(id: string): void;
  onDecorate(): void;
  onClose(): void;
}

const noStore = () => () => undefined;
const zero = () => 0;

export function OfficeSpotPanel(props: OfficeSpotPanelProps) {
  const { me, person, nameOf, host, canSave, reduce, doodle, papers, things, palette, drawing, kept, busy, note, onStopDrawing, onClose } = props;
  const mine = me === person, rootRef = useRef<HTMLDivElement>(null), cell = useCell(rootRef);
  const editor = useMemo(() => (drawing && palette ? new OfficePixelEditor({ onColorUsed: (hex) => palette.noteColor(hex) }) : null), [drawing, palette]);
  useEffect(() => {
    if (!editor || !drawing) return undefined;
    editor.open({ kind: 'art', layers: { A: drawing.pixels }, cur: 'A' });
    return () => editor.close();
  }, [editor, drawing]);
  const rev = useSyncExternalStore(editor ? editor.subscribe : noStore, editor ? () => editor.getState().rev : zero, zero);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- rev 는 같은 그림이 그 자리에서 고쳐졌다는 뜻이다
  const empty = useMemo(() => !drawing || officeDoodleEmpty(drawing.pixels), [drawing, rev]);

  const actions = drawing ? (
    <>
      <button type="button" className="office-deco-btn" onClick={onStopDrawing}>그만두기</button>
      <button type="button" className="office-deco-btn office-deco-btn--main" aria-disabled={empty || busy} title={empty ? '그림이 비어 있어요.' : undefined} onClick={() => { if (!empty && !busy) props.onHang(); }}>
        {busy ? '거는 중…' : '모니터에 걸기'}
      </button>
    </>
  ) : mine ? <button type="button" className="office-deco-btn" onClick={props.onDecorate}>내 책상 꾸미기</button> : undefined;

  return (
    <OfficeBoardPanel
      title={mine ? '내 책상에 온 것' : `${nameOf(person)} 님 책상`} from={null} reduce={reduce} onClose={onClose} size="mid" status={note} actions={actions}
      onEscape={() => { if (!drawing) return false; onStopDrawing(); return true; }}
    >
      <div ref={rootRef} className="office-spot" data-office-keys="" style={PAPER}>
        {drawing && editor && palette ? (
          // 거는 동안에는 더 그리지 못한다: 걸리는 것은 누른 때의 그림이다.
          <div className="office-spot-draw" {...(busy ? { inert: '' } : {})}>
            <OfficePixelPane editor={editor} art={palette} fine minCell={1} boardMax={{ w: OFFICE_DOODLE_FINE_W * cell, h: OFFICE_DOODLE_FINE_H * cell }} />
          </div>
        ) : (
          <>
            <Screen me={me} person={person} nameOf={nameOf} host={host} canSave={canSave} doodle={doodle} cell={cell} busy={busy} kept={kept} canDraw={palette !== null}
              onDraw={props.onDraw} onDropDraft={props.onDropDraft} onErase={props.onErase} />
            <aside className="office-spot-side">
              <Papers me={me} person={person} nameOf={nameOf} host={host} canSave={canSave} papers={papers} onStick={props.onStick} onUnstick={props.onUnstick} />
              {things && <Things things={things} onGrab={props.onGrab} />}
            </aside>
          </>
        )}
      </div>
    </OfficeBoardPanel>
  );
}

/**
 * 모니터 낙서 한 장(흰 화면) — 이 창과 내 자리 화면이 같이 쓴다. 앱 안의 낙서는 늘 또렷한 판(256 × 144)이라(옛 앱의 128 × 72 는 받을 때
 * 키운다) 따로 고를 것이 없다: scale 만 주면 그 배로 보인다(정수면 점이 또렷하고, 1보다 작으면 부드럽게 줄인다). 낙서가 없으면(null) 빈 흰 화면.
 * children 은 화면 위에 얹을 것이다(이 판이 position:relative — 쪽지처럼 자리를 비율로 놓으려면 width · height 를 기준으로).
 */
export function OfficeDoodleFace({ pixels, scale, label = '', children }: { pixels: OfficePixels | null; scale: number; label?: string; children?: ReactNode }) {
  const width = OFFICE_DOODLE_FINE_W * scale, height = OFFICE_DOODLE_FINE_H * scale;
  return (
    <div className="office-doodle-face" style={{ ...PAPER, width, height }} {...(pixels ? { role: 'img', 'aria-label': label } : {})}>
      {pixels && <OfficePixelThumb pixels={pixels} rev={0} scale={width / pixels.w} className={scale < 1 ? 'office-spot-picture is-small' : 'office-spot-picture'} />}
      {children}
    </div>
  );
}

/** 모니터: 걸린 낙서와, 그 아래의 한 줄 · 단추. */
function Screen({ me, person, nameOf, host, canSave, doodle, cell, busy, kept, canDraw, onDraw, onDropDraft, onErase }: Pick<OfficeSpotPanelProps,
  'me' | 'person' | 'nameOf' | 'host' | 'canSave' | 'doodle' | 'busy' | 'kept' | 'onDraw' | 'onDropDraft' | 'onErase'> & { cell: number; canDraw: boolean }) {
  const [sure, setSure] = useState(false), pixels = doodle?.pixels ?? null;
  // 그사이 다른 그림이 걸렸으면 다시 묻는다.
  useEffect(() => setSure(false), [doodle]);
  const by = doodle && pixels ? (doodle.by === me ? '내가 그림' : `${nameOf(doodle.by)} 님이 그림`) : '', when = doodle ? officeSpotTime(doodle.at, Date.now()) : '';
  return (
    <section className="office-spot-screen" aria-label="모니터의 낙서">
      <div className="office-spot-face">
        <OfficeDoodleFace pixels={pixels} scale={cell} label={by} />
      </div>
      {/* 어느 때나 한 줄이다: 높이가 달라지면 창이 작은 화면에서 넘친다. */}
      {sure ? (
        <div className="office-spot-under" role="alert">
          <p>정말 지울까요? 되돌릴 수 없어요</p>
          <div className="office-notes-acts">
            <button type="button" className="office-deco-btn office-deco-btn--danger" onClick={() => { setSure(false); onErase(); }}>지우기</button>
            <button type="button" className="office-deco-btn" onClick={() => setSure(false)}>그만두기</button>
          </div>
        </div>
      ) : (
        <div className="office-spot-under">
          <p>{[...(pixels ? [by, when] : ['아직 낙서가 없어요']), kept ? '그리던 낙서가 남아 있어요' : ''].filter(Boolean).join(' · ')}</p>
          {canSave && (
            <div className="office-notes-acts">
              {kept && <button type="button" className="office-deco-btn" onClick={onDropDraft}>버리기</button>}
              {canDraw && <button type="button" className="office-deco-btn office-deco-btn--main" onClick={onDraw}>{kept ? '이어 그리기' : '낙서하기'}</button>}
              {doodle && pixels && officeCanErase(me, host, person, doodle.by) && (
                <button type="button" className="office-deco-btn office-deco-btn--danger" aria-disabled={busy} onClick={() => { if (!busy) setSure(true); }}>낙서 지우기</button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** 쪽지: 붙은 것들과, 한 장 붙이는 자리. */
function Papers({ me, person, nameOf, host, canSave, papers, onStick, onUnstick }: Pick<OfficeSpotPanelProps, 'me' | 'person' | 'nameOf' | 'host' | 'canSave' | 'papers' | 'onStick' | 'onUnstick'>) {
  const [text, setText] = useState(''), [color, setColor] = useState<OfficeNoteColor>('yellow');
  const [sending, setSending] = useState(false), [problem, setProblem] = useState(''), [leaving, setLeaving] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const clean = text.replace(/\s+/g, ' ').trim(), count = officeNoteCharCount(clean), over = count > OFFICE_STICKY.text, full = officeStickFull(me, person, papers);
  const ready = !sending && !over && officeStickyClean(text) !== '';

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!ready) return;
    setSending(true);
    setProblem('');
    const failed = await onStick(clean, color);
    if (!alive.current) return;
    setSending(false);
    setProblem(failed);
    if (!failed) setText('');
  };
  const onKey = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    // 쪽지는 한 줄이다: Enter 는 붙이기. 글자를 만드는 중의 Enter 는 그 글자를 끝내는 것이다.
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void submit();
  };
  const take = async (id: string) => {
    setLeaving(id);
    setProblem('');
    const failed = await onUnstick(id);
    if (!alive.current) return;
    setLeaving(null);
    setProblem(failed);
  };

  return (
    <section className="office-spot-group" aria-labelledby="office-spot-papers">
      <h3 id="office-spot-papers">쪽지{papers.length > 0 && ` ${papers.length}장`}</h3>
      {papers.length === 0 && <p className="office-notes-hint">붙은 쪽지가 없어요.</p>}
      {papers.length > 0 && (
        <ul className="office-spot-papers">
          {papers.map((paper) => (
            <li key={paper.id} style={{ background: officeNotePaper(paper.color), color: OFFICE_NOTE_INK }}>
              <p>{paper.text}</p>
              <div>
                <span>{[paper.by === me ? '나' : nameOf(paper.by), officeSpotTime(paper.at, Date.now())].filter(Boolean).join(' · ')}</span>
                {canSave && officeCanUnstick(me, host, person, paper) && (
                  <button type="button" aria-label={`떼기: ${paper.text}`} aria-disabled={leaving !== null} onClick={() => { if (leaving === null) void take(paper.id); }}>떼기</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {canSave && full && <p className="office-notes-hint">{full}</p>}
      {canSave && !full && (
        <form className="office-notes-form" onSubmit={(event) => void submit(event)}>
          <label className="office-notes-field">
            <span>{me === person ? '나에게 한마디' : '한마디 남기기'} <small>{count}/{OFFICE_STICKY.text}</small></span>
            <textarea className="office-spot-words" value={text} rows={2} onChange={(event) => { setText(event.target.value); setProblem(''); }} onKeyDown={onKey} spellCheck={false} />
          </label>
          <p className="office-notes-meta">사무실에 들어온 사람은 누구나 읽을 수 있어요<br />{OFFICE_STICKY.days}일 뒤 저절로 떨어져요</p>
          <div className="office-spot-send">
            <fieldset className="office-notes-colors">
              <legend className="office-notes-sr">종이 색</legend>
              {OFFICE_NOTE_COLORS.map((one) => (
                <label key={one} className="office-notes-color" title={OFFICE_NOTE_COLOR_NAMES[one]}>
                  <input type="radio" name="office-spot-color" value={one} checked={color === one} onChange={() => setColor(one)} />
                  <span style={{ background: officeNotePaper(one) }} aria-hidden="true" />
                  <span className="office-notes-sr">{OFFICE_NOTE_COLOR_NAMES[one]}</span>
                </label>
              ))}
            </fieldset>
            <button type="submit" className="office-deco-btn office-deco-btn--main" aria-disabled={!ready}>붙이기</button>
          </div>
        </form>
      )}
      {(problem || over) && <p className="office-notes-problem" role="alert">{over ? `쪽지는 ${OFFICE_STICKY.text}자까지 쓸 수 있어요.` : problem}</p>}
    </section>
  );
}

/** 책상 위 물건: 책상에 있으면 '들기', 나가 있으면 어디에 있는지. */
function Things({ things, onGrab }: { things: readonly OfficeDeskThing[]; onGrab(id: string): void }) {
  return (
    <section className="office-spot-group" aria-labelledby="office-spot-things">
      <h3 id="office-spot-things">책상 위 물건</h3>
      {things.length === 0 && <p className="office-notes-hint">올려 둔 물건이 없어요.</p>}
      {things.length > 0 && (
        <ul className="office-spot-things">
          {things.map((thing) => (
            <li key={thing.id} className={thing.out ? 'is-out' : undefined}>
              <span>{thing.name}</span>
              {thing.out ? <small>{thing.out}</small> : <button type="button" className="office-deco-btn" aria-label={`들기: ${thing.name}`} onClick={() => onGrab(thing.id)}>들기</button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
