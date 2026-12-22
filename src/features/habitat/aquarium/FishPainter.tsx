import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import {
  BoxSelect, Brush, Check, Eraser, Fish, FlipHorizontal2, History, PaintBucket, Pencil,
  Pipette, Redo2, Trash2, Undo2, Waves,
} from 'lucide-react';
import {
  blankFish, cleanFishName, COLS, paintedFrame, PAINTS, ROWS, samples, stroke, validPainting,
  type Cell, type FishPainting, type PaintTool, type Part,
} from './painting';
import './painting.css';

interface Props {
  onClose: () => void;
  onSubmit: (art:FishPainting, name:string) => void;
  userId?: string;
  artist?: string;
  full?: boolean;
}
type Tool = PaintTool | 'pick';
type Drag = {
  id: number; tool: PaintTool; box: boolean; first: Cell; last: Cell;
  original: FishPainting; artwork: FishPainting;
};
const drawingTools = [
  ['pen','연필',Pencil,'B'], ['erase','지우개',Eraser,'E'],
  ['fill','채우기',PaintBucket,'G'], ['pick','색 뽑기',Pipette,'I'],
] as const;
const regions: Record<Part,{name:string; color:string}> = {
  E:{name:'눈',color:'#ffe477'}, T:{name:'꼬리',color:'#69f3d0'},
  F:{name:'지느러미',color:'#ff93c5'}, '.':{name:'해제',color:'#c3cbdb'},
};
const partKeys = Object.keys(regions) as Part[];
const isPart = (tool:Tool):tool is Part => partKeys.includes(tool as Part);
const caption: Record<Tool,string> = {
  pen:'오른쪽을 보게 그려 주세요. 테두리는 자동으로 생겨요.',
  erase:'지울 곳을 문질러요. 움직임도 함께 지워져요.',
  fill:'색이 같은 곳을 한 번에 칠해요.',
  pick:'그림에서 쓸 색을 눌러요. 바로 연필로 바뀌어요.',
  E:'그림 위에서 눈동자를 선택하면 가끔 눈을 깜박여요.',
  T:'몸 왼쪽의 꼬리를 선택하면 꼬리 끝이 살랑거려요.',
  F:'지느러미를 선택하면 위아래로 팔랑여요.',
  '.':'움직임을 없앨 부분을 선택해요. 그림은 그대로 남아요.',
};
const same = (a:FishPainting,b:FishPainting) => a.pixels === b.pixels && a.parts === b.parts;
type Design = {art:FishPainting; name:string};
function readDraft(key:string):Design {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    if (validPainting(value?.art) || value?.art?.pixels === blankFish.pixels && value?.art?.parts === blankFish.parts) {
      return {art:value.art as FishPainting,name:cleanFishName(typeof value.name === 'string' ? value.name : '')};
    }
  } catch { /* An unavailable local store doesn't prevent drawing. */ }
  return {art:samples[0].art,name:''};
}

function readGallery(key:string):Design[] {
  try {
    const designs = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(designs)) return designs.slice(0,6)
      .filter(d=>validPainting(d?.art) && typeof d?.name==='string')
      .map(d=>({art:d.art,name:cleanFishName(d.name)}));
  } catch { /* The editor can run without a local gallery. */ }
  return [];
}

// Three swim poses and a short, occasional blink. The preview and the tank
// use the same pixels so the thumbnail shows exactly which dots will move.
function Sprite({art, live=false, left=false}:{art:FishPainting; live?:boolean; left?:boolean}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!, ctx = node.getContext('2d')!;
    const draw = () => {
      const tick = Math.floor(performance.now() * .007);
      const px = paintedFrame(art,live ? [0,1,2,1][tick%4] : 1,left,live && tick%23===0);
      if (node.width !== px.w) { node.width = px.w; node.style.maxWidth = px.w*(live ? 8 : 2)+'px'; }
      if (node.height !== px.h) { node.height = px.h; node.style.maxHeight = px.h*(live ? 8 : 2)+'px'; }
      const image = ctx.createImageData(px.w,px.h);
      image.data.set(px.data);
      ctx.putImageData(image,0,0);
    };
    draw();
    if (live) {
      const timer = window.setInterval(draw, 1000/7);
      return () => window.clearInterval(timer);
    }
  }, [art,live,left]);
  return <canvas ref={ref} aria-hidden="true"/>;
}

