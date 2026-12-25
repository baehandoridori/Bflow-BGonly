/** 고른 그림의 오른쪽 칸에 저장소를 잇는 곳: 이 PC 의 원본, 장소 이름, 목록 밖에 있는 기준. */
import { useEffect, useId, useState } from 'react';
import type { BaeJob } from '@/shared/bae/jobs';
import { baeOwnPlace } from '@/shared/bae/lineage';
import { baeRecordTitle } from '../state/baeViewModel';
import { BAE_PLACE_NAME_MAX } from '../state/patchSummary';
import { namePlace } from '../state/placeName';
import { useBaeJobs } from '../state/useBaeJobs';
import { useBaeLocal } from '../state/useBaeTools';
import type { RecGraph } from './model';
import { RecordSide, type RecordSideProps } from './RecordSide';

export function RecordAside(p: Omit<RecordSideProps, 'local' | 'place' | 'far'>) {
  const { job: j, graph } = p; const ask = j && p.mine && j.status === 'done' && !j.images.result ? j.id : null;   // 미리보기가 있으면 원본을 읽지 않는다 (여러 장을 훑어보는 자리)
  const local = useBaeLocal((s) => (ask ? s.urls[ask] ?? null : null)); useEffect(() => { if (ask) useBaeLocal.getState().ensure(ask); }, [ask]);
  const node = j ? graph.byId.get(j.id) : undefined; const still = !!j && (j.status === 'done' || j.status === 'failed' || j.status === 'stopped');
  return (
    <RecordSide
      {...p} local={local} far={node?.far ? <FarBase key={node.far} id={node.far} onZoom={p.onZoom} /> : undefined}
      place={j && node && p.mine && still ? <PlaceField key={j.id} job={j} graph={graph} onPick={p.onPick} /> : undefined}
    />
  );
}

/** 장소 이름. 맨 처음 그림에 한 번 적으면 거기서 나온 그림이 물려받는다. (부르는 쪽에서 그림마다 key 를 준다) */
export function PlaceField({ job, graph, onPick }: { job: BaeJob; graph: RecGraph; onPick(id: string): void }) {
  const node = graph.byId.get(job.id)!; let first = node; while (first.base) first = graph.byId.get(first.base)!; const above = node.base && graph.byId.get(node.base)!.place; const mark = baeOwnPlace(job.summary, !!node.base); const own = mark && mark !== above ? mark : '';   // 물려받은 이름과 같으면 이 그림에서 정한 것이 아니다
  const [v, setV] = useState(own); const [was, setWas] = useState(own); if (was !== own) { setWas(own); setV(own); }   // 저장하지 못했거나 다른 곳에서 바꾸면 그 값으로
  const save = () => { if (v.trim() !== own) void namePlace(job.id, v.trim()); }; const list = useId(); const places = [...new Set(graph.nodes.map((n) => n.place).filter((x): x is string => !!x && x !== own))];
  return (
    <div className="bae-rs-place">
      <label><span className="bae-label">장소</span>
        <input className="bae-input" type="text" list={list} value={v} maxLength={BAE_PLACE_NAME_MAX} placeholder={(!own && node.place) || '거실, 편의점 앞'} autoComplete="off" onChange={(e) => setV(e.target.value)} onBlur={save}
          onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); save(); } else if (e.key === 'Escape' && v !== own) { e.preventDefault(); e.stopPropagation(); setV(own); } }} />
        <datalist id={list}>{places.map((x) => <option key={x} value={x} />)}</datalist>
      </label>
      <p className="bae-hint">{first === node ? '여기서 나온 그림도 같은 이름이 돼요' : own ? '이 그림부터 바뀐 이름이에요' : node.place ? '맨 처음 그림에 적은 이름이에요. 여기에 적으면 이 그림부터 바뀌어요'
        : <>맨 처음 그림에 적으면 이어진 그림이 모두 같은 이름이 돼요. <button type="button" className="bae-link" onClick={() => onPick(first.id)}>맨 처음 그림으로</button></>}</p>
    </div>
  );
}

/** 기준이 받은 목록 밖에 있다. 누르면 그 한 건만 받아 보여 준다 */
export function FarBase({ id, onZoom }: { id: string; onZoom(src: string, title: string): void }) {
  const known = useBaeJobs((s) => s.rows.find((r) => r.id === id) ?? s.details[id]); const [is, setIs] = useState<'far' | 'asking' | 'gone'>('far');
  if (known) {
    const src = known.images.result ?? known.images.thumb; const name = baeRecordTitle(known);
    return <button type="button" className="bae-rs-from" disabled={!src} onClick={() => { if (src) onZoom(src, name); }}>{known.images.thumb ? <img src={known.images.thumb} alt="" draggable={false} /> : <span className="bae-rs-blank" />}<span><small>기준 (목록 밖)</small><b>{name}</b></span></button>;
  }
  const ask = () => { setIs('asking'); void useBaeJobs.getState().peek(id).then((j) => { if (!j) setIs('gone'); }); };
  return <p className="bae-hint bae-rs-far">{is === 'gone' ? '기준이 된 그림을 받지 못했어요. 지웠거나 인터넷이 끊겼을 수 있어요.' : '기준이 목록 밖에 있어요.'} <button type="button" className="bae-link" disabled={is === 'asking'} onClick={ask}>{is === 'asking' ? '찾는 중' : is === 'gone' ? '다시 찾기' : '보기'}</button></p>;
}
