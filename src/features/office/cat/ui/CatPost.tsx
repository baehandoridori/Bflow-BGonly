/**
 * 수첩의 우편 — 고양이에게 쪽지 한 장을 맡긴다. 맡기면 수첩이 닫히고 고양이가 받으러 온다(닫기는 부르는 쪽이 한다). 다시 열면 물고 있는 쪽지와 '되돌려 받기'가 보인다.
 * 받을 수 있는 사람 · 장수 · 글의 마지막 판정은 서버가 하고, 받아 주지 않은 까닭은 그 말 그대로 보인다. 쪽지의 종이와 글의 규칙은 책상의 쪽지와 같다(ui/OfficeStickyLayer.tsx).
 */
import { useId, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { OfficeCatPaper } from '@/shared/officeCat';
import { OFFICE_CAT_NAME } from '@/shared/officeCat';
import { OFFICE_NOTE_COLORS, OFFICE_NOTE_COLOR_NAMES, OFFICE_NOTE_INK, officeNoteCharCount, officeNotePaper } from '@/shared/officeNotes';
import { OFFICE_STICKY, officeStickyClean } from '@/shared/officeTogether';
import { CatDots } from './CatDots';

export interface CatDraft { to: string; text: string; color: OfficeCatPaper }
export interface CatPostView {
  /** 쪽지를 맡길 수 있나: 읽는 중 · 됨 · 아직 안 됨(서버나 실행 파일이 모른다). */
  state: 'loading' | 'ready' | 'off';
  /** 쪽지를 받을 수 있는 사람들: 사무실에 들어올 수 있고 책상이 있는 동료. */
  people: readonly { id: string; name: string }[];
  /** 내가 맡겨서 고양이가 물고 있는 쪽지. ago 는 맡긴 지 몇 분. */
  mine: { name: string; text: string; color: OfficeCatPaper; ago: number } | null;
  /** 함께 물고 있는 남의 쪽지의 수. */
  others: number;
  draft: CatDraft;
}
export interface CatPostProps {
  view: CatPostView;
  moving: boolean;
  paintFace(canvas: HTMLCanvasElement, userId: string): void;
  /** 쪽지의 귀퉁이에 앉아 기다리는 고양이. reads 는 적은 것이 있나. */
  paintWait(canvas: HTMLCanvasElement, seconds: number, reads: boolean): void;
  /** 쪽지를 물고 가다 딴청을 피우는 고양이. */
  paintPost(canvas: HTMLCanvasElement, seconds: number, color: OfficeCatPaper): void;
  /** 쓰는 대로 적어 둔다(수첩을 닫아도 남는다). */
  onDraft(draft: CatDraft): void;
  /** 맡긴다 · 되돌려 받는다. 되었으면 '' 이고, 아니면 까닭 한 줄. */
  onSend(draft: CatDraft): Promise<string>;
  onTake(): Promise<string>;
}

export function CatPost({ view, moving, paintFace, paintWait, paintPost, onDraft, onSend, onTake }: CatPostProps) {
  const { state, people, mine, others } = view, [draft, setDraft] = useState(view.draft), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), id = useId();
  const text = officeStickyClean(draft.text), count = officeNoteCharCount(draft.text.replace(/\s+/g, ' ').trim()), over = count > OFFICE_STICKY.text, to = people.some((one) => one.id === draft.to);
  const edit = (part: Partial<CatDraft>) => { const next = { ...draft, ...part }; setDraft(next); setProblem(''); onDraft(next); };
  const run = async (what: () => Promise<string>) => {
    if (busy) return;
    setBusy(true); setProblem('');
    const said = await what();
    setBusy(false); setProblem(said);
  };
  const send = () => {
    if (over) return;
    if (!to || !text) { setProblem(to ? '쪽지에 적을 말을 써 주세요.' : '누구에게 보낼지 골라 주세요.'); return; }
    void run(() => onSend({ ...draft, text }));
  };
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); send(); } };

  if (state === 'off') return <p className="office-cat-hush" role="status">지금은 쪽지를 맡길 수 없어요. 잠시 뒤에 다시 열어 주세요.</p>;
  if (state === 'loading') return <p className="office-cat-hush" role="status">맡긴 쪽지가 있는지 보고 있어요…</p>;
  if (mine) return (
    <div className="office-cat-post">
      <div className="office-cat-road"><CatDots paint={(canvas, seconds) => paintPost(canvas, seconds, mine.color)} moving={moving} wide={2} /></div>
      <div className="office-cat-way">
        <b>{mine.name} 님에게 가는 중</b>
        <p>{mine.ago < 1 ? '방금 맡겼어요.' : `맡긴 지 ${mine.ago}분 됐어요.`} 가는 길에 세수하고 자느라 10분에서 40분쯤 걸려요.{others > 0 && ` 다른 쪽지 ${others}장도 함께 물고 있어요.`}</p>
      </div>
      <p className="office-cat-slip" style={{ background: officeNotePaper(mine.color), color: OFFICE_NOTE_INK }}>{mine.text}</p>
      <div className="office-cat-send">
        <p className="office-notes-problem" role="alert">{problem}</p>
        <button type="button" className="office-deco-btn" aria-disabled={busy} onClick={() => void run(onTake)}>{busy ? '돌려받는 중…' : '되돌려 받기'}</button>
      </div>
    </div>
  );
  if (people.length === 0) return <p className="office-cat-hush">쪽지를 받을 동료가 아직 없어요. 사무실에 들어올 수 있고 자리가 있는 동료에게 보낼 수 있어요.</p>;
  return (
    <div className="office-cat-post">
      <fieldset className="office-cat-to">
        <legend>받는 사람</legend>
        <div>
          {people.map(({ id: who, name }) => (
            <label key={who}>
              <input type="radio" name={`${id}-to`} checked={draft.to === who} onChange={() => edit({ to: who })} />
              <CatDots paint={(canvas) => paintFace(canvas, who)} /><span>{name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="office-cat-write" style={{ background: officeNotePaper(draft.color), color: OFFICE_NOTE_INK }}>
        <textarea aria-label="쪽지에 적을 말" aria-describedby={id} rows={4} spellCheck={false} placeholder="쪽지에 적을 말" value={draft.text} readOnly={busy} onChange={(event) => edit({ text: event.currentTarget.value })} onKeyDown={onKey} />
        <small id={id} data-over={over || undefined}>{count}/{OFFICE_STICKY.text}</small>
        <div><CatDots paint={(canvas, seconds) => paintWait(canvas, seconds, text !== '')} moving={moving} /></div>
      </div>
      <div className="office-cat-send">
        <fieldset className="office-notes-colors">
          <legend className="office-notes-sr">쪽지 색</legend>
          {OFFICE_NOTE_COLORS.map((color) => (
            <label key={color} className="office-notes-color" title={OFFICE_NOTE_COLOR_NAMES[color]}>
              <input type="radio" name={`${id}-color`} aria-label={OFFICE_NOTE_COLOR_NAMES[color]} checked={draft.color === color} onChange={() => edit({ color })} />
              <span style={{ background: officeNotePaper(color) }} />
            </label>
          ))}
        </fieldset>
        <button type="button" className="office-deco-btn office-deco-btn--main" aria-disabled={busy || over} onClick={send}>{busy ? '맡기는 중…' : `${OFFICE_CAT_NAME}에게 맡기기`}</button>
      </div>
      {problem ? <p className="office-notes-problem" role="alert">{problem}</p> : <p>물고 가서 그 사람의 책상에 붙여요. 가는 길에 세수하고 자느라 10분에서 40분쯤 걸려요.{others > 0 && ` 지금은 다른 쪽지 ${others}장을 물고 있어요.`}</p>}
    </div>
  );
}