const pitch = 20;
function drawGrid(canvas:HTMLCanvasElement, art:FishPainting, showParts:boolean, cursor:Cell|undefined, box:Drag|null) {
  const ctx = canvas.getContext('2d')!;
  for (let i=0;i<art.pixels.length;i++) {
    const x = i%COLS*pitch, y = Math.floor(i/COLS)*pitch;
    const region = art.parts[i] as Part;
    const color = PAINTS[art.pixels[i]];
    ctx.fillStyle = color || ((x+y)/pitch%2 ? '#47718a' : '#426b84');
    ctx.fillRect(x,y,pitch,pitch);
    ctx.fillStyle = '#1321442b';
    ctx.fillRect(x,y,pitch,1);
    ctx.fillRect(x,y,1,pitch);
    if (showParts && color) {
      if (region === '.') {
        ctx.fillStyle = '#14203958';
        ctx.fillRect(x,y,pitch,pitch);
      } else {
        ctx.fillStyle = regions[region].color+'93';
        ctx.fillRect(x,y,pitch,pitch);
        ctx.fillStyle = regions[region].color;
        const adjacent = [i-COLS, i%COLS===COLS-1?-1:i+1, i+COLS, i%COLS===0?-1:i-1];
        if (art.parts[adjacent[0]]!==region) ctx.fillRect(x,y,pitch,3);
        if (art.parts[adjacent[1]]!==region) ctx.fillRect(x+pitch-3,y,3,pitch);
        if (art.parts[adjacent[2]]!==region) ctx.fillRect(x,y+pitch-3,pitch,3);
        if (art.parts[adjacent[3]]!==region) ctx.fillRect(x,y,3,pitch);
      }
    }
  }
  if (cursor) {
    const start = box?.box ? box.first : cursor;
    const x = Math.min(cursor.x,start.x)*pitch, y = Math.min(cursor.y,start.y)*pitch;
    const w = (1+Math.abs(start.x-cursor.x))*pitch, h = (1+Math.abs(start.y-cursor.y))*pitch;
    ctx.lineWidth=4; ctx.strokeStyle='#1d1b26'; ctx.strokeRect(x+2,y+2,w-4,h-4);
    ctx.lineWidth=2; ctx.strokeStyle='#ffffff'; ctx.strokeRect(x+2,y+2,w-4,h-4);
  }
}

function cell(ev:PointerEvent<HTMLCanvasElement>): Cell {
  const bounds = ev.currentTarget.getBoundingClientRect();
  return {
    x:Math.max(0,Math.min(COLS-1,Math.floor((ev.clientX-bounds.left)*COLS/bounds.width))),
    y:Math.max(0,Math.min(ROWS-1,Math.floor((ev.clientY-bounds.top)*ROWS/bounds.height))),
  };
}

