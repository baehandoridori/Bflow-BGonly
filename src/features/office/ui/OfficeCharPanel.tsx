/**
 * 내 캐릭터 그리기 패널 — 서 있는 그림 네 장(앞·뒤·왼쪽·오른쪽)을 도트 편집기로 고친다. 걷는 그림은 그 네 장에서 계산으로
 * 만들어지고(domain/officeSprite.ts), 아래의 걷는 미리 보기가 그것을 보여 준다.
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
 * 내 방구 색도 여기서 고른다(G 를 누르면 나오는 가스의 색). 내 캐릭터와 같은 파일에 저장된다.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { OfficeFacing } from '@/shared/officeLayout';
import type { OfficeArtStore } from '../domain/officeArtStore';
import { OFFICE_GAS_COLORS, OFFICE_GAS_DEFAULT_COLOR } from '../domain/officeGas';
import { OfficePixelEditor } from '../domain/officePixelEditor';
import { buildOfficeFrames, officeArtShown, officeDefaultArt, officeEmptyPoses } from '../domain/officeSprite';
import { OfficePixelPane, OfficePixelThumb } from './OfficePixelPane';

const POSES: ReadonlyArray<{ key: OfficeFacing; name: string }> = [
  { key: 'D', name: '앞' }, { key: 'U', name: '뒤' }, { key: 'L', name: '왼쪽' }, { key: 'R', name: '오른쪽' },
];
/** 걷는 미리 보기의 장 순서(한 발, 서기, 다른 발, 서기)와 한 장의 시간. */
const WALK_ORDER = [1, 0, 2, 0] as const, WALK_STEP_MS = 160;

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
    <section aria-labelledby="office-char-gas">
      <h2 id="office-char-gas">내 방구 색</h2>
      <div className="office-deco-row" role="group" aria-label="내 방구 색">
        {OFFICE_GAS_COLORS.map((hex, index) => (
          <button key={hex} type="button" className="office-deco-sw" style={{ background: hex }} aria-label={`방구 색 ${index + 1}`} aria-pressed={gas === hex} onClick={() => art.setGasColor(hex)} />
        ))}
        <GasColorPick value={gas} onDone={(hex) => art.setGasColor(hex)} />
      </div>
      <p className="office-deco-help">G를 누르면 이 색 가스가 나옵니다. 색을 바꿔 가며 뀌면 섞입니다. 이 PC에 저장되고, 아직 다른 사람 화면에는 보이지 않습니다.</p>
    </section>
  );
}

export function OfficeCharPanel({ art, reduce, note, onClose }: { art: OfficeArtStore; reduce: boolean; note: string; onClose: () => void }) {
  const editor = useMemo(() => new OfficePixelEditor({
    onChange: (_doc, save) => art.touchAvatar(save),
    onColorUsed: (hex) => art.noteColor(hex),
  }), [art]);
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

  return (
    <aside className="office-deco office-deco--wide" aria-label="내 캐릭터 그리기">
      <section aria-labelledby="office-char-title">
        <div className="office-px-head">
          <h2 id="office-char-title">내 캐릭터</h2>
          <button type="button" className="office-deco-btn" onClick={onClose}>닫기</button>
        </div>
        <OfficePixelPane
          editor={editor}
          art={art}
          backdrop={base[pose]}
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

      <section aria-labelledby="office-char-walk">
        <h2 id="office-char-walk">걷는 미리 보기</h2>
        <WalkPreview art={art} pose={pose} reduce={reduce} />
        <p className="office-deco-help">걷는 그림은 서 있는 그림 네 장에서 저절로 만들어집니다. 그리는 즉시 사무실의 내 캐릭터가 바뀝니다.</p>
      </section>

      <GasColorSection art={art} />

      <section aria-labelledby="office-char-keep">
        <h2 id="office-char-keep">보관</h2>
        <div className="office-deco-row">
          <button type="button" className="office-deco-btn" onClick={() => editor.replaceAll(base, '기본 캐릭터로 바꿨어요. 되돌리기로 취소할 수 있어요.')}>기본 캐릭터로</button>
        </div>
        {note && <p className="office-deco-note" role="alert">{note}</p>}
        <p className="office-deco-help">내 캐릭터는 한 획을 그릴 때마다 이 PC에 저장됩니다. 아직 다른 사람 화면에는 보이지 않습니다.</p>
      </section>
    </aside>
  );
}
