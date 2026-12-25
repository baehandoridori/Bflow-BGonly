// 오려 붙인 글자로 지금 하는 일을 말한다 (HTML 기다림 화면의 say). 그림 위가 아니라 그림 아래에 놓는다.
import { useEffect, useState, type CSSProperties } from 'react';
import { PHRASE_MS, letterTilt, wordsOutMs } from './makingStageLogic';
import './cut-paper.css';

/** 기다리는 동안의 말: 4.3초마다 다음 것으로 가고 마지막에서 머문다. 말하는 차례(words)가 바뀌면 처음부터. */
export function WaitWords({ words, calm }: { words: readonly string[]; calm: boolean }) {
  const key = words.join('\n'); const [at, setAt] = useState({ key, i: 0 }); const i = at.key === key ? at.i : 0;
  const more = i < words.length - 1;
  useEffect(() => {
    if (!more) return undefined;
    const t = setTimeout(() => setAt({ key, i: i + 1 }), PHRASE_MS);
    return () => clearTimeout(t);
  }, [key, i, more]);
  const text = words[i] ?? '';
  return <><CutPaper text={text} calm={calm} /><span className="bae-vh" role="status">{text}</span></>;
}

/** 글자마다 살짝 기울어 하나씩 붙고, 바뀔 때는 하나씩 떨어진다. */
export function CutPaper({ text, calm }: { text: string; calm: boolean }) {
  const [shown, setShown] = useState(text);
  const [out, setOut] = useState(false);
  useEffect(() => {
    if (text === shown) { setOut(false); return undefined; }
    if (calm || !shown) { setShown(text); setOut(false); return undefined; }
    setOut(true);
    const t = setTimeout(() => { setShown(text); setOut(false); }, wordsOutMs(shown));
    return () => clearTimeout(t);
  }, [text, shown, calm]);
  if (!shown) return null;
  return (
    <p key={shown} className={`bae-cut${out ? ' is-out' : ''}`} aria-hidden="true">
      {[...shown].map((ch, i) => (ch === ' '
        ? <span key={i} className="is-sp" />
        : <span key={i} style={{ '--i': i, '--r': `${letterTilt(i)}deg` } as CSSProperties}>{ch}</span>))}
    </p>
  );
}
