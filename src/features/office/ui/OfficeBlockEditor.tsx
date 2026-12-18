import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Box, Brush, Eraser, Redo2, RotateCcw, Undo2 } from 'lucide-react';
import {
  blockProjections,
  blockSample,
  changeBlock,
  type BlockSample,
  type BlockTool,
  type OfficeBlocks,
} from '../domain/officeBlocks';
import { OFFICE_ART_FACE_LAYERS } from '../domain/officeArtStore';
import type { OfficePixelEditor } from '../domain/officePixelEditor';
import { createBlockView } from '../render/officeBlockView';

const tools = [
  { id: 'add', name: '쌓기', Icon: Box },
  { id: 'paint', name: '칠하기', Icon: Brush },
  { id: 'erase', name: '깎기', Icon: Eraser },
] as const;
const shapes: [BlockSample, string][] = [
  ['single', '한 블록'],
  ['chair', '의자'],
  ['table', '책상'],
  ['shelf', '책장'],
];

/**
 * 기존 그림 편집기의 기록과 저장 경로를 사용한다. 블록을 한 번 바꾸면 세 면이 한꺼번에 바뀐다.
 * 쓸 수 없는 단추는 끄지 않고(aria-disabled) 누르면 아무 일도 없게 한다. 누른 단추가 사라지면(모양 묻기) 포커스를 편집판으로 옮긴다 —
 * 꺼지거나 사라진 단추의 포커스는 문서 바닥으로 떨어져, 다음 키(Ctrl+Z · Delete · R)가 사무실 꾸미기로 샌다.
 */
