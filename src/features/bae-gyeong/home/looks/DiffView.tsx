/** 달라진 곳 (설계 5.3): 바뀐 자리에만 색이 남고, 표시한 곳만 고친 그림이면 어디까지 넓혀 붙였는지 테두리로 보여 준다. 셈은 이 PC 의 일꾼이 한다 (0원). */
import { useEffect, useState } from 'react';
import { baeDiffPicture } from '../../engines';
import { insetAreas } from '../../state/insetHere';
import type { BaeLooksView } from '../benchTypes';
import { diffSay } from './looks';
import { useLookSrc } from './useLookSrc';

export interface DiffPicture { src: string | null; say: string; areas: { n: number; url: string }[] }
const blobOf = async (url: string) => (await fetch(url)).blob();

/** on = 달라진 곳을 보고 있다. 한 번 셈한 것은 앞뒤 그림이 그대로인 동안 들고 있는다. */
export function useDiff(on: boolean, v: BaeLooksView, now: string | null, jobId: string): DiffPicture {
  const [want, setWant] = useState(on); if (on && !want) setWant(true);
  const was = useLookSrc(want ? v.before : null); const key = was.sure && was.src && now ? `${was.src} ${now}` : '';
  const [got, setGot] = useState<{ key: string; src: string | null; say: string } | null>(null); const [areas, setAreas] = useState<{ id: string; list: DiffPicture['areas'] } | null>(null);
  const marks = v.edit?.marks ?? [];
  useEffect(() => {
    if (!key) return undefined;
    let gone = false; let url = '';
    Promise.all([blobOf(was.src!), blobOf(now!)]).then(([a, b]) => baeDiffPicture(a, b, marks)).then((d) => {
      if (gone) return;
      url = URL.createObjectURL(d.blob); setGot({ key, src: url, say: `${diffSay(v.share ?? d, marks.filter((m) => !m.keep).length)} 바뀐 자리에만 색이 남아 있어요.` });
    }).catch(() => { if (!gone) setGot({ key, src: null, say: '달라진 곳을 셈하지 못했어요. 앞뒤 비교로 봐 주세요.' }); });
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const edges = want && !!v.share && !!v.edit;
  useEffect(() => {
    if (!edges) return undefined;
    let gone = false; void insetAreas(jobId, v.edit!).then((list) => { if (!gone) setAreas({ id: jobId, list }); });
    return () => { gone = true; };
  }, [edges, jobId]); // eslint-disable-line react-hooks/exhaustive-deps
  const mine = got?.key === key ? got : null;
  return { src: mine?.src ?? null, say: mine?.say ?? '달라진 곳을 찾는 중이에요.', areas: edges && areas?.id === jobId ? areas.list : [] };
}

export function DiffView({ d }: { d: DiffPicture }) {
  return d.src ? (
    <div className="bae-diff">
      <img src={d.src} alt="달라진 곳에만 색이 남은 그림" draggable={false} />
      {d.areas.map((a) => <img key={a.n} src={a.url} alt="" draggable={false} />)}
    </div>
  ) : null;
}