export default function FishPainter({onClose,onSubmit,userId='',artist,full}:Props) {
  const key = 'bflow.habitat.fish-draft.v1.' + userId;
  const galleryKey = 'bflow.habitat.fish-gallery.v1.' + userId;
  const [saved] = useState(() => readDraft(key));
  const [gallery,setGallery] = useState(() => readGallery(galleryKey));
  const [showRecent,showGallery] = useState(false);
  const [art,setArt] = useState(saved.art);
  const [name,setName] = useState(saved.name);
  const [failed,setFailed] = useState(false);
  const [tool,setTool] = useState<Tool>('pen');
  const [color,setColor] = useState('D');
  const [box,setBox] = useState(true);
  const [left,setLeft] = useState(false);
  const [cursor,setCursor] = useState<Cell>();
  const [pending,setPending] = useState<FishPainting>();
  const previous = useRef<FishPainting[]>([]), next = useRef<FishPainting[]>([]);
  const drag = useRef<Drag|null>(null);
  const grid = useRef<HTMLCanvasElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const current = pending ?? art;
  const rigging = isPart(tool);
  const empty = current.pixels===blankFish.pixels;

  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useLayoutEffect(() => {
    drawGrid(grid.current!,current,rigging,cursor,drag.current);
  }, [current,rigging,cursor]);
  useEffect(() => {
    try {
      localStorage.setItem(key,JSON.stringify({art,name}));
      setFailed(false);
    } catch { setFailed(true); }
  }, [key,art,name]);

  function commit(changed:FishPainting) {
    if (same(changed,art)) return;
    previous.current.push(art);
    if (previous.current.length > 50) previous.current.shift();
    next.current.length = 0;
    setArt(changed);
  }
  function release() {
    const design = {art,name:name.trim()};
    // Read at submit time in case another tank tab added a drawing.
    const history = readGallery(galleryKey).filter(d=>!same(d.art,art)).slice(0,5);
    const designs = [design,...history];
    setGallery(designs);
    try { localStorage.setItem(galleryKey,JSON.stringify(designs)); }
    catch { setFailed(true); }
    onSubmit(art,design.name);
  }
  function history(redo=false) {
    if (drag.current) return;
    const target = (redo ? next : previous).current.pop();
    if (!target) return;
    (redo ? previous : next).current.push(art);
    setArt(target);
  }
  function pick(point:Cell) {
    const c = art.pixels[point.y*COLS+point.x];
    if (c!=='.') { setColor(c); setTool('pen'); }
  }
  function down(ev:PointerEvent<HTMLCanvasElement>) {
    if (drag.current || (ev.button!==0 && ev.button!==2)) return;
    ev.preventDefault();
    ev.currentTarget.focus({preventScroll:true});
    const p = cell(ev);
    setCursor(p);
    const mode = ev.button===2 ? (rigging ? '.' : 'erase') : tool;
    if (mode==='pick' || ev.altKey) return pick(p);
    const changed = stroke(art,p,p,mode,color);
    if (mode==='fill') return commit(changed);
    ev.currentTarget.setPointerCapture(ev.pointerId);
    drag.current = { id:ev.pointerId, tool:mode, box:rigging && (ev.shiftKey ? !box : box),
      first:p, last:p, original:art, artwork:changed };
    setPending(changed);
  }
  function move(ev:PointerEvent<HTMLCanvasElement>) {
    const p = cell(ev), active = drag.current;
    if (active && active.id!==ev.pointerId) return;
    setCursor(p);
    if (!active || (p.x===active.last.x && p.y===active.last.y)) return;
    active.artwork = active.box
      ? stroke(active.original,active.first,p,active.tool,color,true)
      : stroke(active.artwork,active.last,p,active.tool,color);
    active.last = p;
    setPending(active.artwork);
  }
  function finish(ev:PointerEvent<HTMLCanvasElement>) {
    const active = drag.current;
    if (active?.id!==ev.pointerId) return;
    if (ev.type==='pointerup') move(ev);
    drag.current = null;
    setPending(undefined);
    setCursor(undefined);
    commit(active.artwork);
  }
  function keys(ev:KeyboardEvent<HTMLDialogElement>) {
    ev.stopPropagation();
    if (ev.nativeEvent.isComposing || ev.target instanceof HTMLInputElement || ev.altKey || drag.current) return;
    if (ev.ctrlKey || ev.metaKey) {
      if (ev.code!=='KeyZ' && ev.code!=='KeyY') return;
      ev.preventDefault();
      return history(ev.shiftKey || ev.code==='KeyY');
    }
    const shortcut = drawingTools.find(t => ev.code==='Key'+t[3]);
    if (shortcut) { ev.preventDefault(); return setTool(shortcut[0]); }
    if (ev.target!==grid.current) return;
    const p = cursor ?? {x:COLS/2,y:ROWS/2};
    if (ev.key.startsWith('Arrow')) {
      const x = p.x+Number(ev.key==='ArrowRight')-Number(ev.key==='ArrowLeft');
      const y = p.y+Number(ev.key==='ArrowDown')-Number(ev.key==='ArrowUp');
      setCursor({x:Math.min(COLS-1,Math.max(0,x)),y:Math.min(ROWS-1,Math.max(0,y))});
    } else if (ev.code==='Space' || ev.code==='Enter') {
      if (tool==='pick') pick(p);
      else commit(stroke(art,p,p,tool,color));
    } else return;
    ev.preventDefault();
  }

  return <dialog ref={dialog} className="fish-painter" aria-label="내 물고기 그리기" data-office-keys=""
    onCancel={ev => {ev.preventDefault();onClose();}} onKeyDown={keys} onKeyUp={ev=>ev.stopPropagation()}
    onPointerDown={ev=>ev.stopPropagation()} onClick={ev=>ev.stopPropagation()}>
    <header>
      <h2>내 물고기 그리기</h2>
      <span data-failed={failed}>{failed ? '그리던 그림을 이 PC에 남기지 못했어요' : '그리던 그림은 이 PC에 남아 있어요'}</span>
      {gallery.length>0 && <button className="fp-recent" title="최근에 수조에 풀었던 그림 6개" aria-pressed={showRecent}
        onClick={()=>showGallery(v=>!v)}><History/>{showRecent ? '밑그림 보기' : '최근 그림'}</button>}
      <button className="fp-recent" aria-label="그림판 닫기" onClick={onClose}>닫기</button>
    </header>
    <div className="fp-workspace">
      <div className="fp-art">
        {showRecent ? <div className="fp-samples fp-gallery" role="group" aria-label="최근 그림">
          {gallery.map((entry,i)=><button key={i} aria-pressed={same(current,entry.art)}
            title={entry.name || '내 그림 '+(i+1)} onClick={()=>{commit(entry.art);setName(entry.name);setTool('pen');}}>
            <Sprite art={entry.art}/><span>{entry.name || '내 그림 '+(i+1)}</span>
          </button>)}
        </div> : <div className="fp-samples" role="group" aria-label="밑그림">
          <button onClick={()=>{commit(blankFish);setTool('pen');}}><Trash2/>빈 그림</button>
          {samples.map(sample=><button key={sample.name} aria-pressed={same(current,sample.art)}
            title={sample.name+' 밑그림 불러오기'} onClick={()=>{commit(sample.art);setTool('pen');}}>
            <Sprite art={sample.art}/>{sample.name}</button>)}
        </div>}
        <canvas ref={grid} className="fp-grid" aria-label="물고기 도트 그림판" tabIndex={0} width={COLS*pitch} height={ROWS*pitch}
          onContextMenu={ev=>ev.preventDefault()} onPointerDown={down} onPointerMove={move}
          onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
          onPointerLeave={()=>{if (!drag.current) setCursor(undefined);}}
          onFocus={()=>setCursor(p=>p??{x:COLS/2,y:ROWS/2})} onBlur={()=>setCursor(undefined)}/>
        <div className="fp-tools" role="group" aria-label="그림 도구">
          {drawingTools.map(([mode,label,Icon,letter])=><button key={mode} aria-pressed={tool===mode}
            onClick={()=>setTool(mode)} title={label+' ('+letter+')'}><Icon/>{label}</button>)}
          <button aria-label="그림 되돌리기" title="되돌리기 (Ctrl+Z)" disabled={!previous.current.length} onClick={()=>history()}><Undo2/></button>
          <button aria-label="그림 다시 하기" title="다시 하기 (Ctrl+Y)" disabled={!next.current.length} onClick={()=>history(true)}><Redo2/></button>
        </div>
        <div className="fp-colors" role="group" aria-label="색상">
          {Object.entries(PAINTS).map(([code,hex])=><button key={code} aria-label={hex} title={hex}
            style={{ backgroundColor:hex }} aria-pressed={color===code}
            onClick={()=>{setColor(code); if(tool!=='fill') setTool('pen');}}>{color===code ? <Check/> : null}</button>)}
        </div>
        <p className="fp-caption" role="status">{caption[tool]}</p>
      </div>
      <div className="fp-setup">
        <div className="fp-preview" aria-label="헤엄 미리보기">
          <span>헤엄 미리보기</span>
          <button aria-label="반대 방향 보기" title="반대 방향 보기" aria-pressed={left} onClick={()=>setLeft(v=>!v)}><FlipHorizontal2/></button>
          {!empty && <Sprite art={current} live left={left}/>}
        </div>
        <div className="fp-controls">
          <h3>움직일 부분</h3>
          <button aria-pressed={box} onClick={()=>setBox(true)} title="네모로 선택"><BoxSelect/>네모</button>
          <button aria-pressed={!box} onClick={()=>setBox(false)} title="붓으로 선택"><Brush/>붓</button>
        </div>
        <div className="fp-regions" role="group" aria-label="움직임 지정">
          {partKeys.map(id=><button key={id} aria-label={regions[id].name} aria-pressed={tool===id}
            onClick={()=>setTool(id)}>
            {id==='.' ? <Eraser/> : <i style={{backgroundColor:regions[id].color}}/>}
            {regions[id].name}
            {id!=='.' && <span>{current.parts.split(id).length-1}점</span>}
          </button>)}
        </div>
        <p>부분을 고른 뒤 그림 위를 끌어 주세요. <br/>오른쪽 버튼으로 지정을 풀어요.</p>
        <label className="fp-name">
          <span>물고기 이름{artist && <small className="fp-credit" title={artist}>그린 사람　{artist}</small>}<small>{Array.from(name).length} / 12</small></span>
          <input placeholder="이름을 지어 줄까요? 비워 둬도 괜찮아요" value={name} aria-label="물고기 이름" autoComplete="off"
            onChange={ev=>setName(cleanFishName(ev.currentTarget.value))}/>
        </label>
        <button className="fp-release" disabled={empty || !!full || !!pending} onClick={release}>
          <Waves/>{full ? '수조가 가득 찼어요' : '수조에 풀기'}
        </button>
      </div>
    </div>
  </dialog>;
}