export function OfficeBlockEditor({ model, editor }: { model: OfficeBlocks; editor: OfficePixelEditor }) {
  const host = useRef<HTMLDivElement>(null),
    view = useRef<ReturnType<typeof createBlockView> | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const ask = useRef<HTMLDivElement>(null);
  const color = useRef<HTMLInputElement>(null);
  const [tool, setTool] = useState<BlockTool>('add'),
    [ink, setInk] = useState(4);
  const [reset, setReset] = useState<BlockSample | null>(null);
  const [error, setError] = useState(false);
  const [hint, setHint] = useState('');
  const state = useSyncExternalStore(editor.subscribe, editor.getState);
  const count = model.cells.reduce((n, i) => n + Number(i > 0), 0);

  /** 모양 묻기를 닫는다. 그 안의 단추에 포커스가 있었으면 편집판으로 옮긴다. */
  const dropReset = useCallback(() => {
    if (ask.current?.contains(document.activeElement)) (host.current?.querySelector('canvas') ?? root.current)?.focus({ preventScroll: true });
    setReset(null);
  }, []);

  const save = useCallback(
    (next: OfficeBlocks) => {
      if (next === model) return;
      if (!next.cells.some(Boolean)) {
        setHint('마지막 한 블록은 남겨 주세요.');
        return;
      }
      setHint('');
      dropReset();
      const { pixels, side, back } = blockProjections(next),
        keys = OFFICE_ART_FACE_LAYERS;
      editor.replaceAll({ [keys.front]: pixels, [keys.side]: side, [keys.back]: back }, '');
    },
    [model, editor, dropReset],
  );
  const history = (redo: boolean) => {
    const now = editor.getState();
    if (redo ? !now.canRedo : !now.canUndo) return;
    dropReset();
    setHint('');
    if (redo) editor.redo();
    else editor.undo();
  };

  useLayoutEffect(() => {
    if (!host.current) return;
    try {
      view.current = createBlockView(host.current, model);
    } catch {
      setError(true);
      return;
    }
    return () => {
      view.current?.dispose();
      view.current = null;
    };
    // 같은 그림에서는 카메라를 유지하고 아래에서 형상만 교체한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  useLayoutEffect(() => {
    view.current?.update(model, tool, ink, (point, mode) => save(changeBlock(model, point, mode, ink)));
    // 색 선택 창에서 움직이는 동안에는 저장하지 않고 선택을 확정할 때 한 번만 저장한다.
    const chooser = color.current;
    if (!chooser) return;
    chooser.onchange = () => {
      const palette = model.palette.slice();
      if (chooser.value === palette[ink - 1]) return;
      palette[ink - 1] = chooser.value;
      save({ ...model, palette });
    };
    return () => {
      chooser.onchange = null;
    };
  }, [model, tool, ink, save]);

  return (
    <div
      className="office-blocks"
      ref={root}
      data-office-keys=""
      tabIndex={-1}
      onKeyDown={(event) => {
        if (!(event.ctrlKey || event.metaKey) || (event.code !== 'KeyZ' && event.code !== 'KeyY')) return;
        event.stopPropagation();
        event.preventDefault();
        history(event.shiftKey || event.code === 'KeyY');
      }}
    >
      <div className="office-blocks-tools" role="group" aria-label="블록 도구">
        {tools.map(({ id, name, Icon }) => (
          <button
            type="button"
            key={id}
            className="office-deco-btn"
            aria-pressed={tool === id}
            onClick={() => {
              setTool(id);
              dropReset();
              setHint('');
            }}
          >
            <Icon size={14} />
            {name}
          </button>
        ))}
        <button
          type="button"
          className="office-deco-btn"
          aria-label="되돌리기"
          title="되돌리기 (Ctrl+Z)"
          aria-disabled={!state.canUndo}
          onClick={() => history(false)}
        >
          <Undo2 size={15} />
        </button>
        <button
          type="button"
          className="office-deco-btn"
          aria-label="다시 하기"
          title="다시 하기 (Ctrl+Shift+Z)"
          aria-disabled={!state.canRedo}
          onClick={() => history(true)}
        >
          <Redo2 size={15} />
        </button>
      </div>
      <div className="office-blocks-stage">
        <div ref={host} className="office-blocks-host" />
        {error && <p role="alert">3D 편집판을 열 수 없어요. 앱을 다시 시작해 주세요.</p>}
        <span>{count} 블록</span>
        <button
          type="button"
          className="office-deco-btn"
          aria-label="시점 처음으로"
          title="시점 처음으로 (휠 클릭)"
          onClick={() => view.current?.reset()}
        >
          <RotateCcw size={14} />
        </button>
      </div>
      <p role="status">{hint || '클릭으로 편집 · 드래그로 회전 · 휠로 확대와 축소'}</p>
      <div className="office-blocks-colors" role="group" aria-label="블록 색">
        {model.palette.map((hex, i) => (
          <button
            type="button"
            key={i}
            style={{ backgroundColor: hex }}
            aria-label={`색 ${i + 1}, ${hex}`}
            aria-pressed={i + 1 === ink}
            onClick={() => {
              setInk(i + 1);
              if (tool === 'erase') setTool('paint');
            }}
          />
        ))}
      </div>
      <label className="office-deco-row">
        <input key={ink + '-' + model.palette[ink - 1]} ref={color} type="color" defaultValue={model.palette[ink - 1]} />이 색을
        쓴 블록 모두 바꾸기
      </label>
      <div className="office-blocks-shapes">
        <span>새 모양</span>
        {shapes.map(([id, name]) => (
          <button key={id} type="button" className="office-deco-btn" aria-pressed={reset === id} onClick={() => setReset(id)}>
            {name}
          </button>
        ))}
      </div>
      {reset && (
        <div className="office-deco-row" ref={ask}>
          <p>현재 모양과 색을 {shapes.find(([id]) => id === reset)?.[1]} 기본값으로 바꿀까요?</p>
          <button type="button" className="office-deco-btn" onClick={dropReset}>
            취소
          </button>
          <button
            type="button"
            className="office-deco-btn office-deco-btn--main"
            onClick={() => {
              save(blockSample(model.width, model.height, reset));
              setTool('add');
            }}
          >
            모양 바꾸기
          </button>
        </div>
      )}
    </div>
  );
}
