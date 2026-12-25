/** 그림에 찍은 것의 목록 (설계 5.2 · 5.3): 번호, 적은 말(여기서도 고친다), 지우기. 줄에 올리면 그림의 표시가 도드라진다. */
import { useId } from 'react';
import { X } from 'lucide-react';
import { BAE_INK_SAY, BAE_MARK, type BaeMark } from '@/shared/bae/edit/marks';
import '../make/mark-layer.css';

export interface MarkListProps {
  marks: readonly BaeMark[];
  /** 그림 전체에 할 말. 없으면(undefined) 그 칸을 보이지 않는다 */
  whole?: string;
  /** 아무것도 없을 때의 안내 */
  empty: string;
  /** 검수하며 적는 목록 */
  review?: boolean;
  readOnly?: boolean;
  openId?: string | null;
  onChange?(next: { marks?: BaeMark[]; whole?: string }): void;
  onHot?(id: string | null): void;
  onOpen?(id: string | null): void;
}

export function MarkList({ marks, whole, empty, review, readOnly, openId, onChange, onHot, onOpen }: MarkListProps) {
  const wholeId = useId(); const say = (id: string, t: string) => onChange?.({ marks: marks.map((m) => (m.id === id ? { ...m, say: t } : m)) });
  return (
    <>
      {marks.length ? (
        <ol className="bae-ml">
          {marks.map((m, i) => (
            // data-mark-keep: 여기를 누르는 것은 그림의 적는 칸을 닫는 '바깥 누름'이 아니다 (아무것도 안 적은 번호가 누르는 사이에 사라지지 않게)
            <li key={m.id} className="bae-ml-row" data-mark-keep onPointerEnter={() => onHot?.(m.id)} onPointerLeave={() => onHot?.(null)} onFocus={() => onHot?.(m.id)} onBlur={() => onHot?.(null)}>
              {readOnly ? <span className={`bae-mk-no${m.keep ? ' is-keep' : ''}`}>{i + 1}</span>
                : <button type="button" className={`bae-mk-no${m.keep ? ' is-keep' : ''}`} aria-label={`${i + 1}번 자리를 그림에서 열기`} onClick={() => onOpen?.(m.id)}>{i + 1}</button>}
              {readOnly ? <span className="bae-ml-say">{m.say.trim() || (m.keep ? '지킬 자리' : m.kind === 'ink' ? BAE_INK_SAY : '')}</span> : (
                <input
                  className="bae-input" value={m.say} maxLength={BAE_MARK.SAY} placeholder={m.keep ? '지킬 자리' : m.kind === 'ink' ? BAE_INK_SAY : review ? '어땠나요?' : '무엇을 바꿀까요?'} aria-label={`${i + 1}번 자리에 할 말`} autoComplete="off" spellCheck={false}
                  onFocus={() => { if (openId && openId !== m.id) onOpen?.(null); }} onChange={(e) => say(m.id, e.target.value)}
                />
              )}
              {readOnly ? null : <button type="button" className="bae-ml-x" aria-label={`${i + 1}번 지우기`} onClick={() => onChange?.({ marks: marks.filter((x) => x.id !== m.id) })}><X size={14} aria-hidden="true" /></button>}
            </li>
          ))}
        </ol>
      ) : empty ? <p className="bae-hint">{empty}</p> : null}
      {whole === undefined ? null : readOnly ? (whole ? <p className="bae-sec-p"><b>그림 전체</b> {whole}</p> : null) : (
        <div className="bae-ml-whole">
          <label className="bae-label" htmlFor={wholeId}>그림 전체에 할 말</label>
          <input id={wholeId} className="bae-input" value={whole} maxLength={BAE_MARK.WHOLE} placeholder="예) 전체를 조금 더 밝게" autoComplete="off" onChange={(e) => onChange?.({ whole: e.target.value })} />
        </div>
      )}
    </>
  );
}
